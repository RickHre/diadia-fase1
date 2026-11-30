// Lê a transcrição produzida pelo Blueprint. Aceita:
//   • o JSON do projeto exportado pelo Blueprint ({ fala: [{text,start,end}], cards: [...] })
//   • { words: [{text,start,end}] } (formato das fixtures)
//   • um array [{text,start,end}]
// Devolve as palavras em ordem de tempo, só as que têm tempo numérico.
export function palavrasDaTranscricao(json) {
  const lista = Array.isArray(json) ? json
    : json?.fala?.length ? json.fala
    : json?.words?.length ? json.words
    : (json?.cards || []).flatMap(c => c.words || []);
  const words = lista
    .filter(w => w && typeof w.start === 'number' && String(w.text ?? '').trim())
    .map(w => ({ text: String(w.text).trim(), start: w.start, end: typeof w.end === 'number' ? w.end : w.start + 0.3 }))
    .flatMap(separarPalavras)
    .sort((a, b) => a.start - b.start);
  if (!words.length) throw new Error('A transcrição não tem palavras com tempo (esperado: "fala", "words" ou um array de {text,start,end}).');
  return words;
}

// Correção feita no Blueprint pode juntar várias palavras num item só ("100%" -> "cem por cento"):
// separa e divide o tempo do item entre elas, proporcional ao tamanho de cada uma.
function separarPalavras(w) {
  const partes = w.text.split(/\s+/);
  if (partes.length < 2) return [w];
  const total = partes.reduce((s, p) => s + p.length, 0), dur = Math.max(0, w.end - w.start);
  let t = w.start;
  return partes.map((p, k) => {
    const fim = k === partes.length - 1 ? w.end : t + dur * p.length / total;
    const r = { text: p, start: Math.round(t * 1000) / 1000, end: Math.round(fim * 1000) / 1000 };
    t = fim; return r;
  });
}
