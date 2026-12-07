// Transcrição com tempo por palavra pelo Whisper: da Groq (grátis no plano gratuito; preferida quando há GROQ_API_KEY)
// ou do fal.ai (fal-ai/whisper; é cobrado, ~US$ 0,02 por cena). No fal, o áudio (só a voz, mono, comprimido) sobe para o
// armazenamento dele e é apagado logo depois de transcrever.

const REST = ['https://rest.alpha.fal.ai', 'https://rest.fal.ai'];

async function json(r) { const t = await r.text(); try { return JSON.parse(t); } catch { return { _texto: t }; } }

// Sobe um arquivo para o fal e devolve a URL. Tenta o fluxo de upload do fal (initiate + PUT); se não der, manda em data URI.
export async function subirNoFal(dados, nome, tipo, { chave, fetch: f = globalThis.fetch }) {
  const erros = [];
  for (const base of REST) {
    try {
      const r = await f(`${base}/storage/upload/initiate?storage_type=fal-cdn-v3`, {
        method: 'POST', headers: { Authorization: `Key ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content_type: tipo, file_name: nome }) });
      const j = await json(r);
      if (!r.ok || !j.upload_url || !j.file_url) { erros.push(`${base}: HTTP ${r.status}`); continue; }
      const put = await f(j.upload_url, { method: 'PUT', headers: { 'Content-Type': tipo }, body: dados });
      if (!put.ok) { erros.push(`${base}: envio HTTP ${put.status}`); continue; }
      return { url: j.file_url, enviado: true };
    } catch (e) { erros.push(`${base}: ${e.message}`); }
  }
  if (dados.length > 8 * 1024 * 1024) throw new Error(`Não consegui subir o áudio para o fal (${erros.join('; ')}).`);
  return { url: `data:${tipo};base64,${Buffer.from(dados).toString('base64')}`, enviado: false, avisos: erros };
}

export async function apagarDoFal(url, { chave, fetch: f = globalThis.fetch }) {
  try {
    const r = await f('https://rest.fal.ai/storage/files/delete', { method: 'POST', headers: { Authorization: `Key ${chave}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ file_url: url }) });
    return r.ok;
  } catch { return false; }
}

// Chama o Whisper e devolve [{text,start,end}]. "dica" = nomes próprios do script (ajuda o Whisper a acertar a grafia).
export async function transcreverNoFal(audioUrl, { chave, idioma = 'pt', dica = '', fetch: f = globalThis.fetch }) {
  let r;
  try {
    r = await f('https://fal.run/fal-ai/whisper', { method: 'POST', headers: { Authorization: `Key ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio_url: audioUrl, task: 'transcribe', language: idioma, chunk_level: 'word', ...(dica ? { prompt: dica } : {}) }) });
  } catch (e) { throw new Error(`Sem conexão com o fal.ai (${e.message}).`); }
  const j = await json(r);
  if (!r.ok) throw new Error(`Whisper do fal.ai falhou (HTTP ${r.status}): ${JSON.stringify(j.detail ?? j._texto ?? j).slice(0, 300)}`);
  return palavrasDoWhisper(j);
}

// Resposta do Whisper -> palavras. Aceita chunks com timestamp [ini, fim] ou start/end.
export function palavrasDoWhisper(j) {
  const words = [];
  for (const c of j?.chunks ?? []) {
    const [a, b] = Array.isArray(c.timestamp) ? c.timestamp : [c.start, c.end];
    const text = String(c.text ?? '').trim();
    if (!text || typeof a !== 'number') continue;
    const fim = typeof b === 'number' && b > a ? b : a + 0.3;
    for (const p of text.split(/\s+/)) words.push({ text: p, start: Math.round(a * 1000) / 1000, end: Math.round(fim * 1000) / 1000 });
  }
  if (!words.length) throw new Error('O Whisper não devolveu palavras com tempo.');
  return words;
}

// ---- Groq (Whisper large-v3 hospedado; plano gratuito com limite de uso). Mesmo motor do Blueprint (blueprint/src/transcribe/groq.js).
// Envia o áudio direto no pedido (sem armazenamento intermediário). Docs: https://console.groq.com/docs/speech-to-text
export const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/audio/transcriptions';
export const GROQ_MODELO = 'whisper-large-v3';
export const GROQ_LIMITE = 25 * 1024 * 1024;               // tamanho máximo do arquivo no plano gratuito

export function lerChaveGroq(textoEnv, env = process.env) {
  if (env.GROQ_API_KEY?.trim()) return env.GROQ_API_KEY.trim();
  for (const l of String(textoEnv ?? '').split(/\r?\n/)) {
    const m = /^\s*GROQ_API_KEY\s*=\s*(.*?)\s*$/.exec(l);
    if (m && m[1]) return m[1].replace(/^["']|["']$/g, '');
  }
  return null;
}

const erroGroq = (status, msg) => ({
  401: 'Chave da Groq inválida (confira GROQ_API_KEY no .env; ela começa com gsk_).',
  413: 'A Groq recusou o áudio por tamanho (limite de 25 MB no plano gratuito).',
  429: `Limite de uso gratuito da Groq esgotado. Aguarde e rode de novo (ou apague GROQ_API_KEY do .env para usar o fal). ${msg}`,
}[status] || (status >= 500 ? `A Groq está instável (HTTP ${status}). Rode de novo em instantes.` : `Erro da Groq (HTTP ${status}): ${msg}`));

// Áudio (Buffer) -> [{text,start,end}]. Repete até 3 vezes quando a Groq pede para esperar (limite por minuto).
export async function transcreverNaGroq(dados, nome, tipo, { chave, idioma = 'pt', dica = '', modelo = GROQ_MODELO, fetch: f = globalThis.fetch,
  esperar = ms => new Promise(r => setTimeout(r, ms)), log = () => {} }) {
  if (dados.length > GROQ_LIMITE) throw new Error(`O áudio (${(dados.length / 1048576).toFixed(1)} MB) passa do limite de 25 MB da Groq.`);
  for (let tentativa = 0; ; tentativa++) {
    const fd = new FormData();
    fd.append('file', new Blob([dados], { type: tipo }), nome);
    fd.append('model', modelo); fd.append('response_format', 'verbose_json'); fd.append('timestamp_granularities[]', 'word');
    fd.append('temperature', '0'); if (idioma) fd.append('language', idioma);
    if (dica) fd.append('prompt', dica.slice(0, 800));                                   // a Groq aceita até 224 tokens
    let r;
    try { r = await f(GROQ_ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${chave}` }, body: fd }); }
    catch (e) { throw new Error(`Sem conexão com a Groq (${e.message}).`); }
    const j = await json(r);
    if (r.ok) return palavrasDaGroq(j);
    const msg = j?.error?.message ?? j?._texto ?? '';
    if (r.status === 429 && tentativa < 3) {
      const s = Math.min(60, Number(r.headers?.get?.('retry-after')) || 5 * (tentativa + 1));
      log(`  limite por minuto da Groq; tentando de novo em ${s} s...`); await esperar(s * 1000); continue;
    }
    throw new Error(erroGroq(r.status, String(msg).slice(0, 300)));
  }
}

