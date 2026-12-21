import bpy
from math import sin, cos, pi
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
steel, zinc, dark, rubber = '85939e', 'bdc9d1', '263444', '151d28'
red, orange, blue, glass = 'ce3028', 'ff821a', '24619a', '214260'
snow, wood, pine = 'eff6ff', 'a66338', 'd29959'
verts, faces, colors = [], [], []
mat = bpy.data.materials.new('Alpine')
mat.use_nodes = True
nodes = mat.node_tree.nodes
shader = nodes.get('Principled BSDF')
shader.inputs['Metallic'].default_value = .22
shader.inputs['Roughness'].default_value = .43
color = nodes.new('ShaderNodeVertexColor')
color.layer_name = 'Paint'
mat.node_tree.links.new(color.outputs[0], shader.inputs['Base Color'])

def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for x,y,z in verts], [], faces)
    mesh.materials.append(mat)
    layer = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='POINT')
    for item,c in zip(layer.data,colors):
        item.color_srgb = [int(c[i:i+2],16)/255 for i in (0,2,4)] + [1]
    mesh.color_attributes.active_color = layer
    obj = bpy.data.objects.new(name,mesh)
    obj.location = (len(bpy.data.objects)%5*17,len(bpy.data.objects)//5*18,0)
    bpy.context.collection.objects.link(obj)
    verts.clear()
    faces.clear()
    colors.clear()

def loft(c,rings,closed=False):
    n = len(rings[0])
    start = len(verts)
    for ring in rings:
        verts.extend(ring)
        colors.extend([c]*n)
    if not closed:
        faces.append(tuple(reversed(range(start,start+n))))
        faces.append(tuple(range(len(verts)-n,len(verts))))
    for k in range(len(rings) if closed else len(rings)-1):
        a,b = start+k*n,start+((k+1)%len(rings))*n
        for i in range(n):
            j = (i+1)%n
            faces.append((a+i,a+j,b+j,b+i))

def box(c,x,y,z,w,h,d,r=0,bevel=0):
    def ring(dy,b):
        a,t = w/2-b,d/2-b
        path = [(-a,t),(a,t),(a,-t),(-a,-t)]
        if r:
            path = [(sx*(a-r+r*cos(i*pi/6)),sz*(t-r+r*sin(i*pi/6)))
                    for sx,sz in [(-1,1),(1,1),(1,-1),(-1,-1)]
                    for i in (range(4) if sx!=sz else reversed(range(4)))]
        return [(x+u,y+dy,z+v) for u,v in path]
    layers = [ring(-h/2,bevel),ring(h/2,bevel)]
    if bevel:
        layers[1:1] = [ring(-h/2+bevel,0),ring(h/2-bevel,0)]
    loft(c,layers)

def tube(c,a,b,r,n=8,end=None):
    axis = (Vector(b)-Vector(a)).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    loft(c,[[Vector(p)+radius*(u*cos(i*2*pi/n)+v*sin(i*2*pi/n)) for i in range(n)]
            for p,radius in [(a,r),(b,end or r)]])

def disc(c,x,y,z,r,h,n=16,end=None):
    tube(c,(x,y-h/2,z),(x,y+h/2,z),r,n,end)

def grip():
    box(dark,0,0,0,.24,.14,.46,.04,.025)
    tube(zinc,(0,0,-.34),(0,0,.34),.065)
    for z in (-.18,.18):
        box(steel,0,.04,z,.34,.16,.07)
    tube(steel,(0,0,-.22),(0,-.28,-.43),.069)
    tube(zinc,(0,-.28,-.43),(0,-.93,-.43),.058)

for count in (2,4,6):
    w = count*.55
    grip()
    tube(steel,(0,-.9,-.43),(0,-1.47,-.28),.058)
    tube(zinc,(-w/2,-1.5,-.28),(w/2,-1.5,-.28),.048)
    box(dark,0,-2.39,.035,w+.07,.08,.54,.04)
    for s in (-1,1):
        x = s*w/2
        tube(steel,(0,-1.08,-.38),(x,-1.5,-.28),.033)
        tube(zinc,(x,-1.5,-.28),(x,-2.39,-.25),.044)
        tube(steel,(x,-2.39,-.25),(x,-2.39,.3),.038)
        tube(dark,(x,-1.55,-.2),(x,-1.55,-.31),.09)
    for i in range(count):
        x = (i-(count-1)/2)*.55
        box(rubber,x,-2.32,.06,.536,.1,.54,.05,.021)
        box(dark,x,-1.94,-.21,.534,.67,.108,.028,.022)
        box(blue,x,-1.72,-.15,.48,.14,.024)
        box(red,x,-2.32,.329,.49,.038,.012)
    finish('Chair'+str(count))
    tube(dark,(-w/2,-.25,.67),(w/2,-.25,.67),.038)
    for s in (-1,1):
        x = s*w/2
        tube(zinc,(x,0,0),(x,-.25,.67),.028)
        tube(red,(x,0,0),(x,-.08,.22),.043)
    for i in range(count//2):
        x = (i-(count//2-1)/2)*1.1
        tube(zinc,(x,-.25,.67),(x,-1.26,.83),.022)
        box(dark,x,-1.26,.83,.94,.045,.18,.036)
        box(orange,x,-.25,.71,.13,.073,.02)
    finish('Bar'+str(count))

grip()
tube(zinc,(0,-.9,-.43),(0,-1.04,0),.065)
box(dark,0,-1.09,0,1.94,.18,1.81,.32,.045)
box(glass,0,-1.78,0,1.9,1.27,1.77,.31,.06)
box(steel,0,-2.59,0,1.91,.46,1.78,.31,.055)
box(rubber,0,-2.82,0,1.74,.07,1.6,.25)
box(red,0,-2.39,0,1.94,.088,1.8,.31)
for s in (-1,1):
    for t in (-1,1):
        box(dark,s*.89,-1.76,t*.79,.105,1.26,.105,.04)
    for z in (-.58,0,.58):
        box(rubber,s*.954,-1.96,z,.045,1.68,.042)
    box(zinc,0,-1.25,s*.889,1.34,.033,.02)
    box(dark,0,-2.58,s*.9,1.04,.11,.08)
    for i in range(6):
        box(steel,(i-2.5)*.165,-2.59,s*.96,.117,.24,.14,.025)
finish('Cabin')

box(steel,0,0,0,.18,.13,.33,.03)
tube(zinc,(0,0,0),(0,-.32,0),.04)
for x,c,r in [(0,dark,.172),(.065,red,.14),(-.065,red,.14)]:
    tube(c,(x-.03,-.33,0),(x+.03,-.33,0),r,16)
for a,b,r,c in [(-.42,-1.12,.012,rubber),(-1.12,-2.9,.027,zinc),(-2.9,-3.87,.024,red),(-1.12,-1.25,.041,dark),(-2.86,-3,.039,dark)]:
    disc(c,0,(a+b)/2,0,r,a-b,8)
disc(red,0,-3.9,0,.151,.064,20,.075)
disc(rubber,0,-3.935,0,.154,.019,20)
finish('Platter')

for drag in (False,True):
    tag = 'Tow' if drag else 'Lift'
    r = .19 if drag else .34
    h = 4.7 if drag else 8.5
    disc(steel,0,-h/2,0,r*1.25,h+1.6,12,r*.84)
    disc(zinc,0,-.55,0,r*1.14,.12)
    for x in (-.18,.18):
        tube(zinc,(x,-h,r*1.34),(x,.68,r*1.34),.023,6)
    for i in range(int(h/.32)+2):
        box(steel,0,.56-i*.32,r*1.34,.4,.026,.046)
    finish(tag+'Mast')
    span = .8 if drag else 3
    box(steel,0,.66,0,span*2+.44,.25,.35)
    for s in (-1,1):
        tube(zinc,(0,-.43,0),(s*span*.8,.56,0),.067)
    if not drag:
        for z in (-.44,.44):
            box(dark,0,.49,z,6.6,.062,.5)
            for x in range(-3,4):
                box(steel,x,1,z*1.47,.038,1,.038)
            box(zinc,0,1.5,z*1.47,6.6,.04,.04)
            box(steel,0,1,z*1.47,6.6,.028,.028)
    finish(tag+'Beam')
    rr = .142 if drag else .224
    for s in (-1,1):
        box(steel,s*.12,.3,0,.052,.11,rr*7.7)
        tube(zinc,(s*.12,.3,0),(s*.12,.68,0),.047)
    for i in (-3,-1,1,3):
        z = rr*1.14*i
        tube(rubber,(-.087,rr,z),(.087,rr,z),rr,12)
        tube(steel,(-.151,rr,z),(.151,rr,z),rr*.57,10)
        tube(dark,(-.17,rr,z),(.17,rr,z),.044)
    finish(tag+'Rollers')
    for radius,c in [(1,dark),(.948,red)]:
        loft(c,[[(a*cos(i*pi/24),y,a*sin(i*pi/24)) for a,y in
                 [(radius,-.085),(radius,.085),(radius-.055,.085),(radius-.055,-.085)]]
                for i in range(48)],True)
    for i in range(8):
        a = i*pi/4
        tube(red,(0,0,0),(.93*cos(a),0,.93*sin(a)),.044)
    disc(steel,0,0,0,.16,.36)
    finish(tag+'Wheel')
    disc(steel,0,-3.6,0,r*1.65,7,16)
    disc(orange,0,-3.55 if drag else -2.46,0,r*1.93,2.1,16)
    disc(dark,0,.31,0,r*1.42,.55)
    if drag:
        box(red,0,.64,0,1.2,.46,1.62,.16,.045)
        box(snow,0,.91,0,1.25,.12,1.7,.17,.04)
        for i in range(7):
            box(dark,0,.5+i*.043,.815,.8,.019,.02)
    else:
        box(dark,0,.48,0,10.3,.36,11.5,2,.07)
        box(glass,0,1.28,0,10.2,1.38,11.4,2,.08)
        box(red,0,.72,0,10.38,.22,11.58,2)
        box(zinc,0,1.96,0,10.44,.21,11.64,2,.042)
        box(snow,0,2.12,0,10.47,.19,11.69,2,.065)
        for s in (-1,1):
            box(steel,0,1.84,s*5.72,6.25,.06,.044)
            for i in range(-4,5):
                box(dark,s*5.11,1.36,i*.92,.082,1.08,.055)
            for i in range(-3,4):
                box(dark,i,1.36,s*5.71,.054,1.08,.086)
            for i in range(-4,5):
                x = s*3
                box(steel,x,.22,i*.91,1.18,.21,.115)
                for side in (-1,1):
                    disc(rubber,x+side*.4,.089,i*.91,.18,.19,10)
                    disc(zinc,x+side*.4,-.01,i*.91,.096,.035,8)
    finish(tag+'Station')

box(steel,0,-.64,0,3.54,1.95,3.22,.04)
box(wood,0,1.44,0,3.5,2.28,3.2)
for i in range(14):
    y = .4+i*.16
    for s in (-1,1):
        box(pine if i%4 else wood,0,y,s*1.61,3.54,.145,.05)
        box(pine if i%4 else wood,s*1.76,y,0,.05,.145,3.22)
for s in (-1,1):
    box(dark,s*1.8,1.68,0,.07,1.32,2.98)
    box(dark,0,1.68,s*1.65,3.23,1.32,.08)
    for i in (-1,0,1):
        box(glass,s*1.84,1.68,i*.96,.04,1.17,.9)
        box(glass,i*1.04,1.68,s*1.7,.98,1.17,.04)
    box(wood,s*1.83,.99,0,.2,.08,3.25)
    box(wood,0,.99,s*1.68,3.6,.08,.2)
    for t in (-1,1):
        box(wood,s*1.72,1.52,t*1.57,.18,2.41,.2)
box(dark,0,1.32,-1.73,1.08,2.22,.09)
box(wood,0,1.31,-1.8,.96,2.11,.07)
box(glass,0,1.72,-1.85,.78,.97,.05)
box(zinc,.35,1.11,-1.87,.14,.05,.07)
for c,h,d,w in [(wood,2.56,.21,4.2),(snow,2.78,.24,4.25)]:
    for s in (-1,1):
        start = len(verts)
        box(c,s*w/4,h,0,w/2+.01,d,3.94)
        for j in range(start,len(verts)):
            x,y,z = verts[j]
            verts[j] = (x,y+.56-abs(x)*.27,z)
loft(wood,[[(-1.75,2.49,z),(1.75,2.49,z),(0,3.01,z)] for z in (-1.6,1.6)])
finish('Office')
bpy.ops.wm.save_as_mainfile(filepath=str(root/'tools/lifts.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(root/'public/data/lifts.glb'), export_format='GLB',export_animations=False,export_yup=True,export_vertex_color='ACTIVE')
