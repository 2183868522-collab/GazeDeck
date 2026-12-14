@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
if not exist "python\python.exe" (
  echo Please extract the entire GazeDeck Web ZIP before starting.
  pause
  exit /b 1
)
"python\python.exe" -I -X utf8 -B -u "launch_web.py" %*
if errorlevel 1 pause
popd
