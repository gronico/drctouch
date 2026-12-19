# Tests

```sh
go vet ./...
GOOS=windows go vet ./...
go test -race ./...
go test -bench . -run '^$' ./internal/state/ ./internal/actions/ ./internal/app/ ./internal/config/
```

## Ce qui est testé

| Type | Où | Quoi |
| --- | --- | --- |
| Unitaires | `internal/state` | Aplatissement, champs absents, différences, filtres, événements dérivés |
| Unitaires | `internal/actions` | Routage natif ou touches, repli, anti-rebond, appui long, confirmation, touches maintenues, premier plan, lecture seule |
| Unitaires | `internal/security`, `internal/certs` | Appairage, blocage après 5 échecs, jetons, révocation, contrôle Host/Origin, contraintes de noms du certificat |
| Unitaires | `internal/web` | En-têtes de sécurité, contrôles Host et adresse, administration réservée au PC, révocation qui coupe la connexion |
| Conformité | `internal/config` | Chaque action native est dans la liste officielle de CIG ; chaque chemin des pages existe dans le schéma officiel ; un bouton maintenu natif est maintenable |
| Unitaires | `internal/config` | Lecture du profil, `USER.cfg`, cohérence entre `layout.json` et `actions.json` |
| Unitaires | `internal/config` `TestPrefersLiveOverPTU`, `TestFallsBackToPTUWithoutLive`, `TestMigratesOldChannelToLive`, `TestNewConfigIsLive` | Canal du jeu : LIVE pris dès qu'il est installé (ancienne phrase du PTU ignorée, `USER.cfg` écrit dans LIVE), autre canal seulement sans LIVE, ancien `config.json` sur PTU, EPTU ou TECH-PREVIEW remis une fois sur LIVE sans perdre les autres réglages, canal choisi ensuite gardé |
| Intégration | `internal/app` `TestPointsToLiveAfterPTU` | Programme complet avec un ancien `config.json` réglé sur le PTU : canal LIVE enregistré et affiché, phrase lue dans le profil LIVE, `USER.cfg` écrit dans LIVE et pas dans PTU |
| Performance | `internal/config` `BenchmarkInstallLive` | Recherche de l'installation (appelée à chaque statut et relecture de la phrase) : avec LIVE installé, un seul dossier testé, aucun profil lu |
| Unitaires | `internal/config` `TestEnergyPageExtraButtons`, `internal/web` `TestEnergyPanelHasNoGauges` | Page Énergie : plus de jauges, zones Allumage (Prêt au vol seul), Quantique et Radar, plus de boutons ON et OFF un par un ni Allumer et Tout éteindre |
| Unitaires | `internal/config` `TestFlightPageBlocks`, `internal/web` `TestInlineGroupStyle` | Page Vol : blocs dans cet ordre, avec leurs mesures et leur largeur : Propulsion (zone : Vitesse, Boost), Altitudes (carte `inline` : Altitude, Alt. radar), Instruments de vol (carte `inline` sur trois colonnes : Cap, Vit. verticale, G), Carburant (zone : Hydrogène, Quantique), Défense (zone : Boucliers, Coque) ; unités gardées ; plus de case séparée pour ces mesures ; style `inline` reconnu par `app.js` et mis en page par `style.css` (côte à côte, deux par ligne sur téléphone) |
| Unitaires | `internal/web` `TestCheckButtons` | Check boutons : tout bouton à état (hors panneau d'énergie) reçoit un interrupteur, `aria-pressed` suit l'état, style de l'interrupteur (curseur à droite et lumineux quand il est allumé, bouton qui reste sombre) ; vérifié aussi dans le navigateur (les 13 check boutons de la page Vol, interrupteur à droite, état suivi, Train qui bascule, aucun interrupteur sur les autres boutons ni dans le panneau d'énergie) |
| Intégration | `internal/app` `TestFlightInstruments` | Programme complet avec faux jeu : les cinq blocs de la page Vol sont dans le `hello` avec leurs mesures, un abonnement à leurs seuls chemins reçoit toutes les valeurs (cap, altitudes, vitesse verticale, G, carburants, boost, faces des boucliers, coque) |
| Performance | `internal/app` `TestFlightInstrumentsLatency`, `tests/e2e/run.mjs` | Latence jeu vers les blocs de la page Vol sous 150 ms en moyenne (400 ms au pire) ; page Vol dessinée en moins de 1 s (quelques dizaines de ms en pratique ; limite large pour la machine partagée de GitHub, meilleur de 3 essais) |
| Unitaires | `internal/config` `TestCharacterPageZones` | Page Personnage : la lampe est dans la zone Interface avec mobiGlas et la carte stellaire, radio et proximité dans la zone Communication empilée sous Position, Keep Alive sur une colonne, Interface sur trois, plus rien de tout ça dans Interactions ; disposition vérifiée aussi dans le navigateur (tablette 1180 px et iPad 1024 px) |
| Unitaires | `internal/web` `TestKeepAliveButtonIsSmall`, `TestKeepAliveExplanation` | Bouton Keep Alive petit (pas toute la largeur, pas plus haut qu'un bouton ordinaire), explication « Active la lampe et accroupis le personnage au hasard toutes les 2 à 3 minutes. » ; vérifié aussi dans le navigateur |
| Intégration | `internal/game` | Client gRPC contre le faux jeu : flux, reconnexion, mauvaise phrase secrète, phrase régénérée, blocage après trop de refus, jeu sans phrase, flux figé, contrat gardé entre deux révisions, limite de 200 ms, appui long en cours |
| Intégration | `internal/hub` | Plusieurs appareils sur des pages différentes, appareil figé qui ne bloque pas les autres, révocation |
| Bout en bout | `internal/app` | Programme complet avec faux jeu : appairage, page, bouton, deux appareils indépendants |
| Performance | `internal/ships` `TestMatchIsFast`, `BenchmarkMatchRSIShip`, `BenchmarkParseShipMatrix` | Correspondance d'un vaisseau en moins de 2 ms (environ 30 µs mesurées), lecture de la liste RSI complète en environ 2 ms |
| Performance | `internal/app` `TestLatency`, benchmarks `internal/state`, `tests/e2e/run.mjs` | Latence jeu vers page, coût de l'aplatissement et des différences, pages Énergie et Personnage dessinées en moins de 1 s (quelques dizaines de ms en pratique ; mesuré dans la page, de l'appui sur l'onglet à l'image suivante, meilleur de 3 essais) |
| Documentation | `docs` | Chaque page se rend en HTML, les liens entre pages existent, seuls les fichiers `.md` sont servis, le HTML brut n'est pas recopié, chaque bouton livré figure dans « Pages et boutons » |
| Intégration | `internal/ships` | Image du vaisseau contre un faux wiki : titre exact et redirection d'abord, pages hors sujet écartées, vignette plutôt qu'original, image du joueur prioritaire, une seule recherche pour 20 tablettes, échecs retenus, fichiers non image refusés, noms de classe filtrés |
| Intégration | `internal/ships` (RSI) | Modèle 3D contre un faux site de RSI : liste des vaisseaux, identifiant de la page, requête GetShip, adresses étrangères refusées, une seule recherche pour 10 tablettes, choix du bon vaisseau (constructeur, mots du nom), liste lue même avec des nombres en texte (`TestParseShipMatrixTolerant`), anciennes adresses gardées recherchées à nouveau, nouvel essai en 30 s si le site ne répond pas, page RSI lue dans le wiki pour un vaisseau absent de la liste |
| Unitaires | `internal/ships` `match_test.go` | Correspondance classe du jeu → nom RSI sur la vraie liste RSI (`testdata/rsi-ship-matrix-noms.json`) : 159 classes du jeu (Clipper, Mk II, F7C-M, Hercules, Alpha Wolf, Idris, San'tok.yāi...), avec et sans nom affiché, et chacun des 256 vaisseaux de la liste retrouvé |
| Intégration | `internal/ships` `wiki_test.go`, `internal/web` `TestShipModel` | Données de jeu contre un faux wiki : valeurs du Clipper, résistances converties en %, recherche par classe puis par nom, gardées sur le PC, hors ligne, réponse vide traitée comme une panne passagère, échappement des requêtes ; adresse `/api/vaisseau/combat` |
| Unitaire | `internal/keepalive` | Délai tiré entre 2 et 3 minutes, gestes au hasard (lampe, accroupi, les deux dans un ordre au hasard), arrêt immédiat même pendant une pause, résultat remonté |
| Intégration | `internal/hub` `TestKeepAlive` | Allumé par une tablette, état envoyé à tous, refusé en lecture seule |
| Réseau réel | `internal/ships` `TestLiveRSI` | Neuf modèles (dont le Clipper) cherchés sur le vrai site de RSI ; seulement avec `GROTOUCH_LIVE_RSI=1` |
| Réseau réel | `internal/ships` `TestLiveCombat` | Données de jeu du Clipper, du Gladius, du Hornet Mk II et de l'Aurora sur le vrai wiki ; seulement avec `GROTOUCH_LIVE_WIKI=1` (le wiki peut répondre vide s'il reçoit trop de requêtes d'affilée) |
| Réseau réel | `internal/ships` `TestLiveWiki` | Huit vaisseaux cherchés sur le vrai Star Citizen Wiki ; seulement avec `GROTOUCH_LIVE_WIKI=1` |
| Navigateur | `tests/e2e/run.mjs` | Vraie page dans Chrome : tablette et téléphone, barre des onglets (Deck, Vaisseau, Diagnostic, Debug), boutons, protections, captures |
| Unitaires | `internal/state` `TestSchemaPaths*` | Onglet Debug : chaque valeur envoyée par le faux jeu figure dans la liste du schéma ; liste triée, sans `events`, renommage `vehicle.state` appliqué, types, valeurs d'énumération, champs des listes, commentaires |
| Unitaires | `internal/actions` `TestWithDebugButtons`, `TestDebugButtonsThroughEngine` | Boutons `sdk:` : un par action, sans doublon, action native seule, protections reprises d'`actions.json`, actions dangereuses toujours protégées, refus en lecture seule, action absente du jeu indisponible |
| Intégration | `internal/app` `TestDebugTab` | Programme complet avec faux jeu : partie `debug` du `hello`, chaque action a son bouton, action de la dernière liste du jeu ajoutée, abonnement à tout l'état, appui `sdk:` qui agit, autodestruction protégée, compteur de l'administration inchangé |
| Unitaires | `internal/web` `TestDebugTabServed` | `debug.js` servi et chargé après `app.js`, pas de HTML brut, abonnement à tout |
| Performance | `internal/state` `BenchmarkSchemaPaths`, `internal/actions` `BenchmarkWithDebugButtons`, `internal/app` `BenchmarkDebugHello`, `TestDebugHelloSize`, `tests/e2e/run.mjs` | Coût de la liste des chemins (≈ 0,3 ms) et des boutons `sdk:`, partie `debug` du `hello` sous 120 Ko (≈ 45 Ko), onglet Debug dessiné en moins de 800 ms (≈ 150 ms) et mis à jour en moins de 25 ms (≈ 0,5 ms) |
| Unitaires | `internal/config` `deck_test.go` | Onglet Deck (`deck.json`, importé de StarDeck) : les 9 modèles et leur grille, noms de pages uniques, dossiers rattachés à une page, touches dans la grille sans chevauchement, types de touches connus de `deck.js`, cibles de pages existantes, actions dans la liste officielle de CIG, valeurs présentes dans le schéma officiel, interrupteurs avec action, aucune touche clavier, molettes connues, règles de changement de page, actions dangereuses protégées |
| Unitaires | `internal/web` `TestDeckServed`, `TestDeckRequestChecked`, `TestDeckTabServed` | `/api/deck` servi (compressé si demandé), Host étranger refusé, `deck-core.js` et `deck.js` chargés entre `app.js` et `debug.js`, pas de HTML brut, styles présents |
| Unitaires | `tests/deck/deck-core.test.mjs` | Calculs de l'onglet Deck sans navigateur (`node --test tests/deck/*.test.mjs`) : lecture et formats des valeurs, interrupteurs, voyants, lieu et page automatique avec ses délais, modèle choisi selon l'écran |
| Intégration | `internal/app` `TestDeckTab` | Programme complet avec faux jeu : profils servis, chaque action d'une touche a son bouton `sdk:`, `hello` inchangé, abonnement aux seules valeurs du Deck, appui sur Train qui sort le train |
| Performance | `internal/config` `BenchmarkDeckLoad`, `internal/web` `BenchmarkDeckServe`, `internal/app` `TestDeckAPILatency`, `tests/deck`, `tests/e2e/deck.mjs` | `/api/deck` sous 100 ms (≈ 0,1 ms), page XL calculée en moins de 2 ms, 10 000 formats en moins de 50 ms, onglet Deck dessiné en moins de 800 ms (≈ 60 ms la première fois, ≈ 12 ms ensuite) et mis à jour en moins de 25 ms (≈ 0,2 ms) |
| Navigateur | `tests/e2e/deck.mjs` | Deck dans Chrome : ouvert par défaut, ses pages en onglets (celles du XL : PILOT … SALV, SCAN) puis Vaisseau, Diagnostic et Debug, anciennes pages absentes, onglet allumé qui suit la page et le dossier, retour au Deck depuis Vaisseau, modèles XL, Stream Deck + et téléphone, page automatique (PILOT puis MINE), page choisie à la main qui reste, Auto coupé et remis, dossier et retour, Train, mode NAV, siège éjectable protégé, hors ligne, voile de mort puis réapparition, molettes et leurs onglets, pas de débordement, téléphone en lecture seule, captures `deck-*.png` |

## Test dans le navigateur

Il faut Node et Playwright avec Chrome.

```sh
go build -o /tmp/grotouch ./cmd/grotouch
node tests/e2e/run.mjs /tmp/grotouch /tmp/captures
node tests/e2e/deck.mjs /tmp/grotouch /tmp/captures
```

Avec `E2E_RSI=1`, le script charge aussi le vrai modèle 3D depuis le site de RSI et vérifie qu'il s'affiche à la place de l'image fixe (WebGL logiciel). Avec en plus `E2E_VAISSEAU=DRAK_Clipper` (ou une autre classe), le faux jeu pilote ce vaisseau (`GROTOUCH_FAUX_VAISSEAU`) : le script vérifie son modèle 3D, sa fiche RSI et ses données de jeu. Sans, GroTouch est lancé hors ligne (`GROTOUCH_HORS_LIGNE=1`).

Le script lance GroTouch avec `-fake`, appaire une tablette (boutons) et un téléphone (lecture seule), vérifie la barre des onglets (pages du Deck, puis seulement Vaisseau, Diagnostic et Debug ; plus de bouton Auto des anciennes pages), la version, l'entrée et la sortie du plein écran (et le conseil affiché quand le navigateur ne le permet pas), la fiche du vaisseau (liste RSI déposée à l'avance) et ses données de jeu (coque, boucliers, résistances, voyage), l'absence de voyants et de boutons en double, l'appui long annulé sur l'éjection, la page Diagnostic (et son temps d'affichage), l'onglet Debug (toutes les valeurs, tous les boutons et toutes les actions du jeu, le filtre, une action du jeu qui agit, l'autodestruction protégée, le téléphone en lecture seule, ses temps d'affichage et de mise à jour), fait tourner le téléphone (portrait puis paysage puis portrait) en vérifiant que la mise en page suit, vérifie que le Deck continue d'être mis à jour, et enregistre des captures. Les pages Vol, Énergie et Personnage ne sont plus affichées : leurs vérifications dans le navigateur ont été retirées (leurs tests Go restent), et l'onglet Deck lui-même est vérifié par `tests/e2e/deck.mjs`.

