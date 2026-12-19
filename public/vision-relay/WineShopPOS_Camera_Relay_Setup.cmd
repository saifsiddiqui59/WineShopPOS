@echo off
setlocal EnableExtensions

rem WineShopPOS Vision Checkout - Camera Relay setup (one time, per billing PC).
rem Installs go2rtc v1.11.0 (free, MIT licence) for the current Windows user,
rem keeps it private to this PC (127.0.0.1) and starts it with Windows.
rem No administrator rights needed. Run it again to repair or update.

set "RELAY_VERSION=v1.11.0"
set "RELAY_SHA256=581e7d4974df534c6412bde40b60feca5ac26f38a0491b5be879e8b680626668"
set "RELAY_URL=https://github.com/AlexxIT/go2rtc/releases/download/%RELAY_VERSION%/go2rtc_win64.zip"
set "APP_URL=https://wineshoppos.z29.web.core.windows.net"
set "RELAY_DIR=%LocalAppData%\WineShopPOS\CameraRelay"

echo.
echo WineShopPOS Camera Relay setup
echo Folder: %RELAY_DIR%
echo.

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$dir=$env:RELAY_DIR; New-Item -ItemType Directory -Force -Path $dir | Out-Null;" ^
  "Get-Process go2rtc -ErrorAction SilentlyContinue | Where-Object { $_.Path -like ($dir + '*') } | Stop-Process -Force;" ^
  "$zip=Join-Path $dir 'go2rtc.zip';" ^
  "Write-Host 'Downloading go2rtc' $env:RELAY_VERSION 'from GitHub...';" ^
  "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;" ^
  "Invoke-WebRequest -UseBasicParsing -Uri $env:RELAY_URL -OutFile $zip;" ^
  "$hash=(Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower();" ^
  "if ($hash -ne $env:RELAY_SHA256) { Remove-Item $zip; throw ('Download check failed (SHA256 ' + $hash + '). Nothing was installed.') }" ^
  "Expand-Archive -Force -Path $zip -DestinationPath $dir; Remove-Item $zip;" ^
  "Move-Item -Force (Join-Path $dir 'go2rtc_windows_amd64.exe') (Join-Path $dir 'go2rtc.exe');" ^
  "$cfg=Join-Path $dir 'go2rtc.yaml';" ^
  "if (-not (Test-Path $cfg)) { Invoke-WebRequest -UseBasicParsing -Uri ($env:APP_URL + '/vision-relay/go2rtc.yaml') -OutFile $cfg; Write-Host 'Created' $cfg } else { Write-Host 'Kept existing cameras in' $cfg }" ^
  "$exe=Join-Path $dir 'go2rtc.exe';" ^
  "$ws=New-Object -ComObject WScript.Shell;" ^
  "$link=Join-Path ([Environment]::GetFolderPath('Startup')) 'WineShopPOS Camera Relay.lnk';" ^
  "$s=$ws.CreateShortcut($link); $s.TargetPath=$exe; $s.Arguments=('-config ' + [char]34 + $cfg + [char]34); $s.WorkingDirectory=$dir; $s.WindowStyle=7; $s.Description='WineShopPOS Camera Relay (go2rtc)'; $s.Save();" ^
  "Start-Process -FilePath $exe -ArgumentList ('-config', ([char]34 + $cfg + [char]34)) -WorkingDirectory $dir -WindowStyle Hidden;" ^
  "Start-Sleep -Seconds 2;" ^
  "try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:1984/api/streams' -TimeoutSec 5 | Out-Null; Write-Host ''; Write-Host 'Camera Relay is running on http://127.0.0.1:1984 and will start with Windows.' } catch { Write-Host 'Relay installed but did not answer yet. Restart the PC, then press Check in WineShopPOS.' }"

if errorlevel 1 (
  echo.
  echo Setup did not finish. Check the internet connection and run this file again.
  pause
  exit /b 1
)

echo.
echo Next: open WineShopPOS, go to Settings ^& Admin ^> Hardware ^> CCTV Cameras, press Check.
echo If Windows Firewall asks about go2rtc, allow "Private networks" so the relay can reach your cameras.
echo.
pause
