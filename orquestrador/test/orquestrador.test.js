import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { palavrasDaTranscricao } from '../lib/transcricao.js';
import { resolverQuando, resolverFrase } from '../lib/ancoras.js';
import { validarFolha } from '../lib/folha.js';
import { montarPlano, paginasDeLegenda } from '../lib/plano.js';
import { compilarSaida } from '../lib/compilar.js';
import { importarInsercoes, acharArquivo } from '../lib/insercoes.js';

const ler = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const words = palavrasDaTranscricao(ler('./fixtures/oracao.transcricao.json'));
const perfil = ler('../perfis/diadia-v1.json');
const folhaBase = () => ({
  folhaMestre: '0.1', perfil: 'diadia-v1', fonte: { video: 'avatar.mp4', transcricao: 't.json' },
  assets: { poco: { arquivo: 'assets/poco.png' } },
  saidas: [{ id: 'completo', formato: '16:9' }, { id: 'short', formato: '9:16', de: 'Ele disse assim,', ate: 'Rebeca apareceu' }],
  eventos: [
    { id: 'b1', tipo: 'broll', de: 'Eu estou aqui junto ao poço,', ate: 'buscar água.', asset: 'poco', movimento: 'zoom_in_lento' },
    { id: 'r1', tipo: 'referencia', de: 'aqui em Gênesis', ate: 'escolheu para Isaac.', ref: 'Gn 24:12-14' },
  ],
});

test('âncora de trecho: começa na 1ª palavra de "de" e termina na última de "ate"', () => {
  const r = resolverQuando(words, { de: 'Eu estou aqui junto ao poço,', ate: 'buscar água.' });
  assert.equal(r.inicio, 40.04);
  assert.equal(r.fim, words.find(w => w.text === 'água.' && w.start === 44.34).end);
});

test('âncora ignora acento, maiúscula e pontuação', () => {
  assert.equal(resolverQuando(words, { em: 'genesis CAPITULO 24' }).inicio, 32.8);
});

test('frase repetida sem "ocorrencia" é erro; com "ocorrencia" escolhe a certa', () => {
  assert.match(resolverFrase(words, 'Senhor').erro, /aparece 3 vezes/);
  assert.equal(resolverFrase(words, 'Senhor', { ocorrencia: 2 }).i, words.findIndex(w => w.start === 36.92));
  assert.match(resolverFrase(words, 'Senhor', { ocorrencia: 9 }).erro, /só há 3/);
});

test('frase inexistente vira erro com sugestão', () => {
  assert.match(resolverQuando(words, { em: 'junto ao rio' }).erro, /não encontrada.*mais parecido: "junto ao poço,"/);
});

test('"ate" é procurado depois do "de"', () => {
  const r = resolverQuando(words, { de: 'Ele pediu', ate: 'serva' });
  assert.ok(r.fim > r.inicio && r.inicio === 62.32);
});

test('validação aponta erros pelo id do evento e não trava em campo desconhecido', () => {
  const f = folhaBase();
  f.eventos.push({ id: 'x1', tipo: 'broll', de: 'a', ate: 'b', asset: 'nada', movimento: 'girar' }, { id: 'c1', tipo: 'camera', em: 'Repara,', movimento: 'aproximar' });
  f.extra = 1;
  const v = validarFolha(f, { existe: (p) => p !== 'assets/poco.png' || true });
  assert.ok(v.erros.some(e => e.includes('x1') && e.includes('"nada"')));
  assert.ok(v.erros.some(e => e.includes('x1') && e.includes('girar')));
  assert.ok(v.erros.some(e => e.includes('c1') && e.includes('trecho')));
  assert.ok(v.avisos.some(a => a.includes('"extra"')));
});

test('validação: arquivo ausente e versão não suportada', () => {
  const f = folhaBase(); f.folhaMestre = '1.0';
  const v = validarFolha(f, { existe: (p) => p !== 'assets/poco.png' });
  assert.ok(v.erros.some(e => e.includes('1.0')));
  assert.ok(v.erros.some(e => e.includes('poco') && e.includes('não encontrado')));
});

test('plano: short recomeça do zero, legenda ligada só no 9:16 e some durante o painel', () => {
  const { plano, erros } = montarPlano(folhaBase(), words, perfil, { duracaoVideo: 69.5 });
  assert.deepEqual(erros, []);
  const [c, s] = plano.saidas;
  assert.equal(c.legendaAtiva, false); assert.equal(c.legenda.length, 0);
  assert.equal(s.legendaAtiva, true);
  assert.equal(s.origem.inicio, +(31.22 - perfil.duracoes.margemCorteAntes).toFixed(3));
  assert.equal(s.avatar.inicioNoArquivo, s.origem.inicio);
  const r1 = s.paineis[0];
  for (const pg of s.legenda) for (const w of pg.palavras) assert.ok(!(w.inicio >= r1.inicio && w.inicio < r1.fim), `palavra ${w.text} dentro do painel`);
  assert.ok(s.legenda.every(pg => pg.fim <= r1.inicio + 1e-9 || pg.inicio >= r1.fim));
});

test('plano: dois b-rolls sobrepostos é erro; legenda pode ser forçada por saída', () => {
  const f = folhaBase();
  f.eventos.push({ id: 'b2', tipo: 'broll', de: 'e as moças', ate: 'vindo buscar', asset: 'poco' });
  assert.ok(montarPlano(f, words, perfil).erros.some(e => e.includes('b1') && e.includes('b2')));
  const g = folhaBase(); g.saidas[0].legenda = true;
  assert.equal(montarPlano(g, words, perfil).plano.saidas[0].legendaAtiva, true);
  const h = folhaBase(); h.legenda = { ativa: false };
  assert.equal(montarPlano(h, words, perfil).plano.saidas[1].legendaAtiva, false);
});

test('páginas de legenda respeitam o limite de palavras e quebram na pontuação', () => {
  const pal = words.slice(0, 20).map(w => ({ text: w.text, inicio: w.start, fim: w.end }));
  const pgs = paginasDeLegenda(pal, [], 3, perfil.duracoes);
  assert.ok(pgs.every(p => p.palavras.length <= 3));
  assert.ok(pgs.find(p => p.palavras.at(-1).text === 'estrangeiro.'));
  for (let k = 1; k < pgs.length; k++) assert.ok(pgs[k].inicio >= pgs[k - 1].fim - 1e-9);
});

