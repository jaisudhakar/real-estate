"""The golf course as distance maps, and where every tree stands. x = east, z = south (three.js)."""
import numpy as np, os, json
from PIL import Image
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter, zoom
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
PUB=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/assets/land'); os.makedirs(PUB,exist_ok=True)
N=2048; HALF=820; r=np.random.default_rng(11); g=(np.arange(N)+.5)/N*2*HALF-HALF; X,Z=np.meshgrid(g,g)
def seg(pts,wid,n=60):
    """distance to a thick curve"""
    p=np.array(pts,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]; s=np.linspace(0,t[-1],n); q=np.stack([CubicSpline(t,p[:,k])(s) for k in(0,1)],1) if len(p)>2 else np.stack([np.interp(s,t,p[:,k]) for k in(0,1)],1); return q,np.interp(s/t[-1],np.linspace(0,1,len(wid)),wid)
def stamp(D,q,w):
    lo=((q.min(0)-60+HALF)/(2*HALF)*N).astype(int).clip(0,N); hi=((q.max(0)+60+HALF)/(2*HALF)*N).astype(int).clip(0,N); sx=slice(lo[0],hi[0]); sz=slice(lo[1],hi[1]); x,z=X[sz,sx],Z[sz,sx]; d=np.full(x.shape,1e3)
    for a,b,wa,wb in zip(q,q[1:],w,w[1:]):
        v=b-a; t=(((x-a[0])*v[0]+(z-a[1])*v[1])/(v@v)).clip(0,1); d=np.minimum(d,np.hypot(x-a[0]-v[0]*t,z-a[1]-v[1]*t)-(wa+(wb-wa)*t))
    D[sz,sx]=np.minimum(D[sz,sx],d)
def blob(D,x,z,R,sq=1,rot=0,wob=.18,seed=0):
    q=np.random.default_rng(seed); dx,dz=X-x,Z-z; a=np.arctan2(dz,dx); c,s=np.cos(rot),np.sin(rot); u,v=(dx*c+dz*s),(-dx*s+dz*c)/sq; rr=R*(1+sum(wob/k*np.sin(k*a+q.random()*6.3) for k in(2,3,5))); d=np.hypot(u,v)-rr; np.minimum(D,d*min(1,sq**.5),out=D)
F,G,B,Wt,Pa=[np.full((N,N),1e3) for _ in range(5)]
for i,l in enumerate([(-190,-150,62,.55,.3),(-90,-205,48,.6,-.2),(210,-190,70,.5,.15),(330,-150,48,.7,.5),(-330,90,66,.55,.9),(300,170,58,.6,-.6),(-120,330,60,.5,.1),(90,-430,80,.4,0),(-420,-330,75,.5,.4),(520,-330,80,.5,-.3),(150,420,55,.6,.6)]): blob(Wt,*l[:3],l[3],l[4],.16,i)
holes=[[(-70,-70),(-140,-85),(-240,-70)],[(-270,-40),(-290,-130),(-250,-250)],[(-230,-290),(-130,-300),(-20,-290)],[(20,-270),(60,-190),(50,-90)],[(90,-80),(150,-100),(260,-95)],[(300,-70),(370,-40),(390,60)],[(380,100),(330,90),(200,80)],[(170,120),(180,200),(230,270)],[(200,300),(100,330),(-20,300)],[(-50,270),(-90,200),(-80,120)],[(-110,90),(-190,110),(-250,170)],[(-290,190),(-300,280),(-220,380)],[(-440,60),(-450,-60),(-430,-190)],[(-380,-420),(-250,-400),(-90,-390)],[(30,-360),(160,-330),(300,-300)],[(400,-250),(440,-150),(460,-20)],[(470,60),(450,180),(380,280)],[(330,330),(280,430),(120,520)]]
for i,h in enumerate(holes):
    q,w=seg(h,[9,15+4*r.random(),17,15,11]); stamp(F,q,w); e=q[-1]+(q[-1]-q[-4])/np.linalg.norm(q[-1]-q[-4])*10; blob(G,*e,11+2*r.random(),.8,r.random()*3,.10,i+50); blob(F,*e,16,.85,1,.1,i+90); t=q[0]; blob(G,*t,5,.6,r.random()*3,.03,i+70)
    for k in range(3+i%2): a=r.random()*6.3; blob(B,*(e+np.array([np.cos(a),np.sin(a)])*(19+r.random()*4)),5+2.5*r.random(),.6,r.random()*3,.2,i*7+k+200)
    m=q[int(len(q)*(.45+.3*r.random()))]; n=np.array([-(q[-1]-q[0])[1],(q[-1]-q[0])[0]]); n=n/np.linalg.norm(n)*(1 if i%2 else -1); blob(B,*(m+n*20),6.5+3*r.random(),.55,r.random()*3,.22,i+300)
    q2,w2=seg([tuple(p+n*(29 if i%2 else -29)) for p in q[::12]],[1.25,1.25]); stamp(Pa,q2,w2)
