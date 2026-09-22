import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_ART_DIRECTION, PROFILE_RENDER_CONTRACT } from './profile-visual-contracts.mjs';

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
const rootContract=(source,surface)=>source.replace(/<svg\b([^>]*)>/,(_,attrs)=>{
  const clean=attrs
    .replace(/\sdata-art-v57="[^"]*"/g,'')
    .replace(/\sdata-art-surface="[^"]*"/g,'');
  return '<svg'+clean+' data-art-v57="'+PROFILE_RENDER_CONTRACT+'" data-art-surface="'+surface+'">';
});

const heroArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark),cx=w*(mobile?.73:.82),cy=h*(mobile?.63:.48);
  source=appendStyle(source,
    '[data-deep-field-object]{opacity:'+(mobile?'.22':'.30')+'}'+
    '[data-galaxy-morphology]{opacity:'+(mobile?'.92':'.96')+'}'+
    '[data-hero-primary-galaxy]{opacity:'+(mobile?'.70':'.80')+'}'+
    '[data-hero-secondary-population]{opacity:'+(mobile?'.44':'.54')+'}'+
    '[data-hero-background-population]{opacity:'+(mobile?'.26':'.32')+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="far"]{opacity:'+(dark?(mobile?'.34':'.44'):(mobile?'.22':'.30'))+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="mid"]{opacity:'+(dark?(mobile?'.46':'.58'):(mobile?'.32':'.42'))+'}'+
    '[data-volumetric-nebula="hero"] [data-nebula-depth="near"]{opacity:'+(dark?(mobile?'.30':'.40'):(mobile?'.20':'.28'))+'}'+
    '[data-cosmic-scale="galaxy"]{filter:saturate(.76)}'
  );
  const arcs=[1,1.34,1.72].map((s,i)=>
    '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*.18*s).toFixed(1)+'" ry="'+(h*.09*s).toFixed(1)+'" fill="none" stroke="'+(i===1?p.violet:p.blue)+'" stroke-width="'+(i===0?'1.1':'.7')+'" opacity="'+(.09-i*.015).toFixed(3)+'" stroke-dasharray="'+(3+i*2)+' '+(18+i*7)+'" transform="rotate(-11 '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(70+i*30)+'" dur="'+(22+i*11)+'s" repeatCount="indefinite"/></ellipse>'
  ).join('');
  const filaments=[
    ['M '+(w*.58).toFixed(1)+' '+(h*.25).toFixed(1)+' C '+(w*.70).toFixed(1)+' '+(h*.18).toFixed(1)+' '+(w*.82).toFixed(1)+' '+(h*.37).toFixed(1)+' '+(w*.98).toFixed(1)+' '+(h*.22).toFixed(1),p.cyan],
    ['M '+(w*.60).toFixed(1)+' '+(h*.69).toFixed(1)+' C '+(w*.73).toFixed(1)+' '+(h*.56).toFixed(1)+' '+(w*.84).toFixed(1)+' '+(h*.78).toFixed(1)+' '+(w*.99).toFixed(1)+' '+(h*.62).toFixed(1),p.violet],
    ['M '+(w*.66).toFixed(1)+' '+(h*.43).toFixed(1)+' C '+(w*.76).toFixed(1)+' '+(h*.29).toFixed(1)+' '+(w*.90).toFixed(1)+' '+(h*.52).toFixed(1)+' '+(w*.98).toFixed(1)+' '+(h*.44).toFixed(1),p.blue]
  ].map((row,i)=>
    '<path d="'+row[0]+'" fill="none" stroke="'+row[1]+'" stroke-width="'+(mobile?.8:1.1)+'" opacity="'+(.08+i*.018).toFixed(3)+'" stroke-linecap="round" stroke-dasharray="'+(2+i)+' '+(18+i*8)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(58+i*22)+'" dur="'+(18+i*7)+'s" repeatCount="indefinite"/></path>'
  ).join('');
  const beams=[0,1,2,3].map(i=>{
    const y=cy-h*.12+i*h*.075;
    const d='M '+(w*.67).toFixed(1)+' '+y.toFixed(1)+' C '+(w*.76).toFixed(1)+' '+(y-h*.055).toFixed(1)+' '+(w*.88).toFixed(1)+' '+(y+h*.055).toFixed(1)+' '+(w*.98).toFixed(1)+' '+(y-h*.02).toFixed(1);
    return '<circle r="'+(mobile?1.1:1.4)+'" fill="'+(i%2?p.cyan:p.blue)+'" opacity=".42"><animateMotion path="'+d+'" dur="'+(12+i*2.8)+'s" repeatCount="indefinite" begin="-'+(i*2.3).toFixed(1)+'s"/></circle>';
  }).join('');
  return replaceMarker(source,'hero-deep-field','<g data-v57-gravity-field="lensing-filaments">'+arcs+filaments+beams+'</g>');
};

const galaxyArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark),cx=w*.5,cy=h*(mobile?.52:.50);
  source=appendStyle(source,
    '[data-galaxy-core]{opacity:'+(mobile?'.28':'.34')+'}'+
    '[data-galaxy-core] ellipse:last-of-type{opacity:.34}'+
    '[data-galaxy-rotation]{opacity:.84}'
  );
  source=source.replaceAll('ORBIT 01','FIELD 01').replaceAll('ORBIT 02','FIELD 02').replaceAll('ORBIT 03','FIELD 03').replaceAll('ORBIT 04','FIELD 04');
  const contours=[.21,.30,.40,.50].map((r,i)=>
    '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*r).toFixed(1)+'" ry="'+(h*r*.34).toFixed(1)+'" fill="none" stroke="'+(i%2?p.violet:p.blue)+'" stroke-width=".65" opacity="'+(.035+i*.012).toFixed(3)+'" stroke-dasharray="'+(2+i)+' '+(18+i*4)+'" transform="rotate('+(i%2?-10:9)+' '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(44+i*18)+'" dur="'+(28+i*9)+'s" repeatCount="indefinite"/></ellipse>'
  ).join('');
  return replaceMarker(source,'galaxy-field','<g data-v57-galaxy-field="gravitational-contours">'+contours+'</g>');
};

const systemsArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark);
  const repos=(DATA.repositories?.source||[]).slice().sort((a,b)=>Date.parse(a.createdAt||a.created_at||'')-Date.parse(b.createdAt||b.created_at||'')).slice(0,mobile?6:8);
  const paths=repos.slice(0,mobile?3:4).map((repo,i)=>{
    const y=h*(.28+i*.15), bend=h*(.035+i*.01), color=i%2?p.violet:p.blue;
    const d='M '+(w*.06).toFixed(1)+' '+y.toFixed(1)+' C '+(w*.30).toFixed(1)+' '+(y-bend).toFixed(1)+' '+(w*.66).toFixed(1)+' '+(y+bend).toFixed(1)+' '+(w*.94).toFixed(1)+' '+(y-bend*.18).toFixed(1);
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(mobile?.5:.65)+'" opacity="'+(.035+i*.012).toFixed(3)+'" stroke-dasharray="'+(2+i)+' '+(19+i*5)+'" data-system-shear="'+esc(repo.name||repo.repository||i)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(52+i*15)+'" dur="'+(20+i*6)+'s" repeatCount="indefinite"/></path>';
  }).join('');
  const horizon='<line x1="'+(w*.06).toFixed(1)+'" y1="'+(h*.82).toFixed(1)+'" x2="'+(w*.94).toFixed(1)+'" y2="'+(h*.82).toFixed(1)+'" stroke="'+p.cyan+'" stroke-width=".55" opacity=".055" stroke-dasharray="1 13"><animate attributeName="stroke-dashoffset" values="0;-36" dur="24s" repeatCount="indefinite"/></line>';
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
    return '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+(.55+q*.9).toFixed(2)+'" opacity="'+(.035+q*.05).toFixed(3)+'" stroke-dasharray="'+(2+i%3)+' '+(20+i*2)+'" data-spectral-signal="'+esc(signal.slug)+'"><animate attributeName="stroke-dashoffset" values="0;-'+(50+i*8)+'" dur="'+(24+i*3)+'s" repeatCount="indefinite"/></path>';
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
    return '<path d="'+d+'" fill="none" stroke="'+s.c+'" stroke-width="'+width.toFixed(2)+'" opacity="'+(.045+.07*clamp(s.v/maxType)).toFixed(3)+'" stroke-linecap="round"/><path d="'+d+'" fill="none" stroke="'+s.c+'" stroke-width=".7" opacity=".26" stroke-dasharray="3 16"><animate attributeName="stroke-dashoffset" values="0;-76" dur="'+(14+i*4)+'s" repeatCount="indefinite"/></path><circle r="'+(mobile?1.1:1.4)+'" fill="'+s.c+'" opacity=".65"><animateMotion path="'+d+'" dur="'+(10+i*3)+'s" repeatCount="indefinite" begin="-'+(i*2.1)+'s"/></circle>';
  }).join('');
  const maxRepo=Math.max(1,...repos.map(r=>finite(r.total)));
  const nodes=repos.map((repo,i)=>{
    const a=(i/Math.max(1,repos.length))*Math.PI*2-.5, rx=w*(mobile?.105:.105),ry=h*(mobile?.10:.15);
    const cx=w*(mobile?.82:.86),cy=h*.64,x=cx+Math.cos(a)*rx,y=cy+Math.sin(a)*ry;
    const r=1.7+3.3*Math.sqrt(clamp(finite(repo.total)/maxRepo));
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(2)+'" fill="'+(i%3===0?p.cyan:i%3===1?p.violet:p.blue)+'" opacity=".32" data-collaboration-node="'+esc(repo.repository)+'"><animate attributeName="opacity" values=".16;.58;.16" dur="'+(8+i*1.7)+'s" repeatCount="indefinite"/></circle>';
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
    return '<g data-activity-pulse="'+esc(event.repository||'')+'"><line x1="'+(x-len).toFixed(1)+'" y1="'+(y+len*.12).toFixed(1)+'" x2="'+(x+len*.22).toFixed(1)+'" y2="'+(y-len*.08).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.55:.72)+'" opacity=".11"><animate attributeName="opacity" values=".03;.26;.03" dur="'+(7+i%6*1.6)+'s" repeatCount="indefinite"/></line><line x1="'+(x-tick).toFixed(1)+'" y1="'+(y+tick*.45).toFixed(1)+'" x2="'+(x+tick).toFixed(1)+'" y2="'+(y-tick*.45).toFixed(1)+'" stroke="'+color+'" stroke-width="'+(mobile?.72:.88)+'" opacity=".34"/></g>';
  }).join('');
  return replaceMarker(source,'activity-meteor-field','<g data-v57-activity-field="temporal-meteors">'+trails+'</g>');
};

