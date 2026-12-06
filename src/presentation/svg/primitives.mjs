import { roundDecimal } from '../../core/numeric.ts';
import { PROFILE_FRAME_STYLE } from '../visual-policy.mjs';
import { esc, num, date, T } from '../typography/format.ts';
import { units, split } from '../typography/measure.ts';
const fmt = (x) => roundDecimal(x, 2);
const themes = {
  dark: {
    ink: '#f1f1f1',
    muted: '#b8b8b8',
    line: '#818181',
    strong: '#e6e6e6',
    accent: '#c7c7c7',
    alt: '#c3b5a2',
    quiet: '#353535',
  },
  light: {
    ink: '#171717',
    muted: '#565656',
    line: '#888888',
    strong: '#303030',
    accent: '#525252',
    alt: '#847563',
    quiet: '#e7e7e7',
  },
};
// Neutral reading surface, with deliberately different semantic accent families.
const domainColors = {
  identity: { dark: ['#c5a9d2', '#e1bb88'], light: ['#866392', '#986b36'] },
  knowledge: { dark: ['#91b9ae', '#d9bc8f'], light: ['#487e70', '#986c38'] },
  systems: { dark: ['#c6ac93', '#a7b9bb'], light: ['#90694b', '#637e80'] },
  relations: { dark: ['#c7a6ce', '#dfb98d'], light: ['#805b91', '#a2703f'] },
  evolution: { dark: ['#99b7a2', '#ddb886'], light: ['#527e62', '#986a38'] },
  impact: { dark: ['#d5b88e', '#a4b8d0'], light: ['#987143', '#567693'] },
  health: { dark: ['#96bfa2', '#d6a09c'], light: ['#427d56', '#a4514a'] },
};
function domainTheme(theme, domain) {
  const pair = domainColors[domain]?.[theme];
  return pair ? { ...themes[theme], accent: pair[0], alt: pair[1] } : themes[theme];
}
const face =
  '-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Noto Sans CJK SC, Microsoft YaHei, Arial, sans-serif';
const serif = face;
// Source units are derived from effective GitHub reading widths, not from each panel independently.
const typography = (mobile) => {
  const ratio = (mobile ? 680 : 1200) / (mobile ? 360 : 760);
  const scale = (x) => Math.round(x * ratio);
  return {
    body: scale(16),
    label: scale(14),
    note: scale(13),
    title: scale(23),
    number: scale(30),
    heading: scale(16),
    small: scale(12),
  };
};
// Optical spacing is expressed in effective reading pixels, then projected into SVG units.
const rhythm = (mobile) => {
  const scale = (v) => Math.round(v * (mobile ? 680 / 360 : 1200 / 760));
  return {
    edge: scale(20),
    fine: scale(3),
    inline: scale(5),
    close: scale(7),
    group: scale(12),
    section: scale(20),
    gutter: scale(18),
    bodyLead: scale(23),
    labelLead: scale(19),
    noteLead: scale(17),
    titleLead: scale(29),
    headingLead: scale(21),
  };
};
const script =
  'Snell Roundhand, Segoe Script, URW Chancery L, Apple Chancery, Brush Script MT, cursive';
const text = (x, y, s, size, fill, opt = {}) =>
  '<text x="' +
  fmt(x) +
  '" y="' +
  fmt(y) +
  '" font-family="' +
  (opt.family || face) +
  '" font-size="' +
  size +
  '" fill="' +
  fill +
  '" font-weight="' +
  (opt.weight || 400) +
  '" font-variant-numeric="tabular-nums" text-anchor="' +
  (opt.anchor || 'start') +
  '"' +
  (opt.spacing ? ' letter-spacing="' + opt.spacing + '"' : '') +
  (opt.length ? ' textLength="' + fmt(opt.length) + '" lengthAdjust="spacingAndGlyphs"' : '') +
  (opt.italic ? ' font-style="italic"' : '') +
  (opt.halo
    ? ' paint-order="stroke fill" stroke="' +
      opt.halo +
      '" stroke-width="3.4" stroke-linejoin="round"'
    : '') +
  '>' +
  esc(s) +
  '</text>';
