@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
 echo Run INSTALL_CLIENT.bat first.
 pause
 exit /b 1
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check faster-whisper huggingface-hub
if errorlevel 1 (
 echo Optional AI installation failed. Check Python wheel compatibility; Python 3.12 is recommended.
 pause
 exit /b 1
)
echo AI dependencies installed. Select and download available models in ClipForge.
pause
