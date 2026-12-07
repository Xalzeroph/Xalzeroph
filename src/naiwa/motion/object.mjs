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
    ...site, reach, travel,
    perches: perches.map(({ gaze }) => ({
      gaze, perch: Math.max(railLo, Math.min(railHi, x - gaze * reach)),
    })),
  };
}

// A transfer needs two distinct actors, opposed approach directions and
// a receiving gesture no later than the shorter native interaction time.
// The circular chain gives the ball one persistent position, not one
// independent animation per actor.
export function connectBallTurns(events, duration) {
  const n = events.length;
  const links = events.map((event, i) => {
    const next = events[(i + 1) % n];
    const wait = next.at + (i + 1 === n ? duration : 0) - event.end;
    return n > 1 && event.actor !== next.actor && event.direction !== 0 &&
      next.direction === -event.direction && wait >= -1e-7 &&
      wait <= Math.min(event.end - event.at, next.end - next.at);
  });
  return events.map((event, i) => ({
    ...event,
    ballFrom: links[(i + n - 1) % n] ? -event.direction : 0,
    ballTo: links[i] ? event.direction : 0,
    passTo: links[i] ? events[(i + 1) % n].actor : null,
  }));
}

// Compile continuous piecewise-linear displacement on one circular clock.
// A free ball holds the previous endpoint until the next native gesture.
export function ballPositionTrack(events, duration) {
  if (!events.length) return [[0, 0], [duration, 0]];
  const points = [];
  let seam = events.at(-1).ballTo;
  for (const v of events) {
    const from = v.ballFrom, to = v.ballTo;
    const mid = (v.at + v.end) / 2;
    const peak = from === 0 && to === 0 ? v.direction : (from + to) / 2;
    const knots = [[v.at, from], [mid, peak], [v.end, to]];
    for (const [t, x] of knots) points.push([t > duration ? t - duration : t, x]);
    if (v.end > duration) {
      const [a, b] = duration <= mid ? [knots[0], knots[1]] : [knots[1], knots[2]];
      seam = a[1] + (b[1] - a[1]) * (duration - a[0]) / (b[0] - a[0]);
    }
  }
  points.sort((a, b) => a[0] - b[0]);
  return [[0, seam], ...points, [duration, seam]];
}
