import { visualFacing } from './geometry.mjs';
import { policy } from '../configuration.mjs';

function mergeClipRuns(segments) {
  const out = [];
  for (const seg of segments) {
    const p = out.at(-1);
    if (
      p &&
      seg.clip === p.clip &&
      visualFacing(seg) === visualFacing(p) &&
      seg.loop === p.loop &&
      seg.reverse === p.reverse &&
      Math.abs(p.at + p.duration - seg.at) < 1e-5 &&
      seg.loop
    ) {
      p.duration += seg.duration;
    } else out.push({ ...seg });
  }
  return out;
}

export function featureDistance(a, b, mirror = false) {
  let cost = 0;
  if (!mirror) {
    for (let i = 0; i < a.length; i++) {
      const d = a[i] - b[i];
      cost += d * d;
    }
  } else {
    const side = Math.sqrt(a.length / 2);
    for (let row = 0; row < a.length; row += side)
      for (let i = row, j = row + side - 1; i < row + side; i++, j--) {
        const d = a[i] - b[j];
        cost += d * d;
      }
  }
  return cost;
}

// Shared exact distance profiles for both appearance and motion derivatives.
const distanceProfiles = new WeakMap();

function distanceProfile(features, target, mirror) {
  let targets = distanceProfiles.get(features);
  if (!targets) {
    targets = new WeakMap();
    distanceProfiles.set(features, targets);
  }
  let profiles = targets.get(target);
  if (!profiles) {
    profiles = [];
    targets.set(target, profiles);
  }
  const index = Number(mirror);
  return (profiles[index] ??= Float64Array.from(features, (f) =>
    featureDistance(f, target, mirror),
  ));
}

export function loopWindow(features) {
  const n = features.length;
  if (n < 3) return { lo: 0, hi: n - 1 };
  const adjacent = features
    .slice(1)
    .map((f, i) => featureDistance(f, features[i]))
    .sort((a, b) => a - b);
  const typical = Math.max(1, adjacent[Math.floor(adjacent.length * 0.75)]);
  let lo = 0,
    hi = n - 1,
    best = featureDistance(features[hi], features[lo]);
  // Keep the complete native loop if its seam is already as smooth as
  // ordinary adjacent frames; otherwise search only the peripheral samples.
  if (best <= typical) return { lo, hi };
  const edge = Math.max(1, Math.floor(n * 0.18));
  for (let i = 0; i <= edge; i++)
    for (let j = n - 1 - edge; j < n; j++) {
      const seam = featureDistance(features[j], features[i]);
      const cost = seam + typical * 0.1 * (i + n - 1 - j);
      if (cost < best) {
        best = cost;
        lo = i;
        hi = j;
      }
    }
  return { lo, hi };
}

function loopPhase(runs, j, c, motion) {
  const v = runs[j],
    features = motion.clips[v.clip].features;
  const { lo, hi } = motion.clips[v.clip].loop,
    n = hi - lo + 1;
  const count = Math.max(1, Math.round(v.duration * c.fps));
  if (n === 1) return { count, start: lo, lo, n };
  const direction = v.reverse ? -1 : 1;
  const indexAt = (i) => lo + ((i % n) + n) % n;
  const before = runs[j - 1],
    after = runs[j + 1];
  const target = (other, end) => {
    if (!other) return null;
    const f = motion.clips[other.clip].features,
      reverse = !!other.reverse;
    const k = end !== reverse ? f.length - 1 : 0;
    return {
      f: f[k],
      velocity: motion.clips[other.clip][reverse ? 'backward' : 'forward'][k],
      mirror: visualFacing(other) !== visualFacing(v),
    };
  };
  const A =
    before && Math.abs(before.at + before.duration - v.at) < 1e-5 ? target(before, true) : null;
  const B = after && Math.abs(v.at + v.duration - after.at) < 1e-5 ? target(after, false) : null;
  const vf = motion.clips[v.clip][v.reverse ? 'backward' : 'forward'];
  const aCost = A ? distanceProfile(features, A.f, A.mirror) : null,
    bCost = B ? distanceProfile(features, B.f, B.mirror) : null;
  const aMotion = A ? distanceProfile(vf, A.velocity, A.mirror) : null,
    bMotion = B ? distanceProfile(vf, B.velocity, B.mirror) : null;
  let best = Infinity,
    start = lo;
  for (let i = 0; i < n; i++) {
    const first = lo + i,
      last = indexAt(i + direction * (count - 1));
    const cost =
      (aCost?.[first] ?? 0) +
      (bCost?.[last] ?? 0) +
      0.25 * ((aMotion?.[first] ?? 0) + (bMotion?.[last] ?? 0));
    if (cost < best) {
      best = cost;
      start = first;
    }
  }
  return { count, start, lo, n };
}

