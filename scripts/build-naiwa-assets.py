"""Build native-rate, fixed-anchor and deduplicated Naiwa texture atlases."""
import subprocess, sys, argparse, hashlib, json, math, statistics
from pathlib import Path
from PIL import Image
parser=argparse.ArgumentParser()
parser.add_argument('--library',type=Path,required=True)
parser.add_argument('--original',type=Path,required=True)
parser.add_argument('--output',type=Path,required=True)
args=parser.parse_args()
out=args.output;out.mkdir(parents=True,exist_ok=True)
repo=args.library/'repositories/ChanglinY__naiwa'
assets=repo/'media/assets'
upstream=json.loads((repo/'index.json').read_text(encoding='utf-8'))
unit=72;standing=54
manifest={'schema':2,'unit':unit,'sources':[{'repo':'ChanglinY/naiwa','commit':upstream['commit'],'rights':'No explicit repository media license located; underlying character rights not verified.'},{'repo':'tzshuai07/naiwa','commit':'ee5d4a4fbfea6214de6fc296cf6234eb3befeb75','rights':'Repository MIT; original character rights not established by code license.'}],'clips':{}}
def load(p):return Image.open(p).convert('RGBA')
def bounds(im):return im.getchannel('A').point(lambda v:255 if v>16 else 0).getbbox()
def anchor(im):
    x,y,X,Y=bounds(im)
    return ((x+X)/2,Y,standing/(Y-y))
reference=anchor(load(next((assets/'idle_belly').glob('*.png'))))
original=sorted(args.original.glob('naiwa_*.webp'))
origin=anchor(load(original[0]))
def pack(name,files,fps,registration):
    images=[load(p) for p in files]
    cx,cy,scale=registration
    boxes=[bounds(im) for im in images]
    valid=[b for b in boxes if b]
    # One camera scale and world-space contact anchor for every frame, including
    # transitions and falls. Never independently crop and rescale the body.
    x=math.floor(min(b[0] for b in valid)*scale-cx*scale)-2
    y=math.floor(min(b[1] for b in valid)*scale-cy*scale)-2
    X=math.ceil(max(b[2] for b in valid)*scale-cx*scale)+2
    Y=math.ceil(max(b[3] for b in valid)*scale-cy*scale)+2
    w,h=X-x,Y-y
    cellw,cellh=w+2,h+2
    unique=[];ids={};sequence=[]
    for im,b in zip(images,boxes):
        f=Image.new('RGBA',(cellw,cellh))
        if b:
            a,c,d,e=b
            l=round(a*scale-cx*scale)-x+1
            t=round(c*scale-cy*scale)-y+1
            W=max(1,round(d*scale-cx*scale)-round(a*scale-cx*scale))
            H=max(1,round(e*scale-cy*scale)-round(c*scale-cy*scale))
            f.paste(im.crop(b).resize((W,H),Image.Resampling.LANCZOS),(l,t))
        # Quantize only nearly transparent texels; keep the silhouette smooth.
        key=hashlib.sha256(f.tobytes()).digest()
        if key not in ids:
            ids[key]=len(unique);unique.append(f)
        sequence.append(ids[key])
    columns=min(len(unique),max(1,math.ceil(math.sqrt(len(unique)*cellh/cellw))))
    rows=math.ceil(len(unique)/columns)
    atlas=Image.new('RGBA',(columns*cellw,rows*cellh))
    for i,im in enumerate(unique):atlas.paste(im,((i%columns)*cellw,(i//columns)*cellh))
    p=out/(name+'.webp')
    atlas.save(p,'WEBP',quality=73,method=6,exact=False)
    manifest['clips'][name]={'file':p.name,'columns':columns,'rows':rows,'frames':len(sequence),'unique':len(unique),'sequence':sequence,'fps':fps,'duration':max(1/fps,(len(sequence)-1)/fps),'w':cellw,'h':cellh,'x':x-1,'y':y-1,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
for name in ['crawl','crawl_down','crawl_up','squat','squat_down','squat_up','idle_belly','idle_relax','idle_special','idle_transition','laugh','destroy_turn','destroy_return','destroy_sniff','destroy_slam','destroy_rise']:
    pack(name,sorted((assets/name).glob('*.png')),24,reference)
pack('original_laugh',original,30,origin)
# Reuse a suffix of the same atlas for the reverse recovery; no duplicated image.
base=manifest['clips']['original_laugh']
seq=list(reversed(base['sequence'][370:]))
manifest['clips']['recover']={**base,'frames':len(seq),'sequence':seq,'duration':(len(seq)-1)/base['fps']}
(out/'recover.webp').unlink(missing_ok=True)
(out/'manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n',encoding='utf-8')
(out/'SOURCE-LICENSE.txt').write_text((args.original/'LICENSE').read_text(encoding='utf-8')+'\n\nSee manifest.json for source provenance and unresolved media rights.\n',encoding='utf-8')
print('ATLAS',len(manifest['clips']),sum(x['frames'] for x in manifest['clips'].values()),sum(x['unique'] for k,x in manifest['clips'].items() if k!='recover'),sum(p.stat().st_size for p in out.glob('*.webp')))

subprocess.run([sys.executable,str(Path(__file__).with_name("build-naiwa-motion.py")),str(out)],check=True)
