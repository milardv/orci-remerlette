"""Corps adulte et maillot de Titine, dérivés du maillage CC0 Human Base Meshes.
Génération depuis skier.py --titine. Les distances aux coutures sont en mètres.
"""
import bpy
import bmesh
import numpy as np


def make(base, triangles, bones, index, fold, weights, part, ss, normals):
    # Écarter les mains et les pieds remplacés par les gants et les chaussures.
    x, y, z = base.T
    reach = (abs(x) - .19) * np.sin(np.pi / 5) - (y - 1.47) * np.cos(np.pi / 5)
    keep = (y > .21) & (y < 1.567) & ((abs(x) < .27) | (reach < .52))
    faces = triangles[keep[triangles].any(1)]
    used, remap = np.unique(faces, return_inverse=True)
    mesh = bpy.data.meshes.new('Patron')
    mesh.from_pydata(base[used].tolist(), [], remap.reshape(faces.shape).tolist())
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=3, use_grid_fill=True)
    for _ in range(5):
        bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=.57, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(mesh)
    bm.free()
    mesh.calc_loop_triangles()
    v = np.array([p.co[:] for p in mesh.vertices])
    t = np.array([p.vertices[:] for p in mesh.loop_triangles])
    bpy.data.meshes.remove(mesh)
    x, y, z = v.T
    ax = abs(x)
    arm = ss(ax - .177 + .18 * (y - 1.43), -.043, .045) * ss(y, .85, 1.06)
    arm = np.maximum(arm, ss(ax, .235, .29))
    # Ne pas entraîner le bassin avec le poignet.
    arm *= ss(ax - np.interp(y, [.92, 1.18, 1.35, 1.45], [.27, .216, .168, .12]), -.018, .013)
    torso = 1 - arm
    # Largeurs de face (taille, bassin, cuisses) et épaisseur abdominale.
    waist = np.exp(-((y - 1.165) / .117)**2) * torso
    hips = np.exp(-((y - .965) / .119)**2) * torso
    thigh = ss(y, .47, .78) * (1 - ss(y, .8, .97)) * torso
    x += .25 * thigh * (x - np.sign(x) * .104)
    x *= 1 + .145 * hips + .235 * waist
    z *= 1 + .24 * thigh + .17 * waist + .105 * hips
    z += .014 * np.exp(-((y - 1.066) / .079)**2) * torso * ss(z, .02, .10)
    z -= .006 * np.exp(-(x / .009)**2 - ((y - 1.102) / .014)**2) * ss(z, .04, .1)
    # L'épaisseur du bras se répartit autour de son axe, avant rabattement.
    spread = .16 * arm * ss(y, .985, 1.32)
    across = (abs(x) - .19) * .809 + (y - 1.47) * .588
    x += spread * np.sign(x) * across * .809
    y += spread * across * .588
    z *= 1 + spread
    ax = abs(x)
    # Le volume repose plus bas que son ancrage au thorax. Le pôle avant
    # s'arrondit, la courbe se raccorde progressivement à la clavicule.
    radial = ((ax - .086) / .084)**2 + ((y - 1.33) / .084)**2
    bust = np.exp(-radial**1.54) * ss(z, .018, .095) * torso
    seat = np.exp(-(((ax - .095) / .098)**2 + ((y - .952) / .104)**2)**1.3) * ss(-z, .026, .112)
    # Creux du sternum et galbe des bonnets. Ramener les côtés vers une
    # calotte évite un plateau au point le plus saillant du maillage initial.
    z += .105 * bust - .049 * seat
    z -= .029 * np.exp(-(ax / .026)**2) * bust
    x += .036 * np.sign(x) * bust * ss(ax, .056, .135)
    y += (.024 * np.tanh((y - 1.33) / .043) - .021) * bust - .009 * seat
    ax = abs(x)
    r2 = ((ax - .097) / .104)**2 + ((y - 1.307) / .110)**2
    arc = .137 + .116 * np.sqrt(np.maximum(.001, 1 - r2))
    z += (arc - z) * .78 * ss(1 - r2, 0, .45) * ss(z, .106, .187) * torso
    # Maillot doublé, bord en relief. Le tissu et la peau partagent les mêmes
    # sommets pour rester solidaires jusque dans les flexions les plus fortes.
    front = ss(z, -.048, .052)
    rise = ss(ax, .006, .218)
    belt = 1.004 + .087 * rise + .038 * (1 - front) * (1 - rise)
    leg = .849 + .127 * rise - .021 * (1 - front) * np.sin(np.pi * rise)
    brief = np.minimum(belt - y, y - leg)
    band = .023 - abs(y - 1.239)
    rim = 1.337 + .070 * (ax / .15)**1.55
    # Décolleté arrondi, armature et bande dans le dos.
    rim -= .096 * ss(ax, .146, .204)
    cup = np.minimum.reduce([y - 1.218 - .011 * np.cos(ax * 31), rim - y, z + .018])
    path = .149 - .033 * ss(y, 1.375, 1.513)
    strap = .009 - abs(ax - path)
    strap = np.minimum(strap, y - (1.24 + .128 * front))
    top = np.maximum.reduce([band, cup, strap])
    edge = np.minimum(np.maximum(brief, top), .035 - arm)
    n = normals(v, t)
    pressure = .0045 * np.exp(-((y - rim) / .011)**2) * bust * ss(ax, .01, .04)
    trim = .0018 * np.exp(-((edge - .003) / .004)**2)
    v += n * (.0025 * ss(edge, -.005, .005) + trim - pressure)[:, None]
    ao = np.clip(.99 - .15 * np.exp(-(edge / .006)**2) - .22 * ss(-n[:, 1], .45, .99), .55, 1)

    def bind(points):
        low = ss(1.225 - y, 0, .105)
        neck = ss(y, 1.52, 1.64)
        spine = ss(y, .97, 1.11)
        pelvis = ss(y, .856, 1.013)
        knee = ss(.59 - y, 0, .14)
        side = ss(x, -.035, .035)
        w = {'Spine': torso * spine * (1 - neck), 'Helmet': neck * torso,
             'Pelvis': torso * (1 - spine) * pelvis}
        for s, suffix in [(-1, 'Right'), (1, 'Left')]:
            share = side if s > 0 else 1 - side
            upper = arm * share
            w['Shoulder' + suffix] = upper * (1 - low)
            w['Elbow' + suffix] = upper * low
            thigh = torso * (1 - pelvis) * share
            w['Hip' + suffix] = thigh * (1 - knee)
            w['Knee' + suffix] = thigh * knee
            # Deux points par côté. Le pli sous-fessier suit aussi la cuisse.
            for prefix, parent, influence, mid, depth in [('Bust', 'Spine', bust, 1.32, .165),
                                                          ('Seat', 'Pelvis', seat, .947, -.122)]:
                high = ss(y, mid - .048, mid + .048)
                total = w[parent] * influence * share
                w[parent] -= total
                for zone, k, offset in [('High', high, .039), ('Low', 1 - high, -.039)]:
                    name = prefix + zone + suffix
                    index[name] = len(bones)
                    bones.append((name, parent, (s * .093, mid + offset, depth)))
                    w[name] = total * k
        return fold(points, arm), weights(len(v), w), arm

    part('Titine', 'Bikini', (v, t, ao), bind, lambda _: (.5 + edge * 5, front))


