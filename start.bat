@echo off
rem Start Relyk Chains on this machine and open it in the browser.
rem Data goes to data\planner.db next to this file unless you pass --data DIR.
cd /d "%~dp0"
set "PY="
py -3 -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul && set "PY=py -3"
if not defined PY python -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul && set "PY=python"
if not defined PY (
  echo Relyk Chains needs Python 3.8 or newer, and none was found.
  echo Install it from python.org ^(the offline installer works without internet^),
  echo or open static\index.html in a browser for single-user use without Python.
  pause
  exit /b 1
)
%PY% server.py --open %*
pause
