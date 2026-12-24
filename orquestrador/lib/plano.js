import { resolverQuando, ocorrencias } from './ancoras.js';
import { tipoDoArquivo } from './folha.js';
import { seg, fmt } from './texto.js';
import { focoPelosRostos } from './rostos.js';

// Folha validada + palavras + perfil -> plano neutro (segundos, por saída). Não conhece o HyperFrames.
// Devolve { plano, erros, avisos, eventos } — eventos = tabela de resolução para o relatório.
export function montarPlano(folha, words, perfil, { duracaoVideo, primeiraCena = true } = {}) {
  const erros = [], avisos = [], rostosParciais = [], D = perfil.duracoes;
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
    let itens = null;
    if (ev.tipo === 'palavras' || ev.tipo === 'contador') {                     // cada item entra quando é falado, dentro do trecho do evento
      if (r.i == null) { const m = 'itens precisam de âncora em texto ("de" + "ate")'; erros.push(`Evento ${ev.id}: ${m}.`); eventos.push({ id: ev.id, tipo: ev.tipo, erro: m }); continue; }
      itens = []; let cursor = r.i, falhou = null;
      for (const it of ev.itens) {
        const texto = typeof it === 'string' ? it : it.texto, frase = typeof it === 'string' ? it : (it.em ?? it.texto);
        const a = ocorrencias(words, frase, cursor).find(o => o.i <= r.j);
        if (!a) { falhou = `item "${texto}": "${frase}" não foi falado entre "${ev.de}" e "${ev.ate}"`; break; }
        itens.push({ texto, t: seg(words[a.i].start) }); cursor = a.i + 1;
      }
      if (falhou) { erros.push(`Evento ${ev.id}: ${falhou}.`); eventos.push({ id: ev.id, tipo: ev.tipo, erro: falhou }); continue; }
      if (ev.tipo === 'palavras') for (const it of itens) if (palavrasDoItem(it.texto) > ITEM_MAX)
        avisos.push(`Evento ${ev.id}: o item "${it.texto}" tem mais de ${ITEM_MAX} palavras; a lista da lateral é só com textos curtos (resuma em 1 a ${ITEM_MAX} palavras no "texto"; o "em" continua o trecho falado).`);
    }
    if (ev.tipo === 'frase') {                                                    // painel animado à esquerda: cada linha entra quando é falada; no máximo perfil.frase.max s
      const F = perfil.frase ?? {}, max = ev.duracao ?? F.max ?? 7;
      const limite = r.i == null ? null : r.pontual ? words.findLastIndex(w => w.start < r.inicio + max) : r.j;
      itens = []; let cursor = r.i ?? 0, falhou = null;
      for (const it of ev.linhas ?? [ev.texto]) {
        const texto = typeof it === 'string' ? it : it.texto, frase = typeof it === 'string' ? null : it.em;
        if (frase == null || r.i == null) { itens.push({ texto, t: seg(itens.length ? itens.at(-1).t + (F.intervaloLinhas ?? 0.6) : r.inicio) }); continue; }
        const a = ocorrencias(words, frase, cursor).find(o => o.i <= limite);
        if (!a) { falhou = `linha "${texto}": "${frase}" não foi falado dentro da frase`; break; }
        itens.push({ texto, t: seg(Math.max(r.inicio, words[a.i].start)) }); cursor = a.i + 1;
      }
      if (falhou) { erros.push(`Evento ${ev.id}: ${falhou}.`); eventos.push({ id: ev.id, tipo: ev.tipo, erro: falhou }); continue; }
      if (r.pontual && ev.duracao == null) fim = ini + Math.min(max, Math.max(F.minimo ?? 4, itens.at(-1).t - ini + 2.5));
      else if (!r.pontual && ev.duracao == null) fim = r.fim + (F.segura ?? 0.6);
      fim = Math.min(fim, ini + max);
      const tarde = itens.find(it => it.t > fim - 1.2);
      if (tarde) { const m = `a linha "${tarde.texto}" é falada em ${fmt(tarde.t)}, mas a frase sai em ${fmt(fim)} (máximo ${max} s): comece o "de" mais perto ou divida em duas frases`; erros.push(`Evento ${ev.id}: ${m}.`); eventos.push({ id: ev.id, tipo: ev.tipo, erro: m }); continue; }
      for (const it of itens) if (palavrasDoItem(it.texto) > LINHA_MAX)
        avisos.push(`Evento ${ev.id}: a linha "${it.texto}" do painel tem mais de ${LINHA_MAX} palavras; o painel é um resumo da ideia (até ${LINHA_MAX} palavras por linha; o "em" continua o trecho falado).`);
    }
    if (ev.tipo === 'encerramento') fim = total;                                 // o encerramento vai até o fim do vídeo
    const painel = ev.tipo === 'destaque' || ev.tipo === 'referencia' || ev.tipo === 'palavra';
    if (painel && !leitura && ev.duracao == null && D[ev.tipo] && fim - ini < D[ev.tipo]) fim = ini + D[ev.tipo];    // painel curto demais para ler: estende até o mínimo do perfil
    if (!painel && r.pontual && ev.duracao == null && D[ev.tipo] == null && ev.tipo !== 'encerramento' && ev.tipo !== 'frase') fim = ini + 3.5;
    ini = Math.max(0, ini); fim = Math.min(total, fim);
    if (fim - ini < 0.2) { erros.push(`Evento ${ev.id}: trecho curto demais (${fmt(fim - ini)}).`); continue; }
    eventos.push({ ...ev, inicio: seg(ini), fim: seg(fim), leitura, itens, ancora: r.absoluto ? 'segundos' : 'texto' });
  }
  const validos = eventos.filter(e => !e.erro);
  avisos.push(...segurarDestaques(validos, perfil, total));
  const assinaturas = encaixarAssinaturas(validos, perfil, total);
  avisos.push(...assinaturas.avisos);
  for (const e of assinaturas.fora) eventos.splice(eventos.indexOf(e), 1);
  const ok = validos.filter(e => !assinaturas.fora.includes(e));
  const nPaineis = ok.filter(e => e.tipo === 'frase' && e.estilo !== 'assinatura').length, maxPaineis = perfil.frase?.maxPorCena ?? PAINEIS_MAX;
  if (nPaineis > maxPaineis) avisos.push(`${nPaineis} painéis nesta cena (o padrão é 2 ou ${maxPaineis}, só nos momentos-chave): o avatar fica se movendo a toda hora. Troque os outros por assinatura ("estilo": "assinatura" na frase; no roteiro, "assinatura" no lugar de "painel").`);

  // 2. Regras do perfil (sobre o tempo absoluto).
  const sobrepoe = (a, b) => a.inicio < b.fim && b.inicio < a.fim;
  const pares = (lista, msg) => { for (let x = 0; x < lista.length; x++) for (let y = x + 1; y < lista.length; y++) if (sobrepoe(lista[x], lista[y])) erros.push(msg(lista[x], lista[y])); };
  const brolls = ok.filter(e => e.tipo === 'broll'), cams = ok.filter(e => e.tipo === 'camera');
  pares(brolls, (a, b) => `Eventos ${a.id} e ${b.id}: dois b-rolls ao mesmo tempo (${fmt(Math.max(a.inicio, b.inicio))}).`);
  // Zonas de tela: duas coisas na mesma zona ao mesmo tempo é erro; o centro (gancho, citação, encerramento) cobre todas as outras.
  const zonas = ok.flatMap(zonasDoEvento);
  const NOME = { painel: 'dois painéis', canto: 'duas Bíblias no canto', centro: 'duas telas centrais', inferior: 'dois textos no terço inferior', lateral: 'duas coisas na lateral direita (listas, números, contadores)', assinatura: 'duas assinaturas' };
  for (let x = 0; x < zonas.length; x++) for (let y = x + 1; y < zonas.length; y++) {
    const a = zonas[x], b = zonas[y];
    if (a.id === b.id || !sobrepoe(a, b)) continue;
    const quando = fmt(Math.max(a.inicio, b.inicio));
    if (a.zona === b.zona) erros.push(`Eventos ${a.id} e ${b.id}: ${NOME[a.zona]} ao mesmo tempo (${quando}).`);
    else if ((a.zona === 'centro') !== (b.zona === 'centro') && a.zona !== 'canto' && b.zona !== 'canto') erros.push(`Eventos ${a.id} e ${b.id}: ${a.zona === 'centro' ? a.id : b.id} ocupa o centro da tela e cobriria o outro (${quando}).`);
  }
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
      // a folga nunca entra na fala vizinha: o short termina antes da 1ª sílaba da frase seguinte (e começa depois da anterior)
      const prox = words[r.j + 1], ant = words[r.i - 1];
      if (prox) fim = Math.max(r.fim, Math.min(fim, prox.start - 0.04));
      if (ant) ini = Math.min(r.inicio, Math.max(ini, ant.end + 0.02));
    }
    const F = perfil.formatos[s.formato];
    const legenda = s.legenda ?? folha.legenda?.ativa ?? F.legenda;
    // padrão do canal: a parte do TikTok não tem o lembrete de inscrição do YouTube; no short, só se ele couber inteiro
    const semInscricao = (e) => e.tipo === 'inscricao' && (s.parte || e.inicio < ini || e.fim > fim);
    // a assinatura é só do vídeo deitado; nos shorts e partes ela aparece como o painel de sempre
    const dentro = ok.filter(e => e.inicio < fim && e.fim > ini && !semInscricao(e)).map(e => s.formato === '9:16' && e.estilo ? { ...e, estilo: undefined } : e);
    for (const e of dentro) if (e.inicio < ini || e.fim > fim) avisos.push(`Evento ${e.id}: cortado pela borda da saída ${s.id}.`);
    const rb = (t) => seg(Math.min(fim, Math.max(ini, t)) - ini);       // rebase + recorte
    const ev = dentro.map(e => ({ ...e, inicio: rb(e.inicio), fim: rb(e.fim), leitura: e.leitura && { inicio: rb(e.leitura.inicio), fim: rb(e.leitura.fim) },
        itens: e.itens && e.itens.filter(it => it.t >= ini && it.t < fim).map(it => ({ ...it, t: rb(it.t) })) }))
      .filter(e => e.fim - e.inicio >= 0.2);
    liberarFinal(ev, s, seg(fim - ini), perfil, avisos);
    const pal = words.filter(w => w.start >= ini && w.start < fim).map(w => ({ text: w.text, inicio: seg(w.start - ini), fim: seg(Math.min(w.end, fim) - ini) }));
    // A legenda some enquanto um painel está na tela; na referência com leitura, o painel só existe durante a leitura (antes disso, só o selo no canto).
    const zs = ev.flatMap(zonasDoEvento);
    const painelTrechos = zs.filter(z => ['painel', 'centro', 'assinatura'].includes(z.zona)).map(z => [z.inicio, z.fim]).filter(([a, b]) => b - a > 0);
    const T = perfil.transicao ?? {}, corte = s.de != null;
    // a parte do TikTok é um vídeo sozinho: sempre abre e fecha com o fade, mesmo que no vídeo completo as cenas emendem
    const transicao = s.parte ? { entrada: true, saida: true }
      : { entrada: !corte && (folha.transicao?.entrada ?? T.entrada ?? false), saida: !corte && (folha.transicao?.saida ?? T.saida ?? false) };
    const paineis = ev.filter(e => e.tipo === 'destaque' || e.tipo === 'referencia').map(e => {
      const p = { id: e.id, tipo: e.tipo, inicio: e.inicio, fim: e.fim, texto: e.texto ?? '', ref: e.ref ?? '', posicao: e.posicao ?? 'centro', som: e.som };
      if (e.leitura) p.leitura = { ...e.leitura, paginas: paginasDeLeitura(pal, e.leitura, F.painel.palavrasLeitura ?? 8, D) };
      if (e.tipo === 'referencia' && e.painel === false) p.soSelo = true;
      if (p.leitura || p.soSelo) p.tMove = momentoDoSelo(p, D);
      return p;
    });
    const elementos = ev.filter(e => ELEMENTOS.includes(e.tipo)).map(e => {
      const x = { id: e.id, tipo: e.tipo, inicio: e.inicio, fim: e.fim, som: e.som };
      for (const k of ['texto', 'valor', 'unidade', 'rotulo', 'numero', 'termo', 'original', 'significado', 'realce', 'curtir', 'sino', 'estilo']) if (e[k] != null) x[k] = e[k];
      if (e.itens) x.itens = e.itens;
      if (e.tipo === 'citacao' && e.texto == null) {
        x.palavras = pal.filter(w => w.inicio >= e.inicio - 1e-9 && w.inicio < e.fim);
        x.paginas = paginasDeCitacao(x.palavras, s.formato === '9:16' ? LETRAS_CITACAO.vertical : LETRAS_CITACAO.horizontal);
      }
      return x;
    });
    const camera = ev.filter(e => e.tipo === 'camera').map(e => ({ id: e.id, inicio: e.inicio, fim: e.fim, movimento: e.movimento, som: e.som }));
    const vertical = s.formato === '9:16';
    const deslocar = !vertical && perfil.painel16x9 === 'deslocar' ? zs.filter(z => z.zona === 'painel').map(z => ({ inicio: z.inicio, fim: z.fim })) : [];
    const brollSaida = ev.filter(e => e.tipo === 'broll');
    const cameraAuto = perfil.cameraAuto ? camerasAutomaticas(zs, camera, deslocar, brollSaida, perfil.cameraAuto) : [];
    // assinatura: aproximação bem leve do avatar enquanto o texto entra (sem brigar com outro movimento por perto)
    if (perfil.cameraAuto) for (const z of zs.filter(z => z.zona === 'assinatura')) {
      const perto = [...camera, ...deslocar, ...brollSaida, ...cameraAuto].some(x => x.inicio < z.fim + 0.7 && z.inicio < x.fim + 0.7);
      if (!perto) cameraAuto.push({ inicio: z.inicio, fim: z.fim, leve: true });
    }
    const titulo = tituloDoCanal(folha, perfil, elementos, primeiraCena && s.de == null);
    // respiro: nenhum trecho com mais de ~7 s sem estímulo visual (a Bíblia só no canto conta só enquanto aparece)
    const R = perfil.respiro === false || !perfil.cameraAuto ? null : { max: 7, ...(perfil.respiro ?? {}) };
    const estimulos = [
      ...ev.map(e => e.tipo === 'referencia' && e.painel === false && !e.leitura ? [e.inicio, Math.min(e.fim, e.inicio + 2.5)] : [e.inicio, e.fim]),
      ...cameraAuto.map(c => [c.inicio, c.fim]),
      ...(titulo?.animar ? [[titulo.letras[0]?.t ?? 0, titulo.assenta]] : []),
    ];
    const resp = R ? respiros(seg(fim - ini), estimulos, pal, R) : [];
    for (const r of resp) cameraAuto.push({ inicio: r.inicio, fim: r.fim, respiro: true });
    cameraAuto.sort((a, b) => a.inicio - b.inicio);
    let sons = perfil.sons ? sinaisSonoros(paineis, elementos, transicao, seg(fim - ini), D, titulo) : [];
    if (perfil.sons) {
      for (const c of camera) if (typeof c.som === 'string') sons.push({ cat: c.som, t: c.inicio, id: c.id });   // "grave" do roteiro: câmera + som
      // destaques do respiro: som grave, sem repetir em menos de 25 s
      for (const r of resp.filter(r => r.enfase)) if (!sons.some(x => x.cat === 'impacto' && Math.abs(x.t - r.inicio) < 25)) sons.push({ cat: 'impacto', t: r.inicio, id: 'respiro' });
      sons = sons.sort((a, b) => a.t - b.t);
    }
    saidas.push({
      id: s.id, formato: s.formato, w: F.w, h: F.h, fps: perfil.fps,
      origem: { inicio: seg(ini), fim: seg(fim) }, duracao: seg(fim - ini),
      avatar: { arquivo: folha.fonte.video, inicioNoArquivo: seg(ini), posicao: s.posicaoAvatar ?? F.avatarPosicao },
      legenda: legenda ? paginasDeLegenda(pal, painelTrechos, F.palavrasPorPagina, D) : [],
      legendaAtiva: !!legenda,
      broll: emendarBroll(ev.filter(e => e.tipo === 'broll').map(e => {
        const a = assets[e.asset];
        // recorte pelos rostos (a.rostos vem do gerar: lib/rostos.js); o foco escrito à mão manda
        const focoAuto = (e, a) => {
          if (!a.rostos || e.foco || a.foco) return null;
          const r = focoPelosRostos(a.rostos, { largura: F.w, altura: F.h, movimento: e.movimento ?? 'nenhum', zoom: perfil.movimento?.zoom ?? 0.12 });
          if (r && r.cabem < r.total && !rostosParciais.some(x => x.id === e.id && x.formato === s.formato)) rostosParciais.push({ id: e.id, formato: s.formato, cabem: r.cabem, total: r.total });
          return r?.foco ?? null;
        };
        // legenda da imagem: no 16:9 fica embaixo à esquerda e aparece só no maior trecho da imagem sem painel ou outro texto
        // na tela (mín. 2 s); sem trecho livre, a imagem fica sem legenda. No 9:16 (shorts e partes) não há legenda da imagem.
        // Número e contador ficam na lateral direita e não brigam com ela.
        const tit = perfil.broll?.titulo === false || typeof e.titulo !== 'string' || !e.titulo.trim() || vertical ? null
          : trechoLivre(e.inicio + 0.35, e.fim, [...paineis.filter(p => !p.soSelo), ...elementos.filter(x => !['encerramento', 'numero', 'contador'].includes(x.tipo))], 2);
        return { id: e.id, inicio: e.inicio, fim: e.fim, arquivo: a.arquivo, midia: tipoDoArquivo(a.arquivo),
          foco: e.foco ?? a.foco ?? focoAuto(e, a) ?? [0.5, 0.4], movimento: e.movimento ?? 'nenhum', entrada: e.entrada ?? 'fade', saida: e.saida ?? 'fade',
          inicioNoArquivo: e.inicioNoArquivo ?? 0,
          titulo: tit && tit.ate - tit.de >= 2 ? e.titulo.trim() : null, ...(tit && tit.ate - tit.de >= 2 ? { tituloDe: seg(tit.de), tituloAte: seg(tit.ate) } : {}) };
      })),
      paineis, elementos, camera, cameraAuto, deslocar, transicao,
      deriva: perfil.movimento?.derivaContinua ?? 0,
      titulo,
      sons,
      trilha: trilhaDaSaida(folha, perfil, pal, elementos, seg(fim - ini), ini),
      ...(s.parte ? { parte: parteDaSaida(s, seg(fim - ini), zs, perfil, avisos, paineis, elementos) } : {}),
      ...((c => c ? { completo: c } : {})(!s.parte && /^short-/.test(s.id) ? chamadaDoShort(s, seg(fim - ini), zs, perfil, avisos) : null)),
    });
  }
  for (const e of ok) {
    const naAlguma = saidas.some(s => e.inicio < s.origem.fim && e.fim > s.origem.inicio);
    if (!naAlguma) avisos.push(`Evento ${e.id}: fora de todas as saídas (não aparece em nenhum vídeo).`);
  }
  return { plano: { folhaMestre: folha.folhaMestre, projeto: folha.projeto ?? null, perfil: perfil.id, saidas }, erros, avisos, eventos, rostosParciais };
}

