import {T,esc} from './profile-render-primitives.mjs';
import {picture,details,anchor,nativeTable} from './profile-render-markup.mjs';
import {interactionCatalog,reactionLabels} from './profile-living-traces.mjs';
const t=(l,en,zh)=>T(l,en,zh);
const byKind=new Map(interactionCatalog.map(c=>[c[0],c]));
const label=(l,k)=>{const c=byKind.get(k);return c?c[2].split(' / ')[l==='en'?0:1]:k;};
const tr=(l,rows,cols=[t(l,'Metric','指标'),t(l,'Value','数值')])=>nativeTable(cols.map((label,i)=>({label,width:i?'35%':'65%',align:i?'right':'left'})),[{rows:rows.map(r=>r.map(v=>esc(String(v))))}]);
const reactionRail=(reactions)=>Object.entries(reactionLabels).filter(([k])=>(reactions[k]??0)>0)
 .map(([k,v])=>esc(v[0]+' '+reactions[k])).join(' &nbsp; ');
const record=(l,c,url)=>{
 const commentUrl=url+'#issuecomment-'+c.id,user=c.login?'@'+c.login:t(l,'Visitor','访客');
 const avatar=c.actor&&c.login?'<a href="'+esc('https://github.com/'+c.login)+'"><img src="https://avatars.githubusercontent.com/u/'+c.actor+'?s=64&amp;v=4" width="32" height="32" align="absmiddle" alt="'+esc(user)+'"></a> &nbsp; ':'';
 const author=c.owner?' &nbsp;<sub>'+t(l,'Author','作者')+'</sub>':'';
 const time=esc(c.at.slice(0,16).replace('T',' '))+' UTC',edited=c.updated!==c.at?' · '+t(l,'edited','已编辑'):'';
 const kinds=c.kinds.filter(k=>k!=='conversation');
 const gifts=kinds.filter(k=>byKind.get(k)?.[3]==='gift').map(k=>label(l,k));
 const topics=kinds.filter(k=>byKind.get(k)?.[3]!=='gift').map(k=>label(l,k));
 const parts=[gifts.length?t(l,'Gift: ','赠礼：')+gifts.join(' / '):'',...topics].filter(Boolean);
 const summary=parts.length?parts.join(' · '):t(l,'Joined the conversation','参与交流');
 const related=[c.attachments?t(l,c.attachments+' attachment(s)',c.attachments+' 个附件'):'',c.tasks?.total?t(l,c.tasks.done+'/'+c.tasks.total+' tasks',c.tasks.done+'/'+c.tasks.total+' 项完成'):''].filter(Boolean);
 const references=(c.replies??[]).map(id=>anchor('#'+id,url+'#issuecomment-'+id)).join(' ');
 const reply=references?' &nbsp;<sub>'+t(l,'In reply to','引用留言')+' '+references+'</sub>':'';
 const reactions=reactionRail(c.reactions);
 const actions=[reactions,anchor(t(l,'View / reply ↗','查看／回复 ↗'),commentUrl)].filter(Boolean).join(' &nbsp;·&nbsp; ');
 return '<p>'+avatar+'<strong>'+anchor(user,c.login?'https://github.com/'+c.login:commentUrl)+'</strong>'+author+' &nbsp;<sub>'+anchor(time+edited,commentUrl)+'</sub><br>\n'
  +esc([summary,...related].join(' · '))+reply+' &nbsp; <sub>'+actions+'</sub></p>';
};
const heading=(l,en,zh)=>'<h4>'+esc(t(l,en,zh))+'</h4>';
const empty=(l,en,zh)=>'<p>'+esc(t(l,en,zh))+'</p>';
const stat=(viewport,key)=>'TRACE_STAT_'+viewport+'_'+key;
const statRows=[
 ['population','Population','个体数量'],
 ['residents','Resident frogs','常驻个体'],
 ['explorers','Exploring frogs','自由探索个体'],
 ['visited','Habitats visited','已探索区域'],
 ['eligible','Reachable habitats','可达区域'],
 ['coverage','Habitat coverage','空间覆盖率'],
 ['moving','Movement time share','移动时间占比'],
 ['stationary','Longest stationary spell (s)','最长连续原地活动（秒）'],
 ['clips','Distinct motion clips used','使用的不同动作片段'],
 ['encounters','Encounters','模拟相遇'],
 ['social','Social responses','模拟社交响应'],
 ['period','Nominal cycle (s)','名义循环周期（秒）'],['resources','Placed resource kinds','已放置资源种类'],['discoveries','Resource visits','资源附近停留次数'],['remembered','Frogs remembering resources','具有资源记忆的奶蛙'],['rememberedVisitors','Remembered gift contributors','已记住的赠礼者'],['wearers','Gift accessory wearers','赠礼服饰穿戴者'],['resourceActions','Simulated resource actions','模拟资源行为'],['consumed','Food units consumed this cycle','本周期模拟消耗食物'],['foodStock','Remaining food units','剩余食物']
];
const metrics=new Map(statRows.map(([key,en,zh])=>[key,{en,zh}]));
const metricTable=(l,keys)=>nativeTable([{label:t(l,'Simulation','模拟活动'),width:'54%'},{label:t(l,'Desktop','桌面'),width:'23%',align:'right'},{label:t(l,'Mobile','移动'),width:'23%',align:'right'}],[{rows:keys.map(k=>[esc(metrics.get(k)[l]),stat('desktop',k),stat('mobile',k)])}]);
export function traceObservations(world){
 const out={};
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
  const remembered=Object.keys(w.resourceHistory?.next??{}).length;
  const rememberedVisitors=new Set(Object.values(w.resourceHistory?.next??{}).flatMap(row=>Object.values(row).map(r=>r.actor))).size;
  out[[w.file,w.viewport,w.theme].join('|')]={population:w.population,residents:w.members.filter(a=>a.home).length,explorers:w.members.filter(a=>!a.home).length,visited:w.visitedSurfaces,eligible:w.eligible,coverage:percent(w.visitedSurfaces,w.eligible),moving:percent(moving,elapsed),stationary:longest.toFixed(1),clips:clips.size,encounters:w.encounters.length,social:w.reactions.length,period:w.duration.toFixed(1),resources:w.resources?.length??0,discoveries:w.resourceVisits?.length??0,remembered,rememberedVisitors,wearers:w.giftedWardrobe?.length??0,resourceActions:w.resourceActions?.length??0,consumed:w.resourceActions?.filter(v=>v.verb==='consume').length??0,foodStock:Object.keys(world.model.activity.visitor.giftSources??{}).filter(k=>k.startsWith('food:')&&!w.resourceStock?.next?.[k]).length,resourcesByKind};
 }
 return out;
}
export function livingTracesSection(l,I,s){
 const L=(en,zh)=>t(l,en,zh),url=I.profileUrl+'/'+I.login+'/issues/'+s.issue;
 const overview=metricTable(l,['population','coverage','moving','encounters']);
 const motion=metricTable(l,['residents','explorers','visited','eligible','stationary','clips','social','period']);
 const resourceStats=metricTable(l,['resources','discoveries','resourceActions','remembered','rememberedVisitors','wearers','consumed','foodStock']);
 const real=tr(l,[[L('Commenting visitors','留言访客'),s.visitors],[L('Messages','留言'),s.comments],[L('Author replies','作者回复'),s.ownerReplies],[L('Issue reactions','主题表情'),s.reactionCount],[L('Comment reactions','留言表情'),s.commentReactions],[L('Recognized reply links','已识别引用关系'),s.replyCount],[L('Mention links','提及关系'),s.mentionCount],[L('Media attachments','媒体附件'),s.attachmentCount],[L('Visitor relationships','访客关系'),s.relationshipCount],[L('Identified reactors','已识别表情参与者'),s.reactors],[L('Reaction relationships','表情互动关系'),s.reactionRelationships],[L('Reaction identity coverage','表情身份解析覆盖率'),s.reactionIdentityCoverage],[L('Checklist items completed','已完成复选事项'),s.tasks.done+' / '+s.tasks.total],[L('Shared resources','共享资源'),s.knowledgeCount],[L('Code blocks','代码块'),s.structure.code],[L('Math markers','数学标记'),s.structure.math],[L('Tables','表格'),s.structure.tables],[L('Quoted lines','引用行'),s.structure.quotes],[L('Directed resident interactions','指定常驻个体互动'),Object.keys(s.targets).length]]);
 const audience=tr(l,[[L('Account followers','账号关注者'),s.audience.followers??'—'],[L('Profile stars','主页仓库 Star'),s.audience.stars??'—'],[L('Profile watchers','主页仓库 Watch'),s.audience.watchers??'—'],[L('Profile forks','主页仓库 Fork'),s.audience.forks??'—'],[L('Public activity participants','公开活动参与者'),s.audience.participants]]);
 const activityLabels={star:L('Stars','Star'),fork:L('Forks','Fork'),pullRequest:L('Pull requests','PR'),review:L('Reviews','审查'),reviewComment:L('Review comments','审查留言'),issue:L('Issues','Issue'),issueComment:L('Issue comments','Issue 留言'),discussion:L('Discussions','讨论'),discussionComment:L('Discussion comments','讨论留言')};
 const activityRows=Object.entries(s.audience.events).map(([kind,n])=>[activityLabels[kind]??kind,n]);
 const activityDetail=activityRows.length?'\n\n<p><sub>'+L('Recent public activity (GitHub event window)','近期公开活动（GitHub 事件窗口）')+'</sub></p>\n\n'+tr(l,activityRows):'';
 const response='<p>'+Object.entries(reactionLabels).map(([k,c])=>'<span>'+esc(c[0]+' '+c[l==='en'?1:2])+' <b>'+esc(String(s.reactionBreakdown[k]??0))+'</b></span>').join(' &nbsp;·&nbsp; ')+'</p>';
 const observed=interactionCatalog.filter(c=>s.counts[c[0]]).map(c=>[c[1]+' '+label(l,c[0]),s.counts[c[0]]]);
 const journal=s.recent.length?[...s.recent].reverse().map(c=>record(l,c,url)).join('\n\n'):empty(l,'No visitor messages yet. Be the first to leave a trace.','尚无访客留言，欢迎留下第一份印记。');
 const gifts=interactionCatalog.filter(c=>c[3]==='gift'&&s.inventory[c[0]]).map(c=>[c[1]+' '+label(l,c[0]),s.inventory[c[0]].count,s.inventory[c[0]].visitors]);
 const inventory=gifts.length?nativeTable([{label:L('Gift / received','礼物／赠送记录'),width:'48%',valign:'middle'},{label:L('Desktop','桌面'),width:'26%',align:'right'},{label:L('Mobile','移动'),width:'26%',align:'right'}],[{rows:interactionCatalog.filter(c=>c[3]==='gift'&&s.inventory[c[0]]).map(c=>{
 const row=s.inventory[c[0]],name=c[1]+' '+label(l,c[0]);
 const count=esc(L(row.count+' records · '+row.visitors+' donors',row.count+' 份记录 · '+row.visitors+' 位赠送者'));
 const device=v=>'<b>TRACE_RESOURCE_'+v+'_'+c[0]+'</b> '+L('visits','次停留')+'<br><sub>TRACE_ACTION_'+v+'_'+c[0]+' '+L('actions','次行为')+'</sub>';
 return [anchor(name,url+'#issuecomment-'+row.source)+'<br><sub>'+count+'</sub>',device('desktop'),device('mobile')];
 })}]):empty(l,'No gifts yet.','暂无礼物。');
 const knowledge=s.knowledge.length?s.knowledge.map(r=>'<p>'+anchor(r.label,r.url)+' &nbsp; <sub>'+anchor(L('Source','来源'),url+'#issuecomment-'+r.comment)+'</sub></p>').join('\n')+(s.knowledgeCount>s.knowledge.length?'<p><sub>'+anchor(L('More shared resources in the conversation ↗','在讨论中查看其他分享 ↗'),url)+'</sub></p>':''):empty(l,'No shared resources yet.','暂无分享资源。');
 const issueRail=reactionRail(s.issueReactions);
 const discussion='<p><strong>'+L('Conversation','留言区')+'</strong> &nbsp;<sub>'+esc(String(s.comments))+' '+L(s.comments===1?'comment':'comments','条留言')+(s.visitors?' · '+esc(String(s.visitors))+' '+L('visitors','位访客'):'')+' &nbsp;·&nbsp; '+anchor(L('Open on GitHub ↗','在 GitHub 中查看 ↗'),url)+'</sub>'
  +(issueRail?'<br><sub>'+issueRail+' &nbsp;·&nbsp; '+anchor(L('React ↗','添加表情 ↗'),url)+'</sub>':'')+'</p>';
 const feed=s.recent.length?
  '<p><sub>'+L('Recent comments · summaries of public activity','近期留言 · 公开互动摘要')+'</sub></p>\n\n'+journal:
  '<p align="center"><sub>'+L('Be the first to leave a comment.','欢迎留下第一条留言。')+'</sub></p>';
 const observedSummary='<p><sub>'+L('Published simulation · desktop and mobile reference trajectories (dark theme)','已发布模拟 · 桌面与移动端深色主题参考轨迹')+'</sub></p>';
 const community=details(L('GitHub interactions','GitHub 互动明细'),real+'\n\n'+response+(observed.length?'\n\n'+tr(l,observed):''));
 const network=details(L('Public GitHub activity','公开 GitHub 活动'),audience+activityDetail);
 const gardenNote='<p><sub>'+L('Resource actions are simulated from scheduled gestures. Stock and trajectories are independent by device and language.','资源行为由原生动作驱动模拟。不同设备、语言的库存及轨迹各自独立。')+'</sub></p>';
 return [
  picture('living-traces-'+l,L('Living Traces','生命印记')),
  discussion,
  feed,
  picture('living-traces-comment-'+l,L('Open the GitHub comment editor','打开 GitHub 评论编辑器'),url+'#issue-comment-box'),
  gifts.length?picture('living-traces-habitat-'+l,L('Visitor garden — gifts from the conversation','访客花园 — 来自留言的礼物')):'',
  details(L('Colony observatory','群落生态观测'),observedSummary+'\n\n'+overview+'\n\n'+details(L('Motion and social dynamics','运动与社会行为'),motion)+'\n\n'+community+'\n\n'+network),
  details(L('Gifts and discoveries','礼物与发现')+(gifts.length?' · '+gifts.length+' '+L('kinds','类礼物'):'')+(s.knowledgeCount?' · '+s.knowledgeCount+' '+L('shared resources','份共享资源'):''),inventory+(gifts.length?'\n\n'+gardenNote+'\n\n'+details(L('Resource lifecycle and memory','资源生命周期与记忆'),resourceStats):'')+'\n\n'+heading(l,'Shared knowledge','共享知识')+'\n\n'+knowledge)

 ].filter(Boolean).join('\n\n');
}
export function populateTraceStatistics(pages,observations){
 return pages.map(([file,markup])=>[file,markup.replace(/TRACE_STAT_(desktop|mobile)_([a-zA-Z]+)/g,(_,viewport,key)=>esc(String(observations[[file,viewport,'dark'].join('|')]?.[key]??'—'))).replace(/TRACE_RESOURCE_(desktop|mobile)_([a-z]+)/g,(_,viewport,kind)=>esc(String(observations[[file,viewport,'dark'].join('|')]?.resourcesByKind?.[kind]?.visits??0))).replace(/TRACE_ACTION_(desktop|mobile)_([a-z]+)/g,(_,viewport,kind)=>esc(String(observations[[file,viewport,'dark'].join('|')]?.resourcesByKind?.[kind]?.actions??0)))]);
}
