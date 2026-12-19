import { msg } from '../typography/messages.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PROFILE_TYPOGRAPHY } from '../visual-policy.mjs';
import { octicon } from '../icons/render.mjs';
import { resourceGlyph, resourceGlyphDefs } from '../../naiwa/world/resources.mjs';
import { readFileSync } from 'node:fs';
import { hash } from '../../core/hash.ts';
import { traceEntries, traceBands } from './visitor-markup.mjs';
import { labelUnits } from '../typography/measure.ts';
import {
  design,
  surfaceGradient,
  text,
  svg,
  line,
  rect,
  fitText,
  image,
  split,
  units,
  labelLines,
  fmt,
  dot,
} from '../svg/primitives.mjs';
import { giftKinds } from '../../domain/visitor/state.mjs';
// A lightweight, localized editorial scene. It displays positive evidence,
// never substitutes a zero-filled technical dashboard for colony life.
export function colonyLifeArt(l, theme, life) {
  const d = colonyTheme(theme, true),
    { w, p, t, ty, g, inner } = d;
  const L = (key, params) => msg(l, key, params);
  const heading = L("text.a-little-life-unfolding");
  const palette = portraitGeometry.palette;
  const titleSize = ty.heading,
    bodySize = ty.label;
  let y = p + titleSize,
    b = text(p, y, heading, titleSize, t.ink, { weight: 650 });
  const note = (message, color = t.muted, weight = 400) => {
    const rows = split(message, inner / bodySize);
    y += g.bodyLead;
    b += labelLines(rows, p, y, bodySize, color, g.labelLead, { weight });
    y += (rows.length - 1) * g.labelLead;
  };
  y += g.noteLead;
  b += text(p, y, L("text.published-simulation") + ' · ' + life.date, ty.small, t.muted);
  if (life.population)
    note(
      L("colony.population", { count: life.population }),
      t.ink,
      550,
    );
  if (life.places)
    note(
      L("colony.places", { count: life.places }),
    );
  if (life.encounters)
    note(
      L("colony.encounters", { count: life.encounters }),
    );
  if (life.relationships)
    note(
      L("colony.relationships", { count: life.relationships }),
    );
  if (life.learned)
    note(
      L("colony.learned", { count: life.learned }),
    );
  const activity = [
    ['visitors', L("text.visitors")],
    ['comments', L("text.comments")],
    ['reactions', L("text.reactions")],
  ].filter(([k]) => life[k] > 0);
  if (activity.length) {
    y += g.group;
    b += line(p, y, w - p, y, t.line, 1, 0.32);
    note(
      L("text.visitor-traces") +
        activity.map(([k, label]) => life[k] + ' ' + label).join(' · '),
      t.ink,
    );
  }
  if (life.gifts.length) {
    y += g.group;
    b += line(p, y, w - p, y, t.line, 1, 0.32);
    note(L("text.gifts-from-visitors"), t.ink, 650);
    const statuses = {
      placed: L("text.placed"),
      visited: L("text.discovered"),
      worn: L("text.worn"),
      consumed: L("text.consumed"),
    };
    for (const gift of life.gifts) {
      const entry = giftKinds.find((v) => v[0] === gift.kind),
        name = entry ? msg(l, entry[2]) : gift.kind;
      const detail = [
        ...Object.entries(gift.status)
          .filter(([, n]) => n > 0)
          .map(([k, n]) => n + ' ' + statuses[k]),
        ...(gift.pending ? [gift.pending + ' ' + L("text.recognized")] : []),
      ].join(' · ');
      y += g.bodyLead;
      b += resourceGlyph(gift.kind, p + ty.heading / 2, y + ty.heading * 0.15, ty.heading);
      const x = p + ty.heading + g.close;
      b += text(x, y, name + ' · ' + gift.count, bodySize, t.ink, { weight: 600 });
      if (detail) {
        const rows = split(detail, (w - p - x) / ty.small);
        y += g.noteLead;
        b += labelLines(rows, x, y, ty.small, t.muted, g.noteLead);
        y += (rows.length - 1) * g.noteLead;
      }
    }
  } else {
    y += g.group;
    b += line(p, y, w - p, y, t.line, 1, 0.32);
    note(L("text.a-place-is-waiting-for-the-first-visitor"));
  }
  const h = Math.ceil(y + p),
    inset = g.fine / 2;
  const frame =
    '<defs>' + surfaceGradient('colony-paper', t.surface) + '</defs>' +
    '<rect data-frame-role="colony" x="' +
    inset +
    '" y="' +
    inset +
    '" width="' +
    (w - 2 * inset) +
    '" height="' +
    (h - 2 * inset) +
    '" rx="' +
    g.section +
    '" fill="url(#colony-paper)" stroke="' +
    palette.body +
    '" stroke-opacity=".58" stroke-width="1.5"/>';
  return svg(w, h, L("text.colony-life"), resourceGlyphDefs + frame + b);
}

