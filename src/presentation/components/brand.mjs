import { octicon } from '../icons/render.mjs';
import { PROFILE_TYPOGRAPHY, artworkBox } from '../visual-policy.mjs';
import { labelUnits } from '../typography/measure.ts';
import {
  esc,
  msg,
  fmt,
  themes,
  domainTheme,
  serif,
  typography,
  script,
  text,
  line,
  svg,
  units,
  split,
  design,
  dot,
  rect,
  fitText,
  labelLines,
  surfaceFrame,
} from '../svg/primitives.mjs';
import { picture, centered, inlineFields, semanticItem } from '../readme/markup.mjs';
// Reuse the existing mature animated astronomical field. Select only astronomical objects
// and their definitions; the earlier identity layout is no longer a second presentation.
function topLevel(source) {
  const inner = source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>'));
  const tokens = /<(?:!--[\s\S]*?--|\/?[\w:][^>]*?)>/g;
  let level = 0,
    start = 0;
  const children = [];
  for (const m of inner.matchAll(tokens)) {
    const tag = m[0];
    if (tag.startsWith('<!--')) continue;
    if (tag.startsWith('</')) {
      level--;
      if (level === 0) children.push(inner.slice(start, m.index + tag.length));
    } else if (tag.endsWith('/>')) {
      if (level === 0) children.push(tag);
    } else {
      if (level === 0) start = m.index;
      level++;
    }
  }
  return children;
}
// The astronomical canvas keeps its original dimensions. The two edge
// extensions carry the extra material, not a rescaled starfield.
const HERO_TIDE = Object.freeze({
  padding: 38,
  upperInset: 6,
  gap: 12,
  period: 11,
  ripple: .14,
  phaseDrift: .35,
  temporalError: .075,
});
const heroAnchor = .49;
const heroDepth = (x, bottom, layer = 0) => {
  const tau = 2 * Math.PI, q = tau * x,
    phase = q + (bottom ? .8 : -.3),
    relief = layer * 1.4 * Math.sin(phase),
    slope = layer * 1.4 * tau * Math.cos(phase);
  if (bottom) {
    const a = tau * (x - heroAnchor);
    return [65 + 4 * (Math.cos(a) - 1) + 1.5 * (Math.sin(2 * a) - 2 * Math.sin(a)) + relief,
      tau * (-4 * Math.sin(a) + 3 * (Math.cos(2 * a) - Math.cos(a))) + slope];
  }
  return [56 + 4 * Math.sin(q + .6) + 2 * Math.sin(2 * q - .5) + relief,
    tau * (4 * Math.cos(q + .6) + 4 * Math.cos(2 * q - .5)) + slope];
};
const heroFoot = (w, h) => ({ x: w * heroAnchor, y: h - heroDepth(heroAnchor, true)[0] });
function heroEdge(w, h, bottom, layer) {
  // Hermite geometry on asymmetric knots; adjacent cubics share the same
  // reflected handle, including the resident's exact rest coordinate.
  const knots = [0, heroAnchor / 3, 2 * heroAnchor / 3, heroAnchor,
    heroAnchor + (1 - heroAnchor) / 3, heroAnchor + 2 * (1 - heroAnchor) / 3, 1];
  const nodes = knots.map((x, i) => {
    const [y, slope] = heroDepth(x, bottom, layer),
      handle = Math.min(x - (knots[i - 1] ?? -Infinity), (knots[i + 1] ?? Infinity) - x) / 3;
    return { point: [x, y], left: [x - handle, y - slope * handle],
      right: [x + handle, y + slope * handle] };
  });
  return nodes.slice(1).map((b, i) => [nodes[i].point, nodes[i].right, b.left, b.point]);
}
function heroWave(w, h, edge, bottom, layer) {
  const { gap, ripple, phaseDrift, temporalError } = HERO_TIDE,
    anchor = heroAnchor,
    amplitude = Math.min(w / 60, 14) * (bottom ? 1 : .9) * (1 - .12 * layer),
    tau = 2 * Math.PI,
    direction = bottom ? 1 : -1,
    spread = .28,
    drift = layer * spread * phaseDrift,
    curvatureFactor = (1 + drift) ** 2 + drift,
    offset = -gap * layer;
  const control = ([x, y], knot) => {
    const dx = x - knot,
      q = (knot - anchor) / .19,
      decay = bottom ? .55 * Math.exp(-q * q) : 0,
      envelope = 1 - decay,
      a = envelope + dx * 2 * q * decay / .19,
      b = dx * envelope * tau;
    // For every ordinate, the temporal second derivative is bounded by
    // the sum of its two harmonic amplitudes times their curvature.
    const curvature = amplitude * (
      Math.hypot(a, b) * curvatureFactor + 4 * ripple * Math.hypot(a, 2 * b)
    );
    return { x: fmt(w * x), y: y + offset, knot, a, b, curvature };
  };
  const first = control(edge[0][0], edge[0][0][0]),
    segments = edge.map(([a, b, c, d]) =>
      [control(b, a[0]), control(c, d[0]), control(d, d[0])]),
    knots = [...new Set([first, ...segments.flat()].map(p => p.knot))],
    outside = fmt(bottom ? h + amplitude + 2 * gap : -amplitude - 2 * gap);
  // Bound the acceleration of the painted cubic, not its invisible handles.
  // The maximum of a scalar cubic occurs at an endpoint or a derivative root.
  const bound = ([a, b, c, d]) => {
    const A = -a + 3 * b - 3 * c + d,
      B = 3 * (a - 2 * b + c),
      C = 3 * (b - a),
      disc = B * B - 3 * A * C,
      roots = Math.abs(A) < 1e-12
        ? (Math.abs(B) < 1e-12 ? [] : [-C / (2 * B)])
        : (disc < 0 ? [] : [(-B - Math.sqrt(disc)) / (3 * A), (-B + Math.sqrt(disc)) / (3 * A)]);
    return Math.max(a, d, ...roots.filter(t => t > 0 && t < 1).map(t => ((A * t + B) * t + C) * t + a));
  };
  let curvature = 0, start = first;
  for (const segment of segments) {
    curvature = Math.max(curvature, bound([start, ...segment].map(p => p.curvature)));
    start = segment[2];
  }
  const path = phase => {
    const shift = phase === null ? 0 :
      direction * phase + (bottom ? Math.PI : 0) +
      layer * spread * (1 + phaseDrift * Math.sin(phase + (bottom ? Math.PI : 0)));
    const harmonics = phase === null ? null : new Map(knots.map(knot => {
      const carrier = tau * knot + shift,
        secondary = 2 * tau * knot - 2 * direction * phase + layer * .7;
      return [knot, [
        Math.sin(carrier) + ripple * Math.sin(secondary),
        Math.cos(carrier) + 2 * ripple * Math.cos(secondary),
      ]];
    }));
    const point = ({ x, y, knot, a, b }) => {
      const [u, v] = harmonics?.get(knot) ?? [0, 0],
        level = y + amplitude * (a * u + b * v);
      return x + ' ' + fmt(bottom ? h - level : level);
    };
    // Every join is C1 before serialization. SVG reflects the preceding
    // handle exactly, avoiding redundant coordinates and rounding seams.
    const [head, ...tail] = segments;
    return 'M' + point(first) + 'C' + head.map(point).join(' ') +
      'S' + tail.map(s => s.slice(1).map(point).join(' ')).join(' ') +
      'V' + outside + 'H0Z';
  };
  // Linear interpolation error <= max |d²y/dphase²| * step² / 8.
  // Each layer receives only the keyframes its actual geometry requires.
  const steps = Math.max(5, Math.ceil(tau * Math.sqrt(curvature / (8 * temporalError))));
  return { path, steps };
}
function heroContour(w, h, edge, bottom, layer, color) {
  const { path, steps } = heroWave(w, h, edge, bottom, layer),
    states = Array.from({ length: steps }, (_, i) => path(i * 2 * Math.PI / steps));
  states.push(states[0]);
  return '<path' + (bottom && layer === 0 ? ' data-hero-contact="true"' : '') +
    ' d="' + path(null) + '" fill="' + color +
    '"><animate data-hero-wave="true" attributeName="d" values="' + states.join(';') +
    '" calcMode="linear" dur="' + HERO_TIDE.period + 's" repeatCount="indefinite"/></path>';
}
function heroHorizon(w, h, theme) {
  // Each band has its own quiet, depth-oriented paint. All animation is
  // still carried by the same six paths; no filters or raster textures.
  const palette = theme === 'dark'
    ? [['#314960', '#476782'], ['#24384d', '#354e68'], ['#172739', '#253b50']]
    : [['#91abc3', '#7898b5'], ['#bbcddd', '#a1b8cd'], ['#e5edf4', '#d3e0eb']];
  return '<g data-hero-horizon="traveling-edge-strips">' +
    [false, true].map(bottom => {
      const side = bottom ? 'lower' : 'upper',
        coordinate = depth => fmt(bottom ? h - depth : depth),
        gradients = palette.map(([body, rim], layer) => {
          const center = heroDepth(heroAnchor, bottom, layer)[0] - HERO_TIDE.gap * layer;
          return '<linearGradient id="hero-tide-' + side + '-' + layer +
            '" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="' +
            coordinate(center - HERO_TIDE.gap * 1.5) + '" y2="' +
            coordinate(center + HERO_TIDE.gap * 1.5) +
            '"><stop stop-color="' + body + '"/><stop offset="1" stop-color="' + rim + '"/></linearGradient>';
        }).join('');
      return '<defs>' + gradients + '</defs>' + palette.map((_, layer) =>
        heroContour(w, h, heroEdge(w, h, bottom, layer), bottom, layer,
          'url(#hero-tide-' + side + '-' + layer + ')')).join('');
    }).join('') + '</g>';
}
function heroMeteors(templates, w, h) {
  const fraction = (x) => x - Math.floor(x),
    scale = w / 1200,
    count = templates.length * (w / h > 1.5 ? 4 : 3);
  const tracks = Array.from({ length: count }, (_, i) => {
    const sample = (k) => fraction((i + 0.5) * k);
    const dx = w * (0.13 + 0.1 * sample(0.754877666)),
      slope = 0.27 + 0.16 * sample(0.569840296),
      dy = dx * slope;
    const x = w * (0.025 + 0.72 * sample(0.618033989)),
      y = h * 0.065 + (h * 0.81 - dy) * sample(0.414213562);
    const period = 8.4 + 3.6 * sample(0.732050808),
      phase = (period * (i + 0.5)) / count;
    const time = fmt(period) + 's',
      begin = '-' + fmt(phase) + 's',
      original = templates[i % templates.length];
    const tail = Number(original.match(/x2="-([\d.]+)"/)[1]) * scale;
    return original
      .replace(
        /transform="translate\([^"]+\)" data-meteor="\d+"/,
        'transform="translate(' + fmt(x) + ' ' + fmt(y) + ')" data-meteor="' + i + '"',
      )
      .replace(
        /x2="-?[\d.]+" y2="-?[\d.]+"/,
        'x2="' + fmt(-tail) + '" y2="' + fmt(-tail * slope) + '"',
      )
      .replace('opacity=".82"', 'opacity=".72"')
      .replace(
        'values="0;0;.94;.64;0;0" keyTimes="0;.06;.10;.20;.30;1"',
        'values="0;0;.82;.62;0;0" keyTimes="0;.035;.12;.72;.90;1"',
      )
      .replace(
        /values="0 0;0 0;[\d.]+ [\d.]+;[\d.]+ [\d.]+" keyTimes="0;.08;.28;1"/,
        'values="0 0;0 0;' +
          fmt(dx) +
          ' ' +
          fmt(dy) +
          ';' +
          fmt(dx) +
          ' ' +
          fmt(dy) +
          '" keyTimes="0;.035;.90;1"',
      )
      .replace(/dur="[\d.]+s"/g, 'dur="' + time + '"')
      .replace(/begin="-?[\d.]+s"/g, 'begin="' + begin + '"');
  });
  return (
    '<g data-hero-meteor-shower="viewport-adapted" data-meteor-count="' +
    count +
    '">' +
    tracks.join('') +
    '</g>'
  );
}
// The astronomical cover intentionally retains its original cool spectrum.
// Other domains use their own accents on neutral surfaces.

