import crypto from 'node:crypto';
import { DOMAIN_VISUAL_MANIFEST as domainVisualManifest } from '../../presentation/visual-policy.mjs';
import {
  PROFILE_DATA_SCHEMA_VERSION,
  PROFILE_VIEW_CAPACITY,
} from './limits.mjs';
import { deriveProfileMotionDNA, deriveProfileSignals } from '../../presentation/motion.mjs';
import { deriveProfileSelections } from './selection.mjs';
// Snapshot identity and history have one owner; collection and persistence
// are deliberately outside this pure derivation module.
export function deriveSnapshotState(input, previousState) {
  const {
    namespaceRoot,
    internalNamespaces,
    languageColorCatalog,
    previousLanguageColors,
    languageColorCatalogMode,
    languageColorCatalogHash,
    orcidId,
    canonicalProfileWebsite,
    LANGUAGE_COLOR_CATALOG_URL,
  } = input.identity;
  const {
    contributionTo,
    contributionFrom,
    previousContributionTo,
    previousContributionFrom,
    pinnedRepositories,
    contributionCalendar,
    contributionDays,
    contributionSnapshot,
    previousContributionCalendar,
    previousContributionDays,
    previousContributionSnapshot,
    externalContributions,
    externalContributionSnapshot,
    recentCollaborationPullRequests,
    collaborationPullRequestSnapshot,
    contributorSearchQuery,
    contributorSearchTotal,
    contributorSearchItems,
    externalContributorProjects,
    contributorPortfolioUsesAdoption,
    contributorPortfolioCandidates,
    contributorProjectSnapshot,
  } = input.activity;
  const { repos, exclude, snapshotRows, supplementalRepositories, releaseSnapshot, allReleases } =
    input.repositories;
  const { username, profileAuthority, githubAchievements } = input;
  const { publicWorks, publicationSource, crossrefWorksUrl } = input.publications;
  const { writingAuthority, writingItems } = input.writing;
  const snapshotJson = JSON.stringify({
    profile: profileAuthority,
    publications: publicWorks,
    publicationSource,
    writing: writingAuthority,
    repositories: snapshotRows,
    supplementalRepositories,
    contributions: contributionSnapshot,
    previousContributions: previousContributionSnapshot,
    externalContributions: externalContributionSnapshot,
    contributorProjects: contributorProjectSnapshot,
    contributorInternalNamespaces: [...internalNamespaces].sort(),
    contributorSearchTotal,
    collaborationPullRequests: collaborationPullRequestSnapshot,
    recentSearchTruncated: input.activity.recentSearchTruncated,
    releases: releaseSnapshot,
    achievements: githubAchievements,
    languageColorCatalogHash,
  });
  const snapshotHash = crypto.createHash('sha256').update(snapshotJson).digest('hex');

  const previousHash = String(previousState.snapshotHash || '');
  const sourceStarTotal = snapshotRows
    .filter((repo) => !repo.fork && !repo.archived)
    .reduce((sum, repo) => sum + Number(repo.stars || 0), 0);
  const starSnapshotDate = contributionTo.toISOString().slice(0, 10);
  const starHistory = Array.isArray(previousState.starHistory)
    ? previousState.starHistory
        .map((item) => ({
          date: String(item?.date || ''),
          total: Number(item?.total || 0),
        }))
        .filter(
          (item) =>
            /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(item.total) && item.total >= 0,
        )
        .slice(-729)
    : [];

  const latestStarSnapshot = starHistory.at(-1);
  if (!latestStarSnapshot) {
    starHistory.push({ date: starSnapshotDate, total: sourceStarTotal });
  } else if (latestStarSnapshot.total !== sourceStarTotal) {
    if (latestStarSnapshot.date === starSnapshotDate) {
      latestStarSnapshot.total = sourceStarTotal;
    } else {
      starHistory.push({ date: starSnapshotDate, total: sourceStarTotal });
    }
  }

  return { snapshotHash, previousHash, starHistory };
}

