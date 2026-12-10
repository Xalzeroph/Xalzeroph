/** Map the shared habitat rail and its side approaches to the native tide. */
export function heroSurfaceContact(svg, duration, floor, height, ceiling) {
  const contour = svg.match(/<path data-hero-contact="true" d="([^"]+)"[^>]*><animate data-hero-wave="true"[^>]* values="([^"]+)"[^>]* dur="([^"]+)s"/);
  if (!contour) return null;
  const upper = svg.match(/<path data-hero-ceiling-contact="true" d="([^"]+)"[^>]*><animate data-hero-wave="true"[^>]* values="([^"]+)"[^>]* dur="([^"]+)s"/);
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
    upperStates = upper[2].split(';').map(parse),
    upperBase = parse(upper[1]),
    total = Math.round(duration * 1e6) / 1e6,
    period = total / Math.max(1, Math.round(total / Number(contour[3]))),
    step = period / (states.length - 1),
    upperStep = period / (upperStates.length - 1);
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t;
    return u * u * (u * a + 3 * t * b) + t * t * (3 * u * c + t * d);
  };
  const derivative = (a, b, c, d, t) => {
    const u = 1 - t;
    return 3 * (u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c));
  };
  const geometry = (x, rail) => {
    const found = rail.findIndex(curve => x <= curve[6]),
      i = found < 0 ? rail.length - 1 : found,
      [a, , b, , c, , d] = rail[i];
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
  const locations = x => [geometry(x, base), geometry(x, upperBase)];
  const sample = (p, time, still = false, local = locations(p.x)) => {
    const q = ((time % period + period) % period) / step,
      phase = q / (states.length - 1);
    const railAt = (rail, frames, [i, t, dx]) => {
      if (still) return evaluate(rail[i], t, dx);
      const index = phase * (frames.length - 1),
        k = Math.min(frames.length - 2, Math.floor(index)),
        f = index - k,
        [a, da] = evaluate(frames[k][i], t, dx),
        [b, db] = evaluate(frames[k + 1][i], t, dx);
      return [a + f * (b - a), da + f * (db - da)];
    };
    const [lowerY, lowerSlope] = railAt(base, states, local[0]),
      [upperY, upperSlope] = railAt(upperBase, upperStates, local[1]);
    // Map the complete interior between both moving rails; outside the
    // authored bounds blend to the unchanged SVG/portal boundary.
    const u = Math.max(0, Math.min(1, (p.y - ceiling) / (floor - ceiling))),
      outer = p.y < ceiling ? Math.max(0, p.y / ceiling)
        : p.y > floor ? Math.max(0, (height - p.y) / (height - floor)) : 1,
      y = p.y + outer * ((1 - u) * (upperY - ceiling) + u * (lowerY - floor)),
      radians = p.angle * Math.PI / 180,
      x = Math.cos(radians), dy = Math.sin(radians),
      slope = outer * ((1 - u) * upperSlope + u * lowerSlope),
      tilt = Math.atan2(slope * x * x, 1 + slope * x * dy);
    return { ...p, y, angle: p.angle + tilt * 180 / Math.PI };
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
      const local = from.x === to.x ? locations(from.x) : undefined;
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
      // Split at both rails' wave keyframes and the spatial deformation
      // boundaries. Merge the two ordered streams without a dense grid.
      const dy = to.y - from.y;
      const boundaries = dy === 0 ? [] : [0, ceiling, floor, height]
        .map(y => at + span * (y - from.y) / dy)
        .filter(t => t > at + 1e-8 && t < end - 1e-8).sort((a, b) => a - b);
      let j = 0, k = Math.floor((at - shift) / step) + 1,
        l = Math.floor((at - shift) / upperStep) + 1;
      while (a < end - 1e-8) {
        const wave = shift + k * step, upperWave = shift + l * upperStep,
          boundary = boundaries[j] ?? Infinity;
        const b = Math.min(end, wave, upperWave, boundary);
        if (wave <= b + 1e-8) k++;
        if (upperWave <= b + 1e-8) l++;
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
    signature: [ceiling, floor, height, ...contour.slice(1), ...upper.slice(1)].join(';'),
    sample,
    project,
    synchronize: source => source.replace(/<animate data-hero-wave="true"[^>]*\/>/g,
      tag => tag.replace(/\bdur="[^"]+"/, 'dur="' + period + 's"')),
  };
}
