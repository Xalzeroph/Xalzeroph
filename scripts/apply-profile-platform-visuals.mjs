import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_PLATFORM_CONTRACT } from './profile-platform-contracts.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const ASSETS=path.join(ROOT,'assets');
const DATA=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8'));
const HISTORY=(await fs.readFile(path.join(ROOT,'data/profile/history.jsonl'),'utf8').catch(()=>Buffer.from('')))
  .toString().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
if (DATA?.platform?.contract!==PROFILE_PLATFORM_CONTRACT) throw new Error('profile platform data must exist before visual integration');

const finite=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,finite(v)));
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]));
const vb=source=>{
  const m=source.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number)||[];
  return {w:finite(m[2])||1200,h:finite(m[3])||600};
};
const colors=dark=>dark
  ? {ink:'#eef4ff',muted:'#7f8ba7',blue:'#8aa8ff',violet:'#b695ff',cyan:'#78d7ff',warm:'#e8c89b',bg:'#02050b',line:'#243552'}
  : {ink:'#111827',muted:'#6b7280',blue:'#4163b0',violet:'#7654a8',cyan:'#2c7d9c',warm:'#a66a35',bg:'#f8fafc',line:'#cbd3df'};

const rootAttrs=(source,surface)=>{
  const attr=' data-platform-contract="'+PROFILE_PLATFORM_CONTRACT+'" data-platform-visual-model="deterministic-v1" data-platform-surface="'+surface+'"';
  return source.replace(/<svg\b([^>]*)>/,(_,attrs)=>{
    const clean=attrs
      .replace(/\sdata-platform-contract="[^"]*"/g,'')
      .replace(/\sdata-platform-visual-model="[^"]*"/g,'')
      .replace(/\sdata-platform-surface="[^"]*"/g,'');
    return '<svg'+clean+attr+'>';
  });
};
const inject=(source,name,markup)=>{
  const start='<!-- platform-overlay:'+name+':start -->';
  const end='<!-- platform-overlay:'+name+':end -->';
  const a=source.indexOf(start);
  const b=a>=0?source.indexOf(end,a+start.length):-1;
  if(a>=0&&b>=0) source=source.slice(0,a)+source.slice(b+end.length);
  return source.replace('</svg>',start+markup+end+'</svg>');
};

const graphOverlay=(source,dark,mobile)=>{
  const {w,h}=vb(source), p=colors(dark), graph=DATA.platform.projectGraph||{nodes:[],edges:[]};
  const cx=w*.50,cy=h*(mobile?.50:.52),rx=w*(mobile?.31:.24),ry=h*(mobile?.17:.14);
  const phase=finite(DATA.platform.temporal?.annualPhase)*Math.PI*.16;
  const pos=new Map();
  for (const node of graph.nodes||[]) {
    const a=finite(node.physics?.orbitPhase)*Math.PI*2+phase, r=.38+.62*clamp(node.physics?.orbitRadius);
    pos.set(node.id,{x:cx+Math.cos(a)*rx*r,y:cy+Math.sin(a)*ry*r,node});
  }
  const edges=(graph.edges||[]).slice(0,mobile?12:28).map(edge=>{
    const a=pos.get(edge.source),b=pos.get(edge.target); if(!a||!b) return '';
    const o=(.035+clamp(edge.weight)*.16).toFixed(3);
    return '<line x1="'+a.x.toFixed(1)+'" y1="'+a.y.toFixed(1)+'" x2="'+b.x.toFixed(1)+'" y2="'+b.y.toFixed(1)+'" stroke="'+p.violet+'" stroke-width="'+(.35+clamp(edge.weight)*.75).toFixed(2)+'" opacity="'+o+'" data-project-relation="'+esc(edge.source+'::'+edge.target)+'"/>';
  }).join('');
  const nodes=[...pos.values()].map(({x,y,node})=>{
    const lum=clamp(node.physics?.luminosity),mass=Math.max(1,finite(node.physics?.mass));
    const r=Math.min(mobile?3.1:3.8,(mobile?1.0:1.2)+Math.log1p(mass)*.75);
    const dur=(11+(1-lum)*13).toFixed(1);
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(2)+'" fill="'+p.cyan+'" opacity="'+(.18+lum*.42).toFixed(3)+'" data-project-physics-node="'+esc(node.id)+'"><animate attributeName="opacity" values="'+(.12+lum*.16).toFixed(3)+';'+(.34+lum*.48).toFixed(3)+';'+(.12+lum*.16).toFixed(3)+'" dur="'+dur+'s" repeatCount="indefinite"/></circle>';
  }).join('');
  return '<g data-platform-overlay="project-relations-v1" opacity="'+(mobile?'.72':'.82')+'">'+edges+nodes+'</g>';
};

