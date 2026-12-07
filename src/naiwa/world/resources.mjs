import { giftKinds } from '../../domain/visitor/semantics.mjs';
export { resourceGlyph, resourceGlyphDefs, resourceLayer } from '../rendering/resources.mjs';
import { hash } from '../../core/hash.ts';
const kindIndex = new Map(giftKinds.map((c, i) => [c[0], i]));
export const resourceKinds = (inventory) =>
  giftKinds
    .filter((c) => inventory[c[0]]?.count > 0)
    .map((c) => ({ kind: c[0], label: c[2], ...inventory[c[0]] }));
function resourceEvidence(history, date, activeSources) {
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
  return { exposure, personal };
}

function availableFood(activeSources, stock) {
  return Object.keys(activeSources)
    .filter((k) => k.startsWith('food:') && !stock[k])
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
}

function layoutResources(s, inventory, date, activeSources, units, { exposure, personal }) {
  const entries = resourceKinds(inventory).flatMap((item) => {
      if (item.kind !== 'food') return [item];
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
      y: g.floor,
      radius,
      perch: Math.max(g.lo + g.halfWidth, Math.min(g.hi - g.halfWidth, x - reach)),
      reach,
      index: kindIndex.get(item.kind),
      exposure: exposure[item.kind] ?? 0,
      personal: personal[item.kind] ?? {},
    };
  });
}
export function resourceSites(s, inventory, history, date, activeSources = {}, stock = {}) {
  return layoutResources(
    s, inventory, date, activeSources, availableFood(activeSources, stock),
    resourceEvidence(history, date, activeSources),
  );
}

export function placeResources(surfaces, inventory, history, date, activeSources, stock) {
  const units = availableFood(activeSources, stock);
  const available = resourceKinds(inventory).filter((r) => r.kind !== 'food' || units.length);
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
  if (!assigned.size) return;
  const evidence = resourceEvidence(history, date, activeSources);
  for (const [s, group] of assigned)
    s.resources = layoutResources(s, group, date, activeSources, units, evidence);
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
  food: { verb: 'consume', clips: ['destroy_sniff'] },
  toy: { verb: 'roll', clips: ['destroy_slam', 'destroy_rise', 'laugh', 'original_laugh'] },
  book: { verb: 'inspect', clips: ['destroy_sniff', 'idle_special'] },
  facility: { verb: 'rest', clips: ['rest_prone'] },
  plant: { verb: 'tend', clips: ['destroy_sniff'] },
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
      dy > 1 ||
      dx >= distance
    )
      continue;
    nearest = r;
    distance = dx;
  }
  return nearest;
}
// Measure the same native action families in planning and realized events.
// A longer sequence of aliases does not earn a larger preference merely
// because it has been split into more motion primitives.
const motionName = (item) => typeof item === 'string' ? item : item.clip;
const matchesResource = (rule, name, repertoire) => rule.clips.includes(repertoire.source(name));

export function resourcePreference(surface, pose, sequence, repertoire, clipDuration) {
  if (!pose) return 1;
  const r = nearestResource(surface, { from: pose, to: pose });
  const rule = actions[r?.kind];
  if (!rule) return 1;
  let duration = 0;
  let matched = 0;
  for (const item of sequence) {
    const name = motionName(item);
    const seconds = clipDuration(name);
    duration += seconds;
    if (matchesResource(rule, name, repertoire)) matched += seconds;
  }
  return duration ? 1 + (matched / duration) * Math.log1p(r.weight ?? r.count) : 1;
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
  repertoire,
  commit = true,
) {
  const byName = new Map(surfaces.filter((s) => s.resources?.length).map((s) => [s.name, s]));
  const candidates = new Map();
  for (const m of members)
    for (const part of m.plan) {
      const s = byName.get(part.name);
      if (!s) continue;
      let pending = null;
      const flush = () => {
        if (!pending) return;
        const { localStart, localEnd, direction, forward, ...event } = pending;
        // One contiguous interaction consumes at most one item. A reversed
        // motion can complete the gesture but cannot initiate consumption.
        const at = ((localStart - m.phase) % duration + duration) % duration;
        const end = at + localEnd - localStart;
        if (forward && end <= duration + 1e-7) {
          const key = s.name + '|' + event.kind;
          if (!candidates.has(key)) candidates.set(key, []);
          candidates.get(key).push({ ...event, at, end: Math.min(duration, end), direction });
        }
        pending = null;
      };
      for (const v of part.segments) {
        const r = nearestResource(s, v);
        const rule = actions[r?.kind];
        if (
          !rule ||
          (!commit && r.kind === 'food') ||
          !matchesResource(rule, v.clip, repertoire) ||
          Math.abs(v.from.x - r.x) > r.reach + 1e-6
        ) {
          flush();
          continue;
        }
        const direction = Math.sign(r.x - v.from.x);
        if (pending && (
          pending.kind !== r.kind ||
          pending.direction !== direction ||
          Math.abs(pending.localEnd - v.at) > 1e-7
        )) flush();
        if (!pending) pending = {
          surface: s.name,
          kind: r.kind,
          verb: rule.verb,
          actor: m.id,
          identity: m.identity,
          clip: repertoire.source(v.clip),
          localStart: v.at,
          localEnd: v.at,
          direction,
          forward: false,
          source: r.source,
          sourceActor: r.sourceActor,
        };
        pending.localEnd = v.at + v.duration;
        pending.forward ||= !v.reverse;
      }
      flush();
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
