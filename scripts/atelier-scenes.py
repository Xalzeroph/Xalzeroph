"""Structural Atelier: native 3D scenes from the public profile snapshot."""
import math, json, hashlib, sys
from pathlib import Path
from math import sin, cos, pi, sqrt, log1p
PLAN='--plan' in sys.argv
ROOT=Path(sys.argv[-1] if PLAN else sys.argv[sys.argv.index('--')+1]).resolve()
D=json.loads((ROOT/'profile-data.json').read_text(encoding='utf-8'))
OUT=ROOT/'assets'/'atelier'; OUT.mkdir(parents=True,exist_ok=True)
CACHE=OUT/'scene-hashes.json'
previous=json.loads(CACHE.read_text()) if CACHE.exists() else {}
result={}
recipe=hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
def digest(data):
    return hashlib.sha256(json.dumps([recipe,data],sort_keys=True,ensure_ascii=False).encode()).hexdigest()
def linear(v): return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def color(h): return tuple(linear(int(h[i:i+2],16)/255) for i in (1,3,5))
def mat(name,h,metal=0,rough=.35):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color(h),1)
    p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    return m
def mesh(name,verts,faces,m,smooth=False):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(m)
    for f in data.polygons:f.use_smooth=smooth
    return o
def curve(name,pts,r,m,closed=False):
    c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=2;c.resolution_u=12
    sp=c.splines.new('POLY');sp.points.add(len(pts)-1)
    for p,v in zip(sp.points,pts):p.co=(*v,1)
    sp.use_cyclic_u=closed;o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o);o.data.materials.append(m);return o
def ball(name,p,r,m):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=r,location=p)
    o=bpy.context.object;o.name=name;o.data.materials.append(m)
    for f in o.data.polygons:f.use_smooth=True
    return o
def cube(name,p,dim,m,bevel=.025):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p);o=bpy.context.object;o.name=name
    o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(m)
    if bevel:
        b=o.modifiers.new('Precision edge','BEVEL');b.width=bevel;b.segments=2
        o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o
def label(name,p,size,m):
    c=bpy.data.curves.new(str(name),'FONT');c.body=str(name);c.size=size;c.align_x='CENTER';c.align_y='CENTER'
    o=bpy.data.objects.new('Index '+str(name),c);bpy.context.collection.objects.link(o);o.location=p;o.data.materials.append(m);labels.append(o);return o
def arc(a,b,lift):
    a,b=Vector(a),Vector(b);return [a.lerp(b,t/40)+Vector((0,0,lift*sin(pi*t/40))) for t in range(41)]
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def begin(dark):
    global S,M,labels
    bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;labels=[]
    S.render.engine='CYCLES';S.cycles.samples=32;S.cycles.use_denoising=True;S.cycles.adaptive_threshold=.05
    S.render.resolution_x=1000;S.render.resolution_y=680;S.render.resolution_percentage=100
    S.render.image_settings.file_format='PNG';S.render.image_settings.color_mode='RGBA';S.render.film_transparent=True
    S.world=bpy.data.worlds.new('Studio world');S.world.use_nodes=True
    S.world.node_tree.nodes['Background'].inputs[0].default_value=(.23,.23,.23,1)
    S.world.node_tree.nodes['Background'].inputs[1].default_value=.65
    S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast'
    # Neutral optical foundations with localized spectral materials.
    M={'paper':mat('Ground','#171717' if dark else '#eeeeee',0,.78),
       'ink':mat('Engraved graphite','#dedede' if dark else '#272727',.04,.42),
       'silver':mat('Satin titanium','#dadada' if dark else '#a3a3a3',.54,.29),
       'white':mat('Porcelain','#f0f0f0' if dark else '#e4e4e4',.08,.32),
       'highlight':mat('Champagne titanium','#d9b17a' if dark else '#b28b5b',.30,.32),
       'accent':mat('Polished graphite','#b9b9b9' if dark else '#555555',.35,.31),
       'black':mat('Carbon','#656565' if dark else '#979797',.18,.38)}
    # Each colored material has a neutral studio light response, never a tinted scene background.
    spectral={
        'jade':('Brushed jade','#8fbaaa','#4b8470'),
        'copper':('Satin copper','#cda17d','#986747'),
        'violet':('Amethyst alloy','#b9a1ce','#806393'),
        'slate':('Mineral blue','#9ab4c9','#597e9b'),
        'rose':('Rose quartz','#c9989e','#a36370'),
        'olive':('Sage alloy','#b5bf91','#788852')}
    for key,(name,night,day) in spectral.items():
        M[key]=mat(name,night if dark else day,.22,.34)
