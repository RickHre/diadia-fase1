import { ocorrencias, resolverQuando } from './ancoras.js';
import { norm, tokens } from './texto.js';

// Importa o insercao.json (tempos de b-roll em segundos) para a Folha Mestre como eventos "broll" ancorados em FRASES
// da fala: assim a imagem continua no lugar certo se a transcrição for refeita/corrigida.
// Os eventos importados têm id "br1", "br2"... e os assets começam com "br-": reimportar substitui só esses.

const PREFIXO_EV = 'br', PREFIXO_ASSET = 'br-';
const MOVIMENTOS = ['zoom_in_lento', 'zoom_out_lento'];

// Palavras da fala cobertas por [inicio, fim]: a 1ª que termina depois do início e a última que começa antes do fim.
function trechoDaFala(words, inicio, fim) {
  let i = words.findIndex(w => w.end > inicio + 0.05);
  let j = -1;
  for (let k = words.length - 1; k >= 0; k--) if (words[k].start < fim - 0.05) { j = k; break; }
  if (i < 0 || j < i) return null;
  return { i, j };
}

// Trecho pelo texto do script: acha o começo de "onde" (as primeiras 8 palavras, encurtando até 3) e vai até o fim do trecho
// falado ou até "max" segundos, o que vier antes (o script costuma marcar trechos longos; a imagem não deve cobrir o avatar demais).
export const DURACAO_MAX = 6, DURACAO_MIN = 4;
// Tempo padrão da imagem na tela (padrão do canal): ela fica DURACAO_ALVO s, a não ser que esbarre na próxima imagem, numa câmera,
// gancho ou encerramento, na borda de um short/parte ou no fim da fala (aí termina antes). "duracao" na inserção manda nela.
export const DURACAO_ALVO = 7;
// Imagens em sequência (uma emenda na outra): a anterior precisa ficar ao menos SEQUENCIA_MIN s antes de a próxima entrar.
export const SEQUENCIA_MIN = 2.5;
// Em sequência, cada imagem fica de preferência SEQUENCIA_ALVO s: a próxima entra um pouco depois (na 1ª palavra dali em diante,
// dentro do próprio trecho), para dar tempo de ver cada uma (pedido do usuário em 21/12/2026: na Hagar saíam com 1,9 s).
export const SEQUENCIA_ALVO = 3.5;
// Imagens a menos de EMENDA_MAX s uma da outra emendam num corte seco (o plano cobre o vão): o avatar não pisca entre elas.
export const EMENDA_MAX = 1.5;
export function trechoPelaFrase(words, onde, max = DURACAO_MAX) {
  const alvo = tokens(onde);
  for (let n = Math.min(8, alvo.length); n >= Math.min(3, alvo.length); n--) {
    const oc = ocorrencias(words, alvo.slice(0, n).join(' '));
    if (!oc.length) continue;
    const i = oc[0].i;
    // fim: as palavras do trecho que seguirem casando em sequência (tolerando a fala diferente do script), limitado a "max"
    let j = oc[0].j;
    const inteiro = ocorrencias(words, alvo.join(' '), i)[0];
    if (inteiro?.i === i) j = inteiro.j;
    else { let k = n; while (k < alvo.length && j + 1 < words.length && norm(words[j + 1].text) === alvo[k]) { j++; k++; } }
    while (j > i + 2 && words[j].end - words[i].start > max) j--;
    // o avatar falou diferente do script logo no começo ("lança a mão" para "lança mão") e o casamento parou cedo:
    // a imagem fica pelo menos MIN segundos (sem passar de max)
    while (j + 1 < words.length && words[j].end - words[i].start < Math.min(DURACAO_MIN, max) && words[j + 1].end - words[i].start <= max) j++;
    return { i, j };
  }
  return null;
}

// Legenda da imagem na tela: "titulo" do insercao.json (false = sem legenda) ou o título que o roteiro deu à imagem.
export function tituloDaImagem(x) {
  if (x.titulo === false) return false;
  const t = String(x.titulo ?? x.nome_sugestivo ?? '').replace(/\s+/g, ' ').trim();
  return t || null;
}

const frase = (words, a, b) => words.slice(a, b + 1).map(w => w.text).join(' ');

