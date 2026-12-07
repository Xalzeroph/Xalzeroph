import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { atlasBounds, bodyEnvelope } from './geometry.mjs';
import { featureDistance, loopWindow } from './sampling.mjs';
import { policy } from '../configuration.mjs';
import { motionModel } from './model.mjs';
import { motionMotifs, motionThresholds } from './motifs.mjs';

/** Decode native motion descriptors and derive rest transitions. */
export async function prepareMotionLibrary(root) {
  const contactExtractor = new URL(
    '../../../python/profile_atelier/wardrobe/contact.py',
    import.meta.url,
  );
  const [manifest, motion, { stdout }] = await Promise.all([
    fs.readFile(path.join(root, 'assets/naiwa/manifest.json'), 'utf8').then(JSON.parse),
    fs.readFile(path.join(root, 'assets/naiwa/motion.json'), 'utf8').then(JSON.parse),
    promisify(execFile)(
      'python',
      ['-m', 'profile_atelier.wardrobe.contact', root],
      { cwd: fileURLToPath(new URL('../..', contactExtractor)) },
    ),
  ]);
  const { frames, crawlHull } = JSON.parse(stdout);
  manifest.frames = frames;
  manifest.clips.crawl.contactHull = crawlHull;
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
  const thresholds = motionThresholds(motion);
  const motifs = motionMotifs(manifest, motion, thresholds);
  // Select a low, elongated and settled native silhouette, not merely a low centroid.
  const down = manifest.clips.crawl_down,
    desc = motion.clips.crawl_down,
    side = Math.sqrt(motion.featureSize / 2);
  let deepest = Infinity,
    settled = 0;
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
    if (score < deepest) {
      deepest = score;
      settled = i;
    }
  }
  const derive = (name, source, order, motif) => {
    const owner = manifest.clips[source];
    const descriptor = motion.clips[source];
    const sequence = order.map((i) => owner.sequence[i]);
    manifest.clips[name] = {
      ...owner,
      source: owner.source ?? source,
      derived: true,
      motif,
      sequence,
      frames: sequence.length,
      unique: new Set(sequence).size,
    };
    motion.clips[name] = {
      features: order.map((i) => descriptor.features[i]),
      knots: order.map((_, i) => i),
      frames: order.length,
    };
  };
  const descent = Array.from({ length: settled + 1 }, (_, i) => i);
  derive('lie_down', 'crawl_down', descent);
  derive('rest_prone', 'crawl_down', [settled]);
  derive('rise_from_rest', 'crawl_down', [...descent].reverse());
  for (const motif of motifs)
    derive(
      motif.name,
      motif.source,
      Array.from({ length: motif.to - motif.from + 1 }, (_, i) => motif.from + i),
      motif,
    );
  for (const [name, c] of Object.entries(motion.clips)) {
    const f = c.features,
      n = f.length;
    c.loop = manifest.clips[name].motif ? { lo: 0, hi: n - 1 } : loopWindow(f);
    c.forward = f.map((v, i) =>
      Int8Array.from(v, (x, j) => f[Math.min(n - 1, i + 1)][j] - f[Math.max(0, i - 1)][j]),
    );
    c.backward = c.forward.map((v) => Int8Array.from(v, (x) => -x));
  }
  // A single playback rate scales the entire motion time domain, including
  // gait inference, turns, rests, gestures, portals and collision scheduling.
  // Preserve every native frame and leave the source atlas manifest unchanged.
  // Layout retains the authored native ruler; collision uses occupied pixels.
  const layoutEnvelope = bodyEnvelope(manifest.clips, manifest.unit, atlasBounds);
  for (const c of Object.values(manifest.clips)) {
    const bounds = [...new Set(c.sequence)].map((i) => manifest.frames[c.file][i].bounds);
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
  const model = motionModel(manifest.clips, motion, manifest.unit, thresholds);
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
