import fs from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const README = new URL('../README.md', import.meta.url);
const ASSETS = new URL('../assets/', import.meta.url);

const username = process.env.PROFILE_USERNAME || 'Xalzeroph';
const token = process.env.GITHUB_TOKEN || '';

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'xalzeroph-profile-readme'
};
if (token) headers.Authorization = `Bearer ${token}`;

const fetchJson = async (url, init = {}) => {
  const response = await fetch(url, {
    ...init,
    headers: { ...headers, ...(init.headers || {}) }
  });
  if (!response.ok) {
    throw new Error(`GitHub API failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
};

const graphql = async (query, variables = {}) => {
  if (!token) throw new Error('GITHUB_TOKEN is required for pinned-repository data.');
  const payload = await fetchJson('https://api.github.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL failed: ${JSON.stringify(payload.errors)}`);
  }
  return payload.data;
};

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

const repos = await fetchJson(
  `https://api.github.com/users/${username}/repos?per_page=100&sort=pushed&type=owner`
);

const exclude = new Set([username, `${username}.github.io`]);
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

const pinnedData = await graphql(`
  query ProfilePinned($login: String!) {
    user(login: $login) {
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes {
          ... on Repository {
            name
            url
            description
            isFork
            isArchived
            stargazerCount
            forkCount
            pushedAt
            primaryLanguage { name }
            owner { login }
            repositoryTopics(first: 20) {
              nodes { topic { name } }
            }
          }
        }
      }
    }
  }
`, { login: username });

const pinned = (pinnedData.user?.pinnedItems?.nodes || [])
  .filter(repo =>
    repo &&
    repo.owner?.login === username &&
    !repo.isFork &&
    !repo.isArchived &&
    !exclude.has(repo.name)
  )
  .map(repo => ({
    name: repo.name,
    html_url: repo.url,
    description: repo.description,
    language: repo.primaryLanguage?.name || '',
    stargazers_count: repo.stargazerCount || 0,
    forks_count: repo.forkCount || 0,
    pushed_at: repo.pushedAt,
    topics: repo.repositoryTopics?.nodes?.map(node => node.topic?.name).filter(Boolean) || []
  }));

const sourceByName = new Map(sourceRepos.map(repo => [repo.name, repo]));
const pinnedNames = new Set(pinned.map(repo => repo.name));
const fallbackSelected = sourceRepos
  .filter(repo => !pinnedNames.has(repo.name))
  .sort((a, b) =>
    Number(b.stargazers_count || 0) - Number(a.stargazers_count || 0) ||
    new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0)
  );

const selectedRepos = [...pinned, ...fallbackSelected]
  .slice(0, 6)
  .map(repo => ({
    ...sourceByName.get(repo.name),
    ...repo,
    topics: repo.topics?.length ? repo.topics : (sourceByName.get(repo.name)?.topics || [])
  }));

const recent = sourceRepos.slice(0, 6);
const recentLines = recent.length
  ? recent.map(repo => {
      const description = String(repo.description || 'Public repository')
        .replace(/\s+/g, ' ')
        .trim();
      const language = repo.language ? ` · ${repo.language}` : '';
      const date = String(repo.pushed_at || '').slice(0, 10);
      return `- **[${repo.name}](${repo.html_url})** — ${description}<br><sub>${date}${language}</sub>`;
    })
  : ['_No public repository activity found._'];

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

const languageCounts = new Map();
for (const repo of sourceRepos) {
  const language = repo.language || 'Other';
  languageCounts.set(language, (languageCounts.get(language) || 0) + 1);
}
const languages = [...languageCounts.entries()]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, 5);

const themes = {
  light: {
    bg: '#ffffff',
    ink: '#0a0a0a',
    muted: '#666666',
    soft: '#929292',
    line: '#d8d8d8',
    ghost: '#f4f4f4'
  },
  dark: {
    bg: '#0a0a0a',
    ink: '#f5f5f5',
    muted: '#a0a0a0',
    soft: '#747474',
    line: '#333333',
    ghost: '#151515'
  }
};

const researchDomains = [
  { code: '01', title: 'Agent Systems', detail: 'agency · tools · multi-agent', axes: 'S · I · E' },
  { code: '02', title: 'Quantitative Systems', detail: 'markets · stochastic systems · risk', axes: 'M · S · E' },
  { code: '03', title: 'Embodied Intelligence', detail: 'perception · action · world', axes: 'I · S' },
  { code: '04', title: 'Multimodal Intelligence', detail: 'vision · language · interaction', axes: 'I · M' },
  { code: '05', title: 'Memory & Self-Evolution', detail: 'experience · adaptation · learning', axes: 'I · S' },
  { code: '06', title: 'Scientific Infrastructure', detail: 'experiments · evidence · reproducibility', axes: 'S · M · E' }
];

