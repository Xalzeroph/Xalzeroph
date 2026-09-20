import fs from 'node:fs';
import path from 'node:path';

const root = new URL('../', import.meta.url);
const read = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const exists = (file) => fs.existsSync(new URL('../' + file, import.meta.url));

const failures = [];
const fail = (message) => failures.push(message);

const readme = read('README.md');
const readmeZh = read('README.zh-CN.md');
const workflow = read('.github/workflows/update-profile.yml');
const state = JSON.parse(read('.profile-state.json'));

const markerNames = ['current_signal', 'selected_systems', 'activity_stream'];
for (const [locale, document] of [['en', readme], ['zh', readmeZh]]) {
  for (const name of markerNames) {
    const start = '<!-- ' + name + ' starts -->';
    const end = '<!-- ' + name + ' ends -->';
    const startCount = document.split(start).length - 1;
    const endCount = document.split(end).length - 1;
    if (startCount !== 1 || endCount !== 1) {
      fail(locale + ' marker pair must occur exactly once: ' + name);
      continue;
    }
    if (document.indexOf(start) >= document.indexOf(end)) {
      fail(locale + ' marker order invalid: ' + name);
    }
  }
}

const expectedAssets = [
  'assets/profile-header-light.svg',
  'assets/profile-header-dark.svg',
  'assets/profile-ticker-light.svg',
  'assets/profile-ticker-dark.svg',
  'assets/profile-research-light.svg',
  'assets/profile-research-dark.svg',
  'assets/profile-capabilities-light.svg',
  'assets/profile-capabilities-dark.svg',
  'assets/profile-metrics-light.svg',
  'assets/profile-metrics-dark.svg',
  'assets/profile-contrib-light.svg',
  'assets/profile-contrib-dark.svg',
  'assets/profile-terrain-light.svg',
  'assets/profile-terrain-dark.svg',
  'assets/profile-stars-light.svg',
  'assets/profile-stars-dark.svg',
  'assets/profile-milestones-light.svg',
  'assets/profile-milestones-dark.svg',
  'assets/profile-topology-light.svg',
  'assets/profile-topology-dark.svg',
  'assets/profile-footer-light.svg',
  'assets/profile-footer-dark.svg'
];
expectedAssets.push(...expectedAssets.map(asset =>
  asset.replace(/-(light|dark)\.svg$/, '-zh-$1.svg')
));

const compactRailAssets = new Set([
  'assets/profile-ticker-light.svg',
  'assets/profile-ticker-dark.svg',
  'assets/profile-footer-light.svg',
  'assets/profile-footer-dark.svg'
]);
for (const asset of [...compactRailAssets]) {
  compactRailAssets.add(asset.replace(/-(light|dark)\.svg$/, '-zh-$1.svg'));
}

for (const asset of expectedAssets) {
  if (!exists(asset)) {
    fail('missing profile asset: ' + asset);
    continue;
  }

  const content = read(asset);
  if (!content.includes('<svg') || !content.includes('</svg>')) {
    fail('invalid SVG envelope: ' + asset);
  }

  const viewBox = content.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox) {
    fail('missing canonical SVG viewBox: ' + asset);
    continue;
  }

  const width = Number(viewBox[1]);
  const height = Number(viewBox[2]);
  if (width !== 1200) fail('SVG width must remain 1200: ' + asset);
  if (compactRailAssets.has(asset)) {
    if (height < 60 || height > 140) {
      fail('compact rail height outside bounds: ' + asset + ' (' + height + ')');
    }
  } else if (height < 180 || height > 900) {
    fail('SVG height outside editorial bounds: ' + asset + ' (' + height + ')');
  }
}

