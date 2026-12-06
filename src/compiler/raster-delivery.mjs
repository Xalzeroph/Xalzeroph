import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
const encoder = new URL('../../python/profile_atelier/textures/raster.py', import.meta.url);
const run = promisify(execFile);
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

// The PNG scene is the sole source. Delivery encodings are derived, content-keyed
// products, never independently edited or served when the source changes.
export async function prepareRasterDelivery(root, { plan = false, sourceHash } = {}) {
  const dir = path.join(root, 'assets', 'atelier'),
    manifest = path.join(dir, 'raster-encodings.json');
  const entries = new Set(await fs.readdir(dir));
  const names = [...entries].filter((name) => name.endsWith('.png')).sort();
  const readHash = sourceHash || (async (name) => digest(await fs.readFile(path.join(dir, name))));
  const [encoderHash, prior, hashes] = await Promise.all([
    fs.readFile(encoder).then(digest),
    fs
      .readFile(manifest, 'utf8')
      .then(JSON.parse)
      .catch(() => ({})),
    Promise.all(names.map(async (name) => [name, await readHash(name)])),
  ]);
  const next = {},
    dirty = [];
  for (const [name, source] of hashes) {
    const value = prior.files?.[name];
    if (prior.encoder === encoderHash && value?.source === source && entries.has(value.file))
      next[name] = value;
    else dirty.push(name);
  }
  const changed = dirty.length > 0 || Object.keys(prior.files || {}).length !== names.length;
  if (plan) return changed;
  if (dirty.length) {
    const { stdout } = await run('python', [fileURLToPath(encoder), dir, ...dirty]);
    const packed = JSON.parse(stdout),
      byName = new Map(hashes);
    for (const name of dirty) next[name] = { source: byName.get(name), ...packed[name] };
  }
  if (changed) {
    for (const [name, value] of Object.entries(prior.files || {}))
      if (!names.includes(name) && value.file !== name)
        await fs.unlink(path.join(dir, value.file)).catch(() => {});
    await fs.writeFile(
      manifest,
      JSON.stringify(
        {
          encoder: encoderHash,
          files: Object.fromEntries(names.map((name) => [name, next[name]])),
        },
        null,
        2,
      ) + '\n',
    );
  }
  return next;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(
    await prepareRasterDelivery(process.cwd(), { plan: process.argv.includes('--plan') }),
  );
}
