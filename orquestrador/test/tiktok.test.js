import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import * as tt from '../lib/tiktok.js';
import { receberCodigo, lerPublicacao } from '../lib/youtube.js';

// ---------- TikTok de mentira (fetch simulado) ----------
function tiktokFalso({ limitePendentes = 99, falharPut = null, recusar = null, tokenInvalidoUmaVez = false, processandoVezes = 1 } = {}) {
  const s = { chamadas: [], envios: {}, ordem: [], refresh: 0, falhou: false, tokenRuim: tokenInvalidoUmaVez, n: 0 };
  s.fetch = async (url, op = {}) => {
    const u = new URL(url), h = Object.fromEntries(Object.entries(op.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    s.chamadas.push({ url, metodo: op.method ?? 'GET', h, corpo: typeof op.body === 'string' ? op.body : null });
    if (u.pathname === '/v2/oauth/token/') {
      const b = new URLSearchParams(op.body);
      if (b.get('client_key') !== 'ck') return Response.json({ error: 'invalid_client', error_description: 'Client key does not match', log_id: 'x' }, { status: 400 });
      if (b.get('grant_type') === 'authorization_code') return Response.json({ access_token: 'at0', expires_in: 86400, open_id: 'o1', refresh_token: 'rt1', refresh_expires_in: 31536000, scope: 'user.info.basic,video.upload', token_type: 'Bearer' });
      if (b.get('refresh_token') === 'velho') return Response.json({ error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.', log_id: 'x' }, { status: 400 });
      s.refresh++;
      return Response.json({ access_token: `at${s.refresh}`, expires_in: 7200, refresh_token: `rt${s.refresh + 1}`, open_id: 'o1', scope: 'user.info.basic,video.upload' });
    }
    if (u.hostname === 'upload.falso') {                                  // PUT dos pedaços
      const e = s.envios[u.searchParams.get('id')];
      const [, a, b, total] = /bytes (\d+)-(\d+)\/(\d+)/.exec(h['content-range']).map(Number);
      if (falharPut != null && !s.falhou && a >= falharPut) { s.falhou = true; throw new TypeError('fetch failed'); }
      if (a !== e.recebido || Number(h['content-length']) !== op.body.length || total !== e.total) return new Response('', { status: 416 });
      e.partes.push(Buffer.from(op.body)); e.recebido = b + 1;
      return new Response(null, { status: e.recebido === e.total ? 201 : 206 });
    }
    if (h.authorization !== `Bearer at${s.refresh}` && h.authorization !== 'Bearer fixo') return Response.json({ error: { code: 'access_token_invalid', message: 'bad token' } }, { status: 401 });
    if (s.tokenRuim) { s.tokenRuim = false; return Response.json({ error: { code: 'access_token_invalid', message: 'expired' } }, { status: 401 }); }
    if (u.pathname === '/v2/user/info/') return Response.json({ data: { user: { open_id: 'o1', display_name: 'Diálogo Diário' } }, error: { code: 'ok' } });
    if (u.pathname === '/v2/post/publish/inbox/video/init/') {
      const si = JSON.parse(op.body).source_info;
      if (Object.keys(s.envios).length >= limitePendentes) return Response.json({ error: { code: 'spam_risk_too_many_pending_share', message: 'pending' } }, { status: 403 });
      const id = `p${++s.n}`;
      s.envios[id] = { si, total: si.video_size, recebido: 0, partes: [], consultas: 0 };
      return Response.json({ data: { publish_id: id, upload_url: `https://upload.falso/v?id=${id}` }, error: { code: 'ok' } });
    }
    if (u.pathname === '/v2/post/publish/status/fetch/') {
      const id = JSON.parse(op.body).publish_id, e = s.envios[id];
      if (e.recebido < e.total) return Response.json({ data: { status: 'PROCESSING_UPLOAD' }, error: { code: 'ok' } });
      if (recusar === id) return Response.json({ data: { status: 'FAILED', fail_reason: 'duration_check_failed' }, error: { code: 'ok' } });
      if (e.consultas++ < processandoVezes) return Response.json({ data: { status: 'PROCESSING_UPLOAD' }, error: { code: 'ok' } });
      if (!s.ordem.includes(id)) s.ordem.push(id);
      return Response.json({ data: { status: 'SEND_TO_USER_INBOX' }, error: { code: 'ok' } });
    }
    return new Response('?', { status: 404 });
  };
  return s;
}

const config = (extra = {}) => ({ ...tt.lerConfigTiktok('TT_CLIENT_KEY=ck\nTT_CLIENT_SECRET=cs\nTT_REFRESH_TOKEN=rt1\n', {}), ...extra });
const semEsperar = async () => {};
const mudo = () => {};

const ROTEIRO = `**Título Sugerido:** "A mulher de Ló não olhou por curiosidade | Gênesis 19"

### Publicação
**Descrição:**
Um estudo.
**Tags:** Ló, Gênesis 19
**Hashtags:** #genesis #sodoma fe
**Títulos dos shorts:**
- curiosidade: Só curiosidade?
`;

function pastaVideo({ partes = [1, 2, 3, 4], shorts = ['curiosidade', 'sem-titulo'], tamanho = (n) => 900 + n } = {}) {
  const base = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), 'mulher-de-lo');
  for (const n of [1, 2, 3, 4]) fs.mkdirSync(path.join(base, `cena${n}`, 'renders'), { recursive: true });
  // de propósito fora de ordem no disco: cena4 primeiro
  for (const n of [...partes].reverse()) {
    fs.writeFileSync(path.join(base, `cena${n}`, 'renders', `parte-${n}.mp4`), Buffer.alloc(tamanho(n), n));
    fs.writeFileSync(path.join(base, `cena${n}`, 'renders', `parte-${n}-rascunho.mp4`), 'rascunho');
  }
  shorts.forEach((nome, k) => fs.writeFileSync(path.join(base, `cena${k + 1}`, 'renders', `short-${nome}.mp4`), Buffer.alloc(500 + k, 9)));
  fs.writeFileSync(path.join(base, 'cena1', 'renders', 'short-velho-anterior.mp4'), 'x');
  fs.writeFileSync(path.join(base, 'roteiro.md'), ROTEIRO);
  return base;
}

// ---------- configuração e textos ----------
test('tiktok: .env — chaves, hashtags padrão/próprias e porta', () => {
  const c = tt.lerConfigTiktok('TT_CLIENT_KEY=ck\nTT_CLIENT_SECRET="cs"\n', {});
  assert.equal(c.clientKey, 'ck'); assert.equal(c.clientSecret, 'cs'); assert.equal(c.refreshToken, '');
  assert.deepEqual(c.hashtags, tt.separarHashtags(tt.HASHTAGS_PADRAO));
  assert.equal(c.porta, 3455);
  const d = tt.lerConfigTiktok('TT_HASHTAGS=fe, #biblia  ##jesus\nTT_PORTA=abc\n', {});
  assert.deepEqual(d.hashtags, ['#fe', '#biblia', '#jesus']);
  assert.equal(d.porta, 3455, 'porta inválida volta ao padrão');
  assert.deepEqual(lerPublicacao(ROTEIRO).hashtags, ['#genesis', '#sodoma', '#fe']);
});

test('tiktok: partes em ordem (1…T), sem rascunhos; legendas com Parte N/T, chamada da próxima e hashtags sem repetir', () => {
  const base = pastaVideo();
  const a = tt.arquivosParaTiktok(base);
  assert.deepEqual(a.partes.map(p => p.n), [1, 2, 3, 4]);
  assert.deepEqual(a.shorts.map(s => s.nome), ['curiosidade', 'sem-titulo']);
  const m = tt.montarEnviosTiktok({ video: 'mulher-de-lo', arquivos: a, textoRoteiro: ROTEIRO, config: config(), comShorts: true });
  assert.equal(m.historia, 'A mulher de Ló não olhou por curiosidade');
  assert.deepEqual(m.envios.map(e => e.chave), ['parte-1.mp4', 'parte-2.mp4', 'parte-3.mp4', 'parte-4.mp4', 'short-curiosidade.mp4', 'short-sem-titulo.mp4']);
  assert.match(m.envios[0].legenda, /^Estudo Bíblico : A mulher de Ló não olhou por curiosidade \| Parte 1\/4\n\nContinua na Parte 2/);
  assert.match(m.envios[3].legenda, /Parte 4\/4\n\nFim! Assista desde a Parte 1/);
  const tags = m.envios[0].legenda.split('\n').at(-1).split(' ');
  assert.deepEqual(tags, ['#estudobiblico', '#jesus', '#deus', '#fe', '#biblia'], 'partes: só as fixas do canal');
  assert.deepEqual(m.envios[4].legenda.split('\n').at(-1).split(' '), ['#estudobiblico', '#jesus', '#deus', '#fe', '#biblia', '#genesis', '#sodoma'], 'short: fixas + roteiro, #fe não repete');
  assert.match(m.envios[4].legenda, /^Só curiosidade\?\n\nA história completa/);
  assert.ok(m.avisos.some(x => /sem-titulo/.test(x)));
  // sem shorts: só as partes
  assert.equal(tt.montarEnviosTiktok({ video: 'x', arquivos: a, textoRoteiro: ROTEIRO, config: config() }).envios.length, 4);
  // legenda longa é cortada em 2200 caracteres
  assert.equal([...tt.limparLegenda('a'.repeat(3000))].length, 2200);
});

test('tiktok: só rascunhos ou parte faltando dão aviso claro', () => {
  const base = pastaVideo({ partes: [1, 2, 4], shorts: [] });
  const m = tt.montarEnviosTiktok({ video: 'x', arquivos: tt.arquivosParaTiktok(base), textoRoteiro: ROTEIRO, config: config() });
  assert.ok(m.avisos.some(x => /Faltam as partes 3/.test(x)));
  for (const n of [1, 2, 4]) fs.unlinkSync(path.join(base, `cena${n}`, 'renders', `parte-${n}.mp4`));
  const v = tt.montarEnviosTiktok({ video: 'x', arquivos: tt.arquivosParaTiktok(base), textoRoteiro: ROTEIRO, config: config() });
  assert.equal(v.envios.length, 0);
  assert.ok(v.avisos.some(x => /RASCUNHO/.test(x)));
});

test('tiktok: pedaços pela regra do TikTok (até 64 MB num só; acima, o último leva a sobra)', () => {
  assert.deepEqual(tt.planoDePedacos(3_000_000), { tamanho: 3_000_000, quantos: 1, faixas: [[0, 3_000_000]] });
  const p = tt.planoDePedacos(150_000_123);
  assert.equal(p.tamanho, 10_000_000); assert.equal(p.quantos, 15);
  assert.deepEqual(p.faixas.at(-1), [140_000_000, 150_000_123]);
  assert.throws(() => tt.planoDePedacos(0), /vazio/);
});

// ---------- login ----------
test('tiktok: login — PKCE em hex, endereço com client_key e escopos, retorno em /callback/ e token renovado gravado', async () => {
  const { verificador, desafio, estado } = tt.novoPkceTiktok();
  assert.match(verificador, /^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(desafio, crypto.createHash('sha256').update(verificador).digest('hex'));
  const srv = await receberCodigo(estado, { caminho: tt.CAMINHO_RETORNO, servico: 'TikTok', pronto: 'Pronto TikTok' });
  assert.match(srv.redirect, /^http:\/\/127\.0\.0\.1:\d+\/callback\/$/);
  const u = new URL(tt.urlDeAutorizacaoTiktok({ clientKey: 'ck', redirect: srv.redirect, estado, desafio }));
  assert.equal(u.origin + u.pathname, 'https://www.tiktok.com/v2/auth/authorize/');
  assert.equal(u.searchParams.get('client_key'), 'ck');
  assert.equal(u.searchParams.get('scope'), 'user.info.basic,video.upload');
  assert.equal(u.searchParams.get('code_challenge'), desafio);
  assert.equal((await fetch(`${srv.redirect.replace('/callback/', '/')}?state=${estado}&code=x`)).status, 404, 'outro caminho não serve');
  assert.match(await (await fetch(`${srv.redirect}?state=${estado}&code=abc`)).text(), /Pronto TikTok/);
  assert.equal(await srv.codigo, 'abc');
  const f = tiktokFalso();
  const t = await tt.trocarCodigoTiktok({ clientKey: 'ck', clientSecret: 'cs', codigo: 'abc', redirect: srv.redirect, verificador, fetch: f.fetch });
  assert.equal(t.refreshToken, 'rt1'); assert.deepEqual(t.faltam, []);
  const corpo = new URLSearchParams(f.chamadas[0].corpo);
  assert.equal(corpo.get('code_verifier'), verificador); assert.equal(corpo.get('redirect_uri'), srv.redirect);
  // o TikTok troca o refresh token a cada renovação: o novo vai para aoRenovar (o cli grava no .env)
  const novos = [];
  const conta = await tt.contaAutorizada(tt.sessaoTiktok(config(), { fetch: f.fetch, aoRenovar: (x) => novos.push(x) }), { fetch: f.fetch });
  assert.equal(conta.nome, 'Diálogo Diário');
  assert.deepEqual(novos, ['rt2']);
});

test('tiktok: erros claros (credencial faltando, app errado, permissão vencida)', async () => {
  assert.throws(() => tt.sessaoTiktok({ clientKey: '', clientSecret: '', refreshToken: '' }), /TT_CLIENT_KEY/);
  assert.throws(() => tt.sessaoTiktok({ clientKey: 'ck', clientSecret: 'cs', refreshToken: '' }), /opção 21/);
  const f = tiktokFalso();
  await assert.rejects(tt.sessaoTiktok({ clientKey: 'outro', clientSecret: 'cs', refreshToken: 'rt1' }, { fetch: f.fetch })(), /não reconheceu o app/);
  await assert.rejects(tt.sessaoTiktok({ clientKey: 'ck', clientSecret: 'cs', refreshToken: 'velho' }, { fetch: f.fetch })(), /venceu ou foi retirada.*opção 21/);
  assert.match(tt.erroDoTiktok(401, { error: { code: 'scope_not_authorized' } }, 'X').message, /video\.upload/);
  assert.ok(tt.erroDoTiktok(403, { error: { code: 'spam_risk_too_many_pending_share' } }, 'X') instanceof tt.LimiteDoTiktok);
});

// ---------- envio ----------
test('tiktok: envia as partes em ordem, em pedaços, espera chegar ao app, grava o registro e não reenvia', async () => {
  const base = pastaVideo({ tamanho: (n) => 2500 + n });
  const f = tiktokFalso();
  const r = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: mudo, pedaco: 1000, umSo: 1200 });
  assert.equal(r.enviados.length, 4, 'sem --com-shorts vão só as partes');
  assert.deepEqual(Object.values(f.envios).map(e => e.si.video_size), [2501, 2502, 2503, 2504]);
  const e1 = f.envios.p1;
  assert.deepEqual([e1.si.chunk_size, e1.si.total_chunk_count], [1000, 2]);
  assert.deepEqual(e1.partes.map(b => b.length), [1000, 1501], 'o último pedaço leva a sobra');
  assert.ok(Buffer.concat(e1.partes).equals(fs.readFileSync(path.join(base, 'cena1', 'renders', 'parte-1.mp4'))));
  assert.deepEqual(f.ordem, ['p1', 'p2', 'p3', 'p4'], 'cada uma chega ao app antes de a próxima começar');
  // cada init só depois que a anterior chegou ao app
  const inits = f.chamadas.map((c, k) => [c, k]).filter(([c]) => c.url.endsWith('/inbox/video/init/')).map(([, k]) => k);
  const entregues = f.chamadas.map((c, k) => [c, k]).filter(([c]) => c.url.endsWith('/status/fetch/')).map(([, k]) => k);
  assert.ok(inits[1] > entregues[1]);
  const reg = JSON.parse(fs.readFileSync(path.join(base, 'tiktok.json'), 'utf8'));
  assert.equal(reg.enviados['parte-2.mp4'].publishId, 'p2');
  assert.equal(reg.enviados['parte-2.mp4'].situacao, 'SEND_TO_USER_INBOX');
  const leg = fs.readFileSync(path.join(base, 'tiktok-legendas.txt'), 'utf8');
  assert.match(leg, /===== 1\. parte-1\.mp4 \(enviado/);
  assert.ok(leg.indexOf('parte-1.mp4') < leg.indexOf('parte-4.mp4'));
  // de novo: nada vai
  const r2 = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: mudo });
  assert.equal(r2.enviados.length, 0);
  assert.equal(Object.keys(f.envios).length, 4);
  // --sim não chama o TikTok
  const n = f.chamadas.length;
  const s = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, comShorts: true, sim: true, fetch: f.fetch, log: mudo });
  assert.deepEqual(s.plano.map(e => e.chave), ['short-curiosidade.mp4', 'short-sem-titulo.mp4']);
  assert.equal(f.chamadas.length, n);
});

