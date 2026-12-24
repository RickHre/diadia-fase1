# Cenários do avatar

Com que roupa e em que hora do dia gravar cada vídeo no HeyGen. As fotos estão em `canal/identidade/avatar/` (só no PC),
com o mesmo nome da tabela. A Técnica escolhe um e escreve no roteiro: `**Cenário do avatar:** <nome>`.
O `verificar` confere e põe a indicação no topo do `falas-heygen.txt`.

| Nome | Como é | Clima | Paletas |
|---|---|---|---|
| `manha-camisa-branca` | manhã clara, camiseta branca | consolo, louvor, recomeço, esperança | oliva, caramelo |
| `manha-blusa-preta` | manhã clara, blusa preta | sério e direto; ensino, confronto, confissão | grafite, vinho |
| `tarde-nublada-cardiga-verde` | tarde nublada, cardigã verde | sereno, reflexivo; luto, espera, dúvida | petroleo, oliva |
| `entardecer-camisa-bege` | sol dourado na parede, camisa bege | terno, acolhedor; despedida com esperança | caramelo, oliva, vinho |
| `noite-sueter-azul` | noite com abajur, suéter azul-marinho | solene, íntimo, delicado; mistério | noite-dourado, petroleo |
| `especial-natal` | árvore e luzes, suéter vermelho | só em vídeo de Natal | qualquer |
| `especial-ano-novo` | balões e luzes, blusa branca | só em vídeo de Ano Novo | qualquer |

## Regras
- Um cenário por vídeo: as 4 cenas com a mesma roupa e a mesma hora.
- Paleta e cenário saem do clima que domina o roteiro e da combinação entre os dois. Repetir o de outro vídeo não é problema
  (os vídeos são publicados fora de ordem).
- Variar é só desempate: se dois servirem igualmente, prefira o menos usado nos outros roteiros de `base/`.
- O cenário antigo (noite, blusa preta, abajur à esquerda e luzinhas) já está em vários vídeos gravados; não use em novos.
- Cenário novo: a foto em `canal/identidade/avatar/`, uma linha aqui, outra em `orquestrador/lib/cenarios.js` e no `prompts/PROMPT-TECNICO.md`.