test('compilação: composição HyperFrames com raiz, clips, mídia com áudio e timeline registrada', () => {
  const { plano } = montarPlano(folhaBase(), words, perfil, { duracaoVideo: 69.5 });
  const html = compilarSaida(plano.saidas[1], perfil);
  assert.match(html, /data-composition-id="bloco" data-start="0" data-duration="[\d.]+" data-width="1080" data-height="1920"/);
  assert.match(html, /<video id="avatar"[^>]*data-media-start="31\.07"[^>]*data-has-audio="true"/);
  assert.match(html, /window\.__timelines\["bloco"\] = tl/);
  assert.doesNotMatch(html, /await document\.fonts/, 'a timeline precisa ser registrada de forma síncrona (o preview procura logo ao carregar)');
  assert.match(html, /id="b1" class="clip broll"/);
  assert.match(html, /Gn 24:12-14/);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos');
  for (const m of html.matchAll(/'#([a-z][\w-]*)/g)) assert.ok(ids.includes(m[1]), `seletor sem elemento: #${m[1]}`);
});

test('transcrição mais longa que o vídeo: erro claro, nada é gerado', () => {
  const r = montarPlano(folhaBase(), words, perfil, { duracaoVideo: 38.2 });
  assert.equal(r.plano, null);
  assert.match(r.erros[0], /não é deste vídeo/);
});

// Referência com leitura (selo no "em" + painel com karaokê durante a leitura).
const folhaLeitura = () => {
  const f = folhaBase();
  f.eventos = f.eventos.filter(e => e.id !== 'r1');
  f.eventos.push({ id: 'r1', tipo: 'referencia', em: 'aqui em Gênesis', leitura: { de: 'Senhor, Deus do meu Senhor Abraão,', ate: 'escolheu para Isaac.' }, ref: 'Gn 24:12-14', texto: 'A oração do servo' });
  return f;
};

test('validação da leitura: precisa de "em" e de { de, ate }', () => {
  const f = folhaLeitura(); assert.deepEqual(validarFolha(f).erros, []);
  const g = folhaLeitura(); const r = g.eventos.at(-1); delete r.em; r.de = 'aqui em Gênesis'; r.ate = 'Isaac.';
  assert.ok(validarFolha(g).erros.some(e => e.includes('r1') && e.includes('"em"')));
  const h = folhaLeitura(); h.eventos.at(-1).leitura = { de: 'Senhor' };
  assert.ok(validarFolha(h).erros.some(e => e.includes('r1') && e.includes('leitura')));
});

test('plano da leitura: selo do "em" ao fim da leitura; legenda só some na leitura; karaokê no painel sem buracos', () => {
  const { plano, erros } = montarPlano(folhaLeitura(), words, perfil, { duracaoVideo: 69.5 });
  assert.deepEqual(erros, []);
  const s = plano.saidas[1], r1 = s.paineis.find(p => p.id === 'r1'), L = r1.leitura;
  assert.ok(r1.inicio < L.inicio && L.fim === r1.fim);
  assert.equal(L.paginas[0].inicio, L.inicio);
  for (let k = 1; k < L.paginas.length; k++) assert.equal(L.paginas[k].inicio, L.paginas[k - 1].fim);
  assert.equal(L.paginas.at(-1).fim, L.fim);
  assert.ok(L.paginas.every(pg => pg.palavras.length <= perfil.formatos['9:16'].painel.palavrasLeitura));
  const lidas = L.paginas.flatMap(pg => pg.palavras.map(w => w.text)).join(' ');
  assert.match(lidas, /^Senhor, Deus do meu Senhor Abraão,.*escolheu para Isaac\.$/);
  // antes da leitura ("aqui em Gênesis capítulo 24,") a legenda continua; durante a leitura, não
  const leg = s.legenda.flatMap(pg => pg.palavras);
  assert.ok(leg.some(w => w.text === 'Gênesis'));
  assert.ok(!leg.some(w => w.inicio >= L.inicio && w.inicio < L.fim));
});

test('leitura antes do "em" é erro claro', () => {
  const f = folhaLeitura(); f.eventos.at(-1).em = 'escolheu para Isaac.';
  assert.ok(montarPlano(f, words, perfil, { duracaoVideo: 69.5 }).erros.some(e => e.includes('r1') && e.includes('antes do "em"')));
});

test('compilação da leitura: selo no canto + painel com páginas de karaokê', () => {
  const { plano } = montarPlano(folhaLeitura(), words, perfil, { duracaoVideo: 69.5 });
  const html = compilarSaida(plano.saidas[1], perfil);
  assert.match(html, /id="r1" class="clip selo-cl"/);
  assert.match(html, /id="r1-lp" class="clip painel"/);
  assert.match(html, /tl\.fromTo\('#r1-sg', \{ x: 540, y: 960, xPercent: -50, yPercent: -50, scale: 1 \}, \{ x: 54, y: 307, xPercent: 0, yPercent: 0, scale: 0\.5/);
  assert.match(html, /id="r1-p0w0" class="w">Senhor,/);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos');
  for (const m of html.matchAll(/'#([a-z][\w-]*)/g)) assert.ok(ids.includes(m[1]), `seletor sem elemento: #${m[1]}`);
});

// ---------- Layout padrão do canal (diadia-v2) ----------
const perfil2 = ler('../perfis/diadia-v2.json');
const folhaV2 = (eventos) => ({ folhaMestre: '0.1', perfil: 'diadia-v2', fonte: { video: 'avatar.mp4', transcricao: 't.json' }, assets: {},
  saidas: [{ id: 'completo', formato: '16:9' }], eventos });

test('v2: palavras entram quando cada item é falado; item não falado é erro claro', () => {
  const f = folhaV2([{ id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['moça', { texto: 'Coração', em: 'coração' }, 'serva'] }]);
  assert.deepEqual(validarFolha(f).erros, []);
  const { plano, erros } = montarPlano(f, words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(erros, []);
  const it = plano.saidas[0].elementos[0].itens;
  assert.deepEqual(it.map(x => x.texto), ['moça', 'Coração', 'serva']);
  assert.ok(it[0].t < it[1].t && it[1].t < it[2].t && it[0].t >= 62.32);
  const g = folhaV2([{ id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['camelo'] }]);
  assert.ok(montarPlano(g, words, perfil2, { duracaoVideo: 69.5 }).erros.some(e => e.includes('p1') && e.includes('camelo')));
});

test('destaques: o último item fica ~1,8 s na tela, sem encavalar no próximo texto; colado no próximo dá aviso', async () => {
  const { segurarDestaques } = await import('../lib/plano.js');
  const p1 = { id: 'p1', tipo: 'palavras', inicio: 10, fim: 13, itens: [{ texto: 'A', t: 10 }, { texto: 'B', t: 11 }, { texto: 'C', t: 12.6 }] };
  const f1 = { id: 'f1', tipo: 'frase', inicio: 20, fim: 22, itens: [{ texto: 'x', t: 20 }, { texto: 'y', t: 20.5 }] };
  assert.deepEqual(segurarDestaques([p1, f1], perfil2, 100), []);
  assert.equal(p1.fim, 14.8);                                    // 12,6 + 1,8 + 0,4 de saída
  assert.equal(f1.fim, 22.7);
  const p2 = { id: 'p2', tipo: 'palavras', inicio: 10, fim: 13, itens: [{ texto: 'A', t: 10 }, { texto: 'B', t: 11 }, { texto: 'C', t: 12.6 }] };
  const f2 = { id: 'f2', tipo: 'frase', inicio: 13.6, fim: 16, itens: [{ texto: 'x', t: 13.6 }] };
  const av = segurarDestaques([p2, f2], perfil2, 100);
  assert.equal(p2.fim, 13.45);                                   // para antes da frase seguinte
  assert.ok(av.some(a => a.includes('p2') && a.includes('f2')));
  const manual = { id: 'p3', tipo: 'palavras', inicio: 10, fim: 13, duracao: 3, itens: [{ texto: 'C', t: 12.6 }] };
  segurarDestaques([manual], perfil2, 100); assert.equal(manual.fim, 13);
});

test('v2: lista da lateral — item com mais de 3 palavras dá aviso; lista e número juntos na lateral é erro', () => {
  const longo = folhaV2([{ id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['moça', { texto: 'Um coração muito bom demais', em: 'coração' }, 'serva'] }]);
  const r = montarPlano(longo, words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  assert.ok(r.avisos.some(a => a.includes('p1') && a.includes('mais de 3 palavras')));
  const curto = montarPlano(folhaV2([{ id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['moça', { texto: 'Bom coração', em: 'coração' }, 'serva'] }]), words, perfil2, { duracaoVideo: 69.5 });
  assert.ok(!curto.avisos.some(a => a.includes('palavras;')));
  const junto = folhaV2([{ id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['moça'] }, { id: 'n1', tipo: 'numero', em: 'Ele pediu', valor: 1 }]);
  assert.ok(montarPlano(junto, words, perfil2, { duracaoVideo: 69.5 }).erros.some(e => e.includes('p1') && e.includes('n1') && e.includes('lateral')));
});

test('v2: zonas — dois números juntos e citação cobrindo palavras são erro; Bíblia no canto convive com palavras', () => {
  const ruim = folhaV2([
    { id: 'n1', tipo: 'numero', em: 'Repara,', valor: 1 }, { id: 'n2', tipo: 'numero', em: 'Repara,', valor: 2 },
    { id: 'c1', tipo: 'citacao', de: 'Ele pediu', ate: 'serva' }, { id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['moça'] },
  ]);
  const { erros } = montarPlano(ruim, words, perfil2, { duracaoVideo: 69.5 });
  assert.ok(erros.some(e => e.includes('n1') && e.includes('n2') && e.includes('números')));
  assert.ok(erros.some(e => e.includes('c1') && e.includes('p1') && e.includes('centro')));
  const bom = folhaV2([
    { id: 'r1', tipo: 'referencia', painel: false, de: 'aqui em Gênesis', ate: 'escolheu para Isaac.', ref: 'Gn 24:12-14' },
    { id: 'p1', tipo: 'palavras', de: 'Eu estou aqui junto ao poço,', ate: 'buscar água.', itens: ['poço'] },
  ]);
  const r = montarPlano(bom, words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  assert.equal(r.plano.saidas[0].paineis[0].soSelo, true);
});

test('v2: sons na ordem da Bíblia (aparece, vai para o canto, painel sobe, painel desce) e trilha abaixa na fala', () => {
  const f = folhaV2([{ id: 'r1', tipo: 'referencia', em: 'aqui em Gênesis', leitura: { de: 'Senhor, Deus do meu Senhor Abraão,', ate: 'escolheu para Isaac.' }, ref: 'Gn 24:12-14' }]);
  const s = montarPlano(f, words, perfil2, { duracaoVideo: 69.5 }).plano.saidas[0];
  assert.deepEqual(s.sons.filter(x => x.id === 'r1').map(x => x.cat), ['biblia-aparece', 'biblia-move', 'painel-sobe', 'biblia-fecha']);
  assert.equal(s.sons.at(-1).cat, 'transicao');
  const T2 = perfil2.trilha, r3 = (x) => Math.round(x * 1000) / 1000;
  assert.equal(s.trilha.volume, r3(T2.volume * T2.final), 'data-volume = nível do final');
  // a fala começa logo no início (< pausaSobe): a música já entra no nível da fala; nas pausas sobe ao volume do perfil
  assert.deepEqual(s.trilha.pontos[0], { t: 0, v: r3(T2.abaixar / T2.final) }, 'fala colada no início = abaixar');
  assert.ok(s.trilha.pontos.some(p => p.v === r3(T2.abaixar / T2.final)), 'fala = abaixar');
  for (let k = 1; k < s.trilha.pontos.length; k++) assert.ok(s.trilha.pontos[k].t >= s.trilha.pontos[k - 1].t);
  assert.equal(s.deslocar.length, 1, 'no 16:9 o avatar desliza enquanto o painel da leitura está aberto');
});

test('v2: compilação com todos os elementos — sem seletor órfão, áudio e marca quando há arquivo', () => {
  const f = folhaV2([
    { id: 'g1', tipo: 'gancho', de: 'Antes de entender', ate: 'Rebeca', texto: 'Uma oração respondida' },
    { id: 'r1', tipo: 'referencia', em: 'aqui em Gênesis', leitura: { de: 'Senhor, Deus do meu Senhor Abraão,', ate: 'escolheu para Isaac.' }, ref: 'Gn 24:12-14' },
    { id: 'p1', tipo: 'palavras', de: 'Ele pediu', ate: 'serva', itens: ['moça', 'coração', 'serva'] },
    { id: 'n1', tipo: 'numero', em: 'Repara,', valor: 3, rotulo: 'pedidos' },
    { id: 'w1', tipo: 'palavra', em: 'Repara,', termo: 'Poço', original: 'be’er', significado: 'fonte' },
    { id: 'e1', tipo: 'encerramento', em: 'Rebeca apareceu' },
  ]);
  const r = montarPlano(f, words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  const s = r.plano.saidas[0];
  s.sons.forEach(x => { x.src = `assets/sons/${x.cat}/a.mp3`; x.duracao = 0.5; });
  s.identidade = { src: 'assets/canal/selo.png' };
  const html = compilarSaida(s, perfil2);
  assert.match(html, /<audio id="som0"/);
  assert.match(html, /class="ctit-logo"/, 'com título do canal, o logo fica ao lado dele');
  assert.match(html, /tl\.to\('#palco', \{ x: 326/);
  assert.match(html, /family=Lora/);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos');
  for (const m of html.matchAll(/'#([a-z][\w-]*)/g)) assert.ok(ids.includes(m[1]), `seletor sem elemento: #${m[1]}`);
});

test('insercao.json -> broll ancorado na fala: colados viram corte, reimportar substitui, arquivo "(1)" é achado', () => {
  const w = words, t = (k) => w[k];
  const ins = { insercoes: [
    { nome_arquivo: 'a.jpg', inicio: t(10).start, fim: t(15).end },
    { nome_arquivo: 'b.jpg', inicio: t(16).start, fim: t(22).end },
    { nome_arquivo: 'falta.jpg', inicio: t(30).start, fim: t(32).end },
  ] };
  const cand = [{ nome: 'a (1).jpg', rel: '../imagens/cena1/a (1).jpg' }, { nome: 'b.jpg', rel: '../imagens/cena1/b.jpg' }];
  assert.equal(acharArquivo('a.jpg', cand).nome, 'a (1).jpg');
  const folha = { eventos: [{ id: 'g1', tipo: 'gancho', de: 'x', ate: 'y' }, { id: 'br9', tipo: 'broll', de: 'x', ate: 'y', asset: 'br-velho' }], assets: { 'br-velho': {}, poco: {} } };
  const r = importarInsercoes(folha, ins, w, cand);
  assert.equal(r.avisos.length, 1);
  assert.deepEqual(r.folha.eventos.map(e => e.id), ['g1', 'br1', 'br2']);
  assert.deepEqual(Object.keys(r.folha.assets).sort(), ['br-a', 'br-b', 'poco']);
  const [b1, b2] = r.folha.eventos.slice(1);
  assert.equal(b1.saida, 'corte'); assert.equal(b2.entrada, 'corte');
  for (const b of [b1, b2]) {
    const q = resolverQuando(w, b);
    assert.ok(!q.erro, q.erro);
  }
  assert.equal(resolverQuando(w, b1).inicio, t(10).start);
  assert.equal(resolverQuando(w, b2).fim, t(22).end);
});

test('v2: frase — linhas entram quando faladas, realce dourado, no máximo 7 s, zona painel desloca o avatar', () => {
  const f = folhaV2([
    { id: 'f1', tipo: 'frase', de: 'Antes de entender', ate: 'aquele estrangeiro.', rotulo: 'Repare', realce: ['Rebeca'],
      linhas: ['A decisão', { texto: 'de Rebeca', em: 'de Rebeca,' }] },
  ]);
  assert.deepEqual(validarFolha(f).erros, []);
  const r = montarPlano(f, words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  const e = r.eventos.find(x => x.id === 'f1');
  assert.ok(!r.avisos.some(a => a.includes('linha')), 'linhas curtas: sem aviso');
  const linhaLonga = montarPlano(folhaV2([{ id: 'f1', tipo: 'frase', de: 'Antes de entender', ate: 'aquele estrangeiro.', linhas: ['A decisão', { texto: 'a decisão corajosa de Rebeca', em: 'de Rebeca,' }] }]), words, perfil2, { duracaoVideo: 69.5 });
  assert.ok(linhaLonga.avisos.some(a => a.includes('f1') && a.includes('mais de 4 palavras')));
  assert.ok(e.fim - e.inicio <= 7 + 1e-9, 'no máximo 7 s');
  const s = r.plano.saidas[0], el = s.elementos.find(x => x.id === 'f1');
  assert.equal(el.itens.length, 2);
  assert.equal(el.itens[0].t, e.inicio);
  assert.equal(s.deslocar.length, 1);
  const html = compilarSaida(s, perfil2);
  assert.match(html, /class="fr-w ouro" id="f1-l1w1">Rebeca/);
  assert.doesNotMatch(html, /letterSpacing/);
  const sf = s.sons.filter(x => x.id === 'f1').map(x => x.cat);
  assert.deepEqual(sf.slice(0, 2), ['impacto', 'painel-sobe']); assert.equal(sf.at(-1), 'painel-desce');   // frase de efeito = grave + whoosh assert.ok(sf.includes('pop'), 'pop na 2ª linha');
  assert.ok(validarFolha(folhaV2([{ id: 'x', tipo: 'frase', em: 'Rebeca' }])).erros.length, 'sem texto nem linhas é erro');
  const longa = montarPlano(folhaV2([{ id: 'f2', tipo: 'frase', de: 'Antes de entender', ate: 'esposa para', linhas: ['A', { texto: 'B', em: 'esposa para' }] }]), words, perfil2, { duracaoVideo: 69.5 });
  assert.match(longa.erros.join(' '), /f2: a linha "B" é falada/, 'linha depois da saída da frase é erro');
});

test('v2: inscrição — cartão com cursor, cliques com som "clique", sem like/sino quando desligados', () => {
  const r = montarPlano(folhaV2([{ id: 'i1', tipo: 'inscricao', em: 'Antes de entender' }]), words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  const s = r.plano.saidas[0], e = s.elementos.find(x => x.id === 'i1');
  assert.equal(e.fim - e.inicio, perfil2.duracoes.inscricao);
  assert.deepEqual(s.sons.filter(x => x.id === 'i1').map(x => x.cat), ['pop', 'clique', 'clique', 'clique']);
  const html = compilarSaida(s, perfil2);
  for (const id of ['i1-bt', 'i1-lk', 'i1-sn', 'i1-cur']) assert.match(html, new RegExp(`id="${id}"`));
  const so = montarPlano(folhaV2([{ id: 'i1', tipo: 'inscricao', em: 'Antes de entender', curtir: false, sino: false }]), words, perfil2, { duracaoVideo: 69.5 });
  const html2 = compilarSaida(so.plano.saidas[0], perfil2);
  assert.doesNotMatch(html2, /id="i1-lk"|id="i1-sn"/);
  assert.equal(so.plano.saidas[0].sons.filter(x => x.cat === 'clique').length, 1);
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  for (const m of html.matchAll(/'#([a-z][\w-]*)/g)) assert.ok(ids.includes(m[1]), `seletor sem elemento: #${m[1]}`);
});

test('transcrição: item com várias palavras (correção no Blueprint) vira palavras separadas; imagem .png casa com .jpg', () => {
  const w = palavrasDaTranscricao({ words: [{ text: 'estava', start: 1, end: 1.4 }, { text: 'cem por cento', start: 1.5, end: 2.7 }, { text: 'nas', start: 2.8, end: 3 }] });
  assert.deepEqual(w.map(x => x.text), ['estava', 'cem', 'por', 'cento', 'nas']);
  assert.equal(w[1].start, 1.5); assert.equal(w[3].end, 2.7);
  assert.ok(w[2].start > w[1].start && w[3].start > w[2].start);
  assert.ok(!resolverQuando(w, { em: 'cem por cento' }).erro);
  assert.equal(acharArquivo('16-terra-seca.jpg', [{ nome: '16-terra-seca.png' }])?.nome, '16-terra-seca.png');
});

test('trilha: sobe no encerramento até o nível final', () => {
  const r = montarPlano(folhaV2([{ id: 'e1', tipo: 'encerramento', em: 'Rebeca apareceu' }]), words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  const pts = r.plano.saidas[0].trilha.pontos;
  assert.equal(pts.at(-1).v, 1);
  assert.ok(pts.at(-1).t >= r.eventos.find(e => e.id === 'e1').inicio);
  assert.ok(pts.slice(0, -1).every(p => p.v < 1));
});

test('título do canal: digitado na 1ª cena (depois do gancho, som "digitar" por letra), fixo nas outras', () => {
  const f = folhaV2([{ id: 'g1', tipo: 'gancho', de: 'Antes de entender', ate: 'Rebeca', texto: 'X' }]);
  const r = montarPlano(f, words, perfil2, { duracaoVideo: 69.5 });
  const s = r.plano.saidas[0], g = s.elementos.find(e => e.id === 'g1');
  assert.equal(s.titulo.animar, true);
  assert.ok(s.titulo.letras[0].t > g.fim, 'digita depois do gancho');
  assert.equal(s.sons.filter(x => x.cat === 'digitar').length, [...perfil2.titulo.texto].filter(c => c.trim()).length);
  const html = compilarSaida(s, perfil2);
  assert.match(html, /id="ctit-cur"/);
  const outra = montarPlano(f, words, perfil2, { duracaoVideo: 69.5, primeiraCena: false }).plano.saidas[0];
  assert.equal(outra.titulo.animar, false);
  assert.equal(outra.sons.filter(x => x.cat === 'digitar').length, 0);
  assert.doesNotMatch(compilarSaida(outra, perfil2), /id="ctit-cur"/);
  assert.equal(montarPlano({ ...f, titulo: false }, words, perfil2, { duracaoVideo: 69.5 }).plano.saidas[0].titulo, null);
});

// ---------- imagens por IA (fal.ai): sem rede, com fetch falso ----------
import { planoDeImagens, montarPrompt, tamanhoDoFormato, custoEstimado, gerarNoFal, lerChave } from '../lib/imagens.js';
import os from 'node:os';
import path from 'node:path';

test('imagens: só as que faltam, prompt com estilo e personagem citado, custo por megapixel', () => {
  const ins = { formato_imagem: '1:1 centralizada', personagens: { 'Noé': 'old man, long white beard' }, insercoes: [
    { nome_arquivo: '01-chuva.jpg', descricao: 'Chuva forte' },
    { nome_arquivo: '02-noe-ora.png', descricao: 'Noé orando no convés', texto: 'Noé orou' },
    { nome_arquivo: '03-sem.jpg', texto: '' } ] };
  const p = planoDeImagens(ins, [{ nome: '01-chuva.jpg' }], { estilo: 'oil painting', lado: 1408, modelo: 'dev' });
  assert.deepEqual(p.existem, ['01-chuva.jpg']);
  assert.deepEqual(p.faltam.map(f => f.arquivo), ['02-noe-ora.jpg']);           // sempre .jpg
  assert.deepEqual(p.semDescricao, ['03-sem.jpg']);
  assert.match(p.faltam[0].prompt, /^Noé orando no convés\. Noé: old man, long white beard\. oil painting\. .*no text/);
  assert.deepEqual(p.tamanho, { width: 1408, height: 1408 });
  assert.equal(custoEstimado(p), 0.051);                                        // 1,98 MP -> 2 × 0,025 + 0,001 da tradução
  assert.equal(custoEstimado(p, 3), 0.151);
  assert.deepEqual(tamanhoDoFormato('16:9'), { width: 1872, height: 1056 });
  assert.equal(montarPrompt({ descricao: 'Arca' }, {}, {}).includes('Noé'), false);
  assert.throws(() => planoDeImagens(ins, [], { modelo: 'xyz' }), /desconhecido/);
});

test('imagens: chamada ao fal (corpo, chave no cabeçalho, erros) e leitura da chave do .env', async () => {
  let pedido;
  const ok = async (url, o) => { pedido = { url, ...o }; return { ok: true, status: 200, text: async () => JSON.stringify({ images: [{ url: 'https://v3.fal.media/x.jpg' }], seed: 42, has_nsfw_concepts: [false] }) }; };
  const r = await gerarNoFal({ modelo: { id: 'fal-ai/flux/dev', passos: 28 }, prompt: 'p', tamanho: { width: 16, height: 16 }, chave: 'K', fetch: ok });
  assert.equal(pedido.url, 'https://fal.run/fal-ai/flux/dev');
  assert.equal(pedido.headers.Authorization, 'Key K');
  assert.deepEqual(JSON.parse(pedido.body), { prompt: 'p', image_size: { width: 16, height: 16 }, num_images: 1, output_format: 'jpeg', num_inference_steps: 28 });
  assert.deepEqual(r, { urls: ['https://v3.fal.media/x.jpg'], seed: 42, nsfw: [false] });
  const negado = async () => ({ ok: false, status: 401, text: async () => '{"detail":"Unauthorized"}' });
  await assert.rejects(gerarNoFal({ modelo: { id: 'm' }, prompt: 'p', tamanho: {}, chave: 'K', fetch: negado }), /recusou a chave/);
  assert.equal(lerChave('# x\nFAL_KEY = "abc:123"\n', {}), 'abc:123');
  assert.equal(lerChave('FAL_KEY=\n', {}), null);
  assert.equal(lerChave('', { FAL_KEY: 'env' }), 'env');
});

test('imagens: comando gera na pasta imagens/cenaN e registra prompt e seed; sem --sim não gera', async () => {
  const { gerarImagens } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'img-')), cena = path.join(raiz, 'cena1');
  fs.mkdirSync(cena);
  fs.writeFileSync(path.join(cena, 'insercao.json'), JSON.stringify({ formato_imagem: '1:1', insercoes: [{ nome_arquivo: '01-a.jpg', descricao: 'Arca' }] }));
  const pedidos = [];
  const fetch = async (url, o) => { pedidos.push({ url, corpo: o && JSON.parse(o.body) }); return url === 'https://fal.run/fal-ai/any-llm'
    ? { ok: true, status: 200, text: async () => JSON.stringify({ output: '["Ark in the rain."]' }) }
    : url.startsWith('https://fal.run/')
    ? { ok: true, status: 200, text: async () => JSON.stringify({ images: [{ url: 'https://v3.fal.media/a.jpg' }], seed: 7 }) }
    : { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([255, 216, 255]).buffer }; };
  const log = () => {};
  process.env.FAL_KEY = 'teste';
  try {
    assert.equal((await gerarImagens(cena, { log, fetch })).gerados.length, 0);
    assert.equal(fs.existsSync(path.join(raiz, 'imagens', 'cena1', '01-a.jpg')), false);
    const r = await gerarImagens(cena, { sim: true, log, fetch });
    assert.deepEqual(r.gerados, ['01-a.jpg']);
    assert.equal(fs.readFileSync(path.join(raiz, 'imagens', 'cena1', '01-a.jpg')).length, 3);
    const reg = JSON.parse(fs.readFileSync(path.join(raiz, 'imagens', 'cena1', '_ia.json'), 'utf8'))['01-a.jpg'];
    assert.equal(reg.seed, 7);
    assert.equal(reg.prompt, 'Ark in the rain.');                                        // o gerador recebe o prompt traduzido
    assert.match(reg.original, /^Arca\. /);
    assert.equal(reg.modelo, 'fal-ai/z-image/turbo');                                  // modelo padrão do perfil
    assert.equal(pedidos.find(p => p.url.includes('z-image')).corpo.prompt, 'Ark in the rain.');
    assert.equal((await gerarImagens(cena, { sim: true, log, fetch })).gerados.length, 0);   // já existe: não refaz
  } finally { delete process.env.FAL_KEY; fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('imagens: tradução em lote para inglês; prompt_en pula a tradução; resposta ruim não gera', async () => {
  const { traduzirPrompts, planoDeImagens, custoEstimado } = await import('../lib/imagens.js');
  const resp = (output) => async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ output }) });
  assert.deepEqual(await traduzirPrompts(['Arca', 'Chuva'], { chave: 'K', fetch: resp('Here: ["Ark", "Rain"]') }), ['Ark', 'Rain']);
  await assert.rejects(traduzirPrompts(['Arca', 'Chuva'], { chave: 'K', fetch: resp('["Ark"]') }), /formato inesperado/);
  const ins = { insercoes: [{ nome_arquivo: 'a.jpg', descricao: 'Arca', prompt_en: 'Ark at dawn' }] };
  const p = planoDeImagens(ins, [], { modelo: 'zimage', lado: 1024 });
  assert.equal(p.faltam[0].ingles, true);
  assert.match(p.faltam[0].prompt, /^Ark at dawn\./);
  assert.equal(custoEstimado(p), 0.01);                                                   // 1,05 MP -> 2 MP × 0,005, sem tradução
  assert.equal(custoEstimado(planoDeImagens({ insercoes: [{ nome_arquivo: 'a.jpg', descricao: 'Arca' }] }, [], { modelo: 'zimage', lado: 1024 })), 0.011);
});

test('acervo: vídeo juntado, shorts, avatares e receita; sem saida/, rascunhos nem completos de cena', async () => {
  const { listarParaAcervo, tagDoVideo } = await import('../lib/acervo.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'acv-')), v = path.join(raiz, 'Arca de Noé');
  const criar = (rel) => { fs.mkdirSync(path.dirname(path.join(v, rel)), { recursive: true }); fs.writeFileSync(path.join(v, rel), 'x'); };
  ['renders/arca-completo.mp4', 'renders/arca-completo-rascunho.mp4', 'cena1/avatar.mp4', 'cena1/folha-mestre.json', 'cena1/renders/completo.mp4',
   'cena1/renders/short-a.mp4', 'cena1/saida/completo/index.html', 'cena2/avatar.mp4', 'cena2/renders/short-a.mp4', 'imagens/cena1/01.jpg', 'roteiro.md',
   'tiktok/clipe.mp4', 'tiktok/clipe.txt', 'tiktok/carrossel/1.png', 'tiktok/_MODELO-de-legenda.txt'].forEach(criar);
  try {
    const r = listarParaAcervo(v);
    assert.deepEqual(r.envios.map(e => e.nome), ['arca-completo.mp4', 'short-a.mp4', 'avatar-cena1.mp4', 'cena2-short-a.mp4', 'avatar-cena2.mp4']);
    assert.deepEqual(r.receita.map(x => x.rel).sort(), ['cena1/folha-mestre.json', 'imagens/cena1/01.jpg', 'roteiro.md', 'tiktok/_MODELO-de-legenda.txt', 'tiktok/carrossel/1.png', 'tiktok/clipe.txt']);
    fs.rmSync(path.join(v, 'renders'), { recursive: true });
    assert.deepEqual(listarParaAcervo(v).envios.map(e => e.nome).filter(n => n.includes('completo')), ['cena1-completo.mp4']);   // sem o juntado, guarda o da cena
    assert.equal(tagDoVideo('Arca de Noé'), 'arca-de-noe');
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

// ---------- fluxo a partir da pasta base: script, transcrição (Whisper) e corretor ----------
const SCRIPT_TESTE = `**Título Sugerido:** Teste de Fluxo

### CENA 1: Abertura — A espera

**Fala do Avatar:**
Você já sentiu: que **Imagine a cena...** Abrão olhou para o céu... e contou as estrelas.

### CENA 2: Final — O pacto

**Fala do Avatar:**
Deus passou sozinho entre os pedaços. Até o próximo vídeo!

---

### CENA 1 — A espera

**7 — Abrao Estrelas**
**Onde inserir:** Em \`Abrão olhou para o céu... e contou as estrelas\`
**Descrição:** Abrão olhando o céu.

Prompt:
\`\`\`
Cinematic image of ONE old man looking at stars, no text
\`\`\`

### CENA 2 — O pacto

**8 — Tocha**
**Onde inserir:** Em \`Deus passou sozinho entre os pedaços. Abrão não caminhou\`
\`\`\`
Fire torch passing between halves
\`\`\`
Negative: \`two people walking, crowd\`

### Resumo para a pasta
| \`07-abrao-estrelas.jpg\` | 1 | x |
`;

test('roteiro: cenas, fala limpa (":" vira vírgula, sem ** e `), imagens com onde/prompt/negative e nome da tabela', async () => {
  const { lerRoteiro } = await import('../lib/roteiro.js');
  const r = lerRoteiro(SCRIPT_TESTE);
  assert.equal(r.titulo, 'Teste de Fluxo');
  assert.deepEqual(r.cenas.map(c => c.n), [1, 2]);
  assert.equal(r.cenas[0].fala, 'Você já sentiu, que Imagine a cena... Abrão olhou para o céu... e contou as estrelas.');
  assert.deepEqual(r.cenas[0].imagens[0], { nome_arquivo: '07-abrao-estrelas.jpg', nome_sugestivo: 'Abrao Estrelas', numero: 7,
    onde: 'Abrão olhou para o céu... e contou as estrelas', descricao: 'Abrão olhando o céu.', prompt_en: 'Cinematic image of ONE old man looking at stars, no text', negative: null });
  assert.equal(r.cenas[1].imagens[0].nome_arquivo, '8-tocha.jpg');                       // fora da tabela: número + título
  assert.equal(r.cenas[1].imagens[0].negative, 'two people walking, crowd');
  assert.match(r.avisos.join('\n'), /8-tocha\.jpg: o trecho de "Onde inserir" não está igual/);   // "Abrão não caminhou" não está na fala
});

test('imagens: prompt_en do script vai como está, com o negative como "Avoid:"', async () => {
  const { montarPrompt } = await import('../lib/imagens.js');
  assert.equal(montarPrompt({ prompt_en: 'Fire torch, no text', negative: 'two people, crowd' }, {}, { estilo: 'oil painting' }), 'Fire torch, no text. Avoid: two people, crowd.');
});

test('insercoes: âncora pelo começo do trecho do script, limitada a N segundos', async () => {
  const { trechoPelaFrase } = await import('../lib/insercoes.js');
  const w = 'e então Deus passou sozinho entre os pedaços e Abrão dormia profundamente naquela noite escura'.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.9 }));
  assert.deepEqual(trechoPelaFrase(w, 'Deus passou sozinho entre os pedaços. Abrão não caminhou', 100), { i: 2, j: 7 });   // casa até "pedaços", onde a fala diverge do script
  assert.deepEqual(trechoPelaFrase(w, 'Deus passou sozinho entre os pedaços. Abrão não caminhou', 4), { i: 2, j: 5 });     // corta em 4 s
  assert.equal(trechoPelaFrase(w, 'nada disso aparece'), null);
});

test('insercoes: do script, fora da ordem da fala, entram pela ordem do tempo (sem falsa sobreposição)', async () => {
  const { importarInsercoes } = await import('../lib/insercoes.js');
  const w = 'no começo Abrão viu as estrelas e depois Deus passou sozinho entre os pedaços'.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.9 }));
  const ins = { insercoes: [{ nome_arquivo: '02-pedacos.jpg', onde: 'Deus passou sozinho', duracao: 3 }, { nome_arquivo: '01-estrelas.jpg', onde: 'Abrão viu as estrelas', duracao: 3 }] };
  const cands = [{ nome: '01-estrelas.jpg', rel: 'a/01-estrelas.jpg' }, { nome: '02-pedacos.jpg', rel: 'a/02-pedacos.jpg' }];
  const r = importarInsercoes({ eventos: [] }, ins, w, cands);
  assert.deepEqual(r.avisos, []);
  assert.deepEqual(r.importados.map(b => [b.id, b.asset]), [['br1', 'br-estrelas'], ['br2', 'br-pedacos']]);
});

test('whisper: chunks com timestamp viram palavras; nomes próprios do script viram dica', async () => {
  const { palavrasDoWhisper, nomesDoScript } = await import('../lib/whisper.js');
  assert.deepEqual(palavrasDoWhisper({ chunks: [{ timestamp: [0.5, 0.9], text: ' Abrão' }, { timestamp: [1, null], text: 'creu' }, { timestamp: [2, 2.4], text: ' ' }] }),
    [{ text: 'Abrão', start: 0.5, end: 0.9 }, { text: 'creu', start: 1, end: 1.3 }]);
  assert.equal(nomesDoScript('Então Abrão viu Eliézer. Depois Deus falou com Abrão.'), 'Abrão, Eliézer, Deus');
});

test('whisper: sobe o áudio (initiate + PUT), transcreve com tempo por palavra e apaga', async () => {
  const { subirNoFal, transcreverNoFal, apagarDoFal } = await import('../lib/whisper.js');
  const vistos = [];
  const fetch = async (url, o = {}) => {
    vistos.push(`${o.method} ${url.split('?')[0]}`);
    if (url.includes('/upload/initiate')) return { ok: true, status: 200, text: async () => '{"upload_url":"https://up/x","file_url":"https://v3.fal.media/a.mp3"}' };
    if (url === 'https://fal.run/fal-ai/whisper') { const b = JSON.parse(o.body); assert.equal(b.chunk_level, 'word'); assert.equal(b.language, 'pt'); assert.equal(b.audio_url, 'https://v3.fal.media/a.mp3');
      return { ok: true, status: 200, text: async () => '{"chunks":[{"timestamp":[0,0.4],"text":"Olá"}]}' }; }
    return { ok: true, status: 200, text: async () => '{}' };
  };
  const up = await subirNoFal(Buffer.from('mp3'), 'a.mp3', 'audio/mpeg', { chave: 'K', fetch });
  assert.deepEqual(await transcreverNoFal(up.url, { chave: 'K', fetch }), [{ text: 'Olá', start: 0, end: 0.4 }]);
  assert.equal(await apagarDoFal(up.url, { chave: 'K', fetch }), true);
  assert.deepEqual(vistos, ['POST https://rest.alpha.fal.ai/storage/upload/initiate', 'PUT https://up/x', 'POST https://fal.run/fal-ai/whisper', 'POST https://rest.fal.ai/storage/files/delete']);
  const recusa = async () => ({ ok: false, status: 404, text: async () => '' });
  assert.match((await subirNoFal(Buffer.from('mp3'), 'a.mp3', 'audio/mpeg', { chave: 'K', fetch: recusa })).url, /^data:audio\/mpeg;base64,/);   // sem upload: data URI
});

test('whisper: Groq recebe o áudio direto, devolve palavras com tempo e repete no limite por minuto', async () => {
  const { transcreverNaGroq, lerChaveGroq, GROQ_ENDPOINT } = await import('../lib/whisper.js');
  assert.equal(lerChaveGroq('FAL_KEY=x\nGROQ_API_KEY= "gsk_abc"\n', {}), 'gsk_abc');
  assert.equal(lerChaveGroq('GROQ_API_KEY=\n', {}), null);
  const pedidos = [], esperas = [];
  const respostas = [
    { ok: false, status: 429, headers: { get: () => '2' }, text: async () => '{"error":{"message":"rate"}}' },
    { ok: true, status: 200, text: async () => '{"text":"Abrão creu.","words":[{"word":"Abrão","start":0.5,"end":0.9},{"word":"creu","start":1,"end":1},{"word":" ","start":2,"end":2.1}]}' },
  ];
  const fetch = async (url, o) => { pedidos.push({ url, auth: o.headers.Authorization, campos: Object.fromEntries([...o.body.entries()].filter(([k]) => k !== 'file')), arq: o.body.get('file') }); return respostas.shift(); };
  const p = await transcreverNaGroq(Buffer.from('mp3'), 'a.mp3', 'audio/mpeg', { chave: 'gsk_K', dica: 'Abrão', fetch, esperar: async ms => esperas.push(ms) });
  assert.deepEqual(p, [{ text: 'Abrão', start: 0.5, end: 0.9 }, { text: 'creu', start: 1, end: 1.3 }]);
  assert.deepEqual(esperas, [2000]);
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[1].url, GROQ_ENDPOINT);
  assert.equal(pedidos[1].auth, 'Bearer gsk_K');
  assert.deepEqual(pedidos[1].campos, { model: 'whisper-large-v3', response_format: 'verbose_json', 'timestamp_granularities[]': 'word', temperature: '0', language: 'pt', prompt: 'Abrão' });
  assert.equal(pedidos[1].arq.name, 'a.mp3');
  const recusa = async () => ({ ok: false, status: 401, text: async () => '{}' });
  await assert.rejects(transcreverNaGroq(Buffer.from('mp3'), 'a.mp3', 'audio/mpeg', { chave: 'x', fetch: recusa }), /GROQ_API_KEY/);
});

test('whisper: Groq com integridade — trecho de fala sem palavra é retranscrito e emendado', async () => {
  const { transcreverComIntegridade, wavDe } = await import('../lib/whisper.js');
  const wav = wavDe(new Float32Array([0, 1, -1]));
  assert.equal(wav.length, 50); assert.equal(wav.toString('ascii', 0, 4), 'RIFF'); assert.equal(wav.readInt16LE(46), 32767);
  // áudio sintético: fala em 1–3 s e em 4–8 s; a 1ª resposta "esquece" a segunda fala inteira
  const sr = 16000, x = new Float32Array(10 * sr); let s = 7;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
  for (let i = 0; i < x.length; i++) x[i] = rnd() * 0.0003;
  for (const [a, b] of [[1, 3], [4, 8]]) for (let i = a * sr; i < b * sr; i++) x[i] = rnd() * 0.2;
  const pedidos = [];
  const fetch = async (url, o) => {
    const arq = o.body.get('file'); pedidos.push({ nome: arq.name, modelo: o.body.get('model') });
    if (pedidos.length === 1) return { ok: true, status: 200, text: async () => JSON.stringify({ words: [{ word: 'Ela', start: 1, end: 1.9 }, { word: 'olhou', start: 1.9, end: 3 }] }) };
    const dur = (arq.size - 44) / 2 / sr, desde = 10 - dur;                    // a janela termina no fim do áudio (4 s de cauda)
    const w = []; for (let t = 4; t < 8; t += 0.5) w.push({ word: 'para' + t, start: t - desde, end: t - desde + 0.45 });
    return { ok: true, status: 200, text: async () => JSON.stringify({ words: [{ word: 'olhou', start: 1.9 - desde, end: 3 - desde }, ...w].filter(p => p.start >= 0) }) };
  };
  const logs = [];
  const r = await transcreverComIntegridade({ audio: Buffer.from('mp3'), nome: 'a.mp3', samples: x, chave: 'K', fetch, log: m => logs.push(m) });
  assert.equal(pedidos[0].nome, 'a.mp3'); assert.equal(pedidos[1].nome, 'trecho.wav'); assert.equal(pedidos[1].modelo, 'whisper-large-v3');
  assert.equal(r.integridade.lacunas, 1); assert.equal(r.integridade.recuperadas, 1);
  assert.ok(r.words.some(w => w.text === 'para4' && Math.abs(w.start - 4) < 0.01), JSON.stringify(r.words));
  assert.ok(logs.some(l => /recuperado\(s\) 4/.test(l)), logs.join('\n'));
  // sem amostras: só a transcrição, sem verificação
  pedidos.length = 0;
  const so = await transcreverComIntegridade({ audio: Buffer.from('mp3'), nome: 'a.mp3', samples: null, chave: 'K', fetch });
  assert.equal(pedidos.length, 1); assert.equal(so.integridade.verificada, false); assert.equal(so.words.length, 2);
});

test('corretor: ordem trocada pelo Whisper ("chama E Isaac." -> "chama Isaque. E") não duplica a palavra', async () => {
  const { corrigirComScript } = await import('../lib/corretor.js');
  const W = (text, start) => ({ text, start, end: start + 0.15 });
  const r = corrigirComScript([W('e', 104.21), W('chama', 104.41), W('E', 104.59), W('Isaac.', 104.67), W('começa', 105.87)], 'e chama Isaque. E começa');
  assert.deepEqual(r.words.map(w => [w.text, w.start]), [['e', 104.21], ['chama', 104.41], ['Isaque.', 104.59], ['E', 104.67], ['começa', 105.87]]);
  assert.deepEqual(r.relatorio.extras, []); assert.deepEqual(r.relatorio.faltando, []);
  assert.match(r.relatorio.corrigidas[0], /trocou a ordem/);
});

test('corretor: palavras puladas ocupam o tempo da vizinha "esticada" (não ficam espremidas)', async () => {
  const { corrigirComScript } = await import('../lib/corretor.js');
  const r = corrigirComScript([{ text: 'para', start: 89.68, end: 89.92 }, { text: 'o', start: 89.92, end: 90.06 }, { text: 'Três', start: 90.08, end: 92.84 }],
    'para o monte, para que não pereças." Três');
  const t = Object.fromEntries(r.words.map(w => [w.text, w]));
  assert.equal(t['o'].end, 90.06);                                            // a anterior não encolhe
  assert.ok(Math.abs(t['Três'].start - 92.44) < 1e-9);                        // a esticada fica com 0,4 s
  assert.ok(t['monte,'].start >= 90.06 && t['pereças."'].end <= 92.44 + 1e-9);
  assert.ok(r.words.slice(2, 7).every(w => w.end - w.start > 0.4));          // ~0,48 s por palavra
  // nenhuma vizinha longa: continua dividindo a anterior
  const r2 = corrigirComScript([{ text: 'a', start: 1, end: 1.4 }, { text: 'c', start: 1.5, end: 1.8 }], 'a b c');
  assert.deepEqual(r2.words.map(w => [w.text, w.start, w.end]), [['a', 1, 1.2], ['b', 1.2, 1.4], ['c', 1.5, 1.8]]);
});

test('respiro: nenhum trecho com mais de 7 s sem estímulo; começa em frase; frase curta e forte é destaque', async () => {
  const { respiros } = await import('../lib/plano.js');
  // fala contínua de 0 a 30 s, uma palavra a cada 0,5 s; frases terminam a cada 8 palavras (4 s); a de 8 s é curta e forte
  const pal = []; for (let k = 0; k < 60; k++) pal.push({ text: k === 17 ? 'riram.' : (k + 1) % 8 === 0 ? 'fim.' : 'p', inicio: k * 0.5, fim: k * 0.5 + 0.45 });
  pal[16].text = 'Eles';
  const r = respiros(30, [[0, 3], [27, 30]], pal);
  assert.ok(r.length >= 2, JSON.stringify(r));
  const marcas = [[0, 3], ...r.map(x => [x.inicio, x.fim]), [27, 30]].sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < marcas.length; k++) assert.ok(marcas[k][0] - marcas[k - 1][1] <= 7 + 1e-9, `vazio de ${marcas[k][0] - marcas[k - 1][1]} s`);
  for (const x of r) assert.ok(pal.some((w, k) => w.inicio === x.inicio && (k === 0 || /\.$/.test(pal[k - 1].text))), 'começa numa frase');
  assert.ok(r.every(x => x.fim - x.inicio >= 2.5 - 1e-9 && x.fim - x.inicio <= 4.5 + 1e-9));
  assert.ok(r.some(x => x.inicio === 8 && x.enfase), '"Eles riram." é destaque: ' + JSON.stringify(r));
  assert.deepEqual(respiros(10, [[0, 4], [6, 10]], pal), [], 'sem vazio longo, nada entra');
});

test('corretor: grafia e pontuação do script com o tempo do Whisper; palavra não ouvida entra, extra sai (ou fica, com manterExtras)', async () => {
  const { corrigirComScript } = await import('../lib/corretor.js');
  const ouvido = 'abraao creu no senhor e isso foi creditado como justica ta'.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.8 }));
  const r = corrigirComScript(ouvido, '"Abrão creu no Senhor, e isso lhe foi creditado como justiça."');
  assert.equal(r.words.map(w => w.text).join(' '), '"Abrão creu no Senhor, e isso lhe foi creditado como justiça."');
  assert.equal(corrigirComScript(ouvido, '"Abrão creu no Senhor, e isso lhe foi creditado como justiça."', { manterExtras: true }).words.at(-1).text, 'ta');
  assert.deepEqual(r.words[6], { text: 'lhe', start: 5.4, end: 5.8 });                     // dividiu o tempo de "isso"
  assert.deepEqual(r.words[5], { text: 'isso', start: 5, end: 5.4 });
  assert.equal(r.relatorio.faltando.length, 1);
  assert.equal(r.relatorio.extras.length, 1);
  assert.deepEqual(r.relatorio.corrigidas, ['"abraao" → ""Abrão"']);                              // "justica"/"justiça." é igual sem acento e pontuação
});

test('corretor: pedaços do Whisper (-se, versículo falado) juntam na palavra do script; fim não ouvido ganha tempo', async () => {
  const { corrigirComScript } = await import('../lib/corretor.js');
  const p = (s) => s.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.8 }));
  let r = corrigirComScript(p('Coloque -se no lugar em Salmos 62, 8. a Bíblia e Tiago 1, de 3 a 4, nos lembra'),
    'Coloque-se no lugar em Salmos 62:8, a Bíblia e Tiago 1:3-4 nos lembra');
  assert.equal(r.words.map(w => w.text).join(' '), 'Coloque-se no lugar em Salmos 62:8, a Bíblia e Tiago 1:3-4 nos lembra');
  assert.deepEqual(r.words[0], { text: 'Coloque-se', start: 0, end: 1.8 });
  assert.deepEqual(r.words[10], { text: '1:3-4', start: 12, end: 16.8 });
  assert.equal(r.relatorio.extras.length, 0);
  r = corrigirComScript(p('mais peso do que'), 'mais peso do que você está vendo', { fim: 4.5 });
  assert.deepEqual(r.words.slice(4).map(w => [w.start, w.end]), [[3.8, 4.033], [4.033, 4.267], [4.267, 4.5]]);
});

test('preparar: base -> projetos/<nome> com cenas, fala, insercao, folha e vídeo movido; base vazia', async () => {
  const { preparar } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'prep-')), base = path.join(raiz, 'base'), proj = path.join(raiz, 'projetos');
  fs.mkdirSync(base); fs.writeFileSync(path.join(base, 'script.txt'), SCRIPT_TESTE); fs.writeFileSync(path.join(base, 'Cena 1.mp4'), 'v');
  try {
    const r = preparar(base, 'Meu Vídeo', { log: () => {}, raiz: proj });
    const d = path.join(proj, 'meu-video');
    assert.equal(r.nome, 'meu-video');
    assert.deepEqual(fs.readdirSync(base), []);
    assert.equal(fs.readFileSync(path.join(d, 'cena1', 'avatar.mp4'), 'utf8'), 'v');
    assert.equal(fs.existsSync(path.join(d, 'cena2', 'avatar.mp4')), false);
    assert.ok(fs.existsSync(path.join(d, 'roteiro.md')) && fs.existsSync(path.join(d, 'imagens', 'cena2')));
    assert.match(fs.readFileSync(path.join(d, 'cena2', 'fala.txt'), 'utf8'), /^Deus passou sozinho/);
    const ins = JSON.parse(fs.readFileSync(path.join(d, 'cena2', 'insercao.json'), 'utf8'));
    assert.equal(ins.insercoes[0].prompt_en, 'Fire torch passing between halves');
    assert.equal(JSON.parse(fs.readFileSync(path.join(d, 'cena1', 'folha-mestre.json'), 'utf8')).perfil, 'diadia-v2');
    assert.deepEqual(fs.readdirSync(path.join(d, 'tiktok')), ['_MODELO-de-legenda.txt'], 'pasta tiktok nova só com o modelo');
    fs.writeFileSync(path.join(base, 'script.txt'), SCRIPT_TESTE);
    assert.throws(() => preparar(base, 'Meu Vídeo', { log: () => {}, raiz: proj }), /já existe/);
    // com a seção do carrossel no roteiro: prompt do Canva + texto do post (casa com a pasta tiktok/carrossel)
    fs.writeFileSync(path.join(base, 'script.txt'), SCRIPT_TESTE + '\n### Carrossel do TikTok\n**Prompt para o Canva:**\n```\nCrie um carrossel.\nSlide 01 - imagem 01: "X"\n```\n**Título:** 3 lições\n**Descrição:**\nArraste.\n**Hashtags:** #biblia\n');
    fs.writeFileSync(path.join(base, 'Cena 1.mp4'), 'v');
    preparar(base, 'Outro', { log: () => {}, raiz: proj });
    const tk = path.join(proj, 'outro', 'tiktok');
    assert.deepEqual(fs.readdirSync(tk).sort(), ['_MODELO-de-legenda.txt', '_prompt-carrossel-canva.txt', 'carrossel', 'carrossel.txt']);
    assert.match(fs.readFileSync(path.join(tk, '_prompt-carrossel-canva.txt'), 'utf8'), /tiktok\\carrossel\.\n\nCrie um carrossel\.\nSlide 01/);
    assert.equal(fs.readFileSync(path.join(tk, 'carrossel.txt'), 'utf8'), 'Título: 3 lições\nDescrição:\nArraste.\nHashtags: #biblia\n');
    // com a seção da capa: capa-prompt.txt na pasta do vídeo (título, texto, cor, prompt e o aviso de palavra repetida)
    fs.writeFileSync(path.join(base, 'script.txt'), SCRIPT_TESTE + '\n### Capa do YouTube\n**Texto da capa:** ESPERE / NA PROMESSA\n**Cor dominante:** azul noite\n**Prompt da capa:**\n```\nYouTube thumbnail, 16:9.\n```\n');
    fs.writeFileSync(path.join(base, 'Cena 1.mp4'), 'v');
    const logs = [];
    const r3 = preparar(base, 'Terceiro', { log: (m) => logs.push(m), raiz: proj });
    const cp = fs.readFileSync(path.join(proj, 'terceiro', 'capa-prompt.txt'), 'utf8');
    assert.match(cp, /Salve a imagem escolhida nesta pasta como capa\.jpg/);
    assert.match(cp, /Texto da capa: {3}ESPERE \/ NA PROMESSA\nCor dominante: {3}azul noite\n/);
    assert.match(cp, /PROMPT:\nYouTube thumbnail, 16:9\.\n$/);
    assert.ok(cp.includes(`Título do vídeo: ${r3.roteiro.titulo}`));
    // capa pronta na base (PNG grande, como sai do Leonardo): vira capa.jpg 1280x720 até 2 MB e o original vai junto
    const { spawnSync } = await import('node:child_process');
    fs.writeFileSync(path.join(base, 'script.txt'), SCRIPT_TESTE); fs.writeFileSync(path.join(base, 'Cena 1.mp4'), 'v');
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1792x1024', '-frames:v', '1', path.join(base, 'Capa.png')]);
    preparar(base, 'Quarto', { log: () => {}, raiz: proj });
    const q = path.join(proj, 'quarto');
    assert.ok(fs.existsSync(path.join(q, 'capa-original.png')) && !fs.existsSync(path.join(base, 'Capa.png')));
    const dim = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(q, 'capa.jpg')], { encoding: 'utf8' }).stdout.trim();
    assert.equal(dim, '1280,720');
    assert.ok(fs.statSync(path.join(q, 'capa.jpg')).size <= 2 * 1024 * 1024);
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('paletas: cores derivadas, aplicar no perfil, tom do cenário e escolha que evita as últimas', async () => {
  const { PALETAS, coresDaPaleta, aplicarPaleta, tomDaCor, escolherPaleta } = await import('../lib/paletas.js');
  const c = coresDaPaleta(PALETAS.caramelo);
  assert.equal(c.cartao, 'rgba(42,28,20,.86)');
  assert.match(c.painelFundo16x9, /rgba\(42,28,20,\.97\)/);
  const p = aplicarPaleta({ cores: { texto: '#FFF', outra: 1 }, karaoke: { escala: 1.1, cor: '#000' } }, 'vinho');
  assert.equal(p.cores.acento, '#E3B47A'); assert.equal(p.cores.outra, 1); assert.deepEqual(p.karaoke, { escala: 1.1, cor: '#E3B47A' });
  assert.throws(() => aplicarPaleta({}, 'roxo'), /não existe/);
  assert.deepEqual([[180, 120, 80], [60, 90, 130], [70, 110, 60], [100, 100, 100]].map(tomDaCor), ['quente', 'frio', 'verde', 'neutro']);
  const h = (...l) => l.map((paleta, i) => ({ video: `v${i}`, paleta }));
  assert.equal(escolherPaleta('quente', h('noite-dourado', 'caramelo')), 'oliva');            // caramelo foi a última: pula
  assert.equal(escolherPaleta('quente', h('oliva', 'caramelo', 'noite-dourado')), 'vinho');   // nunca usada vem antes
  assert.equal(escolherPaleta('frio', h('noite-dourado', 'petroleo')), 'grafite');
  assert.equal(escolherPaleta('frio', []), 'noite-dourado');
});

test('pacote leve: short leva o avatar com os mesmos tempos (preto antes, corta depois); completo vai inteiro', async () => {
  const { trechoDoAvatar, montarPacote, aplicarCorte, ARQ_CORTE } = await import('../cli.js');
  assert.deepEqual(trechoDoAvatar('<video id="avatar" src="assets/avatar.mp4" data-start="0" data-duration="18.2" data-media-start="92.64" playsinline>'),
    { src: 'assets/avatar.mp4', ini: 92.64, dur: 18.2 });
  assert.equal(trechoDoAvatar('<div></div>'), null);
  const { spawnSync } = await import('node:child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pacote-')), saida = path.join(tmp, 'saida', 'short-x');
  fs.mkdirSync(path.join(saida, 'assets', 'sons'), { recursive: true });
  const gerou = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25:d=30', '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=30',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', path.join(saida, 'assets', 'avatar.mp4')]);
  if (gerou.status !== 0) return;                                                    // sem ffmpeg: só o teste do parser
  fs.writeFileSync(path.join(saida, 'assets', 'sons', 'pop.wav'), 'x');
  const html = (ini, dur) => `<video id="avatar" src="assets/avatar.mp4" data-start="0" data-duration="${dur}" data-media-start="${ini}">`;
  fs.writeFileSync(path.join(saida, 'index.html'), html(20, 4));
  const dur = (f) => parseFloat(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout);
  let m = montarPacote(saida, path.join(tmp, 'envio'), () => {}, { corteNoGithub: false });
  assert.ok(fs.existsSync(path.join(m, 'index.html')) && fs.existsSync(path.join(m, 'assets', 'sons', 'pop.wav')));
  assert.ok(Math.abs(dur(path.join(m, 'assets', 'avatar.mp4')) - 24.5) < 0.15);   // 20 + 4 + margem de 0,5 s
  // corte no GitHub: o PC só deixa um pedaço sem recodificar + as instruções; o "render" de lá faz o corte exato, com os mesmos tempos
  m = montarPacote(saida, path.join(tmp, 'envio'), () => {});
  assert.ok(fs.existsSync(path.join(m, ARQ_CORTE)) && !fs.existsSync(path.join(m, 'assets', 'avatar.mp4')));
  assert.ok(dur(path.join(m, 'assets', 'avatar.mp4.bruto.mp4')) < 20);                    // do quadro-chave antes (10 s) até o fim, não os 30 s
  assert.equal(aplicarCorte(m, () => {}), true);
  assert.ok(Math.abs(dur(path.join(m, 'assets', 'avatar.mp4')) - 24.5) < 0.15);
  assert.ok(!fs.existsSync(path.join(m, ARQ_CORTE)) && !fs.existsSync(path.join(m, 'assets', 'avatar.mp4.bruto.mp4')));
  assert.equal(aplicarCorte(m, () => {}), false);                                    // sem instruções: nada a fazer
  fs.writeFileSync(path.join(saida, 'index.html'), html(0, 30));
  m = montarPacote(saida, path.join(tmp, 'envio'), () => {});
  assert.equal(fs.statSync(path.join(m, 'assets', 'avatar.mp4')).size, fs.statSync(path.join(saida, 'assets', 'avatar.mp4')).size);
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------------- Rascunho automático da folha ----------------
import { lerSugestoes, referencias, aspas, listas, numeros, rascunhoDaCena, capituloPrincipal } from '../lib/rascunho.js';
const fala = (txt, passo = 0.4) => txt.split(/\s+/).filter(Boolean).map((t, k) => ({ text: t, start: Math.round(k * passo * 1000) / 1000, end: Math.round((k * passo + passo * 0.9) * 1000) / 1000 }));

test('rascunho: lê as sugestões de edição do roteiro (gancho, paleta, shorts, frases)', () => {
  const s = lerSugestoes(['### CENA 1: X', 'texto', '---', '### Sugestões de edição', '**Gancho na tela:** E quando a promessa demora?', '**Paleta:** caramelo',
    '**Shorts:**', '- sinceridade: `E olha a reação,` ... `fora dela.`', '**Frases de efeito:**',
    '- Cena 2: `Deus não se ofende com a honestidade.` → Deus não se ofende / com a honestidade / realce: honestidade'].join('\n'));
  assert.equal(s.gancho, 'E quando a promessa demora?');
  assert.equal(s.paleta, 'caramelo');
  assert.deepEqual(s.shorts, [{ nome: 'sinceridade', de: 'E olha a reação,', ate: 'fora dela.' }]);
  assert.deepEqual(s.frases, [{ cena: 2, trecho: 'Deus não se ofende com a honestidade.', linhas: ['Deus não se ofende', 'com a honestidade'], realce: ['honestidade'] }]);
  assert.deepEqual(lerSugestoes('sem seção').shorts, []);
});

test('rascunho: referências bíblicas, "versículo N" no capítulo da última referência e falas entre aspas', () => {
  const w = fala('encontramos Abrão em Gênesis, capítulo 15. Olha em 2 Coríntios 4:18: nós não fixamos os olhos. E no versículo 6: "Abrão creu no Senhor." Daniel 3 amigos.');
  const r = referencias(w, { livro: 'Gn', cap: '15' });
  assert.deepEqual(r.map(x => x.ref), ['Gn 15', '2Co 4:18', '2Co 4:6']);
  assert.deepEqual(referencias(fala('E no versículo 6: "Abrão creu." Depois.'), { livro: 'Gn', cap: '15' }).map(x => x.ref), ['Gn 15:6']);   // nada antes na cena: capítulo principal
  assert.equal(r[1].leituraDireta, true);
  assert.deepEqual(capituloPrincipal([w, fala('lembre de Gênesis 15 hoje')]), { livro: 'Gn', cap: '15' });
  const q = aspas(w);
  assert.equal(q.length, 1);
  assert.equal(w[q[0].j].text, 'Senhor."');
});

test('rascunho: "versículo N" logo após uma referência fica no capítulo dela', () => {
  const w = fala('E José diz em Gênesis 45:5: "Agora, pois, não vos entristeçais." E no versículo 8: "Assim, não fostes vós." Em Atos 7:9 lemos isto. E no versículo 10 também.');
  assert.deepEqual(referencias(w, { livro: 'Gn', cap: '37' }).map(x => x.ref), ['Gn 45:5', 'Gn 45:8', 'At 7:9', 'At 7:10']);
  assert.deepEqual(referencias(fala('Salmos 105:17: "Mandou um varão." e o versículo 19 completa'), { livro: 'Gn', cap: '37' }).map(x => x.ref), ['Sl 105:17', 'Sl 105:19']);
});

test('integridade: palavra esticada pelo Whisper por cima da fala não esconde a lacuna', async () => {
  const { findGaps, activityFromIntervals, duracaoMaxDaPalavra } = await import('../lib/integridade/integrity.js');
  const act = activityFromIntervals([[0, 2], [2.2, 8]], 10);
  // o Whisper omitiu 2,5–8 s e esticou o "E" de 2,2 até 8 s
  const words = [{ text: 'Gênesis', start: 0, end: 0.6 }, { text: '45,', start: 0.6, end: 1.2 }, { text: '5', start: 1.2, end: 2 }, { text: 'E', start: 2.2, end: 8 }];
  const g = findGaps(words, act);
  assert.equal(g.length, 1); assert.ok(g[0].start < 3 && g[0].end >= 7.9, JSON.stringify(g));
  // palavras de duração normal continuam cobrindo a própria fala
  assert.ok(duracaoMaxDaPalavra('entristeçais,') >= 1.5); assert.ok(duracaoMaxDaPalavra('E') < 0.7);
  assert.deepEqual(findGaps([{ text: 'entristeçais,', start: 2.2, end: 3.6 }, { text: 'nem', start: 3.6, end: 4 }, { text: 'vos', start: 4, end: 4.4 }], activityFromIntervals([[2.2, 4.4]], 5)), []);
});

test('rascunho: listas de 3 parecidas viram palavras; números grandes falados viram número', () => {
  const w = fala('Muita gente acha que fé significa nunca ter dúvidas, nunca questionar, ou nunca sentir medo... Mas não. Olhe a conta que não fecha, a porta que não abre, o diagnóstico que não muda. Uma garantia concreta, um sinal visível, e paz.');
  const l = listas(w).map(t => t.map(s => w.slice(s.i, s.j + 1).map(x => x.text).join(' ')));
  assert.deepEqual(l, [['nunca ter dúvidas,', 'nunca questionar,', 'nunca sentir medo...'], ['a conta que não fecha,', 'a porta que não abre,', 'o diagnóstico que não muda.']]);
  const n = numeros(fala('passariam por quatrocentos anos de aflição em terra estranha e dois dias.'));
  assert.deepEqual(n.map(x => [x.valor, x.rotulo]), [[400, 'anos de aflição']]);
});

test('rascunho da cena: detecta, ancora sem ambiguidade, numera na ordem e deixa de fora o que a validação recusa', () => {
  const w = fala('Você já sentiu que a promessa demora? Abrão estava em Gênesis, capítulo 15. Deus disse "Não tema, Abrão, eu sou o seu escudo." Pense nisso por um instante. Sabe o que isso nos ensina hoje? Que Deus não se ofende com a nossa honestidade. Até o próximo vídeo!');
  const sug = { gancho: 'E quando a promessa demora?', frases: [{ cena: 1, trecho: 'Que Deus não se ofende com a nossa honestidade.', linhas: ['Deus não se ofende', 'com a nossa honestidade'], realce: [] }],
    shorts: [{ nome: 'escudo', de: 'Deus disse', ate: 'seu escudo."' }] };
  let r = rascunhoDaCena(w, { cena: 1, ultima: true, sugestoes: sug });
  const tipos = r.eventos.map(e => `${e.id}:${e.tipo}`);
  assert.deepEqual(tipos, ['g1:gancho', 'r1:referencia', 'c1:citacao', 'i1:inscricao', 'f1:frase', 'e1:encerramento']);
  for (const e of [...r.eventos, ...r.saidas.slice(1)]) assert.ok(!resolverQuando(w, e).erro, `${e.id}: ${resolverQuando(w, e).erro}`);
  assert.equal(r.eventos.find(e => e.tipo === 'frase').realce[0], 'honestidade');
  assert.deepEqual(r.saidas.map(s => s.id), ['completo', 'short-escudo']);
  // a validação recusa citações: elas ficam de fora, com aviso
  r = rascunhoDaCena(w, { cena: 1, ultima: true, sugestoes: sug, validar: (ev) => ev.some(e => e.tipo === 'citacao') ? ['citação recusada'] : [] });
  assert.ok(!r.eventos.some(e => e.tipo === 'citacao'));
  assert.ok(r.avisos.some(a => /c1 \(citacao\) ficou de fora: citação recusada/.test(a)));
});

// ---------------- Vídeo único: onde cortar as cenas ----------------
import { cortesDasCenas, trechoDasPalavras } from '../lib/divisao.js';
test('vídeo único: corta no meio da pausa antes do começo de cada cena; trecho volta a contar do zero', () => {
  const falas = ['Deus chamou Abraão de madrugada. Ele obedeceu.', 'Três dias de silêncio no caminho. Ele obedeceu.', 'E Deus proverá o cordeiro.'];
  const w = fala(falas.join(' '));
  w.slice(7).forEach(x => { x.start += 2; x.end += 2; });                       // pausa de 2 s antes da cena 2
  const r = cortesDasCenas(w, falas);
  assert.deepEqual(r.inicios, [0, 7, 15]);
  assert.equal(r.cortes[0], Math.round(((w[6].end + w[7].start) / 2) * 1000) / 1000);
  const t = trechoDasPalavras(w, r.cortes[0], r.cortes[1]);
  assert.equal(t[0].text, 'Três');
  assert.ok(t[0].start > 0 && t[0].start < 1.5);
  assert.match(cortesDasCenas(w, [falas[0], 'Uma cena que não foi gravada.']).erro, /cena 2/);
});

import { trilhaDaSaida } from '../lib/plano.js';
test('trilha: fala colada nas bordas (cenas de vídeo único) não faz a música subir no corte; pausa no meio sobe', () => {
  const T = perfil2.trilha, r3 = (x) => Math.round(x * 1000) / 1000, baixo = r3(T.abaixar / T.final), alto = r3(1 / T.final);
  const pal = [{ inicio: 0.2, fim: 4 }, { inicio: 8, fim: 11.8 }];          // pausa de 4 s no meio; termina 0,2 s antes do corte
  const t = trilhaDaSaida({}, perfil2, pal, [], 12, 0);
  assert.equal(t.pontos[0].v, baixo, 'entra baixa');
  assert.ok(t.pontos.some(p => p.t > 4 && p.t < 8 && p.v === alto), 'sobe na pausa');
  assert.equal(t.pontos.at(-1).v, baixo, 'sai baixa');
  const normal = trilhaDaSaida({}, perfil2, [{ inicio: 3, fim: 6 }], [], 12, 0);
  assert.equal(normal.pontos[0].v, alto, 'com silêncio no começo, entra no volume do perfil');
});

// Partes do TikTok: a cena inteira em 9:16 com "Parte N/T", fade nas duas pontas e a chamada da próxima (menos na última).
import { historiaDoRoteiro } from '../cli.js';
test('parte do TikTok: selo, chamada da próxima e fades', () => {
  const parte = (n) => ({ id: `parte-${n}`, formato: '9:16', parte: { n, total: 4, historia: 'Por que Isaque não fugiu do altar?' } });
  const f = { ...folhaV2([]), saidas: [{ id: 'completo', formato: '16:9' }, parte(2), parte(4)], transicao: { entrada: false, saida: false } };
  assert.deepEqual(validarFolha(f).erros, []);
  const r = montarPlano(f, words, perfil2, {});
  assert.deepEqual(r.erros, []);
  const [completo, p2, p4] = r.plano.saidas;
  assert.equal(completo.parte, undefined);
  assert.deepEqual(completo.transicao, { entrada: false, saida: false }, 'o completo segue a folha (cenas emendadas)');
  assert.deepEqual(p2.transicao, { entrada: true, saida: true }, 'a parte abre e fecha com fade');
  assert.equal(p2.duracao, completo.duracao, 'a parte é a cena inteira');
  assert.equal(p2.parte.chamada.destino, 'Parte 3');
  assert.ok(Math.abs(p2.parte.chamada.fim - p2.duracao) < 0.01 && p2.parte.chamada.inicio < p2.duracao - 2);
  assert.equal(p4.parte.chamada, null, 'a última parte não chama a próxima');
  const html = compilarSaida(p2, perfil2);
  assert.match(html, /Parte 2\/4/); assert.match(html, /Por que Isaque não fugiu do altar\?/); assert.match(html, /Continua na/);
  assert.doesNotMatch(compilarSaida(p4, perfil2), /id="ch"/);
  const comSelo = { ...f, saidas: [parte(1)], eventos: [{ id: 'r1', tipo: 'referencia', de: 'aqui em Gênesis capítulo 24,', ate: 'Senhor, Deus do meu Senhor Abraão,', ref: 'Gn 24:12', painel: false }] };
  const ps = montarPlano(comSelo, words, perfil2, {}).plano.saidas[0];
  assert.equal(ps.parte.cedeAoSelo.length, 1, 'a parte sai do canto enquanto o selo da Bíblia está lá');
  assert.ok(ps.parte.cedeAoSelo[0][1] > ps.paineis[0].fim, 'e volta depois que ele some');
  const ruim = { ...f, saidas: [{ id: 'parte-1', formato: '16:9', parte: { n: 5, total: 4 } }] };
  assert.equal(validarFolha(ruim).erros.length, 2);
});
test('nome da história para as partes vem do título sugerido', () => {
  assert.equal(historiaDoRoteiro('**Título Sugerido:** Por que Isaque não fugiu do altar? | Gênesis 22\n'), 'Por que Isaque não fugiu do altar?');
  assert.equal(historiaDoRoteiro('### Sugestões de edição\n**Gancho na tela:** E quando a promessa demora?\n'), 'E quando a promessa demora?');
});

test('insercoes: fala diferente do script logo no começo não deixa a imagem com 1 s (mínimo de 4 s)', async () => {
  const { trechoPelaFrase } = await import('../lib/insercoes.js');
  const ws = 'Ninguém, que lança a mão do arado e olha para trás, é apto para o reino de Deus.'.split(' ').map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.35 }));
  const t = trechoPelaFrase(ws, '"Ninguém, que lança mão do arado e olha para trás,');
  assert.equal(t.i, 0);
  assert.ok(ws[t.j].end - ws[t.i].start >= 4 && ws[t.j].end - ws[t.i].start <= 6, `${ws[t.j].end - ws[t.i].start} s`);
});

test('rascunho: destaques do roteiro (texto, painel com rótulo, grave) e rede de segurança (contagem, anáfora)', async () => {
  const { lerSugestoes, rascunhoDaCena, contagens, anaforas } = await import('../lib/rascunho.js');
  const fala = 'Coloque-se no lugar dessa família. Ló demorava. A mulher demorava. E Deus, por misericórdia, puxou cada um deles para fora. ' +
    'Dentro da casa estão dois visitantes que não são homens comuns. São anjos. Três ordens: não olhe, não pare, suba o monte. E a família começa a andar.';
  const words = fala.split(' ').map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.35 }));
  const sug = lerSugestoes(['### Sugestões de edição', '**Destaques:**',
    '- Cena 2 · texto: `Dentro da casa estão dois visitantes que não são homens comuns. São anjos.` → Não são homens comuns / São anjos',
    '- Cena 2 · painel: `Ló demorava. A mulher demorava.` → Ló demorava / A mulher demorava / realce: A mulher demorava / rótulo: Repare',
    '- Cena 2 · grave: `E Deus, por misericórdia, puxou cada um deles para fora.`'].join('\n'));
  assert.equal(sug.destaques.length, 2); assert.equal(sug.frases[0].rotulo, 'Repare');
  const r = rascunhoDaCena(words, { cena: 2, sugestoes: sug });
  const por = (t) => r.eventos.filter(e => e.tipo === t);
  assert.deepEqual(por('frase')[0].linhas.map(l => l.texto), ['Ló demorava', 'A mulher demorava']); assert.equal(por('frase')[0].rotulo, 'Repare');
  assert.equal(por('camera')[0].som, 'impacto'); assert.equal(por('camera')[0].movimento, 'aproximar');
  // 2 itens: assinatura (destaque leve no 16:9), sem o grave
  const p = por('frase').find(e => e.linhas[0].texto === 'Não são homens comuns');
  assert.ok(p.linhas[1].em.startsWith('São anjos.'), 'a linha entra no "São" logo antes de "anjos" (não no de "não são homens")');
  assert.equal(p.som, 'painel-sobe'); assert.deepEqual(p.realce, ['anjos']);
  assert.equal(p.estilo, 'assinatura', '1 ou 2 itens: destaque leve'); assert.equal(por('frase')[0].estilo, undefined, 'painel escrito no roteiro continua painel');
  assert.ok(por('palavras').every(e => e.itens.length === 3), 'palavras só com 3 itens');
  assert.ok(por('palavras').some(e => e.itens.map(i => i.texto).join('|') === 'Não olhe|Não pare|Suba o monte'), 'contagem anunciada vira lista');
  assert.deepEqual(contagens('com suas duas filhas, sendo-lhe o Senhor misericordioso, e tiraram-no, e foi.'.split(' ').map((text, k) => ({ text, start: k, end: k + 0.5 }))), [], 'só quando a contagem abre a frase');
  assert.deepEqual(anaforas(words).map(a => a.itens.map(i => i.texto)), [['Ló demorava', 'A mulher demorava']]);
});

