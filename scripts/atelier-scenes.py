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
    S.render.engine='CYCLES';S.cycles.samples=16;S.cycles.use_denoising=True
    S.render.resolution_x=1200;S.render.resolution_y=690;S.render.resolution_percentage=100
    S.render.image_settings.file_format='PNG';S.render.image_settings.color_mode='RGB'
    S.world=bpy.data.worlds.new('Studio world');S.world.use_nodes=True
    S.world.node_tree.nodes['Background'].inputs[0].default_value=(.23,.23,.23,1)
    S.world.node_tree.nodes['Background'].inputs[1].default_value=.45
    S.view_settings.view_transform='AgX'
    M={'paper':mat('Ground','#17191d' if dark else '#e9e7e1',0,.78),
       'ink':mat('Engraved graphite','#dce0e4' if dark else '#25282b',.04,.42),
       'silver':mat('Satin titanium','#c5cbd0' if dark else '#808c96',.6,.28),
       'white':mat('Porcelain','#dadcda',.08,.31),
       'gold':mat('Champagne metal','#c2a276',.5,.29),
       'blue':mat('Oxidized titanium','#6d9ba9',.36,.31),
       'black':mat('Carbon','#394047',.3,.35)}
def finish(filename,view=(7,-10,8)):
    bpy.context.view_layer.update()
    points=[o.matrix_world@Vector(v) for o in S.objects if o.type in {'MESH','CURVE'} for v in o.bound_box]
    if not points:points=[Vector((-1,-1,-1)),Vector((1,1,1))]
    low=Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high=Vector(tuple(max(p[i] for p in points) for i in range(3)));center=(low+high)*.5
    bpy.ops.object.camera_add(location=center+Vector(view).normalized()*20);cam=bpy.context.object;aim(cam,center);S.camera=cam;cam.data.type='ORTHO'
    q=cam.rotation_euler.to_quaternion();inv=q.inverted()
    projected=[inv@(p-center) for p in points];aspect=S.render.resolution_x/S.render.resolution_y
    cam.data.ortho_scale=max(max(p.x for p in projected)-min(p.x for p in projected),(max(p.y for p in projected)-min(p.y for p in projected))*aspect)*1.21
    # Project the true 3-D anchors onto a camera-facing annotation plane.
    # Number labels have independent luminance, so physical shadows cannot erase them.
    if labels:
        front=max(p.z for p in projected)+.5
        ink=bpy.data.materials.new('Annotation ink');ink.use_nodes=True
        paper=bpy.data.materials.new('Annotation paper');paper.use_nodes=True
        for m,c in [(ink,(.055,.065,.075)),(paper,(.93,.93,.91))]:
            nodes=m.node_tree.nodes;nodes.clear();out=nodes.new('ShaderNodeOutputMaterial')
            em=nodes.new('ShaderNodeEmission');em.inputs['Color'].default_value=(*c,1)
            m.node_tree.links.new(em.outputs[0],out.inputs['Surface'])
        # Scale glyphs with the real camera span rather than a fixed world-space size.
        size=cam.data.ortho_scale*.024
        for o in labels:
            p=inv@(o.location-center);p.z=front
            o.location=center+q@p;o.rotation_euler=cam.rotation_euler;o.data.size=size
            o.data.materials.clear();o.data.materials.append(ink)
            bpy.context.view_layer.update()
            radius=max(o.dimensions)*.5+size*.32
            radius=max(radius,size*.65)
            verts=[center+q@Vector((p.x+radius*cos(2*pi*i/32),p.y+radius*sin(2*pi*i/32),front-.006)) for i in range(32)]
            mesh('Annotation disc',verts,[tuple(range(32))],paper)

    for name,p,energy,size in [('Key',(-5,-4,10),1800,6),('Fill',(7,-2,5),950,5),('Rim',(1,7,8),2300,4)]:
        bpy.ops.object.light_add(type='AREA',location=center+Vector(p));l=bpy.context.object;l.name=name;l.data.energy=energy;l.data.shape='DISK';l.data.size=size;aim(l,center)
    bpy.ops.mesh.primitive_plane_add(size=max(100,cam.data.ortho_scale*10),location=(center.x,center.y,low.z-.22))
    bpy.context.object.data.materials.append(M['paper'])
    S.render.filepath=str(filename);bpy.ops.render.render(write_still=True)
