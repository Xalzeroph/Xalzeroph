import {placeResources,chooseResourcePerch,resourceLayer,observeResources,resourceMemory,giftedWardrobe,resourcePreference,resourceStock,resourceLifecycle} from './profile-trace-resources.mjs';
import fs from 'node:fs/promises';
import {readTraces,summarizeTraces} from './profile-living-traces.mjs';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {hash} from './profile-platform-utils.mjs';
import {fmt,svg as makeSvg} from './profile-render-primitives.mjs';
import {PROFILE_SECTIONS} from './profile-sections.mjs';
import {scheduleColony,radiusOf,visualFacing,learnedDispositions} from './profile-naiwa-planner.mjs';
import {PROFILE_FRAME_STYLE,PROFILE_TYPOGRAPHY,PROFILE_NATIVE_LAYOUT} from './profile-visual-contracts.mjs';

// A compile-time world for GitHub's independent, sandboxed SVG image documents.
// Shared nominal time, not a claim that separately loaded images share a clock.
const naiAppearance=JSON.parse(readFileSync(new URL('../assets/naiwa/appearance.json',import.meta.url),'utf8'));
const policy={playbackRate:2,textureFps:30,readingPixels:naiAppearance.raster.readingPixels,readingWidth:PROFILE_TYPOGRAPHY.renderedWidth,blendTime:0};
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
 let depth=0,band=0,paragraph=0,heading=0,territory=null,scope='preface',quoteDepth=0,chapterDepth=null;
 const sections=new Map(PROFILE_SECTIONS.map(s=>[s.id,s]));
 const full=[],groups=new Map(),tables=[];
 const collect=e=>{
  e.territory=territory;e.scope=scope;
  const key=[band,e.depth,e.transport,e.transport==='inline'?paragraph:e.transport==='native'?heading:0].join('|');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(e);
 };
 for(const m of markup.matchAll(/<a name="[^"]+"><\/a>|<\/?blockquote\b[^>]*>|<\/?details\b[^>]*>|<table\b[^>]*>|<\/table>|<td\b[^>]*>|<p\b[^>]*>|<h[1-6]\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g)){
  const tag=m[0],at=m.index,end=at+tag.length;
  if(tag.startsWith('<a name=')){const id=tag.match(/name="([^"]+)"/)[1];if(sections.has(id)){territory=id;scope=id;chapterDepth=null;}continue;}
  if(tag.startsWith('<blockquote')){quoteDepth++;if(territory&&chapterDepth===null)chapterDepth=quoteDepth;continue;}
  if(tag.startsWith('</blockquote')){if(chapterDepth===quoteDepth){territory=null;scope=null;chapterDepth=null;}quoteDepth--;continue;}
  if(tag.startsWith('</details')){depth--;continue;}
  if(tag.startsWith('<details')){depth++;continue;}
  if(/^<p\b/.test(tag)){paragraph++;continue;}
  if(/^<h[1-6]\b/.test(tag)){heading++;continue;}
  if(tag.startsWith('<table')){tables.push({depth,at,cell:null,editorial:tag.includes('id="living-traces"')});continue;}
  if(tag.startsWith('<td')){const t=tables.at(-1);if(t&&!t.cell)t.cell=end;continue;}
  if(tag==='</table>'){
   const t=tables.pop();
   if(t?.cell!=null&&!t.editorial)collect({at:t.cell,end:t.cell,depth:t.depth,transport:'native',sourceAt:t.at,sourceEnd:at,label:markup.slice(t.cell,at).match(/\balt="([^"]+)"/)?.[1]??null});
   continue;
  }
  // A native table is the sole habitat for its contents. Nested pictures
  // retain their authored geometry, links and baseline alignment.
  if(tables.length)continue;
  const variants=pictureVariants(tag),img=tag.match(/<img\b[^>]*>/)?.[0]||'';
  if(!variants||variants.some(v=>v.name.startsWith('living-traces-card-')||!byName.has(v.name))||!(/\balt="[^"]+"/.test(img)))continue;
  // Fixed-height inline badges are native navigation/link controls, not
  // independent habitats. Preserve their authored dimensions and alignment.
  if(/\bheight="[\d.]+"/.test(img)&&!(/\bwidth="/.test(img)))continue;
  const wide=/\bwidth="100%"/.test(img)&&!(/\bheight="/.test(img))&&new Set(variants.map(v=>v.name)).size===variants.length;
  if(wide&&!depth&&!tables.length){full.push({at,end,variants,depth,transport:'full',primary:true,markup:tag,territory,scope});band++;continue;}
  collect({at,end,variants,depth,transport:wide?'full':'inline',markup:tag});
 }
 const candidates=[...full,...[...groups.values()].flat()].sort((a,b)=>a.at-b.at);
 for(const e of candidates){
  const match=e.variants?.[0]?.name.match(/^chapter-[^-]+-(.+?)-(?:desktop|mobile)-(?:dark|light)\.svg$/);
  if(match&&match[1]===e.territory)e.chapter=sections.get(e.territory);
 }
 // All semantic candidates are reachable. Actual delivery is derived only
 // after routes have been scheduled; no habitat count or folded quota.
 return {entries:candidates,candidates,eligible:candidates.length};
}
const layoutSlotKey=s=>JSON.stringify([s.transport,s.source??null,s.label??null,s.territory??null,s.region??null,s.depth]);
function inheritedLayoutSlots(world,surfaces,viewport,theme){
 const slots=new Map();
 for(const s of world?.surfaceTopology??[]){
  if(s.transport==='full')continue;
  const key=layoutSlotKey(s);let q=slots.get(key);if(!q)slots.set(key,q={rows:[],index:0});
  q.rows.push(s.layoutSlot??s.visited);
 }
 for(const s of surfaces){
  const e=s.entry;if(e.transport==='full'){s.layoutSlot=true;continue;}
  const key=layoutSlotKey({transport:e.transport,source:e.variants?.find(v=>v.viewport===viewport&&v.theme===theme)?.name,label:e.label,territory:s.territory,region:s.scope,depth:e.depth});
  const q=slots.get(key);s.layoutSlot=q?Boolean(q.rows[q.index++]):false;
 }
}
function projectedName(entry,file,viewport,theme,geometry){
 // A projection's intrinsic geometry is part of its public identity.
 // A previously enlarged asset cannot be reused under the restored URL.
 return 'surface-'+hash(JSON.stringify([file,entry.at,entry.sourceAt??entry.markup,geometry])).slice(0,20)+'-'+viewport+'-'+theme+'.svg';
}
function projectSurface(entry,svg,viewport,envelope,unit,theme){
 const d=svg?dimension(svg):null;
 const pixels=policy.readingPixels[viewport],canvasPixels=PROFILE_NATIVE_LAYOUT.projectionPixels[viewport];
 if(d){
  const img=entry.markup.match(/<img\b[^>]*>/)?.[0]||'';
  const width=img.match(/\bwidth="([\d.]+)"/)?.[1],height=img.match(/\bheight="([\d.]+)"/)?.[1];
  const displayWidth=entry.transport==='full'?policy.readingWidth[viewport]:width?Number(width):entry.transport==='inline'?d.w:height?d.w*Number(height)/d.h:d.w;
  const size=d.w*pixels/displayWidth;
  if(entry.chapter){
   // Authored dimensions and the existing central home are immutable.
   // Content is background: text, glyphs and artwork never block movement.
   const {w,h}=d,scale=size/unit;
   return {svg,w,h,size,home:pose(w/2,h-PROFILE_FRAME_STYLE.chapter.inset-envelope.bottom*scale,0,1)};
  }
  if(entry.transport!=='inline')return {svg,...d,size};
  // Keep the established label canvas exactly as authored. The ledge is
  // layout geometry, not the actor's physical size.
  const ledge=Math.ceil(envelope.height*Math.min(canvasPixels,d.h,d.w/(2*envelope.radius))/unit);
  const w=d.w,h=d.h+ledge;
  const body=svg.trim().replace('<svg ','<svg x="0" y="'+ledge+'" ');
  return {svg:makeSvg(w,h,'',body),w,h,size,ledge};
 }
 // Native cells supply the same physical body scale as all other surfaces.
 const size=pixels,scale=canvasPixels/unit;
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
 const lo=inset+cut,hi=w-inset-cut;
 return {inset,cut,floor,halfWidth,height,bottom,radius,lo,hi,ledge,ceiling:inset,framed:Boolean(frame)};
}
function floorRange(s,side,random,identity){
 const {geometry:g}=s;
 const lo=g.lo+g.halfWidth,hi=g.hi-g.halfWidth;
 if(hi<=lo)return null;
 // Full connected floor. Both entrances can reach any point on it.
 return {perch:chooseResourcePerch(s,lo,hi,random,identity)};
}
// Derive two reachable upright perches from the physical floor interval.
 // The minimum separation is the actual horizontal body envelope, not
 // the enclosing circle about the feet. Both approaches retain the layout.
function gatheringSites(surface,reach){
 const {geometry:g}=surface;
 if(g.floor<g.height)return null;
 const h=g.halfWidth,minimum=2*h,maximum=minimum+reach;
 const left=[g.lo+h,g.hi-h],right=left;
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
 const best=options[0];if(!best)return null;
 // Keep the reciprocal pair, then derive additional distinct gathering
 // positions from the same collision envelope and free floor intervals.
 // Capacity follows the habitat; it is not limited to two participants.
 const sites=best.sites,intervals=[{range:left,side:'left'},{range:right,side:'right'}];
 while(true){
  const ordered=sites.toSorted((a,b)=>a.perch-b.perch);
  const mean=ordered.reduce((n,v)=>n+v.perch,0)/ordered.length;
  let extra=null;
  for(const {range:[a,b],side} of intervals){
   if(b<a)continue;
   for(let i=0;i<=ordered.length;i++){
    const prev=ordered[i-1],next=ordered[i];
    const lo=Math.max(a,prev?prev.perch+minimum:-Infinity);
    const hi=Math.min(b,next?next.perch-minimum:Infinity);
    if(hi<lo)continue;
    for(const neighbor of [prev,next].filter(Boolean)){
     const low=Math.max(lo,neighbor.perch-maximum),high=Math.min(hi,neighbor.perch+maximum);
     if(high<low)continue;
     const perch=Math.max(low,Math.min(high,mean)),cost=Math.abs(perch-mean);
     if(!extra||cost<extra.cost)extra={side,perch,gaze:Math.sign(neighbor.perch-perch),cost};
    }
   }
  }
  if(!extra)break;
  const {cost,...site}=extra;sites.push(site);
 }
 return sites;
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
function directedRoute(surface,descending,random,meeting,identity){
 if(meeting)descending=meeting.side==='right';
 const {w,h,geometry:g}=surface;
 const side=descending?'right':'left',x=descending?w-g.inset:g.inset;
 const wallAngle=descending?-90:90,wallFace=-1,floorFace=descending?-1:1;
 const edge=g.radius,top=-edge,bottom=h+edge;
 const start=pose(x,descending?top:bottom,wallAngle,wallFace);
 let current=start;const nodes=[];
 const step=(kind,to)=>{nodes.push({kind,from:current,to});current=to;};
 // A top rail is an actual authored structural edge. Traverse a local
 // arc while inverted, with the native crawl pose (never stand upside down).
 if(g.framed&&descending&&g.hi-g.lo>2*g.halfWidth&&h>=g.height){
  const a=descending?-180:180,fx=descending?g.hi:g.lo;
  const target=g.lo+g.halfWidth+(g.hi-g.lo-2*g.halfWidth)*random();
  step('move',pose(x,g.ceiling+g.cut,wallAngle,wallFace));
  step('corner',pose(fx,g.ceiling,a,descending?1:-1));
  step('move',pose(target,g.ceiling,a,descending?1:-1));
  step('corner',reversePose(current));
  step('move',pose(fx,g.ceiling,a,descending?-1:1));
  step('corner',pose(x,g.ceiling+g.cut,wallAngle,wallFace));
 }
 const floor=meeting??(g.floor>=g.height?floorRange(surface,side,random,identity):null);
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
 const rest=Object.keys(clips).filter(n=>clips[n].unique===1&&!clips[n].source).map(n=>endpoint(n));
 const native=Object.keys(clips).filter(n=>!clips[n].source&&!['crawl','crawl_up','crawl_down'].includes(n)).map(n=>endpoint(n));
 const steps=Object.values(motion.clips).flatMap(c=>c.features.slice(1).map((v,i)=>d(v,c.features[i]))).filter(x=>x>0).sort((a,b)=>a-b);
 const tolerance=median(steps),transitionLimit=steps[Math.floor((steps.length-1)*.9)];
 const isRest=f=>rest.some(r=>d(f,r.start)<=tolerance);
 const nodes=[...native,...Object.keys(clips).filter(n=>clips[n].source).map(n=>endpoint(n))];
 for(const n of native)if(isRest(n.start)&&isRest(n.end)&&d(n.start,n.end)>tolerance&&!native.some(v=>d(n.end,v.start)<=tolerance&&d(n.start,v.end)<=tolerance))nodes.push(endpoint(n.name,true));
 const prefer=(a,b)=>a.seam<b.seam-Number.EPSILON||Math.abs(a.seam-b.seam)<=Number.EPSILON&&a.time<b.time;
 // Dense endpoint geometry is invariant across all rest anchors. Resolve
 // each high-dimensional edge once, then solve scalar shortest paths.
 const edges=nodes.map(a=>Float64Array.from(nodes,b=>d(a.end,b.start)));
 const pathCache=[new WeakMap(),new WeakMap()];
 function paths(anchor,reverse){
  const cache=pathCache[Number(reverse)];
  if(cache.has(anchor))return cache.get(anchor);
  const result=nodes.map(n=>{const seam=reverse?d(n.end,anchor):d(anchor,n.start);return {seam:seam<=transitionLimit?seam:Infinity,time:n.duration};});
  const done=new Uint8Array(nodes.length),parent=new Int32Array(nodes.length).fill(-1);
  for(let k=0;k<nodes.length;k++){
   let u=-1;for(let i=0;i<nodes.length;i++)if(!done[i]&&(u<0||prefer(result[i],result[u])))u=i;
   if(u<0||!Number.isFinite(result[u].seam))break;
   done[u]=1;
   for(let v=0;v<nodes.length;v++)if(!done[v]){
    const edge=reverse?edges[v][u]:edges[u][v];if(edge>transitionLimit)continue;
    const next={seam:result[u].seam+edge,time:result[u].time+nodes[v].duration};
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
   if(!Number.isFinite(enter[k].seam+leave[k].seam))continue;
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
 const transitions=clips.lie_down.duration+clips.rise_from_rest.duration;
 const prone=social.get('idle_belly').map(g=>({...g,sequence:['rise_from_rest',...g.sequence,'lie_down'],duration:g.duration+transitions,activity:(g.activity*g.duration+stats.get('lie_down').activity*transitions)/(g.duration+transitions)}));
 const stir=stats.get('prone_stir');
 if(stir.activity>0)prone.unshift({sequence:['prone_stir'],duration:stir.duration,activity:stir.activity,seam:0,maxSeam:0,index:prone.length});
 social.set('rest_prone',prone);
 return {gestures,loopable,social,tolerance,transitionLimit,nodes:nodes.length,native:native.map(n=>n.name)};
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
 const restSamples=[...stats.entries()].filter(([n,v])=>!clips[n].source&&v.activity>0&&v.activity<=lowActivity).map(([,v])=>v.duration);
 const restTime=median(restSamples),turnTime=gaitPeriod/4;
 const activities=groups.map(g=>g.activity),activityScale=Math.max(...activities,stats.get('crawl').activity,Number.EPSILON);
 const socialDwell=2*median(graph.social.get('rest_prone').map(g=>g.duration))+gaitPeriod;
 const socialReach=Math.max(...[...graph.social.values()].flatMap(gs=>gs.flatMap(g=>g.sequence.map(v=>clips[typeof v==='string'?v:v.clip].w))))/unit;
 return {bodySpeed,gaitPeriod,turnTime,restTime,groups,stats,activityScale,restSamples,graph,socialDwell,socialReach};
}
// Grand-canonical binary occupancy: relative accessible phase-space
// measure defines each potential habitat's occupation odds.
function population(surfaces,random){
 // Independent population measure: full-width authored panels define the
 // visible world scale. Subdividing a table or adding a folded detail
 // cannot mechanically create more frogs.
 const visible=surfaces.filter(s=>s.entry.primary&&!s.home);
 const resident=surfaces.filter(s=>s.home).length;
 // A resident consumes local physical capacity, never the explorer budget.
 const probabilities=visible.map(s=>{
  const length=Math.max(s.w,s.h),accessible=length/(length+2*s.geometry.radius);
  const odds=accessible*Math.exp(s.activity.rank-.5);
  return odds/(1+odds);
 });
 const expected=probabilities.reduce((sum,v)=>sum+v,0);
 const count=Math.min(visible.length,Math.max(visible.length?1:0,Math.floor(expected)+(random()<expected%1?1:0)));
 return {count:resident+count,explorers:count,resident,expected:resident+expected,probabilities};
}
// Event-driven semi-Markov control. Activity is observable in the source
// descriptors; time allocation is balanced against empirical clip duration.
// No hand-tuned emotion-specific action weights.
// Semantic preferences describe the agreed character identities. All
// probabilities are still normalized by the same source activity model.
// Reuse the recorded GitHub event stream and contribution calendar.
// Event ownership is semantic, not a table of numeric behavior parameters.
function activityContext(snapshot){
 const asOf=snapshot.platform.temporal.date;
 const completed=snapshot.contributions.current.days.filter(([date])=>date<asOf);
 const [date,count]=completed.at(-1)??[asOf,0];
 // A rank is accompanied by its effective non-tied sample support.
 // Constant histories carry no local evidence.
 const empirical=(values,x)=>{
  let less=0,equal=0;const frequencies=new Map();
  for(const n of values){if(n<x)less++;else if(n===x)equal++;frequencies.set(n,(frequencies.get(n)||0)+1);}
  const samples=values.length;
  return {rank:samples?(less+equal/2)/samples:.5,evidence:samples?samples-[...frequencies.values()].reduce((n,c)=>n+c*c,0)/samples:0};
 };
 const rank=(values,x)=>empirical(values,x).rank;
 const daily=completed.map(([,n])=>n),active=daily.filter(n=>n>0);
 const weekday=new Date(asOf+'T00:00:00Z').getUTCDay();
 const sameWeekday=completed.filter(([d])=>new Date(d+'T00:00:00Z').getUTCDay()===weekday);
 const weekdayCadence=sameWeekday.length?sameWeekday.filter(([,n])=>n>0).length/sameWeekday.length:active.length/Math.max(1,daily.length);
 const global={date,count,rank:rank(daily,count),activeRank:rank(active,count),cadence:active.length/Math.max(1,daily.length),weekdayCadence,samples:completed.length};
 const ownership=new Map([
  ['RepositoryCreated','works'],['ReleasePublished','works'],
  ['ExternalPRMerged','contributions'],
  ['StarMilestone','impact'],['ForkMilestone','impact'],['SubscriberMilestone','impact'],['AchievementUnlocked','impact'],
  ['TopicEntered','about']
 ]);
 const observations=new Map(PROFILE_SECTIONS.map(s=>[s.id,new Map()]));
 const sharedEvents=new Map(),sharedByRepository=new Map();
 const isShared=e=>e.type==='ReleasePublished'||e.type==='ExternalPRMerged';
 for(const event of snapshot.platform.events){
  const channel=ownership.get(event.type);
  if(!channel)continue;
  const day=(event.dateKind==='occurred'?event.occurredAt:event.observedAt).slice(0,10);
  if(day>=asOf)continue;
  const series=observations.get(channel);series.set(day,(series.get(day)||0)+1);
  if(isShared(event))sharedEvents.set(day,(sharedEvents.get(day)||0)+1);
 }
 const eventSignal=series=>{
  const values=completed.map(([day])=>series.get(day)||0);
  const count=series.get(date)||0;
  const observed=empirical(values,count);
  const dates=completed.map(([day],i)=>values[i]>0?Date.parse(day):null).filter(v=>v!==null);
  const gaps=dates.slice(1).map((d,i)=>(d-dates[i])/86400000);
  const age=dates.length?(Date.parse(date)-dates.at(-1))/86400000:Infinity;
  const recency=empirical(gaps,age);
  const evidence=observed.evidence+recency.evidence;
  return {date,count,rank:evidence?(observed.rank*observed.evidence+(1-recency.rank)*recency.evidence)/evidence:observed.rank,evidence,samples:values.length,source:'platform.events',recorded:values.reduce((a,b)=>a+b,0)};
 };
 const sections=Object.fromEntries(PROFILE_SECTIONS.map(s=>[s.id,s.id==='evolution'?{...global,source:'contributions.current.days'}:eventSignal(observations.get(s.id))]));
 // Reuse the existing repository momentum authority; ranks remove units.
 const rows=snapshot.platform.analytics.repositoryMomentum,values=rows.map(r=>r.score);
 const repos=new Map(snapshot.repositories.source.map(r=>[r.name,r.fullName.toLowerCase()]));
 const repositories=Object.fromEntries(rows.filter(r=>repos.has(r.repository)).map(r=>[repos.get(r.repository),rank(values,r.score)]));
 const repositorySources=Object.fromEntries(Object.keys(repositories).map(id=>[id,'platform.analytics.repositoryMomentum']));
 const ownEvidence=empirical(values,0).evidence;
 const repositoryEvidence=Object.fromEntries(Object.keys(repositories).map(id=>[id,ownEvidence]));
 const external=snapshot.contributions.collaboration.repositories,totals=external.map(r=>r.total);
 for(const r of external){const id=r.repository.toLowerCase();if(!Object.hasOwn(repositories,id)){repositories[id]=rank(totals,r.total);repositorySources[id]='contributions.collaboration.repositories';repositoryEvidence[id]=empirical(totals,r.total).evidence;}}
 // Join the existing event archive by repository identity, not display text.
 const repositoryEvents=new Map();
 for(const event of snapshot.platform.events){
  const raw=event.repository??event.release?.split('@')[0]??event.pullRequest?.split('#')[0];
  if(!raw)continue;
  const id=repos.get(raw)??raw.toLowerCase();
  if(!Object.hasOwn(repositories,id))continue;
  const day=(event.dateKind==='occurred'?event.occurredAt:event.observedAt).slice(0,10);
  if(day>=asOf)continue;
  if(!repositoryEvents.has(id))repositoryEvents.set(id,new Map());
  const series=repositoryEvents.get(id);series.set(day,(series.get(day)||0)+1);
  if(isShared(event)){
   if(!sharedByRepository.has(id))sharedByRepository.set(id,new Map());
   const shared=sharedByRepository.get(id);shared.set(day,(shared.get(day)||0)+1);
  }
 }
 const repositorySignals={};
 for(const [id,series] of repositoryEvents){
  const signal=eventSignal(series),prior=repositoryEvidence[id];
  repositorySignals[id]=signal;
  const weight=prior+signal.evidence;
  if(weight)repositories[id]=(prior*repositories[id]+signal.evidence*signal.rank)/weight;
  repositoryEvidence[id]=weight;
 }
 const shared={global:eventSignal(sharedEvents),repositories:Object.fromEntries([...sharedByRepository].map(([id,series])=>[id,eventSignal(series)]))};
 const workflow={};
 const activeDates=completed.filter(([,n])=>n>0).map(([day])=>Date.parse(day));
 const activeGaps=activeDates.slice(1).map((day,i)=>(day-activeDates[i])/86400000);
 for(const row of snapshot.platform.analytics.workflowHealth.byRepository){
  const id=repos.get(row.repository);if(!id||!row.completed||!row.latestAt)continue;
  const age=Math.max(0,(Date.parse(asOf)-Date.parse(row.latestAt))/86400000);
  // A stale latest run has no claim to be a current failure. The
  // empirical survival function shrinks its effect toward neutrality.
  const freshness=activeGaps.length?activeGaps.filter(g=>g>=age).length/activeGaps.length:0;
  const reliability=row.completed/(row.completed+1);
  const outcome=row.latestConclusion==='success'?1:row.latestConclusion==='failure'?-1:0;
  const pressure=row.latestStatus==='completed'?outcome*freshness*reliability:0;
  workflow[id]={age,freshness,reliability,pressure,latestConclusion:row.latestConclusion,source:'platform.analytics.workflowHealth'};
 }
 const links={};
 for(const e of snapshot.platform.projectGraph.edges){
  const a=repos.get(e.source),b=repos.get(e.target);
  if(a&&b){(links[a]??={})[b]=e.weight;(links[b]??={})[a]=e.weight;}
 }
 const languageColors=snapshot.visualModel.languageColorAuthority.colors;
 const rgb=value=>/^#[0-9a-f]{6}$/i.test(value??'')?[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)):null;
 const palette=rows=>{
  const grouped=new Map();
  for(const [color,weight] of rows)if(rgb(color)&&weight>0){const key=color.toLowerCase();grouped.set(key,(grouped.get(key)||0)+weight);}
  const colors=[...grouped].map(([color,weight])=>[rgb(color),weight]),total=colors.reduce((n,[,w])=>n+w,0);
  const linear=x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;};
  const srgb=x=>Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));
  return total?[...Array.from({length:3},(_,i)=>srgb(colors.reduce((n,[c,w])=>n+linear(c[i])*w,0)/total)),colors.reduce((n,[,w])=>n+(w/total)**2,0)]:null;
 };
 const own=snapshot.repositories.source,collaboration=snapshot.contributions.collaboration.repositories;
 const languages=snapshot.languages.map(v=>[languageColors[v.name],v.bytes]);
 const palettes={
  cosmos:palette(languages),
  works:palette(own.map(v=>[languageColors[v.language],v.sizeKiB])),
  contributions:palette(collaboration.map(v=>[v.languageColor??languageColors[v.language],v.total])),
  impact:palette(own.map(v=>[languageColors[v.language],v.stars+v.forks+v.subscribers])),
  evolution:palette(own.map(v=>[languageColors[v.language],repositories[v.fullName.toLowerCase()]])),
  about:palette(languages)
 };
 return {...global,asOf,sections,repositories,repositorySources,repositoryEvidence,repositorySignals,shared,workflow,links,palettes};
}
// A native card's existing GitHub URL identifies its repository. Never
// infer a repository from display text or locale-specific labels.
function surfaceActivity(entry,markup,context,byName){
 const section=context.sections[entry.territory],source=entry.sourceEnd===undefined?entry.markup??'':markup.slice(entry.sourceAt,entry.sourceEnd);
 const refs=new Set([...source.matchAll(/https:\/\/github\.com\/([^/"?#\s]+)\/([^/"?#\s]+)/g)].map(m=>(m[1]+'/'+m[2]).toLowerCase()).filter(id=>Object.hasOwn(context.repositories,id)));
 for(const id of byName.get(entry.variants?.[0]?.name)?.repositories??[])if(Object.hasOwn(context.repositories,id))refs.add(id);
 // One global prior observation regularizes sparse local evidence.
 // Listing more links does not artificially amplify the local signal.
 let weighted=context.rank,evidence=1;
 if(section&&section.source!=='contributions.current.days'){
  const weight=section.evidence??0;weighted+=section.rank*weight;evidence+=weight;
 }
 for(const id of refs){
  const weight=(context.repositoryEvidence[id]??0)/refs.size;
  weighted+=context.repositories[id]*weight;evidence+=weight;
 }
 const common=context.shared.global;
 let social=common.rank,sharedEvidence=1,workflowPressure=0;
 for(const id of refs){const signal=context.shared.repositories[id];if(!signal)continue;const weight=signal.evidence/refs.size;social+=signal.rank*weight;sharedEvidence+=weight;}
 for(const id of refs)workflowPressure+=(context.workflow[id]?.pressure??0)/refs.size;
 const visitor=context.visitor,habitat=entry.scope==='preface';
 const linked=visitor&&[...refs].reduce((n,id)=>n+(visitor.repositories[id]??0),0);
 const local=visitor?.targets?.[entry.scope==='preface'?'cosmos':entry.scope];
 const incoming=visitor?.audience?.repositories??{};
 const socialEvidence=[...refs].reduce((n,id)=>n+(incoming[id]??0),0);
 if(socialEvidence){social+=socialEvidence/(1+socialEvidence);sharedEvidence+=socialEvidence/(1+socialEvidence);}
 if(local){const drive=(local.activity??0)+(local.explore??0)+(local.gift??0),rest=local.rest??0;weighted+=drive;evidence+=drive+rest;social+=local.social??0;sharedEvidence+=local.social??0;}
 const relevance=habitat?1:linked/(1+linked);
 const stimulus=visitor?.signals;
 if(habitat&&visitor?.audience?.people){const evidence=visitor.audience.people/(1+visitor.audience.people);social+=evidence;sharedEvidence+=evidence;}
 if(stimulus&&relevance){
  const drive=stimulus.activity+stimulus.explore+stimulus.gift,calm=stimulus.rest;
  const strength=relevance*(drive+calm);
  weighted+=relevance*drive;evidence+=strength;
  social+=relevance*stimulus.social;sharedEvidence+=relevance*stimulus.social;
 }
 return {section:entry.territory,repositories:[...refs].sort(),rank:weighted/evidence,evidence:evidence-1,sharedRank:social/sharedEvidence,sharedEvidence:sharedEvidence-1,workflowPressure};
}

// Relation weights are the profile's existing graph, with identity self-links.
function affinity(a,b,context){
 if(!a||!b)return 0;
 const A=a.activity.repositories,B=b.activity.repositories;
 if(!A.length||!B.length)return 0;
 let sum=0;
 for(const x of A)for(const y of B)sum+=x===y?1:context.links[x]?.[y]??0;
 return sum/(A.length*B.length);
}
// Each collapsed ancestor has a binary visibility state. Without reader
// telemetry, the maximum-entropy visibility prior never forbids a visit.
const visibilityPrior=s=>2**(-s.entry.depth);
const interest=(s,previous,context)=>visibilityPrior(s)*Math.exp(s.activity.rank-.5+affinity(previous,s,context));
// A semantic habitat is independent of render offset, locale text and theme.
const habitatKeys=s=>s.activity.repositories.length?s.activity.repositories.map(id=>'repo:'+id):['section:'+(s.territory??'profile')];
const exposure=(memory,s)=>habitatKeys(s).reduce((n,key)=>n+(memory?.[key]||0),0)/habitatKeys(s).length;
function explorerIdentities(sets,activity,history,roster=null){
 // Normalize each assigned habitat profile. History describes experience,
 // while assignment describes the next route, not a new individual.
 const profiles=sets.map(set=>{
  const evidence=new Map();
  for(const s of set)for(const key of habitatKeys(s)){
   const weight=key.startsWith('repo:')?1+(activity.repositories[key.slice(5)]??0):1;
   evidence.set(key,(evidence.get(key)||0)+weight/habitatKeys(s).length);
  }
  return evidence;
 });
 const old=(roster?roster.map(id=>[id,history[id]??{}]):Object.entries(history).filter(([id])=>id.startsWith('explorer:'))).sort(([a],[b])=>a.localeCompare(b));
 const reserved=new Set(old.map(([id])=>id)),assigned=Array(sets.length);
 if(old.length&&sets.length){
  // Bhattacharyya overlap between normalized distributions. Each old
  // identity is used at most once, including when the population shrinks.
  const total=map=>[...map.values()].reduce((n,x)=>n+x,0);
  const histories=old.map(([,values])=>{const map=new Map(Object.entries(values));return {map,mass:total(map)};});
  const weights=profiles.map(profile=>{
   const mass=total(profile);
   return histories.map(h=>mass&&h.mass?[...profile].reduce((n,[key,v])=>n+Math.sqrt(v/mass*(h.map.get(key)||0)/h.mass),0):0);
  });
  // Rectangular minimum-cost assignment by shortest augmenting paths.
  // Dummy columns allow a genuinely new identity when overlap is zero.
  const n=sets.length,m=old.length+(roster?0:n),u=new Float64Array(n+1),v=new Float64Array(m+1),p=new Int32Array(m+1),way=new Int32Array(m+1);
  for(let i=1;i<=n;i++){
   p[0]=i;let j0=0;
   const d=new Float64Array(m+1).fill(Infinity),used=new Uint8Array(m+1);
   do{
    used[j0]=1;const i0=p[j0];let delta=Infinity,j1=0;
    for(let j=1;j<=m;j++)if(!used[j]){
     const cost=-(weights[i0-1][j-1]??0)-u[i0]-v[j];
     if(cost<d[j]){d[j]=cost;way[j]=j0;}
     if(d[j]<delta){delta=d[j];j1=j;}
    }
    for(let j=0;j<=m;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else d[j]-=delta;
    j0=j1;
   }while(p[j0]);
   do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0);
  }
  for(let j=1;j<=old.length;j++)if(p[j]&&(roster||weights[p[j]-1][j-1]>0))assigned[p[j]-1]=old[j-1][0];
 }
 const counts=new Map();
 return profiles.map((profile,i)=>{
  if(assigned[i])return assigned[i];
  const key=[...profile].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]??'section:profile';
  let ordinal=counts.get(key)||0,id;
  do{id='explorer:'+key+':'+ordinal++;}while(reserved.has(id));
  counts.set(key,ordinal);reserved.add(id);return id;
 });
}
// Advance only on the source snapshot's date. Rebuilding the same day
// reuses its baseline; a repeated workflow cannot compound simulated history.
function priorMemory(previous,activity){
 const date=activity.asOf;
 if(!previous||previous.date>date)return {date,baseline:{individual:{},pairs:{},visits:{},traits:{},actions:{}}};
 if(previous.date===date)return {date,baseline:{...previous.baseline,traits:previous.baseline.traits??{},actions:previous.baseline.actions??{}}};
 const days=(Date.parse(date)-Date.parse(previous.date))/86400000;
 const retention=Math.exp(-days*activity.cadence);
 const decay=rows=>Object.fromEntries(Object.entries(rows).map(([id,values])=>[id,Object.fromEntries(Object.entries(values).map(([key,n])=>[key,n*retention]))]));
 return {date,baseline:{individual:decay(previous.next.individual),pairs:decay(previous.next.pairs),visits:decay(previous.next.visits??{}),traits:decay(previous.next.traits??{}),actions:decay(previous.next.actions??{})}};
}
function behavior(random,model,identity){
 const disposition=model.dispositions.get(identity)??model.dispositions.get(null);
 // Measure actual played clips, rather than treating all stationary
 // gestures as recovery or counting overlapping action bundles separately.
 const time=new Map(),completed=new Map(),nameOf=v=>typeof v==='string'?v:v.clip;
 let energy=(disposition.energy*(model.priorTraits[identity]?.cycles??0)+random())/(1+(model.priorTraits[identity]?.cycles??0)),last=null;
 const update=(seconds,clip,moving)=>{
  const effort=moving?1:Math.min(1,model.stats.get(clip).activity/model.activityScale);
  const target=1-effort,decay=Math.exp(-seconds/model.restTime);
  energy=target+(energy-target)*decay;
  time.set(clip,(time.get(clip)||0)+seconds);
  if(seconds+1e-7>=model.stats.get(clip).duration)completed.set(clip,(completed.get(clip)||0)+1);
 };
 const choose=(surface,budget=Infinity,groups=model.groups,pose=null)=>{
  const horizon=Math.min(budget,model.restSamples[Math.floor(random()*model.restSamples.length)]);
  const sequence=[],used=new Set(),pending=new Map();let elapsed=0;
  do{
   const choices=groups.filter(g=>g.activity>0&&!used.has(g.index)&&g.duration<=(sequence.length?horizon-elapsed:budget));
   const candidate=weightedChoice(choices,g=>{
    const fatigue=1+g.activity/model.activityScale*(1-energy);
    const dose=g.activity*g.duration;
    const exposure=dose>0?g.sequence.reduce((sum,v)=>{
     const name=nameOf(v);
     return sum+model.stats.get(name).activity*((time.get(name)||0)+(pending.get(name)||0));
    },0)/dose:0;
    const names=[...new Set(g.sequence.map(nameOf))];
    const coverage=names.reduce((sum,name)=>{const own=(model.priorActions[identity]?.[name]||0)+(completed.get(name)||0)+(pending.get(name)||0)/model.stats.get(name).duration;const colony=model.colonyActions.get(name)||0;return sum+1/(1+own)+1/(1+colony);},0)/names.length;
    const novelty=(1+coverage)/(1+exposure)**disposition.curiosity;
    const continuity=last===null?1:1/(1+Math.abs(g.activity-last.activity)/model.activityScale);
    const rank=surface.activity.rank;
    const targeted=model.activity.visitor?.targets?.[identity];
    const direction=targeted?((targeted.activity??0)+(targeted.explore??0)+(targeted.gift??0)-(targeted.rest??0)):0;
    const expression=Math.exp((2*rank-1+disposition.activity+surface.activity.workflowPressure+direction)*g.activity/model.activityScale);
    return novelty*continuity*expression*resourcePreference(surface,pose,g.sequence)/(fatigue*(1+g.seam/model.graph.tolerance));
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
 const dwell=surface=>weightedChoice(model.restSamples,t=>Math.exp(-(2*surface.activity.rank-1+model.activity.weekdayCadence-model.activity.cadence)*t/model.restTime),random);
 const checkpoint=()=>({energy,last,time:new Map(time),completed:new Map(completed)});
 const restore=state=>{energy=state.energy;last=state.last;time.clear();completed.clear();for(const [k,v] of state.time)time.set(k,v);for(const [k,v] of state.completed)completed.set(k,v);};
 return {update,choose,wantsRest,dwell,checkpoint,restore};
}
// Route topology is the only difference between bounded and page-wide habitats.
// Both produce the same move/corner/perch nodes for the same behavior engine.
function circuit(plan,gapDuration,random,model,meetings,identity){
 const stages=[];
 const add=(s,nodes,gap=0,portal=null)=>stages.push({s,nodes,gap,portal});
 // Exploration is an open walk. Only the last, fully off-canvas portal
 // joins the finite playback period to its first entry.
 const routes=plan.map(s=>({s,...directedRoute(s,random()<.5,random,meetings.get(s.name),identity)}));
 for(let i=0;i<routes.length;i++){
  const a=routes[i],b=routes[(i+1)%routes.length];
  add(a.s,a.nodes,gapDuration(a.s.entry,b.s.entry),{from:a.s.name,to:b.s.name,exit:a.end,entry:b.start});
 }
 return stages;
}
function buildTimeline(surfaces,gapDuration,clips,random,hub,model,{startPhase,minDuration=0,meetings=new Map(),residentHome=null,identity=residentHome?.role,domain=surfaces}={}){
 let clock=0,perches=0;const portals=[];
 const speed=model.bodySpeed,rest=model.restTime;
 const index=new Map(surfaces.map(s=>[s.name,{...s,segments:[]}]));
 const plan=[...index.values()],walkPlan=surfaces.map(s=>index.get(s.name));
 const getSurface=s=>{if(!index.has(s.name)){const copy={...s,segments:[]};index.set(s.name,copy);plan.push(copy);}return index.get(s.name);};
 const agent=behavior(random,model,identity);
 const add=(s,clip,from,to,duration,loop=false,reverse=false)=>{
  if(duration<=0)return;
  s.segments.push({clip,from,to,at:clock,duration,loop,reverse});clock+=duration;
  agent.update(duration,clip,from.x!==to.x||from.y!==to.y);
 };
 const play=(s,clip,p,reverse=false)=>{
  add(s,clip,p,p,clips[clip].duration,false,reverse);
 };
 const lie=(s,p,duration)=>{
  play(s,'lie_down',p);
  add(s,'rest_prone',p,p,Math.max(clips.rest_prone.duration,duration),true);
  play(s,'rise_from_rest',p);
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
     add(s,'idle_belly',p,n.to,clips.idle_belly.duration);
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
    if(hub.has(s.name))lie(s,gaze,hub.get(s.name));
    for(const v of agent.choose(s,Infinity,model.groups,gaze)){
     const clip=typeof v==='string'?v:v.clip;
     play(s,clip,gaze,typeof v==='object'&&v.reverse);
    }
    if(!hub.has(s.name)&&agent.wantsRest(s))lie(s,gaze,agent.dwell(s));
    // Standing gestures already finish facing forward; native crawl-down
    // supplies the real frontal-to-side transition without a redundant spin.
    add(s,'crawl_down',gaze,n.to,clips.crawl_down.duration);
   }
  }
 };
 if(residentHome&&walkPlan.length>1){
  const s=index.get(residentHome.name),idle={...s.home,face:1};
  const restAtHome=()=>lie(s,idle,agent.dwell(s));
  play(s,'idle_belly',idle);
  const leg=(target,enter)=>{
   const g=s.geometry,side=target.entry.at>s.entry.at?1:-1;
   const x=side>0?s.w-g.inset:g.inset,fx=side>0?g.hi:g.lo,angle=side>0?-90:90;
   const floor=idle.y,wall=pose(x,floor-g.cut,angle,-1),outside=pose(x,s.h+g.radius,angle,-1);
   const edge=pose(fx,floor,0,-1),face=enter?-side:side;
   const inner=pose(fx,floor,0,face),center={...idle,face};
   if(enter){
    travel(s,outside,wall);visit(s,[{kind:'corner',from:wall,to:edge}]);
    if(edge.face!==inner.face)visit(s,[{kind:'corner',from:edge,to:inner}]);
    travel(s,inner,center);add(s,'crawl_up',center,idle,clips.crawl_up.duration);return outside;
   }
   add(s,'crawl_down',idle,center,clips.crawl_down.duration);travel(s,center,inner);
   if(inner.face!==edge.face)visit(s,[{kind:'corner',from:inner,to:edge}]);
   visit(s,[{kind:'corner',from:edge,to:wall}]);travel(s,wall,outside);return outside;
  };
  const visits=walkPlan.slice(1).map(v=>({s:v,...directedRoute(v,random()<.5,random,meetings.get(v.name),identity)}));
  const transfer=(a,b,exit,entry)=>{const duration=gapDuration(a.entry,b.entry);portals.push({from:a.name,to:b.name,exit,entry,at:clock,duration});agent.update(duration,'crawl',true);clock+=duration;};
  let previous=s,exit=leg(visits[0].s,false);
  for(const v of visits){transfer(previous,v.s,exit,v.start);visit(v.s,v.nodes);previous=v.s;exit=v.end;}
  const g=s.geometry,side=previous.entry.at>s.entry.at?1:-1;
  const entry=pose(side>0?s.w-g.inset:g.inset,s.h+g.radius,side>0?-90:90,-1);
  transfer(previous,s,exit,entry);leg(previous,true);restAtHome();
 }else if(plan.length===1&&plan[0].region){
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
    const seam=departed&&clock>=minDuration&&((current.x-idle.x)*(target.x-idle.x)<=0||idle.x===lo||idle.x===hi);
    walk(seam?idle:target);
    if(seam)break;
   }
   if(departed)add(s,'crawl_up',current,idle,clips.crawl_up.duration);
  }
  if(!departed)for(const v of agent.choose(s))play(s,typeof v==='string'?v:v.clip,idle,typeof v==='object'&&v.reverse);
  lie(s,idle,agent.dwell(s));
 }else{
  for(const {s,nodes,gap,portal} of circuit(walkPlan,gapDuration,random,model,meetings,identity)){
   visit(s,nodes);
   if(portal){portals.push({...portal,at:clock,duration:gap});agent.update(gap,'crawl',true);}
   clock+=gap;
  }
 }
 // Complete the route before reservations are built. Every added segment
 // is emitted by the original action and locomotion operators.
 const complete=total=>{
  let remaining=total-clock,added=0,excursions=0,extraVisits=0;
  if(remaining<=1e-7)return {duration:clock,perches,excursions,extraVisits,slack:0};
  const insert=(at,amount,except=null)=>{
   for(const s of plan)for(const v of s.segments)if(v!==except&&v.at>=at-1e-7)v.at+=amount;
   for(const p of portals)if(p!==except&&p.at>=at-1e-7)p.at+=amount;
   clock+=amount;remaining-=amount;added+=amount;
  };
  const isolated=(s,fn)=>{
   const saved=s.segments,now=clock,n=perches,state=agent.checkpoint();
   s.segments=[];clock=0;fn();
   const result={segments:s.segments,duration:clock,perches:perches-n,state:agent.checkpoint()};
   s.segments=saved;clock=now;perches=n;agent.restore(state);
   return result;
  };
  // Use the terminal off-canvas transfer to extend the open walk to a
  // new reachable habitat. Resident routes still return to home once.
  const visited=new Map(plan.map(s=>[s.name,Number(s.segments.length>0)]));
  const minimum=clips.crawl_up.duration+clips.crawl_down.duration+model.gaitPeriod;
  while(portals.length&&remaining>minimum){
   const portal=portals.at(-1),from=index.get(portal.from),to=index.get(portal.to);
   const pool=domain.filter(s=>s.name!==portal.from&&s.name!==portal.to&&!s.home);
   if(!pool.length)break;
   const feasible=[];
   for(const s of pool){
    const r=directedRoute(s,true,()=>.5);
    const lower=r.nodes.reduce((n,v)=>n+(v.kind==='move'?Math.hypot(v.to.x-v.from.x,v.to.y-v.from.y)/(s.size*speed):v.kind==='corner'?Math.min(model.turnTime,clips.crawl_up.duration+clips.crawl_down.duration+clips.idle_belly.duration):clips.crawl_up.duration+clips.crawl_down.duration),0);
    const gap=gapDuration(from.entry,s.entry)+gapDuration(s.entry,to.entry)-portal.duration;
    if(lower+gap<=remaining+1e-7)feasible.push({s,weight:interest(s,from,model.activity)/((1+(visited.get(s.name)||0))*(1+lower/model.restTime)),gap});
   }
   if(!feasible.length)break;
   let chosen=null;
   while(feasible.length){
    const candidate=weightedChoice(feasible,x=>x.weight,random);
    feasible.splice(feasible.indexOf(candidate),1);
    const s=getSurface(candidate.s),r=directedRoute(s,random()<.5,random,meetings.get(s.name),identity);
    const result=isolated(s,()=>visit(s,r.nodes));
    const firstGap=gapDuration(from.entry,s.entry),lastGap=gapDuration(s.entry,to.entry);
    const cost=firstGap+result.duration+lastGap-portal.duration;
    if(cost<=1e-7||cost>remaining+1e-7)continue;
    chosen={s,r,result,firstGap,lastGap,cost};break;
   }
   if(!chosen)break;
   const {s,r,result,firstGap,lastGap,cost}=chosen,at=portal.at;
   insert(at+portal.duration,cost,portal);
   for(const v of result.segments)s.segments.push({...v,at:at+firstGap+v.at});
   portals.pop();portals.push({from:from.name,to:s.name,exit:portal.exit,entry:r.start,at,duration:firstGap},{from:s.name,to:to.name,exit:r.end,entry:portal.entry,at:at+firstGap+result.duration,duration:lastGap});
   agent.restore(result.state);perches+=result.perches;visited.set(s.name,(visited.get(s.name)||0)+1);extraVisits++;
  }
  // Use a complete closed local excursion in remaining time, with
  // distance derived continuously from the free rail and time budget.
  const slots=plan.flatMap(s=>s.segments.filter(v=>v.clip==='rest_prone'&&v.from.angle===0&&v.from.x===v.to.x&&v.from.y===v.to.y&&v.from.face===v.to.face).map(v=>({s,v})));
  const overhead=clips.rise_from_rest.duration+2*clips.crawl_down.duration+2*clips.crawl_up.duration+clips.lie_down.duration;
  const options=slots.map(({s,v})=>{const p=v.from,g=s.geometry,lo=g.lo+g.halfWidth,hi=g.hi-g.halfWidth;return {s,v,lo,hi,range:Math.max(p.x-lo,hi-p.x),used:0};}).filter(x=>x.range>=x.s.size);
  while(remaining>overhead+1e-7){
   const candidates=options.filter(x=>remaining>=overhead+2*x.s.size/(x.s.size*speed));
   if(!candidates.length)break;
   const opt=weightedChoice(candidates,x=>(x.s.name===residentHome?.name&&options.some(y=>y.s.name!==residentHome?.name)?0:1)*x.range/(1+x.used),random);
   if(!opt)break;
   const {s,v,lo,hi}=opt,p=v.from;
   const dirs=[{face:-1,reach:p.x-lo},{face:1,reach:hi-p.x}].filter(d=>d.reach>=s.size);
   const dir=weightedChoice(dirs,d=>d.reach,random),maxDist=Math.min(dir.reach,(remaining-overhead)*s.size*speed/2);
   const dist=maxDist,face=dir.face,origin={...p,face},end=pose(p.x+face*dist,p.y,0,face),back=reversePose(end);
   const result=isolated(s,()=>{
    play(s,'rise_from_rest',p);
    add(s,'crawl_down',p,origin,clips.crawl_down.duration);
    travel(s,origin,end);
    play(s,'crawl_up',end);
    for(const a of agent.choose(s,Math.max(0,remaining-overhead-2*dist/(s.size*speed))))play(s,typeof a==='string'?a:a.clip,end,typeof a==='object'&&a.reverse);
    add(s,'crawl_down',end,back,clips.crawl_down.duration);
    travel(s,back,{...p,face:-face});
    add(s,'crawl_up',{...p,face:-face},p,clips.crawl_up.duration);
    play(s,'lie_down',p);
   });
   if(result.duration>remaining+1e-6)break;
   const at=v.at+v.duration;
   insert(at,result.duration,v);
   for(const segment of result.segments)s.segments.push({...segment,at:at+segment.at});
   // The following excursion begins at the last completed prone frame.
   agent.restore(result.state);opt.v=s.segments.at(-1);opt.used++;excursions++;perches+=result.perches+1;
  }
  // A residual smaller than a feasible excursion may hold a prone pose.
  // Explorers can instead remain in their existing off-canvas transfer.
  const residual=Math.max(0,remaining);
  if(residual>1e-7){
   const slot=slots.find(x=>x.s.name!==residentHome?.name)??slots[0];
   if(slot){const {v}=slot;insert(v.at+v.duration,residual,v);v.duration+=residual;v.loop=true;}
   else if(portals.length){const p=portals.at(-1);p.duration+=residual;clock+=residual;remaining=0;}
   else throw Error('No legal terminal pose or portal');
  }
  for(const s of plan)s.segments.sort((a,b)=>a.at-b.at);
  return {duration:total,perches,excursions,extraVisits,slack:residual};
 };
 return {plan,duration:clock,perches,speed,rest,startPhase,portals,home:residentHome?.name??null,role:residentHome?.role??null,complete};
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
function sampledRun(runs,j,c,motion){
 const v=runs[j],seq=c.sequence;
 let sequence,count;
 if(v.loop&&!v.reverse){
  const phase=loopPhase(runs,j,c,motion),{start,lo,n}=phase;
  count=n===1?1:phase.count;
  sequence=Array.from({length:Math.min(n,count)},(_,i)=>seq[lo+(start-lo+i)%n]);
 }else{
  sequence=v.reverse?seq.toReversed():seq;
  count=sequence.length;
 }
 return {at:v.at,duration:v.duration,...sampleAction(sequence,count,v.duration,c,motion.clips[v.clip]),j};
}
const footageCache=new WeakMap();
function footage(segments,manifest,motion){
 if(!footageCache.has(segments)){
  const runs=clipRuns(segments),actions=runs.map((v,j)=>sampledRun(runs,j,manifest.clips[v.clip],motion));
  footageCache.set(segments,{runs,actions});
 }
 return footageCache.get(segments);
}
function clipTracks(runs,indices,name,facing,total,selected,actor,actorMotion,delivery){
 const coordinate=i=>{const index=delivery.index?.[i]??i;return (delivery.x-(index%delivery.columns)*delivery.w)+' '+(delivery.y-Math.floor(index/delivery.columns)*delivery.h);};
 const actions=[],visible=[];
 for(const j of indices){
  const v=runs[j];visible.push([v.at,'inline'],[v.at+v.duration,'none']);
  actions.push(selected[j]);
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
 const ref='#naiwa-atlas-'+delivery.file.replace(/\.webp$/,'');
 const use='<use href="'+ref+'" xlink:href="'+ref+'" transform="translate('+coordinate(index)+')">'+texture+'</use>';
 // A one-cell atlas is already exactly the native frame rectangle;
 // there is nothing outside it to clip. Avoid a nested SVG viewport.
 const frame=delivery.columns*delivery.rows===1?use:frameViewport(delivery,use);
 return '<g'+(shared?'':' display="'+initialDisplay+'"')+' transform="scale('+facing+' 1)">'+
  (shared?'':display)+frame+'</g>';
}

const actorClips=actors=>[...new Set(actors.flatMap(a=>[...a.segments.map(v=>v.clip),...(a.anchored?['idle_belly']:[])]))];
// The animation program depends on the physical scale and actual segments,
 // not on the artwork or appearance. Compile it once for equivalent views.
function compileActorProgram(size,actors,duration,manifest,motion,wardrobe){
 const scale=size/manifest.unit;
 const body=actors.map(a=>{
  const {runs,actions}=footage(a.segments,manifest,motion),m=motionTracks(a.segments,duration),used=new Map();
  for(const [j,v] of runs.entries()){
   const facing=visualFacing(v),delivery=wardrobe[a.attire??a.role??'native']?.[v.clip]??manifest.clips[v.clip],key=delivery.file+'|'+facing;
   if(!used.has(key))used.set(key,{name:v.clip,facing,delivery,indices:[]});
   used.get(key).indices.push(j);
  }
  const actor='<g data-naiwa-actor="'+a.id+'"'+(a.role?' data-naiwa-role="'+a.role+'"':'')+(a.attire?' data-naiwa-attire="'+a.attire+'"':'')+(a.anchored?' data-naiwa-anchored="true"':'')+' display="'+m.initial+'">'+m.display+
   '<g transform="translate('+m.p+')">'+m.translate+
   '<g transform="rotate('+m.r+')">'+m.rotate+
   '<g transform="scale('+scale+')"><ellipse cx="0" cy="0" rx="'+(manifest.clips.idle_belly.w*.42)+'" ry="'+fmt(manifest.clips.crawl.h*.065)+'" fill="#000" opacity="NAIWA_SHADOW"/>'+
   [...used.values()].map(({name,facing,delivery,indices})=>clipTracks(runs,indices,name,facing,duration,actions,a,m,delivery)).join('')+
   '</g></g></g></g>';
  return actor.replace(/<(animate(?:Transform)?)\b(?![^>]*\bbegin=)/g,'<$1 begin="-'+sec(a.phase)+'s"');
 }).join('');
 // Reduced-motion readers see the resident at its authored initial anchor.
 const anchored=actors.find(a=>a.anchored);
 let still='';
 if(anchored){
  const c=wardrobe[anchored.role]?.idle_belly??manifest.clips.idle_belly,p=anchored.segments[0].from,i=c.index?.[manifest.clips.idle_belly.sequence[0]]??manifest.clips.idle_belly.sequence[0];
  still=frameViewport(c,'<use href="#naiwa-atlas-'+c.file.replace(/\.webp$/,'')+'" xlink:href="#naiwa-atlas-'+c.file.replace(/\.webp$/,'')+'" x="'+(c.x-(i%c.columns)*c.w)+'" y="'+(c.y-Math.floor(i/c.columns)*c.h)+'"/>',' class="naiwa-still" transform="translate('+fmt(p.x)+' '+fmt(p.y)+') scale('+scale+')"');
 }
 return {body,still};
}
async function overlay(svg,s,actors,duration,manifest,atlas,theme,motion,programs,wardrobe,persistTexture){
 const key=JSON.stringify([s.size,duration,actors,Object.entries(wardrobe).map(([role,clips])=>[role,Object.entries(clips).map(([name,c])=>[name,c?.file??null])])]);
 if(!programs.has(key))programs.set(key,compileActorProgram(s.size,actors,duration,manifest,motion,wardrobe));
 const {body,still}=programs.get(key);
 const textures=new Map();
 for(const a of actors)for(const n of actorClips([a])){
  const c=wardrobe[a.attire??a.role??'native']?.[n]??manifest.clips[n];textures.set(c.file,c);
 }
 const images=await Promise.all([...textures].map(async ([file,c])=>'<image id="naiwa-atlas-'+file.replace(/\.webp$/,'')+'" width="'+(c.columns*c.w)+'" height="'+(c.rows*c.h)+'" href="'+(c.texture??await persistTexture(c.uri??await atlas(file)))+'"/>'));
 const defs='<defs>'+images.join('')+'</defs>';
 const painted=body.replaceAll('opacity="NAIWA_SHADOW"','opacity="'+(theme==='dark'?'.23':'.12')+'"');
 return svg.replace(/<\/svg>\s*$/,defs+'<style>.naiwa-still{display:none}@media(prefers-reduced-motion:reduce){.naiwa-world{display:none}.naiwa-still{display:inline}}</style><g class="naiwa-world" data-naiwa-world="11" aria-hidden="true">'+painted+'</g>'+still+'</svg>\n');
}
const wardrobeEncoder=new URL('./build-naiwa-wardrobe.py',import.meta.url);
function prepareWardrobe(root,demand){
 const request=Object.fromEntries(demand);
 return new Promise((resolve,reject)=>{
  const child=spawn(process.env.PROFILE_PYTHON||'python',[fileURLToPath(wardrobeEncoder),root],{stdio:['pipe','pipe','pipe']});
  const stdout=[],stderr=[];
  child.stdout.on('data',data=>stdout.push(data));child.stderr.on('data',data=>stderr.push(data));
  child.once('error',reject);child.stdin.on('error',reject);
  child.once('close',code=>{
   if(code!==0){reject(Error('Naiwa wardrobe compilation failed: '+Buffer.concat(stderr).toString()));return;}
   try{resolve(JSON.parse(Buffer.concat(stdout).toString()));}catch(error){reject(error);}
  });
  child.stdin.end(JSON.stringify(request));
 });
}
function collectWardrobe(actors,manifest,motion,demand,palettes,pixelNeed,group){
 const groups=new Map();
 for(const actor of actors){
  const role=actor.attire??actor.role??'native';
  if(!groups.has(role))groups.set(role,new Map());
  const sources=groups.get(role),{runs,actions}=footage(actor.segments,manifest,motion);
  const add=(name,frames)=>{
   const source=manifest.clips[name].source??name;
   if(!sources.has(source))sources.set(source,{names:new Set(),frames:new Set()});
   const entry=sources.get(source);entry.names.add(name);
   for(const frame of frames)entry.frames.add(frame);
  };
  for(const [j,v] of runs.entries())add(v.clip,actions[j].sequence);
  if(actor.anchored)add('idle_belly',manifest.clips.idle_belly.sequence);
 }
 const links={};
 for(const [role,sources] of groups){
  for(const [name,{names,frames}] of sources){
   const palette=palettes[role]??null,id=hash(JSON.stringify([group,role,name,pixelNeed,palette])).slice(0,24);
   // The semantic delivery group owns the union of all requested native
   // frames. Neither the theme nor an individual surface owns an encoder.
   if(!demand.has(id))demand.set(id,{role,name,indices:new Set(),pixelNeed,palette});
   const request=demand.get(id);for(const frame of frames)request.indices.add(frame);
   for(const alias of names)(links[role]??={})[alias]=id;
  }
 }
 return links;
}
function resolveWardrobe(links,delivery){
 return Object.fromEntries(Object.entries(links).map(([role,clips])=>[role,Object.fromEntries(Object.entries(clips).map(([name,id])=>[name,delivery[id]]))]));
}
export async function compileNaiwaWorld(ROOT,pages,jobs,assets,baseSignature,naiwaSignature){
 const manifest=JSON.parse(await fs.readFile(path.join(ROOT,'assets/naiwa/manifest.json'),'utf8'));
 const motion=JSON.parse(await fs.readFile(path.join(ROOT,'assets/naiwa/motion.json'),'utf8'));
 for(const c of Object.values(motion.clips))if(typeof c.features==='string'){
  const b=Buffer.from(c.features,'base64'),stride=motion.featureSize/2;
  c.features=Array.from({length:b.length/stride},(_,i)=>Uint8Array.from({length:motion.featureSize},(_,j)=>j%2?b[i*stride+(j>>1)]&15:b[i*stride+(j>>1)]>>4));
 }
 // Select a low, elongated and settled native silhouette, not merely a low centroid.
 const down=manifest.clips.crawl_down,desc=motion.clips.crawl_down,side=Math.sqrt(motion.featureSize/2);
 let deepest=Infinity,settled=0;const heights=[];
 for(const [i,feature] of desc.features.entries()){
  let left=side,right=-1,top=side,bottom=-1;
  for(let y=0;y<side;y++)for(let x=0;x<side;x++)if(feature[y*side+x]){
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  let mass=0,head=0;
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
   const a=feature[y*side+x]*((x-left)/Math.max(1,right-left))**3;
   mass+=a;head+=a*(bottom-y);
  }
  const shape=(bottom-top+1+head/Math.max(Number.EPSILON,mass))/(right-left+1);
  const change=(featureDistance(feature,desc.features[Math.max(0,i-1)])+featureDistance(feature,desc.features[Math.min(desc.features.length-1,i+1)]))/(2*feature.length);
  const score=shape+change;heights.push(shape);
  if(score<deepest){deepest=score;settled=i;}
 }
 const derive=(name,order)=>{
  const sequence=order.map(i=>down.sequence[i]);
  manifest.clips[name]={...down,source:'crawl_down',sequence,frames:sequence.length,unique:new Set(sequence).size};
  motion.clips[name]={features:order.map(i=>desc.features[i]),knots:order.map((_,i)=>i),frames:order.length};
 };
 const descent=Array.from({length:settled+1},(_,i)=>i);
 derive('lie_down',descent);derive('rest_prone',[settled]);derive('rise_from_rest',[...descent].reverse());
 // Strongest native change within the contiguous low-pose band.
 // The symmetric path begins and ends at the exact prone source frame.
 const threshold=Math.max(heights[settled],median(heights));let lo=settled,hi=settled;
 while(lo>0&&heights[lo-1]<=threshold)lo--;
 while(hi+1<heights.length&&heights[hi+1]<=threshold)hi++;
 let endpoint=settled,difference=0;
 for(let i=lo;i<=hi;i++){
  const d=featureDistance(desc.features[settled],desc.features[i]);
  if(d>difference){difference=d;endpoint=i;}
 }
 const outward=Array.from({length:Math.abs(endpoint-settled)+1},(_,i)=>settled+i*Math.sign(endpoint-settled));
 derive('prone_stir',[...outward,...outward.slice(0,-1).reverse()]);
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
 const dynamics={...policy,bodySpeed:model.bodySpeed,turnTime:model.turnTime,restTime:model.restTime,gaitPeriod:model.gaitPeriod,proneSourceFrame:down.sequence[settled]};
 const [motionHash,appearanceHash]=await Promise.all([assets.sourceHash('assets/naiwa/motion.json'),assets.sourceHash('assets/naiwa/appearance.json')]);
 // Only cache misses request encoded texture data, with shared in-flight reads.
 const atlasReads=new Map(),programs=new Map(),wardrobeDemand=new Map(),activeWardrobeDemand=new Map(),textureFiles=new Map(),deliveryGroups=new Map();
 let wardrobePromise;
 const wardrobe=()=>wardrobePromise??=cachedWardrobe();
 const atlas=file=>{
  if(!atlasReads.has(file))atlasReads.set(file,fs.readFile(path.join(ROOT,'assets/naiwa',file)).then(data=>'data:image/webp;base64,'+data.toString('base64')));
  return atlasReads.get(file);
 };
 // Cache a compact intermediate surface and its content-addressed raster.
 // The public delivery compiler embeds the bytes once per document.
 const persistTexture=uri=>{
  const name='naiwa-texture-'+hash(uri)+'.webp';
  if(!textureFiles.has(name))textureFiles.set(name,assets.write(path.join(ROOT,'assets','atelier',name),Buffer.from(uri.slice(uri.indexOf(',')+1),'base64')).then(()=>name));
  return textureFiles.get(name);
 };
 // A texture is owned by its encoder recipe, not its destination surface.
 // Persistent metadata references the existing content-addressed rasters.
 const textureSources=[...new Set(Object.values(manifest.clips).map(c=>c.file))].sort();
 const textureSignature=hash(JSON.stringify(await Promise.all([
  assets.sourceHash('scripts/build-naiwa-wardrobe.py'),
  assets.sourceHash('assets/naiwa/manifest.json'),
  assets.sourceHash('assets/naiwa/appearance.json'),
  ...textureSources.map(file=>assets.sourceHash('assets/naiwa/'+file))
 ])));
 const recipe=request=>hash(JSON.stringify([textureSignature,request]));
 async function cachedWardrobe(){
  const cacheFile='data/profile/wardrobe-cache.json';
  const [previous,files]=await Promise.all([
   fs.readFile(path.join(ROOT,cacheFile),'utf8').then(JSON.parse,error=>{if(error.code==='ENOENT')return {};throw error;}),
   fs.readdir(path.join(ROOT,'assets','atelier')).then(v=>new Set(v))
  ]);
  const ready=new Map(),pending=new Map(),live=new Set();
  for(const request of wardrobeDemand.values())live.add(recipe(request));
  for(const key of live)if(Object.hasOwn(previous,key)&&(previous[key]===null||files.has(previous[key].texture)))ready.set(key,previous[key]);
  const active=new Map([...activeWardrobeDemand].map(([id,request])=>[id,recipe(request)]));
  for(const [id,key] of active)if(!ready.has(key))pending.set(key,activeWardrobeDemand.get(id));
  if(pending.size){
   const encoded=await prepareWardrobe(ROOT,pending);
   await Promise.all(Object.entries(encoded).map(async ([key,value])=>{
    if(value===null){ready.set(key,null);return;}
    const {uri,...metadata}=value;
    ready.set(key,{...metadata,texture:await persistTexture(uri)});
   }));
  }
  await assets.write(path.join(ROOT,cacheFile),JSON.stringify(Object.fromEntries([...ready].sort(([a],[b])=>a.localeCompare(b))))+'\n');
  const unique=new Set(active.values()).size;
  console.log(JSON.stringify({wardrobeRequests:active.size,uniqueRecipes:unique,encoded:pending.size,reused:unique-pending.size}));
  return Object.fromEntries([...active].map(([id,key])=>[id,ready.get(key)]));
 }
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
 model.activity=activityContext(snapshot);
 model.activity.visitor=summarizeTraces(await readTraces(ROOT),model.activity.asOf);
 const previousWorld=await fs.readFile(path.join(ROOT,'data/profile/naiwa-world.json'),'utf8').then(JSON.parse,error=>{if(error.code==='ENOENT')return {worlds:[]};throw error;});
 const priorWorld=previousWorld.worlds[0];
 const sharedMemory=priorMemory(priorWorld?.memory,model.activity);
 const priorResourceHistory=priorWorld?.resourceHistory;
 const revision=hash(JSON.stringify([model.activity,baseSignature,naiwaSignature,pages[0][1]]));
 const sharedStock=resourceStock(priorWorld?.resourceStock,model.activity.asOf,model.activity.visitor.giftSources,revision);
 let authority=null;
 dynamics.activity=model.activity;dynamics.activityScale=model.activityScale;
 for(const [file,markup] of pages){
  const identity=snapshot.identity.login;
  const {entries,candidates,eligible}=visibleSurfaces(markup,byName,JSON.stringify([identity,file])),replacements=new Map();
  const gapDuration=documentDistances(markup,entries,model.turnTime),colonyCache=new Map();
  const nodeId=e=>hash(file+'|'+e.at+'|'+(e.sourceAt??e.markup)).slice(0,20);
  // Document adjacency connects every candidate, including dormant
  // projections. The portal relation is complete and implicit (O(V)).
  const graph={nodes:candidates.map(e=>({id:nodeId(e),depth:e.depth,transport:e.transport,territory:e.territory,region:e.scope,label:e.label??e.markup?.match(/\balt="([^"]+)"/)?.[1]??null,active:entries.includes(e)})),adjacency:candidates.slice(1).map((e,i)=>[nodeId(candidates[i]),nodeId(e)]),portalRelation:'any-to-any'};
  for(const viewport of viewports)for(const theme of appearance){
   const projectedSurfaces=await Promise.all(entries.map(async entry=>{
    const v=entry.variants?.find(v=>v.viewport===viewport&&v.theme===theme);
    const original=v?await base(v.name):null;
    const {svg,w,h,size,ledge,home:chapterHome}=projectSurface(entry,original,viewport,envelope,manifest.unit,theme);
    const name=entry.transport==='full'&&entry.variants.every(x=>entry.variants.filter(y=>y.name===x.name).length===1)?v.name:projectedName(entry,file,viewport,theme,[w,h,size,ledge]);
    const anchor=svg.match(/data-naiwa-home-x="([^"]+)" data-naiwa-home-y="([^"]+)"/);
    const home=chapterHome??(anchor?pose(Number(anchor[1]),Number(anchor[2]),0,1):null);
    const role=entry.chapter?.id??(anchor?'cosmos':null);
    return {entry,name,viewport,theme,svg,w,h,size,ledge,home,role,territory:entry.territory,scope:entry.scope,activity:surfaceActivity(entry,markup,model.activity,byName),input:v?byName.get(v.name).input:hash(svg),geometry:habitatGeometry(svg,w,h,size,envelope,manifest.unit,ledge)};
   }));
   inheritedLayoutSlots(previousWorld.worlds.find(w=>w.file===file&&w.viewport===viewport&&w.theme===theme),projectedSurfaces,viewport,theme);
   const surfaces=projectedSurfaces.filter(s=>s.layoutSlot);
   const canonical=authority===null,reference=file===pages[0][0]&&viewport===viewports[0];
   const stock=reference?sharedStock:authority.resourceStock.next;
   placeResources(surfaces,model.activity.visitor.inventory,priorResourceHistory,model.activity.asOf,model.activity.visitor.giftSources,stock);
   const seed=JSON.stringify([identity,viewport,file,model.activity.asOf,surfaces.map(s=>[s.w,s.h])]);
   // Planning observes only registered geometry and the seed. Appearance
   // is applied after scheduling, so equivalent theme variants share one
   // colony computation without sharing their SVG image clocks.
   const planKey=JSON.stringify([seed,reference?'authority':authority.explorers,surfaces.map(s=>[s.entry.at,s.entry.end,s.entry.depth,s.w,s.h,s.size,s.ledge,s.home,s.scope,s.geometry,s.activity,s.resources])]);
   let colony=colonyCache.get(planKey);
   if(!colony){
   const random=randomStream(seed),localDemography=population(surfaces,random),homes=surfaces.filter(s=>s.home);
   const demography=reference?localDemography:{...localDemography,count:authority.members.length,explorers:authority.explorers.length,resident:homes.length},target=demography.count;
   const meetingSites=new Map(surfaces.map(s=>[s.name,gatheringSites(s,model.socialReach*s.size)]).filter(([,sites])=>sites));
   const hubCandidates=surfaces.filter(s=>meetingSites.has(s.name));
   const hub=new Map(),count=demography.explorers;
   // Balance work in global randomized order, not in fixed geographical
   // partitions. Each route can cross any portal. One coverage assignment
   // plus a sampled shared visit gives O(V+N) route incidences.
   const cost=s=>{
    const nodes=directedRoute(s,true,()=>.5).nodes;
    return nodes.reduce((sum,n)=>sum+(n.kind==='move'?Math.hypot(n.to.x-n.from.x,n.to.y-n.from.y)/(s.size*model.bodySpeed):n.kind==='perch'?manifest.clips.crawl_up.duration+manifest.clips.crawl_down.duration+model.restTime:model.turnTime),0);
   };
   const work=new Map(surfaces.map(s=>[s,cost(s)]));
   const loads=Array(count).fill(0),sets=Array.from({length:count},()=>new Set());
   // Guarantee primary-panel coverage. Optional habitats enter a weighted
   // without-replacement race against the source-derived exploration time,
   // not a hard count quota. All remain eligible for shared/local visits.
   const memory=sharedMemory;
   model.dispositions=learnedDispositions(memory.baseline.traits);model.priorTraits=memory.baseline.traits;model.priorActions=memory.baseline.actions;
   model.colonyActions=new Map();for(const counts of Object.values(model.priorActions))for(const [clip,n] of Object.entries(counts))model.colonyActions.set(clip,(model.colonyActions.get(clip)||0)+n);
   const disposition=id=>model.dispositions.get(id)??model.dispositions.get(null);
   const primary=surfaces.filter(s=>s.entry.primary&&!s.home);
   const optional=surfaces.filter(s=>!s.entry.primary&&!s.home);
   const accumulated=s=>Object.values(memory.baseline.visits).reduce((sum,visits)=>sum+exposure(visits,s),0);
   const weighted=optional.map(s=>({s,priority:-Math.log(Math.max(Number.MIN_VALUE,random()))*(1+accumulated(s))*(work.get(s)+model.restTime)/interest(s,null,model.activity)})).sort((a,b)=>a.priority-b.priority);
   const horizonWork=primary.reduce((sum,s)=>sum+work.get(s),0)+count*(model.socialDwell+model.restTime);
   const selected=[...primary];let optionalWork=0;
   for(const {s} of weighted){const cost=(work.get(s)+model.restTime)/visibilityPrior(s);if(optionalWork+cost>horizonWork)continue;selected.push(s);optionalWork+=cost;}
   // Balance actual coverage work; the assignment is not a territory.
   for(const surface of shuffle(selected,random).sort((a,b)=>work.get(b)-work.get(a))){
    if(!count)break;
    let best=0;for(let i=1;i<count;i++)if(loads[i]<loads[best])best=i;
    sets[best].add(surface);loads[best]+=work.get(surface);
   }
   const identities=explorerIdentities(sets,model.activity,reference?memory.baseline.visits:authority.memory.next.visits,reference?null:authority.explorers),visitsFor=id=>memory.baseline.visits[id];
   const visited=new Map(homes.map(s=>[s,1])),social=new Set(hubCandidates);
   // Sequential sampling, rather than the exponential partition over
   // coverage permutations. Assignment is a coverage fallback, not a territory.
   const order=(items,stream,actor)=>{
    const remaining=new Set(items),route=[];
    while(remaining.size){
     const previous=route.at(-1);
     const next=weightedChoice([...remaining],v=>interest(v,previous,model.activity)*(previous?Math.exp(-gapDuration(previous.entry,v.entry)/model.restTime):1)/(1+exposure(visitsFor(actor),v))**disposition(actor).curiosity,stream);
     route.push(next);remaining.delete(next);
    }
    return route;
   };
   // Shared memory-conditioned exploration kernel; route duration is
   // bounded by the source-derived coverage horizon and actual transit cost.
   const explore=(domain,start,stream,horizon,actor)=>{
    const visits=new Map([[start,1]]),walk=[];let previous=start,elapsed=0;
    // Home is excluded from the exploration pool until terminal return.
    while(domain.length){
     const options=domain.filter(s=>s!==previous);
     if(!options.length)break;
     // Home is a terminal boundary, not an attractive waypoint.
     const next=weightedChoice(options,s=>interest(s,previous,model.activity)*Math.exp(-gapDuration(previous.entry,s.entry)/model.restTime)/(1+(visits.get(s)||0)+exposure(visitsFor(actor),s))**disposition(actor).curiosity,stream);
     if(!next)break;
     const cost=work.get(next)+gapDuration(previous.entry,next.entry)+model.socialDwell;
     if(walk.length&&elapsed+cost>horizon)break;
     walk.push(next);visits.set(next,(visits.get(next)||0)+1);elapsed+=cost;previous=next;
    }
    return walk;
   };
   // Variable-length maximum-entropy exploration with an explicit stop
   // action. Each extra visit competes against the accumulated work of
   // the actor's exploration route; no fixed number of shared destinations.
   const socialActions=model.graph.social.get('rest_prone');
   const interactionTime=model.socialDwell;
   const primaries=sets.map((set,id)=>{
    const stream=randomStream(seed+'|'+id);
    return {id,actor:identities[id],set,stream,primary:order(set,stream,identities[id])};
   });
   const options=(walk,pool,workload,history,actor)=>{
    const candidates=[];
    for(const candidate of pool){
     const costs=Array.from({length:walk.length+1},(_,i)=>{
      const u=walk[i-1],v=walk[i];
      return (u?gapDuration(u.entry,candidate.entry):0)+(v?gapDuration(candidate.entry,v.entry):0)-(u&&v?gapDuration(u.entry,v.entry):0)+work.get(candidate)+interactionTime;
     });
     if(!costs.length)continue;
     const min=Math.min(...costs),potential=Math.log1p(socialActions.length);
     const related=walk.reduce((sum,s)=>sum+affinity(s,candidate,model.activity),0)/Math.max(1,walk.length);
     const weight=potential*visibilityPrior(candidate)*Math.exp(candidate.activity.sharedRank-.5+candidate.activity.rank-.5+related+disposition(actor).social-min/(interactionTime+model.restTime+workload/Math.max(1,walk.length)))/(history.get(candidate)*(1+exposure(visitsFor(actor),candidate))**disposition(actor).curiosity);
     candidates.push({candidate,costs,min,weight});
    }
    return {candidates,stop:{weight:workload/(interactionTime+model.restTime)}};
   };
   // For a repeating static world, condition the exploration distribution
   // on at least one shared visit when positive opportunities exist.
   // Compute the exact first-event mass under the original stop policy.
   const prefix=new Map(visited),firstEvents=[];let survival=1;
   for(const {id,actor,set,primary} of primaries){
    const pool=[...prefix.keys()].filter(s=>social.has(s)&&!set.has(s));
    const {candidates,stop}=options(primary,pool,loads[id],prefix,actor);
    const weight=candidates.reduce((sum,c)=>sum+c.weight,0),mass=weight/(weight+stop.weight);
    if(weight>0)firstEvents.push({id,weight:survival*mass});
    survival*=1-mass;
    for(const s of set)prefix.set(s,(prefix.get(s)||0)+1);
   }
   const first=weightedChoice(firstEvents,e=>e.weight,random)?.id;
   const walks=primaries.map(({id,actor,set,stream,primary})=>{
    const walk=[...primary],pool=new Set([...visited.keys()].filter(s=>social.has(s)&&!set.has(s)));
    let workload=loads[id],mustShare=id===first;
    while(pool.size&&(first===undefined||id>=first)){
     const {candidates,stop}=options(walk,pool,workload,visited,actor);
     const chosen=weightedChoice(mustShare?candidates:[...candidates,stop],c=>c.weight,stream);
     if(!chosen||chosen===stop)break;
     const {candidate,costs,min}=chosen;
     const k=weightedChoice(costs.map((cost,index)=>({cost,index})),v=>Math.exp(-(v.cost-min)/interactionTime+affinity(walk[v.index-1],candidate,model.activity)+affinity(candidate,walk[v.index],model.activity)),stream).index;
     walk.splice(k,0,candidate);pool.delete(candidate);hub.set(candidate.name,undefined);
     workload+=costs[k];visited.set(candidate,visited.get(candidate)+1);mustShare=false;
    }
    for(const surface of set)visited.set(surface,(visited.get(surface)||0)+1);
    if(walk.length){
     const extra=explore(surfaces.filter(s=>!s.home),walk.at(-1),stream,model.restTime+workload/walk.length,actor);
     const next=extra[0];
     if(next&&stream()<model.restTime/(model.restTime+work.get(next)))walk.push(next);
    }
    return {id,actor,primary,walk};
   });
   // Finalize shared destinations before compiling either participant.
   // Sample a compatible native action pair at each occupied meeting site.
   // Its complete duration determines the shared rest reservation.
   const surfaceByName=new Map(surfaces.map(s=>[s.name,s]));
   for(const name of hub.keys()){
    const participants=Math.min(visited.get(surfaceByName.get(name)),meetingSites.get(name).length);
    const gestures=Array.from({length:participants},()=>weightedChoice(socialActions,g=>g.activity/g.duration,random));
    hub.set(name,gestures.reduce((sum,g)=>sum+g.duration,model.gaitPeriod));
   }
   const slotCounts=new Map();
   const routes=walks.map(({id,actor,primary,walk})=>{
    const meetings=new Map();
    for(const s of walk)if(hub.has(s.name)){
     const sites=meetingSites.get(s.name),count=slotCounts.get(s.name)||0;
     meetings.set(s.name,sites[count%sites.length]);slotCounts.set(s.name,count+1);
    }
    const base=buildTimeline(primary,gapDuration,manifest.clips,randomStream(seed+'|'+id+'|base'),hub,model,{meetings,identity:actor,domain:surfaces.filter(s=>!s.home)});
    const preferred=walk.length===primary.length?base:buildTimeline(walk,gapDuration,manifest.clips,randomStream(seed+'|'+id+'|visit'),hub,model,{meetings,identity:actor,domain:surfaces.filter(s=>!s.home)});
    // Infeasible routes are repaired rather than losing an explorer.
    // Each shorter open route uses its off-canvas seam for unused time.
    const repairs=function*(members,total){
     const load=new Map();
     for(const member of members)for(const [name,spans] of member.reservations){
      const duration=spans.reduce((sum,v)=>sum+(v.visible?v.visible[1]-v.visible[0]:0),0);
      load.set(name,(load.get(name)||0)+duration);
     }
     const local=[...primary].sort((a,b)=>(load.get(a.name)||0)-(load.get(b.name)||0));
     const others=surfaces.filter(s=>!s.home&&!primary.includes(s)).sort((a,b)=>(load.get(a.name)||0)-(load.get(b.name)||0));
     for(let n=local.length;n>0;n--){
      const route=buildTimeline(local.slice(0,n),gapDuration,manifest.clips,randomStream(seed+'|'+id+'|repair|'+n),new Map(),model,{identity:actor});
      if(route.duration<=total)yield {...route,offscreenSlack:true};
     }
     for(const surface of others){
      const route=buildTimeline([surface],gapDuration,manifest.clips,randomStream(seed+'|'+id+'|repair|'+surface.entry.at),new Map(),model,{identity:actor});
      if(route.duration<=total)yield {...route,offscreenSlack:true};
     }
    };
    return {...preferred,identity:actor,alternative:preferred===base?undefined:base,repairs};
   });
   const horizon=Math.max(manifest.clips.idle_special.duration+model.restTime,...routes.map(r=>Math.max(r.duration,r.alternative?.duration??0)));
   const residents=homes.map(home=>{
    const stream=randomStream(seed+'|resident|'+home.role),{geometry:g,home:spawn,w}=home;
    const domain=surfaces.filter(s=>s!==home&&!s.home&&s.scope===home.scope);
    const walk=explore(domain,home,stream,horizon,home.role);
    if(walk.length)return buildTimeline([home,...walk],gapDuration,manifest.clips,stream,hub,model,{startPhase:0,residentHome:home,domain});
    const localRegion={spawn,lo:Math.min(spawn.x,g.lo+g.halfWidth),hi:Math.max(spawn.x,g.hi-g.halfWidth)};
    return buildTimeline([{...home,region:localRegion}],gapDuration,manifest.clips,stream,hub,model,{startPhase:0,residentHome:home});
   });
   routes.unshift(...residents);
   const scheduled=scheduleColony(routes,manifest.clips,manifest.unit,random,{...dynamics,memory,advanceMemory:canonical,dispositions:model.dispositions,clipActivity:new Map([...model.stats].map(([name,v])=>[name,Math.min(1,v.activity/model.activityScale)])),surfaceSocial:new Map(surfaces.map(s=>[s.name,s.activity.sharedRank])),surfaceActivity:new Map(surfaces.map(s=>[s.name,s.activity.rank])),habitatKeys:new Map(surfaces.map(s=>[s.name,habitatKeys(s)]))},surfaces,model.graph.social);
   colony={...scheduled,names:surfaces.map(s=>s.name),demography,target,meetingSiteCount:meetingSites.size,gatheringCapacities:[...meetingSites.values()].map(s=>s.length),sharedDestinations:hub.size};
   colonyCache.set(planKey,colony);
   }
   const names=new Map(colony.names.map((name,i)=>[name,surfaces[i].name]));
   const rename=name=>names.get(name)??name;
   const {duration,socialSeconds,radius,distribution,demography,target,meetingSiteCount,gatheringCapacities,sharedDestinations}=colony;
   const members=colony.members.map(a=>({...a,start:rename(a.start),home:rename(a.home),plan:a.plan.map(p=>({name:rename(p.name),segments:p.segments})),portals:a.portals.map(p=>({...p,from:rename(p.from),to:rename(p.to)}))}));
   const encounters=colony.encounters.map(e=>({...e,surface:rename(e.surface)}));
   const reactions=colony.reactions.map(e=>({...e,surface:rename(e.surface)}));
   const resourceVisits=observeResources(surfaces,members);
   const attire=canonical?giftedWardrobe(members,priorResourceHistory,model.activity.asOf,model.activity.visitor.inventory,naiAppearance.wearables):authority.attire;
   const lifecycle=reference&&!canonical?{stock:authority.resourceStock,events:authority.actions.map(v=>({...v,surface:rename(v.surface)}))}:resourceLifecycle(surfaces,members,duration,stock,model.activity.asOf,model.activity.visitor.giftSources,canonical);
   if(canonical){
    const resourceHistory=resourceMemory(priorResourceHistory,model.activity.asOf,model.activity.visitor.giftSources,resourceVisits);
    authority={file,viewport,theme,members:members.map(m=>m.identity),explorers:members.filter(m=>!m.home).map(m=>m.identity),memory:colony.memory,learned:colony.learned,resourceHistory,resourceStock:{...lifecycle.stock,revision},actions:lifecycle.events,attire};
   }
   const all=[],actorsBySurface=new Map();
   for(const a of members)for(const p of a.plan){
    if(!p.segments.length)continue;
    if(!actorsBySurface.has(p.name))actorsBySurface.set(p.name,[]);
    actorsBySurface.get(p.name).push({id:a.id,phase:a.phase,anchored:a.startPhase!==undefined&&p.name===a.home,role:a.role,attire:attire.get(a.identity)?.role,segments:p.segments});
   }
   for(const s of surfaces){
    const actors=actorsBySurface.get(s.name)??[];
    if(!actors.length&&!s.resources?.length){
     if(s.entry.transport!=='full'){
      if(!replacements.has(s.entry))replacements.set(s.entry,[]);
      replacements.get(s.entry).push({name:s.name,viewport,theme});
      jobs.push({name:s.name,input:hash(s.svg),render:()=>s.svg});
     }
     continue;
    }
    for(const a of actors)all.push({file:s.name,actor:a.id,anchored:a.anchored,role:a.role,dimensions:[s.w,s.h],size:s.size,intervals:a.segments.map(v=>({clip:v.clip,at:precision(v.at),duration:precision(v.duration),from:v.from,to:v.to}))});
    const name=s.name.replace(/\.svg$/,'-naiwa.svg');
    if(!replacements.has(s.entry))replacements.set(s.entry,[]);
    replacements.get(s.entry).push({name,viewport,theme});
    const pixelNeed=policy.readingPixels[viewport]*naiAppearance.raster.devicePixelRatio/manifest.unit;
    // Keep first-paint hero independent. Preserve intrinsic dimensions
    // for native/inline slots; full-width images use fragment viewBoxes.
    const geometry=s.entry.transport==='full'?'responsive':s.w+'x'+s.h;
    // A reader selects one locale and viewport. Share the union of frames
    // across co-visible chapter surfaces rather than duplicating it for
    // each chapter. The first-paint hero and collapsed content retain
    // their own delivery boundary. Native slots keep exact dimensions.
    const region=s.role==='cosmos'?'hero':s.entry.depth?'folded':s.scope==='preface'?'preface':'body';
    const group=JSON.stringify([file,viewport,region,geometry]);
    deliveryGroups.set(name,{group,intrinsic:geometry!=='responsive'});
    const textureLinks=collectWardrobe(actors,manifest,motion,wardrobeDemand,model.activity.palettes,pixelNeed,group);
    const demandIds=[...new Set(Object.values(textureLinks).flatMap(clips=>Object.values(clips)))].sort();
    const used=actorClips(actors);
    jobs.push({name,signature:naiwaSignature,textureDemand:demandIds,input:hash(JSON.stringify([hash(s.svg),manifest.unit,motionHash,appearanceHash,textureSignature,used.map(n=>[n,manifest.clips[n]]),actors,duration,textureLinks,s.resources,lifecycle.events.filter(v=>v.surface===s.name)])),prepare:()=>{for(const clips of Object.values(textureLinks))for(const id of Object.values(clips))activeWardrobeDemand.set(id,wardrobeDemand.get(id));},render:async()=>{const authored=s.resources?.length?s.svg.replace(/<\/svg>\s*$/,resourceLayer(s,theme,lifecycle.events,duration,track)+'</svg>\n'):s.svg;return actors.length?overlay(authored,s,actors,duration,manifest,atlas,theme,motion,programs,Object.keys(textureLinks).length?resolveWardrobe(textureLinks,await wardrobe()):{},persistTexture):authored;}});
   }
   const activeNodes=new Set(surfaces.map(s=>nodeId(s.entry)));
   worlds.push({file,viewport,theme,...(canonical?{resourceStock:authority.resourceStock,resourceHistory:authority.resourceHistory,memory:authority.memory}:{}),resourceActions:lifecycle.events,giftedWardrobe:[...attire].filter(([identity])=>members.some(m=>m.identity===identity)).map(([identity,v])=>({identity,...v})),resourceVisits,resources:surfaces.flatMap(s=>(s.resources??[]).map(r=>({...r,surface:s.name}))),eligible,graph:{...graph,nodes:graph.nodes.map(n=>({...n,active:activeNodes.has(n.id)}))},activeSurfaces:surfaces.length,visitedSurfaces:actorsBySurface.size,surfaceTopology:projectedSurfaces.map(s=>({id:nodeId(s.entry),file:s.name,transport:s.entry.transport,source:s.entry.variants?.find(v=>v.viewport===viewport&&v.theme===theme)?.name??null,label:s.entry.label??null,territory:s.territory,region:s.scope,role:s.role,layoutSlot:s.layoutSlot,visited:actorsBySurface.has(s.name),activity:s.activity,depth:s.entry.depth,dimensions:[s.w,s.h],size:s.size,displayBodyPixels:policy.readingPixels[viewport],texturePixelNeed:policy.readingPixels[viewport]*naiAppearance.raster.devicePixelRatio/manifest.unit,ledge:s.ledge})),demography:{expected:demography.expected,residents:demography.resident,explorers:demography.explorers,probabilities:demography.probabilities},meetingSites:meetingSiteCount,gatheringCapacities,sharedDestinations,target,population:members.length,duration:precision(duration),socialScore:precision(socialSeconds),encounters,reactions,relationships:colony.relationships,coverage:colony.coverage,idle:colony.idle,radius,distribution,members:members.map(a=>({id:a.id,identity:a.identity,disposition:colony.dispositions.get(a.identity)??colony.dispositions.get(null),learned:authority.learned.get(a.identity),anchored:a.startPhase!==undefined,role:a.role,attire:attire.get(a.identity)?.role??null,home:a.home,duration:precision(duration),phase:precision(a.phase),start:a.start,perches:a.perches,speed:a.speed,rest:a.rest,route:a.plan.filter(p=>p.segments.length).map(p=>p.name),portals:a.portals})),perches:members.reduce((n,v)=>n+v.perches,0),surfaces:all});

  }
  let cursor=0;const parts=[];
  for(const entry of entries){
   const variants=replacements.get(entry);
   if(!variants)continue;
   // Selection can differ across responsive worlds. Supply an existing
   // authored asset for an unvisited view instead of dropping all visits.
   for(const viewport of viewports)for(const theme of appearance){
    if(variants.some(v=>v.viewport===viewport&&v.theme===theme))continue;
    const original=entry.variants?.find(v=>v.viewport===viewport&&v.theme===theme);
    if(original){variants.push(original);continue;}
    const name='naiwa-unvisited.svg';
    if(!jobs.some(j=>j.name===name))jobs.push({name,input:hash('empty-habitat'),render:async()=>makeSvg(1,1,'','')});
    variants.push({name,viewport,theme});
   }
   parts.push(markup.slice(cursor,entry.at),surfaceMarkup(entry,variants));cursor=entry.end;
  }
  parts.push(markup.slice(cursor));
  newPages.push([file,parts.join('')]);
 }
 // Finalize the union before cache lookup. A changed frame set invalidates
 // exactly the surfaces that depend on it, including reused theme variants.
 for(const request of wardrobeDemand.values())request.indices=[...request.indices].sort((a,b)=>a-b);
 for(const job of jobs)if(job.textureDemand)job.input=hash(JSON.stringify([job.input,job.textureDemand.map(id=>wardrobeDemand.get(id))]));
 return {pages:newPages,deliveryGroups,world:{schema:14,clock:'independent-image-nominal',authority:{file:authority.file,viewport:authority.viewport,theme:authority.theme},policy:dynamics,model:{activity:model.activity,speedBasis:'body-envelope-per-inferred-gait-cycle',restSamples:model.restSamples,motionGraph:{native:model.graph.native,nodes:model.graph.nodes,tolerance:model.graph.tolerance,transitionLimit:model.graph.transitionLimit,social:Object.fromEntries(model.graph.social)},actions:model.groups},worlds}};
}
