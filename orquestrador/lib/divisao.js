import { ocorrencias } from './ancoras.js';
import { tokens } from './texto.js';

// Vídeo único (o avatar gravado de uma vez, sem um arquivo por cena): acha onde cada cena começa na transcrição
// do vídeo inteiro (já corrigida pelo script) e corta no meio da pausa entre a última palavra de uma cena e a primeira da seguinte.
// words: [{ text, start, end }]; falas: texto falado de cada cena, na ordem. Devolve { inicios, cortes } ou { erro }.
export function cortesDasCenas(words, falas) {
  const inicios = [0], cortes = [];
  for (let k = 1; k < falas.length; k++) {
    const alvo = tokens(falas[k]), desde = inicios.at(-1) + 1;
    let i = null;
    for (let n = Math.min(10, alvo.length); n >= 3 && i == null; n--) {
      const oc = ocorrencias(words, alvo.slice(0, n).join(' '), desde);
      if (oc.length === 1 || (oc.length && n <= 5)) i = oc[0].i;          // começo longo e único; curto, aceita o 1º depois da cena anterior
    }
    if (i == null || i <= desde - 1) return { erro: `não achei na fala o começo da cena ${k + 1} ("${falas[k].split(/\s+/).slice(0, 8).join(' ')}...")` };
    inicios.push(i);
    const a = words[i - 1].end, b = words[i].start;
    cortes.push(Math.round(((a + b) / 2) * 1000) / 1000);
  }
  return { inicios, cortes };
}

// Palavras de [ini, fim) com o tempo contado a partir de ini.
export function trechoDasPalavras(words, ini, fim) {
  const r = (t) => Math.round(Math.max(0, t - ini) * 1000) / 1000;
  return words.filter(w => w.start >= ini && w.start < fim).map(w => ({ ...w, start: r(w.start), end: r(Math.min(w.end, fim)) }));
}
