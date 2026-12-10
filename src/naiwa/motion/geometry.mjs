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
  const planes = (angle) => {
    const c = Math.cos(angle * rad), s = Math.sin(angle * rad);
    return normals.map(([x, y], i) => {
      const u = x * c + y * s, v = -x * s + y * c;
      let support = -Infinity;
      for (const [a, b] of clip.contactHull) support = Math.max(support, a * u + b * v);
      return [x, y, limits[i] - support * scale];
    });
  };
  // At a rail transition, maintain contact with that rail and slide tangentially.
  const onRail = (point, ps, i) => {
    const [x, y, bound] = ps[i], d = bound - x * point[0] - y * point[1];
    const q = [point[0] + d * x, point[1] + d * y], t = [-y, x];
    let lo = -Infinity, hi = Infinity;
    for (let j = 0; j < ps.length; j++) {
      if (j === i) continue;
      const [a, b, h] = ps[j], v = a * t[0] + b * t[1];
      if (Math.abs(v) <= 1e-12) continue;
      const k = (h - a * q[0] - b * q[1]) / v;
      if (v > 0) hi = Math.min(hi, k);
      else lo = Math.max(lo, k);
    }
    const k = Math.max(lo, Math.min(hi, 0));
    return [q[0] + k * t[0], q[1] + k * t[1]];
  };
  const a = onRail(start, planes(from.angle), 0);
  const b = onRail(end, planes(to.angle), 2);
  const project = (point, ps, angle) => {
    let best, distance = Infinity;
    const consider = (q) => {
      if (ps.some(([x, y, h]) => x * q[0] + y * q[1] > h + 1e-8)) return;
      const d = (q[0] - point[0]) ** 2 + (q[1] - point[1]) ** 2;
      if (d < distance) { best = q; distance = d; }
    };
    consider(point);
    for (let i = 0; i < ps.length; i++) {
      const [x, y, h] = ps[i], d = h - x * point[0] - y * point[1];
      consider([point[0] + d * x, point[1] + d * y]);
      for (let j = i + 1; j < ps.length; j++) {
        const [u, v, k] = ps[j], determinant = x * v - y * u;
        if (Math.abs(determinant) > 1e-12)
          consider([(h * v - y * k) / determinant, (x * k - h * u) / determinant]);
      }
    }
    // Move toward the local support normal until at least one rail is touched.
    const down = normal(angle);
    let reach = Infinity;
    for (const [x, y, h] of ps) {
      const speed = x * down[0] + y * down[1];
      if (speed > 1e-12) reach = Math.min(reach, (h - x * best[0] - y * best[1]) / speed);
    }
    reach = Math.max(0, reach);
    return [best[0] + reach * down[0], best[1] + reach * down[1]];
  };
  // The tangent intersection is the control point of a quadratic
  // approach: straight rails enter and leave with the matching tangent.
  // Project that continuous reference into the same contact constraints.
  const [nx, ny] = normals[0], [mx, my] = normals[2],
    det = nx * my - ny * mx,
    A = dot(normals[0], a), B = dot(normals[2], b);
  const control = Math.abs(det) > 1e-12
    ? [(A * my - ny * B) / det, (nx * B - A * mx) / det]
    : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const radius = Math.max(...clip.contactHull.map(([x, y]) => Math.hypot(x, y)));
  // The interpolation error of a rotating point is bounded by half a source texel.
  const step = Math.sqrt(4 / (clip.rasterScale * radius)) / rad;
  const count = Math.max(1, Math.ceil(Math.abs(to.angle - from.angle) / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const u = i / count, angle = from.angle + (to.angle - from.angle) * u;
    const [x, y] = i === 0 ? a : i === count ? b : project(
      [0, 1].map(k => (1 - u) ** 2 * a[k] + 2 * u * (1 - u) * control[k] + u * u * b[k]),
      planes(angle), angle,
    );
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
