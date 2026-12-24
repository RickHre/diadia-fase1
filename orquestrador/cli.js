#!/usr/bin/env node
// Orquestrador da Fase 1 (DiaDia V1): Folha Mestre -> plano -> composições HyperFrames -> preview -> render.
// Vive ao lado do Blueprint e só LÊ o JSON que ele exporta. Não altera nada em blueprint/.
//
//   node orquestrador/cli.js gerar   <pasta-do-projeto>
//   node orquestrador/cli.js preview <pasta-do-projeto> <saida>
//   node orquestrador/cli.js aprovar <pasta-do-projeto> <saida>
//   node orquestrador/cli.js render  <pasta-do-projeto> <saida> [--rascunho]
//   node orquestrador/cli.js render-remoto <pasta-do-projeto> <saida> [--rascunho]   (GitHub Actions; precisa do gh com login)
//   node orquestrador/cli.js juntar <pasta-do-video> [saida] [--rascunho]           (cena1 + cena2 + ... num MP4 só)
//   node orquestrador/cli.js broll <pasta-da-cena>                                    (insercao.json -> eventos broll na folha)
//   node orquestrador/cli.js verificar [<pasta-base>|<roteiro>]                    (confere o roteiro só pelo texto; na base, todos os projetos)
//   node orquestrador/cli.js preparar [<pasta-base>] [nome] [--sem-verificar]      (base/script.txt + cenaN.mp4 -> projetos/<nome>; base/<nome>/ = um projeto por subpasta; sem nome, todos)
//   node orquestrador/cli.js transcrever <video|cena> [--refazer|--corrigir] [--alinhar-pc|--whisper]  (padrão: alinhamento do roteiro no GitHub; reserva: PC, depois Whisper)
//   node orquestrador/cli.js rascunho <video|cena> [--refazer]                     (eventos e shorts da folha pela fala + sugestões do roteiro)
//   node orquestrador/cli.js produzir [nome] [--sem-imagens] [--sem-revisao] [--imagens-ok]   (tudo: preparar ... revisão; retoma de onde parou; sem nome, todos os projetos da base)
//   node orquestrador/cli.js revisao <video> [--shorts]                            (rascunhos no GitHub, sem aprovação, juntados)
//   node orquestrador/cli.js aprovar-tudo <video> [--shorts]                       (VOCÊ aprova tudo depois de revisar)
//   node orquestrador/cli.js finalizar <video> [--shorts]                          (render final das aprovadas + juntar + apaga rascunhos)
//   node orquestrador/cli.js arquivar <pasta-do-video> [--apagar]                     (backup no repositório privado; --apagar tira do PC depois de conferir)
//   node orquestrador/cli.js imagens <pasta-da-cena> [--sim] [--opcoes N] [--modelo zimage|schnell|dev|pro]   (gera por IA as imagens que faltam)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validarFolha, tipoDoArquivo } from './lib/folha.js';
import { palavrasDaTranscricao } from './lib/transcricao.js';
import { montarPlano } from './lib/plano.js';
import { compilarSaida, nomeAsset } from './lib/compilar.js';
import { clipsDaTrilha } from './lib/layout.js';
import { importarInsercoes, acharArquivo } from './lib/insercoes.js';
import { fmt } from './lib/texto.js';
import { listarParaAcervo, listarTiktok, tagDoVideo } from './lib/acervo.js';
import { lerRoteiro } from './lib/roteiro.js';
import { verificarRoteiro, textoDaVerificacao } from './lib/verificador.js';
import { falaDoRoteiro, repeticoes } from './lib/repeticao.js';
import { rostosDasImagens } from './lib/rostos.js';
import { conferirSaida, aplicarCorrecoes } from './lib/conferencia.js';
import { manterAcordado, COMANDOS_LONGOS } from './lib/acordado.js';
import { alinharCena, alinharNoGithub, conferirAlinhamento, modoDeTranscricao, pythonDoAlinhador } from './lib/alinhamento.js';
import { subirNoFal, transcreverNoFal, apagarDoFal, nomesDoScript, lerChaveGroq, transcreverComIntegridade, GROQ_MODELO } from './lib/whisper.js';
import { corrigirComScript } from './lib/corretor.js';
import { PALETAS, aplicarPaleta, tomDaCor, escolherPaleta } from './lib/paletas.js';
import { CENARIOS, conferirCenario } from './lib/cenarios.js';
import { situacaoDasImagens, paginaDasImagens, guardarOk } from './lib/verimagens.js';
import { lerSugestoes, rascunhoDaCena, capituloPrincipal } from './lib/rascunho.js';
import { cortesDasCenas, trechoDasPalavras } from './lib/divisao.js';
import { planoDeImagens, custoEstimado, gerarNoFal, lerChave, megapixels, traduzirPrompts } from './lib/imagens.js';
import * as yt from './lib/youtube.js';
import * as tt from './lib/tiktok.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MODELO_TIKTOK = path.join(AQUI, '..', 'canal', 'tiktok-modelo-de-legenda.txt');   // modelo do .txt da pasta tiktok de cada vídeo
const CANAL = process.env.FASE1_CANAL ? path.resolve(process.env.FASE1_CANAL) : path.join(AQUI, '..', 'canal');       // sons, trilhas e identidade do canal (iguais para todos os vídeos)
const AUDIO = /\.(mp3|wav|ogg|m4a)$/i;
const listar = (dir, re) => { try { return fs.readdirSync(dir).filter(f => re.test(f)).sort(); } catch { return []; } };
const lerJson = (p, o) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { throw new Error(`Não consegui ler ${o} (${p}): ${e.message}`); } };
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function duracaoPorFfprobe(arq) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', arq], { encoding: 'utf8' });
  const d = parseFloat(r.stdout); return Number.isFinite(d) ? d : null;
}

function ligarOuCopiar(origem, destino) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  if (fs.existsSync(destino)) { const a = fs.statSync(origem), b = fs.statSync(destino); if (a.size === b.size && b.mtimeMs >= a.mtimeMs) return; fs.rmSync(destino); }
  try { fs.linkSync(origem, destino); } catch { fs.copyFileSync(origem, destino); }   // link físico evita duplicar vídeos grandes
}

// Folha Mestre legível: cada evento/asset numa linha só (como as folhas escritas à mão).
function escreverFolha(arq, folha) {
  const linha = (v) => Array.isArray(v) ? `[${v.map(linha).join(', ')}]`
    : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${linha(x)}`).join(', ')}}` : JSON.stringify(v);
  const bloco = (k, v) => {
    if (Array.isArray(v) && v.length && v.every(x => x && typeof x === 'object')) return `  "${k}": [\n${v.map(x => '    ' + linha(x)).join(',\n')}\n  ]`;
    if (k === 'assets' && v && Object.keys(v).length) return `  "${k}": {\n${Object.entries(v).map(([a, b]) => `    ${JSON.stringify(a)}: ${linha(b)}`).join(',\n')}\n  }`;
    return `  "${k}": ${linha(v)}`;
  };
  fs.writeFileSync(arq, `{\n${Object.entries(folha).map(([k, v]) => bloco(k, v)).join(',\n')}\n}\n`, 'utf8');
}

// insercao.json (tempos das imagens) -> eventos broll ancorados na fala, gravados na folha-mestre.json da cena.
// Onde as imagens de uma cena podem estar (a mesma busca do b-roll e da geração por IA).
const IMG = /\.(jpe?g|png|webp|gif|mp4|mov|webm)$/i;
function candidatosDeImagem(base) {
  const nomeCena = path.basename(base);
  const pastas = [path.join(base, '..', 'imagens', nomeCena), path.join(base, '..', 'imagens'), path.join(base, '..', 'videos', nomeCena), path.join(base, '..', 'videos'), path.join(base, 'imagens'), base];
  return pastas.flatMap(d => listar(d, IMG).map(nome => ({ nome, rel: path.relative(base, path.join(d, nome)).split(path.sep).join('/') })));
}

// Gera por IA (fal.ai) as imagens do insercao.json que ainda não existem. Sem --sim só mostra o que faria e quanto custa.
// Vídeo em cenas: grava em <video>/imagens/cenaN; projeto avulso: em <projeto>/imagens. --opcoes N: N versões em _opcoes/ para escolher.
export async function gerarImagens(cena, { sim = false, opcoes = 1, modelo, log = console.log, fetch } = {}) {
  const base = path.resolve(cena), nomeCena = path.basename(base);
  const ins = lerJson(path.join(base, 'insercao.json'), 'o insercao.json');
  const perfil = lerJson(path.join(AQUI, 'perfis', `${(fs.existsSync(path.join(base, 'folha-mestre.json')) && lerJson(path.join(base, 'folha-mestre.json'), 'a Folha Mestre').perfil) || 'diadia-v2'}.json`), 'o perfil');
  // imagens.json (na pasta do vídeo ou do projeto) ajusta o estilo e descreve os personagens deste vídeo
  const extra = [path.join(base, '..', 'imagens.json'), path.join(base, 'imagens.json')].filter(f => /^cena\d+$/i.test(nomeCena) || !f.includes('..'))
    .filter(f => fs.existsSync(f)).map(f => lerJson(f, 'o imagens.json'));
  const cfg = extra.reduce((c, e) => ({ ...c, ...e, personagens: { ...c.personagens, ...e.personagens } }), { ...(perfil.imagens ?? {}) });
  const plano = planoDeImagens(ins, candidatosDeImagem(base), cfg, modelo);
  const destino = /^cena\d+$/i.test(nomeCena) ? path.join(base, '..', 'imagens', nomeCena) : path.join(base, 'imagens');
  opcoes = Math.max(1, Math.min(4, Number(opcoes) || 1));
  const { width, height } = plano.tamanho, custo = custoEstimado(plano, opcoes);
  log(`Imagens de ${nomeCena}: ${plano.existem.length} já existem, ${plano.faltam.length} faltam.`);
  for (const a of plano.semDescricao) log(`  ! ${a}: sem "descricao" no insercao.json; pulei.`);
  if (!plano.faltam.length) return { gerados: [] };
  log(`Modelo: ${plano.modelo.nome} · ${width}×${height} (${megapixels(plano.tamanho)} MP) · ${opcoes > 1 ? `${opcoes} opções cada · ` : ''}custo estimado US$ ${custo.toFixed(3)}`);
  for (const f of plano.faltam) log(`  - ${f.arquivo}`);
  if (!sim) { log('\nNada foi gerado. Para gerar, rode de novo com --sim.'); return { gerados: [], plano }; }
  const chave = lerChave(fs.existsSync(path.join(AQUI, '..', '.env')) ? fs.readFileSync(path.join(AQUI, '..', '.env'), 'utf8') : '');
  if (!chave) throw new Error('Falta a chave do fal.ai: crie o arquivo fase1\\.env com a linha FAL_KEY=sua-chave (veja instalar\\.env.exemplo).');
  const pasta = opcoes > 1 ? path.join(destino, '_opcoes') : destino;
  fs.mkdirSync(pasta, { recursive: true });
  const arqLog = path.join(destino, '_ia.json'), registro = fs.existsSync(arqLog) ? lerJson(arqLog, 'o _ia.json') : {};
  // Prompts sempre em inglês: traduz os que vieram em português (um pedido só) e mostra o resultado.
  const aTraduzir = plano.faltam.filter(f => !f.ingles);
  if (aTraduzir.length) {
    log(`Traduzindo ${aTraduzir.length} prompt(s) para inglês...`);
    const en = await traduzirPrompts(aTraduzir.map(f => f.prompt), { chave, modelo: cfg.tradutor, fetch });
    aTraduzir.forEach((f, i) => { f.original = f.prompt; f.prompt = en[i]; });
  }
  const gerados = [];
  for (const [k, f] of plano.faltam.entries()) {
    log(`  → ${f.arquivo}: ${f.prompt}`);
    const r = await gerarNoFal({ modelo: plano.modelo, prompt: f.prompt, tamanho: plano.tamanho, n: opcoes, chave, fetch });
    const stem = f.arquivo.replace(/\.[^.]+$/, '');
    const nomes = r.urls.map((u, i) => opcoes > 1 ? `${stem}-opcao${i + 1}.jpg` : f.arquivo);
    for (const [i, u] of r.urls.entries()) {
      const img = await (fetch ?? globalThis.fetch)(u);
      if (!img.ok) throw new Error(`Não consegui baixar a imagem gerada (HTTP ${img.status}).`);
      fs.writeFileSync(path.join(pasta, nomes[i]), Buffer.from(await img.arrayBuffer()));
      if (r.nsfw[i]) log(`  ! ${nomes[i]}: o filtro de segurança do fal bloqueou (imagem preta). Mude a descrição e gere de novo.`);
    }
    registro[f.arquivo] = { modelo: plano.modelo.id, prompt: f.prompt, ...(f.original ? { original: f.original } : {}), seed: r.seed, tamanho: `${width}x${height}`, opcoes, data: new Date().toISOString() };
    fs.writeFileSync(arqLog, JSON.stringify(registro, null, 2), 'utf8');
    gerados.push(...nomes);
    log(`  ✓ (${k + 1}/${plano.faltam.length}) ${nomes.join(', ')}`);
  }
  log(`\n${gerados.length} imagem(ns) em ${pasta}`);
  log(opcoes > 1 ? 'Escolha a melhor de cada e copie para a pasta de cima com o nome original (sem "-opcaoN").' : 'Confira as imagens; para refazer uma, apague o arquivo e rode de novo.');
  return { gerados, plano };
}

export function importarBroll(cena, { log = console.log } = {}) {
  const base = path.resolve(cena), arqFolha = path.join(base, 'folha-mestre.json');
  const folha = lerJson(arqFolha, 'a Folha Mestre'), ins = lerJson(path.join(base, 'insercao.json'), 'o insercao.json');
  const words = palavrasDaTranscricao(lerJson(path.join(base, folha.fonte.transcricao), 'a transcrição'));
  const candidatos = candidatosDeImagem(base);
  const r = importarInsercoes(folha, ins, words, candidatos);
  escreverFolha(arqFolha, r.folha);
  log(`B-roll: ${r.importados.length} imagem(ns) de insercao.json na folha de ${path.basename(base)}:`);
  for (const b of r.importados) log(`  ${b.id.padEnd(5)} ${fmt(b.inicio)} → ${fmt(b.fim)}  ${b.asset}`);
  for (const a of r.avisos) log('  ! ' + a);
  return r;
}

