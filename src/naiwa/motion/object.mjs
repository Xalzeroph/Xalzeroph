import { visualFacing } from './geometry.mjs';
import { sampleMotionFootage, footageFrames } from './sampling.mjs';

// The model-space ball is shared by habitat geometry and the SVG artwork.
export const RESOURCE_UNIT = 10;
export const BALL_RADIUS = 8;

// Keep every originally feasible approach. Reserve the entire rolling
// corridor inside the assigned cell and outside both body envelopes.
export function rollingSite(site, geometry, index, count) {
  const { x, radius, perches } = site;
  const { lo, hi, halfWidth } = geometry;
  const cell = (hi - lo) / count;
  const ball = radius * BALL_RADIUS / RESOURCE_UNIT;
  const clearance = halfWidth + ball;
  const railLo = lo + halfWidth, railHi = hi - halfWidth;
  const travel = Math.max(0, Math.min(
    radius,
    x - (lo + index * cell) - ball,
    lo + (index + 1) * cell - x - ball,
    ...perches.map(({ gaze }) => (gaze > 0 ? x - railLo : railHi - x) - clearance),
  ));
  const reach = clearance + travel;
  return {
    ...site, reach, travel, clearance,
    perches: perches.map(({ gaze }) => ({
      gaze, perch: Math.max(railLo, Math.min(railHi, x - gaze * reach)),
    })),
  };
}

// A transfer needs two distinct actors, opposed approach directions and
// a receiving gesture no later than the shorter native interaction time.
// The circular chain gives the ball one persistent position, not one
// independent animation per actor.
// Exact horizontal projection of the Minkowski sum of a translating
// rectangle and a disk. At a fixed ball-center height, the two extrema
// are attained at slab endpoints or stationary points of the circular cap.
export function diskSweep(span, lo, hi, centerY, radius) {
  const dt = span.b - span.a;
  if (!(dt > 0) || hi <= lo || !(radius > 0)) return null;
  const a = (lo - span.a) / dt, b = (hi - span.a) / dt;
  const vx = span.x1 - span.x0, vy = span.y1 - span.y0;
  const [left, top, right, bottom] = span.box;
  let lower = Infinity, upper = -Infinity;
  const include = (u) => {
    const x = span.x0 + vx * u, y = span.y0 + vy * u;
    const d = Math.max(y + top - centerY, centerY - y - bottom, 0);
    if (d > radius + Number.EPSILON * Math.max(1, Math.abs(centerY), radius) * 8) return;
    const cap = Math.sqrt(Math.max(0, (radius - d) * (radius + d)));
    lower = Math.min(lower, x + left - cap);
    upper = Math.max(upper, x + right + cap);
  };
  if (vy === 0) {
    include(a); include(b);
  } else {
    const cuts = [a, b];
    for (const y of [centerY - bottom - radius, centerY - bottom,
      centerY - top, centerY - top + radius]) {
      const u = (y - span.y0) / vy;
      if (u > a && u < b) cuts.push(u);
    }
    cuts.sort((x, y) => x - y);
    for (const u of cuts) include(u);
    // In either rounded cap d(u)=d0+k*u. For x(u) +/- sqrt(R^2-d^2),
    // the derivative vanishes at d=R*|vx|/hypot(vx,k).
    const d = radius * Math.abs(vx) / Math.hypot(vx, vy);
    for (const y of [centerY - bottom - d, centerY - top + d]) {
      const u = (y - span.y0) / vy;
      if (u > a && u < b) include(u);
    }
  }
  return lower <= upper ? [lower, upper] : null;
}

function constrainRolling(range, span, lo, hi, resource) {
  const radius = resource.radius * BALL_RADIUS / RESOURCE_UNIT;
  const occupied = diskSweep(span, lo, hi, resource.y - radius, radius);
  if (!occupied) return;
  const left = occupied[0] - resource.x, right = occupied[1] - resource.x;
  if (right <= 0) range.left = Math.min(range.left, -right);
  else if (left >= 0) range.right = Math.min(range.right, left);
  else range.left = range.right = 0;
}

