$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location "$root\frontend"
npm run build

$wwwroot = "$root\backend\src\Roastery.Api\wwwroot"
if (Test-Path $wwwroot) {
    Remove-Item $wwwroot -Recurse -Force
}
New-Item -ItemType Directory -Path $wwwroot | Out-Null
Copy-Item -Path "$root\frontend\dist\*" -Destination $wwwroot -Recurse -Force
Write-Host "Frontend copied to $wwwroot"
