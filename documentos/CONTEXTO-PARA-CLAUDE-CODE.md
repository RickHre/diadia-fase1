# Contexto para continuar no Claude Code (sessão local)

Leia também: `fase1/documentos/LEIA-ME.md` (como usar) e os documentos do projeto "BlueprintOrquestrador" no claude.ai
(`parecer-arquitetural-hyperframes.md` e o documento "Fase 1 — DiaDia V1: Folha Mestre → HyperFrames").

## Regras do projeto
- Pasta `blueprint/` é o app atual (navegador, Live Server). **Não remover nem quebrar nada nele.** Mudanças só reversíveis e coexistindo.
- A Fase 1 vive em `fase1/` e só **lê** o JSON que o Blueprint exporta (campo `fala` = palavras com tempo da Groq).
- Folha Mestre é externa: o Blueprint/orquestrador lê, valida, resolve e executa; não decide editorial.
- HyperFrames é o executor visual (motion, zoom, transições, composição, render). Não recriar o que ele já faz.
- Preview obrigatório: o render só aceita saída aprovada (hash do index.html).

## Estado em 30/11/2026
- Ambiente: Windows 10, Node 26.13.1, FFmpeg 9.0.2 (winget), HyperFrames 0.10.0 via npx, Chrome Headless Shell instalado pelo HyperFrames.
  PC fraco: i5-4210U, 2 núcleos, 7,9 GB RAM (doctor alerta memória baixa).
- Orquestrador (`fase1/orquestrador`, Node puro, `npm test` = 12 testes passando):
  `lib/folha.js` (validação v0.1) · `lib/ancoras.js` (frases → tempos) · `lib/plano.js` (regras do perfil, shorts, legenda) ·
  `lib/compilar.js` (plano → index.html HyperFrames) · `perfis/diadia-v1.json` · `cli.js` (gerar, preview, aprovar, render).
- Teste sintético validado de ponta a ponta: lint/check do HyperFrames sem erros de runtime; render rascunho do short 9:16 de 38,3 s
  levou 3 min 11 s (~5× tempo real) com imagem, som e eventos nos tempos certos.

## Pendências (em ordem)
1. ~~**Preview sem vídeo/som do avatar**~~ — **RESOLVIDO (30/11)**. Causa: o `index.html` registrava a timeline dentro de
   `async` depois de `await document.fonts.ready`; o Studio procura `window.__timelines["bloco"]` logo ao carregar e avisava
   "Root timeline not bound" (com a fonte do Google lenta no PC fraco, o player ficava sem controlar a mídia). Correção em
   `lib/compilar.js`: registro síncrono (o runtime do HyperFrames já espera as fontes antes de capturar) + teste no `npm test`.
   Conferido no Studio: aviso sumiu, avatar toca com som e em sincronia, painéis e timeline aparecem. Na 1ª abertura o Studio
   também cria um proxy leve do vídeo em `.transcode-cache` — se o preview ficar preto, aguarde terminar e recarregue.
   **A saída `short-oracao` foi recompilada → precisa aprovar de novo antes do render.**
2. **Teste com vídeo real** — **gerar OK (30/11)**. `transcricao.json` agora é a do trecho real (94 palavras, fala até 37,58 s).
   Folha reescrita para o texto real (a antiga ficou em `folha-mestre.v69s.json`): o trecho começa em "disse assim," (sem "Ele"),
   não tem as falas do servo/viagem; a Groq transcreveu "água. buscar" (ordem trocada) — a âncora de b3 usa isso.
   Eventos: r1 1,00→25,02 · b1 servo 3,96→8,72 · b3 poço 8,72→12,94 · b2 viagem 13,94→21,38 · c1 25,02→30,16 · d1 32,00→34,50.
   Preview conferido no Studio com o vídeo real (sem aviso de timeline). **Falta: o usuário ver o preview, aprovar e renderizar.**
