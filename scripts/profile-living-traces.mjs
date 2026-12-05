import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hash} from './profile-platform-utils.mjs';

// GitHub is the durable source of truth. No copied comment bodies, shell
// interpolation, visitor execution, per-visitor render, or second writer.
export const MARKER='<!-- living-traces -->';
export const title='Living Traces';
export const subtitle={en:'Explore a living colony of Milky Frogs, shaped by the traces of my work and explorations, and evolving with every trace you leave.',zh:'探索由我的实践与探索印记塑造的奶蛙群落，让你留下的每一份印记也成为它演化的一部分。'};
const root=fileURLToPath(new URL('../',import.meta.url));
const stateFile='data/profile/living-traces.json';
const catalog=[
 ['conversation','💬','Conversation / 交流','social',null],
 ['greet','👋','Hello / 你好','social',/\b(hi|hello|hey|welcome|bye|thanks|goodbye)\b|你好|哈喽|再见|谢谢|👋/iu],
 ['affection','❤️','Love / 喜爱','social',/\b(love|hug|pet|pat|cuddle|comfort)\b|喜欢|爱心|摸摸|抱抱|安慰|[❤💛💚💙💜🤗]/iu],
 ['play','⚽','Play / 玩耍','activity',/\b(play|chase|game|ball|tickle)\b|玩耍|一起玩|追逐|挠痒|[⚽🎾🎮🧸]/iu],
 ['celebrate','🎉','Celebrate / 庆祝','activity',/\b(congratulations|congrats|celebrate|cheers)\b|恭喜|祝贺|庆祝|[🎉🥳🎊]/iu],
 ['explore','🚀','Explore / 探索','explore',/\b(explore|discover|visit|adventure|wander)\b|探索|发现|冒险|[🚀🔭]/iu],
 ['observe','👀','Observe / 观察','explore',/\b(observe|watch|look|curious|think)\b|观察|好奇|看看|👀/iu],
 ['rest','🌙','Rest / 休息','rest',/\b(rest|sleep|relax|clean|wash)\b|休息|睡觉|放松|清洁|[🌙💤]/iu],
 ['food','🍓','Food / 食物','gift',/\b(feed|food|strawberr(?:y|ies)|berries|berry|fruit|apple|banana|water|drink|cake)\b|投喂|喂食|草莓|水果|喝水|蛋糕|[🍓🍎🍌🍒🍉🍇🥕🍰💧]/iu],
 ['plant','🌻','Plants / 花草','gift',/\b(flower|sunflower|rose|plant|seed|garden|tree)\b|花朵|向日葵|玫瑰|种子|植物|花园|[🌻🌷🌹🌱🌸🪴🌿]/iu],
 ['toy','🧸','Toys / 玩具','gift',/\b(toy|teddy|ball|puzzle)\b|玩具|玩偶|球|[🧸⚽🎾🧩]/iu],
 ['book','📚','Books / 书籍','gift',/\b(book|paper|research|article|library|read)\b|论文|书籍|阅读|研究|[📚📖📄]/iu],
 ['clothing','🎩','Clothing / 服饰','gift',/\b(hat|scarf|shirt|clothes|costume|outfit)\b|帽子|围巾|衣服|服饰|[🎩🧢🧣👕]/iu],
 ['facility','🏡','Habitat / 建设','gift',/\b(bench|bridge|house|shelter|build|pond)\b|长椅|桥|房子|建造|池塘|[🏡🪑🌉]/iu],
 ['keepsake','⭐','Keepsake / 纪念','gift',/\b(gift|keepsake|star|trophy|souvenir|present)\b|礼物|纪念|星星|奖杯|[⭐🎁🏆]/iu],
 ['knowledge','💡','Ideas / 分享','explore',/\b(idea|suggest|recommend|project|repository|paper|research|github)\b|想法|建议|推荐|项目|论文|https?:\/\//iu],
];
const reactionKinds={'+1':'greet',heart:'affection',laugh:'play',hooray:'celebrate',rocket:'explore',eyes:'observe',confused:'conversation','-1':'conversation'};
export const reactionLabels={'+1':['👍','Thumbs up','赞同'],'-1':['👎','Thumbs down','不赞同'],laugh:['😄','Laugh','笑容'],hooray:['🎉','Hooray','庆祝'],confused:['😕','Confused','疑惑'],heart:['❤️','Heart','喜爱'],rocket:['🚀','Rocket','探索'],eyes:['👀','Eyes','关注']};
const byKind=new Map(catalog.map(c=>[c[0],c]));
export const interactionCatalog=catalog;
export const giftKinds=catalog.filter(c=>c[3]==='gift');
const clean=body=>String(body??'').normalize('NFKC').replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|^\s*>.*$/gm,' ').replace(/`[^`]*`/g,' ');
const giftIntent=/\b(give|gift|send|bring|offer|feed|for you|here(?:'s| is)|take this|present)\b|送给|送你|送奶蛙|赠送|投喂|喂食|给你|给奶蛙|请收下/iu;
const negation=/\b(?:no|not|never|don't|do not|cannot|can't|won't|without)\b|不要|别|不送|不想|禁止|没送/iu;
const emojiOnly=/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D\s]+$/u;
function resources(body){
 const found=new Map();
 for(const m of body.matchAll(/https?:\/\/[^\s<>"')\]]+/giu)){
  let u;try{u=new URL(m[0]);}catch{continue;}
  const host=u.hostname.toLowerCase().replace(/^www\./,''),p=u.pathname.split('/').filter(Boolean);
  let key,url;
  if(host==='github.com'&&p[0]!=='user-attachments'&&p.length>=2&&p.slice(0,2).every(v=>/^[\w.-]+$/.test(v))){key=p.slice(0,2).join('/');url='https://github.com/'+key;}
  else if(host==='huggingface.co'&&p.length>=2){const parts=p.slice(0,['datasets','spaces'].includes(p[0])?3:2);if(parts.length<2||!parts.every(v=>/^[\w.-]+$/.test(v)))continue;key=parts.join('/');url='https://huggingface.co/'+key;}
  else if(host==='arxiv.org'&&['abs','pdf'].includes(p[0])&&p.length>=2){key=p.slice(1).join('/').replace(/\.pdf$/,'');if(!/^[\w./-]+$/.test(key))continue;url='https://arxiv.org/abs/'+key;}
  else if(host==='doi.org'&&/^10\.\d{4,9}\/.+/.test(p.join('/'))){key=p.join('/');url='https://doi.org/'+key;}
  else continue;
  found.set(url,{type:host,label:key,url});
 }
 return [...found.values()];
}
export function classifyTrace(body){
 const words=clean(body),kinds=new Set(),links=resources(words);
 const visible=words.replace(/!\[[^\]]*\]\([^)]+\)|https?:\/\/\S+/g,' ');
 for(const clause of visible.split(/[.!?;。！？；\n]+/u)){
  if(!clause.trim()||negation.test(clause))continue;
  for(const c of catalog){
   if(!c[4]?.test(clause))continue;
   if(c[3]!=='gift'||giftIntent.test(clause)||emojiOnly.test(clause.trim()))kinds.add(c[0]);
  }
 }
 if(links.length)kinds.add('knowledge');
 if(!kinds.size)kinds.add('conversation');
 const mentions=[...new Set([...words.matchAll(/(?:^|[^\w@])@([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)/g)].map(m=>m[1].toLowerCase()))];
 const replies=[...new Set([...String(body??'').matchAll(/#issuecomment-(\d+)/g)].map(m=>Number(m[1])))];
 const attachments=[...words.matchAll(/!\[[^\]]*\]\([^)]+\)|https:\/\/(?:github\.com\/user-attachments\/assets\/|user-images\.githubusercontent\.com\/|private-user-images\.githubusercontent\.com\/)[^\s)]+/gi)].length;
 return {kinds:[...kinds],repositories:links.filter(r=>r.type==='github.com').map(r=>r.label.toLowerCase()),links,mentions,replies,attachments};
}
const normalize=(comment,owner)=>comment.user.type==='Bot'?{id:comment.id,bot:true,updated:comment.updated_at}:({
 id:comment.id,actor:comment.user.id,login:comment.user.login,owner:comment.user.login===owner,
 at:comment.created_at,updated:comment.updated_at,...classifyTrace(comment.body),
 reactions:Object.fromEntries(Object.keys(reactionKinds).map(k=>[k,comment.reactions?.[k]??0]))
});
export const emptyState=issue=>({issue,comments:{},reactions:{},cursor:null,reactionPage:0});
export async function readTraces(ROOT=root){
 try{return JSON.parse(await fs.readFile(path.join(ROOT,stateFile),'utf8'))}
 catch(e){if(e.code==='ENOENT')return emptyState(null);throw e}
}
export function mergeTraces(previous,comments,issue,{complete=false,deleted=null}={}){
 const next={issue:previous.issue,comments:complete?{}:{...previous.comments},reactions:Object.fromEntries(Object.keys(reactionKinds).map(k=>[k,issue.reactions?.[k]??0])),cursor:previous.cursor,reactionPage:previous.reactionPage};
 if(deleted!==null)delete next.comments[deleted];
 for(const c of comments){
  if(!c.user)continue;
  if(next.comments[c.id]?.updated>c.updated_at)continue;
  next.comments[c.id]=normalize(c,issue.user.login);
  if(!next.cursor||c.updated_at>next.cursor)next.cursor=c.updated_at;
 }
 return next;
}
// Bounded response per actor, category, and day. A busy visitor cannot
// increase rendering work in proportion to the number of comments.
export function summarizeTraces(state,date){
 const actors=new Map(),visitors=new Set(),inventory=new Map(),repositories=new Map(),counts=new Map(),recent=new Map(),knowledge=new Map(),knownActors=new Map(),relations=new Set();
 const rows=Object.values(state.comments).filter(r=>!r.bot);
 for(const r of rows)if(r.login)knownActors.set(r.login.toLowerCase(),r.actor);
 let latest=null,commentReactions=0,ownerReplies=0,replyCount=0,mentionCount=0,attachmentCount=0;
 const feedback={activity:0,social:0,explore:0,rest:0,gift:0},reactionBreakdown=Object.fromEntries(Object.keys(reactionKinds).map(k=>[k,0]));
 const asOf=Date.parse(date),newer=(a,b)=>!b||a.updated>b.updated||(a.updated===b.updated&&a.id>b.id);
 for(const row of rows){
  ownerReplies+=Number(row.owner);if(!row.owner)visitors.add(row.actor);
  const freshness=1/(1+Math.max(0,Math.floor((asOf-Date.parse(row.updated))/86400000)));
  let actor=actors.get(row.actor);if(!actor)actors.set(row.actor,actor=new Map());
  for(const kind of row.kinds){
   counts.set(kind,(counts.get(kind)||0)+1);
   actor.set(kind,(actor.get(kind)||0)+freshness);
   if(newer(row,recent.get(kind)))recent.set(kind,row);
   if(byKind.get(kind)?.[3]==='gift'){
    let g=inventory.get(kind);if(!g)inventory.set(kind,g={count:0,actors:new Set(),recent:0});
    g.count++;g.actors.add(row.actor);g.recent+=freshness;
   }
  }
  for(const r of row.repositories)repositories.set(r,(repositories.get(r)||0)+freshness);
  for(const r of row.links??[]){const before=knowledge.get(r.type);if(newer(row,before?.row))knowledge.set(r.type,{...r,row});}
  for(const id of row.replies??[]){const target=state.comments[id];if(target&&!target.bot&&target.actor!==row.actor){replyCount++;relations.add(row.actor+'|'+target.actor);}}
  for(const name of row.mentions??[]){mentionCount++;const target=knownActors.get(name);if(target&&target!==row.actor)relations.add(row.actor+'|'+target);}
  attachmentCount+=row.attachments??0;
  for(const [r,n] of Object.entries(row.reactions))if(n&&reactionKinds[r]){
   reactionBreakdown[r]+=n;commentReactions+=n;
   if(r!=='-1'&&r!=='confused')feedback[byKind.get(reactionKinds[r])[3]]+=Math.sqrt(n)*freshness;
  }
  if(newer(row,latest))latest=row;
 }
 const channels={...feedback};
 for(const a of actors.values())for(const [k,n] of a){const channel=byKind.get(k)?.[3];if(channel)channels[channel]+=n/(1+n);}
 let reactionCount=0;
 for(const [k,n] of Object.entries(state.reactions)){reactionCount+=n;if(reactionKinds[k])reactionBreakdown[k]+=n;if(reactionKinds[k]&&k!=='-1'&&k!=='confused')channels[byKind.get(reactionKinds[k])[3]]+=n;}
 const scale=1+Math.sqrt(actors.size+reactionCount+commentReactions);
 const signals=Object.fromEntries(Object.entries(channels).map(([k,n])=>[k,n/(n+scale)]));
 const record=row=>({id:row.id,login:row.login,at:row.updated,kinds:row.kinds,owner:row.owner});
 return {issue:state.issue,asOf:date,visitors:visitors.size,comments:rows.length,reactionCount,commentReactions,ownerReplies,signals,reactionBreakdown,replyCount,mentionCount,attachmentCount,relationshipCount:relations.size,
  counts:Object.fromEntries(counts),repositories:Object.fromEntries(repositories),
  inventory:Object.fromEntries([...inventory].map(([k,g])=>[k,{count:g.count,visitors:g.actors.size,weight:g.recent}])),
  recent:[...new Map([...recent.values()].map(row=>[row.id,row])).values()].sort((a,b)=>b.updated.localeCompare(a.updated)||b.id-a.id).map(record),
  knowledge:[...knowledge.values()].map(({row,...r})=>({...r,comment:row.id})),
  latest:latest?record(latest):null};
}
function endpoint(repo,issue){return 'https://api.github.com/repos/'+repo+'/issues/'+issue}
async function readApi(url,token){
 const r=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Living Traces GitHub API '+r.status+' '+r.statusText);
 return {body:await r.json(),link:r.headers.get('link')};
}
async function pages(url,token){
 const result=[];
 while(url){const r=await readApi(url,token);result.push(...r.body);url=r.link?.match(/<([^>]+)>; rel="next"/)?.[1]}
 return result;
}
export async function syncTraces(ROOT=root){
 const state=await readTraces(ROOT),repo=process.env.GITHUB_REPOSITORY,token=process.env.GITHUB_TOKEN;
 if(!state.issue||!repo||!token)return false;
 const event=process.env.GITHUB_EVENT_PATH?JSON.parse(await fs.readFile(process.env.GITHUB_EVENT_PATH,'utf8')):{};
 const issueUrl=endpoint(repo,state.issue);
 const {body:issue}=await readApi(issueUrl,token);
 if(!issue.body?.startsWith(MARKER)||issue.pull_request)return false;
 const base=issueUrl+'/comments?per_page=100';
 // Inclusive cursor is deliberately revisited; merging by comment ID is idempotent.
 const since=state.cursor?'&since='+encodeURIComponent(new Date(Date.parse(state.cursor)-1000).toISOString()):'';
 const changed=await pages(base+since,token);
 const deleted=event.action==='deleted'&&event.issue?.number===state.issue?event.comment.id:null;
 let next=mergeTraces(state,changed,issue,{complete:!state.cursor,deleted});
 // The authoritative count also detects missed deletions. Bots have
 // only an ID and timestamp in the snapshot, never an ecological effect.
 const knownCount=Object.keys(next.comments).length;
 if(knownCount!==issue.comments||(process.env.GITHUB_EVENT_NAME==='schedule'&&issue.comments&&state.cursor&&state.reactionPage===0)){
  const all=await pages(base,token);
  next=mergeTraces(state,all,issue,{complete:true});
 }
 // GitHub reaction changes need not change a comment's updated_at.
 // Poll the newest page and rotate over historical pages at the existing
 // schedule; comment-triggered updates remain proportional to the delta.
 if(process.env.GITHUB_EVENT_NAME==='schedule'&&issue.comments){
  const pageCount=Math.ceil(issue.comments/100),page=1+(state.reactionPage??0)%pageCount;
  const observations=await Promise.all([...new Set([pageCount,page])].map(p=>readApi(base+'&page='+p,token)));
  next=mergeTraces(next,observations.flatMap(v=>v.body),issue);
  next.reactionPage=page%pageCount;
 }
 const before=JSON.stringify(state),after=JSON.stringify(next);
 if(before===after)return false;
 await fs.writeFile(path.join(ROOT,stateFile),after+'\n');
 return true;
}
export function issueBody(repo){
 const base='https://raw.githubusercontent.com/'+repo+'/refs/heads/main/assets/atelier/';
 return MARKER+'\n\n# Living Traces\n\n'+subtitle.en+'\n\n'+subtitle.zh+'\n\n'
 +'<picture><source media="(prefers-color-scheme: dark)" srcset="'+base+'living-traces-observatory-dark.svg"><img src="'+base+'living-traces-observatory-light.svg" width="100%" alt="Colony observatory"></picture>\n\n'
 +'### Leave a trace · 留下印记\n\nLeave a public comment, react, quote another visitor, mention someone, or share a repository, paper, model or little gift. Your interactions influence future colony simulations. You may edit or delete your own comment. Gift records represent recognized intentions.\n\n'
 +'通过公开留言、表情、引用、提及、赠礼及论文、仓库或模型分享参与生态。互动影响后续生成的奶蛙行为；礼物记录代表识别到的赠礼意图。\n\n'
 +'<details><summary>Interaction guide · 互动指南</summary>\n\n'+catalog.map(c=>'- '+c[1]+' '+c[2]).join('\n')+'\n\n</details>\n\n'
 +'The observatory shows the latest published build. Comments and reactions are real GitHub interactions; frog activity is a simulated trajectory. No extra login or external service.\n\n观测图展示最新发布的构建结果。访客互动来自 GitHub，奶蛙活动为模拟轨迹。';
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv[2]==='--sync'){
  let changed=false;
  try{changed=await syncTraces()}catch(e){console.warn('::warning::Living Traces sync deferred: '+e.message)}
  if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'changed='+changed+'\n');
  console.log(JSON.stringify({changed}));
 }else if(process.argv[2]==='--issue-body')console.log(issueBody(process.argv[3]));
 else if(process.argv[2]==='--issue-file')await fs.writeFile(process.argv[4],issueBody(process.argv[3]));
 else if(process.argv[2]==='--initialize'){const issue=Number(process.argv[3]);await fs.writeFile(path.join(root,stateFile),JSON.stringify(emptyState(issue))+'\n')}
}
