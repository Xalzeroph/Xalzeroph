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
export function livingTracesArt(l,theme,mobile,summary){
 const {w,p,t,ty,g,inner}=design(theme,mobile,'identity');
 const title=T(l,'Living Traces','生命印记'),note=subtitle[l],artH=g.titleLead*(mobile?4.2:3.7),artW=artH*geometry.width/geometry.height;
 const x=p+artW+g.gutter+g.group,yTitle=p+ty.title;
 const lines=split(note,(w-p-x)/ty.label);
 const yNote=yTitle+g.close+ty.label;
 const contentBottom=Math.max(yNote+(lines.length-1)*g.labelLead+ty.label*.25,p+artH);
 const railY=contentBottom+g.group+ty.heading;
 const h=Math.ceil(railY+g.group+ty.note+g.fine);
 const counts=[
  [summary.visitors,T(l,'Visitors','留言访客')],
  [summary.comments,T(l,'Messages','留言')],
  [summary.reactionCount+summary.commentReactions,T(l,'Reactions','表情')]
 ];
 const b=portrait(p,p,artW,artH)
  +text(x,yTitle,title,ty.title,t.ink,{weight:650})
  +labelLines(lines,x,yNote,ty.label,t.muted,g.labelLead)
  +line(p,contentBottom+g.group/2,w-p,contentBottom+g.group/2,t.line,.8,.32)
  +counts.map(([value,label],i)=>{
   const xx=p+i*inner/counts.length;
   return text(xx,railY,String(value),ty.heading,t.ink,{weight:650})
    +fitText(xx,railY+g.noteLead,label,ty.note,t.muted,inner/counts.length-g.group);
  }).join('');
 return svg(w,h,title,b);
}
export function traceButtonArt(l,theme,mobile){
 const {w,p,t,ty,g}=design(theme,mobile,'health');
 const h=Math.ceil(ty.heading+g.noteLead+2*g.group),x=p+g.group,y=g.group+ty.heading;
 const label=T(l,'Leave a trace','留下印记'),hint=T(l,'Write a public comment · GitHub','发表公开留言 · GitHub');
 const unit=ty.heading,iconX=x+unit*.45,iconY=y-unit*.34;
 const bubble='<g transform="translate('+fmt(iconX)+' '+fmt(iconY)+') scale('+fmt(unit/22)+')"><path d="M-9 -8h18a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H-1l-6 5V9h-2a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4Z" fill="none" stroke="'+t.accent+'" stroke-width="1.7" stroke-linejoin="round"/></g>';
 const xx=x+g.group+unit;
 const b='<rect x="'+p+'" y="'+g.fine+'" width="'+(w-2*p)+'" height="'+(h-2*g.fine)+'" rx="'+g.close+'" fill="'+t.quiet+'" stroke="'+t.accent+'" stroke-width="1.2"/>'
 +bubble+text(xx,y,label,ty.heading,t.ink,{weight:650})
 +fitText(xx,y+g.noteLead,hint,ty.note,t.muted,w-p-xx-2*unit-g.group)
 +text(w-p-g.group,h/2+unit*.3,'↗',unit,t.accent,{anchor:'end',weight:650});
 return svg(w,h,label,b);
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
