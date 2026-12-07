import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { hash } from '../../core/hash.ts';
import { PROFILE_NATIVE_LAYOUT, PROFILE_FRAME_STYLE } from '../../presentation/visual-policy.mjs';
import { svg as makeSvg } from '../../presentation/svg/primitives.mjs';
import { chooseResourcePerch } from './resources.mjs';
import { policy, pose, reversePose } from '../configuration.mjs';

const dimension = (s) => {
  const m = s.match(/<svg\b[^>]*\bviewBox="0 0 ([\d.]+) ([\d.]+)"/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
};

// The authored document is the only surface registry. The two transport
// adapters expose the same local geometric domain to the world planner.
export const viewports = ['desktop', 'mobile'],
  appearance = ['dark', 'light'];

function pictureVariants(markup) {
  const img = markup.match(/<img\b[^>]*>/)?.[0] || '';
  const fallback = img.match(/\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
  if (!fallback) return null;
  const sources = [
    ...markup.matchAll(
      /<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g,
    ),
  ];
  return viewports.flatMap((viewport) =>
    appearance.map((theme) => {
      const selected = sources.find(
        ([, media]) =>
          (!media.includes('max-width') || viewport === 'mobile') &&
          (!media.includes('dark') || theme === 'dark'),
      );
      return { name: selected?.[2] || fallback, viewport, theme };
    }),
  );
}

export function visibleSurfaces(markup, byName, seed) {
  let depth = 0,
    band = 0,
    paragraph = 0,
    heading = 0,
    territory = null,
    scope = 'preface',
    quoteDepth = 0,
    chapterDepth = null;
  const sections = new Map(PROFILE_SECTIONS.map((s) => [s.id, s]));
  const full = [],
    groups = new Map(),
    tables = [];
  const collect = (e) => {
    e.territory = territory;
    e.scope = scope;
    const key = [
      band,
      e.depth,
      e.transport,
      e.transport === 'inline' ? paragraph : e.transport === 'native' ? heading : 0,
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  };
  for (const m of markup.matchAll(
    /<a name="[^"]+"><\/a>|<\/?blockquote\b[^>]*>|<\/?details\b[^>]*>|<table\b[^>]*>|<\/table>|<td\b[^>]*>|<p\b[^>]*>|<h[1-6]\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g,
  )) {
    const tag = m[0],
      at = m.index,
      end = at + tag.length;
    if (tag.startsWith('<a name=')) {
      const id = tag.match(/name="([^"]+)"/)[1];
      if (sections.has(id)) {
        territory = id;
        scope = id;
        chapterDepth = null;
      }
      continue;
    }
    if (tag.startsWith('<blockquote')) {
      quoteDepth++;
      if (territory && chapterDepth === null) chapterDepth = quoteDepth;
      continue;
    }
    if (tag.startsWith('</blockquote')) {
      if (chapterDepth === quoteDepth) {
        territory = null;
        scope = null;
        chapterDepth = null;
      }
      quoteDepth--;
      continue;
    }
    if (tag.startsWith('</details')) {
      depth--;
      continue;
    }
    if (tag.startsWith('<details')) {
      depth++;
      continue;
    }
    if (/^<p\b/.test(tag)) {
      paragraph++;
      continue;
    }
    if (/^<h[1-6]\b/.test(tag)) {
      heading++;
      continue;
    }
    if (tag.startsWith('<table')) {
      tables.push({ depth, at, cell: null, editorial: tag.includes('id="living-traces"') });
      continue;
    }
    if (tag.startsWith('<td')) {
      const t = tables.at(-1);
      if (t && !t.cell) t.cell = end;
      continue;
    }
    if (tag === '</table>') {
      const t = tables.pop();
      if (t?.cell != null && !t.editorial)
        collect({
          at: t.cell,
          end: t.cell,
          depth: t.depth,
          transport: 'native',
          sourceAt: t.at,
          sourceEnd: at,
          label: markup.slice(t.cell, at).match(/\balt="([^"]+)"/)?.[1] ?? null,
        });
      continue;
    }
    // A native table is the sole habitat for its contents. Nested pictures
    // retain their authored geometry, links and baseline alignment.
    if (tables.length) continue;
    const variants = pictureVariants(tag),
      img = tag.match(/<img\b[^>]*>/)?.[0] || '';
    if (
      !variants ||
      variants.some((v) => !byName.has(v.name)) ||
      !/\balt="[^"]+"/.test(img)
    )
      continue;
    // Fixed-height inline badges are native navigation/link controls, not
    // independent habitats. Preserve their authored dimensions and alignment.
    if (/\bheight="[\d.]+"/.test(img) && !/\bwidth="/.test(img)) continue;
    const wide =
      /\bwidth="100%"/.test(img) &&
      !/\bheight="/.test(img) &&
      new Set(variants.map((v) => v.name)).size === variants.length;
    // Living Traces keeps its native links and dimensions. Only full-width
    // bands are candidate habitats; small clickable tiles remain controls.
    const traceBand = variants.every((v) => v.name.startsWith('living-traces-card-'));
    if (traceBand && !wide) continue;
    if (wide && !depth && !tables.length) {
      full.push({
        at,
        end,
        variants,
        depth,
        transport: 'full',
        primary: !traceBand,
        traceBand,
        markup: tag,
        territory,
        scope,
      });
      band++;
      continue;
    }
    collect({ at, end, variants, depth, transport: wide ? 'full' : 'inline', markup: tag });
  }
  const candidates = [...full, ...[...groups.values()].flat()].sort((a, b) => a.at - b.at);
  for (const e of candidates) {
    const match = e.variants?.[0]?.name.match(
      /^chapter-[^-]+-(.+?)-(?:desktop|mobile)-(?:dark|light)\.svg$/,
    );
    if (match && match[1] === e.territory) e.chapter = sections.get(e.territory);
  }
  // All semantic candidates are reachable. Actual delivery is derived only
  // after routes have been scheduled; no habitat count or folded quota.
  return { entries: candidates, candidates, eligible: candidates.length };
}

