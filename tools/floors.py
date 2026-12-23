"""Builds both furnished floors, renders the 360 degree rooms, bakes the light of the open floor, exports GLB.
  python floors.py <plan> pano <room> <width> <spp> <outdir>     multilayer EXR with sky / sun / lamps
  python floors.py <plan> view <room> <spp> <out.png>            quick look
  python floors.py <plan> bake <size> <spp> <outdir>             lightmaps + GLB
KHRONOS=<checkout of KhronosGroup/glTF-Sample-Assets> must be set (chair, plant, lamp, flowers)."""
import bpy, bmesh, sys, os, json, math, random
from math import pi, sin, cos, radians
from mathutils import Vector, Matrix
HERE=os.path.dirname(os.path.abspath(__file__)); TEX=HERE+'/../public/assets/tex/'
P=json.load(open(HERE+'/../src/data/plans.json')); KH=os.environ['KHRONOS']
H=P['ceiling']; GW,GD,GR=P['glass']['w']/2,P['glass']['d']/2,P['glass']['r']; LIFT=P['lift']
random.seed(5)
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
LO=False; KIND=2   # LO: light model for the web. KIND: 0 floor, 1 wall, 2 furniture

# ---------- materials ----------
WARM=(1,.70,.42)
def srgb(h): h=h.lstrip('#'); return tuple((lambda c:c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in (0,2,4))
#       name: texture, metres per tile (x,y), tint, roughness, metallic, normal, emission
MATS={
 'marble':('marble',(4,4),None,.10,0,None,0),'herringbone':('herringbone',(2,2),None,.24,0,None,0),
 'walnut':('walnut',(1.5,3),None,.28,0,None,0),'deck':('deck',(1.6,1.6),None,.42,0,None,0),
 'onyx_green':('onyx_green',(2.2,2.2),None,.07,0,None,0),'onyx_amber':('onyx_amber',(2.6,2.6),None,.3,0,None,1.15),
 'travertine':('travertine',(2,2),None,.5,0,None,0),'boucle':('boucle',(.16,.16),None,.95,0,'boucle_n',0),
 'rug':('rug',(1,1),None,.98,0,'boucle_n',0),'art_sienna':('art_sienna',(1,1),None,.7,0,None,0),'art_green':('art_green',(1,1),None,.6,0,None,0),
 'plaster':(None,None,'#e6ddd0',.75,0,None,0),'ceiling':(None,None,'#efe9e0',.9,0,None,0),'white':(None,None,'#ece7de',.45,0,None,0),
 'linen':(None,(.3,.3),'#ebe5da',.9,0,'linen_n',0),'throw':(None,(.3,.3),'#b0703f',.95,0,'linen_n',0),'taupe':(None,(.3,.3),'#6f5f50',.95,0,'linen_n',0),
 'curtain':(None,(.3,.3),'#ddd5c8',.95,0,'linen_n',0),'sienna':(None,(.3,.3),'#a8431b',.95,0,'linen_n',0),
 'emerald':(None,(.3,.3),'#0d4a38',.8,0,'linen_n',0),'cognac':(None,None,'#8a4522',.38,0,None,0),'blackleather':(None,None,'#191614',.36,0,None,0),
 'bronze':(None,None,'#6d472c',.32,1,None,0),'brass':(None,None,'#c79a55',.22,1,None,0),'frame':(None,None,'#2a1d15',.38,.75,None,0),
 'black':(None,None,'#0c0b0b',.08,0,None,0),'dark':(None,None,'#1c1815',.5,0,None,0),'ceramic':(None,None,'#efebe3',.12,0,None,0),
 'clay':(None,None,'#b9ab98',.8,0,None,0),'mirror':(None,None,'#f2f2f2',.01,1,None,0),'steel':(None,None,'#c9c9c9',.2,1,None,0),
 'concrete':(None,None,'#c9beb0',.7,0,None,0),'pooltile':(None,None,'#4fb3b0',.15,0,None,0),
 'water':(None,None,'#7fe0dc',.02,0,None,0),'led':(None,None,'#fff0dc',1,0,None,14),'glow':(None,None,'#ffe2ba',1,0,None,5),'fire':(None,None,'#ff8420',1,0,None,9),
}
def mat(n):
    if n in bpy.data.materials: return bpy.data.materials[n]
    t,sc,col,ro,me,nm,em=MATS[n]; m=bpy.data.materials.new(n); m.use_nodes=True; N=m.node_tree.nodes; L=m.node_tree.links; b=N['Principled BSDF']
    b.inputs['Roughness'].default_value=ro; b.inputs['Metallic'].default_value=me
    if col: b.inputs['Base Color'].default_value=(*srgb(col),1)
    def tex(f,cs):
        i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(TEX+f+'.webp',check_existing=True); i.image.colorspace_settings.name=cs; return i
    if t:
        i=tex(t,'sRGB'); L.new(i.outputs[0],b.inputs['Base Color'])
        if em: L.new(i.outputs[0],b.inputs['Emission Color'])
    elif em: b.inputs['Emission Color'].default_value=(*srgb(col),1)
    if em: b.inputs['Emission Strength'].default_value=em
    if nm:
        i=tex(nm,'Non-Color'); q=N.new('ShaderNodeNormalMap'); q.inputs['Strength'].default_value=.9 if nm=='boucle_n' else .5; L.new(i.outputs[0],q.inputs['Color']); L.new(q.outputs[0],b.inputs['Normal'])
    if n in('boucle','emerald','linen','throw','taupe','sienna'): b.inputs['Sheen Weight'].default_value=.35; b.inputs['Sheen Roughness'].default_value=.4
    if n in('black','walnut'): b.inputs['Coat Weight'].default_value=.35; b.inputs['Coat Roughness'].default_value=.06
    if n=='curtain': b.inputs['Transmission Weight'].default_value=0; m.use_nodes=True; tr=N.new('ShaderNodeBsdfTranslucent'); tr.inputs[0].default_value=(*srgb(col),1); mx=N.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.4; L.new(b.outputs[0],mx.inputs[1]); L.new(tr.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],N['Material Output'].inputs[0])
    if n=='water':   # clear, tinted, with a mirror that follows the angle; lamps shine straight through
        w=N.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value=2.6; bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.5; bp.inputs['Distance'].default_value=.05; L.new(w.outputs[0],bp.inputs['Height'])
        tr=N.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value=(.55,.93,.92,1); gl=N.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value=.02; L.new(bp.outputs[0],gl.inputs['Normal']); fr=N.new('ShaderNodeFresnel'); fr.inputs[0].default_value=1.2; L.new(bp.outputs[0],fr.inputs['Normal'])
        mx=N.new('ShaderNodeMixShader'); L.new(fr.outputs[0],mx.inputs[0]); L.new(tr.outputs[0],mx.inputs[1]); L.new(gl.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],N['Material Output'].inputs[0])
    m['tile']=sc or (1,1); return m

# ---------- geometry helpers ----------
def finish(o,m,uv=True,c=None,kind=None,smooth=30):
    me=o.data
    if m: me.materials.clear(); me.materials.append(mat(m))
    if smooth and len(me.polygons):
        for p in me.polygons: p.use_smooth=True
        me.set_sharp_from_angle(angle=radians(smooth))
    o['c']=c or tuple(o.matrix_world.translation)[:2]; o['kind']=KIND if kind is None else kind; o['uvfit']=not uv; return o
def new(name,bm,m,loc=(0,0,0),rot=0,**k):
    me=bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); S.collection.objects.link(o)
    o.location=loc; o.rotation_euler=(0,0,radians(rot)) if not isinstance(rot,tuple) else tuple(radians(a) for a in rot); bpy.context.view_layer.update(); return finish(o,m,**k)
def box(m,x,y,z,w,d,h,rot=0,bev=.0,seg=2,**k):
    """x,y = centre, z = underside"""
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(w,d,h),verts=bm.verts)
    if bev: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bev,segments=1 if LO else seg,profile=.5,affect='EDGES')
    return new('box',bm,m,(x,y,z+h/2),rot,**k)
def cushion(m,x,y,z,w,d,h,rot=0,puff=.5,**k):
    n=5 if LO else 14; bm=bmesh.new(); bmesh.ops.create_cube(bm,size=2); bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=n,use_grid_fill=True)
    for v in bm.verts:
        p=v.co; q=8; r=(abs(p.x)**q+abs(p.y)**q+abs(p.z)**q)**(1/q); p/=r if r else 1
        e=max(abs(p.x),abs(p.y)); t=1-puff*e**4; v.co=Vector((p.x*w/2,p.y*d/2,p.z*h/2*t))
    return new('cushion',bm,m,(x,y,z+h/2),rot,smooth=180,**k)
