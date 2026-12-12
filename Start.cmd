@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS from https://nodejs.org/
  pause
  exit /b 1
)
node.exe launch.mjs
if errorlevel 1 pause
