"""Grows five plants, photographs each from 8 sides at 2 heights under 6 lights, and exports light 3D versions.
  python tools/trees.py <species|pack> <outdir>"""
import bpy,sys,os,json,math,random,numpy as np
from math import pi,sin,cos,radians
from mathutils import Vector,Matrix
from scipy.spatial import cKDTree
HERE=os.path.dirname(os.path.abspath(__file__)); PUB=HERE+'/../public/assets/'
N=256; SP=['oak','ficus','ghaf','palm','bush']
#        height, crown blobs radius, trunk, leaf len, leaf count, leaf colour a/b, bark
CFG={'oak':dict(h=10,w=5.6,trunk=1.1,n=2300,leaf=.20,k=20,a=(.034,.072,.016),b=(.090,.140,.034),bark=(.10,.075,.055),flat=.98,blobs=19),
 'ficus':dict(h=10.5,w=4.4,trunk=1.3,n=2200,leaf=.18,k=20,a=(.024,.060,.018),b=(.066,.120,.032),bark=(.13,.105,.08),flat=1.15,blobs=17),
 'ghaf':dict(h=6.8,w=4.3,trunk=.6,n=1700,leaf=.15,k=17,a=(.055,.082,.026),b=(.120,.142,.048),bark=(.09,.07,.05),flat=.9,blobs=15),
 'bush':dict(h=1.7,w=1.15,trunk=.12,n=420,leaf=.10,k=16,a=(.040,.095,.025),b=(.10,.165,.045),bark=(.10,.075,.055),flat=.8,blobs=6)}

