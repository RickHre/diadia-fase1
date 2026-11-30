import { resolverQuando } from './ancoras.js';
import { tipoDoArquivo } from './folha.js';
import { seg, fmt } from './texto.js';

// Folha validada + palavras + perfil -> plano neutro (segundos, por saída). Não conhece o HyperFrames.
// Devolve { plano, erros, avisos, eventos } — eventos = tabela de resolução para o relatório.
export function montarPlano(folha, words, perfil, { duracaoVideo } = {}) {
  const erros = [], avisos = [], D = perfil.duracoes;
  const fimFala = words.at(-1).end, total = duracaoVideo ?? fimFala + D.margemCorteDepois;
  const assets = folha.assets ?? {};
  if (duracaoVideo != null && fimFala > duracaoVideo + 0.5) {                 // transcrição de outro vídeo (ou de um trecho maior)
    erros.push(`A transcrição vai até ${fmt(fimFala)}, mas o vídeo tem ${fmt(duracaoVideo)}: ela não é deste vídeo. Transcreva este vídeo no Blueprint, baixe o JSON e salve como transcricao.json.`);
    return { plano: null, erros, avisos, eventos: [] };
  }

  // 1. Resolver âncoras dos eventos -> intervalos absolutos.
  const eventos = [];
  for (const ev of folha.eventos ?? []) {
    const r = resolverQuando(words, ev);
    if (r.erro) { erros.push(`Evento ${ev.id}: ${r.erro}.`); eventos.push({ id: ev.id, tipo: ev.tipo, erro: r.erro }); continue; }
    let ini = r.inicio - (ev.antes ?? 0) + (ev.depois ?? 0);
    let fim = r.pontual ? ini + (ev.duracao ?? D[ev.tipo] ?? 2) : r.fim + (ev.depois ?? 0);
    if (!r.pontual && ev.duracao != null) fim = ini + ev.duracao;
    let leitura = null;
    if (ev.tipo === 'referencia' && ev.leitura) {                                // selo no "em", painel com karaokê durante a leitura; o selo fica até o fim dela
      const l = resolverQuando(words, { de: ev.leitura.de, ate: ev.leitura.ate, ocorrencia: ev.leitura.ocorrencia });
      const erroL = l.erro ? `leitura: ${l.erro}` : l.inicio < r.inicio ? `a leitura ("${ev.leitura.de}", ${fmt(l.inicio)}) começa antes do "em" (${fmt(r.inicio)})` : null;
      if (erroL) { erros.push(`Evento ${ev.id}: ${erroL}.`); eventos.push({ id: ev.id, tipo: ev.tipo, erro: erroL }); continue; }
      leitura = { inicio: seg(l.inicio), fim: seg(Math.min(total, l.fim)) };
      fim = l.fim;
    }
    const painel = ev.tipo === 'destaque' || ev.tipo === 'referencia';
    if (painel && !leitura && ev.duracao == null && fim - ini < D[ev.tipo]) fim = ini + D[ev.tipo];    // painel curto demais para ler: estende até o mínimo do perfil
    ini = Math.max(0, ini); fim = Math.min(total, fim);
    if (fim - ini < 0.2) { erros.push(`Evento ${ev.id}: trecho curto demais (${fmt(fim - ini)}).`); continue; }
    eventos.push({ ...ev, inicio: seg(ini), fim: seg(fim), leitura, ancora: r.absoluto ? 'segundos' : 'texto' });
  }
  const ok = eventos.filter(e => !e.erro);

  // 2. Regras do perfil (sobre o tempo absoluto).
  const sobrepoe = (a, b) => a.inicio < b.fim && b.inicio < a.fim;
  const pares = (lista, msg) => { for (let x = 0; x < lista.length; x++) for (let y = x + 1; y < lista.length; y++) if (sobrepoe(lista[x], lista[y])) erros.push(msg(lista[x], lista[y])); };
  const brolls = ok.filter(e => e.tipo === 'broll'), paineis = ok.filter(e => e.tipo === 'destaque' || e.tipo === 'referencia'), cams = ok.filter(e => e.tipo === 'camera');
  pares(brolls, (a, b) => `Eventos ${a.id} e ${b.id}: dois b-rolls ao mesmo tempo (${fmt(Math.max(a.inicio, b.inicio))}).`);
  pares(paineis, (a, b) => `Eventos ${a.id} e ${b.id}: dois painéis ao mesmo tempo (${fmt(Math.max(a.inicio, b.inicio))}).`);
  pares(cams, (a, b) => `Eventos ${a.id} e ${b.id}: dois movimentos de câmera ao mesmo tempo.`);
  for (const c of cams) if (brolls.some(b => b.inicio <= c.inicio && b.fim >= c.fim)) avisos.push(`Evento ${c.id}: a câmera fica toda sob um b-roll (o avatar não aparece; sem efeito).`);

  // 3. Saídas: intervalo de cada uma (vídeo inteiro ou corte para short).
  const saidas = [];
  for (const s of folha.saidas ?? [{ id: 'completo', formato: '16:9' }]) {
    let ini = 0, fim = total;
    if (s.de != null) {
      const r = resolverQuando(words, { de: s.de, ate: s.ate, ocorrencia: s.ocorrencia });
      if (r.erro) { erros.push(`Saída ${s.id}: ${r.erro}.`); continue; }
      ini = Math.max(0, r.inicio - D.margemCorteAntes); fim = Math.min(total, r.fim + D.margemCorteDepois);
    }
    const F = perfil.formatos[s.formato];
    const legenda = s.legenda ?? folha.legenda?.ativa ?? F.legenda;
    const dentro = ok.filter(e => e.inicio < fim && e.fim > ini);
    for (const e of dentro) if (e.inicio < ini || e.fim > fim) avisos.push(`Evento ${e.id}: cortado pela borda da saída ${s.id}.`);
    const rb = (t) => seg(Math.min(fim, Math.max(ini, t)) - ini);       // rebase + recorte
    const ev = dentro.map(e => ({ ...e, inicio: rb(e.inicio), fim: rb(e.fim), leitura: e.leitura && { inicio: rb(e.leitura.inicio), fim: rb(e.leitura.fim) } }))
      .filter(e => e.fim - e.inicio >= 0.2);
    const pal = words.filter(w => w.start >= ini && w.start < fim).map(w => ({ text: w.text, inicio: seg(w.start - ini), fim: seg(Math.min(w.end, fim) - ini) }));
    // A legenda some enquanto um painel está na tela; na referência com leitura, o painel só existe durante a leitura (antes disso, só o selo no canto).
    const painelTrechos = ev.filter(e => e.tipo === 'destaque' || e.tipo === 'referencia')
      .map(e => e.leitura ? [e.leitura.inicio, e.leitura.fim] : [e.inicio, e.fim]).filter(([a, b]) => b - a > 0);
    saidas.push({
      id: s.id, formato: s.formato, w: F.w, h: F.h, fps: perfil.fps,
      origem: { inicio: seg(ini), fim: seg(fim) }, duracao: seg(fim - ini),
      avatar: { arquivo: folha.fonte.video, inicioNoArquivo: seg(ini), posicao: s.posicaoAvatar ?? F.avatarPosicao },
      legenda: legenda ? paginasDeLegenda(pal, painelTrechos, F.palavrasPorPagina, D) : [],
      legendaAtiva: !!legenda,
      broll: ev.filter(e => e.tipo === 'broll').map(e => {
        const a = assets[e.asset];
        return { id: e.id, inicio: e.inicio, fim: e.fim, arquivo: a.arquivo, midia: tipoDoArquivo(a.arquivo),
          foco: e.foco ?? a.foco ?? [0.5, 0.5], movimento: e.movimento ?? 'nenhum', entrada: e.entrada ?? 'fade', saida: e.saida ?? 'fade',
          inicioNoArquivo: e.inicioNoArquivo ?? 0 };
      }),
      paineis: ev.filter(e => e.tipo === 'destaque' || e.tipo === 'referencia').map(e => ({ id: e.id, tipo: e.tipo, inicio: e.inicio, fim: e.fim, texto: e.texto ?? '', ref: e.ref ?? '', posicao: e.posicao ?? 'centro',
        ...(e.leitura ? { leitura: { ...e.leitura, paginas: paginasDeLeitura(pal, e.leitura, F.painel.palavrasLeitura ?? 8, D) } } : {}) })),
      camera: ev.filter(e => e.tipo === 'camera').map(e => ({ id: e.id, inicio: e.inicio, fim: e.fim, movimento: e.movimento })),
    });
  }
  for (const e of ok) {
    const naAlguma = saidas.some(s => e.inicio < s.origem.fim && e.fim > s.origem.inicio);
    if (!naAlguma) avisos.push(`Evento ${e.id}: fora de todas as saídas (não aparece em nenhum vídeo).`);
  }
  return { plano: { folhaMestre: folha.folhaMestre, projeto: folha.projeto ?? null, perfil: perfil.id, saidas }, erros, avisos, eventos };
}

