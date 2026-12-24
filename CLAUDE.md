# Diálogo Diário — produção diária (Fase 1)

Canal de estudos bíblicos com avatar: 1 vídeo de ~10 min (4 cenas) + 4–7 shorts por dia. Este repositório monta tudo
a partir do script e dos vídeos do avatar. Fale com o usuário em português, de forma simples (não é programador).
Detalhes: `documentos/LEIA-ME.md` (uso) e `documentos/CONTEXTO-PARA-CLAUDE-CODE.md` (histórico e decisões).
**Equipe:** leia `documentos/EQUIPE.md` primeiro: cada conversa é uma frente (Engenheiro, Produção do vídeo, Roteiristas, Analista do canal,
Publicação) e só mexe na sua área. Correções de vídeo vão para `canal/registro-de-correcoes.md`; o relatório semanal para `canal/relatorio-do-canal.md`.

**Pastas:** `prompts/` (Criadora, Revisor, Técnica), `documentos/` (LEIA-ME, EQUIPE, prompts iniciais), `canal/` (briefing, relatório, sons, identidade),
`instalar/` (instaladores e `.env.exemplo`). Soltos ficam só `projeto.cmd` e este arquivo. `docs/` é o site público (privacidade e termos do TikTok): não ponha documento nosso lá.

## O dia a dia (o normal é só isto)
1. O usuário põe em `base/` o `script.txt` ou `roteiro.md` (feito em duas etapas: `prompts/PROMPT-CRIADOR.md` = história e fala; `prompts/PROMPT-REVISOR.md` = confere a fala e o ângulo, escreve `revisao.md` (não é roteiro; vai junto para o projeto); `prompts/PROMPT-TECNICO.md` = imagens, destaques, shorts, publicação, capa, sem mexer na fala; índice em `prompts/PROMPT-ROTEIRISTA.md`), `cena1.mp4` … `cena4.mp4`
   e, se já tiver, a capa (`capa.png/.jpg`: o `preparar` converte para `capa.jpg` 1280×720 ≤ 2 MB).
   Ou um vídeo só, de qualquer nome: o `transcrever` divide nas cenas sozinho (corta nas pausas entre as cenas).
   Vários vídeos de uma vez: uma subpasta por vídeo em `base/` (o nome dela vira o nome do projeto); `verificar`, `preparar` e `produzir`
   sem nome fazem todos, com o nome de uma subpasta só ela (`projetosDaBase`/`escolherDaBase`/`prepararBase` no cli.js).
   Antes de gravar: `verificar` (opção 22) confere o roteiro da base só pelo texto (`lib/verificador.js`: fala estimada + o mesmo rascunho).
   Repetição (`lib/repeticao.js`): o verificar e o comando `repeticao <pasta>` (o Revisor usa no criadora.md) comparam a fala com os vídeos anteriores
   (`canal/falas-anteriores/<video>.txt`, gravada no preparar, + base e projetos): frase repetida, expressão de sentido igual à do anterior, assinatura sumida em dois seguidos. Só avisos.
   Sem erro, o verificar grava `falas-heygen.txt` na pasta do vídeo (as falas para o HeyGen, com o cenário do avatar no topo: `canal/cenarios-avatar.md`; não é roteiro, vai junto no preparar).
   Vídeos do canal: `base/_videos-do-canal.md`, a lista única (próximos → públicos; quem atualiza cada seção está no EQUIPE).
   Vídeos citados: a Criadora lê a seção 5 dela (só os públicos) e lista em "**Referências:**"; a Técnica põe em "**Cards:**" da Publicação;
   o `publicar` grava `cards-youtube.txt` com o minuto de cada card (`tempoDosCards`, pela transcrição; a API não põe cards: o usuário põe no Studio).
   O `preparar` também confere: com erro, para sem mover nada (`--sem-verificar` pula); avisos em `<video>/verificacao-roteiro.txt`.
