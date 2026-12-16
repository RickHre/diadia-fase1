@echo off
chcp 65001 >nul
rem Instala o alinhador (uma vez só): Python + torch (versão para o processador) na pasta .alinhador.
rem Depois, o transcrever com --alinhar (ou a linha TRANSCRICAO=alinhar no .env) encaixa o roteiro no áudio, no PC e sem custo.
cd /d "%~dp0"
echo === Alinhador: Python + torch (só processador, ~1 GB) ===
where python >nul 2>nul
if not %errorlevel%==0 (
  echo Python ausente. Instalando o Python 3.12 pelo winget...
  winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
  echo FECHE esta janela e rode de novo para o Windows enxergar o Python.
  pause
  goto :eof
)
if not exist ".alinhador\Scripts\python.exe" python -m venv .alinhador
".alinhador\Scripts\python" -m pip install --quiet --upgrade pip
".alinhador\Scripts\python" -m pip install --quiet torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cpu
".alinhador\Scripts\python" -m pip install --quiet numpy soundfile
".alinhador\Scripts\python" -c "import torch, torchaudio; print('Pronto: torch', torch.__version__)"
echo.
echo Na primeira vez que alinhar, ele baixa o modelo de voz (~1,2 GB) e guarda no PC.
pause
