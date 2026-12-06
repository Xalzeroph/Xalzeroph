"""Compile pose-registered wardrobe sprites from the selected native frames.

The native body is preserved. A shared, contact-registered anatomical material
field is transported bidirectionally through each source sequence. Source
occlusion and luminance supply depth cues and lighting.
Only referenced frame indices are packed. A role atlas is a derived delivery
artifact, not a second animation library.
"""
import cv2
import numpy as np
import base64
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

def band(t,lo,hi,edge):
    return smooth(lo-edge,lo+edge,t)*(1-smooth(hi-edge,hi+edge,t))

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
    return {'gray':gray,'alpha':alpha,'mask':mask,'dist':dist,'core':core,'torso':torso,'r':r,
        'candidates':np.asarray(candidates,np.float32),'scores':np.asarray(scores),'evidence':evidence}

def anatomy(g,head,eye_strength,x,y):
    torso=g['torso'];r=g['r'];core=g['core'];dist=g['dist']
    dx,dy=x-torso[0],y-torso[1]
    axis=torso-head
    axis/=max(float(np.linalg.norm(axis)),1.)
    cross=np.array([axis[1],-axis[0]],np.float32)
    longitudinal=dx*axis[0]+dy*axis[1]
    transverse=dx*cross[0]+dy*cross[1]
    mass=max(float(core.sum()),1.)
    width=max(r*.78,2.2*math.sqrt(float((core*transverse**2).sum()/mass)))
    length=max(r*.78,2.2*math.sqrt(float((core*longitudinal**2).sum()/mass)))
    hr=max(1.,min(r*.57,float(sample(dist,head))))
    hdist=float(np.dot(torso-head,axis))
    extent=max(hdist+hr+length,1.)
    u=transverse/width
    v=(longitudinal+hdist+hr)/extent
    body=smooth(1.48,.98,np.hypot(transverse/width,longitudinal/length))
    body*=smooth(.65,1.32,np.hypot(x-head[0],y-head[1])/hr)
    field=np.stack((u,v,body),axis=-1).astype(np.float32)
    front=(1-float(smooth(.25,.85,abs(axis[0]))))*float(smooth(.012,.16,eye_strength))
    return {'field':field,'gray':g['gray'],'alpha':g['alpha'],'head':head,'torso':torso,'radius':hr,'front':front}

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

def crown(g,head,r):
    # A frog crawling on its belly still has an upward crown: the torso
    # longitudinal axis is not a headwear rotation. Attach to the local
    # upper silhouette near the tracked head, with the contour tangent.
    mask=g['mask'];H,W=mask.shape
    x=float(np.clip(head[0],0,W-1));y=float(np.clip(head[1],0,H-1))
    def top(px):
        i=int(np.clip(round(px),0,W-1));j=int(round(y))
        if not mask[j,i]:
            hits=np.flatnonzero(mask[:,i])
            if not len(hits):return y-r
            j=int(hits[np.argmin(np.abs(hits-y))])
        while j>0 and mask[j-1,i]:j-=1
        return float(j)
    d=max(1.,r*.4)
    y0=top(x);slope=(top(x+d)-top(x-d))/(2*d)
    slope=float(np.clip(slope,-.75,.75))
    cross=np.array([1.,slope],np.float32);cross/=np.linalg.norm(cross)
    return np.array([x,y0],np.float32),np.array([-cross[1],cross[0]],np.float32)

