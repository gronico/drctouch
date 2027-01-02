#!/usr/bin/env python3
"""Importe les tables de StarDeck (plugin Stream Deck officiel de CIG) dans DRCTouch.

Usage :
    git clone https://github.com/cig-oss/sc-stardeck-plugin /tmp/sc-stardeck-plugin
    python3 scripts/import-stardeck.py /tmp/sc-stardeck-plugin

Écrit internal/config/defaults/deck.json : le catalogue des valeurs (fields.toml),
les libellés des actions (actions.toml + assets.toml), les règles de changement
de page automatique et les profils des deux modèles de DRCTouch, Tablette (le
Stream Deck + XL de StarDeck : profiles.toml et profiles/plus-xl.toml) et Mobile,
convertis pour DRCTouch :

  - chemins de télémétrie renommés comme dans DRCTouch (vehicle.state → vehicle) ;
  - une touche qui tape une touche libre du clavier (press_kind = "keys") perd
    cet appui : DRCTouch n'envoie que des boutons de sa liste blanche ;
  - les icônes de l'interface du jeu (tools/sc-icons) et l'emblème de StarDeck
    (tools/brand) sont copiés dans internal/web/static/sc-icons, avec leur
    licence (LICENSE.md, à garder avec les fichiers) ; chaque action reçoit son
    icône (« glyph » d'assets.toml, « danger » pour la dessiner en rouge) et
    chaque dossier la sienne (« icon ») ;
    la police de CIG n'est pas reprise ;
  - les libellés affichés (modèles, pages, touches, actions, valeurs) sont traduits en
    français d'après scripts/stardeck-fr.json ; les identifiants restent ceux de CIG ;
  - la vitesse reste en m/s, comme le HUD du jeu (FIELD_OVERRIDES) ;
  - les touches de page (PILOTE, BORD, ARMES…) sont retirées : les onglets de
    DRCTouch font la même chose (drop_tab_keys) ;
  - la page ARMES est réunie avec BORD (merge_weapons), puis la page IFCS
    (merge_ifcs), sans bandes tactiles sur BORD ;
  - le modèle Mobile est celui de DRCTouch, pas celui de StarDeck : 9×3 touches,
    prises sur la Tablette (build_mobile, MOBILE_PAGES) ;
  - les pages MINAGE, RÉCUP et SCAN sont réunies avec PILOTE : sa zone Mode OP change de
    touches avec le mode opérateur (merge_modes, « modes » d'une page).

Aucune dépendance : Python 3.11+ (tomllib).
"""

import json
import pathlib
import re
import shutil
import subprocess
import sys
import tomllib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "internal" / "config" / "defaults" / "deck.json"
FR = ROOT / "scripts" / "stardeck-fr.json"
ICONS = ROOT / "internal" / "web" / "static" / "sc-icons"

# Règles de changement de page de StarDeck, sauf minage, salvage et scan (BORD, place_modes) et l'artilleur (« Ship Weapons » dans
# StarDeck, page réunie avec BORD : merge_weapons) (crates/sc-streamdeck/src/switching.rs,
# SwitchRules::default, context.rs Delays::default, life.rs DEFAULT_TIMEOUT,
# switching.rs DEFAULT_MANUAL_RETURN). « same » = même page que la règle de repli.
SWITCH = {
    "pilot": "Flight", "space": "same", "crew": "Ship", "gunner": "Ship",
    "on_foot": "On Foot", "eva": "same", "mining": "Ship", "salvage": "Ship",
    "scanning": "Ship", "submodes_from_crew": True,
    "switch_ms": 1000, "altitude_ms": 3000, "manual": "stay", "return_s": 30,
    "dead_timeout_s": 30, "stale_s": 5,
}

# Valeurs que DRCTouch affiche autrement que StarDeck. La vitesse reste en m/s,
# l'unité du jeu (proto : « meters per second ») et de son HUD, au lieu des km/h de StarDeck ; au-delà de 10 000 m/s, en milliers
# (« 12k »), comme l'altitude.
FIELD_OVERRIDES = {
    "speed": {
        "unit": "m/s", "precision": 0, "transform": None,
        "summarize": {"threshold": 10000, "divisor": 1000, "suffix": "k", "precision": 1},
        "compact": {"precision": 0, "summarize_precision": 0},
    },
    # StarDeck demande les neuf systèmes allumés : jamais vrai sur un vaisseau qui n'en a que huit.
    "pwr_all": {"path": "vehicle.power.powerplants", "extract": None},
    # Seuils du corps choisis par Nicolas, au lieu de ceux de StarDeck ; « alarm » : le niveau d'un oui ou non.
    "hunger": {"low": {"warning": 35, "danger": 20, "critical": 10}},
    "thirst": {"low": {"warning": 35, "danger": 20, "critical": 10}},
    "oxygen": {"low": {"warning": 80, "danger": 50, "critical": 25}},
    "intoxication": {"high": {"warning": 2, "danger": 3}},
    "breathable": {"alarm": {"off": "danger"}},
}

# Seul modèle repris de StarDeck, le Stream Deck + XL : c'est la Tablette de DRCTouch.
SOURCE_MODEL = "plus-xl"

# Ordre des commandes d'IFCS sur BORD (merge_ifcs) ; les autres touches suivent.
IFCS_ORDER = [
    "v_ifcs_speed_limiter_down", "ifcs_speed_limiter", "v_ifcs_speed_limiter_up", "ifcs_g_safe", "ifcs_esp",
    "ifcs_prox_assist", "ifcs_gravity_comp", "ifcs_core", "ifcs_command_behaviour", "ifcs_stability", "ifcs_wind_comp",
]

# Pages du modèle Mobile (build_mobile), sans la rangée Mode OP de BORD, au-dessus (mode_row) : trois rangées de neuf touches, nommées par leur
# valeur, leur action, leur cible ou leur type ; « . » : place vide. Pouces à gauche et à
# droite, jauges, voyants et statut au centre. Dans les dossiers, 0,0 reste à RETOUR (deck.js).
MOBILE_PAGES = {
    "Flight": [
        "master-mode quantum-drive speed shields hull h2_fuel qt_fuel . transformation",
        "gear vtol lights annunciators . . v_eject . .",
        "v_atc_request v_invoke_ping boost . . . v_emergency_exit light_amp v_flightready",
    ],
    "Ship": [
        ". doors_open turret_exit v_enter_remote_turret_1 v_enter_remote_turret_2 v_enter_remote_turret_3 ifcs_g_safe ifcs_esp ifcs_prox_assist",
        "v_toggle_all_portlocks ifcs_coupled ifcs_cruise v_emergency_exit . v_self_destruct ifcs_gravity_comp . .",
        "pwr_weapons pwr_engines pwr_shields Settings . . . v_toggle_docking_request v_target_hail",
    ],
    "On Foot": [
        "health heart_rate oxygen mobiglas v_starmap pc_pit_inventory . . v_emergency_exit",
        "hunger body_temp gravity toggleEquipHelmet visor_wipe toggle_flashlight group-tabs . .",
        "breathable . . headtrack_enabled headtrack_recenter_device foip_viewownplayer . . .",
    ],
    "Misc": [
        "foip_cyclechannel hmd_toggle hmd_theater_mode_toggle alert-row . . keepalive hmd_recenter debug",
        ". . . . . . . . .",
        ". . . . . . . . .",
    ],
    "Settings": [
        ". . . . ifcs_core ifcs_command_behaviour ifcs_stability ifcs_wind_comp v_flight_advanced_hud_toggle",
        ". . v_set_refuel_mode . . v_atc_request . . .",
        ". . . . . . . . .",
    ],
}

# Pages de StarDeck réunies avec PILOTE (merge_modes), puis BORD (place_modes), par mode opérateur du jeu.
MODE_PAGES = {"MINING": "Mining", "SALVAGE": "Salvage", "SCANNING": "Scanning"}

# Bloc de voyants de PILOTE (group_lamps) : ses voyants, dans l'ordre du cockpit, sa largeur en cases sur chaque
# modèle, puis les touches de BORD qui prennent les cases libérées sur la Tablette. Sur celle-ci,
# QUANTIQUE est au-dessus de MODE OP et ÉJECTION quitte BORD.
LAMPS = ["ann_pwr", "ann_wpn", "ann_thr", "ann_shld", "ann_cool", "ann_qdrv", "ann_radr", "ann_prox", "ann_hit", "ann_misl"]
LAMPS_WIDTH = {"tablette": 4, "mobile": 3}
LAMPS_BESIDE = ["v_eject"]

