"""Husky d'attelage : corps sculpté en volumes fondus, harnais, squelette et trois allures.

blender -b --python-exit-code 1 --python tools/husky.py [-- image.png]
Écrit public/data/husky.glb et tools/husky.blend. Mètres ; dans le script (x, avant, haut). Outils de tools/marmotte.py.
L'alpha des couleurs de sommet dit la part de robe foncée : src/player/outings/dogs.ts en tire plusieurs chiens.
"""
import sys
from pathlib import Path
SRC = (Path(__file__).resolve().parent / 'marmotte.py').read_text()
part = lambda a, b: SRC[SRC.index(a):SRC.index(b)]
exec(SRC[:SRC.index('EYE = (')]); exec(part('def surface(', 'def coat(')); exec(part('def paint(', '# ------------------------------------------------------------ squelette'))
OUT = HERE.parent / 'public/data/husky.glb'; FACES = 8000
EYE = (0.0355, 0.4335, 0.683)

# ------------------------------------------------------------ corps
def skull(g):
    d = join(ball(g, (0, 0.385, 0.672), (0.069, 0.074, 0.06)), ball(g, (0, 0.345, 0.64), (0.074, 0.07, 0.072)), k=0.03)
    d = join(d, ball(g, (0, 0.475, 0.65), (0.0355, 0.07, 0.031), -5), k=0.028); d = join(d, ball(g, (0, 0.53, 0.65), (0.024, 0.026, 0.022)), ball(g, (0, 0.47, 0.622), (0.027, 0.06, 0.015), 4), k=0.014)
    for s in (-1, 1):
        d = join(d, ball(g, (s * 0.044, 0.385, 0.642), (0.036, 0.05, 0.042)), k=0.024)                    # joues
        d = join(d, ball(g, (s * 0.031, 0.43, 0.7), (0.014, 0.022, 0.0075), 0, s * 18), k=0.012)           # arcade
        d = cut(d, ball(g, (s * 0.041, 0.436, 0.683), (0.0105, 0.0125, 0.009)), k=0.006)
        # oreille dressée, creusée vers l'avant
        ear = join(ball(g, (s * 0.046, 0.352, 0.727), (0.0285, 0.021, 0.03)), ball(g, (s * 0.0495, 0.349, 0.756), (0.018, 0.016, 0.032)), ball(g, (s * 0.052, 0.348, 0.782), (0.0085, 0.0095, 0.016)), k=0.014)
        d = join(d, cut(ear, ball(g, (s * 0.0495, 0.368, 0.745), (0.0155, 0.0125, 0.03)), k=0.005), k=0.012)
    mouth = np.maximum(np.abs(g.z - 0.6315 - 0.1 * np.abs(g.x)) - 0.0016, np.maximum(0.44 - g.f, np.abs(g.x) - 0.032)); return cut(d, mouth, k=0.004)

def fore(g, s):
    d = join(ball(g, (s * 0.083, 0.165, 0.42), (0.05, 0.075, 0.1), 15), rod(g, (s * 0.088, 0.15, 0.4), (s * 0.09, 0.115, 0.315), 0.047, 0.036), rod(g, (s * 0.09, 0.115, 0.315), (s * 0.086, 0.15, 0.1), 0.031, 0.0195), rod(g, (s * 0.086, 0.15, 0.1), (s * 0.086, 0.163, 0.035), 0.0195, 0.021), k=0.022)
    d = join(d, ball(g, (s * 0.086, 0.18, 0.0235), (0.027, 0.036, 0.0225)), k=0.016)
    for i in (-1.5, -0.5, 0.5, 1.5): d = join(d, ball(g, (s * 0.086 + i * 0.0125, 0.208 - abs(i) * 0.005, 0.0155), (0.0078, 0.0145, 0.0135)), k=0.004)
    return d
def hind(g, s):
    d = join(ball(g, (s * 0.076, -0.235, 0.4), (0.052, 0.095, 0.105), -15), rod(g, (s * 0.082, -0.23, 0.38), (s * 0.09, -0.165, 0.29), 0.062, 0.042), rod(g, (s * 0.09, -0.165, 0.29), (s * 0.084, -0.315, 0.15), 0.041, 0.021), rod(g, (s * 0.084, -0.315, 0.15), (s * 0.084, -0.285, 0.035), 0.0205, 0.0195), k=0.024)
    d = join(d, ball(g, (s * 0.084, -0.268, 0.0225), (0.0255, 0.036, 0.0215)), k=0.014)
    for i in (-1.5, -0.5, 0.5, 1.5): d = join(d, ball(g, (s * 0.084 + i * 0.012, -0.24 - abs(i) * 0.005, 0.015), (0.0075, 0.0142, 0.013)), k=0.004)
    return d