export function gerar(projeto, { log = console.log, corrigidas = null } = {}) {
  const t0 = Date.now(), base = path.resolve(projeto);
  if (!fs.existsSync(path.join(base, 'folha-mestre.json')) && fs.existsSync(base) && fs.readdirSync(base).some(d => /^cena\d+$/i.test(d)))
    throw new Error(`${path.basename(base)} é um vídeo em cenas: indique a cena (ex.: ${path.basename(base)}\\cena1).`);
  // insercao.json mais novo que a folha: importa os b-rolls antes de gerar
  const ins = path.join(base, 'insercao.json'), arqF = path.join(base, 'folha-mestre.json');
  if (fs.existsSync(ins) && fs.existsSync(arqF) && fs.statSync(ins).mtimeMs > fs.statSync(arqF).mtimeMs) { importarBroll(base, { log }); log(''); }
  const folha = lerJson(path.join(base, 'folha-mestre.json'), 'a Folha Mestre');
  const existe = (rel) => fs.existsSync(path.join(base, rel));
  const linhas = [`Relatório — ${folha.projeto ?? path.basename(base)} — ${new Date().toLocaleString('pt-BR')}`, ''];
  const fim = (status, erros, avisos) => {
    if (erros.length) linhas.push(`ERROS (${erros.length}) — nada foi gerado:`, ...erros.map(e => '  ✗ ' + e), '');
    if (avisos.length) linhas.push(`AVISOS (${avisos.length}):`, ...avisos.map(a => '  ! ' + a), '');
    linhas.push(`Status: ${status} · ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    fs.writeFileSync(path.join(base, 'relatorio.txt'), linhas.join('\n'), 'utf8');
    log(linhas.join('\n'));
  };

  // 1-2. Validar
  const v = validarFolha(folha, { existe });
  if (v.erros.length) { fim('ERRO NA VALIDAÇÃO', v.erros, v.avisos); return { ok: false }; }

  // 3-5. Resolver âncoras, aplicar perfil, montar plano
  let perfil = lerJson(path.join(AQUI, 'perfis', `${folha.perfil ?? 'diadia-v1'}.json`), `o perfil "${folha.perfil}"`);
  try { perfil = aplicarPaleta(perfil, folha.paleta); } catch (e) { fim('ERRO NA VALIDAÇÃO', [e.message], v.avisos); return { ok: false }; }
  const words = palavrasDaTranscricao(lerJson(path.join(base, folha.fonte.transcricao), 'a transcrição'));
  const duracaoVideo = duracaoPorFfprobe(path.join(base, folha.fonte.video));
  const avisos = [...v.avisos];
  if (duracaoVideo == null) avisos.push('ffprobe não encontrado: duração do vídeo estimada pela última palavra.');
  // rostos das imagens do b-roll sem foco escrito à mão: o plano escolhe o recorte de cada formato por eles (lib/rostos.js)
  // (as com foco à mão também passam pelo detector: a revisão automática confere se o recorte escrito pega algum rosto)
  const semFoco = (folha.eventos ?? []).filter(e => e.tipo === 'broll' && folha.assets?.[e.asset]
    && tipoDoArquivo(folha.assets[e.asset].arquivo) === 'imagem').map(e => e.asset);
  if (semFoco.length && perfil.broll?.rostos !== false) {
    const arqs = Object.fromEntries([...new Set(semFoco)].map(id => [id, path.resolve(base, folha.assets[id].arquivo)]));
    const det = rostosDasImagens(Object.values(arqs), { log: (m) => avisos.push(m.replace(/^! /, '')) });
    let n = 0;
    for (const [id, arq] of Object.entries(arqs)) if (det[arq]?.rostos) { folha.assets[id] = { ...folha.assets[id], rostos: det[arq] }; if (det[arq].rostos.length) n++; }
    linhas.push(`Rostos: detectados em ${n} de ${Object.keys(arqs).length} imagem(ns) (sem "foco" escrito, o recorte segue os rostos)${Object.keys(det).length < Object.keys(arqs).length ? ' (detector indisponível para algumas; ficaram com o recorte padrão)' : ''}.`);
  }
  const r = montarPlano(folha, words, perfil, { duracaoVideo, primeiraCena: cenaDoVideo(base)?.primeira ?? true });
  avisos.push(...r.avisos);
  if (r.rostosParciais?.length) linhas.push(`Rostos: nem todos cabem no recorte (ficou o grupo maior, mais ao centro; "foco": [x, y] no evento escolhe outro): ${r.rostosParciais.map(x => `${x.id} ${x.formato} ${x.cabem}/${x.total}`).join(' · ')}.`);
  linhas.push(`Transcrição: ${words.length} palavras · fala até ${fmt(words.at(-1).end)} · vídeo ${duracaoVideo ? fmt(duracaoVideo) : '(duração desconhecida)'}`, '', 'EVENTOS:');
  for (const e of r.eventos) linhas.push(e.erro ? `  ✗ ${e.id} (${e.tipo}): ${e.erro}` : `  ✓ ${e.id.padEnd(6)} ${e.tipo.padEnd(10)} ${fmt(e.inicio)} → ${fmt(e.fim)}${e.leitura ? `  (selo; leitura ${fmt(e.leitura.inicio)} → ${fmt(e.leitura.fim)})` : ''}${e.ancora === 'segundos' ? '  (âncora em segundos)' : ''}`);
  linhas.push('');
  if (r.erros.length) { fim('ERRO NA RESOLUÇÃO', r.erros, avisos); return { ok: false }; }

  // Revisão automática (lib/conferencia.js): procura no plano os erros que já apareceram nas revisões. Os de correção segura
  // (ícone da Bíblia que sai antes do fim da leitura, número diferente do falado) são corrigidos na folha e o gerar roda
  // de novo, uma vez só; o resto fica no relatório para o usuário conferir no vídeo.
  const rostosPorArquivo = Object.fromEntries(Object.values(folha.assets ?? {}).filter(a => a.rostos).map(a => [a.arquivo, a.rostos]));
  const rev = { erros: [], avisos: [], correcoes: [] };
  for (const s of r.plano.saidas) {
    const c = conferirSaida(s, words, { rostos: (arq) => rostosPorArquivo[arq] ?? null, zoom: perfil.movimento?.zoom ?? 0.12 });
    rev.erros.push(...c.erros); rev.avisos.push(...c.avisos); rev.correcoes.push(...c.correcoes);
  }
  if (rev.correcoes.length && !corrigidas) {
    const original = lerJson(arqF, 'a Folha Mestre');
    const vistas = new Set(), lista = rev.correcoes.filter(c => !vistas.has(c.id + c.tipo) && vistas.add(c.id + c.tipo));
    const n = aplicarCorrecoes(original, lista);
    if (n) {
      escreverFolha(arqF, original);
      const feitas = rev.erros.filter(e => lista.some(c => e.includes(c.tipo === 'numero-valor' ? 'número na tela' : 'ícone da Bíblia')));
      log(`Revisão automática: ${n} correção(ões) na folha-mestre.json; gerando de novo.`);
      return gerar(projeto, { log, corrigidas: [...new Set(feitas)] });
    }
  }
  const unicas = (a) => [...new Set(a)];
  linhas.push('REVISÃO AUTOMÁTICA (antes do render):');
  if (corrigidas?.length) linhas.push(...corrigidas.map(x => '  ✓ corrigido: ' + x));
  if (!rev.erros.length && !rev.avisos.length) linhas.push(corrigidas?.length ? '  nada mais encontrado.' : '  nada encontrado.');
  linhas.push(...unicas(rev.erros).map(x => '  ✗ ' + x), ...unicas(rev.avisos).map(x => '  ! ' + x), '');
  if (rev.erros.length) avisos.push(`Revisão automática: ${unicas(rev.erros).length} problema(s) que ela não sabe corrigir sozinha (veja REVISÃO AUTOMÁTICA acima).`);
  fs.writeFileSync(path.join(base, 'plano.json'), JSON.stringify(r.plano, null, 2), 'utf8');

  // 6. Compilar: uma pasta HyperFrames por saída
  linhas.push('SAÍDAS:');
  for (const s of r.plano.saidas) {
    const dir = path.join(base, 'saida', s.id);
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    ligarOuCopiar(path.join(base, s.avatar.arquivo), path.join(dir, nomeAsset(s.avatar.arquivo)));
    for (const b of s.broll) ligarOuCopiar(path.join(base, b.arquivo), path.join(dir, nomeAsset(b.arquivo)));
    prepararMidiasDoCanal(s, perfil, base, dir, folha, avisos);
    fs.writeFileSync(path.join(dir, 'index.html'), compilarSaida(s, perfil), 'utf8');
    const h = hash(path.join(dir, 'index.html'));
    const aprov = path.join(dir, 'aprovado.sha256'), aprovado = fs.existsSync(aprov) && fs.readFileSync(aprov, 'utf8').trim() === h;
    linhas.push(`  ${s.id} (${s.formato}, ${s.w}×${s.h}): ${fmt(s.origem.inicio)} → ${fmt(s.origem.fim)} · ${fmt(s.duracao)} · legenda ${s.legendaAtiva ? `ligada (${s.legenda.length} páginas)` : 'desligada'} · ${s.broll.length} b-roll · ${s.paineis.length} painel · ${s.camera.length} câmera${s.elementos?.length ? ` · ${s.elementos.length} elemento(s) de layout` : ''} · ${(s.sons ?? []).filter(x => x.src).length} som · trilha ${s.trilha?.clips?.length ? 'sim' : 'não'} · ${aprovado ? 'APROVADO' : 'aguardando preview'}`);
  }
  linhas.push('');
  fim('OK', [], avisos);
  return { ok: true, plano: r.plano };
}

// Trilha do canal: a música escrita em canal/trilhas/TRILHA-ATUAL.txt (é só trocar o nome lá para mudar a dos próximos vídeos);
// sem esse arquivo (ou com um nome que não existe), a música colocada por último na pasta.
export const ARQ_TRILHA_ATUAL = 'TRILHA-ATUAL.txt';
export function trilhaMaisNova(pasta) {
  const musicas = listar(pasta, AUDIO);
  let escolhida = '';
  try { escolhida = fs.readFileSync(path.join(pasta, ARQ_TRILHA_ATUAL), 'utf8').split(/\r?\n/).map(l => l.trim()).find(l => l && !l.startsWith('#')) ?? ''; } catch { /* sem o arquivo */ }
  const achada = escolhida && musicas.find(f => f === escolhida || f.replace(/\.[^.]+$/, '') === escolhida.replace(/\.[^.]+$/, ''));
  if (achada) return path.join(pasta, achada);
  const quando = (f) => { const st = fs.statSync(f); return Math.max(st.birthtimeMs || 0, st.mtimeMs); };
  return musicas.map(f => path.join(pasta, f)).sort((a, b) => quando(b) - quando(a) || a.localeCompare(b))[0] ?? null;
}

// Música pedida pelo roteiro ("**Trilha:** leberch"): o nome do arquivo de canal/trilhas, com ou sem extensão, ou um pedaço
// do nome que só uma música tenha. Devolve { arquivo } (o nome do arquivo na pasta) ou { erro }.
export function acharTrilha(pasta, nome) {
  const limpa = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\.(mp3|wav|ogg|m4a)$/i, '').trim();
  const musicas = listar(pasta, AUDIO), n = limpa(nome);
  if (!n) return { erro: 'sem nome' };
  const exata = musicas.find(f => limpa(f) === n);
  if (exata) return { arquivo: exata };
  const parecidas = musicas.filter(f => limpa(f).includes(n));
  if (parecidas.length === 1) return { arquivo: parecidas[0] };
  return { erro: parecidas.length ? `"${nome}" serve para mais de uma música (${parecidas.join(', ')})`
    : `não existe música "${nome}" em canal/trilhas (tem: ${musicas.join(', ') || 'nenhuma'})` };
}

// Loudness integrada (LUFS) de uma música, medida pelo ffmpeg (ebur128). Guarda em .loudness.json na própria pasta
// (medir uma música de 3 min leva alguns segundos); mede de novo se o arquivo mudou.
export const ARQ_LOUDNESS = '.loudness.json';
export function loudnessDaTrilha(arq) {
  const cache = path.join(path.dirname(arq), ARQ_LOUDNESS), st = fs.statSync(arq), nome = path.basename(arq);
  let c = {}; try { c = JSON.parse(fs.readFileSync(cache, 'utf8')); } catch { /* sem cache */ }
  if (c[nome]?.tamanho === st.size && c[nome]?.mtime === Math.round(st.mtimeMs) && Number.isFinite(c[nome].lufs)) return c[nome].lufs;
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', arq, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const m = [...String(r.stderr ?? '').matchAll(/\bI:\s+(-?\d+(?:\.\d+)?)\s+LUFS/g)].at(-1);
  const lufs = m ? Number(m[1]) : null;
  if (lufs != null) { c[nome] = { lufs, tamanho: st.size, mtime: Math.round(st.mtimeMs) }; try { fs.writeFileSync(cache, JSON.stringify(c, null, 1) + '\n', 'utf8'); } catch { /* pasta só de leitura */ } }
  return lufs;
}
// Quanto multiplicar o volume para a música soar tão alta quanto a de referência do perfil (entre 0,1x e 3x).
export const ganhoDaTrilha = (lufs, referencia) => lufs == null || referencia == null ? 1 : Math.min(3, Math.max(0.1, 10 ** ((referencia - lufs) / 20)));

// Sons, trilha e marca do canal: escolhe os arquivos (variações em rodízio), copia para assets/ da saída e mede a duração.
function prepararMidiasDoCanal(s, perfil, base, dir, folha, avisos) {
  const duracoes = new Map(), dur = (f) => { if (!duracoes.has(f)) duracoes.set(f, duracaoPorFfprobe(f)); return duracoes.get(f); };
  const copiar = (origem, sub) => { const rel = `assets/${sub}/${path.basename(origem)}`; ligarOuCopiar(origem, path.join(dir, rel)); return rel; };
  if (s.sons?.length) {
    const pasta = path.join(CANAL, perfil.sons?.pasta ?? 'sons'), uso = {}, faltam = new Set();
    for (const x of s.sons) {
      const arqs = listar(path.join(pasta, x.cat), AUDIO);
      if (!arqs.length) { faltam.add(x.cat); continue; }
      const origem = path.join(pasta, x.cat, arqs[(uso[x.cat] = (uso[x.cat] ?? -1) + 1) % arqs.length]);
      x.src = copiar(origem, `sons/${x.cat}`); x.duracao = dur(origem) ?? 2;
    }
    if (faltam.size) avisos.push(`Saída ${s.id}: sem arquivo de som em canal/sons/${[...faltam].join(', canal/sons/')} (o vídeo sai sem esses efeitos).`);
  }
  if (s.trilha) {
    const pastaT = path.join(CANAL, perfil.trilha?.pasta ?? 'trilhas');
    // a da folha ("arquivo", da pasta da cena), a do roteiro ("canal", de canal/trilhas) ou a do TRILHA-ATUAL.txt
    let origem = s.trilha.arquivo ? path.join(base, s.trilha.arquivo) : null;
    if (!origem && s.trilha.canal) {
      const a = acharTrilha(pastaT, s.trilha.canal);
      if (a.arquivo) origem = path.join(pastaT, a.arquivo); else avisos.push(`Saída ${s.id}: trilha do roteiro: ${a.erro}; usei a de ${ARQ_TRILHA_ATUAL}.`);
    }
    origem ??= trilhaMaisNova(pastaT);
    const d = origem && fs.existsSync(origem) ? dur(origem) : null;
    if (!origem || !d) avisos.push(`Saída ${s.id}: sem trilha (coloque uma música em canal/trilhas ou use "trilha": { "arquivo": ... } na folha).`);
    else {
      // todas as músicas no mesmo volume por baixo da voz: o volume do perfil vale para a loudness de referência
      // (volume escrito na folha manda: aí não mexe)
      if (!s.trilha.volumeFixo && perfil.trilha?.referenciaLufs != null) {
        const g = ganhoDaTrilha(loudnessDaTrilha(origem), perfil.trilha.referenciaLufs);
        s.trilha.volume = Number((s.trilha.volume * g).toFixed(4));
      }
      // Vídeo em cenas (pasta cenaN): a música continua de onde a cena anterior parou; fade só no começo da 1ª e no fim da última.
      const c = cenaDoVideo(base);
      if (c) {
        s.trilha.inicioNoArquivo = Number((s.trilha.inicioNoArquivo + c.antes).toFixed(3));
        if (!c.primeira && s.origem.inicio === 0 && !s.parte) s.trilha.fadeIn = 0;           // a parte do TikTok é sozinha: tem fade nas duas pontas
        if (!c.ultima && Math.abs(s.origem.fim - c.duracao) < 0.05 && !s.parte) s.trilha.fadeOut = 0;
      }
      s.trilha.clips = clipsDaTrilha(s.trilha, s.duracao, d, copiar(origem, 'trilha'));
    }
  }
  const marca = perfil.identidade?.arquivo && path.join(CANAL, perfil.identidade.arquivo);
  if (marca && fs.existsSync(marca)) s.identidade = { src: copiar(marca, 'canal') };
  else if (marca && (s.elementos ?? []).some(e => e.tipo === 'encerramento')) avisos.push(`Saída ${s.id}: sem selo do canal (canal/${perfil.identidade.arquivo}); o encerramento sai só com o texto.`);
  // fim do short: a capa do vídeo completo (capa.jpg da pasta do vídeo) + a seta para o link "Vídeo relacionado"
  if (s.completo && perfil.short?.chamada?.capa !== false) {
    const proj = /^cena\d+$/i.test(path.basename(base)) ? path.dirname(base) : base;
    const capa = ['capa.jpg', 'capa.jpeg', 'capa.png'].map(f => path.join(proj, f)).find(f => fs.existsSync(f));
    if (capa) s.completo.capa = copiar(capa, 'capa');
    else avisos.push(`Saída ${s.id}: sem capa.jpg na pasta do vídeo; o fim do short sai sem a miniatura do vídeo completo (ponha a capa e gere de novo).`);
  }
}

// Posição da cena no vídeo: soma das durações das cenas anteriores (avatar.mp4 de cada cenaN irmã).
function cenaDoVideo(base) {
  const m = /^cena(\d+)$/i.exec(path.basename(base));
  if (!m) return null;
  const pai = path.dirname(base), n = Number(m[1]);
  const cenas = fs.readdirSync(pai).map(d => /^cena(\d+)$/i.exec(d)).filter(Boolean).map(x => ({ d: x[0], n: Number(x[1]) }))
    .filter(x => fs.existsSync(path.join(pai, x.d, 'avatar.mp4'))).sort((a, b) => a.n - b.n);
  const dur = (d) => duracaoPorFfprobe(path.join(pai, d, 'avatar.mp4')) ?? 0;
  return { antes: cenas.filter(x => x.n < n).reduce((t, x) => t + dur(x.d), 0), primeira: !cenas.some(x => x.n < n), ultima: !cenas.some(x => x.n > n), duracao: dur(m[0]) };
}

// Procura em projetos/ (até 2 níveis: projeto e projeto\cenaN) uma folha cuja lista de saídas tem esse id.
function ondeEstaASaida(id, raiz) {
  const achar = (dir, rel, nivel) => {
    try { if ((JSON.parse(fs.readFileSync(path.join(dir, 'folha-mestre.json'), 'utf8')).saidas ?? []).some(s => s.id?.toLowerCase() === id.toLowerCase())) return rel; } catch {}
    if (nivel >= 2) return null;
    for (const d of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name === 'saida') continue;
      const r = achar(path.join(dir, d.name), rel ? `${rel}\\${d.name}` : d.name, nivel + 1); if (r) return r;
    }
    return null;
  };
  return achar(raiz, '', 0);
}

function pastaSaida(projeto, saida) {
  const base = path.resolve(projeto ?? ''), raiz = path.join(base, 'saida');
  const geradas = fs.existsSync(raiz) ? fs.readdirSync(raiz).filter(d => fs.existsSync(path.join(raiz, d, 'index.html'))) : [];
  saida = String(saida ?? '').trim();
  if (/[\\/]/.test(saida) || saida.toLowerCase() === path.basename(base).toLowerCase()) saida = '';   // digitou o projeto de novo no lugar da saída
  if (!saida && geradas.length === 1) saida = geradas[0];                 // uma saída só: não precisa digitar
  const achada = geradas.find(d => d.toLowerCase() === saida.toLowerCase());
  if (achada) return path.join(raiz, achada);
  const cenas = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^cena\d+$/i.test(d)) : [];
  if (cenas.length && !fs.existsSync(path.join(base, 'folha-mestre.json')))
    throw new Error(`${path.basename(base)} é um vídeo em cenas: indique a cena (ex.: ${path.basename(base)}\\${cenas[0]}).`);
  if (!fs.existsSync(base)) {
    const dono = ondeEstaASaida(path.basename(base), path.dirname(base));
    throw new Error(dono ? `"${path.basename(base)}" é uma saída, não um projeto: em "Nome do projeto" digite ${dono} e depois, em "Nome da saída", ${path.basename(base)}.`
      : `Pasta ${base} não existe.`);
  }
  if (!geradas.length) throw new Error(`Nada gerado ainda em ${path.basename(base)}. Rode "gerar" (opção 1) primeiro.`);
  throw new Error(`Saída "${saida}" não existe em ${path.basename(base)}. Saídas geradas: ${geradas.join(', ')}.`);
}
const npx = (args, cwd) => new Promise((ok, falha) => {
  const aspas = (a) => /[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a;          // no Windows o npx é .cmd: precisa de shell, com o comando já montado
  const hf = process.env.HYPERFRAMES_VERSION ? `hyperframes@${process.env.HYPERFRAMES_VERSION}` : 'hyperframes';   // o render remoto fixa a versão
  const p = spawn(['npx', '--yes', hf, ...args].map(aspas).join(' '), { cwd, stdio: 'inherit', shell: true });
  p.on('exit', (c) => c === 0 ? ok() : falha(new Error(`hyperframes ${args[0]} terminou com código ${c}`)));
});

// Rascunho de REVISÃO não precisa de aprovação (é ele que substitui o preview); o render final só aceita saída aprovada.
function exigirAprovada(projeto, saida, rascunho = false) {
  const dir = pastaSaida(projeto, saida), aprov = path.join(dir, 'aprovado.sha256');
  if (rascunho) return dir;
  const ok = fs.existsSync(aprov) && fs.readFileSync(aprov, 'utf8').trim() === hash(path.join(dir, 'index.html'));
  if (!ok) throw new Error(`A saída "${saida}" não foi aprovada no preview (ou mudou depois da aprovação). Rode preview e depois aprovar.`);
  return dir;
}

// Pacote leve para o render remoto. O index.html aprovado não pode mudar (hash), então num short o avatar do pacote
// mantém os MESMOS tempos: antes do trecho usado ele vira preto e mudo (comprime para quase nada) e termina logo depois.
// Num vídeo de 2 min, um short de 30 s sobe ~20 MB em vez de ~110 MB.
export function trechoDoAvatar(html) {
  const tag = /<video\b[^>]*\bid="avatar"[^>]*>/.exec(html)?.[0];
  if (!tag) return null;
  const at = (k) => new RegExp(`\\b${k}="([^"]*)"`).exec(tag)?.[1];
  const src = at('src'), ini = Number(at('data-media-start') ?? 0), dur = Number(at('data-duration'));
  return src && Number.isFinite(ini) && Number.isFinite(dur) && dur > 0 ? { src, ini, dur } : null;
}
function linkarPasta(origem, destino, pular) {
  for (const e of fs.readdirSync(origem, { withFileTypes: true })) {
    const o = path.join(origem, e.name), d = path.join(destino, e.name);
    if (pular.has(path.resolve(o))) continue;
    if (e.isDirectory()) linkarPasta(o, d, pular); else ligarOuCopiar(o, d);
  }
}
function midiaDoVideo(arq) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,sample_rate,channels', '-of', 'json', arq], { encoding: 'utf8' });
  const s = JSON.parse(r.stdout || '{}').streams ?? [], v = s.find(x => x.codec_type === 'video') ?? {}, a = s.find(x => x.codec_type === 'audio') ?? {};
  const [n, d] = String(v.r_frame_rate ?? '25/1').split('/').map(Number);
  return { w: v.width, h: v.height, fps: Math.round((n / (d || 1)) * 1000) / 1000 || 25, ar: Number(a.sample_rate) || 48000, ch: a.channels || 2 };
}
// Avatar do short: preto e mudo até "negro" + o trecho [inicio, inicio+ate) do arquivo de entrada, numa passada só.
function recodificarTrecho(entrada, destino, { inicio, negro, ate, m, threads = 2 }) {
  const entradas = negro > 0 ? ['-f', 'lavfi', '-i', `color=c=black:s=${m.w}x${m.h}:r=${m.fps}:d=${negro.toFixed(4)}`,
    '-f', 'lavfi', '-i', `anullsrc=r=${m.ar}:cl=${m.ch > 1 ? 'stereo' : 'mono'}:d=${negro.toFixed(4)}`] : [];
  const grafo = negro > 0 ? ['-filter_complex', `[2:v]setsar=1,format=yuv420p[tv];[0:v]setsar=1,format=yuv420p[pv];[pv][1:a][tv][2:a]concat=n=2:v=1:a=1[v][a]`, '-map', '[v]', '-map', '[a]'] : [];
  return spawnSync('ffmpeg', ['-v', 'error', '-y', ...entradas, '-ss', inicio.toFixed(4), '-t', ate.toFixed(4), '-i', entrada, ...grafo,
    '-r', String(m.fps), '-threads', String(threads), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', destino], { encoding: 'utf8' });
}
// Corte sem recodificar (quase sem esforço do PC): do quadro-chave antes de "inicio" até inicio+ate. Devolve o deslocamento
// entre o começo do pedaço e "inicio" (o GitHub faz o corte exato a partir dele) ou null se não deu.
function cortarSemRecodificar(orig, bruto, inicio, ate) {
  const p = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-skip_frame', 'nokey', '-show_entries', 'frame=pts_time', '-of', 'csv=p=0',
    '-read_intervals', `${Math.max(0, inicio - 30).toFixed(3)}%${(inicio + 0.001).toFixed(3)}`, orig], { encoding: 'utf8' });
  const chaves = String(p.stdout ?? '').split(/\s+/).map(Number).filter(x => Number.isFinite(x) && x <= inicio + 1e-6);
  if (p.status !== 0 || !chaves.length) return null;
  const kf = Math.max(...chaves);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', kf.toFixed(4), '-i', orig, '-t', (inicio - kf + ate + 0.5).toFixed(4), '-map', '0:v:0', '-map', '0:a:0?',
    '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', bruto], { encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(bruto) || !fs.statSync(bruto).size) return null;
  // no pedaço, o áudio pode começar antes do quadro-chave: os tempos são puxados para o áudio em 0 e o vídeo fica um pouco depois
  const v0 = Number(spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=start_time', '-of', 'csv=p=0', bruto], { encoding: 'utf8' }).stdout);
  return inicio - kf + (Number.isFinite(v0) ? v0 : 0);
}
export const ARQ_CORTE = 'corte-avatar.json';
// No GitHub (antes do render): faz o corte exato que o PC deixou pendente no pacote. Sem o arquivo de corte, não faz nada.
export function aplicarCorte(dir, log = console.log) {
  const arq = path.join(dir, ARQ_CORTE);
  if (!fs.existsSync(arq)) return false;
  const c = JSON.parse(fs.readFileSync(arq, 'utf8')), bruto = path.join(dir, c.bruto), destino = path.join(dir, c.destino);
  const t0 = Date.now(), r = recodificarTrecho(bruto, destino, { inicio: c.desloc, negro: c.negro, ate: c.ate, m: c.midia, threads: 0 });
  if (r.status !== 0) throw new Error(`O corte do avatar falhou: ${(r.stderr || '').trim().slice(0, 300)}`);
  fs.rmSync(bruto, { force: true }); fs.rmSync(arq, { force: true });
  log(`Avatar cortado aqui: ${c.destino} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return true;
}
// corteNoGithub: o PC só recorta sem recodificar (rápido) e o GitHub faz o corte exato; false = tudo no PC (como antes).
export function montarPacote(dir, pasta, log = console.log, { corteNoGithub = process.env.CORTE_NO_PC !== '1' } = {}) {
  const montagem = path.join(pasta, 'pacote');
  fs.rmSync(montagem, { recursive: true, force: true });
  const t = trechoDoAvatar(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
  const orig = t && path.join(dir, t.src), total = orig && fs.existsSync(orig) ? duracaoPorFfprobe(orig) : null;
  const margem = 0.5, fim = t ? t.ini + t.dur + margem : 0;
  const leve = total && t.ini > 8 || (total && fim < total - 8);
  linkarPasta(dir, montagem, new Set(leve ? [path.resolve(orig)] : []));
  if (leve) {
    const destino = path.join(montagem, t.src), m = midiaDoVideo(orig);
    // preto gerado (sem decodificar o começo) + o trecho a partir de um quadro exato, juntos numa passada só (áudio contínuo)
    const negro = Math.floor(Math.max(0, t.ini - margem) * m.fps) / m.fps, ate = Math.min(fim, total) - negro;
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    const bruto = destino + '.bruto.mp4', desloc = corteNoGithub ? cortarSemRecodificar(orig, bruto, negro, ate) : null;
    if (desloc != null) {
      fs.writeFileSync(path.join(montagem, ARQ_CORTE), JSON.stringify({ destino: t.src, bruto: path.relative(montagem, bruto).split(path.sep).join('/'), desloc, negro, ate, midia: m }), 'utf8');
      log(`  Avatar: pedaço sem recodificar (${(fs.statSync(orig).size / 1e6).toFixed(0)} MB → ${(fs.statSync(bruto).size / 1e6).toFixed(0)} MB); o corte exato é feito no GitHub`);
      return montagem;
    }
    fs.rmSync(bruto, { force: true });
    const r = recodificarTrecho(orig, destino, { inicio: negro, negro, ate, m });
    if (r.status !== 0) { log(`  ! não consegui encurtar o avatar (${(r.stderr || '').trim().slice(0, 200)}); vai inteiro.`); fs.rmSync(destino, { force: true }); ligarOuCopiar(orig, destino); }
    else log(`  Avatar leve no pacote: trecho ${t.ini.toFixed(1)}–${(t.ini + t.dur).toFixed(1)} s · ${(fs.statSync(orig).size / 1e6).toFixed(0)} MB → ${(fs.statSync(destino).size / 1e6).toFixed(0)} MB`);
  }
  return montagem;
}

// Render no GitHub Actions: release RASCUNHO com o pacote -> workflow "render" -> baixa o MP4 -> apaga release e execução.
function gh(args, { saida = 'pipe' } = {}) {
  const r = spawnSync('gh', args, { encoding: 'utf8', stdio: saida === 'pipe' ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  if (r.error) throw new Error('GitHub CLI (gh) não encontrado. Rode instalar\\instalar-requisitos.cmd e depois "gh auth login".');
  if (r.status !== 0) throw new Error(`gh ${args[0]} ${args[1] ?? ''} falhou: ${(r.stderr || '').trim()}`);
  return (r.stdout || '').trim();
}
const esperar = (ms) => new Promise(ok => setTimeout(ok, ms));

async function renderRemoto(projeto, saida, rascunho) {
  const dir = exigirAprovada(projeto, saida, rascunho);
  gh(['auth', 'status']);
  // a cena entra no nome: várias cenas com a saída "completo" podem ser enviadas ao mesmo tempo
  const tag = `render-${tagDoVideo(path.basename(path.resolve(projeto)))}-${saida}-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}${crypto.randomBytes(2).toString('hex')}`;
  const pasta = path.join(path.dirname(dir), `.envio-${saida}`), pacote = path.join(pasta, `${saida}.tar`);
  fs.mkdirSync(pasta, { recursive: true });
  const montagem = montarPacote(dir, pasta);
  // caminhos relativos: funciona com o tar do Windows e com o do Git (que confunde "C:" com host remoto)
  const t = spawnSync('tar', ['-cf', path.relative(montagem, pacote).split(path.sep).join('/'), 'index.html', ...(fs.existsSync(path.join(montagem, 'aprovado.sha256')) ? ['aprovado.sha256'] : []), ...(fs.existsSync(path.join(montagem, ARQ_CORTE)) ? [ARQ_CORTE] : []), 'assets'], { cwd: montagem, encoding: 'utf8' });
  if (t.status !== 0) throw new Error(`Não consegui empacotar a saída: ${t.stderr || t.error?.message}`);
  console.log(`Pacote: ${(fs.statSync(pacote).size / 1e6).toFixed(1)} MB. Enviando como release rascunho ${tag}...`);
  let runId = null, baixou = false;
  try {
    gh(['release', 'create', tag, pacote, '--draft', '--title', `render ${saida} (temporário)`, '--notes', 'Pacote temporário do render remoto. Apagado automaticamente.']);
    // o GitHub às vezes demora a mostrar o rascunho recém-criado ("release not found"): tenta de novo algumas vezes
    let releaseId = null;
    for (let k = 0; releaseId == null; k++) {
      try { releaseId = JSON.parse(gh(['release', 'view', tag, '--json', 'databaseId'])).databaseId; }   // o workflow busca o rascunho pelo id
      catch (e) { if (k >= 5) throw e; await esperar(5000 * (k + 1)); }
    }
    gh(['workflow', 'run', 'render.yml', '-f', `release=${tag}`, '-f', `release_id=${releaseId}`, '-f', `saida=${saida}`, '-f', `qualidade=${rascunho ? 'rascunho' : 'final'}`]);
    for (let k = 0; k < 30 && !runId; k++) {
      await esperar(4000);
      const lista = JSON.parse(gh(['run', 'list', '--workflow', 'render.yml', '--limit', '10', '--json', 'databaseId,displayTitle']) || '[]');
      runId = lista.find(r => r.displayTitle.includes(tag))?.databaseId ?? null;
    }
    if (!runId) throw new Error('O workflow não apareceu no GitHub. Confira a aba Actions do repositório.');
    console.log(`${SINAL_ENVIADO} (execução ${runId}). Acompanhando...`);   // o emParalelo libera a vaga do envio ao ver esta linha
    const t0 = Date.now();
    // "gh run watch" também sai com erro quando a API do GitHub falha por um instante (HTTP 502) com o render ainda rodando
    // ou já concluído: antes de dar como falha, pergunta o resultado da execução (e volta a acompanhar se ainda roda).
    for (let rodada = 0; ; rodada++) {
      const w = spawnSync('gh', ['run', 'watch', String(runId), '--exit-status', '--interval', '20'], { stdio: 'inherit' });
      if (w.status === 0) break;
      let r = null;
      for (let k = 0; k < 6 && !r; k++) {
        try { r = JSON.parse(gh(['run', 'view', String(runId), '--json', 'status,conclusion'])); }
        catch { await esperar(10000 * (k + 1)); }
      }
      if (r?.status === 'completed' && r.conclusion === 'success') { console.log('(o acompanhamento falhou por um instante, mas o render terminou bem)'); break; }
      if (r && r.status !== 'completed' && rodada < 5) { console.log('(o acompanhamento falhou por um instante; o render continua, acompanhando de novo...)'); continue; }
      throw new Error(`O render remoto falhou${r ? ` (${r.conclusion || r.status})` : ''}. Veja o log com: gh run view ${runId} --log-failed`);
    }
    const destino = path.join(path.resolve(projeto), 'renders');
    fs.mkdirSync(destino, { recursive: true });
    baixarRender(runId, saida, destino);
    baixou = true;
    if (!rascunho) fs.rmSync(path.join(destino, `${saida}-rascunho.mp4`), { force: true });   // o final substitui o rascunho de revisão
    console.log(`MP4 em ${destino} · ${((Date.now() - t0) / 60000).toFixed(1)} min no GitHub`);
  } finally {
    // rascunho não cria tag: só apagar o release (com --cleanup-tag o gh daria erro)
    try { gh(['release', 'delete', tag, '--yes']); console.log('Release rascunho apagado.'); }
    catch (e) { console.warn(`ATENÇÃO: apague o release ${tag} à mão (${e.message})`); }
    if (runId && baixou) {                       // execução apagada = some o artifact (MP4) e o log; em falha, o log fica para diagnóstico
      apagarDoGithub(runId);
    }
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

// Apaga o MP4 (artifact) e a execução. O artifact é apagado ANTES e à parte: apagar a execução não leva o artifact junto,
// e num repositório público ele ficaria baixável por qualquer pessoa logada até expirar.
function apagarDoGithub(runId) {
  try {
    const ids = gh(['api', `repos/{owner}/{repo}/actions/runs/${runId}/artifacts`, '-q', '.artifacts[].id']).split(/\s+/).filter(Boolean);
    for (const id of ids) gh(['api', '-X', 'DELETE', `repos/{owner}/{repo}/actions/artifacts/${id}`]);
    console.log(`Artifact apagado do GitHub (${ids.length}).`);
  } catch (e) { console.warn(`ATENÇÃO: apague o artifact da execução ${runId} à mão, na aba Actions (${e.message})`); }
  try { gh(['run', 'delete', String(runId)]); console.log('Execução apagada do GitHub.'); }
  catch (e) { console.warn(`ATENÇÃO: apague a execução ${runId} à mão (${e.message})`); }
}

// Baixa o MP4 do artifact numa pasta temporária e põe no lugar: um render anterior com o mesmo nome vira "<nome>-anterior.mp4"
// (o gh não sobrescreve arquivo existente). Exportado para recuperar um render já feito: node cli.js baixar <projeto> <saida> <run>.
function baixarRender(runId, saida, destino) {
  const tmp = path.join(destino, `.baixando-${runId}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    gh(['run', 'download', String(runId), '-n', `render-${saida}`, '-D', tmp]);
    for (const f of fs.readdirSync(tmp)) {
      const alvo = path.join(destino, f);
      if (fs.existsSync(alvo)) { const ant = alvo.replace(/(\.[^.]+)$/, '-anterior$1'); fs.rmSync(ant, { force: true }); fs.renameSync(alvo, ant); console.log(`Render anterior guardado como ${path.basename(ant)}`); }
      fs.renameSync(path.join(tmp, f), alvo);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// Acervo: manda o vídeo concluído para o repositório PRIVADO de backup (um release por vídeo), confere arquivo por
// arquivo (nome e tamanho) e, com --apagar, só então tira a pasta do PC. Repositório: ACERVO_REPO no .env ou <seu-usuário>/diadia-acervo.
async function arquivar(pasta, apagar) {
  const base = path.resolve(pasta ?? '');
  if (!pasta || !fs.existsSync(base)) throw new Error(`Pasta ${base} não existe.`);
  if (/^cena\d+$/i.test(path.basename(base))) throw new Error('Indique a pasta do vídeo inteiro (ex.: arca-de-noe), não uma cena.');
  gh(['auth', 'status']);
  const env = fs.existsSync(path.join(AQUI, '..', '.env')) ? fs.readFileSync(path.join(AQUI, '..', '.env'), 'utf8') : '';
  const repo = /^\s*ACERVO_REPO\s*=\s*(\S+)/m.exec(env)?.[1] ?? `${gh(['api', 'user', '-q', '.login'])}/diadia-acervo`;
  if (gh(['repo', 'view', repo, '--json', 'visibility', '-q', '.visibility']) !== 'PRIVATE') throw new Error(`O acervo ${repo} não é privado: nada foi enviado.`);
  const { nome, envios, receita } = listarParaAcervo(base), tag = tagDoVideo(nome);
  const tiktok = listarTiktok(base), tagTT = `tiktok-${tag}`;
  if (!envios.length && !receita.length) throw new Error(`Nada para arquivar em ${base}.`);
  const grande = [...envios, ...tiktok].find(e => fs.statSync(e.origem).size >= 2 * 1024 ** 3);
  if (grande) throw new Error(`${grande.nome} passa de 2 GB (limite do GitHub por arquivo).`);
  const jaTem = (t) => { try { gh(['release', 'view', t, '-R', repo, '--json', 'name']); return true; } catch { return false; } };
  for (const t of [tag, ...(tiktok.length ? [tagTT] : [])]) if (jaTem(t)) throw new Error(`"${t}" já está no acervo ${repo}. Apague o release lá ou renomeie a pasta.`);

  const stage = path.join(base, '.envio-acervo'), zip = path.join(stage, `receita-${tag}.zip`), rec = path.join(stage, '_receita', nome);
  fs.rmSync(stage, { recursive: true, force: true });
  try {
    for (const r of receita) { fs.mkdirSync(path.dirname(path.join(rec, r.rel)), { recursive: true }); fs.copyFileSync(r.origem, path.join(rec, r.rel)); }
    const ps = (x) => x.replace(/'/g, "''");
    const z = spawnSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${ps(rec)}' -DestinationPath '${ps(zip)}' -Force`], { encoding: 'utf8' });
    if (z.status !== 0 || !fs.existsSync(zip)) throw new Error(`Não consegui criar o zip da receita: ${z.stderr}`);
    const subir = [...envios.map(e => { const d = path.join(stage, e.nome); ligarOuCopiar(e.origem, d); return d; }), zip];
    const tam = (f) => fs.statSync(f).size, mb = (b) => (b / 1e6).toFixed(0);
    console.log(`Acervo ${repo} · release "${tag}":`);
    for (const f of subir) console.log(`  ${path.basename(f).padEnd(34)} ${mb(tam(f)).padStart(5)} MB`);
    console.log(`  total ${mb(subir.reduce((t, f) => t + tam(f), 0))} MB. Enviando (pode levar alguns minutos)...`);
    const notas = [`Backup de ${nome} (${new Date().toLocaleString('pt-BR')}).`, '', 'Para restaurar:', '```', `gh release download ${tag} -R ${repo} -D projetos/${nome}`, '```',
      `Depois descompacte receita-${tag}.zip e devolva cada avatar-cenaN.mp4 para cenaN/avatar.mp4.`,
      ...(tiktok.length ? [`As partes do TikTok (parte-N.mp4) estão no pacote "TikTok · ${nome}" (${tagTT}): devolva cada uma para cenaN/renders.`] : [])].join('\n');
    gh(['release', 'create', tag, ...subir, '-R', repo, '--title', nome, '--notes', notas], { saida: 'inherit' });

    // pacote do TikTok: partes, mídias, carrossel e legendas, para baixar pelo site e postar pelo PC
    const subirTT = tiktok.map(e => { const d = path.join(stage, 'tiktok', e.nome); ligarOuCopiar(e.origem, d); return d; });
    if (subirTT.length) {
      console.log(`Pacote "TikTok · ${nome}" (${tagTT}):`);
      for (const f of subirTT) console.log(`  ${path.basename(f).padEnd(34)} ${mb(tam(f)).padStart(5)} MB`);
      const notasTT = [`Para postar no TikTok pelo PC: baixe os arquivos daqui. Os textos (título, descrição, hashtags) estão no tiktok-legendas.txt, na ordem de postar.`,
        `O carrossel são as imagens carrossel-*.`, '', `Backup do vídeo: pacote "${nome}" (${tag}).`].join('\n');
      gh(['release', 'create', tagTT, ...subirTT, '-R', repo, '--title', `TikTok · ${nome}`, '--notes', notasTT], { saida: 'inherit' });
    }

    // confere: cada arquivo no GitHub com o mesmo tamanho
    for (const [t, lista] of [[tag, subir], [tagTT, subirTT]]) {
      if (!lista.length) continue;
      const la = Object.fromEntries(JSON.parse(gh(['release', 'view', t, '-R', repo, '--json', 'assets'])).assets.map(a => [a.name, a.size]));
      const erradas = lista.filter(f => Number(la[path.basename(f)]) !== tam(f));
      if (erradas.length) throw new Error(`Conferência falhou (${erradas.map(f => path.basename(f)).join(', ')}): nada foi apagado do PC.`);
    }
    console.log(`Conferido: ${subir.length + subirTT.length} arquivos no acervo, tamanhos iguais aos do PC.`);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
  if (!apagar) return console.log('A pasta continua no PC (use --apagar para tirar depois da conferência).');
  fs.rmSync(base, { recursive: true, force: true });
  console.log(`Pasta ${base} apagada do PC. Para trazer de volta: gh release download ${tag} -R ${repo} -D projetos/${nome}`);
}

// Junta os renders das cenas (cena1, cena2, ...) de um vídeo num MP4 só, na ordem, sem recodificar.
function juntarCenas(pasta, saida, rascunho) {
  const base = path.resolve(pasta ?? '');
  const cenas = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^cena\d+$/i.test(d)).sort((a, b) => parseInt(a.slice(4)) - parseInt(b.slice(4))) : [];
  if (!cenas.length) throw new Error(`Nenhuma pasta cena1, cena2... em ${base}.`);
  const nome = `${saida}${rascunho ? '-rascunho' : ''}.mp4`;
  const arqs = cenas.map(c => path.join(base, c, 'renders', nome)), faltam = cenas.filter((c, k) => !fs.existsSync(arqs[k]));
  if (faltam.length) throw new Error(`Falta o render "${nome}" de: ${faltam.join(', ')}. Renderize essas cenas primeiro.`);
  const lista = path.join(base, '.juntar.txt'), out = path.join(base, 'renders', `${path.basename(base)}-${nome}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const linha = (a) => `file '${a.split(path.sep).join('/').replace(/'/g, "'\\''")}'`;   // formato da lista do ffmpeg concat
  fs.writeFileSync(lista, arqs.map(linha).join('\n'));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
  fs.rmSync(lista, { force: true });
  if (r.status !== 0) throw new Error('ffmpeg não conseguiu juntar as cenas.');
  console.log(`Vídeo completo (${cenas.length} cenas): ${out} · ${fmt(duracaoPorFfprobe(out) ?? 0)}`);
  return out;
}

// ---------------- Fluxo a partir da pasta base ----------------
const cenasDe = (video) => { const b = path.resolve(video); return listarDirs(b).filter(d => /^cena\d+$/i.test(d)).sort((a, c) => parseInt(a.slice(4)) - parseInt(c.slice(4))).map(d => path.join(b, d)); };
function listarDirs(d) { try { return fs.readdirSync(d, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name); } catch { return []; } }
const lerEnv = () => fs.existsSync(path.join(AQUI, '..', '.env')) ? fs.readFileSync(path.join(AQUI, '..', '.env'), 'utf8') : '';

// preparar: base/script.txt + base/cenaN.mp4 -> projetos/<nome>/cenaN (avatar.mp4, fala.txt, insercao.json, folha-mestre.json) + roteiro.md.
// Os arquivos SAEM da base (movidos), para a base ficar vazia para o próximo vídeo.
// verificar: confere o roteiro (só o texto) antes de gravar ou editar: lib/verificador.js. alvo = pasta (base) ou o arquivo.
// O roteiro da pasta: o que tem "script"/"roteiro" no nome, senão o primeiro .txt/.md. O texto da Criadora (criadora.md), a revisão
// do Revisor (revisao.md) e arquivos com "_" na frente não são roteiro: a Técnica escreve o roteiro.md a partir deles.
export const ARQ_CRIADORA = 'criadora.md', ARQ_REVISAO = 'revisao.md', ARQ_FALAS_HEYGEN = 'falas-heygen.txt';
function acharScript(pb) {
  const textos = listar(pb, /\.(txt|md)$/i).filter(f => !/^(_|criadora|revis[aã]o|falas-heygen)/i.test(f));
  return textos.find(f => /script|roteiro/i.test(f)) ?? textos[0];
}
// A pasta base pode ter um projeto solto (o roteiro e os vídeos direto nela) e/ou uma subpasta por projeto
// (base/<nome-do-projeto>/roteiro.md + cenaN.mp4): o nome da subpasta vira o nome do projeto.
export function projetosDaBase(base) {
  const pb = path.resolve(base), lista = [];
  if (!fs.existsSync(pb)) return lista;
  if (acharScript(pb)) lista.push({ dir: pb, nome: null });
  for (const d of fs.readdirSync(pb, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_')).map(d => d.name).sort((a, b) => a.localeCompare(b)))
    if (acharScript(path.join(pb, d))) lista.push({ dir: path.join(pb, d), nome: d });
  return lista;
}
// Quais projetos da base usar: com o nome de uma subpasta, só ela; com outro nome, o projeto solto (com esse nome);
// sem nome, todos.
export function escolherDaBase(base, nome) {
  const todos = projetosDaBase(base);
  if (!nome) return todos;
  const sub = todos.find(p => p.nome && tagDoVideo(p.nome) === tagDoVideo(nome));
  if (sub) return [sub];
  const solto = todos.find(p => !p.nome);
  return solto ? [{ ...solto, nome }] : [];
}

// Falas dos vídeos anteriores, do mais recente para o mais antigo (para a checagem de repetição, lib/repeticao.js):
// canal/falas-anteriores/<video>.txt (gravada no preparar) + os outros vídeos da base e de projetos. Sem o próprio vídeo.
export const PASTA_FALAS = 'falas-anteriores';
const FALAS_PADRAO = () => path.join(CANAL, PASTA_FALAS);
export function falasAnteriores(proprio, { falas = FALAS_PADRAO(), base = path.join(AQUI, '..', 'base'), projetos = path.join(AQUI, '..', 'projetos') } = {}) {
  const achados = new Map(), eu = tagDoVideo(proprio ?? '');
  const por = (nome, arq, ler) => {
    const k = tagDoVideo(nome);
    if (!k || k === eu || achados.has(k) || !fs.existsSync(arq)) return;
    const fala = ler(fs.readFileSync(arq, 'utf8'));
    if (fala.trim()) achados.set(k, { nome: k, fala, quando: fs.statSync(arq).mtimeMs });
  };
  for (const f of listar(falas, /\.txt$/i)) por(f.replace(/\.txt$/i, ''), path.join(falas, f), t => t);
  for (const raiz of [base, projetos]) {
    if (!fs.existsSync(raiz)) continue;
    for (const d of fs.readdirSync(raiz, { withFileTypes: true }).filter(d => d.isDirectory() && !/^[._]/.test(d.name))) {
      const dir = path.join(raiz, d.name), arq = ['roteiro.md', ARQ_CRIADORA].map(f => path.join(dir, f)).find(f => fs.existsSync(f));
      if (arq) por(d.name, arq, falaDoRoteiro);
    }
  }
  return [...achados.values()].sort((a, b) => b.quando - a.quando);
}
// O nome do vídeo de um roteiro: a subpasta dele na base, senão o título.
function nomeDoRoteiro(arq, texto) {
  const dir = path.dirname(path.resolve(arq));
  if (path.resolve(dir) !== path.resolve(AQUI, '..', 'base')) return path.basename(dir);
  try { return lerRoteiro(texto).titulo || ''; } catch { return ''; }
}
// repeticao <pasta do vídeo>: só a checagem de repetição, no roteiro.md ou no criadora.md (o Revisor usa antes da Técnica).
export function conferirRepeticao(alvo, { log = console.log, anteriores } = {}) {
  const p = path.resolve(alvo);
  const arq = fs.existsSync(p) && fs.statSync(p).isDirectory() ? ['roteiro.md', ARQ_CRIADORA].map(f => path.join(p, f)).find(f => fs.existsSync(f)) : p;
  if (!arq || !fs.existsSync(arq)) throw new Error(`Não achei roteiro.md nem ${ARQ_CRIADORA} em ${p}.`);
  const texto = fs.readFileSync(arq, 'utf8');
  const r = repeticoes(falaDoRoteiro(texto), anteriores ?? falasAnteriores(nomeDoRoteiro(arq, texto)));
  log(`Repetição de ${path.basename(path.dirname(arq))}/${path.basename(arq)}: comparada com ${r.comparados} vídeo(s) anterior(es).`);
  log(r.avisos.length ? r.avisos.map(a => '  ! ' + a).join('\n') : '  Nada repetido.');
  return r;
}

// As falas das cenas, como o avatar grava (com as pausas ".." e "..."), uma cena por bloco.
// cenario = o do roteiro: vai no topo, para gravar com a roupa e a hora certas.
export const falasParaHeygen = (r, cenario) => (CENARIOS[cenario] ? `GRAVAR COM O CENÁRIO: ${cenario} (${CENARIOS[cenario].nome}), igual em todas as cenas. Não copie esta linha.\n\n` : '') + r.cenas.map(c => `CENA ${c.n}${c.titulo ? ` — ${c.titulo}` : ''}\n\n${(c.fala ?? '').trim()}\n`).join('\n');

export function verificar(alvo, { log = console.log, anteriores, gravarFalas = true } = {}) {
  const p = path.resolve(alvo || path.join(AQUI, '..', 'base'));
  // pasta com subpastas de projetos: confere cada roteiro
  const varios = fs.existsSync(p) && fs.statSync(p).isDirectory() ? projetosDaBase(p) : [];
  if (varios.length > 1 || varios[0]?.nome) {
    const res = varios.map(x => {
      const v = verificar(path.join(x.dir, acharScript(x.dir)), { log: () => {}, anteriores });
      log(`\n##### ${x.nome ?? '(arquivos soltos na base)'} #####\n${v.texto}`);
      return { nome: x.nome ?? '(solto)', ...v };
    });
    const ruins = res.filter(r => !r.ok);
    log(`\nResumo: ${res.length} roteiro(s) · ${ruins.length ? `com erro: ${ruins.map(r => r.nome).join(', ')}` : 'todos sem erro'}.`);
    return { ok: !ruins.length, erros: res.flatMap(r => r.erros), avisos: res.flatMap(r => r.avisos), info: [], texto: res.map(r => r.texto).join('\n\n'), projetos: res };
  }
  const arq = fs.existsSync(p) && fs.statSync(p).isDirectory() ? (acharScript(p) ? path.join(p, acharScript(p)) : null) : p;
  if (!arq || !fs.existsSync(arq)) throw new Error(`Não achei o roteiro em ${p}.`);
  const texto = fs.readFileSync(arq, 'utf8');
  const v = verificarRoteiro(texto, { trilhas: listar(path.join(CANAL, 'trilhas'), AUDIO) });
  if (v.info.length) {   // repetição com os vídeos anteriores (só avisos)
    const rp = repeticoes(falaDoRoteiro(texto), anteriores ?? falasAnteriores(nomeDoRoteiro(arq, texto)));
    v.avisos.push(...rp.avisos);
    if (rp.comparados) v.info.push(`Repetição: fala comparada com ${rp.comparados} vídeo(s) anterior(es).`);
  }
  // cenário do avatar: só importa antes de gravar (com os vídeos das cenas já na pasta, a falta dele não vira aviso)
  const sug = lerSugestoes(texto), gravado = listar(path.dirname(path.resolve(arq)), /\.(mp4|mov|webm)$/i).length > 0;
  if (v.info.length && (sug.cenario || !gravado)) {
    v.avisos.push(...conferirCenario(sug.cenario, sug.paleta));
    if (CENARIOS[sug.cenario]) v.info.push(`Cenário do avatar: ${sug.cenario} (${CENARIOS[sug.cenario].nome}).`);
  }
  // sem erro: as falas das 4 cenas num .txt leve, para copiar no HeyGen sem abrir o roteiro inteiro
  if (v.ok && gravarFalas) {
    try {
      const r = lerRoteiro(texto);
      fs.writeFileSync(path.join(path.dirname(arq), ARQ_FALAS_HEYGEN), falasParaHeygen(r, sug.cenario), 'utf8');
      v.info.push(`Falas para o HeyGen: ${ARQ_FALAS_HEYGEN} na pasta do vídeo.`);
    } catch { /* sem cenas legíveis: sem arquivo */ }
  }
  const txt = textoDaVerificacao(v, path.basename(arq));
  log(txt);
  return { ...v, texto: txt };
}

export function preparar(base, nome, { log = console.log, raiz = path.join(AQUI, '..', 'projetos'), historico, falas, verificarAntes = true } = {}) {
  // histórico de paletas do canal; com outra pasta de projetos (testes), fica nela
  historico ??= path.resolve(raiz) === path.resolve(AQUI, '..', 'projetos') ? ARQ_PALETAS() : path.join(raiz, 'paletas-usadas.json');
  falas ??= path.resolve(raiz) === path.resolve(AQUI, '..', 'projetos') ? FALAS_PADRAO() : path.join(raiz, PASTA_FALAS);
  const pb = path.resolve(base);
  const script = acharScript(pb);
  if (!script) throw new Error(`Não achei o script (script.txt) em ${pb}.`);
  const texto = fs.readFileSync(path.join(pb, script), 'utf8'), r = lerRoteiro(texto);
  // o roteiro é conferido antes de tudo: com erro, nada sai da pasta base (corrija e rode de novo)
  const ver = verificarAntes ? verificar(path.join(pb, script), { log: () => {} }) : null;
  if (ver && !ver.ok) { log(ver.texto); throw new Error(`O roteiro tem ${ver.erros.length} erro(s) (acima). Corrija ${script} na pasta base e rode de novo; nada foi movido.`); }
  if (ver?.avisos.length) log(`Roteiro conferido: ${ver.avisos.length} aviso(s) (lista em verificacao-roteiro.txt na pasta do vídeo).`);
  nome = tagDoVideo(nome || r.titulo || 'video');
  const dest = path.join(raiz, nome);
  if (fs.existsSync(dest) && fs.readdirSync(dest).length) throw new Error(`projetos/${nome} já existe. Escolha outro nome ou arquive/apague o anterior.`);
  const todosVideos = listar(pb, /\.(mp4|mov|webm)$/i);
  const videos = todosVideos.map(f => ({ f, n: Number(/cena\s*[-_]?\s*0*(\d+)/i.exec(f)?.[1]) })).filter(v => v.n);
  // vídeo único (um arquivo só, sem "cenaN" no nome, script com várias cenas): vai inteiro para o projeto e o transcrever divide
  const unico = !videos.length && todosVideos.length === 1 && r.cenas.length > 1 ? todosVideos[0] : null;
  const primeiro = unico ?? videos.sort((a, b) => a.n - b.n)[0]?.f;
  const cor = primeiro ? corMediaDoVideo(path.join(pb, primeiro)) : null, tom = cor ? tomDaCor(cor) : 'neutro';
  // paleta: a pedida pelo roteiro (escolhida pelo clima, junto com o cenário do avatar); sem ela, a escolha automática
  const hist = lerHistoricoPaletas(historico), sugerida = lerSugestoes(texto).paleta;
  let paleta = escolherPaleta(tom, hist), motivo = `cenário ${tom}`;
  if (sugerida && PALETAS[sugerida]) { paleta = sugerida; motivo = 'sugerida pelo roteiro'; }
  else if (sugerida) motivo += ` (a sugerida "${sugerida}" não existe)`;
  // trilha: a pedida pelo roteiro ("**Trilha:**"), se existir em canal/trilhas; senão fica a do TRILHA-ATUAL.txt
  const trilhaPedida = lerSugestoes(texto).trilha, trilhaAchada = trilhaPedida ? acharTrilha(path.join(CANAL, 'trilhas'), trilhaPedida) : null;
  fs.mkdirSync(dest, { recursive: true });
  if (ver) fs.writeFileSync(path.join(dest, 'verificacao-roteiro.txt'), ver.texto, 'utf8');
  // pasta das mídias do TikTok, já com o modelo do .txt (o modelo fica em canal/; o resto o usuário põe à mão)
  fs.mkdirSync(path.join(dest, 'tiktok'), { recursive: true });
  if (fs.existsSync(MODELO_TIKTOK)) fs.copyFileSync(MODELO_TIKTOK, path.join(dest, 'tiktok', '_MODELO-de-legenda.txt'));
  // carrossel do roteiro: o prompt para o Canva e o texto do post; as imagens do Canva vão em tiktok/carrossel/
  const carr = tt.lerCarrossel(texto);
  if (carr) {
    fs.mkdirSync(path.join(dest, 'tiktok', tt.PASTA_CARROSSEL), { recursive: true });
    if (carr.prompt) fs.writeFileSync(path.join(dest, 'tiktok', '_prompt-carrossel-canva.txt'),
      `Cole no Canva o texto abaixo. Baixe as imagens (01, 02, 03...) dentro da pasta tiktok\\${tt.PASTA_CARROSSEL}.\n\n${tt.comMarca(carr.prompt)}\n`, 'utf8');
    if (carr.titulo || carr.descricao) fs.writeFileSync(path.join(dest, 'tiktok', `${tt.PASTA_CARROSSEL}.txt`), tt.textoDoCarrossel(carr), 'utf8');
  }
  // capa já pronta na base (capa/thumbnail/miniatura .png/.jpg/.webp): vira capa.jpg 1280x720 até 2 MB (limite do YouTube);
  // o arquivo original vai junto para a pasta do vídeo (capa-original.*)
  const arqCapa = listar(pb, /^(capa|thumbnail|miniatura)[^.]*\.(png|jpe?g|webp)$/i)[0];
  if (arqCapa) {
    const orig = path.join(dest, `capa-original${path.extname(arqCapa).toLowerCase()}`);
    fs.renameSync(path.join(pb, arqCapa), orig);
    const capaJpg = path.join(dest, 'capa.jpg');
    for (const q of [2, 4, 7]) {
      const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', orig, '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720', '-q:v', String(q), capaJpg], { encoding: 'utf8' });
      if (x.status !== 0) { log(`  ! capa: o ffmpeg não converteu ${arqCapa} (${(x.stderr || '').trim().slice(0, 150)}); salve capa.jpg à mão.`); break; }
      if (fs.statSync(capaJpg).size <= 2 * 1024 * 1024) { log(`  Capa: ${arqCapa} → capa.jpg (1280×720, ${(fs.statSync(capaJpg).size / 1024).toFixed(0)} KB)`); break; }
    }
  }
  // capa do YouTube: o prompt para a IA de imagem; a imagem gerada vira capa.jpg nesta pasta (o publicar envia como miniatura)
  const capa = yt.lerCapa(texto);
  if (capa) {
    const repete = yt.repeticoesDaCapa(r.titulo, capa.linhas);
    const avisosCapa = [...capa.avisos, ...(repete.length ? [`A capa repete palavra(s) do título (${repete.join(', ')}): a capa deve completar o título, não repetir.`] : [])];
    fs.writeFileSync(path.join(dest, 'capa-prompt.txt'), [
      'CAPA DO YOUTUBE',
      'Cole o prompt abaixo no Leonardo AI / Midjourney (formato 16:9). Salve a imagem escolhida nesta pasta como capa.jpg',
      '(1280x720, até 2 MB): a opção 18 envia como miniatura do vídeo completo.',
      'Antes de salvar, confira as letras e os acentos na imagem (a IA às vezes erra, ex.: "Génesis" em vez de "Gênesis").', '',
      `Título do vídeo: ${r.titulo ?? '(sem "Título Sugerido" no roteiro)'}`,
      `Texto da capa:   ${capa.linhas.join(' / ') || '(faltando)'}`,
      ...(capa.cor ? [`Cor dominante:   ${capa.cor}`] : []),
      ...avisosCapa.map(a => `ATENÇÃO: ${a}`), '',
      'PROMPT:', capa.prompt ?? '(o roteiro não trouxe o prompt da capa)', '',
    ].join('\n'), 'utf8');
    for (const a of avisosCapa) log(`  ! capa: ${a}`);
  }
  for (const c of r.cenas) {
    const dir = path.join(dest, `cena${c.n}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(path.join(dest, 'imagens', `cena${c.n}`), { recursive: true });
    if (c.fala) fs.writeFileSync(path.join(dir, 'fala.txt'), c.fala + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'insercao.json'), JSON.stringify({ cena: c.n, video: c.titulo, formato_imagem: '1:1 centralizada, zona segura para recorte 16:9 e 9:16',
      insercoes: c.imagens.map(({ numero, ...i }) => i) }, null, 1) + '\n', 'utf8');
    const v = videos.find(x => x.n === c.n);
    if (v) fs.renameSync(path.join(pb, v.f), path.join(dir, 'avatar.mp4'));
    escreverFolha(path.join(dir, 'folha-mestre.json'), { folhaMestre: '0.1', projeto: `${nome}-cena${c.n}`, perfil: 'diadia-v2',
      fonte: { video: 'avatar.mp4', transcricao: 'transcricao.json' }, paleta, ...(trilhaAchada?.arquivo ? { trilha: { canal: trilhaAchada.arquivo } } : {}),
      legenda: {}, assets: {}, saidas: [{ id: 'completo', formato: '16:9' }], eventos: [] });
    log(`  cena${c.n}: ${c.titulo} · fala ${c.fala ? c.fala.split(/\s+/).length + ' palavras' : 'FALTANDO'} · ${c.imagens.length} imagem(ns) · vídeo ${v ? v.f : unico ? '(do vídeo único)' : 'FALTANDO (ponha cena' + c.n + '.mp4 na base e mova para ' + `cena${c.n}/avatar.mp4)`}`);
  }
  if (unico) { fs.renameSync(path.join(pb, unico), path.join(dest, VIDEO_UNICO)); log(`  Vídeo único: ${unico} → ${VIDEO_UNICO} (o transcrever divide nas ${r.cenas.length} cenas, cortando nas pausas da fala)`); }
  fs.renameSync(path.join(pb, script), path.join(dest, 'roteiro.md'));
  for (const f of [ARQ_CRIADORA, ARQ_REVISAO, ARQ_FALAS_HEYGEN])   // o texto original da Criadora, a revisão e as falas vão junto
    if (fs.existsSync(path.join(pb, f))) fs.renameSync(path.join(pb, f), path.join(dest, f));
  registrarPaleta(nome, paleta, historico);
  fs.mkdirSync(falas, { recursive: true });   // a fala fica guardada para a checagem de repetição dos próximos vídeos
  fs.writeFileSync(path.join(falas, `${nome}.txt`), r.cenas.map(c => c.fala ?? '').join('\n'), 'utf8');
  log(trilhaAchada?.arquivo ? `  Trilha: ${trilhaAchada.arquivo} (pedida pelo roteiro)` : trilhaAchada ? `  ! Trilha do roteiro: ${trilhaAchada.erro}; vai a de canal/trilhas/${ARQ_TRILHA_ATUAL}.`
    : `  Trilha: a de canal/trilhas/${ARQ_TRILHA_ATUAL} (o roteiro não pediu outra)`);
  log(`  Paleta: ${paleta} (${PALETAS[paleta].nome}) · ${motivo}${cor ? ` (cor média ${cor.join(',')})` : ''} · troque com: cli.js paleta projetos/${nome} <nome>`);
  for (const a of r.avisos) log('  ! ' + a);
  const sobrou = fs.readdirSync(pb);
  log(`\nProjeto criado: projetos/${nome}${sobrou.length ? ` · ficou na base: ${sobrou.join(', ')}` : ' · a base ficou vazia'}`);
  return { nome, dest, roteiro: r };
}

// Prepara os projetos da base (um, vários ou o escolhido pelo nome). Um que falhe não impede os outros.
// A subpasta que ficar vazia depois de preparada é apagada.
export function prepararBase(base, nome, { log = console.log, ...opcoes } = {}) {
  const lista = escolherDaBase(base, nome);
  if (!lista.length) throw new Error(nome ? `Não achei "${nome}" na pasta base (nem uma subpasta com esse nome, nem um roteiro solto).` : `Não achei roteiro na pasta base ${path.resolve(base)}.`);
  if (lista.length > 1) log(`Pasta base: ${lista.length} projetos (${lista.map(x => x.nome ?? '(arquivos soltos)').join(', ')}).`);
  const feitos = [], falhas = [];
  for (const x of lista) {
    if (lista.length > 1) log(`\n##### ${x.nome ?? '(arquivos soltos)'} #####`);
    try {
      feitos.push(preparar(x.dir, x.nome, { log, ...opcoes }));
      if (x.dir !== path.resolve(base) && !fs.readdirSync(x.dir).length) fs.rmdirSync(x.dir);
    } catch (e) { falhas.push({ nome: x.nome ?? '(arquivos soltos)', erro: e.message }); log(`✗ ${x.nome ?? '(arquivos soltos)'}: ${e.message}`); }
  }
  if (lista.length > 1) log(`\nPreparados: ${feitos.map(f => f.nome).join(', ') || 'nenhum'}${falhas.length ? ` · com problema (ficaram na base): ${falhas.map(f => f.nome).join(', ')}` : ''}.`);
  if (!feitos.length) throw new Error(falhas.length === 1 ? falhas[0].erro : 'Nenhum projeto foi preparado (veja acima).');
  return { feitos, falhas };
}

// ---------------- Paletas ----------------
const ARQ_PALETAS = () => path.join(CANAL, 'paletas-usadas.json');
function lerHistoricoPaletas(arq = ARQ_PALETAS()) { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return []; } }
function registrarPaleta(video, paleta, arq = ARQ_PALETAS()) {
  const h = lerHistoricoPaletas(arq).filter(x => x.video !== video);
  h.push({ video, paleta, data: new Date().toISOString().slice(0, 10) });
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, JSON.stringify(h, null, 1) + '\n', 'utf8');
}
// cor média [r, g, b] de um quadro a 25% do vídeo (null se o ffmpeg não conseguir)
function corMediaDoVideo(arq) {
  const d = duracaoPorFfprobe(arq) ?? 4;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-ss', String(d / 4), '-i', arq, '-frames:v', '1', '-vf', 'scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1024 });
  return r.status === 0 && r.stdout?.length >= 3 ? [...r.stdout.subarray(0, 3)] : null;
}
// paleta <video> [nome]: sem nome lista a biblioteca; com nome troca em todas as cenas (rode gerar depois).
function trocarPaleta(video, nome) {
  const cenas = cenasDe(video), base = path.basename(path.resolve(video)), atual = lerHistoricoPaletas().find(h => h.video === base)?.paleta;
  if (!nome) {
    console.log(`Paletas (atual de ${base}: ${atual ?? 'nenhuma registrada'}):`);
    for (const [k, p] of Object.entries(PALETAS)) console.log(`  ${k.padEnd(14)} ${p.nome.padEnd(24)} acento ${p.acento} · fundo ${p.fundo} · combina com cenário ${p.tons.join('/')}`);
    console.log('Últimos vídeos: ' + lerHistoricoPaletas().slice(-5).map(h => `${h.video}=${h.paleta}`).join(', '));
    return;
  }
  if (!PALETAS[nome]) throw new Error(`Paleta "${nome}" não existe (use: ${Object.keys(PALETAS).join(', ')}).`);
  if (!cenas.length) throw new Error(`Nenhuma cena em ${video}.`);
  for (const c of cenas) {
    const arq = path.join(c, 'folha-mestre.json'), f = lerJson(arq, 'a Folha Mestre');
    escreverFolha(arq, { ...f, paleta: nome });
  }
  registrarPaleta(base, nome);
  console.log(`Paleta ${nome} (${PALETAS[nome].nome}) em ${cenas.length} cena(s) de ${base}. Rode gerar de novo (as saídas precisam de nova aprovação).`);
}

// transcrever: diz quando cada palavra da fala é dita (tempo por palavra) e grava cenaN/transcricao.json. Aceita uma cena ou o vídeo.
// Padrão (modo "alinhar"): alinhamento forçado do roteiro no áudio no GitHub (lib/alinhamento.js), todas as cenas ao mesmo
// tempo; se falhar, no PC (se o alinhador estiver instalado); senão Whisper da Groq (ou fal) + corretor pelo fala.txt.
// "--alinhar-pc" ou "--whisper" (ou TRANSCRICAO=... no .env) escolhem outro caminho.
export async function transcrever(alvo, { refazer = false, corrigir = false, modo = null, log = console.log, fetch } = {}) {
  const b = path.resolve(alvo), cenas = /^cena\d+$/i.test(path.basename(b)) ? [b] : cenasDe(b);
  if (!cenas.length) throw new Error(`Nenhuma cena em ${b}.`);
  const env = corrigir ? '' : lerEnv();
  const chave = corrigir ? null : { groq: lerChaveGroq(env), fal: lerChave(env), modeloGroq: /^\s*GROQ_MODELO\s*=\s*(\S+)/m.exec(env)?.[1] };
  const m = corrigir ? null : (modo ?? modoDeTranscricao(env));
  const semWhisper = !corrigir && !chave.groq && !chave.fal;
  if (m === 'whisper' && semWhisper) throw new Error('Falta a chave da Groq (GROQ_API_KEY) ou do fal.ai (FAL_KEY) no arquivo .env.');
  if (m === 'alinhar-pc' && !pythonDoAlinhador()) log('! O alinhador do PC não está instalado (rode instalar\\instalar-alinhador.cmd uma vez); vou de Whisper.');
  const video = /^cena\d+$/i.test(path.basename(b)) ? path.dirname(b) : b;
  if (fs.existsSync(path.join(video, VIDEO_UNICO)) && cenasDe(video).some(c => !fs.existsSync(path.join(c, 'avatar.mp4'))))
    await dividirVideoUnico(video, { chave, fetch, log });
  const lerFala = (c) => fs.existsSync(path.join(c, 'fala.txt')) ? fs.readFileSync(path.join(c, 'fala.txt'), 'utf8') : null;
  // alinhamento no GitHub: todas as cenas que precisam, num envio só
  let doGithub = {};
  if (m === 'alinhar') {
    const itens = cenas.filter(c => (refazer || !fs.existsSync(path.join(c, 'transcricao.json'))) && fs.existsSync(path.join(c, 'avatar.mp4')) && lerFala(c))
      .map(c => ({ nome: path.basename(c), video: path.join(c, 'avatar.mp4'), fala: path.join(c, 'fala.txt') }));
    if (itens.length) {
      log(`Alinhando o roteiro no áudio no GitHub (${itens.map(i => i.nome).join(', ')})...`);
      try { doGithub = await alinharNoGithub(itens, { prefixo: path.basename(video), log }); }
      catch (e) { log(`  ! o alinhamento no GitHub falhou: ${e.message}`); }
    }
  }
  for (const c of cenas) {
    const nomeC = path.basename(c), arq = path.join(c, 'transcricao.json');
    const fala = lerFala(c);
    const fim = fs.existsSync(path.join(c, 'avatar.mp4')) ? duracaoPorFfprobe(path.join(c, 'avatar.mp4')) : null;
    if (corrigir) {                                     // só refaz a correção pelo script, com o já salvo (sem custo): o alinhamento, se houver
      const alinhada = path.join(c, 'transcricao-alinhada.json');
      if (fs.existsSync(alinhada)) { gravarTranscricao(c, JSON.parse(fs.readFileSync(alinhada, 'utf8')).words, fala, fim, log, 'alinhamento'); continue; }
      const bruto = path.join(c, 'transcricao-whisper.json');
      if (!fs.existsSync(bruto)) { log(`${nomeC}: sem transcricao-whisper.json; pulei.`); continue; }
      gravarTranscricao(c, JSON.parse(fs.readFileSync(bruto, 'utf8')).words, fala, fim, log);
      continue;
    }
    if (fs.existsSync(arq) && !refazer) { log(`${nomeC}: já tem transcricao.json (use --refazer para refazer ou --corrigir para só corrigir de novo).`); continue; }
    if (!fs.existsSync(path.join(c, 'avatar.mp4'))) { log(`${nomeC}: sem avatar.mp4; pulei.`); continue; }
    const guardarAlinhada = (words) => {
      fs.writeFileSync(path.join(c, 'transcricao-alinhada.json'), JSON.stringify({ words }), 'utf8');
      gravarTranscricao(c, words, fala, fim, log, 'alinhamento');
    };
    if (doGithub[nomeC]) { log(`${nomeC}: alinhada no GitHub.`); guardarAlinhada(doGithub[nomeC]); continue; }
    if ((m === 'alinhar' || m === 'alinhar-pc') && fala && pythonDoAlinhador()) {
      log(`${nomeC}: alinhando o roteiro no áudio (no PC)...`);
      try { guardarAlinhada(alinharCena(path.join(c, 'avatar.mp4'), path.join(c, 'fala.txt'), { log }).words); continue; }
      catch (e) { log(`  ! ${e.message}; vou de Whisper nesta cena.`); }
    }
    if (m !== 'whisper') log(`${nomeC}: sem alinhamento; vou de Whisper.`);
    const bruto = path.join(c, 'transcricao-whisper.json');
    if (!refazer && fs.existsSync(bruto)) { gravarTranscricao(c, JSON.parse(fs.readFileSync(bruto, 'utf8')).words, fala, fim, log); continue; }   // veio da divisão do vídeo único
    if (semWhisper) throw new Error(`${nomeC}: o alinhamento não deu certo e falta a chave da Groq (GROQ_API_KEY) ou do fal.ai (FAL_KEY) no .env para o Whisper.`);
    log(`${nomeC}: transcrevendo...`);
    const bruta = await whisperDoArquivo(path.join(c, 'avatar.mp4'), `${tagDoVideo(path.basename(path.dirname(c)))}-${nomeC}`, fala, { chave, fetch, log });
    fs.writeFileSync(bruto, JSON.stringify({ words: bruta }), 'utf8');
    gravarTranscricao(c, bruta, fala, fim, log);
  }
}

// Áudio do vídeo -> Whisper (Groq, ou fal se não houver chave da Groq; tempo por palavra) -> palavras.
// O áudio é apagado do PC no fim (e do fal, quando foi para lá).
async function whisperDoArquivo(arqVideo, nome, fala, { chave, fetch, log }) {
  const audio = path.join(path.dirname(arqVideo), `.audio-${process.pid}.mp3`);
  const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', arqVideo, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', audio], { encoding: 'utf8' });
  if (x.status !== 0) throw new Error(`ffmpeg não extraiu o áudio de ${arqVideo}: ${x.stderr}`);
  let up;
  try {
    if (chave.groq) {
      const modelo = chave.modeloGroq || GROQ_MODELO;
      log(`  enviando o áudio (${(fs.statSync(audio).size / 1e6).toFixed(1)} MB) para o Whisper da Groq (${modelo})...`);
      // o mesmo áudio em amostras (16 kHz mono) para a verificação de integridade
      const pcm = spawnSync('ffmpeg', ['-v', 'error', '-i', arqVideo, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], { maxBuffer: 1 << 30 });
      const samples = pcm.status === 0 ? new Float32Array(Uint8Array.from(pcm.stdout.subarray(0, pcm.stdout.length - (pcm.stdout.length % 4))).buffer) : null;
      if (!samples) log('  ! não consegui ler o áudio para a verificação de integridade; sigo sem ela.');
      return (await transcreverComIntegridade({ audio: fs.readFileSync(audio), nome: `${nome}.mp3`, samples, chave: chave.groq, modelo, dica: nomesDoScript(fala), fetch, log })).words;
    }
    log(`  enviando o áudio (${(fs.statSync(audio).size / 1e6).toFixed(1)} MB) para o Whisper do fal...`);
    up = await subirNoFal(fs.readFileSync(audio), `${nome}.mp3`, 'audio/mpeg', { chave: chave.fal, fetch });
    return await transcreverNoFal(up.url, { chave: chave.fal, dica: nomesDoScript(fala), fetch });
  } finally {
    fs.rmSync(audio, { force: true });
    if (up?.enviado && !(await apagarDoFal(up.url, { chave: chave.fal, fetch }))) log(`  ! não consegui apagar o áudio do fal (${up.url}); ele expira sozinho conforme a configuração da sua conta.`);
  }
}

