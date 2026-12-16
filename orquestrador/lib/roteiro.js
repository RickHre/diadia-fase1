import { norm } from './texto.js';

// Lê o script do vídeo (script.txt da pasta base) e devolve, por cena, a fala do avatar e as imagens com o lugar onde entram.
// Formato esperado (o mesmo do vídeo de Abrão):
//   ### CENA 1: Título            + **Fala do Avatar:** + o texto falado
//   ### CENA 1 — Título           + itens de imagem:
//       **19 — Título**  /  **Onde inserir:** Em `trecho falado`  /  **Descrição:** ...  /  ```prompt```  /  Negative: `...`
//   tabela "Resumo" opcional com os nomes de arquivo (`19-nome.jpg`).
// Marcações de áudio do script: ":" = pausa curta (vira vírgula), "..." = pausa longa; ** e ` são removidos da fala.
// A vírgula some só antes de aspas que ABREM (diz: "E → diz "E); a que fecha fica colada (Canaã," Salvo), senão a leitura não termina.

const CENA = /^#{2,4}\s*CENA\s+(\d+)\s*[:—–-]\s*(.*)$/gim;

export const limparFala = (s) => String(s ?? '').replace(/\*\*/g, '').replace(/`/g, '')
  .replace(/(?<!\d)\s*:\s*(?!\d)/g, ', ').replace(/,\s*,/g, ',').replace(/,\s*(\.\.\.|["“](?=[\p{L}\d]))/gu, ' $1').replace(/\s+/g, ' ').trim();

const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function lerRoteiro(texto) {
  const t = String(texto ?? '').replace(/\r\n/g, '\n');
  const titulo = /\*\*T[íi]tulo[^*]*:\*\*\s*(.+)/i.exec(t)?.[1]?.trim() ?? null;
  const marcas = [...t.matchAll(CENA)].map(m => ({ n: Number(m[1]), titulo: m[2].trim(), ini: m.index, corpo: m.index + m[0].length }));
  if (!marcas.length) throw new Error('Não achei as cenas no script (linhas "### CENA 1: ...").');
  // nomes de arquivo da tabela "Resumo": `19-abrao-exausto.jpg`
  const arquivos = Object.fromEntries([...t.matchAll(/`(\d+)-([\w-]+\.(?:jpe?g|png|webp))`/gi)].map(m => [Number(m[1]), `${m[1]}-${m[2]}`]));
  const cenas = new Map();
  const cena = (n, titulo) => { if (!cenas.has(n)) cenas.set(n, { n, titulo, fala: null, imagens: [] }); return cenas.get(n); };
  marcas.forEach((m, k) => {
    const bloco = t.slice(m.corpo, k + 1 < marcas.length ? marcas[k + 1].ini : t.length).split(/\n---\s*\n|\n#{2,4}\s/)[0];   // a fala termina no próximo título (Resumo, Notas da criadora...)
    const c = cena(m.n, m.titulo);
    const fala = /\*\*Fala do Avatar:\*\*\s*\n?([\s\S]*)/i.exec(bloco);
    if (fala) { c.fala = limparFala(fala[1]); return; }
    for (const it of bloco.split(/\n(?=\*\*\d+\s*[—–-])/).filter(b => /^\*\*\d+/.test(b.trim()))) {
      const cab = /^\*\*(\d+)\s*[—–-]\s*([^*]+)\*\*/.exec(it.trim());
      const num = Number(cab[1]), nome = cab[2].trim();
      const onde = /\*\*Onde inserir:\*\*[^`]*`([^`]+)`/i.exec(it)?.[1];
      const prompt = (/```[a-z]*\n([\s\S]*?)```/i.exec(it)?.[1] ?? /\*\*Prompt:\*\*\s*(.+)/i.exec(it)?.[1])?.replace(/\s+/g, ' ').trim();   // bloco ``` ou "**Prompt:** ..." na linha
      c.imagens.push({
        numero: num,
        nome_arquivo: arquivos[num] ?? `${num}-${slug(nome)}.jpg`,
        nome_sugestivo: nome,
        onde: onde ? limparFala(onde) : null,
        descricao: /\*\*Descri[çc][ãa]o:\*\*\s*(.+)/i.exec(it)?.[1]?.trim() ?? null,
        prompt_en: prompt ?? null,
        negative: /Negative:\s*`([^`]+)`/i.exec(it)?.[1]?.trim() ?? null,
      });
    }
  });
  const lista = [...cenas.values()].sort((a, b) => a.n - b.n);
  const avisos = [];
  for (const c of lista) {
    if (!c.fala) avisos.push(`Cena ${c.n}: sem "**Fala do Avatar:**".`);
    for (const i of c.imagens) {
      if (!i.onde) avisos.push(`Imagem ${i.nome_arquivo}: sem "Onde inserir" entre crases.`);
      else if (c.fala && !norm(c.fala).includes(norm(i.onde))) avisos.push(`Imagem ${i.nome_arquivo}: o trecho de "Onde inserir" não está igual na fala da cena ${c.n} (confira depois da transcrição).`);
      if (!i.prompt_en) avisos.push(`Imagem ${i.nome_arquivo}: sem prompt (bloco \`\`\`).`);
    }
  }
  return { titulo, cenas: lista, avisos };
}
