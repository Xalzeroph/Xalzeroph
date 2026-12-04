import crypto from 'node:crypto';
import {resolveEditorialBrand,socialBrand} from './profile-brand-icons.mjs';
import {PROFILE_SECTIONS} from './profile-sections.mjs';
import {esc,T,fmt,themes,domainTheme,serif,typography,script,text,line,svg,units,split,design,dot,rect,fitText,labelLines,surfaceFrame} from './profile-render-primitives.mjs';
import {picture,centered,railMarkup,details} from './profile-render-markup.mjs';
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
function heroWave(w,h,offset=0){
 return 'M0 '+fmt(18+offset)+' C'+fmt(w*.15)+' '+fmt(-4+offset)+' '+fmt(w*.30)+' '+fmt(34+offset)+' '+fmt(w*.49)+' '+fmt(17+offset)+' S'+fmt(w*.83)+' '+fmt(4+offset)+' '+w+' '+fmt(19+offset)+' L'+w+' '+fmt(h-35-offset)+' C'+fmt(w*.83)+' '+fmt(h-7-offset)+' '+fmt(w*.66)+' '+fmt(h-54-offset)+' '+fmt(w*.49)+' '+fmt(h-27-offset)+' S'+fmt(w*.16)+' '+fmt(h-9-offset)+' 0 '+fmt(h-35-offset)+' Z';
}
function heroContour(w,h,offset,attrs=''){
 const states=[0,2.5,-2.5,0].map(v=>heroWave(w,h,offset+v));
 return '<path d="'+states[0]+'"'+attrs+'><animate attributeName="d" values="'+states.join(';')+'" keyTimes="0;.33;.66;1" calcMode="spline" keySplines=".2 0 .2 1;.2 0 .2 1;.2 0 .2 1" dur="29s" repeatCount="indefinite"/></path>';
}
function heroHorizon(w,h,theme){
 const palette=theme==='dark'?['#182332','#293e56','#3b5978']:['#e5ebf2','#b9c9db','#829fbd'];
 return '<g data-hero-horizon="paired-complementary-contours"><rect width="'+w+'" height="'+h+'" fill="'+palette[0]+'"/>'+heroContour(w,h,-10,' fill="'+palette[1]+'"')+heroContour(w,h,-5,' fill="'+palette[2]+'"')+'</g>';
}
function heroMeteors(templates,w,h){
 const fraction=x=>x-Math.floor(x), scale=w/1200, count=templates.length*(w/h>1.5?4:3);
 const tracks=Array.from({length:count},(_,i)=>{
  const sample=k=>fraction((i+.5)*k);
  const dx=w*(.13+.10*sample(.754877666)),slope=.27+.16*sample(.569840296),dy=dx*slope;
  const x=w*(.025+.72*sample(.618033989)),y=h*.065+(h*.81-dy)*sample(.414213562);
  const period=8.4+3.6*sample(.732050808),phase=period*(i+.5)/count;
  const time=fmt(period)+'s',begin='-'+fmt(phase)+'s',original=templates[i%templates.length];
  const tail=Number(original.match(/x2="-([\d.]+)"/)[1])*scale;
  return original.replace(/transform="translate\([^"]+\)" data-meteor="\d+"/,'transform="translate('+fmt(x)+' '+fmt(y)+')" data-meteor="'+i+'"')
   .replace(/x2="-?[\d.]+" y2="-?[\d.]+"/,'x2="'+fmt(-tail)+'" y2="'+fmt(-tail*slope)+'"')
   .replace('opacity=".82"','opacity=".72"')
   .replace('values="0;0;.94;.64;0;0" keyTimes="0;.06;.10;.20;.30;1"','values="0;0;.82;.62;0;0" keyTimes="0;.035;.12;.72;.90;1"')
   .replace(/values="0 0;0 0;[\d.]+ [\d.]+;[\d.]+ [\d.]+" keyTimes="0;.08;.28;1"/,'values="0 0;0 0;'+fmt(dx)+' '+fmt(dy)+';'+fmt(dx)+' '+fmt(dy)+'" keyTimes="0;.035;.90;1"')
   .replace(/dur="[\d.]+s"/g,'dur="'+time+'"').replace(/begin="-?[\d.]+s"/g,'begin="'+begin+'"');
 });
 return '<g data-hero-meteor-shower="viewport-adapted" data-meteor-count="'+count+'">'+tracks.join('')+'</g>';
}
// The astronomical cover intentionally retains its original cool spectrum.
// Other domains use their own accents on neutral surfaces.