const observatoryArt=(source,dark,mobile)=>{
  const {w,h}=box(source),p=palette(dark),repos=(DATA.repositories?.source||[]).slice().sort((a,b)=>finite(b.stars)-finite(a.stars)).slice(0,6);
  source=appendStyle(source,
    '[data-observatory-metric] line{opacity:.42}'+
    '[data-repo-distribution]{opacity:.88}'+
    '[data-repo-distribution] line{opacity:.58}'+
    '[data-current-adoption-constellation]{opacity:.92}'
  );
  const cx=w*(mobile?.72:.82),cy=h*(mobile?.78:.74),max=Math.max(1,...repos.map(r=>finite(r.stars)+finite(r.forks)*.7));
  const rings=[.10,.16,.22,.31].map((r,i)=>
    '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*r).toFixed(1)+'" ry="'+(h*r*(i===3?.25:.42)).toFixed(1)+'" fill="none" stroke="'+(i%2?p.violet:p.blue)+'" stroke-width="'+(i===3?'.55':'.7')+'" opacity="'+(.045+i*.018).toFixed(3)+'" stroke-dasharray="'+(2+i*2)+' '+(15+i*7)+'" transform="rotate('+(i===3?-9:0)+' '+cx.toFixed(1)+' '+cy.toFixed(1)+')"><animate attributeName="stroke-dashoffset" values="0;-'+(48+i*20)+'" dur="'+(20+i*8)+'s" repeatCount="indefinite"/></ellipse>'
  ).join('');
  const nodes=repos.map((repo,i)=>{
    const a=(i/repos.length)*Math.PI*2-.4,x=cx+Math.cos(a)*w*.17,y=cy+Math.sin(a)*h*.095,q=clamp((finite(repo.stars)+finite(repo.forks)*.7)/max);
    return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(1.7+4.2*Math.sqrt(q)).toFixed(2)+'" fill="'+(i%3===0?p.cyan:i%3===1?p.violet:p.blue)+'" opacity="'+(.20+.40*q).toFixed(3)+'" data-observation-node="'+esc(repo.name)+'"><animate attributeName="r" values="'+(1.3+3.2*Math.sqrt(q)).toFixed(2)+';'+(2.1+4.6*Math.sqrt(q)).toFixed(2)+';'+(1.3+3.2*Math.sqrt(q)).toFixed(2)+'" dur="'+(9+i*1.9)+'s" repeatCount="indefinite"/></circle>';
  }).join('');
  const sweep='<line x1="'+(cx-w*.20).toFixed(1)+'" y1="'+cy.toFixed(1)+'" x2="'+(cx+w*.20).toFixed(1)+'" y2="'+cy.toFixed(1)+'" stroke="'+p.cyan+'" stroke-width=".7" opacity=".08"><animateTransform attributeName="transform" type="rotate" values="-12 '+cx.toFixed(1)+' '+cy.toFixed(1)+';12 '+cx.toFixed(1)+' '+cy.toFixed(1)+';-12 '+cx.toFixed(1)+' '+cy.toFixed(1)+'" dur="17s" repeatCount="indefinite"/></line>';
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
  await fs.writeFile(full,source);
  changed++;
}

console.log(JSON.stringify({
  artDirection:PROFILE_ART_DIRECTION,
  renderContract:PROFILE_RENDER_CONTRACT,
  surfaces:changed,
  policy:'asymmetric-depth-with-data-bearing-motion'
}));
