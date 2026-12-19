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
// Frame colours follow content roles. Foreground charts and marks keep
// their original semantic colours, independent of the background.
const surfaceInks = {
  systems: ['#6997c6', '#ce975c'],
  knowledge: ['#b58655', '#967697'],
  relations: ['#40a99a', '#96ae65'],
  impact: ['#cfa03e', '#769dc7'],
  identity: ['#9685c9', '#65a5bb'],
};
// Pairs are ordered for legibility on white and graphite respectively.
// The metal of a frame is independent from the colour keys of its chart.
const frames = {
  systems: { light: '#316693', dark: '#88c4f5',
    ornament: 'M0 0H12L16 4H29L33 0H42M6 4H10M18 0H24',
    corner: 'M0 5H9L14 10H38' },
  knowledge: { light: '#925433', dark: '#ecc389',
    ornament: 'M0 0Q10 0 17 4Q29 -3 42 0M7 4L17 7L30 4',
    corner: 'M0 5Q16 2 21 11Q26 2 42 5M5 10L21 14L37 10' },
  relations: { light: '#197664', dark: '#75d5bd',
    ornament: 'M0 0C11 -12 18 12 30 0Q36 -6 44 0M0 0C11 12 18 -12 30 0Q36 6 44 0',
    corner: 'M0 5C13 5 14 16 24 10S33 5 42 10M0 5Q9 15 19 7T42 10' },
  impact: { light: '#986313', dark: '#f4cc70',
    ornament: 'M0 0H9M12 -3L16 0L12 3L8 0ZM18 0H25M28 -2L31 0L28 2L25 0ZM34 0H44',
    corner: 'M0 5H8L13 10L18 5L23 10L28 5H38M13 10L18 15L23 10M18 2V0' },
  identity: { light: '#6954a0', dark: '#c0acf8',
    ornament: 'M0 0C15 -10 32 7 19 4S21 -8 43 0M0 0Q20 8 37 0',
    corner: 'M0 5C14 5 12 17 23 11S16 3 19 10S37 10 42 10' },
  evolution: { light: '#336d78', dark: '#8bd0db',
    ornament: 'M0 0H11L16 -4V4L21 0H30L33 -3V3L36 0H45',
    corner: 'M0 5H10V9H20V5H30V10H42' },
  health: { light: '#357552', dark: '#84d7a1',
    ornament: 'M0 0H10L14 -3L18 4L23 -5L28 2L31 0H44',
    corner: 'M0 5H12L17 12L23 3L28 10H42' },
};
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
  return pair ? {
    ...themes[theme], accent: pair[0], alt: pair[1], tertiary: pair[2] ?? themes[theme].muted,
    surface: surfaceInks[domain] ?? pair,
    edge: frames[domain][theme], ornament: frames[domain].ornament, corner: frames[domain].corner,
  } : themes[theme];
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

// A shallow, continuous wash. Dense plots keep the centre clear of linework.
function surfaceGradient(id, [ink, foil], strength = 1) {
  const { tint, quiet } = editorialMaterial;
  const stop = (offset, color, opacity) =>
    `<stop offset="${offset}" stop-color="${color}" stop-opacity="${fmt(opacity * strength)}"/>`;
  return `<linearGradient id="${id}" x2="100%" y2="38%">` +
    stop(0, foil, quiet * .75) + stop(.31, ink, tint) +
    stop(.76, ink, quiet) + stop(1, foil, quiet * 1.18) + '</linearGradient>';
}