const portrait = readFileSync(
  new URL('../../../assets/naiwa/living-traces-original.webp', import.meta.url),
);
const portraitGeometry = JSON.parse(
  readFileSync(
    new URL('../../../assets/naiwa/living-traces-original.json', import.meta.url),
    'utf8',
  ),
);
const portraitRaster = JSON.parse(
  readFileSync(new URL('../../../assets/naiwa/appearance.json', import.meta.url), 'utf8'),
).raster;
export const portraitInput = hash(
  portrait.toString('base64') + JSON.stringify([portraitGeometry, portraitRaster.devicePixelRatio]),
);
const portraitUri = 'data:image/webp;base64,' + portrait.toString('base64'),
  portraitCache = new Map();
const runEncoder = promisify(execFile);
// The renderer shares one resized master across the mutually clipped tiles.
// Keep only the raster pixels that can contribute to each tile, including
// the reconstruction guard, and restore their exact original scene position.
const portraitEncoder = [
  'from PIL import Image',
  'import sys, io, base64, json, math',
  'source = open(sys.argv[1], "rb").read()',
  'im = Image.open(io.BytesIO(source)).convert("RGBA")',
  'def encode(image):',
  '    b = io.BytesIO()',
  '    image.save(b, "WEBP", lossless=True, method=6, exact=True)',
  '    return b.getvalue()',
  'im.thumbnail((int(sys.argv[2]), int(sys.argv[3])), Image.Resampling.LANCZOS)',
  'data = encode(im)',
  'if len(data) >= len(source):',
  '    data = source',
  '    im = Image.open(io.BytesIO(source)).convert("RGBA")',
  'w, h = im.size',
  'portrait, canvas, tiles = json.loads(sys.argv[4])',
  'px, py, pw, ph = portrait',
  'scale = min(pw / w, ph / h)',
  'ox, oy = px + (pw - w * scale) / 2, py + (ph - h * scale) / 2',
  // Lanczos has three lobes. Account for both display scaling and interpolation.
  'guard = math.ceil(3 * max(1, 1 / (scale * canvas)))',
  'result = {}',
  'for key, left, top, right, bottom in tiles:',
  '    box = (max(0, math.floor((left - ox) / scale) - guard),',
  '           max(0, math.floor((top - oy) / scale) - guard),',
  '           min(w, math.ceil((right - ox) / scale) + guard),',
  '           min(h, math.ceil((bottom - oy) / scale) + guard))',
  '    x, y, X, Y = box',
  '    if X <= x or Y <= y:',
  '        continue',
  '    crop = encode(im.crop(box)) if box != (0, 0, w, h) else data',
  '    if len(crop) >= len(data):',
  '        crop, box = data, (0, 0, w, h)',
  '    result[key] = [base64.b64encode(crop).decode("ascii"), box]',
  'print(json.dumps([w, h, result], separators=(",", ":")))',
].join('\n');

