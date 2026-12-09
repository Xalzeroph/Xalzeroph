import { learnedDispositions, explorerIdentities } from '../behavior/memory.mjs';
import { createRepertoire } from '../behavior/repertoire.mjs';
import { affinity, exposure, habitatKeys, interest, visibilityPrior } from '../world/activity.mjs';
import { directedRoute, gatheringSites } from '../world/habitat.mjs';
import { derivePopulation } from '../population/demography.ts';
import { randomStream, shuffle, weightedChoice } from './random.ts';
import { scheduleColony } from './scheduler.mjs';
import { planMotionTimeline } from './trajectory.mjs';
import { hash } from '../../core/hash.ts';

// Memory, native motion repertoire, and physical cost operators have one
// authority for the entire publication, not one per display variant.
export function prepareColonyBehavior(model, manifest, memory) {
  model.dispositions = learnedDispositions(memory.baseline.traits);
  model.priorTraits = memory.baseline.traits;
  model.priorActions = memory.baseline.actions;
  model.repertoire = createRepertoire(manifest.clips, model.stats);
  model.colonyActions = new Map();
  for (const counts of Object.values(model.priorActions))
    for (const [clip, n] of Object.entries(counts))
      model.colonyActions.set(clip, (model.colonyActions.get(clip) || 0) + n);
  model.colonyNativeHistory = model.repertoire.exposure(model.colonyActions);
  const disposition = (id) => model.dispositions.get(id) ?? model.dispositions.get(null);
  const habitatVisits = new Map();
  for (const visits of Object.values(memory.baseline.visits))
    for (const [key, count] of Object.entries(visits))
      habitatVisits.set(key, (habitatVisits.get(key) ?? 0) + count);
  const costs = new Map(), meetings = new WeakMap(), intents = new Map();
  let reusedIntents = 0;
  const resolveIntent = (key, create) => {
    if (intents.has(key)) {
      reusedIntents++;
      return intents.get(key);
    }
    const intent = create();
    intents.set(key, intent);
    return intent;
  };
  const routeCost = (s) => {
    const key = hash([s.w, s.h, s.size, s.geometry, s.resources]);
    if (costs.has(key)) return costs.get(key);
    const nodes = directedRoute(s, true, () => 0.5).nodes;
    const value = nodes.reduce(
      (sum, n) =>
        sum +
        (n.kind === 'move'
          ? Math.hypot(n.to.x - n.from.x, n.to.y - n.from.y) / (s.size * model.bodySpeed)
          : n.kind === 'perch'
            ? manifest.clips.crawl_up.duration +
              manifest.clips.crawl_down.duration +
              model.restTime
            : model.turnTime),
      0,
    );
    costs.set(key, value);
    return value;
  };
  const meetingSitesFor = surface => {
    if (!meetings.has(surface.geometry))
      meetings.set(surface.geometry, gatheringSites(surface, model.socialReach * surface.size));
    return meetings.get(surface.geometry);
  };
  const clipActivity = new Map([...model.stats].map(([name, v]) => [
    name, Math.min(1, v.activity / model.activityScale),
  ]));
  return { disposition, habitatVisits, routeCost, meetingSitesFor, clipActivity, resolveIntent,
    stats: () => ({ routeCosts: costs.size, intentPlans: intents.size, reusedIntents }) };
}