def preview(mesh, material, g):
    """Couleurs d'atelier, les détails du tissu sont dessinés par le shader du jeu."""
    pink, skin = [.80, .325, .425, 1], [.57, .245, .115, 1]
    snow, dark = [.92, .96, 1, 1], [.024, .031, .05, 1]
    palette = {'Peau': skin, 'Cheveux': [.035, .012, .008, 1], 'Bonnet': pink, 'Gants': dark,
               'Ski': pink, 'Chaussure': snow, 'Chaussettes': snow, 'Boucles': pink,
               'Baton': [.28, .5, .61, 1], 'Verre': [.02, .38, .44, 1]}
    mat = mesh.materials[0]
    mat.diffuse_color = palette.get(material, dark)
    paint = mesh.color_attributes.new(name='Couleurs', type='FLOAT_COLOR', domain='POINT')
    colors = np.tile(mat.diffuse_color[:], (len(g['v']), 1))
    if material == 'Bikini':
        colors = np.where(g['c'][:, 2:3] > .5, pink, skin)
        x, y, z = g['v'].T
        ax = abs(x)
        cup = (y > 1.20) & (z > .085)
        u = np.where(cup, .102*np.arctan2(ax-.097, z-.137), .17*np.arctan2(ax, z+.025))
        v = np.where(cup, .116*np.arctan2(y-1.307, np.hypot(ax-.097, z-.137)), y)
        a = (u/.038 + .5*(np.floor(v/.038) % 2)) % 1 - .5
        b = (v/.038) % 1 - .5
        flower = np.hypot(a, b) - .26 - .116*np.cos(5*np.arctan2(b, a))
        panel = g['c'][:, 2] > np.where(y < 1.15, .54, .645)
        colors[:, :3] += (panel * np.exp(-(flower/.075)**2))[:, None] * [.13, .11, .10]
        colors[abs(g['c'][:, 2] - .525) < .016] = [.98, .52, .61, 1]
        colors[:, :3] *= g['c'][:, :1]
    elif material == 'Visage':
        colors[:, :3] = np.array(skin[:3]) * 2 * g['c'][:, 1:]
    elif material == 'Ondulations':
        colors[:, :3] = np.array([.044, .017, .011]) * (g['c'][:, 2:3] * 1.6 + .25)
    elif material == 'Oeil':
        colors[g['c'][:, 2] > .52] = [.76, .68, .59, 1]
    paint.data.foreach_set('color', colors.astype(np.float32).ravel())
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name = paint.name
    mat.node_tree.links.new(node.outputs['Color'], mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])


