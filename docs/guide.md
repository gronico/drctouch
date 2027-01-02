# Guide d'utilisation

## Ce qu'il te faut

- Le PC de jeu sous Windows, avec Star Citizen 5.0 ou plus récent.
- Une tablette, un téléphone ou un autre ordinateur, **sur le même réseau** (Wi-Fi ou câble) que le PC.
- `DRCTouch.exe`. Il n'y a rien à installer : un seul fichier.

## 1. Activer la télémétrie dans le jeu

Dans Star Citizen : **Options › Comms, FOIP, VR & Head Tracking**, tout en bas de la liste.

| Option | Réglage | Pourquoi |
| --- | --- | --- |
| Game Telemetry | **Oui** | Le jeu envoie ses données à DRCTouch |
| Game Telemetry Actions | **Oui** | DRCTouch peut déclencher des actions natives (train, feux...) |
| Game Telemetry Debug Info | Au choix | Remplit la zone **Performances et serveur** de la page Diagnostic (FPS, ping, serveur…) |
| Local Services Access | **Local Only** | DRCTouch tourne sur le même PC : inutile d'ouvrir le jeu au réseau |

Tu peux aussi laisser DRCTouch le faire : dans l'administration, bouton **Activer la télémétrie dans USER.cfg** (une copie de sauvegarde de `USER.cfg` est faite avant). Il faut alors relancer le jeu.

La **phrase secrète** de la télémétrie est trouvée toute seule : DRCTouch la lit dans `USER.cfg`, puis dans ton profil du jeu, sur la LIVE (la 5.0 est en LIVE ; voir [Canal du jeu](configuration.md#canal-du-jeu) pour jouer sur le PTU). Si tu cliques sur **Regenerate** dans le jeu, DRCTouch récupère la nouvelle en quelques secondes. Tu peux aussi la copier avec le bouton **Game Telemetry Passphrase** du jeu et la coller dans l'administration.

## 2. Lancer DRCTouch

Double-clique sur `DRCTouch.exe`. Aucune fenêtre ne s'ouvre : DRCTouch se met dans la **zone de notification**, près de l'horloge, avec l'icône Dark Red Crew, une pieuvre rouge (si tu ne la vois pas, clique sur la petite flèche ^ à gauche des icônes). Une notification « DRCTouch est lancé » le confirme. La toute première fois seulement, l'administration s'ouvre aussi dans le navigateur du PC.

### Menu clic droit

Clic droit sur l'icône :

| Entrée | Rôle |
| --- | --- |
| *DRCTouch 0.6.0 · Jeu connecté* | Ligne d'état grisée : version et liaison avec le jeu (« Jeu connecté » ou « Jeu non détecté »), à jour en direct. Le survol de l'icône affiche la même chose |
| *2 tablettes connectées* | Deuxième ligne grisée : appareils connectés en ce moment (tablettes, téléphones) |
| **Admin** | Ouvre l'administration dans le navigateur (`http://localhost:8080/admin`). C'est l'entrée en gras : un double-clic sur l'icône fait pareil |
| **Logs** | Ouvre la fenêtre du journal en direct (voir plus bas) |
| **Tablettes › Appairer un appareil…** | Ouvre l'administration avec les QR codes d'appairage déjà affichés |
| **Tablettes › Connecter une tablette** | Page d'installation (`http://localhost:8080`) avec l'adresse à taper sur la tablette et le certificat |
| **Tablettes › Copier l'adresse de la tablette** | Met l'adresse de la page tactile (`https://<adresse du PC>:8443/`) dans le presse-papiers, pour l'envoyer à un téléphone ou la taper ailleurs |
| **Ouvrir › Deck sur ce PC** | Ouvre la page tactile sur le PC (`https://localhost:8443`). Le navigateur du PC n'a pas le certificat : il affiche un avertissement, et le PC doit être appairé comme une tablette |
| **Ouvrir › Dossier des données** | Ouvre `%APPDATA%\DRCTouch` dans l'Explorateur (réglages, journaux) |
| **Ouvrir › Journal des actions** | Ouvre `journal-actions.jsonl` dans le Bloc-notes : chaque action déclenchée, par quel appareil, avec quel résultat |
| **Ouvrir › Aide** | Cette documentation (`http://localhost:8080/docs/`) |
| **Système › Démarrer avec Windows** | Case à cocher : DRCTouch se lance tout seul à l'ouverture de ta session Windows (dans l'icône, sans ouvrir le navigateur). Décoche pour arrêter. On le voit aussi dans le Gestionnaire des tâches, onglet Applications de démarrage |
| **Système › Prévenir quand le jeu se déconnecte** | Case à cocher (coupée au départ) : une notification Windows quand le jeu, connecté, ne l'est plus (jeu quitté, plantage, télémétrie coupée). Gardée d'un lancement à l'autre (`icone.json`) |
| **Système › Journal détaillé** | Case à cocher : ajoute au journal les messages de diagnostic (comme l'option `-v`), tout de suite, jusqu'au prochain redémarrage |
| **Système › Redémarrer DRCTouch** | Arrête puis relance DRCTouch proprement (après une modification de `config.json`, par exemple). Les tablettes se reconnectent toutes seules |
| **Système › Redémarrer en mode démo (faux jeu)** | Relance DRCTouch avec le faux jeu intégré (option `-fake`) pour montrer DRCTouch sans Star Citizen. En mode démo, l'entrée devient **Redémarrer en mode normal (vrai jeu)** |
| **Système › Rechercher une mise à jour** | Compare la version avec la dernière release publiée sur GitHub (`gronico/drctouch`) ; si elle est plus récente, sa page s'ouvre dans le navigateur (notes et `DRCTouch.exe`). Seulement quand tu cliques : DRCTouch ne contacte jamais GitHub tout seul |
| **Quitter** | Arrête DRCTouch |

Le menu et la fenêtre Logs suivent le **mode sombre ou clair** de Windows (Paramètres › Personnalisation › Couleurs › Choisir le mode d'application par défaut), et changent tout de suite quand tu le changes. Sur un Windows 10 antérieur à la version 1903, le menu reste clair.

**Logs** ouvre une fenêtre qui affiche le journal de DRCTouch et se met à jour à chaque nouvelle ligne (les 2 000 dernières lignes). On peut y sélectionner et copier du texte. Le même journal est écrit dans `%APPDATA%\DRCTouch\drctouch.log`.

![Fenêtre Logs : journal de DRCTouch en direct](captures/logs-fenetre.png)

Si DRCTouch ne peut pas démarrer (port déjà pris, autorité de certification illisible…), une boîte de message Windows affiche l'erreur et le chemin du journal. S'il s'arrête tout seul, la cause est écrite à la fin de `drctouch.log` (ligne « panic: » ou « plantage rattrapé »).

**Rouvrir l'administration** : double-clic sur l'icône, ou **Admin** dans son menu. Sur le PC, la page d'accueil `http://localhost:8080` a aussi un bouton **Ouvrir l'administration** (il n'apparaît que sur le PC). Tu peux aussi double-cliquer à nouveau sur `DRCTouch.exe`. S'il tourne déjà, il ne se lance pas une deuxième fois, il rouvre juste l'administration dans le navigateur. Le message « clé d'administration absente » veut dire que l'onglet n'a pas la bonne clé : rouvre l'administration de cette façon.

La première fois, Windows demande peut-être l'autorisation du **pare-feu** : accepte pour les **réseaux privés**, sinon la tablette ne verra pas le PC.

Pour essayer sans le jeu, lance `DRCTouch.exe -fake` depuis un terminal : un faux vol est simulé. Le terminal rend la main tout de suite : DRCTouch est dans la zone de notification, son journal dans **Logs**.

## 3. Ajouter une tablette

Dans l'administration, clique sur **Appairer un appareil**. Deux QR codes apparaissent.

1. **Premier QR code, une seule fois par appareil** : il ouvre la page d'installation du certificat. Suis les étapes pour ton appareil (iPad, Android ou PC). Le certificat permet le chiffrement HTTPS ; il ne vaut que pour ton réseau local.
2. **Second QR code** : il appaire l'appareil. Tu peux aussi taper le code à 6 chiffres sur la page DRCTouch. Le code est valable 2 minutes et ne sert qu'une fois.

Sur iPad : **Partager › Sur l'écran d'accueil** pour ouvrir DRCTouch en plein écran, comme une application. Son icône est le blason **Dark Red Crew** à la pieuvre, comme l'onglet du navigateur et l'exe sur le PC.

**Écran toujours allumé** : tant que la page DRCTouch est affichée, la tablette ne se met pas en veille. Si elle s'éteint quand même, touche une fois la page après l'avoir ouverte : Safari n'autorise souvent ce maintien qu'après un premier toucher, et DRCTouch le redemande à chaque toucher. Le maintien s'arrête quand tu changes d'application ou que tu verrouilles l'iPad, et reprend au retour sur la page.

Tu peux appairer autant d'appareils que tu veux. Chacun affiche la page de son choix : une tablette sur la page PILOTE du Deck, un téléphone sur la page DIVERS, sans que l'un gêne l'autre.

## 4. Utiliser les pages

Le **Deck** est l'affichage principal : c'est lui qui s'ouvre au démarrage. Sur une tablette couchée ou un PC, les onglets sont dans un **rail à gauche** ; sur un téléphone ou une tablette debout, dans une **barre en bas**, sous les pouces. Ce sont d'abord les pages du Deck (**PILOTE**, **BORD**, **À PIED**, **DIVERS**), puis **Diagnostic** (que **DEBUG**, sur DIVERS, peut cacher), et **Son** en dernier. L'onglet de la page affichée est en rouge sombre. À côté des onglets, toujours à la même place quelle que soit la page :

- **État du jeu**, en haut du rail ou dans la barre : « Jeu connecté » avec un voyant vert quand tout va bien (le voyant change de forme et de couleur sinon : carré orange, losange rouge). Voir plus bas pour les autres messages. **Touche-le pour couper le changement automatique d'interface** (les pages du Deck ne changent plus toutes seules ; c'est le seul réglage de ce changement automatique) ; il affiche alors « auto coupé » en dessous, avec un bord en pointillé. Touche-le à nouveau pour le rallumer. Le réglage est gardé par l'appareil.
- **Latence**, en petit sous l'état du jeu : le temps d'aller-retour entre l'appareil et le PC.
- **⛶ Plein écran** : cache les barres du navigateur ; touche-le à nouveau pour en sortir. Il marche sur Android, sur PC et sur iPad **dans Safari**. Sur iPad et iPhone, ouvre DRCTouch dans **Safari** : Chrome, Firefox et Edge pour iOS ne permettent pas le plein écran. Sur iPhone, même Safari ne le permet pas pour une page : DRCTouch te propose alors d'installer son icône (**Partager › Sur l'écran d'accueil** dans Safari), qui l'ouvre sans barre. Ouvert ainsi, le bouton disparaît, puisqu'il ne sert plus.

Le numéro de version est dans la page **Diagnostic**, sous le journal. Cette aide s'ouvre aussi par `https://<adresse du PC>:8443/docs/`.

Un ⌨ sur un bouton de la page Diagnostic indique que l'action est passée par le clavier du PC plutôt que directement par le jeu. Un bouton **grisé** correspond à un système absent de ton vaisseau.

Une valeur est en blanc cassé tant que tout va bien. Le vert, l'orange et le rouge vif ne servent qu'aux états ; le rouge sombre, celui du blason, n'en est pas un : il montre la page ouverte et les titres. Les valeurs passent en **orange** ou en **rouge** quand elles deviennent préoccupantes (carburant, santé, oxygène, température), avec les seuils du jeu ; ceux de la faim, de la soif, de l'oxygène et de l'intoxication sont propres à DRCTouch ([la page À PIED](#onglet-deck)).

Le changement de page selon ta place dans le jeu (pilote, équipage, tourelle, à pied) est automatique ; on le coupe en touchant la pastille **Jeu connecté** (voir plus bas).

Le détail de chaque page est dans [pages et boutons](boutons-et-pages.md).

### Alertes sur tout l'écran et à voix haute

Quelle que soit la page ouverte, l'écran passe au rouge avec le nom du danger, et l'appareil le dit à voix haute :

| Alerte | Quand | Durée |
| --- | --- | --- |
| **MISSILE** | Le jeu signale un missile en approche | Tant qu'il approche ; redite toutes les 6 secondes |
| **COLLISION** | Alerte de proximité majeure, train rentré (en te posant, train sorti, elle se tait) | Tant qu'elle dure |
| **DÉPRESSURISATION** | L'air n'est pas respirable et ton oxygène chute : tu n'as pas ton casque ; à pied comme à bord | Jusqu'à ce que l'oxygène remonte ; redite toutes les 6 secondes |
| **COQUE CRITIQUE** | Coque à 25 % ou moins | 4 secondes, puis à nouveau après une réparation |
| **BOUCLIERS TOMBÉS** | Les boucliers étaient levés et tombent à zéro | 4 secondes |

Une seule alerte à la fois, la plus grave. Pendant COLLISION, COQUE CRITIQUE et BOUCLIERS TOMBÉS, les touches sous le rouge marchent toujours.

Deux alertes ont leurs boutons, au milieu de l'écran :

- **MISSILE** : **LEURRE** et **BRUIT**, avec ce qu'il t'en reste. Ils restent là après un appui, pour en lancer d'autres ; à zéro, le bouton s'éteint.
- **DÉPRESSURISATION** : ton oxygène, et **METTRE LE CASQUE**. Après un appui, **CASQUE DEMANDÉ** pendant 5 secondes : un second appui court n'envoie rien, car il l'enlèverait. Un **appui long** (0,7 seconde, LONG : FORCE) envoie **Alt+H** au clavier du PC, même pendant CASQUE DEMANDÉ. Si le jeu refuse l'appui (Star Citizen n'est pas au premier plan, par exemple) ou si rien ne répond, le bouton remarche et l'alerte reste.

Touche l'écran à côté des boutons pour fermer l'alerte, écran et voix. Elle revient au prochain missile ou à la prochaine chute d'oxygène. Ce toucher n'appuie pas sur la touche qui est dessous.

**Le casque est deviné.** Le jeu ne dit pas s'il est porté : DRCTouch regarde l'oxygène de ton sang, là où l'air n'est pas respirable. S'il tient, le casque est là ; s'il perd 3 points en moins de 30 secondes, il manque. L'alerte peut donc arriver avec un peu de retard. Et si ton oxygène baisse casque mis (réserve vide, par exemple), elle se trompe : METTRE LE CASQUE l'enlèverait, et l'appui long aussi si Alt+H est une bascule dans le jeu. Vérifie avant d'appuyer.

Les réglages sont dans un bloc en haut de l'onglet **DIVERS**, pour chaque appareil : les interrupteurs **ALERTE** (l'écran rouge) et **VOIX**, et la touche **ESSAYER**, qui montre l'alerte MISSILE (ses boutons n'envoient alors rien au jeu). ALERTE coupée, il n'y a ni rouge ni boutons. Avec plusieurs appareils allumés, coupe la voix sur tous sauf un. La voix est celle de l'appareil ; sur iPad et iPhone, elle marche après un premier toucher de la page. Si ton navigateur ne sait pas parler, VOIX est grisée.

