import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_AESTHETIC_CONTRACT, PROFILE_ART_DIRECTION, PROFILE_PERCEPTUAL_MOTION, PROFILE_RENDER_CONTRACT, PROFILE_SEMANTIC_EMPHASIS, PROFILE_TYPOGRAPHY, PROFILE_VISUAL_POLISH } from './profile-visual-contracts.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const ASSETS=path.join(ROOT,'assets');
const DATA=JSON.parse(await fs.readFile(path.join(ROOT,'profile-data.json'),'utf8'));

const finite=v=>Number.isFinite(Number(v))?Number(v):0;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,finite(v)));
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]));
const box=source=>{
  const values=source.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number)||[];
  return {w:finite(values[2])||1200,h:finite(values[3])||500};
};
const palette=dark=>dark
  ? {blue:'#6ea6ff',cyan:'#8ed8ff',violet:'#8179c7',teal:'#5faec4',warm:'#d7b58a',ink:'#f3f7ff'}
  : {blue:'#355f9b',cyan:'#347f9d',violet:'#685d9d',teal:'#3e7e8d',warm:'#9a6940',ink:'#172033'};

const marker=(name,body)=>'<!-- art-v57:'+name+':start -->'+body+'<!-- art-v57:'+name+':end -->';
const replaceMarker=(source,name,body)=>{
  const start='<!-- art-v57:'+name+':start -->';
  const end='<!-- art-v57:'+name+':end -->';
  const a=source.indexOf(start), b=a>=0?source.indexOf(end,a+start.length):-1;
  if(a>=0&&b>=0) source=source.slice(0,a)+source.slice(b+end.length);
  return source.replace('</svg>',marker(name,body)+'</svg>');
};
const appendStyle=(source,css)=>{
  const tag='<style data-art-v57="true">'+css+'</style>';
  source=source.replace(/<style data-art-v57="true">[\s\S]*?<\/style>/g,'');
  const i=source.indexOf('>');
  return source.slice(0,i+1)+tag+source.slice(i+1);
};
const appendPerceptualStyle=(source,css)=>{
  const tag='<style data-perceptual-motion="v'+PROFILE_RENDER_CONTRACT+'">'+css+'</style>';
  source=source.replace(/<style data-perceptual-motion="v\d+">[\s\S]*?<\/style>/g,'');
  const i=source.indexOf('>');
  return source.slice(0,i+1)+tag+source.slice(i+1);
};

const appendVisualPolishStyle=(source,css)=>{
  const tag='<style data-visual-polish="'+PROFILE_VISUAL_POLISH.policy+'">'+css+'</style>';
  source=source.replace(/<style data-visual-polish="[^"]+">[\s\S]*?<\/style>/g,'');
  const i=source.indexOf('>');
  return source.slice(0,i+1)+tag+source.slice(i+1);
};
const setTextAttr=(tag,name,value)=>{
  const re=new RegExp('\\s'+name+'="[^"]*"','g');
  let next=tag.replace(re,'');
  return next.replace(/^<text\b/,'<text '+name+'="'+value+'"');
};
const mobileGalaxyLabelRails=(source)=>{
  const {w,h}=box(source);
  const re=/(<circle cx="([\d.]+)" cy="([\d.]+)" r="4"[\s\S]*?<\/circle>)(<text data-project-name="([^"]+)"[^>]*>[^<]+<\/text>)/g;
  const rows=[...source.matchAll(re)].map(match=>({
    whole:match[0],circle:match[1],x:Number(match[2]),y:Number(match[3]),text:match[4],name:match[5]
  }));
  if(rows.length<2) return source;
  const sides={left:[],right:[]};
  for(const row of rows) sides[row.x<w*.5?'left':'right'].push(row);
  const layout={};
  for(const side of ['left','right']){
    const list=sides[side].sort((x,y)=>x.y-y.y||x.name.localeCompare(y.name));
    const y0=h*.20,y1=h*.68;
    list.forEach((row,i)=>{
      const y=list.length===1?(y0+y1)/2:y0+(y1-y0)*(i/(list.length-1));
      layout[row.name]={side,y};
    });
  }
  let leaders='';
  for(const row of rows){
    const target=layout[row.name];
    if(!target) continue;
    const left=target.side==='left';
    const tx=left?w*.055:w*.945;
    const elbow=left?w*.135:w*.865;
    const anchor=left?'start':'end';
    const labelY=target.y;
    let text=row.text
      .replace(/\sx="[^"]*"/g,'')
      .replace(/\sy="[^"]*"/g,'')
      .replace(/\stext-anchor="[^"]*"/g,'')
      .replace(/\sdata-mobile-label-rail="[^"]*"/g,'');
    text=text.replace(/^<text\b/,'<text x="'+tx.toFixed(1)+'" y="'+labelY.toFixed(1)+'" text-anchor="'+anchor+'" data-mobile-label-rail="'+target.side+'"');
    const leaderColor=left?'#6ea6ff':'#8ed8ff';
    leaders+='<path data-mobile-project-label-leader="'+esc(row.name)+'" d="M '+row.x.toFixed(1)+' '+row.y.toFixed(1)+' L '+elbow.toFixed(1)+' '+(labelY-7).toFixed(1)+' L '+(left?tx+8:tx-8).toFixed(1)+' '+(labelY-7).toFixed(1)+'" fill="none" stroke="'+leaderColor+'" stroke-width=".65" opacity=".24" stroke-linecap="round"/>';
    source=source.replace(row.whole,row.circle+text);
  }
  source=source.replace('</svg>','<g data-mobile-project-label-layout="'+PROFILE_VISUAL_POLISH.mobileGalaxyLabels+'">'+leaders+'</g></svg>');
  return source;
};
const mobileResearchHeaderLayout=(source)=>{
  let count=0;
  source=source.replace(/<text\b([^>]*\bdata-full-label="[^"]+"[^>]*)>([^<]+)<\/text>/g,(whole,attrs,body)=>{
    const y=Number(attrs.match(/\by="([\d.]+)"/)?.[1]||0);
    const x=Number(attrs.match(/\bx="([\d.]+)"/)?.[1]||0);
    if(!(y>100&&y<175&&x>160)) return whole;
    count++;
    let next=attrs
      .replace(/\sy="[^"]*"/g,'')
      .replace(/\stext-anchor="[^"]*"/g,'')
      .replace(/\stransform="[^"]*"/g,'')
      .replace(/\sfont-size="[^"]*"/g,'')
      .replace(/\stextLength="[^"]*"/g,'')
      .replace(/\slengthAdjust="[^"]*"/g,'')
      .replace(/\sdata-responsive-label="[^"]*"/g,'')
      .replace(/\sdata-mobile-matrix-header="[^"]*"/g,'');
    const yy=168;
    const fitted=String(body).trim().length>10?' textLength="84" lengthAdjust="spacingAndGlyphs"':'';
    next+=' y="'+yy+'" text-anchor="start" transform="rotate(-48 '+x+' '+yy+')" font-size="24"'+fitted+' data-mobile-matrix-header="angled-v1"';
    return '<text'+next+'>'+body+'</text>';
  });
  if(count) source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-mobile-research-header-layout="[^"]*"/g,'')+' data-mobile-research-header-layout="'+PROFILE_VISUAL_POLISH.mobileResearchHeaders+'">');
  return source;
};

