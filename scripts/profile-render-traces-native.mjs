import {T,esc} from './profile-render-primitives.mjs';
import {picture} from './profile-render-markup.mjs';
import {interactionCatalog,reactionLabels,subtitle} from './profile-living-traces.mjs';
const t=(l,en,zh)=>T(l,en,zh);
const byKind=new Map(interactionCatalog.map(c=>[c[0],c]));
const label=(l,k)=>{const c=byKind.get(k);return c?c[2].split(' / ')[l==='en'?0:1]:k;};
const reactions=values=>Object.entries(reactionLabels).filter(([k])=>(values[k]??0)>0).map(([k,v])=>v[0]+' '+values[k]).join(' · ');
const invitations=[['food','Feed','投喂'],['toy','Play','玩耍'],['keepsake','Gift','赠礼'],['affection','Pet','摸摸'],['book','Share','分享']];
export function traceFeedback(world){
 const w=world.worlds[0],out={};
 const update=(source,kind,status)=>{if(!source)return;const byKind=out[source]??={};const ranks={placed:0,visited:1,worn:2,consumed:2};if(!byKind[kind]||ranks[status]>ranks[byKind[kind]])byKind[kind]=status;};
 for(const r of w.resources??[])update(r.source,r.kind,'placed');
 for(const rows of Object.values(w.resourceHistory?.next??{}))for(const r of Object.values(rows))update(r.source,r.kind,'visited');
 for(const [key,r] of Object.entries(w.resourceStock?.next??{}))update(Number(key.split(':')[1]),'food','consumed');
 for(const r of w.giftedWardrobe??[])update(r.source,r.kind,'worn');
 return out;
}
export function traceEntries(l,s){
 const L=(a,b)=>t(l,a,b),count=L(s.comments+' '+(s.comments===1?'comment':'comments'),s.comments+' 条留言');
 const out=[{key:'intro',title:L('Living Traces','生命印记'),description:subtitle[l],count,reactions:reactions(s.issueReactions),action:L('Leave a comment ↗','留下留言 ↗'),invitations:invitations.map(([kind,en,zh])=>({kind,label:L(en,zh)})),inviteLabel:L('Comment to interact','留言即可互动'),empty:s.recent.length?'':L('Be the first to leave a trace.','欢迎留下第一份印记。')}];
 for(const c of s.recent){
  const kinds=c.kinds.filter(k=>k!=='conversation'),gifts=kinds.filter(k=>byKind.get(k)?.[3]==='gift').map(k=>label(l,k)),topics=kinds.filter(k=>byKind.get(k)?.[3]!=='gift').map(k=>label(l,k));
  const feedback=Object.entries(s.feedback?.[c.id]??{}).map(([kind,status])=>({kind,label:label(l,kind)+' · '+({placed:L('placed','已放置'),visited:L('discovered','已发现'),worn:L('worn','已穿戴'),consumed:L('consumed','已消耗')}[status])}));
  const pendingGifts=kinds.filter(k=>byKind.get(k)?.[3]==='gift'&&!feedback.some(f=>f.kind===k)).map(k=>label(l,k));
  const parts=[gifts.length?L('Gift: ','赠礼：')+gifts.join(' / '):'',...topics].filter(Boolean);
  const summary=parts.length?parts.join(' · '):L('Joined the conversation','参与交流');
  const related=[c.attachments?L(c.attachments+' attachment(s)',c.attachments+' 个附件'):'',c.tasks?.total?L(c.tasks.done+'/'+c.tasks.total+' tasks',c.tasks.done+'/'+c.tasks.total+' 项完成'):'',c.replies?.length?L('Reply to ','回复 ')+c.replies.map(id=>'#'+id).join(', '):''].filter(Boolean);
  out.push({key:'comment-'+c.id,id:c.id,actor:c.actor,login:c.login??L('Visitor','访客'),owner:c.owner?L('Author','作者'):'',date:c.at.slice(0,10)+(c.updated!==c.at?L(' · edited',' · 已编辑'):''),summary:c.preview||[summary,...related].join(' · '),context:c.preview?[pendingGifts.length?L('Gift: ','赠礼：')+pendingGifts.join(' / '):'',...topics,...related].filter(Boolean).join(' · '):'',feedback,feedbackLabel:L('Simulated','模拟'),reactions:reactions(c.reactions),action:L('Reply ↗','回复 ↗')});
 }
 if(s.comments>s.recent.length)out.push({key:'more',action:L('View all comments ↗','查看全部留言 ↗')});
 return out;
}
export function traceObservations(world){
 const out={},authoritative=world.worlds[0];
 const remembered=Object.keys(authoritative.resourceHistory?.next??{}).length;
 const rememberedVisitors=new Set(Object.values(authoritative.resourceHistory?.next??{}).flatMap(row=>Object.values(row).map(r=>r.actor))).size;
 const consumed=authoritative.resourceActions?.filter(v=>v.verb==='consume').length??0;
 const foodStock=Object.keys(world.model.activity.visitor.giftSources??{}).filter(k=>k.startsWith('food:')&&!authoritative.resourceStock?.next?.[k]).length;
 for(const w of world.worlds){
  let elapsed=0,moving=0,longest=0;
  const clips=new Set();
  for(const s of w.surfaces){
   let run=0,end=-Infinity;
   for(const v of s.intervals){
    clips.add(v.clip);elapsed+=v.duration;
    const moves=v.from.x!==v.to.x||v.from.y!==v.to.y;
    if(moves){moving+=v.duration;run=0;}
    else{run=(Math.abs(end-v.at)<1e-5?run:0)+v.duration;longest=Math.max(longest,run);}
    end=v.at+v.duration;
   }
  }
  const percent=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
  const resourcesByKind={};for(const r of w.resources??[])resourcesByKind[r.kind]={visits:0,seconds:0,actions:0};
  for(const visit of w.resourceVisits??[]){const row=resourcesByKind[visit.kind];if(row){row.visits++;row.seconds+=visit.seconds;}}
  for(const v of w.resourceActions??[]){const row=resourcesByKind[v.kind];if(row)row.actions++;}
  out[[w.file,w.viewport,w.theme].join('|')]={population:w.population,residents:w.members.filter(a=>a.home).length,explorers:w.members.filter(a=>!a.home).length,visited:w.visitedSurfaces,eligible:w.eligible,coverage:percent(w.visitedSurfaces,w.eligible),moving:percent(moving,elapsed),stationary:longest.toFixed(1),clips:clips.size,encounters:w.encounters.length,social:w.reactions.length,period:w.duration.toFixed(1),resources:w.resources?.length??0,discoveries:w.resourceVisits?.length??0,remembered,rememberedVisitors,wearers:authoritative.giftedWardrobe?.length??0,resourceActions:w.resourceActions?.length??0,consumed,foodStock,resourcesByKind};
 }
 return out;
}
export function livingTracesSection(l,I,s){
 const url=I.profileUrl+'/'+I.login+'/issues/'+s.issue;
 const slices=traceEntries(l,s).map(e=>{
  const alt=e.key==='intro'?[e.title,e.description,e.inviteLabel,...e.invitations.map(v=>v.label),e.count,e.reactions,e.action,e.empty].filter(Boolean).join(' · '):e.key==='more'?e.action:[e.login,e.owner,e.date,e.summary,e.context,e.feedback.length?e.feedbackLabel+': '+e.feedback.map(v=>v.label).join(' · '):'',e.reactions,e.action].filter(Boolean).join(' · ');
  const href=e.key==='intro'?url+'#issue-comment-box':e.key==='more'?url:url+'#issuecomment-'+e.id;
  return picture('living-traces-card-'+e.key+'-'+l,alt,href,{inline:true});
 });
 return '<p id="living-traces" align="center">'+slices.join('')+'</p>';
}