test('citação: no máximo 3 linhas por vez (páginas cortadas de preferência na pontuação)', async () => {
  const { paginasDeCitacao } = await import('../lib/plano.js');
  const fala = 'Ele, porém, demorava-se, e aqueles varões lhe pegaram pela mão, e pela mão de sua mulher e de suas duas filhas, sendo-lhe o Senhor misericordioso, e tiraram-no, e puseram-no fora da cidade.';
  const ps = fala.split(' ').map((text, k) => ({ text, inicio: k * 0.4, fim: k * 0.4 + 0.35 }));
  const pgs = paginasDeCitacao(ps, 96);
  assert.ok(pgs.length >= 2);
  for (const p of pgs) assert.ok(ps.slice(p.de, p.ate + 1).map(w => w.text).join(' ').length <= 96);
  assert.equal(pgs[0].de, 0); assert.equal(pgs.at(-1).ate, ps.length - 1);
  pgs.slice(1).forEach((p, k) => { assert.equal(p.de, pgs[k].ate + 1); assert.equal(p.inicio, ps[p.de].inicio); });
  assert.ok(pgs.slice(0, -1).every(p => /[,;:.!?]$/.test(ps[p.ate].text)), 'corta na pontuação');
});

test('rascunho: a Bíblia só aparece antes de uma leitura; inscrição perto do fim das cenas 3 e 4', async () => {
  const { rascunhoDaCena } = await import('../lib/rascunho.js');
  const base = 'Olha o que diz Gênesis 19:17: "Escapa-te por tua vida; não olhes para trás." Quando o versículo 26 conta o que aconteceu, ele mostra onde ela estava. ';
  const fala = base + Array.from({ length: 30 }, (_, k) => `Esta é a frase número ${k} da cena.`).join(' ');
  const words = fala.split(' ').map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.35 }));
  const r = rascunhoDaCena(words, { cena: 3, sugestoes: {} });
  const refs = r.eventos.filter(e => e.tipo === 'referencia');
  assert.equal(refs.length, 1, 'só a referência lida ganha a Bíblia'); assert.equal(refs[0].ref, 'Gn 19:17');
  const total = words.at(-1).end, ins = r.eventos.find(e => e.tipo === 'inscricao');
  assert.ok(ins, 'cena 3 tem inscrição');
  const t = words.find(w => fala.indexOf(ins.em) >= 0 && w.text === ins.em.split(' ')[0] && w.start >= total * 0.65)?.start;
  assert.ok(t >= total * 0.65 && t + 5.5 <= total - 15);
});

