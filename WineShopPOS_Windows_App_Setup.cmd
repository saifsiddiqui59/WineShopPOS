@echo off
setlocal EnableExtensions

rem WineShopPOS - one-time Windows app setup. scripts/build-windows-package.sh makes the download from this file.
rem Creates Desktop + Start Menu shortcuts that launch Edge in app mode.
rem No administrator rights required. No browser policies are changed.

set "APP_NAME=WineShopPOS"
set "APP_URL=https://wineshoppos.z29.web.core.windows.net/"
set "EDGE_EXE="

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"

if not defined EDGE_EXE (
  echo.
  echo ERROR: Microsoft Edge was not found on this PC.
  echo Install Microsoft Edge and run this setup again.
  pause
  exit /b 1
)

echo Installing %APP_NAME% shortcuts...

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$edge=$env:EDGE_EXE;" ^
  "$url=$env:APP_URL;" ^
  "$name=$env:APP_NAME;" ^
  "$ws=New-Object -ComObject WScript.Shell;" ^
  "$args='--app=' + [char]34 + $url + [char]34 + ' --start-maximized';" ^
  "$desktop=[Environment]::GetFolderPath('Desktop');" ^
  "$programs=[Environment]::GetFolderPath('Programs');" ^
  "$desktopLink=Join-Path $desktop ($name + '.lnk');" ^
  "$startLink=Join-Path $programs ($name + '.lnk');" ^
  "$s=$ws.CreateShortcut($desktopLink); $s.TargetPath=$edge; $s.Arguments=$args; $s.WorkingDirectory=(Split-Path $edge); $s.IconLocation=$edge + ',0'; $s.Description='WineShopPOS'; $s.Save();" ^
  "$s=$ws.CreateShortcut($startLink); $s.TargetPath=$edge; $s.Arguments=$args; $s.WorkingDirectory=(Split-Path $edge); $s.IconLocation=$edge + ',0'; $s.Description='WineShopPOS'; $s.Save();" ^
  "Write-Host 'Desktop shortcut:' $desktopLink; Write-Host 'Start Menu shortcut:' $startLink;"

if errorlevel 1 (
  echo.
  echo ERROR: Shortcut creation failed.
  pause
  exit /b 1
)

echo.
echo Setup complete. Opening %APP_NAME% now...
echo Sign in as the shop's Admin. If the free AI approval page opens, use the shop's own email.
rem setup=ai makes the app open that page once. App versions without Luna ignore it.
start "" "%EDGE_EXE%" --app="%APP_URL%?setup=ai" --start-maximized
exit /b 0