// Resposta da Groq ({ words: [{ word, start, end }] }) -> palavras. A pontuação vem do corretor pelo script.
export function palavrasDaGroq(j) {
  const words = [];
  for (const w of j?.words ?? []) {
    const text = String(w?.word ?? '').trim();
    if (!text || typeof w.start !== 'number') continue;
    const fim = typeof w.end === 'number' && w.end > w.start ? w.end : w.start + 0.3;
    words.push({ text, start: Math.round(w.start * 1000) / 1000, end: Math.round(fim * 1000) / 1000 });
  }
  if (!words.length) throw new Error('A Groq não devolveu palavras com tempo.');
  return words;
}

// Float32 mono 16 kHz -> WAV PCM 16 bits (para os trechos curtos do reparo).
export function wavDe(samples, sr = 16000) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return b;
}

// Groq + integridade (como no Blueprint): transcreve o áudio inteiro, corrige tempos sobrepostos e procura trechos com fala
// e sem palavra (o Whisper às vezes pula uma frase inteira). Cada trecho é retranscrito com contexto (2 tentativas com o
// modelo escolhido, começando em pausas diferentes, e 1 com o outro modelo) e emendado. Nunca derruba a transcrição.
//   audio: Buffer do mp3 (envio principal) · samples: Float32 mono 16 kHz do mesmo áudio (detecção de fala e trechos do reparo)
export async function transcreverComIntegridade({ audio, nome, samples, chave, modelo = GROQ_MODELO, idioma = 'pt', dica = '', fetch, esperar, log = () => {} }) {
  const { fixOverlaps } = await import('./integridade/times.js');
  const { repairGaps } = await import('./integridade/repair.js');
  const bruta = await transcreverNaGroq(audio, nome, 'audio/mpeg', { chave, modelo, idioma, dica, fetch, esperar, log });
  const t = fixOverlaps(bruta);
  if (t.ajustes) log(`  ${t.ajustes} tempo(s) sobreposto(s) corrigido(s).`);
  if (!samples?.length) return { words: t.words, integridade: { verificada: false } };
  const reserva = modelo === 'whisper-large-v3' ? 'whisper-large-v3-turbo' : 'whisper-large-v3';
  const motor = (s, o) => transcreverNaGroq(wavDe(s), 'trecho.wav', 'audio/wav', { chave, modelo: o.model, idioma, fetch, esperar, log });
  const f = s => s.toFixed(1).replace('.', ',');
  let r;
  try { r = await repairGaps(t.words, samples, motor, { models: [modelo, modelo, reserva], language: idioma, onStatus: m => log('  ' + m) }); }
  catch (e) { log(`  ! integridade não verificada: ${e.message}`); return { words: t.words, integridade: { verificada: false } }; }
  if (r.skipped) log('  Integridade: não verificada (o áudio tem ruído ou música de fundo).');
  else if (!r.gaps.length) log('  Integridade: nenhum trecho de fala sem transcrição.');
  else log(`  Integridade: ${r.repaired.length ? 'recuperado(s) ' + r.repaired.map(x => `${f(x.gap.start)}–${f(x.gap.end)} s`).join(', ') : 'nenhum trecho recuperado'}`
    + `${r.unresolved.length ? ' · SEM transcrição: ' + r.unresolved.map(g => `${f(g.start)}–${f(g.end)} s`).join(', ') + ' (o corretor insere as palavras do script; confira o tempo)' : ''}`
    + `${r.error ? ' · reparo interrompido: ' + r.error.message : ''}.`);
  const words = r.repaired.length ? fixOverlaps(r.words).words : t.words;
  return { words, integridade: { verificada: !r.skipped, lacunas: r.gaps.length, recuperadas: r.repaired.length, semSolucao: r.unresolved.map(g => [g.start, g.end]) } };
}

// Nomes próprios do script (palavras com maiúscula que não estão no começo de frase), para a dica do Whisper.
export function nomesDoScript(texto, max = 40) {
  const vistos = new Set();
  for (const m of String(texto ?? '').matchAll(/(?<![.!?…]\s|^)\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+)\b/g)) vistos.add(m[1]);
  return [...vistos].slice(0, max).join(', ');
}
