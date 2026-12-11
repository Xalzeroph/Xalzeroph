import { octicon } from '../icons/render.mjs';
import { observedSky } from './observed-sky.mjs';
import { celestialLayout, celestialObjects } from './celestial-objects.mjs';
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
// Keep the authored silhouette, palette and layout. Only a small traveling
// deformation is superposed on the original two cubic Bezier contours.
const HERO_TIDE = Object.freeze({
  gap: 5,
  heightScale: 1.3,
  edgeInset: Object.freeze({ upper: 9, lower: 5 }),
  skyExtension: 60,
  period: 4,
  amplitude: 3,
  layerPhase: .32,
  temporalError: .02,
});
const heroDepth = (y, bottom) =>
  y * HERO_TIDE.heightScale + HERO_TIDE.edgeInset[bottom ? 'lower' : 'upper'];
const heroFoot = (w, h) => ({ x: w * .49, y: h - heroDepth(27, true) });
function heroEdge(w, h, bottom) {
  const anchor = heroFoot(w, h).x / w;
  const points = bottom
    ? [[0, 35], [.16, 9], [2 * anchor - .66, 0], [anchor, 27], [.66, 54], [.83, 7], [1, 35]]
    : [[0, 18], [.15, -4], [.3, 34], [anchor, 17], [2 * anchor - .3, 0], [.83, 4], [1, 19]];
  const midpoint = (a, b) => a.map((v, i) => (v + b[i]) / 2);
  // Exact de Casteljau subdivision of the authored curve, not a new shape.
  return [0, 3].flatMap(i => {
    const [a, b, c, d] = points.slice(i, i + 4),
      ab = midpoint(a, b), bc = midpoint(b, c), cd = midpoint(c, d),
      p = midpoint(ab, bc), q = midpoint(bc, cd), m = midpoint(p, q);
    return [[a, ab, p, m], [m, q, cd, d]];
  });
}
function heroWave(w, h, edge, bottom, layer) {
  const { heightScale, layerPhase, temporalError } = HERO_TIDE,
    gap = HERO_TIDE.gap * heightScale,
    amplitude = HERO_TIDE.amplitude * heightScale,
    tau = 2 * Math.PI,
    direction = bottom ? 1 : -1,
    offset = -gap * layer;
  // The outermost authored band controls the shared deformation envelope.
  // Near a shallow edge, d/sqrt(d²+scale²) reduces motion continuously;
  // elsewhere the original traveling field retains nearly its full strength.
  // Differentiate that same envelope along the authored Bezier handles.
  const reserve = 2 * gap,
    depths = new Map(edge.flatMap(s => [s[0], s[3]]).map(([x, y]) => [x, heroDepth(y, bottom) - reserve]));
  const control = ([x, y], knot) => {
    const d = depths.get(knot), norm = Math.hypot(d, reserve),
      envelope = d / norm,
      derivative = reserve * reserve / (norm * norm * norm);
    return {
      x: fmt(w * x), y: heroDepth(y, bottom) + offset, knot,
      a: envelope + (heroDepth(y, bottom) - d - reserve) * derivative,
      b: (x - knot) * tau * envelope,
    };
  };
  const first = control(edge[0][0], edge[0][0][0]),
    segments = edge.map(([a, b, c, d]) =>
      [control(b, a[0]), control(c, d[0]), control(d, d[0])]),
    outside = bottom ? h : 0;
  const curvature = amplitude * Math.max(Math.hypot(first.a, first.b),
    ...segments.flat().map(p => Math.hypot(p.a, p.b)));
  const steps = Math.ceil(tau * Math.sqrt(curvature / (8 * temporalError)));
  const path = phase => {
    const point = ({ x, y, knot, a, b }) => {
      const phaseAt = tau * knot + direction * phase + layer * layerPhase;
      const d = phase === null ? 0 : amplitude * (a * Math.sin(phaseAt) + b * Math.cos(phaseAt));
      return x + ' ' + fmt(bottom ? h - y - d : y + d);
    };
    const [head, ...tail] = segments;
    return 'M' + point(first) + 'C' + head.map(point).join(' ') +
      'S' + tail.map(s => s.slice(1).map(point).join(' ')).join(' ') +
      'V' + outside + 'H0Z';
  };
  return { path, steps };
}
function heroContour(w, h, edge, bottom, layer, color) {
  const { path, steps } = heroWave(w, h, edge, bottom, layer),
    states = Array.from({ length: steps }, (_, i) => path(i * 2 * Math.PI / steps));
  states.push(states[0]);
  return '<path' + (layer === 0 ? (bottom ? ' data-hero-contact="true"' : ' data-hero-ceiling-contact="true"') : '') +
    ' d="' + path(null) + '" fill="' + color +
    '"><animate data-hero-wave="true" attributeName="d" values="' + states.join(';') +
    '" calcMode="linear" dur="' + HERO_TIDE.period + 's" repeatCount="indefinite"/></path>';
}
function heroHorizon(w, h, theme) {
  const palette =
    theme === 'dark' ? ['#182332', '#293e56', '#3b5978'] : ['#e5ebf2', '#b9c9db', '#829fbd'];
  return '<g data-hero-horizon="traveling-edge-strips">' +
    [false, true].map(bottom => {
      const edge = heroEdge(w, h, bottom);
      return palette.slice().reverse().map((color, layer) =>
        heroContour(w, h, edge, bottom, layer, color)).join('');
    }).join('') + '</g>';
}
// A deterministic marked point process: isolated faint and bright events
// plus clustered arrivals sharing a radiant, velocity and event clock.
const meteorPopulation = Object.freeze([
  { kind: 'faint', count: 14, members: 1, interval: [7, 11], lifetime: [3.6, 5.2], length: [.045, .095], opacity: [.27, .50], width: [.70, 1.05] },
  { kind: 'bright', count: 5, members: 1, interval: [9, 15], lifetime: [4.0, 6.0], length: [.12, .22], opacity: [.58, .91], width: [1.20, 1.85] },
  { kind: 'shower', count: 3, members: 4, interval: [15, 15], lifetime: [4.1, 5.3], length: [.075, .17], opacity: [.23, .66], width: [.65, 1.15] },
]);
function heroMeteors(w, h, scene) {
  const fraction = x => x - Math.floor(x),
    mix = ([a, b], t) => a + (b - a) * t,
    scale = Math.sqrt(w * h / (1200 * 617)),
    tracks = [];
  const { galaxy, mobile } = scene,
    top = h * .045,
    bottom = h * .95;
  // Score a complete path by its closest approach to the shared nuclear region.
  // Elliptical distance is evaluated in normalized coordinates.
  const clearance = (x, y, dx, dy, focus, rx, ry) => {
    const a = (x - focus.x) / rx, b = (y - focus.y) / ry,
      u = dx / rx, v = dy / ry,
      t = Math.max(0, Math.min(1, -(a * u + b * v) / (u * u + v * v)));
    return Math.hypot(a + t * u, b + t * v);
  };
  let index = 0;
  for (const population of meteorPopulation) {
    for (let event = 0; event < population.count; event++, index++) {
      const k = index + .5,
        sample = (axis) => fraction(k * axis),
        period = mix(population.interval, sample(.732050808)),
        lifetime = mix(population.lifetime, sample(.618033989)),
        inclination = population.kind === 'shower'
          ? mix(mobile ? [45, 55] : [29, 39], sample(.569840296))
          : mix(mobile ? [26, 65] : [15, 44], sample(.569840296)),
        angle = population.kind !== 'shower' && index % 4 === 3 ? 180 - inclination : inclination,
        radians = angle * Math.PI / 180,
        ux = Math.cos(radians), uy = Math.sin(radians),
        ax = Math.abs(ux), ay = Math.abs(uy),
        spread = population.members > 1 ? .08 : 0,
        cross = (population.members > 1 ? 32 : 0) * scale + scale * population.width[1] / 2,
        tailMax = w * population.length[1],
        inset = 2 * scale,
        // Fit the swept tail and the entire cluster into the sky, then
        // sample long traversals relative to the available directional span.
        span = Math.min((w - 2 * inset - 2 * cross * ay) / ax,
          (bottom - top - 2 * inset - 2 * cross * ax) / ay),
        distance = (span - tailMax) / (1 + 2 * spread) * mix(
          population.kind === 'faint' ? [.38, .78] : [.62, .94], sample(.754877666)),
        dx = distance * ux, dy = distance * uy,
        start = (population.kind === 'shower' ? (event + .5) / population.count : fraction(k * .414213562)) * period,
        active = lifetime / period,
        peak = fmt(active * .12), decay = fmt(active * .82), end = fmt(active),
        duration = fmt(period) + 's', begin = '-' + fmt(start) + 's';
      // Project the swept local bounding box to the sky axes. Unlike
      // a fixed horizontal band, this distributes paths across the full sky.
      const back = tailMax + spread * distance, front = (1 + spread) * distance,
        left = inset + Math.max(back * ux, -front * ux) + cross * ay,
        right = w - inset - Math.max(front * ux, -back * ux) - cross * ay,
        upper = top + inset + Math.max(back * uy, -front * uy) + cross * ax,
        lower = bottom - inset - Math.max(front * uy, -back * uy) - cross * ax;
      let x, y, best = -Infinity;
      const candidates = population.kind === 'bright' ? 4 : 1;
      for (let j = 0; j < candidates; j++) {
        const px = mix([left, right], fraction(sample(.819172513) + j * .618033989)),
          py = mix([upper, lower], fraction(sample(.645751311) + j * .414213562)),
          score = clearance(px, py, dx, dy, galaxy,
            galaxy.diameter * .37, galaxy.diameter * galaxy.inclination * .37);
        if (score > best) { best = score; x = px; y = py; }
      }
      const gain = population.kind === 'faint' ? 1 : .72 + .28 * Math.min(1, best);
      const members = Array.from({ length: population.members }, (_, j) => {
        const p = k + (j + 1) * .381966011,
          s = axis => fraction(p * axis),
          // Shared radiant, independently sampled streak length, width and
          // intensity. Longitudinal offsets give a natural arrival cluster.
          tail = w * mix(population.length, s(.754877666)),
          opacity = gain * mix(population.opacity, s(.618033989)),
          width = scale * mix(population.width, s(.569840296)),
          ox = j === 0 ? 0 : distance * (s(.414213562) * 2 - 1) * spread,
          oy = j === 0 ? 0 : scale * (s(.732050808) - .5) * 64;
        // A direct tapered path avoids an instance tree and additional
        // transforms for each streak. All members share their event clock.
        const x = fmt(ox - tail), neck = fmt(ox - tail * .045),
          head = fmt(ox), mid = fmt(oy), a = fmt(oy - width / 2),
          b = fmt(oy + width / 2);
        return '<path opacity="' + fmt(opacity) + '" d="M' + x + ' ' + mid +
          'L' + neck + ' ' + a + 'Q' + head + ' ' + a + ' ' + head + ' ' + mid +
          'Q' + head + ' ' + b + ' ' + neck + ' ' + b + 'Z"/>';
      }).join('');
      tracks.push('<g data-meteor-kind="' + population.kind + '" data-meteor-members="' +
        population.members + '" transform="translate(' + fmt(x) + ' ' + fmt(y) +
        ') rotate(' + fmt(angle) + ')"><g opacity="0" fill="url(#atelierMeteor)">' +
        '<animate data-hero-meteor-motion="true" attributeName="opacity" values="0;1;.78;0;0" keyTimes="0;' +
        peak + ';' + decay + ';' + end + ';1" dur="' + duration + '" begin="' + begin +
        '" repeatCount="indefinite"/><animateTransform data-hero-meteor-motion="true" attributeName="transform" type="translate" values="0 0;' +
        fmt(distance) + ' 0;' + fmt(distance) + ' 0" keyTimes="0;' + end +
        ';1" dur="' + duration + '" begin="' + begin + '" repeatCount="indefinite"/>' +
        members + '</g></g>');
    }
  }
  return '<g data-hero-meteor-shower="marked-cluster-process" data-meteor-count="' +
    meteorPopulation.reduce((n, p) => n + p.count * p.members, 0) +
    '">' +
    tracks.join('') + '</g>';
}
// The astronomical cover intentionally retains its original cool spectrum.
// Other domains use their own accents on neutral surfaces.