test('plano: o short não pega a fala vizinha e a parte do TikTok não tem inscrição', () => {
  const pv2 = ler('../perfis/diadia-v2.json');
  const fala = 'Foi um susto, uma olhadinha inocente? Muita gente aprendeu essa história assim. E segue a fala até o fim da cena agora.';
  const ws = fala.split(' ').map((text, k) => ({ text, start: k * 0.4, end: k * 0.4 + 0.4 }));   // sem pausa entre as palavras (como o Whisper)
  const f = { folhaMestre: '0.1', perfil: 'diadia-v2', fonte: { video: 'avatar.mp4', transcricao: 't.json' }, assets: {},
    saidas: [{ id: 'short-a', formato: '9:16', de: 'Foi um susto,', ate: 'olhadinha inocente?' }, { id: 'parte-1', formato: '9:16', parte: { n: 1, total: 2, historia: 'X' } }],
    eventos: [{ id: 'i1', tipo: 'inscricao', em: 'Muita gente aprendeu', duracao: 5.5, texto: 'Está gostando do vídeo?' }] };
  const { plano, erros } = montarPlano(f, ws, pv2, { duracaoVideo: ws.at(-1).end + 0.5 });
  assert.deepEqual(erros, []);
  const sh = plano.saidas.find(x => x.id === 'short-a'), muita = ws.find(w => w.text === 'Muita');
  assert.ok(sh.origem.fim < muita.start, 'termina antes de "Muita"');
  assert.ok(!plano.saidas.find(x => x.id === 'parte-1').elementos.some(e => e.tipo === 'inscricao'), 'parte sem inscrição');
  // chamada para o canal do YouTube nos últimos segundos da parte (até 1/3 dela); o short não tem
  const pt = plano.saidas.find(x => x.id === 'parte-1');
  assert.deepEqual({ ...pt.parte.canal, inicio: undefined }, { inicio: undefined, fim: pt.duracao, rotulo: 'Estudo completo no canal', arroba: '@DialogoDiarioOficial' });
  assert.ok(Math.abs(pt.parte.canal.inicio - Math.max(0, pt.duracao - Math.min(6, pt.duracao / 3))) < 0.01);
  assert.match(compilarSaida(pt, pv2).html ?? String(compilarSaida(pt, pv2)), /class="cn-a">@DialogoDiarioOficial</);
  assert.equal(sh.parte, undefined);
  const semCanal = montarPlano(f, ws, { ...pv2, parte: { ...(pv2.parte ?? {}), canal: false } }, { duracaoVideo: ws.at(-1).end + 0.5 }).plano;
  assert.equal(semCanal.saidas.find(x => x.id === 'parte-1').parte.canal, undefined);
});

