// Alinhamento forçado: em vez de transcrever (Whisper), encaixa o texto do roteiro (fala.txt) no áudio da cena e diz
// quando cada palavra é falada. Não inventa nem pula palavras e a grafia é sempre a do roteiro. Sem custo.
// Padrão: no GitHub Actions (alinharNoGithub; workflow alinhar.yml, uma máquina por cena, o PC fica livre).
// Reserva: no PC (alinharCena), com Python + torch em fase1\.alinhador (instalar/instalar-alinhador.cmd).
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const SCRIPT = path.join(AQUI, '..', 'alinhador', 'alinhar.py');
export const AMBIENTE = path.join(AQUI, '..', '..', '.alinhador');

// O Python do ambiente do alinhador (null se não foi instalado).
export function pythonDoAlinhador(ambiente = AMBIENTE) {
  for (const p of [path.join(ambiente, 'Scripts', 'python.exe'), path.join(ambiente, 'bin', 'python')]) if (fs.existsSync(p)) return p;
  return null;
}

// Modo de transcrição:
//   "alinhar"    (padrão) alinhamento no GitHub; se falhar, no PC (se instalado); senão Whisper.
//   "alinhar-pc" alinhamento no PC; se falhar, Whisper.
//   "whisper"    Whisper da Groq (ou do fal, sem chave da Groq), como antes.
// Escolha por opção (--whisper, --alinhar-pc, --alinhar) ou pela linha TRANSCRICAO=... no .env.
export const MODOS = ['alinhar', 'alinhar-pc', 'whisper'];
export function modoDeTranscricao(env = '', args = []) {
  for (const m of ['whisper', 'alinhar-pc', 'alinhar']) if (args.includes(`--${m}`)) return m;
  const v = (/^\s*TRANSCRICAO\s*=\s*([\w-]+)/m.exec(env)?.[1] ?? '').toLowerCase();
  return MODOS.includes(v) ? v : 'alinhar';
}

