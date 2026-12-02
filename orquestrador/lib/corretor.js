import { norm } from './texto.js';

// Corretor da transcrição pelo script: alinha palavra a palavra o que o Whisper ouviu com o texto do script (programação
// dinâmica, como um "diff" de palavras) e usa a grafia do script (acentos, nomes, pontuação, maiúsculas) com o TEMPO do Whisper.
//  - palavra igual ou parecida: fica a do script;
//  - palavra do script que o Whisper não ouviu: entra dividindo o tempo da palavra vizinha;
//  - palavra que o avatar falou e não está no script: fica como o Whisper ouviu, e vai para o relatório.

function parecida(a, b) {                       // 0..1, pelas letras em comum (distância de edição)
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}

// Palavras do script com a pontuação colada (o "..." solto vai para a palavra anterior).
export function palavrasDoScript(texto) {
  const out = [];
  for (const p of String(texto ?? '').split(/\s+/).filter(Boolean)) {
    const k = norm(p);
    if (k) out.push({ text: p, k });
    else if (out.length) out[out.length - 1].text += p.startsWith('"') || p.startsWith('“') ? '' : p;
  }
  return out;
}

export function corrigirComScript(words, scriptTexto) {
  const S = palavrasDoScript(scriptTexto), W = words.map(w => ({ ...w, k: norm(w.text) }));
  const n = W.length, m = S.length, INS = 1, DEL = 1;
  const custo = (w, s) => w.k === s.k ? 0 : parecida(w.k, s.k) >= 0.6 ? 0.5 : 1.6;
  // d[i][j] = custo de alinhar W[0..i) com S[0..j); guarda o caminho em p (0 = par, 1 = só W, 2 = só S)
  const d = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), p = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) { d[i][0] = i * INS; p[i][0] = 1; }
  for (let j = 1; j <= m; j++) { d[0][j] = j * DEL; p[0][j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = d[i - 1][j - 1] + custo(W[i - 1], S[j - 1]), b = d[i - 1][j] + INS, c = d[i][j - 1] + DEL;
    if (a <= b && a <= c) { d[i][j] = a; p[i][j] = 0; } else if (b <= c) { d[i][j] = b; p[i][j] = 1; } else { d[i][j] = c; p[i][j] = 2; }
  }
  const passos = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    const t = p[i][j];
    if (t === 0) { passos.push({ w: W[--i], s: S[--j] }); } else if (t === 1) { passos.push({ w: W[--i] }); } else { passos.push({ s: S[--j] }); }
  }
  passos.reverse();

  const out = [], rel = { iguais: 0, corrigidas: [], faltando: [], extras: [] };
  const ctx = (k) => passos.slice(Math.max(0, k - 3), k + 4).map(x => (x.s ?? x.w).text).join(' ');
  passos.forEach((x, k) => {
    if (x.w && x.s) {
      if (x.w.k === x.s.k) rel.iguais++; else rel.corrigidas.push(`"${x.w.text}" → "${x.s.text}"`);
      out.push({ text: x.s.text, start: x.w.start, end: x.w.end });
    } else if (x.w) {
      rel.extras.push(`"${x.w.text}" em ${x.w.start.toFixed(1)} s (…${ctx(k)}…)`);
      out.push({ text: x.w.text, start: x.w.start, end: x.w.end });
    } else {
      rel.faltando.push(`"${x.s.text}" (…${ctx(k)}…)`);
      out.push({ text: x.s.text, start: null, end: null });
    }
  });
  // palavras do script sem tempo: dividem o tempo da palavra anterior (ou da seguinte, no começo)
  for (let k = 0; k < out.length; k++) {
    if (out[k].start != null) continue;
    let a = k; while (a < out.length && out[a].start == null) a++;
    const ant = out[k - 1], prox = out[a], qtd = a - k;
    const base = ant ?? prox;
    if (!base) break;
    const ini = ant ? (ant.start + ant.end) / 2 : prox.start, fim = ant ? ant.end : (prox.start + prox.end) / 2;
    if (ant) ant.end = ini; else prox.start = fim;
    for (let q = 0; q < qtd; q++) { const t0 = ini + (fim - ini) * q / qtd; out[k + q].start = Math.round(t0 * 1000) / 1000; out[k + q].end = Math.round((ini + (fim - ini) * (q + 1) / qtd) * 1000) / 1000; }
    k = a - 1;
  }
  rel.taxa = W.length ? rel.iguais / W.length : 0;
  return { words: out.map(w => ({ text: w.text, start: w.start, end: w.end })), relatorio: rel };
}
