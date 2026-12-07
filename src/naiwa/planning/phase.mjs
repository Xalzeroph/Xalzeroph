import {
  EPS,
  mod,
  reservations,
  visibleSpan,
  socialFactor,
  pairFactor,
  contact,
  exchangeLengths,
  followingCells,
  unsafePhase,
} from './reservations.mjs';
import { visibleFamilies, visibleModes } from '../behavior/synchrony.mjs';

export function feasiblePhaseCells(route, members, total, policy, indices, repulsion) {
  const own = reservations(route, 0, total, policy),
    forbidden = [],
    events = new Set([0, total]);
  // A periodic overlap of two time intervals is a piecewise-affine
  // trapezoid. Accumulate its slope jumps once, instead of reconstructing
  // all shifted reservations at every candidate phase.
  const slopes = new Map(), jumps = new Map(),
    centerEvents = new Map();
  let value = 0,
    slope = 0;
  const event = (map, t, v) => {
    if (!map.has(t)) map.set(t, []);
    map.get(t).push(v);
  };
  const overlap = (a, b, weight) => {
    if (!weight) return;
    value += weight * Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
    for (const [x, sign] of [
      [a[0] - b[1], 1],
      [a[1] - b[1], -1],
      [a[0] - b[0], -1],
      [a[1] - b[0], 1],
    ]) {
      const d = weight * sign,
        t = mod(x, total);
      if (t > 0) slopes.set(t, (slopes.get(t) || 0) + d);
      // Right-hand derivative at the origin, including the periodic copy.
      if (x <= 0) slope += d;
      if (x === -total) slope += d;
    }
  };
  // A clipped convex time-pair polygon yields affine pieces. Unlike a
  // full interval overlap, a piece can have a jump at a spatial boundary.
  const piece = (lo, hi, left, right, weight) => {
    const derivative = weight * (right - left) / (hi - lo);
    for (const shift of [-total, 0, total]) {
      const from = lo + shift, to = hi + shift;
      const a = Math.max(0, from), b = Math.min(total, to);
      if (b - a <= EPS) continue;
      const y = (t) => left * weight + (t - from) * derivative;
      if (a === 0) { value += y(0); slope += derivative; }
      else {
        jumps.set(a, (jumps.get(a) ?? 0) + y(a));
        slopes.set(a, (slopes.get(a) ?? 0) + derivative);
      }
      if (b < total) {
        jumps.set(b, (jumps.get(b) ?? 0) - y(b));
        slopes.set(b, (slopes.get(b) ?? 0) - derivative);
      }
    }
  };
  let rank = 0;
  const addInterval = (lo, hi) => {
    const span = hi - lo;
    if (span >= total) {
      forbidden.push([0, total]);
      return;
    }
    if (span <= EPS) return;
    const a = mod(lo, total),
      b = a + span;
    if (b <= total) forbidden.push([a, b]);
    else forbidden.push([a, total], [0, b - total]);
  };
  for (const [name, as] of own) {
    const surfaceFactor = socialFactor(name, policy),
      index = indices.get(name),
      prior =
        repulsion *
        (1 -
          members.reduce(
            (n, m) => n + (m.initial ? 1 / (1 + Math.abs(index - m.initial.index)) : 0),
            0,
          ));
    for (const a of as) {
      const center = visibleSpan(a, true);
      if (!center) continue;
      events.add(center[0]);
      events.add(center[1]);
      event(centerEvents, center[0], { rank, prior, delta: 1 });
      event(centerEvents, center[1], { rank, prior, delta: -1 });
    }
    rank++;
    for (const member of members) {
      const bs = member.reservations.get(name);
      if (!bs) continue;
      const factor = surfaceFactor * pairFactor(route.identity, member.identity, policy);
      for (const a of as)
        for (const b of bs) {
          // Shared visible time is piecewise linear in the phase even when
          // the spatial trajectories are disjoint.
          if (a.visible && b.visible) {
            for (const x of a.visible) for (const y of b.visible) events.add(mod(x - y, total));
            let weight = -repulsion / total;
            const c = contact(a, b, policy);
            if (c) {
              weight += (factor * c.weight) / policy.gestureDuration;
              if (c.exchange)
                for (const length of exchangeLengths(a, b, policy)) {
                  const d = length / 2,
                    A = [a.visible[0] + d, a.visible[1] - d],
                    B = [b.visible[0] + d, b.visible[1] - d];
                  if (A[1] > A[0] && B[1] > B[0]) {
                    for (const x of A) for (const y of B) events.add(mod(x - y, total));
                    overlap(A, B, factor / policy.gestureDuration);
                  }
                }
            }
            overlap(a.visible, b.visible, weight);
            for (const [lo, hi, left, right] of followingCells(a, b, policy))
              piece(lo, hi, left, right, factor / policy.gestureDuration);
          }
          // Swept AABB broad phase eliminates spatially disjoint segments.
          if (
            Math.min(a.x0, a.x1) + a.box[0] > Math.max(b.x0, b.x1) + b.box[2] ||
            Math.min(b.x0, b.x1) + b.box[0] > Math.max(a.x0, a.x1) + a.box[2] ||
            Math.min(a.y0, a.y1) + a.box[1] > Math.max(b.y0, b.y1) + b.box[3] ||
            Math.min(b.y0, b.y1) + b.box[1] > Math.max(a.y0, a.y1) + a.box[3]
          )
            continue;
          const interval = unsafePhase(a, b);
          if (interval) addInterval(...interval);
          if (a.stationary && b.stationary) {
            for (const t of [a.a - b.a, a.a - b.b, a.b - b.a, a.b - b.b])
              events.add(mod(t, total));
          }
        }
    }
  }
  // Different surfaces still share the nominal colony clock. Penalize
  // coincident native families using the same exact circular overlap
  // integral as the spatial objective; preserve every collision constraint.
  const descriptions = [visibleFamilies, visibleModes];
  const weight = -repulsion / (total * descriptions.length);
  for (const describe of descriptions) {
    const ownIntervals = describe(own, policy.repertoire);
    for (const member of members) {
      const peers = describe(member.reservations, policy.repertoire);
      for (const [key, as] of ownIntervals) {
        const bs = peers.get(key);
        if (!bs) continue;
        for (const a of as)
          for (const b of bs) overlap(a, b, weight);
      }
    }
  }
  for (const time of slopes.keys()) events.add(time);
  forbidden.sort((a, b) => a[0] - b[0]);
  const safe = [];
  let end = 0;
  for (const [a, b] of forbidden) {
    if (a > end + EPS) safe.push([end, a]);
    end = Math.max(end, b);
  }
  if (end < total - EPS) safe.push([end, total]);
  const cuts = [...events].sort((a, b) => a - b),
    result = [];
  const active = new Map();
  let position = 0,
    cursor = 0,
    prior = -repulsion;
  // The sweep visits each breakpoint once, including forbidden cells.
  // Center membership changes only at a center-visibility boundary.
  const scoreAt = (t) => {
    while (cursor < cuts.length && cuts[cursor] <= t) {
      const cut = cuts[cursor++];
      value += (cut - position) * slope;
      position = cut;
      value += jumps.get(cut) || 0;
      slope += slopes.get(cut) || 0;
      const updates = centerEvents.get(cut);
      if (updates) {
        for (const e of updates) {
          const count = (active.get(e.rank)?.count || 0) + e.delta;
          if (count > 0) active.set(e.rank, { count, prior: e.prior });
          else active.delete(e.rank);
        }
        let first = Infinity;
        prior = -repulsion;
        for (const [r, v] of active)
          if (r < first) {
            first = r;
            prior = v.prior;
          }
      }
    }
    return value + (t - position) * slope + prior;
  };
  const append = (lo, hi) => {
    const span = hi - lo;
    result.push([lo, hi, scoreAt(lo + span / 3), scoreAt(lo + (2 * span) / 3)]);
  };
  let i = 0;
  for (const [lo, hi] of safe) {
    while (i < cuts.length && cuts[i] <= lo + EPS) i++;
    let a = lo;
    while (i < cuts.length && cuts[i] < hi - EPS) {
      const b = cuts[i++];
      if (b - a > EPS) append(a, b);
      a = b;
    }
    if (hi - a > EPS) append(a, hi);
  }
  return result;
}