# BORD sur la Tablette (arrange_ship) : armes (remplacées par la rangée Mode OP), énergie, tourelles et vol, puis IFCS, qui devient la
# rangée d'interrupteurs à bascule (ship_blocks). AMARRAGE et HÉLER (SHIP_LAST) y ont leur place. SHIP_TO_FLIGHT : ses touches qui passent
# sur PILOTE, au bout de la 3e rangée. SHIP_DROPPED : ses touches retirées, celles de PILOTE, G-MÈTRE, MODE OP, PROX ATT, ATMO, JEU, VERROUS
# (sans effet dans le jeu), GSF BST et FREIN (à lire seulement, le jeu n'a pas d'action pour les changer).
SHIP_DROPPED = {"gear", "vtol", "transformation", "lights", "light_amp", "g_current", "operator-mode", "ifcs_prox_assist_landing", "flight-instrument", "status", "doors_lock", "pwr_all",
                "v_ifcs_speed_limiter_down", "v_ifcs_speed_limiter_up", "ifcs_g_safe_boost_off", "ifcs_spacebrake_boost"}
SHIP_TO_FLIGHT = [".", "v_toggle_all_portlocks", "doors_open"]  # « . » : place vide
SHIP_ROWS = [
    "wpn_gimbal wpn_stagger wpn_prec_lines wpn_single_pip wpn_lag_pip wpn_pip_fade wpn_magnified .",
    "v_flightready pwr_shields pwr_engines pwr_weapons . . . v_self_destruct",
    "v_enter_remote_turret_1 v_enter_remote_turret_2 v_enter_remote_turret_3 v_set_refuel_mode ifcs_coupled v_flight_advanced_hud_toggle ifcs_cruise v_emergency_exit",
    "ifcs_g_safe ifcs_esp ifcs_prox_assist ifcs_wind_comp ifcs_gravity_comp ifcs_core ifcs_command_behaviour ifcs_stability",
]

# Rangée Mode OP, la première de BORD (place_modes) : MODE OP, puis à partir de la 2e colonne les touches de visée et, à leur
# place, celles de chaque mode (« . » : place vide, sur la Tablette seulement). Mobile a la place d'en montrer plus (MODE_MOBILE).
MODE_ROW = "operator-mode wpn_gimbal wpn_stagger wpn_prec_lines wpn_single_pip wpn_lag_pip wpn_pip_fade wpn_magnified".split()
MODE_KEYS = {
    "MINING": ["v_mining_use_consumable1", "v_mining_use_consumable2", "v_mining_use_consumable3", "v_mining_use_permanent_modifier",
               "v_toggle_mining_laser_type", "v_jettison_volatile_cargo"],
    "SALVAGE": ["v_salvage_cycle_modifiers_left", ".", "v_salvage_focus_all_heads", "v_salvage_focus_fracture", "v_salvage_focus_disintegrate",
                "v_salvage_toggle_gimbal_mode", ".", "v_salvage_cycle_modifiers_right"],
    "SCANNING": ["v_scanning_trigger_scan", "FOCUS"],
}
# Mode RÉCUP : les deux modificateurs deviennent une touche par tête (GAUCHE ou DROITE, et MODULE dessous), et GRATTAGE, que la page de StarDeck
# n'a pas, s'ajoute. MODE_DROPPED : ses touches retirées, encore dans Diagnostic.
SALVAGE_KEYS = {
    "v_salvage_cycle_modifiers_left": {"x": 0, "y": 0, "kind": "salvage-head", "game_action": "v_salvage_cycle_modifiers_left", "head": "left"},
    "v_salvage_cycle_modifiers_right": {"x": 0, "y": 0, "kind": "salvage-head", "game_action": "v_salvage_cycle_modifiers_right", "head": "right"},
    "v_salvage_focus_all_heads": {"x": 0, "y": 0, "kind": "trigger", "game_action": "v_salvage_focus_all_heads"},
}
MODE_DROPPED = {"v_salvage_cycle_modifiers_structural"}
# Mode MISSILES, ajouté par DRCTouch (mode_row) : le jeu n'a pas d'action native, chaque touche nomme un bouton d'actions.json. La colonne de la
# rangée est la même sur les deux modèles : les missiles à gauche, les contre-mesures (« left » : ce qui reste) à droite.
MISSILE_KEYS = {
    1: {"button": "missile_minus", "label": "MOINS", "glyph": "5-modes/missiles_mode__derived_minus.svg"},
    2: {"button": "missile_plus", "label": "PLUS", "glyph": "5-modes/missiles_mode__derived_plus.svg"},
    3: {"button": "missile_reset", "label": "RAZ", "glyph": "5-modes/v_salvage_cycle_modifiers_left__icon_common_reset.svg"},
    4: {"button": "missile_type", "label": "TYPE SUIV", "glyph": "5-modes/v_operator_mode_cycle_forward__arrow_encased_carat_right.svg"},
    7: {"button": "decoy", "label": "LEURRE", "glyph": "8-other/countermeasures__Engineering_Icon_ItemCountermeasure.svg", "left": "decoy"},
    8: {"button": "noise", "label": "BRUIT", "glyph": "6-flight/v_ifcs_wind_compensation_toggle__icon_common_signal_strength.svg", "left": "noise"},
}
# Icônes de MOINS et PLUS (derived_icons) : le missile de CIG, décalé à gauche, et le signe à sa droite.
MISSILE_ICON = "5-modes/missiles_mode__missile_bomb.svg"
MISSILE_SIGNS = {
    "minus": '<rect x="21" y="14.4" width="10" height="3.2"/>',
    "plus": '<rect x="21" y="14.4" width="10" height="3.2"/><rect x="24.4" y="11" width="3.2" height="10"/>',
}
MODE_MOBILE = {"MINING": ["v_scanning_trigger_scan"]}
# Page debout, BORD de Mobile se replie par blocs de cinq colonnes (5×8), pas de trois comme les autres pages.
SHIP_FOLD = 5
# FOCUS + et FOCUS − en une touche : glisser vers le haut ou le bas.
FOCUS = {"kind": "trigger", "label": "FOCUS", "slide": {"up": "v_inc_scan_focus_level", "down": "v_dec_scan_focus_level"}}
# Touches de PILOTE qui passent sur la dernière rangée de BORD.
SHIP_LAST = {"v_toggle_docking_request": (5, 1), "v_target_hail": (4, 1)}  # leur place sur la Tablette, avant que le bloc ÉNERGIE ne prenne sa 2e rangée

SHIP_EDGE = {"v_emergency_exit": (8, 0), "v_self_destruct": (8, 2)}  # au bord droit de BORD, sur sa grille finale de neuf colonnes
# Dossiers de Mobile que la Tablette n'a pas : page d'où ils s'ouvrent et icône.
MOBILE_FOLDERS = {
    "Settings": ("Ship", None),
}

# À PIED (On Foot) réunie avec SOCIAL (Social) sur la Tablette, 9×5 (merge_social) : état du corps et milieu, réunis ensuite en un bandeau
# (GAUGE_GROUPS), puis équipement, suivi de tête et caméra. Les onglets des émotes (FOOT_TABS) prennent la rangée suivante, et les émotes les
# deux dernières (emote_groups). « . » : place vide ; THIRST, INTOXICATION, RADIATIONS, TEMP EXT et PRESSION (FOOT_PAIRED) rejoignent une autre jauge.
FOOT_ROWS = [
    "health heart_rate oxygen body_temp hunger gravity breathable . v_emergency_exit",
    "mobiglas v_starmap pc_pit_inventory toggleEquipHelmet visor_wipe toggle_flashlight headtrack_enabled headtrack_recenter_device foip_viewownplayer",
]
FOOT_FOLDERS = {"Signal", "Happy", "Hostile", "Mood"}  # leurs touches de dossier deviennent les onglets
FOOT_TABS = {"kind": "group-tabs", "w": 9, "always_open": True}
TABS_MOBILE = {"w": 3, "h": 2}  # sur Mobile : un bloc de deux sur deux, aucun groupe ouvert au départ
FOOT_PAIRED = {"thirst", "intoxication", "ambient_radiation", "ext_temp", "pressure"}
# DIVERS (Misc), page de DRCTouch ajoutée après À PIED : ses touches, prises à SOCIAL, KEEP ALIVE, le bloc des alertes et DEBUG (MISC_OWN), et les cartes sous elles.
MISC_ROWS = ["foip_cyclechannel hmd_toggle hmd_theater_mode_toggle hmd_recenter keepalive alert-row . . debug"]
MISC_CARDS = ["perf", "courbes"]
MISC_OWN = {"keepalive": {"kind": "keepalive"}, "alert-row": {"kind": "alert-row", "w": 3}, "debug": {"kind": "debug"}}

