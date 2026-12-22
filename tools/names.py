"""Corrections des noms et couleurs OSM d'après le plan officiel Orcières hiver 2026-27
et le suivi d'ouverture des pistes d'orcieres.com (relevé le 2026-12-21).
Difficultés : 0 verte, 1 bleue, 2 rouge, 3 noire."""

import json
import pathlib

# tracés OSM recentrés sur les couloirs du plan officiel, complétés des pistes absentes d'OSM (relevé le 2026-12-22)
TRACES = pathlib.Path(__file__).with_name("pistes.json")

PISTE_NAMES = {
    "Camille Ricou": "Camile Ricou",
    "Le Méollion": "Méollion",
    "La Marmotte": "Marmotte",
    "Piste de La Marmotte (Milka)": "Marmotte",
    "Piste du Gnourou": "Gnourou",
    "Les Vallons Jartoux": "Jartoux",
    "La Croix du Lauzet": "La Croix du Louret",
    "Tranquilité": "La Tranquilité",
    # absent du plan actuel : ancien nom du bas des Vallons (non confirmé)
    "Montagnou": "Les Vallons",
}
PISTE_DIFFICULTY = {"Rochasson": 1, "Les Hommes": 3}

LIFT_NAMES = {
    "Meollion 1": "Méollion 1",
    "Meollion 2": "Méollion 2",
    "Telemix de Rocherousse": "Rocherousse",
    "Tapis de l'Étoile": "Étoile",
    "Croix de Louret": "La Croix du Louret",
    "jardin des neiges": "Jardin des Neiges",
}


def fix_world(world):
    world["pistes"] = json.loads(TRACES.read_text())
    for p in world["pistes"]:
        n = PISTE_NAMES.get(p.get("name"), p.get("name"))
        p["name"] = n
        if n in PISTE_DIFFICULTY:
            p["difficulty"] = PISTE_DIFFICULTY[n]
    for l in world["lifts"]:
        l["name"] = LIFT_NAMES.get(l["name"], l["name"])
    return world


if __name__ == "__main__":
    f = pathlib.Path(__file__).resolve().parent.parent / "public/data/world.json"
    w = fix_world(json.loads(f.read_text()))
    f.write_text(json.dumps(w, ensure_ascii=False, separators=(",", ":")))
    print("ok", len(w["pistes"]), len(w["lifts"]))
