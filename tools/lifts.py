import bpy
import bmesh
from math import sin, cos, pi
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
steel, zinc, dark, rubber = '85939e', 'bdc9d1', '263444', '151d28'
red, orange, blue, glass = 'ce3028', 'ff821a', '24619a', '214260'
snow, wood, pine = 'eff6ff', 'a66338', 'd29959'
slate, slate2, concrete, straw = '2c3036', '3a3f46', 'a3a5a2', 'c3bd84'
larch = ('a98055', '9c744b', 'b08a60', '936b44')
barn = ('6f4c30', '7a5638', '654429', '805c3d')
stones = ('6d675d', '827a6c', '5b574f', '948a78', '756b5c')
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

def finish(name, orient=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for x,y,z in verts], [], faces)
    if orient:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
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
    if not drag:
        for y in (-2.1,-4.6,-7.1):
            disc(dark,0,y,0,r*(1.02+.04*abs(y)),.42,12)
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
        for s in (-1,1):
            tube(steel,(s*2.1,.7,0),(s*2.75,2.35,0),.075,6)
            tube(zinc,(s*2.75,2.35,0),(s*.5,.8,0),.045,6)
        box(steel,0,2.4,0,6.1,.16,.2)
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
    if drag:
        for radius,c in [(1,dark),(.948,red)]:
            loft(c,[[(a*cos(i*pi/24),y,a*sin(i*pi/24)) for a,y in
                     [(radius,-.085),(radius,.085),(radius-.055,.085),(radius-.055,-.085)]]
                    for i in range(48)],True)
        for i in range(8):
            a = i*pi/4
            tube(red,(0,0,0),(.93*cos(a),0,.93*sin(a)),.044)
        disc(steel,0,0,0,.16,.36)
    else:
        # grande poulie : jante, douze bras plats et moyeu
        for c,y,t in [(dark,-.02,.2),(zinc,.1,.05)]:
            loft(c,[[(a*cos(i*pi/24),v,a*sin(i*pi/24)) for a,v in
                     [(1,y-t/2),(1,y+t/2),(.83,y+t/2),(.83,y-t/2)]] for i in range(48)],True)
            disc(c,0,y,0,.3,t,24)
            for i in range(12):
                a, u, v = i*pi/6, .045, .085
                loft(c,[[(q*cos(a)-w*sin(a),h,q*sin(a)+w*cos(a)) for q,w in [(.27,-u),(.85,-v),(.85,v),(.27,u)]] for h in (y-t/2,y+t/2)])
        disc(steel,0,.15,0,.16,.3)
    finish(tag+'Wheel')
    if drag:
        disc(steel,0,-3.6,0,r*1.65,7,16)
        disc(orange,0,-3.55,0,r*1.93,2.1,16)
        disc(dark,0,.31,0,r*1.42,.55)
        box(red,0,.64,0,1.2,.46,1.62,.16,.045)
        box(snow,0,.91,0,1.25,.12,1.7,.17,.04)
        for i in range(7):
            box(dark,0,.5+i*.043,.815,.8,.019,.02)
        finish('TowStation')

# ---- gares : la ligne arrive du côté -z, le câble est en y = 0, la poulie en z = 0
def prism(c,outline,z0,z1,lean=0):
    loft(c,[[(x,y,z+lean*y) for x,y in outline] for z in (z0,z1)])

def deck(z0,z1,rope=3.1):
    # trains de pneus au-dessus du câble, caisson central et passerelle de service
    for s in (-1,1):
        box(steel,s*rope,.62,(z0+z1)/2,.5,.14,z1-z0)
        for i in range(int((z1-z0)/.62)):
            z = z0+.35+i*.62
            tube(rubber,(s*rope-.12,.32,z),(s*rope+.12,.32,z),.22,10)
            tube(zinc,(s*rope-.14,.32,z),(s*rope+.14,.32,z),.09,6)
    loft(slate2,[[(x*k,y,z) for x,z in [(-1.5,z0+3),(1.5,z0+3),(1.5,z1-2),(-1.5,z1-2)]] for y,k in [(-.55,.6),(.15,1),(.75,1)]])

