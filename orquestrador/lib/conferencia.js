// Revisão automática: confere o plano de cada saída (o que aparece na tela e quando) ANTES do render, procurando os erros
// que já apareceram nas revisões do usuário. Roda em milissegundos (não abre navegador).
//   erros  = defeito visível (ícone da Bíblia sem o texto, ícone que sai no meio da leitura, número diferente do falado);
//   avisos = conferir (tela parada mais de 7 s, imagem sem título, rosto fora do recorte escrito à mão).
// Os tipos com correção segura (ícone curto, número errado) voltam em "correcoes", para o gerar aplicar na folha.
import { numeros } from './rascunho.js';
import { rostosNoRecorte } from './rostos.js';

const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const cruza = (a, b, folga = 0) => a.inicio < b.fim - folga && b.inicio < a.fim - folga;

// saida = uma saída do plano (tempos a partir do começo dela); words = a fala da cena (tempo da cena; aqui vira o tempo da
// saída pelo origem.inicio); rostos(arquivo) -> det ou null.
export function conferirSaida(saida, wordsCena, { rostos = () => null, parado = 7.5, zoom = 0.12 } = {}) {
  const erros = [], avisos = [], correcoes = [];
  const S = saida, ini = 0, fim = S.duracao, o = S.origem?.inicio ?? 0;
  const words = wordsCena.filter(w => w.start >= o - 0.01 && w.end <= o + fim + 0.01).map(w => ({ ...w, start: w.start - o, end: w.end - o }));
  const cit = (S.elementos ?? []).filter(e => e.tipo === 'citacao');
  const selos = (S.paineis ?? []).filter(p => p.tipo === 'referencia' && p.soSelo);
  const em = (t) => `${S.id} ${fmt(t - ini)}`;

  // 1. Ícone da Bíblia: tem de ter o texto da leitura junto, e ficar até o fim da última parte
  for (const r of selos) {
    const dentro = cit.filter(c => cruza(c, { inicio: r.tMove ?? r.inicio, fim: r.fim }));
    if (!dentro.length) { erros.push(`${em(r.inicio)}: o ícone da Bíblia (${r.ref}) aparece sem o texto da leitura na tela.`); continue; }
    // partes seguintes da mesma leitura: citações que começam até 1,2 s depois do fim da anterior, sem outro ícone no meio
    let ult = dentro.at(-1);
    for (let c; (c = cit.find(x => x.inicio > ult.inicio && x.inicio - ult.fim <= 1.2 && !selos.some(o => o !== r && o.inicio <= x.inicio && o.inicio > r.inicio))); ) ult = c;
    if (ult.fim > r.fim + 0.3) {
      erros.push(`${em(r.inicio)}: o ícone da Bíblia (${r.ref}) sai em ${fmt(r.fim - ini)}, antes do fim da leitura (${fmt(ult.fim - ini)}).`);
      correcoes.push({ tipo: 'selo-ate', id: r.id, citacao: ult.id });
    }
  }

  // 2. Número na tela igual ao falado ("quase dois mil anos" mostrava 1000)
  for (const n of (S.elementos ?? []).filter(e => e.tipo === 'numero' && typeof e.valor === 'number')) {
    const perto = words.filter(w => w.start >= n.inicio - 1.5 && w.start <= n.inicio + 3);
    const ditos = numeros(perto).map(x => x.valor);
    if (ditos.length && !ditos.includes(n.valor)) {
      erros.push(`${em(n.inicio)}: o número na tela é ${n.valor}, mas a fala diz ${ditos.join(' / ')}.`);
      if (ditos.length === 1) correcoes.push({ tipo: 'numero-valor', id: n.id, valor: ditos[0] });
    }
  }

  // 3. Tela parada: mais de ~7 s sem nada novo (regra dos 7 s). No 9:16 a legenda karaokê já mexe a tela.
  if (!S.legendaAtiva) {
    const est = [...(S.broll ?? []), ...(S.paineis ?? []), ...(S.elementos ?? []), ...(S.camera ?? []), ...(S.cameraAuto ?? [])]
      .map(x => [x.inicio, x.fim]).sort((a, b) => a[0] - b[0]);
    let t = ini + 3;                                          // a abertura (título/transição) conta como estímulo
    const fimFala = Math.min(fim, (words.at(-1)?.end ?? fim));
    for (const [a, b] of [...est, [fimFala, fimFala]]) {
      if (a - t > parado) avisos.push(`${em(t)}: tela parada por ${(a - t).toFixed(0)} s (até ${fmt(a - ini)}); a regra do canal é até 7 s.`);
      t = Math.max(t, b);
    }
  }

  // 4. Imagens: sem título no 16:9 (fora das de propósito: sob o gancho ou durante uma leitura) e rosto fora do recorte
  for (const b of S.broll ?? []) {
    const proposito = cit.some(c => cruza(c, b)) || (S.elementos ?? []).some(e => e.tipo === 'gancho' && cruza(e, b));
    if (!S.legendaAtiva && b.titulo == null && !proposito && b.midia === 'imagem') avisos.push(`${em(b.inicio)}: a imagem ${b.id} ficou sem título (outro texto ocupou a tela o tempo todo).`);
    const det = b.midia === 'imagem' ? rostos(b.arquivo) : null;
    if (det?.rostos?.length) {
      const r = rostosNoRecorte(det, b.foco, { largura: S.w, altura: S.h, movimento: b.movimento, zoom });
      if (r.cabem < r.total && r.cabem === 0) avisos.push(`${em(b.inicio)}: na imagem ${b.id} nenhum rosto cabe no recorte (${S.formato}); confira o "foco".`);
    }
  }
  return { erros, avisos, correcoes };
}

// Aplica na folha as correções seguras. Devolve quantas aplicou.
export function aplicarCorrecoes(folha, correcoes) {
  let n = 0;
  const ev = (id) => (folha.eventos ?? []).find(e => e.id === id);
  for (const c of correcoes) {
    const e = ev(c.id);
    if (!e) continue;
    if (c.tipo === 'selo-ate') { const q = ev(c.citacao); if (q?.ate && e.ate !== q.ate && e.de != null) { e.ate = q.ate; delete e.duracao; n++; } }
    if (c.tipo === 'numero-valor' && e.valor !== c.valor) { e.valor = c.valor; n++; }
  }
  return n;
}