// Vídeo único: transcreve o vídeo inteiro (uma vez), acha o começo de cada cena pela fala do script e corta no meio da pausa
// entre as cenas. Cada cena ganha avatar.mp4 (recodificado em alta qualidade: o corte fica exato) e o seu transcricao-whisper.json.
const VIDEO_UNICO = 'video-unico.mp4';
async function dividirVideoUnico(video, { chave, fetch, log }) {
  const arqV = path.join(video, VIDEO_UNICO), cenas = cenasDe(video), bruto = path.join(video, 'transcricao-whisper.json');
  const falas = cenas.map(c => fs.existsSync(path.join(c, 'fala.txt')) ? fs.readFileSync(path.join(c, 'fala.txt'), 'utf8').trim() : '');
  if (falas.some(f => !f)) throw new Error('Vídeo único: toda cena precisa do fala.txt (do script) para achar onde cortar.');
  let words;
  if (fs.existsSync(bruto)) words = JSON.parse(fs.readFileSync(bruto, 'utf8')).words;
  else {
    if (!chave) throw new Error('Vídeo único ainda não transcrito: rode transcrever sem --corrigir (precisa da GROQ_API_KEY ou da FAL_KEY).');
    log(`Vídeo único: transcrevendo o vídeo inteiro (${fmt(duracaoPorFfprobe(arqV) ?? 0)})...`);
    words = await whisperDoArquivo(arqV, tagDoVideo(path.basename(video)), falas.join(' '), { chave, fetch, log });
    fs.writeFileSync(bruto, JSON.stringify({ words }), 'utf8');
  }
  const total = duracaoPorFfprobe(arqV) ?? words.at(-1).end + 1;
  const corr = corrigirComScript(words, falas.join(' '), { fim: total }).words;
  const r = cortesDasCenas(corr, falas);
  if (r.erro) throw new Error(`Vídeo único: ${r.erro}. Confira se o vídeo segue o script.`);
  const lim = [0, ...r.cortes, total];
  log(`Vídeo único: cortes em ${r.cortes.map(fmt).join(' · ')} (no meio da pausa entre as cenas). Recodificando ${cenas.length} cenas...`);
  for (const [k, c] of cenas.entries()) {
    const ini = lim[k], fim = lim[k + 1], tmp = path.join(c, '.avatar-cortando.mp4'), t0 = Date.now();
    const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(ini), '-i', arqV, '-t', String(fim - ini), '-map', '0:v:0', '-map', '0:a:0',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', tmp], { encoding: 'utf8' });
    if (x.status !== 0) { fs.rmSync(tmp, { force: true }); throw new Error(`ffmpeg não cortou ${path.basename(c)}: ${x.stderr}`); }
    fs.renameSync(tmp, path.join(c, 'avatar.mp4'));
    fs.writeFileSync(path.join(c, 'transcricao-whisper.json'), JSON.stringify({ words: trechoDasPalavras(words, ini, fim) }), 'utf8');
    log(`  ${path.basename(c)}: ${fmt(ini)} → ${fmt(fim)} (${fmt(fim - ini)}) · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  log(`O vídeo inteiro continua em ${VIDEO_UNICO} (pode apagar depois de conferir; o arquivar guarda as cenas).`);
}

// produzir: o dia a dia num comando só, retomando de onde parou.
//   base (script + cenaN.mp4) -> preparar -> transcrever -> rascunho das folhas -> imagens por IA (custa; --sem-imagens pula)
//   -> PARA: você vê as imagens (imagens-para-ver.html); com o seu ok, --imagens-ok continua
//   -> b-roll -> gerar -> revisão no GitHub (completo e shorts; --sem-revisao pula). Para antes de aprovar: isso é com você.
export async function produzir(nome, { imagens = true, revisar = true, imagensOk = false, log = console.log, base = path.join(AQUI, '..', 'base'), raiz = path.join(AQUI, '..', 'projetos'), etapas } = {}) {
  const etapa = (t) => log(`\n=== ${t} ===`);
  const existente = nome ? path.join(raiz, tagDoVideo(nome)) : null;
  if (existente && fs.existsSync(existente)) { log(`Continuando projetos/${path.basename(existente)}.`); return produzirVideo(existente, { imagens, revisar, imagensOk, log, etapas }); }
  const lista = escolherDaBase(base, nome);
  if (!lista.length) throw new Error(nome ? `projetos/${tagDoVideo(nome)} não existe e a pasta base não tem esse roteiro.` : 'A pasta base não tem roteiro: indique o vídeo (produzir <nome>) para continuar um que já existe.');
  etapa('1/7 preparar');
  const { feitos, falhas } = prepararBase(base, nome, { log, raiz });
  const res = [];
  for (const f of feitos) {
    if (feitos.length > 1) log(`\n################ ${f.nome} ################`);
    try { res.push({ nome: f.nome, ...(await produzirVideo(f.dest, { imagens, revisar, imagensOk, log, etapas })) }); }
    catch (e) { log(`✗ ${f.nome}: ${e.message}`); res.push({ nome: f.nome, ok: false, erro: e.message }); }
  }
  if (feitos.length > 1 || falhas.length) {
    log('\n=== RESUMO DA PASTA BASE ===');
    for (const r of res) log(`  ${r.ok ? '✓' : '✗'} ${r.nome}${r.pausa ? ' — esperando você ver as imagens' : r.ok ? '' : ` — ${r.erro ?? 'veja os relatórios acima'}`}`);
    for (const f of falhas) log(`  ✗ ${f.nome} — não foi preparado: ${f.erro}`);
  }
  if (res.some(r => !r.ok) || falhas.length) process.exitCode = 1;
  return res.length === 1 && !falhas.length ? res[0] : { ok: res.every(r => r.ok) && !falhas.length, videos: res, falhas };
}

function situacaoDoVideo(video) {
  return situacaoDasImagens(video, cenasDe(video).filter(c => fs.existsSync(path.join(c, 'insercao.json'))).map(c => {
    const cand = candidatosDeImagem(c);
    return { nome: path.basename(c), insercoes: lerJson(path.join(c, 'insercao.json'), 'o insercao.json').insercoes ?? [], achar: (nome) => { const r = acharArquivo(nome, cand); return r ? path.resolve(c, r.rel) : null; } };
  }));
}
const jaMontado = (video) => listar(path.join(video, 'renders'), /\.mp4$/i).length > 0 || cenasDe(video).some(c => listar(path.join(c, 'renders'), /^completo.*\.mp4$/i).length > 0);
// imagens-ver: (re)faz a página das imagens (depois de gerar ou refazer uma por uma com o comando imagens)
export function verImagens(video, { log = console.log } = {}) {
  const v = path.resolve(video), sit = situacaoDoVideo(v);
  if (!sit.lista.length) throw new Error(`${path.basename(v)}: nenhuma imagem no insercao.json das cenas (indique a pasta do vídeo).`);
  const pagina = paginaDasImagens(v, sit);
  log(`${sit.lista.length - sit.falta.length} imagem(ns), ${sit.paraVer.length} para ver${sit.falta.length ? `, ${sit.falta.length} por gerar` : ''}.\nAbra: ${pagina}`);
  return { pagina, ...sit };
}

// As etapas 2 a 7 do produzir para um vídeo já preparado. "etapas" (testes) troca as que vão para fora (transcrever, revisão).
async function produzirVideo(video, { imagens = true, revisar = true, imagensOk = false, log = console.log, etapas = {} } = {}) {
  const etapa = (t) => log(`\n=== ${t} ===`);
  const { transcrever: fTranscrever = transcrever, revisao: fRevisao = revisao, imagens: fImagens = gerarImagens } = etapas;
  etapa('2/7 transcrever'); await fTranscrever(video, { log });
  etapa('3/7 rascunho das folhas'); rascunho(video, { log });
  const cenas = cenasDe(video);
  etapa('4/7 imagens');
  let novas = 0;                                                  // com --imagens-ok nada é gerado: o ok vale para as que o usuário viu
  for (const c of cenas) novas += (await fImagens(c, { sim: imagens && !imagensOk, log })).gerados.length;
  if (!imagens && !imagensOk) log('(--sem-imagens: nada foi gerado; ponha as imagens em imagens/cenaN e rode produzir de novo)');
  // o usuário vê as imagens antes de o vídeo ser montado; vídeo montado antes desta regra (sem _ok.json) segue direto
  const sit = situacaoDoVideo(video);
  if (imagensOk) { guardarOk(video, sit); paginaDasImagens(video, situacaoDoVideo(video)); }
  else if (revisar && sit.paraVer.length && (sit.temOk || novas || !jaMontado(video))) {
    const pagina = paginaDasImagens(video, sit);
    log(`\nPAUSA: ${sit.paraVer.length} imagem(ns) para você ver antes de montar o vídeo${sit.falta.length ? ` (${sit.falta.length} por gerar)` : ''}.`);
    log(`Abra: ${pagina}`);
    log('Para refazer uma: ajuste o prompt no insercao.json da cena, apague a imagem e rode produzir de novo.');
    log('Tudo certo (só com o ok do usuário): rode produzir de novo com --imagens-ok.');
    process.exitCode = 4;                                         // o projeto.cmd abre a página e pergunta
    return { ok: true, video, pausa: 'imagens', pagina };
  }
  etapa('5/7 b-roll'); for (const c of cenas) importarBroll(c, { log });
  etapa('6/7 gerar');
  const falhas = cenas.filter(c => !gerar(c, { log: () => {} }).ok);
  for (const c of cenas) log(`  ${falhas.includes(c) ? '✗' : '✓'} ${path.basename(c)}${falhas.includes(c) ? ` — veja ${path.join(path.basename(c), 'relatorio.txt')}` : ''}`);
  if (falhas.length) { log('\nCorrija as folhas com erro (relatorio.txt de cada cena) e rode produzir de novo.'); process.exitCode = 1; return { ok: false, video, erro: 'folha com erro (relatorio.txt da cena)' }; }
  if (!revisar) { log('\n(--sem-revisao) Pronto para revisão: opção 14 do projeto.cmd.'); return { ok: true, video }; }
  // padrão do canal: primeiro só as 4 cenas; shorts, partes e render final só depois que as 4 forem aprovadas
  etapa('7/7 revisão no GitHub (as 4 cenas)'); await fRevisao(video, false);
  log(`\nAssista ${path.join(path.basename(video), 'renders', `${path.basename(video)}-revisao.mp4`)}.`);
  log('Ajustes: edite a folha-mestre.json da cena e rode produzir de novo.');
  log('As 4 cenas certas: aprovar-tudo (opção 15, N). Só então: revisão dos shorts e partes (opção 14, S), aprovar (15, S) e finalizar (16).');
  return { ok: true, video };
}

// Nome da história para o selo das partes do TikTok: o "Título Sugerido" sem o " | Gênesis 22" (ou o gancho).
export function historiaDoRoteiro(texto) {
  const t = /\*\*T[íi]tulo[^*]*:\*\*\s*(.+)/i.exec(String(texto ?? ''))?.[1] ?? lerSugestoes(texto ?? '').gancho ?? '';
  return t.split('|')[0].replace(/\*\*/g, '').trim() || null;
}

// rascunho: monta os eventos e os shorts da folha de cada cena a partir da transcrição e das "Sugestões de edição" do roteiro.
// Não mexe numa folha que já tem eventos (fora os b-rolls) sem --refazer. Os b-rolls (br*) são mantidos.
export function rascunho(alvo, { refazer = false, log = console.log } = {}) {
  const b = path.resolve(alvo), umaCena = /^cena\d+$/i.test(path.basename(b));
  const video = umaCena ? path.dirname(b) : b, todas = cenasDe(video), cenas = umaCena ? [b] : todas;
  if (!cenas.length) throw new Error(`Nenhuma cena em ${b}.`);
  const roteiro = path.join(video, 'roteiro.md');
  const textoRoteiro = fs.existsSync(roteiro) ? fs.readFileSync(roteiro, 'utf8') : '';
  const sug = lerSugestoes(textoRoteiro);
  if (!fs.existsSync(roteiro)) log('! Sem roteiro.md na pasta do vídeo: rascunho só com o que dá para achar na fala.');
  else if (!sug.frases.length && !sug.shorts.length) log('! O roteiro não tem "### Sugestões de edição" no formato do PROMPT-TECNICO: sem frases de efeito nem shorts.');
  const resumo = [], falas = todas.map(c => { try { const f = lerJson(path.join(c, 'folha-mestre.json'), 'a folha'); return palavrasDaTranscricao(lerJson(path.join(c, f.fonte.transcricao), 'a transcrição')); } catch { return null; } }).filter(Boolean);
  const principal = capituloPrincipal(falas);
  const trilhaAchada = sug.trilha ? acharTrilha(path.join(CANAL, 'trilhas'), sug.trilha) : null;
  if (trilhaAchada?.erro) log(`! Trilha do roteiro: ${trilhaAchada.erro}; vai a de canal/trilhas/${ARQ_TRILHA_ATUAL}.`);
  for (const c of cenas) {
    const nomeC = path.basename(c), n = parseInt(nomeC.slice(4)), arqF = path.join(c, 'folha-mestre.json');
    const folha = lerJson(arqF, 'a Folha Mestre');
    const proprios = (folha.eventos ?? []).filter(e => !/^br\d+$/.test(e.id ?? ''));
    if (proprios.length && !refazer) { log(`${nomeC}: a folha já tem ${proprios.length} evento(s); pulei (use --refazer para trocar pelo rascunho).`); continue; }
    if (!fs.existsSync(path.join(c, folha.fonte.transcricao))) { log(`${nomeC}: sem transcrição; rode transcrever antes.`); continue; }
    const words = palavrasDaTranscricao(lerJson(path.join(c, folha.fonte.transcricao), 'a transcrição'));
    let perfil = lerJson(path.join(AQUI, 'perfis', `${folha.perfil ?? 'diadia-v2'}.json`), `o perfil "${folha.perfil}"`);
    perfil = aplicarPaleta(perfil, folha.paleta);
    const duracaoVideo = fs.existsSync(path.join(c, folha.fonte.video)) ? duracaoPorFfprobe(path.join(c, folha.fonte.video)) : null;
    const ultima = c === todas.at(-1);
    const validar = (eventos, saidas) => {
      const f = { ...folha, eventos, saidas };
      const v = validarFolha(f, { existe: (rel) => fs.existsSync(path.join(c, rel)) });
      return v.erros.length ? v.erros : montarPlano(f, words, perfil, { duracaoVideo }).erros;
    };
    const brs = (folha.eventos ?? []).filter(e => /^br\d+$/.test(e.id ?? ''));
    const r = rascunhoDaCena(words, { cena: n, ultima, sugestoes: sug, validar, base: brs, principal });
    // TikTok: a cena inteira em 9:16 como "Parte N/T" da história (o mesmo visual dos shorts)
    if (todas.length > 1) r.saidas.push({ id: `parte-${todas.indexOf(c) + 1}`, formato: '9:16', parte: { n: todas.indexOf(c) + 1, total: todas.length, historia: historiaDoRoteiro(textoRoteiro) } });
    escreverFolha(arqF, { ...folha, ...(trilhaAchada?.arquivo && folha.trilha == null ? { trilha: { canal: trilhaAchada.arquivo } } : {}), saidas: r.saidas, eventos: [...r.eventos, ...brs], transicao: fs.existsSync(path.join(video, VIDEO_UNICO))
      ? { entrada: c === todas[0], saida: false }          // vídeo único: a fala é contínua, as cenas emendam sem escurecer
      : { entrada: true, saida: !ultima } });
    const shortsC = r.saidas.filter(s => s.id.startsWith('short-'));
    const linhas = [`Rascunho ${nomeC}: ${r.eventos.length} evento(s), ${shortsC.length} short(s)${r.saidas.some(s => s.parte) ? ', 1 parte do TikTok' : ''}.`,
      ...r.eventos.map(e => `  ${e.id.padEnd(4)} ${e.tipo.padEnd(12)} ${e.tipo === 'numero' ? `${e.valor} ${e.rotulo}` : e.texto ?? e.ref ?? (e.linhas ?? e.itens)?.map(x => x.texto).join(' / ') ?? ''}  ← ${e.em ?? `${e.de} … ${e.ate}`}`),
      ...shortsC.map(s => `  ${s.id}: ${s.de} … ${s.ate}`),
      ...r.avisos.map(a => '  ! ' + a)];
    fs.writeFileSync(path.join(c, 'relatorio-rascunho.txt'), linhas.join('\n') + '\n', 'utf8');
    log(linhas.join('\n'));
    resumo.push({ cena: nomeC, eventos: r.eventos.length, shorts: shortsC.length, avisos: r.avisos });
  }
  const shortsAchados = cenas.flatMap(c => (lerJson(path.join(c, 'folha-mestre.json'), 'a folha').saidas ?? []).map(s => s.id));
  for (const s of sug.shorts) if (!shortsAchados.includes(`short-${s.nome}`) && !umaCena) log(`! Short "${s.nome}": o começo \`${s.de}\` não está na fala de nenhuma cena.`);
  return resumo;
}

function gravarTranscricao(c, bruta, fala, fim, log, origem = 'Whisper') {
  const nomeC = path.basename(c);
  let words = bruta, linhas = [`Transcrição ${nomeC}: ${bruta.length} palavras do ${origem}.`];
  if (fala) {
    const r = corrigirComScript(bruta, fala, { fim }), R = r.relatorio;
    words = r.words;
    linhas.push(`Corrigida pelo script: ${(R.taxa * 100).toFixed(0)}% iguais · ${R.corrigidas.length} grafias corrigidas · ${R.faltando.length} palavras do script inseridas · ${R.extras.length} ouvidas fora do script (descartadas).`);
    if (R.corrigidas.length) linhas.push('', 'GRAFIA CORRIGIDA:', ...R.corrigidas.map(t => '  ' + t));
    if (R.faltando.length) linhas.push('', 'NO SCRIPT, NÃO OUVIDAS (inseridas com o tempo da vizinha):', ...R.faltando.map(t => '  ' + t));
    if (R.extras.length) linhas.push('', 'OUVIDAS FORA DO SCRIPT (descartadas: o avatar lê o script; confira se não faltou nada):', ...R.extras.map(t => '  ' + t));
  } else linhas.push('Sem fala.txt: transcrição sem correção.');
  if (origem === 'alinhamento') {
    const A = conferirAlinhamento(bruta);
    if (A.suspeito) linhas.splice(1, 0, `! ${A.baixa.length} palavras (${(A.fracao * 100).toFixed(0)}%) não bateram bem com o áudio: o vídeo pode não seguir o roteiro. Confira, ou rode transcrever --refazer --whisper.`);
    if (A.baixa.length) linhas.push('', 'CONFIANÇA BAIXA NO ALINHAMENTO (o áudio pode estar diferente do roteiro aqui):', ...A.baixa.map(w => `  ${fmt(w.start)} ${w.text}`));
  }
  fs.writeFileSync(path.join(c, 'transcricao.json'), JSON.stringify({ words: words.map(({ conf, ...w }) => w) }), 'utf8');
  fs.writeFileSync(path.join(c, 'relatorio-transcricao.txt'), linhas.join('\n') + '\n', 'utf8');
  log('  ' + linhas.slice(0, 2).join('\n  '));
}

// Várias execuções do próprio cli em paralelo (renders no GitHub); cada uma com seu log em <video>/.logs.
// No máximo PARALELO (padrão 3) envios ao mesmo tempo: o GitHub renderiza tudo, mas o PC não empacota e envia 10 de uma vez.
// O limite vale só para a parte pesada no PC (recorte, empacotamento e envio): assim que o GitHub começa a renderizar
// ("Render rodando no GitHub"), a vaga fica livre para o próximo envio; os renders no GitHub correm todos ao mesmo tempo.
export const SINAL_ENVIADO = 'Render rodando no GitHub';
export async function emParalelo(video, tarefas, limite = Math.max(1, Number(process.env.PARALELO) || 3), { comando = [process.execPath, fileURLToPath(import.meta.url)], espaco = 8000 } = {}) {
  const logs = path.join(path.resolve(video), '.logs'); fs.mkdirSync(logs, { recursive: true });
  if (tarefas.length > limite) console.log(`  (${tarefas.length} envios, ${limite} por vez; os renders no GitHub seguem juntos)`);
  const fila = tarefas.map((t, k) => [t, k]), fins = [];
  // cada "trabalhador" pega o próximo da fila quando o envio anterior termina; os primeiros saem escalonados (o GitHub acha a execução pelo nome)
  const trabalhador = async (w) => { for (let item, k = w; (item = fila.shift()); k = 0) { const r = rodar(item[0], k); fins[item[1]] = r.fim; await r.enviado; } };
  await Promise.all(Array.from({ length: Math.min(limite, tarefas.length) }, (_, w) => trabalhador(w)));
  return Promise.all(fins);
  function rodar(t, k) {
    let livre; const enviado = new Promise(ok => { livre = ok; });
    const fim = new Promise(ok => setTimeout(() => {
      const arq = path.join(logs, `${t.rotulo.replace(/[\\/]/g, '-')}.log`), out = fs.openSync(arq, 'w');
      console.log(`  → ${t.rotulo}`);
      const p = spawn(comando[0], [...comando.slice(1), ...t.args], { stdio: ['ignore', 'pipe', 'pipe'] });
      // prioridade baixa: o recorte do avatar (ffmpeg) e o empacotamento herdam e não travam o PC enquanto vários rodam juntos
      try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* sem permissão: segue normal */ }
      let visto = '';
      const anota = (d) => { fs.writeSync(out, d); if (visto !== null) { visto = (visto + d.toString()).slice(-400); if (visto.includes(SINAL_ENVIADO)) { visto = null; livre(); } } };
      p.stdout.on('data', anota); p.stderr.on('data', anota);
      p.on('close', (code) => { fs.closeSync(out); livre(); const txt = fs.readFileSync(arq, 'utf8'); const erro = /ERRO:.*$/m.exec(txt)?.[0];
        console.log(`  ${code === 0 ? '✓' : '✗'} ${t.rotulo}${erro ? ` — ${erro}` : ''}`); ok({ ...t, ok: code === 0, log: arq }); });
    }, k * espaco));
    return { enviado, fim };
  }
}