// Intent is a semantic route over stable habitat IDs. Scalar physical
// costs and meeting capacities are its only geometric dependencies.
function planColonyIntent({
  surfaces, homes, count, work, meetingSites, seed, random,
  reference, authority, memory, model, gapDuration, shared,
}) {
  const { disposition, habitatVisits } = shared;
  const hubCandidates = surfaces.filter((s) => meetingSites.has(s.name));
  const hub = new Map();
  // Balance work in global randomized order, not in fixed geographical
  // partitions. Each route can cross any portal. One coverage assignment
  // plus a sampled shared visit gives O(V+N) route incidences.
  const loads = Array(count).fill(0),
    sets = Array.from({ length: count }, () => new Set());
  // Guarantee primary-panel coverage. Optional habitats enter a weighted
  // without-replacement race against the source-derived exploration time,
  // not a hard count quota. All remain eligible for shared/local visits.
  const explorerDomain = surfaces.filter((surface) => !surface.home);
  const primary = explorerDomain.filter((surface) => surface.entry.primary);
  const optional = explorerDomain.filter((surface) => !surface.entry.primary);
  const accumulated = (surface) => {
    const keys = habitatKeys(surface);
    return keys.reduce((sum, key) => sum + (habitatVisits.get(key) ?? 0), 0) / keys.length;
  };
  const weighted = optional
    .map((s) => ({
      s,
      priority:
        (-Math.log(Math.max(Number.MIN_VALUE, random())) *
          (1 + accumulated(s)) *
          (work.get(s) + model.restTime)) /
        interest(s, null, model.activity),
    }))
    .sort((a, b) => a.priority - b.priority);
  const horizonWork =
    primary.reduce((sum, s) => sum + work.get(s), 0) +
    count * (model.socialDwell + model.restTime);
  const selected = [...primary];
  let optionalWork = 0;
  for (const { s } of weighted) {
    const cost = (work.get(s) + model.restTime) / visibilityPrior(s);
    if (optionalWork + cost > horizonWork) continue;
    selected.push(s);
    optionalWork += cost;
  }
  // Balance actual coverage work; the assignment is not a territory.
  for (const surface of shuffle(selected, random).sort(
    (a, b) => work.get(b) - work.get(a),
  )) {
    if (!count) break;
    let best = 0;
    for (let i = 1; i < count; i++) if (loads[i] < loads[best]) best = i;
    sets[best].add(surface);
    loads[best] += work.get(surface);
  }
  const identities = explorerIdentities(
      sets,
      model.activity,
      reference ? memory.baseline.visits : authority.memory.next.visits,
      reference ? null : authority.explorers,
    ),
    visitsFor = (id) => memory.baseline.visits[id];
  const visited = new Map(homes.map((s) => [s, 1])),
    social = new Set(hubCandidates);
  // Sequential sampling, rather than the exponential partition over
  // coverage permutations. Assignment is a coverage fallback, not a territory.
  const order = (items, stream, actor) => {
    const remaining = new Set(items),
      route = [];
    while (remaining.size) {
      const previous = route.at(-1);
      const next = weightedChoice(
        [...remaining],
        (v) =>
          (interest(v, previous, model.activity) *
            (previous
              ? Math.exp(-gapDuration(previous.entry, v.entry) / model.restTime)
              : 1)) /
          (1 + exposure(visitsFor(actor), v)) ** disposition(actor).curiosity,
        stream,
      );
      route.push(next);
      remaining.delete(next);
    }
    return route;
  };
  // Shared memory-conditioned exploration kernel; route duration is
  // bounded by the source-derived coverage horizon and actual transit cost.
  const explore = (domain, start, stream, horizon, actor) => {
    const visits = new Map([[start, 1]]),
      walk = [];
    let previous = start,
      elapsed = 0;
    // Home is excluded from the exploration pool until terminal return.
    while (domain.length) {
      const options = domain.filter((s) => s !== previous);
      if (!options.length) break;
      // Home is a terminal boundary, not an attractive waypoint.
      const next = weightedChoice(
        options,
        (s) =>
          (interest(s, previous, model.activity) *
            Math.exp(-gapDuration(previous.entry, s.entry) / model.restTime)) /
          (1 + (visits.get(s) || 0) + exposure(visitsFor(actor), s)) **
            disposition(actor).curiosity,
        stream,
      );
      if (!next) break;
      const cost =
        work.get(next) + gapDuration(previous.entry, next.entry) + model.socialDwell;
      if (walk.length && elapsed + cost > horizon) break;
      walk.push(next);
      visits.set(next, (visits.get(next) || 0) + 1);
      elapsed += cost;
      previous = next;
    }
    return walk;
  };
  // Variable-length maximum-entropy exploration with an explicit stop
  // action. Each extra visit competes against the accumulated work of
  // the actor's exploration route; no fixed number of shared destinations.
  const socialActions = model.graph.social.get('idle_belly');
  const interactionTime = model.socialDwell;
  const primaries = sets.map((set, id) => {
    const stream = randomStream(seed + '|' + id);
    return {
      id,
      actor: identities[id],
      set,
      stream,
      primary: order(set, stream, identities[id]),
    };
  });
  const options = (walk, pool, workload, history, actor) => {
    const candidates = [];
    for (const candidate of pool) {
      const costs = Array.from({ length: walk.length + 1 }, (_, i) => {
        const u = walk[i - 1],
          v = walk[i];
        return (
          (u ? gapDuration(u.entry, candidate.entry) : 0) +
          (v ? gapDuration(candidate.entry, v.entry) : 0) -
          (u && v ? gapDuration(u.entry, v.entry) : 0) +
          work.get(candidate) +
          interactionTime
        );
      });
      if (!costs.length) continue;
      const min = Math.min(...costs),
        potential = Math.log1p(socialActions.length);
      const related =
        walk.reduce((sum, s) => sum + affinity(s, candidate, model.activity), 0) /
        Math.max(1, walk.length);
      const weight =
        (potential *
          visibilityPrior(candidate) *
          Math.exp(
            candidate.activity.sharedRank -
              0.5 +
              candidate.activity.rank -
              0.5 +
              related +
              disposition(actor).social -
              min /
                (interactionTime + model.restTime + workload / Math.max(1, walk.length)),
          )) /
        (history.get(candidate) *
          (1 + exposure(visitsFor(actor), candidate)) ** disposition(actor).curiosity);
      candidates.push({ candidate, costs, min, weight });
    }
    return { candidates, stop: { weight: workload / (interactionTime + model.restTime) } };
  };
  // For a repeating static world, condition the exploration distribution
  // on at least one shared visit when positive opportunities exist.
  // Compute the exact first-event mass under the original stop policy.
  const prefix = new Map(visited),
    firstEvents = [];
  let survival = 1;
  for (const { id, actor, set, primary } of primaries) {
    const pool = [...prefix.keys()].filter((s) => social.has(s) && !set.has(s));
    const { candidates, stop } = options(primary, pool, loads[id], prefix, actor);
    const weight = candidates.reduce((sum, c) => sum + c.weight, 0),
      mass = weight / (weight + stop.weight);
    if (weight > 0) firstEvents.push({ id, weight: survival * mass });
    survival *= 1 - mass;
    for (const s of set) prefix.set(s, (prefix.get(s) || 0) + 1);
  }
  const first = weightedChoice(firstEvents, (e) => e.weight, random)?.id;
  const walks = primaries.map(({ id, actor, set, stream, primary }) => {
    const walk = [...primary],
      pool = new Set([...visited.keys()].filter((s) => social.has(s) && !set.has(s)));
    let workload = loads[id],
      mustShare = id === first;
    while (pool.size && (first === undefined || id >= first)) {
      const { candidates, stop } = options(walk, pool, workload, visited, actor);
      const chosen = weightedChoice(
        mustShare ? candidates : [...candidates, stop],
        (c) => c.weight,
        stream,
      );
      if (!chosen || chosen === stop) break;
      const { candidate, costs, min } = chosen;
      const k = weightedChoice(
        costs.map((cost, index) => ({ cost, index })),
        (v) =>
          Math.exp(
            -(v.cost - min) / interactionTime +
              affinity(walk[v.index - 1], candidate, model.activity) +
              affinity(candidate, walk[v.index], model.activity),
          ),
        stream,
      ).index;
      walk.splice(k, 0, candidate);
      pool.delete(candidate);
      hub.set(candidate.name, undefined);
      workload += costs[k];
      visited.set(candidate, visited.get(candidate) + 1);
      mustShare = false;
    }
    for (const surface of set) visited.set(surface, (visited.get(surface) || 0) + 1);
    if (walk.length) {
      const extra = explore(
        explorerDomain,
        walk.at(-1),
        stream,
        model.restTime + workload / walk.length,
        actor,
      );
      const next = extra[0];
      if (next && stream() < model.restTime / (model.restTime + work.get(next)))
        walk.push(next);
    }
    return { id, actor, primary, walk };
  });
  // Finalize shared destinations before compiling either participant.
  // Sample a compatible native action pair at each occupied meeting site.
  // Its complete duration determines the shared upright meeting reservation.
  const surfaceByName = new Map(surfaces.map((s) => [s.name, s]));
  for (const name of hub.keys()) {
    const participants = Math.min(
      visited.get(surfaceByName.get(name)),
      meetingSites.get(name).length,
    );
    const gestures = Array.from({ length: participants }, () =>
      weightedChoice(socialActions, (g) => g.activity / g.duration, random),
    );
    hub.set(
      name,
      gestures.reduce((sum, g) => sum + g.duration, model.gaitPeriod),
    );
  }
  return {
    walks: walks.map(({ id, actor, primary, walk }) => ({
      id, actor, primary: primary.map(s => s.name), walk: walk.map(s => s.name),
    })),
    hub: [...hub],
    randomState: random.checkpoint(),
  };
}

