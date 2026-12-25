@echo off
setlocal EnableExtensions
title Gift Factory Photon - Workshop Server

rem ================================================================
rem  Gift Factory Photon - workshop server launcher.
rem
rem  IMPORTANT: this file is intentionally pure ASCII (English only).
rem  Do NOT paste Russian text here - that is what breaks on other
rem  computers (different code page / console font -> mojibake).
rem  All Russian messages are printed by WebServer\banner.js as
rem  UTF-8, and the console is switched to code page 65001 below.
rem ================================================================

cd /d "%~dp0"
set "ROOT=%~dp0"
set "SERVER=%~dp0WebServer"
set "PORT=8080"

rem Switch the console to UTF-8 so Node.js Russian output is readable.
rem If this fails (very old Windows) the launcher still works - it is ASCII.
chcp 65001 >nul 2>&1

if not exist "%SERVER%\server.js" goto :no_server

rem ---------------------------------------------------------------- Node.js
where node >nul 2>&1
if errorlevel 1 goto :no_node

rem ------------------------------------------------- Server dependencies
if exist "%SERVER%\node_modules\ws" goto :run

where npm >nul 2>&1
if errorlevel 1 goto :no_npm

node "%SERVER%\banner.js" install "%PORT%"
cd /d "%SERVER%"
call npm install --omit=dev --no-audit --no-fund
if errorlevel 1 (
    cd /d "%ROOT%"
    goto :npm_failed
)
cd /d "%ROOT%"

rem ------------------------------------------------------- Run the server
:run
cls

rem Open the teacher panel and the main screen once the server is up.
rem explorer.exe takes the URL without quotes, so no nested-quote mess.
start "" /min cmd /c "timeout /t 3 /nobreak >nul & explorer.exe http://localhost:%PORT%/admin & explorer.exe http://localhost:%PORT%/capsule"

node "%SERVER%\server.js"

echo.
echo Server stopped. Press any key to close this window.
pause >nul
exit /b 0

rem ------------------------------------------------------------- Errors
:no_server
echo ================================================================
echo   [ERROR] File "WebServer\server.js" was not found.
echo   Put Start_GiftFactory.bat next to the "WebServer" folder
echo   and run it again.
echo ================================================================
echo.
pause
exit /b 1

:no_node
echo ================================================================
echo   [ERROR] Node.js was not found on this computer.
echo   Install Node.js LTS from https://nodejs.org and run this
echo   file again.
echo ================================================================
echo.
pause
exit /b 1

:no_npm
echo ================================================================
echo   [ERROR] npm was not found (it ships with Node.js).
echo   Reinstall Node.js LTS from https://nodejs.org and run this
echo   file again.
echo ================================================================
echo.
pause
exit /b 1

:npm_failed
echo ================================================================
echo   [ERROR] Could not install server dependencies.
echo   Check the internet connection (or a proxy / firewall) and
echo   run this file again.
echo ================================================================
echo.
pause
exit /b 1
