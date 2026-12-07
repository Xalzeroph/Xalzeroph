export function finite(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export const clamp = (value: unknown, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, finite(value)));

type Samples = readonly unknown[] | null | undefined;

export function normalizedEntropy(values: Samples): number {
  const positive: number[] = [];
  for (const sample of values ?? []) {
    const value = finite(sample);
    if (value > 0) positive.push(value);
  }
  if (positive.length <= 1) return 0;
  const total = positive.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return 0;
  const entropy = -positive.reduce((sum, value) => {
    const probability = value / total;
    return sum + probability * Math.log(probability);
  }, 0);
  return clamp(entropy / Math.log(positive.length));
}

export function gini(values: Samples): number {
  const ordered = (values ?? []).map((value) => Math.max(0, finite(value))).sort((a, b) => a - b);
  const n = ordered.length;
  const total = ordered.reduce((sum, value) => sum + value, 0);
  if (!n || total <= 0) return 0;
  const weighted = ordered.reduce((sum, value, index) => sum + (index + 1) * value, 0);
  return clamp((2 * weighted) / (n * total) - (n + 1) / n);
}

export function coefficientOfVariation(values: Samples): number {
  const nonnegative: number[] = [];
  for (const sample of values ?? []) {
    const value = finite(sample);
    if (value >= 0) nonnegative.push(value);
  }
  if (!nonnegative.length) return 0;
  const mean = nonnegative.reduce((sum, value) => sum + value, 0) / nonnegative.length;
  if (mean <= 0) return 0;
  return (
    Math.sqrt(
      nonnegative.reduce((sum, value) => sum + (value - mean) ** 2, 0) / nonnegative.length,
    ) / mean
  );
}

export function median(values: Samples): number {
  const ordered = (values ?? []).map(finite).sort((a, b) => a - b);
  if (!ordered.length) return 0;
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

export const jaccardScore = (leftSize: number, rightSize: number, intersection: number): number =>
  intersection / Math.max(1, leftSize + rightSize - intersection);

export function jaccard<T>(
  left: Iterable<T> | null | undefined,
  right: Iterable<T> | null | undefined,
): number {
  const a = left instanceof Set ? left : new Set(left ?? []);
  const b = right instanceof Set ? right : new Set(right ?? []);
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const feature of small) if (large.has(feature)) intersection++;
  return jaccardScore(a.size, b.size, intersection);
}
