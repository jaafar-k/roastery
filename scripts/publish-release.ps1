#Requires -Version 5.1
<#
.SYNOPSIS
  Build a client-ready Roastery release zip (self-contained Windows x64 by default).

.EXAMPLE
  .\scripts\publish-release.ps1
  .\scripts\publish-release.ps1 -Version 1.0.1
  .\scripts\publish-release.ps1 -FrameworkDependent
#>
param(
    [string]$Version,
    [string]$Runtime = "win-x64",
    [switch]$FrameworkDependent,
    [switch]$SkipFrontend
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

if (-not $Version) {
    $propsPath = Join-Path $root "Directory.Build.props"
    $match = Select-String -Path $propsPath -Pattern "<Version>([^<]+)</Version>" | Select-Object -First 1
    if ($match) { $Version = $match.Matches[0].Groups[1].Value } else { $Version = "0.0.0" }
}

Write-Host "Publishing Roastery $Version ($Runtime)..."

if (-not $SkipFrontend) {
    & (Join-Path $root "scripts\build-frontend.ps1")
}

# Drop stale static-asset compression cache after wwwroot refresh.
$compressed = Join-Path $root "backend\src\Roastery.Api\obj"
Get-ChildItem $compressed -Directory -Filter "compressed" -Recurse -ErrorAction SilentlyContinue |
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

$project = Join-Path $root "backend\src\Roastery.Api\Roastery.Api.csproj"
$publishDir = Join-Path $root "artifacts\publish\$Runtime"
if (Test-Path $publishDir) { Remove-Item $publishDir -Recurse -Force }

$selfContained = -not $FrameworkDependent
$publishArgs = @(
    "publish", $project,
    "-c", "Release",
    "-r", $Runtime,
    "--self-contained", ($selfContained.ToString().ToLowerInvariant()),
    "-o", $publishDir,
    "-p:Version=$Version",
    "-p:InformationalVersion=$Version",
    "-p:PublishSingleFile=false"
)
if ($selfContained) {
    $publishArgs += "-p:IncludeNativeLibrariesForSelfExtract=true"
}

dotnet @publishArgs
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed." }

# Ensure Production settings template is present (do not ship secrets from developer machine).
$prodSettings = Join-Path $publishDir "appsettings.Production.json"
$template = Join-Path $root "backend\src\Roastery.Api\appsettings.Production.json"
Copy-Item $template $prodSettings -Force

$packageName = "roastery-$Version-$Runtime"
$packageRoot = Join-Path $root "artifacts\$packageName"
if (Test-Path $packageRoot) { Remove-Item $packageRoot -Recurse -Force }

New-Item -ItemType Directory -Force -Path (Join-Path $packageRoot "app") | Out-Null
Copy-Item (Join-Path $publishDir "*") (Join-Path $packageRoot "app") -Recurse -Force

# Client scripts + docs
Copy-Item (Join-Path $root "deploy\client\scripts") (Join-Path $packageRoot "scripts") -Recurse -Force
Copy-Item (Join-Path $root "deploy\client\README.txt") (Join-Path $packageRoot "README.txt") -Force

$versionInfo = [ordered]@{
    name            = "Roastery"
    version         = $Version
    runtime         = $Runtime
    selfContained   = $selfContained
    builtAtUtc      = [DateTimeOffset]::UtcNow.ToString("o")
    updateCommand   = '.\scripts\update.ps1 -PackageZip ".\roastery-VERSION-win-x64.zip"'
}
$versionInfo | ConvertTo-Json | Set-Content -Path (Join-Path $packageRoot "VERSION.json") -Encoding utf8

$zipPath = Join-Path $root "artifacts\$packageName.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path $packageRoot -DestinationPath $zipPath -CompressionLevel Optimal

Write-Host ""
Write-Host "Release ready:"
Write-Host "  Folder: $packageRoot"
Write-Host "  Zip:    $zipPath"
Write-Host ""
Write-Host "Give the zip to the client. They extract it and run scripts\start.ps1 (first time) or scripts\update.ps1 (updates)."