def finish(filename,view=(7,-10,8)):
    bpy.context.view_layer.update()
    points=[o.matrix_world@Vector(v) for o in S.objects if o.type in {'MESH','CURVE'} for v in o.bound_box]
    if not points:points=[Vector((-1,-1,-1)),Vector((1,1,1))]
    low=Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high=Vector(tuple(max(p[i] for p in points) for i in range(3)));center=(low+high)*.5
    bpy.ops.object.camera_add(location=center+Vector(view).normalized()*20);cam=bpy.context.object;aim(cam,center);S.camera=cam;cam.data.type='ORTHO'
    q=cam.rotation_euler.to_quaternion();inv=q.inverted()
    projected=[inv@(p-center) for p in points];aspect=S.render.resolution_x/S.render.resolution_y
    cam.data.ortho_scale=max(max(p.x for p in projected)-min(p.x for p in projected),(max(p.y for p in projected)-min(p.y for p in projected))*aspect)*1.15
    bpy.context.view_layer.update()
    from bpy_extras.object_utils import world_to_camera_view
    # The composition uses the same physical camera projection as the render.
    coordinates={}
    for o in labels:
        v=world_to_camera_view(S,cam,o.location)
        coordinates[o.data.body]=[round(v.x,6),round(1-v.y,6)]
        bpy.data.objects.remove(o,do_unlink=True)
    return_data=coordinates
    for name,p,energy,size in [('Key',(-5,-4,10),2100,5),('Fill',(7,-2,5),1250,7),('Rim',(1,7,8),2800,4)]:
        bpy.ops.object.light_add(type='AREA',location=center+Vector(p));l=bpy.context.object;l.name=name;l.data.energy=energy;l.data.shape='DISK';l.data.size=size;aim(l,center)
    S.render.filepath=str(filename);bpy.ops.render.render(write_still=True)
    return return_data
def ring(name,p,r,material,tilt=0):
    x,y,z=p
    curve(name,[(x+r*cos(i*pi/48),y+r*sin(i*pi/48)*cos(tilt),z+r*sin(i*pi/48)*sin(tilt)) for i in range(96)],.012,material,True)
def knowledge(data):
    signals,repos=data;n=max(len(repos),1);m=max(len(signals),1)
    anchors={}
    for i,r in enumerate(repos):
        a=2*pi*i/n
        p=(-2.7,.8*(i-(n-1)/2),.25+.12*cos(a));anchors[r]=p
        ball(r,p,.15,M['silver']);ring('Repository orbit',p,.25,M['silver'],.65);label('repo:'+r,p,.2,M['ink'])
    order=[]
    for i,s in enumerate(signals):
        members=[anchors[r] for r in s['repositories'] if r in anchors]
        if members:order.append((sum(p[1] for p in members)/len(members),i,s,members))
    order.sort(key=lambda v:(v[0],v[1]))
    maxscore=max([s['score'] for _,_,s,_ in order]+[1])
    for j,(_,i,s,members) in enumerate(order):
        weight=s['score']/maxscore
        p=(2.7,.68*(j-(len(order)-1)/2),.65+.48*sqrt(weight))
        mtl=M['jade'] if len(members)>1 else M['silver']
        radius=.10+.15*sqrt(weight)
        ball(s['slug'],p,radius,mtl);ring('Weighted topic orbit',p,radius+.09,M['silver'],.68)
        label('topic:'+s['slug'],p,.2,M['ink'])
        for r in members:
            a,b=Vector(r),Vector(p)
            pts=[a.lerp(b,t/48)+Vector((0,.18*sin(pi*t/48),.62*sin(pi*t/48))) for t in range(49)]
            curve('Observed incidence',pts,.010+.014*sqrt(weight),mtl)
    # Coordinate frames follow the two entity types, never pretend to be dependencies.
    for x,extent in [(-2.7,max(1,n*.8)),(2.7,max(1,len(order)*.68))]:
        curve('Entity axis',[(x,-extent/2,0),(x,extent/2,0)],.012,M['black'])
