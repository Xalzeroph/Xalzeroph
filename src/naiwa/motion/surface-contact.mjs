/** Map the shared habitat rail and its side approaches to the native tide. */
export function heroSurfaceContact(svg, duration, floor, height) {
  const contour = svg.match(/<path data-hero-contact="true" d="([^"]+)"[^>]*><animate data-hero-wave="true"[^>]* values="([^"]+)"[^>]* dur="([^"]+)s"/);
  if (!contour) return null;
  const parse = path => {
    const split = path.indexOf('S'),
      numbers = value => value.match(/-?\d+(?:\.\d+)?/g).map(Number),
      first = numbers(path.slice(0, split)),
      tail = numbers(path.slice(split, path.indexOf('V'))),
      curves = [first];
    let last = first;
    for (let i = 0; i < tail.length; i += 4) {
      const [, , , , cx, cy, x, y] = last;
      // SVG S reflects the preceding cubic's final control point.
      last = [x, y, 2 * x - cx, 2 * y - cy, ...tail.slice(i, i + 4)];
      curves.push(last);
    }
    return curves;
  };
  const states = contour[2].split(';').map(parse),
    base = parse(contour[1]),
    total = Math.round(duration * 1e6) / 1e6,
    period = total / Math.max(1, Math.round(total / Number(contour[3]))),
    step = period / (states.length - 1);
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t;
    return u * u * (u * a + 3 * t * b) + t * t * (3 * u * c + t * d);
  };
  const derivative = (a, b, c, d, t) => {
    const u = 1 - t;
    return 3 * (u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c));
  };
  const geometry = x => {
    const found = base.findIndex(curve => x <= curve[6]),
      i = found < 0 ? base.length - 1 : found,
      [a, , b, , c, , d] = base[i];
    let t = Math.max(0, Math.min(1, (x - a) / (d - a)));
    for (let j = 0; j < 5; j++) {
      t = Math.max(0, Math.min(1, t - (cubic(a, b, c, d, t) - x) / derivative(a, b, c, d, t)));
    }
    return [i, t, derivative(a, b, c, d, t)];
  };
  const evaluate = (curve, t, dx) => {
    const [, a, , b, , c, , d] = curve;
    return [cubic(a, b, c, d, t), derivative(a, b, c, d, t) / dx];
  };
  const sample = (p, time, still = false, local = geometry(p.x)) => {
    const [i, t, dx] = local;
    let y, slope;
    if (still) [y, slope] = evaluate(base[i], t, dx);
    else {
      const q = ((time % period + period) % period) / step,
        index = Math.min(states.length - 2, Math.floor(q)),
        f = q - index,
        [a, da] = evaluate(states[index][i], t, dx),
        [b, db] = evaluate(states[index + 1][i], t, dx);
      y = a + f * (b - a);
      slope = da + f * (db - da);
    }
    // Piecewise-affine vertical deformation: the logical floor maps to
    // the moving contour, while both canvas boundaries and offscreen
    // portals stay fixed. Wall crawls stay vertical; corner turns blend
    // continuously into the ground tangent.
    const weight = Math.max(0, Math.min(1, p.y <= floor
      ? p.y / floor : (height - p.y) / (height - floor)));
    const ground = Math.max(0, 1 - Math.abs(p.angle) / 90);
    return { ...p, y: p.y + weight * (y - floor),
      angle: p.angle + weight * ground * Math.atan(slope) * 180 / Math.PI };
  };
  const project = (segments, phase) => {
    const shift = Math.round(phase * 1e6) / 1e6;
    const result = [];
    for (const segment of segments) {
      const { from, to, at, duration: span } = segment;
      const end = at + span;
      // Entirely offscreen segments do not depend on the tide.
      if ((from.y <= 0 && to.y <= 0) || (from.y >= height && to.y >= height)) {
        result.push(segment);
        continue;
      }
      const local = from.x === to.x ? geometry(from.x) : undefined;
      const poseAt = time => {
        const f = (time - at) / span;
        return sample({ ...from, x: from.x + (to.x - from.x) * f,
          y: from.y + (to.y - from.y) * f,
          angle: from.angle + (to.angle - from.angle) * f }, time - shift, false, local);
      };
      const emit = (a, p, b, q) => result.push({ ...segment, at: a, duration: b - a,
        from: { ...p, face: from.face }, to: { ...q, face: b === end ? to.face : from.face } });
      const refine = (a, p, b, q) => {
        const m = (a + b) / 2, v = poseAt(m);
        // Inspect both quarter points as well as the midpoint: an
        // inflection can hide interpolation error at the midpoint alone.
        const deviates = (pose, f) =>
          Math.abs(pose.y - (p.y + (q.y - p.y) * f)) > .06 ||
          Math.abs(pose.angle - (p.angle + (q.angle - p.angle) * f)) > .08;
        if (deviates(v, .5) || deviates(poseAt((a + m) / 2), .25) ||
            deviates(poseAt((m + b) / 2), .75)) {
          refine(a, p, m, v);
          refine(m, v, b, q);
        } else emit(a, p, b, q);
      };
      let a = at, p = poseAt(a);
      // Split at wave keyframes and at the three spatial deformation
      // boundaries. Merge the two ordered streams without a dense grid.
      const dy = to.y - from.y;
      const boundaries = dy === 0 ? [] : [0, floor, height]
        .map(y => at + span * (y - from.y) / dy)
        .filter(t => t > at + 1e-8 && t < end - 1e-8).sort((a, b) => a - b);
      let j = 0, k = Math.floor((at - shift) / step) + 1;
      while (a < end - 1e-8) {
        const wave = shift + k * step, boundary = boundaries[j] ?? Infinity;
        const b = Math.min(end, wave, boundary);
        if (wave <= b + 1e-8) k++;
        if (boundary <= b + 1e-8) j++;
        if (b <= a + 1e-8) continue;
        const q = poseAt(b);
        refine(a, p, b, q);
        a = b;
        p = q;
      }
    }
    return result;
  };
  return {
    signature: [floor, height, ...contour.slice(1)].join(';'),
    sample,
    project,
    synchronize: source => source.replace(/<animate data-hero-wave="true"[^>]*\/>/g,
      tag => tag.replace(/\bdur="[^"]+"/, 'dur="' + period + 's"')),
  };
}
