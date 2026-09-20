import fs from 'node:fs/promises';
import crypto from 'node:crypto';

const ROOT = new URL('../', import.meta.url);
const README = new URL('../README.md', import.meta.url);
const README_ZH = new URL('../README.zh-CN.md', import.meta.url);
const ASSETS = new URL('../assets/', import.meta.url);
const STATE = new URL('../.profile-state.json', import.meta.url);

const username = process.env.PROFILE_USERNAME || 'Xalzeroph';
const token = process.env.GITHUB_TOKEN || '';
const forceRefresh = /^(1|true|yes)$/i.test(process.env.FORCE_PROFILE_REFRESH || '');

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
  if (!token) throw new Error('GITHUB_TOKEN is required for contribution data.');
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

const fetchRepositoryIndex = async () => {
  const all = [];
  for (let page = 1; ; page += 1) {
    const batch = await fetchJson(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&page=${page}&sort=full_name&type=owner`
    );
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
};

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

const contributionData = await graphql(`
  query ContributionRhythm($login: String!, $from: DateTime!, $to: DateTime!) {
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
      }
    }
  }
`, {
  login: username,
  from: contributionFrom.toISOString(),
  to: contributionTo.toISOString()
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
    pushed_at: repo.pushed_at || '',
    updated_at: repo.updated_at || ''
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const snapshotJson = JSON.stringify({
  repositories: snapshotRows,
  contributions: contributionSnapshot
});
const snapshotHash = crypto
  .createHash('sha256')
  .update(snapshotJson)
  .digest('hex');

let previousHash = '';
try {
  const state = JSON.parse(await fs.readFile(STATE, 'utf8'));
  previousHash = String(state.snapshotHash || '');
} catch {
  previousHash = '';
}

if (!forceRefresh && previousHash && previousHash === snapshotHash) {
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

const releaseLists = await Promise.all(
  sourceRepos.map(repo =>
    fetchJson(
      `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/releases?per_page=3`
    )
      .then(items => items
        .filter(release => !release.draft)
        .map(release => ({
          repo: repo.name,
          tag: release.tag_name || '',
          name: release.name || release.tag_name || 'Release',
          url: release.html_url,
          published_at: release.published_at || release.created_at || '',
          prerelease: Boolean(release.prerelease)
        }))
      )
      .catch(() => [])
  )
);

const recentReleases = releaseLists
  .flat()
  .sort((a, b) => new Date(b.published_at || 0) - new Date(a.published_at || 0))
  .slice(0, 6);

const fetchStargazerHistory = async (repo) => {
  const events = [];
  for (let page = 1; ; page += 1) {
    const batch = await fetchJson(
      `https://api.github.com/repos/${encodeURIComponent(username)}/${encodeURIComponent(repo.name)}/stargazers?per_page=100&page=${page}`,
      {
        headers: {
          Accept: 'application/vnd.github.star+json'
        }
      }
    ).catch(() => []);

    events.push(...batch.map(item => ({
      repo: repo.name,
      starred_at: item.starred_at || '',
      user: item.user?.login || ''
    })));

    if (batch.length < 100) break;
  }
  return events;
};

const starEvents = (await Promise.all(
  sourceRepos.map(fetchStargazerHistory)
))
  .flat()
  .filter(event => event.starred_at)
  .sort((a, b) => new Date(a.starred_at) - new Date(b.starred_at));

const aggregateStarTimeline = (() => {
  const counts = new Map();
  for (const event of starEvents) {
    const day = String(event.starred_at).slice(0, 10);
    counts.set(day, (counts.get(day) || 0) + 1);
  }

  let cumulative = 0;
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => {
      cumulative += count;
      return { date, count, cumulative };
    });
})();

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

const presentationReady = rankedRepos
  .filter(repo => repositoryPresentationScore(repo) >= 2.5);

const selectedRepos = (
  presentationReady.length >= Math.min(3, rankedRepos.length)
    ? presentationReady
    : rankedRepos.slice(0, Math.min(3, rankedRepos.length))
).slice(0, 6);

const recent = sourceRepos.slice(0, 6);

