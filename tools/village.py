import bpy, json, sys, random
import numpy as np
from math import sin, cos, atan2, pi, hypot
from pathlib import Path
root = Path(__file__).resolve().parents[1]
sys.path.append(str(root/'raw/blender-lib'))
import shapely as geo

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
data = root/'public/data'
world = json.loads((data/'world.json').read_text())
terrain = np.fromfile(root/'tools/near.f32', dtype='<f4').reshape((4097,4097))
def altitude(x,z):
    return float(terrain[round(z*.4096+2048),round(x*.4096+2048)])

material = bpy.data.materials.new('Merlette')
material.use_nodes = True
nt = material.node_tree
attr = nt.nodes.new('ShaderNodeVertexColor')
attr.layer_name = 'Palette'
nt.links.new(attr.outputs[0],nt.nodes.get('Principled BSDF').inputs['Base Color'])
wood, oak, dark, stone = 'a6673e','cf9156','412f29','93877c'
snow, cream, iron, red = 'f3f8ff','e9ddc9','323a42','ad2929'
glass, curtain, light = '365878','a2a3a1','ffce80'
verts, faces, colors = [], [], []
kit, placements, labels = {}, {}, []
def face(c,points):
    faces.append(tuple(range(len(verts),len(verts)+len(points))))
    verts.extend((x,-z,y) for x,y,z in points)
    colors.extend([c]*len(points))

