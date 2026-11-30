#!/usr/bin/env node
// Orquestrador da Fase 1 (DiaDia V1): Folha Mestre -> plano -> composições HyperFrames -> preview -> render.
// Vive ao lado do Blueprint e só LÊ o JSON que ele exporta. Não altera nada em blueprint/.
//
//   node orquestrador/cli.js gerar   <pasta-do-projeto>
//   node orquestrador/cli.js preview <pasta-do-projeto> <saida>
//   node orquestrador/cli.js aprovar <pasta-do-projeto> <saida>
//   node orquestrador/cli.js render  <pasta-do-projeto> <saida> [--rascunho]
//   node orquestrador/cli.js render-remoto <pasta-do-projeto> <saida> [--rascunho]   (GitHub Actions; precisa do gh com login)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validarFolha } from './lib/folha.js';
import { palavrasDaTranscricao } from './lib/transcricao.js';
import { montarPlano } from './lib/plano.js';
import { compilarSaida, nomeAsset } from './lib/compilar.js';
import { fmt } from './lib/texto.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const lerJson = (p, o) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { throw new Error(`Não consegui ler ${o} (${p}): ${e.message}`); } };
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function duracaoPorFfprobe(arq) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', arq], { encoding: 'utf8' });
  const d = parseFloat(r.stdout); return Number.isFinite(d) ? d : null;
}

function ligarOuCopiar(origem, destino) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  if (fs.existsSync(destino)) { const a = fs.statSync(origem), b = fs.statSync(destino); if (a.size === b.size && b.mtimeMs >= a.mtimeMs) return; fs.rmSync(destino); }
  try { fs.linkSync(origem, destino); } catch { fs.copyFileSync(origem, destino); }   // link físico evita duplicar vídeos grandes
}

