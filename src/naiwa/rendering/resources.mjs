import { fmt, esc } from '../../presentation/svg/primitives.mjs';
import { BALL_RADIUS as ballRadius, RESOURCE_UNIT, ballPositionTrack } from '../motion/object.mjs';

// Original lightweight material illustrations: model-space geometry scaled
// to body envelope, not external image downloads or font-dependent emoji.
const materials = {
  berry: ['#f6a096', '#d95550', '#9d3839'],
  leaf: ['#afd18b', '#639a70', '#477e54'],
  clay: ['#e9b997', '#bb8460', '#876046'],
  ball: ['#c2e6f1', '#6ea9c7', '#52778a'],
  cloth: ['#d0b6e1', '#9b7fb5', '#665680'],
  paper: ['#fff5dd', '#f2e6d0', '#c8b9a2'],
  cover: ['#b2c9e6', '#7390b6', '#526683'],
  wood: ['#f5dfb8', '#d7c29a', '#9d8c70'],
  roof: ['#e6a795', '#b97767', '#86594d'],
  gold: ['#fff0bb', '#e5ba65', '#ae873f'],
};
const materialDefs =
  '<defs>' +
  Object.entries(materials)
    .map(
      ([k, c]) =>
        '<linearGradient id="gift-' +
        k +
        '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' +
        c[0] +
        '"/><stop offset=".47" stop-color="' +
        c[1] +
        '"/><stop offset="1" stop-color="' +
        c[2] +
        '"/></linearGradient>',
    )
    .join('') +
  '</defs>';
const doorPanel = '<path d="M0 0V-7H5V0Z" fill="#7e8d8e"/>';
const facilityDoor = '<g transform="translate(-2 0)">' + doorPanel + '</g>';
const keepsakeOutline = 'M0 -18L3 -12L10 -11L5 -6L6 0L0 -3L-6 0L-5 -6L-10 -11L-3 -12Z';
const art = {
  food: '<path d="M-8 -13Q0 -16 8 -13Q11 -7 0 0Q-11 -7 -8 -13Z" fill="url(#gift-berry)" stroke="#ac4942"/><path d="M0 -15L-5 -18L-4 -12L0 -13L5 -18L4 -12Z" fill="url(#gift-leaf)"/><g fill="#ffe6a0"><circle cx="-3" cy="-9" r=".8"/><circle cx="3" cy="-9" r=".8"/><circle cx="0" cy="-5" r=".8"/></g>',
  plant:
    '<path d="M-7 -6H7L5 0H-5Z" fill="url(#gift-clay)" stroke="#876046"/><path d="M0 -6V-17M0 -11Q-8 -15 -7 -9Q-3 -7 0 -11M0 -14Q7 -18 7 -12Q3 -10 0 -14" fill="url(#gift-leaf)" stroke="#477e54" stroke-width="1.3"/><g fill="#eac167"><circle cx="0" cy="-20" r="3"/><circle cx="-3" cy="-18" r="3"/><circle cx="3" cy="-18" r="3"/></g><circle cx="0" cy="-18" r="2" fill="#a2704b"/>',
  toy: '<circle cy="' + -ballRadius + '" r="' + ballRadius + '" fill="url(#gift-ball)" stroke="#52778a"/><path d="M-7 -12Q1 -16 7 -12M-7 -4Q0 -8 7 -4M0 -16Q-5 -8 0 0" stroke="#f3deb0" stroke-width="1.4" fill="none"/><ellipse cx="-3" cy="-12" rx="2" ry="1.3" fill="#dceef4" opacity=".8"/>',
  book: '<path d="M-10 -12L0 -15L10 -12V-2L0 0L-10 -2Z" fill="url(#gift-cover)" stroke="#526683"/><path d="M-9 -11L0 -13L9 -11V-3L0 -1L-9 -3Z" fill="url(#gift-paper)"/><path d="M0 -13V-1M-7 -8L-2 -9M2 -9L7 -8M-7 -5L-2 -6M2 -6L7 -5" fill="none" stroke="#a59b8c" stroke-width=".8"/>',
  clothing:
    '<path d="M-8 -3Q-4 -5 -4 -13Q0 -16 4 -13Q4 -5 8 -3L9 0H-9Z" fill="url(#gift-cloth)" stroke="#665680"/><path d="M-5 -5Q0 -2 5 -5V-8Q0 -5 -5 -8Z" fill="#d5bc7c"/><path d="M-2 -13L-2 -7" stroke="#cdb6dc" stroke-width="1.2"/>',
  facility:
    '<path d="M-10 -11L0 -20L10 -11L8 -9H-8Z" fill="url(#gift-roof)" stroke="#86594d"/><path d="M-8 -10H8V0H-8Z" fill="url(#gift-wood)" stroke="#9d8c70"/><path d="M-6 -7H-3V-4H-6Z" fill="#7e8d8e"/>' + facilityDoor,
  keepsake:
    '<path d="' + keepsakeOutline + '" fill="url(#gift-gold)" stroke="#ae873f"/><path d="M0 -15L1 -10L6 -10L2 -7L3 -3L0 -5" fill="none" stroke="#f8e7ae" stroke-width="1.1"/>',
};
// The interaction rail uses the exact same object geometry and material
// palette as the habitat, not a separate icon illustration system.
export function resourceGlyph(kind, x, y, size) {
  const shape =
    kind === 'affection'
      ? '<path d="M0 -3C-19 -15 -7 -24 0 -15C7 -24 19 -15 0 -3Z" fill="url(#gift-berry)" stroke="#ac4942"/>'
      : art[kind];
  return (
    '<g transform="translate(' +
    fmt(x) +
    ' ' +
    fmt(y) +
    ') scale(' +
    fmt(size / 22) +
    ')">' +
    (shape ?? '') +
    '</g>'
  );
}
export const resourceGlyphDefs = materialDefs;