# Touches d'À PIED et de SOCIAL retirées : les bandeaux du haut et du bas les montrent déjà, PILOTE et BORD les ont, ou elles n'y
# servent pas (PARLER et PARL PROX, encore dans Diagnostic).
FOOT_DROPPED = {"pilot", "mission", "locomotion", "crew_role", "uec", "status", "operator-mode", "v_invoke_ping", "v_atc_request", "v_atc_loading_area_request",
                "v_target_hail", "v_toggle_docking_request", "foip_pushtotalk", "foip_pushtotalk_proximity"}

# EXIT, ajoutée par DRCTouch à côté des tourelles : le jeu n'a pas d'action native pour en sortir, la touche nomme un bouton d'actions.json.
# Un appui long force la sortie, comme SORTIE. Sur la Tablette, ship_blocks la met dans le cadre des tourelles.
TURRET_EXIT = {"kind": "trigger", "button": "turret_exit", "label": "EXIT", "glyph": "4-seat/v_emergency_exit__marker_icon_area_entrance_exit.svg",
               "long_action": "v_emergency_exit", "long_label": "FORCE"}

# Touches de Mobile que le modèle de la Tablette n'a pas encore quand build_mobile le lit.
MOBILE_EXTRA = [
    {"kind": "folder", "label": "RÉGLAGES", "target": "Settings"},
    TURRET_EXIT,
]

