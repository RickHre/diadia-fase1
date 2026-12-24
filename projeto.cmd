@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Projetos disponiveis:
dir /b /ad projetos
echo.
echo (video em cenas: digite pasta\cena, ex.: arca-de-noe\cena1)
echo (opcao 12 ou 0: nome em branco = todos os projetos da pasta base; nome de uma subpasta da base = so ela)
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
echo 23 = ver as imagens do video (abre a pagina com todas; digite so a pasta do video)
echo 11 = arquivar o video concluido no acervo privado do GitHub e tirar do PC (digite so a pasta do video)
echo  --- fluxo pela pasta base (digite so a pasta do video) ---
echo 22 = verificar os roteiros da pasta base (antes de gravar: acha o que daria erro na edicao)
echo 12 = preparar: roteiro e cenaN.mp4 da pasta base (ou de cada subpasta dela) viram projeto
echo 13 = transcrever as cenas (Whisper do fal.ai + correcao pelo script)
echo 14 = revisao: rascunhos no GitHub, juntados num video para voce assistir
echo 15 = aprovar tudo (depois de assistir a revisao)
echo 16 = finalizar: render final das aprovadas, juntar e apagar rascunhos
echo 17 = rascunho das folhas (eventos e shorts a partir da fala e das sugestoes do roteiro)
echo  --- YouTube (digite so a pasta do video) ---
echo 18 = publicar no YouTube o video completo e os shorts finais (privado ou agendado)
echo 19 = conectar ao canal do YouTube (uma vez so; abre o navegador)
echo  --- TikTok (digite so a pasta do video) ---
echo 20 = TikTok: mandar como rascunho para o app as partes e as midias da pasta tiktok (clipe, cartoes, carrossel)
echo 21 = conectar a conta do TikTok (uma vez so; abre o navegador)
echo  --- tudo de uma vez ---
echo  0 = produzir: preparar, transcrever, rascunho, imagens (para voce ver antes de montar), b-roll, gerar e revisao (retoma de onde parou)
set /p ACAO=Acao: 
if "%ACAO%"=="8" (
  node orquestrador\cli.js juntar "projetos\%PROJ%"
  pause
  goto :eof
)
if "%ACAO%"=="10" goto :imagens
if "%ACAO%"=="0" goto :produzir
if "%ACAO%"=="23" (
  node orquestrador\cli.js imagens-ver "projetos\%PROJ%"
  if exist "projetos\%PROJ%\imagens-para-ver.html" start "" "projetos\%PROJ%\imagens-para-ver.html"
  pause
  goto :eof
)
if "%ACAO%"=="17" (
  node orquestrador\cli.js rascunho "projetos\%PROJ%"
  pause
  goto :eof
)
if "%ACAO%"=="22" (
  node orquestrador\cli.js verificar base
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
if not "%errorlevel%"=="4" (
  pause
  goto :eof
)
echo.
if "%PROJ%"=="" (
  echo Veja as imagens de cada video: arquivo imagens-para-ver.html na pasta dele. Depois rode a opcao 0 com o nome do video.
  pause
  goto :eof
)
if exist "projetos\%PROJ%\imagens-para-ver.html" start "" "projetos\%PROJ%\imagens-para-ver.html"
set "OK="
set /p OK=Voce viu as imagens e estao todas boas? S = montar o video; N = parar para refazer alguma: 
if /i not "%OK%"=="S" goto :eof
node orquestrador\cli.js produzir "%PROJ%" --imagens-ok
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
rem Partes (cenaN\renders\parte-N.mp4) e midias de projetos\NOME-DO-VIDEO\tiktok (clipe, cartoes, carrossel com o .txt).
echo  T = tudo (partes + midias da pasta tiktok)
echo  P = so as partes
echo  M = so as midias da pasta tiktok
set "OQUE="
set /p OQUE=O que mandar? (Enter = T; P; M): 
set "FLAG="
if /i "%OQUE%"=="P" set "FLAG=--so-partes"
if /i "%OQUE%"=="M" set "FLAG=--so-midias"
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
echo Vai enviar o video final, os shorts, as partes, os avatares, as midias da pasta tiktok e a receita de "%PROJ%" para o acervo privado,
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