def pier(z,w=1.5,d=1.1):
    loft(concrete,[[(x*k,y,z+v*k) for x,v in [(-w/2,d/2),(w/2,d/2),(w/2,-d/2),(-w/2,-d/2)]] for y,k in [(-7,1.25),(-.4,1)]])

def lattice(x,z,lean):
    for s in (-.28,.28):
        tube(zinc,(x+s,.3,z),(x+s,-6,z+lean),.06,6)
    for i in range(14):
        t, u = i/14, (i+1)/14
        tube(zinc,(x-.28,.3-6.3*t,z+lean*t),(x+.28,.3-6.3*u,z+lean*u),.03,5)

# Drouvet : longue toiture anthracite à nervures, bandeau de mélèze
Z0, Z1 = -13, 6.4
prism(slate,[(-5.25,1.45),(-5.05,2.25),(-4.35,2.95),(4.35,2.95),(5.05,2.25),(5.25,1.45)],Z0,Z1,.12)
prism(slate2,[(-5,.95),(-5,1.5),(5,1.5),(5,.95)],Z0+.15,Z1-.1)
for s in (-1,1):
    for i in range(9):
        t = i/8
        x, y = (5.27-.2*t/.55,1.5+.78*t/.55) if t<.55 else (5.07-.7*(t-.55)/.45,2.28+.67*(t-.55)/.45)
        box(slate2,s*x,y,(Z0+Z1)/2+.12*y,.05,.045,Z1-Z0+.04)
    for i in range(12):
        z, d = Z0+(i+.5)*(Z1-Z0)/12, (Z1-Z0)/12
        for k in range(5):
            box(larch[(i*5+k*3+(i*k)%3+(s>0))%4],s*(5.12+.02*k),.42+.215*k,z+.06,.07,.2,d-.03)
for z in (Z0+.05,Z1+.02):
    for k in range(5):
        box(larch[k%4],0,.42+.215*k,z+.05*k*.2,10.2,.2,.07)
box(snow,0,3.02,(Z0+Z1)/2+.36,8.7,.16,Z1-Z0-.1,.3,.06)
deck(-12,5)
pier(.1)
pier(-9.8,1.1,1)
lattice(0,-8.6,3.2)
finish('StationDrouvet',True)

# Estaris : coque arrondie translucide sur ceinture claire
def ring(w,d,r,y,z):
    return [(sx*(w/2-r)+r*cos(a),y,z+sz*(d/2-r)+r*sin(a)) for q,(sx,sz) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
            for a in [(q+i/6)*pi/2 for i in range(7)]]
zc, L = -3.3, 19.6
loft(straw,[ring(9.7,L-1.4,2.2,.3,zc),ring(10.6,L-.3,2.5,1.15,zc)])
for y,w in [(.52,9.99),(.75,10.24),(.98,10.48)]:
    loft('a39c66',[ring(w,L-1.2+(w-9.7)*1.2,2.3,y,zc),ring(w+.03,L-1.17+(w-9.7)*1.2,2.3,y+.035,zc)])
loft(slate,[ring(10.7,L-.2,2.5,1.15,zc),ring(10.7,L-.2,2.5,1.3,zc)])
dome = [(10.5,L-.4,2.5,1.3),(10.3,L-.8,2.5,1.9),(9.5,L-2,2.6,2.5),(8,L-4,2.7,2.95),(5.6,L-6.6,2.4,3.2)]
loft('aab5bd',[ring(w,d,r,y,zc) for w,d,r,y in dome])
for s in (-1,1):
    for i in range(9):
        z = zc+(i-4)*1.6
        for (w,_,_,y),(v,_,_,u) in zip(dome,dome[1:]):
            tube(slate2 if i%4 else dark,(s*w/2,y,z),(s*v/2,u,z),.055 if i%4 else .09,5)
