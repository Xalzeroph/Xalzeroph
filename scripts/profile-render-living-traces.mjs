import {design,text,svg,line,rect,fitText} from './profile-render-primitives.mjs';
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
