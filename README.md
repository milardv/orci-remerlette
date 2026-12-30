# Orcières Merlette 1850 — ski 3D dans le navigateur

## Village Blender

Les façades proches des pistes utilisent les emprises IGN de `world.json`, les commerces OSM et des références de l’office de tourisme pour [Le Roc Blanc](https://www.orcieres.com/sejourner/hebergements/villages-vacances/belambra-clubs-le-roc-blanc-orcieres-fr-4562961/) et [Rocherousse](https://www.orcieres.com/sejourner/restaurants-bars/restaurant-de-rocherousse-orcieres-fr-4562975/). Les ouvertures, terrasses et devantures sont reconstituées. Les appartements sont représentés de l’extérieur.

Pour Blender 5.2 avec Python 3.13, depuis la racine du jeu, ces commandes remplacent `tools/village.blend` et `public/data/village.glb`.

```sh
uv pip install --target raw/blender-lib --python-version 3.13 --no-deps shapely==2.2.0
blender -b --factory-startup --python-exit-code 1 -P tools/village.py
```

Le GLB stocke les placements dans les propriétés des modules. Le fichier Blender contient les exemplaires liés pour inspection. Après réordonnancement des bâtiments IGN, vérifier les indices de Rocherousse (163, affiché par `src/world/chalet.ts`), des boutiques (1187) et du Roc Blanc (1312), puis régénérer le village.

## Données

Three.js + Vite. Relief, orthophotos et bâtiments IGN, pistes et remontées OpenStreetMap (noms réels), sons ElevenLabs.

Les tracés de `tools/pistes.json` partent d'OpenStreetMap et ont été recentrés sur les couloirs du [plan interactif de la station](https://www.orcieres.com/live/plan-interactif/) (relevé le 2026-12-22), qui a aussi fourni noms, couleurs et pistes manquantes. `tools/build.py` les reprend ; après une retouche à la main, lancer `.venv/bin/python tools/names.py`, puis `.venv/bin/python tools/degager.py` pour retirer les arbres et rochers tombés sur une piste.

Les remontées sont modélisées à l’échelle du jeu, à partir de références visuelles. `blender -b --factory-startup --python-exit-code 1 -P tools/lifts.py` remplace `tools/lifts.blend` et `public/data/lifts.glb`. Les pièces sont espacées dans Blender pour faciliter leur édition. Le jeu utilise leur géométrie locale et leurs couleurs de sommets. Conserver les origines des pinces et des pivots de garde-corps. Les gares (Drouvet, Estaris, Rocherousse, sièges à pince fixe), canons à neige, filets et chalets de pisteurs s'inspirent des webcams de la station ; `STATIONS` dans `src/world/lifts.ts` attribue une allure à chaque gare et `src/world/details.ts` place le reste.

Le skieur est modifiable dans `tools/skier.blend`. Three.js anime son squelette dans `src/player/avatar.ts`. Le même fichier contient toute la garde-robe et les figurants allégés (`src/world/extras.ts`) ; `src/player/wardrobe.ts` associe chaque choix à une pièce et dessine les motifs, `src/player/look.ts` liste les choix et les styles. Depuis la racine du projet, `blender -b --factory-startup --python-exit-code 1 -P tools/skier.py` régénère le fichier Blender et `public/data/skier.glb`, en écrasant les retouches manuelles.

Le corps (homme, femme, et l'enfant tiré du visage féminin) vient du paquet « Human Base Meshes » de la Fondation Blender, sous licence CC0 : `tools/corps.py` en extrait `tools/corps.npz`, que `tools/skier.py` met dans la pose du jeu.

Dans « Mon skieur », taper `bimbo` ou toucher cinq fois rapidement l’onglet **Silhouette**, puis choisir **Titine**. Le déblocage reste sur l’appareil. Le code fonctionne aussi dans « Nom sur les pistes » et le jeu rétablit le nom précédent.

Titine utilise le maillage féminin adulte de [Human Base Meshes](https://www.blender.org/download/demo-files/#assets), retravaillé dans Blender. Pour régénérer uniquement `tools/titine.blend` et `public/data/titine.glb`, lancer `blender -b --factory-startup --python-exit-code 1 -P tools/skier.py -- --titine`. La génération requiert la photo locale `raw/titine-reference.png` (387 × 516, hors dépôt) et les poses de `tools/titine-motion.npz`. Le fichier Blender contient deux virages en boucle sur 72 images à 24 i/s. Le GLB embarque le corps, le visage et les cheveux. Le jeu y ajoute son équipement et calcule les mouvements dans `src/player/titine.ts` avec quatre points pour la poitrine, quatre pour le bassin et deux pour les cheveux. Le canal bleu des couleurs de sommets donne la distance au bord du maillot, avec 0,5 sur la couture.

Microrelief de la neige : [Snow 04, Poly Haven](https://polyhaven.com/a/snow_04), normale OpenGL 1K.

## Jouer

```bash
npm install          # une seule fois
npm run dev          # http://localhost:5188
```

Version optimisée : `npm run build` puis `npm run preview` (http://localhost:5189).

Commandes (modifiables dans Options) : gauche/droite ou Q/D = virer, Maj = schuss (œuf), haut ou Z = pousser sur les bâtons, bas ou S = freiner, Espace = saut (maintenir pour sauter plus haut) et se lever du siège à l'arrivée, E = prendre la remontée, quitter la file, lâcher la perche, baisser ou relever la barre du siège, T = chausser ou déchausser à l'arrêt, F maintenu = accélérer la remontée, Tab = passer devant dans la file, puis arriver en haut, C = caméra, souris glissée = tourner autour du skieur, molette = distance, V = recentrer, M ou clic sur la mini-carte = carte 3D (glisser pour se déplacer, clic droit pour tourner, molette pour zoomer, clic sur une piste pour partir de son sommet, sur une remontée ou sur le restaurant pour s'y rendre ; au doigt, un premier appui affiche le nom de la piste, un second y emmène), R = dernier départ, Échap = pause et options (graphismes, caméra, commandes, sons). Manette prise en charge.

## Mode histoire et mode libre

- **Histoire** : le forfait n'ouvre que Drouvet 1. Chaque piste descendue jusqu'en bas (60 % du tracé au moins) s'ajoute au plan, et leur nombre ouvre les remontées une par une : Botte Croze (1), Rocherousse (3), Méollion (6), Estaris (10), Muande (14), Manrouse (19), Drouvet 2 (24), Croze des Hommes (29), Gnourou (34), Serre-Eyraud (40).
- **Étoiles** : trois par piste (descendue, sans chute, temps de référence battu contre la montre). Elles ouvrent le Snowpark (6), le slalom (12), le Grand Saut (20) et la Grande Ligne (35).
- **Accueil** : au premier départ, à pied sur le front de neige, Marcelle la marmotte présente le principe et les gestes au rythme du joueur (`src/player/welcome.ts`). « Passer » l'arrête pour de bon.
- **Défi du jour** : une étoile de plus, sur une piste ouverte tirée de la date, avec une série de jours.
- **Conditions du jour** (`src/world/weather.ts`) : dès trois pistes descendues, jusqu'à trois d'entre elles ont chaque jour du verglas, un jour blanc ou du vent de travers, avec une étoile de plus sans chute. Jamais sur une piste à découvrir, ni en chrono, en course ou en mode libre. Se coupe dans les options.
- **Affichage** : lancé, le compteur se réduit à la vitesse. Hors-piste, une flèche mène à la piste à descendre la plus proche.
- **Plan** : la carte 3D et la boussole ne montrent que ce qui est ouvert, en pointillés tant que la piste reste à descendre. Une remontée qui vient d'ouvrir s'y dessine.
- **Entre amis** : une remontée fermée laisse passer si un ami s'y trouve déjà.
- **Libre** : tout est ouvert comme avant. Le mode se change aussi depuis la carte.

Paliers, temps à battre et suivi des descentes : `src/player/story.ts` ; écrans : `src/ui/story.ts`.

## Météo et heure

- **Histoire** : le ciel suit la vraie météo de la station. `src/world/meteo.ts` lit Open-Meteo (CC BY 4.0, sans clé) à 1 850, 2 250 et 2 650 m, garde le relevé 20 minutes et retombe sur le dernier connu, puis sur un grand soleil, sans connexion. L'heure est celle de Paris, ramenée entre 9 h 15 et 16 h.
- **Libre** : neuf ciels (dont la vraie météo), l'heure de 6 h à 22 h et la poudreuse, depuis le menu Mode libre, Options > Météo ou la pause.
- **Poudreuse** : 30 cm hors piste par défaut, réglable de 0 à 150 cm en mode libre, et en option sur les pistes aussi. Au-delà de 30 cm, la neige s'accumule sur le relief (`heap` dans `src/world/snow.ts`) : on s'y enfonce, elle freine, et elle recouvre les petits rochers. Les gares, les modules et les abords des bâtiments restent dégagés.
- **Rendu** : `src/world/ambience.ts` compose lumière, brouillard par altitude, bancs de brume, mer de nuages, flocons et pluie ; `src/world/shade.ts` recalcule les ombres portées des montagnes quand l'heure change, un carreau par image. La neige fraîche recouvre le damage et freine.

## Contre la montre

Sur chacune des 60 pistes, dans les deux modes : depuis le départ de la piste, la carte 3D ou Progrès, onglet « Chronos ». R relance.

- Le chrono part sur la ligne. Un cerceau manqué ajoute 3 s, comme une porte du slalom ; plus de 4 s hors de la piste arrêtent le chrono, la descente continue.
- Les cerceaux varient de place, de taille et d'écart ; beaucoup suivent une bosse, et 19 sont suspendus : il faut décoller pour les atteindre.
- Cinq échelons : référence, bronze, argent, or, diamant. Ils se déduisent de deux temps par piste (descente tranquille, descente à fond), mesurés par un pilote automatique qui passe tous les cerceaux : table `PACE` de `src/player/story.ts`.
- Le fantôme rejoue le meilleur temps et chaque cerceau affiche l'écart. Il reste sur l'appareil (IndexedDB) ; les records suivent la sauvegarde.

Cerceaux : `src/world/hoops.ts` ; chrono : `src/player/trial.ts` ; fantôme : `src/player/ghost.ts` ; écrans : `src/ui/trial.ts`.

## Chausser et déchausser

**Skier → Front de neige** démarre à pied au bas des pistes, skis sur l'épaule. T les pose dans la neige et chausse un pied après l'autre ; T à l'arrêt déchausse et les remet sur l'épaule. Espace plante les skis ou les reprend, F accélère le geste. Les autres départs se font skis aux pieds.

`src/player/gear.ts` pilote les skis hors des pieds. La déchausse rejoue la chausse à l'envers ; les bruits sont calés sur les instants `CLICK` et `STEP`.

## Secours en motoneige

**Secours en motoneige** au menu, ou une étiquette rouge du plan 3D. On part du front de neige ou du Snowpark ou d'un chalet de pisteurs (Drouvet 2, Estaris, Muande), en balade libre ou de service : la radio propose alors des interventions, avec le nom de la piste et le numéro de la balise, à accepter ou non.

Commandes : haut/bas pour accélérer et freiner (puis reculer), gauche/droite pour tourner, Espace pour l'avertisseur, E pour agir sur place, F pour demander une intervention, T pour reprendre les skis, R pour revenir à la base, 1 à 3 pour répondre.

Déroulé : rejoindre la personne (la flèche suit les pistes, `src/world/paths.ts`), s'arrêter au-dessus d'elle pour la protéger, choisir le bon matériel puis l'évacuation (traîneau, place arrière, hélicoptère), et la confier en douceur au poste le plus proche : front de neige ou gare de télémix. Huit cas, trois étoiles : bons gestes, arrivée rapide, transport en douceur (ou zone protégée pour l'hélicoptère).

Vitesses de pointe à plat sur neige damée : environ 125 km/h seule, 100 avec le traîneau vide, 85 avec un blessé. Le bruit du moteur (trois cylindres quatre temps) est calculé dans `src/audio.ts`.

Sauts : la machine quitte la neige avec son élan et retombe selon la gravité. En l'air, les gaz lèvent le nez et le frein le fait plonger, par réaction de la chenille. Les suspensions avalent la réception ; trop fort, de travers, nez planté ou hors de la selle, le pilote est éjecté. Un blessé à bord souffre à chaque réception.

Figures (`src/player/stunts.ts`), sans traîneau, Espace tenu en vol avec une direction : No-hander, Superman, Tsunami, Whip, Can-can, Backflip. Départ conseillé : Snowpark.

Conduite dans `src/player/sled.ts`, missions dans `src/player/rescue.ts`, affichage dans `src/ui/rescue.ts`. Le modèle suit une motoneige utilitaire à chenille large, sans marque : `blender -b --factory-startup --python-exit-code 1 -P tools/motoneige.py`. C'est un jeu, pas une formation aux premiers secours.

## Activités de la station

**Activités et secours** au menu, une étiquette jaune du plan 3D en mode libre, ou sur place en s'arrêtant au départ. Chaque activité se termine par un résultat et trois étoiles, gardés sur l'appareil.

| Activité | Où | But |
|---|---|---|
| Roll'Air Câble | Du Drouvet au lac Long | Dépasser 120 km/h, rester stable, arriver doucement |
| Snake Gliss | Mézelle, au coucher du soleil | En tête, ne perdre personne ; en queue, encaisser les coups de fouet |
| Bouées | Plateau de Rocherousse | Tenir les virages relevés, seul, à 4 ou à 8 |
| Chiens de traîneau | Plateau de Rocherousse | Doser le galop de huit huskies sans verser |
| Descente aux flambeaux | Marmotte, de nuit | Garder sa place dans la file, jusqu'au feu d'artifice |
| Dameuse | Front de neige, après la fermeture | Refaire tout le velours |
| Pisteur d'un jour | Les Bouquetins, 8 h 15 | Cinq tâches avant l'ouverture de 9 h |

Le code est dans `src/player/outings/` : `outing.ts` porte ce que toutes partagent, puis un fichier par activité. L'affichage est dans `src/ui/outings.ts`. Modèles et sons ne se chargent qu'à la première sortie : `tools/activites.py`, `tools/husky.py` (Blender) et `tools/sounds.py`.

## Classements

À l'arrivée d'un contre la montre et après un beau saut, le jeu montre un podium et le classement de tous les joueurs : pseudo, date et résultat. Un saut compte pour la hauteur, la longueur et les points. Le service est dans `serveur/` (`pistes.js` pour les pistes acceptées, objet durable `TABLEAU`), l'affichage dans `src/ui/ranks.ts` et `src/ui/podium.ts`. En local : `node serveur/essai.mjs 5191`, puis `VITE_PERSOS=http://localhost:5191 npm run dev`.

## Drone

## Remontées

- **File d'attente** : chaque groupe attend le siège ou la perche qu'il prendra vraiment. On avance à son tour, la borne lit le forfait, puis on se présente à la ligne (`src/world/queue.ts`, qui choisit aussi de quel côté placer la file, à l'écart des lignes, des bâtiments et des autres files).
- **Perchman** : posté à l'embarquement. Après une chute ou une perche perdue près du départ, il ralentit la ligne, vient aider, puis fait passer devant (`src/world/attendant.ts`).
- **Téléski** : le skieur attrape la perche de la main droite et garde ses deux bâtons dans la gauche. Gauche/droite pour se déplacer sur la trace, Espace pour un petit saut, E pour lâcher à l'arrivée ; sinon la perche est arrachée des mains et on perd de la vitesse. Freiner trop longtemps la fait échapper. Les skis marquent la neige (`src/player/tow.ts`).
- **Télésiège** : E baisse la barre après l'embarquement, E la relève avant l'arrivée. Barre encore baissée au quai : la ligne s'arrête jusqu'à ce qu'elle soit relevée. Au quai, se lever avec Espace quand le repère est dans le vert : l'élan dépend du moment, trop tôt ou trop tard c'est la chute. À plusieurs sur le même siège, accélérer (F) ou arriver en haut (Tab) vaut pour tous (`src/player/tandem.ts`).
- **Sortie de télésiège** (`src/world/exits.ts`) : au sommet, la neige est aplanie droit devant le siège, en pente douce ; on s'éloigne dans l'axe, sans tourner.

## Entre amis

**Mon skieur** (menu, pause ou fenêtre des potes) règle le nom, la silhouette, la tenue, les accessoires, les chaussures et les skis, pièce par pièce ou à partir d'un style complet. Le choix reste sur l'appareil et les potes le voient, même en cours de partie.

**Avec des potes** (menu ou pause) crée une partie et affiche son lien et son QR code ; ouvrir le lien fait entrer dans la partie (10 joueurs au plus). Chacun voit les autres skier, marcher, boire un verre ou prendre les remontées ; on peut partager un télésiège. Les amis apparaissent sur la mini-carte et la carte 3D, où un clic sur l'un d'eux ouvre sa fiche : **Rejoindre** amène à côté de lui, ou sur son siège s'il reste une place.

Les navigateurs se parlent directement (WebRTC, `src/net/`), sans serveur de jeu ; l'annuaire public de PeerJS sert seulement à se trouver. Si le joueur qui a créé la partie s'en va, un autre prend le relais sur le même lien. Certains réseaux d'entreprise bloquent ces échanges.

**Gabarit** (« Mon skieur », Silhouette) : homme, femme ou enfant, de mince à obèse. `src/player/build.ts` en tire la forme du corps et la physique : poids, prise au vent, détente, réception, enfoncement dans la poudreuse, vivacité, endurance, et le choc quand on se percute. L'homme moyen garde les réglages d'origine.

**Engins** (premier onglet de « Mon skieur ») : skis, snowboard, snowscoot, yooner, airboard ou speed riding. Chacun a sa glisse, ses attitudes, ses poses en l'air, sa façon de prendre un télésiège, d'être porté à pied et de tomber ; amis et fantôme le montrent aussi. Réglages et attitudes : `src/player/rides.ts` ; un nouvel engin s'ajoute à la fin de la liste. Les modèles (`public/data/engins.glb`, chargés au premier choix) viennent de :

```bash
blender -b --python-exit-code 1 --python tools/engins.py
```

**Speed riding** : des skis et une petite voile. Elle se gonfle en prenant de la vitesse ; vers 45 à 50 km/h, tenir Espace (Tirer au doigt) tire les deux poignées et fait décoller. En l'air, seule la vitesse fait monter : tirer donne une ressource d'une à deux secondes puis ralentit la voile, et trop cabrée elle décroche ; relâcher la laisse replonger. ↑ ou Maj piquent (90 km/h), ↓ freine, ← → inclinent la voile et coûtent de la hauteur. Bras hauts elle plane à 60 km/h avec une finesse de 3 : elle suit les pentes raides et se pose dès que ça s'aplatit. Deux appuis rapides du même côté lancent un tonneau (20 m de hauteur et 58 km/h au moins). La voile reste au sac pendant un chrono, une course, une activité et dans la Grande Ligne ; ses vols ont leurs propres succès et ne comptent pas dans les classements de sauts. Physique : `src/player/wing.ts` (profil, tangage et roulis avec inertie, décrochage) ; tissu et suspentes : `src/player/canopy.ts`.

**Messages** : Y (ou la bulle en haut de l'écran sur téléphone, ou « Discussion » sous la mini-carte et dans le menu pause) ouvre la discussion : tout l'historique, ce que chacun est en train d'écrire, arrivées et départs. Elle reste ouverte après un envoi ; cliquer sur la neige rend les commandes sans la fermer, Échap la ferme. Fermée, une pastille compte les messages non lus. Celui qui relaie la partie transmet les 48 derniers messages aux nouveaux venus (`src/ui/crew.ts`, `src/net/party.ts`). Une bulle au-dessus du skieur montre aux autres ce qui s'écrit, lettre après lettre, puis reste quelques secondes ; des phrases toutes prêtes évitent de taper en skiant.

## Courses entre amis

**Faire une course** (menu, pause ou écran des potes, dès qu'on est deux) : choisir une piste et le but, contre la montre ou score de figures ; les autres reçoivent l'invitation où qu'ils soient. Chevrons, fanions et arches marquent le tracé (`src/world/track.ts`), calculé pour 48 pistes dans `src/world/courses.ts`. Hors piste, 2,5 s de tolérance puis on est freiné ; R ramène sur le tracé. Après la première arrivée, les autres ont 45 s pour finir. En figures, le temps est limité et il faut avancer entre deux figures pour qu'elles comptent. Règles et messages : `src/net/race.ts` ; tous les joueurs doivent avoir la même version du jeu.

## Le Grand Saut

À côté de la piste Manrouse (menu **Skier**, ou étiquette du plan). Lancé en schuss, il donne environ quatre secondes de vol. `src/world/bigair.ts` façonne l'élan, le tremplin et la réception.

## La Grande Ligne

Un kilomètre de hors-piste sous le Drouvet, de 2 648 à 2 290 m (menu **Skier**, ou étiquette du plan) : corniche, avalanche, grotte, cascade de glace, paroi, grand vide, dameuse et barrière. Chaque passage rapporte des points ; les huit d'affilée donnent un chrono et un succès. Tracé, profil et décor sont dans `src/world/line.ts`, qui façonne le relief et écarte les arbres et rochers gênants ; le bandeau est dans `src/ui/passes.ts`.

`src/world/saga.ts` anime la descente : la plaque part quand on saute la corniche et l'avalanche poursuit le skieur jusqu'au pied de la cascade (elle rattrape au-dessous de 45 km/h environ), un hélicoptère de tournage attend sous le grand vide et s'écarte si l'on arrive trop lentement, le public et les fumigènes sont à l'arrivée. Trois courts plans au ralenti accompagnent les sauts ; ils se coupent avec l'option « Ralenti et caméras sur les belles figures » et n'existent pas dans la vue masque.

La vue « Dans le masque » (touche C) montre la descente à travers un masque de ski (`src/ui/goggles.ts`). `src/player/helm.ts` porte la tête du skieur : cou et jambes en ressort (compression, réception, apesanteur), grain de la neige sous les carres, houle de la poudreuse, vent sur le casque. En l'air le regard vise un peu après le point de chute prévu (`Skier.touch`) ; quand le corps tourne, il le tient tant que le cou le permet, puis part devant la rotation, là où le sol va reparaître. Une saisie se regarde avant de revenir à la neige. Options → Graphismes → « Secousses dans le masque » règle l'intensité (réduite d'office si le système demande moins d'animations).

## Joueurs et parties en ligne

Le menu montre chaque joueur connecté, seul ou en groupe, avec un bouton **Rejoindre** qui place à ses côtés sur les pistes. Pour cela, chacun ouvre en silence une partie dès le chargement ; rien ne l'affiche tant que personne n'est venu (`Party.welcomeAll`, `src/ui/lounge.ts`). Le code de la partie et les noms de ses joueurs sont alors visibles de tous ; décocher « On peut me voir et me rejoindre » ferme cette partie et n'envoie plus rien d'autre que la présence. Le service `serveur/` garde cette liste en mémoire seulement (route `/presence`), sans elle le jeu marche normalement.

## Mises à jour

À l'ouverture, la page est toujours demandée au réseau ; la copie hors connexion ne sert que sans réseau. Un jeu resté ouvert ou rappelé de l'arrière-plan compare sa version à celle en ligne (`src/ui/update.ts`) : il se recharge seul au menu, et propose « Mettre le jeu à jour » dans la pause sinon.

## Récompenses

Chaque grade offre une récompense (`src/player/prizes.ts`) : tenues à motif réservé, station de Serre-Eyraud, neige dorée ou arc-en-ciel. L'onglet « À débloquer » les montre comme une montée, puis l'arbre des figures (`src/ui/tree.ts`) : il se construit seul à partir de `how.from` dans `figures.ts`, figure de départ ou endroit du domaine (`SOURCES`). Les branches ouvertes depuis la dernière visite s'animent (`om.arbre`). Dans l'onglet Succès, ceux qui partagent une `line` se suivent sur une même ligne.

## Règles de glisse

- Sur une bosse subie, une flèche dirige encore ; elle ne lance une figure que si elle a le temps de finir. Pendant un chrono, les figures se demandent avec Espace seul (`src/player/gesture.ts`).
- Espace relâché moins de 0,18 s après un décollage subi donne quand même l'impulsion.
- En vol, les arbres et les bâtiments arrêtent le skieur à leur hauteur (`aloft` dans `src/main.ts`).
- Une chute dit sa cause. Dès que le corps ralentit, Espace ou ↑ relève plus vite.
- R se tient 0,6 s loin du départ ou en pleine activité ; un appui suffit pendant un chrono.

## Persos, succès et figures

`src/player/career.ts` garde jusqu'à 12 persos dans le navigateur (`om.persos`) : tenue, chiffres, remontées, pistes, figures choisies. « Progrès et persos », au menu comme en pause, montre les stats (avec celles des potes de la partie), les succès, les figures et les persos. Un perso se reprend par son nom sur le même navigateur ; un lien ou un QR code, qui contient toute la sauvegarde, l'emporte sur un autre appareil.

- Succès : `src/player/feats.ts`. Un succès est un chiffre du skieur et un seuil ; chaque remontée et chaque piste nommée (120 m skiés) a le sien.
- Figures : `src/player/figures.ts`. Une par direction du geste, à choisir dans l'écran Progrès ; `how` dit ce qui la débloque. Si le saut est trop court pour elle, la figure de base part à sa place.
- Ralenti : `src/player/director.ts` choisit les belles figures (plus de 850 points, ou jamais réussies), ralentit le temps et enchaîne des plans dégagés, puis rend la main une demi-seconde avant la réception. Jamais en course ; se coupe dans les options graphiques.

Le menu et « Progrès et persos » disent sur quel compte on joue et où vont ses progrès (`src/ui/account.ts`) : connecté et sauvegardé en ligne, hors ligne, code refusé, ou sur cet appareil seulement.

À l'arrivée (`src/ui/hello.ts`, à rouvrir par la pastille du menu), le jeu montre le profil en cours et propose de continuer, d'en reprendre un par son nom et son code, ou de créer un compte. Les progrès faits sans compte le rejoignent.

Rien ne s'écrase (`src/player/career.ts`) : deux versions d'un skieur sont toujours réunies en gardant le meilleur de chacune, entre appareils comme entre onglets, et une copie de la dernière sauvegarde lisible reste dans `om.persos.copie`.

### Retrouver un perso par son nom sur n'importe quel appareil

GitHub Pages ne garde rien : un petit service (`serveur/`, Cloudflare Workers) conserve les persos. Il se met à jour avec `npx wrangler deploy -c serveur/wrangler.toml` ; son adresse est dans `.env.production`. Sans adresse, comme avec `npm run dev`, le jeu n'en parle pas. Le service ne conserve qu'un hachage salé du code secret, bloque un nom une heure après dix codes faux, limite les appels par adresse IP et réunit les progrès de deux appareils. `node serveur/essai.mjs` contrôle ses règles, `node serveur/essai.mjs 5191` le fait tourner en local.

## Commandes à l'écran

Sur ordinateur, `I` ouvre à côté de la mini-carte la liste des actions possibles (vue, drone, carte, chaussage…), cliquables sans arrêter la glisse, avec le rappel des touches (`src/ui/commands.ts`).

## Téléphone et tablette

Manche flottant à gauche (vers le haut pour pousser, à fond pour le schuss ou courir, vers le bas pour freiner), boutons à droite selon la situation : saut et frein à ski, boussole des figures en l'air, lâcher sur un téléski, monter et descendre pour le drone. L'invite orange est elle-même un bouton. Glisser ailleurs tourne la caméra, écarter deux doigts la rapproche. Taille, opacité et côté du manche se règlent dans Options > Commandes (`src/ui/touch.ts`).

Au premier appui, le jeu passe en plein écran et verrouille le paysage. Sur iPhone, Safari ne le permet pas : un écran demande de tourner le téléphone, et le vrai plein écran passe par l'installation.

Le jeu s'installe sur l'écran d'accueil (menu > Installer ; sur iPhone, Partager > Sur l'écran d'accueil) et se lance alors en plein écran. Après une première visite il fonctionne sans réseau, sauf les parties entre amis : `src/sw.js` garde les fichiers, chacun demandé avec l'empreinte de son contenu (`vite.config.ts`). Icône : `tools/icon.svg`.

Drone : sur les skis au sol, appuyer sur G pour décoller et à nouveau sur G pour reprendre le ski au même endroit. Flèches haut/bas pour avancer/reculer, gauche/droite pour tourner, Espace/Maj pour monter/descendre, F pour accélérer. Glisser la souris pour orienter la caméra, molette pour l'incliner, C pour alterner vue embarquée et poursuite. M affiche le drone et le skieur sur le plan.

`?fixed` dans l'URL désactive la résolution adaptative (utile pour mesurer).

## Gestes et bruits de ski

`src/player/form.ts` décide des instants du geste (planté de bâton, prise de carre, dérapage, arrêt, impulsion, réception, pas glissés) ; la pose du corps et les sons partent des mêmes instants. Un contact prévisible est annoncé un peu avant d'avoir lieu, du retard de la sortie audio (casque sans fil compris). Les bruits continus (glisse, carre, raclement, poudreuse, vibration) suivent la charge et le dérapage calculés par la physique.

`tools/sounds.py` génère les sons avec ElevenLabs (clé dans `ELEVENLABS_API_KEY`, numpy requis), place le choc au tout début de chaque fichier et égalise les boucles.

## Chutes

Causes : obstacle, réception ratée, sortie de siège mal calée, choc avec un skieur ou un ami (le risque augmente avec la vitesse ; pas de choc entre amis en course). Sur une bosse ou une rupture de pente, les skis décollent d'autant plus que la vitesse est grande ; les jambes absorbent les petites (`leaves()` et `LEGS` dans `src/player/skier.ts`, à augmenter pour moins décoller).

`src/player/fall.ts` simule le corps par neuf points reliés (chocs sur la neige, arbres, murs) ; les skis déchaussent au-dessus de 5 m/s, puis le skieur se relève et les rechausse. Les bruits partent des chocs calculés. Le ralenti se coupe dans les options ; en course, le chrono continue en temps réel.

## Mise en ligne

Chaque push sur `main` construit le jeu et le publie sur GitHub Pages (`.github/workflows/pages.yml`) : https://milardv.github.io/orci-remerlette/. À activer une fois dans le dépôt : Settings → Pages → Source : GitHub Actions. Le premier chargement télécharge environ 100 Mo.

## Restaurant de Rocherousse

Accès : **Skier → Restaurant de Rocherousse**, la carte 3D, ou à skis. À l'arrêt près du chalet, T déchausse et les skis restent plantés sur place. Skis sur l'épaule, on ne monte pas sur la terrasse : les planter avant. À pied : flèches pour marcher, Maj pour courir, E pour commander au bar, s'asseoir sur un transat libre, se lever, T pour rechausser près des skis, Espace pour boire une gorgée, C pour la vue subjective.

L'extérieur (pignons, cheminée, terrasse, transats) suit des photos publiques du restaurant. L'intérieur est une interprétation, faute de photo. `blender -b --factory-startup --python-exit-code 1 -P tools/rocherousse.py` remplace `tools/rocherousse.blend` et `public/data/rocherousse.glb`. `src/world/chalet.ts` affiche le chalet et aplanit le terrain, `src/player/visit.ts` gère le joueur à pied.

Au comptoir : bière, barquette de frites ou panini (`src/world/snack.ts`), à déguster debout ou dans un transat (sac posé à côté, assis, puis allongé) ; la caméra passe devant pendant la bouchée. Une bière finie rend ivre trois minutes (`src/player/tipsy.ts`) : la vue reste nette, le perso est joyeux (bras au ciel, rires), courageux (sauts plus hauts) et mal équilibré (corps qui tangue, cap qui flotte, embardées à contrer). Chaque verre, jusqu'à cinq, relance les trois minutes et renforce les effets. Pendant ce temps, la diagonale lance la **Tournée générale**, faisable seulement ivre ; un panneau propose son tuto dès le verre fini, et elle rapporte davantage à chaque verre. Un enfant est servi en jus de pomme. L'ivresse se coupe dans les options.

## Rochers, arbres et nuages

- `blender -b --factory-startup --python-exit-code 1 -P tools/nature.py` produit les modèles (`public/data/nature.glb`).
- `.venv/bin/python tools/nature_place.py` les implante hors des pistes, remontées, routes et bâtiments : 49 000 végétaux et environ 58 000 rochers, là où la neige ne tient pas. Les arbres et les gros rochers arrêtent le skieur.
- `src/world/clouds.ts` calcule cumulus et cirrus dans un panorama, au chargement puis à chaque changement de météo, une tuile par image.

## Neige

`src/world/snow.ts` calcule au chargement l'enneigement du domaine : creux et versants sous le vent chargés, crêtes pelées où l'herbe affleure, plaques dures sur les pistes peu enneigées. L'épaisseur affichée à côté du nom de la piste est une estimation du jeu, pas un relevé. Elle freine plus ou moins les skis hors piste.

Autour du joueur, un maillage fin donne son relief à la couche de neige : bosses au bord des pistes, traces creusées par les skis et marques de chute (`src/player/tracks.ts`), conservées pendant la session. En qualité légère, ces détails restent dessinés dans l'ombrage, sans relief. La hauteur de neige est calculée deux fois, dans `LAYER_GLSL` et dans `SnowCover.surface()` : modifier les deux ensemble.

## Station et slalom

Physique du saut (`src/player/skier.ts`) : l'élan se change en hauteur (1 m sur place, près de 2 m lancé), une détente gardée jusqu'à la lèvre s'ajoute au tremplin, la rotation en vol a une inertie, le corps suit la trajectoire puis se cale sur la pente de réception. Poser dans la pente ne coûte presque rien, à plat le choc freine.

**Skier → Snowpark · Freestyle** : trois tremplins aménagés pour le jeu près du téléski Snowpark. Garde le cap entre les fanions pour décoller automatiquement. Plus de 300 grosses bosses (trait et fanions bleus) et environ 750 petits tas de neige sont aussi posés au bord des pistes (`src/world/kickers.ts`). Les figures marchent aussi sur tous les autres sauts.

Pendant un saut assez long (0,75 s estimées), la direction choisit la figure et n'oriente plus le skieur (`src/player/gesture.ts`) :

| | Clavier | Doigt |
|---|---|---|
| Salto avant, salto arrière, 360° | ↑, ↓, ← ou → | glisser le pouce dans cette direction |
| Cork 720 | deux flèches en diagonale | glisser en diagonale |
| Mute grab | tenir Espace | laisser le pouce posé |
| Superman, aigle écarté, daffy | Espace tenu et ↑, ↓, ← ou → | pouce posé puis glissé |
| Figure automatique | Espace bref | appui bref |

- Une direction donnée jusqu'à 0,25 s avant le décollage compte. La boussole (`src/ui/compass.ts`) grise les rotations qui n'ont plus le temps de finir : elles ne partent pas. Sur un saut court, une rotation tourne jusqu'à 30 % plus vite.
- Une pose rapporte plus en la tenant longtemps et se combine avec une rotation, qu'elle ralentit. Il faut la relâcher avant la neige : tenue jusqu'au sol, c'est la chute. Une rotation non terminée aussi ; de justesse, la réception coûte de la vitesse et la moitié des points. Redemander une rotation en fin de tour l'enchaîne.
- Touches directes et manette : X 360°, B salto arrière, N salto avant, H Cork 720 ; à tenir : J mute grab, K aigle écarté, L daffy, U superman. Elles lancent la rotation même si le temps manque.

Le score est la somme des points multipliée par le nombre de figures réussies à la réception (`src/player/tricks.ts`). R relance la descente.

Les skieurs et les groupes de cours suivent les tracés des pistes. Les passagers partagent les sièges avec le joueur. On peut les percuter.

Dans **Skier → Slalom · Le Goulet**, passer entre les deux fanions de chaque porte. Le chrono démarre après un mètre. Une porte verte est validée, une grise ajoute trois secondes. R relance le parcours. Le meilleur temps est conservé dans le navigateur.

## Données

- `tools/fetch.py` : télécharge dans `raw/` le MNT LiDAR HD IGN (10 km au pas de 2,44 m), le RGE ALTI (64 km au pas de 125 m), les orthophotos IGN, OSM (pistes, remontées, forêts, lieux) et les bâtiments BD TOPO.
- `tools/build.py` : produit `public/data/` (lissage du MNT à 2,2 m hors piste et 5,5 m sur piste, masques damé/forêt/rocher/route, ombre portée du soleil de février et occlusion du ciel précalculées, environ 98 000 arbres, `world.json`).
- `tools/sounds.py` : génère `public/audio/` avec l'API ElevenLabs (clé `ELEVENLABS_API_KEY`), sans régénérer les fichiers existants. `ffmpeg` cale l'attaque et le niveau des bruits courts.

```bash
uv venv .venv && uv pip install -p .venv numpy pillow scipy
.venv/bin/python tools/fetch.py && .venv/bin/python tools/build.py
```

## Limites connues (v1)

- Façades procédurales (fenêtres, bois, balcons) posées sur les vraies emprises et hauteurs IGN ; pas de modèles photogrammétriques.
- Sièges, gares et pylônes modélisés de façon générique ; tracés et longueurs réels.
- Le relief IGN servi en WMS est un peu lissé ; les petites ruptures de pente (bosses, murs) ne sont pas toutes présentes.
- Pas encore de dameuses.

## Partir de n'importe où

Sur le plan en relief (M), cliquer ou toucher la neige plante un fanion : altitude, pente, puis **Partir d'ici**, ou un second appui au même endroit. Sur une piste, la fiche propose aussi son sommet. Le skieur part face à la pente ; si un sapin, un rocher ou un mur occupe la place, il est posé juste à côté (`dropAt` dans `src/main.ts`).

## Marmottes

De temps en temps, une à trois marmottes guettent au bord d'une piste devant le skieur, sifflent à son approche, traversent au galop et plongent dans leur terrier. Elles l'évitent toujours : elles accélèrent si elles ont le temps de passer, sinon elles s'arrêtent. `tools/marmotte.py` sculpte le modèle, son squelette et ses allures dans Blender (`public/data/marmotte.glb`) ; `src/world/marmots.ts` gère le pelage et les traversées.

```bash
blender -b --python-exit-code 1 --python tools/marmotte.py
```

## Apprendre les figures

Dans **Progrès et persos → Figures**, chaque carte ouvre une fiche : démonstration animée au ralenti (`src/ui/demo.ts`, où le skieur du joueur exécute la vraie figure) et étapes pour la lancer au clavier ou au pouce (`src/player/lessons.ts`). Une figure ajoutée dans `figures.ts` doit y recevoir sa phrase. Sur ordinateur, la charge du saut se lit sur l'anneau de la boussole, à droite du skieur.

## Fluidité

`src/world/tiles.ts` découpe les objets répétés (arbres lointains, jalons, panneaux, pylônes) en carrés : hors champ ou trop petit à l'écran, un carré n'est pas dessiné. La neige est dessinée après les objets qui la cachent. Pour ajouter des objets répétés sur tout le domaine, passer par `split()` ; pour un groupe qui ne bouge jamais, `freeze()` évite de recalculer sa position à chaque image. Derrière une fenêtre (pause, options…), le jeu ne redessine que 20 fois par seconde.

Chaque modèle de plus de 60 triangles reçoit au chargement des versions allégées (`src/world/lighten.ts`) : mêmes sommets, moins de faces, rangées à la suite de son index. À chaque dessin, la version est choisie selon la taille d'un pixel à cette distance, ou d'un point de la carte d'ombre ; `reach()` raccourcit de même les distances d'affichage quand l'image est moins haute. Un modèle peint par ses uv n'est allégé que dans son ombre. Le bruit des matériaux est lu dans une texture : tout matériau qui utilise `NOISE_GLSL` doit recevoir `uGrit`.

Sur téléphone, 60 images par seconde au plus (réglable dans les options, 30 pour économiser la batterie), quelle que soit la fréquence de l'écran ; si l'appareil ne suit pas même à basse définition, le jeu passe de lui-même à 30 images régulières.

En qualité légère (celle des téléphones), les matières perdent leurs reflets (`src/world/matte.ts`) et la neige comme le relief lointain se contentent d'une douzaine de lectures de texture au lieu de 45 (`RELIEF_LIGHT` dans `terrain.ts`). Le relief éloigné est dessiné par blocs de 16 ou 32 carrés, dans toutes les qualités.

Quand un téléphone peine, le jeu baisse d'abord la netteté, puis raccourcit les distances d'affichage, et ne passe à 30 images qu'en dernier. La netteté trouvée est gardée pour la partie suivante. « Afficher les performances », dans les options graphiques, donne la cadence, la pire image, le temps de calcul et la puce graphique : une capture de cette ligne suffit pour savoir ce qui freine un appareil.

Les loggias et fenêtres du village sont triées une par une (`Fronts` dans `village.ts`) : détaillées de près, allégées plus loin, simples panneaux au-delà. Un téléphone qui peine en qualité équilibrée ou élevée repasse en légère au lancement suivant.

L'image est dessinée à la finesse que l'appareil tient, puis agrandie avec un filtre net (`src/display.ts`) ; textes et boutons restent à pleine définition. Tout rendu à l'écran passe par `display.render()`. Un décor immobile à plusieurs matières doit passer par `sortMaterials()` et `singlePass()` (`matte.ts`), qui évitent des changements d'état inutiles.

Essayé sans gain mesurable, donc absent : ne calculer les détails de la neige que de près, écarter ce qui passe derrière une crête, découper les anneaux de neige en relief. Le coût restant est celui des pixels de neige.

## Relief

`tools/build.py` écrit `tools/near.f32` (67 Mo, hors du site) ; `tools/relief.py` en tire `public/data/near.relief` (11 Mo, précision de 5 mm). Un téléchargement coupé est repris automatiquement.