const line = (x, y, X, Y, color, w = 1, op = 1) =>
  '<path d="M' +
  fmt(x) +
  ' ' +
  fmt(y) +
  'L' +
  fmt(X) +
  ' ' +
  fmt(Y) +
  '" fill="none" stroke="' +
  color +
  '" stroke-width="' +
  w +
  '" opacity="' +
  op +
  '"/>';
const svg = (w, h, title, body) =>
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
  w +
  '" height="' +
  h +
  '" viewBox="0 0 ' +
  w +
  ' ' +
  h +
  '" role="img" aria-label="' +
  esc(title) +
  '" text-rendering="geometricPrecision"><title>' +
  esc(title) +
  '</title><style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>' +
  body +
  '</svg>\n';
const image = (uri, x, y, w, h) =>
  '<image x="' +
  fmt(x) +
  '" y="' +
  fmt(y) +
  '" width="' +
  fmt(w) +
  '" height="' +
  fmt(h) +
  '" xlink:href="' +
  uri +
  '"/>';
// One composition per domain. Geometry and annotation are rendered in a shared coordinate system.
function design(theme, mobile, domain) {
  const w = mobile ? 680 : 1200,
    g = rhythm(mobile),
    p = g.edge,
    t = domainTheme(theme, domain),
    ty = typography(mobile);
  return { w, p, t, ty, g, inner: w - 2 * p };
}
const dot = (x, y, r, color, op = 1) =>
  '<circle cx="' +
  fmt(x) +
  '" cy="' +
  fmt(y) +
  '" r="' +
  fmt(r) +
  '" fill="' +
  color +
  '" opacity="' +
  op +
  '"/>';
const rect = (x, y, w, h, color, op = 1, r = 0) =>
  '<rect x="' +
  fmt(x) +
  '" y="' +
  fmt(y) +
  '" width="' +
  fmt(Math.max(0, w)) +
  '" height="' +
  fmt(Math.max(0, h)) +
  '" rx="' +
  fmt(r) +
  '" fill="' +
  color +
  '" opacity="' +
  op +
  '"/>';
const labelLines = (words, x, y, ty, color, step, opt = {}) =>
  words.map((v, i) => text(x, y + i * step, v, ty, color, opt)).join('');
