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
   const r=radius*s.size,g=s.geometry,half=g.halfWidth,up=g.height,down=g.bottom;
   const box=p.angle!==q.angle?[-r,-r,r,r]:p.angle===0?[-half,-up,half,down]:p.angle===90?[-down,-half,up,half]:p.angle===-90?[-up,-half,down,half]:[-r,-r,r,r];
   const part=(lo,hi,u,w)=>items.push({a:lo,b:hi,x0:lerp(p.x,q.x,u),y0:lerp(p.y,q.y,u),x1:lerp(p.x,q.x,w),y1:lerp(p.y,q.y,w),r,box,size:s.size,w:s.w,h:s.h,stationary,face:p.face,clip:v.clip,segment:v});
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
function visibleSpan(v,center=false){
 let lo=0,hi=1;
 const box=center?[0,0,0,0]:v.box;
 for(const [a,b,min,upper] of [[v.x0,v.x1,-box[2],v.w-box[0]],[v.y0,v.y1,-box[3],v.h-box[1]]]){
  const d=b-a;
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
const limits=(a,b)=>[b.box[0]-a.box[2]+EPS,b.box[1]-a.box[3]+EPS,b.box[2]-a.box[0]-EPS,b.box[3]-a.box[1]-EPS];
function collision(a,b,lo,hi){
 const p=pAt(a,lo),q=pAt(b,lo),P=pAt(a,hi),Q=pAt(b,hi),box=limits(a,b);
 let from=0,to=1;
 for(let k=0;k<2;k++){
  const x=p[k]-q[k],dx=P[k]-Q[k]-x;
  if(Math.abs(dx)<EPS){if(x<box[k]||x>box[k+2])return false;continue;}
  const u=(box[k]-x)/dx,v=(box[k+2]-x)/dx;
  from=Math.max(from,Math.min(u,v));to=Math.min(to,Math.max(u,v));
  if(to<from)return false;
 }
 return true;
}
// The same contact relation drives the phase energy and realized encounters.
function contact(a,b,policy){
 if(!a.stationary||!b.stationary)return null;
 const dx=b.x0-a.x0;
 if(dx*a.face<=0||-dx*b.face<=0)return null;
 const d=Math.hypot(dx,b.y0-a.y0);
 const limit=(a.box[2]-a.box[0]+b.box[2]-b.box[0])/2;
 const reach=limit+policy.socialReach*(a.size+b.size)/2;
 if(d>=reach)return null;
 return {d,weight:Math.max(0,Math.min(1,1-(d-limit)/(reach-limit))),exchange:policy.idle.has(a.clip)&&policy.idle.has(b.clip)};
}
function compare(A,B,policy){
 let social=0,exchange=0,shared=0;const encounters=[];
 for(const [surface,as] of A){
  const bs=B.get(surface);if(!bs)continue;
  let i=0,j=0;
  while(i<as.length&&j<bs.length){
   const a=as[i],b=bs[j],lo=Math.max(a.a,b.a),hi=Math.min(a.b,b.b);
   if(hi>lo+EPS){
    if(collision(a,b,lo,hi))return null;
    if(a.visible&&b.visible){
     const from=Math.max(lo,a.visible[0],b.visible[0]),to=Math.min(hi,a.visible[1],b.visible[1]);
     const overlap=Math.max(0,to-from);
     shared+=overlap;
     if(overlap>0){
      const c=contact(a,b,policy);
      if(c){
       social+=overlap*c.weight;
       if(c.exchange)exchange+=overlap;
       if(overlap>=policy.contactTime)encounters.push({surface,lo:from,hi:to,a,b,d:c.d});
      }
     }
    }
   }
   if(a.b<b.b-EPS)i++;else if(b.b<a.b-EPS)j++;else{i++;j++;}
  }
 }
 return {social,exchange,shared,encounters};
}
// Clip the two-segment time square by the four relative AABB inequalities.
 // The extrema of its phase projection are attained at polygon vertices.
function unsafePhase(a,b){
 const u=[a.x1-a.x0,a.y1-a.y0],v=[b.x0-b.x1,b.y0-b.y1],p=[a.x0-b.x0,a.y0-b.y0],box=limits(a,b);
 let polygon=[[0,0],[1,0],[1,1],[0,1]];
 for(let k=0;k<2;k++)for(const sign of [1,-1]){
  const bound=sign===1?box[k+2]:-box[k],next=[];
  const distance=([x,y])=>bound-sign*(p[k]+u[k]*x+v[k]*y);
  for(let i=0;i<polygon.length;i++){
   const A=polygon[i],B=polygon[(i+1)%polygon.length],da=distance(A),db=distance(B);
   if(da>=0)next.push(A);
   if((da>=0)!==(db>=0)){const t=da/(da-db);next.push([lerp(A[0],B[0],t),lerp(A[1],B[1],t)]);}
  }
  polygon=next;if(!polygon.length)return null;
 }
 const values=polygon.map(([x,y])=>a.a-b.a+(a.b-a.a)*x-(b.b-b.a)*y);
 return [Math.min(...values),Math.max(...values)];
}
function feasiblePhaseCells(route,members,total,radius,policy,indices,repulsion){
 const own=reservations(route,0,total,radius,policy.blendTime),forbidden=[],events=[0,total];
 // A periodic overlap of two time intervals is a piecewise-affine
 // trapezoid. Accumulate its slope jumps once, instead of reconstructing
 // all shifted reservations at every candidate phase.
 const slopes=new Map(),centerEvents=new Map();
 let value=0,slope=0;
 const event=(map,t,v)=>{if(!map.has(t))map.set(t,[]);map.get(t).push(v);};
 const overlap=(a,b,weight)=>{
  if(!weight)return;
  value+=weight*Math.max(0,Math.min(a[1],b[1])-Math.max(a[0],b[0]));
  for(const [x,sign] of [[a[0]-b[1],1],[a[1]-b[1],-1],[a[0]-b[0],-1],[a[1]-b[0],1]]){
   const d=weight*sign,t=mod(x,total);
   if(t>0)slopes.set(t,(slopes.get(t)||0)+d);
   // Right-hand derivative at the origin, including the periodic copy.
   if(x<=0)slope+=d;
   if(x===-total)slope+=d;
  }
 };
 let rank=0;
 const addInterval=(lo,hi)=>{
  const span=hi-lo;if(span>=total){forbidden.push([0,total]);return;}
  if(span<=EPS)return;
  const a=mod(lo,total),b=a+span;
  if(b<=total)forbidden.push([a,b]);else forbidden.push([a,total],[0,b-total]);
 };
 for(const [name,as] of own){
  const index=indices.get(name),prior=repulsion*(1-members.reduce((n,m)=>n+(m.initial?1/(1+Math.abs(index-m.initial.index)):0),0));
  for(const a of as){
   const center=visibleSpan(a,true);if(!center)continue;
   events.push(...center);
   event(centerEvents,center[0],{rank,prior,delta:1});
   event(centerEvents,center[1],{rank,prior,delta:-1});
  }
  rank++;
  for(const member of members){
   const bs=member.reservations.get(name);if(!bs)continue;
   for(const a of as)for(const b of bs){
    // Shared visible time is piecewise linear in the phase even when
    // the spatial trajectories are disjoint.
    if(a.visible&&b.visible){
     for(const x of a.visible)for(const y of b.visible)events.push(mod(x-y,total));
     let weight=-repulsion/total;
     const c=contact(a,b,policy);
     if(c){
      weight+=c.weight/policy.gestureDuration;
      if(c.exchange)weight+=1/policy.gestureDuration;
     }
     overlap(a.visible,b.visible,weight);
    }
    // Swept AABB broad phase eliminates spatially disjoint segments.
    if(Math.min(a.x0,a.x1)+a.box[0]>Math.max(b.x0,b.x1)+b.box[2]||Math.min(b.x0,b.x1)+b.box[0]>Math.max(a.x0,a.x1)+a.box[2]||Math.min(a.y0,a.y1)+a.box[1]>Math.max(b.y0,b.y1)+b.box[3]||Math.min(b.y0,b.y1)+b.box[1]>Math.max(a.y0,a.y1)+a.box[3])continue;
    const interval=unsafePhase(a,b);
    if(interval)addInterval(...interval);
    if(a.stationary&&b.stationary){
     for(const t of [a.a-b.a,a.a-b.b,a.b-b.a,a.b-b.b])events.push(mod(t,total));
    }
   }
  }
 }
 forbidden.sort((a,b)=>a[0]-b[0]);
 const safe=[];let end=0;
 for(const [a,b] of forbidden){if(a>end+EPS)safe.push([end,a]);end=Math.max(end,b);}
 if(end<total-EPS)safe.push([end,total]);
 const cuts=[...new Set(events)].sort((a,b)=>a-b),result=[];
 const active=new Map();
 let position=0,cursor=0,prior=-repulsion;
 // The sweep visits each breakpoint once, including forbidden cells.
 // Center membership changes only at a center-visibility boundary.
 const scoreAt=t=>{
  while(cursor<cuts.length&&cuts[cursor]<=t){
   const cut=cuts[cursor++];
   value+=(cut-position)*slope;position=cut;
   slope+=slopes.get(cut)||0;
   const updates=centerEvents.get(cut);
   if(updates){
    for(const e of updates){
     const count=(active.get(e.rank)?.count||0)+e.delta;
     if(count>0)active.set(e.rank,{count,prior:e.prior});
     else active.delete(e.rank);
    }
    let first=Infinity;prior=-repulsion;
    for(const [r,v] of active)if(r<first){first=r;prior=v.prior;}
   }
  }
  return value+(t-position)*slope+prior;
 };
 const append=(lo,hi)=>{
  const span=hi-lo;
  result.push([lo,hi,scoreAt(lo+span/3),scoreAt(lo+2*span/3)]);
 };
 let i=0;
 for(const [lo,hi] of safe){
  while(i<cuts.length&&cuts[i]<=lo+EPS)i++;
  let a=lo;
  while(i<cuts.length&&cuts[i]<hi-EPS){
   const b=cuts[i++];if(b-a>EPS)append(a,b);a=b;
  }
  if(hi-a>EPS)append(a,hi);
 }
 return result;
}
function closeRoute(route,total,clips,policy){
 // Distribute time slack over existing stationary rest opportunities, not
 // a single long pause at the beginning of the world.
 const delta=total-route.duration;
 if(delta<EPS)return;
 const all=route.plan.flatMap(s=>s.segments.map(v=>({s,v}))).sort((a,b)=>a.v.at-b.v.at);
 const slots=all.filter(({v})=>clips[v.clip].unique===1&&v.from.angle===v.to.angle&&v.from.x===v.to.x&&v.from.y===v.to.y&&v.from.face===v.to.face);
 if(!slots.length){
  const portal=route.portals?.at(-1);
  if(portal)portal.duration+=delta;
  route.duration=total;return;
 }
 const chosen=new Set(slots.map(x=>x.v)),share=delta/slots.length;
 let offset=0;
 for(const {s,v} of all){
  v.at+=offset;
  if(chosen.has(v)){
   v.duration+=share;
   v.loop=true;
   offset+=share;
  }
 }
 for(const s of route.plan)s.segments.sort((a,b)=>a.at-b.at);
 // Derive portal times from the adjusted segment boundaries. Each walk
 // visits a surface once; idle padding must not desynchronize the portal.
 for(const portal of route.portals??[]){
  const surface=route.plan.find(s=>s.name===portal.from);
  const last=surface.segments.at(-1);
  portal.at=last.at+last.duration;
 }
 route.duration=total;
}
export function scheduleColony(routes,clips,unit,random,policy,surfaces,socialGraph){
 if(!routes.length)return {duration:0,members:[],socialSeconds:0,encounters:[],reactions:[],distribution:{surfaceSecondsByOccupancy:[]}};
 // Align all routes to one circular time domain, then sample permitted
 // offsets against the same swept body reservations.
 const total=Math.max(clips.idle_special.duration+policy.restTime,...routes.map(r=>Math.max(r.duration,r.alternative?.duration??0)));
 const radius=radiusOf(clips,unit)+.04;
 const idle=new Set(socialGraph.keys());
 const gestures=[...socialGraph.values()].flat(),gestureDuration=Math.min(...gestures.map(g=>g.duration));
 const reach=Math.max(...gestures.flatMap(g=>g.sequence.map(v=>clips[typeof v==='string'?v:v.clip].w)));
 policy={...policy,idle,socialReach:reach/unit,contactTime:1/Math.max(...Object.values(clips).map(c=>c.fps)),gestureDuration};
 for(const r of routes)closeRoute(r,total,clips,policy);
 const members=[];let socialSeconds=0;
 const indices=new Map(surfaces.map((s,i)=>[s.name,i]));
 // Geometric social prior derived from available habitat count. The Gibbs
 // cost accumulates once per pair: triple occupancy incurs three pair costs.
 const repulsion=Math.log1p(surfaces.length);

 for(const preferred of routes){
  // Social utility is continuous: genuine available encounters compete
  // with dispersion rather than being enabled by a fixed Bernoulli gate.
  // An optional visit may compete for an occupied habitat. Search its
  // alternative walk in the same time domain rather than discarding an actor.
  for(const route of [preferred,preferred.alternative].filter(Boolean)){
  if(route!==preferred)closeRoute(route,total,clips,policy);
  const evaluate=phase=>{
   const r=reservations(route,phase,total,radius,policy.blendTime);
   let social=0,exchange=0,shared=0;
   for(const member of members){
    const c=compare(r,member.reservations,policy);
    if(!c)return null;
    social+=c.social;exchange+=c.exchange;shared+=c.shared;
   }
   const initial=initialSurface(r,indices);
   let initialCrowding=0;
   if(initial)for(const m of members)if(m.initial)initialCrowding+=1/(1+Math.abs(initial.index-m.initial.index));
   const score=(initial?repulsion:-repulsion)-repulsion*(shared/total+initialCrowding)+(social+exchange)/policy.gestureDuration;
   return {phase,reservations:r,social,initial,start:initial?.name??null,score};
  };
  let best=null;
  if(route.startPhase!==undefined)best=evaluate(route.startPhase);
  else{
   // Exact integral of exp(a+b*t) on each event cell. Gumbel-max selects
   // a cell by integrated mass; inverse CDF selects a continuous phase.
   const cells=feasiblePhaseCells(route,members,total,radius,policy,indices,repulsion);
   let selected=null,bestMass=-Infinity;
   for(const [lo,hi,one,two] of cells){
    const span=hi-lo;
    const delta=3*(two-one),left=one-delta/3,right=left+delta,abs=Math.abs(delta);
    const logMass=Math.log(span)+Math.max(left,right)+(abs<Math.sqrt(Number.EPSILON)?0:Math.log(-Math.expm1(-abs)/abs));
    const u=Math.max(Number.EPSILON,random()),sample=logMass-Math.log(-Math.log(u));
    if(sample>bestMass){bestMass=sample;selected={lo,hi,delta};}
   }
   if(selected){
    const {lo,hi,delta}=selected,u=Math.max(Number.EPSILON,random());
    const x=Math.abs(delta)<Math.sqrt(Number.EPSILON)?u:delta>0?1+Math.log(u+(1-u)*Math.exp(-delta))/delta:Math.log1p(u*Math.expm1(delta))/delta;
    best=evaluate(lo+(hi-lo)*x);
   }
  }
  if(best){socialSeconds+=best.social;members.push({...route,...best,id:members.length});break;}
  }
 }
 const encounters=[],reactions=[],locked=new WeakSet(),windows=[];
 for(let i=0;i<members.length;i++)for(let j=0;j<i;j++){
  const A=members[i],B=members[j];
  for(const e of compare(A.reservations,B.reservations,policy)?.encounters??[]){
   encounters.push({actors:[A.id,B.id],surface:e.surface,at:e.lo,duration:e.hi-e.lo,distance:e.d});
   windows.push({...e,A,B});
  }
 }
 const plans=new Map(members.map(m=>[m,new Map(m.plan.map(p=>[p.name,p]))]));
 // Only an inserted gesture occupies its own interval. The untouched
 // remainder of the original stationary reservation remains available.
 const free=(member,span,name,lo,hi)=>{
  if(!idle.has(span.clip))return [];
  const surface=plans.get(member).get(name),segments=surface.segments;
  const local=mod(lo+member.phase,total),end=local+hi-lo;
  let left=0,right=segments.length;
  while(left<right){
   const mid=(left+right)>>1,v=segments[mid];
   if(v.at+v.duration<=local+EPS)left=mid+1;else right=mid;
  }
  const slots=[];
  for(let i=left;i<segments.length;i++){
   const v=segments[i];
   if(v.at>=end-EPS)break;
   if(locked.has(v)||!idle.has(v.clip))continue;
   const a=Math.max(local,v.at),b=Math.min(end,v.at+v.duration);
   if(b-a>EPS)slots.push({member,surface,v,local:a,lo:lo+a-local,hi:lo+b-local});
  }
  return slots;
 };
 const prepare=(slot,time,gesture)=>{
  const {member,surface,v}=slot,duration=gesture.duration;
  if(time<slot.lo-EPS||time+duration>slot.hi+EPS)return null;
  const start=slot.local+time-slot.lo;
  const pieces=[],occupied=[],left=start-v.at,right=v.at+v.duration-start-duration;
  if(left>EPS)pieces.push({...v,duration:left});
  let at=start;
  for(const item of gesture.sequence){
   const clip=typeof item==='string'?item:item.clip;
   const piece={...v,clip,at,duration:clips[clip].duration,loop:false,reverse:typeof item==='object'&&item.reverse};
   pieces.push(piece);occupied.push(piece);
   at+=clips[clip].duration;
  }
  if(right>EPS)pieces.push({...v,at:start+duration,duration:right});
  return {surface,v,pieces,occupied,member,time,gesture};
 };
 // Exposure belongs to individuals and their pair relation, not to the
 // whole population. Reciprocal responses favor comparable motion energy.
 const individual=new Map(),relations=new Map();
 const relation=(a,b)=>Math.min(a.id,b.id)+'|'+Math.max(a.id,b.id);
 const remember=(store,id,key)=>{
  if(!store.has(id))store.set(id,new Map());
  const use=store.get(id);use.set(key,(use.get(key)||0)+1);
 };
 const apply=(plan,source,kind)=>{
  const {surface,v,pieces,occupied,member,time,gesture}=plan;
  surface.segments.splice(surface.segments.indexOf(v),1,...pieces);
  for(const piece of occupied)locked.add(piece);
  const key=JSON.stringify(gesture.sequence);
  remember(individual,member.id,key);remember(relations,relation(member,source),key);
  reactions.push({actor:member.id,source:source.id,surface:surface.name,at:time,clip:typeof gesture.sequence[0]==='string'?gesture.sequence[0]:gesture.sequence[0].clip,sequence:gesture.sequence,duration:gesture.duration,kind});
 };
 const select=(slot,source,window,reply)=>{
  let best=-Infinity,chosen;
  const actorUse=individual.get(slot.member.id),pairUse=relations.get(relation(slot.member,source));
  for(const g of socialGraph.get(slot.v.clip)??[]){
   if(g.duration>window+EPS)continue;
   const key=JSON.stringify(g.sequence),exposure=(actorUse?.get(key)||0)+(pairUse?.get(key)||0);
   const coherence=reply?Math.min(g.activity,reply.activity)/Math.max(g.activity,reply.activity):1;
   const weight=g.activity*g.duration*coherence/(1+exposure);
   const score=Math.log(weight)-Math.log(-Math.log(Math.max(Number.EPSILON,random())));
   if(score>best){best=score;chosen=g;}
  }
  return chosen;
 };
 for(const e of windows.sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo))){
  const A=free(e.A,e.a,e.surface,e.lo,e.hi),B=free(e.B,e.b,e.surface,e.lo,e.hi);
  let joint=null,i=0,j=0;
  while(i<A.length&&j<B.length){
   const a=A[i],b=B[j],lo=Math.max(a.lo,b.lo),hi=Math.min(a.hi,b.hi);
   if(hi-lo>EPS&&(!joint||hi-lo>joint.hi-joint.lo))joint={a,b,lo,hi};
   if(a.hi<b.hi-EPS)i++;else if(b.hi<a.hi-EPS)j++;else{i++;j++;}
  }
  if(joint){
   const {a,b,lo,hi}=joint,span=hi-lo;
   const ga=select(a,e.B,span-gestureDuration),gb=ga&&select(b,e.A,span-ga.duration,ga);
   if(ga&&gb){
    const first=prepare(a,lo,ga),second=prepare(b,lo+ga.duration,gb);
    if(first&&second){apply(first,e.B,'initiate');apply(second,e.A,'respond');continue;}
   }
  }
  const singles=[...A.map(a=>[a,e.B]),...B.map(b=>[b,e.A])].sort((a,b)=>(b[0].hi-b[0].lo)-(a[0].hi-a[0].lo));
  for(const [slot,source] of singles){
   const g=select(slot,source,slot.hi-slot.lo),plan=g&&prepare(slot,slot.lo,g);
   if(plan){apply(plan,source,'acknowledge');break;}
  }
 }
 return {duration:total,members,socialSeconds,radius,encounters,reactions,distribution:occupancy(members,total)};
}
