@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Projetos disponiveis:
dir /b /ad projetos
echo.
echo (video em cenas: digite pasta\cena, ex.: arca-de-noe\cena1)
echo (opcao 12 ou 0 com video novo na pasta base: digite o nome que o projeto vai ter)
set /p PROJ=Nome do projeto (pasta em projetos): 
echo.
echo  1 = gerar (valida a folha, resolve ancoras, gera as composicoes)
echo  2 = preview de uma saida
echo  3 = aprovar uma saida (depois de conferir o preview)
echo  4 = render final de uma saida aprovada
echo  5 = render rascunho (rapido, qualidade menor)
echo  6 = render final no GitHub (remoto; o PC fica livre)
echo  7 = render rascunho no GitHub
echo  8 = juntar as cenas renderizadas num video so (digite so a pasta do video, ex.: arca-de-noe)
echo  9 = importar as imagens do insercao.json para a folha (b-roll)
echo 10 = gerar por IA (fal.ai) as imagens do insercao.json que faltam
echo 11 = arquivar o video concluido no acervo privado do GitHub e tirar do PC (digite so a pasta do video)
echo  --- fluxo pela pasta base (digite so a pasta do video) ---
echo 12 = preparar: script.txt e cenaN.mp4 da pasta base viram o projeto
echo 13 = transcrever as cenas (Whisper do fal.ai + correcao pelo script)
echo 14 = revisao: rascunhos no GitHub, juntados num video para voce assistir
echo 15 = aprovar tudo (depois de assistir a revisao)
echo 16 = finalizar: render final das aprovadas, juntar e apagar rascunhos
echo 17 = rascunho das folhas (eventos e shorts a partir da fala e das sugestoes do roteiro)
echo  --- YouTube (digite so a pasta do video) ---
echo 18 = publicar no YouTube o video completo e os shorts finais (privado ou agendado)
echo 19 = conectar ao canal do YouTube (uma vez so; abre o navegador)
echo  --- TikTok (digite so a pasta do video) ---
echo 20 = TikTok: preparar as partes (e shorts) para agendar no TikTok Studio, ou mandar como rascunho ao app
echo 21 = conectar a conta do TikTok (uma vez so; so para o modo rascunho; abre o navegador)
echo  --- tudo de uma vez ---
echo  0 = produzir: preparar, transcrever, rascunho, imagens, b-roll, gerar e revisao (retoma de onde parou)
set /p ACAO=Acao: 
if "%ACAO%"=="8" (
  node orquestrador\cli.js juntar "projetos\%PROJ%"
  pause
  goto :eof
)
if "%ACAO%"=="10" goto :imagens
if "%ACAO%"=="0" goto :produzir
if "%ACAO%"=="17" (
  node orquestrador\cli.js rascunho "projetos\%PROJ%"
  pause
  goto :eof
)
if "%ACAO%"=="12" (
  node orquestrador\cli.js preparar base "%PROJ%"
  pause
  goto :eof
)
if "%ACAO%"=="13" (
  node orquestrador\cli.js transcrever "projetos\%PROJ%"
  pause
  goto :eof
)
for %%A in (14 15 16) do if "%ACAO%"=="%%A" goto :lote
if "%ACAO%"=="11" goto :arquivar
if "%ACAO%"=="18" goto :publicar
if "%ACAO%"=="20" goto :tiktok
if "%ACAO%"=="21" (
  node orquestrador\cli.js tiktok-login
  pause
  goto :eof
)
if "%ACAO%"=="19" (
  node orquestrador\cli.js youtube-login
  pause
  goto :eof
)
if "%ACAO%"=="9" (
  node orquestrador\cli.js broll "projetos\%PROJ%"
  pause
  goto :eof
)
if "%ACAO%"=="1" (
  node orquestrador\cli.js gerar "projetos\%PROJ%"
  if errorlevel 1 (
    echo.
    echo *** NADA FOI GERADO. O preview continua mostrando a versao anterior. Corrija os erros acima. ***
  )
  pause
  goto :eof
)
echo.
set "SAIDA="
set NSAIDAS=0
for /f "delims=" %%S in ('dir /b /ad "projetos\%PROJ%\saida" 2^>nul') do (
  set /a NSAIDAS+=1
  set "UNICA=%%S"
)
if "%NSAIDAS%"=="1" (
  set "SAIDA=%UNICA%"
  echo Saida: %UNICA%
  goto :executar
)
echo Saidas geradas para %PROJ%:
dir /b /ad "projetos\%PROJ%\saida" 2>nul
set /p SAIDA=Nome da saida (ex.: completo):
:executar
if "%ACAO%"=="2" node orquestrador\cli.js preview "projetos\%PROJ%" "%SAIDA%"
if "%ACAO%"=="3" node orquestrador\cli.js aprovar "projetos\%PROJ%" "%SAIDA%"
if "%ACAO%"=="4" node orquestrador\cli.js render "projetos\%PROJ%" "%SAIDA%"
if "%ACAO%"=="5" node orquestrador\cli.js render "projetos\%PROJ%" "%SAIDA%" --rascunho
if "%ACAO%"=="6" node orquestrador\cli.js render-remoto "projetos\%PROJ%" "%SAIDA%"
if "%ACAO%"=="7" node orquestrador\cli.js render-remoto "projetos\%PROJ%" "%SAIDA%" --rascunho
pause
goto :eof