def portrait(path, head, eyes, parts, bind_head, part, ss):
    """Projection des détails de la photo sur le relief du visage, en couleurs de sommets."""
    ref = bpy.data.images.load(str(path))
    ref.colorspace_settings.name = 'Non-Color'
    assert tuple(ref.size) == (387, 516)
    px = np.empty(516 * 387 * 4, np.float32)
    ref.pixels.foreach_get(px)
    px = px.reshape(516, 387, 4)[::-1, :, :3]
    bpy.data.images.remove(ref)
    mesh = bpy.data.meshes.new('Visage')
    mesh.from_pydata(head['v'].tolist(), [], head['t'].tolist())
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True)
    bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=.42, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(mesh)
    bm.free()
    mesh.calc_loop_triangles()
    v = np.array([p.co[:] for p in mesh.vertices])
    t = np.array([p.vertices[:] for p in mesh.loop_triangles])
    bpy.data.meshes.remove(mesh)
    x, y, z = v.T
    x *= 1 + .054 * np.exp(-((y - 1.658) / .046)**2)
    # Repères de la photo, en pixels, selon les yeux, le nez et la commissure des lèvres.
    u = 208.5 + 456 * x - 2.8 * np.exp(-((y - 1.674) / .031)**2)
    r = np.interp(y, [1.50, 1.597, 1.648, 1.682, 1.7205, 1.8, 1.87], [157, 128, 108, 94, 74.5, 37, 8]) - 23 * x
    i, j = u.astype(int), r.astype(int)
    a, b = (u - i)[:, None], (r - j)[:, None]
    rgb = (1-b) * ((1-a)*px[j,i] + a*px[j,i+1]) + b*((1-a)*px[j+1,i] + a*px[j+1,i+1])
    # Compenser l'éclairage latéral de la pièce pour pouvoir éclairer le visage sur la neige.
    base = np.array([.61, .361, .259]) - np.tanh(x[:, None] * 43) * [.105, .092, .074]
    features = np.clip((rgb / base)**1.42, .035, 1.98)
    region = ss(z, .024, .061) * ss(y, 1.592, 1.622) * (1 - ss(y, 1.777, 1.815))
    region *= 1 - ss(abs(x), .051, .073)
    pigment = 1 + (features - 1) * region[:, None] * .92
    # Paupières moins ouvertes, lèvres ourlées et léger sourire de la référence.
    ax = abs(x)
    front = ss(z, .045, .066)
    lips = np.exp(-((y - 1.648) / .019)**2 - (ax / .037)**4) * front
    y += .0055 * ss(ax, .006, .032) * lips
    z += .0025 * lips
    eye = np.exp(-((ax - .0349) / .021)**4 - ((y - 1.7205) / .014)**2) * front
    y -= .0023 * eye * ss(y, 1.717, 1.724)
    z += .0010 * eye
    liner = np.exp(-((ax - .035) / .016)**4 - ((y - 1.724 + 9 * (ax - .035)**2) / .0023)**2) * front
    arch = 1.737 + .006 * np.exp(-((ax - .043) / .017)**2) - .36 * np.maximum(0, ax - .045)
    brow = np.exp(-((y - arch) / .0037)**2) * ss(ax, .009, .018) * (1-ss(ax, .049, .064)) * front
    pigment *= (1 - .84 * brow[:, None]) * (1 - .72 * liner[:, None])
    pigment *= 1 - (.62 * lips * np.exp(-((y - 1.649) / .009)**2))[:, None] * [.04, .69, .54]
    # La découpe du cou épouse le même maillage que les épaules.
    part('HeadTitine', 'Visage', (v, t, np.ones(len(v))), bind_head)
    parts[-1]['c'][:, 1:] = pigment * .5
    parts.append(dict(eyes, name='HeadTitine'))


