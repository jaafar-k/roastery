#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$pidFile = Join-Path $root "roastery.pid"

$svc = Get-Service -Name "Roastery" -ErrorAction SilentlyContinue
if ($svc -and $svc.Status -eq "Running") {
    Stop-Service -Name "Roastery" -Force
    Write-Host "Stopped Windows service 'Roastery'."
    exit 0
}

if (Test-Path $pidFile) {
    $existing = Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($existing) {
        $proc = Get-Process -Id $existing -ErrorAction SilentlyContinue
        if ($proc) {
            Stop-Process -Id $existing -Force
            Write-Host "Stopped Roastery (PID $existing)."
        }
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
} else {
    Get-Process -Name "Roastery.Api" -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id $_.Id -Force
        Write-Host "Stopped Roastery.Api (PID $($_.Id))."
    }
}

Write-Host "Roastery is stopped."
