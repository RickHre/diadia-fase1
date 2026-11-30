@echo off
chcp 65001 >nul
echo === Fase 1: requisitos do HyperFrames (Node 22.19+ e FFmpeg) ===
set NODEMAJ=0
for /f "tokens=1 delims=v." %%a in ('node -v 2^>nul') do set NODEMAJ=%%a
if %NODEMAJ% GEQ 22 (
  echo Node ja instalado: & node -v
) else (
  echo Node ausente ou antigo. Instalando o Node LTS pelo winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
)
where ffmpeg >nul 2>nul
if %errorlevel%==0 (
  echo FFmpeg ja instalado.
) else (
  echo FFmpeg ausente. Instalando pelo winget...
  winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
)
where gh >nul 2>nul
if %errorlevel%==0 (
  echo GitHub CLI ja instalado.
) else (
  echo GitHub CLI ausente (usado no render remoto). Instalando pelo winget...
  winget install -e --id GitHub.cli --accept-source-agreements --accept-package-agreements
)
echo.
echo Se algo foi instalado agora, FECHE esta janela e rode de novo para o Windows enxergar o novo PATH.
echo Em seguida, o HyperFrames confere o ambiente (pode baixar o navegador de render na primeira vez):
call npx --yes hyperframes doctor
echo.
echo Render remoto: na primeira vez, rode  gh auth login  (GitHub.com, HTTPS, login pelo navegador).
pause
