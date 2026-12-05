import {T,esc} from './profile-render-primitives.mjs';
import {picture,details,anchor,nativeTable} from './profile-render-markup.mjs';
import {interactionCatalog,reactionLabels} from './profile-living-traces.mjs';
const t=(l,en,zh)=>T(l,en,zh);
const byKind=new Map(interactionCatalog.map(c=>[c[0],c]));
const label=(l,k)=>{const c=byKind.get(k);return c?c[2].split(' / ')[l==='en'?0:1]:k;};
const tr=(l,rows,cols=[t(l,'Metric','指标'),t(l,'Value','数值')])=>nativeTable(cols.map((label,i)=>({label,width:i?'35%':'65%',align:i?'right':'left'})),[{rows:rows.map(r=>r.map(v=>esc(String(v))))}]);
const record=(l,c,url)=>'<p><strong>'+anchor(c.login?'@'+c.login:t(l,'Visitor','访客'),url+'#issuecomment-'+c.id)+'</strong> &nbsp; <sub>'+esc(c.at.slice(0,16).replace('T',' '))+' UTC'+(c.owner?' · '+t(l,'Author','作者'):'')+'</sub><br>'+esc(c.kinds.map(k=>label(l,k)).join(' · '))+' &nbsp; '+anchor(t(l,'View original','查看原文'),url+'#issuecomment-'+c.id)+'</p>';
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
 ['period','Nominal cycle (s)','名义循环周期（秒）']
];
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
  out[[w.file,w.viewport,w.theme].join('|')]={population:w.population,residents:w.members.filter(a=>a.home).length,explorers:w.members.filter(a=>!a.home).length,visited:w.visitedSurfaces,eligible:w.eligible,coverage:percent(w.visitedSurfaces,w.eligible),moving:percent(moving,elapsed),stationary:longest.toFixed(1),clips:clips.size,encounters:w.encounters.length,social:w.reactions.length,period:w.duration.toFixed(1)};
 }
 return out;
}
export function livingTracesSection(l,I,s){
 const L=(en,zh)=>t(l,en,zh),url=I.profileUrl+'/'+I.login+'/issues/'+s.issue;
 const stats='<table width="100%"><thead><tr><th align="left">'+L('Simulated activity','模拟活动')+'</th><th align="right">'+L('Desktop','桌面')+'</th><th align="right">'+L('Mobile','移动')+'</th></tr></thead><tbody>'+statRows.map(([k,en,zh])=>'<tr><td>'+esc(L(en,zh))+'</td><td align="right">'+stat('desktop',k)+'</td><td align="right">'+stat('mobile',k)+'</td></tr>').join('\n')+'</tbody></table>';
 const real=tr(l,[[L('Commenting visitors','留言访客'),s.visitors],[L('Messages','留言'),s.comments],[L('Author replies','作者回复'),s.ownerReplies],[L('Issue reactions','主题表情'),s.reactionCount],[L('Comment reactions','留言表情'),s.commentReactions],[L('Recognized reply links','已识别引用关系'),s.replyCount],[L('Mention links','提及关系'),s.mentionCount],[L('Media attachments','媒体附件'),s.attachmentCount],[L('Visitor relationships','访客关系'),s.relationshipCount]]);
 const response=tr(l,Object.entries(reactionLabels).map(([k,c])=>[c[0]+' '+c[l==='en'?1:2],(s.reactionBreakdown[k]??0)]),[L('Reaction','表情'),L('Count','次数')]);
 const observed=interactionCatalog.filter(c=>s.counts[c[0]]).map(c=>[c[1]+' '+label(l,c[0]),s.counts[c[0]]]);
 const journal=s.recent.length?s.recent.map(c=>record(l,c,url)).join('\n\n'):empty(l,'No visitor messages yet. Be the first to leave a trace.','尚无访客留言，欢迎留下第一份印记。');
 const gifts=interactionCatalog.filter(c=>c[3]==='gift'&&s.inventory[c[0]]).map(c=>[c[1]+' '+label(l,c[0]),s.inventory[c[0]].count,s.inventory[c[0]].visitors]);
 const inventory=gifts.length?'<table width="100%"><thead><tr><th align="left">'+L('Gift category','礼物类别')+'</th><th align="right">'+L('Records','记录')+'</th><th align="right">'+L('Contributors','赠送者')+'</th></tr></thead><tbody>'+gifts.map(g=>'<tr>'+g.map((v,i)=>'<td'+(i?' align="right"':'')+'>'+esc(String(v))+'</td>').join('')+'</tr>').join('\n')+'</tbody></table>':empty(l,'No gifts recorded yet. Try sending a strawberry, a flower, or a little toy.','尚无礼物记录。可以送一颗草莓、一朵花或一个小玩具。');
 const knowledge=s.knowledge.length?s.knowledge.map(r=>'<p>'+anchor(r.label,r.url)+' &nbsp; <sub>'+anchor(L('Source comment','来源留言'),url+'#issuecomment-'+r.comment)+'</sub></p>').join('\n'):empty(l,'No shared resources yet. GitHub, Hugging Face, arXiv and DOI links are welcome.','暂无分享资源，欢迎分享 GitHub、Hugging Face、arXiv 或 DOI 链接。');
 const guides=[
 [L('Say hello','问候交流'),L('Hello! 👋 · I love the colony!','你好！👋 · 奶蛙好可爱！')],
 [L('Send a gift','赠送礼物'),L('A strawberry for you 🍓 · I give you a flower 🌻','送你一颗草莓 🍓 · 送你一朵花 🌻')],
 [L('Suggest an activity','邀请活动'),L('Let’s explore together 🚀 · Have a rest 🌙','一起探索 🚀 · 休息一下 🌙')],
 [L('Share knowledge','分享知识'),L('Paste a repository, paper or model link.','粘贴仓库、论文或模型链接。')],
 [L('Join a conversation','参与讨论'),L('Quote a comment, mention someone, or add a reaction.','引用留言、提及其他访客，或添加表情。')]
 ];
 const guide=guides.map(([a,b])=>'<p><b>'+esc(a)+'</b><br>'+esc(b)+'</p>').join('\n');
 return [
  picture('living-traces-'+l,L('Living Traces','生命印记')),
  picture('living-traces-comment-'+l,L('Write a comment — open GitHub discussion','留下留言 — 进入 GitHub 评论区'),url+'#issue-comment-box'),
  '<p align="center"><sub>'+anchor(L('Read the conversation','阅读全部留言'),url)+' &nbsp;·&nbsp; '+anchor(L('React on GitHub','添加表情'),url)+' &nbsp;·&nbsp; '+L('Public · No extra account','公开互动 · 无需额外账号')+'</sub></p>',
  details(L('Colony observatory','群落生态观测'),heading(l,'Real interactions','真实互动')+'\n\n'+real+'\n\n'+heading(l,'Published colony simulation','已发布群落模拟')+'\n\n'+stats+'\n\n<sub>'+L('Dark-theme reference trajectories for each viewport. Movement share and stationary spell are measured from compiled intervals, not visitor screen activity.','各设备深色主题参考轨迹。移动占比与原地活动时长来自编译轨迹，不代表访客屏幕实际活动。')+'</sub>'),
  details(L('Visitor journal','访客印记'),journal+'\n\n'+(observed.length?heading(l,'Recognized interactions','已识别互动')+'\n\n'+tr(l,observed):'')+'\n\n'+heading(l,'Reaction distribution','表情分布')+'\n\n'+response+'\n\n<p>'+anchor(L('All original comments and replies','全部原始留言与回复'),url)+'</p>'),
  details(L('Gifts and shared resources','礼物与共享知识'),heading(l,'Received gift records','收到的礼物记录')+'\n\n'+inventory+'\n\n<sub>'+L('Counts are recognized gift intents, not proof of consumption or use.','数量为识别到的赠礼意图，不代表已被食用或使用。')+'</sub>\n\n'+heading(l,'Shared knowledge','共享知识')+'\n\n'+knowledge),
  details(L('How to leave a trace','如何留下印记'),guide+'\n\n<p>'+L('Use ordinary language, edit or delete your own comments in GitHub. Comment changes trigger updates; reactions are reconciled by the scheduled workflow. The colony is a published simulation, not a real-time game.','使用普通自然语言即可；可在 GitHub 编辑或删除自己的留言。留言变化触发更新，表情由定时工作流同步。群落为定期发布的模拟，不是实时游戏。')+'</p>')
 ].join('\n\n');
}
export function populateTraceStatistics(pages,observations){
 return pages.map(([file,markup])=>[file,markup.replace(/TRACE_STAT_(desktop|mobile)_([a-z]+)/g,(_,viewport,key)=>esc(String(observations[[file,viewport,'dark'].join('|')]?.[key]??'—')))]);
}