// Sweep each member's ordered reservations over disjoint event and wait
// windows, including the single translated copy at the periodic seam.
export function rollingWindows(events, duration, resource, reservations) {
  const windows = [];
  for (let i = 0; i < events.length; i++) {
    const event = events[i], next = events[(i + 1) % events.length];
    const action = { lo: event.at, hi: event.end, left: resource.travel, right: resource.travel };
    if (event.direction > 0) action.left = Math.min(action.left, event.clearance);
    if (event.direction < 0) action.right = Math.min(action.right, event.clearance);
    windows.push(action, {
      lo: event.end, hi: next.at + (i + 1 === events.length ? duration : 0),
      left: resource.travel, right: resource.travel,
    });
  }
  for (const spans of reservations) {
    let i = 0;
    for (const offset of [0, duration])
      for (const span of spans) {
        const a = span.a + offset, b = span.b + offset;
        while (i < windows.length && windows[i].hi <= a) i++;
        for (let j = i; j < windows.length && windows[j].lo < b; j++) {
          const w = windows[j];
          if (w.hi <= w.lo) continue;
          constrainRolling(w, { ...span, a, b }, Math.max(a, w.lo), Math.min(b, w.hi), resource);
        }
      }
  }
  return windows;
}

export function connectBallTurns(events, duration, resource, reservations) {
  const n = events.length;
  const windows = rollingWindows(events, duration, resource, reservations);
  const extent = (w, direction) => direction > 0 ? w.right : direction < 0 ? w.left : 0;
  const links = events.map((event, i) => {
    const j = (i + 1) % n, next = events[j];
    const gap = windows[i * 2 + 1];
    const wait = gap.hi - gap.lo;
    if (n < 2 || event.actor === next.actor || !event.direction ||
        next.direction !== -event.direction || wait < -1e-7 ||
        wait > Math.min(event.end - event.at, next.end - next.at)) return 0;
    return event.direction * Math.min(
      extent(windows[i * 2], event.direction), extent(gap, event.direction),
      extent(windows[j * 2], event.direction),
    );
  });
  return events.map((event, i) => ({
    ...event,
    ballFrom: links[(i + n - 1) % n],
    ballTo: links[i],
    ballPeak: event.direction * extent(windows[i * 2], event.direction),
    passTo: links[i] ? events[(i + 1) % n].actor : null,
  }));
}

// Find the strongest outward silhouette excursion on the exact displayed
// native frame clock. This is a registered image-space reach observation,
// not an inferred articulated hand or a synthetic skeleton.
export function reachTiming(samples, start, end) {
  let low = Infinity, lowTime = start, best = 0, onset = start, peak = start;
  for (const [time, reach] of samples) {
    if (reach <= low) { low = reach; lowTime = time; }
    else if (reach - low > best) {
      best = reach - low; onset = lowTime; peak = time;
    }
  }
  return best > 0 && peak > onset && peak < end
    ? { onset, peak, source: 'native-silhouette', extension: best }
    : { onset: start, peak: (start + end) / 2, source: 'gesture', extension: 0 };
}

export function alignResourceTurns(events, members, manifest, motion, resource, size) {
  const actors = new Map(members.map((m) => [m.id, m]));
  return events.map((event) => {
    const member = actors.get(event.actor);
    const part = member.plan.find((s) => s.name === event.surface);
    const { runs, actions } = sampleMotionFootage(part.segments, manifest, motion);
    const local = event.localAt, end = local + event.end - event.at;
    const samples = [];
    const scale = size / manifest.unit;
    const rolling = resource.kind === 'toy';
    const radius = resource.radius * (rolling ? BALL_RADIUS / RESOURCE_UNIT : 1);
    const objectX = resource.x + (rolling ? event.ballFrom : 0), objectY = resource.y - radius;
    let closest = Infinity, contactTolerance = 0;
    let contactSeconds = 0, previousTime = local, previousContact = false;
    // Binary search the chronological sampled runs, then inspect only the
    // displayed frames of this native interaction.
    let lo = 0, hi = actions.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (actions[mid].at + actions[mid].duration <= local) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < actions.length && actions[i].at < end; i++) {
      const action = actions[i], run = runs[action.j], clip = manifest.clips[run.clip];
      const frames = manifest.frames[clip.file];
      for (const [time, frame] of footageFrames(action)) {
        if (time < local || time >= end) continue;
        if (previousContact) contactSeconds += Math.max(0, time - previousTime);
        previousTime = time;
        previousContact = false;
        const bounds = frames[frame].bounds;
        const x = run.from.x, y = run.from.y;
        const [l, top, rr, bottom] = bounds;
        const raw = visualFacing(run) < 0 ? [-rr, top - bottom, -l, 0] : [l, top - bottom, rr, 0];
        const box = raw.map((v) => v * scale);
        const dy = Math.max(y + box[1] - objectY, objectY - y - box[3], 0);
        if (dy > radius) continue;
        // The rolling object uses its exact disk; other objects use the
        // nominal site envelope, not a claimed pixel-accurate silhouette.
        const cap = rolling ? Math.sqrt(Math.max(0, (radius - dy) * (radius + dy))) : radius;
        const support = event.direction > 0 ? x + box[2] + cap : -x - box[0] + cap;
        const gap = event.direction * objectX - support;
        previousContact = gap <= scale / clip.rasterScale;
        if (gap < closest) {
          closest = gap;
          contactTolerance = scale / clip.rasterScale;
        }
        samples.push([time, support]);
      }
    }
    if (previousContact) contactSeconds += Math.max(0, end - previousTime);
    const timing = reachTiming(samples, local, end);
    const { localAt, ...rest } = event;
    return {
      ...rest,
      pushAt: event.at + timing.onset - local,
      reachAt: event.at + timing.peak - local,
      timingSource: timing.source,
      silhouetteExtension: timing.extension,
      contactGap: Number.isFinite(closest) ? Math.max(0, closest) : null,
      contactMode: closest <= contactTolerance ? (rolling ? 'registered-bounds' : 'site-envelope') : 'nearby',
      initialContactSeconds: contactSeconds,
    };
  });
}

