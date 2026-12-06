"""Compile contact-registered ornaments on the unmodified native frog.

Each role supplies discrete anatomical ornaments; there is no body garment,
textile deformation or body repaint. Track the native head and body once
per source sequence and share the requested attachment poses across roles.
Only requested frames are encoded.
"""
import cv2
import numpy as np
import hashlib
import io
import json
import math
import sys
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops, ImageStat

ROOT = Path(sys.argv[1])
manifest = json.loads((ROOT / 'assets/naiwa/manifest.json').read_text(encoding='utf-8'))
demand = json.load(sys.stdin)
clips = manifest['clips']
unit = manifest['unit']
style=json.loads((ROOT/'assets/naiwa/appearance.json').read_text(encoding='utf-8'))
# Compile authored geometry once; all frames use one vectorized transform
# per accessory, not one Python coordinate transform per vertex.
for spec in style['roles'].values():
    spec['accessories'].sort(key=lambda a:a['depth']!='rear')
    for a in spec['accessories']:
        a['vertices']=np.asarray([p for part in a['paths'] for p in part['points']],dtype=np.float32)
        a['ends']=np.cumsum([0]+[len(part['points']) for part in a['paths']])
        a['stroke']=max((part.get('width',0.) for part in a['paths']),default=0.)
        a['bend']=np.maximum(0.,-a['vertices'][:,1])**2
cv2.setNumThreads(1)
# The original global swept envelope remains the collision authority.
left = min(c['x'] for c in clips.values())
top = min(c['y'] for c in clips.values())
right = max(c['x'] + c['w'] for c in clips.values())
bottom = max(c['y'] + c['h'] for c in clips.values())
pad = math.ceil(unit / 10)
sources = {}

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3-2*t)

def mix(a,b,t):
    a,b=np.asarray(a,dtype=np.float32),np.asarray(b,dtype=np.float32)
    return a+(b-a)*np.asarray(t)[...,None]

def native_frame(c,i,density):
    if c['file'] not in sources:
        sources[c['file']]=Image.open(ROOT/'assets/naiwa'/c['file']).convert('RGBA')
    d=c['rasterScale'];w,h=c['w']*d,c['h']*d
    x=i%c['columns']*w;y=i//c['columns']*h
    im=sources[c['file']].crop((x,y,x+w,y+h))
    return im if density==d else im.resize((c['w']*density,c['h']*density),Image.Resampling.LANCZOS)

def canvas(c,i,density=1):
    x=max(left,c['x']-pad);y=max(top,c['y']-pad)
    X=min(right,c['x']+c['w']+pad);Y=min(bottom,c['y']+c['h']+pad)
    frame=Image.new('RGBA',((X-x)*density,(Y-y)*density))
    frame.paste(native_frame(c,i,density),((c['x']-x)*density,(c['y']-y)*density))
    return frame,x,y

def center(x,y,w):
    n=max(float(w.sum()),np.finfo(np.float32).eps)
    return np.array([(x*w).sum()/n,(y*w).sum()/n],np.float32)

def geometry(im,x,y):
    rgba=np.asarray(im,dtype=np.float32)/255
    lum=rgba[...,:3]@np.array([.3,.6,.1],np.float32)
    alpha=rgba[...,3];mask=alpha>.2
    dist=cv2.distanceTransform(mask.astype(np.uint8),cv2.DIST_L2,5)
    core=dist**4;torso=center(x,y,core)
    cx,cy=torso;r=max(float(dist.max()),1.)
    ys,xs=np.nonzero(mask)
    aspect=float(smooth(.85,1.55,(xs.max()-xs.min()+1)/(ys.max()-ys.min()+1)))
    dx,dy=x-cx,y-cy;rho=np.hypot(dx,dy)/r
    blur=lambda v:cv2.GaussianBlur(v,(0,0),max(1.,r/5))
    local=blur(lum*alpha)/np.maximum(blur(alpha),.01)
    eyes=np.maximum(local-lum,0)*smooth(.48,.16,lum)*smooth(.6,1.1,rho)*smooth(2.5,1.8,rho)*smooth(cy+r*.5,cy-r*.35,y)*(alpha>.8)*(dist>.7)
    # Sample overlapping potential head lobes. Thick silhouette support,
    # radial separation, and compact eye contrast distinguish head from limbs.
    candidates=[];scores=[];evidence=[]
    n=max(7,math.ceil(math.pi*r/(r/3)))
    for angle in np.linspace(-math.pi*1.08,math.pi*.08,n):
        d=np.array([math.cos(angle),math.sin(angle)],np.float32)
        target=torso+d*r*(1.15+.35*aspect*abs(d[0]))
        region=np.exp(-((x-target[0])**2+(y-target[1])**2)/max(1.,(.48*r)**2))*alpha*smooth(.45,.85,rho)*smooth(0,.3,dist/r)
        h=center(x,y,region)
        localeyes=eyes*np.exp(-((x-h[0])**2+(y-h[1])**2)/max(1.,(.65*r)**2))
        strength=float(localeyes.sum())
        if strength>1e-7:
            e=center(x,y,localeyes);v=torso-e
            e+=v/max(float(np.linalg.norm(v)),1.)*r*.13
            w=strength/(strength+.2)
            h=h*(1-w)+e*w
        v=(h-torso)/r
        separation=float(np.linalg.norm(v))
        thick=float(sample(dist,h))/r
        shape=max(1e-4,(separation-.45)*max(thick,0.))
        orientation=(1-aspect)*(-v[1])+aspect*abs(v[0])
        scores.append(math.log(shape+.03)+orientation+2*math.log1p(strength*5))
        candidates.append(h);evidence.append(strength)
    gray=np.rint(np.clip((.75*lum+.25)*alpha,0,1)*255).astype(np.uint8)
    return {'gray':gray,'alpha':alpha,'mask':mask,'dist':dist,'torso':torso,'r':r,
        'candidates':np.asarray(candidates,np.float32),'scores':np.asarray(scores),'evidence':evidence}