const layoutSlotKey = (s) =>
  JSON.stringify([
    s.transport,
    s.source ?? null,
    s.label ?? null,
    s.territory ?? null,
    s.region ?? null,
    s.depth,
  ]);

export function inheritedLayoutSlots(world, surfaces, viewport, theme) {
  const slots = new Map();
  for (const s of world?.surfaceTopology ?? []) {
    if (s.transport === 'full') continue;
    const key = layoutSlotKey(s);
    let q = slots.get(key);
    if (!q) slots.set(key, (q = { rows: [], index: 0 }));
    q.rows.push(s.layoutSlot ?? s.visited);
  }
  for (const s of surfaces) {
    const e = s.entry;
    if (e.transport === 'full') {
      s.layoutSlot = true;
      continue;
    }
    const key = layoutSlotKey({
      transport: e.transport,
      source: e.variants?.find((v) => v.viewport === viewport && v.theme === theme)?.name,
      label: e.label,
      territory: s.territory,
      region: s.scope,
      depth: e.depth,
    });
    const q = slots.get(key);
    s.layoutSlot = q ? Boolean(q.rows[q.index++]) : false;
  }
}

export function projectedName(entry, file, viewport, theme, geometry) {
  // A projection's intrinsic geometry is part of its public identity.
  // A previously enlarged asset cannot be reused under the restored URL.
  return (
    'surface-' +
    hash(JSON.stringify([file, entry.at, entry.sourceAt ?? entry.markup, geometry])).slice(0, 20) +
    '-' +
    viewport +
    '-' +
    theme +
    '.svg'
  );
}

