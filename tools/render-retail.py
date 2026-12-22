import bpy as b, math, os
from mathutils import Vector
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES';s.cycles.samples=26;s.cycles.use_denoising=False
s.render.resolution_x=760;s.render.resolution_y=590;s.render.resolution_percentage=100
s.world=b.data.worlds.new('Studio');s.world.color=(.23,.23,.23)
def mat(name,color,metal=0,rough=.42):
 m=b.data.materials.new(name);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
 return m
ink=mat('Charcoal',(.025,.026,.027),.3)
floor=mat('Grey sweep',(.63,.62,.59))
canvas=mat('Tobacco canvas',(.25,.105,.048),0,.8)
stitch=mat('Binding',(.37,.16,.07),0,.8)
blue=mat('Midnight blue',(.036,.104,.153),.45)
green=mat('Forest enamel',(.027,.15,.103),.35)
def texture(material, scale, strength, distance):
 nodes=material.node_tree.nodes;links=material.node_tree.links
 noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=scale;noise.inputs['Detail'].default_value=2.6
 bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=strength;bump.inputs['Distance'].default_value=distance
 links.new(noise.outputs['Fac'],bump.inputs['Height'])
 links.new(bump.outputs['Normal'],nodes.get('Principled BSDF').inputs['Normal'])
texture(canvas, 160, .36,.025);texture(stitch,135,.25,.022)
sand=mat('Sand canvas',(.49,.36,.21),0,.82);texture(sand,160,.30,.018)
navy=mat('Navy canvas',(.045,.074,.118),0,.83);texture(navy,160,.35,.02)
umber=mat('Warm tortoise acetate',(.22,.082,.037),.15,.2)
silver=mat('Brushed silver aluminium',(.57,.59,.61),.78,.22)
def finish(o,material,r):
 o.data.materials.append(material)
 if r:
  v=o.modifiers.new('Bevel','BEVEL');v.width=r;v.segments=5
  o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 return o
def box(loc,size,m,r=.04):
 b.ops.mesh.primitive_cube_add(size=1,location=loc)
 o=b.context.object;o.dimensions=size;b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 return finish(o,m,r)
def cyl(loc,r,d,m,tilt=0):
 b.ops.mesh.primitive_cylinder_add(vertices=64,radius=r,depth=d,location=loc,rotation=(tilt,0,0))
 return finish(b.context.object,m,.025)
def aim(o,t): o.rotation_euler=(Vector(t)-o.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add();cam=b.context.object;s.camera=cam;cam.data.type='ORTHO'
for pos,w,p in [((-3,-4,6),4,560),((3,1,5),3,680)]:
 b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;o.data.energy=p;o.data.size=w;aim(o,(0,0,0))
box((0,0,-.06),(100,100,.12),floor,0)
keep=set(s.objects)
def render(name,eye,target,scale,alt=None):
 cam.location=eye;cam.data.ortho_scale=scale;aim(cam,target)
 s.render.filepath=os.path.abspath('public/'+name+'.png')
 b.ops.render.render(write_still=True)
 cam.location=alt or (-eye[0],eye[1]*.75,eye[2]*1.2);aim(cam,target)
 s.render.filepath=os.path.abspath('public/'+name+'-detail.png')
 b.ops.render.render(write_still=True)
 for o in list(s.objects):
  if o not in keep:b.data.objects.remove(o,do_unlink=True)
# Folded overshirt, with collar, overlapping sleeves, placket and pocket
for color,trim in [(canvas,stitch),(sand,sand)]:
 box((0,0,.16),(2.1,2.75,.32),color,.14)
 box((0,-.02,.326),(.14,2.5,.042),trim,.02)
 for sign in [-1,1]:
  o=box((sign*.69,-.33,.38),(.56,1.9,.2),color,.095);o.rotation_euler.z=sign*.22
  o=box((sign*.34,1.02,.35),(.65,.5,.17),trim,.075);o.rotation_euler.z=sign*.30
 box((-.54,.45,.356),(.45,.49,.07),trim,.035)
 for y in [.62,.2,-.22,-.64,-1.06]:cyl((.01,y,.36),.043,.023,ink)
 render('Apparel' if color==canvas else 'ApparelSand',(2,-4,7),(0,0,.2),4.3,(-3,-2,5))
# Desk lamp
cyl((0,0,.11),.7,.19,green)
cyl((-.23,0,1.05),.08,1.92,ink)
box((.24,0,1.99),(1.05,.13,.13),ink)
cyl((.72,0,1.79),.48,.35,green)
cyl((.72,0,1.61),.34,.03,mat('Diffuser',(.82,.75,.56)))
render('Home',(4,-6,3.8),(.25,0,1),3.8)
# Hardshell carry-on
box((0,0,1.09),(1.45,.76,1.92),blue,.16)
for x in [-.45,-.23,0,.23,.45]:box((x,-.381,1.10),(.075,.056,1.56),blue,.035)
for x in [-.52,.52]:
 for y in [-.25,.25]:cyl((x,y,.13),.13,.10,ink,math.pi/2)
for x in [-.27,.27]:cyl((x,.19,2.32),.032,.56,ink)
box((0,.19,2.61),(.72,.17,.12),ink)
render('Travel',(4,-6,4),(0,0,1.25),3.8)
# Cast-iron kettlebell
b.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,location=(0,0,.73))
o=b.context.object;o.scale=(.74,.71,.73);o.data.materials.append(ink)
for p in o.data.polygons:p.use_smooth=True
cyl((0,0,.11),.43,.18,ink)
b.ops.mesh.primitive_torus_add(major_radius=.53,minor_radius=.112,major_segments=64,minor_segments=20,location=(0,0,1.43),rotation=(math.pi/2,0,0))
o=b.context.object;o.scale=(1.04,.82,1);o.data.materials.append(ink)
for p in o.data.polygons:p.use_smooth=True
render('Fitness',(3,-6,3.6),(0,0,.94),3.0)