function seam(d, y) {
  const { w, p, t } = d,
    mid = w / 2;
  const { seam: st } = PROFILE_FRAME_STYLE,
    r = st.nodeRadius,
    k = Math.min(p, mid * 0.15),
    end = w - p;
  const path =
    'M' +
    p +
    ' ' +
    y +
    ' H' +
    fmt(mid - k) +
    ' Q' +
    fmt(mid - k * 0.45) +
    ' ' +
    y +
    ' ' +
    fmt(mid - r * 2) +
    ' ' +
    fmt(y - r) +
    ' L' +
    mid +
    ' ' +
    fmt(y - r * 2) +
    ' L' +
    fmt(mid + r * 2) +
    ' ' +
    fmt(y - r) +
    ' Q' +
    fmt(mid + k * 0.45) +
    ' ' +
    y +
    ' ' +
    fmt(mid + k) +
    ' ' +
    y +
    ' H' +
    end;
  return (
    '<g fill="none" stroke-linejoin="round"><path d="' +
    path +
    '" stroke="' +
    t.line +
    '" stroke-width="' +
    st.stroke +
    '" opacity="' +
    st.opacity +
    '"/><path d="M' +
    fmt(mid - r) +
    ' ' +
    y +
    ' L' +
    mid +
    ' ' +
    fmt(y - r) +
    ' L' +
    fmt(mid + r) +
    ' ' +
    y +
    ' L' +
    mid +
    ' ' +
    fmt(y + r) +
    'Z" stroke="' +
    t.accent +
    '" stroke-width="' +
    st.stroke +
    '" opacity=".85"/></g>'
  );
}
// Transition from the preceding text baseline to the next heading baseline.
// Include the previous descender and the full next line box, rather than confusing a baseline with a box edge.
function nextHeading(d, lastBaseline, lastSize = d.ty.note, gap = d.g.section) {
  return lastBaseline + Math.ceil(lastSize * 0.25) + gap + d.ty.heading;
}
function measureText(d, l, y, title, note) {
  const { p, t, ty, inner, g } = d;
  const titles = split(title, inner / ty.heading),
    notes = split(note, inner / ty.note);
  let b = labelLines(titles, p, y, ty.heading, t.ink, g.headingLead, { weight: 650 });
  const titleBottom = y + (titles.length - 1) * g.headingLead;
  if (!notes.length) return { b, y: titleBottom + g.group };
  const noteY = titleBottom + ty.note + g.close;
  b += labelLines(notes, p, noteY, ty.note, t.muted, g.noteLead);
  return { b, y: noteY + (notes.length - 1) * g.noteLead + g.group };
}
function isometricCube(x, y, a, b, h, t) {
  const A = fmt(x - a),
    B = fmt(x + a),
    X = fmt(x),
    Y = fmt(y),
    U = fmt(y - b),
    D = fmt(y + b),
    H = fmt(y + h),
    DH = fmt(y + b + h);
  return (
    '<g stroke="' +
    t.line +
    '" stroke-width=".7" stroke-linejoin="round"><path d="M' +
    A +
    ' ' +
    Y +
    'L' +
    X +
    ' ' +
    U +
    'L' +
    B +
    ' ' +
    Y +
    'L' +
    X +
    ' ' +
    D +
    'Z" fill="' +
    t.strong +
    '"/><path d="M' +
    A +
    ' ' +
    Y +
    'L' +
    X +
    ' ' +
    D +
    'V' +
    DH +
    'L' +
    A +
    ' ' +
    H +
    'Z" fill="' +
    t.muted +
    '"/><path d="M' +
    X +
    ' ' +
    D +
    'L' +
    B +
    ' ' +
    Y +
    'V' +
    H +
    'L' +
    X +
    ' ' +
    DH +
    'Z" fill="' +
    t.accent +
    '"/></g>'
  );
}
function sectionMetric(d, x, y, v, label, sub = '') {
  const { t, ty, g } = d;
  let b =
    text(x, y, String(v), ty.number, t.ink, { anchor: 'middle', weight: 620 }) +
    text(x, y + ty.label + g.close, label, ty.label, t.muted, { anchor: 'middle' });
  if (sub)
    b += text(x, y + ty.label + g.close + g.noteLead, sub, ty.note, t.muted, { anchor: 'middle' });
  return b;
}
function fitText(x, y, v, size, color, max, opt = {}) {
  return text(x, y, v, size, color, { ...opt, length: units(v) * size > max ? max : undefined });
}
const nativePalette = {
  light: {
    ink: '#1f2328',
    muted: '#59636e',
    border: '#d1d9e0',
    link: '#0969da',
    success: '#1a7f37',
    merged: '#8250df',
    danger: '#cf222e',
    pending: '#9a6700',
  },
  dark: {
    ink: '#e6edf3',
    muted: '#9198a1',
    border: '#3d444d',
    link: '#4493f8',
    success: '#3fb950',
    merged: '#ab7df8',
    danger: '#f85149',
    pending: '#d29922',
  },
};
const iconTone = {
  'git-pull-request': 'success',
  'git-merge': 'merged',
  'git-pull-request-closed': 'danger',
  'check-circle-fill': 'success',
  'x-circle-fill': 'danger',
  clock: 'pending',
};

