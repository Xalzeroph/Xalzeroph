import { resourcePreference } from '../world/resources.mjs';
import { habitatKeys } from '../world/activity.mjs';
import { weightedChoice } from '../planning/random.ts';

export function explorerIdentities(sets, activity, history, roster = null) {
  // Normalize each assigned habitat profile. History describes experience,
  // while assignment describes the next route, not a new individual.
  const profiles = sets.map((set) => {
    const evidence = new Map();
    for (const s of set) {
      const keys = habitatKeys(s);
      for (const key of keys) {
        const weight = key.startsWith('repo:') ? 1 + (activity.repositories[key.slice(5)] ?? 0) : 1;
        evidence.set(key, (evidence.get(key) || 0) + weight / keys.length);
      }
    }
    return evidence;
  });
  const old = (
    roster
      ? roster.map((id) => [id, history[id] ?? {}])
      : Object.entries(history).filter(([id]) => id.startsWith('explorer:'))
  ).sort(([a], [b]) => a.localeCompare(b));
  const reserved = new Set(old.map(([id]) => id)),
    assigned = Array(sets.length);
  if (old.length && sets.length) {
    // Bhattacharyya overlap between normalized distributions. Each old
    // identity is used at most once, including when the population shrinks.
    const total = (map) => [...map.values()].reduce((n, x) => n + x, 0);
    const histories = old.map(([, values]) => {
      const map = new Map(Object.entries(values));
      return { map, mass: total(map) };
    });
    const weights = profiles.map((profile) => {
      const mass = total(profile);
      return histories.map((h) =>
        mass && h.mass
          ? [...profile].reduce(
              (n, [key, v]) => n + Math.sqrt(((v / mass) * (h.map.get(key) || 0)) / h.mass),
              0,
            )
          : 0,
      );
    });
    // Rectangular minimum-cost assignment by shortest augmenting paths.
    // Dummy columns allow a genuinely new identity when overlap is zero.
    const n = sets.length,
      m = roster ? Math.max(old.length, n) : old.length + n,
      u = new Float64Array(n + 1),
      v = new Float64Array(m + 1),
      p = new Int32Array(m + 1),
      way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const d = new Float64Array(m + 1).fill(Infinity),
        used = new Uint8Array(m + 1);
      do {
        used[j0] = 1;
        const i0 = p[j0];
        let delta = Infinity,
          j1 = 0;
        for (let j = 1; j <= m; j++)
          if (!used[j]) {
            const cost = -(weights[i0 - 1][j - 1] ?? 0) - u[i0] - v[j];
            if (cost < d[j]) {
              d[j] = cost;
              way[j] = j0;
            }
            if (d[j] < delta) {
              delta = d[j];
              j1 = j;
            }
          }
        for (let j = 0; j <= m; j++)
          if (used[j]) {
            u[p[j]] += delta;
            v[j] -= delta;
          } else d[j] -= delta;
        j0 = j1;
      } while (p[j0]);
      do {
        const j1 = way[j0];
        p[j0] = p[j1];
        j0 = j1;
      } while (j0);
    }
    for (let j = 1; j <= old.length; j++)
      if (p[j] && (roster || weights[p[j] - 1][j - 1] > 0)) assigned[p[j] - 1] = old[j - 1][0];
  }
  const counts = new Map();
  return profiles.map((profile, i) => {
    if (assigned[i]) return assigned[i];
    const key =
      [...profile].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ??
      'section:profile';
    let ordinal = counts.get(key) || 0,
      id;
    do {
      id = 'explorer:' + key + ':' + ordinal++;
    } while (reserved.has(id));
    counts.set(key, ordinal);
    reserved.add(id);
    return id;
  });
}

// Advance only on the source snapshot's date. Rebuilding the same day
// reuses its baseline; a repeated workflow cannot compound simulated history.
export function priorMemory(previous, activity) {
  const date = activity.asOf;
  if (!previous || previous.date > date)
    return { date, baseline: { individual: {}, pairs: {}, visits: {}, traits: {}, actions: {} } };
  if (previous.date === date)
    return {
      date,
      baseline: {
        ...previous.baseline,
        traits: previous.baseline.traits ?? {},
        actions: previous.baseline.actions ?? {},
      },
    };
  const days = (Date.parse(date) - Date.parse(previous.date)) / 86400000;
  const retention = Math.exp(-days * activity.cadence);
  const decay = (rows) =>
    Object.fromEntries(
      Object.entries(rows).map(([id, values]) => [
        id,
        Object.fromEntries(Object.entries(values).map(([key, n]) => [key, n * retention])),
      ]),
    );
  return {
    date,
    baseline: {
      individual: decay(previous.next.individual),
      pairs: decay(previous.next.pairs),
      visits: decay(previous.next.visits ?? {}),
      traits: decay(previous.next.traits ?? {}),
      actions: decay(previous.next.actions ?? {}),
    },
  };
}

