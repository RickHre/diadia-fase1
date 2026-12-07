// Cópia de blueprint/src/transcribe/times.js (o Blueprint continua com o original; mantenha os dois iguais).
// Tempos coerentes: nenhuma palavra termina depois do início da seguinte e todas têm duração mínima.
// O Whisper (Groq) devolve palavras que se sobrepõem por alguns centésimos, principalmente em áudio longo
// (a Groq processa em janelas de ~30 s, e o problema aparece perto de 30 s, 60 s…). Os cards herdam esses tempos.
// Devolve { words, ajustes }: cópia ordenada por início + quantas palavras tiveram início/fim corrigidos.
export function fixOverlaps(words, min = 0.02) {
  const w = words.map(x => ({ ...x })).sort((a, b) => a.start - b.start), r3 = (x) => +x.toFixed(3); let ajustes = 0;
  for (let i = 0; i < w.length; i++) {
    const a = w[i], n = w[i + 1];
    if (!(a.end >= a.start + min)) { a.end = r3(a.start + min); if (!(a.end - a.start > min)) ajustes += 0; }      // duração mínima (sem fim, zero ou negativa)
    if (!n) break;
    if (n.start < a.start + min) { n.start = r3(a.start + min); ajustes++; }                                    // mesmo início: empurra a seguinte
    if (a.end > n.start + 1e-9) { a.end = n.start; ajustes++; }                                                  // sobreposição: corta o fim
  }
  return { words: w, ajustes };
}
