# Vérifie puis lance GroTouch sur le PC Windows, en une commande :
#   1. construit dist\GroTouch.exe (scripts\build.ps1) ;
#   2. lance tous les tests : gofmt, go vet, go test, tests Node (Deck, écran allumé),
#      tests navigateur (run.mjs et deck.mjs, captures de la documentation
#      régénérées dans docs\captures) ;
#   3. si tout passe, arrête le GroTouch en service (même ports 8443 et 8080,
#      un seul GroTouch à la fois) et lance dist\GroTouch.exe dans sa fenêtre.
# Au premier échec, le script s'arrête et n'arrête pas le GroTouch en service.
# L'exe de Documents\GroTouch n'est pas remplacé : au prochain démarrage du PC,
# c'est lui qui reviendra.
# Usage : powershell -NoExit -ExecutionPolicy Bypass -File scripts\verifier-et-lancer.ps1
param([switch]$SansNavigateur)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$debut = Get-Date

function Etape([string]$nom) { Write-Host ''; Write-Host "=== $nom ===" -ForegroundColor Cyan }
function Echec([string]$msg) {
    Write-Host ''
    Write-Host "ÉCHEC : $msg" -ForegroundColor Red
    Write-Host 'Le GroTouch en service n''a pas été touché.' -ForegroundColor Red
    exit 1
}
function Verifie([string]$quoi) { if ($LASTEXITCODE -ne 0) { Echec "$quoi (code $LASTEXITCODE)" } }

Etape 'Construction (scripts\build.ps1)'
& powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build.ps1
Verifie 'construction'
# build.ps1 règle GOOS et GOARCH pour Windows : rien à remettre, il tourne à part.

Etape 'gofmt'
$malFormes = gofmt -l .
Verifie 'gofmt'
if ($malFormes) { Echec "fichiers à formater : $($malFormes -join ', ')" }

Etape 'go vet'
go vet ./...
Verifie 'go vet'

Etape 'go test'
# -race demande cgo et gcc, absents sur ce PC : la CI Linux le fait.
go test -count=1 ./...
Verifie 'go test'

Etape 'Tests Node (Deck, écran allumé)'
node --test tests/deck/deck-core.test.mjs tests/veille/wake-core.test.mjs
Verifie 'tests Node (Deck, écran allumé)'

if ($SansNavigateur) {
    Write-Host 'Tests navigateur sautés (-SansNavigateur).' -ForegroundColor Yellow
} else {
    Etape 'Tests navigateur'
    if (-not (Test-Path tests\e2e\node_modules\playwright)) {
        Write-Host 'Installation de Playwright (première fois seulement)...'
        npm install --no-save --prefix tests/e2e playwright
        Verifie 'installation de Playwright'
        npx --prefix tests/e2e playwright install chromium
        Verifie 'installation de Chromium pour Playwright'
    }
    go build -o dist\grotouch-test.exe ./cmd/grotouch
    Verifie 'construction de l''exe de test'
    $captures = Join-Path $env:TEMP 'grotouch-captures'
    # Captures de la documentation régénérées, à committer avec le reste.
    $env:DOC_CAPTURES = 'docs/captures'
    try {
        node tests/e2e/run.mjs dist\grotouch-test.exe $captures
        Verifie 'test navigateur run.mjs'
        node tests/e2e/deck.mjs dist\grotouch-test.exe $captures
        Verifie 'test navigateur deck.mjs'
    } finally {
        Remove-Item Env:DOC_CAPTURES -ErrorAction SilentlyContinue
    }
}

Etape 'Lancement de GroTouch'
$enService = Get-Process -Name GroTouch -ErrorAction SilentlyContinue
if ($enService) {
    Write-Host "Arrêt du GroTouch en service : $(($enService | ForEach-Object { $_.Path }) -join ', ')"
    $enService | Stop-Process -Force
    $enService | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue
}
$exe = Resolve-Path dist\GroTouch.exe
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe)
$duree = [int]((Get-Date) - $debut).TotalSeconds
Write-Host ''
Write-Host "OK : tout est passé en $duree s, GroTouch lancé depuis $exe." -ForegroundColor Green
