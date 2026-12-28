"""Extrait les deux corps réalistes du paquet « Human Base Meshes » de la Fondation Blender (CC0) pour tools/skier.py.

blender -b human_base_meshes_bundle.blend --python tools/corps.py -- tools/corps.npz
https://www.blender.org/download/demo-files/#assets
"""
import sys

import bpy
import numpy as np

data = {}
for key, name in (('homme', 'GEO-body_male_realistic'), ('femme', 'GEO-body_female_realistic')):
    obj = bpy.data.objects[name]
    count = len(obj.data.vertices)
    if obj.name not in bpy.context.scene.collection.all_objects: bpy.context.scene.collection.objects.link(obj)
    obj.hide_viewport = False; obj.hide_set(False)
    # points d'origine posés sur la surface sculptée
    for m in obj.modifiers:
        if m.type == 'MULTIRES': m.levels = 2; m.show_viewport = True
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    co = np.zeros(len(mesh.vertices) * 3); mesh.vertices.foreach_get('co', co)
    matrix = np.array(obj.matrix_world)
    points = co.reshape(-1, 3)[:count] @ matrix[:3, :3].T + matrix[:3, 3]
    eyes = []
    for side in 'LR':
        eye = bpy.data.objects[f'{name}.eye.{side}']
        w = np.array([eye.matrix_world @ p.co for p in eye.data.vertices])
        eyes.append((w.min(0) + w.max(0)) / 2)
    middle = (eyes[0][0] + eyes[1][0]) / 2
    # repère du jeu : x vers la gauche, y en haut, z devant
    data[key] = np.stack([points[:, 0] - middle, points[:, 2], -points[:, 1]], 1).astype(np.float32)
    data[key + '_oeil'] = np.array([eyes[0][0] - middle, eyes[0][2], -eyes[0][1]], np.float32)
    faces = [p.vertices for p in obj.data.polygons]
    data[key + '_t'] = np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)], np.uint16)
np.savez_compressed(sys.argv[-1], **data)
print({k: v.shape for k, v in data.items()})
