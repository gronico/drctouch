# Protocole WebSocket

Adresse : `wss://<pc>:8443/ws`. Messages JSON texte, champ `t` pour le type.

## Appareil vers serveur

| `t` | Champs | Rôle |
| --- | --- | --- |
| `auth` | `token` | Obligatoire, premier message, dans les 5 s |
| `subscribe` | `paths` (préfixes), `page` | Choisit les données reçues. Rien n'est envoyé avant. À renvoyer à chaque changement de page. Le préfixe vide `""` veut dire tout l'état (page Diagnostic). |
| `press` | `button`, `id` | Appui sur un bouton |
| `release` | `button` | Doigt levé, ou appui terminé par la page : page changée ou masquée, liaison perdue (boutons `mode: hold` et protections). Renvoyé à la reconnexion pour les boutons protégés touchés avant la coupure. Sans lui, un appui long va à son terme. Sans effet si aucun appui n'est en cours |
| `confirm` | `token`, `id` | Second appui d'un bouton `protect: confirm` |
| `mode` | `name`, `on` | Allume ou éteint un automatisme du PC : `keepalive` (Keep Alive), `autoping` (ping radar toutes les 3 s). Demandes rapprochées : la dernière l'emporte |
| `audio` | `audio`, `id` | Réglage du son du PC (onglet Son), voir [Onglet Son](#onglet-son) |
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
| `mode` | `name`, `now` (heure du PC à l'envoi : la page en tire le temps qui reste, sans se fier à l'horloge de l'appareil), `state` (`on`, `next`, `last`, `result`, `retry` : le prochain geste est un nouvel essai après un refus ; `gesture` : bouton du dernier geste de Keep Alive) | État d'un automatisme, à la connexion puis à chaque changement |
| `audio` | `state` | État du son du PC, aux appareils qui affichent l'onglet Son (`subscribe` avec `page: "son"`) : à l'ouverture de l'onglet puis à chaque changement |
| `levels` | `levels` | Niveaux des vumètres de l'onglet Son, au plus à chaque envoi (`interval_ms`), quand ils changent |
| `memory` | `game` | Mémoire vive du jeu en octets (0 : inconnue), aux appareils qui affichent DIVERS (`subscribe` avec `page: "divers"`) : à l'ouverture de la page puis à chaque changement, mesurée toutes les 5 s au plus |
| `perf` | `first`, `kept`, `points` | Courbes de performance, aux appareils qui affichent DIVERS : tous les points gardés à l'ouverture de la page (`first` vrai : l'appareil oublie les siens), puis les nouveaux, un toutes les 2 s. `kept` : nombre de points à garder (300, soit 10 min). Un point : FPS du serveur, FPS du jeu, ping (ms), image la plus longue du serveur (ms) ; `null` = mesure inconnue |
| `pong` | `ts` | Réponse au `ping` |

`values` est un objet plat dont les clés sont des chemins pointés, par exemple `"vehicle.flight.instruments.speed": 53.2`.

### Partie `debug` du `hello`

Ce que la page Diagnostic affiche en plus de l'état :

| Champ | Contenu |
| --- | --- |
| `telemetry` | Tous les chemins que le jeu peut envoyer, d'après le schéma : `path`, `kind` (`bool`, `number`, `string`, `enum`, `list`), `optional`, `enum` (valeurs possibles), `item` (champs d'un élément de liste), `doc` (commentaire du schéma, en anglais) |
| `actions` | Toutes les actions natives connues (liste officielle de CIG, plus celles de la dernière liste reçue du jeu) : `name`, `category`, `holdable`, `button` (identifiant du bouton à utiliser dans `press`) |
| `game_actions` | Actions que le jeu proposait au moment de la connexion (`ListTriggerableActions`), vide si la liste n'était pas encore reçue |
| `modes` | Noms des automatismes du PC (`keepalive`, `autoping`) |

Les boutons ajoutés pour la page Diagnostic s'appellent `sdk:<action>` (par exemple `sdk:v_lights`) et figurent dans `buttons` comme les autres.

### Onglet Son

L'onglet Son s'abonne avec `page: "son"` et `paths: ["audio"]` : il ne reçoit du jeu que ce qui sert aux alertes, à la carte de saut quantique et aux bandeaux (`actor.state.location`, `actor.state.tracked_contract`, `actor.state.crime_stat`, `actor.state.uec_balance`), en plus des messages `audio` et `levels`. Le PC ne lit les niveaux et les lecteurs que tant qu'au moins un appareil affiche l'onglet.

