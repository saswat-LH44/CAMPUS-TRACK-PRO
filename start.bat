@echo off
setlocal EnableExtensions
title CampusTrack Pro - Launcher
cd /d "%~dp0"

echo ============================================================
echo   LAUNCHING CAMPUS TRACK-PRO
echo ============================================================
echo.

:: 1. Verify Node.js is available
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo         Install Node.js 18+ LTS from https://nodejs.org/ and run WIN-setup.bat.
    pause
    exit /b 1
)

:: 2. Verify folder structure
if not exist "server\package.json" (
    echo [ERROR] server\package.json not found. Place start.bat in the root CAMPUS TRACK-PRO folder.
    pause
    exit /b 1
)
if not exist "client\package.json" (
    echo [ERROR] client\package.json not found. Place start.bat in the root CAMPUS TRACK-PRO folder.
    pause
    exit /b 1
)

:: 3. Auto-run WIN-setup.bat if dependencies or server\.env are missing
set "NEEDS_SETUP=0"
if not exist "server\node_modules" set "NEEDS_SETUP=1"
if not exist "client\node_modules" set "NEEDS_SETUP=1"
if not exist "server\.env" set "NEEDS_SETUP=1"

if "%NEEDS_SETUP%"=="1" (
    echo [INFO] Dependencies or .env missing. Running WIN-setup.bat first...
    if not exist "%~dp0WIN-setup.bat" (
        echo [ERROR] WIN-setup.bat not found in "%~dp0".
        pause
        exit /b 1
    )
    call "%~dp0WIN-setup.bat" --no-pause
    if errorlevel 1 (
        echo [ERROR] Setup failed. Fix the errors above and try again.
        pause
        exit /b 1
    )
)

:: 4. Check if ports 5000 or 5173 are already in use
netstat -ano | findstr /R /C:":5000 .*LISTENING" >nul 2>nul
if not errorlevel 1 echo [WARN] Port 5000 is already in use. Close any running backend first if startup fails.
netstat -ano | findstr /R /C:":5173 .*LISTENING" >nul 2>nul
if not errorlevel 1 echo [WARN] Port 5173 is already in use. Vite may pick another port if busy.

:: 5. Check Ollama status (optional local LLM on port 11434)
netstat -ano | findstr /R /C:":11434 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    echo [OK] Ollama server detected on port 11434 (gemma4:12b ready)
) else (
    echo [INFO] Ollama is not running on port 11434 (AI Copilot will use Telemetry Fallback)
)
echo.

:: 6. Start Backend Server (Port 5000) using /D to safely handle spaces in folder path
echo [1/2] Starting Backend Server on http://localhost:5000 ...
start "CampusTrack Pro - Server (Port 5000)" /D "%~dp0server" cmd /k npm run dev

:: Wait briefly for backend to initialize
timeout /t 3 /nobreak >nul

:: 7. Start Frontend Client (Port 5173) using /D to safely handle spaces in folder path
echo [2/2] Starting Frontend Client on http://localhost:5173 ...
start "CampusTrack Pro - Client (Port 5173)" /D "%~dp0client" cmd /k npm run dev

:: Wait briefly for Vite and open default browser
timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ============================================================
echo   CampusTrack Pro is running!
echo   - Frontend : http://localhost:5173
echo   - Backend  : http://localhost:5000
echo   TIP: Open a 2nd browser tab to test Driver + Student live!
echo   Close the Server and Client terminal windows to stop.
echo ============================================================
timeout /t 5 >nul
exit /b 0
