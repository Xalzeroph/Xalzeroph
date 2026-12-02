import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_COSMIC_DENSITY, PROFILE_CROSS_DEVICE_PARITY, PROFILE_PERCEPTUAL_MOTION, PROFILE_RENDER_CONTRACT, PROFILE_VISUAL_POLISH } from './profile-visual-contracts.mjs';
import { DOMAIN_VISUAL_MANIFEST } from './profile-visual-contracts.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const ASSETS=path.join(ROOT,'assets');
const OUT=path.join(ROOT,'data/profile/visual-qa.json');

const walk=async dir=>{
  const out=[];
  for (const entry of await fs.readdir(dir,{withFileTypes:true})) {
    const p=path.join(dir,entry.name);
    if (entry.isDirectory()) out.push(...await walk(p)); else out.push(p);
  }
  return out;
};
const finite=v=>Number.isFinite(Number(v))?Number(v):0;
const uniq=a=>[...new Set(a)];
const parseSurface=(file,source)=>{
  const vb=source.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number)||[];
  const width=finite(vb[2]),height=finite(vb[3]);
  const animationCount=(source.match(/<(?:animate|animateTransform|animateMotion)\b/g)||[]).length;
  const motionDurations=[...source.matchAll(/\bdur="([\d.]+)s"/g)].map(m=>Number(m[1])).filter(Number.isFinite);
  const colors=uniq([...source.matchAll(/#[0-9a-f]{6}\b/gi)].map(m=>m[0].toLowerCase()));
  const textCount=(source.match(/<text\b/g)||[]).length;
  const shapeCount=(source.match(/<(?:path|circle|ellipse|rect|line|polyline|polygon)\b/g)||[]).length;
  const filters=(source.match(/<filter\b/g)||[]).length;
  const turbulence=(source.match(/<feTurbulence\b/g)||[]).length;
  const displacement=(source.match(/<feDisplacementMap\b/g)||[]).length;
  const gradients=(source.match(/<(?:linearGradient|radialGradient)\b/g)||[]).length;
  const reducedMotion=/prefers-reduced-motion:\s*reduce/.test(source);
  const contract=Number(source.match(/data-render-contract="(\d+)"/)?.[1]||0);
  const artContract=Number(source.match(/data-art-v57="(\d+)"/)?.[1]||0);
  const artSurface=source.match(/data-art-surface="([^"]+)"/)?.[1]||'';
  const perceptualContract=source.match(/data-perceptual-motion-contract="([^"]+)"/)?.[1]||'';
  const perceptualTimeScale=Number(source.match(/data-perceptual-time-scale="([\d.]+)"/)?.[1]||0);
  const supportNebulaClusters=(source.match(/data-nebula-support-cluster=/g)||[]).length;
  const deepFieldObjects=(source.match(/data-deep-field-object=/g)||[]).length;
  const prominentGalaxies=(source.match(/data-cosmic-scale="galaxy"/g)||[]).length;
  const animatedStars=(source.match(/data-animated-star="1"/g)||[]).length;
  const cosmicDensityPolicy=source.match(/data-cosmic-density-policy="([^"]+)"/)?.[1]||'';
  const surface=path.basename(file,'.svg');
  return {surface,file:path.relative(ROOT,file).replaceAll('\\','/'),width,height,aspect:height?Number((width/height).toFixed(4)):0,animationCount,textCount,shapeCount,filters,turbulence,displacement,gradients,colorCount:colors.length,reducedMotion,contract,artContract,artSurface,perceptualContract,perceptualTimeScale,supportNebulaClusters,deepFieldObjects,prominentGalaxies,animatedStars,cosmicDensityPolicy,minDuration:motionDurations.length?Math.min(...motionDurations):0,maxDuration:motionDurations.length?Math.max(...motionDurations):0};
};

const files=(await walk(ASSETS)).filter(f=>/profile-.*\.svg$/i.test(f)&&!f.split(path.sep).includes('archive'));
const surfaces=[];
for (const file of files) surfaces.push(parseSurface(file,await fs.readFile(file,'utf8')));
surfaces.sort((a,b)=>a.file.localeCompare(b.file));

