// Periodic continuous-time reservation search. Independent image clocks
// remain a GitHub limitation; a single SVG shares one clock for all actors.
const EPS=1e-7;
const mod=(v,t)=>((v%t)+t)%t;
const lerp=(a,b,u)=>a+(b-a)*u;
const pAt=(s,t)=>[lerp(s.x0,s.x1,(t-s.a)/(s.b-s.a)),lerp(s.y0,s.y1,(t-s.a)/(s.b-s.a))];
export function radiusOf(clips,unit){
 return Math.max(...Object.values(clips).map(c=>Math.hypot(Math.max(Math.abs(c.x),Math.abs(c.x+c.w)),Math.max(Math.abs(c.y),Math.abs(c.y+c.h)))))/unit;
}
function reservations(route,phase,total,radius,blend){
 const result=new Map();
 for(const s of route.plan){
  const items=[];
  const add=(v,a,b,p,q,stationary)=>{
   if(b-a<EPS)return;
   const start=mod(a-phase,total),dt=b-a;
   const part=(lo,hi,u,w)=>items.push({a:lo,b:hi,x0:lerp(p.x,q.x,u),y0:lerp(p.y,q.y,u),x1:lerp(p.x,q.x,w),y1:lerp(p.y,q.y,w),r:radius*s.size,w:s.w,h:s.h,stationary,face:p.face,clip:v.clip,segment:v});
   if(start+dt<=total+EPS)part(start,Math.min(total,start+dt),0,1);
   else{const cut=(total-start)/dt;part(start,total,0,cut);part(0,start+dt-total,cut,1);}
  };
  for(const v of s.segments){
   const still=v.from.x===v.to.x&&v.from.y===v.to.y;
   add(v,v.at,v.at+v.duration,v.from,v.to,still&&v.from.angle===0&&v.to.angle===0&&v.from.face===v.to.face);
   // Reserve the neighboring blend margins as well, when the whole actor is visible.
   // Within a contiguous visit the adjacent segments already reserve this space.
  }
  for(const item of items)item.visible=visibleSpan(item);
  items.sort((a,b)=>a.a-b.a);
  result.set(s.name,items);
 }
 return result;
}
// Intersect the swept body with the visible surface using a slab test.
// Off-screen turnarounds do not count as gatherings.
function visibleSpan(v){
 let lo=0,hi=1;
 for(const [a,b,max] of [[v.x0,v.x1,v.w],[v.y0,v.y1,v.h]]){
  const d=b-a,min=-v.r,upper=max+v.r;
  if(Math.abs(d)<EPS){if(a<min||a>upper)return null;continue;}
  const p=(min-a)/d,q=(upper-a)/d;
  lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
  if(hi<=lo)return null;
 }
 return [lerp(v.a,v.b,lo),lerp(v.a,v.b,hi)];
}
function initialSurface(r,indices){
 for(const [surface,spans] of r)for(const s of spans){
  if(s.a>EPS)break;
  if(s.b>EPS&&s.x0>=0&&s.x0<=s.w&&s.y0>=0&&s.y0<=s.h)return {name:surface,index:indices.get(surface)};
 }
 return null;
}
function occupancy(members,total){
 const events=new Map();
 for(const member of members)for(const [name,spans] of member.reservations){
  if(!events.has(name))events.set(name,[]);
  const e=events.get(name);
  for(const s of spans)if(s.visible)e.push([s.visible[0],1],[s.visible[1],-1]);
 }
 const seconds=[];
 for(const e of events.values()){
  e.sort((a,b)=>a[0]-b[0]);let n=0,last=0;
  for(const [t,d] of e){if(n>0)seconds[n]=(seconds[n]??0)+Math.max(0,t-last);n+=d;last=t;}
 }
 return {period:total,surfaceSecondsByOccupancy:Array.from({length:members.length},(_,i)=>seconds[i+1]??0)};
}
function relation(a,b,lo,hi){
 const p=pAt(a,lo),q=pAt(b,lo),P=pAt(a,hi),Q=pAt(b,hi);
 const x=p[0]-q[0],y=p[1]-q[1],dx=P[0]-Q[0]-x,dy=P[1]-Q[1]-y;
 const d2=dx*dx+dy*dy,t=d2?Math.max(0,Math.min(1,-(x*dx+y*dy)/d2)):0;
 return Math.hypot(x+t*dx,y+t*dy);
}
function compare(A,B){
 let social=0,near=0,exchange=0,shared=0;const encounters=[];
 for(const [surface,as] of A){
  const bs=B.get(surface);if(!bs)continue;
  let i=0,j=0;
  while(i<as.length&&j<bs.length){
   const a=as[i],b=bs[j],lo=Math.max(a.a,b.a),hi=Math.min(a.b,b.b);
   if(hi>lo+EPS){
    const d=relation(a,b,lo,hi),limit=a.r+b.r;
    if(d<limit-EPS)return null;
    if(a.visible&&b.visible)shared+=Math.max(0,Math.min(a.visible[1],b.visible[1])-Math.max(a.visible[0],b.visible[0]));
    if(a.stationary&&b.stationary&&d<limit*1.75){
     const p=pAt(a,lo),q=pAt(b,lo);
     const facing=(q[0]-p[0])*a.face>0&&(p[0]-q[0])*b.face>0;
     social+=(hi-lo)*(facing?1:.35)*(1-(d-limit)/(limit*.75));
     if(facing&&hi-lo>.30){encounters.push({surface,lo,hi,a,b,d});if(a.clip==='idle_belly'&&b.clip==='idle_belly')exchange+=hi-lo;}
    }
    if(d<limit*2.5)near+=Math.min(hi-lo,2);
   }
   if(a.b<b.b-EPS)i++;else if(b.b<a.b-EPS)j++;else{i++;j++;}
  }
 }
 return {social,near,exchange,shared,encounters};
}
function closeRoute(route,total,clips,policy){
 // Distribute time slack over existing stationary rest opportunities, not
 // a single long pause at the beginning of the world.
 const delta=total-route.duration;
 if(delta<EPS)return;
 const all=route.plan.flatMap(s=>s.segments.map(v=>({s,v}))).sort((a,b)=>a.v.at-b.v.at);
 let slots=all.filter(({v})=>v.clip==='idle_belly'||v.clip==='idle_relax'||v.clip==='squat');
 if(!slots.length)slots=all.filter(({v})=>v.from.angle===0&&v.from.x===v.to.x&&v.from.y===v.to.y);
 if(!slots.length)slots=[all.at(-1)];
 const chosen=new Set(slots.map(x=>x.v)),share=delta/slots.length;
 let offset=0;
 for(const {s,v} of all){
  v.at+=offset;
  if(chosen.has(v)){
   if(v.loop)v.duration+=share;
   else{
    const p=v.to;
    s.segments.push({clip:'idle_belly',from:p,to:p,at:v.at+v.duration,duration:share,loop:true,reverse:false});
   }
   offset+=share;
  }
 }
 for(const s of route.plan)s.segments.sort((a,b)=>a.at-b.at);
 route.duration=total;
}
export function scheduleColony(routes,clips,unit,random,policy,home,surfaces){
 if(!routes.length&&!home)return {duration:0,members:[],socialSeconds:0,encounters:[],reactions:[],distribution:{surfaceSecondsByOccupancy:[]}};
 // Every member traverses the whole graph; idle at the origin to align the
 // circular time domain, then search offsets against swept body reservations.
 const total=Math.max(clips.idle_special.duration+policy.restTime,...routes.map(r=>r.duration));
 const radius=radiusOf(clips,unit)+.04;
 for(const r of routes)closeRoute(r,total,clips,policy);
 const members=[];let socialSeconds=0;
 const indices=new Map(surfaces.map((s,i)=>[s.name,i]));
 const meanVisit=total/Math.max(1,surfaces.length);
 // Geometric social prior derived from available habitat count. The Gibbs
 // cost accumulates once per pair: triple occupancy incurs three pair costs.
 const q=1/Math.sqrt(Math.max(2,surfaces.length)),repulsion=-Math.log(q);
 if(home){
  const p=home.home,segments=[],gesture=clips.idle_special.duration;
  const count=Math.max(1,Math.floor(Math.sqrt(total/gesture))),spacing=total/(count+1);
  let clock=0;
  const add=(clip,dt,loop)=>{if(dt>EPS){segments.push({clip,from:p,to:p,at:clock,duration:dt,loop,reverse:false});clock+=dt;}};
  for(let i=1;i<=count;i++){
   const at=i*spacing;
   if(at+gesture>=total||at<clock)continue;
   add('idle_belly',at-clock,true);add('idle_special',gesture,false);
  }
  add('idle_belly',total-clock,true);
  const resident={id:0,fixed:true,plan:[{...home,segments}],duration:total,phase:0,start:home.name,perches:1,speed:0,rest:total};
  resident.reservations=reservations(resident,0,total,radius,policy.blendTime);
  resident.initial={name:home.name,index:indices.get(home.name)};
  members.push(resident);
 }
 for(const route of routes){
  const seeksCompany=random()<q;
  const count=Math.max(256,Math.ceil(total/.75));
  const jitter=random(),offsets=Array.from({length:count},(_,i)=>total*(i+jitter)/count);
  // Include actual visible rest segments, not just evenly spaced offsets.
  for(const s of route.plan)for(const v of s.segments){
   if(v.from.angle===0&&v.from.x===v.to.x&&v.from.y===v.to.y&&v.duration>.25)offsets.push(mod(v.at+v.duration*.5,total));
  }
  let best=null;
  for(const phase of offsets){
   const r=reservations(route,phase,total,radius,policy.blendTime);
   let social=0,near=0,exchange=0,shared=0,valid=true;
   for(const member of members){
    const c=compare(r,member.reservations);
    if(!c){valid=false;break;}
    social+=c.social;near+=c.near;exchange+=c.exchange;shared+=c.shared;
   }
   if(!valid)continue;
   const initial=initialSurface(r,indices);
   let initialCrowding=0;
   if(initial)for(const m of members)if(m.initial){
    const distance=Math.abs(initial.index-m.initial.index);
    initialCrowding+=distance===0?2:1/(1+distance);
   }
   const benefit=seeksCompany?Math.log1p(exchange/clips.idle_special.duration)+Math.log1p(social/policy.restTime):0;
   const score=(initial?repulsion:-repulsion)-repulsion*(2*shared/meanVisit+initialCrowding)+benefit;
   // Gumbel-max samples the normalized exponential weights without storing
   // all candidate trajectories. It is not a maximum-encounter optimizer.
   const u=Math.max(Number.EPSILON,Math.min(1-Number.EPSILON,random()));
   const sample=score-Math.log(-Math.log(u));
   if(!best||sample>best.sample)best={phase,reservations:r,sample,social,initial,start:initial?.name??null};
  }
  if(best){socialSeconds+=best.social;members.push({...route,...best,id:members.length});}
 }
 const encounters=[],reactions=[],used=new Set(),windows=[];
 for(let i=0;i<members.length;i++)for(let j=0;j<i;j++){
  const A=members[i],B=members[j];
  for(const e of compare(A.reservations,B.reservations)?.encounters??[]){
   encounters.push({actors:[A.id,B.id],surface:e.surface,at:e.lo,duration:e.hi-e.lo,distance:e.d});
   windows.push({...e,A,B});
  }
 }
 const idle=new Set(['idle_belly','idle_relax']);
 const clip='idle_special',duration=clips[clip].duration;
 const prepare=(member,span,surfaceName,time)=>{
  const v=span.segment;
  if(used.has(v)||!idle.has(v.clip))return null;
  const surface=member.plan.find(p=>p.name===surfaceName);
  const start=mod(time+member.phase,total);
  if(start<v.at-EPS||start+duration>v.at+v.duration+EPS||!surface.segments.includes(v))return null;
  const pieces=[],left=start-v.at,right=v.at+v.duration-start-duration;
  if(left>EPS)pieces.push({...v,duration:left});
  pieces.push({...v,clip,at:start,duration,loop:false,reverse:false});
  if(right>EPS)pieces.push({...v,at:start+duration,duration:right});
  return {surface,v,pieces,member,time};
 };
 const apply=(plan,source,kind)=>{
  const {surface,v,pieces,member,time}=plan;
  surface.segments.splice(surface.segments.indexOf(v),1,...pieces);used.add(v);
  reactions.push({actor:member.id,source:source.id,surface:surface.name,at:time,clip,duration,kind});
 };
 // Jointly allocate genuine non-looping gestures in two stationary idle
 // reservations. The responder waits until the initiator finishes.
 for(const e of windows.sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo))){
  const delay=Math.min(policy.restTime*.25,Math.max(0,e.hi-e.lo-2*duration));
  if(e.hi-e.lo<2*duration+delay)continue;
  const first=prepare(e.A,e.a,e.surface,e.lo);
  const second=prepare(e.B,e.b,e.surface,e.lo+duration+delay);
  if(first&&second){apply(first,e.B,'initiate');apply(second,e.A,'respond');}
 }
 // Shorter encounters can still trigger a complete acknowledgment while
 // the other actor is present; never truncate a source gesture.
 const expressive=new Set(['laugh','original_laugh','idle_special','destroy_sniff']);
 for(const e of windows){
  if(e.hi-e.lo<duration)continue;
  for(const [listener,speaker,L,S] of [[e.a,e.b,e.A,e.B],[e.b,e.a,e.B,e.A]]){
   if(!expressive.has(speaker.clip)&&!idle.has(speaker.clip))continue;
   const plan=prepare(L,listener,e.surface,e.lo);
   if(plan){apply(plan,S,'acknowledge');break;}
  }
 }
 return {duration:total,members,socialSeconds,radius,encounters,reactions,distribution:occupancy(members,total)};
}
