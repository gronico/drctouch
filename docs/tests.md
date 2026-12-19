# Tests

```sh
go vet ./...
GOOS=windows go vet ./...
go test -race ./...
go test -bench . -run '^$' ./internal/state/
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
| Unitaires | `internal/config` `TestEnergyPageExtraButtons`, `internal/web` `TestEnergyPanelHasNoGauges` | Page Énergie : plus de jauges, zones Allumage, Quantique et radar, Systèmes un par un, boutons ON et OFF reliés aux actions officielles, « Tout éteindre » protégé |
| Unitaires | `internal/config` `TestCharacterPageZones` | Page Personnage : la lampe est dans la zone Interface avec mobiGlas et la carte stellaire, radio et proximité dans la zone Communication, plus rien de tout ça dans Interactions |
| Unitaires | `internal/web` `TestKeepAliveButtonIsSmall`, `TestKeepAliveExplanation` | Bouton Keep Alive petit (pas toute la largeur, pas plus haut qu'un bouton ordinaire), explication « Active la lampe et accroupis le personnage au hasard toutes les 2 à 3 minutes. » ; vérifié aussi dans le navigateur |
| Intégration | `internal/game` | Client gRPC contre le faux jeu : flux, reconnexion, mauvaise phrase secrète, phrase régénérée, blocage après trop de refus, jeu sans phrase, flux figé, contrat gardé entre deux révisions, limite de 200 ms, appui long en cours |
| Intégration | `internal/hub` | Plusieurs appareils sur des pages différentes, appareil figé qui ne bloque pas les autres, révocation |
| Bout en bout | `internal/app` | Programme complet avec faux jeu : appairage, page, bouton, deux appareils indépendants |
| Performance | `internal/ships` `TestMatchIsFast`, `BenchmarkMatchRSIShip`, `BenchmarkParseShipMatrix` | Correspondance d'un vaisseau en moins de 2 ms (environ 30 µs mesurées), lecture de la liste RSI complète en environ 2 ms |
| Performance | `internal/app` `TestLatency`, benchmarks `internal/state`, `tests/e2e/run.mjs` | Latence jeu vers page, coût de l'aplatissement et des différences, pages Énergie et Personnage dessinées en moins de 300 ms |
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
| Navigateur | `tests/e2e/run.mjs` | Vraie page dans Chrome : tablette et téléphone, pages, boutons, protections, captures |

## Test dans le navigateur

Il faut Node et Playwright avec Chrome.

```sh
go build -o /tmp/grotouch ./cmd/grotouch
node tests/e2e/run.mjs /tmp/grotouch /tmp/captures
```

Avec `E2E_RSI=1`, le script charge aussi le vrai modèle 3D depuis le site de RSI et vérifie qu'il s'affiche à la place de l'image fixe (WebGL logiciel). Avec en plus `E2E_VAISSEAU=DRAK_Clipper` (ou une autre classe), le faux jeu pilote ce vaisseau (`GROTOUCH_FAUX_VAISSEAU`) : le script vérifie son modèle 3D, sa fiche RSI et ses données de jeu. Sans, GroTouch est lancé hors ligne (`GROTOUCH_HORS_LIGNE=1`).

Le script lance GroTouch avec `-fake`, appaire une tablette (boutons) et un téléphone (lecture seule), parcourt les pages, appuie sur des boutons, vérifie l'appui long, la confirmation, l'entrée et la sortie du plein écran (et le conseil affiché quand le navigateur ne le permet pas), vérifie la fiche du vaisseau (liste RSI déposée à l'avance) et ses données de jeu (coque, boucliers, résistances, voyage), l'absence de voyants et de boutons en double, les jauges rondes et les cartes groupées du Personnage, la page Énergie sans jauges avec ses trois zones de boutons (et son temps d'affichage), fait tourner le téléphone (portrait puis paysage puis portrait) en vérifiant que la mise en page suit, et enregistre des captures.

## À vérifier à la main sur Windows

Ce que les tests automatiques ne peuvent pas couvrir :

1. Lancer `GroTouch.exe`, l'administration s'ouvre.
2. Installer le certificat sur la tablette, appairer.
3. Jeu lancé : l'état passe à « Jeu connecté », les valeurs bougent.
4. Bouton **Train** : le train sort (action native).
5. Bouton **Leurres** : la touche H part, Star Citizen au premier plan.
6. Mettre une autre fenêtre au premier plan : **Leurres** répond « Star Citizen n'est pas au premier plan ».
7. Bouton **Éjection** : relâcher avant la fin annule.
