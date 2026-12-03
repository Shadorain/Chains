@echo off
rem Run Relyk Chains in the background whenever you log in to Windows (no admin needed).
rem Put this file next to relyk-chains-windows-x64.exe, or in a deploy\ folder beside it, and run it.
rem Remove it again with:  schtasks /Delete /TN "Relyk Chains" /F
rem For integrations, set PLANNER_INTEGRATIONS=1 and PLANNER_INTEGRATIONS_ADMIN_TOKEN_FILE as user
rem environment variables (setx) rather than adding the token to the task's command line.
cd /d "%~dp0"
if not exist relyk-chains-windows-x64.exe cd ..
if not exist relyk-chains-windows-x64.exe (echo relyk-chains-windows-x64.exe not found & pause & exit /b 1)
rem conhost --headless runs it without a console window (Windows 10 1809 and later).
schtasks /Create /F /SC ONLOGON /TN "Relyk Chains" /TR "conhost.exe --headless \"%CD%\relyk-chains-windows-x64.exe\""
schtasks /Run /TN "Relyk Chains"
echo Relyk Chains now runs in the background at http://localhost:8080
pause
