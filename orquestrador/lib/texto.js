// Normalização de texto para casar a Folha Mestre com a transcrição:
// ignora acentos, maiúsculas e pontuação (mesma regra de alignToNarration no Blueprint).
export const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

export const tokens = (frase) => String(frase ?? '').split(/\s+/).map(norm).filter(Boolean);

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const seg = (t) => (Math.round(t * 1000) / 1000);
export const fmt = (t) => `${seg(t).toFixed(2).replace('.', ',')} s`;