def body(g):
    d = join(ball(g, (0, 0.1, 0.435), (0.122, 0.2, 0.142)), ball(g, (0, -0.09, 0.465), (0.1, 0.19, 0.105)), ball(g, (0, -0.24, 0.462), (0.1, 0.12, 0.112)), k=0.07)
    d = join(d, ball(g, (0, 0.225, 0.44), (0.085, 0.07, 0.105)), rod(g, (0, 0.2, 0.505), (0, 0.33, 0.632), 0.112, 0.08), k=0.06)
    # queue fournie, portée en arrière
    d = join(d, rod(g, (0, -0.33, 0.51), (0, -0.45, 0.515), 0.032, 0.045), rod(g, (0, -0.45, 0.515), (0, -0.57, 0.485), 0.046, 0.044), rod(g, (0, -0.57, 0.485), (0, -0.665, 0.445), 0.042, 0.016), k=0.03)
    for s in (-1, 1): d = join(d, fore(g, s), hind(g, s), k=0.035)
    d = join(d, skull(g), k=0.03); shag = np.sin(g.f * 95 + np.sin(g.x * 70) * 2) * np.sin(g.z * 70 + g.f * 40) * np.sin(g.x * 60 + g.z * 50)
    return d + 0.0035 * shag * ss(g.z, 0.2, 0.36) * ss(0.36 - g.f, 0, 0.06)

def coat(p, n):
    """Masque clair, dessus sombre, pattes et ventre blancs ; rend couleur et part de robe."""
    x, f, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; speck = noise(p, 0.014) * 0.6 + noise(p, 0.035, 3) * 0.4
    trunk = ss(z + 0.05 * n[:, 2] + 0.02 * speck, 0.4, 0.475) * ss(0.36 - f, 0, 0.05)
    thigh = ss(z + 0.03 * speck, 0.24, 0.36) * ss(-0.1 - f, 0, 0.05) * ss(x, 0.05, 0.09); shoulder = ss(z + 0.03 * speck, 0.3, 0.42) * ss(f, 0.04, 0.1) * ss(0.21 - f, 0, 0.04) * ss(x, 0.06, 0.1)
    tail = ss(-f, 0.34, 0.39) * ss(z + 0.09 * n[:, 2] - 0.02, 0.44, 0.5) + ss(-f, 0.61, 0.65)
    face = ss(f, 0.3, 0.36); crown = ss(z, 0.695, 0.712) + ss(z, 0.655, 0.675) * ss(0.395 - f, 0, 0.03); blaze = ss(0.013 - x + (z - 0.72) * -0.25, 0, 0.008)
    # taches claires au-dessus des yeux, et ligne sombre du chanfrein
    brow = 1 - ss(np.sqrt((x - 0.027) ** 2 + (f - 0.445) ** 2 + (z - 0.706) ** 2), 0.012, 0.019); mask = clamp(crown) * (1 - brow) * (1 - 0.85 * blaze * ss(z, 0.7, 0.72) * ss(f, 0.4, 0.43)); mask = np.maximum(mask, 0.75 * ss(0.012 - x, 0, 0.006) * ss(f, 0.45, 0.47) * ss(z, 0.67, 0.678))
    dark = clamp(np.maximum(np.maximum(trunk, np.maximum(thigh, shoulder)) * (1 - face), np.maximum(tail * (f < -0.3), mask * face))); inner = ss(z, 0.725, 0.735) * ss(n[:, 1], 0.4, 0.8) * ss(x, 0.028, 0.036)
    c = mix(np.tile(rgb('f0ede6'), (len(p), 1)), np.tile(rgb('d8cfc0'), (len(p), 1)), (0.5 * speck * (1 - dark))[:, None]); c = mix(c, rgb('b58f80'), (inner * 0.75)[:, None])
    ring = np.sqrt((f - EYE[1]) ** 2 + (z - EYE[2]) ** 2 + (x - EYE[0]) ** 2); c = mix(c, rgb('17120f'), (1 - ss(ring, 0.0115, 0.017))[:, None]); dark = dark * ss(ring, 0.012, 0.018) * (1 - inner)
    lip = ss(0.0075 - np.abs(z - 0.6315 - 0.1 * x), 0, 0.004) * ss(f, 0.44, 0.46); c = mix(c, rgb('1d1613'), (lip * 0.85)[:, None]); c = mix(c, rgb('8a8076'), (0.35 * ss(0.02 - z, 0, 0.012))[:, None])
    return np.clip(c * (0.9 + 0.18 * speck)[:, None], 0, 1), np.clip(dark * (0.86 + 0.2 * speck), 0, 1)

