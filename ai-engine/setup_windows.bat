@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  echo Python Launcher not found. Install Python 3.11 from https://www.python.org/downloads/
  pause
  exit /b 1
)
py -3.11 --version >nul 2>nul
if errorlevel 1 (
  echo Python 3.11 is required. Install it from https://www.python.org/downloads/
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" py -3.11 -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
if errorlevel 1 goto failed
pip install -r requirements.txt
if errorlevel 1 goto failed
echo.
choice /C YN /M "Install Demucs stem separation? This downloads a large PyTorch package"
if errorlevel 2 goto skipdemucs
pip install demucs
if errorlevel 1 goto failed
:skipdemucs
echo.
echo Setup complete. Install Ollama separately, then run:
echo ollama pull qwen2.5:7b-instruct
echo.
pause
exit /b 0
:failed
echo Setup failed. Review the error above.
pause
exit /b 1