def waves(cap, bones, index, weights, part, ss):
    """Mèches à section ovale autour de la raie et sur une épaule."""
    rng = np.random.default_rng(311)
    for name, pos in [('LocksFront', (-.12, 1.51, .115)), ('LocksBack', (0, 1.49, -.127))]:
        index[name] = len(bones)
        bones.append((name, 'Spine', pos))
    def bind(v):
        head = ss(v[:, 1], 1.48, 1.68)
        tip = 1 - ss(v[:, 1], 1.33, 1.56)
        fore = ss(v[:, 2], -.045, .066)
        return v, weights(len(v), {'Helmet': head, 'Spine': 1 - head - tip, 'LocksFront': tip * fore,
                                   'LocksBack': tip * (1 - fore)}), np.zeros(len(v))

    # Un fond continu ferme les séparations entre les mèches.
    v = cap['v'].copy()
    v[:, 0] *= 1.045
    v[:, 2] += .027 * (1 - ss(v[:, 1], 1.34, 1.52))
    v[:, 0] *= .68 + .32 * ss(v[:, 1], 1.31, 1.52)
    part('HairWaves', 'Ondulations', (v, cap['t'], cap['c'][:, 0]), bind, lambda f: (.32, 0))
    verts, triangles, pigment = [], [], []
    def lock(keys, radius, phase, waves, width, tint):
        n = 39
        k = 8
        knots = np.array(keys)
        u = np.linspace(0, 1, n)
        q = u * (len(keys) - 1)
        j = np.minimum(q.astype(int), len(keys) - 2)
        h = (q - j)[:, None]
        m = np.gradient(knots, axis=0)
        axis = knots[j] + h*h*(3-2*h)*(knots[j+1]-knots[j]) + h*(1-h)*((1-h)*m[j]-h*m[j+1])
        bend = width * ss(u, .06, .48)
        axis[:, 0] += bend * np.sin(u * waves + phase)
        axis[:, 2] += bend * .78 * np.cos(u * waves + phase)
        tangent = np.gradient(axis, axis=0)
        tangent /= np.linalg.norm(tangent, axis=1)[:, None]
        side = np.cross(tangent, [0, 0, 1])
        side /= np.maximum(.001, np.linalg.norm(side, axis=1))[:, None]
        normal = np.cross(tangent, side)
        start = len(verts)
        for i in range(n):
            angle = np.arange(k) * 2*np.pi/k + .48 * np.sin(u[i]*8 + phase)
            size = radius * (.26+.74*ss(u[i], 0, .17)) * (1-.985*ss(u[i], .67, 1))
            ring = axis[i] + size * (np.cos(angle)[:, None] * side[i] + .74*np.sin(angle)[:, None]*normal[i])
            verts.extend(ring)
            pigment.extend([tint] * k)
            if i:
                for l in range(k):
                    a = start + (i-1)*k + l
                    b = start + (i-1)*k + (l+1)%k
                    triangles.extend([(a,b,b+k),(a,b+k,a+k)])
    for s in (-1, 1):
        for i in range(25):
            u = i/24
            rear = .168*u
            # Raie décalée, racines en éventail et longueurs ondulées.
            keys = [(.017,1.846,.025-rear*.56),(s*.047,1.836-.033*u,.066-rear),
                    (s*.079,1.784,.076-rear),(s*.084,1.702,.057-rear),
                    (s*.097,1.617,.051-rear)]
            if s < 0 and i < 13:
                keys += [(-.112-u*.086,1.55,.092-u*.06),(-.116-u*.09,1.47,.138-u*.043),
                         (-.151-u*.091,1.39,.175-u*.035),(-.158-u*.095,1.292+rng.uniform(-.041,.051),.213-u*.049)]
            else:
                keys += [(s*(.113-.044*u),1.553,-.058-rear*.6),
                         (s*(.126-.074*u),1.454,-.125-rear*.31),
                         (s*(.12-.091*u),1.347,-.154), (s*(.094-.085*u),1.25+rng.uniform(-.067,.06),-.17)]
            phase = .22*i + s + rng.uniform(-.35,.35)
            lock(keys, rng.uniform(.009,.016), phase, rng.uniform(19,25), .016, rng.uniform(.16,.66))
            if i%2 == 0:
                lock(keys, .004, phase+.7, 27, .022, .74)
    for i, a in enumerate(np.linspace(-1, 1, 15)):
        keys = [(.015,1.844,-.025),(.06*a,1.801,-.097+.024*a*a),
                (.085*a,1.692,-.136+.035*a*a),(.104*a,1.575,-.158+.032*a*a),
                (.103*a,1.456,-.185+.02*a*a),(.085*a,1.32,-.193),(.073*a,1.24+.055*a*a,-.179)]
        lock(keys, .017, i*.35, 18 + rng.uniform(-2,2), .016, rng.uniform(.21,.57))
    part('HairWaves', 'Ondulations', (np.array(verts), np.array(triangles), np.ones(len(verts))), bind,
         lambda f: (np.array(pigment), 1))