// Páginas de legenda karaokê: grupos curtos de palavras. A legenda some enquanto um painel está na tela.
export function paginasDeLegenda(pal, trechosPainel, maxPalavras, D) {
  const noPainel = (t) => trechosPainel.some(([a, b]) => t >= a && t < b);
  const proxPainel = (t) => Math.min(...trechosPainel.filter(([a]) => a > t).map(([a]) => a), Infinity);
  const paginas = []; let atual = [];
  const fecha = () => { if (atual.length) paginas.push(atual); atual = []; };
  for (let k = 0; k < pal.length; k++) {
    const w = pal[k];
    if (noPainel(w.inicio)) { fecha(); continue; }
    const prev = atual.at(-1);
    if (prev && (atual.length >= maxPalavras || w.inicio - prev.fim > D.pausaQuebraPagina || /[.!?;:]$/.test(prev.text) || proxPainel(prev.inicio) <= w.inicio)) fecha();
    atual.push(w);
  }
  fecha();
  return paginas.map((ws, n) => {
    const prox = paginas[n + 1]?.[0].inicio ?? Infinity;
    const fim = Math.min(prox, ws.at(-1).fim + D.sobraPagina, proxPainel(ws[0].inicio));
    return { inicio: ws[0].inicio, fim: seg(Math.max(fim, ws.at(-1).inicio + 0.1)), palavras: ws };
  });
}

// Páginas do karaokê dentro do painel de leitura: sem buracos (cada página fica até a próxima começar; a 1ª desde a subida do painel).
export function paginasDeLeitura(pal, leitura, maxPalavras, D) {
  const ws = pal.filter(w => w.inicio >= leitura.inicio - 1e-9 && w.inicio < leitura.fim);
  const pgs = paginasDeLegenda(ws, [], maxPalavras, D);
  return pgs.map((pg, k) => ({ inicio: k === 0 ? leitura.inicio : pg.inicio, fim: pgs[k + 1]?.inicio ?? leitura.fim, palavras: pg.palavras }));
}
