import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { ocorrencias } from './ancoras.js';
import { palavrasDaTranscricao } from './transcricao.js';

// Publicação no YouTube (YouTube Data API v3, OAuth do próprio canal).
//  - configuração no .env: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN (criado pelo "youtube-login") e preferências;
//  - textos: roteiro.md (Título Sugerido + seção "### Publicação");
//  - envio "resumable" em pedaços de 8 MB: se a internet cair, continua de onde parou (até de outra vez que rodar);
//  - registro em <video>/publicado.json (ids): o que já subiu não sobe de novo;
//  - os shorts de cada vídeo ganham uma playlist só deles ("Shorts | <título>"); todo vídeo vai marcado como conteúdo alterado/sintético (IA).

// "youtube" = enviar, miniatura e playlists (o youtube.upload sozinho não mexe em playlist).
export const ESCOPOS = ['https://www.googleapis.com/auth/youtube'];
const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3';
const API = 'https://www.googleapis.com/youtube/v3';
export const PEDACO = 32 * 256 * 1024;          // 8 MB (o YouTube exige múltiplos de 256 KB)

// ---------------- Configuração (.env) ----------------
const valorDoEnv = (texto, nome, env) => {
  if (env[nome]?.trim()) return env[nome].trim();
  for (const l of String(texto ?? '').split(/\r?\n/)) {
    const m = new RegExp(`^\\s*${nome}\\s*=\\s*(.*?)\\s*$`).exec(l);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return '';
};

export function lerConfigYoutube(textoEnv, env = process.env) {
  const v = (n, padrao = '') => valorDoEnv(textoEnv, n, env) || padrao;
  const privacidade = ({ privado: 'private', 'nao-listado': 'unlisted', publico: 'public' })[v('YT_PRIVACIDADE').toLowerCase()] ?? (v('YT_PRIVACIDADE').toLowerCase() || 'private');
  return {
    clientId: v('YT_CLIENT_ID'), clientSecret: v('YT_CLIENT_SECRET'), refreshToken: v('YT_REFRESH_TOKEN'),
    privacidade,
    horaVideo: v('YT_HORA_VIDEO', '18:00'),
    horasShorts: v('YT_HORAS_SHORTS', '08:00,10:00,12:00,14:00,16:00,20:00,21:00').split(/[,;\s]+/).filter(Boolean),
    categoria: v('YT_CATEGORIA', '22'),
    idioma: v('YT_IDIOMA', 'pt-BR'),
    rodape: v('YT_RODAPE').replace(/\\n/g, '\n'),
    // "Conteúdo alterado ou sintético" (avatar e imagens feitos por IA): marcado por padrão; YT_GERADO_POR_IA=nao desliga.
    ia: !/^(n[ãa]o|false|0)$/i.test(v('YT_GERADO_POR_IA', 'sim')),
    // Playlist dos shorts de CADA vídeo: nome pelo modelo ({titulo} = título do vídeo); sem {titulo}, uma playlist só para todos.
    // YT_PLAYLIST_SHORTS=nenhuma desliga. YT_PLAYLIST_PRIVACIDADE: publico (padrão), nao-listado ou privado.
    playlistShorts: /^(nenhuma|n[ãa]o)$/i.test(v('YT_PLAYLIST_SHORTS')) ? null : v('YT_PLAYLIST_SHORTS', 'Shorts | {titulo}'),
    playlistPrivacidade: ({ privado: 'private', 'nao-listado': 'unlisted', publico: 'public' })[v('YT_PLAYLIST_PRIVACIDADE', 'publico').toLowerCase()] ?? 'public',
  };
}

// Troca (ou acrescenta) linhas NOME=valor no texto do .env, sem mexer no resto.
export function gravarNoEnv(texto, pares) {
  let linhas = String(texto ?? '').replace(/\r\n/g, '\n').split('\n');
  if (linhas.length && linhas[linhas.length - 1] === '') linhas.pop();
  for (const [nome, valor] of Object.entries(pares)) {
    const i = linhas.findIndex(l => new RegExp(`^\\s*${nome}\\s*=`).test(l));
    if (i >= 0) linhas[i] = `${nome}=${valor}`; else linhas.push(`${nome}=${valor}`);
  }
  return linhas.join('\r\n') + '\r\n';
}

// Arquivo client_secret_*.json baixado do Google Cloud -> { clientId, clientSecret }.
export function lerClientSecret(json) {
  const j = typeof json === 'string' ? JSON.parse(json) : json;
  const c = j.installed ?? j.web ?? j;
  if (!c.client_id || !c.client_secret) throw new Error('Esse arquivo não parece o JSON da credencial do Google (falta client_id/client_secret).');
  return { clientId: c.client_id, clientSecret: c.client_secret };
}

// ---------------- Textos do roteiro ----------------
// Seção opcional do roteiro.md (depois das "Sugestões de edição"):
//   ### Publicação
//   **Título:** (opcional; sem ele vale o Título Sugerido)
//   **Descrição:**
//   parágrafos...
//   **Tags:** fé, Abraão, Gênesis 15
//   **Títulos dos shorts:**
//   - nome-curto: Título do short
export function lerPublicacao(texto) {
  const t = String(texto ?? '').replace(/\r\n/g, '\n');
  const p = { titulo: null, descricao: null, tags: [], shorts: {}, hashtags: [], cards: [] };
  const ini = t.search(/^#{2,4}\s*Publica[çc][ãa]o\b/im);
  if (ini < 0) return p;
  const resto = t.slice(ini).replace(/^.*\n?/, '');
  const fim = resto.search(/^(#{1,4}\s|---\s*$)/m);
  const bloco = fim >= 0 ? resto.slice(0, fim) : resto;
  // campos **Nome:** valor (o valor pode continuar nas linhas de baixo até o próximo campo)
  const campos = {};
  const marcas = [...bloco.matchAll(/^\*\*([^*:]+):\*\*[ \t]*/gm)];
  marcas.forEach((m, k) => {
    const nome = m[1].trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    campos[nome] = bloco.slice(m.index + m[0].length, k + 1 < marcas.length ? marcas[k + 1].index : bloco.length).trim();
  });
  if (campos['titulo']) p.titulo = campos['titulo'].split('\n')[0].trim();
  if (campos['descricao']) p.descricao = campos['descricao'];
  if (campos['tags']) p.tags = campos['tags'].split(/[,\n]/).map(x => x.replace(/^[-*#\s]+/, '').trim()).filter(Boolean);
  // **Hashtags:** (opcional, para o TikTok): #fe #biblia ... (com ou sem #, separadas por espaço ou vírgula)
  if (campos['hashtags']) p.hashtags = campos['hashtags'].split(/[\s,]+/).map(x => x.replace(/^#+/, '').trim()).filter(Boolean).map(x => `#${x}`);
  const sh = campos['titulos dos shorts'] ?? campos['shorts'] ?? '';
  for (const m of sh.matchAll(/^\s*[-*]\s*(?:short-)?([\w-]+)\s*:\s*(.+)$/gm)) p.shorts[m[1].toLowerCase()] = m[2].replace(/^["“]|["”]$/g, '').trim();
  // **Cards:** - `trecho da fala onde o vídeo é citado` → Título do vídeo já publicado
  for (const m of (campos['cards'] ?? '').matchAll(/^\s*[-*]\s*`([^`]+)`\s*(?:→|->|=>)\s*(.+)$/gm))
    p.cards.push({ trecho: m[1].trim(), titulo: m[2].replace(/^["“]|["”]$/g, '').trim() });
  return p;
}

// Cards do YouTube (a API não deixa pôr cards: o usuário põe no Studio, Editor → Cards). Para cada card do roteiro,
// acha o trecho na transcrição das cenas e soma a duração das cenas anteriores = o minuto no vídeo completo.
// cenas = [{ dir, duracao }] na ordem. Devolve { linhas: [{ tempo, segundos, titulo, trecho }], avisos }.
export function tempoDosCards(cards, cenas) {
  const linhas = [], avisos = [];
  const falas = cenas.map(c => { try { return palavrasDaTranscricao(JSON.parse(fs.readFileSync(path.join(c.dir, 'transcricao.json'), 'utf8'))); } catch { return []; } });
  for (const card of cards ?? []) {
    let achou = null, ini = 0;
    for (let k = 0; k < cenas.length && !achou; k++) {
      const o = ocorrencias(falas[k], card.trecho)[0];
      if (o) achou = ini + falas[k][o.i].start;
      ini += cenas[k].duracao ?? 0;
    }
    if (achou == null) { avisos.push(`Card "${card.titulo}": não achei "${card.trecho}" na fala das cenas.`); continue; }
    linhas.push({ tempo: mmss(achou), segundos: achou, titulo: card.titulo, trecho: card.trecho });
  }
  return { linhas: linhas.sort((a, b) => a.segundos - b.segundos), avisos };
}
export const textoDosCards = (linhas) => ['Cards do YouTube (Studio → Conteúdo → o vídeo → Editor → Cards → Vídeo):', '',
  ...linhas.map(l => `${l.tempo}  ${l.titulo}\n       (quando o avatar diz: "${l.trecho}")`)].join('\n') + '\n';

// Limites do YouTube: título até 100 caracteres, descrição até 5000 bytes, sem "<" ">"; tags somando até 500.
export const limparTitulo = (s) => { const t = String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().replace(/^["“*]+|["”*]+$/g, '').trim(); return t.length > 100 ? t.slice(0, 99).trimEnd() + '…' : t; };
export function limparDescricao(s) {
  let t = String(s ?? '').replace(/[<>]/g, '').trim();
  while (Buffer.byteLength(t) > 5000) t = t.slice(0, -10);
  return t;
}
export function limparTags(tags) {
  const out = []; let total = 0;
  for (const tag of tags ?? []) {
    const t = String(tag).replace(/[<>,]/g, '').trim();
    if (!t || out.includes(t)) continue;
    const custo = t.length + (/\s/.test(t) ? 2 : 0) + (out.length ? 1 : 0);
    if (total + custo > 500) break;
    out.push(t); total += custo;
  }
  return out;
}

// Capítulos na descrição (o YouTube pede o 1º em 0:00, ao menos 3, cada um com 10 s ou mais).
const mmss = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
export function capitulos(cenas) {
  if (!cenas?.length || cenas.length < 3 || cenas.some(c => !(c.duracao >= 10) || !c.titulo)) return '';
  let t = 0;
  return cenas.map(c => { const l = `${mmss(t)} ${c.titulo}`; t += c.duracao; return l; }).join('\n');
}

const humano = (nome) => { const s = String(nome).replace(/[-_]+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

// Monta o que vai para cada vídeo. arquivos = { completo: caminho|null, shorts: [{ nome, arquivo }] }.
// Linha do short que leva ao vídeo longo: com o link quando o vídeo completo já foi enviado (senão, só o título).
export const linhaDoCompleto = (tituloVideo, link) => link ? `Vídeo completo: ${tituloVideo}
${link}` : `Vídeo completo no canal: ${tituloVideo}`;
export function comLinkDoCompleto(descricao, link) {
  return limparDescricao(String(descricao).replace(/^Vídeo completo no canal: (.*)$/m, (_, t) => linhaDoCompleto(t, link)));
}

export function montarEnvios({ video, arquivos, roteiro = {}, publicacao = {}, config, thumbnail = null, duracoesCenas = null, linkVideo = null }) {
  const tituloVideo = limparTitulo(publicacao.titulo || roteiro.titulo || humano(video));
  const base = publicacao.descricao || tituloVideo;
  const rodape = config.rodape ? `\n\n${config.rodape}` : '';
  const tags = limparTags(publicacao.tags);
  const envios = [], avisos = [];
  if (!publicacao.descricao) avisos.push('O roteiro.md não tem "### Publicação" com **Descrição:** — usei só o título como descrição.');
  if (arquivos.completo) {
    const cap = duracoesCenas ? capitulos(duracoesCenas) : '';
    envios.push({ chave: path.basename(arquivos.completo), tipo: 'video', arquivo: arquivos.completo, thumbnail,
      titulo: tituloVideo, descricao: limparDescricao(`${base}${cap ? `\n\n${cap}` : ''}${rodape}`), tags });
  }
  const primeiro = String(base).split(/\n\s*\n/)[0];
  for (const s of arquivos.shorts ?? []) {
    let titulo = publicacao.shorts?.[s.nome];
    if (!titulo) { titulo = `${humano(s.nome)} | ${tituloVideo}`; avisos.push(`Short "${s.nome}" sem título na seção Publicação: usei "${limparTitulo(titulo)}".`); }
    envios.push({ chave: path.basename(s.arquivo), tipo: 'short', arquivo: s.arquivo, thumbnail: null,
      titulo: limparTitulo(titulo), descricao: limparDescricao(`${primeiro}\n\n${linhaDoCompleto(tituloVideo, linkVideo)}\n#Shorts${rodape}`), tags });
  }
  return { envios, avisos, tituloVideo };
}

// ---------------- Agendamento ----------------
const hora = (s) => { const m = /^(\d{1,2})(?::|h)?(\d{2})?$/.exec(String(s).trim()); if (!m || +m[1] > 23 || +(m[2] ?? 0) > 59) throw new Error(`Horário inválido: "${s}" (use 18:00).`); return [+m[1], +(m[2] ?? 0)]; };
export const quando = (dia, hhmm) => { const [h, m] = hora(hhmm); return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, m, 0, 0); };
export function lerDia(s, agora = new Date()) {
  if (!s || /^hoje$/i.test(s)) return new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  if (/^amanh[ãa]$/i.test(s)) return new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) ?? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) throw new Error(`Dia inválido: "${s}" (use AAAA-MM-DD, DD/MM/AAAA, hoje ou amanha).`);
  return s.includes('/') ? new Date(+m[3], +m[2] - 1, +m[1]) : new Date(+m[1], +m[2] - 1, +m[3]);
}

// Vídeo no "dia" às horaVideo; shorts nos horários de horasShorts DEPOIS do vídeo (o short diz "vídeo completo no canal"),
// no mesmo dia e seguintes, pulando horários que já passaram (15 min de folga) ou que outro envio deste vídeo já ocupa.
// depoisDe = hora do vídeo já agendado antes (quando só faltam shorts). Devolve envios com "publicarEm" (Date).
// Com 7 horários por dia e até 7 shorts, os shorts de um vídeo terminam antes dos do vídeo do dia seguinte.
export function agendar(envios, { dia, horaVideo, horasShorts, agora = new Date(), ocupados = [], depoisDe = null }) {
  const folga = agora.getTime() + 15 * 60 * 1000;
  const temVideo = envios.some(e => e.tipo === 'video');
  const minimo = Math.max(folga, temVideo ? quando(dia, horaVideo).getTime() : 0, depoisDe ? new Date(depoisDe).getTime() : 0);
  const usados = new Set(ocupados.map(d => new Date(d).getTime()));
  const slots = [...horasShorts].map(hora).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (!slots.length) throw new Error('YT_HORAS_SHORTS está vazio.');
  let d = 0, k = 0;
  const proximo = () => {
    for (let n = 0; n < 1000; n++) {
      const [h, m] = slots[k];
      const t = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + d, h, m, 0, 0);
      if (++k >= slots.length) { k = 0; d++; }
      if (t.getTime() > minimo && !usados.has(t.getTime())) { usados.add(t.getTime()); return t; }
    }
    throw new Error('Não achei horário livre para os shorts.');
  };
  return envios.map(e => {
    if (e.tipo === 'video') {
      const t = quando(dia, horaVideo);
      if (t.getTime() <= folga) throw new Error(`O horário do vídeo (${t.toLocaleString('pt-BR')}) já passou ou está a menos de 15 min. Escolha outro dia (--dia AAAA-MM-DD).`);
      usados.add(t.getTime());
      return { ...e, publicarEm: t };
    }
    return { ...e, publicarEm: proximo() };
  });
}

// ---------------- Registro (publicado.json) ----------------
export function lerRegistro(arq) { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return { enviados: {}, pendentes: {} }; } }
export function gravarRegistro(arq, reg) {
  reg.enviados ??= {}; reg.pendentes ??= {};
  const tmp = `${arq}.tmp`; fs.writeFileSync(tmp, JSON.stringify(reg, null, 2)); fs.renameSync(tmp, arq);
}

// ---------------- OAuth ----------------
async function lerJson(r) { const t = await r.text(); try { return JSON.parse(t); } catch { return { _texto: t }; } }
const motivo = (j) => j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? (typeof j?.error === 'string' ? j.error : null);
const mensagem = (j) => j?.error?.message ?? j?.error_description ?? j?._texto?.slice(0, 300) ?? JSON.stringify(j).slice(0, 300);

export function erroDoYoutube(status, j, oque) {
  const r = motivo(j);
  if (r === 'quotaExceeded' || r === 'rateLimitExceeded' || r === 'RESOURCE_EXHAUSTED')
    return new Error(`${oque}: o limite diário da API do YouTube acabou. Ele volta à meia-noite do horário do Pacífico (5h ou 4h em Brasília). Rode de novo depois: o que já subiu não sobe de novo.`);
  if (r === 'uploadLimitExceeded') return new Error(`${oque}: o YouTube diz que o canal chegou ao limite de envios do dia. Tente amanhã.`);
  if (r === 'youtubeSignupRequired') return new Error(`${oque}: a conta autorizada não tem canal no YouTube. Rode "youtube-login" de novo e escolha a conta do canal.`);
  if (r === 'insufficientPermissions' || r === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || /insufficient authentication scopes/i.test(mensagem(j)))
    return new Error(`${oque}: a permissão guardada é antiga e não deixa mexer em playlists. Rode a opção 19 (youtube-login) de novo e escolha o canal Diálogo Diário.`);
  if (r === 'invalid_grant') return new Error(`${oque}: a permissão do YouTube venceu ou foi retirada. Rode a opção 19 (youtube-login) de novo e escolha o canal Diálogo Diário. Com o app "Em teste" no Google Cloud, isso é normal a cada 7 dias.`);
  return new Error(`${oque} falhou (HTTP ${status}${r ? `, ${r}` : ''}): ${mensagem(j)}`);
}

export function urlDeAutorizacao({ clientId, redirect, estado, desafio }) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: ESCOPOS.join(' '),
    access_type: 'offline', prompt: 'consent', state: estado, code_challenge: desafio, code_challenge_method: 'S256' });
  return `${AUTH}?${q}`;
}

