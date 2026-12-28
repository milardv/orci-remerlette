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
    waist = np.exp(-((y - 1.165) / .102)**2) * torso
    hips = np.exp(-((y - .965) / .119)**2) * torso
    x *= 1 + .095 * hips - .115 * waist
    z -= .025 * waist * ss(z, 0, .08)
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
    x += .026 * np.sign(x) * bust * ss(ax, .056, .135)
    y += (.021 * np.tanh((y - 1.33) / .043) - .014) * bust - .009 * seat
    ax = abs(x)
    r2 = ((ax - .092) / .096)**2 + ((y - 1.316) / .105)**2
    arc = .137 + .116 * np.sqrt(np.maximum(.001, 1 - r2))
    z += (arc - z) * .78 * ss(1 - r2, 0, .45) * ss(z, .106, .187) * torso
    # Maillot doublé, bord en relief. Le tissu et la peau partagent les mêmes
    # sommets pour rester solidaires jusque dans les flexions les plus fortes.
    front = ss(z, -.048, .052)
    rise = ss(ax, .01, .19)
    belt = 1.026 + .043 * rise - .018 * front + .018 * (1 - front)
    leg = .843 + .19 * rise - .024 * (1 - front) * np.sin(np.pi * rise)
    brief = np.minimum(belt - y, y - leg)
    band = .014 - abs(y - 1.242)
    rim = 1.358 + .031 * ss(ax, .078, .164) - 6.7 * (ax - .091)**2
    cup = np.minimum.reduce([y - 1.235, rim - y, z + .012])
    # Bretelles déportées, posées sur l'épaule, avec deux attaches devant.
    path = .145 - .039 * ss(y, 1.357, 1.505)
    strap = .009 - abs(ax - path)
    strap = np.minimum(strap, y - (1.24 + .111 * front))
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
    pink, skin = [.78, .008, .22, 1], [.76, .425, .26, 1]
    snow, dark = [.92, .96, 1, 1], [.024, .031, .05, 1]
    palette = {'Peau': skin, 'Cheveux': [.69, .42, .16, 1], 'Bonnet': pink, 'Gants': dark,
               'Ski': pink, 'Chaussure': snow, 'Chaussettes': snow, 'Boucles': pink,
               'Baton': [.28, .5, .61, 1], 'Verre': [.02, .38, .44, 1]}
    mat = mesh.materials[0]
    mat.diffuse_color = palette.get(material, dark)
    if material != 'Bikini':
        return
    paint = mesh.color_attributes.new(name='Tissu', type='FLOAT_COLOR', domain='POINT')
    colors = np.where(g['c'][:, 2:3] > .5, pink, skin)
    colors[abs(g['c'][:, 2] - .525) < .016] = snow
    paint.data.foreach_set('color', colors.astype(np.float32).ravel())
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name = paint.name
    mat.node_tree.links.new(node.outputs['Color'], mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