:imagens
node orquestrador\cli.js imagens "projetos\%PROJ%"
if errorlevel 1 (
  pause
  goto :eof
)
echo.
set "OPC=1"
set /p OPC=Quantas opcoes por imagem? (Enter = 1; ate 4, custa N vezes): 
set "OK="
set /p OK=Gerar agora? (S/N): 
if /i not "%OK%"=="S" goto :eof
node orquestrador\cli.js imagens "projetos\%PROJ%" --sim --opcoes %OPC%
pause
goto :eof

:produzir
set "IMG="
set /p IMG=Gerar as imagens que faltam por IA (fal.ai, custa centavos por imagem)? (S/N): 
set "FLAG="
if /i not "%IMG%"=="S" set "FLAG=--sem-imagens"
node orquestrador\cli.js produzir "%PROJ%" %FLAG%
pause
goto :eof

:publicar
node orquestrador\cli.js publicar "projetos\%PROJ%" --sim
if errorlevel 1 (
  pause
  goto :eof
)
echo.
echo  P = enviar como PRIVADO (voce confere e publica no YouTube Studio)
echo  A = AGENDAR (video no horario YT_HORA_VIDEO e shorts nos YT_HORAS_SHORTS do .env)
echo  N = cancelar
set "MODO="
set /p MODO=Como enviar? (P/A/N): 
if /i "%MODO%"=="P" (
  node orquestrador\cli.js publicar "projetos\%PROJ%" --privado
  pause
  goto :eof
)
if /i not "%MODO%"=="A" goto :eof
set "DIA="
set /p DIA=Dia do video (Enter = hoje; ou amanha; ou 25/12/2026): 
if "%DIA%"=="" set "DIA=hoje"
node orquestrador\cli.js publicar "projetos\%PROJ%" --dia "%DIA%"
pause
goto :eof

:tiktok
set "SH="
set /p SH=Incluir tambem os shorts? (S/N): 
set "FLAG="
if /i "%SH%"=="S" set "FLAG=--com-shorts"
echo.
echo  E = preparar para o TikTok Studio no computador (pasta na ordem, horarios e legendas; voce agenda la) - recomendado
echo  R = mandar como RASCUNHO para o app do TikTok no celular (maximo 5 por dia)
set "MODO="
set /p MODO=Como? (E/R): 
if /i "%MODO%"=="R" goto :tiktokrascunho
if /i not "%MODO%"=="E" goto :eof
set "DIA="
set /p DIA=Primeiro dia para agendar (Enter = amanha; ou hoje; ou 25/12/2026): 
if "%DIA%"=="" set "DIA=amanha"
node orquestrador\cli.js tiktok-studio "projetos\%PROJ%" %FLAG% --dia "%DIA%"
pause
goto :eof

:tiktokrascunho
node orquestrador\cli.js tiktok "projetos\%PROJ%" %FLAG% --sim
if errorlevel 1 (
  pause
  goto :eof
)
echo.
set "OK="
set /p OK=Mandar agora como rascunho para o app do TikTok? (S/N): 
if /i not "%OK%"=="S" goto :eof
node orquestrador\cli.js tiktok "projetos\%PROJ%" %FLAG%
pause
goto :eof

:arquivar
echo Vai enviar o video final, os shorts, os avatares e a receita de "%PROJ%" para o acervo privado,
echo conferir arquivo por arquivo e so entao apagar a pasta do PC.
set "OK="
set /p OK=Arquivar e apagar do PC? (S/N): 
if /i not "%OK%"=="S" goto :eof
node orquestrador\cli.js arquivar "projetos\%PROJ%" --apagar
pause
goto :eof

:lote
set "SH="
set /p SH=Shorts e partes do TikTok em vez do video completo? (S/N): 
set "FLAG="
if /i "%SH%"=="S" set "FLAG=--shorts"
if "%ACAO%"=="14" node orquestrador\cli.js revisao "projetos\%PROJ%" %FLAG%
if "%ACAO%"=="15" node orquestrador\cli.js aprovar-tudo "projetos\%PROJ%" %FLAG%
if "%ACAO%"=="16" node orquestrador\cli.js finalizar "projetos\%PROJ%" %FLAG%
pause
goto :eof