export function novoPkce() {
  const verificador = crypto.randomBytes(48).toString('base64url');
  return { verificador, desafio: crypto.createHash('sha256').update(verificador).digest('base64url'), estado: crypto.randomBytes(16).toString('hex') };
}

// Sobe um servidor em 127.0.0.1 (porta livre) que recebe o "code" que o Google devolve ao navegador.
// (porta 0 = qualquer livre; o TikTok pede porta fixa e o caminho /callback/ cadastrados no app.)
export function receberCodigo(estado, { tempo = 5 * 60 * 1000, porta = 0, caminho = '/', servico = 'Google', pronto: msgPronto = 'Pronto! O programa já pode enviar vídeos ao canal. Pode fechar esta aba.' } = {}) {
  return new Promise((pronto, falhaInicio) => {
    let ok, falha; const codigo = new Promise((a, b) => { ok = a; falha = b; });
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== caminho) { res.writeHead(404); return res.end(); }
      const erro = u.searchParams.get('error'), code = u.searchParams.get('code');
      const fim = (txt) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(`<html><body style="font-family:sans-serif;padding:40px"><h2>${txt}</h2></body></html>`); };
      if (u.searchParams.get('state') !== estado) { fim('Pedido não reconhecido. Volte ao programa.'); return; }
      if (erro || !code) { fim('Permissão não concedida. Pode fechar esta aba.'); falha(new Error(`O ${servico} não autorizou (${erro ?? 'sem código'}).`)); }
      else { fim(msgPronto); ok(code); }
      clearTimeout(relogio); setTimeout(() => srv.close(), 100);
    });
    const relogio = setTimeout(() => { srv.close(); falha(new Error('Tempo esgotado esperando a autorização no navegador (5 min).')); }, tempo);
    srv.on('error', falhaInicio);
    srv.listen(porta, '127.0.0.1', () => pronto({ redirect: `http://127.0.0.1:${srv.address().port}${caminho === '/' ? '' : caminho}`, codigo, fechar: () => { clearTimeout(relogio); srv.close(); } }));
  });
}

