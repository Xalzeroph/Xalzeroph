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
    residentWeight = () => 1,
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
  const travel = (s, from, to) => {
    const d = Math.hypot(to.x - from.x, to.y - from.y);
    if (d <= 1e-7) return;
    // A compact, acceleration-limited piecewise linear time law. The planner
    // and SVG use these exact same segments, not different interpolators.
    const duration = d / (s.size * speed),
      ramp = Math.min(model.turnTime, duration / 3),
      f = ramp / duration;
    const a = (f * 0.5) / (1 - f),
      knots = [
        [0, 0],
        [f, a],
        [1 - f, 1 - a],
        [1, 1],
      ];
    const at = (u) => ({
      ...from,
      x: from.x + (to.x - from.x) * u,
      y: from.y + (to.y - from.y) * u,
      angle: from.angle + (to.angle - from.angle) * u,
    });
    for (let i = 1; i < knots.length; i++) {
      const [t0, p0] = knots[i - 1],
        [t1, p1] = knots[i];
      add(
        s,
        'crawl',
        at(p0),
        { ...at(p1), face: i === knots.length - 1 ? to.face : from.face },
        duration * (t1 - t0),
        true,
      );
    }
  };
  const visit = (s, nodes) => {
    const endpoints = new Map(), turns = new Map();
    const key = (p) => [p.x, p.y, p.angle].join('|');
    for (const n of nodes) {
      if (n.kind !== 'corner' || n.from.angle === n.to.angle) continue;
      const path = cornerPath(n.from, n.to, clips.crawl, s.geometry.scale);
      turns.set(n, path);
      endpoints.set(key(n.from), path[0]);
      endpoints.set(key(n.to), path.at(-1));
    }
    const registered = (p) => {
      const q = endpoints.get(key(p));
      return q ? { ...q, face: p.face } : p;
    };
    for (const raw of nodes) {
      const n = { ...raw, from: registered(raw.from), to: registered(raw.to) };
      if (n.kind === 'move') travel(s, n.from, n.to);
      else if (n.kind === 'corner') {
        const visible = n.from.x >= 0 && n.from.x <= s.w && n.from.y >= 0 && n.from.y <= s.h;
        if (visible && n.from.angle === 0 && n.to.angle === 0 && n.from.face !== n.to.face) {
          // Standing and frontal footage belongs to upright ground poses only.
          const p = { ...n.to, face: n.from.face };
          add(s, 'crawl_up', n.from, p, clips.crawl_up.duration);
          add(s, 'idle_belly', p, n.to, clips.idle_belly.duration);
          play(s, 'crawl_down', n.to);
        } else {
          const path = turns.get(raw);
          if (path) {
            for (let i = 1; i < path.length; i++) {
              const a = path[i - 1], b = path[i];
              const duration = Math.hypot(
                Math.hypot(b.x - a.x, b.y - a.y) / (s.size * speed),
                Math.abs(b.angle - a.angle) * model.turnTime / 90,
              );
              add(s, 'crawl', a, b, duration, true);
            }
          } else add(s, 'crawl', n.from, n.to, model.turnTime, true);
        }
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
  };
  const residentPatrol = (destinations) => {
    const s = index.get(residentHome.name),
      idle = { ...s.home, face: 1 };
    play(s, 'idle_belly', idle);
    const leg = (target, enter) => {
      const g = s.geometry,
        side = target.entry.at > s.entry.at ? 1 : -1;
      const x = side > 0 ? s.w - g.inset : g.inset,
        fx = side > 0 ? g.hi : g.lo,
        angle = side > 0 ? -90 : 90;
      const floor = idle.y,
        wall = pose(x, floor - g.cut, angle, -1),
        outside = pose(x, s.h + g.radius, angle, -1);
      const edge = pose(fx, floor, 0, -1),
        face = enter ? -side : side;
      const inner = pose(fx, floor, 0, face),
        center = { ...idle, face };
      if (enter) {
        visit(s, [
          { kind: 'move', from: outside, to: wall },
          { kind: 'corner', from: wall, to: edge },
          ...(edge.face !== inner.face ? [{ kind: 'corner', from: edge, to: inner }] : []),
          { kind: 'move', from: inner, to: center },
        ]);
        add(s, 'crawl_up', center, idle, clips.crawl_up.duration);
        return outside;
      }
      add(s, 'crawl_down', idle, center, clips.crawl_down.duration);
      visit(s, [
        { kind: 'move', from: center, to: inner },
        ...(inner.face !== edge.face ? [{ kind: 'corner', from: inner, to: edge }] : []),
        { kind: 'corner', from: edge, to: wall },
        { kind: 'move', from: wall, to: outside },
      ]);
      return outside;
    };
    const visits = destinations.map((v) => ({
      s: v,
      ...directedRoute(v, random() < 0.5, random, meetings.get(v.name), identity),
    }));
    const transfer = (a, b, exit, entry) => {
      const duration = gapDuration(a.entry, b.entry);
      portals.push({ from: a.name, to: b.name, exit, entry, at: clock, duration });
      agent.update(duration, 'crawl', true);
      clock += duration;
    };
    let previous = s,
      exit = leg(visits[0].s, false);
    for (const v of visits) {
      transfer(previous, v.s, exit, v.start);
      visit(v.s, v.nodes);
      previous = v.s;
      exit = v.end;
    }
    const g = s.geometry,
      side = previous.entry.at > s.entry.at ? 1 : -1;
    const entry = pose(side > 0 ? s.w - g.inset : g.inset, s.h + g.radius, side > 0 ? -90 : 90, -1);
    transfer(previous, s, exit, entry);
    leg(previous, true);
    settle(s, idle);
  };
  const localPatrol = () => {
    const s = plan[0],
      { spawn, lo, hi } = s.region,
      start = clock;
    // The playback seam shares a native frontal idle pose. Intermediate
    // exploration has no attraction to its initial coordinate.
    const idle = { ...spawn, face: 1 };
    play(s, 'idle_belly', idle);
    let current = idle,
      departed = false;
    const walk = (point) => {
      const face = Math.sign(point.x - current.x);
      if (!face) return;
      const from = { ...current, face },
        to = { ...point, face };
      if (!departed) {
        add(s, 'crawl_down', current, from, clips.crawl_down.duration);
        departed = true;
      } else visit(s, [{ kind: 'perch', from: current, to: from }]);
      travel(s, from, to);
      current = to;
    };
    if (hi - lo > 1e-7) {
      // Cut the playback period at the first naturally sampled passage
      // through its seam after the coverage horizon. No intermediate
      // destination is selected for the purpose of returning home.
      for (;;) {
        const site = chooseResourcePerch(s, lo, hi, random, identity);
        const target = pose(site.perch, spawn.y, 0, current.face);
        const seam =
          departed &&
          clock - start >= minDuration &&
          ((current.x - idle.x) * (target.x - idle.x) <= 0 || idle.x === lo || idle.x === hi);
        walk(seam ? idle : target);
        if (seam) break;
      }
      if (departed) add(s, 'crawl_up', current, idle, clips.crawl_up.duration);
    }
    if (!departed)
      for (const v of agent.choose(s, Infinity, model.graph.social.get('idle_belly'), idle))
        play(s, typeof v === 'string' ? v : v.clip, idle, typeof v === 'object' && v.reverse);
    settle(s, idle);
  };
  const residentVisits = new Map();
  if (residentHome && walkPlan.length > 1) {
    residentPatrol(walkPlan.slice(1));
    for (const s of walkPlan.slice(1)) residentVisits.set(s.name, 1);
  } else if (plan.length === 1 && plan[0].region) localPatrol();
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
      const renew = (target) => {
        const before = clock,
          previousPerches = perches,
          portalCount = portals.length,
          homeCount = home.segments.length,
          state = agent.checkpoint();
        const fresh = target && !index.has(target.name);
        const destination = target && getSurface(target);
        const destinationCount = destination?.segments.length;
        if (destination) residentPatrol([destination]);
        else localPatrol();
        if (clock <= total + 1e-7) {
          if (target) {
            residentVisits.set(target.name, (residentVisits.get(target.name) || 0) + 1);
            extraVisits++;
          }
          excursions++;
          return true;
        }
        // Reject only the unfinished excursion; the completed history and
        // native home pose remain intact.
        clock = before;
        perches = previousPerches;
        portals.length = portalCount;
        home.segments.length = homeCount;
        if (destination) destination.segments.length = destinationCount;
        if (fresh) {
          index.delete(destination.name);
          plan.pop();
        }
        agent.restore(state);
        return false;
      };
      // Renewal uses the same agent state and motion operators. Revisits
      // compete with new habitats rather than copying a previous animation.
      const minimum = clips.crawl_down.duration + clips.crawl_up.duration + model.gaitPeriod;
      while (total - clock >= minimum) {
        const target = weightedChoice(
          domain,
          (s) => residentWeight(s) / (1 + (residentVisits.get(s.name) || 0)),
          random,
        );
        if (target && renew(target)) continue;
        if (!home.region || !renew(null)) break;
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
      const pool = domain.filter((s) => s.name !== portal.from && s.name !== portal.to && !s.home);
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