def works(data):
    """A single articulated portfolio atlas, category sectors and measured modules."""
    from collections import defaultdict
    groups=defaultdict(list)
    for item in data:groups[item['kind']].append(item)
    palette={'publication':'violet','project':'jade','model':'slate','dataset':'copper','space':'rose','writing':'olive'}
    ordered=[(k,sorted(v,key=lambda x:x['title'])) for k,v in sorted(groups.items())]
    count=max(1,len(data))
    # Arc-length parameterization guarantees room for every module; no repository-specific recipes.
    radius=max(2.7,.72*count/(2*pi))
    theta=0
    rings=(radius*.39,radius*.62,radius*.87,radius*1.14)
    for j,r in enumerate(rings):
        ring('Shared coordinate family '+str(j),(0,0,.04+j*.035),r,M['silver' if j%2==0 else 'black'])
        for q in range(4):
            a=pi*q/2
            curve('Coordinate tick',[(r*cos(a),r*sin(a),.09),((r+.075)*cos(a),(r+.075)*sin(a),.09)],.012,M['white'])
    for k,items in ordered:
        mat=M[palette.get(k,'silver')]
        span=2*pi*len(items)/count
        steps=max(8,math.ceil(span*28))
        # Broad satin sector ribbon with precision-machined top and bottom rail.
        arcpts=[(theta+span*j/steps) for j in range(steps+1)]
        verts=[(r*cos(a),r*sin(a),z) for z in (.04,.14) for r in (radius*.91,radius*1.05) for a in arcpts]
        n=len(arcpts);faces=[]
        for j in range(n-1):
            faces.extend([(j,j+1,n+j+1,n+j),(2*n+j,3*n+j,3*n+j+1,2*n+j+1),(j,2*n+j,2*n+j+1,j+1),(n+j,n+j+1,3*n+j+1,3*n+j)])
        faces.extend([(0,n,3*n,2*n),(n-1,2*n-1,4*n-1,3*n-1)])
        mesh(k+' category sector',verts,faces,mat)
        for j,item in enumerate(items):
            a=theta+span*(j+.5)/len(items);u=(cos(a),sin(a));v=(-sin(a),cos(a))
            x,y=radius*u[0],radius*u[1]
            z=.24
            # A uniform node vocabulary, with category material and shared radial coordinates.
            o=cube(item['title'],(x,y,z),(.64,.48,.18),M['silver'],.045);o.rotation_euler.z=a
            cap=cube('Colored work surface',(x,y,z+.13),(.50,.37,.08),mat,.026);cap.rotation_euler.z=a
            ball('Work contact',(x,y,z+.24),.08,M['white'])
            ring('Work coordinate',(x,y,z+.20),.30,mat,.25)
            inner=(radius*.62*u[0],radius*.62*u[1],.12)
            curve('Category radial coordinate',[(inner[0],inner[1],.12),(x*.84,y*.84,.12),(x,y,z-.08)],.018,mat)
            for sign in (-1,1):
                p=(x+sign*.25*v[0],y+sign*.25*v[1],z+.035)
                cube('Precision terminal',p,(.085,.085,.065),M['highlight'],.012)
            label('work:'+item['title'],(x,y,z+.32),.12,M['ink'])
        for r in (radius*.70,radius*.77):
            curve(k+' sector guide',[(r*cos(a),r*sin(a),.22) for a in arcpts],.014,mat)
        theta+=span
    # The common mathematical origin is a coordinate frame, not a fabricated dependency.
    for i in range(8):
        a=2*pi*i/8
        curve('Reference meridian',[(radius*.36*cos(t*pi/48)*cos(a),radius*.36*cos(t*pi/48)*sin(a),.38+radius*.36*sin(t*pi/48)) for t in range(96)],.013,M['silver'],True)
    for i in range(5):
        v=(i-2)*.27;rr=radius*.36*sqrt(1-v*v)
        ring('Reference latitude',(0,0,.38+radius*.36*v),rr,M['black'])
    ball('Common origin',(0,0,.38),radius*.115,M['highlight'])
    for i in range(3):
        a=2*pi*i/3
        curve('Reference axis',[(0,0,.38),(radius*.5*cos(a),radius*.5*sin(a),.38)],.016,M['silver'])

