"""Four skies with ray-marched clouds: 3:30 PM, 5:40 PM, 7:45 PM, 9:40 PM. Upper half only, encoded like the rooms.
python tools/sky.py [width]"""
import numpy as np, os, sys
from numba import njit, prange
from PIL import Image
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/assets/sky'); os.makedirs(OUT,exist_ok=True)
W=int(sys.argv[1]) if len(sys.argv)>1 else 4096; H=W//4; SAZ=np.degrees(np.arctan2(.72,-.62))
def fft3(n,scale,seed,b): 
    r=np.random.default_rng(seed); f=np.fft.rfftn(r.standard_normal((n,)*3)); k=np.fft.fftfreq(n)*n; kz=np.fft.rfftfreq(n)*n; K=np.sqrt(k[:,None,None]**2+k[None,:,None]**2+kz**2); f*=1/(1+(K/scale)**2)**b; f[0,0,0]=0; x=np.fft.irfftn(f,(n,)*3); return x/x.std()
def worley(n,cells,seed):
    from scipy.spatial import cKDTree
    r=np.random.default_rng(seed); g=np.stack(np.meshgrid(*[np.arange(cells)]*3,indexing='ij'),-1).reshape(-1,3); p=(g+r.random(g.shape))/cells; q=np.stack(np.meshgrid(*[np.arange(n)/n]*3,indexing='ij'),-1).reshape(-1,3); d,_=cKDTree(p,boxsize=1.0000001).query(q,workers=2); return 1-np.clip(d*cells/1.1,0,1).reshape(n,n,n)
w=.6*worley(96,5,1)+.28*worley(96,11,2)+.12*worley(96,22,3); base=(.55*fft3(96,3,4,1.5)*.25+w).astype(np.float32); det=(.65*worley(64,7,5)+.35*worley(64,15,6)).astype(np.float32); cov=fft3(128,3,7,1.6)[0].astype(np.float32)
@njit(fastmath=True)
def tri(a,x,y,z):
    n=a.shape[0]; x=(x%1.)*n; y=(y%1.)*n; z=(z%1.)*n; i=int(x);j=int(y);k=int(z); u=x-i;v=y-j;w=z-k; i%=n;j%=n;k%=n; I=(i+1)%n;J=(j+1)%n;K=(k+1)%n
    return ((a[i,j,k]*(1-w)+a[i,j,K]*w)*(1-v)+(a[i,J,k]*(1-w)+a[i,J,K]*w)*v)*(1-u)+((a[I,j,k]*(1-w)+a[I,j,K]*w)*(1-v)+(a[I,J,k]*(1-w)+a[I,J,K]*w)*v)*u
@njit(fastmath=True)
def bi(a,x,y):
    n=a.shape[0]; x=(x%1.)*n;y=(y%1.)*n;i=int(x);j=int(y);u=x-i;v=y-j;i%=n;j%=n;I=(i+1)%n;J=(j+1)%n; return (a[i,j]*(1-v)+a[i,J]*v)*(1-u)+(a[I,j]*(1-v)+a[I,J]*v)*u
@njit(fastmath=True)
def dens(x,y,h,B,D,C,c,sx,off):
    X=x/sx+off
    k=c+.17*bi(C,X/46000.,y/46000.)
    if k<.02: return 0.
    sh=min(1.,h/.12)*min(1.,(1-h)/.55)
    d=tri(B,X/5200.,y/5200.,h*.23)-(1-k*sh)
    if d<=0: return 0.
    d-=(1-tri(D,X/900.,y/900.,h*1.1))*.17*(1-min(1.,d*3)); return max(0.,d)*sh
@njit(parallel=True,fastmath=True)
def march(W,H,B,D,C,c,sx,off,sd,ext,lo,hi):
    out=np.zeros((H,W,3),np.float32); R=6360e3   # light, height-weighted ambient, transmittance
    for j in prange(H):
        el=(1-(j+.5)/H)*np.pi/2; s=np.sin(el); q=np.cos(el); t0=-R*s+np.sqrt(R*R*s*s+2*R*lo+lo*lo); t1=-R*s+np.sqrt(R*R*s*s+2*R*hi+hi*hi)
        for i in range(W):
            if t0>90000: out[j,i,2]=1; continue
            az=((i+.5)/W-.5)*2*np.pi; dx=np.sin(az)*q; dy=np.cos(az)*q; T=1.; L=0.; A=0.; n=56; T1=min(t1,t0+16000); st=(T1-t0)/n; t=t0+st*(((i*7919+j*104729)%977)/977.)
            for a in range(n):
                x=dx*t;y=dy*t; z=np.sqrt(x*x+y*y+(R+s*t)**2)-R; h=(z-lo)/(hi-lo)
                if 0<h<1:
                    d=dens(x,y,h,B,D,C,c,sx,off)
                    if d>0:
                        od=0.; l=70.
                        for b in range(6):
                            hh=h+sd[2]*l/(hi-lo)
                            if hh>=1 or hh<=0: break
                            od+=dens(x+sd[0]*l,y+sd[1]*l,hh,B,D,C,c,sx,off)*l*.62; l*=1.75
                        li=.72*np.exp(-od*ext)+.28*np.exp(-od*ext*.22); li*=1-.55*np.exp(-d*9.)
                        a_=1-np.exp(-d*st*ext); L+=T*a_*li; A+=T*a_*(.35+.65*h); T*=1-a_
                        if T<.01: break
                t+=st
            f=np.exp(-t0/38000.); out[j,i,0]=L*f; out[j,i,1]=A*f; out[j,i,2]=1-(1-T)*f
    return out
