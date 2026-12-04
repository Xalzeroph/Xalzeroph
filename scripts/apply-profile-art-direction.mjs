import {contributionScene} from './profile-contribution-scene.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolveEditorialBrand,socialBrand} from './profile-brand-icons.mjs';
import {PROFILE_SECTIONS} from './profile-sections.mjs';
import {PROFILE_RESOURCE_GEOMETRY} from './profile-visual-contracts.mjs';
import {writeProfileVisualInventory} from './profile-visual-qa.mjs';
import {renderDataPanel} from './profile-data-visuals.mjs';
const ROOT=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const octicons=JSON.parse(await fs.readFile(new URL('./profile-octicons.json',import.meta.url),'utf8'));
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
const text=(x,y,s,size,fill,opt={})=>'<text x="'+fmt(x)+'" y="'+fmt(y)+'" font-family="'+(opt.family||face)+'" font-size="'+size+'" fill="'+fill+'" font-weight="'+(opt.weight||400)+'" font-variant-numeric="tabular-nums" text-anchor="'+(opt.anchor||'start')+'"'+(opt.spacing?' letter-spacing="'+opt.spacing+'"':'')+(opt.length?' textLength="'+fmt(opt.length)+'" lengthAdjust="spacingAndGlyphs"':'')+(opt.italic?' font-style="italic"':'')+(opt.halo?' paint-order="stroke fill" stroke="'+opt.halo+'" stroke-width="3.4" stroke-linejoin="round"':'')+'>'+esc(s)+'</text>';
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
 const grid=new Map();const segment=(a,b,color,width,opacity)=>{const k=[color,width,opacity].join('|');if(!grid.has(k))grid.set(k,[]);grid.get(k).push('M'+fmt(a[0])+' '+fmt(a[1])+'L'+fmt(b[0])+' '+fmt(b[1]));};
 for(let j=0;j<12;j++){
  const v=2*Math.PI*j/12,coords=Array.from({length:145},(_,i)=>torus(i*2*Math.PI/144,v));
  for(let k=0;k<144;k+=4){const a=coords[k],b=coords[k+4];segment(a,b,'#B9DAF4',j%3===0?1.05:.63,a[2]>0?.48:.19)}
 }
 for(let j=0;j<24;j++){
  const u=2*Math.PI*j/24,coords=Array.from({length:49},(_,i)=>torus(u,i*2*Math.PI/48));
  for(let k=0;k<48;k+=3){const a=coords[k],b=coords[k+3];segment(a,b,'#E2EFFF',j%4===0?.92:.48,a[2]>0?.6:.18)}
 }
 for(const [k,segments] of grid){const [color,width,opacity]=k.split('|');s+='<path d="'+segments.join('')+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" opacity="'+opacity+'"/>';}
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
async function worksArt(l,theme,mobile){
 const d=design(theme,mobile,'systems'),{w,p,t,ty,g,inner}=d,groups=workGroups(l).flatMap(group=>group.kind==='project'?grouped(group.items,v=>v.repositoryClass).map(([kind,items])=>({kind,label:({original:T(l,'Original','原创'),forked:T(l,'Forked','派生'),infrastructure:T(l,'Infrastructure','基础设施')})[kind],items})): [group]);
 const m=measureText(d,l,ty.heading+g.close,T(l,'Atlas of public resources','公开资源图谱'),T(l,'One module per public resource · arcs show measured repository similarity.','每项公开资源对应一个几何模块 · 连线表示实测仓库相似度。'));
 let y=m.y,b=m.b;
 if(!groups.length)return svg(w,Math.ceil(y+g.close),T(l,'Portfolio structure','作品整体结构'),b);
 const iw=inner,ih=iw*.68;
 b+=image(await png('works',theme),p,y,iw,ih);
 y+=ih+g.close;
 b+=fitText(w/2,y+ty.note,T(l,'Similarity arcs are not software dependencies','相似度连线不代表软件依赖'),ty.note,t.muted,inner,{anchor:'middle'});
 y+=ty.note+g.group;
 const colors={publication:'#987bb9',original:'#689785',forked:'#7796b2',infrastructure:'#919f70',project:'#689785',model:'#7796b2',dataset:'#b49368',space:'#b58191',writing:'#919f70'};
 const cols=mobile?2:Math.min(3,groups.length),cw=inner/cols,step=ty.number+g.labelLead+g.group;
 groups.forEach((v,i)=>{
  const cx=p+cw*(i%cols+.5),yy=y+ty.number+Math.floor(i/cols)*step;
  const n=num(v.items.length);
  b+=dot(cx-ty.number*1.04,yy-ty.number*.34,ty.note*.23,colors[v.kind]||t.accent);
  b+=text(cx,yy,n,ty.number,t.ink,{anchor:'middle',weight:650});
  b+=fitText(cx,yy+g.labelLead,v.label,ty.label,t.muted,cw-g.close,{anchor:'middle'});
 });
 y+=Math.ceil(groups.length/cols)*step;
 b+=seam(d,y);y+=ty.number+g.group;
 const inventory=[[I.publicRepos,'Public repositories','公开仓库'],[D.repositories.totals.repos,'Source repositories','源码库'],[D.repositories.totals.active30,'Active source repos · 30d','30天活跃源码库'],[P.analytics.shipping.releases365,'Releases · 365d','365天内发布']];
 const mc=mobile?2:4,ms=ty.number+g.labelLead+g.group;
 inventory.forEach(([v,en,zh],i)=>b+=sectionMetric(d,p+inner*(i%mc+.5)/mc,y+Math.floor(i/mc)*ms,num(v),T(l,en,zh)));
 y+=Math.ceil(inventory.length/mc)*ms-ty.number;
 return svg(w,Math.ceil(y+g.close),T(l,'Portfolio structure','作品整体结构'),b);
}

async function impact(l,theme,mobile){
 const d=design(theme,mobile,'impact'),{w,p,t,ty,g,inner}=d,tot=D.repositories.totals,history=D.stars.history.slice().sort((a,b)=>a.date.localeCompare(b.date));
 const metrics=[['Stars','星标',tot.stars],['Forks','派生',tot.forks],['Watchers','订阅',P.analytics.adoption.subscribers]];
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
 return svg(w,Math.ceil(y+g.close),T(l,'Repository adoption and observed star trajectory','仓库采用与观测星标轨迹'),b);
}
async function sourceCompositionArt(l,theme,mobile){
 const d=design(theme,mobile,'systems'),{w,p,t,ty,g,inner}=d,langs=D.languages;
 const h=measureText(d,l,ty.heading+g.close,T(l,'Source composition','源码语言构成'),T(l,'Exact GitHub source bytes · percentage of the source portfolio','GitHub 源码字节 · 占全部源码比例'));let b=h.b,y=h.y;
 const iw=Math.min(inner, mobile?540:740),ih=iw*.68;b+=image(await png('composition',theme),(w-iw)/2,y,iw,ih);y+=ih+g.close;
 const barHeight=Math.max(9,ty.note*.55),palette=D.visualModel.languageColorAuthority?.colors||{};
 let cursor=p;for(const v of langs){const bw=inner*Number(v.percent)/100;b+=rect(cursor,y,bw,barHeight,palette[v.name]||t.accent,.95,0);cursor+=bw;}
 y+=barHeight+ty.label+g.close;
 const cols=mobile?2:3,cw=inner/cols;for(const [i,v] of langs.entries()){const xx=p+i%cols*cw,yy=y+Math.floor(i/cols)*g.labelLead;b+=fitText(xx,yy,v.name,ty.label,t.ink,cw-ty.label*3.4)+text(xx+cw-9,yy,Number(v.percent).toFixed(2)+'%',ty.note,t.muted,{anchor:'end'});}
 y+=Math.max(0,Math.ceil(langs.length/cols)-1)*g.labelLead+g.close;
 return svg(w,Math.ceil(y),T(l,'Source composition','源码语言构成'),b);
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
const nativePalette={light:{ink:'#1f2328',muted:'#59636e',border:'#d1d9e0',link:'#0969da',success:'#1a7f37',merged:'#8250df',danger:'#cf222e',pending:'#9a6700'},dark:{ink:'#e6edf3',muted:'#9198a1',border:'#3d444d',link:'#4493f8',success:'#3fb950',merged:'#ab7df8',danger:'#f85149',pending:'#d29922'}};
const iconTone={'git-pull-request':'success','git-merge':'merged','git-pull-request-closed':'danger','check-circle-fill':'success','x-circle-fill':'danger','clock':'pending'};
const octicon=(name,x,y,size,color)=>'<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/16)+')" fill="'+color+'">'+octicons[name]+'</g>';
const nativeIconName=(name,theme)=>'native-'+name+'-'+theme+'.svg';
const nativeIconArt=(name,theme)=>svg(16,16,name,octicon(name,0,0,16,nativePalette[theme][iconTone[name]||'muted']));
const nativeIcon=name=>'<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+nativeIconName(name,'dark')+'"><img src="./assets/atelier/'+nativeIconName(name,'light')+'" width="16" height="16" alt=""></picture>';
const record=(title,href,meta=[],description='',related=[],icon='file')=>({title,href,meta:meta.filter(v=>v!=null&&v!==''),description,related,icon});
function nativeTable(columns,groups){
 if(!groups.some(g=>g.rows.length))return '';
 const align=c=>c.align||'left',head='<thead><tr>'+columns.map(c=>'<th align="'+align(c)+'"'+(c.width?' width="'+c.width+'"':'')+'>'+esc(c.label)+'</th>').join('')+'</tr></thead>';
 const bodies=groups.filter(g=>g.rows.length).map(g=>'<tbody>\n'+(g.heading?'<tr><th align="left" colspan="'+columns.length+'">'+nativeIcon(g.icon||'file')+' &nbsp;'+g.heading+'</th></tr>\n':'')+g.rows.map(row=>'<tr>'+columns.map((c,i)=>'<td align="'+align(c)+'" valign="top">'+(row[i]??'')+'</td>').join('')+'</tr>').join('\n')+'\n</tbody>').join('\n');
 return '<table align="center" width="100%">'+head+'\n'+bodies+'</table>';
}
function recordCells(v,timeline){
 const title=nativeIcon(v.icon)+' &nbsp;<strong>'+anchor(v.title,v.href)+'</strong>';
 const related=v.related.map(r=>anchor(r.title,r.href)+(r.meta?.length?' · '+r.meta.map(esc).join(' · '):''));
 const main=[title,v.description?esc(v.description):'',...related].filter(Boolean).join('<br>\n');
 const context=v.meta.map(esc).join(' · ');
 return timeline?[esc(v.when||''),main,context]:[main,context];
}
function recordTable(groups,l,timeline=false){
 const t=(en,zh)=>T(l,en,zh);
 const columns=[{label:t('Record','记录'),width:timeline?'46%':'58%'},{label:t('Details','详细信息')}];
 if(timeline)columns.unshift({label:t('Date','日期'),width:'20%'});
 return nativeTable(columns,groups.map(g=>({heading:esc(g.heading||''),icon:g.icon,rows:g.rows.map(v=>recordCells(v,timeline))})));
}
const recordList=(rows,l,heading='',icon='file')=>recordTable([{heading,icon,rows}],l);
function prRecord(v,l){
 const state=v.mergedAt||v.state==='MERGED'?'MERGED':v.state;
 const info=state==='MERGED'?['git-merge','Merged','已合并']:state==='OPEN'?['git-pull-request','Open','开放中']:state==='CLOSED'?['git-pull-request-closed','Closed','已关闭']:['clock',state||'Unknown','未知'];
 return record(v.title,v.url,[v.repository+' #'+v.number,T(l,info[1],info[2]),date(v.mergedAt||v.occurredAt)],'',[],info[0]);
}
function workflowRecord(v,l){
 const state=v.latestConclusion||v.latestStatus||'unknown';
 const info=state==='success'?['check-circle-fill','Success','成功']:['failure','timed_out','action_required','startup_failure'].includes(state)?['x-circle-fill',state==='failure'?'Failure':state,state==='failure'?'失败':state]:['clock',state,state];
 return record(v.repository,v.latestUrl,[T(l,info[1],info[2]),date(v.latestAt),T(l,'Sample: ','样本：')+num(v.successes)+'/'+num(v.completed)+' '+T(l,'successful','成功')+' · '+num(v.failures)+' '+T(l,'failed','失败')],'',[],info[0]);
}
const repoByName=new Map([...R,...(D.repositories.archived||[])].map(r=>[r.name,r]));
const releasesByKey=new Map(D.releases.map(v=>[v.repo+'@'+v.tag,v]));
const achievementBySlug=new Map(D.achievements.map(v=>[v.slug,v]));
function eventRecord(v,l){
 const r=repoByName.get(v.repository),t=(a,b)=>T(l,a,b),when=date(v.occurredAt)+(v.dateKind==='observed'?' · '+t('Observed','观测日期'):'');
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
 if(id==='prs')return prs.length?details(detailLabel(l,id),recordTable(grouped(prs,v=>v.repository).map(([repo,items])=>({heading:repo+' · '+num(items.length),icon:'git-pull-request',rows:items.map(v=>prRecord(v,l))})),l)):'';
 if(id==='events')return uniqueEvents.length?details(detailLabel(l,id),eventTimeline(l)):'';
 const pages=detailPages(id);if(!pages.length)return '';
 const body=pages.map((rows,i)=>{
  if(id==='knowledge')return picture(detailStem(id,l,i),detailLabel(l,id)+' '+(i+1)+' / '+pages.length);
  const {r,manifests}=rows[0];
  const files=manifests.length?'<p><strong>'+nativeIcon('package')+' &nbsp;'+esc(r.name+' · '+T(l,'Dependency manifests','依赖清单'))+'</strong></p><ul>'+manifests.map(v=>'<li>'+anchor(v.path,sourceFileUrl(r,v.path))+' · '+[v.ecosystem,v.package,num(v.size)+' B'].filter(Boolean).map(esc).join(' · ')+'</li>').join('')+'</ul>':'';
  return picture(detailStem(id,l,i),r.name+' · '+T(l,'Declared dependencies','声明依赖'),sourceTreeUrl(r))+(files?'\n\n'+files:'');
 }).join('\n\n');
 return details(detailLabel(l,id),body);
}
function releasePanel(l){
 return D.releases.length?details(T(l,'Release records','版本发布记录')+' · '+num(D.releases.length),recordTable(grouped(D.releases.slice().sort((a,b)=>String(b.published_at).localeCompare(String(a.published_at))),v=>v.repo).map(([repo,rows])=>({heading:repo,icon:'tag',rows:rows.map(v=>({...record(v.name||repo+' '+v.tag,v.url,[v.tag,v.prerelease?T(l,'Pre-release','预发布'):T(l,'Release','正式发布')],'',[],'tag'),when:date(v.published_at)}))})),l,true)):'';
}
function eventTimeline(l){
 const icons={ExternalPRMerged:'git-merge',ReleasePublished:'tag',RepositoryCreated:'repo',StarMilestone:'star',ForkMilestone:'repo-forked',SubscriberMilestone:'repo',AchievementUnlocked:'star',TopicEntered:'package'};
 return recordTable(grouped(uniqueEvents,v=>date(v.occurredAt).slice(0,7)).map(([month,rows])=>({heading:month,icon:'clock',rows:rows.map(v=>{const r=eventRecord(v,l);return {...r,when:r.meta[0],meta:r.meta.slice(1),icon:icons[v.type]||'clock'};})})),l,true);
}
function healthArt(l,theme,mobile){
 const d=design(theme,mobile,'health'),{w,p,t,ty,g,inner}=d;
 const m=measureText(d,l,ty.heading+g.close,T(l,'Operational observatory','工程运行观测'),T(l,'Observed workflow samples from public repositories','公开仓库的真实工作流样本'));let y=m.y+ty.number,b=m.b;
 const H=P.analytics.workflowHealth;
 const values=[[num(H.repositoriesObserved),'CI repositories','CI 仓库'],[num(H.completed),'Completed runs','已完成运行'],[num(H.successes),'Successful','成功'],[num(H.failures),'Failed','失败'],[num(Math.max(0,H.completed-H.successes-H.failures)),'Other outcomes','其他结果'],[H.successRate==null?'—':(100*H.successRate).toFixed(1)+'%','Success rate','成功率']];
 const mc=mobile?2:3,step=ty.number+ty.label+g.close+g.group;
 values.forEach(([v,en,zh],i)=>b+=sectionMetric(d,p+inner*(i%mc+.5)/mc,y+Math.floor(i/mc)*step,v,T(l,en,zh)));
 y+=Math.ceil(values.length/mc)*step-ty.number-g.group+Math.ceil(ty.label*.25)+g.close;
 return svg(w,Math.ceil(y),T(l,'Operational observatory','工程运行观测'),b);
}

const heading=(n,x,l,id)=>'<h2 align="center">'+picture('chapter-'+l+'-'+id,String(n).padStart(2,'0')+' · '+x).replace(/^<p align="center">\n/,'').replace(/\n<\/p>$/,'').replace(/\n\s*/g,'')+'</h2>';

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
const partitionShareKey=(r,v,theme)=>'partition-share-'+crypto.createHash('sha256').update(r.name+'\0'+v.path).digest('hex').slice(0,16)+'-'+theme+'.svg';
function partitionShareArt(r,tree,v,theme){
 const t=domainTheme(theme,'systems'),f=tree.files?v.files/tree.files:0,w=160,h=16;
 return svg(w,h,num(v.files)+' / '+num(tree.files),rect(1,3,w-2,h-6,t.line,.15,5)+rect(1,3,(w-2)*f,h-6,t.accent,.88,5));
}
function sourcePartitionGroup(r,tree,l){
 const t=(a,b)=>T(l,a,b);
 const rows=tree.groups.map(v=>{
  const name=v.path==='.'?t('Root files','根目录文件'):v.path,href=v.path==='.'?sourceTreeUrl(r):sourceTreeUrl(r)+'/'+v.path.split('/').map(encodeURIComponent).join('/');
  const share='<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+partitionShareKey(r,v,'dark')+'"><img src="./assets/atelier/'+partitionShareKey(r,v,'light')+'" width="112" alt=""></picture> &nbsp;'+(tree.files?100*v.files/tree.files:0).toFixed(1)+'%';
  return [nativeIcon(v.path==='.'?'file':'file-directory')+' &nbsp;'+anchor(name,href),num(v.files),num(v.bytes),share];
 });
 rows.push(['<strong>'+t('Total','合计')+'</strong>','<strong>'+num(tree.files)+'</strong>','<strong>'+num(tree.bytes)+'</strong>',tree.files?'100%':'0%']);
 return {heading:anchor(r.name,sourceTreeUrl(r))+' · '+esc(r.defaultBranch),icon:'file-directory',rows};
}
function structuralDetails(l){
 const t=(en,zh)=>T(l,en,zh),groups=R.filter(r=>graph.get(r.name)?.sourceTree).map(r=>sourcePartitionGroup(r,graph.get(r.name).sourceTree,l));
 return groups.length?details(t('Complete tracked-file partitions','完整源码分区'),nativeTable([{label:t('Repository / path','仓库／路径'),width:'42%'},{label:t('Files','文件数'),align:'right'},{label:t('Bytes','字节数'),align:'right'},{label:t('File share','文件占比'),align:'right'}],groups)):'';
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
 const m=measureText(d,l,ty.heading+g.close,T(l,'A structural view of knowledge','知识的结构化视角'),T(l,'An expanding conceptual manifold: structure → abstraction → realization','扩展的概念流形：数学结构 → 科学抽象 → 工程实现'));
 let y=m.y,b=m.b;
 const anchors=JSON.parse(await fs.readFile(path.join(A,'theory-anchors.json'),'utf8')),iw=inner,ih=iw*.86;
 b+=image(await png('theory',theme),p,y,iw,ih);
 for(const layer of layers){
  const positions=layer.terms.map((term,j)=>({term,pos:anchors['theory:'+layer.key+':'+j]}));
  for(const {term,pos} of positions){const x=p+iw*pos[0],yy=y+ih*pos[1]+ty.note*.92;b+=fitText(x,yy,term,ty.small,t.ink,iw*.225,{anchor:'middle',weight:550,halo:theme==='dark'?'#0d1117':'#ffffff'});}
  const ly=y+ih*Math.max(...positions.map(v=>v.pos[1]))+ty.note*2.05;
  b+=fitText(w/2,ly,layer.name,ty.note,t.accent,inner,{anchor:'middle',weight:650,halo:theme==='dark'?'#0d1117':'#ffffff'});
 }
 y+=ih+g.close;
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
   const left=p+Math.max(rail,(inner-names.length*size+rail)/2),top=y;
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
 [T(l,'Recognition','认可'),[[I.followers,'Followers','关注者'],[I.following,'Following','正在关注'],[D.achievements.length,'Achievements','成就类型']]]
 ];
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
 ['project','Repositories','代码仓库'],
 ['model','Models','模型'],
 ['dataset','Datasets','数据集'],
 ['space','Spaces','交互空间'],
 ['writing','Writing','技术与学术写作']
];
function workGroups(l){
 const byType=new Map();
 for(const v of P.works.items){if(!byType.has(v.kind))byType.set(v.kind,[]);byType.get(v.kind).push(v);}
 return workTypes.filter(([kind])=>byType.has(kind)).map(([kind,en,zh])=>({kind,label:T(l,en,zh),items:byType.get(kind)}));
}
const latestReleaseByRepo=new Map();
for(const v of D.releases){const old=latestReleaseByRepo.get(v.repo);if(!old||String(v.published_at)>String(old.published_at))latestReleaseByRepo.set(v.repo,v);}
const contributorByRepo=new Map(C.contributorPortfolio.projects.map(v=>[v.repository.toLowerCase(),v]));
const now=D.now;
const relatedWorkLinks=(v,l)=>{
 const t=(a,b)=>T(l,a,b),links=[];
 if(v.upstream){links.push({icon:'repo-forked',label:t('Forked from','派生自'),title:v.upstream.name,url:v.upstream.url});const c=contributorByRepo.get(v.upstream.name.toLowerCase());if(c?.lastPullRequestUrl)links.push({icon:'git-merge',label:t('Latest merged contribution','最近合并贡献'),title:'#'+c.lastPullRequestNumber+' · '+c.lastPullRequestTitle,url:c.lastPullRequestUrl});}
 if(v.kind==='project'){
  const release=latestReleaseByRepo.get(v.title);
  if(release)links.push({icon:'tag',label:t('Latest release','最新版本'),title:release.tag,url:release.url,meta:date(release.published_at)});
  if(v.homepage&&v.homepage!==v.url)links.push({icon:'file',label:t('Website / documentation','网站／文档'),title:v.homepage,url:v.homepage});
 }
 return links;
};
function publicationIntro(l){
 const count=P.works.items.filter(v=>v.kind==='publication').length,source=D.publicationSource||{status:'unknown',url:I.orcid?.url};
 if(count&&source.status==='available')return '';
 if(!source.url)return '';
 const msg=source.status==='unavailable'||source.status==='partial'?T(l,'Some publication sources could not be refreshed; previously observed records are retained.','部分论文数据源暂未刷新，保留上次公开记录。'):source.status==='available'?T(l,'No public works are currently listed in ORCID or Crossref.','ORCID 与 Crossref 当前没有公开成果记录。'):T(l,'Publications are synchronized from public scholarly records.','论文成果由公开学术记录同步。');
 const label=T(l,'View ORCID record','查看 ORCID 记录');
 return (count?'':'<h3 align="center">'+T(l,'Publications','论文与研究成果')+'</h3>\n\n')+centered('<sub>'+esc(msg)+' · '+anchor(label,source.url)+'</sub>');
}
// Independent framed artwork retains the original inline two-column gallery.
// Native action anchors are associated by resource name; never link an entire artwork.
const nativeArt=(key,alt,width)=>'<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+key+'-dark.svg"><img src="./assets/atelier/'+key+'-light.svg" width="'+width+'" alt="'+esc(alt)+'"></picture>';
const languageKey=language=>'language-dot-'+crypto.createHash('sha256').update(language).digest('hex').slice(0,16);
const resourceLanguages=[...new Set([...P.works.items,...C.contributorPortfolio.projects].map(v=>v.language).filter(Boolean))].sort();
const inlineIconLink=(icon,label,href)=>'<a href="'+esc(href)+'">'+nativeIcon(icon)+' '+esc(label)+'</a>';
const isRepo=v=>v.kind==='project'||v.kind==='contribution';
const isHubWork=v=>['model','dataset','space'].includes(v.kind);
const workCardStem=(l,v)=>'work-card-'+l+'-'+crypto.createHash('sha256').update(v.kind+'\0'+(v.url||v.title)).digest('hex').slice(0,16);
const workIcon=(kind,x,y,size,color)=>{
 const official={project:'repo',publication:'file',model:'package',star:'star',fork:'repo-forked'};
 if(official[kind])return octicon(official[kind],x,y,size,color);
 if(kind==='language')return dot(x+size/2,y+size/2,size*.32,color);
 const paths={project:'M2 2h16v18H2z M5 2v18 M8 15h7',publication:'M4 2h10l5 5v15H4z M14 2v5h5 M7 11h9 M7 15h9',dataset:'M2 5C2 0 22 0 22 5V19C22 24 2 24 2 19Z M2 5C2 10 22 10 22 5 M2 12C2 17 22 17 22 12',model:'M12 2L22 8V16L12 22 2 16V8Z M2 8L12 14 22 8 M12 14V22',space:'M2 3h20v18H2z M2 8h20 M7 5.5h1',writing:'M4 20l4-1 13-13-4-4L4 15z M15 4l4 4',star:'M12 2l3.1 6.6 7.2 1-5.2 5.2 1.2 7.2-6.3-3.4-6.3 3.4 1.2-7.2L1.7 9.6l7.2-1z',fork:'M6 8v4q0 4 6 4v3 M18 8v4q0 4-6 4 M6 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M12 17a3 3 0 1 0 0 6 3 3 0 0 0 0-6',download:'M12 2v13 M6 9l6 6 6-6 M3 17v5h18v-5',like:'M12 21 3 12C-2 5 7-1 12 6c5-7 14-1 9 6Z',license:'M12 2v19 M3 5h18 M3 5l-2 8h8z M21 5l-4 8h8z M7 22h10',language:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'};
 return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(size/24)+')" stroke="'+color+'" fill="'+(kind==='language'?color:'none')+'" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[kind]||paths.writing)+'"/></g>';
};
function workCardLayout(v,l,w=600){
 const available=w-50,hub=isHubWork(v),offset=hub?26:0;
 const title=split(v.title,(w-(v.kind==='project'?180:90))/28);
 let desc=String(v.description||'').replace(/\s+/g,' ').trim();
 if(desc.toLowerCase().startsWith(v.title.toLowerCase()))desc=desc.slice(v.title.length).replace(/^\s*[:—–-]\s*/,'').trim()||desc;
 let description=split(desc,available/23);

 const fields=[];
 const field=(icon,value)=>{if(value!==null&&value!==undefined&&value!=='')fields.push({icon,value:String(value)});};
 field('language',v.language);field('star',v.stars==null?null:num(v.stars));field('fork',v.forks==null?null:num(v.forks));
 field('download',v.downloads==null?null:num(v.downloads));field('like',v.likes==null?null:num(v.likes));
 field('license',v.license);for(const m of v.metadata||[])field('',m);
 if(v.kind==='project'&&now.building?.repository===v.title)field('',T(l,'Recently pushed','最近推送')+' · '+date(now.building.pushedAt));
 if(v.archived)field('',T(l,'Archived','已归档'));
 const rows=[];let row=[],x=0;
 for(const f of fields){const width=Math.min(available,Math.ceil(units(f.value)*20)+(f.icon?30:0)+22);if(row.length&&x+width>available){rows.push(row);row=[];x=0;}row.push({...f,x,width});x+=width;}
 if(row.length)rows.push(row);
 return {title,description,rows,h:offset+Math.max(170,45+title.length*35+description.length*31+rows.length*30+40)};
}
function workCardArt(v,l,theme,height,{framed=true,width=350,w=600}={}){
 const t=themes[theme],p=24,{link,border,muted,ink}=nativePalette[theme],hub=isHubWork(v),offset=hub?26:0,hubAccent=theme==='dark'?{model:'#e6b86c',dataset:'#bca6e8',space:'#80bbc8'}:{model:'#a16a19',dataset:'#8158af',space:'#267c8c'},linkColor=hub?ink:link;
 const a=workCardLayout(v,l,w);let b=framed?'<rect x="7" y="7" width="'+(w-14)+'" height="'+(height-14)+'" rx="10" fill="none" stroke="'+border+'" stroke-width="2"/>':'';
 if(hub){const type=workTypes.find(x=>x[0]===v.kind);b+=fitText(p,30,v.owner||P.works.hub.author,19,muted,w*.56,{weight:500})+text(w-p,30,T(l,type[1],type[2]),17,hubAccent[v.kind],{anchor:'end',weight:600});}
 b+=workIcon(v.kind==='contribution'?'project':v.kind,p,23+offset,26,hub?hubAccent[v.kind]:muted);
 if(v.kind==='project'){const label=v.repositoryClass==='forked'?T(l,'Fork','派生'):v.archived?T(l,'Archived','已归档'):T(l,'Public','公开'),bw=Math.ceil(units(label)*17+26);b+='<rect x="'+(w-p-bw)+'" y="22" width="'+bw+'" height="27" rx="13.5" stroke="'+border+'" stroke-width="1.5" fill="none"/>';b+=text(w-p-bw/2,41,label,17,muted,{anchor:'middle',weight:550});}
 b+=labelLines(a.title,p+38,45+offset,28,linkColor,35,{weight:650});
 let y=45+offset+(a.title.length-1)*35+35;
 b+=labelLines(a.description,p,y,23,muted,31);
 const metaY=height-30-(a.rows.length-1)*30;
 for(const [i,row] of a.rows.entries())for(const f of row){const x=p+f.x,yy=metaY+i*30;if(f.icon)b+=workIcon(f.icon,x,yy-19,20,f.icon==='language'?(D.visualModel.languageColorAuthority?.colors?.[v.language]||muted):muted);b+=fitText(x+(f.icon?27:0),yy,f.value,20,muted,f.width-(f.icon?32:8));}
 return svg(w,height,v.title,b).replace('width="'+w+'" height="'+height+'"','width="'+width+'" height="'+Math.round(height*width/w)+'"');
}

function resourceMarkup(v,l,links){
 const t=(en,zh)=>T(l,en,zh),repo=isRepo(v),hub=isHubWork(v);
 const glyph=v.kind==='publication'||v.kind==='writing'?'file':repo?(v.repositoryClass==='forked'?'repo-forked':'repo'):'package';
 const state=repo?(v.archived?t('Archived','已归档'):v.repositoryClass==='forked'?t('Fork','派生'):t('Public','公开')):hub?T(l,...workTypes.find(x=>x[0]===v.kind).slice(1)):'';
 const title=nativeIcon(glyph)+' &nbsp;<strong>'+anchor(v.title,v.url)+'</strong>'+(state?' &nbsp;<sub>'+esc(state)+'</sub>':'');
 const fields=[];
 if(v.language)fields.push(nativeArt(languageKey(v.language),'',12)+' '+esc(v.language));
 if(repo&&v.stars!=null)fields.push(inlineIconLink('star',num(v.stars)+' '+t('stars','星标'),v.url+'/stargazers'));
 if(repo&&v.forks!=null)fields.push(inlineIconLink('repo-forked',num(v.forks)+' '+t('forks','派生'),v.url+'/forks'));
 if(hub&&v.downloads!=null)fields.push(esc(num(v.downloads)+' '+t('downloads','下载')));
 if(hub&&v.likes!=null)fields.push(esc(num(v.likes)+' '+t('likes','点赞')));
 if(v.license)fields.push(esc(v.license));
 fields.push(...(v.metadata||[]).filter(Boolean).map(esc));
 if(v.kind==='project'&&now.building?.repository===v.title)fields.push(esc(t('Recently pushed','最近推送')+' · '+date(now.building.pushedAt)));
 if(v.date&& !repo)fields.push(esc(date(v.date)));
 const actions=repo?[inlineIconLink('star',t('Star on GitHub','前往 GitHub 加星'),v.url),inlineIconLink('repo-forked',t('Create fork','创建派生'),v.url+'/fork')]:[];
 const related=links.map(x=>nativeIcon(x.icon)+' &nbsp;'+esc(x.label)+' · '+anchor(x.title,x.url)+(x.meta?' &nbsp; · '+esc(x.meta):''));
 const description=String(v.description||'').replace(/\s+/g,' ').trim();
 const parts=['<p>'+title+'</p>',description?'<p>'+esc(description)+'</p>':'',fields.length?'<p>'+fields.join(' &nbsp; · &nbsp; ')+'</p>':'',related.length?'<p>'+related.join('<br>\n')+'</p>':'',actions.length?'<p>'+actions.join(' &nbsp; · &nbsp; ')+'</p>':''];
 return '<blockquote>\n'+parts.filter(Boolean).join('\n')+'\n</blockquote>';
}
const resourceSpan=v=>['publication','writing'].includes(v.kind)?'full':'half';
function resourceBatches(items){
 const columns=PROFILE_RESOURCE_GEOMETRY[resourceSpan(items[0])].columns,rows=[];
 for(let i=0;i<items.length;i+=columns)rows.push(items.slice(i,i+columns));
 return rows;
}
function resourcePreview(v,l){
 const spec=PROFILE_RESOURCE_GEOMETRY[resourceSpan(v)],key=workCardStem(l,v);
 const alt=[v.title,v.description,v.language,v.stars==null?'':num(v.stars)+' stars',v.forks==null?'':num(v.forks)+' forks',v.license,...(v.metadata||[])].filter(Boolean).join(' · ').replace(/\s+/g,' ').trim();
 return '<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+key+'-dark.svg"><img src="./assets/atelier/'+key+'-light.svg" width="'+spec.width+'" alt="'+esc(alt)+'"></picture>';
}
function resourceActionRail(v,l,links){
 const t=(en,zh)=>T(l,en,zh),parts=['<strong>'+anchor(v.title,v.url)+'</strong>'];
 if(isRepo(v)){
  if(v.stars!=null)parts.push(inlineIconLink('star',num(v.stars)+' '+t('stars','星标'),v.url+'/stargazers'));
  if(v.forks!=null)parts.push(inlineIconLink('repo-forked',num(v.forks)+' '+t('forks','派生'),v.url+'/forks'));
  parts.push(inlineIconLink('star',t('Star on GitHub','前往 GitHub 加星'),v.url),inlineIconLink('repo-forked',t('Create fork','创建派生'),v.url+'/fork'));
 }
 for(const x of links)parts.push(nativeIcon(x.icon)+' '+esc(x.label)+' · '+anchor(x.title,x.url)+(x.meta?' · '+esc(x.meta):''));
 return parts.join(' &nbsp; · &nbsp; ');
}
function resourceCollection(items,l,links){
 if(!items.length)return '';
 if(resourceSpan(items[0])==='full')return items.map(v=>resourceMarkup(v,l,links(v,l))).join('\n\n');
 return resourceBatches(items).map(batch=>centered(batch.map(v=>resourcePreview(v,l)).join(' '))+'\n\n'+centered(batch.map(v=>resourceActionRail(v,l,links(v,l))).join('<br>\n'))).join('\n\n');
}
function achievementGrid(){
 return centered(D.achievements.map(a=>'<a href="'+esc(a.url)+'"><img src="'+esc(a.imageUrl)+'" width="56" height="56" alt="'+esc(a.name+' ×'+(a.multiplier||1))+'" title="'+esc(a.name+(a.multiplier>1?' ×'+a.multiplier:''))+'"></a>').join(' &nbsp; '))+'\n\n'+centered(D.achievements.map(a=>anchor(a.name+(a.multiplier>1?' ×'+a.multiplier:''),a.url)).join(' &nbsp; · &nbsp; '));
}
function workCatalog(l){
 const t=(a,b)=>T(l,a,b),items=P.works.items,byKind=new Map();
 for(const v of items){if(!byKind.has(v.kind))byKind.set(v.kind,[]);byKind.get(v.kind).push(v);}
 const label=(name,count,href='')=>'<h4 align="center">'+(href?anchor(name,href):esc(name))+' <sub>· '+num(count)+'</sub></h4>';
 const rows=[];
 for(const kind of ['publication','writing']){
  const group=byKind.get(kind)||[];if(group.length){const type=workTypes.find(v=>v[0]===kind);rows.push('<h3 align="center">'+esc(t(type[1],type[2]))+'</h3>',resourceCollection(group,l,relatedWorkLinks));}
 }
 const repos=byKind.get('project')||[];
 if(repos.length){
  rows.push('<h3 align="center">'+nativeIcon('repo')+' &nbsp;'+t('Repositories','代码仓库')+' <sub>· '+num(repos.length)+'</sub></h3>');
  for(const [cls,en,zh] of [['original','Original repositories','原创仓库'],['forked','Forked repositories','派生仓库'],['infrastructure','Infrastructure','主页与基础设施']]){
   const group=repos.filter(v=>v.repositoryClass===cls);if(!group.length)continue;
   rows.push(label(t(en,zh),group.length),resourceCollection(group,l,relatedWorkLinks));
  }
 }
 if(P.works.hub.author){
  const author=P.works.hub.author,profile='https://huggingface.co/'+encodeURIComponent(author);
  rows.push('<h3 align="center">'+anchor('Hugging Face',profile)+'</h3>');
  const categories=[['model','Models','模型','models'],['dataset','Datasets','数据集','datasets'],['space','Spaces','交互空间','spaces']];
  rows.push(centered(categories.map(([kind,en,zh,endpoint])=>{const n=(byKind.get(kind)||[]).length,unavailable=P.works.hub.unavailable.includes(kind);return '<strong>'+anchor(t(en,zh)+' · '+(unavailable?'—':num(n)),'https://huggingface.co/'+endpoint+'?author='+encodeURIComponent(author))+'</strong>';}).join(' &nbsp; · &nbsp; ')));
  for(const [kind,en,zh,endpoint] of categories){const group=byKind.get(kind)||[];if(group.length)rows.push(label(t(en,zh),group.length,'https://huggingface.co/'+endpoint+'?author='+encodeURIComponent(author)),resourceCollection(group,l,relatedWorkLinks));}
 }
 return rows.join('\n\n');
}

const topologyNodes=P.projectGraph.nodes.filter(node=>node.references&&repoByName.has(node.id));
const healthRows=P.analytics.workflowHealth.byRepository;
const healthPanel=l=>healthRows.length?recordList(healthRows.map(v=>workflowRecord(v,l)),l,T(l,'Latest workflow runs by repository','各仓库最近工作流运行'),'clock'):'';
const contributorRows=C.contributorPortfolio.projects;
const contributorWork=(v,l)=>({kind:'contribution',title:v.repository,url:v.url,description:v.description||'',language:v.language,stars:v.stars,forks:v.forks,archived:v.archived,metadata:[num(v.mergedPullRequests)+' '+T(l,v.mergedPullRequests===1?'merged PR':'merged PRs','已合并 PR')]});
const contributorSource=new Map(contributorRows.map(v=>[v.repository.toLowerCase(),v]));
function contributorLinks(w,l){
 const v=contributorSource.get(w.title.toLowerCase()),links=[];
 if(v.lastPullRequestUrl)links.push({icon:'git-merge',label:T(l,'Latest merged contribution','最近合并贡献')+' · #'+v.lastPullRequestNumber,title:v.lastPullRequestTitle,url:v.lastPullRequestUrl,meta:date(v.lastMergedAt)});
 const n=D.now.contributing;
 if(n?.repository.toLowerCase()===w.title.toLowerCase()&&n.url!==v.lastPullRequestUrl){
  const state=String(n.state||'').toUpperCase(),merged=state==='MERGED';
  links.push({icon:merged?'git-merge':state==='OPEN'?'git-pull-request':'git-pull-request-closed',label:T(l,'Latest observed PR','最近观测 PR')+' · #'+n.number,title:n.title,url:n.url,meta:state==='OPEN'?T(l,'Open','开放中'):merged?T(l,'Merged','已合并'):state==='CLOSED'?T(l,'Closed','已关闭'):state});
 }
 return links;
}
function contributorPanel(l){
 const items=contributorRows.map(v=>contributorWork(v,l));
 const n=D.now.contributing;
 const unmatched=n&&!contributorSource.has(n.repository.toLowerCase())&&!prs.some(v=>v.url===n.url)?recordList([prRecord(n,l)],l,T(l,'Latest observed PR','最近观测 PR'),'git-pull-request'):'';
 return [items.length?'<h3 align="center">'+T(l,'Contributor portfolio','开源贡献作品集')+'</h3>\n\n'+resourceCollection(items,l,contributorLinks):'',unmatched].filter(Boolean).join('\n\n');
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
 const achievements=achievementGrid();
 const sections={
  works:[
   publicationIntro(l),workCatalog(l),
   P.works.hub.status==='partial'?'<p><sub>'+t('Some Hub resource types could not be retrieved in this snapshot.','本次快照中部分 Hub 资源类型暂未获取。')+' '+esc(P.works.hub.unavailable.join(', '))+'</sub></p>':'',
   picture('works-'+l,t('One collective geometry of public resources · open interactive view','全部公开资源的整体几何 · 打开交互视图'),I.blog?new URL('arcade.html?scene=works#spatial',I.blog).href:''),
   picture('source-composition-'+l,t('Exact source composition','精确源码构成')),
   '<h3 align="center">'+t('Engineering structure and dependencies','工程结构与依赖')+'</h3>',
   topologyNodes.length?details(t('Resolved static module-reference topology','静态模块引用拓扑'),topologyNodes.map((node,i)=>picture('source-topology-'+l+'-'+(i+1),node.id+' · '+t('Resolved static module-reference topology','静态模块引用拓扑'),sourceTreeUrl(repoByName.get(node.id)))).join('\n\n')):'',
   structuralDetails(l),detailPanel('manifests',l),
   details(t('Shared package declarations','共同声明包依赖'),picture('typed-relations-'+l,t('Shared package declarations','共同声明包依赖'))),
   releasePanel(l)
  ],
  contributions:[
   contributorPanel(l),
   picture('relations-'+l,t('External collaboration portfolio','外部协作贡献分布')),
   detailPanel('prs',l)
  ],
  impact:[
   picture('impact-'+l,t('Adoption and observed star history','采用规模与观测星标历史')),
   achievements?'<h3 align="center">'+t('Achievements','官方成就')+'</h3>':'',
   achievements,
   details(t('Independent impact dimensions','独立影响维度'),picture('impact-overview-'+l,t('Independent impact dimensions','独立影响维度'))),
   picture('health-'+l,t('Operational observatory','工程运行观测')),
   healthRows.length?'<h3 align="center">'+t('Workflow samples','工作流样本')+'</h3>':'',healthPanel(l)
  ],
  evolution:[
   picture('evolution-'+l,t('Three-dimensional contribution landscape and growing serpent · open interactive view','三维贡献景观与生长蛇体 · 打开交互视图'),I.blog?new URL('arcade.html#spatial',I.blog).href:''),
   details(t('Recorded structural evolution','已记录结构演化'),picture('history-overview-'+l,t('Observed structural evolution','观测结构演化'),I.blog?new URL('archive.html',I.blog).href:'')),
   detailPanel('events',l)
  ],
  about:[
   brand.about,
   picture('theory-'+l,t('Conceptual knowledge strata · open interactive view','概念知识层级 · 打开交互视图'),I.blog?new URL('arcade.html?scene=theory#spatial',I.blog).href:''),
   picture('knowledge-'+l,t('Research incidence matrix','研究主题关联矩阵')),
   detailPanel('knowledge',l)
  ]
 };
 return [
  brand.hero,languageRail(),brand.links,navRail(l),
  ...PROFILE_SECTIONS.flatMap((s,i)=>['<hr>',sectionAnchor(s.id),heading(i+1,s[l],l,s.id),...sections[s.id]]),
  '<p align="center"><a href="'+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml"><img src="'+I.profileUrl+'/'+I.login+'/actions/workflows/update-profile.yml/badge.svg?branch=main" height="22" alt="Profile updater"></a></p>',
  centered('<sub>'+anchor(t('Generated from public source data.','根据公开数据自动生成。'),'./profile-data.json')+'</sub>'),brand.footer
 ].filter(Boolean).join('\n\n')+'\n';
}

function panelFrame(content,theme,domain){
 const {accent,line,quiet}=domainTheme(theme,domain),[,ws,hs]=content.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/),w=Number(ws),h=Number(hs),r=Math.min(15,w*.018),q=r*2.2;
 const frame='<rect x="1.5" y="1.5" width="'+fmt(w-3)+'" height="'+fmt(h-3)+'" rx="'+r+'" fill="'+quiet+'" fill-opacity=".08" stroke="'+line+'" stroke-opacity=".38" stroke-width="1.5"/><path d="M'+fmt(q)+' 2.5H'+fmt(q*2.4)+' M'+fmt(w-q*2.4)+' '+fmt(h-2.5)+'H'+fmt(w-q)+'" fill="none" stroke="'+accent+'" stroke-opacity=".85" stroke-width="3" stroke-linecap="round"/>';
 return content.replace('</style>','</style>'+frame);
}
const savePanel=(name,content,theme,domain)=>save(name,panelFrame(content,theme,domain));
function chapterGlyph(id,t,x,y,r){
 const p=(a,b)=>[x+a*r,y+b*r],L=(a,b,c,d,op=.85)=>line(...p(a,b),...p(c,d),t.accent,1.6,op),C=(a,b,rad,op=1)=>dot(...p(a,b),rad*r,t.accent,op);
 let b='';
 if(id==='works'){
  for(const [a,z] of [[-.48,.1],[.48,.1],[0,-.50]]){
   const pts=[[a,z-.34],[a+.43,z-.10],[a,z+.15],[a-.43,z-.10],[a-.43,z+.41],[a,z+.66],[a+.43,z+.41]];
   for(const [u,v] of [[0,1],[1,2],[2,3],[3,0],[3,4],[4,5],[5,6],[6,1],[2,5]])b+=L(...pts[u],...pts[v]);
  }
 }else if(id==='contributions'){
  const pts=Array.from({length:6},(_,i)=>[.84*Math.cos(i*Math.PI/3),.84*Math.sin(i*Math.PI/3)]);
  for(const [i,v] of pts.entries()){b+=L(0,0,...v,.62)+L(...v,...pts[(i+1)%6],.30)+C(...v,.10);}
  b+=C(0,0,.15);
 }else if(id==='impact'){
  for(const radius of [.30,.58,.86])b+='<circle cx="'+x+'" cy="'+y+'" r="'+fmt(radius*r)+'" fill="none" stroke="'+t.accent+'" stroke-width="1.5" opacity="'+fmt(1-radius*.65)+'"/>';
  b+=L(-.70,.70,.70,-.70)+C(0,0,.13)+C(.57,-.57,.09);
 }else if(id==='evolution'){
  const pts=Array.from({length:48},(_,i)=>{const a=i/47*2*Math.PI;return [-.90+i/47*1.80,.42*Math.cos(a)-.20*i/47]});
  b+='<path d="M'+pts.map(v=>p(...v).map(fmt).join(' ')).join(' L')+'" fill="none" stroke="'+t.accent+'" stroke-width="2" stroke-linecap="round"/>';
  for(const i of [0,12,24,36,47])b+=C(...pts[i],.085);
 }else{
  for(const a of [0,60,120])b+='<ellipse cx="'+x+'" cy="'+y+'" rx="'+fmt(r*.92)+'" ry="'+fmt(r*.37)+'" transform="rotate('+a+' '+x+' '+y+')" fill="none" stroke="'+t.accent+'" stroke-width="1.5"/>';
  b+=C(0,0,.13);
 }
 return b;
}
function chapterArt(l,theme,mobile,section,index){
 const {w,p,t,ty,g}=design(theme,mobile,section.domain),h=mobile?126:120,cy=h/2,rad=mobile?34:36,x=p+rad;
 const captions={works:['Research artifacts · repositories · Hub resources','研究成果 · 代码仓库 · Hub 资源'],contributions:['Open-source collaboration · contributions','开源协作 · 贡献记录'],impact:['Adoption · recognition · operations','采用情况 · 认可 · 工程运行'],evolution:['Time · activity · structural growth','时间 · 活跃度 · 结构演化'],about:['Identity · mathematics · systems','身份 · 数学 · 系统']};
 let b='<defs><linearGradient id="chapter" x1="0" x2="1"><stop stop-color="'+t.accent+'" stop-opacity=".14"/><stop offset=".6" stop-color="'+t.quiet+'" stop-opacity=".09"/><stop offset="1" stop-color="'+t.accent+'" stop-opacity=".025"/></linearGradient></defs><rect x="1.5" y="1.5" width="'+(w-3)+'" height="'+(h-3)+'" rx="12" fill="url(#chapter)" stroke="'+t.line+'" stroke-opacity=".48" stroke-width="1.5"/>';
 b+=chapterGlyph(section.id,t,x,cy,rad)+line(x+rad+g.close,cy-19,x+rad+g.close,cy+19,t.line,1,.42);
 const left=x+rad+g.group;
 b+=fitText(left,cy-7,String(index+1).padStart(2,'0')+' · '+section[l],ty.title,t.ink,w-left-p-10,{weight:650});
 b+=fitText(left,cy+ty.note+g.fine,T(l,...captions[section.id]),ty.note,t.muted,w-left-p-10,{weight:500});
 b+=line(p,h-3,w-p,h-3,t.accent,2.5,.78);
 return svg(w,h,section[l],b);
}
const dataVisualPrimitives={svg,text,line,rect,dot,fitText,split,labelLines,measureText,sectionMetric,fmt,esc,num,T};
for(const theme of Object.keys(themes))for(const mobile of [false,true]){
 const suffix='-'+(mobile?'mobile':'desktop')+'-'+theme+'.svg';
 for(const locale of ['en','zh']){
  await save('hero-'+locale+suffix,hero(locale,mobile,theme));
  for(const [i,section] of PROFILE_SECTIONS.entries())await save('chapter-'+locale+'-'+section.id+suffix,chapterArt(locale,theme,mobile,section,i));
  await save('identity-meaning-'+locale+suffix,identityMeaning(locale,theme,mobile));
  await savePanel('theory-'+locale+suffix,await theoryAtlas(locale,theme,mobile),theme,'knowledge');
  for(const [i,node] of topologyNodes.entries())await savePanel('source-topology-'+locale+'-'+(i+1)+suffix,sourceReferencePanel(locale,theme,mobile,node),theme,'systems');
  await savePanel('history-overview-'+locale+suffix,historyOverview(locale,theme,mobile),theme,'evolution');
  await savePanel('impact-overview-'+locale+suffix,impactOverview(locale,theme,mobile),theme,'impact');
  await savePanel('typed-relations-'+locale+suffix,typedRelations(locale,theme,mobile),theme,'relations');
  await savePanel('knowledge-'+locale+suffix,renderDataPanel('knowledge',D,locale,theme,mobile,design(theme,mobile,'knowledge'),dataVisualPrimitives),theme,'knowledge');
  await savePanel('relations-'+locale+suffix,renderDataPanel('collaboration',D,locale,theme,mobile,design(theme,mobile,'relations'),dataVisualPrimitives),theme,'relations');
  await savePanel('evolution-'+locale+suffix,renderDataPanel('evolution',D,locale,theme,mobile,design(theme,mobile,'evolution'),dataVisualPrimitives),theme,'evolution');
  await savePanel('impact-'+locale+suffix,await impact(locale,theme,mobile),theme,'impact');
  await savePanel('source-composition-'+locale+suffix,await sourceCompositionArt(locale,theme,mobile),theme,'systems');
  await savePanel('works-'+locale+suffix,await worksArt(locale,theme,mobile),theme,'systems');


  await save('footer-'+locale+suffix,footer(locale,theme,mobile));
  await savePanel('health-'+locale+suffix,healthArt(locale,theme,mobile),theme,'health');
  for(const id of detailIds){const pages=detailPages(id);for(const [i,rows] of pages.entries())await savePanel(detailStem(id,locale,i)+suffix,detailArt(id,rows,locale,theme,mobile),theme,id==='knowledge'?'knowledge':'systems');}
 }
}
for(const theme of Object.keys(themes)){
 for(const l of ['en','zh']){
  const groups=workGroups(l).flatMap(g=>g.kind==='project'?grouped(g.items,v=>v.repositoryClass).map(([,items])=>items):[g.items]);
  groups.push(contributorRows.map(v=>contributorWork(v,l)));
  for(const items of groups.filter(items=>items.length&&resourceSpan(items[0])==='half')){
   const spec=PROFILE_RESOURCE_GEOMETRY.half;
   for(const batch of resourceBatches(items)){
    const height=Math.max(...batch.map(v=>workCardLayout(v,l,spec.viewBox).h));
    for(const v of batch)await save(workCardStem(l,v)+'-'+theme+'.svg',workCardArt(v,l,theme,height,{framed:true,w:spec.viewBox,width:spec.width}));
   }
  }
 }
 for(const language of resourceLanguages){
  const color=D.visualModel.languageColorAuthority?.colors?.[language]||nativePalette[theme].muted;
  await save(languageKey(language)+'-'+theme+'.svg',svg(16,16,language,dot(8,8,5.5,color)));
 }
 for(const name of Object.keys(octicons))await save(nativeIconName(name,theme),nativeIconArt(name,theme));
 for(const r of R){const tree=graph.get(r.name)?.sourceTree;if(tree)for(const v of tree.groups)await save(partitionShareKey(r,v,theme),partitionShareArt(r,tree,v,theme));}

 for(const v of uniqueLinks)await save(linkKey(v)+'-'+theme+'.svg',linkBadge(v,theme));
 for(const l of ['en','zh'])for(const s of PROFILE_SECTIONS)await save(navKey(l,s.id)+'-'+theme+'.svg',navigationBadge(l,s.id,s[l],theme));
 await save(navKey('en','english')+'-'+theme+'.svg',navigationBadge('en','english','English',theme));
 await save(navKey('zh','chinese')+'-'+theme+'.svg',navigationBadge('zh','chinese','中文',theme));
}
const spatial=contributionScene(D.contributions.current.days,D.contributions.current.from,false);
await write(path.join(ROOT,'data','profile','contribution-scene.json'),JSON.stringify({snapshotHash:D.snapshotHash,...spatial,route:spatial.route.map(v=>({index:v.index,pathIndex:v.pathIndex}))})+'\n');
const brands=Object.fromEntries(['en','zh'].map(l=>[l,sharedBrand(l)]));
await write(path.join(ROOT,'data','profile','brand.json'),JSON.stringify(brands,null,2)+'\n');
for(const locale of ['en','zh'])await write(path.join(ROOT,locale==='en'?'README.md':'README.zh-CN.md'),readme(locale,brands[locale]));
await writeProfileVisualInventory(ROOT);
for(const file of await fs.readdir(A))if(file.endsWith('.svg')&&!generated.has(file))await fs.unlink(path.join(A,file));
console.log(JSON.stringify({snapshot:D.snapshotHash,chapters:PROFILE_SECTIONS.length,projects:R.length,signals:signals.length,collaborations:C.repositories.length,generated:generated.size}));