const desktopGalaxyLabelRails=(source)=>{
  const {w,h}=box(source);
  const groupRe=/<g data-galaxy-data-node="[^"]+" data-project-name="([^"]+)"([^>]*)>([\s\S]*?)<\/g>/g;
  const rows=[...source.matchAll(groupRe)].map(match=>{
    const body=match[3];
    const circle=body.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="[\d.]+"/);
    const side=match[2].match(/data-label-side="([^"]+)"/)?.[1]||((Number(circle?.[1]||0)<w*.5)?'left':'right');
    return {whole:match[0],name:match[1],attrs:match[2],body,x:Number(circle?.[1]||0),y:Number(circle?.[2]||0),side};
  }).filter(row=>row.x&&row.y);
  if(rows.length<2) return source;
  const sides={left:[],right:[]};
  for(const row of rows) sides[row.side==='left'?'left':'right'].push(row);
  const layout={};
  for(const side of ['left','right']){
    const list=sides[side].sort((a,b)=>a.y-b.y||a.name.localeCompare(b.name));
    const y0=h*.29,y1=h*.67;
    list.forEach((row,i)=>{
      const y=list.length===1?(y0+y1)/2:y0+(y1-y0)*(i/(list.length-1));
      layout[row.name]={side,y};
    });
  }
  let leaders='';
  for(const row of rows){
    const target=layout[row.name]; if(!target) continue;
    const left=target.side==='left', tx=left?w*.075:w*.925, elbow=left?w*.245:w*.755, anchor=left?'start':'end';
    let index=0;
    const body=row.body.replace(/<text\b([^>]*)>([^<]+)<\/text>/g,(whole,attrs,bodyText)=>{
      index++;
      let next=attrs
        .replace(/\sx="[^"]*"/g,'')
        .replace(/\sy="[^"]*"/g,'')
        .replace(/\stext-anchor="[^"]*"/g,'')
        .replace(/\sdata-desktop-label-rail="[^"]*"/g,'');
      const yy=target.y+(index===1?0:22);
      const size=index===1?20:16;
      next=next.replace(/\sfont-size="[^"]*"/g,'')+' font-size="'+size+'"';
      return '<text x="'+tx.toFixed(1)+'" y="'+yy.toFixed(1)+'" text-anchor="'+anchor+'" data-desktop-label-rail="'+target.side+'"'+next+'>'+bodyText+'</text>';
    });
    const attrs=row.attrs.replace(/\sdata-desktop-label-rail-group="[^"]*"/g,'')+' data-desktop-label-rail-group="'+target.side+'"';
    source=source.replace(row.whole,'<g data-galaxy-data-node="edge-'+esc(row.name)+'" data-project-name="'+esc(row.name)+'"'+attrs+'>'+body+'</g>');
    leaders+='<path data-desktop-project-label-leader="'+esc(row.name)+'" d="M '+row.x.toFixed(1)+' '+row.y.toFixed(1)+' L '+elbow.toFixed(1)+' '+(target.y-6).toFixed(1)+' L '+(left?tx+10:tx-10).toFixed(1)+' '+(target.y-6).toFixed(1)+'" fill="none" stroke="'+(left?'#6ea6ff':'#8ed8ff')+'" stroke-width=".55" opacity=".16" stroke-linecap="round"/>';
  }
  source=source.replace('</svg>','<g data-desktop-project-label-layout="'+PROFILE_VISUAL_POLISH.desktopGalaxyLabels+'">'+leaders+'</g></svg>');
  return source;
};
const desktopResearchHeaderLayout=(source)=>{
  let count=0;
  source=source.replace(/<text\s+transform="translate\(([\d.]+)\s+162\)\s+rotate\(-38\)"([\s\S]*?)>([^<]+)<\/text>/g,(whole,x,attrs,body)=>{
    count++;
    const xx=Number(x), yy=176;
    let next=attrs
      .replace(/\sfont-size="[^"]*"/g,'')
      .replace(/\stextLength="[^"]*"/g,'')
      .replace(/\slengthAdjust="[^"]*"/g,'')
      .replace(/\sdata-desktop-matrix-header="[^"]*"/g,'');
    const fitted=String(body).trim().length>10?' textLength="94" lengthAdjust="spacingAndGlyphs"':'';
    return '<text transform="translate('+xx+' '+yy+') rotate(-30)"'+next+' font-size="20"'+fitted+' data-desktop-matrix-header="angled-v1">'+body+'</text>';
  });
  if(count) source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-desktop-research-header-layout="[^"]*"/g,'')+' data-desktop-research-header-layout="'+PROFILE_VISUAL_POLISH.desktopResearchHeaders+'">');
  return source;
};

