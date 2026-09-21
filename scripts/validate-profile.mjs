import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const exists = (file) => fs.existsSync(new URL('../' + file, import.meta.url));

const failures = [];
const fail = (message) => failures.push(message);

const readme = read('README.md');
const readmeZh = read('README.zh-CN.md');
const readmes = [
  ['en', readme],
  ['zh', readmeZh]
];

const expectedH2 = {
  en: ['Research', 'Systems', 'Observatory', 'Collaboration', 'Activity'],
  zh: ['研究', '系统', '档案观测台', '协作', '活动']
};

for (const [locale, source] of readmes) {
  const headings = [...source.matchAll(/^##\s+(.+)$/gm)].map(match => match[1].trim());
  if (JSON.stringify(headings) !== JSON.stringify(expectedH2[locale])) {
    fail(
      locale + ' top-level information architecture drifted: ' +
      JSON.stringify(headings)
    );
  }
}

const walkMarkdown = dir => {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    if (entry.isDirectory()) results.push(...walkMarkdown(path));
    else if (entry.name.endsWith('.md')) results.push(path);
  }
  return results;
};

for (const [label, source] of [
  ['README.md', readme],
  ['README.zh-CN.md', readmeZh],
  ...walkMarkdown(new URL('../docs/', import.meta.url)).map(url => [
    url.pathname.split('/docs/').pop(),
    fs.readFileSync(url, 'utf8')
  ])
]) {
  if (/^```mermaid\s*$/im.test(source)) {
    fail('Mermaid is prohibited; use repository-local SVG/DOM visuals instead: ' + label);
  }
}
const stripDetails = (source) => source.replace(/<details>[\s\S]*?<\/details>/g, '');
for (const [locale, source] of readmes) {
  const defaultPictures = [...stripDetails(source).matchAll(/<picture>/g)].length;
  if (defaultPictures > 9) fail(locale + ' default visual surface budget exceeded: ' + defaultPictures + ' > 9');
}

for (const [locale, source] of readmes) {
  if (/<kbd\b/i.test(source)) {
    fail(locale + ' README must not use kbd boxes for UI links');
  }
  if (/<summary>[\s\S]*?\?{2,}[\s\S]*?<\/summary>/i.test(source)) {
    fail(locale + ' README contains corrupted summary placeholder text');
  }
  if (/<summary>[\s\S]*?<\/b>\s*\?\s*<sub>/i.test(source)) {
    fail(locale + ' README contains corrupted disclosure separator');
  }
}

for (const [locale, source] of readmes) {
  const htmlAnchors = [...source.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)];
  for (const match of htmlAnchors) {
    if (!match[1].includes('./assets/links/')) {
      fail(locale + ' README contains an unwrapped HTML hyperlink');
      break;
    }
  }
}

for (const [locale, source] of readmes) {
  if (source.includes('</b> ? <sub>')) {
    fail(locale + ' kinetic disclosure contains placeholder punctuation');
  }
  if (locale === 'zh' && source.includes('????')) {
    fail('Chinese README contains corrupted placeholder text');
  }
}

if (!readme.includes('<summary><b>Animated terminal</b> · <sub>live GitHub-native status</sub></summary>')) {
  fail('English animated terminal disclosure label drifted');
}
if (!readme.includes('<summary><b>Animated activity</b> · <sub>work and release streams</sub></summary>')) {
  fail('English animated activity disclosure label drifted');
}
if (!readmeZh.includes('<summary><b>动态终端</b> · <sub>GitHub 原生实时状态</sub></summary>')) {
  fail('Chinese animated terminal disclosure label drifted');
}
if (!readmeZh.includes('<summary><b>动态活动</b> · <sub>工作与发布流</sub></summary>')) {
  fail('Chinese animated activity disclosure label drifted');
}

if (!readme.includes('<sub>SOCIAL &nbsp;·&nbsp;')) fail('English secondary social rail missing');
if (!readmeZh.includes('<sub>社交 &nbsp;·&nbsp;')) fail('Chinese secondary social rail missing');
if (!readme.includes('<sub>NOW</sub> &nbsp;·&nbsp; <sub>BUILDING</sub>')) fail('English live NOW signal missing');
if (!readme.includes('<sub>SHIPPING</sub>')) fail('English shipping signal missing');
if (!readme.includes('<sub>CONTRIBUTING</sub>')) fail('English contributing signal missing');
if (!readmeZh.includes('<sub>NOW / 当前</sub> &nbsp;·&nbsp; <sub>构建</sub>')) fail('Chinese live NOW signal missing');
if (!readmeZh.includes('<sub>发布</sub>')) fail('Chinese shipping signal missing');
if (!readmeZh.includes('<sub>协作</sub>')) fail('Chinese contributing signal missing');

if (!readme.includes('<summary><b>All public source repositories</b> · <sub>automatic fact index</sub></summary>')) {
  fail('English automatic repository catalog disclosure missing');
}
if (!readmeZh.includes('<summary><b>全部公开源码仓库</b> · <sub>自动事实索引</sub></summary>')) {
  fail('Chinese automatic repository catalog disclosure missing');
}

const linkAssetDir = new URL('../assets/links/', import.meta.url);
if (!fs.existsSync(linkAssetDir)) fail('generated link-pill asset directory is missing');
const linkAssets = fs.existsSync(linkAssetDir)
  ? fs.readdirSync(linkAssetDir).filter(name => name.endsWith('.svg'))
  : [];
if (linkAssets.length < 8) fail('generated link-pill asset set is unexpectedly small');
for (const name of linkAssets) {
  const source = fs.readFileSync(new URL(name, linkAssetDir), 'utf8');
  if (!source.includes('rx="13.5"')) {
    fail('link pill lacks capsule geometry: ' + name);
  }
  if (!source.includes('height="28"')) {
    fail('link pill height contract drifted: ' + name);
  }
}

for (const name of linkAssets) {
  if (!/-[a-f0-9]{8}\.svg$/.test(name)) {
    fail('link pill filename must end in a stable 8-char identity hash: ' + name);
  }
  if (/-\d+\.svg$/.test(name)) {
    fail('link pill must not use order-dependent numeric collision suffixes: ' + name);
  }
}

if (linkAssets.length > 96) {
  fail('generated link-pill asset count exceeds budget: ' + linkAssets.length + ' > 96');
}

let linkAssetBytes = 0;
for (const name of linkAssets) {
  const fileUrl = new URL(name, linkAssetDir);
  const stat = fs.statSync(fileUrl);
  linkAssetBytes += stat.size;
  if (stat.size > 4096) {
    fail('link pill file exceeds 4 KiB budget: ' + name + ' (' + stat.size + ' bytes)');
  }

  const source = fs.readFileSync(fileUrl, 'utf8');
  const width = Number(source.match(/width="(\d+(?:\.\d+)?)" height="28"/)?.[1] || 0);
  if (!width || width < 48 || width > 360) {
    fail('link pill width outside budget: ' + name + ' (' + width + ')');
  }
}

if (linkAssetBytes > 196608) {
  fail('combined link-pill payload exceeds 192 KiB budget: ' + linkAssetBytes + ' bytes');
}

for (const [locale, source] of readmes) {
  const pillRefs = [...source.matchAll(/<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="28"><\/a>/g)];
  if (pillRefs.length < 8) {
    fail(locale + ' README does not expose enough generated link pills');
  }
  for (const match of pillRefs) {
    if (!linkAssets.includes(match[1])) {
      fail(locale + ' README references missing link pill asset: ' + match[1]);
    }
  }
}

const workflow = read('.github/workflows/update-profile.yml');
const state = JSON.parse(read('.profile-state.json'));
if (!exists('profile-data.json')) fail('canonical profile-data.json is missing');
const data = exists('profile-data.json') ? JSON.parse(read('profile-data.json')) : {};

if (Number(data.schemaVersion || 0) !== 2) {
  fail('canonical profile-data.json schemaVersion must be 2');
}

const canonicalNow = data.now || {};
for (const [lane, item] of Object.entries({
  building: canonicalNow.building,
  shipping: canonicalNow.shipping,
  contributing: canonicalNow.contributing
})) {
  if (item == null) continue;
  if (!item || typeof item !== 'object') {
    fail('canonical now.' + lane + ' must be an object or null');
    continue;
  }
  if (!String(item.repository || '').trim()) {
    fail('canonical now.' + lane + '.repository is required');
  }
  if (!/^https:\/\/github\.com\//.test(String(item.url || ''))) {
    fail('canonical now.' + lane + '.url must be a GitHub URL');
  }
}
if (canonicalNow.building && !String(canonicalNow.building.pushedAt || '')) {
  fail('canonical now.building.pushedAt is required');
}
if (canonicalNow.shipping && !String(canonicalNow.shipping.publishedAt || '')) {
  fail('canonical now.shipping.publishedAt is required');
}
if (canonicalNow.contributing) {
  if (!Number(canonicalNow.contributing.number || 0)) {
    fail('canonical now.contributing.number is required');
  }
  if (!String(canonicalNow.contributing.occurredAt || '')) {
    fail('canonical now.contributing.occurredAt is required');
  }
}

const currentSignalBlock = (source) =>
  source.match(/<!-- current_signal starts -->([\s\S]*?)<!-- current_signal ends -->/)?.[1] || '';

for (const [locale, source] of readmes) {
  const block = currentSignalBlock(source);
  for (const [lane, item] of Object.entries({
    building: canonicalNow.building,
    shipping: canonicalNow.shipping,
    contributing: canonicalNow.contributing
  })) {
    if (item?.url && !block.includes('href="' + item.url + '"')) {
      fail(locale + ' Current Signal does not reference canonical now.' + lane + '.url');
    }
  }
}


for (const [locale, source] of readmes) {
  const catalogMatch = source.match(
    /<!-- repository_catalog starts -->([\s\S]*?)<!-- repository_catalog ends -->/
  );
  const links = catalogMatch ? [...catalogMatch[1].matchAll(/<a\s+href=/g)].length : 0;
  const expected = Array.isArray(data.repositories?.source) ? data.repositories.source.length : 0;
  if (links !== expected) {
    fail(locale + ' repository catalog count does not match canonical source repositories');
  }
}


const markerNames = [
  'profile_identity',
  'publication_stream',
  'current_signal',
  'profile_index',
  'selected_systems',
  'repository_catalog',
  'collaboration_stream',
  'activity_stream',
  'profile_pipeline'
];

const generatedMarkerBlock = (source, name) =>
  source.match(
    new RegExp(
      '<!-- ' + name + ' starts -->([\\s\\S]*?)<!-- ' + name + ' ends -->'
    )
  )?.[1] || '';

const isGitHubActionsBadgeSource = value =>
  /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/workflows\/[^/]+\.ya?ml\/badge\.svg\?branch=main$/.test(
    String(value || '')
  );

const isGitHubActionsBadgeAnchorBody = value =>
  /<img\b[^>]*\bsrc="https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/workflows\/[^"]+\.ya?ml\/badge\.svg\?branch=main"[^>]*>/i.test(
    String(value || '')
  );

for (const [locale, source] of readmes) {
  const nowBlock = currentSignalBlock(source);
  if (/\d{4}-\d{2}-\d{2}/.test(nowBlock)) {
    fail(locale + ' NOW must point to current entities without repeating chronology');
  }
  if (/★|\bforks?\b|\bPython\b|\bRust\b|\bTypeScript\b/.test(nowBlock)) {
    fail(locale + ' NOW must not repeat Systems facts');
  }

  const selected = generatedMarkerBlock(source, 'selected_systems');
  if (/<sub\b|★|\bforks?\b/i.test(selected)) {
    fail(locale + ' Selected Systems cards must own identity/description only');
  }

  const catalog = generatedMarkerBlock(source, 'repository_catalog');
  if (/<sub\b|★|\bforks?\b|\d{4}-\d{2}-\d{2}/i.test(catalog)) {
    fail(locale + ' repository catalog must remain a link-only evidence index');
  }

  const activity = generatedMarkerBlock(source, 'activity_stream');
  if (canonicalNow.building?.url && activity.includes(canonicalNow.building.url)) {
    fail(locale + ' Activity evidence repeats canonical NOW building item');
  }
  if (canonicalNow.shipping?.url && activity.includes(canonicalNow.shipping.url)) {
    fail(locale + ' Activity evidence repeats canonical NOW shipping item');
  }
  if (/★|\bforks?\b/i.test(activity)) {
    fail(locale + ' Activity evidence must not repeat Systems metrics');
  }

  const collaboration = generatedMarkerBlock(source, 'collaboration_stream');
  if (canonicalNow.contributing?.url && collaboration.includes(canonicalNow.contributing.url)) {
    fail(locale + ' Collaboration evidence repeats canonical NOW contributing item');
  }
}

for (const [locale, source] of readmes) {
  for (const name of markerNames) {
    const block = generatedMarkerBlock(source, name);
    const anchors = [...block.matchAll(/<a\s+href="[^"]+">([\s\S]*?)<\/a>/g)];
    for (const match of anchors) {
      if (
        !match[1].includes('./assets/links/') &&
        !isGitHubActionsBadgeAnchorBody(match[1])
      ) {
        fail(
          locale +
          ' generated marker link is neither a local SVG pill nor an official GitHub Actions badge: ' +
          name
        );
      }
    }
  }
}
for (const [locale, source] of readmes) {
  for (const name of markerNames) {
    const start = '<!-- ' + name + ' starts -->';
    const end = '<!-- ' + name + ' ends -->';
    const startCount = source.split(start).length - 1;
    const endCount = source.split(end).length - 1;
    if (startCount !== 1 || endCount !== 1) {
      fail(locale + ' marker pair must occur exactly once: ' + name);
      continue;
    }
    if (source.indexOf(start) >= source.indexOf(end)) {
      fail(locale + ' marker order invalid: ' + name);
    }
  }
}

for (const [locale, source] of readmes) {
  const pipeline = generatedMarkerBlock(source, 'profile_pipeline');

  for (const workflowName of [
    'update-profile.yml',
    'site-integrity.yml',
    'visual-audit.yml',
    'sync-profile-live.yml'
  ]) {
    if (!pipeline.includes('/actions/workflows/' + workflowName + '/badge.svg?branch=main')) {
      fail(locale + ' Profile Pipeline missing GitHub Actions badge: ' + workflowName);
    }
  }

  if (!pipeline.includes('> [!NOTE]')) {
    fail(locale + ' Profile Pipeline must retain GitHub-native NOTE provenance');
  }

  const actionLinks = [...pipeline.matchAll(/href="https:\/\/github\.com\/[^"]+\/actions"/g)].length;
  if (actionLinks < 2) {
    fail(locale + ' Profile Pipeline must expose Profile and Site Actions navigation');
  }
}

const generatedStems = [
  'ticker',
  'research',
  'systems',
  'capabilities',
  'metrics',
  'contrib',
  'terrain',
  'trajectory',
  'observatory',
  'stars',
  'milestones',
  'topology',
  'footprint',
  'console',
  'activity',
  'name',
  'publications',
  'navigation',
  'footer'
];

const expectedAssets = [
  'assets/profile-header-light.svg',
  'assets/profile-header-dark.svg',
  'assets/profile-header-zh-light.svg',
  'assets/profile-header-zh-dark.svg'
];

for (const theme of ['light', 'dark']) {
  for (const stem of generatedStems) {
    expectedAssets.push('assets/profile-' + stem + '-' + theme + '.svg');
    expectedAssets.push('assets/profile-' + stem + '-zh-' + theme + '.svg');
  }
}

const compactRailAssets = new Set([
  'assets/profile-ticker-light.svg',
  'assets/profile-ticker-dark.svg',
  'assets/profile-ticker-zh-light.svg',
  'assets/profile-ticker-zh-dark.svg',
  'assets/profile-footer-light.svg',
  'assets/profile-footer-dark.svg',
  'assets/profile-footer-zh-light.svg',
  'assets/profile-footer-zh-dark.svg'
]);

const animationCeilings = new Map([
  ['header', 72],
  ['research', 42],
  ['systems', 56],
  ['capabilities', 42],
  ['contrib', 72],
  ['terrain', 48],
  ['trajectory', 36],
  ['observatory', 48],
  ['stars', 42],
  ['milestones', 56],
  ['topology', 110],
  ['footprint', 48],
  ['console', 42],
  ['activity', 56],
  ['name', 60],
  ['publications', 60],
  ['navigation', 48],
  ['ticker', 24],
  ['footer', 32]
]);

const animationFloors = new Map([
  ['header', 14],
  ['research', 4],
  ['systems', 10],
  ['capabilities', 6],
  ['contrib', 4],
  ['terrain', 8],
  ['trajectory', 5],
  ['observatory', 10],
  ['stars', 7],
  ['milestones', 10],
  ['topology', 12],
  ['footprint', 8],
  ['console', 7],
  ['activity', 10],
  ['name', 16],
  ['publications', 8],
  ['navigation', 8],
  ['ticker', 3],
  ['footer', 8]
]);

for (const asset of expectedAssets) {
  if (!exists(asset)) {
    fail('missing profile asset: ' + asset);
    continue;
  }

  const source = read(asset);
  if (!source.includes('<svg') || !source.includes('</svg>')) {
    fail('invalid SVG envelope: ' + asset);
  }

  const fontSizes = [...source.matchAll(/font-size="([0-9.]+)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  const tooSmall = fontSizes.filter(size => size < 8.5);
  if (tooSmall.length) {
    fail(
      'primary SVG typography floor violated in ' +
      asset +
      ': ' +
      Math.min(...tooSmall) +
      'px < 8.5px'
    );
  }

  if (!source.includes('preserveAspectRatio="xMidYMid meet"')) fail('SVG must preserve centered aspect ratio: ' + asset);
  if (!source.includes('shape-rendering="geometricPrecision"')) fail('SVG must request geometric precision: ' + asset);
  if (!source.includes('text-rendering="geometricPrecision"')) fail('SVG must request text precision: ' + asset);

  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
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

  const stemMatch = asset.match(/profile-([a-z-]+?)(?:-zh)?-(?:light|dark)\.svg$/);
  const stem = stemMatch?.[1] || '';
  const floor = animationFloors.get(stem);
  if (floor) {
    const animationCount =
      [...source.matchAll(/<animate\b/g)].length +
      [...source.matchAll(/<animateTransform\b/g)].length +
      [...source.matchAll(/<animateMotion\b/g)].length;
    if (animationCount < floor) {
      fail('kinetic motion floor not met for ' + asset + ': ' + animationCount + ' < ' + floor);
    }
    const ceiling = animationCeilings.get(stem);
    if (ceiling && animationCount > ceiling) {
      fail('kinetic motion ceiling exceeded for ' + asset + ': ' + animationCount + ' > ' + ceiling);
    }
  }
}

const primaryVisualGrammar = {
  capability: read('assets/profile-capabilities-light.svg'),
  collaboration: read('assets/profile-footprint-light.svg'),
  activity: read('assets/profile-activity-light.svg'),
  console: read('assets/profile-console-light.svg'),
  observatory: read('assets/profile-observatory-light.svg'),
  ticker: read('assets/profile-ticker-light.svg'),
  systems: read('assets/profile-systems-light.svg')
};

if (
  !primaryVisualGrammar.capability.includes('CAPABILITY SPECTRUM / 04') ||
  !primaryVisualGrammar.capability.includes('Radial length encodes') ||
  !primaryVisualGrammar.capability.includes('type="rotate"') ||
  !primaryVisualGrammar.capability.includes('<circle') ||
  !primaryVisualGrammar.capability.includes('<line')
) {
  fail('Capability Spectrum must retain its polar/radial visual grammar');
}
if (primaryVisualGrammar.capability.includes('RESEARCH / SIGNALS')) {
  fail('Capability Spectrum must not re-own Research topics');
}

if (
  !primaryVisualGrammar.collaboration.includes('COLLABORATION FLOW / 09') ||
  !/d="M [^"]+ C [^"]+"/.test(primaryVisualGrammar.collaboration) ||
  !primaryVisualGrammar.collaboration.includes('stroke-dashoffset')
) {
  fail('Collaboration must retain animated Bezier/ribbon-flow grammar');
}

if (
  !primaryVisualGrammar.activity.includes('HISTORICAL WORK') ||
  !primaryVisualGrammar.activity.includes('HISTORICAL RELEASES') ||
  !primaryVisualGrammar.activity.includes('<animateMotion')
) {
  fail('Activity must retain dual-lane historical timeline grammar');
}

if (
  !primaryVisualGrammar.console.includes('AUTHORITY CONSOLE / 10') ||
  !primaryVisualGrammar.console.includes('<clipPath') ||
  !primaryVisualGrammar.console.includes('GitHub REST / GraphQL')
) {
  fail('Authority Console must retain terminal/clip-reveal provenance grammar');
}
if (/repos=|stars=|contributions=|activeDays=/.test(primaryVisualGrammar.console)) {
  fail('Authority Console must not become a duplicate metrics surface');
}

if (!primaryVisualGrammar.observatory.includes('Longitudinal signals only')) {
  fail('Observatory must explicitly remain longitudinal-only');
}
for (const forbidden of [
  'SOURCE REPOS',
  'COLLAB PRS',
  'RELEASES',
  'TOTAL FORKS',
  'LANGUAGE MIX'
]) {
  if (primaryVisualGrammar.observatory.includes(forbidden)) {
    fail('Observatory re-acquired cross-module fact: ' + forbidden);
  }
}

for (const forbidden of [
  'BUILDING',
  'SHIPPING',
  'CONTRIBUTING',
  'SOURCE REPOS',
  'STARS',
  'ACTIVE DAYS'
]) {
  if (primaryVisualGrammar.ticker.includes(forbidden)) {
    fail('Identity ticker must remain brand-only and not repeat live facts: ' + forbidden);
  }
}

if (/★|\bFORKS?\b/.test(primaryVisualGrammar.systems)) {
  fail('System Constellation must not encode repository metrics');
}

const dominantMotionSignatures = [
  ['capability radar sweep', primaryVisualGrammar.capability.includes('type="rotate"')],
  ['collaboration ribbon flow', primaryVisualGrammar.collaboration.includes('stroke-dashoffset')],
  ['activity path tracer', primaryVisualGrammar.activity.includes('<animateMotion')],
  ['console clip reveal', primaryVisualGrammar.console.includes('<clipPath')],
  ['observatory longitudinal tracer', primaryVisualGrammar.observatory.includes('<animateMotion')]
];
for (const [label, present] of dominantMotionSignatures) {
  if (!present) fail('missing dominant motion vocabulary: ' + label);
}

const forbiddenChineseUiFragments = [
  'CAPABILITY SPECTRUM / 04',
  'Aggregate language composition',
  'Radial length encodes relative repository-language bytes.',
  'OBSERVATORY / 12',
  'Longitudinal signals only',
  'Contribution history, period comparison, and tracked Star momentum.',
  'CONTRIBUTION RIDGE / 53 WEEKS',
  'CURRENT / 365 DAYS',
  'CURRENT ↔ PREVIOUS',
  'COLLABORATION FLOW / 09',
  'External open-source contribution flow',
  'Ribbon width encodes total public contribution evidence.',
  'Selected systems as identities',
  'Geometry encodes selection and relation only',
  'Historical work and release chronology',
  'Current NOW items are intentionally excluded',
  'HISTORICAL WORK',
  'HISTORICAL RELEASES',
  'AUTHORITY CONSOLE / 10',
  'How the profile knows what it knows',
  '$ AUTHORITY',
  '$ CANONICAL',
  '$ SURFACES',
  'GitHub REST / GraphQL',
  'IDENTITY SIGNAL',
  'Derived from public repository topics',
  'LARGER / DARKER DOT',
  'PUBLIC SOURCE REPOS',
  'TOTAL STARS',
  'TOTAL FORKS',
  'RECENTLY PUSHED',
  'Public GitHub activity over the last year',
  '>CONTRIBUTIONS<',
  '>LONGEST STREAK<',
  'GENERATED FROM GITHUB CONTRIBUTION CALENDAR',
  'stargazer event',
  'NO HISTORY YET',
  'CONTRIBUTIONS / 365D',
  'ACTIVE DAYS / 365D',
  'OPEN-SOURCE FOOTPRINT / 09',
  'Public repositories contributed to in the last 365 days',
  'CONTRIBUTED REPOS',
  'CONTRIBUTION MIX',
  'PUBLIC COLLABORATION',
  'No public collaboration history in this window.',
  'LIVE CONSOLE / 10',
  'Live profile state from GitHub-native data',
  '$ SOURCE',
  '$ SIGNAL',
  '$ RHYTHM',
  '$ ROUTE',
  'PUBLIC 贡献数 ONLY',
  'External repositories contributed to',
  'ACTIVITY TRAJECTORY / 11',
  'Current 365 days vs previous 365 days',
  'PEAK DAY',
  'CURRENT · ',
  'PREVIOUS · ',
  'DESCRIPTIVE COMPARISON · NOT A PRODUCTIVITY SCORE',
  'PROFILE OBSERVATORY / 12',
  'One surface, multiple live signals',
  'CONTRIBUTION / 53 WEEKS',
  'SNAPSHOT',
  'COLLAB PRS / 365D',
  'DETAIL VIEWS REMAIN AVAILABLE BELOW',
  '>CURRENT<',
  '>PREVIOUS<',
  '>STAR MOMENTUM<',
  'TRACKED SNAPSHOTS',
  'CURRENT STARS',
  'UNKNOWN → MODEL → SYSTEM → EVIDENCE',
  'LIVE RESEARCH SIGNALS',
  'GEOMETRY DERIVED FROM LIVE RESEARCH SIGNALS',
  'PROFILE / 00 · LIVE',
  'SYSTEM CONSTELLATION / 13',
  'Selected systems in live orbit',
  'Node scale and metadata follow the current selected-repository model.',
  'ACTIVITY FLOW / 14',
  'Work and release streams in motion',
  'WORK STREAM',
  'RELEASE STREAM',
  'IDENTITY GEOMETRY / 15',
  'Unknown → zero → aleph → infinity',
  'ALEPH / ORDERED SUBSEQUENCE',
  'X · UNKNOWN',
  '∞ · INFINITY',
  'PUBLICATION CONSTELLATION / 16',
  'ORCID works in research orbit',
  'Nodes, dates, and titles are generated from public ORCID works.',
  'ORCID constellation dormant · no public works yet',
  'Questions become models. Models become code.',
  'Reality tests both.',
  'LIVE CONTEXT',
  'QUESTION → MODEL → CODE → REALITY',
  'UNKNOWN · ZERO · INFINITY',
  'unknown / x',
  '>aleph<',
  'READING ORBIT / 17',
  'Generated from the current README section structure',
  'SECTION COUNT',
  'BUILDING',
  'SHIPPING',
  'CONTRIBUTING',
  'SOURCE REPOS'
];

const assertChineseUiLocalized = (source, label) => {
  for (const fragment of forbiddenChineseUiFragments) {
    if (source.includes(fragment)) {
      fail(label + ' retains English generated UI fragment: ' + fragment);
    }
  }
  if (/\d+ repos?\b/.test(source)) {
    fail(label + ' retains English repository-count suffix');
  }
};

for (const theme of ['light', 'dark']) {
  for (const stem of generatedStems) {
    assertChineseUiLocalized(
      read('assets/profile-' + stem + '-zh-' + theme + '.svg'),
      'Chinese ' + stem + ' ' + theme + ' asset'
    );
  }
}

for (const theme of ['light', 'dark']) {
  const ticker = read('assets/profile-ticker-' + theme + '.svg');
  const tickerZh = read('assets/profile-ticker-zh-' + theme + '.svg');
  for (const item of [
    canonicalNow.building,
    canonicalNow.shipping,
    canonicalNow.contributing
  ]) {
    if (item?.repository && !ticker.includes(item.repository)) {
      fail('English live workbench ticker missing canonical repository ' + item.repository + ' in ' + theme + ' asset');
    }
    if (item?.repository && !tickerZh.includes(item.repository)) {
      fail('Chinese live workbench ticker missing canonical repository ' + item.repository + ' in ' + theme + ' asset');
    }
  }
  for (const token of ['BUILDING', 'SHIPPING', 'CONTRIBUTING']) {
    if (!ticker.includes(token)) fail('live workbench ticker missing ' + token + ' in ' + theme + ' asset');
  }
  for (const token of ['构建', '发布', '协作', '源码仓库']) {
    if (!tickerZh.includes(token)) fail('Chinese live workbench ticker missing ' + token + ' in ' + theme + ' asset');
  }

  const header = read('assets/profile-header-' + theme + '.svg');
  const headerZh = read('assets/profile-header-zh-' + theme + '.svg');
  const login = String(data.identity?.login || '');
  const name = String(data.identity?.name || '');
  if (login && !header.includes(login)) fail('live profile login missing from ' + theme + ' header');
  if (name && !header.includes(name.toUpperCase())) fail('live profile name missing from ' + theme + ' header');
  if (login && !headerZh.includes(login)) fail('live profile login missing from Chinese ' + theme + ' header');
  if (!headerZh.includes('lang="zh-CN"')) fail('Chinese profile header language metadata missing in ' + theme + ' asset');

  const research = read('assets/profile-research-' + theme + '.svg');
  if (!research.includes('Repository × research signal matrix')) {
    fail('research matrix title missing in ' + theme + ' asset');
  }
  if (!research.includes('NO MANUAL DOMAIN LIST')) {
    fail('research matrix provenance note missing in ' + theme + ' asset');
  }

  const researchZh = read('assets/profile-research-zh-' + theme + '.svg');
  if (!researchZh.includes('仓库 × 研究信号矩阵')) {
    fail('Chinese research matrix title missing in ' + theme + ' asset');
  }
  if (!researchZh.includes('研究关系 / 01')) {
    fail('Chinese research relation label missing in ' + theme + ' asset');
  }
  if (!researchZh.includes('lang="zh-CN"')) {
    fail('Chinese research asset language metadata missing in ' + theme + ' asset');
  }

  const metrics = read('assets/profile-metrics-' + theme + '.svg');
  if (!metrics.includes('LANGUAGE MIX / CODE BYTES')) {
    fail('code-byte language mix missing in ' + theme + ' metrics asset');
  }

  const metricsZh = read('assets/profile-metrics-zh-' + theme + '.svg');
  if (!metricsZh.includes('语言构成 / 代码字节')) {
    fail('Chinese language mix missing in ' + theme + ' metrics asset');
  }

  const contribution = read('assets/profile-contrib-' + theme + '.svg');
  if (!contribution.includes('CONTRIBUTION RHYTHM / 03')) {
    fail('contribution rhythm title missing in ' + theme + ' asset');
  }

  const contributionZh = read('assets/profile-contrib-zh-' + theme + '.svg');
  if (!contributionZh.includes('贡献节奏 / 03')) {
    fail('Chinese contribution rhythm title missing in ' + theme + ' asset');
  }

  for (const [stem, enToken, zhToken] of [
    ['capabilities', 'CAPABILITY INDEX / 04', '能力索引 / 04'],
    ['terrain', 'CONTRIBUTION TERRAIN / 05', '贡献地形 / 05'],
    ['stars', 'STAR MOMENTUM / 06', 'STAR 趋势 / 06'],
    ['milestones', 'OBJECTIVE MILESTONES / 07', '客观里程碑 / 07'],
    ['topology', 'RESEARCH TOPOLOGY / 08', '研究拓扑 / 08'],
    ['footprint', 'OPEN-SOURCE FOOTPRINT / 09', '开源足迹 / 09'],
    ['console', 'LIVE CONSOLE / 10', '实时终端 / 10'],
    ['trajectory', 'ACTIVITY TRAJECTORY / 11', '活动轨迹 / 11'],
    ['observatory', 'PROFILE OBSERVATORY / 12', '档案观测台 / 12'],
    ['systems', 'SYSTEM CONSTELLATION / 13', '系统星座 / 13'],
    ['activity', 'ACTIVITY FLOW / 14', '活动流 / 14'],
    ['name', 'IDENTITY GEOMETRY / 15', '身份几何 / 15'],
    ['publications', 'PUBLICATION CONSTELLATION / 16', '论文星座 / 16'],
    ['navigation', 'READING ORBIT / 17', '阅读轨道 / 17']
  ]) {
    if (!read('assets/profile-' + stem + '-' + theme + '.svg').includes(enToken)) {
      fail(stem + ' title missing in ' + theme + ' asset');
    }
    if (!read('assets/profile-' + stem + '-zh-' + theme + '.svg').includes(zhToken)) {
      fail('Chinese ' + stem + ' title missing in ' + theme + ' asset');
    }
  }
}

if (!readme.includes('<summary><b>Repository details</b>')) fail('English selected-system evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>仓库详情</b>')) fail('Chinese selected-system evidence must use progressive disclosure');
if (!readme.includes('<summary><b>Activity evidence</b>')) fail('English activity evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>活动证据</b>')) fail('Chinese activity evidence must use progressive disclosure');
if (!readme.includes('profile-systems-light.svg')) fail('English README system constellation missing');
if (!readmeZh.includes('profile-systems-zh-light.svg')) fail('Chinese README system constellation missing');
if (!readme.includes('profile-activity-light.svg')) fail('English README activity flow missing');
if (!readmeZh.includes('profile-activity-zh-light.svg')) fail('Chinese README activity flow missing');
if (!readme.includes('profile-name-light.svg')) fail('English README identity geometry missing');
if (!readmeZh.includes('profile-name-zh-light.svg')) fail('Chinese README identity geometry missing');
if (!readme.includes('profile-navigation-light.svg')) fail('English README visual navigation missing');
if (!readmeZh.includes('profile-navigation-zh-light.svg')) fail('Chinese README visual navigation missing');
if (!readme.includes('profile-observatory-light.svg')) fail('English README profile observatory missing');
if (!readmeZh.includes('profile-observatory-zh-light.svg')) fail('Chinese README profile observatory missing');
if (!readme.includes('<summary><b>Deep analytics</b>')) fail('English deep analytics disclosure missing');
if (!readmeZh.includes('<summary><b>深度分析</b>')) fail('Chinese deep analytics disclosure missing');
if (/^##\s+Open-source pulse\s*$/m.test(readme)) fail('redundant English open-source pulse must not remain top-level');
if (/^##\s+开源脉搏\s*$/m.test(readmeZh)) fail('redundant Chinese open-source pulse must not remain top-level');
if (/^##\s+Research topology\s*$/m.test(readme)) fail('redundant English research topology must not remain top-level');
if (/^##\s+研究拓扑\s*$/m.test(readmeZh)) fail('redundant Chinese research topology must not remain top-level');
if (!/^###\s+Research topology\s*$/m.test(readme)) fail('English topology detail view missing');
if (!/^###\s+研究拓扑\s*$/m.test(readmeZh)) fail('Chinese topology detail view missing');
if (!readme.includes('<summary><b>Topology view</b>')) fail('English topology disclosure missing');
if (!readmeZh.includes('<summary><b>拓扑视图</b>')) fail('Chinese topology disclosure missing');

if (!/^###\s+Open-source pulse\s*$/m.test(readme)) fail('English detailed open-source pulse missing');
if (!/^###\s+开源脉搏\s*$/m.test(readmeZh)) fail('Chinese detailed open-source pulse missing');

if (!readme.includes('profile-trajectory-light.svg')) fail('English README activity trajectory missing');
if (!readmeZh.includes('profile-trajectory-zh-light.svg')) fail('Chinese README activity trajectory missing');
for (const theme of ['light', 'dark']) {
  const trajectory = read('assets/profile-trajectory-' + theme + '.svg');
  const trajectoryZh = read('assets/profile-trajectory-zh-' + theme + '.svg');
  if (!trajectory.includes('DESCRIPTIVE COMPARISON · NOT A PRODUCTIVITY SCORE')) {
    fail('trajectory descriptive-comparison note missing in ' + theme + ' asset');
  }
  if (!trajectoryZh.includes('描述性对比 · 不作为生产力评分')) {
    fail('Chinese trajectory descriptive-comparison note missing in ' + theme + ' asset');
  }
}

for (const [locale, source] of readmes) {
  const indexMatch = source.match(
    /<!-- profile_index starts -->([\s\S]*?)<!-- profile_index ends -->/
  );
  const headingCount = [...source.matchAll(/^##\s+.+$/gm)].length;
  const indexLinks = indexMatch ? [...indexMatch[1].matchAll(/<a\s+href="#/g)].length : 0;
  if (indexLinks !== headingCount) {
    fail(locale + ' profile index link count does not match level-two headings');
  }

  const navFile = locale === 'zh'
    ? 'assets/profile-navigation-zh-light.svg'
    : 'assets/profile-navigation-light.svg';
  const navSource = read(navFile);
  const navCount = Number(navSource.match(/data-section-count="(\d+)"/)?.[1] || -1);
  if (navCount !== headingCount) {
    fail(locale + ' visual navigation section count does not match README headings');
  }
}

for (const [locale, source] of readmes) {
  const localImageSources = [...source.matchAll(/<(?:img|source)[^>]+(?:src|srcset)="([^"]+)"/g)]
    .map(match => match[1]);

  for (const imageSource of localImageSources) {
    if (isGitHubActionsBadgeSource(imageSource)) continue;

    if (!imageSource.startsWith('./assets/')) {
      fail(
        locale +
        ' README image source must be repository-local or an official GitHub Actions badge: ' +
        imageSource
      );
      continue;
    }

    const file = imageSource.replace(/^\.\//, '');
    if (!exists(file)) {
      fail(locale + ' README references a missing local asset: ' + file);
    }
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

for (const [locale, source] of readmes) {
  for (const token of forbiddenExternalWidgets) {
    if (source.toLowerCase().includes(token)) {
      fail(locale + ' third-party profile widget returned: ' + token);
    }
  }

  const currentSignalMatch = source.match(
    /<!-- current_signal starts -->([\s\S]*?)<!-- current_signal ends -->/
  );
  if (currentSignalMatch && /<br\s*\/?\s*>/i.test(currentSignalMatch[1])) {
    fail(locale + ' Current Signal must remain a compact single-line rail');
  }
  if (currentSignalMatch) {
    const links = [...currentSignalMatch[1].matchAll(/<a\b/g)].length;
    if (links > 3) fail(locale + ' Current Signal must contain at most 3 repositories');
  }

  const collaborationMatch = source.match(
    /<!-- collaboration_stream starts -->([\s\S]*?)<!-- collaboration_stream ends -->/
  );
  if (collaborationMatch) {
    const hrefs = [...collaborationMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const links = hrefs.length;
    if (links > 8) fail(locale + ' Collaboration evidence must contain at most 8 pull requests');
    if (Number(state.collaborationEvidenceCount || 0) !== links) {
      fail(locale + ' Collaboration evidence link count must match profile state');
    }
    const login = String(data.identity?.login || '');
    for (const href of hrefs) {
      if (!/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+(?:$|[?#])/.test(href)) {
        fail(locale + ' Collaboration evidence must link to a canonical GitHub pull request: ' + href);
      }
      if (login) {
        const ownedPrefix = 'https://github.com/' + login.toLowerCase() + '/';
        if (href.toLowerCase().startsWith(ownedPrefix)) {
          fail(locale + ' Collaboration evidence must exclude personally owned repositories: ' + href);
        }
      }
    }
  }

  const selectedMatch = source.match(
    /<!-- selected_systems starts -->([\s\S]*?)<!-- selected_systems ends -->/
  );
  if (selectedMatch) {
    const cards = [...selectedMatch[1].matchAll(/<td\b/g)].length;
    if (cards < 1 || cards > 6) {
      fail(locale + ' Selected Systems must contain between 1 and 6 cards');
    }
    if (selectedMatch[1].includes('Public source repository.')) {
      fail(locale + ' Selected Systems contains placeholder prose');
    }
  }
}

const chipMarkers = [
  'profile_identity',
  'current_signal',
  'profile_index',
  'selected_systems',
  'repository_catalog',
  'collaboration_stream',
  'activity_stream',
  'publication_stream'
];

const assertGeneratedPillLinks = (source, locale, name) => {
  const start = '<!-- ' + name + ' starts -->';
  const end = '<!-- ' + name + ' ends -->';
  const a = source.indexOf(start);
  const b = source.indexOf(end);
  if (a < 0 || b < a) return;

  const body = source.slice(a + start.length, b);
  for (const match of body.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    if (!match[1].includes('./assets/links/')) {
      fail(locale + ' generated UI link must use a local SVG pill in marker: ' + name);
      break;
    }
  }
};

for (const [locale, source] of readmes) {
  for (const name of chipMarkers) assertGeneratedPillLinks(source, locale, name);
}

const languageRailUsesPills = source => {
  const rail = source.match(/^<p align="right">([^\n]*)<\/p>$/m)?.[1] || '';
  const anchors = [...rail.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)];
  return anchors.length === 2 &&
    anchors.every(match => match[1].includes('./assets/links/'));
};

if (!languageRailUsesPills(readme)) {
  fail('English README language switch must use local SVG pills');
}
if (!languageRailUsesPills(readmeZh)) {
  fail('Chinese README language switch must use local SVG pills');
}

if (!readme.includes('README.zh-CN.md')) fail('English README language switch missing');
if (!readmeZh.includes('./README.md')) fail('Chinese README language switch missing');
for (const [locale, source] of readmes) {
  const identityMatch = source.match(/<!-- profile_identity starts -->([\s\S]*?)<!-- profile_identity ends -->/);
  const identity = identityMatch ? identityMatch[1] : '';
  const liveBio = String(data.identity?.bio || '').trim();
  if (liveBio && identity.includes(liveBio)) {
    fail(locale + ' identity rail must not repeat the Bio already rendered in the Hero');
  }
  const blog = String(data.identity?.blog || '');
  const profileUrl = String(data.identity?.profileUrl || '');
  const orcidUrl = String(data.identity?.orcid?.url || '');
  if (blog && !identity.includes(blog)) fail(locale + ' generated identity block missing live website');
  if (profileUrl && !identity.includes(profileUrl)) fail(locale + ' generated identity block missing GitHub profile');
  if (orcidUrl && !identity.includes(orcidUrl)) fail(locale + ' generated identity block missing ORCID');

  const publicationMatch = source.match(/<!-- publication_stream starts -->([\s\S]*?)<!-- publication_stream ends -->/);
  const publicationBody = publicationMatch ? publicationMatch[1] : '';
  const publicationCount = Array.isArray(data.publications) ? data.publications.length : 0;

  if (/^##\s+/m.test(publicationBody)) {
    fail(locale + ' research outputs must never become a top-level H2 module');
  }
  if (publicationCount === 0 && publicationBody.trim()) {
    fail(locale + ' research outputs must stay dormant when ORCID works are empty');
  }
  if (publicationCount > 0) {
    const expectedHeading = locale === 'zh' ? '### 研究输出' : '### Research outputs';
    const expectedVisual = locale === 'zh'
      ? 'profile-publications-zh-light.svg'
      : 'profile-publications-light.svg';
    if (!publicationBody.includes(expectedHeading)) {
      fail(locale + ' research-output H3 subview missing despite ORCID works');
    }
    if (!publicationBody.includes('<details>')) {
      fail(locale + ' research outputs must stay inside Research progressive disclosure');
    }
    if (!publicationBody.includes(expectedVisual)) {
      fail(locale + ' publication constellation missing despite ORCID works');
    }
  }
}

if (!readme.includes('profile-footprint-light.svg')) fail('English README collaboration flow missing');
if (!readmeZh.includes('profile-footprint-zh-light.svg')) fail('Chinese README collaboration flow missing');
if (!readme.includes('## Activity')) fail('English Activity owner module missing');
if (!readmeZh.includes('## 活动')) fail('Chinese Activity owner module missing');

const ownerSection = (source, heading, nextHeading) => {
  const start = source.indexOf('## ' + heading);
  if (start < 0) return '';
  const end = nextHeading ? source.indexOf('## ' + nextHeading, start + 4) : source.length;
  return source.slice(start, end < 0 ? source.length : end);
};

const systemsEn = ownerSection(readme, 'Systems', 'Observatory');
const systemsZh = ownerSection(readmeZh, '系统', '档案观测台');
const observatoryEn = ownerSection(readme, 'Observatory', 'Collaboration');
const observatoryZh = ownerSection(readmeZh, '档案观测台', '协作');
const activityEn = ownerSection(readme, 'Activity', null);
const activityZh = ownerSection(readmeZh, '活动', null);

for (const [locale, section] of [['en', systemsEn], ['zh', systemsZh]]) {
  if (!section.includes('profile-systems-')) fail(locale + ' Systems primary constellation missing');
  if (!section.includes('profile-metrics-')) fail(locale + ' Systems Portfolio Pulse missing');
  if (!section.includes('profile-capabilities-')) fail(locale + ' Systems Capability Spectrum missing');
  if (!section.includes('repository_catalog')) fail(locale + ' Systems repository evidence catalog missing');
}

for (const [locale, section] of [['en', observatoryEn], ['zh', observatoryZh]]) {
  if (!section.includes('profile-observatory-')) fail(locale + ' Observatory primary visual missing');
  if (section.includes('profile-metrics-')) fail(locale + ' Observatory must not own Portfolio Pulse');
  if (section.includes('profile-footprint-')) fail(locale + ' Observatory must not own collaboration');
  if (section.includes('profile-activity-')) fail(locale + ' Observatory must not own activity chronology');
}

for (const [locale, section] of [['en', activityEn], ['zh', activityZh]]) {
  if (!section.includes('profile-activity-')) fail(locale + ' Activity timeline missing');
  if (!section.includes('profile-console-')) fail(locale + ' Authority Console missing from Activity');
  if (!section.includes('profile_pipeline starts')) fail(locale + ' Profile Pipeline missing from Activity');
}

if (!/^[a-f0-9]{64}$/.test(String(state.snapshotHash || ''))) {
  fail('.profile-state.json snapshotHash must be SHA-256');
}
if (!Number.isInteger(state.repositoriesChecked) || state.repositoriesChecked < 0) {
  fail('.profile-state.json repositoriesChecked is invalid');
}

if (state.version !== 9) fail('.profile-state.json version must be 9');
if (!Number.isInteger(state.externalPullRequests365) || state.externalPullRequests365 < 0) {
  fail('.profile-state.json externalPullRequests365 is invalid');
}
if (!Number.isInteger(state.collaborationEvidenceCount) || state.collaborationEvidenceCount < 0 || state.collaborationEvidenceCount > 8) {
  fail('.profile-state.json collaborationEvidenceCount is invalid');
}
if (
  state.externalPullRequests365 > 0 &&
  state.collaborationEvidenceCount + (canonicalNow.contributing ? 1 : 0) < 1
) {
  fail('public collaboration PRs exist but neither NOW nor collaboration evidence was generated');
}

if (!Array.isArray(state.starHistory) || state.starHistory.length < 1) {
  fail('.profile-state.json starHistory must contain at least one tracked snapshot');
} else {
  for (const [index, item] of state.starHistory.entries()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(item?.date || ''))) {
      fail('.profile-state.json starHistory[' + index + '].date is invalid');
    }
    if (!Number.isFinite(Number(item?.total)) || Number(item.total) < 0) {
      fail('.profile-state.json starHistory[' + index + '].total is invalid');
    }
  }
}

for (const theme of ['light', 'dark']) {
  const stars = read('assets/profile-stars-' + theme + '.svg');
  const starsZh = read('assets/profile-stars-zh-' + theme + '.svg');
  if (!stars.includes('TRACKED SNAPSHOTS:')) {
    fail('tracked star snapshot authority missing in ' + theme + ' star asset');
  }
  if (stars.includes('stargazer event')) {
    fail('legacy inaccessible stargazer-event authority returned in ' + theme + ' star asset');
  }
  if (!starsZh.includes('跟踪快照：') && !starsZh.includes('跟踪快照:')) {
    fail('Chinese tracked star snapshot authority missing in ' + theme + ' star asset');
  }
}

if (!workflow.includes('schedule:') || !workflow.includes('cron: "17 * * * *"')) {
  fail('hourly hash-based schedule is missing');
}
if (!workflow.includes('actions/checkout@v7')) {
  fail('profile workflow must use current actions/checkout@v7 runtime');
}
if (!workflow.includes('actions/setup-node@v7')) {
  fail('profile workflow must use current actions/setup-node@v7 runtime');
}
if (!workflow.includes('node-version: "24"')) {
  fail('profile workflow must use Node 24');
}
if (!workflow.includes('package-manager-cache: false')) {
  fail('profile workflow must explicitly disable unnecessary package-manager cache');
}
if (/actions\/(?:checkout|setup-node)@v4/.test(workflow)) {
  fail('legacy Node-20-based GitHub Actions runtime returned');
}
if (workflow.includes('repository_dispatch:')) {
  fail('event-driven repository_dispatch must remain removed');
}
if (exists('vercel.json') || exists('api/github-webhook.js')) {
  fail('external webhook/Vercel artifacts must remain removed');
}

if (data.schemaVersion !== 2) fail('profile-data.json schemaVersion must be 2');
if (!/^[a-f0-9]{64}$/.test(String(data.snapshotHash || ''))) fail('profile-data.json snapshotHash must be SHA-256');
if (!data.identity?.login) fail('profile-data.json identity.login is missing');
if (!Array.isArray(data.repositories?.source)) fail('profile-data.json repositories.source must be an array');
if (!Array.isArray(data.languages)) fail('profile-data.json languages must be an array');
if (!Array.isArray(data.researchSignals)) fail('profile-data.json researchSignals must be an array');
if (!Array.isArray(data.publications)) fail('profile-data.json publications must be an array');
if (!data.contributions?.current?.summary) fail('profile-data.json current contribution summary missing');
if (!data.contributions?.previous?.summary) fail('profile-data.json previous contribution summary missing');
if (!Array.isArray(data.stars?.history)) fail('profile-data.json stars.history must be an array');

if (!workflow.includes('PROFILE_USERNAME: ${{ github.repository_owner }}')) fail('workflow must derive PROFILE_USERNAME from github.repository_owner');
if (workflow.includes('PROFILE_USERNAME: Xalzeroph')) fail('workflow contains a hard-coded profile username');
if (!workflow.includes('profile-data.json')) fail('workflow does not include canonical profile-data.json in generated-file handling');

for (const [locale, source] of readmes) {
  if (!source.includes('X / ZERO / ALEPH')) fail(locale + ' identity story missing');
}

if (failures.length) {
  console.error('\nProfile integrity failed:\n');
  for (const message of failures) console.error(' - ' + message);
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  readmes: readmes.length,
  assets: expectedAssets.length,
  markersPerReadme: markerNames.length,
  repositorySnapshot: state.repositoriesChecked,
  thirdPartyWidgets: 0
}, null, 2));
