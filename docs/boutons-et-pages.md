# Pages et boutons

Cette page décrit les pages et les boutons livrés avec GroTouch. Tu peux tout changer dans `actions.json` et `layout.json` (voir [Configuration](configuration.md)).

Dans la colonne **Voie** : *natif* veut dire que GroTouch demande l'action directement au jeu ; *touches* qu'il simule le clavier du PC ; *natif, sinon touches* qu'il utilise le jeu quand c'est possible et retombe sur le clavier sinon.

Les touches indiquées sont les raccourcis par défaut du jeu. Si tu as changé les tiens, adapte `actions.json`.

Un petit ⌨ apparaît sur un bouton quand l'action est passée par le clavier.

Le **Deck** est l'affichage principal : la barre des onglets montre ses pages, puis **Vaisseau**, **Diagnostic** et **Debug**. Les pages Vol, Combat, Minage, Salvage, Personnage et Énergie restent décrites ici et dans `layout.json`, mais elles ne sont plus affichées (la liste des pages gardées est `DECK_APP_PAGES` dans `app.js`).

## Vol

*Page non affichée (remplacée par le Deck).*

Affiche : Propulsion (Vitesse, Boost), Altitudes (Altitude, Alt. radar), Instruments de vol (Cap, Vit. verticale, G), Carburant (Hydrogène, Quantique), Défense (Boucliers, Coque), Voyage quantique, Alertes.

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| Prêt au vol | `v_flightready` | natif |  |
| Train | `v_toggle_landing_system` | natif, sinon touches `N` | check bouton : son interrupteur suit l'état du jeu |
| VTOL | `v_vtol_toggle` | natif, sinon touches `K` | check bouton : son interrupteur suit l'état du jeu |
| Feux | `v_lights` | natif, sinon touches `L` | check bouton : son interrupteur suit l'état du jeu |
| NAV | `v_master_mode_set_nav` | natif | check bouton : son interrupteur suit l'état du jeu |
| SCM | `v_master_mode_set_scm` | natif | check bouton : son interrupteur suit l'état du jeu |
| Découplé | `v_ifcs_vector_decoupling_toggle` | natif, sinon touches `C` | check bouton : son interrupteur suit l'état du jeu |
| G-safe | `v_ifcs_toggle_gforce_safety` | natif | check bouton : son interrupteur suit l'état du jeu |
| ESP | `v_ifcs_toggle_esp` | natif | check bouton : son interrupteur suit l'état du jeu |
| Assist. proximité | `v_ifcs_proximity_assist_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Compens. gravité | `v_ifcs_gravity_compensation_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Régulateur | `v_ifcs_throttle_swap_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Limiteur de vitesse | `v_ifcs_speed_limiter_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Limiteur − | `v_ifcs_speed_limiter_down` | natif | maintenir le doigt |
| Limiteur + | `v_ifcs_speed_limiter_up` | natif | maintenir le doigt |
| Saut quantique | `v_toggle_qdrive_engagement` | natif, sinon touches `B` | check bouton : son interrupteur suit l'état du jeu |
| Demande ATC | `v_atc_request` | natif, sinon touches `LAlt+N` |  |
| Amarrage | `v_toggle_docking_request` | natif |  |
| Ping radar | `v_invoke_ping` | natif | appui long : ping automatique toutes les 3 s (appui long à nouveau pour l'arrêter) |

## Combat

*Page non affichée (remplacée par le Deck).*

Affiche : Boucliers, Coque, Groupe, Contre-mesures, Armes, Alertes.

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| Alim. armes | `v_power_toggle_weapons` | natif, sinon touches `P` | check bouton : son interrupteur suit l'état du jeu |
| Alim. boucliers | `v_power_toggle_shields` | natif, sinon touches `O` | check bouton : son interrupteur suit l'état du jeu |
| Alim. propulseurs | `v_power_toggle_thrusters` | natif, sinon touches `I` | check bouton : son interrupteur suit l'état du jeu |
| Mode canons | `v_set_guns_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Mode scan | `v_set_scan_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Cardans verrouillés | `v_weapon_gimbals_state_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Tir décalé | `v_weapon_staggered_fire_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Lignes de visée | `v_weapon_pip_prec_line_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Leurres | — | touches `H` |  |
| Bruit | — | touches `J` |  |
| Ping radar | `v_invoke_ping` | natif | appui long : ping automatique toutes les 3 s (appui long à nouveau pour l'arrêter) |
| Héler | `v_target_hail` | natif |  |
| Tourelle 1 | `v_enter_remote_turret_1` | natif |  |
| Tourelle 2 | `v_enter_remote_turret_2` | natif |  |
| Tourelle 3 | `v_enter_remote_turret_3` | natif |  |

## Minage

*Page non affichée (remplacée par le Deck).*

Affiche : Hydrogène, Boucliers, Alertes.

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| Mode minage | `v_set_mining_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Type de laser | `v_toggle_mining_laser_type` | natif |  |
| Module 1 | `v_mining_use_consumable1` | natif |  |
| Module 2 | `v_mining_use_consumable2` | natif |  |
| Module 3 | `v_mining_use_consumable3` | natif |  |
| Scanner | `v_scanning_trigger_scan` | natif | maintenir le doigt |
| Focus scan − | `v_dec_scan_focus_level` | natif |  |
| Focus scan + | `v_inc_scan_focus_level` | natif |  |
| Mode vol | `v_set_flight_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Mode scan | `v_set_scan_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Ping radar | `v_invoke_ping` | natif | appui long : ping automatique toutes les 3 s (appui long à nouveau pour l'arrêter) |
| Feux | `v_lights` | natif, sinon touches `L` | check bouton : son interrupteur suit l'état du jeu |
| Train | `v_toggle_landing_system` | natif, sinon touches `N` | check bouton : son interrupteur suit l'état du jeu |

## Salvage

*Page non affichée (remplacée par le Deck).*

Affiche : Boucliers, Coque.

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| Mode salvage | `v_set_salvage_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Toutes les têtes | `v_salvage_focus_all_heads` | natif |  |
| Tête gauche | `v_salvage_focus_left` | natif |  |
| Tête droite | `v_salvage_focus_right` | natif |  |
| Fracture | `v_salvage_focus_fracture` | natif |  |
| Désintégration | `v_salvage_focus_disintegrate` | natif |  |
| Modificateurs | `v_salvage_cycle_modifiers_focused` | natif |  |
| Écart − | `v_salvage_decrease_beam_spacing` | natif |  |
| Écart + | `v_salvage_increase_beam_spacing` | natif |  |
| Axe de l'écart | `v_salvage_toggle_beam_spacing_axis` | natif |  |
| Mode cardan | `v_salvage_toggle_gimbal_mode` | natif |  |
| Recentrer | `v_salvage_reset_gimbal` | natif |  |
| Rayon tracteur − | `tractor_beam_vehicle_decrease_distance` | natif |  |
| Rayon tracteur + | `tractor_beam_vehicle_increase_distance` | natif |  |
| Mode vol | `v_set_flight_mode` | natif | check bouton : son interrupteur suit l'état du jeu |
| Feux | `v_lights` | natif, sinon touches `L` | check bouton : son interrupteur suit l'état du jeu |
| Train | `v_toggle_landing_system` | natif, sinon touches `N` | check bouton : son interrupteur suit l'état du jeu |

## Personnage

*Page non affichée (remplacée par le Deck).*

Affiche : Santé, Oxygène, Faim, Soif, Corps (Temp. corps, Cœur), Environnement (Temp. extérieure, Radiations, Pression, Gravité, Air respirable), Pilote, Keep Alive, Journal.

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| mobiGlas | `mobiglas` | natif, sinon touches `F1` |  |
| Carte stellaire | `v_starmap` | natif, sinon touches `F2` |  |
| Lampe | `toggle_flashlight` | natif, sinon touches `T` |  |
| Accroupi / debout | — | touches `C` |  |
| Essuyer la visière | `visor_wipe` | natif |  |
| Casque | `toggleEquipHelmet` | natif |  |
| Recentrer la tête | `headtrack_recenter_device` | natif |  |
| Saluer de la main | `emote_wave` | natif |  |
| Salut militaire | `emote_salute` | natif |  |
| Applaudir | `emote_clap` | natif |  |
| Danser | `emote_dance` | natif |  |
| Acclamer | `emote_cheer` | natif |  |
| Montrer | `emote_point` | natif |  |
| S'asseoir | `emote_sit` | natif |  |
| Attendre | `emote_wait` | natif |  |

## Énergie

*Page non affichée (remplacée par le Deck).*

Affiche : panneau d'énergie (PWR, WPN, THR, SHLD, COOL, RADAR, QUANTIQUE, REFROID., CAPTEURS, SUPPORT VIE, GRAVITÉ).

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| Prêt au vol | `v_flightready` | natif |  |
| Mode quantique | `v_set_quantum_mode` | natif |  |
| Saut quantique | `v_toggle_qdrive_engagement` | natif, sinon touches `B` |  |
| Mode scan | `v_set_scan_mode` | natif |  |
| Ping radar | `v_invoke_ping` | natif |  |
| Alim. armes | `v_power_toggle_weapons` | natif, sinon touches `P` |  |
| Armes + | — | touches `F5` |  |
| Armes − | — | touches `LAlt+F5` |  |
| Armes max | — | touches `F5` | touche tenue 800 ms |
| Armes min | — | touches `LAlt+F5` | touche tenue 800 ms |
| Alim. propulseurs | `v_power_toggle_thrusters` | natif, sinon touches `I` |  |
| Moteurs + | — | touches `F6` |  |
| Moteurs − | — | touches `LAlt+F6` |  |
| Moteurs max | — | touches `F6` | touche tenue 800 ms |
| Moteurs min | — | touches `LAlt+F6` | touche tenue 800 ms |
| Alim. boucliers | `v_power_toggle_shields` | natif, sinon touches `O` |  |
| Boucliers + | — | touches `F7` |  |
| Boucliers − | — | touches `LAlt+F7` |  |
| Boucliers max | — | touches `F7` | touche tenue 800 ms |
| Boucliers min | — | touches `LAlt+F7` | touche tenue 800 ms |
| Vaisseau on/off | `v_power_toggle` | natif, sinon touches `U` |  |
| Répartition égale | — | touches `F8` |  |
| Puissance − | — | touches `F9` |  |
| Puissance + | — | touches `F10` |  |

## Vaisseau

Affiche : Vaisseau, Modèle, Alimentation.

| Bouton | Action du jeu | Voie | Particularité |
| --- | --- | --- | --- |
| Vaisseau on/off | `v_power_toggle` | natif, sinon touches `U` | check bouton : son interrupteur suit l'état du jeu |
| Portes | `v_toggle_all_doors` | natif | check bouton : son interrupteur suit l'état du jeu |
| Verrous | `v_toggle_all_doorlocks` | natif | check bouton : son interrupteur suit l'état du jeu |
| Feux | `v_lights` | natif, sinon touches `L` | check bouton : son interrupteur suit l'état du jeu |
| ATC zone de chargement | `v_atc_loading_area_request` | natif |  |
| Verrouiller les sas | `v_lock_all_ports` | natif |  |
| Vision nocturne | `v_light_amplification_toggle` | natif | check bouton : son interrupteur suit l'état du jeu |
| Mode précédent | `v_operator_mode_cycle_back` | natif |  |
| Mode suivant | `v_operator_mode_cycle_forward` | natif |  |
| Déverrouiller les sas | `v_unlock_all_ports` | natif | appui long |
| Sortie d'urgence | `v_emergency_exit` | natif | appui long |
| Éjection | `v_eject` | natif | appui long |
| Autodestruction | `v_self_destruct` | natif | double confirmation |

## Diagnostic

![Page Diagnostic sur une tablette](captures/diag-tablette.png)

Affiche : Liaison, État du jeu, Mode de jeu, FPS, Trame, GPU, VRAM, Ping, Pertes, FPS serveur, Shard, Journal.

## Boutons disponibles hors des pages

Ces boutons existent dans `actions.json` mais ne sont placés sur aucune page. Ajoute-les dans `layout.json` si tu en as besoin.

| Identifiant | Bouton | Action du jeu |
| --- | --- | --- |
| `gear_down` | Sortir le train | `v_deploy_landing_system` |
| `gear_up` | Rentrer le train | `v_retract_landing_system` |
| `transform` | Transformation | `v_transform_cycle` |
| `hud` | HUD avancé | `v_flight_advanced_hud_toggle` |
| `refuel_mode` | Mode ravitaillement | `v_set_refuel_mode` |
| `power_on` | Allumer | `v_power_set_on` |
| `power_off` | Tout éteindre | `v_power_set_off` |
| `doors_close` | Fermer les portes | `v_close_all_doors` |
| `doors_open` | Ouvrir les portes | `v_open_all_doors` |
| `doors_lock` | Verrouiller | `v_lock_all_doors` |
| `doors_unlock` | Déverrouiller | `v_unlock_all_doors` |
| `stability` | Stabilité | `v_ifcs_stability_toggle` |
| `gmeter_reset` | Remise à zéro G max | `v_ifcs_reset_gmeter_max` |
| `jettison` | Larguer la cargaison | `v_jettison_volatile_cargo` |
| `ptt` | Parler (radio) | `foip_pushtotalk` |
| `ptt_proximity` | Parler (proximité) | `foip_pushtotalk_proximity` |

## Deck

Affichage principal, ouvert au démarrage : ses pages sont les premiers onglets de la barre, avant Vaisseau, Diagnostic et Debug. C'est un Stream Deck dans la page, avec les profils de StarDeck (plugin Stream Deck officiel de CIG), importés dans `deck.json` : 9 modèles, pages PILOT, SHIP, WEP, IFCS, SELF, SOCIAL, MINE, SALV, SCAN et dossiers d'émotes, 1 129 touches en tout. Chaque touche d'action ou interrupteur utilise le bouton `sdk:<action>` de l'action du jeu (voie *natif*, protections reprises d'`actions.json`, appui long pour les actions dangereuses). Voir le [guide](guide.md#onglet-deck).

## Debug

Dernier onglet, ajouté par GroTouch, toujours présent. Il affiche en vrac toutes les valeurs de télémétrie du schéma, tous les boutons de `actions.json` (avec action du jeu, puis raccourcis clavier simulés), un bouton par action native du jeu (`sdk:<action>`, liste officielle de CIG), les automatismes du PC et le journal. Voir le [guide](guide.md#onglet-debug).

## Protections

- **Appui long** : garde le doigt posé jusqu'à ce que la barre rouge se remplisse (1,5 s par défaut). Lever le doigt avant annule.
- **Double confirmation** : un premier appui ouvre une fenêtre de confirmation ; il faut confirmer dans les 5 secondes.
- Ces contrôles sont faits par le serveur, pas seulement par la page.
