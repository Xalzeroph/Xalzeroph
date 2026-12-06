import { visualFacing } from '../planning/scheduler.mjs';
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
  const vf = motion.clips[v.clip].forward;
  const aCost = A ? distanceProfile(features, A.f, A.mirror) : null,
    bCost = B ? distanceProfile(features, B.f, B.mirror) : null;
  const aMotion = A ? distanceProfile(vf, A.velocity, A.mirror) : null,
    bMotion = B ? distanceProfile(vf, B.velocity, B.mirror) : null;
  let best = Infinity,
    start = lo;
  for (let i = 0; i < n; i++) {
    const first = lo + i,
      last = lo + ((i + count - 1) % n);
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

// Decouple native motion time from visible texture updates. Minimize
// squared registered appearance error within each sample cell; hold the
// previous texture when the improvement is below a source-derived noise floor.
// All visible textures share the same absolute repeating actor clock.
function sampleAction(sequence, count, duration, c, descriptor) {
  const repeats = count % sequence.length === 0 ? count / sequence.length : 1;
  const nativeCount = count / repeats,
    span = duration / repeats;
  const ticks = Math.max(
    1,
    Math.min(nativeCount, Math.floor(span * policy.textureFps + Number.EPSILON)),
  );
  if (ticks === nativeCount) return { sequence, count };
  const features = descriptor.features;
  if (!descriptor.sampling) {
    const byFrame = new Map();
    for (let i = 0; i < c.sequence.length; i++)
      if (!byFrame.has(c.sequence[i])) byFrame.set(c.sequence[i], features[i]);
    const changes = features
      .slice(1)
      .map((f, i) => featureDistance(f, features[i]))
      .filter((d) => d > 0)
      .sort((a, b) => a - b);
    descriptor.sampling = {
      byFrame,
      noise: changes.length ? changes[Math.floor(changes.length / 4)] : 0,
      cache: new Map(),
    };
  }
  const { byFrame, noise, cache } = descriptor.sampling,
    frame = (i) => sequence[i % sequence.length];
  // Equal source sequences and sample-cell counts have exactly equal
  // medoid solutions, independently of the absolute action clock.
  const key = JSON.stringify([sequence, nativeCount, ticks]);
  const cached = cache.get(key);
  if (cached) return { sequence: cached, count: ticks * repeats };
  const sampled = [],
    sum = new Float64Array(features[0].length);
  for (let k = 0; k < ticks; k++) {
    const lo = Math.floor((k * nativeCount) / ticks),
      hi = Math.floor(((k + 1) * nativeCount) / ticks);
    let selected = frame(lo);
    if (k === ticks - 1 && k) selected = frame(nativeCount - 1);
    else if (k) {
      sum.fill(0);
      for (let i = lo; i < hi; i++) {
        const f = byFrame.get(frame(i));
        for (let j = 0; j < sum.length; j++) sum[j] += f[j];
      }
      const n = hi - lo;
      // The common sum of squared norms cancels in the medoid objective.
      const loss = (f) => {
        let v = 0;
        for (let j = 0; j < sum.length; j++) v += n * f[j] * f[j] - 2 * f[j] * sum[j];
        return v;
      };
      let best = Infinity;
      for (let i = lo; i < hi; i++) {
        const candidate = frame(i),
          cost = loss(byFrame.get(candidate));
        if (cost < best) {
          best = cost;
          selected = candidate;
        }
      }
      const previous = sampled.at(-1);
      if (loss(byFrame.get(previous)) - best <= n * noise) selected = previous;
    }
    sampled.push(selected);
  }
  cache.set(key, sampled);
  return { sequence: sampled, count: ticks * repeats };
}

function sampledRun(runs, j, c, motion) {
  const v = runs[j],
    seq = c.sequence;
  let sequence, count;
  if (v.loop && !v.reverse) {
    const phase = loopPhase(runs, j, c, motion),
      { start, lo, n } = phase;
    count = n === 1 ? 1 : phase.count;
    sequence = Array.from(
      { length: Math.min(n, count) },
      (_, i) => seq[lo + ((start - lo + i) % n)],
    );
  } else {
    sequence = v.reverse ? seq.toReversed() : seq;
    count = sequence.length;
  }
  return {
    at: v.at,
    duration: v.duration,
    ...sampleAction(sequence, count, v.duration, c, motion.clips[v.clip]),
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