# ------------------------------------------------------------ squelette
BONES = {
    'racine': ((0, 0, 0), (0, 0.1, 0), None),
    'bassin': ((0, -0.29, 0.47), (0, -0.12, 0.485), 'racine'), 'dos': ((0, -0.12, 0.485), (0, 0.04, 0.485), 'bassin'), 'torse': ((0, 0.04, 0.485), (0, 0.2, 0.5), 'dos'),
    'cou': ((0, 0.2, 0.5), (0, 0.335, 0.64), 'torse'), 'tete': ((0, 0.335, 0.64), (0, 0.54, 0.65), 'cou'),
    'queue1': ((0, -0.33, 0.51), (0, -0.45, 0.515), 'bassin'), 'queue2': ((0, -0.45, 0.515), (0, -0.57, 0.485), 'queue1'), 'queue3': ((0, -0.57, 0.485), (0, -0.67, 0.44), 'queue2'),
}
for s, k in ((1, 'G'), (-1, 'D')):
    BONES |= {f'bras{k}': ((s * 0.085, 0.175, 0.43), (s * 0.09, 0.115, 0.315), 'torse'), f'avant{k}': ((s * 0.09, 0.115, 0.315), (s * 0.086, 0.15, 0.1), f'bras{k}'), f'main{k}': ((s * 0.086, 0.15, 0.1), (s * 0.086, 0.185, 0.02), f'avant{k}'),
              f'cuisse{k}': ((s * 0.078, -0.25, 0.43), (s * 0.09, -0.165, 0.29), 'bassin'), f'tibia{k}': ((s * 0.09, -0.165, 0.29), (s * 0.084, -0.315, 0.15), f'cuisse{k}'), f'pied{k}': ((s * 0.084, -0.315, 0.15), (s * 0.084, -0.265, 0.02), f'tibia{k}')}
rules = part('def flip(', '# ------------------------------------------------------------ petites')
for a, b in ((" WIDE = {'bassin': 0.085, 'dos': 0.09, 'torse': 0.075, 'cou': 0.05, 'tete': 0.045}", " WIDE = {'bassin': 0.12, 'dos': 0.12, 'torse': 0.12, 'cou': 0.095, 'tete': 0.08}"), ('0.02 if n[:5] != \'queue\' else 0.024', '0.028 if n[:5] != \'queue\' else 0.045'), ('r = 0.042', 'r = 0.062'), ('r = 0.028', 'r = 0.05'), ('0.012, 0.045)', '0.012, 0.06)'), ('ss(p[:, 1], 0.185, 0.225)', 'ss(p[:, 1] + 0.4 * (p[:, 2] - 0.64), 0.325, 0.365)')):
    assert rules.count(a) == 1, a; rules = rules.replace(a, b)
exec(rules); exec(part('def tube(', 'def details('))

