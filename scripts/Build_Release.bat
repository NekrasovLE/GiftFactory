@echo off
setlocal EnableExtensions
title Gift Factory - Build Release Archive

rem ================================================================
rem  Gift Factory Photon - manual release archive builder.
rem  IMPORTANT: Keep this file strictly pure 7-bit ASCII (English)
rem  with CRLF line endings so it runs cleanly on any Windows PC
rem  regardless of system codepage (CP866 / CP1251 / CP437 / UTF-8).
rem ================================================================

for %%I in ("%~dp0..") do set "ROOT=%%~fI\"
cd /d "%ROOT%"
set "NOPAUSE=0"
if /i "%~1"=="--nopause" set "NOPAUSE=1"

if not exist "%ROOT%WebServer\server.js" (
  echo [ERROR] WebServer\server.js was not found next to this script.
  goto :fail
)

if not exist "%ROOT%WebServer\node_modules\ws\index.js" (
  echo [INFO] WebServer\node_modules\ws is missing. Installing dependencies...
  where npm >nul 2>&1
  if errorlevel 1 (
    echo [ERROR] npm was not found. Install Node.js LTS or restore WebServer\node_modules\ws.
    goto :fail
  )
  pushd "%ROOT%WebServer"
  call npm install --omit=dev --no-audit --no-fund
  set "NPM_ERR=%ERRORLEVEL%"
  popd
  if not "%NPM_ERR%"=="0" (
    echo [ERROR] npm install failed.
    goto :fail
  )
)

echo [BUILD] Packing GiftFactory_Release.zip...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression; Add-Type -AssemblyName System.IO.Compression.FileSystem; $root = (Get-Location).Path; $zipPath = Join-Path $root 'GiftFactory_Release.zip'; $stage = Join-Path $env:TEMP ('GiftFactory_Release_Stage_' + $PID); try { if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }; New-Item -ItemType Directory -Path $stage | Out-Null; $startSrc = Join-Path $root 'Start_GiftFactory.bat'; if (Test-Path -LiteralPath $startSrc) { Copy-Item -LiteralPath $startSrc -Destination (Join-Path $stage 'Start_GiftFactory.bat') -Force }; $scriptsStage = Join-Path $stage 'scripts'; New-Item -ItemType Directory -Path $scriptsStage | Out-Null; foreach ($f in @('Play_GiftFactory.bat', 'Update_From_Zip.bat')) { $src = Join-Path $root ('scripts\' + $f); if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $scriptsStage $f) -Force } }; $docsStage = Join-Path $stage 'docs'; New-Item -ItemType Directory -Path $docsStage | Out-Null; Get-ChildItem -LiteralPath (Join-Path $root 'docs') -File -Filter '*.txt' -ErrorAction SilentlyContinue | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $docsStage $_.Name) -Force }; Copy-Item -LiteralPath (Join-Path $root 'WebServer') -Destination (Join-Path $stage 'WebServer') -Recurse -Force; $logsDir = Join-Path $stage 'WebServer\logs'; if (Test-Path -LiteralPath $logsDir) { Remove-Item -LiteralPath $logsDir -Recurse -Force }; Get-ChildItem -LiteralPath $stage -Recurse -File -Filter '*.tmp' | Remove-Item -Force; $statsDir = Join-Path $stage 'WebServer\data'; if (-not (Test-Path -LiteralPath $statsDir)) { New-Item -ItemType Directory -Path $statsDir | Out-Null }; $now = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'); $statsJson = '{' + [char]10 + '  \"dailyTotal\": 0,' + [char]10 + '  \"shiftsCompleted\": 0,' + [char]10 + '  \"lastUpdated\": \"' + $now + '\"' + [char]10 + '}' + [char]10; [System.IO.File]::WriteAllText((Join-Path $statsDir 'daily_stats.json'), $statsJson, (New-Object System.Text.UTF8Encoding($false))); if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }; [System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $zipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false, [System.Text.Encoding]::UTF8); $z = [System.IO.Compression.ZipFile]::OpenRead($zipPath); $count = $z.Entries.Count; $z.Dispose(); $sizeMb = [Math]::Round((Get-Item -LiteralPath $zipPath).Length / 1MB, 2); Write-Output ('[OK] GiftFactory_Release.zip created: ' + $count + ' entries, ' + $sizeMb + ' MB'); } finally { if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force } }"
if errorlevel 1 goto :fail

echo.
echo Done! Working daily_stats.json was NOT modified.
if "%NOPAUSE%"=="0" pause
exit /b 0

:fail
echo.
echo [FAILED] Release archive was not created.
if "%NOPAUSE%"=="0" pause
exit /b 1