# Icônes choisies par Nicolas parmi celles de StarDeck, à la place de celles d'assets.toml, ou dessinées pour DRCTouch (derived_icons).
GLYPHS = {
    "v_set_refuel_mode": "5-modes/v_set_refuel_mode__icon_services_ship2ship_refuel.svg",
    "v_lights": "3-ship/v_lights__icon_common_ship_headlight.svg",
    "visor_wipe": "2-player/derived_visor_wipe.svg",  # dessinée pour DRCTouch (VISOR_ICON) : celle de StarDeck est la même que CASQUE
    "v_ifcs_command_toggle": "6-flight/v_ifcs_command_toggle__derived_atmo.svg",  # dessinée pour DRCTouch (ATMO_ICON) : un vaisseau au-dessus de l'horizon
    # Dessinées pour DRCTouch (SALVAGE_ICONS) : StarDeck n'a pas d'icône pour ces actions.
    "v_salvage_focus_all_heads": "5-modes/v_salvage_focus_all_heads__derived_scrape.svg",
    "v_salvage_focus_fracture": "5-modes/v_salvage_focus_fracture__derived_fracture.svg",
    "v_salvage_focus_disintegrate": "5-modes/v_salvage_focus_disintegrate__derived_disintegrate.svg",
}
SALVAGE_ICONS = {
    "v_salvage_focus_all_heads": '<path d="M3 2h8v4L9 9H5L3 6zM21 2h8v4l-2 3h-4l-2-3z"/><path d="M6 11h2.4l5.6 11h-2.6zM26 11h-2.4L18 22h2.6z"/><path d="M1 25h9l2-1.6h8l2 1.6h9v5H1z"/>',
    "v_salvage_focus_fracture": '<path d="M2 5h13l-4 7 5 4-5 5 2 6H2z"/><path d="M19 5h11v22H17l-2-6 5-5-5-4z"/>',
    "v_salvage_focus_disintegrate": '<path d="M2 7h11v5h4v4h-4v4h4v5H2z"/><path d="M18 7h4v4h-4zM19 17h4v4h-4zM24 12h3.4v3.4H24zM25 5h2.6v2.6H25zM25 22h3v3h-3zM29 17.5h2v2h-2zM29.4 9h1.8v1.8h-1.8z"/>',
}
VISOR_ICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
<path d="M12 13H52Q59 13 59 21V33Q59 41 52 43L40 51H24L12 43Q5 41 5 33V21Q5 13 12 13Z"/>
<path d="M15 32Q32 13 49 32" stroke-width="4"/>
<path d="M32 45L43 25" stroke-width="5"/>
</svg>
"""
# Icône de DEBUG (DIVERS) : le tracé de l'onglet Diagnostic (PP_ICONS.diag, icons.js).
DEBUG_ICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#fff"><path d="M2 12h4l3-7 4 14 3-7h6v2h-4.7L13 23 9 9l-1.7 5H2z"/></svg>
"""
ATMO_ICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="#fff">
<path d="M29 2H35L38 18L51 26.5V34L38 32L41 37V44L35.5 45L34.5 38H29.5L28.5 45L23 44V37L26 32L13 34V26.5L26 18Z"/>
<path d="M4 59Q32 41 60 59" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
</svg>
"""
# Touches de la Tablette dessinées en interrupteur à bascule (« toggle_style » : « bascule »), par page. Mobile garde le voyant.
BASCULES = {
    "Flight": ["pwr_all"],
}
# PILOTE de la Tablette (flight_screen) : la place de chaque touche sur cinq rangées ; les bascules de FLIGHT_SWITCHES sont réunies sur la troisième.
FLIGHT_SWITCHES = "gear vtol transformation lights light_amp".split()
FLIGHT_PLACES = {
    "flight-core": (0, 0), "v_eject": (7, 0), "v_emergency_exit": (8, 0),
    "annunciators": (0, 1), "v_toggle_all_portlocks": (7, 1), "doors_open": (8, 1),
    "v_atc_request": (0, 3), "v_invoke_ping": (1, 3),
    "master-mode": (0, 4), "quantum-drive": (1, 4), "pwr_all": (2, 4),
}

FLIGHT_COLUMNS, FLIGHT_WIDE = 9, {"flight-core": 5, "annunciators": 5, "pwr_all": 2}  # colonnes de la page, et blocs élargis
# Automatisme du PC allumé ou éteint par un appui long sur une touche (« long », comme dans layout.json).
LONG_PRESS = {"v_invoke_ping": "autoping"}
# Touche qui en réunit deux : l'autre action part par un appui long, écrit sur la touche (« long_label »).
LONG_ACTION = {"v_atc_request": ("v_atc_loading_area_request", "CARGO")}

# Réglage du vaisseau basculé par un appui long sur une jauge de PILOTE (« hold ») ; sa touche quitte la page.
HOLD_PRESS = {"speed": "ifcs_speed_limiter"}
# Actions tenues en glissant le doigt vers le haut ou le bas sur une jauge (« slide »).
# Bouton d'actions.json tenu avec le doigt sur la jauge BOOST.
BOOST_BUTTON = "boost"
SLIDE_PRESS = {"speed": {"up": "v_ifcs_speed_limiter_up", "down": "v_ifcs_speed_limiter_down"}}

# Réglages de touche qui feraient taper une touche libre au PC : refusés.
DROPPED_SETTINGS = {"press_keys"}


def rename(path: str) -> str:
    """Chemin du SDK → chemin DRCTouch (state.DefaultMapping)."""
    if path.startswith("vehicle.state."):
        return "vehicle." + path[len("vehicle.state."):]
    if path == "vehicle.state":
        return "vehicle"
    return path


def convert_field(f: dict) -> tuple[str, dict]:
    out = {}
    for k, v in f.items():
        if k == "id":
            continue
        if k == "path":
            out["path"] = rename(v)
        elif k == "extract":
            out["extract"] = re.sub(r"vehicle\.state\.", "vehicle.", v)
        elif k == "long_label":
            out["long"] = v
        elif k == "access":
            # Cycle : une action pour sortir, une autre pour rentrer (transformation).
            if isinstance(v, dict) and "Cycle" in v:
                out["cycle"] = {"forward": v["Cycle"]["forward"], "back": v["Cycle"]["back"]}
            if isinstance(v, dict) and "Toggle" in v:
                t = v["Toggle"]
                if isinstance(t, dict):
                    out["toggle"] = t["action"]
                    if t.get("invert"):
                        out["invert"] = True
                else:
                    out["toggle"] = t
        else:
            out[k] = v
    return f["id"], out


def convert_key(k: dict, dropped: list, where: str) -> dict:
    col, row = (int(x) for x in k["at"].split(","))
    out = {"x": col, "y": row}
    if "kind" in k:
        out["kind"] = k["kind"]
    elif "action" in k:
        out["kind"] = k["action"]  # boost, flight-instrument, master-mode…
    for name in ("field", "game_action", "target", "label", "also"):
        if name in k:
            out[name] = k[name]
    settings = dict(k.get("settings", {}))
    for name in DROPPED_SETTINGS & settings.keys():
        dropped.append(f"{where} {k['at']} : {name}={settings.pop(name)!r}")
        if settings.get("press_kind") == "keys":
            settings.pop("press_kind")
    if settings:
        out["settings"] = settings
    return out


def convert_page(p: dict, dropped: list, deck: str) -> dict:
    out = {"name": p["name"], "label": p.get("label", p["name"].upper())}
    if "parent" in p:
        out["parent"] = p["parent"]
    # Icône d'un dossier : chemin sous sc-icons/ (copie de tools/sc-icons).
    if "icon" in p:
        out["icon"] = p["icon"]
    out["keys"] = [convert_key(k, dropped, f"{deck}/{p['name']}") for k in p.get("key", [])]
    dials = []
    for d in p.get("dial", []):
        x = {"at": d["at"], "dial": d["dial"]}
        if d.get("settings"):
            x["settings"] = d["settings"]
        dials.append(x)
    if dials:
        out["dials"] = dials
    return out


def apply_fr(fields: dict, acts: dict, decks: list) -> list[str]:
    """Traduit les libellés affichés ; renvoie ce qui manque dans stardeck-fr.json."""
    fr = json.loads(FR.read_text(encoding="utf-8"))
    missing = []
    for fid, f in fields.items():
        t = fr["fields"].get(fid)
        if not t:
            missing.append(f"valeur {fid}")
            continue
        f["label"], f["long"] = t["label"], t["long"]
        if "words" in t:
            f["words"] = {**f.get("words", {}), **t["words"]}
        for k in ("short", "levels"):
            if k in t:
                f[k] = t[k]
        if f.get("unit") in fr["units"]:
            f["unit"] = fr["units"][f["unit"]]
    for name, a in acts.items():
        if name in fr["actions"]:
            a["label"] = fr["actions"][name]
        else:
            missing.append(f"action {name}")
        if a["category"] in fr["categories"]:
            a["category"] = fr["categories"][a["category"]]
        else:
            missing.append(f"catégorie {a['category']}")
    for d in decks:
        d["label"] = fr["models"].get(d["id"], d["label"])
        for p in d["pages"]:
            if p["name"] in fr["pages"]:
                p["label"] = fr["pages"][p["name"]]
            else:
                missing.append(f"page {p['name']}")
            for k in p["keys"]:
                for holder, key in ((k, "label"), (k.get("settings", {}), "label_text")):
                    if key in holder:
                        if holder[key] in fr["key_labels"]:
                            holder[key] = fr["key_labels"][holder[key]]
                        else:
                            missing.append(f"libellé {holder[key]}")
    return missing


def apply_overrides(fields: dict) -> None:
    """Applique FIELD_OVERRIDES ; None retire le réglage de StarDeck."""
    for fid, over in FIELD_OVERRIDES.items():
        f = fields.get(fid)
        if f is None:
            continue
        for k, v in over.items():
            if v is None:
                f.pop(k, None)
            else:
                f[k] = v


def drop_tab_keys(decks: list) -> None:
    """Retire les touches de page : chaque page a déjà son onglet.

    Sur la Tablette, elles remplissaient la première colonne : elle disparaît, et
    les autres touches avancent d'une place. Dans un dossier, la place 0,0 reste à la
    touche RETOUR que deck.js y met : les actions se suivent juste après.
    """
    for d in decks:
        for p in d["pages"]:
            p["keys"] = [k for k in p["keys"] if k["kind"] != "page"]
        if any(k["x"] == 0 for p in d["pages"] for k in p["keys"]):
            continue
        d["columns"] -= 1
        for p in d["pages"]:
            for k in p["keys"]:
                k["x"] -= 1
            if p.get("folder"):
                actions = sorted((k for k in p["keys"] if k["kind"] == "trigger"), key=lambda k: (k["y"], k["x"]))
                for i, k in enumerate(actions, start=1):
                    k["y"], k["x"] = divmod(i, d["columns"])


def content(k: dict) -> dict:
    """Une touche sans sa place."""
    return {n: v for n, v in k.items() if n not in ("x", "y")}


def merge_weapons(decks: list) -> None:
    """Réunit la page ARMES (Ship Weapons) avec BORD (Ship), puis la supprime.

    Passent sur BORD, dans ses places vides, les touches qui ne sont ni sur PILOTE ni
    sur BORD : les commandes d'abord, puis les voyants. Les autres touches ne bougent pas.
    """
    for d in decks:
        pages = {p["name"]: p for p in d["pages"]}
        weapons = pages.get("Ship Weapons")
        if weapons is None:
            continue
        ship = pages["Ship"]["keys"]
        known = [content(k) for k in pages["Flight"]["keys"] + ship]
        used = {(k["x"], k["y"]) for k in ship}
        free = [(x, y) for y in range(d["rows"]) for x in range(d["columns"]) if (x, y) not in used]
        moved = sorted((k for k in weapons["keys"] if content(k) not in known),
                       key=lambda k: (k["kind"] == "annunciator", k["y"], k["x"]))
        if len(moved) > len(free):
            raise SystemExit(f"{d['id']} : pas assez de place sur BORD pour les touches d'ARMES")
        for k, (x, y) in zip(moved, free):
            k["x"], k["y"] = x, y
            ship.append(k)
        d["pages"].remove(weapons)


def merge_ifcs(decks: list) -> None:
    """Réunit la page IFCS (Ship IFCS) avec BORD (Ship), puis la supprime.

    BORD a alors sa propre grille, large de 8 touches : celles d'IFCS qui ne sont ni sur
    PILOTE ni sur BORD vont dans de nouvelles rangées, sous les autres. Les bandes
    tactiles de la Tablette quittent BORD pour leur laisser la hauteur : les autres pages les ont.
    """
    def rank(k: dict) -> int:
        name = k.get("field") or k.get("game_action")
        return IFCS_ORDER.index(name) if name in IFCS_ORDER else len(IFCS_ORDER)

    for d in decks:
        pages = {p["name"]: p for p in d["pages"]}
        ifcs = pages.get("Ship IFCS")
        if ifcs is None:
            continue
        ship = pages["Ship"]
        known = [content(k) for k in pages["Flight"]["keys"] + ship["keys"]]
        moved = sorted((k for k in ifcs["keys"] if content(k) not in known), key=lambda k: (rank(k), k["y"], k["x"]))
        for i, k in enumerate(moved):
            k["x"], k["y"] = i % 8, d["rows"] + i // 8
        page = {"name": ship["name"], "label": ship["label"], "columns": 8,
                "rows": d["rows"] + (len(moved) + 7) // 8, "keys": ship["keys"] + moved}
        d["pages"] = [page if p is ship else p for p in d["pages"] if p is not ifcs]


def drop_dials(decks: list) -> None:
    """Retire les bandes tactiles qui répètent le reste de l'écran ; les deux INSTRUMENTS deviennent une zone d'affichage.

    MISSION : le bandeau du haut la montre. VAISSEAU : ses valeurs sont dans les touches du haut.
    JEU : le bandeau du bas et la page DIVERS les montrent. NAVIGATION : le bandeau du haut montre le lieu, la
    touche QUANTIQUE et l'onglet Cockpit le voyage. PILOTE : lieu, juridiction et zone sont dans le bandeau du
    haut, CrimeStat et solde dans celui du bas. Page vidée : sans « dials ». « encoders » devient le plus grand nombre de bandes d'une page.
    """
    for d in decks:
        for p in d["pages"]:
            kept = [x for x in p.get("dials", []) if x["dial"] not in ("encoder-pilot", "encoder-mission", "encoder-ship", "encoder-game", "encoder-navigation")]
            p.pop("dials", None)
            if kept:
                p["dials"] = [{"at": 0, "dial": "instruments"}]
        d["encoders"] = max(len(p.get("dials", [])) for p in d["pages"])


def merge_social(decks: list) -> None:
    """Partage SOCIAL (Social) entre À PIED (On Foot), rangée comme FOOT_ROWS, et la nouvelle page DIVERS (Misc, MISC_ROWS), puis la supprime.

    Ses dossiers dépendent alors d'À PIED. Les touches de FOOT_DROPPED sont retirées ; toutes les autres restent.
    """
    def place(by: dict, rows: list) -> list:
        return [{"x": x, "y": y, **content(by[n])} for y, row in enumerate(rows) for x, n in enumerate(row.split()) if n != "."]

    names = {n for row in FOOT_ROWS + MISC_ROWS for n in row.split()} - {".", *MISC_OWN} | FOOT_PAIRED | FOOT_FOLDERS
    label = json.loads(FR.read_text(encoding="utf-8"))["pages"]["Misc"]
    for d in decks:
        pages = {p["name"]: p for p in d["pages"]}
        social, foot = pages["Social"], pages["On Foot"]
        by = {k.get("field") or k.get("game_action") or k.get("target") or k["kind"]: k for k in foot["keys"] + social["keys"]}
        if set(by) - FOOT_DROPPED != names:
            raise SystemExit(f"{d['id']}/À PIED : touches à placer dans FOOT_ROWS : {set(by) - FOOT_DROPPED ^ names}")
        paired = [{"x": 0, "y": len(FOOT_ROWS), **content(by[n])} for n in sorted(FOOT_PAIRED)]  # retirées par group_gauges, après build_mobile
        foot["keys"] = place(by, FOOT_ROWS) + paired
        misc = {"name": "Misc", "label": label, "columns": 9, "rows": 5, "keys": place(by | MISC_OWN, MISC_ROWS), "cards": MISC_CARDS}
        foot["columns"], foot["rows"] = 9, 5
        d["pages"].insert(d["pages"].index(foot) + 1, misc)
        d["pages"].remove(social)
        for p in d["pages"]:
            if p.get("parent") == "Social":
                p["parent"] = "On Foot"


def emote_groups(decks: list) -> None:
    """Les dossiers d'émotes d'À PIED deviennent des groupes de la page (« groups »), que leurs onglets (FOOT_TABS) ouvrent dessous, sans RETOUR."""
    for d in decks:
        foot = next(p for p in d["pages"] if p["name"] == "On Foot")
        folders = {p["name"]: p for p in d["pages"] if p.get("parent") == "On Foot"}
        foot["keys"].append({"x": 0, "y": len(FOOT_ROWS), **FOOT_TABS})
        foot["groups"] = [{"name": p["name"], "label": p["label"], "icon": p["icon"],
                           "keys": [content(k) for k in sorted(p["keys"], key=lambda k: (k["y"], k["x"])) if k["kind"] == "trigger"]}
                          for p in folders.values()]
        d["pages"] = [p for p in d["pages"] if p["name"] not in folders]


def merge_modes(decks: list) -> None:
    """Réunit MINAGE, RÉCUP et SCAN avec PILOTE, puis les supprime.

    Leurs trois premières rangées et JEU sont celles de PILOTE : seules les autres touches de la 4e rangée
    changent, dans « modes ». RÉCUP y laisse une place vide, remplie par ATC.
    """
    for d in decks:
        pages = {p["name"]: p for p in d["pages"]}
        flight = pages["Flight"]
        common = [(k["x"], k["y"], content(k)) for k in flight["keys"] if k["y"] < 3 or k["x"] == 7]
        atc = next(k for k in flight["keys"] if k.get("game_action") == "v_atc_request")
        flight["modes"] = {}
        for mode, name in MODE_PAGES.items():
            page = pages[name]
            if any((k["x"], k["y"], content(k)) not in common for k in page["keys"] if k["y"] < 3 or k["x"] == 7):
                raise SystemExit(f"{d['id']}/{name} : les trois premières rangées diffèrent de PILOTE")
            keys = [k for k in page["keys"] if k["y"] == 3 and k["x"] < 7]
            keys += [{**atc, "x": x, "y": 3} for x in range(7) if x not in {k["x"] for k in keys}]
            flight["modes"][mode] = keys
            d["pages"].remove(page)


def group_lamps(decks: list) -> None:
    """Réunit les voyants d'alerte de PILOTE en un bloc au début de leur rangée, suivi des touches de LAMPS_BESIDE."""
    for d in decks:
        pages = {p["name"]: p for p in d["pages"]}
        flight, ship = pages["Flight"], {k.get("field") or k.get("game_action"): k for k in pages["Ship"]["keys"]}
        y = next(k["y"] for k in flight["keys"] if k["kind"] == "annunciator")
        keys = [k for k in flight["keys"] if k["kind"] != "annunciator"]
        width = LAMPS_WIDTH[d["id"]]
        keys.append({"x": 0, "y": y, "kind": "annunciators", "w": width, "fields": LAMPS})
        keys += [{**ship[f], "x": width + i, "y": y} for i, f in enumerate(LAMPS_BESIDE)]
        if d["id"] == "tablette":
            a, b = (next(k for k in keys if k["kind"] == kind) for kind in ("operator-mode", "quantum-drive"))
            a["x"], a["y"], b["x"], b["y"] = b["x"], b["y"], a["x"], a["y"]
            pages["Ship"]["keys"] = [k for k in pages["Ship"]["keys"] if k.get("game_action") != "v_eject"]
        flight["keys"] = sorted(keys, key=lambda k: (k["y"], k["x"]))


