// Grand-canonical binary occupancy: relative accessible phase-space
// measure defines each potential habitat's occupation odds.
export function derivePopulation(surfaces, random) {
  // Independent population measure: full-width authored panels define the
  // visible world scale. Subdividing a table or adding a folded detail
  // cannot mechanically create more frogs.
  const visible = surfaces.filter((s) => s.entry.primary && !s.home);
  const resident = surfaces.filter((s) => s.home).length;
  // A resident consumes local physical capacity, never the explorer budget.
  const probabilities = visible.map((s) => {
    const length = Math.max(s.w, s.h),
      accessible = length / (length + 2 * s.geometry.radius);
    const odds = accessible * Math.exp(s.activity.rank - 0.5);
    return odds / (1 + odds);
  });
  const expected = probabilities.reduce((sum, v) => sum + v, 0);
  const count = Math.min(
    visible.length,
    Math.max(visible.length ? 1 : 0, Math.floor(expected) + (random() < expected % 1 ? 1 : 0)),
  );
  return {
    count: resident + count,
    explorers: count,
    resident,
    expected: resident + expected,
    probabilities,
  };
}