const eventOverlay=(source,dark,mobile)=>{
  const {w,h}=vb(source),p=colors(dark),events=(DATA.platform.events||[]).slice(-(mobile?7:12));
  const y0=h*(mobile?.86:.84), left=w*.08,right=w*.92, span=Math.max(1,events.length-1);
  const marks=events.map((event,i)=>{
    const x=left+(right-left)*(i/span), type=String(event.type||''), amp=/Release|Achievement|Milestone/.test(type)?1:.7;
    const y=y0-(i%3)*h*.022, len=h*(mobile?.045:.06)*amp;
    const color=/Release|Achievement/.test(type)?p.warm:/ExternalPR/.test(type)?p.cyan:p.blue;
    const headX=x+w*.025,headY=y-len,head=mobile?1.5:2.0;
    return '<g data-profile-event="'+esc(type)+'" data-event-id="'+esc(event.id||'')+'"><line x1="'+x.toFixed(1)+'" y1="'+y.toFixed(1)+'" x2="'+headX.toFixed(1)+'" y2="'+headY.toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.7:.9)+'" opacity=".18"><animate attributeName="opacity" values=".06;.38;.06" dur="'+(9+i%5*1.7).toFixed(1)+'s" repeatCount="indefinite"/></line><line x1="'+(headX-head).toFixed(1)+'" y1="'+(headY+head*.45).toFixed(1)+'" x2="'+(headX+head).toFixed(1)+'" y2="'+(headY-head*.45).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.8:1)+'" opacity=".42" data-event-head="meteor-tick"/></g>';
  }).join('');
  return '<g data-platform-overlay="event-meteor-field-v1">'+marks+'</g>';
};

const historyOverlay=(source,dark,mobile)=>{
  const {w,h}=vb(source),p=colors(dark),rows=HISTORY.slice(-(mobile?30:90));
  const left=w*(mobile?.12:.62),right=w*(mobile?.88:.95),top=h*(mobile?.13:.13),bottom=h*(mobile?.25:.24);
  const vals=rows.map(r=>finite(r.stars)); const min=Math.min(...vals,0),max=Math.max(...vals,1),range=Math.max(1,max-min);
  const points=rows.map((row,i)=>{
    const x=left+(right-left)*(rows.length<2?.5:i/(rows.length-1));
    const y=bottom-(bottom-top)*((finite(row.stars)-min)/range);
    return x.toFixed(1)+','+y.toFixed(1);
  }).join(' ');
  let dot='';
  if(points&&rows.length){const pair=points.trim().split(/\s+/).at(-1).split(',');dot='<circle cx="'+pair[0]+'" cy="'+pair[1]+'" r="'+(mobile?1.7:2.1)+'" fill="'+p.cyan+'" opacity=".65"><animate attributeName="r" values="'+(mobile?1.2:1.5)+';'+(mobile?2.3:2.9)+';'+(mobile?1.2:1.5)+'" dur="7.5s" repeatCount="indefinite"/></circle>';}
  return '<g data-platform-overlay="adoption-lightcurve-v1" data-history-points="'+rows.length+'">'+(points?'<polyline points="'+points+'" fill="none" stroke="'+p.blue+'" stroke-width="'+(mobile?.7:1)+'" opacity=".28" stroke-dasharray="2 6"><animate attributeName="stroke-dashoffset" values="0;-32" dur="18s" repeatCount="indefinite"/></polyline>'+dot:'')+'</g>';
};

