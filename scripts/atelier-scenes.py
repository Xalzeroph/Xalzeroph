"""Structural Atelier: native 3D scenes from the public profile snapshot."""
import math, json, hashlib, sys, ast
from pathlib import Path
from math import sin, cos, pi, sqrt, log1p
ORBIT_PLAN='--hero-orbit-plan' in sys.argv
PLAN='--plan' in sys.argv or ORBIT_PLAN
ORBIT='--hero-orbit' in sys.argv
ROOT=Path(sys.argv[-1] if PLAN else sys.argv[sys.argv.index('--')+1]).resolve()
D=json.loads((ROOT/'profile-data.json').read_text(encoding='utf-8'))
OUT=ROOT/'assets'/'atelier'; OUT.mkdir(parents=True,exist_ok=True)
CACHE=OUT/'scene-hashes.json'
previous=json.loads(CACHE.read_text()) if CACHE.exists() else {}
result={}
source=Path(__file__).read_text(encoding='utf-8')
module=ast.parse(source)
definitions={n.name:n for n in module.body if isinstance(n,ast.FunctionDef)}
def digest(fn,data,view):
    pending=[fn.__name__,'begin','finish','export_spatial']
    used={}
    while pending:
        name=pending.pop()
        if name in used:continue
        node=definitions[name]
        used[name]=ast.get_source_segment(source,node)
        pending.extend(n.id for n in ast.walk(node) if isinstance(n,ast.Name) and n.id in definitions and n.id not in used)
    return hashlib.sha256(json.dumps([used,data,view],sort_keys=True,ensure_ascii=False).encode()).hexdigest()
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
def export_spatial(filename,anchors,low,high):
    # Export the exact evaluated scene, including modifier geometry, for the browser.
    import gzip,struct
    import numpy as np
    if filename.stem.rsplit('-',1)[0] not in {'works','theory'}:return
    meta={'anchors':anchors,'low':[float(low.x),float(low.z),float(low.y)],'high':[float(high.x),float(high.z),float(high.y)]}
    header=json.dumps(meta,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    deps=bpy.context.evaluated_depsgraph_get()
    def srgb(v):return 12.92*v if v<=.0031308 else 1.055*v**(1/2.4)-.055
    with filename.with_suffix('.mesh.gz').open('wb') as raw, gzip.GzipFile(filename='',fileobj=raw,mode='wb',compresslevel=6,mtime=0) as out:
        out.write(struct.pack('<I',len(header)));out.write(header)
        for obj in S.objects:
            if obj.type not in {'MESH','CURVE'}:continue
            evaluated=obj.evaluated_get(deps)
            geo=evaluated.to_mesh()
            try:
                geo.calc_loop_triangles()
                n=len(geo.loop_triangles)
                if not n:continue
                verts=np.empty(len(geo.vertices)*3,dtype=np.float32);geo.vertices.foreach_get('co',verts)
                normals=np.empty(len(geo.corner_normals)*3,dtype=np.float32);geo.corner_normals.foreach_get('vector',normals)
                indices=np.empty(n*3,dtype=np.int32);geo.loop_triangles.foreach_get('vertices',indices)
                loops=np.empty(n*3,dtype=np.int32);geo.loop_triangles.foreach_get('loops',loops)
                materials=np.empty(n,dtype=np.int32);geo.loop_triangles.foreach_get('material_index',materials)
                matrix=np.array(evaluated.matrix_world,dtype=np.float32)
                pos=verts.reshape(-1,3)[indices]@matrix[:3,:3].T+matrix[:3,3]
                norm=normals.reshape(-1,3)[loops]@np.linalg.inv(matrix[:3,:3])
                norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-12)
                palette=[]
                for material in geo.materials:
                    node=material.node_tree.nodes.get('Principled BSDF') if material and material.use_nodes else None
                    rgba=node.inputs['Base Color'].default_value if node else (.5,.5,.5,1)
                    palette.append([srgb(float(v)) for v in rgba[:3]])
                if not palette:palette=[(.6,.6,.6)]
                colors=np.array(palette,dtype=np.float32)[np.repeat(materials,3)]
                result=np.empty((n*3,9),dtype='<f4')
                result[:,:3]=pos[:,[0,2,1]]
                result[:,3:6]=norm[:,[0,2,1]]
                result[:,6:]=colors
                out.write(result.tobytes())
            finally:evaluated.to_mesh_clear()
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
    coordinates={};spatial_anchors={}
    for o in labels:
        v=world_to_camera_view(S,cam,o.location)
        coordinates[o.data.body]=[round(v.x,6),round(1-v.y,6)]
        spatial_anchors[o.data.body]=[float(o.location.x),float(o.location.z),float(o.location.y)]
        bpy.data.objects.remove(o,do_unlink=True)
    return_data=coordinates
    export_spatial(filename,spatial_anchors,low,high)
    for name,p,energy,size in [('Key',(-5,-4,10),2100,5),('Fill',(7,-2,5),1250,7),('Rim',(1,7,8),2800,4)]:
        bpy.ops.object.light_add(type='AREA',location=center+Vector(p));l=bpy.context.object;l.name=name;l.data.energy=energy;l.data.shape='DISK';l.data.size=size;aim(l,center)
    S.render.filepath=str(filename);bpy.ops.render.render(write_still=True)
    return return_data