loft(snow,[ring(6.6,L-5.6,2.4,3.12,zc),ring(5.2,L-7.2,2.2,3.36,zc)])
box(slate,0,.72,zc,8.9,.5,L-2.6,2)
deck(-11.6,5)
pier(.1)
pier(-9.4,1.1,1)
for x in (-1.5,1.5):
    lattice(x,-6.4,1.6)
finish('StationEstaris',True)

# Rocherousse : large auvent plat sur poteaux, coque basse au-dessus
prism(slate,[(-6.4,1.35),(-5.7,2.2),(5.7,2.2),(6.4,1.35),(6.2,1.3),(-6.2,1.3)],-14,7)
for s in (-1,1):
    for i in range(34):
        z = -13.8+i*.62
        loft('5b4c42',[[(s*6.43,1.32,z),(s*6.43,1.32,z+.42),(s*5.74,2.2,z+.42),(s*5.74,2.2,z)],
                       [(s*6.49,1.36,z),(s*6.49,1.36,z+.42),(s*5.8,2.26,z+.42),(s*5.8,2.26,z)]])
    for z in (-12.8,-7,-1.2,5.6):
        disc(slate2,s*5.75,-2.2,z,.2,7.4,10)
box('c9cfd2',0,2.5,-3.2,6.2,.75,15.5,1.2,.2)
box(snow,0,2.95,-3.2,5.9,.18,15,1.1,.06)
for s in (-1,1):
    box(snow,s*4.4,2.25,-3.5,2.5,.12,20.6)
deck(-12.4,5)
pier(.1)
pier(-9.4,1.1,1)
lattice(0,-8,2.6)
finish('StationRocherousse',True)

# petite gare motrice des sièges à pince fixe : caisson bas à panneaux clairs
box(slate2,0,.62,-.4,8.4,.5,9.4,1.2,.05)
box('dfe3e2',0,1.35,-.4,8.3,1.1,9.3,1.2,.08)
for s in (-1,1):
    for i in range(6):
        box(slate,s*4.17,1.36,-3.6+i*1.28,.06,.82,.98)
        if s<0:
            box(slate,-3.1+i*1.24,1.36,-5.06,.94,.82,.06)
box(slate,0,1.95,-.4,8.6,.14,9.6,1.3)
box(snow,0,2.1,-.4,8.4,.18,9.4,1.2,.06)
pier(.1,1.3,1.3)
pier(-3.6,.9,.8)
finish('StationMotrice',True)

# poulie de retour à l'air libre, portée par un pied et un bras
loft(concrete,[[(x*k,y,.2+z*k) for x,z in [(-.7,.7),(.7,.7),(.7,-.7),(-.7,-.7)]] for y,k in [(-7,1.5),(-2.65,1)]])
disc(steel,0,-1.3,.2,.52,2.4,14,.4)
disc(red,0,-1.95,.2,.72,1.1,14)
box(steel,0,.42,-1.7,.62,.42,6.6,.1)
for s in (-1,1):
    box(steel,s*1.45,.5,-4.6,2.9,.22,.34)
    tube(zinc,(s*2.6,.45,-4.6),(0,.45,-1.4),.07,6)
    box(dark,s*2.6,.3,-4.6,.12,.14,1.7)
    for i in range(5):
        tube(rubber,(s*2.6-.09,.2,-5.3+i*.35),(s*2.6+.09,.2,-5.3+i*.35),.16,10)
box(zinc,0,.68,-1.7,.7,.06,6.4)
box(snow,0,.76,-1.7,.62,.1,6.2,.1,.03)
finish('StationRetour',True)

# cabane d'exploitation du Drouvet : mélèze sur socle de béton, toit plat
box(concrete,0,-.7,0,3.3,2.2,2.8)
for i in range(12):
    box(larch[i%4],0,.5+i*.2,0,3.1,.19,2.6)
