// Canonical, locale-independent projection of the public work portfolio.
// The platform adapters consume these facts; neither recomputes Hub metrics.
export const HUB_TYPES = Object.freeze(
  [
    ['model', "text.models", 'models'],
    ['dataset', "text.datasets", 'datasets'],
    ['space', "text.spaces.814971bf", 'spaces'],
  ].map(Object.freeze),
);
const semantic = new Set([
  'task_categories',
  'task_ids',
  'language',
  'modality',
  'format',
  'library',
  'license',
  'size_categories',
]);
const tupleOrder = (a, b) => {
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const A = Array.from(a[i]),
      B = Array.from(b[i]);
    for (let j = 0; j < Math.min(A.length, B.length); j++) {
      const d = A[j].codePointAt(0) - B[j].codePointAt(0);
      if (d) return d;
    }
    return A.length - B.length;
  }
  return 0;
};
function addTuple(map, tuple) {
  map.set(JSON.stringify(tuple), tuple);
}
export function createHubPresentation(portfolio) {
  const kinds = HUB_TYPES.map((v) => v[2]),
    resources = Object.fromEntries(kinds.map((k) => [k, []]));
  const facts = Object.fromEntries(kinds.map((k) => [k, Object.create(null)])),
    topics = new Map(),
    edges = new Map(),
    events = [],
    metrics = Object.fromEntries(kinds.map((k) => [k, {}]));
  const kindByType = new Map(HUB_TYPES.map(([type, , kind]) => [type, kind]));
  for (const item of portfolio.items) {
    const kind = kindByType.get(item.kind);
    if (!kind) continue;
    const row = {
      id: item.hubId,
      kind,
      description: item.description,
      pipeline_tag: item.task,
      library_name: item.library,
      sdk: item.sdk,
      downloads: item.downloads,
      likes: item.likes,
      tags: item.tags,
      models: item.models,
      datasets: item.datasets,
      license: item.license,
      created_at: item.date,
      last_modified: item.lastModified,
    };
    resources[kind].push(row);
  }
  // Grouped traversal preserves the established stable ordering of event ties.
  for (const kind of kinds)
    for (const row of resources[kind]) {
      const tags = new Map();
      for (const field of ['pipeline_tag', 'library_name', 'sdk'])
        if (row[field]) addTuple(tags, [field, row[field]]);
      for (const targetKind of ['models', 'datasets'])
        for (const target of row[targetKind] || [])
          if (typeof target === 'string') addTuple(edges, [kind, row.id, targetKind, target]);
      for (const tag of row.tags || []) {
        const i = tag.indexOf(':'),
          prefix = i < 0 ? tag : tag.slice(0, i),
          target = i < 0 ? '' : tag.slice(i + 1);
        if (semantic.has(prefix) && target) addTuple(tags, [prefix, target]);
        if (prefix === 'dataset' && target.includes('/'))
          addTuple(edges, [kind, row.id, 'datasets', target]);
        if (prefix === 'base_model') {
          const id = target.slice(target.lastIndexOf(':') + 1);
          if (id.includes('/')) addTuple(edges, [kind, row.id, 'models', id]);
        }
      }
      facts[kind][row.id] = [...tags.values()].sort(tupleOrder);
      for (const fact of tags.values()) {
        const key = JSON.stringify(fact);
        if (!topics.has(key)) topics.set(key, [...fact, 0]);
        topics.get(key)[2]++;
      }
      if (row.created_at) events.push([row.created_at, kind, row.id, 'created']);
      if (row.last_modified && row.last_modified !== row.created_at)
        events.push([row.last_modified, kind, row.id, 'updated']);
      for (const field of ['downloads', 'likes'])
        if (Number.isInteger(row[field]))
          metrics[kind][field] = (metrics[kind][field] || 0) + row[field];
    }
  return {
    kinds,
    resources,
    hub: portfolio.hub,
    facts,
    topics: [...topics.values()].sort((a, b) => tupleOrder(a.slice(0, 2), b.slice(0, 2))),
    relationships: [...edges.values()].sort(tupleOrder),
    events: events.sort((a, b) => tupleOrder([b[0]], [a[0]])),
    metrics,
  };
}
