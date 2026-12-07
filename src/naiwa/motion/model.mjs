import { featureDistance } from './sampling.mjs';
import { median } from '../../core/statistics.ts';
import { locomotion } from './motifs.mjs';

// Complete actions and stable native submotions share one motion graph.
// Rest transitions remain under the fatigue scheduler's authority.
function buildMotionGraph(clips, motion, stats, thresholds) {
  const d = (a, b) => featureDistance(a, b) / a.length;
  const endpoint = (name, reverse = false) => {
    const f = motion.clips[name].features;
    return {
      name,
      reverse,
      start: f[reverse ? f.length - 1 : 0],
      end: f[reverse ? 0 : f.length - 1],
      duration: clips[name].duration,
      activity: stats.get(name).activity,
      motif: clips[name].motif,
    };
  };
  const rest = Object.keys(clips)
    .filter((n) => clips[n].unique === 1 && !clips[n].source)
    .map((n) => endpoint(n));
  const native = Object.keys(clips)
    .filter((n) => !clips[n].derived && !locomotion.has(n))
    .map((n) => endpoint(n));
  const { tolerance, transitionLimit } = thresholds;
  const isRest = (f) => rest.some((r) => d(f, r.start) <= tolerance);
  const motifs = Object.keys(clips).filter((name) => clips[name].motif);
  const nodes = [...native, ...motifs.map((name) => endpoint(name))];
  const targets = nodes.length;
  for (const n of native)
    if (
      isRest(n.start) &&
      isRest(n.end) &&
      d(n.start, n.end) > tolerance &&
      !native.some((v) => d(n.end, v.start) <= tolerance && d(n.start, v.end) <= tolerance)
    )
      nodes.push(endpoint(n.name, true));
  for (const name of motifs)
    if (clips[name].motif.reversible) nodes.push(endpoint(name, true));
  const prefer = (a, b) =>
    a.seam < b.seam - Number.EPSILON ||
    (Math.abs(a.seam - b.seam) <= Number.EPSILON && a.time < b.time);
  // Dense endpoint geometry is invariant across all rest anchors. Resolve
  // each high-dimensional edge once, then solve scalar shortest paths.
  const edges = nodes.map((a) =>
    Float64Array.from(nodes, (b) => {
      const seam = d(a.end, b.start);
      return (a.motif || b.motif) && seam > tolerance ? Infinity : seam;
    }),
  );
  const pathCache = [new WeakMap(), new WeakMap()];
  function paths(anchor, reverse) {
    const cache = pathCache[Number(reverse)];
    if (cache.has(anchor)) return cache.get(anchor);
    const result = nodes.map((n) => {
      const seam = reverse ? d(n.end, anchor) : d(anchor, n.start);
      return {
        seam: seam <= (n.motif ? tolerance : transitionLimit) ? seam : Infinity,
        time: n.duration,
      };
    });
    const done = new Uint8Array(nodes.length),
      parent = new Int32Array(nodes.length).fill(-1);
    for (let k = 0; k < nodes.length; k++) {
      let u = -1;
      for (let i = 0; i < nodes.length; i++)
        if (!done[i] && (u < 0 || prefer(result[i], result[u]))) u = i;
      if (u < 0 || !Number.isFinite(result[u].seam)) break;
      done[u] = 1;
      for (let v = 0; v < nodes.length; v++)
        if (!done[v]) {
          const edge = reverse ? edges[v][u] : edges[u][v];
          if (edge > transitionLimit) continue;
          const next = { seam: result[u].seam + edge, time: result[u].time + nodes[v].duration };
          if (prefer(next, result[v])) {
            result[v] = next;
            parent[v] = u;
          }
        }
    }
    // Materialize each chosen chain only once, not on every relaxation.
    for (let i = 0; i < nodes.length; i++) {
      const chain = [];
      for (let j = i; j >= 0; j = parent[j]) chain.push(nodes[j]);
      result[i].chain = reverse ? chain : chain.reverse();
    }
    cache.set(anchor, result);
    return result;
  }
  const groups = (start, end) => {
    const enter = paths(start, false),
      leave = paths(end, true),
      found = new Map();
    for (let k = 0; k < targets; k++) {
      if (!Number.isFinite(enter[k].seam + leave[k].seam)) continue;
      const chain = [...enter[k].chain, ...leave[k].chain.slice(1)];
      const sequence = chain.map((n) => (n.reverse ? { clip: n.name, reverse: true } : n.name));
      // Two paths containing the same native frame trajectory are one
      // action, even when one was expressed using smaller primitives.
      const frames = [];
      for (const n of chain) {
        const clip = clips[n.name];
        const order = n.reverse ? [...clip.sequence].reverse() : clip.sequence;
        for (const frame of order) {
          const token = clip.file + ':' + frame;
          if (frames.at(-1) !== token) frames.push(token);
        }
      }
      const key = frames.join('|'),
        duration = chain.reduce((t, n) => t + n.duration, 0);
      const activity = chain.reduce((t, n) => t + n.duration * n.activity, 0) / duration;
      const maxSeam = Math.max(
        d(start, chain[0].start),
        d(chain.at(-1).end, end),
        ...chain.slice(1).map((n, i) => d(chain[i].end, n.start)),
      );
      if (
        maxSeam <= transitionLimit &&
        (!nodes[k].motif || maxSeam <= tolerance) &&
        (!found.has(key) || sequence.length < found.get(key).sequence.length)
      )
        found.set(key, {
          sequence,
          duration,
          activity,
          seam: enter[k].seam + leave[k].seam,
          maxSeam,
        });
    }
    return [...found.values()].map((g, index) => ({ ...g, index }));
  };
  const gestures = groups(endpoint('crawl_up').end, endpoint('crawl_down').start);
  const low = median([...stats.entries()]
    .filter(([name, v]) => !clips[name].motif && v.activity > 0)
    .map(([, v]) => v.activity));
  const loopable = new Set(
    native.filter((n) => n.activity <= low && d(n.start, n.end) <= tolerance).map((n) => n.name),
  );
  const social = new Map(
    rest.map((r) => [
      r.name,
      groups(r.start, r.end).filter((g) => g.activity > 0 && g.seam <= tolerance),
    ]),
  );
  return {
    gestures,
    loopable,
    social,
    tolerance,
    transitionLimit,
    nodes: nodes.length,
    native: native.map((n) => n.name),
    motifs: motifs.map((name) => clips[name].motif),
  };
}

