import fs from 'node:fs/promises';
import path from 'node:path';
import {hash} from './profile-platform-utils.mjs';
import {fmt,units} from './profile-render-primitives.mjs';

// A compile-time world for GitHub's independent, sandboxed SVG image documents.
// Shared nominal time, not a claim that separately loaded images share a clock.
const policy={readingPixels:{desktop:76,mobile:70},readingWidth:{desktop:760,mobile:360},bodySpeed:1.65,turnTime:.55,restTime:1.5,blendTime:.10};
const precision=x=>Number(x.toFixed(8));
const pose=(x,y,angle,face)=>({x,y,angle,face});
const reversePose=p=>({...p,face:-p.face});
const dimension=s=>{
 const m=s.match(/<svg\b[^>]*\bviewBox="0 0 ([\d.]+) ([\d.]+)"/);
 return m?{w:Number(m[1]),h:Number(m[2])}:null;
};
function visibleSurfaces(markup){
 let depth=0;const result=[];
 for(const m of markup.matchAll(/<\/?details\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g)){
  if(m[0].startsWith('</details')){depth--;continue;}
  if(m[0].startsWith('<details')){depth++;continue;}
  if(depth||!/<img\b[^>]*\bwidth="100%"/.test(m[0]))continue;
  const variants=[...m[0].matchAll(/(?:srcset|src)="\.\/assets\/atelier\/([^"]+-(desktop|mobile)-(dark|light)\.svg)"/g)]
   .map(v=>({name:v[1],viewport:v[2],theme:v[3]}));
  if(variants.length===4)result.push({at:m.index,end:m.index+m[0].length,variants});
 }
 return result;
}
function floorRange(svg,h,w,size,inset,side){
 // The actual rendered text geometry is the obstacle map. Derive the
 // accessible portion of the existing lower frame, never a fixed panel path.
 const occupied=[];
 for(const m of svg.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)){
  const attr=k=>m[1].match(new RegExp('\\b'+k+'="([^"]+)"'))?.[1];
  const x=Number(attr('x')),y=Number(attr('y')),font=Number(attr('font-size'));
  if(!Number.isFinite(x)||!Number.isFinite(y)||!font||y+font*.25<h-inset-size*.85)continue;
  const width=Number(attr('textLength'))||units(m[2].replace(/<[^>]*>/g,''))*font;
  const anchor=attr('text-anchor'),left=x-(anchor==='middle'?width/2:anchor==='end'?width:0);
  occupied.push([left-size*.45,left+width+size*.45]);
 }
 const lo=inset,hi=w-inset;
 if(!occupied.length)return {cross:true,perch:w/2};
 const limit=side==='right'?Math.max(lo,...occupied.map(v=>v[1])):Math.min(hi,...occupied.map(v=>v[0]));
 const start=side==='right'?hi:lo,span=Math.abs(start-limit);
 if((side==='right'&&limit>=hi)||(side==='left'&&limit<=lo)||span<size*.95)return null;
 return {cross:false,perch:start+(limit-start)*.72};
}
function gapDuration(markup,previous,next){
 // Native HTML is not a controllable surface. Keep a hidden traversal interval
 // proportional to intervening native content rather than inventing its geometry.
 const between=markup.slice(previous.end,next.at);
 return .35+Math.sqrt((between.match(/<(?:tr|p|h[1-6]|table|blockquote)\b/g)||[]).length)*.6;
}
function routeFor(surface,side,first,last){
 const {w,h,size,svg}=surface,inset=Math.max(3,w*.007);
 const left=inset,right=w-inset,x=side==='right'?right:left;
 const wallAngle=side==='right'?-90:90,downFace=side==='right'?-1:1;
 const floor=h>size*1.12?floorRange(svg,h,w,size,inset,side):null;
 const firstOnFloor=first&&floor;
 const p0=firstOnFloor?pose(floor.perch,h-inset,0,-downFace):pose(x,first?size*.65:-size*.65,wallAngle,downFace);
 const nodes=[];let current=p0;
 const step=(kind,to)=>{nodes.push({kind,from:current,to});current=to;};
 if(firstOnFloor){
  step('perch',current);
  step('move',pose(x,h-inset,0,-downFace));
  step('corner',pose(x,h-inset,wallAngle,downFace));
  step('move',pose(x,h+size*.65,wallAngle,downFace));
 }else if(floor){
  step('move',pose(x,h-inset,wallAngle,downFace));
  step('corner',pose(x,h-inset,0,downFace));
  step('move',pose(floor.perch,h-inset,0,downFace));
  step('perch',last||floor.cross?current:reversePose(current));
  if(!last){
   if(floor.cross){
    const other=side==='right'?'left':'right',X=other==='right'?right:left;
    step('move',pose(X,h-inset,0,downFace));
    step('corner',pose(X,h-inset,other==='right'?-90:90,-downFace));
    step('move',pose(X,h+size*.65,current.angle,current.face));
    side=other;
   }else{
    step('move',pose(x,h-inset,0,-downFace));
    step('corner',pose(x,h-inset,wallAngle,downFace));
    step('move',pose(x,h+size*.65,wallAngle,downFace));
   }
  }
 }else{
  step('move',pose(x,last?Math.max(size*.65,h-size*.48):h+size*.65,wallAngle,downFace));
 }
 return {nodes,side,start:p0,end:current,floor};
}
function reverseRoute(nodes){
 return [...nodes].reverse().map(n=>({kind:n.kind,from:reversePose(n.to),to:reversePose(n.from)}));
}
const moodCycle=[
 ['idle_belly','idle_special'],
 ['laugh'],
 ['squat_down','squat','squat_up'],
 ['original_laugh','recover'],
 ['idle_transition','idle_relax',{clip:'idle_transition',reverse:true}],
 ['destroy_sniff','destroy_turn','destroy_return']
];
// Reproducible diversity keyed by the data snapshot, not by rendering order.
function randomStream(seed){
 let state=parseInt(hash(seed).slice(0,8),16)>>>0;
 return ()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}