def flow(a,b):
    # The native atlas is small and already contact-registered. Dense
    # bidirectional transport is computed once per source pair, never per role.
    window=max(5,(min(a.shape)//4)|1)
    return cv2.calcOpticalFlowFarneback(a,b,None,.5,2,window,3,5,1.2,0)

def sample(a,p):
    q=np.asarray(p,np.float32).reshape(1,1,2)
    return cv2.remap(a,q,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)[0,0]

def transport(prior,previous,previous_prior,back,forward,grid):
    coords=grid+back
    def warp(a):return cv2.remap(a,coords,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
    oldalpha=warp(previous_prior['alpha'])
    error=np.linalg.norm(back+warp(forward),axis=2)
    photo=np.abs(prior['gray'].astype(np.float32)-warp(previous_prior['gray']).astype(np.float32))/255
    overlap=(oldalpha>.5)&(prior['alpha']>.5)
    noise=max(1/255,float(np.median(photo[overlap])) if overlap.any() else 1/255)
    conf=np.exp(-error**2/(1+np.linalg.norm(back,axis=2)))*np.exp(-photo/(noise+1/255))*oldalpha*prior['alpha']
    old=warp(previous['field'])
    # Prior anchoring prevents sequential flow drift and handles newly
    # exposed body surfaces. A transported texel never crosses empty space.
    delta=old[...,:2]-prior['field'][...,:2]
    discrepancy=np.linalg.norm(delta,axis=2)
    conf/=1+discrepancy
    blend=conf/(1+conf)
    field=prior['field'].copy()
    field[...,:2]+=delta*blend[...,None]
    # The current silhouette remains authoritative for material coverage.
    out={**prior,'field':field}
    for key in ('head','torso'):
        p=previous[key]
        predicted=p+sample(forward,p)
        weight=float(sample(conf,predicted))
        out[key]=(prior[key]+weight*predicted)/(1+weight)
    weight=float(sample(conf,out['head']))
    out['radius']=(prior['radius']+weight*previous['radius'])/(1+weight)
    out['front']=(prior['front']+weight*previous['front'])/(1+weight)
    return out

def registered_poses(c,wanted,reference):
    # Canonical source order is shared by aliases, reversed transitions and
    # all six characters. Bidirectional estimates avoid one-sided lag.
    sequence=list(dict.fromkeys(c['sequence']))
    first=canvas(c,sequence[0])[0]
    yy,xx=np.indices((first.height,first.width),dtype=np.float32)
    grid=np.stack((xx,yy),axis=-1)
    geometries=[geometry(canvas(c,i)[0],xx,yy) for i in sequence]
    pairs=[(flow(a['gray'],b['gray']),flow(b['gray'],a['gray'])) for a,b in zip(geometries,geometries[1:])]
    path=head_path(geometries,pairs)
    priors=[anatomy(g,g['candidates'][i],g['evidence'][i],xx,yy) for g,i in zip(geometries,path)]
    forward={};previous=priors[0]
    if sequence[0] in wanted:forward[sequence[0]]=previous
    for k,(f,b) in enumerate(pairs,1):
        previous=transport(priors[k],previous,priors[k-1],b,f,grid)
        if sequence[k] in wanted:forward[sequence[k]]=previous
    previous=priors[-1]
    for k in range(len(sequence)-1,-1,-1):
        if k<len(sequence)-1:
            f,b=pairs[k]
            previous=transport(priors[k],previous,priors[k+1],f,b,grid)
        i=sequence[k]
        if i not in wanted:continue
        a=forward.pop(i)
        pose={key:(a[key]+previous[key])*.5 for key in ('field','head','torso','radius','front')}
        pose['crown'],pose['axis']=crown(geometries[k],pose['head'],pose['radius'])
        # The free ornament tips respond to measured head velocity; the
        # attachment remains at the same crown contact throughout the clip.
        prev=max(0,k-1);nxt=min(len(sequence)-1,k+1)
        velocity=geometries[nxt]['candidates'][path[nxt]]-geometries[prev]['candidates'][path[prev]]
        tangent=np.array([pose['axis'][1],-pose['axis'][0]])
        pose['sway']=float(np.tanh(np.dot(velocity,tangent)/max(pose['radius'],1.)))*min(1,k,len(sequence)-1-k)
        pose['illumination']=reference
        yield i,pose

# Every role is a stack of data-defined cut pieces, textile materials,
# surface patterns and head-local attachments. No action or role branch.
def shape_field(s,u,t,front):
    kind=s['type']
    if kind=='ellipse':
        return 1-smooth(.85,1.05,np.hypot((u-s['u'])/s['rx'],(t-s['t'])/s['ry']))
    a,b=s['t'];z=np.clip((t-a)/(b-a),0,1)
    q=u-s.get('u',0)
    if s.get('mirror'):q=np.abs(u)-s.get('u',0)
    q=q-s.get('slope',0)*(z-.5)
    if kind=='panel':
        width=s['w']*(1-s.get('taper',.24)*(2*z-1)**2)
        lateral=np.clip(np.abs(q)/np.maximum(width,.01),0,1)
        # Curved shoulders and hem instead of rectangular decals. The shape
        # is expressed in material coordinates, so motion cannot rotate it
        # independently of the underlying torso.
        neckline=a+(b-a)*(.08+.08*front)*(1-lateral*lateral)
        hem=b-(b-a)*.10*lateral*lateral
        coverage=smooth(neckline-(b-a)*.035,neckline+(b-a)*.035,t)*(1-smooth(hem-(b-a)*.035,hem+(b-a)*.035,t))*smooth(1.02,.91,np.abs(q)/np.maximum(width,.01))
        opening=s.get('opening',0)
        if opening:coverage*=1-front*(1-smooth(opening*.5,opening*1.5,np.abs(q)))
        return coverage
    return band(t,a,b,(b-a)*.09)*smooth(1.02,.74,np.abs(q)/s['w'])

def pattern_color(base,patterns,u,t):
    value=np.broadcast_to(np.asarray(base,np.float32),(*u.shape,3)).copy()
    if not patterns:return value
    ux,uy=grad(u);tx,ty=grad(t)
    def stripe(v,footprint,width):
        span=np.maximum(footprint,np.sqrt(np.finfo(np.float32).eps))
        def integral(x):
            whole=np.floor(x)
            return whole*(2*width)+np.clip(x-whole,0,2*width)
        center=v+width
        return np.clip((integral(center+span*.5)-integral(center-span*.5))/span,0,1)
    for p in patterns:
        fu,fv=p['frequency'];w=p['width']
        pu=stripe(u*fu,fu*(np.abs(ux)+np.abs(uy)),w)
        pv=stripe(t*fv,fv*(np.abs(tx)+np.abs(ty)),w)
        if p['type']=='plaid':
            value=mix(value,p['colors'][0],pu*p['strength'][0])
            value=mix(value,p['colors'][1],pv*p['strength'][1])
        else:value=mix(value,p['color'],pu*pv*p['strength'])
    return value

def grad(im):
    im=np.asarray(im,dtype=np.float32)
    return cv2.Sobel(im,cv2.CV_32F,1,0,ksize=3,scale=.125),cv2.Sobel(im,cv2.CV_32F,0,1,ksize=3,scale=.125)

def srgb_to_linear(x):
    x=np.asarray(x,dtype=np.float32)
    return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)

def linear_to_srgb(x):
    x=np.clip(x,0,1)
    return np.where(x<=.0031308,12.92*x,1.055*x**(1/2.4)-.055)

def over(rgb,alpha,color,coverage):
    a=coverage+alpha*(1-coverage)
    rgb=(color*coverage[...,None]+rgb*(alpha*(1-coverage))[...,None])/np.maximum(a[...,None],1e-7)
    return rgb,a

def fitted_cross_section(u,t,skin,body):
    # Recover the transverse silhouette in material coordinates. One
    # longitudinal bin per logical source pixel, with interpolated radii.
    # Restrict the measurements to the anatomical torso, not the head or
    # distal limbs. Both sides retain their independently observed widths.
    eligible=skin&(body>.25)
    if not eligible.any():return u
    v=t[eligible];q=u[eligible]
    lower,upper=float(v.min()),float(v.max())
    bins=max(2,math.ceil((upper-lower)*unit))
    centers=np.linspace(lower,upper,bins,dtype=np.float32)
    ix=np.clip(np.rint((v-lower)/max(upper-lower,1e-6)*(bins-1)).astype(np.int32),0,bins-1)
    left=np.full(bins,np.inf,np.float32);right=np.full(bins,-np.inf,np.float32)
    np.minimum.at(left,ix,q);np.maximum.at(right,ix,q)
    valid=np.isfinite(left)&np.isfinite(right)
    left=np.interp(centers,centers[valid],left[valid]).astype(np.float32)
    right=np.interp(centers,centers[valid],right[valid]).astype(np.float32)
    # Smooth the sampled contour in the native material grid, not over
    # animation time or across the foreground silhouette.
    # Fit in the already bidirectionally registered high-density field.
    # Suppress silhouette sampling noise over the measured longitudinal
    # pixel footprint; retain the native body width variation.
    dux,duy=grad(t)
    footprint=float(np.median(np.hypot(dux,duy)[eligible]))
    sigma=max(1.,footprint*(bins-1)/max(upper-lower,1e-6))
    for edge in (left,right):
        edge[:]=cv2.GaussianBlur(edge.reshape(1,-1),(0,0),sigma).ravel()
    l=np.interp(t,centers,left);r=np.interp(t,centers,right)
    middle=(l+r)*.5;half=np.maximum((r-l)*.5,1/unit)
    fitted=((u-middle)/half).astype(np.float32)
    return fitted

def surface(im,pose,density):
    # Geometry, native shading and foreground segmentation are a shared
    # observation. All outfits consume the same surface and depth ordering.
    rgba=np.asarray(im,dtype=np.float32)/255
    native,alpha=rgba[...,:3],rgba[...,3]
    lum=native@np.array([.3,.6,.1],np.float32)
    field=cv2.resize(pose['field'],(im.width,im.height),interpolation=cv2.INTER_CUBIC) if density!=1 else pose['field']
    u,t,support=np.moveaxis(field,-1,0)
    support=np.clip(support,0,1)
    skin=alpha>.5
    body=support.copy()
    fitted=fitted_cross_section(u,t,skin,body)
    yy,xx=np.indices(alpha.shape,dtype=np.float32)
    head=(pose['head']+.5)*density-.5
    headRadius=max(1.,pose['radius']*density)
    headGuard=smooth(.9,1.45,np.hypot(xx-head[0],yy-head[1])/headRadius)
    # A source-guided watershed separates thick torso from thin extremities.
    # Markers come from the measured body field and distance ridges, never
    # from the clip name or the role. Its boundaries follow native shading.
    distance=cv2.distanceTransform(skin.astype(np.uint8),cv2.DIST_L2,5)
    radius=max(1.,float(distance.max()))
    torsoSeed=(support>.88)&(distance>radius*.54)&skin
    outsideSeed=((support<.22)|((support<.86)&(distance<radius*.24)))&skin
    foreground=np.zeros_like(alpha)
    if torsoSeed.any() and outsideSeed.any():
        markers=np.zeros(alpha.shape,np.int32)
        markers[~skin]=3
        markers[outsideSeed]=2
        markers[torsoSeed]=1
        image=np.ascontiguousarray(np.rint(native*255).astype(np.uint8))
        cv2.watershed(image,markers)
        # Use the foreground boundary only where the geometric field is
        # ambiguous; the deep torso remains a stable material anchor.
        torso=(markers==1).astype(np.float32)
        torso=cv2.GaussianBlur(torso,(0,0),max(.45,density*.32))
        support*=smooth(.08,.88,np.maximum(torso,smooth(.89,.99,support)))
        # The outside basin is evidence of a protruding body part. Keep
        # the head and paws in front, without erasing the deep torso.
        exterior=(markers==2).astype(np.float32)
        exterior=cv2.GaussianBlur(exterior,(0,0),max(.45,density*.32))
        foreground=exterior*(1-smooth(.89,.99,body))
    # Use the sampled native contour rather than clothing opacity for the
    # face and paws; all cut pieces share the foreground visibility field.
    core=(support>.65)&skin
    stat=lum[core] if core.any() else lum[skin]
    ref=pose['illumination']
    lo,hi=np.quantile(stat,[.06,.25])
    # Dark foreground details are preserved using local source contrast,
    # rather than a fixed yellow color or a per-animation occlusion rule.
    occlusion=smooth(lo*.62,max(hi*.88,lo*.62+1e-5),lum)
    local=cv2.GaussianBlur(lum*alpha,(0,0),density)/np.maximum(cv2.GaussianBlur(alpha,(0,0),density),1e-5)
    contrast=np.maximum(local-lum,0)
    threshold=max(float(np.quantile(contrast[core],.9)) if core.any() else .05,1/255)
    occlusion*=1-smooth(threshold,threshold*2.6,contrast)*(1-smooth(lo,hi+1e-5,lum))
    # Soft depth priority is shared by all materials and derived from
    # source anatomy, not from the color of the outfit.
    foreground=np.maximum(foreground,(1-headGuard)*alpha)
    ux,uy=grad(u);tx,ty=grad(t)
    stretch=np.hypot(tx,ty)
    typical=max(float(np.median(stretch[core])) if core.any() else 1/density,1e-6)
    strain=np.clip(np.log(np.maximum(stretch,typical*.2)/typical),-1.5,1.5)
    # Inverse material-coordinate compression determines where fabric gathers.
    compression=np.maximum(strain,0)
    scale=max(1.,math.sqrt(float(alpha.sum())))
    lighting=np.clip(lum/ref,.32,1.48)
    lightX,lightY=grad(cv2.GaussianBlur(lum,(0,0),max(.6,density*.7)))
    # The source illumination supplies the local light direction.
    direction=np.array([float(lightX[core].mean()),float(lightY[core].mean())]) if core.any() else np.zeros(2)
    direction/=max(float(np.linalg.norm(direction)),1e-6)
    return dict(native=native,alpha=alpha,u=u,t=t,support=support,occlusion=occlusion,fitted=fitted,body=body,headGuard=headGuard,
        scale=scale,lighting=lighting,direction=direction,compression=compression,foreground=foreground,
        ux=ux,uy=uy,stretch=stretch)

def dress(im,role,pose,palette,density,observed):
    native,alpha,u,t,support,occlusion,scale,lighting,direction,compression,ux,uy,stretch=(
        observed[k] for k in ('native','alpha','u','t','support','occlusion','scale','lighting','direction','compression','ux','uy','stretch'))
    rgb=srgb_to_linear(native);outalpha=alpha.copy()
    spec=style['roles'][role]
    # The color concentration comes from the actual grouped language
    # distribution. The authored identity is a single prior observation.
    base=255*linear_to_srgb(mix(srgb_to_linear(np.asarray(spec['base'])/255),srgb_to_linear(np.asarray(palette[:3])/255),palette[3]/(1+palette[3]))) if palette else spec['base']
    garment=None
    for layer in spec['layers']:
        m=style['materials'][layer['material']]
        wrap=layer.get('wrap',False)
        mount=layer.get('mount','body')
        material_u=observed['fitted'] if wrap or mount!='body' else u
        material_support=np.maximum(support,smooth(.25,.8,observed['body'])) if wrap else support
        visibility=1-layer['front']*(1-pose['front'])
        # Separate the material cut from the native foreground mask.
        # A one-pixel signed-distance antialias ramp is sampled on the
        # master raster rather than using a body-sized blurred edge.
        cut=shape_field(layer['shape'],material_u,t,pose['front'])
        region=(cut>.5)&(material_support>.5)&(alpha>.5)
        if not region.any():continue
        # Evaluate the continuous cut and anatomical fields at their
        # local pixel footprint. Binary contours are used for extrusion,
        # not as the final raster boundary.
        def antialias(field):
            gx,gy=grad(field)
            return smooth(-.5,.5,(field-.5)/np.maximum(np.hypot(gx,gy),np.finfo(np.float32).eps))
        coverage=antialias(cut)*antialias(material_support)*occlusion*alpha*visibility
        if mount=='garment' and garment is not None:coverage*=garment
        # The arm-root sleeve may cover a proximal limb, but a torso
        # panel should not paint over a paw in front of it.
        if wrap:coverage*=1-observed['foreground']
        sleeve=np.zeros_like(alpha)
        cuff=np.zeros_like(alpha)
        sleeve_u,sleeve_t=material_u,t
        if wrap and layer.get('sleeveLength',0):
            # The shoulder seam is the proximal lateral part of the
            # actual cut. Extend onto connected native upper-arm pixels
            # in physical image coordinates, rather than stamping a sleeve
            # at a predefined animation-specific angle.
            a,b=layer['shape']['t']
            roots=(coverage>.5)&(np.abs(material_u)>.5)&(t<a+(b-a)/3)
            if roots.any():
                distance,labels=cv2.distanceTransformWithLabels((~roots).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
                length=scale*layer['sleeveLength']
                # Stay on the shoulder-side surface; the head and distal
                # paws never inherit the cut merely by projection overlap.
                reach=smooth(length+.5,max(0.,length-.5),distance)
                connected=(reach>.5)&(alpha>.5)&(observed['headGuard']>.5)
                n,components=cv2.connectedComponents(connected.astype(np.uint8),connectivity=8)
                touching=np.zeros(n,dtype=bool)
                touching[components[roots&connected]]=True
                touching[0]=False
                attached=touching[components]
                sleeve=reach*attached*alpha*observed['headGuard']*occlusion*visibility
                coverage=np.maximum(coverage,sleeve)
                cuff=np.exp(-((distance-length)/(max(.5,scale*m['thickness'])))**2)*sleeve
                # A sleeve inherits the shoulder seam's material chart.
                # Extend the chart along the measured upper-arm displacement
                # rather than extrapolate a narrow torso cross-section.
                ys,xs=np.nonzero(roots);count=int(labels.max())+1
                lx=np.zeros(count,np.int32);ly=np.zeros(count,np.int32)
                lx[labels[ys,xs]]=xs;ly[labels[ys,xs]]=ys
                sy,sx=ly[labels],lx[labels]
                ux0,uy0=grad(material_u);tx0,ty0=grad(t)
                yy,xx=np.indices(alpha.shape,dtype=np.float32)
                dx,dy=xx-sx,yy-sy
                extension=sleeve*(1-antialias(cut))
                sleeve_u=material_u+extension*(material_u[sy,sx]+ux0[sy,sx]*dx+uy0[sy,sx]*dy-material_u)
                sleeve_t=t+extension*(t[sy,sx]+tx0[sy,sx]*dx+ty0[sy,sx]*dy-t)
        nominal=np.clip(cut*material_support*visibility,0,1)
        seed=coverage>.45
        if not seed.any():continue
        if wrap:
            # A sewn panel is a connected piece. A detached fragment
            # created by a projected cut cannot float on a distant paw.
            n,labels,stats,_=cv2.connectedComponentsWithStats(seed.astype(np.uint8),connectivity=8)
            if n>2:
                # Keep all components connected to the deep torso or a
                # proximal sleeve; remove only anatomically detached islands.
                anchor=(material_support>.88)&(observed['foreground']<.5)&seed
                keep=np.zeros(n,dtype=bool);keep[labels[anchor]]=True
                keep[0]=False
                if not keep.any():keep[1+int(np.argmax(stats[1:,cv2.CC_STAT_AREA]))]=True
                selected=keep[labels]
                distance=cv2.distanceTransform((~selected).astype(np.uint8),cv2.DIST_L2,5)
                coverage*=smooth(1.5,.5,distance)
                seed=coverage>.45
        # Ease is proportional to the observed body scale and material
        # construction. Only connected cloth edges may extend off the body.
        thickness=max(.5,m['thickness']*scale)
        ease=m['ease']*scale
        # The extrusion uses a single distance transform per cut.
        # Extend only a continuous textile edge. The native foreground
        # remains in front, while a narrow fabric hem may leave the skin.
        # A fitted garment has its own visible silhouette. Extend from
        # the connected cut edge into transparent space only, transporting
        # material coordinates and light from the nearest covered texel.
        # This cannot paint across a native foreground limb.
        if wrap:
            outer,labels=cv2.distanceTransformWithLabels((~seed).astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
            yy,xx=np.nonzero(seed)
            count=int(labels.max())+1
            lookup_x=np.zeros(count,np.int32);lookup_y=np.zeros(count,np.int32)
            lookup_x[labels[yy,xx]]=xx;lookup_y[labels[yy,xx]]=yy
            shell=smooth(ease+thickness+.5,max(0.,ease+thickness-.5),outer)*(1-alpha)*visibility*observed['headGuard']
            coverage=np.maximum(coverage,shell)
            sy,sx=lookup_y[labels],lookup_x[labels]
            outside=(alpha<.5)&(shell>0)
            U=np.where(outside,sleeve_u[sy,sx],sleeve_u)
            T=np.where(outside,sleeve_t[sy,sx],sleeve_t)
            light=np.where(outside,lighting[sy,sx],lighting)
        else:
            outer=cv2.distanceTransform((~seed).astype(np.uint8),cv2.DIST_L2,5)
            edge=smooth(ease+.5,max(0.,ease-.5),outer)
            coverage=np.maximum(coverage,edge*(1-alpha)*nominal)
            U,T,light=material_u,t,lighting
        if mount=='garment' and garment is not None:coverage=np.minimum(coverage,garment)
        coverage=np.clip(coverage,0,1)
        if wrap:garment=coverage.copy()
        # Thickness belongs to the garment's new silhouette, rather
        # than the original skin cut. The bevel exposes the hem edge.
        seed=coverage>.45
        inside=cv2.distanceTransform(seed.astype(np.uint8),cv2.DIST_L2,5)
        edgeRelief=1-np.exp(-inside/max(thickness,1e-5))
        wave=np.sin(2*math.pi*(T*(3+m['weave']*.13)+.37*U))
        # Real fabric gathers more strongly under compressive strain; an
        # amplitude-limited second harmonic prevents a stamped sine pattern.
        wrinkle=wave+.27*np.sin(2*math.pi*(T*(5+m['weave']*.17)-.65*U))
        fold=thickness*m['fold']*compression*wrinkle*edgeRelief
        height=thickness*edgeRelief+fold
        gx,gy=grad(height)
        normal=np.sqrt(1+gx*gx+gy*gy)
        diffuse=(1-.37*(gx*direction[0]+gy*direction[1]))/normal
        gloss=np.maximum(0,1/normal)**(2+8*m['roughness'])
        seam=np.exp(-np.maximum(inside-0.5,0)/max(thickness*.65,.5))*seed
        hem=np.maximum(np.exp(-((inside-thickness)/max(.5,thickness*.4))**2)*seed,cuff)
        # Material-scale weave is stable in UV coordinates and attenuated
        # automatically when its local screen sampling would alias.
        frequency=m['weave']
        detail=np.cos(2*math.pi*U*frequency)*np.cos(2*math.pi*T*frequency*2)
        dux,duy=grad(U) if wrap or mount!='body' else (ux,uy)
        footprint=frequency*np.maximum(np.hypot(dux,duy),2*stretch)
        weave=detail*np.exp(-2*footprint**2)*(.06*m['roughness'])
        pigment=pattern_color(base if layer['color']=='base' else layer['color'],layer['pattern'],U,T)/255
        if wrap:
            # Fabric bridges minor skin detail; low-frequency anatomical
            # shading survives while the garment's own folds supply relief.
            blur=lambda a:cv2.GaussianBlur(a,(0,0),max(.5,thickness))
            broad=blur(light*coverage)/np.maximum(blur(coverage),np.finfo(np.float32).eps)
            light=np.where(coverage>0,broad,light)
        shade=np.clip(light*(.63+.37*diffuse)*(1+weave)-.13*seam+.075*hem,.22,1.55)
        cloth=np.clip(pigment*shade[...,None]+(m['sheen']*.12*gloss+.045*seam)[...,None],0,1)
        # The raised seam casts a contact shadow onto the body or underlying
        # fabric. The garment is composited as a volume, not as a skin decal.
        cast=cv2.GaussianBlur(coverage,(0,0),max(.6,thickness*.8))*(1-coverage)
        rgb*=1-(cast*.22*(1-observed['foreground']))[...,None]
        rgb,outalpha=over(rgb,outalpha,srgb_to_linear(cloth),coverage)
    out=Image.fromarray(np.rint(np.clip(np.dstack((linear_to_srgb(rgb),outalpha)),0,1)*255).astype(np.uint8),'RGBA')
    crownSpec=spec.get('crown')
    if not crownSpec:return out
    hx,hy=(pose['crown']+.5)*density-.5
    ax,ay=pose['axis'];bx,by=ay,-ax
    r=pose['radius']*density
    mat=style['materials'][crownSpec['material']]
    # Free tips bend smoothly under head motion while their bases stay fixed.
    # Supersample the vector accessory, then integrate onto the delivered
    # raster grid. Its physical contact coordinates do not change.
    supersample=2
    def xy(p):
        u,v=p
        u-=pose['sway']*mat['flex']*max(0.,-v)**2*.32
        return round((hx+r*(bx*u+ax*v))*supersample),round((hy+r*(by*u+ay*v))*supersample)
    layer=Image.new('RGBA',(im.width*supersample,im.height*supersample));d=ImageDraw.Draw(layer)
    for part in crownSpec['paths']:
        pts=[xy(p) for p in part['points']]
        c=tuple(part['color'])+(255,)
        if part['type']=='line':
            d.line(pts,fill=c,width=max(1,round(part['width']*r*supersample)),joint='curve')
        else:d.polygon(pts,fill=c)
    pixels=np.asarray(layer.resize(im.size,Image.Resampling.LANCZOS),dtype=np.float32)/255
    mask=pixels[...,3]
    depth=cv2.distanceTransform((mask>.1).astype(np.uint8),cv2.DIST_L2,5)
    dx,dy=grad(depth)
    bevel=np.clip(1-.26*(dx*direction[0]+dy*direction[1]),.65,1.25)
    pixels[...,:3]=np.clip(pixels[...,:3]*bevel[...,None]+(.13*mat['sheen']*np.exp(-depth/max(.5,density*.5)))[...,None],0,1)
    # A head-local ornament shades the original skin at its contact, then
    # uses the same linear-light alpha composition as every textile layer.
    body=np.asarray(out,dtype=np.float32)/255
    cast=cv2.GaussianBlur(mask,(0,0),max(.6,mat['thickness']*r))*(1-mask)
    bodyrgb=srgb_to_linear(body[...,:3])*(1-cast*(1-mat['roughness']))[...,None]
    composed,a=over(bodyrgb,body[...,3],srgb_to_linear(pixels[...,:3]),mask)
    return Image.fromarray(np.rint(np.clip(np.dstack((linear_to_srgb(composed),a)),0,1)*255).astype(np.uint8),'RGBA')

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
        frame,x,y,observation=prepared
        value=(dress(frame,role,pose,palette,density,observation),x,y)
    dressed[key]=value
    return value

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
    if not valid:return key,None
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
    # Exact equal delivered RGBA cells share one slot. Original frame IDs
    # and temporal samples retain their full indexing.
    unique=[];seen={};slots=[]
    for frame in originals:
        cell=frame if frame.size==(pw,ph) else frame.resize((pw,ph),Image.Resampling.LANCZOS)
        digest=hashlib.blake2b(cell.tobytes(),digest_size=32).digest()
        if digest not in seen:
            seen[digest]=len(unique);unique.append(cell)
        slots.append(seen[digest])
    del originals
    n=len(unique)
    lo=max(1,math.ceil(n/max(1,16383//ph)));hi=min(n,16383//pw)
    columns=min(range(lo,hi+1),key=lambda c:(max(c*pw,math.ceil(n/c)*ph),c*math.ceil(n/c)))
    rows=math.ceil(n/columns)
    atlas=Image.new('RGBA',(columns*pw,rows*ph))
    for j,cell in enumerate(unique):
        atlas.paste(cell,((j%columns)*pw,(j//columns)*ph))
    del unique
    cells=[(j%columns*pw,j//columns*ph,(j%columns+1)*pw,(j//columns+1)*ph) for j in slots]
    alpha=atlas.getchannel('A')
    def acceptable(decoded):
        if ImageChops.difference(alpha,decoded.getchannel('A')).getbbox():return False
        return all(distance(ref,displayed(decoded.crop(q)))<=tolerance for q,ref in zip(cells,reference))
    def candidate(quality):
        buf=io.BytesIO()
        atlas.save(buf,'WEBP',quality=quality,alpha_quality=100,method=4,exact=False)
        packed=buf.getvalue()
        with Image.open(io.BytesIO(packed)) as original:decoded=original.convert('RGBA')
        return packed if acceptable(decoded) else None
    def lossless(image):
        buf=io.BytesIO();image.save(buf,'WEBP',lossless=True,method=4,exact=False)
        return buf.getvalue()
    # Search the low-rate branch only when the existing quality threshold
    # already passes. A palette-coded lossless alternative can avoid
    # chroma subsampling while keeping the delivered alpha plane exact.
    data=candidate(65)
    if data is not None:
        smaller=candidate(40)
        if smaller is None:smaller=candidate(55)
        if smaller is not None and len(smaller)<len(data):data=smaller
    else:
        for quality in (78,88,95):
            data=candidate(quality)
            if data is not None:break
    palette=atlas.convert('RGB').quantize(colors=256,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE).convert('RGBA')
    palette.putalpha(alpha)
    if acceptable(palette):
        packed=lossless(palette)
        if data is None or len(packed)<len(data):data=packed
    if data is None:data=lossless(atlas)
    if role=='native' and density==master:
        original=(ROOT/'assets/naiwa'/c['file']).stat().st_size
        if len(data)>=original and atlas.width*atlas.height>=c['columns']*c['w']*c['rows']*c['h']*master*master:
            return key,None
    return key,{'file':role+'-'+name+'-'+key+'.webp','x':x,'y':y,'w':w,'h':h,'columns':columns,'rows':rows,
                'rasterScale':density,'index':dict(zip(indices,slots)),'uri':'data:image/webp;base64,'+base64.b64encode(data).decode('ascii')}

# Work on one source atlas at a time. Shared material coordinates are
# computed once and dressed textures are released after sparse encoding.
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
# The pinned camera registration determines source family. A common
# body-interior lighting reference avoids independent clip normalization.
reference_samples={}
for file,name in canonical.items():
    c=clips[name]
    for i in set((c['sequence'][0],c['sequence'][-1])):
        im=np.asarray(native_frame(c,i,1),dtype=np.float32)/255
        dist=cv2.distanceTransform((im[...,3]>.5).astype(np.uint8),cv2.DIST_L2,5)
        weight=dist**4
        if weight.sum():reference_samples.setdefault(c['sourcePixelsPerUnit'],[]).append(float((weight*(im[...,:3]@np.array([.3,.6,.1],np.float32))).sum()/weight.sum()))
    sources.pop(file,None)
references={k:max(float(np.median(v)),np.finfo(np.float32).eps) for k,v in reference_samples.items()}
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
            for i,pose in registered_poses(clips[name],wanted,references[clips[name]['sourcePixelsPerUnit']]):
                density=clips[name]['rasterScale']
                frame,x,y=canvas(clips[name],i,density)
                prepared=(frame,x,y,surface(frame,pose,density))
                for role,palette in wanted[i]:registered(role,name,i,pose,palette,prepared)
        result.update(pool.map(encode,batch))
        dressed.clear()
        sources.pop(file,None)
json.dump(result,sys.stdout,separators=(',',':'))
