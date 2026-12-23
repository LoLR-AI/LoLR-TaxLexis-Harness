@echo off
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
"%~dp0..\..\..\..\LoLR Buddy Personal.exe" --expose-internals "%~dp0..\..\..\app.asar\dsh\node_modules\lolr-buddy-personal-desktop-host\lib\cli.js" %*
exit /b %errorlevel%