def grow(c,seed):
    r=np.random.default_rng(seed); H,W=c['h'],c['w']; cz=c['trunk']+(H-c['trunk'])*.48; hz=(H-c['trunk'])*.52; pts=[]
    B=[]
    for i in range(c['blobs']):
        a=i*2.4+r.random()*.7; q=math.sqrt((i+.3)/c['blobs'])*.74; z=cz+hz*(.62*math.sqrt(1-q*q)*(1 if i%3 else -.35)+r.normal()*.08); B.append((W*q*cos(a),W*q*sin(a),z,W*(.30+.13*r.random())))
    for x,y,z,s in B:
        p=r.normal(size=(c['n']//c['blobs'],3)); p/=np.linalg.norm(p,axis=1)[:,None]; p*=(r.random(len(p))**.45*s)[:,None]; p[:,2]*=c['flat']; pts.append(p+[x,y,z])
    A=np.concatenate(pts); A=A[A[:,2]>c['trunk']*.75]; st=H*.028
    P=[np.zeros(3)]; par=[-1]; lean=r.normal(size=2)*.05
    while P[-1][2]<c['trunk']: t=P[-1][2]/c['trunk']; P.append(P[-1]+np.array([lean[0]+.10*sin(t*5+seed),lean[1]+.08*cos(t*4),1])*st); par.append(len(P)-2)
    P=np.array(P); par=list(par)
    for it in range(170):
        if len(A)==0: break
        d,i=cKDTree(P).query(A); m=d<H*.75; 
        if not m.any(): break
        D=np.zeros_like(P); cnt=np.zeros(len(P)); v=(A[m]-P[i[m]]); v/=np.linalg.norm(v,axis=1)[:,None]; np.add.at(D,i[m],v); np.add.at(cnt,i[m],1); g=np.where(cnt>0)[0]
        dd=D[g]+r.normal(size=(len(g),3))*.25+[0,0,.12]; dd/=np.linalg.norm(dd,axis=1)[:,None]; new=P[g]+dd*st
        q,_=cKDTree(P).query(new); ok=q>st*.35
        if not ok.any(): break
        P=np.concatenate([P,new[ok]]); par+=list(g[ok]); A=A[cKDTree(P).query(A)[0]>st*1.25]
    par=np.array(par); ch=[[] for _ in P]
    for i,p in enumerate(par):
        if p>=0: ch[p].append(i)
    rad=np.zeros(len(P))
    for i in range(len(P)-1,-1,-1): rad[i]=(sum(rad[j]**2.35 for j in ch[i]))**(1/2.35) if ch[i] else .011*(H/10+.25)
    return P,par,ch,rad,r
def bark(P,par,rad,seg,minr):
    V=[];F=[]
    for i,p in enumerate(par):
        if p<0 or rad[i]<minr: continue
        a,b=Vector(P[p]),Vector(P[i]); t=(b-a).normalized(); u=t.cross(Vector((.3,1,.1))).normalized(); w=t.cross(u); n=len(V); flare=lambda z:1+.8*math.exp(-z*3.5)
        for q,rr in((a,rad[p] if rad[p]<rad[i]*1.7 else rad[i]*1.15),(b,rad[i])):
            for k in range(seg): V.append(q+(u*cos(k*2*pi/seg)+w*sin(k*2*pi/seg))*rr*flare(q.z))
        F+=[(n+k,n+(k+1)%seg,n+seg+(k+1)%seg,n+seg+k) for k in range(seg)]
    return V,F
def leaves(P,par,ch,rad,c,r,mult=1,size=1):
    tip=[i for i in range(len(P)) if rad[i]<.011*(c['h']/10+.25)*2.6 and P[i][2]>c['trunk']*.9]; V=[];F=[];C=[]; ctr=P[tip].mean(0); ext=np.abs(P[tip]-ctr).max(0)
    for i in tip:
        for _ in range(max(1,int(round(c['k']*mult+r.random()-.5)))):
            o=Vector(P[i])+Vector(r.normal(size=3)*c['h']*.017); out=(Vector((P[i]-ctr)/ext)+Vector((0,0,.5))+Vector(r.normal(size=3)*.75)).normalized(); t=out.cross(Vector(r.normal(size=3))).normalized(); s=t.cross(out); L=c['leaf']*size*(.7+.6*r.random()); n=len(V)
            for a,b,h in((0,0,0),(.45,.24,.05),(1,0,-.10),(.45,-.24,.05)): V.append(o+t*L*a+s*L*b*1.25+out*L*h)
            F.append((n,n+1,n+2,n+3)); e=min(1,float(np.linalg.norm((P[i]-ctr)/ext))); C.append((r.random(),e))
    return V,F,C
def palm(r,lo):
    V=[];F=[];LV=[];LF=[];C=[]; H=8.5; seg=8 if lo else 14; rows=[]
    n=34
    for i in range(n+1):
        t=i/n; rr=(.21+.16*math.exp(-t*9)+.05*(t>.93))*(1+(.07 if i%2 else -.02)); q=len(V); V+= [Vector((.35*t*t+rr*cos(k*2*pi/seg),rr*sin(k*2*pi/seg),t*H)) for k in range(seg)]
        if i: F+=[(q-seg+k,q-seg+(k+1)%seg,q+(k+1)%seg,q+k) for k in range(seg)]
    top=Vector((.35,0,H)); fr=46 if not lo else 30
    for j in range(fr):
        a=j*2.4; e=1.25-1.75*(j/fr)+r.normal()*.06; L=3.3+.4*r.random(); p=top.copy(); d=Vector((cos(a)*cos(e),sin(a)*cos(e),sin(e))); side=Vector((-sin(a),cos(a),0)); m=34 if not lo else 17; pts=[p.copy()]
        for i in range(m): d=(d+Vector((0,0,-.030*(34/m)*(1+i/m)))).normalized(); p=p+d*L/m; pts.append(p.copy())
        for i in range(2,m):
            t=i/m; ll=.62*math.sin(pi*min(1,.18+t*.86))**.7; up=side.cross(pts[i+1]-pts[i]).normalized()
            for s in(-1,1):
                dr=(side*s*1.0+(pts[i+1]-pts[i]).normalized()*.75+up*.32).normalized(); w=(pts[i+1]-pts[i]).normalized()*(.020 if not lo else .042); o=pts[i]; n0=len(LV); LV+=[o-w,o+w,o+dr*ll*.6+w*.8-Vector((0,0,.05)),o+dr*ll-Vector((0,0,.14))]; LF.append((n0,n0+1,n0+2,n0+3)); C.append((r.random(),.35+.6*t))
        for i in range(0,m,2):
            n0=len(V); w=side*.018*(1-i/m*.7); z=Vector((0,0,.02)); V+=[pts[i]-w,pts[i]+w,pts[min(i+2,m)]+w*.9,pts[min(i+2,m)]-w*.9]; F.append((n0,n0+1,n0+2,n0+3))
    return V,F,LV,LF,C
def mesh(name,V,F,m): me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V],[],F); me.materials.append(m); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def build(sp,lo=False):
    bpy.ops.wm.read_factory_settings(use_empty=True); r=np.random.default_rng(4); pal=sp=='palm'
    c=CFG.get(sp) or dict(h=11,a=(.050,.085,.022),b=(.115,.150,.045),bark=(.20,.15,.10))
    if pal: V,F,LV,LF,C=palm(r,lo)
    else: P,par,ch,rad,r=grow(c,{'oak':3,'ficus':8,'ghaf':5,'bush':2}[sp]); V,F=bark(P,par,rad,5 if lo else 9,.028 if lo else 0); LV,LF,C=leaves(P,par,ch,rad,c,r,.22 if lo else 1,2.05 if lo else 1)
    mb=bpy.data.materials.new('bark'); mb.use_nodes=True; b=mb.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c['bark'],1); b.inputs['Roughness'].default_value=.95; b.inputs['Specular IOR Level'].default_value=.1
    ml=bpy.data.materials.new('leaf'); ml.use_nodes=True; ND,L=ml.node_tree.nodes,ml.node_tree.links; at=ND.new('ShaderNodeVertexColor'); at.layer_name='Color'; d=ND['Principled BSDF']; d.inputs['Roughness'].default_value=.55; d.inputs['Specular IOR Level'].default_value=.25; L.new(at.outputs[0],d.inputs['Base Color'])
    tr=ND.new('ShaderNodeBsdfTranslucent'); L.new(at.outputs[0],tr.inputs[0]); mx=ND.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.38; L.new(d.outputs[0],mx.inputs[1]); L.new(tr.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],ND['Material Output'].inputs[0])
    ob=mesh('bark',V,F,mb); ol=mesh('leaf',LV,LF,ml); 
    for p in ob.data.polygons: p.use_smooth=True
    ca=ol.data.color_attributes.new('Color','FLOAT_COLOR','POINT'); col=np.ones((len(LV),4)); q=np.array(C); base=np.array(c['a'])*(1-q[:,:1])+np.array(c['b'])*q[:,:1]
    if lo: base*= (.35+.65*q[:,1:]**1.5)     # the live tree has no real shade inside its crown
    col[:,:3]=np.repeat(base,4,0); ca.data.foreach_set('color',col.ravel()); return ob,ol,c