for s in (-1,1):
    box(slate,s*1.56,1.75,.25,.06,1.3,1.7)
    box(glass,s*1.6,1.75,.25,.04,1.12,1.5)
box(slate,0,1.75,1.32,2.5,1.3,.06)
box(glass,0,1.75,1.36,2.3,1.12,.04)
box(slate,0,2.98,0,3.6,.16,3.1)
box(snow,0,3.12,0,3.45,.18,2.95,.1,.05)
finish('OfficeDrouvet',True)

# bâtiment des Estaris : soubassement de pierre, étage en bois, toit courbe
box(stones[0],0,-1.6,0,5.6,4.2,4)
for side in range(4):
    along, off = (5.6,2.02) if side%2==0 else (4,2.82)
    for j in range(11):
        for i in range(int(along/.62)):
            u, y = -along/2+.31+i*.62+(j%2)*.12, -3.4+j*.37
            if abs(u)>along/2-.2:
                continue
            c = stones[(i*7+j*5+side*3)%5]
            s = 1 if side<2 else -1
            box(c,*((u,y,s*off) if side%2==0 else (s*off,y,u)),*((.55,.31,.07) if side%2==0 else (.07,.31,.55)))
for i in range(14):
    box(barn[(i*3)%4],0,.62+i*.19,0,5.9,.18,4.2)
for s in (-1,1):
    for u in (-1.7,0,1.7):
        box(slate,u,1.95,s*2.12,.95,1.15,.06)
        box(glass,u,1.95,s*2.15,.8,1,.05)
    box(slate,s*2.97,1.8,0,.06,1.9,1.1)
    box(glass,s*3,1.9,0,.05,1.5,.9)
arch = [(-3.7,3.1),(-2.4,3.55),(-.8,3.75),(.9,3.68),(2.5,3.3),(3.8,2.7)]
for c,d,w,lift in [(slate,.2,2.75,0),(snow,.24,2.6,.2)]:
    for (x,y),(u,v) in zip(arch,arch[1:]):
        loft(c,[[(x,y+lift,z),(u,v+lift,z),(u,v+lift+d,z),(x,y+lift+d,z)] for z in (-w,w)])
for z in (-2.05,2.05):
    loft(wood,[[(x,y,z+t) for x,y in [(-2.95,2.9),*[(q,h) for q,h in arch[1:-1]],(2.95,2.9)]] for t in (-.05,.05)])
finish('OfficeEstaris',True)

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
# ---- détails relevés sur les webcams
# canon à neige : turbine sur mât, matelas rouge au pied
disc(steel,0,1.6,0,.1,3.4,10)
disc('f2590f',0,.95,0,.37,2.1,18)
disc('c9430a',0,1.99,0,.385,.07,18)
disc('c9430a',0,.55,0,.38,.05,18)
box(steel,0,2.6,0,.5,.12,.5,.03)
yellow = 'f3b112'
box(yellow,0,2.95,-.05,.62,.5,.72,.1)
box(dark,0,2.95,.33,.4,.3,.06,.03)
box(dark,.34,2.95,-.05,.05,.34,.5,.02)
for s in (-1,1):
    box(yellow,s*.5,3.5,0,.07,.95,.24,.03)
    tube(dark,(s*.46,3.82,0),(s*.56,3.82,0),.1,12)
def turbine(c,z0,z1,a,b,n=24):
    tube(c,(0,3.82+.28*z0,z0),(0,3.82+.28*z1,z1),a,n,b)
turbine('eef1f3',-.62,-.1,.4,.47)
turbine(yellow,-.1,.22,.47,.48)
turbine('eef1f3',.22,.5,.48,.47)
turbine(rubber,.5,.72,.49,.49)
turbine(dark,.72,.725,.42,.42)
turbine(steel,.725,.74,.13,.13)
turbine(dark,-.72,-.62,.33,.4)
for i in range(6):
    a = i*pi/3
    tube(steel,(0,4.02,.735),(cos(a)*.42,4.02+sin(a)*.4,.735-.28*sin(a)*.4),.018,4)
