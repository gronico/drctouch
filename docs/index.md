# DRCTouch

DRCTouch transforme une tablette, un téléphone ou un autre PC en tableau de bord tactile pour **Star Citizen**. (Anciennement GroTouch.)

Un petit serveur tourne sur le PC de jeu. Il lit la télémétrie officielle du jeu, environ 20 fois par seconde, et l'affiche en direct sur tes appareils. Chaque bouton touché sur un appareil devient une action dans le jeu : action native quand le jeu la propose, sinon touche simulée sur le clavier du PC.

## Par où commencer

- **Tu veux t'en servir** : lis le [guide d'utilisation](guide.md). Il explique l'installation, l'appairage d'une tablette, les pages et quoi faire quand quelque chose ne marche pas.
- **Tu cherches un bouton** : [pages et boutons](boutons-et-pages.md) liste chaque page, ce qu'elle affiche et ce que fait chaque bouton.
- **Tu veux changer les boutons ou les pages** : [configuration](configuration.md).
- **Après une mise à jour du jeu** : [après un patch](apres-un-patch.md).

## Pour aller plus loin

- [Sécurité et HTTPS](securite.md) : certificat, appairage, ce qui protège ton PC.
- [Architecture](architecture.md) : comment le serveur est construit et les règles du service officiel qu'il respecte.
- [Protocole WebSocket](protocole.md) : les messages échangés entre la page et le serveur.
- [Tests](tests.md) : ce qui est vérifié automatiquement, et ce qu'il faut vérifier à la main.

## Cette documentation

Ces pages sont écrites en Markdown et intégrées à `DRCTouch.exe` : elles sont toujours celles de la version que tu utilises. Chaque page a un lien « Source Markdown » pour récupérer le fichier brut. On les trouve aussi dans le dossier `docs/` du dépôt.

DRCTouch est un projet indépendant, ni approuvé ni soutenu par Roberts Space Industries ou Cloud Imperium Games. Il utilise l'interface de télémétrie que CIG publie pour les applications compagnons ([portail développeur](https://developers.robertsspaceindustries.com/)).