const smooth = (u) => u * u * (3 - 2 * u);
const derivative = (u) => 6 * u * (1 - u);
const linear = [1 / 3, 1 / 3, 2 / 3, 2 / 3];

// Split the exact cubic at the playback seam. A restricted smoothstep
// remains cubic; its endpoint tangents determine its normalized spline.
function restrictedCurve(a, b, x, y, lo, hi) {
  const u = (lo - a) / (b - a), v = (hi - a) / (b - a);
  const f = smooth(u), g = smooth(v), d = g - f;
  const from = x + (y - x) * f, to = x + (y - x) * g;
  const clamp = (q) => Math.max(0, Math.min(1, q));
  const spline = x === y || d <= 0 ? linear : [
    1 / 3, clamp(derivative(u) * (v - u) / (3 * d)),
    2 / 3, clamp(1 - derivative(v) * (v - u) / (3 * d)),
  ];
  return { lo, hi, from, to, spline };
}

// Each native turn starts and ends at rest. Uninterrupted transfers
// use a single smooth trajectory; isolated play has a smooth reversal.
function periodicObjectTrack(events, duration, emit) {
  if (!events.length) return { points: [[0, 0], [duration, 0]], splines: [linear] };
  const pieces = [];
  const add = (a, b, x, y) => {
    if (!(b > a)) return;
    for (const shift of [-duration, 0]) {
      const start = a + shift, end = b + shift;
      const lo = Math.max(0, start), hi = Math.min(duration, end);
      if (hi > lo) pieces.push(restrictedCurve(start, end, x, y, lo, hi));
    }
  };
  for (const v of events) emit(v, add);
  pieces.sort((a, b) => a.lo - b.lo);
  if (!pieces.length) return { points: [[0, 0], [duration, 0]], splines: [linear] };
  const points = [[0, pieces[0].from]], splines = [];
  for (const piece of pieces) {
    const last = points.at(-1);
    if (piece.lo > last[0]) {
      points.push([piece.lo, piece.from]);
      splines.push(linear);
    }
    if (piece.hi > points.at(-1)[0]) {
      points.push([piece.hi, piece.to]);
      splines.push(piece.spline);
    }
  }
  if (points.at(-1)[0] < duration) {
    points.push([duration, points[0][1]]);
    splines.push(linear);
  }
  // The two evaluations at the periodic split differ only by floating
  // point rounding; serialize one common seam value.
  points.at(-1)[1] = points[0][1];
  return { points, splines };
}

export function ballPositionTrack(events, duration) {
  return periodicObjectTrack(events, duration, (v, add) => {
    const { at, end, ballFrom: from, ballTo: to, ballPeak: peak, pushAt, reachAt } = v;
    add(at, pushAt, from, from);
    if (from === 0 && to === 0 && peak !== 0) {
      add(pushAt, reachAt, from, peak);
      add(reachAt, end, peak, to);
    } else {
      add(pushAt, reachAt, from, to);
      add(reachAt, end, to, to);
    }
  });
}

export function resourceResponseTrack(events, duration) {
  return periodicObjectTrack(events, duration, ({ at, end, pushAt, reachAt, direction }, add) => {
    const peak = direction || 1;
    add(at, pushAt, 0, 0);
    add(pushAt, reachAt, 0, peak);
    add(reachAt, end, peak, 0);
  });
}
