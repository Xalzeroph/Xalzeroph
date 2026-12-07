import { learnedDispositions } from '../behavior/memory.mjs';
import { bodyEnvelope } from '../motion/geometry.mjs';
import { applySocialGestures } from '../behavior/social.mjs';
import { expressIdle } from '../behavior/expression.mjs';
import { occupancy, summarizeBehavior } from '../behavior/statistics.mjs';
import { EPS, clipEnvelopes, reservations, compare, pairFactor } from './reservations.mjs';
import { feasiblePhaseCells } from './phase.mjs';
import { synchrony } from '../behavior/synchrony.mjs';

function initialSurface(r, indices) {
  for (const [surface, spans] of r)
    for (const s of spans) {
      if (s.a > EPS) break;
      if (s.b > EPS && s.x0 >= 0 && s.x0 <= s.w && s.y0 >= 0 && s.y0 <= s.h)
        return { name: surface, index: indices.get(surface) };
    }
  return null;
}
function closeRoute(route, total) {
  // Complete available time using the same motion and exploration generator.
  const delta = total - route.duration;
  if (delta < EPS) return;
  if (route.offscreenSlack) {
    const portal = route.portals?.at(-1);
    if (portal) portal.duration += delta;
    route.duration = total;
    return;
  }
  const completion = route.complete(total);
  Object.assign(route, completion);
  return;
}
export function scheduleColony(routes, clips, unit, random, policy, surfaces, socialGraph) {
  if (!routes.length)
    return {
      duration: 0,
      members: [],
      socialSeconds: 0,
      encounters: [],
      journeys: [],
      reactions: [],
      distribution: { surfaceSecondsByOccupancy: [] },
    };
  // Align all routes to one circular time domain, then sample permitted
  // offsets against the same swept body reservations.
  const total = Math.max(
    clips.idle_special.duration + policy.restTime,
    ...routes.map((r) => Math.max(r.duration, r.alternative?.duration ?? 0)),
  );
  const radius = bodyEnvelope(clips, unit).radius + 0.04;
  const idle = new Set(socialGraph.keys());
  const gestures = [...socialGraph.values()].flat(),
    gestureDuration = Math.min(...gestures.map((g) => g.duration));
  const reach = Math.max(
    ...gestures.flatMap((g) => g.sequence.map((v) => clips[typeof v === 'string' ? v : v.clip].w)),
  );
  policy = {
    ...policy,
    unit,
    envelopes: clipEnvelopes(clips, unit, socialGraph),
    minGesture: new Map(
      [...socialGraph].map(([name, groups]) => [name, Math.min(...groups.map((g) => g.duration))]),
    ),
    idle,
    socialReach: reach / unit,
    contactTime: 1 / Math.max(...Object.values(clips).map((c) => c.fps)),
    gestureDuration,
    familiarity: new Map(
      Object.entries(policy.memory.baseline.pairs).map(([id, history]) => {
        const contacts = Object.values(history).reduce((sum, n) => sum + n, 0);
        return [id, contacts / (1 + contacts)];
      }),
    ),
  };
  for (const r of routes) closeRoute(r, total);
  const members = [];
  let socialSeconds = 0;
  const indices = new Map(surfaces.map((s, i) => [s.name, i]));
  // Geometric social prior derived from available habitat count. The Gibbs
  // cost accumulates once per pair: triple occupancy incurs three pair costs.
  const repulsion = Math.log1p(surfaces.length);

  for (const preferred of routes) {
    const identity = preferred.role ?? preferred.identity;
    // Social utility is continuous: genuine available encounters compete
    // with dispersion rather than being enabled by a fixed Bernoulli gate.
    // An optional visit may compete for an occupied habitat. Search its
    // alternative walk in the same time domain rather than discarding an actor.
    const candidates = function* () {
      yield preferred;
      if (preferred.alternative) yield preferred.alternative;
      if (preferred.repairs) yield* preferred.repairs(members, total);
    };
    for (const route of candidates()) {
      if (route !== preferred) closeRoute(route, total);
      route.identity = identity;
      const evaluate = (phase) => {
        const r = reservations(route, phase, total, policy);
        let social = 0,
          exchange = 0,
          shared = 0,
          following = 0;
        for (const member of members) {
          const c = compare(
            r,
            member.reservations,
            policy,
            pairFactor(identity, member.identity, policy),
            false,
          );
          if (!c) return null;
          social += c.social;
          exchange += c.exchange;
          shared += c.shared;
          following += c.following;
        }
        const initial = initialSurface(r, indices);
        let initialCrowding = 0;
        if (initial)
          for (const m of members)
            if (m.initial) initialCrowding += 1 / (1 + Math.abs(initial.index - m.initial.index));
        const score =
          (initial ? repulsion : -repulsion) -
          repulsion * (shared / total + initialCrowding) +
          (social + exchange + following) / policy.gestureDuration;
        return { phase, reservations: r, social, initial, start: initial?.name ?? null, score };
      };
      let best = null;
      if (route.startPhase !== undefined) best = evaluate(route.startPhase);
      else {
        // Exact integral of exp(a+b*t) on each event cell. Gumbel-max selects
        // a cell by integrated mass; inverse CDF selects a continuous phase.
        const cells = feasiblePhaseCells(route, members, total, policy, indices, repulsion);
        let selected = null,
          bestMass = -Infinity;
        for (const [lo, hi, one, two] of cells) {
          const span = hi - lo;
          const delta = 3 * (two - one),
            left = one - delta / 3,
            right = left + delta,
            abs = Math.abs(delta);
          const logMass =
            Math.log(span) +
            Math.max(left, right) +
            (abs < Math.sqrt(Number.EPSILON) ? 0 : Math.log(-Math.expm1(-abs) / abs));
          const u = Math.max(Number.EPSILON, random()),
            sample = logMass - Math.log(-Math.log(u));
          if (sample > bestMass) {
            bestMass = sample;
            selected = { lo, hi, delta };
          }
        }
        if (selected) {
          const { lo, hi, delta } = selected,
            u = Math.max(Number.EPSILON, random());
          const x =
            Math.abs(delta) < Math.sqrt(Number.EPSILON)
              ? u
              : delta > 0
                ? 1 + Math.log(u + (1 - u) * Math.exp(-delta)) / delta
                : Math.log1p(u * Math.expm1(delta)) / delta;
          best = evaluate(lo + (hi - lo) * x);
        }
      }
      if (best) {
        socialSeconds += best.social;
        members.push({ ...route, ...best, id: members.length, identity });
        break;
      }
    }
  }
  const { encounters, journeys, reactions, relations, next } = applySocialGestures(
    members, total, clips, policy, socialGraph, random,
  );
  // Social gestures have priority. Ordinary expression observes these
  // committed schedules and updates peer evidence after each actor.
  for (const member of members)
    member.reservations = reservations(member, member.phase, total, policy);
  const synchronyBefore = synchrony(members, policy.repertoire, total);
  const idleStatistics = expressIdle(members, total, clips, policy, socialGraph, random);
  const synchronyAfter = synchrony(members, policy.repertoire, total);
  const coverage = summarizeBehavior(members, encounters, clips, policy, next, total);
  const { memory, advanceMemory: advance } = policy;
  const learned = advance ? learnedDispositions(next.traits) : policy.dispositions;
  return {
    duration: total,
    dispositions: policy.dispositions,
    learned,
    members,
    socialSeconds,
    radius,
    encounters,
    journeys,
    reactions,
    coverage,
    idle: idleStatistics,
    synchrony: { before: synchronyBefore, after: synchronyAfter },
    memory: { ...memory, next },
    distribution: occupancy(members, total),
    relationships: [...relations].map(([pair, use]) => ({
      actors: pair.split('|').map(Number),
      gestures: use.size,
      interactions: [...use.values()].reduce((a, b) => a + b, 0),
    })),
  };
}
