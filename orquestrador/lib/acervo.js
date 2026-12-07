import fs from 'node:fs';
import path from 'node:path';

// Acervo: o que um vídeo concluído leva para o repositório PRIVADO de backup (um release por vídeo).
//  - vídeo final: <video>/renders/*.mp4 (o juntado); sem ele, o completo de cada cena;
//  - shorts e partes do TikTok: cenaN/renders/short-*.mp4 e parte-*.mp4 (e renders/short-*.mp4 de projeto avulso);
//  - avatares: cenaN/avatar.mp4 -> avatar-cenaN.mp4 (para reeditar no futuro);
//  - receita: tudo o que não é mídia gerada (folhas, insercao, transcrições, imagens, roteiro) num .zip.
// Não vai: saida/ (recriada com "gerar"), renders de rascunho, pastas temporárias.

const VIDEO = /\.(mp4|mov|webm|mkv)$/i, AUDIO = /\.(wav|mp3|m4a|ogg)$/i;
const IGNORAR_DIR = /^(saida|renders|node_modules|\.envio-.*|\.baixando-.*|\.hyperframes|_opcoes)$/i;

const arquivos = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

export function listarParaAcervo(base) {
  const nome = path.basename(base), envios = [], receita = [];
  const cenas = arquivos(base).filter(d => d.isDirectory() && /^cena\d+$/i.test(d.name)).map(d => d.name)
    .sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4)));
  const add = (origem, nomeNoAcervo) => { if (!envios.some(e => e.nome === nomeNoAcervo)) envios.push({ origem, nome: nomeNoAcervo }); };
  const mp4s = (dir) => arquivos(dir).filter(f => f.isFile() && VIDEO.test(f.name) && !/-(rascunho|anterior)\.[^.]+$/i.test(f.name)).map(f => f.name).sort();

  const finais = mp4s(path.join(base, 'renders'));
  for (const f of finais) add(path.join(base, 'renders', f), f);
  for (const c of cenas) {
    const r = path.join(base, c, 'renders');
    for (const f of mp4s(r)) {
      if (/^(short|parte)-/i.test(f)) add(path.join(r, f), envios.some(e => e.nome === f) ? `${c}-${f}` : f);
      else if (!finais.length) add(path.join(r, f), `${c}-${f}`);          // sem o vídeo juntado, guarda o de cada cena
    }
    if (fs.existsSync(path.join(base, c, 'avatar.mp4'))) add(path.join(base, c, 'avatar.mp4'), `avatar-${c}.mp4`);
  }
  if (!cenas.length && fs.existsSync(path.join(base, 'avatar.mp4'))) add(path.join(base, 'avatar.mp4'), 'avatar.mp4');
  // mídias do TikTok feitas à mão (pasta tiktok): os vídeos vão como arquivo; as imagens e os .txt vão na receita
  for (const f of mp4s(path.join(base, 'tiktok'))) add(path.join(base, 'tiktok', f), `tiktok-${f}`);

  // receita: tudo menos vídeo/áudio e as pastas geradas
  const andar = (dir, rel) => {
    for (const d of arquivos(dir)) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) { if (!IGNORAR_DIR.test(d.name)) andar(path.join(dir, d.name), r); }
      else if (!VIDEO.test(d.name) && !AUDIO.test(d.name)) receita.push({ origem: path.join(dir, d.name), rel: r });
    }
  };
  andar(base, '');
  return { nome, cenas, envios, receita };
}

// Nome de release/tag aceito pelo GitHub.
export const tagDoVideo = (nome) => String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
