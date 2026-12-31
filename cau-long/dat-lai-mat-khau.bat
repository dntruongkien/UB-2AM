@echo off
chcp 65001 >nul
title Cau Long 2AM dat lai mat khau
cd /d "%~dp0"
set PY=python
python --version >nul 2>&1 || set PY=py
set PYTHONUTF8=1
%PY% ranking.py
pause