az=((np.arange(W)+.5)/W-.5)*2*np.pi; el=(1-(np.arange(H)+.5)/H)*90; dA=np.abs((np.degrees(az)-SAZ+180)%360-180); E,Z=np.meshgrid(el,dA,indexing='ij')
def grad(st): e=[s[0] for s in st]; return np.stack([np.interp(E,e,[s[1][k] for s in st]) for k in range(3)],-1)
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def cosg(sel): s=np.radians(sel); return np.sin(np.radians(E))*np.sin(s)+np.cos(np.radians(E))*np.cos(s)*np.cos(np.radians(Z))
def hg(c,g): return (1-g*g)/(1+g*g-2*g*c)**1.5
HRS=[
 dict(n='afternoon',sel=36,O=[(0,(.60,.72,.84)),(4,(.44,.61,.84)),(12,(.26,.46,.80)),(35,(.11,.27,.62)),(90,(.05,.15,.44))],S=[(0,(.92,.88,.80)),(6,(.78,.80,.80)),(16,(.50,.64,.82)),(40,(.20,.38,.70)),(90,(.05,.15,.44))],cov=.30,sx=1.3,off=.12,sun=(2.5,2.38,2.2),amb=(.50,.58,.70),lo=1500,hi=2700,ext=.020),
 dict(n='golden',sel=11,O=[(0,(.74,.76,.78)),(4,(.56,.68,.82)),(12,(.34,.54,.82)),(32,(.17,.35,.68)),(90,(.06,.16,.45))],S=[(0,(1.55,.88,.40)),(6,(1.25,.80,.44)),(16,(.78,.74,.68)),(36,(.32,.47,.70)),(90,(.06,.16,.45))],cov=.10,sx=1.35,off=.20,sun=(1.95,1.50,1.10),amb=(.46,.50,.60),lo=1700,hi=2700,ext=.018),
 dict(n='dusk',sel=2,O=[(0,(.20,.215,.285)),(3,(.245,.24,.31)),(8,(.215,.245,.36)),(16,(.14,.205,.37)),(34,(.065,.13,.315)),(90,(.030,.062,.165))],S=[(0,(1.05,.42,.15)),(4,(.78,.36,.20)),(11,(.50,.31,.32)),(26,(.21,.23,.36)),(50,(.08,.125,.265)),(90,(.030,.062,.165))],cov=.45,sx=2.8,off=.31,sun=(.50,.29,.27),amb=(.095,.118,.205),lo=2300,hi=3100,ext=.018),
 dict(n='night',sel=30,O=[(0,(.050,.040,.040)),(5,(.027,.029,.041)),(20,(.011,.017,.034)),(90,(.0035,.0065,.017))],S=[(0,(.032,.034,.048)),(5,(.021,.026,.043)),(20,(.011,.017,.035)),(90,(.0035,.0065,.017))],cov=.33,sx=2.2,off=.80,sun=(.020,.024,.034),amb=(.012,.014,.022),lo=2000,hi=2800,ext=.018)]
for h in HRS:
    if len(sys.argv)>2 and h['n'] not in sys.argv[2:]: continue
    k=smooth(150 if h['n']!='golden' else 95,5,Z)[...,None] if h['n']!='dusk' else smooth(135,5,Z)[...,None]; sky=grad(h['O'])*(1-k)+grad(h['S'])*k; c=cosg(h['sel']); s=np.radians(h['sel']); a=np.radians(SAZ); sd=np.array([np.sin(a)*np.cos(s),np.cos(a)*np.cos(s),np.sin(s)])
    if h['n'] in('afternoon','golden'): sky+=np.array(h['sun'])*(.055*hg(c,.78)*.25+.9*np.exp(-(1-c)*900))[...,None]
    m=march(W,H,base,det,cov,h['cov'],h['sx'],h['off'],sd,h['ext'],h['lo'],h['hi']); ph=.55+.32*np.minimum(hg(c,.62),3.2)
    if h['n']=='dusk': ph=.25+1.5*smooth(120,10,Z)*smooth(50,3,E)
    haze=sky[-H//18][None]*.0+sky; cl=np.array(h['sun'])*(m[...,0]*ph)[...,None]+np.array(h['amb'])*m[...,1:2]*1.05
    img=sky*m[...,2:]+cl*1.0+haze*(1-m[...,2:])*.12
    if h['n']=='night':
        r=np.random.default_rng(2); n=int(W*W/9000); sj=((1-np.arcsin(r.random(n))/(np.pi/2))*(H-1)).astype(int); si=r.integers(0,W,n); img[sj,si]+=(r.random(n)**7*.55*smooth(4,22,el[sj])*m[sj,si,2])[:,None]*(.8+.3*r.random((n,3)))
    x=np.maximum(img,0); x=(x/(1+x))**(1/2.2); x+=(np.random.default_rng(1).random(x.shape)-.5)/255
    Image.fromarray((x*255+.5).clip(0,255).astype(np.uint8)).save(f"{OUT}/{h['n']}.webp",quality=86,method=5); print(h['n'],os.path.getsize(f"{OUT}/{h['n']}.webp")//1024,'KB')
