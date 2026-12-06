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
 const {w,p,t,ty,g}=design(theme,mobile,'identity');
 const title=T(l,'Living Traces','生命印记'),note=subtitle[l];
 const artH=g.titleLead*(mobile?3.5:3.2),artW=artH*geometry.width/geometry.height;
 const x=p+artW+g.group+g.gutter,yTitle=p+ty.title;
 const lines=split(note,(w-p-x)/ty.label),yNote=yTitle+g.close+ty.label;
 const bottom=Math.max(p+artH,yNote+(lines.length-1)*g.labelLead+ty.label*.25);
 return svg(w,Math.ceil(bottom+g.group),title,portrait(p,p,artW,artH)
  +text(x,yTitle,title,ty.title,t.ink,{weight:650})
  +labelLines(lines,x,yNote,ty.label,t.muted,g.labelLead));
}
export function traceButtonArt(l,theme,mobile){
 const {w,p,t,ty,g}=design(theme,mobile,'health');
 const h=Math.ceil(g.bodyLead+g.headingLead+3*g.group),x=p+g.group;
 const label=T(l,'Leave a comment…','留下一条留言…'),hint=T(l,'Open the GitHub comment editor','打开 GitHub 原生评论编辑器');
 const action=T(l,'Comment ↗','留言 ↗');
 const y=g.group+ty.label,footer=h-g.group;
 const radius=g.close,bx=w-p-g.group;
 const actionWidth=ty.heading*(mobile?5.2:6.2);
 const buttonHeight=g.headingLead+g.inline;
 const b='<rect x="'+p+'" y="'+g.fine+'" width="'+(w-2*p)+'" height="'+(h-2*g.fine)+'" rx="'+radius+'" fill="none" stroke="'+t.line+'" stroke-width="1.2"/>'
  +text(x,y,label,ty.label,t.muted)
  +line(p,h-g.headingLead-2*g.group,w-p,h-g.headingLead-2*g.group,t.line,.8,.45)
  +fitText(x,footer,hint,ty.note,t.muted,bx-actionWidth-x-g.group)
  +rect(bx-actionWidth,footer-buttonHeight+g.inline,actionWidth,buttonHeight,t.accent,1,radius*.65)
  +text(bx-actionWidth/2,footer,action,ty.label,theme==='dark'?'#101a14':'#ffffff',{anchor:'middle',weight:650});
 return svg(w,h,T(l,'Open the GitHub comment editor','打开 GitHub 评论编辑器'),b);
}
export function observatoryArt(theme,summary,observations){
 const d=design(theme,false,'identity'),{w,p,t,ty,g,inner}=d;
 const sample=observations[['README.md','desktop',theme].join('|')];
 const stats=[
 ['Commenting visitors',summary.visitors],['Messages',summary.comments],['Issue reactions',summary.reactionCount],['Owner replies',summary.ownerReplies],
 ['Population · 模拟种群',sample?.population??'—'],['Habitat coverage · 空间覆盖',sample?.coverage??'—'],['Movement share · 移动占比',sample?.moving??'—'],['Encounters · 相遇',sample?.encounters??'—']
 ];
 const cols=4,cell=inner/cols;
 let y=p+ty.title,b=text(p,y,'Colony Observatory · 群落观测',ty.title,t.ink,{weight:650});
 y+=g.titleLead;
 b+=text(p,y,'GitHub interactions · published simulation snapshot',ty.note,t.muted);
 y+=g.section+ty.number;
 for(const [i,[label,value]] of stats.entries()){
  const xx=p+(i%cols)*cell,yy=y+Math.floor(i/cols)*(ty.number+g.labelLead+g.section);
  b+=text(xx,yy,String(value),ty.number,t.ink,{weight:650})+fitText(xx,yy+g.labelLead,label,ty.note,t.muted,cell-g.group);
 }
 y+=Math.ceil(stats.length/cols)*(ty.number+g.labelLead+g.section);
 b+=line(p,y,w-p,y,t.line,1,.4);y+=g.section+ty.heading;
 b+=text(p,y,'Visitor signals · 访客刺激',ty.heading,t.ink,{weight:650});y+=g.group+ty.label;
 for(const [key,value] of Object.entries(summary.signals)){
  b+=text(p,y,key,ty.label,t.muted)+rect(p+inner*.2,y-ty.label*.7,inner*.7,ty.label*.65,t.quiet,.6,3)
   +rect(p+inner*.2,y-ty.label*.7,inner*.7*value,ty.label*.65,t.accent,.8,3)+text(w-p,y,(value*100).toFixed(0)+'%',ty.note,t.muted,{anchor:'end'});
  y+=g.labelLead+g.inline;
 }
 y+=g.group; b+=line(p,y,w-p,y,t.line,1,.4);y+=g.section+ty.heading;
 b+=text(p,y,'Gift records · 礼物记录',ty.heading,t.ink,{weight:650});y+=g.group+ty.label;
 const gifts=giftKinds.filter(c=>summary.inventory[c[0]]);
 if(!gifts.length){b+=text(p,y,'No gifts recorded yet.',ty.note,t.muted);y+=g.labelLead;}
 else for(const [kind,emoji,name] of gifts){
  const row=summary.inventory[kind];b+=text(p,y,name,ty.label,t.ink)+text(w-p,y,row.count+' gifts · '+row.visitors+' contributors',ty.note,t.muted,{anchor:'end'});y+=g.labelLead;
 }
 if(summary.latest){y+=g.group+ty.note;b+=text(p,y,'Latest trace · '+summary.latest.at.slice(0,10)+' · '+summary.latest.kinds.join(' / '),ty.note,t.ink);}
 y+=g.group+ty.note;b+=text(p,y,'Observed interactions are public GitHub data; frog behaviour is simulated.',ty.note,t.muted);
 return svg(w,y+g.edge,'Colony Observatory · 群落观测',b);
}
