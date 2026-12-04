import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { DOMAIN_VISUAL_MANIFEST as domainVisualManifest, PROFILE_RENDER_CONTRACT } from './profile-visual-contracts.mjs';
import { PROFILE_DATA_SCHEMA_VERSION, PROFILE_VIEW_CAPACITY } from './profile-composition-contracts.mjs';
import { deriveProfileMotionDNA, deriveProfileSignals } from './profile-motion-dna.mjs';
import { createProfileSourceClient, fetchSupplementalRepositories } from './profile-source-client.mjs';
import { deriveProfileSelections } from './profile-selection-policy.mjs';
import { discoverSyndicationFeed, parseSyndicationFeed } from './profile-writing-source.mjs';
import { socialBrand } from './profile-brand-icons.mjs';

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

// Start independent sources immediately. Attach rejection handlers at launch
// while preserving failures at their eventual await site.
const launch = task => { task.catch(()=>{}); return task; };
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

const contributionTask = launch(graphql(`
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
}));

const collaborationSearchQuery = [
  'author:' + username,
  'is:pr',
  'created:>=' + contributionFrom.toISOString().slice(0, 10)
].join(' ');

const collaborationTask = fetchJson(
  'https://api.github.com/search/issues?q=' +
    encodeURIComponent(collaborationSearchQuery) +
    '&sort=updated&order=desc&per_page=100',
  { Accept: 'application/vnd.github+json' }
).catch(() => ({ items: [] }));


const contributorSearchQuery = [
  'author:' + username,
  'is:pr',
  'is:merged'
].join(' ');

const contributorSearchPageUrl = page =>
  'https://api.github.com/search/issues?q=' +
  encodeURIComponent(contributorSearchQuery) +
  '&sort=updated&order=desc&per_page=100&page=' + page;

const contributorTask=launch((async()=>{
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
return {contributorSearchTotal,contributorSearchItems};
})());

const repositoryTask=launch((async()=>{
const repos = await fetchRepositoryIndex();
const exclude = new Set([username, `${username}.github.io`]);

const supplementalTask = launch(fetchSupplementalRepositories(repos,username,fetchJson));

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

const releaseTask = Promise.all(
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

const [supplementalRepositories,releaseLists] = await Promise.all([supplementalTask,releaseTask]);

const releaseSnapshot = releaseLists
  .flat()
  .sort((a, b) =>
    new Date(b.published_at || 0) - new Date(a.published_at || 0) ||
    a.repo.localeCompare(b.repo) ||
    a.tag.localeCompare(b.tag)
  );

const allReleases = releaseSnapshot;
return {repos,exclude,snapshotRows,supplementalRepositories,releaseSnapshot,allReleases};
})());

const githubProfileHtmlTask=fetchPublicText(
  'https://github.com/' + encodeURIComponent(username)
).catch(() => '');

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
const publicationTask=orcidId?Promise.all([
  fetchPublicJson(`https://pub.orcid.org/v3.0/${encodeURIComponent(orcidId)}/works`,{Accept:'application/json'}).catch(()=>null),
  fetchCrossrefWorks().catch(()=>null)
]):Promise.resolve([{group:[]},[]]);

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

const githubProfileHtml = await githubProfileHtmlTask;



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
const [orcidWorksPayload,crossrefWorksPayload]=await publicationTask;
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

const contributionData = await contributionTask;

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

const publicPullRequestSearch = await collaborationTask;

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


const {contributorSearchTotal,contributorSearchItems} = await contributorTask;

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

const {repos,exclude,snapshotRows,supplementalRepositories,releaseSnapshot,allReleases}=await repositoryTask;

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

const contributionActiveDays = contributionSummary.activeDays;
const contributionLongestStreak = contributionSummary.longestStreak;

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