def box(c,x,y,z,w,h,d,a=0):
    p = [(x+u*cos(a)-v*sin(a),y+t,z+u*sin(a)+v*cos(a))
         for t in (-h/2,h/2) for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
    for f in [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]:
        face(c,[p[i] for i in f])

smooth,shared=set(),{}
def drift(points):
    """Face de neige à sommets partagés : ombrage lisse et fichier léger."""
    ids=[]
    for x,y,z in points:
        key=(round(x,2),round(y,2),round(z,2))
        if key not in shared:
            shared[key]=len(verts)
            verts.append((x,-z,y))
            colors.append(snow)
        ids.append(shared[key])
    if len(set(ids))==len(ids):
        smooth.add(len(faces))
        faces.append(tuple(ids))

def quilt(outer,split,sides,roof,k):
    """Neige épaisse qui déborde du toit, bords arrondis."""
    reach,rise=[0,.07,.24,.65],[.3,.46,.62,.71]
    shared.clear()
    def top(x,z):
        d=outer.boundary.distance(geo.Point(x,z))
        wave=.07*sin(x*.55+z*.2)*cos(z*.6)*min(1,d)
        return roof(x,z)+(np.interp(d,reach,rise)+wave)*k
    for (x,z),(u,v) in sides(outer):
        drift([(x,roof(x,z)+.08,z),(u,roof(u,v)+.08,v),(u,roof(u,v)+.3*k,v),(x,roof(x,z)+.3*k,z)])
    levels=[outer]+[outer.buffer(-d,join_style='mitre',mitre_limit=2) for d in reach[1:]]
    for i,shape in enumerate(levels):
        if shape.is_empty:continue
        ring=shape if i==len(levels)-1 else shape.difference(levels[i+1])
        for piece in getattr(ring,'geoms',[ring]):
            if piece.geom_type!='Polygon' or piece.area<1e-4:continue
            for part in split(piece):
                for tri in geo.constrained_delaunay_triangles(part).geoms:
                    points=list(geo.orient_polygons(tri,exterior_cw=True).exterior.coords)[:3]
                    drift([(x,top(x,z),z) for x,z in points])

def finish(name,part=True):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(material)
    mesh.polygons.foreach_set('use_smooth',[i in smooth for i in range(len(faces))])
    smooth.clear()
    layer=mesh.color_attributes.new(name='Palette',type='BYTE_COLOR',domain='POINT')
    layer.data.foreach_set('color_srgb',np.array([rgb[c] for c in colors],dtype=np.float32).ravel())
    mesh.color_attributes.active_color=layer
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    if part:
        kit[name]=obj
        placements[name]=[]
    verts.clear()
    faces.clear()
    colors.clear()
    return obj

palette = [wood,oak,dark,stone,snow,cream,iron,red,glass,curtain,light,'b47a43','886048','c07936','2f635e','d9cdb6','614738','6d7880','1c303c','ebad3e']
rgb={c:[int(c[j:j+2],16)/255 for j in (0,2,4)]+[1] for c in palette}

for kind in ['Bay','Curtains','Loggia','Tower','Cafe','Shop','Bar']:
    store=kind in ['Cafe','Shop','Bar']
    balcony=kind=='Loggia'
    w,h=(3.9,2.38) if store else (1.55,2.47) if kind=='Tower' else (2.64,2.18) if balcony else (1.72,1.52)
    y=.12 if store or balcony or kind=='Tower' else .78
    box(dark,0,y+h/2,.055,w+.18,h+.18,.13)
    for k in range(3 if store else 2):
        n=3 if store else 2
        x=w*((k+.5)/n-.5)
        box(glass,x,y+h/2,.125,w/n-.065,h,.034)
        if kind=='Curtains' or (store and k!=1):
            box(curtain,x-w/n*.32,y+h/2,.148,w/n*.26,h-.02,.02)
        if store:
            box(light,x,2.35,.17,w/n-.18,.055,.05)
    box(iron if kind=='Tower' else oak,0,y-.06,.13,w+.28,.105,.32)
    box(snow,0,y+.004,.23,w+.22,.036,.13)
    if kind=='Tower':
        box(iron,0,.91,.2,w,.05,.06)
        box(iron,0,.42,.2,w,.025,.06)
    if balcony:
        box(dark,0,.035,.61,3.32,.19,1.28)
        box(snow,0,.15,.65,3.32,.05,1.18)
        for s in (-1,1):
            box(wood,s*1.55,1.5,1.12,.13,3,.14)
            box(wood,s*1.55,1.12,.59,.11,.09,1.17)
        for i in range(-7,8):
            box(wood if i%2 else '886048',i*.201,.62,1.14,.122,.91,.068)
        for yy in (.26,1.11):
            box(dark,0,yy,1.16,3.28,.105,.14)
        box(snow,0,1.19,1.16,3.26,.06,.135)
    if store:
        cloth={'Cafe':red,'Bar':'2f635e','Shop':'1c303c'}[kind]
        box(cloth,0,2.64,.52,4.18,.13,1.08)
        box(snow,0,2.74,.52,4.19,.09,1.1)
        box(cloth,0,2.51,1.02,4.17,.23,.09)
        for s in (-1,1):
            box(wood,s*1.98,1.29,.23,.15,2.58,.22)
            box(light,s*1.84,1.97,.27,.12,.32,.13)
        if kind=='Shop':
            box(dark,-1,.34,.6,1.51,.1,.56)
            for i in range(8):
                box([red,oak,'2f635e','ebad3e'][i//2],-1.6+i*.16,1.13,.61,.112,1.55+i%3*.08,.05)
        else:
            box(wood,0,.05,1.91,4.24,.19,3.85)
            for s in (-1,1):
                box(dark,s*1.91,-1.61,3.68,.17,3.32,.19)
                box(dark,s*1.91,-1.61,1.02,.17,3.32,.19)
            box('886048',0,-.26,3.74,4.23,.56,.14)
            for x in (-1.12,1.12):
                box(oak,x,.93,2.32,1.48,.093,.7)
                for s in (-1,1):
                    box(wood,x,.574,2.32+s*.69,1.48,.094,.3)
                    box(dark,x+s*.54,.5,2.32,.09,.8,1.62)
            box(iron,0,1.48,3.42,.054,2.76,.054)
            for i in range(12):
                a=i*pi/6
                def rim(t,h): return (1.42*cos(t),h,3.42+1.42*sin(t))
                c=cloth if i%3 else cream
                face(c,[(0,2.96,3.42),rim(a+pi/6,2.49),rim(a,2.49)])
                face(c,[rim(a,2.49),rim(a+pi/6,2.49),rim(a+pi/6,2.34),rim(a,2.34)])
    finish(kind)

box(wood,0,1.21,.08,2.13,2.5,.18)
for sign in (-1,1):
    box(dark,sign*.46,1.18,.19,.91,2.33,.092)
    box(glass,sign*.46,1.41,.25,.78,1.6,.05)
    box(oak,sign*.1,1.04,.32,.044,.46,.046)
    box(light,sign*.98,2.09,.21,.122,.31,.16)
box(dark,0,2.51,.56,2.55,.19,1.26)
box(snow,0,2.65,.56,2.58,.12,1.28)
box(stone,0,.054,.4,2.33,.17,.81)
finish('Entry')

box(stone,0,.55,0,.67,1.26,.78)
box(iron,0,1.19,0,.88,.15,.93)
box(snow,0,1.31,0,.91,.13,.96)
finish('Chimney')

def put(name,x,y,z,a,w=1,h=1):
    placements[name].append([round(v,4) for v in (x,y,z,a,w,h)])

def rocherousse():
    angle=1.222
    def worldpos(x,z):
        return 1558+x*cos(angle)-z*sin(angle),-1754+x*sin(angle)+z*cos(angle)
    box(stone,0,-3.3,0,35,6.6,18)
    box(wood,0,1.58,-2.5,35,3.16,13)
    box(wood,-10,1.58,4.35,15,3.16,6.7)
    box(stone,-6,2.95,6.8,1.32,6.4,1.52)
    box(iron,-6,6.21,6.8,1.56,.19,1.73)
    box(snow,-6,6.36,6.8,1.64,.15,1.74)
    box(stone,6,-3.55,7.56,22.94,6.12,8.05)
    box('614738',6,-.38,7.8,23,.71,8.2)
    for i in range(24):
        box('b47a43',6,.003,4+i*.333,23,.065,.319)
    for i in range(13):
        x=-5.4+i*1.9
        box(dark,x,-2.05,11.73,.17,6.45,.19)
        if i<12:
            for h in (.18,.44,.7,.96):
                box('886048',x+.94,h,11.74,1.92,.166,.07)
    box(snow,6,1.09,11.74,23.1,.084,.21)
    for i in range(11):
        x=-3.6+i*2
        box(dark,x,1.36,4.02,1.96,2.66,.15)
        box(glass,x,1.37,4.12,1.77,2.43,.09)
        box(oak,x,1.41,4.2,.09,2.43,.07)
        box(wood,x,.47,4.22,1.81,.68,.054)
    for i in range(6):
        x=-16.6+i*2.39
        box(dark,x,1.57,7.75,.18,3.22,.25)
        if i%2==0:
            box(iron,x,.73,8.65,2.34,.097,.12)
            for k in range(5):
                box([red,iron,oak,'2f635e',dark][k],x-.8+k*.3,.94,8.71,.114,1.84,.069)
    for x in (-17.52,17.52):
        for i in range(6):
            box(dark,x,1.53,-8+i*2,.18,3.12,.14)
            box(glass,x,1.67,-7.06+i*2,.11,1.93,1.68)
    for x0,r,front in [(-10,8.23,9.12),(8,10.22,8.47)]:
        def height(x):return 3.04+(r-abs(x-x0))*.36
        for z in (-9,7.7 if x0<0 else 4):
            face(wood,[(x0-r,3,z),(x0+r,3,z),(x0,height(x0),z)])
        for s in (-1,1):
            for col,h,thickness in [(dark,0,.26),(snow,.26,.56)]:
                start=len(verts)
                box(col,x0+s*r/2,h+thickness/2,(front-10)/2,r,thickness,front+10)
                for i in range(start,len(verts)):
                    x,z,y=verts[i]
                    verts[i]=(x,z,y+height(x))
            for j in range(7):
                x=x0+s*(j+.5)*r/7
                box(dark,x,height(x)-.103,front-.65,.175,.21,1.63)
        for j in range(-2,3):
            x=x0+j*r*.434
            box(dark,x,height(x)/2,front-1,.25,height(x),.31)
        box(dark,x0,3.04,front-1,r*2,.26,.27)
    for i in range(6):
        x=-2.64+i*3.4
        for z in (6.1,9.65):
            box(oak,x,.81,z,1.98,.11,.84)
            for s in (-1,1):
                box(dark,x+s*.68,.42,z,.1,.79,1.88)
                box('886048',x,.51,z+s*.85,2.06,.104,.34)
    for i in range(3):
        x=i*6.8
        box(iron,x,1.51,9.66,.074,2.93,.074)
        for k in range(12):
            def rim(t,h):return x+1.6*cos(t),h,9.66+1.6*sin(t)
            face(red if k%4 else cream,[(x,3.04,9.66),rim((k+1)*pi/6,2.56),rim(k*pi/6,2.56)])
    for i in range(3):
        box(wood,6,-1.47-i*.55,11.72,23,.45,.16)
    for i,(x,nz,y) in enumerate(verts):
        X,Z=worldpos(x,-nz)
        verts[i]=(X,-Z,y+2284.26)
    X,Z=worldpos(8,7.68)
    labels.append(['ROCHEROUSSE',X,2287.33,Z,angle,5.9,.61])
    finish('IGN_163',False)

runs=geo.union_all([geo.LineString(l['pts']) for l in world['pistes'] if len(l['pts'])>1])
buildings=world['buildings']
polys=[geo.Polygon(b['pts']).buffer(0) for b in buildings]
shops={}
for p in world['pois']:
    if 'fermé' in p['name'] or p['name']=='vacant':continue
    pt=geo.Point(p['x'],p['z'])
    i=min(range(len(polys)),key=lambda i:polys[i].distance(pt))
    if polys[i].distance(pt)<12:shops.setdefault(i,[]).append((p['name'],p['kind'],pt))
terminals=[]
for l in world['lifts']:
    if l['occupancy']<2:continue
    (x,_,z),(u,_,v)=l['pts'][0],l['pts'][-1]
    a=atan2(v-z,u-x)
    for X,Z in [(x,z),(u,v)]:
        terminals.extend([geo.Point(X-t*sin(a),Z+t*cos(a)) for t in (-3,0,3)])

for idx,(b,poly) in enumerate(zip(buildings,polys)):
    if b['ground']<1700 or poly.is_empty or poly.area<9:continue
    if not b['floors'] and poly.area<500 and any(poly.contains(p) for p in terminals):continue
    if poly.distance(runs)>320 and idx not in shops:continue
    if poly.geom_type!='Polygon':poly=max(poly.geoms,key=lambda g:g.area)
    poly=geo.orient_polygons(poly.simplify(.28),exterior_cw=True)
    rng=random.Random(idx)
    tower=idx==1312
    if idx==163:
        rocherousse()
        continue
    y=b['ground']
    top=y+b['wall']
    rise=min(b['roof'],3.2)
    if tower:rise=0
    if b['roof']>3.2:top+=b['roof']-rise
    count=max(1,round((top-y)/3.03))
    if tower:count=11
    fh=(top-y)/count
    wall='c07936' if tower else rng.choice([wood,'b47a43','886048',cream,'d9cdb6'])
    pts=list(poly.exterior.coords)
    edges=list(zip(pts,pts[1:]))
    (x,z),(u,v)=max(edges,key=lambda e:geo.LineString(e).length)
    angle=atan2(v-z,u-x)
    ca,sa=cos(angle),sin(angle)
    across=[Z*ca-X*sa for X,Z in pts]
    mid=(max(across)+min(across))/2
    half=max(.5,(max(across)-min(across))/2)
    def roof(x,z):return top+rise*(1-abs(z*ca-x*sa-mid)/half)
    def split(shape):
        if not rise:return [shape]
        from shapely.ops import split as cut
        X,Z=shape.centroid.coords[0]
        offset=mid-(Z*ca-X*sa)
        return cut(shape,geo.LineString([(X-sa*offset+t*ca,Z+ca*offset+t*sa) for t in (-300,300)])).geoms
    def sides(shape):
        for P,Q in zip(shape.exterior.coords,list(shape.exterior.coords)[1:]):
            x,z=P;u,v=Q
            a=z*ca-x*sa-mid
            d=v*ca-u*sa-mid
            if rise and a*d<0:
                t=a/(a-d)
                M=(x+t*(u-x),z+t*(v-z))
                yield P,M
                yield M,Q
            else:yield P,Q
    for (x,z),(u,v) in sides(poly):
        base=min(b['base']-1,y-2)
        plinth=min(top,y+(.42 if count<3 else fh*.94))
        for low,high,c in [(base,plinth,stone if not tower else cream),(plinth,top,wall)]:
            if high>low:face(c,[(x,low,z),(u,low,v),(u,high,v),(x,high,z)])
        if rise:face(wood,[(x,top,z),(u,top,v),(u,roof(u,v),v),(x,roof(x,z),z)])
    over=geo.orient_polygons(poly.buffer(1.16 if tower else .65,join_style='mitre',mitre_limit=2),exterior_cw=True)
    for part in split(over):
        for tri in geo.constrained_delaunay_triangles(part).geoms:
            points=list(geo.orient_polygons(tri,exterior_cw=True).exterior.coords)[:3]
            face(dark,[(x,roof(x,z)-.06,z) for x,z in reversed(points)])
    for (x,z),(u,v) in sides(over):
        face(iron if tower else dark,[(x,roof(x,z)-.06,z),(u,roof(u,v)-.06,v),(u,roof(u,v)+.16,v),(x,roof(x,z)+.16,z)])
    quilt(over.buffer(.13),split,sides,roof,rng.uniform(.85,1.25))
    if not tower and poly.area>68:
        X,Z=poly.representative_point().coords[0]
        put('Chimney',X,roof(X,Z),Z,angle)
    businesses=shops.get(idx,[])
    if tower:businesses=[]
    viable=[e for e in edges if geo.LineString(e).length>4]
    assigned={}
    for title,kind,pt in businesses:
        if not viable:break
        e=min(viable,key=lambda e:geo.LineString(e).distance(pt)+6*len(assigned.get(e,[])))
        assigned.setdefault(e,[]).append((title,kind))
    entrance=max(viable,key=lambda e:geo.LineString(e).length) if viable and not businesses and not tower and not b['light'] else None
    for edge in edges:
        (x,z),(u,v)=edge
        length=hypot(u-x,v-z)
        if length<1.6:continue
        a=atan2(v-z,u-x)
        c,s=cos(a),sin(a)
        def loc(t,d=0):return x+t*c-d*s,z+t*s+d*c
        X,Z=loc(length/2,.5)
        local=round((altitude(X,Z)-y)/fh)
        first=max(-5,min(0,local))
        stores=assigned.get(edge,[])
        if idx==1187 and length>12 and not stores:stores=[('SPORTS • LOCATION','shop')]
        if tower and length>15 and c<-.8:
            stores=[('LOCATION SKI','shop'),('LE ROC BLANC','bar')]
        if tower and length>12:
            for k in range(1,count):
                box('b47a43',X+s*.46,y+k*fh,Z-c*.46,length,.078,.09,a)
            X,Z=loc(length*.825,.15)
            labels.append(['Belambra',X,top-5,Z,a,length*.28,1.47])
        for k in range(first,count):
            level=y+k*fh
            store=stores and k==min(count-1,max(first,local))
            n=max(1,int(length/(4.25 if store else 2.45 if tower else 3.42)))
            step=length/n
            for j in range(n):
                xx,zz=loc((j+.5)*step)
                if level+fh<altitude(xx,zz):continue
                if store:
                    title,kind=stores[j%len(stores)]
                    model='Shop' if kind=='shop' else 'Bar' if kind=='bar' else 'Cafe'
                    level0=altitude(xx-s,zz+c)+.04
                    put(model,xx,level0,zz,a,step/4.28,min(1.15,fh/3))
                    X,Z=loc((j+.5)*step,1.08)
                    if j<len(stores):labels.append([title,X,level0+2.55*min(1.15,fh/3),Z,a,step*.94,.47])
                elif edge==entrance and j==n//2 and k==min(count-1,max(first,local)):
                    put('Entry',xx,altitude(xx-s*.3,zz+c*.3),zz,a,min(1,step/2.6),min(1.05,fh/2.75))
                elif tower:
                    if j in (0,1,n//2,n//2+1) or n<4:
                        put('Tower',xx,level,zz,a,min(1,step/1.94),fh/3)
                elif length>=2.1:
                    model='Loggia' if length>6.6 and k>=1 and (idx+int(length))%4 and not b['light'] else rng.choice(['Bay','Curtains'])
                    put(model,xx,level,zz,a,min(step/3.32,1.28) if model=='Loggia' else min(1.18,step/2.1),fh/3)
    finish('IGN_'+str(idx),False)

for name,obj in kit.items():
    obj['layout']=json.dumps(placements[name],separators=(',',':'))
kit['Cafe']['signs']=json.dumps(labels,ensure_ascii=False)
bpy.ops.export_scene.gltf(filepath=str(data/'village.glb'),export_format='GLB',export_animations=False,export_extras=True,export_vertex_color='ACTIVE')
print('ASSETS',len(bpy.data.objects)-len(kit),{k:len(v) for k,v in placements.items()},len(labels))
for name,obj in kit.items():
    del obj['layout']
    for x,y,z,a,w,h in placements[name]:
        clone=bpy.data.objects.new(name,obj.data)
        bpy.context.collection.objects.link(clone)
        clone.location=(x,-z,y)
        clone.rotation_euler.z=-a
        clone.scale=(w,1,h)
    bpy.data.objects.remove(obj,do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'tools/village.blend'),compress=True)