export function gerar(projeto, { log = console.log } = {}) {
  const t0 = Date.now(), base = path.resolve(projeto);
  const folha = lerJson(path.join(base, 'folha-mestre.json'), 'a Folha Mestre');
  const existe = (rel) => fs.existsSync(path.join(base, rel));
  const linhas = [`Relatório — ${folha.projeto ?? path.basename(base)} — ${new Date().toLocaleString('pt-BR')}`, ''];
  const fim = (status, erros, avisos) => {
    if (erros.length) linhas.push(`ERROS (${erros.length}) — nada foi gerado:`, ...erros.map(e => '  ✗ ' + e), '');
    if (avisos.length) linhas.push(`AVISOS (${avisos.length}):`, ...avisos.map(a => '  ! ' + a), '');
    linhas.push(`Status: ${status} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    fs.writeFileSync(path.join(base, 'relatorio.txt'), linhas.join('\n'), 'utf8');
    log(linhas.join('\n'));
  };

  // 1-2. Validar
  const v = validarFolha(folha, { existe });
  if (v.erros.length) { fim('ERRO NA VALIDAÇÃO', v.erros, v.avisos); return { ok: false }; }

  // 3-5. Resolver âncoras, aplicar perfil, montar plano
  const perfil = lerJson(path.join(AQUI, 'perfis', `${folha.perfil ?? 'diadia-v1'}.json`), `o perfil "${folha.perfil}"`);
  const words = palavrasDaTranscricao(lerJson(path.join(base, folha.fonte.transcricao), 'a transcrição'));
  const duracaoVideo = duracaoPorFfprobe(path.join(base, folha.fonte.video));
  const avisos = [...v.avisos];
  if (duracaoVideo == null) avisos.push('ffprobe não encontrado: duração do vídeo estimada pela última palavra.');
  const r = montarPlano(folha, words, perfil, { duracaoVideo });
  avisos.push(...r.avisos);
  linhas.push(`Transcrição: ${words.length} palavras · fala até ${fmt(words.at(-1).end)} · vídeo ${duracaoVideo ? fmt(duracaoVideo) : '(duração desconhecida)'}`, '', 'EVENTOS:');
  for (const e of r.eventos) linhas.push(e.erro ? `  ✗ ${e.id} (${e.tipo}): ${e.erro}` : `  ✓ ${e.id.padEnd(6)} ${e.tipo.padEnd(10)} ${fmt(e.inicio)} → ${fmt(e.fim)}${e.leitura ? `  (selo; leitura ${fmt(e.leitura.inicio)} → ${fmt(e.leitura.fim)})` : ''}${e.ancora === 'segundos' ? '  (âncora em segundos)' : ''}`);
  linhas.push('');
  if (r.erros.length) { fim('ERRO NA RESOLUÇÃO', r.erros, avisos); return { ok: false }; }
  fs.writeFileSync(path.join(base, 'plano.json'), JSON.stringify(r.plano, null, 2), 'utf8');

  // 6. Compilar: uma pasta HyperFrames por saída
  linhas.push('SAÍDAS:');
  for (const s of r.plano.saidas) {
    const dir = path.join(base, 'saida', s.id);
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    ligarOuCopiar(path.join(base, s.avatar.arquivo), path.join(dir, nomeAsset(s.avatar.arquivo)));
    for (const b of s.broll) ligarOuCopiar(path.join(base, b.arquivo), path.join(dir, nomeAsset(b.arquivo)));
    fs.writeFileSync(path.join(dir, 'index.html'), compilarSaida(s, perfil), 'utf8');
    const h = hash(path.join(dir, 'index.html'));
    const aprov = path.join(dir, 'aprovado.sha256'), aprovado = fs.existsSync(aprov) && fs.readFileSync(aprov, 'utf8').trim() === h;
    linhas.push(`  ${s.id} (${s.formato}, ${s.w}×${s.h}): ${fmt(s.origem.inicio)} → ${fmt(s.origem.fim)} · ${fmt(s.duracao)} · legenda ${s.legendaAtiva ? `ligada (${s.legenda.length} páginas)` : 'desligada'} · ${s.broll.length} b-roll · ${s.paineis.length} painel · ${s.camera.length} câmera · ${aprovado ? 'APROVADO' : 'aguardando preview'}`);
  }
  linhas.push('');
  fim('OK', [], avisos);
  return { ok: true, plano: r.plano };
}

function pastaSaida(projeto, saida) {
  const dir = path.join(path.resolve(projeto), 'saida', saida ?? '');
  if (!saida || !fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`Saída "${saida}" não encontrada. Rode "gerar" primeiro e use um id de "saidas" da folha.`);
  return dir;
}
const npx = (args, cwd) => new Promise((ok, falha) => {
  const aspas = (a) => /[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;          // no Windows o npx é .cmd: precisa de shell, com o comando já montado
  const hf = process.env.HYPERFRAMES_VERSION ? `hyperframes@${process.env.HYPERFRAMES_VERSION}` : 'hyperframes';   // o render remoto fixa a versão
  const p = spawn(['npx', '--yes', hf, ...args].map(aspas).join(' '), { cwd, stdio: 'inherit', shell: true });
  p.on('exit', (c) => c === 0 ? ok() : falha(new Error(`hyperframes ${args[0]} terminou com código ${c}`)));
});

function exigirAprovada(projeto, saida) {
  const dir = pastaSaida(projeto, saida), aprov = path.join(dir, 'aprovado.sha256');
  const ok = fs.existsSync(aprov) && fs.readFileSync(aprov, 'utf8').trim() === hash(path.join(dir, 'index.html'));
  if (!ok) throw new Error(`A saída "${saida}" não foi aprovada no preview (ou mudou depois da aprovação). Rode preview e depois aprovar.`);
  return dir;
}

// Render no GitHub Actions: release RASCUNHO com o pacote -> workflow "render" -> baixa o MP4 -> apaga release e execução.
function gh(args, { saida = 'pipe' } = {}) {
  const r = spawnSync('gh', args, { encoding: 'utf8', stdio: saida === 'pipe' ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  if (r.error) throw new Error('GitHub CLI (gh) não encontrado. Rode instalar-requisitos.cmd e depois "gh auth login".');
  if (r.status !== 0) throw new Error(`gh ${args[0]} ${args[1] ?? ''} falhou: ${(r.stderr || '').trim()}`);
  return (r.stdout || '').trim();
}
const esperar = (ms) => new Promise(ok => setTimeout(ok, ms));

async function renderRemoto(projeto, saida, rascunho) {
  const dir = exigirAprovada(projeto, saida);
  gh(['auth', 'status']);
  const tag = `render-${saida}-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
  const pasta = path.join(path.dirname(dir), `.envio-${saida}`), pacote = path.join(pasta, `${saida}.tar`);
  fs.mkdirSync(pasta, { recursive: true });
  // caminhos relativos: funciona com o tar do Windows e com o do Git (que confunde "C:" com host remoto)
  const t = spawnSync('tar', ['-cf', path.relative(dir, pacote).split(path.sep).join('/'), 'index.html', 'aprovado.sha256', 'assets'], { cwd: dir, encoding: 'utf8' });
  if (t.status !== 0) throw new Error(`Não consegui empacotar a saída: ${t.stderr || t.error?.message}`);
  console.log(`Pacote: ${(fs.statSync(pacote).size / 1e6).toFixed(1)} MB. Enviando como release rascunho ${tag}...`);
  let runId = null, baixou = false;
  try {
    gh(['release', 'create', tag, pacote, '--draft', '--title', `render ${saida} (temporário)`, '--notes', 'Pacote temporário do render remoto. Apagado automaticamente.']);
    gh(['workflow', 'run', 'render.yml', '-f', `release=${tag}`, '-f', `saida=${saida}`, '-f', `qualidade=${rascunho ? 'rascunho' : 'final'}`]);
    for (let k = 0; k < 30 && !runId; k++) {
      await esperar(4000);
      const lista = JSON.parse(gh(['run', 'list', '--workflow', 'render.yml', '--limit', '10', '--json', 'databaseId,displayTitle']) || '[]');
      runId = lista.find(r => r.displayTitle.includes(tag))?.databaseId ?? null;
    }
    if (!runId) throw new Error('O workflow não apareceu no GitHub. Confira a aba Actions do repositório.');
    console.log(`Render rodando no GitHub (execução ${runId}). Acompanhando...`);
    const t0 = Date.now();
    const w = spawnSync('gh', ['run', 'watch', String(runId), '--exit-status', '--interval', '20'], { stdio: 'inherit' });
    if (w.status !== 0) throw new Error(`O render remoto falhou. Veja o log com: gh run view ${runId} --log-failed`);
    const destino = path.join(path.resolve(projeto), 'renders');
    fs.mkdirSync(destino, { recursive: true });
    gh(['run', 'download', String(runId), '-n', `render-${saida}`, '-D', destino]);
    baixou = true;
    console.log(`MP4 em ${destino} · ${((Date.now() - t0) / 60000).toFixed(1)} min no GitHub`);
  } finally {
    // rascunho não cria tag: só apagar o release (com --cleanup-tag o gh daria erro)
    try { gh(['release', 'delete', tag, '--yes']); console.log('Release rascunho apagado.'); }
    catch (e) { console.warn(`ATENÇÃO: apague o release ${tag} à mão (${e.message})`); }
    if (runId && baixou) {                       // execução apagada = some o artifact (MP4) e o log; em falha, o log fica para diagnóstico
      try { gh(['run', 'delete', String(runId)]); console.log('Execução e artifact apagados do GitHub.'); }
      catch (e) { console.warn(`ATENÇÃO: apague a execução ${runId} à mão (${e.message})`); }
    }
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

async function main([cmd, projeto, saida, ...resto]) {
  if (cmd === 'gerar' && projeto) { const r = gerar(projeto); process.exitCode = r.ok ? 0 : 1; return; }
  if (cmd === 'preview') { const dir = pastaSaida(projeto, saida); await npx(['lint'], dir).catch(e => console.warn('Lint:', e.message)); return npx(['preview'], dir); }
  if (cmd === 'aprovar') {
    const dir = pastaSaida(projeto, saida); fs.writeFileSync(path.join(dir, 'aprovado.sha256'), hash(path.join(dir, 'index.html')));
    return console.log(`Saída "${saida}" aprovada. O render vai usar exatamente esta composição.`);
  }
  if (cmd === 'render-remoto') return renderRemoto(projeto, saida, resto.includes('--rascunho'));
  if (cmd === 'render') {
    const dir = exigirAprovada(projeto, saida);
    const out = path.join(path.resolve(projeto), 'renders', `${saida}${resto.includes('--rascunho') ? '-rascunho' : ''}.mp4`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const t0 = Date.now();
    await npx(['render', '--output', out, '--fps', '30', '--quality', resto.includes('--rascunho') ? 'draft' : 'looks'], dir);
    return console.log(`MP4: ${out} · render em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  console.log('Uso:\n  node orquestrador/cli.js gerar <projeto>\n  node orquestrador/cli.js preview <projeto> <saida>\n  node orquestrador/cli.js aprovar <projeto> <saida>\n  node orquestrador/cli.js render <projeto> <saida> [--rascunho]\n  node orquestrador/cli.js render-remoto <projeto> <saida> [--rascunho]');
  process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(e => { console.error('ERRO:', e.message); process.exitCode = 1; });
