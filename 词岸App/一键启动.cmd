@echo off
rem WordShore (Ci-An App) one-click launcher - zero dependency.
rem Double-click to serve the H5 kernel at http://localhost:4321/ and open browser.
rem Optional args are passed through, e.g.:  yi-jian-qi-dong.cmd -Port 5000 -NoBrowser
setlocal
set "SCRIPT=%~dp0tools\serve-web.ps1"
if not exist "%SCRIPT%" (
  echo [ERROR] tools\serve-web.ps1 not found next to this launcher.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
if errorlevel 1 pause
endlocal