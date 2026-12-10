import { visualFacing } from '../motion/geometry.mjs';
import { fmt, frameOutline } from '../../presentation/svg/primitives.mjs';
import { NAIWA_LIGHTING } from '../../presentation/visual-policy.mjs';
import { hash } from '../../core/hash.ts';
import { compileAnimationTrack, motionTracks, roundSeconds } from '../motion/timeline.ts';
import { footageFrames, sampleMotionFootage } from '../motion/sampling.mjs';
import { heroSurfaceContact } from '../motion/surface-contact.mjs';

// The frame rectangle is a native SVG viewport. Its one-to-one viewBox
// preserves atlas coordinates and avoids a separately resolved clip resource.
const frameViewport = (c, body, attrs = '') =>
  '<svg' +
  attrs +
  ' x="' +
  c.x +
  '" y="' +
  c.y +
  '" width="' +
  c.w +
  '" height="' +
  c.h +
  '" viewBox="' +
  [c.x, c.y, c.w, c.h].join(' ') +
  '" overflow="hidden">' +
  body +
  '</svg>';

// Native pinned source grids and derived sparse atlases expose one
// logical cell geometry. The latter keeps the exact original pose anchor.
function frameCell(c, i, frames) {
  const index = c.index?.[i] ?? i;
  const cell = c.cells
    ? c.cells[index]
    : [
        c.x,
        c.y,
        c.w,
        c.h,
        c.x - (index % c.columns) * c.w,
        c.y - Math.floor(index / c.columns) * c.h,
      ];
  // Shift the window and texture together on the native frame clock.
  // Accessories inherit the body registration, never redefine its support.
  const [x, y, w, h, tx, ty] = cell,
    contact = frames[i].bounds[3];
  return [x, y - contact, w, h, tx, ty - contact];
}

const frameNumber = roundSeconds;

// Analytic penumbra from the native lower-body mass, not the atlas box.
const shadowGeometry = new WeakMap();

function shadowEllipse(frame, density, facing = 1) {
  let geometries = shadowGeometry.get(frame);
  if (!geometries) {
    geometries = new Map();
    shadowGeometry.set(frame, geometries);
  }
  const key = facing * density;
  if (geometries.has(key)) return geometries.get(key);
  const [center, spread, elevation] = frame.shadow;
  const quantize = (v) => frameNumber(Math.round(v * density) / density);
  const [rx, ry] = [
    Math.sqrt(3) * spread + elevation * NAIWA_LIGHTING.spread,
    elevation * NAIWA_LIGHTING.depth,
  ].map(quantize);
  const value = rx > 0 && ry > 0 ? [quantize(facing * center), rx, ry] : [0, 0, 0];
  geometries.set(key, value);
  return value;
}

// A penumbra is an affine image of a unit circle. Discrete native
// transform tracks retain its contact and gradient coordinates.
function shadowMarkup(samples, duration) {
  const [center, rx, ry] = samples[0][1];
  const translation = duration ? compileAnimationTrack(
    'animateTransform', 'transform', samples.map(([at, value]) => [at, value[0]]),
    duration, { type: 'translate', discrete: true },
  ) : '';
  const scaling = duration ? compileAnimationTrack(
    'animateTransform', 'transform', samples.map(([at, value]) => [at, value[1] + ' ' + value[2]]),
    duration, { type: 'scale', discrete: true },
  ) : '';
  return '<g transform="translate(' + center + ')">' + translation +
    '<circle cx="0" cy="-1" r="1" fill="url(#naiwa-penumbra)" transform="scale(' +
    rx + ' ' + ry + ')">' + scaling + '</circle></g>';
}

const shadowGradient = (theme, contact) => {
  const color = contact ? '#071326' : '#000';
  return '<radialGradient id="naiwa-penumbra" cx=".5" cy=".72" r=".5" fx=".5" fy=".72">' +
  '<stop offset="0" stop-color="' + color + '" stop-opacity="' + NAIWA_LIGHTING[theme] + '"/>' +
  '<stop offset=".42" stop-color="' + color + '" stop-opacity="' +
  fmt(NAIWA_LIGHTING[theme] * 0.58) +
  '"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></radialGradient>';
};


const framePosition = (c) => frameNumber(c[4]) + ' ' + frameNumber(c[5]);

const frameBounds = (c) => c.slice(0, 4).map(frameNumber);

const framePath = (c) => {
  const [x, y, w, h] = frameBounds(c);
  return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z';
};

const frameWindow = (c) => {
  const [x, y, w, h] = frameBounds(c);
  return { x, y, w, h };
};

const textureRef = (delivery) => '#naiwa-atlas-' + delivery.file.replace(/\.webp$/, '');

