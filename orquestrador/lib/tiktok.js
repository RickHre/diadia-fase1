import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { lerPublicacao, lerRegistro, gravarRegistro } from './youtube.js';

// Envio ao TikTok como RASCUNHO (Content Posting API oficial, modo "upload" para a caixa de entrada do app):
//  - o programa manda o vídeo; o TikTok avisa no celular e a pessoa termina a postagem no app (legenda, capa, público);
//  - esse modo não precisa da auditoria do TikTok (a postagem direta precisa, e sem ela só posta como "só eu");
//  - a API não aceita legenda no rascunho: as legendas ficam em <video>/tiktok-legendas.txt (e aparecem na tela);
//  - o que vai: as partes (parte-1 … parte-T) e as mídias da pasta <video>/tiktok (clipe, cartão, carrossel), ou só um dos dois;
//  - ordem: mídias "antes-", partes, o resto das mídias; uma de cada vez, esperando o TikTok receber (shorts só se pedido);
//  - o TikTok aceita no máximo 5 rascunhos esperando em 24 h: ao bater o limite, para sem erro e o resto vai na próxima vez;
//  - registro em <video>/tiktok.json: o que já foi não vai de novo.
// Configuração no .env: TT_CLIENT_KEY, TT_CLIENT_SECRET, TT_REFRESH_TOKEN (criado pelo "tiktok-login"; o TikTok troca
// esse token a cada renovação, então o programa regrava a linha no .env sozinho) e TT_HASHTAGS / TT_PORTA (opcionais).

export const ESCOPOS = ['user.info.basic', 'video.upload'];
const AUTH = 'https://www.tiktok.com/v2/auth/authorize/';
const API = 'https://open.tiktokapis.com/v2';
export const PORTA_PADRAO = 3455;
export const CAMINHO_RETORNO = '/callback/';
export const HASHTAGS_PADRAO = '#estudobiblico #jesus #deus #fe #biblia';
export const MAX_PENDENTES = 5;                    // rascunhos esperando no app, por 24 h (regra do TikTok)
const MB = 1000 * 1000;
export const PEDACO = 10 * MB;                     // pedaços de 10 MB (o TikTok aceita de 5 a 64 MB; o último leva a sobra)
const UM_SO = 64 * MB;                             // até 64 MB vai num pedaço só

