import fs from 'node:fs/promises';
import { PROFILE_PAGES } from './layout/variants.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_RENDER_CONTRACT } from './visual-policy.mjs';
import { inspectSvg, profileAssetReferences, staticSheetViews } from '../compiler/svg-delivery.mjs';
import { mapConcurrent } from '../core/concurrency.ts';
import { writeJson } from '../core/storage.ts';
import { sourceArtifactName } from '../compiler/artifact-store.ts';
export async function writeProfileVisualInventory(
  root = fileURLToPath(new URL('../../', import.meta.url)),
  inspections = new Map(),
  pages,
) {
  const authoredPages =
    pages ??
    (await mapConcurrent(
      PROFILE_PAGES.map(({ file }) => file),
      async (file) => [file, await fs.readFile(path.join(root, file), 'utf8')],
    ));
  const refs = new Map(), sheets = new Map();
  const views = asset => {
    if (!sheets.has(asset))
      sheets.set(asset, fs.readFile(path.join(root, asset), 'utf8').then(staticSheetViews));
    return sheets.get(asset);
  };
  for (const [file, content] of authoredPages) {
    const locale = PROFILE_PAGES.find((page) => page.file === file).locale;
    for (const { file: asset, fragment } of profileAssetReferences(content)) {
      if (!asset.endsWith('.svg')) continue;
      const source = fragment && /^assets\/atelier\/delivery-[a-f0-9]{16}\.svg$/.test(asset)
        ? (await views(asset)).get(fragment) : fragment;
      const ref = fragment ? path.posix.join(path.posix.dirname(asset), source + '.svg') : asset;
      if (!refs.has(ref)) refs.set(ref, new Set());
      refs.get(ref).add(locale);
    }
  }
  const reportFile = path.join(root, 'data/profile/visual-qa.json');
  let recipes;
  const physicalSource = async file => {
    if (!file.startsWith('assets/atelier/')) return file;
    recipes ??= fs.readFile(path.join(root, 'data/profile/render-cache.json'), 'utf8').then(JSON.parse);
    const receipt = (await recipes)[path.posix.basename(file)];
    return receipt ? path.posix.join(path.posix.dirname(file), sourceArtifactName(receipt.digest)) : file;
  };
  const surfaces = await mapConcurrent(
    [...refs].sort(([a], [b]) => a.localeCompare(b)),
    async ([file, locales]) => {
      const visual =
        inspections.get(file) ??
        inspectSvg(await fs.readFile(path.join(root, await physicalSource(file)), 'utf8')).visual;
      return { file, locales: [...locales], ...visual };
    },
  );
  const report = {
    contract: 'profile-visual-qa-v2',
    renderContract: PROFILE_RENDER_CONTRACT,
    scope: 'published-readme-svg-inventory',
    summary: {
      surfaces: surfaces.length,
      animated: surfaces.filter((x) => x.animationCount > 0).length,
      totalAnimations: surfaces.reduce((n, x) => n + x.animationCount, 0),
    },
    surfaces,
  };
  await writeJson(reportFile, report);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await writeProfileVisualInventory(process.argv[2]);
  console.log(JSON.stringify(report.summary));
}
