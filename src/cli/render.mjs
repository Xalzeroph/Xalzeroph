import path from 'node:path';
import { LOCALES, PROFILE_PAGES, THEMES } from '../presentation/layout/variants.mjs';
import { readTraces, summarizeTraces } from '../domain/visitor/state.mjs';
import { colonyLifeArt } from '../presentation/components/visitor-art.mjs';
import {
  colonyLife,
  traceFeedback,
  livingTracesSection,
} from '../presentation/components/visitor-markup.mjs';
import { fileURLToPath } from 'node:url';
import { hash } from '../core/hash.ts';
import { localeIdentity } from '../presentation/typography/messages.ts';
import { parseHistory } from '../core/storage.ts';
import { contributionScene } from '../domain/contribution/route.ts';
import { PROFILE_SECTIONS } from '../domain/profile/sections.ts';
import { writeProfileVisualInventory } from '../presentation/visual-inventory.mjs';
import { createRenderModel } from '../presentation/model.mjs';
import { createAssetStore } from '../compiler/artifact-store.ts';
import { artworkDisplayBoxes } from '../presentation/visual-policy.mjs';
import { appearanceCatalog } from '../naiwa/configuration.mjs';
import { octiconPaths } from '../presentation/icons/render.mjs';
import { createIdentityRails } from '../presentation/icons/rails.mjs';
import { rendererSignature } from '../compiler/dependency-graph.ts';
import { createBrandRenderer } from '../presentation/components/brand.mjs';
import { createPanelRenderer } from '../presentation/components/panels.mjs';
import { createNativeRenderer } from '../presentation/components/native.mjs';
import { compileReadme } from '../presentation/readme/document.mjs';
import { createRenderPlan, registerTraceCardJobs } from '../compiler/render-plan.mjs';
import { compileNaiwaWorld, prepareNaiwaWorld } from '../naiwa/simulation.mjs';
import { compileSvgDelivery, publishDeliveryUrls, projectSourceUrls } from '../compiler/svg-delivery.mjs';
// Composition root: one snapshot, one artifact plan, and one asset executor.
export async function buildProfile(root) {
  const assets = createAssetStore(root, artworkDisplayBoxes(appearanceCatalog.raster.devicePixelRatio));
  const simulationModule = new URL('../naiwa/simulation.mjs', import.meta.url);
  const modules = new Map();
  const producerEntries = {
    brand: new URL('../presentation/components/brand.mjs', import.meta.url),
    panels: new URL('../presentation/components/panels.mjs', import.meta.url),
    native: new URL('../presentation/components/native.mjs', import.meta.url),
    rails: new URL('../presentation/icons/rails.mjs', import.meta.url),
    icons: new URL('../presentation/icons/render.mjs', import.meta.url),
    traces: new URL('../presentation/components/visitor-art.mjs', import.meta.url),
  };
  const planEntry = new URL('../compiler/render-plan.mjs', import.meta.url);
  const excluded = new Set(Object.values(producerEntries).map((url) => url.href));
  let last = performance.now();
  const stage = (name) => {
    const now = performance.now();
    console.log(JSON.stringify({ stage: name, seconds: (now - last) / 1000 }));
    last = now;
  };
  const [snapshot, history, astronomy, signature, naiwaSignature, images, planSignature, producerDigests, runtime, traces, preparedWorld] =
    await Promise.all([
      assets.readJson('profile-data.json'),
      assets.readText('data/profile/history.jsonl'),
      assets.readText('assets/profile-header-dark.svg'),
      rendererSignature(new URL(import.meta.url), new Set([simulationModule.href]), modules),
      rendererSignature(simulationModule, undefined, modules),
      Promise.all(
        ['composition', 'hero-art'].map(async (kind) => [
          kind,
          Object.fromEntries(
            await Promise.all(
              ['light', 'dark'].map(async (theme) => [
                theme,
                await assets.sourceHash('assets/atelier/' + kind + '-' + theme + '.png'),
              ]),
            ),
          ),
        ]),
      ),
      rendererSignature(planEntry, excluded, modules),
      Promise.all(Object.entries(producerEntries).map(async ([name, url]) =>
        [name, await rendererSignature(url, undefined, modules)],
      )),
      Promise.all([
        rendererSignature(new URL('../compiler/artifact-store.ts', import.meta.url), undefined, modules),
        assets.sourceHash('pnpm-lock.yaml'),
        assets.sourceHash('uv.lock'),
      ]),
      readTraces(root),
      prepareNaiwaWorld(root),
    ]);
  const signatures = Object.fromEntries(producerDigests.map(([name, digest]) =>
    [name, hash([planSignature, digest, runtime])],
  ));
  stage('inputs');
  const model = createRenderModel(
    snapshot,
    parseHistory(history, true).sort((a, b) => a.date.localeCompare(b.date)),
  );
  model.livingTraces = summarizeTraces(traces, snapshot.platform.temporal.date);
  const rails = createIdentityRails(model.I),
    identity = createBrandRenderer(model, astronomy, rails, assets),
    panels = createPanelRenderer(model, assets),
    native = createNativeRenderer(model);
  const contributionRoute = contributionScene(
    snapshot.contributions.current.days,
    snapshot.contributions.current.from,
    false,
  );
  const brands = Object.fromEntries(LOCALES.map((l) => [l, identity.sharedBrand(l)]));
  // Compose all locale projections first; native components register their semantic assets.
  const documents = PROFILE_PAGES.map(({ locale, file }) => [
    file, compileReadme(locale, brands[locale], model, native, identity),
  ]);
  const sources = {
    header: hash(astronomy),
    icons: hash(JSON.stringify(octiconPaths)),
    ...Object.fromEntries(images),
  };
  const jobs = createRenderPlan({ model, identity, panels, native, rails, sources, signatures, documents });
  const finalizeTraceCards = registerTraceCardJobs(jobs, model.livingTraces, signatures.traces);
  await assets.bindMessages(jobs, signature);
  stage('document-plan');
  const simulation = await compileNaiwaWorld(
    root,
    documents,
    jobs,
    assets,
    signature,
    naiwaSignature,
    snapshot,
    traces,
    model.livingTraces,
    preparedWorld,
  );
  stage('simulation-plan');
  const life = colonyLife(simulation.world, model.livingTraces);
  const presented = { ...model.livingTraces, feedback: traceFeedback(simulation.world) };
  finalizeTraceCards(presented);
  // Keep the simulator's selected image sources. Only feedback text and
  // the original native comment controls are recomposed at publication.
  let pages = traces.issue
    ? simulation.pages.map(([file, content]) => {
        const l = PROFILE_PAGES.find((page) => page.file === file).locale;
        const pattern = /<picture\b[^>]*>[\s\S]*?<\/picture>/g;
        return [
          file,
          content.replace(/<p id="living-traces"[^>]*>[\s\S]*?<\/p>/, (section) => {
            const planned = new Map(
              [...section.matchAll(pattern)].map(([picture]) => [
                picture.match(/<img\b[^>]*\bsrc="([^"]+)"/)[1].replace(/-naiwa\.svg$/, '.svg'),
                picture,
              ]),
            );
            return livingTracesSection(l, model.I, presented).replace(pattern, (picture) => {
              const source = picture.match(/<img\b[^>]*\bsrc="([^"]+)"/)[1];
              const selected = planned.get(source);
              return selected
                ? selected.replace(/\balt="[^"]*"/, picture.match(/\balt="[^"]*"/)[0])
                : picture;
            });
          }),
        ];
      })
    : simulation.pages;
  // Resolve dependency fingerprints only after the feedback art is final.
  for (const job of jobs)
    if (job.sourceRecipe)
      job.input = hash(JSON.stringify([job.input, job.sourceRecipe.signature ?? signature, job.sourceRecipe.input]));
  const lifeJobs = [];
  if (traces.issue)
    for (const l of LOCALES)
      for (const theme of THEMES)
        lifeJobs.push({
          name: 'living-traces-life-' + l + '-' + theme + '.svg',
          signature: signatures.traces,
          input: hash(['colony-life', localeIdentity(l), theme, life]),
          localized: true,
          render: () => colonyLifeArt(l, theme, life),
        });
  await assets.bindMessages(lifeJobs, signature);
  jobs.push(...lifeJobs);
  const { reused, rendered } = await assets.execute(jobs, signature);
  stage('asset-materialization');
  const delivery = await compileSvgDelivery(root, pages, assets, simulation.deliveryGroups, modules);
  stage('svg-delivery');
  pages = publishDeliveryUrls(root, delivery.pages, snapshot.identity);
  await Promise.all([
    assets.write(
      path.join(root, 'data', 'profile', 'delivery-metrics.json'),
      JSON.stringify(
        {
          snapshot: snapshot.snapshotHash,
          views: delivery.metrics,
          animated: delivery.animated,
          traces: delivery.traces,
        },
        null,
        2,
      ) + '\n',
    ),
    assets.write(
      path.join(root, 'data', 'profile', 'naiwa-world.json'),
      JSON.stringify(simulation.world, null, 2) + '\n',
    ),
    assets.write(
      path.join(root, 'data', 'profile', 'contribution-scene.json'),
      JSON.stringify({
        snapshotHash: snapshot.snapshotHash,
        ...contributionRoute,
        route: contributionRoute.route.map((v) => ({ index: v.index, pathIndex: v.pathIndex })),
      }) + '\n',
    ),
    assets.write(
      path.join(root, 'data', 'profile', 'brand.json'),
      JSON.stringify(Object.fromEntries(Object.entries(brands).map(([locale, brand]) => [
        locale, Object.fromEntries(Object.entries(brand).map(([key, markup]) => [
          key, projectSourceUrls(markup, assets.outputName),
        ])),
      ])), null, 2) + '\n',
    ),
    assets.write(
      path.join(root, 'data', 'profile', 'hub-presentation.json'),
      JSON.stringify(model.hubPresentation, null, 2) + '\n',
    ),
    ...pages.map(([file, content]) => assets.write(path.join(root, file), content)),
  ]);
  await writeProfileVisualInventory(root, delivery.inspections, pages);
  await assets.prune();
  stage('publication-products');
  const result = {
    snapshot: snapshot.snapshotHash,
    chapters: PROFILE_SECTIONS.length,
    projects: model.R.length,
    signals: model.signals.length,
    collaborations: model.C.repositories.length,
    generated: assets.generated.size,
    rendered,
    reused: reused.size,
    delivery: {
      merged: delivery.merged,
      sheets: delivery.sheets,
      animated: delivery.animated,
      traces: delivery.traces,
      views: delivery.metrics,
    },
  };
  console.log(JSON.stringify(result));
  return result;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await buildProfile(process.argv[2] || fileURLToPath(new URL('../../', import.meta.url)));
