import { spawn } from 'node:child_process';
import { hash } from '../../core/hash.ts';
import { sampleMotionFootage } from '../motion/sampling.mjs';

export const wardrobeEncoder = new URL(
  '../../../python/profile_atelier/wardrobe/compiler.py',
  import.meta.url,
);

function runWardrobeModule(module, root, request) {
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-m', 'profile_atelier.wardrobe.' + module, root], {
      stdio: ['pipe', 'pipe', 'pipe'],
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

export function collectTextureFootage(actors, manifest, motion) {
  const groups = new Map();
  for (const actor of actors) {
    const role = actor.role ?? actor.attire ?? 'native';
    if (!groups.has(role)) groups.set(role, new Map());
    const sources = groups.get(role),
      { runs, actions } = sampleMotionFootage(actor.segments, manifest, motion);
    const add = (name, frames) => {
      const source = manifest.clips[name].source ?? name;
      if (!sources.has(source)) sources.set(source, { names: new Set(), frames: new Set() });
      const entry = sources.get(source);
      entry.names.add(name);
      for (const frame of frames) entry.frames.add(frame);
    };
    for (const [j, v] of runs.entries()) add(v.clip, actions[j].sequence);
    if (actor.anchored) add('idle_belly', manifest.clips.idle_belly.sequence);
  }
  return [...groups].flatMap(([role, sources]) =>
    [...sources].map(([name, { names, frames }]) => ({
      role, name, aliases: [...names], indices: [...frames].sort((a, b) => a - b),
    })),
  );
}

export function collectTextureRequests(footage, demand, palettes, pixelNeed) {
  const links = {};
  for (const { role, name, aliases, indices } of footage) {
    // The footage and effective pigment are shared across display lattices.
    // Only the actual pixel demand changes with device density.
    const palette = palettes[role] ?? null;
    const request = { role, name, indices, pixelNeed, palette },
      id = hash(JSON.stringify(request)).slice(0, 24);
    if (!demand.has(id)) demand.set(id, request);
    for (const alias of aliases) (links[role] ??= {})[alias] = id;
  }
  return links;
}

export function resolveTextureRequests(links, delivery) {
  return Object.fromEntries(
    Object.entries(links).map(([role, clips]) => [
      role,
      Object.fromEntries(Object.entries(clips).map(([name, id]) => [name, delivery[id]])),
    ]),
  );
}
