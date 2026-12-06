@echo off
chcp 65001 >nul
title EVXL 个人数据台
cd /d "%~dp0"

rem 优先用 Python（Windows 上通常已经有了，不用装）
py -3 -c "import sys" >nul 2>nul
if not errorlevel 1 goto use_py
python -c "import sys" >nul 2>nul
if not errorlevel 1 goto use_python
where node >nul 2>nul
if not errorlevel 1 goto use_node

echo.
echo   没找到 Python，也没找到 Node.js。
echo   装一个 Python 就行：https://www.python.org/downloads/
echo   （安装时记得勾选 Add python.exe to PATH）
echo.
pause
exit /b 1

:use_py
py -3 server.py --open
goto end

:use_python
python server.py --open
goto end

:use_node
node server.js --open
goto end

:end
pause