def lathe(m,x,y,z,prof,seg=40,**k):
    seg=max(10,seg//3) if LO else seg; bm=bmesh.new(); rows=[]
    for r,h in prof: rows.append([bm.verts.new((r*cos(a*2*pi/seg),r*sin(a*2*pi/seg),h)) for a in range(seg)] if r>1e-4 else [bm.verts.new((0,0,h))])
    for A,B in zip(rows,rows[1:]):
        for i in range(seg):
            j=(i+1)%seg
            if len(A)==1 and len(B)>1: bm.faces.new((A[0],B[j],B[i]))
            elif len(B)==1 and len(A)>1: bm.faces.new((A[i],A[j],B[0]))
            elif len(A)>1: bm.faces.new((A[i],A[j],B[j],B[i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return new('lathe',bm,m,(x,y,z),smooth=k.pop('smooth',50),**k)
def cyl(m,x,y,z,r,h,seg=40,b=.006,**k): return lathe(m,x,y,z,[(0,0),(r-b,0),(r,b),(r,h-b),(r-b,h),(0,h)],seg,**k)
def sweep(m,cx,cy,z,r,prof,a0,a1,step=4,caps=True,**k):
    """profile (radius offset, height) swept round (cx,cy) from a0 to a1 degrees"""
    step=step*3 if LO else step; n=max(2,int(abs(a1-a0)/step)); full=abs(a1-a0)>=360; bm=bmesh.new(); R=[]
    for i in range(n if full else n+1):
        a=radians(a0+(a1-a0)*i/n); R.append([bm.verts.new(((r+p)*cos(a),(r+p)*sin(a),h)) for p,h in prof])
    q=len(prof)
    for i in range(n if full else n):
        A,B=R[i],R[(i+1)%len(R)]
        for j in range(q): bm.faces.new((A[j],B[j],B[(j+1)%q],A[(j+1)%q]))
    if caps and not full: bm.faces.new(R[0][::-1]); bm.faces.new(R[-1])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return new('sweep',bm,m,(cx,cy,z),**k)
def rprof(x0,x1,z0,z1,r,n=5):
    n=2 if LO else n; o=[]
    for cx,cz,a in((x1-r,z0+r,-90),(x1-r,z1-r,0),(x0+r,z1-r,90),(x0+r,z0+r,180)):
        for i in range(n+1): t=radians(a+90*i/n); o.append((cx+r*cos(t),cz+r*sin(t)))
    return o
def pipe(m,pts,r,seg=10,**k):
    seg=5 if LO else seg; bm=bmesh.new(); R=[]; pts=[Vector(p) for p in pts]
    for i,p in enumerate(pts):
        t=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized(); u=t.cross(Vector((0,0,1)) if abs(t.z)<.95 else Vector((1,0,0))).normalized(); v=t.cross(u)
        R.append([bm.verts.new(p+u*r*cos(a*2*pi/seg)+v*r*sin(a*2*pi/seg)) for a in range(seg)])
    for A,B in zip(R,R[1:]):
        for i in range(seg): bm.faces.new((A[i],A[(i+1)%seg],B[(i+1)%seg],B[i]))
    bm.faces.new(R[0]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    c=sum(pts,Vector())/len(pts); k.setdefault('c',(c.x,c.y)); return new('pipe',bm,m,smooth=60,**k)
def prism(m,pts,z,h,loc=(0,0),rot=0,bev=0,**k):
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new((x,y,0)) for x,y in pts]); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,vec=(0,0,h),verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if bev and not LO: bmesh.ops.bevel(bm,geom=[e for e in bm.edges if abs(e.verts[0].co.z-e.verts[1].co.z)<1e-5],offset=bev,segments=2,affect='EDGES')
    return new('prism',bm,m,(*loc,z),rot,**k)
def quad(m,pts,flip=False,**k):
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new(p) for p in pts]); l=bm.loops.layers.uv.new('UVMap')
    for lp,uv in zip(f.loops,[(0,0),(1,0),(1,1),(0,1)]): lp[l].uv=uv
    c=sum((Vector(p) for p in pts),Vector())/4; return new('quad',bm,m,uv=False,c=(c.x,c.y),**k)
def outline(off=0,step=5):
    """rounded rectangle, counter-clockwise, distance `off` outside the glass; returns (x,y,nx,ny)"""
    w,d,r=GW+off,GD+off,GR+off; o=[]
    for cx,cy,a in((w-r,-(d-r),-90),(w-r,d-r,0),(-(w-r),d-r,90),(-(w-r),-(d-r),180)):
        for i in range(0,90//step+1): t=radians(a+i*step); o.append((cx+r*cos(t),cy+r*sin(t),cos(t),sin(t)))
    return o
def along(off,spacing):
    p=outline(off,3); p.append(p[0]); L=[0]
    for a,b in zip(p,p[1:]): L.append(L[-1]+math.dist(a[:2],b[:2]))
    n=round(L[-1]/spacing); o=[]; j=0
    for i in range(n):
        s=L[-1]*i/n
        while L[j+1]<s: j+=1
        t=(s-L[j])/(L[j+1]-L[j]+1e-9); o.append([p[j][k]+(p[j+1][k]-p[j][k])*t for k in range(4)])
    return o
def ring(m,o0,o1,z,h,**k):
    A,B=outline(o0,9 if LO else 5),outline(o1,9 if LO else 5); bm=bmesh.new(); n=len(A)
    V=[[bm.verts.new((p[0],p[1],zz)) for p in Q] for Q,zz in((A,0),(B,0),(B,h),(A,h))]
    for i in range(n):
        j=(i+1)%n
        for a in range(4): bm.faces.new((V[a][i],V[a][j],V[(a+1)%4][j],V[(a+1)%4][i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); return new('ring',bm,m,(0,0,z),**k)

# ---------- imported scans ----------
_imp={}
def ext(model,x,y,z=0,rot=0,s=(1,1,1),keep=None,ratio=.08,remap={}):
    if model not in _imp:
        before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{KH}/Models/{model}/glTF-Binary/{model}.glb'); bpy.context.view_layer.update(); L=[]
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type=='MESH' and 'firefly' not in o.name and 'label' not in o.name and (not keep or o.name in keep):
                me=o.data.copy(); me.transform(o.matrix_world); L.append((o.name,me))
        for o in [o for o in bpy.data.objects if o not in before]: bpy.data.objects.remove(o)
        _imp[model]=L
    for n,me in _imp[model]:
        o=bpy.data.objects.new(model+'_'+n,me.copy()); S.collection.objects.link(o); o.matrix_world=Matrix.Translation((x,y,z))@Matrix.Rotation(radians(rot),4,'Z')@Matrix.Diagonal((*(s if isinstance(s,tuple) else (s,)*3),1))
        for k,v in remap.items():
            if k in n: o.data.materials.clear(); o.data.materials.append(mat(v))
        if LO:
            d=o.modifiers.new('d','DECIMATE'); d.ratio=ratio; bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); nm=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=nm
        o['c']=(x,y); o['kind']=2; o['uvfit']=True

# ---------- lights (group: lamps) ----------
def spot(x,y,power=26,z=None,size=.09,spread=95,tilt=None):
    z=z or H-.02; l=bpy.data.lights.new('spot','AREA'); l.shape='DISK'; l.size=size; l.energy=power*1.5; l.color=(1,.76,.52); l.spread=radians(spread); o=bpy.data.objects.new('L',l); o.location=(x,y,z-.02); o.visible_camera=False; S.collection.objects.link(o)
    if not LO: cyl('led',x,y,z-.004,.035,.006,16,b=.001,kind=9); lathe('brass',x,y,z-.008,[(.036,0),(.052,0),(.052,.01),(.036,.01)],24,kind=9)
def bulb(x,y,z,power=22,size=.06):
    l=bpy.data.lights.new('bulb','POINT'); l.energy=power; l.shadow_soft_size=size; l.color=(1,.70,.42); o=bpy.data.objects.new('L',l); o.location=(x,y,z); o.visible_camera=False; S.collection.objects.link(o)
def strip(x0,y0,x1,y1,z=None,w=.035):
    z=z or H-.012; L=math.dist((x0,y0),(x1,y1)); box('led',(x0+x1)/2,(y0+y1)/2,z,L,w,.014,rot=math.degrees(math.atan2(y1-y0,x1-x0)),kind=9)
def halo(x,y,r):
    lathe('ceiling',x,y,H-.10,[(0,0),(r-.02,0),(r,.02),(r,.05),(r-.06,.10),(0,.10)],96,kind=9); sweep('led',x,y,H-.045,r+.012,rprof(-.012,.018,-.01,.022,.008,2),0,360,kind=9)

# ---------- furniture ----------
def curtain(x0,y0,x1,y1,z0=.02,z1=None,amp=.055,wave=.17):
    z1=z1 or H-.03; L=math.dist((x0,y0),(x1,y1)); n=int(L/wave*(4 if LO else 14)); bm=bmesh.new(); dx,dy=(x1-x0)/L,(y1-y0)/L; A=[];B=[]
    for i in range(n+1):
        s=L*i/n; w=sin(s/wave*2*pi)*amp*(1+.3*sin(s*3.1)); A.append(bm.verts.new((x0+dx*s-dy*w,y0+dy*s+dx*w,z0))); w*=.72; B.append(bm.verts.new((x0+dx*s-dy*w,y0+dy*s+dx*w,z1)))
    for i in range(n): bm.faces.new((A[i],A[i+1],B[i+1],B[i]))
    new('curtain',bm,'curtain',smooth=180,c=((x0+x1)/2,(y0+y1)/2),kind=1)
def pillow(m,x,y,z,s,rot,tilt=62,t=.17):
    o=cushion(m,x,y,z,s,s*.95,t,puff=.85); o.rotation_euler=(radians(tilt),0,radians(rot)); o.location=(x,y,z+s*.43); 
def bed(x,y,rot,w=1.95,acc='throw',bench='emerald'):
    """head at (x,y), rot = direction of the foot, degrees clockwise from north"""
    a=radians(-rot); T=lambda u,v:(x+cos(a)*u-sin(a)*v,y+sin(a)*u+cos(a)*v); r=-rot
    c=T(0,1.1); f=lambda m,u,v,z,*d,**k: box(m,*T(u,v),z,*d,rot=r,c=c,**k)
    f('dark',0,1.1,0,w-.2,1.95,.08); f('taupe',0,1.1,.08,w+.06,2.12,.24,bev=.04,seg=4); n=9
    for i in range(n): cushion('taupe',*T(-(w+.2)/2+(w+.2)*(i+.5)/n,.07),.08,(w+.2)/n*1.02,.15,1.08,rot=r,puff=.25,c=c)
    cushion('white',*T(0,1.13),.30,w,2.04,.27,rot=r,puff=.12,c=c)
    # duvet with soft folds, hanging over the sides
    nx,ny=(14,14) if LO else (90,90); bm=bmesh.new(); g=[]; from mathutils import noise as NN
    for j in range(ny+1):
        row=[]
        for i in range(nx+1):
            u=(i/nx-.5)*(w+.62); v=.62+1.60*j/ny; o=max(0,abs(u)-w/2-.02); vv=max(0,v-2.16); z=.585-min(.36,max(o*1.35,vv*4))
            z+=.020*NN.noise(Vector((u*3.2,v*2.4,x)))+.010*NN.noise(Vector((u*8,v*5,3)))+(.018*sin(v*11+u*3) if o>0 else 0); uu=math.copysign(min(abs(u),w/2+.05+.02*sin(v*14)*(o>0)),u); row.append(bm.verts.new((*[0,0],z))); row[-1].co=Vector((*T(uu,min(v,2.2)),z))
        g.append(row)
    for j in range(ny):
        for i in range(nx): bm.faces.new((g[j][i],g[j][i+1],g[j+1][i+1],g[j+1][i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); new('duvet',bm,'linen',smooth=180,c=c)
    cushion('linen',*T(0,.74),.565,w+.04,.34,.085,rot=r,puff=.2,c=c); cushion(acc,*T(0,1.78),.42,w+.16,.62,.205,rot=r,puff=.06,c=c)
    for u,s,m,v in((-.49,.66,'white',.34),(.49,.66,'white',.34),(-.46,.55,'linen',.50),(.46,.55,'linen',.50),(0,.42,'sienna',.62)): pillow(m,*T(u,v),.55,s,r,tilt=58)
    for u in(-1,1):
        p=T(u*(w/2+.42),.28); box('walnut',*p,.10,.55,.44,.42,rot=r,bev=.01); box('brass',*T(u*(w/2+.42),.505),.29,.5,.008,.02,rot=r); box('dark',*p,0,.45,.36,.1,rot=r); box('marble',*p,.52,.58,.47,.025,rot=r,bev=.005); tablelamp(*p,.545)
        cushion('cognac',*T(u*(w/2+.30),.42),.546,.15,.11,.03,rot=r,puff=.05)
    if bench:
        cushion(bench,*T(0,2.62),.36,1.45,.46,.14,rot=r,puff=.15,c=T(0,2.62))
        for u in(-.55,.55): box('brass',*T(u,2.62),0,.05,.40,.37,rot=r)
        box('cognac',*T(-.2,2.62),.50,.42,.28,.02,rot=r,bev=.004); cyl('ceramic',*T(-.12,2.6),.52,.035,.06,20)
    lights=T
def tablelamp(x,y,z,p=9):
    lathe('ceramic',x,y,z,[(0,0),(.06,0),(.065,.01),(.095,.07),(.10,.12),(.075,.19),(.03,.24),(.018,.30),(0,.30)],32); lathe('glow',x,y,z+.29,[(.165,0),(.125,.21)],32); bulb(x,y,z+.38,p)
def armchair(x,y,rot,m='blackleather'):
    a=radians(rot); T=lambda u,v:(x+cos(a)*u-sin(a)*v,y+sin(a)*u+cos(a)*v)
    c=cushion(m,*T(0,.02),.30,.62,.66,.15,rot=rot,puff=.15,c=(x,y)); b=cushion(m,*T(0,-.33),.36,.62,.15,.66,rot=(-16,0,rot),puff=.2,c=(x,y))
    for s in(-1,1):
        q=lambda u,v,z:(*T(s*u,v),z); pipe('walnut',[q(.37,.34,0),q(.37,.31,.55)],.02,c=(x,y)); pipe('walnut',[q(.37,-.48,0),q(.37,-.36,.52)],.02,c=(x,y)); pipe('walnut',[q(.37,.36,.56),q(.375,.1,.575),q(.375,-.2,.56),q(.37,-.44,.52)],.026,c=(x,y)); pipe('walnut',[q(.37,.32,.27),q(.37,-.42,.25)],.016,c=(x,y))
    pipe('walnut',[(*T(-.37,.3),.27),(*T(.37,.3),.27)],.016,c=(x,y)); pipe('walnut',[(*T(-.37,-.4),.26),(*T(.37,-.4),.26)],.016,c=(x,y))
def vase(x,y,z,s=1,m='clay',k=0):
    p=[[(0,0),(.07,0),(.13,.08),(.15,.17),(.11,.27),(.05,.33),(.045,.38),(.065,.41),(.055,.41),(.035,.38),(0,.3)],[(0,0),(.05,0),(.09,.10),(.10,.24),(.06,.38),(.035,.48),(.05,.54),(.04,.54),(.025,.48),(0,.4)],[(0,0),(.05,0),(.055,.01),(.02,.05),(.02,.08),(.10,.17),(.12,.25),(.07,.34),(.03,.38),(.03,.46),(.06,.50),(.05,.50),(.02,.46),(0,.4)]][k]
    lathe(m,x,y,z,[(a*s,b*s) for a,b in p],48,smooth=80)
def plant(x,y,s=1.6,rot=0,z=0): ext('DiffuseTransmissionPlant',x,y,z,rot,s,ratio=.10)
def flowers(x,y,z,s=2,rot=0): ext('GlassVaseFlowers',x,y,z,rot,s,keep=('Flowers1','Flowers2','GlassAlpha'),ratio=.12)
def chair(x,y,rot,m='emerald'): ext('SheenChair',x,y,0,rot,(.74,.95,1.2),ratio=.035,remap={'fabric':m})
def floorlamp(x,y,rot=0,p=16):
    cyl('marble',x,y,0,.16,.04,40); pipe('brass',[(x,y,.03),(x,y,1.42)],.012); lathe('glow',x,y,1.38,[(.27,0),(.20,.30)],40); bulb(x,y,1.5,p,.08)
def piano(x,y,rot):
    c=(x,y); a=radians(rot); T=lambda u,v:(x+cos(a)*u-sin(a)*v,y+sin(a)*u+cos(a)*v)
    C=[(-.75,-.72),(.75,-.72),(.75,.1)]; 
    for i in range(1,13): t=i/12; C.append((.75-.62*(3*t*t-2*t**3)-.0*t,.1+1.15*t))
    C+=[(.02,1.36),(-.2,1.46),(-.46,1.46),(-.66,1.34),(-.75,1.14)]
    prism('black',C,.62,.30,(x,y),rot,bev=.012,c=c); prism('black',[(u*1.02,v*1.0) for u,v in C if v>-.5]+[(-.765,-.35)],0,.022,(x,y),rot,c=c)
    lid=bpy.context.scene.collection.objects[-1]; lid.location=(*T(-.76,0),.93); lid.rotation_euler=(0,radians(-38),a); lid.data.transform(Matrix.Translation((.76,0,0)))
    box('black',*T(0,-.86),.60,1.5,.32,.13,rot=rot,bev=.01,c=c); box('ceramic',*T(0,-.89),.725,1.24,.15,.018,rot=rot,c=c)
    for i in range(36):
        if i%7 in(0,1,3,4,5): box('black',*T(-.60+i*.0345,-.85),.742,.013,.09,.012,rot=rot,c=c)
    box('brass',*T(0,.35),.90,1.3,1.1,.012,rot=rot,c=c); pipe('brass',[(*T(.62,.0),.92),(*T(.42,.0),1.68)],.008,c=c)
    for u,v in((-.6,-.6),(.6,-.6),(-.35,1.15)): lathe('black',*T(u,v),0,[(0,0),(.03,0),(.03,.05),(.05,.12),(.065,.5),(.075,.63),(0,.63)],20)
    cushion('blackleather',*T(0,-1.45),.42,.78,.36,.10,rot=rot,puff=.15)
    for u in(-.32,.32):
        for v in(-1.32,-1.58): box('black',*T(u,v),0,.04,.04,.43,rot=rot)
def roundsofa(x,y,r,a0,a1,parts,h=.72):
    g=.7
    sweep('dark',x,y,0,r,rprof(-.42,.44,0,.07,.01,1),a0,a1,c=(x,y)); sweep('boucle',x,y,0,r,rprof(-.48,.50,.05,.30,.07),a0,a1,c=(x,y),smooth=80)
    sweep('boucle',x,y,0,r,[(.16,.24),(.52,.24),(.54,.34),(.53,h-.12),(.47,h-.02),(.38,h),(.27,h-.03),(.20,h-.13)],a0,a1,c=(x,y),smooth=80)
    for i in range(parts):
        b0=a0+(a1-a0)*i/parts+g*.5; b1=a0+(a1-a0)*(i+1)/parts-g*.5; sweep('boucle',x,y,0,r,rprof(-.50,.24,.29,.47,.075),b0,b1,c=(x,y),smooth=80)
def fireplace(x,y,r=.62):
    lathe('travertine',x,y,0,[(0,.10),(r-.16,.10),(r-.14,.34),(r-.02,.36),(r,.34),(r,.0),(0,0)],64); lathe('dark',x,y,.10,[(0,.14),(r-.15,.14)],48)
    for i in range(26): a=i*2.4; q=.38*math.sqrt(i/26); cushion('clay' if i%3 else 'dark',x+cos(a)*q,y+sin(a)*q,.22,.11,.09,.07,rot=i*40)
    from mathutils import noise as NN
    for i in range(44):      # thin bent tongues, taller in the middle
        a=i*2.4; q=.30*math.sqrt(i/44); h=(.40*(1-q*2.4)+.05)*(.45+.8*random.random()); w=.009+.016*random.random(); o=lathe('fire',x+cos(a)*q,y+sin(a)*q,.25,[(0,0),(w*.8,h*.08),(w,h*.2),(w*.8,h*.4),(w*.55,h*.6),(w*.3,h*.8),(0,h)],9); p1,p2,s=random.random()*6,random.random()*6,.05+.05*random.random()
        for v in o.data.vertices: t=v.co.z; v.co.x+=s*sin(p1+t*13)*t/h-cos(a)*q*.5*(t/h); v.co.y+=s*sin(p2+t*11)*t/h-sin(a)*q*.5*(t/h)
    bulb(x,y,.62,26,.16)
def island(x,y,w,d,rot=0):
    a=radians(rot); T=lambda u,v:(x+cos(a)*u-sin(a)*v,y+sin(a)*u+cos(a)*v); c=(x,y); k=dict(rot=rot,c=c)
    box('walnut',*T(0,0),.10,w-.24,d-.36,.78,**k); box('dark',*T(0,0),0,w-.4,d-.5,.1,**k); box('onyx_green',*T(0,0),.88,w,d,.06,bev=.004,**k)
    for u in(-1,1): box('onyx_green',*T(u*(w/2-.03),0),0,.06,d,.88,bev=.004,**k)
    box('led',*T(0,-(d/2-.17)),.845,w-.3,.012,.012,**k); box('led',*T(0,-(d/2-.2)),.085,w-.4,.012,.012,**k)
    box('steel',*T(-w*.25,.12),.925,.62,.40,.018,**k); box('dark',*T(-w*.25,.12),.936,.56,.34,.009,**k); p=T(-w*.25,.36); q=T(-w*.25,.16)
    pipe('brass',[(*p,.94),(*p,1.26)]+[(p[0]+(q[0]-p[0])*(1-cos(t*pi/8))/2,p[1]+(q[1]-p[1])*(1-cos(t*pi/8))/2,1.26+.10*sin(t*pi/8)) for t in range(1,8)]+[(*q,1.20)],.012)
    lathe('ceramic',*T(w*.12,.05),.94,[(0,.02),(.08,.02),(.17,.09),(.175,.09),(.09,0),(0,0)],40); 
    for i in range(6): t=i*1.05; lathe('onyx_green' if i%2 else 'cognac',T(w*.12,.05)[0]+.07*cos(t),T(w*.12,.05)[1]+.07*sin(t),.965,[(0,0),(.03,.012),(.038,.038),(.028,.065),(0,.072)],16)
def stool(x,y):
    cyl('brass',x,y,0,.20,.018); pipe('brass',[(x,y,.01),(x,y,.62)],.02); sweep('brass',x,y,.24,.17,rprof(-.008,.008,-.008,.008,.004,2),0,360); lathe('cognac',x,y,.62,[(0,0),(.17,0),(.195,.03),(.195,.07),(.17,.10),(0,.108)],36,smooth=80)
def pendant(x,y,z=1.75,r=.13,p=9):
    pipe('brass',[(x,y,z+r),(x,y,H-.02)],.004); cyl('brass',x,y,H-.03,.05,.03,20); lathe('glow',x,y,z,[(0,-r)]+[(r*cos(t*pi/12),r*sin(t*pi/12)) for t in range(-5,6)]+[(0,r)],32,smooth=180); bulb(x,y,z-r-.05,p,.08)
def dining(x,y,w,d,rot,n,cm='emerald'):
    a=radians(rot); T=lambda u,v:(x+cos(a)*u-sin(a)*v,y+sin(a)*u+cos(a)*v); c=(x,y)
    box('walnut',x,y,.70,w,d,.045,rot=rot,bev=.012,c=c)
    for u in(-w*.28,w*.28): lathe('brass',*T(u,0),0,[(0,0),(.30,0),(.30,.02),(.09,.10),(.07,.36),(.12,.62),(.26,.70),(0,.70)],40)
    for i in range(n):
        u=-w/2+w*(i+.5)/n
        for s in(-1,1):
            chair(*T(u,s*(d/2+.20)),rot+(180 if s>0 else 0),cm); q=T(u,s*(d/2-.22)); lathe('ceramic',*q,.745,[(0,.0),(.10,0),(.135,.012),(.135,.016),(.09,.006),(0,.006)],32); lathe('ceramic',*q,.757,[(0,0),(.06,0),(.09,.02),(.085,.02),(.055,.006),(0,.006)],28)
            g=T(u+.17,s*(d/2-.36)); 
            if not LO: lathe('steel',*g,.745,[(.03,0),(.004,.006),(.004,.09),(.032,.13),(.030,.20)],20)
    flowers(*T(-.1,0),.745,1.7)
def sidetable(x,y,m='marble',r=.26,h=.46): cyl(m,x,y,h-.025,r,.025,40); lathe('brass',x,y,0,[(0,0),(.16,0),(.16,.012),(.02,.03),(.02,h-.03),(0,h-.03)],32)
def console(x,y,rot,w=1.5):
    box('travertine',x,y,.78,w,.42,.06,rot=rot,bev=.005); box('walnut',x,y,.52,w-.1,.36,.26,rot=rot); a=radians(rot)
    for s in(-1,1): box('brass',x+cos(a)*s*(w/2-.10),y+sin(a)*s*(w/2-.10),0,.06,.34,.52,rot=rot)
def art(m,x,y,z,w,h,face):
    """face: compass direction the picture looks to"""
    a=radians(-face); n=(-sin(a),cos(a)); t=(-n[1],n[0]); t=(n[1]*-1,n[0]); r=(-t[0],-t[1]); f=.03
    q=lambda u,v,o:(x+t[0]*-u+n[0]*o,y+t[1]*-u+n[1]*o,z+v); quad(m,[q(w/2,0,f+.002),q(-w/2,0,f+.002),q(-w/2,h,f+.002),q(w/2,h,f+.002)],kind=1)
    for u,v,ww,hh in((0,-.03,w+.06,.03),(0,h,w+.06,.03),(-w/2-.015,-.03,.03,h+.06),(w/2+.015,-.03,.03,h+.06)): box('brass',x+t[0]*u+n[0]*f/2,y+t[1]*u+n[1]*f/2,z+v,ww,f+.025,hh,rot=-face,kind=1,c=(x,y))
def rugat(x,y,w,d,rot=0):
    a=radians(rot); T=lambda u,v:(x+cos(a)*u-sin(a)*v,y+sin(a)*u+cos(a)*v,.012); quad('rug',[T(-w/2,-d/2),T(w/2,-d/2),T(w/2,d/2),T(-w/2,d/2)]); box('dark',x,y,0,w-.01,d-.01,.011,rot=rot)
def wall(x0,y0,x1,y1,m0='plaster',m1=None,t=.16,gaps=(),z1=None):
    """m0 on the left side of the direction, m1 on the right; gaps = (from,to,height)"""
    z1=z1 or H; L=math.dist((x0,y0),(x1,y1)); a=math.atan2(y1-y0,x1-x0); r=math.degrees(a); m1=m1 or m0
    def seg(s0,s1,z0,zt):
        if s1-s0<.01 or zt-z0<.01: return
        for m,o in((m0,t/4),(m1,-t/4)):
            cx=x0+cos(a)*(s0+s1)/2-sin(a)*o; cy=y0+sin(a)*(s0+s1)/2+cos(a)*o; box(m,cx,cy,z0,s1-s0,t/2,zt-z0,rot=r,kind=1)
    s=0
    for g0,g1,h in sorted(gaps):
        seg(s,g0,0,z1); seg(g0,g1,h,z1); s=g1
        for q in(g0+.02,g1-.02): box('bronze',x0+cos(a)*q,y0+sin(a)*q,0,.04,t+.03,h,rot=r,kind=1)
        box('bronze',x0+cos(a)*(g0+g1)/2,y0+sin(a)*(g0+g1)/2,h-.04,g1-g0,t+.03,.04,rot=r,kind=1)
    seg(s,L,0,z1)
    for o in(1,-1):
        for g0,g1 in zip([0]+[g[1] for g in sorted(gaps)],[g[0] for g in sorted(gaps)]+[L]):
            if g1-g0>.05: m=(g0+g1)/2; box('bronze',x0+cos(a)*m-sin(a)*o*(t/2+.004),y0+sin(a)*m+cos(a)*o*(t/2+.004),0,g1-g0,.012,.07,rot=r,kind=1)
def floorpoly(m,x0,x1,y0,y1,z=0):
    """floor of one room, cut to the glass line"""
    pts=[(p[0],p[1]) for p in outline(-.02,4)]
    for ax,lim,sg in((0,x0,1),(0,x1,-1),(1,y0,1),(1,y1,-1)):
        o=[]
        for i,p in enumerate(pts):
            q=pts[i-1]; a,b=(p[ax]-lim)*sg,(q[ax]-lim)*sg
            if (a>=0)!=(b>=0): t=b/(b-a); o.append((q[0]+(p[0]-q[0])*t,q[1]+(p[1]-q[1])*t))
            if a>=0: o.append(p)
        pts=o
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new((x,y,z)) for x,y in pts]); f.normal_update()
    if f.normal.z<0: f.normal_flip()
    if LO: # small triangles so the floor can appear in a growing ring
        bmesh.ops.triangulate(bm,faces=bm.faces[:]); 
        for lvl in range(5): 
            es=[e for e in bm.edges if e.calc_length()>1.3]
            if es: bmesh.ops.subdivide_edges(bm,edges=es,cuts=1); bmesh.ops.triangulate(bm,faces=bm.faces[:])
    new('floor',bm,m,smooth=0,kind=0)

def shell(plan):
    global KIND
    KIND=1
    pts=[(p[0],p[1]) for p in outline(0)]
    box('walnut',-10.5,3.5,0,4.1,5.0,H,kind=1,bev=.01)                      # lift core
    y=LIFT[1]; box('bronze',-8.43,y,0,.05,1.36,2.44,kind=1); box('brass',-8.40,y-.29,.02,.03,.55,2.34,kind=1); box('brass',-8.40,y+.29,.02,.03,.55,2.34,kind=1); box('dark',-8.384,y,.02,.004,.012,2.34,kind=1)
    if LO: KIND=2; return
    ring('concrete',0,1.6,-.30,.27,kind=9); ring('concrete',0,1.6,H,.30,kind=9); prism('ceiling',pts,H,.12,kind=9); ring('frame',-.07,.05,0,.05,kind=9); ring('frame',-.07,.05,H-.10,.10,kind=9)
    for x,y,nx,ny in along(-.01,1.55): box('frame',x,y,0,.055,.13,H,rot=math.degrees(math.atan2(ny,nx))-90,kind=9)
    ring('frame',1.44,1.49,1.02,.035,kind=9)
    for x,y,nx,ny in along(1.465,1.55): box('frame',x,y,0,.03,.03,1.03,rot=math.degrees(math.atan2(ny,nx))-90,kind=9)
    KIND=2
def sheer(a,b):
    """curtain bundle next to the glass between two points"""
    curtain(*a,*b)

def residence():
    floorpoly('marble',-5.5,12,-1,8.5); floorpoly('marble',-12,-5.5,.6,8.5); floorpoly('herringbone',1,12,-8.5,-1); floorpoly('herringbone',-12,-5.5,-8.5,.6); floorpoly('travertine',-5.5,1,-8.5,-1)
    wall(-5.5,-1,11.95,-1,'plaster','walnut',gaps=[(4.0,5.0,2.35),(7.0,8.1,2.35)]); wall(-11.95,.6,-5.5,.6,'plaster','walnut',gaps=[(5.0,6.0,2.35)]); wall(-5.5,-8.4,-5.5,.6,'plaster','travertine'); wall(1,-8.4,1,-1,'travertine','plaster')
    # living
    art('art_sienna',5.6,-.915,.95,2.5,1.5,0); console(5.6,-.70,0,2.1); vase(4.85,-.70,.84,1,'clay',0); vase(5.15,-.68,.84,.8,'ceramic',1); tablelamp(6.4,-.70,.84)
    X,Y=6.0,4.1; roundsofa(X,Y,1.95,-150,150,9); fireplace(X,Y); sweep('brass',X,Y,.002,2.62,rprof(-.03,.03,-.001,.004,.002,1),0,360,kind=0); cyl('taupe',X,Y,.001,1.45,.012,64,kind=0)
    for a,m in((-120,'sienna'),(-96,'taupe'),(-20,'linen'),(4,'sienna'),(70,'emerald'),(92,'linen'),(130,'sienna')): t=radians(a); pillow(m,X+2.02*cos(t),Y+2.02*sin(t),.46,.44,a+90,tilt=-66)
    halo(X,Y,2.35)
    for a in range(0,360,45): spot(X+3.1*cos(radians(a)),Y+3.1*sin(radians(a)),20)
    for x,y in((2.2,1),(2.2,3.4),(9.8,.6)): spot(x,y,22)
    piano(9.9,1.9,215); plant(11.0,4.4,1.7,40); armchair(2.2,7.1,200,'cognac'); armchair(3.6,7.45,172,'cognac'); sidetable(2.95,6.75); vase(2.95,6.75,.46,.5,'ceramic',1); plant(.9,7.4,1.9,200)
    wall(.55,1.7,.55,4.3,'plaster','plaster',t=.26); art('art_sienna',.42,3.0,1.0,1.15,1.55,270); art('art_green',.68,3.0,1.0,1.15,1.55,90); console(.18,3.0,90); vase(.18,2.55,.84,1,'clay',0); vase(.18,3.0,.84,.95,'brass',2); vase(.2,3.4,.84,.8,'ceramic',1)
    box('travertine',1.0,3.0,0,.42,1.7,.42,bev=.01); vase(1.0,2.5,.42,1.1,'dark',0); vase(1.0,3.5,.42,.9,'clay',1)
    # kitchen + dining
    box('walnut',-8.13,4.75,0,.62,2.5,H-.12); 
    for i in range(1,5): box('dark',-7.815,3.5+i*.5,.02,.006,.006,H-.16)
    for i in range(5): box('brass',-7.80,3.9+i*.5-.05*(i%2*2-1)*0,.95,.014,.014,.55)
    box('black',-7.812,5.25,1.05,.012,.46,.46); box('black',-7.812,5.25,1.56,.012,.46,.36)
    island(-5.3,4.5,2.9,1.08,90); 
    for y in(3.6,4.5,5.4): stool(-4.42,y); pendant(-5.3,y)
    flowers(-5.35,5.35,.94,2.1,60)
    dining(-1.55,5.85,2.3,1.05,90,3); pendant(-1.55,5.3,1.85,.16,12); pendant(-1.55,6.3,1.70,.16,12); plant(-3.4,7.6,1.6,90)
    strip(-6.7,1.3,-6.7,7.6); strip(-.4,1.2,-.4,1.55); strip(-3.4,1.2,-3.4,7.8)
    for x,y in((-7.2,1.7),(-5,1.7),(-2.4,1.6),(-7.2,6.8),(-4.4,6.9),(-2.6,3.4)): spot(x,y,22)
    # master
    rugat(6.6,-4.05,3.9,2.9,0); box('onyx_amber',6.6,-1.13,.95,2.3,.04,1.5,kind=1); 
    for q in((6.6,-1.13,.92,2.36,.06,.03),(6.6,-1.13,2.45,2.36,.06,.03),(5.435,-1.13,.92,.03,.06,1.56),(7.765,-1.13,.92,.03,.06,1.56)): box('brass',*q,kind=1)
    bed(6.6,-1.20,180); strip(1.3,-1.32,11.3,-1.32); armchair(9.9,-4.4,75); armchair(9.5,-5.9,48); sidetable(10.35,-5.35); floorlamp(10.6,-3.1); plant(9.7,-1.75,1.6,10); plant(1.7,-7.4,1.5,120)
    for x,y in((2.6,-2.6),(4.6,-2.6),(8.8,-2.6),(3.4,-5),(6.6,-5.8),(9.4,-4.9)): spot(x,y,17)
    curtain(1.25,-8.33,2.7,-8.33); curtain(11.80,-1.25,11.80,-2.3); box('walnut',1.42,-3.6,.35,.42,1.9,.5,bev=.008); art('art_green',1.08,-3.6,1.15,1.0,1.35,90); vase(1.42,-3.1,.85,.8,'ceramic',0)
    # guest
    rugat(-8.7,-2.4,3.3,2.5); bed(-8.7,.42,180,1.7,'emerald',None); strip(-11.7,.28,-6.6,.28); armchair(-10.7,-3.9,250,'cognac'); plant(-10.6,-5.0,1.5,30); art('art_sienna',-5.6,-3.0,1.05,1.05,1.4,270); box('walnut',-5.85,-3.0,.4,.42,1.7,.4,bev=.008); tablelamp(-5.85,-3.6,.8); vase(-5.85,-2.6,.8,.9,'dark',1)
    for x,y in((-10.4,-1),(-7,-1),(-9,-3.4),(-6.9,-5),(-8.2,-6.4)): spot(x,y,17)
    curtain(-5.75,-8.33,-7.0,-8.24); curtain(-11.83,.35,-11.83,-.7)
    # spa bath
    prof=[(0,.06),(.36,.06),(.42,.10),(.47,.30),(.52,.55),(.545,.57),(.56,.55),(.52,.30),(.46,.03),(.40,0),(0,0)]; o=lathe('ceramic',-2.3,-6.7,0,prof,72,smooth=80); o.scale=(1.62,.86,1); o=lathe('water',-2.3,-6.7,.40,[(0,0),(.46,0)],48); o.scale=(1.62,.86,1)
    pipe('brass',[(-3.45,-6.7,0),(-3.45,-6.7,.92),(-3.40,-6.7,.98),(-3.2,-6.7,.98),(-3.16,-6.7,.90)],.014)
    box('onyx_green',-5.15,-3.9,.82,.56,2.5,.06,bev=.004); box('walnut',-5.15,-3.9,.42,.50,2.4,.40); box('led',-5.2,-3.9,.40,.3,2.2,.012)
    for y in(-4.45,-3.35): lathe('ceramic',-5.12,y,.88,[(0,.03),(.13,.03),(.20,.12),(.21,.12),(.15,0),(0,0)],40); pipe('brass',[(-5.33,y,.88),(-5.33,y,1.10),(-5.29,y,1.14),(-5.18,y,1.14)],.010)
    box('mirror',-5.40,-3.9,1.18,.02,2.4,1.15,kind=1); box('led',-5.40,-3.9,1.15,.014,2.42,.02,kind=1); box('led',-5.40,-3.9,2.33,.014,2.42,.02,kind=1)
    box('travertine',.35,-6.0,0,.5,1.3,.42,bev=.01); cushion('white',.35,-5.75,.42,.36,.46,.09,puff=.2); cushion('white',.35,-5.75,.50,.34,.44,.08,puff=.2); vase(.35,-6.35,.42,.7,'brass',0); plant(-4.7,-6.7,1.4,70)
    for i in range(4): cyl('white',-1.1+.12*(i%2),-6.0-.13*i,0,.04,.12+.05*(i%3),20); lathe('fire',-1.1+.12*(i%2),-6.0-.13*i,.125+.05*(i%3),[(0,0),(.007,.012),(0,.04)],8)
    for x,y in((-3.6,-2.4),(-3.6,-5),(-1.4,-4),(-2.3,-6.7),(0,-2.4)): spot(x,y,18)
    curtain(-5.3,-8.33,-4.3,-8.33); curtain(.85,-8.33,.0,-8.33)

def penthouse():
    floorpoly('marble',-3,12,0,8.5); floorpoly('marble',-12,-3,.6,8.5); floorpoly('herringbone',-12,-3,-8.5,.6); floorpoly('herringbone',-3,3.4,-8.5,0); floorpoly('travertine',3.4,12,-8.5,0); 
    wall(-11.95,.6,-3,.6,'plaster','walnut',gaps=[(7.3,8.4,2.35)]); wall(-3,.6,-3,0,'plaster'); wall(-3,0,8.0,0,'walnut','plaster',gaps=[(7.0,8.2,2.35),(1.0,2.0,2.35)]); wall(-3,-8.4,-3,0,'plaster','plaster'); wall(3.4,-8.4,3.4,0,'plaster','travertine')
    for i in range(24): box('walnut',8.15+i*.155,0,0,.045,.14,H,kind=1)
    # grand salon
    X,Y=6.2,4.0; rugat(X-.2,Y,5.4,4.2,25); roundsofa(X,Y,1.95,150,330,6); roundsofa(X,Y,1.95,10,100,3)
    for a,m in((165,'sienna'),(200,'linen'),(262,'taupe'),(284,'sienna'),(318,'emerald'),(24,'sienna'),(80,'linen')): t=radians(a); pillow(m,X+2.02*cos(t),Y+2.02*sin(t),.46,.44,a+90,tilt=-66)
    cyl('travertine',X,Y,0,.55,.30,64,b=.02); cyl('brass',X+.55,Y-.45,0,.30,.40,48); vase(X-.1,Y+.1,.30,.55,'clay',0); lathe('brass',X+.55,Y-.45,.40,[(0,.0),(.05,0),(.09,.06),(.09,.12),(.05,.16),(0,.17)],32)
    halo(X,Y,2.45)
    for r,z in((.75,2.25),(.52,2.42)):
        sweep('brass',X,Y,z,r,rprof(-.014,.014,-.02,.02,.006,2),0,360); sweep('led',X,Y,z-.024,r,rprof(-.010,.010,-.004,.004,.002,1),0,360)
        for i in range(4): t=i*pi/2; pipe('brass',[(X+r*cos(t),Y+r*sin(t),z),(X,Y,H-.12)],.003)
    if not LO:
        for i in range(48): t=i*2*pi/48; q=.75 if i%2 else .52; lathe('ceramic',X+q*cos(t),Y+q*sin(t),(2.25 if i%2 else 2.42)-.17-.04*(i%3),[(0,0),(.011,.03),(.007,.10),(0,.13)],10)
    bulb(X,Y,2.05,55,.4)
    for a in range(20,380,45): spot(X+3.2*cos(radians(a)),Y+3.2*sin(radians(a)),20)
    piano(10.0,2.2,215); plant(11.0,4.6,1.7,20); plant(2.4,7.5,2.0,80); art('art_green',6.0,.08,.85,1.7,1.75,0); console(3.2,.32,0,1.7); vase(2.75,.32,.84,1,'clay',0); vase(3.3,.32,.84,.95,'brass',2); vase(3.75,.32,.84,.8,'dark',1); armchair(1.3,6.4,215,'cognac'); sidetable(1.0,7.3)
    strip(.3,.35,.3,8.0); strip(1.0,.35,7.9,.35)
    # dining gallery + bar
    dining(-3.7,5.4,4.3,1.15,0,6); 
    for x in(-5.2,-4.2,-3.2,-2.2): pendant(x,5.4,1.80+.1*(int(x*10)%2),.14,11)
    box('walnut',-7.95,4.75,0,.42,2.6,H-.1); 
    for i in range(4):
        z=.95+.48*i; box('brass',-7.70,4.75,z,.34,2.4,.02); box('led',-7.83,4.75,z+.44,.02,2.3,.012)
        for j in range(9): vase(-7.68,3.72+j*.255,z+.02,.42+.12*((i*3+j)%3)*.5,('cognac','dark','clay','onyx_green','brass','ceramic')[(i*5+j*2)%6],(i+j)%3)
    box('onyx_green',-6.72,3.0,.98,.55,2.3,.05,bev=.004); box('walnut',-6.72,3.0,.05,.45,2.2,.93); box('led',-6.47,3.0,.955,.012,2.1,.012)
    for y in(2.3,3.0,3.7): stool(-6.1,y)
    art('art_sienna',-5.2,.68,.95,1.25,1.6,0); plant(-.7,7.6,1.8,0); plant(-6.7,7.2,1.6,140); strip(-6.0,1.2,-.6,1.2); strip(-6.4,7.7,-1,7.7)
    for x,y in((-7.0,1.7),(-4.6,2.6),(-2.2,2.2),(-6.4,6.6),(-3.7,3.6),(-1,4.6)): spot(x,y,20)
    # sky spa
    X,Y=7.7,-4.6; D=[(3.9,-7.9),(5.0,-8.35)]
    pts=[(X-2.5,Y-2.4),(X+1.7,Y-2.55),(X+2.6,Y-1.6),(X+2.9,Y+2.35),(X+2.6,Y+2.6),(X-2.2,Y+2.6),(X-2.5,Y+2.3)]
    bm=bmesh.new(); seg=24 if LO else 72; import bisect
    n=len(pts); per=[math.dist(pts[i],pts[(i+1)%n]) for i in range(n)]
    def ray(t):
        dx,dy=cos(t),sin(t); best=9
        for i in range(n):
            (ax,ay),(bx,by)=pts[i],pts[(i+1)%n]; ax-=X;bx-=X;ay-=Y;by-=Y; ex,ey=bx-ax,by-ay; q=dx*ey-dy*ex
            if abs(q)<1e-9: continue
            u=(ax*ey-ay*ex)/q; w=(ax*dy-ay*dx)/q
            if u>0 and -1e-6<=w<=1+1e-6: best=min(best,u)
        return best
    R=[]
    for i in range(seg): t=2*pi*i/seg; r=ray(t); R.append([bm.verts.new((q*cos(t),q*sin(t),z)) for q,z in((1.62,.5),(r-.02,.5),(r,.48),(r,0))])
    for A,B in zip(R,R[1:]+R[:1]):
        for j in range(3): bm.faces.new((A[j],A[j+1],B[j+1],B[j]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); new('pooldeck',bm,'deck',(X,Y,0))
    lathe('travertine',X,Y,.49,[(1.62,0),(1.64,.03),(1.60,.05),(1.48,.05),(1.45,.02),(1.45,-.12)],96); lathe('pooltile',X,Y,-.35,[(1.46,.86),(1.46,.35),(1.05,.35),(1.05,0),(0,0)],72); lathe('water',X,Y,.46,[(0,0),(1.455,0)],72)
    sweep('led',X,Y,.05,1.44,rprof(-.012,.012,-.012,.012,.004,1),0,360); bulb(X,Y,.25,60,.3)
    for i in range(2): box('deck',X-2.75-.3*i,Y+.4,0,.32,1.6,.33-.165*i,bev=.006)
    for i in range(5): h=.12+.06*(i*2%3); cyl('white',X-1.9+.17*(i%3),Y-1.9+.15*(i%2)+.03*i,.5,.045,h,20); lathe('fire',X-1.9+.17*(i%3),Y-1.9+.15*(i%2)+.03*i,.5+h,[(0,0),(.007,.012),(0,.04)],8)
    cushion('white',X+1.9,Y+2.0,.5,.5,.36,.10,puff=.2); cushion('white',X+1.9,Y+2.0,.59,.46,.33,.09,puff=.2); plant(X+2.35,Y+1.2,1.0,60,.5)
    halo(X,Y,2.0); plant(4.1,-7.5,1.6,20); vase(4.0,-3.0,0,1.6,'clay',0); vase(4.05,-3.5,0,1.2,'dark',1); strip(3.65,-8.2,3.65,-.2)
    for x,y in((4.4,-1.2),(4.4,-4.6),(4.4,-7.2),(7.7,-1.1),(10.4,-2),(7.7,-7.8)): spot(x,y,16)
    curtain(11.80,-.35,11.80,-1.3)
    # master suite
    rugat(-8.4,-2.5,3.9,2.9); box('onyx_amber',-8.4,.47,.95,2.5,.04,1.5,kind=1)
    for q in((-8.4,.47,.92,2.56,.06,.03),(-8.4,.47,2.45,2.56,.06,.03),(-9.665,.47,.92,.03,.06,1.56),(-7.135,.47,.92,.03,.06,1.56)): box('brass',*q,kind=1)
    bed(-8.4,.40,180,2.05,'taupe','sienna'); strip(-11.7,.28,-3.2,.28); armchair(-10.6,-4.5,265); armchair(-9.6,-6.1,310); sidetable(-10.4,-5.6); floorlamp(-11.1,-3.5); plant(-5.2,-7.3,1.6,30); art('art_green',-3.1,-4.0,1.05,1.05,1.45,270); box('walnut',-3.36,-4.0,.4,.42,1.9,.4,bev=.008); vase(-3.36,-3.5,.8,.9,'brass',2); tablelamp(-3.36,-4.6,.8)
    for x,y in((-11,-1),(-5.4,-1),(-8.4,-4),(-5.2,-4),(-7,-6.6)): spot(x,y,17)
    curtain(-3.2,-8.33,-4.6,-8.33); curtain(-11.83,.35,-11.83,-.7)
    # dressing room (seen from above only)
    box('walnut',-2.65,-4.4,0,.55,7.0,H-.3); box('walnut',3.05,-4.6,0,.55,6.4,H-.3); box('onyx_green',.2,-4.2,.86,1.0,2.4,.05); box('walnut',.2,-4.2,0,.9,2.3,.86); 
    for i in range(7): box('brass',-2.36,-7.4+i,.95,.012,.012,.6); box('brass',2.76,-7.4+i*.95,.95,.012,.012,.6)
    for y in(-2,-4.2,-6.4): spot(.2,y,18)
    curtain(-2.2,-8.33,-1.2,-8.33); curtain(1.6,-8.33,2.6,-8.33)

# ---------- finishing ----------
def boxuv(o):
    me=o.data; tile=me.materials[0].get('tile',(1,1)); l=me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); mw=o.matrix_world.copy(); R=mw.to_3x3()
    s=o.scale; flat=o['kind'] in(0,); 
    for p in me.polygons:
        n=p.normal; ax=max(range(3),key=lambda i:abs(n[i]))
        for li in p.loop_indices:
            v=me.vertices[me.loops[li].vertex_index].co; w=(mw@v) if flat else Vector((v.x*s.x,v.y*s.y,v.z*s.z)); 
            u=(w.x,w.y) if ax==2 else ((w.x,w.z) if ax==1 else (w.y,w.z))
            if not flat: u=(u[0]+o['c'][0]*.37,u[1]+o['c'][1]*.23)
            l.data[li].uv=(u[0]/tile[0],u[1]/tile[1])
def build(plan,lo=False):
    global LO; LO=lo; shell(plan); (residence if plan=='residence' else penthouse)(); bpy.context.view_layer.update()
    for o in list(S.collection.objects):
        if o.type!='MESH': o.lightgroup='lamps'; continue
        if not o['uvfit']: boxuv(o)
        elif not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
        o.data.uv_layers[0].name='UVMap'; o.lightgroup='lamps'
def lights(sky=1.0,sun=4.0,ceiling=True):
    vl=S.view_layers[0]
    for g in('sky','sun','lamps'):
        if g not in vl.lightgroups: vl.lightgroups.add(name=g)
    w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.lightgroup='sky'; N=w.node_tree.nodes; L=w.node_tree.links; tc=N.new('ShaderNodeTexCoord'); sp=N.new('ShaderNodeSeparateXYZ'); mr=N.new('ShaderNodeMapRange'); mr.inputs[1].default_value=-1; r=N.new('ShaderNodeValToRGB'); e=r.color_ramp.elements
    e[0].position=0; e[0].color=(.09,.10,.05,1); e[1].position=1; e[1].color=(.75,.75,.75,1)
    for p,c in((.49,(.13,.14,.09,1)),(.505,(1.15,1.15,1.15,1)),(.6,(1,1,1,1))): x=e.new(p); x.color=c
    L.new(tc.outputs['Generated'],sp.inputs[0]); L.new(sp.outputs[2],mr.inputs[0]); L.new(mr.outputs[0],r.inputs[0]); L.new(r.outputs[0],N['Background'].inputs[0]); N['Background'].inputs[1].default_value=sky
    if sun:
        l=bpy.data.lights.new('sun','SUN'); l.energy=sun; l.angle=radians(1.2); o=bpy.data.objects.new('sun',l); o.rotation_euler=Vector(P['sunDir']).to_track_quat('Z','Y').to_euler(); S.collection.objects.link(o); o.lightgroup='sun'
def engine(spp):
    S.render.engine='CYCLES'; c=S.cycles; c.device='CPU'; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.max_bounces=7; c.diffuse_bounces=4; c.glossy_bounces=4; c.transmission_bounces=6; c.transparent_max_bounces=10; c.sample_clamp_indirect=6; c.caustics_reflective=False; c.caustics_refractive=False; c.blur_glossy=.6; c.use_light_tree=True; S.render.film_transparent=True; S.view_settings.view_transform='AgX'; S.render.use_persistent_data=True
def camera(room,pano=True):
    cd=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',cd); S.collection.objects.link(o); S.camera=o; o.location=room['eye']; cd.clip_start=.02
    if pano: cd.type='PANO'; cd.panorama_type='EQUIRECTANGULAR'; o.rotation_euler=(pi/2,0,0)
    else: cd.lens=17; o.rotation_euler=(radians(86),0,radians(-room['heading']))

if __name__=='__main__':
    plan,mode=sys.argv[1:3]; rooms={r['id']:r for r in P['plans'][plan]['rooms']}
    if mode=='view':
        build(plan); lights(sky=.35,sun=.6); engine(int(sys.argv[4])); camera(rooms[sys.argv[3]],False); S.render.film_transparent=False; S.render.resolution_x,S.render.resolution_y=960,540; S.cycles.use_denoising=True; S.view_settings.exposure=.3; S.render.filepath=sys.argv[5]; bpy.ops.render.render(write_still=True)
    if mode=='top':
        build(plan,True); lights(sky=.6,sun=0); engine(int(sys.argv[3])); cd=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',cd); S.collection.objects.link(o); S.camera=o; o.location=(4,-24,24); o.rotation_euler=(radians(44),0,radians(9)); cd.lens=38; S.render.film_transparent=False; S.render.resolution_x,S.render.resolution_y=1100,800; S.cycles.use_denoising=True; S.render.filepath=sys.argv[4]; bpy.ops.render.render(write_still=True); print('TRIS',sum(len(o.data.polygons) for o in S.objects if o.type=='MESH'))

    def render(path): S.render.filepath=path; bpy.ops.render.render(write_still=True)
    def denoised_layers(path):
        """three light groups, denoised apart, in one EXR"""
        vl=S.view_layers[0]; vl.cycles.denoising_store_passes=True; S.cycles.use_denoising=False
        g=bpy.data.node_groups.new('comp','CompositorNodeTree'); S.compositing_node_group=g; rl=g.nodes.new('CompositorNodeRLayers'); fo=g.nodes.new('CompositorNodeOutputFile'); fo.directory=os.path.dirname(path)+'/'; fo.file_name=os.path.basename(path)
        fo.format.media_type='MULTI_LAYER_IMAGE'; fo.format.file_format='OPEN_EXR_MULTILAYER'; fo.format.color_depth='16'; fo.format.exr_codec='ZIP'
        for k in('sky','sun','lamps'):
            d=g.nodes.new('CompositorNodeDenoise'); g.links.new(rl.outputs['Combined_'+k],d.inputs[0]); g.links.new(rl.outputs['Denoising Albedo'],d.inputs['Albedo']); g.links.new(rl.outputs['Denoising Normal'],d.inputs['Normal']); it=fo.file_output_items.new('RGBA',k); g.links.new(d.outputs[0],fo.inputs[k])
        fo.file_output_items.new('FLOAT','alpha'); g.links.new(rl.outputs['Alpha'],fo.inputs['alpha'])
        o=g.nodes.new('NodeGroupOutput'); g.interface.new_socket('Image',in_out='OUTPUT',socket_type='NodeSocketColor'); g.links.new(rl.outputs[0],o.inputs[0])
        S.render.image_settings.file_format='JPEG'; render(path+'_preview.jpg')
    if mode=='pano':
        room,w,spp,out=sys.argv[3],int(sys.argv[4]),int(sys.argv[5]),sys.argv[6]; build(plan); lights(); engine(spp); camera(rooms[room]); S.render.resolution_x,S.render.resolution_y=w,w//2; denoised_layers(f'{out}/{plan}_{room}')
    if mode=='bake':
        import numpy as np; from PIL import Image
        size,spp,out=int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]; build(plan,True); engine(spp); lights(sky=1,sun=0)
        for m in bpy.data.materials:   # curtains etc. bake as plain cloth
            pass
        keep=[]
        for o in list(S.objects):
            if o.type!='MESH' or o['kind']==9: continue
            me=o.data; k=o['kind']; a=me.attributes.new('_wave','FLOAT_VECTOR','POINT'); c=o['c']; a.data.foreach_set('vector',[q for _ in me.vertices for q in(c[0],-c[1],k)])
            while len(me.uv_layers)>1: me.uv_layers.remove(me.uv_layers[-1])
            me.uv_layers.new(name='LM'); keep.append(o)
        bpy.ops.object.select_all(action='DESELECT'); 
        for o in keep: o.select_set(True)
        bpy.context.view_layer.objects.active=keep[0]; bpy.ops.object.join(); J=bpy.context.view_layer.objects.active; J.name=plan; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
        J.data.uv_layers.active=J.data.uv_layers['LM']; J.data.uv_layers['UVMap'].active_render=True
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=radians(60),island_margin=.0012,area_weight=0,correct_aspect=False,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
        for sl in J.material_slots:
            nt=sl.material.node_tree
        img=bpy.data.images.new('bake',size,size,float_buffer=True,alpha=False); img.colorspace_settings.name='Non-Color'
        for sl in J.material_slots:
            nt=sl.material.node_tree; n=nt.nodes.new('ShaderNodeTexImage'); n.image=img; nt.nodes.active=n
        ceil=prism('ceiling',[(p[0],p[1]) for p in outline(0)],H,.1,kind=9); ceil.visible_camera=False
        lamps=[o for o in S.objects if o.type=='LIGHT']; nine=[o for o in S.objects if o.type=='MESH' and o!=J]; em=[(m.node_tree.nodes['Principled BSDF'],m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value) for m in bpy.data.materials if m.node_tree and 'Principled BSDF' in m.node_tree.nodes]
        bpy.ops.object.select_all(action='DESELECT'); J.select_set(True); bpy.context.view_layer.objects.active=J; bk=S.world.node_tree.nodes['Background']
        def bake(name,sky):
            bk.inputs[1].default_value=1 if sky else 0
            for o in lamps+nine: o.hide_render=sky
            for b,v in em: b.inputs['Emission Strength'].default_value=0 if sky else v
            bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=6,use_clear=True)
            a=np.empty(size*size*4,np.float32); img.pixels.foreach_get(a); a=a.reshape(size,size,4)[::-1,:,:3]; np.save(f'{out}/{plan}_{name}.npy',a)
        bake('lamps',False); bake('sky',True)
        for b,v in em: b.inputs['Emission Strength'].default_value=v
        # hand over: our own surfaces travel by name only, scans keep small pictures
        for sl in J.material_slots:
            m=sl.material
            if m.name in MATS: q=bpy.data.materials.new('S_'+m.name); sl.material=q
        J['kind']=0; bpy.ops.object.select_all(action='DESELECT'); J.select_set(True); f=f'{out}/{plan}.glb'
        bpy.ops.export_scene.gltf(filepath=f,use_selection=True,export_attributes=True,export_extras=False,export_yup=True); print('GLB',os.path.getsize(f)//1024,'KB',len(J.data.polygons))
