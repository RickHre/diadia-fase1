# Fase 1 — DiaDia V1: Folha Mestre → HyperFrames

Caminho novo, **paralelo** ao Blueprint. Nada em `blueprint/` foi alterado: esta pasta só lê o JSON que o Blueprint exporta.
Para desfazer a Fase 1, basta apagar a pasta `fase1/`.

## 1. Preparar o PC (uma vez)
1. Dê dois cliques em `instalar/verificar-ambiente.cmd` → cria `ambiente.txt` com as versões de Node, FFmpeg, Chrome etc.
2. Dê dois cliques em `instalar/instalar-requisitos.cmd` → instala pelo winget o que faltar (Node LTS, FFmpeg) e roda `hyperframes doctor`.
   Se ele instalar algo, feche a janela e rode de novo.

## 2. Conferir se está tudo certo (sem material seu)
`cd orquestrador` e `npm test`: os testes montam vídeos de mentira e conferem o programa inteiro.
(O antigo projeto `teste-sintetico` foi removido em 17/12/2026.)

## 3. Um vídeo real
O caminho de hoje é o `produzir` (seção 8): o roteiro e os vídeos das cenas na `base/`, e o programa monta as folhas sozinho.
(O jeito antigo, com folha montada à mão a partir do Blueprint e o modelo `projetos/exemplo-oracao`, foi removido em 17/12/2026.)

## 4. Render no GitHub (opcional, deixa o PC livre)
Uma vez: `instalar/instalar-requisitos.cmd` (instala o GitHub CLI) → `gh auth login` → o repositório desta pasta no GitHub.
Depois: `projeto.cmd` → `6` (final) ou `7` (rascunho) numa saída **aprovada**. O comando:
1. empacota só a saída aprovada (`index.html`, `aprovado.sha256`, `assets/`) e sobe como **release rascunho** (invisível ao público);
2. dispara o workflow `render` (Linux) e acompanha;
3. baixa o MP4 para `projetos/<nome>/renders/`;
4. apaga o release, a execução e o artifact.

Num **short**, o avatar vai "leve": os mesmos tempos do original (o `index.html` aprovado não muda), mas preto e mudo antes do trecho e cortado logo depois. Desde 17/12/2026 o PC só recorta um pedaço **sem recodificar** (cerca de 1 s, em vez de quase 1 min de processador por short) e o corte exato é feito na máquina do GitHub, antes do render (`corte-avatar.json` no pacote; mesma imagem quadro a quadro). Sobe um pouco mais (um short de 46 s numa cena de 131 MB: 46 MB em vez de 29 MB). Variável `CORTE_NO_PC=1` volta ao corte no PC.
**PC acordado:** enquanto roda um comando longo (produzir, transcrever, revisão, finalizar, publicar, tiktok, arquivar, imagens, render),
o PC não suspende nem hiberna sozinho; a tela pode apagar. Quando o comando termina, volta ao normal. Não impede fechar a tampa,
o botão de desligar ou a bateria acabando (no notebook, deixe na tomada). `DD_SEM_ACORDADO=1` desliga isso.
**Vários envios** (revisão e finalizar): o PC corta e envia no máximo **3 ao mesmo tempo**; assim que um envio termina e o render começa no GitHub, o próximo envio sai (variável `PARALELO=N` muda o número). No GitHub, os renders correm todos juntos (até 20 ao mesmo tempo na conta grátis; o resto espera na fila de lá). Se o Google recusar o download do navegador (erro 429), o render tenta de novo e depois usa o Chrome que já vem na máquina do GitHub. O GitHub não lista mais releases rascunho, então o comando passa o id do release ao workflow (`release_id`). Se o render falhar, o release é apagado e o log fica para diagnóstico
   (apague a execução na aba Actions depois).
Nada de `projetos/` vai para o repositório (`.gitignore`).

## 5. Imagens por IA (fal.ai, opcional)

Gera as imagens do `insercao.json` que ainda não existem, a partir da `descricao` de cada inserção.

1. Crie uma chave em fal.ai (Dashboard → Keys), copie `instalar/.env.exemplo` para `.env` (aqui na `fase1`) e cole a chave depois de `FAL_KEY=`. O `.env` nunca vai para o GitHub.
2. `projeto.cmd` → cena (ex.: `arca-de-noe\cena1`) → `10`. Ele lista o que falta e o custo estimado, pergunta quantas opções por imagem e só gera se você responder `S`.
3. As imagens vão para `imagens\cenaN` com o nome do `insercao.json` (com opções: `imagens\cenaN\_opcoes`, escolha uma e copie com o nome original). Prompt e seed de cada uma ficam em `_ia.json`.
4. Para refazer uma imagem, apague o arquivo e rode de novo: só o que falta é gerado.

Os prompts vão sempre em inglês: as descrições em português são traduzidas num pedido só (fal-ai/any-llm, mesma chave, ~US$ 0,001); uma inserção com `prompt_en` vai direto, sem tradução. O prompt final e o original ficam no `_ia.json`.

Estilo e modelo: `"imagens"` no perfil (`modelo`: `zimage` padrão, Z-Image Turbo, US$ 0,005/MP; `schnell` FLUX rápido; `dev` FLUX qualidade; `pro` FLUX pro; `estilo` em inglês). Por vídeo, um `imagens.json` na pasta do vídeo muda o `estilo` e descreve os `personagens` (ex.: `{"personagens": {"Noé": "elderly man, long white beard, beige linen robe"}}`); a descrição do personagem entra no prompt sempre que o nome aparece na inserção, para manter a mesma aparência.

