// The source adapter owns GraphQL windows and PR search pagination.
// Namespace-dependent normalization waits for identity, not network startup.
export async function collectGithubActivity(client, username, identityTask) {
  const { graphql, fetchJson, fetchPublicJson } = client;
  const today = new Date();
  const contributionTo = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 23, 59, 59),
  );
  const contributionFrom = new Date(contributionTo);
  contributionFrom.setUTCDate(contributionFrom.getUTCDate() - 364);
  contributionFrom.setUTCHours(0, 0, 0, 0);

  const previousContributionTo = new Date(contributionFrom);
  previousContributionTo.setUTCMilliseconds(-1);
  const previousContributionFrom = new Date(previousContributionTo);
  previousContributionFrom.setUTCDate(previousContributionFrom.getUTCDate() - 364);
  previousContributionFrom.setUTCHours(0, 0, 0, 0);

  const contributionTask = graphql(
    `
  query ContributionRhythm(
    $login: String!,
    $from: DateTime!,
    $to: DateTime!,
    $previousFrom: DateTime!,
    $previousTo: DateTime!
  ) {
    user(login: $login) {
      pinnedItems(first: 6) {
        nodes {
          __typename
          ... on Repository {
            nameWithOwner
            name
            url
            description
            isFork
            isArchived
            stargazerCount
            forkCount
            primaryLanguage { name }
            licenseInfo { spdxId }
          }
        }
      }
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              contributionCount
              date
              weekday
            }
          }
        }
        commitContributionsByRepository(maxRepositories: 100) {
          repository {
            nameWithOwner
            url
            isPrivate
            stargazerCount
            owner { login }
            primaryLanguage { name color }
          }
          contributions { totalCount }
        }
        pullRequestContributionsByRepository(maxRepositories: 100) {
          repository {
            nameWithOwner
            url
            isPrivate
            stargazerCount
            owner { login }
            primaryLanguage { name color }
          }
          contributions { totalCount }
        }
        pullRequestReviewContributionsByRepository(maxRepositories: 100) {
          repository {
            nameWithOwner
            url
            isPrivate
            stargazerCount
            owner { login }
            primaryLanguage { name color }
          }
          contributions { totalCount }
        }
      }
      previousContributions: contributionsCollection(from: $previousFrom, to: $previousTo) {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              contributionCount
              date
              weekday
            }
          }
        }
      }
    }
  }
`,
    {
      login: username,
      from: contributionFrom.toISOString(),
      to: contributionTo.toISOString(),
      previousFrom: previousContributionFrom.toISOString(),
      previousTo: previousContributionTo.toISOString(),
    },
  );

  const collaborationSearchQuery = [
    'author:' + username,
    'is:pr',
    '-user:' + username,
    'created:>=' + contributionFrom.toISOString().slice(0, 10),
  ].join(' ');

  const contributorSearchQuery = ['author:' + username, 'is:pr', 'is:merged', '-user:' + username].join(' ');

  // Public cross-repository search must not inherit a repository-scoped Actions token.
  // Use the same paced client for both public searches, including all indexed pages.
  async function searchPullRequests(query) {
    const url = (page) => 'https://api.github.com/search/issues?q=' +
      encodeURIComponent(query) + '&sort=updated&order=desc&per_page=100&page=' + page;
    const getPage = async (page) => {
      const result = await fetchPublicJson(url(page), { Accept: 'application/vnd.github+json' });
      if (result.incomplete_results) throw new Error('Incomplete public PR search: ' + query);
      return result;
    };
    const first = await getPage(1);
    const total = first.total_count;
    const pages = Math.ceil(Math.min(total, 1000) / 100);
    const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) },
      (_, index) => getPage(index + 2)));
    return { total, items: [first, ...rest].flatMap((v) => v.items) };
  }
  const collaborationTask = searchPullRequests(collaborationSearchQuery);
  const contributorTask = searchPullRequests(contributorSearchQuery).then(({ total, items }) =>
    ({ contributorSearchTotal: total, contributorSearchItems: items }));

  const [
    { isInternalNamespace },
    contributionData,
    publicPullRequestSearch,
    { contributorSearchTotal, contributorSearchItems },
  ] = await Promise.all([identityTask, contributionTask, collaborationTask, contributorTask]);

  // GitHub profile pins are an ordered, user-curated relationship, not a ranking.
  const pinnedRepositories = contributionData.user.pinnedItems.nodes
    .filter((item) => item?.__typename === 'Repository')
    .map((item) => ({
      nameWithOwner: item.nameWithOwner,
      name: item.name,
      url: item.url,
      description: item.description || '',
      isFork: item.isFork,
      archived: item.isArchived,
      stars: item.stargazerCount,
      forks: item.forkCount,
      language: item.primaryLanguage?.name || '',
      license: item.licenseInfo?.spdxId || '',
    }));

  const contributionCalendar = contributionData.user?.contributionsCollection
    ?.contributionCalendar || {
    totalContributions: 0,
    weeks: [],
  };

  const contributionDays = (contributionCalendar.weeks || [])
    .flatMap((week) => week.contributionDays || [])
    .map((day) => ({
      date: day.date,
      count: Number(day.contributionCount || 0),
      weekday: Number(day.weekday || 0),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const contributionSnapshot = {
    total: Number(contributionCalendar.totalContributions || 0),
    days: contributionDays.map((day) => [day.date, day.count]),
  };

  const previousContributionCalendar = contributionData.user?.previousContributions
    ?.contributionCalendar || {
    totalContributions: 0,
    weeks: [],
  };

  const previousContributionDays = (previousContributionCalendar.weeks || [])
    .flatMap((week) => week.contributionDays || [])
    .map((day) => ({
      date: day.date,
      count: Number(day.contributionCount || 0),
      weekday: Number(day.weekday || 0),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const previousContributionSnapshot = {
    total: Number(previousContributionCalendar.totalContributions || 0),
    days: previousContributionDays.map((day) => [day.date, day.count]),
  };

  const contributionCollection = contributionData.user?.contributionsCollection || {};
  const externalContributionMap = new Map();

  const addExternalContribution = (items, field) => {
    for (const item of items || []) {
      const repository = item?.repository;
      if (!repository || repository.isPrivate) continue;
      if (isInternalNamespace(repository.owner?.login)) continue;

      const key = repository.nameWithOwner;
      if (!key) continue;

      const current = externalContributionMap.get(key) || {
        nameWithOwner: key,
        url: repository.url || '',
        language: repository.primaryLanguage?.name || '',
        languageColor: repository.primaryLanguage?.color || '',
        stars: Number(repository.stargazerCount || 0),
        commits: 0,
        pullRequests: 0,
        reviews: 0,
      };

      current[field] += Number(item.contributions?.totalCount || 0);
      externalContributionMap.set(key, current);
    }
  };

  addExternalContribution(contributionCollection.commitContributionsByRepository, 'commits');
  addExternalContribution(
    contributionCollection.pullRequestContributionsByRepository,
    'pullRequests',
  );
  addExternalContribution(
    contributionCollection.pullRequestReviewContributionsByRepository,
    'reviews',
  );

  const externalContributions = [...externalContributionMap.values()]
    .map((item) => ({ ...item, total: item.commits + item.pullRequests + item.reviews }))
    .filter((item) => item.total > 0)
    .sort(
      (a, b) =>
        b.total - a.total ||
        b.pullRequests - a.pullRequests ||
        b.reviews - a.reviews ||
        b.stars - a.stars ||
        a.nameWithOwner.localeCompare(b.nameWithOwner),
    );

  const externalContributionSnapshot = externalContributions.map((item) => [
    item.nameWithOwner,
    item.commits,
    item.pullRequests,
    item.reviews,
    item.stars,
  ]);

  const recentCollaborationPullRequests = (publicPullRequestSearch.items || [])
    .map((item) => {
      const repositoryMatch = String(item.repository_url || '').match(/\/repos\/([^/]+)\/([^/]+)$/);
      if (!repositoryMatch || !item.pull_request) return null;

      const owner = decodeURIComponent(repositoryMatch[1]);
      const name = decodeURIComponent(repositoryMatch[2]);
      const repository = owner + '/' + name;
      const mergedAt = item.pull_request?.merged_at || '';

      return {
        occurredAt: item.updated_at || item.created_at || '',
        createdAt: item.created_at || '',
        url: item.html_url || '',
        title: item.title || '',
        number: Number(item.number || 0),
        state: mergedAt ? 'MERGED' : String(item.state || '').toUpperCase(),
        mergedAt,
        closedAt: item.closed_at || '',
        repository,
        repositoryUrl: 'https://github.com/' + repository,
        owner,
      };
    })
    .filter(
      (item) =>
        item && item.url && item.repository && item.number && !isInternalNamespace(item.owner),
    )
    .sort((a, b) => new Date(b.occurredAt || 0) - new Date(a.occurredAt || 0));

  const collaborationPullRequestSnapshot = recentCollaborationPullRequests.map((item) => [
    item.repository,
    item.number,
    item.occurredAt,
    item.state,
    item.mergedAt,
    item.closedAt,
    item.title,
  ]);

  const contributorProjectMap = new Map();
  for (const item of contributorSearchItems) {
    const repositoryMatch = String(item?.repository_url || '').match(/\/repos\/([^/]+)\/([^/]+)$/);
    const mergedAt = String(item?.pull_request?.merged_at || '');
    if (!repositoryMatch || !mergedAt) continue;

    const owner = decodeURIComponent(repositoryMatch[1]);
    const name = decodeURIComponent(repositoryMatch[2]);
    if (isInternalNamespace(owner)) continue;

    const repository = owner + '/' + name;
    const current = contributorProjectMap.get(repository) || {
      repository,
      owner,
      name,
      url: 'https://github.com/' + repository,
      apiUrl: 'https://api.github.com/repos/' + repository,
      mergedPullRequests: 0,
      firstMergedAt: mergedAt,
      lastMergedAt: mergedAt,
      lastPullRequestNumber: 0,
      lastPullRequestUrl: '',
      lastPullRequestTitle: '',
    };

    current.mergedPullRequests += 1;
    if (mergedAt < current.firstMergedAt) current.firstMergedAt = mergedAt;
    if (mergedAt >= current.lastMergedAt) {
      current.lastMergedAt = mergedAt;
      current.lastPullRequestNumber = Number(item?.number || 0);
      current.lastPullRequestUrl = String(item?.html_url || '');
      current.lastPullRequestTitle = String(item?.title || '');
    }
    contributorProjectMap.set(repository, current);
  }

  const externalContributorProjects = (
    await Promise.all(
      [...contributorProjectMap.values()]
        .sort((a, b) => a.repository.localeCompare(b.repository))
        .map(async (item) => {
          const repository = await fetchJson(item.apiUrl, { allowNotFound: true });
          if (!repository || repository.private) return null;

          const stars = Number(repository?.stargazers_count || 0);
          const forks = Number(repository?.forks_count || 0);
          const adoptionSignal = stars + forks;
          const lastMergedMs = Date.parse(item.lastMergedAt || '') || 0;
          const ageDays = Math.max(0, (Date.now() - lastMergedMs) / 86400000);
          const contributorRecency = Math.exp((-Math.log(2) * ageDays) / 365);
          const adoptionMagnitude = Math.log2(adoptionSignal + 1);
          const impactScore =
            adoptionMagnitude *
            adoptionMagnitude *
            (1 + Math.log2(item.mergedPullRequests + 1)) *
            (0.7 + 0.3 * contributorRecency);

          return {
            repository: item.repository,
            owner: item.owner,
            name: item.name,
            url: repository?.html_url || item.url,
            description: String(repository?.description || ''),
            language: String(repository?.language || ''),
            stars,
            forks,
            topics: Array.isArray(repository?.topics) ? [...repository.topics].sort() : [],
            archived: Boolean(repository?.archived),
            pushedAt: String(repository?.pushed_at || ''),
            mergedPullRequests: item.mergedPullRequests,
            firstMergedAt: item.firstMergedAt,
            lastMergedAt: item.lastMergedAt,
            lastPullRequestNumber: item.lastPullRequestNumber,
            lastPullRequestUrl: item.lastPullRequestUrl,
            lastPullRequestTitle: item.lastPullRequestTitle,
            adoptionSignal,
            impactScore: Number(impactScore.toFixed(6)),
          };
        }),
    )
  )
    .filter(Boolean)
    .sort(
      (a, b) =>
        b.impactScore - a.impactScore ||
        b.stars - a.stars ||
        b.mergedPullRequests - a.mergedPullRequests ||
        a.repository.localeCompare(b.repository),
    );

  const contributorPortfolioUsesAdoption = externalContributorProjects.some(
    (item) => item.adoptionSignal > 0,
  );

  const contributorPortfolioCandidates = externalContributorProjects
    .filter((item) => !contributorPortfolioUsesAdoption || item.adoptionSignal > 0)
    .map((item) => ({
      ...item,
      selectionScore: contributorPortfolioUsesAdoption
        ? item.impactScore
        : Math.log2(item.mergedPullRequests + 1),
    }));

  const contributorProjectSnapshot = externalContributorProjects.map((item) => [
    item.repository,
    item.mergedPullRequests,
    item.firstMergedAt,
    item.lastMergedAt,
    item.stars,
    item.forks,
    item.impactScore,
  ]);

  return {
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
    recentSearchTruncated: publicPullRequestSearch.total > publicPullRequestSearch.items.length,
    collaborationPullRequestSnapshot,
    contributorSearchQuery,
    contributorSearchTotal,
    contributorSearchItems,
    externalContributorProjects,
    contributorPortfolioUsesAdoption,
    contributorPortfolioCandidates,
    contributorProjectSnapshot,
  };
}