`state` :

| Champ | Contenu |
| --- | --- |
| `available` | `false` si le son ne peut pas être réglé (autre système que Windows, service audio arrêté) ; `error` dit pourquoi |
| `outputs` | Sorties actives : `id`, `name` |
| `output` | Sortie par défaut : `id`, `name`, `volume` (0 à 1), `muted` ; `null` sans sortie |
| `input` | Micro par défaut, mêmes champs ; `null` sans micro |
| `apps` | Applications, dans l'ordre d'affichage : `id` (nom de l'exe en minuscules, `systeme` pour les sons système), `name`, `volume` (le plus fort de ses flux), `muted` (tous ses flux coupés), `active` (en lecture), `sessions` (nombre de flux), `pinned` (dans `audio_priority`), `icon` (icône disponible sur `GET /api/son/icone/<id>`, PNG 64 × 64), `media` (lecteur de l'application, absent si Windows ne sait pas la piloter) |

`media` : `title`, `artist`, `playing` (en lecture), `play`, `pause`, `next`, `previous` (actions acceptées en ce moment), `cover` (empreinte de la pochette, absente sans pochette ; image sur `GET /api/son/pochette/<id>?v=<cover>`).

`levels` : `output`, `input` et `apps` (par `id`), en pourcentage entier.

Commandes (`audio` envoyé par l'appareil) :

| Commande | Effet |
| --- | --- |
| `{"op":"volume","target":"output","value":0.5}` | Volume de la sortie par défaut (0 à 1, au centième) |
| `{"op":"volume","target":"input","value":0.8}` | Volume du micro |
| `{"op":"volume","target":"app","app":"discord","value":0.3}` | Volume de tous les flux d'une application |
| `{"op":"mute","target":"output","on":true}` | Muet (`output`, `input` ou `app` avec `app`) |
| `{"op":"device","device":"<id>"}` | Sortie par défaut de Windows (console, multimédia et communications) |
| `{"op":"media","app":"spotify","action":"next"}` | Action du lecteur d'une application : `play`, `pause`, `next` ou `previous` |

Le PC met les commandes en file et ne garde que la dernière de chaque sorte (volume de Discord, muet de la sortie…) : en faisant glisser un curseur, seule la dernière valeur compte, dans l'ordre d'arrivée. Les actions `media` ne sont pas regroupées : deux appuis sur « suivant » passent deux morceaux. Une commande illisible répond `result` avec `status: "ERROR"`. Un réglage refusé par Windows est noté dans le journal du PC ; l'état suivant montre la vraie valeur.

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
| `DEBOUNCED` | Appui trop rapproché du précédent : moins de 200 ms, ou la durée de frappe plus 20 ms pour un bouton « touches seulement » |
| `NOT_FOREGROUND` | Star Citizen n'est pas au premier plan |
| `WRONG_MODE` | Bouton à `only_mode` : le jeu n'est pas dans ce mode, ou son mode est inconnu ; ou le vaisseau a changé pendant une suite de frappes. Rien (de plus) n'est parti, voir `message` |
| `UNAVAILABLE` | Ni action native ni touche possible |
| `UNKNOWN_BUTTON` | Bouton absent de `actions.json` |
| `UNKNOWN_ACTION`, `MAP_INACTIVE`, `RATE_LIMITED`, `FILTERED`, `HOLD_NOT_ALLOWED`, `FAILED` | Refus du jeu |
| `ERROR` | Erreur, voir `message` |

## Profils de l'onglet Deck

`GET /api/deck` renvoie `deck.json` (voir [Configuration](configuration.md#deckjson--le-mode-deck)), compressé en gzip quand le navigateur l'accepte, avec un `ETag` (`304` si la page a déjà ce contenu). Même contrôle réseau que la page (adresse du PC). La page le demande au premier affichage de l'onglet Deck, puis s'abonne (`subscribe` avec `page: "deck"`) aux seuls préfixes que lisent les touches et les molettes de la page affichée, plus la place du joueur (`actor.state`, `vehicle.type`, altitude) et `game`. Les appuis sont des `press` / `release` ordinaires sur les boutons `sdk:<action>`.

## Appairage

`POST /api/pair` avec `{"code": "123456", "name": "iPad"}` (le code à 6 chiffres, ou le secret du QR code) renvoie `{"token": "…", "device": {…}}`.
