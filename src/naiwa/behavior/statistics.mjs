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

export function summarizeBehavior(members, encounters, clips, policy, next, total) {
  const { advanceMemory: advance, memory: { baseline }, repertoire } = policy;
  const contactByActor = new Map();
  for (const e of encounters)
    for (const id of e.actors) contactByActor.set(id, (contactByActor.get(id) || 0) + e.duration);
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
    let moving = 0, stationary = 0, longest = 0, prone = 0, longestProne = 0,
      proneRun = 0, run = 0, end = -Infinity, last = null, expressive = 0, quiet = 0;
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
        run = 0;
      } else {
        stationary += v.duration;
        run = (last === s.name && Math.abs(end - v.at) < EPS ? run : 0) + v.duration;
        longest = Math.max(longest, run);
        if (clip.unique > 1) expressive += v.duration;
        else quiet += v.duration;
      }
      if (clip.unique > 1) {
        const name = repertoire.source(v.clip);
        families.set(name, (families.get(name) ?? 0) + v.duration);
      }
      if (v.clip === 'rest_prone') {
        prone += v.duration;
        proneRun = (last === s.name && Math.abs(end - v.at) < EPS ? proneRun : 0) + v.duration;
        longestProne = Math.max(longestProne, proneRun);
      } else proneRun = 0;
      end = v.at + v.duration;
      last = s.name;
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
    let visible = 0;
    for (const spans of member.reservations.values())
      for (const v of spans) visible += v.visible ? v.visible[1] - v.visible[0] : 0;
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
        contact: Math.min(visible, contactByActor.get(member.id) || 0) / gait,
        visible: visible / gait,
        novel: [...seen].reduce((sum, key) => sum + 1 / (1 + (history[key] || 0)), 0),
        visits: seen.size,
        energy: energy.start,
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
      longestStationary: longest, prone, longestProne,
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