function portraitDelivery(mobile, layout, part) {
  const p = layout.portrait,
    canvas = PROFILE_TYPOGRAPHY.renderedWidth[mobile ? 'mobile' : 'desktop'] / layout.d.w,
    ratio = canvas * portraitRaster.devicePixelRatio;
  const width = Math.max(1, Math.min(portraitGeometry.width, Math.ceil(p.w * ratio))),
    height = Math.max(1, Math.min(portraitGeometry.height, Math.ceil(p.h * ratio)));
  const tiles = layout.slices
    .filter((v) =>
      p.y + p.h > v.top && p.y < v.end &&
      p.x + p.w > v.left && p.x < v.left + v.pixels)
    .map((v) => [v.key, v.left, v.top, v.left + v.pixels, v.end]);
  const geometry = [[p.x, p.y, p.w, p.h], canvas, tiles],
    key = JSON.stringify([width, height, geometry]);
  if (!portraitCache.has(key))
    portraitCache.set(
      key,
      runEncoder(
        'python',
        [
          '-c', portraitEncoder,
          fileURLToPath(new URL('../../../assets/naiwa/living-traces-original.webp', import.meta.url)),
          String(width), String(height), JSON.stringify(geometry),
        ],
        { maxBuffer: Math.max(1024 * 1024, portraitUri.length * (tiles.length + 1)) },
      ).then(({ stdout }) => JSON.parse(stdout)),
    );
  return portraitCache.get(key).then(([w, h, crops]) => {
    const crop = crops[part.key];
    if (!crop) return '';
    const [payload, [x, y, X, Y]] = crop;
    const scale = Math.min(p.w / w, p.h / h);
    return image(
      'data:image/webp;base64,' + payload,
      p.x + (p.w - w * scale) / 2 + x * scale,
      p.y + (p.h - h * scale) / 2 + y * scale,
      (X - x) * scale, (Y - y) * scale,
    );
  });
}
const avatars = new Map();
async function avatarFor(actor) {
  if (!actor) return null;
  if (!avatars.has(actor))
    avatars.set(
      actor,
      (async () => {
        try {
          const r = await fetch('https://avatars.githubusercontent.com/u/' + actor + '?s=64&v=4', {
            signal: AbortSignal.timeout(8000),
          });
          const type = r.headers.get('content-type')?.split(';')[0];
          if (!r.ok || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type))
            return null;
          return (
            'data:' + type + ';base64,' + Buffer.from(await r.arrayBuffer()).toString('base64')
          );
        } catch {
          return null;
        }
      })(),
    );
  return avatars.get(actor);
}
// Character-derived pigments; the same pigment changes luminance rather
// than hue across display themes. Neutral text retains shared typography.
const blend = (a, b, f) =>
  '#' +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