def ring(name,p,r,material,tilt=0):
    x,y,z=p
    curve(name,[(x+r*cos(i*pi/48),y+r*sin(i*pi/48)*cos(tilt),z+r*sin(i*pi/48)*sin(tilt)) for i in range(96)],.012,material,True)
def works(data):
    """A single articulated portfolio atlas, category sectors and measured modules."""
    from collections import defaultdict
    groups=defaultdict(list)
    for item in data['items']:groups[item['kind']].append(item)
    palette={'publication':'violet','original':'jade','forked':'slate','infrastructure':'olive','project':'jade','model':'slate','dataset':'copper','space':'rose','writing':'olive'}
    adjacency=defaultdict(list)
    strength=defaultdict(float)
    for edge in data['edges']:
        a,b,w=edge['source'],edge['target'],float(edge['weight'])
        adjacency[a].append((w,b));adjacency[b].append((w,a))
        strength[a]+=w;strength[b]+=w
    def ordered_group(items):
        lookup={v['title']:v for v in items};seen=set();result=[]
        for root in sorted(lookup,key=lambda n:(-strength[n],n)):
            stack=[root]
            while stack:
                n=stack.pop()
                if n in seen or n not in lookup:continue
                seen.add(n);result.append(lookup[n])
                stack.extend(b for _,b in sorted(adjacency[n],key=lambda v:(v[0],v[1])) if b not in seen)
        return result
    ordered=[(k,ordered_group(v)) for k,v in sorted(groups.items())]
    count=max(1,len(data['items']));positions={}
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
            positions[item['title']]=(x,y,z+.34)
            # Category-specific geometry on a common coordinate frame.
            o=cube(item['title'],(x,y,z),(.64,.48,.16),M['silver'],.035);o.rotation_euler.z=a
            if k=='dataset':
                for layer in range(3):
                    bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=.22,depth=.055,location=(x,y,z+.13+.085*layer))
                    bpy.context.object.data.materials.append(mat)
            elif k=='model':
                vs=[(x+.21*cos(q*pi/3),y+.21*sin(q*pi/3),z+.28) for q in range(6)]
                for q,pt in enumerate(vs):
                    ball('Model node',pt,.065,mat)
                    curve('Model edge',[pt,vs[(q+1)%6]],.016,M['white'])
                ball('Model core',(x,y,z+.28),.09,mat)
            elif k=='publication' or k=='writing':
                for layer in range(3):
                    o=cube('Paper folio',(x,y,z+.12+layer*.035),(.40,.30,.025),mat if layer==2 else M['white'],.009);o.rotation_euler.z=a+.08*layer
            elif k=='forked':
                for sign in (-1,1):
                    pt=(x+sign*.17*v[0],y+sign*.17*v[1],z+.25)
                    ball('Fork branch',pt,.07,mat);curve('Fork edge',[(x,y,z+.12),pt],.025,mat)
            else:
                cap=cube('Colored work surface',(x,y,z+.13),(.50,.37,.08),mat,.026);cap.rotation_euler.z=a
                if k=='infrastructure':
                    for j2 in range(3):
                        q=(j2-1)*.13;ball('Infrastructure node',(x+q*v[0],y+q*v[1],z+.23),.055,mat)
                else:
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
    # Similarity edges are measured by the public graph; they are undirected,
    # not claims about software dependencies. Curves are lifted above the coordinate plane.
    for edge in data['edges']:
        a,b=positions.get(edge['source']),positions.get(edge['target'])
        if a is None or b is None:continue
        weight=float(edge['weight'])
        curve('Observed similarity',arc(a,b,.25+.9*weight),.018+.050*weight,M['jade'])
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

