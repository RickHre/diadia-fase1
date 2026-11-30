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
    .sort((a, b) => a.start - b.start);
  if (!words.length) throw new Error('A transcrição não tem palavras com tempo (esperado: "fala", "words" ou um array de {text,start,end}).');
  return words;
}
