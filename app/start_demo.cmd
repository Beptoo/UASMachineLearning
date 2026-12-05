@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv
  if errorlevel 1 goto failed
)
".venv\Scripts\python.exe" -c "import torch,numpy,pandas,sklearn" >nul 2>&1
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
  if errorlevel 1 goto failed
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto failed
)
echo Open http://localhost:8767 after the model has loaded.
".venv\Scripts\python.exe" app.py
goto :eof
:failed
echo Setup failed. Install Python 3.12 or check the package download above.
pause