def arrange_ship(decks: list) -> None:
    """DÉCOUPLÉ et RÉGUL passent de PILOTE à BORD, rangée selon SHIP_ROWS ; ÉJECTION va sous MODE sur PILOTE. Une touche de BORD
    absente de SHIP_ROWS et de SHIP_DROPPED arrête l'import : rien ne disparaît sans le dire."""
    for d in decks:
        pages = {p["name"]: p for p in d["pages"]}
        flight, ship = pages["Flight"], pages["Ship"]
        key = next(k for k in flight["keys"] if k.get("field") == "ifcs_coupled")
        flight["keys"].remove(key)
        cruise = next(k for k in flight["keys"] if k.get("field") == "ifcs_cruise")
        flight["keys"].remove(cruise)
        eject = next(k for k in flight["keys"] if k.get("game_action") == "v_eject")
        eject["x"], eject["y"] = 6, 1
        flight["keys"] += [{**k, "x": 5 + i, "y": 2} for i, n in enumerate(SHIP_TO_FLIGHT) for k in ship["keys"]
                           if n in (k.get("field"), k.get("game_action"))]
        flight["keys"].sort(key=lambda k: (k["y"], k["x"]))
        found = {k.get("field") or k.get("game_action") or k["kind"]: k for k in [*ship["keys"], key, cruise]}
        rows = [row.split() for row in SHIP_ROWS]
        lost = set(found) - {n for row in rows for n in row} - SHIP_DROPPED - set(SHIP_TO_FLIGHT)
        if lost:
            raise SystemExit(f"BORD : touches sans place dans SHIP_ROWS : {sorted(lost)}")
        del ship["columns"], ship["rows"]  # la grille du modèle suffit
        ship["keys"] = [{**found[n], "x": x, "y": y} for y, row in enumerate(rows) for x, n in enumerate(row) if n != "."]


def swap_exit(decks: list) -> None:
    """Échange MODE OP et SORTIE sur PILOTE. La place de SORTIE était dans la zone Mode OP, où MODE OP disparaîtrait
    en minage : la touche que chaque mode y mettait monte d'une rangée, à la place de PORTS."""
    for d in decks:
        flight = next(p for p in d["pages"] if p["name"] == "Flight")
        op = next(k for k in flight["keys"] if k["kind"] == "operator-mode")
        out = next(k for k in flight["keys"] if k.get("game_action") == "v_emergency_exit")
        old = (out["x"], out["y"])
        for k in [k for keys in flight["modes"].values() for k in keys if (k["x"], k["y"]) == old]:
            k["x"], k["y"] = op["x"], old[1] - 1
        out["x"], out["y"], op["x"], op["y"] = op["x"], op["y"], *old
        for keys in [flight["keys"], *flight["modes"].values()]:
            keys.sort(key=lambda k: (k["y"], k["x"]))


def drop_status(decks: list) -> None:
    """Retire la touche JEU de toutes les pages : le bandeau du bas montre l'état du jeu (band.js)."""
    for p in [p for d in decks for p in d["pages"]]:
        p["keys"] = [k for k in p["keys"] if k["kind"] != "status"]


def place_power(decks: list) -> None:
    """ÉNERGIE au bout de la dernière rangée de PILOTE, la place de JEU (drop_status), hors de la zone Mode OP."""
    for d in decks:
        flight = next(p for p in d["pages"] if p["name"] == "Flight")
        key = next(k for k in flight["keys"] if k.get("game_action") == "v_flightready")
        key["x"], key["y"] = 7, 3
        flight["keys"].sort(key=lambda k: (k["y"], k["x"]))


