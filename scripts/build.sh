#!/bin/sh
# Construit DRCTouch.exe pour Windows avec le numéro de version du fichier VERSION
# suivi du commit : 0.5.4-0e096b2. Usage : scripts/build.sh [sortie]
# -H windowsgui : pas de console au lancement (icône dans la zone de notification).
set -eu
cd "$(dirname "$0")/.."
out="${1:-dist/DRCTouch.exe}"
v="$(tr -d ' \r\n' < VERSION)"
c="$(git rev-parse --short HEAD 2>/dev/null || echo local)"
if [ -n "$(git status --porcelain 2>/dev/null)" ]; then c="$c-modifie"; fi
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath \
  -ldflags "-s -w -H windowsgui -X drctouch/internal/app.Version=$v-$c" -o "$out" ./cmd/drctouch
echo "$out : DRCTouch $v-$c"