export async function trocarCodigo({ clientId, clientSecret, codigo, redirect, verificador, fetch: f = globalThis.fetch }) {
  const r = await f(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: codigo, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verificador }).toString() });
  const j = await lerJson(r);
  if (!r.ok) throw erroDoYoutube(r.status, j, 'Troca do código de autorização');
  if (!j.refresh_token) throw new Error('O Google não devolveu o refresh token. Rode de novo (ele pede "consentimento" outra vez).');
  return { refreshToken: j.refresh_token, accessToken: j.access_token };
}

// Devolve uma função que entrega um access token válido (renova sozinho quando falta menos de 5 min).
export function sessao({ clientId, clientSecret, refreshToken }, { fetch: f = globalThis.fetch, agora = () => Date.now() } = {}) {
  if (!clientId || !clientSecret) throw new Error('Falta YT_CLIENT_ID / YT_CLIENT_SECRET no .env. Veja o documentos/LEIA-ME.md (seção YouTube) e rode a opção 19.');
  if (!refreshToken) throw new Error('Falta YT_REFRESH_TOKEN no .env: rode uma vez a opção 19 (youtube-login) para autorizar o canal.');
  let atual = null, vence = 0;
  const token = async (forcar = false) => {
    if (!forcar && atual && agora() < vence - 5 * 60 * 1000) return atual;
    const r = await f(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }).toString() });
    const j = await lerJson(r);
    if (!r.ok) throw erroDoYoutube(r.status, j, 'Login no YouTube');
    atual = j.access_token; vence = agora() + (j.expires_in ?? 3600) * 1000;
    return atual;
  };
  return token;
}

