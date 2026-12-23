"""Tileable surface pictures, shared by the Blender renders and the website.
Run: python tools/textures.py   ->  public/assets/tex/*.webp"""
import numpy as np, os
from PIL import Image
OUT=os.path.join(os.path.dirname(__file__),'..','public','assets','tex'); os.makedirs(OUT,exist_ok=True)

def noise(n,m,scale,seed,beta=1.8,aniso=(1,1),lo=0):
    """periodic fractal noise; scale = biggest feature, in cycles per tile"""
    r=np.random.default_rng(seed); f=np.fft.rfft2(r.standard_normal((n,m)))
    ky=np.fft.fftfreq(n)[:,None]*n*aniso[1]; kx=np.fft.rfftfreq(m)[None]*m*aniso[0]
    k=np.sqrt(kx*kx+ky*ky); a=1/(1+(k/scale)**2)**(beta/2+.25)
    a[k<lo]=0; a[0,0]=0
    x=np.fft.irfft2(f*a,(n,m)); return x/x.std()
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def mix(a,b,t): return np.asarray(a,float)*(1-t[...,None])+np.asarray(b,float)*t[...,None]
def warp(img,dx,dy):
    from scipy.ndimage import map_coordinates
    n,m=img.shape; y,x=np.mgrid[0:n,0:m].astype(float)
    return map_coordinates(img,[y+dy,x+dx],order=1,mode='wrap')
def save(name,a,q=88):
    a=np.clip(a,0,1); Image.fromarray((a*255+.5).astype(np.uint8)).save(f'{OUT}/{name}.webp',quality=q,method=6); print(name,a.shape)
