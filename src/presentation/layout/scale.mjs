// Shared data-to-visual scale semantics.
// Heavy-tailed GitHub facts must not be linearly mapped into geometry.

export const clamp = (value, min = 0, max = 1) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return min;
  return Math.min(max, Math.max(min, numeric));
};

export const clamp01 = (value) => clamp(value, 0, 1);

export const logRatio = (value, maxValue) => {
  const valueN = Math.max(0, Number(value) || 0);
  const maxN = Math.max(0, Number(maxValue) || 0);
  if (maxN <= 0 || valueN <= 0) return 0;
  return clamp01(Math.log1p(valueN) / Math.log1p(maxN));
};

export const sqrtRatio = (value, maxValue) => {
  const valueN = Math.max(0, Number(value) || 0);
  const maxN = Math.max(0, Number(maxValue) || 0);
  if (maxN <= 0 || valueN <= 0) return 0;
  return clamp01(Math.sqrt(valueN / maxN));
};

export const saturating = (value, pivot = 1) => {
  const valueN = Math.max(0, Number(value) || 0);
  const pivotN = Math.max(1e-9, Number(pivot) || 1);
  return clamp01(1 - Math.exp(-valueN / pivotN));
};

export const quantizeUnit = (value, levels = 4) => {
  const unit = clamp01(value);
  const count = Math.max(1, Math.floor(Number(levels) || 1));
  if (unit <= 0) return 0;
  return Math.min(count, Math.max(1, Math.ceil(unit * count)));
};

export const normalizedEntropy = (weights) => {
  const clean = (weights || []).map(Number).filter((value) => Number.isFinite(value) && value > 0);
  if (clean.length <= 1) return 0;
  const total = clean.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return 0;
  const entropy = clean.reduce((sum, value) => {
    const p = value / total;
    return sum - p * Math.log(p);
  }, 0);
  return clamp01(entropy / Math.log(clean.length));
};

export const topShare = (weights) => {
  const clean = (weights || [])
    .map((value) => Math.max(0, Number(value) || 0))
    .filter(Number.isFinite);
  const total = clean.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return 0;
  return clamp01(Math.max(...clean, 0) / total);
};

export const coefficientOfVariation = (values) => {
  const clean = (values || []).map(Number).filter(Number.isFinite);
  if (!clean.length) return 0;
  const mean = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  if (mean <= 0) return 0;
  const variance = clean.reduce((sum, value) => sum + (value - mean) ** 2, 0) / clean.length;
  return Math.sqrt(variance) / mean;
};

export const normalizedBurstiness = (values) => {
  const cv = coefficientOfVariation(values);
  return clamp01(cv / (1 + cv));
};

export const symmetricMomentum = (current, previous) => {
  const currentN = Math.max(0, Number(current) || 0);
  const previousN = Math.max(0, Number(previous) || 0);
  const signed = Math.log1p(currentN) - Math.log1p(previousN);
  return clamp01(0.5 + 0.5 * Math.tanh(signed / 1.75));
};

export const scaleBetween = (unit, min, max) =>
  Number(min) + (Number(max) - Number(min)) * clamp01(unit);

export const PROFILE_SCALE_CONTRACTS = Object.freeze({
  contributionIntensity: Object.freeze({ transform: 'log1p-ratio', range: Object.freeze([0, 4]) }),
  heavyTailGeometry: Object.freeze({ transform: 'log1p-ratio', range: Object.freeze([0, 1]) }),
  distributionDiversity: Object.freeze({
    transform: 'normalized-shannon-entropy',
    range: Object.freeze([0, 1]),
  }),
  temporalBurstiness: Object.freeze({
    transform: 'cv-over-one-plus-cv',
    range: Object.freeze([0, 1]),
  }),
  momentum: Object.freeze({ transform: 'symmetric-log-tanh', range: Object.freeze([0, 1]) }),
});
