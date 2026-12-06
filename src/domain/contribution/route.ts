export type ContributionDay = readonly [date: string, count: number];
type WorldPoint = [x: number, z: number, height: number];

interface ContributionCell {
  readonly dt: string;
  readonly count: number;
  readonly index: number;
  readonly x: number;
  readonly z: number;
  readonly h: number;
}

interface RouteSample {
  readonly index: number;
  readonly v: ContributionCell | undefined;
  readonly world: WorldPoint;
  readonly pathIndex: number;
}

/** Geometry shared by the README projection and the interactive spatial view. */
export function contributionScene(days: readonly ContributionDay[], from: string, mobile = false) {
  const first = Date.parse(days[0]?.[0] || from),
    dayMs = 86400000,
    offset = (new Date(first).getUTCDay() + 6) % 7;
  const slots = days.map(([dt, count]) => ({
    dt,
    count: Number(count) || 0,
    index: offset + Math.round((Date.parse(dt) - first) / dayMs),
  }));
  const weeks = Math.max(1, Math.ceil(((slots.at(-1)?.index ?? 0) + 1) / 7)),
    bands = Math.min(weeks, mobile ? 3 : 2),
    bandWeeks = Math.ceil(weeks / bands);
  const maximum = Math.max(1, ...slots.map((v) => v.count)),
    dx = 1.12,
    dy = 1.28,
    gap = 2.5;
  const cellHeight = (v: number) => 0.075 + (3.45 * Math.log1p(v)) / Math.log1p(maximum);
  const xy = (week: number, day: number): [number, number] => {
    const band = Math.floor(week / bandWeeks),
      local = week % bandWeeks;
    return [(band % 2 ? bandWeeks - 1 - local : local) * dx, band * (7 * dy + gap) + day * dy];
  };
  const cells = slots.map((v) => {
    const [x, z] = xy(Math.floor(v.index / 7), v.index % 7);
    return { ...v, x, z, h: cellHeight(v.count) };
  });
  const monthCells = new Map<string, ContributionCell>();
  for (const v of cells) {
    const month = v.dt.slice(0, 7);
    if (!monthCells.has(month)) monthCells.set(month, v);
  }
  const monthMarkers = [...monthCells.entries()].map(([month, v]) => ({
    month,
    world: [
      v.x,
      Math.floor(Math.floor(v.index / 7) / bandWeeks) * (7 * dy + gap) + 6 * dy + 1.05,
      0,
    ],
  }));
  const cellMap = new Map(cells.map((v) => [v.index, v])),
    route: RouteSample[] = [],
    worldPath: WorldPoint[] = [];
  for (let week = 0; week < weeks; week++)
    for (let i = 0; i < 7; i++) {
      const day = week % 2 ? 6 - i : i,
        index = week * 7 + day,
        v = cellMap.get(index),
        [x, z] = xy(week, day),
        world: WorldPoint = [x, z, cellHeight(v?.count || 0) + 0.6];
      if (route.length) {
        const a = route[route.length - 1].world,
          transition =
            Math.floor(week / bandWeeks) !==
            Math.floor(Math.floor(route[route.length - 1].index / 7) / bandWeeks);
        const lift = transition ? Math.max(a[2], world[2], 4.1) : Math.max(a[2], world[2]) + 0.1;
        if (lift - a[2] > 0.15) worldPath.push([a[0], a[1], lift]);
        worldPath.push([(a[0] + world[0]) / 2, (a[1] + world[1]) / 2, lift]);
        if (lift - world[2] > 0.15) worldPath.push([world[0], world[1], lift]);
      }
      route.push({ index, v, world, pathIndex: worldPath.length });
      worldPath.push(world);
    }
  const weighted = [0],
    dist = [0];
  for (let i = 1; i < worldPath.length; i++) {
    const a = worldPath[i - 1],
      b = worldPath[i];
    dist.push(dist[dist.length - 1] + Math.hypot(...b.map((v, k) => v - a[k])));
  }
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    weighted.push(
      weighted[weighted.length - 1] +
        (dist[b.pathIndex] - dist[a.pathIndex]) * (a.v?.count || b.v?.count ? 1 : 0.18),
    );
  }
  // Reserve one ordinary route sample for the terminal state, not a fixed
  // fraction of the entire annual animation. The final observation remains
  // visible without a long motionless tail.
  const travel = (route.length - 1) / route.length,
    active = cells.filter((v) => v.count > 0).length,
    duration = Math.max(10, route.length * 0.04 + active * 0.14),
    total = weighted.at(-1) || 1;
  const phases = weighted.map((v) => (travel * v) / total);
  return {
    cells,
    route,
    worldPath,
    weeks,
    maximum,
    offset,
    bands,
    bandWeeks,
    monthMarkers,
    phases,
    travel,
    duration,
  };
}
