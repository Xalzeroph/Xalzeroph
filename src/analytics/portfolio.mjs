import {
  coefficientOfVariation,
  finite,
  gini,
  jaccardScore,
  median,
  normalizedEntropy,
} from '../core/statistics.ts';
import { daysSince, nextMilestone } from '../core/time.ts';
import { fnv1a, hash } from '../core/hash.ts';
import { sharedFeaturePairs } from '../core/sparse-intersection.ts';
import { words } from '../core/collections.ts';
export const buildProfileAnalytics = (profile, history, manifestInfo) => {
  const repos = profile?.repositories?.source || [],
    days = profile?.contributions?.current?.days || [],
    daily = days.map((d) => finite(d.count ?? d.contributionCount));
  const activeDays = daily.filter((v) => v > 0).length,
    languageWeights = (profile?.languages || []).map((x) => finite(x.bytes || x.percent)),
    topicWeights = (profile?.researchSignals || []).map((x) => finite(x.score)),
    starValues = repos.map((r) => finite(r.stars));
  const latest = history.at(-1) || {},
    prior = history.length > 1 ? history.at(-2) : null,
    dt = prior ? Math.max(1, (Date.parse(latest.date) - Date.parse(prior.date)) / 86400000) : 1;
  const ages = repos.map((r) =>
      Math.max(0, (Date.now() - (Date.parse(r.createdAt) || Date.now())) / 86400000),
    ),
    recencies = repos.map((r) => daysSince(r.pushedAt));
  const totalRepoWeight =
    repos.reduce((s, r) => s + Math.log1p(finite(r.stars) + finite(r.forks) + 1), 0) || 1;
  const weightedAge =
    repos.reduce((s, r, i) => s + ages[i] * Math.log1p(finite(r.stars) + finite(r.forks) + 1), 0) /
    totalRepoWeight;
  const external = (profile?.contributions?.collaboration?.contributorPortfolio?.projects || [])
    .reduce((sum, project) => sum + finite(project.mergedPullRequests), 0),
    contributionTotal = finite(
      profile?.contributions?.current?.summary?.totalContributions ||
        profile?.contributions?.current?.summary?.total,
    );
  const releaseDates = (profile?.releases || [])
      .map((x) => Date.parse(x.published_at || x.publishedAt || ''))
      .filter(Number.isFinite),
    releases365 = releaseDates.filter((t) => Date.now() - t <= 365 * 86400000).length;
  const techCounts = new Map();
  for (const info of Object.values(manifestInfo || {}))
    for (const tech of info.technologies || [])
      techCounts.set(tech, (techCounts.get(tech) || 0) + 1);
  const topTech = [...techCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));
  const epochMap = new Map();
  for (const repo of repos) {
    const year = String(repo.createdAt || '').slice(0, 4);
    if (/^\d{4}$/.test(year)) epochMap.set(year, (epochMap.get(year) || 0) + 1);
  }
  const epochs = [...epochMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, count]) => ({ year, count }));
  const workflowRows = repos
    .map((repo) => ({
      repository: repo.name,
      ...(manifestInfo?.[repo.name]?.workflowHealth || {}),
    }))
    .filter((row) => Number.isFinite(row.successRate));
  const workflowCompleted = workflowRows.reduce((sum, row) => sum + finite(row.completed), 0);
  const workflowSuccesses = workflowRows.reduce((sum, row) => sum + finite(row.successes), 0);
  const workflowFailures = workflowRows.reduce((sum, row) => sum + finite(row.failures), 0);
  const totalStars = starValues.reduce((a, b) => a + b, 0);
  const totalSubscribers = repos.reduce((sum, repo) => sum + finite(repo.subscribers), 0);
  const totalOpenIssues = repos.reduce((sum, repo) => sum + finite(repo.openIssues), 0);
  const repositoryMomentum = repos
    .map((repo) => {
      const recency = Math.exp(-daysSince(repo.pushedAt) / 120),
        adoption = Math.log1p(
          finite(repo.stars) * 2 + finite(repo.forks) + finite(repo.subscribers) * 1.5,
        ),
        info = manifestInfo?.[repo.name],
        techDepth = Math.log1p(
          (info?.technologies || []).length + (info?.dependencies || []).length / 8,
        );
      return {
        repository: repo.name,
        score: Number(
          (
            recency * 0.55 +
            Math.tanh(adoption / 4) * 0.3 +
            Math.tanh(techDepth / 3) * 0.15
          ).toFixed(6),
        ),
      };
    })
    .sort((a, b) => b.score - a.score || a.repository.localeCompare(b.repository));
  const cv = coefficientOfVariation(daily);
  return {
    contract: 'deterministic-profile-analytics-v1',
    growth: {
      starsPerDay: prior
        ? Number(((finite(latest.stars) - finite(prior.stars)) / dt).toFixed(6))
        : 0,
      followersPerDay: prior
        ? Number(((finite(latest.followers) - finite(prior.followers)) / dt).toFixed(6))
        : 0,
      forksPerDay: prior
        ? Number(((finite(latest.forks) - finite(prior.forks)) / dt).toFixed(6))
        : 0,
    },
    activity: {
      contributionDensity: Number((contributionTotal / 365).toFixed(6)),
      activeDayRatio: Number((activeDays / Math.max(1, daily.length)).toFixed(6)),
      burstiness: Number((cv / (1 + cv)).toFixed(6)),
      activeRepositoryRatio: Number(
        (finite(profile?.repositories?.totals?.active30) / Math.max(1, repos.length)).toFixed(6),
      ),
      medianRepositoryInactivityDays: Number(median(recencies).toFixed(3)),
    },
    diversity: {
      languageEntropy: Number(normalizedEntropy(languageWeights).toFixed(6)),
      researchTopicEntropy: Number(normalizedEntropy(topicWeights).toFixed(6)),
      technologyEntropy: Number(normalizedEntropy(topTech.map((x) => x.count)).toFixed(6)),
    },
    portfolio: {
      starGini: Number(gini(starValues).toFixed(6)),
      topRepositoryStarShare: Number(
        (Math.max(0, ...starValues) / Math.max(1, totalStars)).toFixed(6),
      ),
      weightedAgeDays: Number(weightedAge.toFixed(3)),
      repositories: repos.length,
      nextStarMilestone: nextMilestone(finite(profile?.repositories?.totals?.stars)),
      epochs,
    },
    adoption: {
      stars: totalStars,
      subscribers: totalSubscribers,
      openIssues: totalOpenIssues,
      starsPerRepositoryYear: Number(
        (
          totalStars /
          Math.max(
            1,
            repos.reduce(
              (sum, repo) =>
                sum +
                Math.max(
                  1,
                  (Date.now() - (Date.parse(repo.createdAt) || Date.now())) / 31557600000,
                ),
              0,
            ),
          )
        ).toFixed(6),
      ),
    },
    shipping: { releasesPerMonth: Number((releases365 / 12).toFixed(6)), releases365 },
    collaboration: {
      externalityRatio: Number((external / Math.max(1, external + contributionTotal)).toFixed(6)),
      indexedExternalPullRequests: external,
    },
    workflowHealth: {
      repositoriesObserved: workflowRows.length,
      completed: workflowCompleted,
      successes: workflowSuccesses,
      failures: workflowFailures,
      successRate: workflowCompleted
        ? Number((workflowSuccesses / workflowCompleted).toFixed(6))
        : null,
      byRepository: workflowRows,
    },
    technologies: topTech,
    repositoryMomentum,
  };
};

