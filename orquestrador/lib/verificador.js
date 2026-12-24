// Verificador do roteiro: confere o roteiro ANTES da gravação e da edição, só com o texto.
// Monta uma "fala de mentira" (cada palavra do roteiro com um tempo estimado pelo ritmo do avatar) e roda nela o mesmo
// rascunho que vai rodar depois com o vídeo: o que falharia lá (destaque que não acha a fala, short que não fecha,
// leitura sem texto na tela, aspas que não fecham...) aparece aqui. Mais as regras de formato do canal.
// erros = o programa não consegue editar direito (corrigir antes de seguir); avisos = conferir.
import { lerRoteiro } from './roteiro.js';
import { lerSugestoes, rascunhoDaCena, referencias, aspas, leituraDe, capituloPrincipal } from './rascunho.js';
import { ocorrencias } from './ancoras.js';
import { PAINEIS_MAX } from './plano.js';
import { norm, tokens } from './texto.js';
import { PALETAS } from './paletas.js';
import { lerPublicacao, lerCapa, repeticoesDaCapa } from './youtube.js';
import { lerCarrossel } from './tiktok.js';

// Ritmo medido no avatar (Dina, 4 cenas: 2,15–2,31 palavras/s com as pausas): 0,36 s por palavra + as pausas.
const PALAVRA = 0.36, PAUSA = { ponto: 0.35, virgula: 0.15, curta: 0.5, longa: 0.9 };
export const MAX_LEITURA = 45;                     // palavras de uma leitura entre aspas que ainda aparecem na tela (rascunho)
const NEGATIVAS = /\b(no|not|without|avoid|never|don'?t)\b(?!\s+(text|watermark|logo|letters|words|captions?)\b)/i;

// Fala do roteiro -> palavras com tempo estimado (como viria do alinhamento). Pausas ("..", "...") ficam na palavra anterior.
export function falaDeMentira(fala) {
  const toks = [];
  for (const t of String(fala ?? '').split(/\s+/).filter(Boolean)) {
    if (!/[\p{L}\d]/u.test(t) && toks.length) toks[toks.length - 1] += ` ${t}`; else toks.push(t);
  }
  let t = 0;
  return toks.map(tok => {
    const [texto, ...pausas] = tok.split(' ');
    const w = { text: texto, start: +t.toFixed(2), end: +(t + PALAVRA - 0.04).toFixed(2) };
    t += PALAVRA;
    if (/[.?!]["”]?$/.test(texto)) t += PAUSA.ponto; else if (/[,;:]["”]?$/.test(texto)) t += PAUSA.virgula;
    for (const p of pausas) t += p.length >= 3 ? PAUSA.longa : PAUSA.curta;
    return w;
  });
}
const duracao = (words) => (words.at(-1)?.end ?? 0);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const trecho = (words, i, n = 8) => words.slice(i, i + n).map(w => w.text).join(' ');

// texto = o roteiro inteiro; trilhas = nomes das músicas de canal/trilhas (sem a lista, a trilha não é conferida).
export function verificarRoteiro(texto, { trilhas = null } = {}) {
  const erros = [], avisos = [], info = [];
  let r;
  try { r = lerRoteiro(texto); } catch (e) { return { erros: [e.message], avisos, info, ok: false }; }
  const sug = lerSugestoes(texto), pub = lerPublicacao(texto);

  // ---- Estrutura ----
  r.cenas.forEach((c, k) => { if (c.n !== k + 1) erros.push(`As cenas pulam número: depois da cena ${r.cenas[k - 1]?.n ?? 0} vem a cena ${c.n}.`); });
  for (const c of r.cenas) if (!c.fala) erros.push(`Cena ${c.n}: sem "**Fala do Avatar:**".`);
  if (!r.titulo) avisos.push('Sem "**Título Sugerido:**" no começo (o nome do projeto e o título do YouTube vêm dele).');
  const cenas = r.cenas.filter(c => c.fala).map(c => ({ ...c, words: falaDeMentira(c.fala) }));
  const principal = capituloPrincipal(cenas.map(c => c.words));

  // ---- Fala: aspas e leituras ----
  for (const c of cenas) {
    const W = c.words, qs = aspas(W);
    // aspas que abrem e não fecham: a leitura "come" o resto da cena (foi o erro do Gn 33:18 na Dina)
    const fechadas = new Set(qs.flatMap(q => [q.i]));
    W.forEach((w, i) => { if (/^["“]/.test(w.text) && !fechadas.has(i) && !qs.some(q => i > q.i && i <= q.j)) erros.push(`Cena ${c.n}: as aspas abertas em ${trecho(W, i)}… não fecham. Feche a citação com aspas.`); });
    const nAspas = (c.fala.match(/["“”]/g) ?? []).length;
    if (nAspas % 2) erros.push(`Cena ${c.n}: número ímpar de aspas (${nAspas}); alguma citação abre e não fecha, ou fecha sem abrir.`);
    // leituras: referência + aspas logo depois. Longa demais = o ícone da Bíblia aparece, mas o texto não.
    const refs = referencias(W, principal);
    for (const ref of refs) {
      const q = leituraDe(W, ref, qs, refs);
      if (!q) continue;
      const n = q.j - q.i + 1;
      if (n > MAX_LEITURA + 1) erros.push(`Cena ${c.n}: a leitura de ${ref.ref} tem ${n} palavras (máximo ${MAX_LEITURA}): o texto não apareceria na tela. Divida em duas partes com aspas ("…" "…"), sem fala entre elas.`);
    }
  }

  // ---- Imagens ----
  for (const a of r.avisos.filter(a => /^Imagem/.test(a))) avisos.push(a);
  const nums = new Map();
  for (const c of r.cenas) {
    if (!c.imagens.length) avisos.push(`Cena ${c.n}: nenhuma imagem (b-roll) no roteiro.`);
    const W = cenas.find(x => x.n === c.n)?.words ?? [];
    for (const i of c.imagens) {
      if (nums.has(i.numero)) erros.push(`Imagem ${String(i.numero).padStart(2, '0')}: número repetido (cenas ${nums.get(i.numero)} e ${c.n}); os arquivos se sobrepõem.`);
      nums.set(i.numero, c.n);
      if (i.onde && W.length) {
        const oc = ocorrencias(W, tokens(i.onde).slice(0, 6).join(' '));
        if (oc.length > 1) avisos.push(`Imagem ${i.nome_arquivo}: o começo de "Onde inserir" aparece ${oc.length} vezes na fala da cena ${c.n}; a imagem entra na primeira. Use um trecho único.`);
      }
      const neg = i.prompt_en && NEGATIVAS.exec(i.prompt_en);
      if (neg) avisos.push(`Imagem ${i.nome_arquivo}: o prompt tem "${neg[0]}" (o gerador não entende negação: citar algo faz aparecer). Descreva só o que deve aparecer.`);
    }
  }

  // ---- Sugestões de edição: o mesmo rascunho que roda depois ----
  if (!sug.shorts.length && !sug.frases.length && !sug.destaques.length) avisos.push('Sem "### Sugestões de edição" no formato do PROMPT-TECNICO (gancho, shorts, frases, destaques).');
  if (sug.paleta && !PALETAS[sug.paleta]) avisos.push(`Paleta "${sug.paleta}" não existe (tem: ${Object.keys(PALETAS).join(', ')}); vai a escolha automática.`);
  if (sug.trilha && trilhas) {
    const limpa = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\.(mp3|wav|ogg|m4a)$/i, '');
    const achou = trilhas.filter(f => limpa(f) === limpa(sug.trilha) || limpa(f).includes(limpa(sug.trilha)));
    if (achou.length !== 1) avisos.push(`Trilha "${sug.trilha}": ${achou.length ? 'serve para mais de uma música' : 'não existe em canal/trilhas'}; vai a de TRILHA-ATUAL.txt.`);
  }
  for (const f of sug.frases) for (const x of f.realce ?? []) if (!norm(f.linhas.join(' ')).includes(norm(x)))
    avisos.push(`Cena ${f.cena}, painel "${f.linhas.join(' / ')}": o realce "${x}" não está no texto do painel (não vai destacar nada).`);
  const shortsAchados = new Map();
  for (const c of cenas) {
    const nP = sug.frases.filter(f => f.cena === c.n && f.estilo !== 'assinatura').length + sug.destaques.filter(d => d.cena === c.n && d.tipo === 'texto' && (/^\d+\s*[º°ª]/.test(d.itens[0] ?? '') || d.itens.length === 4)).length;
    if (nP > PAINEIS_MAX) avisos.push(`Cena ${c.n}: ${nP} painéis (com as Frases de efeito e os "1º detalhe"); o padrão é 2 ou ${PAINEIS_MAX} por cena, só nos momentos-chave. Troque os outros por "assinatura".`);
    const res = rascunhoDaCena(c.words, { cena: c.n, ultima: c === cenas.at(-1), sugestoes: sug, principal });
    // avisos que dependem do vídeo de verdade (conflito de tela, lugar do lembrete) ficam para o rascunho
    for (const a of res.avisos) if (!/ficou de fora|Inscrição:/.test(a)) avisos.push(`Cena ${c.n}: ${a.replace(/^(Short "[^"]+": )(\d+) s/, '$1~$2 s')}`);
    for (const s of res.saidas.filter(s => s.id.startsWith('short-'))) {
      const i = ocorrencias(c.words, tokens(s.de).join(' '))[0]?.i, j = ocorrencias(c.words, tokens(s.ate).join(' '), i ?? 0)[0]?.j;
      shortsAchados.set(s.id.slice(6), { cena: c.n, dur: i != null && j != null ? c.words[j].end - c.words[i].start : null });
    }
  }
  for (const s of sug.shorts) if (!shortsAchados.has(s.nome)) erros.push(`Short "${s.nome}": não achei na fala o começo \`${s.de}\` seguido do fim \`${s.ate}\` (o short não seria criado). Copie os trechos da fala, iguais.`);
  const nomes = sug.shorts.map(s => s.nome);
  for (const n of new Set(nomes.filter((x, k) => nomes.indexOf(x) !== k))) erros.push(`Short "${n}": nome repetido.`);

  // ---- Publicação, capa e carrossel ----
  const titulo = pub.titulo ?? r.titulo;
  if (titulo && titulo.length > 100) avisos.push(`Título com ${titulo.length} caracteres (o YouTube aceita até 100).`);
  if (!pub.descricao) avisos.push('Sem "### Publicação" com **Descrição:** (o publicar usa).');
  else if (Buffer.byteLength(pub.descricao, 'utf8') > 5000) avisos.push(`Descrição com ${Buffer.byteLength(pub.descricao, 'utf8')} bytes (o YouTube aceita até 5000).`);
  const somaTags = pub.tags.reduce((t, x) => t + x.length + (/\s/.test(x) ? 2 : 0), 0) + Math.max(0, pub.tags.length - 1);
  if (somaTags > 500) avisos.push(`Tags somam ${somaTags} caracteres (o YouTube aceita até 500); as últimas ficam de fora.`);
  for (const s of sug.shorts) {
    const t = pub.shorts[s.nome];
    if (!t) avisos.push(`Short "${s.nome}": sem título em **Títulos dos shorts:** (vai o título do vídeo).`);
    else if (t.length > 100) avisos.push(`Short "${s.nome}": título com ${t.length} caracteres (até 100).`);
  }
  const falaToda = norm(r.cenas.map(c => c.fala ?? '').join(' '));
  for (const c of pub.cards) if (!falaToda.includes(norm(c.trecho))) avisos.push(`Card "${c.titulo}": o trecho "${c.trecho}" não está na fala (copie da fala, palavra por palavra).`);
  for (const n of Object.keys(pub.shorts)) if (!nomes.includes(n)) avisos.push(`Títulos dos shorts: "${n}" não está na lista de **Shorts:** das sugestões.`);
  const capa = lerCapa(texto);
  if (!capa) avisos.push('Sem "### Capa do YouTube" (texto e prompt da capa).');
  else {
    avisos.push(...capa.avisos.map(a => `Capa: ${a}`));
    const rep = repeticoesDaCapa(titulo, capa.linhas);
    if (rep.length) avisos.push(`Capa: repete palavra do título (${rep.join(', ')}); a capa completa o título, nunca repete.`);
  }
  if (!lerCarrossel(texto)) avisos.push('Sem "### Carrossel do TikTok".');

  // ---- Duração estimada ----
  const durs = cenas.map(c => ({ n: c.n, palavras: c.words.length, s: duracao(c.words) }));
  const total = durs.reduce((t, d) => t + d.s, 0);
  info.push(`Duração estimada: ${mmss(total)} (${durs.map(d => `cena ${d.n} ${mmss(d.s)}`).join(' · ')}), pelo ritmo do avatar.`);
  if (cenas.length && (total < 8 * 60 || total > 12 * 60)) avisos.push(`Duração estimada de ${mmss(total)}, fora do padrão de ~10 min (8 a 12).`);
  info.push(`${r.cenas.reduce((t, c) => t + c.imagens.length, 0)} imagens · ${sug.shorts.length} shorts (${[...shortsAchados].map(([n, x]) => `${n} ~${x.dur ? Math.round(x.dur) : '?'} s`).join(', ') || '—'}) · ${sug.frases.filter(f => f.estilo !== 'assinatura').length} painéis · ${sug.frases.filter(f => f.estilo === 'assinatura').length} assinaturas · ${sug.destaques.length} destaques.`);
  return { erros: [...new Set(erros)], avisos: [...new Set(avisos)], info, ok: !erros.length };
}

export function textoDaVerificacao(v, nome = 'roteiro') {
  const l = [`Verificação do ${nome} — ${new Date().toLocaleString('pt-BR')}`, '', ...v.info, ''];
  if (v.erros.length) l.push(`ERROS (${v.erros.length}) — corrija no roteiro antes de seguir:`, ...v.erros.map(e => '  ✗ ' + e), '');
  if (v.avisos.length) l.push(`AVISOS (${v.avisos.length}) — confira:`, ...v.avisos.map(a => '  ! ' + a), '');
  l.push(v.erros.length ? 'Status: CORRIGIR' : v.avisos.length ? 'Status: OK, com avisos' : 'Status: OK');
  return l.join('\n') + '\n';
}
