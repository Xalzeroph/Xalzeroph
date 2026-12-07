import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { bodyEnvelope } from './geometry.mjs';
import { featureDistance, loopWindow } from './sampling.mjs';
import { median } from '../../core/statistics.ts';
import { policy } from '../configuration.mjs';
import { motionModel } from './model.mjs';

/** Decode native motion descriptors and derive rest transitions. */
export async function prepareMotionLibrary(root) {
  const manifest = JSON.parse(
    await fs.readFile(path.join(root, 'assets/naiwa/manifest.json'), 'utf8'),
  );
  const motion = JSON.parse(await fs.readFile(path.join(root, 'assets/naiwa/motion.json'), 'utf8'));
  const contactExtractor = new URL(
    '../../../python/profile_atelier/wardrobe/contact.py',
    import.meta.url,
  );
  const { stdout } = await promisify(execFile)(
    'python',
    ['-m', 'profile_atelier.wardrobe.contact', root],
    { cwd: fileURLToPath(new URL('../..', contactExtractor)) },
  );
  const nativeBounds = JSON.parse(stdout);
  manifest.contacts = Object.fromEntries(
    Object.entries(nativeBounds).map(([file, frames]) => [
      file,
      Object.fromEntries(Object.entries(frames).map(([index, bounds]) => [index, bounds[3]])),
    ]),
  );
  for (const c of Object.values(motion.clips))
    if (typeof c.features === 'string') {
      const b = Buffer.from(c.features, 'base64'),
        stride = motion.featureSize / 2;
      c.features = Array.from({ length: b.length / stride }, (_, i) =>
        Uint8Array.from({ length: motion.featureSize }, (_, j) =>
          j % 2 ? b[i * stride + (j >> 1)] & 15 : b[i * stride + (j >> 1)] >> 4,
        ),
      );
    }
  // Select a low, elongated and settled native silhouette, not merely a low centroid.
  const down = manifest.clips.crawl_down,
    desc = motion.clips.crawl_down,
    side = Math.sqrt(motion.featureSize / 2);
  let deepest = Infinity,
    settled = 0;
  const heights = [];
  for (const [i, feature] of desc.features.entries()) {
    let left = side,
      right = -1,
      top = side,
      bottom = -1;
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++)
        if (feature[y * side + x]) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
    let mass = 0,
      head = 0;
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const a = feature[y * side + x] * ((x - left) / Math.max(1, right - left)) ** 3;
        mass += a;
        head += a * (bottom - y);
      }
    const shape = (bottom - top + 1 + head / Math.max(Number.EPSILON, mass)) / (right - left + 1);
    const change =
      (featureDistance(feature, desc.features[Math.max(0, i - 1)]) +
        featureDistance(feature, desc.features[Math.min(desc.features.length - 1, i + 1)])) /
      (2 * feature.length);
    const score = shape + change;
    heights.push(shape);
    if (score < deepest) {
      deepest = score;
      settled = i;
    }
  }
  const derive = (name, order) => {
    const sequence = order.map((i) => down.sequence[i]);
    manifest.clips[name] = {
      ...down,
      source: 'crawl_down',
      sequence,
      frames: sequence.length,
      unique: new Set(sequence).size,
    };
    motion.clips[name] = {
      features: order.map((i) => desc.features[i]),
      knots: order.map((_, i) => i),
      frames: order.length,
    };
  };
  const descent = Array.from({ length: settled + 1 }, (_, i) => i);
  derive('lie_down', descent);
  derive('rest_prone', [settled]);
  derive('rise_from_rest', [...descent].reverse());
  // Strongest native change within the contiguous low-pose band.
  // The symmetric path begins and ends at the exact prone source frame.
  const threshold = Math.max(heights[settled], median(heights));
  let lo = settled,
    hi = settled;
  while (lo > 0 && heights[lo - 1] <= threshold) lo--;
  while (hi + 1 < heights.length && heights[hi + 1] <= threshold) hi++;
  let endpoint = settled,
    difference = 0;
  for (let i = lo; i <= hi; i++) {
    const d = featureDistance(desc.features[settled], desc.features[i]);
    if (d > difference) {
      difference = d;
      endpoint = i;
    }
  }
  const outward = Array.from(
    { length: Math.abs(endpoint - settled) + 1 },
    (_, i) => settled + i * Math.sign(endpoint - settled),
  );
  derive('prone_stir', [...outward, ...outward.slice(0, -1).reverse()]);
  for (const c of Object.values(motion.clips)) {
    const f = c.features,
      n = f.length;
    c.loop = loopWindow(f);
    c.forward = f.map((v, i) =>
      Int8Array.from(v, (x, j) => f[Math.min(n - 1, i + 1)][j] - f[Math.max(0, i - 1)][j]),
    );
    c.backward = c.forward.map((v) => Int8Array.from(v, (x) => -x));
  }
  // A single playback rate scales the entire motion time domain, including
  // gait inference, turns, rests, gestures, portals and collision scheduling.
  // Preserve every native frame and leave the source atlas manifest unchanged.
  // Layout retains the authored native ruler; collision uses occupied pixels.
  const layoutEnvelope = bodyEnvelope(manifest.clips, manifest.unit);
  for (const c of Object.values(manifest.clips)) {
    const bounds = [...new Set(c.sequence)].map((i) => nativeBounds[c.file][i]);
    c.contactBounds = [
      Math.min(...bounds.map((b) => b[0])),
      Math.min(...bounds.map((b) => b[1] - b[3])),
      Math.max(...bounds.map((b) => b[2])),
      0,
    ];
    c.fps *= policy.playbackRate;
    c.duration = c.sequence.length / c.fps;
  }
  const envelope = bodyEnvelope(manifest.clips, manifest.unit);
  const model = motionModel(manifest.clips, motion, manifest.unit);
  const dynamics = {
    ...policy,
    bodySpeed: model.bodySpeed,
    turnTime: model.turnTime,
    restTime: model.restTime,
    gaitPeriod: model.gaitPeriod,
    proneSourceFrame: down.sequence[settled],
  };

  return { manifest, motion, envelope, layoutEnvelope, model, dynamics };
}
