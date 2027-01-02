# Pages et boutons

Cette page décrit les pages et les boutons livrés avec DRCTouch. Tu peux tout changer dans `actions.json` et `layout.json` (voir [Configuration](configuration.md)).

Dans la colonne **Voie** : *natif* veut dire que DRCTouch demande l'action directement au jeu ; *touches* qu'il simule le clavier du PC ; *natif, sinon touches* qu'il utilise le jeu quand c'est possible et retombe sur le clavier sinon.

Les touches indiquées sont les raccourcis par défaut du jeu. Si tu as changé les tiens, adapte `actions.json`.

Un petit ⌨ apparaît sur un bouton quand l'action est passée par le clavier.

Le **Deck** est l'affichage principal : les onglets montrent ses pages, puis **Diagnostic** (caché ou montré par DEBUG, sur DIVERS), et **Son** en dernier.

## Diagnostic

![Page Diagnostic sur une tablette](captures/diag-tablette.png)

Affiche : Liaison, État du jeu, Mode de jeu, Journal.

En dessous, ajouté par DRCTouch et toujours présent même si `layout.json` change : en vrac, toutes les valeurs de télémétrie du schéma, tous les boutons de `actions.json` (avec action du jeu, puis raccourcis clavier simulés), un bouton par action native du jeu (`sdk:<action>`, liste officielle de CIG) et le ping radar automatique. Voir le [guide](guide.md#page-diagnostic).

## Autres boutons (page Diagnostic)

Ces boutons existent dans `actions.json` mais ne sont placés sur aucune page affichée : on les trouve en bas de la page Diagnostic. Ajoute-les dans `layout.json` si tu en as besoin.

| Identifiant | Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- | --- |
| `power` | Vaisseau on/off | `v_power_toggle` | natif, sinon touches `U` |  |
| `doors_toggle` | Portes | `v_toggle_all_doors` | natif |  |
| `lights` | Feux | `v_lights` | natif, sinon touches `L` |  |
| `atc_cargo` | ATC zone de chargement | `v_atc_loading_area_request` | natif |  |
| `ports_lock` | Verrouiller les sas | `v_lock_all_ports` | natif |  |
| `ports_unlock` | Déverrouiller les sas | `v_unlock_all_ports` | natif | appui long |
| `nightvision` | Vision nocturne | `v_light_amplification_toggle` | natif |  |
| `op_prev` | Mode précédent | `v_operator_mode_cycle_back` | natif |  |
| `op_next` | Mode suivant | `v_operator_mode_cycle_forward` | natif |  |
| `emergency_exit` | Sortie | `v_emergency_exit` | natif | bouton rouge, simple appui |
| `eject` | Éjection | `v_eject` | natif | appui long |
| `self_destruct` | Autodestruction | `v_self_destruct` | natif | double confirmation |
| `flightready` | Prêt au vol | `v_flightready` | natif |  |
| `gear` | Train | `v_toggle_landing_system` | natif, sinon touches `N` |  |
| `gear_down` | Sortir le train | `v_deploy_landing_system` | natif |  |
| `gear_up` | Rentrer le train | `v_retract_landing_system` | natif |  |
| `vtol` | VTOL | `v_vtol_toggle` | natif, sinon touches `K` |  |
| `transform` | Transformation | `v_transform_cycle` | natif |  |
| `nav` | NAV | `v_master_mode_set_nav` | natif |  |
| `scm` | SCM | `v_master_mode_set_scm` | natif |  |
| `decoupled` | Découplé | `v_ifcs_vector_decoupling_toggle` | natif, sinon touches `C` |  |
| `gsafe` | G-safe | `v_ifcs_toggle_gforce_safety` | natif |  |
| `esp` | Précision | `v_ifcs_toggle_esp` | natif |  |
| `proximity` | Assist. proximité | `v_ifcs_proximity_assist_toggle` | natif |  |
| `hud` | HUD avancé | `v_flight_advanced_hud_toggle` | natif |  |
| `atc` | Demande ATC | `v_atc_request` | natif, sinon touches `LAlt+N` |  |
| `docking` | Amarrage | `v_toggle_docking_request` | natif |  |
| `ping` | Ping radar | `v_invoke_ping` | natif |  |
| `hail` | Héler | `v_target_hail` | natif |  |
| `guns_mode` | Mode canons | `v_set_guns_mode` | natif |  |
| `scan_mode` | Mode scan | `v_set_scan_mode` | natif |  |
| `turret1` | Tourelle 1 | `v_enter_remote_turret_1` | natif |  |
| `turret2` | Tourelle 2 | `v_enter_remote_turret_2` | natif |  |
| `turret3` | Tourelle 3 | `v_enter_remote_turret_3` | natif |  |
| `mining_mode` | Mode minage | `v_set_mining_mode` | natif |  |
| `salvage_mode` | Mode salvage | `v_set_salvage_mode` | natif |  |
| `flight_mode` | Mode vol | `v_set_flight_mode` | natif |  |
| `refuel_mode` | Mode ravitaillement | `v_set_refuel_mode` | natif |  |
| `power_on` | Allumer | `v_power_set_on` | natif |  |
| `power_off` | Tout éteindre | `v_power_set_off` | natif | appui long |
| `doors_close` | Fermer les portes | `v_close_all_doors` | natif |  |
| `doors_open` | Ouvrir les portes | `v_open_all_doors` | natif | appui long |
| `doors_lock` | Verrouiller | `v_lock_all_doors` | natif |  |
| `locks_toggle` | Verrous | `v_toggle_all_doorlocks` | natif |  |
| `doors_unlock` | Déverrouiller | `v_unlock_all_doors` | natif | appui long |
| `speed_limiter` | Limiteur de vitesse | `v_ifcs_speed_limiter_toggle` | natif |  |
| `limiter_up` | Limiteur + | `v_ifcs_speed_limiter_up` | natif | maintenir le doigt |
| `limiter_down` | Limiteur − | `v_ifcs_speed_limiter_down` | natif | maintenir le doigt |
| `boost` | Boost | — | touches `LShift` | maintenir le doigt |
| `gravity_comp` | Compens. gravité | `v_ifcs_gravity_compensation_toggle` | natif |  |
| `cruise` | Régulateur | `v_ifcs_throttle_swap_mode` | natif |  |
| `stability` | Stabilité | `v_ifcs_stability_toggle` | natif |  |
| `gmeter_reset` | Remise à zéro G max | `v_ifcs_reset_gmeter_max` | natif |  |
| `prec_lines` | Lignes de visée | `v_weapon_pip_prec_line_toggle` | natif |  |
| `scan` | Scanner | `v_scanning_trigger_scan` | natif | maintenir le doigt |
| `scan_focus_up` | Focus scan + | `v_inc_scan_focus_level` | natif |  |
| `scan_focus_down` | Focus scan − | `v_dec_scan_focus_level` | natif |  |
| `laser_type` | Type de laser | `v_toggle_mining_laser_type` | natif |  |
| `consumable1` | Module 1 | `v_mining_use_consumable1` | natif |  |
| `consumable2` | Module 2 | `v_mining_use_consumable2` | natif |  |
| `consumable3` | Module 3 | `v_mining_use_consumable3` | natif |  |
| `jettison` | Larguer la cargaison | `v_jettison_volatile_cargo` | natif | double confirmation |
| `salv_all` | Toutes les têtes | `v_salvage_focus_all_heads` | natif |  |
| `salv_left` | Tête gauche | `v_salvage_focus_left` | natif |  |
| `salv_right` | Tête droite | `v_salvage_focus_right` | natif |  |
| `salv_fracture` | Fracture | `v_salvage_focus_fracture` | natif |  |
| `salv_disint` | Désintégration | `v_salvage_focus_disintegrate` | natif |  |
| `salv_spacing_up` | Écart + | `v_salvage_increase_beam_spacing` | natif |  |
| `salv_spacing_down` | Écart − | `v_salvage_decrease_beam_spacing` | natif |  |
| `salv_axis` | Axe de l'écart | `v_salvage_toggle_beam_spacing_axis` | natif |  |
| `salv_gimbal` | Mode cardan | `v_salvage_toggle_gimbal_mode` | natif |  |
| `salv_reset` | Recentrer | `v_salvage_reset_gimbal` | natif |  |
| `salv_modifiers` | Modificateurs | `v_salvage_cycle_modifiers_focused` | natif |  |
| `tractor_far` | Rayon tracteur + | `tractor_beam_vehicle_increase_distance` | natif |  |
| `tractor_near` | Rayon tracteur − | `tractor_beam_vehicle_decrease_distance` | natif |  |
| `helmet` | Casque | `toggleEquipHelmet` | natif |  |
| `helmet_force` | Forcer le casque | — | touches `LAlt+H` |  |
| `ptt` | Parler (radio) | `foip_pushtotalk` | natif | maintenir le doigt |
| `ptt_proximity` | Parler (proximité) | `foip_pushtotalk_proximity` | natif | maintenir le doigt |
| `headtrack_recenter` | Recentrer la tête | `headtrack_recenter_device` | natif |  |
| `mobiglas` | mobiGlas | `mobiglas` | natif, sinon touches `F1` |  |
| `starmap` | Carte stellaire | `v_starmap` | natif, sinon touches `F2` |  |
| `flashlight` | Lampe | `toggle_flashlight` | natif, sinon touches `T` |  |
| `crouch` | Accroupi / debout | — | touches `C` |  |
| `visor_wipe` | Essuyer la visière | `visor_wipe` | natif |  |
| `emote_wave` | Saluer de la main | `emote_wave` | natif |  |
| `emote_salute` | Salut militaire | `emote_salute` | natif |  |
| `emote_clap` | Applaudir | `emote_clap` | natif |  |
| `emote_dance` | Danser | `emote_dance` | natif |  |
| `emote_cheer` | Acclamer | `emote_cheer` | natif |  |
| `emote_point` | Montrer | `emote_point` | natif |  |
| `emote_sit` | S'asseoir | `emote_sit` | natif |  |
| `emote_wait` | Attendre | `emote_wait` | natif |  |
| `quantum` | Saut quantique | `v_toggle_qdrive_engagement` | natif, sinon touches `B` |  |
| `power_weapons` | Alim. armes | `v_power_toggle_weapons` | natif, sinon touches `P` |  |
| `power_shields` | Alim. boucliers | `v_power_toggle_shields` | natif, sinon touches `O` |  |
| `power_thrusters` | Alim. propulseurs | `v_power_toggle_thrusters` | natif, sinon touches `I` |  |
| `decoy` | Leurres | — | touches `H` |  |
| `noise` | Bruit | — | touches `J` |  |
| `missile_minus` | Missiles − | — | `missile_reset`, puis `missile_plus` | mode MISSILE seulement |
| `missile_plus` | Missiles + | — | touches `G` | mode MISSILE seulement |
| `missile_reset` | Missiles à un | — | touches `LAlt+G` | mode MISSILE seulement |
| `missile_type` | Type de missile suivant | — | touches `WheelUp` (un cran de molette), ou celle choisie dans le jeu | mode MISSILE seulement |
| `turret_exit` | Quitter la tourelle | — | touches `Y`, ou celle choisie dans le jeu |  |
| `quantum_mode` | Mode quantique | `v_set_quantum_mode` | natif |  |
| `gimbals` | Cardans verrouillés | `v_weapon_gimbals_state_toggle` | natif |  |
| `stagger` | Tir décalé | `v_weapon_staggered_fire_toggle` | natif |  |
| `weapons_up` | Armes + | — | touches `F5` |  |
| `weapons_down` | Armes − | — | touches `LAlt+F5` |  |
| `weapons_max` | Armes max | — | touches `F5` | touche tenue 800 ms |
| `weapons_min` | Armes min | — | touches `LAlt+F5` | touche tenue 800 ms |
| `engines_up` | Moteurs + | — | touches `F6` |  |
| `engines_down` | Moteurs − | — | touches `LAlt+F6` |  |
| `engines_max` | Moteurs max | — | touches `F6` | touche tenue 800 ms |
| `engines_min` | Moteurs min | — | touches `LAlt+F6` | touche tenue 800 ms |
| `shields_up` | Boucliers + | — | touches `F7` |  |
| `shields_down` | Boucliers − | — | touches `LAlt+F7` |  |
| `shields_max` | Boucliers max | — | touches `F7` | touche tenue 800 ms |
| `shields_min` | Boucliers min | — | touches `LAlt+F7` | touche tenue 800 ms |
| `shield_front` | Bouclier avant + | — | touches `Num8` |  |
| `shield_back` | Bouclier arrière + | — | touches `Num2` |  |
| `shield_left` | Bouclier gauche + | — | touches `Num4` |  |
| `shield_right` | Bouclier droit + | — | touches `Num6` |  |
| `shield_reset` | Boucliers à égalité | — | touches `Num5` |  |
| `power_reset` | Répartition égale | — | touches `F8` |  |
| `power_throttle_up` | Puissance + | — | touches `F10` |  |
| `power_throttle_down` | Puissance − | — | touches `F9` |  |

## Deck

Affichage principal, ouvert au démarrage : ses pages sont les premiers onglets, avant Diagnostic et Son. C'est un Stream Deck dans la page, avec les profils de StarDeck (plugin Stream Deck officiel de CIG), importés dans `deck.json` : 2 modèles (Tablette et Mobile), pages PILOTE, BORD (avec les commandes d'armes et d'IFCS), À PIED (bandeau d'état du corps sur Tablette, jauges sur Mobile, équipement, dont CASQUE, à maintenir dans un air non respirable, et les émotes, ouvertes sous leurs onglets), DIVERS (canal radio, casque VR, KEEP ALIVE, bloc ALERTE, VOIX et ESSAYER, interrupteur DEBUG, puis les cartes Performances et serveur et Courbes), zone Mode OP de BORD (MODE OP, puis les touches de visée, des missiles, de minage, de récupération ou de scan selon le mode opérateur ; sur Tablette, un bloc à onglets), bloc Circuit de BORD (ÉNERGIE, BCL, MOTEURS, ARMES) sur Tablette, les dix voyants d'alerte en un bloc sur PILOTE, et sur Tablette sa rangée d'interrupteurs, l'écran des boucliers et les contre-mesures, sur Mobile, dossier RÉGLAGES de BORD, libellés traduits en français (`scripts/stardeck-fr.json`), 235 touches en tout, émotes et zone Mode OP comprise, chaque bloc compté pour une (celles qui doublaient les onglets sont retirées). Chaque touche d'action ou interrupteur utilise le bouton `sdk:<action>` de l'action du jeu (voie *natif*, protections reprises d'`actions.json`, appui long pour les actions dangereuses) ; celles du mode MISSILES, que le jeu n'ouvre pas aux applications, utilisent les boutons `missile_…`, `decoy` et `noise` ci-dessus. Voir le [guide](guide.md#onglet-deck).

## Son

Mélangeur de volume du PC, sans le jeu : sortie par défaut (volume, muet et choix parmi les sorties branchées), micro (volume, muet) et une ligne par application qui joue du son (icône, volume, muet, vumètre), avec le morceau en cours et les boutons précédent, lecture/pause et suivant si Windows sait la piloter. Star Citizen, Discord et les navigateurs en premier (`audio_priority` dans `config.json`). Ces réglages ne passent pas par `actions.json` : ce sont des commandes `audio` du [protocole](protocole.md#onglet-son). Voir le [guide](guide.md#onglet-son).

## Protections

- **Appui long** : garde le doigt posé jusqu'à ce que la barre se remplisse (1,5 s par défaut). Lever le doigt avant annule.
- **Double confirmation** : un appui long ouvre une fenêtre de confirmation ; il faut confirmer dans les 5 secondes.
- Ces contrôles sont faits par le serveur, pas seulement par la page.