// Padrão do canal: shorts e partes só depois que as cenas (completo) estiverem todas aprovadas.
function exigirCenasAprovadas(video) {
  const lista = saidasDoVideo(video, false);
  const faltam = lista.filter(x => { try { exigirAprovada(x.cena, x.saida); return false; } catch { return true; } });
  if (!lista.length || faltam.length) throw new Error(`Primeiro aprove as cenas (opção 15, sem shorts): ${faltam.length ? `faltam ${faltam.map(x => path.basename(x.cena)).join(', ')}` : 'nenhuma cena gerada'}. Os shorts e as partes vêm depois.`);
}

function saidasDoVideo(video, shorts) {
  return cenasDe(video).flatMap(c => listarDirs(path.join(c, 'saida')).filter(s => shorts ? /^(short|parte)-/i.test(s) : s === 'completo').map(s => ({ cena: c, saida: s })));
}

// revisao: renderiza no GitHub, em RASCUNHO e sem aprovação, as saídas de todas as cenas e (completo) junta num vídeo de revisão.
export async function revisao(video, shorts = false) {
  if (shorts) exigirCenasAprovadas(video);
  const lista = saidasDoVideo(video, shorts);
  if (!lista.length) throw new Error(`Nenhuma saída ${shorts ? 'short-*' : '"completo"'} gerada nas cenas de ${video}. Rode gerar nas cenas primeiro.`);
  console.log(`Rascunhos de revisão no GitHub (${lista.length}, em paralelo):`);
  const r = await emParalelo(video, lista.map(x => ({ rotulo: `${path.basename(x.cena)}/${x.saida}`, args: ['render-remoto', x.cena, x.saida, '--rascunho'] })));
  if (r.some(x => !x.ok)) throw new Error('Algum rascunho falhou (veja o log em .logs). Os que deram certo estão em cenaN/renders.');
  if (shorts) return console.log('\nShorts e partes do TikTok de revisão: cenaN/renders/short-*-rascunho.mp4 e parte-*-rascunho.mp4');
  const juntado = juntarCenas(video, 'completo', true), dest = path.join(path.dirname(juntado), `${path.basename(path.resolve(video))}-revisao.mp4`);
  fs.rmSync(dest, { force: true }); fs.renameSync(juntado, dest);
  console.log(`\nVídeo de revisão: ${dest}`);
}