def place_atc(decks: list) -> None:
    """ATC tout en bas à gauche de PILOTE, dans tous les modes ; ATC CARGO passe sur l'appui long d'ATC, sur toutes les pages. La touche que chaque
    mode mettait là prend la place qu'ATC y avait."""
    for d in decks:
        for p in d["pages"]:
            p["keys"] = [k for k in p["keys"] if k.get("game_action") != "v_atc_loading_area_request"]
        flight = next(p for p in d["pages"] if p["name"] == "Flight")
        atc = next(k for k in flight["keys"] if k.get("game_action") == "v_atc_request")
        atc["x"], atc["y"] = 0, 3
        flight["keys"].sort(key=lambda k: (k["y"], k["x"]))
        for keys in flight["modes"].values():
            old = next(k for k in keys if k.get("game_action") == "v_atc_request")
            keys.remove(old)
            for k in keys:
                if (k["x"], k["y"]) == (0, 3):
                    k["x"], k["y"] = old["x"], old["y"]
            keys.sort(key=lambda k: (k["y"], k["x"]))


def mode_row(ship: dict, pool: dict, columns: int, rows: int, more: dict, gaps: bool) -> None:
    """Ajoute la rangée Mode OP (MODE_ROW, MODE_KEYS, MISSILE_KEYS) en haut de BORD, dont la première rangée est libre ; more : touches de plus,
    par mode ; gaps : garder les places vides de MODE_KEYS."""
    ship["columns"], ship["rows"] = columns, rows
    ship["keys"] = [{**pool[n], "x": x, "y": 0} for x, n in enumerate(MODE_ROW)] + ship["keys"]
    rows_of = {mode: [n for n in names + more.get(mode, []) if gaps or n != "."] for mode, names in MODE_KEYS.items()}
    ship["modes"] = {mode: [{**pool[n], "x": x, "y": 0} for x, n in enumerate(names, 1) if n != "."] for mode, names in rows_of.items()}
    ship["modes"]["MISSILE"] = [{"x": x, "y": 0, "kind": "trigger", **k} for x, k in MISSILE_KEYS.items()]


def place_modes(decks: list) -> None:
    """MODE OP et les touches de chaque mode passent de PILOTE à la rangée Mode OP de BORD, avec les touches de visée ; FOCUS + et
    FOCUS − en une touche. AMARRAGE et HÉLER (SHIP_LAST) y passent aussi. Une touche du mode qui n'est ni dans MODE_KEYS, ni dans MODE_DROPPED, ni sur PILOTE arrête l'import."""
    for d in decks:
        flight, ship = (next(p for p in d["pages"] if p["name"] == n) for n in ("Flight", "Ship"))
        always = {k.get("game_action") for k in flight["keys"]}
        modes = flight.pop("modes")
        for mode, keys in modes.items():
            lost = {k["game_action"] for k in keys} - set(MODE_KEYS[mode]) - always - set(FOCUS["slide"].values()) - MODE_DROPPED
            if lost:
                raise SystemExit(f"{d['id']}, mode {mode} : touches sans place dans MODE_KEYS : {sorted(lost)}")
        pool = {k["game_action"]: k for keys in modes.values() for k in keys} | {"FOCUS": FOCUS} | SALVAGE_KEYS
        pool |= {k.get("field") or k["kind"]: k for k in flight["keys"] + ship["keys"]}
        flight["keys"] = sorted((k for k in flight["keys"] if k["kind"] != "operator-mode"), key=lambda k: (k["y"], k["x"]))
        ship["keys"] = [k for k in ship["keys"] if k.get("field") not in MODE_ROW]
        last = {k["game_action"]: k for k in flight["keys"] if k.get("game_action") in SHIP_LAST}
        flight["keys"] = [k for k in flight["keys"] if k.get("game_action") not in SHIP_LAST]
        ship["keys"] += [{**last[n], "x": x, "y": d["rows"]} for x, n in enumerate(SHIP_LAST)]
        mode_row(ship, pool, d["columns"], d["rows"] + 1, {}, True)


# Jauges réunies dans une touche (group_gauges), par page : le type, ses jauges, puis sa place sur la Tablette et sur Mobile.
# None : pas sur ce modèle. GAUGE_WIDTH : la largeur, en cases, des lignes d'une « gauge-list » et du bandeau d'état.
GAUGE_WIDTH = {"gauge-list": 3, "vitals-strip": 8}
FOOT_STRIP = "hunger thirst health heart_rate oxygen body_temp intoxication breathable ext_temp pressure gravity ambient_radiation".split()
GAUGE_GROUPS = {
    "Flight": [
        ("gauge-pair", [{"field": "shields", "settings": {"visual": "progress", "progress_style": "segments"}}, {"field": "hull"}], (2, 0), (3, 0)),
        ("gauge-pair", [{"field": "h2_fuel", "label": "CARB H2"}, {"field": "qt_fuel"}], (3, 0), (5, 0)),
    ],
    "On Foot": [
        ("vitals-strip", [{"field": f} for f in FOOT_STRIP], (0, 0), None),
        ("gauge-pair", [{"field": "hunger"}, {"field": "thirst"}], None, (0, 1)),
        ("gauge-pair", [{"field": "body_temp", "settings": {"range_min": "33", "range_max": "41"}}, {"field": "intoxication"}], None, (1, 1)),
        ("gauge-pair", [{"field": "gravity", "settings": {"range_min": "0", "range_max": "2"}}, {"field": "ambient_radiation"}], None, (2, 1)),
        ("gauge-list", [{"field": "breathable"}, {"field": "ext_temp"}, {"field": "pressure"}], None, (0, 2)),
    ],
}


def group_gauges(decks: list) -> None:
    """Remplace les jauges séparées par les touches de GAUGE_GROUPS ; les places libérées restent vides."""
    for d in decks:
        for p in d["pages"]:
            groups = [(kind, gauges, place) for kind, gauges, tablette, mobile in GAUGE_GROUPS.get(p["name"], [])
                      if (place := tablette if d["id"] == "tablette" else mobile) is not None]
            fields = {g["field"] for _, gauges, _ in groups for g in gauges}
            keys = [k for k in p["keys"] if k.get("field") not in fields]
            for kind, gauges, (x, y) in groups:
                keys.append({"x": x, "y": y, "kind": kind, **({"w": GAUGE_WIDTH[kind]} if kind in GAUGE_WIDTH else {}), "gauges": gauges})
            p["keys"] = sorted(keys, key=lambda k: (k["y"], k["x"])) if groups else p["keys"]


def ship_blocks(decks: list) -> None:
    """Tablette, BORD : la rangée Mode OP en un bloc à onglets (ses touches et ses modes sont les siens), ÉNERGIE avec ses trois systèmes
    en un autre, haut de deux rangées, et la 4e rangée en une rangée d'interrupteurs à bascule. AMARRAGE et HÉLER vont à leur place (SHIP_LAST).
    RAVITAIL n'y est plus : son onglet du bloc MODE OP suffit ; Mobile, déjà composé (build_mobile), le garde dans RÉGLAGES."""
    ship = next(p for d in decks if d["id"] == "tablette" for p in d["pages"] if p["name"] == "Ship")

    def inside(keys: list) -> list:
        return [{**k, "x": k["x"] - 1} for k in keys]

    rows = [sorted((k for k in ship["keys"] if k["y"] == y), key=lambda k: k["x"]) for y in (0, 1)]
    names = [k.get("field") for k in rows[1][:4]]
    if rows[0][0]["kind"] != "operator-mode" or names != ["pwr_all", "pwr_shields", "pwr_engines", "pwr_weapons"]:
        raise SystemExit(f"BORD : MODE OP, puis ÉNERGIE et ses systèmes attendus à gauche des deux premières rangées, {names}")
    tabs = {"x": 0, "y": 0, "kind": "mode-tabs", "w": 8, "keys": inside(rows[0][1:]),
            "modes": {mode: inside(keys) for mode, keys in ship.pop("modes").items()}}
    switches = sorted((k for k in ship["keys"] if k["y"] == 3), key=lambda k: k["x"])
    if len(switches) != 8 or any(k["kind"] != "state-toggle" for k in switches):
        raise SystemExit("BORD : huit bascules attendues sur la 4e rangée")
    third = sorted((k for k in ship["keys"] if k["y"] == 2 and k["x"] < 7), key=lambda k: k["x"])  # tourelles, RAVITAIL, puis trois interrupteurs
    ids = [k.get("field") or k["game_action"] for k in third]
    if len(ids) != 7 or not all(n.startswith("v_enter_remote_turret_") for n in ids[:3]) or ids[3] != "v_set_refuel_mode":
        raise SystemExit(f"BORD : trois tourelles, RAVITAIL puis trois bascules attendus sur la 3e rangée, {ids}")
    rack = {"x": 4, "y": 1, "kind": "weapon-rack", "w": 4}  # les armes du groupe actif, à lire seulement
    circuit = {"x": 0, "y": 1, "kind": "power-circuit", "w": 4, "h": 2, "field": names[0], "tap": rows[1][0]["tap"], "fields": names[:0:-1],  # ARMES d'abord
               "levels": [{s: f"{n}_{s}" for s in ("up", "down", "max", "min")} for n in ("weapons", "engines", "shields")], "reset": "power_reset"}
    ship["keys"] = [tabs, circuit, rack, *(k for k in ship["keys"] if k not in rows[0] + rows[1][:4] + third + switches)]
    leave = {n: v for n, v in TURRET_EXIT.items() if n != "kind"}
    ship["keys"] += [{"x": 0, "y": 2, "kind": "action-row", "w": 4, "actions": [*ids[:3], leave]}, {"x": 4, "y": 2, "kind": "switch-row", "w": 3, "fields": ids[4:]},
                     {"x": 0, "y": 3, "kind": "switch-row", "w": 9, "fields": [k["field"] for k in switches]}]
    ship["columns"] = 9  # la neuvième : SORTIE et AUTODESTR (SHIP_EDGE)
    for k in ship["keys"]:
        if k.get("game_action") in SHIP_LAST:
            k["x"], k["y"] = SHIP_LAST[k["game_action"]]
        k["y"] += k not in (tabs, circuit, rack)  # une rangée de plus : ÉNERGIE en prend deux, la liste des armes est à sa droite
        if k.get("game_action") in SHIP_EDGE:
            k["x"], k["y"] = SHIP_EDGE[k["game_action"]]
    if len({(k["x"], k["y"]) for k in ship["keys"]}) != len(ship["keys"]):
        raise SystemExit("BORD : deux touches à la même place")
    ship["keys"].sort(key=lambda k: (k["y"], k["x"]))


