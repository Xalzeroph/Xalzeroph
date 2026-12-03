import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolveEditorialBrand,socialBrand} from './profile-brand-icons.mjs';
import {PROFILE_SECTIONS} from './profile-sections.mjs';
const ROOT=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const A=path.join(ROOT,'assets','atelier');
const D=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8'));
const observedHistory=(await fs.readFile(path.join(ROOT,'data','profile','history.jsonl'),'utf8')).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse).sort((a,b)=>a.date.localeCompare(b.date));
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
const fmt=x=>Number(x.toFixed(2));
const themes={
 dark:{ink:'#f1f1f1',muted:'#b8b8b8',line:'#818181',strong:'#e6e6e6',accent:'#c7c7c7',alt:'#c3b5a2',quiet:'#353535'},
 light:{ink:'#171717',muted:'#565656',line:'#888888',strong:'#303030',accent:'#525252',alt:'#847563',quiet:'#e7e7e7'}
};
// Neutral reading surface, with deliberately different semantic accent families.
const domainColors={
 identity:{dark:['#c5a9d2','#e1bb88'],light:['#866392','#986b36']},
 knowledge:{dark:['#91b9ae','#d9bc8f'],light:['#487e70','#986c38']},
 systems:{dark:['#c6ac93','#a7b9bb'],light:['#90694b','#637e80']},
 relations:{dark:['#c7a6ce','#dfb98d'],light:['#805b91','#a2703f']},
 evolution:{dark:['#99b7a2','#ddb886'],light:['#527e62','#986a38']},
 impact:{dark:['#d5b88e','#a4b8d0'],light:['#987143','#567693']},
 health:{dark:['#96bfa2','#d6a09c'],light:['#427d56','#a4514a']}
};
function domainTheme(theme,domain){const pair=domainColors[domain]?.[theme];return pair?{...themes[theme],accent:pair[0],alt:pair[1]}:themes[theme];}
const face='-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Noto Sans CJK SC, Microsoft YaHei, Arial, sans-serif';
const serif=face;
// Source units are derived from effective GitHub reading widths, not from each panel independently.
const typography=mobile=>{const ratio=(mobile?680:1200)/(mobile?360:760);const scale=x=>Math.round(x*ratio);return {body:scale(16),label:scale(14),note:scale(13),title:scale(23),number:scale(30),heading:scale(16),small:scale(12)};};
// Optical spacing is expressed in effective reading pixels, then projected into SVG units.
const rhythm=mobile=>{const scale=v=>Math.round(v*(mobile?680/360:1200/760));return {edge:scale(20),fine:scale(3),inline:scale(5),close:scale(7),group:scale(12),section:scale(20),gutter:scale(18),bodyLead:scale(23),labelLead:scale(19),noteLead:scale(17),titleLead:scale(29),headingLead:scale(21)};};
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
// The astronomical cover intentionally retains its original cool spectrum.
// Other domains use their own accents on neutral surfaces.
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
 return '<p align="center">\n'+(href?'<a href="'+esc(href)+'">\n'+p+'\n</a>':p)+'\n</p>';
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

// One composition per domain. Geometry and annotation are rendered in a shared coordinate system.
function design(theme,mobile,domain){
 const w=mobile?680:1200,g=rhythm(mobile),p=g.edge,t=domainTheme(theme,domain),ty=typography(mobile);
 return {w,p,t,ty,g,inner:w-2*p};
}
const dot=(x,y,r,color,op=1)=>'<circle cx="'+fmt(x)+'" cy="'+fmt(y)+'" r="'+fmt(r)+'" fill="'+color+'" opacity="'+op+'"/>';
const rect=(x,y,w,h,color,op=1,r=0)=>'<rect x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(Math.max(0,w))+'" height="'+fmt(Math.max(0,h))+'" rx="'+fmt(r)+'" fill="'+color+'" opacity="'+op+'"/>';
const labelLines=(words,x,y,ty,color,step,opt={})=>words.map((v,i)=>text(x,y+i*step,v,ty,color,opt)).join('');
function seam(d,y){
 const {w,p,t}=d,mid=w/2;
 return '<path d="M'+p+' '+y+' Q'+fmt(mid*.65)+' '+(y-13)+' '+mid+' '+y+' T'+(w-p)+' '+y+'" fill="none" stroke="'+t.line+'" stroke-width=".85" opacity=".55"/>'+dot(mid,y,2.6,t.accent,.75);
}
// Transition from the preceding text baseline to the next heading baseline.
 // Include the previous descender and the full next line box, rather than confusing a baseline with a box edge.
function nextHeading(d,lastBaseline,lastSize=d.ty.note,gap=d.g.section){
 return lastBaseline+Math.ceil(lastSize*.25)+gap+d.ty.heading;
}
function measureText(d,l,y,title,note){
 const {w,t,ty,inner,g}=d;
 const titles=split(title,inner/ty.heading),notes=split(note,inner/ty.note);
 let b=labelLines(titles,w/2,y,ty.heading,t.ink,g.headingLead,{anchor:'middle',weight:650});
 const titleBottom=y+(titles.length-1)*g.headingLead;
 if(!notes.length)return {b,y:titleBottom+g.group};
 const noteY=titleBottom+ty.note+g.close;
 b+=labelLines(notes,w/2,noteY,ty.note,t.muted,g.noteLead,{anchor:'middle'});
 return {b,y:noteY+(notes.length-1)*g.noteLead+g.group};
}
function isometricCube(x,y,a,b,h,t){
 const A=fmt(x-a),B=fmt(x+a),X=fmt(x),Y=fmt(y),U=fmt(y-b),D=fmt(y+b),H=fmt(y+h),DH=fmt(y+b+h);
 return '<g stroke="'+t.line+'" stroke-width=".7" stroke-linejoin="round"><path d="M'+A+' '+Y+'L'+X+' '+U+'L'+B+' '+Y+'L'+X+' '+D+'Z" fill="'+t.strong+'"/><path d="M'+A+' '+Y+'L'+X+' '+D+'V'+DH+'L'+A+' '+H+'Z" fill="'+t.muted+'"/><path d="M'+X+' '+D+'L'+B+' '+Y+'V'+H+'L'+X+' '+DH+'Z" fill="'+t.accent+'"/></g>';
}
function sectionMetric(d,x,y,v,label,sub=''){
 const {t,ty,g}=d;let b=text(x,y,String(v),ty.number,t.ink,{anchor:'middle',weight:620})+text(x,y+ty.label+g.close,label,ty.label,t.muted,{anchor:'middle'});if(sub)b+=text(x,y+ty.label+g.close+g.noteLead,sub,ty.note,t.muted,{anchor:'middle'});return b;
}
function fitText(x,y,v,size,color,max,opt={}){
 return text(x,y,v,size,color,{...opt,length:units(v)*size>max?max:undefined});
}
// Mobile projection preserves all observed endpoints with explicit counts, avoiding narrow label rails.


async function network(key,l,theme,mobile){
 
 const d=design(theme,mobile,key==='knowledge'?'knowledge':'relations'),{w,p,t,ty,g,inner}=d,knowledge=key==='knowledge';
 const positions=JSON.parse(await fs.readFile(path.join(A,key+'-anchors.json'),'utf8'));
 const topicMap=new Map(signals.map(v=>[v.slug,v])),external=new Map(C.repositories.map(v=>[v.repository,v]));
 const totals=knowledge?null:C.repositories.reduce((a,r)=>[a[0]+r.commits,a[1]+r.pullRequests,a[2]+r.reviews],[0,0,0]);
 const tech=P.analytics.technologies;
 const railL=Math.round(inner*(mobile?.31:.25)),railR=railL;
 const rails=[[],[]],head=knowledge?T(l,'Repository × research incidence','仓库 × 研究主题关联'):T(l,'External collaboration flow','外部协作流场');
 for(const [id,a] of Object.entries(positions)){
  const colon=id.indexOf(':'),kind=id.slice(0,colon),name=id.slice(colon+1),left=kind==='repo'||kind==='type';
  let r={id,name,a,lines:[],notes:[],weight:0};
  if(kind==='repo')r.notes=graph.get(name)?.technologies||[];
  if(kind==='topic'){const v=topicMap.get(name);r.name=name.replace(/-/g,' ');r.weight=v?.score||0;r.notes=[T(l,'Weight ','权重 ')+r.weight.toFixed(2)];}
  if(kind==='type'){const names=['Commits','Pull requests','Reviews'],i=names.indexOf(name);r.name=T(l,name,['提交','合并请求','审查'][i]||name);r.notes=[num(totals[i])];}
  if(kind==='external'){const v=external.get(name),i=name.indexOf('/');r.name=name.slice(i+1);r.notes=[name.slice(0,i),[v?.commits,v?.pullRequests,v?.reviews].map(num).join('/')];r.weight=v?.total||0;}
  const rw=(left?railL:railR)-2*g.fine;
  r.lines=split(r.name,rw/ty.label);r.noteLines=split(r.notes.join(' · '),rw/ty.note);
  r.height=ty.label+Math.max(0,r.lines.length-1)*g.labelLead+(r.noteLines.length?r.noteLines.length*g.noteLead:0)+g.close;
  rails[left?0:1].push(r);
 }
 let y=ty.heading+g.close,b='';
 const h=measureText(d,l,y,head,knowledge?T(l,'Topic weight and observed technologies are attached to their own objects.','主题权重与观测技术直接附着于对应对象。'):T(l,'Three observed contribution types · counts are shown at their endpoints.','三类观测贡献 · 数值直接标注于对应端点。'));b+=h.b;y=h.y+ty.label;
 const top=y+g.close,all=rails.flat(),coords=all.map(r=>r.a);
 const bounds=[0,0,1,1];
 const imgW=inner-railL-railR,imgX=p+railL,cropW=(bounds[2]-bounds[0])*1000,cropH=(bounds[3]-bounds[1])*680,imgH=imgW*cropH/cropW;
 const bodyH=Math.max(imgH,...rails.map(a=>a.reduce((sum,r)=>sum+r.height,0)))+g.close,imgY=top+(bodyH-imgH)/2;
 b+=text(p+railL/2,y,knowledge?T(l,'Source repositories','源码仓库'):T(l,'Contribution type','贡献类型'),ty.label,t.muted,{anchor:'middle',weight:600})+text(w-p-railR/2,y,knowledge?T(l,'Research signals','研究信号'):T(l,'External repositories','外部仓库'),ty.label,t.muted,{anchor:'middle',weight:600});
 b+='<svg x="'+imgX+'" y="'+fmt(imgY)+'" width="'+fmt(imgW)+'" height="'+fmt(imgH)+'" viewBox="'+fmt(bounds[0]*1000)+' '+fmt(bounds[1]*680)+' '+fmt(cropW)+' '+fmt(cropH)+'">'+image(await png(key,theme),0,0,1000,680)+'</svg>';
 const project=(a)=>[imgX+(a[0]-bounds[0])/(bounds[2]-bounds[0])*imgW,imgY+(a[1]-bounds[1])/(bounds[3]-bounds[1])*imgH];
 const maxWeight=Math.max(1,...rails[1].map(r=>r.weight));
 for(const [side,rows] of rails.entries()){
  rows.sort((a,b)=>a.a[1]-b.a[1]||a.name.localeCompare(b.name));
  pack(rows,top,top+bodyH,r=>project(r.a)[1]);
  for(const r of rows){
   const [ax,ay]=project(r.a),yy=r.y+ty.label*.6,edge=side?w-p-railR+8:p+railL-8,x=side?w-p-railR/2:p+railL/2,anchor='middle';
   b+='<path d="M'+fmt(ax)+' '+fmt(ay)+' Q'+fmt(edge)+' '+fmt(ay)+' '+fmt(edge)+' '+fmt(yy)+'" fill="none" stroke="'+t.line+'" stroke-width="1" opacity=".73"/>'+dot(ax,ay,2.7,t.accent);
   b+=labelLines(r.lines,x,r.y+ty.label,ty.label,t.ink,g.labelLead,{anchor,weight:550});
   b+=labelLines(r.noteLines,x,r.y+(r.lines.length-1)*g.labelLead+ty.label+ty.note+g.fine,ty.note,t.muted,g.noteLead,{anchor});
   if(side&&r.weight>0){const length=(railR-24)*r.weight/maxWeight,base=r.y+r.height-4;b+=line(w-p-railR/2-length/2,base,w-p-railR/2+length/2,base,t.accent,2,.75);}
  }
 }
 // Animate real endpoints, not fictional connecting paths; the static Blender incidence remains readable.
 for(const r of rails[1])if(r.weight>0){const [x,yy]=project(r.a);b+='<circle cx="'+fmt(x)+'" cy="'+fmt(yy)+'" r="5" fill="none" stroke="'+t.accent+'" opacity=".4"><animate attributeName="r" values="4;8;4" dur="5s" repeatCount="indefinite"/><animate attributeName="opacity" values=".4;0;.4" dur="5s" repeatCount="indefinite"/></circle>';}
 y=top+bodyH+g.group;b+=seam(d,y);y+=ty.heading+g.group;
 if(knowledge){
  const m=measureText(d,l,y,T(l,'Engineering vocabulary','工程技术词汇'),T(l,'Repository counts · the same source set as the incidence field above','仓库数量 · 与上方关联空间共享同一源码集合'));b+=m.b;y=m.y;
  const max=Math.max(1,...tech.map(v=>v.count)),cols=mobile?2:3,cw=inner/cols,step=g.labelLead,towerH=max*g.close+g.labelLead+g.noteLead+g.group;
  for(const [i,v] of tech.entries()){const cx=p+(i%cols+.5)*cw,base=y+max*g.close+Math.floor(i/cols)*towerH;
   for(let k=0;k<v.count;k++)b+=isometricCube(cx,base-k*g.close,g.close*1.5,g.close*.75,g.close*.9,t);
   b+=text(cx,base+ty.label+g.group,v.name,ty.label,t.ink,{anchor:'middle',weight:550})+text(cx,base+ty.label+g.group+g.noteLead,num(v.count),ty.note,t.muted,{anchor:'middle'});
  }y+=Math.ceil(tech.length/cols)*towerH+g.close;
 }
 return svg(w,Math.ceil(y+g.close),head,b);
}
async function worksArt(l,theme,mobile){
 const d=design(theme,mobile,'systems'),{w,p,t,ty,g,inner}=d,groups=workGroups(l);
 const m=measureText(d,l,ty.heading+g.close,T(l,'Atlas of public works','公开成果图谱'),T(l,'One articulated module per work · shared category coordinates.','每项公开成果对应一个几何模块 · 同类成果共享空间坐标。'));
 let y=m.y,b=m.b;
 if(!groups.length)return svg(w,Math.ceil(y+g.close),T(l,'Portfolio structure','作品整体结构'),b);
 const iw=inner,ih=iw*.68;
 b+=image(await png('works',theme),p,y,iw,ih);
 y+=ih+g.close;
 const colors={publication:'#987bb9',project:'#689785',model:'#7796b2',dataset:'#b49368',space:'#b58191',writing:'#919f70'};
 const cols=mobile?2:Math.min(3,groups.length),cw=inner/cols,step=ty.number+g.labelLead+g.group;
 groups.forEach((v,i)=>{
  const cx=p+cw*(i%cols+.5),yy=y+ty.number+Math.floor(i/cols)*step;
  const n=num(v.items.length);
  b+=dot(cx-ty.number*1.04,yy-ty.number*.34,ty.note*.23,colors[v.kind]||t.accent);
  b+=text(cx,yy,n,ty.number,t.ink,{anchor:'middle',weight:650});
  b+=fitText(cx,yy+g.labelLead,v.label,ty.label,t.muted,cw-g.close,{anchor:'middle'});
 });
 y+=Math.ceil(groups.length/cols)*step;
 return svg(w,Math.ceil(y+g.close),T(l,'Portfolio structure','作品整体结构'),b);
}