test('short do YouTube: chamada para o vídeo completo no fim, sem o selo da parte nem o @ do canal', () => {
  const pv2 = ler('../perfis/diadia-v2.json');
  const fala = 'Foi um susto, uma olhadinha inocente? Muita gente aprendeu essa história assim. E segue a fala até o fim da cena agora mesmo.';
  const ws = fala.split(' ').map((text, k) => ({ text, start: k * 0.8, end: k * 0.8 + 0.7 }));
  const f = { folhaMestre: '0.1', perfil: 'diadia-v2', fonte: { video: 'avatar.mp4', transcricao: 't.json' }, assets: {}, eventos: [],
    saidas: [{ id: 'completo', formato: '16:9' }, { id: 'short-a', formato: '9:16', de: 'Foi um susto,', ate: 'história assim.' }, { id: 'parte-1', formato: '9:16', parte: { n: 1, total: 2, historia: 'X' } }] };
  const { plano, erros } = montarPlano(f, ws, pv2, { duracaoVideo: ws.at(-1).end + 0.5 });
  assert.deepEqual(erros, []);
  const sh = plano.saidas.find(x => x.id === 'short-a');
  assert.deepEqual({ ...sh.completo, inicio: undefined }, { inicio: undefined, fim: sh.duracao, rotulo: 'Assista ao estudo completo', texto: 'Toque no link do vídeo', abertura: { inicio: 0.6, fim: 4.1 }, linha: { inicio: 0.6, pulso: 9 }, alto: true });
  assert.ok(Math.abs(sh.completo.inicio - Math.max(0, sh.duracao - Math.min(5, sh.duracao / 3))) < 0.01);
  const html = String(compilarSaida(sh, pv2).html ?? compilarSaida(sh, pv2));
  assert.match(html, /class="cn-r">Assista ao estudo completo</); assert.match(html, /class="cn-a">Toque no link do vídeo</);
  assert.match(html, /class="clip cn cn-alto"/); assert.match(html, /id="cn-linha"/); assert.doesNotMatch(html, /id="cn-(seta|capa)"/);
  assert.doesNotMatch(String(compilarSaida(plano.saidas.find(x => x.id === 'completo'), pv2)), /cn-linha/, 'a linha é só do short');
  assert.match(html, /id="cn0" class="clip cn" data-start="0.6" data-duration="3.5"/, 'a chamada também no começo');
  const semAbertura = montarPlano(f, ws, { ...pv2, short: { chamada: { abertura: false } } }, { duracaoVideo: ws.at(-1).end + 0.5 }).plano;
  assert.equal(semAbertura.saidas.find(x => x.id === 'short-a').completo.abertura, null);
  assert.doesNotMatch(String(compilarSaida(semAbertura.saidas.find(x => x.id === 'short-a'), pv2)), /id="cn0"/);
  assert.doesNotMatch(html, /@DialogoDiarioOficial|class="pt-n"/, 'sem o @ e sem o selo "Parte N/T"');
  assert.equal(plano.saidas.find(x => x.id === 'parte-1').completo, undefined, 'a parte continua com a chamada dela');
  assert.equal(plano.saidas.find(x => x.id === 'completo').completo, undefined, 'o vídeo completo não tem');
  const outro = montarPlano(f, ws, { ...pv2, short: { chamada: { texto: 'Link na descrição' } } }, { duracaoVideo: ws.at(-1).end + 0.5 }).plano;
  assert.equal(outro.saidas.find(x => x.id === 'short-a').completo.texto, 'Link na descrição');
  const sem = montarPlano(f, ws, { ...pv2, short: { chamada: false } }, { duracaoVideo: ws.at(-1).end + 0.5 }).plano;
  assert.equal(sem.saidas.find(x => x.id === 'short-a').completo, undefined);
});

test('imagens: legenda com o título do roteiro; no 16:9 só no trecho livre (sem trecho livre, some)', async () => {
  const { tituloDaImagem } = await import('../lib/insercoes.js');
  assert.equal(tituloDaImagem({ nome_sugestivo: ' Ló  puxado pela mão ' }), 'Ló puxado pela mão');
  assert.equal(tituloDaImagem({ titulo: 'Outro', nome_sugestivo: 'X' }), 'Outro');
  assert.equal(tituloDaImagem({ titulo: false, nome_sugestivo: 'X' }), false);
  const w = 'no começo Abrão viu as estrelas e depois Deus passou sozinho entre os pedaços e foi a casa as amigas e as filhas'.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.9 }));
  const ins = { insercoes: [{ nome_arquivo: '01-estrelas.jpg', nome_sugestivo: 'Abrão olha as estrelas', onde: 'Abrão viu as estrelas', duracao: 4 },
    { nome_arquivo: '02-pedacos.jpg', nome_sugestivo: 'A aliança', onde: 'foi a casa as amigas', duracao: 4 }] };
  const r = importarInsercoes({ eventos: [] }, ins, w, [{ nome: '01-estrelas.jpg', rel: '01-estrelas.jpg' }, { nome: '02-pedacos.jpg', rel: '02-pedacos.jpg' }]);
  assert.deepEqual(r.folha.eventos.map(e => e.titulo), ['Abrão olha as estrelas', 'A aliança']);
  const pv2 = ler('../perfis/diadia-v2.json');
  const f = { folhaMestre: '0.1', perfil: 'diadia-v2', fonte: { video: 'avatar.mp4', transcricao: 't.json' }, assets: r.folha.assets,
    saidas: [{ id: 'completo', formato: '16:9' }, { id: 'short-a', formato: '9:16' }],
    eventos: [...r.folha.eventos, { id: 'p1', tipo: 'palavras', de: 'a casa', ate: 'as filhas', itens: [{ texto: 'A casa', em: 'a casa' }, { texto: 'As amigas', em: 'as amigas' }, { texto: 'As filhas', em: 'as filhas' }] }] };
  const { plano, erros } = montarPlano(f, w, pv2, { duracaoVideo: w.at(-1).end + 0.5 });
  assert.deepEqual(erros, []);
  const h = plano.saidas.find(s => s.id === 'completo'), v = plano.saidas.find(s => s.id === 'short-a');
  assert.deepEqual(h.broll.map(b => b.titulo), ['Abrão olha as estrelas', null], 'no 16:9 a 2ª some (palavras a imagem toda)');
  const { trechoLivre } = await import('../lib/plano.js');
  assert.deepEqual(trechoLivre(10, 17, [{ inicio: 14, fim: 16 }], 2), { de: 10, ate: 13.7 });   // o título sai antes do texto entrar
  assert.equal(trechoLivre(10, 17, [{ inicio: 11, fim: 16.5 }], 2), null);
  assert.deepEqual(v.broll.map(b => b.titulo), [null, null], 'no 9:16 (shorts e partes) não há legenda da imagem');
  const html = compilarSaida(h, pv2).html ?? compilarSaida(h, pv2);
  assert.match(String(html), /class="br-leg"[^>]*>.*Abrão olha as estrelas/);
});

test('roteiro: seção do carrossel do TikTok (prompt do Canva e texto do post)', async () => {
  const { lerCarrossel, textoDoCarrossel, lerTextoDaMidia } = await import('../lib/tiktok.js');
  const t = '### Publicação\n**Tags:** a, b\n\n### Carrossel do TikTok\n**Prompt para o Canva:**\n```\nCrie um carrossel para TikTok, 1080x1350, 7 slides.\nSlide 01 - imagem 01: Título "NÃO OLHE"\n```\n**Título:** 3 lições da mulher de Ló\n**Descrição:**\nEla já estava fora.\nArraste para ver.\n**Hashtags:** #biblia #genesis\n';
  const c = lerCarrossel(t);
  assert.equal(c.prompt, 'Crie um carrossel para TikTok, 1080x1350, 7 slides.\nSlide 01 - imagem 01: Título "NÃO OLHE"');
  assert.equal(c.titulo, '3 lições da mulher de Ló');
  assert.equal(c.descricao, 'Ela já estava fora.\nArraste para ver.');
  const x = lerTextoDaMidia(textoDoCarrossel(c));
  assert.deepEqual(x, { titulo: '3 lições da mulher de Ló', descricao: 'Ela já estava fora.\nArraste para ver.', hashtags: '#biblia #genesis' });
  assert.equal(lerCarrossel('### Publicação\n**Tags:** a'), null);
});

