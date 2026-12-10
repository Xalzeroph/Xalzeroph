import { directedRoute } from '../world/habitat.mjs';
import { cornerPath } from '../motion/geometry.mjs';
import { behavior } from '../behavior/memory.mjs';
import { pose, reversePose } from '../configuration.mjs';
import { interest } from '../world/activity.mjs';
import { chooseResourcePerch } from '../world/resources.mjs';
import { weightedChoice } from './random.ts';

// Route topology is the only difference between bounded and page-wide habitats.
// Both produce the same move/corner/perch nodes for the same behavior engine.
function circuit(plan, gapDuration, random, model, meetings, identity) {
  const stages = [];
  const add = (s, nodes, gap = 0, portal = null) => stages.push({ s, nodes, gap, portal });
  // Exploration is an open walk. Only the last, fully off-canvas portal
  // joins the finite playback period to its first entry.
  const routes = plan.map((s) => ({
    s,
    ...directedRoute(s, random() < 0.5, random, meetings.get(s.name), identity),
  }));
  for (let i = 0; i < routes.length; i++) {
    const a = routes[i],
      b = routes[(i + 1) % routes.length];
    add(a.s, a.nodes, gapDuration(a.s.entry, b.s.entry), {
      from: a.s.name,
      to: b.s.name,
      exit: a.end,
      entry: b.start,
    });
  }
  return stages;
}

