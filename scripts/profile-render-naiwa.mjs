import fs from 'node:fs/promises';
import path from 'node:path';
import {hash} from './profile-platform-utils.mjs';
import {fmt,units,svg as makeSvg} from './profile-render-primitives.mjs';
import {scheduleColony,radiusOf} from './profile-naiwa-planner.mjs';
import {PROFILE_FRAME_STYLE,PROFILE_TYPOGRAPHY,PROFILE_NATIVE_LAYOUT} from './profile-visual-contracts.mjs';

// A compile-time world for GitHub's independent, sandboxed SVG image documents.
// Shared nominal time, not a claim that separately loaded images share a clock.
const policy={playbackRate:2,textureFps:30,readingPixels:{desktop:76,mobile:70},readingWidth:PROFILE_TYPOGRAPHY.renderedWidth,blendTime:0};
const precision=x=>Number(x.toFixed(8));
const pose=(x,y,angle,face)=>({x,y,angle,face});
const reversePose=p=>({...p,face:-p.face});
const dimension=s=>{
 const m=s.match(/<svg\b[^>]*\bviewBox="0 0 ([\d.]+) ([\d.]+)"/);
 return m?{w:Number(m[1]),h:Number(m[2])}:null;
};
// The authored document is the only surface registry. The two transport
// adapters expose the same local geometric domain to the world planner.
const viewports=['desktop','mobile'],appearance=['dark','light'];
function pictureVariants(markup){
 const img=markup.match(/<img\b[^>]*>/)?.[0]||'';
 const fallback=img.match(/\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
 if(!fallback)return null;
 const sources=[...markup.matchAll(/<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g)];
 return viewports.flatMap(viewport=>appearance.map(theme=>{
  const selected=sources.find(([,media])=>(!media.includes('max-width')||viewport==='mobile')&&(!media.includes('dark')||theme==='dark'));
  return {name:selected?.[2]||fallback,viewport,theme};
 }));
}
function visibleSurfaces(markup,byName,seed){
 let depth=0,band=0,paragraph=0,heading=0;
 const full=[],groups=new Map(),tables=[];
 const collect=e=>{
  const key=[band,e.depth,e.transport,e.transport==='inline'?paragraph:e.transport==='native'?heading:0].join('|');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(e);
 };
 for(const m of markup.matchAll(/<\/?details\b[^>]*>|<table\b[^>]*>|<\/table>|<td\b[^>]*>|<p\b[^>]*>|<h[1-6]\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g)){
  const tag=m[0],at=m.index,end=at+tag.length;
  if(tag.startsWith('</details')){depth--;continue;}
  if(tag.startsWith('<details')){depth++;continue;}
  if(/^<p\b/.test(tag)){paragraph++;continue;}
  if(/^<h[1-6]\b/.test(tag)){heading++;continue;}
  if(tag.startsWith('<table')){tables.push({depth,at,cell:null});continue;}
  if(tag.startsWith('<td')){const t=tables.at(-1);if(t&&!t.cell)t.cell=end;continue;}
  if(tag==='</table>'){
   const t=tables.pop();
   if(t?.cell!=null)collect({at:t.cell,end:t.cell,depth:t.depth,transport:'native',sourceAt:t.at,label:markup.slice(t.cell,at).match(/\balt="([^"]+)"/)?.[1]??null});
   continue;
  }
  // A native table owns its boundary; its 1px width anchors and tiny
  // metadata glyphs cannot become independent physical surfaces.
  const variants=pictureVariants(tag),img=tag.match(/<img\b[^>]*>/)?.[0]||'';
  if(!variants||variants.some(v=>!byName.has(v.name))||!(/\balt="[^"]+"/.test(img)))continue;
  // Fixed-height inline badges are native navigation/link controls, not
  // independent habitats. Preserve their authored dimensions and alignment.
  if(/\bheight="[\d.]+"/.test(img)&&!(/\bwidth="/.test(img)))continue;
  const wide=/\bwidth="100%"/.test(img)&&!(/\bheight="/.test(img))&&new Set(variants.map(v=>v.name)).size===variants.length;
  if(wide&&!depth&&!tables.length){full.push({at,end,variants,depth,transport:'full',primary:true,markup:tag});band++;continue;}
  collect({at,end,variants,depth,transport:wide?'full':'inline',markup:tag});
 }
 const candidates=[...full,...[...groups.values()].flat()].sort((a,b)=>a.at-b.at);
 const eligible=candidates.length;
 const random=randomStream(seed),selected=[];
 const pools=[...groups.values()].map(items=>shuffle(items,random));
 const visible=shuffle(pools.filter(items=>!items[0].depth),random);
 const folded=shuffle(pools.filter(items=>items[0].depth),random);
 // The existing fully rendered world sets the additional delivery capacity.
 // Cover visible spatial strata first; folded regions share a rotating slot.
 const quota=full.length;
 const reserve=folded.length&&visible.length<quota?Math.max(1,Math.floor(Math.sqrt(quota))):0;
 for(const pool of visible.slice(0,quota-reserve))selected.push(pool.pop());
 for(const pool of folded.slice(0,Math.min(reserve,quota-selected.length)))selected.push(pool.pop());
 const remaining=shuffle([...visible.flat(),...folded.flat()],random);
 selected.push(...remaining.slice(0,Math.max(0,quota-selected.length)));
 return {entries:[...full,...selected].sort((a,b)=>a.at-b.at),candidates,eligible};
}
function projectedName(entry,file,viewport,theme,geometry){
 // A projection's intrinsic geometry is part of its public identity.
 // A previously enlarged asset cannot be reused under the restored URL.
 return 'surface-'+hash(JSON.stringify([file,entry.at,entry.sourceAt??entry.markup,geometry])).slice(0,20)+'-'+viewport+'-'+theme+'.svg';
}
function projectSurface(entry,svg,viewport,envelope,unit){
 const d=svg?dimension(svg):null;
 const pixels=policy.readingPixels[viewport];
 if(d){
  const img=entry.markup.match(/<img\b[^>]*>/)?.[0]||'';
  const width=img.match(/\bwidth="([\d.]+)"/)?.[1],height=img.match(/\bheight="([\d.]+)"/)?.[1];
  const displayWidth=entry.transport==='full'?policy.readingWidth[viewport]:width?Number(width):entry.transport==='inline'?d.w:height?d.w*Number(height)/d.h:d.w;
  const size=d.w*pixels/displayWidth;
  if(entry.transport!=='inline')return {svg,...d,size};
  // Keep the established label canvas exactly as authored. The ledge is
  // layout geometry, not the actor's physical size.
  const ledge=Math.ceil(envelope.height*Math.min(pixels,d.h,d.w/(2*envelope.radius))/unit);
  const w=d.w,h=d.h+ledge;
  const body=svg.trim().replace('<svg ','<svg x="0" y="'+ledge+'" ');
  return {svg:makeSvg(w,h,'',body),w,h,size,ledge};
 }
 // Native cells supply the same physical body scale as all other surfaces.
 const size=pixels,scale=size/unit;
 const bodyHeight=Math.ceil(Math.max(envelope.height,envelope.bottom)*scale);
 const halfWidth=Math.ceil(envelope.halfWidth*scale);
 const w=4*halfWidth,h=bodyHeight+PROFILE_NATIVE_LAYOUT.lineBox;
 return {svg:makeSvg(w,h,'',''),w,h,size,ledge:bodyHeight};
}
function surfaceMarkup(entry,variants){
 const names=Object.fromEntries(variants.map(v=>[v.viewport+'|'+v.theme,v.name]));
 const source=(media,name)=>'<source media="'+media+'" srcset="./assets/atelier/'+name+'">';
 const img=entry.markup?.match(/<img\b[^>]*>/)?.[0]||'<img alt="" align="right">';
 // Inline projections use the established pre-global-remodel badge layout:
 // their original artwork occupies its native size under the extra ledge.
 const fallback=entry.transport==='inline'
  ?img.replace(/\s(?:src|height)="[^"]*"/g,'').replace(/\s*\/?\s*>$/,' src="./assets/atelier/'+names['desktop|light']+'">').replace(/align="[^"]*"/,'align="bottom"')
  :entry.markup?img.replace(/\bsrc="[^"]*"/,'src="./assets/atelier/'+names['desktop|light']+'"'):img.replace(/\s*\/?\s*>$/,' src="./assets/atelier/'+names['desktop|light']+'">');
 return '<picture>'+source('(max-width: 640px) and (prefers-color-scheme: dark)',names['mobile|dark'])+source('(max-width: 640px)',names['mobile|light'])+source('(prefers-color-scheme: dark)',names['desktop|dark'])+fallback+'</picture>';
}
// Read the authored frame contract and registered body envelope once per
// responsive surface. No section-specific coordinates or duplicated layouts.
function habitatGeometry(svg,w,h,size,envelope,unit,ledge){
 const frame=PROFILE_FRAME_STYLE[svg.match(/data-frame-role="([^"]+)"/)?.[1]];
 const inset=frame?.inset??0,cut=frame?Math.min(frame.cut,h*.12,w*.045):0;
 const floor=ledge??h-inset,scale=size/unit;
 const halfWidth=envelope.halfWidth*scale,height=envelope.height*scale,bottom=envelope.bottom*scale;
 const radius=(envelope.radius+.04)*size;
 const occupied=[];
 for(const m of (ledge===undefined?svg:'').matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)){
  const attr=k=>m[1].match(new RegExp('\\b'+k+'="([^"]+)"'))?.[1];
  const x=Number(attr('x')),y=Number(attr('y')),font=Number(attr('font-size'));
  if(!Number.isFinite(x)||!Number.isFinite(y)||!font||y+font*.25<floor-height||y-font>floor)continue;
  const width=Number(attr('textLength'))||units(m[2].replace(/<[^>]*>/g,''))*font;
  const anchor=attr('text-anchor'),left=x-(anchor==='middle'?width/2:anchor==='end'?width:0);
  occupied.push([left-halfWidth,left+width+halfWidth]);
 }
 const lo=inset+cut,hi=w-inset-cut;
 return {inset,cut,floor,halfWidth,height,bottom,radius,lo,hi,ledge,
  left:Math.min(hi,...occupied.map(v=>v[0])),
  right:Math.max(lo,...occupied.map(v=>v[1])),
  empty:occupied.length===0};
}
function floorRange(s,side,random){
 const {w,geometry:g}=s;
 // The hero foreground belongs to its always-visible resident; roamers use the side paths.
 if(s.home)return null;
 if(g.hi-g.lo<2*g.halfWidth)return null;
 if(g.empty){
  const offset=Math.min((g.hi-g.lo)/2-g.halfWidth,g.radius*(1.08+.12*random()));
  if(offset<=0)return null;
  return {perch:w/2+(side==='right'?offset:-offset)};
 }
 const start=side==='right'?g.hi:g.lo,limit=side==='right'?g.right:g.left;
 const span=(start-limit)*(side==='right'?1:-1);
 if(span<g.halfWidth)return null;
 return {perch:start+(limit-start)*(.62+.24*random())};
}
// Derive two reachable upright perches from text-free edge intervals.
 // The minimum separation is the actual horizontal body envelope, not
 // the enclosing circle about the feet. Both approaches retain the layout.
function meetingPair(surface,reach){
 const {geometry:g}=surface;
 if(surface.home||g.floor<g.height)return null;
 const h=g.halfWidth,minimum=2*h,maximum=minimum+reach;
 const left=[g.lo+h,g.empty?g.hi-h:g.left],right=[g.empty?g.lo+h:g.right,g.hi-h];
 const options=[];
 for(const [a,b,sa,sb] of [[left,right,'left','right'],[left,left,'left','left'],[right,right,'right','right']]){
  if(a[1]<a[0]||b[1]<b[0])continue;
  const low=Math.max(minimum,b[0]-a[1]),high=Math.min(maximum,b[1]-a[0]);
  if(high<=low)continue;
  const distance=(low+high)/2,lo=Math.max(a[0],b[0]-distance),hi=Math.min(a[1],b[1]-distance);
  if(hi<lo)continue;
  // Favor separate entrances when available, otherwise use the same free
  // ledge in order of distance from the entrance.
  const x=(lo+hi)/2;
  options.push({sites:[{side:sa,perch:x,gaze:1},{side:sb,perch:x+distance,gaze:-1}],capacity:high-low,separate:sa!==sb});
 }
 options.sort((a,b)=>Number(b.separate)-Number(a.separate)||b.capacity-a.capacity);
 return options[0]?.sites??null;
}
// Index the document once. Every portal endpoint is an authored tag boundary;
// prefix counts make repeated route-edge queries independent of HTML length.
function documentDistances(markup,entries,turnTime){
 const offsets=[...new Set(entries.flatMap(e=>[e.at,e.end]))].sort((a,b)=>a-b);
 const counts=new Map();
 const tags=markup.matchAll(/<(?:tr|p|h[1-6]|table|blockquote)\b/g);
 let next=tags.next(),count=0;
 for(const offset of offsets){
  while(!next.done&&next.value.index<offset){count++;next=tags.next();}
  counts.set(offset,count);
 }
 return (previous,next)=>{
  const lo=Math.min(previous.end,next.end),hi=Math.max(previous.at,next.at);
  return turnTime*(1+Math.sqrt(Math.max(0,counts.get(hi)-counts.get(lo))));
 };
}
// A single edge-walking operator: the physical contour supplies its
// side, ledge, and exit. Projected labels have an upper ledge; authored
// frames expose their lower edge. Both use native turns and rest actions.
function directedRoute(surface,descending,random,meeting){
 if(meeting)descending=meeting.side==='right';
 const {w,h,geometry:g}=surface;
 const side=descending?'right':'left',x=descending?w-g.inset:g.inset;
 const wallAngle=descending?-90:90,wallFace=-1,floorFace=descending?-1:1;
 const edge=g.radius,top=-edge,bottom=h+edge;
 const start=pose(x,descending?top:bottom,wallAngle,wallFace);
 let current=start;const nodes=[];
 const step=(kind,to)=>{nodes.push({kind,from:current,to});current=to;};
 const floor=meeting??(g.floor>=g.height?floorRange(surface,side,random):null);
 if(floor){
  const fx=descending?g.hi:g.lo,wy=g.floor-g.cut;
  step('move',pose(x,wy,wallAngle,wallFace));
  step('corner',pose(fx,g.floor,0,wallFace));
  if(current.face!==floorFace)step('corner',pose(fx,g.floor,0,floorFace));
  step('move',pose(floor.perch,g.floor,0,floorFace));
  step('perch',reversePose(current));
  if(meeting)nodes.at(-1).gaze=meeting.gaze;
  step('move',pose(fx,g.floor,0,-floorFace));
  if(current.face!==wallFace)step('corner',pose(fx,g.floor,0,wallFace));
  step('corner',pose(x,wy,wallAngle,wallFace));
 }
 step('move',pose(x,descending?bottom:top,wallAngle,wallFace));
 return {nodes,start,end:current};
}
// Reproducible diversity keyed by the data snapshot, not by rendering order.
function randomStream(seed){
 let state=parseInt(hash(seed).slice(0,8),16)>>>0;
 return ()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}
function shuffle(items,random){
 const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;
}
const median=values=>{const a=[...values].sort((a,b)=>a-b),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
function weightedChoice(items,weight,random){
 let best=-Infinity,chosen;
 for(const item of items){
  const w=weight(item);if(!(w>0))continue;
  const u=Math.max(Number.EPSILON,random()),score=Math.log(w)-Math.log(-Math.log(u));
  if(score>best){best=score;chosen=item;}
 }
 return chosen;
}
// Motion graph over complete native clips. Derive transitions from registered
// endpoints and natural frame-to-frame distances, with no authored bundles.
function buildMotionGraph(clips,motion,stats){
 const d=(a,b)=>featureDistance(a,b)/a.length;
 const endpoint=(name,reverse=false)=>{
  const f=motion.clips[name].features;
  return {name,reverse,start:f[reverse?f.length-1:0],end:f[reverse?0:f.length-1],duration:clips[name].duration,activity:stats.get(name).activity};
 };
 const rest=Object.keys(clips).filter(n=>clips[n].unique===1).map(n=>endpoint(n));
 const native=Object.keys(clips).filter(n=>!['crawl','crawl_up','crawl_down'].includes(n)).map(n=>endpoint(n));
 const steps=Object.values(motion.clips).flatMap(c=>c.features.slice(1).map((v,i)=>d(v,c.features[i]))).filter(x=>x>0).sort((a,b)=>a-b);
 const tolerance=median(steps),transitionLimit=steps[Math.floor((steps.length-1)*.9)];
 const isRest=f=>rest.some(r=>d(f,r.start)<=tolerance);
 const nodes=[...native];
 for(const n of native)if(isRest(n.start)&&isRest(n.end)&&d(n.start,n.end)>tolerance&&!native.some(v=>d(n.end,v.start)<=tolerance&&d(n.start,v.end)<=tolerance))nodes.push(endpoint(n.name,true));
 const prefer=(a,b)=>a.seam<b.seam-Number.EPSILON||Math.abs(a.seam-b.seam)<=Number.EPSILON&&a.time<b.time;
 // Dense endpoint geometry is invariant across all rest anchors. Resolve
 // each high-dimensional edge once, then solve scalar shortest paths.
 const edges=nodes.map(a=>Float64Array.from(nodes,b=>d(a.end,b.start)));
 const pathCache=[new WeakMap(),new WeakMap()];
 function paths(anchor,reverse){
  const cache=pathCache[Number(reverse)];
  if(cache.has(anchor))return cache.get(anchor);
  const result=nodes.map(n=>({seam:reverse?d(n.end,anchor):d(anchor,n.start),time:n.duration}));
  const done=new Uint8Array(nodes.length),parent=new Int32Array(nodes.length).fill(-1);
  for(let k=0;k<nodes.length;k++){
   let u=-1;for(let i=0;i<nodes.length;i++)if(!done[i]&&(u<0||prefer(result[i],result[u])))u=i;
   done[u]=1;
   for(let v=0;v<nodes.length;v++)if(!done[v]){
    const next={seam:result[u].seam+(reverse?edges[v][u]:edges[u][v]),time:result[u].time+nodes[v].duration};
    if(prefer(next,result[v])){result[v]=next;parent[v]=u;}
   }
  }
  // Materialize each chosen chain only once, not on every relaxation.
  for(let i=0;i<nodes.length;i++){
   const chain=[];
   for(let j=i;j>=0;j=parent[j])chain.push(nodes[j]);
   result[i].chain=reverse?chain:chain.reverse();
  }
  cache.set(anchor,result);return result;
 }
 const groups=(start,end)=>{
  const enter=paths(start,false),leave=paths(end,true),found=new Map();
  for(let k=0;k<native.length;k++){
   const chain=[...enter[k].chain,...leave[k].chain.slice(1)];
   const sequence=chain.map(n=>n.reverse?{clip:n.name,reverse:true}:n.name);
   const key=JSON.stringify(sequence),duration=chain.reduce((t,n)=>t+n.duration,0);
   const activity=chain.reduce((t,n)=>t+n.duration*n.activity,0)/duration;
   const maxSeam=Math.max(d(start,chain[0].start),d(chain.at(-1).end,end),...chain.slice(1).map((n,i)=>d(chain[i].end,n.start)));
   if(maxSeam<=transitionLimit&&!found.has(key))found.set(key,{sequence,duration,activity,seam:enter[k].seam+leave[k].seam,maxSeam});
  }
  return [...found.values()].map((g,index)=>({...g,index}));
 };
 const gestures=groups(endpoint('crawl_up').end,endpoint('crawl_down').start);
 const low=median([...stats.values()].filter(v=>v.activity>0).map(v=>v.activity));
 const loopable=new Set(native.filter(n=>n.activity<=low&&d(n.start,n.end)<=tolerance).map(n=>n.name));
 const social=new Map(rest.map(r=>[r.name,groups(r.start,r.end).filter(g=>g.activity>0&&g.seam<=tolerance)]));
 return {gestures,loopable,social,tolerance,transitionLimit,nodes:nodes.length};
}
function motionModel(clips,motion,unit){
 const stats=new Map();
 for(const [name,c] of Object.entries(clips)){
  const f=motion.clips[name].features;
  const activity=f.slice(1).reduce((sum,v,i)=>sum+Math.sqrt(featureDistance(v,f[i])/v.length),0)/Math.max(1,f.length-1)*c.fps;
  stats.set(name,{activity,duration:c.duration});
 }
 const crawl=motion.clips.crawl,seq=crawl.features.slice(crawl.loop.lo,crawl.loop.hi+1),n=seq.length;
 // Dominant cyclic frequency in the registered appearance trajectory.
 // Fourier power is accumulated directly over the tiny source clip.
 const mean=Float64Array.from(seq[0],(_,j)=>seq.reduce((sum,v)=>sum+v[j],0)/n);
 let power=-1,cycles=1;
 for(let k=1;k<=Math.floor(n/2);k++){
  const cos=new Float64Array(n),sin=new Float64Array(n);
  for(let t=0;t<n;t++){const a=2*Math.PI*k*t/n;cos[t]=Math.cos(a);sin[t]=Math.sin(a);}
  let e=0;
  for(let j=0;j<mean.length;j++){
   let x=0,y=0;
   for(let t=0;t<n;t++){const v=seq[t][j]-mean[j];x+=v*cos[t];y+=v*sin[t];}
   e+=x*x+y*y;
  }
  if(e>power){power=e;cycles=k;}
 }
 const gaitPeriod=n/(clips.crawl.fps*cycles);
 // The clip is in-place. One body-envelope length per inferred gait cycle
 // is an explicit locomotion model, not measured external translation.
 const bodySpeed=(clips.crawl.w/unit)/gaitPeriod;
 const graph=buildMotionGraph(clips,motion,stats),groups=graph.gestures;
 const lowActivity=median([...stats.values()].filter(v=>v.activity>0).map(v=>v.activity));
 const restSamples=[...stats.values()].filter(v=>v.activity>0&&v.activity<=lowActivity).map(v=>v.duration);
 const restTime=median(restSamples),turnTime=gaitPeriod/4;
 const activities=groups.map(g=>g.activity),activityScale=Math.max(...activities,stats.get('crawl').activity,Number.EPSILON);
 const socialDwell=2*median(graph.social.get('idle_belly').map(g=>g.duration))+gaitPeriod;
 const socialReach=Math.max(...[...graph.social.values()].flatMap(gs=>gs.flatMap(g=>g.sequence.map(v=>clips[typeof v==='string'?v:v.clip].w))))/unit;
 return {bodySpeed,gaitPeriod,turnTime,restTime,groups,stats,activityScale,restSamples,graph,socialDwell,socialReach};
}
// Grand-canonical binary occupancy: relative accessible phase-space
// measure defines each potential habitat's occupation odds.
function population(surfaces,random){
 const visible=surfaces.filter(s=>!s.entry.depth),resident=visible.filter(s=>s.home).length;
 const probabilities=visible.filter(s=>!s.home).map(s=>{
  const length=Math.max(s.w,s.h),accessible=length/(length+2*s.geometry.radius);
  return accessible/(1+accessible);
 });
 const expected=resident+probabilities.reduce((sum,v)=>sum+v,0);
 const count=Math.floor(expected)+(random()<expected%1?1:0);
 return {count:Math.min(visible.length,Math.max(resident||1,count)),expected,probabilities};
}
// Event-driven semi-Markov control. Activity is observable in the source
// descriptors; time allocation is balanced against empirical clip duration.
// No hand-tuned emotion-specific action weights.
function behavior(random,model){
 // Measure actual played clips, rather than treating all stationary
 // gestures as recovery or counting overlapping action bundles separately.
 const time=new Map(),nameOf=v=>typeof v==='string'?v:v.clip;
 let energy=random(),last=null;
 const update=(seconds,clip,moving)=>{
  const effort=moving?1:Math.min(1,model.stats.get(clip).activity/model.activityScale);
  const target=1-effort,decay=Math.exp(-seconds/model.restTime);
  energy=target+(energy-target)*decay;
  time.set(clip,(time.get(clip)||0)+seconds);
 };
 const choose=()=>{
  const horizon=model.restSamples[Math.floor(random()*model.restSamples.length)];
  const sequence=[],used=new Set(),pending=new Map();let elapsed=0;
  do{
   const choices=sequence.length?model.groups.filter(g=>g.activity>0&&!used.has(g.index)&&g.duration<=horizon-elapsed):model.groups;
   const candidate=weightedChoice(choices,g=>{
    const fatigue=1+g.activity/model.activityScale*(1-energy);
    const dose=g.activity*g.duration;
    const exposure=dose>0?g.sequence.reduce((sum,v)=>{
     const name=nameOf(v);
     return sum+model.stats.get(name).activity*((time.get(name)||0)+(pending.get(name)||0));
    },0)/dose:0;
    const novelty=1/(1+exposure);
    const continuity=last===null?1:1/(1+Math.abs(g.activity-last.activity)/model.activityScale);
    return novelty*continuity/(fatigue*(1+g.seam/model.graph.tolerance));
   },random);
   if(!candidate)break;
   for(const v of candidate.sequence){
    const name=nameOf(v);
    pending.set(name,(pending.get(name)||0)+model.stats.get(name).duration);
   }
   sequence.push(...candidate.sequence);used.add(candidate.index);
   elapsed+=candidate.duration;last=candidate;
  }while(elapsed<horizon);
  return sequence;
 };
 const wantsRest=surface=>{
  const capacity=Math.max(0,surface.geometry.hi-surface.geometry.lo)/(2*surface.geometry.radius);
  return random()<(1-energy)*capacity/(1+capacity);
 };
 const dwell=()=>model.restSamples[Math.floor(random()*model.restSamples.length)];
 return {update,choose,wantsRest,dwell};
}
// Route topology is the only difference between bounded and page-wide habitats.
// Both produce the same move/corner/perch nodes for the same behavior engine.
function circuit(plan,gapDuration,random,model,meetings){
 const stages=[];
 const add=(s,nodes,gap=0,portal=null)=>stages.push({s,nodes,gap,portal});
 // Exploration is an open walk. Only the last, fully off-canvas portal
 // joins the finite playback period to its first entry.
 const routes=plan.map(s=>({s,...directedRoute(s,random()<.5,random,meetings.get(s.name))}));
 for(let i=0;i<routes.length;i++){
  const a=routes[i],b=routes[(i+1)%routes.length];
  add(a.s,a.nodes,gapDuration(a.s.entry,b.s.entry),{from:a.s.name,to:b.s.name,exit:a.end,entry:b.start});
 }
 return stages;
}
function buildTimeline(surfaces,gapDuration,clips,random,hub,model,{startPhase,minDuration=0,meetings=new Map()}={}){
 let clock=0,perches=0;const portals=[];
 const speed=model.bodySpeed,rest=model.restTime;
 const plan=surfaces.map(s=>({...s,segments:[]}));
 const agent=behavior(random,model);
 const add=(s,clip,from,to,duration,loop=false,reverse=false)=>{
  if(duration<=0)return;
  s.segments.push({clip,from,to,at:clock,duration,loop,reverse});clock+=duration;
  agent.update(duration,clip,from.x!==to.x||from.y!==to.y);
 };
 const play=(s,clip,p,hold=false,reverse=false)=>{
  add(s,clip,p,p,hold?Math.max(agent.dwell(),clips[clip].duration):clips[clip].duration,hold,reverse);
 };
 const travel=(s,from,to)=>{
  const d=Math.hypot(to.x-from.x,to.y-from.y);
  if(d<=1e-7)return;
  // A compact, acceleration-limited piecewise linear time law. The planner
  // and SVG use these exact same segments, not different interpolators.
  const duration=d/(s.size*speed),ramp=Math.min(model.turnTime,duration/3),f=ramp/duration;
  const a=f*.5/(1-f),knots=[[0,0],[f,a],[1-f,1-a],[1,1]];
  const at=u=>({...from,x:from.x+(to.x-from.x)*u,y:from.y+(to.y-from.y)*u,angle:from.angle+(to.angle-from.angle)*u});
  for(let i=1;i<knots.length;i++){
   const [t0,p0]=knots[i-1],[t1,p1]=knots[i];
   add(s,'crawl',at(p0),{...at(p1),face:i===knots.length-1?to.face:from.face},duration*(t1-t0),true);
  }
 };
 const visit=(s,nodes)=>{
  for(const n of nodes){
   if(n.kind==='move')travel(s,n.from,n.to);
   else if(n.kind==='corner'){
    const visible=n.from.x>=0&&n.from.x<=s.w&&n.from.y>=0&&n.from.y<=s.h;
    if(visible&&n.from.angle===0&&n.to.angle===0&&n.from.face!==n.to.face){
     // Standing and frontal footage belongs to upright ground poses only.
     const p={...n.to,face:n.from.face};
     add(s,'crawl_up',n.from,p,clips.crawl_up.duration);
     add(s,'idle_belly',p,n.to,model.turnTime,true);
     play(s,'crawl_down',n.to);
    }else{
     // Turn on a wall using the natural low-profile crawling silhouette.
     // Never rotate an upright frog into a horizontal standing pose.
     add(s,'crawl',n.from,n.to,model.turnTime,true);
    }
   }
   else{
    const p=n.from;
    // A waypoint that does not require a turn permits ordinary through
    // travel. The same internal state decides whether to stop and interact.
    if(n.from.face===n.to.face&&!hub.has(s.name)&&!agent.wantsRest(s))continue;
    const gaze=n.gaze===undefined?p:{...p,face:n.gaze};
    add(s,'crawl_up',p,gaze,clips.crawl_up.duration);perches++;
    if(hub.has(s.name))add(s,'idle_belly',gaze,gaze,hub.get(s.name),true);
    for(const v of agent.choose()){
     const clip=typeof v==='string'?v:v.clip;
     play(s,clip,gaze,model.graph.loopable.has(clip),typeof v==='object'&&v.reverse);
    }
    // Standing gestures already finish facing forward; native crawl-down
    // supplies the real frontal-to-side transition without a redundant spin.
    add(s,'crawl_down',gaze,n.to,clips.crawl_down.duration);
   }
  }
 };
 if(plan.length===1&&plan[0].region){
  const s=plan[0],{spawn,lo,hi}=s.region;
  // The playback seam shares a native frontal idle pose. Intermediate
  // exploration has no attraction to its initial coordinate.
  const idle={...spawn,face:1};
  play(s,'idle_belly',idle);
  let current=idle,departed=false;
  const walk=point=>{
   const face=Math.sign(point.x-current.x);
   if(!face)return;
   const from={...current,face},to={...point,face};
   if(!departed){add(s,'crawl_down',current,from,clips.crawl_down.duration);departed=true;}
   else visit(s,[{kind:'perch',from:current,to:from}]);
   travel(s,from,to);current=to;
  };
  if(hi-lo>1e-7){
   // Cut the playback period at the first naturally sampled passage
   // through its seam after the coverage horizon. No intermediate
   // destination is selected for the purpose of returning home.
   for(;;){
    const target=pose(lo+(hi-lo)*random(),spawn.y,0,current.face);
    const seam=clock>=minDuration&&((current.x-idle.x)*(target.x-idle.x)<=0||idle.x===lo||idle.x===hi);
    walk(seam?idle:target);
    if(seam)break;
   }
   if(departed)add(s,'crawl_up',current,idle,clips.crawl_up.duration);
  }
  play(s,'idle_belly',idle,true);
 }else{
  for(const {s,nodes,gap,portal} of circuit(plan,gapDuration,random,model,meetings)){
   visit(s,nodes);
   if(portal){portals.push({...portal,at:clock,duration:gap});agent.update(gap,'crawl',true);}
   clock+=gap;
  }
 }
 return {plan,duration:clock,perches,speed,rest,startPhase,portals};
}
// One set of motion channels per surface, one texture group per used clip.
// SMIL remains script-free in GitHub's SVG image sandbox.
const sec=t=>Number(t.toFixed(6));
function keys(entries,total,discrete=false){
 let k=[],unordered=null,last=-Infinity;
 for(const [t,v] of entries){
  const key=precision(Math.max(0,Math.min(1,t/total)));
  // Ordered motion and texture tracks need no hash table or sort.
  // Lazily promote only tracks that actually contain out-of-order events.
  if(unordered)unordered.set(key,v);
  else if(key<last){unordered=new Map(k);unordered.set(key,v);k=[];}
  else if(key===last)k.at(-1)[1]=v;
  else k.push([key,v]);
  last=key;
 }
 if(unordered)k=[...unordered].sort((a,b)=>a[0]-b[0]);
 if(!k.length)return [];
 if(k[0][0]>0)k.unshift([0,k[0][1]]);
 if(k.at(-1)[0]<1)k.push([1,k.at(-1)[1]]);
 return discrete?k.filter((v,i)=>!i||i===k.length-1||v[1]!==k[i-1][1]):k.filter((v,i)=>!i||i===k.length-1||v[1]!==k[i-1][1]||v[1]!==k[i+1][1]);
}
function track(tag,attr,entries,total,{type='',discrete=false,ease=false}={}){
 const k=keys(entries,total,discrete);
 if(k.length<2||k.every(v=>v[1]===k[0][1]))return '';
 const extra=(type?' type="'+type+'"':'')+' calcMode="'+(discrete?'discrete':ease?'spline':'linear')+'"'+(ease?' keySplines="'+Array(k.length-1).fill('.33 .07 .67 .93').join(';')+'"':'');
 return '<'+tag+' attributeName="'+attr+'"'+extra+' values="'+k.map(v=>v[1]).join(';')+'" keyTimes="'+k.map(v=>v[0]).join(';')+'" dur="'+sec(total)+'s" repeatCount="indefinite"/>';
}
// A mirrored side view is a fixed choice of source camera, never an
// animated body transform. Actual turn footage keeps its original handedness.
const visualFacing=v=>v.clip==='crawl'||v.clip==='crawl_up'?v.from.face:v.clip==='crawl_down'?v.to.face:1;
function motionTracks(segments,total){
 const pos=p=>fmt(p.x)+' '+fmt(p.y),angle=p=>fmt(p.angle);
 const positions=[],angles=[],visible=[];
 let prev=null;
 for(const v of segments){
  const a=v.at,b=a+v.duration;
  positions.push([a,pos(v.from)],[b,pos(v.to)]);
  angles.push([a,angle(v.from)],[b,angle(v.to)]);
  if(!prev||a-prev.at-prev.duration>1e-5){
   visible.push([a,'inline']);
   if(prev)visible.push([prev.at+prev.duration,'none']);
  }
  prev=v;
 }
 visible.push([prev.at+prev.duration,'none']);
 if(segments[0].at>0)visible.push([0,'none']);
 if(segments[0].at===0&&Math.abs(prev.at+prev.duration-total)<1e-5)visible.push([total,'inline']);
 const first=segments[0].from;
 return {
  p:pos(first),r:angle(first),
  translate:track('animateTransform','transform',positions,total,{type:'translate'}),
  rotate:track('animateTransform','transform',angles,total,{type:'rotate',ease:true}),
  display:track('animate','display',visible,total,{discrete:true}),
  initial:segments[0].at===0?'inline':'none'
 };
}
function clipRuns(segments){
 const out=[];
 for(const seg of segments){
  const p=out.at(-1);
  if(p&&seg.clip===p.clip&&visualFacing(seg)===visualFacing(p)&&seg.loop===p.loop&&seg.reverse===p.reverse&&Math.abs(p.at+p.duration-seg.at)<1e-5&&seg.loop){
   p.duration+=seg.duration;
  }else out.push({...seg});
 }
 return out;
}
function featureDistance(a,b,mirror=false){
 let cost=0;
 if(!mirror){
  for(let i=0;i<a.length;i++){const d=a[i]-b[i];cost+=d*d;}
 }else{
  const side=Math.sqrt(a.length/2);
  for(let row=0;row<a.length;row+=side)
   for(let i=row,j=row+side-1;i<row+side;i++,j--){const d=a[i]-b[j];cost+=d*d;}
 }
 return cost;
}
// Shared exact distance profiles for both appearance and motion derivatives.
const distanceProfiles=new WeakMap();
function distanceProfile(features,target,mirror){
 let targets=distanceProfiles.get(features);
 if(!targets){targets=new WeakMap();distanceProfiles.set(features,targets);}
 let profiles=targets.get(target);
 if(!profiles){profiles=[];targets.set(target,profiles);}
 const index=Number(mirror);
 return profiles[index]??=Float64Array.from(features,f=>featureDistance(f,target,mirror));
}
function loopWindow(features){
 const n=features.length;
 if(n<3)return {lo:0,hi:n-1};
 const adjacent=features.slice(1).map((f,i)=>featureDistance(f,features[i])).sort((a,b)=>a-b);
 const typical=Math.max(1,adjacent[Math.floor(adjacent.length*.75)]);
 let lo=0,hi=n-1,best=featureDistance(features[hi],features[lo]);
 // Keep the complete native loop if its seam is already as smooth as
 // ordinary adjacent frames; otherwise search only the peripheral samples.
 if(best<=typical)return {lo,hi};
 const edge=Math.max(1,Math.floor(n*.18));
 for(let i=0;i<=edge;i++)for(let j=n-1-edge;j<n;j++){
  const seam=featureDistance(features[j],features[i]);
  const cost=seam+typical*.10*(i+n-1-j);
  if(cost<best){best=cost;lo=i;hi=j;}
 }
 return {lo,hi};
}
function loopPhase(runs,j,c,motion){
 const v=runs[j],features=motion.clips[v.clip].features;
 const {lo,hi}=motion.clips[v.clip].loop,n=hi-lo+1;
 const count=Math.max(1,Math.round(v.duration*c.fps));
 if(n===1)return {count,start:lo,lo,n};
 const before=runs[j-1],after=runs[j+1];
 const target=(other,end)=>{
  if(!other)return null;
  const f=motion.clips[other.clip].features,reverse=!!other.reverse;
  const k=end!==reverse?f.length-1:0;
  return {f:f[k],velocity:motion.clips[other.clip][reverse?'backward':'forward'][k],mirror:visualFacing(other)!==visualFacing(v)};
 };
 const A=before&&Math.abs(before.at+before.duration-v.at)<1e-5?target(before,true):null;
 const B=after&&Math.abs(v.at+v.duration-after.at)<1e-5?target(after,false):null;
 const vf=motion.clips[v.clip].forward;
 const aCost=A?distanceProfile(features,A.f,A.mirror):null,bCost=B?distanceProfile(features,B.f,B.mirror):null;
 const aMotion=A?distanceProfile(vf,A.velocity,A.mirror):null,bMotion=B?distanceProfile(vf,B.velocity,B.mirror):null;
 let best=Infinity,start=lo;
 for(let i=0;i<n;i++){
  const first=lo+i,last=lo+(i+count-1)%n;
  const cost=(aCost?.[first]??0)+(bCost?.[last]??0)+.25*((aMotion?.[first]??0)+(bMotion?.[last]??0));
  if(cost<best){best=cost;start=first;}
 }
 return {count,start,lo,n};
}
// Encode an action's native sample cycle once. Syncbase timing repeats the
// finite run at the colony period; all offsets are absolute and script-free.
function cycleValues(sequence,coordinate){
 const values=sequence.map(coordinate);
 const uniform=' values="'+values.join(';')+'"';
 const changed=values.map((v,i)=>[v,i]).filter(([v,i])=>!i||v!==values[i-1]);
 if(changed.length===1)return ' values="'+changed[0][0]+'"';
 const sparse=' values="'+changed.map(v=>v[0]).join(';')+'" keyTimes="'+changed.map(v=>precision(v[1]/values.length)).join(';')+'"';
 return sparse.length<uniform.length?sparse:uniform;
}
const clockValue=t=>t.toFixed(9).replace(/\.?0+$/,'');
function runTrack(run,coordinate,total,phase,id){
 const clock=sec(total);
 const start=clock*precision(run.at/total);
 const span=clock*(precision((run.at+run.duration)/total)-precision(run.at/total));
 const offset=((start-sec(phase))%clock+clock)%clock;
 const begin=offset+span>clock?offset-clock:offset;
 const cycle=span*run.sequence.length/run.count;
 return '<animateTransform id="'+id+'" attributeName="transform" type="translate" calcMode="discrete"'+cycleValues(run.sequence,coordinate)+
  ' dur="'+clockValue(cycle)+'s" repeatCount="'+(run.count/run.sequence.length)+'" begin="'+clockValue(begin)+'s;'+id+'.end+'+clockValue(clock-span)+'s"/>';
}
// The frame rectangle is a native SVG viewport. Its one-to-one viewBox
// preserves atlas coordinates and avoids a separately resolved clip resource.
const frameViewport=(c,body,attrs='')=>'<svg'+attrs+' x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="'+c.h+'" viewBox="'+[c.x,c.y,c.w,c.h].join(' ')+'" overflow="hidden">'+body+'</svg>';
// Decouple native motion time from visible texture updates. Minimize
// squared registered appearance error within each sample cell; hold the
// previous texture when the improvement is below a source-derived noise floor.
// Whole gait cycles retain their compact repeated SMIL representation.
function sampleAction(sequence,count,duration,c,descriptor){
 const repeats=count%sequence.length===0?count/sequence.length:1;
 const nativeCount=count/repeats,span=duration/repeats;
 const ticks=Math.max(1,Math.min(nativeCount,Math.floor(span*policy.textureFps+Number.EPSILON)));
 if(ticks===nativeCount)return {sequence,count};
 const features=descriptor.features;
 if(!descriptor.sampling){
  const byFrame=new Map();
  for(let i=0;i<c.sequence.length;i++)if(!byFrame.has(c.sequence[i]))byFrame.set(c.sequence[i],features[i]);
  const changes=features.slice(1).map((f,i)=>featureDistance(f,features[i])).filter(d=>d>0).sort((a,b)=>a-b);
  descriptor.sampling={byFrame,noise:changes.length?changes[Math.floor(changes.length/4)]:0,cache:new Map()};
 }
 const {byFrame,noise,cache}=descriptor.sampling,frame=i=>sequence[i%sequence.length];
 // Equal source sequences and sample-cell counts have exactly equal
 // medoid solutions, independently of the absolute action clock.
 const key=JSON.stringify([sequence,nativeCount,ticks]);
 const cached=cache.get(key);
 if(cached)return {sequence:cached,count:ticks*repeats};
 const sampled=[],sum=new Float64Array(features[0].length);
 for(let k=0;k<ticks;k++){
  const lo=Math.floor(k*nativeCount/ticks),hi=Math.floor((k+1)*nativeCount/ticks);
  let selected=frame(lo);
  if(k===ticks-1&&k)selected=frame(nativeCount-1);
  else if(k){
   sum.fill(0);
   for(let i=lo;i<hi;i++){const f=byFrame.get(frame(i));for(let j=0;j<sum.length;j++)sum[j]+=f[j];}
   const n=hi-lo;
   // The common sum of squared norms cancels in the medoid objective.
   const loss=f=>{let v=0;for(let j=0;j<sum.length;j++)v+=n*f[j]*f[j]-2*f[j]*sum[j];return v;};
   let best=Infinity;
   for(let i=lo;i<hi;i++){const candidate=frame(i),cost=loss(byFrame.get(candidate));if(cost<best){best=cost;selected=candidate;}}
   const previous=sampled.at(-1);
   if(loss(byFrame.get(previous))-best<=n*noise)selected=previous;
  }
  sampled.push(selected);
 }
 cache.set(key,sampled);
 return {sequence:sampled,count:ticks*repeats};
}
function clipTracks(runs,indices,name,facing,c,total,motion,actor,actorMotion){
 const coordinate=i=>(c.x-(i%c.columns)*c.w)+' '+(c.y-Math.floor(i/c.columns)*c.h);
 const seq=c.sequence,actions=[],visible=[];
 for(const j of indices){
  const v=runs[j];
  const a=v.at,b=a+v.duration;
  visible.push([a,'inline'],[b,'none']);
  let sequence,count;
  if(v.loop&&!v.reverse){
   const phase=loopPhase(runs,j,c,motion),{start,lo,n}=phase;
   count=n===1?1:phase.count;
   sequence=Array.from({length:Math.min(n,count)},(_,i)=>seq[lo+(start-lo+i)%n]);
  }else{
   sequence=v.reverse?seq.toReversed():seq;
   count=sequence.length;
  }
  actions.push({at:a,duration:v.duration,...sampleAction(sequence,count,v.duration,c,motion.clips[name]),j});
 }
 if(!actions.length)return '';
 const initial=visible.some(v=>v[0]===0&&v[1]==='inline');
 if(!initial)visible.push([0,'none']);
 const index=actions[0].sequence[0];
 // Choose the smaller exact encoding for each axis. Short actions benefit
 // from one sparse track; repeated footage benefits from native SMIL cycles.
 const constant=actions.every(v=>v.sequence.every(frame=>frame===index));
 const compact=constant?'':actions.map(v=>runTrack(v,coordinate,total,actor.phase,
  'naiwa-frame-'+actor.id+'-'+name+'-'+(facing===1?'r':'l')+'-'+v.j)).join('');
 // Stream the candidate expansion instead of retaining a second complete
 // copy. A repeated native frame has the same coordinates on every use.
 const coordinates=new Map();
 function* entries(){
  for(const v of actions)for(let i=0;i<v.count;i++){
   const frame=v.sequence[i%v.sequence.length];
   if(!coordinates.has(frame))coordinates.set(frame,coordinate(frame));
   yield [v.at+v.duration*i/v.count,coordinates.get(frame)];
  }
 }
 const expanded=constant?'':track('animateTransform','transform',entries(),total,{type:'translate',discrete:true});
 const texture=expanded.length<=compact.length?expanded:compact;
 const initialDisplay=initial?'inline':'none',display=track('animate','display',visible,total,{discrete:true});
 // Identical actor/clip schedules share the ancestor's effective display.
 const shared=initialDisplay===actorMotion.initial&&display===actorMotion.display;
 const ref='#naiwa-atlas-'+c.file.replace(/\.webp$/,'');
 const use='<use href="'+ref+'" xlink:href="'+ref+'" transform="translate('+coordinate(index)+')">'+texture+'</use>';
 // A one-cell atlas is already exactly the native frame rectangle;
 // there is nothing outside it to clip. Avoid a nested SVG viewport.
 const frame=c.columns*c.rows===1?use:frameViewport(c,use);
 return '<g'+(shared?'':' display="'+initialDisplay+'"')+' transform="scale('+facing+' 1)">'+
  (shared?'':display)+frame+'</g>';
}

const actorClips=actors=>[...new Set(actors.flatMap(a=>[...a.segments.map(v=>v.clip),...(a.anchored?['idle_belly']:[])]))];
// The animation program depends on the physical scale and actual segments,
 // not on the artwork or appearance. Compile it once for equivalent views.
function compileActorProgram(size,actors,duration,manifest,motion){
 const scale=size/manifest.unit;
 const body=actors.map(a=>{
  const runs=clipRuns(a.segments),m=motionTracks(a.segments,duration),used=new Map();
  for(const [j,v] of runs.entries()){
   const facing=visualFacing(v),key=v.clip+'|'+facing;
   if(!used.has(key))used.set(key,{name:v.clip,facing,indices:[]});
   used.get(key).indices.push(j);
  }
  const actor='<g data-naiwa-actor="'+a.id+'"'+(a.anchored?' data-naiwa-anchored="true"':'')+' display="'+m.initial+'">'+m.display+
   '<g transform="translate('+m.p+')">'+m.translate+
   '<g transform="rotate('+m.r+')">'+m.rotate+
   '<g transform="scale('+scale+')"><ellipse cx="0" cy="0" rx="'+(manifest.clips.idle_belly.w*.42)+'" ry="'+fmt(manifest.clips.crawl.h*.065)+'" fill="#000" opacity="NAIWA_SHADOW"/>'+
   [...used.values()].map(({name,facing,indices})=>clipTracks(runs,indices,name,facing,manifest.clips[name],duration,motion,a,m)).join('')+
   '</g></g></g></g>';
  return actor.replace(/<(animate(?:Transform)?)\b(?![^>]*\bbegin=)/g,'<$1 begin="-'+sec(a.phase)+'s"');
 }).join('');
 // Reduced-motion readers see the resident at its authored initial anchor.
 const anchored=actors.find(a=>a.anchored);
 let still='';
 if(anchored){
  const c=manifest.clips.idle_belly,p=anchored.segments[0].from,i=c.sequence[0];
  still=frameViewport(c,'<use href="#naiwa-atlas-'+c.file.replace(/\.webp$/,'')+'" xlink:href="#naiwa-atlas-'+c.file.replace(/\.webp$/,'')+'" x="'+(c.x-(i%c.columns)*c.w)+'" y="'+(c.y-Math.floor(i/c.columns)*c.h)+'"/>',' class="naiwa-still" transform="translate('+fmt(p.x)+' '+fmt(p.y)+') scale('+scale+')"');
 }
 return {body,still};
}
async function overlay(svg,s,actors,duration,manifest,atlas,theme,motion,programs){
 const key=JSON.stringify([s.size,duration,actors]);
 if(!programs.has(key))programs.set(key,compileActorProgram(s.size,actors,duration,manifest,motion));
 const {body,still}=programs.get(key);
 const textures=new Map(actorClips(actors).map(n=>[manifest.clips[n].file,n]));
 const images=await Promise.all([...textures].map(async ([file,name])=>{const c=manifest.clips[name];return '<image id="naiwa-atlas-'+file.replace(/\.webp$/,'')+'" width="'+(c.columns*c.w)+'" height="'+(c.rows*c.h)+'" href="'+await atlas(file)+'"/>'; }));
 const defs='<defs>'+images.join('')+'</defs>';
 const painted=body.replaceAll('opacity="NAIWA_SHADOW"','opacity="'+(theme==='dark'?'.23':'.12')+'"');
 return svg.replace(/<\/svg>\s*$/,defs+'<style>.naiwa-still{display:none}@media(prefers-reduced-motion:reduce){.naiwa-world{display:none}.naiwa-still{display:inline}}</style><g class="naiwa-world" data-naiwa-world="11" aria-hidden="true">'+painted+'</g>'+still+'</svg>\n');
}
export async function compileNaiwaWorld(ROOT,pages,jobs,assets,baseSignature,naiwaSignature){
 const manifest=JSON.parse(await fs.readFile(path.join(ROOT,'assets/naiwa/manifest.json'),'utf8'));
 const motion=JSON.parse(await fs.readFile(path.join(ROOT,'assets/naiwa/motion.json'),'utf8'));
 for(const c of Object.values(motion.clips))if(typeof c.features==='string'){
  const b=Buffer.from(c.features,'base64'),stride=motion.featureSize/2;
  c.features=Array.from({length:b.length/stride},(_,i)=>Uint8Array.from({length:motion.featureSize},(_,j)=>j%2?b[i*stride+(j>>1)]&15:b[i*stride+(j>>1)]>>4));
 }
 for(const c of Object.values(motion.clips)){
  const f=c.features,n=f.length;
  c.loop=loopWindow(f);
  c.forward=f.map((v,i)=>Int8Array.from(v,(x,j)=>f[Math.min(n-1,i+1)][j]-f[Math.max(0,i-1)][j]));
  c.backward=c.forward.map(v=>Int8Array.from(v,x=>-x));
 }
 // A single playback rate scales the entire motion time domain, including
 // gait inference, turns, rests, gestures, portals and collision scheduling.
 // Preserve every native frame and leave the source atlas manifest unchanged.
 for(const c of Object.values(manifest.clips)){
  c.fps*=policy.playbackRate;
  c.duration=c.sequence.length/c.fps;
 }
 const envelope={halfWidth:-Infinity,height:-Infinity,bottom:-Infinity,radius:radiusOf(manifest.clips,manifest.unit)};
 for(const c of Object.values(manifest.clips)){
  envelope.halfWidth=Math.max(envelope.halfWidth,-c.x,c.x+c.w);
  envelope.height=Math.max(envelope.height,-c.y);
  envelope.bottom=Math.max(envelope.bottom,c.y+c.h);
 }
 const model=motionModel(manifest.clips,motion,manifest.unit);
 const dynamics={...policy,bodySpeed:model.bodySpeed,turnTime:model.turnTime,restTime:model.restTime,gaitPeriod:model.gaitPeriod};
 const motionHash=await assets.sourceHash('assets/naiwa/motion.json');
 // Only cache misses request encoded texture data, with shared in-flight reads.
 const atlasReads=new Map(),programs=new Map();
 const atlas=file=>{
  if(!atlasReads.has(file))atlasReads.set(file,fs.readFile(path.join(ROOT,'assets/naiwa',file)).then(data=>'data:image/webp;base64,'+data.toString('base64')));
  return atlasReads.get(file);
 };
 const byName=new Map(jobs.map(j=>[j.name,j])),memo=new Map();
 const base=name=>{
  if(!memo.has(name)){
   const job=byName.get(name);
   const promise=assets.resolve({...job},baseSignature);memo.set(name,promise);job.render=()=>promise;
  }
  return memo.get(name);
 };
 const worlds=[],newPages=[];
 const snapshot=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8'));
 for(const [file,markup] of pages){
  const day=snapshot.provenance?.observedAt?.slice(0,10)??snapshot.now?.building?.pushedAt?.slice(0,10)??snapshot.snapshotHash;
  const {entries,candidates,eligible}=visibleSurfaces(markup,byName,JSON.stringify([day,file])),replacements=new Map();
  const gapDuration=documentDistances(markup,entries,model.turnTime),colonyCache=new Map();
  const nodeId=e=>hash(file+'|'+e.at+'|'+(e.sourceAt??e.markup)).slice(0,20);
  // Document adjacency connects every candidate, including dormant
  // projections. The portal relation is complete and implicit (O(V)).
  const graph={nodes:candidates.map(e=>({id:nodeId(e),depth:e.depth,transport:e.transport,label:e.label??e.markup?.match(/\balt="([^"]+)"/)?.[1]??null,active:entries.includes(e)})),adjacency:candidates.slice(1).map((e,i)=>[nodeId(candidates[i]),nodeId(e)]),portalRelation:'any-to-any'};
  for(const viewport of viewports)for(const theme of appearance){
   const surfaces=await Promise.all(entries.map(async entry=>{
    const v=entry.variants?.find(v=>v.viewport===viewport&&v.theme===theme);
    const original=v?await base(v.name):null;
    const {svg,w,h,size,ledge}=projectSurface(entry,original,viewport,envelope,manifest.unit);
    const name=entry.transport==='full'&&entry.variants.every(x=>entry.variants.filter(y=>y.name===x.name).length===1)?v.name:projectedName(entry,file,viewport,theme,[w,h,size,ledge]);
    const anchor=svg.match(/data-naiwa-home-x="([^"]+)" data-naiwa-home-y="([^"]+)"/);
    const home=anchor?pose(Number(anchor[1]),Number(anchor[2]),0,1):null;
    return {entry,name,viewport,theme,svg,w,h,size,ledge,home,input:v?byName.get(v.name).input:hash(svg),geometry:habitatGeometry(svg,w,h,size,envelope,manifest.unit,ledge)};
   }));
   const seed=JSON.stringify([snapshot.provenance?.observedAt?.slice(0,10)??snapshot.now?.building?.pushedAt?.slice(0,10)??snapshot.snapshotHash,viewport,file,surfaces.map(s=>[s.w,s.h])]);
   // Planning observes only registered geometry and the seed. Appearance
   // is applied after scheduling, so equivalent theme variants share one
   // colony computation without sharing their SVG image clocks.
   const planKey=JSON.stringify([seed,surfaces.map(s=>[s.entry.at,s.entry.end,s.entry.depth,s.w,s.h,s.size,s.ledge,s.home,s.geometry])]);
   let colony=colonyCache.get(planKey);
   if(!colony){
   const random=randomStream(seed),demography=population(surfaces,random),target=demography.count,home=surfaces.find(s=>s.home);
   const meetingSites=new Map(surfaces.map(s=>[s.name,meetingPair(s,model.socialReach*s.size)]).filter(([,sites])=>sites));
   const hubCandidates=surfaces.filter(s=>meetingSites.has(s.name));
   const hub=new Map(),count=Math.min(surfaces.length-(home?1:0),Math.max(0,target-(home?1:0)));
   // Balance work in global randomized order, not in fixed geographical
   // partitions. Each route can cross any portal. One coverage assignment
   // plus a sampled shared visit gives O(V+N) route incidences.
   const cost=s=>{
    const nodes=directedRoute(s,true,()=>.5).nodes;
    return nodes.reduce((sum,n)=>sum+(n.kind==='move'?Math.hypot(n.to.x-n.from.x,n.to.y-n.from.y)/(s.size*model.bodySpeed):n.kind==='perch'?manifest.clips.crawl_up.duration+manifest.clips.crawl_down.duration+model.restTime:model.turnTime),0);
   };
   const work=new Map(surfaces.map(s=>[s,cost(s)]));
   const loads=Array(count).fill(0),sets=Array.from({length:count},()=>new Set());
   // First cover every nonresident surface with one owner. These ownership
   // sets are scheduling resources, not geographic boundaries. Later actors
   // may visit earlier owners and the resident without losing coverage.
   for(const surface of shuffle(surfaces.filter(s=>s!==home),random).sort((a,b)=>work.get(b)-work.get(a))){
    if(!count)break;
    let best=0;for(let i=1;i<count;i++)if(loads[i]<loads[best])best=i;
    sets[best].add(surface);loads[best]+=work.get(surface);
   }
   const visited=new Map(home?[[home,1]]:[]),social=new Set(hubCandidates);
   // Exact maximum-entropy distribution over open coverage permutations
   // for each individual's assigned subset; playback closure is separate.
   const order=(items,stream)=>{
    const nodes=[...items];if(nodes.length<2)return nodes;
    const start=nodes.splice(Math.floor(stream()*nodes.length),1)[0],n=nodes.length;
    const all=(1n<<BigInt(n))-1n,cache=new Map();
    const edge=(u,v)=>-gapDuration(u.entry,v.entry)/model.restTime;
    const edges=[start,...nodes].map(u=>nodes.map(v=>edge(u,v)));
    const partition=(last,mask)=>{
     if(!mask)return 0;
     const key=mask*BigInt(n+1)+BigInt(last);
     if(cache.has(key))return cache.get(key);
     const values=[];
     for(let j=0;j<n;j++){const bit=1n<<BigInt(j);if(mask&bit)values.push(edges[last][j]+partition(j+1,mask^bit));}
     const max=Math.max(...values),value=max+Math.log(values.reduce((sum,v)=>sum+Math.exp(v-max),0));
     cache.set(key,value);return value;
    };
    const route=[start];let last=0,mask=all;
    while(mask){
     const candidates=[];
     for(let j=0;j<n;j++){const bit=1n<<BigInt(j);if(mask&bit)candidates.push({j,bit,log:edges[last][j]+partition(j+1,mask^bit)});}
     const max=Math.max(...candidates.map(c=>c.log)),next=weightedChoice(candidates,c=>Math.exp(c.log-max),stream);
     route.push(nodes[next.j]);last=next.j+1;mask^=next.bit;
    }
    return route;
   };
   // Variable-length maximum-entropy exploration with an explicit stop
   // action. Each extra visit competes against the accumulated work of
   // the actor's exploration route; no fixed number of shared destinations.
   const socialActions=model.graph.social.get('idle_belly');
   const interactionTime=model.socialDwell;
   const primaries=sets.map((set,id)=>{
    const stream=randomStream(seed+'|'+id);
    return {id,set,stream,primary:order(set,stream)};
   });
   const options=(walk,pool,workload,history)=>{
    const candidates=[];
    for(const candidate of pool){
     const costs=Array.from({length:walk.length+1},(_,i)=>{
      const u=walk[i-1],v=walk[i];
      return (u?gapDuration(u.entry,candidate.entry):0)+(v?gapDuration(candidate.entry,v.entry):0)-(u&&v?gapDuration(u.entry,v.entry):0)+work.get(candidate)+interactionTime;
     });
     if(!costs.length)continue;
     const min=Math.min(...costs),potential=Math.log1p(socialActions.length);
     const weight=potential*Math.exp(-min/(interactionTime+model.restTime))/history.get(candidate);
     candidates.push({candidate,costs,min,weight});
    }
    return {candidates,stop:{weight:workload/(interactionTime+model.restTime)}};
   };
   // For a repeating static world, condition the exploration distribution
   // on at least one shared visit when positive opportunities exist.
   // Compute the exact first-event mass under the original stop policy.
   const prefix=new Map(visited),firstEvents=[];let survival=1;
   for(const {id,set,primary} of primaries){
    const pool=[...prefix.keys()].filter(s=>social.has(s)&&!set.has(s));
    const {candidates,stop}=options(primary,pool,loads[id],prefix);
    const weight=candidates.reduce((sum,c)=>sum+c.weight,0),mass=weight/(weight+stop.weight);
    if(weight>0)firstEvents.push({id,weight:survival*mass});
    survival*=1-mass;
    for(const s of set)prefix.set(s,(prefix.get(s)||0)+1);
   }
   const first=weightedChoice(firstEvents,e=>e.weight,random)?.id;
   const walks=primaries.map(({id,set,stream,primary})=>{
    const walk=[...primary],pool=new Set([...visited.keys()].filter(s=>social.has(s)&&!set.has(s)));
    let workload=loads[id],mustShare=id===first;
    while(pool.size&&(first===undefined||id>=first)){
     const {candidates,stop}=options(walk,pool,workload,visited);
     const chosen=weightedChoice(mustShare?candidates:[...candidates,stop],c=>c.weight,stream);
     if(!chosen||chosen===stop)break;
     const {candidate,costs,min}=chosen;
     const k=weightedChoice(costs.map((cost,index)=>({cost,index})),v=>Math.exp(-(v.cost-min)/interactionTime),stream).index;
     walk.splice(k,0,candidate);pool.delete(candidate);hub.set(candidate.name,undefined);
     workload+=costs[k];visited.set(candidate,visited.get(candidate)+1);mustShare=false;
    }
    for(const surface of set)visited.set(surface,(visited.get(surface)||0)+1);
    return {id,primary,walk};
   });
   // Finalize shared destinations before compiling either participant.
   // Sample a compatible native action pair at each occupied meeting site.
   // Its complete duration determines the shared rest reservation.
   for(const name of hub.keys()){
    const pair=Array.from({length:2},()=>weightedChoice(socialActions,g=>g.activity/g.duration,random));
    hub.set(name,pair.reduce((sum,g)=>sum+g.duration,model.gaitPeriod));
   }
   const slotCounts=new Map();
   const routes=walks.map(({id,primary,walk})=>{
    const meetings=new Map();
    for(const s of walk)if(hub.has(s.name)){
     const sites=meetingSites.get(s.name),count=slotCounts.get(s.name)||0;
     meetings.set(s.name,sites[count%sites.length]);slotCounts.set(s.name,count+1);
    }
    const base=buildTimeline(primary,gapDuration,manifest.clips,randomStream(seed+'|'+id+'|base'),hub,model,{meetings});
    if(walk.length===primary.length)return base;
    const preferred=buildTimeline(walk,gapDuration,manifest.clips,randomStream(seed+'|'+id+'|visit'),hub,model,{meetings});
    return {...preferred,alternative:base};
   });
   if(home){
    const {geometry:g,home:spawn,w}=home;
    const region={spawn,lo:Math.min(spawn.x,Math.max(g.halfWidth,2*g.radius)),hi:Math.max(spawn.x,Math.min(w-g.halfWidth,w-2*g.radius))};
    const habitat=[{...home,region}],stream=randomStream(seed+'|anchor');
    routes.unshift(buildTimeline(habitat,gapDuration,manifest.clips,stream,hub,model,{startPhase:0,minDuration:Math.max(manifest.clips.idle_special.duration+model.restTime,...routes.map(r=>Math.max(r.duration,r.alternative?.duration??0)))}));
   }
   const scheduled=scheduleColony(routes,manifest.clips,manifest.unit,random,dynamics,surfaces,model.graph.social);
   colony={...scheduled,names:surfaces.map(s=>s.name),demography,target,meetingSiteCount:meetingSites.size,sharedDestinations:hub.size};
   colonyCache.set(planKey,colony);
   }
   const names=new Map(colony.names.map((name,i)=>[name,surfaces[i].name]));
   const rename=name=>names.get(name)??name;
   const {duration,socialSeconds,radius,distribution,demography,target,meetingSiteCount,sharedDestinations}=colony;
   const members=colony.members.map(a=>({...a,start:rename(a.start),plan:a.plan.map(p=>({name:rename(p.name),segments:p.segments})),portals:a.portals.map(p=>({...p,from:rename(p.from),to:rename(p.to)}))}));
   const encounters=colony.encounters.map(e=>({...e,surface:rename(e.surface)}));
   const reactions=colony.reactions.map(e=>({...e,surface:rename(e.surface)}));
   const all=[],actorsBySurface=new Map();
   for(const a of members)for(const p of a.plan){
    if(!p.segments.length)continue;
    if(!actorsBySurface.has(p.name))actorsBySurface.set(p.name,[]);
    actorsBySurface.get(p.name).push({id:a.id,phase:a.phase,anchored:a.startPhase!==undefined,segments:p.segments});
   }
   for(const s of surfaces){
    const actors=actorsBySurface.get(s.name)??[];
    if(!actors.length)continue;
    for(const a of actors)all.push({file:s.name,actor:a.id,anchored:a.anchored,dimensions:[s.w,s.h],size:s.size,intervals:a.segments.map(v=>({clip:v.clip,at:precision(v.at),duration:precision(v.duration),from:v.from,to:v.to}))});
    const name=s.name.replace(/\.svg$/,'-naiwa.svg');
    if(!replacements.has(s.entry))replacements.set(s.entry,[]);
    replacements.get(s.entry).push({name,viewport,theme});
    const used=actorClips(actors);
    jobs.push({name,input:hash(JSON.stringify([naiwaSignature,s.input,manifest.unit,motionHash,used.map(n=>[n,manifest.clips[n]]),actors,duration])),render:()=>overlay(s.svg,s,actors,duration,manifest,atlas,theme,motion,programs)});
   }
   worlds.push({file,viewport,theme,eligible,graph,activeSurfaces:surfaces.length,surfaceTopology:surfaces.map(s=>({id:nodeId(s.entry),file:s.name,transport:s.entry.transport,source:s.entry.variants?.find(v=>v.viewport===viewport&&v.theme===theme)?.name??null,label:s.entry.label??null,depth:s.entry.depth,dimensions:[s.w,s.h],size:s.size,displayBodyPixels:policy.readingPixels[viewport],ledge:s.ledge})),demography:{expected:demography.expected,probabilities:demography.probabilities},meetingSites:meetingSiteCount,sharedDestinations,target,population:members.length,duration:precision(duration),socialScore:precision(socialSeconds),encounters,reactions,radius,distribution,members:members.map(a=>({id:a.id,anchored:a.startPhase!==undefined,duration:precision(duration),phase:precision(a.phase),start:a.start,perches:a.perches,speed:a.speed,rest:a.rest,route:a.plan.map(p=>p.name),portals:a.portals})),perches:members.reduce((n,v)=>n+v.perches,0),surfaces:all});

  }
  let cursor=0;const parts=[];
  for(const entry of entries){
   const variants=replacements.get(entry);
   if(!variants||variants.length!==viewports.length*appearance.length)continue;
   parts.push(markup.slice(cursor,entry.at),surfaceMarkup(entry,variants));cursor=entry.end;
  }
  parts.push(markup.slice(cursor));
  newPages.push([file,parts.join('')]);
 }
 return {pages:newPages,world:{schema:13,clock:'independent-image-nominal',policy:dynamics,model:{speedBasis:'body-envelope-per-inferred-gait-cycle',restSamples:model.restSamples,motionGraph:{nodes:model.graph.nodes,tolerance:model.graph.tolerance,transitionLimit:model.graph.transitionLimit,social:Object.fromEntries(model.graph.social)},actions:model.groups},worlds}};
}
