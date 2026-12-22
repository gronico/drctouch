# Tests

```sh
go vet ./...
GOOS=windows go vet ./...
go test -race ./...
go test -bench . -run '^$' ./internal/state/ ./internal/actions/ ./internal/app/ ./internal/config/ ./internal/hub/ ./internal/web/
```

## Ce qui est testé

| Type | Où | Quoi |
| --- | --- | --- |
| Unitaires | `internal/state` | Aplatissement, champs absents, différences, filtres, événements dérivés ; `flattener_test.go` : une trame ne laisse rien dans la suivante, un état publié n'est jamais modifié, renommage le plus long (même liste que `SchemaPaths`), messages vides, différence appliquée à l'état d'avant = état d'après, filtre non appelé quand rien ne change |
| Unitaires | `internal/actions` | Routage natif ou touches, repli, anti-rebond, appui long, confirmation, touches maintenues, premier plan, lecture seule |
| Unitaires | `internal/actions` `press_test.go` | Ordre des appuis, avec un clavier et un jeu retenus par le test : tape rapide dont le relâchement arrive avant la touche enfoncée, deux appuis simultanés (une seule frappe), nouvel appui qui attend les touches levées, bouton lent qui ne bloque pas les autres, durée du doigt envoyée au jeu, appui protégé annulé aussitôt (`HOLDING` avant `CANCELLED`), touche refusée sans rien laisser en mémoire, déconnexion pendant un appui, ancienne minuterie sans effet sur l'appui suivant, plusieurs appareils en parallèle |
| Intégration | `internal/hub` `press_test.go` | Tape rapide envoyée par une tablette sur un bouton maintenu : touche enfoncée puis levée, `HOLDING` avant `RELEASED`, dans l'ordre à chaque fois ; déconnexion juste après un appui : touche levée |
| Unitaires | `internal/security`, `internal/certs` | Appairage, blocage après 5 échecs, jetons, révocation, contrôle Host/Origin, contraintes de noms du certificat |
| Unitaires | `internal/secret` | DPAPI : aller-retour, seule la clé « DRCTouch v1 » sert (un secret scellé avec l'ancienne « GroTouch v1 » ne s'ouvre plus), autre entropie refusée |
| Unitaires | `internal/web` `TestWebIcons` | Icônes du site : `favicon.ico` (3 tailles), `icon-32.png`, `apple-touch-icon.png` (180), `icon-192.png` et `icon-512.png` servies en PNG à la bonne taille, référencées par la page et le manifeste, servies aussi par la page d'installation (installation, administration, documentation), plus d'`icon.svg` |
| Unitaires | `scripts/icone` `TestBuildICO`, `TestBuildSyso`, `TestCommittedIcon` | Icône de l'exe : `.ico` relu (tailles, PNG), arbre de ressources du `.syso` (RT_ICON, RT_GROUP_ICON, langue, données), `assets/icone/drctouch.ico` avec ses 7 tailles (256 à 16 px) en PNG valides, `cmd/drctouch/rsrc_windows_amd64.syso` présent (COFF amd64, section `.rsrc`) et à jour avec l'icône |
| Unitaires | `internal/web` | En-têtes de sécurité, contrôles Host et adresse, administration réservée au PC, révocation qui coupe la connexion |
| Unitaires | `internal/web` `routes_test.go` | Chaque adresse déclarée dans `server.go` et `docs.go` (lues dans le code, une nouvelle est donc contrôlée d'office) refuse une adresse publique et un Host étranger ; chaque adresse d'administration refuse une tablette, un Host étranger et une clé absente ou fausse ; réglages et appairage mal formés ou trop longs refusés avec un message, page Vaisseau sans recherche de vaisseaux ; documentation rendue une fois (ETag, `304`, gzip), lien « Retour » seulement sur le serveur des tablettes |
| Conformité | `internal/config` | Chaque action native est dans la liste officielle de CIG ; chaque chemin des pages existe dans le schéma officiel ; un bouton maintenu natif est maintenable |
| Unitaires | `internal/config` | Lecture du profil, `USER.cfg`, cohérence entre `layout.json` et `actions.json` |
| Unitaires | `internal/testnet` | Sockets locales des tests : le serveur voit un client de 127.0.0.1 et sa propre adresse 127.0.0.1:<port>, « localhost » et « 127.0.0.1 » mènent au serveur du port, réponse lue avec un délai de 5 s (sous Windows, la fermeture d'une socket locale n'arrive pas toujours au client), port inconnu refusé, socket effacée à la fermeture |
| Unitaires | `internal/config` `TestStarCitizenDirs` | Les tests ne cherchent pas le jeu dans les dossiers d'installation standard (`installDrives` vidé par `TestMain`) : le vrai Star Citizen installé sur le PC ne fausse plus les tests du canal |
| Unitaires | `internal/config` `TestPrefersLiveOverPTU`, `TestFallsBackToPTUWithoutLive`, `TestMigratesOldChannelToLive`, `TestNewConfigIsLive` | Canal du jeu : LIVE pris dès qu'il est installé (ancienne phrase du PTU ignorée, `USER.cfg` écrit dans LIVE), autre canal seulement sans LIVE, ancien `config.json` sur PTU, EPTU ou TECH-PREVIEW remis une fois sur LIVE sans perdre les autres réglages, canal choisi ensuite gardé |
| Unitaires | `internal/config` `TestDefaultsUpgrade`, `TestAllPreviousDefaultsKnown`, `TestDeckIntermediateBuildKnown` | Fichiers par défaut : une ancienne version jamais modifiée est remplacée à l'ouverture, un fichier modifié à la main jamais ; chaque version de l'historique git est connue, ainsi que le `deck.json` écrit par une construction intermédiaire jamais commitée (sans icônes) |
| Intégration | `internal/app` `TestPointsToLiveAfterPTU` | Programme complet avec un ancien `config.json` réglé sur le PTU : canal LIVE enregistré et affiché, phrase lue dans le profil LIVE, `USER.cfg` écrit dans LIVE et pas dans PTU |
| Performance | `internal/config` `BenchmarkInstallLive` | Recherche de l'installation (appelée à chaque statut et relecture de la phrase) : avec LIVE installé, un seul dossier testé, aucun profil lu |
| Unitaires | `internal/web` `TestCheckButtons` | Check boutons : tout bouton à état reçoit un interrupteur, `aria-pressed` suit l'état, style de l'interrupteur (curseur à droite et lumineux quand il est allumé, bouton qui reste sombre) |
| Intégration | `internal/game` | Client gRPC contre le faux jeu : flux, reconnexion, mauvaise phrase secrète, phrase régénérée, blocage après trop de refus, jeu sans phrase, flux figé, contrat gardé entre deux révisions, limite de 200 ms, appui long en cours |
| Unitaires | `internal/hub` `writer_test.go` | Envois à un appareil, sans réseau : liaison, automatismes, état complet puis changements seuls, valeur disparue (`null`), changement de page sans nouvelle trame, état publié jamais modifié, son et niveaux seulement sur la page Son, accueil en premier, arrêt à la première erreur |
| Intégration | `internal/hub` | Plusieurs appareils sur des pages différentes, appareil figé qui ne bloque pas les autres, révocation |
| Unitaires | `internal/app` `start_test.go` | Arrêt dans l'ordre inverse du démarrage, journal des actions (une ligne par action, suite au démarrage suivant, fichier impossible à ouvrir), port occupé signalé avec son adresse, actions de l'onglet Debug complétées par la dernière liste du jeu, automatismes du hub et de l'onglet Debug identiques |
| Bout en bout | `internal/app` | Programme complet avec faux jeu : appairage, page, bouton, deux appareils indépendants |
| Performance | `internal/ships` `TestMatchIsFast`, `BenchmarkMatchRSIShip`, `BenchmarkParseShipMatrix` | Correspondance d'un vaisseau en moins de 2 ms (environ 30 µs mesurées), lecture de la liste RSI complète en environ 2 ms |
| Performance | `internal/app` `TestLatency`, benchmarks `internal/state`, `tests/e2e/run.mjs` | Latence jeu vers page, coût de l'aplatissement et des différences |
| Unitaires | `internal/web` `static_test.go` | Fichiers de la page : chaque fichier intégré servi tel quel (en clair et compressé) avec un ETag et un type connu, 304 sans contenu à la deuxième ouverture (page, scripts, style, image, vidéo, `/api/deck`), un ETag par forme, `Vary`, morceaux (Range) toujours en clair, lecture d'`Accept-Encoding` (`q=0`), adresse inconnue en 404, contrôle réseau avant tout, serveur d'installation |
| Documentation | `docs` | Chaque page se rend en HTML, les liens entre pages existent, seuls les fichiers `.md` sont servis, le HTML brut n'est pas recopié, chaque bouton livré figure dans « Pages et boutons » |
| Intégration | `internal/ships` | Image du vaisseau contre un faux wiki : titre exact et redirection d'abord, pages hors sujet écartées, vignette plutôt qu'original, image du joueur prioritaire, une seule recherche pour 20 tablettes, échecs retenus, fichiers non image refusés, noms de classe filtrés |
| Intégration | `internal/ships` (RSI) | Modèle 3D contre un faux site de RSI : liste des vaisseaux, identifiant de la page, requête GetShip, adresses étrangères refusées, une seule recherche pour 10 tablettes, choix du bon vaisseau (constructeur, mots du nom), liste lue même avec des nombres en texte (`TestParseShipMatrixTolerant`), anciennes adresses gardées recherchées à nouveau, nouvel essai en 30 s si le site ne répond pas, page RSI lue dans le wiki pour un vaisseau absent de la liste. Le faux site de RSI répond en HTTP simple |
| Unitaires | `internal/ships` `match_test.go` | Correspondance classe du jeu → nom RSI sur la vraie liste RSI (`testdata/rsi-ship-matrix-noms.json`) : 159 classes du jeu (Clipper, Mk II, F7C-M, Hercules, Alpha Wolf, Idris, San'tok.yāi...), avec et sans nom affiché, et chacun des 256 vaisseaux de la liste retrouvé |
| Intégration | `internal/ships` `wiki_test.go`, `internal/web` `TestShipModel` | Données de jeu contre un faux wiki : valeurs du Clipper, résistances converties en %, recherche par classe puis par nom, gardées sur le PC, hors ligne, réponse vide traitée comme une panne passagère, échappement des requêtes ; adresse `/api/vaisseau/combat` |
| Unitaire | `internal/keepalive` | Délai tiré entre 2 et 3 minutes, gestes au hasard (lampe, accroupi, les deux dans un ordre au hasard), arrêt immédiat même pendant une pause, résultat remonté |
| Intégration | `internal/hub` `TestKeepAlive` | Allumé par une tablette, état envoyé à tous, refusé en lecture seule |
| Réseau réel | `internal/ships` `TestLiveRSI` | Neuf modèles (dont le Clipper) cherchés sur le vrai site de RSI ; seulement avec `DRCTOUCH_LIVE_RSI=1` |
| Réseau réel | `internal/ships` `TestLiveCombat` | Données de jeu du Clipper, du Gladius, du Hornet Mk II et de l'Aurora sur le vrai wiki ; seulement avec `DRCTOUCH_LIVE_WIKI=1` (le wiki peut répondre vide s'il reçoit trop de requêtes d'affilée) |
| Réseau réel | `internal/ships` `TestLiveWiki` | Huit vaisseaux cherchés sur le vrai Star Citizen Wiki ; seulement avec `DRCTOUCH_LIVE_WIKI=1` |
| Navigateur | `tests/e2e/run.mjs` | Vraie page dans Chrome : tablette et téléphone, barre des onglets (Deck, Vaisseau, Diagnostic, Debug, puis Son collé contre l'état du jeu), bouton ⟲ de rotation (en haut à droite, -90° à chaque appui, retour à 0° en quatre appuis), onglets à chaque angle en tablette paysage et téléphone couché (page qui remplit l'écran, barre sans défilement, onglets et icônes entiers, captures `onglets-paysage-*.png` et `onglets-telephone-paysage-*.png`), boutons, protections, onglet Son (ordre des applications, curseur, muet, sortie, vumètres, téléphone en lecture seule), captures |
| Unitaires | `internal/state` `TestSchemaPaths*` | Onglet Debug : chaque valeur envoyée par le faux jeu figure dans la liste du schéma ; liste triée, sans `events`, renommage `vehicle.state` appliqué, types, valeurs d'énumération, champs des listes, commentaires |
| Unitaires | `internal/actions` `TestWithDebugButtons`, `TestDebugButtonsThroughEngine` | Boutons `sdk:` : un par action, sans doublon, action native seule, protections reprises d'`actions.json`, actions dangereuses toujours protégées, refus en lecture seule, action absente du jeu indisponible |
| Intégration | `internal/app` `TestDebugTab` | Programme complet avec faux jeu : partie `debug` du `hello`, chaque action a son bouton, action de la dernière liste du jeu ajoutée, abonnement à tout l'état, appui `sdk:` qui agit, autodestruction protégée, compteur de l'administration inchangé |
| Unitaires | `internal/web` `TestDebugTabServed` | `debug.js` servi et chargé après `app.js`, pas de HTML brut, abonnement à tout |
| Unitaires | `tests/debug/debug.test.mjs` | Onglet Debug avec un faux document (`node --test tests/debug/`) : une ligne par valeur du schéma, valeurs hors schéma ajoutées, seules les lignes des chemins reçus relues, éclair relancé à chaque changement, filtre par texte, page et valeur, « seulement les valeurs reçues », boutons et automatismes |
| Performance | `internal/state` `BenchmarkSchemaPaths`, `internal/actions` `BenchmarkWithDebugButtons`, `internal/app` `BenchmarkDebugHello`, `TestDebugHelloSize`, `tests/e2e/run.mjs` | Coût de la liste des chemins (≈ 0,3 ms) et des boutons `sdk:`, partie `debug` du `hello` sous 120 Ko (≈ 45 Ko), onglet Debug dessiné en moins de 800 ms (≈ 150 ms) et mis à jour en moins de 25 ms (≈ 0,5 ms) |
| Unitaires | `internal/config` `deck_test.go` | Onglet Deck (`deck.json`, importé de StarDeck) : les 9 modèles et leur grille, noms de pages uniques, dossiers rattachés à une page, touches dans la grille sans chevauchement, types de touches connus de `deck.js`, cibles de pages existantes, actions dans la liste officielle de CIG, valeurs présentes dans le schéma officiel, interrupteurs avec action, aucune touche clavier, molettes connues, icône d'onglet dessinée pour chaque page (`TestDeckTabIcons`), règles de changement de page, actions dangereuses protégées |
| Unitaires | `internal/web` `TestDeckServed`, `TestDeckRequestChecked`, `TestDeckTabServed`, `TestDeckIconsServed`, `TestDeckGaugeFrameClass` | `/api/deck` servi (compressé si demandé), Host étranger refusé, les fichiers `deck-*.js` et `deck.js` chargés entre `app.js` et `debug.js`, pas de HTML brut, styles présents, fond noir du Deck partout et Deck sans cadre de panneau ; icônes de CIG servies en SVG depuis `sc-icons/` (nom avec « + », emblème de StarDeck), avec leur `LICENSE.md` dans l'exe, chaque icône nommée par `deck.json` (actions, dossiers) présente, teinte par masque dans `deck-svg.js` et `style.css` ; cadre d'une jauge nommé d'après son visuel (`dk-vis-ring`…) sans reprendre la classe d'un de ses dessins, pour que le titre d'un anneau (OXYGÈNE) ne prenne pas le trait de l'arc |
| Unitaires | `tests/deck/deck-core.test.mjs` | Calculs de l'onglet Deck sans navigateur (`node --test tests/deck/*.test.mjs`) : lecture et formats des valeurs, interrupteurs, voyants, moteur quantique (état et texte), couleurs de `style.css` accrochées à des états qui existent, état de la façade (hors ligne, figée, en direct, retour en ligne), lieu et page automatique avec ses délais, modèle choisi selon l'écran, molettes du + XL sans boutons et bandes tactiles agrandies sans changer la taille de la façade, libellés en français (chaque valeur, action et page traduite dans `scripts/stardeck-fr.json`, libellés courts), icônes (adresse sûre sous `/sc-icons/`, fichier présent pour chaque action, interrupteur et dossier, sceau CrimeStat, emblème, licence), constructeur et logo d'après le nom du vaisseau (règles de StarDeck `ship.rs`, Vanduul sans logo) |
| Unitaires | `internal/web` `TestScriptsShareNoName`, `TestNoOrphanScript`, `TestInnerHTMLOnlyForIcons` | Scripts de la page : du HTML brut seulement pour les icônes fixes (`icons.js`, `son.js`), aucun nom déclaré en tête de deux fichiers (ils se partagent la même portée), chaque fichier `.js` chargé une fois et une seule |
| Unitaires | `tests/etat/values-core.test.mjs` | État du jeu tenu par la page (`node --test tests/etat/`) : préfixes comme l'abonnement du PC, groupes présents, vides ou disparus, changements accumulés jusqu'au dessin, cartes touchées ou non ; mille messages au hasard donnent les mêmes groupes qu'un calcul complet |
| Unitaires | `tests/cartes/widgets-core.test.mjs` | Calculs des cartes de `layout.json` (`node --test tests/cartes/`) : unités, décimales, milliers, échelle, sentinelle, valeur absente ou facultative, seuils, jauges, voyants, boutons à état, voyage quantique, contrat, position ; dans le `layout.json` livré, aucun chemin lu sans être annoncé |
| Unitaires | `tests/cartes/widgets.test.mjs` | Cartes de `layout.json` dessinées avec un faux document (`tests/aide/faux-dom.mjs`, `node --test tests/cartes/`) : toutes se dessinent, vaisseau en vol ou rien de reçu, ne lisent que les chemins annoncés et n'écrivent rien quand rien ne change ; type ou bouton inconnu ignoré, lignes réutilisées, système non installé grisé ; boucle de dessin : une fois par image, seulement les cartes touchées, tout après une erreur, un automatisme ou un changement de liaison |
| Unitaires | `tests/appuis/press-core.test.mjs`, `tests/appuis/gestes.test.mjs`, `internal/web` `TestHeldButtonReleasedOnPageChange` | Bouton tenu pendant que la page change (`node --test tests/appuis/`), avec un faux PC qui compte le temps de l'appui long : page automatique (elle attend le doigt), page choisie à la main, nouveau `hello`, page masquée, liaison perdue puis revenue (relâchement perdu, même bouton touché avant la fin de la reconnexion : la durée repart de zéro), geste repris par le système ; touches du Deck et boutons des autres pages. Un appui long interrompu (éjection) est annulé, un bouton maintenu n'est pas bloqué, le relâchement part une seule fois ; à l'inverse, un appui long va à son terme quand la page ne change pas (dessins, second doigt, rotation) |
| Unitaires | `tests/appuis/buttons.test.mjs` | Boutons d'action avec un faux document (`node --test tests/appuis/`) : ce qui part au PC selon le geste (appui simple, maintenu, protégé, deuxième doigt, geste repris par le système, page changée, appui long des automatismes) et retour affiché selon la réponse |
| Unitaires | `internal/web` `TestBootIsLastScript` | `boot.js`, qui lance la connexion, est le dernier script de la page, et chaque script nommé par `index.html` existe : le PC ne peut plus répondre avant l'arrivée du Deck |
| Unitaires | `internal/web` `TestLinkChangeRedraws` | Page redessinée quand la liaison change et par l'horloge de la page : le Deck passe à HORS LIGNE ou FIGÉ, et en revient, sans attendre une valeur du jeu |
| Unitaires | `internal/config` `TestMigrateOldDir…`, `internal/web` `TestOldNameStorageMigrationServed` | Ancien nom (GroTouch) : dossier `%APPDATA%\GroTouch` renommé en `DRCTouch` (réglages, `tls`, journal), jamais quand le nouveau existe déjà ; `ancien-nom.js` servi et chargé avant tous les autres scripts |
| Unitaires | `tests/deck/deck-keys.test.mjs` | Touches et molettes du Deck avec un faux document (`node --test tests/deck/`) : toutes les touches de `deck.json` et tous les onglets des molettes sont dessinés ; aucun ne lit un chemin qu'il n'annonce pas (il ne se mettrait jamais à jour), et redessiner les mêmes valeurs n'écrit rien dans la page |
| Unitaires | `tests/nom/ancien-nom.test.mjs` | Clés `grotouch.*` du navigateur reprises sous `drctouch.*` (`node --test tests/nom/`), sans écraser une clé déjà sous le nouveau nom |
| Unitaires | `tests/veille/wake-core.test.mjs` | Écran toujours allumé sans navigateur (`node --test tests/veille/wake-core.test.mjs`) : verrou accordé sans vidéo, redemandé quand le système le libère et au retour sur la page, rien de demandé page cachée, refusé avant le premier toucher puis redemandé au toucher, vidéo de repli sans verrou (lancée au toucher, une seule fois, un seul élément), vidéo en plus du verrou dans l'app de l'écran d'accueil sur iPad, vidéo arrêtée quand le verrou revient, une seule demande pour des touchers simultanés |
| Unitaires | `internal/web` `TestKeepAwakeServed` | `wake-core.js` chargé avant `app.js` et sans DOM, `screen.js` redemande le verrou au retour et aux touchers, vidéo cachée par une classe, `veille.mp4` servie en `video/mp4` par morceaux (Range) et légère |
| Unitaires | `internal/audio` `audio_test.go` | Onglet Son, sans Windows : commandes de la page vérifiées (volume ramené entre 0 et 1 au centième, cible et application obligatoires, commande inconnue refusée), identifiant et nom de chaque application (nom connu, nom donné par l'application, description de l'exe, nom de l'exe, sons système), sessions regroupées par exe (volume le plus fort, muet seulement si tout est coupé, le nom le plus parlant), ordre : `audio_priority` d'abord (casse et `.exe` ignorés), puis par nom, sons système en dernier ; niveaux par application |
| Unitaires | `internal/audio` `mixer_test.go` | Mélangeur avec le faux son : état publié, version inchangée sans changement, volume et muet de la sortie, du micro et d'une application (tous ses flux), sortie par défaut changée, seule la dernière commande de chaque sorte appliquée, application fermée sans plantage, niveaux lus seulement tant qu'une page Son est ouverte, son indisponible, erreur de Windows puis retour, icônes gardées |
| Unitaires | `internal/audio` `backend_windows_test.go` (Windows) | Vrai son de Windows, en lecture seule (aucun volume changé) : sorties, sortie par défaut, sessions, deuxième lecture, niveaux ; icône PNG 64 × 64 et description de `explorer.exe`, exe absent refusé. Sans sortie audio (CI GitHub), le test de lecture s'arrête après l'ouverture |
| Intégration | `internal/hub` `TestAudioPage` | État du son et niveaux envoyés seulement aux appareils sur la page Son, renvoyés en y revenant, commandes appliquées dans l'ordre, commande illisible (`ERROR`), lecture seule refusée (`NOT_ALLOWED`), niveaux plus suivis après déconnexion |
| Unitaires | `tests/rotation/rotation-core.test.mjs tests/onglets/tabs-core.test.mjs` | Rotation de l'application sans navigateur (`node --test tests/rotation/`) : -90° à chaque appui (0°, 270°, 180°, 90°) et retour à 0°, angle relu du localStorage (texte, inconnu ou absent : 0°), largeur et hauteur échangées à 90° et 270° seulement, classe CSS posée sur `<html>`, info-bulle avec l'angle |
| Unitaires | `internal/web` `TestLinkChipTogglesAuto` | Pastille d'état du jeu en bouton qui coupe ou rallume le changement automatique (pages du Deck selon la place du joueur, ou suivi du mode opérateur sans Deck), mention « auto coupé » et bord en pointillé, bouton Auto du Deck supprimé, réglage gardé (`drctouch.deck.auto`) |
| Unitaires | `tests/onglets/tabs-core.test.mjs` | Taille des onglets sans navigateur (`node --test tests/onglets/`) : largeur partagée pour tenir sur la ligne, plafond sur grand écran, icône et nom qui rétrécissent avec l'onglet, icône seule quand le nom ne tient plus, minimum et défilement s'il y en a trop, valeurs absentes ; tablette et téléphone, en paysage et en portrait, à chaque angle de ⟲ (0°, 90°, 180°, 270°) : tous les onglets tiennent sur une ligne dans la largeur de la page tournée |
| Unitaires | `internal/web` `TestTabsFitBar` | `tabs-core.js` chargé avant `app.js` et sans DOM, `fitTabs` à la construction de la barre, au redimensionnement, au changement d'orientation et à la rotation (après la mesure de la page tournée), tailles (`--tab-w`, `--tab-ico`, `--tab-font`) et mode compact repris par la CSS, barre sur deux lignes d'après la page tournée (`bar-wrap`) |
| Unitaires | `internal/web` `TestRotationButton`, `TestSonTabLast` | Bouton ⟲ (-90°) à la place du numéro de version, `rotation-core.js` chargé avant `app.js` et sans DOM, angle gardé dans `drctouch.rotation`, classes `rot-90`/`rot-180`/`rot-270` qui tournent `<body>` à la taille de l'écran (`--rot-w`, `--rot-h`), Deck redimensionné après une rotation, version en haut de l'onglet Debug ; onglet Son en dernier, poussé tout à droite (`tab-son`) |
| Unitaires | `internal/web` `TestSonTabServed`, `TestAudioIcon` | `son-core.js` (sans DOM) et `son.js` chargés entre `app.js` et `debug.js`, noms d'applications jamais en HTML brut, abonnement sans télémétrie, styles des curseurs ; `/api/son/icone/<id>` en PNG, 404 sans icône, Host étranger refusé |
| Unitaires | `tests/vaisseau/holo.test.mjs`, `internal/web` `TestShipChangeStopsHolo` | Vue 3D du vaisseau sans navigateur (`node --test tests/vaisseau/`), avec un faux WebGL : au changement de vaisseau, l'animation précédente s'arrête, ses écouteurs sont retirés, son programme et ses tampons rendus, sans perdre le contexte du canvas ; même chose en quittant la page ou si le programme est refusé ; un seul vaisseau dessiné par image après dix changements |
| Unitaires | `internal/config` `TestAudioPriority` | `audio_priority` écrit dans un nouveau `config.json`, liste par défaut pour un ancien fichier, liste personnalisée ou vide gardée |
| Unitaires | `tests/son/son-core.test.mjs` | Calculs de l'onglet Son sans navigateur (`node --test tests/son/`) : volume d'après la position du doigt, pourcentage, couleur des vumètres, envoi limité pendant un glissé (dernière valeur toujours envoyée), curseur qui garde la valeur du doigt un instant |
| Unitaires | `tests/son/son.test.mjs` | Onglet Son avec un faux document (`node --test tests/son/`) : lignes, volumes, vumètres, muet et choix de la sortie, lecture seule, application qui arrive ou part ; les mêmes réglages reçus une seconde fois n'écrivent rien |
| Intégration | `internal/app` `TestDeckTab` | Programme complet avec faux jeu : profils servis, chaque action d'une touche a son bouton `sdk:`, `hello` inchangé, abonnement aux seules valeurs du Deck, appui sur Train qui sort le train |
| Performance | `internal/config` `BenchmarkDeckLoad`, `internal/web` `BenchmarkDeckServe`, `internal/app` `TestDeckAPILatency`, `tests/deck`, `tests/e2e/deck.mjs` | `/api/deck` sous 100 ms (≈ 0,1 ms), page XL calculée en moins de 2 ms, 10 000 formats en moins de 50 ms, onglet Deck dessiné en moins de 800 ms (≈ 60 ms la première fois, ≈ 12 ms ensuite) et mis à jour en moins de 25 ms (≈ 0,2 ms) |
| Unitaires | `internal/logbuf` | Tampon du journal : lignes coupées en plusieurs écritures, retours chariot retirés, n dernières lignes gardées, lecture à partir d'un numéro avec reprise complète si des lignes ont été écrasées, abonnés prévenus à chaque ligne complète et plus après désabonnement, sortie de `slog` depuis 8 goroutines |
| Unitaires | `internal/tray` `TestMenuOrder`, `TestDefaultCmd`, `TestCheckboxes`, `TestDevicesLineAndDemo`, `TestStatusLine` | Menu de l'icône sans Windows : ordre et libellés (deux lignes d'état, Admin, Logs, sous-menus Tablettes (3 entrées), Ouvrir (4), Système (6), Quitter), chaque commande une seule fois, lignes d'état grisées, Admin en gras (double-clic), cases « Démarrer avec Windows », « Prévenir quand le jeu se déconnecte » et « Journal détaillé » cochées selon l'état, « Démarrer avec Windows » grisée si indisponible, plus d'entrée anti-AFK, les autres entrées sans case, « Aucune / 1 tablette connectée / N tablettes connectées », entrée du mode démo qui devient « mode normal » en démo, ligne d'état « Jeu connecté », « Jeu non détecté » ou « démarrage… », texte pour le contrôle d'édition, infobulle coupée sans casser un caractère |
| Unitaires | `internal/tray` `TestTrayAndLogsWindow` (Windows) | Vraie icône : créée une seule fois, infobulle changée, fenêtre Logs ouverte avec le journal puis ligne ajoutée en direct, menu Windows construit (sous-menus, case cochée), changement de thème en direct sans perdre le journal, adresse copiée puis relue dans le presse-papiers (texte d'avant remis ensuite), tout retiré à la fermeture ; capture `logs-fenetre.png` avec `DOC_CAPTURES`. Sauté si Windows refuse l'icône (session sans Explorateur) |
| Unitaires | `internal/tray` `TestAppsUseDark`, `TestIsColorSetChange` (Windows) | Mode sombre : préférence lue dans une clé de test (`HKCU\Software\DRCTouch-test-theme`) : `AppsUseLightTheme` à 0 → sombre, à 1 ou absente → clair ; seul le message « ImmersiveColorSet » fait basculer |
| Unitaires | `internal/update` | Mise à jour : comparaison des versions (`v0.6.1` plus récente que `0.6.0-0e096b2`, `v0.10.0` que `0.9.9`, version `dev` toujours plus ancienne, numéro illisible ignoré) ; dernière release lue contre un faux GitHub (avec User-Agent), release absente, numéro illisible et refus de GitHub en erreur |
| Unitaires | `internal/app` `TestTrayHelpers`, `internal/web` `TestAdminPairFromFragment` | Adresse de la tablette en HTTPS sur le port 8443 ; `admin.js` lance l'appairage pour `pair=control` ou `pair=read` dans le fragment, lu avant d'être effacé |
| Unitaires | `cmd/drctouch` `TestCrashGoesToLog`, `internal/tray` `TestRecoverLogsPanic`, `TestRecoverProc` (Windows) | Plantage : un sous-processus qui panique laisse « panic: … », la goroutine et la pile dans le journal ; panique d'une commande du menu écrite dans le journal (« plantage rattrapé », où, pile) sans arrêter le programme ; panique dans une procédure de fenêtre rattrapée |
| Unitaires | `internal/autostart` | Ligne de commande entre guillemets ; sous Windows, activer, relire, couper deux fois, dans une clé de test (`HKCU\Software\DRCTouch-test-autostart`) et pas dans la vraie clé Run |
| Unitaires | `cmd/drctouch` `main_test.go` | Options (`-no-tray`, `-h`, option inconnue), console rattachée seulement pour `-version`, `-check-deck` et `-h`, administration ouverte au démarrage seulement au premier lancement avec l'icône (toujours sans elle, jamais avec `-no-browser`), journal écrit dans le tampon et le fichier même sans console, adresses des commandes du menu (Admin, Appairer un appareil, Deck sur ce PC, Connecter une tablette, Aide), options du mode démo (`-fake` ajouté ou retiré, le reste gardé), notification du jeu seulement quand il passe de connecté à non connecté, réglages de l'icône (`icone.json`) coupés par défaut, gardés, fichier illisible ignoré |
| Navigateur | `tests/e2e/deck.mjs` | Deck dans Chrome : ouvert par défaut, ses pages en onglets (celles du XL : PILOTE … RÉCUP, SCAN) puis Vaisseau, Diagnostic, Debug et Son, onglet allumé qui suit la page et le dossier, retour au Deck depuis Vaisseau, modèles XL, Stream Deck + et téléphone, page automatique (PILOTE puis MINAGE), page choisie à la main qui reste, changement automatique coupé et remis par la pastille « Jeu connecté » (plus de bouton Auto), dossier et retour, Train, mode NAV, siège éjectable protégé, hors ligne, voile de mort puis réapparition, molettes et leurs onglets, pas de débordement, téléphone en lecture seule, captures `deck-*.png` |

## Faux serveurs et antivirus

Les tests Go qui parlent à un serveur (programme complet dans `internal/app`, certificat dans `internal/certs`, tablettes dans `internal/hub`, faux wiki et faux site de RSI dans `internal/ships`) ne passent pas par TCP : `internal/testnet` les relie par une socket locale (AF_UNIX, Windows 10 et Linux), présentée au serveur comme une connexion de 127.0.0.1. L'analyse web d'un antivirus (AVG : Bouclier Web, analyse HTTPS) s'interposait sur les connexions TCP locales : elle remplaçait le certificat du serveur par le sien (« certificate signed by unknown authority ») et gardait ouvertes des connexions que le serveur avait coupées. Elle ne voit pas les sockets locales : les tests passent sans toucher à l'antivirus. Le faux jeu (gRPC) et les tests navigateur restent en TCP.

## Test dans le navigateur

Il faut Node et Playwright avec Chrome.

```sh
go build -o /tmp/drctouch ./cmd/drctouch
node tests/e2e/run.mjs /tmp/drctouch /tmp/captures
node tests/e2e/deck.mjs /tmp/drctouch /tmp/captures
```

Avec `E2E_RSI=1`, le script charge aussi le vrai modèle 3D depuis le site de RSI et vérifie qu'il s'affiche à la place de l'image fixe (WebGL logiciel). Avec en plus `E2E_VAISSEAU=DRAK_Clipper` (ou une autre classe), le faux jeu pilote ce vaisseau (`DRCTOUCH_FAUX_VAISSEAU`) : le script vérifie son modèle 3D, sa fiche RSI et ses données de jeu. Sans, DRCTouch est lancé hors ligne (`DRCTOUCH_HORS_LIGNE=1`).

Le script lance DRCTouch avec `-fake`, appaire une tablette (boutons) et un téléphone (lecture seule), vérifie la barre des onglets (pages du Deck, puis seulement Vaisseau, Diagnostic, Debug et Son, ce dernier collé contre l'état du jeu), le bouton de rotation, l'entrée et la sortie du plein écran (et le conseil affiché quand le navigateur ne le permet pas), la fiche du vaisseau (liste RSI déposée à l'avance) et ses données de jeu (coque, boucliers, résistances, voyage), l'absence de voyants et de boutons en double, l'appui long annulé sur l'éjection, la page Diagnostic (et son temps d'affichage), l'onglet Son avec le son imaginaire du faux jeu (Star Citizen, Discord et Chrome en premier, Discord réglé à 30 % d'un toucher sans retour en arrière, Chrome coupé, sortie changée puis remise, vumètres qui bougent, téléphone en lecture seule sans aucun bouton actif), l'onglet Debug (toutes les valeurs, tous les boutons et toutes les actions du jeu, le filtre, une action du jeu qui agit, l'autodestruction protégée, le téléphone en lecture seule, ses temps d'affichage et de mise à jour), fait tourner le téléphone (portrait puis paysage puis portrait) en vérifiant que la mise en page suit, vérifie que le Deck continue d'être mis à jour, et enregistre des captures. L'onglet Deck lui-même est vérifié par `tests/e2e/deck.mjs`.

## À vérifier à la main sur Windows

Ce que les tests automatiques ne peuvent pas couvrir :

1. Lancer `DRCTouch.exe` : aucune fenêtre (ni console ni PowerShell), l'icône du blason apparaît dans la zone de notification avec la notification « DRCTouch est lancé ». Clic droit : ligne d'état, **Admin** ouvre l'administration, **Logs** la fenêtre du journal qui défile en direct, sous-menus **Tablettes**, **Ouvrir** et **Système** ; **Appairer un appareil…** affiche les QR codes, **Copier l'adresse** puis coller dans le Bloc-notes, cocher **Prévenir quand le jeu se déconnecte** puis quitter le jeu (notification), **Journal détaillé** (lignes `DEBUG` dans Logs), **Redémarrer en mode démo** puis **en mode normal**, **Rechercher une mise à jour** (notification) ; passer Windows en mode sombre puis clair : le menu et la fenêtre Logs suivent ; cocher **Démarrer avec Windows** puis vérifier dans le Gestionnaire des tâches (Applications de démarrage), décocher ; **Redémarrer DRCTouch** : l'icône disparaît puis revient ; **Quitter**. Double-cliquer à nouveau sur l'exe pendant qu'il tourne : l'administration s'ouvre, pas de deuxième icône.
2. Installer le certificat sur la tablette, appairer.
3. Jeu lancé : l'état passe à « Jeu connecté », les valeurs bougent.
4. Bouton **Train** : le train sort (action native).
5. Onglet Debug, bouton **Leurres** : la touche H part, Star Citizen au premier plan.
6. Mettre une autre fenêtre au premier plan : **Leurres** répond « Star Citizen n'est pas au premier plan ».
7. Bouton **Éjection** : relâcher avant la fin annule.
8. Onglet **Son** : les applications qui jouent du son sont listées avec leur icône, Star Citizen et Discord en premier. Bouger le curseur de Discord : le volume de Discord change dans le mélangeur de Windows. Changer un volume dans le mélangeur de Windows : la tablette suit en moins d'une seconde. Muet du micro, puis choix d'une autre sortie (casque, haut-parleurs) : Windows suit.

## En local sur le PC Windows

Le PC de jeu est bien plus rapide que les machines de GitHub : on peut y construire et tester DRCTouch directement. En local, on ne lance le build ou les tests que quand Nicolas le demande (sur GitHub, voir plus bas : un push sur develop lance tous les tests).

**Installé une fois pour toutes** (décembre 2026) :

| Outil | Version | Où | Comment |
| --- | --- | --- | --- |
| Git | 2.56 | `C:\Program Files\Git` | `winget install --id Git.Git --source winget` |
| Go | 1.27.5 | `C:\Users\groni\outils\go` | archive officielle de go.dev (empreinte SHA-256 vérifiée), sans droits admin |
| Node | 26 LTS | `C:\Users\groni\outils\node` | archive officielle de nodejs.org (empreinte vérifiée), sans droits admin, pour le test navigateur |

`outils\go\bin`, `outils\node` et `C:\Users\groni\go\bin` sont dans le `Path` de l'utilisateur. Le dépôt est cloné dans `C:\Users\groni\Documents\grotouch-dev`, sur `develop` ; Git utilise le compte GitHub de `gh` (`gh auth setup-git`). Ce dossier est séparé de `Documents\GroTouch`, qui contient l'exe en service et n'est jamais touché par le build. Pour mettre à jour Go ou Node, remplacer le dossier dans `outils` par la nouvelle archive.

**Construire l'exe** (écrit `dist\DRCTouch.exe`, version lue dans `VERSION` suivie du commit) :

```powershell
cd C:\Users\groni\Documents\grotouch-dev
powershell -ExecutionPolicy Bypass -File scripts\build.ps1
```

**Tous les tests Go** (mêmes vérifications que la CI) :

```powershell
gofmt -l .
go vet ./...
go test -count=1 -timeout 5m ./...
go test -run '^$' -bench . -benchtime 200x ./internal/state/ ./internal/hub/
```

`-race` demande cgo et un compilateur C (gcc), absents sur ce PC : sous Windows on lance les tests sans, et la CI Linux reste celle qui passe `-race`. `gofmt -l .` ne doit rien afficher.

**Test navigateur** (la première fois, `npx playwright install chromium` télécharge Chrome pour Playwright) :

```powershell
npm install --no-save --prefix tests/e2e playwright
npx --prefix tests/e2e playwright install chromium
go build -o dist\drctouch-test.exe ./cmd/drctouch
node tests/e2e/run.mjs dist\drctouch-test.exe captures
```

Pour régénérer les captures de la documentation, définir `$env:DOC_CAPTURES = 'docs/captures'` avant la dernière commande.

**Tout en une commande** : `scripts\verifier-et-lancer.ps1` construit l'exe, lance tous les tests ci-dessus (gofmt, go vet, go test, capture de la fenêtre Logs (`TestTrayAndLogsWindow` avec `DOC_CAPTURES`), `node --test 'tests/*/*.test.mjs'`, puis `run.mjs` et `deck.mjs` avec les captures de la documentation régénérées dans `docs\captures`) et, si tout passe, lance l'application. On l'ouvre dans sa propre fenêtre PowerShell, qui reste ouverte à la fin :

```powershell
cd C:\Users\groni\Documents\grotouch-dev
Start-Process powershell -ArgumentList '-NoExit','-ExecutionPolicy','Bypass','-File','scripts\verifier-et-lancer.ps1'
```

- Au premier échec, le script s'arrête en rouge avec l'étape fautive, sans toucher au DRCTouch en service.
- Avec `-SansLancer`, il s'arrête après les tests (et les captures) : ni contrôle de `deck.json`, ni lancement, le DRCTouch en service reste tel quel.
- Juste avant le lancement, il **contrôle `%APPDATA%\DRCTouch\deck.json`** avec `dist\DRCTouch.exe -check-deck` (lecture seule, classement dans `config.CheckDefault`, le même que la mise à jour au démarrage) en comparant son empreinte SHA-256 à la version intégrée et à `previousDefaults["deck.json"]` : absent (sera créé), à jour, ancienne version connue (remplacée au démarrage), ou, en jaune avec le chemin et l'empreinte, inconnu ou modifié à la main (il ne sera **pas** mis à jour, des icônes peuvent manquer : le supprimer, ou ajouter l'empreinte à `previousDefaults` si c'est une version par défaut). Il signale aussi un fichier sans aucun `"glyph"`. Ce contrôle avertit seulement : il ne bloque pas le lancement et ne modifie jamais le fichier.
- Si tout passe, il **arrête le DRCTouch en service** (ou l'ancien `GroTouch.exe` ; un seul peut tenir les ports 8443 et 8080), puis lance `dist\DRCTouch.exe` sans fenêtre (il se met dans la zone de notification), avec les mêmes réglages et appareils (`%APPDATA%\DRCTouch`).
- L'exe de `Documents\GroTouch` n'est pas remplacé : relancé à la main ou au prochain démarrage du PC, c'est lui qui revient. Le déploiement reste une étape à part.
- La première fois, il installe Playwright dans `tests\e2e` (téléchargement). À chaque lancement, il vérifie que Chromium est installé dans `%LOCALAPPDATA%\ms-playwright` et le télécharge s’il manque (après une mise à jour de Playwright, ou si le script a d’abord tourné depuis l’app Claude, qui a sa propre copie de `%LOCALAPPDATA%` : la fenêtre s’ouvre donc par l’Explorateur). `-SansNavigateur` saute les tests navigateur.
- Les captures régénérées sont à committer si elles ont changé.

## Sur GitHub

- **Push sur une branche `feature/...`** : seulement la construction de `DRCTouch.exe` sous Windows (pas de tests). L'exe est dans les artefacts du run.
- **Pull request vers develop** : rien ne se lance ; on vérifie seulement qu'elle se merge sans conflit.
- **Push sur develop** : tous les tests (Go, tests Node (Deck, écran allumé, ancien nom, Son), navigateur, Windows) puis la construction de `DRCTouch.exe` ; l'exe et les captures sont dans les artefacts du run.
- **main** : rien ne se lance tout seul.
- **À la demande** (onglet Actions, « CI », « Run workflow », ou `gh workflow run ci.yml -r develop -f quoi=tests`) : `build` pour l'exe seul, `tests` pour tous les tests (Go, navigateur, Windows) puis l'exe.

## Captures de la documentation

Les images de la documentation (`docs/captures/`) sont prises par le test navigateur. À chaque série de tests, on les régénère :

```
DOC_CAPTURES=docs/captures node tests/e2e/run.mjs /tmp/drctouch /tmp/captures
DOC_CAPTURES=docs/captures node tests/e2e/deck.mjs /tmp/drctouch /tmp/captures
```

puis on les committe avec le reste. Elles sont intégrées à l'exe et servies sur `/docs/captures/`.