// ---------------- Configuração (.env) ----------------
const valorDoEnv = (texto, nome, env) => {
  if (env[nome]?.trim()) return env[nome].trim();
  for (const l of String(texto ?? '').split(/\r?\n/)) {
    const m = new RegExp(`^\\s*${nome}\\s*=\\s*(.*?)\\s*$`).exec(l);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return '';
};

// Começo da legenda de cada parte (padrão do canal): "Estudo Bíblico : <história> | Parte N/T".
export const PREFIXO_PARTE = 'Estudo Bíblico : ';

export function lerConfigTiktok(textoEnv, env = process.env) {
  const v = (n, padrao = '') => valorDoEnv(textoEnv, n, env) || padrao;
  const porta = Number(v('TT_PORTA', String(PORTA_PADRAO)));
  return {
    clientKey: v('TT_CLIENT_KEY'), clientSecret: v('TT_CLIENT_SECRET'), refreshToken: v('TT_REFRESH_TOKEN'),
    hashtags: separarHashtags(v('TT_HASHTAGS', HASHTAGS_PADRAO)),
    rodape: v('TT_RODAPE').replace(/\\n/g, '\n'),
    prefixo: v('TT_PREFIXO_PARTE', PREFIXO_PARTE),
    porta: Number.isInteger(porta) && porta > 0 && porta < 65536 ? porta : PORTA_PADRAO,
  };
}

export const separarHashtags = (s) => String(s ?? '').split(/[\s,]+/).map(x => x.replace(/^#+/, '').trim()).filter(Boolean).map(x => `#${x}`);

// ---------------- Arquivos e legendas ----------------
const humano = (nome) => { const s = String(nome).replace(/[-_]+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
const ehFinal = (n) => !/-(rascunho|anterior)\.mp4$/i.test(n);

// Partes (cenaN/renders/parte-N.mp4, em ordem de N) e shorts finais (cenaN/renders/short-*.mp4), sem rascunhos.
export function arquivosParaTiktok(base) {
  const cenas = dirs(base).filter(d => d.isDirectory() && /^cena\d+$/i.test(d.name)).map(d => d.name).sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4)));
  const partes = [], shorts = [], rascunhos = [];
  for (const c of ['', ...cenas]) {
    const r = path.join(base, c, 'renders');
    for (const f of dirs(r).filter(x => x.isFile() && /\.mp4$/i.test(x.name)).map(x => x.name).sort()) {
      const mp = /^parte-(\d+)(-rascunho)?\.mp4$/i.exec(f);
      if (mp) { if (mp[2]) rascunhos.push(f); else if (!partes.some(p => p.n === +mp[1])) partes.push({ n: +mp[1], arquivo: path.join(r, f) }); continue; }
      if (/^short-.+\.mp4$/i.test(f) && ehFinal(f) && !shorts.some(s => path.basename(s.arquivo) === f))
        shorts.push({ nome: f.replace(/^short-/i, '').replace(/\.mp4$/i, '').toLowerCase(), arquivo: path.join(r, f) });
    }
  }
  partes.sort((a, b) => a.n - b.n);
  return { partes, shorts, rascunhos, cenas };
}

// Nome da história: o Título (seção Publicação) ou o "Título Sugerido", sem o " | Gênesis 19".
export function historiaDoTexto(textoRoteiro, publicacao = lerPublicacao(textoRoteiro)) {
  const t = publicacao.titulo || /\*\*T[íi]tulo[^*]*:\*\*\s*(.+)/i.exec(String(textoRoteiro ?? ''))?.[1] || '';
  return t.split('|')[0].replace(/\*\*/g, '').replace(/^["“\s]+|["”\s]+$/g, '').trim() || null;
}

// O TikTok aceita legenda de até 2200 caracteres; hashtags repetidas saem.
export function limparLegenda(s) {
  let t = String(s ?? '').replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if ([...t].length > 2200) t = [...t].slice(0, 2199).join('').trimEnd() + '…';
  return t;
}
const juntarHashtags = (...listas) => [...new Map(listas.flat().map(h => [h.toLowerCase(), h])).values()].join(' ');

// Monta os envios na ordem: partes (1…T) e depois os shorts (se comShorts). Cada um com a sua legenda.
export function montarEnviosTiktok({ video, arquivos, textoRoteiro = '', config, comShorts = false, soShorts = false }) {
  const pub = lerPublicacao(textoRoteiro);
  const historia = historiaDoTexto(textoRoteiro, pub) ?? humano(video);
  const tags = juntarHashtags(config.hashtags ?? [], pub.hashtags ?? []);
  const tagsParte = juntarHashtags(config.hashtags ?? []);           // partes: só as fixas do canal (padrão do canal)
  const rodape = config.rodape ? `\n\n${config.rodape}` : '';
  const envios = [], avisos = [];
  const total = arquivos.partes.length ? Math.max(arquivos.partes.length, ...arquivos.partes.map(p => p.n)) : 0;
  if (!soShorts) {
    if (!arquivos.partes.length) avisos.push(arquivos.rascunhos?.length
      ? 'Só achei partes de RASCUNHO (parte-N-rascunho.mp4): aprove (opção 15 com S) e finalize (opção 16 com S) antes de enviar.'
      : 'Não achei cenaN/renders/parte-N.mp4: rode o finalizar com S (opção 16) antes.');
    const faltando = [...Array(total).keys()].map(k => k + 1).filter(n => !arquivos.partes.some(p => p.n === n));
    if (faltando.length) avisos.push(`Faltam as partes ${faltando.join(', ')}: as outras vão, mas a série fica incompleta.`);
    for (const p of arquivos.partes) {
      const chamada = p.n < total ? `Continua na Parte ${p.n + 1} (no perfil).` : (total > 1 ? 'Fim! Assista desde a Parte 1 no perfil.' : '');
      envios.push({ chave: path.basename(p.arquivo), tipo: 'parte', n: p.n, arquivo: p.arquivo,
        legenda: limparLegenda(`${config.prefixo ?? PREFIXO_PARTE}${historia} | Parte ${p.n}/${total}\n\n${chamada}${rodape}\n\n${tagsParte}`) });
    }
  }
  if (comShorts || soShorts) {
    for (const s of arquivos.shorts ?? []) {
      let titulo = pub.shorts?.[s.nome];
      if (!titulo) { titulo = humano(s.nome); avisos.push(`Short "${s.nome}" sem título na seção Publicação do roteiro: a legenda usa "${titulo}".`); }
      envios.push({ chave: path.basename(s.arquivo), tipo: 'short', arquivo: s.arquivo,
        legenda: limparLegenda(`${titulo}\n\nA história completa (${historia}) está em partes no perfil.${rodape}\n\n${tags}`) });
    }
  }
  return { envios, avisos, historia };
}

// ---------------- Erros ----------------
async function lerJson(r) { const t = await r.text(); try { return JSON.parse(t); } catch { return { _texto: t }; } }
const codigoDoErro = (j) => (typeof j?.error === 'string' ? j.error : j?.error?.code) ?? null;
const mensagemDoErro = (j) => (typeof j?.error === 'string' ? j.error_description : j?.error?.message) || j?._texto?.slice(0, 300) || JSON.stringify(j).slice(0, 300);

export class LimiteDoTiktok extends Error {}

export function erroDoTiktok(status, j, oque) {
  const c = codigoDoErro(j);
  if (c === 'spam_risk_too_many_pending_share')
    return new LimiteDoTiktok(`${oque}: o TikTok aceita no máximo ${MAX_PENDENTES} rascunhos esperando em 24 h. Poste (ou apague) os rascunhos que estão no app e rode de novo; o que já foi não vai de novo.`);
  if (c === 'spam_risk_too_many_posts') return new LimiteDoTiktok(`${oque}: a conta chegou ao limite de postagens do dia pelo TikTok. Rode de novo amanhã.`);
  if (c === 'spam_risk_user_banned_from_posting') return new Error(`${oque}: o TikTok diz que esta conta está impedida de postar agora. Confira avisos no app.`);
  if (c === 'access_token_invalid' || c === 'invalid_grant' || c === 'invalid_refresh_token' || c === 'token_expired' || (status === 401 && !c))
    return new Error(`${oque}: a permissão do TikTok venceu ou foi retirada. Rode a opção 21 (tiktok-login) de novo.`);
  if (c === 'scope_not_authorized') return new Error(`${oque}: falta a permissão de enviar vídeos. Rode a opção 21 de novo e deixe marcada a permissão de envio; no portal do TikTok, o app precisa do produto "Content Posting API" com o escopo video.upload.`);
  if (c === 'invalid_client' || c === 'unauthorized_client' || c === 'invalid_client_key')
    return new Error(`${oque}: o TikTok não reconheceu o app. Confira TT_CLIENT_KEY e TT_CLIENT_SECRET no .env (portal developers.tiktok.com → seu app).`);
  if (c === 'rate_limit_exceeded') return new Error(`${oque}: muitas chamadas seguidas ao TikTok. Espere um minuto e rode de novo.`);
  return new Error(`${oque} falhou (HTTP ${status}${c ? `, ${c}` : ''}): ${mensagemDoErro(j)}`);
}

const MOTIVOS = {
  file_format_check_failed: 'formato do arquivo recusado (use MP4)',
  duration_check_failed: 'duração recusada (o envio aceita até 10 min)',
  frame_rate_check_failed: 'quadros por segundo fora de 23–60',
  picture_size_check_failed: 'tamanho da imagem fora de 360–4096 px',
  internal: 'erro interno do TikTok (rode de novo)',
  publish_cancelled: 'envio cancelado',
  auth_removed: 'a permissão foi retirada (rode a opção 21)',
  spam_risk_too_many_posts: 'limite de postagens do dia',
  spam_risk_user_banned_from_posting: 'conta impedida de postar',
  spam_risk_text: 'texto considerado spam',
  spam_risk: 'considerado spam pelo TikTok',
};

// ---------------- OAuth (Login Kit para computador: PKCE com SHA-256 em HEX, regra do TikTok) ----------------
export function novoPkceTiktok() {
  const verificador = crypto.randomBytes(48).toString('base64url');      // 64 caracteres de A-Z a-z 0-9 - _
  return { verificador, desafio: crypto.createHash('sha256').update(verificador).digest('hex'), estado: crypto.randomBytes(16).toString('hex') };
}

export function urlDeAutorizacaoTiktok({ clientKey, redirect, estado, desafio }) {
  const q = new URLSearchParams({ client_key: clientKey, response_type: 'code', scope: ESCOPOS.join(','), redirect_uri: redirect,
    state: estado, code_challenge: desafio, code_challenge_method: 'S256' });
  return `${AUTH}?${q}`;
}

async function pedirToken(campos, oque, f) {
  const r = await f(`${API}/oauth/token/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
    body: new URLSearchParams(campos).toString() });
  const j = await lerJson(r);
  if (!r.ok || j.error || !j.access_token) throw erroDoTiktok(r.status, j.error ? j : { error: 'invalid_grant', error_description: mensagemDoErro(j) }, oque);
  return j;
}

export async function trocarCodigoTiktok({ clientKey, clientSecret, codigo, redirect, verificador, fetch: f = globalThis.fetch }) {
  const j = await pedirToken({ client_key: clientKey, client_secret: clientSecret, code: codigo, grant_type: 'authorization_code', redirect_uri: redirect, code_verifier: verificador },
    'Troca do código de autorização', f);
  if (!j.refresh_token) throw new Error('O TikTok não devolveu o refresh token. Rode a opção 21 de novo.');
  const faltam = ESCOPOS.filter(s => j.scope && !String(j.scope).split(',').includes(s));
  return { refreshToken: j.refresh_token, accessToken: j.access_token, openId: j.open_id, faltam };
}

// Devolve uma função que entrega um access token válido (vale ~2 h; renova sozinho).
// O TikTok devolve um refresh token NOVO a cada renovação e o antigo para de valer: aoRenovar(novo) grava no .env.
export function sessaoTiktok({ clientKey, clientSecret, refreshToken }, { fetch: f = globalThis.fetch, agora = () => Date.now(), aoRenovar = () => {} } = {}) {
  if (!clientKey || !clientSecret) throw new Error('Falta TT_CLIENT_KEY / TT_CLIENT_SECRET no .env. Veja o documentos/LEIA-ME.md (seção TikTok).');
  if (!refreshToken) throw new Error('Falta TT_REFRESH_TOKEN no .env: rode uma vez a opção 21 (tiktok-login) para autorizar a conta.');
  let atual = null, vence = 0, rt = refreshToken;
  return async (forcar = false) => {
    if (!forcar && atual && agora() < vence - 5 * 60 * 1000) return atual;
    const j = await pedirToken({ client_key: clientKey, client_secret: clientSecret, grant_type: 'refresh_token', refresh_token: rt }, 'Login no TikTok', f);
    atual = j.access_token; vence = agora() + (j.expires_in ?? 7200) * 1000;
    if (j.refresh_token && j.refresh_token !== rt) { rt = j.refresh_token; aoRenovar(rt); }
    return atual;
  };
}

export async function contaAutorizada(token, { fetch: f = globalThis.fetch } = {}) {
  const r = await f(`${API}/user/info/?fields=open_id,display_name`, { headers: { Authorization: `Bearer ${await token()}` } });
  const j = await lerJson(r);
  if (!r.ok || (j.error?.code && j.error.code !== 'ok')) throw erroDoTiktok(r.status, j, 'Leitura da conta');
  return j.data?.user ? { id: j.data.user.open_id, nome: j.data.user.display_name } : null;
}

// ---------------- Envio ----------------
const esperarPadrao = (ms) => new Promise(ok => setTimeout(ok, ms));

// Pedaços pela regra do TikTok: até 64 MB num pedaço só; acima, pedaços de "pedaco" e o último leva a sobra.
export function planoDePedacos(total, pedaco = PEDACO, umSo = UM_SO) {
  if (!total) throw new Error('Arquivo vazio.');
  if (total <= umSo) return { tamanho: total, quantos: 1, faixas: [[0, total]] };
  const quantos = Math.floor(total / pedaco);
  if (quantos > 1000) throw new Error('Arquivo grande demais para o TikTok (mais de 1000 pedaços).');
  const faixas = [...Array(quantos).keys()].map(k => [k * pedaco, k === quantos - 1 ? total : (k + 1) * pedaco]);
  return { tamanho: pedaco, quantos, faixas };
}

async function chamarApi(caminho, corpo, { token, fetch: f, esperar, oque }) {
  for (let n = 0; ; n++) {
    const r = await f(`${API}${caminho}`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(corpo) });
    const j = await lerJson(r);
    const c = codigoDoErro(j);
    if (r.ok && (!c || c === 'ok')) return j.data ?? {};
    if ((r.status === 429 || c === 'rate_limit_exceeded' || r.status >= 500) && n < 3) { await esperar(r.status === 429 || c === 'rate_limit_exceeded' ? 61000 : 5000 * (n + 1)); continue; }
    if (r.status === 401 && c === 'access_token_invalid' && n === 0) { await token(true); continue; }
    throw erroDoTiktok(r.status, j, oque);
  }
}

// Envia um arquivo para a caixa de entrada do app (rascunho). Devolve { publishId }.
export async function enviarRascunho(arquivo, { token, fetch: f = globalThis.fetch, esperar = esperarPadrao, progresso = () => {}, tentativas = 5, pedaco = PEDACO, umSo = UM_SO } = {}) {
  const total = fs.statSync(arquivo).size;
  const plano = planoDePedacos(total, pedaco, umSo);
  const nome = path.basename(arquivo);
  const ini = await chamarApi('/post/publish/inbox/video/init/', { source_info: { source: 'FILE_UPLOAD', video_size: total, chunk_size: plano.tamanho, total_chunk_count: plano.quantos } },
    { token, fetch: f, esperar, oque: `Envio de ${nome}` });
  if (!ini.publish_id || !ini.upload_url) throw new Error(`O TikTok não devolveu o endereço do envio de ${nome}.`);
  const fd = fs.openSync(arquivo, 'r');
  try {
    for (const [a, b] of plano.faixas) {
      const buf = Buffer.alloc(b - a);
      fs.readSync(fd, buf, 0, buf.length, a);
      for (let falhas = 0; ; falhas++) {
        let r;
        try { r = await f(ini.upload_url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(buf.length), 'Content-Range': `bytes ${a}-${b - 1}/${total}` }, body: buf }); }
        catch (e) { r = { status: 0, erro: e }; }
        if (r.status === 201 || r.status === 206 || r.status === 200) break;
        const temporario = r.status === 0 || r.status >= 500 || r.status === 429;
        if (!temporario || falhas >= tentativas) {
          const extra = r.status === 403 ? ' (o endereço de envio venceu: vale 1 hora)' : '';
          throw new Error(`Envio de ${nome} interrompido (${r.erro?.message ?? `HTTP ${r.status}`})${extra}. Rode de novo: este arquivo começa de novo, os que já foram não vão de novo.`);
        }
        await esperar(Math.min(60000, 1000 * 2 ** (falhas + 1)));
      }
      progresso(b, total);
    }
  } finally { fs.closeSync(fd); }
  return { publishId: ini.publish_id };
}

// Espera o TikTok processar e mandar para a caixa de entrada. Devolve o status final ('SEND_TO_USER_INBOX', 'PUBLISH_COMPLETE' ou 'PROCESSANDO').
export async function esperarProcessar(publishId, { token, fetch: f = globalThis.fetch, esperar = esperarPadrao, intervalo = 5000, maximo = 60, nome = 'vídeo' } = {}) {
  for (let n = 0; n < maximo; n++) {
    const d = await chamarApi('/post/publish/status/fetch/', { publish_id: publishId }, { token, fetch: f, esperar, oque: `Situação de ${nome}` });
    if (d.status === 'SEND_TO_USER_INBOX' || d.status === 'PUBLISH_COMPLETE') return d.status;
    if (d.status === 'FAILED') {
      const e = new Error(`O TikTok recusou ${nome}: ${MOTIVOS[d.fail_reason] ?? d.fail_reason ?? 'sem motivo'}.`);
      if (/^spam_risk_too_many/.test(d.fail_reason ?? '')) Object.setPrototypeOf(e, LimiteDoTiktok.prototype);
      throw e;
    }
    await esperar(intervalo);
  }
  return 'PROCESSANDO';
}

// ---------------- Mídias (pasta <video>/tiktok) ----------------
// O que você puser em <video>/tiktok vai junto com as partes:
//   - um vídeo (.mp4/.mov/.webm) = 1 post de vídeo (ex.: clipe de divulgação do estudo);
//   - uma imagem (.jpg/.jpeg/.png/.webp) = 1 post de foto (ex.: um cartão);
//   - uma subpasta com imagens = 1 CARROSSEL (as imagens na ordem do nome; o TikTok aceita até 35).
// Texto: um .txt com o mesmo nome (clipe.mp4 → clipe.txt; pasta carrossel → carrossel.txt ou legenda.txt dentro dela),
// no formato "Título: …" (opcional; post de foto/carrossel tem campo de título, até 90 caracteres), "Descrição:" e "Hashtags:"
// (ou só o texto, sem rótulos). Sem nenhuma # no texto, as hashtags do canal entram no fim. Sem .txt: nome da história + hashtags.
// Ordem: pelo nome; o que começa com "antes-" vai ANTES das partes, o resto depois.
export const PASTA_MIDIAS = 'tiktok';
const VIDEO = /\.(mp4|mov|webm)$/i, IMAGEM = /\.(jpe?g|png|webp)$/i;
export const MAX_FOTOS = 35;
export const MAX_TITULO = 90;
const porNome = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

// "Título: …" / "Descrição: …" / "Hashtags: …" (rótulos opcionais, com ou sem acento, valor na mesma linha ou nas de baixo).
export function lerTextoDaMidia(txt) {
  const t = String(txt ?? '').replace(/^﻿/, '').replace(/\r\n/g, '\n').trim();
  const sem = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const marcas = [...t.matchAll(/^(t[íi]tulo|descri[çc][ãa]o|legenda|hashtags?)\s*:[ \t]*/gim)];
  if (!marcas.length) return { titulo: null, descricao: t, hashtags: '' };
  const c = {};
  if (marcas[0].index > 0) c.descricao = t.slice(0, marcas[0].index).trim();
  marcas.forEach((m, k) => {
    const nome = sem(m[1]).replace(/^legenda$/, 'descricao').replace(/^hashtag$/, 'hashtags');
    c[nome] = [c[nome], t.slice(m.index + m[0].length, k + 1 < marcas.length ? marcas[k + 1].index : t.length).trim()].filter(Boolean).join('\n\n');
  });
  return { titulo: c.titulo?.split('\n')[0].trim() || null, descricao: c.descricao ?? '', hashtags: separarHashtags(c.hashtags ?? '').join(' ') };
}

// Seção "### Carrossel do TikTok" do roteiro: o prompt para o Canva (bloco ```) e o texto do post (Título/Descrição/Hashtags).
export const PASTA_CARROSSEL = 'carrossel';
export function lerCarrossel(textoRoteiro) {
  const t = String(textoRoteiro ?? '').replace(/\r\n/g, '\n');
  const ini = t.search(/^#{2,4}\s*Carrossel\b/im);
  if (ini < 0) return null;
  const resto = t.slice(ini).replace(/^.*\n?/, '');
  const fim = resto.search(/^#{1,4}\s/m);
  const bloco = fim >= 0 ? resto.slice(0, fim) : resto;
  const prompt = /```[a-z]*\n([\s\S]*?)```/i.exec(bloco)?.[1]?.trim() ?? null;
  const semPrompt = bloco.replace(/```[\s\S]*?```/g, '').replace(/^\*\*Prompt[^*]*\*\*.*$/gim, '');
  const campo = (re) => re.exec(semPrompt)?.[1]?.trim() || null;
  const titulo = campo(/^\*\*T[íi]tulo:\*\*[ \t]*(.+)$/im);
  const descricao = campo(/^\*\*Descri[çc][ãa]o:\*\*[ \t]*([\s\S]*?)(?=^\*\*[^*\n]+:\*\*|(?![\s\S]))/im);
  const hashtags = campo(/^\*\*Hashtags:\*\*[ \t]*(.+)$/im);
  if (!prompt && !titulo && !descricao) return null;
  return { prompt, titulo, descricao, hashtags };
}
// A marca do canal vai em toda mídia extra (carrossel, cartões), sempre num lugar limpo.
export const MARCA = '@DialogoDiarioOficial';
export const REGRA_MARCA = `Em TODOS os slides, a marca "${MARCA}" em letra pequena e legível, num canto limpo `
  + '(fundo liso, sem texto, rosto ou detalhe importante por trás), sempre no mesmo lugar, com contraste para ler bem.';
// O selo entra como imagem enviada ao Canva (a IA do Canva não desenha igual): canal/identidade/selo-sem-fundo.png, fundo transparente
// (o selo.png, com o fundo azul, é o dos vídeos).
export const REGRA_SELO = 'Junto da marca, o SELO do canal (a imagem do selo que enviei: livro aberto com chama dentro '
  + 'de um anel, tudo dourado, com fundo transparente), pequeno, ao lado do @; na primeira e na última imagem ele pode ficar um pouco maior. '
  + 'Use o selo exatamente como enviado, sem redesenhar, direto sobre o fundo do slide (sem círculo, quadro ou cor atrás dele).';
// Garante as regras da marca e do selo no prompt do Canva (o que o roteiro já citar fica como está).
export function comMarca(prompt) {
  const p = String(prompt ?? '').trim();
  if (!p) return p;
  const sem = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const falta = [!sem(p).includes(sem(MARCA)) && REGRA_MARCA, !/\bselo\b/.test(sem(p)) && REGRA_SELO].filter(Boolean);
  return falta.length ? `${p}\n\n${falta.join(' ')}` : p;
}
// Texto do .txt do carrossel, no formato que o envio lê.
export function textoDoCarrossel(c) {
  return [c.titulo && `Título: ${c.titulo}`, c.descricao && `Descrição:\n${c.descricao}`, c.hashtags && `Hashtags: ${c.hashtags}`].filter(Boolean).join('\n') + '\n';
}

// semImagens: carrossel ainda sem imagens entra só com o texto (para a lista de legendas; o envio deixa de fora).
export function midiasParaTiktok(base, { historia, tags = '', rodape = '', semImagens = false } = {}) {
  const dir = path.join(base, PASTA_MIDIAS), avisos = [], itens = [];
  const ler = (arq) => { try { return fs.readFileSync(arq, 'utf8').trim(); } catch { return ''; } };
  // devolve { titulo, legenda } (legenda = descrição + hashtags; sem nenhuma #, as do canal)
  const textos = (txt, nome) => {
    if (!txt) return { titulo: null, legenda: limparLegenda(`${historia ?? ''}${rodape ? `\n\n${rodape}` : ''}\n\n${tags}`) };
    const x = lerTextoDaMidia(txt);
    const temTags = x.hashtags || /#\w/.test(x.descricao);
    if (x.titulo && [...x.titulo].length > MAX_TITULO) avisos.push(`O título de ${nome} tem mais de ${MAX_TITULO} caracteres (limite do TikTok para foto/carrossel).`);
    return { titulo: x.titulo, legenda: limparLegenda([x.descricao, x.hashtags || (temTags ? '' : tags)].filter(Boolean).join('\n\n')) };
  };
  for (const d of dirs(dir).sort((a, b) => porNome(a.name, b.name))) {
    const semExt = d.name.replace(/\.[^.]+$/, '');
    const chave = `${PASTA_MIDIAS}/${d.name}`;
    if (d.isDirectory()) {
      const sub = path.join(dir, d.name);
      const todas = dirs(sub).filter(f => f.isFile()).map(f => f.name);
      const fotos = todas.filter(f => IMAGEM.test(f)).sort(porNome);
      if (!fotos.length) {
        const txt = ler(path.join(dir, `${d.name}.txt`)) || ler(path.join(sub, 'legenda.txt'));
        if (semImagens && txt) itens.push({ chave, tipo: 'carrossel', fotos: [], antes: /^antes-/i.test(d.name), ...textos(txt, d.name) });
        else avisos.push(`A pasta ${chave} não tem imagens: ficou de fora.`);
        continue;
      }
      if (fotos.length > MAX_FOTOS) avisos.push(`O carrossel ${d.name} tem ${fotos.length} imagens; o TikTok aceita até ${MAX_FOTOS}.`);
      const outros = todas.filter(f => !IMAGEM.test(f) && !/\.txt$/i.test(f));
      if (outros.length) avisos.push(`No carrossel ${d.name}, só imagens entram (ficou de fora: ${outros.join(', ')}).`);
      itens.push({ chave, tipo: 'carrossel', fotos: fotos.map(f => path.join(sub, f)), antes: /^antes-/i.test(d.name),
        ...textos(ler(path.join(dir, `${d.name}.txt`)) || ler(path.join(sub, 'legenda.txt')), d.name) });
    } else if (d.isFile() && (VIDEO.test(d.name) || IMAGEM.test(d.name))) {
      itens.push({ chave, tipo: VIDEO.test(d.name) ? 'video' : 'foto', arquivo: path.join(dir, d.name), antes: /^antes-/i.test(d.name),
        ...textos(ler(path.join(dir, `${semExt}.txt`)), d.name) });
    } else if (d.isFile() && !/\.txt$/i.test(d.name)) avisos.push(`${chave}: tipo de arquivo que o TikTok não aceita; ficou de fora.`);
  }
  return { itens, avisos };
}

// A lista do que vai, na ordem: mídias "antes-", partes (e shorts, se pedido), o resto das mídias.
// oque: 'tudo' (partes + mídias), 'partes' (só as partes) ou 'midias' (só a pasta tiktok).
export function listaParaTiktok(base, { config, textoRoteiro = '', oque = 'tudo', comShorts = false, soShorts = false, semImagens = false } = {}) {
  if (!['tudo', 'partes', 'midias'].includes(oque)) throw new Error(`Opção desconhecida: ${oque} (use tudo, partes ou midias).`);
  const video = path.basename(base);
  const pub = lerPublicacao(textoRoteiro);
  const m = montarEnviosTiktok({ video, arquivos: arquivosParaTiktok(base), textoRoteiro, config, comShorts, soShorts });
  const md = oque === 'partes' ? { itens: [], avisos: [] }
    : midiasParaTiktok(base, { historia: m.historia, tags: juntarHashtags(config.hashtags ?? [], pub.hashtags ?? []), rodape: config.rodape, semImagens });
  const principais = oque === 'midias' ? [] : m.envios;
  const lista = [...md.itens.filter(x => x.antes), ...principais, ...md.itens.filter(x => !x.antes)];
  const avisos = [...(oque === 'midias' ? [] : m.avisos), ...md.avisos];
  if (!lista.length) {
    const pasta = path.join(base, PASTA_MIDIAS);
    throw new Error(oque === 'midias' ? `Nada em ${pasta}: ponha lá as mídias (vídeo, imagem ou pasta de carrossel, com o .txt) e rode de novo.`
      : `Nada para enviar ao TikTok em ${base}. ${avisos.join(' ') || 'Rode o finalizar com S (opção 16) antes.'}`);
  }
  return { lista, avisos, historia: m.historia };
}

// Texto do tiktok-legendas.txt (na ordem de postar).
export function textoDasLegendas(lista, registro = {}) {
  const rotulo = (e) => ({ carrossel: e.fotos?.length ? ` (carrossel, ${e.fotos.length} imagens)` : ' (carrossel, imagens ainda não colocadas)', foto: ' (foto)' })[e.tipo] ?? '';
  return lista.map((e, k) => {
    const r = registro.enviados?.[e.chave];
    return `===== ${k + 1}. ${e.chave}${rotulo(e)}${r ? ` (enviado ${new Date(r.enviadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })})` : ''} =====\n${e.titulo ? `Título: ${e.titulo}\n\n` : ''}${e.legenda}\n`;
  }).join('\n');
}

// Grava <video>/tiktok-legendas.txt sem enviar nada (o finalizar chama; para quem posta à mão pelo PC).
// Inclui o texto do carrossel mesmo sem as imagens. Devolve o caminho, ou null se não houver nada.
export function gravarLegendas(base, { config, textoRoteiro = '' } = {}) {
  let lista;
  try { ({ lista } = listaParaTiktok(base, { config, textoRoteiro, semImagens: true })); } catch { return null; }
  const arq = path.join(base, 'tiktok-legendas.txt');
  fs.writeFileSync(arq, textoDasLegendas(lista, lerRegistro(path.join(base, 'tiktok.json'))));
  return arq;
}

const ehVideo = (e) => e.tipo === 'parte' || e.tipo === 'short' || e.tipo === 'video';
const descricao = (e) => ({ parte: `parte ${e.n}`, short: 'short', video: 'vídeo', foto: 'foto', carrossel: `carrossel, ${e.fotos?.length} imagens` })[e.tipo];

// ---------------- O comando "tiktok" ----------------
// base = pasta do vídeo. opções: sim (só mostra), oque ('tudo' | 'partes' | 'midias'), comShorts / soShorts, textoRoteiro (o roteiro.md).
// Vídeos (partes, shorts, clipes) vão como rascunho para o app. Foto e carrossel: a API do TikTok só aceita imagens tiradas de um
// endereço de internet verificado pelo dono do app (não aceita o arquivo do computador); por isso, por enquanto, ficam na lista de
// legendas para postar pelo app e o programa avisa.
export async function enviarAoTiktok(base, { config, sim = false, oque = 'tudo', comShorts = false, soShorts = false, textoRoteiro = '', fetch: f = globalThis.fetch,
  log = console.log, esperar = esperarPadrao, pedaco = PEDACO, umSo = UM_SO, token: tk = null, aoRenovar = () => {} } = {}) {
  const { lista, avisos } = listaParaTiktok(base, { config, textoRoteiro, oque, comShorts, soShorts });
  const arqReg = path.join(base, 'tiktok.json');
  const reg = lerRegistro(arqReg);
  const arqLeg = path.join(base, 'tiktok-legendas.txt');
  const jaFoi = lista.filter(e => reg.enviados[e.chave]);
  const faltam = lista.filter(e => !reg.enviados[e.chave] && ehVideo(e));
  const fotos = lista.filter(e => !reg.enviados[e.chave] && !ehVideo(e));
  // os de 24 h atrás para cá que ainda podem estar esperando no app (o programa não sabe se já foram postados)
  const recentes = Object.values(reg.enviados).filter(x => Date.now() - new Date(x.enviadoEm).getTime() < 24 * 3600 * 1000).length;

  for (const a of avisos) log(`! ${a}`);
  for (const e of jaFoi) log(`= já enviado: ${e.chave} (${new Date(reg.enviados[e.chave].enviadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })})`);
  for (const e of faltam) log(`${sim ? '→ vai enviar' : '→'} ${e.chave} (${descricao(e)}, rascunho)\n    legenda: ${e.legenda.split('\n')[0]}`);
  for (const e of fotos) log(`! ${e.chave} (${descricao(e)}): poste pelo app do TikTok — a API só aceita foto vinda de um endereço de internet verificado. O texto está em tiktok-legendas.txt.`);
  if (faltam.length > MAX_PENDENTES - recentes) log(`  (o TikTok aceita só ${MAX_PENDENTES} rascunhos esperando em 24 h${recentes ? `, e ${recentes} já foram nas últimas 24 h` : ''}: se bater o limite, ele para e o resto vai na próxima vez, depois que você postar os que estão no app)`);
  fs.writeFileSync(arqLeg, textoDasLegendas(lista, reg));
  if (!faltam.length) {
    log(fotos.length ? `Nenhum vídeo para enviar. Legendas em ${arqLeg}.` : `Tudo já foi enviado (veja tiktok.json). Legendas em ${arqLeg}.`);
    return { enviados: [], registro: reg, avisos, fotos, legendas: arqLeg };
  }
  if (sim) return { plano: faltam, registro: reg, avisos, fotos, legendas: arqLeg };

  const token = tk ?? sessaoTiktok(config, { fetch: f, aoRenovar });
  const enviados = [];
  let parou = null;
  for (const e of faltam) {
    const t0 = Date.now(); let ultimo = -1;
    try {
      const r = await enviarRascunho(e.arquivo, { token, fetch: f, esperar, pedaco, umSo,
        progresso: (feito, total) => { const p = Math.floor(feito / total * 10) * 10; if (p !== ultimo) { ultimo = p; log(`   ${e.chave}: ${p}%`); } } });
      const item = { publishId: r.publishId, tipo: e.tipo, ...(e.n ? { n: e.n } : {}), ...(e.titulo ? { titulo: e.titulo } : {}), legenda: e.legenda,
        tamanho: fs.statSync(e.arquivo).size, enviadoEm: new Date().toISOString(), situacao: 'PROCESSANDO' };
      reg.enviados[e.chave] = item; gravarRegistro(arqReg, reg);
      // espera chegar ao app antes de mandar o próximo: assim a Parte 1 chega antes da 2
      try { item.situacao = await esperarProcessar(r.publishId, { token, fetch: f, esperar, nome: e.chave }); }
      catch (x) { if (/recusou/.test(x.message)) { delete reg.enviados[e.chave]; gravarRegistro(arqReg, reg); } throw x; }   // recusado: vai de novo na próxima vez
      gravarRegistro(arqReg, reg);
      enviados.push(item);
      log(`✓ ${e.chave} → ${item.situacao === 'PROCESSANDO' ? 'enviado (o TikTok ainda está processando; vai aparecer no app)' : 'rascunho no app do TikTok'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    } catch (x) {
      if (x instanceof LimiteDoTiktok) { parou = x.message; log(`! ${x.message}`); break; }
      throw x;
    }
  }
  fs.writeFileSync(arqLeg, textoDasLegendas(lista, reg));
  return { enviados, registro: reg, avisos, fotos, legendas: arqLeg, parou };
}
