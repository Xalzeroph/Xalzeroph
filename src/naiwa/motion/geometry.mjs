// Native atlas windows are a layout ruler; registered occupied bounds are
// the physical body. Both are expressed in the same logical coordinate unit.
export const atlasBounds = (c) => [c.x, c.y, c.x + c.w, c.y + c.h];
export const clipBounds = (c) => c.contactBounds;

export function bodyEnvelope(clips, unit, bounds = clipBounds) {
  let halfWidth = 0,
    height = 0,
    bottom = 0,
    radius = 0;
  for (const c of Object.values(clips)) {
    const [left, top, right, base] = bounds(c);
    const width = Math.max(-left, right);
    halfWidth = Math.max(halfWidth, width);
    height = Math.max(height, -top);
    bottom = Math.max(bottom, base);
    radius = Math.max(radius, Math.hypot(width, Math.max(-top, base)));
  }
  return { halfWidth, height, bottom, radius: radius / unit };
}

// Frontal clips retain their native orientation.
export const visualFacing = (v) =>
  v.clip === 'crawl' ||
  v.clip === 'crawl_up' ||
  v.clip === 'rest_prone' ||
  v.clip === 'rise_from_rest'
    ? v.from.face
    : v.clip === 'crawl_down' || v.clip === 'lie_down'
      ? v.to.face
      : 1;

// Contact geometry is invariant across theme, language and candidate routes.
const cornerPaths = new WeakMap();

export function cornerPath(from, to, clip, scale) {
  let paths = cornerPaths.get(clip);
  if (!paths) {
    paths = new Map();
    cornerPaths.set(clip, paths);
  }
  const key = [from.x, from.y, from.angle, from.face, to.x, to.y, to.angle, to.face, scale].join('|');
  if (!paths.has(key)) paths.set(key, solveCorner(from, to, clip, scale));
  return paths.get(key).map((pose) => ({ ...pose }));
}

// Contact-aware turn path shared by the scheduler and SVG compiler.
function solveCorner(from, to, clip, scale) {
  const rad = Math.PI / 180;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const normal = (angle) => [-Math.sin(angle * rad), Math.cos(angle * rad)];
  const start = [from.x, from.y], end = [to.x, to.y];
  const middle = (from.angle + to.angle) / 2;
  const normals = [normal(from.angle), normal(middle), normal(to.angle)];
  const limits = [
    dot(normals[0], start),
    dot(normals[1], [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]),
    dot(normals[2], end),
  ];
  // The corner anchor is the intersection of the two moving body-support
  // rails, transferring contact to the bevel continuously when necessary.
  const support = (n, angle) => {
    const c = Math.cos(angle * rad), s = Math.sin(angle * rad),
      u = n[0] * c + n[1] * s, v = -n[0] * s + n[1] * c;
    let value = -Infinity;
    for (const [x, y] of clip.contactHull) value = Math.max(value, x * u + y * v);
    return value * scale;
  };
  const [n0, nm, n1] = normals,
    determinant = n0[0] * n1[1] - n0[1] * n1[0];
  const project = (angle, u) => {
    const a = limits[0] - support(n0, angle),
      b = limits[2] - support(n1, angle),
      p = [(a * n1[1] - b * n0[1]) / determinant,
        (b * n0[0] - a * n1[0]) / determinant];
    const excess = Math.max(0, dot(nm, p) - limits[1] + support(nm, angle));
    const v = u * u * (3 - 2 * u),
      direction = [(1 - v) * n1[0] + v * n0[0], (1 - v) * n1[1] + v * n0[1]],
      shift = excess / dot(nm, direction);
    return [p[0] - shift * direction[0], p[1] - shift * direction[1]];
  };
  const radius = Math.max(...clip.contactHull.map(([x, y]) => Math.hypot(x, y)));
  // The interpolation error of a rotating point is bounded by half a source texel.
  const step = Math.sqrt(4 / (clip.rasterScale * radius)) / rad;
  const count = Math.max(1, Math.ceil(Math.abs(to.angle - from.angle) / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const u = i / count, angle = from.angle + (to.angle - from.angle) * u;
    const [x, y] = project(angle, u);
    return { x, y, angle, face: i === count ? to.face : from.face };
  });
}

// Exact axis-aligned envelope of a rotating registered rectangle.
export function sweptBox(bounds, from, to) {
  const [left, top, right, bottom] = bounds;
  const radians = Math.PI / 180;
  const lo = Math.min(from, to) * radians;
  const hi = Math.max(from, to) * radians;
  if (hi - lo >= 2 * Math.PI) {
    const radius = Math.hypot(Math.max(-left, right), Math.max(-top, bottom));
    return [-radius, -radius, radius, radius];
  }

  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const include = (x, y) => {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  };
  const cosStart = Math.cos(lo), sinStart = Math.sin(lo);
  const cosEnd = Math.cos(hi), sinEnd = Math.sin(hi);
  const quarter = Math.PI / 2;
  for (const [x, y] of [
    [left, top], [left, bottom], [right, top], [right, bottom],
  ]) {
    include(x * cosStart - y * sinStart, x * sinStart + y * cosStart);
    if (hi === lo) continue;
    include(x * cosEnd - y * sinEnd, x * sinEnd + y * cosEnd);
    const radius = Math.hypot(x, y);
    const phase = Math.atan2(y, x);
    for (let k = Math.ceil((lo + phase) / quarter); k <= Math.floor((hi + phase) / quarter); k++) {
      const direction = ((k % 4) + 4) % 4;
      include(
        direction === 0 ? radius : direction === 2 ? -radius : 0,
        direction === 1 ? radius : direction === 3 ? -radius : 0,
      );
    }
  }
  return box;
}

// Rotating calipers on the convex native contact hull: maximum width over
// all orientations, in O(h) time and O(1) extra space.
export function convexDiameter(hull) {
  const n = hull.length;
  if (n < 2) return 0;
  const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  if (n === 2) return Math.sqrt(dist2(hull[0], hull[1]));
  let j = 1, diameter = 0;
  for (let i = 0; i < n; i++) {
    const a = hull[i], b = hull[(i + 1) % n];
    const area = p => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    while (area(hull[(j + 1) % n]) > area(hull[j])) j = (j + 1) % n;
    diameter = Math.max(diameter, dist2(a, hull[j]), dist2(b, hull[j]));
    const k = (j + 1) % n;
    if (area(hull[k]) === area(hull[j]))
      diameter = Math.max(diameter, dist2(a, hull[k]), dist2(b, hull[k]));
  }
  return Math.sqrt(diameter);
}
