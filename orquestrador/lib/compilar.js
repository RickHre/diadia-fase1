import { esc, naTela } from './texto.js';
import { compilarElementos, cssLayout, audiosDaSaida, compilarTitulo, compilarParte, compilarChamadaShort } from './layout.js';

// Plano (uma saída) + perfil -> composição HyperFrames (index.html).
// O compilador só preenche parâmetros de blocos fixos do perfil; não inventa animação por vídeo.
// Assets são referenciados como "assets/<nome>" (o CLI copia os arquivos para a pasta da saída).

const n = (x) => Number(x.toFixed(3));
const J = JSON.stringify;
export const nomeAsset = (arq) => 'assets/' + String(arq).split(/[\\/]/).pop();

export function compilarSaida(s, perfil) {
  const F = perfil.formatos[s.formato], P = F.painel, K = perfil.karaoke, D = perfil.duracoes, M = perfil.movimento, C = perfil.cores;
  const vertical = s.formato === '9:16', W = s.w, H = s.h, id = 'bloco';
  const tw = [];                                      // linhas de JS do timeline
  const html = [];

  // Avatar em três invólucros: #palco (desliza para o lado quando o painel do 16:9 abre), #deriva (zoom contínuo bem lento)
  // e #cam (câmera dos eventos e câmera automática). O áudio da fala vem do próprio vídeo.
  html.push(`<div id="palco"><div id="deriva"><div id="cam"><video id="avatar" src="${esc(nomeAsset(s.avatar.arquivo))}" data-start="0" data-duration="${n(s.duracao)}" data-media-start="${n(s.avatar.inicioNoArquivo)}" data-has-audio="true" data-volume="1" playsinline></video></div></div></div>`);
  if (s.deriva) {
    const meio = n(s.duracao / 2);
    tw.push(`tl.fromTo('#deriva', { scale: 1 }, { scale: ${1 + s.deriva}, duration: ${meio}, ease: 'sine.inOut' }, 0);`, `tl.to('#deriva', { scale: 1, duration: ${meio}, ease: 'sine.inOut' }, ${meio});`);
  }
  const DS = perfil.deslocamento ?? { x: 0.17, duracao: 0.7 };
  for (const z of s.deslocar ?? []) {
    const d = Math.min(DS.duracao, (z.fim - z.inicio) / 3);
    tw.push(`tl.to('#palco', { x: ${Math.round(DS.x * W)}, duration: ${n(d)}, ease: 'power3.inOut' }, ${z.inicio});`, `tl.to('#palco', { x: 0, duration: ${n(d)}, ease: 'power3.inOut' }, ${n(z.fim - d)});`);
  }
  const CA = perfil.cameraAuto;
  for (const c of s.cameraAuto ?? []) {
    // respiro: aproximação lenta durante toda a frase (sem tranco), e volta suave
    if (c.leve) { tw.push(`tl.to('#cam', { scale: 1.045, duration: ${n(Math.min(1.6, c.fim - c.inicio))}, ease: 'sine.out' }, ${c.inicio});`, `tl.to('#cam', { scale: 1, duration: ${CA.saida}, ease: 'sine.inOut' }, ${c.fim});`); continue; }
    if (c.respiro) { tw.push(`tl.to('#cam', { scale: ${1 + CA.escala}, duration: ${n(c.fim - c.inicio)}, ease: 'sine.inOut' }, ${c.inicio});`, `tl.to('#cam', { scale: 1, duration: ${CA.saida}, ease: 'sine.inOut' }, ${c.fim});`); continue; }
    tw.push(`tl.to('#cam', { scale: ${1 + CA.escala}, duration: ${CA.entrada}, ease: 'power2.out' }, ${c.inicio});`, `tl.to('#cam', { scale: 1, duration: ${CA.saida}, ease: 'sine.inOut' }, ${c.fim});`);
  }
  for (const c of s.camera) {
    const d = Math.max(0.3, c.fim - c.inicio), ret = M.camera.retorno;
    if (c.movimento === 'aproximar') tw.push(`tl.to('#cam', { scale: ${1 + M.camera.aproximar}, duration: ${n(d)}, ease: 'sine.inOut' }, ${c.inicio});`, `tl.to('#cam', { scale: 1, duration: ${ret}, ease: 'sine.inOut' }, ${c.fim});`);
    if (c.movimento === 'afastar') tw.push(`tl.set('#cam', { scale: ${1 + M.camera.afastar} }, ${c.inicio});`, `tl.to('#cam', { scale: 1, duration: ${n(d)}, ease: 'sine.out' }, ${c.inicio});`);
    if (c.movimento === 'deriva') tw.push(`tl.to('#cam', { scale: ${1 + M.camera.deriva}, xPercent: -1.2, duration: ${n(d)}, ease: 'sine.inOut' }, ${c.inicio});`, `tl.to('#cam', { scale: 1, xPercent: 0, duration: ${ret}, ease: 'sine.inOut' }, ${c.fim});`);
  }

  // B-roll: imagem ou vídeo, recorte pelo foco (object-position), movimento dentro do recorte, fade nas bordas.
  for (const b of s.broll) {
    const [fx, fy] = b.foco.map(v => Math.round(v * 100)), d = n(b.fim - b.inicio), src = esc(nomeAsset(b.arquivo));
    const pos = `object-position:${fx}% ${fy}%`;
    const midia = b.midia === 'video'
      ? `<video id="${b.id}-m" src="${src}" data-start="${b.inicio}" data-duration="${d}" data-media-start="${n(b.inicioNoArquivo)}" muted playsinline style="${pos}"></video>`
      : `<img id="${b.id}-m" src="${src}" alt="" style="${pos}">`;
    const nasce = b.entrada === 'fade' ? ' style="opacity:0"' : '';
    // legenda com o título da imagem (vem do roteiro): aparece no trecho livre da imagem (tituloDe…tituloAte; sem eles, a imagem toda)
    const tDe = b.tituloDe ?? b.inicio + 0.35, tAte = b.tituloAte ?? b.fim;
    const comTitulo = b.titulo && tAte - tDe >= 1.5;
    const leg = comTitulo ? `<div id="${b.id}-t" class="br-leg" style="opacity:0"><span class="br-barra"></span><span>${esc(b.titulo)}</span></div>` : '';
    html.push(`<div id="${b.id}" class="clip broll" data-start="${b.inicio}" data-duration="${d}" data-track-index="1"${nasce}><div id="${b.id}-z" class="z" data-layout-allow-overflow style="transform-origin:${fx}% ${fy}%">${midia}</div>${leg}</div>`);
    if (comTitulo) tw.push(`tl.fromTo('#${b.id}-t', { opacity: 0, y: ${vertical ? -14 : 14} }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, ${n(tDe)});`);
    if (comTitulo && b.fim - tAte > 0.05) tw.push(`tl.to('#${b.id}-t', { opacity: 0, duration: 0.4, ease: 'power1.in' }, ${n(Math.max(tDe + 0.6, tAte - 0.4))});`);
    const z = M.zoom, p = M.pan, f = Math.min(D.fade, d / 3);
    if (b.movimento === 'zoom_in_lento') tw.push(`tl.fromTo('#${b.id}-z', { scale: 1 }, { scale: ${1 + z}, duration: ${d}, ease: 'none' }, ${b.inicio});`);
    if (b.movimento === 'zoom_out_lento') tw.push(`tl.fromTo('#${b.id}-z', { scale: ${1 + z} }, { scale: 1, duration: ${d}, ease: 'none' }, ${b.inicio});`);
    if (b.movimento === 'pan_esquerda' || b.movimento === 'pan_direita') {
      const a = n(p * 90), [x0, x1] = b.movimento === 'pan_esquerda' ? [a, -a] : [-a, a];
      tw.push(`tl.fromTo('#${b.id}-z', { scale: ${n(1 + 2 * p)}, xPercent: ${x0} }, { xPercent: ${x1}, duration: ${d}, ease: 'none' }, ${b.inicio});`);
    }
    // pan vertical: percorre a imagem de baixo para cima (pan_cima) ou de cima para baixo, pelo recorte (útil com imagem quadrada no 16:9)
    if (b.movimento === 'pan_cima' || b.movimento === 'pan_baixo') {
      const [y0, y1] = b.movimento === 'pan_cima' ? [100, 0] : [0, 100];
      tw.push(`tl.fromTo('#${b.id}-m', { objectPosition: '${fx}% ${y0}%' }, { objectPosition: '${fx}% ${y1}%', duration: ${d}, ease: 'sine.inOut' }, ${b.inicio});`);
    }
    if (b.entrada === 'fade') tw.push(`tl.fromTo('#${b.id}', { opacity: 0 }, { opacity: 1, duration: ${n(f)}, ease: 'none' }, ${b.inicio});`);
    if (b.saida === 'fade') tw.push(`tl.to('#${b.id}', { opacity: 0, duration: ${n(f)}, ease: 'none' }, ${n(b.fim - f)});`);
  }

  // Legenda karaokê: uma "página" por clip; cada palavra muda de estado no seu tempo (lida branca, ativa amarela e maior).
  s.legenda.forEach((pg, k) => {
    const pid = `L${k}`;
    const spans = pg.palavras.map((w, i) => `<span id="${pid}w${i}" class="w">${esc(naTela(w.text))}</span>`).join('');
    html.push(`<div id="${pid}" class="clip leg" data-start="${pg.inicio}" data-duration="${n(pg.fim - pg.inicio)}" data-track-index="2"><div class="linha">${spans}</div></div>`);
    pg.palavras.forEach((w, i) => {
      tw.push(`tl.set('#${pid}w${i}', { opacity: 1, color: ${J(K.cor)}, scale: ${K.escala} }, ${w.inicio});`);
      const prox = pg.palavras[i + 1];
      if (prox) tw.push(`tl.set('#${pid}w${i}', { color: ${J(C.texto)}, scale: 1 }, ${prox.inicio});`);
    });
  });

  // Referência com leitura: a Bíblia abre no centro com a referência, vai para o canto superior esquerdo e fica até o fim da leitura;
  // quando a leitura começa, o painel sobe com o texto lido em karaokê.
  const karaoke = (pid, palavras) => palavras.forEach((w, i) => {
    tw.push(`tl.set('#${pid}w${i}', { opacity: 1, color: ${J(K.cor)}, scale: ${K.escala} }, ${w.inicio});`);
    const prox = palavras[i + 1];
    if (prox) tw.push(`tl.set('#${pid}w${i}', { color: ${J(C.texto)}, scale: 1 }, ${prox.inicio});`);
  });
  const fora = vertical ? '{ yPercent: 100 }' : '{ xPercent: -100 }';
  const S = perfil.seloCanto;
  const seloY = !vertical ? S.margemY : s.parte ? 0.07 : 0.16;      // 9:16: abaixo da busca do TikTok (partes) e dos botões do YouTube (shorts)
  for (const p of s.paineis.filter(p => p.leitura || p.soSelo)) {
    const L = p.leitura, sai = D.painelSaida;
    html.push(`<div id="${p.id}" class="clip selo-cl" data-start="${p.inicio}" data-duration="${n(p.fim - p.inicio)}" data-track-index="4"><div class="sg" id="${p.id}-sg"><div class="selo" id="${p.id}-selo">${seloBiblia(p.id, C)}</div><div class="ref" id="${p.id}-ref">${esc(p.ref)}</div></div></div>`);
    const t0 = p.inicio + 0.1;
    tw.push(...introSelo(p.id, t0));
    const move = Math.min(D.seloMove, Math.max(0.3, (p.fim - p.inicio) / 4));
    const tMove = p.tMove ?? n(Math.min(p.fim - sai - move, Math.max(t0 + 0.9, Math.min(p.inicio + D.seloCentro, L.inicio - move))));
    tw.push(`tl.fromTo('#${p.id}-sg', { x: ${W / 2}, y: ${Math.round(S.alturaCentro * H)}, xPercent: -50, yPercent: -50, scale: 1 }, { x: ${Math.round(S.margemX * W)}, y: ${Math.round(seloY * H)}, xPercent: 0, yPercent: 0, scale: ${S.escala}, duration: ${n(move)}, ease: 'power3.inOut' }, ${tMove});`,
      `tl.to('#${p.id}-sg', { opacity: 0, y: '-=24', duration: ${sai}, ease: 'power2.in' }, ${n(p.fim - sai)});`);

    if (!L) continue;
    const dL = L.fim - L.inicio;
    if (dL < 0.2) continue;
    const pags = L.paginas.map((pg, k) => `<div class="pg" id="${p.id}-p${k}">${pg.palavras.map((w, i) => `<span id="${p.id}-p${k}w${i}" class="w">${esc(naTela(w.text))}</span>`).join('')}</div>`).join('');
    html.push(`<div id="${p.id}-lp" class="clip painel" data-start="${L.inicio}" data-duration="${n(dL)}" data-track-index="3"><div class="caixa" id="${p.id}-lcx" data-layout-allow-overflow>${p.texto ? `<div class="tit" id="${p.id}-tit">${esc(p.texto)}</div>` : ''}<div class="leit">${pags}</div></div></div>`);
    const ent = Math.min(D.painelEntrada, dL / 3), saiL = Math.min(D.painelSaida, dL / 3);
    tw.push(`tl.from('#${p.id}-lcx', { ...${fora}, duration: ${n(ent)}, ease: 'expo.out' }, ${L.inicio});`);
    if (p.texto) tw.push(`tl.from('#${p.id}-tit', { opacity: 0, y: 16, duration: 0.5, ease: 'power2.out' }, ${n(L.inicio + 0.2)});`);
    L.paginas.forEach((pg, k) => {
      tw.push(`tl.set('#${p.id}-p${k}', { visibility: 'visible' }, ${pg.inicio});`);
      if (k < L.paginas.length - 1) tw.push(`tl.set('#${p.id}-p${k}', { visibility: 'hidden' }, ${pg.fim});`);
      karaoke(`${p.id}-p${k}`, pg.palavras);
    });
    tw.push(`tl.to('#${p.id}-lcx', { ...${fora}, duration: ${n(saiL)}, ease: 'power2.in' }, ${n(L.fim - saiL)});`);
  }

  // Painel: destaque (texto) ou referência bíblica (selo da Bíblia + referência + texto opcional).
  for (const p of s.paineis.filter(p => !p.leitura && !p.soSelo)) {
    const d = n(p.fim - p.inicio), ent = Math.min(D.painelEntrada, d / 3), sai = Math.min(D.painelSaida, d / 3);
    const conteudo = p.tipo === 'referencia'
      ? `<div class="selo" id="${p.id}-selo">${seloBiblia(p.id, C)}</div><div class="ref" id="${p.id}-ref">${esc(p.ref)}</div>${p.texto ? `<div class="txt" id="${p.id}-txt">${esc(p.texto)}</div>` : ''}`
      : `<div class="dest" id="${p.id}-dest">${String(p.texto).split(/\s+/).filter(Boolean).map((w, i) => `<span class="dw" id="${p.id}-d${i}">${esc(w)}</span>`).join(' ')}</div><div class="barra" id="${p.id}-barra"></div>`;
    html.push(`<div id="${p.id}" class="clip painel" data-start="${p.inicio}" data-duration="${d}" data-track-index="3"><div class="caixa" id="${p.id}-cx" data-layout-allow-overflow>${conteudo}</div></div>`);
    tw.push(`tl.from('#${p.id}-cx', { ...${fora}, duration: ${n(ent)}, ease: 'expo.out' }, ${p.inicio});`);
    if (p.tipo === 'referencia') {
      const t0 = p.inicio + 0.15;
      tw.push(...introSelo(p.id, t0));
      if (p.texto) tw.push(`tl.from('#${p.id}-txt', { opacity: 0, y: 20, duration: 0.6, ease: 'power2.out' }, ${n(t0 + 0.6)});`);
    } else {
      tw.push(`tl.from('#${p.id}-dest .dw', { y: 40, opacity: 0, duration: 0.45, stagger: 0.08, ease: 'power3.out' }, ${n(p.inicio + 0.15)});`,
        `tl.from('#${p.id}-barra', { scaleX: 0, transformOrigin: '${vertical ? '50%' : '0%'} 50%', duration: 0.5, ease: 'power3.out' }, ${n(p.inicio + 0.45)});`);
    }
    tw.push(`tl.to('#${p.id}-cx', { ...${fora}, duration: ${n(sai)}, ease: 'power2.in' }, ${n(p.fim - sai)});`);
  }

  const L2 = compilarElementos(s, perfil);
  html.push(...L2.html); tw.push(...L2.tw);
  if (s.titulo) { const T = compilarTitulo(s, perfil); html.push(...T.html); tw.push(...T.tw); }
  else if (s.identidade?.src) html.push(`<img class="marca" id="marca" src="${esc(s.identidade.src)}" alt="">`);
  if (s.parte) { const Pt = compilarParte(s, perfil); html.push(...Pt.html); tw.push(...Pt.tw); }
  if (s.completo) { const Ch = compilarChamadaShort(s); html.push(...Ch.html); tw.push(...Ch.tw); }
  const TR = perfil.transicao ?? {};
  if (s.transicao?.entrada || s.transicao?.saida) {
    html.push('<div id="preto"></div>');
    if (s.transicao.entrada) tw.push(`tl.fromTo('#preto', { opacity: 1 }, { opacity: 0, duration: ${TR.fadeEntrada ?? 0.5}, ease: 'none' }, 0);`);
    if (s.transicao.saida) tw.push(`tl.to('#preto', { opacity: 1, duration: ${TR.fadeSaida ?? 0.45}, ease: 'none' }, ${n(s.duracao - (TR.fadeSaida ?? 0.45))});`);
  }
  html.push(...audiosDaSaida(s, perfil));

  const lado = vertical
    ? `left:0;right:0;bottom:0;height:${Math.round(P.tamanho * H)}px;background:${C.painelFundo9x16};align-items:center;text-align:center;padding:${Math.round(0.06 * H)}px 8% ${Math.round(0.05 * H)}px`
    : `left:0;top:0;bottom:0;width:${Math.round(P.tamanho * W)}px;background:${C.painelFundo16x9};align-items:flex-start;text-align:left;padding:0 6% 0 5%`;

  const css = `
html,body{margin:0;padding:0;background:#000}
#root{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#000;font-family:'${perfil.fonte.familia}',system-ui,sans-serif;color:${C.texto};isolation:isolate}
.clip{position:absolute;inset:0}
#palco,#deriva{position:absolute;inset:0}
#palco{z-index:1}
#deriva{transform-origin:50% 40%}
#cam{position:absolute;inset:0;transform-origin:${M.camera.origem}}
#avatar{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${s.avatar.posicao}}
.broll{z-index:10;overflow:hidden;background:#000}
.broll .z{position:absolute;inset:0}
.broll img,.broll video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.br-leg{position:absolute;display:flex;align-items:center;gap:${Math.round(H * (vertical ? 0.009 : 0.016))}px;box-sizing:border-box;font-family:'${perfil.fonteDestaque?.familia ?? perfil.fonte.familia}',Georgia,serif;font-weight:600;color:${C.texto};line-height:1.15;text-shadow:0 2px 10px rgba(0,0,0,.9),0 0 3px rgba(0,0,0,.8);${vertical
  ? `left:6%;right:6%;top:${Math.round(H * 0.165)}px;justify-content:center;text-align:center;font-size:${Math.round(W * 0.044)}px;padding:${Math.round(H * 0.008)}px ${Math.round(W * 0.04)}px;background:radial-gradient(ellipse at center, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 72%)`
  : `left:${Math.round(W * 0.045)}px;bottom:${Math.round(H * 0.075)}px;max-width:60%;font-size:${Math.round(H * 0.037)}px;padding:${Math.round(H * 0.013)}px ${Math.round(W * 0.03)}px ${Math.round(H * 0.013)}px ${Math.round(W * 0.012)}px;background:linear-gradient(90deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,.35) 65%, rgba(0,0,0,0) 100%)`}}
.br-barra{flex:none;width:${Math.max(4, Math.round(H * (vertical ? 0.003 : 0.005)))}px;height:1.15em;background:${C.acento};border-radius:99px}
.leg{z-index:20;display:flex;align-items:flex-end;justify-content:center;box-sizing:border-box;padding:0 ${vertical ? '17%' : '7%'} ${Math.round(F.legendaBase * H)}px${vertical ? ' 7%' : ''}}
.leg .linha{display:flex;flex-wrap:wrap;justify-content:center;column-gap:.4em;row-gap:.12em;font-weight:800;font-size:${F.legendaFonte}px;line-height:1.15;text-align:center;text-shadow:0 3px 10px rgba(0,0,0,.95),0 0 4px #000,0 0 18px rgba(0,0,0,.7)}
.w{display:inline-block;color:${C.texto};opacity:${K.opacidadeFutura};transform-origin:50% 80%}
.painel{z-index:30}
.caixa{position:absolute;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:${Math.round(P.fonteTexto * 0.5)}px;${lado}}
.selo svg{width:${P.selo}px;height:auto;display:block;overflow:visible}
.ref{font-weight:800;font-size:${P.fonteRef}px;line-height:1.05;color:${C.acento};letter-spacing:.01em;text-shadow:0 2px 12px rgba(0,0,0,.6)}
.txt{font-weight:500;font-size:${P.fonteTexto}px;line-height:1.3;max-width:100%}
.dest{font-weight:800;font-size:${Math.round(P.fonteRef * 0.9)}px;line-height:1.1}
.dw{display:inline-block}
.barra{width:40%;height:${Math.round(P.fonteTexto * 0.22)}px;background:${C.acento};border-radius:99px}
.selo-cl{z-index:35}
.sg{position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:${Math.round(P.fonteTexto * 0.3)}px;transform-origin:0 0;filter:drop-shadow(0 4px 14px rgba(0,0,0,.75))}
.tit{font-weight:500;font-size:${Math.round(P.fonteTexto * 0.85)}px;line-height:1.2;color:${C.acento};letter-spacing:.02em}
.leit{display:grid;width:100%}
.leit .pg{grid-area:1/1;visibility:hidden;display:flex;flex-wrap:wrap;justify-content:${vertical ? 'center' : 'flex-start'};align-content:flex-start;column-gap:.42em;row-gap:.1em;font-weight:${perfil.fonteBiblia ? 600 : 800};font-size:${P.fonteLeitura ?? P.fonteTexto}px;line-height:1.25${perfil.fonteBiblia ? `;font-family:'${perfil.fonteBiblia.familia}',Georgia,serif` : ''}}
${cssLayout(s, perfil)}`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=${W}, height=${H}">
<!-- Gerado pelo orquestrador da Fase 1 a partir da Folha Mestre (${esc(String(perfil.id))}, saída ${esc(s.id)}). Não edite: altere a folha e gere de novo. -->
<link rel="stylesheet" href="${perfil.fonte.url}">
<script src="${perfil.gsap}"></script>
<style>${css}</style>
</head>
<body>
<div id="root" data-composition-id="${id}" data-start="0" data-duration="${n(s.duracao)}" data-width="${W}" data-height="${H}" data-fps="${s.fps}">
${html.join('\n')}
</div>
<script>
// Registro SÍNCRONO: o player do Studio procura a timeline logo ao carregar; se ela só aparecer depois
// (ex.: depois de esperar as fontes carregarem), o preview fica sem vídeo/som. O runtime do HyperFrames já espera as fontes antes de capturar.
(() => {
  const tl = gsap.timeline({ paused: true });
${tw.map(l => '  ' + l).join('\n')}
  window.__timelines = window.__timelines || {};
  window.__timelines[${J(id)}] = tl;
})();
</script>
</body>
</html>
`;
}

// Entrada do selo: o livro cresce, as páginas abrem a partir da lombada, a cruz desce, o brilho acende e a referência sobe.
function introSelo(id, t0) {
  return [`tl.from('#${id}-selo', { scale: 0.5, opacity: 0, rotation: -8, duration: 0.6, ease: 'back.out(1.7)' }, ${n(t0)});`,
    `tl.from('#${id}-pe', { scaleX: 0, svgOrigin: '100 95', duration: 0.5, ease: 'power3.out' }, ${n(t0 + 0.2)});`,
    `tl.from('#${id}-pd', { scaleX: 0, svgOrigin: '100 95', duration: 0.5, ease: 'power3.out' }, ${n(t0 + 0.2)});`,
    `tl.from('#${id}-cruz', { y: -24, opacity: 0, duration: 0.45, ease: 'power2.out' }, ${n(t0 + 0.45)});`,
    `tl.fromTo('#${id}-brilho', { scale: 0.6, opacity: 0, svgOrigin: '100 80' }, { scale: 1, opacity: 0.18, duration: 0.8, ease: 'sine.out' }, ${n(t0 + 0.3)});`,
    `tl.from('#${id}-ref', { y: 40, opacity: 0, duration: 0.5, ease: 'power3.out' }, ${n(t0 + 0.35)});`];
}

// Selo da Bíblia: livro aberto com cruz, desenho próprio do canal (as páginas abrem a partir da lombada).
function seloBiblia(id, C = {}) {
  const a = C.acento ?? '#FFD700', f = C.fundo ?? '#11151c';
  return `<svg viewBox="0 0 200 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<circle id="${id}-brilho" cx="100" cy="80" r="78" fill="${a}" opacity="0"/>
<g id="${id}-cruz"><rect x="95" y="2" width="10" height="40" rx="2" fill="${a}"/><rect x="85" y="12" width="30" height="9" rx="2" fill="${a}"/></g>
<path id="${id}-pe" d="M100 56 C76 44 42 42 16 50 L16 146 C42 138 76 140 100 152 Z" fill="${f}" stroke="${a}" stroke-width="5" stroke-linejoin="round"/>
<path id="${id}-pd" d="M100 56 C124 44 158 42 184 50 L184 146 C158 138 124 140 100 152 Z" fill="${f}" stroke="${a}" stroke-width="5" stroke-linejoin="round"/>
<g stroke="${a}" stroke-width="3" stroke-linecap="round" opacity=".55"><path d="M34 72 C52 67 70 68 86 74"/><path d="M34 90 C52 85 70 86 86 92"/><path d="M34 108 C52 103 70 104 86 110"/><path d="M114 74 C130 68 148 67 166 72"/><path d="M114 92 C130 86 148 85 166 90"/><path d="M114 110 C130 104 148 103 166 108"/></g>
<line x1="100" y1="56" x2="100" y2="152" stroke="${a}" stroke-width="4"/>
</svg>`;
}
