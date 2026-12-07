import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_RENDER_CONTRACT } from './visual-policy.mjs';
import { profileAssetReferences } from '../compiler/svg-delivery.mjs';
import { mapConcurrent } from '../core/concurrency.ts';
import { writeJson } from '../core/storage.ts';
export async function writeProfileVisualInventory(
  ROOT = fileURLToPath(new URL('../../', import.meta.url)),
  reused = new Set(),
) {
  const refs = new Map();
  for (const [file, locale] of [
    ['README.md', 'en'],
    ['README.zh-CN.md', 'zh'],
  ]) {
    const content = await fs.readFile(path.join(ROOT, file), 'utf8');
    for (const { file: asset, fragment } of profileAssetReferences(content)) {
      if (!asset.endsWith('.svg')) continue;
      const ref = fragment ? path.posix.join(path.posix.dirname(asset), fragment + '.svg') : asset;
      if (!refs.has(ref)) refs.set(ref, new Set());
      refs.get(ref).add(locale);
    }
  }
  const reportFile = path.join(ROOT, 'data/profile/visual-qa.json');
  let previous = new Map();
  if (reused.size) {
    try {
      const report = JSON.parse(await fs.readFile(reportFile, 'utf8'));
      if (
        report.renderContract === PROFILE_RENDER_CONTRACT &&
        report.contract === 'profile-visual-qa-v2'
      )
        previous = new Map(report.surfaces.map((v) => [v.file, v]));
    } catch {}
  }
  const surfaces = await mapConcurrent(
    [...refs].sort(([a], [b]) => a.localeCompare(b)),
    async ([file, locales]) => {
    if (reused.has(file) && previous.has(file))
      return { ...previous.get(file), locales: [...locales] };
    const source = await fs.readFile(path.join(ROOT, file), 'utf8');
    const vb =
      source
        .match(/viewBox="([^"]+)"/)?.[1]
        ?.trim()
        .split(/\s+/)
        .map(Number) || [];
    const root = source.match(/<svg\b[^>]*>/)?.[0] || '';
    const width = vb[2] || Number(root.match(/\bwidth="([\d.]+)"/)?.[1] || 0),
      height = vb[3] || Number(root.match(/\bheight="([\d.]+)"/)?.[1] || 0);
    let animationCount = 0, textCount = 0, shapeCount = 0;
    for (const [, tag] of source.matchAll(/<(animate|animateTransform|animateMotion|text|path|circle|ellipse|rect|line|polyline|polygon)\b/g)) {
      if (tag === 'text') textCount++;
      else if (tag.startsWith('animate')) animationCount++;
      else shapeCount++;
    }
    return {
      file,
      locales: [...locales],
      width,
      height,
      aspect: height ? Number((width / height).toFixed(4)) : null,
      animationCount,
      textCount,
      shapeCount,
      reducedMotion: /prefers-reduced-motion\s*:\s*reduce/.test(source),
    };
  });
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