def theory(data):
    # All concepts inhabit one spatial structure with an explicit conceptual progression.
    S.render.resolution_y=860
    palette=['violet','slate','jade','copper']
    orders={'mathematics':(0,1,2,3),'science':(2,3,0,1),'engineering':(1,2,3,0)}
    def path(name,points,m,r=.023,closed=False):
        curve(name,points,r,m,closed)
    def glyph(tier,j,x,z,m):
        def p(a,b,c):return (x+a,b,z+c)
        def wire(name,points,r=.023,closed=False):path(name,[p(*v) for v in points],m,r,closed)
        def dot(name,a,b,c,r=.075):ball(name,p(a,b,c),r,m)
        def block(name,a,b,c,dim,mat=None):cube(name,p(a,b,c),dim,mat or m,.025)
        def orbit(name,rx,ry,z,shift=0):wire(name,[(rx*cos(t*pi/48),ry*sin(t*pi/48),z+shift*sin(t*pi/48)) for t in range(96)],.018,True)
        if tier=='mathematics':
            if j==0:
                vs=[(.70*cos(k*pi/3),.70*sin(k*pi/3),.48) for k in range(6)]
                for k,v in enumerate(vs):
                    dot('Group element',*v)
                    wire('Generator',[v,vs[(k+1)%6]])
                    if k<3:wire('Involution',[v,vs[k+3]],.014)
            elif j==1:
                n=22;vs=[p(a/11-.95,b/11-.95,.18+.54*sin((a/11-.95)*2.5)*cos((b/11-.95)*2.5)+.55) for a in range(n) for b in range(n)]
                fs=[(a*n+b,(a+1)*n+b,(a+1)*n+b+1,a*n+b+1) for a in range(n-1) for b in range(n-1)]
                mesh('Continuous scalar field',vs,fs,m,True)
                for k in range(0,n,4):
                    path('Coordinate line',[vs[k*n+b] for b in range(n)],M['silver'],.012)
                    path('Coordinate line',[vs[a*n+k] for a in range(n)],M['silver'],.012)
            elif j==2:
                n=48;q=20
                vs=[p((.58+.22*cos(2*pi*b/q))*cos(2*pi*a/n),(.58+.22*cos(2*pi*b/q))*sin(2*pi*a/n),.48+.22*sin(2*pi*b/q)) for a in range(n) for b in range(q)]
                fs=[(a*q+b,((a+1)%n)*q+b,((a+1)%n)*q+(b+1)%q,a*q+(b+1)%q) for a in range(n) for b in range(q)]
                mesh('Embedded torus',vs,fs,m,True)
                for b in (0,5,10,15):path('Coordinate circle',[vs[a*q+b] for a in range(n)],M['silver'],.012,True)
            else:
                for k in range(-4,5):
                    a=k*.19;h=.92*math.exp(-a*a/.28)
                    block('Probability mass',a,0,h/2,(.15,.42,h))
                wire('Density',[(a/50-.95,-.30,.92*math.exp(-(a/50-.95)**2/.28)) for a in range(96)],.033)
        elif tier=='science':
            if j==0:
                for sign in (-1,1):
                    wire('Phase trajectory',[(.75*sin(t*.075),.52*sin(t*.15),.58+.42*cos(t*.075)+sign*.06) for t in range(170)],.024)
                dot('State',0,0,1,.10)
            elif j==1:
                for k in range(7):
                    a=(k-3)*.23
                    block('Symbol',a,.15,.20+(.23 if k%3 else .0),(.15,.32,.34))
                wire('Signal',[(a/65-.75,-.45,.50+.26*sin(a*.27)) for a in range(100)],.025)
            elif j==2:
                vs=[(-.72,-.25,.25),(-.72,.24,.7),(0,0,.45),(0,.36,.95),(.72,-.20,.28),(.72,.25,.72)]
                for a,b in [(0,2),(1,2),(1,3),(2,4),(2,5),(3,5)]:wire('Computation edge',[vs[a],vs[b]])
                for v in vs:dot('Compute node',*v,.09)
            else:
                for a,b in [(-.58,-.36),(.58,-.36),(.58,.36),(-.58,.36)]:block('Control stage',a,b,.42,(.30,.26,.24))
                wire('Closed feedback',[(-.58,-.36,.42),(.58,-.36,.42),(.58,.36,.42),(-.58,.36,.42)],.033,True)
                wire('Reference',[(-.9,-.36,.42),(-.58,-.36,.42)],.022)
        else:
            if j==0:
                block('Agent body',0,0,.42,(.64,.54,.65))
                block('Sensor head',0,0,.83,(.48,.44,.28),M['silver'])
                for sign in (-1,1):
                    dot('Sensor',sign*.17,-.24,.85,.09)
                    wire('Observation ray',[(sign*.17,-.24,.85),(sign*.64,-.70,.98)],.015)
                    block('Actuator',sign*.42,0,.25,(.15,.47,.22))
                orbit('Embodied action envelope',.79,.65,.13)
            elif j==1:
                block('Antenna base',0,0,.10,(.55,.55,.14),M['silver'])
                for k in range(4):
                    a=(k-1.5)*.25;block('Radiating element',a,0,.46,(.09,.12,.70))
                for k in range(1,4):
                    wire('Wavefront',[(k*.23*cos(t*pi/48),-.04,k*.23*sin(t*pi/48)+.72) for t in range(49)],.018)
            elif j==2:
                block('Circuit substrate',0,0,.13,(1.62,1.05,.16),M['silver'])
                block('Integrated circuit',0,0,.29,(.52,.46,.17))
                for k in range(4):
                    a=(k-1.5)*.11
                    for sign in (-1,1):
                        wire('Copper trace',[(sign*.26,a,.23),(sign*.51,a,.23),(sign*.66,a*1.7,.23)],.018)
                        block('Terminal',sign*.68,a*1.7,.25,(.09,.08,.035),M['highlight'])
            else:
                for k in range(3):
                    block('Software layer',0,0,.23+k*.28,(1.24,.76,.13),m if k==1 else M['silver'])
                    for a in (-.36,0,.36):block('Module',a,-.11,.33+k*.28,(.21,.28,.06),m)
                for a in (-.48,.48):wire('Interface',[ (a,-.37,.23),(a,-.37,.82)],.018)
        label('theory:'+tier+':'+str(j),p(0,-.83,-.25),.1,M['ink'])
    tiers=('mathematics','science','engineering')
    step=2.50
    # An expanding coordinate fan: algebra, analysis, geometry and probability
    # share a common abstract space, not four asserted one-to-one causal chains.
    widths=(1.86,2.13,2.38)
    for i,tier in enumerate(tiers):
        z=i*step
        width=widths[i]
        for j,k in enumerate(orders[tier]):
            x=(j-1.5)*width
            glyph(tier,j,x,z,M[palette[k]])
            # Local coordinate halo, not a pedestal. Leave front labels unobstructed.
            ring('Local conceptual domain',(x,0,z-.07),.81,M['black'])
            ball('Domain coordinate',(x,.83,z-.07),.045,M['highlight'])
        points=[(width*(q/50*3.7-1.85),.87+.14*sin(q*pi/50),z-.07) for q in range(51)]
        curve('Common level coordinate',points,.022,M['silver'])
        if i<len(tiers)-1:
            # A smooth manifold joins entire levels. No individual discipline
            # is asserted to exclusively determine the next one.
            for k in range(7):
                a=(k-3)/3
                pts=[]
                for q in range(65):
                    u=q/64;v=u*u*(3-2*u)
                    spread=(1-v)*width+v*widths[i+1]
                    pts.append((1.64*a*spread,.96+.56*sin(pi*u)*(1-a*a),z+step*u-.07))
                curve('Conceptual abstraction trajectory',pts,.012 if k%2 else .021,M['slate'] if k%2 else M['highlight'])
            for k in range(3):
                u=(k+1)/4;v=u*u*(3-2*u);spread=(1-v)*width+v*widths[i+1]
                curve('Manifold coordinate',[(1.64*(q/32-1)*spread,.96+.56*sin(pi*u)*(1-(q/32-1)**2),z+step*u-.07) for q in range(65)],.009,M['silver'])



