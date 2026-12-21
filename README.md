# Orcières Merlette 1850 — ski 3D dans le navigateur

Three.js + Vite. Relief, orthophotos et bâtiments IGN, pistes et remontées OpenStreetMap (noms réels), sons ElevenLabs.

Les remontées sont modélisées à l’échelle du jeu, à partir de références visuelles. `blender -b --factory-startup --python-exit-code 1 -P tools/lifts.py` remplace `tools/lifts.blend` et `public/data/lifts.glb`. Les pièces sont espacées dans Blender pour faciliter leur édition. Le jeu utilise leur géométrie locale et leurs couleurs de sommets. Conserver les origines des pinces et des pivots de garde-corps.

Le skieur est modifiable dans `tools/skier.blend`. Three.js anime son squelette dans `src/player/avatar.ts`. Depuis la racine du projet, `blender -b --factory-startup --python-exit-code 1 -P tools/skier.py` régénère le fichier Blender et `public/data/skier.glb`, en écrasant les retouches manuelles.

Microrelief de la neige : [Snow 04, Poly Haven](https://polyhaven.com/a/snow_04), normale OpenGL 1K.

## Jouer

```bash
npm install          # une seule fois
npm run dev          # http://localhost:5188
```

Version optimisée : `npm run build` puis `npm run preview` (http://localhost:5189).

Commandes (modifiables dans Options) : gauche/droite ou Q/D = virer, Maj = schuss (œuf), haut ou Z = pousser sur les bâtons, bas ou S = freiner, Espace = saut (maintenir pour sauter plus haut), E = prendre la remontée (attendre le siège ou la perche au portillon), F maintenu = accélérer la remontée, Tab = arriver en haut, C = caméra, souris glissée = tourner autour du skieur, molette = distance, V = recentrer, M = plan des pistes (clic sur une remontée pour s'y rendre), R = dernier départ, Échap = pause et options (graphismes, caméra, commandes, sons). Manette prise en charge.

Drone : sur les skis au sol, appuyer sur G pour décoller et à nouveau sur G pour reprendre le ski au même endroit. Flèches haut/bas pour avancer/reculer, gauche/droite pour tourner, Espace/Maj pour monter/descendre, F pour accélérer. Glisser la souris pour orienter la caméra, molette pour l'incliner, C pour alterner vue embarquée et poursuite. M affiche le drone et le skieur sur le plan.

`?fixed` dans l'URL désactive la résolution adaptative (utile pour mesurer).

## Station et slalom

**Skier → Snowpark · Freestyle** : trois tremplins aménagés pour le jeu près du téléski Snowpark. Garde le cap entre les fanions pour décoller automatiquement. En vol, X déclenche un 360° et B un salto arrière. Enchaîne les figures si le temps de vol le permet : le score est multiplié par le nombre de figures réussies à la réception. R relance la descente.

Les skieurs et les groupes de cours suivent les tracés des pistes. Les passagers partagent les sièges avec le joueur. Ces personnages sont visuels, sans collision.

Dans **Skier → Slalom · Le Goulet**, passer entre les deux fanions de chaque porte. Le chrono démarre après un mètre. Une porte verte est validée, une grise ajoute trois secondes. R relance le parcours. Le meilleur temps est conservé dans le navigateur.

## Données

- `tools/fetch.py` : télécharge dans `raw/` le MNT LiDAR HD IGN (10 km au pas de 2,44 m), le RGE ALTI (64 km au pas de 125 m), les orthophotos IGN, OSM (pistes, remontées, forêts, lieux) et les bâtiments BD TOPO.
- `tools/build.py` : produit `public/data/` (lissage du MNT à 2,2 m hors piste et 5,5 m sur piste, masques damé/forêt/rocher/route, ombre portée du soleil de février et occlusion du ciel précalculées, environ 98 000 arbres, `world.json`).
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