**Legenda na imagem.** Cada imagem mostra na tela o título que o roteiro deu a ela (`**NN — Título da imagem**`): no 16:9 embaixo à
esquerda (some quando há painel, palavras ou outro texto ao mesmo tempo); nos shorts e partes, no alto, abaixo do selo da Bíblia.
Para mudar o texto: `"titulo": "..."` na inserção do `cenaN/insercao.json` (ou `"titulo": false` para não mostrar) e rode `broll` + `gerar`.
Para desligar no canal: `"broll": { "titulo": false }` no perfil.

Linha de comando: `node orquestrador/cli.js imagens <cena> [--sim] [--opcoes N] [--modelo zimage|schnell|dev|pro]` (sem `--sim` só mostra o plano).

## 6. Acervo: tirar do PC o vídeo concluído

Quando o vídeo estiver publicado: `projeto.cmd` → pasta do vídeo (ex.: `arca-de-noe`) → `11`. Vai para o repositório **privado** `diadia-acervo`, em dois releases por vídeo:
- **`<video>`** (backup): o vídeo final (ou o completo de cada cena, se não juntou), os shorts, os `avatar-cenaN.mp4`
e `receita-<video>.zip` (folhas, insercao, transcrições, imagens, roteiro e a pasta `tiktok`);
- **"TikTok · <video>"** (`tiktok-<video>`): as partes, os vídeos e imagens da pasta `tiktok` (carrossel como `carrossel-01.png`…) e o `tiktok-legendas.txt`, para baixar pelo site e postar pelo PC (seção 10).
`saida/` e os completos de cada cena não vão (recriáveis). Só depois de conferir no GitHub cada arquivo, com o mesmo tamanho, a pasta é apagada do PC (com a pasta `tiktok` junto).
O modelo do .txt das mídias não se perde: ele fica em `canal/tiktok-modelo-de-legenda.txt`, e todo vídeo novo (opção `12`/`0`) já nasce
com a pasta `tiktok` só com `_MODELO-de-legenda.txt` (e, se o roteiro tiver a seção "Carrossel do TikTok", com o carrossel já encaminhado, veja a seção 10).
Para trazer de volta: `gh release download <video> -R <usuário>/diadia-acervo -D projetos/<video>` (as partes estão no `tiktok-<video>`). Linha de comando: `node orquestrador/cli.js arquivar <pasta-do-video> [--apagar]`.

## 7. Paletas (cada vídeo com a sua)

Para os vídeos não ficarem todos iguais, a folha escolhe uma paleta da biblioteca (`orquestrador/lib/paletas.js`) com `"paleta": "<nome>"`:
`noite-dourado` (dourado + azul-noite) · `caramelo` (caramelo + café) · `oliva` (dourado + oliva) · `vinho` (âmbar + vinho) · `petroleo` (areia + verde-petróleo) · `grafite` (coral + grafite).
Cada paleta tem só acento, fundo e texto; painéis, cartões, véu, karaokê e brilho do título saem delas.

- Vale a paleta que o roteiro pede (`**Paleta:**`), escolhida pelo clima junto com o cenário do avatar, mesmo que repita a de outro vídeo.
- Sem ela, o `preparar` escolhe sozinho: mede a cor média do cenário do avatar (quente, frio, verde ou neutro), fica com uma paleta que combina
  e evita as 2 últimas usadas (histórico em `canal/paletas-usadas.json`, só no PC).
- Trocar: `node orquestrador/cli.js paleta projetos/<video> <nome>` (todas as cenas; rode gerar e aprove de novo). Sem nome, lista a biblioteca e os últimos vídeos.
- Cenário do avatar (roupa e hora do dia, para gravar no HeyGen): o roteiro pede com `**Cenário do avatar:** <nome>`; guia em
  `canal/cenarios-avatar.md`, fotos em `canal/identidade/avatar/`. O `verificar` confere e indica no topo do `falas-heygen.txt`.
- Nova paleta: acrescente em `PALETAS` (acento, fundo, texto e os tons de cenário com que combina).

## 8. Fluxo pela pasta base (vídeo novo)

**Atalho: opção `0` (produzir)** faz os passos 2 a 6 de uma vez e retoma de onde parou (pula o que já foi feito):
preparar → transcrever → rascunho das folhas → imagens (pergunta se gera; custa centavos) → **você vê as imagens** → b-roll → gerar → revisão (completo e shorts).
Se alguma folha der erro, ele para e aponta o `relatorio.txt`; corrija e rode `0` de novo. Aprovar e finalizar continuam com você.

**Ver as imagens antes de montar:** com as imagens prontas, o programa para e abre a página `imagens-para-ver.html` (na pasta do vídeo), com
todas elas por cena e com o número. Responda `S` para montar o vídeo ou `N` para parar e refazer alguma (peça à Produção: "refazer a 04").
A opção `23` abre essa página quando quiser. Imagem refeita pede o ok de novo; as já aprovadas não.