const desktopFootprintTargetLayout=(source)=>{
  let count=0;
  source=source.replace(/<g data-flow-target="([^"]+)">([\s\S]*?)<\/g>/g,(whole,id,body)=>{
    let textIndex=0;
    const nextBody=body.replace(/<text\b([^>]*)>([^<]+)<\/text>/g,(textWhole,attrs,label)=>{
      textIndex++;
      let next=attrs
        .replace(/\sx="[^"]*"/g,'')
        .replace(/\stextLength="[^"]*"/g,'')
        .replace(/\slengthAdjust="[^"]*"/g,'')
        .replace(/\sdata-footprint-target-fit="[^"]*"/g,'');
      let display=String(label).trim();
      if(textIndex===2){
        const hit=display.match(/^(\d+)\s*C\s*·\s*(\d+)\s*PR\s*·\s*(\d+)\s*R\s*·\s*(\d+)\s*events$/i);
        if(hit){
          const [,commits,prs,reviews,events]=hit;
          display=commits+'C · '+prs+'PR'+(Number(reviews)>0?' · '+reviews+'R':'')+' · '+events+' events';
        }
      }
      const textLength=textIndex===1?(display.length>18?232:0):(display.length>20?238:0);
      if(textLength) next+=' textLength="'+textLength+'" lengthAdjust="spacingAndGlyphs"';
      return '<text x="900" data-footprint-target-fit="'+PROFILE_VISUAL_POLISH.openSourceTargets+'"'+next+'>'+esc(display)+'</text>';
    });
    count++;
    return '<g data-flow-target="'+id+'" data-footprint-target-layout="'+PROFILE_VISUAL_POLISH.openSourceTargets+'">'+nextBody+'</g>';
  });
  if(count) source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-footprint-target-layout="[^"]*"/g,'')+' data-footprint-target-layout="'+PROFILE_VISUAL_POLISH.openSourceTargets+'">');
  return source;
};
const detailLayoutPass=(source,{stem,dark=false,file=''}={})=>{
  const bg=dark?'#010309':'#f8fafc', ink=dark?'#f3f7ff':'#172033', muted=dark?'#95a4bb':'#506077', cyan=dark?'#8ed8ff':'#347f9d', violet=dark?'#8179c7':'#685d9d';
  if(stem==='contrib'){
    const zh=/-zh-/.test(file);
    const cur=DATA.contributions?.current?.summary||{};
    const prev=DATA.contributions?.previous?.summary||{};
    const total=finite(cur.total), active=finite(cur.activeDays), streak=finite(cur.longestStreak), peak=finite(cur.maxDay);
    const dTotal=total-finite(prev.total), dActive=active-finite(prev.activeDays);
    const signed=n=>(n>0?'+':'')+String(n);
    const labels=zh
      ? {a:'贡献',b:'活跃天数',c:'最长连续',d:'峰值日',delta:'Δ 贡献 '+signed(dTotal)+' · 活跃 '+signed(dActive)}
      : {a:'CONTRIB',b:'ACTIVE DAYS',c:'STREAK',d:'PEAK DAY',delta:'Δ TOTAL '+signed(dTotal)+' · ACTIVE '+signed(dActive)};
    const serif='Iowan Old Style,Palatino Linotype,Book Antiqua,Georgia,Times New Roman,serif';
    const sans='-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif';
    const line=dark?'#243552':'#b8c4d2';
    const labelColor=dark?'#95a4bb':'#506077';
    const metric=(x,y,label,value,color)=>'<g data-contrib-metric="'+esc(label)+'"><text x="'+x+'" y="'+y+'" fill="'+color+'" font-family="'+sans+'" font-size="17" font-weight="800" letter-spacing=".7">'+esc(label)+'</text><text x="'+x+'" y="'+(y+35)+'" fill="'+ink+'" font-family="'+serif+'" font-size="25" font-style="italic">'+esc(value)+'</text></g>';
    const overlay='<g data-contrib-layout="'+PROFILE_VISUAL_POLISH.contribLayout+'">'+
      '<rect x="862" y="90" width="338" height="202" rx="10" fill="'+bg+'" opacity=".995"/>'+
      '<line x1="878" y1="166" x2="1150" y2="166" stroke="'+line+'" stroke-width=".7" opacity=".46"/>'+
      '<line x1="1018" y1="104" x2="1018" y2="238" stroke="'+line+'" stroke-width=".7" opacity=".38"/>'+
      metric(882,118,labels.a,total,cyan)+
      metric(1034,118,labels.b,active,dark?'#6ea6ff':'#355f9b')+
      metric(882,190,labels.c,streak+'d',violet)+
      metric(1034,190,labels.d,peak,dark?'#5faec4':'#3e7e8d')+
      '<line x1="878" y1="244" x2="1150" y2="244" stroke="'+line+'" stroke-width=".7" opacity=".42"/>'+
      '<text x="882" y="274" fill="'+labelColor+'" font-family="'+sans+'" font-size="17" font-weight="700" letter-spacing=".6">'+esc(labels.delta)+'</text>'+
    '</g>';
    source=source.replace('</svg>',overlay+'</svg>').replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-contrib-layout="[^"]*"/g,'')+' data-contrib-layout="'+PROFILE_VISUAL_POLISH.contribLayout+'">');
  }
  if(stem==='stars' && /TRACKED SNAPSHOTS:\s*1\s*·\s*CURRENT STARS:\s*(\d+)/.test(source)){
    const stars=source.match(/TRACKED SNAPSHOTS:\s*1\s*·\s*CURRENT STARS:\s*(\d+)/)?.[1]||'0';
    const date=source.match(/<text x="72" y="276"[^>]*>([^<]+)<\/text>/)?.[1]||'current';
    const zh=/-zh-/.test(file);
    const label=zh?'当前观测快照':'CURRENT OBSERVATION SNAPSHOT';
    const sub=zh?date+' · '+stars+' 星标':date+' · '+stars+' STARS';
    const overlay='<g data-single-snapshot-star-beacon="'+PROFILE_VISUAL_POLISH.singleSnapshotStars+'">'+
      '<rect x="64" y="116" width="1072" height="166" rx="12" fill="'+bg+'" opacity=".985"/>'+
      '<line x1="112" y1="202" x2="1088" y2="202" stroke="'+(dark?'#243552':'#b8c4d2')+'" stroke-width="1" opacity=".72"/>'+
      '<circle cx="600" cy="202" r="54" fill="none" stroke="'+violet+'" stroke-width="1.2" opacity=".16"><animate attributeName="r" values="48;58;48" dur="8s" repeatCount="indefinite"/></circle>'+
      '<circle cx="600" cy="202" r="24" fill="'+cyan+'" opacity=".08"/>'+
      '<circle cx="600" cy="202" r="8" fill="'+cyan+'" opacity=".82"><animate attributeName="opacity" values=".48;1;.48" dur="3.6s" repeatCount="indefinite"/></circle>'+
      '<text x="600" y="160" text-anchor="middle" fill="'+muted+'" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif" font-size="17" font-weight="700" letter-spacing="1.5">'+label+'</text>'+
      '<text x="600" y="246" text-anchor="middle" fill="'+ink+'" font-family="Iowan Old Style,Palatino Linotype,Book Antiqua,Georgia,Times New Roman,serif" font-size="24">'+sub+'</text>'+
    '</g>';
    source=source.replace('</svg>',overlay+'</svg>').replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-stars-layout="[^"]*"/g,'')+' data-stars-layout="'+PROFILE_VISUAL_POLISH.singleSnapshotStars+'">');
  }
  return source;
};
const visualPolishPass=(source,{dark=false,mobile=false,surface='field'}={})=>{
  const common=dark
    ? '[fill="#74839c"]{fill:#95a4bb}[stroke="#243552"]{stroke:#344a6d}[data-chrome] line{opacity:.72}'
    : '[fill="#6d7889"]{fill:#506077}[stroke="#6d7889"]{stroke:#607088}[stroke="#cbd3df"]{stroke:#a9b7c8}[stroke="#eef2f7"]{stroke:#c7d1de}[stroke="#e8eef7"]{stroke:#bcc8d8}[data-chrome] line{opacity:.78}';
  const surfaceCss={
    galaxy:'[data-galaxy-core]{opacity:'+(mobile?'.70':'.76')+'}[data-galaxy-rotation]{opacity:.96}[data-galaxy-dust-lane]{opacity:.82}',
    research:'[data-v57-research-field]{opacity:1}[data-spectral-signal]{filter:contrast(1.12)}',
    systems:'[data-system-lifecycle] line{opacity:.72}[data-v57-systems-field]{opacity:1}',
    'open-source':'[data-v57-collaboration-field]{opacity:1}[data-collaboration-node]{filter:contrast(1.18) brightness(1.10)}',
    observatory:'[data-v57-observatory-field]{opacity:1}[data-current-adoption-constellation]{opacity:1}',
    activity:'[data-v57-activity-field]{opacity:1}[data-chronology-event]{opacity:1}'
  }[surface]||'';
  source=appendVisualPolishStyle(source,common+surfaceCss);
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-visual-polish-contract="[^"]*"/g,'')+' data-visual-polish-contract="'+PROFILE_VISUAL_POLISH.policy+'">');
  if(surface!=='hero'&&surface!=='name'){
    source=source.replace(/<text\b[^>]*>\s*X\s*\/\s*0\s*\/\s*∞\s*<\/text>/g,'');
    if(surface!=='galaxy') source=source.replace(/<text\b[^>]*>\s*FIELD\s+\d+[A-Z]?\s*<\/text>/g,'');
    source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-identity-footer="[^"]*"/g,'')+' data-identity-footer="'+PROFILE_VISUAL_POLISH.identityFooter+'">');
  }
  if(surface==='galaxy') source=mobile?mobileGalaxyLabelRails(source):desktopGalaxyLabelRails(source);
  if(surface==='research') source=mobile?mobileResearchHeaderLayout(source):desktopResearchHeaderLayout(source);
  if(surface==='open-source'&&!mobile) source=desktopFootprintTargetLayout(source);
  return source;
};
const scaleSmilTimings=(source,factor)=>source.replace(/\b(dur|begin)="(-?)(\d+(?:\.\d+)?)s"/g,(_,attr,sign,value)=>{
  const n=Number(value);
  if(!Number.isFinite(n)) return _;
  const scaled=Math.max(attr==='dur'?.72:0,n*factor);
  return attr+'="'+sign+scaled.toFixed(scaled<10?2:1)+'s"';
});
const perceptualPass=(source,{dark=false,mobile=false,transition=false,surface='field'}={})=>{
  const timeScale=transition
    ? PROFILE_PERCEPTUAL_MOTION.transitionTimeScale
    : (mobile?PROFILE_PERCEPTUAL_MOTION.mobileTimeScale:PROFILE_PERCEPTUAL_MOTION.desktopTimeScale);
  if(!source.includes('data-perceptual-motion-contract="'+PROFILE_PERCEPTUAL_MOTION.policy+'"')) source=scaleSmilTimings(source,timeScale);
  source=source
    .replace(/data-art-direction="[^"]+"/, 'data-art-direction="'+PROFILE_ART_DIRECTION+'"')
    .replace(/data-render-contract="\d+"/, 'data-render-contract="'+PROFILE_RENDER_CONTRACT+'"')
    .replace(/\sdata-perceptual-motion-contract="[^"]*"/g,'')
    .replace(/\sdata-perceptual-time-scale="[^"]*"/g,'')
    .replace(/\sdata-perceptual-surface="[^"]*"/g,'')
    .replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs+
      ' data-perceptual-motion-contract="'+PROFILE_PERCEPTUAL_MOTION.policy+
      '" data-perceptual-time-scale="'+timeScale.toFixed(2)+'" data-perceptual-surface="'+surface+'">');
  const contrast=dark?PROFILE_PERCEPTUAL_MOTION.darkContrast:PROFILE_PERCEPTUAL_MOTION.lightContrast;
  const brightness=dark?PROFILE_PERCEPTUAL_MOTION.darkBrightness:PROFILE_PERCEPTUAL_MOTION.lightBrightness;
  const saturation=Math.min(PROFILE_PERCEPTUAL_MOTION.saturationCeiling,dark?.86:.78);
  const css=
    (dark?'svg[data-perceptual-motion-contract] > rect:first-of-type{fill:#010309}':'')+
    '[data-cosmic-atmosphere]{opacity:'+(dark?'.95':'.90')+'}'+
    '[data-volumetric-nebula]{filter:saturate('+Math.min(.78,saturation)+') contrast('+(contrast+.02).toFixed(2)+') brightness('+brightness+')}'+
    '[data-nebula-support-field]{filter:saturate('+Math.min(.74,saturation)+') contrast('+(contrast+.03).toFixed(2)+') brightness('+(brightness+.02).toFixed(2)+')}'+
    '[data-deep-field-object]{filter:saturate('+Math.min(.88,saturation+.02)+') contrast('+(contrast+.08).toFixed(2)+') brightness('+(brightness+.05).toFixed(2)+')}'+
    '[data-animated-starfield]{filter:saturate('+Math.min(.9,saturation+.02)+') contrast('+(contrast+.06).toFixed(2)+') brightness('+(brightness+.03).toFixed(2)+')}'+
    '[data-v57-gravity-field],[data-v57-galaxy-field],[data-v57-systems-field],[data-v57-research-field],[data-v57-collaboration-field],[data-v57-activity-field],[data-v57-observatory-field]{filter:contrast('+(contrast+.04).toFixed(2)+') brightness('+(brightness+.02).toFixed(2)+')}'+
    '[data-detail-cosmic-field]{filter:saturate('+Math.min(.84,saturation)+') contrast('+(contrast+.05).toFixed(2)+') brightness('+(brightness+.02).toFixed(2)+')}'+
    (transition?'[data-transition-particles]{opacity:'+(dark?'.62':'.54')+'}':'');
  return appendPerceptualStyle(source,css);
};
const rootContract=(source,surface)=>source.replace(/<svg\b([^>]*)>/,(_,attrs)=>{
  const clean=attrs
    .replace(/\sdata-art-v57="[^"]*"/g,'')
    .replace(/\sdata-art-surface="[^"]*"/g,'');
  return '<svg'+clean+' data-art-v57="'+PROFILE_RENDER_CONTRACT+'" data-art-surface="'+surface+'">';
});

const heroArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const cx=w*(mobile?.54:.70),cy=h*(mobile?.72:.50);
  const shadow=mobile?66:80;
  const photonR=shadow*(mobile?1.12:1.11);
  const diskRx=mobile?122:150;
  const emit={blue:p.blue,cyan:p.cyan,white:'#f7fbff',silver:'#d9e6f4',dim:'#7890ad',violet:p.violet};
  source=appendStyle(source,
    '[data-hero-primary-galaxy]{opacity:'+(mobile?'.10':'.13')+'}'+
    '[data-hero-secondary-population]{opacity:'+(mobile?'.27':'.31')+'}'+
    '[data-hero-background-population]{opacity:'+(mobile?'.22':'.25')+'}'+
    '[data-nebula-support-field^="hero"]{opacity:'+(mobile?'.30':'.34')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="far"]{opacity:'+(dark?'.20':'.13')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="mid"]{opacity:'+(dark?'.22':'.14')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="near"]{opacity:'+(dark?'.11':'.07')+'}'+
    '[data-cosmic-scale="galaxy"]{filter:saturate(.56) contrast(1.08)}'
  );
  const id='bh-'+(mobile?'m':'d')+'-'+(dark?'d':'l');
  const ccx=cx.toFixed(1),ccy=cy.toFixed(1);
  const defs='<defs>'+
    '<linearGradient id="'+id+'-rear" x1="0" y1=".6" x2="1" y2=".4"><stop offset="0" stop-color="'+emit.blue+'" stop-opacity=".08"/><stop offset=".5" stop-color="'+emit.silver+'" stop-opacity=".34"/><stop offset=".82" stop-color="'+emit.white+'" stop-opacity=".54"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".10"/></linearGradient>'+
    '<linearGradient id="'+id+'-lens" x1="0" y1=".72" x2="1" y2=".18"><stop offset="0" stop-color="'+emit.dim+'" stop-opacity=".12"/><stop offset=".38" stop-color="'+emit.cyan+'" stop-opacity=".34"/><stop offset=".70" stop-color="'+emit.silver+'" stop-opacity=".66"/><stop offset=".90" stop-color="'+emit.white+'" stop-opacity=".76"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".24"/></linearGradient>'+
    '<linearGradient id="'+id+'-near" x1="0" y1=".64" x2="1" y2=".30"><stop offset="0" stop-color="'+emit.blue+'" stop-opacity=".06"/><stop offset=".22" stop-color="'+emit.cyan+'" stop-opacity=".28"/><stop offset=".55" stop-color="'+emit.silver+'" stop-opacity=".66"/><stop offset=".78" stop-color="'+emit.white+'" stop-opacity=".92"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".26"/></linearGradient>'+
    '<linearGradient id="'+id+'-boost" x1="0" y1=".5" x2="1" y2=".5"><stop offset="0" stop-color="'+emit.cyan+'" stop-opacity=".08"/><stop offset=".54" stop-color="'+emit.silver+'" stop-opacity=".48"/><stop offset=".82" stop-color="'+emit.white+'" stop-opacity=".74"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".24"/></linearGradient>'+
    '<filter id="'+id+'-wide" x="-120%" y="-120%" width="340%" height="340%"><feGaussianBlur stdDeviation="'+(mobile?5.8:7.0)+'"/></filter>'+
    '<filter id="'+id+'-soft" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="'+(mobile?2.4:2.9)+'"/></filter>'+
    '<filter id="'+id+'-tight" x="-90%" y="-90%" width="280%" height="280%"><feGaussianBlur stdDeviation="'+(mobile?.8:1.0)+'"/></filter>'+
  '</defs>';

  const leftRear='M '+(cx-diskRx).toFixed(1)+' '+(cy+shadow*.16).toFixed(1)+' C '+(cx-diskRx*.58).toFixed(1)+' '+(cy+shadow*.10).toFixed(1)+' '+(cx-shadow*1.16).toFixed(1)+' '+(cy-shadow*.06).toFixed(1)+' '+(cx-shadow*.88).toFixed(1)+' '+(cy-shadow*.18).toFixed(1);
  const rightRear='M '+(cx+shadow*.88).toFixed(1)+' '+(cy-shadow*.20).toFixed(1)+' C '+(cx+shadow*1.16).toFixed(1)+' '+(cy-shadow*.08).toFixed(1)+' '+(cx+diskRx*.60).toFixed(1)+' '+(cy-shadow*.08).toFixed(1)+' '+(cx+diskRx).toFixed(1)+' '+(cy-shadow*.16).toFixed(1);
  const rear='<g data-accretion-disc="classic-near-far-disc-v17" data-disc-layer="rear" data-disc-flow="short-rear-stubs-v17" data-disc-geometry="classic-lensed-disc-v17">'+
    '<path d="'+leftRear+'" fill="none" stroke="url(#'+id+'-rear)" stroke-width="'+(mobile?15:18)+'" opacity=".10" filter="url(#'+id+'-wide)" stroke-linecap="round"/>'+
    '<path d="'+rightRear+'" fill="none" stroke="url(#'+id+'-rear)" stroke-width="'+(mobile?15:18)+'" opacity=".12" filter="url(#'+id+'-wide)" stroke-linecap="round"/>'+
    '<path d="'+leftRear+'" fill="none" stroke="url(#'+id+'-rear)" stroke-width="'+(mobile?4.4:5.2)+'" opacity=".34" filter="url(#'+id+'-soft)" stroke-linecap="round"/>'+
    '<path d="'+rightRear+'" fill="none" stroke="url(#'+id+'-rear)" stroke-width="'+(mobile?4.4:5.2)+'" opacity=".40" filter="url(#'+id+'-soft)" stroke-linecap="round"/>'+
  '</g>';

  const shadowBody='<g data-shadow="brightness-depression-v17" data-shadow-diameter="'+(shadow*2).toFixed(1)+'">'+
    '<ellipse cx="'+(cx-1.3).toFixed(1)+'" cy="'+(cy-.8).toFixed(1)+'" rx="'+shadow.toFixed(1)+'" ry="'+(shadow*.94).toFixed(1)+'" fill="#000000" opacity="1"/>'+
  '</g>';

  const crownOuter='M '+(cx-shadow*.96).toFixed(1)+' '+(cy-shadow*.08).toFixed(1)+
    ' C '+(cx-shadow*.72).toFixed(1)+' '+(cy-shadow*.86).toFixed(1)+' '+(cx+shadow*.12).toFixed(1)+' '+(cy-shadow*1.02).toFixed(1)+' '+(cx+shadow*.90).toFixed(1)+' '+(cy-shadow*.16).toFixed(1)+
    ' C '+(cx+shadow*.96).toFixed(1)+' '+(cy-shadow*.10).toFixed(1)+' '+(cx+shadow*.99).toFixed(1)+' '+(cy-shadow*.06).toFixed(1)+' '+(cx+shadow*.98).toFixed(1)+' '+(cy-shadow*.02).toFixed(1);
  const crownInner='L '+(cx+shadow*.82).toFixed(1)+' '+(cy-shadow*.05).toFixed(1)+
    ' C '+(cx+shadow*.76).toFixed(1)+' '+(cy-shadow*.16).toFixed(1)+' '+(cx+shadow*.66).toFixed(1)+' '+(cy-shadow*.28).toFixed(1)+' '+(cx+shadow*.54).toFixed(1)+' '+(cy-shadow*.38).toFixed(1)+
    ' C '+(cx+shadow*.06).toFixed(1)+' '+(cy-shadow*.76).toFixed(1)+' '+(cx-shadow*.52).toFixed(1)+' '+(cy-shadow*.70).toFixed(1)+' '+(cx-shadow*.78).toFixed(1)+' '+(cy-shadow*.07).toFixed(1)+' Z';
  const crownPath=crownOuter+crownInner;
  const crown='<g data-gravitational-lens="'+PROFILE_AESTHETIC_CONTRACT.lensing+'" data-lensed-crown="flattened-post-shadow-arch-v17" data-lens-order="after-shadow-v17">'+
    '<path d="'+crownPath+'" fill="url(#'+id+'-lens)" opacity=".16" filter="url(#'+id+'-wide)"/>'+
    '<path d="'+crownPath+'" fill="url(#'+id+'-lens)" opacity=".50" filter="url(#'+id+'-soft)"/>'+
  '</g>';

  const nearOuter='M '+(cx-diskRx).toFixed(1)+' '+(cy+shadow*.34).toFixed(1)+
    ' C '+(cx-diskRx*.58).toFixed(1)+' '+(cy+shadow*.34).toFixed(1)+' '+(cx-shadow*1.08).toFixed(1)+' '+(cy+shadow*.40).toFixed(1)+' '+(cx-shadow*.70).toFixed(1)+' '+(cy+shadow*.50).toFixed(1)+
    ' C '+(cx-shadow*.16).toFixed(1)+' '+(cy+shadow*.62).toFixed(1)+' '+(cx+shadow*.34).toFixed(1)+' '+(cy+shadow*.58).toFixed(1)+' '+(cx+shadow*.78).toFixed(1)+' '+(cy+shadow*.42).toFixed(1)+
    ' C '+(cx+shadow*1.10).toFixed(1)+' '+(cy+shadow*.30).toFixed(1)+' '+(cx+diskRx*.60).toFixed(1)+' '+(cy+shadow*.20).toFixed(1)+' '+(cx+diskRx).toFixed(1)+' '+(cy+shadow*.14).toFixed(1);
  const nearInner='L '+(cx+diskRx).toFixed(1)+' '+(cy+shadow*.30).toFixed(1)+
    ' C '+(cx+diskRx*.58).toFixed(1)+' '+(cy+shadow*.30).toFixed(1)+' '+(cx+shadow*1.06).toFixed(1)+' '+(cy+shadow*.38).toFixed(1)+' '+(cx+shadow*.74).toFixed(1)+' '+(cy+shadow*.50).toFixed(1)+
    ' C '+(cx+shadow*.30).toFixed(1)+' '+(cy+shadow*.66).toFixed(1)+' '+(cx-shadow*.20).toFixed(1)+' '+(cy+shadow*.72).toFixed(1)+' '+(cx-shadow*.72).toFixed(1)+' '+(cy+shadow*.62).toFixed(1)+
    ' C '+(cx-shadow*1.10).toFixed(1)+' '+(cy+shadow*.54).toFixed(1)+' '+(cx-diskRx*.58).toFixed(1)+' '+(cy+shadow*.52).toFixed(1)+' '+(cx-diskRx).toFixed(1)+' '+(cy+shadow*.52).toFixed(1)+' Z';
  const nearPath=nearOuter+nearInner;
  const near='<g data-disc-layer="near" data-near-side-band="broad-foreground-band-v17">'+
    '<path d="'+nearPath+'" fill="url(#'+id+'-near)" opacity=".22" filter="url(#'+id+'-wide)"/>'+
    '<path d="'+nearPath+'" fill="url(#'+id+'-near)" opacity=".82" filter="url(#'+id+'-soft)"/>'+
  '</g>';

  const boostPath='M '+(cx+shadow*.18).toFixed(1)+' '+(cy+shadow*.60).toFixed(1)+' C '+(cx+shadow*.44).toFixed(1)+' '+(cy+shadow*.58).toFixed(1)+' '+(cx+shadow*.72).toFixed(1)+' '+(cy+shadow*.48).toFixed(1)+' '+(cx+diskRx*.64).toFixed(1)+' '+(cy+shadow*.24).toFixed(1);
  const photon='<g data-photon-ring="'+PROFILE_AESTHETIC_CONTRACT.photonRing+'" data-photon-ring-diameter="'+(photonR*2).toFixed(1)+'" data-doppler-crescent="integrated-right-band-v17" data-photon-geometry="integrated-near-band-v17">'+
    '<path d="'+boostPath+'" fill="none" stroke="url(#'+id+'-boost)" stroke-width="'+(mobile?5.2:6.4)+'" opacity=".38" filter="url(#'+id+'-soft)" stroke-linecap="round"/>'+
  '</g>';

  const coreBody='<g data-black-hole-core="'+PROFILE_AESTHETIC_CONTRACT.heroCore+'" data-black-hole-visibility="'+PROFILE_AESTHETIC_CONTRACT.visibility+'" data-black-hole-center-x="'+ccx+'" data-black-hole-center-y="'+ccy+'" data-black-hole-motion="flattened-lensed-disc-flow-v17" data-aesthetic-contract="'+PROFILE_AESTHETIC_CONTRACT.policy+'">'+defs+rear+shadowBody+crown+near+photon+'</g>';
  return replaceMarker(source,'hero-black-hole',coreBody);
};