2. Rodar: `node orquestrador/cli.js produzir <nome-do-video>` (ou ele usa a opção `0` do `projeto.cmd`).
   Faz preparar → transcrever → rascunho das folhas → imagens por IA → **para, para o usuário ver as imagens** → b-roll → gerar → revisão no GitHub.
   Ordem do canal (o usuário vê as imagens ANTES de montar): `produzir <video> --sem-imagens --sem-revisao` (textos) → ajustar folhas e prompts →
   perguntar o gasto e gerar (`imagens projetos/<video>/cenaN --sim`) → conferir uma a uma e refazer as ruins → `imagens-ver projetos/<video>` e mostrar ao
   usuário a página `imagens-para-ver.html` → só com o ok dele, `produzir <video> --imagens-ok` (nunca use essa opção por conta própria; ela não gera nem gasta).
   O ok fica em `imagens/_ok.json`, por imagem (`lib/verimagens.js`): imagem nova ou refeita pede o ok de novo. Vídeo montado antes de 24/12/2026 não para.
   Retoma de onde parou: rodar de novo é seguro. `--sem-imagens` não gera imagens (pergunte antes de gastar, se não foi pedido).
3. Ler os avisos: `projetos/<video>/cenaN/relatorio-rascunho.txt`, `relatorio.txt`, `relatorio-transcricao.txt`.
   O `gerar` tem uma revisão automática do plano (`lib/conferencia.js`, seção "REVISÃO AUTOMÁTICA" do relatorio.txt):
   corrige sozinho na folha só os tipos seguros (selo da Bíblia curto, número diferente do falado), uma vez; o resto só avisa.
   Tipo novo de erro que o usuário apontar numa revisão: acrescente a checagem lá.
4. O usuário assiste `projetos/<video>/renders/<video>-revisao.mp4` (as 4 cenas) e pede ajustes.
5. Ajustes = editar `cenaN/folha-mestre.json` e rodar `node orquestrador/cli.js gerar projetos/<video>/cenaN`
   (depois `revisao projetos/<video>` de novo; `--shorts` só depois das 4 cenas aprovadas).
   O rascunho também cria `parte-N` em cada cena: a cena inteira em 9:16 para o TikTok ("Parte N/T" + chamada da próxima + "Estudo completo no canal @DialogoDiarioOficial" nos últimos 6 s, na altura do peito). Vai junto com os shorts (resposta S).
   Todo short tem "Assista ao estudo completo / Toque no link do vídeo" no começo (3,5 s, no primeiro trecho livre do centro) e nos últimos 5 s (perfil `short.chamada`; o link é o Vídeo relacionado, escolhido no Studio). No fim ela é pequena e fica acima das listas e frases, na altura do pescoço (`alto: true`; o alto da tela é dos botões do YouTube), sem a capa (`capa: false`), e não corta texto nenhum. Uma linha rente à borda de baixo, sob o link, surge e pisca no começo, pulsa a cada 9 s e pisca forte no fim (`linha`).
   Nas partes, texto que cairia em cima do "Continua na Parte N" sai antes ou não entra naquela parte, com aviso (`liberarFinal` no plano.js); a cena completa não muda.
6. **Aprovar é do usuário**, em duas etapas (padrão do canal): primeiro as 4 cenas (`aprovar-tudo`, opção 15 com N).
   Só com as 4 aprovadas: revisão dos shorts e partes (opção 14 com S), aprovar (15 com S), `finalizar` (16, N e S) e `arquivar` (11).
   O `produzir` renderiza só as 4 cenas; o programa recusa shorts/partes antes das cenas aprovadas.
