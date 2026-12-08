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
  // Keep the worst nominal physical page within the original catalog's
  // largest leaf footprint. Longer clips may still merge smaller subtrees
  // without creating an unbounded single image decoder allocation.
  const framePixels = clip => clip.w * clip.h * clip.rasterScale ** 2;
  const pageBudget = Math.max(...[...sources.values()].map(({clip}) =>
    framePixels(clip) * Math.ceil(Math.sqrt(new Set(clip.sequence).size)),
  ));
  const catalog = new Map();
  for (const [file, { name, clip }] of sources) {
    const indices = [...new Set(clip.sequence)].sort((a, b) => a - b);
    // Balance page count and worst-case unused frames for sparse playback.
    const size = Math.ceil(Math.sqrt(indices.length)), pages = new Map(), physicalPages = [];
    for (let i = 0; i < indices.length; i += size) {
      const page = { name, indices: indices.slice(i, i + size), requests: new Map() };
      physicalPages.push(page);
      for (const index of page.indices) pages.set(index, page);
    }
    // Stable binary families preserve the sparse leaf recipes while allowing
    // a dense playback request to reuse one larger physical atlas.
    // All families are source-local and independent of the day's world.
    let level = physicalPages.slice();
    while (level.length > 1) {
      const next = [];
      for (let i = 0; i < level.length; i += 2) {
        const left = level[i], right = level[i + 1];
        if (i + 1 === level.length) {
          next.push(left);
          continue;
        }
        if (!left || !right ||
            (left.indices.length + right.indices.length) * framePixels(clip) > pageBudget) {
          next.push(null);
          continue;
        }
        const page = {
          name, indices: [...left.indices, ...right.indices],
          requests: new Map(), children: [left, right],
          leaves: [...(left.leaves ?? [left]), ...(right.leaves ?? [right])],
        };
        left.parent = right.parent = page;
        physicalPages.push(page);
        next.push(page);
      }
      level = next;
    }
    catalog.set(file, { name, pages, physicalPages });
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

// A complete subtree can replace its selected leaves without fetching any
// additional source frames. Each completed pair is visited once; the cover
// is minimal among the stable hierarchy's pages for that exact leaf union.
function textureCover(pages, indices) {
  const leaves = new Set([...indices].map(index => pages.get(index)));
  const cover = new Set(leaves), completed = new Set();
  for (const leaf of leaves) {
    // A merged candidate has no projection ambiguity: every source frame
    // in the complete subtree is requested by this consumer.
    if (!leaf.indices.every(index => indices.has(index))) continue;
    let node = leaf;
    while (node.parent) {
      const parent = node.parent;
      if (!completed.has(parent)) {
        completed.add(parent);
        break;
      }
      for (const child of parent.children) cover.delete(child);
      cover.add(parent);
      node = parent;
    }
  }
  return cover;
}

export function collectTextureRequests(footage, demand, palettes, pixelNeed, manifest, catalog) {
  const families = new Map();
  // Playback aliases of the same physical source must share one disjoint
  // cover. Otherwise one alias could embed a merged page while another
  // unnecessarily embeds one of that page's component textures.
  for (const clip of footage) {
    const { role, name, indices } = clip, file = manifest.clips[name].file;
    const key = JSON.stringify([role, file]);
    if (!families.has(key)) families.set(key, { role, file, indices: new Set(), clips: [] });
    const family = families.get(key);
    family.clips.push(clip);
    for (const index of indices) family.indices.add(index);
  }
  const links = {};
  for (const { role, file, indices, clips } of families.values()) {
    const { pages } = catalog.get(file);
    const needed = textureCover(pages, indices);
    const palette = palettes[role] ?? null;
    const appearance = JSON.stringify([role, pixelNeed, palette]);
    function register(page) {
      let entry = page.requests.get(appearance);
      if (!entry) {
        const request = { role, name: page.name, indices: page.indices, pixelNeed, palette };
        const id = hash(JSON.stringify(request)).slice(0, 24);
        if (page.children) request.alternatives = page.children.map(register);
        entry = { id, request };
        page.requests.set(appearance, entry);
      } else if (!demand.has(entry.id) && page.children) {
        for (const child of page.children) register(child);
      }
      if (!demand.has(entry.id)) demand.set(entry.id, entry.request);
      return entry.id;
    }
    const byFrame = new Map();
    for (const page of needed) {
      const id = register(page);
      for (const index of page.indices) byFrame.set(index, id);
    }
    for (const { name, indices } of clips) {
      (links[role] ??= {})[name] = [...new Set([...indices].map(index => byFrame.get(index)))].sort();
    }
  }
  return links;
}

// A resolved delivery owns immutable per-clip frame tables. The WeakMap
// releases them with that build, rather than keeping a global asset cache.
const frameTables = new WeakMap();

export function resolveTextureRequests(links, delivery, manifest) {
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
          for (const id of ids)
            for (const { indices, texture } of delivery[id])
              for (const index of indices) frames.set(index, texture ?? manifest.clips[name]);
          tables.set(key, frames);
        }
        return [name, frames];
      })),
    ]),
  );
}
