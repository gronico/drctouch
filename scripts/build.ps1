# Construit DRCTouch.exe sous Windows, comme scripts/build.sh : numéro de
# version du fichier VERSION suivi du commit (0.5.4-0e096b2, ou
# 0.5.4-0e096b2-modifie si des fichiers ne sont pas committés).
# -H windowsgui : pas de console au lancement (icône dans la zone de notification).
# Usage : powershell -ExecutionPolicy Bypass -File scripts\build.ps1 [sortie]
param([string]$Sortie = 'dist\DRCTouch.exe')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$v = (Get-Content VERSION -Raw).Trim()
$c = 'local'
if (Get-Command git -ErrorAction SilentlyContinue) {
    $h = git rev-parse --short HEAD 2>$null
    if ($LASTEXITCODE -eq 0 -and $h) { $c = $h.Trim() }
    if (git status --porcelain 2>$null) { $c = "$c-modifie" }
}

$env:GOOS = 'windows'; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'
go build -trimpath -ldflags "-s -w -H windowsgui -X drctouch/internal/app.Version=$v-$c" -o $Sortie ./cmd/drctouch
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output "$Sortie : DRCTouch $v-$c"
