import { spawn } from 'node:child_process';
import { hash } from '../../core/hash.ts';
import { sampleMotionFootage } from '../motion/sampling.mjs';

export const wardrobeEncoder = new URL(
  '../../../python/profile_atelier/wardrobe/compiler.py',
  import.meta.url,
);

export function compileWardrobeTextures(root, demand) {
  const request = Object.fromEntries(demand);
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-m', 'profile_atelier.wardrobe.compiler', root], {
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
        reject(Error('Naiwa wardrobe compilation failed: ' + Buffer.concat(stderr).toString()));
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

export function collectTextureRequests(actors, manifest, motion, demand, palettes, pixelNeed) {
  const groups = new Map();
  for (const actor of actors) {
    const role = actor.attire ?? actor.role ?? 'native';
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
  const links = {};
  for (const [role, sources] of groups) {
    for (const [name, { names, frames }] of sources) {
      // Each image instance needs only the frames that it actually displays.
      // Equal requests share a content-addressed result across surfaces, themes
      // and languages; never inflate a local atlas with another scene's frames.
      const palette = palettes[role] ?? null,
        indices = [...frames].sort((a, b) => a - b);
      const request = { role, name, indices, pixelNeed, palette },
        id = hash(JSON.stringify(request)).slice(0, 24);
      if (!demand.has(id)) demand.set(id, request);
      for (const alias of names) (links[role] ??= {})[alias] = id;
    }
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
