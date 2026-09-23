import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { DETAIL_VISUAL_MANIFEST as detailVisualManifest, DOMAIN_VISUAL_MANIFEST as domainVisualManifest, PROFILE_ART_DIRECTION, PROFILE_COSMIC_DENSITY, PROFILE_CROSS_DEVICE_PARITY, PROFILE_MOTION_CHOREOGRAPHY, PROFILE_PERCEPTUAL_MOTION, PROFILE_RENDER_CONTRACT } from './profile-visual-contracts.mjs';
import { PROFILE_DATA_SCHEMA_VERSION, PROFILE_DESKTOP_SURFACE_STEMS as desktopSurfaceStems, PROFILE_DISCLOSURE_BY_LOCALE, PROFILE_MARKER_ORDER as markerOrder, PROFILE_MOBILE_SURFACE_STEMS as mobileSurfaceStems, PROFILE_NAVIGATION_MARKER, PROFILE_TONAL_SEPARATOR_STEMS as tonalSeparatorStems, PROFILE_VIEW_CAPACITY } from './profile-composition-contracts.mjs';
import { logRatio, quantizeUnit } from './profile-scale-contracts.mjs';
import { deriveProfileMotionDNA, deriveProfileSignals } from './profile-motion-dna.mjs';
import { createProfileSourceClient } from './profile-source-client.mjs';
import { deriveProfileSelections } from './profile-selection-policy.mjs';
import { deriveRepositoryFamilies } from './profile-taxonomy.mjs';
import { discoverSyndicationFeed, parseSyndicationFeed } from './profile-writing-source.mjs';

const ROOT = new URL('../', import.meta.url);
const README = new URL('../README.md', import.meta.url);
const README_ZH = new URL('../README.zh-CN.md', import.meta.url);
const ASSETS = new URL('../assets/', import.meta.url);
const STATE = new URL('../.profile-state.json', import.meta.url);
const DATA = new URL('../profile-data.json', import.meta.url);
const STATE_SCHEMA_VERSION = PROFILE_RENDER_CONTRACT;

const username = process.env.PROFILE_USERNAME || process.env.GITHUB_REPOSITORY_OWNER || '';
if (!username) throw new Error('PROFILE_USERNAME or GITHUB_REPOSITORY_OWNER is required.');
const token = process.env.GITHUB_TOKEN || '';
const forceRefresh = /^(1|true|yes)$/i.test(process.env.FORCE_PROFILE_REFRESH || '');

const {
  fetchJson,
  fetchPublicJson,
  fetchPublicText,
  graphql,
  fetchRepositoryIndex
} = createProfileSourceClient({ username, token });

const titleCaseTopic = (slug) => String(slug || '')
  .split(/[-_]+/)
  .filter(Boolean)
  .map(word => /^[a-z]{1,3}$/.test(word)
    ? word.toUpperCase()
    : word.charAt(0).toUpperCase() + word.slice(1))
  .join(' ');

const xml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

let previousProfileData = {};
try {
  previousProfileData = JSON.parse(await fs.readFile(DATA, 'utf8'));
} catch {
  previousProfileData = {};
}

const LANGUAGE_COLOR_CATALOG_URL =
  'https://raw.githubusercontent.com/ozh/github-colors/master/colors.json';

const [githubProfile, githubSocialAccounts, liveLanguageColorCatalog, githubOrganizations] = await Promise.all([
  fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}`),
  fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}/social_accounts`),
  fetchPublicJson(LANGUAGE_COLOR_CATALOG_URL).catch(() => null),
  fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}/orgs?per_page=100`)
]);

const namespaceRoot = username.toLowerCase();
const internalNamespaces = new Set([
  namespaceRoot,
  ...(Array.isArray(githubOrganizations) ? githubOrganizations : [])
    .map(item => String(item?.login || '').trim().toLowerCase())
    .filter(Boolean)
]);
const isInternalNamespace = value => {
  const candidate = String(value || '').trim().toLowerCase();
  return Boolean(candidate) && (
    internalNamespaces.has(candidate) ||
    candidate.startsWith(namespaceRoot + '-') ||
    candidate.startsWith(namespaceRoot + '_') ||
    candidate.startsWith(namespaceRoot + '.')
  );
};

const previousLanguageColorAuthority =
  previousProfileData.visualModel?.languageColorAuthority || {};
const previousLanguageColors =
  previousLanguageColorAuthority.colors &&
  typeof previousLanguageColorAuthority.colors === 'object'
    ? previousLanguageColorAuthority.colors
    : {};
const languageColorCatalog =
  liveLanguageColorCatalog && typeof liveLanguageColorCatalog === 'object'
    ? liveLanguageColorCatalog
    : Object.fromEntries(
        Object.entries(previousLanguageColors).map(([name, color]) => [name, { color }])
      );
const languageColorCatalogMode =
  liveLanguageColorCatalog && typeof liveLanguageColorCatalog === 'object'
    ? 'live'
    : Object.keys(previousLanguageColors).length
      ? 'stale-fallback'
      : 'deterministic-fallback';
const languageColorCatalogHash =
  liveLanguageColorCatalog && typeof liveLanguageColorCatalog === 'object'
    ? crypto.createHash('sha256').update(JSON.stringify(liveLanguageColorCatalog)).digest('hex')
    : String(previousLanguageColorAuthority.catalogHash || '');

const extractOrcidId = value =>
  String(value || '')
    .match(/(?:orcid\.org\/)?(\d{4}-\d{4}-\d{4}-[\dX]{4})/i)?.[1]
    ?.toUpperCase() || '';

const orcidId = [
  process.env.PROFILE_ORCID,
  ...(Array.isArray(githubSocialAccounts)
    ? githubSocialAccounts.map(item => item?.url)
    : []),
  githubProfile.blog,
  previousProfileData.identity?.orcid?.id,
  previousProfileData.identity?.orcid?.url
].map(extractOrcidId).find(Boolean) || '';

const orcidWorksPayload = orcidId
  ? await fetchPublicJson(
      `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`,
      { Accept: 'application/json' }
    ).catch(() => null)
  : { group: [] };

const profileAuthority = {
  login: githubProfile.login || username,
  name: githubProfile.name || githubProfile.login || username,
  bio: githubProfile.bio || '',
  blog: githubProfile.blog || '',
  location: githubProfile.location || '',
  company: githubProfile.company || '',
  hireable: Boolean(githubProfile.hireable),
  avatarUrl: githubProfile.avatar_url || '',
  profileUrl: githubProfile.html_url || `https://github.com/${username}`,
  followers: Number(githubProfile.followers || 0),
  following: Number(githubProfile.following || 0),
  publicRepos: Number(githubProfile.public_repos || 0),
  createdAt: githubProfile.created_at || '',
  updatedAt: githubProfile.updated_at || '',
  social: (Array.isArray(githubSocialAccounts) ? githubSocialAccounts : [])
    .map(item => ({
      provider: String(item.provider || 'generic'),
      url: String(item.url || '')
    }))
    .filter(item => item.url)
    .sort((a, b) => a.provider.localeCompare(b.provider) || a.url.localeCompare(b.url)),
  orcid: orcidId ? {
    id: orcidId,
    url: `https://orcid.org/${orcidId}`
  } : null
};

const canonicalProfileWebsite = (() => {
  const raw = String(profileAuthority.blog || '').trim();
  if (!raw) return '';
  const candidate = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw.replace(/^\/+/, '');
  try {
    return new URL(candidate).toString();
  } catch {
    return '';
  }
})();

const previousWritingAuthority =
  previousProfileData.writing && typeof previousProfileData.writing === 'object'
    ? previousProfileData.writing
    : { siteUrl: canonicalProfileWebsite, feedUrl: '', feedType: '', items: [] };

let writingAuthority = {
  siteUrl: canonicalProfileWebsite,
  feedUrl: '',
  feedType: '',
  items: []
};

if (canonicalProfileWebsite) {
  const siteHtml = await fetchPublicText(canonicalProfileWebsite).catch(() => null);
  if (siteHtml === null) {
    writingAuthority = previousWritingAuthority;
  } else {
    const discoveredFeed = discoverSyndicationFeed(siteHtml, canonicalProfileWebsite);
    if (discoveredFeed) {
      const feedText = await fetchPublicText(discoveredFeed.url, {
        Accept: 'application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8'
      }).catch(() => null);

      if (feedText === null) {
        writingAuthority =
          String(previousWritingAuthority.feedUrl || '') === discoveredFeed.url
            ? previousWritingAuthority
            : writingAuthority;
      } else {
        writingAuthority = {
          siteUrl: canonicalProfileWebsite,
          feedUrl: discoveredFeed.url,
          feedType: discoveredFeed.type,
          items: [...parseSyndicationFeed(feedText, discoveredFeed.url)]
        };
      }
    }
  }
}

const writingItems = Array.isArray(writingAuthority.items)
  ? writingAuthority.items
      .map(item => ({
        title: String(item?.title || '').trim(),
        url: String(item?.url || '').trim(),
        publishedAt: String(item?.publishedAt || '').trim()
      }))
      .filter(item => item.title && /^https?:\/\//.test(item.url))
      .sort((a, b) =>
        (Date.parse(b.publishedAt || '') || 0) -
          (Date.parse(a.publishedAt || '') || 0) ||
        a.title.localeCompare(b.title)
      )
  : [];

writingAuthority = {
  siteUrl: canonicalProfileWebsite,
  feedUrl: String(writingAuthority.feedUrl || ''),
  feedType: String(writingAuthority.feedType || ''),
  items: writingItems
};

const githubProfileHtml = await fetchPublicText(
  'https://github.com/' + encodeURIComponent(username)
).catch(() => '');



const githubAchievements = (() => {
  const normalizePrevious = items => (Array.isArray(items) ? items : [])
    .map(item => {
      const slug = String(item?.slug || '').trim();
      const imageUrl = String(item?.imageUrl || '').trim();
      if (!slug || !/^https:\/\/github\.githubassets\.com\//.test(imageUrl)) return null;
      const name = String(item?.name || '').trim() || titleCaseTopic(slug);
      return {
        slug,
        name,
        multiplier: Math.max(1, Number(item?.multiplier || 1)),
        imageUrl,
        imageAlt: String(item?.imageAlt || '').trim() || ('Achievement: ' + name),
        url: 'https://github.com/' + encodeURIComponent(username) +
          '?achievement=' + encodeURIComponent(slug) + '&tab=achievements'
      };
    })
    .filter(Boolean);

  if (!githubProfileHtml) {
    return normalizePrevious(previousProfileData.achievements);
  }

  const imageBySlug = new Map();
  for (const imageMatch of githubProfileHtml.matchAll(/<img\b[^>]*>/gi)) {
    const imageTag = imageMatch[0];
    const detailMatch = imageTag.match(
      /\bdata-hovercard-url="\/users\/[^"]+\/achievements\/([^/"]+)\/detail[^"]*"/i
    );
    if (!detailMatch) continue;

    const slug = decodeURIComponent(String(detailMatch[1] || '')).trim();
    const srcMatch = imageTag.match(/\bsrc="([^"]+)"/i);
    if (!slug || !srcMatch) continue;

    const imageUrl = String(srcMatch[1] || '').replaceAll('&amp;', '&');
    if (!/^https:\/\/github\.githubassets\.com\//.test(imageUrl)) continue;

    const altMatch = imageTag.match(/\balt="([^"]+)"/i);
    imageBySlug.set(slug, {
      imageUrl,
      imageAlt: String(altMatch?.[1] || '').trim()
    });
  }

  const found = [];
  const seen = new Set();
  const pattern = /href="[^"]*\?achievement=([^"&]+)(?:&amp;|&)tab=achievements"[^>]*>/g;
  let match;
  while ((match = pattern.exec(githubProfileHtml))) {
    const slug = decodeURIComponent(String(match[1] || '')).trim();
    if (!slug || seen.has(slug)) continue;

    const anchorEnd = githubProfileHtml.indexOf('</a>', match.index);
    const anchorHtml = anchorEnd >= 0
      ? githubProfileHtml.slice(match.index, anchorEnd + 4)
      : '';
    const multiplierMatch = anchorHtml.match(/>\s*[x×](\d+)\s*</i);
    const multiplier = multiplierMatch ? Number(multiplierMatch[1]) : 1;
    const image = imageBySlug.get(slug);
    if (!image?.imageUrl) continue;

    const fallbackName = titleCaseTopic(slug);
    const imageAlt = image.imageAlt || ('Achievement: ' + fallbackName);
    const name = imageAlt.replace(/^Achievement:\s*/i, '').trim() || fallbackName;

    seen.add(slug);
    found.push({
      slug,
      name,
      multiplier,
      imageUrl: image.imageUrl,
      imageAlt,
      url: 'https://github.com/' + encodeURIComponent(username) +
        '?achievement=' + encodeURIComponent(slug) + '&tab=achievements'
    });
  }

  return found.sort((a, b) => a.name.localeCompare(b.name));
})();
const liveOrcidWorks = (Array.isArray(orcidWorksPayload?.group) ? orcidWorksPayload.group : [])
  .map(group => (Array.isArray(group?.['work-summary']) ? group['work-summary'][0] : null))
  .filter(Boolean)
  .map(work => {
    const publicationDate = work?.['publication-date'] || {};
    const year = publicationDate?.year?.value || '';
    const month = publicationDate?.month?.value || '';
    const day = publicationDate?.day?.value || '';
    const date = [year, month, day].filter(Boolean).join('-');
    const externalIds = Array.isArray(work?.['external-ids']?.['external-id'])
      ? work['external-ids']['external-id']
      : [];
    const doi = externalIds.find(item =>
      String(item?.['external-id-type'] || '').toLowerCase() === 'doi'
    );
    const externalUrl = doi?.['external-id-url']?.value ||
      work?.url?.value ||
      (doi?.['external-id-value']
        ? `https://doi.org/${doi['external-id-value']}`
        : '');

    return {
      title: work?.title?.title?.value || '',
      subtitle: work?.title?.subtitle?.value || '',
      journal: work?.['journal-title']?.value || '',
      type: work?.type || '',
      date,
      year: year ? Number(year) : null,
      url: externalUrl,
      doi: doi?.['external-id-value'] || ''
    };
  })
  .filter(work => work.title)
  .sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) ||
    a.title.localeCompare(b.title)
  );

const orcidWorks = orcidWorksPayload === null
  ? (Array.isArray(previousProfileData.publications)
      ? previousProfileData.publications
      : [])
  : liveOrcidWorks;

const today = new Date();
const contributionTo = new Date(Date.UTC(
  today.getUTCFullYear(),
  today.getUTCMonth(),
  today.getUTCDate(),
  23, 59, 59
));
const contributionFrom = new Date(contributionTo);
contributionFrom.setUTCDate(contributionFrom.getUTCDate() - 364);
contributionFrom.setUTCHours(0, 0, 0, 0);

const previousContributionTo = new Date(contributionFrom);
previousContributionTo.setUTCMilliseconds(-1);
const previousContributionFrom = new Date(previousContributionTo);
previousContributionFrom.setUTCDate(previousContributionFrom.getUTCDate() - 364);
previousContributionFrom.setUTCHours(0, 0, 0, 0);

const contributionData = await graphql(`
  query ContributionRhythm(
    $login: String!,
    $from: DateTime!,
    $to: DateTime!,
    $previousFrom: DateTime!,
    $previousTo: DateTime!
  ) {
    user(login: $login) {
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
`, {
  login: username,
  from: contributionFrom.toISOString(),
  to: contributionTo.toISOString(),
  previousFrom: previousContributionFrom.toISOString(),
  previousTo: previousContributionTo.toISOString()
});

const contributionCalendar =
  contributionData.user?.contributionsCollection?.contributionCalendar || {
    totalContributions: 0,
    weeks: []
  };

const contributionDays = (contributionCalendar.weeks || [])
  .flatMap(week => week.contributionDays || [])
  .map(day => ({
    date: day.date,
    count: Number(day.contributionCount || 0),
    weekday: Number(day.weekday || 0)
  }))
  .sort((a, b) => a.date.localeCompare(b.date));

const contributionSnapshot = {
  total: Number(contributionCalendar.totalContributions || 0),
  days: contributionDays.map(day => [day.date, day.count])
};

const previousContributionCalendar =
  contributionData.user?.previousContributions?.contributionCalendar || {
    totalContributions: 0,
    weeks: []
  };

const previousContributionDays = (previousContributionCalendar.weeks || [])
  .flatMap(week => week.contributionDays || [])
  .map(day => ({
    date: day.date,
    count: Number(day.contributionCount || 0),
    weekday: Number(day.weekday || 0)
  }))
  .sort((a, b) => a.date.localeCompare(b.date));

const previousContributionSnapshot = {
  total: Number(previousContributionCalendar.totalContributions || 0),
  days: previousContributionDays.map(day => [day.date, day.count])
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
      reviews: 0
    };

    current[field] += Number(item.contributions?.totalCount || 0);
    externalContributionMap.set(key, current);
  }
};

addExternalContribution(contributionCollection.commitContributionsByRepository, 'commits');
addExternalContribution(contributionCollection.pullRequestContributionsByRepository, 'pullRequests');
addExternalContribution(contributionCollection.pullRequestReviewContributionsByRepository, 'reviews');

const externalContributions = [...externalContributionMap.values()]
  .map(item => ({ ...item, total: item.commits + item.pullRequests + item.reviews }))
  .filter(item => item.total > 0)
  .sort((a, b) =>
    b.total - a.total ||
    b.pullRequests - a.pullRequests ||
    b.reviews - a.reviews ||
    b.stars - a.stars ||
    a.nameWithOwner.localeCompare(b.nameWithOwner)
  );

const externalContributionSnapshot = externalContributions.map(item => [
  item.nameWithOwner,
  item.commits,
  item.pullRequests,
  item.reviews,
  item.stars
]);

const collaborationSearchQuery = [
  'author:' + username,
  'is:pr',
  'created:>=' + contributionFrom.toISOString().slice(0, 10)
].join(' ');

const publicPullRequestSearch = await fetchJson(
  'https://api.github.com/search/issues?q=' +
    encodeURIComponent(collaborationSearchQuery) +
    '&sort=updated&order=desc&per_page=100',
  { Accept: 'application/vnd.github+json' }
).catch(() => ({ items: [] }));

const recentCollaborationPullRequests = (publicPullRequestSearch.items || [])
  .map(item => {
    const repositoryMatch = String(item.repository_url || '')
      .match(/\/repos\/([^/]+)\/([^/]+)$/);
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
      repository,
      repositoryUrl: 'https://github.com/' + repository,
      owner
    };
  })
  .filter(item =>
    item &&
    item.url &&
    item.repository &&
    item.number &&
    !isInternalNamespace(item.owner)
  )
  .sort((a, b) => new Date(b.occurredAt || 0) - new Date(a.occurredAt || 0));

const collaborationPullRequestSnapshot = recentCollaborationPullRequests.map(item => [
  item.repository,
  item.number,
  item.occurredAt,
  item.state,
  item.mergedAt,
  item.title
]);


const contributorSearchQuery = [
  'author:' + username,
  'is:pr',
  'is:merged'
].join(' ');

const contributorSearchPageUrl = page =>
  'https://api.github.com/search/issues?q=' +
  encodeURIComponent(contributorSearchQuery) +
  '&sort=updated&order=desc&per_page=100&page=' + page;

const firstContributorSearchPage = await fetchJson(
  contributorSearchPageUrl(1),
  { Accept: 'application/vnd.github+json' }
);
const contributorSearchTotal = Number(firstContributorSearchPage?.total_count || 0);
const contributorSearchTarget = Math.min(contributorSearchTotal, 1000);
const contributorSearchPageCount = Math.min(10, Math.max(1, Math.ceil(contributorSearchTarget / 100)));
const remainingContributorSearchPages = contributorSearchPageCount > 1
  ? await Promise.all(
      Array.from({ length: contributorSearchPageCount - 1 }, (_, index) =>
        fetchJson(
          contributorSearchPageUrl(index + 2),
          { Accept: 'application/vnd.github+json' }
        )
      )
    )
  : [];
const contributorSearchItems = [
  ...(Array.isArray(firstContributorSearchPage?.items) ? firstContributorSearchPage.items : []),
  ...remainingContributorSearchPages.flatMap(payload =>
    Array.isArray(payload?.items) ? payload.items : []
  ),
].slice(0, contributorSearchTarget);

const contributorProjectMap = new Map();
for (const item of contributorSearchItems) {
  const repositoryMatch = String(item?.repository_url || '')
    .match(/\/repos\/([^/]+)\/([^/]+)$/);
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
    lastPullRequestTitle: ''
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

const externalContributorProjects = (await Promise.all(
  [...contributorProjectMap.values()]
    .sort((a, b) => a.repository.localeCompare(b.repository))
    .map(async item => {
      const repository = await fetchJson(item.apiUrl);
      if (repository?.private) return null;

      const stars = Number(repository?.stargazers_count || 0);
      const forks = Number(repository?.forks_count || 0);
      const adoptionSignal = stars + forks;
      const lastMergedMs = Date.parse(item.lastMergedAt || '') || 0;
      const ageDays = Math.max(0, (Date.now() - lastMergedMs) / 86400000);
      const contributorRecency = Math.exp(-Math.log(2) * ageDays / 365);
      const adoptionMagnitude = Math.log2(adoptionSignal + 1);
      const impactScore =
        adoptionMagnitude * adoptionMagnitude *
        (1 + Math.log2(item.mergedPullRequests + 1)) *
        (.7 + .3 * contributorRecency);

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
        impactScore: Number(impactScore.toFixed(6))
      };
    })
))
  .filter(Boolean)
  .sort((a, b) =>
    b.impactScore - a.impactScore ||
    b.stars - a.stars ||
    b.mergedPullRequests - a.mergedPullRequests ||
    a.repository.localeCompare(b.repository)
  );

const contributorPortfolioUsesAdoption =
  externalContributorProjects.some(item => item.adoptionSignal > 0);

const contributorPortfolioCandidates = externalContributorProjects
  .filter(item => !contributorPortfolioUsesAdoption || item.adoptionSignal > 0)
  .map(item => ({
    ...item,
    selectionScore: contributorPortfolioUsesAdoption
      ? item.impactScore
      : Math.log2(item.mergedPullRequests + 1)
  }));

const contributorProjectSnapshot = externalContributorProjects.map(item => [
  item.repository,
  item.mergedPullRequests,
  item.firstMergedAt,
  item.lastMergedAt,
  item.stars,
  item.forks,
  item.impactScore
]);

const repos = await fetchRepositoryIndex();
const exclude = new Set([username, `${username}.github.io`]);

const snapshotRows = repos
  .filter(repo => !repo.private && !exclude.has(repo.name))
  .map(repo => ({
    name: repo.name,
    full_name: repo.full_name,
    fork: Boolean(repo.fork),
    archived: Boolean(repo.archived),
    visibility: repo.visibility || (repo.private ? 'private' : 'public'),
    description: repo.description || '',
    topics: [...(repo.topics || [])].sort(),
    language: repo.language || '',
    stars: Number(repo.stargazers_count || 0),
    forks: Number(repo.forks_count || 0),
    created_at: repo.created_at || '',
    pushed_at: repo.pushed_at || '',
    updated_at: repo.updated_at || ''
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const sourceSnapshotRows = snapshotRows
  .filter(repo => !repo.fork && !repo.archived)
  .sort((a, b) =>
    new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0) ||
    a.name.localeCompare(b.name)
  );

const releaseLists = await Promise.all(
  sourceSnapshotRows.map(repo =>
    fetchJson(
      `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/releases?per_page=3`
    ).then(items => items
      .filter(release => !release.draft)
      .map(release => ({
        repo: repo.name,
        tag: release.tag_name || '',
        name: release.name || release.tag_name || 'Release',
        url: release.html_url || '',
        published_at: release.published_at || release.created_at || '',
        prerelease: Boolean(release.prerelease)
      }))
    )
  )
);

const releaseSnapshot = releaseLists
  .flat()
  .sort((a, b) =>
    new Date(b.published_at || 0) - new Date(a.published_at || 0) ||
    a.repo.localeCompare(b.repo) ||
    a.tag.localeCompare(b.tag)
  );

const allReleases = releaseSnapshot;

const snapshotJson = JSON.stringify({
  profile: profileAuthority,
  publications: orcidWorks,
  writing: writingAuthority,
  repositories: snapshotRows,
  contributions: contributionSnapshot,
  previousContributions: previousContributionSnapshot,
  externalContributions: externalContributionSnapshot,
  contributorProjects: contributorProjectSnapshot,
  contributorInternalNamespaces: [...internalNamespaces].sort(),
  contributorSearchTotal,
  collaborationPullRequests: collaborationPullRequestSnapshot,
  releases: releaseSnapshot,
  achievements: githubAchievements,
  languageColorCatalogHash
});
const snapshotHash = crypto
  .createHash('sha256')
  .update(snapshotJson)
  .digest('hex');

let previousState = {};
try {
  previousState = JSON.parse(await fs.readFile(STATE, 'utf8'));
} catch {
  previousState = {};
}

const previousHash = String(previousState.snapshotHash || '');
const sourceStarTotal = snapshotRows
  .filter(repo => !repo.fork && !repo.archived)
  .reduce((sum, repo) => sum + Number(repo.stars || 0), 0);
const starSnapshotDate = contributionTo.toISOString().slice(0, 10);
const starHistory = Array.isArray(previousState.starHistory)
  ? previousState.starHistory
      .map(item => ({
        date: String(item?.date || ''),
        total: Number(item?.total || 0)
      }))
      .filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(item.total) && item.total >= 0)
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

const requiredGeneratedFiles = [
  DATA,
  README,
  README_ZH,
  new URL('../assets/profile-header-light.svg', import.meta.url),
  new URL('../assets/profile-header-dark.svg', import.meta.url),
  new URL('../assets/profile-galaxy-light.svg', import.meta.url),
  new URL('../assets/profile-galaxy-dark.svg', import.meta.url),
  new URL('../assets/profile-observatory-light.svg', import.meta.url),
  new URL('../assets/profile-observatory-dark.svg', import.meta.url),
  new URL('../assets/links/', import.meta.url)
];

const generatedSurfaceReady = (
  await Promise.all(requiredGeneratedFiles.map(file =>
    fs.access(file).then(() => true).catch(() => false)
  ))
).every(Boolean);

if (
  !forceRefresh &&
  generatedSurfaceReady &&
  Number(previousState.version || 0) === STATE_SCHEMA_VERSION &&
  Number(previousProfileData.schemaVersion || 0) === PROFILE_DATA_SCHEMA_VERSION &&
  previousHash &&
  previousHash === snapshotHash
) {
  console.log(JSON.stringify({
    changed: false,
    snapshotHash,
    repositoriesChecked: snapshotRows.length
  }, null, 2));
  process.exit(0);
}

console.log(JSON.stringify({
  changed: true,
  forced: forceRefresh,
  previousHash: previousHash || null,
  snapshotHash,
  repositoriesChecked: snapshotRows.length
}, null, 2));

const sourceBase = repos
  .filter(repo => !repo.private && !repo.fork && !repo.archived && !exclude.has(repo.name));

const sourceRepos = (await Promise.all(
  sourceBase.map(repo =>
    fetchJson(`https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}`)
      .catch(() => repo)
  )
))
  .filter(repo => !repo.private && !repo.fork && !repo.archived && !exclude.has(repo.name))
  .sort((a, b) => new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0));

const aggregateStarTimeline = starHistory.map(item => ({
  date: item.date,
  cumulative: item.total
}));

const repoSelectionScore = (repo) => {
  const stars = Number(repo.stargazers_count || 0);
  const forks = Number(repo.forks_count || 0);
  const topics = Array.isArray(repo.topics) ? repo.topics.length : 0;
  const ageDays = Math.max(
    0,
    (Date.now() - (Date.parse(repo.pushed_at || '') || 0)) / (24 * 60 * 60 * 1000)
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
    (descriptionLength >= 40 ? 2.5 : descriptionLength >= 20 ? 1 : descriptionLength > 0 ? 0.4 : 0) +
    Math.min(topics, 4) * 0.7 +
    Math.log2(stars + 1) * 0.35 +
    Math.log2(forks + 1) * 0.2 +
    (repo.language ? 0.2 : 0)
  );
};

const rankedRepos = [...sourceRepos]
  .sort((a, b) =>
    repoSelectionScore(b) - repoSelectionScore(a) ||
    new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0) ||
    a.name.localeCompare(b.name)
  );

const compactText = (value, max = 118) => {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
};

const svgFitAttributes = (value, maxWidth, fontSize = 12, averageEm = .56) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  const estimatedWidth = [...text].length * Number(fontSize || 12) * Number(averageEm || .56);
  if (!text || !Number.isFinite(estimatedWidth) || estimatedWidth <= Number(maxWidth || 0)) {
    return ' data-text-fit="natural"';
  }
  return ' textLength="' + Number(maxWidth || 0).toFixed(1) +
    '" lengthAdjust="spacingAndGlyphs" data-text-fit="geometry"';
};

const adaptiveFontSize = (value, base = 18, min = 12, softLimit = 18, decay = 0.32) => {
  const length = String(value || '').trim().length;
  return Math.max(min, base - Math.max(0, length - softLimit) * decay);
};

const wrapDisplayLines = (value, maxChars = 42, maxLines = 2) => {
  const words = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (candidate.length <= maxChars || !line) {
      line = candidate;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length >= maxLines - 1) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (!lines.length) lines.push('');
  const consumed = lines.join(' ').length;
  const original = words.join(' ');
  if (original.length > consumed && lines.length) {
    lines[lines.length - 1] = compactText(lines[lines.length - 1], Math.max(8, maxChars - 1));
  }
  return lines.slice(0, maxLines);
};

const fitBySpacing = (items, extent, minSpacing, options = {}) => {
  const source = Array.isArray(items) ? items : [];
  if (!source.length) return [];
  const minimum = Math.max(0, Math.floor(Number(options.minimum || 0)));
  const explicitMaximum = Number.isFinite(Number(options.maximum))
    ? Math.max(0, Math.floor(Number(options.maximum)))
    : source.length;
  const geometricCapacity = Number(minSpacing) > 0
    ? Math.max(1, Math.floor(Number(extent || 0) / Number(minSpacing)))
    : source.length;
  const count = Math.min(
    source.length,
    explicitMaximum,
    Math.max(minimum, geometricCapacity)
  );
  return source.slice(0, count);
};

const now = Date.now();
const active30 = sourceRepos.filter(repo => {
  const pushed = Date.parse(repo.pushed_at || '');
  return Number.isFinite(pushed) && now - pushed <= 30 * 24 * 60 * 60 * 1000;
}).length;

const totals = {
  repos: sourceRepos.length,
  stars: sourceRepos.reduce((sum, repo) => sum + Number(repo.stargazers_count || 0), 0),
  forks: sourceRepos.reduce((sum, repo) => sum + Number(repo.forks_count || 0), 0),
  active30
};

const languageMaps = await Promise.all(
  sourceRepos.map(repo =>
    fetchJson(
      `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/languages`
    ).catch(() => ({}))
  )
);

const languageBytes = new Map();
for (const languageMap of languageMaps) {
  for (const [language, bytes] of Object.entries(languageMap || {})) {
    languageBytes.set(
      language,
      (languageBytes.get(language) || 0) + Number(bytes || 0)
    );
  }
}

const totalLanguageBytes = [...languageBytes.values()]
  .reduce((sum, value) => sum + value, 0);

const allLanguages = [...languageBytes.entries()]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .map(([language, bytes]) => [
    language,
    bytes,
    totalLanguageBytes > 0 ? (bytes / totalLanguageBytes) * 100 : 0
  ]);

const themes = {
  light: {
    bg: '#f8fafc',
    ink: '#0b101b',
    muted: '#4f5c70',
    soft: '#6d7889',
    line: '#cbd3df',
    ghost: '#eef2f7'
  },
  dark: {
    bg: '#02050b',
    ink: '#f4f7fb',
    muted: '#a7b4c7',
    soft: '#74839c',
    line: '#243552',
    ghost: '#07101d'
  }
};

const cosmicTheme = {
  bg: '#010309',
  ink: '#f6f9ff',
  muted: '#b0bdd0',
  soft: '#7788a4',
  line: '#213653',
  ghost: '#06101d'
};

const semanticColors = {
  deepBlue: '#162a50',
  blue: '#355f9b',
  blueBright: '#6ea6ff',
  cyan: '#8ed8ff',
  teal: '#5faec4',
  indigo: '#4a4c8b',
  violet: '#635f98',
  magenta: '#8b6486',
  orange: '#b78156',
  gold: '#d5b871',
  starWhite: '#f3f7ff',
  warmWhite: '#fff1d6',
  redShift: '#a9655c',
  amber: '#c99564',
  green1: '#b6efc7',
  green2: '#77d99b',
  green3: '#4eb97a',
  green4: '#2e8658'
};

const signalPalette = [
  semanticColors.blue,
  semanticColors.violet,
  semanticColors.teal,
  semanticColors.blueBright,
  semanticColors.cyan,
  semanticColors.indigo
];

const signalColor = index =>
  signalPalette[index % signalPalette.length];

const stablePaletteIndex = value => {
  let hash = 2166136261;
  for (const char of String(value || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % signalPalette.length;
};

const stableLanguageFallback = name =>
  signalPalette[stablePaletteIndex(name)];

const validHexColor = value =>
  /^#[0-9a-f]{6}$/i.test(String(value || ''));

const languageColor = (name, fallback = '') => {
  const liveColor = languageColorCatalog?.[name]?.color;
  if (validHexColor(liveColor)) return liveColor;
  const staleColor = previousLanguageColors?.[name];
  if (validHexColor(staleColor)) return staleColor;
  return fallback || stableLanguageFallback(name);
};

const svgBrandMark = (t, x, y) => `
  <g opacity=".9">
    <line x1="${x - 118}" y1="${y - 4}" x2="${x - 46}" y2="${y - 4}" stroke="${t.line}" stroke-width="1"/>
    <line x1="${x - 118}" y1="${y - 8}" x2="${x - 118}" y2="${y}" stroke="${t.line}" stroke-width="1"/>
    <circle cx="${x - 128}" cy="${y - 4}" r="2.2" fill="${t.soft}">
      <animate attributeName="opacity" values=".18;.9;.18" dur="3.4s" repeatCount="indefinite"/>
      <animate attributeName="r" values="1.5;3;1.5" dur="3.4s" repeatCount="indefinite"/>
    </circle>
    <text x="${x}" y="${y}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" text-anchor="end" letter-spacing="1.3">X / 0 / ∞</text>
  </g>`;

const handoffSignatureSvg = (t, domainId, x = 950, y = 28) => {
  const spec = domainVisualManifest[domainId];
  if (!spec) return '';
  const a = signalColor(spec.accent);
  const b = signalColor(spec.accent + 2);
  const op = '.18';
  let body = '';

  if (spec.handoff === 'spectral-residue') {
    body = [0,1,2,3,4].map(i => {
      const xx=x+i*32;
      return '<line x1="'+xx+'" y1="'+(y-8-i%2*2)+'" x2="'+xx+'" y2="'+(y+8+i%3*2)+'" stroke="'+(i%2?b:a)+'" stroke-width=".55" opacity="'+op+'">' +
        '<animate attributeName="opacity" values=".06;.24;.06" dur="'+(12+i*1.4)+'s" repeatCount="indefinite"/></line>';
    }).join('');
  } else if (spec.handoff === 'constellation-whisper') {
    const pts=[[x,y],[x+42,y-7],[x+88,y+5],[x+142,y-4]];
    body = pts.map((p,i)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(1.1+i*.22)+'" fill="'+(i%2?a:b)+'" opacity=".22"/>').join('') +
      [[0,1],[1,2],[2,3]].map(([i,j])=>'<line x1="'+pts[i][0]+'" y1="'+pts[i][1]+'" x2="'+pts[j][0]+'" y2="'+pts[j][1]+'" stroke="'+t.line+'" stroke-width=".45" opacity=".16"/>').join('');
  } else if (spec.handoff === 'current-thread') {
    body=[0,1,2].map(i=>'<path d="M '+x+' '+(y-7+i*7)+' C '+(x+46)+' '+(y-14+i*8)+', '+(x+96)+' '+(y+8-i*4)+', '+(x+154)+' '+(y-4+i*6)+'" fill="none" stroke="'+(i===1?b:a)+'" stroke-width=".55" opacity=".15" stroke-dasharray="1 '+(11+i*2)+'"><animate attributeName="stroke-dashoffset" values="0;-64" dur="'+(22+i*4)+'s" repeatCount="indefinite"/></path>').join('');
  } else if (spec.handoff === 'lens-echo') {
    body='<ellipse cx="'+(x+78)+'" cy="'+y+'" rx="44" ry="11" fill="none" stroke="'+a+'" stroke-width=".5" opacity=".15"/>' +
      '<ellipse cx="'+(x+78)+'" cy="'+y+'" rx="18" ry="16" fill="none" stroke="'+b+'" stroke-width=".45" opacity=".12"/>' +
      '<circle cx="'+(x+78)+'" cy="'+y+'" r="1.4" fill="'+semanticColors.starWhite+'" opacity=".28"><animate attributeName="opacity" values=".10;.38;.10" dur="14s" repeatCount="indefinite"/></circle>';
  } else if (spec.handoff === 'time-tick') {
    body='<line x1="'+x+'" y1="'+y+'" x2="'+(x+154)+'" y2="'+y+'" stroke="'+t.line+'" stroke-width=".45" opacity=".14"/>' +
      [0,1,2,3,4].map(i=>'<line x1="'+(x+18+i*31)+'" y1="'+(y-4-i%2*2)+'" x2="'+(x+18+i*31)+'" y2="'+(y+4+i%2*2)+'" stroke="'+(i%2?b:a)+'" stroke-width=".55" opacity=".18"/>').join('') +
      '<circle r="1.8" fill="'+a+'" opacity=".34"><animateMotion path="M '+x+' '+y+' L '+(x+154)+' '+y+'" dur="19s" repeatCount="indefinite"/></circle>';
  } else {
    body=[0,1,2].map(i=>'<path d="M '+x+' '+(y+6-i*5)+' C '+(x+42)+' '+(y-10+i*6)+', '+(x+98)+' '+(y-7+i*7)+', '+(x+154)+' '+(y+2+i*2)+'" fill="none" stroke="'+(i===2?semanticColors.redShift:(i%2?b:a))+'" stroke-width=".5" opacity="'+(.10+i*.025).toFixed(3)+'"/>').join('');
  }

  return '<g data-handoff-signature="'+domainId+'" data-handoff-grammar="'+spec.handoff+'" opacity=".72">'+body+'</g>';
};


const sectionChrome = (t, index, height, domainId = '') => {
  const color = signalColor(index);
  const bottom = height - 22;
  const starA = 1012 + (index % 4) * 18;
  const starB = 1094 - (index % 5) * 11;
  return '<g opacity=".58" data-chrome="editorial-register" data-cosmic-signature="micro-starlight">' +
    '<circle cx="64" cy="28" r="2.1" fill="' + color + '">' +
      '<animate attributeName="opacity" values=".28;.92;.28" dur="' + (5.6 + index * .13).toFixed(2) + 's" repeatCount="indefinite"/>' +
    '</circle>' +
    '<line x1="74" y1="28" x2="146" y2="28" stroke="' + t.line + '" stroke-width=".8"/>' +
    (domainId
      ? handoffSignatureSvg(t, domainId, 950, 28)
      : '<circle cx="' + starA + '" cy="28" r=".9" fill="' + semanticColors.starWhite + '" opacity=".34">' +
          '<animate attributeName="opacity" values=".08;.66;.08" dur="' + (9.5 + index * .27).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '</circle>' +
        '<circle cx="' + starB + '" cy="32" r="1.2" fill="' + color + '" opacity=".28">' +
          '<animate attributeName="cy" values="30;34;30" dur="' + (14.3 + index * .19).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '</circle>') +
    '<line data-domain-register="' + (domainId || 'detail') + '" x1="64" y1="' + bottom + '" x2="212" y2="' + bottom + '" stroke="' + t.line + '" stroke-width=".8"/>' +
    '<text x="1136" y="' + (bottom - 7) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="7" text-anchor="end" letter-spacing="1.2">FIELD ' + String(index).padStart(2,'0') + '</text>' +
  '</g>';
};

const animatedStarfieldSvg = (width, height, count, seedOffset = 0, options = {}) => {
  const id = options.id || 'field';
  const xMin = Number(options.xMin ?? 0);
  const xMax = Number(options.xMax ?? width);
  const yMin = Number(options.yMin ?? 0);
  const yMax = Number(options.yMax ?? height);
  const opacityScale = Number(options.opacityScale ?? 1);
  const twinkleEvery = Math.max(3, Number(options.twinkleEvery ?? 8));
  const drifts = options.drifts || [[-2.2,1.1],[2.8,-1.4],[-3.8,1.8]];
  const durations = options.durations || [118,88,64];
  const palette = options.palette || [
    semanticColors.starWhite,
    semanticColors.starWhite,
    semanticColors.blueBright,
    semanticColors.cyan,
    semanticColors.warmWhite
  ];
  const layers = [[],[],[]];

  for (let i = 0; i < count; i += 1) {
    const layer = i % 3;
    const seed = seedOffset + i * 53 + layer * 101;
    const x = xMin + galaxyNoise(seed + 1) * Math.max(1, xMax - xMin);
    const y = yMin + galaxyNoise(seed + 7) * Math.max(1, yMax - yMin);
    const near = layer === 2;
    const r = (.20 + galaxyNoise(seed + 13) * (near ? 1.08 : layer === 1 ? .78 : .52));
    const baseOpacity = (.055 + galaxyNoise(seed + 17) * (near ? .34 : layer === 1 ? .24 : .16)) * opacityScale;
    const bright = i % 29 === 0;
    const color = bright
      ? palette[(i + layer) % palette.length]
      : (i % 17 === 0 ? semanticColors.blueBright : semanticColors.starWhite);
    const maxOpacity = Math.min(.86, baseOpacity * (bright ? 2.2 : 1.65) + .08);
    const minOpacity = Math.max(.025, baseOpacity * .38);
    const twinkle = (i % twinkleEvery === 0 || bright)
      ? '<animate attributeName="opacity" values="' + minOpacity.toFixed(3) + ';' +
        maxOpacity.toFixed(3) + ';' + minOpacity.toFixed(3) + '" dur="' +
        (10.8 + galaxyNoise(seed + 31) * 17 + layer * 3.7).toFixed(1) +
        's" begin="' + (-galaxyNoise(seed + 37) * 9).toFixed(1) + 's" repeatCount="indefinite"/>'
      : '';
    layers[layer].push(
      '<circle data-animated-star="1" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) +
      '" r="' + r.toFixed(2) + '" fill="' + color + '" opacity="' +
      Math.min(.62, baseOpacity).toFixed(3) + '">' + twinkle + '</circle>'
    );
  }

  const layerNames = ['far','mid','near'];
  return '<g data-animated-starfield="parallax-3-layer" data-starfield-id="' + id +
    '" data-starfield-motion="' + (options.motion || 'deep-parallax') + '">' +
    layers.map((items, layer) => {
      const drift = drifts[layer] || drifts.at(-1);
      const dur = durations[layer] || durations.at(-1);
      return '<g data-star-layer="' + layerNames[layer] + '">' +
        items.join('') +
        '<animateTransform attributeName="transform" type="translate" values="0 0;' +
          Number(drift[0]).toFixed(1) + ' ' + Number(drift[1]).toFixed(1) +
          ';0 0" dur="' + Number(dur).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</g>';
    }).join('') +
  '</g>';
};


const volumetricNebulaSvg = (width, height, index, domainId = 'field', options = {}) => {
  const mobile = Boolean(options.mobile);
  const intensity = Math.max(.35, Math.min(1.25, Number(options.intensity ?? .78)));
  const focusWeight = Math.max(.35, Math.min(1, Number(options.focusWeight ?? .70)));
  const motionAmplitude = Math.max(.85, Number(options.motionAmplitude ?? 1) * PROFILE_PERCEPTUAL_MOTION.nebulaAmplitudeScale);
  const durationScale = Math.max(.50, Number(options.durationScale ?? 1) * PROFILE_PERCEPTUAL_MOTION.desktopTimeScale);
  const safeId = String(domainId).replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  const prefix = 'vol-nebula-' + safeId + '-' + index + (mobile ? '-m' : '-d');
  const colorA = options.colorA || signalColor(index);
  const colorB = options.colorB || signalColor(index + 3);
  const colorC = options.colorC || semanticColors.deepBlue;
  const cx = width * Number(options.centerX ?? (mobile ? .64 : .64));
  const cy = height * Number(options.centerY ?? .50);
  const spreadX = width * (mobile ? .44 : .38);
  const spreadY = height * (mobile ? .26 : .24);
  const warpScale = (mobile ? 12 : 18) * intensity;
  const farOpacity = (.102 + intensity * .108) * (.75 + focusWeight * .25);
  const midOpacity = (.132 + intensity * .138) * (.76 + focusWeight * .24);
  const nearOpacity = (.078 + intensity * .102) * (.74 + focusWeight * .26);
  const dur = seconds => (seconds * durationScale).toFixed(1);

  return '<g data-volumetric-nebula="' + safeId + '" data-nebula-motion="turbulence-drift-breathe" data-nebula-animated="true"' +
    ' data-nebula-intensity="' + intensity.toFixed(3) + '" data-nebula-motion-amplitude="' + motionAmplitude.toFixed(3) +
    '" data-nebula-duration-scale="' + durationScale.toFixed(3) + '">' +
    '<defs>' +
      '<filter id="' + prefix + '-warp" x="-35%" y="-35%" width="170%" height="170%" color-interpolation-filters="sRGB">' +
        '<feTurbulence type="fractalNoise" baseFrequency=".006 .011" numOctaves="3" seed="' + ((index * 17 + (mobile ? 7 : 3)) % 97 + 1) + '" result="noise">' +
          '<animate attributeName="baseFrequency" values=".006 .011;.010 .017;.007 .009;.006 .011" dur="' + dur(32) + 's" repeatCount="indefinite"/>' +
        '</feTurbulence>' +
        '<feDisplacementMap in="SourceGraphic" in2="noise" scale="' + warpScale.toFixed(1) + '" xChannelSelector="R" yChannelSelector="B">' +
          '<animate attributeName="scale" values="' + (warpScale * .55).toFixed(1) + ';' + (warpScale * 1.22).toFixed(1) + ';' + (warpScale * .72).toFixed(1) + ';' + (warpScale * .55).toFixed(1) + '" dur="' + dur(27) + 's" repeatCount="indefinite"/>' +
        '</feDisplacementMap>' +
      '</filter>' +
      '<radialGradient id="' + prefix + '-far" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + colorC + '" stop-opacity=".90"/>' +
        '<stop offset=".48" stop-color="' + colorA + '" stop-opacity=".40"/>' +
        '<stop offset="1" stop-color="' + colorA + '" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="' + prefix + '-mid" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + colorB + '" stop-opacity=".72"/>' +
        '<stop offset=".44" stop-color="' + colorA + '" stop-opacity=".36"/>' +
        '<stop offset="1" stop-color="' + colorB + '" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="' + prefix + '-near" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.blueBright + '" stop-opacity=".56"/>' +
        '<stop offset=".38" stop-color="' + colorB + '" stop-opacity=".28"/>' +
        '<stop offset="1" stop-color="' + colorB + '" stop-opacity="0"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<g data-nebula-depth="far" filter="url(#' + prefix + '-warp)" opacity="' + farOpacity.toFixed(3) + '">' +
      '<ellipse cx="' + (cx - spreadX * .52).toFixed(1) + '" cy="' + (cy - spreadY * .18).toFixed(1) + '" rx="' + (spreadX * 1.12).toFixed(1) + '" ry="' + (spreadY * 1.02).toFixed(1) + '" fill="url(#' + prefix + '-far)">' +
        '<animate attributeName="cx" values="' + (cx - spreadX * .62).toFixed(1) + ';' + (cx - spreadX * .34).toFixed(1) + ';' + (cx - spreadX * .58).toFixed(1) + ';' + (cx - spreadX * .62).toFixed(1) + '" dur="' + dur(38) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="cy" values="' + (cy - spreadY * .28).toFixed(1) + ';' + (cy - spreadY * .04).toFixed(1) + ';' + (cy - spreadY * .34).toFixed(1) + ';' + (cy - spreadY * .28).toFixed(1) + '" dur="' + dur(43) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="' + (spreadX * 1.00).toFixed(1) + ';' + (spreadX * 1.20).toFixed(1) + ';' + (spreadX * 1.06).toFixed(1) + ';' + (spreadX * 1.00).toFixed(1) + '" dur="' + dur(31) + 's" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + (-18 * motionAmplitude).toFixed(1) + ' ' + (-6 * motionAmplitude).toFixed(1) + ';' + (24 * motionAmplitude).toFixed(1) + ' ' + (10 * motionAmplitude).toFixed(1) + ';' + (-8 * motionAmplitude).toFixed(1) + ' ' + (16 * motionAmplitude).toFixed(1) + ';' + (-18 * motionAmplitude).toFixed(1) + ' ' + (-6 * motionAmplitude).toFixed(1) + '" dur="' + dur(44) + 's" repeatCount="indefinite"/>' +
    '</g>' +
    '<g data-nebula-depth="mid" filter="url(#' + prefix + '-warp)" opacity="' + midOpacity.toFixed(3) + '">' +
      '<ellipse cx="' + (cx + spreadX * .34).toFixed(1) + '" cy="' + (cy + spreadY * .18).toFixed(1) + '" rx="' + (spreadX * .86).toFixed(1) + '" ry="' + (spreadY * .76).toFixed(1) + '" fill="url(#' + prefix + '-mid)">' +
        '<animate attributeName="cx" values="' + (cx + spreadX * .22).toFixed(1) + ';' + (cx + spreadX * .48).toFixed(1) + ';' + (cx + spreadX * .30).toFixed(1) + ';' + (cx + spreadX * .22).toFixed(1) + '" dur="' + dur(29) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="cy" values="' + (cy + spreadY * .08).toFixed(1) + ';' + (cy + spreadY * .31).toFixed(1) + ';' + (cy + spreadY * .02).toFixed(1) + ';' + (cy + spreadY * .08).toFixed(1) + '" dur="' + dur(35) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="' + (spreadY * .68).toFixed(1) + ';' + (spreadY * .88).toFixed(1) + ';' + (spreadY * .72).toFixed(1) + ';' + (spreadY * .68).toFixed(1) + '" dur="' + dur(26) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".58;.96;.66;.58" dur="' + dur(21) + 's" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + (15 * motionAmplitude).toFixed(1) + ' ' + (9 * motionAmplitude).toFixed(1) + ';' + (-22 * motionAmplitude).toFixed(1) + ' ' + (-12 * motionAmplitude).toFixed(1) + ';' + (11 * motionAmplitude).toFixed(1) + ' ' + (-18 * motionAmplitude).toFixed(1) + ';' + (15 * motionAmplitude).toFixed(1) + ' ' + (9 * motionAmplitude).toFixed(1) + '" dur="' + dur(34) + 's" repeatCount="indefinite"/>' +
    '</g>' +
    '<g data-nebula-depth="near" opacity="' + nearOpacity.toFixed(3) + '">' +
      '<ellipse cx="' + (cx - spreadX * .06).toFixed(1) + '" cy="' + (cy + spreadY * .46).toFixed(1) + '" rx="' + (spreadX * .62).toFixed(1) + '" ry="' + (spreadY * .42).toFixed(1) + '" fill="url(#' + prefix + '-near)">' +
        '<animate attributeName="opacity" values=".44;.94;.52;.44" dur="' + dur(17) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="' + (spreadX * .54).toFixed(1) + ';' + (spreadX * .70).toFixed(1) + ';' + (spreadX * .58).toFixed(1) + ';' + (spreadX * .54).toFixed(1) + '" dur="' + dur(23) + 's" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="0 0;' + (9 * motionAmplitude).toFixed(1) + ' ' + (-11 * motionAmplitude).toFixed(1) + ';' + (-7 * motionAmplitude).toFixed(1) + ' ' + (8 * motionAmplitude).toFixed(1) + ';0 0" dur="' + dur(25) + 's" repeatCount="indefinite"/>' +
    '</g>' +
  '</g>';
};


const supportNebulaFieldSvg = (width, height, index, domainId = 'field', count = 5, options = {}) => {
  const mobile = Boolean(options.mobile);
  const safeId = String(domainId).replace(/[^a-z0-9-]+/gi, '-').toLowerCase();
  const colorA = options.colorA || signalColor(index);
  const colorB = options.colorB || signalColor(index + 2);
  const colorC = options.colorC || semanticColors.deepBlue;
  const opacityScale = Number(options.opacityScale ?? 1);
  const xMinRatio = Number(options.xMinRatio ?? (mobile ? .30 : .42));
  const xMaxRatio = Number(options.xMaxRatio ?? .98);
  const yMinRatio = Number(options.yMinRatio ?? .10);
  const yMaxRatio = Number(options.yMaxRatio ?? .90);
  const spanX = Math.max(.08, xMaxRatio - xMinRatio);
  const spanY = Math.max(.08, yMaxRatio - yMinRatio);
  const palette = [colorA, colorB, colorC, semanticColors.blueBright, semanticColors.cyan, semanticColors.violet];

  const clusters = Array.from({ length: Math.max(0, Math.round(count)) }, (_, i) => {
    const seed = index * 211 + i * 83 + (mobile ? 29 : 11);
    const n1 = galaxyNoise(seed + 1);
    const n2 = galaxyNoise(seed + 7);
    const n3 = galaxyNoise(seed + 13);
    const n4 = galaxyNoise(seed + 19);
    const n5 = galaxyNoise(seed + 23);
    const cx = width * (xMinRatio + n1 * spanX);
    const cy = height * (yMinRatio + n2 * spanY);
    const rx = width * ((mobile ? .085 : .070) + n3 * (mobile ? .115 : .135));
    const ry = height * (.030 + n4 * .075);
    const angle = -38 + n5 * 76;
    const baseOpacity = (.026 + n4 * .038) * opacityScale;
    const peakOpacity = Math.min(.16, baseOpacity * (1.75 + n3 * .55));
    const driftX = (8 + n3 * (mobile ? 12 : 20)) * (i % 2 ? 1 : -1);
    const driftY = (4 + n5 * (mobile ? 8 : 12)) * (i % 3 === 0 ? -1 : 1);
    const color = palette[(i + index) % palette.length];
    return '<g data-nebula-support-cluster="' + i + '" data-nebula-support-depth="' + (i % 3 === 0 ? 'far' : i % 3 === 1 ? 'mid' : 'near') + '">' +
      '<ellipse cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) +
        '" fill="' + color + '" opacity="' + baseOpacity.toFixed(3) + '" transform="rotate(' + angle.toFixed(1) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')">' +
        '<animate attributeName="opacity" values="' + Math.max(.012, baseOpacity * .48).toFixed(3) + ';' + peakOpacity.toFixed(3) + ';' + Math.max(.014, baseOpacity * .62).toFixed(3) + ';' + Math.max(.012, baseOpacity * .48).toFixed(3) +
          '" dur="' + (12.5 + n1 * 8.5).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="' + (rx * .90).toFixed(1) + ';' + (rx * 1.14).toFixed(1) + ';' + (rx * .96).toFixed(1) + ';' + (rx * .90).toFixed(1) +
          '" dur="' + (16 + n2 * 10).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="0 0;' + driftX.toFixed(1) + ' ' + driftY.toFixed(1) + ';' + (-driftX * .55).toFixed(1) + ' ' + (-driftY * .70).toFixed(1) + ';0 0" dur="' +
        (18 + n5 * 14).toFixed(1) + 's" repeatCount="indefinite"/>' +
    '</g>';
  }).join('');

  return '<g data-nebula-support-field="' + safeId + '" data-nebula-support-count="' + Math.max(0, Math.round(count)) + '" data-cosmic-density-policy="' + PROFILE_COSMIC_DENSITY.policy + '">' + clusters + '</g>';
};

const cosmicEditorialAtmosphereSvg = (t, index, height, domainId = 'research', options = {}) => {
  const width = Number(options.width || 1200);
  const mobile = Boolean(options.mobile);
  const spec = domainVisualManifest[domainId] || domainVisualManifest.research;
  const mode = spec.atmosphere || 'field';
  const dna = domainMotionDna?.[domainId] || null;
  const profile = {
    motion: spec.atmosphereMotion || 'editorial-parallax',
    drifts: dna?.drifts || spec.drifts || [[-1,.5],[1.5,-.7],[-2,.9]],
    durations: dna?.durations || spec.durations || [150,112,86]
  };
  const focusWeight = domainFocusWeight(domainId);
  const motionAmplitude = (dna?.amplitudeScale || 1) * (.72 + focusWeight * .28);
  const motionDuration = seconds => Number(
    seconds * (dna?.durationScale || 1) * (1.08 - focusWeight * .08)
  ).toFixed(1);
  const composition = dna?.composition || {};
  const compositionShiftX =
    (Number(composition.centerX || .5) - .5) * (mobile ? 90 : 150);
  const compositionShiftY =
    (Number(composition.centerY || .5) - .5) * (mobile ? 46 : 72);
  const rotationDirection =
    Number(composition.rotationDirection || 1) >= 0 ? 1 : -1;
  const compositionGlow =
    Math.max(.38, Math.min(.82, Number(composition.glow || .58)));
  const compositionAngle = Number(composition.baseRotation || 0);
  const colorA = signalColor(index);
  const colorB = signalColor(index + 3);
  const xMin = mobile ? 18 : 36;
  const xMax = width - (mobile ? 18 : 36);
  const yMin = mobile ? 92 : 96;
  const yMax = Math.max(yMin + 40, height - (mobile ? 28 : 42));
  const domainDensityScale = mobile
    ? PROFILE_COSMIC_DENSITY.primaryDomains.mobileStarScale
    : PROFILE_COSMIC_DENSITY.primaryDomains.desktopStarScale;
  const starMaximumBase = mobile
    ? Number(spec.stars?.mobile || 12)
    : Number(spec.stars?.desktop || 24);
  const starMinimumBase = mobile
    ? Number(spec.minimumStars?.mobile || Math.max(1, Math.floor(starMaximumBase * .72)))
    : Number(spec.minimumStars?.desktop || Math.max(1, Math.floor(starMaximumBase * .72)));
  const starMaximum = Math.max(1, Math.round(starMaximumBase * domainDensityScale));
  const starMinimum = Math.max(1, Math.round(starMinimumBase * domainDensityScale));
  const focusStarCount = Math.max(
    starMinimum,
    Math.min(starMaximum, Math.round(starMinimum + (starMaximum - starMinimum) * focusWeight))
  );
  const starfield = animatedStarfieldSvg(
    width,
    height,
    focusStarCount,
    index * 79 + (mobile ? 400 : 0),
    {
      id: mode + (mobile ? '-mobile' : '-desktop'),
      xMin,
      xMax,
      yMin,
      yMax,
      opacityScale: .62 + focusWeight * .14,
      twinkleEvery: mobile ? Number(spec.twinkleEvery?.mobile || 7) : Number(spec.twinkleEvery?.desktop || 6),
      drifts: profile.drifts,
      durations: profile.durations,
      motion: profile.motion
    }
  );
  const domainNebulaBoost = ({
    systems: 1.34,
    activity: 1.30,
    research: 1.08,
    open: 1.10,
    observatory: 1.06,
    long: 1.08
  })[domainId] || 1;
  const volumetricNebula = volumetricNebulaSvg(width, height, index, domainId, {
    mobile,
    intensity: Math.min(1.24, ((mobile ? .78 : .90) + focusWeight * .16) * (1 + (domainNebulaBoost - 1) * .46)),
    focusWeight,
    motionAmplitude: motionAmplitude * domainNebulaBoost,
    durationScale: Math.max(.72, (dna?.durationScale || 1) / (1 + (domainNebulaBoost - 1) * .82)),
    centerX: mobile ? .62 : .60,
    centerY: .52
  });
  const supportNebulae = supportNebulaFieldSvg(
    width,
    height,
    index + 41,
    domainId,
    mobile ? PROFILE_COSMIC_DENSITY.primaryDomains.mobileSupportNebulae : PROFILE_COSMIC_DENSITY.primaryDomains.desktopSupportNebulae,
    {
      mobile,
      colorA,
      colorB,
      colorC: semanticColors.deepBlue,
      opacityScale: 1.00 + focusWeight * .18,
      xMinRatio: mobile ? .30 : .40,
      xMaxRatio: .99,
      yMinRatio: .14,
      yMaxRatio: .90
    }
  );
  const deepGalaxyField = deepFieldPopulationSvg(
    width * (mobile ? .34 : .46),
    yMin,
    width * (mobile ? .62 : .52),
    Math.max(40, yMax - yMin),
    mobile ? PROFILE_COSMIC_DENSITY.primaryDomains.mobileDeepFieldObjects : PROFILE_COSMIC_DENSITY.primaryDomains.desktopDeepFieldObjects,
    index * 131 + (mobile ? 701 : 503)
  );

  const sx = value => mobile ? value * .60 : value;
  const sy = value => mobile ? value * .94 : value;
  const maxY = Math.max(150, height - 48);
  let phenomenon = '';

  if (mode === 'signal-nebula') {
    const y = Math.max(
      142,
      Math.min(maxY, (mobile ? 204 : 190) + compositionShiftY)
    );
    const cloudCx = sx((mobile ? 1010 : 1006) + compositionShiftX);
    const cloudCy = sy(y);
    const nebulaPivotX = sx(980 + compositionShiftX);
    const nebulaPivotY = sy(y + 12);
    phenomenon =
      '<g data-nebula-layer="signal-cloud-a" data-nebula-parallax="visible">' +
        '<ellipse cx="'+cloudCx+'" cy="'+cloudCy+'" rx="'+sx((mobile?128:176)*(0.86+compositionGlow*.24))+'" ry="'+sy((mobile?58:72)*(0.88+compositionGlow*.20))+'" fill="'+colorA+'" opacity="'+(mobile?'.035':'.030')+'" transform="rotate('+compositionAngle.toFixed(1)+' '+cloudCx+' '+cloudCy+')">' +
          '<animate attributeName="opacity" values="'+(mobile?'.024':'.018')+';'+(mobile?'.075':'.060')+';'+(mobile?'.024':'.018')+'" dur="19s" repeatCount="indefinite"/>' +
          '<animate attributeName="rx" values="'+sx(mobile?118:164)+';'+sx(mobile?142:190)+';'+sx(mobile?118:164)+'" dur="25s" repeatCount="indefinite"/>' +
        '</ellipse>' +
        '<animateTransform attributeName="transform" type="translate" values="'+sx(-18*motionAmplitude)+' '+sy(-5*motionAmplitude)+';'+sx(20*motionAmplitude)+' '+sy(9*motionAmplitude)+';'+sx(-8*motionAmplitude)+' '+sy(14*motionAmplitude)+';'+sx(-18*motionAmplitude)+' '+sy(-5*motionAmplitude)+'" dur="'+motionDuration(24)+'s" repeatCount="indefinite"/>' +
        '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 '+nebulaPivotX+' '+nebulaPivotY+';'+(rotationDirection*360)+' '+nebulaPivotX+' '+nebulaPivotY+'" dur="'+motionDuration(72)+'s" repeatCount="indefinite" additive="sum"/>' +
      '</g>' +
      '<g data-nebula-layer="signal-cloud-b" data-nebula-parallax="visible">' +
        '<ellipse cx="'+sx((mobile?950:946)+compositionShiftX)+'" cy="'+sy(y+26)+'" rx="'+sx((mobile?96:132)*(0.88+compositionGlow*.18))+'" ry="'+sy((mobile?42:54)*(0.90+compositionGlow*.16))+'" fill="'+colorB+'" opacity="'+(mobile?'.028':'.024')+'" transform="rotate('+(compositionAngle+19).toFixed(1)+' '+nebulaPivotX+' '+nebulaPivotY+')">' +
          '<animate attributeName="opacity" values="'+(mobile?'.018':'.014')+';'+(mobile?'.060':'.050')+';'+(mobile?'.018':'.014')+'" dur="23s" repeatCount="indefinite"/>' +
        '</ellipse>' +
        '<animateTransform attributeName="transform" type="translate" values="'+sx(14*motionAmplitude)+' '+sy(7*motionAmplitude)+';'+sx(-22*motionAmplitude)+' '+sy(-10*motionAmplitude)+';'+sx(10*motionAmplitude)+' '+sy(-14*motionAmplitude)+';'+sx(14*motionAmplitude)+' '+sy(7*motionAmplitude)+'" dur="'+motionDuration(29)+'s" repeatCount="indefinite"/>' +
        '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 '+nebulaPivotX+' '+nebulaPivotY+';'+(rotationDirection*-360)+' '+nebulaPivotX+' '+nebulaPivotY+'" dur="'+motionDuration(96)+'s" repeatCount="indefinite" additive="sum"/>' +
      '</g>' +
      '<path d="M ' + sx(850+compositionShiftX) + ' ' + sy(y) + ' C ' + sx(930+compositionShiftX) + ' ' + sy(y-46) +
      ', ' + sx(1030+compositionShiftX) + ' ' + sy(y+40) + ', ' + sx(1160+compositionShiftX) + ' ' + sy(y-12) +
      '" fill="none" stroke="' + colorA + '" stroke-width="' + (mobile ? 2.4 : 3.2) +
      '" opacity=".08" stroke-dasharray="2 14"><animate attributeName="stroke-dashoffset" values="0;-88" dur="18s" repeatCount="indefinite"/></path>' +
      [0,1,2,3].map(i => {
        const x=sx(920+compositionShiftX+i*58);
        return '<line x1="'+x+'" y1="'+sy(y-42)+'" x2="'+x+'" y2="'+sy(y+48)+
          '" stroke="'+(i%2?colorB:colorA)+'" stroke-width=".6" opacity=".13">' +
          '<animate attributeName="opacity" values=".04;.22;.04" dur="'+(12+i*2.4)+'s" repeatCount="indefinite"/></line>';
      }).join('');
  } else if (mode === 'constellation-dust') {
    const pts=[[900,154],[966,128],[1034,174],[1100,144],[1012,226],[1130,230]]
      .map(([x,y])=>[
        sx(x+compositionShiftX),
        sy(Math.max(120,Math.min(maxY,y+compositionShiftY)))
      ]);
    phenomenon =
      pts.map((p,i)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(1.0+(i%3)*.35)+
        '" fill="'+(i%2?colorA:colorB)+'" opacity=".22"><animate attributeName="opacity" values=".08;.40;.08" dur="'+
        (9+i*1.5)+'s" repeatCount="indefinite"/></circle>').join('') +
      [[0,1],[1,2],[2,3],[1,4],[2,4],[3,5]].map(([a,b])=>
        '<line x1="'+pts[a][0]+'" y1="'+pts[a][1]+'" x2="'+pts[b][0]+'" y2="'+pts[b][1]+
        '" stroke="'+colorA+'" stroke-width=".45" opacity=".09"/>'
      ).join('') +
      '<circle r="1.8" fill="'+semanticColors.starWhite+'" opacity=".50"><animateMotion path="M '+
        pts[0][0]+' '+pts[0][1]+' L '+pts[1][0]+' '+pts[1][1]+' L '+pts[2][0]+' '+pts[2][1]+
        ' L '+pts[3][0]+' '+pts[3][1]+'" dur="24s" repeatCount="indefinite"/></circle>';
  } else if (mode === 'collaboration-stream') {
    phenomenon = [0,1,2].map((i)=>{
      const y=sy(Math.max(126,Math.min(maxY,158+compositionShiftY+i*54)));
      return '<path d="M '+sx(840+compositionShiftX)+' '+y+' C '+sx(930+compositionShiftX)+' '+(y-sy(20))+', '+sx(1030+compositionShiftX)+' '+(y+sy(18))+
        ', '+sx(1160+compositionShiftX)+' '+(y-sy(7))+'" fill="none" stroke="'+(i===1?colorB:colorA)+
        '" stroke-width="'+(.7+i*.28)+'" opacity=".12" stroke-dasharray="'+(2+i)+' '+(14+i*2)+'">' +
        '<animate attributeName="stroke-dashoffset" values="0;-92" dur="'+(18+i*4)+'s" repeatCount="indefinite"/></path>';
    }).join('');
  } else if (mode === 'stellar-observation') {
    const cx=sx(1032+compositionShiftX), cy=sy(Math.max(132,Math.min(maxY,194+compositionShiftY)));
    phenomenon =
      '<g data-composition-dna="live" transform="rotate('+compositionAngle.toFixed(1)+' '+cx+' '+cy+')">' +
      '<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+sx(92)+'" ry="'+sy(36)+
      '" fill="none" stroke="'+colorA+'" stroke-width=".55" opacity=".11">' +
      '<animate attributeName="rx" values="'+sx(82)+';'+sx(100)+';'+sx(82)+'" dur="25s" repeatCount="indefinite"/></ellipse>' +
      '<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+sx(48)+'" ry="'+sy(68)+
      '" fill="none" stroke="'+colorB+'" stroke-width=".45" opacity=".09">' +
      '<animate attributeName="ry" values="'+sy(58)+';'+sy(76)+';'+sy(58)+'" dur="31s" repeatCount="indefinite"/></ellipse>' +
      '<animateTransform attributeName="transform" type="rotate" values="0 '+cx+' '+cy+';'+(rotationDirection*360)+' '+cx+' '+cy+'" dur="'+motionDuration(84)+'s" repeatCount="indefinite" additive="sum"/>' +
      '</g>';
  } else if (mode === 'chronology-comet') {
    const y=sy(Math.max(138,Math.min(maxY,210+compositionShiftY)));
    phenomenon =
      '<line x1="'+sx(864+compositionShiftX)+'" y1="'+(y-sy(28))+'" x2="'+sx(1060+compositionShiftX)+'" y2="'+(y+sy(18))+
      '" stroke="'+colorA+'" stroke-width=".75" opacity=".09"/>' +
      '<circle cx="'+sx(930+compositionShiftX)+'" cy="'+(y-sy(10))+'" r="2.2" fill="'+colorB+'" opacity=".55">' +
      '<animate attributeName="cx" values="'+sx(900+compositionShiftX)+';'+sx(1090+compositionShiftX)+';'+sx(900+compositionShiftX)+'" dur="18s" repeatCount="indefinite"/>' +
      '<animate attributeName="cy" values="'+(y-sy(16))+';'+(y+sy(24))+';'+(y-sy(16))+'" dur="18s" repeatCount="indefinite"/></circle>';
  } else if (mode === 'archive-horizon') {
    const y=sy(Math.max(140,Math.min(maxY,214+compositionShiftY)));
    phenomenon = [0,1,2].map(i=>
      '<path d="M '+sx(820+compositionShiftX-i*12)+' '+y+' C '+sx(920+compositionShiftX)+' '+(y-sy(46-i*14))+', '+sx(1040+compositionShiftX)+' '+
      (y-sy(34-i*12))+', '+sx(1160+compositionShiftX)+' '+(y-sy(4-i*3))+'" fill="none" stroke="'+
      (i===2?semanticColors.redShift:(i%2?colorB:colorA))+'" stroke-width="'+(.75-i*.10)+
      '" opacity="'+(.08+i*.025)+'"><animate attributeName="opacity" values="'+(.04+i*.01)+';'+
      (.17+i*.025)+';'+(.04+i*.01)+'" dur="'+(21+i*4)+'s" repeatCount="indefinite"/></path>'
    ).join('');
  }

  return '<!-- cosmic-atmosphere:start -->' +
    '<g data-cosmic-atmosphere="' + mode + '" data-atmosphere-motion="' + profile.motion +
    '" data-atmosphere-animated="true" data-motion-dna="' + domainId +
    '" data-motion-dna-seed="' + (dna?.seed || '00000000') +
    '" data-motion-energy="' + Number(dna?.energy ?? .5).toFixed(3) +
    '" data-visual-focus-weight="' + focusWeight.toFixed(3) +
    '" data-composition-dna="live" opacity="' + (.62 + focusWeight * .28).toFixed(3) + '">' +
    volumetricNebula + supportNebulae + starfield + deepGalaxyField + phenomenon +
    '</g>' +
    '<!-- cosmic-atmosphere:end -->';
};


const detailCosmicBackdropSvg = (t, width, height, index, stem = 'detail') => {
  const colorA = signalColor(index);
  const colorB = signalColor(index + 2);
  const points = Array.from({ length: 10 }, (_, i) => {
    const seed = index * 131 + i * 47 + 19;
    const x = 34 + galaxyNoise(seed) * Math.max(1, width - 68);
    const y = 82 + galaxyNoise(seed + 11) * Math.max(1, height - 122);
    const r = .45 + galaxyNoise(seed + 23) * .95;
    const bright = i % 3 === 0;
    return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(2) + '" fill="' +
      (i % 4 === 0 ? colorB : semanticColors.starWhite) + '" opacity="' + (bright ? '.28' : '.14') + '">' +
      (bright ? '<animate attributeName="opacity" values=".08;.42;.08" dur="' + (12 + i * 1.7).toFixed(1) + 's" repeatCount="indefinite"/>' : '') +
      '</circle>';
  }).join('');
  const cx = width * (.72 + (index % 3) * .055);
  const cy = height * (.44 + (index % 2) * .10);
  const rx = width * .24;
  const ry = Math.max(42, height * .18);
  return '<g data-detail-cosmic-field="' + stem + '" data-cosmic-role="secondary" opacity=".78">' +
    '<ellipse cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) +
      '" fill="' + colorA + '" opacity=".020">' +
      '<animate attributeName="opacity" values=".012;.055;.018;.012" dur="' + (24 + index % 5 * 3) + 's" repeatCount="indefinite"/>' +
      '<animate attributeName="rx" values="' + (rx * .90).toFixed(1) + ';' + (rx * 1.08).toFixed(1) + ';' + (rx * .94).toFixed(1) + ';' + (rx * .90).toFixed(1) +
        '" dur="' + (29 + index % 4 * 4) + 's" repeatCount="indefinite"/>' +
    '</ellipse>' +
    '<path d="M ' + (width * .08).toFixed(1) + ' ' + (height * .76).toFixed(1) + ' C ' + (width * .34).toFixed(1) + ' ' + (height * .60).toFixed(1) +
      ', ' + (width * .62).toFixed(1) + ' ' + (height * .88).toFixed(1) + ', ' + (width * .94).toFixed(1) + ' ' + (height * .68).toFixed(1) +
      '" fill="none" stroke="' + colorB + '" stroke-width=".55" opacity=".10" stroke-dasharray="2 14">' +
      '<animate attributeName="stroke-dashoffset" values="0;-96" dur="' + (20 + index % 6 * 2) + 's" repeatCount="indefinite"/>' +
    '</path>' +
    '<g>' + points +
      '<animateTransform attributeName="transform" type="translate" values="0 0;5 -3;-4 4;0 0" dur="' + (42 + index % 5 * 5) + 's" repeatCount="indefinite"/>' +
    '</g>' +
  '</g>';
};

const kineticGlyph = (t, index, x = 1088, y = 58, scale = 1) => {
  const colorA = signalColor(index);
  const colorB = signalColor(index + 2);
  const width = 84 * scale;
  const height = 44 * scale;
  const originX = x - width / 2;
  const originY = y - height / 2;
  return '<g transform="translate(' + originX.toFixed(1) + ' ' + originY.toFixed(1) + ')" data-visual-grammar="deep-field-locator">' +
    '<line x1="0" y1="' + (10 * scale).toFixed(1) + '" x2="' + width.toFixed(1) + '" y2="' + (10 * scale).toFixed(1) + '" stroke="' + t.line + '" stroke-width=".8" opacity=".72"/>' +
    '<line x1="' + (width * .12).toFixed(1) + '" y1="' + (22 * scale).toFixed(1) + '" x2="' + (width * .94).toFixed(1) + '" y2="' + (22 * scale).toFixed(1) + '" stroke="' + colorA + '" stroke-width="1" opacity=".48" stroke-dasharray="1 8">' +
      '<animate attributeName="stroke-dashoffset" values="0;-54" dur="' + (14 + index * .31).toFixed(1) + 's" repeatCount="indefinite"/>' +
    '</line>' +
    '<line x1="' + (width * .24).toFixed(1) + '" y1="' + (34 * scale).toFixed(1) + '" x2="' + (width * .82).toFixed(1) + '" y2="' + (34 * scale).toFixed(1) + '" stroke="' + colorB + '" stroke-width=".8" opacity=".34"/>' +
    '<circle cx="' + (width * .24).toFixed(1) + '" cy="' + (10 * scale).toFixed(1) + '" r="' + (2.2 * scale).toFixed(1) + '" fill="' + colorA + '">' +
      '<animate attributeName="opacity" values=".22;.9;.22" dur="' + (5.6 + index * .17).toFixed(1) + 's" repeatCount="indefinite"/>' +
    '</circle>' +
    '<circle cx="' + (width * .54).toFixed(1) + '" cy="' + (22 * scale).toFixed(1) + '" r="' + (1.8 * scale).toFixed(1) + '" fill="' + semanticColors.starWhite + '">' +
      '<animate attributeName="opacity" values=".18;1;.18" dur="' + (7.2 + (index % 5) * .56).toFixed(1) + 's" repeatCount="indefinite"/>' +
    '</circle>' +
    '<circle cx="' + (width * .78).toFixed(1) + '" cy="' + (34 * scale).toFixed(1) + '" r="' + (2.4 * scale).toFixed(1) + '" fill="' + colorB + '">' +
      '<animate attributeName="r" values="' + (1.6 * scale).toFixed(1) + ';' + (3.2 * scale).toFixed(1) + ';' + (1.6 * scale).toFixed(1) + '" dur="' + (6.8 + index * .13).toFixed(1) + 's" repeatCount="indefinite"/>' +
    '</circle>' +
    '<path d="M ' + (width * .38).toFixed(1) + ' 0 L ' + (width * .38).toFixed(1) + ' ' + height.toFixed(1) + '" stroke="' + t.line + '" stroke-width=".7" opacity=".44"/>' +
  '</g>';
};

const scanningVeil = (t, color, x, y, width, height, duration = 8) =>
  '<g opacity=".34" data-motion-detail="editorial-scan">' +
    '<defs><linearGradient id="scan-' + x + '-' + y + '" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="' + color + '" stop-opacity="0"/>' +
      '<stop offset=".5" stop-color="' + color + '" stop-opacity=".16"/>' +
      '<stop offset="1" stop-color="' + color + '" stop-opacity="0"/>' +
    '</linearGradient></defs>' +
    '<rect x="' + x + '" y="' + y + '" width="' + Math.max(72, width * .14) + '" height="' + height + '" fill="url(#scan-' + x + '-' + y + ')" opacity=".22">' +
      '<animate attributeName="x" values="' + x + ';' + (x + width - Math.max(72, width * .14)) + ';' + x + '" dur="' + (duration * 1.35).toFixed(1) + 's" repeatCount="indefinite"/>' +
    '</rect>' +
  '</g>';

const summarizeContributionWindow = (days, total) => {
  const counts = (days || []).map(day => Number(day.count || 0));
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
    activeDays: counts.filter(count => count > 0).length,
    maxDay: Math.max(0, ...counts),
    longestStreak
  };
};

const contributionSummary = summarizeContributionWindow(
  contributionDays,
  contributionCalendar.totalContributions
);
const previousContributionSummary = summarizeContributionWindow(
  previousContributionDays,
  previousContributionCalendar.totalContributions
);

const contributionCounts = contributionDays.map(day => day.count);
const contributionActiveDays = contributionSummary.activeDays;
const contributionMax = contributionSummary.maxDay;
const contributionLongestStreak = contributionSummary.longestStreak;

const contributionRhythmSvg = (themeName) => {
  const t = themes[themeName];
  const weeks = (contributionCalendar.weeks || []).slice(-53);
  const step = 15;
  const cell = 11;
  const startX = 76;
  const startY = 118;
  const levels = [
    t.ghost,
    semanticColors.green1,
    semanticColors.green2,
    semanticColors.green3,
    semanticColors.green4
  ];

  const activeCells = [];
  const squares = weeks.map((week, weekIndex) =>
    (week.contributionDays || []).map(day => {
      const count = Number(day.contributionCount || 0);
      const intensity = quantizeUnit(logRatio(count, contributionMax), 4);
      const row = Number(day.weekday || 0);
      const x = startX + weekIndex * step;
      const y = startY + row * step;
      if (intensity > 0) activeCells.push({ x, y, count, intensity });
      const pulse = intensity > 0 && (weekIndex + row) % 17 === 0
        ? '<animate attributeName="opacity" values=".64;1;.64" dur="' + (6.4 + (weekIndex % 9) * .37).toFixed(1) + 's" repeatCount="indefinite"/>'
        : '';
      return '<rect data-contribution-cell="1" x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell +
        '" rx="2.2" fill="' + levels[intensity] + '" opacity="' + (intensity ? '.92' : '.46') + '">' + pulse + '</rect>';
    }).join('')
  ).join('');

  const monthLabels = [];
  let previousMonth = -1;
  weeks.forEach((week, weekIndex) => {
    const firstDay = (week.contributionDays || [])[0];
    if (!firstDay?.date) return;
    const date = new Date(firstDay.date + 'T00:00:00Z');
    const month = date.getUTCMonth();
    if (month === previousMonth) return;
    previousMonth = month;
    monthLabels.push(
      '<text x="' + (startX + weekIndex * step) + '" y="106" fill="' + t.soft +
      '" font-family="Arial,Helvetica,sans-serif" font-size="12">' +
      date.toLocaleString('en',{month:'short',timeZone:'UTC'}) + '</text>'
    );
  });

  const weekdayLabels = [['M',1],['W',3],['F',5]].map(([label,weekday]) =>
    '<text x="61" y="' + (startY + Number(weekday) * step + 9) + '" fill="' + t.soft +
    '" font-family="Arial,Helvetica,sans-serif" font-size="12" text-anchor="end">' + label + '</text>'
  ).join('');

  const currentTotal = contributionSummary.total;
  const previousTotal = previousContributionSummary.total;
  const delta = currentTotal - previousTotal;
  const deltaPct = previousTotal > 0 ? (delta / previousTotal) * 100 : null;
  const deltaText = (delta >= 0 ? '+' : '') + delta;
  const pctText = deltaPct == null ? 'NEW BASELINE' : ((deltaPct >= 0 ? '+' : '') + deltaPct.toFixed(1) + '%');
  const activeDelta = contributionSummary.activeDays - previousContributionSummary.activeDays;

  const metrics = [
    ['CONTRIBUTIONS / 365D', currentTotal, semanticColors.cyan],
    ['ACTIVE DAYS / 365D', contributionSummary.activeDays, semanticColors.blueBright],
    ['LONGEST STREAK', contributionSummary.longestStreak + 'd', semanticColors.violet],
    ['PEAK DAY', contributionSummary.maxDay, semanticColors.teal]
  ].map(([label,value,color],i)=>{
    const x=888+(i%2)*148, y=118+Math.floor(i/2)*76;
    return '<g data-telemetry-metric="' + i + '">' +
      '<text x="' + x + '" y="' + y + '" fill="' + color + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="800" letter-spacing=".9">' + label + '</text>' +
      '<text x="' + x + '" y="' + (y+32) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="25" font-style="italic">' + xml(value) + '</text>' +
    '</g>';
  }).join('');

  const recent = activeCells.slice(-18);
  const spark = recent.map((p,i)=>{
    const x=888+i*13.5;
    const h=3 + logRatio(p.count, Math.max(1, contributionMax)) * 31;
    return '<line x1="' + x.toFixed(1) + '" y1="274" x2="' + x.toFixed(1) + '" y2="' + (274-h).toFixed(1) +
      '" stroke="' + levels[p.intensity] + '" stroke-width="5" stroke-linecap="round" opacity=".72"/>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="contribution-telemetry" data-motion-grammar="heatmap-pulse" width="1200" height="330" viewBox="0 0 1200 330">' +
    '<rect width="1200" height="330" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 330, 3, 'contrib') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700" letter-spacing="1.8">CONTRIBUTION TELEMETRY / 03</text>' +
    '<text x="64" y="76" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="27">365 days of public GitHub contribution evidence</text>' +
    monthLabels.join('') + weekdayLabels + squares +
    '<line x1="842" y1="100" x2="842" y2="292" stroke="' + t.line + '"/>' +
    metrics +
    '<text x="888" y="236" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="800" letter-spacing=".9">VS PREVIOUS 365D</text>' +
    '<text x="888" y="263" fill="' + (delta >= 0 ? semanticColors.teal : semanticColors.orange) + '" font-family="Georgia,Times New Roman,serif" font-size="20" font-style="italic">' + xml(deltaText) + '</text>' +
    '<text x="958" y="263" fill="' + t.muted + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="11">' + xml(pctText) + ' · ACTIVE ' + (activeDelta >= 0 ? '+' : '') + activeDelta + '</text>' +
    spark +
    '<line x1="64" y1="302" x2="1136" y2="302" stroke="' + t.line + '"/>' +
    '<text x="64" y="322" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" letter-spacing=".7">REAL GITHUB CALENDAR · LOG-SCALED INTENSITY · CURRENT VS PREVIOUS WINDOW</text>' +
    kineticGlyph(t, 3, 1080, 55, .5) +
    svgBrandMark(t, 1136, 318) +
  '</svg>';
};

const languageTerms = new Set(
  [...languageBytes.keys()].map(value => String(value).toLowerCase())
);

const stopWords = new Set([
  'about','after','also','and','are','based','build','built','code','data','engine',
  'engineering','for','from','github','into','its','making','more','open','opensource',
  'public','repo','repository','research','system','systems','that','the','their','this',
  'tool','tools','using','with'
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
      repoScores: new Map()
    });
  }

  const signal = topicSignals.get(slug);
  signal.score += weight;
  signal.repos.add(repo.name);
  signal.repoScores.set(
    repo.name,
    (signal.repoScores.get(repo.name) || 0) + weight
  );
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
  .map(signal => ({ ...signal, repoCount: signal.repos.size }))
  .sort((a, b) =>
    b.repoCount - a.repoCount ||
    b.score - a.score ||
    b.stars - a.stars ||
    b.latest - a.latest ||
    a.slug.localeCompare(b.slug)
  );

const contributorImpactByRepository = new Map(
  externalContributorProjects.map(item => [item.repository, item])
);
const impactAwareExternalContributions = externalContributions
  .map(item => {
    const project = contributorImpactByRepository.get(item.nameWithOwner);
    const eventCount = Number(item.total || 0);
    const impactScore = Number(project?.impactScore || 0);
    const selectionScore = impactScore > 0
      ? impactScore * (1 + Math.log2(eventCount + 1) * .08)
      : contributorPortfolioUsesAdoption
        ? 0
        : Math.log2(eventCount + 1);
    return {
      ...item,
      contributorImpactScore: impactScore,
      adoptionSignal: Number(project?.adoptionSignal || 0),
      selectionScore
    };
  })
  .filter(item => item.selectionScore > 0)
  .sort((a, b) =>
    b.selectionScore - a.selectionScore ||
    b.total - a.total ||
    a.nameWithOwner.localeCompare(b.nameWithOwner)
  );
const collaborationSelectionSource = impactAwareExternalContributions.length
  ? impactAwareExternalContributions
  : externalContributions;

const profileSelections = deriveProfileSelections({
  repositories: rankedRepos,
  repositoryWeightOf: repo =>
    Math.max(.01, repoSelectionScore(repo)) *
    (1 + Math.max(0, repositoryPresentationScore(repo)) / 10),
  languages: allLanguages,
  researchSignals: allResearchSignals,
  externalContributions: collaborationSelectionSource,
  contributorProjects: contributorPortfolioCandidates,
  collaborationPullRequests: recentCollaborationPullRequests,
  releases: allReleases,
  publications: orcidWorks,
  writing: writingItems,
  capacities: PROFILE_VIEW_CAPACITY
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

const repositoryFamilies = deriveRepositoryFamilies({
  repositories: sourceRepos,
  researchSignals: allResearchSignals,
  selectedSignalSlugs: researchSignals.map(signal => signal.slug),
  minSignalScore: 2.5
});

const portfolioRepos = [
  ...new Map(
    [...selectedRepos, ...recent]
      .filter(Boolean)
      .map(repo => [String(repo.name || repo.full_name || ''), repo])
  ).values()
].filter(repo => String(repo.name || repo.full_name || ''));

const profileSignals = deriveProfileSignals({
  languageWeights: [...languageBytes.values()],
  repositories: sourceRepos,
  externalContributions,
  contributionDays,
  previousContributionDays,
  researchSignals: allResearchSignals,
  starHistory
});

const domainMotionDna = deriveProfileMotionDNA({
  identity: username,
  signals: profileSignals,
  manifest: domainVisualManifest
});

const focusDomains = Object.entries(domainVisualManifest)
  .filter(([, spec]) => Boolean(spec?.stem))
  .map(([domain]) => domain);
const focusEnergies = focusDomains.map(domain =>
  Math.max(0, Math.min(1, Number(domainMotionDna?.[domain]?.energy || 0)))
);
const focusMin = focusEnergies.length ? Math.min(...focusEnergies) : 0;
const focusMax = focusEnergies.length ? Math.max(...focusEnergies) : 1;
const focusSpan = Math.max(.08, focusMax - focusMin);
const domainFocusWeights = Object.freeze(Object.fromEntries(
  focusDomains.map((domain, index) => {
    const normalized = Math.max(
      0,
      Math.min(1, (focusEnergies[index] - focusMin) / focusSpan)
    );
    return [domain, Number((.52 + normalized * .48).toFixed(4))];
  })
));
const domainFocusWeight = domain =>
  Number(domainFocusWeights?.[domain] ?? .72);

const motionSeconds = (dna, baseSeconds) =>
  Number(Number(baseSeconds || 1) * Number(dna?.durationScale || 1)).toFixed(1);

const scaledMotionPath = (points, scale = 1) =>
  points.map(([x, y]) =>
    (Number(x) * Number(scale || 1)).toFixed(1) + ' ' +
    (Number(y) * Number(scale || 1)).toFixed(1)
  ).join(';');

const viewportNormalizedDrifts = (drifts, parity) => {
  const sx = Number(parity?.mobileWidth || 1) / Math.max(1, Number(parity?.desktopWidth || 1));
  const sy = Number(parity?.mobileHeight || 1) / Math.max(1, Number(parity?.desktopHeight || 1));
  return (drifts || []).map(([x, y]) => [Number(x) * sx, Number(y) * sy]);
};

const motionDnaAttributes = (domain, dna) =>
  'data-motion-dna="' + domain + '" ' +
  'data-motion-dna-seed="' + String(dna?.seed || '') + '" ' +
  'data-motion-energy="' + Number(dna?.energy || 0).toFixed(3) + '"';

const latestBuildingRepo = sourceRepos[0] || null;
const latestShippingRelease = recentReleases[0] || null;
const selectedContributorProjectNames = new Set(
  displayContributorProjects.map(item => item.repository)
);
const latestSelectedContribution = recentCollaborationPullRequests.find(item =>
  selectedContributorProjectNames.has(item.repository)
) || null;
const contributorPortfolioFallback = [...displayContributorProjects]
  .filter(item => item.lastPullRequestUrl && item.lastPullRequestNumber)
  .sort((a, b) =>
    (Date.parse(b.lastMergedAt || '') || 0) - (Date.parse(a.lastMergedAt || '') || 0)
  )[0] || null;
const latestContribution = latestSelectedContribution ||
  (contributorPortfolioFallback ? {
    repository: contributorPortfolioFallback.repository,
    number: Number(contributorPortfolioFallback.lastPullRequestNumber || 0),
    title: contributorPortfolioFallback.lastPullRequestTitle || '',
    url: contributorPortfolioFallback.lastPullRequestUrl || '',
    occurredAt: contributorPortfolioFallback.lastMergedAt || '',
    state: 'MERGED'
  } : null) ||
  displayCollaborationPullRequests[0] ||
  null;

const canonicalProfileSite = (() => {
  const raw = String(profileAuthority.blog || '').trim();
  if (!raw) return null;
  const normalized = /^https?:\/\//i.test(raw)
    ? raw
    : 'https://' + raw.replace(/^\/+/, '');
  try {
    const parsed = new URL(normalized);
    return Object.freeze({
      url: parsed.toString(),
      host: parsed.hostname.replace(/^www\./, '') || parsed.toString()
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
        stars: Number(latestBuildingRepo.stargazers_count || 0)
      }
    : null,
  shipping: latestShippingRelease
    ? {
        repository: latestShippingRelease.repo,
        tag: latestShippingRelease.tag || '',
        name: latestShippingRelease.name || latestShippingRelease.tag || '',
        url: latestShippingRelease.url || '',
        publishedAt: latestShippingRelease.published_at || '',
        prerelease: Boolean(latestShippingRelease.prerelease)
      }
    : null,
  contributing: latestContribution
    ? {
        repository: latestContribution.repository,
        number: Number(latestContribution.number || 0),
        title: latestContribution.title || '',
        url: latestContribution.url || '',
        occurredAt: latestContribution.occurredAt || '',
        state: latestContribution.state || ''
      }
    : null,
  site: canonicalProfileSite
};

const profileData = {
  schemaVersion: PROFILE_DATA_SCHEMA_VERSION,
  snapshotHash,
  identity: profileAuthority,
  now: currentNow,
  visualModel: {
    signals: profileSignals,
    motionDna: Object.fromEntries(Object.entries(domainMotionDna).map(([domain, dna]) => [
      domain,
      {
        seed: dna.seed,
        energy: Number(dna.energy.toFixed(6)),
        amplitudeScale: Number(dna.amplitudeScale.toFixed(6)),
        durationScale: Number(dna.durationScale.toFixed(6)),
        composition: dna.composition
      }
    ])),
    focus: {
      policy: 'relative-domain-energy-v1',
      weights: domainFocusWeights
    },
    languageColorAuthority: {
      source: LANGUAGE_COLOR_CATALOG_URL,
      mode: languageColorCatalogMode,
      catalogHash: languageColorCatalogHash,
      colors: Object.fromEntries(
        allLanguages.map(([name]) => [name, languageColor(name)])
      )
    },
    selection: {
      policy: 'adaptive-coverage-v1',
      diagnostics: profileSelections.diagnostics,
      systems: selectedRepos.map(repo => repo.name),
      languages: languages.map(([name]) => name),
      researchSignals: researchSignals.map(signal => signal.slug),
      recentRepositories: recent.map(repo => repo.name),
      portfolioRepositories: portfolioRepos.map(repo => repo.name),
      contributorProjects: displayContributorProjects.map(item => item.repository),
      collaborationRepositories: displayExternalContributions.map(item => item.nameWithOwner),
      collaborationPullRequests: displayCollaborationPullRequests.map(item => [item.repository, item.number]),
      releases: recentReleases.map(item => [item.repo, item.tag]),
      publications: displayOrcidWorks.map(item => item.putCode || item.doi || item.url || item.title),
      writing: displayWriting.map(item => item.url || item.title),
      longView: longViewRepos.map(repo => repo.name)
    }
  },
  repositories: {
    checked: snapshotRows.length,
    source: sourceRepos.map(repo => ({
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
      license: repo.license?.spdx_id || ''
    })),
    selected: selectedRepos.map(repo => repo.name),
    recent: recent.map(repo => repo.name),
    totals
  },
  contributions: {
    current: {
      from: contributionFrom.toISOString(),
      to: contributionTo.toISOString(),
      summary: contributionSummary,
      days: contributionSnapshot.days
    },
    previous: {
      from: previousContributionFrom.toISOString(),
      to: previousContributionTo.toISOString(),
      summary: previousContributionSummary,
      days: previousContributionSnapshot.days
    },
    collaboration: {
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
        projects: externalContributorProjects.map(item => ({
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
          impactScore: item.impactScore
        }))
      },
      repositories: externalContributions.map(item => ({
        repository: item.nameWithOwner,
        url: item.url,
        language: item.language,
        languageColor: item.languageColor,
        stars: item.stars,
        commits: item.commits,
        pullRequests: item.pullRequests,
        reviews: item.reviews,
        total: item.total
      })),
      recentPullRequests: recentCollaborationPullRequests
    }
  },
  languages: allLanguages.map(([name, bytes, percent]) => ({
    name,
    bytes,
    percent: Number(percent.toFixed(6))
  })),
  researchSignals: allResearchSignals.map(signal => ({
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
        score: Number(score.toFixed(6))
      }))
  })),
  publications: orcidWorks,
  writing: writingAuthority,
  achievements: githubAchievements,
  releases: allReleases,
  stars: {
    history: starHistory
  },
  provenance: {
    githubUser: `https://api.github.com/users/${encodeURIComponent(username)}`,
    githubRepositories: `https://api.github.com/users/${encodeURIComponent(username)}/repos`,
    githubOrganizations: `https://api.github.com/users/${encodeURIComponent(username)}/orgs`,
    githubMergedPullRequests: 'https://api.github.com/search/issues?q=' + encodeURIComponent(contributorSearchQuery),
    githubGraphql: 'https://api.github.com/graphql',
    githubProfileHtml: 'https://github.com/' + encodeURIComponent(username),
    profileWebsite: canonicalProfileWebsite || null,
    writingFeed: writingAuthority.feedUrl || null,
    githubLanguageColors: LANGUAGE_COLOR_CATALOG_URL,
    orcidWorks: orcidId
      ? `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`
      : null,
    generatedBy: 'scripts/update-profile.mjs'
  }
};


const artisticWordmarkSvg = (t, x, y, width = 620, mobile = false) => {
  const login = profileAuthority.login || username;
  const fontSize = mobile ? 80 : 116;
  const height = mobile ? 100 : 132;
  const scriptStack = 'Snell Roundhand,Segoe Script,URW Chancery L,Apple Chancery,Brush Script MT,cursive';
  return '<g data-wordmark="artistic" data-wordmark-light="cold-stellar">' +
    '<path d="M ' + x + ' ' + (y + height * .76) +
      ' C ' + (x + width * .16) + ' ' + (y + height * .94) + ', ' +
      (x + width * .55) + ' ' + (y + height * .98) + ', ' +
      (x + width) + ' ' + (y + height * .70) + '" fill="none" stroke="' +
      semanticColors.blueBright + '" stroke-width="' + (mobile ? 1.7 : 2.0) +
      '" stroke-linecap="round" opacity=".28">' +
      '<animate attributeName="stroke-dasharray" values="0 1400;420 980;0 1400" dur="14s" repeatCount="indefinite"/>' +
    '</path>' +
    '<text x="' + x + '" y="' + (y + height * .68) + '" fill="' + semanticColors.starWhite +
      '" font-family="' + scriptStack + '" font-size="' + fontSize +
      '" font-style="italic" font-weight="500" letter-spacing="-2.8" textLength="' +
      width + '" lengthAdjust="spacingAndGlyphs">' + xml(login) + '</text>' +
    '<text x="' + (x + 2) + '" y="' + (y + height * .68 - 2) + '" fill="none" stroke="' +
      semanticColors.warmWhite + '" stroke-width=".62" opacity=".13" font-family="' +
      scriptStack + '" font-size="' + fontSize +
      '" font-style="italic" font-weight="500" letter-spacing="-2.8" textLength="' +
      width + '" lengthAdjust="spacingAndGlyphs">' + xml(login) + '</text>' +
  '</g>';
};

const galaxyNoise = seed => {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
};

const spiralGalaxySvg = (cx, cy, scale, colorA, colorB, phase = 0, density = 22) => {
  const stars = [];
  const dust = [];
  const arms = 3 + (Math.round(phase * 10) % 2);

  for (let arm = 0; arm < arms; arm += 1) {
    for (let step = 0; step < density; step += 1) {
      if ((step + arm * 3) % 12 === 0 && step > 4) continue;
      const seed = arm * 97 + step * 17 + Math.round(phase * 100);
      const n1 = galaxyNoise(seed + 1);
      const n2 = galaxyNoise(seed + 7);
      const angle = phase + arm * (Math.PI * 2 / arms) + step * .295 + (n1 - .5) * .18;
      const radius = (4.5 + Math.pow(step + 1, 1.15) * 4.15) * scale;
      const radialJitter = (n2 - .5) * 9.2 * scale;
      const tangentJitter = (galaxyNoise(seed + 13) - .5) * 7.8 * scale;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = cx + cos * (radius + radialJitter) - sin * tangentJitter;
      const y = cy + (sin * (radius + radialJitter) + cos * tangentJitter) * .43;
      const size = Math.max(.38, (1.52 - step * .021 + n1 * .76) * Math.max(.42, scale));
      const palette = [colorA, semanticColors.starWhite, colorB, semanticColors.blueBright];
      const fill = palette[(step + arm * 2) % palette.length];
      const opacity = Math.max(.09, .68 - step * .016 + n2 * .10);
      stars.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' +
        size.toFixed(2) + '" fill="' + fill + '" opacity="' + opacity.toFixed(2) + '"/>');
    }
  }

  for (let i = 0; i < density * 2; i += 1) {
    const n1 = galaxyNoise(i * 31 + phase * 101);
    const n2 = galaxyNoise(i * 47 + phase * 73);
    const angle = phase + n1 * Math.PI * 2;
    const radius = (16 + Math.sqrt(n2) * 92) * scale;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius * .42;
    const r = (.24 + galaxyNoise(i * 59 + 4) * .54) * Math.max(.5, scale);
    dust.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(2) +
      '" fill="' + (i % 6 ? colorA : semanticColors.starWhite) + '" opacity="' +
      (.07 + n1 * .16).toFixed(2) + '"/>');
  }

  return '<g data-cosmic-scale="galaxy" data-galaxy-morphology="spiral" data-galaxy-render="asymmetric-stellar-dust">' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (116 * scale).toFixed(1) +
      '" ry="' + (48 * scale).toFixed(1) + '" fill="' + colorA + '" opacity=".018"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (61 * scale).toFixed(1) +
      '" ry="' + (23 * scale).toFixed(1) + '" fill="' + colorB + '" opacity=".03"/>' +
    dust.join('') + stars.join('') +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (12 * scale).toFixed(1) +
      '" fill="' + semanticColors.warmWhite + '" opacity=".045"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (6.4 * scale).toFixed(1) +
      '" fill="' + semanticColors.starWhite + '" opacity=".79">' +
      '<animate attributeName="opacity" values=".60;.90;.60" dur="11.8s" repeatCount="indefinite"/>' +
    '</circle>' +
  '</g>';
};

const edgeOnGalaxySvg = (cx, cy, scale, angle = -18, warm = false) => {
  const body = warm ? semanticColors.amber : semanticColors.blueBright;
  const core = warm ? semanticColors.warmWhite : semanticColors.starWhite;
  return '<g data-cosmic-scale="galaxy" data-galaxy-morphology="edge-on" transform="rotate(' + angle + ' ' + cx + ' ' + cy + ')">' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (86 * scale).toFixed(1) + '" ry="' + (15 * scale).toFixed(1) + '" fill="' + body + '" opacity=".09"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (55 * scale).toFixed(1) + '" ry="' + (8.5 * scale).toFixed(1) + '" fill="' + core + '" opacity=".25"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (19 * scale).toFixed(1) + '" ry="' + (10 * scale).toFixed(1) + '" fill="' + semanticColors.warmWhite + '" opacity=".52"/>' +
    '<line x1="' + (cx - 72 * scale).toFixed(1) + '" y1="' + cy + '" x2="' + (cx + 72 * scale).toFixed(1) + '" y2="' + cy + '" stroke="' + cosmicTheme.bg + '" stroke-width="' + Math.max(.8, 2.6 * scale).toFixed(1) + '" opacity=".72"/>' +
  '</g>';
};

const ellipticalGalaxySvg = (cx, cy, scale, angle = 12, warm = true) => {
  const body = warm ? semanticColors.amber : semanticColors.blue;
  return '<g data-cosmic-scale="galaxy" data-galaxy-morphology="elliptical" transform="rotate(' + angle + ' ' + cx + ' ' + cy + ')">' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (38 * scale).toFixed(1) + '" ry="' + (27 * scale).toFixed(1) + '" fill="' + body + '" opacity=".10"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (21 * scale).toFixed(1) + '" ry="' + (15 * scale).toFixed(1) + '" fill="' + semanticColors.warmWhite + '" opacity=".22"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (5.2 * scale).toFixed(1) + '" fill="' + semanticColors.starWhite + '" opacity=".68"/>' +
  '</g>';
};

const irregularGalaxySvg = (cx, cy, scale, color = semanticColors.cyan, phase = 0) => {
  const knots = Array.from({ length: 9 }, (_, i) => {
    const a = phase + i * .83;
    const r = (5 + (i % 4) * 7) * scale;
    const x = cx + Math.cos(a) * r * (1 + (i % 3) * .22);
    const y = cy + Math.sin(a) * r * .66;
    const rr = Math.max(.55, (2.5 - i * .11) * scale);
    return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + rr.toFixed(1) +
      '" fill="' + (i % 3 === 0 ? semanticColors.starWhite : color) + '" opacity="' +
      (.24 + (i % 4) * .11).toFixed(2) + '"/>';
  }).join('');
  return '<g data-cosmic-scale="galaxy" data-galaxy-morphology="irregular">' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (31 * scale).toFixed(1) + '" ry="' + (20 * scale).toFixed(1) + '" fill="' + color + '" opacity=".045"/>' +
    knots +
  '</g>';
};

const deepFieldPopulationSvg = (x0, y0, width, height, count, seedOffset = 0) => {
  const kinds = ['compact','edge-on','elliptical','irregular'];
  return Array.from({ length: count }, (_, i) => {
    const n1 = galaxyNoise(seedOffset + i * 31 + 1);
    const n2 = galaxyNoise(seedOffset + i * 47 + 7);
    const n3 = galaxyNoise(seedOffset + i * 71 + 11);
    const x = x0 + n1 * width;
    const y = y0 + n2 * height;
    const scale = .42 + n3 * .82;
    const angle = -64 + galaxyNoise(seedOffset + i * 89 + 19) * 128;
    const kind = kinds[(i * 3 + seedOffset) % kinds.length];
    const warm = i % 9 === 0 || i % 17 === 0;
    const color = warm
      ? (i % 2 ? semanticColors.redShift : semanticColors.amber)
      : [semanticColors.blue, semanticColors.blueBright, semanticColors.cyan, semanticColors.violet][i % 4];

    if (kind === 'edge-on') {
      return '<g data-deep-field-object="edge-on" transform="rotate(' + angle.toFixed(1) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')">' +
        '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="' + (7.8 * scale).toFixed(1) + '" ry="' + (1.45 * scale).toFixed(1) + '" fill="' + color + '" opacity=".46"/>' +
        '<line x1="' + (x - 6.4 * scale).toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (x + 6.4 * scale).toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="' + cosmicTheme.bg + '" stroke-width="' + (.55 * scale).toFixed(2) + '" opacity=".62"/>' +
      '</g>';
    }
    if (kind === 'elliptical') {
      return '<g data-deep-field-object="elliptical" transform="rotate(' + angle.toFixed(1) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')">' +
        '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="' + (4.8 * scale).toFixed(1) + '" ry="' + (3.2 * scale).toFixed(1) + '" fill="' + color + '" opacity=".42"/>' +
        '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (.9 * scale).toFixed(2) + '" fill="' + semanticColors.warmWhite + '" opacity=".52"/>' +
      '</g>';
    }
    if (kind === 'irregular') {
      return '<g data-deep-field-object="irregular">' +
        '<circle cx="' + (x - 2.4 * scale).toFixed(1) + '" cy="' + (y + .8 * scale).toFixed(1) + '" r="' + (1.25 * scale).toFixed(2) + '" fill="' + color + '" opacity=".44"/>' +
        '<circle cx="' + (x + 1.9 * scale).toFixed(1) + '" cy="' + (y - 1.1 * scale).toFixed(1) + '" r="' + (1.6 * scale).toFixed(2) + '" fill="' + semanticColors.starWhite + '" opacity=".38"/>' +
        '<circle cx="' + (x + 3.8 * scale).toFixed(1) + '" cy="' + (y + 1.7 * scale).toFixed(1) + '" r="' + (.9 * scale).toFixed(2) + '" fill="' + color + '" opacity=".34"/>' +
      '</g>';
    }
    return '<g data-deep-field-object="compact">' +
      '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="' + (2.6 * scale).toFixed(1) + '" ry="' + (1.8 * scale).toFixed(1) + '" fill="' + color + '" opacity=".48" transform="rotate(' + angle.toFixed(1) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>' +
    '</g>';
  }).join('');
};

const meteorShowerSvg = (width, height, count = 4, seedOffset = 0) =>
  Array.from({ length: count }, (_, i) => {
    const seed = seedOffset + i * 71;
    const x = Math.round(width * (.18 + galaxyNoise(seed + 1) * .70));
    const y = Math.round(height * (.04 + galaxyNoise(seed + 7) * .34));
    const dx = Math.round(110 + galaxyNoise(seed + 13) * 170);
    const dy = Math.round(38 + galaxyNoise(seed + 19) * 92);
    const trail = Math.round(30 + galaxyNoise(seed + 23) * 42);
    const dur = (9.5 + galaxyNoise(seed + 29) * 10.5).toFixed(1);
    const delay = (-galaxyNoise(seed + 31) * Number(dur)).toFixed(1);
    const color = i % 4 === 0 ? semanticColors.cyan : semanticColors.starWhite;
    return '<g transform="translate(' + x + ' ' + y + ')" data-meteor="' + i + '">' +
      '<g opacity="0">' +
        '<line x1="0" y1="0" x2="' + (-trail) + '" y2="' + (-trail * .34).toFixed(1) + '" stroke="' + color + '" stroke-width="' + (i % 3 === 0 ? '1.35' : '.85') + '" stroke-linecap="round" opacity=".82"/>' +
        '<circle cx="0" cy="0" r="' + (i % 3 === 0 ? '1.7' : '1.1') + '" fill="' + semanticColors.starWhite + '"/>' +
        '<animate attributeName="opacity" values="0;0;.94;.64;0;0" keyTimes="0;.06;.10;.20;.30;1" dur="' + dur + 's" begin="' + delay + 's" repeatCount="indefinite"/>' +
        '<animateTransform attributeName="transform" type="translate" values="0 0;0 0;' + dx + ' ' + dy + ';' + dx + ' ' + dy + '" keyTimes="0;.08;.28;1" dur="' + dur + 's" begin="' + delay + 's" repeatCount="indefinite"/>' +
      '</g>' +
    '</g>';
  }).join('');

const cosmicDustLayerSvg = (width, height, count = 34, seedOffset = 0) => {
  const points = Array.from({ length: count }, (_, i) => {
    const seed = seedOffset + i * 43;
    const x = 18 + galaxyNoise(seed + 1) * (width - 36);
    const y = 12 + galaxyNoise(seed + 7) * (height - 24);
    const r = .28 + galaxyNoise(seed + 13) * .92;
    const opacity = .06 + galaxyNoise(seed + 17) * .26;
    const fill = i % 11 === 0 ? semanticColors.cyan : i % 17 === 0 ? semanticColors.blueBright : semanticColors.starWhite;
    return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r.toFixed(2) + '" fill="' + fill + '" opacity="' + opacity.toFixed(2) + '">' +
      (i % 7 === 0 ? '<animate attributeName="opacity" values="' + (opacity*.35).toFixed(2) + ';' + Math.min(.72,opacity+.26).toFixed(2) + ';' + (opacity*.35).toFixed(2) + '" dur="' + (12+i%9).toFixed(1) + 's" repeatCount="indefinite"/>' : '') +
    '</circle>';
  }).join('');
  return '<g data-cosmic-dust="foreground" opacity=".88">' + points +
    '<animateTransform attributeName="transform" type="translate" values="0 0;3 -2;0 0" dur="74s" repeatCount="indefinite"/>' +
  '</g>';
};

const portfolioSpiralPoints = (cx, cy, armIndex, pointCount = 25, maxRadius = 222, flatten = .52, turns = 1.82) => {
  const start = armIndex * Math.PI / 2 + .24;
  return Array.from({ length: pointCount }, (_, i) => {
    const t = i / Math.max(1, pointCount - 1);
    const angle = start + t * Math.PI * Number(turns || 1.82);
    const radius = 22 + Math.pow(t, .92) * maxRadius;
    return [
      cx + Math.cos(angle) * radius,
      cy + Math.sin(angle) * radius * flatten
    ];
  });
};

const smoothPathFromPoints = points => {
  if (!points.length) return '';
  let d = 'M ' + points[0][0].toFixed(1) + ' ' + points[0][1].toFixed(1);
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const mx = (prev[0] + cur[0]) / 2;
    const my = (prev[1] + cur[1]) / 2;
    d += ' Q ' + prev[0].toFixed(1) + ' ' + prev[1].toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1);
  }
  const last = points.at(-1);
  d += ' L ' + last[0].toFixed(1) + ' ' + last[1].toFixed(1);
  return d;
};

const profileHeaderSvg = (themeName) => {
  const t = cosmicTheme;
  const dna = domainMotionDna.hero;
  const composition = dna?.composition || {};
  const motionAmplitude = Number(dna?.amplitudeScale || 1);
  const rotationDirection = Number(composition.rotationDirection || 1) >= 0 ? 1 : -1;
  const heroStarCount = Math.round((226 + 92 * Number(composition.starDensity || .68)) * PROFILE_COSMIC_DENSITY.hero.desktopStarScale);
  const heroDustCount = Math.round(30 + 28 * Number(composition.dustDensity || .68));
  const heroGlow = Math.max(.38, Math.min(.82, Number(composition.glow || .58)));
  const heroFlatten = Math.max(.46, Math.min(.70, Number(composition.eccentricity || .56)));
  const heroAngle = Number(composition.baseRotation || 0);
  const mainGalaxyX = 1014 + (Number(composition.centerX || .5) - .5) * 116;
  const mainGalaxyY = 174 + (Number(composition.centerY || .5) - .5) * 108;
  const displayName = profileAuthority.name || profileAuthority.login || username;
  const heroBioLines = wrapDisplayLines(
    profileAuthority.bio || '',
    46,
    2
  );

  const stars = animatedStarfieldSvg(1200, 500, heroStarCount, 17, {
    id: 'hero-desktop',
    opacityScale: 1,
    twinkleEvery: 8,
    drifts: dna?.drifts || domainVisualManifest.hero.drifts,
    durations: dna?.durations || domainVisualManifest.hero.durations,
    motion: 'cinematic-depth-drift'
  });

  const deepField = deepFieldPopulationSvg(666, 20, 516, 438, PROFILE_COSMIC_DENSITY.hero.desktopDeepFieldObjects, 19);
  const heroSupportNebulae = supportNebulaFieldSvg(1200, 500, 117, 'hero', PROFILE_COSMIC_DENSITY.hero.desktopSupportNebulae, {
    colorA: semanticColors.violet,
    colorB: semanticColors.blueBright,
    colorC: semanticColors.deepBlue,
    opacityScale: 1.12,
    xMinRatio: .46,
    xMaxRatio: .995,
    yMinRatio: .06,
    yMaxRatio: .94
  });
  const meteorField = meteorShowerSvg(1200, 500, 4 + quantizeUnit(dna?.energy || .5, 3), 101);
  const foregroundDust = cosmicDustLayerSvg(1200, 500, heroDustCount, 211);
  const galaxyField =
    '<g opacity="' + (.78 + heroGlow * .22).toFixed(3) + '" data-hero-primary-galaxy="procedural">' +
      spiralGalaxySvg(mainGalaxyX, mainGalaxyY, 1.10 + heroGlow * .16, semanticColors.blueBright, semanticColors.violet, .18 + heroFlatten * .08, heroAngle) +
    '</g>' +
    '<g opacity=".74" data-hero-secondary-population="procedural">' +
      edgeOnGalaxySvg(mainGalaxyX - 154, mainGalaxyY + 174, .54 + heroFlatten * .14, heroAngle - 24, false) +
      ellipticalGalaxySvg(mainGalaxyX + 102, mainGalaxyY + 182, .56 + heroGlow * .12, heroAngle + 18, true) +
      irregularGalaxySvg(mainGalaxyX - 242, mainGalaxyY + 66, .54 + heroGlow * .12, semanticColors.cyan, .68 + heroGlow * .20) +
      spiralGalaxySvg(mainGalaxyX - 326, Math.min(438, mainGalaxyY + 118), .28 + heroGlow * .07, semanticColors.blue, semanticColors.cyan, .54 + heroFlatten * .12, heroAngle - 9) +
      edgeOnGalaxySvg(mainGalaxyX - 342, Math.max(66, mainGalaxyY - 48), .29 + heroFlatten * .07, heroAngle + 22, false) +
    '</g>' +
    '<g opacity=".54" data-hero-background-population="procedural">' +
      spiralGalaxySvg(mainGalaxyX + 112, Math.max(64, mainGalaxyY - 92), .20 + heroGlow * .08, semanticColors.indigo, semanticColors.blueBright, .30 + heroFlatten * .12, heroAngle + 13) +
      edgeOnGalaxySvg(mainGalaxyX - 18, Math.min(450, mainGalaxyY + 270), .20 + heroFlatten * .08, heroAngle + 31, true) +
      ellipticalGalaxySvg(mainGalaxyX - 180, Math.max(62, mainGalaxyY - 98), .22 + heroGlow * .08, heroAngle - 28, false) +
      irregularGalaxySvg(mainGalaxyX + 12, Math.max(52, mainGalaxyY - 142), .24 + heroGlow * .06, semanticColors.blueBright, .92) +
      spiralGalaxySvg(mainGalaxyX - 306, Math.max(52, mainGalaxyY - 126), .16 + heroGlow * .05, semanticColors.violet, semanticColors.starWhite, .78, heroAngle + 32) +
      ellipticalGalaxySvg(Math.min(1172, mainGalaxyX + 176), Math.min(438, mainGalaxyY + 96), .18 + heroGlow * .05, heroAngle - 8, false) +
      edgeOnGalaxySvg(mainGalaxyX - 92, Math.min(466, mainGalaxyY + 244), .16 + heroFlatten * .05, heroAngle - 36, false) +
    '</g>';



  return '<svg xmlns="http://www.w3.org/2000/svg" data-source-theme="' + themeName +
    '" ' + motionDnaAttributes('hero', dna) + ' data-visual-grammar="cinematic-deep-field-banner" data-motion-grammar="' + domainVisualManifest.hero.motion + '" ' +
    'data-cosmic-palette="observational-deep-space" data-warm-accent-policy="minor-galaxy-populations" ' +
    'data-tonal-transition="embedded-wave-to-editorial" data-hero-content="identity-only" data-hero-fact-scope="identity-and-purpose" width="1200" height="500" viewBox="0 0 1200 500">' +
    '<defs>' +
      '<linearGradient id="headerAccent" x1="0" y1="0" x2="1" y2="0">' +
        '<stop offset="0" stop-color="' + semanticColors.deepBlue + '"/>' +
        '<stop offset=".32" stop-color="' + semanticColors.blue + '"/>' +
        '<stop offset=".62" stop-color="' + semanticColors.blueBright + '"/>' +
        '<stop offset="1" stop-color="' + semanticColors.cyan + '"/>' +
      '</linearGradient>' +
      '<radialGradient id="nebulaA" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.violet + '" stop-opacity=".11"/>' +
        '<stop offset=".46" stop-color="' + semanticColors.deepBlue + '" stop-opacity=".060"/>' +
        '<stop offset="1" stop-color="' + semanticColors.deepBlue + '" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="nebulaB" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.blueBright + '" stop-opacity=".085"/>' +
        '<stop offset=".56" stop-color="' + semanticColors.cyan + '" stop-opacity=".032"/>' +
        '<stop offset="1" stop-color="' + semanticColors.cyan + '" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="heroCoreGlow" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.starWhite + '" stop-opacity=".72"/>' +
        '<stop offset=".20" stop-color="' + semanticColors.blueBright + '" stop-opacity=".28"/>' +
        '<stop offset=".56" stop-color="' + semanticColors.deepBlue + '" stop-opacity=".08"/>' +
        '<stop offset="1" stop-color="' + semanticColors.deepBlue + '" stop-opacity="0"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<rect width="1200" height="500" fill="' + cosmicTheme.bg + '"/>' +
    volumetricNebulaSvg(1200, 500, 17, 'hero', {
      intensity: 1.24,
      focusWeight: 1,
      motionAmplitude: motionAmplitude * 1.90,
      durationScale: .54,
      centerX: mainGalaxyX / 1200,
      centerY: mainGalaxyY / 500,
      colorA: semanticColors.violet,
      colorB: semanticColors.blueBright,
      colorC: semanticColors.deepBlue
    }) +
    heroSupportNebulae +
    stars +
    foregroundDust +
    '<circle cx="' + mainGalaxyX.toFixed(1) + '" cy="' + mainGalaxyY.toFixed(1) + '" r="' + (78 + heroGlow * 30).toFixed(1) + '" fill="url(#heroCoreGlow)" opacity="' + (.28 + heroGlow * .28).toFixed(3) + '" data-hero-core-glow="procedural">' +
      '<animate attributeName="r" values="' + (72 + heroGlow * 22).toFixed(1) + ';' + (90 + heroGlow * 30).toFixed(1) + ';' + (72 + heroGlow * 22).toFixed(1) + '" dur="' + motionSeconds(dna, 19) + 's" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="' + (.18 + heroGlow * .16).toFixed(3) + ';' + (.34 + heroGlow * .28).toFixed(3) + ';' + (.18 + heroGlow * .16).toFixed(3) + '" dur="' + motionSeconds(dna, 23) + 's" repeatCount="indefinite"/>' +
    '</circle>' +
    meteorField +
    '<g data-nebula-layer="hero-violet" data-nebula-parallax="visible" data-composition-dna="live">' +
      '<ellipse cx="' + (mainGalaxyX - 28).toFixed(1) + '" cy="' + (mainGalaxyY + 14).toFixed(1) + '" rx="' + (304 + heroGlow * 58).toFixed(1) + '" ry="' + (132 + heroFlatten * 82).toFixed(1) + '" fill="url(#nebulaA)" transform="rotate(' + (heroAngle - 15).toFixed(1) + ' ' + (mainGalaxyX - 28).toFixed(1) + ' ' + (mainGalaxyY + 14).toFixed(1) + ')" opacity="' + (.20 + heroGlow * .28).toFixed(3) + '">' +
        '<animate attributeName="opacity" values=".30;.82;.36;.30" dur="9.5s" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="300;390;324;300" dur="11.5s" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="148;218;166;148" dur="13s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[-46,-18],[54,30],[-24,42],[-46,-18]], motionAmplitude) + '" dur="' + motionSeconds(dna, 13) + 's" repeatCount="indefinite"/>' +
      '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 ' + mainGalaxyX.toFixed(1) + ' ' + mainGalaxyY.toFixed(1) + ';' + (rotationDirection * 360) + ' ' + mainGalaxyX.toFixed(1) + ' ' + mainGalaxyY.toFixed(1) + '" dur="' + motionSeconds(dna, 54) + 's" repeatCount="indefinite" additive="sum"/>' +
    '</g>' +
    '<g data-nebula-layer="hero-cyan" data-nebula-parallax="visible" data-composition-dna="live">' +
      '<ellipse cx="' + (mainGalaxyX - 92).toFixed(1) + '" cy="' + Math.min(408, mainGalaxyY + 198).toFixed(1) + '" rx="' + (284 + heroGlow * 54).toFixed(1) + '" ry="' + (84 + heroFlatten * 58).toFixed(1) + '" fill="url(#nebulaB)" transform="rotate(' + (heroAngle + 12).toFixed(1) + ' ' + (mainGalaxyX - 92).toFixed(1) + ' ' + Math.min(408, mainGalaxyY + 198).toFixed(1) + ')" opacity="' + (.14 + heroGlow * .22).toFixed(3) + '">' +
        '<animate attributeName="opacity" values=".20;.66;.24;.20" dur="11s" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="292;374;314;292" dur="13s" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="96;146;108;96" dur="12.5s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[38,16],[-56,-28],[26,-40],[38,16]], motionAmplitude) + '" dur="' + motionSeconds(dna, 15) + 's" repeatCount="indefinite"/>' +
      '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 ' + mainGalaxyX.toFixed(1) + ' ' + mainGalaxyY.toFixed(1) + ';' + (rotationDirection * -360) + ' ' + mainGalaxyX.toFixed(1) + ' ' + mainGalaxyY.toFixed(1) + '" dur="' + motionSeconds(dna, 68) + 's" repeatCount="indefinite" additive="sum"/>' +
    '</g>' +
    '<g data-deep-field-motion="parallax-drift">' +
      deepField +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[0,0],[-14,8],[8,-6],[0,0]], motionAmplitude) + '" dur="' + motionSeconds(dna, 32) + 's" repeatCount="indefinite"/>' +
    '</g>' +
    '<g data-prominent-field-motion="slow-drift">' +
      galaxyField +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[0,0],[11,-7],[-7,5],[0,0]], motionAmplitude) + '" dur="' + motionSeconds(dna, 38) + 's" repeatCount="indefinite"/>' +
    '</g>' +
    artisticWordmarkSvg(t, 50, 34, 638, false) +
    '<text x="66" y="194" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="3.2">' + xml(displayName.toUpperCase()) + '</text>' +
    '<line x1="66" y1="218" x2="690" y2="218" stroke="url(#headerAccent)" stroke-width="1.35" opacity=".66"><animate attributeName="x2" values="280;690;280" dur="11.5s" repeatCount="indefinite"/></line>' +
    heroBioLines.map((line, index) =>
      '<text x="66" y="' + (256 + index * 30) + '" fill="' + (index === 0 ? t.ink : semanticColors.blueBright) +
      '" font-family="Georgia,Times New Roman,serif" font-size="21"' +
      (index === 1 ? ' font-style="italic"' : '') + '>' + xml(line) + '</text>'
    ).join('') +
    '<g data-hero-identity-vector="x-zero-aleph-infinity">' +
      '<text x="66" y="330" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">IDENTITY VECTOR</text>' +
      '<line x1="66" y1="362" x2="650" y2="362" stroke="url(#headerAccent)" stroke-width=".9" opacity=".48"/>' +
      '<circle cx="76" cy="362" r="3.6" fill="' + semanticColors.blueBright + '"/>' +
      '<circle cx="266" cy="362" r="3.6" fill="' + semanticColors.cyan + '"/>' +
      '<circle cx="456" cy="362" r="3.6" fill="' + semanticColors.violet + '"/>' +
      '<circle cx="646" cy="362" r="3.6" fill="' + semanticColors.teal + '"/>' +
      '<text x="76" y="354" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="21" font-style="italic" text-anchor="middle">X</text>' +
      '<text x="266" y="354" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="21" font-style="italic" text-anchor="middle">0</text>' +
      '<text x="456" y="354" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="21" font-style="italic" text-anchor="middle">ℵ₀</text>' +
      '<text x="646" y="354" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="21" font-style="italic" text-anchor="middle">∞</text>' +
      '<text x="358" y="394" fill="' + t.muted + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9" letter-spacing="1.4" text-anchor="middle">UNKNOWN → ZERO → ALEPH → INFINITY</text>' +
    '</g>' +
    '<text x="1136" y="34" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" text-anchor="end" letter-spacing="1.8">PROFILE / 00 · DEEP FIELD</text>' +
    '<line x1="64" y1="418" x2="1136" y2="418" stroke="' + t.line + '"/>' +
    '<text x="1136" y="478" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="end">DEEP UNIVERSE · NEBULAE · METEORS · STELLAR DUST · DEEP FIELD</text>' +
  '</svg>';
};

const galaxyPortfolioSvg = (themeName) => {
  const t = cosmicTheme;
  const dna = domainMotionDna.galaxy;
  const composition = dna?.composition || {};
  const motionAmplitude = Number(dna?.amplitudeScale || 1);
  const cx = 600 + (Number(composition.centerX || .5) - .5) * 118;
  const cy = 324 + (Number(composition.centerY || .5) - .5) * 86;
  const galaxyFlatten = Math.max(.46, Math.min(.66, Number(composition.eccentricity || .54)));
  const galaxyTurns = 1.56 + Math.max(.40, Math.min(.74, Number(composition.armTwist || .55))) * .56;
  const rotationDirection = Number(composition.rotationDirection || 1) >= 0 ? 1 : -1;
  const starCount = Math.round((166 + 58 * Number(composition.starDensity || .68)) * PROFILE_COSMIC_DENSITY.galaxy.desktopStarScale);
  const dustCount = Math.round(24 + 22 * Number(composition.dustDensity || .68));
  const glowStrength = Math.max(.38, Math.min(.82, Number(composition.glow || .58)));
  const haloAngle = Number(composition.baseRotation || 0);
  const armColors = [
    semanticColors.blueBright,
    semanticColors.cyan,
    semanticColors.violet,
    semanticColors.teal
  ];

  // Galaxy is the portfolio map only. Research composition, language share,
  // activity, collaboration and impact metrics have their own semantic owners.
  const selectedNames = new Set(selectedRepos.map(repo => String(repo.name || repo.full_name || '')));
  const projects = portfolioRepos.map((repo, index) => ({
    repo,
    index,
    label: String(repo.name || repo.full_name || 'repository'),
    primary: selectedNames.has(String(repo.name || repo.full_name || ''))
  }));
  const sectors = Array.from({ length: 4 }, (_, armIndex) => ({
    name: 'ORBIT ' + String(armIndex + 1).padStart(2, '0'),
    color: armColors[armIndex],
    items: projects.filter((_, index) => index % 4 === armIndex)
  }));

  const stars = animatedStarfieldSvg(1200, 640, starCount, 311, {
    id: 'galaxy-desktop',
    opacityScale: .86,
    twinkleEvery: 9,
    drifts: dna?.drifts || domainVisualManifest.galaxy.drifts,
    durations: dna?.durations || domainVisualManifest.galaxy.durations,
    motion: 'spiral-parallax'
  });
  const galaxyDeepField = deepFieldPopulationSvg(74, 94, 1052, 470, PROFILE_COSMIC_DENSITY.galaxy.desktopDeepFieldObjects, 337);
  const galaxySupportNebulae = supportNebulaFieldSvg(1200, 640, 223, 'galaxy', PROFILE_COSMIC_DENSITY.galaxy.desktopSupportNebulae, {
    colorA: semanticColors.deepBlue,
    colorB: semanticColors.violet,
    colorC: semanticColors.blue,
    opacityScale: 1.06,
    xMinRatio: .08,
    xMaxRatio: .96,
    yMinRatio: .10,
    yMaxRatio: .90
  });

  const armPaths = sectors.map((sector, armIndex) => {
    const pts = portfolioSpiralPoints(cx, cy, armIndex, 27, 250, galaxyFlatten, galaxyTurns);
    const path = smoothPathFromPoints(pts);
    const particles = [8,14,20,25].map((idx,p) => {
      const pt = pts[Math.min(idx,pts.length-1)];
      return '<circle cx="' + pt[0].toFixed(1) + '" cy="' + pt[1].toFixed(1) + '" r="' + (1.2+p*.25).toFixed(2) +
        '" fill="' + sector.color + '" opacity="' + (.34+p*.08).toFixed(2) + '"/>';
    }).join('');
    return '<g data-galaxy-arm="' + sector.name.toLowerCase().replaceAll(' ', '-') + '">' +
      '<path d="' + path + '" fill="none" stroke="' + sector.color + '" stroke-width="' + (1.55-armIndex*.12).toFixed(2) + '" opacity=".11"/>' +
      '<path d="' + path + '" fill="none" stroke="' + sector.color + '" stroke-width=".60" opacity=".22" stroke-dasharray="1 10">' +
        '<animate attributeName="stroke-dashoffset" values="0;-88" dur="' + motionSeconds(dna, 18 + armIndex * 3.2) + 's" repeatCount="indefinite"/>' +
      '</path>' +
      particles +
    '</g>';
  }).join('');

  const dustLanes = sectors.map((sector, armIndex) => {
    const pts = portfolioSpiralPoints(cx, cy, armIndex, 27, 250, galaxyFlatten, galaxyTurns);
    const path = smoothPathFromPoints(pts);
    return '<g data-galaxy-dust-lane="' + sector.name.toLowerCase().replaceAll(' ', '-') + '">' +
      '<path d="' + path + '" fill="none" stroke="' + cosmicTheme.bg + '" stroke-width="8.6" opacity=".46"/>' +
      '<path d="' + path + '" fill="none" stroke="' + semanticColors.deepBlue + '" stroke-width="2.6" opacity=".16"/>' +
    '</g>';
  }).join('');

  const projectBodies = projects.map((project, i) => {
    const armIndex = i % 4;
    const pts = portfolioSpiralPoints(cx, cy, armIndex, 29, 252, galaxyFlatten, galaxyTurns);
    const pointIndex = Math.min(pts.length - 2, 9 + Math.floor(i / 4) * 5 + (i % 4));
    const point = pts[pointIndex];
    const radius = project.primary ? 6.2 : 4.1;
    const color = armColors[armIndex];
    return '<g data-project-body="' + i + '" data-project-role="' + (project.primary ? 'selected' : 'supporting') + '">' +
      (project.primary
        ? '<circle cx="' + point[0].toFixed(1) + '" cy="' + point[1].toFixed(1) + '" r="' + (radius + 3.8).toFixed(1) +
          '" fill="none" stroke="' + color + '" stroke-width=".7" opacity=".24"><animate attributeName="opacity" values=".10;.34;.10" dur="' +
          (8.4 + i * .37).toFixed(1) + 's" repeatCount="indefinite"/></circle>'
        : '') +
      '<circle cx="' + point[0].toFixed(1) + '" cy="' + point[1].toFixed(1) + '" r="' + radius.toFixed(1) +
        '" fill="' + color + '" opacity="' + (project.primary ? '.90' : '.62') + '">' +
        '<title>' + xml(project.label) + '</title>' +
        '<animate attributeName="opacity" values="' + (project.primary ? '.62;.96;.62' : '.42;.72;.42') +
          '" dur="' + (7.0 + i * .29).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>';
  }).join('');

  const rotatingDust = '<g data-galaxy-rotation="slow-spiral">' +
    sectors.map((sector,armIndex) => {
      const pts = portfolioSpiralPoints(cx,cy,armIndex,19,214,Math.max(.44,galaxyFlatten-.03),galaxyTurns);
      return pts.slice(4).map((pt,i) =>
        '<circle cx="' + pt[0].toFixed(1) + '" cy="' + pt[1].toFixed(1) + '" r="' + (.45+(i%4)*.22).toFixed(2) + '" fill="' + sector.color + '" opacity="' + (.09+(i%5)*.035).toFixed(2) + '"/>'
      ).join('');
    }).join('') +
    '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy + '" to="' + (rotationDirection * 360) + ' ' + cx + ' ' + cy + '" dur="' + motionSeconds(dna, 104) + 's" repeatCount="indefinite"/>' +
  '</g>';

  const rawGalaxyLabels = sectors.flatMap((sector, armIndex) => {
    const pts = portfolioSpiralPoints(cx, cy, armIndex, 27, 250, galaxyFlatten, galaxyTurns);
    const indices = [11, 15, 19, 23];
    return sector.items.slice(0, 4).map((item, i) => {
      const point = pts[indices[i]];
      return {
        sector,
        armIndex,
        item,
        itemIndex: i,
        point,
        onRight: point[0] >= cx
      };
    });
  });

  const spreadGalaxyLabels = onRight => {
    const minY = 168;
    const maxY = 482;
    const minGap = 39;
    const rows = rawGalaxyLabels
      .filter(item => item.onRight === onRight)
      .sort((a, b) => a.point[1] - b.point[1])
      .map(item => ({ ...item, labelY: item.point[1] }));

    let cursor = minY;
    for (const row of rows) {
      row.labelY = Math.max(row.labelY, cursor);
      cursor = row.labelY + minGap;
    }
    cursor = maxY;
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      rows[i].labelY = Math.min(rows[i].labelY, cursor);
      cursor = rows[i].labelY - minGap;
    }
    cursor = minY;
    for (const row of rows) {
      row.labelY = Math.max(row.labelY, cursor);
      cursor = row.labelY + minGap;
    }
    return rows;
  };

  const resolvedGalaxyLabels = [
    ...spreadGalaxyLabels(false),
    ...spreadGalaxyLabels(true)
  ];

  const sectorDataLabels = resolvedGalaxyLabels.map(row => {
    const { sector, armIndex, item, itemIndex: i, point: p, onRight, labelY } = row;
    const lx = p[0] + (onRight ? 28 : -28);
    const tx = lx + (onRight ? 8 : -8);
    const anchor = onRight ? 'start' : 'end';
    const labelFontSize = adaptiveFontSize(item.label, 10.5, 8.8, 14, 0.17);
    return '<g data-galaxy-data-node="' + sector.name.toLowerCase().replaceAll(' ', '-') + '-' + i +
      '" data-project-name="' + xml(item.label) + '" data-label-layout="collision-aware-v1" data-label-side="' + (onRight ? 'right' : 'left') +
      '" data-label-y="' + labelY.toFixed(1) + '">' +
      '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (3.6+i*.35).toFixed(1) + '" fill="' + sector.color + '" opacity=".88">' +
        '<animate attributeName="r" values="' + (2.8+i*.25).toFixed(1) + ';' + (4.5+i*.35).toFixed(1) + ';' + (2.8+i*.25).toFixed(1) + '" dur="' + (5.8+i*.7+armIndex*.4).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<line x1="' + p[0].toFixed(1) + '" y1="' + p[1].toFixed(1) + '" x2="' + lx.toFixed(1) + '" y2="' + labelY.toFixed(1) + '" stroke="' + sector.color + '" stroke-width=".65" opacity=".42"/>' +
      '<text x="' + tx.toFixed(1) + '" y="' + (labelY-4).toFixed(1) + '" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="' + labelFontSize.toFixed(1) + '" font-weight="700" text-anchor="' + anchor + '">' + xml(item.label) + '</text>' +
      '<text x="' + tx.toFixed(1) + '" y="' + (labelY+11).toFixed(1) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.2" text-anchor="' + anchor + '">' + (item.primary ? 'SELECTED' : 'PUBLIC SOURCE') + '</text>' +
    '</g>';
  }).join('');

  const sectorTitles = sectors.map((sector, armIndex) => {
    const titlePos = [
      [92,116,'start'],[1108,116,'end'],[92,548,'start'],[1108,548,'end']
    ][armIndex];
    return '<text x="' + titlePos[0] + '" y="' + titlePos[1] + '" fill="' + sector.color + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="800" letter-spacing="1.8" text-anchor="' + titlePos[2] + '">' + sector.name + '</text>';
  }).join('');

  const nebulaFilaments = [0, 1, 2].map(index => {
    const angle = haloAngle + [0, 41, -33][index];
    const rx = 286 + index * 56 + glowStrength * 42;
    const ry = 82 + index * 27 + galaxyFlatten * 24;
    const color = [semanticColors.blueBright, semanticColors.violet, semanticColors.cyan][index];
    const opacity = (.055 + glowStrength * .035 - index * .006).toFixed(3);
    const dash = (index + 1) + ' ' + (18 + index * 7);
    return '<ellipse data-nebula-filament="' + index + '" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) +
      '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) + '" fill="none" stroke="' + color +
      '" stroke-width="' + (.7 - index * .08).toFixed(2) + '" opacity="' + opacity +
      '" stroke-dasharray="' + dash + '" transform="rotate(' + angle.toFixed(1) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')">' +
        '<animate attributeName="stroke-dashoffset" values="0;' + (rotationDirection * -144) + '" dur="' +
          motionSeconds(dna, 46 + index * 17) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values="' + (Number(opacity) * .55).toFixed(3) + ';' +
          (Number(opacity) * 1.55).toFixed(3) + ';' + (Number(opacity) * .55).toFixed(3) +
          '" dur="' + motionSeconds(dna, 29 + index * 8) + 's" repeatCount="indefinite"/>' +
      '</ellipse>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="640" viewBox="0 0 1200 640" ' + motionDnaAttributes('galaxy', dna) +
    ' data-visual-grammar="live-galaxy-portfolio" data-motion-grammar="' + domainVisualManifest.galaxy.motion +
    '" data-data-authority="github-live" data-galaxy-content="portfolio-only" data-galaxy-fact-scope="repository-identity" data-galaxy-structure="' +
    domainVisualManifest.galaxy.structure + '" data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '">' +
    '<defs>' +
      '<radialGradient id="portfolioCore" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.starWhite + '" stop-opacity=".92"/>' +
        '<stop offset=".12" stop-color="' + semanticColors.blueBright + '" stop-opacity=".56"/>' +
        '<stop offset=".40" stop-color="' + semanticColors.violet + '" stop-opacity=".17"/>' +
        '<stop offset="1" stop-color="' + semanticColors.deepBlue + '" stop-opacity="0"/>' +
      '</radialGradient>' +
      '<radialGradient id="portfolioNebula" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.deepBlue + '" stop-opacity=".16"/>' +
        '<stop offset=".58" stop-color="' + semanticColors.violet + '" stop-opacity=".055"/>' +
        '<stop offset="1" stop-color="' + semanticColors.violet + '" stop-opacity="0"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<rect width="1200" height="640" fill="' + t.bg + '"/>' +
    volumetricNebulaSvg(1200, 640, 23, 'galaxy', {
      intensity: 1.18,
      focusWeight: .98,
      motionAmplitude: motionAmplitude * 1.46,
      durationScale: .72,
      centerX: cx / 1200,
      centerY: cy / 640,
      colorA: semanticColors.deepBlue,
      colorB: semanticColors.violet,
      colorC: semanticColors.blue
    }) +
    galaxySupportNebulae +
    stars +
    galaxyDeepField +
    '<g data-nebula-layer="galaxy-halo" data-nebula-parallax="visible" data-composition-dna="live">' +
      '<ellipse cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" rx="' + (410 + glowStrength * 62).toFixed(1) +
        '" ry="' + (178 + galaxyFlatten * 78).toFixed(1) + '" fill="url(#portfolioNebula)" opacity="' +
        (.42 + glowStrength * .34).toFixed(3) + '" transform="rotate(' + haloAngle.toFixed(1) + ' ' +
        cx.toFixed(1) + ' ' + cy.toFixed(1) + ')">' +
        '<animate attributeName="opacity" values="' + (.28 + glowStrength * .18).toFixed(3) + ';' +
          (.50 + glowStrength * .34).toFixed(3) + ';' + (.31 + glowStrength * .18).toFixed(3) +
          '" dur="' + motionSeconds(dna, 24) + 's" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[-18,-8],[24,12],[-10,18],[-18,-8]], motionAmplitude) + '" dur="' + motionSeconds(dna, 20) + 's" repeatCount="indefinite"/>' +
      '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 ' +
        cx.toFixed(1) + ' ' + cy.toFixed(1) + ';' + (rotationDirection * 360) + ' ' + cx.toFixed(1) + ' ' +
        cy.toFixed(1) + '" dur="' + motionSeconds(dna, 56) + 's" repeatCount="indefinite" additive="sum"/>' +
    '</g>' +
    nebulaFilaments +
    cosmicDustLayerSvg(1200,640,dustCount,719) +
    meteorShowerSvg(1200,640,3,811) +
    rotatingDust +
    dustLanes +
    armPaths +
    projectBodies +
    '<g data-galaxy-core="' + domainVisualManifest.galaxy.core + '" transform="rotate(-10 ' + cx + ' ' + cy + ')">' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="112" ry="54" fill="url(#portfolioCore)" opacity=".62">' +
        '<animate attributeName="rx" values="104;118;104" dur="23s" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="50;58;50" dur="29s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="30" ry="9" fill="' + semanticColors.warmWhite + '" opacity=".90">' +
        '<animate attributeName="opacity" values=".68;.96;.68" dur="7.8s" repeatCount="indefinite"/>' +
      '</ellipse>' +
    '</g>' +
    '<text x="' + cx + '" y="' + (cy-3) + '" fill="' + cosmicTheme.bg + '" font-family="Georgia,Times New Roman,serif" font-size="16" font-weight="700" text-anchor="middle">X</text>' +
    '<text x="' + cx + '" y="' + (cy+42) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="17" font-style="italic" text-anchor="middle">' + xml(profileAuthority.login || username) + '</text>' +
    '<text x="' + cx + '" y="' + (cy+62) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="middle">PORTFOLIO CORE</text>' +
    sectorDataLabels +
    sectorTitles +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">PORTFOLIO GALAXY / 00A</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Selected work as one living project galaxy</text>' +
    '<text x="1136" y="580" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="end">LIVE REPOSITORY DATA → ADAPTIVE PROJECT ORBITS · NO MANUAL MAP</text>' +
  '</svg>';
};

const mobileGalaxyPortfolioSvg = (themeName) => {
  const t = cosmicTheme;
  const dna = domainMotionDna.galaxy;
  const composition = dna?.composition || {};
  const motionAmplitude = Number(dna?.amplitudeScale || 1);
  const cx = 360 + (Number(composition.centerX || .5) - .5) * 72;
  const cy = 320 + (Number(composition.centerY || .5) - .5) * 60;
  const mobileFlatten = Math.max(.52,Math.min(.70,Number(composition.eccentricity || .58)+.05));
  const mobileTurns = 1.52 + Math.max(.40,Math.min(.74,Number(composition.armTwist || .55))) * .54;
  const rotationDirection = Number(composition.rotationDirection || 1) >= 0 ? 1 : -1;
  const mobileStarCount = Math.round((88 + 42 * Number(composition.starDensity || .68)) * PROFILE_COSMIC_DENSITY.galaxy.mobileStarScale);
  const mobileDustCount = Math.round(14 + 14 * Number(composition.dustDensity || .68));
  const mobileGlow = Math.max(.38,Math.min(.82,Number(composition.glow || .58)));
  const armColors = [semanticColors.blueBright, semanticColors.cyan, semanticColors.violet, semanticColors.teal];
  const selectedNames = new Set(selectedRepos.map(repo => String(repo.name || repo.full_name || '')));
  const projects = portfolioRepos.map((repo,index) => ({
    repo,
    index,
    label: String(repo.name || repo.full_name || 'repository'),
    primary: selectedNames.has(String(repo.name || repo.full_name || ''))
  }));
  const sectors = Array.from({length:4},(_,armIndex) => ({
    name:'ORBIT ' + String(armIndex + 1).padStart(2,'0'),
    color:armColors[armIndex],
    items:projects.filter((_,index) => index % 4 === armIndex)
  }));
  const stars = animatedStarfieldSvg(720,730,mobileStarCount,517,{
    id:'galaxy-mobile',
    opacityScale:.86,
    twinkleEvery:8,
    drifts:viewportNormalizedDrifts(dna?.drifts || domainVisualManifest.galaxy.drifts, PROFILE_CROSS_DEVICE_PARITY.galaxy),
    durations:dna?.durations || domainVisualManifest.galaxy.durations,
    motion:'spiral-parallax-mobile'
  });
  const galaxyDeepField = deepFieldPopulationSvg(38, 102, 644, 540, PROFILE_COSMIC_DENSITY.galaxy.mobileDeepFieldObjects, 557);
  const galaxySupportNebulae = supportNebulaFieldSvg(720, 730, 523, 'galaxy-mobile', PROFILE_COSMIC_DENSITY.galaxy.mobileSupportNebulae, {
    mobile: true,
    colorA: semanticColors.deepBlue,
    colorB: semanticColors.violet,
    colorC: semanticColors.blue,
    opacityScale: 1.08,
    xMinRatio: .10,
    xMaxRatio: .98,
    yMinRatio: .14,
    yMaxRatio: .92
  });

  const mobileProjectBodies = projects.map((project,i) => {
    const armIndex = i % 4;
    const pts = portfolioSpiralPoints(cx,cy,armIndex,21,202,mobileFlatten,mobileTurns);
    const p = pts[Math.min(pts.length-2,9+Math.floor(i/4)*5+(i%4))];
    const radius = project.primary ? 5.6 : 3.8;
    const color = sectors[armIndex].color;
    return '<g data-mobile-project-body="' + i + '" data-project-role="' + (project.primary?'selected':'supporting') + '">' +
      (project.primary ? '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (radius+3.2).toFixed(1) +
        '" fill="none" stroke="' + color + '" stroke-width=".7" opacity=".22"/>' : '') +
      '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + radius.toFixed(1) + '" fill="' + color +
        '" opacity="' + (project.primary?'.90':'.60') + '"><title>' + xml(project.label) + '</title>' +
        '<animate attributeName="opacity" values="' + (project.primary?'.60;.96;.60':'.40;.70;.40') + '" dur="' + (6.4+i*.4).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle></g>';
  }).join('');

  const mobileDustLanes = sectors.map((sector,armIndex) => {
    const pts = portfolioSpiralPoints(cx,cy,armIndex,19,210,mobileFlatten,mobileTurns);
    const path = smoothPathFromPoints(pts);
    return '<g data-galaxy-dust-lane="' + sector.name.toLowerCase().replaceAll(' ','-') + '">' +
      '<path d="' + path + '" fill="none" stroke="' + cosmicTheme.bg + '" stroke-width="6.4" opacity=".44"/>' +
      '<path d="' + path + '" fill="none" stroke="' + semanticColors.deepBlue + '" stroke-width="2.0" opacity=".14"/>' +
    '</g>';
  }).join('');

  const arms = sectors.map((sector,armIndex) => {
    const pts = portfolioSpiralPoints(cx,cy,armIndex,19,210,mobileFlatten,mobileTurns);
    const path = smoothPathFromPoints(pts);
    const anchors = [pts[11],pts[15]];
    const labels = sector.items.slice(0,2).map((item,i) => {
      const p = anchors[i];
      const right = p[0] >= cx;
      const lx = p[0] + (right?15:-15);
      const anchor = right?'start':'end';
      const labelFontSize = adaptiveFontSize(item.label, 12, 8.4, 13, 0.24);
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4" fill="' + sector.color + '">' +
        '<animate attributeName="opacity" values=".38;1;.38" dur="' + (5.4+i+armIndex*.4).toFixed(1) + 's" repeatCount="indefinite"/></circle>' +
        '<text data-project-name="' + xml(item.label) + '" data-full-label="' + xml(item.label) + '" x="' + (lx+(right?6:-6)).toFixed(1) + '" y="' + (p[1]+4).toFixed(1) +
        '" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="' + labelFontSize.toFixed(1) + '" font-weight="700" text-anchor="' + anchor + '">' +
        xml(item.label) + '</text>';
    }).join('');
    return '<g data-mobile-galaxy-arm="' + sector.name.toLowerCase().replaceAll(' ','-') + '">' +
      '<path d="' + path + '" fill="none" stroke="' + sector.color + '" stroke-width=".9" opacity=".17" stroke-dasharray="1 9">' +
        '<animate attributeName="stroke-dashoffset" values="0;-64" dur="' + motionSeconds(dna,17+armIndex*3) + 's" repeatCount="indefinite"/></path>' +
      labels +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="730" viewBox="0 0 720 730" ' + motionDnaAttributes('galaxy', dna) +
    ' data-mobile-surface="galaxy" data-visual-grammar="live-galaxy-portfolio" data-motion-grammar="' + domainVisualManifest.galaxy.motion +
    '" data-galaxy-content="portfolio-only" data-galaxy-fact-scope="repository-identity" data-galaxy-structure="' +
    domainVisualManifest.galaxy.structure + '" data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '">' +
    '<defs><radialGradient id="mobilePortfolioCore" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="' + semanticColors.starWhite +
      '" stop-opacity=".92"/><stop offset=".18" stop-color="' + semanticColors.blueBright + '" stop-opacity=".46"/><stop offset=".62" stop-color="' +
      semanticColors.deepBlue + '" stop-opacity=".10"/><stop offset="1" stop-color="' + semanticColors.deepBlue +
      '" stop-opacity="0"/></radialGradient><radialGradient id="mobilePortfolioNebula" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="' +
      semanticColors.deepBlue + '" stop-opacity=".18"/><stop offset=".58" stop-color="' + semanticColors.violet +
      '" stop-opacity=".06"/><stop offset="1" stop-color="' + semanticColors.violet + '" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="720" height="730" fill="' + t.bg + '"/>' +
    volumetricNebulaSvg(720, 730, 23, 'galaxy', {
      mobile: true,
      intensity: 1.10,
      focusWeight: .96,
      motionAmplitude: motionAmplitude * 1.22,
      durationScale: .70,
      centerX: cx / 720,
      centerY: cy / 730,
      colorA: semanticColors.deepBlue,
      colorB: semanticColors.violet,
      colorC: semanticColors.blue
    }) +
    galaxySupportNebulae +
    stars +
    galaxyDeepField +
    '<g data-nebula-layer="galaxy-halo" data-nebula-parallax="visible" data-composition-dna="live">' +
      '<ellipse cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" rx="' + (250+mobileGlow*48).toFixed(1) +
        '" ry="' + (118+mobileFlatten*62).toFixed(1) + '" fill="url(#mobilePortfolioNebula)" opacity="' +
        (.38+mobileGlow*.32).toFixed(3) + '" transform="rotate(' + Number(composition.baseRotation || 0).toFixed(1) + ' ' +
        cx.toFixed(1) + ' ' + cy.toFixed(1) + ')">' +
        '<animate attributeName="opacity" values="' + (.26+mobileGlow*.16).toFixed(3) + ';' + (.46+mobileGlow*.30).toFixed(3) + ';' +
          (.28+mobileGlow*.16).toFixed(3) + '" dur="' + motionSeconds(dna,23) + 's" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[-12,-6],[16,10],[-8,14],[-12,-6]], motionAmplitude) +
        '" dur="' + motionSeconds(dna,20) + 's" repeatCount="indefinite"/>' +
      '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 ' + cx.toFixed(1) + ' ' + cy.toFixed(1) +
        ';' + (rotationDirection*360) + ' ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + '" dur="' + motionSeconds(dna,82) +
        's" repeatCount="indefinite" additive="sum"/>' +
    '</g>' +
    cosmicDustLayerSvg(720,730,mobileDustCount,931) + meteorShowerSvg(720,730,2,997) +
    '<g data-galaxy-rotation="slow-spiral">' +
      sectors.map((sector,armIndex) => portfolioSpiralPoints(cx,cy,armIndex,15,174,Math.max(.50,mobileFlatten-.03),mobileTurns).slice(3)
        .map((p,i) => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (.5+(i%3)*.25).toFixed(2) +
          '" fill="' + sector.color + '" opacity=".20"/>').join('')).join('') +
      '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy + '" to="' + (rotationDirection*360) + ' ' +
        cx + ' ' + cy + '" dur="' + motionSeconds(dna,108) + 's" repeatCount="indefinite"/>' +
    '</g>' +
    mobileDustLanes +
    arms +
    mobileProjectBodies +
    '<g data-galaxy-core="' + domainVisualManifest.galaxy.core + '" transform="rotate(-10 ' + cx + ' ' + cy + ')">' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="76" ry="38" fill="url(#mobilePortfolioCore)" opacity=".66">' +
        '<animate attributeName="rx" values="70;82;70" dur="24s" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="34;42;34" dur="30s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="20" ry="7" fill="' + semanticColors.warmWhite + '" opacity=".90">' +
        '<animate attributeName="opacity" values=".70;.96;.70" dur="8.2s" repeatCount="indefinite"/>' +
      '</ellipse>' +
    '</g>' +
    '<text x="' + cx + '" y="' + (cy+5) + '" fill="' + cosmicTheme.bg + '" font-family="Georgia,Times New Roman,serif" font-size="15" font-weight="700" text-anchor="middle">X</text>' +
    '<text x="34" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">PORTFOLIO GALAXY</text>' +
    '<text x="34" y="80" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">One living map of selected work</text>' +
    '<text x="34" y="676" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">ADAPTIVE PROJECT ORBITS · LIVE REPOSITORY DATA</text>' +
  '</svg>';
};

const researchAtlasSvg = (themeName) => {
  const t = themes[themeName];
  const matrixRepos = fitBySpacing(rankedRepos, 276, 46);
  const matrixSignals = fitBySpacing(researchSignals, 760, 90);

  const left = 72;
  const top = 190;
  const labelWidth = 260;
  const matrixX = left + labelWidth;
  const colStep = matrixSignals.length > 1
    ? Math.min(96, Math.floor(760 / Math.max(1, matrixSignals.length - 1)))
    : 96;
  const rowStep = 46;
  const height = Math.max(360, top + matrixRepos.length * rowStep + 72);

  const signalMax = new Map(
    matrixSignals.map(signal => [
      signal.slug,
      Math.max(1, ...matrixRepos.map(repo => signal.repoScores.get(repo.name) || 0))
    ])
  );

  const columnGuides = matrixSignals.map((signal, i) => {
    const x = matrixX + i * colStep;
    return `
      <line x1="${x}" y1="${top - 16}" x2="${x}" y2="${top + Math.max(0, matrixRepos.length - 1) * rowStep + 14}" stroke="${t.line}"/>
      <text transform="translate(${x + 4} ${top - 28}) rotate(-38)"
        fill="${signalColor(i)}"
        font-family="Arial,Helvetica,sans-serif"
        font-size="10"
        font-weight="700"
        letter-spacing=".5">${xml(titleCaseTopic(signal.slug))}</text>`;
  }).join('');

  const rows = matrixRepos.map((repo, rowIndex) => {
    const y = top + rowIndex * rowStep;
    const meta = repo.language || '';

    const dots = matrixSignals.map((signal, colIndex) => {
      const score = signal.repoScores.get(repo.name) || 0;
      const x = matrixX + colIndex * colStep;
      if (!score) {
        return `<circle cx="${x}" cy="${y}" r="3" fill="${t.ghost}" stroke="${t.line}"/>`;
      }

      const normalized = Math.min(1, score / signalMax.get(signal.slug));
      const radius = 4 + normalized * 4;
      const fill = signalColor(colIndex);
      const opacity = .42 + normalized * .58;

      return `<circle cx="${x}" cy="${y}" r="${radius.toFixed(1)}" fill="${fill}" opacity="${opacity.toFixed(2)}">
        <animate attributeName="r" values="${radius.toFixed(1)};${(radius + .8).toFixed(1)};${radius.toFixed(1)}" dur="${(3 + colIndex * .18 + rowIndex * .08).toFixed(2)}s" repeatCount="indefinite"/>
      </circle>`;
    }).join('');

    return `
      <line x1="${left}" y1="${y + 22}" x2="1136" y2="${y + 22}" stroke="${t.line}"/>
      <text x="${left}" y="${y - 2}" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="16">${xml(repo.name)}</text>
      <text x="${left}" y="${y + 13}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing=".5">${xml(meta)}</text>
      ${dots}`;
  }).join('');

  const footerY = height - 22;

  return `<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="${domainVisualManifest.research.visual}" data-motion-grammar="${domainVisualManifest.research.motion}" width="1200" height="${height}" viewBox="0 0 1200 ${height}">
    <rect width="1200" height="${height}" fill="${t.bg}"/>
    ${cosmicEditorialAtmosphereSvg(t, 1, height, 'research')}
    <text x="64" y="42" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">RESEARCH RELATIONS / 01</text>
    <text x="64" y="78" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="30">Repository × research signal matrix</text>
    <text x="64" y="102" fill="${t.muted}" font-family="Arial,Helvetica,sans-serif" font-size="10">Derived from public repository topics, names, descriptions, and code-language context.</text>
    <line x1="64" y1="118" x2="1136" y2="118" stroke="${t.line}"/>
    ${columnGuides}
    ${rows}
    ${scanningVeil(t, semanticColors.violet, matrixX - 16, top - 18, 790, Math.max(90, matrixRepos.length * rowStep + 28), 9)}
    ${kineticGlyph(t, 1, 1080, 60, .55)}
    ${sectionChrome(t, 1, height, 'research')}
    <text x="64" y="${footerY}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing="1.1">LARGER / DARKER DOT = STRONGER REPOSITORY-SIGNAL RELATION · NO MANUAL DOMAIN LIST</text>
    ${svgBrandMark(t, 1136, footerY)}
  </svg>`;
};

const researchMosaicSvg = (themeName) => {
  const t = themes[themeName];
  const items = researchSignals;
  const total = Math.max(
    1,
    items.reduce((sum, item) => sum + Math.max(.1, Number(item.score || item.repoCount || 0)), 0)
  );
  const left = 64;
  const right = 1136;
  const width = right - left;
  const top = 138;
  const rowHeight = 104;
  const gap = 8;
  const rows = [items.filter((_, i) => i % 2 === 0), items.filter((_, i) => i % 2 === 1)];

  const rowSvg = rows.map((row, rowIndex) => {
    const weights = row.map(item =>
      Math.max(.1, Number(item.score || item.repoCount || 0))
    );
    const available = width - gap * Math.max(0, row.length - 1);
    const minWidth = Math.min(104, available / Math.max(1, row.length));

    const fixed = new Set();
    let remainingWidth = available;
    let remainingWeight = weights.reduce((sum, value) => sum + value, 0);

    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < row.length; i++) {
        if (fixed.has(i)) continue;
        const proportional = remainingWeight > 0
          ? remainingWidth * (weights[i] / remainingWeight)
          : remainingWidth / Math.max(1, row.length - fixed.size);
        if (proportional < minWidth) {
          fixed.add(i);
          remainingWidth -= minWidth;
          remainingWeight -= weights[i];
          changed = true;
        }
      }
    }

    const widths = weights.map((weight, i) => {
      if (fixed.has(i)) return minWidth;
      if (remainingWeight <= 0) {
        return remainingWidth / Math.max(1, row.length - fixed.size);
      }
      return remainingWidth * (weight / remainingWeight);
    });

    let x = left;
    return row.map((item, i) => {
      const bounded = Math.max(1, widths[i]);
      const y = top + rowIndex * (rowHeight + gap);
      const color = signalColor(rowIndex * 5 + i);
      const label = compactText(titleCaseTopic(item.slug), 18);
      const repos = Number(item.repoCount || 0);
      const block =
        '<g>' +
          '<rect data-signal-tile="1" x="' + x.toFixed(1) + '" y="' + y + '" width="' + Math.max(1, bounded).toFixed(1) +
            '" height="' + rowHeight + '" rx="16" fill="' + color + '" fill-opacity=".12" stroke="' + color + '" stroke-opacity=".55">' +
            '<animate attributeName="fill-opacity" values=".08;.18;.08" dur="' + (4.2 + i * .41 + rowIndex * .6).toFixed(2) + 's" repeatCount="indefinite"/>' +
          '</rect>' +
          '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="0" height="' + rowHeight +
            '" rx="16" fill="' + color + '" fill-opacity=".09">' +
            '<animate attributeName="width" values="0;' + Math.max(1, bounded).toFixed(1) + ';' + Math.max(1, bounded).toFixed(1) +
              '" keyTimes="0;.26;1" dur="' + (5 + i * .22).toFixed(2) + 's" repeatCount="indefinite"/>' +
          '</rect>' +
          '<text x="' + (x + 16).toFixed(1) + '" y="' + (y + 38) + '" fill="' + t.ink +
            '" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="750">' + xml(label) + '</text>' +
          '<text x="' + (x + 16).toFixed(1) + '" y="' + (y + 61) + '" fill="' + t.muted +
            '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="10">' +
            repos + ' repos · score ' + Number(item.score || 0).toFixed(1) + '</text>' +
          '<circle cx="' + (x + bounded - 16).toFixed(1) + '" cy="' + (y + 18) + '" r="4" fill="' + color + '">' +
            '<animate attributeName="r" values="3;6;3" dur="' + (2.8 + i * .19).toFixed(2) + 's" repeatCount="indefinite"/>' +
          '</circle>' +
        '</g>';
      x += bounded + gap;
      return block;
    }).join('');
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="weighted-treemap" data-motion-grammar="tile-reveal" width="1200" height="390" viewBox="0 0 1200 390">' +
    '<rect width="1200" height="390" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 390, 4, 'research-mosaic') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">RESEARCH COMPOSITION / 01B</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Weighted research-signal mosaic</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">Tile area follows the current research-signal score; labels report repository coverage.</text>' +
    '<line x1="64" y1="118" x2="1136" y2="118" stroke="' + t.line + '"/>' +
    rowSvg +
    scanningVeil(t, semanticColors.cyan, 64, 132, 1072, 226, 11) +
    sectionChrome(t, 1, 390) +
    svgBrandMark(t, 1136, 374) +
  '</svg>';
};

const activityCadenceSvg = (themeName) => {
  const t = themes[themeName];
  const nowMs = Date.now();
  const windowDays = 180;
  const startMs = nowMs - windowDays * 24 * 60 * 60 * 1000;
  const left = 86;
  const right = 1124;
  const width = right - left;
  const lanes = [
    {
      label: 'PUSH',
      y: 190,
      color: semanticColors.blue,
      events: recent.map(repo => ({
        date: String(repo.pushed_at || ''),
        label: repo.name
      }))
    },
    {
      label: 'RELEASE',
      y: 286,
      color: semanticColors.green3,
      events: recentReleases.map(release => ({
        date: String(release.published_at || ''),
        label: release.repo + ' ' + (release.tag || release.name || '')
      }))
    }
  ];

  const xFor = value => {
    const time = Date.parse(value || '');
    const ratio = Number.isFinite(time)
      ? Math.max(0, Math.min(1, (time - startMs) / Math.max(1, nowMs - startMs)))
      : 0;
    return left + ratio * width;
  };

  const ticks = [180, 120, 90, 60, 30, 0].map(days => {
    const x = left + (1 - days / windowDays) * width;
    return '<line x1="' + x.toFixed(1) + '" y1="138" x2="' + x.toFixed(1) + '" y2="326" stroke="' + t.line + '" stroke-dasharray="2 7"/>' +
      '<text x="' + x.toFixed(1) + '" y="348" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9" text-anchor="' + (days === 180 ? 'start' : days === 0 ? 'end' : 'middle') + '">' +
      (days === 0 ? 'NOW' : '-' + days + 'D') + '</text>';
  }).join('');

  const laneSvg = lanes.map((lane, laneIndex) => {
    const events = lane.events
      .filter(event => {
        const time = Date.parse(event.date || '');
        return Number.isFinite(time) && time >= startMs;
      })
      .slice(0, 12);
    const nodes = events.map((event, i) => {
      const x = xFor(event.date);
      const height = 18 + (i % 3) * 7;
      return '<g>' +
        '<line x1="' + x.toFixed(1) + '" y1="' + lane.y + '" x2="' + x.toFixed(1) + '" y2="' + (lane.y - height) + '" stroke="' + lane.color + '" stroke-width="2.2" opacity=".72"/>' +
        '<circle cx="' + x.toFixed(1) + '" cy="' + (lane.y - height) + '" r="4.2" fill="' + lane.color + '">' +
          '<animate attributeName="opacity" values=".35;1;.35" dur="' + (2.4 + i * .19 + laneIndex * .4).toFixed(2) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="r" values="3.4;5.5;3.4" dur="' + (3.2 + i * .17).toFixed(2) + 's" repeatCount="indefinite"/>' +
        '</circle>' +
      '</g>';
    }).join('');
    return '<text x="64" y="' + (lane.y + 4) + '" fill="' + lane.color + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="800" text-anchor="end" letter-spacing="1.3">' + lane.label + '</text>' +
      '<line x1="' + left + '" y1="' + lane.y + '" x2="' + right + '" y2="' + lane.y + '" stroke="' + t.line + '" stroke-width="1.2"/>' +
      nodes;
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="event-raster" data-motion-grammar="sweep-cursor" width="1200" height="390" viewBox="0 0 1200 390">' +
    '<rect width="1200" height="390" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 390, 14, 'cadence') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">ACTIVITY CADENCE / 14B</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Push and release event raster</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">Recent repository pushes and releases projected onto a common 180-day cadence window.</text>' +
    '<line x1="64" y1="118" x2="1136" y2="118" stroke="' + t.line + '"/>' +
    ticks +
    laneSvg +
    '<line x1="' + left + '" y1="142" x2="' + left + '" y2="320" stroke="' + semanticColors.gold + '" stroke-width="2" opacity=".78">' +
      '<animate attributeName="x1" values="' + left + ';' + right + ';' + left + '" dur="10.5s" repeatCount="indefinite"/>' +
      '<animate attributeName="x2" values="' + left + ';' + right + ';' + left + '" dur="10.5s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".15;.9;.15" dur="10.5s" repeatCount="indefinite"/>' +
    '</line>' +
    kineticGlyph(t, 14, 1080, 60, .5) +
    sectionChrome(t, 14, 390) +
    svgBrandMark(t, 1136, 374) +
  '</svg>';
};

const metricsSvg = (themeName) => {
  const t = themes[themeName];
  const rows = [...sourceRepos]
    .sort((a, b) =>
      Number(b.stargazers_count || 0) - Number(a.stargazers_count || 0) ||
      Number(b.forks_count || 0) - Number(a.forks_count || 0) ||
      String(a.name || '').localeCompare(String(b.name || ''))
    )
    .slice(0, 6);

  const maxStars = Math.max(1, ...rows.map(repo => Number(repo.stargazers_count || 0)));
  const maxForks = Math.max(1, ...rows.map(repo => Number(repo.forks_count || 0)));
  const maxMetric = Math.max(maxStars, maxForks, 1);
  const topStar = Math.max(0, ...sourceRepos.map(repo => Number(repo.stargazers_count || 0)));
  const topFork = Math.max(0, ...sourceRepos.map(repo => Number(repo.forks_count || 0)));

  const metricBlocks = [
    ['TOTAL STARS', totals.stars],
    ['TOTAL FORKS', totals.forks],
    ['MAX STARS / REPO', topStar],
    ['MAX FORKS / REPO', topFork]
  ].map(([label, value], i) => {
    const x = 64 + i * 268;
    return '<g transform="translate(' + x + ' 92)">' +
      '<text x="0" y="0" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="1.8">' + xml(label) + '</text>' +
      '<text x="0" y="48" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="42" font-style="italic">' + xml(value) + '</text>' +
    '</g>';
  }).join('');

  const dumbbells = rows.map((repo, i) => {
    const y = 220 + i * 27;
    const stars = Number(repo.stargazers_count || 0);
    const forks = Number(repo.forks_count || 0);
    const starX = 420 + (stars / maxMetric) * 610;
    const forkX = 420 + (forks / maxMetric) * 610;
    const left = Math.min(starX, forkX);
    const right = Math.max(starX, forkX);
    return '<g>' +
      '<text x="64" y="' + (y + 4) + '" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="650">' + xml(compactText(repo.name, 28)) + '</text>' +
      '<line x1="420" y1="' + y + '" x2="1030" y2="' + y + '" stroke="' + t.ghost + '" stroke-width="5" stroke-linecap="round"/>' +
      '<line x1="' + left.toFixed(1) + '" y1="' + y + '" x2="' + right.toFixed(1) + '" y2="' + y + '" stroke="' + t.line + '" stroke-width="2"/>' +
      '<circle cx="' + starX.toFixed(1) + '" cy="' + y + '" r="6" fill="' + semanticColors.gold + '">' +
        '<animate attributeName="r" values="4.5;7;4.5" dur="' + (2.7 + i * .23).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="' + forkX.toFixed(1) + '" cy="' + y + '" r="4.5" fill="' + semanticColors.violet + '">' +
        '<animate attributeName="opacity" values=".45;1;.45" dur="' + (3.1 + i * .27).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="1110" y="' + (y + 4) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="end">' + stars + ' ★ · ' + forks + ' F</text>' +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="410" viewBox="0 0 1200 410">' +
    '<rect width="1200" height="410" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 410, 2, 'metrics') +
    '<text x="64" y="48" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">REPOSITORY DISTRIBUTION / 02</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Public adoption distribution by repository</text>' +
    '<line x1="64" y1="96" x2="1136" y2="96" stroke="' + t.line + '"/>' +
    metricBlocks +
    '<line x1="64" y1="178" x2="1136" y2="178" stroke="' + t.line + '"/>' +
    '<text x="64" y="199" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">STARS ↔ FORKS / REPOSITORY</text>' +
    '<text x="1030" y="199" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="8.5" text-anchor="end">★ STAR</text>' +
    '<text x="1110" y="199" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="8.5" text-anchor="end">● FORK</text>' +
    dumbbells +
    scanningVeil(t, semanticColors.gold, 414, 204, 630, 180, 10) +
    kineticGlyph(t, 2, 1080, 54, .5) +
    svgBrandMark(t, 1136, 394) +
  '</svg>';
};


const tickerSvg = (themeName) => {
  const t = themes[themeName];
  const building = currentNow.building?.repository || '';
  const shipping = currentNow.shipping
    ? [currentNow.shipping.repository, currentNow.shipping.tag || currentNow.shipping.name]
        .filter(Boolean)
        .join(' ')
    : '';
  const contributing = currentNow.contributing
    ? currentNow.contributing.repository + '#' + String(currentNow.contributing.number || '')
    : '';

  const tickerText = [
    building ? 'BUILDING ' + building : '',
    shipping ? 'SHIPPING ' + shipping : '',
    contributing ? 'CONTRIBUTING ' + contributing : ''
  ].filter(Boolean).join('   ·   ') ||
    String(profileAuthority.login || username).toUpperCase() + ' · LIVE';

  const cycleWidth = Math.max(
    900,
    Math.min(2300, Math.round(tickerText.length * 8.4 + 220))
  );
  const cycleDuration = Math.max(22, Math.min(44, cycleWidth / 52));
  const laneX = 198;
  const laneWidth = 818;
  const textX = 216;

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="status-tape" data-motion-grammar="marquee-lane" width="1200" height="86" viewBox="0 0 1200 86">' +
    '<defs>' +
      '<clipPath id="tickerClip"><rect x="' + laneX + '" y="12" width="' + laneWidth + '" height="62"/></clipPath>' +
      '<linearGradient id="tickerFadeLeft" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + t.bg + '"/><stop offset="1" stop-color="' + t.bg + '" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="tickerFadeRight" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="' + t.bg + '"/><stop offset="1" stop-color="' + t.bg + '" stop-opacity="0"/></linearGradient>' +
    '</defs>' +
    '<rect width="1200" height="86" fill="' + t.bg + '"/>' +
    '<line x1="64" y1="10" x2="1136" y2="10" stroke="' + t.line + '"/>' +
    '<line x1="64" y1="76" x2="1136" y2="76" stroke="' + t.line + '"/>' +
    '<line x1="180" y1="22" x2="180" y2="64" stroke="' + t.line + '" opacity=".9"/>' +
    '<line x1="1034" y1="22" x2="1034" y2="64" stroke="' + t.line + '" opacity=".9"/>' +
    '<circle cx="78" cy="43" r="5" fill="' + semanticColors.teal + '">' +
      '<animate attributeName="r" values="4;7;4" dur="2.3s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="1;.45;1" dur="2.3s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="96" y="47" fill="' + t.soft + '" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif" font-size="10" font-weight="800" letter-spacing="1.7">NOW</text>' +
    '<g clip-path="url(#tickerClip)">' +
      '<g>' +
        '<text x="' + textX + '" y="49" fill="' + t.ink + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="13" font-weight="650" letter-spacing=".35">' + xml(tickerText) + '</text>' +
        '<text x="' + (textX + cycleWidth) + '" y="49" fill="' + t.ink + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="13" font-weight="650" letter-spacing=".35">' + xml(tickerText) + '</text>' +
        '<animateTransform attributeName="transform" type="translate" from="0 0" to="-' + cycleWidth + ' 0" dur="' + cycleDuration.toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</g>' +
    '</g>' +
    '<rect x="' + laneX + '" y="14" width="32" height="58" fill="url(#tickerFadeLeft)" pointer-events="none"/>' +
    '<rect x="' + (laneX + laneWidth - 32) + '" y="14" width="32" height="58" fill="url(#tickerFadeRight)" pointer-events="none"/>' +
    svgBrandMark(t, 1136, 49) +
  '</svg>';
};

const selectedSystemsConstellationSvg = (themeName) => {
  const t = themes[themeName];
  const systems = selectedRepos;
  const validTimes = sourceRepos.map(repo => Date.parse(repo.created_at || '')).filter(Number.isFinite);
  const nowMs = Date.now();
  const startMs = validTimes.length ? Math.min(...validTimes) : nowMs - 365 * 86400000;
  const endMs = Math.max(nowMs, ...(validTimes.length ? validTimes : [nowMs]));
  const spanMs = Math.max(1, endMs - startMs);
  const rowCount = Math.max(1, Math.ceil(systems.length / 3));
  const height = rowCount === 1 ? 330 : 450;
  const cells = [
    [70, 154], [414, 154], [758, 154],
    [70, 294], [414, 294], [758, 294]
  ];

  const nodes = systems.map((repo, i) => {
    const [x, y] = cells[i];
    const color = signalColor(i);
    const nameFontSize = adaptiveFontSize(repo.name, 18, 14.2, 18, 0.28);
    const created = Date.parse(repo.created_at || '') || startMs;
    const trackX = x + 10;
    const trackW = 300;
    const createdX = trackX + ((created - startMs) / spanMs) * trackW;
    const presentX = trackX + trackW;
    const tenureSpan = Math.max(1, nowMs - created);
    const tenureRatio = Math.max(0, Math.min(1, tenureSpan / spanMs));
    const markerR = 3.4 + tenureRatio * 2.2;
    const createdDate = String(repo.created_at || '').slice(0, 10) || '—';

    return '<g data-system-lifecycle="' + i + '" data-system-tenure="creation-to-present">' +
      '<text x="' + (x + 10) + '" y="' + (y + 18) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="' + nameFontSize.toFixed(1) + '" font-style="italic"' + svgFitAttributes(repo.name, 220, nameFontSize, .52) + '>' + xml(repo.name) + '</text>' +
      '<circle cx="' + (x + 306) + '" cy="' + (y + 12) + '" r="2.8" fill="' + color + '" opacity=".72"/>' +
      '<line x1="' + trackX + '" y1="' + (y + 54) + '" x2="' + (trackX + trackW) + '" y2="' + (y + 54) + '" stroke="' + t.line + '" stroke-width="1"/>' +
      '<line x1="' + createdX.toFixed(1) + '" y1="' + (y + 54) + '" x2="' + presentX.toFixed(1) + '" y2="' + (y + 54) + '" stroke="' + color + '" stroke-width="2.4" opacity=".52"/>' +
      '<circle cx="' + createdX.toFixed(1) + '" cy="' + (y + 54) + '" r="3.2" fill="' + t.bg + '" stroke="' + color + '" stroke-width="1.2"/>' +
      '<circle cx="' + presentX.toFixed(1) + '" cy="' + (y + 54) + '" r="' + markerR.toFixed(1) + '" fill="' + color + '" opacity=".68">' +
        '<animate attributeName="opacity" values=".34;.94;.34" dur="' + (5.4 + i * .45).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="r" values="' + Math.max(2.8, markerR - 1).toFixed(1) + ';' + (markerR + 1.8).toFixed(1) + ';' + Math.max(2.8, markerR - 1).toFixed(1) + '" dur="' + (5.4 + i * .45).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle r="2.6" fill="' + color + '" opacity=".82" data-lifecycle-traveling-beacon="' + i + '">' +
        '<animateMotion path="M ' + createdX.toFixed(1) + ' ' + (y + 54) + ' L ' + presentX.toFixed(1) + ' ' + (y + 54) + '" dur="' + (8.8 + i * .55).toFixed(1) + 's" begin="' + (-i * 1.1).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".08;.95;.18" dur="' + (4.4 + i * .2).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + trackX + '" y="' + (y + 82) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5">' + xml(createdDate) + '</text>' +
      '<text x="' + (trackX + trackW) + '" y="' + (y + 82) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="end">NOW</text>' +
    '</g>';
  }).join('');

  const constellationPoints = systems
    .map((repo, i) => {
      const [x, y] = cells[i];
      return {
        x: x + 310,
        y: y + 54,
        created: Date.parse(repo.created_at || '') || startMs
      };
    })
    .sort((a, b) => a.created - b.created);
  const constellationPath = constellationPoints.length > 1
    ? constellationPoints
        .map((point, i) => (i ? 'L ' : 'M ') + point.x.toFixed(1) + ' ' + point.y.toFixed(1))
        .join(' ')
    : '';
  const constellationNetwork = constellationPath
    ? '<g data-system-constellation-network="creation-order" opacity=".74">' +
        '<path d="' + constellationPath + '" fill="none" stroke="' + semanticColors.violet + '" stroke-width=".7" opacity=".13"/>' +
        '<path d="' + constellationPath + '" fill="none" stroke="' + semanticColors.cyan + '" stroke-width=".75" opacity=".19" stroke-dasharray="1 13">' +
          '<animate attributeName="stroke-dashoffset" values="0;-84" dur="' + (15 + systems.length * .7).toFixed(1) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="opacity" values=".08;.26;.10;.08" dur="' + (11 + systems.length * .5).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '</path>' +
        '<circle r="2.4" fill="' + semanticColors.starWhite + '" opacity=".88" data-lifecycle-relay="true">' +
          '<animateMotion path="' + constellationPath + '" dur="' + (13 + systems.length * .9).toFixed(1) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="opacity" values=".12;.92;.18;.12" dur="5.6s" repeatCount="indefinite"/>' +
        '</circle>' +
      '</g>'
    : '';

  return '<svg xmlns="http://www.w3.org/2000/svg" data-layout="three-column-safe-grid" data-visual-grammar="' + domainVisualManifest.systems.visual + '" data-motion-grammar="' + domainVisualManifest.systems.motion + '" width="1200" height="' + height + '" viewBox="0 0 1200 ' + height + '">' +
    '<rect width="1200" height="' + height + '" fill="' + t.bg + '"/>' +
    cosmicEditorialAtmosphereSvg(t, 13, height, 'systems') +
    constellationNetwork +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">SYSTEM LIFECYCLE / 13</text>' +
    '<text x="64" y="80" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Creation → present</text>' +
    '<text x="64" y="104" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">Comparable public project tenures · color = stable project accent · beacon size = portfolio age.</text>' +
    '<line x1="64" y1="122" x2="1136" y2="122" stroke="' + t.line + '"/>' +
    '<rect x="64" y="132" width="36" height="' + Math.max(120, height - 164) + '" fill="' + semanticColors.cyan + '" opacity=".035"><animate attributeName="x" values="64;1100;64" dur="28s" repeatCount="indefinite"/></rect>' +
    nodes +
    '<text x="64" y="' + (height - 22) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5">CREATED → PRESENT</text>' +
    '<text x="600" y="' + (height - 22) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="middle">SAME TIME SCALE · PUBLIC PROJECT TENURE</text>' +
    sectionChrome(t, 13, height, 'systems') +
    svgBrandMark(t, 1136, height - 22) +
  '</svg>';
};

const activityFlowSvg = (themeName) => {
  const t = themes[themeName];
  const work = fitBySpacing(recent, 930, 145);
  const releases = fitBySpacing(recentReleases, 930, 145);

  const lane = (items, y, color, kind) => {
    const step = items.length > 1 ? 930 / (items.length - 1) : 0;
    const baseline = '<line x1="104" y1="' + y + '" x2="1098" y2="' + y + '" stroke="' + t.line + '" stroke-width=".9"/>';
    const entries = items.map((item,i)=>{
      const x=118+i*step;
      const label=kind==='work'?item.name:item.repo;
      const releaseDetail=kind==='release'
        ?String(item.tag||item.name||'').trim()
        :'';
      const date=kind==='work'
        ?String(item.pushed_at||'').slice(0,10)
        :String(item.published_at||item.created_at||'').slice(0,10);
      const labelFontSize = adaptiveFontSize(label, 8.5, 6.2, 14, 0.20);
      const labelY = y-(kind==='release'&&releaseDetail?36:27);
      return '<g data-chronology-event="'+kind+'" data-full-label="'+xml(label)+'"' +
        (kind==='release' ? ' data-release-detail="'+xml(releaseDetail)+'"' : '') + '>' +
        '<line x1="'+x.toFixed(1)+'" y1="'+(y-12)+'" x2="'+x.toFixed(1)+'" y2="'+(y+12)+'" stroke="'+color+'" stroke-width="1.2" opacity=".68"/>' +
        '<circle cx="'+x.toFixed(1)+'" cy="'+y+'" r="2.8" fill="'+color+'">' +
          '<animate attributeName="opacity" values=".38;1;.38" dur="'+(4.8+i*.42).toFixed(2)+'s" repeatCount="indefinite"/>' +
        '</circle>' +
        '<text x="'+x.toFixed(1)+'" y="'+labelY+'" fill="'+t.ink+'" font-family="Arial,Helvetica,sans-serif" font-size="'+labelFontSize.toFixed(1)+'" font-weight="700" text-anchor="middle"' + svgFitAttributes(label, 164, labelFontSize, .56) + '>'+xml(label)+'</text>' +
        (kind==='release'&&releaseDetail
          ? '<text x="'+x.toFixed(1)+'" y="'+(y-20)+'" fill="'+color+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="7.5" text-anchor="middle"' + svgFitAttributes(releaseDetail, 164, 7.5, .56) + '>'+xml(releaseDetail)+'</text>'
          : '') +
        '<text x="'+x.toFixed(1)+'" y="'+(y+31)+'" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="7.5" text-anchor="middle">'+xml(date)+'</text>' +
      '</g>';
    }).join('');
    const flowCurrent='<path d="M 104 '+y+' L 1098 '+y+'" fill="none" stroke="'+color+'" stroke-width="1.35" opacity=".28" stroke-dasharray="3 19">' +
      '<animate attributeName="stroke-dashoffset" values="0;-132" dur="'+(kind==='work'?6.8:8.6)+'s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".12;.42;.12" dur="'+(kind==='work'?7.4:9.2)+'s" repeatCount="indefinite"/>' +
    '</path>';
    const tracer='<g data-chronology-comet="'+kind+'">' +
      '<circle r="4.0" fill="'+color+'" opacity=".90"><animateMotion path="M 104 '+y+' L 1098 '+y+'" dur="'+(kind==='work'?8.4:10.6)+'s" repeatCount="indefinite"/><animate attributeName="r" values="2.8;4.8;2.8" dur="3.8s" repeatCount="indefinite"/></circle>' +
      '<circle r="1.7" fill="'+semanticColors.starWhite+'" opacity=".92"><animateMotion path="M 104 '+y+' L 1098 '+y+'" dur="'+(kind==='work'?8.4:10.6)+'s" repeatCount="indefinite"/></circle>' +
    '</g>';
    return baseline+flowCurrent+entries+tracer;
  };

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="' + domainVisualManifest.activity.visual + '" data-motion-grammar="' + domainVisualManifest.activity.motion + '" width="1200" height="390" viewBox="0 0 1200 390">' +
    '<rect width="1200" height="390" fill="' + t.bg + '"/>' +
    cosmicEditorialAtmosphereSvg(t, 14, 390, 'activity') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">ACTIVITY FLOW / 14</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Two chronologies, no activity score</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="' + t.line + '"/>' +
    '<text x="72" y="136" fill="' + semanticColors.blue + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.4">WORK STREAM</text>' +
    lane(work,190,semanticColors.blue,'work') +
    '<text x="72" y="252" fill="' + semanticColors.violet + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.4">RELEASE STREAM</text>' +
    lane(releases,306,semanticColors.violet,'release') +
    scanningVeil(t,semanticColors.blue,70,118,1060,230,15) +
    kineticGlyph(t,14,1082,58,.5) +
    sectionChrome(t,14,390,'activity') +
    svgBrandMark(t,1136,370) +
  '</svg>';
};

const capabilityIndexSvg = (themeName) => {
  const t = themes[themeName];
  const languageItems = languages;
  const signalItems = fitBySpacing(researchSignals, 510, 84);
  const height = 430;

  const polar = (cx, cy, radius, items, valueOf, labelOf, colorOf, maxValue, fieldColor, phase) => {
    const count = Math.max(3, items.length || 0);
    const rings = [0.25, 0.5, 0.75, 1].map(scale => {
      const points = Array.from({ length: count }, (_, i) => {
        const angle = -Math.PI / 2 + i * Math.PI * 2 / count;
        return [
          cx + Math.cos(angle) * radius * scale,
          cy + Math.sin(angle) * radius * scale
        ];
      });
      return '<polygon points="' + points.map(([x,y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' ') +
        '" fill="none" stroke="' + t.line + '" stroke-width="' + (scale === 1 ? 1.1 : .7) +
        '" opacity="' + (scale === 1 ? .72 : .4) + '"/>';
    }).join('');

    const axes = items.map((item, i) => {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / count;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      const labelX = cx + Math.cos(angle) * (radius + 28);
      const labelY = cy + Math.sin(angle) * (radius + 28);
      const anchor = Math.cos(angle) > .25 ? 'start' : Math.cos(angle) < -.25 ? 'end' : 'middle';
      const value = valueOf(item);
      const color = colorOf(item, i);
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) +
        '" stroke="' + t.line + '" stroke-width=".8"/>' +
        '<text x="' + labelX.toFixed(1) + '" y="' + (labelY + 4).toFixed(1) + '" fill="' + t.ink +
        '" font-family="Arial,Helvetica,sans-serif" font-size="10.5" font-weight="650" text-anchor="' + anchor + '">' +
        xml(compactText(labelOf(item), 18)) + '</text>' +
        '<circle cx="' + (cx + Math.cos(angle) * radius * Math.max(.08, value / maxValue)).toFixed(1) +
        '" cy="' + (cy + Math.sin(angle) * radius * Math.max(.08, value / maxValue)).toFixed(1) +
        '" r="4.2" fill="' + color + '">' +
          '<animate attributeName="r" values="3.2;5.6;3.2" dur="' + (2.4 + i * .19).toFixed(2) +
          's" begin="' + (-phase - i * .13).toFixed(2) + 's" repeatCount="indefinite"/>' +
        '</circle>';
    }).join('');

    const dataPoints = items.map((item, i) => {
      const angle = -Math.PI / 2 + i * Math.PI * 2 / count;
      const normalized = Math.max(.08, Math.min(1, valueOf(item) / maxValue));
      return [
        cx + Math.cos(angle) * radius * normalized,
        cy + Math.sin(angle) * radius * normalized
      ];
    });

    const polygon = dataPoints.length >= 3
      ? '<polygon points="' + dataPoints.map(([x,y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' ') +
        '" fill="' + fieldColor + '" fill-opacity=".16" stroke="' + fieldColor +
        '" stroke-width="2.2" stroke-linejoin="round">' +
          '<animate attributeName="fill-opacity" values=".10;.24;.10" dur="' + (4.6 + phase).toFixed(1) +
          's" repeatCount="indefinite"/>' +
        '</polygon>'
      : '';

    return rings + axes +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (radius + 9) +
      '" fill="none" stroke="' + fieldColor + '" stroke-width="1" stroke-dasharray="3 9" opacity=".38">' +
        '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy +
        '" to="360 ' + cx + ' ' + cy + '" dur="' + (18 + phase * 2).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      polygon;
  };

  const languageMax = Math.max(1, ...languageItems.map(item => Number(item[2] || 0)));
  const signalMax = Math.max(1, ...signalItems.map(item => Number(item.score || 0)));

  const languageField = polar(
    332, 244, 112, languageItems,
    item => Number(item[2] || 0),
    item => String(item[0] || ''),
    item => languageColor(item[0] || '', semanticColors.blue),
    languageMax, semanticColors.blue, .6
  );
  const signalField = polar(
    858, 244, 112, signalItems,
    item => Number(item.score || 0),
    item => titleCaseTopic(item.slug),
    (_, i) => signalColor(i),
    signalMax, semanticColors.violet, 1.4
  );

  const languageTotal = languageItems.reduce((sum, item) => sum + Number(item[2] || 0), 0);
  const signalRepoTotal = signalItems.reduce((sum, item) => sum + Number(item.repoCount || 0), 0);

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="' + height + '" viewBox="0 0 1200 ' + height + '">' +
    '<rect width="1200" height="' + height + '" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, height, 4, 'capabilities') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">CAPABILITY FIELD / 04</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Implementation × research, in polar form</text>' +
    '<text x="1136" y="78" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9.5" text-anchor="end">NORMALIZED PER FIELD</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="' + t.line + '"/>' +
    '<text x="332" y="126" fill="' + semanticColors.blue + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="750" text-anchor="middle" letter-spacing="1.4">CODE LANGUAGE FIELD</text>' +
    '<text x="858" y="126" fill="' + semanticColors.violet + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="750" text-anchor="middle" letter-spacing="1.4">RESEARCH SIGNAL FIELD</text>' +
    languageField +
    signalField +
    '<path d="M 505 244 C 555 205 645 205 695 244 C 645 283 555 283 505 244" fill="none" stroke="' + t.line + '" stroke-width="1.1" stroke-dasharray="5 9">' +
      '<animate attributeName="stroke-dashoffset" values="0;-42" dur="5.6s" repeatCount="indefinite"/>' +
    '</path>' +
    '<circle r="4" fill="' + semanticColors.teal + '">' +
      '<animateMotion path="M 505 244 C 555 205 645 205 695 244 C 645 283 555 283 505 244" dur="7.2s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="332" y="394" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9.5" text-anchor="middle">' +
      languageItems.length + ' languages · ' + languageTotal.toFixed(0) + '% shown' +
    '</text>' +
    '<text x="858" y="394" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9.5" text-anchor="middle">' +
      signalItems.length + ' signals · ' + signalRepoTotal + ' repo-relations' +
    '</text>' +
    kineticGlyph(t, 4, 1082, 58, .52) +
    sectionChrome(t, 4, height) +
    svgBrandMark(t, 1136, height - 18) +
  '</svg>';
};

const contributionDepthFieldSvg = (themeName) => {
  const t = themes[themeName];
  const weeks = (contributionCalendar.weeks || []).slice(-53);
  const maxCount = Math.max(1, ...weeks.flatMap(week =>
    (week.contributionDays || []).map(day => Number(day.contributionCount || 0))
  ));
  const topColors = [t.ghost, semanticColors.green1, semanticColors.green2, semanticColors.green3, semanticColors.green4];
  const rightColors = [t.line, '#88cfa0', '#59b87b', '#388f5f', '#236b47'];
  const leftColors = [t.ghost, '#a6ddba', '#68c18a', '#459f6b', '#287552'];
  const baseX=86, baseY=126, weekX=17.4, weekY=2.2, dayX=6.2, dayY=12.6, tileW=12, tileH=5.2;
  const bars=[];
  let active=0, peak=0;

  weeks.forEach((week,wi)=>{
    (week.contributionDays||[]).forEach(day=>{
      const di=Number(day.weekday||0);
      const count=Number(day.contributionCount||0);
      const intensity=count===0?0:Math.max(1,Math.min(4,Math.ceil((Math.log1p(count)/Math.log1p(maxCount))*4)));
      const x=baseX+wi*weekX+di*dayX;
      const y=baseY+wi*weekY+di*dayY;
      const h=count===0?0:5+(Math.log1p(count)/Math.log1p(maxCount))*46;
      const topY=y-h;
      if(count>0){active+=1;peak=Math.max(peak,count);}
      const ground='<polygon points="'+x.toFixed(1)+','+y.toFixed(1)+' '+(x+tileW/2).toFixed(1)+','+(y+tileH/2).toFixed(1)+' '+x.toFixed(1)+','+(y+tileH).toFixed(1)+' '+(x-tileW/2).toFixed(1)+','+(y+tileH/2).toFixed(1)+'" fill="'+(intensity?topColors[intensity]:t.ghost)+'" opacity="'+(intensity?'.20':'.34')+'"/>';
      if(!count){bars.push(ground);return;}
      const left='<polygon points="'+(x-tileW/2).toFixed(1)+','+(topY+tileH/2).toFixed(1)+' '+x.toFixed(1)+','+(topY+tileH).toFixed(1)+' '+x.toFixed(1)+','+(y+tileH).toFixed(1)+' '+(x-tileW/2).toFixed(1)+','+(y+tileH/2).toFixed(1)+'" fill="'+leftColors[intensity]+'" opacity=".66"/>';
      const right='<polygon points="'+x.toFixed(1)+','+(topY+tileH).toFixed(1)+' '+(x+tileW/2).toFixed(1)+','+(topY+tileH/2).toFixed(1)+' '+(x+tileW/2).toFixed(1)+','+(y+tileH/2).toFixed(1)+' '+x.toFixed(1)+','+(y+tileH).toFixed(1)+'" fill="'+rightColors[intensity]+'" opacity=".76"/>';
      const top='<polygon data-depth-bar="1" data-count="'+count+'" points="'+x.toFixed(1)+','+topY.toFixed(1)+' '+(x+tileW/2).toFixed(1)+','+(topY+tileH/2).toFixed(1)+' '+x.toFixed(1)+','+(topY+tileH).toFixed(1)+' '+(x-tileW/2).toFixed(1)+','+(topY+tileH/2).toFixed(1)+'" fill="'+topColors[intensity]+'" opacity=".96"/>';
      bars.push(ground+left+right+top);
    });
  });

  const legend=[0,1,2,3,4].map((level,i)=>{
    const x=844+i*44;
    return '<polygon points="'+x+',76 '+(x+8)+',80 '+x+',84 '+(x-8)+',80" fill="'+topColors[level]+'" opacity="'+(level?'.92':'.56')+'"/>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="430" viewBox="0 0 1200 430" data-visual-grammar="isometric-contribution-field" data-motion-grammar="isometric-scan" data-depth-authority="github-calendar">' +
    '<defs><linearGradient id="depthScan" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+semanticColors.cyan+'" stop-opacity="0"/><stop offset=".5" stop-color="'+semanticColors.cyan+'" stop-opacity=".22"/><stop offset="1" stop-color="'+semanticColors.cyan+'" stop-opacity="0"/></linearGradient></defs>' +
    '<rect width="1200" height="430" fill="'+t.bg+'"/>' +
    detailCosmicBackdropSvg(t, 1200, 430, 6, 'contrib3d') +
    '<text x="64" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">CONTRIBUTION DEPTH FIELD / 03B</text>' +
    '<text x="64" y="78" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="28">365 days, projected into contribution depth</text>' +
    '<text x="1136" y="42" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" text-anchor="end">'+active+' ACTIVE CELLS · PEAK '+peak+'</text>' +
    legend +
    '<text x="1070" y="82" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="12">LOW → HIGH</text>' +
    '<g data-isometric-grid="53x7">'+bars.join('')+'</g>' +
    '<rect x="72" y="94" width="72" height="250" fill="url(#depthScan)" opacity=".20" data-depth-scan="1"><animate attributeName="x" values="72;1060;72" dur="19s" repeatCount="indefinite"/></rect>' +
    '<circle cx="84" cy="346" r="2.5" fill="'+semanticColors.cyan+'" opacity=".72"><animate attributeName="cx" values="84;1110;84" dur="23s" repeatCount="indefinite"/></circle>' +
    '<path d="M 76 354 L 1112 354" stroke="'+t.line+'" stroke-width=".8"/>' +
    '<text x="76" y="382" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">HEIGHT = LOG CONTRIBUTION COUNT · 53 WEEKS × 7 DAYS · REAL GITHUB CALENDAR</text>' +
    sectionChrome(t,19,430) +
    svgBrandMark(t,1136,404) +
  '</svg>';
};

const mobileContributionDepthFieldSvg = (themeName) => {
  const t=themes[themeName];
  const weeks=(contributionCalendar.weeks||[]).slice(-53);
  const maxCount=Math.max(1,...weeks.flatMap(week=>(week.contributionDays||[]).map(day=>Number(day.contributionCount||0))));
  const colors=[t.ghost,semanticColors.green1,semanticColors.green2,semanticColors.green3,semanticColors.green4];
  const baseX=42,baseY=132,weekX=10.7,weekY=1.55,dayX=3.8,dayY=12.2,tileW=7.6,tileH=3.8;
  const bars=[];
  weeks.forEach((week,wi)=>(week.contributionDays||[]).forEach(day=>{
    const di=Number(day.weekday||0), count=Number(day.contributionCount||0);
    const intensity=count===0?0:Math.max(1,Math.min(4,Math.ceil((Math.log1p(count)/Math.log1p(maxCount))*4)));
    const x=baseX+wi*weekX+di*dayX, y=baseY+wi*weekY+di*dayY;
    const h=count===0?0:4+(Math.log1p(count)/Math.log1p(maxCount))*34;
    const topY=y-h;
    bars.push('<polygon data-mobile-depth-cell="1" points="'+x.toFixed(1)+','+topY.toFixed(1)+' '+(x+tileW/2).toFixed(1)+','+(topY+tileH/2).toFixed(1)+' '+x.toFixed(1)+','+(topY+tileH).toFixed(1)+' '+(x-tileW/2).toFixed(1)+','+(topY+tileH/2).toFixed(1)+'" fill="'+colors[intensity]+'" opacity="'+(count?'.88':'.30')+'"/>');
    if(count>0) bars.push('<line x1="'+x.toFixed(1)+'" y1="'+(topY+tileH).toFixed(1)+'" x2="'+x.toFixed(1)+'" y2="'+(y+tileH).toFixed(1)+'" stroke="'+colors[intensity]+'" stroke-width="'+Math.max(1,tileW*.48).toFixed(1)+'" opacity=".42"/>');
  }));
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="420" viewBox="0 0 720 420" data-mobile-surface="contrib3d" data-visual-grammar="isometric-contribution-field" data-motion-grammar="isometric-scan">' +
    '<rect width="720" height="420" fill="'+t.bg+'"/>' +
    detailCosmicBackdropSvg(t, 720, 420, 6, 'contrib3d-mobile') +
    '<text x="34" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">CONTRIBUTION DEPTH</text>' +
    '<text x="34" y="82" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="27">53 weeks × 7 days</text>' +
    '<g data-isometric-grid="53x7">'+bars.join('')+'</g>' +
    '<rect x="30" y="104" width="48" height="230" fill="'+semanticColors.cyan+'" opacity=".045"><animate attributeName="x" values="30;642;30" dur="18s" repeatCount="indefinite"/></rect>' +
    '<circle cx="42" cy="346" r="3" fill="'+semanticColors.cyan+'" opacity=".65"><animate attributeName="cx" values="42;656;42" dur="22s" repeatCount="indefinite"/></circle>' +
    '<text x="34" y="390" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">HEIGHT = LOG CONTRIBUTION COUNT</text>' +
  '</svg>';
};

const contributionTerrainSvg = (themeName) => {
  const t = themes[themeName];
  const weeks = (contributionCalendar.weeks || []).slice(-53);
  const weekly = weeks.map(week =>
    (week.contributionDays || []).reduce((sum, day) => sum + Number(day.contributionCount || 0), 0)
  );
  const max = Math.max(1, ...weekly);
  const left = 72;
  const baseY = 248;
  const width = 1040;
  const step = weekly.length > 1 ? width / (weekly.length - 1) : width;
  const points = weekly.map((count, i) => {
    const x = left + i * step;
    const h = 8 + (Math.log1p(count) / Math.log1p(max)) * 116;
    return [x, baseY - h];
  });
  const path = points.map(([x,y], i) => (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1)).join(' ');

  const ridges = [
    [semanticColors.violet, 0, 1],
    [semanticColors.blue, 12, .62],
    [semanticColors.cyan, 24, .38],
    [t.line, 36, .24]
  ].map(([color, offset, opacity], i) =>
    '<path d="' + path + '" transform="translate(' + offset + ' ' + (offset * .35) + ')" fill="none" stroke="' + color + '" stroke-width="' + (i === 0 ? 2.5 : 1.2) + '" opacity="' + opacity + '" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">' +
      '<animate attributeName="stroke-dashoffset" from="1" to="0" dur="' + (1.15 + i * .2).toFixed(2) + 's" fill="freeze"/>' +
    '</path>'
  ).join('');

  const last = points.at(-1) || [left, baseY];

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320" viewBox="0 0 1200 320">' +
    '<rect width="1200" height="320" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 320, 7, 'terrain') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">CONTRIBUTION TERRAIN / 05</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Weekly contribution terrain</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">53-week activity ridge · logarithmic vertical scale</text>' +
    '<line x1="64" y1="116" x2="1136" y2="116" stroke="' + t.line + '"/>' +
    ridges +
    '<circle r="4" fill="' + semanticColors.cyan + '" opacity=".9">' +
      '<animateMotion path="' + path + '" dur="6.5s" repeatCount="indefinite"/>' +
      '<animate attributeName="r" values="2.5;5;2.5" dur="1.6s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="5" fill="' + semanticColors.violet + '">' +
      '<animate attributeName="r" values="4;9;4" dur="2.2s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="1;.35;1" dur="2.2s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<line x1="64" y1="' + baseY + '" x2="1136" y2="' + baseY + '" stroke="' + t.line + '"/>' +
    svgBrandMark(t, 1136, 294) +
  '</svg>';
};

const activityTrajectorySvg = (themeName) => {
  const t = themes[themeName];
  const metrics = [
    ['CONTRIBUTIONS', contributionSummary.total, previousContributionSummary.total],
    ['ACTIVE DAYS', contributionSummary.activeDays, previousContributionSummary.activeDays],
    ['PEAK DAY', contributionSummary.maxDay, previousContributionSummary.maxDay],
    ['LONGEST STREAK', contributionSummary.longestStreak, previousContributionSummary.longestStreak]
  ];

  const currentRange = contributionFrom.toISOString().slice(0, 10) + ' → ' + contributionTo.toISOString().slice(0, 10);
  const previousRange = previousContributionFrom.toISOString().slice(0, 10) + ' → ' + previousContributionTo.toISOString().slice(0, 10);

  const rows = metrics.map(([label, current, previous], i) => {
    const y = 144 + i * 52;
    const max = Math.max(1, current, previous);
    const previousWidth = 430 * previous / max;
    const currentWidth = 430 * current / max;
    const delta = current - previous;
    const deltaText = (delta > 0 ? '+' : '') + delta;

    return '<g>' +
      '<text x="72" y="' + y + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="14">' + label + '</text>' +
      '<rect x="250" y="' + (y - 20) + '" width="430" height="8" rx="4" fill="' + t.ghost + '"/>' +
      '<rect x="250" y="' + (y - 20) + '" width="' + previousWidth.toFixed(1) + '" height="8" rx="4" fill="' + t.line + '">' +
        '<animate attributeName="width" from="0" to="' + previousWidth.toFixed(1) + '" dur=".9s" fill="freeze"/>' +
      '</rect>' +
      '<rect x="250" y="' + (y - 7) + '" width="430" height="8" rx="4" fill="' + t.ghost + '"/>' +
      '<rect x="250" y="' + (y - 7) + '" width="' + currentWidth.toFixed(1) + '" height="8" rx="4" fill="' + semanticColors.blue + '">' +
        '<animate attributeName="width" from="0" to="' + currentWidth.toFixed(1) + '" dur="1.15s" fill="freeze"/>' +
      '</rect>' +
      '<text x="706" y="' + (y - 13) + '" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9">' + previous + '</text>' +
      '<text x="706" y="' + y + '" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700">' + current + '</text>' +
      '<text x="1092" y="' + y + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="10" text-anchor="end">Δ ' + deltaText + '</text>' +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="380" viewBox="0 0 1200 380">' +
    '<rect width="1200" height="380" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 380, 11, 'trajectory') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">ACTIVITY TRAJECTORY / 11</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Current 365 days vs previous 365 days</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="' + t.line + '"/>' +
    '<circle cx="72" cy="116" r="4" fill="' + semanticColors.blue + '"/>' +
    '<text x="84" y="120" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9">CURRENT · ' + currentRange + '</text>' +
    '<circle cx="468" cy="116" r="4" fill="' + t.line + '"/>' +
    '<text x="480" y="120" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9">PREVIOUS · ' + previousRange + '</text>' +
    rows +
    scanningVeil(t, semanticColors.blue, 66, 126, 1032, 178, 9.5) +
    kineticGlyph(t, 11, 1080, 58, .5) +
    '<line x1="64" y1="348" x2="1136" y2="348" stroke="' + t.line + '"/>' +
    '<text x="64" y="367" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="8">DESCRIPTIVE COMPARISON · NOT A PRODUCTIVITY SCORE</text>' +
    svgBrandMark(t, 1136, 367) +
  '</svg>';
};

const profileObservatorySvg = (themeName) => {
  const t = themes[themeName];
  const height=610;
  const rows=[...sourceRepos]
    .sort((a,b)=>Number(b.stargazers_count||0)-Number(a.stargazers_count||0)||Number(b.forks_count||0)-Number(a.forks_count||0)||String(a.name||'').localeCompare(String(b.name||'')))
    .slice(0,6);
  const maxStars=Math.max(1,...rows.map(r=>Number(r.stargazers_count||0)));
  const maxForks=Math.max(1,...rows.map(r=>Number(r.forks_count||0)));
  const starred=sourceRepos.filter(r=>Number(r.stargazers_count||0)>0).length;
  const forked=sourceRepos.filter(r=>Number(r.forks_count||0)>0).length;

  const headline=[
    ['STARS',totals.stars,semanticColors.gold],
    ['FORKS',totals.forks,semanticColors.violet],
    ['STARRED REPOS',starred,semanticColors.blue],
    ['FORKED REPOS',forked,semanticColors.teal],
    ['MAX STARS / REPO',maxStars,semanticColors.cyan]
  ].map(([label,value,color],i)=>{
    const x=68+i*214;
    return '<g data-observatory-metric="'+i+'">' +
      '<text x="'+x+'" y="154" fill="'+color+'" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="800" letter-spacing="1.3">'+label+'</text>' +
      '<text x="'+x+'" y="205" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="43" font-style="italic">'+value+'</text>' +
      '<line x1="'+x+'" y1="219" x2="'+(x+146)+'" y2="219" stroke="'+t.line+'"/>' +
      '<circle cx="'+x+'" cy="219" r="2.2" fill="'+color+'"><animate attributeName="opacity" values=".25;.9;.25" dur="'+(5.2+i*.37).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
    '</g>';
  }).join('');

  const distribution=rows.map((repo,i)=>{
    const stars=Number(repo.stargazers_count||0), forks=Number(repo.forks_count||0);
    const y=304+i*35, x0=88, x1=584;
    const sx=x0+(stars/maxStars)*(x1-x0);
    const fx=x0+(forks/maxForks)*(x1-x0);
    const color=signalColor(i);
    const nameFontSize = adaptiveFontSize(repo.name, 10, 8.2, 22, 0.16);
    return '<g data-repo-distribution="'+i+'" data-full-label="'+xml(repo.name)+'">' +
      '<text x="'+x0+'" y="'+(y-9)+'" fill="'+t.ink+'" font-family="Arial,Helvetica,sans-serif" font-size="'+nameFontSize.toFixed(1)+'" font-weight="650"' + svgFitAttributes(repo.name, 224, nameFontSize, .56) + '>'+xml(repo.name)+'</text>' +
      '<line x1="'+x0+'" y1="'+y+'" x2="'+x1+'" y2="'+y+'" stroke="'+t.line+'" stroke-width=".8"/>' +
      '<line x1="'+x0+'" y1="'+y+'" x2="'+sx.toFixed(1)+'" y2="'+y+'" stroke="'+color+'" stroke-width="2.2" opacity=".38"/>' +
      '<circle cx="'+sx.toFixed(1)+'" cy="'+y+'" r="4.6" fill="'+color+'"><animate attributeName="r" values="3.8;5.6;3.8" dur="'+(5.4+i*.29).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
      '<rect x="'+(fx-2.5).toFixed(1)+'" y="'+(y-2.5).toFixed(1)+'" width="5" height="5" fill="'+semanticColors.violet+'" opacity=".62"/>' +
      '<text x="'+x1+'" y="'+(y-9)+'" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9" text-anchor="end">'+stars+' ★ · '+forks+' F</text>' +
    '</g>';
  }).join('');

  const totalStars=Math.max(1,rows.reduce((s,r)=>s+Number(r.stargazers_count||0),0));
  let shareX=672;
  const shareWidth=430;
  const shares=rows.map((repo,i)=>{
    const ratio=Number(repo.stargazers_count||0)>0?Number(repo.stargazers_count||0)/totalStars:.012;
    const width=Math.max(8,ratio*shareWidth);
    const start=shareX, end=shareX+width;
    shareX=end;
    const color=signalColor(i);
    return '<line x1="'+start.toFixed(1)+'" y1="316" x2="'+end.toFixed(1)+'" y2="316" stroke="'+color+'" stroke-width="12" opacity=".48">' +
      '<animate attributeName="opacity" values=".28;.62;.28" dur="'+(6.2+i*.41).toFixed(1)+'s" repeatCount="indefinite"/>' +
    '</line>';
  }).join('');

  const events=aggregateStarTimeline;
  const left=676,right=1104,top=420,bottom=526;
  let starPanel='';
  if(events.length>1){
    const start=Date.parse(events[0].date+'T00:00:00Z');
    const end=Math.max(start+86400000,Date.parse(events.at(-1).date+'T00:00:00Z'));
    const max=Math.max(1,Number(events.at(-1).cumulative||totals.stars||1));
    const pts=events.map(e=>[left+((Date.parse(e.date+'T00:00:00Z')-start)/(end-start))*(right-left),bottom-(Number(e.cumulative||0)/max)*(bottom-top)]);
    const path=pts.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+','+y.toFixed(1)).join(' ');
    starPanel='<text x="'+left+'" y="394" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">CUMULATIVE STAR TRACE</text>' +
      '<path d="'+path+'" fill="none" stroke="'+semanticColors.gold+'" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="900" stroke-dashoffset="900"><animate attributeName="stroke-dashoffset" values="900;0;0" keyTimes="0;.44;1" dur="12s" repeatCount="indefinite"/></path>';
  }else{
    const adoptionCenterX = (left + right) / 2;
    const adoptionCenterY = (top + bottom) / 2;
    const adoptionRadiusX = (right - left) * .39;
    const adoptionRadiusY = (bottom - top) * .37;
    const adoptionPoints = rows.map((repo, i) => {
      const stars = Number(repo.stargazers_count || 0);
      const forks = Number(repo.forks_count || 0);
      const starRatio = Math.max(0, Math.min(1, stars / maxStars));
      const forkRatio = Math.max(0, Math.min(1, forks / maxForks));
      const angle = -Math.PI / 2 + (Math.PI * 2 * i) / Math.max(1, rows.length);
      const radialScale = .82 + starRatio * .12 + forkRatio * .06;
      return {
        i,
        repo,
        stars,
        forks,
        color: signalColor(i),
        x: adoptionCenterX + Math.cos(angle) * adoptionRadiusX * radialScale,
        y: adoptionCenterY + Math.sin(angle) * adoptionRadiusY * (.92 + forkRatio * .08),
        radius: 3.2 + Math.sqrt(starRatio) * 4.8 + Math.sqrt(forkRatio) * 1.2
      };
    });
    const adoptionPath = adoptionPoints.length > 1
      ? adoptionPoints.map((point, i) =>
          (i ? 'L ' : 'M ') + point.x.toFixed(1) + ' ' + point.y.toFixed(1)
        ).join(' ') + ' Z'
      : '';
    starPanel='<g data-current-adoption-constellation="true" data-adoption-layout="weighted-observation-orbit">' +
      '<text x="'+left+'" y="394" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">CURRENT ADOPTION CONSTELLATION</text>' +
      '<ellipse cx="'+adoptionCenterX.toFixed(1)+'" cy="'+adoptionCenterY.toFixed(1)+'" rx="'+adoptionRadiusX.toFixed(1)+'" ry="'+adoptionRadiusY.toFixed(1)+'" fill="none" stroke="'+t.line+'" stroke-width=".55" opacity=".14" stroke-dasharray="1 12" data-adoption-observation-orbit="true">' +
        '<animate attributeName="stroke-dashoffset" values="0;-64" dur="24s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<circle cx="'+adoptionCenterX.toFixed(1)+'" cy="'+adoptionCenterY.toFixed(1)+'" r="7.5" fill="none" stroke="'+semanticColors.cyan+'" stroke-width=".7" opacity=".16" data-adoption-lens-core="true">' +
        '<animate attributeName="r" values="5.5;10.5;5.5" dur="7.8s" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".08;.24;.08" dur="7.8s" repeatCount="indefinite"/>' +
      '</circle>' +
      adoptionPoints.map(point =>
        '<line x1="'+adoptionCenterX.toFixed(1)+'" y1="'+adoptionCenterY.toFixed(1)+'" x2="'+point.x.toFixed(1)+'" y2="'+point.y.toFixed(1)+'" stroke="'+point.color+'" stroke-width=".45" opacity=".08"/>'
      ).join('') +
      (adoptionPath
        ? '<path d="'+adoptionPath+'" data-adoption-constellation-thread="ranked" fill="none" stroke="'+semanticColors.violet+'" stroke-width=".75" opacity=".16" stroke-dasharray="1 11">' +
            '<animate attributeName="stroke-dashoffset" values="0;-72" dur="'+(15+rows.length*.6).toFixed(1)+'s" repeatCount="indefinite"/>' +
          '</path>'
        : '') +
      adoptionPoints.map(point =>
        '<g data-adoption-constellation-node="'+point.i+'" data-adoption-x="'+point.x.toFixed(1)+'" data-adoption-y="'+point.y.toFixed(1)+'">' +
          '<circle cx="'+point.x.toFixed(1)+'" cy="'+point.y.toFixed(1)+'" r="'+(point.radius+3).toFixed(1)+'" fill="none" stroke="'+point.color+'" stroke-width=".55" opacity=".10">' +
            '<animate attributeName="opacity" values=".05;.20;.07;.05" dur="'+(8.2+point.i*.37).toFixed(1)+'s" repeatCount="indefinite"/>' +
          '</circle>' +
          '<circle cx="'+point.x.toFixed(1)+'" cy="'+point.y.toFixed(1)+'" r="'+point.radius.toFixed(1)+'" fill="'+point.color+'" opacity=".66">' +
            '<title>'+xml(point.repo.name)+' · '+point.stars+' stars · '+point.forks+' forks</title>' +
            '<animate attributeName="r" values="'+Math.max(2.8,point.radius-.8).toFixed(1)+';'+(point.radius+1.2).toFixed(1)+';'+Math.max(2.8,point.radius-.8).toFixed(1)+'" dur="'+(6.0+point.i*.31).toFixed(1)+'s" repeatCount="indefinite"/>' +
            '<animate attributeName="opacity" values=".42;.86;.48;.42" dur="'+(6.6+point.i*.29).toFixed(1)+'s" repeatCount="indefinite"/>' +
          '</circle>' +
        '</g>'
      ).join('') +
    '</g>';

  }

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="' + domainVisualManifest.observatory.visual + '" data-motion-grammar="' + domainVisualManifest.observatory.motion + '" width="1200" height="'+height+'" viewBox="0 0 1200 '+height+'">' +
    '<rect width="1200" height="'+height+'" fill="'+t.bg+'"/>' +
    cosmicEditorialAtmosphereSvg(t, 12, height, 'observatory') +
    '<text x="64" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">IMPACT + ADOPTION / 12</text>' +
    '<text x="64" y="80" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="30">Impact + adoption, one glance</text>' +
    '<line x1="64" y1="102" x2="1136" y2="102" stroke="'+t.line+'"/>' +
    '<text x="68" y="130" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">ADOPTION SNAPSHOT</text>' +
    headline +
    '<text x="88" y="272" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">STAR DISTRIBUTION / REPOSITORY</text>' +
    distribution +
    '<text x="672" y="272" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">STAR SHARE / REPOSITORY</text>' +
    shares +
    starPanel +
    kineticGlyph(t,12,1084,58,.5) +
    sectionChrome(t,12,height,'observatory') +
    svgBrandMark(t,1136,582) +
  '</svg>';
};

const starMomentumSvg = (themeName) => {
  const t = themes[themeName];
  const events = aggregateStarTimeline;
  const left = 72;
  const right = 1128;
  const top = 122;
  const bottom = 252;
  const width = right - left;
  const height = bottom - top;

  let points = [[left,bottom],[right,bottom]];
  if (events.length) {
    const start = Date.parse(events[0].date + 'T00:00:00Z');
    const end = Math.max(start + 86400000, Date.parse(events.at(-1).date + 'T00:00:00Z'));
    const max = Math.max(1, events.at(-1).cumulative);
    points = events.map(event => {
      const time = Date.parse(event.date + 'T00:00:00Z');
      return [
        left + ((time - start) / (end - start)) * width,
        bottom - (event.cumulative / max) * height
      ];
    });
  }

  const path = points.map(([x,y],i) => (i===0?'M':'L') + x.toFixed(1) + ',' + y.toFixed(1)).join(' ');
  const last = points.at(-1);

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="310" viewBox="0 0 1200 310">' +
    '<rect width="1200" height="310" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 310, 5, 'stars') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">STAR MOMENTUM / 06</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Aggregate public-source star history</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">' +
      'TRACKED SNAPSHOTS: ' + events.length + ' · CURRENT STARS: ' + (events.at(-1)?.cumulative ?? totals.stars) + '</text>' +
    '<line x1="64" y1="116" x2="1136" y2="116" stroke="' + t.line + '"/>' +
    '<path d="' + path + '" fill="none" stroke="' + semanticColors.gold + '" stroke-width="3" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">' +
      '<animate attributeName="stroke-dashoffset" from="1" to="0" dur="1.5s" fill="freeze"/>' +
    '</path>' +
    '<path d="' + path + ' L' + last[0] + ',' + bottom + ' L' + left + ',' + bottom + ' Z" fill="' + semanticColors.gold + '" opacity=".08">' +
      '<animate attributeName="opacity" values=".035;.11;.035" dur="4.2s" repeatCount="indefinite"/>' +
    '</path>' +
    '<circle r="4" fill="' + semanticColors.cyan + '">' +
      '<animateMotion path="' + path + '" dur="7.8s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".25;1;.25" dur="1.8s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="5" fill="' + semanticColors.gold + '">' +
      '<animate attributeName="r" values="4;8;4" dur="2.5s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="72" y="276" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9">' + xml(events[0]?.date || 'NO HISTORY YET') + '</text>' +
    '<text x="1128" y="276" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">' + xml(events.at(-1)?.date || '') + '</text>' +
    kineticGlyph(t, 5, 1084, 58, .5) +
    kineticGlyph(t, 6, 1084, 58, .5) +
    svgBrandMark(t, 1136, 296) +
  '</svg>';
};

const milestoneItems = () => {
  const starredRepos = sourceRepos.filter(repo => Number(repo.stargazers_count || 0) > 0).length;
  const forkedRepos = sourceRepos.filter(repo => Number(repo.forks_count || 0) > 0).length;
  const candidates = [
    ['STARS', totals.stars, [1,5,10,25,50,100,250,500,1000]],
    ['FORKS', totals.forks, [1,5,10,25,50,100,250,500]],
    ['STARRED REPOS', starredRepos, [1,3,5,10,25,50,100]],
    ['FORKED REPOS', forkedRepos, [1,3,5,10,25,50,100]]
  ];

  return candidates.map(([label,value,thresholds]) => {
    const reached = thresholds.filter(t => value >= t);
    const floor = reached.at(-1) || 0;
    const next = thresholds.find(t => value < t) || Math.max(value, floor) * 2 || 1;
    const progress = next === floor ? 1 : Math.max(0, Math.min(1, (value - floor) / (next - floor)));
    return { label, value, floor, next, progress };
  });
};

const milestonesSvg = (themeName) => {
  const t = themes[themeName];
  const items = milestoneItems();
  const cells = items.map((item,i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 140 + col * 500;
    const y = 130 + row * 128;
    const color = [semanticColors.gold, semanticColors.blue, semanticColors.violet][col];
    const circumference = 2 * Math.PI * 30;
    const dash = circumference * item.progress;
    return '<g transform="translate(' + x + ' ' + y + ')">' +
      '<circle cx="38" cy="38" r="38" fill="none" stroke="' + color + '" stroke-width="1" stroke-dasharray="2 7" opacity=".36">' +
        '<animateTransform attributeName="transform" type="rotate" from="0 38 38" to="360 38 38" dur="' + (8.5 + i * .7).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="76" cy="38" r="3" fill="' + color + '">' +
        '<animateTransform attributeName="transform" type="rotate" from="0 38 38" to="360 38 38" dur="' + (5.5 + i * .45).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="r" values="2;4;2" dur="1.9s" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="38" cy="38" r="30" fill="none" stroke="' + t.line + '" stroke-width="7"/>' +
      '<circle cx="38" cy="38" r="30" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round" transform="rotate(-90 38 38)" stroke-dasharray="' + dash.toFixed(1) + ' ' + circumference.toFixed(1) + '">' +
        '<animate attributeName="stroke-dasharray" from="0 ' + circumference.toFixed(1) + '" to="' + dash.toFixed(1) + ' ' + circumference.toFixed(1) + '" dur="1.2s" fill="freeze"/>' +
      '</circle>' +
      '<text x="92" y="27" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.1">' + xml(item.label) + '</text>' +
      '<text x="92" y="57" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="26">' + item.value + '</text>' +
      '<text x="92" y="76" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="9">next ' + item.next + '</text>' +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="390" viewBox="0 0 1200 390">' +
    '<rect width="1200" height="390" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 390, 6, 'milestones') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">OBJECTIVE MILESTONES / 07</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Public adoption thresholds</text>' +
    '<text x="64" y="98" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">OBJECTIVE STAR / FORK SIGNALS ONLY · NO ACTIVITY OR PORTFOLIO-SIZE METRICS</text>' +
    '<line x1="64" y1="112" x2="1136" y2="112" stroke="' + t.line + '"/>' +
    cells +
    kineticGlyph(t, 7, 1082, 58, .52) +
    svgBrandMark(t, 1136, 366) +
  '</svg>';
};


const researchTopologySvg = (themeName) => {
  const t = themes[themeName];
  const repos = fitBySpacing(rankedRepos, 850, 165);
  const signals = fitBySpacing(researchSignals, 1200, 170);
  const cx = 600;
  const cy = 350;
  const repoRadius = 112;
  const signalRadius = 205;

  const repoPos = new Map(repos.map((repo, i) => {
    const a = (-Math.PI / 2) + i * (2 * Math.PI / Math.max(1, repos.length));
    return [repo.name, [cx + Math.cos(a) * repoRadius, cy + Math.sin(a) * repoRadius]];
  }));
  const signalPos = new Map(signals.map((signal, i) => {
    const a = (-Math.PI / 2) + i * (2 * Math.PI / Math.max(1, signals.length));
    return [signal.slug, [cx + Math.cos(a) * signalRadius, cy + Math.sin(a) * signalRadius]];
  }));

  const edges = signals.flatMap((signal, si) =>
    repos.filter(repo => (signal.repoScores.get(repo.name) || 0) > 0).map((repo, ri) => {
      const [x1, y1] = repoPos.get(repo.name);
      const [x2, y2] = signalPos.get(signal.slug);
      return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) +
        '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) +
        '" stroke="' + signalColor(si) + '" stroke-width="1.15" opacity=".22">' +
          '<animate attributeName="opacity" values=".10;.52;.10" dur="' +
          (3.2 + ((si + ri) % 5) * .31).toFixed(2) + 's" repeatCount="indefinite"/>' +
        '</line>' +
        '<circle cx="' + x1.toFixed(1) + '" cy="' + y1.toFixed(1) +
        '" r="2.8" fill="' + signalColor(si) + '" opacity=".88">' +
          '<animate attributeName="cx" values="' + x1.toFixed(1) + ';' + x2.toFixed(1) + ';' +
          x1.toFixed(1) + '" dur="' + (4.8 + ((si + ri) % 4) * .7).toFixed(2) +
          's" begin="-' + (((si + ri) % 5) * .37).toFixed(2) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="cy" values="' + y1.toFixed(1) + ';' + y2.toFixed(1) + ';' +
          y1.toFixed(1) + '" dur="' + (4.8 + ((si + ri) % 4) * .7).toFixed(2) +
          's" begin="-' + (((si + ri) % 5) * .37).toFixed(2) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="opacity" values="0;1;0" dur="' +
          (4.8 + ((si + ri) % 4) * .7).toFixed(2) + 's" repeatCount="indefinite"/>' +
        '</circle>';
    })
  ).join('');

  const repoNodes = repos.map((repo, i) => {
    const [x, y] = repoPos.get(repo.name);
    const rightSide = x >= cx;
    const labelX = x + (rightSide ? 34 : -34);
    const labelAnchor = rightSide ? 'start' : 'end';
    const nameFontSize = adaptiveFontSize(repo.name, 11, 8.4, 16, 0.20);
    const indexLabel = String(i + 1).padStart(2, '0');
    return '<g data-repository-node="' + i + '" data-full-label="' + xml(repo.name) + '">' +
      '<circle cx="' + x + '" cy="' + y + '" r="24" fill="' + t.bg +
      '" stroke="' + t.ink + '" stroke-width="1.6">' +
        '<animate attributeName="r" values="22;25;22" dur="' + (3.1 + i * .22).toFixed(2) +
        's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + x + '" y="' + (y + 4) + '" fill="' + t.ink +
      '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" font-weight="800" text-anchor="middle">' +
      indexLabel + '</text>' +
      '<line x1="' + (x + (rightSide ? 24 : -24)) + '" y1="' + y + '" x2="' + (x + (rightSide ? 30 : -30)) + '" y2="' + y +
      '" stroke="' + t.line + '" stroke-width=".8"/>' +
      '<text x="' + labelX + '" y="' + (y + 4) + '" fill="' + t.ink +
      '" font-family="Arial,Helvetica,sans-serif" font-size="' + nameFontSize.toFixed(1) + '" font-weight="700" text-anchor="' + labelAnchor + '">' +
      xml(repo.name) + '</text>' +
    '</g>';
  }).join('');

  const signalNodes = signals.map((signal, i) => {
    const [x, y] = signalPos.get(signal.slug);
    const color = signalColor(i);
    return '<g>' +
      '<circle cx="' + x + '" cy="' + y + '" r="8" fill="' + color + '">' +
        '<animate attributeName="r" values="7;10;7" dur="' + (2.8 + i * .18).toFixed(2) +
        's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + x + '" y="' + (y + 25) + '" fill="' + t.muted +
      '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="middle">' +
      xml(compactText(titleCaseTopic(signal.slug), 22)) + '</text>' +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="620" viewBox="0 0 1200 620" data-visual-grammar="bounded-relation-orbit">' +
    '<rect width="1200" height="620" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 620, 8, 'topology') +
    '<text x="64" y="42" fill="' + t.soft +
      '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">RESEARCH TOPOLOGY / 08</text>' +
    '<text x="64" y="78" fill="' + t.ink +
      '" font-family="Georgia,Times New Roman,serif" font-size="28">Repositories connected by live research signals</text>' +
    '<line x1="64" y1="100" x2="1136" y2="100" stroke="' + t.line + '"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (signalRadius + 22) +
      '" fill="none" stroke="' + t.line + '" stroke-width=".8" stroke-dasharray="2 11" opacity=".4">' +
      '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy +
      '" to="360 ' + cx + ' ' + cy + '" dur="46s" repeatCount="indefinite"/>' +
    '</circle>' +
    edges + repoNodes + signalNodes +
    '<circle cx="' + cx + '" cy="' + cy + '" r="48" fill="none" stroke="' + t.line +
      '" stroke-dasharray="3 8">' +
      '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy +
      '" to="360 ' + cx + ' ' + cy + '" dur="28s" repeatCount="indefinite"/>' +
    '</circle>' +
    kineticGlyph(t, 8, 1080, 58, .5) +
    '<text x="' + cx + '" y="' + (cy + 6) + '" fill="' + t.ink +
      '" font-family="Georgia,Times New Roman,serif" font-size="24" font-style="italic" text-anchor="middle">X</text>' +
    '<text x="64" y="598" fill="' + t.soft +
      '" font-family="Arial,Helvetica,sans-serif" font-size="8">SAFE LAYOUT ENVELOPE · SIGNAL RADIUS ' +
      signalRadius + ' · REPO RADIUS ' + repoRadius + '</text>' +
    svgBrandMark(t, 1136, 594) +
  '</svg>';
};
const openSourceFootprintSvg = (themeName) => {
  const t = themes[themeName];
  const repos = displayExternalContributions;
  const repoPitch = 52;
  const contentTop = 164;
  const contentSpan = repos.length <= 1
    ? 124
    : Math.max(180, Math.max(0, repos.length - 1) * repoPitch);
  const height = Math.max(360, contentTop + contentSpan + 64);
  const totalsExternal = repos.reduce((acc,item)=>{
    acc.commits += Number(item.commits||0);
    acc.pullRequests += Number(item.pullRequests||0);
    acc.reviews += Number(item.reviews||0);
    return acc;
  },{commits:0,pullRequests:0,reviews:0});

  const sourceTop = contentTop + 20;
  const sourceBottom = contentTop + contentSpan - 20;
  const sourceGap = (sourceBottom - sourceTop) / 2;
  const sources=[
    {key:'commits',label:'COMMITS',value:totalsExternal.commits,color:semanticColors.blue,y:sourceTop},
    {key:'pullRequests',label:'PULL REQUESTS',value:totalsExternal.pullRequests,color:semanticColors.violet,y:sourceTop+sourceGap},
    {key:'reviews',label:'REVIEWS',value:totalsExternal.reviews,color:semanticColors.teal,y:sourceBottom}
  ];
  const repoTop=contentTop;
  const repoGap=repos.length>1?contentSpan/(repos.length-1):0;
  const repoNodes=repos.map((repo,i)=>({...repo,y:repoTop+i*repoGap,color:signalColor(i)}));
  const maxEdge=Math.max(1,...repos.flatMap(repo=>sources.map(s=>Number(repo[s.key]||0))));

  const flows=[];
  sources.forEach((source,si)=>{
    repoNodes.forEach((repo,ri)=>{
      const value=Number(repo[source.key]||0);
      if(value<=0)return;
      const width=1+7.6*Math.sqrt(value/maxEdge);
      const d='M 256 '+source.y+' C 438 '+source.y+', 662 '+repo.y+', 854 '+repo.y;
      flows.push('<path d="'+d+'" fill="none" stroke="'+source.color+'" stroke-width="'+width.toFixed(1)+'" stroke-linecap="round" opacity=".25" stroke-dasharray="'+Math.max(3,width*.9).toFixed(1)+' '+Math.max(9,width*2.8).toFixed(1)+'">' +
        '<animate attributeName="stroke-dashoffset" values="0;-'+Math.max(34,width*6).toFixed(1)+'" dur="'+(6.8+si*.8+ri*.31).toFixed(2)+'s" repeatCount="indefinite"/>' +
      '</path>');
    });
  });

  const sourceSvg=sources.map((s,i)=>
    '<g data-flow-source="'+s.key+'">' +
      '<text x="74" y="'+(s.y-9)+'" fill="'+s.color+'" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="800" letter-spacing="1.2">'+s.label+'</text>' +
      '<text x="74" y="'+(s.y+22)+'" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="27">'+s.value+'</text>' +
      '<line x1="144" y1="'+s.y+'" x2="244" y2="'+s.y+'" stroke="'+s.color+'" stroke-width="1" opacity=".46"/>' +
      '<circle cx="246" cy="'+s.y+'" r="2.8" fill="'+s.color+'"><animate attributeName="r" values="2;4;2" dur="'+(5.4+i*.5).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
    '</g>'
  ).join('');

  const repoSvg=repoNodes.length?repoNodes.map((repo,i)=>{
    const total=Number(repo.total||0);
    const meta=[Number(repo.commits||0)+' C',Number(repo.pullRequests||0)+' PR',Number(repo.reviews||0)+' R',total+' events'].join(' · ');
    return '<g data-flow-target="'+i+'">' +
      '<circle cx="862" cy="'+repo.y.toFixed(1)+'" r="2.8" fill="'+repo.color+'"><animate attributeName="opacity" values=".35;1;.35" dur="'+(5.9+i*.41).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
      '<line x1="870" y1="'+repo.y.toFixed(1)+'" x2="900" y2="'+repo.y.toFixed(1)+'" stroke="'+repo.color+'" stroke-width=".9" opacity=".46"/>' +
      '<text x="914" y="'+(repo.y-6).toFixed(1)+'" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="15">'+xml(compactText(repo.nameWithOwner,31))+'</text>' +
      '<text x="914" y="'+(repo.y+14).toFixed(1)+'" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5">'+xml(meta)+'</text>' +
    '</g>';
  }).join(''):'<text x="600" y="270" fill="'+t.muted+'" font-family="Georgia,Times New Roman,serif" font-size="18" text-anchor="middle">No public collaboration history in this window.</text>';

  return '<svg xmlns="http://www.w3.org/2000/svg" data-visual-grammar="' + domainVisualManifest.open.visual + '" data-motion-grammar="' + domainVisualManifest.open.motion + '" data-flow-scope="adaptive-selected" data-flow-commits="' + totalsExternal.commits + '" data-flow-pull-requests="' + totalsExternal.pullRequests + '" data-flow-reviews="' + totalsExternal.reviews + '" width="1200" height="'+height+'" viewBox="0 0 1200 '+height+'">' +
    '<rect width="1200" height="'+height+'" fill="'+t.bg+'"/>' +
    cosmicEditorialAtmosphereSvg(t, 9, height, 'open') +
    '<text x="64" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">OPEN-SOURCE COLLAB / 09</text>' +
    '<text x="64" y="78" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="30">Contribution types flow into public repositories</text>' +
    '<text x="1136" y="78" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9.5" text-anchor="end">'+displayExternalContributions.length+' CONTRIBUTED REPOS / 365D</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="'+t.line+'"/>' +
    '<text x="74" y="132" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">ACTIVITY TYPE</text>' +
    '<text x="914" y="132" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" letter-spacing="1.2">PUBLIC REPOSITORY</text>' +
    flows.join('') + sourceSvg + repoSvg +
    '<text x="64" y="'+(height-26)+'" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="8.5">SELECTED HIGH-SIGNAL VIEW · FLOW WIDTH ∝ DISPLAYED EVENT COUNT · DASH MOTION = DIRECTION</text>' +
    kineticGlyph(t,9,1080,58,.5) +
    sectionChrome(t,9,height,'open') +
    svgBrandMark(t,1136,height-18) +
  '</svg>';
};

const liveConsoleSvg = (themeName) => {
  const t = themes[themeName];
  const dateOnly = value => String(value || '').slice(0, 10) || '—';
  const build = currentNow.building
    ? currentNow.building.repository + ' · ' + dateOnly(currentNow.building.pushedAt)
    : 'idle';
  const ship = currentNow.shipping
    ? currentNow.shipping.repository + ' ' + (currentNow.shipping.tag || currentNow.shipping.name || '') +
      ' · ' + dateOnly(currentNow.shipping.publishedAt)
    : 'idle';
  const contribute = currentNow.contributing
    ? currentNow.contributing.repository + '#' + currentNow.contributing.number +
      ' · ' + dateOnly(currentNow.contributing.occurredAt)
    : 'idle';

  const lines = [
    ['BUILD', build],
    ['SHIP', ship],
    ['CONTRIB', contribute],
    ['MODE', 'work · release · contribution chronology']
  ];

  const clips = lines.map((_, i) => {
    const y = 128 + i * 34;
    const duration = (1.4 + i * .16).toFixed(2);
    const delay = (i * .45).toFixed(2);
    return '<clipPath id="consoleLine' + i + '">' +
      '<rect x="84" y="' + (y - 19) + '" width="0" height="28">' +
        '<animate attributeName="width" from="0" to="1030" dur="' + duration + 's" begin="' + delay + 's" fill="freeze"/>' +
      '</rect>' +
    '</clipPath>';
  }).join('');

  const lineSvg = lines.map(([key, value], i) => {
    const y = 128 + i * 34;
    return '<g clip-path="url(#consoleLine' + i + ')">' +
      '<text x="84" y="' + y + '" fill="' + semanticColors.teal + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" font-weight="700">$ ' + key + '</text>' +
      '<text x="230" y="' + y + '" fill="' + t.ink + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="13">' + xml(value) + '</text>' +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300" viewBox="0 0 1200 300">' +
    '<defs>' + clips + '</defs>' +
    '<rect width="1200" height="300" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 300, 10, 'console') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">LIVE CONSOLE / 10</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Activity runtime · current public event pointers</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="' + t.line + '"/>' +
    '<rect x="64" y="108" width="1072" height="150" rx="8" fill="' + t.ghost + '" stroke="' + t.line + '"/>' +
    '<circle cx="86" cy="122" r="4" fill="' + semanticColors.gold + '"/>' +
    '<circle cx="102" cy="122" r="4" fill="' + semanticColors.violet + '"/>' +
    '<circle cx="118" cy="122" r="4" fill="' + semanticColors.teal + '"/>' +
    lineSvg +
    '<rect x="66" y="112" width="1068" height="2" fill="' + semanticColors.teal + '" opacity=".18">' +
      '<animate attributeName="y" values="112;252;112" dur="4.6s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".04;.28;.04" dur="4.6s" repeatCount="indefinite"/>' +
    '</rect>' +
    '<path d="M 1030 140 C 1050 120 1066 160 1084 140 C 1100 122 1114 158 1126 140" fill="none" stroke="' + semanticColors.violet + '" stroke-width="1.3" opacity=".45" pathLength="1" stroke-dasharray=".18 .12">' +
      '<animate attributeName="stroke-dashoffset" values="0;-.6" dur="2s" repeatCount="indefinite"/>' +
    '</path>' +
    kineticGlyph(t, 10, 1084, 58, .46) +
    sectionChrome(t, 10, 300) +
    '<rect x="1104" y="231" width="8" height="16" fill="' + semanticColors.teal + '">' +
      '<animate attributeName="opacity" values="1;0;1" dur=".9s" repeatCount="indefinite"/>' +
    '</rect>' +
    '<line x1="64" y1="276" x2="1136" y2="276" stroke="' + t.line + '"/>' +
    svgBrandMark(t, 1136, 292) +
  '</svg>';
};


const nameGeometrySvg = (themeName) => {
  const t = themes[themeName];
  const letters = [...String(profileAuthority.login || username).toUpperCase()];
  const available = 900;
  const step = letters.length > 1
    ? Math.min(112, available / (letters.length - 1))
    : 0;
  const startX = 600 - step * Math.max(0, letters.length - 1) / 2;
  const baseline = 188;

  const orderedSubsequence = target => {
    const indices = [];
    let cursor = 0;
    letters.forEach((letter, index) => {
      if (cursor < target.length && letter === target[cursor]) {
        indices.push(index);
        cursor += 1;
      }
    });
    return cursor === target.length ? indices : [];
  };

  const zeroSequence = orderedSubsequence('ZERO');
  const alephSequence = orderedSubsequence('ALEPH');
  const zeroIndices = new Set(zeroSequence);
  const alephIndices = new Set(alephSequence);
  const sharedIndices = zeroSequence.filter(index => alephIndices.has(index));
  const focusIndex = sharedIndices[0] ??
    Math.floor(Math.max(0, letters.length - 1) / 2);

  const letterSvg = letters.map((letter, i) => {
    const x = startX + i * step;
    const inZero = zeroIndices.has(i);
    const inAleph = alephIndices.has(i);
    const color = i === focusIndex
      ? semanticColors.gold
      : inZero && inAleph
        ? semanticColors.violet
        : inZero
          ? semanticColors.blue
          : inAleph
            ? semanticColors.teal
            : t.ink;
    return '<g>' +
      '<text x="' + x + '" y="' + baseline + '" fill="' + color + '" font-family="Georgia,Times New Roman,serif" font-size="54" font-style="' + (i === focusIndex ? 'italic' : 'normal') + '" text-anchor="middle">' + letter + '</text>' +
      '<circle cx="' + x + '" cy="' + (baseline - 18) + '" r="' + (i === focusIndex ? 26 : 16) + '" fill="none" stroke="' + color + '" stroke-width="' + (i === focusIndex ? 1.6 : .9) + '" stroke-dasharray="' + (i === focusIndex ? '4 6' : '2 8') + '" opacity="' + (i === focusIndex ? .72 : .34) + '">' +
        '<animateTransform attributeName="transform" type="rotate" from="0 ' + x + ' ' + (baseline - 18) + '" to="' + (i % 2 ? -360 : 360) + ' ' + x + ' ' + (baseline - 18) + '" dur="' + (9 + i * .8).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="' + x + '" cy="' + (baseline - 18) + '" r="3" fill="' + color + '">' +
        '<animate attributeName="r" values="2;4.5;2" dur="' + (2.2 + i * .17).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>';
  }).join('');

  const zeroXs = zeroSequence.map(index => startX + index * step);
  const zeroStart = zeroXs.length ? Math.min(...zeroXs) - 48 : 0;
  const zeroWidth = zeroXs.length
    ? Math.max(...zeroXs) - Math.min(...zeroXs) + 96
    : 0;
  const alephPath = alephSequence.map((index, i) => [
    startX + index * step,
    92 + (i % 2 === 0 ? 24 : 0)
  ]);
  const alephD = alephPath
    .map(([x,y], i) => (i === 0 ? 'M' : 'L') + x + ' ' + y)
    .join(' ');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="320" viewBox="0 0 1200 320">' +
    '<rect width="1200" height="320" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 320, 15, 'name') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">IDENTITY GEOMETRY / 15</text>' +
    '<text x="64" y="77" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="27">Unknown → zero → aleph → infinity</text>' +
    '<line x1="64" y1="96" x2="1136" y2="96" stroke="' + t.line + '"/>' +
    '<rect x="' + zeroStart + '" y="132" width="' + zeroWidth + '" height="82" rx="41" fill="none" stroke="' + semanticColors.blue + '" stroke-width="1.3" stroke-dasharray="8 9" opacity=".52">' +
      '<animate attributeName="stroke-dashoffset" values="0;-34" dur="4.5s" repeatCount="indefinite"/>' +
    '</rect>' +
    '<text x="' + (zeroStart + zeroWidth/2) + '" y="239" fill="' + semanticColors.blue + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" text-anchor="middle" letter-spacing="1.8">ZERO</text>' +
    '<path d="' + alephD + '" fill="none" stroke="' + semanticColors.teal + '" stroke-width="1.4" stroke-dasharray="5 8" opacity=".7">' +
      '<animate attributeName="stroke-dashoffset" values="0;-39" dur="5.8s" repeatCount="indefinite"/>' +
    '</path>' +
    '<circle r="4" fill="' + semanticColors.gold + '">' +
      '<animateMotion path="' + alephD + '" dur="7s" repeatCount="indefinite"/>' +
      '<animate attributeName="r" values="2.5;5;2.5" dur="1.5s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="600" y="119" fill="' + semanticColors.teal + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" text-anchor="middle" letter-spacing="1.8">ALEPH / ORDERED SUBSEQUENCE</text>' +
    letterSvg +
    '<g transform="translate(600 270)">' +
      '<text x="-170" y="0" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="middle">X · UNKNOWN</text>' +
      '<text x="0" y="4" fill="' + semanticColors.gold + '" font-family="Georgia,Times New Roman,serif" font-size="24" font-style="italic" text-anchor="middle">ℵ₀</text>' +
      '<ellipse cx="0" cy="-5" rx="44" ry="14" fill="none" stroke="' + semanticColors.violet + '" stroke-width="1" stroke-dasharray="4 7">' +
        '<animateTransform attributeName="transform" type="rotate" from="0 0 -5" to="360 0 -5" dur="12s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<text x="170" y="0" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="middle">∞ · INFINITY</text>' +
      '<path d="M 122 -6 C 142 -28 168 -28 188 -6 C 208 16 234 16 254 -6 C 234 -28 208 -28 188 -6 C 168 16 142 16 122 -6" fill="none" stroke="' + semanticColors.magenta + '" stroke-width="1.4" opacity=".62" stroke-dasharray="5 6">' +
        '<animate attributeName="stroke-dashoffset" values="0;-30" dur="3.8s" repeatCount="indefinite"/>' +
      '</path>' +
    '</g>' +
    scanningVeil(t, semanticColors.violet, 78, 104, 1044, 162, 12) +
    kineticGlyph(t, 15, 1082, 58, .5) +
    sectionChrome(t, 15, 320) +
    svgBrandMark(t, 1136, 302) +
  '</svg>';
};

const publicationConstellationSvg = (themeName) => {
  const t = themes[themeName];
  const works = displayOrcidWorks;
  const cx = 600;
  const cy = 230;
  const rx = 390;
  const ry = 112;

  const nodes = works.length ? works.map((work, i) => {
    const angle = (-Math.PI / 2) + i * (2 * Math.PI / works.length);
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    const color = signalColor(i);
    const year = work.year || (work.date ? String(work.date).slice(0,4) : '');
    const shortTitle = compactText(work.title, 26);
    return '<g>' +
      '<line x1="' + cx + '" y1="' + cy + '" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="' + color + '" stroke-width="1" opacity=".22" stroke-dasharray="4 8">' +
        '<animate attributeName="stroke-dashoffset" values="0;-24" dur="' + (4.4 + i*.45).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</line>' +
      '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="18" fill="' + t.bg + '" stroke="' + color + '" stroke-width="1.8">' +
        '<animate attributeName="r" values="16;21;16" dur="' + (2.8 + i*.27).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="' + (x + 27).toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3" fill="' + color + '">' +
        '<animateTransform attributeName="transform" type="rotate" from="0 ' + x.toFixed(1) + ' ' + y.toFixed(1) + '" to="360 ' + x.toFixed(1) + ' ' + y.toFixed(1) + '" dur="' + (5.2 + i*.4).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + x.toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="10" text-anchor="middle">' + xml(year || '—') + '</text>' +
      '<text x="' + x.toFixed(1) + '" y="' + (y + 42).toFixed(1) + '" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="8" text-anchor="middle">' + xml(shortTitle) + '</text>' +
    '</g>';
  }).join('') :
    '<text x="' + cx + '" y="' + (cy + 6) + '" fill="' + t.muted + '" font-family="Georgia,Times New Roman,serif" font-size="18" text-anchor="middle">ORCID constellation dormant · no public works yet</text>';

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="420" viewBox="0 0 1200 420">' +
    '<rect width="1200" height="420" fill="' + t.bg + '"/>' +
    detailCosmicBackdropSvg(t, 1200, 420, 16, 'publications') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">PUBLICATION CONSTELLATION / 16</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">ORCID works in research orbit</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">Nodes, dates, and titles are generated from public ORCID works.</text>' +
    '<line x1="64" y1="118" x2="1136" y2="118" stroke="' + t.line + '"/>' +
    '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="' + t.line + '" stroke-width="1" stroke-dasharray="3 9" opacity=".5">' +
      '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy + '" to="360 ' + cx + ' ' + cy + '" dur="36s" repeatCount="indefinite"/>' +
    '</ellipse>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="48" fill="' + t.ghost + '" stroke="' + t.line + '">' +
      '<animate attributeName="r" values="44;52;44" dur="5.2s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="31" fill="none" stroke="' + semanticColors.teal + '" stroke-width="1.2" stroke-dasharray="4 7">' +
      '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy + '" to="-360 ' + cx + ' ' + cy + '" dur="12s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="' + cx + '" y="' + (cy - 3) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="17" text-anchor="middle">ORCID</text>' +
    '<text x="' + cx + '" y="' + (cy + 18) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8" text-anchor="middle">' + xml(orcidId) + '</text>' +
    nodes +
    scanningVeil(t, semanticColors.teal, 78, 128, 1044, 220, 12.5) +
    kineticGlyph(t, 16, 1082, 58, .5) +
    sectionChrome(t, 16, 420) +
    svgBrandMark(t, 1136, 400) +
  '</svg>';
};

const longViewSvg = (themeName) => {
  const t = themes[themeName];
  const repos = longViewRepos;
  const nowMs = Date.now();
  const timeValues = repos.map(repo => Date.parse(repo.created_at || '')).filter(Number.isFinite);
  const startMs = timeValues.length ? Math.min(...timeValues) : nowMs - 365 * 86400000;
  const endMs = Math.max(nowMs, ...(timeValues.length ? timeValues : [nowMs]));
  const spanMs = Math.max(1, endMs - startMs);
  const left = 310;
  const right = 1120;
  const width = right - left;
  const xFor = value => left + ((Math.max(startMs, Math.min(endMs, value)) - startMs) / spanMs) * width;
  const height = Math.max(430, 154 + repos.length * 46 + 76);

  const ticks = Array.from({ length: 5 }, (_, i) => {
    const ratio = i / 4;
    const when = startMs + ratio * spanMs;
    const x = left + ratio * width;
    const date = new Date(when);
    const label = date.getUTCFullYear() + '-' + String(date.getUTCMonth() + 1).padStart(2, '0');
    return '<line x1="' + x.toFixed(1) + '" y1="132" x2="' + x.toFixed(1) + '" y2="' + (height - 54) + '" stroke="' + t.line + '" stroke-width=".65" stroke-dasharray="2 8"/>' +
      '<text x="' + x.toFixed(1) + '" y="126" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="' + (i === 0 ? 'start' : i === 4 ? 'end' : 'middle') + '">' + label + '</text>';
  }).join('');

  const rows = repos.map((repo, i) => {
    const y = 166 + i * 46;
    const nameFontSize = adaptiveFontSize(repo.name, 15, 12.2, 18, 0.23);
    const created = Date.parse(repo.created_at || '') || startMs;
    const createdX = xFor(created);
    const presentX = right;
    const color = signalColor(i);
    return '<g data-repo-lifecycle="' + i + '" data-repo="' + xml(repo.name) + '" data-repo-tenure="creation-to-present">' +
      '<text x="64" y="' + (y - 3) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="' + nameFontSize.toFixed(1) + '" font-style="italic"' + svgFitAttributes(repo.name, 214, nameFontSize, .52) + '>' + xml(repo.name) + '</text>' +
      '<circle cx="286" cy="' + y + '" r="2.4" fill="' + color + '" opacity=".72"/>' +
      '<line x1="' + createdX.toFixed(1) + '" y1="' + y + '" x2="' + right + '" y2="' + y + '" stroke="' + t.line + '" stroke-width=".8"/>' +
      '<line x1="' + createdX.toFixed(1) + '" y1="' + y + '" x2="' + presentX.toFixed(1) + '" y2="' + y + '" stroke="' + color + '" stroke-width="2.6" opacity=".48"/>' +
      '<circle cx="' + createdX.toFixed(1) + '" cy="' + y + '" r="3" fill="' + t.bg + '" stroke="' + color + '" stroke-width="1.2"/>' +
      '<circle cx="' + presentX.toFixed(1) + '" cy="' + y + '" r="3.8" fill="' + color + '" opacity=".64">' +
        '<animate attributeName="opacity" values=".38;.76;.38" dur="' + (7.2 + i * .55).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>';
  }).join('');

  const earliest = new Date(startMs).toISOString().slice(0, 10);
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="' + height + '" viewBox="0 0 1200 ' + height + '" data-visual-grammar="' + domainVisualManifest.long.visual + '" data-motion-grammar="' + domainVisualManifest.long.motion + '">' +
    '<rect width="1200" height="' + height + '" fill="' + t.bg + '"/>' +
    cosmicEditorialAtmosphereSvg(t, 18, height, 'long') +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">PORTFOLIO EVOLUTION / 18</text>' +
    '<text x="64" y="80" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Repositories across their public tenures</text>' +
    '<text x="64" y="104" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">Each lane spans creation → present · color = stable project accent.</text>' +
    '<text x="1136" y="80" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9" text-anchor="end">' +
      repos.length + ' REPOS · SINCE ' + earliest +
    '</text>' +
    '<line x1="64" y1="116" x2="1136" y2="116" stroke="' + t.line + '"/>' +
    ticks + rows +
    '<rect x="' + left + '" y="136" width="22" height="' + Math.max(80, height - 202) + '" fill="' + semanticColors.redShift + '" opacity=".025"><animate attributeName="x" values="' + left + ';' + (right - 22) + ';' + left + '" dur="31s" repeatCount="indefinite"/></rect>' +
    '<text x="64" y="' + (height - 28) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5">CREATION → PRESENT · OPEN CIRCLE = ORIGIN · FILLED BEACON = CURRENT HORIZON</text>' +
    sectionChrome(t, 18, height, 'long') +
    svgBrandMark(t, 1136, height - 18) +
  '</svg>';
};

const eventHorizonSvg = (themeName, variant = 'hero') => {
  const t = themes[themeName];
  const domain = variant === 'galaxy' ? 'galaxy' : 'hero';
  const dna = domainMotionDna?.[domain] || {};
  const composition = dna?.composition || {};
  const energy = Math.max(0, Math.min(1, Number(dna?.energy || .5)));
  const centerX = Math.max(.35, Math.min(.65, Number(composition.centerX || .5)));
  const centerY = Math.max(.35, Math.min(.65, Number(composition.centerY || .5)));
  const eccentricity = Math.max(.4, Math.min(.8, Number(composition.eccentricity || .56)));
  const direction = Number(composition.rotationDirection || 1) >= 0 ? 1 : -1;
  const baseY = 54 + (centerY - .5) * 18;
  const amplitude = 11 + energy * 8 + eccentricity * 5;
  const phase = (centerX - .5) * 72 * direction;
  const fmt = value => Number(value).toFixed(1).replace(/\.0$/, '');

  const wave = (y, polarity = 1, shift = 0) => {
    const a = amplitude * polarity;
    return 'M0 0H1200V' + fmt(y) +
      ' C' + fmt(1060 + shift) + ' ' + fmt(y + a) +
      ' ' + fmt(940 + shift * .6) + ' ' + fmt(y - a * .72) +
      ' ' + fmt(780 + shift * .35) + ' ' + fmt(y + a * .42) +
      ' C' + fmt(596 - shift * .18) + ' ' + fmt(y + a * 1.18) +
      ' ' + fmt(444 - shift * .44) + ' ' + fmt(y - a * .56) +
      ' ' + fmt(270 - shift * .72) + ' ' + fmt(y + a * .62) +
      ' C160 ' + fmt(y + a * .92) +
      ' 84 ' + fmt(y + a * .18) +
      ' 0 ' + fmt(y + a * .74) + ' Z';
  };

  const contour = (y, polarity = 1, shift = 0) => {
    const a = amplitude * .82 * polarity;
    return 'M0 ' + fmt(y) +
      ' C' + fmt(156 + shift) + ' ' + fmt(y - a * .68) +
      ' ' + fmt(304 + shift * .6) + ' ' + fmt(y + a * .82) +
      ' ' + fmt(468 + shift * .35) + ' ' + fmt(y - a * .32) +
      ' C' + fmt(650 - shift * .1) + ' ' + fmt(y - a * 1.02) +
      ' ' + fmt(814 - shift * .42) + ' ' + fmt(y + a * .72) +
      ' ' + fmt(982 - shift * .68) + ' ' + fmt(y - a * .46) +
      ' C1070 ' + fmt(y - a * .72) +
      ' 1142 ' + fmt(y - a * .12) +
      ' 1200 ' + fmt(y - a * .60);
  };

  const waveA = wave(baseY, 1, phase);
  const waveB = wave(baseY + 10, -1, -phase * .72);
  const waveC = wave(baseY - 6, .72, phase * .48);
  const layerA = wave(baseY + 10, .72, -phase * .46);
  const layerB = wave(baseY + 18, -.64, phase * .58);
  const accentA = contour(baseY + 24, 1, phase);
  const accentB = contour(baseY + 18, -1, -phase * .8);

  const accent = variant === 'galaxy' ? semanticColors.violet : semanticColors.blueBright;
  const starAccent = variant === 'galaxy' ? semanticColors.blueBright : semanticColors.cyan;
  const tonal = variant === 'galaxy' ? 'galaxy-to-editorial' : 'hero-to-editorial';
  const xA = 152 + centerX * 48;
  const xB = 586 + phase * .6;
  const xC = 1018 + (1 - centerX) * 48;
  const lineY = baseY + 18;

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="118" viewBox="0 0 1200 118" ' +
    'data-visual-grammar="event-horizon-transition" data-motion-grammar="contour-morph" ' +
    'data-event-horizon-style="signal-shaped-v' + PROFILE_RENDER_CONTRACT + '" data-event-horizon-variant="' + variant + '" ' +
    'data-tonal-transition="' + tonal + '" data-composition-dna="live" ' +
    'data-motion-energy="' + energy.toFixed(3) + '">' +
    '<rect width="1200" height="118" fill="' + t.bg + '"/>' +
    '<path fill="' + cosmicTheme.bg + '" d="' + waveA + '">' +
      '<animate attributeName="d" dur="' + motionSeconds(dna, 34) + 's" repeatCount="indefinite" keyTimes="0;.33;.66;1" calcMode="spline" keySplines=".2 0 .2 1;.2 0 .2 1;.2 0 .2 1" values="' +
        waveA + ';' + waveB + ';' + waveC + ';' + waveA + '"/>' +
    '</path>' +
    '<path fill="' + semanticColors.deepBlue + '" opacity="' + (.12 + energy * .16).toFixed(3) + '" d="' + layerA + '">' +
      '<animate attributeName="d" dur="' + motionSeconds(dna, 41) + 's" begin="-13s" repeatCount="indefinite" keyTimes="0;.5;1" values="' +
        layerA + ';' + layerB + ';' + layerA + '"/>' +
    '</path>' +
    '<line x1="0" y1="' + fmt(lineY) + '" x2="1200" y2="' + fmt(lineY) + '" stroke="' +
      (themeName === 'dark' ? '#f8fafc' : '#050811') + '" stroke-width=".45" opacity=".10"/>' +
    '<path fill="none" stroke="' + accent + '" stroke-width=".7" opacity="' + (.16 + energy * .14).toFixed(3) + '" d="' + accentA + '">' +
      '<animate attributeName="d" dur="' + motionSeconds(dna, 47) + 's" repeatCount="indefinite" keyTimes="0;.5;1" values="' +
        accentA + ';' + accentB + ';' + accentA + '"/>' +
    '</path>' +
    '<g opacity="' + (.26 + energy * .22).toFixed(3) + '" data-transition-particles="signal-derived">' +
      '<circle cx="' + fmt(xA) + '" cy="' + fmt(lineY - 2) + '" r="1.5" fill="' + starAccent + '">' +
        '<animate attributeName="cy" values="' + fmt(lineY - 6) + ';' + fmt(lineY + 4) + ';' + fmt(lineY - 6) + '" dur="' + motionSeconds(dna, 13) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="' + fmt(xB) + '" cy="' + fmt(lineY - 10) + '" r="1.3" fill="' + semanticColors.starWhite + '">' +
        '<animate attributeName="opacity" values=".16;.92;.16" dur="' + motionSeconds(dna, 9) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<circle cx="' + fmt(xC) + '" cy="' + fmt(lineY - 4) + '" r="1.8" fill="' + accent + '">' +
        '<animate attributeName="cy" values="' + fmt(lineY) + ';' + fmt(lineY - 12) + ';' + fmt(lineY) + '" dur="' + motionSeconds(dna, 17) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>' +
  '</svg>';
};

const horizonSvg = themeName => eventHorizonSvg(themeName, 'hero');
const galaxyHorizonSvg = themeName => eventHorizonSvg(themeName, 'galaxy');

const domainContinuumSvg = (themeName, variant = 'research') => {
  const t = themes[themeName];
  const domainByVariant = {
    research: 'research',
    open: 'open',
    activity: 'activity',
    adoption: 'observatory'
  };
  const domainId = domainByVariant[variant] || 'research';
  const spec = domainVisualManifest[domainId] || domainVisualManifest.research;
  const accent = signalColor(spec.accent || 0);
  const accentB = signalColor((spec.accent || 0) + 3);
  const height = 96;
  const nebula = volumetricNebulaSvg(1200, height, 30 + (spec.accent || 0), 'continuum-' + variant, {
    intensity: .60,
    focusWeight: .72,
    motionAmplitude: .72,
    durationScale: 1.08,
    centerX: variant === 'open' ? .56 : variant === 'activity' ? .66 : .60,
    centerY: .52,
    colorA: accent,
    colorB: accentB,
    colorC: semanticColors.deepBlue
  });
  let phenomenon = '';

  if (variant === 'research') {
    phenomenon = [0,1,2,3].map(i => {
      const y = 30 + i * 11;
      return '<path d="M 40 ' + y + ' C 280 ' + (y-12+i*3) + ', 520 ' + (y+15-i*2) + ', 760 ' + (y-5+i*4) +
        ' S 1010 ' + (y+12-i*3) + ', 1160 ' + (y-4) + '" fill="none" stroke="' + (i%2?accentB:accent) +
        '" stroke-width="' + (.62+i*.10).toFixed(2) + '" opacity=".24" stroke-dasharray="' + (2+i) + ' ' + (14+i*2) + '">' +
        '<animate attributeName="stroke-dashoffset" values="0;-120" dur="' + (18+i*3) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".11;.38;.11" dur="' + (13+i*2) + 's" repeatCount="indefinite"/>' +
      '</path>';
    }).join('');
  } else if (variant === 'open') {
    phenomenon = [0,1,2].map(i => {
      const y = 26 + i * 21;
      const path = 'M 50 ' + y + ' C 300 ' + (y-18) + ', 560 ' + (y+20) + ', 820 ' + (y-5) + ' S 1050 ' + (y+18) + ', 1160 ' + y;
      return '<path id="continuum-open-' + i + '" d="' + path + '" fill="none" stroke="' + (i===1?accentB:accent) +
        '" stroke-width="' + (1.05+i*.28).toFixed(2) + '" opacity=".24"/>' +
        '<circle r="' + (1.5+i*.35).toFixed(1) + '" fill="' + (i===1?accentB:accent) + '" opacity=".72">' +
          '<animateMotion path="' + path + '" dur="' + (10+i*3) + 's" begin="' + (-i*2.3).toFixed(1) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="opacity" values=".18;.86;.18" dur="' + (5+i) + 's" repeatCount="indefinite"/>' +
        '</circle>';
    }).join('');
  } else if (variant === 'activity') {
    phenomenon = [0,1,2,3].map(i => {
      const y = 18 + i * 18;
      const x1 = 80 + i * 120;
      return '<g opacity=".62">' +
        '<line x1="' + x1 + '" y1="' + (y+8) + '" x2="' + (x1+180) + '" y2="' + (y-9) +
          '" stroke="' + (i%2?accentB:accent) + '" stroke-width="' + (1.25+i*.17).toFixed(2) + '" opacity=".28"/>' +
        '<circle cx="' + (x1+22) + '" cy="' + (y+6) + '" r="' + (1.8+i*.18).toFixed(1) + '" fill="' + (i%2?accentB:accent) + '">' +
          '<animate attributeName="cx" values="' + x1 + ';' + (x1+880) + ';' + x1 + '" dur="' + (13+i*2.2).toFixed(1) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="cy" values="' + (y+9) + ';' + (y-5) + ';' + (y+9) + '" dur="' + (13+i*2.2).toFixed(1) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="opacity" values="0;.9;0" dur="' + (13+i*2.2).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '</circle>' +
      '</g>';
    }).join('');
  } else {
    phenomenon =
      '<g transform="translate(600 48)">' +
        [0,1,2].map(i =>
          '<ellipse cx="0" cy="0" rx="' + (120+i*92) + '" ry="' + (16+i*9) + '" fill="none" stroke="' + (i===1?accentB:accent) +
          '" stroke-width="' + (.76-i*.08).toFixed(2) + '" opacity="' + (.24-i*.035).toFixed(3) + '">' +
            '<animate attributeName="rx" values="' + (105+i*88) + ';' + (145+i*102) + ';' + (105+i*88) + '" dur="' + (18+i*6) + 's" repeatCount="indefinite"/>' +
            '<animate attributeName="opacity" values=".08;.34;.08" dur="' + (15+i*5) + 's" repeatCount="indefinite"/>' +
          '</ellipse>'
        ).join('') +
      '</g>' +
      '<rect x="0" y="14" width="86" height="68" fill="' + accent + '" opacity=".025">' +
        '<animate attributeName="x" values="-86;1200;-86" dur="19s" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".01;.09;.01" dur="19s" repeatCount="indefinite"/>' +
      '</rect>';
  }

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="' + height + '" viewBox="0 0 1200 ' + height + '" ' +
    'data-visual-grammar="cosmic-domain-continuum" data-motion-grammar="' + (variant === 'research' ? 'spectral-residue-flow' :
      variant === 'open' ? 'stellar-current-flow' :
      variant === 'activity' ? 'meteor-crossing-flow' : 'observatory-lens-flow') + '" ' +
    'data-cosmic-continuum="true" data-continuum-variant="' + variant + '" data-domain="' + domainId + '">' +
      '<rect width="1200" height="' + height + '" fill="' + t.bg + '"/>' +
      nebula +
      phenomenon +
      '<line x1="64" y1="48" x2="1136" y2="48" stroke="' + t.line + '" stroke-width=".45" opacity=".16"/>' +
    '</svg>';
};

const researchHorizonSvg = themeName => domainContinuumSvg(themeName, 'research');
const openHorizonSvg = themeName => domainContinuumSvg(themeName, 'open');
const activityHorizonSvg = themeName => domainContinuumSvg(themeName, 'activity');
const adoptionHorizonSvg = themeName => domainContinuumSvg(themeName, 'adoption');

const footerSvg = (themeName) => {
  const t = themes[themeName];
  const dots = Array.from({length:18},(_,i) => {
    const x = 64 + i * 63;
    const color = signalColor(i);
    return '<circle cx="' + x + '" cy="40" r="3" fill="' + color + '">' +
      '<animate attributeName="cy" values="40;29;40;51;40" dur="' + (3.2+i*.12).toFixed(2) + 's" begin="' + (-i*.09).toFixed(2) + 's" repeatCount="indefinite"/>' +
    '</circle>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="82" viewBox="0 0 1200 82">' +
    '<rect width="1200" height="82" fill="' + t.bg + '"/>' +
    '<line x1="64" y1="12" x2="1136" y2="12" stroke="' + t.line + '"/>' +
    dots +
    '<text x="1136" y="70" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end" letter-spacing="1.2">FROM THE UNKNOWN, THROUGH ZERO, TOWARD INFINITY.</text>' +
  '</svg>';
};

const zhSvgReplacements = [
  ['SELECTED', '精选'],
  ['PUBLIC SOURCE', '公开源码'],
  ['Comparable public project tenures · color = stable project accent · beacon size = portfolio age.', '可比较的公开项目存续期 · 颜色 = 稳定项目强调色 · 信标大小 = 作品年龄。'],
  ['SAME TIME SCALE · STABLE PROJECT ACCENTS', '统一时间尺度 · 稳定项目强调色'],
  ['Each lane spans creation → present · color = stable project accent.', '每条轨道表示创建 → 当前 · 颜色 = 稳定项目强调色。'],
  ['Creation → present', '创建 → 当前'],
  ['Comparable public project tenures · color = primary language · beacon size = portfolio age.', '可比较的公开项目存续期 · 颜色 = 主语言 · 信标大小 = 作品年龄。'],
  ['CREATED → PRESENT', '创建 → 当前'],
  ['SAME TIME SCALE · PUBLIC PROJECT TENURE', '统一时间尺度 · 公开项目存续期'],
  ['Repositories across their public tenures', '公开仓库的存续时间场'],
  ['Each lane spans creation → present · color = primary language.', '每条轨道表示创建 → 当前 · 颜色 = 主语言。'],
  ['CREATION → PRESENT · OPEN CIRCLE = ORIGIN · FILLED BEACON = CURRENT HORIZON', '创建 → 当前 · 空心圆 = 起点 · 实心信标 = 当前边界'],
  ['OPEN = CREATED · FILLED = CURRENT HORIZON', '空心 = 创建 · 实心 = 当前边界'],
  ['Questions become models. Models become code. Reality tests both.', '问题成为模型。模型成为代码。现实检验二者。'],
  ['Questions become models. Models become code.', '问题成为模型。模型成为代码。'],
  ['Reality tests both.', '现实检验二者。'],
  ['IDENTITY VECTOR', '身份向量'],
  ['UNKNOWN → ZERO → ALEPH → INFINITY', '未知 → 零 → 阿列夫 → 无限'],
  ['LIVE CONTEXT', '实时语境'],
  ['CODE MIX', '代码构成'],
  ['GitHub since ', 'GitHub 始于 '],
  ['QUESTION → MODEL → CODE → REALITY', '问题 → 模型 → 代码 → 现实'],
  ['UNKNOWN · ZERO · INFINITY', '未知 · 零 · 无限'],
  ['unknown / x', '未知 / x'],
  ['aleph', '阿列夫'],
  ['PROFILE / 00 · LIVE', '档案 / 00 · 实时'],
  ['PROFILE / 00', '档案 / 00'],
  ['UNKNOWN → MODEL → SYSTEM → EVIDENCE', '未知 → 模型 → 系统 → 证据'],
  ['LIVE RESEARCH SIGNALS', '实时研究信号'],
  ['COSMIC ORBIT DERIVED FROM LIVE RESEARCH SIGNALS', '几何体由实时研究信号驱动'],
  ['SYSTEMS', '系统'],
  ['MODELING', '建模'],
  ['INTELLIGENCE', '智能'],
  ['ENGINEERING', '工程'],
  ['LIVE PROFILE', '实时概览'],
  ['>NOW<', '>当前<'],
  ['BUILDING', '构建'],
  ['SHIPPING', '发布'],
  ['CONTRIBUTING', '协作'],
  ['SOURCE REPOS', '源码仓库'],
  ['RESEARCH RELATIONS / 01', '研究关系 / 01'],
  ['RESEARCH ATLAS', '研究图谱'],
  ['Repository × signal matrix', '仓库 × 信号矩阵'],
  ['DOT AREA = RELATION STRENGTH', '圆点面积 = 关联强度'],
  ['RESEARCH COMPOSITION / 01B', '研究构成 / 01B'],
  ['Weighted research-signal mosaic', '加权研究信号马赛克'],
  ['Tile area follows the current research-signal score; labels report repository coverage.', '区块面积跟随当前研究信号得分；标签展示仓库覆盖数。'],
  [' repos · score ', ' 个仓库 · 得分 '],
  ['Repository × research signal matrix', '仓库 × 研究信号矩阵'],
  ['Derived from public repository topics, names, descriptions, and code-language context.', '由公开仓库主题、名称、描述与代码语言语境自动推导。'],
  ['LARGER / DARKER DOT = STRONGER REPOSITORY-SIGNAL RELATION · NO MANUAL DOMAIN LIST', '圆点越大 / 越深 = 仓库与研究信号关联越强 · 无人工领域清单'],
  ['CAPABILITY FIELD / 04', '能力场 / 04'],
  ['Implementation × research, in polar form', '实现基础 × 研究方向 · 极坐标表达'],
  ['NORMALIZED PER FIELD', '各字段独立归一化'],
  ['CODE LANGUAGE FIELD', '代码语言场'],
  ['RESEARCH SIGNAL FIELD', '研究信号场'],
  ['languages · ', '种语言 · '],
  ['% shown', '% 已展示'],
  ['signals · ', '个信号 · '],
  ['repo-relations', '仓库关联'],
  ['CAPABILITY INDEX / 04', '能力索引 / 04'],
  ['Code languages × research signals', '代码语言 × 研究信号'],
  ['CODE / BYTES', '代码 / 字节'],
  ['RESEARCH / SIGNALS', '研究 / 信号'],
  ['OPEN-SOURCE PULSE / 02', '开源脉搏 / 02'],
  ['PUBLIC SOURCE REPOS', '公开源码仓库'],
  ['TOTAL STARS', '总 STAR'],
  ['TOTAL FORKS', '总 FORK'],
  ['REPOSITORY DISTRIBUTION / 02', '仓库分布 / 02'],
  ['Portfolio scale and repository propagation', '仓库组合规模与传播'],
  ['MAX STARS / REPO', '单仓库最高 STAR'],
  ['MAX FORKS / REPO', '单仓库最高 FORK'],
  ['STARS ↔ FORKS / REPOSITORY', 'STAR ↔ FORK / 仓库'],
  ['ACTIVE / 30D', '近 30 天活跃'],
  ['LANGUAGE MIX / CODE BYTES', '语言构成 / 代码字节'],
  ['RECENTLY PUSHED', '近期推送'],
  ['CONTRIBUTION TELEMETRY / 03', '贡献遥测 / 03'],
  ['365 days of public GitHub contribution evidence', '365 天公开 GitHub 贡献证据'],
  ['CONTRIBUTIONS / 365D', '贡献数 / 365天'],
  ['ACTIVE DAYS / 365D', '活跃天数 / 365天'],
  ['LONGEST STREAK', '最长连续'],
  ['PEAK DAY', '峰值日'],
  ['VS PREVIOUS 365D', '对比上一 365 天'],
  ['REAL GITHUB CALENDAR · LOG-SCALED INTENSITY · CURRENT VS PREVIOUS WINDOW', '真实 GITHUB 日历 · 对数强度 · 当前与上一窗口对比'],
  ['CONTRIBUTION RHYTHM / 03', '贡献节奏 / 03'],
  ['Public GitHub activity over the last year', '过去一年的公开 GitHub 活跃度'],
  ['SNAKE MODE · CONTRIBUTIONS = FOOD', '贪吃蛇模式 · 贡献 = 食物'],
  ['CONTRIBUTIONS', '贡献数'],
  ['ACTIVE DAYS', '活跃天数'],
  ['LONGEST STREAK', '最长连续活跃'],
  ['GENERATED FROM GITHUB CONTRIBUTION CALENDAR', '由 GitHub 贡献日历自动生成'],
  ['CONTRIBUTION DEPTH FIELD / 03B', '贡献深度场 / 03B'],
  ['CONTRIBUTION DEPTH', '贡献深度'],
  ['365 days, projected into contribution depth', '365 天贡献投影为三维深度场'],
  [' ACTIVE CELLS · PEAK ', ' 个活跃单元 · 峰值 '],
  ['LOW → HIGH', '低 → 高'],
  ['HEIGHT = LOG CONTRIBUTION COUNT · 53 WEEKS × 7 DAYS · REAL GITHUB CALENDAR', '高度 = 贡献数量对数 · 53 周 × 7 天 · 真实 GITHUB 日历'],
  ['53 weeks × 7 days', '53 周 × 7 天'],
  ['HEIGHT = LOG CONTRIBUTION COUNT', '高度 = 贡献数量对数'],
  ['CONTRIBUTION TERRAIN / 05', '贡献地形 / 05'],
  ['Weekly contribution terrain', '每周贡献地形'],
  ['53-week activity ridge · logarithmic vertical scale', '53 周活动脊线 · 对数纵轴'],
  ['STAR MOMENTUM / 06', 'STAR 趋势 / 06'],
  ['Aggregate public-source star history', '公共源码仓库 STAR 聚合历史'],
  ['NO HISTORY YET', '暂无 STAR 历史'],
  ['OBJECTIVE MILESTONES / 07', '客观里程碑 / 07'],
  ['OBJECTIVE STAR / FORK SIGNALS ONLY · NO ACTIVITY OR PORTFOLIO-SIZE METRICS', '仅使用客观 STAR / FORK 信号 · 不混入活动或作品规模指标'],
  ['Public adoption distribution by repository', '按仓库展示公共采用分布'],
  ['Public adoption, one glance', '一屏观察公共采用'],
  ['Public adoption thresholds', '公共采用阈值'],
  ['CONTRIBUTIONS / 365D', '贡献数 / 365 天'],
  ['ACTIVE DAYS / 365D', '活跃天数 / 365 天'],
  ['SOURCE REPOS', '源码仓库'],
  ['RELEASES', '发布'],
  ['FORKS', 'FORK'],
  ['STARS', 'STAR'],
  ['RESEARCH TOPOLOGY / 08', '研究拓扑 / 08'],
  ['GITHUB ACHIEVEMENTS / LIVE', 'GITHUB 成就 / 实时'],
  ['Achievement wall, derived from the public GitHub profile', '从公开 GitHub 资料页生成的成就徽章墙'],
  ['GITHUB ACHIEVEMENT', 'GITHUB 成就'],
  ['AUTO-DISCOVERED · NO MANUAL BADGE LIST', '自动发现 · 无手工徽章列表'],
  ['Repositories connected by live research signals', '由实时研究信号连接的仓库'],
  ['OPEN-SOURCE COLLAB / 09', '开源协作 / 09'],
  ['OPEN-SOURCE COLLAB', '开源协作'],
  ['Collaboration flow', '协作流'],
  [' events', ' 个事件'],
  ['Contribution types flow into public repositories', '贡献类型流向公开仓库'],
  ['CONTRIBUTED REPOS / 365D', '贡献仓库 / 365 天'],
  ['ACTIVITY TYPE', '活动类型'],
  ['PUBLIC REPOSITORY', '公开仓库'],
  ['FLOW WIDTH ∝ EVENT COUNT · DASH MOTION = DIRECTION', '流宽 ∝ 事件数量 · 虚线运动表示方向'],
  ['SELECTED HIGH-SIGNAL VIEW · FLOW WIDTH ∝ DISPLAYED EVENT COUNT · DASH MOTION = DIRECTION', '精选高信号视图 · 流宽 ∝ 已展示事件数量 · 虚线运动表示方向'],
  [' events', ' 个事件'],
  ['OPEN-SOURCE FOOTPRINT / 09', '开源足迹 / 09'],
  ['Public repositories contributed to in the last 365 days', '最近 365 天参与贡献的公开仓库'],
  ['CONTRIBUTED REPOS', '贡献仓库'],
  ['COMMITS', '提交'],
  ['PULL REQUESTS', 'PR'],
  ['REVIEWS', '评审'],
  ['CONTRIBUTION MIX', '贡献构成'],
  ['PUBLIC COLLABORATION · COMMITS + PULL REQUESTS + REVIEWS', '公开协作 · 提交 + PR + 评审'],
  ['No public collaboration history in this window.', '该时间窗口内暂无公开协作记录。'],
  ['LIVE CONSOLE / 10', '实时终端 / 10'],
  ['Activity runtime · current public event pointers', '活动运行态 · 当前公开事件指针'],
  ['$ BUILD', '$ 构建'],
  ['$ SHIP', '$ 发布'],
  ['$ CONTRIB', '$ 协作'],
  ['$ MODE', '$ 模式'],
  ['work · release · contribution chronology', '推送 · 发布 · 协作时间序列'],
  ['Live profile state from GitHub-native data', '基于 GitHub 原生数据的实时状态'],
  ['$ SOURCE', '$ 源码'],
  ['$ SIGNAL', '$ 信号'],
  ['$ RHYTHM', '$ 节奏'],
  ['$ ROUTE', '$ 路径'],
  ['repos=', '仓库='],
  ['stars=', 'STAR='],
  ['active30=', '近30天活跃='],
  ['contributions=', '贡献='],
  ['activeDays=', '活跃日='],
  ['streakDays=', '连续活跃天数='],
  ['ACTIVITY TRAJECTORY / 11', '活动轨迹 / 11'],
  ['Current 365 days vs previous 365 days', '当前 365 天 vs 前一 365 天'],
  ['PEAK DAY', '单日峰值'],
  ['CURRENT · ', '当前 · '],
  ['PREVIOUS · ', '前一周期 · '],
  ['STAR MOMENTUM', 'STAR 趋势'],
  ['TRACKED SNAPSHOTS', '跟踪快照'],
  ['CURRENT STARS', '当前 STAR'],
  ['CURRENT', '当前'],
  ['PREVIOUS', '前一周期'],
  ['DESCRIPTIVE COMPARISON · NOT A PRODUCTIVITY SCORE', '描述性对比 · 不作为生产力评分'],
  ['IMPACT + ADOPTION / 12', '影响与采用 / 12'],
  ['IMPACT + ADOPTION', '影响与采用'],
  ['Impact + adoption', '影响与采用'],
  ['PUBLIC ADOPTION / 12', '公开采用 / 12'],
  ['PUBLIC ADOPTION', '公开采用'],
  ['Public adoption', '公共采用'],
  ['Portfolio scale and propagation, one glance', '一屏观察仓库组合规模与传播'],
  ['OWNED FACTS · REPOS / STARS / FORKS', '专属事实 · 仓库 / STAR / FORK'],
  ['STAR DISTRIBUTION / REPOSITORY', 'STAR 分布 / 仓库'],
  ['ADOPTION SNAPSHOT', '采用信号快照'],
  ['STARRED REPOS', '有 STAR 仓库'],
  ['FORKED REPOS', '有 FORK 仓库'],
  ['STAR SHARE / REPOSITORY', 'STAR 占比 / 仓库'],
  ['CUMULATIVE STAR TRACE', '累计 STAR 轨迹'],
  ['CURRENT ADOPTION CONSTELLATION', '当前采用星座'],
  ['Repository health, one glance', '一屏观察仓库健康状态'],
  ['FACTS · NO CONTRIBUTION DUPLICATION', '事实层 · 不重复贡献信息'],
  ['REPOSITORY FRESHNESS / DAYS SINCE PUSH', '仓库新鲜度 / 距离最近推送天数'],
  ['D AGO', ' 天前'],
  ['REPOSITORY SNAPSHOT', '仓库快照'],
  ['LANGUAGES', '语言数'],
  ['LANGUAGE MOSAIC / CODE BYTES', '语言马赛克 / 代码字节'],
  ['STAR + RELEASE TRACE', 'STAR + 发布轨迹'],
  ['RECENT RELEASE TICKS', '近期发布刻度'],
  ['PROFILE OBSERVATORY / 12', '档案观测台 / 12'],
  ['One surface, multiple live signals', '单一视图，汇聚多路实时信号'],
  ['CONTRIBUTION / 53 WEEKS', '贡献 / 53 周'],
  ['SNAPSHOT', '快照'],
  ['TRAJECTORY / CURRENT · PREVIOUS · Δ', '轨迹 / 当前 · 前一周期 · Δ'],
  ['COLLAB PRS / 365D', '协作 PR / 365 天'],
  ['DETAIL VIEWS REMAIN AVAILABLE BELOW', '下方保留完整细节视图'],
  ['SYSTEM LIFECYCLE / 13', '系统生命周期 / 13'],
  ['SYSTEM LIFECYCLE', '系统生命周期'],
  ['Creation → latest public push', '创建 → 最近公开推送'],
  ['Creation → present', '创建 → 当前'],
  ['Comparable repository lifetimes · color = primary language · beacon size = active lifetime · pulse = active / 30d.', '可比较的仓库生命周期 · 颜色 = 主语言 · 信标大小 = 活跃生命周期 · 脉冲 = 近 30 天活跃。'],
  ['CREATED → LATEST PUSH', '创建 → 最近推送'],
  ['SAME TIME SCALE · LIVE REPOSITORY LIFECYCLES', '统一时间尺度 · 实时仓库生命周期'],
  ['SAME TIME SCALE · STABLE PROJECT ACCENTS', '统一时间尺度 · 稳定项目强调色'],
  ['PORTFOLIO EVOLUTION / 18', '项目演化 / 18'],
  ['PORTFOLIO EVOLUTION', '项目演化'],
  ['Repositories across their public lifetimes', '公开生命周期中的仓库演化'],
  ['Each lane spans creation → latest public push · color = primary language.', '每条轨道表示创建 → 最近公开推送 · 颜色 = 主语言。'],
  ['CREATION → LATEST PUBLIC PUSH · OPEN CIRCLE = ORIGIN · FILLED BEACON = CURRENT EDGE', '创建 → 最近公开推送 · 空心圆 = 起点 · 实心信标 = 当前边界'],
  ['OPEN = CREATED · FILLED = CURRENT HORIZON', '空心 = 创建 · 实心 = 当前边界'],
  ['SYSTEM CONSTELLATION / 13', '系统星座 / 13'],
  ['Selected systems', '精选系统'],
  ['Selected systems in live orbit', '精选系统实时轨道'],
  ['Identity and purpose only · metrics live in their owning domains.', '仅展示系统身份与用途 · 指标归属各自信息域。'],
  ['HOMEPAGE', '项目主页'],
  ['PUBLIC SOURCE', '公开源码'],
  ['Node scale and metadata follow the current selected-repository model.', '节点尺度与元数据由当前精选仓库模型实时驱动。'],
  ['Two chronologies, no activity score', '两条事实时间线，不做活动评分'],
  ['Two factual chronologies', '两条事实时间线'],
  ['Collaboration composition', '协作构成'],
  ['STRUCTURE AS FIELD · NOT ORBIT', '结构作为阅读场 · 非轨道导航'],
  ['LIVE PUBLIC DATA', '实时公开数据'],
  ['SAFE LAYOUT ENVELOPE', '安全布局边界'],
  ['REPO RADIUS', '仓库半径'],
  ['SIGNAL RADIUS', '信号半径'],
  [' REPOS · ', ' 个仓库 · '],
  [' ACTIVE/30D · ', ' 近30天活跃 · '],
  [' · SINCE ', ' · 始于 '],
  ['ACTIVE +', '活跃日 +'],
  ['DEEP FIELD', '深空场'],
  ['DEEP UNIVERSE · NEBULAE · METEORS · STELLAR DUST · DEEP FIELD', '深空宇宙 · 星云 · 流星 · 星尘 · 深空场'],
  ['ACTIVITY FLOW / 14', '活动流 / 14'],
  ['ACTIVITY', '活动'],
  ['Work → release timeline', '工作 → 发布时间线'],
  ['RECENT PUSHES', '近期推送'],
  ['ACTIVITY CADENCE / 14B', '活动节奏 / 14B'],
  ['Push and release event raster', '推送与发布事件栅格'],
  ['Recent repository pushes and releases projected onto a common 180-day cadence window.', '近期仓库推送与发布映射到统一的 180 天节奏窗口。'],
  ['>PUSH<', '>推送<'],
  ['>RELEASE<', '>发布<'],
  ['Work and release streams in motion', '工作流与发布流动态时间线'],
  ['WORK STREAM', '工作流'],
  ['RELEASE STREAM', '发布流'],
  ['IDENTITY GEOMETRY / 15', '身份几何 / 15'],
  ['Unknown → zero → aleph → infinity', '未知 → 零 → 阿列夫 → 无限'],
  ['ALEPH / ORDERED SUBSEQUENCE', 'ALEPH / 有序子序列'],
  ['X · UNKNOWN', 'X · 未知'],
  ['∞ · INFINITY', '∞ · 无限'],
  ['PUBLICATION CONSTELLATION / 16', '论文星座 / 16'],
  ['ORCID works in research orbit', 'ORCID 研究成果轨道'],
  ['Nodes, dates, and titles are generated from public ORCID works.', '节点、日期与标题由公开 ORCID works 自动生成。'],
  ['ORCID constellation dormant · no public works yet', 'ORCID 星座休眠中 · 暂无公开 works'],
  ['FROM THE UNKNOWN, THROUGH ZERO, TOWARD INFINITY.', '从未知出发，穿过零，走向无限。'],
  ['LONG VIEW / 18', '长期索引 / 18'],
  ['Profile is the snapshot. Archive is the long view.', 'Profile 是当前快照，Archive 是长期视野。'],
  ['A compact bridge from current public signals to the growing personal archive.', '从当前公开信号通往持续生长个人档案的紧凑桥梁。'],
  ['CURATED SNAPSHOT → GROWING ARCHIVE', '精选快照 → 生长档案'],
  ['Snapshot → archive', '快照 → 档案'],
  ['CURRENT SIGNALS · LONG-TERM INDEX', '当前信号 · 长期索引'],
  ['RESEARCH', '研究'],
  ['SYSTEMS', '系统'],
  ['COLLAB', '协作'],
  ['OUTPUTS', '成果'],
  ['PORTFOLIO GALAXY / 00A', '作品星系 / 00A'],
  ['PORTFOLIO GALAXY', '作品星系'],
  ['Selected work as one living project galaxy', '将精选作品汇聚成一座持续生长的项目星系'],
  ['One living map of selected work', '一张持续生长的精选作品星图'],
  ['PORTFOLIO CORE', '作品核心'],
  ['LIVE REPOSITORY DATA → ADAPTIVE PROJECT ORBITS · NO MANUAL MAP', '实时仓库数据 → 自适应项目轨道 · 无需手工映射'],
  ['ADAPTIVE PROJECT ORBITS · LIVE REPOSITORY DATA', '自适应项目轨道 · 实时仓库数据'],
  ['ORBIT', '轨道'],
  ['STACK', '技术栈'],
  ['IMPACT', '影响'],
  [' source repos', ' 个源码仓库'],
  [' active / 30d', ' 个近30天活跃'],
  [' stars', ' STAR'],
  [' contributions', ' 次贡献'],
  [' active days', ' 个活跃日'],
  [' collab repos', ' 个协作仓库'],
  [' recent PRs', ' 个近期 PR']
];

const monthLabelsZh = {
  Jan: '1月', Feb: '2月', Mar: '3月', Apr: '4月', May: '5月', Jun: '6月',
  Jul: '7月', Aug: '8月', Sep: '9月', Oct: '10月', Nov: '11月', Dec: '12月'
};

if (!zhSvgReplacements.every(rule =>
  Array.isArray(rule) &&
  rule.length === 2 &&
  typeof rule[0] === 'string' &&
  typeof rule[1] === 'string'
)) {
  throw new Error('Invalid Chinese SVG localization rule; expected [source, target] pairs only.');
}

const zhSvgReplacementRules = [...zhSvgReplacements]
  .sort(([left], [right]) => right.length - left.length);

const localizeSvgZh = (source) => {
  let localized = zhSvgReplacementRules.reduce(
    (output, [from, to]) => output.replaceAll(from, to),
    source
  );

  localized = localized
    .replace(/(\d+) repos?\b/g, '$1 个仓库')
    .replace(/>(\d+)d</g, '>$1天<')
    .replace(/>(\d+)D AGO</g, '>$1 天前<')
    .replace(/(\d+) stargazer events? across (\d+) source repositories/g, '$1 次 STAR 事件 · $2 个源码仓库')
    .replace(/next (\d+)/g, '下一目标 $1')
    .replace(/>(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)</g, (_, month) => '>' + monthLabelsZh[month] + '<')
    .replace(/>M</g, '>一<')
    .replace(/>W</g, '>三<')
    .replace(/>F</g, '>五<');

  return localized.includes('lang="zh-CN"')
    ? localized
    : localized.replace('<svg ', '<svg lang="zh-CN" ');
};

const normalizedLink = value => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return /^https?:\/\//i.test(raw) ? raw : 'https://' + raw.replace(/^\/+/, '');
};

const profileSiteUrl = path => {
  const candidates = [profileAuthority.blog].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const base = new URL(normalizedLink(candidate));
      const baseHref = base.href.endsWith('/') ? base.href : base.href + '/';
      return new URL(path, baseHref).toString();
    } catch {}
  }
  return '';
};

const linkPillRegistry = new Map();

const linkPillKind = (label, href, options = {}) => {
  if (options.kind) return options.kind;
  const value = (String(label || '') + ' ' + String(href || '')).toLowerCase();
  if (/orcid\.org|\borcid\b/.test(value)) return 'orcid';
  if (/github\.com/.test(value) && /\/pull\//.test(value)) return 'pr';
  if (/github\.com/.test(value) && /\/releases?\//.test(value)) return 'release';
  if (/github\.com/.test(value)) return 'github';
  if (/^#/.test(String(href || ''))) return 'anchor';
  if (/^https?:\/\//.test(String(href || ''))) return 'website';
  return 'link';
};

const SIMPLE_ICON_PATHS = Object.freeze({
  github: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  orcid: 'M12 0C5.372 0 0 5.372 0 12s5.372 12 12 12 12-5.372 12-12S18.628 0 12 0zM7.369 4.378c.525 0 .947.431.947.947s-.422.947-.947.947a.95.95 0 0 1-.947-.947c0-.525.422-.947.947-.947zm-.722 3.038h1.444v10.041H6.647V7.416zm3.562 0h3.9c3.712 0 5.344 2.653 5.344 5.025 0 2.578-2.016 5.025-5.325 5.025h-3.919V7.416zm1.444 1.303v7.444h2.297c3.272 0 4.022-2.484 4.022-3.722 0-2.016-1.284-3.722-4.097-3.722h-2.222z',
  patreon: 'M22.957 7.21c-.004-3.064-2.391-5.576-5.191-6.482-3.478-1.125-8.064-.962-11.384.604C2.357 3.231 1.093 7.391 1.046 11.54c-.039 3.411.302 12.396 5.369 12.46 3.765.047 4.326-4.804 6.068-7.141 1.24-1.662 2.836-2.132 4.801-2.618 3.376-.836 5.678-3.501 5.673-7.031Z',
  instagram: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077',
  x: 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z',
  youtube: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z'
});

const socialProviderKey = value => {
  const s=String(value||'').toLowerCase();
  if(s.includes('patreon')) return 'patreon';
  if(s.includes('instagram')) return 'instagram';
  if(/(^|[^a-z])x([^a-z]|$)|twitter/.test(s)) return 'x';
  if(s.includes('youtube')) return 'youtube';
  return 'social';
};

const linkPillTheme = (kind, styleSeed = '') => {
  const provider=kind==='social'?socialProviderKey(styleSeed):kind;
  const base={bg:'#0b101b',fg:'#f4f7fb',muted:'#aab6c8',stroke:'#2a3950',iconColor:'#f4f7fb'};
  const semantic={
    website:{accent:'#78d7ff',iconKey:'globe'},
    github:{accent:'#d8e1ef',iconKey:'github'},
    orcid:{accent:'#a6ce39',iconKey:'orcid'},
    patreon:{accent:'#ff6b6b',iconKey:'patreon'},
    instagram:{accent:'#b695ff',iconKey:'instagram'},
    x:{accent:'#f4f7fb',iconKey:'x'},
    youtube:{accent:'#ff5c5c',iconKey:'youtube'},
    pr:{accent:'#b695ff',mark:'PR'},
    release:{accent:'#77d99b',mark:'R'},
    anchor:{accent:'#8aa8ff',mark:'§'},
    language:{accent:'#7f8ba7',mark:''},
    social:{accent:'#8aa8ff',mark:'↗'},
    link:{accent:'#8aa8ff',mark:'↗'}
  }[provider]||{accent:'#8aa8ff',mark:'↗'};
  return {...base,...semantic};
};

const linkVariantSpec = variant => ({
  primary:{height:38,radius:9,font:13.4,pad:14,icon:17,gap:10},
  social:{height:34,radius:8,font:12.6,pad:12,icon:16,gap:9},
  nav:{height:30,radius:7,font:11.8,pad:11,icon:13,gap:7},
  language:{height:28,radius:7,font:11.4,pad:12,icon:0,gap:0},
  inline:{height:32,radius:8,font:12.2,pad:12,icon:14,gap:8}
}[variant]||{height:32,radius:8,font:12.2,pad:12,icon:14,gap:8});

const linkIconSvg=(theme,spec)=>{
  if(!spec.icon) return '';
  const x=spec.pad,y=(spec.height-spec.icon)/2,scale=spec.icon/24;
  if(theme.iconKey==='globe'){
    const cx=x+spec.icon/2,cy=spec.height/2,r=spec.icon*.43;
    return '<g data-brand-icon="website" fill="none" stroke="'+theme.iconColor+'" stroke-width="1.15">'+
      '<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="'+r.toFixed(1)+'"/>'+
      '<path d="M '+(cx-r).toFixed(1)+' '+cy.toFixed(1)+' H '+(cx+r).toFixed(1)+' M '+cx.toFixed(1)+' '+(cy-r).toFixed(1)+' C '+(cx-r*.45).toFixed(1)+' '+(cy-r*.42).toFixed(1)+' '+(cx-r*.45).toFixed(1)+' '+(cy+r*.42).toFixed(1)+' '+cx.toFixed(1)+' '+(cy+r).toFixed(1)+' M '+cx.toFixed(1)+' '+(cy-r).toFixed(1)+' C '+(cx+r*.45).toFixed(1)+' '+(cy-r*.42).toFixed(1)+' '+(cx+r*.45).toFixed(1)+' '+(cy+r*.42).toFixed(1)+' '+cx.toFixed(1)+' '+(cy+r).toFixed(1)+'"/>'+
    '</g>';
  }
  const path=SIMPLE_ICON_PATHS[theme.iconKey];
  if(path) return '<path data-brand-icon="'+theme.icon+'" d="'+path+'" fill="'+theme.icon+'" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') scale('+scale.toFixed(4)+')"/>';
  return '';
};

const pillVisualUnits = value =>
  [...String(value || '')].reduce((sum, char) =>
    sum + (/[^\u0000-\u00ff]/.test(char) ? 1.8 : /[A-Z0-9]/.test(char) ? 1.05 : .92), 0);

const pillSlug = value => String(value || '')
  .toLowerCase()
  .replace(/https?:\/\//g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 44) || 'link';

const linkPillSvg = descriptor => {
  const theme=linkPillTheme(descriptor.kind,descriptor.styleSeed||descriptor.label||descriptor.href);
  const spec=linkVariantSpec(descriptor.variant);
  const label=compactText(descriptor.label,48);
  const labelUnits=pillVisualUnits(label);
  const icon=linkIconSvg(theme,spec);
  const hasIcon=Boolean(icon||theme.mark);
  const iconSpace=hasIcon?(spec.icon||14)+spec.gap:0;
  const width=Math.max(
    descriptor.variant==='language'?62:72,
    Math.min(420,Math.ceil(spec.pad*2+iconSpace+labelUnits*(spec.font*.62)))
  );
  const labelX=spec.pad+iconSpace;
  const baseline=(spec.height/2+spec.font*.35).toFixed(1);
  const mark=(!icon&&theme.mark)
    ? '<text x="'+(spec.pad+(spec.icon||14)/2).toFixed(1)+'" y="'+baseline+'" fill="'+theme.iconColor+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="'+Math.max(10,spec.font-1).toFixed(1)+'" font-weight="800" text-anchor="middle">'+xml(theme.mark)+'</text>'
    : '';
  return '<svg xmlns="http://www.w3.org/2000/svg" data-link-surface="editorial-v1" data-pill-kind="'+descriptor.kind+'" data-link-variant="'+descriptor.variant+'" width="'+width+'" height="'+spec.height+'" viewBox="0 0 '+width+' '+spec.height+'" role="img" aria-label="'+xml(label)+'">'+
    '<rect x=".5" y=".5" width="'+(width-1)+'" height="'+(spec.height-1)+'" rx="'+spec.radius+'" fill="'+theme.bg+'" stroke="'+theme.stroke+'"/>'+
    '<rect x=".5" y="'+Math.max(4,spec.height*.22).toFixed(1)+'" width="2.5" height="'+Math.max(12,spec.height*.56).toFixed(1)+'" rx="1.25" fill="'+theme.accent+'"/>'+
    '<rect x="4" y="3" width="'+Math.max(18,width*.32).toFixed(1)+'" height="'+Math.max(2,spec.height*.16).toFixed(1)+'" rx="'+Math.max(1,spec.height*.08).toFixed(1)+'" fill="'+theme.accent+'" opacity=".055"/>'+
    icon+mark+
    '<text x="'+(descriptor.variant==='language'?width/2:labelX).toFixed(1)+'" y="'+baseline+'" fill="'+theme.fg+'" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif" font-size="'+spec.font+'" font-weight="'+(descriptor.variant==='primary'?760:680)+'"'+(descriptor.variant==='language'?' text-anchor="middle"':'')+'>'+xml(label)+'</text>'+
  '</svg>';
};

const linkChip = (label, href, options = {}) => {
  const url=String(href||'').trim();
  if(!url) return xml(label);
  const kind=linkPillKind(label,url,options);
  const variant=String(options.variant||(
    options.strong?'primary':
    kind==='social'?'social':
    kind==='anchor'?'nav':
    kind==='language'?'language':'inline'
  ));
  const display=compactText(String(label||'')+(options.arrow?' ↗':''),48);
  const key=kind+'|'+variant+'|'+display+'|'+url;
  let descriptor=linkPillRegistry.get(key);
  if(!descriptor){
    const stem=pillSlug(kind+'-'+display);
    const identity=crypto.createHash('sha256').update(key).digest('hex').slice(0,8);
    const filename=stem+'-h'+identity+'.svg';
    descriptor={kind,variant,label:display,href:url,filename,identity,styleSeed:String(options.styleSeed||url||display)};
    linkPillRegistry.set(key,descriptor);
  }
  const spec=linkVariantSpec(descriptor.variant);
  return '<a href="'+xml(url)+'"><img alt="'+xml(display)+'" src="./assets/links/'+xml(descriptor.filename)+'" height="'+spec.height+'"></a>';
};

const writeLinkPillAssets = async () => {
  const dir = new URL('links/', ASSETS);
  await fs.mkdir(dir, { recursive: true });

  const expected = new Set();
  for (const descriptor of linkPillRegistry.values()) {
    expected.add(descriptor.filename);
    await fs.writeFile(
      new URL(descriptor.filename, dir),
      linkPillSvg(descriptor)
    );
  }

  for (const name of await fs.readdir(dir)) {
    if (name.endsWith('.svg') && !expected.has(name)) {
      await fs.unlink(new URL(name, dir));
    }
  }
};

const languageSwitchMarkdown = (locale = 'en') => {
  const english = linkChip('English', './README.md', { kind: 'language' });
  const chinese = linkChip('中文', './README.zh-CN.md', { kind: 'language' });
  return '<p align="right">' +
    (locale === 'zh' ? english + ' &nbsp;' + chinese : english + ' &nbsp;' + chinese) +
    '</p>';
};

const replaceLanguageSwitch = (source, locale = 'en') => {
  const pattern = /^<p align="right">[^\n]*<\/p>$/m;
  if (!pattern.test(source)) {
    throw new Error('Language switch rail not found');
  }
  return source.replace(pattern, languageSwitchMarkdown(locale));
};

const identityMarkdown = (locale = 'en') => {
  const primary=[],secondary=[],seen=new Set();
  const push=(target,label,url,options={})=>{
    const href=normalizedLink(url);
    if(!href||seen.has(href)) return;
    seen.add(href);
    target.push(linkChip(label,href,options));
  };
  if(profileAuthority.blog) push(primary,locale==='zh'?'网站':'Website',profileAuthority.blog,{kind:'website',variant:'primary'});
  push(primary,'GitHub',profileAuthority.profileUrl,{kind:'github',variant:'primary'});
  if(profileAuthority.orcid?.url) push(primary,'ORCID',profileAuthority.orcid.url,{kind:'orcid',variant:'primary'});
  for(const item of profileAuthority.social||[]){
    const href=normalizedLink(item.url);
    if(!href||seen.has(href)) continue;
    const provider=String(item.provider||'').toLowerCase();
    let label='';
    if(provider==='twitter') label='X';
    else if(provider==='youtube') label='YouTube';
    else if(provider&&provider!=='generic') label=titleCaseTopic(provider);
    if(!label){
      try{
        const host=new URL(href).hostname.replace(/^www\./,'');
        label=host.includes('patreon')?'Patreon':titleCaseTopic(host.split('.')[0]||'Link');
      }catch{label=locale==='zh'?'链接':'Link';}
    }
    push(secondary,label,href,{kind:'social',variant:'social',styleSeed:String(item.provider||href)});
  }
  const location=[profileAuthority.company,profileAuthority.location].filter(Boolean).join(' · ');
  const status=profileAuthority.hireable?(locale==='zh'?'可合作':'Open to work'):'';
  const rows=[
    '<div data-profile-link-layout="editorial-rail-v1">',
    primary.length?'<p align="center" data-link-rail="identity-primary">'+primary.join(' &nbsp; ')+'</p>':'',
    secondary.length?'<p align="center" data-link-rail="social"><sub>'+(locale==='zh'?'社交':'SOCIAL')+'</sub><br>'+secondary.join(' &nbsp; ')+'</p>':'',
    (location||status)?'<p align="center">'+(location?'<sub>'+xml(location)+'</sub>':'')+(location&&status?' &nbsp;·&nbsp; ':'')+(status?'<b>'+xml(status)+'</b>':'')+'</p>':'',
    '</div>'
  ].filter(Boolean);
  return rows.join('\n');
};

const identityThesisMarkdown = (locale = 'en') => {
  const bio=String(profileAuthority.bio||'').trim();
  const signals=researchSignals.slice(0,3).map(item=>titleCaseTopic(item.slug)).filter(Boolean);
  const languageNames=languages.slice(0,3).map(item=>String(item?.[0]||'')).filter(Boolean);
  const primary=bio||(locale==='zh'?'研究问题，构建系统，以现实验证。':'Research problems. Build systems. Test against reality.');
  const emphasized=items=>items.map(item=>'<b>'+xml(item)+'</b>').join(' &nbsp;·&nbsp; ');
  const technical=items=>items.map(item=>'<code>'+xml(item)+'</code>').join(' &nbsp; ');
  return '<div data-profile-thesis="semantic-emphasis-v1">'+
    '<p align="center"><strong>'+xml(primary)+'</strong></p>'+
    (signals.length?'<p align="center"><sub>'+(locale==='zh'?'研究焦点':'RESEARCH FOCUS')+'</sub><br>'+emphasized(signals)+'</p>':'')+
    (languageNames.length?'<p align="center"><sub>'+(locale==='zh'?'工程语言':'ENGINEERING')+'</sub><br>'+technical(languageNames)+'</p>':'')+
    '</div>';
};

const publicationsMarkdown = (locale = 'en') => {
  if (!orcidWorks.length) return '';

  const heading = locale === 'zh' ? '### 研究输出' : '### Research outputs';
  const summary = locale === 'zh'
    ? '<summary><b>研究输出</b> · <sub>ORCID 公开 works</sub></summary>'
    : '<summary><b>Research outputs</b> · <sub>public ORCID works</sub></summary>';
  const intro = locale === 'zh'
    ? '<sub>由 ORCID 公开 works 自动生成。</sub>'
    : '<sub>Generated automatically from public ORCID works.</sub>';

  const rows = displayOrcidWorks.map(work => {
    const title = work.url
      ? linkChip(compactText(work.title, 34), work.url, { arrow: true })
      : '<b>' + xml(work.title) + '</b>';
    const meta = [
      work.journal,
      work.type ? titleCaseTopic(work.type) : '',
      work.date || (work.year ? String(work.year) : ''),
      work.doi ? 'DOI ' + work.doi : ''
    ].filter(Boolean).join(' · ');
    return '• ' + title + (meta ? ' <sub>— ' + xml(meta) + '</sub>' : '') + '<br>';
  }).join('');

  const visual = locale === 'zh'
    ? '<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="./assets/profile-publications-zh-dark.svg">\n  <source media="(prefers-color-scheme: light)" srcset="./assets/profile-publications-zh-light.svg">\n  <img alt="由 ORCID 公开研究成果生成的动态论文星座。" src="./assets/profile-publications-zh-light.svg" width="100%">\n</picture>'
    : '<picture>\n  <source media="(prefers-color-scheme: dark)" srcset="./assets/profile-publications-dark.svg">\n  <source media="(prefers-color-scheme: light)" srcset="./assets/profile-publications-light.svg">\n  <img alt="Animated publication constellation generated from public ORCID works." src="./assets/profile-publications-light.svg" width="100%">\n</picture>';

  return '<details open>\n' + summary + '\n\n<br>\n\n' +
    heading + '\n\n' + visual + '\n\n' + intro + '\n\n' + rows +
    '\n\n</details>';
};



const writingMarkdown = (locale = 'en') => {
  if (!displayWriting.length) return '';

  const summary = locale === 'zh'
    ? '<summary><b>近期写作</b> · <sub>个人站 RSS / Atom 自动发现</sub></summary>'
    : '<summary><b>Recent writing</b> · <sub>auto-discovered from personal-site RSS / Atom</sub></summary>';

  let sourceLabel = '';
  try {
    sourceLabel = new URL(writingAuthority.feedUrl || writingAuthority.siteUrl).hostname.replace(/^www\./, '');
  } catch {}

  const rows = displayWriting.map(item => {
    const published = String(item.publishedAt || '').slice(0, 10);
    const meta = [published, sourceLabel].filter(Boolean).join(' · ');
    return '• ' + linkChip(compactText(item.title, 48), item.url, { arrow: true }) +
      (meta ? ' <sub>— ' + xml(meta) + '</sub>' : '') + '<br>';
  }).join('');

  return '<details open>\n' + summary + '\n\n<br>\n\n' + rows + '\n\n</details>';
};


const longViewMarkdown = (locale = 'en') => {
  const archiveUrl = profileSiteUrl('archive.html');
  return archiveUrl
    ? '<p align="center">' +
        linkChip(
          locale === 'zh' ? '打开完整档案' : 'Open the full archive',
          archiveUrl,
          { kind: 'website', arrow: true }
        ) +
      '</p>'
    : '';
};

const achievementWallMarkdown = (locale = 'en') => {
  const items = githubAchievements
    .filter(item =>
      /^https:\/\/github\.githubassets\.com\//.test(String(item.imageUrl || ''))
    )
    .slice(0, 12);

  const summary = locale === 'zh'
    ? '<summary><b>徽章墙</b> · <sub>GitHub 官方成就徽章 · 自动发现</sub></summary>'
    : '<summary><b>Achievement wall</b> · <sub>official GitHub achievement badges · auto-discovered</sub></summary>';

  if (!items.length) return '';

  const cols = Math.min(4, items.length);
  const rows = [];
  for (let i = 0; i < items.length; i += cols) {
    const batch = items.slice(i, i + cols);
    while (batch.length < cols) batch.push(null);

    rows.push(
      '<tr>' + batch.map(item => {
        if (!item) return '<td width="' + Math.floor(100 / cols) + '%"></td>';
        const multiplier = Number(item.multiplier || 1);
        const meta = multiplier > 1 ? ' ×' + multiplier : '';
        return '<td width="' + Math.floor(100 / cols) + '%" align="center" valign="top">' +
          '<a href="' + xml(item.url) + '">' +
            '<img src="' + xml(item.imageUrl) + '" width="64" height="64" alt="' +
            xml(item.imageAlt || ('Achievement: ' + item.name)) + '">' +
          '</a><br>' +
          '<sub><b>' + xml(item.name) + '</b>' + xml(meta) + '</sub>' +
        '</td>';
      }).join('') + '</tr>'
    );
  }

  return '<details open>\n' + summary + '\n\n<br>\n\n<table>' +
    rows.join('') + '</table>\n\n</details>';
};
const currentSignalMarkdown = (locale = 'en') => {
  const labels=locale==='zh'
    ? {title:'实时工作',building:'构建中',shipping:'已发布',contributing:'协作中'}
    : {title:'LIVE WORK',building:'BUILDING',shipping:'SHIPPING',contributing:'CONTRIBUTING'};
  const lanes=[];
  if(currentNow.building){
    const item=currentNow.building;
    lanes.push({id:'building',body:linkChip(item.repository,item.url,{strong:true}),meta:[item.language,item.stars!=null?item.stars+' ★':''].filter(Boolean).join(' · ')});
  }
  if(currentNow.shipping){
    const item=currentNow.shipping;
    lanes.push({id:'shipping',body:linkChip(item.repository,item.url,{kind:'release',strong:true}),meta:[item.tag,String(item.publishedAt||'').slice(0,10)].filter(Boolean).join(' · ')});
  }
  if(currentNow.contributing){
    const item=currentNow.contributing;
    lanes.push({id:'contributing',body:linkChip(item.repository,item.url,{kind:'pr',strong:true}),meta:['PR #'+item.number,item.state].filter(Boolean).join(' · ')});
  }
  if(!lanes.length) return '<p align="center"><sub><b>'+labels.title+'</b></sub></p><p align="center"><sub>—</sub></p>';
  const laneWidth=(100/lanes.length).toFixed(3);
  const cells=lanes.map(lane=>
    '<td width="'+laneWidth+'%" align="center" valign="middle">'+
      '<sub><b>'+labels[lane.id]+'</b></sub><br>'+lane.body+
      (lane.meta?'<br><sub>'+xml(lane.meta)+'</sub>':'')+
    '</td>'
  ).join('');
  return '<p align="center"><sub><b>'+labels.title+'</b></sub></p>'+
    '<table width="100%" data-profile-now-layout="editorial-signal-rail-v2" data-live-lane-count="'+lanes.length+'"><tbody><tr>'+cells+'</tr></tbody></table>';
};

const selectedSystemsMarkdown = (locale = 'en') => {
  if (!selectedRepos.length) {
    return locale === 'zh' ? '_暂无公共源码仓库。_' : '_No public source repositories available._';
  }

  // One reading column survives GitHub's HTML sanitizer at every viewport.
  return selectedRepos.map(repo => {
    const license = repo.license?.spdx_id || repo.license?.name || '';
    const metadata = [license].filter(Boolean).join(' · ');
    const description = compactText(String(repo.description || '').replace(/\s+/g, ' ').trim(), 260);
    return '<h3><a href="' + xml(repo.html_url) + '"><strong>' + xml(repo.name) + '</strong> ↗</a></h3>\n' +
      (metadata ? '<p><sub>' + xml(metadata) + '</sub></p>\n' : '') +
      (description ? '<p>' + xml(description) + '</p>\n' : '');
  }).join('\n');
};


const liveTopicDisplayLexicon = (() => {
  const lexicon = new Map();
  const corpus = sourceRepos.flatMap(repo => [
    String(repo.name || ''),
    String(repo.description || '')
  ]);
  for (const text of corpus) {
    for (const token of text.match(/[A-Za-z][A-Za-z0-9+.#-]*/g) || []) {
      const key = token.toLowerCase();
      const mixedCaseSignal = /[A-Z].*[A-Z]|[a-z][A-Z]/.test(token);
      if (mixedCaseSignal && !lexicon.has(key)) lexicon.set(key, token);
    }
  }
  return lexicon;
})();

const semanticFamilyDisplayLabel = value =>
  String(value || '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map(word => liveTopicDisplayLexicon.get(word.toLowerCase()) || titleCaseTopic(word))
    .join(' ');

const repositoryCatalogMarkdown = (locale = 'en') => {
  if (!sourceRepos.length) {
    return locale === 'zh'
      ? '<sub>暂无公开源码仓库。</sub>'
      : '<sub>No public source repositories available.</sub>';
  }

  return repositoryFamilies.map(family => {
    const familyLabel = family.kind === 'signal'
      ? semanticFamilyDisplayLabel(family.value)
      : (locale === 'zh' ? '主语言 · ' : 'Primary language · ') + family.value;
    const derivation = family.kind === 'signal'
      ? (locale === 'zh' ? '主研究信号' : 'dominant research signal')
      : (locale === 'zh' ? '信号不足时按主语言回退' : 'primary-language fallback');
    const countLabel = locale === 'zh'
      ? family.repositories.length + ' 个仓库'
      : family.repositories.length + ' repositor' + (family.repositories.length === 1 ? 'y' : 'ies');

    const rows = family.repositories.map(repo => {
      const license = repo.license?.spdx_id || repo.license?.name || '';
      const description = compactText(
        String(repo.description || '').replace(/\s+/g, ' ').trim(),
        118
      );
      const meta = [license, description].filter(Boolean).join(' · ');
      return '• ' + linkChip(repo.name, repo.html_url, { strong: true }) +
        (meta ? ' <sub>— ' + xml(meta) + '</sub>' : '') +
        '<br>';
    }).join('');

    return '<!-- repository_family:' + encodeURIComponent(family.key) + ' -->\n' +
      '<p><b>' + xml(familyLabel) + '</b> <sub>· ' +
      xml(countLabel + ' · ' + derivation) + '</sub></p>\n' +
      rows;
  }).join('\n\n');
};



const contributorProjectsMarkdown = (locale = 'en') => {
  if (!displayContributorProjects.length) return '';

  const summary = locale === 'zh'
    ? '<summary><b>外部项目贡献者作品集</b> · <sub>全历史已合并 PR · 项目级证据</sub></summary>'
    : '<summary><b>External contributor portfolio</b> · <sub>all-time merged PRs · project-level evidence</sub></summary>';

  const cards = displayContributorProjects.map(item => {
    const lastMerged = String(item.lastMergedAt || '').slice(0, 10);
    const prLabel = locale === 'zh'
      ? String(item.mergedPullRequests) + ' 个已合并 PR'
      : String(item.mergedPullRequests) + ' merged PR' + (item.mergedPullRequests === 1 ? '' : 's');
    const metadata = [
      prLabel,
      lastMerged ? (locale === 'zh' ? '最近合并 ' : 'last merged ') + lastMerged : ''
    ].filter(Boolean).join(' · ');
    const description = compactText(item.description || '', 180);

    return '<tr><td valign="top">' +
      '<h3>' + linkChip(item.repository, item.url, { strong: true }) + '</h3>' +
      '<sub>' + xml(metadata) + '</sub>' +
      (description ? '<br><br>' + xml(description) : '') +
      '</td></tr>';
  });

  const note = locale === 'zh'
    ? '<p><sub>以已合并 PR 为依据 · 按项目汇总 · 自动更新</sub></p>'
    : '<p><sub>Merged PR evidence · grouped by project · automatically updated</sub></p>';

  return '<details open>\n' + summary + '\n\n<br>\n\n<table>' +
    cards.join('') + '</table>\n\n' + note + '\n\n</details>';
};

const collaborationStreamMarkdown = (locale = 'en') => {
  if (!recentCollaborationPullRequests.length) return '';

  const statusLabel = state => {
    if (locale !== 'zh') return state || 'UNKNOWN';
    if (state === 'MERGED') return '已合并';
    if (state === 'OPEN') return '开放';
    if (state === 'CLOSED') return '已关闭';
    return state || '未知';
  };

  const summary = locale === 'zh'
    ? '<summary><b>近期协作证据</b> · <sub>公开 Pull Request</sub></summary>'
    : '<summary><b>Recent collaboration evidence</b> · <sub>public pull requests</sub></summary>';

  const rows = displayCollaborationPullRequests.map(item => {
    const date = String(item.occurredAt || '').slice(0, 10);
    const title = compactText(item.title || '', 96);
    const label = item.repository + ' #' + item.number;
    return '• ' + linkChip(label, item.url, { strong: true }) +
      (title ? ' — ' + xml(title) : '') +
      ' <sub>· ' + xml(date) + ' · ' + xml(statusLabel(item.state)) + '</sub><br>';
  }).join('');

  return '<details open>\n' + summary + '\n\n<br>\n\n' + rows + '\n\n</details>';
};

const workflowStatusMarkdown = (locale = 'en') => {
  const login = String(profileAuthority.login || '').trim();
  if (!login) return '';
  const workflow = 'https://github.com/' + login + '/' + login + '/actions/workflows/update-profile.yml';
  const badge = workflow + '/badge.svg?branch=main';
  const alt = locale === 'zh' ? 'Profile 自动更新状态' : 'Profile updater status';
  const caption = locale === 'zh'
    ? '<sub>GitHub Actions 原生状态 · Profile 数据与视觉生成</sub>'
    : '<sub>GitHub-native Actions status · profile data and visual generation</sub>';
  return '<p align="left"><a href="' + xml(workflow) + '"><img alt="' + xml(alt) +
    '" src="' + xml(badge) + '"></a><br>' + caption + '</p>';
};

const activityStreamMarkdown = (locale = 'en') => {
  const workItems = recent.map(repo => {
    const date = String(repo.pushed_at || '').slice(0, 10);
    return '• ' + linkChip(repo.name, repo.html_url, { strong: true }) +
      (date ? ' <sub>— ' + xml(date) + '</sub>' : '') + '<br>';
  }).join('');

  const releaseItems = recentReleases.map(release => {
    const date = String(release.published_at || '').slice(0, 10);
    const meta = [
      date,
      release.prerelease ? (locale === 'zh' ? '预发布' : 'prerelease') : ''
    ].filter(Boolean).join(' · ');

    return '• ' + linkChip(
      release.repo + ' · ' + release.name,
      release.url,
      { strong: true }
    ) + (meta ? ' <sub>— ' + xml(meta) + '</sub>' : '') + '<br>';
  }).join('');

  const pushedLabel = locale === 'zh' ? '推送时间线' : 'Push timeline';
  const releasesLabel = locale === 'zh' ? '发布时间线' : 'Release timeline';
  const emptyActivity = locale === 'zh'
    ? '<sub>暂无公共仓库活动。</sub>'
    : '<sub>No public repository activity found.</sub>';

  if (!recentReleases.length) {
    return '<table><tr><td width="100%" valign="top">' +
      '<b>' + pushedLabel + '</b><br><br>' +
      (workItems || emptyActivity) +
      '</td></tr></table>';
  }

  return '<table><tr>' +
    '<td width="50%" valign="top"><b>' + pushedLabel + '</b><br><br>' +
    (workItems || emptyActivity) +
    '</td>' +
    '<td width="50%" valign="top"><b>' + releasesLabel + '</b><br><br>' +
    releaseItems +
    '</td>' +
    '</tr></table>';
};



const profileHeadings = (source) =>
  [...String(source || '').matchAll(/^##\s+(.+?)\s*$/gm)]
    .map(match => match[1].trim())
    .filter(Boolean);

const navigationFarFieldHazeSvg = (t, width, height, { mobile = false } = {}) => {
  const suffix = mobile ? 'Mobile' : 'Desktop';
  const filterId = 'navigationFarFieldWarp' + suffix;
  const gradientId = 'navigationFarFieldGlow' + suffix;
  const cx = width * (mobile ? .68 : .74);
  const cy = height * (mobile ? .48 : .47);
  const rx = width * (mobile ? .44 : .38);
  const ry = Math.max(42, height * (mobile ? .18 : .20));
  const drift = width * (mobile ? .035 : .045);

  return '<g data-navigation-far-field="turbulent-haze" data-cosmic-role="tertiary" opacity=".56">' +
    '<defs>' +
      '<filter id="' + filterId + '" x="-30%" y="-45%" width="160%" height="190%" color-interpolation-filters="sRGB">' +
        '<feTurbulence type="fractalNoise" baseFrequency=".004 .009" numOctaves="2" seed="' + (mobile ? 37 : 29) + '" result="noise">' +
          '<animate attributeName="baseFrequency" values=".004 .009;.006 .013;.0045 .008;.004 .009" dur="' + (mobile ? 39 : 35) + 's" repeatCount="indefinite"/>' +
        '</feTurbulence>' +
        '<feDisplacementMap in="SourceGraphic" in2="noise" scale="' + (mobile ? 8 : 10) + '" xChannelSelector="R" yChannelSelector="B">' +
          '<animate attributeName="scale" values="' + (mobile ? '4;10;6;4' : '5;13;7;5') + '" dur="' + (mobile ? 31 : 27) + 's" repeatCount="indefinite"/>' +
        '</feDisplacementMap>' +
      '</filter>' +
      '<radialGradient id="' + gradientId + '" cx=".5" cy=".5" r=".5">' +
        '<stop offset="0" stop-color="' + semanticColors.violet + '" stop-opacity=".22"/>' +
        '<stop offset=".46" stop-color="' + semanticColors.deepBlue + '" stop-opacity=".10"/>' +
        '<stop offset="1" stop-color="' + semanticColors.deepBlue + '" stop-opacity="0"/>' +
      '</radialGradient>' +
    '</defs>' +
    '<ellipse cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) + '" fill="url(#' + gradientId + ')" filter="url(#' + filterId + ')" opacity=".42">' +
      '<animate attributeName="cx" values="' + (cx - drift).toFixed(1) + ';' + (cx + drift).toFixed(1) + ';' + cx.toFixed(1) + ';' + (cx - drift).toFixed(1) + '" dur="' + (mobile ? 43 : 38) + 's" repeatCount="indefinite"/>' +
      '<animate attributeName="rx" values="' + (rx * .92).toFixed(1) + ';' + (rx * 1.08).toFixed(1) + ';' + (rx * .97).toFixed(1) + ';' + (rx * .92).toFixed(1) + '" dur="' + (mobile ? 34 : 30) + 's" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".24;.48;.31;.24" dur="' + (mobile ? 23 : 21) + 's" repeatCount="indefinite"/>' +
    '</ellipse>' +
    '<ellipse cx="' + (width * .30).toFixed(1) + '" cy="' + (height * .66).toFixed(1) + '" rx="' + (width * .20).toFixed(1) + '" ry="' + Math.max(28,height*.09).toFixed(1) + '" fill="' + semanticColors.cyan + '" opacity=".018">' +
      '<animate attributeName="opacity" values=".008;.032;.012;.008" dur="' + (mobile ? 29 : 26) + 's" repeatCount="indefinite"/>' +
      '<animate attributeName="cx" values="' + (width*.27).toFixed(1) + ';' + (width*.34).toFixed(1) + ';' + (width*.27).toFixed(1) + '" dur="' + (mobile ? 41 : 36) + 's" repeatCount="indefinite"/>' +
    '</ellipse>' +
  '</g>';
};

const profileNavigationSvg = (themeName, headings, locale = 'en') => {
  const t = themes[themeName];
  const count = Math.max(1, headings.length);
  const left = 86;
  const right = 1114;
  const y = 176;
  const step = count > 1 ? (right - left) / (count - 1) : 0;

  const points = headings.map((heading, i) => ({
    heading,
    i,
    x: count === 1 ? 600 : left + i * step,
    y,
    color: signalColor(i)
  }));

  const nodes = points.map(({ heading, i, x, y, color }) => {
    const number = String(i + 1).padStart(2, '0');
    const label = heading;
    const labelFontSize = adaptiveFontSize(heading, 17, 12.8, 17, 0.28);
    const slug = githubHeadingAnchor(heading);
    const above = i % 2 === 0;
    const labelY = above ? y - 38 : y + 48;
    const slugY = above ? y - 19 : y + 68;
    return '<g>' +
      '<line x1="' + x.toFixed(1) + '" y1="' + (y - 18) + '" x2="' + x.toFixed(1) + '" y2="' + (y + 18) + '" stroke="' + t.line + '" stroke-width=".8"/>' +
      '<circle cx="' + x.toFixed(1) + '" cy="' + y + '" r="3.8" fill="' + color + '">' +
        '<animate attributeName="r" values="2.7;5.4;2.7" dur="' + (4.2 + i * .37).toFixed(2) + 's" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".45;1;.45" dur="' + (4.2 + i * .37).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + x.toFixed(1) + '" y="' + (labelY - 19) + '" fill="' + color + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9" font-weight="800" text-anchor="middle">' + number + '</text>' +
      '<text x="' + x.toFixed(1) + '" y="' + labelY + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="' + labelFontSize.toFixed(1) + '" font-style="italic" text-anchor="middle">' + xml(label) + '</text>' +
      '<text x="' + x.toFixed(1) + '" y="' + slugY + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="middle">#' + xml(slug) + '</text>' +
    '</g>';
  }).join('');

  const title = locale === 'zh' ? '深空索引' : 'DEEP FIELD INDEX';
  const subtitle = locale === 'zh'
    ? String(headings.length) + ' 个信息域，一条连续的阅读场'
    : String(headings.length) + ' domains, one continuous reading field';
  const countLabel = locale === 'zh' ? '章节数' : 'SECTION COUNT';

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="330" viewBox="0 0 1200 330" data-section-count="' + headings.length + '" data-locale="' + locale + '" data-visual-grammar="field-index" data-motion-grammar="index-trace">' +
    '<defs><linearGradient id="indexSpectrum" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="' + semanticColors.deepBlue + '"/><stop offset=".26" stop-color="' + semanticColors.blue + '"/><stop offset=".52" stop-color="' + semanticColors.violet + '"/><stop offset=".76" stop-color="' + semanticColors.cyan + '"/><stop offset="1" stop-color="' + semanticColors.teal + '"/>' +
    '</linearGradient></defs>' +
    '<rect width="1200" height="330" fill="' + t.bg + '"/>' +
    navigationFarFieldHazeSvg(t, 1200, 330) +
    detailCosmicBackdropSvg(t, 1200, 330, 5, 'navigation') +
    '<g data-navigation-cosmic-field="filament-trace" opacity=".70">' +
      '<path d="M 64 226 C 268 150, 418 238, 602 176 S 930 128, 1136 212" fill="none" stroke="' + semanticColors.deepBlue + '" stroke-width=".9" opacity=".34" stroke-dasharray="2 15">' +
        '<animate attributeName="stroke-dashoffset" values="0;-124" dur="18s" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".12;.36;.12" dur="18s" repeatCount="indefinite"/>' +
      '</path>' +
      '<path d="M 64 142 C 250 212, 438 126, 616 188 S 946 242, 1136 154" fill="none" stroke="' + semanticColors.violet + '" stroke-width=".72" opacity=".29" stroke-dasharray="1 17">' +
        '<animate attributeName="stroke-dashoffset" values="-96;0;-96" dur="23s" repeatCount="indefinite"/>' +
      '</path>' +
      '<circle r="2.4" fill="' + semanticColors.cyan + '" opacity=".72">' +
        '<animateMotion path="M 64 226 C 268 150, 418 238, 602 176 S 930 128, 1136 212" dur="17s" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".18;.86;.18" dur="6s" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>' +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">' + title + '</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="27">' + subtitle + '</text>' +
    '<text x="1136" y="42" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="9" font-weight="700" text-anchor="end">' + countLabel + ' / ' + headings.length + '</text>' +
    '<line x1="64" y1="100" x2="1136" y2="100" stroke="' + t.line + '"/>' +
    '<line x1="' + left + '" y1="' + y + '" x2="' + right + '" y2="' + y + '" stroke="url(#indexSpectrum)" stroke-width="1.2" opacity=".46"/>' +
    '<line x1="' + left + '" y1="' + (y + 1) + '" x2="' + right + '" y2="' + (y + 1) + '" stroke="' + t.line + '" stroke-width=".6" stroke-dasharray="2 12"/>' +
    '<circle r="4" fill="' + semanticColors.cyan + '"><animateMotion path="M ' + left + ' ' + y + ' L ' + right + ' ' + y + '" dur="' + Math.max(9, headings.length * 1.8).toFixed(1) + 's" repeatCount="indefinite"/></circle>' +
    nodes +
    '<text x="600" y="304" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="8.5" text-anchor="middle">' + (locale === 'zh' ? '结构作为阅读场 · 非轨道导航' : 'STRUCTURE AS FIELD · NOT ORBIT') + '</text>' +
    sectionChrome(t, Math.max(1, headings.length), 330) +
    svgBrandMark(t, 1136, 310) +
  '</svg>';
};

const githubHeadingAnchor = (heading) => String(heading || '')
  .trim()
  .toLowerCase()
  .replace(/<[^>]*>/g, '')
  .replace(/[^\p{L}\p{N}\s-]/gu, '')
  .replace(/\s+/g, '-')
  .replace(/-+/g, '-')
  .replace(/^-|-$/g, '');

const profileIndexMarkdown = (source, locale = 'en') => {
  const headings=profileHeadings(source);
  if(!headings.length) return '';
  const links=headings.map(heading=>linkChip(heading,'#'+githubHeadingAnchor(heading),{kind:'anchor',variant:'nav'}));
  const rows=[];
  for(let i=0;i<links.length;i+=3) rows.push(links.slice(i,i+3).join(' &nbsp; '));
  return '<p align="center" data-profile-index="editorial-nav-v2"><sub>'+(locale==='zh'?'档案索引':'PROFILE INDEX')+'</sub><br>'+rows.join('<br>')+'</p>';
};

const mobileHeaderSvg = (themeName) => {
  const t = cosmicTheme;
  const dna = domainMotionDna.hero;
  const composition = dna?.composition || {};
  const motionAmplitude = Number(dna?.amplitudeScale || 1);
  const rotationDirection = Number(composition.rotationDirection || 1) >= 0 ? 1 : -1;
  const mobileStarCount = Math.round((112 + 54 * Number(composition.starDensity || .68)) * PROFILE_COSMIC_DENSITY.hero.mobileStarScale);
  const mobileDustCount = Math.round(18 + 16 * Number(composition.dustDensity || .68));
  const mobileGlow = Math.max(.38, Math.min(.82, Number(composition.glow || .58)));
  const mobileFlatten = Math.max(.50, Math.min(.72, Number(composition.eccentricity || .58) + .03));
  const mobileAngle = Number(composition.baseRotation || 0);
  const mobileGalaxyX = 522 + (Number(composition.centerX || .5) - .5) * 78;
  const mobileGalaxyY = 452 + (Number(composition.centerY || .5) - .5) * 86;
  const name = profileAuthority.name || profileAuthority.login || username;
  const mobileBioLines = wrapDisplayLines(
    profileAuthority.bio || '',
    34,
    2
  );
  const stars = animatedStarfieldSvg(720, 680, mobileStarCount, 619, {
    id: 'hero-mobile',
    opacityScale: 1.00,
    twinkleEvery: 8,
    drifts: viewportNormalizedDrifts(dna?.drifts || domainVisualManifest.hero.drifts, PROFILE_CROSS_DEVICE_PARITY.hero),
    durations: dna?.durations || domainVisualManifest.hero.durations,
    motion: 'cinematic-depth-drift-mobile'
  });

  const deepField = deepFieldPopulationSvg(250, 298, 438, 326, PROFILE_COSMIC_DENSITY.hero.mobileDeepFieldObjects, 43);
  const heroSupportNebulae = supportNebulaFieldSvg(720, 680, 317, 'hero-mobile', PROFILE_COSMIC_DENSITY.hero.mobileSupportNebulae, {
    mobile: true,
    colorA: semanticColors.violet,
    colorB: semanticColors.blueBright,
    colorC: semanticColors.deepBlue,
    opacityScale: 1.14,
    xMinRatio: .32,
    xMaxRatio: .99,
    yMinRatio: .24,
    yMaxRatio: .92
  });
  const meteorField = meteorShowerSvg(720, 680, 2 + quantizeUnit(dna?.energy || .5, 2), 331);
  const foregroundDust = cosmicDustLayerSvg(720, 680, mobileDustCount, 419);

  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="680" viewBox="0 0 720 680" ' +
    'data-source-theme="' + themeName + '" ' + motionDnaAttributes('hero', dna) + ' data-mobile-surface="hero" data-visual-grammar="cinematic-deep-field-banner" ' +
    'data-motion-grammar="' + domainVisualManifest.hero.motion + '" data-cosmic-palette="observational-deep-space" data-warm-accent-policy="minor-galaxy-populations" data-hero-content="identity-only" data-hero-fact-scope="identity-and-purpose">' +
    '<defs>' +
      '<radialGradient id="mobileNebulaA" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="' + semanticColors.violet + '" stop-opacity=".105"/><stop offset=".52" stop-color="' + semanticColors.deepBlue + '" stop-opacity=".052"/><stop offset="1" stop-color="' + semanticColors.deepBlue + '" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="mobileNebulaB" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="' + semanticColors.blueBright + '" stop-opacity=".075"/><stop offset=".58" stop-color="' + semanticColors.cyan + '" stop-opacity=".028"/><stop offset="1" stop-color="' + semanticColors.cyan + '" stop-opacity="0"/></radialGradient>' +
    '</defs>' +
    '<rect width="720" height="680" fill="' + cosmicTheme.bg + '"/>' +
    volumetricNebulaSvg(720, 680, 17, 'hero', {
      mobile: true,
      intensity: 1.20,
      focusWeight: 1,
      motionAmplitude: motionAmplitude * 1.72,
      durationScale: .56,
      centerX: mobileGalaxyX / 720,
      centerY: mobileGalaxyY / 680,
      colorA: semanticColors.violet,
      colorB: semanticColors.blueBright,
      colorC: semanticColors.deepBlue
    }) +
    heroSupportNebulae +
    stars +
    foregroundDust +
    meteorField +
    '<g data-nebula-layer="hero-violet" data-nebula-parallax="visible" data-composition-dna="live">' +
      '<ellipse cx="' + (mobileGalaxyX - 10).toFixed(1) + '" cy="' + (mobileGalaxyY + 4).toFixed(1) + '" rx="' + (232 + mobileGlow * 46).toFixed(1) + '" ry="' + (112 + mobileFlatten * 70).toFixed(1) + '" fill="url(#mobileNebulaA)" transform="rotate(' + (mobileAngle - 13).toFixed(1) + ' ' + (mobileGalaxyX - 10).toFixed(1) + ' ' + (mobileGalaxyY + 4).toFixed(1) + ')" opacity="' + (.20 + mobileGlow * .28).toFixed(3) + '">' +
        '<animate attributeName="opacity" values=".28;.76;.32;.28" dur="10s" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="234;304;250;234" dur="12s" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="126;184;142;126" dur="13.5s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[-32,-14],[40,24],[-18,32],[-32,-14]], motionAmplitude) + '" dur="' + motionSeconds(dna, 14) + 's" repeatCount="indefinite"/>' +
      '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 ' + mobileGalaxyX.toFixed(1) + ' ' + mobileGalaxyY.toFixed(1) + ';' + (rotationDirection * 360) + ' ' + mobileGalaxyX.toFixed(1) + ' ' + mobileGalaxyY.toFixed(1) + '" dur="' + motionSeconds(dna, 56) + 's" repeatCount="indefinite" additive="sum"/>' +
    '</g>' +
    '<g data-nebula-layer="hero-cyan" data-nebula-parallax="visible" data-composition-dna="live">' +
      '<ellipse cx="' + Math.max(250, mobileGalaxyX - 206).toFixed(1) + '" cy="' + Math.min(584, mobileGalaxyY + 118).toFixed(1) + '" rx="' + (202 + mobileGlow * 38).toFixed(1) + '" ry="' + (66 + mobileFlatten * 44).toFixed(1) + '" fill="url(#mobileNebulaB)" transform="rotate(' + (mobileAngle + 11).toFixed(1) + ' ' + Math.max(250, mobileGalaxyX - 206).toFixed(1) + ' ' + Math.min(584, mobileGalaxyY + 118).toFixed(1) + ')" opacity="' + (.12 + mobileGlow * .20).toFixed(3) + '">' +
        '<animate attributeName="opacity" values=".18;.58;.22;.18" dur="11.5s" repeatCount="indefinite"/>' +
        '<animate attributeName="rx" values="204;266;218;204" dur="13s" repeatCount="indefinite"/>' +
        '<animate attributeName="ry" values="64;98;72;64" dur="12.5s" repeatCount="indefinite"/>' +
      '</ellipse>' +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[26,16],[-38,-22],[18,-30],[26,16]], motionAmplitude) + '" dur="' + motionSeconds(dna, 15) + 's" repeatCount="indefinite"/>' +
      '<animateTransform data-nebula-rotation="continuous" attributeName="transform" type="rotate" values="0 ' + mobileGalaxyX.toFixed(1) + ' ' + mobileGalaxyY.toFixed(1) + ';' + (rotationDirection * -360) + ' ' + mobileGalaxyX.toFixed(1) + ' ' + mobileGalaxyY.toFixed(1) + '" dur="' + motionSeconds(dna, 70) + 's" repeatCount="indefinite" additive="sum"/>' +
    '</g>' +
    '<g data-deep-field-motion="parallax-drift">' + deepField +
      '<animateTransform attributeName="transform" type="translate" values="' + scaledMotionPath([[0,0],[-9,6],[6,-4],[0,0]], motionAmplitude) + '" dur="' + motionSeconds(dna, 34) + 's" repeatCount="indefinite"/>' +
    '</g>' +
    '<g opacity="' + (.76 + mobileGlow * .22).toFixed(3) + '" data-hero-primary-galaxy="procedural">' +
      spiralGalaxySvg(mobileGalaxyX, mobileGalaxyY, .88 + mobileGlow * .12, semanticColors.blueBright, semanticColors.violet, .20 + mobileFlatten * .09, mobileAngle) +
    '</g>' +
    '<g opacity=".68" data-hero-secondary-population="procedural">' +
      edgeOnGalaxySvg(Math.max(170, mobileGalaxyX - 310), Math.min(574, mobileGalaxyY + 96), .44 + mobileFlatten * .12, mobileAngle - 18, false) +
      ellipticalGalaxySvg(Math.min(650, mobileGalaxyX + 108), Math.min(600, mobileGalaxyY + 126), .40 + mobileGlow * .12, mobileAngle + 21, true) +
      irregularGalaxySvg(Math.min(620, mobileGalaxyX + 68), Math.max(332, mobileGalaxyY - 96), .40 + mobileGlow * .10, semanticColors.cyan, .48 + mobileGlow * .18) +
      spiralGalaxySvg(Math.max(196, mobileGalaxyX - 250), Math.max(350, mobileGalaxyY - 82), .22 + mobileGlow * .06, semanticColors.blue, semanticColors.cyan, .82, mobileAngle - 16) +
      edgeOnGalaxySvg(Math.min(672, mobileGalaxyX + 126), Math.min(624, mobileGalaxyY + 166), .24 + mobileFlatten * .06, mobileAngle + 28, false) +
    '</g>' +
    '<g opacity=".52" data-hero-background-population="procedural">' +
      spiralGalaxySvg(Math.min(680, mobileGalaxyX + 148), Math.max(392, mobileGalaxyY - 34), .12 + mobileGlow * .06, semanticColors.blue, semanticColors.starWhite, 1.54 + mobileFlatten * .18, mobileAngle + 10) +
      ellipticalGalaxySvg(Math.max(186, mobileGalaxyX - 284), Math.min(622, mobileGalaxyY + 152), .18 + mobileGlow * .05, mobileAngle - 24, false) +
      irregularGalaxySvg(Math.min(676, mobileGalaxyX + 128), Math.max(326, mobileGalaxyY - 138), .18 + mobileGlow * .05, semanticColors.violet, .68) +
      edgeOnGalaxySvg(Math.max(166, mobileGalaxyX - 330), Math.max(344, mobileGalaxyY - 126), .16 + mobileFlatten * .04, mobileAngle + 36, false) +
      ellipticalGalaxySvg(Math.min(680, mobileGalaxyX + 152), Math.max(304, mobileGalaxyY - 176), .15 + mobileGlow * .04, mobileAngle + 8, false) +
      spiralGalaxySvg(Math.max(154, mobileGalaxyX - 344), Math.min(642, mobileGalaxyY + 194), .13 + mobileGlow * .04, semanticColors.indigo, semanticColors.blueBright, 1.16, mobileAngle - 20) +
    '</g>' +
    artisticWordmarkSvg(t, 36, 26, 632, true) +
    '<text x="42" y="156" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="800" letter-spacing="2.3">' + xml(name.toUpperCase()) + '</text>' +
    '<line x1="42" y1="180" x2="678" y2="180" stroke="' + semanticColors.blueBright + '" stroke-width="1.35"><animate attributeName="x2" values="240;678;240" dur="17s" repeatCount="indefinite"/></line>' +
    mobileBioLines.map((line, index) =>
      '<text x="42" y="' + (224 + index * 34) + '" fill="' + (index === 0 ? t.ink : semanticColors.blueBright) +
      '" font-family="Georgia,Times New Roman,serif" font-size="23"' +
      (index === 1 ? ' font-style="italic"' : '') + '>' + xml(line) + '</text>'
    ).join('') +
    '<g data-hero-identity-vector="x-zero-aleph-infinity">' +
      '<text x="42" y="316" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="800" letter-spacing="1.6">IDENTITY VECTOR</text>' +
      '<text x="42" y="354" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="25" font-style="italic">X  →  0  →  ℵ₀  →  ∞</text>' +
      '<text x="42" y="382" fill="' + t.muted + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="10" letter-spacing="1.1">UNKNOWN → ZERO → ALEPH → INFINITY</text>' +
    '</g>' +
  '</svg>';
};

const mobileResearchSvg = (themeName) => {
  const t = themes[themeName];
  const repos = fitBySpacing(rankedRepos, 304, 76);
  const signals = fitBySpacing(researchSignals, 650, 128);
  const left = 230;
  const top = 174;
  const colStep = 94;
  const rows = repos.map((repo, ri) => {
    const y = top + ri * 76;
    const nameFontSize = adaptiveFontSize(repo.name, 18, 13.8, 16, 0.30);
    const dots = signals.map((signal, si) => {
      const score = Number(signal.repoScores.get(repo.name) || 0);
      const r = score ? Math.min(13, 5 + score * 2.2) : 3.5;
      return '<circle cx="' + (left + si * colStep) + '" cy="' + y + '" r="' + r.toFixed(1) + '" fill="' + (score ? signalColor(si) : t.ghost) + '" opacity="' + (score ? '.86' : '.7') + '">' +
        (score ? '<animate attributeName="r" values="' + Math.max(3, r - 1).toFixed(1) + ';' + (r + 1.5).toFixed(1) + ';' + Math.max(3, r - 1).toFixed(1) + '" dur="' + (3 + si * .2 + ri * .1).toFixed(1) + 's" repeatCount="indefinite"/>' : '') +
      '</circle>';
    }).join('');
    return '<text x="34" y="' + (y + 5) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="' + nameFontSize.toFixed(1) + '">' + xml(repo.name) + '</text>' + dots;
  }).join('');
  const labels = signals.map((signal, i) => {
    const label = titleCaseTopic(signal.slug);
    const labelFontSize = adaptiveFontSize(label, 11, 8.2, 9, 0.20);
    return '<text data-full-label="' + xml(label) + '" x="' + (left + i * colStep) + '" y="142" fill="' + signalColor(i) + '" font-family="Arial,Helvetica,sans-serif" font-size="' + labelFontSize.toFixed(1) + '" font-weight="700" text-anchor="middle">' +
      xml(label) + '</text>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="520" viewBox="0 0 720 520" data-mobile-surface="research" data-visual-grammar="' + domainVisualManifest.research.visual + '" data-motion-grammar="' + domainVisualManifest.research.motion + '">' +
    '<rect width="720" height="520" fill="' + t.bg + '"/>' +
    cosmicEditorialAtmosphereSvg(t, 1, 520, 'research', { width: 720, mobile: true }) +
    '<text x="34" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">RESEARCH ATLAS</text>' +
    '<text x="34" y="82" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Repository × signal matrix</text>' +
    '<line x1="34" y1="108" x2="686" y2="108" stroke="' + t.line + '"/>' +
    labels + rows +
    '<rect x="' + (left - 22) + '" y="154" width="16" height="310" rx="8" fill="' + semanticColors.violet + '" opacity=".2">' +
      '<animate attributeName="y" values="154;448;154" dur="8s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".12;.7;.12" dur="8s" repeatCount="indefinite"/>' +
    '</rect>' +
    '<text x="34" y="490" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11">DOT AREA = RELATION STRENGTH</text>' +
  '</svg>';
};

const mobileSystemsSvg = (themeName) => {
  const t = themes[themeName];
  const systems = selectedRepos;
  const nowMs = Date.now();
  const validTimes = sourceRepos.map(repo => Date.parse(repo.created_at || '')).filter(Number.isFinite);
  const startMs = validTimes.length ? Math.min(...validTimes) : nowMs - 365 * 86400000;
  const endMs = Math.max(nowMs, ...(validTimes.length ? validTimes : [nowMs]));
  const spanMs = Math.max(1, endMs - startMs);
  const trackLeft = 250;
  const trackRight = 668;
  const trackW = trackRight - trackLeft;
  const height = Math.max(390, 184 + systems.length * 96);
  const rows = systems.map((repo, i) => {
    const y = 158 + i * 96;
    const color = signalColor(i);
    const nameFontSize = adaptiveFontSize(repo.name, 19, 13.8, 16, 0.34);
    const created = Date.parse(repo.created_at || '') || startMs;
    const x0 = trackLeft + ((created - startMs) / spanMs) * trackW;
    const x1 = trackRight;
    return '<g data-mobile-system-lifecycle="' + i + '" data-system-tenure="creation-to-present">' +
      '<text x="34" y="' + (y - 12) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="' + nameFontSize.toFixed(1) + '" font-style="italic">' + xml(repo.name) + '</text>' +
      '<circle cx="38" cy="' + (y + 14) + '" r="2.8" fill="' + color + '" opacity=".72"/>' +
      '<line x1="' + trackLeft + '" y1="' + y + '" x2="' + trackRight + '" y2="' + y + '" stroke="' + t.line + '" stroke-width="1"/>' +
      '<line x1="' + x0.toFixed(1) + '" y1="' + y + '" x2="' + x1.toFixed(1) + '" y2="' + y + '" stroke="' + color + '" stroke-width="3" opacity=".62"/>' +
      '<circle cx="' + x0.toFixed(1) + '" cy="' + y + '" r="3.4" fill="' + t.bg + '" stroke="' + color + '" stroke-width="1.2"/>' +
      '<circle cx="' + x1.toFixed(1) + '" cy="' + y + '" r="4.2" fill="' + color + '" opacity=".68">' +
        '<animate attributeName="opacity" values=".42;.82;.42" dur="' + (7.0 + i * .55).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + trackLeft + '" y="' + (y + 30) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">' + xml(String(repo.created_at || '').slice(0, 10)) + '</text>' +
      '<text x="' + trackRight + '" y="' + (y + 30) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" text-anchor="end">NOW</text>' +
    '</g>';
  }).join('');

  const mobileSpinePath = systems.length > 1
    ? systems.map((_, i) => (i ? 'L ' : 'M ') + '38 ' + (172 + i * 96)).join(' ')
    : '';
  const mobileConstellationNetwork = mobileSpinePath
    ? '<g data-mobile-system-constellation-network="row-spine">' +
        '<path d="' + mobileSpinePath + '" fill="none" stroke="' + semanticColors.violet + '" stroke-width=".8" opacity=".16" stroke-dasharray="1 12">' +
          '<animate attributeName="stroke-dashoffset" values="0;-72" dur="' + (16 + systems.length * .8).toFixed(1) + 's" repeatCount="indefinite"/>' +
        '</path>' +
        '<circle r="2.5" fill="' + semanticColors.cyan + '" opacity=".82" data-mobile-lifecycle-relay="true">' +
          '<animateMotion path="' + mobileSpinePath + '" dur="' + (14 + systems.length).toFixed(1) + 's" repeatCount="indefinite"/>' +
          '<animate attributeName="opacity" values=".10;.88;.16;.10" dur="5.8s" repeatCount="indefinite"/>' +
        '</circle>' +
      '</g>'
    : '';

  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="' + height + '" viewBox="0 0 720 ' + height + '" data-mobile-surface="systems" data-layout="adaptive-safe-rows" data-visual-grammar="' + domainVisualManifest.systems.visual + '" data-motion-grammar="' + domainVisualManifest.systems.motion + '">' +
    '<rect width="720" height="' + height + '" fill="' + t.bg + '"/>' +

    cosmicEditorialAtmosphereSvg(t, 13, height, 'systems', { width: 720, mobile: true }) +
    mobileConstellationNetwork +
    '<text x="34" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">SYSTEM LIFECYCLE</text>' +
    '<text x="34" y="82" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="30">Creation → present</text>' +
    '<line x1="34" y1="108" x2="686" y2="108" stroke="' + t.line + '"/>' +
    '<rect x="' + trackLeft + '" y="128" width="18" height="' + Math.max(180, height - 182) + '" fill="' + semanticColors.cyan + '" opacity=".035"><animate attributeName="x" values="' + trackLeft + ';' + (trackRight - 18) + ';' + trackLeft + '" dur="27s" repeatCount="indefinite"/></rect>' +
    rows +
    '<text x="34" y="' + (height - 24) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">SAME TIME SCALE · STABLE PROJECT ACCENTS</text>' +
  '</svg>';
};

const mobileFootprintSvg = (themeName) => {
  const t=themes[themeName];
  const repos=displayExternalContributions;
  const rowPitch=78;
  const firstRowY=166;
  const footerSpace=58;
  const compactSingleRowHeight=250;
  const height=Math.max(
    compactSingleRowHeight,
    firstRowY + Math.max(0,repos.length-1)*rowPitch + footerSpace
  );
  const max=Math.max(1,...repos.map(i=>i.commits+i.pullRequests+i.reviews));
  const rows=repos.map((item,i)=>{
    const total=item.commits+item.pullRequests+item.reviews;
    const y=firstRowY+i*rowPitch;
    const usable=370*(total/max);
    const denom=Math.max(1,total);
    const c=usable*(item.commits/denom), p=usable*(item.pullRequests/denom), r=usable*(item.reviews/denom);
    return '<g data-mobile-collaboration="'+i+'">' +
      '<text x="34" y="'+(y-13)+'" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="16">'+xml(compactText(item.nameWithOwner,30))+'</text>' +
      '<text x="686" y="'+(y-13)+'" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" text-anchor="end">'+total+' events</text>' +
      '<line x1="34" y1="'+y+'" x2="686" y2="'+y+'" stroke="'+t.line+'" stroke-width=".8"/>' +
      '<line x1="286" y1="'+y+'" x2="'+(286+c).toFixed(1)+'" y2="'+y+'" stroke="'+semanticColors.blue+'" stroke-width="5" opacity=".56"/>' +
      '<line x1="'+(286+c).toFixed(1)+'" y1="'+y+'" x2="'+(286+c+p).toFixed(1)+'" y2="'+y+'" stroke="'+semanticColors.violet+'" stroke-width="5" opacity=".56"/>' +
      '<line x1="'+(286+c+p).toFixed(1)+'" y1="'+y+'" x2="'+(286+c+p+r).toFixed(1)+'" y2="'+y+'" stroke="'+semanticColors.teal+'" stroke-width="5" opacity=".56"/>' +
      '<circle cx="'+(286+usable).toFixed(1)+'" cy="'+y+'" r="2.6" fill="'+signalColor(i)+'"><animate attributeName="opacity" values=".3;1;.3" dur="'+(5.2+i*.4).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
    '</g>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="'+height+'" viewBox="0 0 720 '+height+'" data-mobile-surface="open-source" data-visual-grammar="' + domainVisualManifest.open.visual + '" data-motion-grammar="' + domainVisualManifest.open.motion + '" data-flow-scope="adaptive-selected">' +
    '<rect width="720" height="'+height+'" fill="'+t.bg+'"/>' +
    cosmicEditorialAtmosphereSvg(t, 9, height, 'open', { width: 720, mobile: true }) +
    '<text x="34" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">OPEN-SOURCE COLLAB</text>' +
    '<text x="34" y="82" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="30">Collaboration composition</text>' +
    '<line x1="34" y1="108" x2="686" y2="108" stroke="'+t.line+'"/>' +
    '<text x="286" y="132" fill="'+semanticColors.blue+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800">C</text>' +
    '<text x="316" y="132" fill="'+semanticColors.violet+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800">PR</text>' +
    '<text x="356" y="132" fill="'+semanticColors.teal+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800">R</text>' +
    rows +
    '<line x1="34" y1="'+(height-34)+'" x2="154" y2="'+(height-34)+'" stroke="'+semanticColors.cyan+'" stroke-width="1.2" opacity=".55"><animate attributeName="x2" values="96;206;96" dur="13s" repeatCount="indefinite"/></line>' +
  '</svg>';
};

const mobileObservatorySvg = (themeName) => {
  const t=themes[themeName];
  const metrics=[
    ['STARS',totals.stars,semanticColors.gold],
    ['FORKS',totals.forks,semanticColors.violet],
    ['STARRED REPOS',sourceRepos.filter(repo=>Number(repo.stargazers_count||0)>0).length,semanticColors.blue],
    ['FORKED REPOS',sourceRepos.filter(repo=>Number(repo.forks_count||0)>0).length,semanticColors.teal]
  ];
  const metricSvg=metrics.map(([label,value,color],i)=>{
    const col=i%2,row=Math.floor(i/2),x=36+col*328,y=146+row*148;
    return '<g data-mobile-metric="'+i+'">' +
      '<text x="'+x+'" y="'+y+'" fill="'+color+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="1.4">'+label+'</text>' +
      '<text x="'+x+'" y="'+(y+62)+'" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="52" font-style="italic">'+value+'</text>' +
      '<line x1="'+x+'" y1="'+(y+84)+'" x2="'+(x+276)+'" y2="'+(y+84)+'" stroke="'+t.line+'" stroke-width=".8"/>' +
      '<line x1="'+x+'" y1="'+(y+84)+'" x2="'+(x+76)+'" y2="'+(y+84)+'" stroke="'+color+'" stroke-width="1.4" opacity=".58"><animate attributeName="x2" values="'+(x+42)+';'+(x+118)+';'+(x+42)+'" dur="'+(8.5+i*.6).toFixed(1)+'s" repeatCount="indefinite"/></line>' +
    '</g>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="500" viewBox="0 0 720 500" data-mobile-surface="observatory" data-visual-grammar="' + domainVisualManifest.observatory.visual + '" data-motion-grammar="' + domainVisualManifest.observatory.motion + '">' +
    '<rect width="720" height="500" fill="'+t.bg+'"/>' +
    cosmicEditorialAtmosphereSvg(t, 12, 500, 'observatory', { width: 720, mobile: true }) +
    '<text x="34" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">IMPACT + ADOPTION</text>' +
    '<text x="34" y="82" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="30">Impact + adoption</text>' +
    '<line x1="34" y1="108" x2="686" y2="108" stroke="'+t.line+'"/>' +
    metricSvg +
    '<text x="34" y="466" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">STARS · FORKS · LIVE IMPACT / ADOPTION</text>' +
  '</svg>';
};

const mobileActivitySvg = (themeName) => {
  const t=themes[themeName];
  const work=fitBySpacing(recent,232,58), releases=fitBySpacing(recentReleases,138,46);
  const workSvg=work.map((repo,i)=>{
    const y=166+i*58;
    const nameFontSize = adaptiveFontSize(repo.name, 15, 10.8, 20, 0.30);
    return '<g data-mobile-work="'+i+'" data-full-label="'+xml(repo.name)+'">' +
      '<line x1="54" y1="'+(y-9)+'" x2="54" y2="'+(y+9)+'" stroke="'+semanticColors.blue+'" stroke-width="1.4"/>' +
      '<circle cx="54" cy="'+y+'" r="2.7" fill="'+semanticColors.blue+'"><animate attributeName="opacity" values=".35;1;.35" dur="'+(5+i*.4).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
      '<text x="82" y="'+(y+5)+'" fill="'+t.ink+'" font-family="Arial,Helvetica,sans-serif" font-size="'+nameFontSize.toFixed(1)+'" font-weight="700">'+xml(repo.name)+'</text>' +
      '<text x="660" y="'+(y+5)+'" fill="'+t.soft+'" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" text-anchor="end">'+xml(String(repo.pushed_at||'').slice(0,10))+'</text>' +
    '</g>';
  }).join('');
  const releaseSvg=releases.map((release,i)=>{
    const y=410+i*46;
    const releaseLabel = release.repo+' · '+(release.tag||release.name);
    const releaseFontSize = adaptiveFontSize(releaseLabel, 13, 9.8, 34, 0.16);
    return '<g data-mobile-release="'+i+'" data-full-label="'+xml(releaseLabel)+'">' +
      '<line x1="54" y1="'+(y-8)+'" x2="54" y2="'+(y+8)+'" stroke="'+semanticColors.violet+'" stroke-width="1.4"/>' +
      '<circle cx="54" cy="'+y+'" r="2.7" fill="'+semanticColors.violet+'"><animate attributeName="opacity" values=".35;1;.35" dur="'+(5.4+i*.5).toFixed(1)+'s" repeatCount="indefinite"/></circle>' +
      '<text x="82" y="'+(y+4)+'" fill="'+t.ink+'" font-family="Arial,Helvetica,sans-serif" font-size="'+releaseFontSize.toFixed(1)+'">'+xml(releaseLabel)+'</text>' +
    '</g>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="580" viewBox="0 0 720 580" data-mobile-surface="activity" data-visual-grammar="' + domainVisualManifest.activity.visual + '" data-motion-grammar="' + domainVisualManifest.activity.motion + '">' +
    '<rect width="720" height="580" fill="'+t.bg+'"/>' +
    cosmicEditorialAtmosphereSvg(t, 14, 580, 'activity', { width: 720, mobile: true }) +
    '<text x="34" y="42" fill="'+t.soft+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">ACTIVITY</text>' +
    '<text x="34" y="82" fill="'+t.ink+'" font-family="Georgia,Times New Roman,serif" font-size="30">Two factual chronologies</text>' +
    '<line x1="34" y1="108" x2="686" y2="108" stroke="'+t.line+'"/>' +
    '<text x="34" y="132" fill="'+semanticColors.blue+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800">RECENT PUSHES</text>' +
    '<line x1="54" y1="150" x2="54" y2="344" stroke="'+t.line+'" stroke-width=".8"/>' +
    workSvg +
    '<text x="34" y="380" fill="'+semanticColors.violet+'" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800">RELEASES</text>' +
    '<line x1="54" y1="396" x2="54" y2="532" stroke="'+t.line+'" stroke-width=".8"/>' +
    releaseSvg +
    '<circle cx="54" cy="150" r="2.6" fill="'+semanticColors.cyan+'" opacity=".72"><animateMotion path="M 0 0 L 0 382" dur="14s" repeatCount="indefinite"/></circle>' +
  '</svg>';
};

const mobileLongViewSvg = (themeName) => {
  const t = themes[themeName];
  const repos = longViewRepos;
  const rowPitch = 76;
  const firstRowY = 164;
  const footerSpace = 78;
  const height = Math.max(580, firstRowY + Math.max(0,repos.length-1)*rowPitch + footerSpace);
  const nowMs = Date.now();
  const timeValues = repos.map(repo => Date.parse(repo.created_at || '')).filter(Number.isFinite);
  const startMs = timeValues.length ? Math.min(...timeValues) : nowMs - 365 * 86400000;
  const endMs = Math.max(nowMs, ...(timeValues.length ? timeValues : [nowMs]));
  const spanMs = Math.max(1, endMs - startMs);
  const left = 210, right = 680, width = right - left;
  const xFor = value => left + ((Math.max(startMs, Math.min(endMs, value)) - startMs) / spanMs) * width;
  const rows = repos.map((repo,i) => {
    const y = firstRowY + i * rowPitch;
    const nameFontSize = adaptiveFontSize(repo.name, 18, 13.2, 15, 0.34);
    const created = Date.parse(repo.created_at || '') || startMs;
    const x0 = xFor(created), x1 = right;
    const color = signalColor(i);
    return '<g data-mobile-repo-lifecycle="' + i + '">' +
      '<text x="34" y="' + (y - 11) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="' + nameFontSize.toFixed(1) + '" font-style="italic">' + xml(repo.name) + '</text>' +
      '<circle cx="38" cy="' + (y + 14) + '" r="2.8" fill="' + color + '" opacity=".72"/>' +
      '<line x1="' + x0.toFixed(1) + '" y1="' + y + '" x2="' + right + '" y2="' + y + '" stroke="' + t.line + '" stroke-width="1"/>' +
      '<line x1="' + x0.toFixed(1) + '" y1="' + y + '" x2="' + x1.toFixed(1) + '" y2="' + y + '" stroke="' + color + '" stroke-width="3" opacity=".60"/>' +
      '<circle cx="' + x0.toFixed(1) + '" cy="' + y + '" r="3.3" fill="' + t.bg + '" stroke="' + color + '" stroke-width="1.2"/>' +
      '<circle cx="' + x1.toFixed(1) + '" cy="' + y + '" r="4" fill="' + color + '" opacity=".64">' +
        '<animate attributeName="opacity" values=".38;.76;.38" dur="' + (7.2 + i * .5).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="'+height+'" viewBox="0 0 720 '+height+'" data-mobile-surface="long-view" data-visual-grammar="' + domainVisualManifest.long.visual + '" data-motion-grammar="' + domainVisualManifest.long.motion + '">' +
    '<rect width="720" height="580" fill="' + t.bg + '"/>' +
    cosmicEditorialAtmosphereSvg(t, 18, height, 'long', { width: 720, mobile: true }) +
    '<text x="34" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">PORTFOLIO EVOLUTION</text>' +
    '<text x="34" y="82" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="29">Creation → present</text>' +
    '<line x1="34" y1="108" x2="686" y2="108" stroke="' + t.line + '"/>' +
    '<rect x="' + left + '" y="128" width="18" height="' + Math.max(220,height-176) + '" fill="' + semanticColors.redShift + '" opacity=".025"><animate attributeName="x" values="' + left + ';' + (right - 18) + ';' + left + '" dur="30s" repeatCount="indefinite"/></rect>' +
    rows +
    '<text x="34" y="' + (height-28) + '" fill="' + t.soft + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12">OPEN = CREATED · FILLED = CURRENT HORIZON</text>' +
  '</svg>';
};

const profileNavigationMobileSvg = (themeName, headings, locale = 'en') => {
  const t = themes[themeName];
  const items = headings;
  const height = 132 + items.length * 68;
  const nodes = items.map((heading, i) => {
    const y = 138 + i * 68;
    const color = signalColor(i);
    return '<circle cx="54" cy="' + y + '" r="3.8" fill="' + color + '">' +
      '<animate attributeName="r" values="2.8;5.2;2.8" dur="' + (4 + i * .35).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values=".45;1;.45" dur="' + (4 + i * .35).toFixed(1) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="78" y="' + (y - 11) + '" fill="' + color + '" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="10" font-weight="800">' + String(i + 1).padStart(2,'0') + '</text>' +
      '<text x="78" y="' + (y + 14) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="22" font-style="italic">' + xml(compactText(heading, 26)) + '</text>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg"' +
    (locale === 'zh' ? ' lang="zh-CN"' : '') +
    ' width="720" height="' + height + '" viewBox="0 0 720 ' + height +
    '" data-section-count="' + headings.length + '" data-mobile-surface="navigation" data-visual-grammar="field-index" data-motion-grammar="index-trace">' +
    '<rect width="720" height="' + height + '" fill="' + t.bg + '"/>' +
    navigationFarFieldHazeSvg(t, 720, height, { mobile: true }) +
    detailCosmicBackdropSvg(t, 720, height, 5, 'navigation-mobile') +
    '<g data-navigation-cosmic-field="filament-trace-mobile">' +
      '<path d="M 38 176 C 166 128, 300 214, 430 164 S 602 132, 686 190" fill="none" stroke="' + semanticColors.violet + '" stroke-width=".75" opacity=".20" stroke-dasharray="2 17">' +
        '<animate attributeName="stroke-dashoffset" values="0;-104" dur="29s" repeatCount="indefinite"/>' +
        '<animate attributeName="opacity" values=".08;.30;.08" dur="17s" repeatCount="indefinite"/>' +
      '</path>' +
      '<circle r="2.3" fill="' + semanticColors.cyan + '" opacity=".70">' +
        '<animateMotion path="M 38 176 C 166 128, 300 214, 430 164 S 602 132, 686 190" dur="15s" repeatCount="indefinite"/>' +
      '</circle>' +
    '</g>' +
    '<text x="34" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="800" letter-spacing="2">' + (locale === 'zh' ? '深空索引' : 'DEEP FIELD INDEX') + '</text>' +
    '<text x="34" y="80" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">' + (locale === 'zh'
      ? items.length + ' 个信息域，一条连续阅读场'
      : items.length + ' domains, one continuous field') + '</text>' +
    '<line x1="54" y1="116" x2="54" y2="' + (height - 28) + '" stroke="' + t.line + '" stroke-width="1.2" stroke-dasharray="2 11">' +
      '<animate attributeName="stroke-dashoffset" values="0;-52" dur="11s" repeatCount="indefinite"/>' +
    '</line>' +
    nodes +
  '</svg>';
};

const reducedMotionStyle = '<style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>';
const svgSansStack = '-apple-system,BlinkMacSystemFont,Segoe UI,Noto Sans,Helvetica,Arial,sans-serif';
const svgMonoStack = 'ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace';
const svgSerifStack = 'Iowan Old Style,Palatino Linotype,Book Antiqua,Georgia,Times New Roman,serif';
const stableMotionPhaseUnit = (surfaceId, index) => {
  const digest = crypto.createHash('sha256')
    .update(String(username) + '|' + String(surfaceId) + '|' + String(index))
    .digest();
  return digest.readUInt32BE(0) / 0xffffffff;
};

const phaseShiftLoopingAnimations = (source, surfaceId) => {
  let index = 0;
  return source.replace(
    /<(animate(?:Transform|Motion)?)(\b[^>]*\brepeatCount="indefinite"[^>]*?)(\/?)>/g,
    (match, tag, attrs, slash) => {
      const animationIndex = index++;
      if (/\bbegin="/.test(attrs)) return match;
      const durationMatch = attrs.match(/\bdur="([\d.]+)s"/i);
      const duration = Number(durationMatch?.[1] || 0);
      if (!Number.isFinite(duration) || duration <= 0) return match;
      const unit = stableMotionPhaseUnit(surfaceId, animationIndex);
      const ratio = PROFILE_MOTION_CHOREOGRAPHY.phaseMin +
        (PROFILE_MOTION_CHOREOGRAPHY.phaseMax - PROFILE_MOTION_CHOREOGRAPHY.phaseMin) * unit;
      const offset = Math.max(.1, duration * ratio);
      return '<' + tag + attrs + ' begin="-' + offset.toFixed(2) + 's"' + slash + '>';
    }
  );
};

const normalizeSvgSurface = (source, surfaceId = 'surface') => {
  const normalized = source
    .replaceAll('font-family="Arial,Helvetica,sans-serif"', 'font-family="' + svgSansStack + '"')
    .replaceAll('font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"', 'font-family="' + svgMonoStack + '"')
    .replaceAll('font-family="Georgia,Times New Roman,serif"', 'font-family="' + svgSerifStack + '"')
    .replace(/font-size="(\d+(?:\.\d+)?)"/g, (_, raw) => {
      const size = Number(raw);
      if (!Number.isFinite(size) || size >= 12) return 'font-size="' + raw + '"';
      return 'font-size="12"';
    })
    .replace(
      '<svg xmlns="http://www.w3.org/2000/svg"',
      '<svg xmlns="http://www.w3.org/2000/svg" data-art-direction="' + PROFILE_ART_DIRECTION +
        '" data-render-contract="' + PROFILE_RENDER_CONTRACT +
        '" data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy +
        '" data-motion-phase-surface="' + xml(surfaceId) +
        '" preserveAspectRatio="xMidYMid meet" overflow="hidden" shape-rendering="geometricPrecision" text-rendering="geometricPrecision"'
    )
    .replace(/(<svg\b[^>]*>)/, '$1' + reducedMotionStyle);

  return phaseShiftLoopingAnimations(normalized, surfaceId);
};


const detailSignatureSvg = (t, stem, width) => {
  const spec = detailVisualManifest[stem];
  if (!spec) return '';
  const a = signalColor(spec.accent || 0);
  const b = signalColor((spec.accent || 0) + 2);
  const x = Math.max(18, width - 122);
  const y = 20;
  let body = '';

  if (spec.signature === 'polar-echo') {
    body = '<ellipse cx="'+(x+46)+'" cy="'+y+'" rx="28" ry="7" fill="none" stroke="'+a+'" stroke-width=".55" opacity=".22"/>' +
      '<ellipse cx="'+(x+46)+'" cy="'+y+'" rx="13" ry="12" fill="none" stroke="'+b+'" stroke-width=".45" opacity=".16"/>' +
      '<circle cx="'+(x+46)+'" cy="'+y+'" r="1.5" fill="'+a+'" opacity=".34"><animate attributeName="opacity" values=".12;.48;.12" dur="11s" repeatCount="indefinite"/></circle>';
  } else if (spec.signature === 'spectral-tiles') {
    body = [0,1,2,3,4].map(i => '<rect x="'+(x+i*16)+'" y="'+(y-3-(i%3)*2)+'" width="8" height="'+(6+(i%3)*4)+'" rx="1" fill="'+(i%2?b:a)+'" opacity="'+(.10+i*.025).toFixed(3)+'">' +
      (i===2?'<animate attributeName="opacity" values=".08;.32;.08" dur="13s" repeatCount="indefinite"/>':'') + '</rect>').join('');
  } else if (spec.signature === 'node-whisper') {
    const p=[[x+8,y+3],[x+42,y-4],[x+78,y+4]];
    body = '<line x1="'+p[0][0]+'" y1="'+p[0][1]+'" x2="'+p[1][0]+'" y2="'+p[1][1]+'" stroke="'+t.line+'" stroke-width=".5"/>' +
      '<line x1="'+p[1][0]+'" y1="'+p[1][1]+'" x2="'+p[2][0]+'" y2="'+p[2][1]+'" stroke="'+t.line+'" stroke-width=".5"/>' +
      p.map((q,i)=>'<circle cx="'+q[0]+'" cy="'+q[1]+'" r="'+(1.2+i*.3)+'" fill="'+(i===1?b:a)+'" opacity=".30">'+(i===1?'<animate attributeName="r" values="1.2;2.4;1.2" dur="12s" repeatCount="indefinite"/>':'')+'</circle>').join('');
  } else if (spec.signature === 'calendar-dust') {
    body = [0,1,2,3,4,5].map(i=>'<rect x="'+(x+(i%3)*14)+'" y="'+(y-7+Math.floor(i/3)*10)+'" width="7" height="5" rx="1" fill="'+(i%2?a:b)+'" opacity="'+(i===4?'.28':'.12')+'">'+(i===4?'<animate attributeName="opacity" values=".10;.36;.10" dur="10s" repeatCount="indefinite"/>':'')+'</rect>').join('');
  } else if (spec.signature === 'depth-ray') {
    body = [0,1,2].map(i=>'<line x1="'+(x+i*22)+'" y1="'+(y+7)+'" x2="'+(x+30+i*22)+'" y2="'+(y-7)+'" stroke="'+(i===1?b:a)+'" stroke-width=".55" opacity=".16">'+(i===1?'<animate attributeName="opacity" values=".08;.28;.08" dur="14s" repeatCount="indefinite"/>':'')+'</line>').join('');
  } else if (spec.signature === 'contour-ridge') {
    body = '<path d="M '+x+' '+(y+5)+' Q '+(x+22)+' '+(y-8)+' '+(x+44)+' '+(y+2)+' T '+(x+88)+' '+(y-2)+'" fill="none" stroke="'+a+'" stroke-width=".55" opacity=".18"/>' +
      '<path d="M '+x+' '+(y+9)+' Q '+(x+24)+' '+(y-2)+' '+(x+48)+' '+(y+7)+' T '+(x+92)+' '+(y+3)+'" fill="none" stroke="'+b+'" stroke-width=".45" opacity=".12" stroke-dasharray="2 7"><animate attributeName="stroke-dashoffset" values="0;-36" dur="18s" repeatCount="indefinite"/></path>';
  } else if (spec.signature === 'phase-arc') {
    body = '<path d="M '+x+' '+(y+6)+' Q '+(x+44)+' '+(y-12)+' '+(x+90)+' '+(y+3)+'" fill="none" stroke="'+a+'" stroke-width=".55" opacity=".18"/>' +
      '<circle r="1.6" fill="'+b+'" opacity=".34"><animateMotion path="M '+x+' '+(y+6)+' Q '+(x+44)+' '+(y-12)+' '+(x+90)+' '+(y+3)+'" dur="16s" repeatCount="indefinite"/></circle>';
  } else if (spec.signature === 'scale-ticks') {
    body = '<line x1="'+x+'" y1="'+y+'" x2="'+(x+90)+'" y2="'+y+'" stroke="'+t.line+'" stroke-width=".5"/>' +
      [0,1,2,3,4].map(i=>'<line x1="'+(x+8+i*18)+'" y1="'+(y-4-(i%2)*2)+'" x2="'+(x+8+i*18)+'" y2="'+(y+4)+'" stroke="'+(i===3?b:a)+'" stroke-width=".5" opacity=".18"/>').join('') +
      '<circle cx="'+(x+62)+'" cy="'+y+'" r="1.5" fill="'+b+'" opacity=".28"><animate attributeName="opacity" values=".10;.42;.10" dur="12s" repeatCount="indefinite"/></circle>';
  } else if (spec.signature === 'stellar-pulse') {
    body = '<circle cx="'+(x+20)+'" cy="'+y+'" r="1.0" fill="'+a+'" opacity=".20"/>' +
      '<circle cx="'+(x+48)+'" cy="'+(y-3)+'" r="1.8" fill="'+b+'" opacity=".34"><animate attributeName="r" values="1.2;2.4;1.2" dur="10s" repeatCount="indefinite"/></circle>' +
      '<circle cx="'+(x+78)+'" cy="'+(y+3)+'" r="1.2" fill="'+a+'" opacity=".24"/>';
  } else if (spec.signature === 'event-beacons') {
    body = '<line x1="'+x+'" y1="'+(y+5)+'" x2="'+(x+90)+'" y2="'+(y+5)+'" stroke="'+t.line+'" stroke-width=".5"/>' +
      [0,1,2].map(i=>'<line x1="'+(x+16+i*30)+'" y1="'+(y-5+i%2*2)+'" x2="'+(x+16+i*30)+'" y2="'+(y+5)+'" stroke="'+a+'" stroke-width=".55" opacity=".16"/><circle cx="'+(x+16+i*30)+'" cy="'+(y-5+i%2*2)+'" r="1.3" fill="'+(i===1?b:a)+'" opacity=".28">'+(i===1?'<animate attributeName="opacity" values=".10;.46;.10" dur="13s" repeatCount="indefinite"/>':'')+'</circle>').join('');
  } else if (spec.signature === 'raster-ticks') {
    body = [0,1,2,3].map(i=>'<line x1="'+x+'" y1="'+(y-6+i*4)+'" x2="'+(x+78-i*8)+'" y2="'+(y-6+i*4)+'" stroke="'+(i%2?a:b)+'" stroke-width=".5" opacity=".14"/>').join('') +
      '<rect x="'+(x+20)+'" y="'+(y-8)+'" width="10" height="14" fill="'+a+'" opacity=".08"><animate attributeName="x" values="'+x+';'+(x+70)+';'+x+'" dur="17s" repeatCount="indefinite"/></rect>';
  } else if (spec.signature === 'cursor-thread') {
    body = '<line x1="'+x+'" y1="'+y+'" x2="'+(x+76)+'" y2="'+y+'" stroke="'+a+'" stroke-width=".55" opacity=".16"/>' +
      '<rect x="'+(x+80)+'" y="'+(y-5)+'" width="7" height="10" fill="'+b+'" opacity=".24"><animate attributeName="opacity" values=".08;.36;.08" dur="2.8s" repeatCount="indefinite"/></rect>';
  } else if (spec.signature === 'glyph-orbit') {
    body = '<ellipse cx="'+(x+46)+'" cy="'+y+'" rx="35" ry="9" fill="none" stroke="'+a+'" stroke-width=".5" opacity=".16"/>' +
      '<line x1="'+(x+42)+'" y1="'+(y-4)+'" x2="'+(x+50)+'" y2="'+(y+4)+'" stroke="'+b+'" stroke-width=".7" opacity=".30"/>' +
      '<line x1="'+(x+50)+'" y1="'+(y-4)+'" x2="'+(x+42)+'" y2="'+(y+4)+'" stroke="'+b+'" stroke-width=".7" opacity=".30"/>' +
      '<circle cx="'+(x+80)+'" cy="'+y+'" r="1.4" fill="'+a+'" opacity=".28"><animate attributeName="opacity" values=".08;.38;.08" dur="14s" repeatCount="indefinite"/></circle>';
  } else if (spec.signature === 'citation-orbit') {
    body = '<circle cx="'+(x+40)+'" cy="'+y+'" r="11" fill="none" stroke="'+a+'" stroke-width=".5" opacity=".16"/>' +
      '<line x1="'+(x+51)+'" y1="'+y+'" x2="'+(x+84)+'" y2="'+(y-5)+'" stroke="'+b+'" stroke-width=".5" opacity=".16"/>' +
      '<line x1="'+(x+68)+'" y1="'+(y-8)+'" x2="'+(x+68)+'" y2="'+(y+4)+'" stroke="'+a+'" stroke-width=".5" opacity=".12"/>' +
      '<circle cx="'+(x+40)+'" cy="'+(y-11)+'" r="1.4" fill="'+b+'" opacity=".28"><animate attributeName="opacity" values=".08;.40;.08" dur="15s" repeatCount="indefinite"/></circle>';
  } else {
    throw new Error('Unknown detail signature grammar: ' + spec.signature + ' for ' + stem);
  }

  return '<g data-detail-signature="'+spec.signature+'" data-detail-signature-level="micro" opacity=".58">'+body+'</g>';
};

const applyDetailVisualContract = (source, stem, themeName) => {
  const spec = detailVisualManifest[stem];
  if (!spec) return source;
  const rootMatch = source.match(/^<svg\b[^>]*>/);
  if (!rootMatch) return source;
  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const width = Number(viewBox?.[1] || 1200);
  let root = rootMatch[0];
  const attrs = [
    'data-detail-domain="' + spec.domain + '"',
    'data-detail-level="micro"',
    'data-detail-signature-contract="' + spec.signature + '"'
  ];
  if (!root.includes('data-visual-grammar=')) attrs.push('data-visual-grammar="' + spec.visual + '"');
  if (!root.includes('data-motion-grammar=')) attrs.push('data-motion-grammar="' + spec.motion + '"');
  root = root.slice(0, -1) + ' ' + attrs.join(' ') + '>';
  const signature = detailSignatureSvg(themes[themeName], stem, width);
  return source.replace(rootMatch[0], root).replace('</svg>', signature + '</svg>');
};

const writeNavigationAssets = async (source, locale = 'en') => {
  const headings = profileHeadings(source);
  for (const themeName of Object.keys(themes)) {
    const suffix = locale === 'zh' ? '-zh-' : '-';
    await fs.writeFile(
      new URL('profile-navigation' + suffix + themeName + '.svg', ASSETS),
      normalizeSvgSurface(profileNavigationSvg(themeName, headings, locale), 'navigation:desktop')
    );
    await fs.writeFile(
      new URL('profile-navigation-mobile' + suffix + themeName + '.svg', ASSETS),
      normalizeSvgSurface(profileNavigationMobileSvg(themeName, headings, locale), 'navigation:mobile')
    );
  }
  return headings;
};

const replaceMarker = (source, name, content) => {
  const start = '<!-- ' + name + ' starts -->';
  const end = '<!-- ' + name + ' ends -->';
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end);

  if (startIndex < 0 || endIndex < 0 || endIndex < startIndex) {
    throw new Error('Missing README marker pair: ' + name);
  }

  return source.slice(0, startIndex + start.length) +
    '\n' + content.trim() + '\n' +
    source.slice(endIndex);
};

await fs.mkdir(ASSETS, { recursive: true });
const obsoleteGeneratedAssets = [
  'profile-achievements-light.svg',
  'profile-achievements-dark.svg',
  'profile-achievements-zh-light.svg',
  'profile-achievements-zh-dark.svg',
  'profile-galaxy-horizon-zh-dark.svg'
];
for (const name of obsoleteGeneratedAssets) {
  await fs.unlink(new URL(name, ASSETS)).catch(error => {
    if (error?.code !== 'ENOENT') throw error;
  });
}
const tonalSeparatorRendererRegistry = Object.freeze({
  horizon: horizonSvg,
  'galaxy-horizon': galaxyHorizonSvg,
  'research-horizon': researchHorizonSvg,
  'open-horizon': openHorizonSvg,
  'activity-horizon': activityHorizonSvg,
  'adoption-horizon': adoptionHorizonSvg
});

const desktopRendererRegistry = Object.freeze({
  header: profileHeaderSvg,
  galaxy: galaxyPortfolioSvg,
  research: researchAtlasSvg,
  'research-mosaic': researchMosaicSvg,
  metrics: metricsSvg,
  contrib: contributionRhythmSvg,
  contrib3d: contributionDepthFieldSvg,
  ticker: tickerSvg,
  systems: selectedSystemsConstellationSvg,
  capabilities: capabilityIndexSvg,
  terrain: contributionTerrainSvg,
  trajectory: activityTrajectorySvg,
  observatory: profileObservatorySvg,
  stars: starMomentumSvg,
  milestones: milestonesSvg,
  topology: researchTopologySvg,
  footprint: openSourceFootprintSvg,
  console: liveConsoleSvg,
  activity: activityFlowSvg,
  cadence: activityCadenceSvg,
  name: nameGeometrySvg,
  publications: publicationConstellationSvg,
  archive: longViewSvg,
  footer: footerSvg
});
const svgRenderers = desktopSurfaceStems.map(name => {
  const render = desktopRendererRegistry[name];
  if (!render) throw new Error('Missing desktop renderer for composition surface: ' + name);
  return [name, render];
});

for (const themeName of Object.keys(themes)) {
  for (const [name, render] of svgRenderers) {
    const source = normalizeSvgSurface(
      applyDetailVisualContract(render(themeName), name, themeName),
      'desktop:' + name
    );
    await fs.writeFile(new URL(`profile-${name}-${themeName}.svg`, ASSETS), source);
    await fs.writeFile(
      new URL(`profile-${name}-zh-${themeName}.svg`, ASSETS),
      localizeSvgZh(source)
    );
  }

  for (const name of tonalSeparatorStems) {
    const render = tonalSeparatorRendererRegistry[name];
    if (!render) throw new Error('Missing tonal separator renderer: ' + name);
    const source = normalizeSvgSurface(render(themeName), 'transition:' + name);
    await fs.writeFile(new URL(`profile-${name}-${themeName}.svg`, ASSETS), source);
    await fs.writeFile(
      new URL(`profile-${name}-zh-${themeName}.svg`, ASSETS),
      localizeSvgZh(source)
    );
  }

  const mobileRendererRegistry = Object.freeze({
    header: mobileHeaderSvg,
    galaxy: mobileGalaxyPortfolioSvg,
    research: mobileResearchSvg,
    systems: mobileSystemsSvg,
    footprint: mobileFootprintSvg,
    contrib3d: mobileContributionDepthFieldSvg,
    observatory: mobileObservatorySvg,
    activity: mobileActivitySvg,
    archive: mobileLongViewSvg
  });
  const mobileSurfaces = mobileSurfaceStems
    .filter(name => name !== 'navigation')
    .map(name => {
      const render = mobileRendererRegistry[name];
      if (!render) throw new Error('Missing mobile renderer for composition surface: ' + name);
      return [name, render];
    });
  for (const [name, render] of mobileSurfaces) {
    const source = normalizeSvgSurface(
      applyDetailVisualContract(render(themeName), name, themeName),
      'mobile:' + name
    );
    await fs.writeFile(new URL(`profile-${name}-mobile-${themeName}.svg`, ASSETS), source);
    await fs.writeFile(
      new URL(`profile-${name}-mobile-zh-${themeName}.svg`, ASSETS),
      localizeSvgZh(source)
    );
  }
}

const markerRendererRegistry = Object.freeze({
  profile_identity: identityMarkdown,
  identity_thesis: identityThesisMarkdown,
  publication_stream: publicationsMarkdown,
  writing_stream: writingMarkdown,
  current_signal: currentSignalMarkdown,
  selected_systems: selectedSystemsMarkdown,
  repository_catalog: repositoryCatalogMarkdown,
  activity_stream: activityStreamMarkdown,
  contributor_projects: contributorProjectsMarkdown,
  collaboration_stream: collaborationStreamMarkdown,
  workflow_status: workflowStatusMarkdown,
  achievement_wall: achievementWallMarkdown,
  long_view: longViewMarkdown
});

const normalizeOptionalSurfaceShells = source =>
  source
    .replace(
      /<details(?:\s+open)?>\s*\n<summary><b>Recent collaboration evidence<\/b>[\s\S]*?<!-- collaboration_stream starts -->([\s\S]*?)<!-- collaboration_stream ends -->\s*\n<\/details>/,
      '<!-- collaboration_stream starts -->$1<!-- collaboration_stream ends -->'
    )
    .replace(
      /<details(?:\s+open)?>\s*\n<summary><b>近期协作证据<\/b>[\s\S]*?<!-- collaboration_stream starts -->([\s\S]*?)<!-- collaboration_stream ends -->\s*\n<\/details>/,
      '<!-- collaboration_stream starts -->$1<!-- collaboration_stream ends -->'
    );

const PROFILE_RAW_ASSET_BASE =
  'https://raw.githubusercontent.com/' + username + '/' + username + '/main/assets/';

const routeAnimatedProfileAssetsToRaw = source => {
  const relativeRouted = source.replace(
    /\b(src|srcset)="\.\/assets\/(profile-[^"?]+\.svg)"/g,
    (_, attribute, fileName) =>
      attribute + '="' + PROFILE_RAW_ASSET_BASE + fileName +
      '?v=' + PROFILE_RENDER_CONTRACT + '"'
  );
  return relativeRouted.replace(
    /\b(src|srcset)="(https:\/\/raw\.githubusercontent\.com\/[^"]+\/assets\/profile-[^"?]+\.svg)(?:\?v=\d+)?"/g,
    (match, attribute, rawUrl) =>
      rawUrl.startsWith(PROFILE_RAW_ASSET_BASE)
        ? attribute + '="' + rawUrl + '?v=' + PROFILE_RENDER_CONTRACT + '"'
        : match
  );
};

const applyDisclosurePolicy = (source, locale = 'en') => {
  const policy = PROFILE_DISCLOSURE_BY_LOCALE[locale] || {};
  return source.replace(
    /<details(\s+open)?([^>]*)>\s*\n(<summary><b>([^<]+)<\/b>[\s\S]*?<\/summary>)/g,
    (match, wasOpen, attrs, summary, title) => {
      const normalizedTitle = String(title || '').trim();
      if (!(normalizedTitle in policy)) return match;
      const open = Boolean(policy[normalizedTitle]);
      return '<details' + (open ? ' open' : '') + String(attrs || '') + '>\n' + summary;
    }
  );
};

const patchReadme = async (target, locale) => {
  let source = await fs.readFile(target, 'utf8');
  source = normalizeOptionalSurfaceShells(source);
  source = replaceLanguageSwitch(source, locale);
  for (const marker of markerOrder) {
    const render = markerRendererRegistry[marker];
    if (!render) throw new Error('Missing README marker renderer: ' + marker);
    source = replaceMarker(source, marker, render(locale));
  }
  await writeNavigationAssets(source, locale);
  source = replaceMarker(source, PROFILE_NAVIGATION_MARKER, profileIndexMarkdown(source, locale));
  source = applyDisclosurePolicy(source, locale);
  source = routeAnimatedProfileAssetsToRaw(source);
  await fs.writeFile(target, source);
};

await patchReadme(README, 'en');
await patchReadme(README_ZH, 'zh');

await writeLinkPillAssets();

await fs.writeFile(
  DATA,
  JSON.stringify(profileData, null, 2) + '\n'
);

await fs.writeFile(
  STATE,
  JSON.stringify({
    version: STATE_SCHEMA_VERSION,
    snapshotHash,
    repositoriesChecked: snapshotRows.length,
    starHistory,
    externalPullRequests365: externalContributions.reduce(
      (sum, item) => sum + item.pullRequests,
      0
    ),
    contributorProjectCount: externalContributorProjects.length,
    contributorPortfolioCount: displayContributorProjects.length,
    contributorSearchTotal,
    collaborationEvidenceCount: displayCollaborationPullRequests.length,
    generatedAt: new Date().toISOString()
  }, null, 2) + '\n'
);

console.log(JSON.stringify({
  changed: true,
  snapshotHash,
  sourceRepos: totals.repos,
  selectedRepos: selectedRepos.map(repo => repo.name),
  stars: totals.stars,
  starHistory,
  forks: totals.forks,
  active30: totals.active30,
  contributions365: Number(contributionCalendar.totalContributions || 0),
  contributionActiveDays,
  contributionLongestStreak,
  trajectory: {
    current: contributionSummary,
    previous: previousContributionSummary
  },
  contributorProjects: displayContributorProjects.map(item => ({
    repository: item.repository,
    mergedPullRequests: item.mergedPullRequests,
    stars: item.stars,
    forks: item.forks,
    lastMergedAt: item.lastMergedAt
  })),
  externalContributions: externalContributions.slice(0, 10).map(item => ({
    repository: item.nameWithOwner,
    commits: item.commits,
    pullRequests: item.pullRequests,
    reviews: item.reviews
  })),
  collaborationPullRequests: recentCollaborationPullRequests.map(item => ({
    repository: item.repository,
    number: item.number,
    state: item.state,
    occurredAt: item.occurredAt
  })),
  releases: recentReleases.map(release => [release.repo, release.tag]),
  languages,
  researchSignals: researchSignals.map(signal => ({
    topic: signal.slug,
    repos: signal.repoCount,
    score: Number(signal.score.toFixed(2))
  }))
}, null, 2));
