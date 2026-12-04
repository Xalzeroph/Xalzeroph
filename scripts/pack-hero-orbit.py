"""Pack genuine Blender orbit frames into one compact transparent texture."""
from pathlib import Path
from PIL import Image
import argparse,json,math,hashlib
parser=argparse.ArgumentParser()
parser.add_argument("frames",type=Path)
parser.add_argument("output",type=Path)
a=parser.parse_args()
meta=json.loads((a.frames/"scene.json").read_text(encoding="utf-8"))
n,w,h=meta["frames"],meta["width"],meta["height"]
paths=[a.frames/f"{i:03d}.png" for i in range(n)]
# One crop for the whole physical turn. Do not crop each frame separately.
# Symmetric about the optical center, preserving scale and contact coordinates.
bounds=[]
for p in paths:
    with Image.open(p) as im:
        b=im.getchannel("A").getbbox()
        if b:bounds.append(b)
hx=min(w//2,math.ceil(max(max(w/2-b[0],b[2]-w/2) for b in bounds)*1.035)+2)
hy=min(h//2,math.ceil(max(max(h/2-b[1],b[3]-h/2) for b in bounds)*1.035)+2)
crop=(w//2-hx,h//2-hy,w//2+hx,h//2+hy)
meta.update(sourceWidth=w,sourceHeight=h,crop=list(crop),width=2*hx,height=2*hy)
w,h=meta["width"],meta["height"]
cols=math.ceil(math.sqrt(n*h/w));rows=math.ceil(n/cols)
atlas=Image.new("RGBA",(cols*w,rows*h))
for i,p in enumerate(paths):
    with Image.open(p) as im:atlas.paste(im.crop(crop).convert("RGBA"),((i%cols)*w,(i//cols)*h))
a.output.mkdir(parents=True,exist_ok=True)
p=a.output/"orbit.webp";atlas.save(p,"WEBP",quality=75,method=6)
meta.update(columns=cols,rows=rows,sha256=hashlib.sha256(p.read_bytes()).hexdigest())
(a.output/"manifest.json").write_text(json.dumps(meta,separators=(",",":"))+"\n",encoding="utf-8")
print("Orbit atlas:",p.stat().st_size,meta)