plaza=np.maximum(np.abs(X)-58,np.abs(Z-32)-62)   # tower, podium, court
for D in(F,G,B): D[:]=np.maximum(D,-(plaza-6))
F=np.maximum(F,-(Wt-3)); G=np.maximum(G,-(Wt-3)); B=np.maximum(B,-(Wt-2)); Pa=np.maximum(np.maximum(Pa,-(Wt-1)),-(plaza-1)); Rd=np.full((N,N),1e3)
for p in([(0,64),(0,84),(0,104)],[(-900,150),(-420,128),(-200,112),(0,108),(210,112),(430,126),(900,150)]): stamp(Rd,*seg(p,[4.2,4.2],160))
enc=lambda d:(.5+d/32).clip(0,1)
def sv(n,a): Image.fromarray((np.stack(a,-1)*255+.5).astype(np.uint8)).save(f'{PUB}/{n}.webp',quality=90,method=5); print(n,os.path.getsize(f'{PUB}/{n}.webp')//1024,'KB')
sv('map_a',[enc(F),enc(Wt),enc(B)]); sv('map_b',[enc(G),enc(Pa),enc(Rd)])
# planting
M=9000; ang=r.random(60000)*6.283; rad=np.sqrt(r.random(60000))*1150; P=np.stack([rad*np.cos(ang),rad*np.sin(ang)],1); ix=((P+HALF)/(2*HALF)*N).astype(int); ins=((ix>=0)&(ix<N)).all(1); ic=ix.clip(0,N-1); at=lambda D:np.where(ins,D[ic[:,1],ic[:,0]],99)
nz=gaussian_filter(r.standard_normal((256,256)),7,mode='wrap'); nz/=nz.std(); nv=nz[((P[:,1]/9)%256).astype(int),((P[:,0]/9)%256).astype(int)]
ok=(at(F)>5)&(at(G)>9)&(at(B)>4)&(at(Wt)>4)&(at(Pa)>2.5)&(at(Rd)>5)&(at(plaza)>7)&(r.random(len(P))<np.clip(.10+.42*nv+.25*(rad>560),.015,.9)); ok&=~((np.abs(P[:,0])<26)&(P[:,1]>60)&(P[:,1]<240)); P=P[ok]; nv=nv[ok]; at_=at(Wt)[ok]
keep=[];tr=None; o=r.permutation(len(P)); cell={}
for i in o:
    k=tuple((P[i]//7).astype(int)); 
    if any(np.hypot(*(P[i]-P[j]))<6.2 for a in(-1,0,1) for b in(-1,0,1) for j in cell.get((k[0]+a,k[1]+b),[])): continue
    cell.setdefault(k,[]).append(i); keep.append(i)
P=P[keep]; at_=at_[keep]; sp=np.where((at_<26)&(r.random(len(P))<.4),3,r.choice([0,1,2,4],len(P),p=[.34,.22,.32,.12])); sc=.72+.55*r.random(len(P)); sc[sp==4]*=1.3
T=np.stack([P[:,0],P[:,1],sc,sp+r.random(len(P))*.99],1).astype('<f4'); T.tofile(f'{PUB}/trees.bin'); print('trees',len(T))
