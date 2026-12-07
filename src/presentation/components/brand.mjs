import crypto from 'node:crypto';
import { nativeBrandColor, resolveEditorialBrand, socialBrand } from '../icons/catalog.mjs';
import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { PROFILE_TYPOGRAPHY } from '../visual-policy.mjs';
import {
  esc,
  T,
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
import { picture, centered, railMarkup, details } from '../readme/markup.mjs';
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
const heroFoot = (w, h) => ({ x: w * 0.49, y: h - 27 });
function heroWave(w, h, offset = 0) {
  const foot = heroFoot(w, h);
  return (
    'M0 ' +
    fmt(18 + offset) +
    ' C' +
    fmt(w * 0.15) +
    ' ' +
    fmt(-4 + offset) +
    ' ' +
    fmt(w * 0.3) +
    ' ' +
    fmt(34 + offset) +
    ' ' +
    fmt(w * 0.49) +
    ' ' +
    fmt(17 + offset) +
    ' S' +
    fmt(w * 0.83) +
    ' ' +
    fmt(4 + offset) +
    ' ' +
    w +
    ' ' +
    fmt(19 + offset) +
    ' L' +
    w +
    ' ' +
    fmt(h - 35 - offset) +
    ' C' +
    fmt(w * 0.83) +
    ' ' +
    fmt(h - 7 - offset) +
    ' ' +
    fmt(w * 0.66) +
    ' ' +
    fmt(h - 54 - offset) +
    ' ' +
    fmt(foot.x) +
    ' ' +
    fmt(foot.y - offset) +
    ' S' +
    fmt(w * 0.16) +
    ' ' +
    fmt(h - 9 - offset) +
    ' 0 ' +
    fmt(h - 35 - offset) +
    ' Z'
  );
}
function heroContour(w, h, offset, attrs = '') {
  const exterior = 'M0 0H' + w + 'V' + h + 'H0Z ';
  const states = [0, 2.5, -2.5, 0].map((v) => exterior + heroWave(w, h, offset + v));
  return (
    '<path d="' +
    states[0] +
    '"' +
    attrs +
    '><animate attributeName="d" values="' +
    states.join(';') +
    '" keyTimes="0;.33;.66;1" calcMode="spline" keySplines=".2 0 .2 1;.2 0 .2 1;.2 0 .2 1" dur="29s" repeatCount="indefinite"/></path>'
  );
}
function heroHorizon(w, h, theme) {
  const palette =
    theme === 'dark' ? ['#182332', '#293e56', '#3b5978'] : ['#e5ebf2', '#b9c9db', '#829fbd'];
  // Draw the complementary contours over the opaque sky, from inner to outer.
  // The moving boundary no longer clips and invalidates the expensive scene.
  return (
    '<g data-hero-horizon="paired-complementary-contours" fill-rule="evenodd">' +
    heroContour(w, h, 0, ' fill="' + palette[2] + '"') +
    heroContour(w, h, -5, ' fill="' + palette[1] + '"') +
    heroContour(w, h, -10, ' fill="' + palette[0] + '"') +
    '</g>'
  );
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
export function createBrandRenderer(model, astronomy, icons, assets) {
  const { I } = model,
    { octicon } = icons;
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
  async function hero(locale, mobile, theme) {
    const w = mobile ? 680 : 1200,
      h = mobile ? 620 : 522,
      cy = mobile ? 448 : 330;
    const mask =
      '<defs><radialGradient id="atelierSky"><stop stop-color="#192E47"/><stop offset=".66" stop-color="#0C1421"/><stop offset="1" stop-color="#05080E"/></radialGradient><radialGradient id="atelierStar"><stop stop-color="white"/><stop offset=".26" stop-color="#C1DEF5"/><stop offset="1" stop-color="#7194B6" stop-opacity="0"/></radialGradient><linearGradient id="atelierFlow"><stop stop-color="#91B8DE"/><stop offset=".48" stop-color="#DFE9F7"/><stop offset="1" stop-color="#8EC5D9"/></linearGradient><linearGradient id="atelierTitle"><stop stop-color="#FFFFFF"/><stop offset=".48" stop-color="#DCEAF8"/><stop offset="1" stop-color="#FFFFFF"/></linearGradient><radialGradient id="atelierTypeVeil"><stop stop-color="#070C14" stop-opacity=".9"/><stop offset="1" stop-color="#070C14" stop-opacity="0"/></radialGradient></defs>';
    let b =
      cosmicDefs +
      mask +
      '<g><rect width="' +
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
    const art = await assets.png('hero-art', theme),
      artWidth = w * (mobile ? 0.94 : 0.75),
      artHeight = mobile ? 248 : 242;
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
    b += text(w / 2, mobile ? 62 : 46, 'RESEARCH & ENGINEERING', ty.small, '#AFC2D8', {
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
    b += text(
      w / 2,
      nameY + (mobile ? 72 : 59),
      I.bio || 'Finding structure. Building systems.',
      ty.body,
      '#E2EAF3',
      { anchor: 'middle', family: serif },
    );
    b += text(
      w / 2,
      nameY + (mobile ? 109 : 89),
      String(I.name || '').toUpperCase(),
      ty.small,
      '#91A8C1',
      { anchor: 'middle', spacing: 3 },
    );
    b += '</g>' + heroHorizon(w, h, theme);
    const foot = heroFoot(w, h);
    b += '<g data-naiwa-home-x="' + fmt(foot.x) + '" data-naiwa-home-y="' + fmt(foot.y) + '"/>';
    return svg(w, h, 'One world of mathematical structures', b);
  }
  // Render native artwork in one optical slot; unknown providers retain a generic globe.
  function brandMark(brand, x, y, size, color) {
    if (brand.nativeSvg)
      return brand.nativeSvg.replace(
        /<svg\b[^>]*>/,
        (root) => root.replace(/\s(?:width|height)="[^"]*"/g, '').replace(
        '<svg ',
        '<svg x="' + fmt(x) + '" y="' + fmt(y) + '" width="' + fmt(size) +
          '" height="' + fmt(size) + '" ',
        ),
      );
    if (brand.path)
      return (
        '<g transform="translate(' +
        fmt(x) +
        ' ' +
        fmt(y) +
        ') scale(' +
        fmt(size / 24) +
        ')"><path d="' +
        esc(brand.path) +
        '" fill="' +
        color +
        '"/></g>'
      );
    return (
      '<g transform="translate(' +
      fmt(x) +
      ' ' +
      fmt(y) +
      ') scale(' +
      fmt(size / 24) +
      ')" fill="none" stroke="' +
      color +
      '" stroke-width="1.6"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20M4.5 6.5h15M4.5 17.5h15"/></g>'
    );
  }
  const identityLinks = [
    { label: 'Personal Website', url: I.blog, kind: 'website' },
    { label: 'GitHub', url: I.profileUrl, kind: 'github' },
    { label: 'ORCID', url: I.orcid?.url, kind: 'orcid' },
    ...(I.social || []).map((v) => ({
      ...v,
      kind: 'social',
      label: v.label || socialBrand(v.provider, v.url).label,
    })),
  ].filter((v) => v.url);
  const uniqueLinks = [...new Map(identityLinks.map((v) => [v.url, v])).values()].map((v) => ({
    ...v,
    artwork: resolveEditorialBrand(v.kind, v.url),
  }));
  const linkKey = (v) =>
    'link-' +
    crypto
      .createHash('sha256')
      .update(v.url + '\0' + v.label)
      .digest('hex')
      .slice(0, 16);
  function linkBadge(v, theme) {
    const t = themes[theme],
      w = Math.ceil(Math.min(308, 46 + units(v.label) * 15)),
      h = 34;
    const accent = nativeBrandColor(v.artwork, t, theme);
    let b =
      '<rect x=".7" y=".7" width="' +
      (w - 1.4) +
      '" height="32.6" rx="7" fill="' +
      t.quiet +
      '" fill-opacity="' +
      (theme === 'dark' ? '.24' : '.38') +
      '" stroke="' +
      t.line +
      '" stroke-opacity=".32"/>';
    b += brandMark(v.artwork, 10, 8, 18, accent);
    b += fitText(36, 22.5, v.label, 15, t.ink, w - 46, { weight: 600 });
    return svg(w, h, v.label, b);
  }
  function identityRail() {
    return railMarkup(
      uniqueLinks,
      (v) =>
        '<a href="' +
        esc(v.url) +
        '"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/' +
        linkKey(v) +
        '-dark.svg"><img src="./assets/atelier/' +
        linkKey(v) +
        '-light.svg" height="34" align="absmiddle" alt="' +
        esc(v.label) +
        '"></picture></a>',
    );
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
      T(l, 'From the unknown, through zero, toward infinity.', '从未知，经零，走向无穷。'),
      ty.note,
      t.muted,
      { anchor: 'middle', italic: true },
    );
    return svg(w, h, T(l, 'Identity', '身份'), b);
  }
  const navKey = (l, id) => 'nav-' + l + '-' + id;
  function navigationBadge(l, id, label, theme) {
    const t = domainTheme(theme, PROFILE_SECTIONS.find((v) => v.id === id)?.domain || id),
      w = Math.ceil(43 + units(label) * 15),
      h = 29,
      x = 14,
      y = 14.5,
      c = t.accent;
    const paths = {
      about: 'M7 8a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M3 22c0-8 16-8 16 0',
      knowledge: 'M3 16L12 4L21 16L3 16 M12 4V22 M3 16L12 22L21 16',
      works: 'M2 8L12 2L22 8L12 14Z M2 8V18L12 24L22 18V8 M12 14V24',
      contributions: 'M4 5L20 19M4 19L20 5M4 5V19M20 5V19',
      evolution: 'M3 21H22M3 21V3M4 17L10 12L15 15L22 5',
      impact: 'M3 21V14H7V21M10 21V8H14V21M17 21V3H21V21',
      english: 'M5 3V21M5 3H20M5 12H16M5 21H20',
      chinese: 'M3 5H21V17H3ZM12 1V23',
    };
    let b =
      '<g transform="translate(6 5) scale(.78)" fill="none" stroke="' +
      c +
      '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[id] +
      '"/></g>';
    b += text(30, 20, label, 15, t.ink, { weight: 550 });
    b += line(4, h - 1, w - 4, h - 1, t.line, 0.6, 0.45);
    return svg(w, h, label, b);
  }
  function navigationPicture(l, id, label, href) {
    const k = navKey(l, id);
    return (
      '<a href="' +
      esc(href) +
      '"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/' +
      k +
      '-dark.svg"><img src="./assets/atelier/' +
      k +
      '-light.svg" height="29" align="absmiddle" alt="' +
      esc(label) +
      '"></picture></a>'
    );
  }
  const languageRail = () =>
    '<p align="center">' +
    navigationPicture('en', 'english', 'English', './README.md') +
    ' &nbsp; ' +
    navigationPicture('zh', 'chinese', '中文', './README.zh-CN.md') +
    '</p>';
  const navRail = (l) =>
    railMarkup(PROFILE_SECTIONS, (v) => navigationPicture(l, v.id, v[l], '#' + v.id));
  function identityMeaning(l, theme, mobile) {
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
      b += text(xx, base, v, size, t.ink, {
        anchor: 'middle',
        weight: 500,
        length: i === 2 ? rad * 2.1 : undefined,
      });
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
    return svg(w, h, T(l, 'Identity geometry', '身份几何'), b);
  }
  function sharedBrand(l) {
    const t = (a, b) => T(l, a, b);
    const nameMeaning = t(
      '**X** stands for the unknown. **ZERO** and **ALEPH** share the letter E, recalling ℵ₀, the cardinality of the natural numbers. In Borges’ story, the Aleph is a point that contains every other point. From the unknown, through zero, toward infinity.',
      '**X** 代表未知量。**ZERO** 与 **ALEPH** 共享字母 E，呼应自然数集合的基数 ℵ₀。博尔赫斯笔下的阿莱夫是包含其他所有点的一点。从未知，经零，走向无穷。',
    );
    return {
      hero: picture('hero-' + l, I.login + ' — ' + I.bio),
      links: identityRail(),
      about: [
        centered(
          t(
            'Mathematical structures provide a common language for nature and engineering. Science discovers and describes these structures; engineering uses them to design and build systems.',
            '数学结构是认识自然与构建工程系统的共同语言。科学发现并描述结构，工程运用结构来设计和构建系统。',
          ),
        ),
        [I.location, I.company, I.hireable ? t('Open to work', '开放合作') : null].filter(Boolean)
          .length
          ? centered(
              '<sub>' +
                [I.location, I.company, I.hireable ? t('Open to work', '开放合作') : null]
                  .filter(Boolean)
                  .map(esc)
                  .join(' · ') +
                '</sub>',
            )
          : '',
        details(
          t('X / ZERO / ALEPH', 'X / ZERO / ALEPH'),
          picture('identity-meaning-' + l, t('X / ZERO / ALEPH', 'X / ZERO / ALEPH')) +
            '\n\n' +
            centered(esc(nameMeaning).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')),
        ),
      ]
        .filter(Boolean)
        .join('\n\n'),
      footer: picture(
        'footer-' + l,
        t('From the unknown, through zero, toward infinity.', '从未知，经零，走向无穷。'),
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
    } else if (id === 'evolution') {
      // Contribution calendar cells with a chronological path and activity peaks.
      const cells = [
        [0, 0, 1, 0, 0],
        [1, 2, 0, 1, 0],
        [0, 1, 2, 2, 1],
        [1, 0, 1, 2, 3],
      ];
      for (let j = 0; j < cells.length; j++)
        for (let i = 0; i < cells[j].length; i++)
          b += B(
            -0.97 + i * 0.38,
            -0.83 + j * 0.37,
            0.29,
            0.29,
            t.accent,
            0.08 + cells[j][i] * 0.19,
            0.045,
          );
      b += pathMark('M-.90 .84L-.51 .60L-.13 .72L.25 .29L.63 -.08L.94 -.57');
      for (const [a, z] of [
        [-0.9, 0.84],
        [-0.13, 0.72],
        [0.25, 0.29],
        [0.94, -0.57],
      ])
        b += C(a, z, 0.065, t.accent);
      b += L(0.94, -0.57, 0.64, -0.57) + L(0.94, -0.57, 0.94, -0.27);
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
      works: ['Papers · repositories · models · datasets', '论文 · 仓库 · 模型 · 数据集'],
      contributions: ['Open-source projects · pull requests', '开源项目 · PR'],
      impact: ['Stars · achievements · workflows', '星标 · 成就 · 工作流'],
      evolution: ['Activity · releases · milestones', '贡献 · 版本 · 里程碑'],
      about: ['Name · mathematics · research interests', '姓名 · 数学 · 研究方向'],
    };
    const h = mobile ? 166 : 150,
      cy = h / 2,
      r = mobile ? 40 : 46,
      x = w - p - r - 8;
    const title = section[l],
      caption = T(l, ...captions[section.id]),
      number = String(index + 1).padStart(2, '0');
    const titleSize = ty.title + Math.round(ty.title * 0.12),
      left = p + Math.round(ty.number * 1.52),
      available = x - r - left - g.group;
    const titleY = cy - Math.round(ty.note * 0.36),
      captionRows = split(caption, available / ty.note);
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
    uniqueLinks,
    linkKey,
    linkBadge,
    footer,
    navKey,
    navigationBadge,
    languageRail,
    navRail,
    identityMeaning,
    sharedBrand,
    chapterArt,
  };
}