const compactText = (value, max = 118) => {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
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

const languages = [...languageBytes.entries()]
  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  .slice(0, 6)
  .map(([language, bytes]) => [
    language,
    bytes,
    totalLanguageBytes > 0 ? (bytes / totalLanguageBytes) * 100 : 0
  ]);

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

const semanticColors = {
  blue: '#2f81f7',
  cyan: '#00a7c4',
  teal: '#00a98f',
  violet: '#8b5cf6',
  magenta: '#d946ef',
  orange: '#d97706',
  gold: '#d4a72c',
  green1: '#9be9a8',
  green2: '#40c463',
  green3: '#30a14e',
  green4: '#216e39'
};

const languageColors = {
  Python: '#3572A5',
  Rust: '#DEA584',
  TypeScript: '#3178C6',
  JavaScript: '#F1E05A',
  'Jupyter Notebook': '#DA5B0B',
  Shell: '#89E051',
  HTML: '#E34C26',
  CSS: '#563D7C',
  'C++': '#F34B7D',
  C: '#555555',
  Go: '#00ADD8',
  Java: '#B07219',
  Kotlin: '#A97BFF',
  Swift: '#F05138',
  Ruby: '#701516',
  PHP: '#4F5D95'
};

const languageColor = (name, fallback) =>
  languageColors[name] || fallback;

const signalPalette = [
  semanticColors.blue,
  semanticColors.violet,
  semanticColors.teal,
  semanticColors.orange,
  semanticColors.magenta,
  semanticColors.cyan
];

const signalColor = (index) =>
  signalPalette[index % signalPalette.length];

const svgBrandMark = (t, x, y) => `
  <text x="${x}" y="${y}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" text-anchor="end" letter-spacing="1.3">X / 0 / ∞</text>`;

const contributionCounts = contributionDays.map(day => day.count);
const contributionActiveDays = contributionCounts.filter(count => count > 0).length;
const contributionMax = Math.max(0, ...contributionCounts);
let contributionLongestStreak = 0;
let contributionRunningStreak = 0;

for (const day of contributionDays) {
  if (day.count > 0) {
    contributionRunningStreak += 1;
    contributionLongestStreak = Math.max(
      contributionLongestStreak,
      contributionRunningStreak
    );
  } else {
    contributionRunningStreak = 0;
  }
}

const contributionRhythmSvg = (themeName) => {
  const t = themes[themeName];
  const weeks = (contributionCalendar.weeks || []).slice(-53);
  const step = 15;
  const cell = 11;
  const startX = 88;
  const startY = 112;
  const levels = [
    t.ghost,
    semanticColors.green1,
    semanticColors.green2,
    semanticColors.green3,
    semanticColors.green4
  ];

  const squares = weeks.map((week, weekIndex) =>
    (week.contributionDays || []).map(day => {
      const count = Number(day.contributionCount || 0);
      const intensity = count === 0 || contributionMax === 0
        ? 0
        : Math.max(
            1,
            Math.min(
              4,
              Math.ceil(
                (Math.log1p(count) / Math.log1p(contributionMax)) * 4
              )
            )
          );
      const x = startX + weekIndex * step;
      const y = startY + Number(day.weekday || 0) * step;
      return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${levels[intensity]}">
        ${count > 0 ? `<animate attributeName="opacity" values=".72;1;.72" dur="${(3.2 + ((weekIndex + Number(day.weekday || 0)) % 7) * .21).toFixed(2)}s" repeatCount="indefinite"/>` : ''}
      </rect>`;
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
      `<text x="${startX + weekIndex * step}" y="101" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9">${date.toLocaleString('en',{month:'short',timeZone:'UTC'})}</text>`
    );
  });

  const weekdayLabels = [
    ['M', 1],
    ['W', 3],
    ['F', 5]
  ].map(([label, weekday]) =>
    `<text x="72" y="${startY + Number(weekday) * step + 9}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">${label}</text>`
  ).join('');

  const total = Number(contributionCalendar.totalContributions || 0);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="270" viewBox="0 0 1200 270">
    <rect width="1200" height="270" fill="${t.bg}"/>
    <text x="64" y="42" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">CONTRIBUTION RHYTHM / 03</text>
    <text x="64" y="76" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="27">Public GitHub activity over the last year</text>
    ${monthLabels.join('')}
    ${weekdayLabels}
    ${squares}
    <line x1="916" y1="98" x2="916" y2="226" stroke="${t.line}"/>
    <g transform="translate(950 110)">
      <text x="0" y="0" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">CONTRIBUTIONS</text>
      <text x="0" y="34" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="30" font-style="italic">${xml(total)}</text>
      <text x="0" y="68" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">ACTIVE DAYS</text>
      <text x="0" y="96" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="23">${xml(contributionActiveDays)}</text>
      <text x="112" y="68" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">LONGEST STREAK</text>
      <text x="112" y="96" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="23">${xml(contributionLongestStreak)}d</text>
    </g>
    <text x="64" y="248" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing="1.1">GENERATED FROM GITHUB CONTRIBUTION CALENDAR</text>
    ${svgBrandMark(t, 1136, 248)}
  </svg>`;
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

const researchSignals = [...topicSignals.values()]
  .map(signal => ({ ...signal, repoCount: signal.repos.size }))
  .sort((a, b) =>
    b.repoCount - a.repoCount ||
    b.score - a.score ||
    b.stars - a.stars ||
    b.latest - a.latest ||
    a.slug.localeCompare(b.slug)
  )
  .slice(0, 9);

const researchAtlasSvg = (themeName) => {
  const t = themes[themeName];
  const matrixRepos = rankedRepos.slice(0, Math.min(6, rankedRepos.length));
  const matrixSignals = researchSignals.slice(0, 8);

  const left = 72;
  const top = 148;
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
    const meta = [
      repo.language || '',
      Number(repo.stargazers_count || 0) > 0
        ? String(repo.stargazers_count) + ' ★'
        : ''
    ].filter(Boolean).join(' · ');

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

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height}" viewBox="0 0 1200 ${height}">
    <rect width="1200" height="${height}" fill="${t.bg}"/>
    <text x="64" y="42" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">RESEARCH RELATIONS / 01</text>
    <text x="64" y="78" fill="${t.ink}" font-family="Georgia,'Times New Roman',serif" font-size="28">Repository × research signal matrix</text>
    <text x="64" y="102" fill="${t.muted}" font-family="Arial,Helvetica,sans-serif" font-size="10">Derived from public repository topics, names, descriptions, activity, and open-source signals.</text>
    <line x1="64" y1="118" x2="1136" y2="118" stroke="${t.line}"/>
    ${columnGuides}
    ${rows}
    <text x="64" y="${footerY}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing="1.1">LARGER / DARKER DOT = STRONGER REPOSITORY-SIGNAL RELATION · NO MANUAL DOMAIN LIST</text>
    ${svgBrandMark(t, 1136, footerY)}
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

  const maxPercent = Math.max(1, ...languages.map(([, , percent]) => percent));
  const languageRows = languages.map(([language, , percent], i) => {
    const y = 214 + i * 25;
    const width = 350 * (percent / maxPercent);
    const color = languageColor(language, t.ink);
    return `
      <text x="64" y="${y}" fill="${t.muted}" font-family="Arial,Helvetica,sans-serif" font-size="10">${xml(language)}</text>
      <rect x="186" y="${y - 9}" width="350" height="7" rx="3.5" fill="${t.ghost}"/>
      <rect x="186" y="${y - 9}" width="${width.toFixed(1)}" height="7" rx="3.5" fill="${color}">
        <animate attributeName="width" from="0" to="${width.toFixed(1)}" dur="1.1s" fill="freeze"/>
      </rect>
      <text x="550" y="${y}" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">${percent.toFixed(percent >= 10 ? 0 : 1)}%</text>`;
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
    <text x="64" y="48" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">OPEN-SOURCE PULSE / 02</text>
    <line x1="64" y1="70" x2="1136" y2="70" stroke="${t.line}"/>
    ${metricBlocks}
    <line x1="64" y1="174" x2="1136" y2="174" stroke="${t.line}"/>
    <text x="64" y="196" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">LANGUAGE MIX / CODE BYTES</text>
    <text x="672" y="196" fill="${t.soft}" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.5">RECENTLY PUSHED</text>
    ${languageRows}
    ${recentRows}
    <line x1="620" y1="190" x2="620" y2="326" stroke="${t.line}"/>
    ${svgBrandMark(t, 1136, 334)}
  </svg>`;
};


const tickerSvg = (themeName) => {
  const t = themes[themeName];
  const active = selectedRepos.slice(0, 3).map(repo => repo.name);
  const tickerText = [
    'XALZEROPH',
    totals.repos + ' SOURCE REPOS',
    totals.stars + ' STARS',
    contributionActiveDays + ' ACTIVE DAYS',
    ...active
  ].join('   ·   ');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="86" viewBox="0 0 1200 86">' +
    '<defs><clipPath id="tickerClip"><rect x="64" y="0" width="1072" height="86"/></clipPath></defs>' +
    '<rect width="1200" height="86" fill="' + t.bg + '"/>' +
    '<line x1="64" y1="10" x2="1136" y2="10" stroke="' + t.line + '"/>' +
    '<line x1="64" y1="76" x2="1136" y2="76" stroke="' + t.line + '"/>' +
    '<circle cx="78" cy="43" r="5" fill="' + semanticColors.teal + '">' +
      '<animate attributeName="r" values="4;7;4" dur="2.3s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="1;.45;1" dur="2.3s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="96" y="47" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="1.7">LIVE PROFILE</text>' +
    '<g clip-path="url(#tickerClip)">' +
      '<text y="49" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="18">' +
        '<tspan x="250">' + xml(tickerText) + '</tspan>' +
        '<animateTransform attributeName="transform" type="translate" from="0 0" to="-760 0" dur="22s" repeatCount="indefinite"/>' +
      '</text>' +
    '</g>' +
    svgBrandMark(t, 1136, 49) +
  '</svg>';
};

const capabilityIndexSvg = (themeName) => {
  const t = themes[themeName];
  const topLanguages = languages.slice(0, 6);
  const topSignals = researchSignals.slice(0, 8);
  const height = Math.max(360, 160 + Math.max(topLanguages.length * 34, topSignals.length * 27));

  const languageRows = topLanguages.map(([language, , percent], i) => {
    const y = 132 + i * 34;
    const maxPercent = Math.max(1, topLanguages[0]?.[2] || 1);
    const width = 340 * Math.min(1, percent / maxPercent);
    const color = languageColor(language, semanticColors.blue);
    return '<text x="72" y="' + y + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="14">' + xml(language) + '</text>' +
      '<rect x="190" y="' + (y - 10) + '" width="340" height="8" rx="4" fill="' + t.ghost + '"/>' +
      '<rect x="190" y="' + (y - 10) + '" width="' + width.toFixed(1) + '" height="8" rx="4" fill="' + color + '">' +
        '<animate attributeName="width" from="0" to="' + width.toFixed(1) + '" dur="1.2s" fill="freeze"/>' +
      '</rect>' +
      '<text x="548" y="' + y + '" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">' +
        percent.toFixed(percent >= 10 ? 0 : 1) + '%' +
      '</text>';
  }).join('');

  const signalRows = topSignals.map((signal, i) => {
    const y = 132 + i * 27;
    const strength = Math.min(1, signal.score / Math.max(1, topSignals[0]?.score || 1));
    const radius = 3.5 + strength * 3.8;
    const color = signalColor(i);
    return '<circle cx="684" cy="' + (y - 4) + '" r="' + radius.toFixed(1) + '" fill="' + color + '">' +
        '<animate attributeName="r" values="' + radius.toFixed(1) + ';' + (radius + 1.2).toFixed(1) + ';' + radius.toFixed(1) + '" dur="' + (2.7 + i * .17).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="704" y="' + y + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="13">' + xml(titleCaseTopic(signal.slug)) + '</text>' +
      '<text x="1100" y="' + y + '" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">' +
        signal.repoCount + ' repo' + (signal.repoCount === 1 ? '' : 's') +
      '</text>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="' + height + '" viewBox="0 0 1200 ' + height + '">' +
    '<rect width="1200" height="' + height + '" fill="' + t.bg + '"/>' +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">CAPABILITY INDEX / 04</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Code languages × research signals</text>' +
    '<line x1="64" y1="96" x2="1136" y2="96" stroke="' + t.line + '"/>' +
    '<text x="72" y="114" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.4">CODE / BYTES</text>' +
    '<text x="664" y="114" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" font-weight="700" letter-spacing="1.4">RESEARCH / SIGNALS</text>' +
    '<line x1="620" y1="104" x2="620" y2="' + (height - 34) + '" stroke="' + t.line + '"/>' +
    languageRows + signalRows + svgBrandMark(t, 1136, height - 18) +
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
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">CONTRIBUTION TERRAIN / 05</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Weekly contribution terrain</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">53-week activity ridge · logarithmic vertical scale</text>' +
    '<line x1="64" y1="116" x2="1136" y2="116" stroke="' + t.line + '"/>' +
    ridges +
    '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="5" fill="' + semanticColors.violet + '">' +
      '<animate attributeName="r" values="4;9;4" dur="2.2s" repeatCount="indefinite"/>' +
      '<animate attributeName="opacity" values="1;.35;1" dur="2.2s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<line x1="64" y1="' + baseY + '" x2="1136" y2="' + baseY + '" stroke="' + t.line + '"/>' +
    svgBrandMark(t, 1136, 294) +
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
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">STAR MOMENTUM / 06</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Aggregate public-source star history</text>' +
    '<text x="64" y="101" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="10">' +
      starEvents.length + ' stargazer event' + (starEvents.length===1?'':'s') + ' across ' + sourceRepos.length + ' source repositories</text>' +
    '<line x1="64" y1="116" x2="1136" y2="116" stroke="' + t.line + '"/>' +
    '<path d="' + path + '" fill="none" stroke="' + semanticColors.gold + '" stroke-width="3" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1">' +
      '<animate attributeName="stroke-dashoffset" from="1" to="0" dur="1.5s" fill="freeze"/>' +
    '</path>' +
    '<path d="' + path + ' L' + last[0] + ',' + bottom + ' L' + left + ',' + bottom + ' Z" fill="' + semanticColors.gold + '" opacity=".08"/>' +
    '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="5" fill="' + semanticColors.gold + '">' +
      '<animate attributeName="r" values="4;8;4" dur="2.5s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="72" y="276" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9">' + xml(events[0]?.date || 'NO HISTORY YET') + '</text>' +
    '<text x="1128" y="276" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="end">' + xml(events.at(-1)?.date || '') + '</text>' +
    svgBrandMark(t, 1136, 296) +
  '</svg>';
};

const milestoneItems = () => {
  const releaseCount = releaseLists.flat().filter(release => !release.draft).length;
  const totalContrib = Number(contributionCalendar.totalContributions || 0);
  const candidates = [
    ['SOURCE REPOS', totals.repos, [1,3,5,10,25,50,100]],
    ['STARS', totals.stars, [1,5,10,25,50,100,250,500,1000]],
    ['FORKS', totals.forks, [1,5,10,25,50,100,250]],
    ['RELEASES', releaseCount, [1,3,5,10,25,50,100]],
    ['CONTRIBUTIONS / 365D', totalContrib, [50,100,250,500,1000,2500,5000]],
    ['ACTIVE DAYS / 365D', contributionActiveDays, [25,50,100,150,200,250,300]]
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
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 72 + col * 356;
    const y = 130 + row * 128;
    const color = [semanticColors.gold, semanticColors.blue, semanticColors.violet][col];
    const circumference = 2 * Math.PI * 30;
    const dash = circumference * item.progress;
    return '<g transform="translate(' + x + ' ' + y + ')">' +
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
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">OBJECTIVE MILESTONES / 07</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Measured progress, not decorative trophies</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="' + t.line + '"/>' +
    cells + svgBrandMark(t, 1136, 366) +
  '</svg>';
};

const researchTopologySvg = (themeName) => {
  const t = themes[themeName];
  const repos = rankedRepos.slice(0, 5);
  const signals = researchSignals.slice(0, 7);
  const cx = 600;
  const cy = 280;
  const repoRadius = 145;
  const signalRadius = 300;

  const repoPos = new Map(repos.map((repo,i) => {
    const a = (-Math.PI / 2) + i * (2 * Math.PI / Math.max(1,repos.length));
    return [repo.name, [cx + Math.cos(a)*repoRadius, cy + Math.sin(a)*repoRadius]];
  }));
  const signalPos = new Map(signals.map((signal,i) => {
    const a = (-Math.PI / 2) + i * (2 * Math.PI / Math.max(1,signals.length));
    return [signal.slug, [cx + Math.cos(a)*signalRadius, cy + Math.sin(a)*signalRadius]];
  }));

  const edges = signals.flatMap((signal,si) =>
    repos.filter(repo => (signal.repoScores.get(repo.name)||0) > 0).map((repo,ri) => {
      const [x1,y1] = repoPos.get(repo.name);
      const [x2,y2] = signalPos.get(signal.slug);
      return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + signalColor(si) + '" stroke-width="1.2" opacity=".22">' +
        '<animate attributeName="opacity" values=".12;.5;.12" dur="' + (3.2 + ((si+ri)%5)*.31).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</line>';
    })
  ).join('');

  const repoNodes = repos.map((repo,i) => {
    const [x,y] = repoPos.get(repo.name);
    return '<g>' +
      '<circle cx="' + x + '" cy="' + y + '" r="22" fill="' + t.bg + '" stroke="' + t.ink + '" stroke-width="2">' +
        '<animate attributeName="r" values="21;24;21" dur="' + (3.1+i*.22).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + x + '" y="' + (y+4) + '" fill="' + t.ink + '" font-family="Arial,Helvetica,sans-serif" font-size="8" font-weight="700" text-anchor="middle">' + xml(repo.name.slice(0,12)) + '</text>' +
    '</g>';
  }).join('');

  const signalNodes = signals.map((signal,i) => {
    const [x,y] = signalPos.get(signal.slug);
    const color = signalColor(i);
    return '<g>' +
      '<circle cx="' + x + '" cy="' + y + '" r="8" fill="' + color + '">' +
        '<animate attributeName="r" values="7;10;7" dur="' + (2.8+i*.18).toFixed(2) + 's" repeatCount="indefinite"/>' +
      '</circle>' +
      '<text x="' + x + '" y="' + (y+23) + '" fill="' + t.muted + '" font-family="Arial,Helvetica,sans-serif" font-size="9" text-anchor="middle">' + xml(titleCaseTopic(signal.slug).slice(0,22)) + '</text>' +
    '</g>';
  }).join('');

  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="620" viewBox="0 0 1200 620">' +
    '<rect width="1200" height="620" fill="' + t.bg + '"/>' +
    '<text x="64" y="42" fill="' + t.soft + '" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">RESEARCH TOPOLOGY / 08</text>' +
    '<text x="64" y="78" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="28">Repositories connected by live research signals</text>' +
    '<line x1="64" y1="98" x2="1136" y2="98" stroke="' + t.line + '"/>' +
    edges + repoNodes + signalNodes +
    '<circle cx="' + cx + '" cy="' + cy + '" r="48" fill="none" stroke="' + t.line + '" stroke-dasharray="3 8">' +
      '<animateTransform attributeName="transform" type="rotate" from="0 ' + cx + ' ' + cy + '" to="360 ' + cx + ' ' + cy + '" dur="28s" repeatCount="indefinite"/>' +
    '</circle>' +
    '<text x="' + cx + '" y="' + (cy+6) + '" fill="' + t.ink + '" font-family="Georgia,Times New Roman,serif" font-size="24" font-style="italic" text-anchor="middle">X</text>' +
    svgBrandMark(t, 1136, 594) +
  '</svg>';
};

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


const localizeSvgZh = (svg) => {
  let output = String(svg || '');
  const exact = [
    ['Questions become models. Models become code. Reality tests both.', '问题成为模型。模型成为代码。现实检验二者。'],
    ['PROFILE / 00', '档案 / 00'],
    ['SYSTEMS', '系统'], ['MODELING', '建模'], ['INTELLIGENCE', '智能'], ['ENGINEERING', '工程'],
    ['LIVE PROFILE', '实时档案'],
    ['RESEARCH RELATIONS / 01', '研究关系 / 01'],
    ['Repository × research signal matrix', '仓库 × 研究信号矩阵'],
    ['Derived from public repository topics, names, descriptions, activity, and open-source signals.', '由公开仓库的主题、名称、描述、活跃度与开源信号自动推导。'],
    ['LARGER / DARKER DOT = STRONGER REPOSITORY-SIGNAL RELATION · NO MANUAL DOMAIN LIST', '圆点越大 / 越深 = 仓库与信号关系越强 · 无手工领域列表'],
    ['CAPABILITY INDEX / 04', '能力索引 / 04'],
    ['Code languages × research signals', '代码语言 × 研究信号'],
    ['CODE / BYTES', '代码 / 字节'], ['RESEARCH / SIGNALS', '研究 / 信号'],
    ['OPEN-SOURCE PULSE / 02', '开源脉搏 / 02'],
    ['PUBLIC SOURCE REPOS', '公开源仓库'], ['TOTAL STARS', '总星标'], ['TOTAL FORKS', '总 FORKS'],
    ['ACTIVE / 30D', '活跃 / 30天'], ['LANGUAGE MIX / CODE BYTES', '语言构成 / 代码字节'], ['RECENTLY PUSHED', '近期推送'],
    ['CONTRIBUTION RHYTHM / 03', '贡献节奏 / 03'],
    ['Public GitHub activity over the last year', '过去一年的公开 GitHub 活跃度'],
    ['CONTRIBUTIONS', '贡献'], ['ACTIVE DAYS', '活跃天数'], ['LONGEST STREAK', '最长连续活跃'],
    ['GENERATED FROM GITHUB CONTRIBUTION CALENDAR', '由 GITHUB CONTRIBUTION CALENDAR 自动生成'],
    ['CONTRIBUTION TERRAIN / 05', '贡献地形 / 05'], ['Weekly contribution terrain', '每周贡献地形'],
    ['53-week activity ridge · logarithmic vertical scale', '53 周活跃山脊 · 对数纵轴'],
    ['STAR MOMENTUM / 06', '星标动量 / 06'], ['Aggregate public-source star history', '公开源仓库聚合星标历史'], ['NO HISTORY YET', '暂无历史'],
    ['OBJECTIVE MILESTONES / 07', '客观里程碑 / 07'], ['Measured progress, not decorative trophies', '展示可测量进展，而非装饰性奖杯'],
    ['SOURCE REPOS', '源仓库'], ['RELEASES', '发布'], ['CONTRIBUTIONS / 365D', '贡献 / 365天'], ['ACTIVE DAYS / 365D', '活跃天数 / 365天'],
    ['RESEARCH TOPOLOGY / 08', '研究拓扑 / 08'], ['Repositories connected by live research signals', '由实时研究信号连接的仓库'],
    ['FROM THE UNKNOWN, THROUGH ZERO, TOWARD INFINITY.', '从未知出发，穿过零，走向无限。']
  ];
  for (const [from, to] of exact) output = output.replaceAll(from, to);
  output = output
    .replace(/(\d+) SOURCE REPOS/g, '$1 个源仓库')
    .replace(/(\d+) STARS/g, '$1 个星标')
    .replace(/(\d+) ACTIVE DAYS/g, '$1 个活跃日')
    .replace(/(\d+) repos\b/g, '$1 个仓库')
    .replace(/next (\d+)/g, '下一目标 $1')
    .replace(/(\d+) stargazer events? across (\d+) source repositories/g, '$1 次星标事件 · $2 个源仓库')
    .replace('<svg ', '<svg lang="zh-CN" ');
  return output;
};

const localizeReadmeZh = (source) => {
  let output = String(source || '');
  const exact = [
    ['<p align="center"><strong>English</strong> &nbsp;·&nbsp; <a href="./README.zh-CN.md">简体中文</a></p>', '<p align="center"><a href="./README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong></p>'],
    ['>Website</a>', '>网站</a>'], ['>Archive</a>', '>档案</a>'],
    ['<em>Open-source systems research · Mathematical modeling · Reliable engineering</em>', '<em>开源系统研究 · 数学建模 · 可靠工程</em>'],
    ['CURRENT SIGNAL', '当前信号'], ['## Research map', '## 研究版图'], ['## Selected systems', '## 精选系统'],
    ['Explore the growing archive →', '浏览持续生长的档案 →'], ['## Capability index', '## 能力索引'],
    ['## Open-source pulse', '## 开源脉搏'], ['## Contribution rhythm', '## 贡献节奏'], ['## Contribution terrain', '## 贡献地形'],
    ['## Star momentum', '## 星标动量'], ['## Milestones', '## 里程碑'], ['## Research topology', '## 研究拓扑'], ['## Activity', '## 动态'],
    ['Recently pushed', '近期推送'], ['Recent releases', '近期发布'], ['No public repository activity found.', '暂无公开仓库动态。'],
    ['No public source repositories available.', '暂无公开源仓库。'], ['prerelease', '预发布'],
    ['Questions become models. Models become code. Reality tests both.', '问题成为模型。模型成为代码。现实检验二者。']
  ];
  for (const [from, to] of exact) output = output.replaceAll(from, to);

  const detailsStart = output.indexOf('<details>');
  const detailsEnd = detailsStart >= 0 ? output.indexOf('</details>', detailsStart) : -1;
  if (detailsStart >= 0 && detailsEnd >= 0) {
    const chineseDetails = '<details>\n<summary><b>关于这个名字 — X / ZERO / ALEPH</b></summary>\n\n<br>\n\n**Xalzeroph** *(zal-ZEH-roff)* 从代数中的未知数 **X** 开始。\n\n名字中完整保留了 <code>ZERO</code>；同时按顺序保留 <code>ALEPH</code>——<code>A–L–E–P–H</code>——两者共享同一个 <code>E</code>。这种重叠让人联想到 ℵ₀，即 *aleph-zero*：第一个无限基数，也是自然数集合的基数。\n\n这个名字也有一层文学回声。在 Borges 的作品中，Aleph 是一个包含所有其他点的单一点——无限被压缩进一个奇点。\n\n*从未知出发，穿过零，走向无限。*\n\n</details>';
    output = output.slice(0, detailsStart) + chineseDetails + output.slice(detailsEnd + '</details>'.length);
  }

  return output
    .replaceAll('https://xalzeroph.github.io/?lang=en', 'https://xalzeroph.github.io/?lang=zh')
    .replaceAll('https://xalzeroph.github.io/archive.html?lang=en', 'https://xalzeroph.github.io/archive.html?lang=zh')
    .replace(/\.\/assets\/profile-([a-z-]+)-(light|dark)\.svg/g, './assets/profile-$1-zh-$2.svg');
};

const currentSignalMarkdown = () => {
  const active = sourceRepos
    .filter(repo => {
      const pushed = Date.parse(repo.pushed_at || '');
      return Number.isFinite(pushed) &&
        Date.now() - pushed <= 60 * 24 * 60 * 60 * 1000;
    })
    .sort((a, b) =>
      repoSelectionScore(b) - repoSelectionScore(a) ||
      repositoryPresentationScore(b) - repositoryPresentationScore(a) ||
      new Date(b.pushed_at || 0) - new Date(a.pushed_at || 0)
    )
    .slice(0, 3);

  const items = (active.length ? active : selectedRepos.slice(0, 3))
    .map(repo =>
      '<a href="' + xml(repo.html_url) + '"><b>' + xml(repo.name) + '</b></a>'
    );

  if (!items.length) return '';

  return '<p align="center"><sub>CURRENT SIGNAL</sub><br>' +
    items.join(' &nbsp;·&nbsp; ') +
    '</p>';
};

const selectedSystemsMarkdown = () => {
  if (!selectedRepos.length) return '_No public source repositories available._';

  const rows = [];
  for (let i = 0; i < selectedRepos.length; i += 3) {
    const batch = selectedRepos.slice(i, i + 3);
    while (batch.length < 3) batch.push(null);

    const cells = batch.map(repo => {
      if (!repo) return '<td width="33%"></td>';

      const topics = (repo.topics || [])
        .slice(0, 3)
        .map(titleCaseTopic);

      const stars = Number(repo.stargazers_count || 0);
      const forks = Number(repo.forks_count || 0);
      const meta = [
        repo.language,
        stars > 0 ? String(stars) + ' ★' : '',
        forks > 0 ? String(forks) + ' fork' + (forks === 1 ? '' : 's') : ''
      ].filter(Boolean).join(' · ');

      const description = xml(
        compactText(
          String(repo.description || 'Public source repository.')
            .replace(/\s+/g, ' ')
            .trim(),
          170
        )
      );

      return '<td width="33%" valign="top">\n' +
        '<h3><a href="' + xml(repo.html_url) + '">' + xml(repo.name) + ' ↗</a></h3>\n' +
        '<sub>' + xml(meta) + '</sub>\n<br><br>\n' +
        description +
        (topics.length ? '\n<br><br>\n<sub>' + topics.map(xml).join(' · ') + '</sub>' : '') +
        '\n</td>';
    }).join('');

    rows.push('<table><tr>' + cells + '</tr></table>');
  }

  return rows.join('\n');
};

const activityStreamMarkdown = () => {
  const workItems = recent.slice(0, 4).map(repo => {
    const date = String(repo.pushed_at || '').slice(0, 10);
    const meta = [
      date,
      repo.language || '',
      String(repo.stargazers_count || 0) + ' ★'
    ].filter(Boolean).join(' · ');

    const description = compactText(repo.description || '');
    return '<b><a href="' + xml(repo.html_url) + '">' + xml(repo.name) + '</a></b>' +
      '<br><sub>' + xml(meta) + '</sub>' +
      (description ? '<br>' + xml(description) : '') +
      '<br><br>';
  }).join('');

  const releaseItems = recentReleases.map(release => {
    const date = String(release.published_at || '').slice(0, 10);
    const meta = [
      date,
      release.prerelease ? 'prerelease' : ''
    ].filter(Boolean).join(' · ');

    return '<b><a href="' + xml(release.url) + '">' +
      xml(release.repo + ' · ' + release.name) +
      '</a></b><br><sub>' + xml(meta) + '</sub><br><br>';
  }).join('');

  if (!recentReleases.length) {
    return '<table><tr><td width="100%" valign="top">' +
      '<b>Recently pushed</b><br><br>' +
      (workItems || '<sub>No public repository activity found.</sub>') +
      '</td></tr></table>';
  }

  return '<table><tr>' +
    '<td width="50%" valign="top"><b>Recently pushed</b><br><br>' +
    (workItems || '<sub>No public repository activity found.</sub>') +
    '</td>' +
    '<td width="50%" valign="top"><b>Recent releases</b><br><br>' +
    releaseItems +
    '</td>' +
    '</tr></table>';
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
for (const themeName of Object.keys(themes)) {
  await fs.writeFile(new URL(`profile-research-${themeName}.svg`, ASSETS), researchAtlasSvg(themeName));
  await fs.writeFile(new URL(`profile-research-zh-${themeName}.svg`, ASSETS), localizeSvgZh(researchAtlasSvg(themeName)));
  await fs.writeFile(new URL(`profile-metrics-${themeName}.svg`, ASSETS), metricsSvg(themeName));
  await fs.writeFile(new URL(`profile-metrics-zh-${themeName}.svg`, ASSETS), localizeSvgZh(metricsSvg(themeName)));
  await fs.writeFile(new URL(`profile-contrib-${themeName}.svg`, ASSETS), contributionRhythmSvg(themeName));
  await fs.writeFile(new URL(`profile-contrib-zh-${themeName}.svg`, ASSETS), localizeSvgZh(contributionRhythmSvg(themeName)));
  await fs.writeFile(new URL(`profile-ticker-${themeName}.svg`, ASSETS), tickerSvg(themeName));
  await fs.writeFile(new URL(`profile-ticker-zh-${themeName}.svg`, ASSETS), localizeSvgZh(tickerSvg(themeName)));
  await fs.writeFile(new URL(`profile-capabilities-${themeName}.svg`, ASSETS), capabilityIndexSvg(themeName));
  await fs.writeFile(new URL(`profile-capabilities-zh-${themeName}.svg`, ASSETS), localizeSvgZh(capabilityIndexSvg(themeName)));
  await fs.writeFile(new URL(`profile-terrain-${themeName}.svg`, ASSETS), contributionTerrainSvg(themeName));
  await fs.writeFile(new URL(`profile-terrain-zh-${themeName}.svg`, ASSETS), localizeSvgZh(contributionTerrainSvg(themeName)));
  await fs.writeFile(new URL(`profile-stars-${themeName}.svg`, ASSETS), starMomentumSvg(themeName));
  await fs.writeFile(new URL(`profile-stars-zh-${themeName}.svg`, ASSETS), localizeSvgZh(starMomentumSvg(themeName)));
  await fs.writeFile(new URL(`profile-milestones-${themeName}.svg`, ASSETS), milestonesSvg(themeName));
  await fs.writeFile(new URL(`profile-milestones-zh-${themeName}.svg`, ASSETS), localizeSvgZh(milestonesSvg(themeName)));
  await fs.writeFile(new URL(`profile-topology-${themeName}.svg`, ASSETS), researchTopologySvg(themeName));
  await fs.writeFile(new URL(`profile-topology-zh-${themeName}.svg`, ASSETS), localizeSvgZh(researchTopologySvg(themeName)));
  await fs.writeFile(new URL(`profile-footer-${themeName}.svg`, ASSETS), footerSvg(themeName));
  await fs.writeFile(new URL(`profile-footer-zh-${themeName}.svg`, ASSETS), localizeSvgZh(footerSvg(themeName)));
  const headerSvg = await fs.readFile(new URL(`profile-header-${themeName}.svg`, ASSETS), 'utf8');
  await fs.writeFile(new URL(`profile-header-zh-${themeName}.svg`, ASSETS), localizeSvgZh(headerSvg));
}

let readme = await fs.readFile(README, 'utf8');
readme = replaceMarker(readme, 'current_signal', currentSignalMarkdown());
readme = replaceMarker(readme, 'selected_systems', selectedSystemsMarkdown());
readme = replaceMarker(readme, 'activity_stream', activityStreamMarkdown());
await fs.writeFile(README, readme);
await fs.writeFile(README_ZH, localizeReadmeZh(readme));

await fs.writeFile(
  STATE,
  JSON.stringify({
    version: 2,
    snapshotHash,
    repositoriesChecked: snapshotRows.length,
    generatedAt: new Date().toISOString()
  }, null, 2) + '\n'
);

console.log(JSON.stringify({
  changed: true,
  snapshotHash,
  sourceRepos: totals.repos,
  selectedRepos: selectedRepos.map(repo => repo.name),
  stars: totals.stars,
  forks: totals.forks,
  active30: totals.active30,
  contributions365: Number(contributionCalendar.totalContributions || 0),
  contributionActiveDays,
  contributionLongestStreak,
  releases: recentReleases.map(release => [release.repo, release.tag]),
  languages,
  researchSignals: researchSignals.map(signal => ({
    topic: signal.slug,
    repos: signal.repoCount,
    score: Number(signal.score.toFixed(2))
  }))
}, null, 2));
