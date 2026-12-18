# Après un patch de Star Citizen

Le schéma de télémétrie peut changer avec un patch. GroTouch embarque le schéma de la 5.0 (`sc.game.telemetry.v1`) mais peut en charger un plus récent sans être recompilé.

## Si la page n'affiche plus rien ou affiche des valeurs fausses

1. Ouvre l'administration : l'état de la connexion au jeu et le message d'erreur y sont.
2. `bad_secret` : la phrase secrète a changé. Laisse le champ vide pour la relire dans le profil, ou saisis celle affichée dans le jeu.
3. `no_game` : la télémétrie n'est pas active. Clique sur **Activer la télémétrie dans USER.cfg** et relance le jeu.
4. Connecté mais des données manquent : le schéma a probablement changé.

## Mettre à jour le schéma

1. Récupère les fichiers `.proto` à jour (dans le dossier `internal/schema/proto` du dépôt après mise à jour, ou depuis la communauté).
2. Copie-les dans `%APPDATA%\GroTouch\proto\sc\game\telemetry\v1\` (`types.proto` et `api.proto`).
3. Relance GroTouch. Le journal indique quel schéma est utilisé. S'il est invalide, GroTouch revient au schéma embarqué et le dit.

Si des chemins ont été renommés, adapte `layout.json`.

## Les actions

À chaque connexion, GroTouch demande au jeu la liste des actions qu'il accepte et l'écrit dans `actions-du-jeu.json`. Si un bouton ne marche plus, cherche le nouveau nom dans ce fichier et corrige `actions.json`. Les boutons qui ont aussi des touches continuent de marcher par les touches en attendant.
