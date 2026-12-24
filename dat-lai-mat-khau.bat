@echo off
chcp 65001 >nul
title UB-2AM dat lai mat khau
cd /d "%~dp0"
set PY=python
python --version >nul 2>&1 || set PY=py
%PY% dat_lai_mat_khau.py
pause
