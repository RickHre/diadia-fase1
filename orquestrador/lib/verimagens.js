// As imagens do vídeo, para o usuário ver e aprovar ANTES de o vídeo ser montado (pedido do usuário, 24/12/2026: na torre-de-babel
// o vídeo foi montado junto com as imagens, três saíram com defeito e foi preciso montar de novo).
// - paginaDasImagens: um HTML na pasta do vídeo com todas as imagens, por cena, com o número e a fala em que cada uma entra;
// - imagens/_ok.json: a "impressão digital" de cada imagem que o usuário aprovou; imagem trocada ou nova pede o ok de novo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ARQ_PAGINA = 'imagens-para-ver.html';
const ARQ_OK = path.join('imagens', '_ok.json');
const digital = (arq) => crypto.createHash('sha1').update(fs.readFileSync(arq)).digest('hex');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// cenas: [{ nome, insercoes, achar(nome_arquivo) -> caminho absoluto ou null }]
export function situacaoDasImagens(video, cenas) {
  const arqOk = path.join(video, ARQ_OK);
  let ok = null;
  try { ok = JSON.parse(fs.readFileSync(arqOk, 'utf8')); } catch { /* ainda sem ok (ou arquivo estragado: pede de novo) */ }
  const lista = cenas.flatMap(c => c.insercoes.filter(x => x.nome_arquivo).map(x => {
    const arq = c.achar(x.nome_arquivo), rel = arq && path.relative(video, arq).split(path.sep).join('/');
    const d = arq && digital(arq);
    return { cena: c.nome, numero: /^\d+/.exec(x.nome_arquivo)?.[0] ?? '', titulo: x.nome_sugestivo ?? x.nome_arquivo, onde: x.onde ?? '', descricao: x.descricao ?? '',
      rel, digital: d, aprovada: !!arq && ok?.[rel] === d };
  }));
  return { lista, temOk: ok != null, falta: lista.filter(x => !x.rel), paraVer: lista.filter(x => x.rel && !x.aprovada) };
}

export function guardarOk(video, situacao) {
  fs.mkdirSync(path.join(video, 'imagens'), { recursive: true });
  fs.writeFileSync(path.join(video, ARQ_OK), JSON.stringify(Object.fromEntries(situacao.lista.filter(x => x.rel).map(x => [x.rel, x.digital])), null, 2), 'utf8');
}

export function paginaDasImagens(video, situacao) {
  const nome = path.basename(video), ver = (x) => `${x.rel.split('/').map(encodeURIComponent).join('/')}?v=${x.digital.slice(0, 8)}`;
  const cartao = (x) => `<figure${x.rel ? '' : ' class="falta"'}>${x.rel
    ? (/\.(mp4|mov|webm)$/i.test(x.rel) ? `<video src="${ver(x)}" controls muted></video>` : `<a href="${ver(x)}" target="_blank"><img src="${ver(x)}" alt="${esc(x.titulo)}"></a>`)
    : '<div class="vazio">ainda não existe</div>'}
<figcaption><b>${esc(x.numero)}</b> ${esc(x.titulo)}${x.rel ? (x.aprovada ? ' <i class="ok">já aprovada</i>' : ' <i>para ver</i>') : ''}
<p>${esc(x.descricao)}</p><p class="onde">Na fala: “${esc(x.onde)}”</p></figcaption></figure>`;
  const cenas = [...new Set(situacao.lista.map(x => x.cena))];
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Imagens: ${esc(nome)}</title><style>
body{margin:0;padding:24px;background:#15171c;color:#eee;font:16px/1.45 system-ui,sans-serif}
h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 12px}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:18px}
figure{margin:0;background:#20242c;border-radius:8px;overflow:hidden}
img,video{display:block;width:100%;height:auto}figcaption{padding:12px 14px}
b{font-size:22px;color:#f2c75c;margin-right:4px}i{font-style:normal;font-size:13px;color:#f2c75c;white-space:nowrap}i.ok{color:#8fd19e}
p{margin:6px 0 0;color:#c9ced8}.onde{font-size:14px;color:#9aa3b2}.vazio{aspect-ratio:1;display:grid;place-items:center;color:#9aa3b2}
</style></head><body><h1>Imagens de ${esc(nome)}</h1>
<p>${situacao.paraVer.length} para ver${situacao.falta.length ? ` · ${situacao.falta.length} por gerar` : ''}. Clique na imagem para ver grande. Para refazer, diga o número (ex.: refazer a 04 e a 12).</p>
${cenas.map(c => `<h2>${esc(c.replace(/^cena(\d+)$/i, 'Cena $1'))}</h2><div class="g">${situacao.lista.filter(x => x.cena === c).map(cartao).join('\n')}</div>`).join('\n')}
</body></html>
`;
  const arq = path.join(video, ARQ_PAGINA);
  fs.writeFileSync(arq, html, 'utf8');
  return arq;
}