// A triangular response has zero displacement at both physical endpoints.
// Split only its time representation when an interaction crosses the seam.
function responseTrack(events, duration, value) {
  const points = [];
  let seam = 0;
  for (const { at, end, direction } of events) {
    const mid = (at + end) / 2;
    const peak = direction || 1;
    for (const [time, amount] of [[at, 0], [mid, peak], [end, 0]]) {
      if (time <= duration) points.push([time, value(amount)]);
      else points.push([time - duration, value(amount)]);
    }
    if (end > duration) {
      seam = peak * (duration <= mid
        ? (duration - at) / (mid - at)
        : (end - duration) / (end - mid));
    }
  }
  points.sort(([a], [b]) => a - b);
  return [[0, value(seam)], ...points, [duration, value(seam)]];
}

export function resourceLayer(s, theme, events = [], duration = 0, track = () => '') {
  const sites = s.resources ?? [];
  const byKind = new Map();
  for (const event of events) {
    if (event.surface !== s.name) continue;
    let own = byKind.get(event.kind);
    if (!own) byKind.set(event.kind, (own = []));
    own.push(event);
  }
  return (
    materialDefs +
    '<style>.naiwa-resource-still{display:none}@media(prefers-reduced-motion:reduce){.naiwa-resource-motion{display:none}.naiwa-resource-still{display:inline}}</style>' +
    sites
      .map((r) => {
        const scale = r.radius / RESOURCE_UNIT;
        const own = byKind.get(r.kind) ?? [],
          body =
            r.kind === 'plant'
              ? art.plant.replace(
                  '<path d="M0 -6',
                  '<g transform="translate(0 -6) scale(1 ' +
                    fmt(0.5 + 0.5 * r.growth) +
                    ') translate(0 6)"><path d="M0 -6',
                ) + '</g>'
              : art[r.kind];
        const shadow =
          '<ellipse cx="0" cy="0" rx="11" ry="2.5" fill="' +
          (theme === 'dark' ? '#000' : '#374151') +
          '" opacity=".22"/>';
        let motion = '',
          staticBody = shadow + body;
        if (own.length && duration > 0) {
          if (r.kind === 'food') {
            // The graphic represents all remaining units. Each consumed unit
            // reduces aggregate inventory, with a reset only at the SVG loop seam.
            const points = [[0, '1']];
            for (const v of own) {
              points.push(
                [v.at, fmt(Math.sqrt((v.remaining + 1) / r.remaining))],
                [v.end, fmt(Math.sqrt(v.remaining / r.remaining))],
              );
            }
            points.push([duration, points.at(-1)[1]]);
            motion =
              '<g class="naiwa-resource-motion" transform="scale(1)">' +
              track('animateTransform', 'transform', points, duration, { type: 'scale' }) +
              shadow +
              body +
              '</g>';
            staticBody = own.at(-1).remaining
              ? '<g transform="scale(' +
                fmt(Math.sqrt(own.at(-1).remaining / r.remaining)) +
                ')">' +
                shadow +
                body +
                '</g>'
              : '';
          } else if (r.kind === 'toy') {
            // The world supplies one closed position track. Rolling without
            // slip couples rotation to the exact same ground displacement.
            const positions = ballPositionTrack(own, duration);
            const distance = r.travel / scale;
            const displacement = positions.map(([t, v]) => [t, fmt(distance * v) + ' 0']);
            const rotation = positions.map(([t, v]) => [
              t, fmt(distance * v / ballRadius * 180 / Math.PI) + ' 0 ' + -ballRadius,
            ]);
            motion =
              '<g class="naiwa-resource-motion">' +
              track('animateTransform', 'transform', displacement, duration, { type: 'translate' }) +
              shadow +
              '<g>' +
              track('animateTransform', 'transform', rotation, duration, { type: 'rotate' }) +
              body +
              '</g></g>';
          } else if (r.kind === 'plant') {
            // The stem bends around its root while the pot remains fixed.
            const split = body.indexOf('<g transform="translate(0 -6)');
            const sway = responseTrack(own, duration, (v) => fmt(-v * Math.atan2(2, 14) * 180 / Math.PI) + ' 0 -6');
            motion = '<g class="naiwa-resource-motion">' + shadow + body.slice(0, split) +
              '<g>' + track('animateTransform', 'transform', sway, duration, { type: 'rotate' }) +
              body.slice(split) + '</g></g>';
          } else if (r.kind === 'book') {
            // The open book stays grounded while a single page turns about
            // its binding. A fully turned page returns to the resting spread.
            const points = responseTrack(own, duration, (v) => fmt(1 - 2 * Math.abs(v)) + ' 1');
            const page = '<g>' +
              track('animateTransform', 'transform', points, duration, { type: 'scale' }) +
              '<path d="M0 -13L9 -11V-3L0 -1Z" fill="url(#gift-paper)" stroke="#a59b8c" stroke-width=".35"/>' +
              '<path d="M2 -9L7 -8M2 -6L7 -5" fill="none" stroke="#a59b8c" stroke-width=".8"/></g>';
            motion = '<g class="naiwa-resource-motion">' + shadow + body + page + '</g>';
          } else if (r.kind === 'clothing') {
            // Shear about the ground contact: the hem remains planted while
            // the upper fabric follows the direction of the inspecting actor.
            const drape = responseTrack(own, duration, (v) =>
              fmt(-v * Math.atan2(2, 13) * 180 / Math.PI),
            );
            motion = '<g class="naiwa-resource-motion">' + shadow + '<g>' +
              track('animateTransform', 'transform', drape, duration, { type: 'skewX' }) +
              body + '</g></g>';
          } else if (r.kind === 'facility') {
            // A hinged door reveals the interior without translating the
            // shelter or disturbing its ground contact.
            const opening = responseTrack(own, duration, (v) => fmt(1 - Math.abs(v)) + ' 1');
            const door = '<g transform="translate(-2 0)">' +
              '<path d="M0 0V-7H5V0Z" fill="#66594c"/><g>' +
              track('animateTransform', 'transform', opening, duration, { type: 'scale' }) +
              doorPanel + '</g></g>';
            motion = '<g class="naiwa-resource-motion">' + shadow +
              body.replace(facilityDoor, door) + '</g>';
          } else if (r.kind === 'keepsake') {
            // A moving specular reflection follows the direction of
            // inspection, confined to the actual metal silhouette.
            const sweep = responseTrack(own, duration, (v) => fmt(5 * v) + ' 0');
            const opacity = responseTrack(own, duration, (v) => fmt(Math.abs(v)));
            const highlight = '<defs><clipPath id="gift-keepsake-highlight"><path d="' +
              keepsakeOutline + '"/></clipPath></defs>' +
              '<g clip-path="url(#gift-keepsake-highlight)" opacity="0">' +
              track('animate', 'opacity', opacity, duration) + '<g>' +
              track('animateTransform', 'transform', sweep, duration, { type: 'translate' }) +
              '<path d="M-3 -19H-1L8 1H6Z" fill="#fff5d5" opacity=".65"/></g></g>';
            motion = '<g class="naiwa-resource-motion">' + shadow + body + highlight + '</g>';
          }
        }
        return (
          '<g data-naiwa-resource="' +
          esc(r.kind) +
          '" transform="translate(' +
          fmt(r.x) +
          ' ' +
          fmt(r.y) +
          ') scale(' +
          fmt(scale) +
          ')" aria-hidden="true"><title>' +
          esc(r.kind + ' · ' + r.count + ' gift records') +
          '</title>' +
          (motion
            ? motion + '<g class="naiwa-resource-still">' + staticBody + '</g>'
            : shadow + body) +
          '</g>'
        );
      })
      .join('')
  );
}