// aprovar-tudo: aprova de uma vez as saídas completo (ou os shorts) de todas as cenas. Quem roda é VOCÊ, depois de revisar.
function aprovarTudo(video, shorts) {
  if (shorts) exigirCenasAprovadas(video);
  const lista = saidasDoVideo(video, shorts);
  if (!lista.length) throw new Error('Nada para aprovar.');
  for (const x of lista) { const dir = path.join(x.cena, 'saida', x.saida); fs.writeFileSync(path.join(dir, 'aprovado.sha256'), hash(path.join(dir, 'index.html'))); console.log(`  ✓ ${path.basename(x.cena)}/${x.saida} aprovada`); }
}

// finalizar: render FINAL (só aprovadas) de todas as cenas no GitHub, em paralelo; junta o completo e apaga os rascunhos de revisão.
export async function finalizar(video, shorts = false) {
  const lista = saidasDoVideo(video, shorts);
  const faltam = lista.filter(x => { try { exigirAprovada(x.cena, x.saida); return false; } catch { return true; } });
  if (!lista.length) throw new Error('Nenhuma saída gerada.');
  if (faltam.length) throw new Error(`Ainda não aprovadas (ou mudaram depois): ${faltam.map(x => `${path.basename(x.cena)}/${x.saida}`).join(', ')}.`);
  // rodar de novo depois de uma falha: pula o que já tem o MP4 final feito depois da aprovação
  const prontas = lista.filter(x => { const mp4 = path.join(x.cena, 'renders', `${x.saida}.mp4`), ap = path.join(x.cena, 'saida', x.saida, 'aprovado.sha256');
    return fs.existsSync(mp4) && fs.statSync(mp4).mtimeMs > fs.statSync(ap).mtimeMs; });
  for (const x of prontas) console.log(`  = ${path.basename(x.cena)}/${x.saida} já está pronta (renders/${x.saida}.mp4)`);
  const pendentes = lista.filter(x => !prontas.includes(x));
  console.log(`Render final no GitHub (${pendentes.length}, em paralelo):`);
  const r = await emParalelo(video, pendentes.map(x => ({ rotulo: `${path.basename(x.cena)}/${x.saida}`, args: ['render-remoto', x.cena, x.saida] })));
  if (r.some(x => !x.ok)) throw new Error('Algum render falhou (veja o log em .logs). Rode finalizar de novo depois de corrigir.');
  if (!shorts) {
    juntarCenas(video, 'completo', false);
    for (const c of cenasDe(video)) fs.rmSync(path.join(c, 'renders', 'completo-rascunho.mp4'), { force: true });
    fs.rmSync(path.join(path.resolve(video), 'renders', `${path.basename(path.resolve(video))}-revisao.mp4`), { force: true });
    console.log('Rascunhos de revisão apagados.');
  }
  fs.rmSync(path.join(path.resolve(video), '.logs'), { recursive: true, force: true });
  // legendas do TikTok prontas para copiar (partes + carrossel), sem precisar da opção 20
  const base = path.resolve(video), rot = path.join(base, 'roteiro.md');
  const leg = tt.gravarLegendas(base, { config: tt.lerConfigTiktok(lerEnv()), textoRoteiro: fs.existsSync(rot) ? fs.readFileSync(rot, 'utf8') : '' });
  if (leg && shorts) console.log(`Legendas do TikTok prontas para copiar: ${leg}`);
}

