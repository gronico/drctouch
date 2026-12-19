#!/usr/bin/env python3
"""Régénère docs/boutons-et-pages.md à partir de actions.json et layout.json.

Usage : python3 scripts/gen-boutons.py (depuis la racine du dépôt).
Le test docs/TestButtonsPageUpToDate échoue si un bouton n'y figure pas.
"""
import json

D = "internal/config/defaults/"
acts = json.load(open(D + "actions.json", encoding="utf-8"))["buttons"]
lay = json.load(open(D + "layout.json", encoding="utf-8"))
prot = {"hold": "appui long", "confirm": "double confirmation"}

out = ["# Pages et boutons", "",
       "Cette page décrit les pages et les boutons livrés avec GroTouch. Tu peux tout changer dans `actions.json` et `layout.json` (voir [Configuration](configuration.md)).", "",
       "Dans la colonne **Voie** : *natif* veut dire que GroTouch demande l'action directement au jeu ; *touches* qu'il simule le clavier du PC ; *natif, sinon touches* qu'il utilise le jeu quand c'est possible et retombe sur le clavier sinon.", "",
       "Les touches indiquées sont les raccourcis par défaut du jeu. Si tu as changé les tiens, adapte `actions.json`.", "",
       "Un petit ⌨ apparaît sur un bouton quand l'action est passée par le clavier.", ""]
seen = set()
for p in lay["pages"]:
    out += [f"## {p['title']}", ""]
    def shows(w):
        if w["type"] == "group":
            return w["label"] + " (" + ", ".join(x["label"] for x in w["items"]) + ")"
        if w["type"] == "panel":  # zone qui regroupe des mesures (page Vol) : « Carburant (Hydrogène, Quantique) »
            kids = [x["label"] for x in w["widgets"] if x["type"] not in ("button", "heading") and x.get("label")]
            return w["label"] + " (" + ", ".join(kids) + ")" if kids else None
        if w["type"] in ("button", "heading"):
            return None
        return w.get("label")
    labels = [l for l in map(shows, p["widgets"]) if l]
    labels += ["panneau d'énergie (" + ", ".join(x["label"] for x in w["strip"]) + ")" for w in p["widgets"] if w["type"] == "power_panel"]
    if labels:
        out += ["Affiche : " + ", ".join(labels) + ".", ""]
    if p.get("note"):
        out += [p["note"], ""]
    flat = [x for w in p["widgets"] for x in ([w] + w.get("widgets", []) if w["type"] == "panel" else [w])]
    btns = [w for w in flat if w["type"] == "button"]
    for w in p["widgets"]:
        if w["type"] == "power_panel":  # boutons du panneau d'énergie
            for c in w["columns"]:
                btns += [{"button": c[k]} for k in ("toggle", "up", "down", "max", "min")]
            g = w["global"]
            btns += [{"button": g[k]} for k in ("power", "reset", "throttle_down", "throttle_up")]
    if btns:
        out += ["| Bouton | Action du jeu | Voie | Particularité |", "| --- | --- | --- | --- |"]
        for w in btns:
            b = acts[w["button"]]
            seen.add(w["button"])
            nat, keys = b.get("native", ""), b.get("keys", "")
            if b.get("prefer") == "keys" or not nat:
                voie = f"touches `{keys}`"
            elif keys:
                voie = f"natif, sinon touches `{keys}`"
            else:
                voie = "natif"
            notes = []
            if b.get("protect"):
                notes.append(prot[b["protect"]])
            if b.get("mode") == "hold":
                notes.append("maintenir le doigt")
            if w.get("long") == "autoping":
                notes.append("appui long : ping automatique toutes les 3 s (appui long à nouveau pour l'arrêter)")
            if b.get("tap_ms", 0) >= 300:
                notes.append(f"touche tenue {b['tap_ms']} ms")
            if w.get("state_path"):
                notes.append("check bouton : son interrupteur suit l'état du jeu")
            out.append(f"| {b['label']} | {'`' + nat + '`' if nat else '—'} | {voie} | {', '.join(notes)} |")
        out.append("")
rest = [k for k in acts if k not in seen]
if rest:
    out += ["## Boutons disponibles hors des pages", "",
            "Ces boutons existent dans `actions.json` mais ne sont placés sur aucune page. Ajoute-les dans `layout.json` si tu en as besoin.", "",
            "| Identifiant | Bouton | Action du jeu |", "| --- | --- | --- |"]
    for k in rest:
        b = acts[k]
        out.append(f"| `{k}` | {b['label']} | {'`' + b['native'] + '`' if b.get('native') else 'touches `' + b.get('keys', '') + '`'} |")
    out.append("")
out += ["## Debug", "",
        "Onglet ajouté par GroTouch après les pages de `layout.json`, toujours présent. Il affiche en vrac toutes les valeurs de télémétrie du schéma, tous les boutons de `actions.json` (avec action du jeu, puis raccourcis clavier simulés), un bouton par action native du jeu (`sdk:<action>`, liste officielle de CIG), les automatismes du PC et le journal. Voir le [guide](guide.md#onglet-debug).", ""]
out += ["## Protections", "",
        "- **Appui long** : garde le doigt posé jusqu'à ce que la barre rouge se remplisse (1,5 s par défaut). Lever le doigt avant annule.",
        "- **Double confirmation** : un premier appui ouvre une fenêtre de confirmation ; il faut confirmer dans les 5 secondes.",
        "- Ces contrôles sont faits par le serveur, pas seulement par la page.", ""]
open("docs/boutons-et-pages.md", "w", encoding="utf-8").write("\n".join(out))
