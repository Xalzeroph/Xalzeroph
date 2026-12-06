import { hash } from '../../core/hash.ts';

// Reproducible diversity keyed by the data snapshot, not by rendering order.
export function randomStream(seed) {
  let state = parseInt(hash(seed).slice(0, 8), 16) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(items, random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const median = (values) => {
  const a = [...values].sort((a, b) => a - b),
    i = Math.floor(a.length / 2);
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
};

export function weightedChoice(items, weight, random) {
  let best = -Infinity,
    chosen;
  for (const item of items) {
    const w = weight(item);
    if (!(w > 0)) continue;
    const u = Math.max(Number.EPSILON, random()),
      score = Math.log(w) - Math.log(-Math.log(u));
    if (score > best) {
      best = score;
      chosen = item;
    }
  }
  return chosen;
}
