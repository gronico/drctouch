# Configuration

Les fichiers sont dans `%APPDATA%\GroTouch`. Ils sont créés au premier lancement à partir des valeurs par défaut. Après une modification, relance GroTouch.

Quand une nouvelle version de GroTouch apporte de nouveaux boutons ou pages, `actions.json` et `layout.json` sont mis à jour tout seuls, sauf si tu les as modifiés : un fichier modifié à la main n'est jamais écrasé.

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
| `passphrase_sealed` | | Phrase secrète saisie à la main, chiffrée avec DPAPI (ne pas modifier) |
| `version` | `1` | Version du format du fichier, gérée par GroTouch (ne pas modifier) |

### Canal du jeu

Star Citizen 5.0 est en LIVE : GroTouch pointe sur la **LIVE** (`StarCitizen\LIVE`), pour la phrase secrète (profil et `USER.cfg`), le port du service du jeu et l'écriture de `USER.cfg`.

- Si le dossier du canal choisi (LIVE par défaut) est installé, c'est lui qui sert, même s'il n'a pas encore de phrase secrète. Une ancienne phrase restée dans le profil du PTU n'est plus utilisée : active **Game Telemetry** dans le jeu LIVE pour qu'il crée la sienne.
- Les autres canaux (PTU, EPTU, TECH-PREVIEW) ne servent que si le canal choisi n'est pas installé : d'abord celui qui a une phrase secrète, sinon le premier trouvé.
- Si tu avais choisi le PTU (ou EPTU, TECH-PREVIEW) pour essayer la 5.0, GroTouch te remet sur LIVE une fois, au premier lancement de cette version. Pour tester un futur patch sur le PTU, choisis de nouveau **PTU** dans l'administration : ce choix est gardé.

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
| `prefer` | `keys` pour toujours utiliser les touches même si l'action native existe |
| `mode` | `hold` : maintenu tant que le doigt est posé (10 s maximum). En natif, seulement pour les actions que le jeu déclare maintenables (`holdable`) ; sinon touches, ou simple appui |
| `protect` | `hold` : appui long exigé ; `confirm` : un second appui dans les 5 s exigé |
| `hold_ms` | Durée de l'appui long pour `protect: hold` (1500 ms par défaut) |
| `tap_ms` | Durée d'une frappe simple (60 ms par défaut) |

Noms de touches reconnus : lettres `A` à `Z`, chiffres `0` à `9`, `F1` à `F12`, `Space`, `Enter`, `Tab`, `Esc`, `Backspace`, flèches (`Up`, `Down`, `Left`, `Right`), `Insert`, `Delete`, `Home`, `End`, `PageUp`, `PageDown`, pavé numérique (`Num0` à `Num9`, `NumPlus`...), modificateurs `LAlt`, `RAlt`, `LCtrl`, `RCtrl`, `LShift`, `RShift`. La liste exacte est dans `internal/actions/keys.go`.

Les touches sont envoyées en codes de balayage (scan codes), comme un vrai clavier, donc indépendamment de la disposition AZERTY ou QWERTY : `A` désigne la touche à l'emplacement du A d'un clavier QWERTY.

## layout.json : les pages

```json
{
  "follow": {"path": "actor.state.operator_mode", "pages": {"MINING": "minage", "COMBAT": "combat"}},
  "pages": [
    {"id": "minage", "title": "Minage", "widgets": [
      {"type": "gauge", "label": "Hydrogène", "path": "vehicle.flight.instruments.hydrogen_fuel", "max": 1},
      {"type": "button", "button": "gear", "state_path": "vehicle.flight.state.gear", "on": ["DEPLOYED"]}
    ]}
  ]
}
```

`follow` permet à la page de changer toute seule selon le mode opérateur du jeu (bouton **Auto** en haut de la page).

