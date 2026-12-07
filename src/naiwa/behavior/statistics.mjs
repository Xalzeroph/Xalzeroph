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
      const seen = new Set();
      const uses = (next.actions[member.identity] ??= {});
      const gait = policy.gaitPeriod;
      let elapsed = 0,
        motion = 0,
        visible = 0;
      for (const part of member.plan) {
        if (part.segments.length)
          for (const key of policy.habitatKeys.get(part.name)) seen.add(key);
        for (const v of part.segments) {
          if (v.duration + EPS >= clips[v.clip].duration) uses[v.clip] = (uses[v.clip] || 0) + 1;
          elapsed += v.duration;
          motion +=
            v.duration *
            (v.from.x !== v.to.x || v.from.y !== v.to.y ? 1 : policy.clipActivity.get(v.clip));
        }
      }
      for (const spans of member.reservations.values())
        for (const v of spans) visible += v.visible ? v.visible[1] - v.visible[0] : 0;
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
    nativeCoverage = new Map(),
    actorCoverage = [];
  const nativeSource = (name) => clips[name].motif?.source ?? name;
  const recordFrames = (target, name) => {
    const source = nativeSource(name);
    // Rest and recovery remain independent derived behaviors, not new
    // expressive source footage. A motif contributes its original frames.
    if (clips[name].derived && !clips[name].motif) return;
    let frames = target.get(source);
    if (!frames) target.set(source, (frames = new Set()));
    for (const frame of clips[name].sequence) frames.add(frame);
  };
  const frameCoverage = (rows) => Object.fromEntries(
    [...rows].sort(([a], [b]) => a.localeCompare(b)).map(([name, frames]) => [
      name, { covered: frames.size, available: clips[name].unique },
    ]),
  );
  for (const member of members) {
    const segments = member.plan
        .flatMap((s) => s.segments.map((v) => ({ s, v })))
        .sort((a, b) => a.v.at - b.v.at),
      actions = new Set(),
      nativeFrames = new Map();
    let moving = 0,
      stationary = 0,
      longest = 0,
      prone = 0,
      longestProne = 0,
      proneRun = 0,
      run = 0,
      end = -Infinity,
      last = null;
    for (const { s, v } of segments) {
      if (v.duration + EPS >= clips[v.clip].duration) {
        actions.add(v.clip);
        coverage.add(v.clip);
        recordFrames(nativeFrames, v.clip);
        recordFrames(nativeCoverage, v.clip);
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
      if (v.clip === 'rest_prone') {
        prone += v.duration;
        proneRun = (last === s.name && Math.abs(end - v.at) < EPS ? proneRun : 0) + v.duration;
        longestProne = Math.max(longestProne, proneRun);
      } else proneRun = 0;
      end = v.at + v.duration;
      last = s.name;
    }
    actorCoverage.push({
      id: member.id,
      identity: member.identity,
      actions: [...actions].sort(),
      nativeFrameCoverage: frameCoverage(nativeFrames),
      moving,
      stationary,
      longestStationary: longest,
      prone,
      longestProne,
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