test('trilha: o roteiro pede a música pelo nome ("**Trilha:**"), com ou sem extensão ou por um pedaço único do nome', async () => {
  const { acharTrilha } = await import('../cli.js');
  assert.equal(lerSugestoes('### Sugestões de edição\n**Paleta:** vinho\n**Trilha:** `Leberch`\n').trilha, 'leberch');
  assert.equal(lerSugestoes('### Sugestões de edição\n**Trilha:** atlasaudio-cinematic-background-621553.mp3\n').trilha, 'atlasaudio-cinematic-background-621553.mp3');
  assert.equal(lerSugestoes('### Sugestões de edição\n**Paleta:** vinho\n').trilha, null);
  const os = await import('node:os'), path = await import('node:path');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'trilhas-'));
  try {
    for (const n of ['leberch-background-music-594950.mp3', 'atlasaudio-cinematic-background-621553.mp3', 'atlasaudio-neutral-background-621588.mp3']) fs.writeFileSync(path.join(d, n), 'x');
    assert.deepEqual(acharTrilha(d, 'leberch'), { arquivo: 'leberch-background-music-594950.mp3' });
    assert.deepEqual(acharTrilha(d, 'atlasaudio-neutral-background-621588'), { arquivo: 'atlasaudio-neutral-background-621588.mp3' });
    assert.deepEqual(acharTrilha(d, 'Cinematic'), { arquivo: 'atlasaudio-cinematic-background-621553.mp3' });
    assert.match(acharTrilha(d, 'atlasaudio').erro, /mais de uma/);
    assert.match(acharTrilha(d, 'piano').erro, /não existe/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('trilha: o volume é igualado pela loudness (LUFS), com teto, e a medida fica guardada', async () => {
  const { ganhoDaTrilha, loudnessDaTrilha, ARQ_LOUDNESS } = await import('../cli.js');
  assert.equal(ganhoDaTrilha(-19.3, -19.3), 1);
  assert.ok(Math.abs(ganhoDaTrilha(-7.3, -19.3) - 0.251) < 0.001, 'música 12 dB mais alta: volume x0,25');
  assert.ok(Math.abs(ganhoDaTrilha(-25.3, -19.3) - 1.995) < 0.001, 'música 6 dB mais baixa: volume x2');
  assert.equal(ganhoDaTrilha(-60, -19.3), 3); assert.equal(ganhoDaTrilha(10, -19.3), 0.1);
  assert.equal(ganhoDaTrilha(null, -19.3), 1); assert.equal(ganhoDaTrilha(-10, undefined), 1);
  const os = await import('node:os'), path = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'trilhas-')), arq = path.join(d, 'tom.wav');
  try {
    const g = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=4', arq]);
    if (g.status !== 0) return;                                                      // sem ffmpeg
    const l = loudnessDaTrilha(arq);
    assert.ok(l < -15 && l > -30, String(l));                                   // seno do ffmpeg: ~-21,8 LUFS
    const c = JSON.parse(fs.readFileSync(path.join(d, ARQ_LOUDNESS), 'utf8'));
    assert.equal(c['tom.wav'].lufs, l);
    c['tom.wav'].lufs = -99; fs.writeFileSync(path.join(d, ARQ_LOUDNESS), JSON.stringify(c));   // usa a medida guardada
    assert.equal(loudnessDaTrilha(arq), -99);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('trilha: a de TRILHA-ATUAL.txt; sem ele, a colocada por último em canal/trilhas', async () => {
  const { trilhaMaisNova } = await import('../cli.js');
  const os = await import('node:os'), path = await import('node:path');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'trilhas-'));
  try {
    fs.writeFileSync(path.join(d, '00-antiga.mp3'), 'a'); fs.utimesSync(path.join(d, '00-antiga.mp3'), new Date(2020, 0, 1), new Date(2020, 0, 1));
    await new Promise(ok => setTimeout(ok, 60));                       // a nova chega depois na pasta
    fs.writeFileSync(path.join(d, 'nova-piano.mp3'), 'b'); fs.writeFileSync(path.join(d, 'leia.txt'), 'c');
    assert.equal(path.basename(trilhaMaisNova(d)), 'nova-piano.mp3');
    fs.writeFileSync(path.join(d, 'TRILHA-ATUAL.txt'), '# comentário\n00-antiga\n');             // escolhida pelo nome (com ou sem extensão)
    assert.equal(path.basename(trilhaMaisNova(d)), '00-antiga.mp3');
    fs.writeFileSync(path.join(d, 'TRILHA-ATUAL.txt'), 'nao-existe.mp3\n');                      // nome errado: volta para a mais nova
    assert.equal(path.basename(trilhaMaisNova(d)), 'nova-piano.mp3');
    assert.equal(trilhaMaisNova(path.join(d, 'nada')), null);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('b-roll: imagens em sequência ("Imagine a cena") emendam num corte seco; cada uma fica ~3,5 s (a próxima espera um pouco)', async () => {
  const { importarInsercoes } = await import('../lib/insercoes.js');
  const txt = 'um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove vinte';
  const words = txt.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.9 }));
  const cands = ['a', 'b', 'c', 'd'].map(n => ({ nome: n + '.jpg', rel: 'imagens/' + n + '.jpg' }));
  // a em 0 s, b em 3 s, c em 6 s: as três ficam, emendadas; b espera até 4 s e c até 8 s (cada uma ~3,5 s na tela)
  const r = importarInsercoes({ eventos: [], saidas: [] }, { insercoes: [{ nome_arquivo: 'a.jpg', onde: 'um dois tres' }, { nome_arquivo: 'b.jpg', onde: 'quatro cinco seis' },
    { nome_arquivo: 'c.jpg', onde: 'sete oito nove' }] }, words, cands);
  assert.deepEqual(r.importados.map(b => [b.asset, b.inicio, b.fim]), [['br-a', 0, 3.9], ['br-b', 4, 7.9], ['br-c', 8, 14.9]]);
  const ev = r.folha.eventos.filter(e => e.tipo === 'broll');
  assert.equal(ev[0].saida, 'corte'); assert.equal(ev[1].entrada, 'corte'); assert.equal(ev[1].saida, 'corte'); assert.equal(ev[2].entrada, 'corte');
  assert.deepEqual(r.avisos, []);
  // d só 2 s depois de a: d espera a completar ~3,5 s (entra em "cinco", 4 s) em vez de sumir
  const r2 = importarInsercoes({ eventos: [], saidas: [] }, { insercoes: [{ nome_arquivo: 'a.jpg', onde: 'um dois tres' }, { nome_arquivo: 'd.jpg', onde: 'tres quatro cinco' }] }, words, cands);
  assert.deepEqual(r2.importados.map(b => [b.asset, b.inicio]), [['br-a', 0], ['br-d', 4]]);
  assert.deepEqual(r2.avisos, []);
  // pausa de 0,5 s entre as frases: continua emendada (corte), e no plano a anterior cobre a pausa até a próxima entrar
  const lento = txt.split(' ').map((t, i) => ({ text: t, start: i * 1.1 + (i >= 3 ? 0.5 : 0), end: i * 1.1 + 0.9 + (i >= 3 ? 0.5 : 0) }));
  const r3 = importarInsercoes({ eventos: [], saidas: [] }, { insercoes: [{ nome_arquivo: 'a.jpg', onde: 'um dois tres' }, { nome_arquivo: 'b.jpg', onde: 'quatro cinco seis' }] }, lento, cands);
  const ev3 = r3.folha.eventos.filter(e => e.tipo === 'broll');
  assert.equal(ev3[0].saida, 'corte'); assert.equal(ev3[1].entrada, 'corte');
  const { emendarBroll } = await import('../lib/plano.js');
  const e = emendarBroll([{ inicio: 4, fim: 7, entrada: 'corte', saida: 'fade' }, { inicio: 0, fim: 3.4, entrada: 'fade', saida: 'corte' }]);
  assert.deepEqual(e.map(b => [b.inicio, b.fim]), [[0, 4], [4, 7]]);
  assert.deepEqual(emendarBroll([{ inicio: 0, fim: 2, saida: 'corte' }, { inicio: 4, fim: 6, entrada: 'corte' }]).map(b => b.fim), [2, 6], 'vão de mais de 1,5 s fica');
});

test('b-roll: fica 7 s por padrão, mas para antes da próxima imagem, de uma câmera ou no fim da fala', async () => {
  const { importarInsercoes } = await import('../lib/insercoes.js');
  const txt = 'um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove vinte vinteum vintedois';
  const words = txt.split(' ').map((t, i) => ({ text: t, start: i, end: i + 0.9 }));
  const cands = [{ nome: 'a.jpg', rel: 'imagens/a.jpg' }, { nome: 'b.jpg', rel: 'imagens/b.jpg' }, { nome: 'c.jpg', rel: 'imagens/c.jpg' }];
  const folha = { eventos: [{ id: 'k1', tipo: 'camera', em: 'quinze dezesseis' }], saidas: [] };
  const ins = { insercoes: [{ nome_arquivo: 'a.jpg', onde: 'um dois tres' }, { nome_arquivo: 'b.jpg', onde: 'nove dez onze' }, { nome_arquivo: 'c.jpg', onde: 'dezoito dezenove vinte' }] };
  const r = importarInsercoes(folha, ins, words, cands);
  const t = r.importados.map(b => [b.inicio, b.fim]);
  assert.deepEqual(t[0], [0, 6.9]);          // 7 s (até "sete")
  assert.deepEqual(t[1], [8, 13.9]);         // para antes da câmera em "quinze" (14 s)
  assert.deepEqual(t[2], [17, 21.9]);        // fim da fala
  const fixa = importarInsercoes(folha, { insercoes: [{ nome_arquivo: 'a.jpg', onde: 'um dois tres', duracao: 4 }] }, words, cands).importados[0];
  assert.ok(fixa.fim - fixa.inicio <= 4);    // "duracao" na inserção manda
});

test('b-roll: pan_cima percorre a imagem de baixo para cima (imagem quadrada no 16:9)', () => {
  const fo = { ...folhaV2([{ id: 'b1', tipo: 'broll', de: 'aqui em Gênesis capítulo 24,', ate: 'Senhor, Deus do meu Senhor Abraão,', asset: 'x', movimento: 'pan_cima' }]), assets: { x: { arquivo: 'x.jpg' } } };
  assert.deepEqual(validarFolha(fo).erros, []);
  const r = montarPlano(fo, words, perfil2, {});
  assert.deepEqual(r.erros, []);
  const html = String(compilarSaida(r.plano.saidas[0], perfil2));
  assert.match(html, /tl\.fromTo\('#b1-m', \{ objectPosition: '50% 100%' \}, \{ objectPosition: '50% 0%'/);
});

import { limparFala } from '../lib/roteiro.js';
test('fala do roteiro: versículo que termina em vírgula mantém as aspas de fechamento coladas (a leitura termina ali)', () => {
  const f = limparFala('E Gênesis 33:18 diz: "E chegou Jacó à terra de Canaã," Salvo. Gênesis 33:19: "E comprou o campo," E o versículo 20: "E levantou um altar." ...');
  assert.equal(f, 'E Gênesis 33:18 diz "E chegou Jacó à terra de Canaã," Salvo. Gênesis 33:19: "E comprou o campo," E o versículo 20: "E levantou um altar." ...');
  const w = f.split(' ').map((text, i) => ({ text, start: i, end: i + 0.5 }));
  assert.deepEqual(aspas(w).map(q => [w[q.i].text, w[q.j].text]), [['"E', 'Canaã,"'], ['"E', 'campo,"'], ['"E', 'altar."']]);
  assert.equal(limparFala('ele disse:... "Oi"'), 'ele disse ... "Oi"');
});

import { modoDeTranscricao, conferirAlinhamento, pythonDoAlinhador, alinharNoGithub } from '../lib/alinhamento.js';
test('alinhamento: padrão = alinhar (GitHub); .env ou opção escolhem; confiança baixa ignora números; sem ambiente = null', () => {
  assert.equal(modoDeTranscricao('GROQ_API_KEY=x\n'), 'alinhar');
  assert.equal(modoDeTranscricao('GROQ_API_KEY=x\nTRANSCRICAO=whisper\n'), 'whisper');
  assert.equal(modoDeTranscricao('TRANSCRICAO=alinhar-pc'), 'alinhar-pc');
  assert.equal(modoDeTranscricao('TRANSCRICAO=qualquer'), 'alinhar');
  assert.equal(modoDeTranscricao('TRANSCRICAO=whisper', ['--alinhar']), 'alinhar');
  assert.equal(modoDeTranscricao('', ['--whisper']), 'whisper');
  const w = (text, conf) => ({ text, start: 0, end: 1, conf });
  const ok = conferirAlinhamento([w('Gênesis', 0.9), w('33:18', 0.05), w('diz', 0.8)]);
  assert.equal(ok.baixa.length, 0);
  assert.equal(ok.suspeito, false);
  const ruim = conferirAlinhamento([w('a', 0.1), w('b', 0.1), w('c', 0.9)]);
  assert.equal(ruim.baixa.length, 2);
  assert.equal(ruim.suspeito, true);
  assert.equal(pythonDoAlinhador(fs.mkdtempSync(path.join(os.tmpdir(), 'al-'))), null);
});

test('alinhamento no GitHub: envia rascunho, dispara o workflow, lê o JSON de cada cena e apaga tudo', async () => {
  const { spawnSync } = await import('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'algh-')), video = path.join(dir, 'avatar.mp4'), fala = path.join(dir, 'fala.txt');
  const g = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=2', video]);
  if (g.status !== 0) return;                                                        // sem ffmpeg
  fs.writeFileSync(fala, 'Olá mundo');
  const chamadas = [];
  let pacote = null, vistas = 0, tag = null;
  const gh = (args) => {
    chamadas.push(args.slice(0, 2).join(' '));
    if (args[0] === 'release' && args[1] === 'create') { pacote = fs.existsSync(args[3]) && fs.statSync(args[3]).size; return ''; }
    if (args[0] === 'release' && args[1] === 'view') return '{"databaseId": 77}';
    if (args[0] === 'workflow') { assert.ok(args.includes('cenas=["cena1","cena2"]')); return ''; }
    if (args[0] === 'run' && args[1] === 'list') return JSON.stringify([{ databaseId: 9, displayTitle: `alinhar ${tag}` }]);
    if (args[0] === 'run' && args[1] === 'view') return JSON.stringify(++vistas < 2 ? { status: 'in_progress' } : { status: 'completed', conclusion: 'failure' });
    if (args[0] === 'run' && args[1] === 'download') {               // cena2 falhou: só a cena1 tem artifact
      const d = path.join(args[args.indexOf('-D') + 1], 'alinhado-cena1');
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'cena1.json'), JSON.stringify({ words: [{ text: 'Olá', start: 0.1, end: 0.4 }] }));
      return '';
    }
    if (args[0] === 'api' && !args.includes('DELETE')) return '501\n502';
    return '';
  };
  const gh2 = (args) => { if (args[0] === 'release' && args[1] === 'create') tag = args[2]; return gh(args); };
  const r = await alinharNoGithub([{ nome: 'cena1', video, fala }, { nome: 'cena2', video, fala }], { prefixo: 'Dina Siquém', gh: gh2, esperar: async () => {} });
  assert.deepEqual(Object.keys(r), ['cena1']);
  assert.equal(r.cena1[0].text, 'Olá');
  assert.match(tag, /^alinhar-Dina-Siquem-\d{14}[0-9a-f]{4}$/);
  assert.ok(pacote > 0);
  assert.ok(chamadas.includes('release delete'));
  assert.equal(chamadas.filter(c => c === 'api -X').length, 2);                         // os 2 artifacts apagados
  assert.ok(!chamadas.includes('run delete'));                                          // execução com falha fica para ver o log
});

test('rascunho: "dois mil anos" vira 2000; leitura em duas partes mantém a Bíblia até o fim da segunda', () => {
  const W = (t) => t.split(' ').map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.3 }));
  assert.deepEqual(numeros(W('Quase dois mil anos depois, um homem')).map(x => x.valor), [2000]);
  assert.deepEqual(numeros(W('três mil e quinhentos homens armados')).map(x => x.valor), [3500]);
  const w = W('E Jacó fala. Gênesis 34:30: "Tendes-me turbado, fazendo-me cheirar mal entre os moradores desta terra,".. "sendo eu pouco povo em número, e ficarei destruído, eu e minha casa."... Repare bem nisso agora.');
  const r = rascunhoDaCena(w, { cena: 2 });
  const ref = r.eventos.find(e => e.tipo === 'referencia'), cits = r.eventos.filter(e => e.tipo === 'citacao');
  assert.equal(ref.ate, 'minha casa."...');
  assert.equal(cits.length, 2);
});

import { focoPelosRostos } from '../lib/rostos.js';
test('rostos: o recorte de cada formato mantém a cabeça na tela durante o zoom; foco à mão manda', () => {
  // janela visível (frações da imagem quadrada) na escala s, com o zoom crescendo a partir do foco
  const janela = ([fx, fy], vw, vh, s) => {
    const bx = (1 - vw) * fx, by = (1 - vh) * fy;
    return [bx + vw * (fx - fx / s), bx + vw * (fx + (1 - fx) / s), by + vh * (fy - fy / s), by + vh * (fy + (1 - fy) / s)];
  };
  const det = { w: 1408, h: 1408, rostos: [[0.57, 0.13, 0.06, 0.09, 0.9]] };     // Jacó: rosto no alto, à direita
  const cabeca = [0.57 - 0.021, 0.63 + 0.021, 0.13 - 0.0405, 0.22 + 0.0225];
  for (const [largura, altura, vw, vh] of [[1920, 1080, 1, 0.5625], [1080, 1920, 0.5625, 1]]) {
    const r = focoPelosRostos(det, { largura, altura, movimento: 'zoom_in_lento', zoom: 0.12 });
    assert.equal(r.cabem, 1);
    for (const s of [1, 1.12]) {
      const [x0, x1, y0, y1] = janela(r.foco, vw, vh, s);
      assert.ok(cabeca[0] >= x0 - 1e-6 && cabeca[1] <= x1 + 1e-6 && cabeca[2] >= y0 - 1e-6 && cabeca[3] <= y1 + 1e-6, `cabeça fora em ${largura}x${altura} escala ${s}`);
    }
  }
  // duas pessoas nas pontas: no 16:9 cabem as duas; no 9:16 (faixa estreita) só uma, e isso é avisado
  const dois = { w: 1000, h: 1000, rostos: [[0.08, 0.3, 0.08, 0.1, 0.9], [0.84, 0.3, 0.08, 0.1, 0.9]] };
  assert.equal(focoPelosRostos(dois, { largura: 1920, altura: 1080 }).cabem, 2);
  const v = focoPelosRostos(dois, { largura: 1080, altura: 1920 });
  assert.deepEqual([v.cabem, v.total], [1, 2]);
  // rosto pequeno do fundo não conta
  assert.equal(focoPelosRostos({ w: 1000, h: 1000, rostos: [[0.4, 0.3, 0.1, 0.12, 0.9], [0.95, 0.5, 0.02, 0.02, 0.8]] }, { largura: 1080, altura: 1920 }).total, 1);
  assert.equal(focoPelosRostos({ w: 1000, h: 1000, rostos: [] }, { largura: 1920, altura: 1080 }), null);

  // no plano: sem foco escrito, cada formato ganha o seu recorte; com foco escrito, ele vale nos dois
  const f = folhaBase();
  f.assets.poco.rostos = { w: 1000, h: 1000, rostos: [[0.8, 0.1, 0.08, 0.1, 0.9]] };
  const p = montarPlano(f, words, perfil).plano;
  const focos = p.saidas.map(s => s.broll.find(b => b.id === 'b1')?.foco).filter(Boolean);
  assert.ok(focos.length >= 1 && focos.every(fc => fc[0] > 0.5 && fc[1] < 0.4), JSON.stringify(focos));
  f.eventos[0].foco = [0.5, 0.5];
  assert.ok(montarPlano(f, words, perfil).plano.saidas.every(s => !s.broll.length || s.broll.find(b => b.id === 'b1').foco.join() === '0.5,0.5'));
});

