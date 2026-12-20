// Repetição entre roteiros: o YouTube desconfia de vídeos "de molde" (conteúdo inautêntico). A fala nova é comparada
// com as falas dos vídeos anteriores (canal/falas-anteriores, gravadas no preparar, + os outros vídeos da base e de projetos).
// Só avisa; quem decide é a Criadora. Regra do canal (PROMPT-CRIADOR, IDENTIDADE DO CANAL):
// - assinaturas ("Imagine a cena", "Olha o que o texto sagrado nos mostra"): na forma original na maioria dos vídeos;
//   ausentes neste e no anterior = a identidade está sumindo;
// - expressões de sentido ("Coloque-se no lugar", "Pense nisso"...): a forma varia; a mesma do vídeo anterior = aviso;
// - "Continue firme" e a despedida: sempre iguais, livres;
// - frase inteira (4+ palavras, fora as leituras entre aspas) que já apareceu num vídeo anterior = aviso;
// - dentro do mesmo vídeo, cada assinatura e cada expressão de sentido aparece no máximo uma vez.
import { lerRoteiro } from './roteiro.js';
import { norm } from './texto.js';

export const ASSINATURAS = ['Imagine a cena', 'Olha o que o texto sagrado nos mostra'];
export const EXPRESSOES_DE_SENTIDO = ['Coloque-se no lugar', 'Pense nisso', 'Humanamente falando', 'E sabe o que'];
const LIVRES = ['Continue firme', 'Que Deus abençoe profundamente a sua vida e a sua família', 'Nos vemos na nossa próxima conversa', ...ASSINATURAS];
const MIN_PALAVRAS = 4;

const palavras = (s) => String(s ?? '').split(/\s+/).map(norm).filter(Boolean);
const chave = (s) => palavras(s).join(' ');
const contem = (texto, expr) => (' ' + chave(texto) + ' ').includes(' ' + chave(expr) + ' ');
const vezes = (texto, expr) => (' ' + chave(texto) + ' ').split(' ' + chave(expr) + ' ').length - 1;

// A fala do roteiro (só as 4 cenas, sem as notas): aceita o roteiro.md da Técnica ou o criadora.md.
export function falaDoRoteiro(texto) {
  try { return lerRoteiro(texto).cenas.map(c => c.fala ?? '').join('\n'); } catch { return ''; }
}

// Frases próprias da fala: sem as leituras entre aspas (versículo repetido é normal), cortadas em . ? ! ; e nas pausas.
export function frasesDaFala(fala) {
  const sem = String(fala ?? '').replace(/["“][^"”]*["”]/g, ' | ');
  return sem.split(/\.{2,}|[.?!;|]/).map(f => f.trim()).filter(f => {
    const p = palavras(f);
    if (p.length < MIN_PALAVRAS || /\d/.test(f)) return false;                 // curtas e as com número ("o versículo 7") são estrutura
    return !LIVRES.some(l => contem(f, l)) && !EXPRESSOES_DE_SENTIDO.some(e => contem(f, e));
  });
}

// fala = a fala nova; anteriores = [{ nome, fala }] do mais recente para o mais antigo.
export function repeticoes(fala, anteriores = []) {
  const avisos = [];
  for (const e of [...ASSINATURAS, ...EXPRESSOES_DE_SENTIDO]) {
    const n = vezes(fala, e);
    if (n > 1) avisos.push(`"${e}" aparece ${n} vezes neste vídeo: use uma vez só e varie as outras (ex.: em outra cena, com outras palavras).`);
  }
  if (!anteriores.length) return { avisos, comparados: 0 };
  const vistas = new Map();
  for (const a of anteriores) for (const f of frasesDaFala(a.fala)) { const k = chave(f); if (!vistas.has(k)) vistas.set(k, a.nome); }
  const ja = new Set();
  for (const f of frasesDaFala(fala)) {
    const k = chave(f);
    if (vistas.has(k) && !ja.has(k)) { ja.add(k); avisos.push(`Frase repetida de "${vistas.get(k)}": "${f}". Diga de outro jeito (vídeos de molde pesam no YouTube).`); }
  }
  const ultimo = anteriores[0];
  for (const e of EXPRESSOES_DE_SENTIDO)
    if (contem(fala, e) && contem(ultimo.fala, e)) avisos.push(`"${e}" igual ao vídeo anterior ("${ultimo.nome}"): mantenha o sentido e varie a forma.`);
  for (const s of ASSINATURAS)
    if (!contem(fala, s) && !contem(ultimo.fala, s)) avisos.push(`"${s}" ficou de fora neste e no vídeo anterior ("${ultimo.nome}"): a assinatura do canal precisa voltar na forma original.`);
  return { avisos, comparados: anteriores.length };
}