const failures=[];
for (const item of surfaces) {
  if (item.contract!==PROFILE_RENDER_CONTRACT) failures.push(`${item.file}: render contract ${item.contract} != ${PROFILE_RENDER_CONTRACT}`);
  if (!item.reducedMotion) failures.push(`${item.file}: missing reduced-motion contract`);
  if (item.width<=0||item.height<=0) failures.push(`${item.file}: invalid viewBox`);
  if (/-(dark|light)\.svg$/.test(item.file)&&!/-horizon-/.test(item.file)&&!/-footer-/.test(item.file)&&item.animationCount<1) failures.push(`${item.file}: unexpectedly static`);
}

const core={};
const primaryDomains=['hero','galaxy','research','systems','open','observatory','activity','long'];
const primaryFiles={hero:'profile-header-dark.svg',galaxy:'profile-galaxy-dark.svg',research:'profile-research-dark.svg',systems:'profile-systems-dark.svg',open:'profile-footprint-dark.svg',observatory:'profile-observatory-dark.svg',activity:'profile-activity-dark.svg',long:'profile-archive-dark.svg'};
for (const domain of primaryDomains) {
  if (!DOMAIN_VISUAL_MANIFEST[domain]) continue;
  const candidate=surfaces.find(x=>x.file.endsWith(primaryFiles[domain]));
  if (candidate) core[domain]=candidate;
}
const budgets={
  maxDistinctColors:28,
  maxTextPerCoreSurface:64,
  minCoreShapeCount:10,
  requireAnimatedCore:true,
  maxAnimationsByDomain:{hero:205,galaxy:195,research:155,systems:145,open:155,observatory:170,activity:160,long:135}
};
for (const [domain,item] of Object.entries(core)) {
  if (item.colorCount>budgets.maxDistinctColors) failures.push(`${domain}: color budget exceeded (${item.colorCount})`);
  if (item.textCount>budgets.maxTextPerCoreSurface) failures.push(`${domain}: text density exceeded (${item.textCount})`);
  if (item.shapeCount<budgets.minCoreShapeCount) failures.push(`${domain}: too little geometric structure (${item.shapeCount})`);
  if (budgets.requireAnimatedCore&&item.animationCount<2) failures.push(domain + ': insufficient motion grammar (' + item.animationCount + ')');
  if (item.perceptualContract!==PROFILE_PERCEPTUAL_MOTION.policy) failures.push(domain + ': perceptual-motion contract missing or stale');
  if (!(item.perceptualTimeScale>0&&item.perceptualTimeScale<=PROFILE_PERCEPTUAL_MOTION.desktopTimeScale)) failures.push(domain + ': perceptual time scale is not visibly accelerated (' + item.perceptualTimeScale + ')');
  const densitySpec=domain==='hero'
    ? PROFILE_COSMIC_DENSITY.hero
    : domain==='galaxy'
      ? PROFILE_COSMIC_DENSITY.galaxy
      : PROFILE_COSMIC_DENSITY.primaryDomains;
  if (item.supportNebulaClusters<Number(densitySpec.desktopSupportNebulae||0)) failures.push(domain + ': dense-cosmos support nebulae regressed (' + item.supportNebulaClusters + ')');
  if (item.deepFieldObjects<Number(densitySpec.desktopDeepFieldObjects||0)) failures.push(domain + ': deep-field galaxy population regressed (' + item.deepFieldObjects + ')');
  if (domain==='hero'&&item.prominentGalaxies<PROFILE_COSMIC_DENSITY.hero.desktopProminentGalaxies) failures.push(domain + ': prominent galaxy population regressed (' + item.prominentGalaxies + ')');
  const maxAnimations=budgets.maxAnimationsByDomain[domain];
  if (maxAnimations&&item.animationCount>maxAnimations) failures.push(`${domain}: motion budget exceeded (${item.animationCount} > ${maxAnimations})`);
}