async function evolution(l,theme,mobile){
 const d=design(theme,mobile,'evolution'),{w,p,t,ty,g,inner}=d,cur=D.contributions.current,prev=D.contributions.previous;
 const days=cur.days,previous=prev.days,n=days.length,first=Date.parse(days[0]?.[0]||cur.from),last=Date.parse(days.at(-1)?.[0]||cur.to),span=Math.max(1,last-first),dayMs=86400000;
 const offset=(new Date(first).getUTCDay()+6)%7,prevOffset=(new Date(previous[0]?.[0]||prev.from).getUTCDay()+6)%7,weeks=Math.max(Math.ceil((n+offset)/7),Math.ceil((previous.length+prevOffset)/7)),left=p+ty.note*2.0,right=w-p,step=(right-left)/Math.max(1,weeks),cell=Math.max(1,step-1.6);
 const X=dt=>left+step*(offset+Math.max(0,Math.min(span,Date.parse(dt)-first))/dayMs)/7,max=Math.max(1,...days.map(v=>v[1]),...previous.map(v=>v[1]));
 let b='',y=ty.number+g.close;const metrics=[['total','Contributions','贡献次数'],['activeDays','Active days','活跃天数'],['longestStreak','Longest streak','最长连续'],['maxDay','Peak day','单日峰值']],cols=mobile?2:4;
 const metricStep=ty.number+ty.label+g.close+g.noteLead+g.group;
 metrics.forEach(([k,en,zh],i)=>{const x=p+inner*(i%cols+.5)/cols,yy=y+Math.floor(i/cols)*metricStep;b+=sectionMetric(d,x,yy,num(cur.summary[k]),T(l,en,zh),T(l,'Previous ','前期 ')+num(prev.summary[k]));});
 y+=Math.ceil(metrics.length/cols)*metricStep-ty.number;
 const th=mobile?190:250;b+='<svg x="'+p+'" y="'+y+'" width="'+inner+'" height="'+th+'" viewBox="0 145 1000 390" preserveAspectRatio="xMidYMid meet">'+image(await png('evolution',theme),0,0,1000,680)+'</svg>';
 y+=th+ty.note+g.fine;b+=text(w/2,y,T(l,'Perspective view · daily log-height','透视概览 · 日贡献对数高度'),ty.note,t.muted,{anchor:'middle'});y+=g.group;
 b+=seam(d,y);y+=ty.heading+g.group;
 const m=measureText(d,l,y,T(l,'A common time coordinate','统一时间坐标'),T(l,'Two equal-length windows share an intensity scale; each retains its actual weekdays.','两个等长周期共享强度尺度，并分别保留真实星期位置。'));b+=m.b;y=m.y+ty.label;
 const heatH=7*step+ty.note+g.inline;
 for(const [index,series] of [days,previous].entries()){
  b+=text(w/2,y,T(l,index?'Previous window':'Current window',index?'上一周期':'当前周期'),ty.label,t.ink,{anchor:'middle',weight:600});y+=g.group;
  for(let i=0;i<series.length;i++){const pos=i+(index?prevOffset:offset),x=left+Math.floor(pos/7)*step,yy=y+(pos%7)*step,nv=series[i][1];b+='<rect x="'+fmt(x)+'" y="'+fmt(yy)+'" width="'+fmt(cell)+'" height="'+fmt(cell)+'" rx="'+fmt(cell*.13)+'" fill="'+(nv?t.accent:t.line)+'" opacity="'+fmt(nv?.23+.77*Math.log1p(nv)/Math.log1p(max):.13)+'"><title>'+esc(series[i][0]+' · '+num(nv))+'</title></rect>';}
  for(const i of [0,2,4,6])b+=text(p,y+i*step+cell*.72,(l==='zh'?['一','二','三','四','五','六','日']:['M','T','W','T','F','S','S'])[i],ty.small,t.muted);
  y+=heatH;b+=text(left,y,series[0]?.[0]||'',ty.note,t.muted)+text(right,y,series.at(-1)?.[0]||'',ty.note,t.muted,{anchor:'end'});y+=Math.ceil(ty.note*.25)+g.group+(index===0?ty.label:0);
 }
 // All following event marks are projected onto the actual current calendar interval.
 const ticks=mobile?3:5,tickBottom=y+g.close,dateBaseline=tickBottom+ty.small+g.fine;
 for(let i=0;i<ticks;i++){
  const v=first+span*i/(ticks-1),x=X(new Date(v).toISOString());
  b+=line(x,y,x,tickBottom,t.line,1,.6)+text(x,dateBaseline,new Date(v).toISOString().slice(0,10),ty.small,t.muted,{anchor:i===0?'start':i===ticks-1?'end':'middle'});
 }
 y=nextHeading(d,dateBaseline,ty.small,g.section+g.close);
 const rows=R.slice().sort((a,b)=>a.createdAt.localeCompare(b.createdAt)),releases=new Map();
 for(const r of D.releases){if(!releases.has(r.repo))releases.set(r.repo,[]);releases.get(r.repo).push(r);}
 b+=text(w/2,y,T(l,'Repository lifetimes & releases','仓库生命周期与版本'),ty.heading,t.ink,{anchor:'middle',weight:650});y+=ty.label+g.group;
 for(const r of rows){const names=split(r.name,inner/ty.label);b+=labelLines(names,w/2,y,ty.label,t.ink,g.labelLead,{anchor:'middle',weight:550});y+=(names.length-1)*g.labelLead+g.group;
  b+=line(left,y,right,y,t.line,1,.25);
  if(Date.parse(r.pushedAt)>=first&&Date.parse(r.createdAt)<last+dayMs){const a=X(r.createdAt),z=X(r.pushedAt);b+=line(a,y,z,y,t.accent,3,.85)+dot(a,y,3.4,t.accent)+dot(z,y,3.4,t.accent);}
  for(const v of releases.get(r.name)||[]){const q=Date.parse(v.published_at);if(q<first||q>=last+dayMs)continue;const x=X(v.published_at);b+='<path d="M'+fmt(x)+' '+(y-7)+'l5 7 -5 7 -5 -7Z" fill="'+t.alt+'"><title>'+esc(v.tag+' · '+date(v.published_at))+'</title></path>';}
  y+=ty.note+g.close;b+=text(left,y,date(r.createdAt),ty.note,t.muted)+text(right,y,date(r.pushedAt),ty.note,t.muted,{anchor:'end'});y+=Math.ceil(ty.note*.25)+g.group+ty.label;
 }
 y=nextHeading(d,y-Math.ceil(ty.note*.25)-g.group-ty.label,ty.note);
 const validEvents=P.events.filter(e=>{const q=Date.parse(e.occurredAt);return q>=first&&q<last+dayMs;});
 const groups=new Map();for(const e of validEvents){const i=Math.min(weeks-1,Math.max(0,Math.floor(((Date.parse(e.occurredAt)-first)/dayMs+offset)/7)));groups.set(i,(groups.get(i)||0)+1);}
 b+=text(w/2,y,T(l,'Recorded event density','已记录事件密度'),ty.heading,t.ink,{anchor:'middle',weight:650});y+=Math.ceil(ty.heading*.25)+g.group+36;
 const maximum=Math.max(1,...groups.values());for(const [i,v] of groups)b+=rect(left+i*step,y-36*v/maximum,cell,36*v/maximum,t.accent,.83,1);
 b+=line(left,y,right,y,t.line,1,.5);y+=ty.note+g.close;b+=text(w/2,y,T(l,'Observed events only · not an inferred push history','仅统计已记录事件 · 不推断完整推送历史'),ty.note,t.muted,{anchor:'middle'});y+=g.close;
 return svg(w,Math.ceil(y),T(l,'Temporal structure and contribution landscape','时间结构与贡献景观'),b);
}
async function impact(l,theme,mobile){
 const d=design(theme,mobile,'impact'),{w,p,t,ty,g,inner}=d,tot=D.repositories.totals,langs=D.languages,history=D.stars.history.slice().sort((a,b)=>a.date.localeCompare(b.date));
 const metrics=[['Stars','星标',tot.stars],['Forks','派生',tot.forks],['Repositories','源码库',tot.repos]];
 let y=ty.number+g.close,b='';metrics.forEach(([en,zh,v],i)=>b+=sectionMetric(d,p+inner*(i+.5)/3,y,num(v),T(l,en,zh)));
 y+=ty.label+g.close+g.group;b+=seam(d,y);y+=ty.heading+g.group;
 // Exact counts, encoded by axonometric solid columns with distinct shapes.
 const head=measureText(d,l,y,T(l,'Adoption objects','项目采用结构'),T(l,'Height encodes count; exact values are directly labelled.','高度编码数量，同时直接标注精确值。'));b+=head.b;y=head.y;
 const groups=mobile?2:3,gap=g.gutter,cardW=(inner-(groups-1)*gap)/groups;
 const measures=[['stars','Stars','星标'],['forks','Forks','派生'],['subscribers','Watch','订阅']];
 const maxCount=Math.max(1,...R.flatMap(r=>measures.map(([k])=>Number(r[k]||0)))),height=mobile?90:110;
 for(let i=0;i<R.length;i+=groups){
  const group=R.slice(i,i+groups),items=group.map((r,j)=>({r,x:w/2+(j-(group.length-1)/2)*(cardW+gap),names:split(r.name,(cardW-12)/ty.label)}));
  const namesH=Math.max(...items.map(v=>v.names.length))*g.labelLead,base=y+namesH+height+g.group;
  for(const {r,x,names} of items){
   b+=labelLines(names,x,y+ty.label,ty.label,t.ink,g.labelLead,{anchor:'middle',weight:600});
   for(const [j,[k,en,zh]] of measures.entries()){
    const xx=x+(j-1)*cardW*.30,v=Number(r[k]||0),h=height*v/maxCount,yy=base-h;
    if(v&&j===0)b+=isometricCube(xx,yy,15,7,h,t);
    if(v&&j===1)b+='<g stroke="'+t.line+'" stroke-width=".75"><path d="M'+fmt(xx-14)+' '+fmt(yy)+'V'+fmt(base)+' A14 6 0 0 0 '+fmt(xx+14)+' '+fmt(base)+'V'+fmt(yy)+'Z" fill="'+t.accent+'"/><ellipse cx="'+fmt(xx)+'" cy="'+fmt(yy)+'" rx="14" ry="6" fill="'+t.strong+'"/></g>';
    if(v&&j===2)b+='<path d="M'+fmt(xx)+' '+fmt(yy)+'L'+fmt(xx+14)+' '+fmt(base)+'L'+fmt(xx)+' '+fmt(base+7)+'L'+fmt(xx-14)+' '+fmt(base)+'Z" fill="'+t.alt+'" stroke="'+t.line+'" stroke-width=".8"/>';
    if(!v)b+=line(xx-12,base,xx+12,base,t.line,.8,.5);
    b+=text(xx,base+ty.label+g.close,num(v),ty.label,t.ink,{anchor:'middle',weight:600})+text(xx,base+ty.label+g.close+g.noteLead,T(l,en,zh),ty.small,t.muted,{anchor:'middle'});
   }
  }
  y=base+ty.label+g.close+g.noteLead+g.group;
 }
 if(history.length){
  y=nextHeading(d,y-g.group,ty.small);const h=measureText(d,l,y,T(l,'Observed star trajectory','观测星标轨迹'),T(l,'Individual recorded snapshots, without interpolated measurements','实际记录的观测点，不插补观测值'));b+=h.b;y=h.y+ty.note+g.close;
  const left=p+ty.note*2.8,right=w-p-8,top=y,bottom=y+(mobile?126:105),max=Math.max(1,...history.map(v=>v.total)),first=Date.parse(history[0].date),last=Date.parse(history.at(-1).date),X=v=>last===first?(left+right)/2:left+(right-left)*(Date.parse(v)-first)/(last-first),Y=v=>bottom-(bottom-top)*v/max;
  for(const v of [0,max])b+=line(left,Y(v),right,Y(v),t.line,.8,.36)+text(left-7,Y(v)+ty.note*.34,num(v),ty.note,t.muted,{anchor:'end'});
  for(const v of history){b+='<circle cx="'+fmt(X(v.date))+'" cy="'+fmt(Y(v.total))+'" r="4.4" fill="'+t.accent+'"><title>'+esc(v.date+' · '+num(v.total))+'</title></circle>';b+=text(X(v.date),Y(v.total)-g.close,num(v.total),ty.note,t.ink,{anchor:'middle',weight:600});}
  b+=text(left,bottom+ty.note+g.close,history[0].date,ty.note,t.muted);if(history.length>1)b+=text(right,bottom+ty.note+g.close,history.at(-1).date,ty.note,t.muted,{anchor:'end'});y=bottom+ty.note+g.close+g.group;
 }
 y=nextHeading(d,y-g.group,ty.note);const h=measureText(d,l,y,T(l,'Source composition','源码语言构成'),T(l,'Exact GitHub source bytes · percentage of the source portfolio','GitHub 源码字节 · 占全部源码比例'));b+=h.b;y=h.y;
 const iw=Math.min(inner, mobile?540:740),ih=iw*.68;b+=image(await png('composition',theme),(w-iw)/2,y,iw,ih);y+=ih+ty.label+g.fine;
 

 const cols=mobile?2:3,cw=inner/cols;for(const [i,v] of langs.entries()){const xx=p+i%cols*cw,yy=y+Math.floor(i/cols)*g.labelLead;b+=fitText(xx,yy,v.name,ty.label,t.ink,cw-ty.label*3.4)+text(xx+cw-9,yy,Number(v.percent).toFixed(2)+'%',ty.note,t.muted,{anchor:'end'});}
 y+=Math.max(0,Math.ceil(langs.length/cols)-1)*g.labelLead+g.close;
 return svg(w,Math.ceil(y),T(l,'Portfolio adoption and source composition','项目采用与源码构成'),b);
}