export function createBrandRenderer(model, rails) {
  const { I } = model;
  const { identityRail, languageRail, navRail } = rails;
  function hero(mobile, theme) {
    const w = mobile ? 680 : 1200,
      baseHeight = mobile ? 620 : 522,
      extension = bottom => Math.ceil(Math.max(...heroEdge(w, baseHeight, bottom)
        .flat().map(([, y]) => heroDepth(y, bottom) - y))),
      top = extension(false),
      h = baseHeight + top + extension(true) + HERO_TIDE.skyExtension,
      cy = (mobile ? 448 : 330) + top + HERO_TIDE.skyExtension / 2,
      scene = celestialLayout(w, cy, mobile);
    const mask =
      '<defs><radialGradient id="atelierSky"><stop stop-color="#192E47"/><stop offset=".66" stop-color="#0C1421"/><stop offset="1" stop-color="#05080E"/></radialGradient><linearGradient id="atelierTitle"><stop stop-color="#FFFFFF"/><stop offset=".48" stop-color="#DCEAF8"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient><radialGradient id="atelierTypeVeil"><stop stop-color="#070C14" stop-opacity=".76"/><stop offset=".48" stop-color="#070C14" stop-opacity=".45"/><stop offset="1" stop-color="#070C14" stop-opacity="0"/></radialGradient><linearGradient id="atelierMeteor" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#8ED8FF" stop-opacity="0"/><stop offset=".55" stop-color="#9CC9ED" stop-opacity=".32"/><stop offset="1" stop-color="#F3F7FF"/></linearGradient></defs>';
    let b =
      mask +
      '<g><rect width="' +
      w +
      '" height="' +
      h +
      '" fill="url(#atelierSky)"/>' + observedSky(w, h, mobile, scene) +
      heroMeteors(w, h, scene);
    b += celestialObjects(scene);
    b +=
      '<g transform="translate(0 ' + top + ')"><ellipse cx="' +
      w / 2 +
      '" cy="' +
      (mobile ? 158 : 118) +
      '" rx="' +
      w * 0.48 +
      '" ry="' +
      (mobile ? 164 : 122) +
      '" fill="url(#atelierTypeVeil)"/>';
    const ty = typography(mobile),
      nameSize = mobile ? 100 : 128,
      nameY = mobile ? 160 : 145,
      nameWidth = mobile ? 568 : 786;
    b += text(w / 2, nameY, I.login, nameSize, 'url(#atelierTitle)', {
      anchor: 'middle',
      family: script,
      italic: true,
      length: nameWidth,
      weight: 500,
    });
    b +=
      '<path d="M' +
      fmt(w * 0.24) +
      ' ' +
      fmt(nameY + 20) +
      ' Q' +
      w / 2 +
      ' ' +
      fmt(nameY + 50) +
      ' ' +
      fmt(w * 0.76) +
      ' ' +
      fmt(nameY + 9) +
      '" fill="none" stroke="#A9C7E3" stroke-width="1.05" opacity=".39"/>';
    const bio = I.bio || 'Finding structure. Building systems.';
    b += fitText(w / 2, nameY + (mobile ? 72 : 59), bio,
      ty.body, '#E2EAF3', w * .88, { anchor: 'middle', family: serif });
    b += fitText(w/2,nameY+(mobile?109:89),String(I.name||'').toUpperCase(),ty.small,
      '#91A8C1',w*.86,{anchor:'middle',spacing:3});
    b += '</g></g>' + heroHorizon(w, h, theme);
    const foot = heroFoot(w, h);
    b += '<g data-naiwa-home-x="' + fmt(foot.x) + '" data-naiwa-home-y="' + fmt(foot.y) + '" data-hero-ceiling-y="' + fmt(heroDepth(17, false)) + '"/>';
    return svg(w, h, [I.login, I.bio].filter(Boolean).join(' · '), b);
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