function textureTrack(samples, visible, total, actorMotion, clipId) {
  const initial = visible[0][0] === 0 && visible[0][1] === 'inline';
  if (!initial) visible.push([0, 'none']);
  const first = samples[0][1];
  const initialDisplay = initial ? 'inline' : 'none';
  const display = compileAnimationTrack('animate', 'display', visible, total, { discrete: true });
  const shared = initialDisplay === actorMotion.initial && display === actorMotion.display;
  const track = (element, attribute, field, options) => compileAnimationTrack(
    element, attribute, samples.map(([at, sample]) => [at, sample[field]]), total,
    { discrete: true, ...options },
  );
  // A single actor owns one internal texture reference, one coordinate
  // channel, one clip and one mirror. All change on the same native clock.
  const ref = track('animate', 'href', 'ref');
  const position = track('animateTransform', 'transform', 'position', { type: 'translate' });
  const mirror = track('animateTransform', 'transform', 'facing', { type: 'scale' });
  const clipping = track('animate', 'd', 'bounds');
  const use = '<use href="' + first.ref + '" xlink:href="' + first.ref +
    '" transform="translate(' + first.position + ')">' + ref + position + '</use>';
  const frame = clipping
    ? '<defs><clipPath id="' + clipId + '" clipPathUnits="userSpaceOnUse"><path d="' +
      first.bounds + '">' + clipping + '</path></clipPath></defs><g clip-path="url(#' +
      clipId + ')">' + use + '</g>'
    : samples.every(([, sample]) => sample.unclipped)
      ? use
      : frameViewport(frameWindow(first.cell), use);
  return '<g' + (shared ? '' : ' display="' + initialDisplay + '"') +
    ' transform="scale(' + first.facing + ')">' + (shared ? '' : display) + mirror + frame + '</g>';
}

export const actorClips = (actors) => [
  ...new Set(
    actors.flatMap((a) => [
      ...a.segments.map((v) => v.clip),
      ...(a.anchored ? ['idle_belly'] : []),
    ]),
  ),
];

// The animation program depends on the physical scale and actual segments,
// not on the artwork or appearance. Compile it once for equivalent views.
function compileActorProgram(size, actors, duration, manifest, motion, wardrobe, contact, sharedPose) {
  const scale = size / manifest.unit;
  const shadows = [], textures = new Map();
  const body = actors
    .map((a) => {
      const { runs, actions } = sampleMotionFootage(a.segments, manifest, motion),
        m = motionTracks(contact ? contact.project(a.segments, a.phase) : a.segments, duration),
        used = new Map(),
        samples = [], visible = [], shade = [];
      const role = a.role ?? a.attire ?? 'native';
      for (const [j, run] of runs.entries()) {
        const clip = manifest.clips[run.clip];
        const pages = wardrobe[role]?.[run.clip],
          frames = manifest.frames[clip.file],
          facing = visualFacing(run);
        let started = false;
        for (const [at, frame] of footageFrames(actions[j])) {
          if (!started) {
            visible.push([at, 'inline']);
            started = true;
          }
          shade.push([at, shadowEllipse(frames[frame], clip.rasterScale, facing)]);
          const delivery = pages?.get(frame) ?? clip;
          let cells = used.get(delivery);
          if (!cells) {
            cells = new Map();
            used.set(delivery, cells);
            textures.set(delivery.file, delivery);
          }
          if (!cells.has(frame)) {
            const cell = frameCell(delivery, frame, frames);
            const unclipped = !delivery.cells
              ? delivery.columns * delivery.rows === 1
              : delivery.cells.length === 1 &&
                Math.abs(delivery.atlasWidth - cell[2]) < 1e-6 &&
                Math.abs(delivery.atlasHeight - cell[3]) < 1e-6;
            cells.set(frame, {
              cell, ref: textureRef(delivery), position: framePosition(cell),
              bounds: framePath(cell), unclipped,
            });
          }
          samples.push([at, { ...cells.get(frame), facing: facing + ' 1' }]);
        }
        if (started) visible.push([run.at + run.duration, 'none']);
      }
      const track = textureTrack(samples, visible, duration, m,
        'naiwa-clip-' + hash(JSON.stringify(a.id)).slice(0, 24));
      const wrap = (attrs, content) => (
        '<g' + attrs + ' display="' + m.initial + '">' + m.display +
        '<g transform="translate(' + m.p + ')">' + m.translate +
        '<g transform="rotate(' + m.r + ')">' + m.rotate +
        '<g transform="scale(' + scale + ')">' + content + '</g></g></g></g>'
      ).replace(
        /<(animate(?:Transform)?)\b(?![^>]*\bbegin=)/g,
        '<$1 begin="-' + roundSeconds(a.phase) + 's"',
      );
      const attrs = ' data-naiwa-actor="' + a.id + '"' +
        (a.role ? ' data-naiwa-role="' + a.role + '"' : '') +
        (a.attire ? ' data-naiwa-attire="' + a.attire + '"' : '') +
        (a.anchored ? ' data-naiwa-anchored="true"' : '');
      const shadow = shadowMarkup(shade, duration);
      // On a single unframed surface the existing painter order is exactly
      // shadow then sprite. Both share the same rigid contact transform.
      if (sharedPose) return wrap(attrs, shadow + track);
      shadows.push(wrap('', shadow));
      return wrap(attrs, track);
    })
    .join('');
  // Reduced-motion readers see the resident at its authored initial anchor.
  const anchored = actors.find((a) => a.anchored);
  let still = '', stillShadow = '';
  if (anchored) {
    const idleFrame = manifest.clips.idle_belly.sequence[0];
    const c = wardrobe[anchored.role ?? anchored.attire ?? 'native']?.idle_belly?.get(idleFrame) ?? manifest.clips.idle_belly,
      p = contact ? contact.sample(anchored.segments[0].from, 0, true) : anchored.segments[0].from,
      cell = frameCell(
        c,
        idleFrame,
        manifest.frames[manifest.clips.idle_belly.file],
      );
    const transform = 'translate(' + fmt(p.x) + ' ' + fmt(p.y) + ')' +
      (contact ? ' rotate(' + fmt(p.angle) + ')' : '') + ' scale(' + scale + ')';
    textures.set(c.file, c);
    const idle = manifest.clips.idle_belly;
    const shadow = shadowEllipse(manifest.frames[idle.file][idle.sequence[0]], idle.rasterScale);
    stillShadow = '<g class="naiwa-still" transform="' + transform + '">' +
      shadowMarkup([[0, shadow]]) + '</g>';
    still = '<g class="naiwa-still" transform="' + transform + '">' + frameViewport(
      frameWindow(cell),
      '<use href="#naiwa-atlas-' +
        c.file.replace(/\.webp$/, '') +
        '" xlink:href="#naiwa-atlas-' +
        c.file.replace(/\.webp$/, '') +
        '" transform="translate(' +
        framePosition(cell) +
        ')"/>',
    ) + '</g>';
  }
  return { body, shadows: shadows.join(''), still, stillShadow, textures };
}

