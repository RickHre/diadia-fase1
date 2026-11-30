@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "OUT=%~dp0teste-fumaca.txt"
echo Rodando o teste de fumaca (pode levar alguns minutos na primeira vez: o HyperFrames baixa o navegador de render)...
(
echo === inicio %date% %time% ===
echo === node / npx ===
node -v
call npx -v
echo === navegador de render ===
call npx --yes hyperframes browser ensure
echo === hyperframes doctor ===
call npx --yes hyperframes doctor
echo === testes do orquestrador ===
pushd orquestrador
call npm test
popd
echo === gerar teste-sintetico ===
node orquestrador\cli.js gerar projetos\teste-sintetico
echo === lint completo 16:9 ===
pushd projetos\teste-sintetico\saida\completo
call npx --yes hyperframes lint
echo === check completo 16:9 ===
call npx --yes hyperframes check
popd
echo === lint short 9:16 ===
pushd projetos\teste-sintetico\saida\short-oracao
call npx --yes hyperframes lint
popd
echo === fim %date% %time% ===
) > "%OUT%" 2>&1
echo Pronto. Resultado em "%OUT%".
pause