### Couleurs de ton vaisseau

Toute la page prend l'allure du cockpit de ton vaisseau : couleurs, formes, **police**, et le logo de la marque avec son nom en haut de PILOTE sur une tablette (Vanduul n'a que son nom ; chez Esperia, il est déjà dans le logo). À pied, ou sans marque connue, c'est le thème **DRC** : noir et gris, la pieuvre rouge, onglet ouvert rouge sombre, valeurs blanc cassé et tout ce qui est allumé en orange. Dans chaque thème, ce qui **se lit** (écrans) et ce qui **se touche** (commandes) ont deux allures différentes.

À bord d'un **Anvil** : écrans et touches vert d'eau, valeurs sombres sur une plaque claire, onglet ouvert et titres en bandeau clair, cadre lumineux autour de la page. À surveiller, un voyant passe au **jaune sur fond sombre**.

À bord d'un **Aegis** : bleu nuit finement ligné, un coin coupé, noms des touches dans une languette bleu canard, valeurs et jauges blanches. À surveiller, un voyant devient **crème à cadre jaune**.

À bord d'un **Argo** : panneaux gris-vert à trame fine, touches sombres à trait jaune et coin coupé, valeurs, jauges et onglet ouvert jaunes, filets orange. Le jaune y est normal : à surveiller, un voyant devient **orange plein**.

À bord d'un **Consolidated Outland** : gris bleuté dans un cadre de métal clair, touches sombres à trait turquoise, valeurs vert-jaune, jauges et onglet ouvert turquoise. À surveiller, un voyant devient **blanc à cadre clair**.

À bord d'un **Drake** : vieil écran ambré à lignes de balayage, police de terminal, commandes qui rougeoient, état quantique entre chevrons. À surveiller, un voyant devient **crème plein**.

À bord d'un **Kruger** : noir épuré, traits ivoire arrondis, valeurs turquoise et voyants **ronds**. À surveiller, un voyant devient **jaune plein**.

À bord d'un **Mirai** : indigo profond, coins coupés, noms roses, valeurs bleu ciel, onglet ouvert magenta, jauges et voyants penchés. À surveiller, un voyant devient **jaune plein**.

À bord d'un **Origin** : bordeaux très sombre, touches bleu ardoise à trait bleu glacé, textes et jauges blancs. À surveiller, un voyant devient **crème à cadre jaune**.

À bord d'un **RSI** : écrans gris ardoise, touches gris violacé aux quatre coins coupés, noms sombres sur une étiquette blanche, jauges et états allumés dorés. Les mesures ont des **zéros de tête** grisés (« 0068 »), pour le décor. À surveiller, un voyant devient **orange foncé à cadre jaune**.

À bord d'un **Banu** : brun-rouge, touches rouges à trait jaune citron, valeurs, jauges et onglet ouvert jaune citron, voyants en **hexagones**. À surveiller, un voyant devient **rouge orangé** ; grave, il est **rose vif**.

À bord d'un **Gatac** : violets et lavande, touches en hexagone, états allumés cyan clair, voyants penchés à bout clair. À surveiller, un voyant passe au **jaune-orange sur fond brun**.

À bord d'un **Crusader** : écrans ardoise, touches bleu vif, noms en italique, valeurs et jauges bleu très clair. À surveiller, un voyant devient **jaune plein**.

À bord d'un **MISC** : gris-brun, touches brun doré avec une barre crème à gauche, valeurs, jauges et états allumés turquoise. À surveiller, un voyant devient **jaune plein**.

À bord d'un **Esperia** : rouge sur noir quadrillé, coins vifs, valeurs blanches. À surveiller, un voyant devient **jaune plein** ; grave, il est **blanc cerné de rouge**.

Au volant d'un **Greycat** : noir et kaki, touches à trait jaune-orangé et coins coupés, valeurs blanches, jauges crantées jaune pâle, voyants gris acier. À surveiller, un voyant devient **jaune-orangé plein**.

À bord d'un **Aopoa** : noir bleuté, traits blancs fins à coins coupés, valeurs blanches, jauges, états allumés et voyants turquoise. À surveiller, un voyant devient **jaune plein**.

À bord d'un **Vanduul** : rouge profond, touches en griffe (deux coins très arrondis), nervures sur les côtés, valeurs blanc chaud, jauges orange. Voyants à surveiller et graves : comme un Esperia. Une réplique construite par Esperia garde le thème Esperia.

Au volant d'un **Tumbril** : touches vert olive, écrans bronze doré, valeurs ivoire, jauges et états allumés ivoire doré. À surveiller, un voyant devient **ocre plein**.

Rien ne change de place, de taille ni de nom. Un voyant grave est rouge vif (sauf exceptions ci-dessus), une valeur grave est sur une plaque rouge et le ping automatique est cerné d'orange. Sur le Deck, les touches dangereuses sont hachurées de rouge dans tous les thèmes ; ailleurs, les boutons dangereux sont hachurés de rouge, ou de **jaune** chez Banu, Esperia et Vanduul, dont le décor est déjà rouge. Les onglets de test gardent leurs rubans rouges.

**Les touches de chaque marque.** Tout ce qui se presse sans interrupteur (CARTE, HÉLER, AMARRAGE, LAMPE, les tourelles, les touches du mode, les émotes et, sur Mobile, les touches à voyant) est une grande touche de cockpit à la marque du thème : sombre au repos, avec l'icône et le nom dessus ; elle s'enfonce et s'allume tant que ton doigt est posé. Elle est en aluminium clair chez Origin, en hexagone chez Gatac, à pans coupés chez Aopoa, penchée chez Mirai et déchiquetée chez Vanduul. Une touche dangereuse est la même, en rouge hachuré. Après un appui, un liseré dit la réponse du jeu.

**Les interrupteurs de chaque marque** (Tablette). Sur PILOTE et BORD, chaque thème a son interrupteur. Un **levier** se lève pour allumer et se baisse pour éteindre ; un **basculeur** ou un **curseur** va de gauche à droite ; les autres sont des touches qui s'éclairent. Allumé, le voyant est vif et porte le mot ON ; éteint, il est sombre avec OFF. En mouvement (le train qui sort), l'interrupteur est déjà dans la position demandée et son voyant clignote. Grisé avec « - - - », le jeu ne donne pas l'état. Un réglage de vol que le vaisseau n'a pas s'affiche OFF aussi : le jeu ne le distingue pas d'un réglage coupé.

| Thème | Son interrupteur |
| --- | --- |
| DRC | Levier en forme de garde d'épée, voyant orange en écu |
| Anvil | Levier vertical chromé, voyant vert d'eau |
| Aegis | Basculeur horizontal, moitié rose vif allumée |
| Argo | Basculeur horizontal entre quatre équerres claires, moitié orange allumée |
| Consolidated Outland | Palette bleue verticale sur une plaque d'aluminium, voyant turquoise |
| Drake | Levier vertical de laiton, voyant ambré |
| Kruger | Boule noire, entourée d'un arc lumineux quand elle est allumée |
| Mirai | Touche inclinée, turquoise entre deux traits magenta |
| Origin | Bouton hexagonal en aluminium, cerclé de bleu |
| RSI | Touche octogonale, orange clair entre des repères jaunes |
| Banu | Pastille orange sur une dalle de verre |
| Gatac | Hexagone gravé, violet entre deux chevrons |
| Crusader | Levier vertical noir dans un anneau, voyant bleu ciel |
| MISC | Touche jaune à double contour |
| Esperia | Touche rouge entre deux arcs |
| Greycat | Curseur horizontal jaune, sur une plaque kaki vissée |
| Aopoa | Sphère à facettes turquoise |
| Vanduul | Orbe rouge entre deux côtes d'os |
| Tumbril | Levier vertical cranté, voyant jaune pâle |

Les polices sont intégrées à DRCTouch : rien n'est téléchargé d'Internet. Ce ne sont pas celles du jeu, mais des polices libres qui leur ressemblent.

**Choisir le thème.** Au milieu du bandeau du bas, un bouton montre le thème : « Auto · Drake » en automatique, « Drake » si tu l'as choisi (une pastille de couleur sur un petit téléphone debout). Touche-le pour ouvrir la liste :

