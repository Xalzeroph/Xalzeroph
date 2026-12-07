import { spawn } from 'node:child_process';
import { hash } from '../../core/hash.ts';
import { sampleMotionFootage } from '../motion/sampling.mjs';

export const wardrobeEncoder = new URL(
  '../../../python/profile_atelier/wardrobe/compiler.py',
  import.meta.url,
);

export function runWardrobeModule(module, root, request) {
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-m', 'profile_atelier.wardrobe.' + module, root], {
      stdio: ['pipe', 'pipe', 'pipe'],
      // The native compiler owns parallelism. Prevent BLAS from creating
      // another CPU-sized pool inside each independent numerical task.
      env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1', MKL_NUM_THREADS: '1' },
    });
    const stdout = [],
      stderr = [];
    child.stdout.on('data', (data) => stdout.push(data));
    child.stderr.on('data', (data) => {
      stderr.push(data);
      process.stderr.write(data);
    });
    child.once('error', reject);
    child.stdin.on('error', reject);
    child.once('close', (code) => {
      if (code !== 0) {
        reject(Error('Naiwa wardrobe ' + module + ' failed: ' + Buffer.concat(stderr).toString()));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(stdout).toString()));
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(JSON.stringify(request));
  });
}

export const compileWardrobeTextures = (root, demand) =>
  runWardrobeModule('compiler', root, Object.fromEntries(demand));

export const resolveRolePalettes = (root, palettes) =>
  runWardrobeModule('materials', root, palettes);

// Stable pages belong to physical source frames, never to a playback program.
export function createTexturePages(manifest) {
  const sources = new Map();
  for (const [name, clip] of Object.entries(manifest.clips)) {
    const current = sources.get(clip.file);
    if (!current || clip.sequence.length > current.clip.sequence.length)
      sources.set(clip.file, { name, clip });
  }
  const catalog = new Map();
  for (const [file, { name, clip }] of sources) {
    const indices = [...new Set(clip.sequence)].sort((a, b) => a - b);
    // Balance page count and worst-case unused frames for sparse playback.
    const size = Math.ceil(Math.sqrt(indices.length)), pages = new Map();
    for (let i = 0; i < indices.length; i += size) {
      const page = { name, indices: indices.slice(i, i + size), requests: new Map() };
      for (const index of page.indices) pages.set(index, page);
    }
    catalog.set(file, { name, pages });
  }
  return catalog;
}

export function collectTextureFootage(actors, manifest, motion) {
  const groups = new Map();
  for (const actor of actors) {
    const role = actor.role ?? actor.attire ?? 'native';
    if (!groups.has(role)) groups.set(role, new Map());
    const clips = groups.get(role);
    const { runs, actions } = sampleMotionFootage(actor.segments, manifest, motion);
    const add = (name, frames) => {
      if (!clips.has(name)) clips.set(name, new Set());
      for (const frame of frames) clips.get(name).add(frame);
    };
    for (const [j, run] of runs.entries()) add(run.clip, actions[j].sequence);
    if (actor.anchored) add('idle_belly', manifest.clips.idle_belly.sequence);
  }
  return [...groups].flatMap(([role, clips]) =>
    [...clips].map(([name, indices]) => ({ role, name, indices })),
  );
}

export function collectTextureRequests(footage, demand, palettes, pixelNeed, manifest, catalog) {
  const links = {};
  for (const { role, name, indices } of footage) {
    const { pages } = catalog.get(manifest.clips[name].file);
    const needed = new Set([...indices].map((index) => pages.get(index)));
    const ids = [];
    const palette = palettes[role] ?? null;
    const appearance = JSON.stringify([role, pixelNeed, palette]);
    for (const page of needed) {
      // All playback aliases, surfaces and themes share the same physical
      // request identity. The page is build-local, so no stale global cache.
      let entry = page.requests.get(appearance);
      if (!entry) {
        const request = { role, name: page.name, indices: page.indices, pixelNeed, palette };
        entry = { id: hash(JSON.stringify(request)).slice(0, 24), request };
        page.requests.set(appearance, entry);
      }
      const { id, request } = entry;
      if (!demand.has(id)) demand.set(id, request);
      ids.push(id);
    }
    (links[role] ??= {})[name] = ids.sort();
  }
  return links;
}

// A resolved delivery owns immutable per-clip frame tables. The WeakMap
// releases them with that build, rather than keeping a global asset cache.
const frameTables = new WeakMap();

export function resolveTextureRequests(links, delivery, demand, manifest) {
  let tables = frameTables.get(delivery);
  if (!tables) {
    tables = new Map();
    frameTables.set(delivery, tables);
  }
  return Object.fromEntries(
    Object.entries(links).map(([role, clips]) => [
      role,
      Object.fromEntries(Object.entries(clips).map(([name, ids]) => {
        const key = JSON.stringify([name, ids]);
        let frames = tables.get(key);
        if (!frames) {
          frames = new Map();
          for (const id of ids) {
            const texture = delivery[id] ?? manifest.clips[name];
            for (const index of demand.get(id).indices) frames.set(index, texture);
          }
          tables.set(key, frames);
        }
        return [name, frames];
      })),
    ]),
  );
}