## À vérifier à la main sur Windows

Ce que les tests automatiques ne peuvent pas couvrir :

1. Lancer `GroTouch.exe`, l'administration s'ouvre.
2. Installer le certificat sur la tablette, appairer.
3. Jeu lancé : l'état passe à « Jeu connecté », les valeurs bougent.
4. Bouton **Train** : le train sort (action native).
5. Bouton **Leurres** : la touche H part, Star Citizen au premier plan.
6. Mettre une autre fenêtre au premier plan : **Leurres** répond « Star Citizen n'est pas au premier plan ».
7. Bouton **Éjection** : relâcher avant la fin annule.

## En local sur le PC Windows

Le PC de jeu est bien plus rapide que les machines de GitHub : on peut y construire et tester GroTouch directement. Comme sur GitHub, on ne lance le build ou les tests que quand Nicolas le demande.

**Installé une fois pour toutes** (décembre 2026) :

| Outil | Version | Où | Comment |
| --- | --- | --- | --- |
| Git | 2.56 | `C:\Program Files\Git` | `winget install --id Git.Git --source winget` |
| Go | 1.27.5 | `C:\Users\groni\outils\go` | archive officielle de go.dev (empreinte SHA-256 vérifiée), sans droits admin |
| Node | 26 LTS | `C:\Users\groni\outils\node` | archive officielle de nodejs.org (empreinte vérifiée), sans droits admin, pour le test navigateur |