// Começo da chamada final: nos shorts, "Assista ao estudo completo"; nas partes, "Continua na Parte N+1". null = sem chamada.
export function inicioDaChamadaFinal(s, duracao, perfil) {
  if (s.parte) return s.parte.n < s.parte.total ? seg(Math.max(0, duracao - Math.min(perfil.parte?.chamada ?? 3.4, duracao / 3))) : null;
  if (!/^short-/.test(s.id) || perfil.short?.chamada === false || perfil.short?.chamada?.alto) return null;   // no alto não encosta em nenhum texto
  return seg(Math.max(0, duracao - Math.min(perfil.short?.chamada?.duracao ?? 5, duracao / 3)));
}

// Final dos shorts e das partes sem textos encavalados: o texto que invade a chamada final sai antes dela; se não sobra tempo
// de ler, ele não entra nesta saída (a legenda mostra a fala) e o gerar avisa. Muda só esta saída, nunca a cena completa.
export function liberarFinal(ev, s, duracao, perfil, avisos) {
  const limite = inicioDaChamadaFinal(s, duracao, perfil);
  if (limite == null) return;
  for (const e of [...ev]) {
    if (!TEXTOS.has(e.tipo) || e.tipo === 'referencia' || e.fim <= limite) continue;     // a leitura da Bíblia não é cortada (só avisa)
    const novo = seg(limite - 0.1), lido = e.itens?.length ? novo - e.itens.at(-1).t >= 0.9 : novo - e.inicio >= 1.5;
    if (lido && e.tipo !== 'inscricao' && e.tipo !== 'encerramento') { e.fim = novo; continue; }
    ev.splice(ev.indexOf(e), 1);
    avisos.push(`Saída ${s.id}: ${e.id} não entra (cairia em cima da chamada final); a legenda mostra a fala.`);
  }
}