// ---------------- YouTube ----------------
const ARQ_ENV = path.join(AQUI, '..', '.env');

// youtube-login: autoriza o canal uma vez (abre o navegador) e guarda o refresh token no .env.
// Aceita o JSON da credencial baixado do Google Cloud (ou acha um client_secret*.json na pasta fase1).
async function youtubeLogin(arqCredencial) {
  let env = lerEnv(), cfg = yt.lerConfigYoutube(env);
  const achado = arqCredencial ?? listar(path.join(AQUI, '..'), /^client_secret.*\.json$/i).map(f => path.join(AQUI, '..', f))[0];
  if (achado) {
    const c = yt.lerClientSecret(fs.readFileSync(achado, 'utf8'));
    env = yt.gravarNoEnv(env, { YT_CLIENT_ID: c.clientId, YT_CLIENT_SECRET: c.clientSecret }); fs.writeFileSync(ARQ_ENV, env);
    cfg = yt.lerConfigYoutube(env);
    console.log(`Credencial lida de ${path.basename(achado)} e guardada no .env. Pode apagar esse arquivo JSON.`);
  }
  if (!cfg.clientId || !cfg.clientSecret) throw new Error('Falta a credencial do Google: baixe o JSON do "ID do cliente OAuth" (app para computador) para a pasta fase1 e rode de novo. Passo a passo no documentos/LEIA-ME.md, seção YouTube.');
  const { verificador, desafio, estado } = yt.novoPkce();
  const srv = await yt.receberCodigo(estado);
  const url = yt.urlDeAutorizacao({ clientId: cfg.clientId, redirect: srv.redirect, estado, desafio });
  console.log('Abrindo o navegador. Entre na conta DO CANAL e clique em Permitir.');
  console.log('Se aparecer "O Google não verificou este app": Avançado → Acessar (não seguro). É o seu próprio app.');
  console.log(`Se o navegador não abrir, copie este endereço:\n${url}\n`);
  if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref();
  const codigo = await srv.codigo;
  const t = await yt.trocarCodigo({ clientId: cfg.clientId, clientSecret: cfg.clientSecret, codigo, redirect: srv.redirect, verificador });
  fs.writeFileSync(ARQ_ENV, yt.gravarNoEnv(lerEnv(), { YT_REFRESH_TOKEN: t.refreshToken }));
  const canal = await yt.canalAutorizado(yt.sessao({ ...cfg, refreshToken: t.refreshToken })).catch(() => null);
  console.log(canal ? `Pronto: autorizado o canal "${canal.titulo}". Confira se é o Diálogo Diário.` : 'Pronto: autorização guardada no .env.');
}

