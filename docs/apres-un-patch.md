# Après un patch de Star Citizen

Le schéma de télémétrie peut changer avec un patch. GroTouch embarque le schéma de la 5.0 (`sc.game.telemetry.v1`) mais peut en charger un plus récent sans être recompilé.

## Si la page n'affiche plus rien ou affiche des valeurs fausses

1. Ouvre l'administration : l'état de la connexion au jeu et le message d'erreur y sont.
2. « Phrase secrète refusée » : elle a été régénérée dans le jeu. GroTouch relit le profil toutes les 2 secondes et repart tout seul quand la nouvelle y est ; sinon colle-la dans l'administration (bouton **Game Telemetry Passphrase** dans les options du jeu pour la copier). GroTouch n'insiste pas avec l'ancienne : le jeu bloquerait toutes les connexions après plusieurs refus.
3. « Jeu absent » : la télémétrie n'est pas active. Mets **Game Telemetry** sur **Oui** dans les options, ou clique sur **Activer la télémétrie dans USER.cfg**.
4. « Télémétrie à activer dans le jeu » : le jeu n'a pas encore de phrase secrète, il en crée une quand **Game Telemetry** passe sur **Oui**.
5. Connecté mais des données manquent : le schéma a probablement changé.

## Mettre à jour le schéma

1. Télécharge le SDK qui correspond à ta version du jeu sur https://github.com/cig-oss/starcitizen-sdk/releases (portail : https://developers.robertsspaceindustries.com/). Les fichiers sont dans `crates/sc-telemetry-proto/proto/sc/game/telemetry/v1/`. CIG ne garantit pas la compatibilité d'une version à l'autre : à l'intérieur de `v1`, un patch peut ajouter ou retirer des champs ; un `v2` casserait les clients.
2. Copie-les dans `%APPDATA%\GroTouch\proto\sc\game\telemetry\v1\` (`types.proto` et `api.proto`).
3. Relance GroTouch. Le journal indique quel schéma est utilisé. S'il est invalide, GroTouch revient au schéma embarqué et le dit.

Si des chemins ont été renommés, adapte `layout.json`.

## Les actions

À chaque connexion, GroTouch demande au jeu la liste des actions qu'il accepte et l'écrit dans `actions-du-jeu.json`. Si un bouton ne marche plus, cherche le nouveau nom dans ce fichier et corrige `actions.json`. Les boutons qui ont aussi des touches continuent de marcher par les touches en attendant.