def details(rig):
    for s, k in ((1, 'G'), (-1, 'D')):
        for name, c, r, x, f in (('Oeil', 'a8cbe6', 0.0108, 0, 0), ('Pupille', '0b0908', 0.0058, 0.0052, 0.0042)):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=r, location=(s * (EYE[0] + x), -EYE[1] - f, EYE[2])); e = bpy.context.object; bpy.ops.object.transform_apply(); e.name = name + k; e.data.materials.append(material(name, c, 0.08)); e.data.polygons.foreach_set('use_smooth', np.ones(len(e.data.polygons), bool)); rigid(e, 'tete', rig)
    def nose(g): return join(ball(g, (0, 0.552, 0.6585), (0.0155, 0.0115, 0.0115)), ball(g, (0, 0.555, 0.65), (0.009, 0.0075, 0.009)), k=0.006)
    o, k = surface(nose, (-0.022, 0.532, 0.635), (0.022, 0.572, 0.676), 0.0014, 500); decimate(o, k); finish(o, 'Truffe', material('Truffe', '141010', 0.3)); rigid(o, 'tete', rig)
    # langue, visible bouche ouverte par l'effort
    o = pieces('Langue', [tube([(0.004, 0.5, 0.628), (0.007, 0.535, 0.621), (0.011, 0.55, 0.6), (0.012, 0.549, 0.578)], [0.0075, 0.0105, 0.0105, 0.004], 8)], material('Langue', 'c9606a', 0.4)); rigid(o, 'tete', rig)
    # harnais : collier, plastron et sangles jusqu'au trait
    red = material('Harnais', 'c8201c', 0.75)
    def loop(c, r, pitch, w, n=26):
        a = np.linspace(0, 2 * math.pi, n); s, k = math.sin(pitch), math.cos(pitch); return tube([(r[0] * math.cos(t), c[0] - s * r[1] * math.sin(t), c[1] + k * r[1] * math.sin(t)) for t in a], [w] * n, 6)
    o = pieces('Collier', [loop((0.232, 0.507), (0.113, 0.121), 0.75, 0.011)], red); rigid(o, 'torse', rig)
    o = pieces('Sangles', [loop((0.055, 0.446), (0.126, 0.141), 0.08, 0.0095), *[tube([(s * 0.088, 0.17, 0.575), (s * 0.105, 0.05, 0.515), (s * 0.082, -0.08, 0.538)], [0.0085] * 3, 6) for s in (-1, 1)]], red); rigid(o, 'torse', rig)
    o = pieces('Trait', [*[tube([(s * 0.082, -0.08, 0.538), (s * 0.062, -0.2, 0.553), (0, -0.33, 0.56)], [0.0085, 0.008, 0.007], 6) for s in (-1, 1)]], red); rigid(o, 'bassin', rig)

# ------------------------------------------------------------ allures
exec(part('SPAN = {', 'def gallop('))
def legs(q, k, fore, hind):
    f, z, a = fore; q.leg(f'bras{k}', f'avant{k}', f'main{k}', (f, z), -1, a); f, z, a = hind; q.leg(f'cuisse{k}', f'tibia{k}', f'pied{k}', (f, z), 1, a)
def paw(p, start, hold, front, rear, high, ground, tuck):
    f, z, u = stride(p, start, hold, front, rear, high, ground); return f, z, -tuck * math.sin(math.pi * u) * (1 - 0.4 * u) if u else -22 * ss(((p - start) % 1) / hold, 0.55, 1)
def lope(p):
    q = Pose(); g = wave(p, 0.62); q.lift = 0.02 + 0.026 * wave(p, 0.9); q.set('bassin', 13 * g + 1); q.set('dos', 2 * g); q.set('torse', -11 * g); q.set('cou', -8 - 5 * g); q.set('tete', -6 - 3 * g)
    q.set('queue1', 8 * wave(p, 0.8) - 4); q.set('queue2', 12 * wave(p, 0.92) - 8); q.set('queue3', 14 * wave(p, 0.02) - 10)
    for k, lag in (('G', 0.0), ('D', 0.09)): legs(q, k, paw(p, 0.05 + lag, 0.3, 0.36, -0.06, 0.13, 0.1, 95), paw(p, 0.54 + lag * 0.7, 0.3, -0.06, -0.5, 0.11, 0.15, 60))
    return q
def trot(p):
    q = Pose(); q.lift = -0.006 + 0.011 * wave(p * 2, 0.1); q.set('bassin', 1.5 * wave(p * 2)); q.set('torse', -1.5 * wave(p * 2, 0.1)); q.set('cou', -7 + 2 * wave(p * 2, 0.2)); q.set('tete', -4 + 2 * wave(p * 2, 0.3)); q.yaw['bassin'] = 0.05 * wave(p); q.yaw['queue1'] = 0.16 * wave(p, 0.2); q.set('queue1', 6); q.set('queue2', 4 + 4 * wave(p * 2)); q.set('queue3', 2)
    for k, at in (('G', 0.0), ('D', 0.5)): legs(q, k, paw(p, at, 0.46, 0.29, 0.02, 0.085, 0.1, 80), paw(p, at + 0.5, 0.46, -0.2, -0.45, 0.075, 0.15, 48))
    return q
