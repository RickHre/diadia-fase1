@echo off
chcp 65001 >nul
set "OUT=%~dp0ambiente.txt"
(
echo === data ===
date /t
time /t
echo === windows ===
ver
echo === node ===
where node
node -v
echo === npm ===
call npm -v
echo === npx ===
where npx
echo === ffmpeg ===
where ffmpeg
ffmpeg -hide_banner -version
echo === ffprobe ===
where ffprobe
echo === git ===
git --version
echo === winget ===
winget --version
echo === chrome ===
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve
reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" /ve
echo === edge ===
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" /ve
echo === maquina ===
powershell -NoProfile -Command "Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors | Format-List; Get-CimInstance Win32_ComputerSystem | Select-Object @{n='RAM_GB';e={[math]::Round($_.TotalPhysicalMemory/1GB,1)}} | Format-List; Get-CimInstance Win32_VideoController | Select-Object Name | Format-List; Get-PSDrive C | Select-Object @{n='Livre_GB';e={[math]::Round($_.Free/1GB,1)}} | Format-List"
echo === fim ===
) > "%OUT%" 2>&1
echo Verificacao concluida. Resultado salvo em "%OUT%".
timeout /t 4 >nul
