import { esc, norm, naTela } from './texto.js';
import { temposInscricao } from './plano.js';

const ICONE = { like: 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z', sino: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z', livro: 'M4 5.5C6.5 4.3 9.3 4.3 11.5 5.6V19c-2.2-1.3-5-1.3-7.5-.1V5.5zm16 0c-2.5-1.2-5.3-1.2-7.5.1V19c2.2-1.3 5-1.3 7.5-.1V5.5z', cursor: 'M4 2 L4 20 L8.6 15.6 L12 22.4 L14.8 21.1 L11.5 14.4 L17.6 14.4 Z' };

// Elementos do layout padrão do canal (perfil diadia-v2): gancho, palavras-chave, contador, número, tópico, citação,
// cartão de palavra do original e encerramento. Cada função devolve HTML + linhas de timeline; o CSS sai de cssLayout().
// Zonas: centro (gancho, citação, encerramento) · inferior (tópico, inscrição) · lateral direita (palavras, número, contador) · painel (palavra).

const n = (x) => Number(Number(x).toFixed(3));
const J = JSON.stringify;

export function compilarElementos(s, perfil) {
  const html = [], tw = [], vertical = s.formato === '9:16', C = perfil.cores, K = perfil.karaoke, D = perfil.duracoes;
  const sai = (e) => n(Math.max(e.inicio + 0.3, e.fim - 0.4));
  const fora = vertical ? '{ yPercent: 100 }' : '{ xPercent: -100 }';
  const clip = (e, classe, dentro, faixa = 5) =>
    html.push(`<div id="${e.id}" class="clip ${classe}" data-start="${e.inicio}" data-duration="${n(e.fim - e.inicio)}" data-track-index="${faixa}">${dentro}</div>`);
  const palavrasSoltas = (id, texto) => String(texto).split(/\s+/).filter(Boolean).map((w, i) => `<span class="dw" id="${id}-d${i}">${esc(w)}</span>`).join(' ');

  for (const e of s.elementos ?? []) {
    if (e.tipo === 'gancho') {
      clip(e, 'centro', `<div class="veu" id="${e.id}-veu"></div><div class="gancho" id="${e.id}-g">${palavrasSoltas(e.id, e.texto)}</div><div class="barra-c" id="${e.id}-b"></div>`, 6);
      tw.push(`tl.from('#${e.id}-veu', { opacity: 0, duration: 0.35, ease: 'none' }, ${e.inicio});`,
        `tl.from('#${e.id}-g .dw', { y: 50, opacity: 0, duration: 0.5, stagger: 0.07, ease: 'power3.out' }, ${n(e.inicio + 0.1)});`,
        `tl.from('#${e.id}-b', { scaleX: 0, duration: 0.6, ease: 'power3.out' }, ${n(e.inicio + 0.45)});`,
        `tl.to('#${e.id}', { opacity: 0, duration: 0.4, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'palavras') {
      // lista curta na lateral direita: cada item entra quando é falado, com o número e um traço dourado embaixo
      const itens = e.itens.map((it, k) => `<div class="li" id="${e.id}-c${k}"><span class="li-n">${k + 1}</span><span class="li-c"><span class="li-t">${esc(it.texto)}</span><span class="li-u" id="${e.id}-u${k}"></span></span></div>`).join('');
      clip(e, 'lateral', `<div class="li-sombra" id="${e.id}-sb"></div><div class="lista" id="${e.id}-cs">${itens}</div>`);
      tw.push(`tl.fromTo('#${e.id}-sb', { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'power2.out' }, ${e.itens[0]?.t ?? e.inicio});`);
      e.itens.forEach((it, k) => tw.push(
        `tl.fromTo('#${e.id}-c${k}', { opacity: 0, x: 50 }, { opacity: 1, x: 0, duration: 0.45, ease: 'back.out(1.6)' }, ${it.t});`,
        `tl.fromTo('#${e.id}-u${k}', { scaleX: 0 }, { scaleX: 1, duration: 0.5, ease: 'power2.out' }, ${n(it.t + 0.15)});`));
      tw.push(`tl.to(['#${e.id}-cs', '#${e.id}-sb'], { opacity: 0, x: 30, duration: 0.4, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'contador') {
      const itens = e.itens.map((it, k) => `<div class="cont-i" id="${e.id}-i${k}">${esc(it.texto)}</div>`).join('');
      clip({ ...e, inicio: e.itens[0]?.t ?? e.inicio }, 'lateral', `<div class="cartao cont" id="${e.id}-cx"><div class="cont-g">${itens}</div></div>`);
      const t0 = e.itens[0]?.t ?? e.inicio;
      tw.push(`tl.from('#${e.id}-cx', { opacity: 0, x: 60, duration: 0.45, ease: 'power3.out' }, ${t0});`);
      e.itens.forEach((it, k) => {
        tw.push(`tl.fromTo('#${e.id}-i${k}', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power3.out' }, ${it.t});`);
        const prox = e.itens[k + 1];
        if (prox) tw.push(`tl.to('#${e.id}-i${k}', { opacity: 0, y: -40, duration: 0.3, ease: 'power2.in' }, ${n(Math.max(it.t + 0.4, prox.t - 0.3))});`);
      });
      tw.push(`tl.to('#${e.id}-cx', { opacity: 0, x: 60, duration: 0.4, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'numero') {
      const contavel = typeof e.valor === 'number';
      clip(e, 'lateral', `<div class="cartao num" id="${e.id}-cx"><div class="num-v"><span id="${e.id}-v">${esc(contavel ? 0 : e.valor)}</span>${e.unidade ? `<span class="num-u">${esc(e.unidade)}</span>` : ''}</div>${e.rotulo ? `<div class="num-r" id="${e.id}-r">${esc(e.rotulo)}</div>` : ''}</div>`);
      tw.push(`tl.from('#${e.id}-cx', { opacity: 0, x: 60, duration: 0.45, ease: 'power3.out' }, ${e.inicio});`);
      if (contavel) tw.push(`tl.fromTo('#${e.id}-v', { textContent: 0 }, { textContent: ${e.valor}, snap: { textContent: 1 }, duration: 0.9, ease: 'power2.out' }, ${n(e.inicio + 0.15)});`);
      if (e.rotulo) tw.push(`tl.from('#${e.id}-r', { opacity: 0, y: 14, duration: 0.4, ease: 'power2.out' }, ${n(e.inicio + 0.5)});`);
      tw.push(`tl.to('#${e.id}-cx', { opacity: 0, x: 60, duration: 0.4, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'topico') {
      clip(e, 'inferior', `<div class="topico" id="${e.id}-cx">${e.numero != null ? `<span class="top-n" id="${e.id}-n">${esc(e.numero)}</span>` : ''}<span class="top-t" id="${e.id}-t">${esc(e.texto)}</span></div>`);
      tw.push(`tl.from('#${e.id}-cx', { opacity: 0, x: -80, duration: 0.5, ease: 'power3.out' }, ${e.inicio});`);
      if (e.numero != null) tw.push(`tl.from('#${e.id}-n', { scale: 0, rotation: -30, duration: 0.5, ease: 'back.out(2)' }, ${n(e.inicio + 0.1)});`);
      tw.push(`tl.to('#${e.id}-cx', { opacity: 0, x: -60, duration: 0.4, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'citacao') {
      // com a fala: páginas de até 3 linhas, uma por vez, no mesmo lugar (a próxima entra quando a 1ª palavra dela é falada)
      const pgs = e.palavras?.length ? (e.paginas?.length ? e.paginas : [{ de: 0, ate: e.palavras.length - 1, inicio: null }]) : null;
      const corpo = pgs
        ? `<div class="cit-pgs">${pgs.map((p, k) => `<div class="cit-t" id="${e.id}-pg${k}">${e.palavras.slice(p.de, p.ate + 1).map((w, i) => `<span id="${e.id}-w${p.de + i}" class="w">${esc(naTela(w.text))}</span>`).join('')}</div>`).join('')}</div>`
        : `<div class="cit-t">${palavrasSoltas(e.id, e.texto ?? '')}</div>`;
      clip(e, 'centro', `<div class="veu" id="${e.id}-veu"></div><div class="cit" id="${e.id}-cx"><div class="aspas" id="${e.id}-a">“</div>${corpo}</div>`, 6);
      if (pgs) pgs.forEach((p, k) => {
        if (k > 0) tw.push(`tl.set('#${e.id}-pg${k}', { opacity: 0 }, ${e.inicio});`, `tl.fromTo('#${e.id}-pg${k}', { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, ${p.inicio});`);
        if (pgs[k + 1]) tw.push(`tl.to('#${e.id}-pg${k}', { opacity: 0, duration: 0.2, ease: 'none' }, ${n(Math.max(e.inicio, pgs[k + 1].inicio - 0.2))});`);
      });
      tw.push(`tl.from('#${e.id}-veu', { opacity: 0, duration: 0.4, ease: 'none' }, ${e.inicio});`,
        `tl.from('#${e.id}-a', { opacity: 0, scale: 0.6, duration: 0.5, ease: 'back.out(1.6)' }, ${n(e.inicio + 0.05)});`);
      if (e.palavras?.length) e.palavras.forEach((w, i) => {
        tw.push(`tl.set('#${e.id}-w${i}', { opacity: 1, color: ${J(K.cor)} }, ${w.inicio});`);
        const prox = e.palavras[i + 1];
        if (prox) tw.push(`tl.set('#${e.id}-w${i}', { color: ${J(C.texto)} }, ${prox.inicio});`);
      });
      else tw.push(`tl.from('#${e.id}-cx .dw', { opacity: 0, y: 20, duration: 0.4, stagger: 0.05, ease: 'power2.out' }, ${n(e.inicio + 0.15)});`);
      tw.push(`tl.to('#${e.id}', { opacity: 0, duration: 0.45, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'palavra') {
      clip(e, 'painel', `<div class="caixa" id="${e.id}-cx" data-layout-allow-overflow><div class="pal-l">Palavra original</div><div class="pal-t" id="${e.id}-t">${esc(e.termo)}</div>${e.original ? `<div class="pal-o" id="${e.id}-o">${esc(e.original)}</div>` : ''}${e.significado ? `<div class="pal-s" id="${e.id}-s">${esc(e.significado)}</div>` : ''}<div class="barra" id="${e.id}-b"></div></div>`, 3);
      const ent = Math.min(D.painelEntrada, (e.fim - e.inicio) / 3), saiP = Math.min(D.painelSaida, (e.fim - e.inicio) / 3);
      tw.push(`tl.from('#${e.id}-cx', { ...${fora}, duration: ${n(ent)}, ease: 'expo.out' }, ${e.inicio});`,
        `tl.from('#${e.id}-t', { y: 40, opacity: 0, duration: 0.5, ease: 'power3.out' }, ${n(e.inicio + 0.2)});`);
      if (e.original) tw.push(`tl.from('#${e.id}-o', { opacity: 0, y: 20, duration: 0.5, ease: 'power2.out' }, ${n(e.inicio + 0.55)});`);
      if (e.significado) tw.push(`tl.from('#${e.id}-s', { opacity: 0, y: 20, duration: 0.5, ease: 'power2.out' }, ${n(e.inicio + 0.85)});`);
      tw.push(`tl.from('#${e.id}-b', { scaleX: 0, transformOrigin: '${vertical ? '50%' : '0%'} 50%', duration: 0.5, ease: 'power3.out' }, ${n(e.inicio + 0.4)});`,
        `tl.to('#${e.id}-cx', { ...${fora}, duration: ${n(saiP)}, ease: 'power2.in' }, ${n(e.fim - saiP)});`);
    }

    if (e.tipo === 'frase' && e.estilo === 'assinatura') {
      // Assinatura (só 16:9): canto inferior direito, sem mover o avatar nem escurecer a lateral. A 1ª linha é pequena e branca,
      // a última é a palavra-chave, maior e na cor de destaque; as palavras entram com a fala e a barra da direita cresce.
      const ult = e.itens.length - 1, saida = n(Math.max(e.inicio + 0.6, e.fim - 0.4));
      const linhas = e.itens.map((it, k) => `<div class="as-l${k === ult ? ' as-k' : ''}" id="${e.id}-l${k}"${k === ult && it.texto.length > 17 ? ` style="font-size:${it.texto.length > 22 ? 60 : 72}px"` : ''}>${String(it.texto).split(/\s+/).filter(Boolean).map(w => `<span class="as-w">${esc(w)}</span>`).join(' ')}</div>`).join('');
      const rot = e.rotulo ? `<div class="as-r" id="${e.id}-r">${esc(e.rotulo)}</div>` : '';
      clip(e, 'as-clip', `<div class="as-som" id="${e.id}-f"></div><div class="as" id="${e.id}-cx"><div class="as-barra" id="${e.id}-b"></div>${rot}${linhas}</div>`, 3);
      tw.push(`tl.fromTo('#${e.id}-f', { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power1.out' }, ${e.inicio});`,
        `tl.fromTo('#${e.id}-b', { scaleY: 0 }, { scaleY: 1, duration: 0.6, ease: 'power3.out' }, ${n(e.inicio + 0.05)});`);
      if (rot) tw.push(`tl.fromTo('#${e.id}-r', { opacity: 0, x: 22 }, { opacity: 1, x: 0, duration: 0.45, ease: 'power2.out' }, ${n(e.inicio + 0.1)});`);
      e.itens.forEach((it, k) => tw.push(`tl.fromTo('#${e.id}-l${k} .as-w', { opacity: 0, x: 23 }, { opacity: 1, x: 0, duration: 0.45, stagger: 0.12, ease: 'power2.out' }, ${n(Math.max(it.t, e.inicio + 0.1))});`));
      tw.push(`tl.to('#${e.id}-cx, #${e.id}-f', { opacity: 0, duration: 0.38, ease: 'power1.in' }, ${saida});`);
      continue;
    }

    if (e.tipo === 'frase') {
      // Painel à esquerda (16:9) / embaixo (9:16): fundo desliza, barra dourada cresce, cada palavra sobe de trás de uma máscara
      // quando a linha é falada; o trecho em "realce" fica dourado, pulsa, ganha sublinhado e um brilho que passa.
      const realces = (e.realce ?? []).map(x => x.split(/\s+/).map(norm).filter(Boolean));
      const todoOuro = !realces.length;
      const linhas = e.itens.map((it, k) => {
        const ws = String(it.texto).split(/\s+/).filter(Boolean), nk = ws.map(norm), ouro = ws.map(() => todoOuro);
        for (const r of realces) for (let i = 0; i + r.length <= nk.length; i++) if (r.every((t, q) => nk[i + q] === t)) for (let q = 0; q < r.length; q++) ouro[i + q] = true;
        const spans = ws.map((w, i) => `<span class="fr-m"><span class="fr-w${ouro[i] ? ' ouro' : ''}" id="${e.id}-l${k}w${i}">${esc(w)}</span></span>`).join(' ');
        return { html: `<div class="fr-l" id="${e.id}-l${k}">${spans}${ouro.some(Boolean) ? `<div class="fr-u" id="${e.id}-u${k}"></div>` : ''}</div>`, temOuro: ouro.some(Boolean), nOuro: ouro };
      });
      const rot = e.rotulo ? `<div class="fr-r" id="${e.id}-r">${esc(e.rotulo)}</div>` : '';
      clip(e, 'fr-clip', `<div class="fr-fundo" id="${e.id}-f"></div><div class="fr" id="${e.id}-cx"><div class="fr-barra" id="${e.id}-b"></div>${rot}${linhas.map(l => l.html).join('')}</div>`, 3);
      const t0 = e.inicio, d = e.fim - e.inicio, saida = n(Math.max(t0 + 0.6, e.fim - 0.55));
      tw.push(`tl.fromTo('#${e.id}-f', { opacity: 0, ${vertical ? 'yPercent: 40' : 'xPercent: -35'} }, { opacity: 1, ${vertical ? 'yPercent: 0' : 'xPercent: 0'}, duration: 0.5, ease: 'power3.out' }, ${t0});`,
        `tl.fromTo('#${e.id}-b', { scaleY: 0 }, { scaleY: 1, duration: 0.7, ease: 'expo.out' }, ${n(t0 + 0.1)});`,
        `tl.fromTo('#${e.id}-cx', { scale: 1 }, { scale: 1.04, duration: ${n(d)}, ease: 'sine.inOut' }, ${t0});`);
      if (rot) tw.push(`tl.fromTo('#${e.id}-r', { opacity: 0, x: -40, scaleX: 1.35 }, { opacity: 1, x: 0, scaleX: 1, duration: 0.6, ease: 'power3.out' }, ${n(t0 + 0.15)});`);
      e.itens.forEach((it, k) => {
        const tk = n(Math.max(it.t, t0 + (rot ? 0.3 : 0.2)));
        tw.push(`tl.fromTo('#${e.id}-l${k} .fr-w', { yPercent: 115, rotation: 7 }, { yPercent: 0, rotation: 0, duration: 0.7, stagger: 0.07, ease: 'power4.out' }, ${tk});`);
        if (linhas[k].temOuro) {
          const ids = linhas[k].nOuro.map((o, i) => o ? `#${e.id}-l${k}w${i}` : null).filter(Boolean).join(',');
          const tOuro = n(tk + 0.35 + 0.07 * linhas[k].nOuro.indexOf(true));
          tw.push(`tl.fromTo('#${e.id}-l${k}', { scale: 1 }, { scale: 1.06, duration: 0.22, ease: 'power2.out', yoyo: true, repeat: 1, transformOrigin: '${vertical ? '50%' : '0%'} 80%' }, ${tOuro});`,   // pulso na linha inteira: palavras não se encostam
            `tl.fromTo('${ids}', { backgroundPosition: '120% 0%' }, { backgroundPosition: '-60% 0%', duration: 1.3, ease: 'power1.inOut' }, ${n(tOuro + 0.2)});`,
            `tl.fromTo('#${e.id}-u${k}', { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: 'power3.out' }, ${n(tOuro + 0.1)});`);
        }
      });
      tw.push(`tl.to('#${e.id}-cx .fr-l, #${e.id}-cx .fr-r', { y: -36, opacity: 0, duration: 0.35, stagger: 0.05, ease: 'power2.in' }, ${saida});`,
        `tl.to('#${e.id}-b', { scaleY: 0, duration: 0.35, ease: 'power2.in' }, ${saida});`,
        `tl.to('#${e.id}-f', { opacity: 0, duration: 0.4, ease: 'power2.in' }, ${n(saida + 0.15)});`);
    }

    if (e.tipo === 'inscricao') {
      // Cartão no canto inferior esquerdo: o cursor clica em Inscrever-se (vira "Inscrito"), no like (enche de dourado, com
      // estouro de partículas) e no sino (balança). Posições fixas em px dentro do cartão (16:9); no 9:16 o cartão é ampliado.
      const T = temposInscricao(e), id = e.id, curtir = e.curtir !== false, sino = e.sino !== false;
      const svg = (d, cls, extra = '') => `<svg class="${cls}" viewBox="0 0 24 24"${extra}><path d="${d}"/></svg>`;
      const marca = s.identidade ? `<img class="cta-logo" src="${esc(s.identidade.src)}" alt="">` : `<div class="cta-logo cta-logo-v">${svg(ICONE.livro, 'cta-livro')}</div>`;
      const alvo = { bt: [253, 84] };
      let xIcone = 400;
      const like = curtir ? `<div class="cta-ic" id="${id}-lk" style="left:${xIcone}px">${svg(ICONE.like, 'cta-o')}<div class="cta-on" id="${id}-lk1">${svg(ICONE.like, 'cta-f')}</div>${[0, 1, 2, 3, 4, 5].map(i => `<i class="cta-p" id="${id}-p${i}"></i>`).join('')}</div>` : '';
      if (curtir) { alvo.lk = [xIcone + 36, 66]; xIcone += 90; }
      const bell = sino ? `<div class="cta-ic" id="${id}-sn" style="left:${xIcone}px"><div class="cta-sw" id="${id}-snw">${svg(ICONE.sino, 'cta-o')}<div class="cta-on" id="${id}-sn1">${svg(ICONE.sino, 'cta-f')}</div></div></div>` : '';
      if (sino) { alvo.sn = [xIcone + 36, 66]; xIcone += 90; }
      const largura = xIcone + 10;
      clip(e, 'inferior', `<div class="cta-pos"><div class="cta" id="${id}-cx" style="width:${largura}px">${marca}<div class="cta-t">${esc(e.texto ?? perfil.inscricao?.texto ?? 'Gostou do vídeo?')}</div>`
        + `<div class="cta-bt" id="${id}-bt"><span class="cta-bt-a" id="${id}-bta">INSCREVER-SE</span><span class="cta-bt-b" id="${id}-btb">INSCRITO ✓</span><i class="cta-rp" id="${id}-rp"></i></div>`
        + `${like}${bell}${svg(ICONE.cursor, 'cta-cur', ` id="${id}-cur"`)}</div></div>`);
      const k = T.k, d = (x) => n(x * k);
      const alvos = [alvo.bt, alvo.lk, alvo.sn].filter(Boolean);
      tw.push(`tl.fromTo('#${id}-cx', { opacity: 0, x: -70 }, { opacity: 1, x: 0, duration: ${d(0.5)}, ease: 'power3.out' }, ${T.entra});`,
        `tl.fromTo('#${id}-cx .cta-logo', { scale: 0.4, rotation: -25 }, { scale: 1, rotation: 0, duration: ${d(0.5)}, ease: 'back.out(2)' }, ${n(T.entra + d(0.15))});`,
        `tl.fromTo('#${id}-cur', { x: ${largura + 120}, y: 190, opacity: 0 }, { x: ${alvos[0][0] - 6}, y: ${alvos[0][1] - 4}, opacity: 1, duration: ${d(0.6)}, ease: 'power2.inOut' }, ${n(T.cliques[0] - d(0.65))});`);
      T.cliques.forEach((t, i) => {
        const [x, y] = alvos[i];
        if (i > 0) tw.push(`tl.to('#${id}-cur', { x: ${x - 6}, y: ${y - 4}, duration: ${d(0.45)}, ease: 'power2.inOut' }, ${n(t - d(0.5))});`);
        tw.push(`tl.fromTo('#${id}-cur', { scale: 1 }, { scale: 0.78, duration: ${d(0.09)}, yoyo: true, repeat: 1, ease: 'power1.inOut' }, ${t});`);
      });
      tw.push(`tl.fromTo('#${id}-rp', { scale: 0, opacity: 0.6 }, { scale: 3.2, opacity: 0, duration: ${d(0.5)}, ease: 'power2.out' }, ${T.cliques[0]});`,
        `tl.fromTo('#${id}-bt', { scale: 1 }, { scale: 0.92, duration: ${d(0.09)}, yoyo: true, repeat: 1 }, ${T.cliques[0]});`,
        `tl.to('#${id}-bta', { opacity: 0, duration: ${d(0.15)} }, ${n(T.cliques[0] + d(0.08))});`,
        `tl.fromTo('#${id}-btb', { opacity: 0 }, { opacity: 1, duration: ${d(0.15)} }, ${n(T.cliques[0] + d(0.08))});`,
        `tl.fromTo('#${id}-bt', { backgroundColor: '#E02424' }, { backgroundColor: 'rgba(255,255,255,0.16)', duration: ${d(0.2)} }, ${n(T.cliques[0] + d(0.08))});`);
      let c = 1;
      if (curtir) {
        const t = T.cliques[c++];
        tw.push(`tl.fromTo('#${id}-lk1', { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: ${d(0.35)}, ease: 'back.out(3)' }, ${t});`,
          `tl.fromTo('#${id}-lk', { rotation: 0 }, { rotation: -14, duration: ${d(0.12)}, yoyo: true, repeat: 1, ease: 'power1.inOut' }, ${t});`);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
          tw.push(`tl.fromTo('#${id}-p${i}', { x: 0, y: 0, scale: 1, opacity: 1 }, { x: ${Math.round(Math.cos(a) * 58)}, y: ${Math.round(Math.sin(a) * 58)}, scale: 0.2, opacity: 0, duration: ${d(0.55)}, ease: 'power2.out' }, ${n(t + d(0.05))});`);
        }
      }
      if (sino) {
        const t = T.cliques[c++];
        tw.push(`tl.fromTo('#${id}-sn1', { opacity: 0 }, { opacity: 1, duration: ${d(0.15)} }, ${t});`,
          `tl.fromTo('#${id}-snw', { rotation: 0 }, { keyframes: [{ rotation: -22 }, { rotation: 18 }, { rotation: -12 }, { rotation: 7 }, { rotation: 0 }], duration: ${d(0.75)}, ease: 'none' }, ${t});`);
      }
      tw.push(`tl.to('#${id}-cur', { opacity: 0, x: '+=60', y: '+=40', duration: ${d(0.35)}, ease: 'power2.in' }, ${T.cursorSai});`,
        `tl.to('#${id}-cx', { opacity: 0, x: -70, duration: 0.4, ease: 'power2.in' }, ${sai(e)});`);
    }

    if (e.tipo === 'encerramento') {
      const logo = s.identidade ? `<img class="enc-logo" id="${e.id}-l" src="${esc(s.identidade.src)}" alt="">` : '';
      clip(e, 'centro', `<div class="veu" id="${e.id}-veu"></div><div class="enc" id="${e.id}-cx">${logo}<div class="enc-t" id="${e.id}-t">${esc(e.texto ?? perfil.encerramento?.texto ?? '')}</div><div class="barra-c" id="${e.id}-b"></div></div>`, 6);
      tw.push(`tl.fromTo('#${e.id}-veu', { opacity: 0 }, { opacity: 0.55, duration: 1.2, ease: 'sine.inOut' }, ${e.inicio});`);
      if (logo) tw.push(`tl.from('#${e.id}-l', { opacity: 0, scale: 0.85, duration: 0.8, ease: 'power2.out' }, ${n(e.inicio + 0.3)});`);
      tw.push(`tl.from('#${e.id}-t', { opacity: 0, y: 24, duration: 0.7, ease: 'power2.out' }, ${n(e.inicio + 0.6)});`,
        `tl.from('#${e.id}-b', { scaleX: 0, duration: 0.7, ease: 'power3.out' }, ${n(e.inicio + 0.9)});`);
    }
  }
  return { html, tw };
}

export function cssLayout(s, perfil) {
  const v = s.formato === '9:16', W = s.w, H = s.h, C = perfil.cores, F = perfil.formatos[s.formato], P = F.painel;
  const serif = perfil.fonteBiblia?.familia ? `'${perfil.fonteBiblia.familia}',Georgia,serif` : 'Georgia,serif';
  const px = (x) => `${Math.round(x)}px`;
  const fundo = C.fundo ?? '#0E1626', cartao = C.cartao ?? 'rgba(14,22,38,.86)', veu = C.veu ?? 'rgba(8,12,22,.78)';
  const sombra = 'text-shadow:0 3px 12px rgba(0,0,0,.85)';
  return `
.centro{z-index:40;display:flex;align-items:center;justify-content:center}
.veu{position:absolute;inset:0;background:${veu}}
.gancho{position:relative;max-width:${v ? '86%' : '72%'};text-align:center;font-weight:800;font-size:${px(v ? 96 : 92)};line-height:1.12;${sombra}}
.barra-c{position:absolute;left:50%;margin-left:-${px(W * 0.06)};width:${px(W * 0.12)};height:${px(v ? 12 : 10)};top:${v ? '62%' : '70%'};background:${C.acento};border-radius:99px}
.inferior{z-index:25;pointer-events:none}
.li-sombra{position:absolute;right:0;${v ? `top:${px(H * 0.42)};height:${px(H * 0.3)};width:${px(W * 0.88)};-webkit-mask-image:linear-gradient(180deg, transparent, #000 25%, #000 75%, transparent);mask-image:linear-gradient(180deg, transparent, #000 25%, #000 75%, transparent)` : `top:0;bottom:0;width:${px(W * 0.36)}`};background:linear-gradient(270deg, ${fundo}B8, ${fundo}73 60%, ${fundo}00);opacity:0}
.lista{position:absolute;right:${px(W * (v ? 0.18 : 0.04))};top:${px(H * (v ? 0.47 : 0.31))};display:flex;flex-direction:column;gap:${px(v ? 40 : 46)}}
.li{display:flex;align-items:center;opacity:0}
.li-n{flex:none;display:flex;align-items:center;justify-content:center;width:${px(v ? 62 : 60)};height:${px(v ? 62 : 60)};margin-right:${px(v ? 24 : 22)};border-radius:50%;background:${C.acento};color:${fundo};font-weight:800;font-size:${px(v ? 37 : 34)}}
.li-t{display:block;white-space:nowrap;font-weight:800;font-size:${px(v ? 62 : 58)};line-height:1.15;${sombra}}
.li-u{display:block;height:${px(v ? 6 : 5)};margin-top:${px(4)};background:${C.acento};border-radius:99px;transform-origin:0% 50%;transform:scaleX(0)}
.lateral{z-index:25;pointer-events:none}
.cartao{position:absolute;box-sizing:border-box;background:${cartao};border-radius:${px(v ? 32 : 28)};border-left:${px(v ? 10 : 8)} solid ${C.acento};box-shadow:0 12px 40px rgba(0,0,0,.5);padding:${v ? '28px 40px' : '26px 40px'}}
.num,.cont{${v ? `left:44.5%;transform:translateX(-50%);top:${px(H * 0.47)}` : `right:${px(W * 0.06)};top:${px(H * 0.24)}`};min-width:${px(v ? 520 : 420)};text-align:center}
.num-v{display:flex;align-items:baseline;justify-content:center;gap:12px;font-weight:800;font-size:${px(v ? 170 : 150)};line-height:1;color:${C.acento}}
.num-u{font-size:.45em;color:${C.texto}}
.num-r{margin-top:10px;font-weight:500;font-size:${px(v ? 42 : 38)};line-height:1.2;max-width:${px(v ? 760 : 520)}}
.cont-g{display:grid}
.cont{min-width:0;max-width:${px(v ? 760 : 440)}}
.cont-i{grid-area:1/1;white-space:nowrap;font-weight:800;font-size:${px(v ? 60 : 50)};line-height:1.15;opacity:0}
.topico{position:absolute;${v ? `left:50%;transform:translateX(-50%);top:${px(H * 0.58)}` : `left:${px(W * 0.05)};bottom:${px(H * 0.12)}`};display:flex;align-items:center;gap:${px(22)};background:${cartao};border-radius:99px;padding:${v ? '14px 40px 14px 14px' : '12px 40px 12px 12px'};box-shadow:0 8px 28px rgba(0,0,0,.5);white-space:nowrap}
.top-n{display:inline-flex;align-items:center;justify-content:center;width:${px(v ? 92 : 84)};height:${px(v ? 92 : 84)};border-radius:50%;background:${C.acento};color:${fundo};font-weight:800;font-size:${px(v ? 56 : 50)}}
.top-t{font-weight:800;font-size:${px(v ? 52 : 48)}}
.cit{position:relative;max-width:${v ? '84%' : '70%'};text-align:center}
.aspas{font-family:${serif};font-size:${px(v ? 220 : 200)};line-height:.6;color:${C.acento};height:${px(v ? 110 : 100)}}
.cit-t{display:flex;flex-wrap:wrap;justify-content:center;column-gap:.32em;font-family:${serif};font-style:italic;font-weight:500;font-size:${px(v ? 70 : 72)};line-height:1.25;${sombra}}
.cit-t .w{font-family:inherit}
.cit-pgs{display:grid}.cit-pgs>.cit-t{grid-area:1/1;align-content:center}
.pal-l{font-weight:500;font-size:${px(P.fonteTexto * 0.7)};letter-spacing:.14em;text-transform:uppercase;color:${C.acento}}
.pal-t{font-weight:800;font-size:${px(P.fonteRef * 1.05)};line-height:1.05}
.pal-o{font-family:${serif};font-style:italic;font-size:${px(P.fonteTexto * 1.15)};color:${C.acento}}
.pal-s{font-weight:500;font-size:${px(P.fonteTexto * 0.9)};line-height:1.3}
.enc{position:relative;display:flex;flex-direction:column;align-items:center;gap:${px(28)}}
.enc .barra-c{position:static;margin:0}
.enc-logo{width:${px(W * (v ? 0.32 : 0.16))};height:auto;border-radius:50%}
.enc-t{font-weight:800;font-size:${px(v ? 60 : 64)};text-align:center;${sombra}}
.cta-pos{position:absolute;${v ? `left:44.5%;top:${px(H * 0.6)};transform:translateX(-50%) scale(1.3);transform-origin:50% 0` : `left:${px(W * 0.05)};bottom:${px(H * 0.08)};transform:scale(1.25);transform-origin:0 100%`}}
.cta{position:relative;height:132px;border-radius:66px 28px 28px 66px;background:${cartao};box-shadow:0 12px 40px rgba(0,0,0,.5);border:2px solid rgba(255,255,255,.08)}
.cta-logo{position:absolute;left:24px;top:24px;width:84px;height:84px;border-radius:50%;object-fit:cover;background:${fundo};border:3px solid ${C.acento}}
.cta-logo-v{display:flex;align-items:center;justify-content:center;box-sizing:border-box}
.cta-livro{width:46px;height:46px;fill:${C.acento}}
.cta-t{position:absolute;left:128px;top:16px;white-space:nowrap;font-weight:500;font-size:26px;color:rgba(255,255,255,.85)}
.cta-bt{position:absolute;left:128px;top:56px;width:250px;height:54px;border-radius:12px;background:#E02424;overflow:hidden;font-weight:800;font-size:25px;letter-spacing:.04em}
.cta-bt span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.cta-bt-b{opacity:0;color:rgba(255,255,255,.85)}
.cta-rp{position:absolute;left:115px;top:17px;width:20px;height:20px;border-radius:50%;background:#fff;opacity:0}
.cta-ic{position:absolute;top:30px;width:72px;height:72px;border-radius:50%;background:rgba(255,255,255,.1)}
.cta-ic svg{position:absolute;left:18px;top:18px;width:36px;height:36px}
.cta-sw,.cta-on{position:absolute;inset:0;transform-origin:50% 25%}
.cta-on{opacity:0;transform-origin:50% 50%}
.cta-o{fill:none;stroke:#fff;stroke-width:1.6}
.cta-f{fill:${C.acento}}
.cta-p{position:absolute;left:31px;top:31px;width:10px;height:10px;border-radius:50%;background:${C.acento};opacity:0}
.cta-cur{position:absolute;left:0;top:0;width:54px;height:54px;fill:#fff;stroke:#111;stroke-width:1.3;filter:drop-shadow(0 3px 6px rgba(0,0,0,.5));opacity:0;transform-origin:20% 10%}
.as-clip{z-index:26;pointer-events:none}
.as-som{position:absolute;left:0;right:0;bottom:0;height:42%;background:linear-gradient(0deg, ${fundo}D1 0%, ${fundo}6B 55%, ${fundo}00 100%)}
.as{position:absolute;right:4%;bottom:10%;max-width:${px(W * 0.42)};padding-right:${px(W * 0.017)};text-align:right;font-family:'${perfil.fonteDestaque?.familia ?? 'Playfair Display'}',Georgia,serif;font-weight:800;line-height:1.16;color:#fff;text-shadow:0 3px 14px rgba(0,0,0,.9)}
.as-barra{position:absolute;right:0;top:6px;bottom:2px;width:6px;background:${C.acento};border-radius:9px;transform-origin:50% 100%}
.as-r{font-family:${perfil.fonte?.familia ? `'${perfil.fonte.familia}',` : ''}sans-serif;font-size:26px;letter-spacing:.2em;text-transform:uppercase;color:${C.acento};margin-bottom:8px}
.as-l{font-size:48px}
.as-k{font-size:86px;color:${C.acento}}
.as-w{display:inline-block}
.fr-clip{z-index:30;pointer-events:none}
.fr-fundo{position:absolute;${v ? `left:0;right:0;bottom:0;height:${px(H * 0.5)};background:linear-gradient(0deg, ${fundo} 0%, ${fundo}F2 68%, ${fundo}00 100%)` : `left:0;top:0;bottom:0;width:${px(W * (F.painel?.tamanho ?? 0.42) + 120)};background:linear-gradient(90deg, ${fundo}FA 0%, ${fundo}EB 70%, ${fundo}00 100%)`}}
.fr{position:absolute;box-sizing:border-box;${v ? `left:6%;right:17%;bottom:${px(H * 0.155)};text-align:center;padding-top:30px` : `left:${px(W * 0.05)};top:0;bottom:0;width:${px(W * ((F.painel?.tamanho ?? 0.42) - 0.06))};display:flex;flex-direction:column;justify-content:center;padding-left:46px`};transform-origin:${v ? '50% 100%' : '0% 50%'}}
.fr-barra{position:absolute;background:${C.acento};border-radius:99px;${v ? 'left:50%;top:0;width:120px;height:8px;margin-left:-60px' : `left:0;top:${px(H * 0.3)};bottom:${px(H * 0.3)};width:9px`};transform-origin:50% ${v ? '50%' : '0%'};box-shadow:0 0 24px ${C.acento}88}
.fr-r{font-weight:800;font-size:${px(v ? 38 : 32)};letter-spacing:.22em;text-transform:uppercase;color:${C.acento};margin-bottom:${px(18)};transform-origin:${v ? '50%' : '0%'} 50%}
.fr-l{position:relative;font-family:'${perfil.fonteDestaque?.familia ?? 'Playfair Display'}',Georgia,serif;font-weight:800;font-size:${px(v ? 88 : 92)};line-height:1.1;margin-bottom:${px(10)};filter:drop-shadow(0 4px 14px rgba(0,0,0,.6))}
.fr-m{display:inline-block;overflow:hidden;vertical-align:bottom;padding:0 .04em .12em;margin:0 -.04em -.12em}
.fr-w{display:inline-block;transform-origin:0% 100%}
.fr-w.ouro{color:transparent;background:linear-gradient(100deg, ${C.acento} 0%, ${C.acento} 38%, ${C.brilhoRealce ?? '#FFF7DA'} 50%, ${C.acento} 62%, ${C.acento} 100%);background-size:260% 100%;background-position:120% 0%;-webkit-background-clip:text;background-clip:text}
.fr-u{height:${px(v ? 8 : 7)};width:${v ? '40%' : '46%'};margin:${px(6)} ${v ? 'auto' : '0'} 0;background:linear-gradient(90deg, ${C.acento}, ${C.acento}00);border-radius:99px;transform-origin:${v ? '50%' : '0%'} 50%}
.ctit{position:absolute;z-index:46;top:${px(H * (v ? (s.parte ? 0.07 : 0.09) : 0.04))};right:${px(W * (v ? 0.05 : 0.035))};display:flex;align-items:center;gap:${px(14)};opacity:${perfil.titulo?.opacidade ?? 0.55};pointer-events:none}
.ctit-logo{height:${px(v ? 64 : 54)};width:auto;border-radius:50%}
.ctit-t{position:relative;white-space:nowrap;font-family:'${perfil.fonteDestaque?.familia ?? 'Playfair Display'}',Georgia,serif;font-weight:800;font-size:${px(v ? 50 : 44)};letter-spacing:.01em;color:#FFFFFF}
.ctit-l{display:inline-block;transform-origin:50% 80%;color:#FFFFFF;text-shadow:0 2px 10px rgba(0,0,0,.55)}
.ctit-cur{display:inline-block;width:4px;height:.9em;margin-left:4px;vertical-align:-.08em;background:${C.acento};border-radius:2px}
.marca{position:absolute;z-index:45;top:${px(H * (perfil.identidade?.margem ?? 0.035))};right:${px(W * (perfil.identidade?.margem ?? 0.035))};width:${px(W * (perfil.identidade?.largura ?? 0.07) * (v ? 1.6 : 1))};height:auto;border-radius:50%;opacity:${perfil.identidade?.opacidade ?? 0.6}}
.pt{position:absolute;z-index:46;top:${px(H * (v ? 0.07 : 0.04))};left:${px(W * (v ? 0.05 : 0.035))};max-width:${px(W * (v ? 0.46 : 0.3))};display:flex;flex-direction:column;align-items:flex-start;text-align:left;pointer-events:none}
.pt-n{font-weight:800;font-size:${px(v ? 30 : 26)};letter-spacing:.24em;text-transform:uppercase;color:${C.acento};${sombra}}
.pt-b{width:${px(56)};height:${px(4)};margin:${px(10)} 0 ${px(8)};background:${C.acento};border-radius:99px;transform-origin:0% 50%}
.pt-h{font-family:'${perfil.fonteDestaque?.familia ?? 'Playfair Display'}',Georgia,serif;font-weight:800;font-size:${px(38)};line-height:1.15;letter-spacing:.01em;color:#FFFFFF;opacity:${perfil.titulo?.opacidade ?? 0.55};text-shadow:0 2px 10px rgba(0,0,0,.55)}
.cn{z-index:43;pointer-events:none}
.cn-cx{position:absolute;left:50%;transform:translateX(-50%);top:${px(H * (v ? 0.575 : 0.2))};display:flex;flex-direction:column;align-items:center;text-align:center;white-space:nowrap;padding:${px(12)} ${px(30)};border-radius:${px(18)};background:rgba(0,0,0,.38);opacity:.92}
.cn-r{font-weight:600;font-size:${px(v ? 28 : 24)};text-transform:uppercase;letter-spacing:.18em;color:${C.acento};${sombra}}
.cn-a{font-weight:800;font-size:${px(v ? 44 : 38)};letter-spacing:.01em;color:#FFFFFF;margin-top:${px(4)};${sombra}}
.cn-veu{position:absolute;inset:0;background:linear-gradient(180deg, rgba(0,0,0,.25) 0%, rgba(0,0,0,.55) 40%, rgba(0,0,0,.6) 100%)}
.cn-capa{position:absolute;left:50%;top:${px(H * 0.25)};width:${px(W * 0.74)};margin-left:${px(-W * 0.37)};aspect-ratio:16/9;object-fit:cover;border-radius:${px(18)};border:${px(5)} solid ${C.acento};box-shadow:0 ${px(14)} ${px(40)} rgba(0,0,0,.6)}
.cn-com-capa .cn-cx{top:${px(H * 0.25 + W * 0.74 * 9 / 16 + 40)};background:rgba(0,0,0,.5)}
.cn-seta{position:absolute;${v ? `left:${px(W * 0.42 - 55)};top:${px(H * 0.772)};width:110px;height:150px` : `left:${px(W * 0.1)};top:${px(H * 0.66)};width:${px(W * 0.2)};height:${px(W * 0.2)}`};color:${C.acento};filter:drop-shadow(0 4px 10px rgba(0,0,0,.6))}
${v ? `.cn-alto .cn-cx{top:${px(H * 0.405)};background:rgba(0,0,0,.5)}
.cn-alto.cn-topo .cn-cx{top:${px(H * 0.165)}}
.cn-linha{position:absolute;z-index:48;left:7%;width:62%;bottom:${px(H * 0.011)};height:9px;border-radius:99px;background:${C.acento};box-shadow:0 0 18px ${C.acento};transform-origin:0% 50%;pointer-events:none;opacity:0}
` : ''}.ch{z-index:42;pointer-events:none}
.ch-veu{position:absolute;left:0;right:0;top:${px(H * (v ? 0.36 : 0.3))};height:${px(H * (v ? 0.34 : 0.42))};background:radial-gradient(ellipse 70% 50% at 50% 50%, ${fundo}C8 0%, ${fundo}80 45%, ${fundo}00 100%)}
.ch-cx{position:absolute;left:0;right:0;top:${px(H * (v ? 0.43 : 0.38))};display:flex;flex-direction:column;align-items:center;text-align:center}
.ch-t{font-weight:500;font-size:${px(v ? 34 : 30)};text-transform:uppercase;letter-spacing:.32em;color:${C.acento};margin-bottom:${px(10)};${sombra}}
.ch-m{overflow:hidden;padding:0 .1em .08em}
.ch-d{font-family:'${perfil.fonteDestaque?.familia ?? 'Playfair Display'}',Georgia,serif;font-weight:800;font-size:${px(v ? 124 : 104)};line-height:1.08;color:#FFFFFF;filter:drop-shadow(0 4px 18px rgba(0,0,0,.6))}
.ch-l{width:${px(v ? 150 : 130)};height:${px(5)};margin-top:${px(18)};background:linear-gradient(90deg, ${C.acento}00, ${C.acento}, ${C.acento}00);border-radius:99px}
#preto{position:absolute;inset:0;z-index:99;background:#000;opacity:0;pointer-events:none}
`;
}

// Parte do TikTok: "PARTE N/T" + nome da história no topo à direita (embaixo do título do canal), o vídeo todo;
// e a chamada "Continua na / Parte N+1", só texto, nos últimos segundos (o fade de saída da parte fecha por cima).
// Short do YouTube: a chamada para o vídeo completo no começo (abertura) e nos últimos segundos (o visual da chamada "Estudo completo no canal" das partes).
export function compilarChamadaShort(s) {
  const K = s.completo, n2 = (x) => Number(Number(x).toFixed(3));
  if (!K) return { html: [], tw: [] };
  const A = K.abertura, caixa = `<div class="cn-r">${esc(K.rotulo)}</div><div class="cn-a">${esc(K.texto)}</div>`;
  // no fim, com a capa: a miniatura do vídeo completo em cima, a chamada embaixo dela e uma seta pulando para o link
  // "Vídeo relacionado", que o YouTube mostra bem embaixo (~95% da altura, centro em ~42% da largura): seta reta para baixo,
  // entre a legenda (acaba em ~76%) e o nome do canal (começa em ~86%)
  const capa = K.capa ? `<div class="cn-veu" id="cn-veu"></div><img class="cn-capa" id="cn-capa" src="${esc(K.capa)}" alt="">` : '';
  const seta = K.capa && !K.linha ? `<svg class="cn-seta" id="cn-seta" viewBox="0 0 110 150"><path d="M55 10 L55 132" fill="none" stroke="currentColor" stroke-width="15" stroke-linecap="round"/><path d="M14 96 L55 138 L96 96" fill="none" stroke="currentColor" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/></svg>` : '';
  const dFim = K.fim - K.inicio, pulos = Math.max(1, Math.floor((dFim - 1) / 0.7));
  return {
    html: [...(A ? [`<div id="cn0" class="clip cn" data-start="${A.inicio}" data-duration="${n2(A.fim - A.inicio)}" data-track-index="9"><div class="cn-cx" id="cn0-cx">${caixa}</div></div>`] : []),
      ...(K.linha ? [`<div id="cn-linha" class="cn-linha"></div>`] : []),
      `<div id="cn" class="clip cn${K.capa ? ' cn-com-capa' : K.alto ? ` cn-alto${K.topo ? ' cn-topo' : ''}` : ''}" data-start="${K.inicio}" data-duration="${n2(dFim)}" data-track-index="8">${capa}<div class="cn-cx" id="cn-cx"><div class="cn-r">${esc(K.rotulo)}</div><div class="cn-a">${esc(K.texto)}</div></div>${seta}</div>`],
    tw: [...(A ? [`tl.fromTo('#cn0-cx', { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, ${n2(A.inicio)});`,
      `tl.to('#cn0-cx', { opacity: 0, y: -8, duration: 0.45, ease: 'power2.in' }, ${n2(A.fim - 0.45)});`] : []),
      ...(K.capa ? [`tl.fromTo('#cn-veu', { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'sine.out' }, ${n2(K.inicio)});`,
        `tl.fromTo('#cn-capa', { opacity: 0, scale: 0.86, y: 20 }, { opacity: 1, scale: 1, y: 0, duration: 0.7, ease: 'back.out(1.6)' }, ${n2(K.inicio + 0.1)});`] : []),
      `tl.fromTo('#cn-cx', { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out' }, ${n2(K.inicio + (K.capa ? 0.35 : 0))});`,
      ...(K.linha ? temposDaLinha(K, s.duracao) : []),
      ...(seta ? [`tl.fromTo('#cn-seta', { opacity: 0, y: -20 }, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out' }, ${n2(K.inicio + 0.7)});`,
        `tl.to('#cn-seta', { y: 14, duration: 0.35, ease: 'sine.inOut', yoyo: true, repeat: ${pulos * 2 - 1} }, ${n2(K.inicio + 1.15)});`] : [])],
  };
}

// Medidas de um print do celular (23/12/2026): o vídeo preenche a altura e perde ~4% de cada lado; botões do YouTube até ~15,5% da
// altura (no meio e à esquerda; à direita, só até ~8,3%), ícones da direita a partir de ~82% da largura e ~55% da altura, nome do canal em ~86%, link até ~97,8%, barra em ~99,8%.
// TikTok (partes): o vídeo aparece inteiro; busca até ~5,8% da altura, ícones a partir de ~87% da largura e ~53% da altura, nome em ~90%.
// Linha rente à borda de baixo, sob o link do vídeo relacionado: cresce da esquerda e pisca com a chamada do começo; depois fica
// fraca, com um pulso leve de tempos em tempos; na chamada final pisca forte até o fim.
function temposDaLinha(K, duracao) {
  const n2 = (x) => Number(Number(x).toFixed(3)), t0 = K.linha.inicio, tw = [];
  const pisca = (t, d, min) => { const vezes = Math.max(1, Math.round(d / 0.8)); tw.push(`tl.fromTo('#cn-linha', { opacity: 1 }, { opacity: ${min}, duration: 0.4, repeat: ${vezes * 2 - 1}, yoyo: true, ease: 'sine.inOut', immediateRender: false }, ${n2(t)});`); return t + vezes * 0.8; };
  tw.push(`tl.fromTo('#cn-linha', { opacity: 1, scaleX: 0 }, { opacity: 1, scaleX: 1, duration: 0.7, ease: 'power3.out', immediateRender: false }, ${n2(t0)});`);
  let t = pisca(t0 + 0.8, Math.min(2.4, Math.max(0.8, K.inicio - t0 - 1.5)), 0.25);
  if (t + 0.6 < K.inicio) {
    tw.push(`tl.to('#cn-linha', { opacity: 0.4, duration: 0.5, ease: 'sine.inOut' }, ${n2(t)});`);
    for (t += K.linha.pulso; t + 1.5 < K.inicio; t += K.linha.pulso) tw.push(`tl.to('#cn-linha', { opacity: 1, duration: 0.45, repeat: 1, yoyo: true, ease: 'sine.inOut' }, ${n2(t)});`);
  }
  pisca(K.inicio, Math.max(0.8, duracao - K.inicio - 0.4), 0.15);
  return tw;
}

export function compilarParte(s, perfil) {
  const P = s.parte, html = [], tw = [], n2 = (x) => Number(Number(x).toFixed(3));
  html.push(`<div class="pt" id="pt"><div class="pt-n" id="pt-n">Parte ${P.n}/${P.total}</div>${P.historia ? `<div class="pt-b" id="pt-b"></div><div class="pt-h" id="pt-h">${esc(P.historia)}</div>` : ''}</div>`);
  const t0 = P.selo.inicio;
  tw.push(`tl.from('#pt-n', { opacity: 0, x: -24, duration: 0.6, ease: 'power3.out' }, ${t0});`);
  if (P.historia) tw.push(`tl.from('#pt-b', { scaleX: 0, duration: 0.6, ease: 'power3.out' }, ${n2(t0 + 0.2)});`,
    `tl.from('#pt-h', { opacity: 0, y: -10, duration: 0.6, ease: 'power2.out' }, ${n2(t0 + 0.35)});`);
  // o selo da Bíblia também vai para o canto superior esquerdo: a parte sai antes dele chegar e volta quando ele sai
  for (const [a, b] of P.cedeAoSelo ?? []) tw.push(`tl.to('#pt', { opacity: 0, x: -16, duration: 0.35, ease: 'power2.in' }, ${a});`,
    `tl.to('#pt', { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out' }, ${b});`);
  const K = P.canal;
  if (K) {
    html.push(`<div id="cn" class="clip cn" data-start="${K.inicio}" data-duration="${n2(K.fim - K.inicio)}" data-track-index="8"><div class="cn-cx" id="cn-cx"><div class="cn-r">${esc(K.rotulo)}</div><div class="cn-a">${esc(K.arroba)}</div></div></div>`);
    tw.push(`tl.fromTo('#cn-cx', { opacity: 0, y: -12 }, { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out' }, ${n2(K.inicio)});`);
    if (K.desce != null) tw.push(`tl.to('#cn', { y: ${Math.round(s.h * 0.15)}, duration: 0.5, ease: 'power2.inOut' }, ${K.desce});`);
  }
  const C = P.chamada;
  if (C) {
    html.push(`<div id="ch" class="clip ch" data-start="${C.inicio}" data-duration="${n2(C.fim - C.inicio)}" data-track-index="7"><div class="ch-veu" id="ch-veu"></div><div class="ch-cx"><div class="ch-t" id="ch-t">${esc(C.texto)}</div><div class="ch-m"><div class="ch-d" id="ch-d">${esc(C.destino)}</div></div><div class="ch-l" id="ch-l"></div></div></div>`);
    tw.push(`tl.fromTo('#ch-veu', { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'sine.out' }, ${C.inicio});`,
      `tl.fromTo('#ch-t', { opacity: 0, letterSpacing: '0.7em' }, { opacity: 1, letterSpacing: '0.32em', duration: 0.9, ease: 'power3.out' }, ${n2(C.inicio + 0.1)});`,
      `tl.from('#ch-d', { yPercent: 105, duration: 0.75, ease: 'expo.out' }, ${n2(C.inicio + 0.35)});`,
      `tl.from('#ch-l', { scaleX: 0, duration: 0.8, ease: 'power3.inOut' }, ${n2(C.inicio + 0.55)});`,
      `tl.to('#ch-l', { opacity: 0.45, duration: 0.6, yoyo: true, repeat: 1, ease: 'sine.inOut' }, ${n2(C.inicio + 1.5)});`);
  }
  return { html, tw };
}

// Título do canal (topo à direita). Digitado: cada letra aparece no seu tempo com um cursor dourado; ao fim, um brilho
// passa pelo texto e ele assenta na opacidade média. Fixo: já começa assentado. O logo (se houver) fica à esquerda do título.
export function compilarTitulo(s, perfil) {
  const C = perfil.cores ?? {}, T = s.titulo, html = [], tw = [], n2 = (x) => Number(Number(x).toFixed(3));
  const logo = s.identidade?.src ? `<img class="ctit-logo" src="${esc(s.identidade.src)}" alt="">` : '';
  const letras = [...T.texto].map((c, i) => `<span class="ctit-l" id="ctit-l${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('');
  html.push(`<div class="ctit" id="ctit"${T.animar ? ' style="opacity:1"' : ''}>${logo}<div class="ctit-t" id="ctit-t">${letras}${T.animar ? '<span class="ctit-cur" id="ctit-cur"></span>' : ''}</div></div>`);
  if (!T.animar) { tw.push(`tl.set('#ctit', { opacity: ${T.opacidade} }, 0);`); return { html, tw }; }
  const t0 = T.letras[0].t;
  tw.push(`tl.set('#ctit-t .ctit-l', { display: 'none' }, 0);`, `tl.set('#ctit-cur', { opacity: 0 }, 0);`,
    `tl.set('#ctit-cur', { opacity: 1 }, ${n2(t0 - 0.35)});`);
  T.letras.forEach((l, i) => tw.push(`tl.set('#ctit-l${i}', { display: 'inline-block' }, ${l.t});`,
    `tl.fromTo('#ctit-l${i}', { y: -6, scale: 1.25 }, { y: 0, scale: 1, duration: 0.18, ease: 'back.out(3)' }, ${l.t});`));
  const f = T.fimDigitar;
  tw.push(`tl.to('#ctit-cur', { opacity: 0, duration: 0.12, repeat: 3, yoyo: true, ease: 'steps(1)' }, ${n2(f)});`,
    `tl.set('#ctit-cur', { opacity: 0 }, ${n2(f + 0.5)});`,
    `tl.to('#ctit-t .ctit-l', { color: '${C.brilho ?? '#FFE6A3'}', textShadow: '0 0 16px ${C.brilhoSombra ?? 'rgba(232,196,104,0.95)'}', duration: 0.22, stagger: 0.045, yoyo: true, repeat: 1, ease: 'sine.inOut' }, ${n2(f + 0.1)});`,   // onda dourada passando pelas letras
    `tl.to('#ctit', { opacity: ${T.opacidade}, duration: 0.8, ease: 'power2.inOut' }, ${n2(T.assenta - 0.6)});`);
  return { html, tw };
}

// Áudio: efeitos sonoros (cada um numa faixa própria, para não colidirem) e a trilha com a curva de volume que abaixa na fala.
export function audiosDaSaida(s, perfil) {
  const html = [], vols = perfil.sons?.volumes ?? {};
  (s.sons ?? []).filter(x => x.src).forEach((x, k) => {
    const d = n(Math.min(x.duracao ?? 2, s.duracao - x.t));
    if (d > 0.05) html.push(`<audio id="som${k}" src="${esc(x.src)}" data-start="${x.t}" data-duration="${d}" data-volume="${vols[x.cat] ?? 0.4}" data-track-index="${20 + (k % 4)}"></audio>`);
  });
  for (const [k, c] of (s.trilha?.clips ?? []).entries()) {
    const lane = { version: 1, lanes: [{ target: 'volume', points: c.pontos }] };
    const fadeIn = k === 0 ? ` data-fade-in="${s.trilha.fadeIn}"` : '', fadeOut = k === s.trilha.clips.length - 1 ? ` data-fade-out="${s.trilha.fadeOut}"` : '';
    html.push(`<audio id="trilha${k}" src="${esc(c.src)}" data-start="${c.inicio}" data-duration="${c.duracao}" data-media-start="${c.inicioNoArquivo}" data-volume="${s.trilha.volume}"${fadeIn}${fadeOut} data-automation='${JSON.stringify(lane)}' data-track-index="${30 + (k % 2)}"></audio>`);
  }
  return html;
}

// Divide a trilha em clips quando o arquivo é mais curto que a saída (repete a música), com a curva de volume de cada pedaço.
export function clipsDaTrilha(trilha, duracaoSaida, duracaoArquivo, src) {
  const clips = []; let t = 0, offset = trilha.inicioNoArquivo % Math.max(1, duracaoArquivo);
  while (t < duracaoSaida - 0.05 && clips.length < 20) {
    const d = Math.min(duracaoSaida - t, duracaoArquivo - offset);
    const pts = trilha.pontos.filter(p => p.t >= t && p.t <= t + d).map(p => ({ t: n(p.t - t), v: p.v }));
    const antes = trilha.pontos.filter(p => p.t < t).at(-1);
    if (antes && (!pts.length || pts[0].t > 0)) pts.unshift({ t: 0, v: antes.v });
    clips.push({ src, inicio: n(t), duracao: n(d), inicioNoArquivo: n(offset), pontos: pts.length ? pts : [{ t: 0, v: 1 }] });
    t += d; offset = 0;
  }
  return clips;
}
