# Vérifie puis lance DRCTouch sur le PC Windows, en une commande :
#   1. construit dist\DRCTouch.exe (scripts\build.ps1) ;
#   2. lance tous les tests : gofmt, go vet, go test (capture de la fenêtre Logs
#      dans docs\captures), tests Node (Deck, écran allumé, ancien nom, Son, rotation, onglets),
#      tests navigateur (run.mjs et deck.mjs, captures de la documentation
#      régénérées dans docs\captures) ;
#   3. contrôle %APPDATA%\DRCTouch\deck.json (DRCTouch.exe -check-deck) : avertit
#      seulement, en jaune, s'il ne sera pas mis à jour ou n'a pas d'icônes ;
#   4. si tout passe, arrête le DRCTouch en service, ou l'ancien GroTouch (mêmes
#      ports 8443 et 8080, un seul à la fois) et lance dist\DRCTouch.exe, sans
#      fenêtre : il se met dans la zone de notification.
# Au premier échec, le script s'arrête et n'arrête pas le DRCTouch en service.
# L'exe de Documents\GroTouch n'est pas remplacé : au prochain démarrage du PC,
# c'est lui qui reviendra.
# Usage : powershell -NoExit -ExecutionPolicy Bypass -File scripts\verifier-et-lancer.ps1
# -SansLancer : s'arrête après les tests, sans toucher au DRCTouch en service.
param([switch]$SansNavigateur, [switch]$SansLancer)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$debut = Get-Date

function Etape([string]$nom) { Write-Host ''; Write-Host "=== $nom ===" -ForegroundColor Cyan }
function Echec([string]$msg) {
    Write-Host ''
    Write-Host "ÉCHEC : $msg" -ForegroundColor Red
    Write-Host 'Le DRCTouch en service n''a pas été touché.' -ForegroundColor Red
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
go test -count=1 -timeout 5m ./...
Verifie 'go test'

Etape 'Capture de la fenêtre Logs'
# Ouvre l'icône de notification et la fenêtre du journal, et enregistre
# docs\captures\logs-fenetre.png (chemin absolu : go test tourne dans le dossier du paquet).
$env:DOC_CAPTURES = (Resolve-Path docs\captures).Path
try {
    go test -count=1 -run TestTrayAndLogsWindow -v ./internal/tray
    Verifie 'capture de la fenêtre Logs'
} finally {
    Remove-Item Env:DOC_CAPTURES -ErrorAction SilentlyContinue
}

Etape 'Tests Node (Deck, écran allumé, Son, rotation, onglets, appuis)'
node --test tests/deck/deck-core.test.mjs tests/veille/wake-core.test.mjs tests/nom/ancien-nom.test.mjs tests/son/son-core.test.mjs tests/rotation/rotation-core.test.mjs tests/onglets/tabs-core.test.mjs tests/vaisseau/holo.test.mjs tests/appuis/press-core.test.mjs tests/appuis/gestes.test.mjs
Verifie 'tests Node (Deck, écran allumé, ancien nom, Son, rotation, onglets, appuis)'

if ($SansNavigateur) {
    Write-Host 'Tests navigateur sautés (-SansNavigateur).' -ForegroundColor Yellow
} else {
    Etape 'Tests navigateur'
    if (-not (Test-Path tests\e2e\node_modules\playwright)) {
        Write-Host 'Installation de Playwright (première fois seulement)...'
        npm install --no-save --prefix tests/e2e playwright
        Verifie 'installation de Playwright'
    }
    # Chromium est dans %LOCALAPPDATA%\ms-playwright, pas dans tests\e2e : il peut manquer
    # même quand le paquet est là (mise à jour de Playwright, autre profil). Sans rien
    # télécharger quand il est déjà installé.
    npx --prefix tests/e2e playwright install chromium
    Verifie 'installation de Chromium pour Playwright'
    go build -o dist\drctouch-test.exe ./cmd/drctouch
    Verifie 'construction de l''exe de test'
    $captures = Join-Path $env:TEMP 'drctouch-captures'
    # Captures de la documentation régénérées, à committer avec le reste.
    $env:DOC_CAPTURES = 'docs/captures'
    try {
        node tests/e2e/run.mjs dist\drctouch-test.exe $captures
        Verifie 'test navigateur run.mjs'
        node tests/e2e/deck.mjs dist\drctouch-test.exe $captures
        Verifie 'test navigateur deck.mjs'
    } finally {
        Remove-Item Env:DOC_CAPTURES -ErrorAction SilentlyContinue
    }
}

if ($SansLancer) {
    $duree = [int]((Get-Date) - $debut).TotalSeconds
    Write-Host ''
    Write-Host "OK : tout est passé en $duree s (-SansLancer : DRCTouch en service inchangé)." -ForegroundColor Green
    exit 0
}

Etape 'Contrôle de deck.json'
# Lecture seule, sans bloquer : dit si le deck.json de %APPDATA%\DRCTouch sera
# créé, est à jour, sera remplacé au démarrage, ou gardé tel quel (modifié à la
# main ou inconnu : pas de nouvelles icônes). Classement dans config.CheckDefault.
$controle = & dist\DRCTouch.exe -check-deck
$codeDeck = $LASTEXITCODE
$couleur = switch ($codeDeck) { 0 { 'Green' } 3 { 'Yellow' } default { 'Red' } }
$controle | ForEach-Object { Write-Host $_ -ForegroundColor $couleur }
if ($codeDeck -ne 0) { Write-Host 'Avertissement seulement : le lancement continue.' -ForegroundColor $couleur }

Etape 'Lancement de DRCTouch'
# GroTouch : ancien nom de l'application, encore en service tant que Documents\GroTouch n'est pas mis à jour.
$enService = Get-Process -Name DRCTouch, GroTouch -ErrorAction SilentlyContinue
if ($enService) {
    Write-Host "Arrêt du DRCTouch en service : $(($enService | ForEach-Object { $_.Path }) -join ', ')"
    $enService | Stop-Process -Force
    $enService | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue
}
$exe = Resolve-Path dist\DRCTouch.exe
Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe)
$duree = [int]((Get-Date) - $debut).TotalSeconds
Write-Host ''
Write-Host "OK : tout est passé en $duree s, DRCTouch lancé depuis $exe." -ForegroundColor Green
Write-Host 'Il est dans la zone de notification (blason, près de l''horloge) : clic droit pour Admin, Logs, Quitter.' -ForegroundColor Green