**Vários vídeos de uma vez:** dentro de `base/`, crie uma subpasta por vídeo, com o nome que o projeto vai ter
(ex.: `base/abraao-e-as-estrelas/` com o `roteiro.md` e os `cena1.mp4`…). Os arquivos soltos direto na `base/` continuam
valendo como um projeto, ao lado das subpastas. Nas opções `22`, `12` e `0`, deixe o nome **em branco** para fazer todos,
ou digite o nome de uma subpasta para fazer só ela. Um projeto com problema não para os outros (o resumo no fim diz quem ficou na base).
A subpasta preparada sai da base. Atenção: com imagens por IA, o custo é de cada vídeo (a opção 0 gera as de todos).

**Repetição entre vídeos:** a opção `22` (verificar) também compara a fala com os vídeos anteriores e avisa frase repetida,
expressão igual à do vídeo anterior e assinatura do canal sumida (o YouTube desvaloriza vídeos de molde). O `preparar` guarda
a fala de cada vídeo em `canal/falas-anteriores/`. Só o texto da Criadora: `node orquestrador/cli.js repeticao base/<video>`.

1. Coloque em `base/` o `script.txt` (formato do vídeo de Abrão: `### CENA N:` + `**Fala do Avatar:**`; imagens com `**NN — Título**`,
   `**Onde inserir:** Em `trecho falado``, o prompt em bloco ``` e `Negative:` opcional) e os vídeos `cena1.mp4`… (ou "Cena 1.mp4").
   **Ou um vídeo só** (o avatar gravado de uma vez, qualquer nome): o `preparar` guarda como `video-unico.mp4` e o `transcrever`
   transcreve o vídeo inteiro uma vez, acha o começo de cada cena pela fala do script, corta no meio da pausa entre as cenas
   (recodifica em alta qualidade para o corte ficar exato; alguns minutos no PC) e segue como se tivessem vindo 4 arquivos.
   **Antes de gravar o avatar:** ponha só o roteiro em `base/` e rode a opção `22` (verificar). Ele confere o roteiro pelo texto,
   com uma fala estimada no ritmo do avatar, rodando o mesmo rascunho da edição: aspas que não fecham, leitura longa demais
   (o ícone da Bíblia apareceria sem o texto), short ou destaque cujo trecho não está igual na fala, imagem com número repetido
   ou prompt com negação, títulos longos, seções faltando, e a duração estimada do vídeo e de cada short.
   O `preparar` repete essa conferência: com ERRO ele para sem mover nada da base (corrija e rode de novo; `--sem-verificar` pula);
   os avisos ficam em `projetos/<nome>/verificacao-roteiro.txt`. O roteiro é feito em duas etapas (`prompts/PROMPT-ROTEIRISTA.md` explica):
   com erro ou aviso, cole o relatório na conversa da IA técnica, que corrige só os campos dela.
2. `12` preparar → cria `projetos/<nome>/cenaN` (avatar.mp4, `fala.txt`, `insercao.json`, folha com a paleta escolhida) e `roteiro.md`; a base fica vazia.
3. `13` transcrever → Whisper da Groq (grátis; precisa de `GROQ_API_KEY` no `.env`) ou, sem essa chave, do fal.ai (cobrado, ~US$ 0,02 por cena),
   com tempo por palavra. Na Groq há também a verificação de integridade do Blueprint: trecho com fala e sem palavra
   (o Whisper às vezes pula uma frase) é retranscrito com contexto e emendado. Depois, o corretor troca a grafia pela do script (nomes, acentos, pontuação), mantendo o tempo.
   Relatório em `cenaN/relatorio-transcricao.txt`. No fal, o áudio sobe e é apagado logo depois.
   **Alinhamento (o padrão):** em vez de transcrever, encaixa o texto do roteiro no áudio e diz quando cada palavra é falada
   (não inventa, não pula, grafia sempre a do roteiro). Roda no GitHub, como o render remoto: os áudios sobem num rascunho privado,
   cada cena alinha numa máquina própria ao mesmo tempo, o resultado volta e tudo é apagado. Não custa nada e o PC fica livre
   (precisa do `gh` logado). Se o GitHub falhar, alinha no PC (só se o `instalar/instalar-alinhador.cmd` foi rodado; ~2,5 min por cena),
   senão vai de Whisper. Para escolher: `transcrever <video> --refazer --alinhar-pc` ou `--whisper` (ou `TRANSCRICAO=alinhar-pc`/`whisper` no `.env`).
   Palavras que não bateram com o áudio aparecem no relatório; se forem muitas, o vídeo pode não seguir o roteiro e é melhor o Whisper.
4. `10` imagens (por cena) → o prompt do script vai como está (o `Negative` entra como "Avoid: ..."). Confira; para refazer, apague e rode de novo.
   As imagens entram pelo começo do trecho de "Onde inserir" e ficam no máximo 6 s (`"duracao"` na inserção muda).
5. `17` rascunho → monta os eventos e os shorts de cada folha sozinho (sem IA): gancho, selos de referência, citações (aspas e
   leituras), listas de 3 (palavras), números, inscrição, encerramento; e, das **Sugestões de edição** do roteiro, o texto do gancho,
   as frases de efeito, os painéis (2 ou 3 por cena, só nos momentos-chave), as assinaturas (destaque leve no canto inferior direito do 16:9) e os shorts. Cada evento só entra se a folha continuar válida; o resto vira aviso em `cenaN/relatorio-rascunho.txt`.
   Não mexe numa folha que já tem eventos (use `--refazer`). Depois: `1` gerar em cada cena (ou `0`).
6. `14` revisão → rascunhos no GitHub, sem aprovação, juntados em `renders/<video>-revisao.mp4`: assista no player (não pesa como o preview).
   Primeiro só as 4 cenas (responda N).
7. `15` aprovar tudo, com N (você, depois de assistir): aprova as 4 cenas. **Padrão do canal: nada de shorts antes disso.**
8. Shorts e partes do TikTok, só com as 4 cenas aprovadas: `14` com S (rascunhos em `cenaN/renders/short-*-rascunho.mp4`),
   `15` com S, e `16` finalizar (N para o vídeo completo, S para os shorts): render final das aprovadas, junta e apaga os rascunhos. Depois `18` publica no YouTube (seção 9), `20` manda as partes e as mídias ao TikTok como rascunho (seção 10) e, por fim, `11` arquiva no acervo e tira do PC.

## 9. Publicar no YouTube

Depois do `16` (finalizar, com e sem S): `projeto.cmd` → pasta do vídeo → `18`. Ele mostra o que vai subir (título de cada vídeo) e pergunta:
**P** = privado (você confere no YouTube Studio e publica) ou **A** = agendar (o vídeo às 18h e os shorts nos horários seguintes).
Sobe `renders/<video>-completo.mp4` e cada `cenaN/renders/short-*.mp4` (rascunhos não). Rodar de novo é seguro: o que já subiu
fica em `publicado.json` (com o link de cada um) e não sobe de novo; se a internet cair, ele continua o envio de onde parou.

**Textos.** Título = `**Título Sugerido:**` do `roteiro.md`. Descrição, tags e títulos dos shorts vêm da seção `### Publicação` do roteiro
(o `prompts/PROMPT-TECNICO.md` já pede). Sem ela, a descrição vira só o título e o short ganha "Nome | Título do vídeo" (a tela do `18` avisa).
Dá para editar o `roteiro.md` da pasta do vídeo antes de publicar. A descrição do vídeo ganha capítulos sozinha (título de cada cena
com o minuto em que começa); a dos shorts leva o 1º parágrafo, "Vídeo completo: título" com o LINK do vídeo longo (o completo sobe primeiro; se ele já
foi enviado antes, o link vem do `publicado.json`) e `#Shorts`. O "Vídeo relacionado" do short a API não preenche: escolha o vídeo
longo no YouTube Studio (short → Vídeo relacionado).
**Chamada no short (começo e fim):** todo short mostra "Assista ao estudo completo / Toque no link do vídeo" por 3,5 s no começo e nos
últimos 5 s (o mesmo visual da chamada das partes, sem o "Parte N/T", o "Continua na Parte N" nem o @ do canal; as partes do TikTok não mudam).
A do começo entra no primeiro trecho livre do centro até ~8 s (se um painel da Bíblia ocupa o começo, ela espera; sem espaço, fica só a do fim e o `gerar` avisa).
O "link do vídeo" é o Vídeo relacionado acima: escolha-o no Studio.
Para mudar: `"short": { "chamada": { "rotulo": "...", "texto": "...", "duracao": 5, "abertura": { "entra": 0.6, "duracao": 3.5 } } }` no perfil;
`"abertura": false` tira só a do começo; `"chamada": false` tira as duas.
A do fim é pequena, na altura do pescoço (acima das listas e frases; os botões do YouTube cobrem o alto da tela), sem a capa: não corta nenhum texto e, se a capa do vídeo mudar, o short continua valendo.
**Linha do link:** uma linha na cor de destaque, rente à borda de baixo (sob o link do Vídeo relacionado), surge e pisca com a chamada do começo, fica fraca com um pulso a cada 9 s e pisca forte na do fim.
No perfil: `"linha": { "pulso": 9 }`, `"alto": true`, `"capa": false`. Para voltar à capa com seta: tire `linha` e `alto` e ponha `"capa": true`; aí o texto que cairia em cima da chamada sai antes ou não entra no short, com aviso.
Nas partes do TikTok, o texto que cairia em cima do "Continua na Parte N" sai antes ou não entra, com aviso. A cena completa nunca muda.
**Miniatura:** ponha `thumbnail.jpg` (ou `.png`, até 2 MB, 1280×720) na pasta do vídeo. Só vale para o vídeo completo (nos shorts o YouTube
ignora) e exige o canal verificado por telefone (YouTube Studio → Configurações → Canal → Qualificação de recursos).
**Capa pelo roteiro:** o roteirista escreve a seção "### Capa do YouTube" (texto da capa de 1 a 3 palavras, cor dominante e o prompt).
No `preparar`, o programa cria `capa-prompt.txt` na pasta do vídeo: cole o prompt no Leonardo AI / Midjourney e salve a imagem
escolhida ali mesmo como `capa.jpg` (1280×720, até 2 MB). O arquivo também avisa se a capa repete palavra do título.
Se a capa já estiver pronta, ponha-a na `base` junto com o roteiro e as cenas (`capa.png`, `capa.jpg` ou `.webp`): o `preparar`
converte para `capa.jpg` 1280×720 até 2 MB e guarda o original como `capa-original.*`.
**Playlist dos shorts:** cada vídeo ganha uma playlist só com os shorts dele, **"Shorts | <título do vídeo>"** (pública, com o link
do vídeo completo na descrição). O próximo vídeo cria a dele. O link fica no `publicado.json` ("playlist").
No `.env`: `YT_PLAYLIST_SHORTS` muda o modelo do nome (`{titulo}` = título do vídeo; sem `{titulo}`, vira uma playlist só para todos);
`YT_PLAYLIST_PRIVACIDADE` (publico / nao-listado / privado); `YT_PLAYLIST_SHORTS=nenhuma` desliga. Se a playlist falhar, os vídeos não
se perdem: rode o `18` de novo e ele só põe na playlist o que faltou. Short agendado entra na playlist já, mas só aparece lá quando for publicado.
**Feito com IA:** todo vídeo vai com a marcação do YouTube "conteúdo alterado ou sintético" (avatar e imagens feitos por IA).
Para desligar: `YT_GERADO_POR_IA=nao`.

**Configuração (uma vez só, uns 15 minutos):**
1. Entre em https://console.cloud.google.com com a conta Google do canal → crie um projeto (ex.: `dialogo-diario`).
2. "APIs e serviços" → "Biblioteca" → procure **YouTube Data API v3** → **Ativar**.
3. "Tela de consentimento OAuth" (ou "Google Auth Platform"): tipo **Externo**, nome do app (ex.: Diálogo Diário Envio), seu e-mail
   nos campos de contato. Em "Público-alvo" → "Usuários de teste", adicione o e-mail da conta do canal.
   O app fica "Em teste": a permissão **vence a cada 7 dias** (rode o `19` de novo uma vez por semana; 1 minuto).
   Para não vencer, é preciso **Publicar app** ("Em produção"), e o Google só libera o botão com página inicial e política de
   privacidade num site seu (ex.: GitHub Pages). Não precisa mandar para verificação: o app é só seu.
4. "Credenciais" (ou "Clientes") → **Criar ID do cliente OAuth** → tipo **App para computador** → criar → **Baixar JSON**.
   Salve o arquivo (`client_secret_....json`) aqui na pasta `fase1` (ele nunca vai para o GitHub).
5. `projeto.cmd` → qualquer nome → `19`. O navegador abre: escolha a conta **do canal** (se o canal é uma conta de marca, escolha o canal);
   no aviso "O Google não verificou este app" clique em **Avançado → Acessar (não seguro)** e depois em **Continuar/Permitir**.
   O programa mostra o nome do canal autorizado e guarda a permissão no `.env` (`YT_REFRESH_TOKEN`). Depois pode apagar o JSON baixado.
6. Opcional, no `.env` (modelo em `instalar/.env.exemplo`): `YT_HORA_VIDEO` (18:00), `YT_HORAS_SHORTS` (08:00,10:00,12:00,14:00,16:00,20:00,21:00),
   `YT_PRIVACIDADE` (privado / nao-listado / publico), `YT_CATEGORIA` (22 Pessoas e blogs; 27 Educação), `YT_RODAPE` (texto no fim de toda descrição).

**Agendamento:** o vídeo entra no dia escolhido às `YT_HORA_VIDEO`; os shorts, um por horário de `YT_HORAS_SHORTS`, sempre DEPOIS do vídeo
(o resto do dia e o dia seguinte). Com 7 horários e até 7 shorts, os shorts de um vídeo acabam antes dos do vídeo do dia seguinte.
Agendado fica "privado" até a hora, e o YouTube publica sozinho. Para mudar um horário depois, use o YouTube Studio.

**Limites:** desde 2026 os envios têm cota própria na API (cerca de 100 por dia): 1 vídeo + 7 shorts cabe com folga.
Se aparecer "limite diário", a cota volta à meia-noite do Pacífico (5h em Brasília); rode de novo depois. Desde 02/11/2026 o Google
não prende mais em "privado" os vídeos enviados por apps não verificados. Mesmo assim, confira o primeiro envio no Studio.
Se der "a permissão venceu": rode o `19` de novo (no modo teste isso acontece a cada 7 dias).
Se der "a permissão guardada é antiga e não deixa mexer em playlists": rode o `19` de novo (desde 07/12/2026 ele pede a permissão
"gerenciar sua conta do YouTube", que inclui enviar e mexer em playlists).

**Configuração atual (02/12/2026):** conta do canal no Google Cloud, projeto "My First Project", app "Diálogo Diário Envio" (Externo,
**em teste**, usuário de teste = a conta do canal), cliente "orquestrador-fase1" (app para computador). A conta tem dois canais:
no `19`, escolha **Diálogo Diário**.

Linha de comando: `node orquestrador/cli.js publicar <pasta-do-video> [--sim] [--privado|--nao-listado|--publico] [--agendar] [--dia AAAA-MM-DD|amanha] [--so-video|--so-shorts]`
e `node orquestrador/cli.js youtube-login [client_secret.json]`.

## 10. Postar no TikTok

`projeto.cmd` → pasta do vídeo → `20` (depois do `16` finalizar com S). O programa manda tudo como **rascunho** para o app do TikTok
no celular (testado em 07/12/2026). Lá você confere, cola o texto e posta. Ele pergunta **o que** mandar:
- **T** (ou Enter) = tudo: as **4 partes** e as **mídias** da pasta `tiktok` do vídeo (abaixo);
- **P** = só as partes;
- **M** = só as mídias (ex.: as partes já foram postadas, ou é um vídeo só de divulgação).

Os shorts são do YouTube e não vão. Para mandar os shorts também, use `--com-shorts` na linha de comando.

1. Ele mostra o que vai, na ordem, e pergunta se manda. Manda um de cada vez, esperando o TikTok receber o anterior.
2. No celular, no **app comum do TikTok** (o rascunho não aparece no TikTok Studio): Caixa de entrada → notificações do sistema.
   Toque em cada aviso e poste **na ordem** (ou salve como rascunho). Não dá para agendar por esse caminho.
3. Os textos (título, descrição e hashtags de cada post), na ordem de postar, ficam em `projetos/<video>/tiktok-legendas.txt`. O `finalizar` já grava esse arquivo (partes + texto do carrossel, mesmo sem as imagens), para quem posta à mão pelo PC; a opção 20 só o atualiza.
   A API não deixa o programa preencher a legenda.
4. **TikTok no acervo:** o `arquivar` (opção 11) manda, além do backup, um pacote **"TikTok · <video>"** para o acervo privado: as partes, as mídias que você pôs em `<video>/tiktok` (o carrossel vira `carrossel-01.png`, `carrossel-02.png`…) e o `tiktok-legendas.txt`. Para postar pelo PC: abra o acervo no GitHub (Releases), entre no pacote do vídeo e baixe os arquivos. Ponha o carrossel em `projetos/<video>/tiktok/carrossel` **antes** de arquivar.

**Mídias (clipe de divulgação, cartões, carrossel).** Ponha em `projetos/<video>/tiktok`:
- um vídeo (`.mp4`, `.mov`, `.webm`) = 1 post de vídeo (ex.: `clipe-divulgacao.mp4`): vai como rascunho, igual às partes;
- uma imagem (`.jpg`, `.png`, `.webp`) = 1 post de foto (ex.: `cartao-lembrai-vos.png`);
- uma subpasta com imagens = 1 **carrossel** (as imagens na ordem do nome: `1.jpg`, `2.jpg`, … até 35).

**Carrossel pelo roteiro.** O roteirista escreve a seção "### Carrossel do TikTok" (prompt para o Canva + Título, Descrição e Hashtags).
No `preparar`, o programa cria em `tiktok/`: `_prompt-carrossel-canva.txt` (cole no Canva), a pasta `carrossel/` (baixe nela as imagens
01, 02, … do Canva) e `carrossel.txt` (o texto do post, já no formato abaixo). Se não fizer o carrossel, apague a pasta vazia.
**Marca do canal.** Toda mídia extra (carrossel, cartões, foto) leva "@DialogoDiarioOficial" pequena, num canto limpo (sem texto ou
rosto por trás), sempre no mesmo lugar. Se o prompt do roteiro não citar a marca, o `preparar` acrescenta essa regra ao prompt do Canva.

**Foto e carrossel, por enquanto, você posta pelo app.** A API do TikTok só aceita foto vinda de um endereço de internet verificado
pelo dono do app (não aceita o arquivo do computador). O programa avisa e deixa o texto pronto no `tiktok-legendas.txt`.

O texto de cada mídia fica num `.txt` com o mesmo nome (`clipe-divulgacao.txt`). No carrossel, use `carrossel-licoes.txt` ao lado
da pasta ou `legenda.txt` dentro dela. Formato (todo vídeo novo já vem com o modelo `tiktok/_MODELO-de-legenda.txt`; o original fica em `canal/tiktok-modelo-de-legenda.txt`):
```
Título: 3 lições da mulher de Ló          (só foto e carrossel têm título no TikTok; até 90 caracteres; pode omitir)
Descrição:
Ela já estava fora de Sodoma e mesmo assim olhou para trás.
Hashtags: #estudobiblico #genesis #mulherdelo
```
Também vale só o texto, sem rótulos. Se não houver nenhuma `#`, as hashtags do canal entram no fim. Sem `.txt`, a legenda é o nome da
história mais as hashtags.

Ordem: pelo nome. O que começa com `antes-` (ex.: `antes-teaser.mp4`) vai ANTES das partes; o resto vai depois.

**Legendas.**
- Parte: "Estudo Bíblico : nome da história | Parte N/T" (o começo muda com `TT_PREFIXO_PARTE` no `.env`), a chamada "Continua na Parte N+1 (no perfil)" e as hashtags. Na última, a chamada é
  "Fim! Assista desde a Parte 1 no perfil".
- Short: o título dele (seção `### Publicação` do roteiro), "A história completa está em partes no perfil" e as hashtags.
- Hashtags das partes = só `TT_HASHTAGS` do `.env` (padrão `#estudobiblico #jesus #deus #fe #biblia`). Shorts e mídias somam
  as do campo `**Hashtags:**` da seção Publicação do roteiro.
- `TT_RODAPE` põe um texto fixo antes das hashtags.

**Limites.** No máximo **5 rascunhos esperando** a cada 24 h; cada vídeo pode ter até 10 min.
- Ao bater o limite, o programa para sem erro. Poste (ou apague) os rascunhos que estão no app e rode o `20` de novo.
- O que já foi não vai de novo (fica em `projetos/<video>/tiktok.json`).
- Se a internet cair no meio, rode de novo: o arquivo que estava indo começa de novo, e os que já foram não vão de novo.

**Configuração (uma vez só, uns 20 minutos; feita em 07/12/2026 — funcionou no modo Sandbox, sem análise do TikTok):**
1. Em https://developers.tiktok.com → **Gerenciar apps**, o app **Dialogo Diario Envio** já existe. NÃO use a parte **Production**
   nem o botão **Submit for review**: tudo fica no **Sandbox**.
2. No topo do app, clique em **Sandbox** → sandbox **teste**. Em **App details**: descrição, ícone, **Platforms = Desktop** e os links
   (o TikTok exige mesmo no sandbox; as páginas estão no GitHub Pages, pasta `docs/` do repositório):
   - Web/Desktop URL: `https://rickhre.github.io/diadia-fase1/`
   - Terms of Service URL: `https://rickhre.github.io/diadia-fase1/termos.html`
   - Privacy Policy URL: `https://rickhre.github.io/diadia-fase1/privacidade.html`
3. **Products** → **Add products**: **Login Kit** e **Content Posting API** (com **Direct Post desligado**).
   No Login Kit, aba **Desktop**: Redirect URI `http://127.0.0.1:3455/callback/` (exatamente assim, com a barra no fim).
4. **Scopes**: `user.info.basic` e `video.upload` entram sozinhos com os produtos. Não adicione outros.
5. **Sandbox settings → Target Users → Add account**: a conta do TikTok do canal (**dialogodiario**). Depois, **Apply changes**.
6. Em **App details** do sandbox, copie a **Client key** e o **Client secret** (os do Sandbox, não os de Production) para o `.env`:
   `TT_CLIENT_KEY=` e `TT_CLIENT_SECRET=` (modelo no `instalar/.env.exemplo`). Nunca mande essas chaves no chat.
7. `projeto.cmd` → qualquer nome → `21`. O navegador abre: entre na conta do canal e clique em **Autorizar**. O programa mostra o nome
   da conta e guarda a permissão no `.env` (`TT_REFRESH_TOKEN`). O TikTok troca esse token a cada uso, e o programa regrava a linha sozinho.
   A permissão dura meses. Se aparecer "a permissão venceu", rode o `21` de novo.
   Porta 3455 ocupada? Mude `TT_PORTA` no `.env` e o Redirect URI do app para a mesma porta.
   Para trocar de conta ou de chaves: mude no `.env` e rode o `21` de novo. No sandbox, só as contas em Target Users podem ser autorizadas.

Linha de comando: `node orquestrador/cli.js tiktok <pasta-do-video> [--sim] [--so-partes|--so-midias] [--com-shorts|--so-shorts]` e `node orquestrador/cli.js tiktok-login`.

## Regras importantes
- **Uma Folha Mestre por bloco** importado no Blueprint.
- **Partes do TikTok** (`parte-1` … `parte-4`): o rascunho cria uma por cena, a cena INTEIRA em `9:16` com o visual dos shorts, o selo
  "PARTE N/T" + nome da história (do Título Sugerido) no topo à direita, fade nas duas pontas e, menos na última, a chamada
  "Continua na Parte N+1" nos últimos ~3 s (só texto). Nos últimos 6 s de toda parte aparece, discreta e centralizada na altura
  do peito (acima da legenda, sem cobrir o rosto), a chamada "Estudo completo no canal / @DialogoDiarioOficial"
  (texto no perfil: `"parte": { "canal": { "rotulo", "arroba", "duracao" } }`; `"canal": false` desliga). Saem em `cenaN/renders/parte-N.mp4`, vão para o acervo e NÃO vão para o YouTube; vão ao TikTok pela opção `20` (seção 10).
- **Shorts** são saídas `9:16` com `de`/`ate` (frases da fala). O corte recomeça do zero e as imagens daquele trecho são recortadas para 9:16.
- **Legenda**: por padrão ligada no 9:16 e desligada no 16:9 (perfil). Vale forçar por folha (`"legenda": { "ativa": false }`) ou por saída (`"legenda": true`). **Sempre some enquanto um painel (destaque ou referência) está na tela.**
- **Preview obrigatório**: o render só aceita uma saída aprovada; se a composição mudar depois da aprovação, é preciso aprovar de novo.
- Erros e avisos aparecem em `relatorio.txt`, sempre pelo `id` do evento.
- Revisão automática (antes do render): o `gerar` confere o vídeo de cada cena e escreve no `relatorio.txt`, na parte
  "REVISÃO AUTOMÁTICA", o que achou: ícone da Bíblia sem o texto ou que some antes do fim da leitura, número na tela
  diferente do falado, tela parada mais de 7 s, imagem sem título, imagem cujo recorte não pega nenhum rosto.
  O ícone curto e o número errado ele corrige sozinho na `folha-mestre.json` (uma vez, e diz "corrigido"); o resto você
  confere no vídeo. A revisão não aprova nada: assistir e aprovar continua com você.

## Folha Mestre v0.1 (resumo)
| Tipo | Âncora | Campos |
|---|---|---|
| `broll` | `de` + `ate` | `asset`, `movimento` (`nenhum`, `zoom_in_lento`, `zoom_out_lento`, `pan_esquerda`, `pan_direita`, `pan_cima`, `pan_baixo`: percorre a imagem na vertical, bom quando ela é quadrada e o 16:9 corta o alto ou o pé), `entrada`/`saida` (`corte`, `fade`), `foco` [x, y] (sem ele, o `gerar` acha os rostos e escolhe o recorte de cada formato sozinho), `titulo` (legenda na tela; `false` = sem) |
| `referencia` | `em` + `leitura: { de, ate }` (recomendado) · ou `de` + `ate` · ou `em` | `ref` ("Gn 24:12-14"), `texto` (opcional). Com `leitura`: a Bíblia abre no centro no `em`, vai para o canto superior esquerdo e fica até o fim da leitura; o painel sobe na leitura com o texto em karaokê (`texto` vira o título) |
| `destaque` | `de` + `ate` ou `em` | `texto` — painel com o texto e barra de destaque |
| `camera` | `de` + `ate` | `movimento` (`aproximar`, `afastar`, `deriva`) |

### Layout padrão do canal (`"perfil": "diadia-v2"`)
Paleta dourado suave + azul-noite, texto bíblico em serifada (Lora), avatar desliza para a direita quando um painel abre no 16:9,
zoom contínuo bem lento, aproximação automática quando entra palavra/número/tópico, trilha que abaixa na fala, sons em cada efeito
(biblioteca em `canal/`, veja `canal/LEIA-ME.md`), fade do preto no começo e para o preto no fim de cada cena.

| Tipo | Âncora | Campos | Onde aparece |
|---|---|---|---|
| `gancho` | `de` + `ate` ou `em` | `texto` | centro, véu escuro (abertura) |
| `palavras` | `de` + `ate` | `itens`: `["Sem", "Cam"]` ou `[{ "texto": "40 dias", "em": "a chuva caindo" }]` | lista numerada na lateral direita (itens de 1 a 3 palavras; mais dá aviso); cada item entra quando é falado |
| `contador` | `de` + `ate` | `itens` (mesmo formato) | cartão na lateral que troca a cada item ("Ano 1 → Ano 5 → Ano 20") |
| `numero` | `em` (ou trecho) | `valor` (número conta de 0 até ele; texto aparece pronto), `unidade`, `rotulo` | cartão na lateral |
| `topico` | `em` | `numero`, `texto` | faixa no terço inferior ("1 · O betume") |
| `citacao` | `de` + `ate` | `texto` (opcional; sem ele, mostra o que foi falado em karaokê) | centro, serifada itálica |
| `palavra` | `em` | `termo`, `original`, `significado` | painel ("Palavra original") |
| `encerramento` | `em` | `texto` (opcional) | centro até o fim, com o selo do canal |
| `frase` | `de`+`ate` ou `em` | `linhas` (texto ou `{texto, em}`, até 4), `texto`, `rotulo`, `realce` (trechos em dourado) | painel animado à esquerda, máx. 7 s: palavras sobem de trás de máscara quando faladas, realce dourado com brilho e sublinhado; o avatar desliza |
| `inscricao` | `em` ou `de`+`ate` | `texto` (padrão "Gostou do vídeo?"), `curtir`/`sino` (false desliga) | cartão no canto inferior esquerdo, 5,5 s: o cursor clica em Inscrever-se (vira "Inscrito"), no like e no sino; som `clique` em cada clique |
| `referencia` + `"painel": false` | `de` + `ate` | `ref` | só a Bíblia: abre no centro, vai para o canto e fica enquanto a passagem é comentada |

Todo evento aceita `"som": "pasta"` (trocar o som) ou `"som": false` (sem som). Na raiz: `"trilha": false` ou `{ "arquivo" (da pasta da cena) ou "canal" (música de `canal/trilhas`), "inicio", "volume" }`,
e `"transicao": { "entrada": true, "saida": true }`.
Trilha: a do roteiro (`**Trilha:** leberch` nas Sugestões de edição; o `preparar` grava na folha como `"canal"`), senão a de
`canal/trilhas/TRILHA-ATUAL.txt`. Toda música toca no mesmo volume por baixo da voz: o programa mede a loudness de cada uma
(fica em `canal/trilhas/.loudness.json`) e ajusta para a referência do perfil (`trilha.referenciaLufs`); `"volume"` na folha manda.
Para pôr uma música nova à disposição do roteirista: coloque o .mp3 em `canal/trilhas` e acrescente uma linha com o clima dela em
`prompts/PROMPT-TECNICO.md` (seção **Trilha:**).
Zonas da tela não podem ter duas coisas ao mesmo tempo (o relatório aponta).
Vídeo em cenas: uma pasta por bloco (`projetos/<video>/cena1`, `cena2`...) e `projeto.cmd` → `8` junta os renders.

Âncoras ignoram acentos, maiúsculas e pontuação. Frase repetida exige `"ocorrencia": n`. `antes`/`depois` deslocam em segundos.

## Estrutura
```
fase1/
  orquestrador/   cli.js · lib/ (folha, ancoras, plano, compilar) · perfis/diadia-v1.json · test/ (npm test)
  projetos/       um diretório por bloco: folha-mestre.json, transcricao.json, avatar.mp4, assets/
                  gerados: relatorio.txt, plano.json, saida/<id>/index.html (composição HyperFrames), renders/
```
