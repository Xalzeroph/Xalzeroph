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
cols=math.ceil(math.sqrt(n*h/w));rows=math.ceil(n/cols)
atlas=Image.new("RGBA",(cols*w,rows*h))
for i in range(n):
    with Image.open(a.frames/f"{i:03d}.png") as im:atlas.paste(im.convert("RGBA"),((i%cols)*w,(i//cols)*h))
a.output.mkdir(parents=True,exist_ok=True)
p=a.output/"orbit.webp";atlas.save(p,"WEBP",quality=75,method=6)
meta.update(columns=cols,rows=rows,sha256=hashlib.sha256(p.read_bytes()).hexdigest())
(a.output/"manifest.json").write_text(json.dumps(meta,separators=(",",":"))+"\n",encoding="utf-8")
print("Orbit atlas:",p.stat().st_size,meta)
