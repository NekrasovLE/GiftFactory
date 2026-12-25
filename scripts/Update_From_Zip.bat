@echo off
setlocal EnableExtensions
title Gift Factory - Update from ZIP Archive

rem ================================================================
rem  Gift Factory Photon - offline ZIP updater.
rem  Pure 7-bit ASCII (English) with CRLF line endings.
rem  Place GiftFactory_Release.zip next to this script and run it.
rem  Preserves WebServer\data\daily_stats.json, WebServer\logs\,
rem  and server_ip.txt.
rem ================================================================

for %%I in ("%~dp0..") do set "ROOT=%%~fI\"
cd /d "%ROOT%"
set "ZIP=%ROOT%GiftFactory_Release.zip"
if not exist "%ZIP%" if exist "%~dp0GiftFactory_Release.zip" set "ZIP=%~dp0GiftFactory_Release.zip"
set "BAK=%TEMP%\gf_zip_bak"
set "STAGE=%TEMP%\gf_zip_stage"

if not exist "%ZIP%" (
  echo [ERROR] GiftFactory_Release.zip was not found next to this script.
  goto :fail
)

echo [1/4] Backing up daily_stats.json, logs, and server_ip.txt...
if exist "%BAK%" rmdir /s /q "%BAK%"
mkdir "%BAK%\data" >nul 2>&1
mkdir "%BAK%\logs" >nul 2>&1
if exist "%ROOT%WebServer\data\daily_stats.json" (
  copy /y "%ROOT%WebServer\data\daily_stats.json" "%BAK%\data\daily_stats.json" >nul
)
if exist "%ROOT%WebServer\logs\*.log" (
  copy /y "%ROOT%WebServer\logs\*.log" "%BAK%\logs\" >nul
)
if exist "%ROOT%server_ip.txt" (
  copy /y "%ROOT%server_ip.txt" "%BAK%\server_ip.txt" >nul
)

echo [2/4] Stopping running GiftFactory server (if any)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'WebServer' -and $_.CommandLine -match 'server\.js' } | ForEach-Object { Write-Output ('Stopping PID ' + $_.ProcessId); Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"

echo [3/4] Extracting GiftFactory_Release.zip...
if exist "%STAGE%" rmdir /s /q "%STAGE%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; Expand-Archive -LiteralPath $env:ZIP -DestinationPath $env:STAGE -Force; Copy-Item -Path (Join-Path $env:STAGE '*') -Destination $env:ROOT -Recurse -Force"
if errorlevel 1 goto :restore_and_fail

echo [4/4] Restoring daily_stats.json, logs, and server_ip.txt...
if not exist "%ROOT%WebServer\data" mkdir "%ROOT%WebServer\data" >nul 2>&1
if exist "%BAK%\data\daily_stats.json" (
  copy /y "%BAK%\data\daily_stats.json" "%ROOT%WebServer\data\daily_stats.json" >nul
)
if not exist "%ROOT%WebServer\logs" mkdir "%ROOT%WebServer\logs" >nul 2>&1
if exist "%BAK%\logs\*.log" (
  copy /y "%BAK%\logs\*.log" "%ROOT%WebServer\logs\" >nul
)
if exist "%BAK%\server_ip.txt" (
  copy /y "%BAK%\server_ip.txt" "%ROOT%server_ip.txt" >nul
)

if exist "%STAGE%" rmdir /s /q "%STAGE%"
if exist "%BAK%" rmdir /s /q "%BAK%"

echo.
echo [OK] Updated from GiftFactory_Release.zip! daily_stats.json and logs were preserved.
pause
exit /b 0

:restore_and_fail
if exist "%BAK%\data\daily_stats.json" (
  if not exist "%ROOT%WebServer\data" mkdir "%ROOT%WebServer\data" >nul 2>&1
  copy /y "%BAK%\data\daily_stats.json" "%ROOT%WebServer\data\daily_stats.json" >nul
)
if exist "%STAGE%" rmdir /s /q "%STAGE%"
if exist "%BAK%" rmdir /s /q "%BAK%"

:fail
echo.
echo [FAILED] Offline ZIP update failed.
pause
exit /b 1