def relations(data):
    n=max(1,len(data));origins=[(-2.3,-.8,.55),(-2.3,0,.86),(-2.3,.8,1.17)]
    for origin,material,name in zip(origins,[M['silver'],M['violet'],M['copper']],['Commits','Pull requests','Reviews']):
        cube(name,origin,(.27,.46,.13),material,.035);label('type:'+name,origin,.2,M['ink'])
    for i,r in enumerate(data):
        p=(2.9,(i-(n-1)/2)*.53,.4+.20*log1p(r['total']))
        cube(r['repository'],p,(.14,.20,.13+.045*log1p(r['total'])),M['silver'],.025)
        label('external:'+r['repository'],p,.2,M['ink'])
        for j,(key,m) in enumerate([('commits',M['silver']),('pullRequests',M['violet']),('reviews',M['copper'])]):
            value=r.get(key,0)
            if value:
                a,b=Vector(origins[j]),Vector(p)
                pts=[a.lerp(b,t/64)+Vector((0,.28*sin(pi*t/64),(.42+j*.18)*sin(pi*t/64))) for t in range(65)]
                # A flat, variable-width ribbon rather than a repeated tubular network.
                width=.027*sqrt(value)
                verts=[]
                for q in pts:
                    verts.extend([(q.x,q.y,q.z-width/2),(q.x,q.y,q.z+width/2)])
                faces=[(2*k,2*k+1,2*k+3,2*k+2) for k in range(len(pts)-1)]
                o=mesh(key+' ribbon',verts,faces,m,True)
                solid=o.modifiers.new('Ribbon thickness','SOLIDIFY');solid.thickness=.018
