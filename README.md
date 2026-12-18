# GroTouch

GroTouch transforme une tablette, un téléphone ou un autre PC en tableau de bord tactile pour **Star Citizen**.

Un petit serveur tourne sur le PC de jeu. Il lit la télémétrie locale du jeu (gRPC, environ 20 fois par seconde), l'envoie en direct à une page web, et transforme chaque bouton touché sur la page en action dans le jeu : action native du jeu quand elle existe, sinon frappe de touches simulée sur le PC.

- Un seul programme `GroTouch.exe`, sans installation, sans dépendance.
- HTTPS dès le départ, avec une autorité de certification locale propre à ton PC.
- Plusieurs appareils en même temps, chacun sur sa page (vol, combat, minage, salvage, personnage, vaisseau, diagnostic). Un appareil lent ne ralentit jamais les autres.
- Liste blanche des boutons : la page n'envoie qu'un identifiant de bouton, jamais une touche ou une action libre.
- Protections : appui long ou double confirmation pour les actions dangereuses (autodestruction, éjection, extinction...).

## Démarrage rapide

1. Lance `GroTouch.exe` sur le PC de jeu. La page d'administration s'ouvre dans le navigateur du PC.
2. Si Windows demande l'autorisation du pare-feu, accepte pour les **réseaux privés** (ports 8080 et 8443).
3. Dans l'administration, clique sur **Activer la télémétrie dans USER.cfg** : GroTouch ajoute les deux lignes nécessaires (une copie de sauvegarde est faite avant). Relance le jeu s'il tournait. La phrase secrète est lue toute seule dans ton profil ; tu peux aussi la saisir à la main.
4. Clique sur **Appareil avec boutons** (ou **lecture seule**). Deux QR codes apparaissent. Sur la tablette, scanne le premier pour installer le certificat (une seule fois par appareil), puis le second pour appairer l'appareil (ou tape le code à 6 chiffres, valable 2 minutes).
5. C'est prêt. La page suit automatiquement le mode opérateur du jeu (bouton **Auto**), ou tu choisis la page à la main.

Pour essayer sans le jeu : `GroTouch.exe -fake` démarre un faux jeu intégré qui simule un vol.

## Options de la ligne de commande

| Option | Rôle |
| --- | --- |
| `-fake` | Faux jeu intégré, pour essayer ou faire une démo |
| `-data <dossier>` | Dossier de configuration (par défaut `%APPDATA%\GroTouch`) |
| `-https :8443` | Adresse d'écoute HTTPS (sinon `config.json`) |
| `-setup :8080` | Adresse de la page d'installation en HTTP (sinon `config.json`) |
| `-no-browser` | Ne pas ouvrir l'administration au démarrage |
| `-v` | Journal détaillé |
| `-version` | Afficher la version |

## Fichiers dans `%APPDATA%\GroTouch`

| Fichier | Contenu |
| --- | --- |
| `config.json` | Réglages (adresse du jeu, canal LIVE/PTU, ports...) |
| `actions.json` | Les boutons autorisés et ce qu'ils font |
| `layout.json` | Les pages et leurs widgets |
| `devices.json` | Appareils appairés (jetons stockés hachés) |
| `tls\ca.crt`, `tls\ca-key.bin` | Autorité de certification locale (clé chiffrée avec DPAPI) |
| `actions-du-jeu.json` | Actions natives que le jeu accepte, relues à chaque connexion |
| `journal-actions.jsonl` | Journal de toutes les actions déclenchées |
| `grotouch.log` | Journal du programme |
| `proto\` | (facultatif) schéma `.proto` plus récent, voir [après un patch](docs/apres-un-patch.md) |

## Documentation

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
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -X grotouch/internal/app.Version=0.1.0" -o dist/GroTouch.exe ./cmd/grotouch
```

## Limites connues

- Les touches par défaut de `actions.json` correspondent aux raccourcis par défaut du jeu. Si tu as changé tes raccourcis, adapte `actions.json`.
- La simulation de touches n'agit que si Star Citizen est au premier plan (réglable avec `require_foreground`).
- Une partie des actions natives de la 5.0 n'a pas encore de nom connu : `actions-du-jeu.json` liste celles que ton jeu accepte réellement.
- Pas encore d'icône dans la zone de notification ni de découverte automatique (mDNS) : l'adresse est donnée par le QR code.
