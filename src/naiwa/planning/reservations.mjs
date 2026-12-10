import { clipBounds, sweptBox, visualFacing } from '../motion/geometry.mjs';
import { pairIdentity } from '../behavior/memory.mjs';

// Periodic continuous-time reservation search. Independent image clocks
// remain a GitHub limitation; a single SVG shares one clock for all actors.
export const EPS = 1e-7;
export const mod = (v, t) => ((v % t) + t) % t;
export const lerp = (a, b, u) => a + (b - a) * u;
const pAt = (s, t) => [
  lerp(s.x0, s.x1, (t - s.a) / (s.b - s.a)),
  lerp(s.y0, s.y1, (t - s.a) / (s.b - s.a)),
];
export function clipEnvelopes(clips, unit, socialGraph) {
  const pad = Math.ceil(unit / 10);
  const result = new Map();
  for (const resident of [false, true]) {
    const boxes = new Map(
      Object.entries(clips).map(([name, c]) => {
        const [left, top, right, bottom] = clipBounds(c);
        return [name, resident ? [left - pad, top - pad, right + pad, bottom + pad] : [
          left, top, right, bottom,
        ]];
      }),
    );
    const reserve = new Map(boxes);
    // Social replacement may insert any admissible native gesture in an
    // idle window. Reserve their union, not only the current idle frame.
    for (const [name, groups] of socialGraph) {
      const b = [...boxes.get(name)];
      for (const group of groups)
        for (const item of group.sequence) {
          const c = boxes.get(typeof item === 'string' ? item : item.clip);
          b[0] = Math.min(b[0], c[0]);
          b[1] = Math.min(b[1], c[1]);
          b[2] = Math.max(b[2], c[2]);
          b[3] = Math.max(b[3], c[3]);
        }
      reserve.set(name, b);
    }
    result.set(resident, reserve);
  }
  return result;
}
// An orientation envelope belongs to the immutable clip bounds, not to
// the candidate phase or the size of a destination surface.
const orientationEnvelopes = new WeakMap();

function orientationEnvelope(bounds, face, from, to) {
  let cache = orientationEnvelopes.get(bounds);
  if (!cache) {
    cache = new Map();
    orientationEnvelopes.set(bounds, cache);
  }
  const key = [face, Math.min(from, to), Math.max(from, to)].join('|');
  let result = cache.get(key);
  if (!result) {
    const [l, u, r, d] = bounds;
    const oriented = face < 0 ? [-r, u, -l, d] : bounds;
    result = {
      radius: Math.hypot(Math.max(-l, r), Math.max(-u, d)),
      box: sweptBox(oriented, from, to),
    };
    cache.set(key, result);
  }
  return result;
}