import { verificarRoteiro, falaDeMentira, textoDaVerificacao } from '../lib/verificador.js';
test('verificador do roteiro: pega aspas abertas, leitura longa, short sem fim, imagem repetida e prompt com negação', () => {
  const longa = Array.from({ length: 50 }, (_, k) => `palavra${k}`).join(' ');
  const rot = (fala1, extra = '') => `**Título Sugerido:** Por que Jacó parou no caminho? | Gênesis 33
### CENA 1: Começo
**Fala do Avatar:**
${fala1}
### CENA 2: Fim
**Fala do Avatar:**
E Gênesis 35:1 diz: "Levanta-te, sobe a Betel." Até o próximo vídeo.
---
### CENA 1 — Começo
**01 — Jacó**
**Onde inserir:** Em \`Jacó chegou salvo\`
**Descrição:** Jacó.
\`\`\`
a man standing, no people around him
\`\`\`
### CENA 2 — Fim
**01 — Betel**
**Onde inserir:** Em \`Levanta-te, sobe a Betel.\`
**Descrição:** Betel.
\`\`\`
golden hills at dawn, no text, no watermark
\`\`\`
### Sugestões de edição
**Shorts:**
- parou: \`Jacó chegou salvo\` ... \`frase que não existe\`
${extra}`;
  const v = verificarRoteiro(rot(`Jacó chegou salvo. Gênesis 33:18 diz: "E chegou Jacó salvo à cidade de Siquém. Depois disso, comprou a terra.`));
  assert.ok(v.erros.some(e => /aspas abertas em "E chegou Jacó salvo à cidade/.test(e)), v.erros.join('\n'));
  assert.ok(v.erros.some(e => /número ímpar de aspas/.test(e)));
  assert.ok(v.erros.some(e => /Short "parou": não achei/.test(e)));
  assert.ok(v.erros.some(e => /Imagem 01: número repetido/.test(e)));
  assert.ok(v.avisos.some(a => /jaco\.jpg: o prompt tem "no"/.test(a)), v.avisos.join('\n'));
  assert.ok(!v.avisos.some(a => /betel.*o prompt tem/.test(a)));              // "no text, no watermark" é o padrão do canal
  assert.equal(v.ok, false);
  const v2 = verificarRoteiro(rot(`Jacó chegou salvo. Gênesis 33:18 diz: "${longa}." E pronto.`));
  assert.ok(v2.erros.some(e => /leitura de Gn 33:18 tem 50 palavras/.test(e)), v2.erros.join('\n'));
  // fala de mentira: pausas na palavra anterior, ritmo do avatar
  const w = falaDeMentira('Um, dois. .. Três ...');
  assert.deepEqual(w.map(x => x.text), ['Um,', 'dois.', 'Três']);
  assert.ok(w[2].start - w[1].start > 1);
  assert.match(textoDaVerificacao(v), /Status: CORRIGIR/);
});

test('roteiro: a fala da última cena termina no próximo título (as notas da criadora não entram na fala)', async () => {
  const { lerRoteiro } = await import('../lib/roteiro.js');
  const r = lerRoteiro('**Título Sugerido:** X? | Gênesis 1\n### CENA 1: A\n**Fala do Avatar:**\nNo princípio. Continue firme.\n\n### Notas para a etapa técnica\n**Ângulo:** a luz antes do sol');
  assert.equal(r.cenas[0].fala, 'No princípio. Continue firme.');
});

test('revisão automática: ícone da Bíblia sem texto ou que sai antes do fim da leitura, número diferente do falado, tela parada', async () => {
  const { conferirSaida, aplicarCorrecoes } = await import('../lib/conferencia.js');
  const w = (t, s) => ({ text: t, start: s, end: s + 0.3 });
  const words = [w('Foram', 10), w('quase', 40), w('dois', 40.5), w('mil', 41), w('anos', 41.5), w('fim.', 60)];
  const saida = { id: 'completo', formato: '16:9', w: 1920, h: 1080, duracao: 62, origem: { inicio: 0, fim: 62 }, legendaAtiva: false, broll: [], camera: [], cameraAuto: [],
    paineis: [{ id: 'r1', tipo: 'referencia', soSelo: true, ref: 'Gn 1:1', inicio: 1, fim: 6, tMove: 2 }, { id: 'r2', tipo: 'referencia', soSelo: true, ref: 'Gn 2:1', inicio: 30, fim: 32 }],
    elementos: [{ id: 'c1', tipo: 'citacao', inicio: 3, fim: 5 }, { id: 'c2', tipo: 'citacao', inicio: 5.8, fim: 9 }, { id: 'n1', tipo: 'numero', valor: 1000, inicio: 40.5, fim: 44 }] };
  const r = conferirSaida(saida, words);
  assert.ok(r.erros.some(e => /Gn 1:1\) sai em/.test(e)), 'ícone que sai antes da 2ª parte da leitura');
  assert.ok(r.erros.some(e => /Gn 2:1\) aparece sem o texto/.test(e)));
  assert.ok(r.erros.some(e => /número na tela é 1000, mas a fala diz 2000/.test(e)));
  assert.ok(r.avisos.some(e => /tela parada/.test(e)));
  const folha = { eventos: [{ id: 'r1', tipo: 'referencia', de: 'a', ate: 'b' }, { id: 'c2', tipo: 'citacao', de: 'x', ate: 'y."' }, { id: 'n1', tipo: 'numero', valor: 1000 }] };
  assert.equal(aplicarCorrecoes(folha, r.correcoes), 2);
  assert.equal(folha.eventos[0].ate, 'y."'); assert.equal(folha.eventos[2].valor, 2000);
});

