@echo off
rem Run Relyk Chains in the background whenever you log in to Windows (no admin needed).
rem Remove it again with:  schtasks /Delete /TN "Relyk Chains" /F
cd /d "%~dp0.."
set "PY=pythonw"
where pyw >nul 2>nul && set "PY=pyw -3"
schtasks /Create /F /SC ONLOGON /TN "Relyk Chains" /TR "%PY% \"%CD%\server.py\""
schtasks /Run /TN "Relyk Chains"
echo Relyk Chains now runs in the background at http://localhost:8080
pause
