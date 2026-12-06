import path from 'node:path';
import { readTraces, summarizeTraces } from '../domain/visitor/state.mjs';
import { colonyLifeArt } from '../presentation/components/visitor-art.mjs';
import {
  colonyLife,
  traceFeedback,
  livingTracesSection,
} from '../presentation/components/visitor-markup.mjs';
import { fileURLToPath } from 'node:url';
import { hash } from '../core/hash.ts';
import { contributionScene } from '../domain/contribution/route.ts';
import { PROFILE_SECTIONS } from '../domain/profile/sections.ts';
import { writeProfileVisualInventory } from '../presentation/visual-inventory.mjs';
import { createRenderModel } from '../presentation/model.mjs';
import { createAssetStore } from '../compiler/artifact-store.ts';
import { createIconRenderer } from '../presentation/icons/render.mjs';
import { rendererSignature } from '../compiler/dependency-graph.ts';
import { createBrandRenderer } from '../presentation/components/brand.mjs';
import { createPanelRenderer } from '../presentation/components/panels.mjs';
import { createNativeRenderer } from '../presentation/components/native.mjs';
import { renderReadme } from '../presentation/readme/document.mjs';
import { createRenderPlan, appendTraceCardJobs } from '../compiler/render-plan.mjs';
import { compileNaiwaWorld } from '../naiwa/simulation.mjs';
import { compileSvgDelivery, publishDeliveryUrls } from '../compiler/svg-delivery.mjs';
// Composition root: one snapshot, one artifact plan, and one asset executor.
export async function buildProfile(root) {
  const assets = createAssetStore(root);
  const simulationModule = new URL('../naiwa/simulation.mjs', import.meta.url);
  const [snapshot, history, astronomy, octicons, signature, naiwaSignature, anchors, images] =
    await Promise.all([
      assets.readJson('profile-data.json'),
      assets.readText('data/profile/history.jsonl'),
      assets.readText('assets/profile-header-dark.svg'),
      assets.readJson('assets/icons/octicons.json'),
      rendererSignature(new URL(import.meta.url), new Set([simulationModule.href])),
      rendererSignature(simulationModule),
      assets.sourceHash('assets/atelier/theory-anchors.json'),
      Promise.all(
        ['theory', 'works', 'composition', 'hero-art'].map(async (kind) => [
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
    ]);
  const model = createRenderModel(
    snapshot,
    history
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map(JSON.parse)
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
  const traces = await readTraces(root);
  model.livingTraces = summarizeTraces(traces, snapshot.platform.temporal.date);
  const icons = createIconRenderer(octicons),
    identity = createBrandRenderer(model, astronomy, icons, assets),
    panels = createPanelRenderer(model, assets),
    native = createNativeRenderer(model, icons);
  const contributionRoute = contributionScene(
    snapshot.contributions.current.days,
    snapshot.contributions.current.from,
    false,
  );
  const brands = Object.fromEntries(['en', 'zh'].map((l) => [l, identity.sharedBrand(l)]));
  // Compose both locales first; native components register their semantic assets.
  let pages = ['en', 'zh'].map((l) => [
    l === 'en' ? 'README.md' : 'README.zh-CN.md',
    renderReadme(l, brands[l], model, native, identity),
  ]);
  const sources = {
    header: hash(astronomy),
    icons: hash(JSON.stringify(octicons)),
    anchors,
    ...Object.fromEntries(images),
  };
  const jobs = createRenderPlan({ model, identity, panels, native, icons, octicons, sources });
  const simulation = await compileNaiwaWorld(root, pages, jobs, assets, signature, naiwaSignature);
  const life = colonyLife(simulation.world, model.livingTraces);
  const presented = { ...model.livingTraces, feedback: traceFeedback(simulation.world) };
  pages = traces.issue
    ? simulation.pages.map(([file, content]) => {
        const l = file === 'README.md' ? 'en' : 'zh';
        return [
          file,
          content.replace(
            livingTracesSection(l, model.I, model.livingTraces),
            livingTracesSection(l, model.I, presented),
          ),
        ];
      })
    : simulation.pages;
  appendTraceCardJobs(jobs, presented);
  if (traces.issue)
    for (const l of ['en', 'zh'])
      for (const theme of ['dark', 'light'])
        jobs.push({
          name: 'living-traces-life-' + l + '-' + theme + '.svg',
          input: hash(JSON.stringify([l, theme, life])),
          render: () => colonyLifeArt(l, theme, life),
        });
  const { reused, rendered } = await assets.execute(jobs, signature);
  const delivery = await compileSvgDelivery(root, pages, assets, simulation.deliveryGroups);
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
      JSON.stringify(brands, null, 2) + '\n',
    ),
    assets.write(
      path.join(root, 'data', 'profile', 'hub-presentation.json'),
      JSON.stringify(model.hubPresentation, null, 2) + '\n',
    ),
    ...pages.map(([file, content]) => assets.write(path.join(root, file), content)),
  ]);
  await writeProfileVisualInventory(root, reused);
  await assets.prune();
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
