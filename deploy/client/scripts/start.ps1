#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$appDir = Join-Path $root "app"
$exe = Join-Path $appDir "Roastery.Api.exe"
$pidFile = Join-Path $root "roastery.pid"
$logDir = Join-Path $root "logs"
$url = if ($env:ASPNETCORE_URLS) { $env:ASPNETCORE_URLS } else { "http://0.0.0.0:5080" }

if (-not (Test-Path $exe)) {
    throw "Roastery.Api.exe not found at $exe. Extract a full release package first."
}

# Prefer Windows service when installed.
$svc = Get-Service -Name "Roastery" -ErrorAction SilentlyContinue
if ($svc) {
    if ($svc.Status -ne "Running") {
        Start-Service -Name "Roastery"
        Write-Host "Started Windows service 'Roastery'."
    } else {
        Write-Host "Windows service 'Roastery' is already running."
    }
    Write-Host "Open $url (use the machine IP from other PCs)."
    exit 0
}

if (Test-Path $pidFile) {
    $existing = Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($existing -and (Get-Process -Id $existing -ErrorAction SilentlyContinue)) {
        Write-Host "Roastery already running (PID $existing)."
        exit 0
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd"
$stdout = Join-Path $logDir "roastery-$stamp.log"
$stderr = Join-Path $logDir "roastery-$stamp.err.log"

$env:ASPNETCORE_ENVIRONMENT = "Production"
$env:ASPNETCORE_URLS = $url

$proc = Start-Process -FilePath $exe `
    -WorkingDirectory $appDir `
    -PassThru `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdout `
    -RedirectStandardError $stderr

$proc.Id | Set-Content -Path $pidFile -Encoding ascii
Write-Host "Roastery started (PID $($proc.Id))."
Write-Host "URL: $url"
Write-Host "Logs: $logDir"
