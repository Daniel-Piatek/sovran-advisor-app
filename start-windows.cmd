@echo off
rem Sovran Central for Windows: the desktop shortcut runs this. Keep its window open while you use the app.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Ask Claude: "install Node.js for Sovran Central". & pause & exit /b 1)
if not exist node_modules (call npm.cmd install --omit=dev)
node scripts\windows-start.js || pause
exit /b
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
exit /b
:: Why the lines of colons: Windows reads a running .cmd file a line at a time from where it stopped, even when an
:: update has changed the file. The version before this one stopped after 445 bytes (446 to 453 with Windows line
:: endings); here that lands in the colons, which do nothing, and then on exit /b. So keep the first lines and the
:: colons where they are: change what the app does on Windows in scripts\windows-start.js instead.