7. Publicar: YouTube = `publicar <video>` (opção 18; vai privado por padrão).
   TikTok (opção 20) = `tiktok <video> [--so-partes|--so-midias]`: tudo vai como RASCUNHO pela API para o app comum do celular
   (o usuário posta lá; máx. 5 esperando/24 h; conta via `tiktok-login`, opção 21, chaves `TT_*` no `.env`, nunca no chat).
   Vão as 4 partes (shorts são do YouTube; `--com-shorts` inclui) e as mídias que o usuário faz à mão em `<video>/tiktok`:
   vídeo = post, imagem = foto, subpasta de imagens = carrossel, `.txt` de mesmo nome com `Título:`/`Descrição:`/`Hashtags:`,
   prefixo `antes-` = antes das partes. Foto/carrossel não vão pela API (exige URL verificada): ficam avisados para postar no app.
   Projeto novo nasce com `tiktok/` só com o modelo (de `canal/tiktok-modelo-de-legenda.txt`); o `arquivar` guarda a pasta
   no acervo (no pacote do TikTok, abaixo; também na receita) e apaga junto. Textos de tudo em `<video>/tiktok-legendas.txt` (o `finalizar` já grava, com o texto do carrossel mesmo sem as imagens; o usuário posta à mão pelo PC e agenda até 1 mês). O modo TikTok Studio do programa foi tirado (o usuário não viu ganho); desde 21/12/2026 a Publicação posta e agenda pelo TikTok Studio no navegador do app (login do usuário; carrossel já pronto em `tiktok/carrossel/`; registro em `tiktok-postados.txt`; prompt em PROMPTS-INICIAIS). LEIA-ME seção 10.
   Acervo: o `arquivar` cria dois releases no repositório privado: o backup (`<tag>`, sem as partes) e "TikTok · <video>" (`tiktok-<tag>`, `listarTiktok` em lib/acervo.js: partes + mídias de `<video>/tiktok` sem `_*`, com nomes soltos como `carrossel-01.png`, + `tiktok-legendas.txt`). O usuário baixa esse pacote pelo site e posta à mão pelo PC.
   Padrão visual do carrossel (modelos "foto" e "leitura", medidas, cores, rodapé com selo): `canal/carrossel-padrao.md`.
   Carrossel: o roteiro traz "### Carrossel do TikTok" (prompt do Canva + Título/Descrição/Hashtags); o `preparar` cria
   `tiktok/_prompt-carrossel-canva.txt`, `tiktok/carrossel/` (o usuário baixa as imagens do Canva ali) e `tiktok/carrossel.txt`.
   Marca: toda mídia extra (carrossel, cartões, foto) leva "@DialogoDiarioOficial" (sempre sem acento) e o selo do canal (`canal/identidade/selo-sem-fundo.png`, fundo transparente, enviado ao Canva como imagem; o `selo.png`, com fundo azul, é só dos vídeos) num lugar limpo; o `preparar` acrescenta essas
   regras ao prompt do Canva se o roteiro não citar a marca ou o selo (`comMarca` em lib/tiktok.js).
   Capa: "### Capa do YouTube" no roteiro → `capa-prompt.txt` na pasta do vídeo; o usuário gera a imagem fora e salva `capa.jpg`
   (o `publicar` envia como miniatura). Regra do canal: o título pergunta (aplicação para a vida; personagem só em passagem conhecida), a capa dá a pista, nunca a resposta completa (1–3 palavras, nunca repete o título; luz, pose e personagens seguem a história).

## Regras que não podem quebrar
- Nunca rode `aprovar`/`aprovar-tudo` por conta própria: a aprovação é o "ok" do usuário (hash do `index.html`).
- Nunca edite `transcricao.json` à mão; para refazer a correção sem custo: `transcrever <video> --corrigir`.
- Transcrição = alinhamento do roteiro no áudio (padrão desde 16/12/2026; na Dina acertou todas as diferenças com a Groq conferidas pelas pausas):
  roda no GitHub (workflow `alinhar.yml`, uma máquina por cena, sem custo; precisa do `gh` logado), o PC fica livre.
  Se falhar: no PC (se o `instalar/instalar-alinhador.cmd` foi rodado), senão Whisper (Groq). `--alinhar-pc`/`--whisper` ou `TRANSCRICAO=` no `.env` escolhem outro.
- Âncoras (`em`, `de`, `ate`) são trechos LITERAIS da fala; precisam ser únicos (senão use `"ocorrencia"`). O `ate` é procurado depois do `de`.
- Regra dos 7 s: no máximo ~7 s sem estímulo na tela. Os destaques vêm do roteiro ("**Destaques:**": texto com 3 itens = `palavras`
  numa lista numerada na lateral direita (só listas de 3, itens de 1 a 3 palavras: resumo, não a frase; mais que isso dá aviso; padrão do canal); texto com 1 ou 2 itens e assinatura = `frase` com `"estilo": "assinatura"`; texto com 4 itens, "1º detalhe" e painel = `frase` (linhas de até 4 palavras, resumo; mais dá aviso); grave = `camera` + som `impacto`); a rede de segurança acha listas anunciadas e repetições; o que
  ainda sobrar vazio ganha uma aproximação leve do avatar no `gerar` (respiro). Valide pela cena 1 antes das outras.
- Tempo para fixar: o último item de lista/frase fica ~1,8 s na tela (`segurarDestaques` no plano.js, `duracoes.segurarDestaque`), sem encavalar no próximo texto (colado nele = aviso).
  Imagens em sequência: cada uma fica ~3,5 s (`SEQUENCIA_ALVO` no insercoes.js: a próxima entra um pouco depois, dentro do trecho dela).