def hero_art(data):
    """One open spiral manifold, with matter and fabricated relations on its surface."""
    import random
    S.render.resolution_x=1440
    S.render.resolution_y=640
    S.render.image_settings.compression=90
    S.cycles.samples=64
    S.cycles.adaptive_threshold=.025
    S.view_settings.exposure=-.9
    surface=mat('Nebular mineral glass','#365877',.46,.28)
    p=surface.node_tree.nodes.get('Principled BSDF')
    p.inputs['Transmission Weight'].default_value=.22
    p.inputs['Coat Weight'].default_value=.3
    nodes=surface.node_tree.nodes
    links=surface.node_tree.links
    uv=nodes.new('ShaderNodeTexCoord')
    tex=nodes.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=4.6;tex.inputs['Detail'].default_value=4
    links.new(uv.outputs['Generated'],tex.inputs['Vector'])
    ramp=nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position=.15
    ramp.color_ramp.elements[0].color=(*color('#172B49'),1)
    ramp.color_ramp.elements[1].position=.85
    ramp.color_ramp.elements[1].color=(*color('#64889B'),1)
    e=ramp.color_ramp.elements.new(.46);e.color=(*color('#414568'),1)
    links.new(tex.outputs['Fac'],ramp.inputs[0]);links.new(ramp.outputs['Color'],p.inputs['Base Color'])
    satin=mat('Blue titanium','#658BAB',.66,.32)
    copper=mat('Muted rose gold','#B39782',.64,.32)
    ink=mat('Deep sapphire','#314E6B',.5,.29)
    star=mat('Subdued starlight','#6DA7D2',.1,.4)
    sp=star.node_tree.nodes.get('Principled BSDF')
    sp.inputs['Emission Color'].default_value=(*color('#7CB4E4'),1)
    sp.inputs['Emission Strength'].default_value=.7
    # A single connected, continuously varying surface. The entire object shares
    # the same parameters, rather than assigning a separate spatial region to each idea.
    turns=2.35; extent=2*pi*turns
    def point(t,u):
        a=extent*t+.40
        r=.32+3.90*t**1.05
        width=.46*(sin(pi*t)**.5)+.035
        r+=width*u*cos(.7*a+.25)
        z=.16*sin(a)+.56*sin(.55*a)+width*u*sin(.7*a+.25)
        z+=.12*u*u*sin(2*a)
        return (1.40*r*cos(a),.80*r*sin(a),z)
    n=360; m=24
    vs=[point(i/n,2*j/m-1) for i in range(n+1) for j in range(m+1)]
    fs=[(i*(m+1)+j,(i+1)*(m+1)+j,(i+1)*(m+1)+j+1,i*(m+1)+j+1) for i in range(n) for j in range(m)]
    o=mesh('One continuous spiral manifold',vs,fs,surface,True)
    mod=o.modifiers.new('Optical shell thickness','SOLIDIFY');mod.thickness=.025
    # Fine etched lines follow the material coordinates; no separate wire bundle.
    def lifted(t,u,h=.030):
        x,y,z=point(t,u);return (x,y,z+h)
    for j in range(9):
        u=(j-4)/4
        curve('Embedded longitudinal coordinate', [lifted(i/n,u) for i in range(n+1)],.009 if j%4 else .015,satin if j%4 else copper)
    for j in range(4,70):
        t=j/74
        # Alternating cross-connections on the very same surface.
        if j%4==0:
            curve('Etched transverse coordinate',[lifted(t,k/16-1) for k in range(33)],.008,satin)
        else:
            u=-.75+.5*(j%3)
            curve('Precision branching trace',[lifted(t,u),lifted(t+.005,u),lifted(t+.005,u+.42),lifted(t+.012,u+.42)],.010,copper if j%5==0 else ink)
    # Matter and precision contacts are instances of the common surface coordinates.
    rng=random.Random(77)
    verts=[];faces=[];indices=[]
    for i in range(1050):
        t=rng.uniform(.025,.995);u=rng.uniform(-1.8,1.8)
        x,y,z=point(t,u)
        if i<850:
            x+=rng.gauss(0,.11);y+=rng.gauss(0,.12);z+=rng.gauss(0,.11)
            r=rng.uniform(.009,.026);mat_index=0
        else:
            u=rng.choice([-.75,-.25,.25,.75]);x,y,z=lifted(t,u,.05)
            r=rng.uniform(.020,.037);mat_index=1
        q=len(verts)
        verts.extend([(x+r,y,z),(x-r,y,z),(x,y+r,z),(x,y-r,z),(x,y,z+r),(x,y,z-r)])
        faces.extend(tuple(q+k for k in f) for f in ((0,2,4),(2,1,4),(1,3,4),(3,0,4),(2,0,5),(1,2,5),(3,1,5),(0,3,5)))
        indices.extend([mat_index]*8)
    o=mesh('Matter and fabricated contacts on the common manifold',verts,faces,star,True)
    o.data.materials.append(copper)
    for f,idx in zip(o.data.polygons,indices):f.material_index=idx

