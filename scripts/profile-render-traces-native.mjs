import {T,esc} from './profile-render-primitives.mjs';
import {anchor,nativeTable} from './profile-render-markup.mjs';
import {interactionCatalog,reactionLabels,subtitle} from './profile-living-traces.mjs';
const t=(l,en,zh)=>T(l,en,zh);
const byKind=new Map(interactionCatalog.map(c=>[c[0],c]));
const label=(l,k)=>{const c=byKind.get(k);return c?c[2].split(' / ')[l==='en'?0:1]:k;};
const reactionRail=(reactions)=>Object.entries(reactionLabels).filter(([k])=>(reactions[k]??0)>0)
 .map(([k,v])=>esc(v[0]+' '+reactions[k])).join(' &nbsp; ');
const record=(l,c,url)=>{
 const commentUrl=url+'#issuecomment-'+c.id,user=c.login?'@'+c.login:t(l,'Visitor','访客');
 const avatar=c.actor&&c.login?'<a href="'+esc('https://github.com/'+c.login)+'"><img src="https://avatars.githubusercontent.com/u/'+c.actor+'?s=64&amp;v=4" width="24" height="24" align="absmiddle" alt="'+esc(user)+'"></a> &nbsp; ':'';
 const author=c.owner?' &nbsp;<sub>'+t(l,'Author','作者')+'</sub>':'';
 const time=c.at.slice(0,10),edited=c.updated!==c.at?' · '+t(l,'edited','已编辑'):'';
 const kinds=c.kinds.filter(k=>k!=='conversation');
 const gifts=kinds.filter(k=>byKind.get(k)?.[3]==='gift').map(k=>label(l,k));
 const topics=kinds.filter(k=>byKind.get(k)?.[3]!=='gift').map(k=>label(l,k));
 const parts=[gifts.length?t(l,'Gift: ','赠礼：')+gifts.join(' / '):'',...topics].filter(Boolean);
 const summary=parts.length?parts.join(' · '):t(l,'Joined the conversation','参与交流');
 const related=[c.attachments?t(l,c.attachments+' attachment(s)',c.attachments+' 个附件'):'',c.tasks?.total?t(l,c.tasks.done+'/'+c.tasks.total+' tasks',c.tasks.done+'/'+c.tasks.total+' 项完成'):''].filter(Boolean);
 const references=(c.replies??[]).map(id=>anchor('#'+id,url+'#issuecomment-'+id)).join(' ');
 const reply=references?' &nbsp;<sub>'+t(l,'In reply to','引用留言')+' '+references+'</sub>':'';
 const reactions=reactionRail(c.reactions);
 const actions=[reactions,anchor(t(l,'Reply ↗','回复 ↗'),commentUrl)].filter(Boolean).join(' &nbsp;·&nbsp; ');
 return '<p>'+avatar+'<strong>'+anchor(user,c.login?'https://github.com/'+c.login:commentUrl)+'</strong>'+author+' &nbsp;<sub>'+anchor(time+edited,commentUrl)+'</sub><br>\n'
  +esc([summary,...related].join(' · '))+reply+' &nbsp; <sub>'+actions+'</sub></p>';
};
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
 const L=(en,zh)=>t(l,en,zh),url=I.profileUrl+'/'+I.login+'/issues/'+s.issue;
 const count=L(s.comments+' '+(s.comments===1?'comment':'comments'),s.comments+' 条留言');
 const issueRail=reactionRail(s.issueReactions);
 const title='<strong>'+L('Living Traces','生命印记')+'</strong>';
 const intro=title+'<br><sub>'+esc(subtitle[l])+'</sub>';
 const action=anchor(L('Leave a comment ↗','留下留言 ↗'),url+'#issue-comment-box');
 const toolbar='<br><sub>'+anchor(count,url)+(issueRail?' &nbsp;·&nbsp; '+issueRail:'')+' &nbsp;·&nbsp; <strong>'+action+'</strong></sub>';
 const feed=s.recent.length?s.recent.map(c=>record(l,c,url)).join('\n'):'<p><sub>'+L('Be the first to leave a trace.','欢迎留下第一份印记。')+'</sub></p>';
 const more=s.comments>s.recent.length?'<p align="right"><sub>'+anchor(L('View all comments ↗','查看全部留言 ↗'),url)+'</sub></p>':'';
 const portrait='<img src="./assets/naiwa/living-traces-original.webp" width="84" alt="'+L('Milky Frog','奶蛙')+'">';
 return nativeTable([{label:'',width:'20%',align:'center',valign:'middle'},{label:'',width:'80%',align:'left',valign:'top'}],[{rows:[[portrait,'<p>'+intro+toolbar+'</p>'+feed+more]]}],{header:false,id:'living-traces'});
}