- Painel (`frase` à esquerda, move o avatar) só nos momentos-chave: 2 ou 3 por cena; mais de 3 dá aviso (`PAINEIS_MAX`, `perfil.frase.maxPorCena`).
  O resto é assinatura (`"estilo": "assinatura"`): canto inferior direito, só no 16:9, sem mover o avatar; nos shorts e partes sai como o painel de sempre.
  Nunca divide a tela com outro texto: espera sair (`encaixarAssinaturas` no plano.js); se a fala passou ou não dá tempo de ler, fica de fora com aviso.
- No 9:16 os textos ficam fora dos botões do YouTube/TikTok: à esquerda de ~83% da largura abaixo de ~55% da altura, acima de ~85% da altura e, no topo, abaixo de ~15,5% nos shorts (nome do canal à direita: ~9%) e de ~6% nas partes (medidas no layout.js).
- Uma `frase` dura no máximo 7 s; zonas da tela não podem se sobrepor (o `gerar` diz quem conflita, pelo `id`).
- Prompts de imagem: só descrições positivas (o gerador Z-Image não entende "avoid"/"no X": citar X faz X aparecer).
- Commit/push só quando o usuário pedir. `canal/paletas-usadas.json` e `projetos/` ficam fora do git.
- Testes: `cd orquestrador && npm test` (precisa passar antes de qualquer commit).

## Tipos de evento mais usados (perfil diadia-v2)
`gancho` (texto, centro) · `palavras` (itens com `em`) · `frase` (`linhas` [{texto, em}], `realce`, `estilo`: `assinatura`) · `citacao` (de/ate; mostra a fala) ·
`referencia` (`ref`; `painel: false` = só o selo no canto; ou `em` + `leitura: {de, ate}` = painel com karaokê) ·
`numero` (`valor`, `rotulo`) · `inscricao` (`texto`, `duracao`) · `encerramento` (`em`) · `broll` (vem do `insercao.json`; ids `br*`; `titulo` = legenda na tela, vem do "NN — Título" do roteiro só no 16:9 (shorts e partes não têm), no trecho da imagem sem outro texto na tela (mín. 2 s); a imagem fica 7 s, menos se esbarrar na próxima imagem, câmera, gancho, encerramento ou borda de short; recorte pelos rostos: sem `foco` escrito, o `gerar` acha os rostos (OpenCV no PC, `.rostos/` criado sozinho; `lib/rostos.js`) e escolhe o recorte de cada formato com as cabeças na tela durante o zoom; no 9:16 nem sempre cabem todos (o relatorio.txt lista em "Rostos:"); `foco` à mão manda; imagens em sequência (a partir de 2,5 s uma da outra) ou a menos de 1,5 s emendam num corte seco, sem o avatar piscar).
Trilha: a do roteiro (`**Trilha:** leberch|andriig|cinematic|neutral`, gravada na folha como `trilha.canal`), senão a de `canal/trilhas/TRILHA-ATUAL.txt`
(sem ele, a última colocada na pasta). O volume é igualado pela loudness de cada música (`perfil.trilha.referenciaLufs`); `trilha.volume` na folha manda.

## Quando algo der errado
- Erro de âncora: o `relatorio.txt` mostra "mais parecido: ..."; copie o trecho certo de `fala.txt`.
- Render remoto falhou: veja `projetos/<video>/.logs/*.log`; `render-remoto` precisa do `gh` logado.
  Comandos longos seguram o PC acordado (`lib/acordado.js`, SetThreadExecutionState por um PowerShell auxiliar).
  Envios: 3 por vez só na parte do PC (`PARALELO`; a vaga libera quando o log do filho mostra "Render rodando no GitHub", `SINAL_ENVIADO`); os renders no GitHub correm juntos; o corte do avatar dos shorts é feito no GitHub (`aplicarCorte` no `render`; `CORTE_NO_PC=1` volta ao PC).
  O workflow usa o código do GitHub: mudança em `montarPacote`/`aplicarCorte` só vale depois do push.
- Mudança no código do orquestrador (bug, recurso novo): explique ao usuário e sugira fazer numa sessão com o modelo mais forte.
