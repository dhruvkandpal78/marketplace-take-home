"""Original synthetic product illustrations; run from repo with Blender in background."""
import bpy as b, math, os, sys
from mathutils import Vector
from math import sin,cos,pi
# Share the original material, camera and scene helpers without executing its render pass.
exec(open('tools/render-retail.py').read().split('# Folded overshirt,')[0])
s.cycles.samples=48; s.cycles.use_denoising=False; s.cycles.adaptive_threshold=.105; s.render.threads_mode='FIXED';s.render.threads=4
s.render.resolution_x=860;s.render.resolution_y=680
s.view_settings.view_transform='AgX'
out=os.path.abspath(os.environ.get('RELAY_ART_OUT','.local/studio'));os.makedirs(out,exist_ok=True)
floor.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.72,.68,.60,1)
def path(points,r,m,cyclic=False):
 cu=b.data.curves.new('Stitched contour','CURVE');cu.dimensions='3D';cu.bevel_depth=r;cu.bevel_resolution=3
 p=cu.splines.new('POLY');p.points.add(len(points)-1)
 for a,co in zip(p.points,points):a.co=(*co,1)
 p.use_cyclic_u=cyclic;o=b.data.objects.new('Contour',cu);s.collection.objects.link(o);cu.materials.append(m);return o
def rings(loops,m):
 n=len(loops[0]);verts=[p for row in loops for p in row]
 faces=[tuple(range(n-1,-1,-1))]
 for j in range(len(loops)-1):
  for i in range(n):
   k=(i+1)%n;faces.append((j*n+i,j*n+k,(j+1)*n+k,(j+1)*n+i))
 faces.append(tuple(range((len(loops)-1)*n,len(loops)*n)))
 mesh=b.data.meshes.new(m.name);mesh.from_pydata(verts,[],faces);mesh.update()
 o=b.data.objects.new(m.name,mesh);s.collection.objects.link(o);o.data.materials.append(m)
 for p in mesh.polygons:p.use_smooth=True
 return o
def padded(poly,z,thick,m,bevel=.04):
 o=rings([[(x,y,z) for x,y in poly],[(x,y,z+thick) for x,y in poly]],m)
 mod=o.modifiers.new('Rounded textile edge','BEVEL');mod.width=bevel;mod.segments=4
 o.modifiers.new('Face normals','WEIGHTED_NORMAL');return o
def shot(name,eye,target,scale,detail):
 for suffix,pos,mag in [('',eye,scale),('-detail',detail,scale*.89)]:
  cam.location=pos;cam.data.ortho_scale=mag;aim(cam,target);s.render.filepath=os.path.join(out,name+suffix+'.png')
  b.ops.render.render(write_still=True)
 for o in list(s.objects):
  if o not in keep:b.data.objects.remove(o,do_unlink=True)
button=mat('Dark horn button',(.045,.029,.018),0,.3)
raw=mat('Natural ecru rubber',(.61,.56,.46),0,.61);texture(raw,72,.14,.009)
laces=mat('Cotton laces',(.83,.77,.65),0,.72);texture(laces,130,.25,.009)
inner=mat('Shadowed canvas lining',(.034,.027,.021),0,.93)
for a in [canvas,sand,navy]:
 bs=a.node_tree.nodes.get('Principled BSDF');bs.inputs['Sheen Weight'].default_value=.28
for key,col,thread in [('Apparel',canvas,stitch),('ApparelSand',sand,laces)]:
 padded([(-1,-1.18),(-1.03,.68),(-.82,1),(-.42,1.17),(.42,1.17),(.82,1),(1.02,.68),(1,-1.18),(.66,-1.3),(-.66,-1.3)],.026,.13,col,.046)
 for sign in [-1,1]:
  padded([(sign*.85,.88),(sign*1.03,.36),(sign*.75,-.94),(sign*.38,-.96),(sign*.49,-.37),(sign*.62,.62)],.145,.077,col)
  path([(sign*.43,-.88,.21),(sign*.73,-.87,.22),(sign*.78,-.65,.21)],.013,thread)
  padded([(sign*.06,.71),(sign*.18,1.17),(sign*.58,1.11),(sign*.65,.88),(sign*.36,.49)],.165,.071,col)
  path([(sign*.14,.72,.23),(sign*.36,.52,.238),(sign*.61,.9,.23)],.011,thread)
 padded([(-.09,-1.21),(.09,-1.21),(.09,.74),(-.09,.74)],.142,.034,col,.013)
 path([(-.065,-1.18,.176),(-.065,.66,.178)],.008,thread);path([(.067,-1.18,.176),(.067,.66,.178)],.008,thread)
 padded([(-.65,.45),(-.29,.45),(-.28,.12),(-.34,.055),(-.59,.06),(-.65,.14)],.145,.046,col,.019)
 path([(-.625,.42,.191),(-.625,.14,.194),(-.582,.085,.193),(-.36,.084,.193),(-.312,.14,.193),(-.314,.42,.192)],.008,thread)
 for y in [.57,.21,-.15,-.51,-.87,-1.12]:
  cyl((.006,y,.181),.055,.022,button)
  path([(-.018,y-.012,.194),(.022,y+.012,.195)],.006,thread)
 path([(-.96,-1.14,.162),(-.67,-1.241,.159),(0,-1.255,.165),(.67,-1.241,.16),(.96,-1.14,.163)],.010,thread)
 shot(key,(2,-4,8),(0,0,.1),3.85,(-3,-2,6))