- **Auto** suit la marque de ton vaisseau : la page change dès que tu prends place, et revient au thème par défaut environ deux secondes après que tu as quitté le vaisseau. Si tu passes d'un vaisseau à un autre, le changement est immédiat.
- **DRC** ou une **marque** reste affiché, quel que soit ton vaisseau, à pied aussi.
- L'**étoile** d'une ligne en fait le thème **par défaut** : celui qu'Auto affiche à pied, hors du jeu ou quand la marque du vaisseau n'est pas reconnue. D'origine, c'est DRC.

Le choix et l'étoile sont **enregistrés sur le PC**, pour chaque appareil : ils restent après une mise à jour, un redémarrage de DRCTouch ou un nettoyage du navigateur. Si tu appaires de nouveau un appareil, donne-lui le **même nom** pour retrouver son thème. Supprimer l'appareil dans la page d'administration efface aussi son thème, sauf si un autre appareil du même nom le garde. Un choix fait pendant que le PC est injoignable est envoyé à la reconnexion.

Touche à côté du panneau pour le fermer sans rien changer. Ces réglages sont propres à chaque appareil. Anvil, Aegis, Argo, Consolidated Outland, Drake, Kruger, Mirai, Origin, RSI, Banu, Gatac, Crusader, MISC, Esperia, Greycat, Aopoa, Vanduul et Tumbril ont leur thème pour l'instant.

![Choix du thème, sur une tablette](captures/theme-panneau-tablette.png)

![Choix du thème, sur un téléphone](captures/theme-panneau-telephone.png)