export function projectSurface(entry, svg, viewport, envelope, unit, theme) {
  const d = svg ? dimension(svg) : null;
  const pixels = policy.readingPixels[viewport],
    canvasPixels = PROFILE_NATIVE_LAYOUT.projectionPixels[viewport];
  if (d) {
    const img = entry.markup.match(/<img\b[^>]*>/)?.[0] || '';
    const width = img.match(/\bwidth="([\d.]+)"/)?.[1],
      height = img.match(/\bheight="([\d.]+)"/)?.[1];
    const displayWidth =
      entry.transport === 'full'
        ? policy.readingWidth[viewport]
        : width
          ? Number(width)
          : entry.transport === 'inline'
            ? d.w
            : height
              ? (d.w * Number(height)) / d.h
              : d.w;
    const size = (d.w * pixels) / displayWidth;
    if (entry.chapter) {
      // Authored dimensions and the existing central home are immutable.
      // Content is background: text, glyphs and artwork never block movement.
      const { w, h } = d,
        scale = size / unit;
      return {
        svg,
        w,
        h,
        size,
        home: pose(w / 2, h - PROFILE_FRAME_STYLE.chapter.inset - envelope.bottom * scale, 0, 1),
      };
    }
    if (entry.transport !== 'inline') return { svg, ...d, size };
    // Keep the established label canvas exactly as authored. The ledge is
    // layout geometry, not the actor's physical size.
    const ledge = Math.ceil(
      (envelope.height * Math.min(canvasPixels, d.h, d.w / (2 * envelope.radius))) / unit,
    );
    const w = d.w,
      h = d.h + ledge;
    const body = svg.trim().replace('<svg ', '<svg x="0" y="' + ledge + '" ');
    return { svg: makeSvg(w, h, '', body), w, h, size, ledge };
  }
  // Native cells supply the same physical body scale as all other surfaces.
  const size = pixels,
    scale = canvasPixels / unit;
  const bodyHeight = Math.ceil(Math.max(envelope.height, envelope.bottom) * scale);
  const halfWidth = Math.ceil(envelope.halfWidth * scale);
  const w = 4 * halfWidth,
    h = bodyHeight + PROFILE_NATIVE_LAYOUT.lineBox;
  return { svg: makeSvg(w, h, '', ''), w, h, size, ledge: bodyHeight };
}

export function surfaceMarkup(entry, variants) {
  const names = Object.fromEntries(variants.map((v) => [v.viewport + '|' + v.theme, v.name]));
  const source = (media, name) =>
    '<source media="' + media + '" srcset="./assets/atelier/' + name + '">';
  const img = entry.markup?.match(/<img\b[^>]*>/)?.[0] || '<img alt="" align="right">';
  // Inline projections use the established pre-global-remodel badge layout:
  // their original artwork occupies its native size under the extra ledge.
  const fallback =
    entry.transport === 'inline'
      ? img
          .replace(/\s(?:src|height)="[^"]*"/g, '')
          .replace(/\s*\/?\s*>$/, ' src="./assets/atelier/' + names['desktop|light'] + '">')
          .replace(/align="[^"]*"/, 'align="bottom"')
      : entry.markup
        ? img.replace(/\bsrc="[^"]*"/, 'src="./assets/atelier/' + names['desktop|light'] + '"')
        : img.replace(/\s*\/?\s*>$/, ' src="./assets/atelier/' + names['desktop|light'] + '">');
  return (
    '<picture>' +
    source('(max-width: 640px) and (prefers-color-scheme: dark)', names['mobile|dark']) +
    source('(max-width: 640px)', names['mobile|light']) +
    source('(prefers-color-scheme: dark)', names['desktop|dark']) +
    fallback +
    '</picture>'
  );
}

