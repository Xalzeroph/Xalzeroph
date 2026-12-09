// Reclaim only superseded generations of the compiler-owned main-branch caches.
const { GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN, RUNNER_OS, COMPOSE_OUTCOME } = process.env;
const root = new URL(GITHUB_API_URL + '/repos/' + GITHUB_REPOSITORY + '/actions/caches');
const headers = {
  Accept: 'application/vnd.github+json',
  Authorization: 'Bearer ' + GH_TOKEN,
  'X-GitHub-Api-Version': '2022-11-28',
};
const ref = 'refs/heads/main';
const families = ['analysis', 'delivery', 'frames'].map((name) => ({
  prefix: 'naiwa-' + name + '-' + RUNNER_OS + '-',
  key: process.env[name.toUpperCase() + '_KEY'],
})).filter(({ key }) => key);
const failed = COMPOSE_OUTCOME === 'failure';
async function request(url, method = 'GET') {
  const response = await fetch(url, { method, headers, signal: AbortSignal.timeout(30000) });
  if (method === 'DELETE' && response.status === 404) return;
  if (!response.ok) throw Error(method + ' ' + url + ': ' + response.status + ' ' + await response.text());
  return method === 'GET' ? response.json() : undefined;
}
const caches = [];
for (let page = 1; ; page++) {
  const url = new URL(root);
  url.search = new URLSearchParams({ ref, per_page: '100', page: String(page) });
  const batch = (await request(url)).actions_caches;
  caches.push(...batch);
  if (batch.length < 100) break;
}
const groups = new Map(families.map(({ prefix }) => [prefix, []]));
for (const entry of caches)
  for (const [prefix, group] of groups)
    if (entry.ref === ref && entry.key.startsWith(prefix)) { group.push(entry); break; }
let removed = 0, bytes = 0;
for (const { prefix, key } of families) {
  const group = groups.get(prefix);
  const replacement = group.filter((entry) => entry.key === key);
  // A failed or skipped upload never authorizes deletion of its predecessor.
  if (!replacement.length || (failed && !key.startsWith(prefix + 'partial-'))) continue;
  let lastComplete;
  if (failed) for (const entry of group)
    if (!entry.key.startsWith(prefix + 'partial-') &&
        (!lastComplete || entry.created_at > lastComplete.created_at)) lastComplete = entry;
  for (const entry of group) {
    if (entry.key === key || (failed && entry.key === lastComplete?.key)) continue;
    await request(new URL(root.href + '/' + entry.id), 'DELETE');
    removed++;
    bytes += entry.size_in_bytes;
  }
}
console.log(JSON.stringify({ cacheReclamation: { removed, bytes, failed } }));
