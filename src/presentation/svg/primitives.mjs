import { roundDecimal } from '../../core/numeric.ts';
import { frameContour, PROFILE_FRAME_STYLE, nativeReadingWidth } from '../visual-policy.mjs';
import { esc, num, date } from '../typography/format.ts';
import { msg } from '../typography/messages.ts';
import { units, split, labelUnits, textDirection } from '../typography/measure.ts';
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
const worksColors = { dark: ['#c6ac93', '#a7b9bb'], light: ['#90694b', '#637e80'] };
const domainColors = {
  identity: { dark: ['#c4c8ce', '#aab9b4'], light: ['#646b75', '#526f68'] },
  knowledge: worksColors,
  systems: worksColors,
  relations: { dark: ['#91b9ae', '#b7c5a1', '#d4b99b'], light: ['#487e70', '#667d46', '#906b49'] },
  evolution: { dark: [worksColors.dark[0], '#99b7a2'], light: [worksColors.light[0], '#527e62'] },
  impact: { dark: ['#e2d197', '#a4b8d0'], light: ['#8c792d', '#567693'] },
  health: { dark: [worksColors.dark[0], '#96bfa2'], light: [worksColors.light[0], '#427d56'] },
};
function domainTheme(theme, domain) {
  const pair = domainColors[domain]?.[theme];
  return pair ? { ...themes[theme], accent: pair[0], alt: pair[1], tertiary: pair[2] ?? themes[theme].muted } : themes[theme];
}
const face =
  '-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Noto Sans CJK SC, Noto Sans Arabic, Microsoft YaHei, Arial, sans-serif';
