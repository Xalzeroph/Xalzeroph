import fs from 'node:fs/promises';
import { PROFILE_PAGES } from './layout/variants.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_RENDER_CONTRACT } from './visual-policy.mjs';
import { inspectSvg, profileAssetReferences } from '../compiler/svg-delivery.mjs';
import { mapConcurrent } from '../core/concurrency.ts';
import { writeJson } from '../core/storage.ts';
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
  const refs = new Map();
  for (const [file, content] of authoredPages) {
    const locale = PROFILE_PAGES.find((page) => page.file === file).locale;
    for (const { file: asset, fragment } of profileAssetReferences(content)) {
      if (!asset.endsWith('.svg')) continue;
      const ref = fragment ? path.posix.join(path.posix.dirname(asset), fragment + '.svg') : asset;
      if (!refs.has(ref)) refs.set(ref, new Set());
      refs.get(ref).add(locale);
    }
  }
  const reportFile = path.join(root, 'data/profile/visual-qa.json');
  const surfaces = await mapConcurrent(
    [...refs].sort(([a], [b]) => a.localeCompare(b)),
    async ([file, locales]) => {
      const visual =
        inspections.get(file) ??
        inspectSvg(await fs.readFile(path.join(root, file), 'utf8')).visual;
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
