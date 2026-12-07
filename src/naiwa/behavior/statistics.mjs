import { EPS } from '../planning/reservations.mjs';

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

export function summarizeBehavior(members, encounters, clips, policy, next) {
  const { advanceMemory: advance, memory: { baseline } } = policy;
  // Summarize the final animation, not speculative route alternatives.
  const contactByActor = new Map();
  for (const e of encounters)
    for (const id of e.actors) contactByActor.set(id, (contactByActor.get(id) || 0) + e.duration);
  if (advance)
    for (const member of members) {
      const row = (next.traits[member.identity] ??= {}),
        history = baseline.visits[member.identity] ?? {};
      const seen = new Set(),
        segments = member.plan.flatMap((p) => {
          if (p.segments.length) for (const key of policy.habitatKeys.get(p.name)) seen.add(key);
          return p.segments;
        });
      const uses = (next.actions[member.identity] ??= {});
      for (const v of segments) {
        const c = clips[v.clip];
        if (v.duration + EPS >= c.duration) uses[v.clip] = (uses[v.clip] || 0) + 1;
      }
      const gait = policy.gaitPeriod;
      let elapsed = 0,
        motion = 0;
      for (const v of segments) {
        elapsed += v.duration;
        motion +=
          v.duration *
          (v.from.x !== v.to.x || v.from.y !== v.to.y ? 1 : policy.clipActivity.get(v.clip));
      }
      const visible = [...member.reservations.values()]
        .flat()
        .reduce((n, v) => n + (v.visible ? v.visible[1] - v.visible[0] : 0), 0);
      const stats = {
        motion: motion / gait,
        elapsed: elapsed / gait,
        contact: Math.min(visible, contactByActor.get(member.id) || 0) / gait,
        visible: visible / gait,
        novel: [...seen].reduce((sum, key) => sum + 1 / (1 + (history[key] || 0)), 0),
        visits: seen.size,
        energy: elapsed ? 1 - motion / elapsed : 0.5,
        cycles: 1,
      };
      for (const [key, value] of Object.entries(stats)) row[key] = (row[key] || 0) + value;
    }
  const coverage = new Set(),
    actorCoverage = [];
  for (const member of members) {
    const segments = member.plan
        .flatMap((s) => s.segments.map((v) => ({ s, v })))
        .sort((a, b) => a.v.at - b.v.at),
      actions = new Set();
    let moving = 0,
      stationary = 0,
      longest = 0,
      run = 0,
      end = -Infinity,
      last = null;
    for (const { s, v } of segments) {
      if (v.duration + EPS >= clips[v.clip].duration) {
        actions.add(v.clip);
        coverage.add(v.clip);
      }
      const moves = v.from.x !== v.to.x || v.from.y !== v.to.y;
      if (moves) {
        moving += v.duration;
        run = 0;
      } else {
        stationary += v.duration;
        run = (last === s.name && Math.abs(end - v.at) < EPS ? run : 0) + v.duration;
        longest = Math.max(longest, run);
      }
      end = v.at + v.duration;
      last = s.name;
    }
    actorCoverage.push({
      id: member.id,
      identity: member.identity,
      actions: [...actions].sort(),
      moving,
      stationary,
      longestStationary: longest,
      extraVisits: member.extraVisits ?? 0,
      excursions: member.excursions ?? 0,
      residual: member.slack ?? 0,
    });
  }
  return { actions: [...coverage].sort(), actors: actorCoverage };
}