// "de": a menor frase (mín. 3 palavras) começando em i que só aparece uma vez na transcrição.
function ancoraDe(words, i, j) {
  for (let n = Math.min(3, j - i + 1); i + n - 1 < words.length; n++) {
    const f = frase(words, i, i + n - 1);
    if (ocorrencias(words, f).length === 1) return f;
  }
  return null;
}
// "ate": a menor frase (mín. 2 palavras) terminando em j cuja 1ª ocorrência depois do "de" é exatamente esta.
function ancoraAte(words, i, j) {
  for (let n = Math.min(2, j - i + 1); j - n + 1 >= i; n++) {
    const f = frase(words, j - n + 1, j), oc = ocorrencias(words, f, i);
    if (oc.length && oc[0].j === j) return f;
  }
  return frase(words, i, j);
}

// Acha o arquivo de imagem: nome exato ou igual ignorando maiúsculas, acentos e sufixos de cópia " (1)".
export function acharArquivo(nome, candidatos) {
  const limpo = (s) => norm(String(s).replace(/\s*\(\d+\)(?=\.[^.]+$)/, '')).replace(/\s+/g, '');
  const semExt = (s) => limpo(String(s).replace(/\.[^.]+$/, ''));                     // .jpg no insercao.json, .png na pasta: mesma imagem
  return candidatos.find(c => c.nome === nome) ?? candidatos.find(c => limpo(c.nome) === limpo(nome))
    ?? candidatos.find(c => semExt(c.nome) === semExt(nome)) ?? null;
}