test('tiktok: limite de 5 rascunhos esperando para sem erro; a próxima vez manda o resto', async () => {
  const base = pastaVideo();
  const f = tiktokFalso({ limitePendentes: 5 });
  const linhas = [];
  const r = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, comShorts: true, fetch: f.fetch, esperar: semEsperar, log: (x) => linhas.push(x) });
  assert.equal(r.enviados.length, 5);
  assert.match(r.parou, /no máximo 5 rascunhos/);
  assert.ok(linhas.some(l => /só 5 rascunhos esperando/.test(l)), 'avisa antes de começar');
  const f2 = tiktokFalso();                                       // dia seguinte: o limite liberou
  const r2 = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, comShorts: true, fetch: f2.fetch, esperar: semEsperar, log: mudo });
  assert.deepEqual(r2.enviados.map(x => x.tipo), ['short']);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(base, 'tiktok.json'), 'utf8')).enviados).length, 6);
});

test('tiktok: internet cai no meio do pedaço, token vence e vídeo recusado', async () => {
  const base = pastaVideo({ partes: [1, 2], shorts: [], tamanho: () => 3000 });
  const f = tiktokFalso({ falharPut: 1000, tokenInvalidoUmaVez: true });
  const esperas = [];
  const r = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: async (ms) => esperas.push(ms), log: mudo, pedaco: 1000, umSo: 1000 });
  assert.equal(r.enviados.length, 2);
  assert.ok(f.falhou && esperas.length, 'tentou de novo o mesmo pedaço');
  assert.ok(Buffer.concat(f.envios.p1.partes).equals(Buffer.alloc(3000, 1)));
  assert.ok(f.refresh >= 2, 'renovou o token depois do access_token_invalid');
  // recusado pelo TikTok: erro com o motivo em português, e nada gravado como enviado além do registro do envio
  const base2 = pastaVideo({ partes: [1], shorts: [] });
  const g = tiktokFalso({ recusar: 'p1' });
  await assert.rejects(tt.enviarAoTiktok(base2, { config: config(), textoRoteiro: ROTEIRO, fetch: g.fetch, esperar: semEsperar, log: mudo }), /recusou parte-1\.mp4: duração recusada/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base2, 'tiktok.json'), 'utf8')).enviados, {}, 'recusado não conta como enviado');
});

