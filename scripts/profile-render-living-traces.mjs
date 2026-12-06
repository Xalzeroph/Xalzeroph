import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {PROFILE_TYPOGRAPHY} from './profile-visual-contracts.mjs';
import {resourceGlyph,resourceGlyphDefs} from './profile-trace-resources.mjs';
import {readFileSync} from 'node:fs';
import {hash} from './profile-platform-utils.mjs';
import {traceEntries,traceBands} from './profile-render-traces-native.mjs';
import {design,text,svg,line,rect,fitText,image,split,units,labelLines,fmt,dot} from './profile-render-primitives.mjs';
import {giftKinds} from './profile-living-traces.mjs';
export function observatoryArt(theme,summary,observations){
 const d=design(theme,false,'identity'),{w,p,t,ty,g,inner}=d;
 const views=['desktop','mobile'].map(v=>observations[['README.md',v,theme].join('|')]);
 const total=summary.reactionCount+summary.commentReactions;
 const real=[['Visitors · 访客',summary.visitors],['Comments · 留言',summary.comments],['Reactions · 表情',total],['Owner replies · 作者回复',summary.ownerReplies]];
 const cell=inner/real.length;
 let y=p+ty.title,b=text(p,y,'Colony Observatory · 群落观测',ty.title,t.ink,{weight:650});
 y+=g.noteLead;b+=text(p,y,'Public GitHub interactions · 真实公开互动',ty.note,t.muted);
 y+=g.section+ty.number;
 for(const [i,[label,value]] of real.entries()){
  const x=p+i*cell;
  b+=text(x,y,String(value),ty.number,t.ink,{weight:650})+fitText(x,y+g.labelLead,label,ty.note,t.muted,cell-g.group);
 }
 y+=g.labelLead+g.section;b+=line(p,y,w-p,y,t.line,1,.4);
 y+=g.headingLead;b+=text(p,y,'Published simulation · 已发布模拟',ty.heading,t.ink,{weight:650});
 y+=g.headingLead;
 const labelW=inner*.37,cellW=(inner-labelW)/2;
 b+=text(p+labelW+cellW/2,y,'Desktop · 桌面',ty.label,t.muted,{anchor:'middle'})+text(p+labelW+cellW*1.5,y,'Mobile · 移动',ty.label,t.muted,{anchor:'middle'});
 const metrics=[['Population · 种群','population'],['Habitat coverage · 空间覆盖','coverage'],['Movement share · 移动占比','moving'],['Encounters · 相遇','encounters'],['Resource actions · 资源行为','resourceActions'],['Remaining food · 剩余食物','foodStock']];
 for(const [label,key] of metrics){
  y+=g.bodyLead;
  b+=fitText(p,y,label,ty.label,t.ink,labelW-g.group);
  for(const [i,v] of views.entries()){
   const x=p+labelW+i*cellW,value=v?.[key]??'—',percent=typeof value==='string'&&value.endsWith('%')?Number.parseFloat(value)/100:null;
   if(percent!==null){const bw=cellW-g.group-ty.label*3.2;b+=rect(x+g.inline,y-ty.label*.64,bw,ty.label*.45,t.quiet,1,3)+rect(x+g.inline,y-ty.label*.64,bw*percent,ty.label*.45,i?t.alt:t.accent,.9,3)+text(x+cellW-g.group/2,y,value,ty.note,t.ink,{anchor:'end'});}
   else b+=text(x+cellW/2,y,String(value),ty.label,t.ink,{anchor:'middle',weight:600});
  }
 }
 y+=g.section;b+=line(p,y,w-p,y,t.line,1,.4);y+=g.headingLead;
 b+=text(p,y,'Visitor gifts · 访客赠礼',ty.heading,t.ink,{weight:650});
 const gifts=giftKinds.filter(c=>summary.inventory[c[0]]);
 if(gifts.length){
  for(const [kind,emoji,name] of gifts){y+=g.labelLead+g.inline;const r=summary.inventory[kind];b+=text(p,y,name,ty.label,t.ink)+text(w-p,y,r.count+' records · '+r.visitors+' donors',ty.note,t.muted,{anchor:'end'});}
 }else{y+=g.labelLead;b+=text(p,y,'No gifts yet · 暂无礼物',ty.note,t.muted);}
 y+=g.section+ty.note;
 b+=text(p,y,'Public interactions are real; one shared colony is projected into local simulated trajectories.',ty.note,t.muted);
 return svg(w,y+g.group,'Colony Observatory · 群落观测',b);
}

