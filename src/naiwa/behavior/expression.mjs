import { EPS } from '../planning/reservations.mjs';

export function expressIdle(members, total, clips, policy, socialGraph, random) {
  const { idle } = policy;
  const { baseline } = policy.memory;
  // Convert long remaining stationary windows into complete native motion
  // cycles. Reserve one native frame at the home seam and never alter turns.
  let idleBefore = 0,
    idleAfter = 0,
    filled = 0,
    proneBefore = 0,
    proneAfter = 0;
  for (const member of members) {
    const use = new Map();
    const temperament = policy.dispositions.get(member.identity) ?? policy.dispositions.get(null);
    for (const surface of member.plan) {
      const out = [],
        sources = new Set(surface.segments.map((v) => clips[v.clip].source ?? v.clip));
      for (const v of surface.segments) {
        if (
          !idle.has(v.clip) ||
          v.from.x !== v.to.x ||
          v.from.y !== v.to.y ||
          v.from.angle !== v.to.angle ||
          v.from.face !== v.to.face ||
          v.from.angle !== 0
        ) {
          out.push(v);
          continue;
        }
        idleBefore += v.duration;
        if (v.clip === 'rest_prone') proneBefore += v.duration;
        const available = (socialGraph.get(v.clip) ?? [])
          .filter((g) =>
            g.sequence.every((item) => {
              const name = typeof item === 'string' ? item : item.clip;
              return clips[name].unique > 1 && sources.has(clips[name].source ?? name);
            }),
          )
          .map((g) => ({ gesture: g, key: JSON.stringify(g.sequence) }));
        const edge = member.home === surface.name ? clips[v.clip].duration : 0;
        const rank = policy.surfaceActivity.get(surface.name) ?? policy.activity.rank;
        const lead = Math.min(
          v.duration,
          Math.max(
            v.at < EPS ? edge : 0,
            v.clip === 'rest_prone' ? policy.restTime * Math.exp(0.5 - rank) : 0,
          ),
        );
        const tail = v.at + v.duration >= total - EPS ? Math.min(edge, v.duration - lead) : 0;
        let at = v.at;
        const end = v.at + v.duration - tail;
        const hold = (d) => {
          if (d > EPS) {
            out.push({ ...v, at, duration: d });
            idleAfter += d;
            if (v.clip === 'rest_prone') proneAfter += d;
            at += d;
          }
        };
        hold(lead);
        // A stationary interval is a renewal process, not a gesture packing
        // problem. Sample actual quiet time between expressive movements.
        const signal = policy.surfaceSignals.get(surface.name);
        const arousal = Math.exp(
          2 * rank - 1 + temperament.activity + signal.attention - signal.maintenance,
        );
        let energy = temperament.energy;
        while (end - at > EPS && available.length) {
          const wait = Math.min(
            end - at,
            (-Math.log(Math.max(Number.EPSILON, random())) * policy.restTime) /
              (arousal * Math.max(Number.EPSILON, energy)),
          );
          hold(wait);
          energy = 1 - (1 - energy) * Math.exp(-wait / policy.restTime);
          let selected = null,
            score = -Infinity;
          for (const candidate of available) {
            const { gesture: g, key } = candidate;
            if (g.duration > end - at + EPS) continue;
            const history = baseline.individual[member.identity]?.[key] || 0;
            const effort = g.activity / policy.activityScale;
            const weight =
              Math.exp((2 * rank - 1 + temperament.activity) * effort) /
              ((1 + history + (use.get(key) || 0)) ** temperament.curiosity *
                (1 + effort * (1 - energy)));
            const sample =
              Math.log(weight) - Math.log(-Math.log(Math.max(Number.EPSILON, random())));
            if (sample > score) {
              score = sample;
              selected = candidate;
            }
          }
          if (!selected) break;
          const { gesture, key } = selected;
          for (const item of gesture.sequence) {
            const clip = typeof item === 'string' ? item : item.clip,
              duration = clips[clip].duration;
            out.push({
              ...v,
              clip,
              at,
              duration,
              loop: false,
              reverse: typeof item === 'object' && item.reverse,
            });
            at += duration;
            filled += duration;
          }
          const effort = Math.min(1, gesture.activity / policy.activityScale);
          energy = 1 - effort + (energy - 1 + effort) *
            Math.exp(-gesture.duration / policy.restTime);
          use.set(key, (use.get(key) || 0) + 1);
        }
        hold(v.at + v.duration - at);
      }
      surface.segments = out;
    }
  }
  return { before: idleBefore, after: idleAfter, filled, proneBefore, proneAfter };
}