export function reservations(route, phase, total, policy) {
  const result = new Map();
  for (const s of route.plan) {
    const items = [];
    const add = (v, a, b, p, q, stationary) => {
      if (b - a < EPS) return;
      const start = mod(a - phase, total),
        dt = b - a;
      // A tide deforms the common rail for residents and visitors alike.
      // Reuse the existing padded contact envelope for every tide actor.
      const raw = policy.envelopes.get(Boolean(route.role) || s.geometry.tide === true).get(v.clip),
        scale = s.size / policy.unit,
        face = visualFacing(v);
      const envelope = orientationEnvelope(raw, face, p.angle, q.angle);
      const r = envelope.radius * scale;
      const box = envelope.box.map((x) => x * scale);
      const part = (lo, hi, u, w) =>
        items.push({
          a: lo,
          b: hi,
          x0: lerp(p.x, q.x, u),
          y0: lerp(p.y, q.y, u),
          x1: lerp(p.x, q.x, w),
          y1: lerp(p.y, q.y, w),
          r,
          box,
          size: s.size,
          w: s.w,
          h: s.h,
          stationary,
          face: p.face,
          clip: v.clip,
          segment: v,
        });
      if (start + dt <= total + EPS) part(start, Math.min(total, start + dt), 0, 1);
      else {
        const cut = (total - start) / dt;
        part(start, total, 0, cut);
        part(0, start + dt - total, cut, 1);
      }
    };
    for (const v of s.segments) {
      const still = v.from.x === v.to.x && v.from.y === v.to.y;
      add(
        v,
        v.at,
        v.at + v.duration,
        v.from,
        v.to,
        still && v.from.angle === 0 && v.to.angle === 0 && v.from.face === v.to.face,
      );
      // Reserve the neighboring blend margins as well, when the whole actor is visible.
      // Within a contiguous visit the adjacent segments already reserve this space.
    }
    for (const item of items) item.visible = visibleSpan(item);
    items.sort((a, b) => a.a - b.a);
    result.set(s.name, items);
  }
  return result;
}
// Intersect the swept body with the visible surface using a slab test.
// Off-screen turnarounds do not count as gatherings.
export function visibleSpan(v, center = false) {
  let lo = 0,
    hi = 1;
  const box = center ? [0, 0, 0, 0] : v.box;
  for (const [a, b, min, upper] of [
    [v.x0, v.x1, -box[2], v.w - box[0]],
    [v.y0, v.y1, -box[3], v.h - box[1]],
  ]) {
    const d = b - a;
    if (Math.abs(d) < EPS) {
      if (a < min || a > upper) return null;
      continue;
    }
    const p = (min - a) / d,
      q = (upper - a) / d;
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
    if (hi <= lo) return null;
  }
  return [lerp(v.a, v.b, lo), lerp(v.a, v.b, hi)];
}
const limits = (a, b) => [
  b.box[0] - a.box[2] + EPS,
  b.box[1] - a.box[3] + EPS,
  b.box[2] - a.box[0] - EPS,
  b.box[3] - a.box[1] - EPS,
];
function collision(a, b, lo, hi) {
  const p = pAt(a, lo),
    q = pAt(b, lo),
    P = pAt(a, hi),
    Q = pAt(b, hi),
    box = limits(a, b);
  let from = 0,
    to = 1;
  for (let k = 0; k < 2; k++) {
    const x = p[k] - q[k],
      dx = P[k] - Q[k] - x;
    if (Math.abs(dx) < EPS) {
      if (x < box[k] || x > box[k + 2]) return false;
      continue;
    }
    const u = (box[k] - x) / dx,
      v = (box[k + 2] - x) / dx;
    from = Math.max(from, Math.min(u, v));
    to = Math.min(to, Math.max(u, v));
    if (to < from) return false;
  }
  return true;
}
// The same contact relation drives the phase energy and realized encounters.
export function contact(a, b, policy) {
  if (!a.stationary || !b.stationary) return null;
  const dx = b.x0 - a.x0;
  if (dx * a.face <= 0 || -dx * b.face <= 0) return null;
  const d = Math.hypot(dx, b.y0 - a.y0);
  const limit = (a.box[2] - a.box[0] + b.box[2] - b.box[0]) / 2;
  const reach = limit + (policy.socialReach * (a.size + b.size)) / 2;
  if (d >= reach) return null;
  return {
    d,
    weight: Math.max(0, Math.min(1, 1 - (d - limit) / (reach - limit))),
    exchange: policy.idle.has(a.clip) && policy.idle.has(b.clip),
  };
}
// A following pair shares a horizontal rail, direction and visible time.
// The gap is measured between the oriented body envelopes, not centers alone.
function followingRanges(a, b, policy) {
  const da = a.x1 - a.x0, db = b.x1 - b.x0;
  if (a.clip !== 'crawl' || b.clip !== 'crawl' || da * db <= 0 ||
      Math.abs(da) <= EPS || Math.abs(db) <= EPS ||
      Math.abs(a.y1 - a.y0) > EPS || Math.abs(b.y1 - b.y0) > EPS ||
      Math.abs(a.y0 - b.y0) > EPS || !a.visible || !b.visible) return [];
  const reach = policy.socialReach * (a.size + b.size) / 2;
  if (!(reach > 0)) return [];
  const right = Math.max(0, a.box[2] - b.box[0]);
  const left = Math.max(0, b.box[2] - a.box[0]);
  return [
    { lo: right, hi: right + reach, leader: da > 0 ? 1 : 0 },
    { lo: -left - reach, hi: -left, leader: da > 0 ? 0 : 1 },
  ];
}

