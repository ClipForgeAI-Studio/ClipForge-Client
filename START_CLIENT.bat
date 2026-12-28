@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
 echo Run INSTALL_CLIENT.bat first.
 pause
 exit /b 1
)
".venv\Scripts\python.exe" -c "import cryptography,numpy,imageio_ffmpeg,yt_dlp,cv2" >nul 2>&1
if errorlevel 1 (
 echo Dependencies incomplete. Run INSTALL_CLIENT.bat first.
 pause
 exit /b 1
)
echo Opening ClipForge CLIENT - available port is selected automatically
".venv\Scripts\python.exe" server.py
pause
