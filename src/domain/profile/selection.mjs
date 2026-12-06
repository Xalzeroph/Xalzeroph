import { clamp01, normalizedEntropy } from '../../presentation/layout/scale.mjs';
const positiveWeight = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
};

export const selectAdaptiveCoverage = (
  items,
  weightOf,
  { maxItems = Infinity, minItems = null } = {},
) => {
  const source = Array.isArray(items) ? items : [];
  if (!source.length) {
    return Object.freeze({
      items: Object.freeze([]),
      coverage: 0,
      entropy: 0,
      targetCoverage: 0,
      selectedWeight: 0,
      totalWeight: 0,
    });
  }

  const rawCap = Number.isFinite(Number(maxItems)) ? Math.floor(Number(maxItems)) : source.length;
  const cap = Math.max(1, Math.min(source.length, rawCap));
  const weights = source.map((item, index) => positiveWeight(weightOf?.(item, index)));
  const totalWeight = weights.reduce((sum, value) => sum + value, 0);
  const entropy = normalizedEntropy(weights);
  const targetCoverage = clamp01(0.78 + entropy * 0.16);
  const adaptiveFloor = Math.max(1, Math.min(cap, Math.ceil(Math.sqrt(source.length))));
  const explicitFloor = Number.isFinite(Number(minItems))
    ? Math.max(1, Math.floor(Number(minItems)))
    : adaptiveFloor;
  const floor = Math.min(cap, explicitFloor);

  let selectedWeight = 0;
  let count = 0;
  while (count < cap) {
    selectedWeight += weights[count] || 0;
    count += 1;
    const coverage = totalWeight > 0 ? selectedWeight / totalWeight : count / source.length;
    if (count >= floor && coverage >= targetCoverage) break;
  }

  return Object.freeze({
    items: Object.freeze(source.slice(0, count)),
    coverage: totalWeight > 0 ? selectedWeight / totalWeight : count / source.length,
    entropy,
    targetCoverage,
    selectedWeight,
    totalWeight,
  });
};

const recencyWeight = (value, now = Date.now(), halfLifeDays = 90) => {
  const time = Date.parse(value || '');
  if (!Number.isFinite(time)) return 0;
  const ageDays = Math.max(0, (now - time) / 86400000);
  return Math.exp((-Math.log(2) * ageDays) / Math.max(1, halfLifeDays));
};

export const selectTemporalRepresentatives = (items, dateOf, { maxItems = Infinity } = {}) => {
  const source = [...(Array.isArray(items) ? items : [])].sort(
    (a, b) => (Date.parse(dateOf?.(a) || '') || 0) - (Date.parse(dateOf?.(b) || '') || 0),
  );
  if (!source.length) return Object.freeze([]);

  const rawCap = Number.isFinite(Number(maxItems)) ? Math.floor(Number(maxItems)) : source.length;
  const cap = Math.max(1, Math.min(source.length, rawCap));
  if (source.length <= cap) return Object.freeze(source);
  if (cap === 1) return Object.freeze([source.at(-1)]);

  const indices = new Set([0, source.length - 1]);
  for (let i = 1; i < cap - 1; i++) {
    indices.add(Math.round((i * (source.length - 1)) / (cap - 1)));
  }
  return Object.freeze(
    [...indices]
      .sort((a, b) => a - b)
      .map((index) => source[index])
      .filter(Boolean),
  );
};

