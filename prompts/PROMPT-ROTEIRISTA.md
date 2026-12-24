# Roteiro em duas etapas (duas conversas de IA)

Desde 16/12/2026 o roteiro é feito por duas IAs, cada uma com um prompt:

1. **Criadora** — `prompts/PROMPT-CRIADOR.md` (+ o `canal/BRIEFING-CANAL.md` logo depois): só a história, o título e a fala das 4 cenas.
   Toda a atenção vai para o estudo (o ângulo pouco conhecido, o ritmo, as pausas), sem regra de formato pesando.
1b. **Revisor** — `prompts/PROMPT-REVISOR.md` (Claude Code, seção Roteiro): lê o `criadora.md` e escreve `revisao.md` com o que está
   errado ou arriscado (versículos, achado que só vale na tradução, o que a Bíblia não diz). Não reescreve: a Criadora corrige.
2. **Técnica** — `prompts/PROMPT-TECNICO.md` + o texto que a criadora entregou: fichas, imagens, destaques, shorts, publicação,
   carrossel e capa, no formato que o programa lê. A fala é intocável: ela copia as cenas como recebeu.
3. Salve a resposta da técnica como `base/roteiro.md` e rode a opção `22` do `projeto.cmd` (verificar).
   Com erro ou aviso, cole o relatório de volta na conversa da técnica (ela corrige só os campos dela);
   erro na FALA volta para a criadora. Quando der "Status: OK", grave o avatar com a fala do roteiro.

Por que duas: escrever bem e seguir um formato rígido ao mesmo tempo dividia a atenção da IA; os erros de formato
(trecho copiado diferente da fala, leitura sem aspas fechadas) apareciam só depois da edição.
