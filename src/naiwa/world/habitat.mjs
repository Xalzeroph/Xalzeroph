import { VIEWPORTS, THEMES, selectPicture, pictureSources, pictureDensitySources, variantKey, atelierUrl, closedDetails } from '../../presentation/layout/variants.mjs';
import { hash } from '../../core/hash.ts';
import { frameContour, nativeReadingWidth, PROFILE_NATIVE_LAYOUT } from '../../presentation/visual-policy.mjs';
import { svg as makeSvg } from '../../presentation/svg/primitives.mjs';
import { chooseResourcePerch } from './resources.mjs';
import { policy, pose, reversePose } from '../configuration.mjs';

const dimension = (s) => {
  const m = s.match(/<svg\b[^>]*\bviewBox="0 0 ([\d.]+) ([\d.]+)"/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
};

// Transport adapters expose the same local geometric domain to the planner.
const pictureVariants = (markup) => selectPicture(
  markup, VIEWPORTS.flatMap((viewport) => THEMES.map((theme) => ({ viewport, theme }))),
);

export function documentHabitats({ markup, fragments }, byName) {
  const entries = [];
  // Disclosure is a reading state, not a habitat boundary. The compiler owns
  // the inherited fold count; only leaf-local disclosures need interpretation.
  for (const { start, end: limit, depth: inheritedDepth, quoteDepth, closedDepth, territory, scope, chapter } of fragments) {
    let depth = inheritedDepth;
    let hidden = closedDepth;
    const folds = [], tables = [];
    const collect = (entry) => {
      entry.closedDepth ??= hidden;
      entry.quoteDepth = quoteDepth;
      entry.territory = territory;
      entry.scope = scope;
      entry.chapter = chapter;
      entry.resident = chapter ?? byName.get(entry.variants?.[0]?.name)?.resident;
      if (entry.resident && !chapter) entry.scope = entry.resident.id;
      entry.order = entries.length;
      entries.push(entry);
    };
    for (const m of markup.slice(start, limit).matchAll(
      /<\/?details\b[^>]*>|<table\b[^>]*>|<\/table>|<td\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g,
    )) {
      const tag = m[0], at = start + m.index, end = at + tag.length;
      if (tag.startsWith('</details')) {
        if (folds.pop()) hidden--;
        depth--;
        continue;
      }
      if (tag.startsWith('<details')) {
        const closed = closedDetails(tag);
        folds.push(closed);
        if (closed) hidden++;
        depth++;
        continue;
      }
      if (tag.startsWith('<table')) {
        tables.push({ depth, at, closedDepth: hidden, entry: null });
        continue;
      }
      if (tag.startsWith('<td')) {
        const table = tables.at(-1);
        if (table && !table.entry) {
          // Preserve insertion order even for nested native tables.
          table.entry = { at: end, end, depth: table.depth, closedDepth: table.closedDepth, transport: 'native', sourceAt: table.at };
          collect(table.entry);
        }
        continue;
      }
      if (tag === '</table>') {
        const table = tables.pop();
        if (table?.entry) {
          table.entry.sourceEnd = at;
          table.entry.label = markup.slice(table.entry.at, at).match(/\balt="([^"]+)"/)?.[1] ?? null;
        }
        continue;
      }
      if (tables.length) continue;
      const variants = pictureVariants(tag),
        img = tag.match(/<img\b[^>]*>/)?.[0] || '';
      if (
        !variants ||
        variants.some((v) => !byName.has(v.name) || byName.get(v.name).habitat === false) ||
        !/\balt="[^"]+"/.test(img)
      ) continue;
      if (/\bheight="[\d.]+"/.test(img) && !/\bwidth="/.test(img)) continue;
      const wide =
        /\bwidth="100%"/.test(img) &&
        !/\bheight="/.test(img) &&
        new Set(variants.map((v) => v.name)).size === variants.length;
      const partialFrame = wide && variants.every((v) => byName.get(v.name).partialFrame);
      collect({
        at, end, variants, depth,
        transport: wide ? 'full' : 'inline',
        ...(wide ? { primary: !partialFrame && hidden === 0, partialFrame } : {}),
        markup: tag,
      });
    }
  }
  return entries;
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
        ? nativeReadingWidth(viewport, entry.quoteDepth)
        : width
          ? Number(width)
          : entry.transport === 'inline'
            ? d.w
            : height
              ? (d.w * Number(height)) / d.h
              : d.w;
    const size = (d.w * pixels) / displayWidth;
    if (entry.resident) {
      // Authored dimensions and the existing central home are immutable.
      // Content is background: text, glyphs and artwork never block movement.
      const { w, h } = d,
        { inset } = frameContour(w, h, entry.chapter ? 'chapter' : 'panel', true);
      return {
        svg,
        w,
        h,
        size,
        home: pose(w / 2, h - inset, 0, 1),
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
  const names = Object.fromEntries(variants.filter(v => !v.density)
    .map((v) => [variantKey(v.viewport, v.theme), v.name]));
  const name = (viewport, theme) => names[variantKey(viewport, theme)];
  const img = entry.markup?.match(/<img\b[^>]*>/)?.[0] || '<img alt="" align="right">';
  // Inline projections use the established pre-global-remodel badge layout:
  // their original artwork occupies its native size under the extra ledge.
  const fallback =
    entry.transport === 'inline'
      ? img
          .replace(/\s(?:src|height)="[^"]*"/g, '')
          .replace(/\s*\/?\s*>$/, ' src="' + atelierUrl(name('desktop', 'light')) + '">')
          .replace(/align="[^"]*"/, 'align="bottom"')
      : entry.markup
        ? img.replace(/\bsrc="[^"]*"/, 'src="' + atelierUrl(name('desktop', 'light')) + '"')
        : img.replace(/\s*\/?\s*>$/, ' src="' + atelierUrl(name('desktop', 'light')) + '">');
  return (
    '<picture>' +
    pictureDensitySources(variants) +
    pictureSources(name) +
    fallback +
    '</picture>'
  );
}

// The physical scene contract consists only of the authored boundary
// and interest coordinates. Neither text nor paint participates.
function habitatContract(svg) {
  const role = svg.match(/data-frame-role="([^"]+)"/)?.[1];
  const rect = svg.match(/<rect\b[^>]*data-frame-role="[^"]+"[^>]*>/)?.[0];
  const numeric = key => Number(rect?.match(new RegExp('\\b' + key + '="([\\d.]+)"'))?.[1] || 0);
  const stroke = numeric('stroke-width') / 2;
  const contour = rect
    ? { inset: numeric('x') + stroke, cut: Math.max(0, numeric('rx') - stroke) }
    : null;
  const tideFloor = svg.includes('data-hero-contact="true"')
    ? Number(svg.match(/data-naiwa-home-y="([^"]+)"/)[1]) : null;
  const tideCeiling = tideFloor === null ? null :
    Number(svg.match(/data-hero-ceiling-y="([^"]+)"/)[1]);
  return { role, contour, tideFloor, tideCeiling, marks: [...svg.matchAll(/\bdata-naiwa-interest-x="([\d.]+)"/g)]
    .map(match => Number(match[1])) };
}

function habitatGeometry(contract, w, h, size, envelope, unit, ledge, partialFrame, crawlSpan) {
  const { role, marks } = contract;
  const { inset, cut } = contract.contour ?? frameContour(w, h, role, true);
  const floor = contract.tideFloor ?? ledge ?? h - inset,
    scale = size / unit;
  const halfWidth = envelope.halfWidth * scale,
    height = envelope.height * scale,
    bottom = envelope.bottom * scale;
  const radius = (envelope.radius + 0.04) * size;
  const lo = inset + cut,
    hi = w - inset - cut;
  // One semantic region per physical footprint, irrespective of the number
  // of graphical primitives or repeated observations that describe it.
  const interests = new Map(), pitch = 2*halfWidth;
  if (pitch > 0 && hi-lo >= pitch) {
    for (const mark of marks) {
      const x = Math.max(lo+halfWidth,Math.min(hi-halfWidth,mark));
      const key = Math.floor((x-lo-halfWidth)/pitch);
      const item = interests.get(key) ?? {sum:0,count:0};
      item.sum += x; item.count++;
      interests.set(key,item);
    }
  }
  return {
    scale,
    inset,
    cut,
    floor,
    halfWidth,
    height,
    crawlSpan: crawlSpan * scale,
    bottom,
    radius,
    lo,
    hi,
    ledge,
    ceiling: contract.tideCeiling ?? inset,
    framed: Boolean(role) && !partialFrame,
    tide: contract.tideFloor !== null,
    interests: [...interests.values()].map(v=>v.sum/v.count).sort((a,b)=>a-b),
  };
}

// Intern geometry across all display projections within a build. Source
// identity avoids reopening an already observed contract; physical identity
// also shares distinct SVGs that describe the same habitat.
export function createHabitatProjector(envelope, unit, crawlSpan) {
  const contracts = new Map(), geometries = new Map();
  let reused = 0;
  const project = (source, svg, w, h, size, ledge, partialFrame = false) => {
    let contract = contracts.get(source);
    if (!contract) {
      contract = habitatContract(svg);
      contracts.set(source, contract);
    }
    // The authored reading-size policy is the only actor size authority.
    // Habitat dimensions affect reachability, never physical body scale.
    const key = JSON.stringify([contract, w, h, size, ledge, partialFrame]);
    let geometry = geometries.get(key);
    if (!geometry) {
      geometry = habitatGeometry(contract, w, h, size, envelope, unit, ledge, partialFrame, crawlSpan);
      geometries.set(key, geometry);
    } else reused++;
    return geometry;
  };
  return { project, stats: () => ({ contracts: contracts.size, geometries: geometries.size, reused }) };
}

function floorRange(s, side, random, identity) {
  const { geometry: g } = s;
  const lo = g.lo + g.halfWidth,
    hi = g.hi - g.halfWidth;
  if (hi <= lo) return null;
  // Full connected floor. Both entrances can reach any point on it.
  return chooseResourcePerch(s, lo, hi, random, identity);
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
  // Geometry observes structural positions, never localized byte offsets.
  const positions = new Map(entries.map(entry => [
    entry.order, [counts.get(entry.at), counts.get(entry.end)],
  ]));
  return {
    positions,
    distance(previous, next) {
      const a = positions.get(previous.order), b = positions.get(next.order);
      const gap = Math.max(0, Math.max(a[0], b[0]) - Math.min(a[1], b[1]));
      return turnTime * (1 + Math.sqrt(gap));
    },
  };
}

// The ordered physical boundary is one path (open ledge) or one cycle
// (closed frame). Portals and home anchors are endpoint constraints on
// the same walk; all travel and behavior nodes use the same vocabulary.
export function directedRoute(surface, descending, random, meeting, identity, anchor = null, cover = false) {
  if (meeting) descending = meeting.side === 'right';
  const { w, h, geometry: g } = surface;
  const side = descending ? 'right' : 'left',
    x = descending ? w - g.inset : g.inset,
    angle = descending ? -90 : 90,
    portalStart = pose(x, descending ? -g.radius : h + g.radius, angle, -1),
    portalEnd = pose(x, descending ? h + g.radius : -g.radius, angle, -1),
    floor = meeting ?? (g.floor >= g.height ? floorRange(surface, side, random, identity) : null),
    closed = (g.framed || g.tide) && g.hi - g.lo >= g.crawlSpan &&
      g.floor - g.ceiling >= g.crawlSpan;
  if (!floor && !anchor) return {
    start: portalStart, end: portalEnd,
    nodes: [{ kind: 'move', from: portalStart, to: portalEnd }],
  };
  // Insert upright interaction sites on the lower rail; their coordinates
  // are shared with the existing resource and social planners.
  const lower = [...new Set([g.lo, g.hi, ...(floor ? [floor.perch] : []),
    ...(anchor ? [anchor.x] : [])])].sort((a, b) => a - b);
  const rail = [
    pose(g.inset, g.ceiling + g.cut, 90, 1),
    pose(g.inset, g.floor - g.cut, 90, 1),
    ...lower.map(x => pose(x, g.floor, 0, 1)),
    pose(w - g.inset, g.floor - g.cut, -90, 1),
    pose(w - g.inset, g.ceiling + g.cut, -90, 1),
    ...(closed ? [pose(g.hi, g.ceiling, 180, 1), pose(g.lo, g.ceiling, 180, 1)] : []),
  ];
  const rightLower = lower.length + 2, rightUpper = rightLower + 1,
    entry = anchor ? 2 + lower.indexOf(anchor.x) : descending ? rightUpper : 1,
    exit = anchor ? entry : descending ? rightLower : 0,
    target = floor ? 2 + lower.indexOf(floor.perch) : entry,
    start = anchor ? { ...anchor, face: 1 } : portalStart,
    nodes = [];
  let current = start, index = entry;
  const step = (kind, to, gaze) => {
    if (current.x === to.x && current.y === to.y && current.angle === to.angle &&
        current.face === to.face && kind !== 'perch') return;
    nodes.push({ kind, from: current, to, ...(gaze === undefined ? {} : { gaze }) });
    current = to;
  };
  // Both endpoint constraints sample the same physical walk. Long
  // detours compete with local exploration according to distance in
  // body lengths, rather than a fair coin between short and long arcs.
  const lengths = [0];
  for (let i = 0; i < rail.length; i++) {
    const a = rail[i], b = rail[(i + 1) % rail.length];
    lengths.push(lengths[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const perimeter = lengths.at(-1);
  const direction = (from, to) => {
    if (!closed || from === to) return Math.sign(to - from) || 1;
    const forward = (lengths[to] - lengths[from] + perimeter) % perimeter;
    const backward = perimeter - forward;
    const mass = distance => 1 / (1 + distance / surface.size);
    const a = mass(forward), b = mass(backward);
    return random() * (a + b) < a ? 1 : -1;
  };
  const first = closed && !anchor ? -1 : cover && closed && entry === target ? (random() < .5 ? -1 : 1) : direction(entry, target),
    last = closed && (!anchor || cover) ? first : direction(target, exit);
  const startFace = anchor ? first : portalStart.face;
  if (anchor) current = { ...start, face: startFace };
  else step('move', { ...rail[entry], face: portalStart.face });
  const walk = (to, dir, full = false) => {
    if (!closed) dir = Math.sign(to - index) || dir;
    if (current.face !== dir) step('corner', { ...current, face: dir });
    let count = (dir > 0 ? to - index : index - to);
    if (closed) count = (count + rail.length) % rail.length || (full ? rail.length : 0);
    for (let i = 0; i < count; i++) {
      index = (index + dir + rail.length) % rail.length;
      const point = { ...rail[index], face: dir };
      step(current.angle === point.angle ? 'move' : 'corner', point);
    }
  };
  walk(target, first, Boolean(closed && cover && entry === target));
  if (floor) step('perch', { ...current, face: last }, floor.gaze);
  walk(exit, last);
  if (!anchor) {
    if (current.face !== portalEnd.face) step('corner', { ...current, face: portalEnd.face });
    step('move', portalEnd);
  } else if (current.y !== anchor.y) step('move', { ...anchor, face: current.face });
  return { nodes, start: anchor ? { ...start, face: startFace } : start, end: current };
}