// Read the authored frame contract and registered body envelope once per
// responsive surface. No section-specific coordinates or duplicated layouts.
export function habitatGeometry(svg, w, h, size, envelope, unit, ledge) {
  const frame = PROFILE_FRAME_STYLE[svg.match(/data-frame-role="([^"]+)"/)?.[1]];
  const inset = frame?.inset ?? 0,
    cut = frame ? Math.min(frame.cut, h * 0.12, w * 0.045) : 0;
  const floor = ledge ?? h - inset,
    scale = size / unit;
  const halfWidth = envelope.halfWidth * scale,
    height = envelope.height * scale,
    bottom = envelope.bottom * scale;
  const radius = (envelope.radius + 0.04) * size;
  const lo = inset + cut,
    hi = w - inset - cut;
  return {
    inset,
    cut,
    floor,
    halfWidth,
    height,
    bottom,
    radius,
    lo,
    hi,
    ledge,
    ceiling: inset,
    framed: Boolean(frame),
  };
}

function floorRange(s, side, random, identity) {
  const { geometry: g } = s;
  const lo = g.lo + g.halfWidth,
    hi = g.hi - g.halfWidth;
  if (hi <= lo) return null;
  // Full connected floor. Both entrances can reach any point on it.
  return { perch: chooseResourcePerch(s, lo, hi, random, identity) };
}

// Derive two reachable upright perches from the physical floor interval.
// The minimum separation is the actual horizontal body envelope, not
// the enclosing circle about the feet. Both approaches retain the layout.
export function gatheringSites(surface, reach) {
  const { geometry: g } = surface;
  if (g.floor < g.height) return null;
  const h = g.halfWidth,
    minimum = 2 * h,
    maximum = minimum + reach;
  const left = [g.lo + h, g.hi - h],
    right = left;
  const options = [];
  for (const [a, b, sa, sb] of [
    [left, right, 'left', 'right'],
    [left, left, 'left', 'left'],
    [right, right, 'right', 'right'],
  ]) {
    if (a[1] < a[0] || b[1] < b[0]) continue;
    const low = Math.max(minimum, b[0] - a[1]),
      high = Math.min(maximum, b[1] - a[0]);
    if (high <= low) continue;
    const distance = (low + high) / 2,
      lo = Math.max(a[0], b[0] - distance),
      hi = Math.min(a[1], b[1] - distance);
    if (hi < lo) continue;
    // Favor separate entrances when available, otherwise use the same free
    // ledge in order of distance from the entrance.
    const x = (lo + hi) / 2;
    options.push({
      sites: [
        { side: sa, perch: x, gaze: 1 },
        { side: sb, perch: x + distance, gaze: -1 },
      ],
      capacity: high - low,
      separate: sa !== sb,
    });
  }
  options.sort((a, b) => Number(b.separate) - Number(a.separate) || b.capacity - a.capacity);
  const best = options[0];
  if (!best) return null;
  // Keep the reciprocal pair, then derive additional distinct gathering
  // positions from the same collision envelope and free floor intervals.
  // Capacity follows the habitat; it is not limited to two participants.
  const sites = best.sites,
    intervals = [
      { range: left, side: 'left' },
      { range: right, side: 'right' },
    ];
  while (true) {
    const ordered = sites.toSorted((a, b) => a.perch - b.perch);
    const mean = ordered.reduce((n, v) => n + v.perch, 0) / ordered.length;
    let extra = null;
    for (const {
      range: [a, b],
      side,
    } of intervals) {
      if (b < a) continue;
      for (let i = 0; i <= ordered.length; i++) {
        const prev = ordered[i - 1],
          next = ordered[i];
        const lo = Math.max(a, prev ? prev.perch + minimum : -Infinity);
        const hi = Math.min(b, next ? next.perch - minimum : Infinity);
        if (hi < lo) continue;
        for (const neighbor of [prev, next].filter(Boolean)) {
          const low = Math.max(lo, neighbor.perch - maximum),
            high = Math.min(hi, neighbor.perch + maximum);
          if (high < low) continue;
          const perch = Math.max(low, Math.min(high, mean)),
            cost = Math.abs(perch - mean);
          if (!extra || cost < extra.cost)
            extra = { side, perch, gaze: Math.sign(neighbor.perch - perch), cost };
        }
      }
    }
    if (!extra) break;
    const { cost, ...site } = extra;
    sites.push(site);
  }
  return sites;
}