function colonyTheme(theme, mobile) {
  const d = design(theme, mobile),
    base = d.t,
    dark = theme === 'dark',
    p = portraitGeometry.palette;
  return {
    ...d,
    t: {
      ...base,
      ink: blend(base.ink, dark ? p.light : p.shadow, 0.09),
      muted: blend(base.muted, dark ? p.light : p.shadow, 0.14),
      accent: blend(base.ink, dark ? p.light : p.shadow, dark ? 0.77 : 0.66),
      line: p.body,
      quiet: blend(base.quiet, p.body, 0.16),
      pigment: p,
      surface: [dark ? p.light : p.shadow, p.body],
    },
  };
}
// A single organic enclosure: rounded perimeter, warm diffuse habitat
// light and a ground plane derived from the actual portrait bounds.
function colonyFrame(d, h, p) {
  const { w, g, t } = d,
    r = g.section,
    inset = g.fine / 2,
    x = inset,
    y = inset,
    W = w - 2 * inset,
    H = h - 2 * inset;
  const cx = (p.x + p.w / 2) / w,
    cy = (p.y + p.h * 0.47) / h,
    rx = (p.w + g.gutter * 2) / w;
  return (
    '<defs>' + surfaceGradient('colony-paper', t.surface) +
    '<radialGradient id="colony-warmth" cx="' +
    fmt(cx) +
    '" cy="' +
    fmt(cy) +
    '" r="' +
    fmt(Math.max(rx, 0.2)) +
    '" gradientTransform="translate(0 ' +
    fmt(cy) +
    ') scale(1 ' +
    fmt(w / h) +
    ') translate(0 -' +
    fmt(cy) +
    ')"><stop stop-color="' +
    t.pigment.light +
    '" stop-opacity=".14"/><stop offset="1" stop-color="' +
    t.pigment.light +
    '" stop-opacity="0"/></radialGradient><linearGradient id="colony-edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="' +
    t.pigment.light +
    '" stop-opacity=".72"/><stop offset=".55" stop-color="' +
    t.pigment.body +
    '" stop-opacity=".38"/><stop offset="1" stop-color="' +
    t.pigment.shadow +
    '" stop-opacity=".58"/></linearGradient><radialGradient id="colony-shadow"><stop stop-color="' +
    t.pigment.shadow +
    '" stop-opacity=".32"/><stop offset="1" stop-color="' +
    t.pigment.shadow +
    '" stop-opacity="0"/></radialGradient></defs>' +
    '<rect data-frame-role="colony" x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    W +
    '" height="' +
    H +
    '" rx="' +
    r +
    '" fill="url(#colony-paper)" stroke="url(#colony-edge)" stroke-width="1.5"/>' +
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    W +
    '" height="' +
    H +
    '" rx="' +
    r +
    '" fill="url(#colony-warmth)"/>' +
    '<ellipse cx="' +
    fmt(p.x + p.w / 2) +
    '" cy="' +
    fmt(p.y + p.h - g.fine / 2) +
    '" rx="' +
    fmt(p.w * 0.57) +
    '" ry="' +
    fmt(g.close) +
    '" fill="url(#colony-shadow)"/>'
  );
}
// Each logical row shares the global card geometry. Crop only at semantic
// boundaries; one link per action tile, never over explanatory artwork.
export function traceCardLayout(l, theme, mobile, s) {
  const d = colonyTheme(theme, mobile),
    { w, p, t, ty, g } = d,
    entries = traceEntries(l, s);
  const portraitW = Math.round(ty.heading * (mobile ? 3.3 : 4.5)),
    x = p + portraitW + g.group,
    right = w - p,
    span = right - x;
  const lines = (v, size, width = span) => split(v, Math.max(1, width / size), labelUnits);
  const slices = [];
  let top = 0;
  const emit = (band, end, body, avatar = null) => {
    end = Math.ceil(Math.max(end, top + g.bodyLead + g.inline));
    let percent = 0;
    for (const tile of band.tiles) {
      const left = (w * percent) / 100;
      percent += tile.width;
      slices.push({
        ...tile,
        left,
        pixels: (w * percent) / 100 - left,
        top,
        end,
        body,
        avatar: tile.key.endsWith('-identity') ? avatar : null,
      });
    }
    top = end;
  };
  const actionBox = (left, r, y, h, label, primary = false) => {
    const bw = r - left,
      icon = primary ? ty.label : 0,
      fs = primary ? ty.note : ty.note;
    const pad = g.inline,
      ink = t.accent,
      baseline = y + (h + fs * 0.71) / 2;
    const content = labelUnits(label) * fs + (primary ? icon + pad : 0);
    let tx = left + (bw - content) / 2;
    let art = rect(left + 1, y + 1, bw - 2, h - 2, t.surface[0], primary ? 0.12 : 0.04, g.close);
    art +=
      '<rect x="' +
      fmt(left + 1) +
      '" y="' +
      fmt(y + 1) +
      '" width="' +
      fmt(bw - 2) +
      '" height="' +
      fmt(h - 2) +
      '" rx="' +
      fmt(g.close) +
      '" stroke="' +
      ink +
      '" stroke-opacity="' +
      (primary ? 0.75 : 0.38) +
      '" fill="none" stroke-width="1.4"/>';
    if (primary) {
      const iy = y + h / 2 - icon / 2;
      art += octicon('comment', tx, iy, icon, ink);
      tx += icon + pad;
    }
    return art + fitText(tx, baseline, label, fs, ink, Math.max(1,r-tx-pad), { weight: 650 });
  };
  for (const e of entries) {
    const bands = traceBands(e);
    if (e.key === 'intro') {
      let y = top + p + ty.heading,
        body = text(x, y, e.title, ty.heading, t.ink, { weight: 650 });
      y += ty.note + g.inline;
      const description = lines(e.description, ty.note);
      body += labelLines(description, x, y, ty.note, t.muted, g.noteLead);
      y += (description.length - 1) * g.noteLead + g.close;
      body += line(x, y, right, y, t.line, 1, 0.34);
      emit(bands[0], y + g.close, body);
      const left = w * 0.6,
        r = w * 0.96,
        meta = [e.count, e.reactions].filter(Boolean).join(' · ');
      const m = lines(meta, ty.note, left - x - g.inline),
        h = Math.max(ty.label + 2 * g.close, m.length * g.noteLead);
      y = top + h / 2 + (ty.note - (m.length - 1) * g.noteLead) * 0.5;
      body =
        labelLines(m, x, y, ty.note, t.muted, g.noteLead) +
        actionBox(left, r, top, h, e.action, true);
      emit(bands[1], top + h, body);
      y = top + g.labelLead;
      body = text(x, y, e.inviteLabel, ty.small, t.muted);
      y += g.labelLead + g.close;
      const icon = ty.label,
        spacing = g.close,
        items = e.invitations.map((a) => ({
          ...a,
          width: icon + g.inline + labelUnits(a.label) * ty.label,
        }));
      const total = items.reduce((n, a) => n + a.width, 0) + spacing * (items.length - 1),
        columns = Math.ceil(items.length / Math.max(1, Math.ceil(total / span)));
      let ix = x,
        n = 0;
      for (const a of items) {
        if (n && (n >= columns || ix + a.width > right)) {
          ix = x;
          n = 0;
          y += g.bodyLead + g.close;
        }
        body +=
          resourceGlyph(a.kind, ix + icon / 2, y + icon * 0.15, icon) +
          text(ix + icon + g.inline, y, a.label, ty.label, t.ink, { weight: 540 });
        ix += a.width + spacing;
        n++;
      }
      if (e.empty) {
        y += g.bodyLead + g.close;
        const msg = lines(e.empty, ty.body);
        body += labelLines(msg, x, y, ty.body, t.muted, g.bodyLead);
        y += (msg.length - 1) * g.bodyLead + p;
      } else y += g.group;
      emit(
        bands[2],
        Math.max(
          y,
          e.empty
            ? 2 * p +
                Math.min(
                  ty.heading * 7.4,
                  (portraitW * portraitGeometry.height) / portraitGeometry.width,
                )
            : y,
        ),
        body,
      );
    } else if (e.key === 'more') {
      const h = ty.note + g.close * 2,
        body = actionBox(w * 0.6, w * 0.96, top + g.close, h, e.action);
      emit(bands[0], top + g.close + h + p, body);
    } else {
      const start = top + g.group,
        size = ty.heading + g.close,
        ax = x + size / 2,
        ay = start + size / 2,
        tx = x + size + g.close;
      const avatar = { actor: e.actor, login: e.login, x: ax, y: ay, size };
      const name = '@' + e.login + (e.owner ? ' · ' + e.owner : ''),
        names = lines(name, ty.label, w * 0.76 - tx - g.inline);
      const dates = lines(e.date, ty.small, w * 0.24 - p - g.inline);
      const y = start + ty.label,
        body =
          line(x + g.inline, top, right - g.inline, top, t.line, 1, 0.22) +
          labelLines(names, tx, y, ty.label, t.accent, g.labelLead, { weight: 650 }) +
          labelLines(dates, right, y, ty.small, t.muted, g.noteLead, { anchor: 'end' });
      emit(
        bands[0],
        Math.max(
          start + size,
          y + (names.length - 1) * g.labelLead,
          y + (dates.length - 1) * g.noteLead,
        ) + g.inline,
        body,
        avatar,
      );
      const summary = lines(e.summary, ty.body, right - tx),
        sy = top + ty.body;
      emit(
        bands[1],
        sy + (summary.length - 1) * g.bodyLead + g.close,
        labelLines(summary, tx, sy, ty.body, t.ink, g.bodyLead),
      );
      const feedback = e.feedback.length
        ? e.feedbackLabel + ': ' + e.feedback.map((f) => f.label).join(' · ')
        : '';
      const meta = [e.context, e.reactions, feedback].filter(Boolean).join(' · '),
        left = w * 0.76,
        r = w * 0.96;
      const icon = e.feedback.length === 1 && !e.context && !e.reactions ? ty.small : 0,
        mx = tx + (icon ? icon + g.inline : 0);
      const rows = meta ? lines(meta, ty.small, left - mx - g.inline) : [],
        h = Math.max(ty.note + g.close, rows.length * g.noteLead);
      const my = top + (h + ty.small - (rows.length - 1) * g.noteLead) / 2;
      let response = labelLines(
        rows,
        mx,
        my,
        ty.small,
        e.feedback.length ? t.accent : t.muted,
        g.noteLead,
      );
      if (icon) response += resourceGlyph(e.feedback[0].kind, tx + icon / 2, my + icon * 0.15, icon);
      response += actionBox(left, r, top, h, e.action);
      emit(bands[2], top + h + g.group + (e === entries.at(-1) ? g.close : 0), response);
    }
  }
  const h = top,
    aspect = portraitGeometry.height / portraitGeometry.width;
  const ph = Math.min(h - 2 * p, ty.heading * 7.4, portraitW * aspect),
    pw = ph / aspect;
  const px = p + (portraitW - pw) / 2,
    py = Math.min((h - ph) / 2, p + g.close);
  return { d, slices, h, portrait: { x: px, y: py, w: pw, h: ph } };
}
export async function traceCardArt(
  l,
  theme,
  mobile,
  s,
  key,
  layout = traceCardLayout(l, theme, mobile, s),
) {
  const { d, slices, h, portrait: p } = layout,
    { w, t, ty } = d,
    part = slices.find((v) => v.key === key);
  let body = resourceGlyphDefs + colonyFrame(d, h, p);
  if (
    p.y + p.h > part.top &&
    p.y < part.end &&
    p.x + p.w > part.left &&
    p.x < part.left + part.pixels
  )
    body += await portraitDelivery(mobile, layout, part);
  body += part.body;
  if (part.avatar) {
    const a = part.avatar,
      r = a.size / 2,
      uri = await avatarFor(a.actor),
      id = 'visitor-avatar';
    if (uri)
      body +=
        '<defs><clipPath id="' +
        id +
        '"><circle cx="' +
        fmt(a.x) +
        '" cy="' +
        fmt(a.y) +
        '" r="' +
        fmt(r) +
        '"/></clipPath></defs><g clip-path="url(#' +
        id +
        ')">' +
        image(uri, a.x - r, a.y - r, a.size, a.size) +
        '</g>';
    else
      body +=
        dot(a.x, a.y, r, t.quiet) +
        text(a.x, a.y + ty.small * 0.34, a.login.slice(0, 1).toUpperCase(), ty.small, t.muted, {
          anchor: 'middle',
          weight: 650,
        });
  }
  return svg(
    part.pixels,
    part.end - part.top,
    key,
    '<defs><clipPath id="trace-viewport"><rect width="' + fmt(part.pixels) +
      '" height="' + fmt(part.end - part.top) + '"/></clipPath></defs>' +
      '<g clip-path="url(#trace-viewport)"><g transform="translate(' +
      fmt(-part.left) + ' ' + fmt(-part.top) + ')">' + body + '</g></g>',
  );
}

export function traceCardGeometry(layout, part) {
  return svg(part.pixels, part.end - part.top, '', colonyFrame(layout.d, layout.h, layout.portrait));
}