def rest(p):
    """À l'arrêt : halète, remue la queue, regarde autour."""
    q = Pose(); b = wave(p * 9); q.lift = 0.001 * b; look = math.sin(2 * math.pi * p); q.set('torse', 0.8 * b); q.set('cou', 3 + b); q.set('tete', 2 + 1.5 * b + 4 * wave(p * 2)); q.yaw['cou'] = 0.22 * look; q.yaw['tete'] = 0.35 * look; q.set('queue1', 38); q.set('queue2', 62); q.set('queue3', 95); q.yaw['queue1'] = 0.3 * math.sin(10 * math.pi * p)
    for k in 'GD': legs(q, k, (0.15, 0.1, 0), (-0.315, 0.15, 0))
    return q
def clips(rig):
    bpy.context.scene.render.fps = 60; rig.animation_data_create()
    for name, count, make, step in (('Galop', 24, lope, 1), ('Trot', 30, trot, 1), ('Arret', 240, rest, 6)):
        a = bpy.data.actions.new(name); rig.animation_data.action = a
        for f in range(0, count + 1, step): make(f / count).key(rig, f)
        rig.animation_data.action = None; t = rig.animation_data.nla_tracks.new(); t.name = name; t.strips.new(name, 0, a).name = name; t.mute = True

# ------------------------------------------------------------ assemblage
bpy.ops.wm.read_factory_settings(use_empty=True); rig = skeleton()
o, k = surface(body, (-0.165, -0.7, -0.008), (0.165, 0.6, 0.81), 0.0048, FACES); decimate(o, k, lambda p: np.maximum(ss(p[:, 1], 0.33, 0.42), 0.4 * ss(0.05 - p[:, 2], 0, 0.02)) * 0.9)
p, n = points(o), normals(o); c, dark = coat(p, n); paint(o, np.c_[c, dark]); finish(o, 'Corps', material('Pelage', None, 0.88)); skin(o, rig); details(rig); clips(rig)
for a in [m for m in bpy.data.objects if m.type == 'MESH']: print(a.name, len(a.data.polygons))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if args:
    s = bpy.context.scene; s.render.engine = 'BLENDER_EEVEE'; s.render.resolution_x, s.render.resolution_y = 620, 420; s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.68, 0.85, 1)
    # aperçu : la robe foncée est mélangée ici comme dans le jeu
    m = MATS['Pelage']; t = m.node_tree; v = [x for x in t.nodes if x.type == 'VERTEX_COLOR'][0]; mx = t.nodes.new('ShaderNodeMixRGB'); mx.inputs[2].default_value = (0.03, 0.03, 0.036, 1); t.links.new(v.outputs['Color'], mx.inputs[1]); t.links.new(v.outputs['Alpha'], mx.inputs[0]); t.links.new(mx.outputs[0], t.nodes['Principled BSDF'].inputs['Base Color'])
    l = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); l.data.energy = 3.5; l.rotation_euler = (0.7, 0.3, 0.6); s.collection.objects.link(l); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); s.camera = cam; cam.data.lens = 60
    for i, (clip, frame, eye) in enumerate((('Arret', 10, (1.5, -2.0, 0.9)), ('Galop', 2, (2.6, 0.1, 0.6)), ('Galop', 13, (2.6, 0.1, 0.6)), ('Trot', 8, (2.6, 0.1, 0.6)))):
        for t in rig.animation_data.nla_tracks: t.mute = t.name != clip
        s.frame_set(frame); cam.location = eye; d = Vector((0, 0.05, 0.42)) - Vector(eye); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = args[0].replace('.png', f'-{i}.png'); bpy.ops.render.render(write_still=True)
    t = m.node_tree; t.links.new(v.outputs['Color'], t.nodes['Principled BSDF'].inputs['Base Color'])
for t in rig.animation_data.nla_tracks: t.mute = False
bpy.ops.object.select_all(action='DESELECT')
for a in bpy.data.objects:
    if a.type in ('MESH', 'ARMATURE'): a.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_skins=True, export_def_bones=False, export_optimize_animation_size=True)
print('écrit', OUT.stat().st_size); bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'husky.blend'), compress=True)
