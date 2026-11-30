# Biblioteca do canal

Tudo que é igual em todos os vídeos. O orquestrador escolhe daqui sozinho; se uma pasta estiver vazia,
o vídeo sai sem aquele som (o `relatorio.txt` avisa). Estes arquivos **não** vão para o GitHub.

| Pasta | Quando toca | O que colocar (2 ou 3 variações; elas se revezam) |
|---|---|---|
| `sons/biblia-aparece/` | a Bíblia abre no centro | página virando + brilho suave (chime), 0,5–1,5 s |
| `sons/biblia-move/` | a Bíblia desliza para o canto | swish curto, 0,3–0,6 s |
| `sons/painel-sobe/` | o painel da leitura / destaque / palavra entra; citação aparece | whoosh grave, 0,4–0,8 s |
| `sons/painel-desce/` | o painel sai | whoosh reverso, 0,3–0,6 s |
| `sons/pop/` | cada palavra-chave, número ou passo do contador | pop discreto, até 0,3 s |
| `sons/impacto/` | gancho de abertura e marcador de tópico (1, 2, 3) | impacto suave / "boom" leve, 0,5–1 s |
| `sons/clique/` | cada clique do cursor na chamada de inscrição (inscrever, like, sino) | clique de mouse curto e limpo, até 0,2 s |
| `sons/transicao/` | fim de cada cena (antes do corte para a próxima) | riser curto que termina em golpe suave, 1–1,5 s |
| `trilhas/` | o vídeo inteiro, baixinho, abaixando sozinho quando há fala | piano/pad calmo, sem voz; usa o 1º arquivo da pasta (ordem alfabética) |
| `identidade/selo.png` | canto superior direito (60%) e no encerramento | logo do canal em PNG com fundo transparente |

Formatos: `.mp3`, `.wav`, `.ogg` ou `.m4a`. Fontes livres de direitos: Pixabay (sons e músicas) e Freesound (filtro CC0).
Volumes de cada categoria ficam em `orquestrador/perfis/diadia-v2.json` → `sons.volumes` e `trilha.volume`.
