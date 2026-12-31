@echo off
chcp 65001 >nul
title The Thao 2AM
cd /d "%~dp0"
set PY=python
python --version >nul 2>&1 || set PY=py
set PYTHONUTF8=1
%PY% may_chu.py
pause