// ---------- Mídias (pasta <video>/tiktok) ----------
function comMidias(base) {
  const md = path.join(base, 'tiktok');
  fs.mkdirSync(path.join(md, 'carrossel-licoes'), { recursive: true });
  fs.writeFileSync(path.join(md, 'antes-clipe.mp4'), Buffer.alloc(700, 7));
  fs.writeFileSync(path.join(md, 'antes-clipe.txt'), 'Amanhã: a história da mulher de Ló');
  fs.writeFileSync(path.join(md, 'cartao.png'), 'png');
  fs.writeFileSync(path.join(md, 'cartao.txt'), 'Título: Lembrai-vos\nDescrição: Lucas 17:32\nHashtags: #lucas');
  for (const f of ['10.jpg', '2.jpg', '1.jpg']) fs.writeFileSync(path.join(md, 'carrossel-licoes', f), f);
  fs.writeFileSync(path.join(md, 'carrossel-licoes', 'legenda.txt'), `Título: ${'x'.repeat(95)}\nDescrição: Arraste para ver.`);
  fs.writeFileSync(path.join(md, 'carrossel-licoes', 'notas.docx'), 'x');
  fs.writeFileSync(path.join(md, 'teaser.mp4'), Buffer.alloc(600, 6));
  fs.writeFileSync(path.join(md, '_MODELO-de-legenda.txt'), 'modelo');
  fs.mkdirSync(path.join(md, 'vazia'));
  fs.writeFileSync(path.join(md, 'planilha.xlsx'), 'x');
  return md;
}

