@echo off
setlocal EnableExtensions
rem Removes the WineShopPOS Camera Relay from this PC (go2rtc, its cameras list and the startup entry).
set "RELAY_DIR=%LocalAppData%\WineShopPOS\CameraRelay"
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$dir=$env:RELAY_DIR;" ^
  "Get-Process go2rtc -ErrorAction SilentlyContinue | Where-Object { $_.Path -like ($dir + '*') } | Stop-Process -Force;" ^
  "Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path ([Environment]::GetFolderPath('Startup')) 'WineShopPOS Camera Relay.lnk');" ^
  "Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $dir;" ^
  "Write-Host 'WineShopPOS Camera Relay removed.'"
pause
