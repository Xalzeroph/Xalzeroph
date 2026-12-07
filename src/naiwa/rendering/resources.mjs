import { fmt, esc } from '../../presentation/svg/primitives.mjs';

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
const art = {
  food: '<path d="M-8 -13Q0 -16 8 -13Q11 -7 0 0Q-11 -7 -8 -13Z" fill="url(#gift-berry)" stroke="#ac4942"/><path d="M0 -15L-5 -18L-4 -12L0 -13L5 -18L4 -12Z" fill="url(#gift-leaf)"/><g fill="#ffe6a0"><circle cx="-3" cy="-9" r=".8"/><circle cx="3" cy="-9" r=".8"/><circle cx="0" cy="-5" r=".8"/></g>',
  plant:
    '<path d="M-7 -6H7L5 0H-5Z" fill="url(#gift-clay)" stroke="#876046"/><path d="M0 -6V-17M0 -11Q-8 -15 -7 -9Q-3 -7 0 -11M0 -14Q7 -18 7 -12Q3 -10 0 -14" fill="url(#gift-leaf)" stroke="#477e54" stroke-width="1.3"/><g fill="#eac167"><circle cx="0" cy="-20" r="3"/><circle cx="-3" cy="-18" r="3"/><circle cx="3" cy="-18" r="3"/></g><circle cx="0" cy="-18" r="2" fill="#a2704b"/>',
  toy: '<circle cy="-8" r="8" fill="url(#gift-ball)" stroke="#52778a"/><path d="M-7 -12Q1 -16 7 -12M-7 -4Q0 -8 7 -4M0 -16Q-5 -8 0 0" stroke="#f3deb0" stroke-width="1.4" fill="none"/><ellipse cx="-3" cy="-12" rx="2" ry="1.3" fill="#dceef4" opacity=".8"/>',
  book: '<path d="M-10 -12L0 -15L10 -12V-2L0 0L-10 -2Z" fill="url(#gift-cover)" stroke="#526683"/><path d="M-9 -11L0 -13L9 -11V-3L0 -1L-9 -3Z" fill="url(#gift-paper)"/><path d="M0 -13V-1M-7 -8L-2 -9M2 -9L7 -8M-7 -5L-2 -6M2 -6L7 -5" fill="none" stroke="#a59b8c" stroke-width=".8"/>',
  clothing:
    '<path d="M-8 -3Q-4 -5 -4 -13Q0 -16 4 -13Q4 -5 8 -3L9 0H-9Z" fill="url(#gift-cloth)" stroke="#665680"/><path d="M-5 -5Q0 -2 5 -5V-8Q0 -5 -5 -8Z" fill="#d5bc7c"/><path d="M-2 -13L-2 -7" stroke="#cdb6dc" stroke-width="1.2"/>',
  facility:
    '<path d="M-10 -11L0 -20L10 -11L8 -9H-8Z" fill="url(#gift-roof)" stroke="#86594d"/><path d="M-8 -10H8V0H-8Z" fill="url(#gift-wood)" stroke="#9d8c70"/><path d="M-2 0V-7H3V0M-6 -7H-3V-4H-6Z" fill="#7e8d8e"/>',
  keepsake:
    '<path d="M0 -18L3 -12L10 -11L5 -6L6 0L0 -3L-6 0L-5 -6L-10 -11L-3 -12Z" fill="url(#gift-gold)" stroke="#ae873f"/><path d="M0 -15L1 -10L6 -10L2 -7L3 -3L0 -5" fill="none" stroke="#f8e7ae" stroke-width="1.1"/>',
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
export function resourceLayer(s, theme, events = [], duration = 0, track = () => '') {
  const sites = s.resources ?? [];
  return (
    materialDefs +
    '<style>.naiwa-resource-still{display:none}@media(prefers-reduced-motion:reduce){.naiwa-resource-motion{display:none}.naiwa-resource-still{display:inline}}</style>' +
    sites
      .map((r) => {
        const scale = r.radius / 10;
        const own = events.filter((v) => v.surface === s.name && v.kind === r.kind),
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
            const points = [[0, '0 0']],
              rotations = [[0, '0 0 -8']];
            // Roll within its own footprint, using its radius for no-slip angle.
            for (const v of own) {
              const mid = (v.at + v.end) / 2;
              const direction = v.direction || 1;
              points.push([v.at, '0 0'], [mid, fmt(8 * direction) + ' 0'], [v.end, '0 0']);
              rotations.push(
                [v.at, '0 0 -8'],
                [mid, fmt(direction * 180 / Math.PI) + ' 0 -8'],
                [v.end, '0 0 -8'],
              );
            }
            points.push([duration, '0 0']);
            rotations.push([duration, '0 0 -8']);
            motion =
              '<g class="naiwa-resource-motion">' +
              track('animateTransform', 'transform', points, duration, { type: 'translate' }) +
              shadow +
              '<g>' +
              track('animateTransform', 'transform', rotations, duration, { type: 'rotate' }) +
              body +
              '</g></g>';
          } else {
            const points = [[0, '0']];
            for (const v of own) {
              points.push([v.at, '0'], [(v.at + v.end) / 2, '1'], [v.end, '0']);
            }
            points.push([duration, '0']);
            const glow =
              '<g opacity="0">' +
              track('animate', 'opacity', points, duration) +
              '<ellipse cx="0" cy="-8" rx="12" ry="9" fill="' +
              (theme === 'dark' ? '#c4d9a4' : '#90b67b') +
              '" opacity=".17"/></g>';
            motion = '<g class="naiwa-resource-motion">' + glow + shadow + body + '</g>';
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
// Observe real realized trajectories, not proposed or rejected routes.
// A stationary upright interval at a resource's accessible interaction
// distance is evidence of a visit, not evidence of eating or wearing.
