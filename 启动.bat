@echo off
chcp 65001 >nul
title EVXL Dashboard
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] 没有找到 Node.js，请先装一个：https://nodejs.org/
  pause
  exit /b 1
)
node server.js --open
pause