const artRequired={
  hero:[
    'data-black-hole-core="shadow-flattened-lensed-disc-v17"',
    'data-black-hole-visibility="raster-verified-v11"',
    'data-accretion-disc="classic-near-far-disc-v17"',
    'data-photon-ring="integrated-near-band-photon-v17"',
    'data-gravitational-lens="flattened-far-arch-v17"',
    'data-shadow="brightness-depression-v17"',
    'data-doppler-crescent="integrated-right-band-v17"',
    'data-disc-flow="short-rear-stubs-v17"',
    'data-disc-geometry="classic-lensed-disc-v17"',
    'data-photon-geometry="integrated-near-band-v17"',
    'data-lensed-crown="flattened-post-shadow-arch-v17"',
    'data-near-side-band="broad-foreground-band-v17"',
    'data-lens-order="after-shadow-v17"'
  ],
  galaxy:['data-v57-galaxy-field="deep-field-spectral-shear-v2"','data-galaxy-color-grade="cold-deep-field-v2"'],
  systems:['data-v57-systems-field="spacetime-shear"'],
  research:['data-v57-research-field="spectral-filaments"'],
  open:['data-v57-collaboration-field="stellar-river"'],
  activity:['data-v57-activity-field="temporal-meteors"','data-activity-beacon-shape="diamond-v1"'],
  observatory:['data-v57-observatory-field="lensing-array"']
};
for (const [domain,markers] of Object.entries(artRequired)) {
  const file=primaryFiles[domain];
  const item=core[domain];
  if (!file||!item) continue;
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (item.artContract!==PROFILE_RENDER_CONTRACT) failures.push(domain + ': v57 art contract missing or stale');
  for (const marker of markers) if (!source.includes(marker)) failures.push(domain + ': missing art-direction marker ' + marker);
}
for (const [domain,file] of Object.entries(primaryFiles)) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-visual-polish-contract="'+PROFILE_VISUAL_POLISH.policy+'"')) failures.push(domain + ': full-surface visual polish contract missing');
}
for (const [domain,file] of Object.entries(primaryFiles)) {
  if (domain==='hero') continue;
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (source.includes('>X / 0 / ∞</text>')) failures.push(domain + ': redundant identity footer returned');
  if (domain!=='galaxy' && />FIELD\s+\d+[A-Z]?<\/text>/.test(source)) failures.push(domain + ': redundant FIELD corner register returned');
  if (!source.includes('data-identity-footer="'+PROFILE_VISUAL_POLISH.identityFooter+'"')) failures.push(domain + ': identity footer deduplication contract missing');
}
for (const file of ['profile-galaxy-mobile-dark.svg','profile-galaxy-mobile-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-mobile-project-label-layout="'+PROFILE_VISUAL_POLISH.mobileGalaxyLabels+'"')) failures.push(file + ': collision-free mobile galaxy label rails missing');
  if ((source.match(/data-mobile-label-rail=/g)||[]).length<4) failures.push(file + ': too few mobile galaxy labels assigned to rails');
}
for (const file of ['profile-galaxy-dark.svg','profile-galaxy-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-desktop-project-label-layout="'+PROFILE_VISUAL_POLISH.desktopGalaxyLabels+'"')) failures.push(file + ': desktop galaxy edge-label rails missing');
  if ((source.match(/data-desktop-label-rail=/g)||[]).length<4) failures.push(file + ': too few desktop galaxy labels assigned to edge rails');
}
for (const file of ['profile-research-dark.svg','profile-research-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-desktop-research-header-layout="'+PROFILE_VISUAL_POLISH.desktopResearchHeaders+'"')) failures.push(file + ': desktop research header layout missing');
  if ((source.match(/data-desktop-matrix-header="angled-v1"/g)||[]).length<5) failures.push(file + ': desktop research headers were not collision-managed');
}
for (const file of ['profile-research-mobile-dark.svg','profile-research-mobile-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-mobile-research-header-layout="'+PROFILE_VISUAL_POLISH.mobileResearchHeaders+'"')) failures.push(file + ': compact mobile research header layout missing');
  if ((source.match(/data-mobile-matrix-header="angled-v1"/g)||[]).length<4) failures.push(file + ': mobile research headers were not collision-managed');
}
for (const file of ['profile-contrib-dark.svg','profile-contrib-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-contrib-layout="'+PROFILE_VISUAL_POLISH.contribLayout+'"')) failures.push(file + ': contribution metric grid layout missing');
}
for (const file of ['profile-footprint-dark.svg','profile-footprint-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-footprint-target-layout="'+PROFILE_VISUAL_POLISH.openSourceTargets+'"')) failures.push(file + ': desktop open-source target column fit missing');
  if ((source.match(/data-footprint-target-fit=/g)||[]).length<4) failures.push(file + ': open-source target labels were not fit into the safe column');
}
for (const file of ['profile-stars-dark.svg','profile-stars-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (source.includes('TRACKED SNAPSHOTS: 1') && !source.includes('data-single-snapshot-star-beacon="'+PROFILE_VISUAL_POLISH.singleSnapshotStars+'"')) failures.push(file + ': single-snapshot stars layout missing');
}
for (const file of ['profile-activity-dark.svg','profile-activity-light.svg','profile-activity-mobile-dark.svg','profile-activity-mobile-light.svg']) {
  const source=await fs.readFile(path.join(ASSETS,file),'utf8');
  if (!source.includes('data-activity-lane-rails="dual-chronology-v2"')) failures.push(file + ': activity chronology rails missing');
}

const mobilePrimaryFiles={hero:'profile-header-mobile-dark.svg',galaxy:'profile-galaxy-mobile-dark.svg',research:'profile-research-mobile-dark.svg',systems:'profile-systems-mobile-dark.svg',open:'profile-footprint-mobile-dark.svg',observatory:'profile-observatory-mobile-dark.svg',activity:'profile-activity-mobile-dark.svg',long:'profile-archive-mobile-dark.svg'};
const normalizedDensityRatio=(mobile,desktop,key)=>{
  const mobileArea=Math.max(1,mobile.width*mobile.height);
  const desktopArea=Math.max(1,desktop.width*desktop.height);
  const mobileValue=Number(mobile[key]||0);
  const desktopValue=Number(desktop[key]||0);
  if (!(mobileValue>0)||!(desktopValue>0)) return 0;
  return (mobileValue/mobileArea)/(desktopValue/desktopArea);
};

for (const [domain,file] of Object.entries(mobilePrimaryFiles)) {
  const item=surfaces.find(x=>x.file.endsWith(file));
  if (!item) continue;
  const desktop=core[domain];
  const densitySpec=domain==='hero'
    ? PROFILE_COSMIC_DENSITY.hero
    : domain==='galaxy'
      ? PROFILE_COSMIC_DENSITY.galaxy
      : PROFILE_COSMIC_DENSITY.primaryDomains;
  const paritySpec=domain==='hero'
    ? PROFILE_CROSS_DEVICE_PARITY.hero
    : domain==='galaxy'
      ? PROFILE_CROSS_DEVICE_PARITY.galaxy
      : PROFILE_CROSS_DEVICE_PARITY.primaryDomains;
  if (item.supportNebulaClusters<Number(densitySpec.mobileSupportNebulae||0)) failures.push(domain + ' mobile: dense-cosmos support nebulae regressed (' + item.supportNebulaClusters + ')');
  if (item.deepFieldObjects<Number(densitySpec.mobileDeepFieldObjects||0)) failures.push(domain + ' mobile: deep-field galaxy population regressed (' + item.deepFieldObjects + ')');
  if (domain==='hero'&&item.prominentGalaxies<PROFILE_COSMIC_DENSITY.hero.mobileProminentGalaxies) failures.push(domain + ' mobile: prominent galaxy population regressed (' + item.prominentGalaxies + ')');
  if (Math.abs(item.perceptualTimeScale-PROFILE_PERCEPTUAL_MOTION.desktopTimeScale)>.011) failures.push(domain + ' mobile: perceptual timing drifted from desktop parity (' + item.perceptualTimeScale + ')');
  if (desktop) {
    for (const key of ['animatedStars','deepFieldObjects','supportNebulaClusters']) {
      if (Number(desktop[key]||0)<=0) continue;
      const ratio=normalizedDensityRatio(item,desktop,key);
      if (ratio<Number(paritySpec.densityFloor||.88)) failures.push(domain + ' mobile: viewport-normalized ' + key + ' density parity regressed (' + ratio.toFixed(3) + ')');
    }
  }
}

for (const item of surfaces.filter(x=>/-horizon(?:-zh)?-(?:dark|light)\.svg$/.test(x.file))) {
  if (item.perceptualContract!==PROFILE_PERCEPTUAL_MOTION.policy) failures.push(item.file + ': transition perceptual-motion contract missing or stale');
  if (!(item.perceptualTimeScale>0&&item.perceptualTimeScale<=PROFILE_PERCEPTUAL_MOTION.transitionTimeScale)) failures.push(item.file + ': transition time scale is not visibly accelerated (' + item.perceptualTimeScale + ')');
}

const report={contract:'profile-visual-qa-v1',renderContract:PROFILE_RENDER_CONTRACT,summary:{surfaces:surfaces.length,animated:surfaces.filter(x=>x.animationCount>0).length,totalAnimations:surfaces.reduce((s,x)=>s+x.animationCount,0),failures:failures.length},budgets,core,surfaces,failures};
await fs.mkdir(path.dirname(OUT),{recursive:true});
await fs.writeFile(OUT,JSON.stringify(report,null,2)+'\n');
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode=1;
} else console.log(JSON.stringify(report.summary));
