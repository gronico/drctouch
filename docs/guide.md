# Guide d'utilisation

## Ce qu'il te faut

- Le PC de jeu sous Windows, avec Star Citizen 5.0 ou plus récent.
- Une tablette, un téléphone ou un autre ordinateur, **sur le même réseau** (Wi-Fi ou câble) que le PC.
- `GroTouch.exe`. Il n'y a rien à installer : un seul fichier.

## 1. Activer la télémétrie dans le jeu

Dans Star Citizen : **Options › Comms, FOIP, VR & Head Tracking**, tout en bas de la liste.

| Option | Réglage | Pourquoi |
| --- | --- | --- |
| Game Telemetry | **Oui** | Le jeu envoie ses données à GroTouch |
| Game Telemetry Actions | **Oui** | GroTouch peut déclencher des actions natives (train, feux...) |
| Game Telemetry Debug Info | Au choix | Ajoute les FPS, le ping, etc. à la page Diagnostic |
| Local Services Access | **Local Only** | GroTouch tourne sur le même PC : inutile d'ouvrir le jeu au réseau |

Tu peux aussi laisser GroTouch le faire : dans l'administration, bouton **Activer la télémétrie dans USER.cfg** (une copie de sauvegarde de `USER.cfg` est faite avant). Il faut alors relancer le jeu.

