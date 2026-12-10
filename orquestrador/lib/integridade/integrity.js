// Cópia de blueprint/src/transcribe/integrity.js (o Blueprint continua com o original). Diferença desta cópia: o teto de duração da palavra em cobertura().
// Integridade da transcrição. Acha trechos em que o ÁUDIO tem fala e a transcrição não tem palavras (o modelo omitiu),
// planeja onde recomeçar a transcrição e emenda o reparo no original. Funções puras: sem DOM, sem rede, sem estado.
// A transcrição é determinística: repetir o MESMO corte repete a omissão. Por isso cada tentativa de reparo começa num ponto diferente.
const SR = 16000, r3 = (x) => Math.round(x * 1000) / 1000;
const percentil = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p / 100 * (s.length - 1)))]; };
const norm = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const valida = (w) => w && typeof w.text === 'string' && Number.isFinite(w.start);
const copia = (w) => ({ ...w, end: Number.isFinite(w.end) ? w.end : w.start });

// Inverte os trechos (de 'val') mais curtos que minLen quadros, desde que estejam entre quadros do valor oposto.
function preenche(act, val, minLen) {
  const n = act.length; let i = 0;
  while (i < n) {
    let j = i; while (j < n && act[j] === act[i]) j++;
    if (act[i] === val && (j - i) < minLen && i > 0 && j < n) for (let k = i; k < j; k++) act[k] = 1 - val;
    i = j;
  }
}

// Onde há fala no áudio (amostras mono). Limiar relativo ao nível de fala (percentil 95) e nunca abaixo de minDb.
// Fecha vãos < 60 ms e remove surtos < 60 ms. 'reliable' = a fala se destaca do piso de ruído (>= minRange dB):
// com música ou ruído constante a máscara não é confiável e o reparo não deve rodar (evita texto inventado).
export function speechActivity(samples, { sr = SR, frame = 0.02, relDb = 35, minDb = -60, minSilence = 0.06, minSpeech = 0.06, minRange = 25 } = {}) {
  const fl = Math.max(1, Math.round(frame * sr)), n = Math.floor(samples.length / fl);
  const out = { frame, seconds: samples.length / sr, active: new Uint8Array(n), refDb: null, thresholdDb: null, floorDb: null, dynamicRangeDb: 0, reliable: false };
  if (!n) return out;
  const db = new Float64Array(n);
  for (let i = 0, a = 0; i < n; i++, a += fl) { let s = 0; for (let j = a; j < a + fl; j++) s += samples[j] * samples[j]; db[i] = 20 * Math.log10(Math.sqrt(s / fl) + 1e-9); }
  const ref = percentil(db, 95), floor = percentil(db, 10), thr = Math.max(ref - relDb, minDb);
  for (let i = 0; i < n; i++) out.active[i] = db[i] > thr ? 1 : 0;
  preenche(out.active, 0, Math.round(minSilence / frame)); preenche(out.active, 1, Math.round(minSpeech / frame));
  return Object.assign(out, { refDb: +ref.toFixed(1), thresholdDb: +thr.toFixed(1), floorDb: +floor.toFixed(1), dynamicRangeDb: +(ref - floor).toFixed(1), reliable: ref - floor >= minRange });
}

// Atividade a partir de intervalos de fala [[início, fim], …] (fixtures e testes).
export function activityFromIntervals(intervals, seconds, frame = 0.02) {
  const n = Math.round(seconds / frame), active = new Uint8Array(n);
  for (const [a, b] of intervals) for (let i = Math.max(0, Math.round(a / frame)); i < Math.min(n, Math.round(b / frame)); i++) active[i] = 1;
  return { frame, seconds, active, refDb: null, thresholdDb: null, floorDb: null, dynamicRangeDb: null, reliable: true };
}

// Quanto uma palavra pode durar de verdade: ~0,12 s por letra + folga (máx. 2,5 s). O Whisper, quando omite um trecho,
// costuma "esticar" a palavra vizinha por cima dele (ex.: "E" de 51,3 a 55,1 s); sem esse teto a lacuna ficaria escondida.
export const duracaoMaxDaPalavra = (texto) => Math.min(2.5, 0.5 + 0.12 * norm(texto).length);

// Quadros cobertos por palavras (cada palavra alargada em 'pad': as bordas reais da fala passam um pouco do tempo da palavra).
// Nesta cópia (fase1), a cobertura de cada palavra vai no máximo até duracaoMaxDaPalavra depois do início.
function cobertura(words, n, frame, pad) {
  const cov = new Uint8Array(n);
  for (const w of words) {
    if (!valida(w)) continue;
    const fim = Math.min(Number.isFinite(w.end) ? w.end : w.start, w.start + duracaoMaxDaPalavra(w.text)), a = Math.max(0, Math.floor((w.start - pad) / frame)), b = Math.min(n, Math.floor((fim + pad) / frame) + 1);
    for (let k = a; k < b; k++) cov[k] = 1;
  }
  return cov;
}

// Segundos de fala (ativa) dentro de [from, to) que nenhuma palavra cobre.
export function speechWithoutWords(words, activity, from, to, pad = 0.15) {
  const { active, frame } = activity, n = active.length, cov = cobertura(words, n, frame, pad);
  let c = 0; for (let i = Math.max(0, Math.floor(from / frame)); i < Math.min(n, Math.ceil(to / frame)); i++) if (active[i] && !cov[i]) c++;
  return r3(c * frame);
}

