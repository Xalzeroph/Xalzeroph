import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { DETAIL_VISUAL_MANIFEST as detailVisualManifest, DOMAIN_VISUAL_MANIFEST as domainVisualManifest, PROFILE_ART_DIRECTION, PROFILE_COSMIC_DENSITY, PROFILE_CROSS_DEVICE_PARITY, PROFILE_MOTION_CHOREOGRAPHY, PROFILE_PERCEPTUAL_MOTION, PROFILE_RENDER_CONTRACT } from './profile-visual-contracts.mjs';
import { PROFILE_DATA_SCHEMA_VERSION, PROFILE_DESKTOP_SURFACE_STEMS as desktopSurfaceStems, PROFILE_DISCLOSURE_BY_LOCALE, PROFILE_MARKER_ORDER as markerOrder, PROFILE_MOBILE_SURFACE_STEMS as mobileSurfaceStems, PROFILE_NAVIGATION_MARKER, PROFILE_TONAL_SEPARATOR_STEMS as tonalSeparatorStems, PROFILE_VIEW_CAPACITY } from './profile-composition-contracts.mjs';
import { logRatio, quantizeUnit } from './profile-scale-contracts.mjs';
import { deriveProfileMotionDNA, deriveProfileSignals } from './profile-motion-dna.mjs';
import { createProfileSourceClient, fetchSupplementalRepositories } from './profile-source-client.mjs';
import { deriveProfileSelections } from './profile-selection-policy.mjs';
import { deriveRepositoryFamilies } from './profile-taxonomy.mjs';
import { discoverSyndicationFeed, parseSyndicationFeed } from './profile-writing-source.mjs';
import { socialBrand, resolveEditorialBrand } from './profile-brand-icons.mjs';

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
  ...(Array.isArray(githubSocialAccounts)
    ? githubSocialAccounts.map(item => item?.url)
    : []),
  githubProfile.blog,
  process.env.PROFILE_ORCID,
  previousProfileData.identity?.orcid?.url
].map(extractOrcidId).find(Boolean) || '';

const crossrefWorksUrl = orcidId ? 'https://api.crossref.org/works?filter=orcid:'+encodeURIComponent(orcidId) : '';
async function fetchCrossrefWorks(){
  if(!orcidId)return [];
  const rows=1000,items=[];
  let cursor='*';
  while(cursor){
    const payload=await fetchPublicJson(crossrefWorksUrl+'&rows='+rows+'&cursor='+encodeURIComponent(cursor));
    const page=payload?.message?.items;
    if(!Array.isArray(page))throw Error('Invalid Crossref works response');
    items.push(...page);
    if(page.length<rows)break;
    cursor=payload.message['next-cursor'];
  }
  return items;
}
const [orcidWorksPayload,crossrefWorksPayload]=orcidId?await Promise.all([
  fetchPublicJson(`https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`,{Accept:'application/json'}).catch(()=>null),
  fetchCrossrefWorks().catch(()=>null)
]):[{group:[]},[]];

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
      url: String(item.url || ''),
      ...socialBrand(item.provider, item.url)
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
const publicationSource = {
  status: !orcidId?'not-configured':Array.isArray(orcidWorksPayload?.group)&&Array.isArray(crossrefWorksPayload)?'available':!Array.isArray(orcidWorksPayload?.group)&&!Array.isArray(crossrefWorksPayload)?'unavailable':'partial',
  url: orcidId?`https://orcid.org/${orcidId}`:null,
  sources: {orcid:Array.isArray(orcidWorksPayload?.group)?'available':'unavailable',crossref:Array.isArray(crossrefWorksPayload)?'available':'unavailable'}
};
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
      sources:['orcid'],
      putCode: work?.['put-code'] ?? null,
      title: work?.title?.title?.value || '',
      subtitle: work?.title?.subtitle?.value || '',
      journal: work?.['journal-title']?.value || '',
      type: work?.type || '',
      date,
      year: year ? Number(year) : null,
      url: externalUrl || (work?.['put-code'] != null ? `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/work/${work['put-code']}` : ''),
      doi: doi?.['external-id-value'] || ''
    };
  })
  .filter(work => work.title)
  .sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || '')) ||
    a.title.localeCompare(b.title)
  );

