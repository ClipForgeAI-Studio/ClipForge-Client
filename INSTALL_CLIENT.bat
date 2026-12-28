@echo off
setlocal
cd /d "%~dp0"
echo ClipForge CLIENT - install local dependencies (Internet required)
for %%F in (server.py index.html version.json edition_ui.js edition_config.py export_engine.py release_security.py updater.py presets.js) do (
 if not exist "%%F" (
  echo Missing %%F. Extract the WHOLE Windows CLIENT ZIP to a folder first.
  pause
  exit /b 1
 )
)
if exist ".venv\Scripts\python.exe" goto deps
py -3.12 -c "import sys" >nul 2>&1
if not errorlevel 1 (
 py -3.12 -m venv .venv
 goto checked
)
py -3.13 -c "import sys" >nul 2>&1
if not errorlevel 1 (
 py -3.13 -m venv .venv
 goto checked
)
py -3.14 -c "import sys" >nul 2>&1
if not errorlevel 1 (
 py -3.14 -m venv .venv
 goto checked
)
python -c "import sys;assert (3,12)<=sys.version_info[:2]<=(3,14)" >nul 2>&1
if errorlevel 1 goto missing
python -m venv .venv
:checked
if errorlevel 1 goto failed
:deps
if exist "requirements-client.txt" (
 ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements-client.txt
) else (
 echo requirements-client.txt not found. Installing the bundled dependency list.
 ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check numpy imageio-ffmpeg cryptography "yt-dlp[default]" opencv-python
)
if errorlevel 1 goto failed
".venv\Scripts\python.exe" -c "import cryptography,numpy,imageio_ffmpeg,yt_dlp,cv2;print('Dependencies OK');print(imageio_ffmpeg.get_ffmpeg_exe())"
if errorlevel 1 goto failed
echo.
echo Installation complete. Run START_CLIENT.bat.
echo Optional speech recognition: INSTALL_AI.bat.
where deno >nul 2>&1
if errorlevel 1 echo For YouTube support install Deno separately from https://deno.com or winget.
pause
exit /b 0
:missing
echo Install 64-bit Python 3.12, 3.13 or 3.14 first: https://www.python.org/downloads/windows/
pause
exit /b 1
:failed
echo Installation failed. Read the error above. Run INSTALL_CLIENT.bat again after resolving it.
pause
exit /b 1
