"""EXR from floors.py -> website pictures: <id>_{lamps,sky,sun,mask}.webp, full + small.
Light is stored as (x/(1+x))^(1/2.2) so bright lamps and dark corners both survive 8 bits."""
import sys,os,OpenEXR,numpy as np
from PIL import Image,ImageFilter
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/assets/rooms'); os.makedirs(OUT,exist_ok=True)
def layers(f):
    d={}
    with OpenEXR.File(f,separate_channels=True) as x:
        for i in range(len(x.parts)):
            for k,v in x.channels(i).items(): d[k]=v.pixels.astype(np.float32)
    return d
def enc(x): x=np.maximum(np.nan_to_num(x),0); return ((x/(1+x))**(1/2.2)*255+.5).clip(0,255).astype(np.uint8)
for f in sys.argv[1:]:
    d=layers(f); n=os.path.basename(f)[:-4]; tot=0
    for k in('lamps','sky','sun'):
        im=Image.fromarray(enc(np.stack([d[f'{k}.{c}'] for c in'RGB'],-1))); w,h=im.size; crisp=im.filter(ImageFilter.UnsharpMask(1.5,110,0)) if k=='lamps' else im
        crisp.resize((w if k=='lamps' else w//2,h if k=='lamps' else h//2),Image.LANCZOS).save(f'{OUT}/{n}_{k}.webp',quality=90 if k=='lamps' else 82,method=6); im.resize((1024,512),Image.LANCZOS).save(f'{OUT}/{n}_{k}_s.webp',quality=80,method=6)
    a=d.get('alpha.V',d.get('alpha.A',d.get('alpha'))); im=Image.fromarray((a.clip(0,1)*255+.5).astype(np.uint8)); im.save(f'{OUT}/{n}_mask.webp',quality=86,method=6); im.resize((1024,512),Image.LANCZOS).save(f'{OUT}/{n}_mask_s.webp',quality=80,method=6)
    print(n,sum(os.path.getsize(f'{OUT}/{g}') for g in os.listdir(OUT) if g.startswith(n+'_'))//1024,'KB')