const researchAtlasSvg = (themeName) => {
  const t = themes[themeName];
  const cards = researchDomains.map((domain, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 64 + col * 357;
    const y = 144 + row * 128;
    return `
      <g transform="translate(${x} ${y})">
        <rect width="333" height="104" fill="${t.bg}" stroke="${t.line}"/>
        <text x="18" y="24" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="1.8">${domain.code}</text>
        <text x="18" y="58" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="19">${xml(domain.title)}</text>
        <text x="18" y="82" fill="${t.muted}" font-family="Arial,Helvetica,sans-serif" font-size="10" letter-spacing=".35">${xml(domain.detail)}</text>
        <text x="286" y="24" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" text-anchor="end" letter-spacing="1.2">${xml(domain.axes)}</text>
        <circle cx="309" cy="18" r="3.5" fill="${t.ink}"/>
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="430" viewBox="0 0 1200 430">
    <rect width="1200" height="430" fill="${t.bg}"/>
    <text x="64" y="52" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">RESEARCH MAP / 02</text>
    <text x="64" y="92" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="31">Systems · Modeling · Intelligence · Engineering</text>
    <line x1="64" y1="116" x2="1136" y2="116" stroke="${t.line}"/>
    ${cards}
    <text x="64" y="414" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing="1.4">S = SYSTEMS   ·   M = MODELING   ·   I = INTELLIGENCE   ·   E = ENGINEERING</text>
  </svg>`;
};

const metricsSvg = (themeName) => {
  const t = themes[themeName];
  const metrics = [
    ['PUBLIC SOURCE REPOS', totals.repos],
    ['TOTAL STARS', totals.stars],
    ['TOTAL FORKS', totals.forks],
    ['ACTIVE / 30D', totals.active30]
  ];

  const metricBlocks = metrics.map(([label, value], i) => {
    const x = 64 + i * 268;
    return `
      <g transform="translate(${x} 92)">
        <text x="0" y="0" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="1.8">${xml(label)}</text>
        <text x="0" y="48" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="42" font-style="italic">${xml(value)}</text>
      </g>`;
  }).join('');

  const max = Math.max(1, ...languages.map(([, count]) => count));
  const languageRows = languages.map(([language, count], i) => {
    const y = 214 + i * 25;
    const width = 350 * (count / max);
    return `
      <text x="64" y="${y}" fill="${t.muted}" font-family="Arial,Helvetica,sans-serif" font-size="10">${xml(language)}</text>
      <rect x="186" y="${y - 9}" width="350" height="7" rx="3.5" fill="${t.ghost}"/>
      <rect x="186" y="${y - 9}" width="${width.toFixed(1)}" height="7" rx="3.5" fill="${t.ink}"/>
      <text x="550" y="${y}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9">${count} repo${count === 1 ? '' : 's'}</text>`;
  }).join('');

  const recentRows = recent.slice(0, 5).map((repo, i) => {
    const y = 214 + i * 25;
    const date = String(repo.pushed_at || '').slice(0, 10);
    return `
      <text x="672" y="${y}" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="13">${xml(repo.name)}</text>
      <text x="1110" y="${y}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">${xml(date)}</text>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="350" viewBox="0 0 1200 350">
    <rect width="1200" height="350" fill="${t.bg}"/>
    <text x="64" y="48" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">OPEN-SOURCE PULSE / LIVE</text>
    <line x1="64" y1="70" x2="1136" y2="70" stroke="${t.line}"/>
    ${metricBlocks}
    <line x1="64" y1="174" x2="1136" y2="174" stroke="${t.line}"/>
    <text x="64" y="196" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">PRIMARY LANGUAGE MIX / REPOSITORY COUNT</text>
    <text x="672" y="196" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">RECENTLY PUSHED</text>
    ${languageRows}
    ${recentRows}
    <line x1="620" y1="190" x2="620" y2="326" stroke="${t.line}"/>
  </svg>`;
};

await fs.mkdir(ASSETS, { recursive: true });
for (const themeName of Object.keys(themes)) {
  await fs.writeFile(new URL(`profile-research-${themeName}.svg`, ASSETS), researchAtlasSvg(themeName));
  await fs.writeFile(new URL(`profile-metrics-${themeName}.svg`, ASSETS), metricsSvg(themeName));
}

const start = '<!-- recent_work starts -->';
const end = '<!-- recent_work ends -->';
const readme = await fs.readFile(README, 'utf8');
const startIndex = readme.indexOf(start);
const endIndex = readme.indexOf(end);

if (startIndex < 0 || endIndex < 0 || endIndex < startIndex) {
  throw new Error('Recent-work markers are missing from README.md');
}

const next =
  readme.slice(0, startIndex + start.length) +
  '\n' +
  recentLines.join('\n') +
  '\n' +
  readme.slice(endIndex);

if (next !== readme) {
  await fs.writeFile(README, next);
}

console.log(
  `Profile refreshed: ${totals.repos} source repos, ${totals.stars} stars, ${totals.forks} forks, ${totals.active30} active in 30d.`
);
