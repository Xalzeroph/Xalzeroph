import {readFileSync} from 'node:fs';
import {hash} from './profile-platform-utils.mjs';
import {design,text,labelLines,split,svg,fmt,T,line,domainTheme,rect,dot,fitText} from './profile-render-primitives.mjs';
import {subtitle,giftKinds} from './profile-living-traces.mjs';

const geometry=JSON.parse(readFileSync(new URL('../assets/naiwa/living-traces-contour.json',import.meta.url),'utf8'));
export const contourInput=hash(JSON.stringify(geometry));
const path=(d,fill,stroke,sw,op=1)=>'<path d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" opacity="'+op+'" stroke-linejoin="round" stroke-linecap="round"/>';
function silhouette(x,y,h,t){
 const scale=h/geometry.height,ink=t.ink,accent=t.alt;
 return '<g transform="translate('+fmt(x)+' '+fmt(y)+') scale('+fmt(scale)+')">'
 +path(geometry.outline,t.quiet,ink,7,.85)
 +'<clipPath id="trace-contour"><path d="'+geometry.outline+'"/></clipPath><g clip-path="url(#trace-contour)">'
 +geometry.isolines.slice().reverse().map((v,i)=>v.map(d=>path(d,accent,t.line,2.3,.07+.035*i)).join('')).join('')
 +geometry.dark.map(d=>path(d,ink,'none',0,.65)).join('')
 +geometry.green.map(d=>path(d,t.accent,ink,2,.8)).join('')
 +'</g>'+path(geometry.outline,'none',ink,5,.9)+'</g>';
}
export function livingTracesArt(l,theme,mobile,summary){
 const d=design(theme,mobile,'identity'),{w,p,t,ty,g,inner}=d;
 const title= T(l,'Living Traces','生命印记'),note=subtitle[l];
 const hImage=mobile?g.titleLead*4:g.titleLead*3;
 const scale=hImage/geometry.height,artWidth=geometry.width*scale;
 const x=p+artWidth+g.gutter+g.group;
 const lines=split(note,(w-p-x)/ty.label);
 const yTitle=p+ty.title;
 const yNote=yTitle+g.close+ty.label;
 const yAction=yNote+(lines.length-1)*g.labelLead+g.group+ty.note;
 const yStats=yAction+g.group+ty.note;
 const h=Math.ceil(Math.max(yStats+g.edge,p+hImage+g.edge)+ty.label);
 const call=T(l,'Observe · Interact · Leave a Trace','观察 · 互动 · 留下印记');
 const counts=summary?T(l,summary.visitors+' visitors · '+summary.comments+' messages · '+summary.reactionCount+' reactions',summary.visitors+' 位参与者 · '+summary.comments+' 条留言 · '+summary.reactionCount+' 个表情'):'';
 const b=silhouette(p,p,hImage,t)+text(x,yTitle,title,ty.title,t.ink,{weight:650})+labelLines(lines,x,yNote,ty.label,t.muted,g.labelLead)
 +line(x,yAction-ty.note-g.fine,w-p,yAction-ty.note-g.fine,t.line,.8,.38)
 +fitText(x,yAction,call+' ↗',ty.note,t.ink,w-p-x,{weight:600})
 +(counts?fitText(x,yStats,counts,ty.small,t.muted,w-p-x):'');
 return svg(w,h,title,b);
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
