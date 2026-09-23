import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_AESTHETIC_CONTRACT, PROFILE_ART_DIRECTION, PROFILE_PERCEPTUAL_MOTION, PROFILE_RENDER_CONTRACT, PROFILE_SEMANTIC_EMPHASIS, PROFILE_TYPOGRAPHY } from './profile-visual-contracts.mjs';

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
  source=scaleSmilTimings(source,timeScale);
  source=source
    .replace(/data-art-direction="[^"]+"/, 'data-art-direction="'+PROFILE_ART_DIRECTION+'"')
    .replace(/data-render-contract="\d+"/, 'data-render-contract="'+PROFILE_RENDER_CONTRACT+'"')
    .replace(/\sdata-perceptual-motion-contract="[^"]*"/g,'')
    .replace(/\sdata-perceptual-time-scale="[^"]*"/g,'')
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
  const cx=w*(mobile?.54:.74),cy=h*(mobile?.72:.50);
  const core=mobile?52:60,ring=core*(mobile?1.38:1.42);
  const discRx=ring*(mobile?1.82:1.96),discRy=ring*(mobile?.34:.36);
  source=appendStyle(source,
    '[data-hero-primary-galaxy]{opacity:'+(mobile?'.18':'.22')+'}'+
    '[data-hero-secondary-population]{opacity:'+(mobile?'.40':'.46')+'}'+
    '[data-hero-background-population]{opacity:'+(mobile?'.30':'.36')+'}'+
    '[data-nebula-support-field^="hero"]{opacity:'+(mobile?'.48':'.56')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="far"]{opacity:'+(dark?'.32':'.20')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="mid"]{opacity:'+(dark?'.38':'.24')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="near"]{opacity:'+(dark?'.23':'.14')+'}'+
    '[data-cosmic-scale="galaxy"]{filter:saturate(.68) contrast(1.08)}'
  );
  const id='bh-'+(mobile?'m':'d')+'-'+(dark?'d':'l');
  const defs='<defs>'+
    '<radialGradient id="'+id+'-lens" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="'+p.cyan+'" stop-opacity=".28"/><stop offset=".34" stop-color="'+p.blue+'" stop-opacity=".12"/><stop offset="1" stop-color="'+p.violet+'" stop-opacity="0"/></radialGradient>'+
    '<linearGradient id="'+id+'-disc" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="'+p.violet+'" stop-opacity=".08"/><stop offset=".22" stop-color="'+p.blue+'" stop-opacity=".58"/><stop offset=".49" stop-color="#f7fbff" stop-opacity="1"/><stop offset=".72" stop-color="'+p.cyan+'" stop-opacity=".78"/><stop offset="1" stop-color="'+p.violet+'" stop-opacity=".06"/></linearGradient>'+
    '<filter id="'+id+'-glow" x="-90%" y="-90%" width="280%" height="280%"><feGaussianBlur stdDeviation="'+(mobile?6.5:8.5)+'"/></filter>'+
    '<filter id="'+id+'-soft" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="'+(mobile?2.8:4.0)+'"/></filter>'+
  '</defs>';
  const lens='<g data-gravitational-lens="clean-radial-v1">'+
    '<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="'+(ring*2.24).toFixed(1)+'" fill="url(#'+id+'-lens)" opacity=".30"><animate attributeName="opacity" values=".18;.36;.22;.18" dur="8.6s" repeatCount="indefinite"/></circle>'+
    [1.55,1.88,2.24].map((s,i)=>'<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(ring*s).toFixed(1)+'" ry="'+(ring*s*.45).toFixed(1)+'" fill="none" stroke="'+(i===0?'#f3f7ff':i===1?p.cyan:p.violet)+'" stroke-width="'+(i===0?'.85':'.52')+'" opacity="'+(.105-i*.014).toFixed(3)+'" stroke-dasharray="'+(4+i*2)+' '+(24+i*9)+'" transform="rotate(-9 '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(92+i*31)+'" dur="'+(14+i*5)+'s" repeatCount="indefinite"/></ellipse>').join('')+
  '</g>';
  const left=(cx-discRx).toFixed(1),right=(cx+discRx).toFixed(1),ccx=cx.toFixed(1),ccy=cy.toFixed(1);
  const backPath='M '+left+' '+ccy+' A '+discRx.toFixed(1)+' '+discRy.toFixed(1)+' 0 0 1 '+right+' '+ccy;
  const frontPath='M '+right+' '+ccy+' A '+discRx.toFixed(1)+' '+discRy.toFixed(1)+' 0 0 1 '+left+' '+ccy;
  const back='<g data-disc-layer="rear">'+
    '<path d="'+backPath+'" fill="none" stroke="url(#'+id+'-disc)" stroke-width="'+(mobile?13:17)+'" opacity=".24" filter="url(#'+id+'-glow)" transform="rotate(-9 '+ccx+' '+ccy+')"/>'+
    '<path d="'+backPath+'" fill="none" stroke="url(#'+id+'-disc)" stroke-width="'+(mobile?3.2:4.2)+'" opacity=".68" stroke-linecap="round" stroke-dasharray="31 10 7 16" transform="rotate(-9 '+ccx+' '+ccy+')"><animate attributeName="stroke-dashoffset" values="0;-128" dur="5.2s" repeatCount="indefinite"/></path>'+
  '</g>';
  const photon='<g data-photon-ring="breathing-v1">'+
    '<circle cx="'+ccx+'" cy="'+ccy+'" r="'+(ring*1.04).toFixed(1)+'" fill="none" stroke="'+p.cyan+'" stroke-width="'+(mobile?5.0:6.6)+'" opacity=".18" filter="url(#'+id+'-glow)"/>'+
    '<circle cx="'+ccx+'" cy="'+ccy+'" r="'+ring.toFixed(1)+'" fill="none" stroke="#f7fbff" stroke-width="'+(mobile?2.0:2.7)+'" opacity=".82" filter="url(#'+id+'-soft)"><animate attributeName="r" values="'+(ring*.97).toFixed(1)+';'+(ring*1.025).toFixed(1)+';'+(ring*.97).toFixed(1)+'" dur="4.2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".64;.98;.72;.64" dur="4.2s" repeatCount="indefinite"/></circle>'+
    '<circle cx="'+ccx+'" cy="'+ccy+'" r="'+(ring*.91).toFixed(1)+'" fill="#000000" opacity=".998"/>'+
    '<circle cx="'+ccx+'" cy="'+ccy+'" r="'+(core*.76).toFixed(1)+'" fill="#000000"/>'+
  '</g>';
  const front='<g data-disc-layer="front">'+
    '<path d="'+frontPath+'" fill="none" stroke="url(#'+id+'-disc)" stroke-width="'+(mobile?10:13)+'" opacity=".24" filter="url(#'+id+'-glow)" transform="rotate(-9 '+ccx+' '+ccy+')"/>'+
    '<path d="'+frontPath+'" fill="none" stroke="url(#'+id+'-disc)" stroke-width="'+(mobile?4.1:5.3)+'" opacity=".94" stroke-linecap="round" stroke-dasharray="42 8 11 13" transform="rotate(-9 '+ccx+' '+ccy+')"><animate attributeName="stroke-dashoffset" values="0;148" dur="4.4s" repeatCount="indefinite"/></path>'+
    '<path d="'+frontPath+'" fill="none" stroke="#f7fbff" stroke-width="'+(mobile?.75:1.0)+'" opacity=".48" stroke-linecap="round" stroke-dasharray="8 19" transform="rotate(-9 '+ccx+' '+ccy+')"><animate attributeName="stroke-dashoffset" values="0;-104" dur="3.3s" repeatCount="indefinite"/></path>'+
  '</g>';
  const orbitPath='M '+(cx-ring*1.72).toFixed(1)+' '+ccy+' A '+(ring*1.72).toFixed(1)+' '+(ring*.40).toFixed(1)+' 0 1 0 '+(cx+ring*1.72).toFixed(1)+' '+ccy+' A '+(ring*1.72).toFixed(1)+' '+(ring*.40).toFixed(1)+' 0 1 0 '+(cx-ring*1.72).toFixed(1)+' '+ccy;
  const particles=[0,1,2,3,4,5,6].map(i=>'<circle r="'+(mobile?1.0+i*.055:1.12+i*.07).toFixed(2)+'" fill="'+(i%3===0?'#f7fbff':i%3===1?p.cyan:p.blue)+'" opacity="'+(.40+i*.055).toFixed(2)+'"><animateMotion path="'+orbitPath+'" dur="'+(6.0+i*.64).toFixed(1)+'s" begin="-'+(i*.92).toFixed(1)+'s" repeatCount="indefinite"/></circle>').join('');
  const coreBody='<g data-black-hole-core="'+PROFILE_AESTHETIC_CONTRACT.heroCore+'" data-black-hole-motion="accretion-lensing-particle-orbits" data-aesthetic-contract="'+PROFILE_AESTHETIC_CONTRACT.policy+'">'+defs+lens+'<g data-accretion-disc="differential-rotation-v1">'+back+photon+front+'</g><g data-orbital-particles="true">'+particles+'</g></g>';
  return replaceMarker(source,'hero-black-hole',coreBody);
};

const galaxyArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark),cx=w*.5,cy=h*(mobile?.52:.50);
  source=appendStyle(source,
    '[data-volumetric-nebula="galaxy"]{opacity:'+(dark?'.64':'.46')+'}'+
    '[data-nebula-support-field="galaxy"]{opacity:'+(dark?'.52':'.40')+'}'+
    '[data-galaxy-core]{opacity:'+(mobile?'.46':'.56')+'}'+
    '[data-galaxy-rotation]{opacity:.88}'+
    '[data-galaxy-dust-lane]{opacity:.82}'
  );
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-galaxy-color-grade="[^"]*"/g,'')+' data-galaxy-color-grade="'+PROFILE_AESTHETIC_CONTRACT.galaxyGrade+'">');
  source=source.replaceAll('ORBIT 01','FIELD 01').replaceAll('ORBIT 02','FIELD 02').replaceAll('ORBIT 03','FIELD 03').replaceAll('ORBIT 04','FIELD 04');
  const contours=[.20,.29,.39,.50].map((r,i)=>
    '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*r).toFixed(1)+'" ry="'+(h*r*.32).toFixed(1)+'" fill="none" stroke="'+(i===0?'#f3f7ff':i===1?p.cyan:i===2?p.blue:p.violet)+'" stroke-width="'+(i===0?'.85':'.58')+'" opacity="'+(.052+i*.017).toFixed(3)+'" stroke-dasharray="'+(3+i)+' '+(22+i*5)+'" transform="rotate('+(i%2?-9:8)+' '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(56+i*20)+'" dur="'+(22+i*8)+'s" repeatCount="indefinite"/></ellipse>'
  ).join('');
  return replaceMarker(source,'galaxy-field','<g data-v57-galaxy-field="clean-gravitational-contours" data-galaxy-grade="'+PROFILE_AESTHETIC_CONTRACT.galaxyGrade+'">'+contours+'</g>');
};

const systemsArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const repos=(DATA.repositories?.source||[]).slice().sort((a,b)=>Date.parse(a.createdAt||a.created_at||'')-Date.parse(b.createdAt||b.created_at||'')).slice(0,mobile?6:8);
  const paths=repos.slice(0,mobile?3:4).map((repo,i)=>{
    const y=h*(.28+i*.15), bend=h*(.035+i*.01), color=i%2?p.violet:p.blue;
    const d='M '+(w*.06).toFixed(1)+' '+y.toFixed(1)+' C '+(w*.30).toFixed(1)+' '+(y-bend).toFixed(1)+' '+(w*.66).toFixed(1)+' '+(y+bend).toFixed(1)+' '+(w*.94).toFixed(1)+' '+(y-bend*.18).toFixed(1);
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(mobile?.5:.65)+'" opacity="'+(.060+i*.022).toFixed(3)+'" stroke-dasharray="'+(2+i)+' '+(19+i*5)+'" data-system-shear="'+esc(repo.name||repo.repository||i)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(52+i*15)+'" dur="'+(20+i*6)+'s" repeatCount="indefinite"/></path>';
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
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(.55+q*.9).toFixed(2)+'" opacity="'+(.055+q*.078).toFixed(3)+'" stroke-dasharray="'+(2+i%3)+' '+(20+i*2)+'" data-spectral-signal="'+esc(signal.slug)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(50+i*8)+'" dur="'+(24+i*3)+'s" repeatCount="indefinite"/></path>';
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
    {y:h*.46,v:totals.commits,c:p.blue},
    {y:h*.58,v:totals.prs,c:p.violet},
    {y:h*.70,v:totals.reviews,c:p.cyan}
  ];
  const river=sources.map((s,i)=>{
    const width=.8+5*clamp(s.v/maxType), y2=h*(.54+i*.035);
    const d='M '+(w*.20).toFixed(1)+' '+s.y.toFixed(1)+' C '+(w*.39).toFixed(1)+' '+(s.y-h*.08).toFixed(1)+' '+(w*.58).toFixed(1)+' '+(y2+h*.09).toFixed(1)+' '+(w*.76).toFixed(1)+' '+y2.toFixed(1);
    return '<path d="'+d+'" fill="none" stroke="'+s.c+'" stroke-width="'+width.toFixed(2)+'" opacity="'+(.070+.105*clamp(s.v/maxType)).toFixed(3)+'" stroke-linecap="round"/><path d="'+d+'" fill="none" stroke="'+s.c+'" stroke-width=".7" opacity=".38" stroke-dasharray="3 16"><animate attributeName="stroke-dashoffset" values="0;-76" dur="'+(14+i*4)+'s" repeatCount="indefinite"/></path><circle r="'+(mobile?1.1:1.4)+'" fill="'+s.c+'" opacity=".76"><animateMotion path="'+d+'" dur="'+(10+i*3)+'s" repeatCount="indefinite" begin="-'+(i*2.1)+'s"/></circle>';
  }).join('');
  const maxRepo=Math.max(1,...repos.map(r=>finite(r.total)));
  const nodes=repos.map((repo,i)=>{
    const a=(i/Math.max(1,repos.length))*Math.PI*2-.5, rx=w*(mobile?.105:.105),ry=h*(mobile?.10:.15);
    const cx=w*(mobile?.82:.86),cy=h*.64,x=cx+Math.cos(a)*rx,y=cy+Math.sin(a)*ry;
    const r=1.7+3.3*Math.sqrt(clamp(finite(repo.total)/maxRepo));
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(2)+'" fill="'+(i%3===0?p.cyan:i%3===1?p.violet:p.blue)+'" opacity=".42" data-collaboration-node="'+esc(repo.repository)+'"><animate attributeName="opacity" values=".22;.72;.22" dur="'+(8+i*1.7)+'s" repeatCount="indefinite"/></circle>';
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
    return '<g data-activity-pulse="'+esc(event.repository||'')+'"><line x1="'+(x-len).toFixed(1)+'" y1="'+(y+len*.12).toFixed(1)+'" x2="'+(x+len*.22).toFixed(1)+'" y2="'+(y-len*.08).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.62:.82)+'" opacity=".18"><animate attributeName="opacity" values=".06;.42;.06" dur="'+(7+i%6*1.6)+'s" repeatCount="indefinite"/></line><line x1="'+(x-tick).toFixed(1)+'" y1="'+(y+tick*.45).toFixed(1)+'" x2="'+(x+tick).toFixed(1)+'" y2="'+(y-tick*.45).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.78:.96)+'" opacity=".47"/></g>';
  }).join('');
  return replaceMarker(source,'activity-meteor-field','<g data-v57-activity-field="temporal-meteors">'+trails+'</g>');
};

const observatoryArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark),repos=(DATA.repositories?.source||[]).slice().sort((a,b)=>finite(b.stars)-finite(a.stars)).slice(0,6);
  source=appendStyle(source,
    '[data-observatory-metric] line{opacity:.50}'+
    '[data-repo-distribution]{opacity:.94}'+
    '[data-repo-distribution] line{opacity:.65}'+
    '[data-current-adoption-constellation]{opacity:.97}'
  );
  const cx=w*(mobile?.72:.82),cy=h*(mobile?.78:.74),max=Math.max(1,...repos.map(r=>finite(r.stars)+finite(r.forks)*.7));
  const rings=[.10,.16,.22,.31].map((r,i)=>
    '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*r).toFixed(1)+'" ry="'+(h*r*(i===3?.25:.42)).toFixed(1)+'" fill="none" stroke="'+(i%2?p.violet:p.blue)+'" stroke-width="'+(i===3?'.55':'.7')+'" opacity="'+(.065+i*.025).toFixed(3)+'" stroke-dasharray="'+(2+i*2)+' '+(15+i*7)+'" transform="rotate('+(i===3?-9:0)+' '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(48+i*20)+'" dur="'+(20+i*8)+'s" repeatCount="indefinite"/></ellipse>'
  ).join('');
  const nodes=repos.map((repo,i)=>{
    const a=(i/repos.length)*Math.PI*2-.4,x=cx+Math.cos(a)*w*.17,y=cy+Math.sin(a)*h*.095,q=clamp((finite(repo.stars)+finite(repo.forks)*.7)/max);
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(1.7+4.2*Math.sqrt(q)).toFixed(2)+'" fill="'+(i%3===0?p.cyan:i%3===1?p.violet:p.blue)+'" opacity="'+(.20+.40*q).toFixed(3)+'" data-observation-node="'+esc(repo.name)+'"><animate attributeName="r" values="'+(1.3+3.2*Math.sqrt(q)).toFixed(2)+';'+(2.1+4.6*Math.sqrt(q)).toFixed(2)+';'+(1.3+3.2*Math.sqrt(q)).toFixed(2)+'" dur="'+(9+i*1.9)+'s" repeatCount="indefinite"/></circle>';
  }).join('');
  const sweep='<line x1="'+(cx-w*.20).toFixed(1)+'" y1="'+cy.toFixed(1)+'" x2="'+(cx+w*.20).toFixed(1)+'" y2="'+cy.toFixed(1)+'" stroke="'+p.cyan+'" stroke-width=".8" opacity=".14"><animateTransform attributeName="transform" type="rotate" values="-12 '+cx.toFixed(1)+' '+cy.toFixed(1)+';12 '+cx.toFixed(1)+' '+cy.toFixed(1)+';-12 '+cx.toFixed(1)+' '+cy.toFixed(1)+'" dur="17s" repeatCount="indefinite"/></line>';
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
  source=rootContract(source,spec.surface);
  source=spec.render(source,dark,mobile);
  source=perceptualPass(source,{dark,mobile,surface:spec.surface});
  await fs.writeFile(full,source);
  changed++;
}

let transitions=0;
for(const file of files){
  if(!/^profile-(?:(?:open|galaxy|research|activity|adoption)-)?horizon(?:-zh)?-(?:dark|light)\.svg$/.test(file)) continue;
  const full=path.join(ASSETS,file);
  let source=await fs.readFile(full,'utf8');
  const dark=/-dark\.svg$/.test(file);
  source=perceptualPass(source,{dark,transition:true,surface:'transition'});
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
  source=source.replace(/font-size="(\d+(?:\.\d+)?)"/g,(match,value)=>{
    const n=Number(value);
    const next=Math.max(floor,n);
    return 'font-size="'+next.toFixed(Number.isInteger(next)?0:1)+'"';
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
      .replace(/\spaint-order="[^"]*"/g,'');
    next+=' data-semantic-emphasis="'+hit.kind+'" fill="'+color+'" font-weight="'+semanticWeight(hit.kind)+'" paint-order="stroke" stroke="'+color+'" stroke-opacity=".10" stroke-width=".35"';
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
  if(!/<text\b/.test(source)) continue;
  const result=applySemanticEmphasis(source,file);
  await fs.writeFile(full,result.source);
  semanticSurfaces++;
  semanticHits+=result.count;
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
