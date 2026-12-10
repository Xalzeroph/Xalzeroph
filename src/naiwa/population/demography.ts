import type { RandomSource } from '../planning/random.ts';

interface Habitat {
  readonly entry: { readonly primary: boolean };
  readonly home?: unknown;
  readonly w: number;
  readonly h: number;
  readonly geometry: { readonly radius: number };
  readonly activity: { readonly rank: number };
}

/** Grand-canonical occupation odds with stochastic population rounding. */
export function derivePopulation(surfaces: readonly Habitat[], random: RandomSource) {
  const primary = surfaces.filter((surface) => surface.entry.primary);
  // A resident already contributes to population density. This is not a
  // route restriction: every primary habitat remains open to explorers.
  const vacant = primary.filter((surface) => !surface.home);
  const residents = surfaces.filter((surface) => surface.home).length;
  const probabilities = vacant.map((surface) => {
    const length = Math.max(surface.w, surface.h);
    const accessible = length / (length + 2 * surface.geometry.radius);
    const odds = accessible * Math.exp(surface.activity.rank - 0.5);
    return odds / (1 + odds);
  });
  const expected = probabilities.reduce((sum, p) => sum + p, 0);
  const explorers = Math.min(
    primary.length,
    Math.max(primary.length ? 1 : 0, Math.floor(expected) + (random() < expected % 1 ? 1 : 0)),
  );
  return {
    count: residents + explorers,
    explorers,
    resident: residents,
    expected: residents + expected,
    probabilities,
  };
}
