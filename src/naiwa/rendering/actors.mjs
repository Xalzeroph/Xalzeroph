import { visualFacing } from '../motion/geometry.mjs';
import { fmt, frameOutline } from '../../presentation/svg/primitives.mjs';
import { NAIWA_LIGHTING } from '../../presentation/visual-policy.mjs';
import { hash } from '../../core/hash.ts';
import { compileAnimationTrack, motionTracks, roundSeconds } from '../motion/timeline.ts';
import { footageFrames, sampleMotionFootage } from '../motion/sampling.mjs';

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

const shadowGradient = (theme) =>
  '<radialGradient id="naiwa-penumbra" cx=".5" cy=".72" r=".5" fx=".5" fy=".72">' +
  '<stop offset="0" stop-color="#000" stop-opacity="' + NAIWA_LIGHTING[theme] + '"/>' +
  '<stop offset=".42" stop-color="#000" stop-opacity="' +
  fmt(NAIWA_LIGHTING[theme] * 0.58) +
  '"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>';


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

function clipTracks(runs, indices, total, selected, actorMotion, delivery, frames, clipId) {
  const actions = [],
    visible = [],
    orientations = [];
  for (const j of indices) {
    const v = runs[j];
    visible.push([v.at, 'inline'], [v.at + v.duration, 'none']);
    orientations.push([v.at, visualFacing(v) + ' 1']);
    actions.push(selected[j]);
  }
  if (!actions.length) return '';
  const initial = visible.some((v) => v[0] === 0 && v[1] === 'inline');
  if (!initial) visible.push([0, 'none']);
  const index = actions[0].sequence[0];
  // A single absolute periodic track is authoritative. Independent
  // end-event chains can stop advancing in SVG image documents after a
  // suspended/offscreen interval. The texture phase is derived from the same
  // clock as motion and visibility, without event delivery or accumulated drift.
  const initialCell = frameCell(delivery, index, frames);
  const cells = new Map();
  for (const v of actions)
    for (const frame of v.sequence)
      if (!cells.has(frame)) cells.set(frame, frameCell(delivery, frame, frames));
  const position = framePosition(initialCell),
    bounds = framePath(initialCell);
  const serialized = new Map(
    [...cells].map(([frame, cell]) => [
      frame,
      { position: framePosition(cell), bounds: framePath(cell) },
    ]),
  );
  const positionChanges = [...serialized.values()].some((cell) => cell.position !== position),
    boundsChange = [...serialized.values()].some((cell) => cell.bounds !== bounds);
  function* entries(select) {
    for (const action of actions)
      for (const [at, frame] of footageFrames(action))
        yield [at, serialized.get(frame)[select]];
  }
  const texture = positionChanges
    ? compileAnimationTrack('animateTransform', 'transform', entries('position'), total, {
        type: 'translate',
        discrete: true,
      })
    : '';
  const initialDisplay = initial ? 'inline' : 'none',
    display = compileAnimationTrack('animate', 'display', visible, total, { discrete: true });
  const shared = initialDisplay === actorMotion.initial && display === actorMotion.display;
  const ref = '#naiwa-atlas-' + delivery.file.replace(/\.webp$/, '');
  const use =
    '<use href="' +
    ref +
    '" xlink:href="' +
    ref +
    '" transform="translate(' +
    framePosition(initialCell) +
    ')">' +
    texture +
    '</use>';
  // Fixed bounds retain the cheaper native viewport. Variable bounds
  // use one discrete clip path on the same absolute texture clock.
  const clipping = boundsChange
    ? compileAnimationTrack('animate', 'd', entries('bounds'), total, { discrete: true })
    : '';
  const soleCell = !delivery.cells
    ? delivery.columns * delivery.rows === 1
    : delivery.cells.length === 1 &&
      Math.abs(delivery.atlasWidth - initialCell[2]) < 1e-6 &&
      Math.abs(delivery.atlasHeight - initialCell[3]) < 1e-6;
  const frame = clipping
    ? '<defs><clipPath id="' +
      clipId +
      '" clipPathUnits="userSpaceOnUse"><path d="' +
      bounds +
      '">' +
      clipping +
      '</path></clipPath></defs><g clip-path="url(#' +
      clipId +
      ')">' +
      use +
      '</g>'
    : soleCell
      ? use
      : frameViewport(frameWindow(initialCell), use);
  // A mirror is a discrete state of the same texture, not a second image
  // program. Keep orientation, clipping and sampling on one absolute clock.
  const mirror = compileAnimationTrack('animateTransform', 'transform', orientations, total, {
    type: 'scale', discrete: true,
  });
  const group = '<g' +
    (shared ? '' : ' display="' + initialDisplay + '"') +
    ' transform="scale(' + orientations[0][1] + ')">' + (shared ? '' : display) + mirror;
  return group + frame + '</g>';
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
function compileActorProgram(size, actors, duration, manifest, motion, wardrobe) {
  const scale = size / manifest.unit;
  const shadows = [];
  const body = actors
    .map((a) => {
      const { runs, actions } = sampleMotionFootage(a.segments, manifest, motion),
        m = motionTracks(a.segments, duration),
        used = new Map();
      for (const [j, v] of runs.entries()) {
        const delivery = wardrobe[a.role ?? a.attire ?? 'native']?.[v.clip] ?? manifest.clips[v.clip],
          key = delivery.file;
        if (!used.has(key))
          used.set(key, {
            delivery,
            frames: manifest.frames[manifest.clips[v.clip].file],
            indices: [],
          });
        used.get(key).indices.push(j);
      }
      const tracks = [...used].map(([key, { delivery, frames, indices }]) =>
        clipTracks(runs, indices, duration, actions, m, delivery, frames,
          'naiwa-clip-' + hash(JSON.stringify([a.id, key])).slice(0, 24)),
      );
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
      // A single shadow track spans every native action and orientation.
      const shade = [];
      for (const [j, run] of runs.entries()) {
        const clip = manifest.clips[run.clip];
        const frames = manifest.frames[clip.file];
        const facing = visualFacing(run);
        for (const [at, frame] of footageFrames(actions[j]))
          shade.push([at, shadowEllipse(frames[frame], clip.rasterScale, facing)]);
      }
      shadows.push(wrap('', shadowMarkup(shade, duration)));
      return wrap(attrs, tracks.join(''));
    })
    .join('');
  // Reduced-motion readers see the resident at its authored initial anchor.
  const anchored = actors.find((a) => a.anchored);
  let still = '', stillShadow = '';
  if (anchored) {
    const c = wardrobe[anchored.role]?.idle_belly ?? manifest.clips.idle_belly,
      p = anchored.segments[0].from,
      cell = frameCell(
        c,
        manifest.clips.idle_belly.sequence[0],
        manifest.frames[manifest.clips.idle_belly.file],
      );
    const transform = 'translate(' + fmt(p.x) + ' ' + fmt(p.y) + ') scale(' + scale + ')';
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
  return { body, shadows: shadows.join(''), still, stillShadow };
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
  const key = JSON.stringify([
    s.size,
    duration,
    actors,
    Object.entries(wardrobe).map(([role, clips]) => [
      role,
      Object.entries(clips).map(([name, c]) => [name, c?.file ?? null]),
    ]),
  ]);
  if (!programs.has(key))
    programs.set(key, compileActorProgram(s.size, actors, duration, manifest, motion, wardrobe));
  const { body, shadows, still, stillShadow } = programs.get(key);
  const textures = new Map();
  for (const a of actors)
    for (const n of actorClips([a])) {
      const c = wardrobe[a.role ?? a.attire ?? 'native']?.[n] ?? manifest.clips[n];
      textures.set(c.file, c);
    }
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
  const defs = '<defs>' + shadowGradient(theme) + shadowClip + images.join('') + '</defs>';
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
