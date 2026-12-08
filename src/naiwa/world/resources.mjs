import { giftKinds } from '../../domain/visitor/semantics.mjs';
export { resourceGlyph, resourceGlyphDefs, resourceLayer } from '../rendering/resources.mjs';
import { hash } from '../../core/hash.ts';
import { maximumAssignment } from '../../core/assignment.mjs';
import { rollingSite, connectBallTurns, alignResourceTurns } from '../motion/object.mjs';
const kindIndex = new Map(giftKinds.map((c, i) => [c[0], i]));
export const resourceKinds = (inventory) =>
  giftKinds
    .filter((c) => inventory[c[0]]?.count > 0)
    .map((c) => ({ kind: c[0], label: c[2], ...inventory[c[0]] }));
function resourceEvidence(history, date, activeSources) {
  const prior = history?.date === date ? history.baseline : history?.next,
    exposure = {},
    personal = {}, usage = {};
  for (const [identity, row] of Object.entries(prior ?? {}))
    for (const [key, record] of Object.entries(row)) {
      if (record?.kind && activeSources[key] === record.actor) {
        exposure[record.kind] = (exposure[record.kind] ?? 0) + record.days;
        (personal[record.kind] ??= {})[identity] =
          ((personal[record.kind] ?? {})[identity] ?? 0) + record.days;
        (usage[record.kind] ??= {})[identity] =
          ((usage[record.kind] ?? {})[identity] ?? 0) + (record.uses ?? 0);
      }
    }
  return { exposure, personal, usage };
}

function availableFood(activeSources, stock) {
  return Object.keys(activeSources)
    .filter((k) => k.startsWith('food:') && !stock[k])
    .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));
}

// The same layout feasibility determines assignment and final drawing.
function reachableLayout(g, count) {
  if (!count || g.floor < g.height) return [];
  const cell = (g.hi - g.lo) / count;
  const radius = Math.min(g.halfWidth / 2, cell / 4, (g.floor - g.ceiling) / 5);
  if (!(radius > 0)) return [];
  const lo = g.lo + g.halfWidth, hi = g.hi - g.halfWidth;
  if (hi < lo) return [];
  const reach = g.halfWidth + radius;
  const result = [];
  for (let i = 0; i < count; i++) {
    const a = g.lo + cell * i + radius, b = g.lo + cell * (i + 1) - radius;
    const center = (a + b) / 2;
    let x, cost = Infinity;
    for (const side of [-1, 1]) {
      const lower = Math.max(a, lo - side * reach);
      const upper = Math.min(b, hi - side * reach);
      if (upper < lower) continue;
      const candidate = Math.max(lower, Math.min(upper, center));
      const delta = Math.abs(candidate - center);
      if (delta < cost) { x = candidate; cost = delta; }
    }
    if (x === undefined) return [];
    const perches = [-1, 1].flatMap((side) => {
      const perch = x + side * reach;
      return perch >= lo - Number.EPSILON * Math.max(1, Math.abs(lo)) &&
        perch <= hi + Number.EPSILON * Math.max(1, Math.abs(hi))
        ? [{ perch: Math.max(lo, Math.min(hi, perch)), gaze: -side }] : [];
    });
    if (!perches.length) return [];
    result.push({ x, y: g.floor, radius, reach, perches });
  }
  return result;
}

