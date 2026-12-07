import { EPS, mod } from '../planning/reservations.mjs';

// The reservation clock already includes phase, clipping and seam splitting.
// Merge same-family intervals per actor before computing population overlap.
const familyCache = new WeakMap();
export function visibleFamilies(reservations, repertoire) {
  let result = familyCache.get(reservations);
  if (result) return result;
  result = new Map();
  for (const spans of reservations.values())
    for (const span of spans) {
      if (!span.visible) continue;
      const family = repertoire.source(span.clip);
      if (!result.has(family)) result.set(family, []);
      result.get(family).push(span.visible);
    }
  for (const [family, spans] of result) {
    const merged = [];
    for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) {
      const previous = merged.at(-1);
      if (previous && a <= previous[1] + EPS) previous[1] = Math.max(previous[1], b);
      else merged.push([a, b]);
    }
    result.set(family, merged);
  }
  familyCache.set(reservations, result);
  return result;
}

const add = (events, time, delta) => events.set(time, (events.get(time) ?? 0) + delta);

// Integrate the piecewise-constant count of other visible actors of each
// family. One prefix integral supports every candidate time interval.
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
  const events = new Map();
  for (const peer of members) {
    if (peer === member) continue;
    for (const [family, spans] of visibleFamilies(peer.reservations, repertoire)) {
      if (!events.has(family)) events.set(family, new Map());
      const row = events.get(family);
      for (const [a, b] of spans) { add(row, a, 1); add(row, b, -1); }
    }
  }
  const areas = new Map([...events].map(([family, row]) => [family, integral(row)]));
  const overlap = (family, local, duration) => {
    const area = areas.get(family);
    if (!area || duration <= 0) return 0;
    const start = mod(local - member.phase, total), end = start + duration;
    return end <= total
      ? area(end) - area(start)
      : area(total) - area(start) + area(end - total);
  };
  return overlap;
}

// Time-integrated same-family pair exposure, rather than a snapshot at
// an arbitrary frame. Intended social gestures are included in the report
// but never rewritten by the ordinary expression scheduler.
export function synchrony(members, repertoire) {
  const events = [];
  for (const member of members)
    for (const [family, spans] of visibleFamilies(member.reservations, repertoire))
      for (const [a, b] of spans) events.push([a, family, 1], [b, family, -1]);
  events.sort((a, b) => a[0] - b[0]);
  const counts = new Map(), seconds = new Map();
  let last = 0, visible = 0, samePairs = 0, pairSeconds = 0, samePairSeconds = 0;
  const pairs = (n) => n * (n - 1) / 2;
  for (const [time, family, delta] of events) {
    const dt = time - last;
    pairSeconds += pairs(visible) * dt;
    samePairSeconds += samePairs * dt;
    if (dt > 0)
      for (const [name, n] of counts)
        if (n > 1) seconds.set(name, (seconds.get(name) ?? 0) + pairs(n) * dt);
    const count = counts.get(family) ?? 0, next = count + delta;
    samePairs += pairs(next) - pairs(count);
    if (next) counts.set(family, next);
    else counts.delete(family);
    visible += delta;
    last = time;
  }
  return {
    pairSeconds, samePairSeconds,
    sameFamilyFraction: pairSeconds ? samePairSeconds / pairSeconds : null,
    byFamily: Object.fromEntries([...seconds].sort(([a], [b]) => a.localeCompare(b))),
  };
}