def normal(name,h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s
    n=np.stack([-dx,dy,np.ones_like(h)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); save(name,n*.5+.5,90)
def veins(n,m,seed,scale,width,w=60,beta=2.2):
    a=noise(n,m,scale,seed,beta); a=warp(a,noise(n,m,3,seed+1,2.4)*w,noise(n,m,3,seed+2,2.4)*w)
    wd=width*(.35+ss(-1.2,1.6,noise(n,m,3,seed+3,2)))
    return np.exp(-np.abs(a)/wd)

def marble():
    n=2048; base=mix([.86,.815,.745],[.80,.735,.645],ss(-1.4,1.8,noise(n,n,2.5,1,2.6)))
    v1=veins(n,n,10,1.6,.028,110); v2=veins(n,n,20,3.5,.02,60); v3=veins(n,n,30,7,.02,30)
    c=mix(base,[.52,.42,.31],np.clip(v1*.62+v2*.30+v3*.13,0,.8)[...])if 0 else base*(1-np.clip(v1*.62+v2*.3+v3*.13,0,.8)[...,None])+np.array([.55,.44,.325])*np.clip(v1*.62+v2*.3+v3*.13,0,.8)[...,None]
    c*=1+.012*noise(n,n,200,5,1)[...,None]
    # 4 slabs per 4 m tile (2 x 2, each 2 m): shift the pattern per slab, thin joints
    h=n//2; o=c.copy()
    for i,(a,b,fl) in enumerate([(0,0,1),(700,300,-1),(300,900,1),(1200,500,-1)]):
        y,x=(i//2)*h,(i%2)*h; s=np.roll(c,(a,b),(0,1))[:h,:h][:, ::fl]; o[y:y+h,x:x+h]=s*(1+[0,.02,-.02,.01][i])
    j=np.ones((n,n)); 
    for k in (0,h): j[k:k+2]=.72; j[:,k:k+2]=.72
    save('marble',o*j[...,None])
def grain(n,m,seed,ring=16):
    """wood grain running along the x axis"""
    y,x=np.mgrid[0:n,0:m]; w=noise(n,m,2,seed,2.6,aniso=(5,1))
    r=np.sin((y/n*ring+w*1.1)*2*np.pi)*.5+.5
    f=noise(n,m,90,seed+1,1.0,aniso=(26,1)); p=noise(n,m,160,seed+2,.7,aniso=(18,1))
    return np.clip(.45*r+.16*f+.35,0,1), ss(1.1,2.2,p)
def herringbone():
    n=2048; cells=20; k=5; c=n/cells
    g,p=grain(2048,2048,40,26)
    Y,X=np.mgrid[0:n,0:n]; i=(X/c).astype(int); j=(Y/c).astype(int); d=(i-j)%(2*k); hor=d<k
    along=np.where(hor,(X/c-i)+d,(Y/c-j)+(2*k-1-d)); across=np.where(hor,Y/c-j,X/c-i)
    pid=np.where(hor,((i-d)%cells)*37+j*101,((j-(2*k-1-d))%cells)*53+i*89+7)
    rr=np.random.default_rng(3); T=rr.random((8000,3)); t=T[pid%8000]
    u=((along*c+t[...,0]*2048).astype(int))%2048; v=((across*c*1.0+t[...,1]*2048).astype(int))%2048
    G=g[v,u]; P=p[v,u]
    col=mix([.20,.105,.055],[.43,.255,.145],G)*(.74+.5*t[...,2:3]); col*=1-.35*P[...,None]
    e=np.minimum(np.minimum(across,1-across)*c,np.minimum(along,k-along)*c); col*=(.42+.58*ss(0,2.6,e))[...,None]
    save('herringbone',col)
def walnut():
    g,p=grain(1024,2048,60,9); col=mix([.115,.062,.036],[.27,.155,.088],g); col*=1-.3*p[...,None]
    save('walnut',np.rot90(col))
def oak():
    g,p=grain(1024,1024,80,10); col=mix([.40,.26,.15],[.60,.42,.26],g); col*=1-.25*p[...,None]
    for k in range(0,1024,128): col[k:k+3]*=.35
    save('deck',col)
def onyx():
    n=1024; t=ss(-1.6,1.6,warp(noise(n,n,3,90,2.4),noise(n,n,3,91,2.4)*70,noise(n,n,3,92,2.4)*70))
    c=mix([.008,.07,.045],[.07,.30,.20],t); v=veins(n,n,95,3,.05,60); w=veins(n,n,98,6,.022,40)
    c=c*(1-(v*.55)[...,None])+np.array([.50,.66,.54])*(v*.55)[...,None]; c=c*(1-(w*.35)[...,None])+np.array([.72,.60,.36])*(w*.35)[...,None]
    save('onyx_green',c)
    t=ss(-1.8,1.5,warp(noise(n,n,2,110,2.6),noise(n,n,2,111,2.4)*120,noise(n,n,2,112,2.4)*120)); band=.5+.5*np.sin(t*22)
    c=mix([.74,.30,.05],[.98,.70,.30],ss(0,1,t*.7+.3*band)); v=veins(n,n,115,2.2,.05,110)
    c=c*(1-(v*.6)[...,None])+np.array([.48,.20,.05])*(v*.6)[...,None]; save('onyx_amber',c)
def travertine():
    n=1024; a=noise(n,n,4,120,2.0,aniso=(1,5)); c=mix([.68,.60,.50],[.79,.715,.615],ss(-1.8,1.8,a)); 
    h=ss(1.7,2.4,noise(n,n,45,122,1.3,aniso=(1,3))); c*=1-.45*h[...,None]
    j=np.ones((n,n)); j[::256]=.6; j[1::256]=.7
    for r in range(4): j[r*256:(r+1)*256,(r%2)*256::512]*=.65; j[r*256:(r+1)*256,(r%2)*256+1::512]*=.75
    save('travertine',c*j[...,None])
def cloth():
    n=512; h=noise(n,n,42,130,2.6,lo=14); h=np.tanh(h); save('boucle',mix([.76,.70,.61],[.90,.85,.77],ss(-1.2,1.2,h))); normal('boucle_n',h,.9)
    y,x=np.mgrid[0:n,0:n]; w=np.sin(x/n*2*np.pi*64)*np.sin(y/n*2*np.pi*64)+.4*noise(n,n,60,131,1,aniso=(8,1))+.4*noise(n,n,60,132,1,aniso=(1,8)); normal('linen_n',w,.35)
def rug():
    n,m=1024,1536; y,x=np.mgrid[0:n,0:m]; u=x/m; v=y/n
    a=(np.floor(u*9)+np.floor(v*6)); s=(np.floor((u*9+v*6)*2)%2); t=((a%3)/2)*.55+s*.35
    c=mix([.44,.365,.29],[.60,.52,.425],np.clip(t,0,1)); b=np.minimum(np.minimum(u*1.5,1.5-u*1.5),np.minimum(v,1-v)); 
    c[b<.05]=[.24,.18,.14]; c[(b>.05)&(b<.058)]=[.70,.55,.34]
    c*=(1+.10*noise(n,m,150,140,.8)[...,None]); save('rug',c)
def art():
    n=1024; g=lambda s:noise(n,768,3,s,2.2)
    y=np.mgrid[0:n,0:768][0]/n; e=noise(n,768,20,152,1.6,aniso=(1,6))*.012
    c=mix([.36,.085,.03],[.78,.30,.09],ss(-1.5,1.5,g(150)))
    for lo,hi,col in [(.10,.46,[.70,.20,.05]),(.52,.70,[.17,.035,.03]),(.75,.92,[.86,.50,.20])]:
        k=ss(lo-.02,lo+.015,y+e)*(1-ss(hi-.015,hi+.02,y+e)); x=np.abs(np.mgrid[0:n,0:768][1]/768-.5); k*=1-ss(.41,.44,x+e); c=c*(1-k[...,None]*.88)+np.array(col)*k[...,None]*.88
    c*=(1+.07*noise(n,768,120,153,1)[...,None]); save('art_sienna',c)
    c=mix([.01,.075,.055],[.045,.20,.14],ss(-1.5,1.5,noise(n,768,3,160,2.2,aniso=(1,4)))); yy,x=np.mgrid[0:n,0:768]; x=x/768; yy=yy/n
    for (cx,cy,w,h) in [(.55,.32,.30,.035),(.42,.38,.20,.05),(.66,.44,.22,.03),(.5,.62,.05,.24)]:
        k=(np.abs(x-cx+e)<w/2)&(np.abs(yy-cy+e)<h/2); c[k]=np.array([.78,.56,.22])*(1+.2*noise(n,768,30,161,1.2)[k][:,None])
    c*=(1+.08*noise(n,768,120,163,1)[...,None]); save('art_green',c)
def ground():
    n=1024; a=noise(n,n,90,170,.9); b=noise(n,n,6,171,2); save('asphalt',np.repeat((.135+.028*a+.010*b)[...,None],3,-1)*[1,.985,.97])
    c=mix([.50,.44,.375],[.68,.61,.53],ss(-2,2,noise(n,n,5,172,1.8))); rr=np.random.default_rng(9); q=n//8
    for i in range(8):
        for j in range(8): c[i*q:(i+1)*q,j*q:(j+1)*q]*=.86+.26*rr.random(); 
    j=np.ones((n,n)); 
    for k in range(8): j[k*q:k*q+3]=.55; j[:,k*q:k*q+3]=.55
    save('paving',c*j[...,None]*(1+.03*noise(n,n,200,173,.8)[...,None]))
    g=noise(n,n,200,180,.7); g2=noise(n,n,40,181,1.2); k=ss(-2,2.2,g*.7+g2*.6); c=mix([.030,.062,.014],[.165,.255,.065],k); d=ss(1.2,2.4,noise(n,n,50,182,1)); c=c*(1-.35*d[...,None])+np.array([.26,.24,.10])*.35*d[...,None]; save('grass',np.sqrt(c))
    s=.5+.12*noise(n//2,n//2,120,190,.8)+.06*noise(n//2,n//2,8,191,1.6); save('sand',mix([.62,.53,.40],[.90,.82,.68],np.clip(s,0,1)))
if __name__=='__main__':
    for f in (marble,herringbone,walnut,oak,onyx,travertine,cloth,rug,art,ground): f()