def head_path(geometries,pairs):
    # Global sequence-level tracking. Candidate emissions are constrained by
    # bidirectional optical flow, so a briefly occluded eye cannot send a hat
    # from the head to the back or feet.
    score=geometries[0]['scores'].copy();parents=[]
    for k,(forward,backward) in enumerate(pairs,1):
        a,b=geometries[k-1],geometries[k]
        p,q=a['candidates'],b['candidates']
        pred=p+np.stack([sample(forward,v) for v in p])
        rev=q+np.stack([sample(backward,v) for v in q])
        sigma=max(1.,min(a['r'],b['r'])/4)
        err=((pred[:,None,:]-q[None,:,:])**2).sum(axis=2)+((p[:,None,:]-rev[None,:,:])**2).sum(axis=2)
        transition=score[:,None]-err/(2*sigma*sigma)
        parent=transition.argmax(axis=0);parents.append(parent)
        score=transition[parent,np.arange(len(q))]+b['scores']
        score-=score.max()
    path=[int(score.argmax())]
    for parent in reversed(parents):path.append(int(parent[path[-1]]))
    return path[::-1]

def crown(g,head,r,offset=0.):
    # Restrict contacts to actual head-neighborhood foreground columns.
    # A requested side offset can never fall back to a floating point.
    mask=g['mask'];H,W=mask.shape
    y=float(np.clip(head[1],0,H-1))
    lo=max(0,math.floor(y-r));hi=min(H,math.ceil(y+r)+1)
    columns=np.flatnonzero(mask[lo:hi].any(axis=0))
    if not len(columns):columns=np.flatnonzero(mask.any(axis=0))
    target=float(np.clip(head[0]+offset*r,0,W-1))
    x=int(columns[np.argmin(np.abs(columns-target))])
    def top(i):
        hits=np.flatnonzero(mask[:,i])
        j=int(hits[np.argmin(np.abs(hits-y))])
        while j>0 and mask[j-1,i]:j-=1
        return float(j)
    y0=top(x)
    local=columns[np.abs(columns-x)<=max(1.,r*.4)]
    if len(local)>1:
        u=local.astype(np.float32)-x
        v=np.asarray([top(i) for i in local],np.float32)
        u-=u.mean();v-=v.mean()
        slope=float(np.dot(u,v)/max(float(np.dot(u,u)),1e-6))
    else:slope=0.
    cross=np.array([1.,np.clip(slope,-.75,.75)],np.float32)
    cross/=np.linalg.norm(cross)
    return np.array([x,y0],np.float32),np.array([-cross[1],cross[0]],np.float32)

def body_chart(g,head,head_radius):
    # The head-to-torso direction is intrinsic to the native pose, not
    # the direction of page motion. Thick foreground excludes distal
    # limbs from the longitudinal range whenever torso evidence exists.
    longitudinal=g['torso']-head
    length=float(np.linalg.norm(longitudinal))
    axis=longitudinal/length if length>1e-6 else np.array([0.,1.],np.float32)
    tangent=np.array([axis[1],-axis[0]],np.float32)
    ys,xs=np.nonzero(g['mask'])
    points=np.column_stack((xs,ys)).astype(np.float32)
    delta=points-head
    v=delta@axis;u=delta@tangent
    thickness=g['dist'][ys,xs]
    thick=thickness>=g['r']*.3
    rear=float(np.max(v[thick])) if thick.any() else float(v.max())
    # Start below the tracked face; end on the posterior torso rather
    # than at a foot extended by a crawl or jump.
    start=min(head_radius,max(0.,rear))
    end=max(start,rear)
    return points,v,u,thickness,axis,start,end,{}