La **phrase secrète** de la télémétrie est trouvée toute seule : GroTouch la lit dans `USER.cfg`, puis dans ton profil du jeu, sur la LIVE (la 5.0 est en LIVE ; voir [Canal du jeu](configuration.md#canal-du-jeu) pour jouer sur le PTU). Si tu cliques sur **Regenerate** dans le jeu, GroTouch récupère la nouvelle en quelques secondes. Tu peux aussi la copier avec le bouton **Game Telemetry Passphrase** du jeu et la coller dans l'administration.

## 2. Lancer GroTouch

Double-clique sur `GroTouch.exe`. Une fenêtre noire s'ouvre (le journal) et l'administration s'ouvre dans le navigateur du PC. Laisse la fenêtre ouverte pendant que tu joues ; pour arrêter GroTouch, ferme-la ou appuie sur Ctrl+C.

**Rouvrir l'administration** : sur le PC, la page d'accueil `http://localhost:8080` a un bouton **Ouvrir l'administration** (il n'apparaît que sur le PC). Tu peux aussi double-cliquer à nouveau sur `GroTouch.exe`. S'il tourne déjà, il ne se lance pas une deuxième fois, il rouvre juste l'administration dans le navigateur. Le message « clé d'administration absente » veut dire que l'onglet n'a pas la bonne clé : rouvre l'administration de cette façon.

La première fois, Windows demande peut-être l'autorisation du **pare-feu** : accepte pour les **réseaux privés**, sinon la tablette ne verra pas le PC.

Pour essayer sans le jeu, lance `GroTouch.exe -fake` depuis un terminal : un faux vol est simulé.

## 3. Ajouter une tablette

Dans l'administration, clique sur **Appareil avec boutons** (ou **Appareil en lecture seule** pour un écran qui affiche sans rien déclencher). Deux QR codes apparaissent.

1. **Premier QR code, une seule fois par appareil** : il ouvre la page d'installation du certificat. Suis les étapes pour ton appareil (iPad, Android ou PC). Le certificat permet le chiffrement HTTPS ; il ne vaut que pour ton réseau local.
2. **Second QR code** : il appaire l'appareil. Tu peux aussi taper le code à 6 chiffres sur la page GroTouch. Le code est valable 2 minutes et ne sert qu'une fois.

Sur iPad : **Partager › Sur l'écran d'accueil** pour ouvrir GroTouch en plein écran, comme une application.

Tu peux appairer autant d'appareils que tu veux. Chacun affiche la page de son choix : une tablette sur la page Vol, un téléphone sur la page Minage, sans que l'un gêne l'autre.

## 4. Utiliser les pages

Le **Deck** est l'affichage principal : c'est lui qui s'ouvre au démarrage. En haut, les onglets sont d'abord les pages du Deck (**PILOT**, **SHIP**, **WEP**, **IFCS**, **SELF**, **SOCIAL**, **MINE**, **SALV**, **SCAN**, selon le modèle choisi), puis **Vaisseau**, **Diagnostic** et **Debug**. Les anciennes pages Vol, Combat, Minage, Salvage, Personnage et Énergie ne sont plus affichées : le Deck les remplace (elles restent dans `layout.json`). À droite des onglets, quelques pastilles :

- **État du jeu** : vert « Jeu connecté » quand tout va bien. Voir plus bas pour les autres messages.
- **Latence**, en petit sous l'état du jeu : le temps d'aller-retour entre l'appareil et le PC.
- **⛶ Plein écran** : cache les barres du navigateur ; touche-le à nouveau pour en sortir. Il marche sur Android, sur PC et sur iPad **dans Safari**. Sur iPad et iPhone, ouvre GroTouch dans **Safari** : Chrome, Firefox et Edge pour iOS ne permettent pas le plein écran. Sur iPhone, même Safari ne le permet pas pour une page : GroTouch te propose alors d'installer son icône (**Partager › Sur l'écran d'accueil** dans Safari), qui l'ouvre sans barre. Ouvert ainsi, le bouton disparaît, puisqu'il ne sert plus.
- **Numéro de version** (par exemple **v0.8.0**), tout à droite : la version de GroTouch qui tourne sur le PC. Touche-le pour ouvrir cette aide.

Les boutons qui ont un état (Train, G-safe, Découplé, Feux...) sont des **check boutons**, comme sur l'écran Configuration du cockpit : leur nom à gauche, un **interrupteur** à droite. Interrupteur allumé, curseur à droite : le système est actif dans le jeu (train sorti, G-safe actif...) ; éteint, curseur à gauche. Touche le bouton pour basculer, l'interrupteur suit ce que dit le jeu. Les autres boutons (Prêt au vol, Demande ATC...) font une action à chaque appui. Un bouton **grisé** correspond à un système absent de ton vaisseau. Un ⌨ sur un bouton indique que l'action est passée par le clavier du PC plutôt que directement par le jeu.

Les valeurs passent en **orange** ou en **rouge** quand elles deviennent préoccupantes (carburant, santé, oxygène, température), avec les seuils du jeu.

Le changement de page selon ton mode dans le jeu (pilote, à pied, minage, salvage, scan) se fait avec le bouton **Auto** du Deck (voir plus bas).

Le détail de chaque page est dans [pages et boutons](boutons-et-pages.md).

## Page Vol

Cette page n'est plus affichée : les pages **PILOT** et **IFCS** du Deck la remplacent. Elle montrait ceci.

Les mesures de vol sont réunies par blocs, en haut de la page :

- **Propulsion** : la **vitesse** et la réserve de **boost**.
- **Altitudes** : l'**altitude** et l'**altitude radar** (hauteur au-dessus du sol), côte à côte ; « — » dans l'espace.
- **Instruments de vol** : le **cap** (en degrés), la **vitesse verticale** (m/s, négative quand tu descends) et le **G** subi, côte à côte.
- **Carburant** : l'**hydrogène** et le carburant **quantique**.
- **Défense** : les **boucliers** (une case par face) et la **coque**.

Sur un téléphone debout, chaque bloc prend toute la largeur, avec deux mesures par ligne.

## Page Énergie

Cette page n'est plus affichée : la page **SHIP** du Deck a les commandes d'énergie. Elle montrait ceci.

Le jeu dit seulement si chaque système est alimenté, pas son niveau : il n'y a donc pas de jauge, le bouton **ON / OFF** de chaque colonne s'allume quand le système est alimenté. Les boutons plus et moins passent par le clavier (F5 armes, F6 moteurs, F7 boucliers, Alt pour baisser) ; MAX et MIN maintiennent la touche, **Répartition égale** envoie F8, et F9 et F10 règlent la puissance totale. Le quantique, le radar, le support vital et les refroidisseurs ne peuvent pas être allumés ou éteints depuis une application : le bandeau du haut montre seulement leur état.

Sous le panneau, trois zones regroupent les autres boutons utiles pour l'énergie : **Allumage** (Prêt au vol), **Quantique** (Mode quantique, Saut quantique) et **Radar** (Mode scan, Ping radar). Pour allumer ou éteindre tout le vaisseau, c'est le gros bouton éclair du bloc Vaisseau.

## Onglet Deck

![Onglet Deck, Stream Deck XL, page PILOT](captures/deck-xl-tablette.png)

Le **Deck**, affichage principal, transforme l'appareil en Stream Deck, avec les profils de **StarDeck**, le plugin Stream Deck officiel de CIG ([article de présentation](https://robertsspaceindustries.com/en/comm-link/transmission/21500-Introducing-Telemetry-StarDeck), [code source](https://github.com/cig-oss/sc-stardeck-plugin)). Pas besoin de Stream Deck ni du logiciel d'Elgato : tout se passe dans la page, avec la même liaison que les autres onglets.

**Le modèle.** La liste en haut à gauche choisit le Stream Deck à reproduire : MK.2 (5×3), XL (8×4), + (4×2 et 4 molettes), + XL (9×4 et 6 molettes), Mini (3×2), Neo (4×2), Galleon 100 SD, Virtual et Mobile. Au premier affichage, GroTouch prend le plus grand qui tient sur l'écran avec des touches lisibles (+ XL sur une tablette couchée, MK.2 sur un téléphone). Le choix est gardé par appareil.

**Les pages.** Comme StarDeck : **PILOT** (vol), **SHIP** (vaisseau), **WEP** (armes du vaisseau), **IFCS** (contrôle de vol), **SELF** (à pied), **SOCIAL** (radio, émotes, casque VR), **MINE**, **SALV** et **SCAN**. Seuls le XL et le + XL ont WEP et IFCS ; le Stream Deck + a PILOT, SELF, MINE, SALV et SCAN. Les touches de la première colonne (XL, + XL) et les onglets en haut de l'écran changent de page ; un onglet du Deck ramène aussi au Deck depuis Vaisseau, Diagnostic ou Debug. Une touche **dossier** (émotes de la page SOCIAL : SIGNAL, HAPPY, HOSTILE, MOOD) ouvre une sous-page ; sa touche en haut à gauche ramène à la page parente.

![Dossier SIGNAL de la page SOCIAL](captures/deck-dossier-tablette.png)

**Le changement de page automatique** (bouton **Auto** du Deck, allumé par défaut) suit la place du personnage, avec les règles de StarDeck :

- siège pilote : PILOT (dans l'atmosphère comme dans l'espace) ;
- siège d'équipage : SHIP ; siège d'artilleur : WEP, ou SHIP sur un modèle sans WEP ;
- à pied ou en EVA : SELF ;
- en mode minage, salvage ou scan (pilote ou équipage) : MINE, SALV ou SCAN.

Un changement n'est retenu qu'après 1 seconde (3 secondes pour un passage atmosphère ↔ espace), pour ne pas sauter de page à chaque hésitation. Une page ouverte à la main reste affichée jusqu'au prochain changement de place ; la ligne d'état sous les boutons l'indique (« page choisie à la main »). Bouton **Auto** éteint : la page ne change plus toute seule. Le bouton **Auto** de la barre du haut (mode opérateur pour les autres pages) ne fait jamais quitter l'onglet Deck.

![Passage automatique sur MINE en mode minage](captures/deck-mine-tablette.png)

**Les touches.** Elles reprennent les types de StarDeck :

| Touche | Ce qu'elle montre | Ce que fait un appui |
| --- | --- | --- |
| Action (rond bleu) | Le nom de l'action et sa catégorie | Déclenche l'action du jeu |
| Interrupteur | Un système et son état : ON, OFF, DÉPLOIE / RENTRE (train), N/I (pas installé sur ce vaisseau) | Bascule le système |
| Jauge | Une valeur : nombre, barre (pleine ou en segments), anneau, arc de voyants ou courbe ; orange puis rouge aux seuils de CIG (carburant bas, santé basse…) | Rien, sauf la jauge G du XL (remise à zéro du G max) |
| Voyant | Un voyant d'alerte du vaisseau : éteint, vert (normal), orange (mineur), rouge (majeur), clignotant | Rien |
| BOOST | La réserve de boost (segments), la sortie quand il est engagé, rouge clignotant s'il est critique | Rien |
| Instrument de vol | Vitesse (km/h comme le HUD du jeu), cap, altitude, altitude radar, vitesse verticale, densité de l'atmosphère, G | Rien |
| MODE | Le mode maître (NAV ou SCM) | Passe de NAV à SCM et inversement |
| OP MODE | Le mode opérateur (FLIGHT, GUNS, MINE, SALV, SCAN, QT…) | Mode suivant |
| QUANTUM | L'état du moteur quantique (OFF, READY, ALIGN avec l'avancement, TRAVEL avec le temps restant) | Engage ou désengage le saut |
| CRIMESTAT, MISSION, LOCATION | Niveau de recherche et nom du pilote ; contrat suivi (objectifs faits / total, temps restant) ; lieu et système | Rien |
| GAME | La liaison et l'état du jeu (IN GAME, MENU, LOADING, OFFLINE, STALE), avec les FPS quand le jeu les envoie | Rien |
| Page, dossier, retour | Le nom de la page (soulignée quand elle est affichée) | Change de page sur cet appareil |

