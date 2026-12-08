import { coefficientOfVariation, median } from '../core/statistics.ts';

const sum = (rows) => rows.reduce((total, value) => total + value, 0);
const byCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name);
const countBy = (rows, key) => {
  const counts = new Map();
  for (const row of rows) {
    const value = key(row);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort(byCount);
};
const dateKey = (value) => String(value || '').slice(0, 10);
const monthKey = (value) => dateKey(value).slice(0, 7);
const hours = (start, end) => {
  const elapsed = (Date.parse(end) - Date.parse(start)) / 3600000;
  return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
};
const ratio = (n, d) => d ? n / d : null;

// An observed zero is a value. A missing measurement remains null.
function observedTotal(items, get) {
  const samples = items.map(get).filter(Number.isFinite);
  return { value: samples.length ? sum(samples) : null, observed: samples.length, total: items.length };
}
function monthsBetween(from, to) {
  const start = new Date(dateKey(from) + 'T00:00:00Z');
  const end = new Date(dateKey(to) + 'T00:00:00Z');
  if (!Number.isFinite(+start) || !Number.isFinite(+end)) return [];
  start.setUTCDate(1);
  const rows = [];
  while (start <= end) {
    rows.push(start.toISOString().slice(0, 7));
    start.setUTCMonth(start.getUTCMonth() + 1);
  }
  return rows;
}
function monthlyEvents(items, date, from, to) {
  const counts = new Map();
  for (const item of items) {
    const key = monthKey(date(item));
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return monthsBetween(from, to).map((date) => ({ date, count: counts.get(date) ?? 0 }));
}
export function activityStatistics(period) {
  const days = period.days;
  const daily = days.map(([, count]) => count);
  const active = daily.filter((count) => count > 0);
  const total = sum(daily);
  const byMonth = new Map();
  const weekdays = Array.from({ length: 7 }, (_, index) => ({ index, total: 0, observed: 0 }));
  for (const [date, count] of days) {
    const key = monthKey(date);
    const month = byMonth.get(key) ?? { date: key, total: 0, observed: 0, active: 0 };
    month.total += count;
    month.observed++;
    month.active += Number(count > 0);
    byMonth.set(key, month);
    const day = weekdays[(new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7];
    day.total += count;
    day.observed++;
  }
  const cv = coefficientOfVariation(daily);
  return {
    from: dateKey(period.from), to: dateKey(period.to), total, observed: daily.length,
    activeDays: active.length, activeDayRatio: ratio(active.length, daily.length),
    contributionsPerDay: ratio(total, daily.length),
    activeDayMedian: active.length ? median(active) : null,
    maxDay: active.length ? Math.max(...active) : 0,
    burstiness: total ? cv / (1 + cv) : null,
    months: [...byMonth.values()],
    weekdays: weekdays.map((day) => ({ ...day, mean: ratio(day.total, day.observed) })),
  };
}
function worksStats(profile, portfolio, manifests, graph, activity, previousActivity) {
  const items = portfolio.items;
  const papers = items.filter((item) => item.kind === 'publication');
  const repos = items.filter((item) => item.kind === 'project');
  const resources = items.filter((item) => ['dataset', 'model', 'space'].includes(item.kind));
  const writing = items.filter((item) => item.kind === 'writing');
  const source = profile.repositories.source;
  const authors = new Set();
  let authorRecords = 0;
  for (const paper of papers) {
    if (paper.academic?.authors?.length) authorRecords++;
    for (const author of paper.academic?.authors ?? []) {
      const key = author.orcid || author.name?.trim().toLowerCase();
      if (key) authors.add(key);
    }
  }
  const observedTrees = source.filter((repo) => manifests[repo.name]?.sourceTree);
  const languages = source.filter((repo) => repo.languageBytes != null).map((repo) => ({
    name: repo.name,
    total: sum(Object.values(repo.languageBytes)),
    bytes: Object.entries(repo.languageBytes).sort(([a], [b]) => a.localeCompare(b)),
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const declared = graph.dependencyDeclarations;
  const ecosystems = new Map();
  for (const row of declared) {
    const ecosystem = row.target.split(':', 1)[0];
    if (!ecosystems.has(ecosystem)) ecosystems.set(ecosystem, new Set());
    ecosystems.get(ecosystem).add(row.target);
  }
  return {
    papers: {
      total: papers.length, authors: authors.size, authorRecords,
      types: countBy(papers, (v) => v.academic?.type),
      venues: countBy(papers, (v) => v.academic?.venue),
      years: countBy(papers, (v) => dateKey(v.date).slice(0, 4)).sort((a, b) => a.name.localeCompare(b.name)),
    },
    repositories: {
      total: repos.length, source: source.length, active30: profile.repositories.totals.active30,
      classes: countBy(repos, (v) => v.repositoryClass),
      licenses: countBy(repos, (v) => v.license && v.license !== 'NOASSERTION' ? v.license : 'Unspecified'),
      treeCoverage: observedTrees.length,
      files: sum(observedTrees.map((r) => manifests[r.name].sourceTree.files)),
      treeBytes: sum(observedTrees.map((r) => manifests[r.name].sourceTree.bytes)),
      dependencies: new Set(declared.map((v) => v.target)).size,
      declarations: declared.length, internalReferences: graph.repositoryDependencies.length,
      ecosystems: [...ecosystems].map(([name, values]) => ({ name, count: values.size })).sort(byCount),
      languageMatrix: { observed: languages.length, total: source.length, rows: languages },
    },
    resources: {
      total: resources.length, types: countBy(resources, (v) => v.kind),
      tasks: countBy(resources, (v) => v.task), libraries: countBy(resources, (v) => v.library || v.sdk),
      linkedModels: new Set(resources.flatMap((v) => v.models ?? [])).size,
      linkedDatasets: new Set(resources.flatMap((v) => v.datasets ?? [])).size,
      available: portfolio.hub.status,
    },
    writing: { total: writing.length, years: countBy(writing, (v) => dateKey(v.date).slice(0, 4)).sort((a, b) => a.name.localeCompare(b.name)) },
    activity: { current: activity, previous: previousActivity },
  };
}
function collaborationStats(profile) {
  const collection = profile.contributions.collaboration;
  const { from, to } = profile.contributions.current;
  const prs = [...new Map(collection.recentPullRequests.map((pr) => [pr.repository + '#' + pr.number, pr])).values()];
  const states = { MERGED: 0, OPEN: 0, CLOSED: 0 };
  const elapsed = [], closed = [];
  for (const pr of prs) {
    const state = pr.mergedAt ? 'MERGED' : pr.state;
    if (Object.hasOwn(states, state)) states[state]++;
    if (state === 'MERGED') {
      const value = hours(pr.createdAt, pr.mergedAt);
      if (value != null) elapsed.push(value);
    } else if (state === 'CLOSED') {
      const value = hours(pr.createdAt, pr.closedAt);
      if (value != null) closed.push(value);
    }
  }
  const projects = new Map();
  for (const row of collection.repositories) {
    const owner = row.repository.split('/')[0];
    const entry = projects.get(owner) ?? { name: owner, count: 0, contributions: 0 };
    entry.count++;
    entry.contributions += row.total;
    projects.set(owner, entry);
  }
  return {
    from: dateKey(from), to: dateKey(to), repositories: collection.repositories.length,
    organizations: [...projects.values()].sort(byCount),
    network: collection.repositories.map((r) => ({ name: r.repository, owner: r.repository.split('/')[0], count: r.total })).sort((a, b) => a.owner.localeCompare(b.owner) || byCount(a, b)),
    totals: Object.fromEntries(['commits', 'pullRequests', 'reviews'].map((key) => [key, sum(collection.repositories.map((r) => r[key]))])),
    prs: {
      total: prs.length, states, unknown: prs.length - sum(Object.values(states)),
      resolvedMergeShare: ratio(states.MERGED, states.MERGED + states.CLOSED),
      medianMergeHours: elapsed.length ? median(elapsed) : null, latencySamples: elapsed.length,
      medianCloseHours: closed.length ? median(closed) : null, closedSamples: closed.length,
      created: monthlyEvents(prs, (v) => v.createdAt, from, to),
      merged: monthlyEvents(prs.filter((v) => v.mergedAt), (v) => v.mergedAt, from, to),
    },
    languages: countBy(collection.repositories, (v) => v.language),
    indexedMerged: collection.contributorPortfolio.indexedMergedPullRequests,
    searchTruncated: collection.contributorPortfolio.truncated,
    recentSearchTruncated: collection.recentSearchTruncated,
  };
}
function impactStats(profile, portfolio, history) {
  const papers = portfolio.items.filter((v) => v.kind === 'publication');
  const sources = new Map();
  for (const paper of papers) {
    const registry = paper.academic?.citationSource;
    if (!registry) continue;
    if (!sources.has(registry)) sources.set(registry, []);
    sources.get(registry).push(paper);
  }
  const repos = profile.repositories.source;
  const observations = new Map();
  for (const row of history) for (const [id, observation] of Object.entries(row.workReception ?? {})) {
    const item = observations.get(id) ?? { kind: observation.kind, title: observation.title, registry: observation.registry, samples: [] };
    item.samples.push({ date: row.date, ...observation.metrics });
    observations.set(id, item);
  }
  return {
    observations: [...observations.values()],
    citations: [...sources].map(([name, items]) => ({
      name, ...observedTotal(items, (v) => v.academic?.citationCount), portfolioTotal: papers.length,
    })).sort((a, b) => a.name.localeCompare(b.name)),
    repositories: {
      count: repos.length,
      stars: observedTotal(repos, (v) => v.stars), forks: observedTotal(repos, (v) => v.forks),
      subscribers: observedTotal(repos, (v) => v.subscribers),
      history: history.map((v) => ({
        date: v.date, stars: v.stars ?? null, forks: v.forks ?? null,
        subscribers: v.subscribers ?? (v.repositorySignals && Object.values(v.repositorySignals).every((r) => Number.isFinite(r.subscribers)) ? sum(Object.values(v.repositorySignals).map((r) => r.subscribers)) : null),
      })),
    },
    resources: ['dataset', 'model', 'space'].flatMap((kind) => {
      const items = portfolio.items.filter((v) => v.kind === kind);
      return items.length ? [{ kind, count: items.length, downloads: observedTotal(items, (v) => v.downloads), likes: observedTotal(items, (v) => v.likes) }] : [];
    }),
    community: {
      followers: profile.identity.followers, following: profile.identity.following,
      achievements: profile.achievements.length,
      history: history.map((v) => ({ date: v.date, followers: v.followers ?? null, following: v.following ?? null })),
    },
  };
}
export function buildChapterAnalytics(profile, history, manifests, portfolio, graph, activity, previousActivity) {
  return {
    works: worksStats(profile, portfolio, manifests, graph, activity, previousActivity),
    collaboration: collaborationStats(profile),
    impact: impactStats(profile, portfolio, history),
  };
}
