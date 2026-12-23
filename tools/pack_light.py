"""Lightmaps (.npy from floors.py bake) -> webp, same curve as the rooms."""
import sys,os,numpy as np
from PIL import Image
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/assets/floors')
for f in sys.argv[1:]:
    x=np.maximum(np.nan_to_num(np.load(f)[...,:3].astype(np.float32)),0); a=((x/(1+x))**(1/2.2)*255+.5).clip(0,255).astype(np.uint8)
    o=f'{OUT}/{os.path.basename(f)[:-4]}.webp'; Image.fromarray(a).save(o,quality=84,method=6); print(o,x.shape,x.mean(),x.max())