function shuffle(items,random){
 const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;
}
function colonies(surfaces,random){
 // Surface-area capacity in character units, and contiguous exclusive habitats.
 // Every member has its own closed return route; different habitats cannot collide.
 const weights=surfaces.map(s=>Math.max(1,s.h/s.size));
 const capacity=Math.max(1,Math.floor(surfaces.length/2));
 const nominal=Math.sqrt(weights.reduce((a,b)=>a+b,0)/5);
 const count=Math.min(capacity,Math.max(1,Math.round(nominal*(.80+.40*random()))));
 const ranges=[];let from=0,weight=weights.reduce((a,b)=>a+b,0);
 for(let i=0;i<count;i++){
  const remaining=count-i;
  let to=from+1,used=weights[from],target=weight/remaining;
  if(remaining===1){to=surfaces.length;used=weight;}
  else while(to<surfaces.length-2*(remaining-1)&&(used<target||to-from<2)){used+=weights[to++];}
  ranges.push([from,to]);from=to;weight-=used;
 }
 return ranges;
}
function buildTimeline(surfaces,markup,entries,clips,random){
 let side=random()<.5?'right':'left',clock=0,perches=0;
 const speed=policy.bodySpeed*(.82+.36*random()),rest=policy.restTime*(.75+.55*random());
 const plan=surfaces.map((s,i)=>{
  const route=routeFor(s,side,i===0,i===surfaces.length-1);side=route.side;
  return {...s,...route,segments:[]};
 });
 // Assign the entire action repertoire over the available habitats. When
 // larger body geometry removes perches, distribute extra actions over the
 // remaining perches rather than silently dropping them.
 const habitats=plan.filter(s=>s.nodes.some(n=>n.kind==='perch'));
 const repertoire=shuffle(moodCycle,random);
 const habitatMoods=new Map(habitats.map((s,i)=>[s.name,[...repertoire[i%repertoire.length]]]));
 for(let i=habitats.length;i<repertoire.length&&habitats.length;i++){
  habitatMoods.get(habitats[i%habitats.length].name).push(...repertoire[i]);
 }
 const add=(s,clip,from,to,duration,loop=false,reverse=false)=>{
  if(duration<=0)return;
  s.segments.push({clip,from,to,at:clock,duration,loop,reverse});clock+=duration;
 };
 const play=(s,clip,p,rest=false,reverse=false)=>{
  add(s,clip,p,p,rest?Math.max(rest,clips[clip].duration):clips[clip].duration,rest,reverse);
 };
 const turn=(s,p)=>add(s,'crawl',p,reversePose(p),policy.turnTime,true);
 const visit=(s,nodes)=>{
  for(const n of nodes){
   if(n.kind==='move'){
    const d=Math.hypot(n.to.x-n.from.x,n.to.y-n.from.y);
    add(s,'crawl',n.from,n.to,d/(s.size*speed),true);
   }else if(n.kind==='corner'){
    add(s,'crawl',n.from,n.to,policy.turnTime,true);
   }else{
    const p=n.from;
    play(s,'crawl_up',p);
    perches++;
    const moods=habitatMoods.get(s.name);
    for(const v of moods){
     const clip=typeof v==='string'?v:v.clip;
     play(s,clip,p,['idle_belly','idle_relax','squat'].includes(clip),typeof v==='object'&&v.reverse);
    }
    if(p.face!==n.to.face)add(s,'idle_belly',p,n.to,policy.turnTime,true);
    play(s,'crawl_down',n.to);
   }
  }
 };
 for(let i=0;i<plan.length;i++){
  visit(plan[i],plan[i].nodes);
  if(i+1<plan.length)clock+=gapDuration(markup,entries[i],entries[i+1]);
 }
 turn(plan.at(-1),plan.at(-1).end);
 for(let i=plan.length-1;i>=0;i--){
  visit(plan[i],reverseRoute(plan[i].nodes));
  if(i>0)clock+=gapDuration(markup,entries[i-1],entries[i]);
 }
 turn(plan[0],reversePose(plan[0].start));
 return {plan,duration:clock,perches,speed,rest};
}
// One set of motion channels per surface, one texture group per used clip.
// SMIL remains script-free in GitHub's SVG image sandbox.
const sec=t=>Number(t.toFixed(6));
function keys(entries,total,discrete=false){
 const m=new Map();
 for(const [t,v] of entries)m.set(precision(Math.max(0,Math.min(1,t/total))),v);
 const k=[...m].sort((a,b)=>a[0]-b[0]);
 if(!k.length)return [];
 if(k[0][0]>0)k.unshift([0,k[0][1]]);
 if(k.at(-1)[0]<1)k.push([1,k.at(-1)[1]]);
 return discrete?k.filter((v,i)=>!i||i===k.length-1||v[1]!==k[i-1][1]):k;
}
function track(tag,attr,entries,total,{type='',discrete=false,ease=false}={}){
 const k=keys(entries,total,discrete);
 if(k.length<2||k.every(v=>v[1]===k[0][1]))return '';
 const extra=(type?' type="'+type+'"':'')+' calcMode="'+(discrete?'discrete':ease?'spline':'linear')+'"'+(ease?' keySplines="'+Array(k.length-1).fill('.33 .07 .67 .93').join(';')+'"':'');
 return '<'+tag+' attributeName="'+attr+'"'+extra+' values="'+k.map(v=>v[1]).join(';')+'" keyTimes="'+k.map(v=>v[0]).join(';')+'" dur="'+sec(total)+'s" repeatCount="indefinite"/>';
}
function motionTracks(segments,total){
 const pos=p=>fmt(p.x)+' '+fmt(p.y),angle=p=>fmt(p.angle),face=p=>fmt(p.face)+' 1';
 const positions=[],angles=[],faces=[],visible=[];
 let prev=null;
 for(const v of segments){
  const a=v.at,b=a+v.duration;
  positions.push([a,pos(v.from)],[b,pos(v.to)]);
  angles.push([a,angle(v.from)],[b,angle(v.to)]);
  faces.push([a,face(v.from)]);
  if(v.from.face!==v.to.face){
   // Project a turn around the local vertical, not a discontinuous mirror.
   for(const t of [.18,.36,.48,.52,.64,.82]){
    const q=v.from.face*Math.cos(Math.PI*t);
    faces.push([a+t*v.duration,fmt(q)+' 1']);
   }
  }
  faces.push([b,face(v.to)]);
  if(!prev||a-prev.at-prev.duration>1e-5){
   visible.push([a,'visible']);
   if(prev)visible.push([prev.at+prev.duration,'hidden']);
  }
  prev=v;
 }
 visible.push([prev.at+prev.duration,'hidden']);
 if(segments[0].at>0)visible.push([0,'hidden']);
 if(segments[0].at===0&&Math.abs(prev.at+prev.duration-total)<1e-5)visible.push([total,'visible']);
 const first=segments[0].from;
 return {
  p:pos(first),r:angle(first),f:face(first),
  translate:track('animateTransform','transform',positions,total,{type:'translate',ease:true}),
  rotate:track('animateTransform','transform',angles,total,{type:'rotate',ease:true}),
  face:track('animateTransform','transform',faces,total,{type:'scale'}),
  visibility:track('animate','visibility',visible,total,{discrete:true}),
  initial:segments[0].at===0?'visible':'hidden'
 };
}
function clipRuns(segments){
 const out=[];
 for(const seg of segments){
  const p=out.at(-1);
  if(p&&seg.clip===p.clip&&seg.loop===p.loop&&seg.reverse===p.reverse&&Math.abs(p.at+p.duration-seg.at)<1e-5&&seg.loop){
   p.duration+=seg.duration;
  }else out.push({...seg});
 }
 return out;
}
function clipTracks(runs,name,c,total){
 const x=i=>c.x-(i%c.columns)*c.w,y=i=>c.y-Math.floor(i/c.columns)*c.h;
 const seq=c.sequence;
 const frames=[],alpha=[],visible=[];
 for(let j=0;j<runs.length;j++){
  const v=runs[j];if(v.clip!==name)continue;
  const a=v.at,b=a+v.duration;
  const prev=runs[j-1],next=runs[j+1];
  const before=prev&&prev.clip!==name&&Math.abs(prev.at+prev.duration-a)<1e-5;
  const after=next&&next.clip!==name&&Math.abs(b-next.at)<1e-5;
  const fadeIn=before?Math.min(policy.blendTime,v.duration*.20,prev.duration*.20):0;
  const fadeOut=after?Math.min(policy.blendTime,v.duration*.20,next.duration*.20):0;
  const start=a-fadeIn,end=b+fadeOut;
  visible.push([Math.max(0,start),'visible'],[Math.min(total,end),'hidden']);
  // Short overlap only at action boundaries. The contact anchor is shared.
  alpha.push([Math.max(0,start),fadeIn?0:1],[a,1],[b,1],[Math.min(total,end),fadeOut?0:1]);
  const n=seq.length,idx=i=>seq[v.reverse?n-1-i:i];
  frames.push([Math.max(0,start),idx(0)]);
  if(v.loop){
   const count=Math.max(1,n-(n>1&&seq[0]===seq.at(-1)?1:0));
   const period=1/c.fps;
   if(count>1)for(let i=0;i*period<v.duration;i++)frames.push([a+i*period,idx(i%count)]);
   frames.push([b,idx(Math.max(0,Math.ceil(v.duration/period)-1)%count)]);
  }else{
   for(let i=0;i<n;i++)frames.push([a+v.duration*i/Math.max(1,n-1),idx(i)]);
   frames.push([b,idx(n-1)]);
  }
 }
 if(!frames.length)return '';
 const initial=visible.some(v=>v[0]===0&&v[1]==='visible');
 if(!initial)visible.push([0,'hidden']);
 const startAlpha=initial?1:0;
 if(!initial)alpha.push([0,0]);
 const index=frames[0][1];
 const motion=track('animate','x',frames.map(([t,i])=>[t,x(i)]),total,{discrete:true})+
  track('animate','y',frames.map(([t,i])=>[t,y(i)]),total,{discrete:true});
 return '<g visibility="'+(initial?'visible':'hidden')+'" opacity="'+startAlpha+'">'+
  track('animate','visibility',visible,total,{discrete:true})+
  track('animate','opacity',alpha,total)+
  '<g clip-path="url(#naiwa-cell-'+name+')"><use href="#naiwa-atlas-'+c.file.replace(/\.webp$/,'')+'" xlink:href="#naiwa-atlas-'+c.file.replace(/\.webp$/,'')+'" x="'+x(index)+'" y="'+y(index)+'">'+motion+'</use></g></g>';
}
async function overlay(svg,s,duration,manifest,atlas,theme,phase){
 const unit=manifest.unit,scale=s.size/unit,runs=clipRuns(s.segments),names=[...new Set(runs.map(v=>v.clip))];
 const textures=new Map(names.map(n=>[manifest.clips[n].file,n]));
 const images=await Promise.all([...textures].map(async ([file,name])=>{const c=manifest.clips[name];return '<image id="naiwa-atlas-'+file.replace(/\.webp$/,'')+'" width="'+(c.columns*c.w)+'" height="'+(c.rows*c.h)+'" href="'+await atlas(file)+'"/>'; }));
 const defs='<defs><clipPath id="naiwa-world-bounds"><rect width="'+s.w+'" height="'+s.h+'"/></clipPath>'+
  names.map(name=>{const c=manifest.clips[name];return '<clipPath id="naiwa-cell-'+name+'"><rect x="'+c.x+'" y="'+c.y+'" width="'+c.w+'" height="'+c.h+'"/></clipPath>';}).join('')+
  images.join('')+'</defs>';
 const m=motionTracks(s.segments,duration);
 const actor='<g visibility="'+m.initial+'">'+m.visibility+
  '<g transform="translate('+m.p+')">'+m.translate+
  '<g transform="rotate('+m.r+')">'+m.rotate+
  '<g transform="scale('+scale+')"><ellipse cx="0" cy="0" rx="'+(unit*.21)+'" ry="2.3" fill="#000" opacity="'+(theme==='dark'?'.23':'.12')+'"/>'+
  '<g transform="scale('+m.f+')">'+m.face+names.map(name=>clipTracks(runs,name,manifest.clips[name],duration)).join('')+
  '</g></g></g></g></g>';
 const shifted=actor.replace(/<(animate(?:Transform)?)\b/g,'<$1 begin="-'+sec(phase)+'s"');
 return svg.replace(/<\/svg>\s*$/,defs+'<style>@media(prefers-reduced-motion:reduce){.naiwa-world{display:none}}</style><g class="naiwa-world" data-naiwa-world="3" clip-path="url(#naiwa-world-bounds)" aria-hidden="true">'+shifted+'</g></svg>\n');
}
export async function compileNaiwaWorld(ROOT,pages,jobs,assets,baseSignature,naiwaSignature){
 const manifest=JSON.parse(await fs.readFile(path.join(ROOT,'assets/naiwa/manifest.json'),'utf8'));
 // Only a cache miss needs encoded textures. Share one in-flight read
 // per atlas, and release the raw buffer as soon as encoding completes.
 const atlasReads=new Map();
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
 const snapshot=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8')).snapshotHash;
 for(const [file,markup] of pages){
  const entries=visibleSurfaces(markup),replacements=new Map();
  for(const viewport of ['desktop','mobile'])for(const theme of ['dark','light']){
   const candidates=entries.map(e=>e.variants.find(v=>v.viewport===viewport&&v.theme===theme));
   const surfaces=await Promise.all(candidates.map(async v=>{
    const svg=await base(v.name),dim=dimension(svg);
    return {...v,...dim,svg,size:dim.w*policy.readingPixels[viewport]/policy.readingWidth[viewport]};
   }));
   const random=randomStream([snapshot,viewport,file]);
   const ranges=colonies(surfaces,random),members=[],all=[];
   for(let id=0;id<ranges.length;id++){
    const [from,to]=ranges[id];
    const local=randomStream([snapshot,viewport,file,id]);
    const {plan,duration,perches,speed,rest}=buildTimeline(surfaces.slice(from,to),markup,entries.slice(from,to),manifest.clips,local);
    // Start on a genuine segment, rather than an invisible HTML gap.
    const candidates=plan.flatMap(s=>s.segments.filter(v=>v.from.x>=0&&v.from.x<=s.w&&v.from.y>=0&&v.from.y<=s.h&&v.to.x>=0&&v.to.x<=s.w&&v.to.y>=0&&v.to.y<=s.h).map(v=>({s,v})));
    const choice=candidates[Math.floor(local()*candidates.length)]||{s:plan[0],v:plan[0].segments[0]};
    const phase=choice.v.at+choice.v.duration*(.18+.64*local());
    members.push({id,from,to,duration:precision(duration),phase:precision(phase),start:choice.s.name,perches,speed,rest});
    for(const s of plan){
     all.push({file:s.name,actor:id,dimensions:[s.w,s.h],size:s.size,intervals:s.segments.map(v=>({clip:v.clip,at:precision(v.at),duration:precision(v.duration),from:v.from,to:v.to}))});
     const name=s.name.replace(/\.svg$/,'-naiwa.svg'),job=byName.get(s.name);
     replacements.set(s.name,name);
     jobs.push({name,input:hash(JSON.stringify([naiwaSignature,job.input,manifest.unit,[...new Set(s.segments.map(v=>v.clip))].map(n=>[n,manifest.clips[n]]),s.segments,duration,phase])),render:()=>overlay(s.svg,s,duration,manifest,atlas,theme,phase)});
    }
   }
   worlds.push({file,viewport,theme,population:members.length,members,perches:members.reduce((n,v)=>n+v.perches,0),surfaces:all});

  }
  newPages.push([file,markup.replace(/((?:srcset|src)="\.\/assets\/atelier\/)([^"]+\.svg)"/g,(all,prefix,name)=>replacements.has(name)?prefix+replacements.get(name)+'"':all)]);
 }
 return {pages:newPages,world:{schema:3,clock:'independent-image-nominal',policy,worlds}};
}
