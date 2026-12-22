@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run setup_windows.bat first.
  pause
  exit /b 1
)
echo Starting BOKAN local engine at http://127.0.0.1:8765
echo Keep this window open while using the AI workspace.
.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8765
pause
