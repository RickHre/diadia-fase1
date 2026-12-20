import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as yt from '../lib/youtube.js';

// ---------- YouTube de mentira (fetch simulado) ----------
function youtubeFalso({ falharPedaco = null, quota = false, thumbErro = null, playlists = [], semEscopo = false } = {}) {
  const s = { chamadas: [], sessoes: {}, videos: [], thumbs: [], tokens: 0, falhou: false, nId: 0, playlists: [...playlists], itens: [] };
  s.fetch = async (url, op = {}) => {
    const u = new URL(url), h = Object.fromEntries(Object.entries(op.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    s.chamadas.push({ url, metodo: op.method ?? 'GET', h, corpo: typeof op.body === 'string' ? op.body : null });
    if (u.href.startsWith('https://oauth2.googleapis.com/token')) {
      const b = new URLSearchParams(op.body);
      if (b.get('refresh_token') === 'revogado') return Response.json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, { status: 400 });
      s.tokens++;
      if (b.get('grant_type') === 'authorization_code') return Response.json({ access_token: 'at', refresh_token: 'rt-novo', expires_in: 3600 });
      return Response.json({ access_token: `at${s.tokens}`, expires_in: 3600 });
    }
    if (!/^Bearer at/.test(h.authorization ?? '')) return Response.json({ error: { message: 'sem token' } }, { status: 401 });
    if (u.pathname === '/upload/youtube/v3/videos' && op.method === 'POST') {
      if (quota) return Response.json({ error: { code: 403, message: 'quota', errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
      const id = `S${Object.keys(s.sessoes).length + 1}`;
      s.sessoes[id] = { corpo: JSON.parse(op.body), total: Number(h['x-upload-content-length']), partes: [] };
      return new Response(null, { status: 200, headers: { Location: `https://www.googleapis.com/upload/youtube/v3/videos?upload_id=${id}` } });
    }
    if (u.pathname === '/upload/youtube/v3/videos' && op.method === 'PUT') {
      const se = s.sessoes[u.searchParams.get('upload_id')];
      if (!se) return new Response('', { status: 404 });
      const recebido = se.partes.reduce((a, p) => a + p.length, 0);
      const range = recebido ? { Range: `bytes=0-${recebido - 1}` } : {};
      const cr = h['content-range'];
      if (cr === `bytes */${se.total}`) {
        if (se.video) return Response.json(se.video, { status: 200 });
        return new Response(null, { status: 308, headers: range });
      }
      const [, a, b] = /bytes (\d+)-(\d+)\//.exec(cr).map(Number);
      if (a !== recebido) return Response.json({ error: { message: `fora de ordem ${a} != ${recebido}` } }, { status: 400 });
      if (falharPedaco != null && !s.falhou && a >= falharPedaco) { s.falhou = true; throw new TypeError('fetch failed'); }
      se.partes.push(Buffer.from(op.body));
      if (b + 1 === se.total) {
        se.video = { id: `vid${++s.nId}`, status: { privacyStatus: se.corpo.status.privacyStatus } };
        s.videos.push({ ...se.video, corpo: se.corpo, dados: Buffer.concat(se.partes) });
        return Response.json(se.video, { status: 200 });
      }
      return new Response(null, { status: 308, headers: { Range: `bytes=0-${b}` } });
    }
    if (u.pathname === '/upload/youtube/v3/thumbnails/set') {
      if (thumbErro) return Response.json({ error: { message: 'proibido', errors: [{ reason: 'forbidden' }] } }, { status: 403 });
      s.thumbs.push({ videoId: u.searchParams.get('videoId'), tipo: h['content-type'], tamanho: op.body.length });
      return Response.json({ items: [{}] });
    }
    if (u.pathname === '/youtube/v3/playlists' && (op.method ?? 'GET') === 'GET') {
      if (semEscopo) return Response.json({ error: { code: 403, message: 'Request had insufficient authentication scopes.', errors: [{ reason: 'insufficientPermissions' }] } }, { status: 403 });
      const ini = Number(u.searchParams.get('pageToken') ?? 0), pag = s.playlists.slice(ini, ini + 2);     // 2 por página: testa a paginação
      return Response.json({ items: pag.map(p => ({ id: p.id, snippet: { title: p.titulo } })), ...(ini + 2 < s.playlists.length ? { nextPageToken: String(ini + 2) } : {}) });
    }
    if (u.pathname === '/youtube/v3/playlists' && op.method === 'POST') {
      const b = JSON.parse(op.body), p = { id: `PL${s.playlists.length + 1}`, titulo: b.snippet.title, privacidade: b.status.privacyStatus };
      s.playlists.push(p); return Response.json({ id: p.id });
    }
    if (u.pathname === '/youtube/v3/playlistItems' && op.method === 'POST') {
      const b = JSON.parse(op.body).snippet;
      if (!s.playlists.some(p => p.id === b.playlistId)) return Response.json({ error: { code: 404, message: 'playlist', errors: [{ reason: 'playlistNotFound' }] } }, { status: 404 });
      s.itens.push({ playlistId: b.playlistId, videoId: b.resourceId.videoId }); return Response.json({ id: `IT${s.itens.length}` });
    }
    if (u.pathname === '/youtube/v3/channels') return Response.json({ items: [{ id: 'UC1', snippet: { title: 'Diálogo Diário' } }] });
    return new Response('?', { status: 404 });
  };
  return s;
}

const config = (extra = {}) => ({ ...yt.lerConfigYoutube('YT_CLIENT_ID=cid\nYT_CLIENT_SECRET=seg\nYT_REFRESH_TOKEN=rt\n', {}), ...extra });
const semEsperar = async () => {};
const mudo = () => {};

const ROTEIRO = `**Título Sugerido:** "Quando a Promessa Demora: Abrão em Gênesis 15"

### CENA 1: A noite

### Sugestões de edição
**Gancho na tela:** E quando a promessa demora?
**Shorts:**
- sinceridade: \`E olha a reação de Abrão,\` ... \`e não para fora dela.\`

### Publicação
**Descrição:**
Abrão esperou anos pela promessa.

Neste estudo de Gênesis 15 vemos a fé.
**Tags:** Abrão, Gênesis 15, fé, estudo bíblico
**Títulos dos shorts:**
- sinceridade: Deus aguenta a sua honestidade?
- estrelas: Conte as estrelas, se puder
`;

function pastaVideo({ completo = true, shorts = ['sinceridade', 'estrelas'], thumb = true } = {}) {
  const base = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yt-')), 'abrao');
  fs.mkdirSync(path.join(base, 'renders'), { recursive: true });
  if (completo) fs.writeFileSync(path.join(base, 'renders', 'abrao-completo.mp4'), Buffer.alloc(700, 7));
  fs.writeFileSync(path.join(base, 'renders', 'abrao-revisao.mp4'), 'x');
  shorts.forEach((n, k) => {
    const r = path.join(base, `cena${k + 1}`, 'renders'); fs.mkdirSync(r, { recursive: true });
    fs.writeFileSync(path.join(r, `short-${n}.mp4`), Buffer.alloc(300 + k, k + 1));
    fs.writeFileSync(path.join(r, `short-${n}-rascunho.mp4`), 'rascunho');
  });
  if (thumb) fs.writeFileSync(path.join(base, 'thumbnail.jpg'), Buffer.alloc(50, 1));
  fs.writeFileSync(path.join(base, 'roteiro.md'), ROTEIRO);
  return base;
}

// ---------- textos ----------
test('youtube: seção Publicação do roteiro (descrição em parágrafos, tags e títulos dos shorts)', () => {
  const p = yt.lerPublicacao(ROTEIRO);
  assert.equal(p.descricao, 'Abrão esperou anos pela promessa.\n\nNeste estudo de Gênesis 15 vemos a fé.');
  assert.deepEqual(p.tags, ['Abrão', 'Gênesis 15', 'fé', 'estudo bíblico']);
  assert.deepEqual(p.shorts, { sinceridade: 'Deus aguenta a sua honestidade?', estrelas: 'Conte as estrelas, se puder' });
  assert.equal(p.titulo, null);
  assert.deepEqual(yt.lerPublicacao('sem seção'), { titulo: null, descricao: null, tags: [], shorts: {}, hashtags: [], cards: [] });
});

test('youtube: títulos, descrição dos shorts, capítulos e limites do YouTube', () => {
  const pub = yt.lerPublicacao(ROTEIRO);
  const { envios, avisos } = yt.montarEnvios({ video: 'abrao', config: config({ rodape: 'Inscreva-se!' }), publicacao: pub,
    roteiro: { titulo: '"Quando a Promessa Demora: Abrão em Gênesis 15"' }, thumbnail: 't.jpg',
    arquivos: { completo: '/x/abrao-completo.mp4', shorts: [{ nome: 'sinceridade', arquivo: '/x/short-sinceridade.mp4' }, { nome: 'sem-titulo', arquivo: '/x/short-sem-titulo.mp4' }] },
    duracoesCenas: [{ titulo: 'A noite', duracao: 110.4 }, { titulo: 'As estrelas', duracao: 120 }, { titulo: 'A aliança', duracao: 115 }, { titulo: 'Para você', duracao: 118 }] });
  assert.equal(envios[0].titulo, 'Quando a Promessa Demora: Abrão em Gênesis 15');    // sem as aspas
  assert.match(envios[0].descricao, /^Abrão esperou[\s\S]*\n\n0:00 A noite\n1:50 As estrelas\n3:50 A aliança\n5:45 Para você\n\nInscreva-se!$/);
  assert.equal(envios[0].thumbnail, 't.jpg');
  assert.equal(envios[1].titulo, 'Deus aguenta a sua honestidade?');
  assert.match(envios[1].descricao, /^Abrão esperou anos pela promessa\.\n\nVídeo completo no canal: Quando a Promessa[^\n]*\n#Shorts\n\nInscreva-se!$/);
  assert.equal(envios[1].thumbnail, null);
  assert.equal(envios[2].titulo, 'Sem titulo | Quando a Promessa Demora: Abrão em Gênesis 15');
  assert.ok(avisos.some(a => /sem-titulo/.test(a)));
  assert.equal(yt.limparTitulo('a'.repeat(150)).length, 100);
  assert.equal(yt.limparTitulo('Use <b>isto</b>'), 'Use bisto/b');
  assert.ok(Buffer.byteLength(yt.limparDescricao('é'.repeat(4000))) <= 5000);
  const tags = yt.limparTags(Array.from({ length: 100 }, (_, i) => `tag numero ${i}`));
  assert.ok(tags.reduce((a, t) => a + t.length + 2, 0) + tags.length - 1 <= 500);
  assert.equal(yt.capitulos([{ titulo: 'a', duracao: 50 }, { titulo: 'b', duracao: 50 }]), '');     // menos de 3: sem capítulos
});

test('youtube: .env — lê a configuração e grava o token sem apagar as outras linhas', () => {
  const env = '# chave\r\nFAL_KEY=abc\r\nYT_REFRESH_TOKEN=velho\r\nYT_PRIVACIDADE=nao-listado\r\nYT_HORAS_SHORTS=9:00, 12:30\r\n';
  const c = yt.lerConfigYoutube(env, {});
  assert.equal(c.privacidade, 'unlisted');
  assert.deepEqual(c.horasShorts, ['9:00', '12:30']);
  assert.equal(c.horaVideo, '18:00');
  const novo = yt.gravarNoEnv(env, { YT_REFRESH_TOKEN: 'novo', YT_CLIENT_ID: 'id' });
  assert.equal(novo, '# chave\r\nFAL_KEY=abc\r\nYT_REFRESH_TOKEN=novo\r\nYT_PRIVACIDADE=nao-listado\r\nYT_HORAS_SHORTS=9:00, 12:30\r\nYT_CLIENT_ID=id\r\n');
  assert.deepEqual(yt.lerClientSecret({ installed: { client_id: 'a', client_secret: 'b' } }), { clientId: 'a', clientSecret: 'b' });
  assert.throws(() => yt.lerClientSecret({}), /client_id/);
});

// ---------- agendamento ----------
test('youtube: agenda o vídeo às 18h e os shorts depois dele, nos horários livres (pula os ocupados)', () => {
  const dia = new Date(2026, 11, 3), agora = new Date(2026, 11, 3, 9, 50);
  const envios = [{ tipo: 'video' }, ...Array.from({ length: 4 }, () => ({ tipo: 'short' }))];
  const r = yt.agendar(envios, { dia, horaVideo: '18:00', horasShorts: ['20:00', '10:00', '14:00'], agora, ocupados: [new Date(2026, 11, 4, 10, 0)] });
  const h = r.map(e => `${e.publicarEm.getDate()} ${e.publicarEm.getHours()}:${String(e.publicarEm.getMinutes()).padStart(2, '0')}`);
  assert.deepEqual(h, ['3 18:00', '3 20:00', '4 14:00', '4 20:00', '5 10:00']);   // 10:00 e 14:00 do dia 3 são antes do vídeo; 10:00 do dia 4 ocupado
  // só shorts, com o vídeo já agendado antes: continuam depois dele; sem vídeo, o 1º horário livre (com 15 min de folga)
  const so = yt.agendar([{ tipo: 'short' }], { dia, horaVideo: '18:00', horasShorts: ['10:00', '20:00'], agora, depoisDe: new Date(2026, 11, 3, 18) });
  assert.equal(so[0].publicarEm.getHours(), 20);
  const livre = yt.agendar([{ tipo: 'short' }], { dia, horaVideo: '18:00', horasShorts: ['10:00', '20:00'], agora: new Date(2026, 11, 3, 9, 50) });
  assert.equal(livre[0].publicarEm.getHours(), 20);                       // 10:00 está a menos de 15 min
  assert.throws(() => yt.agendar([{ tipo: 'video' }], { dia, horaVideo: '08:00', horasShorts: ['10:00'], agora }), /já passou/);
  assert.equal(yt.lerDia('2026-12-25').getDate(), 25);
  assert.equal(yt.lerDia('25/12/2026').getMonth(), 11);
  assert.equal(yt.lerDia('amanha', agora).getDate(), 4);
  assert.throws(() => yt.lerDia('ontem'), /Dia inválido/);
  const c = yt.corpoDoVideo({ titulo: 't', descricao: 'd', tags: [], publicarEm: new Date(2026, 11, 3, 18) }, config({ privacidade: 'public' }));
  assert.equal(c.status.privacyStatus, 'private');                       // agendado = privado até a hora
  assert.equal(c.status.publishAt, new Date(2026, 11, 3, 18).toISOString());
  assert.equal(c.status.selfDeclaredMadeForKids, false);
});

// ---------- envio ----------
test('youtube: envio em pedaços; a internet cai no meio e ele continua de onde parou', async () => {
  const f = youtubeFalso({ falharPedaco: 512 });
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yt-')), 'v.mp4');
  const dados = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
  fs.writeFileSync(arq, dados);
  const token = yt.sessao(config(), { fetch: f.fetch });
  let sessao = null;
  const r = await yt.enviarVideo(arq, { snippet: { title: 'x' }, status: { privacyStatus: 'private' } },
    { token, fetch: f.fetch, pedaco: 256, esperar: semEsperar, aoIniciar: (u) => { sessao = u; } });
  assert.equal(r.id, 'vid1');
  assert.ok(sessao);
  assert.ok(f.videos[0].dados.equals(dados));                      // chegou inteiro e na ordem
  assert.ok(f.chamadas.some(c => c.h['content-range'] === 'bytes */1000'));   // perguntou quanto já tinha chegado
  assert.equal(f.tokens, 1);                                         // token reaproveitado
});

test('youtube: retoma um envio interrompido de outra vez (sessão salva no registro)', async () => {
  const f = youtubeFalso();
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yt-')), 'v.mp4');
  const dados = Buffer.alloc(600, 3); fs.writeFileSync(arq, dados);
  const token = yt.sessao(config(), { fetch: f.fetch });
  // 1ª vez: só o primeiro pedaço chega, e o programa "fecha"
  const corpo = { snippet: { title: 'x' }, status: { privacyStatus: 'private' } };
  let sessao;
  const parar = async (url, op) => { const r = await f.fetch(url, op); if (r.status === 308 && op.method === 'PUT') throw new Error('PC desligou'); return r; };
  await assert.rejects(yt.enviarVideo(arq, corpo, { token, fetch: parar, pedaco: 256, esperar: semEsperar, tentativas: 0, aoIniciar: (u) => { sessao = u; } }));
  assert.equal(f.sessoes.S1.partes.length, 1);
  // 2ª vez: usa a sessão salva e manda só o resto
  const r = await yt.enviarVideo(arq, corpo, { token, fetch: f.fetch, pedaco: 256, esperar: semEsperar, sessaoSalva: sessao });
  assert.equal(r.id, 'vid1');
  assert.equal(Object.keys(f.sessoes).length, 1);                    // não abriu outro envio
  assert.ok(f.videos[0].dados.equals(dados));
  // sessão vencida (404): começa um envio novo
  const r2 = await yt.enviarVideo(arq, corpo, { token, fetch: f.fetch, pedaco: 256, esperar: semEsperar, sessaoSalva: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=velha' });
  assert.equal(r2.id, 'vid2');
});

test('youtube: erros claros (limite diário, permissão vencida, credencial faltando)', async () => {
  const f = youtubeFalso({ quota: true });
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'yt-')), 'v.mp4'); fs.writeFileSync(arq, 'abc');
  await assert.rejects(yt.enviarVideo(arq, {}, { token: yt.sessao(config(), { fetch: f.fetch }), fetch: f.fetch }), /limite diário da API/);
  await assert.rejects(yt.sessao(config({ refreshToken: 'revogado' }), { fetch: f.fetch })(), /opção 19/);
  assert.throws(() => yt.sessao(config({ refreshToken: '' })), /YT_REFRESH_TOKEN/);
  assert.throws(() => yt.sessao(config({ clientId: '' })), /YT_CLIENT_ID/);
});

test('youtube: publicar envia completo + shorts com miniatura, grava os ids e não reenvia', async () => {
  const base = pastaVideo();
  const f = youtubeFalso();
  const logs = [];
  const opc = { config: config(), roteiro: { titulo: 'Quando a Promessa Demora' }, textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: (m) => logs.push(m), pedaco: 256 };

  const sim = await yt.publicarVideo(base, { ...opc, sim: true });
  assert.equal(sim.plano.length, 3);
  assert.equal(f.chamadas.length, 0);                               // --sim não fala com o YouTube

  const r = await yt.publicarVideo(base, opc);
  assert.deepEqual(r.enviados.map(e => e.id), ['vid1', 'vid2', 'vid3']);
  assert.deepEqual(f.videos.map(v => v.corpo.snippet.title), ['Quando a Promessa Demora', 'Deus aguenta a sua honestidade?', 'Conte as estrelas, se puder']);
  assert.ok(f.videos.every(v => v.corpo.status.privacyStatus === 'private'));
  assert.match(f.videos[1].corpo.snippet.description, /Vídeo completo: Quando a Promessa Demora\nhttps:\/\/youtu\.be\/vid1\n#Shorts/);   // o short leva ao longo
  assert.ok(f.videos.slice(1).every(v => v.corpo.snippet.description.includes('https://youtu.be/vid1')));
  assert.doesNotMatch(f.videos[0].corpo.snippet.description, /youtu\.be/);
  assert.equal(f.videos[0].dados.length, 700);                        // o completo, não a revisão
  assert.equal(f.videos[1].dados.length, 300);                        // o final, não o rascunho
  assert.deepEqual(f.thumbs, [{ videoId: 'vid1', tipo: 'image/jpeg', tamanho: 50 }]);
  const reg = JSON.parse(fs.readFileSync(path.join(base, 'publicado.json'), 'utf8'));
  assert.equal(reg.enviados['abrao-completo.mp4'].url, 'https://youtu.be/vid1');
  assert.equal(reg.enviados['short-sinceridade.mp4'].url, 'https://youtube.com/shorts/vid2');
  assert.deepEqual(reg.pendentes, {});

  const antes = f.chamadas.length;
  const r2 = await yt.publicarVideo(base, opc);
  assert.equal(r2.enviados.length, 0);
  assert.equal(f.chamadas.length, antes);                           // nada reenviado
  assert.ok(logs.some(l => /já enviado: short-estrelas\.mp4/.test(l)));
});

test('youtube: publicar agendado, só shorts e miniatura recusada não param o envio', async () => {
  const base = pastaVideo();
  const f = youtubeFalso({ thumbErro: true });
  const opc = { config: config({ horasShorts: ['09:00', '12:00'] }), textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: mudo,
    agora: new Date(2026, 11, 3, 8, 0), agendar: { dia: new Date(2026, 11, 3) } };
  const r = await yt.publicarVideo(base, opc);
  assert.deepEqual(r.enviados.map(e => new Date(e.publicarEm).getHours()), [18, 9, 12]);
  assert.match(r.enviados[0].avisoMiniatura, /telefone/);
  assert.ok(f.videos.every(v => v.corpo.status.publishAt));

  const base2 = pastaVideo({ completo: false, shorts: ['so-um'] });
  const f2 = youtubeFalso();
  const r2 = await yt.publicarVideo(base2, { config: config(), textoRoteiro: '', fetch: f2.fetch, log: mudo, privacidade: 'unlisted' });
  assert.equal(r2.enviados.length, 1);
  assert.equal(f2.videos[0].corpo.status.privacyStatus, 'unlisted');
  assert.ok(r2.avisos.some(a => /completo\.mp4/.test(a)));
  await assert.rejects(yt.publicarVideo(pastaVideo({ completo: false, shorts: [] }), { config: config(), log: mudo }), /finalizar/);
});

// ---------- login ----------
test('youtube: login — endereço do Google com PKCE, servidor local recebe o código e troca pelo token', async () => {
  const { verificador, desafio, estado } = yt.novoPkce();
  const srv = await yt.receberCodigo(estado);
  const u = new URL(yt.urlDeAutorizacao({ clientId: 'cid', redirect: srv.redirect, estado, desafio }));
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/youtube');    // envio + playlists
  assert.match(srv.redirect, /^http:\/\/127\.0\.0\.1:\d+$/);
  const pag = await fetch(`${srv.redirect}/?state=${estado}&code=abc`);
  assert.match(await pag.text(), /Pronto/);
  assert.equal(await srv.codigo, 'abc');
  const f = youtubeFalso();
  const t = await yt.trocarCodigo({ clientId: 'cid', clientSecret: 's', codigo: 'abc', redirect: srv.redirect, verificador, fetch: f.fetch });
  assert.equal(t.refreshToken, 'rt-novo');
  assert.equal(new URLSearchParams(f.chamadas[0].corpo).get('code_verifier'), verificador);
  const canal = await yt.canalAutorizado(yt.sessao(config(), { fetch: f.fetch }), { fetch: f.fetch });
  assert.equal(canal.titulo, 'Diálogo Diário');
});

// ---------- playlist e IA ----------
test('youtube: cada vídeo ganha uma playlist só com os seus shorts; todo vídeo vai marcado como feito com IA', async () => {
  const base = pastaVideo();
  const f = youtubeFalso({ playlists: [{ id: 'PLa', titulo: 'Estudos' }, { id: 'PLb', titulo: 'Outra' }, { id: 'PLc', titulo: 'Fé' }] });
  const logs = [];
  const opc = { config: config(), roteiro: { titulo: 'Quando a Promessa Demora' }, textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: (m) => logs.push(m) };
  await yt.publicarVideo(base, { ...opc, sim: true });
  assert.ok(logs.some(l => l.includes('playlist "Shorts | Quando a Promessa Demora"')));
  assert.ok(logs.some(l => /conteúdo alterado ou sintético/.test(l)));
  assert.equal(f.chamadas.length, 0);

  await yt.publicarVideo(base, opc);
  assert.ok(f.videos.every(v => v.corpo.status.containsSyntheticMedia === true));
  assert.deepEqual(f.playlists.at(-1), { id: 'PL4', titulo: 'Shorts | Quando a Promessa Demora', privacidade: 'public' });   // procurou (2 páginas) e criou
  const criar = JSON.parse(f.chamadas.find(c => c.metodo === 'POST' && c.url.includes('/youtube/v3/playlists')).corpo);
  assert.match(criar.snippet.description, /Vídeo completo: https:\/\/youtu\.be\/vid1/);
  assert.deepEqual(f.itens, [{ playlistId: 'PL4', videoId: 'vid2' }, { playlistId: 'PL4', videoId: 'vid3' }]);    // só os shorts
  const reg = JSON.parse(fs.readFileSync(path.join(base, 'publicado.json'), 'utf8'));
  assert.deepEqual(reg.playlist, { id: 'PL4', titulo: 'Shorts | Quando a Promessa Demora', url: 'https://youtube.com/playlist?list=PL4' });
  assert.equal(reg.enviados['short-estrelas.mp4'].playlist, 'PL4');
  assert.equal(reg.enviados['abrao-completo.mp4'].playlist, undefined);

  // o próximo vídeo cria a playlist DELE
  const base2 = path.join(path.dirname(pastaVideo({ completo: false, shorts: [] })), 'noe');
  fs.mkdirSync(path.join(base2, 'cena1', 'renders'), { recursive: true });
  fs.writeFileSync(path.join(base2, 'cena1', 'renders', 'short-arca.mp4'), Buffer.alloc(10, 1));
  await yt.publicarVideo(base2, { ...opc, roteiro: { titulo: 'A Arca de Noé' }, textoRoteiro: '' });
  assert.deepEqual(f.playlists.map(p => p.titulo).slice(3), ['Shorts | Quando a Promessa Demora', 'Shorts | A Arca de Noé']);
  assert.deepEqual(f.itens.at(-1), { playlistId: 'PL5', videoId: 'vid4' });

  // modelo sem {titulo} = uma playlist só para todos (achada pelo nome); privacidade configurável
  const f4 = youtubeFalso({ playlists: [{ id: 'PLtodos', titulo: 'Todos os shorts' }] });
  await yt.publicarVideo(pastaVideo({ completo: false, shorts: ['y'] }), { config: config({ playlistShorts: 'Todos os Shorts' }), textoRoteiro: '', fetch: f4.fetch, log: mudo });
  assert.deepEqual(f4.itens, [{ playlistId: 'PLtodos', videoId: 'vid1' }]);
  assert.equal(yt.lerConfigYoutube('YT_PLAYLIST_PRIVACIDADE=nao-listado', {}).playlistPrivacidade, 'unlisted');
  assert.equal(yt.nomeDaPlaylist('Shorts | {titulo}', 'x'.repeat(200)).length, 100);

  // desligados no .env
  const f3 = youtubeFalso();
  const c3 = yt.lerConfigYoutube('YT_CLIENT_ID=c\nYT_CLIENT_SECRET=s\nYT_REFRESH_TOKEN=r\nYT_GERADO_POR_IA=nao\nYT_PLAYLIST_SHORTS=nenhuma\n', {});
  await yt.publicarVideo(pastaVideo({ completo: false, shorts: ['x'] }), { config: c3, textoRoteiro: '', fetch: f3.fetch, log: mudo });
  assert.equal(f3.videos[0].corpo.status.containsSyntheticMedia, false);
  assert.equal(f3.chamadas.filter(c => /playlist/.test(c.url)).length, 0);
});

test('youtube: permissão antiga (sem playlists) não perde o envio; depois de rodar a 19, completa só a playlist', async () => {
  const base = pastaVideo({ completo: false });
  const f = youtubeFalso({ semEscopo: true });
  const logs = [];
  const opc = { config: config(), textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: (m) => logs.push(m) };
  const r = await yt.publicarVideo(base, opc);
  assert.equal(r.enviados.length, 2);                                   // os shorts subiram
  assert.ok(logs.some(l => /opção 19/.test(l)));
  let reg = JSON.parse(fs.readFileSync(path.join(base, 'publicado.json'), 'utf8'));
  assert.match(reg.enviados['short-sinceridade.mp4'].avisoPlaylist, /opção 19/);
  assert.equal(reg.playlist, undefined);

  // --sim ainda mostra que falta a playlist (o projeto.cmd pergunta), sem reenviar vídeo
  const sim = await yt.publicarVideo(base, { ...opc, sim: true });
  assert.deepEqual(sim.plano, []);

  // com a permissão nova: nenhum vídeo sobe de novo; cria a playlist do vídeo e põe os dois
  const f2 = youtubeFalso();
  const r2 = await yt.publicarVideo(base, { ...opc, fetch: f2.fetch });
  assert.equal(r2.enviados.length, 0);
  assert.equal(f2.videos.length, 0);
  assert.deepEqual(f2.itens.map(i => i.videoId), ['vid1', 'vid2']);
  reg = JSON.parse(fs.readFileSync(path.join(base, 'publicado.json'), 'utf8'));
  assert.equal(reg.enviados['short-sinceridade.mp4'].avisoPlaylist, undefined);
  const antes = f2.chamadas.length;
  await yt.publicarVideo(base, { ...opc, fetch: f2.fetch });
  assert.equal(f2.chamadas.length, antes);                              // tudo feito: nada mais
  assert.equal(f2.playlists.length, 1);
});

test('capa: texto, cor e prompt da seção do roteiro; avisos de tamanho, caixa alta e repetição do título', async () => {
  const { lerCapa, repeticoesDaCapa } = await import('../lib/youtube.js');
  const c = lerCapa('### Publicação\n**Tags:** a\n\n### Capa do YouTube\n**Texto da capa:** ONDE ESTÁ / O SEU / CORAÇÃO?\n**Cor dominante:** laranja fogo\n**Prompt da capa:**\n```\nYouTube thumbnail, 16:9.\nRIGHT side.\n```\n');
  assert.deepEqual(c.linhas, ['ONDE ESTÁ', 'O SEU', 'CORAÇÃO?']);
  assert.equal(c.cor, 'laranja fogo');
  assert.equal(c.prompt, 'YouTube thumbnail, 16:9.\nRIGHT side.');
  assert.deepEqual(c.avisos, [], '"ONDE ESTÁ O SEU CORAÇÃO?" é a exceção de 4 palavras (artigo não conta)');
  assert.equal(lerCapa('### Capa do YouTube\n**Texto da capa:** Tempo de espera longo e cansado\n').avisos.length, 2);
  assert.deepEqual(repeticoesDaCapa('Por que Deus te faz esperar? | Gênesis 15', ['TEMPO DE', 'ESPERAR']), ['esperar']);
  assert.deepEqual(repeticoesDaCapa('Por que a mulher de Ló virou estátua de sal? | Gênesis 19', ['ONDE ESTÁ', 'O SEU', 'CORAÇÃO?']), []);
  assert.equal(lerCapa('### Publicação\n**Tags:** a'), null);
});

test('cards: lê "**Cards:**" do roteiro e acha o minuto no vídeo completo (soma das cenas anteriores)', () => {
  const p = yt.lerPublicacao('### Publicação\n**Descrição:** x\n**Cards:**\n- `no nosso estudo sobre Abraão` → Quando a promessa demora | Gênesis 15\n- `trecho que não existe` -> Outro vídeo\n');
  assert.deepEqual(p.cards, [{ trecho: 'no nosso estudo sobre Abraão', titulo: 'Quando a promessa demora | Gênesis 15' },
    { trecho: 'trecho que não existe', titulo: 'Outro vídeo' }]);
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'));
  try {
    const cena = (n, palavras) => { const d = path.join(raiz, `cena${n}`); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'transcricao.json'), JSON.stringify({ words: palavras })); return d; };
    const w = (text, start) => ({ text, start, end: start + 0.3 });
    const c1 = cena(1, [w('Olá', 0), w('pessoal.', 0.4)]);
    const c2 = cena(2, [w('Como', 0), w('vimos', 0.4), w('no', 5), w('nosso', 5.3), w('estudo', 5.6), w('sobre', 5.9), w('Abraão,', 6.2)]);
    const r = yt.tempoDosCards(p.cards, [{ dir: c1, duracao: 150 }, { dir: c2, duracao: 160 }]);
    assert.deepEqual(r.linhas.map(l => [l.tempo, l.titulo]), [['2:35', 'Quando a promessa demora | Gênesis 15']]);   // 150 s + 5 s
    assert.match(r.avisos[0], /não achei "trecho que não existe"/);
    assert.match(yt.textoDosCards(r.linhas), /2:35  Quando a promessa demora/);
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});