**Les molettes** (Stream Deck + et + XL). Sous les touches, chaque molette a sa bande tactile et ses onglets : **PILOTE** (PILOT, LAW, SEAT), **NAVIGATION** (LOC, QT), **MISSION** (MSN, OBJ), **INSTRUMENTS** (ALL, HDG, SPD, ALT, ATM, G), **JEU** (STATE, PERF, LOAD, NET) et **VAISSEAU** (ALL, DEF, FUEL, ARMS). Les flèches ◀ ▶ « tournent » la molette (onglet précédent ou suivant) ; toucher un onglet ou glisser le doigt sur la bande fait de même. Appuyer au centre de la molette NAVIGATION passe en mode quantique ; celui de la molette INSTRUMENTS remet à zéro le G max.

![Stream Deck + avec ses quatre molettes](captures/deck-plus-tablette.png)

**Les états du Deck**, comme sur StarDeck :

- **OFFLINE** : le jeu n'est pas joignable ; les touches sont grisées.
- **STALE** : la liaison est là mais le jeu n'a rien envoyé depuis 5 secondes ; les touches gardent leur dernière valeur, grisées.
- **Teinte rouge** : le personnage est mort. Elle disparaît à la réapparition (ou au bout de 30 secondes).

Les commandes dangereuses (éjection, sortie de siège, autodestruction, larguer la cargaison…) demandent un appui long ou une confirmation, comme partout dans GroTouch. Sur un appareil en **lecture seule**, les touches montrent tout mais n'agissent pas ; les touches de page restent utilisables.

