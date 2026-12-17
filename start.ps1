$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectDir

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  MediVault AI - Multi-Portal Startup" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path (Join-Path $ProjectDir "node_modules"))) {
  Write-Host "[ERROR] node_modules not found. Run 'npm install' first." -ForegroundColor Red
  exit 1
}

$ports = @(
  @{ Port = 8080; Name = "Backend API" },
  @{ Port = 5173; Name = "Patient Portal" },
  @{ Port = 5174; Name = "Doctor Portal" }
)

$conflict = $false
foreach ($entry in $ports) {
  $inUse = Get-NetTCPConnection -LocalPort $entry.Port -State Listen -ErrorAction SilentlyContinue
  if ($inUse) {
    Write-Host "[ERROR] Port $($entry.Port) ($($entry.Name)) is already occupied by PID $($inUse[0].OwningProcess)." -ForegroundColor Red
    $conflict = $true
  }
}

if ($conflict) {
  Write-Host "`nStartup aborted due to port conflict." -ForegroundColor Red
  exit 1
}

Write-Host "Starting Backend API (port 8080)..." -ForegroundColor Green
Start-Process -FilePath "powershell.exe" -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$ProjectDir'; `$env:PORT='8080'; npm run dev:backend"
)

Write-Host "Starting Patient Portal (port 5173)..." -ForegroundColor Green
Start-Process -FilePath "powershell.exe" -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$ProjectDir'; `$env:PORT='5173'; `$env:VITE_PORTAL_MODE='patient'; `$env:VITE_BACKEND_URL='http://localhost:8080'; npm run dev:patient"
)

Write-Host "Starting Doctor Portal (port 5174)..." -ForegroundColor Green
Start-Process -FilePath "powershell.exe" -ArgumentList @(
  "-NoExit",
  "-Command",
  "Set-Location '$ProjectDir'; `$env:PORT='5174'; `$env:VITE_PORTAL_MODE='doctor'; `$env:VITE_BACKEND_URL='http://localhost:8080'; npm run dev:doctor"
)

Write-Host ""
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  All MediVault services launched independently:" -ForegroundColor Cyan
Write-Host "  - Patient Portal : http://localhost:5173/patient"
Write-Host "  - Doctor Portal  : http://localhost:5174/doctor"
Write-Host "  - Backend API    : http://localhost:8080/api"
Write-Host "  - Database       : PostgreSQL (Supabase)"
Write-Host "==================================================" -ForegroundColor Cyan
