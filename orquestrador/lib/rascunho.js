import { ocorrencias } from './ancoras.js';
import { norm, tokens } from './texto.js';

// Rascunho automático da Folha Mestre de uma cena, a partir da transcrição (já corrigida pelo script) e das
// "Sugestões de edição" do roteiro. Sem IA: regras fixas do canal.
//  - detectado na fala: gancho (1ª pergunta da cena 1), referências bíblicas (selo no canto + citação da leitura),
//    falas entre aspas (citação), listas de 3 itens parecidos (palavras), números grandes (número),
//    inscrição (cena 1 no meio; última cena nos "comentários") e encerramento ("Até o próximo vídeo");
//  - vindo das sugestões: texto do gancho, frases de efeito (painel com 2 linhas) e shorts.
// Cada evento só entra se a folha continuar válida (validar = montarPlano do gerar); o que não couber vira aviso.

// ---------------- Sugestões de edição (fim do roteiro) ----------------
// **Gancho na tela:** E quando a promessa demora?
// **Paleta:** caramelo
// **Shorts:**
// - sinceridade: `E olha a reação de Abrão,` ... `e não para fora dela.`
// **Frases de efeito:**
// - Cena 1: `Que Deus não se ofende com a nossa honestidade.` → Deus não se ofende / com a nossa honestidade / realce: honestidade
export function lerSugestoes(texto) {
  const t = String(texto ?? '').replace(/\r\n/g, '\n');
  const ini = t.search(/^#{2,4}\s*Sugest[õo]es de edi[çc][ãa]o/im);
  const s = { gancho: null, paleta: null, shorts: [], frases: [] };
  if (ini < 0) return s;
  const bloco = t.slice(ini);
  s.gancho = /\*\*Gancho[^*]*:\*\*\s*(.+)/i.exec(bloco)?.[1]?.replace(/^["“`]|["”`]$/g, '').trim() || null;
  s.paleta = /\*\*Paleta[^*]*:\*\*\s*`?([\w-]+)/i.exec(bloco)?.[1]?.toLowerCase() ?? null;
  for (const m of bloco.matchAll(/^\s*[-*]\s*(?:short-)?([\w-]+)\s*:\s*`([^`]+)`\s*(?:\.\.\.|…|→|->|até|a)\s*`([^`]+)`/gim))
    if (!/^cena$/i.test(m[1])) s.shorts.push({ nome: m[1].toLowerCase(), de: m[2].trim(), ate: m[3].trim() });
  for (const m of bloco.matchAll(/^\s*[-*]\s*Cena\s*(\d+)\s*:\s*`([^`]+)`\s*(?:→|->|=>)\s*(.+)$/gim)) {
    const partes = m[3].split('/').map(x => x.trim()).filter(Boolean);
    const realce = partes.filter(p => /^realce\s*:/i.test(p)).map(p => p.replace(/^realce\s*:\s*/i, '').replace(/^["“]|["”]$/g, ''));
    const linhas = partes.filter(p => !/^realce\s*:/i.test(p)).map(p => p.replace(/^["“]|["”]$/g, '')).slice(0, 2);
    if (linhas.length) s.frases.push({ cena: Number(m[1]), trecho: m[2].trim(), linhas, realce });
  }
  return s;
}

// ---------------- Ajudas sobre a transcrição ----------------
const semReticencias = (t) => { const x = String(t).replace(/(\.\.\.|…)+$/, ''); return /[.?!]["”]?$/.test(x) ? x : t; };   // "prometido?..." -> "prometido?"
const fimForte = (t) => { const x = semReticencias(t); return /[.?!]["”]?$/.test(x) && !/\.\.\.["”]?$/.test(x); };
const abreAspas = (t) => /^["“]/.test(t);
const fechaAspas = (t) => /["”][.,!?;:…]*$/.test(String(t).replace(/(\.\.\.|…)+$/, '')) && !/^["“][^"”]*$/.test(t);
const maiuscula = (t) => /^["“]?[A-ZÀ-Ý]/.test(t ?? '');
const limpa = (t) => String(t).replace(/^["“(]+|[.,;:!?"”)…]+$/g, '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ARTIGOS = new Set(['o', 'a', 'os', 'as', 'um', 'uma', 'e', 'ou']);

// Fim de frase: ponto/interrogação/exclamação, ou "..." seguido de maiúscula.
export function fimDaFrase(words, i) {
  for (let k = i; k < words.length; k++) {
    const t = words[k].text;
    if (fimForte(t) || (/\.\.\.["”]?$/.test(t) && maiuscula(words[k + 1]?.text)) || k === words.length - 1) return k;
  }
  return words.length - 1;
}
export function frases(words) {
  const out = [];
  for (let i = 0; i < words.length;) { const j = fimDaFrase(words, i); out.push({ i, j }); i = j + 1; }
  return out;
}

const texto = (words, a, b) => words.slice(a, b + 1).map(w => w.text).join(' ');
// "de"/"em": o menor trecho a partir de i (3+ palavras) que só aparece uma vez na cena.
export function ancoraDe(words, i, min = 3) {
  for (let n = min; n <= 10 && i + n <= words.length; n++) {
    const f = texto(words, i, i + n - 1);
    if (tokens(f).length >= Math.min(min, words.length - i) && ocorrencias(words, f).length === 1) return f;
  }
  return null;
}
// "ate": o menor trecho terminando em j cuja 1ª ocorrência depois de i termina exatamente em j.
export function ancoraAte(words, i, j, min = 2) {
  for (let n = min; n <= 10 && j - n + 1 >= i; n++) {
    const f = texto(words, j - n + 1, j);
    if (ocorrencias(words, f, i)[0]?.j === j) return f;
  }
  return texto(words, i, j);
}

// ---------------- Referências bíblicas ----------------
const LIVROS = Object.fromEntries(Object.entries({
  genesis: 'Gn', exodo: 'Êx', levitico: 'Lv', numeros: 'Nm', deuteronomio: 'Dt', josue: 'Js', juizes: 'Jz', rute: 'Rt',
  samuel: 'Sm', reis: 'Rs', cronicas: 'Cr', esdras: 'Ed', neemias: 'Ne', ester: 'Et', jo: 'Jó', salmos: 'Sl', salmo: 'Sl',
  proverbios: 'Pv', eclesiastes: 'Ec', canticos: 'Ct', isaias: 'Is', jeremias: 'Jr', lamentacoes: 'Lm', ezequiel: 'Ez',
  daniel: 'Dn', oseias: 'Os', joel: 'Jl', amos: 'Am', obadias: 'Ob', jonas: 'Jn', miqueias: 'Mq', naum: 'Na', habacuque: 'Hc',
  sofonias: 'Sf', ageu: 'Ag', zacarias: 'Zc', malaquias: 'Ml', mateus: 'Mt', marcos: 'Mc', lucas: 'Lc', joao: 'Jo', atos: 'At',
  romanos: 'Rm', corintios: 'Co', galatas: 'Gl', efesios: 'Ef', filipenses: 'Fp', colossenses: 'Cl', tessalonicenses: 'Ts',
  timoteo: 'Tm', tito: 'Tt', filemom: 'Fm', hebreus: 'Hb', tiago: 'Tg', pedro: 'Pe', judas: 'Jd', apocalipse: 'Ap',
}));
const PREFIXO = { 1: '1', 2: '2', 3: '3', primeira: '1', primeiro: '1', segunda: '2', segundo: '2', terceira: '3', terceiro: '3' };

// [{ i, j, ref, livro, cap, versiculo, leituraDireta }]: i..j = palavras da referência ("Salmos 62:8,"); leituraDireta = termina em ":".
// "no versículo 6" sozinho: usa o capítulo principal do vídeo (o mais citado), ou o da última referência.
export function referencias(words, principal = null) {
  const out = [];
  let atual = null;                                          // livro e capítulo da última referência (para "no versículo 6")
  for (let k = 0; k < words.length; k++) {
    const kk = norm(words[k].text);
    if (LIVROS[kk]) {
      let a = k, pre = '';
      if (PREFIXO[norm(words[k - 1]?.text)]) { a = k - 1; pre = PREFIXO[norm(words[k - 1].text)]; }
      let b = k + 1, num = words[b]?.text ?? '';
      if (/^cap[ií]tulo/i.test(num)) { b++; num = words[b]?.text ?? ''; }
      const m = /^(\d+)(?::(\d+(?:-\d+)?))?([.,:;!?"”]*)$/.exec(num);
      if (!m) continue;
      if (b === k + 1 && !m[2] && LIVROS[kk] && ['Jó', 'Dn', 'Jn', 'Rt', 'Et', 'Js', 'Jd'].includes(LIVROS[kk])) continue;   // nome de pessoa + número
      let vers = m[2] ?? null, fimRef = b;
      if (!vers && /^vers[ií]culos?$/i.test(limpa(words[b + 1]?.text ?? '')) && /^\d+/.test(words[b + 2]?.text ?? '')) { vers = /^\d+(?:-\d+)?/.exec(words[b + 2].text)[0]; fimRef = b + 2; }
      atual = { livro: `${pre}${LIVROS[kk]}`, cap: m[1] };
      out.push({ i: a, j: fimRef, ...atual, ref: `${pre}${LIVROS[kk]} ${m[1]}${vers ? ':' + vers : ''}`, versiculo: !!vers, leituraDireta: vers != null && /:$/.test(words[fimRef].text) });
      k = fimRef;
    } else if (/^vers[ií]culos?$/i.test(limpa(words[k].text)) && (principal ?? atual) && /^\d+/.test(words[k + 1]?.text ?? '')) {
      const v = /^\d+(?:-\d+)?/.exec(words[k + 1].text)[0], c = principal ?? atual;
      out.push({ i: k, j: k + 1, livro: c.livro, cap: c.cap, ref: `${c.livro} ${c.cap}:${v}`, versiculo: true, leituraDireta: /:$/.test(words[k + 1].text) });
      k++;
    }
  }
  return out;
}

// Capítulo principal do vídeo: o livro+capítulo mais citado nas falas de todas as cenas.
export function capituloPrincipal(listas) {
  const n = new Map();
  for (const w of listas) for (const r of referencias(w)) { const k = `${r.livro} ${r.cap}`; n.set(k, (n.get(k) ?? 0) + 1); }
  const [k] = [...n.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  return k ? { livro: k.slice(0, k.lastIndexOf(' ')), cap: k.slice(k.lastIndexOf(' ') + 1) } : null;
}

// Falas entre aspas: [{ i, j }] (i = palavra que abre, j = a que fecha).
export function aspas(words) {
  const out = [];
  for (let k = 0; k < words.length; k++) {
    if (!abreAspas(words[k].text)) continue;
    let j = k; while (j < words.length && !fechaAspas(words[j].text)) j++;
    if (j < words.length) { out.push({ i: k, j }); k = j; }
  }
  return out;
}

// ---------------- Listas e números ----------------
// Listas de 3+ trechos curtos e parecidos dentro de uma frase ("nunca X, nunca Y, nunca Z"; "a conta que não fecha, a porta que não abre, ...").
export function listas(words) {
  const out = [];
  for (const f of frases(words)) {
    const segs = []; let a = f.i;
    for (let k = f.i; k <= f.j; k++) if (/[,;]$/.test(words[k].text) || /\.\.\.$/.test(words[k].text) || k === f.j) { segs.push({ i: a, j: k }); a = k + 1; }
    for (const s of segs) while (s.i < s.j && ['e', 'ou', 'mas'].includes(norm(words[s.i].text))) s.i++;
    const chave = (s) => words.slice(s.i, s.j + 1).map(w => norm(w.text)).filter(x => x && !ARTIGOS.has(x));
    for (let x = 0; x + 2 < segs.length; x++) {
      const tri = segs.slice(x, x + 3).map(s => ({ ...s }));
      // "...significa nunca ter dúvidas, nunca questionar, nunca sentir medo": o 1º item começa na palavra que se repete
      const k1 = chave(tri[1])[0];
      if (k1 && k1 === chave(tri[2])[0]) { const p = words.slice(tri[0].i, tri[0].j + 1).map(w => norm(w.text)).lastIndexOf(k1); if (p > 0) tri[0].i += p; }
      const igual = (ks) => ks.every(k => k.length >= 1 && k.length <= 6) && [0, 1, 2].some(p => ks.every(k => k[p] && k[p] === ks[0][p]));
      if (!igual(tri.map(chave))) {               // "Olhe a conta que não fecha, a porta que não abre, ...": o 1º item é o fim do trecho
        const n = tri[1].j - tri[1].i + 1;
        if (tri[0].j - tri[0].i + 1 <= n) continue;
        tri[0].i = tri[0].j - n + 1;
        if (!igual(tri.map(chave))) continue;
      }
      out.push(tri); x += 2;
    }
  }
  return out;
}

const NUM = { dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100,
  duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500,
  seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900, mil: 1000 };
const UNID = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
// Números falados (>= 10) seguidos de um substantivo: [{ i, j, valor, rotulo }].
export function numeros(words, ocupado = () => false) {
  const out = [];
  for (let k = 0; k < words.length; k++) {
    if (ocupado(k)) continue;
    const kk = norm(words[k].text); let valor = null, j = k;
    if (/^\d+$/.test(kk) && !/:/.test(words[k].text)) valor = Number(kk);
    else if (NUM[kk] != null) {
      valor = NUM[kk];
      while (norm(words[j + 1]?.text) === 'e' && (NUM[norm(words[j + 2]?.text)] ?? UNID[norm(words[j + 2]?.text)]) != null) { valor += NUM[norm(words[j + 2].text)] ?? UNID[norm(words[j + 2].text)]; j += 2; }
      if (norm(words[j + 1]?.text) === 'mil' && valor < 1000) { valor *= 1000; j++; }
    }
    if (valor == null || valor < 10 || /[.,;:!?]$/.test(words[j].text)) continue;
    if (norm(words[j + 1]?.text) === 'e') continue;                 // "vinte e poucos": número aproximado, fica de fora
    // rótulo: o substantivo seguinte, mais "de X" ("anos de aflição")
    const rot = [], s1 = limpa(words[j + 1]?.text ?? '');
    if (!s1 || ARTIGOS.has(norm(s1)) || s1.length < 3) continue;
    rot.push(s1.toLowerCase());
    if (!/[.,;:!?…]$/.test(words[j + 1].text) && ['de', 'do', 'da', 'dos', 'das'].includes(norm(words[j + 2]?.text)) && limpa(words[j + 3]?.text ?? ''))
      rot.push(norm(words[j + 2].text), limpa(words[j + 3].text).toLowerCase());
    out.push({ i: k, j: j + rot.length, valor, rotulo: rot.join(' ') });
    k = j + rot.length;
  }
  return out;
}

const MARCAS_MEIO = ['sabe o que', 'e sabe', 'pense nisso', 'humanamente falando', 'preste atencao', 'perceba'];

// ---------------- Rascunho ----------------
// words: transcrição da cena; cena: número; ultima: é a última cena; sugestoes: lerSugestoes(); validar(eventos, saidas) -> erros[].
export function rascunhoDaCena(words, { cena = 1, ultima = false, sugestoes = {}, validar = () => [], base = [], principal = null } = {}) {
  const avisos = [], cand = [], usado = new Set();
  const marcar = (i, j) => { for (let k = i; k <= j; k++) usado.add(k); };
  const livre = (i, j) => { for (let k = i; k <= j; k++) if (usado.has(k)) return false; return true; };
  const cont = {};
  const id = (p) => `${p}${(cont[p] = (cont[p] ?? 0) + 1)}`;
  const trecho = (i, j) => ({ de: ancoraDe(words, i), ate: ancoraAte(words, i, j) });
  const fala = (i, j) => `"${texto(words, i, j).slice(0, 60)}${j - i > 9 ? '…' : ''}"`;

  // gancho: a 1ª pergunta da cena 1 (nos primeiros 25 s)
  if (cena === 1) {
    const q = words.findIndex(w => /\?["”]?$/.test(semReticencias(w.text)));
    if (q >= 0 && words[q].end < 25) {
      const tx = sugestoes.gancho ?? (q < 10 ? limpa(texto(words, 0, q)) + '?' : null);
      if (tx) { cand.push({ prio: 1, ev: { id: 'g1', tipo: 'gancho', ...trecho(0, q), texto: tx } }); marcar(0, q); }
      else avisos.push('Gancho: a 1ª pergunta é longa e o roteiro não tem "**Gancho na tela:**"; ficou sem gancho (escreva o texto à mão).');
    }
  }

  // referências: selo no canto; com leitura (aspas ou "Livro 1:2:" seguido do texto) também a citação
  const qs = aspas(words);
  let capituloSo = 0;
  for (const r of referencias(words, principal)) {
    if (!r.versiculo && capituloSo++) continue;              // "Gênesis 15" sem versículo: só o 1º selo da cena
    let leitura = qs.find(q => q.i > r.j && q.i - r.j <= 6);
    if (!leitura && r.leituraDireta) leitura = { i: r.j + 1, j: fimDaFrase(words, r.j + 1) };
    const fimSelo = leitura ? leitura.j : Math.min(fimDaFrase(words, r.j), r.j + 12);
    cand.push({ prio: 2, ev: { id: id('r'), tipo: 'referencia', painel: false, ...trecho(r.i, fimSelo), ref: r.ref } });
    if (leitura && leitura.j - leitura.i >= 2 && leitura.j - leitura.i <= 45) {
      cand.push({ prio: 2, ev: { id: id('c'), tipo: 'citacao', ...trecho(leitura.i, leitura.j) } });
      leitura.usada = true; marcar(leitura.i, leitura.j);
    }
    marcar(r.i, r.j);
  }
  // falas entre aspas sem referência: citação
  for (const q of qs) if (!q.usada && q.j - q.i >= 3 && q.j - q.i <= 45 && livre(q.i, q.j)) { cand.push({ prio: 3, ev: { id: id('c'), tipo: 'citacao', ...trecho(q.i, q.j) } }); marcar(q.i, q.j); }

  // frases de efeito das sugestões (painel com 2 linhas, no máximo ~6,5 s)
  for (const f of (sugestoes.frases ?? []).filter(x => x.cena === cena)) {
    const alvo = tokens(f.trecho);
    let oc = ocorrencias(words, alvo.join(' '))[0];
    if (!oc) { const a = ocorrencias(words, alvo.slice(0, 4).join(' '))[0], b = a && ocorrencias(words, alvo.slice(-3).join(' '), a.i)[0]; if (a && b) oc = { i: a.i, j: b.j }; }
    if (!oc) { avisos.push(`Frase "${f.linhas.join(' / ')}": o trecho \`${f.trecho}\` não está na fala da cena ${cena}.`); continue; }
    let { i, j } = oc;
    while (i < j - 2 && words[j].end - words[i].start > 6.5) i++;
    if (i !== oc.i) avisos.push(`Frase "${f.linhas.join(' / ')}": trecho longo demais para 7 s; começa em ${fala(i, i + 3)}.`);
    const ev = { id: id('f'), tipo: 'frase', ...trecho(i, j), linhas: [], realce: f.realce.length ? f.realce : [] };
    if (f.linhas.length === 1) ev.linhas.push({ texto: f.linhas[0], em: texto(words, i, Math.min(j, i + 2)) });
    else {
      const meio = words[i].start + (words[j].end - words[i].start) * 0.4;
      let s = words.findIndex((w, k) => k > i && k <= j && w.start >= meio);
      const virg = words.slice(i, j).findIndex((w, k) => k >= 1 && /[,;]$/.test(w.text) && k + i + 1 <= j - 1);
      if (virg >= 0) s = i + virg + 1;
      if (s < 0 || s > j) s = Math.max(i + 1, j - 1);
      ev.linhas.push({ texto: f.linhas[0], em: texto(words, i, Math.min(s - 1, i + 2)) }, { texto: f.linhas[1], em: texto(words, s, Math.min(j, s + 2)) });
    }
    if (!ev.realce.length) ev.realce = [f.linhas.at(-1).split(/\s+/).sort((a, b) => b.length - a.length)[0]];
    cand.push({ prio: 2, ev }); marcar(i, j);
  }

  // listas de 3: palavras
  for (const tri of listas(words)) {
    if (!livre(tri[0].i, tri[2].j)) continue;
    const itens = tri.map(s => {
      const ws = words.slice(s.i, s.j + 1).map(w => limpa(w.text)).filter(Boolean);
      return { texto: cap(ws.slice(0, 6).join(' ')), em: texto(words, s.i, Math.min(s.j, s.i + 2)) };
    });
    cand.push({ prio: 4, ev: { id: id('p'), tipo: 'palavras', ...trecho(tri[0].i, tri[2].j), itens } }); marcar(tri[0].i, tri[2].j);
  }

  // números grandes: no máximo 1 por cena
  const nums = numeros(words, (k) => usado.has(k));
  if (nums[0]) { const n = nums[0]; cand.push({ prio: 5, ev: { id: 'n1', tipo: 'numero', em: ancoraDe(words, n.i), valor: n.valor, rotulo: n.rotulo, duracao: 4 } }); }

  // inscrição: cena 1, numa marca do canal depois de 40% da fala; última cena, no pedido de comentário
  const fs_ = frases(words), total = words.at(-1).end;
  if (cena === 1) {
    const f = fs_.find(x => words[x.i].start >= total * 0.4 && MARCAS_MEIO.some(m => tokens(texto(words, x.i, x.i + 3)).join(' ').startsWith(m.replace(/ /g, ' '))));
    // sem marca do canal: a 1ª frase que começa entre 45% e 75% da cena e não está coberta por outro evento
    const g = f ?? fs_.find(x => words[x.i].start >= total * 0.45 && words[x.i].start <= total * 0.75 && livre(x.i, Math.min(x.j, x.i + 8)));
    if (g) cand.push({ prio: 3, ev: { id: 'i1', tipo: 'inscricao', em: ancoraDe(words, g.i, 4), duracao: 5.5, texto: 'Está gostando do vídeo?' } });
    else avisos.push('Inscrição: não achei lugar para o lembrete no meio da cena 1; ficou sem.');
  }
  if (ultima) {
    const k = words.findIndex(w => norm(w.text) === 'comentarios');
    if (k >= 0) {
      const d = words.slice(Math.max(0, k - 5), k).findIndex(w => norm(w.text) === 'deixe');
      cand.push({ prio: 3, ev: { id: cena === 1 ? 'i2' : 'i1', tipo: 'inscricao', em: ancoraDe(words, d >= 0 ? Math.max(0, k - 5) + d : Math.max(0, k - 3), 4), duracao: 5.5, texto: 'Gostou do vídeo?' } });
    }
    // encerramento: a despedida ("Até o próximo vídeo", "Nos vemos..."); sem ela, a última frase da fala
    const fimV = ['ate o proximo video', 'nos vemos', 'ate a proxima', 'ate o proximo'].map(f => ocorrencias(words, f).at(-1)).find(Boolean);
    const ultimaF = frases(words).at(-1);
    const iEnc = fimV ? fimV.i : ultimaF.i;
    cand.push({ prio: 1, ev: { id: 'e1', tipo: 'encerramento', em: ancoraDe(words, iEnc, Math.min(3, words.length - iEnc)) ?? texto(words, iEnc, Math.min(words.length - 1, iEnc + 2)) } });
    if (!fimV) avisos.push(`Encerramento: sem "Até o próximo vídeo" / "Nos vemos"; ficou na última frase (${fala(iEnc, iEnc + 4)}).`);
  }

  // shorts das sugestões que caem nesta cena
  const saidas = [{ id: 'completo', formato: '16:9' }];
  for (const s of sugestoes.shorts ?? []) {
    // tolerante: o avatar às vezes fala uma palavra a mais ou a menos ("registra a luta"); tenta começos e fins mais curtos
    const iniT = tokens(s.de), fimT = tokens(s.ate);
    const a = [6, 4, 3].map(n => ocorrencias(words, iniT.slice(0, n).join(' '))).find(o => o.length === 1)?.[0];
    if (!a) continue;
    const b = [5, 3, 2].map(n => ocorrencias(words, fimT.slice(-n).join(' '), a.i)[0]).find(Boolean);
    if (!b) continue;                                     // começo parecido numa cena, mas o short não está nela (o rascunho avisa se não achar em nenhuma)
    const dur = words[b.j].end - words[a.i].start;
    if (dur > 60) avisos.push(`Short "${s.nome}": ${dur.toFixed(0)} s (mais de 60 s; o YouTube Shorts aceita até 3 min, mas o ideal é até 55 s).`);
    saidas.push({ id: `short-${s.nome}`, formato: '9:16', ...trecho(a.i, b.j) });
  }

  // validação incremental: entra em ordem de prioridade; o que quebrar a folha fica de fora (com aviso)
  for (const c of cand) if (!c.ev.de && !c.ev.em) { avisos.push(`${c.ev.id} (${c.ev.tipo}): não achei uma âncora única na fala; ficou de fora.`); c.fora = true; }
  const base0 = validar([...base], saidas).length;
  const aceitos = [];
  for (const c of [...cand].filter(c => !c.fora).sort((a, b) => a.prio - b.prio)) {
    const ev = Object.fromEntries(Object.entries(c.ev).filter(([, v]) => v != null));
    const erros = validar([...base, ...aceitos, ev], saidas);
    if (erros.length > base0) avisos.push(`${ev.id} (${ev.tipo}) ficou de fora: ${erros.at(-1)}`);
    else aceitos.push(ev);
  }
  const ordem = (e) => { const r = ocorrencias(words, e.de ?? e.em)[0]; return r ? words[r.i].start : 0; };
  aceitos.sort((a, b) => ordem(a) - ordem(b));
  const seq = {};                                            // ids na ordem em que aparecem: r1, r2, c1, c2...
  for (const e of aceitos) { const p = e.id.replace(/\d+$/, ''); e.id = `${p}${(seq[p] = (seq[p] ?? 0) + 1)}`; }
  return { eventos: aceitos, saidas, avisos };
}