export function motionModel(clips, motion, unit, thresholds) {
  const stats = new Map();
  for (const [name, c] of Object.entries(clips)) {
    const f = motion.clips[name].features;
    const activity =
      (f.slice(1).reduce((sum, v, i) => sum + Math.sqrt(featureDistance(v, f[i]) / v.length), 0) /
        Math.max(1, f.length - 1)) *
      c.fps;
    stats.set(name, { activity, duration: c.duration });
  }
  const crawl = motion.clips.crawl,
    seq = crawl.features.slice(crawl.loop.lo, crawl.loop.hi + 1),
    n = seq.length;
  // Dominant cyclic frequency in the registered appearance trajectory.
  // Fourier power is accumulated directly over the tiny source clip.
  const mean = Float64Array.from(seq[0], (_, j) => seq.reduce((sum, v) => sum + v[j], 0) / n);
  let power = -1,
    cycles = 1;
  for (let k = 1; k <= Math.floor(n / 2); k++) {
    const cos = new Float64Array(n),
      sin = new Float64Array(n);
    for (let t = 0; t < n; t++) {
      const a = (2 * Math.PI * k * t) / n;
      cos[t] = Math.cos(a);
      sin[t] = Math.sin(a);
    }
    let e = 0;
    for (let j = 0; j < mean.length; j++) {
      let x = 0,
        y = 0;
      for (let t = 0; t < n; t++) {
        const v = seq[t][j] - mean[j];
        x += v * cos[t];
        y += v * sin[t];
      }
      e += x * x + y * y;
    }
    if (e > power) {
      power = e;
      cycles = k;
    }
  }
  const gaitPeriod = n / (clips.crawl.fps * cycles);
  // The clip is in-place. One body-envelope length per inferred gait cycle
  // is an explicit locomotion model, not measured external translation.
  const bodySpeed = clips.crawl.w / unit / gaitPeriod;
  const graph = buildMotionGraph(clips, motion, stats, thresholds),
    groups = graph.gestures;
  const lowActivity = median(
    [...stats.entries()]
      .filter(([name, v]) => !clips[name].motif && v.activity > 0)
      .map(([, v]) => v.activity),
  );
  const restSamples = [...stats.entries()]
    .filter(([n, v]) => !clips[n].source && v.activity > 0 && v.activity <= lowActivity)
    .map(([, v]) => v.duration);
  const restTime = median(restSamples),
    turnTime = gaitPeriod / 4;
  const activities = groups.map((g) => g.activity),
    activityScale = Math.max(...activities, stats.get('crawl').activity, Number.EPSILON);
  const socialDwell =
    2 * median(graph.social.get('idle_belly').map((g) => g.duration)) + gaitPeriod;
  const socialReach =
    Math.max(
      ...[...graph.social.values()].flatMap((gs) =>
        gs.flatMap((g) => g.sequence.map((v) => clips[typeof v === 'string' ? v : v.clip].w)),
      ),
    ) / unit;
  return {
    bodySpeed,
    gaitPeriod,
    turnTime,
    restTime,
    groups,
    stats,
    activityScale,
    restSamples,
    graph,
    socialDwell,
    socialReach,
  };
}