// Pair evidence is stored in gait-normalized time, alongside the native
// gesture repertoire. Familiarity is the posterior mass of joint activity
// among shared visible opportunities, with one neutral prior observation.
export const pairIdentity = (a, b) => [a, b].sort().join('|');

export function pairFamiliarity(rows) {
  return new Map(Object.entries(rows).map(([id, row]) => {
    const shared = row['@shared'] ?? 0;
    const engaged = (row['@contact'] ?? 0) + (row['@following'] ?? 0);
    return [id, (Math.min(shared, engaged)) / (1 + shared)];
  }));
}

export function observePair(row, evidence, gait) {
  for (const [key, seconds] of [
    ['@shared', evidence.shared],
    ['@contact', evidence.contactSeconds],
    ['@following', evidence.followingSeconds],
  ]) row[key] = (row[key] ?? 0) + seconds / gait;
}

// Energy is the solution of dE/dt = (1 - effort - E) / recoveryTime.
export const energyAfter = (energy, seconds, effort, recoveryTime) =>
  energy + (1 - effort - energy) * -Math.expm1(-seconds / recoveryTime);

/** All surfaces share one chronological actor clock. */
export const actorTimeline = (member) =>
  member.plan.flatMap((surface) => surface.segments.map((v) => ({ surface, v })))
    .sort((a, b) => a.v.at - b.v.at);

/** Solve the affine energy map over a complete periodic schedule. */
export function cycleEnergy(timeline, total, policy) {
  const effortOf = (v) => v.from.x !== v.to.x || v.from.y !== v.to.y
    ? 1 : policy.clipActivity.get(v.clip);
  const integrate = (initial) => {
    let energy = initial, at = 0, dose = 0, minimum = initial, maximum = initial;
    const step = (duration, effort) => {
      if (duration <= 0) return;
      energy = energyAfter(energy, duration, effort, policy.restTime);
      dose += duration * effort;
      minimum = Math.min(minimum, energy);
      maximum = Math.max(maximum, energy);
    };
    for (const { v } of timeline) {
      step(v.at - at, 1);
      step(v.duration, effortOf(v));
      at = v.at + v.duration;
    }
    step(total - at, 1);
    return { energy, dose, minimum, maximum };
  };
  // E(T) = exp(-T/tau) E(0) + b. A repeated animation has E(T)=E(0).
  const start = integrate(0).energy / -Math.expm1(-total / policy.restTime);
  const result = integrate(start);
  return {
    start, end: result.energy, minimum: result.minimum, maximum: result.maximum,
    mean: 1 - result.dose / total, effort: result.dose,
  };
}

