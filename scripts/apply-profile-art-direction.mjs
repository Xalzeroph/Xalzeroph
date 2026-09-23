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
  const cx=w*(mobile?.54:.70),cy=h*(mobile?.72:.50);
  const shadow=mobile?66:80;
  const photonR=shadow*(mobile?1.12:1.11);
  const wing=mobile?152:190;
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
    '<linearGradient id="'+id+'-rear" x1="0" y1=".72" x2="1" y2=".26"><stop offset="0" stop-color="'+emit.violet+'" stop-opacity=".02"/><stop offset=".24" stop-color="'+emit.blue+'" stop-opacity=".24"/><stop offset=".56" stop-color="'+emit.silver+'" stop-opacity=".46"/><stop offset=".78" stop-color="'+emit.white+'" stop-opacity=".72"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".12"/></linearGradient>'+
    '<linearGradient id="'+id+'-near" x1="0" y1=".72" x2="1" y2=".18"><stop offset="0" stop-color="'+emit.blue+'" stop-opacity=".10"/><stop offset=".28" stop-color="'+emit.cyan+'" stop-opacity=".36"/><stop offset=".58" stop-color="'+emit.silver+'" stop-opacity=".72"/><stop offset=".80" stop-color="'+emit.white+'" stop-opacity=".96"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".28"/></linearGradient>'+
    '<linearGradient id="'+id+'-lens" x1="0" y1=".7" x2="1" y2=".2"><stop offset="0" stop-color="'+emit.dim+'" stop-opacity=".14"/><stop offset=".40" stop-color="'+emit.cyan+'" stop-opacity=".40"/><stop offset=".74" stop-color="'+emit.white+'" stop-opacity=".78"/><stop offset="1" stop-color="'+emit.silver+'" stop-opacity=".42"/></linearGradient>'+
    '<linearGradient id="'+id+'-photon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="'+emit.cyan+'" stop-opacity=".18"/><stop offset=".52" stop-color="'+emit.silver+'" stop-opacity=".58"/><stop offset=".82" stop-color="'+emit.white+'" stop-opacity=".88"/><stop offset="1" stop-color="'+emit.cyan+'" stop-opacity=".28"/></linearGradient>'+
    '<filter id="'+id+'-wide" x="-120%" y="-120%" width="340%" height="340%"><feGaussianBlur stdDeviation="'+(mobile?6.0:7.4)+'"/></filter>'+
    '<filter id="'+id+'-soft" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="'+(mobile?2.4:3.0)+'"/></filter>'+
    '<filter id="'+id+'-tight" x="-90%" y="-90%" width="280%" height="280%"><feGaussianBlur stdDeviation="'+(mobile?.8:1.0)+'"/></filter>'+
  '</defs>';

  const rearPath='M '+(cx-wing).toFixed(1)+' '+(cy+shadow*.36).toFixed(1)+
    ' C '+(cx-wing*.70).toFixed(1)+' '+(cy+shadow*.24).toFixed(1)+' '+(cx-shadow*1.36).toFixed(1)+' '+(cy-shadow*.34).toFixed(1)+' '+(cx-shadow*.84).toFixed(1)+' '+(cy-shadow*.60).toFixed(1)+
    ' C '+(cx-shadow*.28).toFixed(1)+' '+(cy-shadow*.90).toFixed(1)+' '+(cx+shadow*.34).toFixed(1)+' '+(cy-shadow*.94).toFixed(1)+' '+(cx+shadow*.90).toFixed(1)+' '+(cy-shadow*.62).toFixed(1)+
    ' C '+(cx+shadow*1.38).toFixed(1)+' '+(cy-shadow*.34).toFixed(1)+' '+(cx+wing*.70).toFixed(1)+' '+(cy-shadow*.54).toFixed(1)+' '+(cx+wing).toFixed(1)+' '+(cy-shadow*.34).toFixed(1);
  const rear='<g data-accretion-disc="lensed-near-far-disc-v13" data-disc-layer="rear" data-disc-flow="far-side-curved-flow-v13" data-disc-geometry="near-far-lensing-v13">'+
    '<path d="'+rearPath+'" fill="none" stroke="url(#'+id+'-rear)" stroke-width="'+(mobile?22:27)+'" opacity=".14" filter="url(#'+id+'-wide)" stroke-linecap="round"/>'+
    '<path d="'+rearPath+'" fill="none" stroke="url(#'+id+'-rear)" stroke-width="'+(mobile?7.0:8.6)+'" opacity=".52" filter="url(#'+id+'-soft)" stroke-linecap="round"/>'+
    '<path d="'+rearPath+'" fill="none" stroke="'+emit.white+'" stroke-width="'+(mobile?.44:.54)+'" opacity=".10" stroke-linecap="round" stroke-dasharray="15 39"><animate attributeName="stroke-dashoffset" values="0;-140" dur="4.8s" repeatCount="indefinite"/></path>'+
  '</g>';

  const crownOuter='M '+(cx-shadow*.98).toFixed(1)+' '+(cy-shadow*.16).toFixed(1)+
    ' C '+(cx-shadow*.74).toFixed(1)+' '+(cy-shadow*1.17).toFixed(1)+' '+(cx+shadow*.14).toFixed(1)+' '+(cy-shadow*1.34).toFixed(1)+' '+(cx+shadow*.88).toFixed(1)+' '+(cy-shadow*.42).toFixed(1)+
    ' C '+(cx+shadow*.98).toFixed(1)+' '+(cy-shadow*.28).toFixed(1)+' '+(cx+shadow*1.03).toFixed(1)+' '+(cy-shadow*.14).toFixed(1)+' '+(cx+shadow*1.02).toFixed(1)+' '+(cy-shadow*.07).toFixed(1);
  const crownInner='L '+(cx+shadow*.88).toFixed(1)+' '+(cy-shadow*.08).toFixed(1)+
    ' C '+(cx+shadow*.84).toFixed(1)+' '+(cy-shadow*.22).toFixed(1)+' '+(cx+shadow*.76).toFixed(1)+' '+(cy-shadow*.34).toFixed(1)+' '+(cx+shadow*.64).toFixed(1)+' '+(cy-shadow*.46).toFixed(1)+
    ' C '+(cx+shadow*.08).toFixed(1)+' '+(cy-shadow*1.04).toFixed(1)+' '+(cx-shadow*.56).toFixed(1)+' '+(cy-shadow*.92).toFixed(1)+' '+(cx-shadow*.82).toFixed(1)+' '+(cy-shadow*.14).toFixed(1)+' Z';
  const crownPath=crownOuter+crownInner;
  const crown='<g data-gravitational-lens="'+PROFILE_AESTHETIC_CONTRACT.lensing+'" data-lensed-crown="far-side-arch-v13">'+
    '<path d="'+crownPath+'" fill="url(#'+id+'-lens)" opacity=".18" filter="url(#'+id+'-wide)"/>'+
    '<path d="'+crownPath+'" fill="url(#'+id+'-lens)" opacity=".52" filter="url(#'+id+'-soft)"/>'+
  '</g>';

  const shadowBody='<g data-shadow="brightness-depression-v13" data-shadow-diameter="'+(shadow*2).toFixed(1)+'">'+
    '<ellipse cx="'+(cx-1.5).toFixed(1)+'" cy="'+(cy-.8).toFixed(1)+'" rx="'+shadow.toFixed(1)+'" ry="'+(shadow*.94).toFixed(1)+'" fill="#000000" opacity="1"/>'+
  '</g>';

  const nearOuter='M '+(cx-wing).toFixed(1)+' '+(cy+shadow*.58).toFixed(1)+
    ' C '+(cx-wing*.72).toFixed(1)+' '+(cy+shadow*.50).toFixed(1)+' '+(cx-shadow*1.28).toFixed(1)+' '+(cy+shadow*.52).toFixed(1)+' '+(cx-shadow*.78).toFixed(1)+' '+(cy+shadow*.58).toFixed(1)+
    ' C '+(cx-shadow*.18).toFixed(1)+' '+(cy+shadow*.68).toFixed(1)+' '+(cx+shadow*.42).toFixed(1)+' '+(cy+shadow*.58).toFixed(1)+' '+(cx+shadow*.88).toFixed(1)+' '+(cy+shadow*.40).toFixed(1)+
    ' C '+(cx+shadow*1.34).toFixed(1)+' '+(cy+shadow*.20).toFixed(1)+' '+(cx+wing*.72).toFixed(1)+' '+(cy-shadow*.10).toFixed(1)+' '+(cx+wing).toFixed(1)+' '+(cy-shadow*.28).toFixed(1);
  const nearInner='L '+(cx+wing).toFixed(1)+' '+(cy-shadow*.10).toFixed(1)+
    ' C '+(cx+wing*.70).toFixed(1)+' '+(cy+shadow*.02).toFixed(1)+' '+(cx+shadow*1.28).toFixed(1)+' '+(cy+shadow*.28).toFixed(1)+' '+(cx+shadow*.82).toFixed(1)+' '+(cy+shadow*.48).toFixed(1)+
    ' C '+(cx+shadow*.36).toFixed(1)+' '+(cy+shadow*.64).toFixed(1)+' '+(cx-shadow*.22).toFixed(1)+' '+(cy+shadow*.74).toFixed(1)+' '+(cx-shadow*.82).toFixed(1)+' '+(cy+shadow*.66).toFixed(1)+
    ' C '+(cx-shadow*1.30).toFixed(1)+' '+(cy+shadow*.60).toFixed(1)+' '+(cx-wing*.72).toFixed(1)+' '+(cy+shadow*.68).toFixed(1)+' '+(cx-wing).toFixed(1)+' '+(cy+shadow*.74).toFixed(1)+' Z';
  const nearPath=nearOuter+nearInner;
  const near='<g data-disc-layer="near" data-near-side-band="foreground-tilted-band-v13">'+
    '<path d="'+nearPath+'" fill="url(#'+id+'-near)" opacity=".18" filter="url(#'+id+'-wide)"/>'+
    '<path d="'+nearPath+'" fill="url(#'+id+'-near)" opacity=".72" filter="url(#'+id+'-soft)"/>'+
    '<path d="'+nearOuter+'" fill="none" stroke="'+emit.white+'" stroke-width="'+(mobile?.46:.56)+'" opacity=".13" stroke-linecap="round" stroke-dasharray="12 34"><animate attributeName="stroke-dashoffset" values="0;-122" dur="4.2s" repeatCount="indefinite"/></path>'+
  '</g>';

  const photonOuter='M '+(cx+photonR*.58).toFixed(1)+' '+(cy-photonR*.63).toFixed(1)+
    ' C '+(cx+photonR*.88).toFixed(1)+' '+(cy-photonR*.38).toFixed(1)+' '+(cx+photonR*1.03).toFixed(1)+' '+(cy-photonR*.02).toFixed(1)+' '+(cx+photonR*.98).toFixed(1)+' '+(cy+photonR*.30).toFixed(1);
  const photonInner='L '+(cx+photonR*.84).toFixed(1)+' '+(cy+photonR*.26).toFixed(1)+
    ' C '+(cx+photonR*.88).toFixed(1)+' '+(cy-photonR*.02).toFixed(1)+' '+(cx+photonR*.76).toFixed(1)+' '+(cy-photonR*.28).toFixed(1)+' '+(cx+photonR*.52).toFixed(1)+' '+(cy-photonR*.48).toFixed(1)+' Z';
  const photonPath=photonOuter+photonInner;
  const photon='<g data-photon-ring="'+PROFILE_AESTHETIC_CONTRACT.photonRing+'" data-photon-ring-diameter="'+(photonR*2).toFixed(1)+'" data-doppler-crescent="local-right-boost-v13" data-photon-geometry="local-right-edge-v13">'+
    '<path d="'+photonPath+'" fill="url(#'+id+'-photon)" opacity=".18" filter="url(#'+id+'-wide)"/>'+
    '<path d="'+photonPath+'" fill="url(#'+id+'-photon)" opacity=".58" filter="url(#'+id+'-soft)"/>'+
    '<path d="'+photonOuter+'" fill="none" stroke="'+emit.white+'" stroke-width="'+(mobile?.72:.88)+'" opacity=".30" filter="url(#'+id+'-tight)" stroke-linecap="round"/>'+
  '</g>';

  const coreBody='<g data-black-hole-core="'+PROFILE_AESTHETIC_CONTRACT.heroCore+'" data-black-hole-visibility="'+PROFILE_AESTHETIC_CONTRACT.visibility+'" data-black-hole-center-x="'+ccx+'" data-black-hole-center-y="'+ccy+'" data-black-hole-motion="near-far-accretion-flow-v13" data-aesthetic-contract="'+PROFILE_AESTHETIC_CONTRACT.policy+'">'+defs+rear+crown+shadowBody+near+photon+'</g>';
  return replaceMarker(source,'hero-black-hole',coreBody);
};