// Coordinate projection, clip timing, and route repairs observe the actual
// device habitat. They never repeat semantic route selection.
function projectColonyMotion({
  surfaces, homes, meetingSites, intent, seed, model, manifest, gapDuration,
}) {
  const surfaceByName = new Map(surfaces.map(s => [s.name, s]));
  const explorerDomain = surfaces.filter(s => !s.home);
  const primarySet = new Set(explorerDomain.filter(s => s.entry.primary));
  const hub = new Map(intent.hub);
  const walks = intent.walks.map(({ id, actor, primary, walk }) => ({
    id, actor, primary: primary.map(name => surfaceByName.get(name)),
    walk: walk.map(name => surfaceByName.get(name)),
  }));
  const slotCounts = new Map();
  const routes = walks.map(({ id, actor, primary, walk }) => {
    const meetings = new Map();
    for (const s of walk)
      if (hub.has(s.name)) {
        const sites = meetingSites.get(s.name),
          count = slotCounts.get(s.name) || 0;
        meetings.set(s.name, sites[count % sites.length]);
        slotCounts.set(s.name, count + 1);
      }
    const base = planMotionTimeline(
      primary,
      gapDuration,
      manifest.clips,
      randomStream(seed + '|' + id + '|base'),
      hub,
      model,
      { meetings, identity: actor, domain: explorerDomain },
    );
    const preferred =
      walk.length === primary.length
        ? base
        : planMotionTimeline(
            walk,
            gapDuration,
            manifest.clips,
            randomStream(seed + '|' + id + '|visit'),
            hub,
            model,
            { meetings, identity: actor, domain: explorerDomain },
          );
    // Infeasible routes are repaired rather than losing an explorer.
    // Each shorter open route uses its off-canvas seam for unused time.
    const repairs = function* (members, total) {
      const load = new Map();
      for (const member of members)
        for (const [name, spans] of member.reservations) {
          const duration = spans.reduce(
            (sum, v) => sum + (v.visible ? v.visible[1] - v.visible[0] : 0),
            0,
          );
          load.set(name, (load.get(name) || 0) + duration);
        }
      const local = [...primary].sort(
        (a, b) => (load.get(a.name) || 0) - (load.get(b.name) || 0),
      );
      const others = surfaces
        .filter((s) => !s.home && !primarySet.has(s))
        .sort((a, b) => (load.get(a.name) || 0) - (load.get(b.name) || 0));
      for (let n = local.length; n > 0; n--) {
        const route = planMotionTimeline(
          local.slice(0, n),
          gapDuration,
          manifest.clips,
          randomStream(seed + '|' + id + '|repair|' + n),
          new Map(),
          model,
          { identity: actor },
        );
        if (route.duration <= total) yield { ...route, offscreenSlack: true };
      }
      for (const surface of others) {
        const route = planMotionTimeline(
          [surface],
          gapDuration,
          manifest.clips,
          randomStream(seed + '|' + id + '|repair|' + surface.entry.order),
          new Map(),
          model,
          { identity: actor },
        );
        if (route.duration <= total) yield { ...route, offscreenSlack: true };
      }
    };
    return {
      ...preferred,
      identity: actor,
      alternative: preferred === base ? undefined : base,
      repairs,
    };
  });
  const residents = homes.map((home) => {
    const stream = randomStream(seed + '|resident|' + home.role),
      { geometry: g, home: spawn } = home;
    const localRegion = {
      spawn,
      lo: Math.min(spawn.x, g.lo + g.halfWidth),
      hi: Math.max(spawn.x, g.hi - g.halfWidth),
    };
    return planMotionTimeline(
      [{ ...home, region: localRegion }],
      gapDuration,
      manifest.clips,
      stream,
      hub,
      model,
      { startPhase: 0, residentHome: home },
    );
  });
  routes.unshift(...residents);
  return routes;
}