def place_bascules(decks: list) -> None:
    """Tablette : interrupteurs à bascule (BASCULES), une touche chacun, à sa place."""
    pages = {p["name"]: p for d in decks if d["id"] == "tablette" for p in d["pages"]}
    for page, names in BASCULES.items():
        keys = {k.get("field") or k.get("game_action"): k for k in pages[page]["keys"] if k["kind"] in ("state-toggle", "trigger")}
        for n in names:
            keys[n]["settings"] = {**keys[n].get("settings", {}), "toggle_style": "bascule"}


def flight_screen(decks: list) -> None:
    """Tablette, PILOTE : cinq rangées (FLIGHT_PLACES), les interrupteurs en une rangée, l'écran des boucliers et les contre-mesures ; en haut,
    quatre places vides pour le logo de la marque. Une touche sans place arrête l'import."""
    d = next(d for d in decks if d["id"] == "tablette")
    flight = next(p for p in d["pages"] if p["name"] == "Flight")
    keys = {k["kind"] if k["kind"] == "flight-core" else k.get("field") or k.get("game_action") or k["kind"]: k for k in flight["keys"]}
    if set(keys) != set(FLIGHT_PLACES) | set(FLIGHT_SWITCHES):
        raise SystemExit(f"PILOTE : touches inattendues : {sorted(set(keys) ^ (set(FLIGHT_PLACES) | set(FLIGHT_SWITCHES)))}")
    placed = [{**keys[n], "x": x, "y": y, **({"w": FLIGHT_WIDE[n]} if n in FLIGHT_WIDE else {})} for n, (x, y) in FLIGHT_PLACES.items()]
    placed += [{"x": 0, "y": 2, "kind": "switch-row", "w": 5, "fields": FLIGHT_SWITCHES},
               {"x": 5, "y": 2, "kind": "shield-screen", "w": 4, "h": 3,
                "raise": [f"shield_{n}" for n in ("front", "back", "left", "right")], "reset": "shield_reset"},
               {"x": 2, "y": 3, "kind": "countermeasures"}]
    rest = {n: flight.pop(n) for n in ("keys", "dials")}
    flight.update({"columns": FLIGHT_COLUMNS, "rows": 5, "keys": sorted(placed, key=lambda k: (k["y"], k["x"])), "dials": rest["dials"]})


def flight_core(decks: list) -> None:
    """Tablette : BOOST, VITESSE et les deux touches de jauges en un bloc de quatre cases ; le boost ne s'y touche plus."""
    flight = next(p for d in decks if d["id"] == "tablette" for p in d["pages"] if p["name"] == "Flight")
    row = {k["x"]: k for k in flight["keys"] if k["y"] == 0 and k["x"] < 4}
    if [row[x]["kind"] for x in range(4)] != ["boost", "gauge", "gauge-pair", "gauge-pair"]:
        raise SystemExit("PILOTE : BOOST, VITESSE et deux touches de jauges attendues en haut à gauche")
    speed = row[1]
    core = {"x": 0, "y": 0, "kind": "flight-core", "w": 4, "field": speed["field"], "hold": speed["hold"], "slide": speed["slide"],
            "gauges": row[2]["gauges"] + row[3]["gauges"]}
    flight["keys"] = [core, *(k for k in flight["keys"] if k not in row.values())]


def all_keys(p: dict) -> list:
    """Touches d'une page, avec celles de tous les modes de sa zone Mode OP, de ses groupes d'émotes, et celles d'un bloc MODE OP."""
    keys = p["keys"] + [k for keys in p.get("modes", {}).values() for k in keys] + [k for g in p.get("groups", []) for k in g["keys"]]
    return keys + [n for k in keys if "modes" in k for n in all_keys(k)]