![Page PILOTE à bord d'un Anvil](captures/anvil-pilote-tablette.png)

![Page BORD à bord d'un Anvil](captures/anvil-bord-tablette.png)

![Page PILOTE à bord d'un Anvil, sur un téléphone](captures/anvil-pilote-telephone.png)

![Page PILOTE à bord d'un Aegis](captures/aegis-pilote-tablette.png)

![Page BORD à bord d'un Aegis](captures/aegis-bord-tablette.png)

![Page PILOTE à bord d'un Aegis, sur un téléphone](captures/aegis-pilote-telephone.png)

![Page PILOTE à bord d'un Argo](captures/argo-pilote-tablette.png)

![Page BORD à bord d'un Argo](captures/argo-bord-tablette.png)

![Page PILOTE à bord d'un Argo, sur un téléphone](captures/argo-pilote-telephone.png)

![Page PILOTE à bord d'un Consolidated Outland](captures/consolidated-pilote-tablette.png)

![Page BORD à bord d'un Consolidated Outland](captures/consolidated-bord-tablette.png)

![Page PILOTE à bord d'un Consolidated Outland, sur un téléphone](captures/consolidated-pilote-telephone.png)

![Page PILOTE à bord d'un Drake](captures/drake-pilote-tablette.png)

![Page BORD à bord d'un Drake](captures/drake-bord-tablette.png)

![Page PILOTE à bord d'un Drake, sur un téléphone](captures/drake-pilote-telephone.png)

![Page PILOTE à bord d'un Kruger](captures/kruger-pilote-tablette.png)

![Page BORD à bord d'un Kruger](captures/kruger-bord-tablette.png)

![Page PILOTE à bord d'un Kruger, sur un téléphone](captures/kruger-pilote-telephone.png)

![Page PILOTE à bord d'un Mirai](captures/mirai-pilote-tablette.png)

![Page BORD à bord d'un Mirai](captures/mirai-bord-tablette.png)

![Page PILOTE à bord d'un Mirai, sur un téléphone](captures/mirai-pilote-telephone.png)

![Page PILOTE à bord d'un Origin](captures/origin-pilote-tablette.png)

![Page BORD à bord d'un Origin](captures/origin-bord-tablette.png)

![Page PILOTE à bord d'un Origin, sur un téléphone](captures/origin-pilote-telephone.png)

![Page PILOTE à bord d'un RSI](captures/rsi-pilote-tablette.png)

![Page BORD à bord d'un RSI](captures/rsi-bord-tablette.png)

![Page PILOTE à bord d'un RSI, sur un téléphone](captures/rsi-pilote-telephone.png)

![Page PILOTE à bord d'un Banu](captures/banu-pilote-tablette.png)

![Page BORD à bord d'un Banu](captures/banu-bord-tablette.png)

![Page PILOTE à bord d'un Banu, sur un téléphone](captures/banu-pilote-telephone.png)

![Page PILOTE à bord d'un Gatac](captures/gatac-pilote-tablette.png)

![Page BORD à bord d'un Gatac](captures/gatac-bord-tablette.png)

![Page PILOTE à bord d'un Gatac, sur un téléphone](captures/gatac-pilote-telephone.png)

![Page PILOTE à bord d'un Crusader](captures/crusader-pilote-tablette.png)

![Page BORD à bord d'un Crusader](captures/crusader-bord-tablette.png)

![Page PILOTE à bord d'un Crusader, sur un téléphone](captures/crusader-pilote-telephone.png)

![Page PILOTE à bord d'un MISC](captures/misc-pilote-tablette.png)

![Page BORD à bord d'un MISC](captures/misc-bord-tablette.png)

![Page PILOTE à bord d'un MISC, sur un téléphone](captures/misc-pilote-telephone.png)

![Page PILOTE à bord d'un Esperia](captures/esperia-pilote-tablette.png)

![Page BORD à bord d'un Esperia](captures/esperia-bord-tablette.png)

![Page PILOTE à bord d'un Esperia, sur un téléphone](captures/esperia-pilote-telephone.png)

![Page PILOTE au volant d'un Greycat](captures/greycat-pilote-tablette.png)

![Page BORD au volant d'un Greycat](captures/greycat-bord-tablette.png)

![Page PILOTE au volant d'un Greycat, sur un téléphone](captures/greycat-pilote-telephone.png)

![Page PILOTE à bord d'un Aopoa](captures/aopoa-pilote-tablette.png)

![Page BORD à bord d'un Aopoa](captures/aopoa-bord-tablette.png)

![Page PILOTE à bord d'un Aopoa, sur un téléphone](captures/aopoa-pilote-telephone.png)

![Page PILOTE à bord d'un Vanduul](captures/vanduul-pilote-tablette.png)

![Page BORD à bord d'un Vanduul](captures/vanduul-bord-tablette.png)

![Page PILOTE à bord d'un Vanduul, sur un téléphone](captures/vanduul-pilote-telephone.png)

![Page PILOTE au volant d'un Tumbril](captures/tumbril-pilote-tablette.png)

![Page BORD au volant d'un Tumbril](captures/tumbril-bord-tablette.png)

![Page PILOTE au volant d'un Tumbril, sur un téléphone](captures/tumbril-pilote-telephone.png)

Les autres captures de cette aide montrent le thème DRC.

### Bandeaux du haut et du bas

En haut de chaque page : à gauche le lieu où tu es et, dessous, la zone (**Armistice** en vert, ou « Zone libre »), la juridiction et le chemin (« Crusader », « Zone libre · UEE · Stanton ») ; ce que le jeu ne dit pas n'est pas affiché ; à droite la mission suivie dans le jeu, avec l'objectif en cours (à défaut, le nom du donneur), les objectifs faits et le temps restant s'il y en a un. Sur un téléphone debout, le temps restant n'est pas affiché, faute de place. Pendant un saut quantique, la carte de saut prend sa place.

En bas de chaque page, un bandeau fin : ton **CrimeStat** (orange à 1 et 2, rouge à partir de 3), le [choix du thème](#couleurs-de-ton-vaisseau) au milieu, l'**état du jeu**, puis ton **solde**. L'état du jeu dit EN JEU, MENU, CHARGEMENT, ATTENTE, FIGÉ (plus de nouvelles du PC) ou HORS LIGNE, dans la couleur de l'état, suivi des FPS quand le jeu les envoie, sinon de la latence. Sur un téléphone debout, il se réduit à ce mot. Sur un petit téléphone debout, ils sont à côté de l'état du jeu, pour ne pas réduire les touches. Hors ligne, les deux bandeaux sont atténués, sauf l'état du jeu, en rouge.

### Carte de saut quantique

Pendant l'alignement puis le voyage, une bande remplace le bandeau du haut : destination, calibrage et charge du moteur, puis temps restant, distance et carburant quantique, avec une barre d'avancement. Les touches du Deck se resserrent pour lui laisser la place. Touche la bande pour la fermer jusqu'au prochain saut : le bandeau revient.

## Onglet Deck

![Onglet Deck sur une tablette, page PILOTE](captures/deck-xl-tablette.png)

Le **Deck**, affichage principal, transforme l'appareil en Stream Deck, avec les profils de **StarDeck**, le plugin Stream Deck officiel de CIG ([article de présentation](https://robertsspaceindustries.com/en/comm-link/transmission/21500-Introducing-Telemetry-StarDeck), [code source](https://github.com/cig-oss/sc-stardeck-plugin)). Pas besoin de Stream Deck ni du logiciel d'Elgato : tout se passe dans la page, avec la même liaison que les autres onglets. Les touches sont posées directement sur le fond noir de la page : pas de cadre autour du Deck.

**Tablette ou Mobile.** Le Deck a deux présentations, choisies toutes seules d'après l'appareil : **Tablette** (9×5 touches sur PILOTE, BORD et À PIED, une ligne de touches de la même taille sur DIVERS, et une zone INSTRUMENTS sur PILOTE ; c'est le Stream Deck + XL de StarDeck) et **Mobile** (9×3 touches). Un téléphone, couché ou debout, prend Mobile ; une tablette prend Tablette. La limite est un écran de 600 px de petit côté : ni la rotation, ni le clavier, ni le zoom, ni le plein écran ne la font franchir. Sur un PC, c'est la taille de la fenêtre qui compte : réduite sous 600 px, elle passe à Mobile. Il n'y a rien à régler. La liste des modèles n'apparaît que si tu en ajoutes un toi-même dans `deck.json` (voir [Configuration](configuration.md#deckjson--le-mode-deck)).

**Sur un téléphone.** Mobile a les mêmes pages et les mêmes commandes que Tablette, sans la zone INSTRUMENTS, l'écran des boucliers, les contre-mesures ni la liste des armes : 9×3 touches quand le téléphone est couché, les commandes sous les pouces, les jauges et les voyants au centre. Debout, la grille se replie toute seule en 3×9 : la partie gauche en haut, puis le centre, puis la droite. BORD a une ligne de plus, la zone Mode OP : 9×4 couché, 5×8 debout. La page ouverte reste ouverte quand tu tournes le téléphone. Les réglages qui ne tiennent pas sur BORD (IFCS, stabilité, vent, atterrissage, ravitaillement…) sont dans son dossier **RÉGLAGES**, avec ATC (appui long : ATC CARGO). Sur À PIED, les émotes s'ouvrent sous leurs onglets, et la page défile jusqu'à elles ; sur DIVERS, les performances et les alertes suivent les touches : fais défiler la page.

**Les pages.** Comme StarDeck, avec les libellés traduits en français : **PILOTE** (vol), **BORD** (systèmes, armes et contrôle de vol du vaisseau), **À PIED** (état du corps, équipement, suivi de tête, caméra, émotes). DRCTouch y ajoute **DIVERS** (canal radio, casque VR, Keep Alive, performances et alertes). Les pages MINAGE, RÉCUP et SCAN de StarDeck sont réunies avec BORD, dans sa **zone Mode OP** (plus bas). La page SOCIAL est réunie avec À PIED et DIVERS ; ses touches de vaisseau (PING, ATC, AMARRAGE, HÉLER) sont sur PILOTE et BORD, et ses touches pour parler, dans l'onglet **Diagnostic**. Les pages ARMES et IFCS sont réunies avec BORD, qui a 9×5 touches sur Tablette : la zone Mode OP sur la première ligne, plus haute, avec SORTIE à sa droite, alignée sur le haut de la zone, puis l'énergie (bloc Circuit) et la liste des armes, avec HÉLER, AMARRAGE et, tout à droite, AUTODESTR, les tourelles, EXIT et un bloc de trois interrupteurs (DÉCOUPLÉ, HUD AVANCÉ, RÉGUL), et le contrôle de vol en une rangée (G-Safe, proximité, compensations, stabilité…). Chaque onglet de page a son icône : manche de vol (PILOTE), cadran (BORD), silhouette qui marche (À PIED), trois carrés et un rond (DIVERS). Les onglets changent de page, et ramènent aussi au Deck depuis Diagnostic ou Son. Les touches de page de StarDeck (PILOTE, BORD, ARMES, IFCS, À PIED, SOCIAL), en double avec eux, sont retirées. La touche **dossier** RÉGLAGES, sur BORD de Mobile, ouvre une sous-page ; sa touche en haut à gauche ramène à BORD.

![Page BORD sur une tablette : 9×5 touches](captures/deck-bord-tablette.png)

**Touches de visée** (page BORD, dans la zone Mode OP). GIMBAL (les cardans des armes), DÉCALÉ, LIGNES, PIP UNIQ, AV/RET, PIP FOND et LOUPE ne servent qu'en mode CANONS ou tourelle, aux commandes comme dans une tourelle. Dans tous les autres modes, elles sont masquées : leurs places restent vides, ou prennent les touches des missiles, du minage, de la récupération ou du scan. Elles suivent le mode 1 seconde après lui, et jamais sous un doigt. Sans mode connu (à pied, jeu pas connecté), elles sont affichées.

**En tourelle habitée**, le jeu refuse les commandes du vaisseau : la page BORD ne garde que la zone Mode OP (sur Tablette ses onglets, sur Mobile MODE OP, et les touches du mode, dont la visée en mode CANONS ou tourelle), TOURELLE 1 à 3, EXIT, AUTODESTR, SORTIE, et la liste des armes, qui se lit seulement. Sur Mobile, RÉGLAGES reste aussi, avec RETOUR seul. Tout revient dès que tu quittes la tourelle. Une tourelle télécommandée est un autre poste pour le jeu : rien n'y est masqué, sauf la visée hors des modes CANONS et tourelle.

**L'état du corps** (page À PIED). Sur Tablette, un bandeau en haut, à lire seulement : FAIM et SOIF, puis en grand SANTÉ, POULS (avec un tracé qui suit le rythme du cœur) et OXYGÈNE, puis T° CORPS et INTOX, l'air autour de toi (RESPIR, TEMP EXT, PRESSION), GRAV et RAD. Une mesure à surveiller teinte sa case en orange ; grave, toute la case passe au rouge ; critique, elle clignote. Sur Mobile, les mêmes mesures ont chacune leur jauge. Les seuils :

| Mesure | Orange | Rouge | Rouge clignotant |
| --- | --- | --- | --- |
| FAIM, SOIF | 35 ou moins | 20 ou moins | 10 ou moins |
| SANTÉ | 50 % ou moins | 25 % ou moins | 10 % ou moins |
| OXYGÈNE | 80 % ou moins | 50 % ou moins | 25 % ou moins |
| T° CORPS | 35,5 ou moins, 38 ou plus | 35 ou moins, 39 ou plus | 34 ou moins, 40 ou plus |
| INTOX | INTOXIQUÉ | OVERDOSE | |
| RESPIR | | air non respirable | |
| TEMP EXT | −20 °C ou moins, 40 °C ou plus | | |
| RAD | 0,3 ou plus | 0,7 ou plus | 1,5 ou plus |

POULS, GRAV et PRESSION ne changent jamais de couleur.

**CASQUE** (page À PIED). Dans un air respirable, un appui le met ou l'enlève. Dans un air non respirable, la touche suit le casque, deviné d'après ton oxygène ([détail et limites](#alertes-sur-tout-lécran-et-à-voix-haute)) : porté, elle est rouge avec ⚠ et il faut la **maintenir** 0,7 seconde pour l'enlever ; absent, elle s'allume et un appui suffit ; **DEMANDÉ**, un appui court n'envoie rien pendant 5 secondes, sauf si le jeu a refusé l'appui : elle se rallume alors. **Forcer** : un appui long (0,7 seconde, LONG : FORCE) envoie toujours le raccourci **Alt+H** au clavier du PC, quel que soit l'état deviné ; Star Citizen doit être au premier plan. Si tu as changé ce raccourci dans le jeu, change `helmet_force` dans `actions.json`.

**Les émotes** (page À PIED). Les onglets **SIGNES**, **JOIE**, **HOSTILE** et **HUMEUR** ouvrent chacun leurs émotes juste dessous, sans quitter la page ; l'onglet du groupe ouvert reste allumé. Touche un autre onglet : il prend la place. Sur Tablette, un groupe est toujours ouvert, SIGNES au départ. Sur Mobile, aucun ne l'est au départ ; touche l'onglet ouvert : il se referme. Il se referme aussi quand tu changes de page.

![Page À PIED sur une tablette, émotes du groupe SIGNES ouvertes sous leurs onglets](captures/deck-a-pied-tablette.png)

![Émotes du groupe HUMEUR sur un téléphone debout](captures/deck-a-pied-telephone.png)

**La page DIVERS** s'ouvre à la main : le changement automatique n'y mène jamais, et n'en sort qu'à ton prochain changement de place. De haut en bas :

- **Les touches** : CANAL (canal radio suivant), VR ON, THÉÂTRE et VR CTR (casque VR), **KEEP ALIVE** ([plus bas](#keep-alive)), le bloc **ALERTE**, **VOIX** et **ESSAYER**, pour les alertes de cet appareil ([détail](#alertes-sur-tout-lécran-et-à-voix-haute)), et tout à droite l'interrupteur **DEBUG**, qui montre ou cache l'onglet **Diagnostic** sur cet appareil (visible au départ ; le réglage est gardé). Il n'y a pas de SORTIE sur cette page. Sur un téléphone, le bloc est avant KEEP ALIVE et VR CTR : debout, il garde ainsi sa rangée entière ;
- **Performances et serveur** : les mesures techniques du jeu (ci-dessous) ;
- **Courbes** : les dix dernières minutes de quatre de ces mesures (plus bas).

![Page DIVERS sur une tablette](captures/deck-divers-tablette.png)

![Page DIVERS sur un téléphone debout](captures/deck-divers-telephone.png)

**Performances et serveur**, en quatre groupes :

| Groupe | Ce qu'il montre |
| --- | --- |
| Fluidité | FPS, temps par image, et le temps pris par le processeur, le rendu et la carte graphique : le plus long des trois est ce qui limite les FPS |
| Serveur | FPS du serveur, image la plus courte et la plus longue, à-coups, nom du shard |
| Réseau | Ping, pertes, débits reçu et envoyé |
| Mémoire et heures | Mémoire vidéo utilisée sur celle disponible, mémoire vive du jeu, heure du serveur (UTC), date et heure de l'univers |

Trois mesures changent de couleur :

| Mesure | Bon | À surveiller | Grave |
| --- | --- | --- | --- |
| FPS du serveur | 20 ou plus | moins de 20 | moins de 10 |
| Ping | jusqu'à 150 ms | plus de 150 ms | plus de 250 ms |
| Pertes | jusqu'à 1 % | plus de 1 % | plus de 5 % |

Un tiret veut dire que la mesure n'est pas connue. Si le jeu n'en envoie aucune, une phrase rappelle d'activer **Game Telemetry Debug Info** dans ses options. La mémoire vive est donnée par Windows, toutes les 5 secondes, seulement quand cette page est ouverte ; les autres mesures viennent du jeu.

**Courbes, 10 dernières minutes**, sur deux lignes (l'une sous l'autre sur un téléphone debout) : **FPS du serveur** et **FPS du jeu**, puis **Ping** et **Image la plus longue** (du serveur). La valeur du moment est en haut à droite de chaque courbe.

- Le FPS du serveur et le ping prennent les couleurs du tableau ci-dessus ; leurs seuils sont les traits en pointillés. Les deux autres courbes n'ont pas de seuil et restent blanches.
- L'échelle grandit toute seule quand une valeur la dépasse.
- DRCTouch prend une mesure toutes les 2 secondes, même quand la page est fermée : en ouvrant DIVERS, tu vois déjà ce qui vient de se passer. L'historique repart de zéro quand DRCTouch est relancé.
- Un trou dans une courbe veut dire que la mesure manquait : jeu fermé, flux figé, PC en veille, ou **Game Telemetry Debug Info** éteint.

**Le changement de page automatique** (allumé par défaut, coupé ou rallumé en touchant la pastille **Jeu connecté**) suit la place du personnage, avec les règles de StarDeck (sauf l'artilleur, envoyé sur BORD) :

- siège pilote : PILOTE (dans l'atmosphère comme dans l'espace) ;
- siège d'équipage ou d'artilleur : BORD ;
- à pied ou en EVA : À PIED ;
- assis dans un siège déjà en mode minage, récupération ou scan (pilote ou équipage) : BORD, qui a les touches de ce mode dans sa zone Mode OP.

Un changement n'est retenu qu'après 1 seconde (3 secondes pour un passage atmosphère ↔ espace), pour ne pas sauter de page à chaque hésitation. Une page ouverte à la main reste affichée jusqu'au prochain changement de place. Changer de mode opérateur, au clavier, avec la touche MODE OP ou avec un onglet du bloc MODE OP, ne change jamais la page : sur BORD, tu restes sur BORD. L'atmosphère, un siège ou une place vide un instant ne la changent pas non plus. Changement automatique coupé (« auto coupé » sous la pastille d'état) : la page ne change plus toute seule ; la zone Mode OP, elle, suit toujours le jeu.

**La zone Mode OP** est la première ligne de la page BORD. Sur Mobile, MODE OP est tout à gauche, et à sa droite viennent les touches du mode opérateur du jeu. Sur Tablette, c'est un seul bloc : un onglet par mode en haut, et dessous les touches du mode en cours. Elles ne recouvrent aucune autre touche, et tout le reste de la page ne bouge pas. PILOTE ne change jamais avec le mode :

| Mode opérateur | Touches du mode, dans l'ordre |
| --- | --- |
| Canons, tourelle, ou mode inconnu (à pied, jeu pas connecté) | Les sept touches de visée : GIMBAL, DÉCALÉ, LIGNES, PIP UNIQ, AV/RET, PIP FOND et LOUPE |
| Minage | MODULE 1 à 3, MOD PERM, FRAC/EXT (type de laser) et LARGUER ; sur Mobile, SCAN aussi |
| Récupération | À gauche : GAUCHE, avec MODULE dessous ; au milieu : GRATTAGE, FRACTURE, DÉSINTÈGRE et GIMBAL ; à droite : DROITE, avec MODULE dessous. Sur Tablette, une place vide les sépare des deux côtés |
| Scan | SCAN et FOCUS |
| Missiles | À gauche : MOINS, PLUS, RAZ et TYPE SUIV ; à droite, après deux places vides : LEURRE et BRUIT |
| Tous les autres (vol, quantique, ravitaillement…) | Aucune : les places restent vides |

**FOCUS** se règle en glissant le doigt, comme le limiteur sur VITESSE : vers le haut pour augmenter, vers le bas pour diminuer. Le réglage continue tant que tu gardes le doigt, d'autant plus vite qu'il est loin, et s'arrête quand tu le lèves. Un simple appui ne fait rien. La touche l'écrit : SLIDE.

**Les têtes de récupération.** Au départ, DRCTouch considère les deux têtes actives. **GAUCHE** et **DROITE** coupent ou rallument chacune la leur ; leur voyant est plein quand la tête est active, creux sinon. **MODULE**, dessous, passe au modificateur suivant de cette tête.

| Têtes actives | GAUCHE | DROITE |
| --- | --- | --- |
| Les deux | Garde la droite seule | Garde la gauche seule |
| La droite seule | Ramène les deux, en grattage | Rien |
| La gauche seule | Rien | Ramène les deux, en grattage |
| Aucune (après FRACTURE ou DÉSINTÈGRE) | Prend la gauche seule | Prend la droite seule |

Le jeu n'a pas de commande pour couper une tête, et n'envoie pas lesquelles sont actives : DRCTouch le déduit des appuis que le jeu a acceptés. Un appui refusé ne change pas les voyants. Ils deviennent faux si tu changes de tête au clavier, à la manette ou sur un autre appareil : chaque appareil a son propre compte. **GRATTAGE**, qui prend les deux têtes, remet tout d'accord. Un autre vaisseau repart avec les deux têtes ; recharger la page aussi. Vérifié dans le jeu : GAUCHE garde la tête droite seule, et GRATTAGE ramène en grattage. Supposé, pas encore vérifié : DROITE fait l'inverse, et GRATTAGE reprend bien les deux têtes. Le modificateur de la structure et l'écart des faisceaux n'ont plus de touche ici : ils restent dans Diagnostic.

**Les touches des missiles.** Le jeu n'ouvre pas ces actions aux applications : DRCTouch simule les touches par défaut du jeu (et la molette de la souris), donc Star Citizen doit être au premier plan.

| Touche | Ce qu'elle fait | Touche du jeu |
| --- | --- | --- |
| MOINS | Un missile de moins dans la salve : DRCTouch remet à un puis en rajoute (de 4 à 3 : RAZ, PLUS, PLUS). Le jeu a bien une commande pour enlever un missile, mais DRCTouch ne s'en sert pas | `LAlt+G`, puis `G` |
| PLUS | Un missile de plus dans la salve | `G` |
| RAZ | Revient à un missile | `LAlt+G` |
| TYPE SUIV | Type de missile suivant | un cran de molette vers le haut, ou la touche de clavier que tu as choisie dans le jeu pour cette commande |
| LEURRE | Lance un leurre ; dessous, RESTE et ce qu'il en reste | `H` |
| BRUIT | Lance un bruit ; dessous, RESTE et ce qu'il en reste | `J` |

RESTE affiche un tiret sans donnée, et passe sur une plaque rouge à zéro. Il n'y a pas de touche de tir. Le jeu n'envoie pas le nom du missile choisi : DRCTouch ne peut pas l'afficher. PLUS, MOINS, RAZ, TYPE SUIV, LEURRE et BRUIT sont vérifiés dans le jeu (1er janvier 2027). Si les tiennes sont différentes, adapte `actions.json` (voir [configuration](configuration.md#actionsjson--les-boutons)).

- **MOINS, PLUS, RAZ et TYPE SUIV ne partent qu'en mode MISSILES.** Ailleurs, les mêmes touches font autre chose (`G` change les cardans). Le PC vérifie le mode annoncé par le jeu avant chaque frappe ; dans un autre mode, ou sans nouvelles du jeu depuis 3 secondes, rien ne part et la page répond « Touche non envoyée ». Le refus est noté au journal.
- **MOINS se fie à un compte tenu par DRCTouch**, car le jeu ne donne pas le nombre de missiles choisis. Ce compte est le même pour tous tes appareils, n'est jamais affiché, et repart à un quand tu changes de vaisseau. Il devient faux si tu changes le nombre au clavier ou à la manette, ou si tu appuies sur PLUS au-delà du maximum du vaisseau. Un appui sur RAZ remet tout d'accord.

**ATC** est à gauche de PILOTE (4ᵉ rangée sur Tablette, tout en bas sur Mobile) dans tous les modes, et reste là sans énergie. Un appui court demande l'atterrissage ou le décollage ; garde le doigt 0,7 s pour la zone de chargement (ATC CARGO). La touche l'écrit : LONG : CARGO. **PING** est toujours juste à sa droite. **AMARRAGE** et **HÉLER** sont sur BORD (Tablette : à droite d'ÉNERGIE), dans tous les modes ; l'énergie coupée les masque, une tourelle habitée aussi. ATC marche de la même façon dans RÉGLAGES (Mobile).

La zone change 1 seconde après le mode, pour ne pas défiler avec lui, et jamais sous un doigt : la touche tenue finit d'abord son appui.

**Les onglets du bloc MODE OP** (Tablette) : NAV, CANONS, MISSILES, SCAN, MINAGE, RÉCUP et RAVITAIL. NAV réunit le vol et la navigation quantique : il est allumé dans les deux modes, n'a aucune touche dessous, et le toucher depuis un autre mode demande le vol. CANONS réunit de même les canons et la tourelle : il est allumé dans les deux, avec les mêmes touches de visée dessous. Touche un onglet pour passer directement dans ce mode ; celui du mode en cours ne fait rien. L'onglet allumé suit ce que le jeu annonce, jamais ton doigt : s'il ne s'allume pas, le jeu a refusé le mode (vaisseau sans minage, par exemple). Le mode inactif, sans onglet, n'en allume aucun, et OFF s'affiche dessous.

Le jeu n'a pas de commande directe pour **MISSILES** : DRCTouch demande CANONS, attend que le jeu l'annonce (une seconde au plus), puis envoie une fois « mode suivant ». Si CANONS n'arrive pas, rien d'autre ne part ; si le jeu passe dans un autre mode que MISSILES, DRCTouch n'insiste pas. Toucher un autre onglet pendant ce temps annule la suite.

![Zone Mode OP en mode minage](captures/deck-mode-minage.png)

![Zone Mode OP en mode récupération](captures/deck-mode-recup.png)

![Zone Mode OP en mode scan](captures/deck-mode-scan.png)

**Le bloc de voyants** (page PILOTE). Les dix voyants d'alerte du vaisseau, réunis comme dans le cockpit, avec les noms du jeu, sur deux rangées : PWR (énergie), WPN (armes), THR (propulseurs), SHLD (boucliers), COOL (refroidissement), puis QTM (quantique), RADR (radar), PROX (proximité), HIT (impact) et MISL (missile). Il se regarde seulement : le toucher ne fait rien.

| Voyant | Sens |
| --- | --- |
| Le nom seul, gris | Éteint |
| Carré vert plein (gris sombre à cadre gris avec le thème DRC, sombre à cadre clair à bord d'un Aegis, à cadre jaune à bord d'un Argo, à cadre blanc à bord d'un Consolidated Outland, brun à cadre clair à bord d'un Drake, gélule noire à cadre ivoire à bord d'un Kruger, parallélogramme cyan clair à bord d'un Mirai, sombre à cadre bleu glacé à bord d'un Origin, noir à cadre blanc à bord d'un RSI, hexagone à cadre jaune citron à bord d'un Banu, parallélogramme à cadre violet à bord d'un Gatac, bleu nuit à cadre bleu à bord d'un Crusader, brun à cadre or à bord d'un MISC, rouge sombre à bord d'un Esperia ou d'un Vanduul, kaki plein au volant d'un Greycat, sombre à cadre turquoise à bord d'un Aopoa, olive à cadre ivoire au volant d'un Tumbril) | Tout va bien |
| Cadre et nom orange (jaunes à bord d'un Anvil ou d'un Aegis, carré orange plein à bord d'un Argo, d'un Drake, d'un RSI ou d'un Banu, brun à cadre jaune-orange à bord d'un Gatac, carré clair à cadre jaune à bord d'un Consolidated Outland ou d'un Origin, jaune plein à bord d'un Kruger, d'un Mirai, d'un Crusader, d'un MISC, d'un Esperia, d'un Aopoa ou d'un Vanduul) | À surveiller |
| Carré rouge plein | Grave |

Il clignote quand le jeu fait clignoter le voyant. Sur Tablette, il prend la moitié gauche de la 2ᵉ ligne, suivi du logo du thème, puis de PORTS et de PORTES, sous ÉJECTION (appui long de 1,5 s) et SORTIE ; sur Mobile, le milieu de la page, avec ÉJECTION à sa droite. PRÉCISION (l'ESP du jeu : le manche plus précis près d'une cible) et RÉGUL (le régulateur de vitesse) sont sur BORD, sur les deux modèles.

**Les touches.** On les reconnaît sans les lire :

- ce qui se **lit** est à plat, sur fond noir, la valeur en grand ;
- ce qui se **bascule** est un interrupteur, ou une grande touche avec un voyant en bas : plein (ON), creux (OFF) ;
- ce qui se **déclenche** est une grande touche de cockpit, avec une icône et un nom, qui s'enfonce et s'allume sous le doigt ;
- ce qui est **dangereux** porte en plus des hachures, avec le mot MAINTENIR quand il faut garder le doigt. SORTIE (sortie du siège) et PORTES sont rouges aussi, mais agissent d'un simple appui (PORTES : au relâchement). Leur texte et leur icône sont clairs, dans tous les thèmes.

Un texte trop long pour sa touche rétrécit, puis finit par « … ». Les touches reprennent les types de StarDeck, avec les mêmes icônes, celles de l'interface du jeu que CIG fournit avec StarDeck (dossier `tools` de son dépôt). Tous les libellés (pages, actions, valeurs, états) sont en français ; ils viennent de `scripts/stardeck-fr.json`, appliqué à chaque import. Restent tels quels les sigles d'usage (ON, OFF, SCM, NAV, IFCS, G-SAFE, VTOL, HUD, QT, FPS, PING) :

| Touche | Ce qu'elle montre | Ce que fait un appui |
| --- | --- | --- |
| Action | L'icône de l'action et son nom ; un rond pour les quelques actions sans icône dans StarDeck. Pour une action dangereuse (éjection, sortie d'urgence, autodestruction, larguer la cargaison) : hachures et MAINTENIR | Déclenche l'action du jeu |
| Interrupteur à bascule (Tablette) | L'interrupteur du thème affiché, avec l'icône de l'action et le mot ON ou OFF ; en mouvement, le mot et la position demandés, le voyant clignote ; grisé, « - - - » sans donnée ; un réglage de vol que le vaisseau n'a pas s'affiche OFF. Sur PILOTE : ÉNERGIE, sur deux cases, son nom à gauche ; les autres sont en rangées (ci-dessous) | Toute la case : bascule le système, d'un appui. L'interrupteur suit le jeu, pas ton doigt. |
| Rangée (Tablette, PILOTE, cinq cases) | TRAIN, VTOL, TRANSFO, FEUX et AMPL LUM, cinq interrupteurs à bascule dans un même cadre, le nom dessous | Chaque zone, sur toute la hauteur du bloc : bascule son système. TRANSFO sort ou rentre d'après l'état donné par le jeu ; sans cet état (« - - - »), l'appui inverse la transformation. Train sorti, le jeu ne transforme pas le vaisseau et ne le dit pas (vu sur le Stingray) : rentre d'abord le train. Masquée sans énergie |
| Contre-mesures (Tablette, PILOTE, deux petites touches) | LEURRES et BRUIT : ce qu'il en reste, en rouge à zéro ; un tiret sans donnée | Lance un leurre, ou un bruit |
| Tête de récupération (BORD, mode RÉCUP, deux petites touches) | GAUCHE ou DROITE, avec un voyant plein quand la tête est active, et MODULE dessous | En haut : coupe ou rallume cette tête (plus haut : « Les têtes de récupération »). En bas : son modificateur suivant |
| Écran des boucliers (Tablette, PILOTE, quatre cases sur trois rangées) | Le vaisseau vu de dessus, un arc et un pourcentage par bouclier, et le TOTAL (plus bas : « Les boucliers ») | **+** : renforce ce bouclier. **↻** : remet tout à égalité. Hors d'un vaisseau, un hologramme prend toute la place. Le reste : rien |
| Rangée (Tablette, BORD, neuf cases) | Le contrôle de vol en huit interrupteurs à bascule dans un même cadre, le nom dessous : G-SAFE, PRÉCISION, PROX, COMP VNT, COMP GRV, NOYAU, ATMO et STAB | Chaque zone, sur toute la hauteur du bloc : bascule son système. Masquée dans une tourelle habitée |
| Bloc de trois interrupteurs (Tablette, BORD) | DÉCOUPLÉ, HUD AVANCÉ (celui du mode SCM ou NAV en cours) et RÉGUL | Chaque zone : bascule son système. Pour le mode ravitaillement, touche l'onglet RAVITAIL du bloc MODE OP ; pour en sortir, choisis un autre mode. Masqué dans une tourelle habitée |
| Bloc des tourelles (Tablette, BORD, quatre cases) | TOURELLE 1, 2 et 3, puis EXIT, dans un même cadre | Chaque tourelle : en prendre les commandes. EXIT : ligne suivante |
| EXIT (BORD, avec les tourelles) | Le nom, l'icône de sortie et LONG : FORCE | Un appui court, au relâchement, quitte la tourelle télécommandée : le jeu n'a pas d'action native, le PC frappe la touche Y, ou celle que tu as choisie au clavier dans le jeu, qui doit être au premier plan. Un appui long (0,7 s, le temps que le contour se remplisse) fait la même chose que SORTIE, sans envoyer Y : aux commandes du vaisseau, tu quittes ton siège |
| Interrupteur | Un système, l'icône de son action et, en bas, un voyant avec son état : ON (plein, vert), OFF (creux), DÉPLOIE / RENTRE (train, orange clignotant) ; PORTES dit OUVERT ou FERMÉ, avec LONG : VERROU dessous ; un réglage de vol que le vaisseau n'a pas s'affiche OFF aussi ; --- (pas de donnée), en pointillé ; l'interrupteur à glissière si l'action n'a pas d'icône | Bascule le système |
| Jauge | Une valeur (VITESSE, BOUCLIER, COQUE, H2…) : nombre, barre (pleine ou en segments), anneau (titre et valeur lisibles au-dessus et au centre de l'arc), arc de voyants ou courbe ; en blanc cassé, puis orange et rouge aux seuils de CIG (carburant bas, santé basse…). Un petit filet en haut reprend la couleur donnée par StarDeck à la jauge (rouge pour la santé) | Rien (sur VITESSE, un appui long allume ou coupe le limiteur, glisser vers le haut ou le bas le règle) |
| Bloc de vol (Tablette, PILOTE, cinq cases) | À gauche, BOUCLIER et COQUE ; à droite, CARB H2 et CARB QT, chacun avec son alerte. Au centre, la vitesse en grand, la pastille **LIM**, et dessous la réserve de boost, ou sa sortie quand il est engagé (orange), rouge clignotant s'il est critique | Au centre, partout, ligne BOOST comprise : un appui long allume ou coupe le limiteur, glisser vers le haut ou le bas le règle ; jamais le boost. Les côtés : rien |
| Deux jauges (sur Mobile BOUCLIER et COQUE, CARB H2 et CARB QT, T° CORPS et INTOX, FAIM et SOIF, GRAV et RAD) | Une jauge en haut, l'autre en bas : le nom, la barre et la valeur (INTOX, un mot, et RAD, sans maximum, n'ont pas de barre). Chacune passe à l'orange et au rouge selon ses propres seuils ; un tiret si le jeu ne donne pas la valeur | Rien |
| Bandeau d'état (Tablette, À PIED, huit cases) | Les douze mesures du corps et de l'air autour de toi, chacune avec son alerte ([détail](#onglet-deck), « L'état du corps ») ; un tiret si le jeu ne donne pas la valeur | Rien |
| Air ambiant (Mobile, À PIED, trois cases) | Trois lignes : RESPIR (AIR OK ou DANGER), TEMP EXT et PRESSION, chacune avec sa valeur et son alerte | Rien |
| Voyant (dans un `deck.json` personnalisé ; PILOTE a le bloc de voyants) | Un voyant d'alerte du vaisseau (IMPACT, PROX, MISSILE…) : éteint, normal (petit voyant vert), puis toute la touche en orange (mineur) ou en rouge (majeur), clignotante si le jeu la fait clignoter | Rien |
| BOOST (Mobile) | La réserve de boost (segments), la sortie quand il est engagé, rouge clignotant s'il est critique | Garde le doigt dessus : le boost est actif, jusqu'à ce que tu le lèves (10 s au plus par appui). Le jeu n'a pas d'action native pour lui : le PC tient la touche Maj gauche, ou celle que tu as choisie au clavier dans le jeu, qui doit être au premier plan. Se change dans `actions.json` (`boost`) |
| Instrument de vol (dans un `deck.json` personnalisé ; PILOTE a la zone INSTRUMENTS) | Vitesse (en m/s comme le HUD du jeu ; « 25k » au-delà de 10 000 m/s), cap, altitude, altitude radar, vitesse verticale, densité de l'atmosphère, G | Rien |
| MODE | Le mode maître (NAV ou SCM) | Passe de NAV à SCM et inversement |
| Bloc Circuit (Tablette, BORD, quatre cases, deux rangées) | ÉNERGIE à gauche, puis un trait qui passe au-dessus d'ARMES, MOTEURS et BCL. Allumé, un système a son point plein et un contour vif ; coupé, un point creux et une boîte sombre. Sans énergie, tout le trait s'éteint. --- (pas de donnée) : contour en pointillé. Chaque système a une colonne de huit segments et son niveau estimé | ÉNERGIE : comme la touche ÉNERGIE. Chaque système, sur toute la hauteur du bloc : un appui court l'allume ou le coupe, au relâchement ; glisser vers le haut ou le bas règle son niveau ([détail](#onglet-deck), « Le niveau d'énergie ») |
| Liste des armes (Tablette, BORD, quatre cases, à droite d'ÉNERGIE) | Les armes du groupe actif : son nom et le nombre d'armes prêtes en haut, puis une ligne par modèle avec le nombre d'exemplaires (×4), le nom, la sorte et une munition par arme, pleine si l'arme est prête à tirer. Un modèle dont aucune arme n'est prête est atténué. Plus de quatre modèles : deux colonnes, sans la sorte ; plus de huit : la dernière ligne compte les autres. Trop d'armes d'un même modèle pour les dessiner : « 5 / 12 ». Armes sans énergie : tout est atténué, aucune n'est prête. Aucune arme dans le groupe : AUCUNE ARME ACTIVE | À lire seulement. Masquée quand l'énergie du vaisseau est coupée, ou si le jeu n'envoie rien sur les armes |
| MODE OP (Mobile) | Le mode opérateur (VOL, CANONS, aussi en tourelle, MINAGE, RÉCUP, SCAN, QT…) | Mode suivant, sans changer de page |
| QUANTIQUE | L'état du moteur quantique (OFF, PRÊT, ALIGN avec l'avancement, EN ROUTE avec le temps restant) | Engage ou désengage le saut |
| CRIMESTAT, MISSION, LIEU (dans un `deck.json` personnalisé ; les pages livrées ont les bandeaux) | Sceau CrimeStat du jeu avec le niveau de recherche (gris à 0, orange à 1 et 2, rouge à partir de 3) et nom du pilote ; contrat suivi (objectifs faits / total, temps restant) ; lieu et système | Rien |
| JEU (dans un `deck.json` personnalisé ; les pages livrées ont le bandeau du bas) | La liaison et l'état du jeu (EN JEU, MENU, CHARGEMENT, HORS LIGNE, FIGÉ), dans la couleur de l'état, avec les FPS quand le jeu les envoie, sur l'emblème de StarDeck en filigrane | Rien |
| KEEP ALIVE (DIVERS) | Un interrupteur à bascule : OFF, ou le temps qui reste avant le prochain geste (ON pendant le geste) ; cerné d'orange après un refus | Allume ou coupe l'automatisme du PC, pour tous les appareils |
| DEBUG (DIVERS) | Un interrupteur à bascule ON ou OFF | Montre ou cache l'onglet Diagnostic, sur cet appareil |
| Bloc des alertes (DIVERS, trois cases) | ALERTE et VOIX, deux interrupteurs à bascule ON ou OFF, et ESSAYER | Allume ou coupe l'écran rouge ou la voix, sur cet appareil ; ESSAYER montre l'alerte MISSILE sans rien envoyer au jeu |
| Onglets des émotes (À PIED) | L'icône et le nom des quatre groupes ; l'onglet du groupe ouvert est allumé | Ouvre ses émotes dessous. Sur Mobile, l'onglet ouvert les referme |
| Dossier, retour (Mobile, RÉGLAGES) | Le nom du dossier, un dessin de dossier et l’étiquette DOSSIER | Change de page sur cet appareil |

**Le limiteur de vitesse.** Sur PILOTE, garde le doigt 0,7 s sur **VITESSE** (sur Tablette, tout le centre du bloc de vol), le temps que le contour se remplisse : le limiteur s'allume ou se coupe. Allumé, la touche porte la pastille **LIM**, à côté de la vitesse sur Tablette, dessous sur Mobile. Un appui court ne fait rien ; glisser le doigt de côté hors de la touche annule. Pour le régler, glisse sur **VITESSE** : vers le haut il augmente, vers le bas il diminue. Le réglage continue tant que tu gardes le doigt, même immobile, et sa vitesse dépend de la distance : près du départ, de petits coups espacés ; plus loin, des coups rapprochés ; à une hauteur de touche ou plus, ils s'enchaînent presque sans pause. **LIM +** à **LIM +++** (ou **−**) s'affiche à la place de la pastille pendant le geste. Reviens au point de départ pour arrêter, passe de l'autre côté pour inverser, lève le doigt pour finir. Le jeu ne donne pas la vitesse réglée : la touche ne peut pas l'afficher. Le réglage s'arrête au plus un tiers de seconde après le doigt. Essayé dans le jeu : il réagit bien. Pour aller toujours vite, `"steady": true` dans `slide` (`deck.json`) donne la cadence la plus rapide à toute distance.

**Prêt au vol et énergie.** Une seule touche, **ÉNERGIE** (sur PILOTE, tout en bas : à droite de QUANTIQUE, sur deux cases, sur Tablette ; et sur BORD, Tablette). Un appui court prépare le vaisseau au vol. Garde le doigt 0,7 s : l'énergie du vaisseau se coupe ou se rallume. La touche porte le symbole d'alimentation. Le voyant ON/OFF montre l'énergie : il suit les centrales électriques du vaisseau.

**Le niveau d'énergie.** Sur BORD (Tablette), glisse sur ARMES, MOTEURS ou BCL : vers le haut, un cran de plus par segment parcouru ; vers le bas, un cran de moins. Sors par le haut de la boîte : le système passe au maximum ; par le bas, au minimum. Reviens en arrière avant que tout soit parti : le reste est annulé. Lève le doigt : ce qui est dû finit de partir, à huit crans par seconde environ. Un glissé n'allume ni ne coupe jamais un système, et ne fait rien s'il est coupé. Le jeu dit si un système est alimenté, jamais à quel niveau : celui-ci est estimé d'après tes appuis. « ? » et des segments en pointillé : pas encore calé, passe une fois par le haut ou par le bas (« ? +2 » : deux crans de plus qu'au départ). « ≈ 5 » : cinq segments ; au minimum, un système allumé en garde un ; « MAX−2 » : deux sous le maximum. Il se trompe si tu règles l'énergie autrement (au clavier, dans le cockpit, sur un autre appareil), ou si le jeu refuse un cran faute de puissance disponible : repasse par le haut ou par le bas. Il s'oublie avec un autre vaisseau, la Répartition égale ou une page rechargée. Ces réglages passent par le clavier (F5, F6, F7, avec Alt gauche pour diminuer : les touches d'origine du jeu) : Star Citizen doit être au premier plan sur le PC, sinon la page le dit et le niveau ne bouge pas.

**Sans énergie.** Quand l'énergie du vaisseau est coupée, PILOTE masque les touches qui ne font rien : TRAIN, VTOL, TRANSFO, FEUX, AMPL LUM, PING, MODE et QUANTIQUE. Sur BORD, AMARRAGE, HÉLER et la liste des armes s'effacent, et toute la zone Mode OP : MODE OP (tout le bloc sur Tablette) et les touches du mode, visée comprise. Leurs places restent vides, rien d'autre ne bouge. ÉNERGIE reste toujours affichée, pour rallumer. Tout revient avec l'énergie, ou quand le jeu ne dit rien d'elle.

**Les verrous des portes.** Un appui court sur **PORTES** les ouvre ou les ferme ; son voyant dit OUVERT ou FERMÉ, et la touche rappelle dessous l'appui long : **LONG : VERROU**. Garde le doigt 0,7 s, le temps que le contour se remplisse : le PC demande au jeu de les verrouiller, ou de les déverrouiller si elles l'étaient, sans les ouvrir ni les fermer. Quand le jeu les dit verrouillées, un petit cadenas s'affiche à droite de l'icône. Essai du 29 décembre 2026 : la demande ne change pas l'état du verrouillage dans le jeu ; la fonction est gardée au cas où elle remarcherait.

**Le ping automatique.** Un appui court sur **PING** envoie un ping, au relâchement. Garde le doigt 0,7 s, le temps que le contour se remplisse : le PC envoie alors un ping toutes les 3 secondes. La touche est cernée d'orange, avec la pastille **AUTO**, sur toutes les pages et tous les appareils, et son contour se vide jusqu'au ping suivant. Un nouvel appui long l'arrête ; un appui court envoie toujours un ping en plus. Glisser le doigt hors de la touche annule. Si le jeu refuse un ping (à pied, par exemple), l'automatique reste allumé et réessaie 3 secondes plus tard, sans message ; le dernier résultat est dans **Diagnostic**.

**Les boucliers** (Tablette, page PILOTE). En bas à droite, comme sur l'écran SHIELDS du jeu : ton vaisseau vu de dessus, le nez en haut, et autour de lui un arc par bouclier, avec son nom (AVANT, ARRIÈRE, GAUCHE, DROITE) et son pourcentage. Un arc plein est un bouclier plein ; il se vide de ses deux bouts vers son milieu, jusqu'à une petite barre au centre, puis plus rien à zéro. Il passe à l'orange sous 70 % et au rouge sous 25 %. Le jeu limite à 100 % la valeur qu'il envoie, même pour un bouclier renforcé au-delà : à 100 %, un bouclier affiche donc **MAX** (sauf s'il est seul ; le TOTAL reste en pourcentage).

- **+** renforce ce bouclier, aux dépens des autres, comme le raccourci du jeu ;
- **↻**, en haut à droite, remet les boucliers à égalité.

Ces touches n'ont pas d'action native : DRCTouch simule les raccourcis du jeu au **pavé numérique**, 8 (avant), 2 (arrière), 4 (gauche), 6 (droite) et 5 (égalité). Star Citizen doit donc être au premier plan, comme pour les autres raccourcis simulés ; si tu as changé ces touches dans le jeu, adapte `shield_front`, `shield_back`, `shield_left`, `shield_right` et `shield_reset` dans `actions.json`. Le jeu ne permet pas de baisser un bouclier : renforce celui d'en face.

Un vaisseau à deux boucliers n'a que l'avant et l'arrière. Avec un seul, tous les arcs montrent le même niveau et il n'y a rien à régler : ni + ni ↻. Sans donnée du jeu, les arcs sont vides et les nombres deviennent des tirets. Le dessin est le modèle 3D officiel du vaisseau ([plus bas](#modèle-3d-du-vaisseau)) ; tant qu'il n'est pas là (sans Internet, ou à la première visite d'un vaisseau), un chasseur générique vu de dessus le remplace.

**Hors d'un vaisseau**, cet écran affiche HORS VAISSEAU et un chasseur en hologramme, aux couleurs du thème, qui tourne lentement au-dessus d'un projecteur : ni arcs, ni pourcentages, ni boutons. Si ton appareil est réglé pour réduire les animations, il reste immobile.

**La zone INSTRUMENTS** (Tablette, page PILOTE). Sous les touches, sur toute la largeur, une seule ligne très fine, le nom et la valeur côte à côte. Sept mesures toujours visibles : cap, vitesse verticale, altitude, altitude radar, densité de l'atmosphère, G et G max ; la vitesse est au centre du bloc de vol, en haut. Une mesure que le jeu ne donne pas (l'altitude dans l'espace, par exemple) garde sa place avec un tiret. Elle est là pour être lue : la toucher ne fait rien. Le G max se remet à zéro avec l'action `v_ifcs_reset_gmeter_max`, dans l'onglet **Diagnostic**. Le lieu, la juridiction, la zone et la mission suivie sont dans le bandeau du haut ; le CrimeStat, l'état du jeu et le solde, dans celui du bas ; le voyage quantique, sur la touche QUANTIQUE ; les mesures du jeu (FPS, ping…), dans l'onglet **DIVERS**.

**Les états du Deck**, comme sur StarDeck :

- **HORS LIGNE** : le jeu n'est pas joignable ; les touches sont grisées.
- **FIGÉ** : le jeu n'envoie plus rien, ou le PC ne répond plus à la tablette depuis 5 secondes ; les touches sont grisées, sur leur dernière valeur si c'est le PC qui ne répond plus. Un jeu qui ne bouge pas (menu) n'est pas « figé ».
- **Teinte rouge** : le personnage est mort. Elle disparaît à la réapparition (ou au bout de 30 secondes).
- **Mode Deck indisponible** : le PC n'a pas pu envoyer les profils (`deck.json` illisible, PC injoignable). La page le redemande toutes les 10 secondes.

Les commandes dangereuses (éjection, autodestruction, sas, larguer la cargaison…) demandent un appui long ou une confirmation, comme partout dans DRCTouch.

![Onglet Deck sur un téléphone debout : grille 3×9](captures/deck-telephone.png)

![Le même téléphone couché : grille 9×3](captures/deck-telephone-couche.png)

Les icônes sont celles de CIG, sous leur propre licence (`internal/web/static/sc-icons/LICENSE.md`, gardée avec les fichiers) : usage gratuit, seulement dans un logiciel lié à Star Citizen, sans laisser croire que CIG soutient le projet. Différences avec le plugin d'Elgato : pas de police de CIG, pas de réglages touche par touche (couleurs, polices) dans la page, pas de touche en double avec les onglets, et la touche Santé de la page À PIED ne tape plus la touche `V` (DRCTouch n'envoie que des boutons de sa liste). Les profils se changent dans `deck.json` (voir [Configuration](configuration.md#deckjson--le-mode-deck)).

## Onglet Son

![Onglet Son sur une tablette](captures/son-tablette.png)

L'onglet **Son** règle le son du PC depuis la tablette, comme le mélangeur de volume de Windows (clic droit sur le haut-parleur de la barre des tâches, **Mélangeur de volume**). Il n'a pas besoin du jeu : il marche même quand Star Citizen est fermé.

- **Sortie** : volume général et bouton muet de la sortie par défaut (casque, haut-parleurs). Si plusieurs sorties sont branchées, elles sont listées en dessous : touche-en une pour en faire la sortie par défaut de Windows (pour toutes les applications, communications comprises), comme **Définir par défaut** dans les paramètres de son.
- **Micro** : volume et bouton muet du micro par défaut. Pratique pour couper le micro en vol sans quitter le jeu.
- **Applications** : une ligne par application qui joue du son ou en a joué depuis son lancement, avec son icône (tirée de son programme), son volume et son bouton muet. **Star Citizen**, **Discord**, puis les navigateurs (**Brave**, **Chrome**, **Edge**, **Firefox**, **Opera**, **Vivaldi**) viennent en premier, avec un liseré ; les autres suivent par ordre alphabétique, les **Sons système** de Windows en dernier. L'ordre se change dans `config.json` (`audio_priority`, voir [Configuration](configuration.md#configjson)).

Fais glisser le doigt sur un curseur, ou touche-le directement à l'endroit voulu : le volume suit en direct, au centième. Sous chaque curseur, un **vumètre** montre le son qui sort en ce moment (orange puis rouge quand il est fort). Le bouton muet devient rouge quand le son est coupé. Sous le nom, « En lecture » (vert) ou « En pause » ; « 2 flux » quand l'application a plusieurs sons séparés pour Windows (Discord, les navigateurs) : un seul curseur les règle tous ensemble.

Un réglage fait sur le PC (mélangeur de Windows, touches de volume du clavier, réglage dans Discord) apparaît sur la tablette en moins d'une seconde. Une application qui se ferme disparaît de la liste.

**Musique et vidéos.** Une application que Windows sait piloter (Spotify, Deezer, les navigateurs, Apple Music…) a en plus, sous son volume, la pochette, le titre et l'artiste du morceau en cours, avec les boutons **précédent**, **lecture/pause** et **suivant**. Ce sont les contrôles multimédias que Windows affiche lui-même : pas de compte à connecter. Un bouton que l'application n'accepte pas en ce moment est grisé.

- Dans un navigateur, les boutons pilotent l'onglet que le navigateur annonce à Windows, en général le dernier qui a joué.
- Une application apparaît quand elle a joué du son depuis son lancement : lance un premier morceau sur le PC. Quand elle se ferme, sa ligne disparaît.
- Rien ne s'affiche sous le volume ? L'application n'annonce rien à Windows : son morceau n'apparaît pas non plus dans les contrôles multimédias de Windows. Certaines ont un réglage à activer, comme l'affichage des touches multimédias dans Spotify.

![Onglet Son sur un téléphone](captures/son-telephone.png)

Le réglage du son ne marche que sous Windows (Windows 10 version 1809 ou plus récent pour le morceau en cours et ses boutons). Si Windows ne répond pas (service audio arrêté, aucune sortie branchée), l'onglet le dit à la place des curseurs. Avec le faux jeu (`-fake`), l'onglet montre un son imaginaire, toujours le même, qui sert aux tests et aux captures de cette aide.

## Page Diagnostic

Si l'onglet n'est pas là, allume **DEBUG** dans l'onglet **DIVERS**.

![Page Diagnostic sur une tablette](captures/diag-tablette.png)

En haut : la liaison avec le jeu, son état, le mode de jeu, puis le **Journal** des événements. Les performances et l'état du serveur sont dans l'onglet [**DIVERS**](#onglet-deck).

![Suite de la page Diagnostic : tout ce que DRCTouch sait afficher ou déclencher](captures/diag-suite-tablette.png)

En dessous, la page montre en vrac tout ce que DRCTouch sait afficher ou déclencher, pour choisir ensuite où ranger chaque élément dans les autres pages. Cette suite est toujours là, même si tu as modifié `layout.json`.

- **Liaison et appareil** : latence, version, nombre de valeurs reçues, d'actions proposées par le jeu, de boutons.
- **Automatismes du PC** : le ping radar automatique, avec son état (Keep Alive a sa touche sur DIVERS).
- **Cet appareil** : l'interrupteur **Afficher les appuis** (voir plus bas).
- **Télémétrie** : les 173 valeurs que le jeu peut envoyer, reçues ou non. Pour chacune : son chemin (par exemple `vehicle.flight.instruments.speed`), sa valeur brute, son type, les valeurs possibles, les **pages qui l'affichent déjà** et l'explication de CIG (en anglais). « absent » veut dire que le jeu n'envoie pas la valeur parce qu'elle vaut zéro ou faux ; « inconnu », qu'une valeur facultative n'est pas encore connue. Un point orange suit les chemins qui ne sont sur aucune page. Une ligne s'éclaire brièvement quand sa valeur change.
- **Boutons DRCTouch** : tous les boutons de `actions.json`, en deux listes : ceux qui ont une action du jeu, et les **raccourcis clavier simulés** (touches seulement). Sous chaque bouton : son identifiant, son action, ses touches, sa protection et les pages où il est placé.
- **Actions du jeu (SDK officiel)** : un bouton par action native connue (193 dans la liste de CIG), rangées par catégorie. Sous chacune : si le jeu la propose en ce moment, si elle est maintenable, et si un bouton DRCTouch la fait déjà. Une action en pointillés n'est pas proposée par le jeu en ce moment (pas de vaisseau, mauvais siège, menu…) : elle répondra « Action indisponible ». **Relire la liste du jeu** reconnecte l'appareil pour mettre cette liste à jour une fois le jeu lancé.

Sous le journal, le champ **Filtrer** garde seulement ce qui contient le texte tapé (nom, chemin, valeur, page…), et **Seulement les valeurs reçues** cache les valeurs que le jeu n'envoie pas. Les cartes du haut, elles, restent affichées.

Les boutons de la page Diagnostic agissent vraiment dans le jeu. Les commandes dangereuses (autodestruction, éjection, larguer la cargaison, tout éteindre…) gardent leur appui long ou leur confirmation. Les actions du jeu de cette page passent seulement par le jeu, jamais par le clavier.

Quand un patch ajoute des actions, elles apparaissent dans la page Diagnostic au démarrage suivant de DRCTouch (il garde la dernière liste du jeu dans `actions-du-jeu.json`).

## Afficher les appuis

Pour filmer DRCTouch (carte d'acquisition, enregistrement de l'écran), allume **Afficher les appuis**, dans la zone **Cet appareil** de la page Diagnostic. Un rond clair apparaît sous chaque doigt posé sur l'écran, le suit quand il glisse, puis s'efface quand il se lève. Il se voit partout dans l'application, y compris en plein écran, et ne gêne pas les boutons.

Le mode est éteint par défaut et ne concerne que l'appareil où tu l'allumes. Le réglage est gardé après un rechargement : pense à l'éteindre après le tournage. Il montre les doigts sur un écran tactile, pas les clics de la souris.

## Ping radar automatique

Dans la zone **Automatismes du PC** de la page Diagnostic, le bouton **Ping radar automatique** fait envoyer un ping radar par le PC toutes les 3 secondes, pour toutes les tablettes. Touche-le à nouveau pour l'arrêter ; il s'arrête aussi quand DRCTouch s'arrête. Tant que l'énergie du vaisseau est coupée, il attend sans rien envoyer, puis reprend. Dans le Deck, un **appui long** (0,7 s) sur une touche **PING** fait la même chose.

## Keep Alive

La touche **KEEP ALIVE**, dans l'onglet **DIVERS**, évite que le jeu se mette en pause ou en veille pendant une longue attente. Tant qu'il est allumé, DRCTouch fait un geste toutes les **2 à 3 minutes** : allumer puis éteindre la lampe (T), ou s'accroupir puis se relever (C). Le geste, le délai et la pause entre les deux appuis sont tirés au hasard à chaque fois, sans jamais faire trois fois de suite le même geste. Un premier geste part dès que tu l'allumes, et le voyant décompte le temps qui reste avant le suivant (ON pendant qu'il le joue). Sur un PC, garde la souris dessus pour lire le dernier geste et son résultat : « accepté par le jeu », « touche envoyée » (DRCTouch ne sait pas si le jeu a réagi) ou la raison d'un refus. Après un refus, la touche est cernée d'orange et DRCTouch essaie l'autre geste au bout de 10, 20 puis 40 secondes, avant de reprendre son rythme : la lampe marche même quand Star Citizen n'est pas au premier plan. Si c'est la fin d'un geste qui n'est pas passée, elle repart seule en premier, pour ne pas laisser la lampe allumée ou le personnage accroupi. C'est le PC qui le fait : la tablette peut se mettre en veille, ça continue. Touche-le à nouveau pour l'arrêter ; il s'arrête aussi quand DRCTouch s'arrête.

Les touches ne partent que si Star Citizen est au premier plan ; sinon le geste est refusé et la touche est cernée d'orange. Si tu as changé la touche de la lampe ou de l'accroupissement dans le jeu, DRCTouch la lit dans les réglages de Star Citizen, sans rien y écrire, et la suit en moins de 10 secondes quand tu en changes. À défaut, il utilise T et C.

## Modèle 3D du vaisseau

L'écran des boucliers (PILOTE, Tablette) dessine le vaisseau que tu pilotes, vu de dessus, d'après son **modèle 3D officiel**, celui de la vue holographique du site de RSI. DRCTouch trouve l'adresse du modèle sur le site de RSI (gardée dans `vaisseaux\auto\<classe>.rsi.json`) et la tablette charge le modèle directement depuis le site de RSI : il n'est jamais copié sur le PC. Il faut donc qu'Internet marche sur la tablette.

Pour trouver le bon, DRCTouch compare la classe donnée par le jeu (par exemple `DRAK_Clipper`, `ANVL_Hornet_F7C_Mk2`) aux noms de la liste officielle de RSI, en tenant compte des façons différentes de les écrire : « Mk2 » et « Mk II », « F7CM » et « F7C-M », « AlphaWolf » et « Alpha Wolf », les anciens noms de série (« Starlifter » pour « Hercules »), les variantes (« Reliant » pour « Reliant Kore »). Si le vaisseau n'est pas dans la liste de RSI, DRCTouch lit l'adresse de sa page RSI dans son article du [Star Citizen Wiki](https://starcitizen.tools). DRCTouch récupère la liste des vaisseaux de RSI une fois par semaine et la garde sur le PC (`vaisseaux\rsi-vaisseaux-2.json`).

Si RSI n'a pas de modèle pour ce vaisseau, ou tant que la tablette n'a pas pu le charger, un chasseur générique vu de dessus le remplace.

## Un bouton, pas de voyant en double

Quand une touche bascule existe (portes, feux, énergie, modes), c'est elle qui montre l'état : elle est allumée quand c'est activé. Il n'y a donc plus de case « oui / non » à côté, ni de boutons séparés « allumer », « éteindre », « fermer » ou « verrouiller » qui faisaient la même chose. Les sas extérieurs ont une touche, **PORTS**, qui les verrouille ou les déverrouille d'un appui long, sans dire leur état : le jeu ne le donne pas. Les boutons séparés **Verrouiller les sas** et **Déverrouiller les sas** sont dans l'onglet **Diagnostic**.

## Portrait ou paysage

Tourne le téléphone ou la tablette : l'appareil détecte le sens, tourne la page, et la mise en page suit toute seule, sans bouton ni réglage :

- **Tablette couchée, PC** : le rail à gauche, sur toute la hauteur ; la page prend le reste. Avec assez de hauteur, le blason, sans fond, est en tête du rail.
- **Tablette debout** : la barre en bas, l'état du jeu au-dessus des onglets.
- **Téléphone debout** : la même barre, les onglets sur deux lignes pour rester faciles à toucher. Le Deck prend le modèle Mobile, sa grille repliée en 3×9.
- **Téléphone couché** : la barre en bas tient sur une ligne et les cartes sont plus compactes, pour laisser la place au contenu ; le Deck Mobile s'étale en 9×3.
- **Onglets à la taille de l'écran** : comme les touches du Deck, les onglets (icône et nom) se partagent la place, dans les deux sens. S'ils sont trop étroits pour leur nom, ils ne gardent que leur icône (le nom s'affiche au survol) ; dans un rail trop court, les pages après le Deck se rangent deux par deux. S'il y en a vraiment trop, ils défilent du doigt et l'onglet ouvert reste toujours visible.

![Tablette en paysage : tous les onglets dans le rail de gauche](captures/onglets-tablette-couchee.png)

![La même tablette debout : la barre passe en bas de la page](captures/onglets-tablette-debout.png)

Si la page ne tourne pas, coupe le verrouillage de rotation de l'appareil (centre de contrôle sur iPad et iPhone, réglages rapides sur Android). Posé à plat, l'appareil garde le dernier sens : redresse-le un instant.

## Boutons protégés

Les commandes dangereuses portent des **hachures**, et le panneau **⚠** sauf sur les touches du Deck : on les reconnaît même sans distinguer les couleurs.

- **Appui long** (éjection, tout éteindre, ouvrir les portes...) : garde le doigt posé jusqu'à ce que la barre se remplisse. Lever le doigt avant annule.
- **Double confirmation** (autodestruction, larguer la cargaison) : le même appui long, puis **Confirmer** dans les 5 secondes.

## Actions natives et touches simulées

DRCTouch préfère toujours l'action **native** : le jeu la reçoit directement, même si sa fenêtre n'est pas au premier plan, et quels que soient tes raccourcis.

Quand le jeu ne propose pas l'action (les actions de combat, comme les leurres, ne sont pas ouvertes aux applications), DRCTouch **simule la touche** sur le clavier du PC. Deux conditions :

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
| Flux figé | Le jeu n'envoie plus rien | Rien, DRCTouch se reconnecte |
| PC injoignable | La tablette ne voit plus le PC | Vérifier le Wi-Fi, que DRCTouch tourne, le pare-feu |

Messages après un appui :

| Message | Signification |
| --- | --- |
| Trop rapide | Le jeu refuse la même action deux fois en moins de 200 ms |
| Pas disponible ici | L'action n'a pas de sens dans la situation actuelle |
| Refusé par le jeu | Le jeu bloque les actions (menu ouvert, cinématique) |
| Star Citizen n'est pas au premier plan | Touche simulée impossible : remettre le jeu au premier plan |
| Touche non envoyée | Cette touche ne sert que dans un mode du jeu (MOINS, PLUS, RAZ et TYPE SUIV : mode MISSILES), et le jeu n'y est pas, ou son mode est inconnu |

## Gérer les appareils

Dans l'administration, la liste **Appareils appairés** montre chaque appareil, sa page actuelle et sa latence. Tu peux le **révoquer** : il est déconnecté tout de suite et devra être appairé à nouveau.

## Questions fréquentes

**La tablette affiche une alerte de sécurité.** Le certificat n'est pas installé, ou pas activé (sur iPad, il faut aussi l'activer dans **Réglages › Général › Informations › Réglages des certificats**). Refais l'étape du premier QR code.

**L'adresse du PC a changé.** DRCTouch s'en rend compte et refait son certificat de serveur. Scanne à nouveau le QR code d'appairage pour avoir la bonne adresse ; inutile de réinstaller le certificat.

**Un bouton ne fait rien dans le jeu.** Regarde le message qui s'affiche. S'il passe par les touches (⌨), vérifie tes raccourcis. Le fichier `journal-actions.jsonl` du dossier `%APPDATA%\DRCTouch` garde une trace de chaque action.

**La tablette se met en veille pendant que DRCTouch est affiché.** Touche la page une fois : Safari peut refuser de garder l'écran allumé tant que la page n'a pas été touchée. Sur un iPad trop ancien pour ça (avant iPadOS 16.4), ou ouvert depuis l'écran d'accueil (avant iPadOS 18.4), DRCTouch fait tourner une petite vidéo noire, muette et invisible, qui a le même effet. En mode économie d'énergie, iPadOS peut quand même éteindre l'écran : désactive-le, ou règle **Réglages › Luminosité et affichage › Verrouillage automatique** sur **Jamais** (pour tout l'iPad).

**Où sont mes réglages ?** Dans `%APPDATA%\DRCTouch` (tape-le dans la barre d'adresse de l'explorateur Windows).