export const buildProjectGraph = (profile, manifestInfo) => {
  const repos = profile?.repositories?.source || [];
  const nodes = repos.map((repo) => {
    const info = manifestInfo?.[repo.name] || { technologies: [], dependencies: [] },
      importance =
        Math.log1p(finite(repo.stars) * 3 + finite(repo.forks) * 2 + 1) +
        Math.exp(-daysSince(repo.pushedAt) / 180) * 2,
      angle = ((fnv1a(repo.name) % 100000) / 100000) * Math.PI * 2,
      radius = 0.22 + 0.68 * (1 - Math.tanh(importance / 6));
    return {
      id: repo.name,
      label: repo.name,
      language: repo.language || '',
      topics: repo.topics || [],
      technologies: info.technologies || [],
      dependencies: info.dependencies || [],
      sourceTree: info.sourceTree || null,
      references: info.references || null,
      manifests: info.manifests || [],
      stars: finite(repo.stars),
      forks: finite(repo.forks),
      subscribers: finite(repo.subscribers),
      openIssues: finite(repo.openIssues),
      workflowHealth: info.workflowHealth || null,
      createdAt: repo.createdAt || '',
      pushedAt: repo.pushedAt || '',
      physics: {
        mass: Number((1 + Math.log1p(finite(repo.stars) * 2 + finite(repo.forks))).toFixed(6)),
        luminosity: Number(Math.exp(-daysSince(repo.pushedAt) / 120).toFixed(6)),
        orbitRadius: Number(radius.toFixed(6)),
        orbitPhase: Number((angle / (Math.PI * 2)).toFixed(6)),
        spectralClass: repo.language || 'Unknown',
        halo: Number(
          Math.tanh(
            Math.log1p(finite(repo.stars) + finite(repo.forks) + finite(repo.subscribers)) / 4,
          ).toFixed(6),
        ),
      },
    };
  });
  const edges = [];
  const features = nodes.map((node, i) => [
    new Set(node.topics),
    new Set(node.technologies),
    new Set((manifestInfo?.[node.id]?.declarations || []).map((v) => v.ecosystem + ':' + v.name)),
    new Set(words((repos[i]?.description || '') + ' ' + node.label)),
  ]);
  // A language match contributes only .08, below the .12 edge threshold.
  // Every qualifying pair therefore shares at least one indexed feature.
  for (const { i, j, count } of sharedFeaturePairs(features)) {
    const a = nodes[i],
      b = nodes[j],
      A = features[i],
      B = features[j];
    const [topic, tech, dep, lexical] = A.map((set, k) =>
      jaccardScore(set.size, B[k].size, count[k]),
    );
    const language = a.language && a.language === b.language ? 1 : 0;
    const weight = topic * 0.34 + tech * 0.24 + dep * 0.22 + lexical * 0.12 + language * 0.08;
    if (weight >= 0.12)
      edges.push({
        source: a.id,
        target: b.id,
        weight: Number(weight.toFixed(6)),
        signals: {
          topic: Number(topic.toFixed(4)),
          technology: Number(tech.toFixed(4)),
          dependency: Number(dep.toFixed(4)),
          lexical: Number(lexical.toFixed(4)),
          language,
        },
      });
  }
  edges.sort(
    (a, b) =>
      b.weight - a.weight || a.source.localeCompare(b.source) || a.target.localeCompare(b.target),
  );
  const ids = new Set(nodes.map((n) => n.id));
  const topicIncidence = (profile.researchSignals || []).flatMap((s) =>
    (s.repositoryScores || [])
      .filter((v) => ids.has(v.repository))
      .map((v) => ({ source: v.repository, target: s.slug, score: v.score })),
  );
  const dependencyDeclarations = nodes.flatMap((n) =>
    (manifestInfo?.[n.id]?.declarations || []).map((v) => ({
      source: n.id,
      target: v.ecosystem + ':' + v.name,
      manifest: v.path,
    })),
  );
  const packages = new Map();
  for (const node of nodes)
    for (const m of node.manifests)
      if (m.parsed && m.package && m.ecosystem) {
        const key = m.ecosystem + ':' + m.package;
        if (!packages.has(key)) packages.set(key, new Set());
        packages.get(key).add(node.id);
      }
  const repositoryDependencies = [];
  for (const e of dependencyDeclarations) {
    const owners = packages.get(e.target);
    if (owners?.size === 1) {
      const target = [...owners][0];
      if (target !== e.source)
        repositoryDependencies.push({
          source: e.source,
          target,
          package: e.target,
          manifest: e.manifest,
        });
    }
  }
  return {
    contract: 'profile-project-graph-v3',
    nodes,
    edges,
    topicIncidence,
    dependencyDeclarations,
    repositoryDependencies,
  };
};

