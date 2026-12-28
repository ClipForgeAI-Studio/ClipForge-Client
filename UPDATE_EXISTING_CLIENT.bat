@echo off
setlocal
cd /d "%~dp0"
py -3 -X utf8 UPDATE_EXISTING_CLIENT.py
pause
