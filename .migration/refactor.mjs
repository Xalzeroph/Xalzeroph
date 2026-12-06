import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {execFileSync} from 'node:child_process';

const root = process.cwd();
const read = p => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const write = (p, content) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
};
const mapping = {
  'apply-profile-art-direction.mjs': 'src/cli/render.mjs',
  'update-profile.mjs': 'src/cli/update.mjs',
  'update-profile-platform.mjs': 'src/cli/enrich.mjs',
  'profile-build-plan.mjs': 'src/cli/plan.mjs',
  'update-brand-catalog.mjs': 'src/cli/update-icons.mjs',
  'validate-profile.mjs': 'src/cli/validate-profile.mjs',
  'validate-profile-snapshot.mjs': 'src/cli/validate-snapshot.mjs',
  'validate-profile-platform.mjs': 'src/cli/validate-platform.mjs',
  'profile-visual-qa.mjs': 'src/presentation/visual-inventory.mjs',
  'profile-brand-icons.mjs': 'src/presentation/icons/catalog.mjs',
  'profile-brand-catalog.json': 'assets/icons/simple-icons.json',
  'profile-octicons.json': 'assets/icons/octicons.json',
  'profile-octicons.LICENSE': 'assets/icons/octicons.LICENSE',
  'profile-composition-contracts.mjs': 'src/presentation/composition-policy.mjs',
  'profile-visual-contracts.mjs': 'src/presentation/visual-policy.mjs',
  'profile-scale-contracts.mjs': 'src/presentation/layout/scale.mjs',
  'profile-sections.mjs': 'src/domain/profile/sections.mjs',
  'profile-platform-contracts.mjs': 'src/domain/profile/limits.mjs',
  'profile-selection-policy.mjs': 'src/domain/profile/selection.mjs',
  'profile-snapshot-model.mjs': 'src/domain/profile/snapshot.mjs',
  'profile-contribution-scene.mjs': 'src/domain/contribution/route.mjs',
  'profile-living-traces.mjs': 'src/domain/visitor/state.mjs',
  'profile-github-activity.mjs': 'src/sources/github/activity.mjs',
  'profile-github-identity.mjs': 'src/sources/github/identity.mjs',
  'profile-github-repositories.mjs': 'src/sources/github/repositories.mjs',
  'profile-source-client.mjs': 'src/sources/client.mjs',
  'profile-publications-source.mjs': 'src/sources/publications.mjs',
  'profile-writing-source.mjs': 'src/sources/feeds.mjs',
  'profile-platform-source.mjs': 'src/sources/repository-analysis.mjs',
  'profile-platform-history.mjs': 'src/analytics/history.mjs',
  'profile-platform-model.mjs': 'src/analytics/portfolio.mjs',
  'profile-platform-archive.mjs': 'src/presentation/archive.mjs',
  'profile-hub-presentation.mjs': 'src/presentation/hub-model.mjs',
  'profile-motion-dna.mjs': 'src/presentation/motion.mjs',
  'profile-presentation-text.mjs': 'src/presentation/typography/format.mjs',
  'profile-text-layout.mjs': 'src/presentation/typography/measure.mjs',
  'profile-render-brand.mjs': 'src/presentation/components/brand.mjs',
  'profile-render-model.mjs': 'src/presentation/model.mjs',
  'profile-render-native.mjs': 'src/presentation/components/native.mjs',
  'profile-render-panels.mjs': 'src/presentation/components/panels.mjs',
  'profile-data-visuals.mjs': 'src/presentation/components/analytics.mjs',
  'profile-render-primitives.mjs': 'src/presentation/svg/primitives.mjs',
  'profile-render-markup.mjs': 'src/presentation/readme/markup.mjs',
  'profile-render-readme.mjs': 'src/presentation/readme/document.mjs',
  'profile-render-traces-native.mjs': 'src/presentation/components/visitor-markup.mjs',
  'profile-render-living-traces.mjs': 'src/presentation/components/visitor-art.mjs',
  'profile-render-assets.mjs': 'src/compiler/artifact-store.mjs',
  'profile-raster-delivery.mjs': 'src/compiler/raster-delivery.mjs',
  'profile-svg-delivery.mjs': 'src/compiler/svg-delivery.mjs',
  'profile-render-plan.mjs': 'src/compiler/render-plan.mjs',
  'profile-trace-resources.mjs': 'src/naiwa/world/resources.mjs',
  'profile-naiwa-planner.mjs': 'src/naiwa/planning/scheduler.mjs',
  'profile-render-naiwa.mjs': 'src/naiwa/simulation.mjs',
  'profile-source-references.py': 'python/profile_atelier/source/references.py',
  'atelier-scenes.py': 'python/profile_atelier/scenes/atelier.py',
  'build-naiwa-assets.py': 'python/profile_atelier/naiwa/source_assets.py',
  'build-naiwa-motion.py': 'python/profile_atelier/naiwa/motion_features.py',
  'build-naiwa-wardrobe.py': 'python/profile_atelier/wardrobe/compiler.py',
  'pack-profile-images.py': 'python/profile_atelier/textures/raster.py',
  'render-profile-qa.sh': 'tools/visual-regression.sh',
};
const coreOwners = {
  'src/core/hash.ts': ['canonical','hash','fnv1a'],
  'src/core/statistics.ts': ['finite','clamp','normalizedEntropy','gini','coefficientOfVariation','median','jaccardScore','jaccard'],
  'src/core/sparse-intersection.ts': ['sharedFeaturePairs'],
  'src/core/time.ts': ['isoDate','daysSince','niceMilestones','nextMilestone','crossedMilestones'],
  'src/core/collections.ts': ['unique','words'],
  'src/core/storage.ts': ['parseHistory','readJson','readText'],
};
const coreByName = new Map(Object.entries(coreOwners).flatMap(([p,names]) => names.map(n=>[n,p])));
const splitSpecs = {
  'profile-render-naiwa.mjs': {
    'src/naiwa/configuration.mjs': ['naiAppearance','policy','precision','pose','reversePose'],
    'src/naiwa/world/habitat.mjs': ['dimension','viewports','appearance','pictureVariants','visibleSurfaces','layoutSlotKey','inheritedLayoutSlots','projectedName','projectSurface','surfaceMarkup','habitatGeometry','floorRange','gatheringSites','documentDistances','directedRoute'],
    'src/naiwa/planning/random.mjs': ['randomStream','shuffle','median','weightedChoice'],
    'src/naiwa/motion/model.mjs': ['buildMotionGraph','motionModel'],
    'src/naiwa/population/demography.mjs': ['population'],
    'src/naiwa/world/activity.mjs': ['activityContext','surfaceActivity','affinity','visibilityPrior','interest','habitatKeys','exposure'],
    'src/naiwa/behavior/memory.mjs': ['explorerIdentities','priorMemory','behavior'],
    'src/naiwa/planning/trajectory.mjs': ['circuit','buildTimeline'],
    'src/naiwa/motion/timeline.mjs': ['sec','keys','track','motionTracks'],
    'src/naiwa/motion/sampling.mjs': ['clipRuns','featureDistance','distanceProfiles','distanceProfile','loopWindow','loopPhase','sampleAction','sampledRun','footageCache','footage'],
    'src/naiwa/rendering/actors.mjs': ['frameViewport','frameCell','frameNumber','framePosition','frameBounds','framePath','frameWindow','clipTracks','actorClips','compileActorProgram','overlay'],
    'src/naiwa/appearance/wardrobe.mjs': ['wardrobeEncoder','prepareWardrobe','collectWardrobe','resolveWardrobe'],
    'src/naiwa/simulation.mjs': ['compileNaiwaWorld'],
  },
  'profile-render-assets.mjs': {
    'src/compiler/artifact-store.mjs': ['createAssetStore'],
    'src/presentation/icons/render.mjs': ['createIconRenderer'],
    'src/compiler/dependency-graph.mjs': ['moduleClosure','rendererSignature'],
  },
};
const renames = {
  'profile-render-naiwa.mjs': {
    naiAppearance:'appearanceCatalog', population:'derivePopulation',
    keys:'normalizeKeyframes', track:'compileAnimationTrack', sec:'roundSeconds',
    clipRuns:'mergeClipRuns', footage:'sampleMotionFootage',
    overlay:'renderActorOverlay', buildTimeline:'planMotionTimeline',
    prepareWardrobe:'compileWardrobeTextures', collectWardrobe:'collectTextureRequests',
    resolveWardrobe:'resolveTextureRequests',
  },
};
const inputFiles = fs.readdirSync('scripts').filter(n=>n.endsWith('.mjs'));
const program = ts.createProgram(inputFiles.map(n=>path.resolve('scripts',n)), {
  allowJs:true, checkJs:false, target:ts.ScriptTarget.ESNext, module:ts.ModuleKind.NodeNext,
  moduleResolution:ts.ModuleResolutionKind.NodeNext, noEmit:true,
});
const checker=program.getTypeChecker();
const outputNames = new Map();
const sourceGroups = new Map();
function declarationNames(node) {
  if(ts.isVariableStatement(node))return node.declarationList.declarations.map(d=>d.name).filter(ts.isIdentifier);
  if((ts.isFunctionDeclaration(node)||ts.isClassDeclaration(node))&&node.name)return [node.name];
  return [];
}
for(const [file,spec] of Object.entries(splitSpecs)) {
  const source=program.getSourceFile(path.resolve('scripts',file));
  const byName=new Map(Object.entries(spec).flatMap(([p,names])=>names.map(n=>[n,p])));
  const owners=new Map(), groups=new Map();
  for(const stmt of source.statements){
    if(ts.isImportDeclaration(stmt))continue;
    const names=declarationNames(stmt);
    if(!names.length)throw Error('Unexpected top-level statement in '+file+': '+stmt.getText(source).slice(0,100));
    const owner=byName.get(names[0].text);
    if(!owner)throw Error('Unassigned declaration '+file+': '+names[0].text);
    if(!groups.has(owner))groups.set(owner,[]);
    groups.get(owner).push(stmt);
    for(const name of names){
      owners.set(checker.getSymbolAtLocation(name),{owner,name:name.text});
      outputNames.set(file+':'+name.text,{owner,name:renames[file]?.[name.text]??name.text});
    }
  }
  sourceGroups.set(file,{source,groups,owners});
}
function rel(from,to){
  const p=path.posix.relative(path.posix.dirname(from),to);
  return p.startsWith('.')?p:'./'+p;
}
function sourcePath(oldFile,target,symbol){
  if(target==='profile-platform-utils.mjs'){
    const p=coreByName.get(symbol);
    if(!p)throw Error('Unknown core symbol '+symbol+' in '+oldFile);
    return {path:p,name:symbol};
  }
  const split=outputNames.get(target+':'+symbol);
  if(split)return {path:split.owner,name:split.name};
  if(!mapping[target])throw Error('Unmapped local dependency '+target+' in '+oldFile);
  return {path:mapping[target],name:symbol};
}
function rewriteLiteral(value,from){
  if(value.startsWith('./')){
    const name=value.slice(2);
    if(mapping[name])return rel(from,mapping[name]);
  }
  if(value.startsWith('../')){
    const target=value.slice(3);
    if(target==='')return rel(from,'.')+'/';
    if(target.startsWith('assets/')||target.startsWith('data/')||target.startsWith('node_modules/')||target.startsWith('.')||target==='profile-data.json')return rel(from,target);
  }
  if(value.startsWith('scripts/')&&mapping[value.slice(8)])return mapping[value.slice(8)];
  return value;
}
function importBindings(stmt,source,file){
  const spec=stmt.moduleSpecifier.text,clause=stmt.importClause;
  const bindings=[];
  if(!clause)return bindings;
  if(clause.name)bindings.push({id:clause.name,kind:'default',local:clause.name.text,imported:'default',spec});
  if(clause.namedBindings){
    if(ts.isNamespaceImport(clause.namedBindings))bindings.push({id:clause.namedBindings.name,kind:'namespace',local:clause.namedBindings.name.text,imported:'*',spec});
    else for(const el of clause.namedBindings.elements)bindings.push({id:el.name,kind:'named',local:el.name.text,imported:(el.propertyName??el.name).text,spec});
  }
  return bindings;
}
function renderImports(bindings,from,file){
  const groups=new Map();
  for(const b of bindings){
    let target=b.spec, imported=b.imported;
    if(target.startsWith('./')){
      const mapped=sourcePath(file,target.slice(2),imported);
      target=rel(from,mapped.path);imported=mapped.name;
    }
    const local=b.local;
    if(!groups.has(target))groups.set(target,[]);
    groups.get(target).push({...b,local,imported});
  }
  const lines=[];
  for(const [spec,bs] of groups){
    const named=bs.filter(b=>b.kind==='named').map(b=>b.imported===b.local?b.imported:b.imported+' as '+b.local);
    for(const b of bs.filter(b=>b.kind==='default'))lines.push('import '+b.local+' from '+JSON.stringify(spec)+';');
    for(const b of bs.filter(b=>b.kind==='namespace'))lines.push('import * as '+b.local+' from '+JSON.stringify(spec)+';');
    if(named.length)lines.push('import { '+[...new Set(named)].join(', ')+' } from '+JSON.stringify(spec)+';');
  }
  return lines.join('\n');
}
function apply(text,edits,offset=0){
  let last=text.length+offset;
  for(const [start,end,value] of edits.sort((a,b)=>b[0]-a[0])){
    if(end>last)throw Error('Overlapping edits');
    text=text.slice(0,start-offset)+value+text.slice(end-offset);
    last=start;
  }
  return text;
}
function rewriteNode(node,source,from,ownerInfo,external,used,refs,edits,file) {
  if(ts.isIdentifier(node)){
    const sym=checker.getSymbolAtLocation(node);
    if(external.has(sym))used.add(external.get(sym));
    const local=ownerInfo?.get(sym);
    if(local){
      if(local.owner!==from)refs.set(local.name,local.owner);
      const name=renames[file]?.[local.name];
      if(name&&node.text!==name){
        if(ts.isShorthandPropertyAssignment(node.parent))edits.push([node.getStart(source),node.end,node.text+': '+name]);
        else edits.push([node.getStart(source),node.end,name]);
      }
    }
  }
  if(ts.isStringLiteral(node)){
    const value=rewriteLiteral(node.text,from);
    if(value!==node.text)edits.push([node.getStart(source),node.end,JSON.stringify(value)]);
  }
  ts.forEachChild(node,n=>rewriteNode(n,source,from,ownerInfo,external,used,refs,edits,file));
}
for(const file of inputFiles){
  if(file==='profile-platform-utils.mjs')continue;
  const source=program.getSourceFile(path.resolve('scripts',file));
  const imports=source.statements.filter(ts.isImportDeclaration).flatMap(n=>importBindings(n,source,file));
  const external=new Map(imports.map(b=>[checker.getSymbolAtLocation(b.id),b]));
  const split=sourceGroups.get(file);
  if(split){
    for(const [from,nodes] of split.groups){
      const used=new Set(),refs=new Map(),chunks=[];
      for(const stmt of nodes){
        const edits=[];
        rewriteNode(stmt,source,from,split.owners,external,used,refs,edits,file);
        // Only declarations referenced by another module or already public are exported.
        const names=declarationNames(stmt);
        const isExported=stmt.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword);
        const referenced=names.some(n=>{
          const symbol=checker.getSymbolAtLocation(n);
          for(const [other,others] of split.groups)if(other!==from){
            let found=false;
            function visit(node){if(ts.isIdentifier(node)&&checker.getSymbolAtLocation(node)===symbol)found=true;if(!found)ts.forEachChild(node,visit);}
            for(const otherNode of others){visit(otherNode);if(found)return true;}
          }
          return false;
        });
        if(!isExported&&referenced)edits.push([stmt.getStart(source),stmt.getStart(source),'export ']);
        chunks.push(apply(source.text.slice(stmt.getFullStart(),stmt.end),edits,stmt.getFullStart()));
      }
      const cross=[...refs].map(([name,owner])=>({kind:'named',local:renames[file]?.[name]??name,imported:renames[file]?.[name]??name,spec:rel(from,owner)}));
      // Cross-module bindings already use their destination paths.
      const crossGroups=new Map();
      for(const b of cross){if(!crossGroups.has(b.spec))crossGroups.set(b.spec,[]);crossGroups.get(b.spec).push(b.local);}
      const header=[renderImports([...used],from,file),...[...crossGroups].map(([p,n])=>'import { '+n.join(', ')+' } from '+JSON.stringify(p)+';')].filter(Boolean).join('\n');
      write(from,header+'\n'+chunks.join('\n')+'\n');
    }
  }else{
    const from=mapping[file],edits=[];
    for(const stmt of source.statements){
      if(ts.isImportDeclaration(stmt)){edits.push([stmt.getStart(source),stmt.end,'']);continue;}
      rewriteNode(stmt,source,from,null,external,new Set(),new Map(),edits,file);
    }
    write(from,renderImports(imports,from,file)+'\n'+apply(source.text,edits).trimStart());
  }
}
for(const [old,p] of Object.entries(mapping)){
  if(old.endsWith('.mjs')||old==='build-naiwa-wardrobe.py')continue;
  fs.mkdirSync(path.dirname(p),{recursive:true});
  fs.copyFileSync('scripts/'+old,p);
}
const core = read('scripts/profile-platform-utils.mjs');
const coreSource=ts.createSourceFile('core.mjs',core,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
for(const [p,names] of Object.entries(coreOwners)){
  const chunks=coreSource.statements.filter(n=>declarationNames(n).some(d=>names.includes(d.text))).map(n=>n.getFullText(coreSource));
  const needed = p.endsWith('hash.ts')?"import crypto from 'node:crypto';\n":p.endsWith('time.ts')?"import { finite } from './statistics.ts';\n":'';
  write(p,needed+chunks.join('\n'));
}
// Core modules are rewritten as strict, standalone TypeScript implementations below.
write('src/core/hash.ts',"import { createHash } from 'node:crypto';\n\n/** Stable serialization for content-addressed build inputs. */\nexport function canonical(value: unknown): string {\n  if (value === undefined) return 'null';\n  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';\n  if (value && typeof value === 'object') {\n    const record = value as Record<string, unknown>;\n    return '{' + Object.keys(record).sort().map(key => JSON.stringify(key) + ':' + canonical(record[key])).join(',') + '}';\n  }\n  return JSON.stringify(value);\n}\n\nexport function hash(value: unknown): string {\n  return createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex');\n}\n\nexport function fnv1a(value: unknown): number {\n  let hashValue = 0x811c9dc5;\n  for (const byte of Buffer.from(String(value))) {\n    hashValue ^= byte;\n    hashValue = Math.imul(hashValue, 0x01000193);\n  }\n  return hashValue >>> 0;\n}\n");
write('src/core/statistics.ts',"export function finite(value: unknown): number {\n  const number = Number(value);\n  return Number.isFinite(number) ? number : 0;\n}\n\nexport const clamp = (value: unknown, min = 0, max = 1): number =>\n  Math.min(max, Math.max(min, finite(value)));\n\ntype Samples = readonly unknown[] | null | undefined;\n\nexport function normalizedEntropy(values: Samples): number {\n  const positive = (values ?? []).map(finite).filter(value => value > 0);\n  if (positive.length <= 1) return 0;\n  const total = positive.reduce((sum, value) => sum + value, 0);\n  if (total <= 0) return 0;\n  const entropy = -positive.reduce((sum, value) => {\n    const probability = value / total;\n    return sum + probability * Math.log(probability);\n  }, 0);\n  return clamp(entropy / Math.log(positive.length));\n}\n\nexport function gini(values: Samples): number {\n  const ordered = (values ?? []).map(value => Math.max(0, finite(value))).sort((a, b) => a - b);\n  const n = ordered.length;\n  const total = ordered.reduce((sum, value) => sum + value, 0);\n  if (!n || total <= 0) return 0;\n  const weighted = ordered.reduce((sum, value, index) => sum + (index + 1) * value, 0);\n  return clamp((2 * weighted) / (n * total) - (n + 1) / n);\n}\n\nexport function coefficientOfVariation(values: Samples): number {\n  const nonnegative = (values ?? []).map(finite).filter(value => value >= 0);\n  if (!nonnegative.length) return 0;\n  const mean = nonnegative.reduce((sum, value) => sum + value, 0) / nonnegative.length;\n  if (mean <= 0) return 0;\n  return Math.sqrt(nonnegative.reduce((sum, value) => sum + (value - mean) ** 2, 0) / nonnegative.length) / mean;\n}\n\nexport function median(values: Samples): number {\n  const ordered = (values ?? []).map(finite).filter(Number.isFinite).sort((a, b) => a - b);\n  if (!ordered.length) return 0;\n  const middle = Math.floor(ordered.length / 2);\n  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;\n}\n\nexport const jaccardScore = (leftSize: number, rightSize: number, intersection: number): number =>\n  intersection / Math.max(1, leftSize + rightSize - intersection);\n\nexport function jaccard<T>(left: Iterable<T> | null | undefined, right: Iterable<T> | null | undefined): number {\n  const a = left instanceof Set ? left : new Set(left ?? []);\n  const b = right instanceof Set ? right : new Set(right ?? []);\n  const [small, large] = a.size <= b.size ? [a, b] : [b, a];\n  let intersection = 0;\n  for (const feature of small) if (large.has(feature)) intersection++;\n  return jaccardScore(a.size, b.size, intersection);\n}\n");
write('src/core/sparse-intersection.ts',"interface Posting {\n  readonly ids: number[];\n  cursor: number;\n}\n\nexport interface FeatureIntersection {\n  readonly i: number;\n  readonly j: number;\n  readonly count: Uint32Array;\n}\n\n/**\n * Enumerate nonempty row intersections using ordered inverted lists.\n * Time is proportional to incidences plus the enumerated posting pairs;\n * memory is bounded by the index and one sparse row of counts.\n */\nexport function* sharedFeaturePairs<T>(rows: readonly (readonly ReadonlySet<T>[])[]): Generator<FeatureIntersection> {\n  if (!rows.length) return;\n  const index = Array.from({ length: rows[0].length }, () => new Map<T, Posting>());\n  for (const [i, row] of rows.entries()) {\n    for (const [dimension, features] of row.entries()) {\n      const postings = index[dimension];\n      for (const feature of features) {\n        let posting = postings.get(feature);\n        if (!posting) {\n          posting = { ids: [], cursor: 0 };\n          postings.set(feature, posting);\n        }\n        posting.ids.push(i);\n      }\n    }\n  }\n  for (const [i, row] of rows.entries()) {\n    const counts = new Map<number, Uint32Array>();\n    for (const [dimension, features] of row.entries()) {\n      const postings = index[dimension];\n      for (const feature of features) {\n        const posting = postings.get(feature)!;\n        for (let cursor = ++posting.cursor; cursor < posting.ids.length; cursor++) {\n          const j = posting.ids[cursor];\n          let count = counts.get(j);\n          if (!count) {\n            count = new Uint32Array(row.length);\n            counts.set(j, count);\n          }\n          count[dimension]++;\n        }\n      }\n    }\n    for (const [j, count] of counts) yield { i, j, count };\n  }\n}\n");
write('src/core/time.ts',"import { finite } from './statistics.ts';\n\nexport function isoDate(value?: string | number | Date | null): string {\n  const date = value ? new Date(value) : new Date();\n  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);\n}\n\nexport function daysSince(value?: string | null): number {\n  const timestamp = Date.parse(value || '');\n  return Number.isFinite(timestamp) ? Math.max(0, (Date.now() - timestamp) / 86_400_000) : 3650;\n}\n\nexport const niceMilestones = Object.freeze([1,2,5,10,25,50,100,250,500,1000,2500,5000,10000,25000,50000,100000]);\nexport const nextMilestone = (value: unknown): number =>\n  niceMilestones.find(milestone => milestone > finite(value)) || Math.ceil(Math.max(1, finite(value)) / 100000 + 1) * 100000;\nexport const crossedMilestones = (before: unknown, after: unknown): number[] =>\n  niceMilestones.filter(milestone => milestone > finite(before) && milestone <= finite(after));\n");
write('src/core/collections.ts',"export function unique<T>(values: readonly T[] | null | undefined): T[] {\n  return [...new Set((values || []).filter(Boolean))];\n}\n\nexport const words = (value: unknown): string[] =>\n  unique(String(value || '').toLowerCase().replace(/[^a-z0-9+.#-]+/g, ' ').split(/\\s+/).filter(word => word.length >= 3));\n");
write('src/core/storage.ts',"import type { readFile } from 'node:fs/promises';\n\ntype FileReader = { readFile: typeof readFile };\ntype FilePath = string | URL;\n\nexport function parseHistory(text: unknown): unknown[] {\n  return String(text || '').split(/\\r?\\n/).filter(Boolean).map(line => {\n    try { return JSON.parse(line) as unknown; } catch { return null; }\n  }).filter(Boolean);\n}\n\nexport async function readJson<T = Record<string, unknown>>(fs: FileReader, file: FilePath, fallback = {} as T): Promise<T> {\n  try { return JSON.parse(await fs.readFile(file, 'utf8')) as T; } catch { return fallback; }\n}\n\nexport async function readText(fs: FileReader, file: FilePath, fallback = ''): Promise<string> {\n  try { return await fs.readFile(file, 'utf8'); } catch { return fallback; }\n}\n");
// Dependency traversal follows actual imports and static resource URLs.
write('src/compiler/dependency-graph.mjs',"import fs from 'node:fs/promises';\nimport ts from 'typescript';\nimport { hash } from '../core/hash.ts';\n\n/** Traverse source imports and local resources using the TypeScript parser. */\nexport async function moduleClosure(entry, excluded = new Set()) {\n  const sources = new Map();\n  async function visit(url) {\n    if (excluded.has(url.href) || sources.has(url.href)) return;\n    sources.set(url.href, '');\n    const source = await fs.readFile(url, 'utf8');\n    sources.set(url.href, hash(source));\n    const dependencies = new Set();\n    if (/\\.(?:mjs|js|ts)$/.test(url.pathname)) {\n      const tree = ts.createSourceFile(url.pathname, source, ts.ScriptTarget.Latest, true);\n      function inspect(node) {\n        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {\n          const specifier = node.moduleSpecifier.text;\n          if (specifier.startsWith('.')) dependencies.add(specifier);\n        }\n        if (ts.isNewExpression(node) && node.expression.getText(tree) === 'URL' && node.arguments?.length === 2) {\n          const [resource, base] = node.arguments;\n          if (ts.isStringLiteral(resource) && base.getText(tree) === 'import.meta.url' && /^\\.\\.?\\//.test(resource.text) && /\\.(?:json|py)$/.test(resource.text)) dependencies.add(resource.text);\n        }\n        ts.forEachChild(node, inspect);\n      }\n      inspect(tree);\n    } else if (url.pathname.endsWith('.py')) {\n      // Internal Python modules use relative imports within profile_atelier.\n      for (const match of source.matchAll(/^from\\s+\\.([a-z_][\\w.]*)\\s+import\\s+/gm)) dependencies.add('./' + match[1].replaceAll('.', '/') + '.py');\n    }\n    await Promise.all([...dependencies].map(dependency => visit(new URL(dependency, url))));\n  }\n  await visit(entry);\n  return sources;\n}\n\nexport async function rendererSignature(entry, excluded) {\n  const sources = await moduleClosure(entry, excluded);\n  const root = new URL('../../', import.meta.url).href;\n  return hash(JSON.stringify([...sources].map(([url, digest]) => [url.startsWith(root) ? url.slice(root.length) : url, digest]).sort(([a], [b]) => a.localeCompare(b))));\n}\n");
// Paths constructed with concatenation cannot be rewritten as complete literals.
let s=read('src/cli/validate-platform.mjs').replaceAll("'../'+file","'../../'+file").replaceAll('"../"+file','"../../"+file');
write('src/cli/validate-platform.mjs',s);
s=read('src/cli/plan.mjs');
s=s.replace("f==='python/profile_atelier/scenes/atelier.py'||f==='python/profile_atelier/naiwa/source_assets.py'||f==='python/profile_atelier/naiwa/motion_features.py'","f.startsWith('python/profile_atelier/') && !f.startsWith('python/profile_atelier/source/')");
write('src/cli/plan.mjs',s);
s=read('python/profile_atelier/naiwa/source_assets.py').replaceAll('build-naiwa-motion.py','motion_features.py');
write('python/profile_atelier/naiwa/source_assets.py',s);
s=read('tools/visual-regression.sh').replaceAll('scripts/profile-visual-qa.mjs','src/presentation/visual-inventory.mjs');
write('tools/visual-regression.sh',s);
s=read('src/naiwa/simulation.mjs');
s=s.replace(/assets\.sourceHash\(["']python\/profile_atelier\/wardrobe\/compiler\.py["']\)/,"rendererSignature(new URL('../../python/profile_atelier/wardrobe/compiler.py', import.meta.url))");
if(s.includes('rendererSignature('))s="import { rendererSignature } from '../compiler/dependency-graph.mjs';\n"+s;
write('src/naiwa/simulation.mjs',s);
s=read('src/naiwa/appearance/wardrobe.mjs');
s=s.replace(/spawn\('python',\s*\[fileURLToPath\(wardrobeEncoder\),\s*root\]/,"spawn('python', ['-m', 'profile_atelier.wardrobe.compiler', root]");
s=s.replace(/^.*import.*fileURLToPath.*\n/m,''); 
// Keep the static resource URL as the encoder's source fingerprint entry.
s=s.replace(/^const wardrobeEncoder=/m,'export const wardrobeEncoder=');
write('src/naiwa/appearance/wardrobe.mjs',s);
execFileSync('python',['.migration/split-wardrobe.py'],{stdio:'inherit'});
// Move the project-level commands and workflow path filters together.
const pkg=JSON.parse(read('package.json'));
pkg.type='module';
for(const [key,value] of Object.entries(pkg.scripts)){
  let cmd=value;
  for(const [old,p] of Object.entries(mapping))cmd=cmd.replaceAll('scripts/'+old,p);
  pkg.scripts[key]=cmd;
}
pkg.scripts['profile:sync-traces']='node src/domain/visitor/state.mjs --sync';
pkg.scripts['format']='biome format --write src huggingface && uv run --group dev ruff format python huggingface';
pkg.scripts['typecheck']='tsc --noEmit';
pkg.scripts['check']='pnpm run typecheck && biome format src huggingface && uv run --group dev ruff format --check python huggingface';
write('package.json',JSON.stringify(pkg,null,2)+'\n');
for(const file of fs.readdirSync('.github/workflows').filter(n=>n!=='refactor-profile.yml')){
  const p='.github/workflows/'+file;
  let workflow=read(p);
  for(const [old,target] of Object.entries(mapping))workflow=workflow.replaceAll('scripts/'+old,target);
  workflow=workflow.replaceAll('      - "scripts/**"','      - "src/**"\n      - "python/**"\n      - "assets/icons/**"\n      - "tools/**"');
  workflow=workflow.replaceAll('      - "scripts/validate-profile*.mjs"','      - "src/cli/validate-*.mjs"');
  workflow=workflow.replaceAll('      - "package.json"','      - "package.json"\n      - "tsconfig.json"\n      - "biome.json"');
  write(p,workflow);
}
const config=read('pyproject.toml').replace('package = false','package = true');
write('pyproject.toml',config+'\n[build-system]\nrequires = ["uv_build==0.10.0"]\nbuild-backend = "uv_build"\n\n[tool.uv.build-backend]\nmodule-name = "profile_atelier"\nmodule-root = "python"\n\n[tool.ruff]\ntarget-version = "py312"\nline-length = 100\n\n[tool.ruff.format]\nquote-style = "double"\n');
write('tsconfig.json',JSON.stringify({compilerOptions:{target:'ES2023',module:'NodeNext',moduleResolution:'NodeNext',strict:true,noEmit:true,allowImportingTsExtensions:true,verbatimModuleSyntax:true,types:['node'],skipLibCheck:true},include:['src/**/*.ts']},null,2)+'\n');
write('biome.json',JSON.stringify({formatter:{enabled:true,indentStyle:'space',indentWidth:2,lineWidth:100},javascript:{formatter:{quoteStyle:'single',semicolons:'always'}},linter:{enabled:false}},null,2)+'\n');
write('.editorconfig','root = true\n\n[*]\ncharset = utf-8\nend_of_line = lf\ninsert_final_newline = true\ntrim_trailing_whitespace = true\nindent_style = space\nindent_size = 2\n\n[*.py]\nindent_size = 4\n');
write('.gitignore',read('.gitignore').trimEnd()+'\n.ruff_cache/\nprofile-qa/\n');
for(const f of fs.readdirSync('scripts')){
  if(!mapping[f]&&f!=='profile-platform-utils.mjs')throw Error('Unmapped source '+f);
}
fs.rmSync('scripts',{recursive:true});
write('docs/ARCHITECTURE.md', "# Architecture\n\nThe profile is a static, incremental compiler for a public research portfolio.\nGitHub and Hugging Face share the canonical snapshot but use separate presentation\nand publication adapters.\n\n## Source layout\n\n| Directory | Responsibility |\n| --- | --- |\n| `src/cli/` | Process entry points and build orchestration |\n| `src/core/` | Typed numerical, collection, hashing and storage primitives |\n| `src/sources/` | External data acquisition and repository analysis |\n| `src/domain/` | Profile, contribution and visitor state |\n| `src/analytics/` | Activity history and portfolio graphs |\n| `src/compiler/` | Artifact ownership, dependency fingerprints and image delivery |\n| `src/presentation/` | Visual policies, SVG components and README composition |\n| `src/naiwa/` | Habitat, demography, behavior, planning, motion and actor compilation |\n| `python/profile_atelier/` | Image processing, source analysis and Blender scenes |\n| `huggingface/` | Static site adapter and publisher |\n| `assets/`, `data/` | Source assets, generated artifacts and persistent snapshots |\n\n## Build model\n\nThe update entry point collects independent external sources concurrently.\nThe domain snapshot normalizes the results. The enrichment entry point derives\nhistory, graph relationships and portfolio statistics. The render entry point\nconstructs a shared presentation model, declares artifact recipes, compiles\nNaiwa motion and materializes only changed recipes. The dependency graph\nfollows source imports and local resource references; the artifact store owns\nfingerprints, concurrent execution and reclamation.\n\nNaiwa geometry is derived from authored surfaces. Population, activity and\nmemory determine trajectories; the scheduler resolves temporal occupancy.\nMotion sampling and timeline compilation are separate from appearance.\nThe Python wardrobe compiler owns contact registration, local material shading,\npremultiplied-alpha compositing and sparse texture encoding. SVG actors consume\nthe resulting atlas metadata without duplicating the image processing.\n\n## Development\n\nInstall the pinned toolchains, then run:\n\n```sh\nuv sync --locked --group dev\npnpm install --frozen-lockfile\npnpm run typecheck\npnpm run profile:render\npnpm run profile:validate\n```\n\nUse `pnpm run format` to format sources. TypeScript modules use strict checking;\nthe remaining native ESM modules run directly on Node.js 22. Python packages\nare installed by uv. Blender retains its independent, pinned runtime.\nSee [development](DEVELOPMENT.md) for commands and conventions.\n");
write('docs/DEVELOPMENT.md', "# Development\n\n## Toolchain\n\nPython 3.12 is managed by uv; Node.js 22 uses pnpm. Commit both lockfiles\nwhen changing dependencies. Build scripts run against the locked environments.\nBlender's Python interpreter belongs to the Blender installation, not the\nproject virtual environment.\n\n| Command | Purpose |\n| --- | --- |\n| `pnpm run profile:update` | Collect and normalize the public snapshot |\n| `pnpm run profile:platform` | Enrich the snapshot with source and graph analytics |\n| `pnpm run profile:render` | Compile the bilingual profile |\n| `pnpm run profile:validate` | Validate the existing published artifact contracts |\n| `pnpm run profile:brand` | Refresh the local icon catalog |\n| `pnpm run profile:qa -- current` | Compare rasterized SVG surfaces |\n| `pnpm run typecheck` | Check strict TypeScript modules |\n| `pnpm run format` | Apply Biome and Ruff formatting |\n\nThe Hugging Face publisher uses only the publish dependency group:\n\n```sh\nuv run --locked --no-default-groups --group publish python huggingface/publish.py\n```\n\n## Code conventions\n\nUse kebab-case for JavaScript and TypeScript modules, snake_case for Python\nmodules, camelCase for JavaScript identifiers and PascalCase for types and\nclasses. Prefer names that identify the domain operation: fetch, read,\nderive, estimate, sample, plan, schedule, compile, render or publish.\n\nKeep mathematical operations pure where practical. Put stateful resource\nownership behind a single explicit interface. Avoid parallel implementations\nof an existing operation. Keep types close to their consumers and use\ninterfaces only at real substitution or ownership boundaries.\n\nComments and docstrings are written in English. Explain algorithmic invariants,\ncoordinate conventions, complexity, numerical trade-offs and external\nconstraints. Do not restate syntax, narrate editing history or make unmeasured\nperformance claims. Preserve short mathematical notation when it improves\nthe correspondence between code and equations.\n\nUse existing build commands and real generated output to verify changes.\nDo not commit transient environments, caches or raster QA output.\n");
fs.rmSync('docs/PROFILE_ARCHITECTURE.md');

console.log('Domain module migration complete.');