// Parte do TikTok: selo "Parte N/T" + história (topo, o vídeo todo) e, menos na última, a chamada "Continua na Parte N+1"
// nos últimos segundos (só texto, sem gravar). Avisa se algo do centro ou um painel estiver na tela nessa hora.
export function parteDaSaida(s, duracao, zonas, perfil, avisos, paineis = [], textos = []) {
  const P = perfil.parte ?? {}, { n, total } = s.parte;
  const historia = String(s.parte.historia ?? '').trim();
  const parte = { n, total, historia, selo: { inicio: seg(Math.min(P.seloEntra ?? 0.8, duracao / 4)) }, chamada: null, cedeAoSelo: [] };
  // trechos em que o selo da Bíblia está no canto superior esquerdo (do movimento para o canto até sumir), juntando os vizinhos
  const cantos = paineis.filter(p => p.leitura || p.soSelo).map(p => [Math.max(0, (p.tMove ?? p.inicio) - 0.35), p.fim + 0.1]).sort((a, b) => a[0] - b[0]);
  for (const [a, b] of cantos) { const u = parte.cedeAoSelo.at(-1); if (u && a <= u[1] + 1.5) u[1] = Math.max(u[1], b); else parte.cedeAoSelo.push([a, b]); }
  parte.cedeAoSelo = parte.cedeAoSelo.map(([a, b]) => [seg(a), seg(Math.min(duracao, b))]);
  // chamada para o canal do YouTube nos últimos segundos de toda parte ("Estudo completo no canal" / "@arroba"), discreta, no alto
  const K = P.canal === false ? null : { duracao: 6, rotulo: 'Estudo completo no canal', arroba: '@DialogoDiarioOficial', ...(P.canal ?? {}) };
  if (K?.arroba) {
    // espera o último texto sair da tela, desde que ainda sobrem 3 s; no encerramento, desce para não cobrir a despedida
    let inicio = Math.max(0, duracao - Math.min(K.duracao, duracao / 3));
    const enc = textos.find(e => e.tipo === 'encerramento');
    for (const e of textos.filter(e => e !== enc && TEXTOS.has(e.tipo) && e.tipo !== 'referencia').sort((a, b) => a.inicio - b.inicio))
      if (e.fim > inicio && e.fim + 0.1 <= duracao - 3) inicio = e.fim + 0.1;
      else if (e.fim > inicio) avisos.push(`Saída ${s.id}: ${e.id} está na tela junto com "${K.rotulo}" (últimos segundos).`);
    parte.canal = { inicio: seg(inicio), fim: seg(duracao), rotulo: K.rotulo, arroba: K.arroba, ...(enc ? { desce: seg(Math.max(inicio, enc.inicio)) } : {}) };
  }
  if (n < total) {
    const fade = perfil.transicao?.fadeSaida ?? 0.45, d = Math.min(P.chamada ?? 3.4, duracao / 3);
    const inicio = seg(Math.max(0, duracao - d)), fim = seg(duracao);
    parte.chamada = { inicio, fim, sai: seg(fim - fade), texto: P.textoChamada ?? 'Continua na', destino: `Parte ${n + 1}` };
    for (const z of zonas) if (z.fim > inicio + 0.05 && ['centro', 'painel'].includes(z.zona))
      avisos.push(`Saída ${s.id}: ${z.id} está na tela durante a chamada "Continua na Parte ${n + 1}" (últimos ${fmt(d)}).`);
  }
  return parte;
}

