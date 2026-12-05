import {T,esc} from './profile-render-primitives.mjs';
import {picture,details,anchor,nativeTable} from './profile-render-markup.mjs';
import {interactionCatalog} from './profile-living-traces.mjs';
const cells=(l,rows)=>nativeTable([{label:T(l,'Metric','指标'),width:'65%'},{label:T(l,'Value','数值'),width:'35%',align:'right'}],[{rows:rows.map(([k,v])=>[esc(k),esc(String(v))])}]);
const label=(l,c)=>c[2].split(' / ')[l==='en'?0:1];
export function livingTracesSection(l,I,s){
 const t=(a,b)=>T(l,a,b),url=I.profileUrl+'/'+I.login+'/issues/'+s.issue;
 const stats=cells(l,[
  [t('Commenting visitors','留言访客'),s.visitors],
  [t('Messages','留言'),s.comments],
  [t('Issue reactions','主题表情'),s.reactionCount],
  [t('Comment reactions','留言表情'),s.commentReactions],
  [t('Owner replies','作者回复'),s.ownerReplies],
  [t('Simulated population','模拟种群规模'),'TRACE_STAT_population'],
  [t('Visited habitats','已探索区域'),'TRACE_STAT_visitedSurfaces'],
  [t('Reachable habitats','可达区域'),'TRACE_STAT_eligible'],
  [t('Simulated encounters','模拟相遇次数'),'TRACE_STAT_encounters']
 ]);
 const gifts=interactionCatalog.filter(c=>c[3]==='gift'&&s.inventory[c[0]]).map(c=>[c[1]+' '+label(l,c),s.inventory[c[0]].count]);
 const history=cells(l,interactionCatalog.filter(c=>s.counts[c[0]]).map(c=>[c[1]+' '+label(l,c),s.counts[c[0]]]));
 const guide=interactionCatalog.map(c=>'<li>'+esc(c[1]+' '+label(l,c))+'</li>').join('');
 return [
  picture('living-traces-'+l,t('Living Traces','生命印记')),
  picture('living-traces-comment-'+l,t('Write a comment — open GitHub discussion','留下留言 — 进入 GitHub 评论区'),url+'#issue-comment-box'),
  '<p align="center"><sub>'+anchor(t('Read the conversation','阅读全部留言'),url)+' · '+t('Public comments and reactions shape future colony activity.','公开留言与表情将参与后续群落演化。')+'</sub></p>',
  details(t('Colony observatory','群落生态观测'),stats+'\n\n<sub>'+t('Interactions are real GitHub data; colony activity is simulated.','访客互动来自真实 GitHub 数据；群落活动为模拟轨迹。')+'</sub>'),
  details(t('Traces and gifts','生命印记与礼物'),(history||'<p>'+t('No messages recorded yet.','暂未记录留言。')+'</p>')+(gifts.length?'\n\n'+cells(l,gifts):'\n\n<p>'+t('No gifts recorded yet.','暂未记录礼物。')+'</p>')+(s.latest?'\n\n<p><sub>'+t('Latest trace: ','最近印记：')+esc(s.latest.at.slice(0,10))+'</sub></p>':'')+'\n\n<p>'+anchor(t('View original messages and reactions','查看原始留言与表情'),url)+'</p>'),
  details(t('How to interact','互动方式'),'<p>'+t('Say hello, talk, share an idea, send a gift or invite the colony to explore. Natural language works; no special commands are required.','直接问候、聊天、分享想法、赠送礼物或邀请探索即可，无需专用指令。')+'</p><ul>'+guide+'</ul>')
 ].join('\n\n');
}
export function populateTraceStatistics(pages,world){
 return pages.map(([file,markup])=>{
  const v=world.worlds.find(w=>w.file===file&&w.viewport==='desktop'&&w.theme==='dark');
  const values={population:v?.population??0,visitedSurfaces:v?.visitedSurfaces??0,eligible:v?.eligible??0,encounters:v?.encounters?.length??0};
  return [file,markup.replace(/TRACE_STAT_(population|visitedSurfaces|eligible|encounters)/g,(_,key)=>String(values[key]))];
 });
}
