import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROFILE_RENDER_CONTRACT } from './visual-policy.mjs';
import { profileAssetReferences } from '../compiler/svg-delivery.mjs';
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
  const surfaces = [];
  for (const [file, locales] of [...refs].sort(([a], [b]) => a.localeCompare(b))) {
    if (reused.has(file) && previous.has(file)) {
      surfaces.push({ ...previous.get(file), locales: [...locales] });
      continue;
    }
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
    surfaces.push({
      file,
      locales: [...locales],
      width,
      height,
      aspect: height ? Number((width / height).toFixed(4)) : null,
      animationCount: (source.match(/<(?:animate|animateTransform|animateMotion)\b/g) || []).length,
      textCount: (source.match(/<text\b/g) || []).length,
      shapeCount: (source.match(/<(?:path|circle|ellipse|rect|line|polyline|polygon)\b/g) || [])
        .length,
      reducedMotion: /prefers-reduced-motion\s*:\s*reduce/.test(source),
    });
  }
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
  const content = JSON.stringify(report, null, 2) + '\n';
  if ((await fs.readFile(reportFile, 'utf8').catch(() => null)) !== content)
    await fs.writeFile(reportFile, content);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await writeProfileVisualInventory(process.argv[2]);
  console.log(JSON.stringify(report.summary));
}
