#Requires -Version 5.1
<#
.SYNOPSIS
  Dump the Roastery PostgreSQL database (requires pg_dump on PATH).
#>
param(
    [string]$Database = "roastery",
    [string]$HostName = "localhost",
    [int]$Port = 5432,
    [string]$Username = "roastery",
    [string]$OutDir
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
if (-not $OutDir) {
    $OutDir = Join-Path $root "backups\db"
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue
if (-not $pgDump) {
    throw "pg_dump not found on PATH. Install PostgreSQL client tools or add them to PATH."
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $OutDir "roastery-$stamp.dump"

Write-Host "Creating backup $outFile ..."
& $pgDump.Source -h $HostName -p $Port -U $Username -Fc -f $outFile $Database
Write-Host "Backup complete."
Write-Host "Restore example: pg_restore -h $HostName -p $Port -U $Username -d $Database --clean --if-exists `"$outFile`""