// insercao: o JSON; words: a fala; candidatos: [{ nome, rel }] (rel = caminho relativo à pasta da cena).
// Devolve { folha (nova), avisos, importados }.
export function importarInsercoes(folha, insercao, words, candidatos) {
  const avisos = [], eventos = [], assets = {};
  const lista = [...(insercao?.insercoes ?? [])].sort((a, b) => a.inicio - b.inicio);
  if (!lista.length) throw new Error('insercao.json sem a lista "insercoes".');
  lista.forEach((x, k) => {
    const rot = `Inserção ${k + 1} (${x.nome_arquivo})`;
    let t;
    if (x.onde) {                                                      // script: a imagem entra no trecho falado (âncora pelo começo dele)
      t = trechoPelaFrase(words, x.onde, x.duracao ?? insercao.duracao_max ?? DURACAO_MAX);
      if (!t) { avisos.push(`${rot}: não achei na fala o começo de "${String(x.onde).slice(0, 60)}"; ignorada.`); return; }
    } else if (!(typeof x.inicio === 'number' && typeof x.fim === 'number' && x.fim > x.inicio)) { avisos.push(`${rot}: "inicio"/"fim" inválidos; ignorada.`); return; }
    const arq = acharArquivo(x.nome_arquivo, candidatos);
    if (!arq) { avisos.push(`${rot}: imagem não encontrada em imagens/; ignorada.`); return; }
    t ??= trechoDaFala(words, x.inicio, x.fim);
    const de = t && ancoraDe(words, t.i, t.j);
    if (!t || !de) { avisos.push(`${rot}: não achei a fala entre ${x.inicio} s e ${x.fim} s; ignorada.`); return; }
    const chave = PREFIXO_ASSET + String(x.nome_arquivo).replace(/\.[^.]+$/, '').replace(/^\d+[-_ ]*/, '').slice(0, 40);
    assets[chave] = { arquivo: arq.rel };
    eventos.push({ id: '', tipo: 'broll', de, ate: ancoraAte(words, t.i, t.j), asset: chave, inicio: words[t.i].start, fim: words[t.j].end, texto: x.texto,
      _i: t.i, _j: t.j, _alvo: x.duracao ?? (x.onde ? insercao.duracao_alvo ?? DURACAO_ALVO : null),
      ...(Array.isArray(x.foco) ? { foco: x.foco } : {}), ...(x.movimento ? { movimento: x.movimento } : {}),   // ajuste por imagem
      ...(tituloDaImagem(x) != null ? { titulo: tituloDaImagem(x) } : {}) });
  });
  // Dois b-rolls não podem se sobrepor: corta o anterior onde o próximo começa. Colados = corte seco entre eles (sem piscar o avatar).
  const final = [];
  eventos.sort((a, b) => a.inicio - b.inicio);                 // pela fala (as do script não têm "inicio" no insercao.json)
  eventos.forEach((e, k) => {
    const ant = final[final.length - 1];
    let sequencia = false;
    if (ant && e.inicio < ant.fim - 0.01) {
      // sequência ("Imagine a cena": o vau, o acampamento, Jacó): a próxima começa antes de a anterior completar o trecho
      // mínimo. Se a anterior já ficou SEQUENCIA_MIN s na tela, ela sai onde a próxima entra (corte seco); senão, fica só ela.
      // a próxima espera a anterior completar SEQUENCIA_ALVO s, se ainda couber no trecho dela
      if (e.inicio - ant.inicio < SEQUENCIA_ALVO) {
        const k = words.findIndex((w, x) => x >= e._i && x <= e._j && x > ant._i && w.start >= ant.inicio + SEQUENCIA_ALVO - 0.01);
        const de = k >= 0 && ancoraDe(words, k, e._j);
        if (de) { e._i = k; e.inicio = words[k].start; e.de = de; }
      }
      let j = ant._j; while (j > ant._i && words[j].end > e.inicio + 0.01) j--;
      if (e.inicio - ant.inicio < SEQUENCIA_MIN || words[j].end - ant.inicio < SEQUENCIA_MIN - 0.5) {
        avisos.push(`${ant.asset} e ${e.asset} começam a menos de ${String(SEQUENCIA_MIN).replace('.', ',')} s uma da outra; mantive só a primeira inserção nesse trecho.`); return;
      }
      ant._j = j; ant.fim = words[j].end; ant.ate = ancoraAte(words, ant._i, j); ant._alvo = null;      // não estica mais: a próxima já entra
      sequencia = true;
    }
    const colado = ant && (sequencia || e.inicio - ant.fim < EMENDA_MAX);
    if (colado) ant.saida = 'corte';
    final.push({ ...e, id: `${PREFIXO_EV}${final.length + 1}`, movimento: e.movimento ?? MOVIMENTOS[final.length % 2], ...(colado ? { entrada: 'corte' } : {}) });
  });
  // Estica cada imagem até o tempo padrão, parando antes do que viria a atrapalhar
  const barreiras = [];
  for (const ev of folha.eventos ?? []) if (['camera', 'gancho', 'encerramento'].includes(ev.tipo)) { const q = resolverQuando(words, ev); if (!q.erro) barreiras.push(q.inicio); }
  for (const s of folha.saidas ?? []) if (s.de || s.t != null) { const q = resolverQuando(words, s); if (!q.erro) barreiras.push(q.inicio, ...(q.fim != null ? [q.fim] : [])); }
  final.forEach((e, k) => {
    if (!e._alvo || e.fim - e.inicio >= e._alvo) return;
    const prox = final[k + 1];
    const limite = Math.min(e.inicio + e._alvo, prox ? prox.inicio : Infinity, ...barreiras.filter(b => b > e.fim + 0.01));
    let j = e._j; while (j + 1 < words.length && words[j + 1].end <= limite + 0.01) j++;
    if (j === e._j) return;
    e._j = j; e.fim = words[j].end; e.ate = ancoraAte(words, e._i, j);
    if (prox && prox.inicio - e.fim < EMENDA_MAX) { e.saida = 'corte'; prox.entrada = 'corte'; }
  });
  const limpos = final.map(({ inicio, fim, texto, _i, _j, _alvo, ...ev }) => ev);
  const outrosEv = (folha.eventos ?? []).filter(e => !(e.tipo === 'broll' && new RegExp(`^${PREFIXO_EV}\\d+$`).test(e.id)));
  const outrosAssets = Object.fromEntries(Object.entries(folha.assets ?? {}).filter(([k]) => !k.startsWith(PREFIXO_ASSET)));
  return {
    folha: { ...folha, assets: { ...outrosAssets, ...assets }, eventos: [...outrosEv, ...limpos] },
    avisos,
    importados: final.map(e => ({ id: e.id, asset: e.asset, inicio: e.inicio, fim: e.fim })),
  };
}
