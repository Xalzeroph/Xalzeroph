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
    M={'paper':mat('Ground','#11161c' if dark else '#e6eaf0',0,.78),
       'ink':mat('Engraved graphite','#dce0e4' if dark else '#25282b',.04,.42),
       'silver':mat('Satin titanium','#e2e4e7' if dark else '#959ca3',.56,.26),
       'white':mat('Porcelain','#e7edf5' if dark else '#e0e1e2',.08,.28),
       'gold':mat('Spectral violet','#a7a9e2' if dark else '#6873a1',.32,.3),
       'blue':mat('Anodized titanium','#a9c5db' if dark else '#326d8c',.38,.28),
       'black':mat('Carbon','#646970' if dark else '#9ca2a8',.18,.38)}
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
        mtl=M['blue'] if len(members)>1 else M['silver']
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
def project(data):
    # A generative technology sculpture, not an invented software architecture.
    r,tech=data
    names=tech or ([r['language']] if r['language'] else [])
    count=max(1,len(names))
    signature=int(hashlib.sha256((r['language']+'|'+r['name']).encode()).hexdigest()[:8],16)
    mode=signature%3
    if mode==0:
        # Radially articulated modules; one per detected technology.
        for i in range(count):
            a=2*pi*i/count;radius=1.23+.13*sqrt(count)
            p=(radius*cos(a),radius*sin(a),.45+.30*cos(2*a))
            o=cube('Technology module '+str(i),p,(.52,.34,.18),M['silver'],.055);o.rotation_euler.z=a
            curve('Radial guide',[(0,0,.45),p],.026,M['blue'])
            ball('Terminal',p,.075,M['white']);ring('Module coordinate',p,.32,M['silver'],.7)
            cap=cube('Precision contact',(p[0],p[1],p[2]+.15),(.22,.15,.05),M['blue'],.015);cap.rotation_euler.z=a
        for z,rr in [(.05,1.9),(.18,1.25),(.45,.42)]:
            curve('Geometric reference',[(rr*cos(i*pi/96),rr*sin(i*pi/96),z) for i in range(192)],.017,M['silver'],True)
        ball('Core',(0,0,.45),.32,M['blue'])
    elif mode==1:
        # Torus embedding of the technology set, with a wireframe coordinate family.
        for j in range(7):
            v=j*2*pi/7
            curve('Torus coordinate',[((1.4+.47*cos(v))*cos(i*pi/120),(1.4+.47*cos(v))*sin(i*pi/120),.7+.47*sin(v)) for i in range(240)],.017,M['silver'],True)
        for i in range(count):
            u=i*2*pi/count
            pts=[((1.4+.47*cos(v*pi/36))*cos(u),(1.4+.47*cos(v*pi/36))*sin(u),.7+.47*sin(v*pi/36)) for v in range(72)]
            curve('Meridian',pts,.026,M['blue'],True)
            ball('Technology marker '+str(i),pts[18],.115,M['white']);ring('Meridian joint',pts[18],.19,M['silver'],.65)
    else:
        # Layered assembly with structured routing and no surrounding display plinth.
        for j in range(count):
            z=.24+j*.26
            cube('Module '+str(j),(0,0,z),(2.7-j*.7/count,1.8-j*.35/count,.12),M['silver'],.045)
            for side in (-1,1):
                curve('Layer edge',[(side*1.22,-.70,z+.07),(side*1.22,.70,z+.07)],.016,M['blue'])
            for k in range(5):
                x=-1.0+k*.5
                cube('Contact',(x,-.72,z+.08),(.1,.12,.045),M['blue'],.01)
                curve('Trace',[(x,-.7,z+.08),(x,-.14,z+.08),(x*.6,.16,z+.08)],.009,M['white'])
        top=.24+(count-1)*.26
        cube('Core',(0,0,top+.18),(.55,.55,.19),M['blue'],.035)
        for x in (-1.14,1.14):
            for y in (-.74,.74):
                curve('Assembly axis',[(x,y,-.03),(x,y,top+.26)],.018,M['silver'])
    # Metadata lives in the editorial vector layer, not burned into the scene.
def relations(data):
    n=max(1,len(data));origins=[(-2.3,-.8,.55),(-2.3,0,.86),(-2.3,.8,1.17)]
    for origin,material,name in zip(origins,[M['silver'],M['blue'],M['gold']],['Commits','Pull requests','Reviews']):
        ball(name,origin,.18,material);label('type:'+name,origin,.2,M['ink'])
    for i,r in enumerate(data):
        p=(2.9,(i-(n-1)/2)*.53,.4+.20*log1p(r['total']))
        ball(r['repository'],p,.105+.035*sqrt(log1p(r['total'])),M['silver']);ring('Observed endpoint orbit',p,.18+.035*sqrt(log1p(r['total'])),M['silver'],.65)
        label('external:'+r['repository'],p,.2,M['ink'])
        for j,(key,m) in enumerate([('commits',M['silver']),('pullRequests',M['blue']),('reviews',M['gold'])]):
            value=r.get(key,0)
            if value:
                a,b=Vector(origins[j]),Vector(p)
                pts=[a.lerp(b,t/64)+Vector((0,.28*sin(pi*t/64),(.42+j*.18)*sin(pi*t/64))) for t in range(65)]
                curve(key,pts,.012*sqrt(value),m)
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
        if vs:mesh('Daily contribution columns',vs,fs,[M['black'],M['silver'],M['gold']][key])
    # No opaque base: daily columns are themselves the calendar.
repos=D['repositories']['source'];nodes=D['platform']['projectGraph']['nodes']
selected=set(D['visualModel']['selection']['researchSignals']);signals=[{k:s[k] for k in ('slug','score','repositories')} for s in D['researchSignals'] if s['slug'] in selected]
collab=[{k:r[k] for k in ('repository','commits','pullRequests','reviews','total')} for r in D['contributions']['collaboration']['repositories']]
projects=[{'name':r['name'],'language':r['language']} for r in repos]
jobs={'knowledge':(knowledge,[signals,[r['name'] for r in repos]],(1,-4,9)),
      'relations':(relations,collab,(1,-4,10)),
      'evolution':(evolution,D['contributions']['current']['days'],(1,-9,11))}
for r in projects:
    key='project-'+hashlib.sha256(r['name'].encode()).hexdigest()[:16]
    tech=next((n['technologies'] for n in nodes if n['id']==r['name']),[])
    jobs[key]=(project,[r,tech],(6,-9,7))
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
