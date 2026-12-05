import bpy, math, sys, random
from pathlib import Path
from mathutils import Vector
from math import sin, cos, pi
out=Path(sys.argv[sys.argv.index('--')+1]); out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
s=bpy.context.scene
def mat(name,c,metal=0,rough=.35,emit=0):
 m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 p.inputs['Emission Color'].default_value=(*c,1);p.inputs['Emission Strength'].default_value=emit
 return m
ivory=mat('Porcelain',(.83,.85,.86),.16,.24)
graphite=mat('Graphite',(.032,.037,.041),.52,.24)
steel=mat('Brushed silver',(.44,.49,.52),.72,.28)
gold=mat('Champagne bronze',(.65,.39,.17),.58,.25)
blue=mat('Oxidized titanium',(.15,.34,.40),.5,.28)
def curve(name,pts,r,m,closed=False):
 c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.resolution_u=12;c.bevel_depth=r;c.bevel_resolution=3
 sp=c.splines.new('POLY');sp.points.add(len(pts)-1)
 for p,v in zip(sp.points,pts):p.co=(*v,1)
 sp.use_cyclic_u=closed
 o=bpy.data.objects.new(name,c);s.collection.objects.link(o);o.data.materials.append(m);return o
def ball(name,loc,r,m):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=r,location=loc);o=bpy.context.object;o.name=name;o.data.materials.append(m)
 for p in o.data.polygons:p.use_smooth=True
 return o
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
# A single (2,3) torus knot, a tubular surface and its coordinate lines.
def knot(t):
 return Vector(((1.58+.60*cos(3*t))*cos(2*t),(1.58+.60*cos(3*t))*sin(2*t),.60*sin(3*t)))
def frame(t):
 a=knot(t);v=(knot(t+.001)-knot(t-.001)).normalized()
 n=v.cross(Vector((0,0,1))).normalized();b=v.cross(n).normalized()
 return a,n,b
N=480;M=48;vs=[];faces=[]
for i in range(N):
 t=2*pi*i/N;a,n,b=frame(t);radius=.22+.065*cos(6*t)
 for j in range(M):
  u=2*pi*j/M;vs.append(a+radius*(cos(u)*n+sin(u)*b))
for i in range(N):
 for j in range(M):faces.append((i*M+j,((i+1)%N)*M+j,((i+1)%N)*M+(j+1)%M,i*M+(j+1)%M))
mesh=bpy.data.meshes.new('Tubular manifold');mesh.from_pydata(vs,[],faces);mesh.update()
o=bpy.data.objects.new('Trefoil manifold',mesh);s.collection.objects.link(o);o.data.materials.append(ivory)
for p in mesh.polygons:p.use_smooth=True
for j in range(12):
 u=2*pi*j/12;pts=[]
 for i in range(N):
  t=2*pi*i/N;a,n,b=frame(t);r=.225+.065*cos(6*t);pts.append(a+r*(cos(u)*n+sin(u)*b))
 curve('Longitude',pts,.006,steel,True)
for i in range(54):
 t=2*pi*i/54;a,n,b=frame(t);r=.226+.065*cos(6*t)
 curve('Cross section',[a+r*(cos(2*pi*j/48)*n+sin(2*pi*j/48)*b) for j in range(48)],.005,steel,True)
# Three orthogonal reference-plane orbits. Geometry, not simulated physical data.
for k in range(3):
 pts=[]
 for i in range(240):
  t=2*pi*i/240;r=2.78;v=[r*cos(t),r*sin(t),0]
  if k==1:v=[v[0],0,v[1]]
  if k==2:v=[0,v[0],v[1]]
  pts.append(v)
 curve('Reference orbit',pts,.011,gold if k==0 else steel,True)
 for i in range(0,240,30):
  ball('Sampling node',pts[i],.035 if i%60 else .061,gold if k==0 else blue)
# sparse cosmic field with a continuous spiral, not a busy particle wallpaper
rng=random.Random(29)
for k in range(3):
 pts=[]
 for j in range(145):
  t=j/144*3.0*pi;r=2.95+.075*t;u=t+2*pi*k/3
  pts.append((r*cos(u),r*sin(u),.11*sin(t*1.2)-.20))
 curve('Spiral field',pts,.006,steel)
 for j in range(4,145,7):
  v=Vector(pts[j]);v.x+=rng.uniform(-.09,.09);v.y+=rng.uniform(-.09,.09)
  ball('Field point',v,.013+rng.random()*.024,steel if j%4 else gold)
# An engineering lattice emerges at the lower right edge, joined by sparse relationships.
nodes=[]
for i in range(3):
 for j in range(3):
  loc=Vector((2.05+i*.33,-2.30+j*.33,-.70+.10*(i+j)));nodes.append(loc)
  bpy.ops.mesh.primitive_cube_add(size=.18,location=loc);q=bpy.context.object;q.name='Constructed system node';q.data.materials.append(graphite)
  mod=q.modifiers.new('Precision edge','BEVEL');mod.width=.018;mod.segments=3
  q.modifiers.new('Normals','WEIGHTED_NORMAL')
for i in range(3):
 for j in range(3):
  a=nodes[i*3+j]
  if i<2:curve('Lattice relation',[a,nodes[(i+1)*3+j]],.009,blue)
  if j<2:curve('Lattice relation',[a,nodes[i*3+j+1]],.009,blue)
bpy.ops.object.camera_add(location=(6,-9,7));cam=bpy.context.object;aim(cam,(0,0,0));cam.data.type='ORTHO';cam.data.ortho_scale=7.75;s.camera=cam
def area(name,loc,power,size,color):
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=name;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.data.color=color;aim(o,(0,0,0));return o
key=area('Large key',(-3,-5,8),1450,5,(1,.96,.91))
fill=area('Soft fill',(5,0,4),800,5,(.92,.96,1))
rim=area('Rim',(1,5,5),1750,4,(1,.96,.90))
s.world.use_nodes=True;s.world.node_tree.nodes.get('Background').inputs[0].default_value=(.22,.22,.22,1)
s.world.node_tree.nodes.get('Background').inputs[1].default_value=.6
s.render.engine='CYCLES';s.cycles.samples=40;s.cycles.use_denoising=True
s.render.resolution_x=1000;s.render.resolution_y=1000;s.render.resolution_percentage=100
s.render.film_transparent=True;s.render.image_settings.file_format='PNG';s.render.image_settings.color_mode='RGBA';s.view_settings.view_transform='AgX'
for theme,m in [('dark',ivory),('light',graphite)]:
 o.data.materials[0]=m
 s.render.filepath=str(out/('structure-'+theme+'.png'));bpy.ops.render.render(write_still=True)
o.data.materials[0]=ivory
bpy.ops.wm.save_as_mainfile(filepath=str(out/'structure.blend'))
