@echo off
setlocal EnableExtensions
title Gift Factory - Upload Logs to GitHub

rem ================================================================
rem  Gift Factory Photon - classroom PC log uploader.
rem  Pure 7-bit ASCII (English) with CRLF line endings.
rem  Commits and pushes ONLY WebServer\logs\ without touching
rem  daily_stats.json or code files.
rem ================================================================

for %%I in ("%~dp0..") do set "ROOT=%%~fI\"
cd /d "%ROOT%"

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git was not found in PATH.
  goto :fail
)

if not exist "WebServer\logs" (
  echo [INFO] WebServer\logs folder does not exist yet. Nothing to upload.
  pause
  exit /b 0
)

echo [1/3] Staging WebServer\logs\...
git add -- WebServer/logs/
git diff --cached --quiet -- WebServer/logs/
if not errorlevel 1 (
  echo [INFO] No new log changes to upload.
  pause
  exit /b 0
)

for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd HH:mm'"`) do set "STAMP=%%T"
git commit -m "logs: %STAMP%" -- WebServer/logs/
if errorlevel 1 goto :fail

echo [2/3] Syncing with origin main...
git pull --rebase --autostash origin main
if errorlevel 1 goto :fail

echo [3/3] Pushing logs to GitHub...
git push origin main
if errorlevel 1 goto :fail

echo.
echo [OK] Logs uploaded to GitHub!
pause
exit /b 0

:fail
echo.
echo [FAILED] Could not upload logs.
pause
exit /b 1
