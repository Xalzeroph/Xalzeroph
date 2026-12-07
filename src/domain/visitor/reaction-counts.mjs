import { reactionKinds } from './semantics.mjs';

export const reactionTotal = (counts) =>
  Object.keys(reactionKinds).reduce((n, k) => n + (counts?.[k] ?? 0), 0);
export const matchReactionDetails = (details, counts) => {
  if (!Array.isArray(details) || details.length !== reactionTotal(counts)) return false;
  const actual = {};
  for (const r of details) actual[r.kind] = (actual[r.kind] ?? 0) + 1;
  return Object.keys(reactionKinds).every((k) => (actual[k] ?? 0) === (counts?.[k] ?? 0));
};
