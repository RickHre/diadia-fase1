// Cópia de blueprint/src/transcribe/repair.js (o Blueprint continua com o original; mantenha os dois iguais).
// Reparo automático: para cada trecho com fala no áudio e sem palavras, retranscreve só aquele intervalo com contexto
// (começando antes, em pausas diferentes a cada tentativa) e emenda o resultado. O motor é injetado:
//   engine(samplesDaJanela, { model, language, seconds, from }) => Promise<[{ text, start, end }]>   (tempos relativos à janela)
// Nunca lança exceção: um erro do motor interrompe o reparo e é devolvido em 'error' junto do que já foi recuperado.
import { speechActivity, findGaps, planRepair, spliceWords, speechWithoutWords } from './integrity.js';

const SR = 16000, r3 = (x) => Math.round(x * 1000) / 1000, fmt = (s) => s.toFixed(1).replace('.', ',');

export async function repairGaps(words, samples, engine, { models = [], leads, tail, language, activity, sr = SR, maxAttempts = 3, maxGaps = 5, accept = { abs: 1.0, rel: 0.1 }, onStatus = () => {} } = {}) {
  const base = (words || []).map(w => ({ ...w })).sort((a, b) => a.start - b.start);
  const out = { words: base, gaps: [], repaired: [], unresolved: [], log: [] };
  const act = activity || speechActivity(samples, { sr });
  if (!act.reliable) { out.skipped = 'audio_nao_confiavel'; return out; }       // música/ruído: a máscara de fala não é confiável
  out.gaps = findGaps(base, act);
  if (!out.gaps.length) return out;
  const fila = [...out.gaps].sort((a, b) => b.speech - a.speech), tratar = fila.slice(0, maxGaps);
  let cur = base, feitos = 0;
  try {
    for (const gap of tratar) {
      const tentativas = planRepair(gap, act, { total: act.seconds, models, leads, tail }).slice(0, maxAttempts); let ok = false;
      for (let k = 0; k < tentativas.length && !ok; k++) {
        const at = tentativas[k];
        onStatus(`Integridade: trecho sem transcrição em ${fmt(gap.start)}–${fmt(gap.end)} s · retranscrevendo com contexto (tentativa ${k + 1}/${tentativas.length})…`);
        const got = await engine(samples.subarray(Math.round(at.from * sr), Math.round(at.to * sr)), { model: at.model, language, seconds: at.to - at.from, from: at.from });
        const deslocadas = (got || []).map(w => ({ ...w, start: r3(w.start + at.from), end: r3(w.end + at.from) }));
        const sp = spliceWords(cur, deslocadas, gap), resto = sp.ok ? speechWithoutWords(sp.words, act, gap.start, gap.end) : gap.speech;
        ok = sp.ok && resto <= Math.max(accept.abs, accept.rel * gap.speech);                // só aceita se a lacuna de fato foi preenchida
        out.log.push({ gap: { start: gap.start, end: gap.end }, tentativa: k + 1, modelo: at.model, from: at.from, to: at.to, palavras: deslocadas.length, inseridas: sp.inserted, restante: resto, aceita: ok });
        if (ok) { cur = sp.words; out.repaired.push({ gap, tentativa: k + 1, modelo: at.model, inseridas: sp.inserted }); }
      }
      if (!ok) out.unresolved.push(gap);
      feitos++;
    }
  } catch (e) { out.error = { message: String(e?.message || e) }; }
  out.unresolved.push(...tratar.slice(feitos), ...fila.slice(maxGaps));                 // não tratados (erro do motor ou acima de maxGaps)
  out.words = cur;
  return out;
}