const galaxyArt=(source,dark,mobile)=>{
  const {w,h}=box(source),cx=w*.5,cy=h*(mobile?.52:.50);
  source=appendStyle(source,
    '[data-volumetric-nebula="galaxy"]{opacity:'+(dark?'.64':'.48')+';filter:saturate(.76) contrast(1.16)}'+
    '[data-nebula-support-field="galaxy"]{opacity:'+(dark?'.48':'.37')+';filter:saturate(.70)}'+
    '[data-galaxy-core]{opacity:'+(mobile?'.68':'.74')+'}'+
    '[data-galaxy-rotation]{opacity:.94}'+
    '[data-galaxy-dust-lane]{opacity:.80;filter:saturate(.66) contrast(1.14)}'
  );
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-galaxy-color-grade="[^"]*"/g,'')+' data-galaxy-color-grade="'+PROFILE_AESTHETIC_CONTRACT.galaxyGrade+'">');
  source=source.replaceAll('ORBIT 01','FIELD 01').replaceAll('ORBIT 02','FIELD 02').replaceAll('ORBIT 03','FIELD 03').replaceAll('ORBIT 04','FIELD 04');
  const curves=[
    ['M '+(w*.04).toFixed(1)+' '+(h*.36).toFixed(1)+' C '+(w*.28).toFixed(1)+' '+(h*.24).toFixed(1)+' '+(w*.66).toFixed(1)+' '+(h*.29).toFixed(1)+' '+(w*.96).toFixed(1)+' '+(h*.41).toFixed(1),'#dce9ff','.060'],
    ['M '+(w*.02).toFixed(1)+' '+(h*.55).toFixed(1)+' C '+(w*.30).toFixed(1)+' '+(h*.66).toFixed(1)+' '+(w*.64).toFixed(1)+' '+(h*.61).toFixed(1)+' '+(w*.98).toFixed(1)+' '+(h*.48).toFixed(1),'#739bd6','.052'],
    ['M '+(w*.18).toFixed(1)+' '+(h*.18).toFixed(1)+' C '+(w*.42).toFixed(1)+' '+(h*.34).toFixed(1)+' '+(w*.62).toFixed(1)+' '+(h*.70).toFixed(1)+' '+(w*.88).toFixed(1)+' '+(h*.78).toFixed(1),'#777aa8','.038']
  ].map((row,i)=>'<path d="'+row[0]+'" fill="none" stroke="'+row[1]+'" stroke-width="'+(i===0?.72:.56)+'" opacity="'+row[2]+'" stroke-linecap="round" stroke-dasharray="'+(i===0?'10 34':'7 42')+'"><animate attributeName="stroke-dashoffset" values="0;-'+(72+i*24)+'" dur="'+(30+i*8)+'s" repeatCount="indefinite"/></path>').join('');
  const coreVeil='<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*(mobile?.205:.18)).toFixed(1)+'" ry="'+(h*(mobile?.060:.054)).toFixed(1)+'" fill="#b8d3ff" opacity="'+(dark?'.060':'.042')+'"/>';
  return replaceMarker(source,'galaxy-field','<g data-v57-galaxy-field="'+PROFILE_AESTHETIC_CONTRACT.galaxyField+'" data-galaxy-grade="'+PROFILE_AESTHETIC_CONTRACT.galaxyGrade+'">'+curves+coreVeil+'</g>');
};

const systemsArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const repos=(DATA.repositories?.source||[]).slice().sort((a,b)=>Date.parse(a.createdAt||a.created_at||'')-Date.parse(b.createdAt||b.created_at||'')).slice(0,mobile?6:8);
  const paths=repos.slice(0,mobile?3:4).map((repo,i)=>{
    const y=h*(.28+i*.15), bend=h*(.035+i*.01), color=i%2?p.violet:p.blue;
    const d='M '+(w*.06).toFixed(1)+' '+y.toFixed(1)+' C '+(w*.30).toFixed(1)+' '+(y-bend).toFixed(1)+' '+(w*.66).toFixed(1)+' '+(y+bend).toFixed(1)+' '+(w*.94).toFixed(1)+' '+(y-bend*.18).toFixed(1);
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(mobile?.68:.82)+'" opacity="'+(.090+i*.028).toFixed(3)+'" stroke-dasharray="'+(2+i)+' '+(19+i*5)+'" data-system-shear="'+esc(repo.name||repo.repository||i)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(52+i*15)+'" dur="'+(20+i*6)+'s" repeatCount="indefinite"/></path>';
  }).join('');
  const horizon='<line x1="'+(w*.06).toFixed(1)+'" y1="'+(h*.82).toFixed(1)+'" x2="'+(w*.94).toFixed(1)+'" y2="'+(h*.82).toFixed(1)+'" stroke="'+p.cyan+'" stroke-width=".55" opacity=".095" stroke-dasharray="1 13"><animate attributeName="stroke-dashoffset" values="0;-36" dur="24s" repeatCount="indefinite"/></line>';
  return replaceMarker(source,'systems-spacetime-shear','<g data-v57-systems-field="spacetime-shear">'+paths+horizon+'</g>');
};

const researchArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const signals=(DATA.researchSignals||[]).slice().sort((a,b)=>finite(b.score)-finite(a.score)).slice(0,mobile?5:8);
  const max=Math.max(1,...signals.map(s=>finite(s.score)));
  const paths=signals.map((signal,i)=>{
    const q=clamp(finite(signal.score)/max), y=h*(.28+(i/Math.max(1,signals.length-1))*.48);
    const amp=h*(.035+.055*q), x0=w*(mobile?.17:.24),x1=w*.96;
    const d='M '+x0.toFixed(1)+' '+y.toFixed(1)+' C '+(w*.46).toFixed(1)+' '+(y-amp).toFixed(1)+' '+(w*.70).toFixed(1)+' '+(y+amp).toFixed(1)+' '+x1.toFixed(1)+' '+(y-amp*.28).toFixed(1);
    const color=i%3===0?p.cyan:i%3===1?p.blue:p.violet;
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(.72+q*1.08).toFixed(2)+'" opacity="'+(.090+q*.110).toFixed(3)+'" stroke-dasharray="'+(2+i%3)+' '+(20+i*2)+'" data-spectral-signal="'+esc(signal.slug)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(50+i*8)+'" dur="'+(24+i*3)+'s" repeatCount="indefinite"/></path>';
  }).join('');
  return replaceMarker(source,'research-filaments','<g data-v57-research-field="spectral-filaments">'+paths+'</g>');
};

const footprintArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const repos=(DATA.contributions?.collaboration?.repositories||[]).slice().sort((a,b)=>finite(b.total)-finite(a.total)).slice(0,mobile?4:6);
  const totals={
    commits:repos.reduce((s,r)=>s+finite(r.commits),0),
    prs:repos.reduce((s,r)=>s+finite(r.pullRequests),0),
    reviews:repos.reduce((s,r)=>s+finite(r.reviews),0)
  };
  const maxType=Math.max(1,totals.commits,totals.prs,totals.reviews);
  const sources=[
    {y:h*(mobile?.43:.46),v:totals.commits,c:p.blue},
    {y:h*(mobile?.60:.58),v:totals.prs,c:p.violet},
    {y:h*(mobile?.77:.70),v:totals.reviews,c:p.cyan}
  ];
  const river=sources.map((s,i)=>{
    const width=(mobile?1.55:1.15)+(mobile?7.4:6.2)*clamp(s.v/maxType), y2=h*((mobile?.57:.54)+i*(mobile?.075:.035));
    const d='M '+(w*.20).toFixed(1)+' '+s.y.toFixed(1)+' C '+(w*.39).toFixed(1)+' '+(s.y-h*.08).toFixed(1)+' '+(w*.58).toFixed(1)+' '+(y2+h*.09).toFixed(1)+' '+(w*.76).toFixed(1)+' '+y2.toFixed(1);
    return '<path d="'+d+'" fill="none" stroke="'+s.c+'" stroke-width="'+width.toFixed(2)+'" opacity="'+(.110+.145*clamp(s.v/maxType)).toFixed(3)+'" stroke-linecap="round"/><path d="'+d+'" fill="none" stroke="'+s.c+'" stroke-width=".7" opacity=".38" stroke-dasharray="3 16"><animate attributeName="stroke-dashoffset" values="0;-76" dur="'+(14+i*4)+'s" repeatCount="indefinite"/></path><circle r="'+(mobile?1.1:1.4)+'" fill="'+s.c+'" opacity=".76"><animateMotion path="'+d+'" dur="'+(10+i*3)+'s" repeatCount="indefinite" begin="-'+(i*2.1)+'s"/></circle>';
  }).join('');
  const maxRepo=Math.max(1,...repos.map(r=>finite(r.total)));
  const nodes=repos.map((repo,i)=>{
    const a=(i/Math.max(1,repos.length))*Math.PI*2-.5, rx=w*(mobile?.18:.105),ry=h*(mobile?.15:.15);
    const cx=w*(mobile?.76:.86),cy=h*(mobile?.70:.64),x=cx+Math.cos(a)*rx,y=cy+Math.sin(a)*ry;
    const r=1.7+3.3*Math.sqrt(clamp(finite(repo.total)/maxRepo));
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(2)+'" fill="'+(i%3===0?p.cyan:i%3===1?p.violet:p.blue)+'" opacity=".56" data-collaboration-node="'+esc(repo.repository)+'"><animate attributeName="opacity" values=".22;.72;.22" dur="'+(8+i*1.7)+'s" repeatCount="indefinite"/></circle>';
  }).join('');
  return replaceMarker(source,'collaboration-river','<g data-v57-collaboration-field="stellar-river">'+river+nodes+'</g>');
};

const activityArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const events=(DATA.contributions?.collaboration?.recentPullRequests||[]).slice(0,mobile?8:14);
  const times=events.map(e=>Date.parse(e.occurredAt||e.mergedAt||e.createdAt||'')).filter(Number.isFinite);
  const now=Date.now(), fallbackLo=now-7*86400000;
  const lo=times.length?Math.min(...times):fallbackLo, hi=times.length?Math.max(...times):now, span=Math.max(1,hi-lo);
  const trails=events.map((event,i)=>{
    const t=Date.parse(event.occurredAt||event.mergedAt||event.createdAt||'')||lo;
    const x=w*(.10+.82*((t-lo)/span)), lane=i%2, y=h*(lane?.69:.43)+(i%4-1.5)*h*.025;
    const len=w*(mobile?.035:.05)*(String(event.state||'').toUpperCase()==='MERGED'?1.15:.72);
    const color=String(event.state||'').toUpperCase()==='MERGED'?p.cyan:p.violet;
    const tick=(mobile?2.4:3.2);
    return '<g data-activity-pulse="'+esc(event.repository||'')+'"><line x1="'+(x-len).toFixed(1)+'" y1="'+(y+len*.12).toFixed(1)+'" x2="'+(x+len*.22).toFixed(1)+'" y2="'+(y-len*.08).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.72:.92)+'" opacity=".26"><animate attributeName="opacity" values=".06;.42;.06" dur="'+(7+i%6*1.6)+'s" repeatCount="indefinite"/></line><line x1="'+(x-tick).toFixed(1)+'" y1="'+(y+tick*.45).toFixed(1)+'" x2="'+(x+tick).toFixed(1)+'" y2="'+(y-tick*.45).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.88:1.08)+'" opacity=".60"/></g>';
  }).join('');
  const rails='<g data-activity-lane-rails="dual-chronology-v2">'+
    '<line x1="'+(w*.08).toFixed(1)+'" y1="'+(h*.43).toFixed(1)+'" x2="'+(w*.95).toFixed(1)+'" y2="'+(h*.43).toFixed(1)+'" stroke="'+p.blue+'" stroke-width="'+(mobile?.9:1.1)+'" opacity=".16"/>'+
    '<line x1="'+(w*.08).toFixed(1)+'" y1="'+(h*.69).toFixed(1)+'" x2="'+(w*.95).toFixed(1)+'" y2="'+(h*.69).toFixed(1)+'" stroke="'+p.violet+'" stroke-width="'+(mobile?.9:1.1)+'" opacity=".16"/>'+
  '</g>';
  const beacons=events.map((event,i)=>{
    const t=Date.parse(event.occurredAt||event.mergedAt||event.createdAt||'')||lo;
    const x=w*(.10+.82*((t-lo)/span)), lane=i%2, y=h*(lane?.69:.43);
    const color=String(event.state||'').toUpperCase()==='MERGED'?p.cyan:p.violet;
    const r=mobile?2.0:2.6;
    const d='M '+x.toFixed(1)+' '+(y-r).toFixed(1)+' L '+(x+r).toFixed(1)+' '+y.toFixed(1)+' L '+x.toFixed(1)+' '+(y+r).toFixed(1)+' L '+(x-r).toFixed(1)+' '+y.toFixed(1)+' Z';
    return '<path d="'+d+'" fill="'+color+'" opacity=".42" data-activity-lane-beacon="'+i+'" data-activity-beacon-shape="diamond-v1"><animate attributeName="opacity" values=".22;.66;.22" dur="'+(6+i%5*1.2)+'s" repeatCount="indefinite"/></path>';
  }).join('');
  return replaceMarker(source,'activity-meteor-field','<g data-v57-activity-field="temporal-meteors">'+rails+trails+beacons+'</g>');
};

const observatoryArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark),repos=(DATA.repositories?.source||[]).slice().sort((a,b)=>finite(b.stars)-finite(a.stars)).slice(0,6);
  source=appendStyle(source,
    '[data-observatory-metric] line{opacity:.50}'+
    '[data-repo-distribution]{opacity:.94}'+
    '[data-repo-distribution] line{opacity:.65}'+
    '[data-current-adoption-constellation]{opacity:.97}'
  );
  const cx=w*(mobile?.68:.82),cy=h*(mobile?.76:.74),max=Math.max(1,...repos.map(r=>finite(r.stars)+finite(r.forks)*.7));
  const rings=[.10,.16,.22,.31].map((r,i)=>
    '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*r).toFixed(1)+'" ry="'+(h*r*(i===3?.25:.42)).toFixed(1)+'" fill="none" stroke="'+(i%2?p.violet:p.blue)+'" stroke-width="'+(i===3?'.55':'.7')+'" opacity="'+(.100+i*.035).toFixed(3)+'" stroke-dasharray="'+(2+i*2)+' '+(15+i*7)+'" transform="rotate('+(i===3?-9:0)+' '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(48+i*20)+'" dur="'+(20+i*8)+'s" repeatCount="indefinite"/></ellipse>'
  ).join('');
  const nodes=repos.map((repo,i)=>{
    const a=(i/repos.length)*Math.PI*2-.4,x=cx+Math.cos(a)*w*(mobile?.23:.17),y=cy+Math.sin(a)*h*(mobile?.14:.095),q=clamp((finite(repo.stars)+finite(repo.forks)*.7)/max);
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(1.7+4.2*Math.sqrt(q)).toFixed(2)+'" fill="'+(i%3===0?p.cyan:i%3===1?p.violet:p.blue)+'" opacity="'+(.32+.48*q).toFixed(3)+'" data-observation-node="'+esc(repo.name)+'"><animate attributeName="r" values="'+(1.3+3.2*Math.sqrt(q)).toFixed(2)+';'+(2.1+4.6*Math.sqrt(q)).toFixed(2)+';'+(1.3+3.2*Math.sqrt(q)).toFixed(2)+'" dur="'+(9+i*1.9)+'s" repeatCount="indefinite"/></circle>';
  }).join('');
  const sweep='<line x1="'+(cx-w*.20).toFixed(1)+'" y1="'+cy.toFixed(1)+'" x2="'+(cx+w*.20).toFixed(1)+'" y2="'+cy.toFixed(1)+'" stroke="'+p.cyan+'" stroke-width=".9" opacity=".20"><animateTransform attributeName="transform" type="rotate" values="-12 '+cx.toFixed(1)+' '+cy.toFixed(1)+';12 '+cx.toFixed(1)+' '+cy.toFixed(1)+';-12 '+cx.toFixed(1)+' '+cy.toFixed(1)+'" dur="17s" repeatCount="indefinite"/></line>';
  return replaceMarker(source,'observatory-lens','<g data-v57-observatory-field="lensing-array">'+rings+nodes+sweep+'</g>');
};

