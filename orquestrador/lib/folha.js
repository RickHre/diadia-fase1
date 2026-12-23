// Validação da Folha Mestre v0.x (esquema, vocabulário, ids, assets).
// Erro = impede a geração. Aviso = só informa.

export const VERSAO_SUPORTADA = 0;           // maior suportada: 0.x
export const FORMATOS = ['16:9', '9:16'];
export const VOCAB = {
  movimentoBroll: ['nenhum', 'zoom_in_lento', 'zoom_out_lento', 'pan_esquerda', 'pan_direita', 'pan_cima', 'pan_baixo'],
  transicao: ['corte', 'fade'],
  camera: ['aproximar', 'afastar', 'deriva'],
  posicao: ['centro', 'alto', 'baixo'],
};
const TIPOS = {
  broll:      { trecho: true,  pontualOk: false, obrig: ['asset'], campos: ['asset', 'movimento', 'entrada', 'saida', 'foco', 'inicioNoArquivo', 'titulo'] },
  destaque:   { trecho: true,  pontualOk: true,  obrig: ['texto'], campos: ['texto', 'duracao', 'posicao'] },
  referencia: { trecho: true,  pontualOk: true,  obrig: ['ref'],   campos: ['ref', 'texto', 'duracao', 'leitura', 'painel'] },
  camera:     { trecho: true,  pontualOk: false, obrig: ['movimento'], campos: ['movimento'] },
  // Layout padrão do canal (perfil diadia-v2):
  gancho:      { trecho: true,  pontualOk: true,  obrig: ['texto'],  campos: ['texto', 'duracao'] },
  palavras:    { trecho: true,  pontualOk: false, obrig: ['itens'],  campos: ['itens'] },
  contador:    { trecho: true,  pontualOk: false, obrig: ['itens'],  campos: ['itens'] },
  numero:      { trecho: true,  pontualOk: true,  obrig: ['valor'],  campos: ['valor', 'unidade', 'rotulo', 'duracao'] },
  topico:      { trecho: true,  pontualOk: true,  obrig: ['texto'],  campos: ['numero', 'texto', 'duracao'] },
  citacao:     { trecho: true,  pontualOk: false, obrig: [],         campos: ['texto'] },
  palavra:     { trecho: true,  pontualOk: true,  obrig: ['termo'],  campos: ['termo', 'original', 'significado', 'duracao'] },
  encerramento:{ trecho: false, pontualOk: true,  obrig: [],         campos: ['texto'] },
  inscricao:   { trecho: true,  pontualOk: true,  obrig: [],         campos: ['texto', 'curtir', 'sino', 'duracao'] },
  frase:       { trecho: true,  pontualOk: true,  obrig: [],         campos: ['texto', 'linhas', 'rotulo', 'realce', 'duracao', 'estilo'] },
};
export const TIPOS_VALIDOS = Object.keys(TIPOS);
const COMUNS = ['id', 'tipo', 'em', 'de', 'ate', 'ocorrencia', 't', 'ate_t', 'antes', 'depois', 'nota', 'som'];
const RAIZ = ['folhaMestre', 'projeto', 'perfil', 'fonte', 'legenda', 'assets', 'saidas', 'eventos', 'nota', 'trilha', 'transicao', 'paleta'];
const EXT_IMG = /\.(png|jpe?g|webp|gif|svg)$/i, EXT_VID = /\.(mp4|webm|mov)$/i, EXT_AUD = /\.(wav|mp3|m4a|ogg)$/i;

export const tipoDoArquivo = (arq) => EXT_IMG.test(arq) ? 'imagem' : EXT_VID.test(arq) ? 'video' : EXT_AUD.test(arq) ? 'audio' : null;