def identity(_):
    N=240;K=28;v=[];f=[]
    def knot(t):return Vector(((2+.68*cos(3*t))*cos(2*t),(2+.68*cos(3*t))*sin(2*t),.68*sin(3*t)+1.5))
    for i in range(N):
        t=2*pi*i/N;p=knot(t);tangent=(knot(t+.001)-knot(t-.001)).normalized();n=tangent.cross(Vector((0,0,1))).normalized();b=tangent.cross(n)
        for j in range(K):
            a=2*pi*j/K;v.append(p+(.21+.045*cos(6*t))*(cos(a)*n+sin(a)*b))
    for i in range(N):
        for j in range(K):f.append((i*K+j,((i+1)%N)*K+j,((i+1)%N)*K+(j+1)%K,i*K+(j+1)%K))
    mesh('Trefoil tubular surface',v,f,M['silver'],True)
    for j in range(0,K,4):curve('Surface coordinate',[v[i*K+j] for i in range(N)],.009,M['white'],True)
    for k in range(3):
        curve('Reference orbit',[(3.15*cos(t*pi/100),3.15*sin(t*pi/100),.24+k*.035) for t in range(200)],.012,M['gold'] if k==1 else M['black'],True)
    cube('Plinth',(0,0,-.05),(6.8,6.8,.16),M['black'],.06)
def knowledge(data):
    signals,repos=data; n=max(1,len(repos));anchors={}
    for i,r in enumerate(repos):
        a=2*pi*i/n; p=(2.6*cos(a),2.6*sin(a),.42);anchors[r]=p
        ball(r,p,.15,M['silver']);label('R'+str(i+1),(p[0],p[1],.1),.21,M['ink'])
    for i,s in enumerate(signals):
        members=[anchors[r] for r in s['repositories'] if r in anchors]
        if not members:continue
        center=sum((Vector(p) for p in members),Vector())/len(members)
        a=i*2.399963; radius=.35+.24*sqrt(i+1);p=(center.x*.56+radius*cos(a),center.y*.56+radius*sin(a),1.0+.32*log1p(s['score']))
        ball(s['slug'],p,.12+.035*sqrt(len(members)),M['gold'] if len(members)>1 else M['blue'])
        label('K'+str(i+1),(p[0],p[1],p[2]+.23),.17,M['ink'])
        for r in members:curve('Observed membership',arc(r,p,.12),.014,M['silver'])
    for r in (1.0,2.6,3.3):curve('Reference circle',[(r*cos(i*pi/90),r*sin(i*pi/90),0) for i in range(180)],.009,M['black'],True)