const technologyOverlay=(source,dark)=>{
  const {w,h}=vb(source),p=colors(dark),count=new Map();
  const infos=Object.values(DATA.platform.technologies||{});
  let manifests=0;
  for(const info of infos){
    manifests+=(info.manifests||[]).length;
    for(const tech of info.technologies||[]) count.set(tech,(count.get(tech)||0)+1);
  }
  const rows=[...count.entries()]
    .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
    .slice(0,10);
  const zh=/\blang="zh-CN"/.test(source);
  const title=zh?'语言 × 清单解析技术栈':'Languages × manifest-derived technologies';
  const eyebrow=zh?'工程技术栈 / 04':'ENGINEERING STACK / 04';
  const field=zh?'技术字段':'TECHNOLOGY FIELD';
  const footer=zh
    ? rows.length+' 项技术 · '+manifests+' 个清单'
    : rows.length+' technologies · '+manifests+' manifests';
  const mask='<rect x="48" y="20" width="'+(w-96).toFixed(0)+'" height="84" rx="12" fill="'+p.bg+'" opacity=".985"/>'+
    '<rect x="'+(w*.51).toFixed(1)+'" y="106" width="'+(w*.44).toFixed(1)+'" height="'+Math.max(250,h-132).toFixed(1)+'" rx="18" fill="'+p.bg+'" opacity=".975" stroke="'+p.line+'" stroke-width=".8"/>';
  const header='<text x="64" y="48" fill="'+p.muted+'" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="800" letter-spacing="2">'+esc(eyebrow)+'</text>'+
    '<text x="64" y="82" fill="'+p.ink+'" font-family="Georgia,Times New Roman,serif" font-size="30">'+esc(title)+'</text>';
  const x0=w*.56,y0=150,colW=w*.185,rowH=47,max=Math.max(1,...rows.map(row=>row[1]));
  const items=rows.map(([name,n],i)=>{
    const col=i%2,row=Math.floor(i/2),x=x0+col*colW,y=y0+row*rowH,r=3.2+3.8*n/max;
    const color=i%3===0?p.cyan:i%3===1?p.blue:p.violet;
    return '<g data-engineering-technology="'+esc(name)+'">'+
      '<circle cx="'+x.toFixed(1)+'" cy="'+(y-5).toFixed(1)+'" r="'+r.toFixed(2)+'" fill="'+color+'" opacity=".72"><animate attributeName="opacity" values=".42;.92;.42" dur="'+(7+i*.7).toFixed(1)+'s" repeatCount="indefinite"/></circle>'+
      '<text x="'+(x+16).toFixed(1)+'" y="'+y.toFixed(1)+'" fill="'+p.ink+'" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700">'+esc(name)+'</text>'+
      '<text x="'+(x+16).toFixed(1)+'" y="'+(y+18).toFixed(1)+'" fill="'+p.muted+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="14">'+(zh?(n+' 个仓库'):(n+' repo'+(n===1?'':'s')))+'</text>'+
    '</g>';
  }).join('');
  const heading='<text x="'+(w*.56).toFixed(1)+'" y="126" fill="'+p.violet+'" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="800" letter-spacing="1.4">'+esc(field)+'</text>';
  const meta='<text x="'+(w*.56).toFixed(1)+'" y="'+(h-24).toFixed(1)+'" fill="'+p.muted+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="14">'+esc(footer)+'</text>';
  return '<g data-platform-overlay="manifest-technology-orbit-v1" data-engineering-stack="manifest-derived-v1">'+mask+header+heading+items+meta+'</g>';
};