def animate(rig, path):
    """Rejoue en boucle un cycle de deux virages capturé sur Avatar.pose à 24 Hz."""
    from mathutils import Matrix, Vector, Quaternion
    action = np.load(path)
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.frame_start = 1
    scene.frame_end = len(action['Bank'])
    # Chaque os de repos de skier.py est vertical. Convertir du repère Y-haut
    # de Three.js vers la base locale de chaque os Blender, y compris les pieds.
    conversion = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    for bone in rig.pose.bones:
        bone.rotation_mode = 'QUATERNION'
        rest = bone.bone.matrix_local
        basis = rest.to_3x3().inverted() @ conversion
        parent = bone.parent.bone.head_local if bone.parent else Vector()
        displacement = conversion.inverted() @ (bone.bone.head_local - parent)
        keys = action[bone.name]
        old = None
        for frame, values in enumerate(np.vstack([keys, keys[:1]]), 1):
            x, y, z, w = values[3:7]
            q = (basis @ Quaternion((w, x, y, z)).to_matrix() @ basis.inverted()).to_quaternion()
            if old and q.dot(old) < 0:
                q.negate()
            old = q
            bone.rotation_quaternion = q
            bone.location = basis @ (Vector(values[:3]) - displacement)
            bone.scale = values[7:10]
            for key in ('location', 'rotation_quaternion', 'scale'):
                bone.keyframe_insert(data_path=key, frame=frame, group=bone.name)
    rig.animation_data.action.name = 'Titine • Virages enchaînés'
    scene.frame_set(1)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.region_3d.view_rotation = Quaternion((1, 0, 0), np.pi/2)
            view.region_3d.view_perspective = 'ORTHO'
            view.region_3d.view_location = (0, 0, .9)
            view.region_3d.view_distance = 2.85
            view.shading.light = 'STUDIO'
            view.shading.show_cavity = True
