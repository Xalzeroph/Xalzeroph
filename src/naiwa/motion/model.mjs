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
  const { tolerance, transitionLimit, accelerationLimit } = thresholds;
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
  const pathCache = Array.from({ length: 4 }, () => new WeakMap());
  function paths(anchor, reverse, strict = false) {
    const cache = pathCache[Number(reverse) + 2 * Number(strict)];
    if (cache.has(anchor)) return cache.get(anchor);
    const result = nodes.map((n) => {
      const seam = reverse ? d(n.end, anchor) : d(anchor, n.start);
      return {
        seam: seam <= (strict || n.motif ? tolerance : transitionLimit) ? seam : Infinity,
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
          if (edge > transitionLimit || (strict && !(reverse ? smooth[v][u] : smooth[u][v])))
            continue;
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
  // A native splice must preserve both position and motion direction.
  const velocity = (node, atEnd) => {
    const frames = motion.clips[node.name].features;
    const last = frames.length - 1;
    const i = atEnd ? (node.reverse ? 0 : last) : (node.reverse ? last : 0);
    const j = atEnd ? i + (node.reverse ? 1 : -1) : i + (node.reverse ? -1 : 1);
    return Int8Array.from(frames[i], (x, k) =>
      j < 0 || j > last ? 0 : atEnd ? x - frames[j][k] : frames[j][k] - x,
    );
  };
  const incoming = nodes.map((n) => velocity(n, false));
  const outgoing = nodes.map((n) => velocity(n, true));
  const smooth = edges.map((row, i) =>
    Uint8Array.from(row, (seam, j) =>
      Number(seam <= tolerance && d(outgoing[i], incoming[j]) <= accelerationLimit),
    ),
  );
  const index = new Map(nodes.map((node, i) => [node, i]));

  const groups = (start, end) => {
    const enter = paths(start, false);
    const leave = paths(end, true);
    const found = new Map();
    const entry = nodes.map((n) => d(start, n.start));
    const exit = nodes.map((n) => d(n.end, end));
    const strictEnter = paths(start, false, true);
    const strictLeave = paths(end, true, true);
    const indices = (path) => path.chain.map((n) => index.get(n));
    const prefixes = strictEnter.map(indices);
    const suffixes = strictLeave.map(indices);
    const add = (ids, strict) => {
      let seam = entry[ids[0]] + exit[ids.at(-1)];
      let maxSeam = Math.max(entry[ids[0]], exit[ids.at(-1)]);
      for (let i = 1; i < ids.length; i++) {
        const a = ids[i - 1];
        const b = ids[i];
        if (strict && !smooth[a][b]) return;
        seam += edges[a][b];
        maxSeam = Math.max(maxSeam, edges[a][b]);
      }
      if (maxSeam > (strict ? tolerance : transitionLimit)) return;
      const chain = ids.map((id) => nodes[id]);
      const sequence = chain.map((n) => n.reverse ? { clip: n.name, reverse: true } : n.name);
      // Deduplicate physical frame trajectories, not names of submotions.
      const frames = [];
      for (const n of chain) {
        const clip = clips[n.name];
        const order = n.reverse ? [...clip.sequence].reverse() : clip.sequence;
        for (const frame of order) {
          const token = clip.file + ':' + frame;
          if (frames.at(-1) !== token) frames.push(token);
        }
      }
      const key = frames.join('|');
      const duration = chain.reduce((t, n) => t + n.duration, 0);
      const activity = chain.reduce((t, n) => t + n.duration * n.activity, 0) / duration;
      if (!found.has(key) || sequence.length < found.get(key).sequence.length)
        found.set(key, { sequence, duration, activity, seam, maxSeam });
    };
    for (let k = 0; k < targets; k++) {
      const strict = !!nodes[k].motif;
      const a = (strict ? strictEnter : enter)[k];
      const b = (strict ? strictLeave : leave)[k];
      if (!Number.isFinite(a.seam + b.seam)) continue;
      add([...indices(a), ...indices(b).slice(1)], strict);
    }
    // Enumerate smooth interior splices between reachable prefixes and
    // suffixes. Each added gesture is a single excursion from its anchor,
    // rather than a chain of already complete gestures or repeated states.
    const prefixOk = prefixes.map((chain, i) =>
      Number.isFinite(strictEnter[i].seam) &&
      chain.every((id, k) => k === 0 || entry[id] > tolerance),
    );
    const suffixOk = suffixes.map((chain, i) =>
      Number.isFinite(strictLeave[i].seam) &&
      chain.every((id, k) => k === chain.length - 1 || exit[id] > tolerance),
    );
    for (let u = 0; u < nodes.length; u++) {
      if (!prefixOk[u] || exit[u] <= tolerance) continue;
      for (let v = 0; v < nodes.length; v++) {
        if (u === v || !smooth[u][v] || !suffixOk[v]) continue;
        const chain = [...prefixes[u], ...suffixes[v]];
        if (
          new Set(chain).size !== chain.length ||
          !chain.some((id) => nodes[id].motif) ||
          chain.some((id, k) => k < chain.length - 1 && exit[id] <= tolerance)
        ) continue;
        add(chain, true);
      }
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
    accelerationLimit,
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
