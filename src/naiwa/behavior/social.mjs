import { EPS, mod, compare } from '../planning/reservations.mjs';

export function applySocialGestures(members, total, clips, policy, socialGraph, random) {
  const { idle, repertoire } = policy;
  const encounters = [],
    reactions = [],
    locked = new WeakSet(),
    windows = [];
  for (let i = 0; i < members.length; i++)
    for (let j = 0; j < i; j++) {
      const A = members[i],
        B = members[j];
      for (const e of compare(A.reservations, B.reservations, policy)?.encounters ?? []) {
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
    const local = mod(lo + member.phase, total),
      end = local + hi - lo;
    let left = 0,
      right = segments.length;
    while (left < right) {
      const mid = (left + right) >> 1,
        v = segments[mid];
      if (v.at + v.duration <= local + EPS) left = mid + 1;
      else right = mid;
    }
    const slots = [];
    for (let i = left; i < segments.length; i++) {
      const v = segments[i];
      if (v.at >= end - EPS) break;
      if (locked.has(v) || !idle.has(v.clip)) continue;
      let a = Math.max(local, v.at),
        b = Math.min(end, v.at + v.duration);
      // Preserve the native frontal resting frame at the resident seam.
      if (member.home === name) {
        if (v.at < EPS) a = Math.max(a, clips[v.clip].duration);
        if (v.at + v.duration >= total - EPS) b = Math.min(b, total - clips[v.clip].duration);
      }
      if (b - a > EPS)
        slots.push({ member, surface, v, local: a, lo: lo + a - local, hi: lo + b - local });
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
  const pairIdentity = (a, b) => [a.identity, b.identity].sort().join('|');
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
  const apply = (plan, source, kind) => {
    const { surface, v, pieces, occupied, member, time, gesture } = plan;
    surface.segments.splice(surface.segments.indexOf(v), 1, ...pieces);
    for (const piece of occupied) locked.add(piece);
    const key = JSON.stringify(gesture.sequence);
    remember(individual, member.id, key);
    remember(relations, relation(member, source), key);
    record(next.individual, member.identity, key);
    record(next.pairs, pairIdentity(member, source), key);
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
          (baseline.pairs[pairIdentity(slot.member, source)]?.[key] || 0);
      const coherence = reply
        ? Math.min(g.activity, reply.activity) / Math.max(g.activity, reply.activity)
        : 1;
      const rank = policy.surfaceActivity.get(slot.surface.name) ?? policy.activity.rank;
      const expression = Math.exp(((rank - (1 - rank)) * g.activity) / policy.activityScale);
      const temperament =
        policy.dispositions.get(slot.member.identity) ?? policy.dispositions.get(null);
      const weight =
        (g.activity *
          g.duration *
          coherence *
          expression *
          Math.exp((temperament.activity * g.activity) / policy.activityScale)) /
        ((1 + exposure) ** temperament.curiosity * multiplicity(g));
      const score = Math.log(weight) - Math.log(-Math.log(Math.max(Number.EPSILON, random())));
      if (score > best) {
        best = score;
        chosen = g;
      }
    }
    return chosen;
  };
  for (const e of windows.sort((a, b) => b.hi - b.lo - (a.hi - a.lo))) {
    const A = free(e.A, e.a, e.surface, e.lo, e.hi),
      B = free(e.B, e.b, e.surface, e.lo, e.hi);
    let joint = null,
      i = 0,
      j = 0;
    while (i < A.length && j < B.length) {
      const a = A[i],
        b = B[j],
        lo = Math.max(a.lo, b.lo),
        hi = Math.min(a.hi, b.hi);
      if (hi - lo > EPS && (!joint || hi - lo > joint.hi - joint.lo)) joint = { a, b, lo, hi };
      if (a.hi < b.hi - EPS) i++;
      else if (b.hi < a.hi - EPS) j++;
      else {
        i++;
        j++;
      }
    }
    if (joint) {
      const { a, b, lo, hi } = joint,
        span = hi - lo;
      const ga = select(a, e.B, span - (policy.minGesture.get(b.v.clip) ?? Infinity)),
        gb = ga && select(b, e.A, span - ga.duration, ga);
      if (ga && gb) {
        const first = prepare(a, lo, ga),
          second = prepare(b, lo + ga.duration, gb);
        if (first && second) {
          apply(first, e.B, 'initiate');
          apply(second, e.A, 'respond');
          continue;
        }
      }
    }
    const singles = [...A.map((a) => [a, e.B]), ...B.map((b) => [b, e.A])].sort(
      (a, b) => b[0].hi - b[0].lo - (a[0].hi - a[0].lo),
    );
    for (const [slot, source] of singles) {
      const g = select(slot, source, slot.hi - slot.lo),
        plan = g && prepare(slot, slot.lo, g);
      if (plan) {
        apply(plan, source, 'acknowledge');
        break;
      }
    }
  }
  return { encounters, reactions, relations, next };
}