// The accretion plane retains its inclination. The visible matter orbits
// horizontally around the stationary shadow, with correct foreground ordering.
function blackHoleOrbit(hole) {
  if (!hole) return hole;
  const get = (key, fallback) =>
    Number(hole.match(new RegExp(key + '="([^"]+)"'))?.[1] ?? fallback);
  const cx = get('data-black-hole-center-x', 840),
    cy = get('data-black-hole-center-y', 250),
    radius = get('data-shadow-diameter', 160) / 2;
  // A lensed stationary shadow and inclined accretion plane. Bright extended
  // filaments travel through the plane itself, not a rotating black disk.
  const x0 = cx - radius * 2.1,
    y0 = cy - radius * 0.8,
    w = radius * 4.2,
    h = radius * 1.6;
  const defs =
    '<defs><clipPath id="bh-flow-far"><rect x="' +
    fmt(x0) +
    '" y="' +
    fmt(y0) +
    '" width="' +
    fmt(w) +
    '" height="' +
    fmt(h / 2) +
    '"/></clipPath><clipPath id="bh-flow-near"><rect x="' +
    fmt(x0) +
    '" y="' +
    fmt(cy) +
    '" width="' +
    fmt(w) +
    '" height="' +
    fmt(h / 2) +
    '"/></clipPath></defs>';
  const band = Array.from({ length: 5 }, (_, i) => {
    const rx = radius * (1.17 + i * 0.16),
      ry = radius * (0.32 + i * 0.055),
      period = 32 + i * 6;
    const path =
      'M ' +
      fmt(cx + rx) +
      ' ' +
      fmt(cy) +
      ' A ' +
      fmt(rx) +
      ' ' +
      fmt(ry) +
      ' 0 1 1 ' +
      fmt(cx - rx) +
      ' ' +
      fmt(cy) +
      ' A ' +
      fmt(rx) +
      ' ' +
      fmt(ry) +
      ' 0 1 1 ' +
      fmt(cx + rx) +
      ' ' +
      fmt(cy);
    return (
      '<path d="' +
      path +
      '" transform="rotate(-3 ' +
      cx +
      ' ' +
      cy +
      ')" pathLength="100" fill="none" stroke="' +
      (i % 2 ? '#C0DBEF' : '#80B3DF') +
      '" stroke-width="' +
      fmt(1.7 + i * 0.32) +
      '" stroke-linecap="round" stroke-dasharray="12 8 3 7 18 12 5 10 7 18"><animate attributeName="stroke-dashoffset" from="' +
      i * 19 +
      '" to="' +
      (i * 19 - 100) +
      '" dur="' +
      period +
      's" repeatCount="indefinite"/></path>'
    );
  }).join('');
  const group = (front) =>
    '<g data-accretion-rotation="' +
    (front ? 'near' : 'far') +
    '" clip-path="url(#bh-flow-' +
    (front ? 'near' : 'far') +
    ')"><use href="#bh-flow-band" stroke-opacity="' +
    (front ? 0.74 : 0.46) +
    '"/></g>';
  return hole
    .replace(
      /(<g\b[^>]*data-shadow=)/,
      defs + '<defs><g id="bh-flow-band">' + band + '</g></defs>' + group(false) + '$1',
    )
    .replace(/<\/g>$/, group(true) + '</g>');
}
export function createBrandRenderer(model, astronomy, rails, assets) {
  const { I } = model;
  const { identityRail, languageRail, navRail } = rails;
  const old = topLevel(astronomy);
  const cosmicDefs = old.find((x) => x.startsWith('<defs')) || '<defs/>';
  const cosmic = old
    .filter((x) =>
      /^<g\b[^>]*data-(?:volumetric-nebula|nebula-support-field|animated-starfield|cosmic-dust|nebula-layer|deep-field-motion|prominent-field-motion)=/.test(
        x,
      ),
    )
    .join('');
  const meteors = old.filter((x) => /^<g\b[^>]*data-meteor=/.test(x));
  const hole = blackHoleOrbit(old.find((x) => /^<g\b[^>]*data-black-hole-core=/.test(x)) || '');
  // Preserve the integrated brightness of stars smaller than one logical
  // screen pixel. Their individual twinkle is not resolved at reading size;
  // larger stars and the existing parallax layers retain live motion.
  function visibleStarMotion(field, w, h, mobile) {
    const reading = PROFILE_TYPOGRAPHY.renderedWidth[mobile ? 'mobile' : 'desktop'];
    const projection = (Math.max(w / 1200, h / 500) * reading) / w;
    return field.replace(
      /(<circle\b[^>]*\bdata-animated-star="1"[^>]*>)(<animate\b[^>]*attributeName="opacity"[^>]*\/>)(<\/circle>)/g,
      (all, tag, animation, end) => {
        const r = Number(tag.match(/\br="([\d.]+)"/)?.[1]);
        if (!(2 * r * projection < 1)) return all;
        const values = animation
          .match(/\bvalues="([^"]+)"/)?.[1]
          ?.split(';')
          .map(Number);
        if (!values?.length) return all;
        const times =
          animation
            .match(/\bkeyTimes="([^"]+)"/)?.[1]
            ?.split(';')
            .map(Number) ?? values.map((_, i) => i / (values.length - 1));
        const opacity = values
          .slice(1)
          .reduce((sum, v, i) => sum + ((v + values[i]) * (times[i + 1] - times[i])) / 2, 0);
        return tag.replace(/\bopacity="[^"]+"/, 'opacity="' + opacity.toFixed(3) + '"') + end;
      },
    );
  }
  async function hero(mobile, theme) {
    const w = mobile ? 680 : 1200,
      h = mobile ? 620 : 522,
      canvasHeight = h + 2 * HERO_TIDE.padding,
      cy = mobile ? 448 : 330;
    const mask =
      '<defs><radialGradient id="atelierSky"><stop stop-color="#192E47"/><stop offset=".66" stop-color="#0C1421"/><stop offset="1" stop-color="#05080E"/></radialGradient><radialGradient id="atelierStar"><stop stop-color="white"/><stop offset=".26" stop-color="#C1DEF5"/><stop offset="1" stop-color="#7194B6" stop-opacity="0"/></radialGradient><linearGradient id="atelierFlow"><stop stop-color="#91B8DE"/><stop offset=".48" stop-color="#DFE9F7"/><stop offset="1" stop-color="#8EC5D9"/></linearGradient><linearGradient id="atelierTitle"><stop stop-color="#FFFFFF"/><stop offset=".48" stop-color="#DCEAF8"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient><radialGradient id="atelierTypeVeil"><stop stop-color="#070C14" stop-opacity=".9"/><stop offset="1" stop-color="#070C14" stop-opacity="0"/></radialGradient></defs>';
    let b =
      cosmicDefs +
      mask +
      '<g transform="translate(0 ' + HERO_TIDE.padding + ')"><g><rect width="' +
      w +
      '" height="' +
      h +
      '" fill="url(#atelierSky)"/><svg x="0" y="0" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice" opacity=".92">' +
      visibleStarMotion(cosmic, w, h, mobile) +
      '</svg>' +
      heroMeteors(meteors, w, h);
    // Restore the old, mature lensed disk, now behind the natural embedding.
    const sc = mobile ? 0.46 : 0.58,
      hx = w * 0.18 - 840 * sc,
      hy = cy - 250 * sc;
    b +=
      '<g transform="translate(' +
      fmt(hx) +
      ' ' +
      fmt(hy) +
      ') scale(' +
      sc +
      ')" opacity=".83">' +
      hole +
      '</g>';
    const art = await assets.png('hero-art', theme, mobile ? 'mobile' : 'desktop'),
      [artWidth, artHeight] = artworkBox('hero-art', w, mobile);
    b +=
      '<image data-hero-art="single-spiral-manifold" x="' +
      fmt((w - artWidth) / 2) +
      '" y="' +
      fmt(cy - artHeight / 2 + (mobile ? 8 : 30)) +
      '" width="' +
      fmt(artWidth) +
      '" height="' +
      artHeight +
      '" preserveAspectRatio="xMidYMid meet" href="' +
      art +
      '"/>';
    b +=
      '<ellipse cx="' +
      w / 2 +
      '" cy="' +
      (mobile ? 158 : 118) +
      '" rx="' +
      w * 0.48 +
      '" ry="' +
      (mobile ? 180 : 128) +
      '" fill="url(#atelierTypeVeil)"/>';
    const ty = typography(mobile),
      nameSize = mobile ? 100 : 128,
      nameY = mobile ? 160 : 145,
      nameWidth = mobile ? 568 : 786;
    b += text(w / 2, (mobile ? 62 : 46) + HERO_TIDE.upperInset, 'RESEARCH & ENGINEERING', ty.small, '#AFC2D8', {
      anchor: 'middle',
      weight: 500,
      spacing: 3.8,
    });
    b += text(w / 2, nameY, I.login, nameSize, 'url(#atelierTitle)', {
      anchor: 'middle',
      family: script,
      italic: true,
      length: nameWidth,
      weight: 500,
    });
    b +=
      '<path d="M' +
      fmt(w * 0.19) +
      ' ' +
      fmt(nameY + 20) +
      ' Q' +
      w / 2 +
      ' ' +
      fmt(nameY + 50) +
      ' ' +
      fmt(w * 0.82) +
      ' ' +
      fmt(nameY + 9) +
      '" fill="none" stroke="#A9C7E3" stroke-width="1.2" opacity=".62"/>';
    const bio = I.bio || 'Finding structure. Building systems.';
    b += fitText(w / 2, nameY + (mobile ? 72 : 59), bio,
      ty.body, '#E2EAF3', w * .88, { anchor: 'middle', family: serif });
    b += fitText(w/2,nameY+(mobile?109:89),String(I.name||'').toUpperCase(),ty.small,
      '#91A8C1',w*.86,{anchor:'middle',spacing:3});
    b += '</g></g>' + heroHorizon(w, canvasHeight, theme);
    const foot = heroFoot(w, canvasHeight);
    b += '<g data-naiwa-home-x="' + fmt(foot.x) + '" data-naiwa-home-y="' + fmt(foot.y) + '"/>';
    return svg(w, canvasHeight, [I.login, I.bio].filter(Boolean).join(' · '), b);
  }
  function footer(l, theme, mobile) {
    const w = mobile ? 680 : 1200,
      h = mobile ? 104 : 88,
      t = themes[theme],
      ty = typography(mobile);
    let b = '';
    for (let i = 0; i < 3; i++) {
      const y = 18 + i * 5;
      b +=
        '<path d="M0 ' +
        y +
        ' C' +
        fmt(w * 0.2) +
        ' ' +
        (y - 19) +
        ' ' +
        fmt(w * 0.33) +
        ' ' +
        (y + 21) +
        ' ' +
        fmt(w * 0.5) +
        ' ' +
        y +
        ' S' +
        fmt(w * 0.84) +
        ' ' +
        (y - 13) +
        ' ' +
        w +
        ' ' +
        (y + 4) +
        '" fill="none" stroke="' +
        t.line +
        '" stroke-width="' +
        (i === 0 ? 1.2 : 0.65) +
        '" opacity="' +
        (0.62 - i * 0.16) +
        '"/>';
    }
    b += text(
      w / 2,
      h - 12,
      msg(l, "text.from-the-unknown-through-zero-toward-infinity"),
      ty.note,
      t.muted,
      { anchor: 'middle', italic: true },
    );
    return svg(w, h, msg(l, "text.identity"), b);
  }
  function identityMeaning(theme, mobile) {
    const d = design(theme, mobile, 'identity'),
      { w, p, t, ty, inner } = d,
      h = mobile ? 250 : 205,
      cy = mobile ? 98 : 77,
      xs = [p + inner * 0.16, p + inner * 0.43, p + inner * 0.73],
      size = mobile ? 44 : 53;
    let b = '',
      labels = ['X', 'ZERO', 'ALEPH'],
      base = cy + size * 0.33;
    for (const [i, v] of labels.entries()) {
      const xx = xs[i],
        rad = mobile ? 47 : 64;
      b +=
        '<ellipse cx="' +
        fmt(xx) +
        '" cy="' +
        cy +
        '" rx="' +
        rad +
        '" ry="' +
        fmt(rad * 0.55) +
        '" fill="none" stroke="' +
        t.line +
        '" opacity=".45" transform="rotate(-12 ' +
        fmt(xx) +
        ' ' +
        cy +
        ')"/>';
      b += fitText(xx,base,v,size,t.ink,rad*2.1,{anchor:'middle',weight:500});
    }
    const y = cy + size * 0.78,
      a = xs[1],
      z = xs[2];
    b +=
      '<path d="M' +
      fmt(xs[0]) +
      ' ' +
      y +
      ' Q' +
      fmt((xs[0] + a) / 2) +
      ' ' +
      (y + 28) +
      ' ' +
      fmt(a) +
      ' ' +
      y +
      ' T' +
      fmt(z) +
      ' ' +
      y +
      '" fill="none" stroke="' +
      t.accent +
      '" stroke-width="1.3" opacity=".7"/>';
    b +=
      '<circle r="3" fill="' +
      t.accent +
      '"><animateMotion path="M' +
      fmt(xs[0]) +
      ' ' +
      y +
      ' Q' +
      fmt((xs[0] + a) / 2) +
      ' ' +
      (y + 28) +
      ' ' +
      fmt(a) +
      ' ' +
      y +
      ' T' +
      fmt(z) +
      ' ' +
      y +
      '" dur="7s" repeatCount="indefinite"/></circle>';
    b += text(w / 2, h - ty.note - 8, 'ℵ₀  ·  ∞', ty.title, t.accent, {
      anchor: 'middle',
      weight: 500,
    });
    return svg(w, h, labels.join(' · '), b);
  }
  function sharedBrand(l) {
    const t = (key) => msg(l, key);
    const nameMeaning = t(
      "text.x-stands-for-the-unknown-zero-and-aleph",
    );
    return {
      hero: picture('hero-' + l, [I.login, I.bio].filter(Boolean).join(' — ')),
      links: identityRail(),
      profile: [
        centered(
          t(
            "text.mathematical-structures-provide-a-common-language-for-understanding",
          ),
        ),
        I.location || I.company || I.hireable
          ? centered('<sub>' + inlineFields([
              I.location ? semanticItem('globe', I.location.replace(/,\s*/g, ', ')) : '',
              I.company ? semanticItem('person', I.company) : '',
              I.hireable ? semanticItem('check-circle-fill', t("text.open-to-work")) : '',
            ]) + '</sub>')
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      philosophy: picture('identity-meaning-' + l, t("text.x-zero-aleph")) +
        '\n\n' + centered(esc(nameMeaning).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')),
      footer: picture(
        'footer-' + l,
        t("text.from-the-unknown-through-zero-toward-infinity"),
      ),
    };
  }
  // The chapter marks use recognizable editorial subjects rather than arbitrary
  // ornaments. They are illustrative symbols, not quantitative charts.
  function chapterGlyph(id, t, x, y, r) {
    const P = (a, b) => [x + a * r, y + b * r],
      L = (a, b, c, d, op = 0.85) => line(...P(a, b), ...P(c, d), t.accent, 1.9, op);
    const C = (a, b, rad, ink = t.accent, op = 1) => dot(...P(a, b), rad * r, ink, op);
    const B = (a, b, w, h, ink, opacity = 0.1, round = 0.1) =>
      rect(...P(a, b), w * r, h * r, ink, opacity, round * r);
    const pathMark = (d, fill = 'none', opacity = 1) =>
      '<path d="' +
      d +
      '" transform="translate(' +
      fmt(x) +
      ' ' +
      fmt(y) +
      ') scale(' +
      fmt(r) +
      ')" fill="' +
      fill +
      '" stroke="' +
      t.accent +
      '" stroke-width="' +
      fmt(1.8 / r) +
      '" stroke-linecap="round" stroke-linejoin="round" opacity="' +
      opacity +
      '"/>';
    const O = (name, a, b, size, ink = t.accent) => octicon(name, ...P(a, b), size * r, ink);
    let b = '';
    if (id === 'works') {
      // A repository/book, a folded paper and a package: the actual Works categories.
      b += B(-0.98, -0.64, 0.9, 1.3, t.accent, 0.11, 0.11) + O('repo', -0.92, -0.51, 0.78);
      b +=
        pathMark('M-.12 -.94H.46L.79 -.61V.31H-.12Z', t.quiet, 0.94) +
        pathMark('M.46 -.94V-.61H.79');
      b +=
        L(0.04, -0.34, 0.59, -0.34) +
        L(0.04, -0.12, 0.59, -0.12, 0.64) +
        L(0.04, 0.1, 0.39, 0.1, 0.55);
      b += B(0.23, 0.23, 0.77, 0.75, t.alt, 0.15, 0.12) + O('package', 0.29, 0.29, 0.65, t.alt);
    } else if (id === 'contributions') {
      // A Git branch rejoins its upstream; colored nodes indicate collaboration.
      b += pathMark(
        'M-.72 .88V-.88 M-.72 .53C-.72 .14 .56 .19 .56 -.25V-.65 M-.72 -.25C-.72 -.02 .56 -.03 .56 -.42',
        'none',
        0.9,
      );
      for (const [a, z] of [
        [-0.72, 0.82],
        [-0.72, -0.78],
        [-0.72, 0.05],
        [0.56, -0.58],
      ]) {
        b += C(a, z, 0.17, t.quiet) + C(a, z, 0.09, t.accent);
      }
      b += B(0.1, 0.37, 0.9, 0.65, t.alt, 0.1, 0.11) + O('git-merge', 0.23, 0.39, 0.6, t.alt);
    } else if (id === 'impact') {
      // Adoption bars and an explicit star distinguish recognition from activity.
      b += L(-0.92, 0.81, 0.92, 0.81, 0.65) + L(-0.92, 0.81, -0.92, -0.65, 0.45);
      for (const [i, h] of [0.43, 0.75, 1.2].entries()) {
        const a = -0.72 + i * 0.5;
        b += B(a, 0.78 - h, 0.32, h, i === 2 ? t.accent : t.alt, 0.3 + i * 0.18, 0.055);
        b += L(a, 0.78 - h, a + 0.32, 0.78 - h, 0.85);
      }
      b += O('star', 0.34, -0.95, 0.62);
    } else if (id === 'about') {
      // Mathematical foundations, knowledge strata, and the X / ZERO / ALEPH identity.
      for (const [i, z] of [0.56, 0.1, -0.36].entries()) {
        const a = 0.8 - i * 0.19;
        b += pathMark(
          'M0 ' + (z - 0.28) + 'L' + a + ' ' + z + 'L0 ' + (z + 0.28) + 'L-' + a + ' ' + z + 'Z',
          i === 2 ? t.accent : t.quiet,
          0.72,
        );
      }
      b += text(x, y - r * 0.65, 'ℵ', r * 0.72, t.accent, { anchor: 'middle', weight: 600 });
      b += L(0, -0.32, 0, 0.84, 0.5);
    }
    return b;
  }
  function chapterArt(l, theme, mobile, section, index) {
    const { w, p, t, ty, g } = design(theme, mobile, section.domain);
    const captions = {
      works: "text.papers-repositories-resources-writing-activity",
      contributions: "text.open-source-projects-pull-requests",
      impact: "text.citations-adoption-recognition-community",
      about: "text.profile-mathematics-philosophy",
    };
    const h = mobile ? 166 : 150,
      cy = h / 2,
      r = mobile ? 40 : 46,
      x = w - p - r - 8;
    const title = msg(l, section.message),
      caption = msg(l, captions[section.id]),
      number = String(index + 1).padStart(2, '0');
    const titleSize = ty.title + Math.round(ty.title * 0.12),
      left = p + Math.round(ty.number * 1.52),
      available = x - r - left - g.group;
    const titleY = cy - Math.round(ty.note * 0.36),
      captionRows = split(caption, available / ty.note, labelUnits);
    const captionY = titleY + ty.note + g.close;
    let b = surfaceFrame(w, h, t, 'chapter');
    // A restrained orbital register frames the existing semantic glyph.
    const ring = r + g.fine,
      ring2 = ring + g.fine;
    b +=
      '<g aria-hidden="true" fill="none" stroke-linecap="round"><circle cx="' +
      fmt(x) +
      '" cy="' +
      fmt(cy) +
      '" r="' +
      fmt(ring) +
      '" stroke="' +
      t.accent +
      '" stroke-opacity=".14" stroke-width=".9"/><path d="M' +
      fmt(x - ring2) +
      ' ' +
      fmt(cy) +
      ' A' +
      fmt(ring2) +
      ' ' +
      fmt(ring2) +
      ' 0 0 1 ' +
      fmt(x) +
      ' ' +
      fmt(cy - ring2) +
      ' M' +
      fmt(x + ring2) +
      ' ' +
      fmt(cy) +
      ' A' +
      fmt(ring2) +
      ' ' +
      fmt(ring2) +
      ' 0 0 1 ' +
      fmt(x) +
      ' ' +
      fmt(cy + ring2) +
      '" stroke="' +
      t.alt +
      '" stroke-opacity=".45" stroke-width="1.1"/></g>';
    b += dot(x + ring, cy, 2, t.accent, 0.7) + dot(x - ring, cy, 1.5, t.alt, 0.55);
    b += text(p, titleY, number, ty.number, t.accent, { weight: 500, spacing: 0.5 });
    b += line(
      left - g.close,
      titleY - titleSize * 0.77,
      left - g.close,
      captionY + (captionRows.length - 1) * g.noteLead,
      t.line,
      1,
      0.35,
    );
    b += fitText(left, titleY, title, titleSize, t.ink, available, { weight: 650 });
    b += labelLines(captionRows, left, captionY, ty.note, t.muted, g.noteLead, { weight: 400 });
    b += chapterGlyph(section.id, t, x, cy, r);
    // No redundant bottom rule: the perimeter already defines the section.
    return svg(w, h, number + ' · ' + title, b);
  }
  return {
    hero,
    footer,
    languageRail,
    navRail,
    identityMeaning,
    sharedBrand,
    chapterArt,
  };
}
