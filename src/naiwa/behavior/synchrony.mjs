import { EPS, mod } from '../planning/reservations.mjs';

// Both descriptions share the same clipped, phase-shifted reservation clock.
const familyCache = new WeakMap(), modeCache = new WeakMap();
function visibleIntervals(reservations, cache, classify) {
  let result = cache.get(reservations);
  if (result) return result;
  result = new Map();
  for (const spans of reservations.values())
    for (const span of spans) {
      if (!span.visible) continue;
      const key = classify(span);
      if (!result.has(key)) result.set(key, []);
      result.get(key).push(span.visible);
    }
  for (const [key, spans] of result) {
    const merged = [];
    for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
      const previous = merged.at(-1);
      if (previous && a <= previous[1] + EPS) previous[1] = Math.max(previous[1], b);
      else merged.push([a, b]);
    }
    result.set(key, merged);
  }
  cache.set(reservations, result);
  return result;
}

export const visibleFamilies = (reservations, repertoire) =>
  visibleIntervals(reservations, familyCache, (span) => repertoire.source(span.clip));
export const visibleModes = (reservations, repertoire) =>
  visibleIntervals(reservations, modeCache, (span) => repertoire.mode(span.clip, !span.stationary));

const add = (events, time, delta) => events.set(time, (events.get(time) ?? 0) + delta);
const pairCount = (n) => n * (n - 1) / 2;

// Integrate the piecewise-constant peer count once per motion category.
function integral(events) {
  const times = [...events.keys()].sort((a, b) => a - b);
  const areas = new Float64Array(times.length), levels = new Int32Array(times.length);
  for (let i = 0, level = 0; i < times.length; i++) {
    if (i) areas[i] = areas[i - 1] + level * (times[i] - times[i - 1]);
    level += events.get(times[i]);
    levels[i] = level;
  }
  return (t) => {
    let lo = 0, hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (times[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo ? areas[lo - 1] + levels[lo - 1] * (t - times[lo - 1]) : 0;
  };
}

export function peerDensity(members, member, total, repertoire) {
  const build = (describe) => {
    const events = new Map();
    for (const peer of members) {
      if (peer === member) continue;
      for (const [key, spans] of describe(peer.reservations, repertoire)) {
        if (!events.has(key)) events.set(key, new Map());
        const row = events.get(key);
        for (const [a, b] of spans) { add(row, a, 1); add(row, b, -1); }
      }
    }
    const areas = new Map([...events].map(([key, row]) => [key, integral(row)]));
    const marginal = new Map([...areas].map(([key, area]) => [key, area(total) / total]));
    const nominal = (key, local, duration) => {
      const area = areas.get(key);
      if (!area || duration <= 0) return 0;
      const start = mod(local - member.phase, total), end = start + duration;
      return Math.max(0, end <= total
        ? area(end) - area(start)
        : area(total) - area(start) + area(end - total));
    };
    return { nominal, expected: (key, duration) => (marginal.get(key) ?? 0) * duration };
  };
  const family = build(visibleFamilies), mode = build(visibleModes);
  return {
    similarity: (clip, local, duration) => {
      const native = repertoire.source(clip), posture = repertoire.mode(clip);
      // Balance aligned schedules with phase-invariant time marginals.
      return (family.nominal(native, local, duration) + mode.nominal(posture, local, duration) +
        family.expected(native, duration) + mode.expected(posture, duration)) / 4;
    },
  };
}

// An event contributes to only its own category integral. The total
// pair exposure and every per-category integral are computed in one sweep.
function summarize(members, repertoire, total, describe) {
  const events = [], independent = new Map();
  let priorVisible = 0, independentPairs = 0, independentSame = 0;
  for (const member of members) {
    let duration = 0;
    for (const [key, spans] of describe(member.reservations, repertoire)) {
      let seconds = 0;
      for (const [a, b] of spans) {
        events.push([a, key, 1], [b, key, -1]);
        seconds += b - a;
      }
      independentSame += seconds * (independent.get(key) ?? 0) / total;
      independent.set(key, (independent.get(key) ?? 0) + seconds);
      duration += seconds;
    }
    independentPairs += duration * priorVisible / total;
    priorVisible += duration;
  }
  events.sort((a, b) => a[0] - b[0]);
  const rows = new Map();
  let last = 0, visible = 0, samePairs = 0, pairSeconds = 0, samePairSeconds = 0;
  for (const [time, key, delta] of events) {
    const dt = time - last;
    pairSeconds += pairCount(visible) * dt;
    samePairSeconds += samePairs * dt;
    let row = rows.get(key);
    if (!row) rows.set(key, row = { count: 0, last: time, seconds: 0 });
    row.seconds += pairCount(row.count) * (time - row.last);
    samePairs += pairCount(row.count + delta) - pairCount(row.count);
    row.count += delta;
    row.last = time;
    visible += delta;
    last = time;
  }
  return {
    pairSeconds,
    samePairSeconds,
    sameFamilyFraction: pairSeconds ? samePairSeconds / pairSeconds : null,
    byFamily: Object.fromEntries([...rows].filter(([, row]) => row.seconds > 0)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, row]) => [key, row.seconds])),
    independentClock: {
      pairSeconds: independentPairs,
      samePairSeconds: independentSame,
      fraction: independentPairs ? independentSame / independentPairs : null,
    },
  };
}

export function synchrony(members, repertoire, total) {
  return {
    ...summarize(members, repertoire, total, visibleFamilies),
    modes: summarize(members, repertoire, total, visibleModes),
  };
}
