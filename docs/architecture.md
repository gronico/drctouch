# Architecture

```
Star Citizen (gRPC 127.0.0.1:2942)
        │  TelemetryStream ~20 Hz, TriggerGameAction, ListTriggerableActions
        ▼
internal/game      client gRPC, reconnexion automatique (2 s à 10 s)
        │  message protobuf dynamique
        ▼
internal/state     aplatissement en chemins pointés, Store sans verrou, événements dérivés
        │
        ▼
internal/hub       une goroutine par appareil, abonnement par page, état puis deltas toutes les 100 ms
        │  WebSocket (wss://…:8443/ws)
        ▼
Page web (tablette, téléphone, PC)  ──press──►  internal/actions  ──► jeu (natif) ou touches (SendInput)
```

## Les paquets

| Paquet | Rôle |
| --- | --- |
| `cmd/drctouch` | Programme principal, options, journal (fichier, tampon de la fenêtre Logs, sortie d'erreur s'il y en a une), icône de notification et ses commandes, redémarrage, boîte de message en cas d'erreur, ouverture du navigateur ; compilé en sous-système Windows (`-H windowsgui`), il se rattache à la console du terminal seulement pour `-version`, `-check-deck` et `-h` ; `rsrc_windows_amd64.syso` : icône de l'exe (ressource Windows liée par `go build` pour windows/amd64) |
| `internal/tray` | Icône de la zone de notification, menu (lignes d'état, Admin, Logs, sous-menus Tablettes, Ouvrir, Système, Quitter : `Menu`, structure pure testée), fenêtre du journal en direct, presse-papiers et mode sombre (`theme_windows.go`), en appels Win32 directs (`golang.org/x/sys/windows`, sans cgo) ; rien hors de Windows |
| `internal/update` | « Rechercher une mise à jour » : dernière release GitHub de `gronico/drctouch` et comparaison des numéros de version, seulement au clic |
| `internal/logbuf` | Tampon circulaire des 2 000 dernières lignes du journal, avec abonnement, pour la fenêtre Logs |
| `internal/autostart` | « Démarrer avec Windows » : valeur `DRCTouch` de `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` |
| `internal/app` | Assemble tout : configuration, certificats, jeu, hub, serveurs HTTP |
| `internal/schema` | Schéma `.proto` du jeu, embarqué, compilé au démarrage (pas de génération de code) |
| `internal/game` | Client gRPC : flux de télémétrie, déclenchement d'actions, liste des actions |
| `internal/fakegame` | Faux serveur de jeu, pour les tests et l'option `-fake` |
| `internal/state` | Aplatissement, différences, filtrage par préfixe, événements (TAKEOFF, LANDING...), liste de tous les chemins du schéma (onglet Debug) |
| `internal/hub` | Serveur WebSocket multi-appareils |
| `internal/audio` | Onglet Son : mélangeur de volume du PC (sortie, micro, applications, sortie par défaut, vumètres) ; API audio de Windows (Core Audio, COM) sans cgo dans `backend_windows.go` et `icon_windows.go`, faux son pour les tests et `-fake` |
| `internal/actions` | Liste blanche des boutons, routage natif ou touches, protections, simulation clavier Windows |
| `internal/security` | Appairage, jetons d'appareils, contrôle des requêtes |
| `internal/certs` | Autorité de certification locale et certificat du serveur |
| `internal/secret` | Chiffrement DPAPI de la phrase secrète sous Windows |
| `internal/config` | `config.json`, `actions.json`, `layout.json`, lecture du profil Star Citizen, `USER.cfg` |
| `internal/web` | Page web, page d'installation, administration (fichiers embarqués dans l'exe) ; `static/deck-core.js` et `static/deck.js` pour l'onglet Deck, `static/sc-icons/` pour ses icônes (copie du dossier `tools` de StarDeck, avec la licence des visuels de CIG) ; `static/wake-core.js` et `static/veille.mp4` pour l'écran toujours allumé ; `static/ancien-nom.js` reprend les clés `grotouch.*` du navigateur (ancien nom) ; `static/son-core.js` et `static/son.js` pour l'onglet Son ; `static/rotation-core.js` pour le bouton ⟲ de rotation ; `static/tabs-core.js` pour la taille des onglets ; icônes du site au blason Dark Red Crew (`favicon.ico`, `icon-32.png`, `apple-touch-icon.png`, `icon-192.png` et `icon-512.png` du manifeste, produites par `scripts/icone`), `icon-32.png` et `favicon.ico` servies aussi par la page d'installation pour l'installation, l'administration et la documentation |
| `scripts/import-stardeck.py` | Import des profils de StarDeck (plugin Stream Deck de CIG) dans `internal/config/defaults/deck.json`, et de ses icônes dans `internal/web/static/sc-icons/` |
| `scripts/icone` | Icône de l'exe, sans outil extérieur : recadre le blason de `assets/icone/logo-dark-red-crew.png` (entier pour 256, 128, 64 et 48 px ; tête de mort et pieuvre pour 32, 24 et 16 px), redimensionne en Lanczos, écrit `assets/icone/drctouch.ico` (images PNG), deux aperçus, les icônes du site dans `internal/web/static` et l'objet COFF `cmd/drctouch/rsrc_windows_amd64.syso` (arbre RT_ICON / RT_GROUP_ICON). À relancer (`go run ./scripts/icone`) seulement si le logo change |
| `scripts/stardeck-fr.json` | Libellés français des pages, actions et valeurs de StarDeck, appliqués par l'import |