export function createBrandRenderer(model,astronomy,icons){
 const {I}=model,{octicon}=icons;
 const old=topLevel(astronomy);
const cosmicDefs=old.find(x=>x.startsWith('<defs'))||'<defs/>';
const cosmic=old.filter(x=>/^<g\b[^>]*data-(?:volumetric-nebula|nebula-support-field|animated-starfield|cosmic-dust|nebula-layer|deep-field-motion|prominent-field-motion)=/.test(x)).join('');
const meteors=old.filter(x=>/^<g\b[^>]*data-meteor=/.test(x));
const hole=old.find(x=>/^<g\b[^>]*data-black-hole-core=/.test(x))||'';
function hero(locale,mobile,theme){
 const w=mobile?680:1200,h=mobile?620:522,cy=mobile?448:330;
 const mask='<defs><clipPath id="atelierMask">'+heroContour(w,h,0)+'</clipPath><radialGradient id="atelierSky"><stop stop-color="#192E47"/><stop offset=".66" stop-color="#0C1421"/><stop offset="1" stop-color="#05080E"/></radialGradient><radialGradient id="atelierStar"><stop stop-color="white"/><stop offset=".26" stop-color="#C1DEF5"/><stop offset="1" stop-color="#7194B6" stop-opacity="0"/></radialGradient><linearGradient id="atelierFlow"><stop stop-color="#91B8DE"/><stop offset=".48" stop-color="#DFE9F7"/><stop offset="1" stop-color="#8EC5D9"/></linearGradient><linearGradient id="atelierTitle"><stop stop-color="#FFFFFF"/><stop offset=".48" stop-color="#DCEAF8"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient><radialGradient id="atelierTypeVeil"><stop stop-color="#070C14" stop-opacity=".9"/><stop offset="1" stop-color="#070C14" stop-opacity="0"/></radialGradient></defs>';
 let b=cosmicDefs+mask+heroHorizon(w,h,theme)+'<g clip-path="url(#atelierMask)"><rect width="'+w+'" height="'+h+'" fill="url(#atelierSky)"/><svg x="0" y="0" width="'+w+'" height="'+h+'" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice" opacity=".92">'+cosmic+'</svg>'+heroMeteors(meteors,w,h);
 // Restore the old, mature lensed disk, now behind the natural embedding.
 const sc=mobile?.46:.58, hx=w*.18-840*sc,hy=cy-250*sc;
 b+='<g transform="translate('+fmt(hx)+' '+fmt(hy)+') scale('+sc+')" opacity=".83">'+hole+'</g>';
 b+=growth(w,h,mobile);
 b+='<ellipse cx="'+w/2+'" cy="'+(mobile?158:118)+'" rx="'+(w*.48)+'" ry="'+(mobile?180:128)+'" fill="url(#atelierTypeVeil)"/>';
 const ty=typography(mobile),nameSize=mobile?100:128,nameY=mobile?160:145,nameWidth=mobile?568:786;
 b+=text(w/2,mobile?62:46,'RESEARCH & ENGINEERING',ty.small,'#AFC2D8',{anchor:'middle',weight:500,spacing:3.8});
 b+=text(w/2,nameY,I.login,nameSize,'url(#atelierTitle)',{anchor:'middle',family:script,italic:true,length:nameWidth,weight:500});
 b+='<path d="M'+fmt(w*.19)+' '+fmt(nameY+20)+' Q'+w/2+' '+fmt(nameY+50)+' '+fmt(w*.82)+' '+fmt(nameY+9)+'" fill="none" stroke="#A9C7E3" stroke-width="1.2" opacity=".62"/>';
 b+=text(w/2,nameY+(mobile?72:59),I.bio||'Finding structure. Building systems.',ty.body,'#E2EAF3',{anchor:'middle',family:serif});
 b+=text(w/2,nameY+(mobile?109:89),String(I.name||'').toUpperCase(),ty.small,'#91A8C1',{anchor:'middle',spacing:3});
 const captions=[T(locale,'NATURE','自然'),T(locale,'STRUCTURE','结构'),T(locale,'ENGINEERING','工程')];
 for(let i=0;i<3;i++)b+=text(w*[.18,.5,.82][i],cy+(mobile?105:108),captions[i],ty.label,'#C0D2E5',{anchor:'middle',spacing:2});
 b+='</g>';
 return svg(w,h,'Mathematical structure, natural realization and engineered realization',b);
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
function identityRail(){
 return railMarkup(uniqueLinks,v=>'<a href="'+esc(v.url)+'"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+linkKey(v)+'-dark.svg"><img src="./assets/atelier/'+linkKey(v)+'-light.svg" height="34" align="absmiddle" alt="'+esc(v.label)+'"></picture></a>');
}

function footer(l,theme,mobile){
 const w=mobile?680:1200,h=mobile?104:88,t=themes[theme],ty=typography(mobile);
 let b='';
 for(let i=0;i<3;i++){const y=18+i*5;b+='<path d="M0 '+y+' C'+fmt(w*.2)+' '+(y-19)+' '+fmt(w*.33)+' '+(y+21)+' '+fmt(w*.5)+' '+y+' S'+fmt(w*.84)+' '+(y-13)+' '+w+' '+(y+4)+'" fill="none" stroke="'+t.line+'" stroke-width="'+(i===0?1.2:.65)+'" opacity="'+(.62-i*.16)+'"/>'}
 b+=text(w/2,h-12,T(l,'From the unknown, through zero, toward infinity.','从未知，经零，走向无穷。'),ty.note,t.muted,{anchor:'middle',italic:true});
 return svg(w,h,T(l,'Identity','身份'),b);
}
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
 const k=navKey(l,id);return '<a href="'+esc(href)+'"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/'+k+'-dark.svg"><img src="./assets/atelier/'+k+'-light.svg" height="29" align="absmiddle" alt="'+esc(label)+'"></picture></a>';
}
const languageRail=()=>'<p align="center">'+navigationPicture('en','english','English','./README.md')+' &nbsp; '+navigationPicture('zh','chinese','中文','./README.zh-CN.md')+'</p>';
const navRail=l=>railMarkup(PROFILE_SECTIONS,v=>navigationPicture(l,v.id,v[l],'#'+v.id));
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
function sharedBrand(l){
 const t=(a,b)=>T(l,a,b);
 const nameMeaning=t('**X** stands for the unknown. **ZERO** and **ALEPH** share the letter E, recalling ℵ₀, the cardinality of the natural numbers. In Borges’ story, the Aleph is a point that contains every other point. From the unknown, through zero, toward infinity.','**X** 代表未知量。**ZERO** 与 **ALEPH** 共享字母 E，呼应自然数集合的基数 ℵ₀。博尔赫斯笔下的阿莱夫是包含其他所有点的一点。从未知，经零，走向无穷。');
 return {hero:picture('hero-'+l,I.login+' — '+I.bio),links:identityRail(),
 about:[
 centered(t('Mathematical structures provide a common language for nature and engineering. Science discovers and describes these structures; engineering uses them to design and build systems.','数学结构是认识自然与构建工程系统的共同语言。科学发现并描述结构，工程运用结构来设计和构建系统。')),
 [I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).length?centered('<sub>'+[I.location,I.company,I.hireable?t('Open to work','开放合作'):null].filter(Boolean).map(esc).join(' · ')+'</sub>'):'',
 details(t('X / ZERO / ALEPH','X / ZERO / ALEPH'),picture('identity-meaning-'+l,t('X / ZERO / ALEPH','X / ZERO / ALEPH'))+'\n\n'+centered(esc(nameMeaning).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>'))),
 centered('<img src="./assets/profile-maodie-pixel.svg" width="100%" alt="'+t('Animated desk pet','动态桌宠')+'">')
 ].filter(Boolean).join('\n\n'),footer:picture('footer-'+l,t('From the unknown, through zero, toward infinity.','从未知，经零，走向无穷。'))};
}
// The chapter marks use recognizable editorial subjects rather than arbitrary
// ornaments. They are illustrative symbols, not quantitative charts.
function chapterGlyph(id,t,x,y,r){
 const P=(a,b)=>[x+a*r,y+b*r], L=(a,b,c,d,op=.85)=>line(...P(a,b),...P(c,d),t.accent,1.9,op);
 const C=(a,b,rad,ink=t.accent,op=1)=>dot(...P(a,b),rad*r,ink,op);
 const B=(a,b,w,h,ink,opacity=.1,round=.1)=>rect(...P(a,b),w*r,h*r,ink,opacity,round*r);
 const pathMark=(d,fill='none',opacity=1)=>'<path d="'+d+'" transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(r)+')" fill="'+fill+'" stroke="'+t.accent+'" stroke-width="'+fmt(1.8/r)+'" stroke-linecap="round" stroke-linejoin="round" opacity="'+opacity+'"/>';
 const O=(name,a,b,size,ink=t.accent)=>octicon(name,...P(a,b),size*r,ink);
 let b='';
 if(id==='works'){
  // A repository/book, a folded paper and a package: the actual Works categories.
  b+=B(-.98,-.64,.9,1.3,t.accent,.11,.11)+O('repo',-.92,-.51,.78);
  b+=pathMark('M-.12 -.94H.46L.79 -.61V.31H-.12Z',t.quiet,.94)+pathMark('M.46 -.94V-.61H.79');
  b+=L(.04,-.34,.59,-.34)+L(.04,-.12,.59,-.12,.64)+L(.04,.10,.39,.10,.55);
  b+=B(.23,.23,.77,.75,t.alt,.15,.12)+O('package',.29,.29,.65,t.alt);
 }else if(id==='contributions'){
  // A Git branch rejoins its upstream; colored nodes indicate collaboration.
  b+=pathMark('M-.72 .88V-.88 M-.72 .53C-.72 .14 .56 .19 .56 -.25V-.65 M-.72 -.25C-.72 -.02 .56 -.03 .56 -.42', 'none',.9);
  for(const [a,z] of [[-.72,.82],[-.72,-.78],[-.72,.05],[.56,-.58]]){b+=C(a,z,.17,t.quiet)+C(a,z,.09,t.accent);}
  b+=B(.10,.37,.9,.65,t.alt,.10,.11)+O('git-merge',.23,.39,.60,t.alt);
 }else if(id==='impact'){
  // Adoption bars and an explicit star distinguish recognition from activity.
  b+=L(-.92,.81,.92,.81,.65)+L(-.92,.81,-.92,-.65,.45);
  for(const [i,h] of [.43,.75,1.20].entries()){
   const a=-.72+i*.50;b+=B(a,.78-h,.32,h,i===2?t.accent:t.alt,.30+i*.18,.055);
   b+=L(a,.78-h,a+.32,.78-h,.85);
  }
  b+=O('star',.34,-.95,.62);
 }else if(id==='evolution'){
  // Contribution calendar cells with a chronological path and activity peaks.
  const cells=[[0,0,1,0,0],[1,2,0,1,0],[0,1,2,2,1],[1,0,1,2,3]];
  for(let j=0;j<cells.length;j++)for(let i=0;i<cells[j].length;i++)b+=B(-.97+i*.38,-.83+j*.37,.29,.29,t.accent,.08+cells[j][i]*.19,.045);
  b+=pathMark('M-.90 .84L-.51 .60L-.13 .72L.25 .29L.63 -.08L.94 -.57');
  for(const [a,z] of [[-.90,.84],[-.13,.72],[.25,.29],[.94,-.57]])b+=C(a,z,.065,t.accent);
  b+=L(.94,-.57,.64,-.57)+L(.94,-.57,.94,-.27);
 }else if(id==='about'){
  // Mathematical foundations, knowledge strata, and the X / ZERO / ALEPH identity.
  for(const [i,z] of [.56,.10,-.36].entries()){
   const a=.80-i*.19;
   b+=pathMark('M0 '+(z-.28)+'L'+a+' '+z+'L0 '+(z+.28)+'L-'+a+' '+z+'Z',i===2?t.accent:t.quiet,.72);
  }
  b+=text(x,y-r*.65,'ℵ',r*.72,t.accent,{anchor:'middle',weight:600});
  b+=L(0,-.32,0,.84,.5);
 }
 return b;
}
function chapterArt(l,theme,mobile,section,index){
 const {w,p,t,ty,g}=design(theme,mobile,section.domain);
 const captions={works:['Papers · repositories · models · datasets','论文 · 仓库 · 模型 · 数据集'],contributions:['Open-source projects · pull requests','开源项目 · PR'],impact:['Stars · achievements · workflows','星标 · 成就 · 工作流'],evolution:['Activity · releases · milestones','贡献 · 版本 · 里程碑'],about:['Name · mathematics · research interests','姓名 · 数学 · 研究方向']};
 const h=mobile?166:150,cy=h/2,r=mobile?40:46,x=w-p-r-8;
 const title=section[l],caption=T(l,...captions[section.id]),number=String(index+1).padStart(2,'0');
 const titleSize=ty.title+Math.round(ty.title*.12),left=p+Math.round(ty.number*1.52),available=x-r-left-g.group;
 const titleY=cy-Math.round(ty.note*.36),captionRows=split(caption,available/ty.note);
 const captionY=titleY+ty.note+g.close;
 let b=surfaceFrame(w,h,t,'chapter');
 // A restrained orbital register frames the existing semantic glyph.
 const ring=r+g.fine,ring2=ring+g.fine;
 b+='<g aria-hidden="true" fill="none" stroke-linecap="round"><circle cx="'+fmt(x)+'" cy="'+fmt(cy)+'" r="'+fmt(ring)+'" stroke="'+t.accent+'" stroke-opacity=".14" stroke-width=".9"/><path d="M'+fmt(x-ring2)+' '+fmt(cy)+' A'+fmt(ring2)+' '+fmt(ring2)+' 0 0 1 '+fmt(x)+' '+fmt(cy-ring2)+' M'+fmt(x+ring2)+' '+fmt(cy)+' A'+fmt(ring2)+' '+fmt(ring2)+' 0 0 1 '+fmt(x)+' '+fmt(cy+ring2)+'" stroke="'+t.alt+'" stroke-opacity=".45" stroke-width="1.1"/></g>';
 b+=dot(x+ring,cy,2,t.accent,.70)+dot(x-ring,cy,1.5,t.alt,.55);
 b+=text(p,titleY,number,ty.number,t.accent,{weight:500,spacing:.5});
 b+=line(left-g.close,titleY-titleSize*.77,left-g.close,captionY+(captionRows.length-1)*g.noteLead,t.line,1,.35);
 b+=fitText(left,titleY,title,titleSize,t.ink,available,{weight:650});
 b+=labelLines(captionRows,left,captionY,ty.note,t.muted,g.noteLead,{weight:400});
 b+=chapterGlyph(section.id,t,x,cy,r);
 // No redundant bottom rule: the perimeter already defines the section.
 return svg(w,h,number+' · '+title,b);
}
return {hero,uniqueLinks,linkKey,linkBadge,footer,navKey,navigationBadge,languageRail,navRail,identityMeaning,sharedBrand,chapterArt};
}