denim=mat('Indigo cotton twill',(.043,.067,.112),0,.75);texture(denim,170,.35,.014)
denim.node_tree.nodes.get('Principled BSDF').inputs['Sheen Weight'].default_value=.18
ds=mat('Indigo thread',(.13,.182,.24),0,.8)
padded([(-.82,1.32),(.82,1.32),(.85,.64),(.78,.12),(.57,-1.56),(.12,-1.56),(0,.08),(-.11,-1.56),(-.59,-1.56),(-.78,.13),(-.86,.69)],.026,.13,denim,.045)
padded([(-.81,1.11),(.81,1.11),(.81,1.31),(-.81,1.30)],.15,.04,denim,.02)
for sign in [-1,1]:
 path([(sign*.76,1.01,.158),(sign*.68,.83,.163),(sign*.54,.69,.163),(sign*.36,.68,.164)],.011,ds)
 path([(sign*.77,.68,.157),(sign*.71,.2,.161),(sign*.55,-1.49,.157),(sign*.14,-1.49,.158)],.009,ds)
 for x in [.29,.65]:
  padded([(sign*x-.032,1.07),(sign*x+.032,1.07),(sign*x+.032,1.32),(sign*x-.032,1.32)],.184,.019,denim,.008)
path([(-.06,1.1,.178),(-.06,.53,.159),(.048,.43,.157)],.008,ds);cyl((.025,1.217,.198),.055,.025,button)
shot('Trousers',(2,-4,9),(0,0,.09),4.27,(-2.5,2,8))
def shoe(cx,cy,tw,col):
 n=96
 def pt(x,y,z):
  return (cx+x*cos(tw)-y*sin(tw),cy+x*sin(tw)+y*cos(tw),z)
 def footprint(th):
  sn=sin(th);return (.43*cos(th)*(.87-.16*sn+.11*sin(th*3)), .99*sn)
 def contour(z,f=1):return [pt(x*f,y*f,z) for x,y in (footprint(i*2*pi/n) for i in range(n))]
 rings([contour(.035,.96),contour(.065,1.02),contour(.139,1.01),contour(.193,.96)],raw)
 path(contour(.155,1.012),.01,col,True)
 top=[]
 for i in range(n):
  t=i*2*pi/n;wy=sin(t)
  top.append(pt(.255*cos(t),.365+.41*wy,.55+.145*wy))
 rings([contour(.175,.97),contour(.243,.95),
  [pt(x*.78,y*.89,.32+.10*(y+1)) for x,y in (footprint(i*2*pi/n) for i in range(n))],top,
  [pt(.222*cos(i*2*pi/n),.365+.371*sin(i*2*pi/n),.52+.14*sin(i*2*pi/n)) for i in range(n)]],col)
 hole=[pt(.223*cos(i*2*pi/n),.365+.37*sin(i*2*pi/n),.522+.141*sin(i*2*pi/n)+.006) for i in range(n)]
 rings([[pt(.217*cos(i*2*pi/n),.365+.36*sin(i*2*pi/n),.40) for i in range(n)],hole],inner)
 path(top,.024,col,True)
 for j in range(5):
  y=-.44+j*.101;z=.382+(y+.44)*.27
  for side in [-1,1]: cyl(pt(side*.149,y,z),.037,.016,button)
  path([pt(-.147,y,z+.013),pt(-.045,y+.030,z+.036),pt(.057,y+.051,z+.045),pt(.148,y+.092,z+.033)],.018,laces)
  path([pt(.147,y,z+.015),pt(.065,y+.024,z+.043),pt(-.065,y+.066,z+.048),pt(-.148,y+.09,z+.036)],.014,laces)
 knotz=.535
 for side in [-1,1]:
  path([pt(side*u,v,knotz+h) for u,v,h in [(0,.005,0),(.12,.08,.058),(.183,.07,.042),(.142,-.035,.025),(0,.005,0),(.063,-.14,.01),(.13,-.22,-.022)]],.013,laces)
 for side in [-1,1]:
  path([pt(side*x,y,z) for x,y,z in [( .34,-.22,.27),(.32,.09,.33),(.265,.29,.45),(.28,.56,.48),(.264,.74,.49)]],.010,raw)
for key,col in [('Shoes',canvas),('ShoesNavy',navy)]:
 shoe(-.57,.19,-.22,col);shoe(.58,-.24,-.22,col)
 shot(key,(3,-5,4.3),(0,0,.27),3.81,(-3,-4,4.4))
# Compact powder-coated desk lamp with a recognizable domed shade and visible diffuser.
base=cyl((0,0,.095),.58,.15,green)
cyl((-.20,.10,.182),.115,.10,green)
path([(-.2,.1,.19),(-.25,.1,.59),(-.29,.1,1.04),(-.29,.1,1.42),(-.21,.1,1.69),(-.02,.1,1.86),(.21,.1,1.91),(.42,.1,1.86)],.056,green)
ctr=(.48,.10,1.67);profiles=[(.49,-.02),(.49,.015),(.485,.078),(.465,.15),(.414,.223),(.332,.285),(.225,.326),(.115,.35),(.061,.36)]
def shade(r,z):return [(ctr[0]+r*cos(i*2*pi/96),ctr[1]+r*sin(i*2*pi/96),ctr[2]+z+.083*r*cos(i*2*pi/96)) for i in range(96)]
rings([shade(r,z) for r,z in profiles],green);path(shade(.487,-.005),.016,green,True)
diff=mat('Frosted under-shade diffuser',(.84,.77,.63),0,.47)
rings([shade(.404,-.025),shade(.419,-.005),shade(.424,.028)],diff)
cyl((.49,.1,2.035),.092,.069,green)
box((.21,-.256,.171),(.132,.072,.014),ink,.013)
shot('Home',(3.4,-5.5,2.8),(.17,.05,1.03),3.05,(-3.6,-4.7,3.0))
