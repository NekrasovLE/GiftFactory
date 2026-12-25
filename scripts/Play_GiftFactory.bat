@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Gift Factory - Student Launcher

rem ================================================================
rem  Gift Factory Photon - student laptop launcher (pure ASCII).
rem  Copy this single file to student laptops' Desktops.
rem  1. Auto-discovers the running GiftFactory server via UDP 41234.
rem  2. Falls back to server_ip.txt next to this file (if present).
rem  3. If neither succeeds, asks for the server IP and saves it.
rem  4. Opens Edge or Chrome in fullscreen app mode.
rem ================================================================

set "PORT=8080"
set "TARGET_URL="

for /f "usebackq delims=" %%U in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "$u=$null; try { $c=New-Object System.Net.Sockets.UdpClient; $c.EnableBroadcast=$true; $c.Client.ReceiveTimeout=1200; $b=[Text.Encoding]::ASCII.GetBytes('GF_DISCOVER'); [void]$c.Send($b,$b.Length,'255.255.255.255',41234); $ep=New-Object System.Net.IPEndPoint([System.Net.IPAddress]::Any,0); $r=$c.Receive([ref]$ep); $s=[Text.Encoding]::ASCII.GetString($r); if($s.StartsWith('GF_SERVER|')){ $u=$s.Substring(10).Trim() }; $c.Close() } catch {}; if($u){ Write-Output $u }"`) do set "TARGET_URL=%%U"

if not defined TARGET_URL if exist "%~dp0server_ip.txt" (
  set /p SAVED_IP=<"%~dp0server_ip.txt"
  if defined SAVED_IP (
    if /i "!SAVED_IP:~0,4!"=="http" (
      set "TARGET_URL=!SAVED_IP!"
    ) else (
      set "TARGET_URL=http://!SAVED_IP!:%PORT%"
    )
  )
)

if not defined TARGET_URL (
  echo Gift Factory server was not found automatically.
  set /p USER_IP="Enter server IP (example 192.168.0.15): "
  if defined USER_IP (
    >"%~dp0server_ip.txt" echo !USER_IP!
    if /i "!USER_IP:~0,4!"=="http" (
      set "TARGET_URL=!USER_IP!"
    ) else (
      set "TARGET_URL=http://!USER_IP!:%PORT%"
    )
  )
)

if not defined TARGET_URL (
  echo No server address provided. Exiting.
  pause
  exit /b 1
)

set "BROWSER="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined BROWSER (
  start "" "%BROWSER%" --app=%TARGET_URL% --start-fullscreen
) else (
  start "" "%TARGET_URL%"
)
exit /b 0