def shoot(sp,out):
    import OpenEXR
    ob,ol,c=build(sp); S=bpy.context.scene; pts=np.array([v.co for v in ol.data.vertices]+[v.co for v in ob.data.vertices]); R=np.hypot(pts[:,0],pts[:,1]).max(); top=pts[:,2].max(); size=max(2*R,top)*1.03
    S.render.engine='CYCLES'; S.cycles.samples=40; S.cycles.max_bounces=5; S.cycles.diffuse_bounces=3; S.cycles.use_denoising=False; S.render.film_transparent=True; S.render.resolution_x=S.render.resolution_y=N; S.render.use_persistent_data=True; vl=S.view_layers[0]; vl.use_pass_diffuse_color=True; vl.cycles.denoising_store_passes=True
    dirs=dict(r=(1,0,0),u=(0,1,0),f=(0,0,1),l=(-1,0,0),d=(0,-1,0),b=(0,0,-1)); suns={}
    for k in dirs: vl.lightgroups.add(name=k); l=bpy.data.lights.new(k,'SUN'); l.energy=pi; l.angle=radians(12); o=bpy.data.objects.new(k,l); o.lightgroup=k; S.collection.objects.link(o); suns[k]=o
    cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); S.collection.objects.link(cam); S.camera=cam; cd.type='ORTHO'; cd.ortho_scale=size; cd.clip_end=200
    S.render.image_settings.media_type='MULTI_LAYER_IMAGE'; S.render.image_settings.file_format='OPEN_EXR_MULTILAYER'; A=np.zeros((2*N,8*N,4)); B=np.zeros((2*N,8*N,3)); D=B.copy(); lum=lambda x:x@[.3,.59,.11]
    for e,el in enumerate((6,38)):
        for i in range(8):
            a=radians(i*45); el_=radians(el); fw=Vector((-sin(a)*cos(el_),cos(a)*cos(el_),-sin(el_))); ctr=Vector((0,0,size/2)); cam.location=ctr-fw*60; cam.rotation_euler=fw.to_track_quat('-Z','Y').to_euler(); bpy.context.view_layer.update(); M=cam.matrix_world.to_3x3()
            for k,v in dirs.items(): suns[k].rotation_euler=(M@Vector(v)).to_track_quat('Z','Y').to_euler()
            f=f'{out}/t_{sp}.exr'; S.render.filepath=f; bpy.ops.render.render(write_still=True); d={}
            with OpenEXR.File(f,separate_channels=True) as x:
                for j in range(len(x.parts)):
                    for k,v in x.channels(j).items(): d[k.split('ViewLayer.')[-1]]=v.pixels
            g=lambda n:np.stack([d[f'{n}.{q}'] for q in'RGB'],-1); al=d['Combined.A']; w=np.maximum(al,1e-3)[...,None]; alb=g('Denoising Albedo')/w; la=np.maximum(lum(alb),.02); y,x=e*N,i*N
            A[y:y+N,x:x+N,:3]=alb; A[y:y+N,x:x+N,3]=al
            for T,ks in((B,'ruf'),(D,'ldb')):
                for j,k in enumerate(ks): T[y:y+N,x:x+N,j]=(lum(g('Combined_'+k)/w)/la)*(al>.02)
    np.savez_compressed(f'{out}/{sp}.npz',A=A,B=B,D=D,size=size); print(sp,'size',size,'leaves',len(ol.data.polygons),'max',B.max(),np.percentile(B[B>0],[50,95]))
