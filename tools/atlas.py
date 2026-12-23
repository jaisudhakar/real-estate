"""Nine rooms -> one small atlas per light layer, read by the tower glass."""
import os
from PIL import Image
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/assets/rooms')
R=['residence_living','residence_master','residence_kitchen','residence_guest','residence_spa','penthouse_salon','penthouse_pool','penthouse_dining','penthouse_suite']
W,H=768,384
for k in('lamps','sky','mask'):
    o=Image.new('L' if k=='mask' else 'RGB',(W*3,H*3))
    for i,r in enumerate(R): o.paste(Image.open(f'{D}/{r}_{k}_s.webp').convert(o.mode).resize((W,H),Image.LANCZOS),(i%3*W,i//3*H))
    o.save(f'{D}/atlas_{k}.webp',quality=78,method=6)
