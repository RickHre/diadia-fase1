import { norm, tokens } from './texto.js';

// Resolve âncoras de texto em índices de palavras da transcrição.
// Uma frase casa quando suas palavras (normalizadas) aparecem em sequência na transcrição.

// Todas as ocorrências da frase a partir do índice `desde`: [{ i, j }] (j = índice da última palavra, inclusive).
export function ocorrencias(words, frase, desde = 0) {
  const alvo = tokens(frase), chaves = words.map(w => norm(w.text)), out = [];
  if (!alvo.length) return out;
  for (let i = desde; i <= chaves.length - alvo.length; i++) {
    let k = 0;
    while (k < alvo.length && chaves[i + k] === alvo[k]) k++;
    if (k === alvo.length) out.push({ i, j: i + alvo.length - 1 });
  }
  return out;
}

// Sugestão para frase não encontrada: o trecho da transcrição que mais se parece (mais palavras em comum na janela).
function sugestao(words, frase) {
  const alvo = tokens(frase), chaves = words.map(w => norm(w.text));
  if (!alvo.length) return null;
  let melhor = null;
  for (let i = 0; i < chaves.length; i++) {
    const janela = chaves.slice(i, i + alvo.length);
    const comuns = alvo.filter((t, k) => janela[k] === t).length;
    if (comuns && (!melhor || comuns > melhor.comuns)) melhor = { i, comuns };
  }
  return melhor ? words.slice(melhor.i, melhor.i + alvo.length).map(w => w.text).join(' ') : null;
}

// Resolve uma frase: devolve { i, j } ou { erro }.
// ocorrencia (1, 2, ...) escolhe entre repetições; sem ela, frase repetida é erro (nunca chute).
export function resolverFrase(words, frase, { ocorrencia, desde = 0, campo = 'frase' } = {}) {
  const achadas = ocorrencias(words, frase, desde);
  if (!achadas.length) {
    const s = sugestao(words, frase);
    return { erro: `${campo} "${frase}" não encontrada na transcrição${s ? ` (mais parecido: "${s}")` : ''}` };
  }
  if (ocorrencia != null) {
    const a = achadas[ocorrencia - 1];
    return a ?? { erro: `${campo} "${frase}": pediu a ocorrência ${ocorrencia}, mas só há ${achadas.length}` };
  }
  if (achadas.length > 1) {
    const tempos = achadas.map(a => words[a.i].start.toFixed(2).replace('.', ',') + ' s').join(', ');
    return { erro: `${campo} "${frase}" aparece ${achadas.length} vezes (${tempos}); use "ocorrencia"` };
  }
  return achadas[0];
}

// Resolve o "quando" de um evento ou saída: { em } (pontual) ou { de, ate } (trecho), ou { t, ate_t } (segundos).
// Devolve { inicio, fim|null, pontual, i, j } em segundos, ou { erro }.
export function resolverQuando(words, ev) {
  if (typeof ev.t === 'number') {
    const fim = typeof ev.ate_t === 'number' ? ev.ate_t : null;
    return { inicio: ev.t, fim, pontual: fim == null, absoluto: true };
  }
  if (ev.em != null) {
    const r = resolverFrase(words, ev.em, { ocorrencia: ev.ocorrencia, campo: 'em' });
    if (r.erro) return r;
    return { inicio: words[r.i].start, fim: null, pontual: true, i: r.i, j: r.j, fimFala: words[r.j].end };
  }
  if (ev.de != null && ev.ate != null) {
    const a = resolverFrase(words, ev.de, { ocorrencia: ev.ocorrencia, campo: 'de' });
    if (a.erro) return a;
    const b = resolverFrase(words, ev.ate, { ocorrencia: 1, desde: a.i, campo: 'ate' });  // primeira ocorrência depois do "de"
    if (b.erro) return { erro: b.erro.replace('não encontrada', 'não encontrada depois do "de"') };
    return { inicio: words[a.i].start, fim: words[b.j].end, pontual: false, i: a.i, j: b.j };
  }
  return { erro: 'sem âncora: use "em", ou "de" + "ate", ou "t"' };
}
