import { EPS } from '../planning/reservations.mjs';
import { sampleMotionFootage } from '../motion/sampling.mjs';
import { actorTimeline, cycleEnergy } from './memory.mjs';

export function occupancy(members, total) {
  const events = new Map();
  for (const member of members)
    for (const [name, spans] of member.reservations) {
      if (!events.has(name)) events.set(name, []);
      const e = events.get(name);
      for (const s of spans) if (s.visible) e.push([s.visible[0], 1], [s.visible[1], -1]);
    }
  const seconds = [];
  for (const e of events.values()) {
    e.sort((a, b) => a[0] - b[0]);
    let n = 0,
      last = 0;
    for (const [t, d] of e) {
      if (n > 0) seconds[n] = (seconds[n] ?? 0) + Math.max(0, t - last);
      n += d;
      last = t;
    }
  }
  return {
    period: total,
    surfaceSecondsByOccupancy: Array.from(
      { length: members.length },
      (_, i) => seconds[i + 1] ?? 0,
    ),
  };
}

// Union on the world clock: simultaneous encounters contribute once to
// an individual's social exposure, irrespective of group size.
function intervalUnion(spans) {
  spans.sort(([a], [b]) => a - b);
  const union = [];
  for (const [lo, hi] of spans) {
    const last = union.at(-1);
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi);
    else union.push([lo, hi]);
  }
  return union;
}

function overlapSeconds(a, b) {
  let i = 0, j = 0, seconds = 0;
  while (i < a.length && j < b.length) {
    const [lo, hi] = a[i], [from, to] = b[j];
    seconds += Math.max(0, Math.min(hi, to) - Math.max(lo, from));
    if (hi <= to) i++;
    else j++;
  }
  return seconds;
}

// Close a run across the periodic seam only on the same physical surface.
function periodicRun(total) {
  let first = null, last = null, longest = 0;
  return {
    add(surface, at, duration) {
      if (last && last.surface === surface && Math.abs(last.end - at) < EPS)
        last.end = at + duration;
      else {
        last = { surface, at, end: at + duration };
        first ??= last;
      }
      longest = Math.max(longest, last.end - last.at);
    },
    break() { last = null; },
    value() {
      if (first && last && first !== last && first.surface === last.surface &&
          first.at < EPS && Math.abs(last.end - total) < EPS)
        return Math.max(longest, first.end + total - last.at);
      return longest;
    },
  };
}

export function summarizeBehavior(members, encounters, journeys, clips, policy, next, total) {
  const { advanceMemory: advance, memory: { baseline }, repertoire } = policy;
  const contactByActor = new Map();
  for (const e of [...encounters, ...journeys.map((v) => ({ ...v, actors: [v.leader, v.follower] }))])
    for (const id of e.actors) {
      let spans = contactByActor.get(id);
      if (!spans) contactByActor.set(id, (spans = []));
      spans.push([e.at, e.at + e.duration]);
    }
  const coverage = new Set(), nativeCoverage = new Map(), actorCoverage = [];
  const frameCoverage = (rows) => Object.fromEntries(
    [...rows].sort(([a], [b]) => a.localeCompare(b)).map(([name, frames]) => [
      name, { covered: frames.size, available: clips[name].unique },
    ]),
  );
  const merge = (target, name, frames) => {
    let seen = target.get(name);
    if (!seen) target.set(name, (seen = new Set()));
    for (const frame of frames) seen.add(frame);
  };
  for (const member of members) {
    const timeline = actorTimeline(member), energy = cycleEnergy(timeline, total, policy);
    const actions = new Set(), nativeFrames = new Map(), families = new Map();
    const seen = new Set();
    const uses = advance ? (next.actions[member.identity] ??= {}) : null;
    const stationaryRun = periodicRun(total), proneRun = periodicRun(total);
    let moving = 0, stationary = 0, prone = 0, expressive = 0, quiet = 0;
    for (const { surface: s, v } of timeline) {
      const clip = clips[v.clip];
      if (v.duration + EPS >= clip.duration) {
        actions.add(v.clip);
        coverage.add(v.clip);
      }
      if (uses) uses[v.clip] = (uses[v.clip] || 0) + v.duration / clip.duration;
      const moves = v.from.x !== v.to.x || v.from.y !== v.to.y;
      if (moves) {
        moving += v.duration;
        stationaryRun.break();
      } else {
        stationary += v.duration;
        stationaryRun.add(s.name, v.at, v.duration);
        if (clip.unique > 1) expressive += v.duration;
        else quiet += v.duration;
      }
      if (clip.unique > 1) {
        const name = repertoire.source(v.clip);
        families.set(name, (families.get(name) ?? 0) + v.duration);
      }
      if (v.clip === 'rest_prone') {
        prone += v.duration;
        proneRun.add(s.name, v.at, v.duration);
      } else proneRun.break();
    }
    // Use exactly the sampled frame sequence consumed by SVG rendering.
    // The existing WeakMap shares this computation with the renderer.
    for (const part of member.plan) {
      if (!part.segments.length) continue;
      if (advance) for (const key of policy.habitatKeys.get(part.name)) seen.add(key);
      const { runs, actions: sampled } = sampleMotionFootage(part.segments, { clips }, policy.motion);
      for (const [j, run] of runs.entries()) {
        const native = clips[run.clip].source ?? run.clip;
        merge(nativeFrames, native, sampled[j].sequence);
        merge(nativeCoverage, native, sampled[j].sequence);
      }
    }
    const visibility = [];
    for (const spans of member.reservations.values())
      for (const v of spans) if (v.visible) visibility.push(v.visible);
    const visibleSpans = intervalUnion(visibility);
    const visible = visibleSpans.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
    const contact = overlapSeconds(intervalUnion(contactByActor.get(member.id) ?? []), visibleSpans);
    const activeTime = [...families.values()].reduce((sum, n) => sum + n, 0);
    const entropy = activeTime ? -[...families.values()].reduce((sum, n) => {
      const p = n / activeTime;
      return sum + p * Math.log(p);
    }, 0) : 0;
    if (advance) {
      const row = (next.traits[member.identity] ??= {}),
        history = baseline.visits[member.identity] ?? {}, gait = policy.gaitPeriod;
      const stats = {
        motion: energy.effort / gait,
        elapsed: total / gait,
        contact: contact / gait,
        visible: visible / gait,
        novel: [...seen].reduce((sum, key) => sum + 1 / (1 + (history[key] || 0)), 0),
        visits: seen.size,
        energy: energy.mean,
        cycles: 1,
      };
      for (const [key, value] of Object.entries(stats)) row[key] = (row[key] || 0) + value;
    }
    actorCoverage.push({
      id: member.id, identity: member.identity,
      actions: [...actions].sort(),
      nativeFrameCoverage: frameCoverage(nativeFrames),
      moving, stationary, expressive, quiet, visible, energy,
      effectiveMotionFamilies: activeTime ? Math.exp(entropy) : 0,
      longestStationary: stationaryRun.value(), prone, longestProne: proneRun.value(),
      contact,
      extraVisits: member.extraVisits ?? 0,
      excursions: member.excursions ?? 0,
      residual: member.slack ?? 0,
    });
  }
  return {
    actions: [...coverage].sort(),
    nativeFrameCoverage: frameCoverage(nativeCoverage),
    actors: actorCoverage,
  };
}
