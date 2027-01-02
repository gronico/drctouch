# Sécurité et HTTPS

DRCTouch peut appuyer sur des touches de ton PC. Il faut donc que seuls tes appareils puissent s'en servir.

## Les deux ports

| Port | Protocole | Ce qu'il sert |
| --- | --- | --- |
| 8080 | HTTP | Uniquement la page d'installation et le certificat `ca.crt`. Aucune donnée du jeu, aucune action. L'administration n'y répond que depuis le PC lui-même. |
| 8443 | HTTPS | La page DRCTouch, le WebSocket, l'appairage. |

## Le certificat

Au premier lancement, DRCTouch crée sa propre autorité de certification (valable 10 ans) et un certificat de serveur (397 jours, renouvelé tout seul, et recréé si l'adresse IP du PC change).

L'autorité porte des **contraintes de noms critiques** : elle ne peut signer que pour les adresses privées (`10.x`, `172.16-31.x`, `192.168.x`, `127.x`) et les noms en `.local` ou `localhost`. Même si sa clé était volée, elle ne pourrait pas servir à usurper un site Internet. La clé privée de l'autorité est chiffrée avec DPAPI dans `%APPDATA%\DRCTouch\tls`, et celle du serveur ne quitte pas la mémoire. DPAPI n'utilise qu'une clé d'application, l'entropie « DRCTouch v1 » : l'ancienne « GroTouch v1 » n'est plus lue (les secrets déjà enregistrés ont été rechiffrés avec la nouvelle).

L'empreinte SHA-256 du certificat est affichée sur la page d'installation et dans l'administration, pour vérifier que c'est bien le bon.

## L'appairage

1. L'administration (sur le PC seulement) crée un appairage : un code à 6 chiffres et un secret dans le QR code, valables 2 minutes, utilisables une seule fois.
2. L'appareil l'échange contre un jeton personnel, gardé dans son navigateur.
3. Le PC ne garde que l'empreinte SHA-256 du jeton (`devices.json`).
4. Après 5 codes faux en une minute, l'appairage est bloqué.

Tout appareil appairé peut déclencher des actions : n'appaire que les tiens. On peut révoquer un appareil dans l'administration ; il est déconnecté aussitôt. Un appareil appairé en lecture seule par une ancienne version a maintenant les boutons, comme les autres.

## Contrôles sur chaque requête

- Adresse de l'appareil : réseau privé uniquement.
- En-tête `Host` : uniquement les noms et adresses du PC.
- En-tête `Origin` : doit correspondre à `Host` (bloque les pages d'autres sites).
- WebSocket : le premier message doit être `auth` avec un jeton valide, dans les 5 secondes.
- Administration : depuis le PC lui-même (`localhost`), avec une clé aléatoire passée dans l'adresse ouverte au démarrage. La clé est gardée dans `%APPDATA%\DRCTouch\admin.key` (accessible à ta seule session Windows) pour qu'un onglet déjà ouvert marche encore après un redémarrage ou une mise à jour. Pour la changer, efface ce fichier et relance DRCTouch.
- En-têtes de sécurité : CSP stricte, pas d'iframe, pas de référent.
- La page n'insère jamais de texte venant du jeu en HTML (`textContent` seulement).

## Côté jeu

Le service du jeu n'est pas chiffré. Laisse **Local Services Access** sur **Local Only** : seul DRCTouch, sur le même PC, parle au jeu ; les tablettes passent par DRCTouch en HTTPS. Mettre **External** exposerait la phrase secrète et les actions à tout le réseau.

## Connexions sortantes

DRCTouch ne contacte que deux sites sur Internet : le site de RSI (`robertsspaceindustries.com`), pour trouver l'adresse du modèle 3D d'un vaisseau et lire la liste publique des vaisseaux (gardée une semaine), et le Star Citizen Wiki (`starcitizen.tools`), pour trouver, en secours, l'adresse de la page RSI du vaisseau. Le PC sait aussi y chercher l'image d'un vaisseau et ses données de jeu (API publique « bucket », sans clé ni compte, gardées une semaine), mais aucune page livrée ne le demande plus. Il envoie la classe et le nom du vaisseau, rien d'autre (ni phrase secrète, ni nom de joueur). Dans les requêtes au wiki, le nom du vaisseau est échappé (apostrophes, barres obliques inverses) et la classe filtrée ; une adresse de page RSI lue dans le wiki n'est acceptée que si elle est sur `robertsspaceindustries.com` sous `/pledge/ships/`. L'adresse de l'image renvoyée doit être en HTTPS, la réponse doit être une image JPEG, PNG ou WebP de moins de 8 Mo, et le nom de fichier vient de la classe du vaisseau filtrée (`A-Z`, `a-z`, `0-9`, `_`, `-`). Les tablettes ne contactent Internet que pour charger le modèle 3D, et seulement sur le site de RSI : la CSP n'autorise que `'self'`, `robertsspaceindustries.com` et `media.robertsspaceindustries.com` en `connect-src`, la requête part sans cookie ni référent, l'adresse doit finir en `.ctm` et le fichier peser moins de 40 Mo. Le décodage se fait dans un worker, avec le décodeur OpenCTM livré dans l'exe (`static/vendor/openctm`, licences MIT et zlib). L'image du vaisseau, elle, est servie par DRCTouch.

## Les actions

- Liste blanche : seuls les boutons de `actions.json` existent, plus un bouton `sdk:<action>` par action native connue pour la page Diagnostic (liste officielle de CIG et dernière liste reçue du jeu). La page envoie toujours un identifiant de bouton, jamais un nom d'action libre ni une touche. Les boutons `sdk:` ne font que l'action native, sans touches de secours. Ils reprennent la protection la plus forte d'un bouton d'`actions.json` qui fait la même action, et l'autodestruction, l'éjection, la sortie d'urgence, le largage de la cargaison, l'extinction et l'ouverture ou le déverrouillage des portes et des sas restent protégés même si `actions.json` ne le dit pas.
- Les protections (appui long, confirmation) sont vérifiées par le serveur, pas seulement par la page. Le jeton de confirmation est lié à l'appareil et expire en 5 s.
- Une touche maintenue est relâchée au bout de 10 s. Une connexion qui se ferme relâche les touches qu'elle tient ; un appareil révoqué relâche toutes les siennes. Si l'appareil s'est reconnecté et tient de nouveau le même bouton, la touche reste enfoncée et les 10 s repartent de ce nouvel appui.
- Par défaut, les touches ne partent que si Star Citizen est au premier plan.
- Un bouton à `only_mode` (missiles) ne part que si le dernier état reçu du jeu, vieux de 3 s au plus, est dans ce mode ; c'est le PC qui vérifie, avant chaque frappe.
- La phrase secrète du jeu saisie à la main est chiffrée avec DPAPI (liée à ta session Windows).