![Onglet Deck sur un téléphone en lecture seule](captures/deck-telephone.png)

Différences avec le plugin d'Elgato : pas d'icônes ni de police de CIG (leur licence ne permet pas de les reprendre), pas de réglages touche par touche (couleurs, polices) dans la page, et la touche Santé de la page SELF ne tape plus la touche `V` (GroTouch n'envoie que des boutons de sa liste). Les profils se changent dans `deck.json` (voir [Configuration](configuration.md#deckjson--le-mode-deck)).

## Onglet Debug

![Onglet Debug sur une tablette](captures/debug-tablette.png)

Le dernier onglet, **Debug**, montre en vrac tout ce que GroTouch sait afficher ou déclencher, pour choisir ensuite où ranger chaque élément dans les autres pages. Il est toujours là, même si tu as modifié `layout.json`.

- **Liaison et appareil** : état du jeu, latence, version, nombre de valeurs reçues, d'actions proposées par le jeu, de boutons.
- **Automatismes du PC** : Keep Alive et ping radar automatique, avec leur état.
- **Télémétrie** : les 173 valeurs que le jeu peut envoyer, reçues ou non. Pour chacune : son chemin (par exemple `vehicle.flight.instruments.speed`), sa valeur brute, son type, les valeurs possibles, les **pages qui l'affichent déjà** et l'explication de CIG (en anglais). « absent » veut dire que le jeu n'envoie pas la valeur parce qu'elle vaut zéro ou faux ; « inconnu », qu'une valeur facultative n'est pas encore connue. Les chemins en **jaune** ne sont sur aucune page. Une ligne s'éclaire brièvement quand sa valeur change.
- **Boutons GroTouch** : tous les boutons de `actions.json`, en deux listes : ceux qui ont une action du jeu, et les **raccourcis clavier simulés** (touches seulement). Sous chaque bouton : son identifiant, son action, ses touches, sa protection et les pages où il est placé.
- **Actions du jeu (SDK officiel)** : un bouton par action native connue (193 dans la liste de CIG), rangées par catégorie. Sous chacune : si le jeu la propose en ce moment, si elle est maintenable, et si un bouton GroTouch la fait déjà. Une action en pointillés n'est pas proposée par le jeu en ce moment (pas de vaisseau, mauvais siège, menu…) : elle répondra « Action indisponible ». **Relire la liste du jeu** reconnecte l'appareil pour mettre cette liste à jour une fois le jeu lancé.
- **Journal** des événements.

En haut, le champ **Filtrer** garde seulement ce qui contient le texte tapé (nom, chemin, valeur, page…), et **Seulement les valeurs reçues** cache les valeurs que le jeu n'envoie pas.

Les boutons de l'onglet Debug agissent vraiment dans le jeu. Les commandes dangereuses (autodestruction, éjection, larguer la cargaison, tout éteindre, ouvrir ou déverrouiller les portes…) gardent leur appui long ou leur confirmation. Les actions du jeu de cet onglet passent seulement par le jeu, jamais par le clavier.

Quand un patch ajoute des actions, elles apparaissent dans l'onglet Debug au démarrage suivant de GroTouch (il garde la dernière liste du jeu dans `actions-du-jeu.json`).

## Ping radar automatique

Le bouton **Ping radar** était sur les pages Vol et Énergie, qui ne sont plus affichées : le ping automatique s'allume et s'éteint maintenant depuis la zone **Automatismes du PC** de l'onglet Debug. Un appui court sur **Ping radar** envoie un ping. Un **appui long** (0,7 s, la barre se remplit) lance le **ping automatique** : le PC envoie un ping toutes les 3 secondes, et tous les boutons Ping radar pulsent pour le montrer, sur toutes les tablettes. Un nouvel appui long l'arrête ; il s'arrête aussi quand GroTouch s'arrête.

## Page Personnage

Cette page n'est plus affichée : la page **SELF** du Deck la remplace. Elle montrait ceci.

- **Santé, oxygène, faim et soif** sont des jauges rondes de 0 à 100 %. Elles passent en orange puis en rouge quand la santé ou l'oxygène baissent (50, 25 et 10 %), et sous 40 et 20 % pour la faim et la soif.
- **Corps** regroupe la température du corps et le rythme cardiaque.
- **Environnement** regroupe la température extérieure, les radiations, la pression, la gravité et l'air respirable. Chaque ligne se colore seule quand une valeur devient dangereuse.
- **Pilote** regroupe le nom, le solde, le CrimeStat et le contrat suivi.
- **Position** montre le lieu et si tu es en zone d'armistice. Elle prend la moitié de la hauteur, avec **Communication** juste en dessous : parler à la radio et parler à proximité (maintenir le doigt).
- **Keep Alive** tient sur une seule colonne (voir plus bas).
- **Interface** : MobiGlas, carte stellaire et lampe, sur une ligne.
- **Interactions** : tous les gestes du personnage dans une même zone (accroupi, visière, casque, recentrer la tête et les émotes).

## Keep Alive (page Personnage)

La page Personnage n'étant plus affichée, Keep Alive s'allume et s'éteint depuis la zone **Automatismes du PC** de l'onglet Debug. Le petit bouton **Keep Alive** évite que le jeu se mette en pause ou en veille pendant une longue attente. Tant qu'il est allumé, GroTouch fait un geste toutes les **2 à 3 minutes, au hasard** : allumer puis éteindre la lampe (T), s'accroupir puis se relever (C), ou les deux dans un ordre au hasard, avec des pauses variables entre les appuis. Arrêté, il affiche en dessous : « Active la lampe et accroupis le personnage au hasard toutes les 2 à 3 minutes. » Un premier geste part dès que tu l'allumes, et la carte affiche le temps avant le suivant. C'est le PC qui le fait : la tablette peut se mettre en veille, ça continue. Touche-le à nouveau pour l'arrêter ; il s'arrête aussi quand GroTouch s'arrête.

Les touches ne partent que si Star Citizen est au premier plan ; sinon la carte affiche « dernier geste : Star Citizen n'est pas au premier plan ». Si tu as changé les touches de la lampe ou de l'accroupissement dans le jeu, change `flashlight` et `crouch` dans `actions.json`.

## Modèle 3D et image du vaisseau

La page **Vaisseau** montre le **modèle 3D officiel** du vaisseau que tu pilotes, en hologramme qui tourne, celui de la vue holographique du site de RSI. Fais-le pivoter avec le doigt ; il reprend sa rotation tout seul au bout de 3 secondes. GroTouch trouve l'adresse du modèle sur le site de RSI (gardée dans `vaisseaux\auto\<classe>.rsi.json`) et la tablette charge le modèle directement depuis le site de RSI à chaque affichage : il n'est jamais copié sur le PC. Il faut donc qu'Internet marche sur la tablette.

**À chaque changement de vaisseau, c'est le modèle 3D qui est cherché en premier.** Pour trouver le bon, GroTouch compare la classe donnée par le jeu (par exemple `DRAK_Clipper`, `ANVL_Hornet_F7C_Mk2`) aux noms de la liste officielle de RSI, en tenant compte des façons différentes de les écrire : « Mk2 » et « Mk II », « F7CM » et « F7C-M », « AlphaWolf » et « Alpha Wolf », les anciens noms de série (« Starlifter » pour « Hercules »), les variantes (« Reliant » pour « Reliant Kore »). Si le vaisseau n'est pas dans la liste de RSI, GroTouch lit l'adresse de sa page RSI dans son article du Star Citizen Wiki.

L'image fixe n'est qu'un secours : elle ne s'affiche que si RSI n'a vraiment pas de modèle 3D pour ce vaisseau, ou en attendant que le site de RSI réponde. Dans ce cas, la 3D est redemandée au bout de 35 secondes, 2 minutes puis 10 minutes, et remplace l'image dès qu'elle arrive.

Si RSI n'a pas de modèle pour ce vaisseau, ou si la tablette ne peut pas l'afficher, la page montre donc une image à la place. Pour l'image, le jeu ne donne que le nom ; GroTouch cherche alors l'image principale de sa page sur le [Star Citizen Wiki](https://starcitizen.tools) (site communautaire), la télécharge une fois et la garde sur le PC. Les fois suivantes, elle s'affiche tout de suite, même sans Internet. Le nom de la page d'origine est écrit sous l'image.

Les images sont rangées dans `%APPDATA%\GroTouch\vaisseaux\auto\`, sous le nom de classe du vaisseau (par exemple `RSI_Aurora_MR.jpg`).

**L'image ne correspond pas, ou tu en préfères une autre ?** Mets ton image (JPG, PNG ou WebP) dans `%APPDATA%\GroTouch\vaisseaux\` sous le même nom de classe, par exemple `vaisseaux\RSI_Aurora_MR.png` : elle passe avant celle du wiki. Pour relancer la recherche sur le wiki, efface les fichiers de ce vaisseau dans `auto\`.

Si rien n'est trouvé, la carte affiche « Pas d'image » ; GroTouch réessaie au bout de 10 minutes.

## Caractéristiques du vaisseau

![Page Vaisseau sur une tablette](captures/vaisseau-tablette.png)

À côté du modèle 3D, la case **Modèle** affiche la fiche officielle du vaisseau piloté, tirée du site de RSI : constructeur, rôle, taille, dimensions, masse, équipage, soute, vitesses SCM et maximale, armes, tourelles et lance-missiles par taille (par exemple « 3 × S3 »), et statut. GroTouch récupère la liste des vaisseaux de RSI une fois par semaine et la garde sur le PC (`vaisseaux\rsi-vaisseaux-2.json`) : la fiche s'affiche ensuite même sans Internet. Ce sont les chiffres publiés par RSI, pas ceux de ton équipement en jeu.

Sous la fiche RSI, la case affiche les **données de jeu** du vaisseau, tirées des fichiers du jeu par le [Star Citizen Wiki](https://starcitizen.tools) :

| Zone | Ce qui est affiché |
| --- | --- |
| Défense | Points de vie de la coque et des boucliers, résistance de la coque par type de dégâts (en % évités : « 25 % phys. » = la coque ne prend que 75 % des dégâts physiques), déflexion physique et énergie |
| Armement | DPS des armes du pilote, DPS des tourelles, dégâts de tous les missiles |
| Mobilité | Temps de 0 à la vitesse maximale, vitesses de tangage, lacet et roulis (°/s) |
| Voyage | Vitesse quantique (Mm/s), portée quantique (Gm), temps de préparation du saut, réservoirs d'hydrogène et de carburant quantique (SCU) |
| Signatures | Signatures électromagnétique (EM), infrarouge (IR) et de section (CS) |

Ces données sont celles de l'équipement d'origine du vaisseau. GroTouch les demande une fois au wiki et les garde une semaine sur le PC (`vaisseaux\auto\<classe>.combat.json`) ; sans Internet, il affiche les dernières connues. Une ligne n'apparaît que si le wiki la publie. La mention en bas de la case renvoie vers la page du wiki.

## Un bouton, pas de voyant en double

Quand un bouton bascule existe (portes, verrous des portes, feux, vision nocturne, vaisseau on/off, modes), c'est lui qui montre l'état : il est allumé quand c'est activé. Il n'y a donc plus de case « oui / non » à côté, ni de boutons séparés « allumer », « éteindre », « fermer » ou « verrouiller » qui faisaient la même chose. Les sas extérieurs gardent deux boutons, **Verrouiller les sas** et **Déverrouiller les sas** (ce dernier en appui long), parce que le jeu ne donne pas leur état.

## Portrait ou paysage

La mise en page suit toute seule la rotation du téléphone ou de la tablette, sans réglage :

- **Téléphone debout** : l'état du jeu est en haut, les onglets passent sur leur propre ligne en dessous et défilent du doigt ; l'onglet ouvert reste toujours visible. Le Deck prend un modèle plus petit (MK.2, Neo ou Mini) pour garder des touches lisibles.
- **Téléphone couché** : la barre du haut et les cartes sont plus compactes pour laisser la place au contenu .
- **Tablette debout** : le modèle 3D du vaisseau est plus haut pour profiter de l'écran.
- **Tablette couchée** : disposition habituelle.

Si la page ne tourne pas, vérifie que le verrouillage de rotation de l'appareil est coupé.

## Boutons protégés

Les commandes dangereuses ont une bordure rouge.

- **Appui long** (éjection, tout éteindre, ouvrir les portes...) : garde le doigt posé jusqu'à ce que la barre se remplisse. Lever le doigt avant annule.
- **Double confirmation** (autodestruction, larguer la cargaison) : un premier appui, puis **Confirmer** dans les 5 secondes.

## Actions natives et touches simulées

GroTouch préfère toujours l'action **native** : le jeu la reçoit directement, même si sa fenêtre n'est pas au premier plan, et quels que soient tes raccourcis.

Quand le jeu ne propose pas l'action (les actions de combat, comme les leurres, ne sont pas ouvertes aux applications), GroTouch **simule la touche** sur le clavier du PC. Deux conditions :

- Star Citizen doit être la fenêtre au premier plan, sinon le bouton répond « Star Citizen n'est pas au premier plan ».
- La touche doit correspondre à tes raccourcis. Les touches livrées sont celles par défaut du jeu ; si tu as changé les tiens, adapte `actions.json` (voir [configuration](configuration.md)).

## Messages d'état

| Message | Signification | Que faire |
| --- | --- | --- |
| Jeu connecté | Tout va bien | |
| Jeu absent | Le jeu n'est pas lancé, ou la télémétrie est coupée | Lancer le jeu, mettre **Game Telemetry** sur **Oui** |
| Télémétrie à activer dans le jeu | Le jeu n'a pas encore de phrase secrète | Mettre **Game Telemetry** sur **Oui** : le jeu en crée une |
| Phrase secrète refusée | Elle a été régénérée ou mal saisie | Attendre quelques secondes, ou coller la nouvelle dans l'administration |
| Trop d'essais | Le jeu bloque une seconde après plusieurs refus | Rien, ça repart tout seul |
| Flux figé | Le jeu n'envoie plus rien | Rien, GroTouch se reconnecte |
| PC injoignable | La tablette ne voit plus le PC | Vérifier le Wi-Fi, que GroTouch tourne, le pare-feu |

Messages après un appui :

| Message | Signification |
| --- | --- |
| Trop rapide | Le jeu refuse la même action deux fois en moins de 200 ms |
| Pas disponible ici | L'action n'a pas de sens dans la situation actuelle |
| Refusé par le jeu | Le jeu bloque les actions (menu ouvert, cinématique) |
| Star Citizen n'est pas au premier plan | Touche simulée impossible : remettre le jeu au premier plan |
| Appareil en lecture seule | Cet appareil n'a pas le droit de déclencher des actions |

## Gérer les appareils

Dans l'administration, la liste **Appareils appairés** montre chaque appareil, sa page actuelle et sa latence. Tu peux le passer en lecture seule ou le **révoquer** : il est déconnecté tout de suite et devra être appairé à nouveau.

## Questions fréquentes

**La tablette affiche une alerte de sécurité.** Le certificat n'est pas installé, ou pas activé (sur iPad, il faut aussi l'activer dans **Réglages › Général › Informations › Réglages des certificats**). Refais l'étape du premier QR code.

**L'adresse du PC a changé.** GroTouch s'en rend compte et refait son certificat de serveur. Scanne à nouveau le QR code d'appairage pour avoir la bonne adresse ; inutile de réinstaller le certificat.

**Un bouton ne fait rien dans le jeu.** Regarde le message qui s'affiche. S'il passe par les touches (⌨), vérifie tes raccourcis. Le fichier `journal-actions.jsonl` du dossier `%APPDATA%\GroTouch` garde une trace de chaque action.

**Où sont mes réglages ?** Dans `%APPDATA%\GroTouch` (tape-le dans la barre d'adresse de l'explorateur Windows).