function followingWindows(a, b, from, to, policy) {
  const x = pAt(b, from)[0] - pAt(a, from)[0];
  const dx = pAt(b, to)[0] - pAt(a, to)[0] - x;
  const windows = [];
  for (const range of followingRanges(a, b, policy)) {
    let lo = 0, hi = 1;
    if (Math.abs(dx) <= EPS) {
      if (x < range.lo || x > range.hi) continue;
    } else {
      const u = (range.lo - x) / dx, v = (range.hi - x) / dx;
      lo = Math.max(lo, Math.min(u, v));
      hi = Math.min(hi, Math.max(u, v));
    }
    if (hi > lo) windows.push({
      lo: lerp(from, to, lo), hi: lerp(from, to, hi), leader: range.leader,
    });
  }
  return windows;
}

// Clip the visible time-pair rectangle by the relative spatial gap.
// Slicing its projection at phase=tA-tB gives exact following seconds.
export function followingCells(a, b, policy) {
  const cells = [];
  for (const range of followingRanges(a, b, policy)) {
    let polygon = [
      [a.visible[0], b.visible[0]], [a.visible[1], b.visible[0]],
      [a.visible[1], b.visible[1]], [a.visible[0], b.visible[1]],
    ];
    const gap = ([u, v]) => pAt(b, v)[0] - pAt(a, u)[0];
    for (const [bound, sign] of [[range.lo, 1], [range.hi, -1]]) {
      const next = [];
      for (let i = 0; i < polygon.length; i++) {
        const u = polygon[i], v = polygon[(i + 1) % polygon.length];
        const d = sign * (gap(u) - bound), e = sign * (gap(v) - bound);
        if (d >= 0) next.push(u);
        if ((d >= 0) !== (e >= 0)) {
          const t = d / (d - e);
          next.push([lerp(u[0], v[0], t), lerp(u[1], v[1], t)]);
        }
      }
      polygon = next;
      if (!polygon.length) break;
    }
    if (polygon.length < 3) continue;
    const projected = polygon.map(([u, v]) => [u - v, v]);
    const cuts = [...new Set(projected.map(([x]) => x))].sort((x, y) => x - y);
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1], hi = cuts[i];
      if (hi - lo <= EPS) continue;
      const mid = (lo + hi) / 2, edges = [];
      for (let j = 0; j < projected.length; j++) {
        const u = projected[j], v = projected[(j + 1) % projected.length];
        if (mid <= Math.min(u[0], v[0]) || mid >= Math.max(u[0], v[0])) continue;
        const at = (x) => lerp(u[1], v[1], (x - u[0]) / (v[0] - u[0]));
        edges.push([at(lo), at(hi)]);
      }
      if (edges.length !== 2) continue;
      cells.push([lo, hi, Math.abs(edges[0][0] - edges[1][0]),
        Math.abs(edges[0][1] - edges[1][1])]);
    }
  }
  return cells;
}

export const socialFactor = (name, policy) =>
  Math.exp(
    (policy.surfaceActivity.get(name) ?? policy.activity.rank) -
      0.5 +
      (policy.surfaceSocial.get(name) ?? 0.5) -
      0.5,
  );
export const pairFactor = (a, b, policy) =>
  Math.exp((policy.dispositions.get(a)?.social ?? 0) + (policy.dispositions.get(b)?.social ?? 0)) *
  (1 + (policy.familiarity.get(pairIdentity(a, b)) ?? 0));