`outils\go\bin`, `outils\node` et `C:\Users\groni\go\bin` sont dans le `Path` de l'utilisateur. Le dépôt est cloné dans `C:\Users\groni\Documents\grotouch-dev`, sur `develop` ; Git utilise le compte GitHub de `gh` (`gh auth setup-git`). Ce dossier est séparé de `Documents\GroTouch`, qui contient l'exe en service et n'est jamais touché par le build. Pour mettre à jour Go ou Node, remplacer le dossier dans `outils` par la nouvelle archive.

**Construire l'exe** (écrit `dist\GroTouch.exe`, version lue dans `VERSION` suivie du commit) :

```powershell
cd C:\Users\groni\Documents\grotouch-dev
powershell -ExecutionPolicy Bypass -File scripts\build.ps1
```

**Tous les tests Go** (mêmes vérifications que la CI) :

```powershell
gofmt -l .
go vet ./...
go test -count=1 ./...
go test -run '^$' -bench . -benchtime 200x ./internal/state/ ./internal/hub/
```

`-race` demande cgo et un compilateur C (gcc), absents sur ce PC : sous Windows on lance les tests sans, et la CI Linux reste celle qui passe `-race`. `gofmt -l .` ne doit rien afficher.

**Test navigateur** (la première fois, `npx playwright install chromium` télécharge Chrome pour Playwright) :

