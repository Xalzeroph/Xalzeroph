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
 const h=Math.ceil(g.bodyLead+g.noteLead+3*g.close),x=p+g.group;
 const label=T(l,'Leave a comment…','留下一条留言…');
 const action=T(l,'Comment ↗','留言 ↗');
 const foot=T(l,'Open on GitHub','在 GitHub 中发表');
 const baseline=g.close+ty.label,footer=h-g.close-ty.note*.2;
 const radius=g.close,bx=w-p-g.group,buttonHeight=g.headingLead+g.inline;
 const actionWidth=Math.min((w-2*p)/2,ty.label*(l==='en'?6.6:5.2));
 const buttonY=footer-buttonHeight+ty.note*.25;
 const body='<rect x="'+p+'" y="'+g.fine+'" width="'+(w-2*p)+'" height="'+(h-2*g.fine)+'" rx="'+radius+'" fill="none" stroke="'+t.line+'" stroke-width="1.2"/>'
  +text(x,baseline,label,ty.label,t.muted)
  +fitText(x,footer,foot,ty.note,t.muted,bx-actionWidth-x-g.close)
  +rect(bx-actionWidth,buttonY,actionWidth,buttonHeight,t.accent,1,radius*.65)
  +fitText(bx-actionWidth/2,buttonY+(buttonHeight+ty.label*.7)/2,action,ty.label,theme==='dark'?'#101a14':'#ffffff',actionWidth-2*g.close,{anchor:'middle',weight:650});
 return svg(w,h,T(l,'Open the GitHub comment editor','打开 GitHub 评论编辑器'),body);
}
export function observatoryArt(theme,summary,observations){
 const d=design(theme,false,'identity'),{w,p,t,ty,g,inner}=d;
 const sample=observations[['README.md','desktop',theme].join('|')];
 const stats=[
 ['Commenting visitors',summary.visitors],['Messages',summary.comments],['Issue reactions',summary.reactionCount],['Owner replies',summary.ownerReplies],
 ['Population · 模拟种群',sample?.population??'—'],['Habitat coverage · 空间覆盖',sample?.coverage??'—'],['Movement share · 移动占比',sample?.moving??'—'],['Encounters · 相遇',sample?.encounters??'—'],['Placed gifts · 资源种类',sample?.resources??0],['Resource visits · 资源停留',sample?.discoveries??0]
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