for (const theme of ['light', 'dark']) {
  const research = read('assets/profile-research-' + theme + '.svg');
  if (!research.includes('Repository × research signal matrix')) {
    fail('research matrix title missing in ' + theme + ' asset');
  }
  if (!research.includes('NO MANUAL DOMAIN LIST')) {
    fail('research matrix provenance note missing in ' + theme + ' asset');
  }

  const metrics = read('assets/profile-metrics-' + theme + '.svg');
  if (!metrics.includes('LANGUAGE MIX / CODE BYTES')) {
    fail('code-byte language mix missing in ' + theme + ' metrics asset');
  }

  const contribution = read('assets/profile-contrib-' + theme + '.svg');
  if (!contribution.includes('CONTRIBUTION RHYTHM / 03')) {
    fail('contribution rhythm title missing in ' + theme + ' asset');
  }

  const capability = read('assets/profile-capabilities-' + theme + '.svg');
  if (!capability.includes('CAPABILITY INDEX / 04')) {
    fail('capability index title missing in ' + theme + ' asset');
  }

  const terrain = read('assets/profile-terrain-' + theme + '.svg');
  if (!terrain.includes('CONTRIBUTION TERRAIN / 05')) {
    fail('contribution terrain title missing in ' + theme + ' asset');
  }

  const stars = read('assets/profile-stars-' + theme + '.svg');
  if (!stars.includes('STAR MOMENTUM / 06')) {
    fail('star momentum title missing in ' + theme + ' asset');
  }

  const milestones = read('assets/profile-milestones-' + theme + '.svg');
  if (!milestones.includes('OBJECTIVE MILESTONES / 07')) {
    fail('milestones title missing in ' + theme + ' asset');
  }

  const topology = read('assets/profile-topology-' + theme + '.svg');
  if (!topology.includes('RESEARCH TOPOLOGY / 08')) {
    fail('research topology title missing in ' + theme + ' asset');
  }
}

const localImageSources = [readme, readmeZh]
  .flatMap(document => [...document.matchAll(/<(?:img|source)[^>]+(?:src|srcset)="([^"]+)"/g)])
  .map(match => match[1]);

for (const source of localImageSources) {
  if (!source.startsWith('./assets/')) {
    fail('README image source must be repository-local: ' + source);
    continue;
  }

  const file = source.replace(/^\.\//, '');
  if (!exists(file)) {
    fail('README references a missing local asset: ' + file);
  }
}

const forbiddenExternalWidgets = [
  'github-readme-stats',
  'github-profile-trophy',
  'readme-typing-svg',
  'streak-stats',
  'visitor-badge',
  'komarev.com',
  'shields.io'
];

for (const token of forbiddenExternalWidgets) {
  if ([readme, readmeZh].some(document => document.toLowerCase().includes(token))) {
    fail('third-party profile widget returned: ' + token);
  }
}

const currentSignalMatch = readme.match(
  /<!-- current_signal starts -->([\s\S]*?)<!-- current_signal ends -->/
);
if (currentSignalMatch) {
  const links = [...currentSignalMatch[1].matchAll(/<a\b/g)].length;
  if (links > 3) fail('Current Signal must contain at most 3 repositories');
}

const selectedMatch = readme.match(
  /<!-- selected_systems starts -->([\s\S]*?)<!-- selected_systems ends -->/
);
if (selectedMatch) {
  const cards = [...selectedMatch[1].matchAll(/<td\b/g)].length;
  if (cards < 1 || cards > 6) {
    fail('Selected Systems must contain between 1 and 6 cards');
  }
  if (selectedMatch[1].includes('Public source repository.')) {
    fail('Selected Systems contains placeholder prose');
  }
}

if (!/^[a-f0-9]{64}$/.test(String(state.snapshotHash || ''))) {
  fail('.profile-state.json snapshotHash must be SHA-256');
}
if (!Number.isInteger(state.repositoriesChecked) || state.repositoriesChecked < 0) {
  fail('.profile-state.json repositoriesChecked is invalid');
}

if (!workflow.includes('schedule:') || !workflow.includes('cron: "17 * * * *"')) {
  fail('hourly hash-based schedule is missing');
}
if (workflow.includes('repository_dispatch:')) {
  fail('event-driven repository_dispatch must remain removed');
}
if (exists('vercel.json') || exists('api/github-webhook.js')) {
  fail('external webhook/Vercel artifacts must remain removed');
}

if (!readme.includes('README.zh-CN.md')) fail('English README language switch missing');
if (!readmeZh.includes('./README.md')) fail('Chinese README language switch missing');
if (!readmeZh.includes('## 研究版图')) fail('Chinese README localization missing');
if (!readmeZh.includes('profile-research-zh-light.svg')) fail('Chinese README must use localized SVG assets');
for (const document of [readme, readmeZh]) {
  if (!document.includes('xalzeroph.github.io')) fail('Website link missing');
  if (!document.includes('0009-0000-1782-2981')) fail('ORCID link missing');
  if (!document.includes('X / ZERO / ALEPH')) fail('identity story missing');
}

if (failures.length) {
  console.error('\nProfile integrity failed:\n');
  for (const message of failures) console.error(' - ' + message);
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  assets: expectedAssets.length,
  markers: markerNames.length,
  repositorySnapshot: state.repositoriesChecked,
  thirdPartyWidgets: 0
}, null, 2));
