#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Install Roastery as a Windows service (auto-start on boot).
#>
param(
    [string]$Urls = "http://0.0.0.0:5080"
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$appDir = Join-Path $root "app"
$exe = Join-Path $appDir "Roastery.Api.exe"
$serviceName = "Roastery"

if (-not (Test-Path $exe)) {
    throw "Roastery.Api.exe not found. Run from an extracted release package."
}

& (Join-Path $root "scripts\stop.ps1")

$existing = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($existing) {
    sc.exe stop $serviceName | Out-Null
    sc.exe delete $serviceName | Out-Null
    Start-Sleep -Seconds 1
}

# sc.exe binPath must be a single quoted command line.
$binPath = "`"$exe`""
$envArgs = "ASPNETCORE_ENVIRONMENT=Production ASPNETCORE_URLS=$Urls"
# Prefer setting environment via registry for the service account after create.
sc.exe create $serviceName binPath= $binPath start= auto DisplayName= "Roastery Management & POS" | Out-Null
sc.exe description $serviceName "Local Roastery management and POS API/UI" | Out-Null

# Persist environment variables for the service.
$regPath = "HKLM:\SYSTEM\CurrentControlSet\Services\$serviceName"
New-ItemProperty -Path $regPath -Name "Environment" -PropertyType MultiString -Force -Value @(
    "ASPNETCORE_ENVIRONMENT=Production",
    "ASPNETCORE_URLS=$Urls"
) | Out-Null

# Working directory: create a tiny wrapper is hard with sc; set AppDirectory via AppContext.
# Publish layout uses ContentRoot next to the exe, which ASP.NET resolves from AppContext.BaseDirectory.

Start-Service -Name $serviceName
Write-Host "Service '$serviceName' installed and started."
Write-Host "URL: $Urls"
Write-Host "To remove:  sc.exe stop $serviceName ; sc.exe delete $serviceName"
