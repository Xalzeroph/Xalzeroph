import {giftKinds} from './profile-living-traces.mjs';
import {design,svg,text,line,fmt,T,esc} from './profile-render-primitives.mjs';
const kindIndex=new Map(giftKinds.map((c,i)=>[c[0],i]));
export const resourceKinds=inventory=>giftKinds.filter(c=>inventory[c[0]]?.count>0).map(c=>({kind:c[0],label:c[2],...inventory[c[0]]}));
const label=(l,item)=>item.label.split(' / ')[l==='en'?0:1];
export function resourceHabitatArt(l,theme,mobile){
 const {w,t,ty,g}=design(theme,mobile,'identity');
 const h=Math.ceil(g.titleLead+g.bodyLead+g.section+g.titleLead);
 return svg(w,h,T(l,'Visitor garden','访客花园'),
  text(g.inline,g.inline+ty.heading,T(l,'Visitor garden','访客花园'),ty.heading,t.ink,{weight:650})
  +text(w-g.inline,g.inline+ty.heading,T(l,'Gifts from the conversation','来自留言的礼物'),ty.note,t.muted,{anchor:'end'})
  +line(g.inline,h-g.fine,w-g.inline,h-g.fine,t.line,1,.4));
}
export function resourceSites(s,inventory,history,date,activeSources={}){
 const entries=resourceKinds(inventory),g=s.geometry;
 const prior=history?.date===date?history.baseline:history?.next,exposure={},personal={};
 for(const [identity,row] of Object.entries(prior??{}))for(const [key,record] of Object.entries(row)){if(record?.kind&&activeSources[key]===record.actor){exposure[record.kind]=(exposure[record.kind]??0)+record.days;(personal[record.kind]??={})[identity]=((personal[record.kind]??{})[identity]??0)+record.days;}}
 if(!entries.length||g.floor<g.height)return [];
 // Disjoint object footprints on a shared reachable ground rail. Actors retain the original collision reservations.
 const span=g.hi-g.lo,cell=span/entries.length;
 const radius=Math.min(g.halfWidth/2,cell/4,(g.floor-g.ceiling)/5);
 if(!(radius>0))return [];
 return entries.map((item,i)=>{
  const x=g.lo+cell*(i+.5),reach=g.halfWidth+radius;
  const age=Math.max(0,(Date.parse(date)-Date.parse(item.first))/86400000);return {...item,growth:item.kind==='plant'?1-1/(1+age+item.count):null,x,y:g.floor-g.bottom,radius,perch:Math.max(g.lo+g.halfWidth,Math.min(g.hi-g.halfWidth,x-reach)),reach,index:kindIndex.get(item.kind),exposure:exposure[item.kind]??0,personal:personal[item.kind]??{}};
 });
}
export function chooseResourcePerch(s,lo,hi,random,identity){
 const sites=s.resources??[];
 if(!sites.length)return lo+(hi-lo)*random();
 // A regular free-space opportunity competes with real resource evidence.
 // No imposed visitation quota; repeated gifts have diminishing influence.
 const weight=r=>Math.log1p(r.weight??r.count)/(1+Math.log1p(r.exposure??0)+Math.log1p(r.personal?.[identity]??0));
 let mass=1;for(const r of sites)mass+=weight(r);
 let u=random()*mass;
 if(u<1)return lo+(hi-lo)*random();u--;
 for(const r of sites){u-=weight(r);if(u<=0)return Math.max(lo,Math.min(hi,r.perch));}
 return lo+(hi-lo)*random();
}
// Original lightweight material illustrations: model-space geometry scaled
// to body envelope, not external image downloads or font-dependent emoji.
const art={
 food:'<path d="M-8 -13Q0 -16 8 -13Q11 -7 0 0Q-11 -7 -8 -13Z" fill="#dc6259" stroke="#ac4942"/><path d="M0 -15L-5 -18L-4 -12L0 -13L5 -18L4 -12Z" fill="#5a9561"/><g fill="#ffe6a0"><circle cx="-3" cy="-9" r=".8"/><circle cx="3" cy="-9" r=".8"/><circle cx="0" cy="-5" r=".8"/></g>',
 plant:'<path d="M-7 -6H7L5 0H-5Z" fill="#bb8460" stroke="#876046"/><path d="M0 -6V-17M0 -11Q-8 -15 -7 -9Q-3 -7 0 -11M0 -14Q7 -18 7 -12Q3 -10 0 -14" fill="#639a70" stroke="#477e54" stroke-width="1.3"/><g fill="#eac167"><circle cx="0" cy="-20" r="3"/><circle cx="-3" cy="-18" r="3"/><circle cx="3" cy="-18" r="3"/></g><circle cx="0" cy="-18" r="2" fill="#a2704b"/>',
 toy:'<circle cy="-8" r="8" fill="#6ea9c7" stroke="#52778a"/><path d="M-7 -12Q1 -16 7 -12M-7 -4Q0 -8 7 -4M0 -16Q-5 -8 0 0" stroke="#f3deb0" stroke-width="1.4" fill="none"/><ellipse cx="-3" cy="-12" rx="2" ry="1.3" fill="#dceef4" opacity=".8"/>',
 book:'<path d="M-10 -12L0 -15L10 -12V-2L0 0L-10 -2Z" fill="#7390b6" stroke="#526683"/><path d="M-9 -11L0 -13L9 -11V-3L0 -1L-9 -3Z" fill="#f2e6d0"/><path d="M0 -13V-1M-7 -8L-2 -9M2 -9L7 -8M-7 -5L-2 -6M2 -6L7 -5" fill="none" stroke="#a59b8c" stroke-width=".8"/>',
 clothing:'<path d="M-8 -3Q-4 -5 -4 -13Q0 -16 4 -13Q4 -5 8 -3L9 0H-9Z" fill="#9b7fb5" stroke="#665680"/><path d="M-5 -5Q0 -2 5 -5V-8Q0 -5 -5 -8Z" fill="#d5bc7c"/><path d="M-2 -13L-2 -7" stroke="#cdb6dc" stroke-width="1.2"/>',
 facility:'<path d="M-10 -11L0 -20L10 -11L8 -9H-8Z" fill="#b97767" stroke="#86594d"/><path d="M-8 -10H8V0H-8Z" fill="#d7c29a" stroke="#9d8c70"/><path d="M-2 0V-7H3V0M-6 -7H-3V-4H-6Z" fill="#7e8d8e"/>',
 keepsake:'<path d="M0 -18L3 -12L10 -11L5 -6L6 0L0 -3L-6 0L-5 -6L-10 -11L-3 -12Z" fill="#e5ba65" stroke="#ae873f"/><path d="M0 -15L1 -10L6 -10L2 -7L3 -3L0 -5" fill="none" stroke="#f8e7ae" stroke-width="1.1"/>'
};
export function resourceLayer(s,theme){
 const sites=s.resources??[];
 return sites.map(r=>{
  const scale=r.radius/10;
  return '<g data-naiwa-resource="'+esc(r.kind)+'" transform="translate('+fmt(r.x)+' '+fmt(r.y)+') scale('+fmt(scale)+')" aria-hidden="true"><title>'+esc(r.kind+' · '+r.count+' gift records')+'</title><ellipse cx="0" cy="0" rx="11" ry="2.5" fill="'+(theme==='dark'?'#000':'#374151')+'" opacity=".22"/>'+(r.kind==='plant'?art.plant.replace('<path d="M0 -6','<g transform="translate(0 -6) scale(1 '+fmt(.5+.5*r.growth)+') translate(0 6)"><path d="M0 -6')+'</g>':art[r.kind])+'</g>';
 }).join('');
}
// Observe real realized trajectories, not proposed or rejected routes.
// A stationary upright interval at a resource's accessible interaction
// distance is evidence of a visit, not evidence of eating or wearing.
export function observeResources(surfaces,members,rename=x=>x){
 const byName=new Map(surfaces.filter(s=>s.resources?.length).map(s=>[s.name,s]));
 const observations=[];
 for(const member of members)for(const part of member.plan){
  const surface=byName.get(rename(part.name));if(!surface)continue;
  const seen=new Map();
  for(const v of part.segments){
   if(v.from.angle!==0||v.to.angle!==0||v.from.x!==v.to.x||v.from.y!==v.to.y)continue;
   let nearest=null,distance=Infinity;
   for(const r of surface.resources){
    const dx=Math.abs(v.from.x-r.x),dy=Math.abs(v.from.y-surface.geometry.floor);
    if(dx>r.reach+surface.geometry.radius||dy>surface.geometry.bottom+1||dx>=distance)continue;
    nearest=r;distance=dx;
   }
   if(nearest){
    const r=nearest,old=seen.get(r.kind);
    if(old){old.seconds+=v.duration;old.clips.add(v.clip);}
    else seen.set(r.kind,{kind:r.kind,identity:member.identity,actor:member.id,surface:surface.name,source:r.source,sourceActor:r.sourceActor,at:v.at,seconds:v.duration,clips:new Set([v.clip])});
   }
  }
  for(const v of seen.values())observations.push({...v,clips:[...v.clips]});
 }
 return observations;
}
// Advance once per publication date. Recompiling the same date replaces
// that day's evidence; withdrawn gift categories lose current memory.
export function resourceMemory(previous,date,activeSources,observations){
 const baseline={};
 for(const [identity,rows] of Object.entries(previous?.date===date?previous.baseline??{}:previous?.next??{})){
  const retained=Object.fromEntries(Object.entries(rows).filter(([key,r])=>r&&activeSources[key]===r.actor));
  if(Object.keys(retained).length)baseline[identity]=retained;
 }
 const next=Object.fromEntries(Object.entries(baseline).map(([id,rows])=>[id,{...rows}]));
 const current=new Map();
 for(const v of observations){
  const key=v.kind+':'+v.source;if(activeSources[key]!==v.sourceActor)continue;
  const id=JSON.stringify([v.identity,key]);
  const old=current.get(id);if(old)old.seconds+=v.seconds;
  else current.set(id,{identity:v.identity,key,kind:v.kind,source:v.source,actor:v.sourceActor,seconds:v.seconds});
 }
 for(const v of current.values()){
  const row=next[v.identity]??={},prior=row[v.key];
  row[v.key]={kind:v.kind,source:v.source,actor:v.actor,days:(prior?.days??0)+1,seconds:(prior?.seconds??0)+v.seconds,last:date};
 }
 return {date,baseline,next};
}

// A representative clothing gift can be worn on the next published
// period by one free explorer with actual prior encounter evidence.
// The permanent residents retain their established role costumes.
export function giftedWardrobe(members,history,date,inventory,wearables){
 const prior=history?.date===date?history.baseline:history?.next;
 const result=new Map(),used=new Set();
 for(const [kind,role] of Object.entries(wearables)){
  const item=inventory[kind];if(!item)continue;
  let selected=null,evidence=null;
  for(const m of members){
   if(m.role||used.has(m.identity))continue;
   const record=prior?.[m.identity]?.[kind+':'+item.source];
   if(!record||record.actor!==item.sourceActor)continue;
   if(!evidence||record.days>evidence.days||(record.days===evidence.days&&record.seconds>evidence.seconds)||(record.days===evidence.days&&record.seconds===evidence.seconds&&m.identity<selected.identity)){selected=m;evidence=record;}
  }
  if(selected){used.add(selected.identity);result.set(selected.identity,{role,kind,source:item.source,actor:item.sourceActor});}
 }
 return result;
}