export async function renderActorOverlay(
  svg,
  s,
  actors,
  duration,
  manifest,
  atlas,
  theme,
  motion,
  programs,
  wardrobe,
  persistTexture,
) {
  const contact = heroSurfaceContact(svg, duration, s.geometry.floor, s.h, s.geometry.ceiling),
    sharedPose = actors.length === 1 && !s.geometry.framed;
  if (contact) svg = contact.synchronize(svg);
  const key = JSON.stringify([
    s.size,
    duration,
    sharedPose,
    contact ? hash(contact.signature) : null,
    actors,
    Object.entries(wardrobe).map(([role, clips]) => [
      role,
      Object.entries(clips).map(([name, frames]) => [
        name, [...new Set([...frames.values()].map((c) => c.file))].sort(),
      ]),
    ]),
  ]);
  if (!programs.has(key))
    programs.set(key, compileActorProgram(s.size, actors, duration, manifest, motion, wardrobe, contact, sharedPose));
  const { body, shadows, still, stillShadow, textures } = programs.get(key);
  const images = await Promise.all(
    [...textures].map(
      async ([file, c]) =>
        '<image id="naiwa-atlas-' +
        file.replace(/\.webp$/, '') +
        '" width="' +
        (c.atlasWidth ?? c.columns * c.w) +
        '" height="' +
        (c.atlasHeight ?? c.rows * c.h) +
        '" preserveAspectRatio="none" href="' +
        (c.texture ?? (await persistTexture(await atlas(file)))) +
        '"/>',
    ),
  );
  const g = s.geometry;
  const shadowClip = g.framed
    ? '<clipPath id="naiwa-shadow-rail" clipPathUnits="userSpaceOnUse"><path d="' +
      frameOutline(g.inset, g.ceiling, s.w - g.inset, g.floor, g.cut) + '"/></clipPath>'
    : '';
  const shadowLayer = (content) => shadowClip
    ? '<g clip-path="url(#naiwa-shadow-rail)">' + content + '</g>'
    : content;
  const defs = '<defs>' + shadowGradient(theme, contact) + shadowClip + images.join('') + '</defs>';
  return svg.replace(
    /<\/svg>\s*$/,
    defs +
      '<style>.naiwa-still{display:none}@media(prefers-reduced-motion:reduce){.naiwa-world{display:none}.naiwa-still{display:inline}}</style><g class="naiwa-world" data-naiwa-world="11" aria-hidden="true">' +
      shadowLayer(shadows) + body +
      '</g>' +
      shadowLayer(stillShadow) + still +
      '</svg>\n',
  );
}