def body_contact(g,chart,t,side,head_radius):
    points,v,u,thickness,axis,start,end,sections=chart
    if t not in sections:
        target=start+t*(end-start)
        band=np.abs(v-target)
        local=band<=max(1.,g['r']*.27)
        core=local&(thickness>=g['r']*.18)
        if not core.any():core=local
        if not core.any():core=band==band.min()
        lo=float(u[core].min());hi=float(u[core].max())
        candidates=np.flatnonzero(local) if local.any() else np.flatnonzero(core)
        longitudinal=(v[candidates]-target)**2+np.maximum(0.,g['r']*.15-thickness[candidates])**2
        sections[t]=(lo,hi,candidates,longitudinal)
    lo,hi,candidates,longitudinal=sections[t]
    transverse=(lo+hi)/2+side*(hi-lo)/2
    # Project to actual skin. Prefer a substantial local contact over a
    # thin distal silhouette, while preserving the requested side.
    error=longitudinal+(u[candidates]-transverse)**2
    i=candidates[np.argmin(error)]
    radius=min(head_radius,max(1.,(hi-lo)/2))
    return points[i],axis,radius

def limb_contact(g,chart,side,head_radius):
    points,v,u,thickness,axis,start,end,_=chart
    posterior=v>=end
    side_support=posterior&(u*side>=0)
    if not side_support.any():side_support=posterior
    if not side_support.any():side_support=v>=v.max()
    candidates=np.flatnonzero(side_support)
    # Seek the distal limb's thick supported segment rather than the
    # outermost isolated toe. The attachment is always on native skin.
    distal=v[candidates]
    transverse=u[candidates]*side
    span=max(1.,float(distal.max()-distal.min()))
    lateral=max(1.,float(transverse.max()-transverse.min()))
    score=(distal-distal.min())/span+(transverse-transverse.min())/lateral+thickness[candidates]/max(1.,head_radius)
    i=candidates[int(np.argmax(score))]
    radius=min(head_radius,max(1.,float(thickness[i])*1.5))
    return points[i],axis,radius

