import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {contributionScene} from './profile-contribution-scene.mjs';
import {PROFILE_SECTIONS} from './profile-sections.mjs';
import {writeProfileVisualInventory} from './profile-visual-qa.mjs';
import {themes,panelFrame} from './profile-render-primitives.mjs';
import {createRenderModel,detailIds,detailStem} from './profile-render-model.mjs';
import {createAssetStore,createIconRenderer} from './profile-render-assets.mjs';
import {createBrandRenderer} from './profile-render-brand.mjs';
import {createPanelRenderer} from './profile-render-panels.mjs';
import {createNativeRenderer} from './profile-render-native.mjs';
import {renderReadme} from './profile-render-readme.mjs';

// Composition root: wire one snapshot, shared primitives and platform adapters.
export async function buildProfile(ROOT){
 const assets=createAssetStore(ROOT),{write,save,generated}=assets;
 const [D,history,astronomy,octicons]=await Promise.all([
  assets.readJson('profile-data.json'),
  assets.readText('data/profile/history.jsonl'),
  assets.readText('assets/profile-header-dark.svg'),
  assets.readJson('scripts/profile-octicons.json')
 ]);
 const model=createRenderModel(D,history.trim().split(/\r?\n/).filter(Boolean).map(JSON.parse).sort((a,b)=>a.date.localeCompare(b.date)));
 const icons=createIconRenderer(octicons),identity=createBrandRenderer(model,astronomy,icons),panels=createPanelRenderer(model,assets),native=createNativeRenderer(model,icons);
 const {hero,uniqueLinks,linkKey,linkBadge,footer,navKey,navigationBadge,languageRail,navRail,identityMeaning,sharedBrand,chapterArt}=identity;
 const {worksArt,impact,sourceCompositionArt,detailArt,healthArt,typedRelations,theoryAtlas,sourceReferencePanel,historyOverview,impactOverview,dataPanel}=panels;
 const {R,C,signals,topologyNodes,detailPages}=model,{nativeIconName,nativeIconArt}=icons;
 const savePanel=(name,content,theme,domain)=>save(name,panelFrame(content,theme,domain));
for(const theme of Object.keys(themes))for(const mobile of [false,true]){
 const suffix='-'+(mobile?'mobile':'desktop')+'-'+theme+'.svg';
 for(const locale of ['en','zh']){
  await save('hero-'+locale+suffix,hero(locale,mobile,theme));
  for(const [i,section] of PROFILE_SECTIONS.entries())await save('chapter-'+locale+'-'+section.id+suffix,chapterArt(locale,theme,mobile,section,i));
  await save('identity-meaning-'+locale+suffix,identityMeaning(locale,theme,mobile));
  await savePanel('theory-'+locale+suffix,await theoryAtlas(locale,theme,mobile),theme,'knowledge');
  for(const [i,node] of topologyNodes.entries())await savePanel('source-topology-'+locale+'-'+(i+1)+suffix,sourceReferencePanel(locale,theme,mobile,node),theme,'systems');
  await savePanel('history-overview-'+locale+suffix,historyOverview(locale,theme,mobile),theme,'evolution');
  await savePanel('impact-overview-'+locale+suffix,impactOverview(locale,theme,mobile),theme,'impact');
  await savePanel('typed-relations-'+locale+suffix,typedRelations(locale,theme,mobile),theme,'relations');
  await savePanel('knowledge-'+locale+suffix,dataPanel('knowledge',locale,theme,mobile,'knowledge'),theme,'knowledge');
  await savePanel('relations-'+locale+suffix,dataPanel('collaboration',locale,theme,mobile,'relations'),theme,'relations');
  await savePanel('evolution-'+locale+suffix,dataPanel('evolution',locale,theme,mobile,'evolution'),theme,'evolution');
  await savePanel('impact-'+locale+suffix,await impact(locale,theme,mobile),theme,'impact');
  await savePanel('source-composition-'+locale+suffix,await sourceCompositionArt(locale,theme,mobile),theme,'systems');
  await savePanel('works-'+locale+suffix,await worksArt(locale,theme,mobile),theme,'systems');


  await save('footer-'+locale+suffix,footer(locale,theme,mobile));
  await savePanel('health-'+locale+suffix,healthArt(locale,theme,mobile),theme,'health');
  for(const id of detailIds){const pages=detailPages(id);for(const [i,rows] of pages.entries())await savePanel(detailStem(id,locale,i)+suffix,detailArt(id,rows,locale,theme,mobile),theme,id==='knowledge'?'knowledge':'systems');}
 }
}
for(const theme of Object.keys(themes)){
 for(const name of Object.keys(octicons))await save(nativeIconName(name,theme),nativeIconArt(name,theme));
 for(const v of uniqueLinks)await save(linkKey(v)+'-'+theme+'.svg',linkBadge(v,theme));
 for(const l of ['en','zh'])for(const s of PROFILE_SECTIONS)await save(navKey(l,s.id)+'-'+theme+'.svg',navigationBadge(l,s.id,s[l],theme));
 await save(navKey('en','english')+'-'+theme+'.svg',navigationBadge('en','english','English',theme));
 await save(navKey('zh','chinese')+'-'+theme+'.svg',navigationBadge('zh','chinese','中文',theme));
}
const spatial=contributionScene(D.contributions.current.days,D.contributions.current.from,false);
await write(path.join(ROOT,'data','profile','contribution-scene.json'),JSON.stringify({snapshotHash:D.snapshotHash,...spatial,route:spatial.route.map(v=>({index:v.index,pathIndex:v.pathIndex}))})+'\n');
const brands=Object.fromEntries(['en','zh'].map(l=>[l,sharedBrand(l)]));
await write(path.join(ROOT,'data','profile','brand.json'),JSON.stringify(brands,null,2)+'\n');
for(const locale of ['en','zh'])await write(path.join(ROOT,locale==='en'?'README.md':'README.zh-CN.md'),renderReadme(locale,brands[locale],model,native,identity));
for(const theme of Object.keys(themes))for(const [name,content] of native.semanticAssets(theme))await save(name,content);
await writeProfileVisualInventory(ROOT);
await assets.prune();
console.log(JSON.stringify({snapshot:D.snapshotHash,chapters:PROFILE_SECTIONS.length,projects:R.length,signals:signals.length,collaborations:C.repositories.length,generated:generated.size}));
return {generated:generated.size,snapshot:D.snapshotHash};
}
await buildProfile(process.argv[2]||fileURLToPath(new URL('../',import.meta.url)));