tube(rubber,(-.36,2.8,-.2),(-.4,1.2,-.35),.035,6)
finish('Cannon',True)

# chalet des pisteurs : bois sombre, toit débordant sous la neige
def cabin(w,d,h,name,porch):
    box(stones[2],0,-.75,0,w+.1,1.9,d+.1)
    n = int(h/.2)
    for i in range(n):
        box(barn[(i*3)%4],0,.3+i*.2,0,w,.19,d)
    top = .2+n*.2
    rise = w*.24
    loft(barn[1],[[(-w/2,top,z),(w/2,top,z),(0,top+rise,z)] for z in (-d/2+.02,d/2-.02)])
    for c,o,t,e in [(barn[2],0,.14,.55),(snow,.14,.26,.5)]:
        for s in (-1,1):
            q = w/2+e
            y = top+rise-q*rise*2/w
            loft(c,[[(0,top+rise+o,z),(0,top+rise+o+t,z),(s*q,y+o+t,z),(s*q,y+o,z)] for z in (-d/2-e,d/2+e)])
    box(slate,w*.2,1.15,d/2+.02,.92,1.95,.07)
    box(barn[3],w*.2,1.13,d/2+.05,.8,1.85,.05)
    box('e9e4d8',-w*.2,1.5,d/2+.03,1,.92,.06)
    box(glass,-w*.2,1.5,d/2+.06,.84,.76,.05)
    for s in (-1,1):
        box('e9e4d8',s*(w/2+.02),1.5,0,.06,.92,1)
        box(glass,s*(w/2+.05),1.5,0,.05,.76,.84)
    if porch:
        z = d/2+1.7
        box(barn[0],0,.12,d/2+.9,w+.6,.12,1.9)
        for i in range(7):
            x = -w/2-.2+i*(w+.4)/6
            if i in (3,4):
                continue
            box(barn[1],x,.55,z,.1,1,.1)
        for y in (.6,.98):
            box(barn[3],-w*.32,y,z,w*.42,.09,.05)
            box(barn[3],w*.42,y,z,w*.3,.09,.05)
    finish(name,True)
cabin(3.4,3,2.2,'Hut',True)

# mât directionnel : flèches bleues et rouges, plan des pistes au pied
for s in (-1,1):
    disc(steel,s*.62,1.6,0,.055,3.7,8)
box(barn[1],0,1.25,0,1.3,1.5,.08)
box('f1f4f6',0,1.25,.05,1.16,1.34,.03)
for i,(c,y,w) in enumerate([(blue,1.65,.8),(red,1.42,.62),(blue,1.18,.92),('3f9a4c',.95,.55)]):
    box(c,-.52+w/2,y,.075,w,.07,.02)
for i,c in enumerate([blue,red,blue,red,blue]):
    y, s = 2.25+i*.29, 1 if i%2 else -1
    loft(c,[[(s*-.8,y,z),(s*.75,y,z),(s*1,y+.115,z),(s*.75,y+.23,z),(s*-.8,y+.23,z)] for z in (.06,.1)])
    box('f1f4f6',s*-.05,y+.115,.11,1.1,.07,.012)
finish('Totem',True)

# matelas de protection debout
loft('2b6fc0',[[(x,y,z) for x,z in [(-.55,.16),(.55,.16),(.55,-.16),(-.55,-.16)]] for y in (-.4,1.75)])
box('f1f4f6',0,1.2,0,1.12,.28,.34)
finish('Mattress',True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'tools/lifts.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(root/'public/data/lifts.glb'), export_format='GLB',export_animations=False,export_yup=True,export_vertex_color='ACTIVE')
