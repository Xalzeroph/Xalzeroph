import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { PROFILE_TYPOGRAPHY, PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';
import { octicon } from '../icons/render.mjs';
import { labelUnits } from '../typography/measure.ts';
import { resourceGlyph, resourceGlyphDefs } from '../../naiwa/world/resources.mjs';
import { readFileSync } from 'node:fs';
import { hash } from '../../core/hash.ts';
import { traceEntries } from './visitor-markup.mjs';
import {
  design,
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
  const L = (en, zh) => (l === 'en' ? en : zh);
  const heading = L('A little life, unfolding', '小小群落，慢慢生长');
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
  b += text(p, y, L('Published simulation', '已发布模拟') + ' · ' + life.date, ty.small, t.muted);
  if (life.population)
    note(
      L(
        life.population + ' frogs inhabit the colony.',
        '群落中生活着 ' + life.population + ' 只奶蛙。',
      ),
      t.ink,
      550,
    );
  if (life.places)
    note(
      L(
        'They explored ' + life.places + ' places in the published world.',
        '在已发布的世界中，它们探索了 ' + life.places + ' 处活动空间。',
      ),
    );
  if (life.encounters)
    note(
      L(life.encounters + ' encounters were recorded.', '记录了 ' + life.encounters + ' 次相遇。'),
    );
  if (life.relationships)
    note(
      L(
        life.relationships + ' social relationships were recorded.',
        '记录了 ' + life.relationships + ' 段社会关系。',
      ),
    );
  if (life.learned)
    note(
      L(
        life.learned + ' frogs retained learned behavior preferences.',
        '有 ' + life.learned + ' 只奶蛙保留了已学习的行为偏好。',
      ),
    );
  const activity = [
    ['visitors', L('visitors', '位访客')],
    ['comments', L('comments', '条留言')],
    ['reactions', L('reactions', '次表情回应')],
  ].filter(([k]) => life[k] > 0);
  if (activity.length) {
    y += g.group;
    b += line(p, y, w - p, y, t.line, 1, 0.32);
    note(
      L('Visitor traces: ', '访客印记：') +
        activity.map(([k, label]) => life[k] + ' ' + label).join(' · '),
      t.ink,
    );
  }
  if (life.gifts.length) {
    y += g.group;
    b += line(p, y, w - p, y, t.line, 1, 0.32);
    note(L('Gifts from visitors', '来自访客的礼物'), t.ink, 650);
    const statuses = {
      placed: L('placed', '已放置'),
      visited: L('discovered', '已发现'),
      worn: L('worn', '已穿戴'),
      consumed: L('consumed', '已消耗'),
    };
    for (const gift of life.gifts) {
      const entry = giftKinds.find((v) => v[0] === gift.kind),
        name = entry?.[2].split(' / ')[l === 'en' ? 0 : 1] ?? gift.kind;
      const detail = [
        ...Object.entries(gift.status)
          .filter(([, n]) => n > 0)
          .map(([k, n]) => n + ' ' + statuses[k]),
        ...(gift.pending ? [gift.pending + ' ' + L('recognized', '已识别')] : []),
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
    note(L('A place is waiting for the first visitor gift.', '这里正等待第一份访客礼物。'));
  }
  const h = Math.ceil(y + p),
    inset = g.fine / 2;
  const frame =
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
    '" fill="' +
    palette.light +
    '" fill-opacity=".05" stroke="' +
    palette.body +
    '" stroke-opacity=".58" stroke-width="1.5"/>';
  return svg(w, h, L('Colony life', '群落生活'), resourceGlyphDefs + frame + b);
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
function portraitDelivery(mobile, layout) {
  const p = layout.portrait,
    ratio =
      (PROFILE_TYPOGRAPHY.renderedWidth[mobile ? 'mobile' : 'desktop'] / layout.d.w) *
      portraitRaster.devicePixelRatio;
  const width = Math.max(1, Math.min(portraitGeometry.width, Math.ceil(p.w * ratio))),
    height = Math.max(1, Math.min(portraitGeometry.height, Math.ceil(p.h * ratio))),
    key = width + 'x' + height;
  if (!portraitCache.has(key))
    portraitCache.set(
      key,
      runEncoder(
        'python',
        [
          '-c',
          'from PIL import Image; import sys,io,base64; im=Image.open(sys.argv[1]).convert("RGBA"); im.thumbnail((int(sys.argv[2]),int(sys.argv[3])),Image.Resampling.LANCZOS); b=io.BytesIO(); im.save(b,"WEBP",lossless=True,method=6,exact=True); print(base64.b64encode(b.getvalue()).decode("ascii"))',
          fileURLToPath(
            new URL('../../../assets/naiwa/living-traces-original.webp', import.meta.url),
          ),
          String(width),
          String(height),
        ],
        { maxBuffer: Math.max(1024 * 1024, portraitUri.length * 2) },
      ).then(({ stdout }) => {
        const uri = 'data:image/webp;base64,' + stdout.trim();
        return uri.length < portraitUri.length ? uri : portraitUri;
      }),
    );
  return portraitCache.get(key);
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
    '<defs><radialGradient id="colony-warmth" cx="' +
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
    '" fill="' +
    t.pigment.light +
    '" fill-opacity=".035" stroke="url(#colony-edge)" stroke-width="1.5"/>' +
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
// The complete scene owns its frame, portrait, and comment rows.
export function traceCardLayout(l, theme, mobile, s) {
  const d = colonyTheme(theme, mobile),
    { w, p, t, ty, g } = d,
    entries = traceEntries(l, s);
  const portraitW = Math.round(ty.heading * (mobile ? 3.3 : 4.5)),
    x = p + portraitW + g.group,
    right = w - p,
    span = right - x;
  const lines = (v, size, width = span) => split(v, Math.max(1, width / size));
  const rows = [];
  let top = 0;
  const emit = (end, body, avatar = null) => {
    end = Math.ceil(Math.max(end, top + g.bodyLead + g.inline));
    rows.push({ body, avatar });
    top = end;
  };
  for (const e of entries) {
    if (e.key === 'intro') {
      let y = top + p + ty.heading,
        body = text(x, y, e.title, ty.heading, t.ink, { weight: 650 });
      y += ty.note + g.inline;
      const description = lines(e.description, ty.note);
      body += labelLines(description, x, y, ty.note, t.muted, g.noteLead);
      y += (description.length - 1) * g.noteLead + g.close;
      body += line(x, y, right, y, t.line, 1, 0.34);
      emit(y + g.close, body);
      const meta = [e.count, e.reactions].filter(Boolean).join(' · ');
      const m = lines(meta, ty.note);
      y = top + ty.note + g.inline;
      emit(y + (m.length - 1) * g.noteLead + g.close,
        labelLines(m, x, y, ty.note, t.muted, g.noteLead));
      y = top + g.labelLead;
      body = text(x, y, e.inviteLabel, ty.small, t.muted);
      y += g.labelLead + g.close;
      const icon = ty.label,
        spacing = g.close,
        items = e.invitations.map((a) => ({
          ...a,
          width: icon + g.inline + units(a.label) * ty.label,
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
    } else if (e.id != null) {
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
        sy + (summary.length - 1) * g.bodyLead + g.close,
        labelLines(summary, tx, sy, ty.body, t.ink, g.bodyLead),
      );
      const meta = [e.context, e.reactions].filter(Boolean).join(' · ');
      const contextRows = meta ? lines(meta, ty.small, right - tx) : [];
      if (contextRows.length) {
        const y = top + ty.small;
        emit(y + (contextRows.length - 1) * g.noteLead + g.close,
          labelLines(contextRows, tx, y, ty.small, t.muted, g.noteLead));
      }
    }
  }
  const h = top + g.group,
    aspect = portraitGeometry.height / portraitGeometry.width;
  const ph = Math.min(h - 2 * p, ty.heading * 7.4, portraitW * aspect),
    pw = ph / aspect;
  const px = p + (portraitW - pw) / 2,
    py = Math.min((h - ph) / 2, p + g.close);
  return { d, rows, h, portrait: { x: px, y: py, w: pw, h: ph } };
}
// The independent native link uses the same organic pigments as the scene.
export function traceCommentArt(locale, theme, state) {
  const { t } = colonyTheme(theme, false);
  const label = traceEntries(locale, state)[0].action;
  const { brandRail: rail, brandGlyphSize: size } = PROFILE_NATIVE_LAYOUT;
  const x = rail.padding + size + rail.gap;
  const w = Math.ceil(x + labelUnits(label) * rail.fontSize + rail.padding);
  const h = rail.height;
  const body = '<rect x=".75" y=".75" width="' + (w - 1.5) +
    '" height="' + (h - 1.5) + '" rx="' + rail.radius +
    '" fill="' + t.pigment.light + '" fill-opacity=".15" stroke="' +
    t.accent + '" stroke-opacity=".75" stroke-width="1.5"/>' +
    octicon('comment', rail.padding, (h - size) / 2, size, t.accent) +
    text(x, h / 2 + rail.fontSize * .35, label, rail.fontSize, t.accent, { weight: 650 });
  return svg(w, h, label, body);
}

export function traceCardGeometry(layout) {
  const { d, h, portrait } = layout;
  return svg(d.w, h, '', colonyFrame(d, h, portrait));
}

export async function traceCardArt(l, theme, mobile, s, layout = traceCardLayout(l, theme, mobile, s)) {
  const { d, rows, h, portrait: p } = layout;
  const { w, t, ty } = d;
  const [portraitImage, ...avatars] = await Promise.all([
    portraitDelivery(mobile, layout),
    ...rows.map((row) => row.avatar ? avatarFor(row.avatar.actor) : null),
  ]);
  let body = resourceGlyphDefs + colonyFrame(d, h, p) +
    image(portraitImage, p.x, p.y, p.w, p.h);
  for (const [i, row] of rows.entries()) {
    body += row.body;
    const a = row.avatar;
    if (!a) continue;
    const r = a.size / 2;
    const uri = avatars[i];
    const id = 'visitor-avatar-' + i;
    if (uri)
      body += '<defs><clipPath id="' + id + '"><circle cx="' + fmt(a.x) +
        '" cy="' + fmt(a.y) + '" r="' + fmt(r) + '"/></clipPath></defs><g clip-path="url(#' +
        id + ')">' + image(uri, a.x - r, a.y - r, a.size, a.size) + '</g>';
    else
      body += dot(a.x, a.y, r, t.quiet) +
        text(a.x, a.y + ty.small * 0.34, a.login.slice(0, 1).toUpperCase(),
          ty.small, t.muted, { anchor: 'middle', weight: 650 });
  }
  return svg(w, h, traceEntries(l, s)[0].title, body);
}
