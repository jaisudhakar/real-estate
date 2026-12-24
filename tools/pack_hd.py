"""HD set of a room: <id>_{lamps,sky,sun,mask}_hd.webp from a 6144 px floors.py pano. Same light curve as pack_rooms.py."""
import sys,os,numpy as np
from PIL import Image,ImageFilter
argv,sys.argv=sys.argv,sys.argv[:1]
from pack_rooms import layers,enc,OUT
for f in argv[1:]:
    d=layers(f); n=os.path.basename(f)[:-4]; a=d.get('alpha.V',d.get('alpha.A',d.get('alpha')))
    for k in('lamps','sky','sun'):
        im=Image.fromarray(enc(np.stack([d[f'{k}.{c}'] for c in'RGB'],-1))); w,h=im.size
        im=im.filter(ImageFilter.UnsharpMask(1.2,70,0)) if k=='lamps' else im.resize((w//2,h//2),Image.LANCZOS)
        im.save(f'{OUT}/{n}_{k}_hd.webp',quality=86 if k=='lamps' else 82,method=6)
    Image.fromarray((a.clip(0,1)*255+.5).astype(np.uint8)).save(f'{OUT}/{n}_mask_hd.webp',quality=84,method=6)
    print(n,w,sum(os.path.getsize(f'{OUT}/{n}_{k}_hd.webp') for k in('lamps','sky','sun','mask'))//1024,'KB',flush=True)
