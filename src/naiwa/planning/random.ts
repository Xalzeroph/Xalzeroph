import { hash } from '../../core/hash.ts';

export type RandomSource = () => number;

/** Mulberry32, seeded by the canonical snapshot digest. */
export function randomStream(seed: unknown, checkpoint?: number): RandomSource & { checkpoint: () => number } {
  let state = checkpoint ?? (parseInt(hash(seed).slice(0, 8), 16) >>> 0);
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let word = state;
    word = Math.imul(word ^ (word >>> 15), word | 1);
    word ^= word + Math.imul(word ^ (word >>> 7), word | 61);
    return ((word ^ (word >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, { checkpoint: () => state });
}

export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/** Gumbel-max sampling without an explicit normalization pass. */
export function weightedChoice<T>(
  items: Iterable<T>,
  weight: (item: T) => number,
  random: RandomSource,
): T | undefined {
  let best = -Infinity;
  let selected: T | undefined;
  for (const item of items) {
    const mass = weight(item);
    if (!(mass > 0)) continue;
    const u = Math.max(Number.EPSILON, random());
    const score = Math.log(mass) - Math.log(-Math.log(u));
    if (score > best) {
      best = score;
      selected = item;
    }
  }
  return selected;
}
