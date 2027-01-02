# Configuration

Les fichiers sont dans `%APPDATA%\DRCTouch`. Ils sont créés au premier lancement à partir des valeurs par défaut. Après une modification, relance DRCTouch.

DRCTouch s'appelait GroTouch : au premier lancement, s'il trouve `%APPDATA%\GroTouch` et pas encore `%APPDATA%\DRCTouch`, il renomme le dossier (réglages, appareils appairés, autorité de certification et journal gardés). Les tablettes déjà appairées le restent : la page reprend toute seule son jeton et ses réglages enregistrés sous l'ancien nom.

Quand une nouvelle version de DRCTouch apporte de nouveaux boutons ou pages, `actions.json` et `layout.json` sont mis à jour tout seuls, sauf si tu les as modifiés : un fichier modifié à la main n'est jamais écrasé.

## config.json

| Clé | Défaut | Rôle |
| --- | --- | --- |
| `game_address` | `127.0.0.1:2942` | Adresse gRPC du jeu. Si elle n'est pas changée, le port `grpc.client.server.port` de USER.cfg est utilisé |
| `channel` | `LIVE` | Canal du jeu (`LIVE`, `PTU`, `EPTU`, `TECH-PREVIEW`) : sert à trouver le profil et `USER.cfg`. Voir [Canal du jeu](#canal-du-jeu) |
| `star_citizen_dir` | (détecté) | Dossier `StarCitizen` si la détection automatique échoue |
| `https_port` | `8443` | Port de la page en HTTPS |
| `setup_port` | `8080` | Port de la page d'installation (HTTP, ne sert que le certificat et les explications) |
| `interval_ms` | `100` | Intervalle d'envoi des mises à jour aux appareils |
| `require_foreground` | `true` | N'envoyer des touches que si Star Citizen est au premier plan |
| `audio_priority` | `["StarCitizen", "Discord", "brave", "chrome", "msedge", "firefox", "opera", "opera_gx", "vivaldi"]` | Applications mises en premier dans l'onglet Son, dans cet ordre : noms des programmes sans `.exe`, la casse ne compte pas. Les autres suivent par ordre alphabétique, les sons système en dernier. `[]` : aucune application en premier. Pris en compte au démarrage de DRCTouch |
| `passphrase_sealed` | | Phrase secrète saisie à la main, chiffrée avec DPAPI (ne pas modifier) |
| `version` | `1` | Version du format du fichier, gérée par DRCTouch (ne pas modifier) |

### Canal du jeu

Star Citizen 5.0 est en LIVE : DRCTouch pointe sur la **LIVE** (`StarCitizen\LIVE`), pour la phrase secrète (profil et `USER.cfg`), le port du service du jeu et l'écriture de `USER.cfg`.

- Si le dossier du canal choisi (LIVE par défaut) est installé, c'est lui qui sert, même s'il n'a pas encore de phrase secrète. Une ancienne phrase restée dans le profil du PTU n'est plus utilisée : active **Game Telemetry** dans le jeu LIVE pour qu'il crée la sienne.
- Les autres canaux (PTU, EPTU, TECH-PREVIEW) ne servent que si le canal choisi n'est pas installé : d'abord celui qui a une phrase secrète, sinon le premier trouvé.
- Si tu avais choisi le PTU (ou EPTU, TECH-PREVIEW) pour essayer la 5.0, DRCTouch te remet sur LIVE une fois, au premier lancement de cette version. Pour tester un futur patch sur le PTU, choisis de nouveau **PTU** dans l'administration : ce choix est gardé.

## actions.json : les boutons

Chaque bouton a un identifiant. La page ne peut déclencher que les boutons de ce fichier.

```json
{
  "buttons": {
    "gear":      {"label": "Train", "native": "v_toggle_landing_system", "keys": "N"},
    "decoy":     {"label": "Leurres", "keys": "H"},
    "ping":      {"label": "Ping radar", "native": "v_invoke_ping", "mode": "hold"},
    "eject":     {"label": "Éjection", "native": "v_eject", "protect": "hold", "hold_ms": 2000},
    "self_destruct": {"label": "Autodestruction", "native": "v_self_destruct", "protect": "confirm"}
  }
}
```

| Champ | Rôle |
| --- | --- |
| `label` | Texte du bouton |
| `native` | Nom de l'action du jeu : une des 193 de la liste officielle (`internal/config/defaults/actions-officielles.json`) ; `actions-du-jeu.json` donne celles que ton jeu accepte réellement |
| `keys` | Touches à simuler, par exemple `N`, `LAlt+N`, `RCtrl+F5` |
| `game_action` | Nom de l'action dans les réglages de touches de Star Citizen (`crouch`, `toggle_flashlight`) : si tu y as choisi une autre touche de clavier, elle remplace `keys`, qui reste obligatoire et sert de secours (réglage absent, illisible, souris, manette ou touche inconnue). DRCTouch lit `<canal>\user\client\0\Profiles\default\actionmaps.xml` du jeu, sans jamais l'écrire, et le relit quand il change. Une action réglée sur « hold » est tenue 1,5 s. Utilisé pour la lampe, l'accroupi, le boost, le type de missile et la sortie de tourelle |
| `prefer` | `keys` pour toujours utiliser les touches même si l'action native existe |
| `mode` | `hold` : maintenu tant que le doigt est posé (10 s maximum). En natif, seulement pour les actions que le jeu déclare maintenables (`holdable`), et l'action part au relâchement, avec la durée de l'appui ; sinon touches, ou simple appui |
| `protect` | `hold` : appui long exigé ; `confirm` : un second appui dans les 5 s exigé |
| `hold_ms` | Durée de l'appui long pour `protect: hold` (1500 ms par défaut) |
| `danger` | `true` : aspect rouge d'un bouton protégé, sans appui long |
| `tap_ms` | Durée d'une frappe simple (60 ms par défaut) |
| `only_mode` | Mode opérateur du jeu (`MISSILE`, `COMBAT`, `SCANNING`…) hors duquel rien ne part. Le PC le compare à `actor.state.operator_mode` juste avant d'agir ; mode différent, absent, ou dernier état reçu il y a plus de 3 s : refus « Touche non envoyée », noté au journal. Pas avec `mode: hold` |
| `count_down` | Bouton « moins » pour une valeur que les touches par défaut du jeu ne savent pas baisser : `{"reset": …, "plus": …}`, deux boutons différents, au clavier, à appui simple et avec le même `only_mode`. Remplace `native` et `keys`. DRCTouch tient le compte (un au départ, un après `reset`, un de plus à chaque `plus`, un à nouveau dans un autre vaisseau), envoie `reset` puis autant de `plus` qu'il faut, et revérifie le mode et le premier plan avant chaque frappe. Utilisé pour MOINS du mode MISSILES |

Noms de touches reconnus : lettres `A` à `Z`, chiffres `0` à `9`, `F1` à `F12`, `Space`, `Enter`, `Tab`, `Esc`, `Backspace`, flèches (`Up`, `Down`, `Left`, `Right`), `Insert`, `Delete`, `Home`, `End`, `PageUp`, `PageDown`, pavé numérique (`Num0` à `Num9`, `NumPlus`...), modificateurs `LAlt`, `RAlt`, `LCtrl`, `RCtrl`, `LShift`, `RShift`, et `WheelUp` pour un cran de molette vers le haut (envoyé une fois, rien à relâcher). La liste exacte est dans `internal/actions/keys.go`.

Les touches sont envoyées en codes de balayage (scan codes), comme un vrai clavier, donc indépendamment de la disposition AZERTY ou QWERTY : `A` désigne la touche à l'emplacement du A d'un clavier QWERTY.

## deck.json : le mode Deck

Les profils de l'onglet Deck : ce que montre chaque touche et chaque zone sous les touches des deux modèles, Tablette et Mobile. Ils sont importés de StarDeck (plugin Stream Deck officiel de CIG) par `scripts/import-stardeck.py` ; comme `layout.json`, le fichier est mis à jour tout seul avec DRCTouch tant que tu ne l'as pas modifié.

```json
{
  "switch": {"pilot": "Flight", "crew": "Ship", "gunner": "Ship", "on_foot": "On Foot",
             "mining": "Ship", "salvage": "Ship", "scanning": "Ship", "switch_ms": 1000, "altitude_ms": 3000},
  "fields": {"gear": {"path": "vehicle.flight.state.gear", "label": "TRAIN", "kind": "Enum", "toggle": "v_toggle_landing_system"}},
  "actions": {"v_lights": {"label": "FEUX", "category": "Vaisseau", "glyph": "3-ship/v_lights__Engineering_Icon_NotificationLights_on.svg"}},
  "decks": [{"id": "tablette", "label": "Tablette", "columns": 8, "rows": 4, "pages": [
    {"name": "Flight", "label": "PILOTE", "keys": [
      {"x": 0, "y": 2, "kind": "state-toggle", "field": "gear"},
      {"x": 1, "y": 3, "kind": "trigger", "game_action": "v_invoke_ping"}
    ]},
    {"name": "Ship", "label": "BORD", "columns": 8, "rows": 5, "keys": [
      {"x": 0, "y": 0, "kind": "operator-mode"},
      {"x": 1, "y": 0, "kind": "state-toggle", "field": "wpn_gimbal"}
    ], "modes": {"MINING": [{"x": 1, "y": 0, "kind": "trigger", "game_action": "v_mining_use_consumable1"}]}}
  ]}]
}
```

| Partie | Rôle |
| --- | --- |
| `switch` | Règles du changement de page automatique : page pour le siège pilote (`pilot`), dans l'espace (`space`, `same` = comme `pilot`), équipage (`crew`), artilleur (`gunner`), à pied (`on_foot`), EVA (`eva`), minage, salvage, scan (mode du siège au moment où tu t'assois ; en changer ensuite ne change pas la page) ; `none` = ne pas changer. `switch_ms` et `altitude_ms` : délais avant de changer ; `manual` : `stay` (une page choisie à la main reste jusqu'au changement de place), `return` (elle revient après `return_s` secondes) ou `hold` ; `stale_s` : délai sans réponse du PC avant FIGÉ (3 secondes au moins) ; `dead_timeout_s` : durée maximale de la teinte rouge |
| `fields` | Catalogue des valeurs (`fields.toml` de CIG) : `path` (chemin de télémétrie) ou `extract` (valeur calculée : face de bouclier, contre-mesures, lieu…), `label` (9 caractères), `unit`, `kind`, `precision`, `transform`, `sentinel`, `summarize`, `low`, `high`, `alarm` (niveau d'un oui ou non, par état : `{"off": "danger"}` pour RESPIR), `words`, `short` ; `toggle` (action d'un interrupteur, `invert` si l'action fait l'inverse), `cycle` (deux actions : sortir, rentrer ; pour la transformation, `v_transform_cycle` quand l'état est inconnu) |
| `actions` | Libellé court et catégorie de chaque action du jeu ; `glyph` : son icône, chemin sous `internal/web/static/sc-icons/` (sans `glyph`, la touche garde un simple rond) ; `danger` : hachures, icône en rouge et ⚠, sauf pour ÉJECTION, SORTIE, PORTS, PORTES, AUTODESTR et LARGUER, au lettrage du thème (comme pour toute action protégée dans `actions.json`, qui porte en plus le mot MAINTENIR) |
| `decks` | Les modèles : `id`, `label` (nom affiché ; le Stream Deck + XL de StarDeck est `tablette`, et son ancien identifiant `plus-xl` marche encore), `columns`, `rows`, `encoders` (molettes ; sur `tablette`, zones à parts égales sur la largeur, avec leurs boutons ailleurs), `fold` (facultatif : page debout, la grille se replie par blocs de ce nombre de colonnes, l'un sous l'autre ; `3` pour Mobile, qui passe de 9×3 à 3×9 ; sans lui, la grille ne change pas ; une page peut avoir le sien : `5` pour BORD de Mobile, qui passe de 9×4 à 5×8), et leurs `pages` (`name`, `label`, `folder` et `parent` pour un dossier, `icon` pour l'icône d'un dossier, `columns` et `rows` si la page a une autre grille que le modèle, comme PILOTE et BORD de la Tablette, avec une rangée de plus ; sans `dials`, une page n'a pas de bandes tactiles et ses touches prennent la place ; `modes`, facultatif : la zone Mode OP, voir plus bas). Dans les `dials` d'une page, `instruments` est la zone d'affichage des instruments de vol, sans aucun geste ; les bandes tactiles à onglets de StarDeck (`encoder-pilot`, `encoder-navigation`, `encoder-mission`, `encoder-instruments`, `encoder-game`, `encoder-ship`) ne servent plus dans le fichier livré mais marchent toujours. Une touche `trigger` peut avoir `long` : l'automatisme du PC qu'un appui long allume ou éteint, comme dans `layout.json` (`autoping` sur PING) ; ou `long_action` : une autre action, envoyée par un appui long et écrite en bas de la touche (« LONG : CARGO » sur ATC), avec son nom court dans `long_label` ; ou, sans `game_action`, `slide` (`{"up": …, "down": …}`) et `label` : deux actions en glissant le doigt (FOCUS), un simple appui ne fait rien. Les mots du voyant d'un `state-toggle` se changent avec `words` dans son champ (`{"on": "OUVERT", "off": "FERMÉ"}`) ; sans lui, ON et OFF. Une `gauge` peut avoir `slide` (`{"up": …, "down": …}`), avec `hold` : les actions tenues en glissant le doigt vers le haut ou le bas (VITESSE et le limiteur) ; la vitesse suit la distance du doigt, ou reste la plus rapide avec `"steady": true`. Une touche `boost` peut avoir `button` : le bouton d'`actions.json` tenu avec le doigt. Un `state-toggle` peut avoir `tap` : l'action d'un appui court, l'état de `field` se basculant alors par un appui long (ÉNERGIE, dont l'appui court prépare au vol). Une `gauge` ou un `state-toggle` peut avoir `hold` : un champ de `fields` avec `toggle`, qu'un appui long bascule dans le jeu ; une pastille avec le premier mot de son `label` s'affiche quand il est allumé (`ifcs_speed_limiter` sur VITESSE) |

La **zone Mode OP** d'une page est son champ `modes` : pour chaque mode opérateur du jeu (`MISSILE`, `MINING`, `SALVAGE`, `SCANNING` dans le fichier livré, mais aussi `FLIGHT`, `COMBAT`, `TURRET`, `QUANTUM_NAVIGATION` ou `REFUEL`), les touches qui remplacent celles de `keys` aux mêmes places. Une place que le mode ne cite pas, ou un mode absent, garde la touche de `keys`. Dans le fichier livré, c'est la première rangée de BORD : MODE OP dans `keys`, suivie des touches de visée, que les quatre modes remplacent ; sur Tablette, ces touches sont dans un bloc `mode-tabs`, qui a ses propres `keys` et `modes`. Un `deck.json` personnalisé qui a encore ses pages `Mining`, `Salvage` et `Scanning`, avec les règles `switch` correspondantes, marche comme avant.

**Sous les touches.** Deux champs facultatifs d'une page : `groups`, des groupes de touches (`name`, `label`, `icon` et `keys`, sans places) qu'une touche `group` ou une barre `group-tabs` ouvre à la suite, sur les rangées suivantes, un seul à la fois (les émotes d'À PIED) ; `cards`, des cartes posées sous les touches, dans l'ordre : `perf` (performances et serveur) et `courbes` (dix dernières minutes des performances ; l'historique n'est envoyé qu'à une page qui a aussi `perf`), comme sur DIVERS.

L'appareil choisit entre `mobile` (téléphone) et `tablette` ; s'il en manque un, il prend le modèle le plus proche. Tu peux ajouter d'autres modèles : une liste apparaît alors au-dessus du Deck, avec **Automatique** en tête, et le choix est gardé par appareil. Avec le fichier livré, la liste n'existe pas et un ancien choix est effacé.

Une touche a une place (`x`, `y`, à partir de 0 en haut à gauche) et un `kind` : `trigger` (`game_action` ; ou `button`, un bouton d'`actions.json`, avec son nom `label` et son icône `glyph`, et `left` = `decoy` ou `noise` pour écrire dessous ce qui reste de cette contre-mesure), `state-toggle` (`field` ; `settings.toggle_style` = `bascule` la dessine en interrupteur à bascule, au lieu de l'icône et du voyant), `gauge` (`field`, et dans `settings` : `visual` = `number`, `progress`, `ring`, `led_arc` ou `graph`, `progress_style` = `segments`, `range_min`, `range_max`, `accent_color`, `low`, `high`, `press_kind` = `game` avec `press_action`), `gauge-pair` (deux jauges l'une sous l'autre, à regarder seulement : `gauges`, deux fois `{"field": …, "label": …, "settings": …}`, avec les réglages `progress_style`, `range_min`, `range_max`, `low` et `high` de `gauge`), `gauge-list` (les mêmes `gauges` en lignes, le nom à gauche et la valeur à droite, sans barre ; `w`, sa largeur en cases), `vitals-strip` (bandeau d'état du corps : `gauges`, douze jauges dans cet ordre : deux avec une petite barre, trois en grand dont le pouls au milieu, deux, trois avec leur unité, deux ; prévu pour `w` = 8), `keepalive` (interrupteur du Keep Alive, avec le temps qui reste avant le prochain geste dans le voyant), `debug` (interrupteur qui montre ou cache l'onglet Diagnostic de l'appareil), `alert-row` (réglages des alertes de l'appareil : ALERTE, VOIX et ESSAYER ; `w` = 3), `group` (`target`, le nom d'un groupe de la page : ouvre ses touches dessous, ou les referme), `group-tabs` (un onglet par groupe de la page ; `always_open` : un groupe reste toujours ouvert, le premier au départ, sinon toucher l'onglet ouvert le referme ; sur une rangée, une barre basse ; avec `h`, un bloc de deux onglets par ligne), `flight-core` (bloc de vol : `field`, la vitesse, avec `hold` et `slide` pour les gestes de son centre ; `gauges`, deux jauges à gauche puis deux à droite ; `w`, sa largeur en cases ; le boost s'y affiche seulement), `mode-tabs` (bloc MODE OP : un onglet par mode, et dessous ses propres `keys` et `modes`, huit places de `x` = 0 à 7 comptées dans le bloc ; `w`, sa largeur en cases ; sur la première rangée, que ses onglets rendent plus haute), `power-circuit` (bloc Circuit : `field` et `tap`, comme une touche `state-toggle` ; `fields`, les systèmes sur le trait ; `levels`, facultatif, pour chaque système dans le même ordre, les boutons d'`actions.json` qui règlent son niveau : `up`, `down`, `max`, `min` ; `reset`, celui de la répartition égale ; `w` et `h`, sa largeur et sa hauteur en cases ; avec `levels` et deux rangées, il montre les niveaux en colonnes de segments), `switch-row` (rangée d'interrupteurs à bascule : `fields`, une bascule par zone, dans l'ordre, ou les actions `v_set_refuel_mode` et `v_flight_advanced_hud_toggle`, dont l'état se lit ailleurs ; `w`, sa largeur en cases), `shield-screen` (écran des boucliers : `raise`, les boutons d'`actions.json` qui renforcent l'avant, l'arrière, la gauche et la droite, dans cet ordre ; `reset`, celui de la remise à égalité ; `w` et `h`, sa taille en cases, prévue pour quatre sur trois), `countermeasures` (deux petites touches, LEURRES et BRUIT, avec ce qu'il en reste ; elles pressent les boutons `decoy` et `noise` d'`actions.json`), `salvage-head` (une tête de récupération, deux petites touches : `head` = `left` ou `right`, avec son voyant, et dessous MODULE, qui envoie `game_action` ; sur une case, dans une zone Mode OP), `action-row` (bloc d'actions : `actions`, une touche chacune : le nom d'une action du jeu, ou un objet avec les champs d'une touche `trigger`, comme `{"button": …, "label": …, "glyph": …, "long_action": …, "long_label": …}` pour EXIT ; `w`, sa largeur en cases), `weapon-rack` (liste des armes du groupe actif, à lire seulement ; `w`, sa largeur en cases, quatre pour que tout tienne), `annunciator` (`field`, un voyant sur toute la touche), `annunciators` (bloc de voyants à regarder seulement : `fields`, ses voyants dans l'ordre, cinq par rangée, et `w`, sa largeur en cases, dont celles de droite restent vides dans `keys` ; pas dans une zone Mode OP), `page` ou `folder` (`target`, `also` = autres pages où elle est allumée ; l'import retire les touches `page`, car les onglets ouvrent déjà chaque page, mais tu peux en remettre ; dans un dossier, la place 0,0 est laissée à la touche RETOUR), `boost`, `flight-instrument` (`settings.fi_metric` = `speed`, `heading`, `alt`, `radar_alt`, `vsi`, `density`, `g`), `master-mode` (`settings.mm_press` = `cycle`, `nav`, `scm` ou `nav_scm`), `operator-mode`, `quantum-drive`, `pilot`, `mission`, `navigation`, `status`. Une page a aussi ses `dials` : `{"at": 0, "dial": "encoder-pilot"}` (`encoder-pilot`, `encoder-navigation`, `encoder-mission`, `encoder-instruments`, `encoder-game`, `encoder-ship`).

`accent_color` est la couleur donnée par StarDeck à une jauge : la page la montre par un petit filet en haut de la touche. Le niveau reste en blanc cassé, puis orange et rouge aux seuils `low` et `high` : la barre de SANTÉ, rouge dans StarDeck même à 100 %, passerait sinon pour une alerte.

`name` (page) et les identifiants restent ceux de StarDeck : les règles de `switch` et les `target` des touches s'en servent. Seul ce qui s'affiche est en français (`label`, `long`, `words`, `short`, `levels`, catégories) ; la traduction est dans `scripts/stardeck-fr.json`, que l'import applique et qui signale ce qui manque.

Une touche ne peut déclencher qu'une action du jeu (bouton `sdk:<action>`), ou un bouton d'`actions.json` là où il est nommé (`button` du BOOST et des touches du mode MISSILES, `levels` du bloc Circuit) : pas de touche de clavier libre. Les icônes (`glyph`, `icon`) viennent du dossier `tools` de StarDeck : l'import le recopie dans `internal/web/static/sc-icons/` (avec `LICENSE.md`, la licence des visuels de CIG, et l'emblème de StarDeck dans `brand/`) et signale une icône nommée mais absente. Quelques icônes n'y sont pas, nommées `derived_…` : l'import refait celles de MOINS et PLUS à partir du missile de CIG (`5-modes/missiles_mode__derived_minus.svg` et `…_plus.svg`), et dessine celles d'ESSUIE, ATMO, GRATTAGE, FRACTURE et DÉSINTÈGRE. Une icône ajoutée à la main dans `deck.json` doit donc être un des fichiers de ce dossier. Pour réimporter une version plus récente de StarDeck :

```sh
git clone https://github.com/cig-oss/sc-stardeck-plugin /tmp/sc-stardeck-plugin
python3 scripts/import-stardeck.py /tmp/sc-stardeck-plugin
```

## layout.json : les pages

```json
{
  "pages": [
    {"id": "diag", "title": "Diagnostic", "widgets": [
      {"type": "power", "label": "Alimentation", "path": "vehicle.power", "w": 2},
      {"type": "button", "button": "lights", "state_path": "vehicle.lights_enabled", "on": [true]}
    ]}
  ]
}
```

Seule la page **Diagnostic** (`diag`) de `layout.json` est affichée, après celles du Deck (liste `DECK_APP_PAGES` dans `nav.js`) ; les autres pages d'un ancien fichier sont ignorées. Diagnostic est là même retirée de `layout.json`, sauf si l'interrupteur DEBUG de DIVERS la cache sur cet appareil : sous ses cartes, DRCTouch ajoute tout ce qu'il reçoit et sait faire. Chaque page peut avoir une `icon` pour son onglet : `vaisseau`, `diag`, `weapons`, `engines`, `shields` ou `bolt`. Par défaut, l'icône est celle qui porte l'`id` de la page.

Types de widgets :

| Type | Affiche |
| --- | --- |
| `value` | Une valeur (`unit`, `digits`, `optional`) |
| `enum` | Une valeur d'énumération, traduite |
| `gauge` | Une jauge (`max` ou `max_path`) ; `"style": "ring"` la dessine en rond de 0 à 100 % |
| `group` | Plusieurs mesures dans la même carte, une par ligne : `items` = liste de `{label, path, unit, digits, low, high, scale…}` comme un `value`, ou `"kind": "indicator"` avec `on` pour un voyant. Avec `"style": "inline"`, les mesures sont côte à côte, en grand, comme de petites cases (deux par ligne sur téléphone) |
| `indicator` | Un voyant vrai/faux |
| `shields` | Les faces de boucliers (`level` pour le niveau global) |
| `annunciators` | Le panneau d'alertes (`only` pour en garder une partie) |
| `power` | L'alimentation des systèmes |
| `weapons` | Les armes et leurs munitions |
| `countermeasures` | Leurres et bruit |
| `quantum` | L'état du voyage quantique |
| `location` | Système, planète, lieu ; `items` ajoute des lignes dessous (comme `group`) |
| `contract` | Le contrat suivi ; `items` ajoute des lignes au-dessus (pilote, solde…) |
| `events` | Les derniers événements (décollage, atterrissage...) |
| `link` | L'état de la connexion au jeu |
| `perf` | Performances et serveur, en quatre groupes : `path` = `game.debug`, `clock_path` = `header.game_time_unix_ms`. La page DIVERS du Deck l'a déjà ; placée ailleurs, la carte ne reçoit pas la mémoire vive |
| `ship` | L'image du vaisseau : `path` = `vehicle.class_name`, `name_path` = `vehicle.name` |
| `ship_stats` | Le nom, la fiche officielle RSI et les données de jeu du vaisseau (coque, boucliers, résistances, DPS, agilité, quantique, signatures ; Star Citizen Wiki) : `path` = `vehicle.class_name`, `name_path` = `vehicle.name` |
| `heading` | Un titre de section |
| `panel` | Une zone encadrée avec un titre qui regroupe d'autres widgets : `widgets` = leur liste. En général des boutons, mais aussi des mesures ; pas de `w` pour les widgets d'une zone |
| `stack` | Une pile : plusieurs cartes l'une sous l'autre dans une seule case de la grille, qui se partagent sa hauteur (`widgets` = leur liste, `w` = largeur de la pile). |
| `button` | Un bouton de `actions.json` ; avec `state_path` et `on`, c'est un check bouton : le nom à gauche et un interrupteur à droite, allumé quand la valeur de `state_path` est dans `on` (par défaut `[true]`)  |

`w` donne la largeur en colonnes (1 par défaut).

**Zones de commandes.** Au moins trois `button` à la suite, avec le `heading` qui les précède, sont réunis dans une zone de commandes sur toute la largeur. Une carte entre deux boutons coupe la zone : c'est l'ordre du fichier qui décide.

Options d'affichage, reprises du catalogue officiel de CIG (`fields.toml` du SDK) :

| Option | Rôle |
| --- | --- |
| `digits` | Nombre de décimales |
| `scale` | Multiplie la valeur avant affichage (ex. `1013.25` pour une pression en hPa) |
| `sentinel` | Valeur à partir de laquelle il n'y a pas de mesure : affiche « — » (ex. `1000000` pour l'altitude dans l'espace) |
| `low`, `high` | Seuils `{"warning": …, "danger": …, "critical": …}` : orange ou rouge à la valeur ou en dessous (`low`), au-dessus (`high`). Pour une jauge, en % |
| `optional` | Absence = « inconnu » (affiche « — ») au lieu de zéro |

Un bouton dont `state_path` se termine par `.active` (réglages IFCS du type `{ enabled, active }`) est grisé quand `enabled` est faux : le système n'existe pas ou n'est pas pilotable sur ce vaisseau. La liste complète des chemins lisibles est dans le document « Données et actions par page ».
