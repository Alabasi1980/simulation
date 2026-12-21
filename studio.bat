@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is required: https://nodejs.org & pause & exit /b 1)
if not exist "build\capture\node_modules\playwright-core" (
  pushd build\capture
  call npm install --no-audit --no-fund
  popd
)
node studio\server.js %*
if errorlevel 1 pause