def systems(data):
    repos,nodes=data; by={x['id']:x for x in nodes};cols=max(1,math.ceil(sqrt(len(repos)*1.65)));rows=math.ceil(len(repos)/cols)
    languages=sorted({r.get('language','') for r in repos});colors=[M['silver'],M['blue'],M['gold'],M['white']]
    for i,r in enumerate(repos):
        x=(i%cols-(cols-1)/2)*2.0;y=((rows-1)/2-i//cols)*2.0
        cube('Foundation '+r['name'],(x,y,.06),(1.65,1.65,.12),M['black'],.045)
        tech=by.get(r['name'],{}).get('technologies',[]);n=max(1,len(tech));m=colors[languages.index(r.get('language',''))%len(colors)]
        for j in range(n):
            z=.24+j*.23;cube('Technology '+(tech[j] if tech else r['name']),(x,y,z),(1.36-j*.32/max(n,1),1.32-j*.22/max(n,1),.19),m,.025)
        cube('Core',(x,y,.37+n*.23),(.52,.52,.22),M['white'])
        label('R'+str(i+1),(x,y-.87,.25),.3,M['ink'])
def relations(data):
    n=max(1,len(data));center=(0,0,.55);ball('Contributor',center,.36,M['gold'])
    for i,r in enumerate(data):
        a=i*2*pi/n;p=(3.1*cos(a),3.1*sin(a),.4+.16*log1p(r['total']))
        ball(r['repository'],p,.16,M['silver']);label(i+1,(p[0],p[1],p[2]+.35),.22,M['ink'])
        for j,(key,m) in enumerate([('commits',M['silver']),('pullRequests',M['blue']),('reviews',M['gold'])]):
            v=r.get(key,0)
            if v:curve(key,arc(center,p,.5+j*.28),.018*sqrt(v),m)
    curve('Connection boundary',[(3.55*cos(i*pi/100),3.55*sin(i*pi/100),0) for i in range(200)],.012,M['black'],True)
def evolution(data):
    if not data:return
    # All dates retain calendar order. Height is log(1 + observed daily count).
    maxn=max(int(v) for _,v in data);scale=2.25/max(log1p(maxn),1)
    import datetime
    start=datetime.date.fromisoformat(data[0][0]);offset=(start.weekday()+1)%7
    # One mesh per material; avoid creating hundreds of Blender objects.
    buckets={0:([],[]),1:([],[]),2:([],[])}
    for i,(date,n) in enumerate(data):
        index=i+offset;x=index//7*.28;y=(6-index%7)*.36;h=.035+scale*log1p(n)
        key=0 if not n else (2 if n==maxn else 1);vs,fs=buckets[key];k=len(vs)
        vs.extend([(x+dx,y+dy,z) for z in (0,h) for dx,dy in [(-.12,-.15),(.12,-.15),(.12,.15),(-.12,.15)]])
        fs.extend(tuple(k+q for q in face) for face in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    for key,(vs,fs) in buckets.items():
        if vs:mesh('Daily contribution columns',vs,fs,[M['black'],M['silver'],M['gold']][key])
    cube('Calendar base',((len(data)+offset)//7*.14,1.08,-.1),((len(data)+offset)//7*.28+.4,2.6,.12),M['black'],.035)
repos=D['repositories']['source'];nodes=D['platform']['projectGraph']['nodes']
selected=set(D['visualModel']['selection']['researchSignals']);signals=[{k:s[k] for k in ('slug','score','repositories')} for s in D['researchSignals'] if s['slug'] in selected]
collab=[{k:r[k] for k in ('repository','commits','pullRequests','reviews','total')} for r in D['contributions']['collaboration']['repositories']]
projects=[{'name':r['name'],'language':r['language']} for r in repos]
jobs={'identity':(identity,{},(8,-10,7)), 'knowledge':(knowledge,[signals,[r['name'] for r in repos]],(7,-10,9)),
      'systems':(systems,[projects,[{'id':n['id'],'technologies':n['technologies']} for n in nodes]],(8,-12,9)),
      'relations':(relations,collab,(6,-9,10)), 'evolution':(evolution,D['contributions']['current']['days'],(2,-12,8))}
if PLAN:
    changed=any(previous.get(k)!=digest(d) or any(not (OUT/f'{k}-{t}.png').is_file() for t in ('light','dark')) for k,(_,d,_) in jobs.items())
    print(str(changed).lower())
    sys.exit(0)
import bpy
from mathutils import Vector
for key,(fn,data,view) in jobs.items():
    h=digest(data);result[key]=h
    files=[OUT/f'{key}-{theme}.png' for theme in ('light','dark')]
    if previous.get(key)==h and all(p.exists() for p in files):continue
    for theme,file in zip(('light','dark'),files):
        begin(theme=='dark');fn(data);finish(file,view)
    print('ATELIER',key,h,flush=True)
CACHE.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
