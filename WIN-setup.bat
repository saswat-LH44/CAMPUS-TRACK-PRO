@echo off
setlocal EnableExtensions EnableDelayedExpansion
title CampusTrack Pro - Windows Setup
cd /d "%~dp0"

echo ============================================================
echo   CAMPUS TRACK-PRO :: WINDOWS DEPENDENCY SETUP
echo ============================================================
echo.

:: 1. Verify Node.js and npm are installed
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo         Download Node.js 18+ LTS from https://nodejs.org/ and re-run WIN-setup.bat.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH. Reinstall Node.js 18+ LTS and try again.
    pause
    exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -v') do set "NODE_MAJOR=%%v"
set "NODE_MAJOR=%NODE_MAJOR:v=%"
echo [OK] Detected Node.js v%NODE_MAJOR% (Node 18+ required for Ollama fetch)
if %NODE_MAJOR% LSS 18 (
    echo [WARN] Node.js 18+ is required for /api/ai/ask native fetch. Please upgrade Node.js.
)
echo.

:: 2. Verify expected folder structure (without altering project layout)
if not exist "server\package.json" (
    echo [ERROR] server\package.json not found.
    echo         Make sure WIN-setup.bat is saved in the root CAMPUS TRACK-PRO folder.
    pause
    exit /b 1
)
if not exist "client\package.json" (
    echo [ERROR] client\package.json not found.
    echo         Make sure WIN-setup.bat is saved in the root CAMPUS TRACK-PRO folder.
    pause
    exit /b 1
)

:: 3. Create server\.env from server\.env.example if missing
if not exist "server\.env" (
    if exist "server\.env.example" (
        copy /Y "server\.env.example" "server\.env" >nul
        echo [OK] Created server\.env from server\.env.example
    ) else (
        (
            echo DATABASE_URL="postgresql://postgres:password@localhost:5432/campustrack?schema=public"
            echo JWT_SECRET="campustrack_pro_super_secret_jwt_key_2026"
            echo GOOGLE_MAPS_API_KEY=""
            echo PORT=5000
            echo OLLAMA_MODEL="gemma4:12b"
        ) > "server\.env"
        echo [OK] Created default server\.env
    )
) else (
    echo [OK] server\.env already exists (kept your existing settings)
)

:: 4. Create client\.env if missing (for optional Google Maps API key)
if not exist "client\.env" (
    echo VITE_GOOGLE_MAPS_API_KEY=> "client\.env"
    echo [OK] Created client\.env (add your Google Maps API key there for satellite tiles)
) else (
    echo [OK] client\.env already exists (kept your existing settings)
)
echo.

:: 5. Install Server Dependencies & Generate Prisma Client
echo [1/3] Installing SERVER dependencies...
pushd "%~dp0server"
call npm install
if errorlevel 1 (
    echo [ERROR] Server npm install failed!
    popd
    pause
    exit /b 1
)

echo.
echo [2/3] Generating Prisma Client...
call npm run prisma:generate
if errorlevel 1 (
    echo [WARN] Prisma generate returned a warning. App can still run in in-memory mode.
)
popd
echo.

:: 6. Install Client Dependencies
echo [3/3] Installing CLIENT dependencies...
pushd "%~dp0client"
call npm install
if errorlevel 1 (
    echo [ERROR] Client npm install failed!
    popd
    pause
    exit /b 1
)
popd
echo.

:: 7. Optional Ollama Check
where ollama >nul 2>nul
if not errorlevel 1 (
    echo [OK] Ollama detected in PATH. Pull model if needed: ollama pull gemma4:12b
) else (
    echo [INFO] Ollama not found in PATH. AI Assistant will use Telemetry Engine Fallback.
)

echo.
echo ============================================================
echo   WINDOWS SETUP COMPLETE!
echo   Double-click start.bat to launch CampusTrack Pro.
echo ============================================================
if /I not "%~1"=="--no-pause" pause
exit /b 0
