# Protocole WebSocket

Adresse : `wss://<pc>:8443/ws`. Messages JSON texte, champ `t` pour le type.

## Appareil vers serveur

| `t` | Champs | Rôle |
| --- | --- | --- |
| `auth` | `token` | Obligatoire, premier message, dans les 5 s |
| `subscribe` | `paths` (préfixes), `page` | Choisit les données reçues. Rien n'est envoyé avant. À renvoyer à chaque changement de page. Le préfixe vide `""` veut dire tout l'état (onglet Debug). |
| `press` | `button`, `id` | Appui sur un bouton |
| `release` | `button` | Doigt levé (boutons `mode: hold` et protections par appui long) |
| `confirm` | `token`, `id` | Second appui d'un bouton `protect: confirm` |
| `mode` | `name`, `on` | Allume ou éteint un automatisme du PC : `keepalive` (Keep Alive), `autoping` (ping radar toutes les 3 s). Appareils avec boutons seulement |
| `ping` | `ts` | Mesure de latence, le serveur répond `pong` |
| `latency` | `ts` | Latence mesurée (ms), affichée dans l'administration |

## Serveur vers appareil

| `t` | Champs | Rôle |
| --- | --- | --- |
| `hello` | `version`, `device`, `buttons`, `layout`, `debug` | Juste après `auth` |
| `link` | `game`, `message` | État de la connexion au jeu : `connecting`, `connected`, `no_game`, `bad_secret`, `error` |
| `state` | `seq`, `time_ms`, `values` | État complet de la page, après chaque `subscribe` |
| `delta` | `seq`, `time_ms`, `values` | Changements depuis le dernier envoi ; `null` = chemin disparu |
| `event` | `event` | Événement dérivé (TAKEOFF, LANDING, GEAR_DEPLOYED, QUANTUM_ARRIVED, SHIELDS_DOWN...) |
| `result` | `id`, `button`, `status`, `via`, `message`, `token` | Résultat d'un appui |
| `mode` | `name`, `state` (`on`, `next`, `last`, `result`) | État d'un automatisme, à la connexion puis à chaque changement |
| `pong` | `ts` | Réponse au `ping` |

`values` est un objet plat dont les clés sont des chemins pointés, par exemple `"vehicle.flight.instruments.speed": 53.2`.

### Partie `debug` du `hello`

Ce que l'onglet Debug affiche en plus de l'état :

| Champ | Contenu |
| --- | --- |
| `telemetry` | Tous les chemins que le jeu peut envoyer, d'après le schéma : `path`, `kind` (`bool`, `number`, `string`, `enum`, `list`), `optional`, `enum` (valeurs possibles), `item` (champs d'un élément de liste), `doc` (commentaire du schéma, en anglais) |
| `actions` | Toutes les actions natives connues (liste officielle de CIG, plus celles de la dernière liste reçue du jeu) : `name`, `category`, `holdable`, `button` (identifiant du bouton à utiliser dans `press`) |
| `game_actions` | Actions que le jeu proposait au moment de la connexion (`ListTriggerableActions`), vide si la liste n'était pas encore reçue |
| `modes` | Noms des automatismes du PC (`keepalive`, `autoping`) |

Les boutons de l'onglet Debug s'appellent `sdk:<action>` (par exemple `sdk:v_lights`) et figurent dans `buttons` comme les autres.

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

## Profils de l'onglet Deck

`GET /api/deck` renvoie `deck.json` (voir [Configuration](configuration.md#deckjson--le-mode-deck)), compressé en gzip quand le navigateur l'accepte. Même contrôle réseau que la page (adresse du PC). La page le demande au premier affichage de l'onglet Deck, puis s'abonne (`subscribe` avec `page: "deck"`) aux seuls préfixes que lisent les touches et les molettes de la page affichée, plus la place du joueur (`actor.state`, `vehicle.type`, altitude) et `game`. Les appuis sont des `press` / `release` ordinaires sur les boutons `sdk:<action>`.

## Appairage

`POST /api/pair` avec `{"code": "123456", "name": "iPad"}` (le code à 6 chiffres, ou le secret du QR code) renvoie `{"token": "…", "device": {…}}`.