def build_mobile(decks: list) -> None:
    """Ajoute le modèle Mobile de DRCTouch : 9×3, avec les touches de la Tablette.

    Page debout, deck.js replie la grille par blocs de « fold » colonnes (DeckCore.fold) : 3×9 (BORD : 5×8).
    Mêmes pages que la Tablette, sans bandes tactiles, plus le dossier RÉGLAGES (MOBILE_FOLDERS), ouvert depuis BORD.
    """
    def name(k: dict) -> str:
        return k.get("field") or k.get("game_action") or k.get("button") or k.get("target") or (k["label"] if "slide" in k else k["kind"])

    tablette = next(d for d in decks if d["id"] == "tablette")
    pool: dict[str, dict] = {}
    for k in [k for p in tablette["pages"] for k in all_keys(p)] + MOBILE_EXTRA:
        pool.setdefault(name(k), k)
    labels = json.loads(FR.read_text(encoding="utf-8"))["pages"]
    folders = [{"name": n, "label": labels[n], "folder": True, "parent": parent, **({"icon": icon} if icon else {}), "keys": []}
               for n, (parent, icon) in MOBILE_FOLDERS.items()]
    pages = []
    for p in [*tablette["pages"], *folders]:
        names = [n for row in MOBILE_PAGES[p["name"]] for n in row.split()]
        real = [n for n in names if n != "."]
        lost = [n for n in real if n not in pool]
        if len(names) != 27 or len(set(real)) != len(real) or lost:
            raise SystemExit(f"mobile/{p['name']} : 27 places, sans double, attendues ; touches inconnues : {lost}")
        page = {n: v for n, v in p.items() if n not in ("columns", "rows", "dials", "modes")}
        page["keys"] = [{**pool[n], "x": i % 9, "y": i // 9} for i, n in enumerate(names) if n != "."]
        for k in page["keys"]:
            if k["kind"] == "annunciators":
                k["w"] = LAMPS_WIDTH["mobile"]
            if k["kind"] == "group-tabs":
                k.pop("always_open")
                k.update(TABS_MOBILE)
        if p["name"] == "Ship":
            for k in page["keys"]:
                k["y"] += 1
            mode_row(page, pool, 9, 4, MODE_MOBILE, False)
            page["fold"] = SHIP_FOLD
        pages.append(page)
    decks.append({"id": "mobile", "label": "Mobile", "columns": 9, "rows": 3, "fold": 3, "pages": pages})


def derived_icons() -> None:
    """Dessine l'icône d'ESSUIE (VISOR_ICON), celle d'ATMO (ATMO_ICON), celle de DEBUG (DEBUG_ICON), celles de GRATTAGE, FRACTURE et DÉSINTÈGRE (SALVAGE_ICONS), et celles de MOINS et PLUS (MISSILE_SIGNS) à partir de celle des missiles, tout juste copiée."""
    (ICONS / GLYPHS["visor_wipe"]).write_text(VISOR_ICON, encoding="utf-8", newline="\n")
    (ICONS / GLYPHS["v_ifcs_command_toggle"]).write_text(ATMO_ICON, encoding="utf-8", newline="\n")
    (ICONS / "8-other/derived_pulse.svg").write_text(DEBUG_ICON, encoding="utf-8", newline="\n")
    for name, shapes in SALVAGE_ICONS.items():
        (ICONS / GLYPHS[name]).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="#fff">{shapes}</svg>\n', encoding="utf-8", newline="\n")
    svg = (ICONS / MISSILE_ICON).read_text(encoding="utf-8")
    shapes = re.search(r"<svg[^>]*>\n?(.*?)</svg>", svg, re.S)[1]
    for name, sign in MISSILE_SIGNS.items():
        (ICONS / "5-modes" / f"missiles_mode__derived_{name}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="#FFFFFF"><g transform="translate(-6 0)">\n{shapes}</g>{sign}</svg>\n',
            encoding="utf-8", newline="\n")


def copy_icons(src: pathlib.Path) -> int:
    """Copie tools/sc-icons et l'emblème de StarDeck dans sc-icons/ ; renvoie le nombre de fichiers.

    La copie remplace l'ancienne : une icône retirée par CIG disparaît aussi. Celles de DRCTouch sont refaites (derived_icons).
    LICENSE.md (licence des visuels de CIG) voyage avec les fichiers.
    """
    if ICONS.exists():
        shutil.rmtree(ICONS)
    shutil.copytree(src / "tools" / "sc-icons", ICONS)
    (ICONS / "brand").mkdir()
    shutil.copy2(src / "tools" / "brand" / "stardeck_emblem.svg", ICONS / "brand" / "stardeck_emblem.svg")
    derived_icons()
    return sum(1 for f in ICONS.rglob("*") if f.is_file())


def missing_icons(acts: dict, decks: list) -> list[str]:
    """Icônes nommées par deck.json et absentes de la copie."""
    want = {a["glyph"] for a in acts.values() if "glyph" in a}
    want |= {p["icon"] for d in decks for page in d["pages"] for p in [page, *page.get("groups", [])] if "icon" in p}
    want |= {k["glyph"] for d in decks for page in d["pages"] for k in all_keys(page) if "glyph" in k}
    return sorted(w for w in want if not (ICONS / w).is_file())


# Touches rouges qui agissent d'un simple appui (sortie du siège, portes).
DIRECT = {"v_emergency_exit", "v_toggle_all_doors"}


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    src = pathlib.Path(sys.argv[1])
    load = lambda p: tomllib.loads((src / p).read_text(encoding="utf-8"))

    fields = dict(convert_field(f) for f in load("crates/sc-field-catalog/fields.toml")["field"])

    labels = {a["action"]: a for a in load("assets.toml")["asset"]}
    acts = {}
    for a in load("actions.toml")["action"]:
        asset = labels.get(a["name"], {})
        x = {"label": asset.get("label", a["name"]), "category": asset.get("category", a["category"])}
        if asset.get("hold_to_confirm") and a["name"] not in DIRECT:
            x["hold_to_confirm"] = True
        if asset.get("danger") or a["name"] in DIRECT:
            x["danger"] = True  # touche rouge (éjection, autodestruction, sortie, portes)
        if glyph := GLYPHS.get(a["name"], asset.get("glyph")):
            x["glyph"] = glyph
        acts[a["name"]] = x

    dropped: list[str] = []
    dev = next(d for d in load("profiles.toml")["device"] if d["id"] == SOURCE_MODEL)
    prof = load(f"profiles/{SOURCE_MODEL}.toml")
    pages = [convert_page(p, dropped, SOURCE_MODEL) for p in prof.get("page", [])]
    # Dossiers (sous-pages, ex. émotes) : comme une page, avec « parent ».
    # Sur Stream Deck, la touche 0,0 d'un dossier ramène au parent.
    for f in prof.get("folder", []):
        page = convert_page(f, dropped, SOURCE_MODEL)
        page["folder"] = True
        pages.append(page)
    decks = [{"id": "tablette", "label": dev["label"], "columns": dev["columns"], "rows": dev["rows"],
              "encoders": dev["encoders"], "pages": pages}]

    commit = ""
    try:
        commit = subprocess.run(["git", "-C", str(src), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        pass
    untranslated = apply_fr(fields, acts, decks)
    drop_tab_keys(decks)
    merge_weapons(decks)
    merge_ifcs(decks)
    drop_dials(decks)
    merge_social(decks)
    emote_groups(decks)
    merge_modes(decks)
    group_lamps(decks)
    arrange_ship(decks)
    swap_exit(decks)
    drop_status(decks)
    place_power(decks)
    place_atc(decks)
    place_modes(decks)
    build_mobile(decks)
    group_gauges(decks)
    for k in [k for d in decks for p in d["pages"] for k in all_keys(p)]:
        if k.get("game_action") in LONG_PRESS:
            k["long"] = LONG_PRESS[k["game_action"]]
        if k.get("game_action") in LONG_ACTION:
            k["long_action"], k["long_label"] = LONG_ACTION[k["game_action"]]
        if k.get("field") == "doors_open":
            k["hold"], k["long_label"] = "doors_lock", "VERROU"  # PORTES : un appui long verrouille ou déverrouille, écrit sur la touche
        if k.get("game_action") == "v_flightready":  # touche ÉNERGIE : un appui court prépare au vol, un appui long coupe ou rallume l'énergie
            del k["game_action"]
            k.update({"kind": "state-toggle", "field": "pwr_all", "tap": "v_flightready", "settings": {"toggle_style": "switch"}})
    for flight in [p for d in decks for p in d["pages"] if p["name"] == "Flight"]:
        flight["keys"] = [k for k in flight["keys"] if k.get("field") not in HOLD_PRESS.values()]
        for k in flight["keys"]:
            if k.get("field") in HOLD_PRESS:
                k["hold"] = HOLD_PRESS[k["field"]]
            if k["kind"] == "boost":
                k["button"] = BOOST_BUTTON
            if k.get("field") in SLIDE_PRESS:
                k["slide"] = SLIDE_PRESS[k["field"]]
    flight_core(decks)
    ship_blocks(decks)
    place_bascules(decks)
    flight_screen(decks)
    n_icons = copy_icons(src)
    lost = missing_icons(acts, decks)
    apply_overrides(fields)
    version = load("Cargo.toml").get("workspace", {}).get("package", {}).get("version", "")

    doc = {
        "source": {
            "name": "StarDeck (Cloud Imperium Games), adapté pour DRCTouch",
            "repo": "https://github.com/cig-oss/sc-stardeck-plugin",
            "version": version, "commit": commit,
            "licence": "Star Citizen Developer Terms and Licence (internal/schema/proto/LICENCE-RSI.txt)",
            "changes": "chemins renommés (vehicle.state → vehicle), appuis de touches libres retirés, icônes de CIG dans internal/web/static/sc-icons (licence : sc-icons/LICENSE.md), sans la police de CIG, libellés traduits en français (scripts/stardeck-fr.json), vitesse en m/s, touches de page en double avec les onglets retirées, bandes tactiles PILOTE, MISSION, VAISSEAU, JEU et NAVIGATION retirées, les deux bandes INSTRUMENTS réunies en une zone d'affichage, touches CRIMESTAT, MISSION, DÉPLAC, RÔLE et UEC retirées d'À PIED, SOCIAL partagée entre À PIED et DIVERS (page ajoutée, avec KEEP ALIVE), sans ses touches de vaisseau ni PARLER, émotes en groupes ouverts sous les touches, MINAGE, RÉCUP et SCAN réunies avec BORD (rangée Mode OP, avec les touches de visée), voyants d'alerte de PILOTE réunis en un bloc, limiteur de vitesse sur un appui long de VITESSE",
        },
        "switch": SWITCH,
        "fields": fields,
        "actions": acts,
        "decks": decks,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)} : {len(fields)} valeurs, {len(acts)} actions, {len(decks)} modèles, "
          f"{sum(len(d['pages']) for d in decks)} pages, {sum(len(all_keys(p)) for d in decks for p in d['pages'])} touches, "
          f"{OUT.stat().st_size // 1024} Ko")
    print(f"{ICONS.relative_to(ROOT)} : {n_icons} fichiers")
    for line in lost:
        print("  icône absente de tools/sc-icons :", line)
    for line in dropped:
        print("  appui clavier libre retiré :", line)
    for line in untranslated:
        print("  à traduire dans scripts/stardeck-fr.json :", line)
    return 1 if lost else 0


if __name__ == "__main__":
    sys.exit(main())