// publicar: envia o completo e os shorts finais ao YouTube (privado, ou agendado com --agendar [--dia AAAA-MM-DD]).
async function publicar(video, args) {
  const base = path.resolve(video), val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  if (!fs.existsSync(base)) throw new Error(`Pasta não encontrada: ${base}`);
  const roteiroArq = path.join(base, 'roteiro.md'), texto = fs.existsSync(roteiroArq) ? fs.readFileSync(roteiroArq, 'utf8') : '';
  if (!texto) console.log('! Sem roteiro.md na pasta do vídeo: título e descrição padrão.');
  let roteiro = {};
  try { if (texto) roteiro = lerRoteiro(texto); } catch { roteiro = { titulo: /\*\*T[íi]tulo[^*]*:\*\*\s*(.+)/i.exec(texto)?.[1]?.trim() }; }   // sem cenas: só o título
  const priv = args.includes('--publico') ? 'public' : args.includes('--nao-listado') ? 'unlisted' : args.includes('--privado') ? 'private' : null;
  const agendar = args.includes('--agendar') || val('--dia') ? { dia: yt.lerDia(val('--dia')) } : null;
  const r = await yt.publicarVideo(base, { config: yt.lerConfigYoutube(lerEnv()), sim: args.includes('--sim'), agendar, privacidade: priv,
    so: args.includes('--so-video') ? 'video' : args.includes('--so-shorts') ? 'shorts' : null, roteiro, textoRoteiro: texto, duracao: duracaoPorFfprobe });
  if (args.includes('--sim') && !r.plano) process.exitCode = 3;          // nada a enviar: o projeto.cmd não pergunta nada
  if (!args.includes('--sim') && r.enviados?.length) console.log(`\n${r.enviados.length} enviado(s). Registro em ${path.join(base, 'publicado.json')}.\nConfira no YouTube Studio: https://studio.youtube.com (aba Conteúdo).`);
}

