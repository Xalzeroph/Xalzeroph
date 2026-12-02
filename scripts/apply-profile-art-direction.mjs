import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const ROOT=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const A=path.join(ROOT,'assets','atelier');
const D=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8'));
const I=D.identity,R=D.repositories.source,C=D.contributions.collaboration,P=D.platform;
const selection=new Set(D.visualModel.selection.researchSignals);
const signals=D.researchSignals.filter(s=>selection.has(s.slug));
const graph=new Map(P.projectGraph.nodes.map(n=>[n.id,n]));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md=s=>String(s??'').replace(/\\/g,'\\\\').replace(/[|[\]<>*_]/g,'\\$&').replace(/[\r\n]+/g,' ');
const url=s=>String(s??'').replace(/[()<>\s]/g,c=>encodeURIComponent(c));
const link=(n,u)=>u?'['+md(n)+']('+url(u)+')':md(n);
const num=n=>Number(n??0).toLocaleString('en-US');
const date=s=>String(s??'').slice(0,10);
const T=(l,en,zh)=>l==='zh'?zh:en;
const projectKey=r=>'project-'+crypto.createHash('sha256').update(r.name).digest('hex').slice(0,16);
const fmt=x=>Number(x.toFixed(2));
const themes={
 dark:{ink:'#E4EAF1',muted:'#A8B6C5',line:'#718497',strong:'#D8E8F7',accent:'#8ABDE0',alt:'#A7A5D6',quiet:'#344656'},
 light:{ink:'#172433',muted:'#4B5D70',line:'#8699AD',strong:'#243C53',accent:'#366F9B',alt:'#625F9B',quiet:'#DDE5ED'}
};
const face='Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans CJK SC, Microsoft YaHei, Arial, sans-serif';
const serif='Georgia, Noto Serif CJK SC, Times New Roman, serif';
const script='Snell Roundhand, Segoe Script, URW Chancery L, Apple Chancery, Brush Script MT, cursive';
const text=(x,y,s,size,fill,opt={})=>'<text x="'+fmt(x)+'" y="'+fmt(y)+'" font-family="'+(opt.family||face)+'" font-size="'+size+'" fill="'+fill+'" font-weight="'+(opt.weight||400)+'" text-anchor="'+(opt.anchor||'start')+'"'+(opt.spacing?' letter-spacing="'+opt.spacing+'"':'')+(opt.length?' textLength="'+fmt(opt.length)+'" lengthAdjust="spacingAndGlyphs"':'')+(opt.italic?' font-style="italic"':'')+'>'+esc(s)+'</text>';
const line=(x,y,X,Y,color,w=1,op=1)=>'<path d="M'+fmt(x)+' '+fmt(y)+'L'+fmt(X)+' '+fmt(Y)+'" fill="none" stroke="'+color+'" stroke-width="'+w+'" opacity="'+op+'"/>';
const svg=(w,h,title,body)=>'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(title)+'" text-rendering="geometricPrecision"><title>'+esc(title)+'</title><style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>'+body+'</svg>\n';
const units=s=>Array.from(String(s)).reduce((a,c)=>a+(/[^\x00-\x7F]/.test(c)?1:/[ilI.,' ]/.test(c)?.32:/[MW@%]/.test(c)?.9:.61),0);
const split=(s,max)=>{
 const out=[];let cur='';
 const tokens=String(s??'').match(/[^\x00-\x7F]|[a-zA-Z0-9_.]+(?:[-/]|[ \t]+)?|[^\p{L}\p{N}]+|./gu)||[];
 for(const token of tokens){
  if(cur&&units(cur+token)>max){out.push(cur.trim());cur=''}
  if(units(token)>max){for(const ch of token){if(cur&&units(cur+ch)>max){out.push(cur.trim());cur=''}cur+=ch}}
  else cur+=token;
 }
 if(cur.trim())out.push(cur.trim());return out.filter(Boolean);
};
const write=async(file,s)=>{let old;try{old=await fs.readFile(file,'utf8')}catch{}if(old!==s)await fs.writeFile(file,s)};
const generated=new Set();
const save=async(name,s)=>{generated.add(name);await write(path.join(A,name),s)};
const pngCache=new Map();
async function png(key,theme){const id=key+'-'+theme;if(!pngCache.has(id))pngCache.set(id,'data:image/png;base64,'+(await fs.readFile(path.join(A,id+'.png'))).toString('base64'));return pngCache.get(id)}
const image=(uri,x,y,w,h)=>'<image x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(w)+'" height="'+fmt(h)+'" xlink:href="'+uri+'"/>';
// Reuse the existing mature animated astronomical field. Select only astronomical objects
// and their definitions; the earlier identity layout is no longer a second presentation.
function topLevel(source){
 const inner=source.slice(source.indexOf('>')+1,source.lastIndexOf('</svg>'));
 const tokens=/<(?:!--[\s\S]*?--|\/?[\w:][^>]*?)>/g;
 let level=0,start=0;const children=[];
 for(const m of inner.matchAll(tokens)){const tag=m[0];if(tag.startsWith('<!--'))continue;
  if(tag.startsWith('</')){level--;if(level===0)children.push(inner.slice(start,m.index+tag.length))}
  else if(tag.endsWith('/>')){if(level===0)children.push(tag)}
  else{if(level===0)start=m.index;level++}
 }
 return children;
}
const old=topLevel(await fs.readFile(path.join(ROOT,'assets','profile-header-dark.svg'),'utf8'));
const cosmicDefs=old.find(x=>x.startsWith('<defs'))||'<defs/>';
const cosmic=old.filter(x=>/^<g\b[^>]*data-(?:volumetric-nebula|nebula-support-field|animated-starfield|cosmic-dust|meteor|nebula-layer|deep-field-motion|prominent-field-motion)=/.test(x)).join('');
const hole=old.find(x=>/^<g\b[^>]*data-black-hole-core=/.test(x))||'';
// One abstract incidence structure, embedded three ways. All edge indices are shared;
// spatial curves bridge the embeddings without claiming identical physical laws.
function growth(w,h,mobile){
 const cy=mobile?448:330,central=w*.5,l=w*.18,r=w*.82,scale=mobile?.72:1.12;
 const torus=(u,v)=>{const x=(70+29*Math.cos(v))*Math.cos(u),y=(70+29*Math.cos(v))*Math.sin(u),z=29*Math.sin(v);
  const a=-.43,xx=x*Math.cos(a)-y*Math.sin(a),yy=x*Math.sin(a)+y*Math.cos(a);
  return [central+xx*scale,cy+(yy*.48+z*.89)*scale,yy*.89-z*.48];};
 const pts=Array.from({length:36},(_,i)=>{const u=2*Math.PI*(i%12)/12,v=2*Math.PI*Math.floor(i/12)/3;
  const rr=14+(i%12)*6.7,theta=(i%12)*.46+Math.floor(i/12)*2*Math.PI/3;
  const x=(i%6-2.5)*26,y=(Math.floor(i/6)-2.5)*20;
  return [[l+Math.cos(theta)*rr*scale,cy+Math.sin(theta)*rr*.52*scale],torus(u,v).slice(0,2),[r+(x-y*.55)*scale,cy+(x*.35+y*.68)*scale]];
 });
 const edges=[];for(let i=0;i<pts.length;i++){if(i%12<11)edges.push([i,i+1]);if(i>=12)edges.push([i,i-12])}
 let s='<g>';
 // A logarithmic-spiral stellar field: the shared graph's natural realization is embedded within it.
 s+='<ellipse cx="'+fmt(l)+'" cy="'+fmt(cy)+'" rx="'+fmt(112*scale)+'" ry="'+fmt(67*scale)+'" fill="url(#atelierStar)" opacity=".30"/>';
 for(let arm=0;arm<3;arm++)for(let i=0;i<180;i++){
  const n=(Math.sin((i+1)*127.1+arm*311.7)*43758.5453)%1,nn=n-Math.floor(n);
  const t=i/179,theta=arm*2*Math.PI/3+t*5.3+(nn-.5)*.48;
  const rad=(8+95*Math.pow(t,1.35))*(.82+.30*nn)*scale;
  const x=l+Math.cos(theta)*rad,y=cy+Math.sin(theta)*rad*.48;
  const size=(.45+(1-t)*.7+nn*.55)*scale;
  s+='<circle cx="'+fmt(x)+'" cy="'+fmt(y)+'" r="'+fmt(size)+'" fill="'+(i%9===0?'#C2E6FF':'#DBECFC')+'" opacity="'+fmt(.18+(1-t)*.36+nn*.25)+'"/>';
 }
 s+='<circle cx="'+fmt(l)+'" cy="'+fmt(cy)+'" r="'+fmt(23*scale)+'" fill="url(#atelierStar)" opacity=".96"/>';
 // True projected surface coordinates share the abstract torus embedding.
 for(let j=0;j<12;j++){
  const v=2*Math.PI*j/12,coords=Array.from({length:145},(_,i)=>torus(i*2*Math.PI/144,v));
  for(let k=0;k<144;k+=4){const a=coords[k],b=coords[k+4];s+=line(a[0],a[1],b[0],b[1],'#B9DAF4',j%3===0?1.05:.63,a[2]>0?.48:.19)}
 }
 for(let j=0;j<24;j++){
  const u=2*Math.PI*j/24,coords=Array.from({length:49},(_,i)=>torus(u,i*2*Math.PI/48));
  for(let k=0;k<48;k+=3){const a=coords[k],b=coords[k+3];s+=line(a[0],a[1],b[0],b[1],'#E2EFFF',j%4===0?.92:.48,a[2]>0?.6:.18)}
 }
 // Incidence-preserving strands grow in both directions from the mathematical object.
 for(let i=0;i<pts.length;i++){
  const [a,b,c]=pts[i];
  s+='<path d="M'+fmt(a[0])+' '+fmt(a[1])+' C'+fmt((a[0]+b[0])*.5)+' '+fmt(a[1]-18*scale)+' '+fmt((a[0]+b[0])*.5)+' '+fmt(b[1]+14*scale)+' '+fmt(b[0])+' '+fmt(b[1])+' S'+fmt((b[0]+c[0])*.5)+' '+fmt(c[1])+' '+fmt(c[0])+' '+fmt(c[1])+'" fill="none" stroke="url(#atelierFlow)" stroke-width="'+(i%4===0?1.2:.55)+'" opacity="'+(i%4===0?.53:.20)+'"/>';
 }
 for(const [a,b] of edges)for(let j=0;j<3;j++)s+=line(...pts[a][j],...pts[b][j],['#9AC0E4','#D9E8F8','#8EBDD5'][j],j===1?.85:.65,j===1?.45:.48);
 // An isometric engineered realization: projected modules grow from the same vertices.
 for(let i=0;i<pts.length;i++){
  const [x,y]=pts[i][2],a=7.5*scale,b=4.2*scale,d=(5+(i%3)*3)*scale;
  s+='<path d="M'+fmt(x-a)+' '+fmt(y)+'l'+fmt(a)+' '+fmt(-b)+' '+fmt(a)+' '+fmt(b)+' '+fmt(-a)+' '+fmt(b)+'z" fill="#B3D3E9" fill-opacity=".42" stroke="#DAE8F5" stroke-width=".65"/><path d="M'+fmt(x-a)+' '+fmt(y)+'v'+fmt(d)+'l'+fmt(a)+' '+fmt(b)+'v'+fmt(-d)+'z" fill="#577D9A" fill-opacity=".85" stroke="#A9C8DC" stroke-width=".5"/><path d="M'+fmt(x)+' '+fmt(y+b)+'v'+fmt(d)+'l'+fmt(a)+' '+fmt(-b)+'v'+fmt(-d)+'z" fill="#263E55" stroke="#8EACC4" stroke-width=".5"/>';
 }
 for(let j=0;j<2;j++)for(let i=0;i<pts.length;i++){const [x,y]=pts[i][j];s+='<circle cx="'+fmt(x)+'" cy="'+fmt(y)+'" r="'+(j===0?3.5:1.8)*scale+'" fill="'+(j===0?'url(#atelierStar)':'#D7E9F9')+'" opacity=".88"/>'}
 for(let i=0;i<6;i++){const p=pts[i*6];s+='<circle r="'+(2.2*scale)+'" fill="#E1F1FF" opacity=".9"><animateMotion path="M'+fmt(p[0][0])+' '+fmt(p[0][1])+' Q'+fmt((p[0][0]+p[1][0])/2)+' '+fmt(p[1][1])+' '+fmt(p[1][0])+' '+fmt(p[1][1])+' T'+fmt(p[2][0])+' '+fmt(p[2][1])+'" dur="'+(6+i*.65)+'s" begin="-'+(i*1.2)+'s" repeatCount="indefinite"/></circle>'}
 return s+'</g>';
}
function hero(locale,mobile,theme){
 const w=mobile?680:1200,h=mobile?620:510,t=themes[theme],cy=mobile?448:330;
 const mask='<defs><linearGradient id="atelierEdge" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="white" stop-opacity=".1"/><stop offset=".08" stop-color="white"/><stop offset=".85" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient><mask id="atelierMask"><rect width="'+w+'" height="'+h+'" fill="url(#atelierEdge)"/></mask><radialGradient id="atelierSky"><stop stop-color="#192E47"/><stop offset=".66" stop-color="#0C1421"/><stop offset="1" stop-color="#05080E"/></radialGradient><radialGradient id="atelierStar"><stop stop-color="white"/><stop offset=".26" stop-color="#C1DEF5"/><stop offset="1" stop-color="#7194B6" stop-opacity="0"/></radialGradient><linearGradient id="atelierFlow"><stop stop-color="#91B8DE"/><stop offset=".48" stop-color="#DFE9F7"/><stop offset="1" stop-color="#8EC5D9"/></linearGradient><linearGradient id="atelierTitle"><stop stop-color="#FFFFFF"/><stop offset=".48" stop-color="#DCEAF8"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient><radialGradient id="atelierTypeVeil"><stop stop-color="#070C14" stop-opacity=".9"/><stop offset="1" stop-color="#070C14" stop-opacity="0"/></radialGradient></defs>';
 let b=cosmicDefs+mask+'<g mask="url(#atelierMask)"><rect width="'+w+'" height="'+h+'" fill="url(#atelierSky)"/><svg x="0" y="0" width="'+w+'" height="'+h+'" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice" opacity=".92">'+cosmic+'</svg>';
 // Restore the old, mature lensed disk, now behind the natural embedding.
 const sc=mobile?.46:.58, hx=w*.18-840*sc,hy=cy-250*sc;
 b+='<g transform="translate('+fmt(hx)+' '+fmt(hy)+') scale('+sc+')" opacity=".83">'+hole+'</g>';
 b+=growth(w,h,mobile);
 b+='<ellipse cx="'+w/2+'" cy="'+(mobile?158:118)+'" rx="'+(w*.48)+'" ry="'+(mobile?180:128)+'" fill="url(#atelierTypeVeil)"/>';
 const nameSize=mobile?99:130,nameY=mobile?163:145,nameWidth=mobile?570:800;
 b+=text(w/2,mobile?65:42,'STRUCTURAL ATELIER',mobile?19:18,'#AFC2D8',{anchor:'middle',weight:500,spacing:3.8});
 b+=text(w/2,nameY,I.login,nameSize,'url(#atelierTitle)',{anchor:'middle',family:script,italic:true,length:nameWidth,weight:500});
 b+='<path d="M'+fmt(w*.19)+' '+fmt(nameY+20)+' Q'+w/2+' '+fmt(nameY+50)+' '+fmt(w*.82)+' '+fmt(nameY+9)+'" fill="none" stroke="#A9C7E3" stroke-width="1.2" opacity=".62"/>';
 b+=text(w/2,nameY+(mobile?76:59),I.bio||'Finding structure. Building systems.',mobile?24:25,'#E2EAF3',{anchor:'middle',family:serif});
 b+=text(w/2,nameY+(mobile?112:89),String(I.name||'').toUpperCase(),mobile?17:14,'#91A8C1',{anchor:'middle',spacing:3});
 const captions=[T(locale,'NATURE','自然'),T(locale,'STRUCTURE','结构'),T(locale,'ENGINEERING','工程')];
 for(let i=0;i<3;i++)b+=text(w*[.18,.5,.82][i],cy+(mobile?105:108),captions[i],mobile?18:17,'#C0D2E5',{anchor:'middle',spacing:2});
 b+='</g>';
 return svg(w,h,'Mathematical structure, natural realization and engineered realization',b);
}
function picture(stem,alt,href=''){
 const p='<picture>\n  <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="./assets/atelier/'+stem+'-mobile-dark.svg">\n  <source media="(max-width: 640px)" srcset="./assets/atelier/'+stem+'-mobile-light.svg">\n  <source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+stem+'-desktop-dark.svg">\n  <img src="./assets/atelier/'+stem+'-desktop-light.svg" width="100%" alt="'+esc(alt)+'">\n</picture>';
 return href?'<a href="'+esc(href)+'">\n'+p+'\n</a>':p;
}
function pack(rows,top,bottom,anchorY){
 let offset=0;const blocks=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i];r.offset=offset;
  const v=anchorY(r)-r.height/2-offset;
  blocks.push({first:i,last:i,sum:v,n:1});
  while(blocks.length>1){
   const b=blocks.at(-1),a=blocks.at(-2);
   if(a.sum/a.n<=b.sum/b.n)break;
   blocks.splice(-2,2,{first:a.first,last:b.last,sum:a.sum+b.sum,n:a.n+b.n});
  }
  offset+=r.height;
 }
 const max=Math.max(top,bottom-offset);
 for(const b of blocks){
  const v=Math.min(max,Math.max(top,b.sum/b.n));
  for(let i=b.first;i<=b.last;i++)rows[i].y=rows[i].offset+v;
 }
}
async function network(key,locale,theme,mobile){
 const t=themes[theme],w=mobile?680:1200,pad=mobile?18:32;
 const positions=JSON.parse(await fs.readFile(path.join(A,key+'-anchors.json'),'utf8'));
 const left=[],right=[];
 for(const [id,p] of Object.entries(positions)){
  const [type,...parts]=id.split(':'),name=parts.join(':');
  const isLeft=type==='repo'||type==='type';
  const row={id,name,p};
  if(type==='topic')row.name=name.replace(/-/g,' ');
  if(type==='type')row.name=T(locale,name,{'Commits':'提交','Pull requests':'合并请求','Reviews':'审查'}[name]||name);
  if(type==='external'){const d=C.repositories.find(x=>x.repository===name);const k=name.indexOf('/');row.name=k>=0?name.slice(k+1):name;row.owner=k>=0?name.slice(0,k):'';row.note=d?[d.commits,d.pullRequests,d.reviews].map(num).join(' / '):''}
  (isLeft?left:right).push(row);
 }
 const fsiz=mobile?23:24,noteSize=mobile?18:18,rail=mobile?186:276;
 for(const rows of [left,right])for(const row of rows){row.lines=split(row.name,(rail-22)/fsiz);row.noteLines=split([row.owner,row.note].filter(Boolean).join(' · '),(rail-22)/noteSize);row.height=row.lines.length*(fsiz+3)+row.noteLines.length*(noteSize+3)+13}
 const minH=Math.max(...[left,right].map(rows=>rows.reduce((a,x)=>a+x.height,0)),310);
 const all=[...left,...right].map(row=>row.p);
 const bounds=[Math.max(0,Math.min(...all.map(p=>p[0]))-.10),Math.max(0,Math.min(...all.map(p=>p[1]))-.13),Math.min(1,Math.max(...all.map(p=>p[0]))+.10),Math.min(1,Math.max(...all.map(p=>p[1]))+.13)];
 const cropW=(bounds[2]-bounds[0])*1000,cropH=(bounds[3]-bounds[1])*680;
 const imgW=w-2*rail,imgH=imgW*cropH/cropW,imgX=rail;
 const h=Math.ceil(Math.max(mobile?540:490,minH+100,imgH+95)),imgY=(h-imgH)*.5;
 let b='<svg x="'+imgX+'" y="'+fmt(imgY)+'" width="'+imgW+'" height="'+fmt(imgH)+'" viewBox="'+fmt(bounds[0]*1000)+' '+fmt(bounds[1]*680)+' '+fmt(cropW)+' '+fmt(cropH)+'">'+image(await png(key,theme),0,0,1000,680)+'</svg>';
 const header=key==='knowledge'?[T(locale,'Source repositories','源码仓库'),T(locale,'Observed topics','观测主题')]:[T(locale,'Contribution type','贡献类型'),T(locale,'External repositories','外部仓库')];
 b+=text(pad,35,header[0],mobile?19:21,t.muted,{weight:600})+text(w-pad,35,header[1],mobile?19:21,t.muted,{weight:600,anchor:'end'});
 if(key==='relations')b+=text(w-pad,60,T(locale,'Commit / PR / Review','提交 / PR / 审查'),noteSize,t.muted,{anchor:'end'});
 for(const [side,rows] of [[0,left],[1,right]]){
  rows.sort((a,b)=>a.p[1]-b.p[1]||a.name.localeCompare(b.name));
  const top=key==='relations'?90:70,bottom=h-24;
  pack(rows,top,bottom,row=>imgY+(row.p[1]-bounds[1])/(bounds[3]-bounds[1])*imgH);
  for(const row of rows){
   const y=row.y;
   const yy=y+(row.height-15)/2,ax=imgX+(row.p[0]-bounds[0])/(bounds[2]-bounds[0])*imgW,ay=imgY+(row.p[1]-bounds[1])/(bounds[3]-bounds[1])*imgH;
   const edge=side?w-rail+8:rail-8,elbow=side?w-rail-7:rail+7;
   b+='<path d="M'+fmt(ax)+' '+fmt(ay)+'H'+fmt(elbow)+'L'+fmt(edge)+' '+fmt(yy)+'" fill="none" stroke="'+t.line+'" stroke-width="1.2" opacity=".86"/>';
   b+='<circle cx="'+fmt(ax)+'" cy="'+fmt(ay)+'" r="2.7" fill="'+t.accent+'"/>';
   const x=side?w-pad:pad,anchor=side?'end':'start';
   row.lines.forEach((s,j)=>b+=text(x,y+fsiz+j*(fsiz+3),s,fsiz,t.ink,{anchor,weight:500}));
   row.noteLines.forEach((note,j)=>b+=text(x,y+row.lines.length*(fsiz+3)+noteSize+j*(noteSize+3),note,noteSize,t.muted,{anchor}));
  }
 }
 return svg(w,h,key==='knowledge'?'Research topics and repository incidence':'External contribution flows',b);
}
async function projectArt(r,theme,mobile){
 const key=projectKey(r),t=themes[theme],w=mobile?540:1020,p=mobile?18:26;
 const fsiz=mobile?24:24,title=mobile?37:43,sub=mobile?20:20;
 const textW=mobile?w-2*p:610,visualW=mobile?360:385;
 const tech=graph.get(r.name)?.technologies||[],facts=[r.language,r.license,...tech.filter(x=>x!==r.language)].filter(Boolean);
 const desc=split(r.description||'',textW/fsiz);
 const tags=split(facts.join('  ·  '),textW/sub);
 const textH=title+27+desc.length*(fsiz+6)+15+tags.length*(sub+6)+32;
 const h=mobile?Math.ceil(textH+visualW*.68+12):Math.max(245,textH+15);
 const picX=mobile?(w-visualW)/2:w-visualW-10,picY=mobile?textH+4:(h-visualW*.68)/2;
 let b=image(await png(key,theme),picX,picY,visualW,visualW*.68);
 b+=line(p,13,w-p,13,t.line,.75,.48);
 b+=text(p,61,r.name,title,t.ink,{weight:600,family:serif,length:r.name.length*title*.6>textW?textW:undefined});
 let y=99;
 for(const d of desc){b+=text(p,y,d,fsiz,t.ink);y+=fsiz+6}
 y+=12;
 for(const tag of tags){b+=text(p,y,tag,sub,t.muted);y+=sub+6}
 b+=text(p,y+10,'↗  GitHub',sub,t.accent,{weight:600});
 return svg(w,h,r.name+' — '+(r.description||'')+' — '+facts.join(', '),b);
}
async function evolution(locale,theme,mobile){
 const w=mobile?680:1200,t=themes[theme],h=mobile?450:410,p=mobile?18:30;
 const d=D.contributions.current,s=d.summary;
 const cells=[[num(s.total),T(locale,'Contributions','贡献')],[num(s.activeDays),T(locale,'Active days','活跃天')],[num(s.longestStreak),T(locale,'Longest streak','最长连续')],[num(s.maxDay),T(locale,'Peak day','单日峰值')]];
 const ncol=mobile?2:4,top=mobile?155:85;
 let b='';
 cells.forEach(([v,label],i)=>{const x=p+(i%ncol)*(w-2*p)/ncol,y=42+Math.floor(i/ncol)*70;b+=text(x,y,v,mobile?36:43,t.ink,{family:serif,weight:600})+text(x,y+26,label,mobile?21:20,t.muted)});
 const iw=w-2*p,ih=h-top-40;
 b+='<svg x="'+p+'" y="'+top+'" width="'+iw+'" height="'+ih+'" viewBox="0 145 1000 390" preserveAspectRatio="xMidYMid meet">'+image(await png('evolution',theme),0,0,1000,680)+'</svg>';
 b+=text(p,h-11,date(d.from),mobile?20:19,t.muted)+text(w-p,h-11,date(d.to),mobile?20:19,t.muted,{anchor:'end'});
 return svg(w,h,T(locale,'Contribution time landscape','贡献时间景观'),b);
}
function impact(locale,theme,mobile){
 const t=themes[theme],w=mobile?680:1200,p=mobile?24:32,tot=D.repositories.totals,langs=D.languages;
 const metrics=[['Stars','星标',tot.stars],['Forks','派生',tot.forks],['Repositories','源码库',tot.repos]];
 const h=150+langs.length*46+34;let b='';
 for(let i=0;i<metrics.length;i++){const [en,zh,v]=metrics[i],x=p+(w-2*p)*i/3;b+=text(x,57,num(v),mobile?46:56,t.ink,{family:serif,weight:600})+text(x,87,T(locale,en,zh),mobile?24:25,t.muted)}
 b+=line(p,112,w-p,112,t.line,1,.55);
 const barX=mobile?220:260,end=w-p-93;
 langs.forEach((l,i)=>{const y=145+i*46,per=Number(l.percent),sz=mobile?22:24;const length=l.name.length*sz*.61>barX-p-12?barX-p-12:undefined;b+=text(p,y,l.name,sz,t.ink,{length})+'<rect x="'+barX+'" y="'+(y-15)+'" width="'+(end-barX)+'" height="11" rx="5.5" fill="'+t.quiet+'" opacity=".55"/><rect x="'+barX+'" y="'+(y-15)+'" width="'+fmt((end-barX)*per/100)+'" height="11" rx="5.5" fill="'+(i===0?t.accent:i===1?t.alt:t.line)+'"/>'+text(w-p,y,per.toFixed(2)+'%',sz,t.ink,{anchor:'end'})});
 b+=text(p,h-7,T(locale,'Language distribution · GitHub source bytes','语言构成 · GitHub 源码字节'),mobile?19:20,t.muted);
 return svg(w,h,T(locale,'Adoption and language composition','采用情况与语言构成'),b);
}
const details=(name,body)=>'<details>\n<summary><b>'+esc(name)+'</b></summary>\n\n'+body+'\n\n</details>';
const bullet=items=>items.map(x=>'- '+x).join('\n');
const heading=(n,x)=>'## '+String(n).padStart(2,'0')+' · '+x;
function readme(l){
 const t=(a,b)=>T(l,a,b),H=l==='zh'?['身份','知识','系统','关系','演化','影响']:['Identity','Knowledge','Systems','Relations','Evolution','Impact'];
 const social=[['Website',I.blog],['GitHub',I.profileUrl],['ORCID',I.orcid?.url],...(I.social||[]).map(s=>[s.label,s.url])].filter(x=>x[1]);
 const rail=[...new Map(social.map(x=>[x[1],x])).values()].map(([n,u])=>link(n,u)).join(' · ');
 const records=C.recentPullRequests.map(r=>link(r.repository+' #'+r.number,r.url)+' — '+md(r.title)+' · '+md(r.state));
 const releases=D.releases.map(r=>link(r.repo+' · '+r.tag,r.url)+' — '+date(r.published_at)+' · '+md(r.name||''));
 const achievements=D.achievements.map(a=>'<a href="'+esc(a.url)+'"><img src="'+esc(a.imageUrl)+'" width="64" height="64" alt="'+esc(a.name+' ×'+(a.multiplier||1))+'"></a>').join(' &nbsp; ');
 const nameMeaning=t('**X** is the algebraic unknown. **ZERO** and **ALEPH** overlap at E, evoking ℵ₀, the cardinality of the natural numbers. Borges’ Aleph is a point containing all other points. From the unknown, through zero, toward infinity.','**X** 是代数未知量，**ZERO** 与 **ALEPH** 在 E 处重合，呼应自然数集合的基数 ℵ₀。博尔赫斯笔下的阿莱夫是包含其他所有点的一点。从未知，经零，走向无穷。');
 return [
 picture('hero-'+l,I.login+' — '+I.bio),
 '<p align="center"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">中文</a></p>',
 heading(1,H[0]),
 t('Mathematical structures offer a common language for the natural universe and engineered systems. Science discovers and abstracts structures; engineering constructs and transforms them.','数学结构是认识自然宇宙与人工系统的统一语言。科学发现与抽象结构，工程构造与变换结构。'),
 [I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).map(md).join(' · '),
 rail,
 details(t('X / ZERO / ALEPH','X / ZERO / ALEPH'),nameMeaning),
 '<img src="./assets/profile-maodie-pixel.svg" width="100%" alt="'+t('Animated maodie desk pet','动态耄耋桌宠')+'">',
 heading(2,H[1]),
 picture('knowledge-'+l,t('Repository-derived knowledge space with directly named topics and observed incidence edges.','仓库衍生知识空间：真实主题、项目名称及成员关系。')),
 t('Topics and repository membership are derived from public metadata; connections indicate observed associations.','主题及成员关系来自公开元数据，连线表示实际观测关联。'),
 details(t('Complete knowledge index','完整知识索引'),bullet(D.researchSignals.map(s=>'**'+md(s.slug)+'** — '+md(s.repositories.join(', '))))),
 heading(3,H[2]),
 ...R.map(r=>picture(projectKey(r),r.name+' — '+(r.description||'')+' — '+(graph.get(r.name)?.technologies||[]).join(', '),r.url)),
 ...(D.publications.length?['### '+t('Publications','学术成果'),bullet(D.publications.map(p=>link(p.title,p.url||p.doi&&('https://doi.org/'+p.doi))))]:[]),
 ...(D.writing.items.length?['### '+t('Writing','写作'),bullet(D.writing.items.map(p=>link(p.title,p.url)))]:[]),
 heading(4,H[3]),
 picture('relations-'+l,t('Three-dimensional contribution flow; direct project names and commit, PR and review counts.','三维贡献流场：外部项目名称及提交、PR、审查数量。')),
 details(t('External projects and merged contributions','外部项目与已合并贡献'),bullet(C.contributorPortfolio.projects.map(r=>link(r.repository,r.url)+' · '+num(r.mergedPullRequests)+' '+t('merged PRs','已合并 PR')+' — '+md(r.description||'')))),
 details(t('Pull request records','PR 明细'),bullet(records)),
 details(t('Internal repository affinities','内部项目相似关系'),bullet(P.projectGraph.edges.map(e=>md(e.source+' ↔ '+e.target)+' · '+Number(e.weight).toFixed(3)+' · '+md(Object.entries(e.signals).filter(([k,v])=>v>0).map(([k])=>k).join(', '))))),
 heading(5,H[4]),
 picture('evolution-'+l,t('Contribution landscape; height follows logarithmic daily counts.','贡献时间景观，柱高为日贡献数量的对数映射。')),
 details(t('Animated contribution snake','动态贡献贪吃蛇'),'<picture>\n<source media="(prefers-color-scheme: dark)" srcset="./assets/github-contribution-grid-snake-dark.svg">\n<img src="./assets/github-contribution-grid-snake.svg" width="100%" alt="Contribution snake">\n</picture>'),
 details(t('Repository lifetimes and release history','项目生命周期与版本历史'),bullet(R.map(r=>link(r.name,r.url)+' · '+date(r.createdAt)+' → '+date(r.pushedAt)))+'\n\n'+bullet(releases)),
 details(t('Recorded events','历史事件'),bullet(P.events.slice().sort((a,b)=>String(b.occurredAt).localeCompare(String(a.occurredAt))).map(e=>date(e.occurredAt)+' · '+md(e.type)+' · '+md(e.key)))),
 D.stars.history.length>1?details(t('Observed star history','观测星标历史'),bullet(D.stars.history.map(s=>date(s.date)+' · '+num(s.total)))):'',
 I.blog?link(t('Full historical archive','完整历史档案'),new URL('archive.html',I.blog).href):'',
 heading(6,H[5]),
 picture('impact-'+l,t('Current adoption and exact source language distribution.','当前采用规模及源码语言构成。')),
 details(t('Repository adoption','项目采用情况'),bullet(R.map(r=>link(r.name,r.url)+' · ★ '+num(r.stars)+' · Forks '+num(r.forks)+' · '+t('Subscribers','订阅者')+' '+num(r.subscribers)))),
 achievements?'<p align="center">'+achievements+'</p>':'',
 '[![Profile updater]('+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml/badge.svg?branch=main)]('+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml)',
 '<sub>'+t('Generated from public GitHub data.','根据 GitHub 公开数据自动生成。')+'</sub> · '+link(t('Source data','原始数据'),'./profile-data.json')
 ].filter(Boolean).join('\n\n')+'\n';
}
for(const theme of Object.keys(themes))for(const mobile of [false,true]){
 const suffix='-'+(mobile?'mobile':'desktop')+'-'+theme+'.svg';
 for(const locale of ['en','zh']){
  await save('hero-'+locale+suffix,hero(locale,mobile,theme));
  await save('knowledge-'+locale+suffix,await network('knowledge',locale,theme,mobile));
  await save('relations-'+locale+suffix,await network('relations',locale,theme,mobile));
  await save('evolution-'+locale+suffix,await evolution(locale,theme,mobile));
  await save('impact-'+locale+suffix,impact(locale,theme,mobile));
 }
 for(const r of R)await save(projectKey(r)+suffix,await projectArt(r,theme,mobile));
}
for(const locale of ['en','zh'])await write(path.join(ROOT,locale==='en'?'README.md':'README.zh-CN.md'),readme(locale));
for(const file of await fs.readdir(A))if(file.endsWith('.svg')&&!generated.has(file))await fs.unlink(path.join(A,file));
console.log(JSON.stringify({snapshot:D.snapshotHash,chapters:6,projects:R.length,signals:signals.length,collaborations:C.repositories.length,generated:generated.size}));