// Short do YouTube: nos últimos segundos, uma chamada para o vídeo completo (sem o selo "Parte N/T" nem o @ do canal, que são
// das partes do TikTok). Mesmo visual da chamada das partes. perfil.short.chamada: { duracao, rotulo, texto } ou false.
export function chamadaDoShort(s, duracao, zonas, perfil, avisos) {
  const cfg = perfil.short?.chamada;
  if (cfg === false) return null;
  const K = { duracao: 5, rotulo: 'Assista ao estudo completo', texto: 'Toque no link do vídeo', abertura: { entra: 0.6, duracao: 3.5 }, ...(cfg ?? {}) };
  const inicio = seg(Math.max(0, duracao - Math.min(K.duracao, duracao / 3)));
  if (!K.alto) for (const z of zonas) if (z.fim > inicio + 0.05 && ['centro', 'painel'].includes(z.zona))      // zonas já no tempo do short
    avisos.push(`Saída ${s.id}: ${z.id} está na tela durante a chamada para o vídeo completo (últimos ${fmt(duracao - inicio)}).`);
  // também no começo (perfil.short.chamada.abertura: { entra, duracao } ou false), se couber antes da do fim
  // A do começo entra no primeiro trecho livre do centro (sem painel nem texto do centro) até ~8 s; se não houver, fica só a do fim.
  const A = K.abertura, ocupa = zonas.filter(z => ['centro', 'painel'].includes(z.zona));
  let abertura = null;
  if (A) {
    const dur = A.duracao ?? 3.5, limite = Math.min(A.ate ?? 8, inicio - 1);
    let t = A.entra ?? 0.6;
    for (let k = 0; k < 20 && t + dur <= limite; k++) {
      const z = ocupa.find(z => z.inicio < t + dur + 0.2 && z.fim > t - 0.2);
      if (!z) { abertura = { inicio: seg(t), fim: seg(t + dur) }; break; }
      t = z.fim + 0.3;
    }
    if (!abertura) avisos.push(`Saída ${s.id}: sem espaço livre no começo para a chamada do estudo completo (fica só a do fim).`);
  }
  // linha para o link (em vez da seta): surge no começo, fica fraca com um pulso leve e pisca forte na chamada final
  const linha = K.linha ? { inicio: abertura?.inicio ?? seg(Math.min(0.6, duracao / 4)), pulso: K.linha.pulso ?? 9 } : null;
  return { inicio, fim: seg(duracao), rotulo: K.rotulo, texto: K.texto, abertura, ...(linha ? { linha } : {}), ...(K.alto ? { alto: true } : {}),
    // na altura do pescoço, acima das listas e frases; com um texto do centro no final (citação, encerramento), sobe para a testa
    ...(K.alto && ocupa.some(z => z.zona === 'centro' && z.fim > inicio + 0.05) ? { topo: true } : {}) };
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

// Citação na tela: no máximo 3 linhas por vez (a tela não fica carregada de texto). O texto passa em páginas que
// acompanham a fala; cada página corta, de preferência, numa pontuação. "letras" = o que cabe em 3 linhas.
export const LETRAS_CITACAO = { horizontal: 96, vertical: 72 };
export function paginasDeCitacao(palavras, letras) {
  const pgs = []; let de = 0, tam = 0;
  for (let k = 0; k < palavras.length; k++) {
    const t = palavras[k].text.length + (k > de ? 1 : 0);
    if (k > de && tam + t > letras) {
      // volta até a última pontuação da página, se ela já estiver pelo menos na metade
      let corte = k - 1;
      for (let q = k - 1; q > de; q--) if (/[,;:.!?…]["”]?$/.test(palavras[q].text)) { if (palavras.slice(de, q + 1).map(w => w.text).join(' ').length >= letras * 0.5) corte = q; break; }
      pgs.push({ de, ate: corte }); de = corte + 1; k = corte; tam = 0; continue;
    }
    tam += t;
  }
  if (de < palavras.length) pgs.push({ de, ate: palavras.length - 1 });
  return pgs.map((p, n) => ({ ...p, inicio: n === 0 ? null : palavras[p.de].inicio }));
}

// ---------- Layout padrão do canal (perfil diadia-v2) ----------
// Tempo para fixar: o último item de uma lista (palavras, contador) ou a última linha de uma frase fica na tela pelo menos
// perfil.duracoes.segurarDestaque (1,8 s) antes de começar a sair (~0,4 s). Só estende até o próximo texto na tela (nunca
// encavala), até o máximo da frase (perfil.frase.max) e até o fim do vídeo; quem escreveu "duracao" manda.
const SEGURAVEIS = new Set(['palavras', 'contador', 'frase']);
const TEXTOS = new Set(['gancho', 'palavras', 'contador', 'numero', 'topico', 'citacao', 'palavra', 'destaque', 'encerramento', 'frase', 'inscricao', 'referencia']);
export function segurarDestaques(evs, perfil, total) {
  const segura = perfil.duracoes?.segurarDestaque ?? 1.8, saida = 0.4, folga = 0.15, avisos = [];
  for (const e of evs) {
    if (!SEGURAVEIS.has(e.tipo) || e.duracao != null || !e.itens?.length) continue;
    const alvo = e.itens.at(-1).t + segura + saida;
    if (alvo <= e.fim) continue;
    let teto = total, quem = null;
    for (const x of evs) if (x !== e && TEXTOS.has(x.tipo) && !(x.tipo === 'referencia' && x.painel === false && !x.leitura) && x.inicio >= e.fim - 1e-9 && x.inicio - folga < teto) { teto = x.inicio - folga; quem = x; }
    if (e.tipo === 'frase' && e.inicio + (perfil.frase?.max ?? 7) < teto) { teto = e.inicio + (perfil.frase?.max ?? 7); quem = null; }
    const novo = Math.min(alvo, teto);
    if (novo > e.fim) e.fim = seg(novo);
    const fica = e.fim - saida - e.itens.at(-1).t;
    if (quem && fica < 1) avisos.push(`Evento ${e.id}: o último item ("${e.itens.at(-1).texto}") fica só ${fmt(Math.max(0, fica))} na tela, porque ${quem.id} entra logo depois; afaste os dois destaques (~2 s entre eles) para dar tempo de ler.`);
  }
  return avisos;
}

// Assinatura (frase com "estilo": "assinatura"): o destaque leve no canto inferior direito do 16:9. Nunca divide a tela com
// outro texto: espera o que está na tela sair e sai antes do próximo. Se a fala dela já passou, ou não sobra tempo de ler,
// fica de fora com aviso. Muda os tempos dos eventos; devolve { fora: [eventos], avisos }.
export function encaixarAssinaturas(evs, perfil, total) {
  const folga = 0.15, saida = 0.4, segura = perfil.duracoes?.segurarDestaque ?? 1.8, minimo = 1.6, max = perfil.frase?.max ?? 7;
  const texto = (x) => TEXTOS.has(x.tipo) && !(x.tipo === 'referencia' && x.painel === false && !x.leitura);
  const assina = evs.filter(e => e.tipo === 'frase' && e.estilo === 'assinatura').sort((a, b) => a.inicio - b.inicio);
  const naTela = evs.filter(e => texto(e) && !assina.includes(e)), fora = [], avisos = [];
  for (const e of assina) {
    const falaAte = Math.max(e.itens.at(-1).t + 1, Math.min(e.fim, e.inicio + max));
    let ini = e.inicio, quem = null;
    for (let x; (x = naTela.find(x => x.fim > ini + 1e-9 && x.inicio < ini + minimo)); ) { ini = x.fim + folga; quem = x; }
    const itens = []; for (const it of e.itens) itens.push({ ...it, t: seg(Math.max(it.t, ini, itens.length ? itens.at(-1).t + 0.4 : 0)) });
    const depois = naTela.filter(x => x.inicio >= ini).sort((a, b) => a.inicio - b.inicio)[0];
    const teto = Math.min(total, ini + max, depois ? depois.inicio - folga : Infinity), ultimo = itens.at(-1).t;
    const fim = Math.min(Math.max(e.fim, e.duracao == null ? ultimo + segura + saida : 0), teto);
    const nome = `"${e.itens.map(it => it.texto).join(' / ')}"`;
    if (ini > falaAte) { fora.push(e); avisos.push(`Evento ${e.id}: a assinatura ${nome} ficou de fora, porque ${quem.id} está na tela até a fala dela passar; escolha outro trecho.`); continue; }
    if (fim - ultimo < 1.2) { fora.push(e); avisos.push(`Evento ${e.id}: a assinatura ${nome} ficou de fora, sem tempo de ler antes de ${depois?.id ?? 'o fim da cena'}; afaste os dois destaques (~2 s) ou escolha outro trecho.`); continue; }
    e.inicio = seg(ini); e.fim = seg(fim); e.itens = itens; naTela.push(e);
  }
  return { fora, avisos };
}

// Painel da esquerda (move o avatar): só nos momentos-chave, no máximo 3 por cena (padrão do canal desde 23/12/2026).
export const PAINEIS_MAX = 3;
// Lista da lateral (palavras): cada item com no máximo 3 palavras (padrão do canal desde 21/12/2026).
export const ITEM_MAX = 3;
// Painel da esquerda (frase): cada linha com no máximo 4 palavras, um resumo da ideia (padrão do canal desde 21/12/2026).
export const LINHA_MAX = 4;
export const palavrasDoItem = (t) => String(t).split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length;
export const ELEMENTOS = ['gancho', 'palavras', 'contador', 'numero', 'topico', 'citacao', 'palavra', 'encerramento', 'frase', 'inscricao'];
// Chamada de inscrição: momentos (s desde o início, para 5,5 s; encolhem se o trecho for menor) do cartão, dos cliques e da saída.
export function temposInscricao(e) {
  const k = Math.min(1, (e.fim - e.inicio) / 5.5), T = (x) => seg(e.inicio + x * k);
  const cliques = [T(1.3)];
  if (e.curtir !== false) cliques.push(T(2.45));
  if (e.sino !== false) cliques.push(T(e.curtir !== false ? 3.5 : 2.45));
  return { k, entra: T(0), cliques, cursorSai: T(Math.min(4.3, (cliques.at(-1) - e.inicio) / k + 0.7)) };
}
const ZONA = { inscricao: 'inferior', destaque: 'painel', palavra: 'painel', frase: 'painel', gancho: 'centro', citacao: 'centro', encerramento: 'centro', palavras: 'lateral', topico: 'inferior', numero: 'lateral', contador: 'lateral' };

// Em que parte da tela (e quando) cada evento aparece. A referência com leitura ocupa o canto (selo) e, na leitura, o painel.
export function zonasDoEvento(e) {
  if (e.erro) return [];
  const z = (zona, inicio, fim) => ({ id: e.id, zona, inicio, fim });
  if (e.tipo === 'referencia') {
    if (e.leitura) return [z('canto', e.inicio, e.fim), z('painel', e.leitura.inicio, e.leitura.fim)];
    if (e.painel === false) return [z('canto', e.inicio, e.fim)];
    return [z('painel', e.inicio, e.fim)];
  }
  if (e.tipo === 'frase' && e.estilo === 'assinatura') return [z('assinatura', e.inicio, e.fim)];
  return ZONA[e.tipo] ? [z(ZONA[e.tipo], e.inicio, e.fim)] : [];
}

// Quando a Bíblia sai do centro para o canto: depois da entrada e de um tempo no centro, antes da leitura começar.
export function momentoDoSelo(p, D) {
  const t0 = p.inicio + 0.1, move = Math.min(D.seloMove, Math.max(0.3, (p.fim - p.inicio) / 4));
  const alvo = p.leitura ? p.leitura.inicio - move : p.inicio + D.seloCentro;
  return seg(Math.min(p.fim - D.painelSaida - move, Math.max(t0 + 0.9, Math.min(p.inicio + D.seloCentro, alvo))));
}

// Câmera automática: aproxima de leve quando entra uma palavra-chave, número, contador ou tópico (sem b-roll por cima,
// sem câmera manual e sem o avatar deslocado pelo painel). Trechos próximos viram um só.
// Maior trecho dentro de [de, ate] sem nenhum dos itens na tela (com 0,3 s de folga em volta de cada um); null se < min.
export function trechoLivre(de, ate, itens, min = 0) {
  const ocup = itens.map(x => [x.inicio - 0.3, (x.fim ?? x.inicio) + 0.3]).filter(([a, b]) => a < ate && b > de).sort((p, q) => p[0] - q[0]);
  let melhor = null, t = de;
  const tenta = (a, b) => { if (b - a >= min && (!melhor || b - a > melhor.ate - melhor.de)) melhor = { de: a, ate: b }; };
  for (const [a, b] of ocup) { tenta(t, Math.min(a, ate)); t = Math.max(t, b); }
  tenta(t, ate);
  return melhor;
}

export function camerasAutomaticas(zs, manuais, deslocar, brolls, cfg) {
  const livre = (a, b) => ![...manuais, ...deslocar, ...brolls].some(x => a < x.fim && x.inicio < b);
  const alvos = zs.filter(z => z.zona === 'inferior' || z.zona === 'lateral').filter(z => livre(z.inicio, z.fim)).sort((a, b) => a.inicio - b.inicio);
  const out = [];
  for (const z of alvos) {
    const u = out.at(-1);
    if (u && z.inicio - u.fim < (cfg.juntar ?? 1)) u.fim = Math.max(u.fim, z.fim); else out.push({ inicio: z.inicio, fim: z.fim });
  }
  return out.filter(c => livre(c.inicio, c.fim));
}

// Respiro (regra do canal: no máximo ~7 s da mesma imagem sem nenhum estímulo visual). Nos vazios entre os eventos
// (b-roll, painéis, textos, câmeras, a Bíblia aparecendo), entra uma aproximação leve do avatar, começando numa frase.
// Frase curta e forte ("Eles riram.", "Pode ser.") ou que termina em pergunta/"..." é um destaque: ganha o som grave.
// estimulos: [[ini, fim]] no tempo da saída; pal: palavras da saída ({text, inicio, fim}). Devolve [{ inicio, fim, enfase }].
export function respiros(duracao, estimulos, pal, { max = 7, minMov = 2.5, maxMov = 4.5 } = {}) {
  const iv = estimulos.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]), cheio = [];
  for (const [a, b] of iv) { const u = cheio.at(-1); if (u && a <= u[1]) u[1] = Math.max(u[1], b); else cheio.push([a, b]); }
  const vazios = []; let t = 0;
  for (const [a, b] of cheio) { if (a > t) vazios.push([t, a]); t = Math.max(t, b); }
  if (duracao > t) vazios.push([t, duracao]);
  const fimDeFrase = (w) => /[.?!…]["”]?$/.test(w?.text ?? '');
  const inicios = pal.map((w, k) => k === 0 || fimDeFrase(pal[k - 1]) ? k : -1).filter(k => k >= 0);
  const fimDaFrase = (k) => { let j = k; while (j < pal.length - 1 && !fimDeFrase(pal[j])) j++; return j; };
  const out = [];
  for (const [a, b] of vazios) {
    let cur = a;
    while (b - cur > max) {
      const ok = inicios.filter(k => pal[k].inicio >= cur + 2 && pal[k].inicio <= cur + max - 0.3 && pal[k].inicio < b - minMov);
      // um destaque (frase curta e forte) no trecho tem a preferência; senão, o começo de frase mais tardio
      const destaque = (k) => { const j = fimDaFrase(k); return j - k + 1 <= 6 && (j - k + 1 <= 3 || /(\?|!|\.\.\.|…)["”]?$/.test(pal[j].text)); };
      let k = ok.filter(destaque).at(-1) ?? ok.at(-1);
      if (k == null) {                                                     // sem começo de frase no lugar: a palavra mais perto de 70% do limite
        const alvo = cur + max * 0.7, ws = pal.map((w, i) => i).filter(i => pal[i].inicio >= cur + 2 && pal[i].inicio < b - minMov);
        if (!ws.length) break;
        k = ws.sort((x, y) => Math.abs(pal[x].inicio - alvo) - Math.abs(pal[y].inicio - alvo))[0];
      }
      const j = fimDaFrase(k), ini = pal[k].inicio;
      const fim = Math.min(b, ini + Math.max(minMov, Math.min(maxMov, pal[j].fim - ini)));
      if (fim - ini < 1.5) break;
      out.push({ inicio: seg(ini), fim: seg(fim), enfase: inicios.includes(k) && destaque(k) });
      cur = fim;
    }
  }
  return out;
}

// Título do canal no topo à direita, em todas as cenas. Na 1ª cena (ou vídeo avulso) é digitado letra a letra depois do gancho,
// brilha e assenta em opacidade média; nas outras cenas já começa assentado. "titulo": false na folha desliga.
export function tituloDoCanal(folha, perfil, elementos, animar) {
  const cfg = perfil.titulo;
  if (!cfg?.texto || folha.titulo === false) return null;
  const texto = folha.titulo?.texto ?? cfg.texto, opacidade = cfg.opacidade ?? 0.55;
  if (!animar || folha.titulo?.entrada === 'fixo') return { texto, opacidade, animar: false };
  const g = elementos.find(e => e.tipo === 'gancho' && e.inicio < 15);
  const t0 = seg(folha.titulo?.t ?? (g ? g.fim + 0.5 : 1));
  const passo = cfg.intervalo ?? 0.085, letras = []; let t = t0;
  [...texto].forEach((c, i) => { letras.push({ c, t: seg(t) }); t += c === ' ' ? passo * 2.2 : passo * (1 + 0.35 * Math.sin(i * 2.7)); });   // ritmo de digitação humana (determinístico)
  const fimDigitar = seg(t);
  return { texto, opacidade, animar: true, letras, fimDigitar, assenta: seg(fimDigitar + (cfg.brilho ?? 1.6)) };
}

// Sons: cada momento vira uma "deixa" com a categoria (pasta em canal/sons). O CLI escolhe o arquivo.
export function sinaisSonoros(paineis, elementos, transicao, duracao, D, titulo = null) {
  const out = [], add = (cat, t, id) => { if (cat && t >= 0 && t < duracao) out.push({ cat, t: seg(t), id }); };
  if (titulo?.animar) for (const l of titulo.letras) if (l.c.trim()) add('digitar', l.t, 'titulo');
  for (const p of paineis) {
    if (p.som === false) continue;
    if (p.leitura || p.soSelo) {
      add(p.som ?? 'biblia-aparece', p.inicio, p.id);
      add('biblia-move', p.tMove, p.id);
      if (p.leitura) add('painel-sobe', p.leitura.inicio, p.id);
      if (p.leitura && Math.abs(p.leitura.fim - p.fim) > 0.5) add('painel-desce', p.leitura.fim - D.painelSaida, p.id);
      add('biblia-fecha', p.fim - D.painelSaida, p.id);                         // a Bíblia sai fechando (com a leitura, substitui o painel descendo)
    } else {
      add(p.som ?? (p.tipo === 'referencia' ? 'biblia-aparece' : 'painel-sobe'), p.inicio, p.id);
      add('painel-desce', p.fim - D.painelSaida, p.id);
    }
  }
  const PADRAO = { gancho: 'impacto', topico: 'impacto', numero: 'pop', palavra: 'painel-sobe', citacao: 'painel-sobe' };
  for (const e of elementos) {
    if (e.som === false) continue;
    if (e.tipo === 'inscricao') {
      add(e.som ?? 'pop', e.inicio, e.id);
      for (const t of temposInscricao(e).cliques) add('clique', t, e.id);
      continue;
    }
    if (e.tipo === 'frase' && e.estilo === 'assinatura') { add('pop', e.itens.at(-1).t, e.id); continue; }   // destaque leve: só o "pop" na palavra-chave
    if (e.tipo === 'frase') {
      if (e.som == null) add('impacto', e.inicio, e.id);                      // frase de efeito = momento-chave: o grave do gancho
      add(e.som ?? 'painel-sobe', e.inicio, e.id);
      for (const it of e.itens.slice(1)) add('pop', it.t, e.id);
      add('painel-desce', e.fim - D.painelSaida, e.id);
      continue;
    }
    if (e.itens) for (const it of e.itens) add(e.som ?? 'pop', it.t, e.id);
    else add(e.som ?? PADRAO[e.tipo], e.inicio, e.id);
    if (e.tipo === 'palavra') add('painel-desce', e.fim - D.painelSaida, e.id);
  }
  if (transicao.saida) add('transicao', Math.max(0, duracao - (D.transicaoSom ?? 1.2)), 'cena');
  return out.sort((a, b) => a.t - b.t);
}

// Imagens emendadas (saída "corte" seguida de entrada "corte", ex.: a sequência do "Imagine a cena"): a anterior fica até a
// próxima entrar, cobrindo a pausa entre as frases (até 1,5 s), para o avatar não aparecer por um instante no meio.
export function emendarBroll(lista) {
  const b = [...lista].sort((x, y) => x.inicio - y.inicio);
  for (let k = 0; k + 1 < b.length; k++) {
    const a = b[k], p = b[k + 1], vao = p.inicio - a.fim;
    if (a.saida === 'corte' && p.entrada === 'corte' && vao > 0 && vao <= 1.5) a.fim = p.inicio;
  }
  return b;
}

// Trilha de fundo: abaixa enquanto há fala (trechos com pausas curtas viram um só) e sobe no encerramento.
export function trilhaDaSaida(folha, perfil, pal, elementos, duracao, inicioDaSaida) {
  const cfg = perfil.trilha;
  if (!cfg || folha.trilha === false || (!cfg.ativa && !folha.trilha)) return null;
  const pausa = cfg.pausaSobe ?? 1.2, rampa = cfg.rampa ?? 0.35, baixo = cfg.abaixar ?? 0.35;
  const falas = [];
  for (const w of pal) { const u = falas.at(-1); if (u && w.inicio - u[1] < pausa) u[1] = w.fim; else falas.push([w.inicio, w.fim]); }
  const enc = elementos.find(e => e.tipo === 'encerramento');
  // data-volume = nível mais alto (o do final); os pontos são frações dele: pausa = 1/pico, fala = abaixar/pico, final = 1.
  const pico = Math.max(1, folha.trilha?.final ?? cfg.final ?? 1), P = (v) => seg(v / pico);
  // fala colada na borda (cenas cortadas de um vídeo único, ou pausa curta no começo/fim): a música já entra/sai baixa,
  // sem subir por um instante no corte entre as cenas
  const pts = [{ t: 0, v: P(falas.length && falas[0][0] < pausa ? baixo : 1) }];
  for (const [a, b] of falas) {
    if (enc && a >= enc.inicio) break;
    const colaFim = !enc && duracao - b < pausa;
    pts.push({ t: seg(Math.max(0, a - rampa)), v: pts.length === 1 && a < pausa ? P(baixo) : P(1) }, { t: seg(a), v: P(baixo) }, { t: seg(b), v: P(baixo) }, { t: seg(Math.min(duracao, b + rampa)), v: colaFim ? P(baixo) : P(1) });
  }
  if (enc && pico > 1) {                                                         // no encerramento a música sobe um pouco
    const t0 = Math.max(pts.at(-1).t, enc.inicio);
    pts.push({ t: seg(t0), v: pts.at(-1).v }, { t: seg(Math.min(duracao, t0 + (cfg.subidaFinal ?? 2))), v: 1 });
  }
  const limpos = pts.filter((p, k) => k === 0 || p.t >= pts[k - 1].t).slice(0, 510);
  return { arquivo: folha.trilha?.arquivo ?? null, canal: folha.trilha?.canal ?? null, volumeFixo: folha.trilha?.volume != null, volume: seg((folha.trilha?.volume ?? cfg.volume ?? 0.18) * pico),
    inicioNoArquivo: seg((folha.trilha?.inicio ?? 0) + inicioDaSaida), fadeIn: cfg.fadeIn ?? 1.5, fadeOut: cfg.fadeOut ?? 2.5, pontos: limpos };
}