function layoutResources(s, inventory, date, activeSources, units, { exposure, personal, usage }) {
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
  const positions = reachableLayout(g, entries.length);
  if (!positions.length) return [];
  return entries.map((item, i) => {
    const age = Math.max(0, (Date.parse(date) - Date.parse(item.first)) / 86400000);
    return {
      ...item,
      growth: item.kind === 'plant' ? 1 - 1 / (1 + age + item.count) : null,
      ...(item.kind === 'toy' ? rollingSite(positions[i], g, i, entries.length) : positions[i]),
      index: kindIndex.get(item.kind),
      exposure: exposure[item.kind] ?? 0,
      personal: personal[item.kind] ?? {},
      usage: usage[item.kind] ?? {},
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
  const assigned = new Map(), feasibility = new Map(candidates.map((s) => [s, new Map()]));
  const affinities = { book: 'works', plant: 'evolution', keepsake: 'impact' };
  for (const item of available) {
    let chosen = null,
      best = -Infinity;
    for (const s of candidates) {
      const g = s.geometry,
        capacity = (g.hi - g.lo) / (2 * g.halfWidth),
        n = Object.keys(assigned.get(s) ?? {}).length;
      const cache = feasibility.get(s);
      if (!cache.has(n + 1)) cache.set(n + 1, reachableLayout(g, n + 1).length > 0);
      if (!cache.get(n + 1)) continue;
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
  const marks = (s.geometry.interests ?? []).filter(x=>x>=lo&&x<=hi);
  // A data region occupies at most its physical body footprint; the rest
  // of the continuous floor remains available for ordinary exploration.
  const free = () => {
    const fraction = Math.min(1,marks.length*2*s.geometry.halfWidth/Math.max(Number.EPSILON,hi-lo));
    if (marks.length && random()<fraction/(1+fraction)) {
      const x = marks[Math.floor(random()*marks.length)];
      return {perch:x};
    }
    return {perch:lo+(hi-lo)*random()};
  };
  const sites = s.resources ?? [];
  if (!sites.length) return free();
  // Each gift competes once with free exploration. The two legal sides
  // share its probability mass rather than doubling its attraction.
  const choices = [];
  let mass = 1;
  for (const r of sites) {
    const perches = r.perches.filter(({ perch }) => perch >= lo && perch <= hi);
    if (!perches.length) continue;
    const weight = Math.log1p(r.weight ?? r.count) /
      (1 + Math.log1p(r.exposure ?? 0) + Math.log1p(r.personal?.[identity] ?? 0));
    choices.push({ perches, weight });
    mass += weight;
  }
  let u = random() * mass;
  if (u < 1) return free();
  u--;
  for (const { perches, weight } of choices) {
    if (u < weight) return perches[Math.floor(u / weight * perches.length)];
    u -= weight;
  }
  return free();
}
const actions = {
  food: { verb: 'consume', clips: ['destroy_sniff'] },
  toy: { verb: 'roll', clips: ['destroy_slam', 'destroy_rise'] },
  book: { verb: 'inspect', clips: ['destroy_sniff', 'idle_special'] },
  facility: { verb: 'rest', clips: ['rest_prone'] },
  plant: { verb: 'tend', clips: ['destroy_sniff'] },
  clothing: { verb: 'inspect', clips: ['destroy_sniff', 'idle_special'] },
  keepsake: { verb: 'inspect', clips: ['destroy_sniff', 'idle_special'] },
};
function nearestResource(surface, v, contact = false) {
  if (v.from.angle !== 0 || v.to.angle !== 0 || v.from.x !== v.to.x || v.from.y !== v.to.y)
    return null;
  let nearest = null,
    distance = Infinity;
  for (const r of surface.resources ?? []) {
    const dx = Math.abs(v.from.x - r.x),
      dy = Math.abs(v.from.y - surface.geometry.floor);
    if (
      dx > r.reach + (contact ? 1e-6 : surface.geometry.radius) ||
      (r.kind === 'toy' && contact && dx < r.clearance - 1e-6) ||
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

export function resourcePreference(surface, pose, sequence, repertoire, clipDuration, opportunity) {
  if (!pose) return 1;
  const r = nearestResource(surface, { from: pose, to: pose }, true);
  const rule = actions[r?.kind];
  if (!rule) return 1;
  let duration = 0;
  let matched = 0, accessible = 0;
  for (const item of sequence) {
    const name = motionName(item);
    const seconds = clipDuration(name);
    if (matchesResource(rule, name, repertoire)) {
      matched += seconds;
      accessible += seconds * (opportunity?.(r, duration, seconds, Math.sign(r.x - pose.x)) ?? 1);
    }
    duration += seconds;
  }
  if (!matched) return 1;
  const access = accessible / matched;
  // Non-resource motions retain their neutral mass. Conflicting intended
  // uses lose their attraction, while feasible replies may gain it.
  return (1 + (accessible / duration) * Math.log1p(r.weight ?? r.count)) *
    (1 - (matched / duration) * (1 - Math.min(1, access)));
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
// Earliest finishing intervals give maximum cardinality on a line.
// On a circle, condition on each possible first event. A doubled start
// order, suffix minima and binary lifting evaluate every greedy chain
// in O(n log n), including interactions crossing the animation seam.
export function selectResourceInteractions(rows, duration, resource, date) {
  if (!rows.length) return [];
  const score = (v) => 1 / (1 + (resource.usage?.[v.identity] ?? 0));
  const rank = new Map(rows.map((v) => [v, hash(JSON.stringify([
    date, resource.kind, v.identity, v.at, v.end,
  ]))]));
  const order = (a, b) => a.end - b.end || score(b) - score(a) ||
    rank.get(a).localeCompare(rank.get(b));
  if (resource.kind === 'food') {
    const selected = [];
    let end = -Infinity;
    for (const v of [...rows].sort(order)) {
      if (selected.length >= resource.units.length) break;
      if (v.at < end || v.end > duration) continue;
      selected.push(v);
      end = v.end;
    }
    return selected;
  }
  const first = [...rows].sort((a, b) => a.at - b.at || order(a, b));
  const n = first.length, m = n * 2;
  const at = (i) => first[i % n].at + (i >= n ? duration : 0);
  const end = (i) => first[i % n].end + (i >= n ? duration : 0);
  const best = new Int32Array(m + 1).fill(-1);
  for (let i = m - 1; i >= 0; i--) {
    const j = best[i + 1];
    best[i] = j < 0 || end(i) < end(j) ||
      (end(i) === end(j) && order(first[i % n], first[j % n]) < 0) ? i : j;
  }
  const successor = new Int32Array(m).fill(-1);
  const benefit = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let lo = i + 1, hi = m;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (at(mid) < end(i)) lo = mid + 1;
      else hi = mid;
    }
    successor[i] = best[lo];
    if (successor[i] >= 0) benefit[i] = score(first[successor[i] % n]);
  }
  const jumps = [successor], gains = [benefit];
  for (let step = 2; step < n; step *= 2) {
    const prior = jumps.at(-1), weights = gains.at(-1);
    const jump = new Int32Array(m).fill(-1), gain = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const j = prior[i];
      if (j >= 0 && prior[j] >= 0) {
        jump[i] = prior[j];
        gain[i] = weights[i] + weights[j];
      }
    }
    jumps.push(jump); gains.push(gain);
  }
  let winner = -1, count = 0, fairness = -Infinity;
  for (let i = 0; i < n; i++) {
    const limit = at(i) + duration;
    if (end(i) > limit) continue;
    let j = i, length = 1, weight = score(first[i]);
    for (let k = jumps.length - 1; k >= 0; k--) {
      const next = jumps[k][j];
      if (next >= 0 && end(next) <= limit) {
        weight += gains[k][j]; length += 2 ** k; j = next;
      }
    }
    // Equal-cardinality canonical chains favor underexposed actors.
    if (length > count || (length === count && (weight > fairness ||
        (weight === fairness && rank.get(first[i]) < rank.get(first[winner]))))) {
      winner = i; count = length; fairness = weight;
    }
  }
  const selected = [];
  for (let i = winner; selected.length < count; i = successor[i])
    selected.push(first[i % n]);
  return selected.sort((a, b) => a.at - b.at);
}

// Adjacent committed uses express a real turn change, not an invented
// simultaneous interaction. Reusable objects share the periodic clock.
export function resourceTurns(events, duration) {
  const groups = new Map();
  for (const event of events) {
    const key = JSON.stringify([event.surface, event.kind]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  const turns = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.at - b.at);
    for (let i = 0; i < group.length; i++) {
      if (!i && group[0].kind === 'food') continue;
      const next = group[i], previous = group[(i + group.length - 1) % group.length];
      if (next.actor === previous.actor) continue;
      const wait = (i ? next.at : next.at + duration) - previous.end;
      turns.push({
        surface: next.surface, kind: next.kind, from: previous.actor, to: next.actor,
        at: next.at, wait: Math.max(0, wait),
        alternating: next.direction !== previous.direction,
        handoff: previous.kind === 'toy' && previous.passTo === next.actor,
      });
    }
  }
  return turns;
}

// Use the final, phase-shifted collision-scheduled intervals. No duplicate
// action planner. The same time coordinate is used by the actor SMIL.
// Native intent extraction is shared by prospective planning and final
// object arbitration. A pose alone never creates a use event.
function resourceIntents(m, duration, repertoire, byName, commit = true) {
  const intents = [];
  for (const part of m.plan) {
      const s = byName ? byName.get(part.name) : part;
      if (!s) continue;
      let pending = null;
      const flush = () => {
        if (!pending) return;
        const { localStart, localEnd, direction, forward, ...event } = pending;
        // One contiguous interaction consumes at most one item. A reversed
        // motion can complete the gesture but cannot initiate consumption.
        const at = ((localStart - m.phase) % duration + duration) % duration;
        const end = at + localEnd - localStart;
        // Consumables have a one-way inventory clock. Reusable objects
        // can finish an interaction after the animation's periodic seam.
        if (forward && (event.kind !== 'food' || end <= duration + 1e-7)) {
          intents.push({
            ...event, at, end: event.kind === 'food' ? Math.min(duration, end) : end, direction,
            localAt: localStart,
          });
        }
        pending = null;
      };
      for (const v of part.segments) {
        const r = nearestResource(s, v, true);
        const rule = actions[r?.kind];
        if (
          !rule ||
          (!commit && r.kind === 'food') ||
          !matchesResource(rule, v.clip, repertoire)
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
          ...(r.kind === 'toy' ? { clearance: Math.max(0, Math.abs(r.x - v.from.x) - r.clearance) } : {}),
          forward: false,
          source: r.source,
          sourceActor: r.sourceActor,
        };
        pending.localEnd = v.at + v.duration;
        pending.forward ||= !v.reverse;
      }
      flush();
    }
  return intents;
}

// A local prospective view of peer intents. It is refreshed after each
// actor's native schedule changes; final arbitration retains ownership of
// consumables and the committed set of interactions.
export function resourceOpportunityIndex(members, total, repertoire, gait) {
  const byMember = new Map(members.map((m) => [m, resourceIntents(m, total, repertoire)]));
  const lower = (a, x) => {
    let lo = 0, hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (a[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const keyOf = (surface, kind) => JSON.stringify([surface, kind]);
  return {
    refresh(member) {
      byMember.set(member, resourceIntents(member, total, repertoire));
    },
    forMember(member) {
      const grouped = new Map();
      for (const [peer, intents] of byMember) {
        if (peer === member) continue;
        for (const event of intents) {
          const key = keyOf(event.surface, event.kind);
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key).push(event);
        }
      }
      const index = new Map();
      for (const [key, events] of grouped) {
        const spans = [], ends = new Map();
        for (const event of events) {
          for (const shift of [-total, 0, total]) {
            spans.push([event.at + shift, event.end + shift]);
            if (!ends.has(event.direction)) ends.set(event.direction, []);
            ends.get(event.direction).push(event.end + shift);
          }
        }
        spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const union = [];
        for (const span of spans) {
          const last = union.at(-1);
          if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
          else union.push(span);
        }
        const starts = union.map((v) => v[0]);
        const prefix = new Float64Array(union.length + 1);
        for (let i = 0; i < union.length; i++) prefix[i + 1] = prefix[i] + union[i][1] - union[i][0];
        for (const row of ends.values()) row.sort((a, b) => a - b);
        const area = (t) => {
          const i = lower(starts, t) - 1;
          return i < 0 ? 0 : prefix[i] + Math.min(union[i][1] - union[i][0], t - union[i][0]);
        };
        index.set(key, { area, ends });
      }
      return (surface, local) => (resource, offset, seconds, direction) => {
        if (!(seconds > 0)) return 1;
        const row = index.get(keyOf(surface.name, resource.kind));
        if (!row) return 1;
        const start = ((local + offset - member.phase) % total + total) % total;
        const end = start + seconds;
        const free = Math.max(0, Math.min(1, 1 - (row.area(end) - row.area(start)) / seconds));
        if (resource.kind === 'food') return free;
        // Opposite-side interaction after a real peer use is an opportunity
        // to reciprocate. The response fades on the native gait timescale.
        const prior = row.ends.get(-direction);
        const j = prior ? lower(prior, start + Number.EPSILON * Math.max(1, start)) - 1 : -1;
        const reply = direction && j >= 0 ? Math.exp(-Math.max(0, start - prior[j]) / gait) : 0;
        return free * (1 + reply);
      };
    },
  };
}

export function resourceLifecycle(
  surfaces,
  members,
  duration,
  baseline,
  date,
  activeSources,
  repertoire,
  manifest,
  motion,
  commit = true,
) {
  const byName = new Map(surfaces.filter((s) => s.resources?.length).map((s) => [s.name, s]));
  const candidates = new Map();
  for (const m of members)
    for (const event of resourceIntents(m, duration, repertoire, byName, commit)) {
      const key = event.surface + '|' + event.kind;
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push(event);
    }
  const next = { ...baseline },
    events = [];
  for (const s of byName.values())
    for (const r of s.resources) {
      const rows = candidates.get(s.name + '|' + r.kind) ?? [];
      let unit = 0;
      const selected = selectResourceInteractions(rows, duration, r, date);
      const linked = r.kind === 'toy' ? connectBallTurns(
        selected, duration, r, members.map((m) => m.reservations.get(s.name) ?? []),
      ) : selected;
      for (const v of alignResourceTurns(linked, members, manifest, motion, r, s.size)) {
        if (r.kind === 'food') {
          if (unit >= r.units.length) break;
          const key = r.units[unit++];
          v.source = Number(key.slice(5));
          v.sourceActor = activeSources[key];
          v.remaining = r.units.length - unit;
          next[key] = { actor: v.sourceActor, date, identity: v.identity };
        }
        events.push(v);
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
export function resourceMemory(previous, date, activeSources, observations, events) {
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
        uses: 0, contacts: 0, initialContactSeconds: 0,
      });
  }
  for (const event of events) {
    const key = event.kind + ':' + event.source;
    if (activeSources[key] !== event.sourceActor) continue;
    const id = JSON.stringify([event.identity, key]);
    let v = current.get(id);
    if (!v) {
      v = {
        identity: event.identity, key, kind: event.kind, source: event.source,
        actor: event.sourceActor, seconds: event.end - event.at,
        uses: 0, contacts: 0, initialContactSeconds: 0,
      };
      current.set(id, v);
    }
    v.uses++;
    if (event.contactMode !== 'nearby') {
      v.contacts++;
      v.initialContactSeconds += event.initialContactSeconds;
    }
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
      uses: (prior?.uses ?? 0) + v.uses,
      contacts: (prior?.contacts ?? 0) + v.contacts,
      initialContactSeconds: (prior?.initialContactSeconds ?? 0) + v.initialContactSeconds,
      last: date,
    };
  }
  return { date, baseline, next };
}

// An encountered accessory gift receives a stable, source-derived style.
// Permanent residents retain their own ornaments.
export function giftedWardrobe(members, history, date, inventory, wearables) {
  const prior = history?.date === date ? history.baseline : history?.next;
  const actors = members.filter((m) => !m.role).sort((a, b) => a.identity.localeCompare(b.identity));
  const gifts = Object.entries(wearables)
    .filter(([kind, styles]) => inventory[kind] && styles.length)
    .sort(([a], [b]) => a.localeCompare(b));
  const evidence = gifts.map(([kind]) => {
    const item = inventory[kind];
    return actors.map(({ identity }) => {
      const record = prior?.[identity]?.[kind + ':' + item.source];
      return record?.actor === item.sourceActor ? record : null;
    });
  });
  let maxDays = 0, maxSeconds = 0;
  for (const row of evidence)
    for (const record of row) if (record) {
      maxDays = Math.max(maxDays, record.days);
      maxSeconds = Math.max(maxSeconds, record.seconds);
    }
  // First maximize the number of equipped gifts, then total visit days,
  // then total contact time. One gift and one wearable per explorer.
  const count = Math.min(actors.length, gifts.length);
  const cardinality = 1 + count * (maxDays + 1);
  const weights = evidence.map((row) => row.map((record) => record
    ? cardinality + record.days + record.seconds / ((1 + maxSeconds) * (1 + count))
    : 0));
  const assigned = maximumAssignment(weights, actors.length + gifts.length);
  const result = new Map();
  for (let i = 0; i < gifts.length; i++) {
    const j = assigned[i];
    if (j < 0 || j >= actors.length || !evidence[i][j]) continue;
    const [kind, styles] = gifts[i], item = inventory[kind];
    const role = styles[
      parseInt(hash(JSON.stringify([kind, item.source, item.sourceActor])).slice(0, 12), 16) %
        styles.length
    ];
    result.set(actors[j].identity, { role, kind, source: item.source, actor: item.sourceActor });
  }
  return result;
}