def flow(a,b):
    # Compute bidirectional correspondence once per source pair, never per role.
    window=max(5,(min(a.shape)//4)|1)
    return cv2.calcOpticalFlowFarneback(a,b,None,.5,2,window,3,5,1.2,0)

def sample(a,p):
    q=np.asarray(p,np.float32).reshape(1,1,2)
    return cv2.remap(a,q,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)[0,0]

def registered_poses(c,wanted):
    # The tracked point follows a globally selected path through head
    # candidates. Register neighboring observations in current-frame
    # coordinates; do not transport a dense anatomical material field.
    sequence=list(dict.fromkeys(c['sequence']))
    first=canvas(c,sequence[0])[0]
    yy,xx=np.indices((first.height,first.width),dtype=np.float32)
    geometries=[geometry(canvas(c,i)[0],xx,yy) for i in sequence]
    requested_positions={k for k,i in enumerate(sequence) if i in wanted}
    needed={j for k in requested_positions for j in range(max(0,k-1),min(len(sequence),k+2))}
    # Viterbi consumes the full native sequence, but dense flow fields
    # are retained only where the requested contact neighborhood uses them.
    pairs={}
    def correspondence():
        for k,(a,b) in enumerate(zip(geometries,geometries[1:])):
            pair=(flow(a['gray'],b['gray']),flow(b['gray'],a['gray']))
            if k in needed or k+1 in needed:pairs[k]=pair
            yield pair
    path=head_path(geometries,correspondence())
    heads=[g['candidates'][p] for g,p in zip(geometries,path)]
    mounts={role:{tuple(a['anchor']) for a in spec['accessories']} for role,spec in style['roles'].items()}
    # Stabilize the native head once, then register discrete body mounts
    # with bidirectional flow in neighboring frames. A rolling cache
    # retains only the local three-frame contact neighborhood.
    stabilized={}
    for k in sorted(needed):
        g=geometries[k]
        raw=heads[k]
        radius=max(1.,min(g['r']*.57,float(sample(g['dist'],raw))))
        head=raw.copy()
        weight=1.
        for j,f in ((k-1,pairs[k-1][0] if k else None),(k+1,pairs[k][1] if k+1<len(sequence) else None)):
            if f is None:continue
            predicted=heads[j]+sample(f,heads[j])
            confidence=math.exp(-float(np.sum((predicted-raw)**2))/(2*radius**2))
            head+=confidence*predicted
            weight+=confidence
        head/=weight
        stabilized[k]=(head,max(1.,min(g['r']*.57,float(sample(g['dist'],head)))))
    for k in range(len(geometries)):
        if k not in needed:geometries[k]=None
    nearby={}
    def raw_contact(k,mount):
        if k not in nearby:nearby[k]=[None,{}]
        cached=nearby[k]
        if mount in cached[1]:return cached[1][mount]
        g=geometries[k];head,radius=stabilized[k]
        if mount[0]=='head':
            anchor,axis=crown(g,head,radius,mount[1])
            value=(anchor,axis,radius)
        else:
            if cached[0] is None:cached[0]=body_chart(g,head,radius)
            chart=cached[0]
            value=body_contact(g,chart,mount[1],mount[2],radius) if mount[0]=='body' else limb_contact(g,chart,mount[1],radius)
        cached[1][mount]=value
        return value
    for k in sorted(requested_positions):
        i=sequence[k]
        for old in tuple(nearby):
            if old<k-1:del nearby[old]
        g=geometries[k]
        head,radius=stabilized[k]
        requested=set().union(*(mounts[role] for role,_ in wanted[i]))
        contacts={}
        for mount in sorted(requested):
            anchor,axis,r=raw_contact(k,mount)
            if mount[0]!='head':
                estimate=anchor.copy();weight=1.
                for j,f in ((k-1,pairs[k-1][0] if k else None),(k+1,pairs[k][1] if k+1<len(sequence) else None)):
                    if f is None:continue
                    neighbor,_,_=raw_contact(j,mount)
                    predicted=neighbor+sample(f,neighbor)
                    confidence=math.exp(-float(np.sum((predicted-anchor)**2))/(2*r*r))
                    estimate+=confidence*predicted;weight+=confidence
                estimate/=weight
                # Reproject to native foreground near the original mount,
                # rather than allowing temporal smoothing to detach it.
                points=nearby[k][0][0]
                error=((points-estimate)**2).sum(axis=1)
                local=((points-anchor)**2).sum(axis=1)<=r*r
                candidates=np.flatnonzero(local)
                if len(candidates):anchor=points[candidates[np.argmin(error[candidates])]]
            contacts[mount]=(anchor,axis,r)
        _,axis=crown(g,head,radius)
        velocity=heads[min(k+1,len(sequence)-1)]-heads[max(0,k-1)]
        tangent=np.array([axis[1],-axis[0]])
        sway=float(np.tanh(np.dot(velocity,tangent)/radius))*min(1,k,len(sequence)-1-k)
        # Share native gradients and resolve illumination locally for
        # head, shoulder, flank and limb contacts.
        gx,gy=grad(g['gray']/255.)
        for mount,(anchor,normal,r) in contacts.items():
            px,py=anchor
            radius_px=max(1.,r)
            x=max(0,math.floor(px-2*r));X=min(g['gray'].shape[1],math.ceil(px+2*r)+1)
            y=max(0,math.floor(py-2*r));Y=min(g['gray'].shape[0],math.ceil(py+2*r)+1)
            q=np.s_[y:Y,x:X]
            support=np.exp(-((xx[q]-px)**2+(yy[q]-py)**2)/radius_px**2)*g['alpha'][q]
            direction=np.array([float((gx[q]*support).sum()),float((gy[q]*support).sum())])
            direction/=max(float(np.linalg.norm(direction)),1e-6)
            contacts[mount]=(anchor,normal,r,direction)
        yield i,dict(contacts=contacts,head=head,radius=radius,sway=sway)

def grad(im):
    im=np.asarray(im,dtype=np.float32)
    return cv2.Sobel(im,cv2.CV_32F,1,0,ksize=3,scale=.125),cv2.Sobel(im,cv2.CV_32F,0,1,ksize=3,scale=.125)

def srgb_to_linear(x):
    x=np.asarray(x,dtype=np.float32)
    return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)

def linear_to_srgb(x):
    x=np.clip(x,0,1)
    return np.where(x<=.0031308,12.92*x,1.055*x**(1/2.4)-.055)

# Convert native uint8 samples once. The linear-light premultiplied
# representation is also the physical compositing authority.
SRGB8=srgb_to_linear(np.arange(256,dtype=np.float32)/255)

def decorate(im,role,pose,palette,density):
    spec=style['roles'][role]
    base=np.asarray(spec['base'],dtype=np.float32)
    if palette:
        base=255*linear_to_srgb(mix(srgb_to_linear(base/255),srgb_to_linear(np.asarray(palette[:3])/255),palette[3]/(1+palette[3])))
    native=np.asarray(im,dtype=np.uint8)
    alpha=native[...,3].astype(np.float32)/255
    rgb=SRGB8[native[...,:3]]*alpha[...,None]
    changed=np.zeros(alpha.shape,dtype=bool)
    # Rear objects use under-compositing. Front objects use source-over.
    # Neither path requantizes the native raster between ornaments.
    for accessory in spec['accessories']:
        mount=tuple(accessory['anchor'])
        anchor,axis,contact_radius,direction=pose['contacts'][mount]
        hx,hy=(anchor+.5)*density-.5
        ax,ay=axis;bx,by=ay,-ax

        r=contact_radius*density*accessory['scale']
        mat=style['materials'][accessory['material']]
        supersample=2
        vertices=accessory['vertices']
        u=vertices[:,0]-pose['sway']*mat['flex']*accessory['bend']*.32
        v=vertices[:,1]
        normalized=np.column_stack((bx*u+ax*v,by*u+ay*v))
        # Fit the accessory, never the original frog, within the original
        # swept envelope. Stroke support participates in the same bound.
        edge=accessory['stroke']/2
        lo=normalized.min(axis=0)-edge;hi=normalized.max(axis=0)+edge
        for available,extent in ((hx,-lo[0]),(im.width-1-hx,hi[0]),
                                 (hy,-lo[1]),(im.height-1-hy,hi[1])):
            if extent>0:r=min(r,max(0.,available)/extent)
        if r<=0:continue
        points=normalized*r+np.array([hx,hy],np.float32)
        stroke=accessory['stroke']*r
        sigma=max(.6,mat['thickness']*r)
        halo=math.ceil(stroke/2+4*sigma+3)
        x=max(0,math.floor(points[:,0].min())-halo)
        y=max(0,math.floor(points[:,1].min())-halo)
        X=min(im.width,math.ceil(points[:,0].max())+halo+1)
        Y=min(im.height,math.ceil(points[:,1].max())+halo+1)
        if X<=x or Y<=y:continue
        layer=Image.new('RGBA',((X-x)*supersample,(Y-y)*supersample))
        d=ImageDraw.Draw(layer)
        raster_points=np.rint((points-np.array([x,y],np.float32))*supersample).astype(np.int32)
        for k,part in enumerate(accessory['paths']):
            pts=[tuple(p) for p in raster_points[accessory['ends'][k]:accessory['ends'][k+1]].tolist()]
            pigment=base if part['color']=='base' else part['color']
            color=tuple(int(round(v)) for v in pigment)+(255,)
            if part['type']=='line':
                d.line(pts,fill=color,width=max(1,round(part['width']*r*supersample)),joint='curve')
            else:d.polygon(pts,fill=color)
        pixels=np.asarray(layer.resize((X-x,Y-y),Image.Resampling.LANCZOS),dtype=np.float32)/255
        mask=pixels[...,3]
        depth=cv2.distanceTransform((mask>.1).astype(np.uint8),cv2.DIST_L2,5)
        dx,dy=grad(depth)
        bevel=np.clip(1-.26*(dx*direction[0]+dy*direction[1]),.65,1.25)
        pixels[...,:3]=np.clip(pixels[...,:3]*bevel[...,None]+(.13*mat['sheen']*np.exp(-depth/max(.5,density*.5)))[...,None],0,1)
        q=np.s_[y:Y,x:X]
        coverage=mask
        rear=accessory['depth']=='rear'
        cast=None if rear else cv2.GaussianBlur(mask,(0,0),sigma)*(1-mask)
        if mount[0]!='head':
            hx0,hy0=(pose['head']+.5)*density-.5
            yy,xx=np.ogrid[y:Y,x:X]
            guard=smooth(.8,1.2,np.hypot(xx-hx0,yy-hy0)/max(1.,pose['radius']*density))
            coverage=coverage*guard
            if cast is not None:cast*=guard
        a=alpha[q];p=rgb[q]
        pigment=srgb_to_linear(pixels[...,:3])
        if rear:
            # Porter-Duff destination-over: the native silhouette
            # occludes rear ornaments exactly once, including soft edges.
            contribution=coverage*(1-a)
            p+=pigment*contribution[...,None]
            a+=contribution
            changed[q]|=contribution>0
        else:
            shadow=cast*(1-mat['roughness'])
            p*=((1-shadow)*(1-coverage))[...,None]
            p+=pigment*coverage[...,None]
            a+=coverage*(1-a)
            changed[q]|=(coverage>0)|((shadow>0)&(a>0))
    # Preserve the native bytes exactly wherever no accessory contributes.
    out=native.copy()
    a=alpha[changed]
    color=rgb[changed]/np.maximum(a[:,None],1e-7)
    out[changed,:3]=np.rint(linear_to_srgb(color)*255).astype(np.uint8)
    out[changed,3]=np.rint(np.clip(a,0,1)*255).astype(np.uint8)
    return Image.fromarray(out,'RGBA')

# A single registered frame per source, pose and character, regardless of
# language, theme, viewport, or aliases of the same source sequence.
dressed={}
def registered(role,name,i,pose=None,palette=None,prepared=None):
    c=clips[name]
    key=(role,tuple(palette or ()),c['file'],i)
    if key in dressed:return dressed[key]
    density=c['rasterScale']
    if role=='native':value=(native_frame(c,i,density),c['x'],c['y'])
    else:
        frame,x,y=prepared
        value=(decorate(frame,role,pose,palette,density),x,y)
    dressed[key]=value
    return value

def pack_cells(unique,pw,ph):
    # Pack visible rectangles, not their full common pose envelope. Each
    # cell keeps its own crop offset and a two-texel isolation gutter.
    n=len(unique)
    lo=max(1,math.ceil(n/max(1,16383//ph)));hi=min(n,16383//pw)
    lengths=lambda c:max(c*pw,math.ceil(n/c)*ph)
    compact=min(range(lo,hi+1),key=lengths)
    extent=lengths(compact)+max(pw,ph)
    columns=min((c for c in range(lo,hi+1) if lengths(c)<=extent),key=lambda c:(c*math.ceil(n/c),lengths(c)))
    rows=math.ceil(n/columns)
    regular=(columns*pw,rows*ph,[(0,0,pw,ph,(i%columns)*pw,(i//columns)*ph) for i in range(n)])
    best=regular
    # Align crop edges and atlas origins to the chroma sampling lattice.
    # A transparent guard also isolates neighboring textures under SVG
    # interpolation. Uniform packing remains a valid candidate.
    crops=[]
    for cell in unique:
        box=cell.getchannel('A').getbbox() or (0,0,1,1)
        x=max(0,(box[0]-2)//2*2);y=max(0,(box[1]-2)//2*2)
        X=min(pw,math.ceil((box[2]+2)/2)*2);Y=min(ph,math.ceil((box[3]+2)/2)*2)
        crops.append((x,y,X,Y))
    sizes=[(math.ceil((X-x+4)/2)*2,math.ceil((Y-y+4)/2)*2) for x,y,X,Y in crops]
    total=sum(w*h for w,h in sizes);longest=max(w for w,h in sizes)
    ordered=sorted(range(n),key=lambda i:(-sizes[i][1],-sizes[i][0],i))
    widths={max(longest,min(16382,math.ceil(w/2)*2)) for w in (math.sqrt(total),math.sqrt(total)+longest,best[0],longest)}
    for limit in sorted(widths):
        cursor=0;top=0;shelf=0;right=0;placements=[None]*n
        for i in ordered:
            w,h=sizes[i]
            if cursor+w>limit:
                top+=shelf;cursor=0;shelf=0
            x,y,X,Y=crops[i]
            placements[i]=(x,y,X,Y,cursor+2,top+2)
            cursor+=w;shelf=max(shelf,h);right=max(right,cursor)
        height=top+shelf
        if height>16383 or right>16383 or max(right,height)>max(best[0],best[1]):continue
        if (right*height,max(right,height))<(best[0]*best[1],max(best[0],best[1])):
            best=(right,height,placements)
    def assemble(layout):
        aw,ah,placements=layout
        atlas=Image.new('RGBA',(aw,ah))
        for cell,(x,y,X,Y,ax,ay) in zip(unique,placements):
            atlas.paste(cell.crop((x,y,X,Y)),(ax,ay))
        return atlas,placements
    yield assemble(best)
    if best is not regular:yield assemble(regular)

def encode(item):
    key,request=item
    role,name,indices=request['role'],request['name'],request['indices']
    c=clips[name]
    frames=[registered(role,name,i,palette=request["palette"]) for i in indices]
    # A shared contact-registered bounding rectangle, not independently
    # re-centered crops. Keep a transparent texel guard against filtering.
    master=c['rasterScale']
    # The master retains every source sample. Delivery chooses the closest
    # high-DPI lattice that is indistinguishable at the requested display
    # scale within the source motion descriptor's own quantization noise.
    pixelNeed=request['pixelNeed']
    density=master
    tolerance=255/15/4
    def logical_bbox(im):
        box=im.getchannel('A').getbbox()
        return (box[0]//master,box[1]//master,math.ceil(box[2]/master),math.ceil(box[3]/master)) if box else None
    bounds=[(logical_bbox(im),x,y) for im,x,y in frames]
    valid=[(box,x,y) for box,x,y in bounds if box]
    if not valid:return key,None,None
    x=max(left,min(X+box[0] for box,X,Y in valid)-1);y=max(top,min(Y+box[1] for box,X,Y in valid)-1)
    X=min(right,max(X+box[2] for box,X,Y in valid)+1);Y=min(bottom,max(Y+box[3] for box,X,Y in valid)+1)
    w,h=X-x,Y-y
    n=len(frames)
    def appearance(im):
        a=im.getchannel('A')
        # Brightness and chroma have different optical sampling bandwidths.
        # Premultiply luminance and centered chroma by the original alpha.
        y,cb,cr=im.convert('RGB').convert('YCbCr').split()
        csize=(max(1,im.width//2),max(1,im.height//2))
        return (ImageChops.multiply(y,a),a,
            ImageChops.multiply(cb,a).resize(csize,Image.Resampling.BOX),
            ImageChops.multiply(cr,a).resize(csize,Image.Resampling.BOX))
    def distance(a,b):
        return max(ImageStat.Stat(ImageChops.difference(x,y)).rms[0] for x,y in zip(a,b))
    def crop(frame):
        im,fx,fy=frame
        return im.crop(tuple(v*master for v in (x-fx,y-fy,X-fx,Y-fy)))
    # The registered master is the only source. Compare EVERY delivered
    # frame against it at the actual high-DPI display lattice, so spatial
    # reduction and codec error share one distortion envelope.
    display=(max(1,round(w*pixelNeed)),max(1,round(h*pixelNeed)))
    def displayed(im):
        return appearance(im if im.size==display else im.resize(display,Image.Resampling.LANCZOS))
    originals=[crop(frame) for frame in frames]
    reference=[displayed(frame) for frame in originals]
    # Refine the sample grid on the longest physical pixel axis. Every
    # selected grid is measured against the registered master at display DPI.
    axis=max(w,h)
    def shape(samples):
        return (max(1,round(w*samples/axis)),max(1,round(h*samples/axis)))
    def fits(samples):
        target=shape(samples)
        return all(distance(ref,displayed(frame.resize(target,Image.Resampling.LANCZOS)))<=tolerance for frame,ref in zip(originals,reference))
    low,high=axis,axis*master
    if low<high and fits(low):
        high=low
    else:
        while high-low>1:
            mid=(low+high)//2
            if fits(mid):high=mid
            else:low=mid
    density=high/axis
    pw,ph=shape(high)
    # Equivalent delivered cells share one slot. Original frame IDs and
    # temporal samples retain their full indexing and original clock.
    unique=[];seen={};slots=[]
    previous_slot=None;previous_display=None
    for frame,ref in zip(originals,reference):
        cell=frame if frame.size==(pw,ph) else frame.resize((pw,ph),Image.Resampling.LANCZOS)
        digest=hashlib.blake2b(cell.tobytes(),digest_size=32).digest()
        if digest in seen:
            slot=seen[digest]
        elif previous_display is not None and distance(ref,previous_display)<=tolerance:
            # Near-static adjacent source poses can reuse the preceding
            # decoded cell if they already meet the same display-domain
            # error bound. Never relax the spatial or codec tolerance.
            slot=previous_slot
        else:
            slot=len(unique);seen[digest]=slot;unique.append(cell)
        slots.append(slot)
        if slot!=previous_slot:
            previous_display=displayed(unique[slot]);previous_slot=slot
    del originals
    def encode_layout(atlas,placements):
        cells=[placements[j] for j in slots]
        alpha=atlas.getchannel('A')
        def restored(decoded,cell):
            x,y,X,Y,ax,ay=cell
            patch=decoded.crop((ax,ay,ax+X-x,ay+Y-y))
            if (x,y,X,Y)==(0,0,pw,ph):return patch
            frame=Image.new('RGBA',(pw,ph))
            frame.paste(patch,(x,y))
            return frame
        def acceptable(decoded):
            if ImageChops.difference(alpha,decoded.getchannel('A')).getbbox():return False
            return all(distance(ref,displayed(restored(decoded,q)))<=tolerance for q,ref in zip(cells,reference))
        def lossless(image):
            buf=io.BytesIO();image.save(buf,'WEBP',lossless=True,method=4,exact=False)
            return buf.getvalue()
        def candidate(quality):
            buf=io.BytesIO()
            atlas.save(buf,'WEBP',quality=quality,alpha_quality=100,method=4,exact=False)
            packed=buf.getvalue()
            with Image.open(io.BytesIO(packed)) as original:decoded=original.convert('RGBA')
            return packed if acceptable(decoded) else None
        # Keep the exact lossless encoding as a measured rate baseline, not
        # just a fallback. More complex ornaments do not justify a larger
        # file when WebP's lossless predictor already wins.
        data=lossless(atlas)
        for quality in (65,78,88,95):
            packed=candidate(quality)
            if packed is not None:
                if len(packed)<len(data):data=packed
                if quality==65:
                    lower=candidate(40) or candidate(55)
                    if lower is not None and len(lower)<len(data):data=lower
                break
        # Train the palette on actual visible colors. Transparent packing
        # gutters contain no appearance information and must not consume
        # the palette budget. Use the same decoded-frame error criterion.
        rgb=atlas.convert('RGB')
        support=np.asarray(alpha)>0
        visible=np.asarray(rgb)[support]
        if len(visible):
            training=Image.fromarray(visible.reshape(1,-1,3),'RGB')
            trained=training.quantize(colors=256,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
            palette=rgb.quantize(palette=trained,dither=Image.Dither.NONE).convert('RGBA')
            palette.putalpha(alpha)
            if acceptable(palette):
                packed=lossless(palette)
                if len(packed)<len(data):data=packed
        return data
    # Compare actual encoded rate against the decoded footprint. Prefer
    # a compact layout only when the reduction in RGBA allocation pays
    # for any extra inline bytes. The objective is representation bytes,
    # not a fabricated estimate of browser latency.
    best=None
    for atlas,placements in pack_cells(unique,pw,ph):
        data=encode_layout(atlas,placements)
        area=atlas.width*atlas.height
        wire=((len(data)+2)//3)*4
        cost=(wire+4*area,wire,area)
        if best is None or cost<best[0]:
            best=(cost,data,atlas.size,placements)
    del unique
    _,data,atlas_size,placements=best
    if role=='native' and density==master:
        original=(ROOT/'assets/naiwa'/c['file']).stat().st_size
        if len(data)>=original and atlas_size[0]*atlas_size[1]>=c['columns']*c['w']*c['rows']*c['h']*master*master:
            return key,None,None
    sx,sy=w/pw,h/ph
    # Frame geometry and atlas translation share one exact logical
    # lattice. The renderer needs only these six numbers per distinct cell.
    geometry=[[x+cx*sx,y+cy*sy,(X-cx)*sx,(Y-cy)*sy,x+(cx-ax)*sx,y+(cy-ay)*sy]
              for cx,cy,X,Y,ax,ay in placements]
    return key,{'file':role+'-'+name+'-'+key+'.webp','atlasWidth':atlas_size[0]*sx,'atlasHeight':atlas_size[1]*sy,
                'cells':geometry,'rasterScale':density,'index':dict(zip(indices,slots))},data

# Track each source sequence once and release its derived accessory frames
# after sparse encoding.
batches={}
for key,request in demand.items():
    c=clips[request['name']]
    batches.setdefault(c['file'],[]).append((key,request))
canonical={}
for name,c in clips.items():
    if c['file'] not in canonical or len(c['sequence'])>len(clips[canonical[c['file']]]['sequence']):
        canonical[c['file']]=name
workers=min(len(demand) or 1,os.process_cpu_count() if hasattr(os,'process_cpu_count') else os.cpu_count() or 1,int(os.environ.get('UV_THREADPOOL_SIZE','4')))
result={}
destination=ROOT/'assets'/'atelier'
written=set()
with ThreadPoolExecutor(max_workers=max(1,workers)) as pool:
    for file,batch in batches.items():
        wanted={}
        for _,request in batch:
            name,role=request['name'],request['role']
            palette=tuple(request['palette'] or ())
            for i in request['indices']:
                if role=='native':registered(role,name,i,palette=palette)
                else:wanted.setdefault(i,set()).add((role,palette))
        name=canonical[file]
        if wanted:
            for i,pose in registered_poses(clips[name],wanted):
                density=clips[name]['rasterScale']
                frame,x,y=canvas(clips[name],i,density)
                prepared=(frame,x,y)
                for role,palette in wanted[i]:registered(role,name,i,pose,palette,prepared)
        for key,metadata,data in pool.map(encode,batch):
            if metadata is not None:
                name='naiwa-texture-'+hashlib.sha256(data).hexdigest()+'.webp'
                if name not in written:
                    target=destination/name
                    if not target.exists():target.write_bytes(data)
                    written.add(name)
                metadata['texture']=name
            result[key]=metadata
        dressed.clear()
        sources.pop(file,None)
json.dump(result,sys.stdout,separators=(',',':'))