3. **Efeito da referência bíblica com leitura** — **FEITO (30/11)**. Folha: `referencia` com `em` (a Bíblia abre no centro, a 50% da
   altura, com a referência; após ~1,4 s vai para o canto superior esquerdo, escala 0,5, e fica até o fim da leitura) + `leitura: { de, ate }`
   (o painel sobe no início da leitura com título = `texto` e o trecho lido em **karaokê**, páginas de 8 palavras no 9:16 / 10 no 16:9, sem buracos).
   A legenda de baixo só some durante a leitura. Parâmetros no perfil: `seloCanto`, `duracoes.seloCentro/seloMove`, `painel.fonteLeitura/palavrasLeitura`.
   Formato antigo (`de`/`ate` ou `em` sem leitura) continua igual. `npm test` = 16 testes. Conferido com `hyperframes snapshot`.
   **O usuário testou o trecho real (antes deste efeito): vídeo, legenda karaokê, imagens e Bíblia OK.** Falta ele ver o efeito novo no preview.
4. **Render remoto** (nuvem HeyGen descartada por créditos): GitHub Actions com Linux. **Decidido: repo público** (minutos ilimitados),
   **Montado (30/11)**: `.github/workflows/render.yml` (repo = pasta `fase1/`, nunca o `blueprint/`) + `cli.js render-remoto`
   (opções 6/7 do `projeto.cmd`). Entrada por **release rascunho** (só quem tem escrita vê), saída como artifact de 1 dia;
   no fim o comando apaga release, execução e artifact. HyperFrames fixado em 0.10.1 no runner (`HYPERFRAMES_VERSION`).
   gh instalado e logado (conta RickHre), repo criado e com push
   — feito em 30/11: repo público RickHre/diadia-fase1; teste com pacote fictício confirmou o download do rascunho
   (e que o rascunho não aparece para o público). **1º render real OK (30/11)**: short-oracao rascunho, 1080×1920, 37,9 s,
   com áudio, 2,1 min no GitHub (contra ~3 min no PC), MP4 baixado e release/execução/artifact apagados automaticamente.