export function deriveProfileData(input, details, snapshot) {
  const {
    namespaceRoot,
    internalNamespaces,
    languageColorCatalog,
    previousLanguageColors,
    languageColorCatalogMode,
    languageColorCatalogHash,
    orcidId,
    canonicalProfileWebsite,
    LANGUAGE_COLOR_CATALOG_URL,
  } = input.identity;
  const {
    contributionTo,
    contributionFrom,
    previousContributionTo,
    previousContributionFrom,
    pinnedRepositories,
    contributionCalendar,
    contributionDays,
    contributionSnapshot,
    previousContributionCalendar,
    previousContributionDays,
    previousContributionSnapshot,
    externalContributions,
    externalContributionSnapshot,
    recentCollaborationPullRequests,
    collaborationPullRequestSnapshot,
    contributorSearchQuery,
    contributorSearchTotal,
    contributorSearchItems,
    externalContributorProjects,
    contributorPortfolioUsesAdoption,
    contributorPortfolioCandidates,
    contributorProjectSnapshot,
  } = input.activity;
  const { repos, exclude, snapshotRows, supplementalRepositories, releaseSnapshot, allReleases } =
    input.repositories;
  const { username, profileAuthority, githubAchievements } = input;
  const { publicWorks, publicationSource, crossrefWorksUrl } = input.publications;
  const { writingAuthority, writingItems } = input.writing;
  const { sourceRepos, languageMaps } = details;
  const { snapshotHash, starHistory } = snapshot;
  const repoSelectionScore = (repo) => {
    const stars = Number(repo.stargazers_count || 0);
    const forks = Number(repo.forks_count || 0);
    const topics = Array.isArray(repo.topics) ? repo.topics.length : 0;
    const ageDays = Math.max(
      0,
      (Date.now() - (Date.parse(repo.pushed_at || '') || 0)) / (24 * 60 * 60 * 1000),
    );
    const recency = Math.exp(-ageDays / 180);

    return (
      Math.log2(stars + 1) * 4 +
      Math.log2(forks + 1) * 2 +
      recency * 5 +
      Math.min(topics, 8) * 0.45 +
      (repo.description ? 1 : 0) +
      (repo.language ? 0.5 : 0)
    );
  };

  const repositoryPresentationScore = (repo) => {
    const descriptionLength = String(repo.description || '').trim().length;
    const topics = Array.isArray(repo.topics) ? repo.topics.length : 0;
    const stars = Number(repo.stargazers_count || 0);
    const forks = Number(repo.forks_count || 0);

    return (
      (descriptionLength >= 40
        ? 2.5
        : descriptionLength >= 20
          ? 1
          : descriptionLength > 0
            ? 0.4
            : 0) +
      Math.min(topics, 4) * 0.7 +
      Math.log2(stars + 1) * 0.35 +
      Math.log2(forks + 1) * 0.2 +
      (repo.language ? 0.2 : 0)
    );
  };

  const rankedRepos = [...sourceRepos].sort(
    (a, b) =>
      repoSelectionScore(b) - repoSelectionScore(a) ||
      new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0) ||
      a.name.localeCompare(b.name),
  );

  const now = Date.now();
  const active30 = sourceRepos.filter((repo) => {
    const pushed = Date.parse(repo.pushed_at || '');
    return Number.isFinite(pushed) && now - pushed <= 30 * 24 * 60 * 60 * 1000;
  }).length;

  const totals = {
    repos: sourceRepos.length,
    stars: sourceRepos.reduce((sum, repo) => sum + Number(repo.stargazers_count || 0), 0),
    forks: sourceRepos.reduce((sum, repo) => sum + Number(repo.forks_count || 0), 0),
    active30,
  };

  const languageBytes = new Map();
  for (const languageMap of languageMaps) {
    for (const [language, bytes] of Object.entries(languageMap || {})) {
      languageBytes.set(language, (languageBytes.get(language) || 0) + Number(bytes || 0));
    }
  }

  const totalLanguageBytes = [...languageBytes.values()].reduce((sum, value) => sum + value, 0);

  const allLanguages = [...languageBytes.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([language, bytes]) => [
      language,
      bytes,
      totalLanguageBytes > 0 ? (bytes / totalLanguageBytes) * 100 : 0,
    ]);

  const semanticColors = {
    deepBlue: '#0b1f3d',
    blue: '#355f9b',
    blueBright: '#6ea6ff',
    cyan: '#8ed8ff',
    teal: '#5faec4',
    indigo: '#53639c',
    violet: '#7773b8',
    magenta: '#746985',
    orange: '#806556',
    gold: '#a69476',
    starWhite: '#f3f7ff',
    warmWhite: '#e8eef7',
    redShift: '#795e68',
    amber: '#8c765f',
    green1: '#b6efc7',
    green2: '#77d99b',
    green3: '#4eb97a',
    green4: '#2e8658',
  };

  const signalPalette = [
    semanticColors.blue,
    semanticColors.violet,
    semanticColors.teal,
    semanticColors.blueBright,
    semanticColors.cyan,
    semanticColors.indigo,
  ];

  const stablePaletteIndex = (value) => {
    let hash = 2166136261;
    for (const char of String(value || '')) {
      hash ^= char.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) % signalPalette.length;
  };

  const stableLanguageFallback = (name) => signalPalette[stablePaletteIndex(name)];

  const validHexColor = (value) => /^#[0-9a-f]{6}$/i.test(String(value || ''));

  const languageColor = (name, fallback = '') => {
    const liveColor = languageColorCatalog?.[name]?.color;
    if (validHexColor(liveColor)) return liveColor;
    const staleColor = previousLanguageColors?.[name];
    if (validHexColor(staleColor)) return staleColor;
    return fallback || stableLanguageFallback(name);
  };

  const summarizeContributionWindow = (days, total) => {
    const counts = (days || []).map((day) => Number(day.count || 0));
    let longestStreak = 0;
    let runningStreak = 0;

    for (const count of counts) {
      if (count > 0) {
        runningStreak += 1;
        longestStreak = Math.max(longestStreak, runningStreak);
      } else {
        runningStreak = 0;
      }
    }

    return {
      total: Number(total || 0),
      activeDays: counts.filter((count) => count > 0).length,
      maxDay: Math.max(0, ...counts),
      longestStreak,
    };
  };

  const contributionSummary = summarizeContributionWindow(
    contributionDays,
    contributionCalendar.totalContributions,
  );
  const previousContributionSummary = summarizeContributionWindow(
    previousContributionDays,
    previousContributionCalendar.totalContributions,
  );

  const contributionActiveDays = contributionSummary.activeDays;
  const contributionLongestStreak = contributionSummary.longestStreak;

  const languageTerms = new Set(
    [...languageBytes.keys()].map((value) => String(value).toLowerCase()),
  );

  const stopWords = new Set([
    'about',
    'after',
    'also',
    'and',
    'are',
    'based',
    'build',
    'built',
    'code',
    'data',
    'engine',
    'engineering',
    'for',
    'from',
    'github',
    'into',
    'its',
    'making',
    'more',
    'open',
    'opensource',
    'public',
    'repo',
    'repository',
    'research',
    'system',
    'systems',
    'that',
    'the',
    'their',
    'this',
    'tool',
    'tools',
    'using',
    'with',
  ]);

  const topicSignals = new Map();

  const addSignal = (raw, repo, weight) => {
    const slug = String(raw || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (!slug || slug.length < 3 || languageTerms.has(slug) || stopWords.has(slug)) return;

    if (!topicSignals.has(slug)) {
      topicSignals.set(slug, {
        slug,
        score: 0,
        repos: new Set(),
        stars: 0,
        latest: 0,
        repoScores: new Map(),
      });
    }

    const signal = topicSignals.get(slug);
    signal.score += weight;
    signal.repos.add(repo.name);
    signal.repoScores.set(repo.name, (signal.repoScores.get(repo.name) || 0) + weight);
    signal.stars += Number(repo.stargazers_count || 0);
    signal.latest = Math.max(signal.latest, Date.parse(repo.pushed_at || '') || 0);
  };

  for (const repo of sourceRepos) {
    const topics = Array.isArray(repo.topics) ? repo.topics : [];
    const stars = Number(repo.stargazers_count || 0);

    for (const topic of topics) {
      addSignal(topic, repo, 8 + Math.log2(stars + 2));
    }

    const inferredText = String(repo.name + ' ' + (repo.description || ''))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ');

    for (const token of new Set(inferredText.split(/\s+/).filter(Boolean))) {
      if (token.length < 4 || stopWords.has(token) || languageTerms.has(token)) continue;
      addSignal(token, repo, 1.25);
    }
  }

  const allResearchSignals = [...topicSignals.values()]
    .map((signal) => ({ ...signal, repoCount: signal.repos.size }))
    .sort(
      (a, b) =>
        b.repoCount - a.repoCount ||
        b.score - a.score ||
        b.stars - a.stars ||
        b.latest - a.latest ||
        a.slug.localeCompare(b.slug),
    );

  const contributorImpactByRepository = new Map(
    externalContributorProjects.map((item) => [item.repository, item]),
  );
  const impactAwareExternalContributions = externalContributions
    .map((item) => {
      const project = contributorImpactByRepository.get(item.nameWithOwner);
      const eventCount = Number(item.total || 0);
      const impactScore = Number(project?.impactScore || 0);
      const selectionScore =
        impactScore > 0
          ? impactScore * (1 + Math.log2(eventCount + 1) * 0.08)
          : contributorPortfolioUsesAdoption
            ? 0
            : Math.log2(eventCount + 1);
      return {
        ...item,
        contributorImpactScore: impactScore,
        adoptionSignal: Number(project?.adoptionSignal || 0),
        selectionScore,
      };
    })
    .filter((item) => item.selectionScore > 0)
    .sort(
      (a, b) =>
        b.selectionScore - a.selectionScore ||
        b.total - a.total ||
        a.nameWithOwner.localeCompare(b.nameWithOwner),
    );
  const collaborationSelectionSource = impactAwareExternalContributions.length
    ? impactAwareExternalContributions
    : externalContributions;

  const profileSelections = deriveProfileSelections({
    repositories: rankedRepos,
    repositoryWeightOf: (repo) =>
      Math.max(0.01, repoSelectionScore(repo)) *
      (1 + Math.max(0, repositoryPresentationScore(repo)) / 10),
    languages: allLanguages,
    researchSignals: allResearchSignals,
    externalContributions: collaborationSelectionSource,
    contributorProjects: contributorPortfolioCandidates,
    collaborationPullRequests: recentCollaborationPullRequests,
    releases: allReleases,
    publications: publicWorks,
    publicationSource,
    writing: writingItems,
    capacities: PROFILE_VIEW_CAPACITY,
  });

  const selectedRepos = [...profileSelections.systems];
  const recent = [...profileSelections.recentRepositories];
  const languages = [...profileSelections.languages];
  const researchSignals = [...profileSelections.researchSignals];
  const displayContributorProjects = [...profileSelections.contributorProjects];
  const displayExternalContributions = [...profileSelections.collaborationRepositories];
  const displayCollaborationPullRequests = [...profileSelections.collaborationPullRequests];
  const recentReleases = [...profileSelections.releases];
  const displayOrcidWorks = [...profileSelections.publications];
  const displayWriting = [...profileSelections.writing];
  const longViewRepos = [...profileSelections.longView];

  const portfolioRepos = [
    ...new Map(
      [...selectedRepos, ...recent]
        .filter(Boolean)
        .map((repo) => [String(repo.name || repo.full_name || ''), repo]),
    ).values(),
  ].filter((repo) => String(repo.name || repo.full_name || ''));

  const profileSignals = deriveProfileSignals({
    languageWeights: [...languageBytes.values()],
    repositories: sourceRepos,
    externalContributions,
    contributionDays,
    previousContributionDays,
    researchSignals: allResearchSignals,
    starHistory,
  });

  const domainMotionDna = deriveProfileMotionDNA({
    identity: username,
    signals: profileSignals,
    manifest: domainVisualManifest,
  });

  const focusDomains = Object.entries(domainVisualManifest)
    .filter(([, spec]) => Boolean(spec?.stem))
    .map(([domain]) => domain);
  const focusEnergies = focusDomains.map((domain) =>
    Math.max(0, Math.min(1, Number(domainMotionDna?.[domain]?.energy || 0))),
  );
  const focusMin = focusEnergies.length ? Math.min(...focusEnergies) : 0;
  const focusMax = focusEnergies.length ? Math.max(...focusEnergies) : 1;
  const focusSpan = Math.max(0.08, focusMax - focusMin);
  const domainFocusWeights = Object.freeze(
    Object.fromEntries(
      focusDomains.map((domain, index) => {
        const normalized = Math.max(0, Math.min(1, (focusEnergies[index] - focusMin) / focusSpan));
        return [domain, Number((0.52 + normalized * 0.48).toFixed(4))];
      }),
    ),
  );
  const latestBuildingRepo = sourceRepos[0] || null;
  const latestShippingRelease = recentReleases[0] || null;
  const selectedContributorProjectNames = new Set(
    displayContributorProjects.map((item) => item.repository),
  );
  const latestSelectedContribution =
    recentCollaborationPullRequests.find((item) =>
      selectedContributorProjectNames.has(item.repository),
    ) || null;
  let contributorPortfolioFallback = null;
  for (const item of displayContributorProjects) {
    if (!item.lastPullRequestUrl || !item.lastPullRequestNumber) continue;
    if (
      !contributorPortfolioFallback ||
      (Date.parse(item.lastMergedAt || '') || 0) >
        (Date.parse(contributorPortfolioFallback.lastMergedAt || '') || 0)
    )
      contributorPortfolioFallback = item;
  }
  const latestContribution =
    latestSelectedContribution ||
    (contributorPortfolioFallback
      ? {
          repository: contributorPortfolioFallback.repository,
          number: Number(contributorPortfolioFallback.lastPullRequestNumber || 0),
          title: contributorPortfolioFallback.lastPullRequestTitle || '',
          url: contributorPortfolioFallback.lastPullRequestUrl || '',
          occurredAt: contributorPortfolioFallback.lastMergedAt || '',
          state: 'MERGED',
        }
      : null) ||
    displayCollaborationPullRequests[0] ||
    null;

  const canonicalProfileSite = (() => {
    const raw = String(profileAuthority.blog || '').trim();
    if (!raw) return null;
    const normalized = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw.replace(/^\/+/, '');
    try {
      const parsed = new URL(normalized);
      return Object.freeze({
        url: parsed.toString(),
        host: parsed.hostname.replace(/^www\./, '') || parsed.toString(),
      });
    } catch {
      return null;
    }
  })();

  const currentNow = {
    building: latestBuildingRepo
      ? {
          repository: latestBuildingRepo.name,
          url: latestBuildingRepo.html_url || '',
          pushedAt: latestBuildingRepo.pushed_at || '',
          language: latestBuildingRepo.language || '',
          stars: Number(latestBuildingRepo.stargazers_count || 0),
        }
      : null,
    shipping: latestShippingRelease
      ? {
          repository: latestShippingRelease.repo,
          tag: latestShippingRelease.tag || '',
          name: latestShippingRelease.name || latestShippingRelease.tag || '',
          url: latestShippingRelease.url || '',
          publishedAt: latestShippingRelease.published_at || '',
          prerelease: Boolean(latestShippingRelease.prerelease),
        }
      : null,
    contributing: latestContribution
      ? {
          repository: latestContribution.repository,
          number: Number(latestContribution.number || 0),
          title: latestContribution.title || '',
          url: latestContribution.url || '',
          occurredAt: latestContribution.occurredAt || '',
          state: latestContribution.state || '',
        }
      : null,
    site: canonicalProfileSite,
  };

  const profileData = {
    schemaVersion: PROFILE_DATA_SCHEMA_VERSION,
    snapshotHash,
    identity: profileAuthority,
    now: currentNow,
    visualModel: {
      signals: profileSignals,
      motionDna: Object.fromEntries(
        Object.entries(domainMotionDna).map(([domain, dna]) => [
          domain,
          {
            seed: dna.seed,
            energy: Number(dna.energy.toFixed(6)),
            amplitudeScale: Number(dna.amplitudeScale.toFixed(6)),
            durationScale: Number(dna.durationScale.toFixed(6)),
            composition: dna.composition,
          },
        ]),
      ),
      focus: {
        policy: 'relative-domain-energy-v1',
        weights: domainFocusWeights,
      },
      languageColorAuthority: {
        source: LANGUAGE_COLOR_CATALOG_URL,
        mode: languageColorCatalogMode,
        catalogHash: languageColorCatalogHash,
        colors: Object.fromEntries(allLanguages.map(([name]) => [name, languageColor(name)])),
      },
      selection: {
        policy: 'adaptive-coverage-v1',
        diagnostics: profileSelections.diagnostics,
        systems: selectedRepos.map((repo) => repo.name),
        languages: languages.map(([name]) => name),
        researchSignals: researchSignals.map((signal) => signal.slug),
        recentRepositories: recent.map((repo) => repo.name),
        portfolioRepositories: portfolioRepos.map((repo) => repo.name),
        contributorProjects: displayContributorProjects.map((item) => item.repository),
        collaborationRepositories: displayExternalContributions.map((item) => item.nameWithOwner),
        collaborationPullRequests: displayCollaborationPullRequests.map((item) => [
          item.repository,
          item.number,
        ]),
        releases: recentReleases.map((item) => [item.repo, item.tag]),
        publications: displayOrcidWorks.map(
          (item) => item.putCode || item.doi || item.url || item.title,
        ),
        writing: displayWriting.map((item) => item.url || item.title),
        longView: longViewRepos.map((repo) => repo.name),
      },
    },
    repositories: {
      checked: repos.filter((repo) => !repo.private).length,
      ...supplementalRepositories,
      source: sourceRepos.map((repo, index) => ({
        languageBytes: languageMaps[index],
        name: repo.name,
        fullName: repo.full_name,
        url: repo.html_url,
        description: repo.description || '',
        topics: Array.isArray(repo.topics) ? [...repo.topics].sort() : [],
        language: repo.language || '',
        stars: Number(repo.stargazers_count || 0),
        forks: Number(repo.forks_count || 0),
        subscribers: Number(repo.subscribers_count || 0),
        openIssues: Number(repo.open_issues_count || 0),
        sizeKiB: Number(repo.size || 0),
        defaultBranch: repo.default_branch || '',
        hasIssues: Boolean(repo.has_issues),
        hasDiscussions: Boolean(repo.has_discussions),
        isTemplate: Boolean(repo.is_template),
        createdAt: repo.created_at || '',
        pushedAt: repo.pushed_at || '',
        updatedAt: repo.updated_at || '',
        homepage: repo.homepage || '',
        license: repo.license?.spdx_id || '',
      })),
      archived: repos
        .filter((repo) => !repo.private && !repo.fork && repo.archived && !exclude.has(repo.name.toLowerCase()))
        .map((repo) => ({
          name: repo.name,
          url: repo.html_url,
          description: repo.description || '',
          language: repo.language || '',
          license: repo.license?.spdx_id || '',
          homepage: repo.homepage || '',
          createdAt: repo.created_at || '',
          archived: true,
        })),
      selected: selectedRepos.map((repo) => repo.name),
      recent: recent.map((repo) => repo.name),
      totals,
    },
    contributions: {
      current: {
        from: contributionFrom.toISOString(),
        to: contributionTo.toISOString(),
        summary: contributionSummary,
        days: contributionSnapshot.days,
      },
      previous: {
        from: previousContributionFrom.toISOString(),
        to: previousContributionTo.toISOString(),
        summary: previousContributionSummary,
        days: previousContributionSnapshot.days,
      },
      collaboration: {
        recentSearchTruncated: input.activity.recentSearchTruncated,
        contributorPortfolio: {
          query: contributorSearchQuery,
          searchTotal: contributorSearchTotal,
          indexedMergedPullRequests: contributorSearchItems.length,
          truncated: contributorSearchTotal > contributorSearchItems.length,
          internalNamespaces: [...internalNamespaces].sort(),
          namespacePolicy: 'profile-root-derived-v1',
          namespaceRoot,
          selectionBasis: contributorPortfolioUsesAdoption
            ? 'merged-prs+public-adoption'
            : 'merged-prs-only',
          projects: externalContributorProjects.map((item) => ({
            repository: item.repository,
            owner: item.owner,
            name: item.name,
            url: item.url,
            description: item.description,
            language: item.language,
            stars: item.stars,
            forks: item.forks,
            topics: item.topics,
            archived: item.archived,
            pushedAt: item.pushedAt,
            mergedPullRequests: item.mergedPullRequests,
            firstMergedAt: item.firstMergedAt,
            lastMergedAt: item.lastMergedAt,
            lastPullRequestNumber: item.lastPullRequestNumber,
            lastPullRequestUrl: item.lastPullRequestUrl,
            lastPullRequestTitle: item.lastPullRequestTitle,
            adoptionSignal: item.adoptionSignal,
            impactScore: item.impactScore,
          })),
        },
        repositories: externalContributions.map((item) => ({
          repository: item.nameWithOwner,
          url: item.url,
          language: item.language,
          languageColor: item.languageColor,
          stars: item.stars,
          commits: item.commits,
          pullRequests: item.pullRequests,
          reviews: item.reviews,
          total: item.total,
        })),
        recentPullRequests: recentCollaborationPullRequests,
      },
    },
    languages: allLanguages.map(([name, bytes, percent]) => ({
      name,
      bytes,
      percent: Number(percent.toFixed(6)),
    })),
    researchSignals: allResearchSignals.map((signal) => ({
      slug: signal.slug,
      score: Number(signal.score.toFixed(6)),
      repositoryCount: signal.repoCount,
      stars: signal.stars,
      latest: signal.latest,
      repositories: [...signal.repos].sort(),
      repositoryScores: [...signal.repoScores.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([repository, score]) => ({
          repository,
          score: Number(score.toFixed(6)),
        })),
    })),
    publications: publicWorks,
    publicationSource,
    writing: writingAuthority,
    achievements: githubAchievements,
    releases: allReleases,
    stars: {
      history: starHistory,
    },
    provenance: {
      githubUser: `https://api.github.com/users/${encodeURIComponent(username)}`,
      githubRepositories: `https://api.github.com/users/${encodeURIComponent(username)}/repos`,
      githubOrganizations: `https://api.github.com/users/${encodeURIComponent(username)}/orgs`,
      githubMergedPullRequests:
        'https://api.github.com/search/issues?q=' + encodeURIComponent(contributorSearchQuery),
      githubGraphql: 'https://api.github.com/graphql',
      githubProfileHtml: 'https://github.com/' + encodeURIComponent(username),
      profileWebsite: canonicalProfileWebsite || null,
      writingFeed: writingAuthority.feedUrl || null,
      githubLanguageColors: LANGUAGE_COLOR_CATALOG_URL,
      crossrefWorks: crossrefWorksUrl || null,
      orcidWorks: orcidId
        ? `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`
        : null,
      generatedBy: 'src/cli/update.mjs',
    },
  };

  const stateFields = {
    snapshotHash,
    repositoriesChecked: snapshotRows.length,
    starHistory,
    externalPullRequests365: externalContributions.reduce(
      (sum, item) => sum + item.pullRequests,
      0,
    ),
    contributorProjectCount: externalContributorProjects.length,
    contributorPortfolioCount: displayContributorProjects.length,
    contributorSearchTotal,
    collaborationEvidenceCount: displayCollaborationPullRequests.length,
    generatedAt: new Date().toISOString(),
  };
  const summary = {
    changed: true,
    snapshotHash,
    sourceRepos: totals.repos,
    selectedRepos: selectedRepos.map((repo) => repo.name),
    stars: totals.stars,
    starHistory,
    forks: totals.forks,
    active30: totals.active30,
    contributions365: Number(contributionCalendar.totalContributions || 0),
    contributionActiveDays,
    contributionLongestStreak,
    trajectory: {
      current: contributionSummary,
      previous: previousContributionSummary,
    },
    contributorProjects: displayContributorProjects.map((item) => ({
      repository: item.repository,
      mergedPullRequests: item.mergedPullRequests,
      stars: item.stars,
      forks: item.forks,
      lastMergedAt: item.lastMergedAt,
    })),
    externalContributions: externalContributions.slice(0, 10).map((item) => ({
      repository: item.nameWithOwner,
      commits: item.commits,
      pullRequests: item.pullRequests,
      reviews: item.reviews,
    })),
    collaborationPullRequests: recentCollaborationPullRequests.map((item) => ({
      repository: item.repository,
      number: item.number,
      state: item.state,
      occurredAt: item.occurredAt,
    })),
    releases: recentReleases.map((release) => [release.repo, release.tag]),
    languages,
    researchSignals: researchSignals.map((signal) => ({
      topic: signal.slug,
      repos: signal.repoCount,
      score: Number(signal.score.toFixed(2)),
    })),
  };
  return { profileData, stateFields, summary };
}
