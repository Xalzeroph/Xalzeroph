import { EPS, reservations } from '../planning/reservations.mjs';
import { peerDensity } from './synchrony.mjs';
import { shuffle, weightedChoice } from '../planning/random.ts';
import { actorTimeline, cycleEnergy, energyAfter } from './memory.mjs';
import { resourcePreference, resourceOpportunityIndex } from '../world/resources.mjs';

export function expressIdle(members, total, clips, policy, socialGraph, random) {
  const { idle, repertoire } = policy;
  const { baseline } = policy.memory;
  // Reuse the original reservations. Only upright, stationary intervals
  // admit complete gesture cycles; prone rest remains a fixed pose.
  const catalog = new Map([...socialGraph].map(([clip, groups]) => {
    const available = groups.filter((g) => g.activity > 0);
    return [clip, { available, shortest: Math.min(...available.map((g) => g.duration)) }];
  }));
  let idleBefore = 0, idleAfter = 0, filled = 0, proneBefore = 0, proneAfter = 0,
    quietChoices = 0, gestureChoices = 0;
  const resources = resourceOpportunityIndex(members, total, repertoire, policy.gaitPeriod);
  // Seeded order prevents a stable identity from always receiving first choice.
  for (const member of shuffle(members, random)) {
    const overlap = peerDensity(members, member, total, repertoire),
      resourceOpportunity = resources.forMember(member);
    const use = new Map(), nativeUse = new Map(),
      history = repertoire.exposure(baseline.actions?.[member.identity]),
      temperament = policy.dispositions.get(member.identity) ?? policy.dispositions.get(null);
    const output = new Map(member.plan.map((surface) => [surface, []]));
    // A route can revisit a surface. Process the actual actor clock rather
    // than restarting its energy independently on every surface or idle slot.
    const timeline = actorTimeline(member);
    let clock = 0, energy = cycleEnergy(timeline, total, policy).start;
    const advance = (clip, duration, moving = false) => {
      energy = energyAfter(
        energy, duration, moving ? 1 : policy.clipActivity.get(clip), policy.restTime,
      );
      repertoire.observe(nativeUse, clip, duration);
    };
    for (const { surface, v } of timeline) {
      const out = output.get(surface);
      if (v.at > clock + EPS)
        energy = energyAfter(energy, v.at - clock, 1, policy.restTime);
      clock = v.at + v.duration;
      const moving = v.from.x !== v.to.x || v.from.y !== v.to.y;
      if (v.clip === 'rest_prone') {
        idleBefore += v.duration;
        idleAfter += v.duration;
        proneBefore += v.duration;
        proneAfter += v.duration;
        out.push(v);
        advance(v.clip, v.duration);
        continue;
      }
      if (
        !idle.has(v.clip) || moving ||
        v.from.angle !== 0 || v.to.angle !== 0 || v.from.face !== v.to.face
      ) {
        out.push(v);
        advance(v.clip, v.duration, moving);
        continue;
      }
      idleBefore += v.duration;
      const { available, shortest } = catalog.get(v.clip);
      const edge = member.home === surface.name ? clips[v.clip].duration : 0;
      const lead = Math.min(v.duration, v.at < EPS ? edge : 0);
      const tail = v.at + v.duration >= total - EPS ? Math.min(edge, v.duration - lead) : 0;
      let at = v.at;
      const end = v.at + v.duration - tail;
      const hold = (d) => {
        if (d <= EPS) return;
        out.push({ ...v, at, duration: d });
        idleAfter += d;
        at += d;
        advance(v.clip, d);
      };
      hold(lead);
      const rank = policy.surfaceActivity.get(surface.name) ?? policy.activity.rank,
        signal = policy.surfaceSignals.get(surface.name);
      const intrinsicArousal = Math.exp(
        2 * rank - 1 + temperament.activity + signal.attention - signal.maintenance,
      );
      while (end - at + EPS >= shortest && available.length) {
        const remaining = end - at;
        // Renewal offers an opportunity, not a compulsory gesture. The
        // following choice compares quiet with the feasible motion catalog.
        const mass = -Math.log(Math.max(Number.EPSILON, random())) / intrinsicArousal;
        const horizon = Math.max(0, (remaining - shortest) / policy.restTime);
        // The integrated hazard increases as the actor recovers.
        const hazard = (t) => t + (1 - energy) * Math.expm1(-t);
        if (hazard(horizon) < mass) break;
        let lo = mass, hi = Math.min(horizon, mass + 1 - energy);
        while ((hi - lo) * policy.restTime > 1 / clips[v.clip].fps) {
          const mid = (lo + hi) / 2;
          if (hazard(mid) < mass) lo = mid;
          else hi = mid;
        }
        hold(Math.min(remaining - shortest, hi * policy.restTime));
        const feasible = available.filter((g) => g.duration <= end - at + EPS);
        const multiplicity = repertoire.balance(feasible);
        let baseMass = 0;
        const options = feasible.map((g) => {
          const key = JSON.stringify(g.sequence);
          const exposure = (baseline.individual[member.identity]?.[key] || 0) + (use.get(key) || 0);
          const effort = g.activity / policy.activityScale;
          let cursor = at, simultaneous = 0;
          for (const item of g.sequence) {
            const clip = typeof item === 'string' ? item : item.clip;
            const duration = clips[clip].duration;
            simultaneous += overlap.similarity(clip, cursor, duration);
            cursor += duration;
          }
          // Compare against the quiet interval that the gesture replaces.
          // Do not penalize a gesture solely for sharing a common posture
          // when remaining idle would be even more synchronized.
          const quietCost = overlap.similarity(v.clip, at, g.duration);
          const diversity = Math.exp((quietCost - simultaneous) / g.duration);
          const weight = Math.exp((2 * rank - 1 + temperament.activity) * effort) *
            repertoire.novelty(g, history, nativeUse) *
            resourcePreference(surface, v.from, g.sequence, repertoire, (name) => clips[name].duration,
              resourceOpportunity(surface, at)) /
            ((1 + exposure) ** temperament.curiosity * (1 + effort * (1 - energy)) * multiplicity(g));
          baseMass += weight;
          return { gesture: g, weight: weight * diversity };
        });
        // Equal prior mass for quiet and the whole gesture family mixture.
        // Adding more clips cannot by itself eliminate quiet behavior.
        options.push({ gesture: null, weight: baseMass });
        const choice = weightedChoice(options, (option) => option.weight, random);
        if (!choice) break;
        const gesture = choice.gesture;
        if (!gesture) {
          quietChoices++;
          hold(Math.min(shortest, end - at));
          continue;
        }
        gestureChoices++;
        for (const item of gesture.sequence) {
          const clip = typeof item === 'string' ? item : item.clip,
            duration = clips[clip].duration;
          out.push({
            ...v, clip, at, duration, loop: false,
            reverse: typeof item === 'object' && item.reverse,
          });
          at += duration;
          filled += duration;
          advance(clip, duration);
        }
        const key = JSON.stringify(gesture.sequence);
        use.set(key, (use.get(key) || 0) + 1);
      }
      hold(v.at + v.duration - at);
    }
    for (const [surface, segments] of output) surface.segments = segments;
    member.reservations = reservations(member, member.phase, total, policy);
    resources.refresh(member);
  }
  return { before: idleBefore, after: idleAfter, filled, proneBefore, proneAfter, quietChoices, gestureChoices };
}