## Choix importants

**Schéma dynamique.** Le `.proto` est compilé au démarrage avec `protocompile` et les messages sont des `dynamicpb`. Après un patch du jeu, il suffit de déposer un `.proto` plus récent dans `%APPDATA%\DRCTouch\proto` : pas besoin de recompiler DRCTouch.

**Champs absents.** Le jeu n'envoie pas les valeurs fausses ou nulles. Un champ absent vaut donc `false` ou `0`, sauf les champs `optional` du schéma, pour lesquels absent veut dire « inconnu » (la page affiche alors un tiret).

**Rien ne bloque.** Le Store publie un instantané immuable (pointeur atomique). Chaque appareil a sa propre goroutine d'écriture qui compare ce qu'elle a déjà envoyé à l'instantané courant. Un appareil figé ne ralentit ni le jeu ni les autres appareils ; au bout de 5 s d'écriture bloquée il est déconnecté. Les événements passent par des files bornées : si une file est pleine, l'événement est abandonné pour cet appareil seulement.

**Une page, ses données.** Chaque page annonce les préfixes de chemins dont elle a besoin (`subscribe`). Le serveur n'envoie que ceux-là : une tablette sur la page Diagnostic ne reçoit pas les données du vaisseau.

**Fichiers de la page.** Les fichiers intégrés à l'exe n'ont pas de date : sans autre indication, le navigateur les retéléchargeait en entier à chaque ouverture. `internal/web/static.go` prépare une fois, au démarrage, l'ETag de chaque fichier (empreinte de son contenu) et sa version gzip pour les textes. La page garde `Cache-Control: no-cache` : le navigateur redemande à chaque ouverture, mais reçoit un `304` vide tant que l'exe n'a pas changé, et jamais un fichier périmé après une mise à jour. `/api/deck` est servi de la même façon. Une demande par morceaux (Range, vidéo `veille.mp4` sous Safari) reçoit toujours le fichier en clair. Les types MIME sont fixés dans le code : ceux de Go passent par le registre de Windows.

**Onglet Debug.** Au démarrage, le serveur liste tous les chemins de télémétrie du schéma (`state.SchemaPaths`, avec les commentaires du `.proto`) et ajoute un bouton `sdk:<action>` par action native connue (`actions.WithDebugButtons`). Le tout part dans le `hello` ; l'onglet, dessiné par `static/debug.js` après les pages de `layout.json`, s'abonne à tout l'état (préfixe vide).