const portrait=readFileSync(new URL('../assets/naiwa/living-traces-original.webp',import.meta.url));
const portraitGeometry=JSON.parse(readFileSync(new URL('../assets/naiwa/living-traces-original.json',import.meta.url),'utf8'));
const portraitRaster=JSON.parse(readFileSync(new URL('../assets/naiwa/appearance.json',import.meta.url),'utf8')).raster;
export const portraitInput=hash(portrait.toString('base64')+JSON.stringify([portraitGeometry,portraitRaster.devicePixelRatio]));
const portraitUri='data:image/webp;base64,'+portrait.toString('base64'),portraitCache=new Map();
const runEncoder=promisify(execFile);
function portraitDelivery(mobile,layout){
 const p=layout.portrait,ratio=PROFILE_TYPOGRAPHY.renderedWidth[mobile?'mobile':'desktop']/layout.d.w*portraitRaster.devicePixelRatio;
 const width=Math.max(1,Math.min(portraitGeometry.width,Math.ceil(p.w*ratio))),height=Math.max(1,Math.min(portraitGeometry.height,Math.ceil(p.h*ratio))),key=width+'x'+height;
 if(!portraitCache.has(key))portraitCache.set(key,runEncoder(process.env.PROFILE_PYTHON||'python',[
  '-c','from PIL import Image; import sys,io,base64; im=Image.open(sys.argv[1]).convert("RGBA"); im.thumbnail((int(sys.argv[2]),int(sys.argv[3])),Image.Resampling.LANCZOS); b=io.BytesIO(); im.save(b,"WEBP",lossless=True,method=6,exact=True); print(base64.b64encode(b.getvalue()).decode("ascii"))',
  fileURLToPath(new URL('../assets/naiwa/living-traces-original.webp',import.meta.url)),String(width),String(height)
 ],{maxBuffer:Math.max(1024*1024,portraitUri.length*2)}).then(({stdout})=>{
  const uri='data:image/webp;base64,'+stdout.trim();
  return uri.length<portraitUri.length?uri:portraitUri;
 }));
 return portraitCache.get(key);
}
const avatars=new Map();
async function avatarFor(actor){
 if(!actor)return null;
 if(!avatars.has(actor))avatars.set(actor,(async()=>{
  try{
   const r=await fetch('https://avatars.githubusercontent.com/u/'+actor+'?s=64&v=4',{signal:AbortSignal.timeout(8000)});
   const type=r.headers.get('content-type')?.split(';')[0];
   if(!r.ok||!['image/png','image/jpeg','image/webp','image/gif'].includes(type))return null;
   return 'data:'+type+';base64,'+Buffer.from(await r.arrayBuffer()).toString('base64');
  }catch{return null;}
 })());
 return avatars.get(actor);
}
// Character-derived pigments; the same pigment changes luminance rather
// than hue across display themes. Neutral text retains shared typography.
const blend=(a,b,f)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-f)+parseInt(b.slice(i,i+2),16)*f).toString(16).padStart(2,'0')).join('');
function colonyTheme(theme,mobile){
 const d=design(theme,mobile),base=d.t,dark=theme==='dark',p=portraitGeometry.palette;
 return {...d,t:{...base,ink:blend(base.ink,dark?p.light:p.shadow,.09),muted:blend(base.muted,dark?p.light:p.shadow,.14),accent:blend(base.ink,dark?p.light:p.shadow,dark?.77:.66),line:p.body,quiet:blend(base.quiet,p.body,.16),pigment:p}};
}
// A single organic enclosure: rounded perimeter, warm diffuse habitat
// light and a ground plane derived from the actual portrait bounds.
function colonyFrame(d,h,p){
 const {w,g,t}=d,r=g.section,inset=g.fine/2,x=inset,y=inset,W=w-2*inset,H=h-2*inset;
 const cx=(p.x+p.w/2)/w,cy=(p.y+p.h*.47)/h,rx=(p.w+g.gutter*2)/w;
 return '<defs><radialGradient id="colony-warmth" cx="'+fmt(cx)+'" cy="'+fmt(cy)+'" r="'+fmt(Math.max(rx,.2))+'" gradientTransform="translate(0 '+fmt(cy)+') scale(1 '+fmt(w/h)+') translate(0 -'+fmt(cy)+')"><stop stop-color="'+t.pigment.light+'" stop-opacity=".14"/><stop offset="1" stop-color="'+t.pigment.light+'" stop-opacity="0"/></radialGradient><linearGradient id="colony-edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="'+t.pigment.light+'" stop-opacity=".72"/><stop offset=".55" stop-color="'+t.pigment.body+'" stop-opacity=".38"/><stop offset="1" stop-color="'+t.pigment.shadow+'" stop-opacity=".58"/></linearGradient><radialGradient id="colony-shadow"><stop stop-color="'+t.pigment.shadow+'" stop-opacity=".32"/><stop offset="1" stop-color="'+t.pigment.shadow+'" stop-opacity="0"/></radialGradient></defs>'
 +'<rect data-frame-role="colony" x="'+x+'" y="'+y+'" width="'+W+'" height="'+H+'" rx="'+r+'" fill="'+t.pigment.light+'" fill-opacity=".035" stroke="url(#colony-edge)" stroke-width="1.5"/>'
 +'<rect x="'+x+'" y="'+y+'" width="'+W+'" height="'+H+'" rx="'+r+'" fill="url(#colony-warmth)"/>'
 +'<ellipse cx="'+fmt(p.x+p.w/2)+'" cy="'+fmt(p.y+p.h-g.fine/2)+'" rx="'+fmt(p.w*.57)+'" ry="'+fmt(g.close)+'" fill="url(#colony-shadow)"/>';
}
// Each logical row shares the global card geometry. Crop only at semantic
// boundaries; one link per action tile, never over explanatory artwork.
export function traceCardLayout(l,theme,mobile,s){
 const d=colonyTheme(theme,mobile),{w,p,t,ty,g}=d,entries=traceEntries(l,s);
 const portraitW=Math.round(ty.heading*(mobile?3.3:4.5)),x=p+portraitW+g.group,right=w-p,span=right-x;
 const lines=(v,size,width=span)=>split(v,Math.max(1,width/size));
 const slices=[];let top=0;
 const emit=(band,end,body,avatar=null)=>{
  end=Math.ceil(Math.max(end,top+g.bodyLead+g.inline));let percent=0;
  for(const tile of band.tiles){
   const left=w*percent/100;percent+=tile.width;
   slices.push({...tile,left,pixels:w*percent/100-left,top,end,body,avatar:tile.key.endsWith('-identity')?avatar:null});
  }
  top=end;
 };
 const actionBox=(left,r,y,h,label,primary=false)=>{
  const bw=r-left,icon=primary?ty.label:0,fs=primary?ty.note:ty.note;
  const pad=g.inline,ink=t.accent,baseline=y+(h+fs*.71)/2;
  const content=units(label)*fs+(primary?icon+pad:0);
  let tx=left+(bw-content)/2;
  let art=rect(left+1,y+1,bw-2,h-2,t.pigment.light,primary?.15:.05,g.close);
  art+='<rect x="'+fmt(left+1)+'" y="'+fmt(y+1)+'" width="'+fmt(bw-2)+'" height="'+fmt(h-2)+'" rx="'+fmt(g.close)+'" stroke="'+ink+'" stroke-opacity="'+(primary?.75:.38)+'" fill="none" stroke-width="1.4"/>';
  if(primary){
   const iy=y+h/2-icon/2;
   art+='<g transform="translate('+fmt(tx)+' '+fmt(iy)+') scale('+fmt(icon/28)+')" fill="none" stroke="'+ink+'" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4H22Q26 4 26 8V17Q26 21 22 21H12L6 26V21Q2 21 2 17V8Q2 4 6 4Z"/><path d="M14 8V17M9.5 12.5H18.5"/></g>';
   tx+=icon+pad;
  }
  return art+text(tx,baseline,label,fs,ink,{weight:650});
 };
 for(const e of entries){
  const bands=traceBands(e);
  if(e.key==='intro'){
   let y=top+p+ty.heading,body=text(x,y,e.title,ty.heading,t.ink,{weight:650});
   y+=ty.note+g.inline;
   const description=lines(e.description,ty.note);
   body+=labelLines(description,x,y,ty.note,t.muted,g.noteLead);y+=(description.length-1)*g.noteLead+g.close;
   body+=line(x,y,right,y,t.line,1,.34);
   emit(bands[0],y+g.close,body);
   const left=w*.60,r=w*.96,meta=[e.count,e.reactions].filter(Boolean).join(' · ');
   const m=lines(meta,ty.note,left-x-g.inline),h=Math.max(ty.label+2*g.close,m.length*g.noteLead);
   y=top+h/2+(ty.note-(m.length-1)*g.noteLead)*.5;
   body=labelLines(m,x,y,ty.note,t.muted,g.noteLead)+actionBox(left,r,top,h,e.action,true);
   emit(bands[1],top+h,body);
   y=top+g.labelLead;body=text(x,y,e.inviteLabel,ty.small,t.muted);
   y+=g.labelLead+g.close;
   const icon=ty.label,spacing=g.close,items=e.invitations.map(a=>({...a,width:icon+g.inline+units(a.label)*ty.label}));
   const total=items.reduce((n,a)=>n+a.width,0)+spacing*(items.length-1),columns=Math.ceil(items.length/Math.max(1,Math.ceil(total/span)));
   let ix=x,n=0;
   for(const a of items){
    if(n&&(n>=columns||ix+a.width>right)){ix=x;n=0;y+=g.bodyLead+g.close;}
    body+=resourceGlyph(a.kind,ix+icon/2,y+g.fine,icon)+text(ix+icon+g.inline,y,a.label,ty.label,t.ink,{weight:540});ix+=a.width+spacing;n++;
   }
   if(e.empty){y+=g.bodyLead+g.close;const msg=lines(e.empty,ty.body);body+=labelLines(msg,x,y,ty.body,t.muted,g.bodyLead);y+=(msg.length-1)*g.bodyLead+p;}
   else y+=g.group;
   emit(bands[2],Math.max(y,e.empty?2*p+Math.min(ty.heading*7.4,portraitW*portraitGeometry.height/portraitGeometry.width):y),body);
  }else if(e.key==='more'){
   const h=ty.note+g.close*2,body=actionBox(w*.60,w*.96,top+g.close,h,e.action);
   emit(bands[0],top+g.close+h+p,body);
  }else{
   const start=top+g.group,size=ty.heading+g.close,ax=x+size/2,ay=start+size/2,tx=x+size+g.close;
   const avatar={actor:e.actor,login:e.login,x:ax,y:ay,size};
   const name='@'+e.login+(e.owner?' · '+e.owner:''),names=lines(name,ty.label,w*.76-tx-g.inline);
   const dates=lines(e.date,ty.small,w*.24-p-g.inline);
   const y=start+ty.label,body=line(x+g.inline,top,right-g.inline,top,t.line,1,.22)
    +labelLines(names,tx,y,ty.label,t.accent,g.labelLead,{weight:650})
    +labelLines(dates,right,y,ty.small,t.muted,g.noteLead,{anchor:'end'});
   emit(bands[0],Math.max(start+size,y+(names.length-1)*g.labelLead,y+(dates.length-1)*g.noteLead)+g.inline,body,avatar);
   const summary=lines(e.summary,ty.body,right-tx),sy=top+ty.body;
   emit(bands[1],sy+(summary.length-1)*g.bodyLead+g.close,labelLines(summary,tx,sy,ty.body,t.ink,g.bodyLead));
   const feedback=e.feedback.length?e.feedbackLabel+': '+e.feedback.map(f=>f.label).join(' · '):'';
   const meta=[e.context,e.reactions,feedback].filter(Boolean).join(' · '),left=w*.76,r=w*.96;
   const icon=e.feedback.length===1&&!e.context&&!e.reactions?ty.small:0,mx=tx+(icon?icon+g.inline:0);
   const rows=meta?lines(meta,ty.small,left-mx-g.inline):[],h=Math.max(ty.note+g.close,rows.length*g.noteLead);
   const my=top+(h+ty.small-(rows.length-1)*g.noteLead)/2;
   let response=labelLines(rows,mx,my,ty.small,e.feedback.length?t.accent:t.muted,g.noteLead);
   if(icon)response+=resourceGlyph(e.feedback[0].kind,tx+icon/2,my+g.fine,icon);
   response+=actionBox(left,r,top,h,e.action);
   emit(bands[2],top+h+g.group+(e===entries.at(-1)?g.close:0),response);
  }
 }
 const h=top,aspect=portraitGeometry.height/portraitGeometry.width;
 const ph=Math.min(h-2*p,ty.heading*7.4,portraitW*aspect),pw=ph/aspect;
 const px=p+(portraitW-pw)/2,py=Math.min((h-ph)/2,p+g.close);
 return {d,slices,h,portrait:{x:px,y:py,w:pw,h:ph}};
}
export async function traceCardArt(l,theme,mobile,s,key,layout=traceCardLayout(l,theme,mobile,s)){
 const {d,slices,h,portrait:p}=layout,{w,t,ty}=d,part=slices.find(v=>v.key===key);
 let body=resourceGlyphDefs+colonyFrame(d,h,p);
 if(p.y+p.h>part.top&&p.y<part.end&&p.x+p.w>part.left&&p.x<part.left+part.pixels)body+=image(await portraitDelivery(mobile,layout),p.x,p.y,p.w,p.h);
 body+=part.body;
 if(part.avatar){
  const a=part.avatar,r=a.size/2,uri=await avatarFor(a.actor),id='visitor-avatar';
  if(uri)body+='<defs><clipPath id="'+id+'"><circle cx="'+fmt(a.x)+'" cy="'+fmt(a.y)+'" r="'+fmt(r)+'"/></clipPath></defs><g clip-path="url(#'+id+')">'+image(uri,a.x-r,a.y-r,a.size,a.size)+'</g>';
  else body+=dot(a.x,a.y,r,t.quiet)+text(a.x,a.y+ty.small*.34,a.login.slice(0,1).toUpperCase(),ty.small,t.muted,{anchor:'middle',weight:650});
 }
 return svg(part.pixels,part.end-part.top,key,'<g transform="translate('+fmt(-part.left)+' '+fmt(-part.top)+')">'+body+'</g>');
}