export function behavior(random, model, identity) {
  const disposition = model.dispositions.get(identity) ?? model.dispositions.get(null);
  const { repertoire } = model;
  const ownHistory = repertoire.exposure(model.priorActions[identity]);
  const colonyHistory = new Map(model.colonyNativeHistory);
  for (const [family, count] of ownHistory)
    colonyHistory.set(family, Math.max(0, (colonyHistory.get(family) ?? 0) - count));
  // Measure actual played clips, rather than treating all stationary
  // gestures as recovery or counting overlapping action bundles separately.
  const time = new Map(),
    nativeTime = new Map(),
    nameOf = (v) => (typeof v === 'string' ? v : v.clip);
  let energy =
      (disposition.energy * (model.priorTraits[identity]?.cycles ?? 0) + random()) /
      (1 + (model.priorTraits[identity]?.cycles ?? 0)),
    last = null;
  const update = (seconds, clip, moving) => {
    const effort = moving ? 1 : Math.min(1, model.stats.get(clip).activity / model.activityScale);
    energy = energyAfter(energy, seconds, effort, model.restTime);
    time.set(clip, (time.get(clip) || 0) + seconds);
    repertoire.observe(nativeTime, clip, seconds);
  };
  const choose = (surface, budget = Infinity, groups = model.groups, pose = null) => {
    const horizon = Math.min(
      budget,
      model.restSamples[Math.floor(random() * model.restSamples.length)],
    );
    const sequence = [],
      used = new Set(),
      pending = new Map(),
      nativeUse = new Map(nativeTime);
    let elapsed = 0,
      prospectiveEnergy = energy;
    do {
      const choices = groups.filter(
        (g) =>
          g.activity > 0 &&
          !used.has(g.index) &&
          g.duration <= (sequence.length ? horizon - elapsed : budget),
      );
      const multiplicity = repertoire.balance(choices);
      const candidate = weightedChoice(
        choices,
        (g) => {
          const fatigue = 1 + (g.activity / model.activityScale) * (1 - prospectiveEnergy);
          const dose = g.activity * g.duration;
          const exposure =
            dose > 0
              ? g.sequence.reduce((sum, v) => {
                  const name = nameOf(v);
                  return (
                    sum +
                    model.stats.get(name).activity *
                      ((time.get(name) || 0) + (pending.get(name) || 0))
                  );
                }, 0) / dose
              : 0;
          const { names } = repertoire.profile(g);
          const coverage =
            names.reduce((sum, name) => {
              const own =
                (model.priorActions[identity]?.[name] || 0) +
                ((time.get(name) || 0) + (pending.get(name) || 0)) /
                  model.stats.get(name).duration;
              const colony = Math.max(0,
                (model.colonyActions.get(name) || 0) - (model.priorActions[identity]?.[name] || 0));
              return sum + 1 / (1 + own) + 1 / (1 + colony);
            }, 0) / names.length;
          const novelty = (1 + coverage) * repertoire.novelty(g, ownHistory, colonyHistory, nativeUse) /
            (1 + exposure) ** disposition.curiosity;
          const continuity =
            last === null
              ? 1
              : 1 / (1 + Math.abs(g.activity - last.activity) / model.activityScale);
          const rank = surface.activity.rank;
          const targeted = model.activity.visitor?.targets?.[identity];
          const direction = targeted
            ? (targeted.activity ?? 0) +
              (targeted.explore ?? 0) +
              (targeted.gift ?? 0) -
              (targeted.rest ?? 0)
            : 0;
          // Attention favors investigation; an unresolved issue or failed
          // run is not a celebration signal.
          const effort = g.activity / model.activityScale;
          const expression = Math.exp(
            (2 * rank - 1 + disposition.activity + surface.activity.workflowPressure + direction) *
              effort +
              (surface.activity.attention + surface.activity.maintenance) * (1 - effort),
          );
          return (
            (novelty * continuity * expression * resourcePreference(surface, pose, g.sequence, repertoire, (name) => model.stats.get(name).duration)) /
            (fatigue * (1 + g.seam / model.graph.tolerance) * multiplicity(g))
          );
        },
        random,
      );
      if (!candidate) break;
      for (const v of candidate.sequence) {
        const name = nameOf(v);
        const stat = model.stats.get(name);
        pending.set(name, (pending.get(name) || 0) + stat.duration);
        prospectiveEnergy = energyAfter(
          prospectiveEnergy, stat.duration, Math.min(1, stat.activity / model.activityScale), model.restTime,
        );
      }
      repertoire.observeGroup(nativeUse, candidate);
      sequence.push(...candidate.sequence);
      used.add(candidate.index);
      elapsed += candidate.duration;
      last = candidate;
    } while (elapsed < horizon);
    return sequence;
  };
  const wantsRest = (surface) => {
    const capacity =
      Math.max(0, surface.geometry.hi - surface.geometry.lo) / (2 * surface.geometry.radius);
    const arousal = Math.exp(2 * surface.activity.rank - 1 + disposition.activity);
    // Fatigue competes with the opportunity to explore the available rail.
    return random() < (1 - energy) / (1 + arousal * capacity);
  };
  const dwell = (surface) =>
    (1 - energy) * weightedChoice(
      model.restSamples,
      (t) =>
        Math.exp(
          (-(
            2 * surface.activity.rank -
            1 +
            model.activity.weekdayCadence -
            model.activity.cadence
          ) *
            t) /
            model.restTime,
        ),
      random,
    );
  const checkpoint = () => ({ energy, last, time: new Map(time), nativeTime: new Map(nativeTime) });
  const restore = (state) => {
    energy = state.energy;
    last = state.last;
    time.clear();
    nativeTime.clear();
    for (const [k, v] of state.time) time.set(k, v);
    for (const [k, v] of state.nativeTime) nativeTime.set(k, v);
  };
  return { update, choose, wantsRest, dwell, checkpoint, restore };
}

export function learnedDispositions(rows) {
  const aggregate = {
    motion: 0,
    elapsed: 0,
    contact: 0,
    visible: 0,
    novel: 0,
    visits: 0,
    energy: 0,
    cycles: 0,
  };
  for (const row of Object.values(rows))
    for (const key of Object.keys(aggregate)) aggregate[key] += row[key] ?? 0;
  const ratio = (row, a, b) => (1 + (row[a] ?? 0)) / (2 + (row[b] ?? 0));
  const neutral = {
    energy: ratio(aggregate, 'energy', 'cycles'),
    activity: 0,
    social: 0,
    curiosity: 1,
  };
  const result = new Map([[null, neutral]]);
  for (const [id, row] of Object.entries(rows)) {
    // A subject cannot be its own peer. Borrow one prior observation
    // from the rest of the colony; sparse histories converge to that prior.
    const peer = (a, b) =>
      (1 + aggregate[a] - (row[a] ?? 0)) / (2 + aggregate[b] - (row[b] ?? 0));
    const estimate = (a, b) =>
      ((row[a] ?? 0) + peer(a, b)) / (1 + (row[b] ?? 0));
    const difference = (a, b) => estimate(a, b) - peer(a, b);
    result.set(id, {
      energy: estimate('energy', 'cycles'),
      activity: difference('motion', 'elapsed'),
      social: difference('contact', 'visible'),
      curiosity: Math.exp(difference('novel', 'visits')),
    });
  }
  return result;
}