// ---------------- TikTok ----------------
// tiktok-login: autoriza a conta do TikTok uma vez (abre o navegador) e guarda o refresh token no .env.
async function tiktokLogin() {
  const cfg = tt.lerConfigTiktok(lerEnv());
  if (!cfg.clientKey || !cfg.clientSecret) throw new Error('Falta TT_CLIENT_KEY e TT_CLIENT_SECRET no .env (copie do portal developers.tiktok.com → seu app). Passo a passo no documentos/LEIA-ME.md, seção TikTok.');
  const { verificador, desafio, estado } = tt.novoPkceTiktok();
  const srv = await yt.receberCodigo(estado, { porta: cfg.porta, caminho: tt.CAMINHO_RETORNO, servico: 'TikTok', pronto: 'Pronto! O programa já pode mandar rascunhos ao TikTok. Pode fechar esta aba.' })
    .catch(e => { throw new Error(e.code === 'EADDRINUSE' ? `A porta ${cfg.porta} está ocupada: feche o outro programa ou mude TT_PORTA no .env (e o endereço de retorno no app do TikTok).` : e.message); });
  const url = tt.urlDeAutorizacaoTiktok({ clientKey: cfg.clientKey, redirect: srv.redirect, estado, desafio });
  console.log('Abrindo o navegador. Entre na conta do TikTok DO CANAL e clique em Autorizar.');
  console.log(`(O endereço de retorno cadastrado no app do TikTok tem de ser exatamente: ${srv.redirect})`);
  console.log(`Se o navegador não abrir, copie este endereço:\n${url}\n`);
  if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref();
  const codigo = await srv.codigo;
  const t = await tt.trocarCodigoTiktok({ clientKey: cfg.clientKey, clientSecret: cfg.clientSecret, codigo, redirect: srv.redirect, verificador });
  fs.writeFileSync(ARQ_ENV, yt.gravarNoEnv(lerEnv(), { TT_REFRESH_TOKEN: t.refreshToken }));
  if (t.faltam.length) console.log(`! A autorização veio sem: ${t.faltam.join(', ')}. Rode de novo e deixe todas as permissões marcadas.`);
  const conta = await tt.contaAutorizada(tt.sessaoTiktok({ ...cfg, refreshToken: t.refreshToken }, { aoRenovar: guardarTokenTiktok })).catch(() => null);
  console.log(conta ? `Pronto: autorizada a conta "${conta.nome}". Confira se é a do Diálogo Diário.` : 'Pronto: autorização guardada no .env.');
}

// o TikTok troca o refresh token a cada renovação (o antigo deixa de valer): grava o novo no .env na hora
const guardarTokenTiktok = (novo) => fs.writeFileSync(ARQ_ENV, yt.gravarNoEnv(lerEnv(), { TT_REFRESH_TOKEN: novo }));

// tiktok: manda como rascunho para o app do TikTok as partes e as mídias da pasta <video>/tiktok.
// --so-partes = só as partes; --so-midias = só a pasta tiktok; --com-shorts / --so-shorts = shorts também; --sim = só mostra.
async function tiktok(video, args) {
  const base = path.resolve(video);
  if (!fs.existsSync(base)) throw new Error(`Pasta não encontrada: ${base}`);
  const roteiroArq = path.join(base, 'roteiro.md'), texto = fs.existsSync(roteiroArq) ? fs.readFileSync(roteiroArq, 'utf8') : '';
  if (!texto) console.log('! Sem roteiro.md na pasta do vídeo: a legenda usa o nome da pasta.');
  const sim = args.includes('--sim');
  const oque = args.includes('--so-partes') ? 'partes' : args.includes('--so-midias') ? 'midias' : 'tudo';
  const r = await tt.enviarAoTiktok(base, { config: tt.lerConfigTiktok(lerEnv()), sim, oque, comShorts: args.includes('--com-shorts'), soShorts: args.includes('--so-shorts'),
    textoRoteiro: texto, aoRenovar: guardarTokenTiktok });
  if (sim && !r.plano) process.exitCode = 3;                           // nada a enviar: o projeto.cmd não pergunta nada
  if (!sim && r.enviados?.length) {
    console.log(`
${r.enviados.length} rascunho(s) enviado(s). Registro em ${path.join(base, 'tiktok.json')}.`);
    console.log('No celular: abra o TikTok → notificação (ou Perfil → Rascunhos/Caixa de entrada) e poste NA ORDEM (Parte 1 primeiro).');
  }
  if (!sim) console.log(`Legendas prontas para copiar (na ordem): ${r.legendas}`);
  if (oque !== 'partes' && !fs.existsSync(path.join(base, tt.PASTA_MIDIAS))) console.log(`(Para mandar também um clipe, cartões ou um carrossel: ponha os arquivos em ${path.join(base, tt.PASTA_MIDIAS)}.)`);
}

// Comando longo: o PC não suspende nem hiberna até ele terminar (lib/acordado.js).
async function main(args) {
  const soltar = COMANDOS_LONGOS.has(args[0]) ? manterAcordado() : () => {};
  try { return await comando(args); } finally { soltar(); }
}

async function comando([cmd, projeto, saida, ...resto]) {
  if (cmd === 'gerar' && projeto) { const r = gerar(projeto); process.exitCode = r.ok ? 0 : 1; return; }
  if (cmd === 'broll' && projeto) { importarBroll(projeto); return; }
  if (cmd === 'paleta' && projeto) { trocarPaleta(projeto, saida); return; }
  if (cmd === 'preparar') {
    const alvo = path.resolve(projeto || path.join(AQUI, '..', 'base')), opc = { verificarAntes: !resto.includes('--sem-verificar') };
    // a pasta base (com subpastas de projetos ou não) vai pelo prepararBase; outra pasta qualquer, direto
    if (path.resolve(alvo) === path.resolve(AQUI, '..', 'base') || (!acharScript(alvo) && projetosDaBase(alvo).length)) { prepararBase(alvo, saida, opc); return; }
    preparar(alvo, saida, opc); return;
  }
  if (cmd === 'verificar') { const v = verificar(projeto); process.exitCode = v.ok ? 0 : 1; return; }
  if (cmd === 'repeticao' && projeto) { conferirRepeticao(projeto); return; }
  if (cmd === 'produzir') { const a = [projeto, saida, ...resto].filter(x => x != null); return produzir(a.find(x => !x.startsWith('--')), { imagens: !a.includes('--sem-imagens'), revisar: !a.includes('--sem-revisao'), imagensOk: a.includes('--imagens-ok') }); }
  if (cmd === 'rascunho' && projeto) { rascunho(projeto, { refazer: [saida, ...resto].includes('--refazer') }); return; }
  if (cmd === 'transcrever' && projeto) return transcrever(projeto, { refazer: [saida, ...resto].includes('--refazer'), corrigir: [saida, ...resto].includes('--corrigir'), modo: modoDeTranscricao(lerEnv(), [saida, ...resto]) });
  if (cmd === 'revisao' && projeto) return revisao(projeto, [saida, ...resto].includes('--shorts'));
  if (cmd === 'aprovar-tudo' && projeto) return aprovarTudo(projeto, [saida, ...resto].includes('--shorts'));
  if (cmd === 'finalizar' && projeto) return finalizar(projeto, [saida, ...resto].includes('--shorts'));
  if (cmd === 'publicar' && projeto) return publicar(projeto, [saida, ...resto].filter(x => x != null));
  if (cmd === 'youtube-login') return youtubeLogin(projeto);
  if (cmd === 'tiktok' && projeto) return tiktok(projeto, [saida, ...resto].filter(x => x != null));
  if (cmd === 'tiktok-login') return tiktokLogin();
  if (cmd === 'arquivar' && projeto) return arquivar(projeto, [saida, ...resto].includes('--apagar'));
  if (cmd === 'imagens-ver' && projeto) { verImagens(projeto); return; }
  if (cmd === 'imagens' && projeto) {
    const a = [saida, ...resto].filter(x => x != null), val = (f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
    const r = await gerarImagens(projeto, { sim: a.includes('--sim'), opcoes: val('--opcoes'), modelo: val('--modelo') });
    if (!a.includes('--sim') && !r.plano?.faltam.length) process.exitCode = 3;      // nada a gerar: o projeto.cmd não pergunta nada
    return;
  }
  if (['preview', 'aprovar', 'render', 'render-remoto', 'baixar'].includes(cmd) && !(saida ?? '').startsWith('--')) saida = path.basename(pastaSaida(projeto, saida));   // nome exato (aceita vazio com uma saída só)
  else if (['render', 'render-remoto'].includes(cmd)) { resto.unshift(saida); saida = path.basename(pastaSaida(projeto, '')); }
  if (cmd === 'preview') { const dir = pastaSaida(projeto, saida); await npx(['lint'], dir).catch(e => console.warn('Lint:', e.message)); return npx(['preview'], dir); }
  if (cmd === 'aprovar') {
    const dir = pastaSaida(projeto, saida); fs.writeFileSync(path.join(dir, 'aprovado.sha256'), hash(path.join(dir, 'index.html')));
    return console.log(`Saída "${path.basename(dir)}" aprovada. O render vai usar exatamente esta composição.`);
  }
  if (cmd === 'render-remoto') return renderRemoto(projeto, saida, resto.includes('--rascunho'));
  if (cmd === 'baixar' && resto[0]) {                               // recupera o MP4 de um render remoto que terminou mas não baixou
    baixarRender(resto[0], saida, path.join(path.resolve(projeto), 'renders'));
    console.log(`MP4 em ${path.join(path.resolve(projeto), 'renders')}`);
    apagarDoGithub(resto[0]);
    return;
  }
  if (cmd === 'juntar') return juntarCenas(projeto, saida && !saida.startsWith('--') ? saida : 'completo', [saida, ...resto].includes('--rascunho'));
  if (cmd === 'render') {
    const dir = exigirAprovada(projeto, saida, resto.includes('--rascunho'));
    const out = path.join(path.resolve(projeto), 'renders', `${saida}${resto.includes('--rascunho') ? '-rascunho' : ''}.mp4`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    aplicarCorte(dir);                                             // pacote do render remoto: o corte do avatar que o PC deixou para cá
    const t0 = Date.now();
    await npx(['render', '--output', out, '--fps', '30', '--quality', resto.includes('--rascunho') ? 'draft' : 'looks'], dir);
    return console.log(`MP4: ${out} · render em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  console.log('Uso:\n  node orquestrador/cli.js produzir [nome] [--sem-imagens] [--sem-revisao] [--imagens-ok]\n  node orquestrador/cli.js imagens-ver <video>\n  node orquestrador/cli.js rascunho <video|cena> [--refazer]\n  node orquestrador/cli.js gerar <projeto>\n  node orquestrador/cli.js preview <projeto> <saida>\n  node orquestrador/cli.js aprovar <projeto> <saida>\n  node orquestrador/cli.js render <projeto> <saida> [--rascunho]\n  node orquestrador/cli.js render-remoto <projeto> <saida> [--rascunho]\n  node orquestrador/cli.js juntar <pasta-do-video> [saida] [--rascunho]\n  node orquestrador/cli.js broll <cena>');
  process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(e => { console.error('ERRO:', e.message); process.exitCode = 1; });
