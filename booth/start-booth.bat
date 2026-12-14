@echo off
rem GHOSTRISE booth relay. Double-click to start. Needs Java 21 or newer: https://adoptium.net
cd /d "%~dp0"
where java >nul 2>nul
if errorlevel 1 (
  echo Java was not found on this laptop.
  echo Install Java 21 from https://adoptium.net and start this file again.
  pause
  exit /b 1
)
rem Optional keys. Take away the "rem" and put in your own words:
rem set GHOSTRISE_STATION_KEY=change-me
rem set GHOSTRISE_STAFF_KEY=change-me-too
java -jar ghostrise-relay.jar --port 8090 --web web --data ghostrise-scores.jsonl
echo.
echo The relay has stopped. If the lines above mention UnsupportedClassVersionError, this laptop has an
echo older Java: install Java 21 from https://adoptium.net and start this file again.
pause
