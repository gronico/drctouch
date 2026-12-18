# Protocole WebSocket

Adresse : `wss://<pc>:8443/ws`. Messages JSON texte, champ `t` pour le type.

## Appareil vers serveur

| `t` | Champs | Rôle |
| --- | --- | --- |
| `auth` | `token` | Obligatoire, premier message, dans les 5 s |
| `subscribe` | `paths` (préfixes), `page` | Choisit les données reçues. Rien n'est envoyé avant. À renvoyer à chaque changement de page. |
| `press` | `button`, `id` | Appui sur un bouton |
| `release` | `button` | Doigt levé (boutons `mode: hold` et protections par appui long) |
| `confirm` | `token`, `id` | Second appui d'un bouton `protect: confirm` |
| `mode` | `name`, `on` | Allume ou éteint un automatisme du PC : `keepalive` (Keep Alive), `autoping` (ping radar toutes les 3 s). Appareils avec boutons seulement |
| `ping` | `ts` | Mesure de latence, le serveur répond `pong` |
| `latency` | `ts` | Latence mesurée (ms), affichée dans l'administration |

## Serveur vers appareil

| `t` | Champs | Rôle |
| --- | --- | --- |
| `hello` | `version`, `device`, `buttons`, `layout` | Juste après `auth` |
| `link` | `game`, `message` | État de la connexion au jeu : `connecting`, `connected`, `no_game`, `bad_secret`, `error` |
| `state` | `seq`, `time_ms`, `values` | État complet de la page, après chaque `subscribe` |
| `delta` | `seq`, `time_ms`, `values` | Changements depuis le dernier envoi ; `null` = chemin disparu |
| `event` | `event` | Événement dérivé (TAKEOFF, LANDING, GEAR_DEPLOYED, QUANTUM_ARRIVED, SHIELDS_DOWN...) |
| `result` | `id`, `button`, `status`, `via`, `message`, `token` | Résultat d'un appui |
| `mode` | `name`, `state` (`on`, `next`, `last`, `result`) | État d'un automatisme, à la connexion puis à chaque changement |
| `pong` | `ts` | Réponse au `ping` |

`values` est un objet plat dont les clés sont des chemins pointés, par exemple `"vehicle.flight.instruments.speed": 53.2`.

## Statuts de `result`

| Statut | Sens |
| --- | --- |
| `OK` | Action native acceptée par le jeu |
| `KEYS_SENT` | Touches envoyées |
| `HOLDING` | Appui long en cours (relâcher trop tôt annule) |
| `CANCELLED` | Relâché trop tôt |
| `CONFIRM_REQUIRED` | Renvoyer `confirm` avec `token` dans les 5 s |
| `CONFIRM_EXPIRED` | Confirmation trop tardive |
| `RELEASED` | Touche maintenue relâchée |
| `DEBOUNCED` | Appui trop rapproché du précédent (100 ms) |
| `NOT_ALLOWED` | Appareil en lecture seule |
| `NOT_FOREGROUND` | Star Citizen n'est pas au premier plan |
| `UNAVAILABLE` | Ni action native ni touche possible |
| `UNKNOWN_BUTTON` | Bouton absent de `actions.json` |
| `UNKNOWN_ACTION`, `MAP_INACTIVE`, `RATE_LIMITED`, `FILTERED`, `HOLD_NOT_ALLOWED`, `FAILED` | Refus du jeu |
| `ERROR` | Erreur, voir `message` |

## Appairage

`POST /api/pair` avec `{"code": "123456", "name": "iPad"}` (le code à 6 chiffres, ou le secret du QR code) renvoie `{"token": "…", "device": {…}}`.