const specs=[
  {test:/^profile-header(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'hero',render:heroArt},
  {test:/^profile-galaxy(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'galaxy',render:galaxyArt},
  {test:/^profile-systems(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'systems',render:systemsArt},
  {test:/^profile-research(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'research',render:researchArt},
  {test:/^profile-footprint(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'open-source',render:footprintArt},
  {test:/^profile-activity(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'activity',render:activityArt},
  {test:/^profile-observatory(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/,surface:'observatory',render:observatoryArt}
];

const files=await fs.readdir(ASSETS);
let changed=0;
for(const file of files){
  const spec=specs.find(row=>row.test.test(file));
  if(!spec) continue;
  const full=path.join(ASSETS,file);
  let source=await fs.readFile(full,'utf8');
  const dark=/-dark\.svg$/.test(file);
  const mobile=/-mobile(?:-zh)?-(?:dark|light)\.svg$/.test(file);
  if(source.includes('data-art-v57="'+PROFILE_RENDER_CONTRACT+'"')) continue;
  source=rootContract(source,spec.surface);
  source=spec.render(source,dark,mobile);
  source=perceptualPass(source,{dark,mobile,surface:spec.surface});
  source=visualPolishPass(source,{dark,mobile,surface:spec.surface});
  await fs.writeFile(full,source);
  changed++;
}

let transitions=0;
for(const file of files){
  if(!/^profile-(?:(?:open|galaxy|research|activity|adoption)-)?horizon(?:-zh)?-(?:dark|light)\.svg$/.test(file)) continue;
  const full=path.join(ASSETS,file);
  let source=await fs.readFile(full,'utf8');
  const dark=/-dark\.svg$/.test(file);
  if(source.includes('data-perceptual-motion-contract="'+PROFILE_PERCEPTUAL_MOTION.policy+'"')) continue;
  source=perceptualPass(source,{dark,transition:true,surface:'transition'});
  source=visualPolishPass(source,{dark,mobile:false,surface:'transition'});
  await fs.writeFile(full,source);
  transitions++;
}

const detailStems=new Set([
  'archive','capabilities','research-mosaic','topology','contrib','contrib3d','terrain',
  'trajectory','metrics','stars','milestones','cadence','console','name','publications','ticker'
]);
let detailSurfaces=0;
for(const file of files){
  const match=file.match(/^profile-(.+?)(?:-mobile)?(?:-zh)?-(dark|light)\.svg$/);
  if(!match) continue;
  const stem=match[1];
  if(!detailStems.has(stem)) continue;
  const full=path.join(ASSETS,file);
  let source=await fs.readFile(full,'utf8');
  if(source.includes('data-perceptual-motion-contract="'+PROFILE_PERCEPTUAL_MOTION.policy+'"')) continue;
  const dark=match[2]==='dark';
  const mobile=/-mobile(?:-zh)?-(?:dark|light)\.svg$/.test(file);
  source=perceptualPass(source,{dark,mobile,surface:stem==='archive'?'long':'detail'});
  source=visualPolishPass(source,{dark,mobile,surface:stem});
  source=detailLayoutPass(source,{stem,dark,mobile,file});
  await fs.writeFile(full,source);
  detailSurfaces++;
}


const typographyClassForFile=file=>{
  let stem=String(file||'')
    .replace(/^profile-/,'')
    .replace(/-(?:dark|light)\.svg$/,'')
    .replace(/-zh$/,'')
    .replace(/-mobile$/,'');
  if(stem==='header') return 'hero';
  if(stem==='navigation') return 'navigation';
  if(PROFILE_TYPOGRAPHY.primaryStems.includes(stem)) return 'primary';
  if(PROFILE_TYPOGRAPHY.compactStems.includes(stem)) return 'compact';
  if(PROFILE_TYPOGRAPHY.detailStems.includes(stem)) return 'detail';
  return 'detail';
};
const applyTypographyContract=(source,file)=>{
  const sizes=[...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match=>Number(match[1]))
    .filter(Number.isFinite);
  if(!sizes.length) return source;
  const mobile=/-mobile(?:-zh)?-(?:dark|light)\.svg$/.test(file);
  const device=mobile?'mobile':'desktop';
  const klass=typographyClassForFile(file);
  const floor=Number(PROFILE_TYPOGRAPHY.sourceFloor?.[klass]?.[device]||12);
  source=source.replace(/<text\b([^>]*)>/g,(whole,attrs)=>{
    const hit=attrs.match(/font-size="(\d+(?:\.\d+)?)"/);
    if(!hit) return whole;
    const n=Number(hit[1]);
    const localFloor=floor;
    const next=Math.max(localFloor,n);
    return '<text'+attrs.replace(/font-size="\d+(?:\.\d+)?"/,'font-size="'+next.toFixed(Number.isInteger(next)?0:1)+'"')+'>';
  });
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>{
    const clean=attrs
      .replace(/\sdata-typography-contract="[^"]*"/g,'')
      .replace(/\sdata-typography-class="[^"]*"/g,'')
      .replace(/\sdata-typography-device="[^"]*"/g,'')
      .replace(/\sdata-typography-source-floor="[^"]*"/g,'');
    return '<svg'+clean+
      ' data-typography-contract="'+PROFILE_TYPOGRAPHY.policy+
      '" data-typography-class="'+klass+
      '" data-typography-device="'+device+
      '" data-typography-source-floor="'+floor+'">';
  });
  return source;
};

let typographySurfaces=0;
for(const file of files){
  if(!/^profile-.+-(?:dark|light)\.svg$/.test(file)) continue;
  const full=path.join(ASSETS,file);
  let source=await fs.readFile(full,'utf8');
  if(!/font-size="\d/.test(source)) continue;
  source=applyTypographyContract(source,file);
  await fs.writeFile(full,source);
  typographySurfaces++;
}


const normalizeSemantic=value=>String(value??'')
  .replace(/&amp;/g,'&')
  .replace(/&lt;/g,'<')
  .replace(/&gt;/g,'>')
  .replace(/[-_/]+/g,' ')
  .replace(/[^\p{L}\p{N}+#. ]+/gu,' ')
  .replace(/\s+/g,' ')
  .trim()
  .toLowerCase();

const semanticKeywords=(()=>{
  const out=[];
  const seen=new Set();
  const push=(value,kind,priority)=>{
    const label=String(value??'').trim();
    const norm=normalizeSemantic(label);
    if(!norm||norm.length<PROFILE_SEMANTIC_EMPHASIS.minKeywordLength||seen.has(kind+'|'+norm)) return;
    seen.add(kind+'|'+norm);
    out.push({label,norm,kind,priority});
  };
  for(const lane of ['building','shipping','contributing']){
    const repo=DATA?.now?.[lane]?.repository;
    if(repo) push(repo,'live',100);
  }
  for(const repo of (DATA?.repositories?.source||[]).slice(0,10)) push(repo?.name,'project',80);
  for(const item of (DATA?.researchSignals||[]).slice(0,10)){
    const slug=typeof item==='string'?item:item?.slug;
    if(slug) push(String(slug).replace(/[-_]+/g,' '),'research',70);
  }
  const techCount=new Map();
  for(const info of Object.values(DATA?.platform?.technologies||{})){
    for(const tech of info?.technologies||[]) techCount.set(tech,(techCount.get(tech)||0)+1);
  }
  for(const [tech] of [...techCount.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,12)){
    push(tech,'technology',60);
  }
  return out.sort((a,b)=>b.priority-a.priority||b.norm.length-a.norm.length);
})();

const semanticWeight=kind=>({
  live:PROFILE_SEMANTIC_EMPHASIS.liveWeight,
  project:PROFILE_SEMANTIC_EMPHASIS.projectWeight,
  research:PROFILE_SEMANTIC_EMPHASIS.researchWeight,
  technology:PROFILE_SEMANTIC_EMPHASIS.technologyWeight
}[kind]||720);

const applySemanticEmphasis=(source,file)=>{
  const dark=/-dark\.svg$/.test(file);
  const p=palette(dark);
  const emphasisColor=kind=>kind==='live'||kind==='project'
    ? p.cyan
    : kind==='research'
      ? p.violet
      : p.blue;
  let count=0;
  source=source.replace(/<text\b([^>]*)>([^<]+)<\/text>/g,(whole,attrs,body)=>{
    if(count>=PROFILE_SEMANTIC_EMPHASIS.maxPerSurface) return whole;
    const normalized=normalizeSemantic(body);
    if(!normalized) return whole;
    const hit=semanticKeywords.find(item=>
      normalized===item.norm ||
      (item.norm.length>=5 && (normalized.startsWith(item.norm+' ') || normalized.endsWith(' '+item.norm) || normalized.includes(' '+item.norm+' ')))
    );
    if(!hit) return whole;
    count++;
    const color=emphasisColor(hit.kind);
    let next=attrs
      .replace(/\sdata-semantic-emphasis="[^"]*"/g,'')
      .replace(/\sfill="[^"]*"/g,'')
      .replace(/\sfont-weight="[^"]*"/g,'')
      .replace(/\sstroke="[^"]*"/g,'')
      .replace(/\sstroke-opacity="[^"]*"/g,'')
      .replace(/\sstroke-width="[^"]*"/g,'')
      .replace(/\sletter-spacing="[^"]*"/g,'')
      .replace(/\spaint-order="[^"]*"/g,'');
    next+=' data-semantic-emphasis="'+hit.kind+'" data-semantic-tier="'+(hit.kind==='live'?'primary':hit.kind==='project'?'primary':'secondary')+'" fill="'+color+'" font-weight="'+semanticWeight(hit.kind)+'" letter-spacing="'+(hit.kind==='live'||hit.kind==='project'?'.16':'.08')+'" paint-order="stroke" stroke="'+color+'" stroke-opacity=".07" stroke-width=".30"';
    return '<text'+next+'>'+body+'</text>';
  });
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>{
    const clean=attrs
      .replace(/\sdata-semantic-emphasis-contract="[^"]*"/g,'')
      .replace(/\sdata-semantic-emphasis-count="[^"]*"/g,'');
    return '<svg'+clean+
      ' data-semantic-emphasis-contract="'+PROFILE_SEMANTIC_EMPHASIS.policy+
      '" data-semantic-emphasis-count="'+count+'">';
  });
  return {source,count};
};

let semanticSurfaces=0;
let semanticHits=0;
for(const file of files){
  if(!/^profile-.+-(?:dark|light)\.svg$/.test(file)) continue;
  const full=path.join(ASSETS,file);
  let source=await fs.readFile(full,'utf8');
  if(!/<text\b/.test(source)||source.includes('data-semantic-emphasis-contract="'+PROFILE_SEMANTIC_EMPHASIS.policy+'"')) continue;
  const result=applySemanticEmphasis(source,file);
  await fs.writeFile(full,result.source);
  semanticSurfaces++;
  semanticHits+=result.count;
}


// One shared editorial treatment; live data geometry and all original cosmic layers are retained.
const atelier = Object.fromEntries(await Promise.all(['structure','manifold','construction'].flatMap(name=>['dark','light'].map(async theme=>[
  name+'-'+theme,(await fs.readFile(path.join(ASSETS,'art',name+'-'+theme+'.png'))).toString('base64')
]))));
const sans='-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Arial,sans-serif';
const serif='Georgia,Times New Roman,Noto Serif,serif';
const artImage=(name,theme,x,y,w,h)=>'<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,'+atelier[name+'-'+theme]+'"/>';
const editorialAtelier=(source,file)=>{
  if(!/^profile-.+-(?:dark|light)\.svg$/.test(file))return source;
  const dark=/-dark\.svg$/.test(file),theme=dark?'dark':'light';
  const p=dark?{bg:'#101012',ink:'#f5f3ef',muted:'#b7b7b4',line:'#b7b7b4',gold:'#c4a67b',teal:'#82a4ab'}:{bg:'#f6f5f2',ink:'#222224',muted:'#56565a',line:'#c6c4c0',gold:'#8a633a',teal:'#3f6b73'};
  const hero=/^profile-header(?:-mobile)?(?:-zh)?-(?:dark|light)\.svg$/.test(file);
  const zh=/-zh-/.test(file),mobile=/-mobile-/.test(file);
  // Apply the theme only to decorative fields; never recolor actual quantitative encodings.
  const css='<style data-atelier-grade="true">'+
    (hero?'svg > rect:first-of-type{fill:#101012 !important}':'svg > rect:first-of-type{fill:'+p.bg+' !important}')+
    '[data-cosmic-atmosphere]{opacity:'+(hero?'.72':'.34')+' !important}'+
    '[data-volumetric-nebula],[data-nebula-support-field],[data-deep-field-object],[data-animated-starfield],[data-detail-cosmic-field]{filter:saturate('+(hero?'.38':'.25')+') !important}'+
    '[data-chrome] line{opacity:.60 !important}'+
    '</style>';
  source=source.replace(/<style data-atelier-grade="true">[\s\S]*?<\/style>/g,'');
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-atelier="[^"]*"/g,'')+' data-atelier="mathematical-structure-v1">'+css);
  if(/^profile-research(?:-zh)?-(?:dark|light)\.svg$/.test(file)) source=source.replace(/(translate\([\d.]+ 176\) rotate\()-52(\))/g,'$1-30$2');
  // Keep the original hero's dimensions and dense cosmic animation intact. Extend the canvas once
  // with a second, integrated editorial register: abstract structure -> nature -> construction.
  if(hero&&!source.includes('data-atelier-register="structure"')){
    const {w,h}=box(source),band=Math.round(h*.66),total=h+band;
    const title=zh?'数学结构':'Mathematical structure';
    const subtitle=zh?'发现自然中的结构，构造人工系统。':'Discover structure in nature. Construct systems.';
    const label=zh?'对象 · 关系 · 变换':'OBJECTS  /  RELATIONS  /  TRANSFORMATIONS';
    const note=zh?'三叶结 · 轨道 · 空间格点':'TREFOIL  /  ORBITS  /  LATTICE';
    const tx=mobile?34:60,ty=h+(mobile?62:74);
    const imageW=mobile?w*.43:w*.48,imageH=band*.92,imageX=w-imageW-tx,imageY=h+band*.04;
    const tw=imageX-tx-18;
    const titleSize=mobile?31:37, subSize=mobile?22:23;
    const text=(x,y,v,fill,size,font,extra='')=>'<text x="'+x+'" y="'+y+'" fill="'+fill+'" font-size="'+size+'" font-family="'+font+'" '+extra+'>'+esc(v)+'</text>';
    let body='<g data-atelier-register="structure"><rect x="0" y="'+h+'" width="'+w+'" height="'+band+'" fill="'+p.bg+'"/>';
    body+='<line x1="'+tx+'" y1="'+(h+25)+'" x2="'+(w-tx)+'" y2="'+(h+25)+'" stroke="'+p.line+'"/>';
    body+=text(tx,ty,zh?'结构 / 01':'STRUCTURE / 01',p.muted,mobile?20:17,sans,'font-weight="650" letter-spacing="1.4"');
    body+=text(tx,ty+46,title,p.ink,titleSize,serif,'font-weight="600"'+(!mobile?'':' textLength="'+Math.min(tw,title.length*19)+'" lengthAdjust="spacingAndGlyphs"'));
    const lines=zh?['发现自然中的结构，','构造人工系统。']:['Discover structure in nature.','Construct systems.'];
    lines.forEach((v,i)=>body+=text(tx,ty+85+i*29,v,p.ink,subSize,sans,mobile?'textLength="'+Math.min(tw,v.length*12)+'" lengthAdjust="spacingAndGlyphs"':''));
    body+=text(tx,ty+160,'S = (X, R, F)',p.ink,mobile?29:32,serif,'font-style="italic"');
    if(!mobile)body+=text(tx,ty+195,label,p.muted,17,sans,'letter-spacing="1.0"');
    body+=artImage('structure',theme,imageX.toFixed(1),imageY.toFixed(1),imageW.toFixed(1),imageH.toFixed(1));
    body+=text(w-tx,h+band-15,note,p.muted,mobile?20:16,sans,'text-anchor="end"');
    body+='<circle cx="'+tx+'" cy="'+(h+25)+'" r="3.5" fill="'+p.gold+'"><animate attributeName="opacity" values=".45;1;.45" dur="14s" begin="-5s" repeatCount="indefinite"/></circle></g>';
    source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sheight="[^"]*"/,' height="'+total+'"').replace(/\sviewBox="[^"]*"/,' viewBox="0 0 '+w+' '+total+'"')+(attrs.includes('xmlns:xlink=')?'':' xmlns:xlink="http://www.w3.org/1999/xlink"')+'>');
    source=source.replace('</svg>',body+'</svg>');
  }
  const section=file.match(/^profile-(research|open)-horizon(?:-zh)?-(dark|light)\.svg$/);
  if(section&&!source.includes('data-atelier-section=')){
    const {w,h}=box(source),name=section[1]==='research'?'manifold':'construction';
    source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs+(attrs.includes('xmlns:xlink=')?'':' xmlns:xlink="http://www.w3.org/1999/xlink"')+'>');
    source=source.replace('</svg>','<g data-atelier-section="'+name+'">'+artImage(name,theme,w-h*1.66-56,h*.05,h*1.66,h*.9)+'</g></svg>');
  }
  return source;
};
for(const file of files){
  if(!/^profile-.+-(?:dark|light)\.svg$/.test(file))continue;
  const full=path.join(ASSETS,file),source=await fs.readFile(full,'utf8');
  const next=editorialAtelier(source,file);
  if(next!==source)await fs.writeFile(full,next);
}

console.log(JSON.stringify({
  artDirection:PROFILE_ART_DIRECTION,
  renderContract:PROFILE_RENDER_CONTRACT,
  surfaces:changed,
  transitions,
  detailSurfaces,
  perceptualMotion:PROFILE_PERCEPTUAL_MOTION.policy,
  typography:PROFILE_TYPOGRAPHY.policy,
  typographySurfaces,
  semanticEmphasis:PROFILE_SEMANTIC_EMPHASIS.policy,
  semanticSurfaces,
  semanticHits,
  policy:'high-contrast-visible-motion-with-restraint'
}));
