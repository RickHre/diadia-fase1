// Cenários do avatar (hora do dia + roupa) para gravar no HeyGen. As fotos ficam em canal/identidade/avatar/<nome>.png (só no PC);
// o guia para a equipe é canal/cenarios-avatar.md. O roteiro escolhe com "**Cenário do avatar:** <nome>".
// paletas = as que combinam, da melhor para a menos indicada; especial = só para vídeo daquela data.
export const CENARIOS = {
  'manha-camisa-branca': { nome: 'manhã clara, camiseta branca', paletas: ['oliva', 'caramelo'] },
  'manha-blusa-preta': { nome: 'manhã clara, blusa preta', paletas: ['grafite', 'vinho'] },
  'tarde-nublada-cardiga-verde': { nome: 'tarde nublada, cardigã verde', paletas: ['petroleo', 'oliva'] },
  'entardecer-camisa-bege': { nome: 'entardecer dourado, camisa bege', paletas: ['caramelo', 'oliva', 'vinho'] },
  'noite-sueter-azul': { nome: 'noite com abajur, suéter azul-marinho', paletas: ['noite-dourado', 'petroleo'] },
  'especial-natal': { nome: 'Natal, suéter vermelho', paletas: [], especial: 'Natal' },
  'especial-ano-novo': { nome: 'Ano Novo, blusa branca', paletas: [], especial: 'Ano Novo' },
};

export const cenariosDaPaleta = (paleta, cenarios = CENARIOS) => Object.keys(cenarios)
  .filter(n => cenarios[n].paletas.includes(paleta))
  .sort((a, b) => cenarios[a].paletas.indexOf(paleta) - cenarios[b].paletas.indexOf(paleta));

// Avisos do cenário pedido no roteiro. recentes = cenários dos 2 últimos vídeos preparados.
export function conferirCenario(nome, paleta, { recentes = [], cenarios = CENARIOS } = {}) {
  const bons = cenariosDaPaleta(paleta, cenarios), dica = bons.length ? ` Com a paleta ${paleta}: ${bons.join(' ou ')}.` : '';
  if (!nome) return [`Sem "**Cenário do avatar:**" nas Sugestões (com que roupa e hora do dia gravar).${dica}`];
  const c = cenarios[nome];
  if (!c) return [`Cenário "${nome}" não existe (tem: ${Object.keys(cenarios).join(', ')}).${dica}`];
  const avisos = [];
  if (c.especial) avisos.push(`Cenário "${nome}": só para vídeo de ${c.especial}; confira se este é.`);
  else if (bons.length && !bons.includes(nome)) avisos.push(`Cenário "${nome}" não é dos que combinam com a paleta ${paleta}.${dica}`);
  if (recentes.includes(nome)) avisos.push(`Cenário "${nome}" foi usado num dos 2 últimos vídeos; varie, se o clima permitir.`);
  return avisos;
}