5. **Layout padrão do canal — perfil `diadia-v2` (30/11, FEITO no código)**. Usuário aprovou todas as sugestões: paleta B (#E8C468 + #0E1626),
   serifada Lora no texto bíblico, painel 16:9 com avatar deslizando (`painel16x9: "deslocar"`), legenda 16:9 só via eventos de palavras,
   trilha com ducking (lane de volume pela fala), sons por categoria em `canal/sons/<categoria>/` (rodízio de variações), selo do canal
   (`canal/identidade/selo.png`), fade preto entre cenas, câmera automática + deriva contínua. Novos tipos: gancho, palavras, contador,
   numero, topico, citacao, palavra, encerramento, referencia `painel:false` (lib/layout.js; zonas de tela em lib/plano.js).
   `cli.js juntar <video>` concatena cena1..N. `FASE1_CANAL` aponta outra biblioteca (testes). `cli.js broll <cena>` (opção 9; o gerar também faz quando o insercao.json é mais novo que a folha) converte o insercao.json (segundos) em eventos `br1..` ancorados em frases (lib/insercoes.js; reimportar só troca os `br*`). preview/aprovar/render aceitam saída vazia quando só há uma. tipo `frase` (painel animado à esquerda, máx. 7 s, fonte Playfair Display, `realce` dourado). tipo `inscricao` (cartão com cursor clicando em inscrever/like/sino; som `clique`). transcrição: item com várias palavras é separado (correção no Blueprint); insercao casa .jpg com .png. sons e trilha sintéticos (canal/gerar-sons.py); trilha contínua entre cenas (cli.js cenaDoVideo), sobe no encerramento (`trilha.final`); som `biblia-fecha`. título do canal (perfil `titulo`: "Diálogo Diário", digitado na 1ª cena com som `digitar`, fixo a 55% nas demais; folha `"titulo": false` desliga). 9:16: número/contador a 47% da altura (fora do rosto); saída digitada como projeto mostra onde ela está (ondeEstaASaida). `npm test` = 26 testes.
   Conferido com transcrição SINTÉTICA da cena 1 (snapshots + `hyperframes audio`): tudo aparece; contador estreitado para não cobrir o rosto.
6. **Vídeo "Arca de Noé"**: concluído (4 cenas + 7 shorts renderizados no GitHub) e arquivado no repositório PRIVADO
   `diadia-acervo` (release `arca-de-noe`); a pasta saiu do PC. Fluxo do acervo: `cli.js arquivar <video> --apagar` (opção 11; lib/acervo.js).
   Imagens por IA: `cli.js imagens <cena>` (opção 10; lib/imagens.js): fal.ai, Z-Image Turbo padrão, prompts traduzidos para inglês
   (fal any-llm); chave FAL_KEY em `.env` (ignorado). Só gera o que falta; sem `--sim` só mostra plano e custo.
7. **Fluxo pela pasta base** (LEIA-ME §7): `cli.js preparar` (lib/roteiro.js lê o script; ":" do script = pausa, vira vírgula),
   `transcrever` (lib/whisper.js: upload initiate+PUT em rest.alpha.fal.ai, fal-ai/whisper chunk_level word, apaga o áudio;
   lib/corretor.js alinha com fala.txt), insercao com `"onde"` (âncora pelo começo; a imagem fica 7 s, DURACAO_ALVO, parando antes da próxima imagem, câmera, gancho, encerramento, borda de short ou fim da fala; insercoes.js),
   `revisao` (rascunho remoto SEM aprovação, paralelo, juntado em <video>-revisao.mp4), `aprovar-tudo` (só o usuário roda),
   `finalizar` (final só aprovadas + juntar + apaga rascunhos). Próximo vídeo: Abrão / Gênesis 15 (script em base/; paleta nova
   para combinar com o avatar novo, a definir ao ver o vídeo).
   **Abrão / Gênesis 15: CONCLUÍDO (02/12)** — `projetos/abrao-genesis-15`: completo 7 min 43 s + 7 shorts finais (paleta caramelo,
   14 imagens: 8 do script + 6 extras). Falta o usuário publicar e arquivar (opção 11).
   Lições: Z-Image não tem prompt negativo e "Avoid: X" FAZ X aparecer → só descrições positivas; "Onde inserir" precisa ser literal da fala.
   O GitHub deixou de listar rascunhos em /releases → workflow busca por `release_id` (commit b85e077).
8. Efeitos sonoros reais e logo: o usuário vai baixar (Pixabay/Freesound CC0) para `canal/` — ver `canal/LEIA-ME.md`.
9. **Paletas e shorts leves (02/12)**: biblioteca em `lib/paletas.js` (6 paletas; folha `"paleta"`), escolha automática no `preparar`
   pelo tom do cenário evitando as 2 últimas (`canal/paletas-usadas.json`, fora do git), comando `paleta <video> [nome]`.
   Render remoto de short leva avatar "leve" (preto antes do trecho, mesmos tempos; hash do index.html intacto): 113 → 17 MB.
   Prompt para a IA roteirista: `prompts/PROMPT-ROTEIRISTA.md`. `npm test` = 42 testes.
10. **Rascunho automático + produzir + CLAUDE.md (02/12)**: `lib/rascunho.js` (sem IA) monta eventos e shorts pela fala e pelas
   "Sugestões de edição" do roteiro (formato fixo no PROMPT-ROTEIRISTA); cada evento só entra se `montarPlano` continuar sem erro.
   Testado nas falas de Abrão: sai quase igual às folhas feitas à mão. `produzir` (opção 0) encadeia preparar → revisão e retoma.
   `preparar` usa a paleta sugerida pelo roteiro se não for uma das 2 últimas. Paleta oliva conferida na tela. `npm test` = 46 testes.
   O dia a dia está descrito em `CLAUDE.md` (para rodar num modelo mais barato).
11. **Publicação no YouTube (02/12)**: `lib/youtube.js` + `cli.js publicar <video>` (opção 18) e `youtube-login` (opção 19).
   YouTube Data API v3 com OAuth do canal (app para computador, PKCE, servidor em 127.0.0.1; escopos youtube.upload + youtube.readonly),
   refresh token no `.env` (`YT_*`). Envio "resumable" em pedaços de 8 MB com retomada (sessão salva em `publicado.json` → `pendentes`),
   ids em `<video>/publicado.json` (vai na receita do acervo). Textos: Título Sugerido + seção `### Publicação` do roteiro (descrição,
   tags, títulos dos shorts; PROMPT-ROTEIRISTA atualizado); capítulos pelas cenas; agendamento com `publishAt` (vídeo às YT_HORA_VIDEO,
   shorts depois dele nos YT_HORAS_SHORTS). API conferida em 02/12/2026: upload ≈ 100 unidades, cota própria de envios desde jun/2026;
   desde 02/11/2026 vídeos de app não verificado NÃO ficam presos em privado. Testes com fetch simulado (test/youtube.test.js), 56 no total.
   Falta: o usuário criar o projeto no Google Cloud e rodar a opção 19.
12. **Vídeo único (03/12)**: avatar gravado num arquivo só → `preparar` guarda `video-unico.mp4`; `transcrever` faz 1 Whisper do vídeo
   inteiro, corrige pelo script todo, `lib/divisao.js` acha o começo de cada cena e corta no meio da pausa (libx264 crf 16; o original
   tem keyframe a cada 10 s, corte sem recodificar não serve); cada cena ganha avatar.mp4 + transcricao-whisper.json (o resto do fluxo
   não muda). Encerramento do rascunho aceita "Nos vemos..." ou cai na última frase. 1º caso: Isaque / Gênesis 22 (`projetos/isaque-genesis-22`,
   paleta vinho sugerida; as sugestões do script vieram no formato antigo e foram convertidas à mão).
13. **TikTok como rascunho (07/12)**: `lib/tiktok.js` + `cli.js tiktok <video>` (opção 20) e `tiktok-login` (opção 21).
   Content Posting API oficial em modo upload (inbox, escopo video.upload): o vídeo vai para a caixa de entrada do app e o usuário posta.
   Escolha do usuário: sem Direct Post (exige auditoria; sem ela só SELF_ONLY e conta privada). Login Kit Desktop: PKCE com SHA-256 em HEX
   (regra do TikTok, diferente do Google), redirect fixo http://127.0.0.1:3455/callback/ (TT_PORTA); refresh token troca a cada renovação
   (o cli regrava TT_REFRESH_TOKEN no .env). Envio FILE_UPLOAD: até 64 MB num pedaço; acima, pedaços de 10 MB e o último leva a sobra;
   espera SEND_TO_USER_INBOX antes do próximo (ordem das partes). Máx. 5 rascunhos pendentes/24 h (spam_risk_too_many_pending_share):
   para sem erro, registro em `<video>/tiktok.json`, legendas em `<video>/tiktok-legendas.txt` (a API não aceita legenda no rascunho).
   Hashtags: TT_HASHTAGS + `**Hashtags:**` da seção Publicação. CONFIRMADO em 07/12: o modo Sandbox aceita o envio ao inbox (app
   "Dialogo Diario Envio", sandbox "teste", target user dialogodiario; as 4 partes de mulher-de-lo-genesis-19 chegaram, ~2,5 min cada).
   O TikTok exige termos/privacidade/site até no sandbox: páginas em `docs/` publicadas pelo GitHub Pages (rickhre.github.io/diadia-fase1).
   Na prática: o rascunho só aparece no app COMUM do TikTok (não no TikTok Studio), sem legenda e sem agendar.
   Tentamos um modo `tiktok-studio` (pasta para-tiktok, horários, Enter copia a legenda): o usuário não viu ganho real e ele foi
   tirado. Ficou só a API em rascunho (opção 20: T = partes + mídias, P = só partes, M = só mídias).
   Padrão do canal: no TikTok vão só as 4 partes (shorts = YouTube). Mídias feitas à mão (gerar por API sai caro) na pasta
   `<video>/tiktok` (vídeo, foto, carrossel = subpasta de imagens; texto em .txt; `antes-` = antes das partes); chave no
   registro = `tiktok/<nome>`. Vídeos vão por FILE_UPLOAD. Foto/carrossel pela API só com PULL_FROM_URL (content/init, PHOTO,
   MEDIA_UPLOAD, título até 90, descrição até 4000), de URL de domínio/prefixo verificado no portal ("URL properties"), em JPEG/WebP:
   ainda não feito (falta decidir onde hospedar); hoje o programa avisa e o usuário posta pelo app.