test('tiktok mídias: texto do .txt com Título/Descrição/Hashtags (com ou sem acento, com BOM, ou só o texto)', () => {
  assert.deepEqual(tt.lerTextoDaMidia('Título: 3 lições\nDescrição:\nA mulher de Ló olhou.\nE virou sal.\nHashtags: #fe biblia'),
    { titulo: '3 lições', descricao: 'A mulher de Ló olhou.\nE virou sal.', hashtags: '#fe #biblia' });
  assert.deepEqual(tt.lerTextoDaMidia('\uFEFFtitulo: T\nlegenda: L'), { titulo: 'T', descricao: 'L', hashtags: '' });
  assert.deepEqual(tt.lerTextoDaMidia('Só um texto #x'), { titulo: null, descricao: 'Só um texto #x', hashtags: '' });
});

test('tiktok mídias: tudo / só partes / só mídias, na ordem (antes-, partes, resto), com legenda própria ou padrão', () => {
  const base = pastaVideo({ shorts: ['curiosidade'] });
  comMidias(base);
  const tudo = tt.listaParaTiktok(base, { config: config(), textoRoteiro: ROTEIRO });
  assert.deepEqual(tudo.lista.map(i => [i.chave, i.tipo]), [
    ['tiktok/antes-clipe.mp4', 'video'], ['parte-1.mp4', 'parte'], ['parte-2.mp4', 'parte'], ['parte-3.mp4', 'parte'], ['parte-4.mp4', 'parte'],
    ['tiktok/carrossel-licoes', 'carrossel'], ['tiktok/cartao.png', 'foto'], ['tiktok/teaser.mp4', 'video']]);
  const [clipe, , , , , carrossel, cartao, teaser] = tudo.lista;
  assert.match(clipe.legenda, /^Amanhã: a história da mulher de Ló\n\n#estudobiblico/, 'sem # no .txt: hashtags do canal no fim');
  assert.equal(cartao.titulo, 'Lembrai-vos');
  assert.equal(cartao.legenda, 'Lucas 17:32\n\n#lucas');
  assert.match(carrossel.legenda, /^Arraste para ver\.\n\n#estudobiblico/);
  assert.deepEqual(carrossel.fotos.map(f => path.basename(f)), ['1.jpg', '2.jpg', '10.jpg'], 'imagens na ordem do número');
  assert.match(teaser.legenda, /^A mulher de Ló não olhou por curiosidade\n\n#estudobiblico/, 'sem .txt: nome da história + hashtags');
  for (const p of [/vazia/, /planilha/, /notas\.docx/, /mais de 90/]) assert.ok(tudo.avisos.some(a => p.test(a)), String(p));
  assert.deepEqual(tt.listaParaTiktok(base, { config: config(), textoRoteiro: ROTEIRO, oque: 'partes' }).lista.map(i => i.tipo), ['parte', 'parte', 'parte', 'parte']);
  const so = tt.listaParaTiktok(base, { config: config(), textoRoteiro: ROTEIRO, oque: 'midias' });
  assert.deepEqual(so.lista.map(i => i.chave), ['tiktok/antes-clipe.mp4', 'tiktok/carrossel-licoes', 'tiktok/cartao.png', 'tiktok/teaser.mp4']);
  assert.ok(!so.avisos.some(a => /parte/i.test(a)), 'sem aviso de partes quando ficam de fora');
  assert.throws(() => tt.listaParaTiktok(base, { config: config(), oque: 'outra' }), /tudo, partes ou midias/);
  // só mídias num vídeo sem partes: funciona; pasta vazia: erro claro
  const div = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), 'divulgacao');
  fs.mkdirSync(path.join(div, 'tiktok'), { recursive: true });
  fs.writeFileSync(path.join(div, 'tiktok', 'teaser.mp4'), 'x');
  assert.equal(tt.listaParaTiktok(div, { config: config(), oque: 'midias' }).lista.length, 1);
  fs.rmSync(path.join(div, 'tiktok'), { recursive: true });
  assert.throws(() => tt.listaParaTiktok(div, { config: config(), oque: 'midias' }), /Nada em .*tiktok/);
  assert.throws(() => tt.listaParaTiktok(div, { config: config() }), /Nada para enviar/);
});

test('tiktok mídias: vídeos da pasta vão como rascunho na ordem; foto e carrossel ficam para o app, com aviso e o texto no arquivo', async () => {
  const base = pastaVideo({ shorts: [] });
  comMidias(base);
  const f = tiktokFalso();
  const linhas = [];
  const r = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, fetch: f.fetch, esperar: semEsperar, log: (x) => linhas.push(x) });
  assert.deepEqual(r.enviados.map(e => e.tipo), ['video', 'parte', 'parte', 'parte', 'parte', 'video']);
  assert.deepEqual(Object.values(f.envios).map(e => e.si.video_size), [700, 901, 902, 903, 904, 600]);
  assert.deepEqual(r.fotos.map(e => e.chave), ['tiktok/carrossel-licoes', 'tiktok/cartao.png']);
  assert.ok(linhas.some(l => /cartao\.png \(foto\): poste pelo app/.test(l)));
  const reg = JSON.parse(fs.readFileSync(path.join(base, 'tiktok.json'), 'utf8'));
  assert.equal(reg.enviados['tiktok/teaser.mp4'].publishId, 'p6');
  assert.ok(!reg.enviados['tiktok/cartao.png']);
  const leg = fs.readFileSync(path.join(base, 'tiktok-legendas.txt'), 'utf8');
  assert.match(leg, /===== 1\. tiktok\/antes-clipe\.mp4 \(enviado/);
  assert.match(leg, /===== 7\. tiktok\/cartao\.png \(foto\) =====\nTítulo: Lembrai-vos\n\nLucas 17:32/);
  assert.match(leg, /tiktok\/carrossel-licoes \(carrossel, 3 imagens\)/);
  // um clipe novo depois: com "só mídias" vai só ele
  fs.writeFileSync(path.join(base, 'tiktok', 'zz-novo.mp4'), Buffer.alloc(650, 5));
  const s = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, oque: 'midias', sim: true, fetch: f.fetch, log: mudo });
  assert.deepEqual(s.plano.map(e => e.chave), ['tiktok/zz-novo.mp4']);
  // só fotos faltando: nada a enviar (o projeto.cmd não pergunta)
  fs.rmSync(path.join(base, 'tiktok', 'zz-novo.mp4'));
  const n = await tt.enviarAoTiktok(base, { config: config(), textoRoteiro: ROTEIRO, oque: 'midias', sim: true, fetch: f.fetch, log: mudo });
  assert.ok(!n.plano && n.fotos.length === 2);
});