export async function canalAutorizado(token, { fetch: f = globalThis.fetch } = {}) {
  const r = await f(`${API}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${await token()}` } });
  const j = await lerJson(r);
  if (!r.ok) throw erroDoYoutube(r.status, j, 'Leitura do canal');
  const c = j.items?.[0];
  return c ? { id: c.id, titulo: c.snippet?.title } : null;
}

// ---------------- Envio ----------------
export function corpoDoVideo(e, config) {
  const status = { privacyStatus: e.publicarEm ? 'private' : (e.privacidade ?? config.privacidade), selfDeclaredMadeForKids: false, embeddable: true,
    containsSyntheticMedia: config.ia !== false };
  if (e.publicarEm) status.publishAt = new Date(e.publicarEm).toISOString();
  return {
    snippet: { title: e.titulo, description: e.descricao, tags: e.tags, categoryId: String(config.categoria),
      defaultLanguage: config.idioma, defaultAudioLanguage: config.idioma },
    status,
  };
}

const esperarPadrao = (ms) => new Promise(ok => setTimeout(ok, ms));

// Envia um arquivo pelo protocolo "resumable". "sessaoSalva" = URL de um envio interrompido (de outra vez);
// "aoIniciar(url)" é chamado assim que a sessão existe (para gravar no registro). Devolve o recurso do vídeo ({ id, ... }).
export async function enviarVideo(arquivo, corpo, { token, fetch: f = globalThis.fetch, sessaoSalva = null, aoIniciar = () => {}, progresso = () => {},
  esperar = esperarPadrao, tentativas = 6, pedaco = PEDACO } = {}) {
  const total = fs.statSync(arquivo).size;
  if (!total) throw new Error(`Arquivo vazio: ${arquivo}`);
  const auth = async () => ({ Authorization: `Bearer ${await token()}` });

  const iniciar = async () => {
    const r = await f(`${UPLOAD}/videos?uploadType=resumable&part=snippet,status`, { method: 'POST',
      headers: { ...(await auth()), 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(total), 'X-Upload-Content-Type': 'video/mp4' },
      body: JSON.stringify(corpo) });
    if (!r.ok) throw erroDoYoutube(r.status, await lerJson(r), `Envio de ${path.basename(arquivo)}`);
    const url = r.headers.get('location');
    if (!url) throw new Error('O YouTube não devolveu o endereço do envio (cabeçalho Location).');
    aoIniciar(url);
    return url;
  };
  const fimDoRange = (r) => { const m = /bytes=\d+-(\d+)/.exec(r.headers.get('range') ?? ''); return m ? Number(m[1]) + 1 : 0; };
  // pergunta ao YouTube quanto já chegou: { feito: n } ou { video } (terminou) ou null (sessão perdida)
  const consultar = async (url) => {
    const r = await f(url, { method: 'PUT', redirect: 'manual', headers: { ...(await auth()), 'Content-Range': `bytes */${total}`, 'Content-Length': '0' } });
    if (r.status === 308) return { feito: fimDoRange(r) };
    if (r.status === 200 || r.status === 201) return { video: await lerJson(r) };
    if (r.status === 404 || r.status === 410) return null;
    throw erroDoYoutube(r.status, await lerJson(r), `Consulta do envio de ${path.basename(arquivo)}`);
  };

  let url = null, feito = 0;
  if (sessaoSalva) {
    try { const c = await consultar(sessaoSalva); if (c?.video) return c.video; if (c) { url = sessaoSalva; feito = c.feito; } } catch { /* começa de novo */ }
  }
  if (!url) url = await iniciar();

  const fd = fs.openSync(arquivo, 'r');
  try {
    let falhas = 0;
    while (true) {
      const fim = Math.min(feito + pedaco, total);
      const buf = Buffer.alloc(fim - feito);
      fs.readSync(fd, buf, 0, buf.length, feito);
      let r;
      try {
        r = await f(url, { method: 'PUT', redirect: 'manual', headers: { ...(await auth()), 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${feito}-${fim - 1}/${total}` }, body: buf });
      } catch (e) { r = { status: 0, erro: e }; }
      if (r.status === 200 || r.status === 201) { progresso(total, total); return await lerJson(r); }
      if (r.status === 308) { feito = fimDoRange(r); falhas = 0; progresso(feito, total); continue; }
      const temporario = r.status === 0 || r.status === 401 || r.status >= 500 || r.status === 429;
      if (!temporario) throw erroDoYoutube(r.status, await lerJson(r), `Envio de ${path.basename(arquivo)}`);
      if (++falhas > tentativas) throw new Error(`Envio de ${path.basename(arquivo)} interrompido (${r.erro?.message ?? `HTTP ${r.status}`}). Rode de novo: ele continua de onde parou.`);
      if (r.status === 401) await token(true);
      await esperar(Math.min(60000, 1000 * 2 ** falhas));
      const c = await consultar(url);
      if (c?.video) return c.video;
      if (!c) { url = await iniciar(); feito = 0; } else feito = c.feito;
    }
  } finally { fs.closeSync(fd); }
}

export async function enviarThumbnail(videoId, arquivo, { token, fetch: f = globalThis.fetch }) {
  const dados = fs.readFileSync(arquivo);
  if (dados.length > 2 * 1024 * 1024) throw new Error(`A miniatura ${path.basename(arquivo)} tem mais de 2 MB (limite do YouTube).`);
  const tipo = /\.png$/i.test(arquivo) ? 'image/png' : 'image/jpeg';
  const r = await f(`${UPLOAD}/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': tipo }, body: dados });
  const j = await lerJson(r);
  if (!r.ok) {
    const e = erroDoYoutube(r.status, j, 'Miniatura');
    if (r.status === 403 && !/limite/.test(e.message)) e.message += ' (miniatura personalizada exige o canal verificado por telefone: YouTube Studio → Configurações → Canal → Qualificação de recursos)';
    throw e;
  }
  return j;
}

// ---------------- Playlist ----------------
// Acha a playlist do canal pelo nome (ignora maiúsculas e espaços extras) ou cria (pública). Devolve { id, criada }.
export async function acharOuCriarPlaylist(nome, { token, fetch: f = globalThis.fetch, descricao = '', privacidade = 'public' }) {
  const igual = (a) => String(a ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === String(nome).trim().replace(/\s+/g, ' ').toLowerCase();
  let pagina = '';
  for (let n = 0; n < 20; n++) {
    const r = await f(`${API}/playlists?part=snippet&mine=true&maxResults=50${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`, { headers: { Authorization: `Bearer ${await token()}` } });
    const j = await lerJson(r);
    if (!r.ok) throw erroDoYoutube(r.status, j, 'Leitura das playlists');
    const p = (j.items ?? []).find(x => igual(x.snippet?.title));
    if (p) return { id: p.id, criada: false };
    if (!(pagina = j.nextPageToken)) break;
  }
  const r = await f(`${API}/playlists?part=snippet,status`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ snippet: { title: limparTitulo(nome).slice(0, 150), description: limparDescricao(descricao) }, status: { privacyStatus: privacidade } }) });
  const j = await lerJson(r);
  if (!r.ok) throw erroDoYoutube(r.status, j, 'Criação da playlist');
  return { id: j.id, criada: true };
}

export async function adicionarNaPlaylist(playlistId, videoId, { token, fetch: f = globalThis.fetch }) {
  const r = await f(`${API}/playlistItems?part=snippet`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }) });
  const j = await lerJson(r);
  if (!r.ok) throw erroDoYoutube(r.status, j, 'Inclusão na playlist');
  return j.id;
}

// Nome da playlist dos shorts de um vídeo (até 150 caracteres).
export const nomeDaPlaylist = (modelo, tituloVideo) => limparTitulo(String(modelo).replace(/\{titulo\}/gi, tituloVideo)).slice(0, 150);

// Põe na playlist dos shorts deste vídeo os shorts que ainda não estão lá (os de agora e os de envios antigos).
// A playlist é criada na 1ª vez (ou achada pelo nome) e fica guardada no publicado.json ("playlist").
async function shortsNaPlaylist(reg, arqReg, config, nome, { token, fetch: f, log, linkVideo, tituloVideo }) {
  if (!nome) return;
  const faltam = Object.entries(reg.enviados).filter(([, x]) => x.tipo === 'short' && !x.playlistItem);
  if (!faltam.length) return;
  let id = reg.playlist?.id;
  try {
    if (!id) {
      const descricao = `Os shorts do estudo "${tituloVideo}", do canal Diálogo Diário.${linkVideo ? `
Vídeo completo: ${linkVideo}` : ''}`;
      const p = await acharOuCriarPlaylist(nome, { token, fetch: f, descricao, privacidade: config.playlistPrivacidade ?? 'public' });
      id = p.id;
      reg.playlist = { id, titulo: nome, url: `https://youtube.com/playlist?list=${id}` }; gravarRegistro(arqReg, reg);
      log(p.criada ? `+ playlist criada: "${nome}" (${reg.playlist.url})` : `= playlist dos shorts: "${nome}"`);
    }
    for (const [chave, x] of faltam) {
      x.playlistItem = await adicionarNaPlaylist(id, x.id, { token, fetch: f }); x.playlist = id; delete x.avisoPlaylist;
      gravarRegistro(arqReg, reg);
      log(`  ${chave} → playlist`);
    }
  } catch (e) {
    for (const [, x] of faltam) if (!x.playlistItem) x.avisoPlaylist = e.message;
    gravarRegistro(arqReg, reg);
    log(`! shorts fora da playlist (rode o publicar de novo depois; o que já subiu não sobe de novo): ${e.message}`);
  }
}

// Arquivos finais de um vídeo: renders/<video>-completo.mp4 e cenaN/renders/short-*.mp4 (sem rascunhos).
export function arquivosParaPublicar(base) {
  const nome = path.basename(base);
  const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
  const completo = path.join(base, 'renders', `${nome}-completo.mp4`);
  const cenas = dirs(base).filter(d => d.isDirectory() && /^cena\d+$/i.test(d.name)).map(d => d.name).sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4)));
  const shorts = [];
  for (const c of ['', ...cenas]) {
    const r = path.join(base, c, 'renders');
    for (const f of dirs(r).filter(x => x.isFile() && /^short-.+\.mp4$/i.test(x.name) && !/-(rascunho|anterior)\.mp4$/i.test(x.name)).map(x => x.name).sort())
      if (!shorts.some(s => path.basename(s.arquivo) === f)) shorts.push({ nome: f.replace(/^short-/i, '').replace(/\.mp4$/i, '').toLowerCase(), arquivo: path.join(r, f) });
  }
  const thumb = ['thumbnail', 'miniatura', 'capa'].flatMap(n => ['.jpg', '.jpeg', '.png'].map(x => path.join(base, `${n}${x}`))).find(p => fs.existsSync(p))
    ?? ['thumbnail', 'miniatura', 'capa'].flatMap(n => ['.jpg', '.jpeg', '.png'].map(x => path.join(base, 'renders', `${n}${x}`))).find(p => fs.existsSync(p)) ?? null;
  return { completo: fs.existsSync(completo) ? completo : null, shorts, thumbnail: thumb, cenas };
}

