@echo off
cd /d "%~dp0"
title RioBus - nao feche esta janela
where node >nul 2>nul || (echo Instale o Node.js LTS em https://nodejs.org e tente de novo. & pause & exit /b 1)
if not exist package.json (echo Coloque este arquivo dentro da pasta rio-onibus. & pause & exit /b 1)
if not exist node_modules\gtfs-realtime-bindings goto instalar
if not exist riobus-app\node_modules\.bin\vite.cmd goto instalar
if not exist riobus-app\node_modules\maplibre-gl goto instalar
goto compilar
:instalar
echo Instalando dependencias (so na primeira vez)...
call npm run setup || goto erro
:compilar
echo Preparando o app...
call npm run build || goto erro
echo Iniciando... o navegador vai abrir em alguns segundos.
start "" /min cmd /c "timeout /t 8 /nobreak >nul & start http://localhost:3001"
set PORT=3001
set POLL_MS=15000
set TIMEOUT_MS=60000
node server\index.js
:erro
echo.
echo Algo deu errado. Copie o texto acima.
pause
