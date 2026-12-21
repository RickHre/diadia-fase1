# Registro de correções

A Produção anota aqui toda correção feita num vídeo. O Engenheiro lê: o que aparecer 2 vezes vira correção automática.
Uma linha por correção, a mais nova em cima.

Situação: `manual` (corrigido à mão) · `PRECISA DO ENGENHEIRO` (o programa precisa mudar) · `AUTOMÁTICO desde <data>` (o programa já corrige ou avisa sozinho)

| Data | Vídeo / cena | O que estava errado | O que foi feito | Situação |
|---|---|---|---|---|
| 21/12/2026 | hagar-e-ismael / cena 1 (sugestão do usuário) | imagens em sequência (2 ou 3 seguidas) saem curtas: a fonte ficou 1,9 s e a mulher sentada 3,7 s | nada feito na folha; ideia: dar mais tempo de exibição quando há 2 ou 3 imagens seguidas | AUTOMÁTICO desde 21/12/2026 (cada imagem da sequência fica ~3,5 s; vale ao importar as imagens de novo) |
| 21/12/2026 | hagar-e-ismael / cena 3 | imagem 17 (anjo chama Agar) saiu com duas Agars ajoelhadas | prompt reescrito (1 mulher no chão + anjo de cabelo dourado) e imagem gerada de novo | manual; regra nova no PROMPT-TECNICO desde 21/12/2026 (contar cada pessoa pelo que ela é: "ONE woman ... and ONE angel") |
| 21/12/2026 | hagar-e-ismael / cena 1 | imagem "Agar sentada junto à fonte" (~2:12) foi descartada: a da fonte cobria o trecho todo e a regra de 2,5 s cortou a seguinte | br5 encurtado até "do nada." e br7 (Agar sentada) criado na folha | manual; AUTOMÁTICO desde 21/12/2026 (a imagem seguinte espera a anterior completar ~3,5 s em vez de ser descartada) |
| 20/12/2026 | hagar-e-ismael / cena 3 | 2 frases do roteiro ficaram de fora do rascunho ("Esta serva / De novo, sem nome" e "O nome dele / não aparece nenhuma vez") por atraso na âncora e choque com outro painel | frases f6 e f7 escritas à mão na folha-mestre (f7 começa em "o nome dele" para não bater com f1) | manual |
| 16/12/2026 | dina-siquem / cena 3 | ícone da Bíblia sumia antes do fim da leitura em 2 partes | `ate` do selo levado até o fim da 2ª parte | AUTOMÁTICO desde 16/12/2026 |
| 16/12/2026 | dina-siquem / cena 4 | "quase dois mil anos" mostrava 1000 na tela | número lido como 2000 | AUTOMÁTICO desde 16/12/2026 |
| 16/12/2026 | dina-siquem | rosto cortado no recorte 9:16 das imagens | recorte pelos rostos (detecção automática) | AUTOMÁTICO desde 16/12/2026 |
| 16/12/2026 | dina-siquem | aspas da leitura sem fechar no roteiro | verificador do roteiro (opção 22) aponta antes de gravar | AUTOMÁTICO desde 16/12/2026 |