export const domainSlices = (profile) => ({
  identity: { identity: profile.identity, achievements: profile.achievements, now: profile.now },
  portfolio: { repositories: profile.repositories, releases: profile.releases },
  research: {
    languages: profile.languages,
    researchSignals: profile.researchSignals,
    publications: profile.publications,
  },
  openSource: { collaboration: profile?.contributions?.collaboration },
  activity: {
    current: profile?.contributions?.current,
    previous: profile?.contributions?.previous,
    releases: profile.releases,
  },
  adoption: {
    stars: profile.stars,
    repositories: (profile?.repositories?.source || []).map((r) => ({
      name: r.name,
      stars: r.stars,
      forks: r.forks,
      subscribers: r.subscribers,
      openIssues: r.openIssues,
    })),
  },
  archive: {
    repositories: (profile?.repositories?.source || []).map((r) => ({
      name: r.name,
      createdAt: r.createdAt,
      pushedAt: r.pushedAt,
    })),
    releases: profile.releases,
  },
  navigation: { selection: profile?.visualModel?.selection },
});
export const buildChangeGraph = (profile, previousSlices = {}) => {
  const current = domainSlices(profile),
    domains = {};
  for (const [name, slice] of Object.entries(current)) {
    const currentHash = hash(slice),
      previousHash = hash(previousSlices?.[name]);
    domains[name] = { hash: currentHash, previousHash, changed: currentHash !== previousHash };
  }
  return {
    contract: 'profile-change-graph-v1',
    domains,
    changedDomains: Object.entries(domains)
      .filter(([, v]) => v.changed)
      .map(([k]) => k),
  };
};