// The existing catalog is the only brand-icon authority. The globe is the generic website mark.
function brandMark(kind,href,x,y,size,color){
 const brand=resolveEditorialBrand(kind,href);
 if(brand.path)return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/24)+')"><path d="'+esc(brand.path)+'" fill="'+color+'"/></g>';
 return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/24)+')" fill="none" stroke="'+color+'" stroke-width="1.6"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20M4.5 6.5h15M4.5 17.5h15"/></g>';
}
const identityLinks=[{label:'Website',url:I.blog,kind:'website'},{label:'GitHub',url:I.profileUrl,kind:'github'},{label:'ORCID',url:I.orcid?.url,kind:'orcid'},...(I.social||[]).map(v=>({...v,kind:'social',label:v.label||socialBrand(v.provider,v.url).label}))].filter(v=>v.url);
const uniqueLinks=[...new Map(identityLinks.map(v=>[v.url,v])).values()];
const linkKey=v=>'link-'+crypto.createHash('sha256').update(v.url+'\0'+v.label).digest('hex').slice(0,16);
function linkBadge(v,theme){
 const t=themes[theme],w=Math.ceil(Math.min(308,46+units(v.label)*15)),h=34;
 const accent=v.kind==='orcid'?(theme==='dark'?'#B6D65D':'#547C12'):v.brand==='huggingface'?(theme==='dark'?'#F5CA66':'#916612'):t.accent;
 let b='<rect x=".7" y=".7" width="'+(w-1.4)+'" height="32.6" rx="7" fill="'+t.quiet+'" fill-opacity="'+(theme==='dark'?'.24':'.38')+'" stroke="'+t.line+'" stroke-opacity=".32"/>';
 b+=brandMark(v.kind,v.url,10,8,18,accent);
 b+=fitText(36,22.5,v.label,15,t.ink,w-46,{weight:600});
 return svg(w,h,v.label,b);
}
const centered=body=>'<p align="center">'+body+'</p>';
function railMarkup(items,render){return items.length?centered(items.map(render).join(' &#8194; ')):'';}
function identityRail(){
 return railMarkup(uniqueLinks,v=>'<a href="'+esc(v.url)+'"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+linkKey(v)+'-dark.svg"><img src="./assets/atelier/'+linkKey(v)+'-light.svg" height="34" alt="'+esc(v.label)+'"></picture></a>');
}

function footer(l,theme,mobile){
 const w=mobile?680:1200,h=mobile?104:88,t=themes[theme],ty=typography(mobile);
 let b='';
 for(let i=0;i<3;i++){const y=18+i*5;b+='<path d="M0 '+y+' C'+fmt(w*.2)+' '+(y-19)+' '+fmt(w*.33)+' '+(y+21)+' '+fmt(w*.5)+' '+y+' S'+fmt(w*.84)+' '+(y-13)+' '+w+' '+(y+4)+'" fill="none" stroke="'+t.line+'" stroke-width="'+(i===0?1.2:.65)+'" opacity="'+(.62-i*.16)+'"/>'}
 b+=text(w/2,h-12,T(l,'From the unknown, through zero, toward infinity.','从未知，经零，走向无穷。'),ty.note,t.muted,{anchor:'middle',italic:true});
 return svg(w,h,T(l,'Identity coda','身份尾声'),b);
}
// Compose the complete activity row in one coordinate system; the whole row remains a native link.
function liveRows(l){
 const n=D.now,t=(en,zh)=>T(l,en,zh),rows=[];
 if(n.building)rows.push({id:'building',title:t('Building','正在构建'),label:n.building.repository,note:date(n.building.pushedAt),url:n.building.url});
 if(n.shipping)rows.push({id:'shipping',title:t('Shipping','最新发布'),label:n.shipping.repository+' '+n.shipping.tag,note:date(n.shipping.publishedAt),url:n.shipping.url});
 if(n.contributing)rows.push({id:'contributing',title:t('Contributing','开源贡献'),label:'#'+n.contributing.number,note:n.contributing.repository.split('/').at(-1)+' · '+n.contributing.state,url:n.contributing.url});
 return rows;
}
const liveKey=(l,id)=>'live-'+l+'-'+id;
function liveGeometry(rows){
 const size=15,small=12,pad=12,gap=14;
 const titleW=Math.ceil(Math.max(0,...rows.map(r=>units(r.title)*size)))+pad;
 const badgeW=Math.ceil(Math.max(0,...rows.map(r=>units(r.label)*size)))+44;
 const noteW=Math.ceil(Math.max(0,...rows.map(r=>units(r.note)*small)))+pad;
 return {size,small,pad,gap,titleW,badgeW,noteW,w:2*pad+titleW+badgeW+noteW+2*gap,h:44};
}
function liveRowArt(row,rows,theme){
 const t=themes[theme],{size,small,pad,gap,titleW,badgeW,noteW,w,h}=liveGeometry(rows);
 const cx=pad+titleW+gap+badgeW/2,cy=h/2,actualW=Math.ceil(units(row.label)*size)+44,x=cx-actualW/2;
 // Every text element has the same optical centre, with baseline offsets based on its own size.
 const baseline=s=>cy+s*.34;
 let b=text(pad+titleW/2,baseline(size),row.title,size,t.ink,{anchor:'middle',weight:600});
 b+='<rect x="'+fmt(x)+'" y="'+fmt(cy-15)+'" width="'+actualW+'" height="30" rx="7" fill="'+t.quiet+'" fill-opacity="'+(theme==='dark'?'.24':'.38')+'" stroke="'+t.line+'" stroke-opacity=".32"/>';
 b+=brandMark('github',row.url,x+10,cy-9,18,t.accent);
 b+=text(x+35,baseline(size),row.label,size,t.ink,{weight:600});
 b+=text(pad+titleW+gap+badgeW+gap+noteW/2,baseline(small),row.note,small,t.muted,{anchor:'middle'});
 return svg(w,h,row.title+' · '+row.label+' · '+row.note,b);
}
function liveWork(l){
 const rows=liveRows(l);
 return rows.length?centered(rows.map(row=>{
  const k=liveKey(l,row.id);
  return '<a href="'+esc(row.url)+'"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+k+'-dark.svg"><img src="./assets/atelier/'+k+'-light.svg" width="'+liveGeometry(rows).w+'" alt="'+esc(row.title+' · '+row.label+' · '+row.note)+'"></picture></a>';
 }).join('<br>')):'';
}
const details=(name,body)=>'<details>\n<summary><b>'+esc(name)+'</b></summary>\n\n'+body+'\n\n</details>';
const bullet=items=>items.map(x=>'- '+x).join('\n');

// Each expanded collection uses the same editorial atlas, with data-specific row semantics.
// Actual source links remain native HTML/Markdown, rather than inert links inside an SVG image.

// Each detail has its own data geometry. No universal table or repeated summary index.
const remainingTopics=D.researchSignals.filter(v=>!selection.has(v.slug)).sort((a,b)=>b.score-a.score||a.slug.localeCompare(b.slug));
const prs=C.recentPullRequests.slice().sort((a,b)=>String(b.occurredAt).localeCompare(String(a.occurredAt)));
const prKeys=new Set(prs.map(v=>v.repository+'#'+v.number));
const releaseKeys=new Set(D.releases.map(v=>v.repo+'@'+v.tag));
const uniqueEvents=P.events.filter(v=>!(v.type==='ExternalPRMerged'&&prKeys.has(v.pullRequest||v.key))&&!(v.type==='ReleasePublished'&&releaseKeys.has(v.release||v.key))).sort((a,b)=>String(b.occurredAt).localeCompare(String(a.occurredAt)));
const manifestRows=R.flatMap(r=>{const v=P.technologies[r.name];return v?.manifests?.length||v?.dependencies?.length?[{r,manifests:v.manifests||[],declarations:v.declarations||[],tokens:[...new Set(v.dependencies||[])].sort()}]:[];});
const grouped=(rows,key)=>{const m=new Map();for(const v of rows){const k=key(v);if(!m.has(k))m.set(k,[]);m.get(k).push(v);}return [...m.entries()];};
const paginate=(rows,size)=>Array.from({length:Math.ceil(rows.length/size)},(_,i)=>rows.slice(i*size,(i+1)*size));
function detailPages(id){
 if(id==='knowledge')return paginate(remainingTopics,24);
 if(id==='manifests')return manifestRows.map(v=>[v]);
 return [];
}
const detailTitles={knowledge:['Additional knowledge constellations','其余知识星群'],manifests:['Declared dependency mosaics','声明依赖图谱'],prs:['Pull request chronicle','PR 编年记录'],events:['Other recorded milestones','其他历史里程碑']};
const detailStem=(id,l,i)=>'detail-'+id+'-'+l+'-'+(i+1);
const detailLabel=(l,id)=>T(l,...detailTitles[id]);
function topicAtlas(rows,l,theme,mobile){
 const d=design(theme,mobile,'knowledge'),{w,p,t,ty,g,inner}=d;
 const m=measureText(d,l,ty.heading+g.close,detailLabel(l,'knowledge'),T(l,'Clusters share the same observed repository membership; marker radius follows topic weight.','具有相同仓库归属的主题组成星群；标记半径随主题权重变化。'));
 let y=m.y,b=m.b;const max=Math.max(1,...D.researchSignals.map(v=>v.score));
 for(const [key,group] of grouped(rows,v=>v.repositories.slice().sort().join(' · '))){
  const names=split(key,inner/ty.note);b+=labelLines(names,w/2,y+ty.note,ty.note,t.muted,ty.note+4,{anchor:'middle',weight:600});y+=names.length*g.noteLead+g.close;
  const cols=mobile?2:3,cw=inner/cols;
  for(let i=0;i<group.length;i+=cols){
   const band=group.slice(i,i+cols),labels=band.map(v=>split(v.slug.replace(/-/g,' '),(cw-14)/ty.label)),height=Math.max(...labels.map(v=>v.length))*g.labelLead+g.noteLead+2*g.group+28;
   for(const [j,v] of band.entries()){
    const x=w/2+(j-(band.length-1)/2)*cw,r=8+19*Math.sqrt(v.score/max);
    b+='<ellipse cx="'+fmt(x)+'" cy="'+fmt(y+27)+'" rx="'+fmt(r+12)+'" ry="'+fmt((r+12)*.40)+'" fill="none" stroke="'+t.line+'" stroke-width=".8" transform="rotate(-17 '+fmt(x)+' '+fmt(y+27)+')"/>';
    b+=dot(x+2,y+29,r,t.line,.32)+dot(x,y+26,r,t.accent,.85)+dot(x-r*.28,y+26-r*.30,r*.30,t.strong,.65);
    b+=labelLines(labels[j],x,y+63,ty.label,t.ink,g.labelLead,{anchor:'middle',weight:550});
    b+=text(x,y+63+labels[j].length*g.labelLead,Number(v.score).toFixed(2),ty.note,t.muted,{anchor:'middle'});
   }
   y+=height+g.fine;
  }
  y+=g.close;b+=seam(d,y);y+=g.group;
 }
 return svg(w,Math.ceil(y),detailLabel(l,'knowledge'),b);
}

function dependencyMosaic(rows,l,theme,mobile){
 const d=design(theme,mobile,'systems'),{w,p,t,ty,g,inner}=d,{r,tokens,declarations}=rows[0];
 const m=measureText(d,l,ty.heading+15,r.name,T(l,'Declared dependencies by ecosystem, not runtime calls.','按生态分类的声明依赖，不等同于运行时调用。'));let y=m.y,b=m.b;
 const byEcosystem=new Map();
 const observed=new Set();
 for(const v of declarations){if(!byEcosystem.has(v.ecosystem))byEcosystem.set(v.ecosystem,new Set());byEcosystem.get(v.ecosystem).add(v.name);observed.add(v.name);}
 const other=tokens.filter(v=>!observed.has(v));if(other.length)byEcosystem.set('',new Set(other));
 for(const [ecosystem,names] of byEcosystem){
  const label=ecosystem==='oci'?T(l,'OCI image declarations','OCI 镜像声明'):ecosystem||T(l,'Other declarations','其他声明');
  b+=text(p,y+ty.note,label,ty.note,t.muted,{weight:650});y+=ty.note+g.close;
  const words=[...names].sort().map(v=>({v,width:Math.min(inner,Math.max(ty.label*3,units(v)*ty.label+2*g.close))}));
 const bands=[];let band=[],used=0;
 for(const v of words){if(band.length&&used+v.width+g.inline>inner){bands.push(band);band=[];used=0;}band.push(v);used+=v.width+g.inline;}if(band.length)bands.push(band);
 for(const row of bands){
  const total=row.reduce((a,v)=>a+v.width,0)+(row.length-1)*g.inline;let x=(w-total)/2;
  for(const v of row){
   const h=ty.label+2*g.close;
   b+='<path d="M'+fmt(x)+' '+fmt(y+7)+'l8 -7 H'+fmt(x+v.width-8)+'l8 7 V'+fmt(y+h-7)+'l-8 7 H'+fmt(x+8)+'l-8 -7Z" fill="'+t.quiet+'" stroke="'+t.line+'" stroke-width=".7" opacity=".8"/>';
   b+=fitText(x+v.width/2,y+h*.67,v.v,ty.label,t.ink,v.width-16,{anchor:'middle'});x+=v.width+g.inline;
  }
  y+=ty.label+2*g.close+g.inline;
 }
  y+=g.close;
 }
 if(!tokens.length){b+=text(w/2,y+ty.note,T(l,'No dependency tokens were extracted','未提取依赖词项'),ty.note,t.muted,{anchor:'middle'});y+=ty.note+30;}
 return svg(w,Math.ceil(y+g.close),r.name,b);
}
// Native links stay on their actual semantic objects. Aggregate artwork never acts as a fake multi-link surface.
const anchor=(label,href)=>href?'<a href="'+esc(href)+'">'+esc(label)+'</a>':esc(label);
const sourceTreeUrl=r=>r.url+'/tree/'+encodeURIComponent(r.defaultBranch);
const sourceFileUrl=(r,file)=>r.url+'/blob/'+encodeURIComponent(r.defaultBranch)+'/'+file.split('/').map(encodeURIComponent).join('/');
const record=(title,href,meta=[],description='',related=[])=>({title,href,meta:meta.filter(v=>v!=null&&v!==''),description,related});
function recordMarkup(v){
 const title='<strong>'+anchor(v.title,v.href)+'</strong>';
 const metadata=v.meta.length?'<sub>'+v.meta.map(esc).join(' · ')+'</sub>':'';
 const related=v.related.map(r=>anchor(r.title,r.href)+(r.meta?.length?' <sub>'+r.meta.map(esc).join(' · ')+'</sub>':''));
 return '<tr><td>'+[title,metadata,v.description?esc(v.description):'',...related].filter(Boolean).join('<br>\n')+'</td></tr>';
}
const recordList=rows=>rows.length?'<table><tbody>\n'+rows.map(recordMarkup).join('\n')+'\n</tbody></table>':'';
const repoByName=new Map([...R,...(D.repositories.archived||[])].map(r=>[r.name,r]));
const releasesByKey=new Map(D.releases.map(v=>[v.repo+'@'+v.tag,v]));
const achievementBySlug=new Map(D.achievements.map(v=>[v.slug,v]));
function eventRecord(v,l){
 const r=repoByName.get(v.repository),t=(a,b)=>T(l,a,b),when=date(v.occurredAt);
 switch(v.type){
  case 'ExternalPRMerged':{const key=v.pullRequest||v.key,match=key.match(/^([^/#]+\/[^/#]+)#(\d+)$/);return record(key,match?'https://github.com/'+match[1]+'/pull/'+match[2]:'',[when,t('Merged PR','已合并 PR')]);}
  case 'ReleasePublished':{const rel=releasesByKey.get(v.release||v.key);return record(rel?.name||v.key,rel?.url,[when,t('Release','版本发布')]);}
  case 'RepositoryCreated':return record(v.repository||v.key,r?.url,[when,t('Repository created','创建仓库')]);
  case 'StarMilestone':return record((v.repository||v.key)+' · '+num(v.milestone)+' '+t('stars','星标'),r?.url?r.url+'/stargazers':'',[when,t('Star milestone','星标里程碑')]);
  case 'ForkMilestone':return record((v.repository||v.key)+' · '+num(v.milestone)+' '+t('forks','派生'),r?.url?r.url+'/forks':'',[when,t('Fork milestone','派生里程碑')]);
  case 'SubscriberMilestone':return record((v.repository||v.key)+' · '+num(v.milestone)+' '+t('watchers','订阅'),r?.url?r.url+'/watchers':'',[when,t('Subscription milestone','订阅里程碑')]);
  case 'AchievementUnlocked':{const a=achievementBySlug.get(v.achievement||v.key);return record(a?.name||v.key,a?.url,[when,t('Achievement','成就')]);}
  case 'TopicEntered':return record(v.topic||v.key,'',[when,t('Research signal entered','新增研究主题')]);
  default:return record(v.key,'',[when,v.type]);
 }
}
function detailArt(id,rows,l,theme,mobile){
 return id==='knowledge'?topicAtlas(rows,l,theme,mobile):dependencyMosaic(rows,l,theme,mobile);
}
const detailIds=['knowledge','manifests'];
function detailPanel(id,l){
 if(id==='prs')return prs.length?details(detailLabel(l,id),recordList(prs.map(v=>record(v.title,v.url,[v.repository+' #'+v.number,v.state,date(v.occurredAt)])))):'';
 if(id==='events')return uniqueEvents.length?details(detailLabel(l,id),recordList(uniqueEvents.map(v=>eventRecord(v,l)))):'';
 const pages=detailPages(id);if(!pages.length)return '';
 const body=pages.map((rows,i)=>{
  if(id==='knowledge')return picture(detailStem(id,l,i),detailLabel(l,id)+' '+(i+1)+' / '+pages.length);
  const {r,manifests}=rows[0];
  const files=recordList(manifests.map(v=>record(v.path,sourceFileUrl(r,v.path),[v.ecosystem,v.package,num(v.size)+' B'])));
  return picture(detailStem(id,l,i),r.name+' · '+T(l,'Declared dependencies','声明依赖'),sourceTreeUrl(r))+(files?'\n\n'+files:'');
 }).join('\n\n');
 return details(detailLabel(l,id),body);
}
function releasePanel(l){
 return D.releases.length?details(T(l,'Release records','版本发布记录'),recordList(D.releases.map(v=>record(v.name||v.repo+' '+v.tag,v.url,[v.repo,v.tag,date(v.published_at),v.prerelease?T(l,'Pre-release','预发布'):''])))):'';
}

function healthArt(l,theme,mobile){
 const d=design(theme,mobile,'health'),{w,p,t,ty,g,inner}=d;
 const m=measureText(d,l,ty.heading+g.close,T(l,'Operational observatory','工程运行观测'),T(l,'Portfolio activity and recorded engineering output','项目活跃度与记录的工程交付'));let y=m.y+ty.number,b=m.b;
 const values=[[D.repositories.totals.active30,'Active source repos · 30d','30天活跃源码库'],[I.publicRepos,'Public repositories','公开仓库'],[I.followers,'Followers','关注者'],[I.following,'Following','正在关注'],[P.analytics.shipping.releases365,'Releases · 365d','365天内发布'],[P.analytics.collaboration.indexedExternalPullRequests,'Indexed external PRs','已索引外部 PR']];
 const mc=mobile?2:3,step=ty.number+ty.label+g.close+g.group;
 values.forEach(([v,en,zh],i)=>b+=sectionMetric(d,p+inner*(i%mc+.5)/mc,y+Math.floor(i/mc)*step,num(v),T(l,en,zh)));
 y+=Math.ceil(values.length/mc)*step-ty.number-g.group+Math.ceil(ty.label*.25)+g.close;
 return svg(w,Math.ceil(y),T(l,'Operational observatory','工程运行观测'),b);
}

const heading=(n,x)=>'<h2 align="center">'+String(n).padStart(2,'0')+' · '+esc(x)+'</h2>';

const navKey=(l,id)=>'nav-'+l+'-'+id;
function navigationBadge(l,id,label,theme){
 const t=domainTheme(theme,PROFILE_SECTIONS.find(v=>v.id===id)?.domain||id),w=Math.ceil(43+units(label)*15),h=29,x=14,y=14.5,c=t.accent;
 const paths={
  about:'M7 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 22c0-8 16-8 16 0',
  knowledge:'M3 16L12 4L21 16L3 16 M12 4V22 M3 16L12 22L21 16',
  works:'M2 8L12 2L22 8L12 14Z M2 8V18L12 24L22 18V8 M12 14V24',
  contributions:'M4 5L20 19M4 19L20 5M4 5V19M20 5V19',
  evolution:'M3 21H22M3 21V3M4 17L10 12L15 15L22 5',
  impact:'M3 21V14H7V21M10 21V8H14V21M17 21V3H21V21',
  english:'M5 3V21M5 3H20M5 12H16M5 21H20',
  chinese:'M3 5H21V17H3ZM12 1V23'
 };
 let b='<g transform="translate(6 5) scale(.78)" fill="none" stroke="'+c+'" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></g>';
 b+=text(30,20,label,15,t.ink,{weight:550});
 b+=line(4,h-1,w-4,h-1,t.line,.6,.45);
 return svg(w,h,label,b);
}
function navigationPicture(l,id,label,href){
 const k=navKey(l,id);return '<a href="'+esc(href)+'"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+k+'-dark.svg"><img src="./assets/atelier/'+k+'-light.svg" height="29" alt="'+esc(label)+'"></picture></a>';
}
const languageRail=()=>'<p align="center">'+navigationPicture('en','english','English','./README.md')+' &nbsp; '+navigationPicture('zh','chinese','中文','./README.zh-CN.md')+'</p>';
const navRail=l=>railMarkup(PROFILE_SECTIONS,v=>navigationPicture(l,v.id,v[l],'#'+v.id));
const sectionAnchor=id=>'<a name="'+id+'"></a>';
function identityMeaning(l,theme,mobile){
 const d=design(theme,mobile,'identity'),{w,p,t,ty,inner}=d,h=mobile?250:205,cy=mobile?98:77,xs=[p+inner*.16,p+inner*.43,p+inner*.73],size=mobile?44:53;
 let b='',labels=['X','ZERO','ALEPH'],base=cy+size*.33;
 for(const [i,v] of labels.entries()){
  const xx=xs[i],rad=mobile?47:64;
  b+='<ellipse cx="'+fmt(xx)+'" cy="'+cy+'" rx="'+rad+'" ry="'+fmt(rad*.55)+'" fill="none" stroke="'+t.line+'" opacity=".45" transform="rotate(-12 '+fmt(xx)+' '+cy+')"/>';
  b+=text(xx,base,v,size,t.ink,{anchor:'middle',weight:500,length:i===2?rad*2.1:undefined});
 }
 const y=cy+size*.78, a=xs[1],z=xs[2];
 b+='<path d="M'+fmt(xs[0])+' '+y+' Q'+fmt((xs[0]+a)/2)+' '+(y+28)+' '+fmt(a)+' '+y+' T'+fmt(z)+' '+y+'" fill="none" stroke="'+t.accent+'" stroke-width="1.3" opacity=".7"/>';
 b+='<circle r="3" fill="'+t.accent+'"><animateMotion path="M'+fmt(xs[0])+' '+y+' Q'+fmt((xs[0]+a)/2)+' '+(y+28)+' '+fmt(a)+' '+y+' T'+fmt(z)+' '+y+'" dur="7s" repeatCount="indefinite"/></circle>';
 b+=text(w/2,h-ty.note-8,'ℵ₀  ·  ∞',ty.title,t.accent,{anchor:'middle',weight:500});
 return svg(w,h,T(l,'Identity geometry','身份几何'),b);
}
function partitionArt(r,l,theme,mobile){
 const d=design(theme,mobile,'systems'),{w,p,t,ty,g,inner}=d,tree=graph.get(r.name).sourceTree;
 const m=measureText(d,l,ty.heading+g.close,r.name,num(tree.files)+' '+T(l,'tracked files','受跟踪文件'));
 let y=m.y,b=m.b;const peak=Math.max(1,...tree.groups.map(v=>v.files));
 const label=inner*(mobile?.44:.35),numW=ty.note*6,bar=inner-label-numW;
 for(const v of tree.groups){
  const names=split(v.path==='.'?T(l,'Root files','根目录文件'):v.path,(label-g.close)/ty.label);
  const h=Math.max(names.length*g.labelLead,ty.note*2+g.close);
  b+=labelLines(names,p,y+ty.label,ty.label,t.ink,g.labelLead,{weight:550});
  b+=rect(p+label,y+ty.label*.25,bar-g.close,ty.note*.36,t.line,.15,3)+rect(p+label,y+ty.label*.25,(bar-g.close)*v.files/peak,ty.note*.36,t.accent,.8,3);
  b+=text(w-p,y+ty.label,num(v.files),ty.label,t.ink,{anchor:'end',weight:600});
  b+=fitText(w-p,y+ty.label+g.noteLead,num(v.bytes)+' B',ty.note,t.muted,numW,{anchor:'end'});
  y+=h+g.close;
 }
 return svg(w,Math.ceil(y+g.close),r.name+' · '+T(l,'Tracked source partitions','源码分区'),b);
}
function structuralDetails(l){
 const entries=R.filter(r=>graph.get(r.name)?.sourceTree).map((r,i)=>picture('partitions-'+l+'-'+(i+1),r.name+' · '+T(l,'Source partitions','源码分区'),sourceTreeUrl(r)));
 return entries.length?details(T(l,'Complete tracked-file partitions','完整源码分区'),entries.join('\n\n')):'';
}

function typedRelations(l,theme,mobile){
 const d=design(theme,mobile,'relations'),{w,p,t,ty,g,inner}=d;
 const counts=new Map();
 for(const edge of P.projectGraph.dependencyDeclarations){if(!counts.has(edge.target))counts.set(edge.target,new Set());counts.get(edge.target).add(edge.source);}
 const shared=[...counts].filter(([,sources])=>sources.size>1).sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0]));
 const m=measureText(d,l,ty.heading+g.close,T(l,'Declared dependency incidence','声明依赖关联'),T(l,'Shared package declarations, not repository-to-repository calls.','共同声明的包依赖，不等同于仓库间调用。'));
 let y=m.y,b=m.b;
 if(!shared.length){b+=text(w/2,y+ty.note,T(l,'No shared package declarations observed','未观测到共同包依赖声明'),ty.note,t.muted,{anchor:'middle'});y+=ty.note+g.group;}
 for(const [key,sources] of shared){
  const labs=split([...sources].sort().join(' · '),inner/ty.note);
  b+=fitText(p,y+ty.label,key,ty.label,t.ink,inner,{weight:600});
  y+=ty.label+g.close;b+=labelLines(labs,p,y+ty.note,ty.note,t.muted,g.noteLead);
  y+=labs.length*g.noteLead+g.close;b+=seam(d,y);y+=g.group;
 }
 for(const edge of P.projectGraph.repositoryDependencies){const ls=split(edge.source+' → '+edge.target+' · '+edge.package,inner/ty.label);b+=labelLines(ls,p,y+ty.label,ty.label,t.ink,g.labelLead);y+=ls.length*g.labelLead+g.close;}
 return svg(w,Math.ceil(y+g.close),T(l,'Shared package declarations','共同包依赖声明'),b);
}

async function theoryAtlas(l,theme,mobile){
 const d=design(theme,mobile,'knowledge'),{w,p,t,ty,g,inner}=d;
 const layers=[
  {key:'engineering',name:T(l,'Engineering realizations','工程实现'),terms:[T(l,'Intelligent agents','智能体'),T(l,'Communications','通信'),T(l,'Electronic systems','电子系统'),T(l,'Software','软件工程')]},
  {key:'science',name:T(l,'Scientific abstractions','科学抽象'),terms:[T(l,'Dynamics','动力学'),T(l,'Information','信息'),T(l,'Computation','计算'),T(l,'Control','控制')]},
  {key:'mathematics',name:T(l,'Mathematical foundations','数学基础'),terms:[T(l,'Algebra','代数'),T(l,'Analysis','分析'),T(l,'Geometry','几何'),T(l,'Probability','概率')]}
 ];
 const m=measureText(d,l,ty.heading+g.close,T(l,'A structural view of knowledge','知识的结构化视角'),T(l,'From mathematical structures through scientific models to engineered systems','从数学结构出发，经科学模型走向工程系统'));
 let y=m.y,b=m.b;
 for(const [i,layer] of layers.entries()){
  const key='theory-'+layer.key,iw=inner,ih=iw*.24;
  const anchors=JSON.parse(await fs.readFile(path.join(A,key+'-anchors.json'),'utf8'));
  y+=ty.heading;b+=text(p,y,layer.name,ty.heading,t.ink,{weight:650});
  y+=g.close;b+=image(await png(key,theme),p,y,iw,ih);y+=ih+ty.note;
  const labels=layer.terms.map((term,j)=>({x:p+iw*anchors['theory:'+j][0],lines:split(term,inner/4/ty.note*.90)}));
  for(const v of labels)b+=labelLines(v.lines,v.x,y,ty.note,t.ink,g.noteLead,{anchor:'middle',weight:550});
  y+=(Math.max(...labels.map(v=>v.lines.length))-1)*g.noteLead+g.close;
  if(i<layers.length-1){
   const mid=w/2,top=y+g.fine,bottom=top+g.group+g.close;
   b+=line(labels[0].x,top,labels.at(-1).x,top,t.line,.9,.42);
   for(const v of labels)b+=line(v.x,top-g.fine,v.x,top,t.line,1,.55);
   b+='<path d="M'+mid+' '+bottom+'V'+top+'m-6 7 6-7 6 7" stroke="'+t.accent+'" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
   b+=text(mid+g.group,bottom-g.fine,i===0?T(l,'Realization','实现'):T(l,'Abstraction','抽象'),ty.note,t.muted);
   y=bottom+g.group;
  }
 }
 return svg(w,Math.ceil(y+g.close),T(l,'Conceptual knowledge strata','概念知识层级'),b);
}

function sourceReferencePanel(l,theme,mobile,node){
 const d=design(theme,mobile,'systems'),{w,p,t,ty,g,inner}=d;
 const m=measureText(d,l,ty.heading+g.close,T(l,'Static source topology','静态源码拓扑'),T(l,'Directed resolved module references between tracked root partitions · not runtime calls.','已解析的源码根分区间有向模块引用 · 不等同于运行时调用。'));
 let y=m.y,b=m.b;
 if(node.references){
  const ref=node.references;

  const names=[...new Set(ref.partitions.flatMap(v=>[v.source,v.target]))];
  const coverage=Object.entries(ref.languages).map(([lang,v])=>lang+' '+num((v.files||0)-(v.unparsed||0))+'/'+num(v.files||0));
  const total=Object.values(ref.languages).reduce((a,v)=>a+(v.references||0),0);
  const resolved=Object.values(ref.languages).reduce((a,v)=>a+(v.resolved||0),0);
  b+=fitText(p,y+ty.label,node.id,ty.label,t.ink,inner,{weight:650});y+=ty.label+g.close;
  const notes=split(coverage.join(' · ')+' · '+num(resolved)+'/'+num(total)+' '+T(l,'resolved references','已解析引用'),inner/ty.note);
  b+=labelLines(notes,p,y+ty.note,ty.note,t.muted,g.noteLead);y+=notes.length*g.noteLead+g.close;
  if(names.length){
   const byPair=new Map();
   for(const e of ref.partitions){const key=e.source+'\0'+e.target;byPair.set(key,(byPair.get(key)||0)+e.count);}
   const mx=Math.max(1,...byPair.values());
   const rail=Math.min(inner*.38,Math.max(...names.map(s=>units(s)*ty.note))+g.close);
   const size=Math.min((inner-rail)/names.length,ty.label*1.2);
   const left=p+rail,top=y;
   for(const [i,a] of names.entries()){
    b+=fitText(left-g.fine,top+(i+.73)*size,a,Math.min(ty.note,size*.7),t.muted,rail-g.fine,{anchor:'end'});
    for(const [j,z] of names.entries()){
     const v=byPair.get(a+'\0'+z)||0,x=left+j*size,yy=top+i*size;
     b+='<rect x="'+fmt(x)+'" y="'+fmt(yy)+'" width="'+fmt(Math.max(1,size-2))+'" height="'+fmt(Math.max(1,size-2))+'" rx="2" fill="'+(v?t.accent:t.line)+'" opacity="'+fmt(v?.23+.77*Math.sqrt(v/mx):.12)+'"><title>'+esc(a+' → '+z+' · '+num(v))+'</title></rect>';
     if(v&&size>=ty.small*1.2)b+=text(x+size/2,yy+size*.68,num(v),Math.min(ty.small,size*.46),t.ink,{anchor:'middle',weight:600});
    }
   }
   y+=names.length*size+g.close;
   for(const [i,n] of names.entries())b+=fitText(left+(i+.5)*size,y+ty.small,String(i+1),Math.min(ty.small,size*.6),t.muted,size,{anchor:'middle'});
   y+=ty.small+g.close;
   for(const ls of [split(T(l,'Columns (targets): ','列（目标）：')+names.map((n,i)=>(i+1)+' '+n).join(' · '),inner/ty.note)]){b+=labelLines(ls,p,y+ty.note,ty.note,t.muted,g.noteLead);y+=ls.length*g.noteLead+g.close;}
  }else{b+=text(p,y+ty.note,T(l,'No resolved cross-partition edges','未解析到跨分区边'),ty.note,t.muted);y+=ty.note+g.close;}
  b+=seam(d,y);y+=g.group;
 }
 if(!node.references){b+=text(w/2,y+ty.note,T(l,'Static source scans unavailable','静态源码扫描暂未获取'),ty.note,t.muted,{anchor:'middle'});y+=ty.note+g.close;}
 return svg(w,Math.ceil(y+g.close),T(l,'Static module-reference topology','静态模块引用拓扑'),b);
}
function historyOverview(l,theme,mobile){
 const d=design(theme,mobile,'evolution'),{w,p,t,ty,g,inner}=d;
 const m=measureText(d,l,ty.heading+g.close,T(l,'Recorded structural evolution','已记录的结构演化'),T(l,'Actual snapshots on a common time axis; no interpolation.','共享时间轴上的真实观测点，不进行插值。'));
 let y=m.y,b=m.b;
 const fields=[['repos','Source systems','源码系统'],['topicCount','Research signals','研究信号'],['releases','Releases','版本发布'],['externalPullRequests','Indexed external PRs','已索引外部 PR']];
 const history=observedHistory.filter(v=>Number.isFinite(Date.parse(v.date)));
 if(!history.length)return svg(w,Math.ceil(y+g.close),T(l,'Observed structural change','观测结构变化'),b);
 const first=Date.parse(history[0].date),last=Date.parse(history.at(-1).date),span=Math.max(1,last-first);
 const left=p+ty.note*3.0,right=w-p-ty.note*2.8,height=ty.title*1.25;
 const X=v=>first===last?(left+right)/2:left+(right-left)*(Date.parse(v)-first)/span;
 for(const [key,en,zh] of fields){
  const samples=history.filter(v=>Number.isFinite(v[key]));if(!samples.length)continue;
  const max=Math.max(1,...samples.map(v=>v[key])),latest=samples.at(-1)[key];
  b+=text(p,y+ty.label,T(l,en,zh),ty.label,t.ink,{weight:600});
  b+=text(w-p,y+ty.label,num(latest),ty.title,t.accent,{anchor:'end',weight:650});
  y+=ty.label+g.close+g.fine;
  const top=y,bottom=y+height;
  b+=line(left,top,right,top,t.line,1,.25)+line(left,bottom,right,bottom,t.line,1,.35);
  b+=text(left-g.close,top+ty.small*.3,num(max),ty.small,t.muted,{anchor:'end'});
  b+=text(left-g.close,bottom,num(0),ty.small,t.muted,{anchor:'end'});
  for(const v of samples){
   const x=X(v.date),yy=bottom-height*v[key]/max;
   b+='<circle cx="'+fmt(x)+'" cy="'+fmt(yy)+'" r="3.5" fill="'+t.accent+'"><title>'+esc(v.date+' · '+num(v[key]))+'</title></circle>';
  }
  y=bottom+g.group+g.close;
 }
 const axis=y-g.fine;
 b+=line(left,axis,right,axis,t.line,.85,.6);
 b+=text(left,axis+ty.note+g.close,history[0].date,ty.note,t.muted);
 if(history.length>1)b+=text(right,axis+ty.note+g.close,history.at(-1).date,ty.note,t.muted,{anchor:'end'});
 y=axis+ty.note+g.group+g.close;
 return svg(w,Math.ceil(y),T(l,'Observed structural change','观测结构变化'),b);
}

function impactOverview(l,theme,mobile){
 const d=design(theme,mobile,'impact'),{w,p,t,ty,g,inner}=d,A=P.analytics;
 const rows=[
 [T(l,'Adoption','采用'),[[D.repositories.totals.stars,'Stars','星标'],[D.repositories.totals.forks,'Forks','派生'],[A.adoption.subscribers,'Watchers','订阅']]],
 [T(l,'Collaboration','协作'),[[C.repositories.length,'Targets','协作对象'],[A.collaboration.indexedExternalPullRequests,'Indexed PRs','已索引 PR']]],
 [T(l,'Delivery','交付'),[[D.releases.length,'Releases','版本'],[A.workflowHealth.repositoriesObserved,'CI repositories','CI 仓库'],[A.workflowHealth.completed,'CI samples','CI 样本']]],
 [T(l,'Recognition','认可'),[[I.followers,'Followers','关注者'],[D.achievements.length,'Achievements','成就类型']]]
 ];
 if(D.publications.length)rows.push([T(l,'Publications','学术传播'),[[D.publications.length,'Indexed works','已索引成果']]]);
 let b='',y=ty.heading+g.close;
 for(const [name,items] of rows){
  b+=text(p,y,name,ty.heading,t.ink,{weight:650});y+=ty.number+g.group;
  for(const [i,[v,en,zh]] of items.entries())b+=sectionMetric(d,p+inner*(i+.5)/items.length,y,num(v),T(l,en,zh));
  y+=ty.label+g.close+g.close;b+=seam(d,y);y+=ty.heading+g.close;
 }
 return svg(w,Math.ceil(y-g.headingLead+g.close),T(l,'Independent impact dimensions','独立影响维度'),b);
}

const workTypes=[
 ['publication','Publications','论文与研究成果'],
 ['project','Projects','工程项目'],
 ['model','Models','模型'],
 ['dataset','Datasets','数据集'],
 ['space','Applications','交互应用'],
 ['writing','Writing','技术与学术写作']
];
function workGroups(l){
 const byType=new Map();
 for(const v of P.works.items){if(!byType.has(v.kind))byType.set(v.kind,[]);byType.get(v.kind).push(v);}
 return workTypes.filter(([kind])=>byType.has(kind)).map(([kind,en,zh])=>({kind,label:T(l,en,zh),items:byType.get(kind)}));
}
const workCardStem=(l,v)=>'work-card-'+l+'-'+crypto.createHash('sha256').update(v.kind+'\0'+(v.url||v.title)).digest('hex').slice(0,16);
const workIcon=(kind,x,y,size,color)=>{
 const paths={project:'M2 2h16v18H2z M5 2v18 M8 15h7',publication:'M4 2h10l5 5v15H4z M14 2v5h5 M7 11h9 M7 15h9',dataset:'M2 5C2 0 22 0 22 5V19C22 24 2 24 2 19Z M2 5C2 10 22 10 22 5 M2 12C2 17 22 17 22 12',model:'M12 2L22 8V16L12 22 2 16V8Z M2 8L12 14 22 8 M12 14V22',space:'M2 3h20v18H2z M2 8h20 M7 5.5h1',writing:'M4 20l4-1 13-13-4-4L4 15z M15 4l4 4',star:'M12 2l3.1 6.6 7.2 1-5.2 5.2 1.2 7.2-6.3-3.4-6.3 3.4 1.2-7.2L1.7 9.6l7.2-1z',fork:'M6 8v4q0 4 6 4v3 M18 8v4q0 4-6 4 M6 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M12 17a3 3 0 1 0 0 6 3 3 0 0 0 0-6',download:'M12 2v13 M6 9l6 6 6-6 M3 17v5h18v-5',like:'M12 21 3 12C-2 5 7-1 12 6c5-7 14-1 9 6Z',license:'M12 2v19 M3 5h18 M3 5l-2 8h8z M21 5l-4 8h8z M7 22h10',language:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'};
 return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/24)+')" stroke="'+color+'" fill="'+(kind==='language'?color:'none')+'" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[kind]||paths.writing)+'"/></g>';
};
function workCardLayout(v,l,w=600){
 const available=w-50;
 const title=split(v.title,(w-(v.kind==='project'?180:90))/28);
 let desc=String(v.description||'');
 if(desc.toLowerCase().startsWith(v.title.toLowerCase()))desc=desc.slice(v.title.length).replace(/^\s*[:—–-]\s*/,'').trim()||desc;
 let description=split(desc,available/23);
 if(v.kind!=='publication'&&description.length>3){description=description.slice(0,3);description[2]=description[2].replace(/[.,;: ]+$/,'')+'…';}
 const fields=[];
 const field=(icon,value)=>{if(value!==null&&value!==undefined&&value!=='')fields.push({icon,value:String(value)});};
 field('language',v.language);field('star',v.stars==null?null:num(v.stars));field('fork',v.forks==null?null:num(v.forks));
 field('download',v.downloads==null?null:num(v.downloads));field('like',v.likes==null?null:num(v.likes));
 field('license',v.license);for(const m of v.metadata||[])field('',m);
 if(v.archived)field('',T(l,'Archived','已归档'));
 const rows=[];let row=[],x=0;
 for(const f of fields){const width=Math.min(available,Math.ceil(units(f.value)*20)+(f.icon?30:0)+22);if(row.length&&x+width>available){rows.push(row);row=[];x=0;}row.push({...f,x,width});x+=width;}
 if(row.length)rows.push(row);
 return {title,description,rows,h:Math.max(170,26+title.length*35+12+description.length*31+12+rows.length*30+26)};
}
function workCardArt(v,l,theme,height,{framed=true,width=350,w=600}={}){
 const t=themes[theme],p=24,linkColor=theme==='dark'?'#4493f8':'#0969da',border=theme==='dark'?'#30363d':'#d1d9e0',muted=theme==='dark'?'#9198a1':'#59636e',ink=theme==='dark'?'#e6edf3':'#1f2328';
 const a=workCardLayout(v,l,w);let b=framed?'<rect x="7" y="7" width="'+(w-14)+'" height="'+(height-14)+'" rx="10" fill="none" stroke="'+border+'" stroke-width="2"/>':'';
 b+=workIcon(v.kind==='contribution'?'project':v.kind,p,23,26,muted);
 if(v.kind==='project'){const label=T(l,'Public','公开'),bw=Math.ceil(units(label)*17+26);b+='<rect x="'+(w-p-bw)+'" y="22" width="'+bw+'" height="27" rx="13.5" stroke="'+border+'" stroke-width="1.5" fill="none"/>';b+=text(w-p-bw/2,41,label,17,muted,{anchor:'middle',weight:550});}
 b+=labelLines(a.title,p+38,45,28,linkColor,35,{weight:650});
 let y=45+(a.title.length-1)*35+35;
 b+=labelLines(a.description,p,y,23,ink,31);
 const metaY=height-30-(a.rows.length-1)*30;
 for(const [i,row] of a.rows.entries())for(const f of row){const x=p+f.x,yy=metaY+i*30;if(f.icon)b+=workIcon(f.icon,x,yy-19,20,f.icon==='language'?(D.visualModel.languageColorAuthority?.colors?.[v.language]||muted):muted);b+=fitText(x+(f.icon?27:0),yy,f.value,20,muted,f.width-(f.icon?32:8));}
 return svg(w,height,v.title,b).replace('width="'+w+'" height="'+height+'"','width="'+width+'" height="'+Math.round(height*width/w)+'"');
}
function publicationIntro(l){
 const count=P.works.items.filter(v=>v.kind==='publication').length,source=D.publicationSource||{status:'unknown',url:I.orcid?.url};
 if(count&&source.status==='available')return '';
 if(!source.url)return '';
 const msg=source.status==='unavailable'||source.status==='partial'?T(l,'Some publication sources could not be refreshed; previously observed records are retained.','部分论文数据源暂未刷新，保留上次公开记录。'):source.status==='available'?T(l,'No public works are currently listed in ORCID or Crossref.','ORCID 与 Crossref 当前没有公开成果记录。'):T(l,'Publications are synchronized from public scholarly records.','论文成果由公开学术记录同步。');
 const label=T(l,'View ORCID record','查看 ORCID 记录');
 return (count?'':'<h3 align="center">'+T(l,'Publications','论文与研究成果')+'</h3>\n\n')+centered('<sub>'+esc(msg)+' '+anchor(label,source.url)+'</sub>');
}
function workCatalog(l){
 return workGroups(l).map(group=>{
  const cards=group.items.map(v=>{
   const key=workCardStem(l,v),alt=[v.title,v.description,v.language,v.stars==null?'':num(v.stars)+' stars',v.forks==null?'':num(v.forks)+' forks',v.downloads==null?'':num(v.downloads)+' downloads',v.likes==null?'':num(v.likes)+' likes',v.license,...(v.metadata||[])].filter(Boolean).join(' · ');
   return cardPicture(key,alt,v.url);
  }).join('\n');
  return '<h3 align="center">'+esc(group.label)+'</h3>\n\n'+centered(cards);
 }).join('\n\n');
}
const topologyNodes=P.projectGraph.nodes.filter(node=>node.references&&repoByName.has(node.id));
const cardPicture=(key,alt,href)=>{const pic='<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+key+'-dark.svg"><img src="./assets/atelier/'+key+'-light.svg" width="350" alt="'+esc(alt)+'"></picture>';return href?'<a href="'+esc(href)+'">'+pic+'</a>':pic;};
const healthRows=P.analytics.workflowHealth.byRepository;
const healthKey=(l,v)=>workCardStem(l,{kind:'workflow',url:v.latestUrl,title:v.repository});
function healthCardArt(v,l,theme){
 const t=domainTheme(theme,'health'),w=600,h=190,rad=54,x=86,y=95,circ=2*Math.PI*rad,rate=v.completed?v.successes/v.completed:0,fail=v.completed?v.failures/v.completed:0;
 let b='<rect x="7" y="7" width="586" height="176" rx="10" fill="none" stroke="'+t.line+'" stroke-opacity=".55" stroke-width="1.5"/>';
 b+='<circle cx="'+x+'" cy="'+y+'" r="'+rad+'" fill="none" stroke="'+t.line+'" stroke-opacity=".22" stroke-width="10"/>';
 for(const [fraction,offset,color] of [[rate,0,t.accent],[fail,rate,t.alt]])if(fraction>0)b+='<circle cx="'+x+'" cy="'+y+'" r="'+rad+'" fill="none" stroke="'+color+'" stroke-width="10" stroke-dasharray="'+fmt(circ*fraction)+' '+fmt(circ*(1-fraction))+'" stroke-dashoffset="'+fmt(-circ*offset)+'" transform="rotate(-90 '+x+' '+y+')"/>';
 b+=text(x,y+7,num(v.successes)+'/'+num(v.completed),23,t.ink,{anchor:'middle',weight:650});
 b+=fitText(169,48,v.repository,28,v.latestUrl?(theme==='dark'?'#4493f8':'#0969da'):t.ink,403,{weight:650});
 b+=text(169,82,T(l,'Completed','已完成')+' '+num(v.completed)+'  ·  '+T(l,'Failed','失败')+' '+num(v.failures),22,t.muted);
 const result=v.latestConclusion||v.latestStatus;
 b+=fitText(169,115,T(l,'Latest run','最近一次运行')+(result?' · '+result:''),22,t.ink,400);
 b+=text(169,147,date(v.latestAt),20,t.muted);
 return svg(w,h,v.repository+' · '+T(l,'Workflow samples','工作流样本'),b);
}
const healthPanel=l=>healthRows.length?centered(healthRows.map(v=>cardPicture(healthKey(l,v),v.repository+' · '+v.successes+'/'+v.completed+' · '+(v.latestConclusion||v.latestStatus),v.latestUrl)).join('\n')):'';
// GitHub renders SVG images as non-interactive replaced elements. A native one-cell
// table is the shared boundary for a card with multiple independent destinations.
// Both the repository and PR are real anchors; no SVG-internal links or detached rails.
const contributorRows=C.contributorPortfolio.projects;
const contributorWork=(v,l)=>({kind:'contribution',title:v.repository,url:v.url,description:v.description||'',language:v.language,stars:v.stars,forks:v.forks,archived:v.archived,metadata:[num(v.mergedPullRequests)+' '+T(l,v.mergedPullRequests===1?'merged PR':'merged PRs','已合并 PR')]});
const contributorKey=(l,v)=>workCardStem(l,contributorWork(v,l));
const evidenceKey=(l,v)=>workCardStem(l,{kind:'contribution-evidence',url:v.lastPullRequestUrl,title:v.repository});
function contributorEvidenceArt(v,l,theme,w,width){
 const t=themes[theme],p=24,linkColor=theme==='dark'?'#4493f8':'#0969da',muted=theme==='dark'?'#9198a1':'#59636e',green=theme==='dark'?'#3fb950':'#1a7f37';
 const label=T(l,'Latest merged contribution','最近合并贡献')+' · #'+v.lastPullRequestNumber;
 const lines=split(v.lastPullRequestTitle||'',(w-2*p-34)/23);
 const h=44+lines.length*31+34;
 let b=line(p,1,w-p,1,t.line,1,.42);
 b+='<g transform="translate(25 18)" fill="none" stroke="'+green+'" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="3" r="3"/><circle cx="5" cy="22" r="3"/><circle cx="18" cy="3" r="3"/><path d="M5 6V19 M18 6V9Q18 15 5 15"/></g>';
 b+=text(59,32,label,20,muted,{weight:550});
 b+=labelLines(lines,59,63,23,linkColor,31,{weight:600});
 b+=text(59,63+lines.length*31,date(v.lastMergedAt),19,muted);
 return svg(w,h,label,b).replace('width="'+w+'" height="'+h+'"','width="'+width+'" height="'+Math.round(h*width/w)+'"');
}
function contributorPicture(key,alt,href){
 const asset=(device,theme)=>'./assets/atelier/'+key+'-'+device+'-'+theme+'.svg';
 const pic='<picture><source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="'+asset('mobile','dark')+'"><source media="(max-width: 640px)" srcset="'+asset('mobile','light')+'"><source media="(prefers-color-scheme: dark)" srcset="'+asset('desktop','dark')+'"><img src="'+asset('desktop','light')+'" alt="'+esc(alt)+'"></picture>';
 return href?'<a href="'+esc(href)+'">'+pic+'</a>':pic;
}
function contributorPanel(l){
 const title=T(l,'Contributor portfolio','开源贡献作品集');
 const cards=contributorRows.map(v=>{
  const w=contributorWork(v,l),alt=[w.title,w.description,w.language,w.stars==null?'':num(w.stars)+' stars',w.forks==null?'':num(w.forks)+' forks',...w.metadata].filter(Boolean).join(' · ');
  const header=contributorPicture(contributorKey(l,v),alt,v.url);
  const evidence=v.lastPullRequestUrl?contributorPicture(evidenceKey(l,v),T(l,'Latest merged contribution','最近合并贡献')+' #'+v.lastPullRequestNumber+' · '+v.lastPullRequestTitle+' · '+date(v.lastMergedAt),v.lastPullRequestUrl):'';
  return '<table align="center"><tbody><tr><td align="center">'+header+(evidence?'<br>\n'+evidence:'')+'</td></tr></tbody></table>';
 });
 return cards.length?'<h3 align="center">'+title+'</h3>\n\n'+cards.join('\n\n'):'';
}

function sharedBrand(l){
 const t=(a,b)=>T(l,a,b);
 const nameMeaning=t('**X** is the algebraic unknown. **ZERO** and **ALEPH** overlap at E, evoking ℵ₀, the cardinality of the natural numbers. Borges’ Aleph is a point containing all other points. From the unknown, through zero, toward infinity.','**X** 是代数未知量，**ZERO** 与 **ALEPH** 在 E 处重合，呼应自然数集合的基数 ℵ₀。博尔赫斯笔下的阿莱夫是包含其他所有点的一点。从未知，经零，走向无穷。');
 return {hero:picture('hero-'+l,I.login+' — '+I.bio),links:identityRail(),
 about:[
 centered(t('Mathematical structures offer a common language for the natural universe and engineered systems. Science discovers and abstracts structures; engineering constructs and transforms them.','数学结构是认识自然宇宙与人工系统的统一语言。科学发现与抽象结构，工程构造与变换结构。')),
 [I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).length?centered('<sub>'+[I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).map(esc).join(' · ')+'</sub>'):'',
 details(t('X / ZERO / ALEPH','X / ZERO / ALEPH'),picture('identity-meaning-'+l,t('Animated identity geometry','动态身份几何'))+'\n\n'+centered(esc(nameMeaning).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>'))),
 centered('<img src="./assets/profile-maodie-pixel.svg" width="100%" alt="'+t('Animated maodie desk pet','动态耄耋桌宠')+'">')
 ].filter(Boolean).join('\n\n'),footer:picture('footer-'+l,t('From the unknown, through zero, toward infinity.','从未知，经零，走向无穷。'))};
}
function readme(l,brand){
 const t=(a,b)=>T(l,a,b);
 const achievements=D.achievements.map(a=>'<a href="'+esc(a.url)+'"><img src="'+esc(a.imageUrl)+'" width="56" height="56" alt="'+esc(a.name+' ×'+(a.multiplier||1))+'"> '+esc(a.name)+(a.multiplier>1?' ×'+a.multiplier:'')+'</a>').join(' &nbsp; ');
 const sections={
  works:[
   publicationIntro(l),workCatalog(l),
   P.works.hub.status==='partial'?'<p><sub>'+t('Some Hub resource types could not be retrieved in this snapshot.','本次快照中部分 Hub 资源类型暂未获取。')+' '+esc(P.works.hub.unavailable.join(', '))+'</sub></p>':'',
   picture('works-'+l,t('One collective geometry of public works','全部公开成果的整体几何')),
   liveWork(l),
   details(t('Engineering structure and dependencies','工程结构与依赖'),[
    ...topologyNodes.map((node,i)=>picture('source-topology-'+l+'-'+(i+1),node.id+' · '+t('Resolved static module-reference topology','静态模块引用拓扑'),sourceTreeUrl(repoByName.get(node.id)))),
    structuralDetails(l),detailPanel('manifests',l),
    picture('typed-relations-'+l,t('Shared package declarations','共同声明包依赖'))
   ].filter(Boolean).join('\n\n')),
   releasePanel(l)
  ],
  contributions:[
   contributorPanel(l),
   picture('relations-'+l,t('Observed external contribution flow','真实外部贡献流场')),
   detailPanel('prs',l)
  ],
  impact:[
   picture('impact-'+l,t('Adoption, observed star history and exact source composition','采用规模、观测星标历史及源码构成')),
   achievements?'<h3 align="center">'+t('Achievements','官方成就')+'</h3>':'',
   achievements?centered(achievements):'',
   details(t('Independent impact dimensions','独立影响维度'),picture('impact-overview-'+l,t('Independent impact dimensions','独立影响维度'))),
   picture('health-'+l,t('Operational observatory','工程运行观测')),
   healthRows.length?'<h3 align="center">'+t('Workflow samples','工作流样本')+'</h3>':'',healthPanel(l)
  ],
  evolution:[
   picture('evolution-'+l,t('Contribution landscape and recorded events','贡献景观与历史记录')),
   details(t('Recorded structural evolution','已记录结构演化'),picture('history-overview-'+l,t('Observed structural evolution','观测结构演化'),I.blog?new URL('archive.html',I.blog).href:'')),
   centered('<picture>\n<source media="(prefers-color-scheme: dark)" srcset="./assets/github-contribution-grid-snake-dark.svg">\n<img src="./assets/github-contribution-grid-snake.svg" width="100%" alt="Contribution snake">\n</picture>'),
   detailPanel('events',l)
  ],
  about:[
   brand.about,
   picture('theory-'+l,t('Conceptual knowledge strata','概念知识层级')),
   picture('knowledge-'+l,t('Repository-derived knowledge and observed incidence','仓库衍生知识及观测关联')),
   detailPanel('knowledge',l)
  ]
 };
 return [
  brand.hero,languageRail(),brand.links,navRail(l),
  ...PROFILE_SECTIONS.flatMap((s,i)=>[sectionAnchor(s.id),heading(i+1,s[l]),...sections[s.id]]),
  '<p align="center"><a href="'+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml"><img src="'+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml/badge.svg?branch=main" height="22" alt="Profile updater"></a></p>',
  centered('<sub>'+anchor(t('Generated from public source data.','根据公开数据自动生成。'),'./profile-data.json')+'</sub>'),brand.footer
 ].filter(Boolean).join('\n\n')+'\n';
}

for(const theme of Object.keys(themes))for(const mobile of [false,true]){
 const suffix='-'+(mobile?'mobile':'desktop')+'-'+theme+'.svg';
 for(const locale of ['en','zh']){
  await save('hero-'+locale+suffix,hero(locale,mobile,theme));
  await save('identity-meaning-'+locale+suffix,identityMeaning(locale,theme,mobile));
  await save('theory-'+locale+suffix,await theoryAtlas(locale,theme,mobile));
  for(const [i,node] of topologyNodes.entries())await save('source-topology-'+locale+'-'+(i+1)+suffix,sourceReferencePanel(locale,theme,mobile,node));
  await save('history-overview-'+locale+suffix,historyOverview(locale,theme,mobile));
  await save('impact-overview-'+locale+suffix,impactOverview(locale,theme,mobile));
  await save('typed-relations-'+locale+suffix,typedRelations(locale,theme,mobile));
  await save('knowledge-'+locale+suffix,await network('knowledge',locale,theme,mobile));
  await save('relations-'+locale+suffix,await network('relations',locale,theme,mobile));
  await save('evolution-'+locale+suffix,await evolution(locale,theme,mobile));
  await save('impact-'+locale+suffix,await impact(locale,theme,mobile));
  await save('works-'+locale+suffix,await worksArt(locale,theme,mobile));

  for(const [i,r] of R.filter(r=>graph.get(r.name)?.sourceTree).entries())await save('partitions-'+locale+'-'+(i+1)+suffix,partitionArt(r,locale,theme,mobile));
  await save('footer-'+locale+suffix,footer(locale,theme,mobile));
  await save('health-'+locale+suffix,healthArt(locale,theme,mobile));
  for(const id of detailIds){const pages=detailPages(id);for(const [i,rows] of pages.entries())await save(detailStem(id,locale,i)+suffix,detailArt(id,rows,locale,theme,mobile));}
 }
}
for(const theme of Object.keys(themes)){
 for(const l of ['en','zh'])for(const group of workGroups(l)){const h=Math.max(...group.items.map(v=>workCardLayout(v,l).h));for(const v of group.items)await save(workCardStem(l,v)+'-'+theme+'.svg',workCardArt(v,l,theme,h));}
 for(const l of ['en','zh'])for(const v of contributorRows)for(const [device,w,width] of [['desktop',1080,660],['mobile',600,320]]){const item=contributorWork(v,l),suffix='-'+device+'-'+theme+'.svg';await save(contributorKey(l,v)+suffix,workCardArt(item,l,theme,workCardLayout(item,l,w).h,{framed:false,w,width}));if(v.lastPullRequestUrl)await save(evidenceKey(l,v)+suffix,contributorEvidenceArt(v,l,theme,w,width));}
 for(const l of ['en','zh'])for(const v of healthRows)await save(healthKey(l,v)+'-'+theme+'.svg',healthCardArt(v,l,theme));
 for(const l of ['en','zh']){const rows=liveRows(l);for(const r of rows)await save(liveKey(l,r.id)+'-'+theme+'.svg',liveRowArt(r,rows,theme));}
 for(const v of uniqueLinks)await save(linkKey(v)+'-'+theme+'.svg',linkBadge(v,theme));
 for(const l of ['en','zh'])for(const s of PROFILE_SECTIONS)await save(navKey(l,s.id)+'-'+theme+'.svg',navigationBadge(l,s.id,s[l],theme));
 await save(navKey('en','english')+'-'+theme+'.svg',navigationBadge('en','english','English',theme));
 await save(navKey('zh','chinese')+'-'+theme+'.svg',navigationBadge('zh','chinese','中文',theme));
}
const brands=Object.fromEntries(['en','zh'].map(l=>[l,sharedBrand(l)]));
await write(path.join(ROOT,'data','profile','brand.json'),JSON.stringify(brands,null,2)+'\n');
for(const locale of ['en','zh'])await write(path.join(ROOT,locale==='en'?'README.md':'README.zh-CN.md'),readme(locale,brands[locale]));
for(const file of await fs.readdir(A))if(file.endsWith('.svg')&&!generated.has(file))await fs.unlink(path.join(A,file));
console.log(JSON.stringify({snapshot:D.snapshotHash,chapters:PROFILE_SECTIONS.length,projects:R.length,signals:signals.length,collaborations:C.repositories.length,generated:generated.size}));
