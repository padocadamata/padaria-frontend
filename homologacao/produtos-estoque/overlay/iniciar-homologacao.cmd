@echo off
rem Homologacao local de Produtos/Estoque/Compras em modo compilado (leve).
rem Compila na primeira vez (ou apos atualizacao) e inicia em http://localhost:3920/homologacao
cd /d "%~dp0"
set NEXT_TELEMETRY_DISABLED=1
set NODE_OPTIONS=--max-old-space-size=1024
if not exist ".next\BUILD_ID" call npx next build > build.log 2>&1
npx next start -p 3920 > servidor.log 2>&1
