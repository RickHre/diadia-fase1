// Rostos nas imagens do b-roll: acha os rostos (rostos/rostos.py, YuNet do OpenCV, no PC, ~0,2 s por imagem) e escolhe o
// recorte ("foco") de cada formato para os rostos ficarem na tela do começo ao fim do movimento (zoom lento incluído).
// O foco escrito à mão na folha ou no insercao.json continua mandando. Ambiente Python próprio em fase1\.rostos,
// criado sozinho na primeira vez (opencv-python-headless + numpy, ~60 MB). Resultado guardado em <pasta da imagem>/.rostos.json.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const SCRIPT = path.join(AQUI, '..', 'rostos', 'rostos.py');
export const AMBIENTE = path.join(AQUI, '..', '..', '.rostos');
const CACHE = '.rostos.json';
const IMPORTANTE = 0.25;     // rosto com área de pelo menos 25% do maior conta; os pequenos do fundo não
const ZOOM = ['zoom_in_lento', 'zoom_out_lento'];

const area = (r) => r[2] * r[3];

// Recorte de cada formato. det = { w, h, rostos: [[x, y, l, a, conf]] } (frações da imagem, do maior para o menor).
// Devolve { foco: [x, y], cabem, total } ou null (sem rosto). cabem < total = nem todos os rostos importantes cabem.
export function focoPelosRostos(det, { largura, altura, movimento = 'nenhum', zoom = 0.12 } = {}) {
  const rostos = (det?.rostos ?? []).filter(r => r[2] > 0 && r[3] > 0);
  if (!rostos.length || !det.w || !det.h) return null;
  const maior = Math.max(...rostos.map(area));
  // cabeça inteira: o rosto com folga (cabelo/véu em cima, queixo embaixo)
  const cab = rostos.filter(r => area(r) >= IMPORTANTE * maior).map(([x, y, l, a]) => ({
    x0: Math.max(0, x - 0.35 * l), x1: Math.min(1, x + 1.35 * l), y0: Math.max(0, y - 0.45 * a), y1: Math.min(1, y + 1.25 * a), peso: l * a,
  }));
  const ia = det.w / det.h, fa = largura / altura;
  const vw = ia > fa ? fa / ia : 1, vh = ia > fa ? 1 : ia / fa;          // fração da imagem que aparece (object-fit: cover)
  const s = ZOOM.includes(movimento) ? 1 + zoom : 1;
  let melhor = null;
  for (let i = 0; i <= 50; i++) for (let j = 0; j <= 50; j++) {
    const fx = i / 50, fy = j / 50;
    // janela na escala 1 e, com zoom, a parte que sobra na escala máxima (o zoom cresce a partir do próprio foco)
    const bx = (1 - vw) * fx, by = (1 - vh) * fy;
    const wx0 = bx + vw * (fx - fx / s), wx1 = bx + vw * (fx + (1 - fx) / s);
    const wy0 = by + vh * (fy - fy / s), wy1 = by + vh * (fy + (1 - fy) / s);
    const dentro = cab.filter(c => c.x0 >= wx0 - 1e-6 && c.x1 <= wx1 + 1e-6 && c.y0 >= wy0 - 1e-6 && c.y1 <= wy1 + 1e-6);
    if (!dentro.length) continue;
    // composição: o grupo de rostos no meio da largura e a ~38% da altura da janela; e perto do centro da imagem
    const gx = (Math.min(...dentro.map(c => c.x0)) + Math.max(...dentro.map(c => c.x1))) / 2;
    const gy = (Math.min(...dentro.map(c => c.y0)) + Math.max(...dentro.map(c => c.y1))) / 2;
    const dx = (gx - (wx0 + wx1) / 2) / (wx1 - wx0), dy = (gy - (wy0 + 0.38 * (wy1 - wy0))) / (wy1 - wy0);
    const nota = [dentro.length, dentro.reduce((t, c) => t + c.peso, 0), -(dx * dx + dy * dy) - 0.05 * Math.abs(gx - 0.5)];
    if (!melhor || nota[0] > melhor.nota[0] || (nota[0] === melhor.nota[0] && (nota[1] > melhor.nota[1] * 1.001 || (nota[1] >= melhor.nota[1] * 0.999 && nota[2] > melhor.nota[2]))))
      melhor = { nota, foco: [fx, fy] };
  }
  return melhor ? { foco: melhor.foco, cabem: melhor.nota[0], total: cab.length } : null;
}

// Python do sistema (para criar o ambiente) e o do ambiente dos rostos.
function pythonDoSistema() {
  for (const [cmd, args] of [['python', []], ['py', ['-3']], ['python3', []]]) {
    const r = spawnSync(cmd, [...args, '--version'], { encoding: 'utf8' });
    if (r.status === 0) return { cmd, args };
  }
  return null;
}
export function pythonDosRostos(ambiente = AMBIENTE) {
  for (const p of [path.join(ambiente, 'Scripts', 'python.exe'), path.join(ambiente, 'bin', 'python')]) if (fs.existsSync(p)) return p;
  return null;
}