```powershell
npm install --no-save --prefix tests/e2e playwright
npx --prefix tests/e2e playwright install chromium
go build -o dist\grotouch-test.exe ./cmd/grotouch
node tests/e2e/run.mjs dist\grotouch-test.exe captures
```

Pour régénérer les captures de la documentation, définir `$env:DOC_CAPTURES = 'docs/captures'` avant la dernière commande.

**Tout en une commande** : `scripts\verifier-et-lancer.ps1` construit l'exe, lance tous les tests ci-dessus (gofmt, go vet, go test, `node --test tests/deck/deck-core.test.mjs`, puis `run.mjs` et `deck.mjs` avec les captures de la documentation régénérées dans `docs\captures`) et, si tout passe, lance l'application. On l'ouvre dans sa propre fenêtre PowerShell, qui reste ouverte à la fin :

```powershell
cd C:\Users\groni\Documents\grotouch-dev
Start-Process powershell -ArgumentList '-NoExit','-ExecutionPolicy','Bypass','-File','scripts\verifier-et-lancer.ps1'
```

- Au premier échec, le script s'arrête en rouge avec l'étape fautive, sans toucher au GroTouch en service.
- Si tout passe, il **arrête le GroTouch en service** (un seul GroTouch peut tenir les ports 8443 et 8080), puis lance `dist\GroTouch.exe` dans sa fenêtre, avec les mêmes réglages et appareils (`%APPDATA%\GroTouch`).
- L'exe de `Documents\GroTouch` n'est pas remplacé : relancé à la main ou au prochain démarrage du PC, c'est lui qui revient. Le déploiement reste une étape à part.
- La première fois, il installe Playwright et son Chromium dans `tests\e2e` (téléchargement). `-SansNavigateur` saute les tests navigateur.
- Les captures régénérées sont à committer si elles ont changé.

## Sur GitHub

- **Push sur une branche `feature/...`** : seulement la construction de `GroTouch.exe` sous Windows (pas de tests). L'exe est dans les artefacts du run.
- **Pull request vers develop** : rien ne se lance ; on vérifie seulement qu'elle se merge sans conflit.
- **develop et main** : rien ne se lance tout seul.
- **À la demande** (onglet Actions, « CI », « Run workflow », ou `gh workflow run ci.yml -r develop -f quoi=tests`) : `build` pour l'exe seul, `tests` pour tous les tests (Go, navigateur, Windows) puis l'exe.

## Captures de la documentation

Les images de la documentation (`docs/captures/`) sont prises par le test navigateur. À chaque série de tests, on les régénère :

```
DOC_CAPTURES=docs/captures node tests/e2e/run.mjs /tmp/grotouch /tmp/captures
DOC_CAPTURES=docs/captures node tests/e2e/deck.mjs /tmp/grotouch /tmp/captures
```

puis on les committe avec le reste. Elles sont intégrées à l'exe et servies sur `/docs/captures/`.
