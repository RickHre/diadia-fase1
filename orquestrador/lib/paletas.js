// Biblioteca de paletas do canal: cada vídeo usa uma, para os vídeos não ficarem todos iguais.
// Uma paleta tem só 3 cores (acento, fundo, texto) e os "tons" de avatar/cenário com que combina;
// painéis, cartões, véu e brilhos são derivados daqui. A folha escolhe com "paleta": "<nome>".
// A escolha automática (no preparar) olha o tom do cenário do avatar e evita as paletas usadas nos últimos vídeos.

export const PALETAS = {
  'noite-dourado': { nome: 'Dourado + azul-noite', acento: '#E8C468', fundo: '#0E1626', texto: '#FFFFFF', tons: ['frio', 'neutro'] },
  caramelo: { nome: 'Caramelo + café', acento: '#D9A05B', fundo: '#2A1C14', texto: '#FBF3E8', tons: ['quente'] },
  oliva: { nome: 'Dourado + oliva', acento: '#D8B65E', fundo: '#1F2A22', texto: '#F7F3E8', tons: ['verde', 'quente', 'neutro'] },
  vinho: { nome: 'Âmbar + vinho', acento: '#E3B47A', fundo: '#3A1420', texto: '#FBF1EC', tons: ['quente', 'neutro'] },
  petroleo: { nome: 'Areia + verde-petróleo', acento: '#E6C9A0', fundo: '#0F2A2E', texto: '#F4F1EA', tons: ['frio', 'verde'] },
  grafite: { nome: 'Coral + grafite', acento: '#F08A6B', fundo: '#1E1E22', texto: '#FFFFFF', tons: ['neutro', 'frio'] },
};

const rgb = (hex) => { const h = hex.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const hex = (c) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const misturar = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// As cores completas do perfil (mesmos campos de "cores" no perfil diadia-v2).
export function coresDaPaleta(p) {
  const f = rgb(p.fundo), a = rgb(p.acento), escuro = misturar(f, [0, 0, 0], 0.45).map(Math.round), F = f.join(',');
  return {
    texto: p.texto, acento: p.acento, fundo: p.fundo,
    painelFundo16x9: `linear-gradient(90deg, rgba(${F},.97), rgba(${F},.92) 78%, rgba(${F},0))`,
    painelFundo9x16: `linear-gradient(180deg, rgba(${F},0), rgba(${F},.93) 16%, rgba(${F},.98))`,
    cartao: `rgba(${F},.86)`, veu: `rgba(${escuro.join(',')},.78)`,
    brilho: hex(misturar(a, [255, 255, 255], 0.45)), brilhoSombra: `rgba(${a.join(',')},0.95)`, brilhoRealce: hex(misturar(a, [255, 255, 255], 0.8)),
  };
}

// Perfil com a paleta aplicada (cores + cor do karaokê). Nome desconhecido: erro com a lista.
export function aplicarPaleta(perfil, nome, paletas = PALETAS) {
  if (!nome) return perfil;
  const p = paletas[nome];
  if (!p) throw new Error(`Paleta "${nome}" não existe (use: ${Object.keys(paletas).join(', ')}).`);
  return { ...perfil, cores: { ...perfil.cores, ...coresDaPaleta(p) }, karaoke: { ...perfil.karaoke, cor: p.acento } };
}

// Tom do cenário pela cor média de um quadro do avatar.
export function tomDaCor([r, g, b]) {
  if (g > r + 8 && g > b + 8) return 'verde';
  if (r - b > 25) return 'quente';
  if (b - r > 10) return 'frio';
  return 'neutro';
}

// historico: [{ video, paleta }] do mais antigo para o mais novo. Evita as 2 últimas; entre as que combinam com o tom,
// fica a usada há mais tempo (ou nunca usada), na ordem da biblioteca.
export function escolherPaleta(tom, historico = [], paletas = PALETAS) {
  const nomes = Object.keys(paletas), recentes = historico.slice(-2).map(h => h.paleta);
  const ultimoUso = (n) => historico.map(h => h.paleta).lastIndexOf(n);
  const ordenar = (l) => [...l].sort((x, y) => ultimoUso(x) - ultimoUso(y) || nomes.indexOf(x) - nomes.indexOf(y));
  const combinam = nomes.filter(n => paletas[n].tons.includes(tom) && !recentes.includes(n));
  if (combinam.length) return ordenar(combinam)[0];
  return ordenar(nomes.filter(n => n !== recentes.at(-1)))[0] ?? nomes[0];
}
