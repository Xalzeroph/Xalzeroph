import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { moduleClosure } from '../compiler/dependency-graph.mjs';
// Classify a push from the actual module dependency closures. The hourly
// collection schedule remains the source freshness authority.

const root = fileURLToPath(new URL('../../', import.meta.url));
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const relative = (url) => path.relative(root, fileURLToPath(url)).split(path.sep).join('/');
const closure = async (name) =>
  new Set([...(await moduleClosure(new URL(name, import.meta.url)))].map(([url]) => relative(url)));
async function plan() {
  if (process.env.GITHUB_EVENT_NAME === 'issue_comment')
    return { refresh: false, reason: 'visitor state only' };
  if (process.env.GITHUB_EVENT_NAME !== 'push')
    return { refresh: true, reason: 'scheduled, manual or preview refresh' };
  const event = JSON.parse(await fs.readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const before = event.before;
  if (!/^[0-9a-f]{40}$/.test(before || '') || /^0+$/.test(before))
    return { refresh: true, reason: 'new reference' };
  try {
    git('cat-file', '-e', before + '^{commit}');
  } catch {
    try {
      git('fetch', '--no-tags', '--depth=1', 'origin', before);
    } catch {
      return { refresh: true, reason: 'base not available' };
    }
  }
  const changes = git('diff', '--no-renames', '--name-only', '-z', before, 'HEAD')
    .split('\0')
    .filter(Boolean);
  const [render, collect, platform] = await Promise.all([
    closure('./render.mjs'),
    closure('./update.mjs'),
    closure('./enrich.mjs'),
  ]);
  // Known non-module inputs of the existing visual pipeline.
  const visualInput = (f) =>
    f.startsWith('assets/naiwa/') ||
    f.startsWith('assets/atelier/') ||
    f.startsWith('assets/profile-header-') ||
    f === 'python/profile_atelier/scenes/atelier.py' ||
    f === 'python/profile_atelier/naiwa/source_assets.py' ||
    f === 'python/profile_atelier/naiwa/motion_features.py';
  const renderOnly =
    changes.length > 0 &&
    changes.every((f) => !collect.has(f) && !platform.has(f) && (render.has(f) || visualInput(f)));
  return {
    refresh: !renderOnly,
    reason: renderOnly ? 'visual inputs only' : 'source or unclassified inputs',
    changes,
  };
}
const result = await plan();
if (process.env.GITHUB_OUTPUT)
  await fs.appendFile(process.env.GITHUB_OUTPUT, 'refresh=' + result.refresh + '\n');
console.log(JSON.stringify(result));
