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
  v.clip === 'prone_stir' ||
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
  const radius = Math.max(...clip.contactHull.map(([x, y]) => Math.hypot(x, y)));
  // The interpolation error of a rotating point is bounded by half a source texel.
  const step = Math.sqrt(4 / (clip.rasterScale * radius)) / rad;
  const count = Math.max(1, Math.ceil(Math.abs(to.angle - from.angle) / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const u = i / count, angle = from.angle + (to.angle - from.angle) * u;
    const [x, y] = i === 0 ? a : i === count ? b : project(
      [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], planes(angle), angle,
    );
    return { x, y, angle, face: i === count ? to.face : from.face };
  });
}

// Exact axis-aligned envelope of a rotating registered rectangle.
export function sweptBox(bounds, from, to) {
  const [l,u,r,d]=bounds;
  const lo=Math.min(from,to)*Math.PI/180, hi=Math.max(from,to)*Math.PI/180;
  const result=[Infinity,Infinity,-Infinity,-Infinity];
  const include=(x,y)=>{result[0]=Math.min(result[0],x);result[1]=Math.min(result[1],y);result[2]=Math.max(result[2],x);result[3]=Math.max(result[3],y)};
  const c0=Math.cos(lo),s0=Math.sin(lo),c1=Math.cos(hi),s1=Math.sin(hi);
  for (const [x,y] of [[l,u],[l,d],[r,u],[r,d]]) {
    include(x*c0-y*s0,x*s0+y*c0);
    if (hi===lo) continue;
    include(x*c1-y*s1,x*s1+y*c1);
    const radius=Math.hypot(x,y), phase=Math.atan2(y,x), q=Math.PI/2;
    for(let k=Math.ceil((lo+phase)/q);k<=Math.floor((hi+phase)/q);k++){
      const n=((k%4)+4)%4;
      include(n===0?radius:n===2?-radius:0,n===1?radius:n===3?-radius:0);
    }
  }
  return result;
}
