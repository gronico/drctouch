# Configuration

Les fichiers sont dans `%APPDATA%\GroTouch`. Ils sont créés au premier lancement à partir des valeurs par défaut. Après une modification, relance GroTouch.

## config.json

| Clé | Défaut | Rôle |
| --- | --- | --- |
| `game_address` | `127.0.0.1:2942` | Adresse gRPC du jeu |
| `channel` | `LIVE` | Canal du jeu (`LIVE`, `PTU`, `EPTU`, `TECH-PREVIEW`) : sert à trouver le profil et `USER.cfg` |
| `star_citizen_dir` | (détecté) | Dossier `StarCitizen` si la détection automatique échoue |
| `https_port` | `8443` | Port de la page en HTTPS |
| `setup_port` | `8080` | Port de la page d'installation (HTTP, ne sert que le certificat et les explications) |
| `interval_ms` | `100` | Intervalle d'envoi des mises à jour aux appareils |
| `require_foreground` | `true` | N'envoyer des touches que si Star Citizen est au premier plan |
| `passphrase_sealed` | | Phrase secrète saisie à la main, chiffrée avec DPAPI (ne pas modifier) |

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
| `native` | Nom de l'action du jeu (voir `actions-du-jeu.json` pour celles que ton jeu accepte) |
| `keys` | Touches à simuler, par exemple `N`, `LAlt+N`, `RCtrl+F5` |
| `prefer` | `keys` pour toujours utiliser les touches même si l'action native existe |
| `mode` | `hold` : la touche reste enfoncée tant que le doigt est posé (10 s maximum) |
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

Types de widgets :

| Type | Affiche |
| --- | --- |
| `value` | Une valeur (`unit`, `digits`, `optional`) |
| `enum` | Une valeur d'énumération, traduite |
| `gauge` | Une jauge (`max`) |
| `indicator` | Un voyant vrai/faux |
| `shields` | Les faces de boucliers (`level` pour le niveau global) |
| `annunciators` | Le panneau d'alertes (`only` pour en garder une partie) |
| `power` | L'alimentation des systèmes |
| `weapons` | Les armes et leurs munitions |
| `countermeasures` | Leurres et bruit |
| `quantum` | L'état du voyage quantique |
| `location` | Système, planète, lieu |
| `contract` | Le contrat suivi |
| `events` | Les derniers événements (décollage, atterrissage...) |
| `link` | L'état de la connexion au jeu |
| `heading` | Un titre de section |
| `button` | Un bouton de `actions.json` ; `state_path` et `on` l'allument selon l'état du jeu |

`w` donne la largeur en colonnes (1 par défaut). La liste complète des chemins lisibles est dans le document « Données et actions par page ».
