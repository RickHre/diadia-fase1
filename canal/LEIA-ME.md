# Biblioteca do canal

Tudo que é igual em todos os vídeos. O orquestrador escolhe daqui sozinho; se uma pasta estiver vazia,
o vídeo sai sem aquele som (o `relatorio.txt` avisa). Estes arquivos **não** vão para o GitHub.

| Pasta | Quando toca | O que colocar (2 ou 3 variações; elas se revezam) |
|---|---|---|
| `sons/biblia-aparece/` | a Bíblia abre no centro | página virando + brilho suave (chime), 0,5–1,5 s |
| `sons/biblia-move/` | a Bíblia desliza para o canto | swish curto, 0,3–0,6 s |
| `sons/biblia-fecha/` | a Bíblia sai do canto (fim da leitura ou do comentário) | livro fechando: baque suave + brilho descendo, 0,6–1,2 s |
| `sons/painel-sobe/` | o painel da leitura / destaque / palavra entra; citação aparece | whoosh grave, 0,4–0,8 s |
| `sons/painel-desce/` | o painel sai | whoosh reverso, 0,3–0,6 s |
| `sons/pop/` | cada palavra-chave, número ou passo do contador | pop discreto, até 0,3 s |
| `sons/impacto/` | gancho de abertura e marcador de tópico (1, 2, 3) | impacto suave / "boom" leve, 0,5–1 s |
| `sons/clique/` | cada clique do cursor na chamada de inscrição (inscrever, like, sino) | clique de mouse curto e limpo, até 0,2 s |
| `sons/digitar/` | cada letra do título do canal sendo digitado (1ª cena) | tecla de teclado discreta, até 0,1 s (3 variações) |
| `sons/transicao/` | fim de cada cena (antes do corte para a próxima) | riser curto que termina em golpe suave, 1–1,5 s |
| `trilhas/` | o vídeo inteiro: baixa nas pausas, mais baixa na fala, sobe um pouco no encerramento; nas cenas (cena1, cena2...) continua de onde a anterior parou | piano/pad calmo, sem voz; usa a música escrita em `trilhas/TRILHA-ATUAL.txt` (sem ele, a última colocada na pasta) |
| `identidade/selo.png` | ao lado do título do canal (topo à direita), no encerramento e no cartão de inscrição | logo do canal em PNG com fundo transparente |
| `identidade/selo-sem-fundo.png` | não entra no vídeo: é o selo dos carrosséis do TikTok, enviado ao Canva junto com o prompt | o mesmo logo, só o dourado, com fundo transparente |
| `identidade/avatar/` | não entra no vídeo: fotos dos cenários do avatar, para escolher como gravar (`cenarios-avatar.md`) | uma foto por cenário, com o nome do guia |

## Sons sintéticos (já incluídos)
`python canal/gerar-sons.py` cria 2 variações de cada efeito (`sintetico-1.wav`, `sintetico-2.wav`) e uma trilha calma
(`trilhas/00-sintetica-pad.mp3`, 96 s, repete sem emenda), tudo por síntese — sem download e sem direitos de terceiros.
Para trocar por um som seu: apague o `sintetico-*.wav` da pasta e coloque o seu. Para outra música: coloque o arquivo em
`trilhas/` e escreva o nome dele em `trilhas/TRILHA-ATUAL.txt` (vale para os próximos vídeos gerados).
Guarde as licenças das músicas em `licencas-trilhas/` (fica só no PC: tem o seu usuário do Pixabay).

Formatos: `.mp3`, `.wav`, `.ogg` ou `.m4a`. Fontes livres de direitos: Pixabay (sons e músicas) e Freesound (filtro CC0).
Volumes de cada categoria ficam em `orquestrador/perfis/diadia-v2.json` → `sons.volumes`; trilha: `trilha.volume` (nas pausas), `trilha.abaixar` (fração na fala) e `trilha.final` (multiplicador no encerramento).