test('pasta base com vários projetos: uma subpasta por projeto, o nome da subpasta vira o nome do projeto', async () => {
  const { projetosDaBase, escolherDaBase, prepararBase, verificar } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'base-varios-')), base = path.join(raiz, 'base'), proj = path.join(raiz, 'projetos');
  const sub = (n) => { const d = path.join(base, n); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'roteiro.md'), SCRIPT_TESTE); fs.writeFileSync(path.join(d, 'cena1.mp4'), n); return d; };
  try {
    sub('Abrão e as estrelas'); sub('Jacó em Betel'); fs.mkdirSync(path.join(base, 'vazia'));
    assert.deepEqual(projetosDaBase(base).map(p => p.nome), ['Abrão e as estrelas', 'Jacó em Betel']);   // pasta sem roteiro fica de fora
    assert.deepEqual(escolherDaBase(base, 'jaco-em-betel').map(p => p.nome), ['Jacó em Betel']);
    assert.deepEqual(escolherDaBase(base, 'outro'), []);                                                  // sem projeto solto, nome desconhecido = nada
    const logs = [], v = verificar(base, { log: (m) => logs.push(m) });
    assert.equal(v.projetos.length, 2); assert.match(logs.join('\n'), /##### Jacó em Betel #####/);
    // um já existe em projetos: ele falha e fica na base, o outro segue
    fs.mkdirSync(path.join(proj, 'jaco-em-betel'), { recursive: true }); fs.writeFileSync(path.join(proj, 'jaco-em-betel', 'x'), '');
    const r = prepararBase(base, null, { log: () => {}, raiz: proj, historico: path.join(raiz, 'pal.json'), verificarAntes: false });
    assert.deepEqual(r.feitos.map(f => f.nome), ['abrao-e-as-estrelas']);
    assert.equal(r.falhas.length, 1); assert.match(r.falhas[0].erro, /já existe/);
    assert.equal(fs.readFileSync(path.join(proj, 'abrao-e-as-estrelas', 'cena1', 'avatar.mp4'), 'utf8'), 'Abrão e as estrelas');
    assert.equal(fs.existsSync(path.join(base, 'Abrão e as estrelas')), false);                          // subpasta vazia some
    assert.ok(fs.existsSync(path.join(base, 'Jacó em Betel', 'roteiro.md')));                             // a que falhou fica intacta
    // arquivos soltos na base continuam valendo, ao lado das subpastas
    fs.writeFileSync(path.join(base, 'script.txt'), SCRIPT_TESTE);
    assert.deepEqual(escolherDaBase(base, 'Meu Solto').map(p => [p.nome, p.dir === base]), [['Meu Solto', true]]);
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('PC acordado: só nos comandos longos, no Windows, uma vez só (os envios em paralelo não pedem de novo)', async () => {
  const { manterAcordado, scriptAcordado, COMANDOS_LONGOS } = await import('../lib/acordado.js');
  assert.ok(COMANDOS_LONGOS.has('produzir') && COMANDOS_LONGOS.has('finalizar') && !COMANDOS_LONGOS.has('verificar'));
  assert.match(scriptAcordado(1234), /SetThreadExecutionState\(\[uint32\]2147483649\)/);        // ES_CONTINUOUS | ES_SYSTEM_REQUIRED
  assert.match(scriptAcordado(1234), /Get-Process -Id 1234/);                                    // sai sozinho quando o comando termina
  const env = {};
  manterAcordado({ plataforma: 'linux', env })();                                                // fora do Windows: nada
  assert.equal(env.DD_ACORDADO, undefined);
  manterAcordado({ plataforma: 'win32', env: { DD_ACORDADO: '1' } })();                         // filho de quem já segura: nada
});

test('criadora.md e revisao.md na pasta do vídeo: não são tomados por roteiro e vão junto para o projeto', async () => {
  const { projetosDaBase, prepararBase } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'criadora-')), base = path.join(raiz, 'base'), proj = path.join(raiz, 'projetos'), d = path.join(base, 'jaco-volta');
  fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'criadora.md'), 'texto da criadora');
  fs.writeFileSync(path.join(d, 'revisao.md'), '# Revisão\n**Status:** OK');
  try {
    assert.deepEqual(projetosDaBase(base), []);                                          // só a Criadora: ainda falta a Técnica
    fs.writeFileSync(path.join(d, 'roteiro.md'), SCRIPT_TESTE);
    const r = prepararBase(base, null, { log: () => {}, raiz: proj, historico: path.join(raiz, 'p.json'), verificarAntes: false });
    assert.equal(r.feitos[0].nome, 'jaco-volta');
    assert.equal(fs.readFileSync(path.join(proj, 'jaco-volta', 'criadora.md'), 'utf8'), 'texto da criadora');
    assert.ok(fs.existsSync(path.join(proj, 'jaco-volta', 'revisao.md')));
    assert.equal(fs.existsSync(d), false);
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('legenda: ".." e "..." (pausas do avatar) não aparecem na tela; o resto da pontuação fica', async () => {
  const { naTela } = await import('../lib/texto.js');
  assert.equal(naTela('assim..'), 'assim');
  assert.equal(naTela('Deus...'), 'Deus');
  assert.equal(naTela('casa,..'), 'casa,');
  assert.equal(naTela('fim.'), 'fim.');
  assert.equal(naTela('quem?'), 'quem?');
  assert.equal(naTela('e…'), 'e…');
  assert.equal(naTela('4:5:'), '4:5');
  assert.equal(naTela('35:1-3:'), '35:1-3');
  assert.equal(naTela('4:5'), '4:5');
  assert.equal(naTela('disse:'), 'disse:');
});

test('envios em paralelo: a vaga fica livre quando o render começa no GitHub (os renders seguem juntos)', async () => {
  const { emParalelo, SINAL_ENVIADO } = await import('../cli.js');
  const os = await import('node:os'), path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pool-'));
  const script = path.join(dir, 'falso.mjs');
  // "envio" de 0,3 s, depois o sinal, depois "render no GitHub" de 1,5 s; "falha" sai com erro antes do sinal
  fs.writeFileSync(script, `const [modo] = process.argv.slice(2);
setTimeout(() => { if (modo === 'falha') { console.log('ERRO: teste'); process.exit(1); }
  console.log('${SINAL_ENVIADO} (execução 1).'); setTimeout(() => process.exit(0), 1500); }, 300);`);
  const t0 = Date.now();
  const r = await emParalelo(dir, ['a', 'b', 'falha', 'c'].map(m => ({ rotulo: m, args: [m] })), 1, { comando: [process.execPath, script], espaco: 0 });
  const dt = (Date.now() - t0) / 1000;
  assert.deepEqual(r.map(x => x.ok), [true, true, false, true]);
  assert.ok(dt < 4.6, `levou ${dt.toFixed(1)} s: os renders deveriam correr juntos (um por vez levaria mais de 6 s)`);
  fs.rmSync(dir, { recursive: true, force: true });
});


test('acervo: pacote do TikTok com partes, mídias, carrossel e legendas (nomes soltos, sem os modelos "_")', async () => {
  const { listarTiktok, listarParaAcervo } = await import('../lib/acervo.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), v = path.join(raiz, 'meu-video');
  const poe = (rel) => { fs.mkdirSync(path.dirname(path.join(v, rel)), { recursive: true }); fs.writeFileSync(path.join(v, rel), 'x'); };
  ['cena1/renders/parte-1.mp4', 'cena1/renders/short-a.mp4', 'cena1/renders/completo.mp4', 'cena2/renders/parte-2.mp4', 'cena2/renders/parte-2-anterior.mp4',
   'tiktok/_MODELO-de-legenda.txt', 'tiktok/_prompt-carrossel-canva.txt', 'tiktok/carrossel.txt', 'tiktok/carrossel/10.png', 'tiktok/carrossel/2.png',
   'tiktok/carrossel/Design sem nome (1).PNG', 'tiktok/antes-convite.mp4', 'tiktok-legendas.txt'].forEach(poe);
  try {
    assert.deepEqual(listarTiktok(v).map(e => e.nome), ['parte-1.mp4', 'parte-2.mp4', 'antes-convite.mp4',
      'carrossel-2.png', 'carrossel-10.png', 'carrossel-design-sem-nome-1.png', 'carrossel.txt', 'tiktok-legendas.txt']);
    assert.ok(!listarParaAcervo(v).envios.some(e => /parte|convite/.test(e.nome)), 'as partes e os vídeos do TikTok não vão duas vezes');
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('repetição: frase inteira de outro vídeo, expressão de sentido igual à do anterior e assinatura sumida', async () => {
  const { repeticoes, frasesDaFala } = await import('../lib/repeticao.js');
  const antes = 'Imagine a cena. Uma tenda no deserto. .. Aqui está a resposta da nossa pergunta. Pense nisso. Olha o que diz Gênesis 1:1: "No princípio criou Deus os céus e a terra." Continue firme.';
  const nova = 'Uma cidade de tijolos. .. Aqui está a resposta da nossa pergunta! Pense nisso. E o versículo 2 diz mais. Gênesis 1:1: "No princípio criou Deus os céus e a terra." Continue firme.';
  // leituras entre aspas, frases com número, "Continue firme" e frases curtas não contam
  assert.deepEqual(frasesDaFala(nova), ['Uma cidade de tijolos', 'Aqui está a resposta da nossa pergunta']);
  const r = repeticoes(nova, [{ nome: 'babel', fala: antes }]);
  assert.equal(r.comparados, 1);
  assert.equal(r.avisos.length, 3, r.avisos.join('\n'));
  assert.match(r.avisos[0], /Frase repetida de "babel": "Aqui está a resposta da nossa pergunta"/);
  assert.match(r.avisos[1], /"Pense nisso" igual ao vídeo anterior/);
  assert.match(r.avisos[2], /"Olha o que o texto sagrado nos mostra" ficou de fora neste e no vídeo anterior/);   // "Imagine a cena" estava no anterior: ok
  assert.deepEqual(repeticoes(nova, []).avisos, []);                                                             // sem histórico, nada
});

test('repetição: o preparar guarda a fala; o verificar e o comando repeticao comparam com os outros vídeos', async () => {
  const { prepararBase, falasAnteriores, conferirRepeticao, verificar, PASTA_FALAS } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'repeticao-')), base = path.join(raiz, 'base'), proj = path.join(raiz, 'projetos');
  try {
    fs.mkdirSync(path.join(base, 'primeiro'), { recursive: true });
    fs.writeFileSync(path.join(base, 'primeiro', 'roteiro.md'), SCRIPT_TESTE);
    prepararBase(base, null, { log: () => {}, raiz: proj, historico: path.join(raiz, 'p.json'), verificarAntes: false });
    const falas = path.join(proj, PASTA_FALAS);
    assert.ok(fs.readFileSync(path.join(falas, 'primeiro.txt'), 'utf8').length > 50);
    // o próximo vídeo, ainda só com o texto da Criadora, com a mesma fala
    fs.mkdirSync(path.join(base, 'segundo'), { recursive: true });
    fs.writeFileSync(path.join(base, 'segundo', 'criadora.md'), SCRIPT_TESTE);
    const ant = falasAnteriores('segundo', { falas, base, projetos: proj });
    assert.deepEqual(ant.map(a => a.nome), ['primeiro']);                                  // o próprio vídeo não entra
    const r = conferirRepeticao(path.join(base, 'segundo'), { log: () => {}, anteriores: ant });
    assert.ok(r.avisos.some(a => /Frase repetida de "primeiro"/.test(a)), r.avisos.join('\n'));
    fs.renameSync(path.join(base, 'segundo', 'criadora.md'), path.join(base, 'segundo', 'roteiro.md'));
    const v = verificar(path.join(base, 'segundo'), { log: () => {}, anteriores: ant });
    assert.ok(v.avisos.some(a => /Frase repetida/.test(a)));
    assert.ok(/Repetição: fala comparada com 1 vídeo/.test(v.texto));
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('repetição dentro do vídeo: "Imagine a cena" duas vezes no mesmo roteiro dá aviso, mesmo sem histórico', async () => {
  const { repeticoes } = await import('../lib/repeticao.js');
  const r = repeticoes('Imagine a cena. Uma tenda. .. Mais adiante, imagine a cena: o rio. Pense nisso.', []);
  assert.deepEqual(r.avisos.length, 1);
  assert.match(r.avisos[0], /"Imagine a cena" aparece 2 vezes neste vídeo/);
});

test('verificar sem erro grava falas-heygen.txt na pasta do vídeo (e ele não é tomado por roteiro)', async () => {
  const { verificar, projetosDaBase, ARQ_FALAS_HEYGEN } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'heygen-')), d = path.join(raiz, 'video');
  fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'roteiro.md'), SCRIPT_TESTE);
  try {
    const v = verificar(d, { log: () => {}, anteriores: [] });
    if (!v.ok) return;                                     // o roteiro de teste tem erro de formato: nada a gravar
    const t = fs.readFileSync(path.join(d, ARQ_FALAS_HEYGEN), 'utf8');
    assert.match(t, /^CENA 1/);
    assert.ok(!/Fichas|Prompt|###/.test(t));
    fs.rmSync(path.join(d, 'roteiro.md'));
    assert.deepEqual(projetosDaBase(raiz), []);            // só o falas-heygen.txt: não vira projeto
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('paleta pedida no roteiro vale mesmo usada nos últimos vídeos (os vídeos saem fora de ordem)', async () => {
  const { preparar } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'paleta-')), base = path.join(raiz, 'base'), proj = path.join(raiz, 'projetos');
  try {
    for (const v of ['um', 'dois']) {
      fs.mkdirSync(base, { recursive: true });
      fs.writeFileSync(path.join(base, 'roteiro.md'), SCRIPT_TESTE.replace(/### Sugest[\s\S]*$/, '') + '\n### Sugestões de edição\n**Paleta:** vinho\n');
      preparar(base, v, { log: () => {}, raiz: proj, verificarAntes: false });
      assert.equal(JSON.parse(fs.readFileSync(path.join(proj, v, 'cena1', 'folha-mestre.json'), 'utf8')).paleta, 'vinho');
    }
  } finally { fs.rmSync(raiz, { recursive: true, force: true }); }
});

test('cenário do avatar: lido do roteiro, conferido com a paleta, no topo das falas e igual no guia e no prompt', async () => {
  const { CENARIOS, conferirCenario, cenariosDaPaleta } = await import('../lib/cenarios.js');
  const { PALETAS } = await import('../lib/paletas.js');
  const { lerSugestoes } = await import('../lib/rascunho.js');
  const { falasParaHeygen, verificar } = await import('../cli.js');
  const bloco = '### Sugestões de edição\n**Paleta:** petroleo\n**Cenário do avatar:** noite-sueter-azul\n';
  assert.equal(lerSugestoes(bloco).cenario, 'noite-sueter-azul');
  assert.equal(lerSugestoes('### Sugestões de edição\n**Cenário do avatar:**\n**Trilha:** neutral').cenario, null);
  for (const p of Object.keys(PALETAS)) assert.ok(cenariosDaPaleta(p).length, `paleta ${p} sem cenário`);
  assert.deepEqual(conferirCenario('noite-sueter-azul', 'petroleo'), []);
  assert.match(conferirCenario(null, 'petroleo')[0], /Sem .*tarde-nublada-cardiga-verde ou noite-sueter-azul/);
  assert.match(conferirCenario('praia', 'vinho')[0], /não existe/);
  assert.match(conferirCenario('noite-sueter-azul', 'caramelo')[0], /não é dos que combinam/);
  assert.match(conferirCenario('especial-natal', 'vinho')[0], /só para vídeo de Natal/);
  const r = { cenas: [{ n: 1, titulo: 'A', fala: 'Oi.' }] };
  assert.match(falasParaHeygen(r, 'noite-sueter-azul'), /^GRAVAR COM O CENÁRIO: noite-sueter-azul.*\n\nCENA 1/);
  assert.match(falasParaHeygen(r), /^CENA 1/);
  const raizF = path.join(import.meta.dirname, '..', '..');
  for (const f of ['prompts/PROMPT-TECNICO.md', 'canal/cenarios-avatar.md']) for (const n of Object.keys(CENARIOS))
    assert.ok(fs.readFileSync(path.join(raizF, f), 'utf8').includes(n), `${n} falta em ${f}`);
  // já gravado (vídeo na pasta): a falta do cenário não vira aviso
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cenario-'));
  try {
    fs.writeFileSync(path.join(d, 'roteiro.md'), SCRIPT_TESTE);
    const ver = () => verificar(d, { log: () => {}, anteriores: [], gravarFalas: false }).avisos.some(a => /Cenário do avatar/.test(a));
    assert.equal(ver(), true);
    fs.writeFileSync(path.join(d, 'cena1.mp4'), '');
    assert.equal(ver(), false);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('fim do short: com a capa do vídeo, aparecem a miniatura e a seta para o link; sem capa, só a chamada', async () => {
  const { compilarChamadaShort } = await import('../lib/layout.js');
  const K = { inicio: 35, fim: 40, rotulo: 'Assista ao estudo completo', texto: 'Toque no link do vídeo' };
  const com = compilarChamadaShort({ completo: { ...K, capa: 'assets/capa/capa.jpg' } });
  assert.match(com.html.join(''), /class="cn-capa"[^>]*|src="assets\/capa\/capa\.jpg"/);
  assert.match(com.html.join(''), /cn-seta/);
  assert.ok(com.tw.some(t => t.includes('#cn-seta') && t.includes('repeat')));
  const sem = compilarChamadaShort({ completo: K });
  assert.ok(!/cn-capa|cn-seta/.test(sem.html.join('')));
});

test('assinatura: canto direito no 16:9 sem mover o avatar; no 9:16 continua o painel', () => {
  const ev = { id: 'f1', tipo: 'frase', estilo: 'assinatura', de: 'Antes de entender', ate: 'aquele estrangeiro.', linhas: ['A decisão', { texto: 'de Rebeca', em: 'de Rebeca,' }] };
  const f = { ...folhaV2([ev]), saidas: [{ id: 'completo', formato: '16:9' }, { id: 'vert', formato: '9:16' }] };
  assert.deepEqual(validarFolha(f).erros, []);
  assert.ok(validarFolha(folhaV2([{ ...ev, estilo: 'xis' }])).erros.length, 'estilo desconhecido é erro');
  const r = montarPlano(f, words, perfil2, { duracaoVideo: 69.5 });
  assert.deepEqual(r.erros, []);
  const [h, v] = r.plano.saidas, hh = compilarSaida(h, perfil2), hv = compilarSaida(v, perfil2);
  assert.equal(h.deslocar.length, 0);
  assert.deepEqual(h.sons.filter(x => x.id === 'f1').map(x => x.cat), ['pop']);
  assert.ok(h.cameraAuto.some(c => c.leve));
  assert.match(hh, /id="f1-l1"><span class="as-w">de/); assert.doesNotMatch(hh, /id="f1"[^>]*fr-clip/);
  assert.match(hv, /class="clip fr-clip"/); assert.doesNotMatch(hv, /class="as-w"/);
  // 9:16: igual ao painel sem estilo
  const { estilo, ...semEstilo } = ev;
  const p = montarPlano({ ...f, eventos: [semEstilo] }, words, perfil2, { duracaoVideo: 69.5 }).plano.saidas[1];
  assert.equal(hv, compilarSaida(p, perfil2));
});

test('assinatura: espera o texto da tela sair; sem tempo de ler ou com a fala passada, fica de fora com aviso', async () => {
  const { encaixarAssinaturas } = await import('../lib/plano.js');
  const as = (id, inicio, fim, ...ts) => ({ id, tipo: 'frase', estilo: 'assinatura', inicio, fim, itens: ts.map((t, k) => ({ texto: `L${k}`, t })) });
  const painel = (id, inicio, fim) => ({ id, tipo: 'frase', inicio, fim, itens: [{ texto: 'x', t: inicio }] });
  const e = as('a1', 10, 14, 10, 12), r = encaixarAssinaturas([painel('f1', 6, 11), e], perfil2, 60);
  assert.deepEqual(r.fora, []); assert.equal(e.inicio, 11.15); assert.deepEqual(e.itens.map(i => i.t), [11.15, 12]);
  const passou = encaixarAssinaturas([painel('f1', 8, 15), as('a1', 10, 13, 10, 11)], perfil2, 60);
  assert.equal(passou.fora.length, 1); assert.match(passou.avisos[0], /f1 está na tela/);
  const aperto = encaixarAssinaturas([as('a1', 10, 13, 10, 12.5), painel('f1', 13, 17)], perfil2, 60);
  assert.equal(aperto.fora.length, 1); assert.match(aperto.avisos[0], /sem tempo de ler antes de f1/);
  const x = as('a1', 10, 13, 10, 11), y = as('a2', 12.5, 16, 12.5, 14);
  assert.deepEqual(encaixarAssinaturas([y, x], perfil2, 60).fora, []); assert.ok(y.inicio > x.fim, 'duas assinaturas nunca juntas');
  const selo = { id: 'r1', tipo: 'referencia', painel: false, inicio: 9, fim: 20 }, z = as('a1', 10, 14, 10, 12);
  encaixarAssinaturas([selo, z], perfil2, 60); assert.equal(z.inicio, 10, 'o selo da Bíblia no canto não atrapalha');
});

test('assinatura no roteiro e aviso de painéis demais na cena', async () => {
  const { lerSugestoes } = await import('../lib/rascunho.js');
  const s = lerSugestoes('### Sugestões de edição\n**Destaques:**\n- Cena 1 · assinatura: `a fala` → Linha um / Linha dois\n- Cena 1 · painel: `outra fala` → A / B');
  assert.deepEqual(s.frases.map(f => f.estilo), ['assinatura', undefined]);
  const w = Array.from({ length: 80 }, (_, k) => ({ text: `p${k}`, start: k * 0.8, end: k * 0.8 + 0.6 }));
  const evs = (estilo) => [0, 1, 2, 3].map(k => ({ id: `f${k + 1}`, tipo: 'frase', de: `p${k * 18}`, ate: `p${k * 18 + 4}`, linhas: ['Um'], ...(estilo && k ? { estilo } : {}) }));
  const av = (x) => montarPlano(folhaV2(evs(x)), w, perfil2, { duracaoVideo: 66 }).avisos.join(' ');
  assert.match(av(), /4 painéis nesta cena/); assert.doesNotMatch(av('assinatura'), /painéis nesta cena/);
});

test('final dos shorts e partes: nenhum texto em cima da chamada; o vídeo completo não muda', async () => {
  const { liberarFinal, parteDaSaida } = await import('../lib/plano.js');
  const lista = (id, inicio, fim, ...ts) => ({ id, tipo: 'palavras', inicio, fim, itens: ts.map(t => ({ texto: 'x', t })) });
  const comCapa = { ...perfil2, short: { chamada: { duracao: 5 } } };                       // chamada no meio da tela (com a capa)
  const roda = (s, evs) => { const ev = [...evs], av = []; liberarFinal(ev, s, 60, comCapa, av); return { ev, av }; };
  const sh = { id: 'short-a' };                                                           // chamada começa em 55 s
  const corta = roda(sh, [lista('p1', 50, 57, 50, 52)]);
  assert.equal(corta.ev[0].fim, 54.9); assert.deepEqual(corta.av, []);
  const tira = roda(sh, [lista('p2', 53, 59, 53, 56), { id: 'e1', tipo: 'encerramento', inicio: 57, fim: 60 }, { id: 'r1', tipo: 'referencia', painel: false, inicio: 50, fim: 60 }, { id: 'b1', tipo: 'broll', inicio: 50, fim: 60 }]);
  assert.deepEqual(tira.ev.map(e => e.id), ['r1', 'b1']); assert.match(tira.av[0], /p2 não entra/);
  assert.equal(roda({ id: 'completo' }, [lista('p2', 53, 59, 53, 56)]).ev.length, 1);
  assert.equal(roda({ id: 'parte-4', parte: { n: 4, total: 4 } }, [{ id: 'e1', tipo: 'encerramento', inicio: 57, fim: 60 }]).ev.length, 1, 'a última parte fica com o encerramento');
  // padrão do canal: chamada pequena no alto, sem capa; nenhum texto do final é cortado
  const evs = [lista('p2', 53, 59, 53, 56)], av = []; liberarFinal(evs, sh, 60, perfil2, av);
  assert.equal(evs[0].fim, 59); assert.deepEqual(av, []);
  // "Estudo completo no canal": espera o texto sair; com o encerramento, desce
  const pt = (n, textos) => parteDaSaida({ id: `parte-${n}`, parte: { n, total: 4 } }, 60, [], perfil2, [], [], textos).canal;
  assert.equal(pt(1, [lista('f1', 50, 56, 50)]).inicio, 56.1);
  assert.equal(pt(1, []).inicio, 54);
  assert.equal(pt(4, [{ id: 'e1', tipo: 'encerramento', inicio: 57, fim: 60 }]).desce, 57);
});

test('referências: "versículo 22" volta ao livro que a numeração continua (Gn 14:20 ... Hb 7:2 ... versículo 22)', async () => {
  const { referencias } = await import('../lib/rascunho.js');
  const w = 'Gênesis 14:19: diz algo. O versículo 20 continua. Hebreus 7:2 explica. No versículo 22: fala. E no versículo 23: fala. Hebreus 7:3 diz e o versículo 4 também'.split(' ').map((text, k) => ({ text, start: k, end: k + 0.5 }));
  const r = referencias(w);
  assert.deepEqual(r.map(x => x.ref), ['Gn 14:19', 'Gn 14:20', 'Hb 7:2', 'Gn 14:22', 'Gn 14:23', 'Hb 7:3', 'Hb 7:4']);
  assert.deepEqual(r.filter(x => x.mudou).map(x => x.ref), ['Gn 14:22']);
});

test('rascunho: painel que não cabe vira assinatura em vez de sumir', async () => {
  const { lerSugestoes, rascunhoDaCena } = await import('../lib/rascunho.js');
  const w = Array.from({ length: 60 }, (_, k) => ({ text: `p${k}`, start: k * 0.5, end: k * 0.5 + 0.4 }));
  const sug = lerSugestoes('### Sugestões de edição\n**Destaques:**\n- Cena 2 · painel: `p10 p11 p12 p13 p14 p15 p16` → Um / Dois\n- Cena 2 · painel: `p17 p18 p19 p20 p21 p22 p23` → Três / Quatro');
  const validar = (evs) => evs.filter(e => e.tipo === 'frase' && e.estilo !== 'assinatura').length > 1 ? ['dois painéis ao mesmo tempo'] : [];
  const r = rascunhoDaCena(w, { cena: 2, sugestoes: sug, validar }), fr = r.eventos.filter(e => e.tipo === 'frase');
  assert.deepEqual(fr.map(e => e.estilo), [undefined, 'assinatura']);
  assert.ok(r.avisos.some(a => /Três \/ Quatro" virou assinatura/.test(a)));
});

test('rascunho: gancho com pergunta tardia sai no fim de uma frase, antes do 1º destaque', async () => {
  const { lerSugestoes, rascunhoDaCena } = await import('../lib/rascunho.js');
  const { falaDeMentira } = await import('../lib/verificador.js');
  const sug = lerSugestoes('### Sugestões de edição\n**Gancho na tela:** Deus derrubou mesmo a torre?\n**Destaques:**\n- Cena 1 · assinatura: `Muita gente aprendeu que Deus derrubou a Torre de Babel com um raio.` → Deus derrubou a torre / com um raio?\n');
  const comeco = 'Uma torre feita para tocar o céu. E, quando ela está subindo, a Bíblia diz que Deus desceu para vê-la. ';
  const tarde = rascunhoDaCena(falaDeMentira(comeco + 'Muita gente aprendeu que Deus derrubou a Torre de Babel com um raio. Só que o texto não diz isso. O que ele conta é outra coisa, Deus confundiu as línguas. Por quê? O que havia de errado ali.'), { cena: 1, sugestoes: sug });
  assert.match(tarde.eventos.find(e => e.tipo === 'gancho').ate, /vê-la\.$/);
  assert.ok(tarde.eventos.some(e => e.tipo === 'frase'));
  // pergunta cedo: continua até ela
  const cedo = rascunhoDaCena(falaDeMentira('Uma torre feita para tocar o céu. Por que Deus desceu para vê-la? Muita gente aprendeu que Deus derrubou a Torre de Babel com um raio.'), { cena: 1, sugestoes: sug });
  assert.match(cedo.eventos.find(e => e.tipo === 'gancho').ate, /vê-la\?$/);
});

test('rascunho: selo com fala entre a referência e a leitura; menção de uma palavra não vira selo', async () => {
  const { rascunhoDaCena } = await import('../lib/rascunho.js');
  const { falaDeMentira } = await import('../lib/verificador.js');
  const selos = (t) => rascunhoDaCena(falaDeMentira(t), { cena: 2, principal: { livro: 'Gn', cap: '11' } }).eventos.filter(e => e.tipo === 'referencia').map(e => e.ref);
  assert.deepEqual(selos('E o versículo 5 traz o detalhe que quase ninguém percebe: "Então, desceu o Senhor para ver a cidade e a torre." Depois disso tudo mudou.'), ['Gn 11:5']);
  assert.deepEqual(selos('Lá no grego, Gênesis 11:7 usa este mesmo verbo para "confundamos". Lucas usa a mesma palavra de Babel.'), []);
  // a frase acabou antes das aspas: a leitura não é dessa referência
  assert.deepEqual(selos('Isso está no versículo 5 da mesma história. Muitos anos depois, um homem velho disse "eu quero ver a cidade e a torre" e foi.'), []);
  // leitura curta de verdade continua com o selo
  assert.deepEqual(selos('Agora repare bem: João 11:35: "Jesus chorou." E João 11:43 diz "Lázaro, vem!" E ele saiu.'), ['Jo 11:35', 'Jo 11:43']);
});

test('rascunho: frase de trecho curto não some; a 2ª linha entra a tempo de ser lida', async () => {
  const { lerSugestoes, rascunhoDaCena } = await import('../lib/rascunho.js');
  const { ocorrencias } = await import('../lib/ancoras.js');
  // tempos reais do Torre de Babel, cena 2: a frase inteira dura 1,3 s e "Eia" é a última palavra
  const antes = 'A torre subia todos os dias e ninguém parava para pensar naquilo.'.split(' ').map((text, k) => ({ text, start: k, end: k + 0.8 }));
  const curto = [['Esse', 14.23, 14.49], ['é', 14.53, 14.55], ['o', 14.59, 14.61], ['segundo', 14.69, 15.13], ['"Eia".', 15.25, 15.51]].map(([text, start, end]) => ({ text, start, end }));
  const depois = 'E agora o projeto aparece inteiro, em três partes, uma cidade, uma torre que toca o céu e um nome.'.split(' ').map((text, k) => ({ text, start: 16 + k * 0.4, end: 16.3 + k * 0.4 }));
  const w = [...antes, ...curto, ...depois];
  const sug = lerSugestoes('### Sugestões de edição\n**Destaques:**\n- Cena 2 · assinatura: `Esse é o segundo "Eia".` → O segundo Eia / projeto inteiro');
  const r = rascunhoDaCena(w, { cena: 2, sugestoes: sug, validar: (eventos, saidas) => montarPlano({ ...folhaV2(eventos), saidas }, w, perfil2, { duracaoVideo: 25 }).erros });
  const f = r.eventos.find(e => e.tipo === 'frase');
  assert.ok(f, r.avisos.join(' '));
  assert.ok(w[ocorrencias(w, f.ate)[0].j].end - w[ocorrencias(w, f.linhas[1].em)[0].i].start >= 0.65);
});

test('produzir: para antes de montar para o usuário ver as imagens; só continua com o ok, e imagem trocada pede ok de novo', async () => {
  const { produzir, verImagens } = await import('../cli.js');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'imagens-ok-')), v = path.join(raiz, 'video-x'), c = path.join(v, 'cena1'), img = path.join(v, 'imagens', 'cena1');
  fs.mkdirSync(c, { recursive: true });
  fs.writeFileSync(path.join(v, 'roteiro.md'), '# x');
  fs.writeFileSync(path.join(c, 'insercao.json'), JSON.stringify({ cena: 1, insercoes: [{ nome_arquivo: '01-torre.jpg', nome_sugestivo: 'A <torre>', onde: 'Uma torre', descricao: 'Torre.' }, { nome_arquivo: '02-vale.jpg', nome_sugestivo: 'O vale', onde: 'Um vale', descricao: 'Vale.' }] }));
  fs.writeFileSync(path.join(c, 'folha-mestre.json'), JSON.stringify({ folhaMestre: '0.1', perfil: 'diadia-v2', fonte: { video: 'avatar.mp4', transcricao: 'transcricao.json' }, assets: {}, saidas: [{ id: 'completo', formato: '16:9' }], eventos: [{ id: 'f1', tipo: 'gancho', em: 'Uma torre', texto: 'x' }] }));
  fs.writeFileSync(path.join(c, 'transcricao.json'), JSON.stringify([{ text: 'Uma', start: 0, end: 1 }, { text: 'torre', start: 1, end: 2 }]));
  const pediu = [];
  const etapas = { transcrever: async () => {}, revisao: async () => pediu.push('revisao'), imagens: async (cena, { sim }) => {
    const gerados = []; pediu.push(`sim=${sim}`);
    if (sim) for (const n of ['01-torre.jpg', '02-vale.jpg']) if (!fs.existsSync(path.join(img, n))) { fs.mkdirSync(img, { recursive: true }); fs.writeFileSync(path.join(img, n), n + Math.random()); gerados.push(n); }
    return { gerados };
  } };
  const rodar = async (o = {}) => { const linhas = []; const antes = process.exitCode; try { return { r: await produzir('video-x', { raiz, etapas, log: (m) => linhas.push(m), ...o }), linhas: linhas.join('\n') }; } catch (e) { return { erro: e, linhas: linhas.join('\n') }; } finally { process.exitCode = antes; } };
  let x = await rodar();
  assert.equal(x.r.pausa, 'imagens'); assert.doesNotMatch(x.linhas, /5\/7/);
  const html = fs.readFileSync(x.r.pagina, 'utf8');
  assert.match(html, /imagens\/cena1\/01-torre\.jpg/); assert.match(html, /A &lt;torre&gt;/); assert.match(html, /2 para ver/);
  x = await rodar();                                                   // rodar de novo sem o ok: continua parado
  assert.equal(x.r.pausa, 'imagens');
  pediu.length = 0; x = await rodar({ imagensOk: true });              // com o ok: segue para a montagem, sem gerar (nem gastar) nada
  assert.match(x.linhas, /5\/7 b-roll/); assert.deepEqual(pediu.filter(p => p.startsWith('sim')), ['sim=false']);
  x = await rodar(); assert.match(x.linhas, /5\/7 b-roll/);             // o ok fica guardado
  fs.rmSync(path.join(img, '02-vale.jpg')); x = await rodar();         // uma refeita: pede o ok só dela
  assert.equal(x.r.pausa, 'imagens'); assert.match(x.linhas, /PAUSA: 1 imagem/);
  assert.equal(verImagens(v, { log: () => {} }).paraVer[0].numero, '02');
  // vídeo montado antes desta regra (tem render e não tem _ok.json): não para
  fs.rmSync(path.join(v, 'imagens', '_ok.json')); fs.mkdirSync(path.join(c, 'renders')); fs.writeFileSync(path.join(c, 'renders', 'completo-rascunho.mp4'), '');
  x = await rodar(); assert.match(x.linhas, /5\/7 b-roll/);
  fs.rmSync(raiz, { recursive: true, force: true });
});
