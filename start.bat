@echo off
chcp 65001 >nul
title EVXL Dashboard
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install from https://nodejs.org/ then run this again.
  pause
  exit /b 1
)
node server.js --open
pause