// Cria o ambiente na primeira vez (um minuto, ~60 MB). Várias cenas gerando ao mesmo tempo: só uma cria (trava por pasta).
export function prepararRostos({ ambiente = AMBIENTE, log = () => {} } = {}) {
  const pronto = (p) => p && spawnSync(p, ['-c', 'import cv2, numpy'], { encoding: 'utf8' }).status === 0;
  let py = pythonDosRostos(ambiente);
  if (pronto(py)) return py;
  const trava = `${ambiente}.instalando`;
  try { fs.mkdirSync(trava); } catch { return null; }                   // outra cena está instalando: esta segue sem
  try {
    const sis = pythonDoSistema();
    if (!sis) { log('! Rostos: Python não encontrado; o recorte das imagens fica o padrão (rode instalar\\instalar-alinhador.cmd para instalar o Python).'); return null; }
    log('Rostos: preparando o detector na primeira vez (OpenCV, ~60 MB, um minuto)...');
    if (!py) spawnSync(sis.cmd, [...sis.args, '-m', 'venv', ambiente], { encoding: 'utf8' });
    py = pythonDosRostos(ambiente);
    if (!py) { log('! Rostos: não consegui criar o ambiente Python; o recorte fica o padrão.'); return null; }
    const r = spawnSync(py, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--retries', '10', '--resume-retries', '20', 'opencv-python-headless', 'numpy'], { encoding: 'utf8' });
    if (!pronto(py)) { log(`! Rostos: a instalação do OpenCV falhou (${(r.stderr || '').trim().split('\n').slice(-1)[0] ?? ''}); tento de novo no próximo gerar.`); return null; }
    return py;
  } finally { fs.rmSync(trava, { recursive: true, force: true }); }
}

// Rostos de cada imagem (caminhos absolutos): usa o guardado se a imagem não mudou; o resto vai ao detector de uma vez.
// Devolve { <arquivo>: det } (det sem "rostos" quando falhou).
export function rostosDasImagens(arquivos, { python, log = () => {} } = {}) {
  const res = {}, faltam = [], caches = {};
  const assinatura = (a) => { const st = fs.statSync(a); return `${st.size}-${Math.round(st.mtimeMs)}`; };
  const cacheDe = (dir) => caches[dir] ??= (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, CACHE), 'utf8')); } catch { return {}; } })();
  for (const a of [...new Set(arquivos)]) {
    if (!fs.existsSync(a)) continue;
    const c = cacheDe(path.dirname(a))[path.basename(a)];
    if (c && c.assinatura === assinatura(a)) res[a] = c; else faltam.push(a);
  }
  if (!faltam.length) return res;
  python ??= prepararRostos({ log });
  if (!python) return res;
  const tmp = path.join(fs.mkdtempSync(path.join(path.dirname(faltam[0]), '.rostos-')), 'r.json');
  try {
    const r = spawnSync(python, [SCRIPT, tmp, ...faltam], { encoding: 'utf8', maxBuffer: 1 << 24 });
    if (r.status !== 0 || !fs.existsSync(tmp)) { log(`! Rostos: o detector falhou (${(r.stderr || '').split('\n').filter(l => l && !/WARN/.test(l)).slice(-2).join(' | ')}); o recorte fica o padrão.`); return res; }
    const novo = JSON.parse(fs.readFileSync(tmp, 'utf8'));
    for (const a of faltam) {
      const d = novo[a];
      if (!d || d.erro) { log(`! Rostos: ${path.basename(a)}: ${d?.erro ?? 'sem resposta'}`); continue; }
      res[a] = { ...d, assinatura: assinatura(a) };
      cacheDe(path.dirname(a))[path.basename(a)] = res[a];
    }
    for (const [dir, c] of Object.entries(caches)) fs.writeFileSync(path.join(dir, CACHE), JSON.stringify(c, null, 1), 'utf8');
  } finally { fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }
  return res;
}

// Quantos rostos importantes ficam na tela com um foco dado (o escrito à mão, por exemplo), do começo ao fim do zoom.
export function rostosNoRecorte(det, foco, { largura, altura, movimento = 'nenhum', zoom = 0.12 } = {}) {
  const rostos = (det?.rostos ?? []).filter(r => r[2] > 0 && r[3] > 0);
  if (!rostos.length || !det.w || !det.h) return { cabem: 0, total: 0 };
  const maior = Math.max(...rostos.map(area));
  const cab = rostos.filter(r => area(r) >= IMPORTANTE * maior).map(([x, y, l, a]) => ({ x0: Math.max(0, x - 0.35 * l), x1: Math.min(1, x + 1.35 * l), y0: Math.max(0, y - 0.45 * a), y1: Math.min(1, y + 1.25 * a) }));
  const ia = det.w / det.h, fa = largura / altura, vw = ia > fa ? fa / ia : 1, vh = ia > fa ? 1 : ia / fa;
  const s = ZOOM.includes(movimento) ? 1 + zoom : 1, [fx, fy] = foco;
  const bx = (1 - vw) * fx, by = (1 - vh) * fy;
  const wx0 = bx + vw * (fx - fx / s), wx1 = bx + vw * (fx + (1 - fx) / s), wy0 = by + vh * (fy - fy / s), wy1 = by + vh * (fy + (1 - fy) / s);
  const cabem = cab.filter(c => c.x0 >= wx0 - 0.01 && c.x1 <= wx1 + 0.01 && c.y0 >= wy0 - 0.01 && c.y1 <= wy1 + 0.01).length;
  return { cabem, total: cab.length };
}
