# Diálogo Diário — produção diária (Fase 1)

Canal de estudos bíblicos com avatar: 1 vídeo de ~10 min (4 cenas) + 4–7 shorts por dia. Este repositório monta tudo
a partir do script e dos vídeos do avatar. Fale com o usuário em português, de forma simples (não é programador).
Detalhes: `LEIA-ME.md` (uso) e `CONTEXTO-PARA-CLAUDE-CODE.md` (histórico e decisões).

## O dia a dia (o normal é só isto)
1. O usuário põe em `base/` o `script.txt` (feito com `PROMPT-ROTEIRISTA.md`) e `cena1.mp4` … `cena4.mp4`.
   Ou um vídeo só, de qualquer nome: o `transcrever` divide nas cenas sozinho (corta nas pausas entre as cenas).
2. Rodar: `node orquestrador/cli.js produzir <nome-do-video>` (ou ele usa a opção `0` do `projeto.cmd`).
   Faz preparar → transcrever → rascunho das folhas → imagens por IA → b-roll → gerar → revisão no GitHub.
   Retoma de onde parou: rodar de novo é seguro. `--sem-imagens` não gera imagens (pergunte antes de gastar, se não foi pedido).
3. Ler os avisos: `projetos/<video>/cenaN/relatorio-rascunho.txt`, `relatorio.txt`, `relatorio-transcricao.txt`.
4. O usuário assiste `projetos/<video>/renders/<video>-revisao.mp4` e os `cenaN/renders/short-*-rascunho.mp4` e pede ajustes.
5. Ajustes = editar `cenaN/folha-mestre.json` e rodar `node orquestrador/cli.js gerar projetos/<video>/cenaN`
   (depois `revisao projetos/<video>` de novo, ou `--shorts`).
   O rascunho também cria `parte-N` em cada cena: a cena inteira em 9:16 para o TikTok ("Parte N/T" + chamada da próxima). Vai junto com os shorts (resposta S).
6. **Aprovar é do usuário** (`aprovar-tudo`, opção 15). Depois `finalizar` (opção 16, e com S para os shorts) e `arquivar` (opção 11).

## Regras que não podem quebrar
- Nunca rode `aprovar`/`aprovar-tudo` por conta própria: a aprovação é o "ok" do usuário (hash do `index.html`).
- Nunca edite `transcricao.json` à mão; para refazer a correção sem custo: `transcrever <video> --corrigir`.
- Âncoras (`em`, `de`, `ate`) são trechos LITERAIS da fala; precisam ser únicos (senão use `"ocorrencia"`). O `ate` é procurado depois do `de`.
- Uma `frase` dura no máximo 7 s; zonas da tela não podem se sobrepor (o `gerar` diz quem conflita, pelo `id`).
- Prompts de imagem: só descrições positivas (o gerador Z-Image não entende "avoid"/"no X": citar X faz X aparecer).
- Commit/push só quando o usuário pedir. `canal/paletas-usadas.json` e `projetos/` ficam fora do git.
- Testes: `cd orquestrador && npm test` (precisa passar antes de qualquer commit).

## Tipos de evento mais usados (perfil diadia-v2)
`gancho` (texto, centro) · `palavras` (itens com `em`) · `frase` (`linhas` [{texto, em}], `realce`) · `citacao` (de/ate; mostra a fala) ·
`referencia` (`ref`; `painel: false` = só o selo no canto; ou `em` + `leitura: {de, ate}` = painel com karaokê) ·
`numero` (`valor`, `rotulo`) · `inscricao` (`texto`, `duracao`) · `encerramento` (`em`) · `broll` (vem do `insercao.json`; ids `br*`).

## Quando algo der errado
- Erro de âncora: o `relatorio.txt` mostra "mais parecido: ..."; copie o trecho certo de `fala.txt`.
- Render remoto falhou: veja `projetos/<video>/.logs/*.log`; `render-remoto` precisa do `gh` logado.
- Mudança no código do orquestrador (bug, recurso novo): explique ao usuário e sugira fazer numa sessão com o modelo mais forte.