// Trechos em que há fala no áudio e nenhuma palavra: [{ start, end, speech }] (speech = segundos de fala sem palavra).
// Agrupa a fala descoberta tolerando micro-buracos (tolerance) e funde grupos a menos de 'merge'; só vale com >= minSpeech de fala.
export function findGaps(words, activity, { pad = 0.15, tolerance = 0.3, merge = 1.0, minSpeech = 1.0 } = {}) {
  if (!activity?.active?.length || !Array.isArray(words)) return [];
  const { active, frame } = activity, n = active.length, cov = cobertura(words, n, frame, pad), tol = Math.round(tolerance / frame);
  const un = new Uint8Array(n); for (let i = 0; i < n; i++) un[i] = active[i] && !cov[i] ? 1 : 0;
  const grupos = []; let i = 0;
  while (i < n) {
    if (!un[i]) { i++; continue; }
    let j = i, ultimo = i; while (j < n && j - ultimo <= tol) { if (un[j]) ultimo = j; j++; }
    grupos.push([i, ultimo + 1]); i = ultimo + 1;
  }
  const fund = [];
  for (const [a, b] of grupos) { const p = fund[fund.length - 1]; if (p && (a - p[1]) * frame <= merge) p[1] = b; else fund.push([a, b]); }
  const out = [];
  for (const [a, b] of fund) { let s = 0; for (let k = a; k < b; k++) s += un[k]; if (s * frame >= minSpeech) out.push({ start: r3(a * frame), end: r3(b * frame), speech: r3(s * frame) }); }
  return out;
}

// Pontos médios das pausas (>= minPause) da atividade.
function pausas(activity, minPause) {
  const { active, frame } = activity, n = active.length, out = []; let i = 0;
  while (i < n) { let j = i; while (j < n && active[j] === active[i]) j++; if (!active[i] && (j - i) * frame >= minPause) out.push((i + j) / 2 * frame); i = j; }
  return out;
}

// Onde recomeçar a transcrição para recuperar 'gap': janelas [from, to] que começam numa pausa 'lead' segundos antes da lacuna e
// terminam numa pausa 'tail' segundos depois. Tentativas do mesmo modelo precisam diferir em >= minDelta segundos no início
// (mesmo corte = mesmo resultado); as demais são descartadas. models[i] é o modelo da tentativa i (indefinido = padrão do motor).
export function planRepair(gap, activity, { total = activity?.seconds, leads = [6, 12, 6], tail = 4, models = [], minPause = 0.2, minDelta = 3 } = {}) {
  if (!gap || !activity?.active?.length) return [];
  const mids = pausas(activity, minPause), alvoFim = gap.end + tail, depois = mids.filter(m => m >= alvoFim);
  const to = r3(Math.min(total, Math.max(gap.end, depois.length ? Math.min(...depois) : alvoFim))), out = [];
  leads.forEach((lead, i) => {
    const alvo = gap.start - lead, antes = mids.filter(m => m <= alvo), emPausa = antes.length > 0;
    const a = { from: r3(Math.max(0, emPausa ? Math.max(...antes) : alvo)), to, model: models[i], lead, startsInPause: emPausa };
    if (!out.some(b => b.model === a.model && Math.abs(b.from - a.from) < minDelta)) out.push(a);
  });
  return out;
}

// Emenda o reparo (palavras já na linha do tempo original) no original, dentro de 'gap', por âncoras de TEXTO:
//  - esquerda: última palavra do original que termina até tolL depois do início da lacuna; permanece a do ORIGINAL (tempo bom);
//  - direita: primeira palavra do original que começa depois do início da lacuna; recebe o tempo do REPARO, porque a palavra
//    logo depois de um buraco sai com o início errado.
// Sem âncora de texto, cai para o critério de tempo. Sem palavras entre as âncoras, nada muda (ok: false).
export function spliceWords(base, repaired, gap, { tolL = 0.5, tolR = 1.5 } = {}) {
  const ordena = (l) => (l || []).filter(valida).map(copia).sort((a, b) => a.start - b.start);
  const B = ordena(base), rep = ordena(repaired), sem = { words: B, inserted: 0, anchors: { left: false, right: false }, ok: false };
  if (!B.length || !rep.length || !gap) return sem;
  let L = -1; for (let k = 0; k < B.length; k++) if (B[k].end <= gap.start + tolL) L = k;
  let R = B.length; for (let k = L + 1; k < B.length; k++) if (B[k].start >= gap.start) { R = k; break; }
  const acha = (w, tol) => { let best = -1, bd = Infinity; rep.forEach((r, k) => { const d = Math.abs(r.start - w.start); if (norm(r.text) === norm(w.text) && d <= tol && d < bd) { bd = d; best = k; } }); return best; };
  const i0 = L >= 0 ? acha(B[L], tolL + 0.5) : -1; let j0 = R < B.length ? acha(B[R], tolR) : -1; if (j0 >= 0 && j0 <= i0) j0 = -1;
  const acima = (t) => { const k = rep.findIndex(r => r.start >= t); return k < 0 ? rep.length : k; };
  const lo = i0 >= 0 ? i0 + 1 : acima(L >= 0 ? B[L].end : 0), hi = j0 >= 0 ? j0 : acima(gap.end);
  const meio = lo < hi ? rep.slice(lo, hi) : [];
  if (!meio.length) return { ...sem, anchors: { left: i0 >= 0, right: j0 >= 0 } };
  const words = [...B.slice(0, L + 1), ...meio, ...(j0 >= 0 ? [rep[j0]] : []), ...B.slice(j0 >= 0 ? R + 1 : R)];
  return { words, inserted: meio.length, anchors: { left: i0 >= 0, right: j0 >= 0 }, ok: true };
}
