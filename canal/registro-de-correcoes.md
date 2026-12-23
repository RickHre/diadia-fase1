# Registro de correções

A Produção anota aqui toda correção feita num vídeo. O Engenheiro lê: o que aparecer 2 vezes vira correção automática.
Uma linha por correção, a mais nova em cima.

Situação: `manual` (corrigido à mão) · `PRECISA DO ENGENHEIRO` (o programa precisa mudar) · `AUTOMÁTICO desde <data>` (o programa já corrige ou avisa sozinho)

| Data | Vídeo / cena | O que estava errado | O que foi feito | Situação |
|---|---|---|---|---|
| 23/12/2026 | melquisedeque / imagens 02, 08, 15, 16, 17, 20 | homens idênticos (02); mãos juntas em vez de bênção (08); harpa disforme (15); cruz no tabernáculo (16); Jerusalém moderna (17); túmulo sem a pedra rolada (20) | prompts reescritos no insercao.json (cada pessoa descrita, época dita em positivo) e as 6 geradas de novo | manual |
| 23/12/2026 | melquisedeque / cena 2 | selos errados: "versículo 22" e "versículo 23" (de Gênesis 14) saíram como Hb 7:22 e Hb 7:23, porque a citação anterior era de Hebreus | `ref` de r4 e r5 trocado para Gn 14:22 e Gn 14:23 na folha | manual; PRECISA DO ENGENHEIRO (o rascunho herda o livro da última citação quando a fala só diz "versículo N") |
| 23/12/2026 | melquisedeque / cenas 1 e 2 | 2 frases do roteiro ficaram fora do rascunho por choque de painéis ("Mil anos depois / Deus faz um juramento" e "No hebraico / a mesma expressão") | escritas à mão (f9 nas duas cenas), ajustando o trecho para não encavalar | manual (já tinha acontecido em hagar-e-ismael, 20/12: PRECISA DO ENGENHEIRO) |
| 23/12/2026 | melquisedeque / cena 3 | item de lista com 4 palavras ("Sem lista de família") | encurtado para "Sem lista" | manual (AUTOMÁTICO desde 21/12/2026: o gerar avisa) |
| 21/12/2026 | hagar-e-ismael / shorts e partes | avisos de frase cortada na borda / sobre a chamada do vídeo completo e do "Continua na Parte…" | aceitos pelo usuário: as chamadas são necessárias; shorts e partes aprovados pelo usuário em 21/12/2026 | manual (aceito; sem ação) |
| 21/12/2026 | hagar-e-ismael / cenas 2 e 3 | listas da lateral (palavras) com itens longos (até 6 palavras) | itens encurtados para 1–3 palavras (ex.: "Na fonte", "Sarai: serva", "Conta não fecha"); `em` mantido | manual (AUTOMÁTICO desde 21/12/2026: o gerar avisa itens com mais de 3 palavras) |
| 21/12/2026 | hagar-e-ismael / cena 1 e 2 | último item da lista ficava ~1 s na tela (f6 e f2 entravam colados) | `de` de f6 (cena 1) e f2 (cena 2) levados algumas palavras adiante | manual |
| 21/12/2026 | hagar-e-ismael / cena 4 (p1→f7, p2→f8) | último item da lista fica só ~0,9 s na tela, porque a frase seguinte entra logo depois | deixado como está: as frases f7 ("Ele sabe o seu nome") e f8 ("Ele está vendo / Ele está ouvindo") são curtas e não cabem mais tarde | manual (pendente: aviso continua) |
| 21/12/2026 | hagar-e-ismael / cena 1 | broll refeito pelo programa novo (imagens em sequência ~3,5 s): fonte 126,15–129,73 s e Agar sentada 129,79–136,56 s; ajustes manuais br5/br7 substituídos | rodado broll nas 4 cenas; imagem 17 (anjo) segue no lugar certo na cena 3 (99,21 s) | AUTOMÁTICO desde 21/12/2026 |
| 21/12/2026 | hagar-e-ismael / cena 1 (sugestão do usuário) | imagens em sequência (2 ou 3 seguidas) saem curtas: a fonte ficou 1,9 s e a mulher sentada 3,7 s | nada feito na folha; ideia: dar mais tempo de exibição quando há 2 ou 3 imagens seguidas | AUTOMÁTICO desde 21/12/2026 (cada imagem da sequência fica ~3,5 s; vale ao importar as imagens de novo) |
| 21/12/2026 | hagar-e-ismael / cena 3 | imagem 17 (anjo chama Agar) saiu com duas Agars ajoelhadas | prompt reescrito (1 mulher no chão + anjo de cabelo dourado) e imagem gerada de novo | manual; regra nova no PROMPT-TECNICO desde 21/12/2026 (contar cada pessoa pelo que ela é: "ONE woman ... and ONE angel") |
| 21/12/2026 | hagar-e-ismael / cena 1 | imagem "Agar sentada junto à fonte" (~2:12) foi descartada: a da fonte cobria o trecho todo e a regra de 2,5 s cortou a seguinte | br5 encurtado até "do nada." e br7 (Agar sentada) criado na folha | manual; AUTOMÁTICO desde 21/12/2026 (a imagem seguinte espera a anterior completar ~3,5 s em vez de ser descartada) |
| 20/12/2026 | hagar-e-ismael / cena 3 | 2 frases do roteiro ficaram de fora do rascunho ("Esta serva / De novo, sem nome" e "O nome dele / não aparece nenhuma vez") por atraso na âncora e choque com outro painel | frases f6 e f7 escritas à mão na folha-mestre (f7 começa em "o nome dele" para não bater com f1) | manual |
| 16/12/2026 | dina-siquem / cena 3 | ícone da Bíblia sumia antes do fim da leitura em 2 partes | `ate` do selo levado até o fim da 2ª parte | AUTOMÁTICO desde 16/12/2026 |
| 16/12/2026 | dina-siquem / cena 4 | "quase dois mil anos" mostrava 1000 na tela | número lido como 2000 | AUTOMÁTICO desde 16/12/2026 |
| 16/12/2026 | dina-siquem | rosto cortado no recorte 9:16 das imagens | recorte pelos rostos (detecção automática) | AUTOMÁTICO desde 16/12/2026 |
| 16/12/2026 | dina-siquem | aspas da leitura sem fechar no roteiro | verificador do roteiro (opção 22) aponta antes de gravar | AUTOMÁTICO desde 16/12/2026 |