// ---------------- O comando "publicar" ----------------
// base = pasta do vídeo. opções: sim (só mostra), agendar ({ dia: Date }), privacidade ('private'|'unlisted'|'public'),
// so ('video'|'shorts'), roteiro ({ titulo, cenas }), textoRoteiro (o roteiro.md), duracao(arq) -> segundos.
export async function publicarVideo(base, { config, sim = false, agendar: ag = null, privacidade = null, so = null, roteiro = {}, textoRoteiro = '',
  duracao = () => null, fetch: f = globalThis.fetch, agora = new Date(), log = console.log, esperar = esperarPadrao, pedaco = PEDACO, token: tk = null } = {}) {
  const video = path.basename(base);
  const arqs = arquivosParaPublicar(base);
  const escolhidos = { completo: so === 'shorts' ? null : arqs.completo, shorts: so === 'video' ? [] : arqs.shorts };
  if (!escolhidos.completo && !escolhidos.shorts.length) throw new Error(`Nada para publicar em ${base}: falta renders/${video}-completo.mp4 e cenaN/renders/short-*.mp4. Rode o finalizar (opção 16) antes.`);
  const avisos = [];
  if (!arqs.completo && so !== 'shorts') avisos.push(`Não achei renders/${video}-completo.mp4 (rode o finalizar): vão só os shorts.`);
  const titulosCenas = roteiro.cenas?.map(c => c.titulo) ?? [];
  const duracoesCenas = arqs.cenas.length && titulosCenas.length === arqs.cenas.length
    ? arqs.cenas.map((c, k) => ({ titulo: titulosCenas[k], duracao: duracao(path.join(base, c, 'renders', 'completo.mp4')) })) : null;
  const arqReg = path.join(base, 'publicado.json');
  const reg = lerRegistro(arqReg);
  // os shorts levam o link do vídeo longo: do publicado.json (enviado antes) ou, nesta mesma rodada, logo depois de ele subir
  let linkVideo = Object.values(reg.enviados).find(x => x.tipo === 'video')?.url ?? null;
  const m = montarEnvios({ video, arquivos: escolhidos, roteiro, publicacao: lerPublicacao(textoRoteiro), config, thumbnail: arqs.thumbnail, duracoesCenas, linkVideo });
  avisos.push(...m.avisos);
  if (!linkVideo && !escolhidos.completo && escolhidos.shorts.length) avisos.push('O vídeo completo ainda não foi enviado: os shorts vão sem o link dele.');
  const jaFoi = m.envios.filter(e => reg.enviados[e.chave]);
  let faltam = m.envios.filter(e => !reg.enviados[e.chave]);
  if (ag) faltam = agendar(faltam, { dia: ag.dia, horaVideo: config.horaVideo, horasShorts: config.horasShorts, agora,
    ocupados: Object.values(reg.enviados).map(x => x.publicarEm).filter(Boolean),
    depoisDe: Object.values(reg.enviados).find(x => x.tipo === 'video')?.publicarEm ?? null });
  else if (privacidade) faltam = faltam.map(e => ({ ...e, privacidade }));

  // cards: o minuto de cada vídeo citado, para pôr à mão no Studio (cards-youtube.txt)
  const cards = lerPublicacao(textoRoteiro).cards;
  if (cards.length && arqs.cenas.length) {
    const tc = tempoDosCards(cards, arqs.cenas.map(c => ({ dir: path.join(base, c), duracao: duracao(path.join(base, c, 'renders', 'completo.mp4')) })));
    avisos.push(...tc.avisos);
    if (tc.linhas.length) {
      fs.writeFileSync(path.join(base, 'cards-youtube.txt'), textoDosCards(tc.linhas), 'utf8');
      log(`Cards: ${tc.linhas.map(l => `${l.tempo} ${l.titulo}`).join(' · ')} (ponha no Studio depois de enviar; lista em cards-youtube.txt).`);
    }
  }
  for (const a of avisos) log(`! ${a}`);
  for (const e of jaFoi) log(`= já enviado: ${e.chave} → ${reg.enviados[e.chave].url}`);
  const estado = (e) => e.publicarEm ? `agendado para ${e.publicarEm.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ({ private: 'privado', unlisted: 'não listado', public: 'PÚBLICO' })[e.privacidade ?? config.privacidade] ?? e.privacidade;
  for (const e of faltam) log(`${sim ? '→ vai enviar' : '→'} ${e.chave} (${e.tipo === 'video' ? 'vídeo' : 'short'}, ${estado(e)})\n    título: ${e.titulo}${e.thumbnail ? `\n    miniatura: ${path.basename(e.thumbnail)}` : ''}`);
  const temShorts = faltam.some(e => e.tipo === 'short') || Object.values(reg.enviados).some(x => x.tipo === 'short' && !x.playlistItem);
  const nomePlaylist = config.playlistShorts ? (reg.playlist?.titulo ?? nomeDaPlaylist(config.playlistShorts, m.tituloVideo)) : null;
  const praPlaylist = temShorts && !!nomePlaylist;
  if (sim) {
    if (praPlaylist) log(`  (os shorts entram na playlist "${nomePlaylist}")`);
    if (faltam.length && config.ia !== false) log('  (todos marcados como "conteúdo alterado ou sintético" — feito com IA)');
  }
  if (!faltam.length && !praPlaylist) { log('Tudo já foi enviado (veja publicado.json).'); return { enviados: [], registro: reg, avisos }; }
  if (sim) return { plano: faltam, registro: reg, avisos };          // (vazio quando só faltam shorts na playlist)

  const token = tk ?? sessao(config, { fetch: f });
  const enviados = [];
  for (const e0 of faltam) {
    const e = e0.tipo === 'short' && linkVideo ? { ...e0, descricao: comLinkDoCompleto(e0.descricao, linkVideo) } : e0;
    const t0 = Date.now(); let ultimo = -1;
    const pend = reg.pendentes[e.chave];
    const tamanho = fs.statSync(e.arquivo).size;
    const r = await enviarVideo(e.arquivo, corpoDoVideo(e, config), { token, fetch: f, esperar, pedaco,
      sessaoSalva: pend?.tamanho === tamanho ? pend.sessao : null,
      aoIniciar: (url) => { reg.pendentes[e.chave] = { sessao: url, tamanho, iniciado: new Date().toISOString() }; gravarRegistro(arqReg, reg); },
      progresso: (feito, total) => { const p = Math.floor(feito / total * 10) * 10; if (p !== ultimo) { ultimo = p; log(`   ${e.chave}: ${p}%`); } } });
    const item = { id: r.id, url: e.tipo === 'short' ? `https://youtube.com/shorts/${r.id}` : `https://youtu.be/${r.id}`, tipo: e.tipo, titulo: e.titulo,
      privacidade: r.status?.privacyStatus ?? (e.publicarEm ? 'private' : (e.privacidade ?? config.privacidade)),
      ...(e.publicarEm ? { publicarEm: new Date(e.publicarEm).toISOString() } : {}), tamanho, enviadoEm: new Date().toISOString() };
    if (e.thumbnail) {
      try { await enviarThumbnail(r.id, e.thumbnail, { token, fetch: f }); item.miniatura = path.basename(e.thumbnail); }
      catch (x) { item.avisoMiniatura = x.message; log(`! miniatura não enviada: ${x.message}`); }
    }
    reg.enviados[e.chave] = item; delete reg.pendentes[e.chave]; gravarRegistro(arqReg, reg);
    if (e.tipo === 'video') linkVideo = item.url;
    enviados.push(item);
    log(`✓ ${e.chave} → ${item.url} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  await shortsNaPlaylist(reg, arqReg, config, nomePlaylist, { token, fetch: f, log, linkVideo, tituloVideo: m.tituloVideo });
  return { enviados, registro: reg, avisos };
}

// Seção "### Capa do YouTube" do roteiro: texto da capa (linhas separadas por " / "), cor dominante e o prompt (bloco ```).
export function lerCapa(textoRoteiro) {
  const t = String(textoRoteiro ?? '').replace(/\r\n/g, '\n');
  const ini = t.search(/^#{2,4}\s*Capa\b/im);
  if (ini < 0) return null;
  const resto = t.slice(ini).replace(/^.*\n?/, '');
  const fim = resto.search(/^#{1,4}\s/m);
  const bloco = fim >= 0 ? resto.slice(0, fim) : resto;
  const prompt = /```[a-z]*\n([\s\S]*?)```/i.exec(bloco)?.[1]?.trim() ?? null;
  const fora = bloco.replace(/```[\s\S]*?```/g, '');
  const texto = /^\*\*Texto da capa:\*\*[ \t]*(.+)$/im.exec(fora)?.[1]?.trim() ?? null;
  const cor = /^\*\*Cor dominante:\*\*[ \t]*(.+)$/im.exec(fora)?.[1]?.trim() ?? null;
  if (!prompt && !texto) return null;
  const linhas = texto ? texto.split('/').map(x => x.trim()).filter(Boolean) : [];
  const avisos = [];
  const palavras = linhas.join(' ').split(/\s+/).filter(w => w && !/^(o|a|os|as)$/i.test(w));   // artigos não contam
  if (palavras.length > 4) avisos.push(`Texto da capa com ${palavras.length} palavras (o padrão é 2 ou 3; 4 só em pergunta forte).`);
  if (texto && texto !== texto.toLocaleUpperCase('pt-BR')) avisos.push('Texto da capa fora de CAIXA ALTA.');
  return { texto, linhas, cor, prompt, avisos };
}
// Palavras do texto da capa que já estão no título (a capa completa o título, nunca repete).
export function repeticoesDaCapa(titulo, linhas) {
  const sem = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
  const curtas = new Set(['o', 'a', 'os', 'as', 'de', 'do', 'da', 'e', 'em', 'no', 'na', 'que', 'se', 'por', 'para', 'seu', 'sua', 'um', 'uma']);
  const doTitulo = new Set(sem(String(titulo ?? '').split('|')[0]).split(/\s+/));
  return [...new Set(sem(linhas.join(' ')).split(/\s+/).filter(w => w && !curtas.has(w) && doTitulo.has(w)))];
}
