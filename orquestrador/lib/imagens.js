import { acharArquivo } from './insercoes.js';
import { norm } from './texto.js';

// Geração de imagens por IA (fal.ai: Z-Image, FLUX) para as inserções do insercao.json.
// Só gera o que falta: imagem que já existe na pasta nunca é refeita (para refazer, apague o arquivo).
// A chave vem de FAL_KEY (variável de ambiente ou arquivo .env da fase1, que não vai para o GitHub).

// Modelos: preço em US$ por megapixel (o fal arredonda cada imagem PARA CIMA, para o megapixel inteiro).
export const MODELOS = {
  zimage: { id: 'fal-ai/z-image/turbo', precoMP: 0.005, passos: 8, nome: 'Z-Image Turbo (rápido e barato)' },
  schnell: { id: 'fal-ai/flux/schnell', precoMP: 0.003, passos: 4, nome: 'FLUX schnell (rápido, rascunho)' },
  dev: { id: 'fal-ai/flux/dev', precoMP: 0.025, passos: 28, nome: 'FLUX dev (qualidade)' },
  pro: { id: 'fal-ai/flux-pro/v1.1', precoMP: 0.04, passos: null, nome: 'FLUX pro 1.1 (melhor)' },
};

export function modeloDe(cfg = {}, escolha) {
  const k = escolha ?? cfg.modelo ?? 'zimage';
  const m = MODELOS[k] ?? Object.values(MODELOS).find(x => x.id === k);
  if (!m) throw new Error(`Modelo de imagem desconhecido: "${k}". Use ${Object.keys(MODELOS).join(', ')}.`);
  return { chave: Object.keys(MODELOS).find(c => MODELOS[c] === m), ...m };
}

// Tamanho pelo "formato_imagem" do insercao.json. Quadrado = zona segura para recortar 16:9 e 9:16.
// Lados múltiplos de 16; ~2 MP para a imagem aguentar o zoom no 1920×1080.
export function tamanhoDoFormato(formato, cfg = {}) {
  const lado = cfg.lado ?? 1408, f = String(formato ?? '');
  const m16 = (x) => Math.round(x / 16) * 16;
  if (/^\s*16\s*:\s*9/.test(f)) return { width: m16(lado * 1.333), height: m16(lado * 0.75) };
  if (/^\s*9\s*:\s*16/.test(f)) return { width: m16(lado * 0.75), height: m16(lado * 1.333) };
  return { width: lado, height: lado };
}

export const megapixels = ({ width, height }) => Math.ceil((width * height) / 1e6);

// Prompt = estilo do canal + descrição da inserção + personagens citados (ajuda a manter o mesmo rosto/roupa) + "sem texto".
// "prompt_en" (vem pronto do script) vai como está, só com o "Negative" no fim: os modelos do fal usados aqui não têm
// campo de prompt negativo, então ele entra como "Avoid: ..." no texto.
export function montarPrompt(item, insercao = {}, cfg = {}) {
  const evitar = item.negative ? ` Avoid: ${String(item.negative).replace(/[\s.]+$/, '')}.` : '';
  if (item.prompt_en) return String(item.prompt_en).trim().replace(/[\s.]*$/, '.') + evitar;
  const estilo = insercao.estilo ?? cfg.estilo ?? '';
  const desc = String(item.prompt_en ?? item.descricao ?? item.texto ?? '').trim();
  if (!desc) return null;
  const pers = { ...(cfg.personagens ?? {}), ...(insercao.personagens ?? {}) };
  const onde = norm(`${desc} ${item.texto ?? ''}`);
  const citados = Object.entries(pers).filter(([nome]) => onde.includes(norm(nome))).map(([nome, d]) => `${nome}: ${d}`);
  const comp = /1\s*:\s*1/.test(insercao.formato_imagem ?? '1:1') ? (cfg.composicao ?? 'main subject centered, important elements away from the edges') : '';
  return [desc, citados.length ? citados.join('. ') : '', estilo, comp, cfg.semTexto ?? 'no text, no letters, no captions, no watermark']
    .filter(Boolean).map(s => s.replace(/[\s.]+$/, '')).join('. ') + '.' + evitar;
}

