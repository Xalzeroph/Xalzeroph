import {readFileSync} from 'node:fs';
import {hash} from './profile-platform-utils.mjs';
import {design,text,labelLines,split,svg,fmt,T,line,domainTheme,rect,dot,fitText} from './profile-render-primitives.mjs';
import {subtitle,giftKinds} from './profile-living-traces.mjs';

const geometry=JSON.parse(readFileSync(new URL('../assets/naiwa/living-traces-original.json',import.meta.url),'utf8'));
const original=readFileSync(new URL('../assets/naiwa/living-traces-original.webp',import.meta.url));
export const portraitInput=hash(original.toString('base64'));
function portrait(x,y,w,h){
 return '<image x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(w)+'" height="'+fmt(h)+'" href="data:image/webp;base64,'+original.toString('base64')+'" preserveAspectRatio="xMidYMid meet"/>';
}
export function livingTracesArt(l,theme,mobile){
 const {w,t,ty,g}=design(theme,mobile,'identity'),p=g.inline;
 const title=T(l,'Living Traces','生命印记'),note=subtitle[l];
 const artH=g.titleLead*(mobile?3.15:2.85),artW=artH*geometry.width/geometry.height;
 const x=p+artW+g.gutter+g.group;
 const lines=split(note,(w-p-x)/ty.label);
 const contentH=ty.title+g.close+ty.label+(lines.length-1)*g.labelLead+ty.label*.25;
 const bottom=Math.max(artH,contentH),h=Math.ceil(bottom+2*g.inline);
 const yTitle=g.inline+(bottom-contentH)/2+ty.title;
 return svg(w,h,title,portrait(p,g.inline+(bottom-artH)/2,artW,artH)
  +text(x,yTitle,title,ty.title,t.ink,{weight:650})
  +labelLines(lines,x,yTitle+g.close+ty.label,ty.label,t.muted,g.labelLead));
}
export function traceButtonArt(l,theme,mobile){
 const {w,t,ty,g}=design(theme,mobile,'health'),p=g.fine;
 const title=T(l,'Leave a comment','留下留言'),hint=T(l,'Public conversation on GitHub','在 GitHub 公开交流');
 const action=T(l,'Comment ↗','留言 ↗');
 const h=g.headingLead+g.noteLead+2*g.close+g.inline,r=g.close,x=p+g.group;
 const buttonH=g.headingLead+g.close,bx=w-p-g.group,bw=Math.min(w*.36,Math.max(ty.label*6,g.headingLead*3)),by=(h-buttonH)/2;
 const iy=h/2,ix=x+ty.heading*.46,tx=x+ty.heading+g.close;
 const bubble='<g fill="none" stroke="'+t.muted+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" transform="translate('+fmt(ix)+' '+fmt(iy)+') scale('+fmt(ty.heading/24)+')"><path d="M-10-8H10V5H-2L-7 10V5H-10Z"/><path d="M-5-2H5M-5 1H2"/></g>';
 const body='<rect x="'+p+'" y="'+g.fine+'" width="'+(w-2*p)+'" height="'+(h-2*g.fine)+'" rx="'+r+'" fill="none" stroke="'+t.line+'" stroke-opacity=".7" stroke-width="1.2"/>'
  +bubble+fitText(tx,g.close+ty.heading,title,ty.heading,t.ink,bx-bw-tx-g.close,{weight:620})
  +fitText(tx,g.close+ty.heading+g.noteLead,hint,ty.note,t.muted,bx-bw-tx-g.close)
  +rect(bx-bw,by,bw,buttonH,t.accent,1,r*.65)
  +fitText(bx-bw/2,by+(buttonH+ty.label*.72)/2,action,ty.label,theme==='dark'?'#101a14':'#ffffff',bw-2*g.close,{anchor:'middle',weight:650});
 return svg(w,h,T(l,'Open the GitHub comment editor','打开 GitHub 评论编辑器'),body);
}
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
