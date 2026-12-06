interface Posting {
  readonly ids: number[];
  cursor: number;
}

export interface FeatureIntersection {
  readonly i: number;
  readonly j: number;
  readonly count: Uint32Array;
}

/**
 * Enumerate nonempty row intersections using ordered inverted lists.
 * Time is proportional to incidences plus the enumerated posting pairs;
 * memory is bounded by the index and one sparse row of counts.
 */
export function* sharedFeaturePairs<T>(
  rows: readonly (readonly ReadonlySet<T>[])[],
): Generator<FeatureIntersection> {
  if (!rows.length) return;
  const index = Array.from({ length: rows[0].length }, () => new Map<T, Posting>());
  for (const [i, row] of rows.entries()) {
    for (const [dimension, features] of row.entries()) {
      const postings = index[dimension];
      for (const feature of features) {
        let posting = postings.get(feature);
        if (!posting) {
          posting = { ids: [], cursor: 0 };
          postings.set(feature, posting);
        }
        posting.ids.push(i);
      }
    }
  }
  for (const [i, row] of rows.entries()) {
    const counts = new Map<number, Uint32Array>();
    for (const [dimension, features] of row.entries()) {
      const postings = index[dimension];
      for (const feature of features) {
        const posting = postings.get(feature)!;
        for (let cursor = ++posting.cursor; cursor < posting.ids.length; cursor++) {
          const j = posting.ids[cursor];
          let count = counts.get(j);
          if (!count) {
            count = new Uint32Array(row.length);
            counts.set(j, count);
          }
          count[dimension]++;
        }
      }
    }
    for (const [j, count] of counts) yield { i, j, count };
  }
}
