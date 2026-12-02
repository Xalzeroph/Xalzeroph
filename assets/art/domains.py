"""Additional structural motifs, using the same materials and lighting as the hero."""
import bpy, math, sys
from pathlib import Path
from mathutils import Vector
from math import sin,cos,pi
out=Path(sys.argv[sys.argv.index('--')+1])
bpy.ops.wm.open_mainfile(filepath=str(out/'structure.blend'))
s=bpy.context.scene
cam=s.camera
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def curve(name,pts,r,m,closed=False):
 c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=3
 p=c.splines.new('POLY');p.points.add(len(pts)-1)
 for q,v in zip(p.points,pts):q.co=(*v,1)
 p.use_cyclic_u=closed;o=bpy.data.objects.new(name,c);s.collection.objects.link(o);o.data.materials.append(m);return o
def ball(name,loc,r,m):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=r,location=loc);o=bpy.context.object;o.name=name;o.data.materials.append(m)
 for p in o.data.polygons:p.use_smooth=True
 return o
ivory=bpy.data.materials['Porcelain'];graphite=bpy.data.materials['Graphite'];silver=bpy.data.materials['Brushed silver'];gold=bpy.data.materials['Champagne bronze'];blue=bpy.data.materials['Oxidized titanium']
for o in list(s.objects):
 if o.type not in {'LIGHT','CAMERA'}:bpy.data.objects.remove(o,do_unlink=True)
def surface(name,f,n,m):
 v=[f(i/n,j/m) for i in range(n+1) for j in range(m+1)]
 faces=[(i*(m+1)+j,(i+1)*(m+1)+j,(i+1)*(m+1)+j+1,i*(m+1)+j+1) for i in range(n) for j in range(m)]
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(v,[],faces);mesh.update();o=bpy.data.objects.new(name,mesh);s.collection.objects.link(o);o.data.materials.append(ivory)
 for p in mesh.polygons:p.use_smooth=True
 mod=o.modifiers.new('Surface thickness','SOLIDIFY');mod.thickness=.035;return o
def render(name,objects,eye,scale):
 cam.location=eye;aim(cam,(0,0,0));cam.data.ortho_scale=scale
 s.render.resolution_x=1000;s.render.resolution_y=720
 for theme,m in [('dark',ivory),('light',graphite)]:
  for o in objects:o.data.materials[0]=m
  s.render.filepath=str(out/(name+'-'+theme+'.png'));bpy.ops.render.render(write_still=True)
# Differential geometry: a helicoid with its parameter lines.
def helicoid(u,v):
 t=(u-.5)*3*pi;r=(v-.5)*3.8;return (r*cos(t),r*sin(t),.27*t)
o=surface('Helicoid',helicoid,160,40)
for u in range(31):curve('Ruling',[helicoid(u/30,j/40) for j in range(41)],.009,silver)
for j in range(13):curve('Parameter curve',[helicoid(i/160,j/12) for i in range(161)],.009,gold if j==6 else silver)
render('manifold',[o],(6,-9,5),5.7)
for q in list(s.objects):
 if q.type not in {'LIGHT','CAMERA'}:bpy.data.objects.remove(q,do_unlink=True)
# A spatial construction graph, a geometric illustration rather than repository statistics.
nodes={};solids=[]
for k in range(3):
 for i in range(3):
  for j in range(3):
   p=Vector(((i-1)*.90,(j-1)*.90,(k-1)*.90))
   nodes[(i,j,k)]=p
   bpy.ops.mesh.primitive_cube_add(size=.32,location=p);q=bpy.context.object;q.name='Lattice element';q.data.materials.append(ivory);solids.append(q)
   mod=q.modifiers.new('Machined edge','BEVEL');mod.width=.038;mod.segments=3;q.modifiers.new('Normals','WEIGHTED_NORMAL')
for (i,j,k),p in nodes.items():
 for step in [(1,0,0),(0,1,0),(0,0,1)]:
  q=nodes.get((i+step[0],j+step[1],k+step[2]))
  if q is not None:curve('Edge',[p,q],.022,blue if step[2] else silver)
for i in range(3):
 p=nodes[(i,i,i)];ball('Selected node',p+Vector((.20,.20,.20)),.085,gold)
render('construction',solids,(7,-9,6),4.8)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'construction.blend'))