// Quais inserções ainda não têm imagem. candidatos: [{ nome }] dos arquivos já na pasta.
export function planoDeImagens(insercao, candidatos, cfg = {}, escolha) {
  const modelo = modeloDe(cfg, escolha), tamanho = tamanhoDoFormato(insercao?.formato_imagem, cfg);
  const lista = insercao?.insercoes ?? [];
  if (!lista.length) throw new Error('insercao.json sem a lista "insercoes".');
  const faltam = [], existem = [], semDescricao = [];
  for (const x of lista) {
    if (!x.nome_arquivo) continue;
    if (acharArquivo(x.nome_arquivo, candidatos)) { existem.push(x.nome_arquivo); continue; }
    const prompt = montarPrompt(x, insercao, cfg);
    if (!prompt) { semDescricao.push(x.nome_arquivo); continue; }
    faltam.push({ arquivo: x.nome_arquivo.replace(/\.(png|webp|jpeg)$/i, '.jpg'), prompt, ingles: !!x.prompt_en });
  }
  return { modelo, tamanho, faltam, existem, semDescricao };
}

export const custoEstimado = (plano, opcoes = 1) => Number((plano.faltam.length * opcoes * megapixels(plano.tamanho) * plano.modelo.precoMP
  + (plano.faltam.some(f => !f.ingles) ? PRECO_TRADUCAO : 0)).toFixed(4));

// Uma chamada síncrona ao fal (https://fal.run/<modelo>). Devolve { urls, seed, nsfw }.
export async function gerarNoFal({ modelo, prompt, tamanho, n = 1, seed, chave, fetch: f = globalThis.fetch }) {
  const corpo = { prompt, image_size: tamanho, num_images: n, output_format: 'jpeg', ...(seed != null ? { seed } : {}) };
  if (modelo.passos) corpo.num_inference_steps = modelo.passos;
  let r;
  try {
    r = await f(`https://fal.run/${modelo.id}`, { method: 'POST', headers: { Authorization: `Key ${chave}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  } catch (e) { throw new Error(`Sem conexão com o fal.ai (${e.message}).`); }
  const txt = await r.text();
  if (!r.ok) {
    let msg = txt; try { const j = JSON.parse(txt); msg = j.detail?.[0]?.msg ?? j.detail ?? j.message ?? txt; } catch {}
    if (r.status === 401 || r.status === 403) throw new Error(`fal.ai recusou a chave (HTTP ${r.status}): confira o FAL_KEY no arquivo .env. ${typeof msg === 'string' ? msg : ''}`.trim());
    throw new Error(`fal.ai HTTP ${r.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`.slice(0, 400));
  }
  const j = JSON.parse(txt);
  const urls = (j.images ?? []).map(i => i.url).filter(Boolean);
  if (!urls.length) throw new Error('fal.ai não devolveu imagem.');
  return { urls, seed: j.seed, nsfw: j.has_nsfw_concepts ?? [] };
}

// Lê FAL_KEY do ambiente ou de um .env (linhas CHAVE=valor). Nunca imprime o valor.
export function lerChave(textoEnv, env = process.env) {
  if (env.FAL_KEY?.trim()) return env.FAL_KEY.trim();
  for (const l of String(textoEnv ?? '').split(/\r?\n/)) {
    const m = /^\s*FAL_KEY\s*=\s*(.*?)\s*$/.exec(l);
    if (m && m[1]) return m[1].replace(/^["']|["']$/g, '');
  }
  return null;
}

// Os geradores entendem melhor inglês: traduz os prompts num pedido só ao fal-ai/any-llm (mesma chave; ~US$ 0,001 por pedido).
// Uma inserção com "prompt_en" no insercao.json já vai em inglês e não é traduzida.
export const PRECO_TRADUCAO = 0.001;
export async function traduzirPrompts(prompts, { chave, modelo = 'google/gemini-2.5-flash-lite', fetch: f = globalThis.fetch }) {
  if (!prompts.length) return [];
  const system_prompt = 'You translate image-generation prompts from Portuguese to English. Keep every visual detail, names and any part already in English. '
    + 'Answer ONLY with a JSON array of strings, same order and same length as the input array. No comments.';
  let r;
  try {
    r = await f('https://fal.run/fal-ai/any-llm', { method: 'POST', headers: { Authorization: `Key ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo, system_prompt, prompt: JSON.stringify(prompts), temperature: 0 }) });
  } catch (e) { throw new Error(`Sem conexão com o fal.ai para traduzir os prompts (${e.message}).`); }
  const txt = await r.text();
  if (!r.ok) throw new Error(`Tradução dos prompts falhou (fal.ai HTTP ${r.status}): ${txt.slice(0, 300)}`);
  let saida;
  try { saida = JSON.parse(txt).output; } catch { saida = null; }
  const m = /\[[\s\S]*\]/.exec(saida ?? '');
  let lista = null;
  try { lista = m && JSON.parse(m[0]); } catch {}
  if (!Array.isArray(lista) || lista.length !== prompts.length || lista.some(x => typeof x !== 'string' || !x.trim()))
    throw new Error('A tradução dos prompts veio num formato inesperado; nada foi gerado. Tente de novo.');
  return lista.map(x => x.trim());
}
