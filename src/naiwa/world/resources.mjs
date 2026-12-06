import { giftKinds } from '../../domain/visitor/state.mjs';
import { fmt, esc } from '../../presentation/svg/primitives.mjs';
import { hash } from '../../core/hash.ts';
const kindIndex = new Map(giftKinds.map((c, i) => [c[0], i]));
export const resourceKinds = (inventory) =>
  giftKinds
    .filter((c) => inventory[c[0]]?.count > 0)
    .map((c) => ({ kind: c[0], label: c[2], ...inventory[c[0]] }));
export function resourceSites(s, inventory, history, date, activeSources = {}, stock = {}) {
  const entries = resourceKinds(inventory).flatMap((item) => {
      if (item.kind !== 'food') return [item];
      const units = Object.keys(activeSources)
        .filter((k) => k.startsWith('food:') && !stock[k])
        .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
      return units.length
        ? [
            {
              ...item,
              units,
              remaining: units.length,
              source: Number(units[0].slice(5)),
              sourceActor: activeSources[units[0]],
            },
          ]
        : [];
    }),
    g = s.geometry;
  const prior = history?.date === date ? history.baseline : history?.next,
    exposure = {},
    personal = {};
  for (const [identity, row] of Object.entries(prior ?? {}))
    for (const [key, record] of Object.entries(row)) {
      if (record?.kind && activeSources[key] === record.actor) {
        exposure[record.kind] = (exposure[record.kind] ?? 0) + record.days;
        (personal[record.kind] ??= {})[identity] =
          ((personal[record.kind] ?? {})[identity] ?? 0) + record.days;
      }
    }
  if (!entries.length || g.floor < g.height) return [];
  // Disjoint object footprints on a shared reachable ground rail. Actors retain the original collision reservations.
  const span = g.hi - g.lo,
    cell = span / entries.length;
  const radius = Math.min(g.halfWidth / 2, cell / 4, (g.floor - g.ceiling) / 5);
  if (!(radius > 0)) return [];
  return entries.map((item, i) => {
    const x = g.lo + cell * (i + 0.5),
      reach = g.halfWidth + radius;
    const age = Math.max(0, (Date.parse(date) - Date.parse(item.first)) / 86400000);
    return {
      ...item,
      growth: item.kind === 'plant' ? 1 - 1 / (1 + age + item.count) : null,
      x,
      y: g.floor - g.bottom,
      radius,
      perch: Math.max(g.lo + g.halfWidth, Math.min(g.hi - g.halfWidth, x - reach)),
      reach,
      index: kindIndex.get(item.kind),
      exposure: exposure[item.kind] ?? 0,
      personal: personal[item.kind] ?? {},
    };
  });
}
export function placeResources(surfaces, inventory, history, date, activeSources, stock) {
  const available = resourceKinds(inventory).filter(
    (r) =>
      r.kind !== 'food' ||
      Object.keys(activeSources).some((k) => k.startsWith('food:') && !stock[k]),
  );
  const candidates = surfaces.filter(
    (s) =>
      !s.home &&
      !s.entry.depth &&
      s.entry.transport === 'full' &&
      s.geometry.floor >= s.geometry.height &&
      s.geometry.hi - s.geometry.lo > 2 * s.geometry.halfWidth,
  );
  const assigned = new Map();
  const affinities = { book: 'works', plant: 'evolution', keepsake: 'impact' };
  for (const item of available) {
    let chosen = null,
      best = -Infinity;
    for (const s of candidates) {
      const g = s.geometry,
        capacity = (g.hi - g.lo) / (2 * g.halfWidth),
        n = Object.keys(assigned.get(s) ?? {}).length;
      const semantic = affinities[item.kind] === s.scope ? 2 : 1;
      const score = (semantic * capacity) / (1 + n) / (1 + n);
      if (score > best) {
        chosen = s;
        best = score;
      }
    }
    if (chosen) {
      const group = assigned.get(chosen) ?? {};
      group[item.kind] = inventory[item.kind];
      assigned.set(chosen, group);
    }
  }
  for (const [s, group] of assigned)
    s.resources = resourceSites(s, group, history, date, activeSources, stock);
}
export function chooseResourcePerch(s, lo, hi, random, identity) {
  const sites = s.resources ?? [];
  if (!sites.length) return lo + (hi - lo) * random();
  // A regular free-space opportunity competes with real resource evidence.
  // No imposed visitation quota; repeated gifts have diminishing influence.
  const weight = (r) =>
    Math.log1p(r.weight ?? r.count) /
    (1 + Math.log1p(r.exposure ?? 0) + Math.log1p(r.personal?.[identity] ?? 0));
  let mass = 1;
  for (const r of sites) mass += weight(r);
  let u = random() * mass;
  if (u < 1) return lo + (hi - lo) * random();
  u--;
  for (const r of sites) {
    u -= weight(r);
    if (u <= 0) return Math.max(lo, Math.min(hi, r.perch));
  }
  return lo + (hi - lo) * random();
}
const actions = {
  food: { verb: 'consume', clips: ['destroy_sniff', 'idle_belly'] },
  toy: { verb: 'roll', clips: ['destroy_slam', 'destroy_rise', 'laugh', 'original_laugh'] },
  book: { verb: 'inspect', clips: ['destroy_sniff', 'idle_belly', 'idle_special'] },
  facility: { verb: 'rest', clips: ['rest_prone'] },
  plant: { verb: 'tend', clips: ['destroy_sniff', 'idle_belly'] },
};
function nearestResource(surface, v) {
  if (v.from.angle !== 0 || v.to.angle !== 0 || v.from.x !== v.to.x || v.from.y !== v.to.y)
    return null;
  let nearest = null,
    distance = Infinity;
  for (const r of surface.resources ?? []) {
    const dx = Math.abs(v.from.x - r.x),
      dy = Math.abs(v.from.y - surface.geometry.floor);
    if (
      dx > r.reach + surface.geometry.radius ||
      dy > surface.geometry.bottom + 1 ||
      dx >= distance
    )
      continue;
    nearest = r;
    distance = dx;
  }
  return nearest;
}
export function resourcePreference(surface, pose, sequence) {
  if (!pose) return 1;
  const r = nearestResource(surface, { from: pose, to: pose });
  if (!r || !actions[r.kind]) return 1;
  const clips = actions[r.kind].clips;
  const match = sequence.reduce(
    (n, v) => n + Number(clips.includes(typeof v === 'string' ? v : v.clip)),
    0,
  );
  return 1 + (match / sequence.length) * Math.log1p(r.weight ?? r.count);
}
export function resourceStock(previous, date, activeSources, revision) {
  // An identical publication replays its original day baseline. A changed
  // source snapshot starts from already committed stock, never resurrecting
  // a previously consumed active gift. The public comment ID is the unit.
  const replay = previous?.date === date && previous?.revision === revision;
  const prior = replay ? previous.baseline : previous?.next;
  return Object.fromEntries(
    Object.entries(prior ?? {}).filter(
      ([key, v]) => key.startsWith('food:') && activeSources[key] === v.actor,
    ),
  );
}
// Use the final, phase-shifted collision-scheduled intervals. No duplicate
// action planner. The same time coordinate is used by the actor SMIL.
export function resourceLifecycle(
  surfaces,
  members,
  duration,
  baseline,
  date,
  activeSources,
  commit = true,
) {
  const byName = new Map(surfaces.filter((s) => s.resources?.length).map((s) => [s.name, s]));
  const candidates = new Map();
  for (const m of members)
    for (const part of m.plan) {
      const s = byName.get(part.name);
      if (!s) continue;
      for (const v of part.segments) {
        const r = nearestResource(s, v),
          rule = actions[r?.kind];
        if (
          !rule ||
          (!commit && r.kind === 'food') ||
          !rule.clips.includes(v.clip) ||
          Math.abs(v.from.x - r.x) > r.reach + 1e-6
        )
          continue;
        const at = (((v.at - m.phase) % duration) + duration) % duration;
        // An event crossing the publication seam is not executed twice.
        if (at + v.duration > duration + 1e-7) continue;
        const key = s.name + '|' + r.kind,
          rows = candidates.get(key) ?? [];
        rows.push({
          surface: s.name,
          kind: r.kind,
          verb: rule.verb,
          actor: m.id,
          identity: m.identity,
          clip: v.clip,
          at,
          end: Math.min(duration, at + v.duration),
          source: r.source,
          sourceActor: r.sourceActor,
        });
        candidates.set(key, rows);
      }
    }
  const next = { ...baseline },
    events = [];
  for (const s of byName.values())
    for (const r of s.resources) {
      const rows = candidates.get(s.name + '|' + r.kind) ?? [];
      rows.sort((a, b) => a.at - b.at || a.actor - b.actor);
      let end = -Infinity,
        unit = 0;
      for (const v of rows) {
        if (v.at < end) continue;
        if (r.kind === 'food') {
          if (unit >= r.units.length) break;
          const key = r.units[unit++];
          v.source = Number(key.slice(5));
          v.sourceActor = activeSources[key];
          v.remaining = r.units.length - unit;
          next[key] = { actor: v.sourceActor, date, identity: v.identity };
        }
        events.push(v);
        end = v.end;
      }
    }
  return { events, stock: { date, baseline, next } };
}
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
              points.push([v.at, '0 0'], [mid, '8 0'], [v.end, '0 0']);
              rotations.push(
                [v.at, '0 0 -8'],
                [mid, fmt(180 / Math.PI) + ' 0 -8'],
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
export function observeResources(surfaces, members, rename = (x) => x) {
  const byName = new Map(surfaces.filter((s) => s.resources?.length).map((s) => [s.name, s]));
  const observations = [];
  for (const member of members)
    for (const part of member.plan) {
      const surface = byName.get(rename(part.name));
      if (!surface) continue;
      const seen = new Map();
      for (const v of part.segments) {
        const nearest = nearestResource(surface, v);
        if (nearest) {
          const r = nearest,
            old = seen.get(r.kind);
          if (old) {
            old.seconds += v.duration;
            old.clips.add(v.clip);
          } else
            seen.set(r.kind, {
              kind: r.kind,
              identity: member.identity,
              actor: member.id,
              surface: surface.name,
              source: r.source,
              sourceActor: r.sourceActor,
              at: v.at,
              seconds: v.duration,
              clips: new Set([v.clip]),
            });
        }
      }
      for (const v of seen.values()) observations.push({ ...v, clips: [...v.clips] });
    }
  return observations;
}
// Advance once per publication date. Recompiling the same date replaces
// that day's evidence; withdrawn gift categories lose current memory.
export function resourceMemory(previous, date, activeSources, observations) {
  const baseline = {};
  for (const [identity, rows] of Object.entries(
    previous?.date === date ? (previous.baseline ?? {}) : (previous?.next ?? {}),
  )) {
    const retained = Object.fromEntries(
      Object.entries(rows).filter(([key, r]) => r && activeSources[key] === r.actor),
    );
    if (Object.keys(retained).length) baseline[identity] = retained;
  }
  const next = Object.fromEntries(Object.entries(baseline).map(([id, rows]) => [id, { ...rows }]));
  const current = new Map();
  for (const v of observations) {
    const key = v.kind + ':' + v.source;
    if (activeSources[key] !== v.sourceActor) continue;
    const id = JSON.stringify([v.identity, key]);
    const old = current.get(id);
    if (old) old.seconds += v.seconds;
    else
      current.set(id, {
        identity: v.identity,
        key,
        kind: v.kind,
        source: v.source,
        actor: v.sourceActor,
        seconds: v.seconds,
      });
  }
  for (const v of current.values()) {
    const row = (next[v.identity] ??= {}),
      prior = row[v.key];
    row[v.key] = {
      kind: v.kind,
      source: v.source,
      actor: v.actor,
      days: (prior?.days ?? 0) + 1,
      seconds: (prior?.seconds ?? 0) + v.seconds,
      last: date,
    };
  }
  return { date, baseline, next };
}

// An encountered accessory gift receives a stable, source-derived style.
// Permanent residents retain their own ornaments.
export function giftedWardrobe(members, history, date, inventory, wearables) {
  const prior = history?.date === date ? history.baseline : history?.next;
  const result = new Map(),
    used = new Set();
  for (const [kind, styles] of Object.entries(wearables)) {
    const item = inventory[kind];
    if (!item) continue;
    let selected = null,
      evidence = null;
    for (const m of members) {
      if (m.role || used.has(m.identity)) continue;
      const record = prior?.[m.identity]?.[kind + ':' + item.source];
      if (!record || record.actor !== item.sourceActor) continue;
      if (
        !evidence ||
        record.days > evidence.days ||
        (record.days === evidence.days && record.seconds > evidence.seconds) ||
        (record.days === evidence.days &&
          record.seconds === evidence.seconds &&
          m.identity < selected.identity)
      ) {
        selected = m;
        evidence = record;
      }
    }
    if (selected) {
      const role =
        styles[
          parseInt(hash(JSON.stringify([kind, item.source, item.sourceActor])).slice(0, 12), 16) %
            styles.length
        ];
      used.add(selected.identity);
      result.set(selected.identity, { role, kind, source: item.source, actor: item.sourceActor });
    }
  }
  return result;
}
