@echo off
setlocal
pushd "%~dp0" || exit /b 1
if exist "release\win-unpacked\Shiojian.exe" (
  start "" "release\win-unpacked\Shiojian.exe" -- %*
  popd
  exit /b 0
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 to run from source, or use the Windows installer.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\electron.cmd" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
call npm.cmd run build
if errorlevel 1 goto failed
call node_modules\.bin\electron.cmd . -- %*
popd
exit /b 0
:failed
echo Could not build the editor. See the errors above.
popd
pause
exit /b 1