test('carrossel: a marca do canal entra no prompt do Canva (uma vez só)', () => {
  const p = tt.comMarca('Crie um carrossel para TikTok, 7 slides.');
  assert.ok(p.includes('@DialogoDiarioOficial') && /canto limpo/.test(p) && /SELO do canal/.test(p));
  assert.match(p, /fundo transparente/); assert.doesNotMatch(p, /azul/, 'o selo do carrossel vai sem o fundo azul');
  assert.equal(tt.comMarca(p), p);
  assert.equal(tt.comMarca('Slides com @DiálogoDiárioOficial e o selo embaixo.'), 'Slides com @DiálogoDiárioOficial e o selo embaixo.');
  assert.match(tt.comMarca('Slides com @DiálogoDiárioOficial embaixo.'), /SELO do canal/, 'com o @ mas sem o selo: acrescenta só o selo');
  assert.equal(tt.comMarca(''), '');
});

test('legendas sem envio: partes + texto do carrossel ainda sem imagens (o finalizar grava)', () => {
  const base = pastaVideo({ shorts: [] });
  fs.mkdirSync(path.join(base, 'tiktok', 'carrossel'), { recursive: true });
  fs.writeFileSync(path.join(base, 'tiktok', 'carrossel.txt'), 'Título: 3 lições\nDescrição:\nArraste para ver.\nHashtags: #biblia\n');
  const arq = tt.gravarLegendas(base, { config: config(), textoRoteiro: ROTEIRO });
  const t = fs.readFileSync(arq, 'utf8');
  assert.match(t, /1\. parte-1\.mp4/);
  assert.match(t, /carrossel \(carrossel, imagens ainda não colocadas\) =====\nTítulo: 3 lições/);
  // o envio continua deixando o carrossel vazio de fora
  const r = tt.listaParaTiktok(base, { config: config(), textoRoteiro: ROTEIRO });
  assert.ok(!r.lista.some(e => e.tipo === 'carrossel') && r.avisos.some(a => /não tem imagens/.test(a)));
  // pasta sem nada para postar: não grava
  assert.equal(tt.gravarLegendas(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), 'vazio'), { config: config() }), null);
});