Chaque page peut avoir une `icon` pour son onglet : `vol`, `combat`, `minage`, `salvage`, `perso`, `energie`, `vaisseau`, `diag`, `weapons`, `engines`, `shields` ou `bolt`. Par défaut, l'icône est celle qui porte l'`id` de la page.

Types de widgets :

| Type | Affiche |
| --- | --- |
| `value` | Une valeur (`unit`, `digits`, `optional`) |
| `enum` | Une valeur d'énumération, traduite |
| `gauge` | Une jauge (`max` ou `max_path`) ; `"style": "ring"` la dessine en rond de 0 à 100 % |
| `group` | Plusieurs mesures dans la même carte, une par ligne : `items` = liste de `{label, path, unit, digits, low, high, scale…}` comme un `value`, ou `"kind": "indicator"` avec `on` pour un voyant. Avec `"style": "inline"`, les mesures sont côte à côte, en grand, comme de petites cases (deux par ligne sur téléphone) : ce sont les cartes Altitudes et Instruments de vol de la page Vol |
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
| `ship` | L'image du vaisseau : `path` = `vehicle.class_name`, `name_path` = `vehicle.name` (voir le [guide](guide.md#image-du-vaisseau)) |
| `ship_stats` | Le nom, la fiche officielle RSI et les données de jeu du vaisseau (coque, boucliers, résistances, DPS, agilité, quantique, signatures ; Star Citizen Wiki) : `path` = `vehicle.class_name`, `name_path` = `vehicle.name` |
| `power_panel` | Le panneau d'énergie : `strip` (voyants en haut, `kind` = `ann` pour un voyant du jeu, `quantum` pour le quantique, rien pour un booléen), `columns` (armes, moteurs, boucliers : `state_path`, `toggle`, `up`, `down`, `max`, `min`), `global` (`power`, `state_path`, `reset`, `throttle_up`, `throttle_down`) |
| `keepalive` | Le bouton Keep Alive : lampe et/ou accroupi au hasard toutes les 2 à 3 minutes (boutons `flashlight` et `crouch`) |
| `heading` | Un titre de section |
| `panel` | Une zone encadrée avec un titre qui regroupe d'autres widgets : `widgets` = leur liste. En général des boutons, mais aussi des mesures (zones Propulsion, Carburant et Défense de la page Vol) ; pas de `w` pour les widgets d'une zone |
| `stack` | Une pile : plusieurs cartes l'une sous l'autre dans une seule case de la grille, qui se partagent sa hauteur (`widgets` = leur liste, `w` = largeur de la pile). Exemple : Position et Communication sur la page Personnage |
| `button` | Un bouton de `actions.json` ; avec `state_path` et `on`, c'est un check bouton : le nom à gauche et un interrupteur à droite, allumé quand la valeur de `state_path` est dans `on` (par défaut `[true]`) ; `long` = automatisme lancé par un appui long (`autoping`) |

`w` donne la largeur en colonnes (1 par défaut).

Options d'affichage, reprises du catalogue officiel de CIG (`fields.toml` du SDK) :

| Option | Rôle |
| --- | --- |
| `digits` | Nombre de décimales |
| `scale` | Multiplie la valeur avant affichage (ex. `1013.25` pour une pression en hPa) |
| `sentinel` | Valeur à partir de laquelle il n'y a pas de mesure : affiche « — » (ex. `1000000` pour l'altitude dans l'espace) |
| `low`, `high` | Seuils `{"warning": …, "danger": …, "critical": …}` : orange ou rouge à la valeur ou en dessous (`low`), au-dessus (`high`). Pour une jauge, en % |
| `optional` | Absence = « inconnu » (affiche « — ») au lieu de zéro |

Un bouton dont `state_path` se termine par `.active` (réglages IFCS du type `{ enabled, active }`) est grisé quand `enabled` est faux : le système n'existe pas ou n'est pas pilotable sur ce vaisseau. La liste complète des chemins lisibles est dans le document « Données et actions par page ».