// Index the document once. Every portal endpoint is an authored tag boundary;
// prefix counts make repeated route-edge queries independent of HTML length.
export function documentDistances(markup, entries, turnTime) {
  const offsets = [...new Set(entries.flatMap((e) => [e.at, e.end]))].sort((a, b) => a - b);
  const counts = new Map();
  const tags = markup.matchAll(/<(?:tr|p|h[1-6]|table|blockquote)\b/g);
  let next = tags.next(),
    count = 0;
  for (const offset of offsets) {
    while (!next.done && next.value.index < offset) {
      count++;
      next = tags.next();
    }
    counts.set(offset, count);
  }
  return (previous, next) => {
    const lo = Math.min(previous.end, next.end),
      hi = Math.max(previous.at, next.at);
    return turnTime * (1 + Math.sqrt(Math.max(0, counts.get(hi) - counts.get(lo))));
  };
}

// A single edge-walking operator: the physical contour supplies its
// side, ledge, and exit. Projected labels have an upper ledge; authored
// frames expose their lower edge. Both use native turns and rest actions.
export function directedRoute(surface, descending, random, meeting, identity) {
  if (meeting) descending = meeting.side === 'right';
  const { w, h, geometry: g } = surface;
  const side = descending ? 'right' : 'left',
    x = descending ? w - g.inset : g.inset;
  const wallAngle = descending ? -90 : 90,
    wallFace = -1,
    floorFace = descending ? -1 : 1;
  const edge = g.radius,
    top = -edge,
    bottom = h + edge;
  const start = pose(x, descending ? top : bottom, wallAngle, wallFace);
  let current = start;
  const nodes = [];
  const step = (kind, to) => {
    nodes.push({ kind, from: current, to });
    current = to;
  };
  // A top rail is an actual authored structural edge. Traverse a local
  // arc while inverted, with the native crawl pose (never stand upside down).
  if (g.framed && descending && g.hi - g.lo > 2 * g.halfWidth && h >= g.height) {
    const a = descending ? -180 : 180,
      fx = descending ? g.hi : g.lo;
    const target = g.lo + g.halfWidth + (g.hi - g.lo - 2 * g.halfWidth) * random();
    step('move', pose(x, g.ceiling + g.cut, wallAngle, wallFace));
    step('corner', pose(fx, g.ceiling, a, descending ? 1 : -1));
    step('move', pose(target, g.ceiling, a, descending ? 1 : -1));
    step('corner', reversePose(current));
    step('move', pose(fx, g.ceiling, a, descending ? -1 : 1));
    step('corner', pose(x, g.ceiling + g.cut, wallAngle, wallFace));
  }
  const floor =
    meeting ?? (g.floor >= g.height ? floorRange(surface, side, random, identity) : null);
  if (floor) {
    const fx = descending ? g.hi : g.lo,
      wy = g.floor - g.cut;
    step('move', pose(x, wy, wallAngle, wallFace));
    step('corner', pose(fx, g.floor, 0, wallFace));
    if (current.face !== floorFace) step('corner', pose(fx, g.floor, 0, floorFace));
    step('move', pose(floor.perch, g.floor, 0, floorFace));
    step('perch', reversePose(current));
    if (meeting) nodes.at(-1).gaze = meeting.gaze;
    step('move', pose(fx, g.floor, 0, -floorFace));
    if (current.face !== wallFace) step('corner', pose(fx, g.floor, 0, wallFace));
    step('corner', pose(x, wy, wallAngle, wallFace));
  }
  step('move', pose(x, descending ? bottom : top, wallAngle, wallFace));
  return { nodes, start, end: current };
}