export function planMotionTimeline(
  surfaces,
  gapDuration,
  clips,
  random,
  hub,
  model,
  {
    startPhase,
    minDuration = 0,
    meetings = new Map(),
    residentHome = null,
    identity = residentHome?.role,
    domain = surfaces,
  } = {},
) {
  let clock = 0,
    perches = 0;
  const portals = [];
  const speed = model.bodySpeed,
    rest = model.restTime;
  const index = new Map(surfaces.map((s) => [s.name, { ...s, segments: [] }]));
  const plan = [...index.values()],
    walkPlan = surfaces.map((s) => index.get(s.name));
  const getSurface = (s) => {
    if (!index.has(s.name)) {
      const copy = { ...s, segments: [] };
      index.set(s.name, copy);
      plan.push(copy);
    }
    return index.get(s.name);
  };
  const agent = behavior(random, model, identity);
  const add = (s, clip, from, to, duration, loop = false, reverse = false) => {
    if (duration <= 0) return;
    s.segments.push({ clip, from, to, at: clock, duration, loop, reverse });
    clock += duration;
    agent.update(duration, clip, from.x !== to.x || from.y !== to.y);
  };
  const play = (s, clip, p, reverse = false) => {
    add(s, clip, p, p, clips[clip].duration, false, reverse);
  };
  const lie = (s, p, duration) => {
    play(s, 'lie_down', p);
    add(s, 'rest_prone', p, p, Math.max(clips.rest_prone.duration, duration));
    play(s, 'rise_from_rest', p);
  };
  // Returning to an anchor is a spatial constraint, not a time quota.
  // Recover only when the agent is tired; otherwise use native upright gestures.
  const settle = (s, p) => {
    if (agent.wantsRest(s)) {
      lie(s, p, agent.dwell(s));
      return;
    }
    const actions = agent.choose(s, agent.dwell(s), model.graph.social.get('idle_belly'), p);
    for (const item of actions)
      play(s, typeof item === 'string' ? item : item.clip, p, typeof item === 'object' && item.reverse);
    play(s, 'idle_belly', p);
  };
  // One time law for an uninterrupted crawl. Turns use native gait time
  // rather than restarting the locomotion clock at each rail junction.
  const crawl = (s, poses) => {
    const points = [{ ...poses[0] }], lengths = [0];
    let total = 0;
    for (const raw of poses.slice(1)) {
      const p = points.at(-1),
        q = { ...raw, angle: raw.angle + 360 * Math.round((p.angle - raw.angle) / 360) },
        cost = Math.hypot(Math.hypot(q.x - p.x, q.y - p.y) / (s.size * speed),
          Math.abs(q.angle - p.angle) * model.gaitPeriod / 90);
      if (cost <= 1e-7) continue;
      total += cost;
      points.push(q);
      lengths.push(total);
    }
    if (!total) return;
    const ramp = Math.min(model.turnTime, total / 2),
      duration = total + ramp,
      time = d => d < ramp / 2 ? Math.sqrt(2 * ramp * d)
        : d > total - ramp / 2 ? duration - Math.sqrt(2 * ramp * (total - d)) : d + ramp / 2;
    const count = Math.max(2, Math.ceil(ramp * clips.crawl.fps)),
      rampKnots = Array.from({ length: count }, (_, i) => ramp / 2 * ((i + 1) / count) ** 2);
    const extra = [...rampKnots, ...rampKnots.toReversed().map(d => total - d)];
    let j = 0, previous = points[0], at = 0;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1], q = points[i], low = lengths[i - 1], high = lengths[i];
      const emit = (d, next) => {
        const nextTime = time(d);
        add(s, 'crawl', previous, next, nextTime - at, true);
        previous = next;
        at = nextTime;
      };
      while (j < extra.length && extra[j] <= high) {
        const d = extra[j++];
        if (d <= low || d >= high) continue;
        const u = (d - low) / (high - low);
        emit(d, { ...p, x: p.x + (q.x - p.x) * u,
          y: p.y + (q.y - p.y) * u, angle: p.angle + (q.angle - p.angle) * u });
      }
      emit(high, q);
    }
  };
  const travel = (s, from, to) => crawl(s, [from, to]);
  const visit = (s, nodes) => {
    if (!nodes.length) return;
    const junctions = [nodes[0].from, ...nodes.map(n => n.to)],
      turns = new Map(), registered = new Map(), groups = [];
    const same = (p, q) => p.x === q.x && p.y === q.y &&
      Math.abs((p.angle - q.angle) % 360) < 1e-7;
    // Each consecutive occurrence shares its own registered junction.
    // A later revisit cannot overwrite an earlier contact pose.
    for (let i = 0; i < junctions.length; i++)
      groups.push(i && same(junctions[i - 1], junctions[i]) ? groups[i - 1] : i);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.kind !== 'corner' || n.from.angle === n.to.angle) continue;
      const to = { ...n.to, angle: n.to.angle + 360 * Math.round((n.from.angle - n.to.angle) / 360) };
      const path = cornerPath(n.from, to, clips.crawl, s.geometry.scale);
      turns.set(i, path);
      registered.set(groups[i], path[0]);
      registered.set(groups[i + 1], path.at(-1));
    }
    const point = i => {
      const p = junctions[i], q = registered.get(groups[i]);
      return q ? { ...p, x: q.x, y: q.y } : p;
    };
    let run = [];
    const flush = () => {
      if (run.length > 1) crawl(s, run);
      run = [];
    };
    const append = path => {
      if (run.length && run.at(-1).face !== path[0].face) flush();
      if (!run.length) run.push(path[0]);
      run.push(...path.slice(1));
    };
    for (let i = 0; i < nodes.length; i++) {
      const raw = nodes[i], n = { ...raw, from: point(i), to: point(i + 1) };
      const path = turns.get(i);
      if (n.kind === 'move') { append([n.from, n.to]); continue; }
      if (path) {
        append([n.from, ...path.slice(1, -1), n.to]);
        continue;
      }
      // Settle the completed motion before the behavior engine evaluates
      // fatigue and resource opportunities at the next upright perch.
      flush();
      if (n.kind === 'corner') {
        const visible = n.from.x >= 0 && n.from.x <= s.w && n.from.y >= 0 && n.from.y <= s.h;
        if (visible && n.from.angle === 0 && n.to.angle === 0 && n.from.face !== n.to.face) {
          const p = { ...n.to, face: n.from.face };
          add(s, 'crawl_up', n.from, p, clips.crawl_up.duration);
          add(s, 'idle_belly', p, n.to, clips.idle_belly.duration);
          play(s, 'crawl_down', n.to);
        } else add(s, 'crawl', n.from, n.to, model.turnTime, true);
      } else {
        const p = n.from;
        // A waypoint that does not require a turn permits ordinary through
        // travel. The same internal state decides whether to stop and interact.
        if (n.from.face === n.to.face && !hub.has(s.name) && !agent.wantsRest(s)) continue;
        const gaze = n.gaze === undefined ? p : { ...p, face: n.gaze };
        add(s, 'crawl_up', p, gaze, clips.crawl_up.duration);
        perches++;
        if (hub.has(s.name)) add(s, 'idle_belly', gaze, gaze, hub.get(s.name));
        for (const v of agent.choose(s, Infinity, model.groups, gaze)) {
          const clip = typeof v === 'string' ? v : v.clip;
          play(s, clip, gaze, typeof v === 'object' && v.reverse);
        }
        if (!hub.has(s.name) && agent.wantsRest(s)) lie(s, gaze, agent.dwell(s));
        // Standing gestures already finish facing forward; native crawl-down
        // supplies the real frontal-to-side transition without a redundant spin.
        add(s, 'crawl_down', gaze, n.to, clips.crawl_down.duration);
      }
    }
    flush();
  };
  const anchoredWalk = (cover = false) => {
    const s = plan[0], idle = { ...residentHome.home, face: 1 };
    play(s, 'idle_belly', idle);
    const route = directedRoute(s, random() < .5, random, meetings.get(s.name), identity, idle, cover);
    if (route.nodes.length) {
      add(s, 'crawl_down', idle, route.start, clips.crawl_down.duration);
      visit(s, route.nodes);
      add(s, 'crawl_up', route.end, idle, clips.crawl_up.duration);
    }
    settle(s, idle);
  };
  if (residentHome) anchoredWalk(true);
  else {
    for (const { s, nodes, gap, portal } of circuit(
      walkPlan,
      gapDuration,
      random,
      model,
      meetings,
      identity,
    )) {
      visit(s, nodes);
      if (portal) {
        portals.push({ ...portal, at: clock, duration: gap });
        agent.update(gap, 'crawl', true);
      }
      clock += gap;
    }
  }
  // Complete the route before reservations are built. Every added segment
  // is emitted by the original action and locomotion operators.
  const complete = (total) => {
    let remaining = total - clock,
      added = 0,
      excursions = 0,
      extraVisits = 0;
    if (remaining <= 1e-7) return { duration: clock, perches, excursions, extraVisits, slack: 0 };
    if (residentHome) {
      const home = index.get(residentHome.name);
      const minimum = clips.crawl_down.duration + clips.crawl_up.duration + model.gaitPeriod;
      while (total - clock >= minimum) {
        const before = clock,
          previousPerches = perches,
          homeCount = home.segments.length,
          state = agent.checkpoint();
        anchoredWalk();
        if (clock > total + 1e-7 || clock <= before) {
          clock = before;
          perches = previousPerches;
          home.segments.length = homeCount;
          agent.restore(state);
          break;
        }
        excursions++;
      }
      const slack = Math.max(0, total - clock);
      if (slack > 1e-7) {
        // The remaining interval stays upright and is available to the
        // expression scheduler. It is not an artificial prone-rest extension.
        const idle = { ...home.home, face: 1 };
        add(home, 'idle_belly', idle, idle, slack, true);
      }
      return { duration: total, perches, excursions, extraVisits, slack };
    }
    const insert = (at, amount, except = null) => {
      for (const s of plan)
        for (const v of s.segments) if (v !== except && v.at >= at - 1e-7) v.at += amount;
      for (const p of portals) if (p !== except && p.at >= at - 1e-7) p.at += amount;
      clock += amount;
      remaining -= amount;
      added += amount;
    };
    const isolated = (s, fn) => {
      const saved = s.segments,
        now = clock,
        n = perches,
        state = agent.checkpoint();
      s.segments = [];
      clock = 0;
      fn();
      const result = {
        segments: s.segments,
        duration: clock,
        perches: perches - n,
        state: agent.checkpoint(),
      };
      s.segments = saved;
      clock = now;
      perches = n;
      agent.restore(state);
      return result;
    };
    // Use the terminal off-canvas transfer to extend the open walk to a
    // new reachable habitat. Residents are completed above at their home.
    const visited = new Map(plan.map((s) => [s.name, Number(s.segments.length > 0)]));
    const minimum = clips.crawl_up.duration + clips.crawl_down.duration + model.gaitPeriod;
    while (portals.length && remaining > minimum) {
      const portal = portals.at(-1),
        from = index.get(portal.from),
        to = index.get(portal.to);
      const pool = domain.filter((s) => s.name !== portal.from && s.name !== portal.to);
      if (!pool.length) break;
      const feasible = [];
      for (const s of pool) {
        const r = directedRoute(s, true, () => 0.5);
        const lower = r.nodes.reduce(
          (n, v) =>
            n +
            (v.kind === 'move'
              ? Math.hypot(v.to.x - v.from.x, v.to.y - v.from.y) / (s.size * speed)
              : v.kind === 'corner'
                ? Math.min(
                    model.turnTime,
                    clips.crawl_up.duration + clips.crawl_down.duration + clips.idle_belly.duration,
                  )
                : clips.crawl_up.duration + clips.crawl_down.duration),
          0,
        );
        const gap =
          gapDuration(from.entry, s.entry) + gapDuration(s.entry, to.entry) - portal.duration;
        if (lower + gap <= remaining + 1e-7)
          feasible.push({
            s,
            weight:
              interest(s, from, model.activity) /
              ((1 + (visited.get(s.name) || 0)) * (1 + lower / model.restTime)),
            gap,
          });
      }
      if (!feasible.length) break;
      let chosen = null;
      while (feasible.length) {
        const candidate = weightedChoice(feasible, (x) => x.weight, random);
        feasible.splice(feasible.indexOf(candidate), 1);
        const s = getSurface(candidate.s),
          r = directedRoute(s, random() < 0.5, random, meetings.get(s.name), identity);
        const result = isolated(s, () => visit(s, r.nodes));
        const firstGap = gapDuration(from.entry, s.entry),
          lastGap = gapDuration(s.entry, to.entry);
        const cost = firstGap + result.duration + lastGap - portal.duration;
        if (cost <= 1e-7 || cost > remaining + 1e-7) continue;
        chosen = { s, r, result, firstGap, lastGap, cost };
        break;
      }
      if (!chosen) break;
      const { s, r, result, firstGap, lastGap, cost } = chosen,
        at = portal.at;
      insert(at + portal.duration, cost, portal);
      for (const v of result.segments) s.segments.push({ ...v, at: at + firstGap + v.at });
      portals.pop();
      portals.push(
        { from: from.name, to: s.name, exit: portal.exit, entry: r.start, at, duration: firstGap },
        {
          from: s.name,
          to: to.name,
          exit: r.end,
          entry: portal.entry,
          at: at + firstGap + result.duration,
          duration: lastGap,
        },
      );
      agent.restore(result.state);
      perches += result.perches;
      visited.set(s.name, (visited.get(s.name) || 0) + 1);
      extraVisits++;
    }
    // Use a complete closed local excursion in remaining time, with
    // distance derived continuously from the free rail and time budget.
    const slots = plan.flatMap((s) =>
      s.segments
        .filter(
          (v) =>
            v.clip === 'rest_prone' &&
            v.from.angle === 0 &&
            v.from.x === v.to.x &&
            v.from.y === v.to.y &&
            v.from.face === v.to.face,
        )
        .map((v) => ({ s, v })),
    );
    const overhead =
      clips.rise_from_rest.duration +
      2 * clips.crawl_down.duration +
      2 * clips.crawl_up.duration +
      clips.lie_down.duration;
    const options = slots
      .map(({ s, v }) => {
        const p = v.from,
          g = s.geometry,
          lo = g.lo + g.halfWidth,
          hi = g.hi - g.halfWidth;
        return { s, v, lo, hi, range: Math.max(p.x - lo, hi - p.x), used: 0 };
      })
      .filter((x) => x.range >= x.s.size);
    while (remaining > overhead + 1e-7) {
      const candidates = options.filter(
        (x) => remaining >= overhead + (2 * x.s.size) / (x.s.size * speed),
      );
      if (!candidates.length) break;
      const opt = weightedChoice(
        candidates,
        (x) => x.range / (1 + x.used),
        random,
      );
      if (!opt) break;
      const { s, v, lo, hi } = opt,
        p = v.from;
      const dirs = [
        { face: -1, reach: p.x - lo },
        { face: 1, reach: hi - p.x },
      ].filter((d) => d.reach >= s.size);
      // Preserve room for a complete native gesture when feasible. A
      // bounded resource site competes with ordinary local exploration.
      const shortest = Math.min(...model.groups.filter((g) => g.activity > 0).map((g) => g.duration));
      const travelBudget = remaining - overhead;
      const minimumTravel = 2 / speed;
      const gestureBudget = travelBudget >= minimumTravel + shortest ? shortest : 0;
      const dir = weightedChoice(dirs, (d) => d.reach, random);
      const maxDist = Math.min(dir.reach, (travelBudget - gestureBudget) * s.size * speed / 2);
      const a = p.x + dir.face * s.size, b = p.x + dir.face * maxDist;
      const site = chooseResourcePerch(s, Math.min(a, b), Math.max(a, b), random, identity);
      const dist = Math.abs(site.perch - p.x), face = dir.face,
        origin = { ...p, face },
        end = pose(site.perch, p.y, 0, face),
        gaze = site.gaze === undefined ? end : { ...end, face: site.gaze },
        back = reversePose(end);
      const result = isolated(s, () => {
        play(s, 'rise_from_rest', p);
        add(s, 'crawl_down', p, origin, clips.crawl_down.duration);
        travel(s, origin, end);
        add(s, 'crawl_up', end, gaze, clips.crawl_up.duration);
        for (const a of agent.choose(
          s,
          Math.max(0, remaining - overhead - (2 * dist) / (s.size * speed)),
          model.groups,
          gaze,
        ))
          play(s, typeof a === 'string' ? a : a.clip, gaze, typeof a === 'object' && a.reverse);
        add(s, 'crawl_down', gaze, back, clips.crawl_down.duration);
        travel(s, back, { ...p, face: -face });
        add(s, 'crawl_up', { ...p, face: -face }, p, clips.crawl_up.duration);
        play(s, 'lie_down', p);
      });
      if (result.duration > remaining + 1e-6) break;
      const at = v.at + v.duration;
      insert(at, result.duration, v);
      for (const segment of result.segments) s.segments.push({ ...segment, at: at + segment.at });
      // The following excursion begins at the last completed prone frame.
      agent.restore(result.state);
      opt.v = s.segments.at(-1);
      opt.used++;
      excursions++;
      perches += result.perches + 1;
    }
    // A residual smaller than a feasible excursion may hold a prone pose.
    // Explorers can instead remain in their existing off-canvas transfer.
    const residual = Math.max(0, remaining);
    if (residual > 1e-7) {
      const slot = slots[0];
      if (portals.length) {
        const p = portals.at(-1);
        p.duration += residual;
        clock += residual;
        remaining = 0;
      } else if (slot) {
        const { v } = slot;
        insert(v.at + v.duration, residual, v);
        v.duration += residual;
        v.loop = true;
      } else throw Error('No legal terminal pose or portal');
    }
    for (const s of plan) s.segments.sort((a, b) => a.at - b.at);
    return { duration: total, perches, excursions, extraVisits, slack: residual };
  };
  return {
    plan,
    duration: clock,
    perches,
    speed,
    rest,
    startPhase,
    portals,
    home: residentHome?.name ?? null,
    role: residentHome?.role ?? null,
    complete,
  };
}
