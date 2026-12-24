import { ocorrencias } from './ancoras.js';
import { norm, tokens } from './texto.js';
import { ITEM_MAX, LINHA_MAX, palavrasDoItem } from './plano.js';
// Duração de um short: o YouTube Shorts aceita até 3 min; abaixo de 20 s não dá para ter gancho, desenvolvimento e virada.
export const SHORT_MIN = 20, SHORT_MAX = 180;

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
  const s = { gancho: null, paleta: null, cenario: null, trilha: null, shorts: [], frases: [], destaques: [] };
  if (ini < 0) return s;
  const bloco = t.slice(ini);
  s.gancho = /\*\*Gancho[^*]*:\*\*\s*(.+)/i.exec(bloco)?.[1]?.replace(/^["“`]|["”`]$/g, '').trim() || null;
  s.paleta = /\*\*Paleta[^*]*:\*\*\s*`?([\w-]+)/i.exec(bloco)?.[1]?.toLowerCase() ?? null;
  s.cenario = /^\*\*Cen[áa]rio do avatar:\*\*[ \t]*`?([\w-]+)/im.exec(bloco)?.[1]?.toLowerCase() ?? null;   // foto de canal/identidade/avatar (lib/cenarios.js)
  s.trilha = /\*\*Trilha[^*]*:\*\*\s*`?([\w.-]+)/i.exec(bloco)?.[1]?.toLowerCase() ?? null;      // música de canal/trilhas (nome ou pedaço dele)
  for (const m of bloco.matchAll(/^\s*[-*]\s*(?:short-)?([\w-]+)\s*:\s*`([^`]+)`\s*(?:\.\.\.|…|→|->|até|a)\s*`([^`]+)`/gim))
    if (!/^cena$/i.test(m[1])) s.shorts.push({ nome: m[1].toLowerCase(), de: m[2].trim(), ate: m[3].trim() });
  const partesDe = (txt) => {
    const partes = String(txt ?? '').split('/').map(x => x.trim()).filter(Boolean), tira = (p) => p.replace(/^["“]|["”]$/g, '');
    const campo = (nome) => partes.filter(p => new RegExp(`^${nome}\\s*:`, 'i').test(p)).map(p => tira(p.replace(new RegExp(`^${nome}\\s*:\\s*`, 'i'), '')));
    return { realce: campo('realce'), rotulo: campo('r[óo]tulo')[0] ?? null, itens: partes.filter(p => !/^(realce|r[óo]tulo)\s*:/i.test(p)).map(tira) };
  };
  for (const m of bloco.matchAll(/^\s*[-*]\s*Cena\s*(\d+)\s*:\s*`([^`]+)`\s*(?:→|->|=>)\s*(.+)$/gim)) {
    const { realce, rotulo, itens } = partesDe(m[3]), linhas = itens.slice(0, 2);
    if (linhas.length) s.frases.push({ cena: Number(m[1]), trecho: m[2].trim(), linhas, realce, ...(rotulo ? { rotulo } : {}) });
  }
  // Destaques na tela (a regra dos 7 s): "- Cena 1 · texto: `trecho` → Item / Item", "· painel: `trecho` → linha / linha / realce: x / rótulo: y",
  // "· assinatura: ..." (igual ao painel, mas leve, no canto inferior direito do 16:9), "· grave: `trecho`" (som grave com aproximação leve).
  for (const m of bloco.matchAll(/^\s*[-*]\s*Cena\s*(\d+)\s*[·•:,\-–]\s*(texto|painel|assinatura|grave)\s*:\s*`([^`]+)`(?:\s*(?:→|->|=>)\s*(.+))?\s*$/gim)) {
    const tipo = m[2].toLowerCase(), { realce, rotulo, itens } = partesDe(m[4]);
    if (tipo === 'painel' || tipo === 'assinatura') { if (itens.length) s.frases.push({ cena: Number(m[1]), trecho: m[3].trim(), linhas: itens.slice(0, 2), realce, ...(rotulo ? { rotulo } : {}), ...(tipo === 'assinatura' ? { estilo: tipo } : {}) }); }
    else s.destaques.push({ cena: Number(m[1]), tipo, trecho: m[3].trim(), itens: itens.slice(0, 4) });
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
// "no versículo 6" sozinho: usa o capítulo da última referência da cena ("Gênesis 45:5 ... no versículo 8" = Gn 45:8;
// "Salmos 105:17 ... o versículo 19" = Sl 105:19); sem referência antes na cena, o capítulo principal do vídeo (o mais citado).
export function referencias(words, principal = null) {
  const out = [];
  const vistos = [];                                         // último versículo de cada capítulo citado na cena
  const lembra = (r, v) => { const n = parseInt(String(v ?? '').split('-').at(-1)); if (n) vistos.push({ livro: r.livro, cap: r.cap, v: n }); };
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
      atual = { livro: `${pre}${LIVROS[kk]}`, cap: m[1] }; lembra(atual, vers);
      out.push({ i: a, j: fimRef, ...atual, ref: `${pre}${LIVROS[kk]} ${m[1]}${vers ? ':' + vers : ''}`, versiculo: !!vers, leituraDireta: vers != null && /:$/.test(words[fimRef].text) });
      k = fimRef;
    } else if (/^vers[ií]culos?$/i.test(limpa(words[k].text)) && (principal ?? atual) && /^\d+/.test(words[k + 1]?.text ?? '')) {
      const v = /^\d+(?:-\d+)?/.exec(words[k + 1].text)[0], n = parseInt(v), ultimo = vistos.at(-1);
      // "versículo 22" depois de Gn 14:20 ... Hb 7:2 é Gn 14:22: se não continua a última citação, vale a que ele continua (até 5 versículos)
      const segue = (x) => n > x.v && n - x.v <= 5;
      const volta = atual && ultimo && !segue(ultimo) ? vistos.findLast((x, q) => segue(x) && !vistos.slice(q + 1).some(y => y.livro === x.livro && y.cap === x.cap)) : null;
      const c = volta ? { livro: volta.livro, cap: volta.cap } : atual ?? principal;
      const mudou = !!volta && (c.livro !== atual.livro || c.cap !== atual.cap);
      if (volta) atual = c;
      lembra(c, v);
      out.push({ i: k, j: k + 1, livro: c.livro, cap: c.cap, ref: `${c.livro} ${c.cap}:${v}`, versiculo: true, leituraDireta: /:$/.test(words[k + 1].text), ...(mudou ? { mudou } : {}) });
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
    else if (NUM[kk] != null || (UNID[kk] != null && norm(words[k + 1]?.text) === 'mil')) {   // "dois mil" começa no "dois"
      const v = (w) => NUM[norm(w)] ?? UNID[norm(w)];
      const somar = () => { while (norm(words[j + 1]?.text) === 'e' && v(words[j + 2]?.text) != null && !/[.,;:!?]$/.test(words[j].text)) { valor += v(words[j + 2].text); j += 2; } };
      valor = v(kk); somar();
      if (norm(words[j + 1]?.text) === 'mil' && valor < 1000 && !/[.,;:!?]$/.test(words[j].text)) { valor *= 1000; j++; somar(); }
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

// Itens de um destaque de texto: cada item aparece quando a 1ª palavra forte dele é falada (em ordem, dentro do trecho);
// sem palavra igual, os itens se distribuem pelo trecho.
export function itensNoTrecho(words, i, j, itens) {
  let cur = i;
  return itens.map((tx, n) => {
    // a palavra mais longa do item é a mais segura ("São anjos": "anjos", não o "são" de "não são homens");
    // achada, volta até onde o item começa, se as palavras de antes também batem
    const tk = tokens(tx), chaves = tk.filter(t => t.length > 2 && !ARTIGOS.has(t)).sort((a, b) => b.length - a.length);
    let k = -1;
    for (const c of chaves) {
      k = words.findIndex((w, x) => x >= cur && x <= j && norm(w.text) === c);
      if (k < 0) continue;
      const pos = tk.indexOf(c);
      for (let v = pos; v > 0; v--) if (k - v >= cur && tk.slice(0, v).every((t, q) => norm(words[k - v + q].text) === t)) { k -= v; break; }
      break;
    }
    if (k < 0) k = Math.min(j, Math.max(cur, i + Math.round((j - i) * n / itens.length)));
    cur = k + 1;
    return { texto: tx, em: texto(words, k, Math.min(j, k + 2)) };
  });
}

// Contagem anunciada seguida da lista: "Três ordens: não olhe, não pare, suba o monte." -> palavras com os itens.
const CONTA = { dois: 2, duas: 2, tres: 3, quatro: 4 };
export function contagens(words) {
  const out = [];
  for (let k = 0; k + 2 < words.length; k++) {
    const n = CONTA[norm(words[k].text)];
    if (!n || !/[:,]$/.test(words[k + 1].text)) continue;
    if (k > 0 && !/[.?!:…]["”]?$/.test(words[k - 1].text)) continue;            // a contagem abre a frase ("Três ordens:", não "suas duas filhas,")
    const itens = []; let a = k + 2, x = a;
    for (; x < words.length && itens.length < n; x++) {
      if (/[,;.!?…]["”]?$/.test(words[x].text) || x === words.length - 1) { itens.push({ i: a, j: x }); a = x + 1; if (fimForte(words[x].text)) break; }
    }
    if (itens.length !== n || itens.some(t => t.j - t.i + 1 > 5)) continue;
    out.push({ i: k, j: itens.at(-1).j, itens: itens.map(t => ({ texto: cap(limpa(texto(words, t.i, t.j)).replace(/[,;]/g, '')), em: texto(words, t.i, Math.min(t.j, t.i + 2)) })) });
    k = itens.at(-1).j;
  }
  return out;
}

// Dois trechos curtos seguidos (até 5 palavras, separados por ponto ou dois-pontos) que começam ou terminam com a mesma palavra.
export function anaforas(words) {
  const segs = []; let a = 0;
  for (let k = 0; k < words.length; k++) if (/[.!?:;…]["”]?$/.test(words[k].text) || k === words.length - 1) { segs.push({ i: a, j: k }); a = k + 1; }
  // dentro de um trecho, a última oração depois de vírgula também vale ("..., mas que muda tudo, alguém naquela casa está demorando.")
  const fimDe = (s) => { let i = s.i; for (let k = s.j - 1; k >= s.i; k--) if (/[,]$/.test(words[k].text)) { i = k + 1; break; } return { i, j: s.j }; };
  const pal = (s) => words.slice(s.i, s.j + 1).map(w => norm(w.text)).filter(x => x && !['e', 'mas', 'a', 'o'].includes(x));
  const out = [];
  for (let x = 0; x + 1 < segs.length; x++) {
    const A = fimDe(segs[x]), B = segs[x + 1], pa = pal(A), pb = pal(B);
    if (pa.length < 2 || pb.length < 2 || pa.length > 5 || pb.length > 5) continue;
    if (!(pa[0] === pb[0] || pa.at(-1) === pb.at(-1))) continue;
    const it = (s) => ({ texto: cap(limpa(texto(words, s.i, s.j)).replace(/[,;:]/g, '')), em: texto(words, s.i, Math.min(s.j, s.i + 2)) });
    out.push({ i: A.i, j: B.j, itens: [it(A), it(B)] }); x++;
  }
  return out;
}

const MARCAS_MEIO = ['sabe o que', 'e sabe', 'pense nisso', 'humanamente falando', 'preste atencao', 'perceba'];

// Leitura de uma referência: as aspas logo depois dela. Com fala no meio ("o versículo 5 traz o detalhe que quase ninguém percebe:"),
// vale até LEITURA_LONGE palavras, desde que a frase não termine antes, não venha outra referência e seja um texto de verdade (5+ palavras).
// Uma ou duas palavras entre aspas ('usa este mesmo verbo para "confundamos"') são menção, não leitura, a não ser coladas na
// referência ou depois de "diz".
const LEITURA_LONGE = 15;
const DIZ = /^(diz|dizem|disse|declara|afirma|responde|resume|completa|continua)$/;
export function leituraDe(words, r, qs, refs = []) {
  const q = qs.find(x => x.i > r.j);
  if (!q || q.i - r.j > LEITURA_LONGE || refs.some(x => x !== r && x.i > r.j && x.i < q.i)) return null;
  const n = q.j - q.i + 1, meio = words.slice(r.j + 1, q.i).map(w => w.text);
  if (q.i - r.j > 6) return n >= 5 && ![words[r.j].text, ...meio].some(fimForte) ? q : null;
  return n >= 3 || !meio.length || DIZ.test(norm(meio.at(-1))) ? q : null;
}

const GANCHO_MAX = 10;                                         // s; a pergunta da abertura pode vir tarde: o texto não espera por ela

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
      // pergunta tardia: o gancho sai no fim de uma frase (até ~10 s) e antes do 1º destaque do roteiro, que senão ficaria de fora
      let fim = q;
      if (words[q].end - words[0].start > GANCHO_MAX) {
        const comeco = (t) => ocorrencias(words, tokens(t).slice(0, 4).join(' '))[0]?.i ?? Infinity;
        const textos = [...(sugestoes.destaques ?? []).filter(d => d.tipo !== 'grave'), ...(sugestoes.frases ?? [])].filter(d => d.cena === cena).map(d => comeco(d.trecho)).filter(i => i > 0);
        const fins = frases(words).map(f => f.j).filter(j => j < q && j < Math.min(Infinity, ...textos));
        fim = fins.findLast(j => words[j].end - words[0].start <= GANCHO_MAX) ?? fins[0] ?? q;
      }
      const tx = sugestoes.gancho ?? (q < 10 ? limpa(texto(words, 0, q)) + '?' : null);
      if (tx) { cand.push({ prio: 1, ev: { id: 'g1', tipo: 'gancho', ...trecho(0, fim), texto: tx } }); marcar(0, fim); }
      else avisos.push('Gancho: a 1ª pergunta é longa e o roteiro não tem "**Gancho na tela:**"; ficou sem gancho (escreva o texto à mão).');
    }
  }

  // referências: selo no canto; com leitura (aspas ou "Livro 1:2:" seguido do texto) também a citação
  const qs = aspas(words);
  let capituloSo = 0;
  const refs = referencias(words, principal);
  for (const r of refs) {
    if (!r.versiculo && capituloSo++) continue;              // "Gênesis 15" sem versículo: só o 1º selo da cena
    let leitura = leituraDe(words, r, qs, refs);
    if (!leitura && r.leituraDireta) leitura = { i: r.j + 1, j: fimDaFrase(words, r.j + 1) };
    // padrão do canal: a Bíblia (selo) só aparece antes de uma leitura explícita; citar o livro/versículo sem ler não chama a Bíblia
    if (!leitura) { marcar(r.i, r.j); continue; }
    // leitura em partes: aspas que abrem logo depois das que fecharam (sem fala no meio) continuam o mesmo versículo;
    // o selo fica até o fim da última parte, e cada parte ganha a sua citação
    const partes = [leitura];
    for (let q; (q = qs.find(x => x.i === partes.at(-1).j + 1)); ) partes.push(q);
    const fimSelo = partes.at(-1).j;
    cand.push({ prio: 2, ev: { id: id('r'), tipo: 'referencia', painel: false, ...trecho(r.i, fimSelo), ref: r.ref } });
    for (const q of partes) if (q.j - q.i >= 2 && q.j - q.i <= 45) {
      cand.push({ prio: 2, ev: { id: id('c'), tipo: 'citacao', ...trecho(q.i, q.j) } });
      q.usada = true; marcar(q.i, q.j);
    }
    if (r.mudou) avisos.push(`Selo ${r.ref}: a fala só diz "${texto(words, r.i, r.j)}"; usei o livro que a numeração continua. Confira.`);
    marcar(r.i, r.j);
  }
  // falas entre aspas sem referência: citação
  for (const q of qs) if (!q.usada && q.j - q.i >= 3 && q.j - q.i <= 45 && livre(q.i, q.j)) { cand.push({ prio: 3, ev: { id: id('c'), tipo: 'citacao', ...trecho(q.i, q.j) } }); marcar(q.i, q.j); }

  // trecho do roteiro na fala: inteiro, ou pelo começo (4 palavras) e fim (3 palavras)
  const acharTrecho = (t) => {
    const alvo = tokens(t);
    let oc = ocorrencias(words, alvo.join(' ')).find(o => livre(o.i, o.j)) ?? ocorrencias(words, alvo.join(' '))[0];
    if (!oc) { const a = ocorrencias(words, alvo.slice(0, 4).join(' '))[0], b = a && ocorrencias(words, alvo.slice(-3).join(' '), a.i)[0]; if (a && b) oc = { i: a.i, j: b.j }; }
    return oc ?? null;
  };

  // Padrão do canal: a lista da lateral direita (palavras) é só para listas de 3, itens de 1 a 3 palavras ("As amigas / A casa / Uma vida inteira");
  // 1 ou 2 itens viram assinatura (canto inferior direito, sem mover o avatar); 4 itens e "1º detalhe" viram painel, sem o grave.
  const painelDeItens = (i, j, itens, prio, rotulo = null) => {
    const leve = !rotulo && itens.length <= 2;
    const jFala = j;                                                                     // a fala do destaque (o resto só segura a tela)
    const linhas = itens.length > 2 ? [itens.slice(0, 2).join(' / '), itens.slice(2).join(' / ')] : itens;
    const tx = (x) => typeof x === 'string' ? x : x.texto;
    // frase: no máximo ~7 s; corta o começo do trecho (até a 1ª linha), depois o fim
    const k0 = ocorrencias(words, itensNoTrecho(words, i, j, linhas.map(tx))[0].em, i)[0]?.i ?? i;
    while (i < k0 && words[j].end - words[i + 1].start >= 3 && words[j].end - words[i].start > 6.5) i++;
    while (j > i + 2 && words[j].end - words[i].start > 6.5) j--;
    let ls = itensNoTrecho(words, i, j, linhas.map(tx));
    // a última linha precisa ficar um pouco na tela: o painel segura até ~1,8 s depois dela (dentro dos 7 s)
    const kU = ocorrencias(words, ls.at(-1).em, i)[0]?.i;              // só segura a tela: não toma a fala seguinte
    if (kU != null) { while (j + 1 < words.length && words[j].end - words[kU].start < 1.8 && words[j + 1].end - words[i].start <= 6.5) j++; ls = itensNoTrecho(words, i, j, linhas.map(tx)); }
    const realce = [tx(linhas.at(-1)).split(/\s+/).map(limpa).sort((a, b) => b.length - a.length)[0]];
    cand.push({ prio, ev: { id: id('f'), tipo: 'frase', ...trecho(i, j), ...(leve ? { estilo: 'assinatura' } : {}), ...(rotulo ? { rotulo } : {}), som: 'painel-sobe', linhas: ls, realce } }); marcar(i, jFala);
  };

  // destaques do roteiro (regra dos 7 s): texto = lista curta na lateral direita; grave = som grave + aproximação leve
  for (const d of (sugestoes.destaques ?? []).filter(x => x.cena === cena)) {
    const oc = acharTrecho(d.trecho);
    if (!oc) { avisos.push(`Destaque (${d.tipo}): o trecho \`${d.trecho}\` não está na fala da cena ${cena}.`); continue; }
    let { i, j } = oc;
    if (d.tipo === 'grave') {
      while (j > i + 1 && words[j].end - words[i].start > 4.5) j--;
      cand.push({ prio: 2, ev: { id: id('k'), tipo: 'camera', ...trecho(i, j), movimento: 'aproximar', som: 'impacto' } });
      continue;
    }
    while (j + 1 < words.length && words[j].end - words[i].start < 3) j++;          // texto na tela por pelo menos ~3 s
    const itens = (d.itens.length ? d.itens : [limpa(texto(words, i, j))]).slice(0, 4);
    // "1º detalhe", "2º detalhe"...: sempre painel, com o número como rótulo acima ("1º detalhe" / O corpo saiu / porque foi puxado)
    if (/^\d+\s*[º°ª]/.test(itens[0]) && itens.length > 1) { painelDeItens(i, j, itens.slice(1), 2, itens[0].replace('°', 'º')); continue; }
    if (itens.length === 3 && !/^\d+\s*[º°ª]/.test(itens[0])) {
      const longos = itens.filter(t => palavrasDoItem(t) > ITEM_MAX);
      if (longos.length) avisos.push(`Destaque (texto) na cena ${cena}: ${longos.map(t => `"${t}"`).join(', ')} com mais de ${ITEM_MAX} palavras; a lista da lateral pede itens de 1 a ${ITEM_MAX} palavras.`);
      cand.push({ prio: 2, ev: { id: id('p'), tipo: 'palavras', ...trecho(i, j), itens: itensNoTrecho(words, i, j, itens) } }); marcar(i, j);
    }
    else {
      const longas = itens.length <= 2 ? itens.filter(t => palavrasDoItem(t) > LINHA_MAX) : [];
      if (longas.length) avisos.push(`Destaque (texto) na cena ${cena}: ${longas.map(t => `"${t}"`).join(', ')} com mais de ${LINHA_MAX} palavras; no painel, cada linha é um resumo de até ${LINHA_MAX} palavras.`);
      painelDeItens(i, j, itens, 2);
    }
  }

  // frases de efeito das sugestões (painel com 2 linhas, no máximo ~6,5 s)
  for (const f of (sugestoes.frases ?? []).filter(x => x.cena === cena)) {
    const oc = acharTrecho(f.trecho);
    if (!oc) { avisos.push(`Frase "${f.linhas.join(' / ')}": o trecho \`${f.trecho}\` não está na fala da cena ${cena}.`); continue; }
    const longas = f.linhas.filter(t => palavrasDoItem(t) > LINHA_MAX);
    if (longas.length) avisos.push(`Painel na cena ${cena}: ${longas.map(t => `"${t}"`).join(', ')} com mais de ${LINHA_MAX} palavras; cada linha do painel é um resumo de até ${LINHA_MAX} palavras.`);
    let { i, j } = oc;
    while (i < j - 2 && words[j].end - words[i].start > 6.5) i++;
    if (i !== oc.i) avisos.push(`Frase "${f.linhas.join(' / ')}": trecho longo demais para 7 s; começa em ${fala(i, i + 3)}.`);
    const ev = { id: id('f'), tipo: 'frase', ...trecho(i, j), ...(f.estilo ? { estilo: f.estilo } : {}), ...(f.rotulo ? { rotulo: f.rotulo } : {}), linhas: [], realce: f.realce.length ? f.realce : [] };
    if (f.linhas.length === 1) ev.linhas.push({ texto: f.linhas[0], em: texto(words, i, Math.min(j, i + 2)) });
    else {
      const meio = words[i].start + (words[j].end - words[i].start) * 0.4;
      let s = words.findIndex((w, k) => k > i && k <= j && w.start >= meio);
      const virg = words.slice(i, j).findIndex((w, k) => k >= 1 && /[,;]$/.test(w.text) && k + i + 1 <= j - 1);
      if (virg >= 0) s = i + virg + 1;
      if (s < 0 || s > j) s = Math.max(i + 1, j - 1);
      // trecho curto ('Esse é o segundo "Eia".'): a 2ª linha precisa de tempo na tela, senão o plano recusa a frase. Entra uma ou duas
      // palavras antes; se nem assim der, a frase segura um pouco da fala seguinte (sem tomar a de outro evento)
      const tarde = () => words[j].end - words[s].start < 0.65;
      while (s > i + 1 && tarde()) s--;
      if (tarde()) { const j0 = j; while (j + 1 < words.length && !usado.has(j + 1) && tarde()) j++; if (j !== j0) Object.assign(ev, trecho(i, j)); }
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

  // rede de segurança (sem o roteiro marcar): "Três ordens: não olhe, não pare, suba o monte" e
  // pares que se repetem ("Ló demorava. A mulher demorava."; "alguém está demorando. Alguém não consegue sair.")
  for (const d of [...contagens(words), ...anaforas(words)]) {
    if (!livre(d.i, d.j)) continue;
    if (d.itens.length === 3) { cand.push({ prio: 4, ev: { id: id('p'), tipo: 'palavras', ...trecho(d.i, d.j), itens: d.itens } }); marcar(d.i, d.j); }
    else painelDeItens(d.i, d.j, d.itens.map(x => x.texto), 4);
  }

  // números grandes: no máximo 1 por cena
  const nums = numeros(words, (k) => usado.has(k));
  if (nums[0]) { const n = nums[0]; cand.push({ prio: 5, ev: { id: 'n1', tipo: 'numero', em: ancoraDe(words, n.i), valor: n.valor, rotulo: n.rotulo, duracao: 4 } }); }

  // inscrição: cena 1, numa marca do canal depois de 40% da fala; última cena, no pedido de comentário.
  // Fora das imagens (b-roll): o cartão fica embaixo à esquerda, onde vai o título da imagem.
  const imagens = base.filter(b => b.tipo === 'broll' && b.de).map(b => ocorrencias(words, b.de)[0]).filter(Boolean)
    .map(o => [words[o.i].start - 0.5, words[o.i].start + 7.5]);
  const semImagem = (x) => { const t0 = words[x.i].start; return !imagens.some(([a, b]) => t0 < b && t0 + 5.5 > a); };
  const fs_ = frases(words).filter(semImagem), total = words.at(-1).end;
  if (cena === 1) {
    const f = fs_.find(x => words[x.i].start >= total * 0.4 && MARCAS_MEIO.some(m => tokens(texto(words, x.i, x.i + 3)).join(' ').startsWith(m.replace(/ /g, ' '))));
    // sem marca do canal: a 1ª frase que começa entre 45% e 75% da cena e não está coberta por outro evento (senão, até 85%)
    const g = f ?? [0.75, 0.85].map(ate => fs_.find(x => words[x.i].start >= total * 0.45 && words[x.i].start <= total * ate && livre(x.i, Math.min(x.j, x.i + 8)))).find(Boolean);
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
  // padrão do canal: lembrete de inscrição também nas cenas 3 e 4, perto do fim mas não no fim (o fim do vídeo é do botão
  // do YouTube): a 1ª frase livre entre 65% e 85% da cena, terminando pelo menos 15 s antes do fim
  if (cena >= 3 && !cand.some(c => c.ev.tipo === 'inscricao')) {
    const g = fs_.find(x => words[x.i].start >= total * 0.65 && words[x.i].start <= total * 0.85 && words[x.i].start + 5.5 <= total - 15 && livre(x.i, Math.min(x.j, x.i + 8)));
    if (g) cand.push({ prio: 3, ev: { id: 'i1', tipo: 'inscricao', em: ancoraDe(words, g.i, 4), duracao: 5.5, texto: ultima ? 'Gostou do vídeo?' : 'Está gostando do vídeo?' } });
    else avisos.push(`Inscrição: não achei lugar para o lembrete perto do fim da cena ${cena}; ficou sem.`);
  }

  // shorts das sugestões que caem nesta cena (fora de SHORT_MIN–SHORT_MAX s: aviso)
  const saidas = [{ id: 'completo', formato: '16:9' }];
  for (const s of sugestoes.shorts ?? []) {
    // tolerante: o avatar às vezes fala uma palavra a mais ou a menos ("registra a luta"); tenta começos e fins mais curtos
    const iniT = tokens(s.de), fimT = tokens(s.ate);
    const a = [6, 4, 3].map(n => ocorrencias(words, iniT.slice(0, n).join(' '))).find(o => o.length === 1)?.[0];
    if (!a) continue;
    const b = [5, 3, 2].map(n => ocorrencias(words, fimT.slice(-n).join(' '), a.i)[0]).find(Boolean);
    if (!b) continue;                                     // começo parecido numa cena, mas o short não está nela (o rascunho avisa se não achar em nenhuma)
    const dur = words[b.j].end - words[a.i].start;
    if (dur > SHORT_MAX) avisos.push(`Short "${s.nome}": ${dur.toFixed(0)} s (mais de ${SHORT_MAX} s, o limite do YouTube Shorts).`);
    else if (dur < SHORT_MIN) avisos.push(`Short "${s.nome}": ${dur.toFixed(0)} s (menos de ${SHORT_MIN} s: curto demais para ter gancho e virada).`);
    saidas.push({ id: `short-${s.nome}`, formato: '9:16', ...trecho(a.i, b.j) });
  }

  // validação incremental: entra em ordem de prioridade; o que quebrar a folha fica de fora (com aviso)
  for (const c of cand) if (!c.ev.de && !c.ev.em) { avisos.push(`${c.ev.id} (${c.ev.tipo}): não achei uma âncora única na fala; ficou de fora.`); c.fora = true; }
  const base0 = validar([...base], saidas).length;
  const aceitos = [];
  for (const c of [...cand].filter(c => !c.fora).sort((a, b) => a.prio - b.prio)) {
    const ev = Object.fromEntries(Object.entries(c.ev).filter(([, v]) => v != null));
    const erros = validar([...base, ...aceitos, ev], saidas);
    if (erros.length <= base0) { aceitos.push(ev); continue; }
    // painel que não cabe (outro texto na tela): vira assinatura, que espera a vez, em vez de perder o texto
    const leve = ev.tipo === 'frase' && ev.estilo !== 'assinatura' ? { ...ev, estilo: 'assinatura' } : null;
    if (leve && validar([...base, ...aceitos, leve], saidas).length <= base0) {
      aceitos.push(leve); avisos.push(`Painel "${ev.linhas.map(l => l.texto).join(' / ')}" virou assinatura, porque não cabia: ${erros.at(-1)}`);
    } else avisos.push(`${ev.id} (${ev.tipo}) ficou de fora: ${erros.at(-1)}`);
  }
  const ordem = (e) => { const r = ocorrencias(words, e.de ?? e.em)[0]; return r ? words[r.i].start : 0; };
  aceitos.sort((a, b) => ordem(a) - ordem(b));
  const seq = {};                                            // ids na ordem em que aparecem: r1, r2, c1, c2...
  for (const e of aceitos) { const p = e.id.replace(/\d+$/, ''); e.id = `${p}${(seq[p] = (seq[p] ?? 0) + 1)}`; }
  return { eventos: aceitos, saidas, avisos };
}
