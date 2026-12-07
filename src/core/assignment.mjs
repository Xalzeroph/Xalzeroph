// Maximum-weight rectangular assignment by shortest augmenting paths.
// Missing columns are zero-weight dummy destinations.
export function maximumAssignment(weights, columns = weights[0]?.length ?? 0) {
  const n = weights.length, m = Math.max(n, columns),
    u = new Float64Array(n + 1),
    v = new Float64Array(m + 1),
    p = new Int32Array(m + 1),
    way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const d = new Float64Array(m + 1).fill(Infinity),
      used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity,
        j1 = 0;
      for (let j = 1; j <= m; j++)
        if (!used[j]) {
          const cost = -(weights[i0 - 1][j - 1] ?? 0) - u[i0] - v[j];
          if (cost < d[j]) {
            d[j] = cost;
            way[j] = j0;
          }
          if (d[j] < delta) {
            delta = d[j];
            j1 = j;
          }
        }
      for (let j = 0; j <= m; j++)
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else d[j] -= delta;
      j0 = j1;
    } while (p[j0]);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }

  const assigned = new Int32Array(n).fill(-1);
  for (let j = 1; j <= columns; j++) if (p[j]) assigned[p[j] - 1] = j - 1;
  return assigned;
}