export const buildWorkPortfolio = (profile, hub) => {
  const items = new Map();
  const add = (kind, v) => {
    if (!v.title) return;
    const key =
      kind === 'publication'
        ? 'publication:' + (v.doi || v.putCode || v.title)
        : v.url || kind + ':' + v.title;
    if (!items.has(key)) items.set(key, { kind, ...v });
  };
  for (const p of profile.publications || [])
    add('publication', {
      title: p.title,
      doi: p.doi || '',
      putCode: p.putCode ?? null,
      description: p.subtitle || '',
      url: p.url || (p.doi ? 'https://doi.org/' + p.doi : ''),
      date: p.date || '',
      academic: {
        venue: p.journal || '',
        shortVenue: p.shortVenue || '',
        publisher: p.publisher || '',
        type: p.type || '',
        authors: p.authors || [],
        identifiers: p.identifiers || [],
        volume: p.volume || '',
        issue: p.issue || '',
        pages: p.pages || '',
        articleNumber: p.articleNumber || '',
        abstract: p.abstract || '',
        citationCount: p.citationCount ?? null,
        citationSource: p.registry || '',
        links: p.links || [],
      },
      metadata: [p.journal, p.type, p.year].filter(Boolean),
    });
  for (const p of [
    ...(profile.repositories?.source || []),
    ...(profile.repositories?.archived || []),
    ...(profile.repositories?.forked || []),
    ...(profile.repositories?.infrastructure || []),
  ])
    add('project', {
      repositoryClass: p.repositoryClass || 'original',
      upstream: p.upstream || null,
      title: p.name,
      url: p.url,
      description: p.description || '',
      date: p.createdAt || '',
      homepage: p.homepage || '',
      archived: !!p.archived,
      language: p.language || '',
      license: p.license || '',
      stars: p.stars ?? null,
      forks: p.forks ?? null,
      metadata: [],
    });
  for (const p of hub.items || [])
    add(p.kind, {
      owner: p.id.split('/')[0],
      hubId: p.id,
      lastModified: p.lastModified || '',
      tags: p.tags || [],
      models: p.models || [],
      datasets: p.datasets || [],
      task: p.task || '',
      library: p.library || '',
      sdk: p.sdk || '',
      title: p.id.split('/').at(-1),
      url: p.url,
      description: p.description || '',
      date: p.createdAt || '',
      downloads: p.downloads ?? null,
      likes: p.likes ?? null,
      license: p.license || '',
      metadata: [p.task, p.library, p.sdk].filter(Boolean),
    });
  for (const p of profile.writing?.items || [])
    add('writing', {
      title: p.title,
      url: p.url,
      date: p.publishedAt || '',
      description: '',
      metadata: [],
    });
  return {
    items: [...items.values()].sort(
      (a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) || a.title.localeCompare(b.title),
    ),
    hub: { author: hub.author || '', status: hub.status, unavailable: hub.unavailable || [] },
  };
};
