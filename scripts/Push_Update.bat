@echo off
setlocal EnableExtensions
title Gift Factory - Push Update to GitHub

rem ================================================================
rem  Gift Factory Photon - developer push helper.
rem  Pure 7-bit ASCII (English) with CRLF line endings.
rem  Runs unit tests, pulls remote logs, commits and pushes main.
rem ================================================================

for %%I in ("%~dp0..") do set "ROOT=%%~fI\"
cd /d "%ROOT%"

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git was not found in PATH.
  goto :fail
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js was not found in PATH.
  goto :fail
)

echo [1/4] Running unit tests...
node WebServer\test_unit.js
if errorlevel 1 (
  echo [ERROR] Server unit tests failed. Push aborted.
  goto :fail
)
node WebServer\test_client.js
if errorlevel 1 (
  echo [ERROR] Client unit tests failed. Push aborted.
  goto :fail
)

echo [2/4] Pulling remote updates/logs (if any)...
git ls-remote --heads origin main >nul 2>&1
if not errorlevel 1 (
  git pull --rebase --autostash origin main
  if errorlevel 1 (
    echo [ERROR] git pull --rebase failed. Resolve conflicts and retry.
    goto :fail
  )
)

echo [3/4] Staging changes...
git add -A
git diff --cached --quiet
if not errorlevel 1 (
  echo [INFO] No new changes to commit.
  goto :push_only
)

set "MSG="
set /p "MSG=Commit message (Enter for auto timestamp): "
if not defined MSG (
  for /f "usebackq delims=" %%T in (`powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd HH:mm'"`) do set "MSG=update: %%T"
)

git commit -m "%MSG%"
if errorlevel 1 goto :fail

:push_only
echo [4/4] Pushing to origin main...
git push -u origin main
if errorlevel 1 goto :fail

echo.
echo [OK] Update pushed to GitHub!
pause
exit /b 0

:fail
echo.
echo [FAILED] Push aborted.
pause
exit /b 1