// Alinha uma cena: devolve { words: [{text, start, end, conf}], duracao }.
export function alinharCena(arqVideo, arqFala, { python = pythonDoAlinhador(), log = () => {} } = {}) {
  if (!python) throw new Error('O alinhador não está instalado: rode instalar\\instalar-alinhador.cmd (uma vez só).');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alinhar-')), wav = path.join(tmp, 'a.wav'), saida = path.join(tmp, 'a.json');
  try {
    const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', arqVideo, '-vn', '-ac', '1', '-ar', '16000', wav], { encoding: 'utf8' });
    if (x.status !== 0) throw new Error(`ffmpeg não extraiu o áudio de ${arqVideo}: ${x.stderr}`);
    const t0 = Date.now();
    const r = spawnSync(python, [SCRIPT, wav, arqFala, saida], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0 || !fs.existsSync(saida)) throw new Error(`o alinhador falhou: ${(r.stderr || r.error?.message || '').split('\n').filter(l => l && !/Warning|warn\(/.test(l)).slice(-3).join(' | ')}`);
    log(`  alinhado em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    return JSON.parse(fs.readFileSync(saida, 'utf8'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// Palavras em que o áudio não "bate" com o roteiro (confiança baixa). Números e referências ficam de fora: o avatar diz
// "trinta e três, dezoito" do jeito dele. Muitas palavras assim = o vídeo pode não seguir o roteiro.
export function conferirAlinhamento(words, { limite = 0.3 } = {}) {
  const baixa = words.filter(w => w.conf != null && w.conf < limite && !/\d/.test(w.text));
  const fracao = words.length ? baixa.length / words.length : 0;
  return { baixa, fracao, suspeito: fracao > 0.08 };
}

// ---------- Alinhamento no GitHub Actions ----------
// Release RASCUNHO com os áudios (FLAC 16 kHz mono, ~2 MB por cena) e os fala.txt -> workflow "alinhar" (uma máquina por
// cena) -> baixa um JSON por cena -> apaga release, artifacts e execução. itens = [{ nome: 'cena1', video, fala }].
// Devolve { cena1: words, ... } só com as cenas que deram certo (as outras ficam para a reserva).
function ghPadrao(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error) throw new Error('GitHub CLI (gh) não encontrado. Rode instalar\\instalar-requisitos.cmd e depois "gh auth login".');
  if (r.status !== 0) throw new Error(`gh ${args[0]} ${args[1] ?? ''} falhou: ${(r.stderr || '').trim().split('\n').slice(-2).join(' ')}`);
  return (r.stdout || '').trim();
}
const dormir = (ms) => new Promise(ok => setTimeout(ok, ms));

export async function alinharNoGithub(itens, { prefixo = 'video', gh = ghPadrao, esperar = dormir, log = () => {}, limiteMin = 40 } = {}) {
  if (!itens.length) return {};
  gh(['auth', 'status']);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alinhar-gh-'));
  const pre = String(prefixo).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'video';
  const tag = `alinhar-${pre}-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}${crypto.randomBytes(2).toString('hex')}`;
  let runId = null, tudoCerto = false;
  try {
    for (const it of itens) {
      const d = path.join(tmp, 'pacote', it.nome);
      fs.mkdirSync(d, { recursive: true });
      const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', it.video, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'flac', path.join(d, 'audio.flac')], { encoding: 'utf8' });
      if (x.status !== 0) throw new Error(`ffmpeg não extraiu o áudio de ${it.video}: ${x.stderr || x.error?.message}`);
      fs.copyFileSync(it.fala, path.join(d, 'fala.txt'));
    }
    const pacote = path.join(tmp, `${tag}.tar`);
    // caminhos relativos: funciona com o tar do Windows e com o do Git (que confunde "C:" com host remoto)
    const t = spawnSync('tar', ['-cf', path.relative(path.join(tmp, 'pacote'), pacote).split(path.sep).join('/'), ...itens.map(i => i.nome)], { cwd: path.join(tmp, 'pacote'), encoding: 'utf8' });
    if (t.status !== 0) throw new Error(`não consegui empacotar os áudios: ${t.stderr || t.error?.message}`);
    log(`  enviando os áudios (${(fs.statSync(pacote).size / 1e6).toFixed(1)} MB) para o GitHub...`);
    gh(['release', 'create', tag, pacote, '--draft', '--title', `alinhar ${pre} (temporário)`, '--notes', 'Áudios temporários do alinhamento. Apagados automaticamente.']);
    let releaseId = null;
    for (let k = 0; releaseId == null; k++) {      // o GitHub às vezes demora a mostrar o rascunho recém-criado
      try { releaseId = JSON.parse(gh(['release', 'view', tag, '--json', 'databaseId'])).databaseId; }
      catch (e) { if (k >= 5) throw e; await esperar(5000 * (k + 1)); }
    }
    gh(['workflow', 'run', 'alinhar.yml', '-f', `release=${tag}`, '-f', `release_id=${releaseId}`, '-f', `cenas=${JSON.stringify(itens.map(i => i.nome))}`]);
    for (let k = 0; k < 30 && !runId; k++) {
      await esperar(4000);
      try { runId = JSON.parse(gh(['run', 'list', '--workflow', 'alinhar.yml', '--limit', '10', '--json', 'databaseId,displayTitle']) || '[]').find(r => r.displayTitle.includes(tag))?.databaseId ?? null; }
      catch { /* falha passageira da API: tenta de novo */ }
    }
    if (!runId) throw new Error('o workflow de alinhamento não apareceu no GitHub (confira a aba Actions)');
    log(`  alinhando ${itens.length} cena(s) no GitHub, ao mesmo tempo (execução ${runId})...`);
    const t0 = Date.now();
    let r = null, falhas = 0;
    while (true) {
      await esperar(15000);
      try { r = JSON.parse(gh(['run', 'view', String(runId), '--json', 'status,conclusion'])); falhas = 0; }
      catch (e) { if (++falhas >= 8) throw e; continue; }      // a API do GitHub falha por instantes (HTTP 502)
      if (r.status === 'completed') break;
      if (Date.now() - t0 > limiteMin * 60000) throw new Error(`o alinhamento passou de ${limiteMin} min no GitHub`);
    }
    const baixados = path.join(tmp, 'baixados');
    try { gh(['run', 'download', String(runId), '-D', baixados]); } catch (e) { if (r.conclusion === 'success') throw e; }
    const res = {};
    for (const it of itens) {
      const arq = path.join(baixados, `alinhado-${it.nome}`, `${it.nome}.json`);
      if (fs.existsSync(arq)) res[it.nome] = JSON.parse(fs.readFileSync(arq, 'utf8')).words;
    }
    const faltam = itens.filter(i => !res[i.nome]).map(i => i.nome);
    log(`  GitHub: ${Object.keys(res).length} de ${itens.length} cena(s) alinhada(s) em ${((Date.now() - t0) / 60000).toFixed(1)} min${faltam.length ? ` (falharam: ${faltam.join(', ')}; log: gh run view ${runId} --log-failed)` : ''}`);
    tudoCerto = !faltam.length;
    return res;
  } finally {
    try { gh(['release', 'delete', tag, '--yes']); } catch (e) { log(`  ! apague o release ${tag} à mão (${e.message})`); }
    if (runId) {
      // artifacts apagados à parte (repositório público: ficariam baixáveis até expirar); a execução só some se tudo deu certo
      try { for (const id of gh(['api', `repos/{owner}/{repo}/actions/runs/${runId}/artifacts`, '-q', '.artifacts[].id']).split(/\s+/).filter(Boolean)) gh(['api', '-X', 'DELETE', `repos/{owner}/{repo}/actions/artifacts/${id}`]); }
      catch (e) { log(`  ! apague os artifacts da execução ${runId} à mão (${e.message})`); }
      if (tudoCerto) try { gh(['run', 'delete', String(runId)]); } catch (e) { log(`  ! apague a execução ${runId} à mão (${e.message})`); }
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