const healthOverlay=(source,dark,mobile)=>{
  const {w,h}=vb(source),p=colors(dark),rows=(DATA.platform.analytics?.workflowHealth?.byRepository||[]).slice(0,mobile?6:10);
  const left=w*(mobile?.12:.70),right=w*(mobile?.88:.94),y=h*(mobile?.90:.91),span=Math.max(1,rows.length-1);
  return '<g data-platform-overlay="workflow-health-pulse-v1">'+rows.map((row,i)=>{
    const x=left+(right-left)*(i/span),rate=row.successRate==null?0:clamp(row.successRate),r=(mobile?1.6:2)+rate*1.6;
    const color=rate>=.8?p.cyan:rate>=.5?p.blue:p.warm;
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(2)+'" fill="'+color+'" opacity="'+(.18+.38*rate).toFixed(3)+'" data-workflow-health="'+esc(row.repository)+'"><animate attributeName="opacity" values=".10;'+(.36+.34*rate).toFixed(3)+';.10" dur="'+(8+i%5*1.9).toFixed(1)+'s" repeatCount="indefinite"/></circle>';
  }).join('')+'</g>';
};

const archiveOverlay=(source,dark,mobile)=>{
  const {w,h}=vb(source),p=colors(dark);
  const cx=w*(mobile?.80:.86),cy=h*(mobile?.18:.22),base=Math.min(w,h)*(mobile?.055:.048);
  const totalMonths=Math.max(1,HISTORY.length?new Set(HISTORY.map(x=>String(x.date).slice(0,7))).size:1);
  const totalYears=Math.max(1,HISTORY.length?new Set(HISTORY.map(x=>String(x.date).slice(0,4))).size:1);
  let rings='';
  for(let i=0;i<Math.min(6,totalMonths);i++) rings+='<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(base*(1+i*.55)).toFixed(1)+'" ry="'+(base*(.34+i*.15)).toFixed(1)+'" fill="none" stroke="'+p.blue+'" stroke-width=".65" opacity="'+(.08+i*.025).toFixed(3)+'" stroke-dasharray="2 9"/>';
  rings+='<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="'+Math.min(base*2.5,base*(1+totalYears*.4)).toFixed(1)+'" fill="none" stroke="'+p.violet+'" stroke-width=".6" opacity=".14"><animate attributeName="opacity" values=".06;.22;.06" dur="19s" repeatCount="indefinite"/></circle>';
  return '<g data-platform-overlay="time-machine-rings-v1" data-month-count="'+totalMonths+'" data-year-count="'+totalYears+'">'+rings+'</g>';
};

const specs=[
  {re:/^profile-galaxy(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,name:'portfolio',build:graphOverlay},
  {re:/^profile-activity(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,name:'activity',build:eventOverlay},
  {re:/^profile-observatory(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,name:'observatory',build:historyOverlay},
  {re:/^profile-capabilities(?:-zh)?-(?:dark|light)\.svg$/,name:'capabilities',build:technologyOverlay},
  {re:/^profile-systems(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,name:'systems',build:healthOverlay},
  {re:/^profile-archive(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,name:'archive',build:archiveOverlay}
];

const files=await fs.readdir(ASSETS);
let changed=0;
for (const file of files) {
  const spec=specs.find(x=>x.re.test(file)); if(!spec) continue;
  const full=path.join(ASSETS,file); let source=await fs.readFile(full,'utf8');
  const dark=/-dark\.svg$/.test(file),mobile=/-mobile(?:-zh)?-(?:dark|light)\.svg$/.test(file);
  source=rootAttrs(source,spec.name);
  source=inject(source,spec.name,spec.build(source,dark,mobile));
  await fs.writeFile(full,source); changed++;
}
console.log(JSON.stringify({platformVisualContract:PROFILE_PLATFORM_CONTRACT,surfaces:changed,historyPoints:HISTORY.length,events:(DATA.platform.events||[]).length,graphEdges:(DATA.platform.projectGraph?.edges||[]).length}));