def export(sp):
    ob,ol,c=build(sp,True); 
    f=PUB+f'trees/{sp}.glb'; os.makedirs(PUB+'trees',exist_ok=True); bpy.ops.export_scene.gltf(filepath=f,export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True,export_texcoords=False,export_materials='PLACEHOLDER' if 0 else 'EXPORT'); print(sp,'tris',len(ob.data.polygons)*2+len(ol.data.polygons)*2,os.path.getsize(f)//1024,'KB')
def pack(out):
    from PIL import Image
    from scipy.ndimage import distance_transform_edt as edt
    n=len(SP); A=np.zeros((2*N*n,8*N,4)); B=np.zeros((2*N*n,8*N,3)); D=B.copy(); info={}
    for i,s in enumerate(SP):
        z=np.load(f'{out}/{s}.npz'); info[s]=dict(row=i,size=float(z['size']))
        for T,k in((A,'A'),(B,'B'),(D,'D')): T[i*2*N:(i+1)*2*N]=z[k]
    al=A[...,3]; ix=edt(al<.35,return_distances=False,return_indices=True)     # bleed colours outwards: no dark rims
    half=lambda i,f:i if f=='alpha' else i.resize((i.width//2,i.height//2),3)       # only the outline needs full size
    sv=lambda x,f,q:half(Image.fromarray((x.clip(0,1)*255+.5).astype(np.uint8)),f).save(PUB+f'trees/{f}.webp',quality=q,method=6)
    for T in(A,B,D): T[...,:3]=T[ix[0],ix[1],:3]
    sv(np.sqrt(A[...,:3]/.4),'albedo',84); sv(np.sqrt(B/1.6),'lit_a',84); sv(np.sqrt(D/1.6),'lit_b',84); sv(al,'alpha',86); json.dump(dict(rows=n,species=info),open(HERE+'/../src/data/trees.json','w'),indent=1); print(info)
if sys.argv[1]=='pack': pack(sys.argv[2])
else: shoot(sys.argv[1],sys.argv[2]); export(sys.argv[1])
