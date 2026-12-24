# Equipe — quem faz o quê (leia antes de começar qualquer conversa)

O canal é tocado por 5 frentes. Cada uma tem a sua área: **só mexe no que é dela** e deixa o que fez num arquivo fixo,
para a próxima conversa saber sem precisar perguntar. Aprovar vídeo e decidir é sempre do usuário.

| Frente | Onde roda | Pode mexer em | Entrega / onde registra |
|---|---|---|---|
| 1. Engenheiro | Claude Code (modelo mais forte), seção "Engenharia" | `orquestrador/`, `.github/`, prompts, `projeto.cmd`, documentação | código testado; **único que faz commit/push** (quando o usuário pede) |
| 2. Produção do vídeo | Claude Code, **uma conversa por vídeo**, seção "Produção" | só `projetos/<video>/` (folhas, insercao.json) | vídeo pronto para aprovar; cada correção em `canal/registro-de-correcoes.md` |
| 3. Roteiristas | Criadora: projeto do app (com a pasta `base`); Revisor e Técnica: Claude Code, seção "Roteiro" | Criadora: só `base/<video>/criadora.md` e a seção 1 da lista `base/_videos-do-canal.md`; Revisor: só `base/<video>/revisao.md`; Técnica: só `base/<video>/roteiro.md` | o Revisor confere a fala e o ângulo ("Status: OK" no revisao.md); a Técnica roda o verificador até "Status: OK" |
| 4. Analista do canal | Claude com o conector vidIQ, **uma vez por semana**, seção "Canal" | só `canal/relatorio-do-canal.md` e as seções 2 a 5 da lista `base/_videos-do-canal.md` | o que funcionou, temas, checagem de título e capa, risco de conteúdo repetitivo |
| 5. Publicação (YouTube + TikTok) | Claude Code, conversa curta, seção "Publicação" | só publicar/agendar (`publicar`, `tiktok`, TikTok Studio no navegador do app) e, só se o vídeo for programado ou público, a linha dele em `base/_videos-do-canal.md` | vídeos no ar, rascunhos no TikTok |

Para começar uma conversa de cada frente, use o prompt de `documentos/PROMPTS-INICIAIS.md`.

## Conversa gestora de cada seção (desde 24/12/2026)
Cada seção tem uma conversa gestora, que fica aberta: confere os arquivos, abre uma conversa nova por vídeo (ou por tarefa) e passa o pedido completo.
- **Confere antes de abrir:** usa os arquivos direto da pasta do projeto (`prompts/`, `canal/`, `documentos/`), que são sempre os mais novos.
  Anexo só para a conversa que não consegue abrir a pasta; nesse caso, pede ao usuário o anexo atualizado.
- **O pedido diz:** o papel da conversa, o nome do vídeo e a pasta, o que já está pronto, o que falta e quais documentos ler
  (o texto da frente em `documentos/PROMPTS-INICIAIS.md` é o ponto de partida).
- **Não decide pelo usuário:** não aprova cenas nem imagens, não autoriza gastos, não publica. O ok vem do usuário, não da gestora.
- **Não faz o trabalho do vídeo:** confere, abre e acompanha; quem mexe nos arquivos é a conversa do vídeo.
- **Produção: um vídeo por vez.** A gestora só abre o próximo quando o usuário mandar.

## O ciclo
Analista → Roteiristas (Criadora → Revisor → Técnica) → Produção → **usuário aprova** → Publicação.
Em paralelo: o registro de correções → Engenheiro, que transforma erro repetido em correção automática.

## Regras de passagem
- **Imagens antes do vídeo:** a Produção gera e confere as imagens, mostra a página `imagens-para-ver.html` e só monta o vídeo com o ok
  do usuário (o `produzir` para sozinho nesse ponto).
- **Produção** corrige o vídeo na folha e anota no registro (data, vídeo, cena, o que estava errado, o que fez).
  Não mexe no código: se precisa de mudança no programa, anota "PRECISA DO ENGENHEIRO" no registro.
- **Engenheiro**: quando um tipo de erro aparece **2 vezes** no registro, vira checagem em
  `orquestrador/lib/conferencia.js` (revisão automática antes do render) ou em `lib/verificador.js` (roteiro),
  e marca no registro "AUTOMÁTICO desde <data>".
- **Revisor**: só aponta (versículos, se o achado vale no original, o que a Bíblia não diz, o que vai gerar comentário);
  quem reescreve é a Criadora. A Técnica só começa com o `revisao.md` em "Status: OK".
- **Analista**: o resumo da semana (temas e ângulos que funcionaram, o que evitar) vai para o `canal/BRIEFING-CANAL.md`
  na parte de aprendizados, que a Criadora recebe junto com o prompt.
- **Lista de vídeos do canal** (`base/_videos-do-canal.md`, a única; todos leem): do que vem até o que já está público, em 5 seções
  (próximos; gravados; em produção; prontos ainda não públicos; públicos). Quando a situação muda, a linha passa para a outra seção.
  A Criadora cuida da seção 1, com o ok do usuário. A Analista cuida das seções 2 a 5 na conferência semanal com o canal (o normal é o
  vídeo ir em privado e o usuário publicar) e sugere temas ao usuário. A Publicação só mexe se ela mesma enviar o vídeo como programado
  ou público. Na fala, a Criadora só cita os públicos. O briefing traz ideias e números de busca, não a fila.
- **Publicação**: mudança na forma de publicar (novo campo, novo formato) é pedido ao Engenheiro, não código próprio.
- Nunca duas conversas mexendo nos mesmos arquivos ao mesmo tempo.

## Regras que valem para todas
As do `CLAUDE.md`: nunca rodar `aprovar`; nunca editar `transcricao.json` à mão; prompts de imagem só com o que deve aparecer;
perguntar antes de gastar (imagens, créditos do vidIQ); nunca pedir chave no chat; `.env` e `projetos/` fora do git.

## Outros canais
O canal de cartoon bíblico (quando começar) tem a sua própria seção e os seus próprios arquivos; não misture com o Diálogo Diário.