denim=mat('Indigo twill',(.054,.09,.14),0,.86)
box((0,.67,.15),(1.56,.91,.27),denim,.13)
for x in [-.39,.39]:
 o=box((x,-.45,.12),(.73,2.53,.23),denim,.12);o.rotation_euler.z=x*.15
box((0,1.11,.309),(1.48,.16,.035),ink)
render('Trousers',(2,-4,7),(0,0,.15),4.4)
rubber=mat('Rubber',(.76,.69,.55),0,.6)
for color in [canvas,navy]:
 for x,y in [(-.53,.29),(.52,-.32)]:
  sole=box((x,y,.10),(.80,1.89,.18),rubber,.15)
  o=box((x,y-.22,.28),(.72,1.32,.33),color,.17)
  o=box((x,y+.43,.36),(.72,.81,.53),color,.18)
  o=box((x,y+.49,.624),(.43,.41,.04),ink,.075)
  for j in range(5):
   eye=y-.23+j*.104
   box((x,eye,.494),(.38,.041,.034),rubber,.018)
   for side in [-1,1]:
    cyl((x+side*.22,eye,.493),.032,.024,ink)
  box((x,y+.78,.62),(.13,.07,.16),color,.028)
 render('Shoes' if color==canvas else 'ShoesNavy',(3,-5,4.6),(0,0,.36),4.15,(-4,-1,4.4))
box((0,0,.79),(2.15,.68,1.55),canvas,.18)
box((0,-.355,.69),(1.83,.14,1.1),stitch,.12)
box((0,-.442,1.10),(1.7,.035,.035),ink,.012)
for x in [-.58,.58]:cyl((x,0,1.72),.045,.45,ink)
box((0,0,1.95),(1.22,.12,.13),ink)
render('Bags',(4,-6,4),(0,0,.98),3.8)
lens=mat('Smoke tint',(.055,.071,.082),.42,.11)
for color in [ink,umber]:
 for x in [-.58,.58]:
  b.ops.mesh.primitive_torus_add(major_radius=.448,minor_radius=.052,major_segments=80,minor_segments=16,location=(x,0,.282))
  ring=b.context.object;ring.scale.y=.84;ring.data.materials.append(color)
  for p in ring.data.polygons:p.use_smooth=True
  cyl((x,0,.286),.416,.029,lens).scale.y=.84
  arm=box((x*1.74,.48,.24),(.082,1.21,.064),color,.025);arm.rotation_euler.z=x*.17
  box((x*1.71,.995,.17),(.09,.30,.057),color,.026)
  box((x*1.68,.025,.283),(.15,.14,.075),color,.023)
 box((0,.09,.285),(.28,.084,.074),color,.035)
 render('Eyewear' if color==ink else 'EyewearTortoise',(3,-4,5),(0,.22,.23),3.5,(-3,-1,4.5))
for name,body,layout in [('Smartphones',blue,[(-.22,.47),(.19,.47)]),('SmartphoneSilver',silver,[(-.22,.47),(.19,.47)]),('SmartphoneCompact',green,[(-.23,.45),(.16,.14),(-.23,-.14)])]:
 box((0,0,.12),(1.29,2.52,.22),body,.075)
 box((0,0,.221),(1.23,2.45,.027),body,.014)
 box((.646,.44,.13),(.036,.34,.059),body,.012)
 box((-.65,.38,.13),(.034,.36,.052),body,.01)
 box((0,-1.257,.115),(.33,.021,.086),ink,.009)
 box((-.034,.39,.245),(.87,.9,.08),ink,.12)
 for x,y in layout:
  cyl((x,y,.30),.151,.10,body)
  cyl((x,y,.354),.128,.017,lens)
  cyl((x,y,.367),.077,.012,lens)
 cyl((.23,.59,.307),.051,.025,rubber)
 render(name,(3,-4,4.6),(0,0,.14),4.0,(-4,-3,2.5))
