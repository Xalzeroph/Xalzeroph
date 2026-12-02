import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const ROOT=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const A=path.join(ROOT,'assets','atelier');
const D=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8'));
const I=D.identity, R=D.repositories.source, C=D.contributions.collaboration;
const P=D.platform, selected=new Set(D.visualModel.selection.researchSignals);
const signals=D.researchSignals.filter(s=>selected.has(s.slug));
const graph=new Map(P.projectGraph.nodes.map(n=>[n.id,n]));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md=s=>String(s??'').replace(/\\/g,'\\\\').replace(/[|[\]<>*_]/g,'\\$&').replace(/[\r\n]+/g,' ');
const url=s=>String(s??'').replace(/[()<>\s]/g,c=>encodeURIComponent(c));
const link=(n,u)=>u?'['+md(n)+']('+url(u)+')':md(n);
const num=n=>Number(n??0).toLocaleString('en-US');
const date=s=>String(s??'').slice(0,10);
const T=(locale,en,zh)=>locale==='zh'?zh:en;
const base=I.profileUrl.replace('github.com/','raw.githubusercontent.com/')+'/'+I.login+'/main/assets/';
const write=async(file,content)=>{let old='';try{old=await fs.readFile(file,'utf8')}catch{} if(old!==content)await fs.writeFile(file,content)};
await fs.mkdir(A,{recursive:true});
const themes={
 dark:{bg:'#17191D',fg:'#ECEDEB',muted:'#B3BABE',line:'#474D52',gold:'#C2A276',blue:'#8FB9C8',silver:'#D0D4D6'},
 light:{bg:'#F1F0EC',fg:'#202327',muted:'#50585E',line:'#C3C6C6',gold:'#927047',blue:'#446E80',silver:'#8B969D'}
};
const family='Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans CJK SC, Arial, sans-serif';
const display='Georgia, Noto Serif CJK SC, Times New Roman, serif';
// True responsive graphic variants; native Markdown retains normal reading size.
function impact(locale,theme,mobile){
 const t=themes[theme],w=mobile?460:1000,p=mobile?20:48;
 const font=mobile?25:24,small=mobile?21:18,head=mobile?35:40;
 const langs=D.languages,tot=D.repositories.totals;
 const rows=langs.length;
 const mh=mobile?126:108;
 const h=mh+80+rows*(mobile?47:39)+56;
 let b='<rect width="100%" height="100%" fill="'+t.bg+'"/>';
 const text=(x,y,s,sz=font,fill=t.fg,anchor='start',f=family,weight=500)=>'<text x="'+x+'" y="'+y+'" font-family="'+f+'" font-size="'+sz+'" font-weight="'+weight+'" text-anchor="'+anchor+'" fill="'+fill+'">'+esc(s)+'</text>';
 const line=(x,y,X,Y)=>'<path d="M'+x+' '+y+'H'+X+(Y!==y?'V'+Y:'')+'" stroke="'+t.line+'" stroke-width="1" fill="none"/>';
 const cells=[['Stars','星标',tot.stars],['Forks','派生',tot.forks],['Repositories','源码库',tot.repos]];
 cells.forEach(([en,zh,v],i)=>{let x=p+(w-2*p)*i/3;b+=text(x,55,num(v),head,t.fg,'start',display,600)+text(x,88,T(locale,en,zh),small,t.muted);if(i)b+='<path d="M'+(x-16)+' 34V92" stroke="'+t.line+'" stroke-width="1"/>'});
 b+=line(p,mh,w-p,mh)+text(p,mh+38,T(locale,'Source language composition','源码语言构成'),font,t.fg,'start',family,600);
 const barX=mobile?202:220,barW=w-barX-p-(mobile?78:105);
 langs.forEach((l,i)=>{const y=mh+76+i*(mobile?47:39),q=Math.max(0,Math.min(100,Number(l.percent)));
 // Use common physical zero and denominator; do not encode the same percentage twice in a second chart.
 const col=D.visualModel.languageColorAuthority?.colors?.[l.name]||t.blue;
 b+=text(p,y,l.name,small)+ '<rect x="'+barX+'" y="'+(y-13)+'" width="'+barW+'" height="13" rx="2" fill="'+t.line+'" opacity=".35"/><rect x="'+barX+'" y="'+(y-13)+'" width="'+(barW*q/100)+'" height="13" rx="2" fill="'+esc(col)+'"/>'+text(w-p,y,q.toFixed(2)+'%',small,t.fg,'end');
 });
 b+=line(p,h-46,w-p,h-46)+text(p,h-21,T(locale,'Public source repositories · bytes reported by GitHub','公开源码仓库 · GitHub 语言字节统计'),mobile?15:16,t.muted);
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(T(locale,'Repository metrics and language composition','仓库指标与语言构成'))+'">'+b+'</svg>\n';
}
for(const locale of ['en','zh'])for(const theme of Object.keys(themes))for(const mobile of [false,true]){
 const name=['impact',locale,mobile?'mobile':'desktop',theme].join('-')+'.svg';
 await write(path.join(A,name),impact(locale,theme,mobile));
}
const picture=(name,alt)=>'<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+name+'-dark.png">\n  <img src="./assets/atelier/'+name+'-light.png" width="100%" alt="'+esc(alt)+'">\n</picture>';
const special=(name,alt)=>'<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="./assets/'+name+'-dark.svg">\n  <img src="./assets/'+name+'.svg" width="100%" alt="'+esc(alt)+'">\n</picture>';
const impactPic=locale=>'<picture>\n  <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="./assets/atelier/impact-'+locale+'-mobile-dark.svg">\n  <source media="(max-width: 640px)" srcset="./assets/atelier/impact-'+locale+'-mobile-light.svg">\n  <source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/impact-'+locale+'-desktop-dark.svg">\n  <img src="./assets/atelier/impact-'+locale+'-desktop-light.svg" width="100%" alt="'+esc(T(locale,'Stars, forks, repository count and language composition','星标、派生、仓库数量及语言构成'))+'">\n</picture>';
const table=(heads,rows)=>[ '| '+heads.map(md).join(' | ')+' |','| '+heads.map(()=>':---').join(' | ')+' |',...rows.map(row=>'| '+row.join(' | ')+' |')].join('\n');
const details=(summary,body)=>'<details>\n<summary><b>'+esc(summary)+'</b></summary>\n\n'+body+'\n\n</details>';
function readme(l){
 const t=(a,b)=>T(l,a,b),headings=l==='zh'?['身份','知识','系统','关系','演化','影响']:['Identity','Knowledge','Systems','Relations','Evolution','Impact'];
 const heading=i=>'## '+String(i+1).padStart(2,'0')+' · '+headings[i];
 const socials=[['Website',I.blog],['GitHub',I.profileUrl],['ORCID',I.orcid?.url],...(I.social||[]).map(s=>[s.label,s.url])].filter(x=>x[1]);
 const social=[...new Map(socials.map(x=>[x[1],x])).values()].map(([n,u])=>link(n,u)).join(' · ');
 const map=signals.map((s,i)=>'K'+String(i+1)+' — '+md(s.slug)).join(' · ');
 const projectRows=R.map((r,i)=>['R'+String(i+1)+' '+link(r.name,r.url),md(r.description||'—'),md((graph.get(r.name)?.technologies||[]).join(', ')||r.language||'—'),md(r.license||'—')]);
 const collabRows=C.repositories.map((r,i)=>[String(i+1).padStart(2,'0')+' '+link(r.repository,r.url),num(r.commits),num(r.pullRequests),num(r.reviews)]);
 const port=C.contributorPortfolio.projects;
 const prRows=C.recentPullRequests.map(r=>[link(r.repository+' #'+r.number,r.url),md(r.title),md(r.state)]);
 const releaseRows=D.releases.map(r=>[link(r.repo+' · '+r.tag,r.url),date(r.published_at),md(r.name||'')]);
 const lifeRows=R.map(r=>[link(r.name,r.url),date(r.createdAt),date(r.pushedAt)]);
 const dataEvents=P.events.slice().sort((a,b)=>String(b.occurredAt).localeCompare(String(a.occurredAt)));
 const eventRows=dataEvents.map(e=>[date(e.occurredAt),md(e.type),md(e.key)]);
 const summary=D.contributions.current.summary;
 const achievement=D.achievements.map(a=>'<a href="'+esc(a.url)+'"><img src="'+esc(a.imageUrl)+'" width="62" height="62" alt="'+esc(a.name+' ×'+(a.multiplier||1))+'"></a>').join(' &nbsp; ');
 let out=[
 '<p align="right"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">中文</a></p>',
 '# '+md(I.login),
 picture('identity',t('A physically rendered trefoil manifold, with surface coordinates and reference rings.','物理渲染三叶结流形，带曲面坐标与参考环。')),
 heading(0),
 '**'+md(I.bio||'Finding structure. Building systems.')+'**',
 t('Mathematical structures offer a common language for natural phenomena and engineered systems. Science discovers and models them; engineering constructs and transforms them.','数学结构是理解自然现象与人工系统的统一语言。科学发现与抽象结构，工程构造与变换结构。'),
 [I.name,I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).map(md).join(' · '),
 social,
 headings.map((x,i)=>'['+String(i+1).padStart(2,'0')+' '+x+'](#'+String(i+1).padStart(2,'0')+'--'+x.toLowerCase()+')').join(' · '),
 details(t('The name — X / ZERO / ALEPH','名字 — X / ZERO / ALEPH'),t('**X** is the algebraic unknown. **ZERO** and **ALEPH** overlap at E, evoking ℵ₀, the cardinality of the natural numbers. Borges’ Aleph is a point containing all other points. From the unknown, through zero, toward infinity.','**X** 是代数未知量，**ZERO** 与 **ALEPH** 在 E 处重合，呼应自然数集合的基数 ℵ₀。博尔赫斯笔下的阿莱夫是包含其他所有点的一点。从未知，经零，走向无穷。')),
 '<img src="'+base+'profile-maodie-pixel.svg" width="100%" alt="'+t('Animated maodie desk pet','动态耄耋桌宠')+'">',
 heading(1),
 picture('knowledge',t('Observed research signals connected to the repositories that contain them. Gold marks shared signals.','研究信号与其来源仓库的实际成员关系，金色表示共同信号。')),
 t('The repository-derived knowledge space. Each numbered elevated node identifies a topic; lower R-nodes are repositories in the Systems order. Connections indicate observed membership, not scientific dependency.','由仓库数据生成的知识空间：上层编号节点为主题，下层 R 节点按系统章节仓库顺序编号。连接表示实际成员关系，不代表科研因果依赖。'),
 map,
 details(t('Complete knowledge index','完整知识索引'),table([t('Signal','研究信号'),t('Source repositories','来源仓库')],D.researchSignals.map(s=>[md(s.slug),md(s.repositories.join(', '))]))),
 heading(2),
 picture('systems',t('One numbered assembly for each public source repository; layers represent detected technologies.','每个公开源码仓库对应一个编号装配体，层数表示识别到的技术。')),
 table([t('System','系统'),t('Purpose','用途'),t('Technologies','技术'),t('License','许可证')],projectRows),
 ...(D.publications.length?['### '+t('Publications','学术成果'),...D.publications.map(p=>link(p.title,p.url||p.doi&&('https://doi.org/'+p.doi)))]:[]),
 ...(D.writing.items.length?['### '+t('Writing','写作'),...D.writing.items.map(p=>link(p.title,p.url))]:[]),
 heading(3),
 picture('relations',t('External collaboration flows: silver commits, blue pull requests, gold reviews. Tube area follows event count.','外部协作流场：银色提交、蓝色 PR、金色审查，管道横截面积与事件数量成比例。')),
 table([t('External project','外部项目'),'Commits','PRs','Reviews'],collabRows),
 details(t('Merged contribution portfolio','已合并贡献作品集'),table([t('Project','项目'),t('Merged PRs','已合并 PR'),t('Description','描述')],port.map(r=>[link(r.repository,r.url),num(r.mergedPullRequests),md(r.description||'—')]))),
 details(t('Pull request records','PR 明细'),table([t('Request','请求'),t('Change','变更'),t('State','状态')],prRows)),
 details(t('Internal repository affinities','内部项目相似关系'),table([t('Pair','项目对'),t('Similarity score','相似度'),t('Observed signals','观测依据')],P.projectGraph.edges.map(e=>[md(e.source+' ↔ '+e.target),Number(e.weight).toFixed(3),md(Object.entries(e.signals).filter(([k,v])=>v>0).map(([k])=>k).join(', '))]))),
 heading(4),
 picture('evolution',t('365-day GitHub contribution calendar in spatial order; column height is logarithmic.','365 天 GitHub 贡献日历按实际时间排列，柱高为对数映射。')),
 '**'+num(summary.total)+'** '+t('contributions','次贡献')+' · **'+num(summary.activeDays)+'** '+t('active days','活跃天')+' · **'+num(summary.longestStreak)+'** '+t('day streak','天最长连续')+' · **'+num(summary.maxDay)+'** '+t('peak day','单日峰值'),
 special('github-contribution-grid-snake',t('Animated contribution snake','动态贡献贪吃蛇')),
 details(t('Repository lifetimes','项目生命周期'),table([t('Project','项目'),t('Created','创建'),t('Last push','最新推送')],lifeRows)),
 details(t('Releases','版本发布'),table([t('Version','版本'),t('Date','日期'),t('Title','标题')],releaseRows)),
 details(t('Recorded events','历史事件'),table([t('Date','日期'),t('Type','类型'),t('Object','对象')],eventRows)),
 D.stars.history.length>1?details(t('Observed star history','观测星标历史'),table([t('Date','日期'),t('Stars','星标')],D.stars.history.map(s=>[date(s.date),num(s.total)]))):'',
 I.blog?link(t('Full historical archive','完整历史档案'),new URL('archive.html',I.blog).href):'',
 heading(5),
 impactPic(l),
 details(t('Repository adoption','项目采用情况'),table([t('Project','项目'),'Stars','Forks',t('Subscribers','订阅者')],R.map(r=>[link(r.name,r.url),num(r.stars),num(r.forks),num(r.subscribers)]))),
 achievement?'<p align="center">'+achievement+'</p>':'',
 D.achievements.map(a=>link(a.name+(a.multiplier>1?' ×'+a.multiplier:''),a.url)).join(' · '),
 '[![Profile updater]('+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml/badge.svg?branch=main)]('+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml)',
 '<sub>'+t('Generated from GitHub profile metadata, repository data, observed events and official achievements.','根据 GitHub 个人信息、仓库数据、观测事件及官方成就自动生成。')+'</sub> · '+link(t('Source data','原始数据'),'./profile-data.json')
 ];
 return out.filter(Boolean).join('\n\n')+'\n';
}
for(const [locale,file] of [['en','README.md'],['zh','README.zh-CN.md']])await write(path.join(ROOT,file),readme(locale));
console.log(JSON.stringify({snapshot:D.snapshotHash,chapters:6,projects:R.length,signals:signals.length,collaborations:C.repositories.length,days:D.contributions.current.days.length,locales:2,themeVariants:8}));
