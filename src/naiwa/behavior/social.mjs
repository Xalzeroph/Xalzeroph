import { EPS, mod, compare } from '../planning/reservations.mjs';
import { pairIdentity, observePair } from './memory.mjs';
import { resourcePreference } from '../world/resources.mjs';

export function applySocialGestures(members, total, clips, policy, socialGraph, random) {
  const { idle, repertoire } = policy;
  const encounters = [],
    journeys = [],
    reactions = [],
    locked = new WeakSet(),
    windows = [], pairEvidence = [];
  for (let i = 0; i < members.length; i++)
    for (let j = 0; j < i; j++) {
      const A = members[i],
        B = members[j];
      const pair = compare(A.reservations, B.reservations, policy);
      if (pair?.shared > EPS) pairEvidence.push({ A, B, ...pair });
      for (const e of pair?.journeys ?? []) {
        if (e.hi - e.lo < policy.contactTime) continue;
        journeys.push({
          leader: (e.leader === 0 ? A : B).id,
          follower: (e.leader === 0 ? B : A).id,
          surface: e.surface,
          at: e.lo,
          duration: e.hi - e.lo,
        });
      }
      for (const e of pair?.encounters ?? []) {
        encounters.push({
          actors: [A.id, B.id],
          surface: e.surface,
          at: e.lo,
          duration: e.hi - e.lo,
          distance: e.d,
        });
        windows.push({ ...e, A, B });
      }
    }
  const plans = new Map(members.map((m) => [m, new Map(m.plan.map((p) => [p.name, p]))]));
  // Only an inserted gesture occupies its own interval. The untouched
  // remainder of the original stationary reservation remains available.
  const free = (member, span, name, lo, hi) => {
    if (!idle.has(span.clip)) return [];
    const surface = plans.get(member).get(name),
      segments = surface.segments;
    const slots = [];
    for (let cursor = lo; cursor < hi - EPS;) {
      const local = mod(cursor + member.phase, total);
      const length = Math.min(hi - cursor, total - local);
      if (length <= EPS) break;
      const end = local + length;
      let left = 0;
      let right = segments.length;
      while (left < right) {
        const mid = (left + right) >> 1;
        const v = segments[mid];
        if (v.at + v.duration <= local + EPS) left = mid + 1;
        else right = mid;
      }
      for (let i = left; i < segments.length; i++) {
        const v = segments[i];
        if (v.at >= end - EPS) break;
        if (locked.has(v) || !idle.has(v.clip)) continue;
        if (
          v.from.x !== v.to.x || v.from.y !== v.to.y ||
          v.from.angle !== v.to.angle || v.from.face !== v.to.face ||
          v.from.angle !== 0
        ) continue;
        let a = Math.max(local, v.at);
        let b = Math.min(end, v.at + v.duration);
        // The resident must retain its native pose at the periodic seam.
        if (member.home === name) {
          if (v.at < EPS) a = Math.max(a, clips[v.clip].duration);
          if (v.at + v.duration >= total - EPS) b = Math.min(b, total - clips[v.clip].duration);
        }
        if (b - a > EPS)
          slots.push({ member, surface, v, local: a, lo: cursor + a - local, hi: cursor + b - local });
      }
      cursor += length;
    }
    return slots;
  };
  const prepare = (slot, time, gesture) => {
    const { member, surface, v } = slot,
      duration = gesture.duration;
    if (time < slot.lo - EPS || time + duration > slot.hi + EPS) return null;
    const start = slot.local + time - slot.lo;
    const pieces = [],
      occupied = [],
      left = start - v.at,
      right = v.at + v.duration - start - duration;
    if (left > EPS) pieces.push({ ...v, duration: left });
    let at = start;
    for (const item of gesture.sequence) {
      const clip = typeof item === 'string' ? item : item.clip;
      const piece = {
        ...v,
        clip,
        at,
        duration: clips[clip].duration,
        loop: false,
        reverse: typeof item === 'object' && item.reverse,
      };
      pieces.push(piece);
      occupied.push(piece);
      at += clips[clip].duration;
    }
    if (right > EPS) pieces.push({ ...v, at: start + duration, duration: right });
    return { surface, v, pieces, occupied, member, time, gesture };
  };
  // Exposure belongs to individuals and their pair relation, not to the
  // whole population. Reciprocal responses favor comparable motion energy.
  const individual = new Map(),
    relations = new Map();
  const memory = policy.memory,
    advance = policy.advanceMemory;
  const baseline = memory.baseline;
  // Include the already planned motion when choosing reciprocal gestures.
  // The observation is local to this candidate animation, not durable history.
  const nativeUse = new Map(members.map((member) => {
    const evidence = new Map();
    for (const surface of member.plan)
      for (const v of surface.segments) repertoire.observe(evidence, v.clip, v.duration);
    return [member.id, evidence];
  }));
  const nativeHistory = new Map(members.map((member) => [
    member.id, repertoire.exposure(baseline.actions?.[member.identity]),
  ]));
  // A temporarily absent explorer retains its decayed identity history.
  const copy = (rows) =>
    Object.fromEntries(Object.entries(rows).map(([id, values]) => [id, { ...values }]));
  const next = advance
    ? {
        individual: copy(baseline.individual),
        pairs: copy(baseline.pairs),
        visits: copy(baseline.visits),
        traits: copy(baseline.traits),
        actions: copy(baseline.actions ?? {}),
      }
    : baseline;
  const identityOf = (a, b) => pairIdentity(a.identity, b.identity);
  if (advance)
    for (const { A, B, ...evidence } of pairEvidence)
      observePair((next.pairs[identityOf(A, B)] ??= {}), evidence, policy.gaitPeriod);
  if (advance)
    for (const member of members) {
      const seen = new Set(
        member.plan.filter((s) => s.segments.length).flatMap((s) => policy.habitatKeys.get(s.name)),
      );
      const visits = (next.visits[member.identity] ??= {});
      for (const key of seen) visits[key] = (visits[key] || 0) + 1;
    }
  const record = (rows, id, key) => {
    if (!advance) return;
    const values = (rows[id] ??= {});
    values[key] = (values[key] || 0) + 1;
  };
  const relation = (a, b) => Math.min(a.id, b.id) + '|' + Math.max(a.id, b.id);
  const remember = (store, id, key) => {
    if (!store.has(id)) store.set(id, new Map());
    const use = store.get(id);
    use.set(key, (use.get(key) || 0) + 1);
  };
  const apply = (plan, source, kind, conversation, turn, previous = null) => {
    const { surface, v, pieces, occupied, member, time, gesture } = plan;
    surface.segments.splice(surface.segments.indexOf(v), 1, ...pieces);
    for (const piece of occupied) locked.add(piece);
    const key = JSON.stringify(gesture.sequence);
    repertoire.observeGroup(nativeUse.get(member.id), gesture);
    remember(individual, member.id, key);
    remember(relations, relation(member, source), key);
    record(next.individual, member.identity, key);
    record(next.pairs, identityOf(member, source), key);
    reactions.push({
      actor: member.id,
      source: source.id,
      surface: surface.name,
      at: time,
      clip:
        typeof gesture.sequence[0] === 'string' ? gesture.sequence[0] : gesture.sequence[0].clip,
      sequence: gesture.sequence,
      duration: gesture.duration,
      kind,
      response: previous
        ? repertoire.profile(gesture).family === repertoire.profile(previous).family
          ? 'imitate'
          : 'complement'
        : null,
      conversation,
      turn,
    });
  };
  const select = (slot, source, window, reply) => {
    let best = -Infinity,
      chosen;
    const actorUse = individual.get(slot.member.id),
      pairUse = relations.get(relation(slot.member, source));
    const feasible = (socialGraph.get(slot.v.clip) ?? []).filter((g) => g.duration <= window + EPS);
    const multiplicity = repertoire.balance(feasible);
    for (const g of feasible) {
      const key = JSON.stringify(g.sequence),
        exposure =
          (actorUse?.get(key) || 0) +
          (pairUse?.get(key) || 0) +
          (baseline.individual[slot.member.identity]?.[key] || 0) +
          (baseline.pairs[identityOf(slot.member, source)]?.[key] || 0);
      const coherence = reply
        ? Math.min(g.activity, reply.activity) / Math.max(g.activity, reply.activity)
        : 1;
      const rank = policy.surfaceActivity.get(slot.surface.name) ?? policy.activity.rank;
      const expression = Math.exp(((rank - (1 - rank)) * g.activity) / policy.activityScale);
      const temperament =
        policy.dispositions.get(slot.member.identity) ?? policy.dispositions.get(null);
      // Familiarity increases the mass of a matching native response;
      // novelty still competes with imitation on the same action graph.
      const familiarity = policy.familiarity.get(identityOf(slot.member, source)) ?? 0;
      const imitate = reply && repertoire.profile(g).family === repertoire.profile(reply).family;
      const response = imitate ? 1 + familiarity : 1;
      const weight =
        (response *
          g.activity *
          g.duration *
          coherence *
          expression *
          Math.exp((temperament.activity * g.activity) / policy.activityScale) *
          repertoire.novelty(g, nativeHistory.get(slot.member.id), nativeUse.get(slot.member.id)) *
          resourcePreference(slot.surface, slot.v.from, g.sequence, repertoire, (name) => clips[name].duration)) /
        ((1 + exposure) ** temperament.curiosity * multiplicity(g));
      const score = Math.log(weight) - Math.log(-Math.log(Math.max(Number.EPSILON, random())));
      if (score > best) {
        best = score;
        chosen = g;
      }
    }
    return chosen;
  };
  // Index actual encounter intervals by their speaker and surface. A
  // conversation may recruit a third actor only through a real contact.
  const contacts = new Map(members.map((m) => [m, new Map()]));
  for (const window of windows) {
    for (const member of [window.A, window.B]) {
      const surfaces = contacts.get(member);
      if (!surfaces.has(window.surface)) surfaces.set(window.surface, []);
      surfaces.get(window.surface).push(window);
    }
  }
  const used = new WeakSet();
  const minimum = (slot) => policy.minGesture.get(slot.v.clip) ?? Infinity;
  const delay = (member, name, slack) => {
    const disposition = policy.dispositions.get(member.identity) ?? policy.dispositions.get(null);
    const rank = policy.surfaceSocial.get(name) ?? policy.activity.rank;
    const mean = policy.gaitPeriod / Math.exp(disposition.social + 2 * rank - 1);
    return Math.min(Math.max(0, slack), -Math.log(Math.max(Number.EPSILON, random())) * mean);
  };
  const optionsFor = (speaker, name, from, until, prior) => {
    const options = [];
    for (const e of contacts.get(speaker).get(name) ?? []) {
      // A listener must already be present when the previous motion begins.
      if (e.lo > from + EPS || e.hi <= until + EPS) continue;
      const listener = e.A === speaker ? e.B : e.A;
      const span = e.A === speaker ? e.b : e.a;
      for (const slot of free(listener, span, name, until, e.hi)) {
        if (slot.hi - slot.lo + EPS < minimum(slot)) continue;
        const latency = delay(listener, name, slot.hi - slot.lo - minimum(slot));
        const time = slot.lo + latency;
        const gesture = select(slot, speaker, slot.hi - time, prior);
        const plan = gesture && prepare(slot, time, gesture);
        if (plan) options.push({ e, plan, listener });
      }
    }
    return options;
  };

  let conversation = 0;
  for (const e of windows.sort((a, b) => b.hi - b.lo - (a.hi - a.lo))) {
    if (used.has(e)) continue;
    const A = free(e.A, e.a, e.surface, e.lo, e.hi);
    const B = free(e.B, e.b, e.surface, e.lo, e.hi);
    let joint = null, bestSlack = -Infinity;
    let i = 0, j = 0;
    while (i < A.length && j < B.length) {
      const a = A[i], b = B[j];
      const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
      // A long shared pause is useless if it cannot contain both native
      // gestures. Rank the usable slack, not the raw overlap.
      const slack = hi - lo - minimum(a) - minimum(b);
      if (slack >= -EPS && slack > bestSlack) {
        joint = { a, b, lo, hi };
        bestSlack = slack;
      }
      if (a.hi < b.hi - EPS) i++;
      else if (b.hi < a.hi - EPS) j++;
      else { i++; j++; }
    }
    if (joint) {
      const { a, b, lo, hi } = joint;
      // Initiator order follows the available window, not member ID.
      const [firstSlot, secondSlot] = random() < 0.5 ? [a, b] : [b, a];
      const ga = select(firstSlot, secondSlot.member, hi - lo - minimum(secondSlot));
      const replyAt = ga && lo + ga.duration +
        delay(secondSlot.member, e.surface, hi - lo - ga.duration - minimum(secondSlot));
      const gb = ga && select(secondSlot, firstSlot.member, hi - replyAt, ga);
      const first = ga && prepare(firstSlot, lo, ga);
      const second = gb && prepare(secondSlot, replyAt, gb);
      if (first && second) {
        const id = conversation++;
        apply(first, secondSlot.member, 'initiate', id, 0);
        apply(second, firstSlot.member, 'respond', id, 1, first.gesture);
        used.add(e);
        const participants = new Set([firstSlot.member, secondSlot.member]);
        let speaker = secondSlot.member;
        let previous = second;
        let turn = 2;
        // Each continuation consumes real stationary time. The probability
        // decays with elapsed conversation effort; no fixed turn quota.
        const origin = lo;
        while (previous.time + previous.gesture.duration < total - EPS) {
          const until = previous.time + previous.gesture.duration;
          const temperament = policy.dispositions.get(speaker.identity) ?? policy.dispositions.get(null);
          const rank = policy.surfaceSocial.get(e.surface) ?? policy.activity.rank;
          const propensity = Math.exp(temperament.social + 2 * rank - 1);
          if (random() >= Math.exp(-(until - origin) / (policy.restTime * propensity))) break;
          const candidates = optionsFor(speaker, e.surface, previous.time, until, previous.gesture);
          if (!candidates.length) break;
          // Favor a nearby new participant without forcing an interaction.
          let selected = null, best = -Infinity;
          for (const candidate of candidates) {
            const wait = candidate.plan.time - until;
            const novelty = participants.has(candidate.listener) ? 1 : 2;
            const weight = novelty / (1 + wait / policy.gaitPeriod);
            const score = Math.log(weight) - Math.log(-Math.log(Math.max(Number.EPSILON, random())));
            if (score > best) { selected = candidate; best = score; }
          }
          apply(selected.plan, speaker, 'respond', id, turn++, previous.gesture);
          used.add(selected.e);
          participants.add(selected.listener);
          speaker = selected.listener;
          previous = selected.plan;
        }
        continue;
      }
    }
    const singles = [...A.map((a) => [a, e.B]), ...B.map((b) => [b, e.A])].sort(
      (a, b) => b[0].hi - b[0].lo - (a[0].hi - a[0].lo),
    );
    for (const [slot, source] of singles) {
      const g = select(slot, source, slot.hi - slot.lo);
      const plan = g && prepare(slot, slot.lo, g);
      if (plan) {
        apply(plan, source, 'acknowledge', conversation++, 0);
        used.add(e);
        break;
      }
    }
  }
  const relationships = pairEvidence.map(({ A, B, shared, contactSeconds, followingSeconds }) => {
    const use = relations.get(relation(A, B));
    return {
      actors: [B.id, A.id],
      shared, contact: contactSeconds, following: followingSeconds,
      gestures: use?.size ?? 0,
      interactions: use ? [...use.values()].reduce((a, b) => a + b, 0) : 0,
    };
  });
  return { encounters, journeys, reactions, relationships, next };
}