export const deriveProfileSelections = ({
  repositories = [],
  repositoryWeightOf = () => 1,
  languages = [],
  researchSignals = [],
  externalContributions = [],
  contributorProjects = [],
  collaborationPullRequests = [],
  releases = [],
  publications = [],
  writing = [],
  capacities = {},
} = {}) => {
  const systems = selectAdaptiveCoverage(repositories, repositoryWeightOf, {
    maxItems: capacities.systems,
  });

  const language = selectAdaptiveCoverage(
    languages,
    (item) => Number(item?.[1] ?? item?.bytes ?? 0),
    { maxItems: capacities.languages },
  );

  const researchSource = [...researchSignals].sort((a, b) => {
    const wa = Math.max(
      0,
      Number(a?.score || 0) * Math.max(1, Number(a?.repoCount ?? a?.repositoryCount ?? 1)),
    );
    const wb = Math.max(
      0,
      Number(b?.score || 0) * Math.max(1, Number(b?.repoCount ?? b?.repositoryCount ?? 1)),
    );
    return wb - wa || String(a?.slug || '').localeCompare(String(b?.slug || ''));
  });
  const research = selectAdaptiveCoverage(
    researchSource,
    (item) =>
      Math.max(
        0,
        Number(item?.score || 0) *
          Math.max(1, Number(item?.repoCount ?? item?.repositoryCount ?? 1)),
      ),
    { maxItems: capacities.researchSignals },
  );

  const recentSource = [...repositories].sort(
    (a, b) =>
      (Date.parse(b?.pushed_at ?? b?.pushedAt ?? '') || 0) -
      (Date.parse(a?.pushed_at ?? a?.pushedAt ?? '') || 0),
  );
  const recentRepositories = selectAdaptiveCoverage(
    recentSource,
    (repo) => recencyWeight(repo?.pushed_at ?? repo?.pushedAt, Date.now(), 60),
    { maxItems: capacities.recentRepositories },
  );

  const contributorSource = [...contributorProjects].sort(
    (a, b) =>
      Number(b?.selectionScore || 0) - Number(a?.selectionScore || 0) ||
      Number(b?.stars || 0) - Number(a?.stars || 0) ||
      Number(b?.mergedPullRequests || 0) - Number(a?.mergedPullRequests || 0) ||
      String(a?.repository || '').localeCompare(String(b?.repository || '')),
  );
  const contributors = selectAdaptiveCoverage(
    contributorSource,
    (item) => Number(item?.selectionScore || 0),
    { maxItems: capacities.contributorProjects, minItems: 1 },
  );

  const collaboration = selectAdaptiveCoverage(
    externalContributions,
    (item) =>
      Number(
        item?.selectionScore ??
          item?.impactScore ??
          item?.total ??
          Number(item?.commits || 0) + Number(item?.pullRequests || 0) + Number(item?.reviews || 0),
      ),
    { maxItems: capacities.collaborationRepositories },
  );

  // Recent collaboration evidence is project-diverse by construction.
  // One repository cannot flood the Profile with a burst of near-identical PRs.
  const collaborationProjectScore = new Map();
  for (const item of [...externalContributions, ...contributorProjects]) {
    const repository = String(item?.repository || item?.nameWithOwner || '').trim();
    if (!repository) continue;
    const score = Math.max(
      Number(item?.selectionScore || 0),
      Number(item?.impactScore || 0),
      Math.log2(Number(item?.adoptionSignal || item?.stars || 0) + 1),
    );
    collaborationProjectScore.set(
      repository,
      Math.max(Number(collaborationProjectScore.get(repository) || 0), score),
    );
  }

  const prRepresentativeScore = (item) => {
    const repository = String(item?.repository || item?.nameWithOwner || '').trim();
    const projectScore = Math.max(0, Number(collaborationProjectScore.get(repository) || 0));
    const recency = recencyWeight(item?.occurredAt ?? item?.updated_at, Date.now(), 90);
    return recency * (1 + Math.log2(projectScore + 1));
  };

  const prSource = [...collaborationPullRequests].sort(
    (a, b) =>
      prRepresentativeScore(b) - prRepresentativeScore(a) ||
      (Date.parse(b?.occurredAt ?? b?.updated_at ?? '') || 0) -
        (Date.parse(a?.occurredAt ?? a?.updated_at ?? '') || 0) ||
      Number(b?.number || 0) - Number(a?.number || 0),
  );

  const seenPullRequestRepositories = new Set();
  const diversePullRequestSource = prSource.filter((item) => {
    const repository = String(item?.repository || item?.nameWithOwner || '').trim();
    if (!repository || seenPullRequestRepositories.has(repository)) return false;
    seenPullRequestRepositories.add(repository);
    return true;
  });

  const prs = selectAdaptiveCoverage(diversePullRequestSource, prRepresentativeScore, {
    maxItems: capacities.collaborationPullRequests,
    minItems: Math.min(2, Math.max(1, diversePullRequestSource.length)),
  });

  const release = selectAdaptiveCoverage(
    releases,
    (item) => recencyWeight(item?.published_at ?? item?.publishedAt, Date.now(), 120),
    { maxItems: capacities.releases },
  );

  const publicationSource = [...publications].sort(
    (a, b) =>
      (Date.parse(b?.date || (b?.year ? String(b.year) + '-01-01' : '')) || 0) -
      (Date.parse(a?.date || (a?.year ? String(a.year) + '-01-01' : '')) || 0),
  );
  const publication = selectAdaptiveCoverage(
    publicationSource,
    (item) =>
      recencyWeight(
        item?.date || (item?.year ? String(item.year) + '-01-01' : ''),
        Date.now(),
        3650,
      ),
    { maxItems: capacities.publications },
  );

  const writingSource = [...writing].sort(
    (a, b) =>
      (Date.parse(b?.publishedAt || b?.date || '') || 0) -
        (Date.parse(a?.publishedAt || a?.date || '') || 0) ||
      String(a?.title || '').localeCompare(String(b?.title || '')),
  );
  const writingSelection = selectAdaptiveCoverage(
    writingSource,
    (item) => recencyWeight(item?.publishedAt ?? item?.date, Date.now(), 730),
    { maxItems: capacities.writing },
  );

  const longView = selectTemporalRepresentatives(
    repositories,
    (repo) => repo?.created_at ?? repo?.createdAt,
    { maxItems: capacities.longView },
  );

  const diagnostics = Object.freeze({
    systems: Object.freeze({
      count: systems.items.length,
      coverage: systems.coverage,
      entropy: systems.entropy,
      targetCoverage: systems.targetCoverage,
    }),
    languages: Object.freeze({
      count: language.items.length,
      coverage: language.coverage,
      entropy: language.entropy,
      targetCoverage: language.targetCoverage,
    }),
    researchSignals: Object.freeze({
      count: research.items.length,
      coverage: research.coverage,
      entropy: research.entropy,
      targetCoverage: research.targetCoverage,
    }),
    recentRepositories: Object.freeze({
      count: recentRepositories.items.length,
      coverage: recentRepositories.coverage,
      entropy: recentRepositories.entropy,
      targetCoverage: recentRepositories.targetCoverage,
    }),
    contributorProjects: Object.freeze({
      count: contributors.items.length,
      coverage: contributors.coverage,
      entropy: contributors.entropy,
      targetCoverage: contributors.targetCoverage,
    }),
    collaborationRepositories: Object.freeze({
      count: collaboration.items.length,
      coverage: collaboration.coverage,
      entropy: collaboration.entropy,
      targetCoverage: collaboration.targetCoverage,
    }),
    collaborationPullRequests: Object.freeze({
      count: prs.items.length,
      coverage: prs.coverage,
      entropy: prs.entropy,
      targetCoverage: prs.targetCoverage,
    }),
    releases: Object.freeze({
      count: release.items.length,
      coverage: release.coverage,
      entropy: release.entropy,
      targetCoverage: release.targetCoverage,
    }),
    publications: Object.freeze({
      count: publication.items.length,
      coverage: publication.coverage,
      entropy: publication.entropy,
      targetCoverage: publication.targetCoverage,
    }),
    writing: Object.freeze({
      count: writingSelection.items.length,
      coverage: writingSelection.coverage,
      entropy: writingSelection.entropy,
      targetCoverage: writingSelection.targetCoverage,
    }),
    longView: Object.freeze({ count: longView.length }),
  });

  return Object.freeze({
    systems: systems.items,
    languages: language.items,
    researchSignals: research.items,
    recentRepositories: recentRepositories.items,
    contributorProjects: contributors.items,
    collaborationRepositories: collaboration.items,
    collaborationPullRequests: prs.items,
    releases: release.items,
    publications: publication.items,
    writing: writingSelection.items,
    longView,
    diagnostics,
  });
};