// existe(caminhoRelativo) -> boolean: injetado para testar sem disco.
export function validarFolha(f, { existe = () => true } = {}) {
  const erros = [], avisos = [];
  const E = (m) => erros.push(m), A = (m) => avisos.push(m);
  if (!f || typeof f !== 'object' || Array.isArray(f)) return { erros: ['A Folha Mestre não é um objeto JSON.'], avisos };

  // versão
  const v = String(f.folhaMestre ?? '');
  if (!/^\d+\.\d+$/.test(v)) E('"folhaMestre" (versão) é obrigatório, no formato "0.1".');
  else if (Number(v.split('.')[0]) !== VERSAO_SUPORTADA) E(`Versão ${v} não suportada (este orquestrador lê 0.x).`);
  for (const k of Object.keys(f)) if (!RAIZ.includes(k)) A(`Campo desconhecido na raiz: "${k}" (ignorado).`);

  // fonte
  if (!f.fonte?.video) E('"fonte.video" é obrigatório (o vídeo do avatar, ex.: "avatar.mp4").');
  else if (tipoDoArquivo(f.fonte.video) !== 'video') E(`"fonte.video" não parece vídeo: ${f.fonte.video}`);
  else if (!existe(f.fonte.video)) E(`Arquivo do avatar não encontrado: ${f.fonte.video}`);
  if (!f.fonte?.transcricao) E('"fonte.transcricao" é obrigatório (o JSON exportado pelo Blueprint).');
  else if (!existe(f.fonte.transcricao)) E(`Arquivo da transcrição não encontrado: ${f.fonte.transcricao}`);

  // trilha e transição de cena
  if (f.trilha != null && f.trilha !== false && (typeof f.trilha !== 'object' || (f.trilha.arquivo != null && typeof f.trilha.arquivo !== 'string') || (f.trilha.canal != null && typeof f.trilha.canal !== 'string')))
    E('"trilha" deve ser false ou { "arquivo": "..." ou "canal": "música de canal/trilhas", "inicio": segundos, "volume": 0..1 }.');
  if (f.trilha?.arquivo && !existe(f.trilha.arquivo)) E(`Trilha não encontrada: ${f.trilha.arquivo}`);
  if (f.transicao != null && (typeof f.transicao !== 'object' || Object.values(f.transicao).some(v => typeof v !== 'boolean')))
    E('"transicao" deve ser { "entrada": true|false, "saida": true|false }.');

  // legenda
  if (f.legenda != null && typeof f.legenda !== 'object') E('"legenda" deve ser um objeto, ex.: { "ativa": true }.');
  if (f.legenda?.ativa != null && typeof f.legenda.ativa !== 'boolean') E('"legenda.ativa" deve ser true ou false.');

  // assets
  const assets = f.assets ?? {};
  for (const [id, a] of Object.entries(assets)) {
    if (!a?.arquivo) { E(`Asset "${id}": falta "arquivo".`); continue; }
    if (!tipoDoArquivo(a.arquivo)) E(`Asset "${id}": tipo de arquivo não suportado (${a.arquivo}).`);
    else if (!existe(a.arquivo)) E(`Asset "${id}": arquivo não encontrado (${a.arquivo}).`);
    if (a.foco != null) validarFoco(a.foco, `Asset "${id}"`, E);
  }

  // saídas
  const saidas = f.saidas ?? [{ id: 'completo', formato: '16:9' }];
  if (!Array.isArray(saidas) || !saidas.length) E('"saidas" deve ser uma lista com pelo menos uma saída.');
  const idsSaida = new Set();
  for (const [n, s] of (Array.isArray(saidas) ? saidas : []).entries()) {
    const nome = `Saída ${s?.id ?? '#' + (n + 1)}`;
    if (!s?.id) E(`${nome}: falta "id".`);
    else if (idsSaida.has(s.id)) E(`${nome}: id repetido.`); else idsSaida.add(s.id);
    if (!FORMATOS.includes(s?.formato)) E(`${nome}: "formato" deve ser "16:9" ou "9:16".`);
    if ((s?.de == null) !== (s?.ate == null)) E(`${nome}: um corte precisa de "de" e "ate" juntos.`);
    if (s?.legenda != null && typeof s.legenda !== 'boolean') E(`${nome}: "legenda" deve ser true ou false.`);
    if (s?.id && !/^[a-z0-9][a-z0-9_-]*$/i.test(s.id)) E(`${nome}: use só letras, números, "-" e "_" no id (vira nome de pasta).`);
    if (s?.parte != null) {                                   // parte do TikTok: a cena inteira em 9:16, com "Parte N/T" e a chamada da próxima
      const p = s.parte;
      if (!Number.isInteger(p?.n) || !Number.isInteger(p?.total) || p.n < 1 || p.n > p.total) E(`${nome}: "parte" precisa de "n" e "total" (inteiros, n de 1 a total).`);
      if (p?.historia != null && typeof p.historia !== 'string') E(`${nome}: "parte.historia" deve ser um texto.`);
      if (s.formato !== '9:16') E(`${nome}: uma parte é sempre "9:16".`);
      if (s.de != null) E(`${nome}: uma parte é a cena inteira (sem "de"/"ate").`);
    }
  }

  // eventos
  const eventos = f.eventos ?? [];
  if (!Array.isArray(eventos)) E('"eventos" deve ser uma lista.');
  const ids = new Set();
  for (const [n, ev] of (Array.isArray(eventos) ? eventos : []).entries()) {
    const nome = `Evento ${ev?.id ?? '#' + (n + 1)}`;
    if (!ev?.id) E(`${nome}: falta "id".`);
    else if (ids.has(ev.id)) E(`${nome}: id repetido.`); else ids.add(ev.id);
    if (ev?.id && !/^[a-z][a-z0-9_-]*$/i.test(ev.id)) E(`${nome}: o id deve começar com letra e ter só letras, números, "-" e "_".`);
    if (/^L\d/.test(ev?.id ?? '')) E(`${nome}: ids "L0", "L1"... são reservados para a legenda.`);
    const T = TIPOS[ev?.tipo];
    if (!T) { E(`${nome}: tipo desconhecido "${ev?.tipo}" (use ${Object.keys(TIPOS).join(', ')}).`); continue; }
    for (const k of Object.keys(ev)) if (!COMUNS.includes(k) && !T.campos.includes(k)) A(`${nome}: campo desconhecido "${k}" (ignorado).`);
    for (const k of T.obrig) if (ev[k] == null || ev[k] === '') E(`${nome}: falta "${k}".`);
    const temTrecho = ev.de != null && ev.ate != null, temPonto = ev.em != null, temT = typeof ev.t === 'number';
    if (!temTrecho && !temPonto && !temT) E(`${nome}: falta a âncora ("de" + "ate"${T.pontualOk ? ', ou "em"' : ''}).`);
    if (temPonto && !T.pontualOk) E(`${nome}: "${ev.tipo}" precisa de trecho ("de" + "ate"), não "em".`);
    if ((ev.de == null) !== (ev.ate == null)) E(`${nome}: "de" e "ate" vão juntos.`);
    if (temT) A(`${nome}: âncora em segundos ("t"); prefira frases da fala.`);
    if (ev.ocorrencia != null && !(Number.isInteger(ev.ocorrencia) && ev.ocorrencia >= 1)) E(`${nome}: "ocorrencia" deve ser 1, 2, 3...`);
    for (const k of ['antes', 'depois', 'duracao']) if (ev[k] != null && !(typeof ev[k] === 'number' && ev[k] >= 0)) E(`${nome}: "${k}" deve ser um número de segundos ≥ 0.`);
    if (ev.tipo === 'broll') {
      const a = assets[ev.asset];
      if (ev.asset && !a) E(`${nome}: asset "${ev.asset}" não está em "assets".`);
      else if (a && !['imagem', 'video'].includes(tipoDoArquivo(a.arquivo))) E(`${nome}: o b-roll precisa de imagem ou vídeo.`);
      chk(ev.movimento, VOCAB.movimentoBroll, nome, 'movimento', E);
      chk(ev.entrada, VOCAB.transicao, nome, 'entrada', E);
      chk(ev.saida, VOCAB.transicao, nome, 'saida', E);
      if (ev.foco != null) validarFoco(ev.foco, nome, E);
      if (ev.titulo != null && ev.titulo !== false && typeof ev.titulo !== 'string') E(`${nome}: "titulo" deve ser um texto (a legenda da imagem) ou false.`);
    }
    if (ev.tipo === 'camera') chk(ev.movimento, VOCAB.camera, nome, 'movimento', E);
    if (ev.tipo === 'destaque') chk(ev.posicao, VOCAB.posicao, nome, 'posicao', E);
    if (ev.tipo === 'referencia' && ev.leitura != null) {
      // Selo + leitura: "em" = a Bíblia aparece no centro e vai para o canto; "leitura" = o painel sobe com o texto lido em karaokê.
      const l = ev.leitura;
      if (typeof l !== 'object' || Array.isArray(l) || typeof l.de !== 'string' || typeof l.ate !== 'string' || !l.de.trim() || !l.ate.trim())
        E(`${nome}: "leitura" deve ser { "de": "...", "ate": "..." } (frases da fala).`);
      else for (const k of Object.keys(l)) if (!['de', 'ate', 'ocorrencia'].includes(k)) A(`${nome}: campo desconhecido "leitura.${k}" (ignorado).`);
      if (l?.ocorrencia != null && !(Number.isInteger(l.ocorrencia) && l.ocorrencia >= 1)) E(`${nome}: "leitura.ocorrencia" deve ser 1, 2, 3...`);
      if (ev.em == null) E(`${nome}: com "leitura", a âncora do selo é "em" (a frase em que a Bíblia aparece), não "de"/"ate".`);
      if (ev.duracao != null) A(`${nome}: "duracao" é ignorada com "leitura" (o selo fica até o fim da leitura).`);
    }
    if (ev.tipo === 'encerramento' && (ev.de != null || ev.ate != null)) E(`${nome}: "encerramento" usa só "em" (vai até o fim do vídeo).`);
    if (ev.tipo === 'referencia' && ev.painel != null && typeof ev.painel !== 'boolean') E(`${nome}: "painel" deve ser true ou false.`);
    if (ev.tipo === 'referencia' && ev.painel === false && (ev.de == null || ev.leitura != null))
      E(`${nome}: "painel": false (só o selo) precisa de "de" + "ate" (enquanto a passagem é comentada) e não usa "leitura".`);
    if (ev.tipo === 'palavras' || ev.tipo === 'contador') {
      // itens: ["Sem", "Cam"] ou [{ "texto": "Ano 1", "em": "No primeiro ano" }] — cada um entra quando a frase "em" (ou o próprio texto) é falada dentro do trecho
      if (!Array.isArray(ev.itens) || !ev.itens.length) E(`${nome}: "itens" deve ser uma lista não vazia.`);
      else ev.itens.forEach((it, k) => {
        const ok = typeof it === 'string' ? it.trim() : (it && typeof it.texto === 'string' && it.texto.trim() && (it.em == null || typeof it.em === 'string'));
        if (!ok) E(`${nome}: item ${k + 1} deve ser um texto ou { "texto": "...", "em": "frase falada" }.`);
      });
    }
    if (ev.tipo === 'inscricao') for (const k of ['curtir', 'sino']) if (ev[k] != null && typeof ev[k] !== 'boolean') E(`${nome}: "${k}" deve ser true ou false.`);
    if (ev.tipo === 'frase') {
      // linhas: ["Julgamento", { "texto": "e exclusão social", "em": "ouviam os cochichos" }] — cada linha entra quando é falada; ou só "texto"
      if (ev.linhas == null && !(typeof ev.texto === 'string' && ev.texto.trim())) E(`${nome}: "frase" precisa de "texto" ou "linhas".`);
      if (ev.linhas != null) {
        if (!Array.isArray(ev.linhas) || !ev.linhas.length || ev.linhas.length > 4) E(`${nome}: "linhas" deve ser uma lista de 1 a 4 linhas.`);
        else ev.linhas.forEach((it, k) => {
          const ok = typeof it === 'string' ? it.trim() : (it && typeof it.texto === 'string' && it.texto.trim() && (it.em == null || typeof it.em === 'string'));
          if (!ok) E(`${nome}: linha ${k + 1} deve ser um texto ou { "texto": "...", "em": "frase falada" }.`);
        });
      }
      if (ev.realce != null && !(Array.isArray(ev.realce) && ev.realce.every(x => typeof x === 'string' && x.trim()))) E(`${nome}: "realce" deve ser uma lista de trechos (ex.: ["exclusão social"]).`);
      if (ev.rotulo != null && typeof ev.rotulo !== 'string') E(`${nome}: "rotulo" deve ser texto.`);
      if (ev.estilo != null && !['painel', 'assinatura'].includes(ev.estilo)) E(`${nome}: "estilo" deve ser "painel" ou "assinatura".`);
    }
    if (ev.tipo === 'numero' && !['number', 'string'].includes(typeof ev.valor)) E(`${nome}: "valor" deve ser número (anima a contagem) ou texto.`);
    if (ev.som != null && ev.som !== false && typeof ev.som !== 'string') E(`${nome}: "som" deve ser o nome de uma pasta de canal/sons ou false.`);
    if (ev.tipo === 'referencia' && ev.ref && !/^[1-3]?\s?[A-Za-zÀ-ú]{1,12}\.?\s+\d+(:\d+([-–,]\d+)*)?$/.test(String(ev.ref).trim()))
      A(`${nome}: referência "${ev.ref}" fora do padrão esperado (ex.: "Gn 24:12-14").`);
  }
  return { erros, avisos };
}

function chk(valor, lista, nome, campo, E) {
  if (valor != null && !lista.includes(valor)) E(`${nome}: ${campo} "${valor}" inválido (use ${lista.join(', ')}).`);
}
function validarFoco(foco, nome, E) {
  if (!Array.isArray(foco) || foco.length !== 2 || foco.some(x => typeof x !== 'number' || x < 0 || x > 1)) E(`${nome}: "foco" deve ser [x, y] com valores de 0 a 1.`);
}
