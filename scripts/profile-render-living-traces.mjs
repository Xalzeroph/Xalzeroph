import {readFileSync} from 'node:fs';
import {hash} from './profile-platform-utils.mjs';
import {design,text,labelLines,split,svg,fmt,T,line,domainTheme,rect,dot,fitText} from './profile-render-primitives.mjs';
import {subtitle,giftKinds} from './profile-living-traces.mjs';

const geometry=JSON.parse(readFileSync(new URL('../assets/naiwa/living-traces-original.json',import.meta.url),'utf8'));
const original=readFileSync(new URL('../assets/naiwa/living-traces-original.webp',import.meta.url));
export const portraitInput=hash(original);
function portrait(x,y,w,h){
 return '<image x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(w)+'" height="'+fmt(h)+'" href="data:image/webp;base64,'+original.toString('base64')+'" preserveAspectRatio="xMidYMid meet"/>';
}
export function livingTracesArt(l,theme,mobile,summary){
 const {w,p,t,ty,g}=design(theme,mobile,'identity');
 const title=T(l,'Living Traces','生命印记'),note=subtitle[l];
 const artH=g.titleLead*(mobile?4.8:4.2),artW=artH*geometry.width/geometry.height;
 const x=p+artW+g.group+g.gutter,yTitle=p+ty.title;
 const lines=split(note,(w-p-x)/ty.label);
 const yNote=yTitle+g.close+ty.label;
 const yStats=yNote+(lines.length-1)*g.labelLead+g.group+ty.note;
 const h=Math.ceil(Math.max(yStats+g.edge,p+artH+g.edge)+g.fine);
 const counts=summary?T(l,summary.visitors+' visitors · '+summary.comments+' messages · '+(summary.reactionCount+summary.commentReactions)+' reactions',summary.visitors+' 位访客 · '+summary.comments+' 条留言 · '+(summary.reactionCount+summary.commentReactions)+' 个表情'):'';
 const b=portrait(p,(h-artH)/2,artW,artH)
  +text(x,yTitle,title,ty.title,t.ink,{weight:650})+labelLines(lines,x,yNote,ty.label,t.muted,g.labelLead)
  +(counts?fitText(x,yStats,counts,ty.note,t.muted,w-p-x):'')
  +line(p,h-g.fine,w-p,h-g.fine,t.line,.8,.38);
 return svg(w,h,title,b);
}
export function traceButtonArt(l,theme,mobile){
 const {w,p,t,ty,g}=design(theme,mobile,'identity');
 const h=Math.ceil(ty.heading+2*g.group),x=p+g.group,y=h/2;
 const label=T(l,'Write a comment','留下留言'),hint=T(l,'Join the conversation on GitHub','进入 GitHub 原生评论区');
 const stroke=t.ink;
 const bubble='<path d="M'+fmt(x)+' '+fmt(y-9)+'h18a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-10l-6 5v-5h-2a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4Z" fill="none" stroke="'+stroke+'" stroke-width="1.7" stroke-linejoin="round"/>';
 const xx=x+g.group+24;
 const b='<rect x="'+p+'" y="'+g.fine+'" width="'+(w-2*p)+'" height="'+(h-2*g.fine)+'" rx="'+g.close+'" fill="'+t.quiet+'" stroke="'+t.line+'" stroke-width="1.2"/>'+bubble
 +text(xx,y+ty.heading*.32,label,ty.heading,t.ink,{weight:650})
 +(mobile?'':text(w-p-g.group-26,y+ty.note*.32,hint,ty.note,t.muted,{anchor:'end'}))
 +text(w-p-g.group,y+ty.heading*.3,'↗',ty.heading,t.ink,{anchor:'end',weight:650});
 return svg(w,h,label,b);
}
export function observatoryArt(theme,summary,world){
 const d=design(theme,false,'identity'),{w,p,t,ty,g,inner}=d;
 const sample=world.worlds.find(v=>v.file==='README.md'&&v.viewport==='desktop'&&v.theme===theme)??world.worlds[0];
 const stats=[
 ['Commenting visitors',summary.visitors],['Messages',summary.comments],['Issue reactions',summary.reactionCount],['Owner replies',summary.ownerReplies],
 ['Simulated population',sample?.population??0],['Visited surfaces',sample?.visitedSurfaces??0],['Eligible surfaces',sample?.eligible??0],['Simulated encounters',sample?.encounters?.length??0]
 ];
 const cols=4,cell=inner/cols;
 let y=p+ty.title,b=text(p,y,'Colony Observatory',ty.title,t.ink,{weight:650});
 y+=g.titleLead;
 b+=text(p,y,'GitHub interactions · published simulation snapshot',ty.note,t.muted);
 y+=g.section+ty.number;
 for(const [i,[label,value]] of stats.entries()){
  const xx=p+(i%cols)*cell,yy=y+Math.floor(i/cols)*(ty.number+g.labelLead+g.section);
  b+=text(xx,yy,String(value),ty.number,t.ink,{weight:650})+text(xx,yy+g.labelLead,label,ty.note,t.muted);
 }
 y+=Math.ceil(stats.length/cols)*(ty.number+g.labelLead+g.section);
 b+=line(p,y,w-p,y,t.line,1,.4);y+=g.section+ty.heading;
 b+=text(p,y,'Visitor signals',ty.heading,t.ink,{weight:650});y+=g.group+ty.label;
 for(const [key,value] of Object.entries(summary.signals)){
  b+=text(p,y,key,ty.label,t.muted)+rect(p+inner*.2,y-ty.label*.7,inner*.7,ty.label*.65,t.quiet,.6,3)
   +rect(p+inner*.2,y-ty.label*.7,inner*.7*value,ty.label*.65,t.accent,.8,3)+text(w-p,y,(value*100).toFixed(0)+'%',ty.note,t.muted,{anchor:'end'});
  y+=g.labelLead+g.inline;
 }
 y+=g.group; b+=line(p,y,w-p,y,t.line,1,.4);y+=g.section+ty.heading;
 b+=text(p,y,'Gift records',ty.heading,t.ink,{weight:650});y+=g.group+ty.label;
 const gifts=giftKinds.filter(c=>summary.inventory[c[0]]);
 if(!gifts.length){b+=text(p,y,'No gifts recorded yet.',ty.note,t.muted);y+=g.labelLead;}
 else for(const [kind,emoji,name] of gifts){
  const row=summary.inventory[kind];b+=text(p,y,name,ty.label,t.ink)+text(w-p,y,row.count+' gifts · '+row.visitors+' contributors',ty.note,t.muted,{anchor:'end'});y+=g.labelLead;
 }
 if(summary.latest){y+=g.group+ty.note;b+=text(p,y,'Latest trace · '+summary.latest.at.slice(0,10)+' · '+summary.latest.kinds.join(' / '),ty.note,t.ink);}
 y+=g.group+ty.note;b+=text(p,y,'Observed interactions are public GitHub data; frog behaviour is simulated.',ty.note,t.muted);
 return svg(w,y+g.edge,'Colony Observatory',b);
}