const galaxyArt=(source,dark,mobile)=>{
  const {w,h}=box(source),cx=w*.5,cy=h*(mobile?.52:.50);
  source=appendStyle(source,
    '[data-volumetric-nebula="galaxy"]{opacity:'+(dark?'.56':'.40')+';filter:saturate(.72) contrast(1.12)}'+
    '[data-nebula-support-field="galaxy"]{opacity:'+(dark?'.42':'.31')+';filter:saturate(.66)}'+
    '[data-galaxy-core]{opacity:'+(mobile?'.42':'.50')+'}'+
    '[data-galaxy-rotation]{opacity:.82}'+
    '[data-galaxy-dust-lane]{opacity:.68;filter:saturate(.62) contrast(1.10)}'
  );
  source=source.replace(/<svg\b([^>]*)>/,(_,attrs)=>'<svg'+attrs.replace(/\sdata-galaxy-color-grade="[^"]*"/g,'')+' data-galaxy-color-grade="'+PROFILE_AESTHETIC_CONTRACT.galaxyGrade+'">');
  source=source.replaceAll('ORBIT 01','FIELD 01').replaceAll('ORBIT 02','FIELD 02').replaceAll('ORBIT 03','FIELD 03').replaceAll('ORBIT 04','FIELD 04');
  const curves=[
    ['M '+(w*.04).toFixed(1)+' '+(h*.36).toFixed(1)+' C '+(w*.28).toFixed(1)+' '+(h*.24).toFixed(1)+' '+(w*.66).toFixed(1)+' '+(h*.29).toFixed(1)+' '+(w*.96).toFixed(1)+' '+(h*.41).toFixed(1),'#dce9ff','.060'],
    ['M '+(w*.02).toFixed(1)+' '+(h*.55).toFixed(1)+' C '+(w*.30).toFixed(1)+' '+(h*.66).toFixed(1)+' '+(w*.64).toFixed(1)+' '+(h*.61).toFixed(1)+' '+(w*.98).toFixed(1)+' '+(h*.48).toFixed(1),'#739bd6','.052'],
    ['M '+(w*.18).toFixed(1)+' '+(h*.18).toFixed(1)+' C '+(w*.42).toFixed(1)+' '+(h*.34).toFixed(1)+' '+(w*.62).toFixed(1)+' '+(h*.70).toFixed(1)+' '+(w*.88).toFixed(1)+' '+(h*.78).toFixed(1),'#777aa8','.038']
  ].map((row,i)=>'<path d="'+row[0]+'" fill="none" stroke="'+row[1]+'" stroke-width="'+(i===0?.72:.56)+'" opacity="'+row[2]+'" stroke-linecap="round" stroke-dasharray="'+(i===0?'10 34':'7 42')+'"><animate attributeName="stroke-dashoffset" values="0;-'+(72+i*24)+'" dur="'+(30+i*8)+'s" repeatCount="indefinite"/></path>').join('');
  const coreVeil='<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+(w*(mobile?.18:.16)).toFixed(1)+'" ry="'+(h*(mobile?.050:.046)).toFixed(1)+'" fill="#b8d3ff" opacity="'+(dark?'.035':'.025')+'"/>';
  return replaceMarker(source,'galaxy-field','<g data-v57-galaxy-field="'+PROFILE_AESTHETIC_CONTRACT.galaxyField+'" data-galaxy-grade="'+PROFILE_AESTHETIC_CONTRACT.galaxyGrade+'">'+curves+coreVeil+'</g>');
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