jobs={'works':(works,{'items':[{'kind':v.get('repositoryClass',v['kind']) if v['kind']=='project' else v['kind'],'title':v['title']} for v in D['platform']['works']['items']], 'edges':D['platform']['projectGraph']['edges']},(3,-8,10)),
      'composition':(composition,[{'name':v['name'],'percent':v['percent']} for v in D['languages']],(3,-7,10))}
jobs['theory']=(theory,{'tiers':['mathematics','science','engineering']},(0,-10,2.8))
jobs['hero-art']=(hero_art,{'concept':'one open spiral manifold'},(0,-5.5,10))
def outputs(key):
    return [OUT/f'{key}-{theme}.png' for theme in ('light','dark')]
def spatial_outputs(key):
    return [p.with_suffix('.mesh.gz') for p in outputs(key)] if key in {'works','theory'} else []
def anchorfile(key):
    return OUT/f'{key}-anchors.json'
def hero_orbit(data):
    import os
    from mathutils import Matrix
    directory=Path(os.environ['PROFILE_HERO_ORBIT_DIR']);directory.mkdir(parents=True,exist_ok=True)
    begin(True);hero_art(data)
    # Preserve the authored manifold, but give its rotating representation
    # real section thickness and rounded edges instead of a thin glass sheet.
    shell=next(o for o in S.objects if o.type=='MESH' and any(m.type=='SOLIDIFY' for m in o.modifiers))
    solid=next(m for m in shell.modifiers if m.type=='SOLIDIFY')
    solid.thickness*=3.8;solid.offset=-1
    bevel=shell.modifiers.new('Rounded mineral edge','BEVEL')
    bevel.width=solid.thickness*.19;bevel.segments=3
    surface=shell.data.materials[0].node_tree.nodes.get('Principled BSDF')
    surface.inputs['Transmission Weight'].default_value=.07
    surface.inputs['Metallic'].default_value=.34
    surface.inputs['Roughness'].default_value=.32
    S.view_settings.exposure=-.65
    objects=[o for o in S.objects if o.type in {'MESH','CURVE'}]
    bpy.context.view_layer.update()
    points=[o.matrix_world@Vector(v) for o in objects for v in o.bound_box]
    low=Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high=Vector(tuple(max(p[i] for p in points) for i in range(3)))
    center=(low+high)*.5
    S.render.resolution_x=448;S.render.resolution_y=256
    S.cycles.samples=32;S.cycles.adaptive_threshold=.035
    S.cycles.seed=19;S.cycles.use_animated_seed=False
    S.world.node_tree.nodes["Background"].inputs[1].default_value=.40
    S.render.use_persistent_data=True
    prefs=bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX','CUDA'):
        try:
            prefs.compute_device_type=backend;prefs.get_devices()
            gpu=[d for d in prefs.devices if d.type==backend]
            if gpu:
                for d in prefs.devices:d.use=d in gpu
                S.cycles.device='GPU';break
        except Exception:continue
    finish(directory/'initial.png',(0,-8,8.5))
    # Fixed orthographic view, stationary studio lights; rotate the original
    # geometry about its world-space vertical axis. Same camera for every frame.
    inv=S.camera.rotation_euler.to_quaternion().inverted()
    aspect=S.render.resolution_x/S.render.resolution_y
    # Exact conservative full-yaw envelope, not a projected bounding sphere.
    # Keep the original orthographic camera angle and fixed studio lighting.
    axis_x=inv@Vector((1,0,0));axis_y=inv@Vector((0,1,0));axis_z=inv@Vector((0,0,1))
    extent=[(math.hypot(p.x-center.x,p.y-center.y),p.z-center.z) for p in points]
    hx=max(a*math.hypot(axis_x.x,axis_y.x)+abs(b*axis_z.x) for a,b in extent)
    hy=max(a*math.hypot(axis_x.y,axis_y.y)+abs(b*axis_z.y) for a,b in extent)
    S.camera.data.ortho_scale=2*max(hx,aspect*hy)*1.055
    # A directional studio key and a quieter fill preserve volume as it turns.
    for light in (o for o in S.objects if o.type=='LIGHT'):
        if light.name=='Key':light.data.energy*=1.22;light.data.size*=.78
        elif light.name=='Fill':light.data.energy*=.55
        elif light.name=='Rim':light.data.energy*=.82
    matrices=[o.matrix_world.copy() for o in objects]
    count=360
    for i in range(count):
        filename=directory/f'{i:03d}.png'
        if filename.exists():continue
        R=Matrix.Translation(center)@Matrix.Rotation(2*pi*i/count,4,'Z')@Matrix.Translation(-center)
        for o,m in zip(objects,matrices):o.matrix_world=R@m
        S.render.filepath=str(filename);bpy.ops.render.render(write_still=True)
        print('HERO_ORBIT',i+1,count,flush=True)
    (directory/'scene.json').write_text(json.dumps({'frames':count,'width':448,'height':256,'duration':48,'axis':'world-Z','scene':digest(hero_orbit,data,jobs['hero-art'][2])}),encoding='utf-8')
if ORBIT_PLAN:
    motion=ROOT/'assets'/'hero-motion'
    manifest=motion/'manifest.json'
    expected=digest(hero_orbit,jobs['hero-art'][1],jobs['hero-art'][2])
    changed=not (motion/'orbit.webp').is_file() or not manifest.is_file()
    if not changed:changed=json.loads(manifest.read_text(encoding='utf-8')).get('scene')!=expected
    print(str(changed).lower())
    sys.exit(0)
if PLAN:
    changed=any(previous.get(k)!=digest(fn,d,view) or any(not p.is_file() for p in outputs(k)+spatial_outputs(k)) or not anchorfile(k).is_file() for k,(fn,d,view) in jobs.items())
    print(str(changed).lower())
    sys.exit(0)
import bpy
from mathutils import Vector
if ORBIT:
    hero_orbit(jobs['hero-art'][1])
    sys.exit(0)
for key,(fn,data,view) in jobs.items():
    h=digest(fn,data,view);result[key]=h
    files=outputs(key)
    if previous.get(key)==h and all(p.exists() for p in files+spatial_outputs(key)) and anchorfile(key).exists():continue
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
