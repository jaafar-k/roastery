#Requires -Version 5.1
<#
.SYNOPSIS
  Apply a Roastery release zip while keeping production settings.

.EXAMPLE
  .\update.ps1 -PackageZip "D:\Incoming\roastery-1.0.1-win-x64.zip"
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$PackageZip
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$scripts = Join-Path $root "scripts"
$appDir = Join-Path $root "app"
$configFile = Join-Path $appDir "appsettings.Production.json"
$backupRoot = Join-Path $root "backups"
$staging = Join-Path $env:TEMP ("roastery-update-" + [guid]::NewGuid().ToString("N"))

if (-not (Test-Path $PackageZip)) {
    throw "Package zip not found: $PackageZip"
}

Write-Host "Stopping Roastery..."
& (Join-Path $scripts "stop.ps1")

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $backupRoot $stamp
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

if (Test-Path $appDir) {
    Write-Host "Backing up current app to $backupDir\app"
    Copy-Item $appDir (Join-Path $backupDir "app") -Recurse -Force
}

# Preserve client config across updates.
$configBackup = $null
if (Test-Path $configFile) {
    $configBackup = Join-Path $backupDir "appsettings.Production.json"
    Copy-Item $configFile $configBackup -Force
}

New-Item -ItemType Directory -Force -Path $staging | Out-Null
Write-Host "Extracting $PackageZip ..."
Expand-Archive -Path $PackageZip -DestinationPath $staging -Force

# Zip may contain a single top-level folder.
$payload = Get-ChildItem $staging | Where-Object { $_.PSIsContainer } | Select-Object -First 1
if (-not $payload) { $payload = Get-Item $staging }

$newApp = Join-Path $payload.FullName "app"
if (-not (Test-Path $newApp)) {
    # Allow zips that contain the published output directly.
    if (Test-Path (Join-Path $payload.FullName "Roastery.Api.exe")) {
        $newApp = $payload.FullName
    } else {
        throw "Could not find app\ or Roastery.Api.exe inside the package."
    }
}

Write-Host "Replacing application files..."
if (Test-Path $appDir) {
    Remove-Item $appDir -Recurse -Force
}
Copy-Item $newApp $appDir -Recurse -Force

# Refresh helper scripts/docs from the package when present.
foreach ($name in @("scripts", "README.txt", "VERSION.json")) {
    $src = Join-Path $payload.FullName $name
    if (Test-Path $src) {
        $dest = Join-Path $root $name
        if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
        Copy-Item $src $dest -Recurse -Force
    }
}

if ($configBackup -and (Test-Path $configBackup)) {
    Copy-Item $configBackup (Join-Path $appDir "appsettings.Production.json") -Force
    Write-Host "Restored appsettings.Production.json from previous install."
} else {
    Write-Warning "No previous Production settings found. Edit app\appsettings.Production.json before starting."
}

Remove-Item $staging -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "Starting Roastery..."
& (Join-Path $scripts "start.ps1")

try {
    Start-Sleep -Seconds 2
    $ver = Invoke-RestMethod -Uri "http://127.0.0.1:5080/api/version" -TimeoutSec 10
    Write-Host ("Update complete. Running version: {0}" -f $ver.version)
} catch {
    Write-Warning "App started but /api/version is not reachable yet. Check logs\ and PostgreSQL."
}
