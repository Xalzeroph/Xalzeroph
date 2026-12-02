import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolveEditorialBrand,socialBrand} from './profile-brand-icons.mjs';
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
const face='-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Noto Sans CJK SC, Microsoft YaHei, Arial, sans-serif';
const serif=face;
// Source units are derived from effective GitHub reading widths, not from each panel independently.
const typography=mobile=>{const ratio=(mobile?680:1200)/(mobile?360:760);const scale=x=>Math.round(x*ratio);return {body:scale(16),label:scale(14),note:scale(13),title:scale(23),number:scale(30),heading:scale(16),small:scale(12)};};
const script='Snell Roundhand, Segoe Script, URW Chancery L, Apple Chancery, Brush Script MT, cursive';
const text=(x,y,s,size,fill,opt={})=>'<text x="'+fmt(x)+'" y="'+fmt(y)+'" font-family="'+(opt.family||face)+'" font-size="'+size+'" fill="'+fill+'" font-weight="'+(opt.weight||400)+'" font-variant-numeric="tabular-nums" text-anchor="'+(opt.anchor||'start')+'"'+(opt.spacing?' letter-spacing="'+opt.spacing+'"':'')+(opt.length?' textLength="'+fmt(opt.length)+'" lengthAdjust="spacingAndGlyphs"':'')+(opt.italic?' font-style="italic"':'')+'>'+esc(s)+'</text>';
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
 const w=mobile?680:1200,h=mobile?620:522,t=themes[theme],cy=mobile?448:330;
 // Clean, transparent wave silhouette; no vertical opacity gradient.
 const wave=(offset=0)=>'M0 '+fmt(18+offset)+' C'+fmt(w*.15)+' '+fmt(-4+offset)+' '+fmt(w*.30)+' '+fmt(34+offset)+' '+fmt(w*.49)+' '+fmt(17+offset)+' S'+fmt(w*.83)+' '+fmt(4+offset)+' '+w+' '+fmt(19+offset)+' L'+w+' '+fmt(h-35-offset)+' C'+fmt(w*.83)+' '+fmt(h-7-offset)+' '+fmt(w*.66)+' '+fmt(h-54-offset)+' '+fmt(w*.49)+' '+fmt(h-27-offset)+' S'+fmt(w*.16)+' '+fmt(h-9-offset)+' 0 '+fmt(h-35-offset)+' Z';
 const mask='<defs><clipPath id="atelierMask"><path d="'+wave()+'"/></clipPath><radialGradient id="atelierSky"><stop stop-color="#192E47"/><stop offset=".66" stop-color="#0C1421"/><stop offset="1" stop-color="#05080E"/></radialGradient><radialGradient id="atelierStar"><stop stop-color="white"/><stop offset=".26" stop-color="#C1DEF5"/><stop offset="1" stop-color="#7194B6" stop-opacity="0"/></radialGradient><linearGradient id="atelierFlow"><stop stop-color="#91B8DE"/><stop offset=".48" stop-color="#DFE9F7"/><stop offset="1" stop-color="#8EC5D9"/></linearGradient><linearGradient id="atelierTitle"><stop stop-color="#FFFFFF"/><stop offset=".48" stop-color="#DCEAF8"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient><radialGradient id="atelierTypeVeil"><stop stop-color="#070C14" stop-opacity=".9"/><stop offset="1" stop-color="#070C14" stop-opacity="0"/></radialGradient></defs>';
 let b=cosmicDefs+mask+'<path d="'+wave(-9)+'" fill="'+t.accent+'" opacity=".13"/><path d="'+wave(-4)+'" fill="'+t.line+'" opacity=".22"/><g clip-path="url(#atelierMask)"><rect width="'+w+'" height="'+h+'" fill="url(#atelierSky)"/><svg x="0" y="0" width="'+w+'" height="'+h+'" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice" opacity=".92">'+cosmic+'</svg>';
 // Restore the old, mature lensed disk, now behind the natural embedding.
 const sc=mobile?.46:.58, hx=w*.18-840*sc,hy=cy-250*sc;
 b+='<g transform="translate('+fmt(hx)+' '+fmt(hy)+') scale('+sc+')" opacity=".83">'+hole+'</g>';
 b+=growth(w,h,mobile);
 b+='<ellipse cx="'+w/2+'" cy="'+(mobile?158:118)+'" rx="'+(w*.48)+'" ry="'+(mobile?180:128)+'" fill="url(#atelierTypeVeil)"/>';
 const ty=typography(mobile),nameSize=mobile?100:128,nameY=mobile?160:145,nameWidth=mobile?568:786;
 b+=text(w/2,mobile?62:46,'STRUCTURAL ATELIER',ty.small,'#AFC2D8',{anchor:'middle',weight:500,spacing:3.8});
 b+=text(w/2,nameY,I.login,nameSize,'url(#atelierTitle)',{anchor:'middle',family:script,italic:true,length:nameWidth,weight:500});
 b+='<path d="M'+fmt(w*.19)+' '+fmt(nameY+20)+' Q'+w/2+' '+fmt(nameY+50)+' '+fmt(w*.82)+' '+fmt(nameY+9)+'" fill="none" stroke="#A9C7E3" stroke-width="1.2" opacity=".62"/>';
 b+=text(w/2,nameY+(mobile?72:59),I.bio||'Finding structure. Building systems.',ty.body,'#E2EAF3',{anchor:'middle',family:serif});
 b+=text(w/2,nameY+(mobile?109:89),String(I.name||'').toUpperCase(),ty.small,'#91A8C1',{anchor:'middle',spacing:3});
 const captions=[T(locale,'NATURE','自然'),T(locale,'STRUCTURE','结构'),T(locale,'ENGINEERING','工程')];
 for(let i=0;i<3;i++)b+=text(w*[.18,.5,.82][i],cy+(mobile?105:108),captions[i],ty.label,'#C0D2E5',{anchor:'middle',spacing:2});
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
 const ty=typography(mobile),fsiz=ty.label,noteSize=ty.note,rail=mobile?207:298;
 for(const rows of [left,right])for(const row of rows){row.lines=split(row.name,(rail-22)/fsiz);row.noteLines=split([row.owner,row.note].filter(Boolean).join(' · '),(rail-22)/noteSize);row.height=row.lines.length*(fsiz+3)+row.noteLines.length*(noteSize+3)+13}
 const minH=Math.max(...[left,right].map(rows=>rows.reduce((a,x)=>a+x.height,0)),310);
 const all=[...left,...right].map(row=>row.p);
 const bounds=[Math.max(0,Math.min(...all.map(p=>p[0]))-.10),Math.max(0,Math.min(...all.map(p=>p[1]))-.13),Math.min(1,Math.max(...all.map(p=>p[0]))+.10),Math.min(1,Math.max(...all.map(p=>p[1]))+.13)];
 const cropW=(bounds[2]-bounds[0])*1000,cropH=(bounds[3]-bounds[1])*680;
 const imgW=w-2*rail,imgH=imgW*cropH/cropW,imgX=rail;
 const h=Math.ceil(Math.max(mobile?540:490,minH+100,imgH+95)),imgY=(h-imgH)*.5;
 let b='<svg x="'+imgX+'" y="'+fmt(imgY)+'" width="'+imgW+'" height="'+fmt(imgH)+'" viewBox="'+fmt(bounds[0]*1000)+' '+fmt(bounds[1]*680)+' '+fmt(cropW)+' '+fmt(cropH)+'">'+image(await png(key,theme),0,0,1000,680)+'</svg>';
 const header=key==='knowledge'?[T(locale,'Source repositories','源码仓库'),T(locale,'Observed topics','观测主题')]:[T(locale,'Contribution type','贡献类型'),T(locale,'External repositories','外部仓库')];
 b+=text(pad,35,header[0],ty.label,t.muted,{weight:600})+text(w-pad,35,header[1],ty.label,t.muted,{weight:600,anchor:'end'});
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
 const key=projectKey(r),t=themes[theme],w=mobile?680:1200,p=mobile?28:32;
 const ty=typography(mobile),fsiz=ty.body,title=ty.title,sub=ty.note;
 const textW=mobile?w-2*p:690,visualW=mobile?432:445;
 const tech=graph.get(r.name)?.technologies||[],facts=[r.language,r.license,...tech.filter(x=>x!==r.language)].filter(Boolean);
 const desc=split(r.description||'',textW/fsiz);
 const tags=split(facts.join('  ·  '),textW/sub);
 const textH=title+37+desc.length*(fsiz+9)+16+tags.length*(sub+7)+42;
 const h=mobile?Math.ceil(textH+visualW*.68+12):Math.max(245,textH+15);
 const picX=mobile?(w-visualW)/2:w-visualW-10,picY=mobile?textH+4:(h-visualW*.68)/2;
 let b=image(await png(key,theme),picX,picY,visualW,visualW*.68);
 b+=line(p,13,w-p,13,t.line,.75,.48);
 b+=text(p,title+24,r.name,title,t.ink,{weight:650,family:face,length:r.name.length*title*.6>textW?textW:undefined});
 let y=title+62;
 for(const d of desc){b+=text(p,y,d,fsiz,t.ink);y+=fsiz+9}
 y+=12;
 for(const tag of tags){b+=text(p,y,tag,sub,t.muted);y+=sub+7}
 b+=brandMark('github','',p,y+10-sub*.82,sub*.94,t.accent)+text(p+sub*1.33,y+10,'GitHub  ↗',sub,t.accent,{weight:600});
 return svg(w,h,r.name+' — '+(r.description||'')+' — '+facts.join(', '),b);
}
async function evolution(locale,theme,mobile){
 const w=mobile?680:1200,t=themes[theme],ty=typography(mobile),h=mobile?490:430,p=mobile?28:32;
 const d=D.contributions.current,s=d.summary;
 const cells=[[num(s.total),T(locale,'Contributions','贡献')],[num(s.activeDays),T(locale,'Active days','活跃天')],[num(s.longestStreak),T(locale,'Longest streak','最长连续')],[num(s.maxDay),T(locale,'Peak day','单日峰值')]];
 const ncol=mobile?2:4,top=mobile?196:104;
 let b='';
 cells.forEach(([v,label],i)=>{const x=p+(i%ncol)*(w-2*p)/ncol,y=ty.number+5+Math.floor(i/ncol)*90;b+=text(x+(w-2*p)/ncol/2,y,v,ty.number,t.ink,{weight:650,anchor:'middle'})+text(x+(w-2*p)/ncol/2,y+ty.label+7,label,ty.label,t.muted,{anchor:'middle'})});
 const iw=w-2*p,ih=h-top-40;
 b+='<svg x="'+p+'" y="'+top+'" width="'+iw+'" height="'+ih+'" viewBox="0 145 1000 390" preserveAspectRatio="xMidYMid meet">'+image(await png('evolution',theme),0,0,1000,680)+'</svg>';
 b+=text(p,h-11,date(d.from),ty.note,t.muted)+text(w-p,h-11,date(d.to),ty.note,t.muted,{anchor:'end'});
 return svg(w,h,T(locale,'Contribution time landscape','贡献时间景观'),b);
}
function impact(locale,theme,mobile){
 const t=themes[theme],w=mobile?680:1200,p=mobile?28:32,ty=typography(mobile),tot=D.repositories.totals,langs=D.languages;
 const metrics=[['Stars','星标',tot.stars],['Forks','派生',tot.forks],['Repositories','源码库',tot.repos]];
 const rowH=ty.body+23,top=ty.number+ty.label+49,h=top+langs.length*rowH+ty.note+35;let b='';
 for(let i=0;i<metrics.length;i++){const [en,zh,v]=metrics[i],x=p+(w-2*p)*(i+.5)/3;b+=text(x,ty.number+7,num(v),ty.number,t.ink,{weight:650,anchor:'middle'})+text(x,ty.number+ty.label+14,T(locale,en,zh),ty.label,t.muted,{anchor:'middle'})}
 b+=line(p,top-12,w-p,top-12,t.line,1,.55);
 const barX=mobile?235:300,end=w-p-ty.body*4.5;
 langs.forEach((l,i)=>{const y=top+ty.body+i*rowH,per=Number(l.percent),sz=ty.body;const length=l.name.length*sz*.61>barX-p-12?barX-p-12:undefined;b+=text(p,y,l.name,sz,t.ink,{length})+'<rect x="'+barX+'" y="'+(y-15)+'" width="'+(end-barX)+'" height="11" rx="5.5" fill="'+t.quiet+'" opacity=".55"/><rect x="'+barX+'" y="'+(y-15)+'" width="'+fmt((end-barX)*per/100)+'" height="11" rx="5.5" fill="'+(i===0?t.accent:i===1?t.alt:t.line)+'"/>'+text(w-p,y,per.toFixed(2)+'%',sz,t.ink,{anchor:'end'})});
 b+=text(p,h-7,T(locale,'Language distribution · GitHub source bytes','语言构成 · GitHub 源码字节'),ty.note,t.muted);
 return svg(w,h,T(locale,'Adoption and language composition','采用情况与语言构成'),b);
}
// The existing catalog is the only brand-icon authority. The globe is the generic website mark.
function brandMark(kind,href,x,y,size,color){
 const brand=resolveEditorialBrand(kind,href);
 if(brand.path)return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/24)+')"><path d="'+esc(brand.path)+'" fill="'+color+'"/></g>';
 return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/24)+')" fill="none" stroke="'+color+'" stroke-width="1.6"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20M4.5 6.5h15M4.5 17.5h15"/></g>';
}
const identityLinks=[{label:'Website',url:I.blog,kind:'website'},{label:'GitHub',url:I.profileUrl,kind:'github'},{label:'ORCID',url:I.orcid?.url,kind:'orcid'},...(I.social||[]).map(v=>({...v,kind:'social',label:v.label||socialBrand(v.provider,v.url).label}))].filter(v=>v.url);
const uniqueLinks=[...new Map(identityLinks.map(v=>[v.url,v])).values()];
const linkKey=v=>'link-'+crypto.createHash('sha256').update(v.url).digest('hex').slice(0,12);
function linkBadge(v,theme){
 const t=themes[theme],w=Math.ceil(46+units(v.label)*15),h=34;
 const icon=resolveEditorialBrand(v.kind,v.url);
 const accent=v.kind==='orcid'?(theme==='dark'?'#B6D65D':'#547C12'):v.brand==='huggingface'?(theme==='dark'?'#F5CA66':'#916612'):t.accent;
 let b='<rect x=".7" y=".7" width="'+(w-1.4)+'" height="32.6" rx="7" fill="'+t.quiet+'" fill-opacity="'+(theme==='dark'?'.24':'.38')+'" stroke="'+t.line+'" stroke-opacity=".32"/>';
 b+=brandMark(v.kind,v.url,10,8,18,accent);
 b+=text(36,22.5,v.label,15,t.ink,{weight:600});
 return svg(w,h,v.label,b);
}
function identityRail(){
 return '<p align="center">'+uniqueLinks.map(v=>'<a href="'+esc(v.url)+'"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+linkKey(v)+'-dark.svg"><img src="./assets/atelier/'+linkKey(v)+'-light.svg" height="34" alt="'+esc(v.label)+'"></picture></a>').join(' &nbsp; ')+'</p>';
}
function adoptionTable(locale,theme,mobile){
 const t=themes[theme],ty=typography(mobile),w=mobile?680:1200,p=mobile?26:32;
 const widths=[.49,.17,.17,.17],col=widths.map((_,i)=>p+(w-2*p)*widths.slice(0,i+1).reduce((a,b)=>a+b,0));
 const names=[T(locale,'Repository','源码仓库'),T(locale,'Stars','星标'),T(locale,'Forks','派生'),T(locale,'Watch','订阅')];
 let b='',y=ty.label+15;
 for(let i=0;i<4;i++)b+=text(i===0?p:col[i]-10,y,names[i],ty.label,t.muted,{anchor:i===0?'start':'end',weight:650});
 y+=20;b+=line(p,y,w-p,y,t.accent,1.5,.75);
 for(const [i,r] of R.entries()){
  const lines=split(r.name,(col[0]-p-24)/ty.label);
  const rowH=Math.max(ty.body+24,lines.length*(ty.label+6)+22);
  if(i%2===0)b+='<rect x="'+p+'" y="'+fmt(y+1)+'" width="'+(w-2*p)+'" height="'+fmt(rowH-2)+'" rx="5" fill="'+t.quiet+'" opacity=".21"/>';
  lines.forEach((v,j)=>b+=text(p+10,y+ty.label+13+j*(ty.label+6),v,ty.label,t.ink,{weight:550}));
  [r.stars,r.forks,r.subscribers].forEach((v,j)=>b+=text(col[j+1]-10,y+(rowH+ty.body*.7)/2,num(v),ty.body,t.ink,{anchor:'end',weight:500}));
  y+=rowH;b+=line(p,y,w-p,y,t.line,.7,.28);
 }
 return svg(w,Math.ceil(y+14),T(locale,'Repository adoption table','项目采用情况'),b);
}

// Quantitative views share the same typography, label measurement and theme as the spatial scenes.
function measureRows(rows,locale,theme,mobile,title,caption){
 const w=mobile?680:1200,p=mobile?28:32,t=themes[theme],ty=typography(mobile);
 const labelW=(w-2*p)*.43,barX=p+labelW+12,barEnd=w-p-ty.body*3.6;
 const maximum=Math.max(1,...rows.map(r=>r.value)),rh=ty.label+20;
 let y=ty.heading+18,b=text(p,y,title,ty.heading,t.ink,{weight:650});
 y+=ty.note+14;b+=text(p,y,caption,ty.note,t.muted);y+=20;
 for(const r of rows){
  const names=split(r.name,labelW/ty.label),height=Math.max(rh,names.length*(ty.label+5)+13);
  const base=y+ty.label+5;
  names.forEach((n,j)=>b+=text(p,base+j*(ty.label+5),n,ty.label,t.ink,{weight:500}));
  const cy=y+height/2;
  b+=line(barX,cy,barEnd,cy,t.line,1,.26)+line(barX,cy,barX+(barEnd-barX)*r.value/maximum,cy,t.accent,3,.92);
  b+='<circle cx="'+fmt(barX+(barEnd-barX)*r.value/maximum)+'" cy="'+fmt(cy)+'" r="3.4" fill="'+t.accent+'"/>';
  b+=text(w-p,cy+ty.label*.35,r.label,ty.label,t.ink,{anchor:'end',weight:550});
  y+=height;
 }
 return svg(w,Math.ceil(y+12),title,b);
}
function researchWeights(l,theme,mobile){
 const rows=signals.slice().sort((a,b)=>b.score-a.score||a.slug.localeCompare(b.slug)).map(r=>({name:r.slug.replace(/-/g,' '),value:r.score,label:Number(r.score).toFixed(2)}));
 return measureRows(rows,l,theme,mobile,T(l,'Research signal weights','研究信号权重'),T(l,'Selected topics · derived metadata score','代表主题 · 元数据派生权重'),);
}
function technologyDistribution(l,theme,mobile){
 const rows=P.analytics.technologies.slice().sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)).map(r=>({name:r.name,value:r.count,label:num(r.count)}));
 return measureRows(rows,l,theme,mobile,T(l,'Engineering technologies','工程技术构成'),T(l,'Source repositories using each technology','采用该技术的源码仓库数'));
}
function contributionCalendar(l,theme,mobile){
 const t=themes[theme],ty=typography(mobile),w=mobile?680:1200,p=mobile?28:32;
 const current=D.contributions.current,previous=D.contributions.previous,days=current.days;
 const first=Date.parse(days[0]?.[0]||current.from),offset=(new Date(first).getUTCDay()+6)%7;
 const weeks=Math.ceil((days.length+offset)/7),perBand=mobile?Math.ceil(weeks/2):weeks,bands=Math.ceil(weeks/perBand);
 const left=p+ty.small*2.4,cell=(w-p-left)/perBand,gap=Math.max(2,cell*.15),size=cell-gap;
 const bandH=ty.label+7*cell+ty.note+16,top=ty.heading+42;
 let b=text(p,ty.heading+14,T(l,'Daily contribution calendar','每日贡献日历'),ty.heading,t.ink,{weight:650});
 const max=Math.max(1,...days.map(d=>d[1]));
 for(let band=0;band<bands;band++){
  const y=top+band*bandH;
  for(const [i,day] of (l==='zh'?['一','三','五','日']:['M','W','F','S']).entries())b+=text(p,y+ty.label+2*i*cell+size*.73,day,ty.small,t.muted);
  let month=-1;
  for(let i=Math.max(0,band*perBand*7-offset);i<days.length;i++){
   const absolute=i+offset,week=Math.floor(absolute/7),col=week-band*perBand;
   if(col>=perBand)break;
   const [d,n]=days[i],x=left+col*cell,yy=y+ty.label+(absolute%7)*cell;
   const m=Number(d.slice(5,7));
   if(m!==month&&(absolute%7===0||i===Math.max(0,band*perBand*7-offset))){
    b+=text(x,y-3,l==='zh'?m+'月':new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')),ty.small,t.muted);
    month=m;
   }
   const alpha=n?(.25+.75*Math.log1p(n)/Math.log1p(max)):.16;
   b+='<rect x="'+fmt(x)+'" y="'+fmt(yy)+'" width="'+fmt(size)+'" height="'+fmt(size)+'" rx="'+fmt(size*.19)+'" fill="'+(n?t.accent:t.line)+'" opacity="'+fmt(alpha)+'"><title>'+esc(d+' · '+num(n))+'</title></rect>';
  }
 }
 let y=top+bands*bandH+ty.note;
 b+=text(p,y,T(l,'Daily count · logarithmic intensity','每日次数 · 对数色阶'),ty.note,t.muted);y+=ty.heading+34;
 b+=line(p,y-ty.heading-10,w-p,y-ty.heading-10,t.line,.8,.5);
 b+=text(p,y,T(l,'Equal-length contribution windows','等长贡献周期对比'),ty.heading,t.ink,{weight:650});y+=ty.note+16;
 const columns=mobile?[.52,.76,1]:[.5,.75,1];
 const xx=columns.map(x=>p+(w-2*p)*x);
 b+=text(xx[1],y,T(l,'Previous','上一周期'),ty.note,t.muted,{anchor:'end'})+text(xx[2],y,T(l,'Current','当前周期'),ty.note,t.muted,{anchor:'end'});
 y+=ty.label+16;
 for(const [key,en,zh] of [['total','Contributions','贡献次数'],['activeDays','Active days','活跃天数'],['longestStreak','Longest streak','最长连续'],['maxDay','Peak day','单日峰值']]){
  b+=text(p,y,T(l,en,zh),ty.label,t.ink)+text(xx[1],y,num(previous.summary[key]),ty.label,t.muted,{anchor:'end'})+text(xx[2],y,num(current.summary[key]),ty.label,t.ink,{anchor:'end',weight:600});y+=ty.label+19;
 }
 return svg(w,Math.ceil(y+7),T(l,'Contribution calendar and comparison','贡献日历与周期对比'),b);
}
function lifecycle(l,theme,mobile){
 const w=mobile?680:1200,p=mobile?28:32,t=themes[theme],ty=typography(mobile);
 const rows=R.slice().sort((a,b)=>a.createdAt.localeCompare(b.createdAt)),end=Date.parse(P.snapshot.date+'T23:59:59Z'),start=Math.min(end,...rows.map(r=>Date.parse(r.createdAt)));
 const x0=p,x1=w-p,X=d=>x0+(x1-x0)*(Date.parse(d)-start)/Math.max(1,end-start);
 let y=ty.heading+16,b=text(p,y,T(l,'Repository lifetimes','仓库生命周期'),ty.heading,t.ink,{weight:650});y+=ty.note+17;
 b+=text(p,y,T(l,'Creation → latest recorded push · release markers','创建 → 最近推送 · 版本发布标记'),ty.note,t.muted);y+=24;
 for(const r of rows){
  const nameLines=split(r.name,(w-2*p)/ty.label);
  nameLines.forEach(n=>{y+=ty.label+4;b+=text(p,y,n,ty.label,t.ink,{weight:600})});
  y+=20;b+=line(x0,y,x1,y,t.line,1,.2)+line(X(r.createdAt),y,X(r.pushedAt),y,t.accent,3,.8);
  for(const d of [r.createdAt,r.pushedAt])b+='<circle cx="'+fmt(X(d))+'" cy="'+y+'" r="4" fill="'+t.accent+'"/>';
  for(const release of D.releases.filter(v=>v.repo===r.name)){
   const x=X(release.published_at);
   b+='<path d="M'+fmt(x)+' '+(y-6)+'l5 6 -5 6 -5 -6Z" fill="'+t.alt+'"><title>'+esc(release.tag+' · '+date(release.published_at))+'</title></path>';
  }
  y+=ty.note+12;b+=text(p,y,date(r.createdAt),ty.note,t.muted)+text(w-p,y,date(r.pushedAt),ty.note,t.muted,{anchor:'end'});y+=19;
 }
 return svg(w,Math.ceil(y+10),T(l,'Repository lifecycle timeline','项目生命周期时间轴'),b);
}
function starHistory(l,theme,mobile){
 const w=mobile?680:1200,p=mobile?28:32,t=themes[theme],ty=typography(mobile);
 const rows=D.stars.history.slice().sort((a,b)=>a.date.localeCompare(b.date));
 const h=mobile?310:285,top=ty.heading+65,bottom=h-ty.note-34,left=p+ty.label*2.7,right=w-p-ty.label*1.7;
 const maximum=Math.max(1,...rows.map(r=>r.total)),first=Date.parse(rows[0]?.date||P.snapshot.date),last=Date.parse(rows.at(-1)?.date||P.snapshot.date);
 const X=d=>last===first?(left+right)/2:left+(right-left)*(Date.parse(d)-first)/(last-first),Y=v=>bottom-(bottom-top)*v/maximum;
 let b=text(p,ty.heading+15,T(l,'Observed star history','观测星标历史'),ty.heading,t.ink,{weight:650});
 b+=text(p,ty.heading+ty.note+29,T(l,'Recorded snapshots · no interpolation','真实观测快照 · 不插值'),ty.note,t.muted);
 for(const v of [0,maximum]){b+=line(left,Y(v),right,Y(v),t.line,.8,.5)+text(left-9,Y(v)+ty.note*.33,num(v),ty.note,t.muted,{anchor:'end'})}
 rows.forEach(r=>{const x=X(r.date),y=Y(r.total);b+='<circle cx="'+fmt(x)+'" cy="'+fmt(y)+'" r="4.8" fill="'+t.accent+'"><title>'+esc(r.date+' · '+num(r.total))+'</title></circle>'});
 if(rows.length){b+=text(left,bottom+ty.note+14,rows[0].date,ty.note,t.muted);if(rows.length>1)b+=text(right,bottom+ty.note+14,rows.at(-1).date,ty.note,t.muted,{anchor:'end'})}
 return svg(w,h,T(l,'Observed star history','观测星标历史'),b);
}
function footer(l,theme,mobile){
 const w=mobile?680:1200,h=mobile?104:88,t=themes[theme],ty=typography(mobile);
 let b='';
 for(let i=0;i<3;i++){const y=18+i*5;b+='<path d="M0 '+y+' C'+fmt(w*.2)+' '+(y-19)+' '+fmt(w*.33)+' '+(y+21)+' '+fmt(w*.5)+' '+y+' S'+fmt(w*.84)+' '+(y-13)+' '+w+' '+(y+4)+'" fill="none" stroke="'+t.line+'" stroke-width="'+(i===0?1.2:.65)+'" opacity="'+(.62-i*.16)+'"/>'}
 b+=text(w/2,h-12,T(l,'From the unknown, through zero, toward infinity.','从未知，经零，走向无穷。'),ty.note,t.muted,{anchor:'middle',italic:true});
 return svg(w,h,T(l,'Identity coda','身份尾声'),b);
}
function liveWork(l){
 const n=D.now,t=(en,zh)=>T(l,en,zh),rows=[];
 if(n.building)rows.push([t('Building','正在构建'),link(n.building.repository,n.building.url)+' · '+date(n.building.pushedAt)]);
 if(n.shipping)rows.push([t('Shipping','最新发布'),link(n.shipping.repository+' '+n.shipping.tag,n.shipping.url)+' · '+date(n.shipping.publishedAt)]);
 if(n.contributing)rows.push([t('Contributing','开源贡献'),link(n.contributing.repository+' #'+n.contributing.number,n.contributing.url)+' · '+md(n.contributing.state)]);
 return rows.map(([a,b])=>'**'+a+'** · '+b).join('  \n');
}

const details=(name,body)=>'<details>\n<summary><b>'+esc(name)+'</b></summary>\n\n'+body+'\n\n</details>';
const bullet=items=>items.map(x=>'- '+x).join('\n');
const heading=(n,x)=>'## '+String(n).padStart(2,'0')+' · '+x;
const sectionIds=['identity','knowledge','systems','relations','evolution','impact'];
const sectionAnchor=n=>'<a name="'+sectionIds[n-1]+'"></a>';
const navRail=H=>'<p align="center">'+H.map((h,i)=>'<a href="#'+sectionIds[i]+'">'+esc(h)+'</a>').join(' &nbsp;·&nbsp; ')+'</p>';
function readme(l){
 const t=(a,b)=>T(l,a,b),H=l==='zh'?['身份','知识','系统','关系','演化','影响']:['Identity','Knowledge','Systems','Relations','Evolution','Impact'];
 const rail=identityRail();
 const records=C.recentPullRequests.map(r=>link(r.repository+' #'+r.number,r.url)+' — '+md(r.title)+' · '+date(r.occurredAt)+' · '+md(r.state));
 const releases=D.releases.map(r=>link(r.repo+' · '+r.tag,r.url)+' — '+date(r.published_at)+' · '+md(r.name||''));
 const achievements=D.achievements.map(a=>'<a href="'+esc(a.url)+'"><img src="'+esc(a.imageUrl)+'" width="76" height="76" alt="'+esc(a.name+' ×'+(a.multiplier||1))+'"></a>').join(' &nbsp; ');
 const nameMeaning=t('**X** is the algebraic unknown. **ZERO** and **ALEPH** overlap at E, evoking ℵ₀, the cardinality of the natural numbers. Borges’ Aleph is a point containing all other points. From the unknown, through zero, toward infinity.','**X** 是代数未知量，**ZERO** 与 **ALEPH** 在 E 处重合，呼应自然数集合的基数 ℵ₀。博尔赫斯笔下的阿莱夫是包含其他所有点的一点。从未知，经零，走向无穷。');
 return [
 picture('hero-'+l,I.login+' — '+I.bio),
 '<p align="center"><a href="./README.md">English</a> · <a href="./README.zh-CN.md">中文</a></p>',
 navRail(H),
 sectionAnchor(1),heading(1,H[0]),
 '<p align="center">'+t('Mathematical structures offer a common language for the natural universe and engineered systems. Science discovers and abstracts structures; engineering constructs and transforms them.','数学结构是认识自然宇宙与人工系统的统一语言。科学发现与抽象结构，工程构造与变换结构。')+'</p>',
 '<p align="center">'+[I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).map(esc).join(' · ')+'</p>',
 rail,
 liveWork(l),
 details(t('X / ZERO / ALEPH','X / ZERO / ALEPH'),nameMeaning),
 '<img src="./assets/profile-maodie-pixel.svg" width="100%" alt="'+t('Animated maodie desk pet','动态耄耋桌宠')+'">',
 sectionAnchor(2),heading(2,H[1]),
 picture('knowledge-'+l,t('Repository-derived knowledge space with directly named topics and observed incidence edges.','仓库衍生知识空间：真实主题、项目名称及成员关系。')),
 t('Topics and repository membership are derived from public metadata; connections indicate observed associations.','主题及成员关系来自公开元数据，连线表示实际观测关联。'),
 picture('research-weights-'+l,t('Selected research signal scores','代表研究信号权重')),
 picture('technology-'+l,t('Engineering technology adoption','工程技术构成')),
 details(t('Complete knowledge index','完整知识索引'),bullet(D.researchSignals.map(s=>'**'+md(s.slug)+'** · '+Number(s.score).toFixed(2)+' — '+md(s.repositories.join(', '))))),
 sectionAnchor(3),heading(3,H[2]),
 ...R.map(r=>picture(projectKey(r),r.name+' — '+(r.description||'')+' — '+(graph.get(r.name)?.technologies||[]).join(', '),r.url)),
 details(t('Complete source repository index','完整源码仓库索引'),bullet(R.map(r=>link(r.name,r.url)+' · '+md(r.license||t('License not specified','未标注许可证'))+' · '+md(r.language||'')+(r.description?' — '+md(r.description):'')))),
 details(t('Technology and manifest index','技术与依赖清单'),R.map(r=>{const v=P.technologies[r.name];return '**'+link(r.name,r.url)+'**'+(v?.technologies.length?' · '+md(v.technologies.join(', ')):'')+(v?.manifests.length?'\n\n'+bullet(v.manifests.map(m=>link(m.path,r.url+'/blob/'+encodeURIComponent(r.defaultBranch)+'/'+m.path))):'')+(v?.dependencies.length?'\n\n'+md(v.dependencies.join(', ')):'')}).join('\n\n')),
 ...(D.publications.length?['### '+t('Publications','学术成果'),bullet(D.publications.map(p=>link(p.title,p.url||p.doi&&('https://doi.org/'+p.doi))))]:[]),
 ...(D.writing.items.length?['### '+t('Writing','写作'),bullet(D.writing.items.map(p=>link(p.title,p.url)))]:[]),
 sectionAnchor(4),heading(4,H[3]),
 picture('relations-'+l,t('Three-dimensional contribution flow; direct project names and commit, PR and review counts.','三维贡献流场：外部项目名称及提交、PR、审查数量。')),
 details(t('External projects and merged contributions','外部项目与已合并贡献'),bullet(C.contributorPortfolio.projects.map(r=>link(r.repository,r.url)+' · '+num(r.mergedPullRequests)+' '+t('merged PRs','已合并 PR')+' · '+date(r.lastMergedAt)+' — '+md(r.description||'')))),
 details(t('Pull request records','PR 明细'),bullet(records)),
 details(t('Internal repository affinities','内部项目相似关系'),bullet(P.projectGraph.edges.map(e=>md(e.source+' ↔ '+e.target)+' · '+Number(e.weight).toFixed(3)+' · '+md(Object.entries(e.signals).filter(([k,v])=>v>0).map(([k])=>k).join(', '))))),
 sectionAnchor(5),heading(5,H[4]),
 picture('evolution-'+l,t('Contribution landscape; height follows logarithmic daily counts.','贡献时间景观，柱高为日贡献数量的对数映射。')),
 picture('calendar-'+l,t('Daily contributions and equal-length period comparison','每日贡献与等长周期对比')),
 details(t('Animated contribution snake','动态贡献贪吃蛇'),'<picture>\n<source media="(prefers-color-scheme: dark)" srcset="./assets/github-contribution-grid-snake-dark.svg">\n<img src="./assets/github-contribution-grid-snake.svg" width="100%" alt="Contribution snake">\n</picture>'),
 picture('lifetimes-'+l,t('Repository lifetimes and releases','项目生命周期及发布')),
 details(t('Repository lifetimes and release history','项目生命周期与版本历史'),bullet(R.map(r=>link(r.name,r.url)+' · '+date(r.createdAt)+' → '+date(r.pushedAt)))+'\n\n'+bullet(releases)),
 details(t('Recorded events','历史事件'),bullet(P.events.slice().sort((a,b)=>String(b.occurredAt).localeCompare(String(a.occurredAt))).map(e=>date(e.occurredAt)+' · '+md(e.type)+' · '+md(e.key)))),

 I.blog?link(t('Full historical archive','完整历史档案'),new URL('archive.html',I.blog).href):'',
 sectionAnchor(6),heading(6,H[5]),
 picture('impact-'+l,t('Current adoption and exact source language distribution.','当前采用规模及源码语言构成。')),
 D.stars.history.length?picture('star-history-'+l,t('Observed star history','观测星标历史')):'',
 D.stars.history.length?details(t('Star history records','星标历史明细'),bullet(D.stars.history.map(s=>date(s.date)+' · '+num(s.total)))):'',
 details(t('Portfolio activity and engineering health','项目活跃度与工程运行情况'),bullet([
  t('Active source repositories in 30 days','近30天活跃源码仓库')+' · '+num(D.repositories.totals.active30),
  t('Public repositories','公开仓库')+' · '+num(I.publicRepos),
  t('Followers / following','关注者 / 正在关注')+' · '+num(I.followers)+' / '+num(I.following),
  t('Releases in 365 days','365天内发布')+' · '+num(P.analytics.shipping.releases365),
  t('Indexed external PRs','已索引外部 PR')+' · '+num(P.analytics.collaboration.indexedExternalPullRequests),
  ...P.analytics.workflowHealth.byRepository.map(r=>md(r.repository)+' · '+num(r.successes)+' / '+num(r.completed)+' '+t('successful completed workflows','成功的已完成工作流')+(r.latestUrl?' · '+link(t('Latest run','最近运行'),r.latestUrl):''))
 ])),
 details(t('Repository adoption','项目采用情况'),picture('adoption-'+l,t('Repository adoption: stars, forks and subscribers','项目采用：星标、派生与订阅'))),
 achievements?'### '+t('Achievements','官方成就'):'',
 achievements?'<p align="center">'+achievements+'</p>':'',
 achievements?'<p align="center"><sub>'+D.achievements.map(a=>esc(a.name)+(a.multiplier>1?' ×'+a.multiplier:'')).join(' · ')+'</sub></p>':'',
 '<p align="center"><a href="'+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml"><img src="'+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml/badge.svg?branch=main" height="22" alt="Profile updater"></a></p>',
 '<p align="center"><sub>'+t('Generated from public GitHub data.','根据 GitHub 公开数据自动生成。')+' · <a href="./profile-data.json">'+t('Source data','原始数据')+'</a></sub></p>',
 picture('footer-'+l,t('From the unknown, through zero, toward infinity.','从未知，经零，走向无穷。'))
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
  await save('adoption-'+locale+suffix,adoptionTable(locale,theme,mobile));
  await save('research-weights-'+locale+suffix,researchWeights(locale,theme,mobile));
  await save('technology-'+locale+suffix,technologyDistribution(locale,theme,mobile));
  await save('calendar-'+locale+suffix,contributionCalendar(locale,theme,mobile));
  await save('lifetimes-'+locale+suffix,lifecycle(locale,theme,mobile));
  if(D.stars.history.length)await save('star-history-'+locale+suffix,starHistory(locale,theme,mobile));
  await save('footer-'+locale+suffix,footer(locale,theme,mobile));
 }
 for(const r of R)await save(projectKey(r)+suffix,await projectArt(r,theme,mobile));
}
for(const theme of Object.keys(themes))for(const v of uniqueLinks)await save(linkKey(v)+'-'+theme+'.svg',linkBadge(v,theme));
for(const locale of ['en','zh'])await write(path.join(ROOT,locale==='en'?'README.md':'README.zh-CN.md'),readme(locale));
for(const file of await fs.readdir(A))if(file.endsWith('.svg')&&!generated.has(file))await fs.unlink(path.join(A,file));
console.log(JSON.stringify({snapshot:D.snapshotHash,chapters:6,projects:R.length,signals:signals.length,collaborations:C.repositories.length,generated:generated.size}));
