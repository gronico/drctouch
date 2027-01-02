# DRCTouch

DRCTouch transforme une tablette, un téléphone ou un autre PC en tableau de bord tactile pour **Star Citizen**. (Anciennement GroTouch.)

Un petit serveur tourne sur le PC de jeu. Il lit la télémétrie locale officielle du jeu ([SDK Star Citizen de CIG](https://developers.robertsspaceindustries.com/), service gRPC `sc.game.telemetry.v1`, environ 20 fois par seconde), l'envoie en direct à une page web, et transforme chaque bouton touché sur la page en action dans le jeu : action native du jeu quand elle existe, sinon frappe de touches simulée sur le PC.

- Un seul programme `DRCTouch.exe`, sans installation, sans dépendance.
- HTTPS dès le départ, avec une autorité de certification locale propre à ton PC.
- Plusieurs appareils en même temps, chacun sur sa page (pages du Deck, diagnostic, son). Un appareil lent ne ralentit jamais les autres.
- Onglet Son : le mélangeur de volume du PC sur la tablette (sortie, micro, volume et muet de chaque application, Star Citizen et Discord en premier, choix de la sortie, vumètres), avec le morceau en cours et les boutons de lecture des applications que Windows sait piloter (Spotify, Deezer, navigateurs…).
- Alertes du vaisseau en plein écran et à voix haute (missile, collision, dépressurisation, coque, boucliers), avec leurres, bruit et casque sous le doigt, carte de saut quantique.
- Liste blanche des boutons : la page n'envoie qu'un identifiant de bouton, jamais une touche ou une action libre.
- Protections : appui long ou double confirmation pour les actions dangereuses (autodestruction, éjection, extinction...).

## Démarrage rapide

1. Lance `DRCTouch.exe` sur le PC de jeu. Il se met dans la zone de notification (icône du blason, près de l'horloge), sans fenêtre ; la première fois, la page d'administration s'ouvre dans le navigateur du PC. Ensuite, clic droit sur l'icône : **Admin**, **Logs** (journal en direct), sous-menus **Tablettes** (appairer, connecter, copier l'adresse), **Ouvrir**, **Système** (démarrer avec Windows, prévenir quand le jeu se déconnecte, journal détaillé, redémarrer, mode démo, mise à jour) et **Quitter**, en mode sombre ou clair comme Windows (voir le [guide](docs/guide.md#menu-clic-droit)).
2. Si Windows demande l'autorisation du pare-feu, accepte pour les **réseaux privés** (ports 8080 et 8443).
3. Active la télémétrie dans le jeu : **Options › Comms, FOIP, VR & Head Tracking**, tout en bas, mets **Game Telemetry** et **Game Telemetry Actions** sur **Oui**. Laisse **Local Services Access** sur **Local Only** : DRCTouch tourne sur le même PC et n'a pas besoin d'autre chose. Tu peux aussi cliquer dans l'administration sur **Activer la télémétrie dans USER.cfg**, qui fait la même chose (avec une copie de sauvegarde). La phrase secrète est lue toute seule (USER.cfg puis profil du jeu), et relue si tu la régénères ; tu peux aussi la coller à la main.
4. Clique sur **Appairer un appareil**. Deux QR codes apparaissent. Sur la tablette, scanne le premier pour installer le certificat (une seule fois par appareil), puis le second pour appairer l'appareil (ou tape le code à 6 chiffres, valable 2 minutes).
5. C'est prêt. Le Deck s'ouvre et change de page selon ta place dans le jeu (la pastille **Jeu connecté** coupe ou rallume ce changement), ou tu choisis la page à la main.

Pour essayer sans le jeu : `DRCTouch.exe -fake` démarre un faux jeu intégré qui simule un vol.

## Options de la ligne de commande

| Option | Rôle |
| --- | --- |
| `-fake` | Faux jeu intégré, pour essayer ou faire une démo |
| `-data <dossier>` | Dossier de configuration (par défaut `%APPDATA%\DRCTouch`) |
| `-https :8443` | Adresse d'écoute HTTPS (sinon `config.json`) |
| `-setup :8080` | Adresse de la page d'installation en HTTP (sinon `config.json`) |
| `-no-browser` | Ne jamais ouvrir l'administration au démarrage (sinon : seulement au premier lancement, ou à chaque lancement sans icône de notification) |
| `-no-tray` | Pas d'icône dans la zone de notification (tests de bout en bout) |
| `-v` | Journal détaillé |
| `-version` | Afficher la version |
| `-check-deck` | Contrôler `deck.json` sans le modifier (à jour, remplacé au démarrage, ou gardé car modifié à la main), puis quitter |

## Fichiers dans `%APPDATA%\DRCTouch`

| Fichier | Contenu |
| --- | --- |
| `config.json` | Réglages (adresse du jeu, canal du jeu : LIVE par défaut, ports...) |
| `actions.json` | Les boutons autorisés et ce qu'ils font |
| `layout.json` | Les pages et leurs widgets |
| `deck.json` | Les modèles, pages et touches de l'onglet Deck (repris de StarDeck) |
| `devices.json` | Appareils appairés (jetons stockés hachés) et thème choisi sur chacun |
| `tls\ca.crt`, `tls\ca-key.bin` | Autorité de certification locale (clé chiffrée avec DPAPI) |
| `actions-du-jeu.json` | Actions natives que le jeu accepte, relues à chaque connexion |
| `journal-actions.jsonl` | Journal de toutes les actions déclenchées |
| `drctouch.log` | Journal du programme (aussi en direct dans **Logs**, menu de l'icône) |
| `icone.json` | Réglages du menu de l'icône (prévenir quand le jeu se déconnecte) |
| `proto\` | (facultatif) schéma `.proto` plus récent, voir [après un patch](docs/apres-un-patch.md) |

## Documentation

La documentation est intégrée à `DRCTouch.exe` et consultable dans le navigateur : `https://<adresse du PC>:8443/docs/` (aussi sur `http://localhost:8080/docs/` depuis le PC). Chaque page existe aussi en Markdown brut (`?format=md`) et dans le dossier `docs/`.

- [Guide d'utilisation](docs/guide.md)
- [Pages et boutons](docs/boutons-et-pages.md)
- [Architecture](docs/architecture.md)
- [Configuration des boutons et des pages](docs/configuration.md)
- [Sécurité et HTTPS](docs/securite.md)
- [Protocole WebSocket](docs/protocole.md)
- [Tests](docs/tests.md)
- [Après un patch de Star Citizen](docs/apres-un-patch.md)

## Compiler

Il faut Go 1.26 ou plus récent.

```sh
go test -race ./...
scripts/build.sh            # écrit dist/DRCTouch.exe, version lue dans VERSION
```

Sous Windows, `scripts\build.ps1` fait la même chose en PowerShell.

L'icône de l'exe (blason « Dark Red Crew » à la pieuvre, `assets/icone`) est liée par `go build` depuis `cmd/drctouch/rsrc_windows_amd64.syso`, committé : rien à installer. Pour la refaire après un changement de `blason-pieuvre.png`, `icone-pieuvre.png` ou `icone-pieuvre-petite.png` : `go run ./scripts/icone` (écrit aussi `assets/icone/drctouch.ico`, deux aperçus et les icônes du site web dans `internal/web/static`, dont le blason sans fond de la page). Installation des outils et commandes de test sur le PC : voir [Tests, en local sur le PC Windows](docs/tests.md#en-local-sur-le-pc-windows).

## Projet indépendant

DRCTouch est un projet indépendant, ni approuvé ni soutenu par Roberts Space Industries ou Cloud Imperium Games. Il utilise l'interface de télémétrie que CIG publie pour les applications compagnons et le matériel. Le schéma `.proto` intégré vient du SDK officiel 5.0.4, sous la licence « Star Citizen Developer Terms » (voir `internal/schema/proto/`). Les profils de l'onglet Deck (`deck.json`, produit par `scripts/import-stardeck.py`) sont adaptés du plugin open source Telemetry StarDeck de CIG (`cig-oss/sc-stardeck-plugin`, même licence), sans ses polices ; ses icônes (`internal/web/static/sc-icons/`, icônes de l'interface du jeu et emblème de StarDeck) sont © Cloud Imperium Games, sous leur propre licence (`sc-icons/LICENSE.md`), qui permet de les utiliser gratuitement dans un logiciel lié à Star Citizen ; DRCTouch n'est pas StarDeck et n'est pas affilié à ce projet. Les polices des thèmes de constructeurs (`internal/web/static/polices/`) sont des polices libres sous licence SIL Open Font License 1.1, chacune avec son texte de licence ; ce ne sont pas celles du jeu. Les données du jeu restent sur ton réseau local et ne sont envoyées nulle part ailleurs. Chaque action part d'un appui de ta part : DRCTouch ne déclenche jamais rien tout seul.

## Limites connues

- Les touches par défaut de `actions.json` correspondent aux raccourcis par défaut du jeu. Si tu as changé tes raccourcis, adapte `actions.json`.
- La simulation de touches n'agit que si Star Citizen est au premier plan (réglable avec `require_foreground`).
- Le jeu n'accepte en natif que les 193 actions de sa liste officielle, sans les actions de combat (tir, leurres...). Celles-ci passent par la simulation de touches. `actions-du-jeu.json` liste ce que ton jeu accepte réellement.
- Pas encore de découverte automatique (mDNS) : l'adresse est donnée par le QR code.

## Versions

Chaque modification fait l'objet d'un commit séparé, et chaque version livrée
augmente le numéro du fichier `VERSION`. Le commit de chaque version est
celui qui change `VERSION` (`git log -- VERSION`). Pour revenir en arrière :
`git checkout <commit> && scripts/build.sh`, ou `git revert <commit>`.
L'exe affiche sa version dans le journal (« DRCTouch démarre ») et avec
`DRCTouch.exe -version`.

### Faire une release

1. Incrémenter le numéro dans `VERSION` sur develop (commit seul
   « Version X.Y.Z »).
2. Pousser develop : la CI lance tous les tests puis construit l'exe. Avant
   de pousser, toujours ajouter les captures non commitées de
   `docs/captures`.
3. Fusionner develop dans main (`--no-ff`, « Release X.Y.Z : develop dans
   main ») et pousser main. main ne contient que les releases.
4. Attendre que le run CI du dernier commit de develop soit vert. La CI ne
   tourne pas sur main : vérifier que main a le même contenu
   (`git diff <commit develop> main` vide). Si un run échoue : ni tag ni
   release.
5. Synthétiser les commits depuis la release précédente
   (`git log --no-merges vA.B.C..main`) et rédiger :
   - le commentaire de la release : une phrase qui résume la version, utilisée
     aussi comme message du tag ;
   - le texte de la release (son « readme ») : la synthèse par thème, en
     français, du point de vue du joueur, sous les titres Nouveautés /
     Corrections / Autres, en puces courtes, sans lister les commits
     techniques un par un, suivie du lien des changements depuis la version
     précédente (`compare/vA.B.C...vX.Y.Z`).

   Si Nicolas donne un commentaire, c'est le sien qu'on utilise.
6. Créer le tag annoté `vX.Y.Z` sur main avec ce commentaire et le pousser.
   Puis créer la release GitHub « DRCTouch X.Y.Z » avec le `DRCTouch.exe` de
   l'artefact de ce run et le texte rédigé (`gh release create vX.Y.Z
   DRCTouch.exe --title "DRCTouch X.Y.Z" --notes-file notes.md --verify-tag`).
