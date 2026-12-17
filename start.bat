@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ==================================================
echo   MediVault AI - Multi-Portal Startup
echo ==================================================
echo.

if not exist "node_modules" (
  echo [ERROR] node_modules not found. Run "npm install" first.
  exit /b 1
)

set "PORT_CONFLICT=0"
for %%P in (8080 5173 5174) do (
  netstat -ano | findstr /R ":%%P .*LISTENING" >nul 2>&1
  if !errorlevel! equ 0 (
    echo [ERROR] Port %%P is already in use. Free port %%P and try again.
    set "PORT_CONFLICT=1"
  )
)

if "%PORT_CONFLICT%"=="1" (
  echo.
  echo Startup aborted due to port conflict.
  exit /b 1
)

echo Starting Backend API server on port 8080...
start "MediVault Backend (8080)" cmd /k "cd /d "%~dp0" && set PORT=8080 && npm run dev:backend"

echo Starting Patient Portal on port 5173...
start "MediVault Patient Portal (5173)" cmd /k "cd /d "%~dp0" && set PORT=5173 && set VITE_PORTAL_MODE=patient && set VITE_BACKEND_URL=http://localhost:8080 && npm run dev:patient"

echo Starting Doctor Portal on port 5174...
start "MediVault Doctor Portal (5174)" cmd /k "cd /d "%~dp0" && set PORT=5174 && set VITE_PORTAL_MODE=doctor && set VITE_BACKEND_URL=http://localhost:8080 && npm run dev:doctor"

echo.
echo ==================================================
echo   All MediVault services launched independently:
echo   - Patient Portal : http://localhost:5173/patient
echo   - Doctor Portal  : http://localhost:5174/doctor
echo   - Backend API    : http://localhost:8080/api
echo   - Database       : PostgreSQL (Supabase)
echo ==================================================
echo.
endlocal