**Rotation de l'application.** Le bouton ⟲ de la barre (à la place de l'ancien numéro de version) fait tourner toute la page de -90° à chaque appui (0°, 270°, 180°, 90°). `rotation-core.js` (sans DOM, testé sous Node) donne l'angle suivant, la taille de la page tournée et la classe CSS ; `app.js` garde l'angle dans `localStorage` (`drctouch.rotation`), pose `rot-90`, `rot-180` ou `rot-270` sur `<html>` et mesure l'écran en pixels (`--rot-w`, `--rot-h`, par `style.setProperty`, permis par la CSP). La CSS fait de `<body>` une zone fixe qui défile elle-même, tournée autour de son coin haut gauche, avec largeur et hauteur échangées à 90° et 270°. `viewSize()` donne au Deck la taille tournée pour choisir le modèle et la taille des touches, recalculée à l'événement `drctouch-rotation`. Limite : les règles CSS `@media` (largeur, orientation) suivent toujours l'écran réel, pas la page tournée.

**Taille des onglets.** Comme les touches du Deck (`fitDeck`), les onglets de la barre se partagent la largeur disponible : `tabs-core.js` (sans DOM, testé sous Node) calcule la largeur d'un onglet (entre 28 et 76 px), la taille de son icône et de son nom ; `fitTabs` dans `app.js` les pose en variables CSS (`--tab-w`, `--tab-ico`, `--tab-font`) sur `#tabs`, à la construction de la barre, au redimensionnement et à la rotation. Trop étroits pour leur nom (moins de 46 px), ils ne gardent que leur icône (classe `tabs-compact`) ; sous le minimum (28 px), la barre défile. Au redimensionnement et au changement d'orientation, `screenChanged` mesure d'abord l'écran (`--rot-w`, `--rot-h`) puis appelle `orientationChanged`, qui recalcule les onglets sur la page tournée. La barre sur deux lignes (état en haut, onglets dessous) suit aussi la page tournée : classe `bar-wrap` sur `<html>` quand elle est étroite (700 px au plus) et debout, car les règles `@media` ne voient que l'écran réel.

