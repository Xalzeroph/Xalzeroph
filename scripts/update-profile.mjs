import fs from 'node:fs/promises';

const README = new URL('../README.md', import.meta.url);
const username = process.env.PROFILE_USERNAME || 'Xalzeroph';
const token = process.env.GITHUB_TOKEN || '';

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'xalzeroph-profile-readme'
};
if (token) headers.Authorization = `Bearer ${token}`;

const response = await fetch(
  `https://api.github.com/users/${username}/repos?per_page=100&sort=pushed&type=owner`,
  { headers }
);

if (!response.ok) {
  throw new Error(`GitHub API failed: ${response.status} ${await response.text()}`);
}

const repos = await response.json();
const exclude = new Set([username, `${username}.github.io`]);

const recent = repos
  .filter(repo =>
    !repo.private &&
    !repo.fork &&
    !repo.archived &&
    !exclude.has(repo.name)
  )
  .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
  .slice(0, 6);

const lines = recent.length
  ? recent.map(repo => {
      const description = String(repo.description || 'Public repository')
        .replace(/\s+/g, ' ')
        .trim();
      const language = repo.language ? ` · ${repo.language}` : '';
      const date = String(repo.pushed_at || '').slice(0, 10);
      return `- **[${repo.name}](${repo.html_url})** — ${description}<br><sub>${date}${language}</sub>`;
    })
  : ['_No public repository activity found._'];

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
  lines.join('\n') +
  '\n' +
  readme.slice(endIndex);

if (next !== readme) {
  await fs.writeFile(README, next);
  console.log(`Updated Recent work with ${recent.length} repositories.`);
} else {
  console.log('Recent work already current.');
}
