# Orcières Merlette 1850 — ski 3D dans le navigateur

Three.js + Vite. Relief, orthophotos et bâtiments IGN, pistes et remontées OpenStreetMap (noms réels), sons ElevenLabs.

## Jouer

```bash
npm install          # une seule fois
npm run dev          # http://localhost:5188
```

Version optimisée : `npm run build` puis `npm run preview` (http://localhost:5189).

Commandes (modifiables dans Options) : gauche/droite ou Q/D = virer, Maj = schuss (œuf), haut ou Z = pousser sur les bâtons, bas ou S = freiner, Espace = saut (maintenir pour sauter plus haut), E = prendre la remontée (attendre le siège ou la perche au portillon), F maintenu = accélérer la remontée, Tab = arriver en haut, C = caméra, souris glissée = tourner autour du skieur, molette = distance, V = recentrer, M = plan des pistes (clic sur une remontée pour s'y rendre), R = dernier départ, Échap = pause et options (graphismes, caméra, commandes, sons). Manette prise en charge.

`?fixed` dans l'URL désactive la résolution adaptative (utile pour mesurer).

## Données

- `tools/fetch.py` : télécharge dans `raw/` le relief RGE ALTI (grille 10 km au pas de 4,9 m, et 64 km autour au pas de 125 m), les orthophotos IGN, OSM (pistes, remontées, forêts, lieux) et les bâtiments BD TOPO.
- `tools/build.py` : produit `public/data/` (relief corrigé du crénelage WMS, lissage neige et damage sous les pistes, masques damé/forêt/rocher/route, ombre portée du soleil de février et occlusion du ciel précalculées, 100 000 arbres, `world.json`).
- `tools/sounds.py` : génère `public/audio/` avec l'API ElevenLabs (clé `ELEVENLABS_API_KEY`), sans régénérer les fichiers existants.

```bash
uv venv .venv && uv pip install -p .venv numpy pillow scipy
.venv/bin/python tools/fetch.py && .venv/bin/python tools/build.py
```

## Limites connues (v1)

- Façades procédurales (fenêtres, bois, balcons) posées sur les vraies emprises et hauteurs IGN ; pas de modèles photogrammétriques.
- Sièges, gares et pylônes modélisés de façon générique ; tracés et longueurs réels.
- Le relief IGN servi en WMS est un peu lissé ; les petites ruptures de pente (bosses, murs) ne sont pas toutes présentes.
- Pas encore d'autres skieurs ni de dameuses.
