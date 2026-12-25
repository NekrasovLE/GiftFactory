@echo off
setlocal EnableExtensions
title Gift Factory - Update from GitHub

rem ================================================================
rem  Gift Factory Photon - classroom PC safe Git updater.
rem  Pure 7-bit ASCII (English) with CRLF line endings.
rem  Preserves WebServer\data\daily_stats.json and keeps larger
rem  local WebServer\logs\*.log files intact during update.
rem ================================================================

cd /d "%~dp0"
set "ROOT=%~dp0"
set "BAK=%TEMP%\gf_update_bak_%PID%"
if not defined PID set "BAK=%TEMP%\gf_update_bak"

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git was not found in PATH. Use Update_From_Zip.bat for offline updates.
  goto :fail
)

echo [1/5] Backing up daily_stats.json and local logs...
if exist "%BAK%" rmdir /s /q "%BAK%"
mkdir "%BAK%\data" >nul 2>&1
mkdir "%BAK%\logs" >nul 2>&1
if exist "%ROOT%WebServer\data\daily_stats.json" (
  copy /y "%ROOT%WebServer\data\daily_stats.json" "%BAK%\data\daily_stats.json" >nul
)
if exist "%ROOT%WebServer\logs\*.log" (
  copy /y "%ROOT%WebServer\logs\*.log" "%BAK%\logs\" >nul
)

echo [2/5] Stopping running GiftFactory server (if any)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'WebServer' -and $_.CommandLine -match 'server\.js' } | ForEach-Object { Write-Output ('Stopping PID ' + $_.ProcessId); Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo [3/5] Fetching latest code from GitHub...
git fetch origin
if errorlevel 1 goto :restore_and_fail

git reset --hard origin/main
if errorlevel 1 goto :restore_and_fail

echo [4/5] Restoring daily_stats.json and preserving local logs...
if not exist "%ROOT%WebServer\data" mkdir "%ROOT%WebServer\data" >nul 2>&1
if exist "%BAK%\data\daily_stats.json" (
  copy /y "%BAK%\data\daily_stats.json" "%ROOT%WebServer\data\daily_stats.json" >nul
)
if not exist "%ROOT%WebServer\logs" mkdir "%ROOT%WebServer\logs" >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "$bak = Join-Path $env:BAK 'logs'; $dst = Join-Path (Get-Location).Path 'WebServer\logs'; if (Test-Path -LiteralPath $bak) { Get-ChildItem -LiteralPath $bak -Filter '*.log' | ForEach-Object { $target = Join-Path $dst $_.Name; if ((-not (Test-Path -LiteralPath $target)) -or ($_.Length -gt (Get-Item -LiteralPath $target).Length)) { Copy-Item -LiteralPath $_.FullName -Destination $target -Force } } }"

if exist "%BAK%" rmdir /s /q "%BAK%"

echo [5/5] Current version:
git log -1 --oneline

echo.
echo [OK] Updated safely! daily_stats.json was preserved.
echo Tip: after starting Start_GiftFactory.bat, click "Reload screens" in /admin.
echo.
set "RUNNOW="
set /p "RUNNOW=Start server now? (Y/N): "
if /i "%RUNNOW%"=="Y" (
  start "" "%ROOT%Start_GiftFactory.bat"
)
exit /b 0

:restore_and_fail
if exist "%BAK%\data\daily_stats.json" (
  if not exist "%ROOT%WebServer\data" mkdir "%ROOT%WebServer\data" >nul 2>&1
  copy /y "%BAK%\data\daily_stats.json" "%ROOT%WebServer\data\daily_stats.json" >nul
)
if exist "%BAK%" rmdir /s /q "%BAK%"

:fail
echo.
echo [FAILED] Update aborted. daily_stats.json was restored if present.
pause
exit /b 1
