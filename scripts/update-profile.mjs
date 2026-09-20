import fs from 'node:fs/promises';
import crypto from 'node:crypto';

const ROOT = new URL('../', import.meta.url);
const README = new URL('../README.md', import.meta.url);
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
  await fs.writeFile(new URL(`profile-metrics-${themeName}.svg`, ASSETS), metricsSvg(themeName));
  await fs.writeFile(new URL(`profile-contrib-${themeName}.svg`, ASSETS), contributionRhythmSvg(themeName));
}

let readme = await fs.readFile(README, 'utf8');
readme = replaceMarker(readme, 'current_signal', currentSignalMarkdown());
readme = replaceMarker(readme, 'selected_systems', selectedSystemsMarkdown());
readme = replaceMarker(readme, 'activity_stream', activityStreamMarkdown());
await fs.writeFile(README, readme);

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
