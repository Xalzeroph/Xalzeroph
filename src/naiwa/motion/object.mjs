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
export function connectBallTurns(events, duration, resource) {
  const n = events.length;
  // An actor may stop closer than its preferred perch. Intersect the
  // rolling corridor with every actual participating body's clearance.
  let left = resource.travel, right = resource.travel;
  for (const event of events) {
    if (event.direction > 0) left = Math.min(left, event.clearance);
    if (event.direction < 0) right = Math.min(right, event.clearance);
  }
  const endpoint = (direction) => direction > 0 ? right : direction < 0 ? -left : 0;
  const links = events.map((event, i) => {
    const next = events[(i + 1) % n];
    const wait = next.at + (i + 1 === n ? duration : 0) - event.end;
    return n > 1 && event.actor !== next.actor && endpoint(event.direction) !== 0 &&
      next.direction === -event.direction && wait >= -1e-7 &&
      wait <= Math.min(event.end - event.at, next.end - next.at);
  });
  return events.map((event, i) => ({
    ...event,
    ballFrom: links[(i + n - 1) % n] ? endpoint(-event.direction) : 0,
    ballTo: links[i] ? endpoint(event.direction) : 0,
    ballPeak: endpoint(event.direction),
    passTo: links[i] ? events[(i + 1) % n].actor : null,
  }));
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
    const { at, end, ballFrom: from, ballTo: to, ballPeak: peak } = v;
    if (from === 0 && to === 0 && peak !== 0) {
      const mid = (at + end) / 2;
      add(at, mid, from, peak);
      add(mid, end, peak, to);
    } else add(at, end, from, to);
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