// Shared perimeter grammar. Relief and accents stay inside the existing
// margin and do not obscure data, change chart dimensions, or add body gaps.
function surfaceFrame(w, h, t, role = 'panel') {
  const F = PROFILE_FRAME_STYLE[role],
    inset = F.inset,
    cut = Math.min(F.cut, h * 0.12, w * 0.045),
    x = inset,
    y = inset,
    X = w - inset,
    Y = h - inset;
  const outline = (a, b, c, d, k) =>
    'M' +
    fmt(a + k) +
    ' ' +
    fmt(b) +
    'H' +
    fmt(c - k) +
    'L' +
    fmt(c) +
    ' ' +
    fmt(b + k) +
    'V' +
    fmt(d - k) +
    'L' +
    fmt(c - k) +
    ' ' +
    fmt(d) +
    'H' +
    fmt(a + k) +
    'L' +
    fmt(a) +
    ' ' +
    fmt(d - k) +
    'V' +
    fmt(b + k) +
    'Z';
  const id = 'frame-' + role,
    inner = inset + F.innerInset,
    ic = Math.max(2, cut - F.innerInset * 0.5);
  const cap = Math.min(F.cornerLength, w * 0.13, h * 0.25),
    edge = F.stroke;
  const corners = [
    'M' +
      fmt(x) +
      ' ' +
      fmt(y + cap) +
      'V' +
      fmt(y + cut) +
      'L' +
      fmt(x + cut) +
      ' ' +
      fmt(y) +
      'H' +
      fmt(x + cap),
    'M' +
      fmt(X - cap) +
      ' ' +
      fmt(Y) +
      'H' +
      fmt(X - cut) +
      'L' +
      fmt(X) +
      ' ' +
      fmt(Y - cut) +
      'V' +
      fmt(Y - cap),
  ];
  const defs =
    '<defs><linearGradient id="' +
    id +
    '-surface" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="' +
    t.accent +
    '" stop-opacity="' +
    F.tint +
    '"/><stop offset=".26" stop-color="' +
    t.quiet +
    '" stop-opacity="' +
    F.quiet +
    '"/><stop offset=".78" stop-color="' +
    t.quiet +
    '" stop-opacity="' +
    F.quiet * 0.45 +
    '"/><stop offset="1" stop-color="' +
    t.alt +
    '" stop-opacity="' +
    F.tint * 0.7 +
    '"/></linearGradient><linearGradient id="' +
    id +
    '-edge" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="' +
    t.line +
    '" stop-opacity="' +
    F.edgeOpacity +
    '"/><stop offset=".50" stop-color="' +
    t.line +
    '" stop-opacity="' +
    F.edgeOpacity * 0.52 +
    '"/><stop offset="1" stop-color="' +
    t.line +
    '" stop-opacity="' +
    F.edgeOpacity +
    '"/></linearGradient></defs>';
  let b =
    defs +
    '<g data-frame-role="' +
    role +
    '" aria-hidden="true" fill="none" stroke-linejoin="round">';
  b +=
    '<path d="' +
    outline(x, y, X, Y, cut) +
    '" fill="url(#' +
    id +
    '-surface)" stroke="url(#' +
    id +
    '-edge)" stroke-width="' +
    edge +
    '"/>';
  b +=
    '<path d="' +
    outline(inner, inner, w - inner, h - inner, ic) +
    '" stroke="' +
    t.line +
    '" stroke-opacity="' +
    F.innerOpacity +
    '" stroke-width=".65"/>';
  b +=
    '<path d="' +
    corners.join(' ') +
    '" stroke="' +
    t.accent +
    '" stroke-opacity="' +
    F.cornerOpacity +
    '" stroke-width="' +
    F.cornerStroke +
    '" stroke-linecap="round"/>';
  const q = cap + cut * 0.42;
  b +=
    dot(x + q, y, 1.35, t.accent, F.cornerOpacity) +
    dot(X - q, Y, 1.35, t.alt, F.cornerOpacity * 0.85);
  return b + '</g>';
}
function panelFrame(content, theme, domain) {
  const t = domainTheme(theme, domain),
    [, ws, hs] = content.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/),
    w = Number(ws),
    h = Number(hs);
  return content.replace('</style>', '</style>' + surfaceFrame(w, h, t));
}

export {
  esc,
  num,
  date,
  T,
  fmt,
  themes,
  domainTheme,
  face,
  serif,
  typography,
  rhythm,
  script,
  text,
  line,
  svg,
  units,
  split,
  image,
  design,
  dot,
  rect,
  labelLines,
  seam,
  nextHeading,
  measureText,
  isometricCube,
  sectionMetric,
  fitText,
  nativePalette,
  iconTone,
  surfaceFrame,
  panelFrame,
};