// Sample the native motion clock directly. Appearance-driven frame holding
// made contact motion stall and then jump, even on a regular native timeline.
function sampleAction(sequence, count, duration, cyclic) {
  const ticks = Math.max(1, Math.min(count, Math.floor(duration * policy.textureFps)));
  if (ticks === count) return { sequence, count, offsets: null };
  // Preserve complete repeated cycles when their clocks are commensurate.
  // A partial final cycle is sampled on its actual native timeline.
  const repeats = count % sequence.length === 0 && ticks % (count / sequence.length) === 0
    ? count / sequence.length : 1;
  const nativeCount = count / repeats;
  const tickCount = ticks / repeats;
  const completeCycle = cyclic && count % sequence.length === 0 && nativeCount % sequence.length === 0;
  const offsets = Array.from({ length: tickCount }, (_, k) =>
    completeCycle
      ? Math.floor(k * nativeCount / tickCount)
      : tickCount === 1 ? 0 : Math.round(k * (nativeCount - 1) / (tickCount - 1)),
  );
  return {
    sequence: offsets.map((i) => sequence[i % sequence.length]),
    count: ticks,
    offsets,
    nativeCount: count,
    cycleFrames: nativeCount,
  };
}

function sampledRun(runs, j, c, motion) {
  const v = runs[j],
    seq = c.sequence;
  let sequence, count, cyclic = false;
  // A single registered frame is held for the complete segment duration.
  // It has no loop phase or texture animation to sample.
  if (c.unique === 1) {
    return { at: v.at, duration: v.duration, sequence: [seq[0]], count: 1, offsets: null, j };
  }
  if (v.loop) {
    const phase = loopPhase(runs, j, c, motion),
      { start, lo, n } = phase;
    count = n === 1 ? 1 : phase.count;
    cyclic = count % n === 0;
    sequence = Array.from(
      { length: Math.min(n, count) },
      (_, i) => seq[lo + (((start - lo + (v.reverse ? -i : i)) % n) + n) % n],
    );
  } else {
    sequence = v.reverse ? seq.toReversed() : seq;
    count = sequence.length;
  }
  return {
    at: v.at,
    duration: v.duration,
    ...sampleAction(sequence, count, v.duration, cyclic),
    j,
  };
}

const footageCache = new WeakMap();

export function sampleMotionFootage(segments, manifest, motion) {
  if (!footageCache.has(segments)) {
    const runs = mergeClipRuns(segments),
      actions = runs.map((v, j) => sampledRun(runs, j, manifest.clips[v.clip], motion));
    footageCache.set(segments, { runs, actions });
  }
  return footageCache.get(segments);
}

/** Iterate displayed native frames on the absolute footage clock. */
export function* footageFrames(action) {
  const { sequence, count, offsets, cycleFrames, nativeCount, at, duration } = action;
  for (let i = 0; i < count; i++) {
    const phase = offsets
      ? (Math.floor(i / offsets.length) * cycleFrames + offsets[i % offsets.length]) / nativeCount
      : i / count;
    yield [at + duration * phase, sequence[i % sequence.length]];
  }
}