const serif = face;
// Source units are derived from effective GitHub reading widths, not from each panel independently.
const referenceGeometry = mobile => mobile ? {source:680, reading:360} : {source:1200, reading:760};
const typography = (mobile) => {
  const {source,reading} = referenceGeometry(mobile);
  const ratio = source/reading;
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
  const {source,reading} = referenceGeometry(mobile);
  const scale = (v) => Math.round(v * source/reading);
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
const text = (x, y, s, size, fill, opt = {}) => {
  const rtl = textDirection(s) === 'rtl';
  const physicalAnchor = opt.anchor || 'start';
  const anchor = rtl && physicalAnchor !== 'middle'
    ? physicalAnchor === 'start' ? 'end' : 'start'
    : physicalAnchor;
  return '<text x="' +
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
  anchor +
  '"' +
  (rtl ? ' direction="rtl" unicode-bidi="isolate"' : '') +
  (opt.spacing ? ' letter-spacing="' + opt.spacing + '"' : '') +
  (opt.length ? ' textLength="' + fmt(opt.length) + '" lengthAdjust="' + (opt.lengthAdjust || 'spacingAndGlyphs') + '"' : '') +
  (opt.italic ? ' font-style="italic"' : '') +
  (opt.halo
    ? ' paint-order="stroke fill" stroke="' +
      opt.halo +
      '" stroke-width="3.4" stroke-linejoin="round"'
    : '') +
  '>' +
  esc(s) +
  '</text>';
};
// Data marks expose their authored horizontal coordinate to the habitat
// planner. The coordinate is metadata, not a new graphical obstruction.
const dataMark = (x, label, body) =>
  '<g data-naiwa-interest-x="' + fmt(x) + '"><title>' + esc(label) + '</title>' + body + '</g>';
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
function design(theme, mobile, domain, quoteDepth) {
  const {source,reading} = referenceGeometry(mobile);
  const w = Math.floor(source * Math.min(1,nativeReadingWidth(mobile?'mobile':'desktop',quoteDepth)/reading)),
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
// Micro-relief inherits the established surface material.
const editorialMaterial = PROFILE_FRAME_STYLE.panel;
function metalGradient(id, color) {
  const { edgeOpacity, cornerOpacity } = editorialMaterial;
  return '<linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop stop-color="' + color +
    '" stop-opacity="' + fmt(cornerOpacity) + '"/><stop offset=".25" stop-color="' +
    color + '"/><stop offset="1" stop-color="' + color + '" stop-opacity="' +
    fmt(1 - edgeOpacity / 2) + '"/></linearGradient>';
}
function reliefBar(x, y, w, h, color, t, fill = color) {
  if (w <= 0) return '';
  const s = Math.min(editorialMaterial.stroke, h / 5, w / 2);
  return rect(x, y, w, h, fill, 1 - editorialMaterial.tint, Math.min(h / 2, w / 2)) +
    line(x, y + s, x + w, y + s, t.strong, s / 2, editorialMaterial.edgeOpacity) +
    line(x + w - s / 2, y, x + w - s / 2, y + h, color, s, editorialMaterial.cornerOpacity);
}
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
// Transition from the preceding text baseline to the next heading baseline.
// Include the previous descender and the full next line box, rather than confusing a baseline with a box edge.
function nextHeading(d, lastBaseline, lastSize = d.ty.note, gap = d.g.section) {
  return lastBaseline + Math.ceil(lastSize * 0.25) + gap + d.ty.heading;
}
function measureText(d, l, y, title, note) {
  const { p, t, ty, inner, g } = d;
  const titles = split(title, inner / ty.heading, labelUnits),
    notes = split(note, inner / ty.note, labelUnits);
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
  const width = labelUnits(v) * size;
  // Preserve the font's native aspect ratio in all scripts.
  return text(x, y, v, width > max ? size * max / width : size, color, opt);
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


export const frameOutline = (a, b, c, d, k) =>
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

// Carry both domain pigments through the reading area, with a quieter centre.
function surfaceGradient(id, start, end, material = editorialMaterial) {
  const { quiet, tint } = material;
  return `<linearGradient id="${id}" x2="100%" y2="100%">` +
    `<stop stop-color="${start}" stop-opacity="${quiet}"/>` +
    `<stop offset=".38" stop-color="${start}" stop-opacity="${tint}"/>` +
    `<stop offset=".68" stop-color="${end}" stop-opacity="${tint}"/>` +
    `<stop offset="1" stop-color="${end}" stop-opacity="${quiet}"/></linearGradient>`;
}

// Shared perimeter grammar. Relief and accents stay inside the existing
// margin and do not obscure data, change chart dimensions, or add body gaps.
function surfaceFrame(w, h, t, role = 'panel') {
  const F = PROFILE_FRAME_STYLE[role],
    { inset, cut } = frameContour(w, h, role),
    x = inset,
    y = inset,
    X = w - inset,
    Y = h - inset;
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
    '<defs>' + surfaceGradient(id + '-surface', t.accent, t.alt, F) +
    '<linearGradient id="' + id +
    '-edge" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="' +
    t.accent +
    '" stop-opacity="' +
    F.edgeOpacity +
    '"/><stop offset=".50" stop-color="' +
    t.line +
    '" stop-opacity="' +
    F.edgeOpacity * 0.52 +
    '"/><stop offset="1" stop-color="' +
    t.alt +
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
    frameOutline(x, y, X, Y, cut) +
    '" fill="url(#' +
    id +
    '-surface)" stroke="url(#' +
    id +
    '-edge)" stroke-width="' +
    edge +
    '"/>';
  b +=
    '<path d="' +
    frameOutline(inner, inner, w - inner, h - inner, ic) +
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
  msg,
  fmt,
  themes,
  domainTheme,
  face,
  serif,
  typography,
  rhythm,
  script,
  text,
  dataMark,
  line,
  svg,
  units,
  split,
  image,
  design,
  dot,
  rect,
  labelLines,
  nextHeading,
  measureText,
  isometricCube,
  sectionMetric,
  fitText,
  nativePalette,
  editorialMaterial,
  metalGradient,
  reliefBar,
  surfaceGradient,
  surfaceFrame,
  panelFrame,
};