export const exchangeLengths = (a, b, policy) => {
  const A = policy.minGesture.get(a.clip) ?? Infinity,
    B = policy.minGesture.get(b.clip) ?? Infinity;
  return [Math.min(A, B), A + B];
};
export function compare(A, B, policy, relationship = 1, collectEncounters = true) {
  let social = 0,
    exchange = 0,
    shared = 0, following = 0, contactSeconds = 0, followingSeconds = 0;
  const encounters = collectEncounters ? [] : null;
  const journeys = collectEncounters ? [] : null;
  for (const [surface, as] of A) {
    const bs = B.get(surface);
    if (!bs) continue;
    const factor = socialFactor(surface, policy) * relationship;
    let i = 0,
      j = 0;
    while (i < as.length && j < bs.length) {
      const a = as[i],
        b = bs[j],
        lo = Math.max(a.a, b.a),
        hi = Math.min(a.b, b.b);
      if (hi > lo + EPS) {
        if (collision(a, b, lo, hi)) return null;
        if (a.visible && b.visible) {
          const from = Math.max(lo, a.visible[0], b.visible[0]),
            to = Math.min(hi, a.visible[1], b.visible[1]);
          const overlap = Math.max(0, to - from);
          shared += overlap;
          if (overlap > 0) {
            for (const window of followingWindows(a, b, from, to, policy)) {
              const seconds = window.hi - window.lo;
              followingSeconds += seconds;
              following += seconds * factor;
              if (collectEncounters) {
                const previous = journeys.at(-1);
                if (previous?.surface === surface && previous.leader === window.leader &&
                    Math.abs(previous.hi - window.lo) <= EPS) previous.hi = window.hi;
                else journeys.push({ ...window, surface });
              }
            }
            const c = contact(a, b, policy);
            if (c) {
              contactSeconds += overlap;
              social += overlap * c.weight * factor;
              if (c.exchange)
                exchange +=
                  exchangeLengths(a, b, policy).reduce((n, d) => n + Math.max(0, overlap - d), 0) *
                  factor;
              if (collectEncounters && overlap >= policy.contactTime)
                encounters.push({ surface, lo: from, hi: to, a, b, d: c.d });
            }
          }
        }
      }
      if (a.b < b.b - EPS) i++;
      else if (b.b < a.b - EPS) j++;
      else {
        i++;
        j++;
      }
    }
  }
  return { social, exchange, shared, following, contactSeconds, followingSeconds, encounters, journeys };
}
// Clip the two-segment time square by the four relative AABB inequalities.
// The extrema of its phase projection are attained at polygon vertices.
export function unsafePhase(a, b) {
  const u = [a.x1 - a.x0, a.y1 - a.y0],
    v = [b.x0 - b.x1, b.y0 - b.y1],
    p = [a.x0 - b.x0, a.y0 - b.y0],
    box = limits(a, b);
  let polygon = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (let k = 0; k < 2; k++)
    for (const sign of [1, -1]) {
      const bound = sign === 1 ? box[k + 2] : -box[k],
        next = [];
      const distance = ([x, y]) => bound - sign * (p[k] + u[k] * x + v[k] * y);
      for (let i = 0; i < polygon.length; i++) {
        const A = polygon[i],
          B = polygon[(i + 1) % polygon.length],
          da = distance(A),
          db = distance(B);
        if (da >= 0) next.push(A);
        if (da >= 0 !== db >= 0) {
          const t = da / (da - db);
          next.push([lerp(A[0], B[0], t), lerp(A[1], B[1], t)]);
        }
      }
      polygon = next;
      if (!polygon.length) return null;
    }
  const values = polygon.map(([x, y]) => a.a - b.a + (a.b - a.a) * x - (b.b - b.a) * y);
  return [Math.min(...values), Math.max(...values)];
}
