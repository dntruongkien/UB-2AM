@echo off
chcp 65001 >nul
title UB-2AM server
cd /d "%~dp0"
set PY=python
python --version >nul 2>&1 || set PY=py
%PY% mo_server.py
pause
