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
// Intersect the swept, oriented body rectangle with the ball's vertical
// band, then restrict the connected horizontal free interval about its base.
function constrainRolling(range, span, lo, hi, resource) {
  const radius = resource.radius * BALL_RADIUS / RESOURCE_UNIT;
  const dt = span.b - span.a;
  if (!(dt > 0) || hi <= lo) return;
  let a = (lo - span.a) / dt, b = (hi - span.a) / dt;
  const bottom = resource.y, top = bottom - 2 * radius;
  const low = top - span.box[3], high = bottom - span.box[1];
  const dy = span.y1 - span.y0;
  if (dy === 0) {
    if (span.y0 < low || span.y0 > high) return;
  } else {
    const u = (low - span.y0) / dy, v = (high - span.y0) / dy;
    a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v));
    if (b < a) return;
  }
  const dx = span.x1 - span.x0;
  const x = span.x0 + dx * a, y = span.x0 + dx * b;
  const left = Math.min(x, y) + span.box[0] - radius - resource.x;
  const right = Math.max(x, y) + span.box[2] + radius - resource.x;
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

export function alignBallTurns(events, members, duration, manifest, motion) {
  const actors = new Map(members.map((m) => [m.id, m]));
  return events.map((event) => {
    const member = actors.get(event.actor);
    const part = member.plan.find((s) => s.name === event.surface);
    const { runs, actions } = sampleMotionFootage(part.segments, manifest, motion);
    const local = event.localAt, end = local + event.end - event.at;
    const samples = [];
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
      const direction = event.direction * visualFacing(run);
      for (const [time, frame] of footageFrames(action)) {
        if (time < local || time >= end) continue;
        const bounds = frames[frame].bounds;
        samples.push([time, direction > 0 ? bounds[2] : -bounds[0]]);
      }
    }
    const timing = reachTiming(samples, local, end);
    const { localAt, ...rest } = event;
    return {
      ...rest,
      pushAt: event.at + timing.onset - local,
      reachAt: event.at + timing.peak - local,
      timingSource: timing.source,
      silhouetteExtension: timing.extension,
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
export function ballPositionTrack(events, duration) {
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
  for (const v of events) {
    const { at, end, ballFrom: from, ballTo: to, ballPeak: peak, pushAt, reachAt } = v;
    add(at, pushAt, from, from);
    if (from === 0 && to === 0 && peak !== 0) {
      add(pushAt, reachAt, from, peak);
      add(reachAt, end, peak, to);
    } else {
      add(pushAt, reachAt, from, to);
      add(reachAt, end, to, to);
    }
  }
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
