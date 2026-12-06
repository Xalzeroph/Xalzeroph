import path from 'node:path';
import {readTraces,summarizeTraces} from './profile-living-traces.mjs';
import {observatoryArt} from './profile-render-living-traces.mjs';
import {traceObservations,traceFeedback,livingTracesSection} from './profile-render-traces-native.mjs';
import {fileURLToPath} from 'node:url';
import {hash} from './profile-platform-utils.mjs';
import {contributionScene} from './profile-contribution-scene.mjs';
import {PROFILE_SECTIONS} from './profile-sections.mjs';
import {writeProfileVisualInventory} from './profile-visual-qa.mjs';
import {createRenderModel} from './profile-render-model.mjs';
import {createAssetStore,createIconRenderer,rendererSignature} from './profile-render-assets.mjs';
import {createBrandRenderer} from './profile-render-brand.mjs';
import {createPanelRenderer} from './profile-render-panels.mjs';
import {createNativeRenderer} from './profile-render-native.mjs';
import {renderReadme} from './profile-render-readme.mjs';
import {createRenderPlan,appendTraceCardJobs} from './profile-render-plan.mjs';
import {compileNaiwaWorld} from './profile-render-naiwa.mjs';
import {compileSvgDelivery,publishDeliveryUrls} from './profile-svg-delivery.mjs';

// Composition root: one snapshot, one artifact plan, and one asset executor.
export async function buildProfile(ROOT){
 const assets=createAssetStore(ROOT);
 const naiModule=new URL("./profile-render-naiwa.mjs",import.meta.url);
 const [D,history,astronomy,octicons,signature,naiwaSignature,anchors,images]=await Promise.all([
  assets.readJson('profile-data.json'),
  assets.readText('data/profile/history.jsonl'),
  assets.readText('assets/profile-header-dark.svg'),
  assets.readJson('scripts/profile-octicons.json'),
  rendererSignature(new URL(import.meta.url),new Set([naiModule.href])),
  rendererSignature(naiModule),
  assets.sourceHash('assets/atelier/theory-anchors.json'),
  Promise.all(['theory','works','composition','hero-art'].map(async kind=>[kind,Object.fromEntries(await Promise.all(['light','dark'].map(async theme=>[theme,await assets.sourceHash('assets/atelier/'+kind+'-'+theme+'.png')])))]))
 ]);
 const model=createRenderModel(D,history.trim().split(/\r?\n/).filter(Boolean).map(JSON.parse).sort((a,b)=>a.date.localeCompare(b.date)));
 const traces=await readTraces(ROOT);
 model.livingTraces=summarizeTraces(traces,D.platform.temporal.date);
 const icons=createIconRenderer(octicons),identity=createBrandRenderer(model,astronomy,icons,assets),panels=createPanelRenderer(model,assets),native=createNativeRenderer(model,icons);
 const spatial=contributionScene(D.contributions.current.days,D.contributions.current.from,false);
 const brands=Object.fromEntries(['en','zh'].map(l=>[l,identity.sharedBrand(l)]));
 // Compose both locales first; native components register their semantic assets.
 let pages=['en','zh'].map(l=>[l==='en'?'README.md':'README.zh-CN.md',renderReadme(l,brands[l],model,native,identity)]);
 const sources={header:hash(astronomy),icons:hash(JSON.stringify(octicons)),anchors,...Object.fromEntries(images)};
 const jobs=createRenderPlan({model,identity,panels,native,icons,octicons,sources});
 const nai=await compileNaiwaWorld(ROOT,pages,jobs,assets,signature,naiwaSignature);
 const observations=traceObservations(nai.world);
 const presented={...model.livingTraces,feedback:traceFeedback(nai.world)};
 pages=traces.issue?nai.pages.map(([file,content])=>{const l=file==='README.md'?'en':'zh';return [file,content.replace(livingTracesSection(l,model.I,model.livingTraces),livingTracesSection(l,model.I,presented))];}):nai.pages;
 appendTraceCardJobs(jobs,presented);
 if(traces.issue)for(const theme of ['dark','light'])jobs.push({name:'living-traces-observatory-'+theme+'.svg',input:hash(JSON.stringify([model.livingTraces,observations])),render:()=>observatoryArt(theme,model.livingTraces,observations)});
 const {reused,rendered}=await assets.execute(jobs,signature);
 const delivery=await compileSvgDelivery(ROOT,pages,assets,nai.deliveryGroups);
 pages=publishDeliveryUrls(ROOT,delivery.pages,D.identity);
 await Promise.all([
  assets.write(path.join(ROOT,'data','profile','delivery-metrics.json'),JSON.stringify({snapshot:D.snapshotHash,views:delivery.metrics,animated:delivery.animated,traces:delivery.traces},null,2)+'\n'),
  assets.write(path.join(ROOT,'data','profile','naiwa-world.json'),JSON.stringify(nai.world,null,2)+'\n'),
  assets.write(path.join(ROOT,'data','profile','contribution-scene.json'),JSON.stringify({snapshotHash:D.snapshotHash,...spatial,route:spatial.route.map(v=>({index:v.index,pathIndex:v.pathIndex}))})+'\n'),
  assets.write(path.join(ROOT,'data','profile','brand.json'),JSON.stringify(brands,null,2)+'\n'),
  assets.write(path.join(ROOT,'data','profile','hub-presentation.json'),JSON.stringify(model.hubPresentation,null,2)+'\n'),
  ...pages.map(([file,content])=>assets.write(path.join(ROOT,file),content))
 ]);
 await writeProfileVisualInventory(ROOT,reused);
 await assets.prune();
 const result={snapshot:D.snapshotHash,chapters:PROFILE_SECTIONS.length,projects:model.R.length,signals:model.signals.length,collaborations:model.C.repositories.length,generated:assets.generated.size,rendered,reused:reused.size,delivery:{merged:delivery.merged,sheets:delivery.sheets,animated:delivery.animated,traces:delivery.traces,views:delivery.metrics}};
 console.log(JSON.stringify(result));
 return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await buildProfile(process.argv[2]||fileURLToPath(new URL('../',import.meta.url)));