def evolution(data):
    if not data:return
    # All dates retain calendar order. Height is log(1 + observed daily count).
    maxn=max(int(v) for _,v in data);scale=2.6/max(log1p(maxn),1)
    import datetime
    start=datetime.date.fromisoformat(data[0][0]);offset=start.weekday()
    # One mesh per material; avoid creating hundreds of Blender objects.
    buckets={0:([],[]),1:([],[]),2:([],[])}
    for i,(date,n) in enumerate(data):
        index=i+offset;x=index//7*.28;y=(6-index%7)*.58;h=.018+scale*log1p(n)
        key=0 if not n else (2 if n==maxn else 1);vs,fs=buckets[key];k=len(vs)
        vs.extend([(x+dx,y+dy,z) for z in (0,h) for dx,dy in [(-.12,-.255),(.12,-.255),(.12,.255),(-.12,.255)]])
        fs.extend(tuple(k+q for q in face) for face in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    for key,(vs,fs) in buckets.items():
        if vs:mesh('Daily contribution columns',vs,fs,[M['black'],M['jade'],M['highlight']][key])
    # No opaque base: daily columns are themselves the calendar.
def composition(data):
    # Angular extent encodes the exact observed source fraction. No artificial minimum slice.
    total=sum(float(r['percent']) for r in data)
    if not total:return
    theta=0
    for i,r in enumerate(data):
        extent=2*pi*float(r['percent'])/total
        if extent<=0:continue
        steps=max(2,math.ceil(extent*40));outer=1.68;inner=.93;z=.25
        angles=[theta+extent*j/steps for j in range(steps+1)]
        verts=[(radius*cos(a),radius*sin(a),h) for h in (0,z) for radius in (inner,outer) for a in angles]
        n=steps+1;faces=[]
        for j in range(steps):
            faces.extend([(j,j+1,n+j+1,n+j),(2*n+j,3*n+j,3*n+j+1,2*n+j+1),(j,2*n+j,2*n+j+1,j+1),(n+j,n+j+1,3*n+j+1,3*n+j)])
        faces.extend([(0,n,3*n,2*n),(n-1,3*n-1,4*n-1,2*n-1)])
        material=[M['silver'],M['copper'],M['jade'],M['violet'],M['slate'],M['rose'],M['olive'],M['highlight']][i%8]
        mesh(r['name'],verts,faces,material)
        mid=theta+extent/2
        label('language:'+r['name'],(1.33*cos(mid),1.33*sin(mid),z),.15,M['ink'])
        theta+=extent
    ring('Inner reference',(0,0,.28),.88,M['silver'])
    ring('Outer reference',(0,0,.02),1.78,M['black'])
repos=D['repositories']['source'];nodes=D['platform']['projectGraph']['nodes']
selected=set(D['visualModel']['selection']['researchSignals']);signals=[{k:s[k] for k in ('slug','score','repositories')} for s in D['researchSignals'] if s['slug'] in selected]
collab=[{k:r[k] for k in ('repository','commits','pullRequests','reviews','total')} for r in D['contributions']['collaboration']['repositories']]
jobs={'knowledge':(knowledge,[signals,[r['name'] for r in repos]],(1,-4,9)),
      'relations':(relations,collab,(1,-4,10)),
      'works':(works,[{'kind':v['kind'],'title':v['title']} for v in D['platform']['works']['items']],(3,-8,10)),
      'evolution':(evolution,D['contributions']['current']['days'],(1,-9,11)),
      'composition':(composition,[{'name':v['name'],'percent':v['percent']} for v in D['languages']],(3,-7,10))}
def outputs(key):
    return [OUT/f'{key}-{theme}.png' for theme in ('light','dark')]
def anchorfile(key):
    return OUT/f'{key}-anchors.json'
if PLAN:
    changed=any(previous.get(k)!=digest(d) or any(not p.is_file() for p in outputs(k)) or not anchorfile(k).is_file() for k,(_,d,_) in jobs.items())
    print(str(changed).lower())
    sys.exit(0)
import bpy
from mathutils import Vector
for key,(fn,data,view) in jobs.items():
    h=digest(data);result[key]=h
    files=outputs(key)
    if previous.get(key)==h and all(p.exists() for p in files) and anchorfile(key).exists():continue
    for theme,file in zip(('light','dark'),files):
        begin(theme=='dark');fn(data);anchors=finish(file,view)
        if theme=='light':anchorfile(key).write_text(json.dumps(anchors,ensure_ascii=False,sort_keys=True)+'\n',encoding='utf-8')
    print('ATELIER',key,h,flush=True)
CACHE.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
# Reclaim only generated obsolete assets owned by this scene writer.
for file in OUT.glob('*.png'):
    if file.stem.rsplit('-',1)[0] not in jobs:file.unlink()
for file in OUT.glob('*-anchors.json'):
    if file.name[:-13] not in jobs:file.unlink()
