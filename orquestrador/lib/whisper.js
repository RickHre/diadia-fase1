// Transcrição com tempo por palavra pelo Whisper do fal.ai (fal-ai/whisper; preço publicado: US$ 0 por segundo de processamento).
// O áudio (só a voz, mono, comprimido) sobe para o armazenamento do fal e é apagado logo depois de transcrever.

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

// Nomes próprios do script (palavras com maiúscula que não estão no começo de frase), para a dica do Whisper.
export function nomesDoScript(texto, max = 40) {
  const vistos = new Set();
  for (const m of String(texto ?? '').matchAll(/(?<![.!?…]\s|^)\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+)\b/g)) vistos.add(m[1]);
  return [...vistos].slice(0, max).join(', ');
}