**Écran toujours allumé.** `wake-core.js` (sans DOM, testé sous Node) demande le verrou d'écran (Screen Wake Lock) au démarrage, au retour sur la page, à chaque toucher (`touchend`, `click` : Safari peut refuser avant un premier toucher) et quand le système le libère. Si le verrou manque ou est refusé, et toujours dans l'app de l'écran d'accueil sur iPad (où Safari l'acceptait sans effet avant iPadOS 18.4), il fait tourner `veille.mp4` en boucle : 10 s de noir muet en H.264, 4 Ko, cachée par la classe `.veille-video` (la CSP interdit les styles en ligne). Le serveur donne lui-même le type `video/mp4` et sert la vidéo par morceaux (Range) comme Safari le demande.

**Onglet Deck.** Les profils de StarDeck (touches, molettes, pages, catalogue des valeurs de `fields.toml`, règles de changement de page) sont convertis une fois pour toutes par `scripts/import-stardeck.py` en `deck.json` (chemins renommés comme dans DRCTouch, appuis de touches libres retirés, icône de chaque action et de chaque dossier (`glyph`, `icon`), libellés affichés traduits en français d'après `scripts/stardeck-fr.json`). Le serveur ne l'interprète pas : il le sert sur `/api/deck`, compressé une fois au démarrage (≈ 120 Ko → 12 Ko) et avec un ETag, pour ne pas alourdir le `hello`. Dans la page, `deck-core.js` (sans DOM, testé sous Node) reprend la mise en forme (`format.rs`), les valeurs calculées (`extract.rs`), la place du joueur et ses délais (`context.rs`) et les règles de page (`switching.rs`) de StarDeck ; `deck.js` dessine la façade en SVG. Les icônes de CIG (`static/sc-icons/`, servies comme le reste de la page) sont teintées comme sur StarDeck : leur silhouette sert de masque (`mask-type: alpha`) à un carré de la couleur voulue, que le CSS change selon l'état de la touche ; aucun SVG n'est inséré en HTML. Chaque appui passe par un bouton `sdk:<action>` du moteur, avec ses protections : rien de nouveau côté serveur.

**Onglet Son.** `internal/audio` règle le son du PC comme le mélangeur de volume de Windows, sans agent à part : c'est DRCTouch lui-même qui parle à Windows. Le backend Windows appelle Core Audio par COM sans cgo : chaque méthode est appelée par sa place dans la table de l'interface (`syscall.SyscallN`), sur une seule tâche système en COM multithread, d'où les objets ne sortent jamais. Les volumes (float32) passent par valeur : sous Windows x64, le runtime de Go recopie les arguments dans les registres flottants. Le son est **relu toutes les 500 ms** plutôt que suivi par les rappels de Windows (objets COM à fabriquer en Go, plus fragiles) : une application lancée ou un volume changé sur le PC arrive sur la tablette en moins d'une seconde. Les objets des sessions sont gardés d'une lecture à l'autre ; les niveaux (vumètres) sont lus toutes les 100 ms, seulement tant qu'une page Son est ouverte. Les sessions sont regroupées par exe (Discord et les navigateurs en ont plusieurs) ; une session expirée ou dont le processus est fermé est écartée. Le nom vient d'une liste connue (Star Citizen, Discord, navigateurs…), sinon du nom donné par l'application, de la description de l'exe ou du nom de l'exe ; l'icône est tirée de l'exe (`PrivateExtractIconsW`, puis PNG). La sortie par défaut se change par `IPolicyConfig`, l'interface non documentée des paramètres de son (mêmes identifiants que PcVolumeControl et AudioDeviceCmdlets). Le hub n'envoie l'état (`audio`, quand sa version change) et les niveaux (`levels`) qu'aux appareils sur la page Son ; les commandes passent par le même contrôle de rôle que les boutons et sont mises en file sans bloquer : en faisant glisser un curseur, seule la dernière valeur de chaque réglage est appliquée. La page limite elle-même ses envois (une valeur toutes les 60 ms, la dernière toujours) et garde la valeur du doigt 0,8 s après l'avoir levé. Hors Windows, le son est indisponible ; avec `-fake`, un son imaginaire toujours identique sert aux tests et aux captures.

**Zone de notification.** DRCTouch.exe est compilé sans console (`-H windowsgui`). `internal/tray` crée l'icône (`Shell_NotifyIcon`, icône du groupe 1 de `rsrc_windows_amd64.syso`) sur un fil Windows à lui (boucle de messages, `runtime.LockOSThread`), avec une fenêtre cachée qui reçoit les clics et `TaskbarCreated` (l'icône revient si l'Explorateur redémarre). Le menu est rebâti à chaque clic droit d'après `tray.Menu(State)` : ligne d'état (`StatusLine`, aussi dans l'infobulle, mise à jour par `app.Options.OnLink`), case « Démarrer avec Windows » relue dans le registre. Les commandes passent à `cmd/drctouch` (`OnCommand`), sauf Logs. La fenêtre Logs est une vraie fenêtre Windows (contrôle d'édition en lecture seule, police Consolas) plutôt qu'une page web : elle marche même si les serveurs HTTP n'ont pas démarré, sans clé d'administration à transmettre. Elle lit `internal/logbuf`, qui reçoit chaque ligne du journal (`slog`) en même temps que `drctouch.log` ; à chaque nouvelle ligne, le tampon prévient la fenêtre (un message posté, regroupé) qui ajoute la suite, ou repart du tampon si des lignes ont été écrasées. **Redémarrer** arrête `app.Run` (ports et `administration.url` libérés) puis relance l'exe avec les mêmes options. Une erreur de démarrage est montrée dans une boîte de message, en plus du journal. Un plantage de Go (panique non rattrapée) écrit sa cause et sa pile à la fin de `drctouch.log` (`debug.SetCrashOutput`) ; une panique dans une procédure de fenêtre ou une commande du menu est rattrapée (`tray.Recover`), écrite dans le journal (« plantage rattrapé », avec la pile) et DRCTouch continue. Une seule instance : un second lancement rouvre l'administration du premier (`administration.url`) et s'arrête.

**Menu de l'icône.** La deuxième ligne d'état compte les appareils connectés (`App.ConnectedDevices`, un appareil ouvert deux fois compte une fois). **Appairer un appareil…** ouvre l'administration avec `pair=control` dans le fragment : `admin.js` lance l'appairage au chargement, une seule fois (le fragment est effacé). **Copier l'adresse** passe par le fil de l'icône (`WM_APP+5`), propriétaire du presse-papiers. **Journal détaillé** change le niveau du journal en marche (`slog.LevelVar`). **Redémarrer en mode démo** relance avec `-fake` ajouté ou retiré (`demoArgs`). La notification du jeu (`linkNotice`) ne part qu'au passage de connecté à non connecté ; son réglage est gardé dans `icone.json`.

**Mode sombre.** Les menus contextuels n'ont pas d'API publique pour le mode sombre : `theme_windows.go` lit `AppsUseLightTheme` (`HKCU\...\Themes\Personalize`) et appelle `SetPreferredAppMode` (ordinal 135 de `uxtheme.dll`, Windows 10 1903 et suivants) puis `FlushMenuThemes` (ordinal 136), comme l'Explorateur. La fenêtre Logs prend la barre de titre sombre (`DwmSetWindowAttribute`, attribut 20, ou 19 sur les Windows 10 plus anciens), les barres de défilement du thème `DarkMode_Explorer` et un fond sombre (`WM_CTLCOLORSTATIC`). Un `WM_SETTINGCHANGE` « ImmersiveColorSet » relit la préférence et bascule en direct. Sans les ordinaux (Windows ancien), le menu reste clair.

**Actions.** La page n'envoie qu'un identifiant de bouton. Le serveur décide : action native si le jeu tourne et accepte l'action, sinon touches. Si l'action native échoue, il retombe sur les touches quand elles sont définies. Toutes les actions sont journalisées dans `journal-actions.jsonl`.

## Règles du service officiel appliquées

D'après la documentation du SDK 5.0.4 de CIG :

- **Phrase secrète** envoyée à chaque appel (`authorization: Bearer …`). Après un refus (`UNAUTHENTICATED`, par exemple après « Regenerate » dans le jeu), DRCTouch ne réessaie pas la même phrase : il attend qu'elle change (profil relu toutes les 2 s, ou saisie), au plus 30 s. `RESOURCE_EXHAUSTED` (trop de refus) et `UNAVAILABLE` sans phrase sont affichés à part.
- **Limite de débit** : le jeu refuse la même action à moins de 200 ms, ou pendant qu'un appui long de cette action est en cours. L'anti-rebond de DRCTouch est donc de 200 ms par bouton, tous appareils confondus.
- **Appui long natif** (`hold_ms`, 10 s au plus) seulement pour les actions que `ListTriggerableActions` déclare maintenables.
- **Contrat suivi** : `details` n'arrive qu'une fois par `revision`. DRCTouch garde la dernière copie tant que la révision ne change pas.
- **Flux figé** : sans trame pendant 3 s (le jeu en envoie 20 par seconde), le flux est rouvert. Une trame sans `actor` veut dire « pas de personnage » (menu), pas une coupure.
- **Actions** seulement en réponse à un appui du joueur, jamais en boucle ni sur un événement de télémétrie.

## Performances mesurées

- Latence jeu vers page (test `TestLatency`, faux jeu local) : environ 17 ms en moyenne, 18 ms au pire, avec un envoi groupé toutes les 100 ms.
- Les benchmarks de `internal/state` (aplatissement et différences d'un état complet) tournent en quelques dizaines de microsecondes, très loin des 50 ms entre deux trames du jeu.