// Draw in the original viewport so a wide frame never stretches the strokes.
// The star stays between the caption and the outer ring of the chapter glyph.
function engraving(w, h, [ink, foil], chapter) {
  const count = Math.max(4, Math.round(Math.min(w / 32, h / 10)));
  const phase = Math.sin(chapter?.index ?? 0);
  const point = (x, y) => fmt(w * x) + ' ' + fmt(h * y);
  let arcs = '', meridians = '';
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1), y = 1.19 - .94 * t + phase * .14;
    arcs += `M${point(0, 1.06)}C${point(.42, .96 - t * .34)} ${point(.68, y)} ${point(1.08, y - .32)}`;
    if (chapter)
      meridians += `M${point(.5 + .24 * t, 1.05)}Q${point(.26 + .36 * t, .5)} ${point(.78 + .3 * t, -.05)}`;
  }
  const free = w - (chapter?.glyphWidth ?? 0);
  const r = Math.min(h / (chapter ? 13 : 6), free / 16);
  const star = free > h * .5 ?
    `<g transform="translate(${fmt(free * .74)} ${fmt(h * (.35 + phase * .09))}) scale(${fmt(r)})">` +
    '<circle r="3.4" fill="url(#orbit-halo)"/>' +
    `<path fill="${foil}" opacity=".58" d="M-1 0Q-.1-.07 0-1.2Q.1-.07 1 0Q.1.07 0 1.2Q-.1.07-1 0Z"/></g>` : '';
  return `<defs><linearGradient id="orbit-ink"><stop stop-color="${ink}" stop-opacity="0"/>` +
    `<stop offset=".59" stop-color="${ink}" stop-opacity=".36"/><stop offset=".91" stop-color="${foil}" stop-opacity="${chapter ? .12 : .45}"/>` +
    `<stop offset="1" stop-color="${foil}" stop-opacity=".32"/></linearGradient>` +
    `<radialGradient id="orbit-halo"><stop stop-color="${foil}" stop-opacity=".21"/><stop offset="1" stop-color="${foil}" stop-opacity="0"/></radialGradient></defs>` +
    `<g fill="none" stroke="url(#orbit-ink)" stroke-width=".85"><path d="${arcs}"/>` +
    (meridians ? `<path d="${meridians}" opacity=".62"/>` : '') + '</g>' + star;
}

// Each engraving is a half-pattern, reflected around a two-tone lozenge.
// The same drawing fits a card, a chapter crown or a vertical chart spine.
function cartouche(t, x, y, scale = 1, angle = 0) {
  const wing = `<path d="${t.ornament}" stroke="${t.edge}" stroke-width="1.35"/>`;
  return `<g transform="translate(${fmt(x)} ${fmt(y)}) rotate(${angle}) scale(${scale})" fill="none" stroke-linejoin="round">` +
    wing + '<g transform="scale(-1 1)">' + wing + '</g>' +
    `<path d="M-9 0L0 -5L9 0L0 5Z" fill="${t.edge}"/><path d="M-5 0L0 -2.6L5 0L0 2.6Z" fill="${t.surface[1]}"/></g>`;
}

function edgeGradient(id, t) {
  const stop = (x, c) => `<stop offset="${x}" stop-color="${c}"/>`;
  return `<linearGradient id="${id}">` + stop(0, t.edge) + stop(.24, t.accent) +
    stop(.5, t.edge) + stop(.76, t.alt) + stop(1, t.edge) + '</linearGradient>';
}

// Native text reflows freely between two independent rails. Their heights
// are fixed by the HTML image box. Only the long axis stretches.
function nativeEdge(t, w, h, side) {
  const stretch = body => svg(w, h, '', body).replace(' role="img"', ' preserveAspectRatio="none" role="img"');
  if (side === 'record')
    return stretch(`<path d="M0 3H${w}" stroke="${t.edge}" stroke-width="2" opacity=".85"/><path fill="${t.accent}" d="M0 0L5 3L0 6ZM${w} 0l-5 3l5 3Z"/>`);
  const top = side === 'top';
  const cap = `<path d="M2 13V7L13 2H${w/2-89}L${w/2-76} 6H${w/2-62}M${w-2} 13V7L${w-13} 2H${w/2+89}L${w/2+76} 6H${w/2+62}" stroke="url(#rim)" stroke-width="${top ? 2.5 : 1.9}"/>`;
  const tip = `<path fill="${t.edge}" d="M0 13V6L12 .6H116L99 4H15Z"/>` +
    `<path d="M13 11L24 6H77M120 6H193" stroke="${t.alt}" stroke-width="1.2"/>` +
    `<path d="M85 6L94 3L103 6L94 9Z" fill="${top ? t.surface[1] : t.accent}" stroke="${t.edge}" stroke-width=".8"/>`;
  const body = '<defs>' + edgeGradient('rim', t) + '</defs><g fill="none" stroke-linejoin="round"' +
    (side === 'bottom' ? ` transform="translate(0 ${h}) scale(1 -1)"` : '') + '>' + cap +
    tip + `<g transform="translate(${w} 0) scale(-1 1)">${tip}</g>` +
      (top ? cartouche(t, w/2, 6, '1.65 1') :
        `<path d="M${w/2-62} 6h44l18 -5l18 5h44" stroke="${t.edge}" stroke-width="1.6"/>` +
        `<path d="M${w/2-8} 6l8 -3l8 3l-8 3Z" fill="${t.accent}"/>`) + '</g>';
  return stretch(body);
}

