// Alinhamento forçado: em vez de transcrever (Whisper), encaixa o texto do roteiro (fala.txt) no áudio da cena e diz
// quando cada palavra é falada. Não inventa nem pula palavras e a grafia é sempre a do roteiro. Roda no PC, sem custo:
// Python + torch num ambiente próprio (fase1\.alinhador, criado pelo instalar-alinhador.cmd) e o script alinhador/alinhar.py.
import fs from 'node:fs';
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

// Modo de transcrição: "alinhar" quando pedido (--alinhar ou a linha TRANSCRICAO=alinhar no .env); senão null = Whisper
// (Groq, ou fal se não houver chave da Groq).
export function modoDeTranscricao(env = '', args = []) {
  if (args.includes('--alinhar')) return 'alinhar';
  return (/^\s*TRANSCRICAO\s*=\s*(\w+)/m.exec(env)?.[1] ?? '').toLowerCase() || null;
}

// Alinha uma cena: devolve { words: [{text, start, end, conf}], duracao }.
export function alinharCena(arqVideo, arqFala, { python = pythonDoAlinhador(), log = () => {} } = {}) {
  if (!python) throw new Error('O alinhador não está instalado: rode instalar-alinhador.cmd (uma vez só).');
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
