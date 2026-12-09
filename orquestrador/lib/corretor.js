import { norm } from './texto.js';

// Corretor da transcrição pelo script: alinha palavra a palavra o que o Whisper ouviu com o texto do script (programação
// dinâmica, como um "diff" de palavras) e usa a grafia do script (acentos, nomes, pontuação, maiúsculas) com o TEMPO do Whisper.
//  - palavra igual ou parecida: fica a do script;
//  - palavra do script que o Whisper não ouviu: entra dividindo o tempo da palavra vizinha;
//  - palavra ouvida que não está no script: SAI do texto (o avatar lê o script palavra por palavra, então é erro de escuta do
//    Whisper, ex.: "sinal em Caim, Tem para que"); vai para o relatório. opcoes.manterExtras = true mantém (fala livre).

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

const CONECTOR = new Set(['de', 'a', 'ao', 'e', 'ate', 'versiculo', 'versiculos', 'capitulo']);

// opcoes.fim: duração do áudio (s), limite para as palavras do fim que o Whisper não ouviu.
export function corrigirComScript(words, scriptTexto, opcoes = {}) {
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

  // Pedaços que o Whisper separou de uma palavra do script viram parte dela (tempo somado), não palavra extra:
  //  - sufixo com hífen: "Coloque" + "-se" → "Coloque-se";
  //  - referência bíblica: "62," + "8." → "62:8,"  ·  "1," "de" "3" "a" "4," → "1:3-4" (números e conectores colados ao versículo).
  const temDigito = (s) => /\d/.test(s.text);
  const fragmento = (w, s, run) => (/^-/.test(w.text) && norm(s.text).endsWith(w.k))
    || (temDigito(s) && (/^\d+$/.test(w.k) || (CONECTOR.has(w.k) && run.some(r => /^\d+$/.test(r.k)))));
  for (let k = 0; k < passos.length; k++) {
    if (!(passos[k].w && !passos[k].s)) continue;
    let a = k; while (a < passos.length && passos[a].w && !passos[a].s) a++;
    const run = passos.slice(k, a).map(x => x.w);
    const par = [passos[k - 1], passos[a]].find(x => x?.w && x.s && x.w.k !== x.s.k && run.every(w => fragmento(w, x.s, run)));
    if (par) {
      const ts = [par.w, ...run];
      par.w = { ...par.w, start: Math.min(...ts.map(w => w.start)), end: Math.max(...ts.map(w => w.end)) };
      passos.splice(k, a - k); k--;
    } else k = a - 1;
  }

  // Ordem trocada pelo Whisper ("chama E Isaac." para "chama Isaque. E"; "ameaça. Não é uma" para "Não é uma ameaça"): a palavra
  // do script "não ouvida" e a "extra" perto dela são a mesma palavra. Viram um par (grafia e lugar do script, tempo ouvido).
  // Até 2 passos: basta serem parecidas; 3 ou 4 passos: precisam ser iguais. No meio, só pares já casados.
  const trocadas = [];
  for (let k = 0; k < passos.length; k++) {
    if (!(passos[k].s && !passos[k].w)) continue;
    for (const o of [1, -1, 2, -2, 3, -3, 4, -4]) {
      const q = k + o, x = passos[q], dist = Math.abs(o);
      if (!x?.w || x.s || parecida(x.w.k, passos[k].s.k) < (dist <= 2 ? 0.5 : 1)) continue;
      let meioOk = true; for (let m = Math.min(k, q) + 1; m < Math.max(k, q); m++) if (!(passos[m].w && passos[m].s)) meioOk = false;
      if (!meioOk) continue;
      passos[k] = { w: x.w, s: passos[k].s, trocada: true }; trocadas.push(passos[k]);
      passos.splice(q, 1); if (q < k) k--;
      break;
    }
  }

  const out = [], rel = { iguais: 0, corrigidas: [], faltando: [], extras: [] };
  const ctx = (k) => passos.slice(Math.max(0, k - 3), k + 4).map(x => (x.s ?? x.w).text).join(' ');
  passos.forEach((x, k) => {
    if (x.w && x.s) {
      if (x.trocada) rel.corrigidas.push(`"${x.w.text}" → "${x.s.text}" (o Whisper trocou a ordem)`);
      else if (x.w.k === x.s.k) rel.iguais++; else rel.corrigidas.push(`"${x.w.text}" → "${x.s.text}"`);
      out.push({ text: x.s.text, start: x.w.start, end: x.w.end });
    } else if (x.w) {
      rel.extras.push(`"${x.w.text}" em ${x.w.start.toFixed(1)} s (…${ctx(k)}…)`);
      if (opcoes.manterExtras) out.push({ text: x.w.text, start: x.w.start, end: x.w.end });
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
    let ini = ant ? (ant.start + ant.end) / 2 : prox.start, fim = ant ? ant.end : (prox.start + prox.end) / 2;
    // no fim da fala (o Whisper às vezes para antes): ~0,4 s por palavra depois da última ouvida, sem passar do fim do áudio
    // vizinha "esticada" (o Whisper estende a palavra seguinte, ou a anterior, sobre o trecho que pulou: "Três" com 2,8 s):
    // as palavras que faltam ocupam esse tempo, e a vizinha fica com ~0,4 s
    const longa = (x) => x && x.end - x.start > 1.0;
    if (ant && !prox) { ini = ant.end; fim = ant.end + 0.4 * qtd; if (opcoes.fim != null) fim = Math.max(ini + 0.05 * qtd, Math.min(fim, opcoes.fim)); }
    else if (longa(prox)) { ini = ant ? ant.end : prox.start; fim = prox.end - 0.4; prox.start = fim; }
    else if (longa(ant)) { ini = ant.start + 0.4; fim = ant.end; ant.end = ini; }
    else if (ant) ant.end = ini; else prox.start = fim;
    for (let q = 0; q < qtd; q++) { const t0 = ini + (fim - ini) * q / qtd; out[k + q].start = Math.round(t0 * 1000) / 1000; out[k + q].end = Math.round((ini + (fim - ini) * (q + 1) / qtd) * 1000) / 1000; }
    k = a - 1;
  }
  // depois de desfazer uma troca, os tempos voltam à ordem do texto (a palavra fica no lugar; os tempos trocam entre vizinhas)
  for (let mudou = trocadas.length > 0, voltas = 0; mudou && voltas < 10; voltas++) {
    mudou = false;
    for (let k = 0; k + 1 < out.length; k++) if (out[k].start > out[k + 1].start) {
      const a = out[k], b = out[k + 1]; [a.start, b.start] = [b.start, a.start]; [a.end, b.end] = [b.end, a.end]; mudou = true;
    }
  }
  rel.taxa = W.length ? rel.iguais / W.length : 0;
  return { words: out.map(w => ({ text: w.text, start: w.start, end: w.end })), relatorio: rel };
}
