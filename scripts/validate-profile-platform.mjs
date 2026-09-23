import fs from 'node:fs';
import { PROFILE_PLATFORM_CONTRACT, PROFILE_MOBILE_GIF_FALLBACK_STEMS, PROFILE_MOBILE_NATIVE_SVG_STEMS } from './profile-platform-contracts.mjs';

const read=file=>JSON.parse(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'));
const exists=file=>fs.existsSync(new URL('../'+file,import.meta.url));
const fail=[];
const data=read('profile-data.json');
const state=read('.profile-platform-state.json');
const analytics=read('data/profile/analytics.json');
const graph=read('data/profile/graph.json');
const events=read('data/profile/events.json');
const changes=read('data/profile/change-graph.json');
const archive=read('data/profile/archive.json');
const qa=read('data/profile/visual-qa.json');
const history=fs.readFileSync(new URL('../data/profile/history.jsonl',import.meta.url),'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);

if (data?.platform?.contract!==PROFILE_PLATFORM_CONTRACT) fail.push('profile-data platform contract mismatch');
if (state.version!==PROFILE_PLATFORM_CONTRACT) fail.push('platform state contract mismatch');
if (state.sourceHash!==data.snapshotHash) fail.push('platform state/source snapshot mismatch');
if (!history.length) fail.push('history must contain at least one daily snapshot');
if (new Set(history.map(x=>x.date)).size!==history.length) fail.push('history dates must be unique');
if (history.some((x,i)=>i&&history[i-1].date>x.date)) fail.push('history must be chronological');
if (!Array.isArray(events.events)||new Set(events.events.map(x=>x.id)).size!==events.events.length) fail.push('event stream ids must be unique');
if (!Array.isArray(graph.nodes)||graph.nodes.length!==(data.repositories?.source||[]).length) fail.push('project graph must contain every source repository exactly once');
if (!Array.isArray(graph.edges)) fail.push('project graph edges missing');
if (!Array.isArray(changes.changedDomains)||!changes.domains) fail.push('change graph malformed');
if (!analytics.growth||!analytics.activity||!analytics.diversity||!analytics.portfolio) fail.push('analytics families missing');
if (!Array.isArray(archive.months)||!Array.isArray(archive.years)) fail.push('archive summaries missing');
if (qa.failures?.length) fail.push(`visual QA reports ${qa.failures.length} failures`);
if (!exists('data/profile/source-cache.json')) fail.push('source cache missing');
const platform=data.platform||{};
if (!platform.budgets?.color||!platform.budgets?.motion) fail.push('platform visual budgets missing');
else {
  const colorTotal=Object.values(platform.budgets.color).reduce((sum,value)=>sum+Number(value||0),0);
  if (Math.abs(colorTotal-1)>1e-9) fail.push('platform color budget must sum to 1');
  for (const domain of ['hero','galaxy','research','systems','openSource','activity','observatory','navigation','archive']) {
    if (!Number.isFinite(Number(platform.budgets.motion?.[domain]))) fail.push('missing motion budget for '+domain);
  }
}
if (!Array.isArray(graph.nodes)||graph.nodes.some(node=>!node.physics||!Number.isFinite(Number(node.physics.orbitPhase))||!Number.isFinite(Number(node.physics.luminosity)))) {
  fail.push('project graph physics model is incomplete');
}
if (!platform.temporal||!Number.isFinite(Number(platform.temporal.annualPhase))) fail.push('temporal visual model missing');
const overlayContracts=[
  ['assets/profile-galaxy-dark.svg','project-relations-v1'],
  ['assets/profile-activity-dark.svg','event-meteor-field-v1'],
  ['assets/profile-observatory-dark.svg','adoption-lightcurve-v1'],
  ['assets/profile-capabilities-dark.svg','manifest-technology-orbit-v1'],
  ['assets/profile-systems-dark.svg','workflow-health-pulse-v1'],
  ['assets/profile-archive-dark.svg','time-machine-rings-v1']
];
for (const [file,overlay] of overlayContracts) {
  if (!exists(file)) { fail.push('platform visual missing: '+file); continue; }
  const source=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
  if (!source.includes('data-platform-contract="'+PROFILE_PLATFORM_CONTRACT+'"')) fail.push(file+' missing platform root contract');
  if (!source.includes('data-platform-overlay="'+overlay+'"')) fail.push(file+' missing '+overlay);
}
const month=archive.months?.at(-1)?.period, year=archive.years?.at(-1)?.period;
for (const [period,prefix] of [[month,'profile-month-'],[year,'profile-year-']]) {
  if (!period) continue;
  for (const theme of ['dark','light']) if (!exists('assets/archive/'+prefix+period+'-'+theme+'.svg')) fail.push('archive poster missing for '+period+' '+theme);
}
const readmes=['README.md','README.zh-CN.md'].map(file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'));
for (const [index,source] of readmes.entries()) {
  for (const stem of PROFILE_MOBILE_GIF_FALLBACK_STEMS) {
    if (!new RegExp(`profile-${stem}-mobile(?:-zh)?-(?:dark|light)\\.gif\\?v=`).test(source)) fail.push(`${index?'Chinese':'English'} README missing animated mobile GIF fallback for ${stem}`);
  }
  for (const stem of PROFILE_MOBILE_NATIVE_SVG_STEMS) {
    if (!new RegExp(`profile-${stem}-mobile(?:-zh)?-(?:dark|light)\\.svg\\?v=`).test(source)) fail.push(`${index?'Chinese':'English'} README missing native mobile SVG motion for ${stem}`);
    if (new RegExp(`profile-${stem}-mobile(?:-zh)?-(?:dark|light)\\.gif\\?v=`).test(source)) fail.push(`${index?'Chinese':'English'} README regressed native mobile SVG surface to GIF for ${stem}`);
  }
}
if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
console.log(JSON.stringify({ok:true,platformContract:PROFILE_PLATFORM_CONTRACT,historyDays:history.length,events:events.events.length,nodes:graph.nodes.length,edges:graph.edges.length}));