// An exact ORCID association is required; name matches never establish authorship.
const liveCrossrefWorks=(crossrefWorksPayload||[]).filter(v=>(v.author||[]).some(a=>extractOrcidId(a.ORCID)===orcidId)).map(v=>{
  const parts=(v.published||v['published-online']||v['published-print']||{})['date-parts']?.[0]||[];
  const doi=String(v.DOI||'').trim();
  return {sources:['crossref'],putCode:null,title:v.title?.[0]||'',subtitle:v.subtitle?.[0]||'',journal:v['container-title']?.[0]||'',type:v.type||'',date:parts.map((n,i)=>String(n).padStart(i?2:4,'0')).join('-'),year:parts[0]||null,url:doi?'https://doi.org/'+doi:v.URL||'',doi};
}).filter(v=>v.title);
const previousWorks=Array.isArray(previousProfileData.publications)?previousProfileData.publications:[];
const publicationMap=new Map(),titleKeys=new Map();
const normalizedTitle=v=>v.title.normalize('NFKC').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu,' ').trim();
for(const v of [...liveOrcidWorks,...liveCrossrefWorks,...previousWorks.flatMap(v=>{
  const sources=(v.sources||['orcid']).filter(k=>publicationSource.sources[k]==='unavailable');
  return sources.length?[{...v,sources}]:[];
})]){
  const title=normalizedTitle(v),doi=v.doi?.trim().toLowerCase(),existingKey=titleKeys.get(title),key=doi||existingKey||title,prior=publicationMap.get(key)||(!doi||!publicationMap.get(existingKey)?.doi?publicationMap.get(existingKey):null);
  if(prior&&existingKey&&existingKey!==key)publicationMap.delete(existingKey);
  const merged=prior?{...Object.fromEntries(Object.entries(v).filter(([,x])=>x!=null&&x!=='')),...Object.fromEntries(Object.entries(prior).filter(([,x])=>x!=null&&x!=='')),sources:[...new Set([...prior.sources,...v.sources])]}:v;
  publicationMap.set(key,merged);titleKeys.set(title,key);
}
const publicWorks=[...publicationMap.values()].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||a.title.localeCompare(b.title));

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
`, {
  login: username,
  from: contributionFrom.toISOString(),
  to: contributionTo.toISOString(),
  previousFrom: previousContributionFrom.toISOString(),
  previousTo: previousContributionTo.toISOString()
});

// GitHub profile pins are an ordered, user-curated relationship, not a ranking.
profileAuthority.pinnedRepositories = contributionData.user.pinnedItems.nodes
  .filter(item => item?.__typename === 'Repository')
  .map(item => ({
    nameWithOwner: item.nameWithOwner,
    name: item.name,
    url: item.url,
    description: item.description || '',
    isFork: item.isFork,
    archived: item.isArchived,
    stars: item.stargazerCount,
    forks: item.forkCount,
    language: item.primaryLanguage?.name || '',
    license: item.licenseInfo?.spdxId || ''
  }));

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

const supplementalRepositories = await fetchSupplementalRepositories(repos,username,fetchJson);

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

const requiredGeneratedFiles = [DATA];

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
    semanticColors.violet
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
  const mobile=Boolean(options.mobile);
  const intensity=Math.max(.35,Math.min(1.25,Number(options.intensity??.78)));
  const focusWeight=Math.max(.35,Math.min(1,Number(options.focusWeight??.70)));
  const motionAmplitude=Math.max(.72,Number(options.motionAmplitude??1)*PROFILE_PERCEPTUAL_MOTION.nebulaAmplitudeScale);
  const durationScale=Math.max(.50,Number(options.durationScale??1)*PROFILE_PERCEPTUAL_MOTION.desktopTimeScale);
  const safeId=String(domainId).replace(/[^a-z0-9-]+/gi,'-').toLowerCase();
  const prefix='vol-nebula-'+safeId+'-'+index+(mobile?'-m':'-d');
  const colorA=options.colorA||signalColor(index);
  const colorB=options.colorB||signalColor(index+3);
  const colorC=options.colorC||semanticColors.deepBlue;
  const cx=width*Number(options.centerX??(mobile?.62:.64));
  const cy=height*Number(options.centerY??.50);
  const spreadX=width*(mobile?.40:.35);
  const spreadY=height*(mobile?.21:.19);
  const farOpacity=(.050+intensity*.055)*(.78+focusWeight*.22);
  const midOpacity=(.060+intensity*.070)*(.78+focusWeight*.22);
  const nearOpacity=(.040+intensity*.050)*(.76+focusWeight*.24);
  const dur=seconds=>(seconds*durationScale).toFixed(1);
  const blurFar=(mobile?18:24)*(.76+intensity*.16);
  const blurMid=(mobile?12:18)*(.76+intensity*.14);
  return '<g data-volumetric-nebula="'+safeId+'" data-nebula-motion="clean-orbital-veil-breathe" data-nebula-primitive="clean-orbital-veil-v1" data-nebula-animated="true"'+
    ' data-nebula-intensity="'+intensity.toFixed(3)+'" data-nebula-motion-amplitude="'+motionAmplitude.toFixed(3)+
    '" data-nebula-duration-scale="'+durationScale.toFixed(3)+'">'+
    '<defs>'+
      '<filter id="'+prefix+'-far-blur" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="'+blurFar.toFixed(1)+'"/></filter>'+
      '<filter id="'+prefix+'-mid-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="'+blurMid.toFixed(1)+'"/></filter>'+
      '<radialGradient id="'+prefix+'-far" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="'+colorC+'" stop-opacity=".64"/><stop offset=".46" stop-color="'+colorA+'" stop-opacity=".24"/><stop offset="1" stop-color="'+colorA+'" stop-opacity="0"/></radialGradient>'+
      '<radialGradient id="'+prefix+'-mid" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="'+colorB+'" stop-opacity=".52"/><stop offset=".40" stop-color="'+colorA+'" stop-opacity=".20"/><stop offset="1" stop-color="'+colorB+'" stop-opacity="0"/></radialGradient>'+
    '</defs>'+
    '<g data-nebula-depth="far" data-clean-veil-layer="far" opacity="'+farOpacity.toFixed(3)+'">'+
      '<ellipse cx="'+(cx-spreadX*.40).toFixed(1)+'" cy="'+(cy-spreadY*.16).toFixed(1)+'" rx="'+(spreadX*1.16).toFixed(1)+'" ry="'+(spreadY*.82).toFixed(1)+'" fill="url(#'+prefix+'-far)" filter="url(#'+prefix+'-far-blur)" transform="rotate(-8 '+cx.toFixed(1)+' '+cy.toFixed(1)+')">'+
        '<animate attributeName="opacity" values=".58;.86;.64;.58" dur="'+dur(36)+'s" repeatCount="indefinite"/>'+
        '<animate attributeName="rx" values="'+(spreadX*1.08).toFixed(1)+';'+(spreadX*1.22).toFixed(1)+';'+(spreadX*1.10).toFixed(1)+'" dur="'+dur(42)+'s" repeatCount="indefinite"/>'+
      '</ellipse>'+
      '<animateTransform attributeName="transform" type="translate" values="'+(-9*motionAmplitude).toFixed(1)+' '+(-4*motionAmplitude).toFixed(1)+';'+(12*motionAmplitude).toFixed(1)+' '+(5*motionAmplitude).toFixed(1)+';'+(-9*motionAmplitude).toFixed(1)+' '+(-4*motionAmplitude).toFixed(1)+'" dur="'+dur(52)+'s" repeatCount="indefinite"/>'+
    '</g>'+
    '<g data-nebula-depth="mid" data-clean-veil-layer="mid" opacity="'+midOpacity.toFixed(3)+'">'+
      '<ellipse cx="'+(cx+spreadX*.28).toFixed(1)+'" cy="'+(cy+spreadY*.10).toFixed(1)+'" rx="'+(spreadX*.84).toFixed(1)+'" ry="'+(spreadY*.58).toFixed(1)+'" fill="url(#'+prefix+'-mid)" filter="url(#'+prefix+'-mid-blur)" transform="rotate(13 '+cx.toFixed(1)+' '+cy.toFixed(1)+')">'+
        '<animate attributeName="opacity" values=".48;.82;.54;.48" dur="'+dur(31)+'s" repeatCount="indefinite"/>'+
        '<animate attributeName="ry" values="'+(spreadY*.53).toFixed(1)+';'+(spreadY*.64).toFixed(1)+';'+(spreadY*.55).toFixed(1)+'" dur="'+dur(38)+'s" repeatCount="indefinite"/>'+
      '</ellipse>'+
      '<animateTransform attributeName="transform" type="translate" values="'+(7*motionAmplitude).toFixed(1)+' '+(4*motionAmplitude).toFixed(1)+';'+(-10*motionAmplitude).toFixed(1)+' '+(-5*motionAmplitude).toFixed(1)+';'+(7*motionAmplitude).toFixed(1)+' '+(4*motionAmplitude).toFixed(1)+'" dur="'+dur(44)+'s" repeatCount="indefinite"/>'+
    '</g>'+
    '<g data-nebula-depth="near" data-clean-veil-layer="near" opacity="'+nearOpacity.toFixed(3)+'">'+
      '<ellipse cx="'+cx.toFixed(1)+'" cy="'+(cy+spreadY*.48).toFixed(1)+'" rx="'+(spreadX*.60).toFixed(1)+'" ry="'+(spreadY*.22).toFixed(1)+'" fill="none" stroke="'+semanticColors.cyan+'" stroke-width="'+(mobile?8:11)+'" stroke-opacity=".10" filter="url(#'+prefix+'-mid-blur)" transform="rotate(-11 '+cx.toFixed(1)+' '+cy.toFixed(1)+')">'+
        '<animate attributeName="stroke-opacity" values=".05;.14;.07;.05" dur="'+dur(24)+'s" repeatCount="indefinite"/>'+
      '</ellipse>'+
    '</g>'+
  '</g>';
};


const supportNebulaFieldSvg = (width, height, index, domainId = 'field', count = 5, options = {}) => {
  const mobile=Boolean(options.mobile);
  const safeId=String(domainId).replace(/[^a-z0-9-]+/gi,'-').toLowerCase();
  const colorA=options.colorA||signalColor(index);
  const colorB=options.colorB||signalColor(index+2);
  const colorC=options.colorC||semanticColors.deepBlue;
  const opacityScale=Number(options.opacityScale??1);
  const xMinRatio=Number(options.xMinRatio??(mobile?.30:.42));
  const xMaxRatio=Number(options.xMaxRatio??.98);
  const yMinRatio=Number(options.yMinRatio??.10);
  const yMaxRatio=Number(options.yMaxRatio??.90);
  const spanX=Math.max(.08,xMaxRatio-xMinRatio);
  const spanY=Math.max(.08,yMaxRatio-yMinRatio);
  const palette=[colorA,colorB,colorC,semanticColors.blueBright,semanticColors.cyan,semanticColors.violet];
  const clusters=Array.from({length:Math.max(0,Math.round(count))},(_,i)=>{
    const seed=index*211+i*83+(mobile?29:11);
    const n1=galaxyNoise(seed+1),n2=galaxyNoise(seed+7),n3=galaxyNoise(seed+13),n4=galaxyNoise(seed+19),n5=galaxyNoise(seed+23);
    const cx=width*(xMinRatio+n1*spanX),cy=height*(yMinRatio+n2*spanY);
    const rx=width*((mobile?.065:.055)+n3*(mobile?.080:.090));
    const ry=height*(.018+n4*.038);
    const angle=-34+n5*68;
    const color=palette[(i+index)%palette.length];
    const opacity=(.045+n4*.055)*opacityScale;
    const dash=(18+Math.round(n3*16))+' '+(28+Math.round(n5*22));
    return '<g data-nebula-support-cluster="'+i+'" data-nebula-support-primitive="dust-lane-arc" data-nebula-support-depth="'+(i%3===0?'far':i%3===1?'mid':'near')+'">'+
      '<ellipse cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" rx="'+rx.toFixed(1)+'" ry="'+ry.toFixed(1)+'" fill="none" stroke="'+color+'" stroke-width="'+(mobile?.7:.9)+'" opacity="'+opacity.toFixed(3)+'" stroke-linecap="round" stroke-dasharray="'+dash+'" transform="rotate('+angle.toFixed(1)+' '+cx.toFixed(1)+' '+cy.toFixed(1)+')">'+
        '<animate attributeName="stroke-dashoffset" values="0;-'+(42+i*7)+'" dur="'+(26+n1*18).toFixed(1)+'s" repeatCount="indefinite"/>'+
        '<animate attributeName="opacity" values="'+Math.max(.018,opacity*.45).toFixed(3)+';'+Math.min(.16,opacity*1.35).toFixed(3)+';'+Math.max(.018,opacity*.45).toFixed(3)+'" dur="'+(18+n2*12).toFixed(1)+'s" repeatCount="indefinite"/>'+
      '</ellipse>'+
    '</g>';
  }).join('');
  return '<g data-nebula-support-field="'+safeId+'" data-nebula-support-count="'+Math.max(0,Math.round(count))+'" data-nebula-support-style="dust-lane-arcs-v1" data-cosmic-density-policy="'+PROFILE_COSMIC_DENSITY.policy+'">'+clusters+'</g>';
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
  const starsForDevice = isMobile => {
    const scale = isMobile
      ? PROFILE_COSMIC_DENSITY.primaryDomains.mobileStarScale
      : PROFILE_COSMIC_DENSITY.primaryDomains.desktopStarScale;
    const device = isMobile ? 'mobile' : 'desktop';
    const baseMax = Number(spec.stars?.[device] || (isMobile ? 12 : 24));
    const baseMin = Number(spec.minimumStars?.[device] || Math.max(1, Math.floor(baseMax * .72)));
    const max = Math.max(1, Math.round(baseMax * scale));
    const min = Math.max(1, Math.round(baseMin * scale));
    return Math.max(min, Math.min(max, Math.round(min + (max - min) * focusWeight)));
  };
  const focusStarCount = mobile && options.desktopHeight
    ? Math.max(starsForDevice(true), Math.ceil(starsForDevice(false) * width * height / (1200 * options.desktopHeight)))
    : starsForDevice(mobile);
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
  publications: publicWorks,
  publicationSource,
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
    checked: repos.filter(repo=>!repo.private).length,
    ...supplementalRepositories,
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
    archived: repos.filter(repo => !repo.private && !repo.fork && repo.archived && !exclude.has(repo.name)).map(repo => ({name:repo.name,url:repo.html_url,description:repo.description||'',language:repo.language||'',license:repo.license?.spdx_id||'',homepage:repo.homepage||'',createdAt:repo.created_at||'',archived:true})),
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
  publications: publicWorks,
  publicationSource,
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
    crossrefWorks: crossrefWorksUrl || null,
    orcidWorks: orcidId
      ? `https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`
      : null,
    generatedBy: 'scripts/update-profile.mjs'
  }
};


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
