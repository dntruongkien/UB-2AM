@echo off
chcp 65001 >nul
title The Thao 2AM online
cd /d "%~dp0"
set PY=python
python --version >nul 2>&1 || set PY=py
set PYTHONUTF8=1
%PY% choi_online.py
pause