function surfaceFrame(w, h, t, { chapter, depth = 0 } = {}) {
  const role = chapter ? 'chapter' : 'panel', F = PROFILE_FRAME_STYLE[role];
  const { inset, cut } = frameContour(w, h, role);
  const X = w - inset, Y = h - inset, inner = inset + F.innerInset;
  const cap = Math.min(F.cornerLength, w * .13, h * .25);
  const outline = frameOutline(inset, inset, X, Y, cut);
  const strength = chapter ? F.quiet / editorialMaterial.quiet : 1 / (1 + depth * F.quiet);
  const id = 'frame-' + role;
  let b = '<defs>' + surfaceGradient(id + '-surface', t.surface, strength) +
    edgeGradient(id + '-rim', t) +
    (chapter ? `<clipPath id="chapter-cut"><path d="${outline}"/></clipPath>` : '') + '</defs>' +
    `<g data-frame-role="${role}" aria-hidden="true" fill="none" stroke-linejoin="round">` +
    `<path d="${outline}" fill="url(#${id}-surface)" stroke="url(#${id}-rim)" stroke-opacity="${chapter ? .98 : .86}" stroke-width="${F.perimeter}"/>`;
  if (chapter) {
    const room = Math.min(w * .48, X - chapter.textEnd);
    if (room > h) {
      b += `<g clip-path="url(#chapter-cut)"><g transform="translate(${fmt(X - room)} 0)">` +
        engraving(room, h, t.surface, chapter) + '</g></g>';
    }
  }
  const liner = frameOutline(inner, inner, w - inner, h - inner, Math.max(2, cut - F.innerInset * .5));
  b += `<path d="${liner}" stroke="${t.edge}" stroke-opacity=".45" stroke-width="1.1"/>`;
  const corner = `<path d="M0 ${fmt(cap)}V${fmt(cut)}L${fmt(cut)} 0H${fmt(cap)}" stroke="${t.edge}" stroke-width="${F.cornerStroke}"/>` +
    `<path d="M5 ${fmt(cut + 12)}L${fmt(cut + 12)} 5L${fmt(cut + 6)} 5L5 ${fmt(cut + 6)}Z" fill="${t.accent}"/>` +
    `<path transform="translate(${fmt(cap)} 0)" d="${t.corner}" stroke="${t.alt}" stroke-width="1.5"/>` +
    dot(cap + 42, 10, 2.5, t.edge);
  for (const dx of [1, -1]) for (const dy of [1, -1])
    b += `<g transform="translate(${dx > 0 ? inset : X} ${dy > 0 ? inset : Y}) scale(${dx} ${dy})">${corner}</g>`;
  // Chart headings can start close to the top. Use only the side gutters there.
  if (chapter) {
    for (const y of [inner + 3, h - inner - 3]) b += cartouche(t, w/2, y, 1.4);
  } else if (h > 2 * (cap + 58)) {
    const scale = Math.min(1.65, (h - 2 * cap) / 135);
    for (const x of [inner + 5, w - inner - 5]) b += cartouche(t, x, h/2, fmt(scale), 90);
  }
  return b + '</g>';
}
function panelFrame(content, theme, domain, depth) {
  const t = domainTheme(theme, domain),
    [, ws, hs] = content.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/),
    w = Number(ws),
    h = Number(hs);
  return content.replace('</style>', '</style>' + surfaceFrame(w, h, t, { depth }));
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
  engraving,
  nativeEdge,
  surfaceFrame,
  panelFrame,
};