export function planColony({
  surfaces,
  seed,
  reference,
  authority,
  canonical,
  memory,
  model,
  manifest,
  motion,
  dynamics,
  gapDuration,
  shared,
}) {
  const { routeCost, meetingSitesFor, clipActivity, resolveIntent } = shared;
  const random = randomStream(seed),
    localDemography = derivePopulation(surfaces, random),
    homes = surfaces.filter((s) => s.home);
  const demography = reference
      ? localDemography
      : {
          ...localDemography,
          count: authority.members.length,
          explorers: authority.explorers.length,
          resident: homes.length,
        },
    target = demography.count;
  const meetingSites = new Map(
    surfaces
      .map((s) => [s.name, meetingSitesFor(s)])
      .filter(([, sites]) => sites),
  );
  const work = new Map(surfaces.map(surface => [surface, routeCost(surface)]));
  const intentKey = hash([
    seed, random.checkpoint(), demography.explorers,
    reference ? null : [authority.explorers, authority.memory.next.visits],
    surfaces.map(surface => [
      surface.name, Boolean(surface.home), work.get(surface),
      meetingSites.get(surface.name)?.length ?? 0,
    ]),
  ]);
  const intent = resolveIntent(intentKey, () => planColonyIntent({
    surfaces, homes, count: demography.explorers, work, meetingSites, seed, random,
    reference, authority, memory, model, gapDuration, shared,
  }));
  const routes = projectColonyMotion({
    surfaces, homes, meetingSites, intent, seed, model, manifest, gapDuration,
  });
  const scheduled = scheduleColony(
    routes,
    manifest.clips,
    manifest.unit,
    randomStream(seed, intent.randomState),
    {
      ...dynamics,
      memory,
      advanceMemory: canonical,
      dispositions: model.dispositions,
      repertoire: model.repertoire,
      motion,
      clipActivity,
      surfaceSocial: new Map(surfaces.map((s) => [s.name, s.activity.sharedRank])),
      surfaceActivity: new Map(surfaces.map((s) => [s.name, s.activity.rank])),
      surfaceSignals: new Map(surfaces.map((s) => [s.name, s.activity])),
      habitatKeys: new Map(surfaces.map((s) => [s.name, habitatKeys(s)])),
    },
    surfaces,
    model.graph.social,
  );
  return {
    ...scheduled,
    names: surfaces.map((s) => s.name),
    demography,
    target,
    meetingSiteCount: meetingSites.size,
    gatheringCapacities: [...meetingSites.values()].map((s) => s.length),
    sharedDestinations: intent.hub.length,
  };
}
