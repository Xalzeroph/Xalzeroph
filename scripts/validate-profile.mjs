import fs from 'node:fs';
import { DETAIL_VISUAL_CONTRACTS as detailVisualContracts, DOMAIN_VISUAL_CONTRACTS as domainVisualContracts, DOMAIN_VISUAL_MANIFEST as domainVisualManifest, MOBILE_ANIMATION_CEILINGS as mobileAnimationCeilings, PROFILE_ART_DIRECTION, PROFILE_MOTION_CHOREOGRAPHY, PROFILE_RENDER_CONTRACT, PROFILE_TRANSITION_POLICY as transitionPolicy } from './profile-visual-contracts.mjs';
import { PROFILE_CONTENT_SURFACE_BUDGET as contentSurfaceBudget, PROFILE_DATA_SCHEMA_VERSION, PROFILE_DISCLOSURE_BY_LOCALE as progressiveDisclosureContract, PROFILE_FIRST_PASS_SURFACE_BUDGET as firstPassSurfaceBudget, PROFILE_DOMAIN_OWNERSHIP as ownership, PROFILE_INTRO_REQUIRED as introRequired, PROFILE_EXPECTED_MOBILE_REFS as expectedMobileRefs, PROFILE_MARKER_ORDER, PROFILE_MOBILE_SURFACE_STEMS as mobileSurfaceStems, PROFILE_NAVIGATION_MARKER, PROFILE_OPTIONAL_DISCLOSURES, PROFILE_STANDARD_GENERATED_STEMS as generatedStems, PROFILE_TONAL_SEPARATOR_STEMS as tonalSeparatorStems, PROFILE_TOP_LEVEL_HEADINGS as expectedTopLevelHeadings, PROFILE_VIEW_CAPACITY as viewCapacity } from './profile-composition-contracts.mjs';
import { logRatio, normalizedEntropy, quantizeUnit } from './profile-scale-contracts.mjs';
import { deriveDomainMotionDNA, stableUnit } from './profile-motion-dna.mjs';
import { discoverSyndicationFeed, parseSyndicationFeed } from './profile-writing-source.mjs';

const read = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const exists = (file) => fs.existsSync(new URL('../' + file, import.meta.url));

const failures = [];
const fail = (message) => failures.push(message);
const writingDiscoveryProbe = discoverSyndicationFeed(
  '<html><head><link rel="alternate" type="application/atom+xml" href="/feed.xml"></head></html>',
  'https://example.com/about'
);
if (writingDiscoveryProbe?.url !== 'https://example.com/feed.xml' ||
    writingDiscoveryProbe?.type !== 'application/atom+xml') {
  fail('writing feed discovery parser failed canonical alternate-link probe');
}

const rssWritingProbe = parseSyndicationFeed(
  '<rss><channel><item><title>Alpha &amp; Beta</title><link>https://example.com/a</link><pubDate>Mon, 21 Sep 2026 10:00:00 GMT</pubDate></item></channel></rss>',
  'https://example.com/feed.xml'
);
const atomWritingProbe = parseSyndicationFeed(
  '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Gamma</title><link rel="alternate" href="/g"/><updated>2026-09-20T08:00:00Z</updated></entry></feed>',
  'https://example.com/feed.xml'
);
if (rssWritingProbe.length !== 1 || rssWritingProbe[0]?.title !== 'Alpha & Beta' ||
    atomWritingProbe.length !== 1 || atomWritingProbe[0]?.url !== 'https://example.com/g') {
  fail('RSS/Atom writing parser failed deterministic fixture probes');
}

if (logRatio(10, 100) <= 0 || logRatio(10, 100) >= 1 ||
    quantizeUnit(0, 4) !== 0 || quantizeUnit(1, 4) !== 4) {
  fail('profile scale contracts are not bounded/deterministic');
}
if (Math.abs(normalizedEntropy([1,1,1,1]) - 1) > 1e-9 || normalizedEntropy([4]) !== 0) {
  fail('profile entropy scale contract drifted');
}
const motionProbeInput = {
  identity: 'contract-probe',
  domain: 'activity',
  signals: { contributionBurstiness: .7, contributionMomentum: .6, activityIntensity: .8 },
  baseDrifts: [[-1,.5],[1,-.5],[-2,1]],
  baseDurations: [100,80,60]
};
const motionProbeA = deriveDomainMotionDNA(motionProbeInput);
const motionProbeB = deriveDomainMotionDNA(motionProbeInput);
if (JSON.stringify(motionProbeA) !== JSON.stringify(motionProbeB) ||
    stableUnit('contract-probe','activity','phase') !== stableUnit('contract-probe','activity','phase')) {
  fail('profile motion DNA must remain stable for identical identity/domain/facts');
}
if (!motionProbeA.composition ||
    !Number.isFinite(motionProbeA.composition.centerX) ||
    !Number.isFinite(motionProbeA.composition.centerY) ||
    ![-1, 1].includes(motionProbeA.composition.rotationDirection)) {
  fail('profile composition DNA must remain bounded, deterministic, and directionally explicit');
}

const expectedDomainSurfaceOwners = Object.freeze({
  research: 'research',
  systems: 'portfolio',
  open: 'open',
  observatory: 'impact',
  activity: 'activity',
  long: 'portfolio'
});
for (const contract of domainVisualContracts) {
  const expectedOwner = expectedDomainSurfaceOwners[contract.domain];
  if (expectedOwner && contract.owner !== expectedOwner) {
    fail('visual surface semantic owner drifted: ' + contract.domain + ' -> ' + String(contract.owner));
  }
}
const expectedDetailSurfaceOwners = Object.freeze({
  capabilities: 'research',
  'research-mosaic': 'research',
  topology: 'research',
  contrib: 'activity',
  contrib3d: 'activity',
  terrain: 'activity',
  trajectory: 'activity',
  metrics: 'impact',
  stars: 'impact',
  milestones: 'impact',
  cadence: 'activity',
  console: 'activity',
  name: 'identity',
  publications: 'research'
});
for (const contract of detailVisualContracts) {
  const expectedOwner = expectedDetailSurfaceOwners[contract.stem];
  if (expectedOwner && contract.owner !== expectedOwner) {
    fail('detail surface semantic owner drifted: ' + contract.stem + ' -> ' + String(contract.owner));
  }
}


const readme = read('README.md');
const readmeZh = read('README.zh-CN.md');
const readmes = [
  ['en', readme],
  ['zh', readmeZh]
];
const nativeWorkflowBadgePattern =
  /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/workflows\/update-profile\.yml\/badge\.svg\?branch=main$/;

const levelTwoHeadings = source =>
  [...source.matchAll(/^##\s+(.+)$/gm)].map(match => match[1].trim());

const sectionBlock = (source, heading) => {
  const headings = [...source.matchAll(/^##\s+(.+)$/gm)];
  const index = headings.findIndex(match => match[1].trim() === heading);
  if (index < 0) return '';
  const start = headings[index].index;
  const end = headings[index + 1]?.index ?? source.length;
  return source.slice(start, end);
};

for (const [locale, source] of readmes) {
  const actual = levelTwoHeadings(source);
  const expected = expectedTopLevelHeadings[locale];
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    fail(locale + ' top-level information domains drifted: ' + JSON.stringify(actual));
  }
  if (/^##\s+(?:Publications|Research outputs|研究输出)\s*$/m.test(source)) {
    fail(locale + ' publications must remain inside the research domain');
  }
}

for (const [locale, source] of readmes) {
  for (const [domain, [heading, required]] of Object.entries(ownership[locale])) {
    const block = sectionBlock(source, heading);
    if (!block) {
      fail(locale + ' missing information domain: ' + heading);
      continue;
    }
    for (const token of required) {
      if (!block.includes(token)) {
        fail(locale + ' ' + domain + ' domain lost owned surface: ' + token);
      }
    }
  }

  const firstHeadingIndex = source.search(/^##\s+/m);
  const introBlock = firstHeadingIndex >= 0 ? source.slice(0, firstHeadingIndex) : source;
  for (const token of introRequired[locale] || []) {
    if (!introBlock.includes(token)) fail(locale + ' intro lost owned identity surface: ' + token);
  }
  for (const forbidden of ['profile-ticker-', 'profile-console-']) {
    if (source.includes(forbidden)) {
      fail(locale + ' README exposes duplicate live-status surface: ' + forbidden);
    }
  }

  const portfolioBlock = sectionBlock(source, locale === 'zh' ? '作品' : 'Portfolio');
  const researchBlock = sectionBlock(source, locale === 'zh' ? '研究与技术' : 'Research & Technology');
  const openBlock = sectionBlock(source, locale === 'zh' ? '开源协作' : 'Open Source Collaboration');
  const activityBlock = sectionBlock(source, locale === 'zh' ? '活动' : 'Activity');
  const impactBlock = sectionBlock(source, locale === 'zh' ? '公开采用' : 'Public Adoption');

  for (const forbidden of ['profile-research-', 'profile-footprint-', 'profile-contrib-', 'profile-observatory-']) {
    if (portfolioBlock.includes(forbidden)) fail(locale + ' Portfolio crosses semantic ownership: ' + forbidden);
  }
  for (const forbidden of ['profile-systems-', 'profile-archive-', 'profile-footprint-', 'profile-contrib-', 'profile-observatory-']) {
    if (researchBlock.includes(forbidden)) fail(locale + ' Research & Technology crosses semantic ownership: ' + forbidden);
  }
  for (const forbidden of ['github-contribution-grid-snake', 'profile-contrib-', 'profile-terrain-', 'profile-trajectory-', 'profile-cadence-', 'profile-metrics-', 'profile-stars-', 'profile-milestones-']) {
    if (openBlock.includes(forbidden)) fail(locale + ' Open Source Collaboration crosses semantic ownership: ' + forbidden);
  }
  for (const forbidden of ['profile-footprint-', '<!-- contributor_projects starts -->', '<!-- collaboration_stream starts -->', 'profile-metrics-', 'profile-stars-', 'profile-milestones-']) {
    if (activityBlock.includes(forbidden)) fail(locale + ' Activity crosses semantic ownership: ' + forbidden);
  }
  for (const forbidden of ['profile-footprint-', 'github-contribution-grid-snake', 'profile-contrib-', 'profile-terrain-', 'profile-trajectory-', '<!-- contributor_projects starts -->', '<!-- collaboration_stream starts -->', '<!-- achievement_wall starts -->']) {
    if (impactBlock.includes(forbidden)) fail(locale + ' Public Adoption crosses semantic ownership: ' + forbidden);
  }
}
const defaultVisiblePictureCount = source => {
  const hiddenStack = [];
  let visible = 0;
  for (const match of source.matchAll(/<details(?:\s+open)?[^>]*>|<\/details>|<picture>/g)) {
    const token = match[0];
    if (token.startsWith('<details')) {
      const inheritedHidden = hiddenStack.at(-1) || false;
      hiddenStack.push(inheritedHidden || !/\bopen\b/.test(token));
    } else if (token === '</details>') {
      hiddenStack.pop();
    } else if (!(hiddenStack.at(-1) || false)) {
      visible += 1;
    }
  }
  return visible;
};

const stripTonalSeparators = source =>
  source.replace(/<picture>[\s\S]*?<\/picture>/g, block =>
    tonalSeparatorStems.some(stem => block.includes('profile-' + stem + '-'))
      ? ''
      : block
  );

for (const [locale, source] of readmes) {
  const budgetSource = stripTonalSeparators(source);
  const contentPictures = [...budgetSource.matchAll(/<picture>/g)].length;
  if (contentPictures > contentSurfaceBudget) {
    fail(locale + ' total content surface budget exceeded: ' + contentPictures + ' > ' + contentSurfaceBudget);
  }
  const firstPassPictures = defaultVisiblePictureCount(budgetSource);
  if (firstPassPictures > firstPassSurfaceBudget) {
    fail(locale + ' first-pass visual budget exceeded: ' + firstPassPictures + ' > ' + firstPassSurfaceBudget);
  }
  for (const token of expectedMobileRefs) {
    if (!source.includes('(max-width: 640px)') || !source.includes(token)) {
      fail(locale + ' README missing mobile art-direction source: ' + token);
    }
  }
}

for (const [locale, source] of readmes) {
  if (/\`\`\`mermaid\b/i.test(source)) {
    fail(locale + ' README must not contain Mermaid diagrams');
  }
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
    const nativeWorkflowBadge =
      match[1].includes('/actions/workflows/update-profile.yml/badge.svg?branch=main');
    const officialAchievementBadge =
      /href="https:\/\/github\.com\/[^"]+\?achievement=[^"&]+(?:&amp;|&)tab=achievements"/.test(match[0]) &&
      match[1].includes('https://github.githubassets.com/');
    if (!match[1].includes('./assets/links/') && !nativeWorkflowBadge && !officialAchievementBadge) {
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

if (!sectionBlock(readme, 'Activity').includes('profile-activity-light.svg')) {
  fail('English Activity domain must expose the activity flow by default');
}
if (!sectionBlock(readmeZh, '活动').includes('profile-activity-zh-light.svg')) {
  fail('Chinese Activity domain must expose the activity flow by default');
}

if (!readme.includes('<sub>SOCIAL</sub><br>')) fail('English secondary social rail missing');
if (!readmeZh.includes('<sub>社交</sub><br>')) fail('Chinese secondary social rail missing');
if (!readme.includes('<sub><b>LIVE WORK POINTERS</b></sub>')) fail('English live work-pointer heading missing');
if (!readmeZh.includes('<sub><b>实时工作指针</b></sub>')) fail('Chinese live work-pointer heading missing');

for (const [locale, source] of readmes) {
  if (source.includes('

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
  if (!source.includes('rx="15.5"')) {
    fail('link label lost colorful rounded-pill geometry: ' + name);
  }
  const languagePill = name.startsWith('language-');
  if (!languagePill && !/<circle\b/.test(source)) {
    fail('link label lost its colored provider-mark disc: ' + name);
  }
  if (languagePill) {
    if (/<circle\b/.test(source) || source.includes('>文<')) {
      fail('language switch must remain text-only with no stray glyph disc: ' + name);
    }
    if (!source.includes('data-pill-kind="language"') || !source.includes('text-anchor="middle"')) {
      fail('language switch lost centered text-only pill geometry: ' + name);
    }
  }
  if (source.includes('stroke="#3a3d42"')) {
    fail('link label regressed to monochrome editorial hairline styling: ' + name);
  }
  if (!source.includes('height="32"')) {
    fail('link pill height contract drifted: ' + name);
  }
}

for (const name of linkAssets) {
  if (!/-h[a-f0-9]{8}\.svg$/.test(name)) {
    fail('link pill filename must end in an explicit stable h+8-char identity hash: ' + name);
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
  const width = Number(source.match(/width="(\d+(?:\.\d+)?)" height="32"/)?.[1] || 0);
  if (!width || width < 56 || width > 420) {
    fail('link pill width outside budget: ' + name + ' (' + width + ')');
  }
}

if (linkAssetBytes > 196608) {
  fail('combined link-pill payload exceeds 192 KiB budget: ' + linkAssetBytes + ' bytes');
}

for (const [locale, source] of readmes) {
  const pillRefs = [...source.matchAll(/<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="32"><\/a>/g)];
  if (pillRefs.length < 8) {
    fail(locale + ' README does not expose enough generated link pills');
  }
  for (const match of pillRefs) {
    if (!linkAssets.includes(match[1])) {
      fail(locale + ' README references missing link pill asset: ' + match[1]);
    }
  }
}

for (const [locale, source] of readmes) {
  const entries = [...source.matchAll(/<details(\s+open)?[^>]*>\s*<summary><b>([^<]+)<\/b>/g)]
    .map(match => ({ open: Boolean(match[1]), title: match[2].trim() }));
  const byTitle = new Map(entries.map(item => [item.title, item.open]));
  const contract = progressiveDisclosureContract[locale] || {};
  const optional = new Set(PROFILE_OPTIONAL_DISCLOSURES[locale] || []);
  for (const [title, shouldOpen] of Object.entries(contract)) {
    if (!byTitle.has(title)) {
      if (!optional.has(title)) fail(locale + ' disclosure contract title missing: ' + title);
      continue;
    }
    if (byTitle.get(title) !== shouldOpen) {
      fail(locale + ' disclosure default state drifted: ' + title);
    }
  }
}

for (const snakeAsset of [
  'assets/github-contribution-grid-snake.svg',
  'assets/github-contribution-grid-snake-dark.svg'
]) {
  if (!exists(snakeAsset)) {
    fail('Platane/snk contribution asset missing: ' + snakeAsset);
    continue;
  }
  const snakeSource = read(snakeAsset);
  if (!snakeSource.includes('<svg') || snakeSource.length < 10000) {
    fail('Platane/snk contribution asset is invalid or unexpectedly small: ' + snakeAsset);
  }
  const eatenCellAnimations = (snakeSource.match(/@keyframes c[0-9a-z]+{/g) || []).length;
  const growthSegments = (snakeSource.match(/data-growth-segment="/g) || []).length;
  if (!snakeSource.includes('data-growth-mode="one-eaten-cell-one-segment"') ||
      !snakeSource.includes('data-growth-source="Platane-snk-route"')) {
    fail('contribution snake lost one-cell-one-segment growth metadata: ' + snakeAsset);
  }
  if (!eatenCellAnimations || growthSegments !== eatenCellAnimations) {
    fail('contribution snake growth count must equal eaten contribution-cell count: ' +
      snakeAsset + ' (' + growthSegments + ' growth vs ' + eatenCellAnimations + ' eaten)');
  }
}

for (const [locale, source] of readmes) {
  const heading = locale === 'zh' ? '活动' : 'Activity';
  const block = sectionBlock(source, heading);
  if (!block.includes('srcset="./assets/github-contribution-grid-snake-dark.svg"') ||
      !block.includes('srcset="./assets/github-contribution-grid-snake.svg"')) {
    fail(locale + ' Activity must expose light/dark Platane/snk contribution snake');
  }
}

const workflow = read('.github/workflows/update-profile.yml');
if (!workflow.includes('uses: Platane/snk/svg-only@v3')) {
  fail('workflow must generate contribution snake with Platane/snk/svg-only@v3');
}
if (!workflow.includes('assets/github-contribution-grid-snake.svg') ||
    !workflow.includes('assets/github-contribution-grid-snake-dark.svg?palette=github-dark')) {
  fail('workflow contribution snake output contract drifted');
}
if (!workflow.includes('scripts/augment-snake-growth.mjs') ||
    !workflow.includes('Grow snake one segment per eaten contribution cell')) {
  fail('workflow must augment Platane/snk with one-cell-one-segment growth');
}
const integrityWorkflow = read('.github/workflows/profile-integrity.yml');
if (!integrityWorkflow.includes('uses: Platane/snk/svg-only@v3') ||
    !integrityWorkflow.includes('scripts/augment-snake-growth.mjs')) {
  fail('profile integrity workflow must materialize the same grown snake pipeline');
}

const updaterSource = read('scripts/update-profile.mjs');
const state = JSON.parse(read('.profile-state.json'));
if (!exists('profile-data.json')) fail('canonical profile-data.json is missing');
const data = exists('profile-data.json') ? JSON.parse(read('profile-data.json')) : {};

const selectedCollaborationRepositories = new Set(
  Array.isArray(data.visualModel?.selection?.collaborationRepositories)
    ? data.visualModel.selection.collaborationRepositories
    : []
);
const selectedOpenSourceFlowTotals = (
  Array.isArray(data.contributions?.collaboration?.repositories)
    ? data.contributions.collaboration.repositories
    : []
).filter(item => selectedCollaborationRepositories.has(String(item?.repository || '')))
  .reduce((acc, item) => {
    acc.commits += Number(item?.commits || 0);
    acc.pullRequests += Number(item?.pullRequests || 0);
    acc.reviews += Number(item?.reviews || 0);
    return acc;
  }, { commits: 0, pullRequests: 0, reviews: 0 });

const canonicalLogin = String(data.identity?.login || '').trim();

const contributorPortfolio = data.contributions?.collaboration?.contributorPortfolio || {};
const contributorNamespaceRoot = String(
  contributorPortfolio.namespaceRoot || data.identity?.login || ''
).trim().toLowerCase();
const contributorNamespaceIsInternal = value => {
  const candidate = String(value || '').trim().toLowerCase();
  const explicit = new Set(
    (Array.isArray(contributorPortfolio.internalNamespaces)
      ? contributorPortfolio.internalNamespaces
      : [])
      .map(item => String(item || '').trim().toLowerCase())
      .filter(Boolean)
  );
  return Boolean(candidate) && (
    explicit.has(candidate) ||
    (contributorNamespaceRoot && (
      candidate === contributorNamespaceRoot ||
      candidate.startsWith(contributorNamespaceRoot + '-') ||
      candidate.startsWith(contributorNamespaceRoot + '_') ||
      candidate.startsWith(contributorNamespaceRoot + '.')
    ))
  );
};



const authorityScriptFiles = Object.freeze([
  'scripts/update-profile.mjs',
  'scripts/profile-selection-policy.mjs',
  'scripts/profile-motion-dna.mjs',
  'scripts/profile-visual-contracts.mjs',
  'scripts/profile-composition-contracts.mjs',
  'scripts/profile-source-client.mjs',
  'scripts/profile-scale-contracts.mjs'
]);
const authoritySource = authorityScriptFiles.map(read).join('\n');

if (/PROFILE_ORCID\s*\|\|\s*['"]\d{4}-\d{4}-\d{4}-[\dX]{4}['"]/i.test(authoritySource)) {
  fail('profile source authority must not contain a hard-coded ORCID identity');
}
if (/const\s+languageColors\s*=\s*\{/.test(authoritySource)) {
  fail('profile source authority must not restore a hand-maintained language color table');
}
if (/\b(?:youtube|instagram|twitter|patreon|linkedin|mastodon|bluesky)\b/i.test(authoritySource)) {
  fail('profile source authority must not contain a hand-maintained social-provider inventory');
}
if (/heroGeometrySvg|data-hero-visual=["']cosmos["']/.test(authoritySource)) {
  fail('profile source authority must not restore obsolete fixed Hero geometry');
}

const canonicalPersonalFacts = [
  canonicalLogin,
  String(data.identity?.orcid?.id || '').trim(),
  ...(Array.isArray(data.identity?.social) ? data.identity.social.map(item => String(item?.url || '').trim()) : []),
  ...(Array.isArray(data.repositories?.source) ? data.repositories.source.map(item => String(item?.name || '').trim()) : []),
  ...(Array.isArray(data.achievements) ? data.achievements.map(item => String(item?.slug || '').trim()) : [])
]
  .filter(value => value.length >= 4)
  .filter((value, index, values) => values.indexOf(value) === index);

for (const fact of canonicalPersonalFacts) {
  if (authoritySource.toLowerCase().includes(fact.toLowerCase())) {
    fail('profile source authority contains canonical personal fact instead of deriving it: ' + fact);
  }
}

if (Number(data.schemaVersion || 0) !== PROFILE_DATA_SCHEMA_VERSION) {
  fail('canonical profile-data.json schemaVersion must match composition contract');
}

const expectedWorkflowBase =
  'https://github.com/' + String(data.identity?.login || '') + '/' +
  String(data.identity?.login || '') + '/actions/workflows/update-profile.yml';
for (const [locale, source] of readmes) {
  const workflowBlock = source.match(
    /<!-- workflow_status starts -->([\s\S]*?)<!-- workflow_status ends -->/
  )?.[1] || '';
  if (!workflowBlock.includes('href="' + expectedWorkflowBase + '"')) {
    fail(locale + ' native workflow status link is not owner-derived');
  }
  if (!workflowBlock.includes('src="' + expectedWorkflowBase + '/badge.svg?branch=main"')) {
    fail(locale + ' native workflow status badge is missing or not owner-derived');
  }
}

const canonicalNow = data.now || {};

const nowLaneDefinitions = Object.freeze([
  Object.freeze({ id: 'building', item: canonicalNow.building, labels: Object.freeze({ en: 'BUILDING', zh: '构建中' }), github: true }),
  Object.freeze({ id: 'shipping', item: canonicalNow.shipping, labels: Object.freeze({ en: 'SHIPPING', zh: '已发布' }), github: true }),
  Object.freeze({ id: 'contributing', item: canonicalNow.contributing, labels: Object.freeze({ en: 'CONTRIBUTING', zh: '协作中' }), github: true })
]);
const expectedNowLanes = nowLaneDefinitions.filter(lane => lane.item != null);

const hasCanonicalContribution = Boolean(
  canonicalNow.contributing?.repository &&
  canonicalNow.contributing?.url &&
  canonicalNow.contributing?.number
);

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
const selectedContributorProjects = new Set(
  Array.isArray(data.visualModel?.selection?.contributorProjects)
    ? data.visualModel.selection.contributorProjects
    : []
);
if (
  canonicalNow.contributing &&
  selectedContributorProjects.size > 0 &&
  !selectedContributorProjects.has(canonicalNow.contributing.repository)
) {
  fail('canonical now.contributing must prefer the selected high-signal external contributor project');
}
if (canonicalNow.site) {
  if (!/^https?:\/\//.test(String(canonicalNow.site.url || ''))) {
    fail('canonical now.site.url must be an absolute public URL');
  }
  if (!String(canonicalNow.site.host || '').trim()) {
    fail('canonical now.site.host is required');
  }
}

const currentSignalBlock = source =>
  source.match(/<!-- current_signal starts -->([\s\S]*?)<!-- current_signal ends -->/)?.[1] || '';

for (const [locale, source] of readmes) {
  const block = currentSignalBlock(source);
  const expectedCount = expectedNowLanes.length;

  for (const lane of nowLaneDefinitions) {
    const label = lane.labels[locale];
    const present = block.includes('<sub><b>' + label + '</b></sub>');
    if (Boolean(lane.item) !== present) {
      fail(locale + ' Current Signal lane presence does not match canonical now.' + lane.id);
    }
    if (lane.item?.url && !block.includes('href="' + String(lane.item.url).replaceAll('&', '&amp;') + '"') &&
        !block.includes('href="' + String(lane.item.url) + '"')) {
      fail(locale + ' Current Signal does not reference canonical now.' + lane.id + '.url');
    }
  }

  if (expectedCount === 0) {
    if (block.includes('data-profile-now-layout=')) {
      fail(locale + ' Current Signal must not render an empty live grid');
    }
    continue;
  }

  if (!block.includes('data-profile-now-layout="full-width-signal-rail"')) {
    fail(locale + ' Current Signal must use the canonical full-width signal-rail composition');
  }
  if (!block.includes('<table width="100%" data-profile-now-layout="full-width-signal-rail"')) {
    fail(locale + ' Current Signal must explicitly span the README content width');
  }
  if (!block.includes('data-live-lane-count="' + expectedCount + '"')) {
    fail(locale + ' Current Signal lane count metadata does not match canonical now facts');
  }

  const cellCount = (block.match(/<td\b/g) || []).length;
  const rowCount = (block.match(/<tr>/g) || []).length;
  if (cellCount !== expectedCount || rowCount !== 1) {
    fail(locale + ' Current Signal must render all canonical lanes in one full-width horizontal row');
  }
  if ((block.match(/align="center"/g) || []).length < expectedCount + 1) {
    fail(locale + ' Current Signal lanes and heading must remain centered across the full-width rail');
  }
  if (/rowspan=|colspan=/.test(block) || /<td[^>]*>\s*<\/td>/.test(block)) {
    fail(locale + ' Current Signal must not contain spanning or empty placeholder cells');
  }

  const hrefs = [...block.matchAll(/href="([^"]+)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&'));
  const expectedUrls = expectedNowLanes.map(lane => String(lane.item?.url || '')).filter(Boolean);
  if (hrefs.length !== expectedUrls.length ||
      expectedUrls.some(url => !hrefs.includes(url))) {
    fail(locale + ' Current Signal hyperlinks do not exactly match canonical now URLs');
  }

  const forbiddenNowDetails = [
    String(canonicalNow.building?.pushedAt || '').slice(0, 10),
    String(canonicalNow.building?.language || '').trim(),
    String(canonicalNow.shipping?.publishedAt || '').slice(0, 10),
    String(canonicalNow.shipping?.tag || '').trim(),
    String(canonicalNow.shipping?.name || '').trim(),
    canonicalNow.contributing?.number ? '#' + String(canonicalNow.contributing.number) : '',
    String(canonicalNow.contributing?.occurredAt || '').slice(0, 10),
    String(canonicalNow.contributing?.title || '').trim()
  ].filter(value => value.length >= 2);
  const visibleCurrentSignal = block
    .replace(/href="[^"]*"/g, 'href=""')
    .replace(/src="[^"]*"/g, 'src=""');
  for (const detail of forbiddenNowDetails) {
    if (visibleCurrentSignal.includes(detail)) {
      fail(locale + ' Current Signal must remain a project pointer, not duplicate event detail: ' + detail);
    }
  }
}

if (hasCanonicalContribution) {
  if (!readme.includes('<sub><b>CONTRIBUTING</b></sub>')) {
    fail('English contributing signal missing despite canonical collaboration evidence');
  }
  if (!readmeZh.includes('<sub><b>协作中</b></sub>')) {
    fail('Chinese contributing signal missing despite canonical collaboration evidence');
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



const markerNames = [...PROFILE_MARKER_ORDER, PROFILE_NAVIGATION_MARKER];

const generatedMarkerBlock = (source, name) =>
  source.match(
    new RegExp(
      '<!-- ' + name + ' starts -->([\\s\\S]*?)<!-- ' + name + ' ends -->'
    )
  )?.[1] || '';

for (const [locale, source] of readmes) {
  const identityBlock = generatedMarkerBlock(source, 'profile_identity');
  const identityPillRefs = [...identityBlock.matchAll(
    /<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="32"><\/a>/g
  )];

  const expectedIdentityUrls = new Set([
    String(data.identity?.blog || '').trim(),
    String(data.identity?.profileUrl || '').trim(),
    String(data.identity?.orcid?.url || '').trim(),
    ...(Array.isArray(data.identity?.social)
      ? data.identity.social.map(item => String(item?.url || '').trim())
      : [])
  ].filter(Boolean));

  if (identityPillRefs.length !== expectedIdentityUrls.size) {
    fail(locale + ' identity link-pill count must match canonical public identity URLs: ' +
      identityPillRefs.length + ' != ' + expectedIdentityUrls.size);
  }
  if (/img\.shields\.io/i.test(identityBlock)) {
    fail(locale + ' identity surface must be self-hosted and must not depend on Shields');
  }

  const outsideIdentity = source.replace(
    /<!-- profile_identity starts -->[\s\S]*?<!-- profile_identity ends -->/,
    ''
  );
  if (/img\.shields\.io/i.test(outsideIdentity)) {
    fail(locale + ' README must not depend on Shields outside identity');
  }

  const researchBlock = sectionBlock(source, locale === 'zh' ? '研究与技术' : 'Research & Technology');
  if (!researchBlock.includes('profile-research-mosaic-')) {
    fail(locale + ' Research domain lost weighted signal mosaic detail');
  }

  const activityBlock = sectionBlock(source, locale === 'zh' ? '活动' : 'Activity');
  if (!activityBlock.includes('profile-cadence-')) {
    fail(locale + ' Activity domain lost cadence raster detail');
  }
}

const motionGrammarContract = new Map([
  ['header', 'nebula-meteor-parallax'],
  ['galaxy', 'spiral-rotation-and-pulse'],
  ['ticker', 'marquee-lane'],
  ...domainVisualContracts.map(({ stem, motion }) => [stem, motion]),
  ...detailVisualContracts.map(({ stem, motion }) => [stem, motion])
]);

for (const theme of ['light', 'dark']) {
  const seen = new Set();
  for (const [stem, grammar] of motionGrammarContract) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg');
    const token = 'data-motion-grammar="' + grammar + '"';
    if (!source.includes(token)) {
      fail('motion grammar contract drifted for ' + stem + ' in ' + theme + ': expected ' + grammar);
    } else {
      seen.add(grammar);
    }
  }
  if (seen.size !== motionGrammarContract.size) {
    fail('motion grammar diversity collapsed in ' + theme + ': ' + seen.size + ' unique grammars for ' + motionGrammarContract.size + ' surfaces');
  }
}


for (const theme of ['light', 'dark']) {
  const proceduralSurfaces = [
    ['header', read('assets/profile-header-' + theme + '.svg')],
    ['header-mobile', read('assets/profile-header-mobile-' + theme + '.svg')],
    ['galaxy', read('assets/profile-galaxy-' + theme + '.svg')],
    ['galaxy-mobile', read('assets/profile-galaxy-mobile-' + theme + '.svg')]
  ];

  for (const [label, source] of proceduralSurfaces) {
    if (!source.includes('data-composition-dna="live"')) {
      fail(label + ' must consume live composition DNA in ' + theme);
    }
    if (!source.includes('data-nebula-rotation="continuous"') ||
        !/animateTransform[^>]+type="rotate"/.test(source)) {
      fail(label + ' must preserve continuous procedural nebula rotation in ' + theme);
    }
  }
}

for (const theme of ['light', 'dark']) {
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const galaxyMobile = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  const research = read('assets/profile-research-' + theme + '.svg');
  const researchMobile = read('assets/profile-research-mobile-' + theme + '.svg');

  for (const [label, source] of [
    ['galaxy', galaxy],
    ['galaxy-mobile', galaxyMobile],
    ['research', research],
    ['research-mobile', researchMobile]
  ]) {
    if (!source.includes('data-nebula-rotation="continuous"') ||
        !/animateTransform[^>]+type="rotate"/.test(source)) {
      fail(label + ' must contain continuous visible nebula rotation in ' + theme);
    }
  }

  const galaxyLabels = [...galaxy.matchAll(
    /data-label-layout="collision-aware-v1" data-label-side="(left|right)" data-label-y="([\d.]+)"/g
  )].map(match => ({ side: match[1], y: Number(match[2]) }));
  if (!galaxyLabels.length) {
    fail('desktop Galaxy lost collision-aware label metadata in ' + theme);
  }
  for (const side of ['left','right']) {
    const ys = galaxyLabels
      .filter(item => item.side === side)
      .map(item => item.y)
      .sort((a,b)=>a-b);
    for (let i = 0; i < ys.length; i += 1) {
      if (!Number.isFinite(ys[i]) || ys[i] < 168 - .5 || ys[i] > 482.5) {
        fail('desktop Galaxy label escaped bounded editorial field in ' + theme + ': ' + side);
      }
      if (i > 0 && ys[i] - ys[i-1] < 38.5) {
        fail(
          'desktop Galaxy label collision gap regressed in ' + theme +
          ': ' + side + ' gap=' + (ys[i] - ys[i-1]).toFixed(1)
        );
      }
    }
  }
}

for (const theme of ['light','dark']) {
  const signatures = new Set();
  const motions = new Set();
  for (const contract of detailVisualContracts) {
    const path = 'assets/profile-' + contract.stem + '-' + theme + '.svg';
    const source = read(path);
    const root = source.match(/^<svg\b[^>]*>/)?.[0] || '';
    if (!root.includes('data-detail-domain="' + contract.domain + '"') ||
        !root.includes('data-detail-level="micro"') ||
        !root.includes('data-detail-signature-contract="' + contract.signature + '"') ||
        !root.includes('data-visual-grammar="' + contract.visual + '"') ||
        !root.includes('data-motion-grammar="' + contract.motion + '"')) {
      fail('detail visual contract drifted for ' + contract.stem + ' in ' + theme);
    }
    if (!source.includes('data-detail-signature="' + contract.signature + '"') ||
        !source.includes('data-detail-signature-level="micro"')) {
      fail('detail micro-signature missing for ' + contract.stem + ' in ' + theme);
    }
    if (source.includes('data-cosmic-atmosphere=') || source.includes('data-animated-starfield=')) {
      fail('detail surface must not duplicate full cosmic atmosphere: ' + contract.stem + ' in ' + theme);
    }
    signatures.add(contract.signature);
    motions.add(contract.motion);

    const mobilePath = 'assets/profile-' + contract.stem + '-mobile-' + theme + '.svg';
    if (exists(mobilePath)) {
      const mobile = read(mobilePath);
      const mobileRoot = mobile.match(/^<svg\b[^>]*>/)?.[0] || '';
      if (!mobileRoot.includes('data-detail-domain="' + contract.domain + '"') ||
          !mobileRoot.includes('data-detail-signature-contract="' + contract.signature + '"') ||
          !mobile.includes('data-detail-signature="' + contract.signature + '"')) {
        fail('mobile detail micro-contract drifted for ' + contract.stem + ' in ' + theme);
      }
      if (mobile.includes('data-cosmic-atmosphere=') || mobile.includes('data-animated-starfield=')) {
        fail('mobile detail surface must not duplicate full cosmic atmosphere: ' + contract.stem + ' in ' + theme);
      }
    }
  }
  if (signatures.size !== detailVisualContracts.length) {
    fail('detail micro-signatures must remain unique in ' + theme);
  }
  if (motions.size !== detailVisualContracts.length) {
    fail('detail motion grammars must remain unique in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const topology = read('assets/profile-topology-' + theme + '.svg');
  const geometry = [...topology.matchAll(/\b(?:x|x1|x2|cx|y|y1|y2|cy)="(-?\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (geometry.some(value => value < 0 || value > 1200)) {
    fail('topology geometry escapes canonical viewport in ' + theme);
  }
  const yGeometry = [...topology.matchAll(/\b(?:y|y1|y2|cy)="(-?\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (yGeometry.some(value => value < 0 || value > 620)) {
    fail('topology vertical geometry escapes 0..620 in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const mosaic = read('assets/profile-research-mosaic-' + theme + '.svg');
  const cadence = read('assets/profile-cadence-' + theme + '.svg');
  const contribSnake = read('assets/profile-contrib-' + theme + '.svg');
  const tickerRail = read('assets/profile-ticker-' + theme + '.svg');

  const mosaicTiles = [...mosaic.matchAll(
    /<rect data-signal-tile="1" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g
  )].map(match => ({
    x: Number(match[1]),
    width: Number(match[2])
  }));
  if (!mosaicTiles.length) {
    fail('research mosaic signal-tile geometry missing in ' + theme);
  }
  for (const tile of mosaicTiles) {
    if (!Number.isFinite(tile.x) || !Number.isFinite(tile.width) || tile.width <= 0) {
      fail('research mosaic signal tile geometry invalid in ' + theme);
      continue;
    }
    if (tile.x < 64 - .5 || tile.x + tile.width > 1136.5) {
      fail(
        'research mosaic signal tile exceeds canvas content bounds in ' + theme +
        ': x=' + tile.x + ', width=' + tile.width
      );
    }
  }
  if (!mosaic.includes('data-visual-grammar="weighted-treemap"')) {
    fail('research mosaic visual grammar missing in ' + theme);
  }
  if (!mosaic.includes('data-motion-grammar="tile-reveal"')) {
    fail('research mosaic motion grammar missing in ' + theme);
  }
  if (!cadence.includes('data-visual-grammar="event-raster"')) {
    fail('activity cadence visual grammar missing in ' + theme);
  }
  if (!cadence.includes('data-motion-grammar="sweep-cursor"')) {
    fail('activity cadence motion grammar missing in ' + theme);
  }
  if (!contribSnake.includes('data-visual-grammar="contribution-telemetry"')) {
    fail('contribution telemetry visual grammar missing in ' + theme);
  }
  if (!contribSnake.includes('data-motion-grammar="heatmap-pulse"')) {
    fail('contribution telemetry motion grammar missing in ' + theme);
  }
  if (!contribSnake.includes('REAL GITHUB CALENDAR') ||
      !contribSnake.includes('VS PREVIOUS 365D') ||
      (contribSnake.match(/data-contribution-cell="1"/g) || []).length < 300) {
    fail('contribution telemetry lost calendar/statistical evidence in ' + theme);
  }
  if (!tickerRail.includes('data-motion-grammar="marquee-lane"')) {
    fail('ticker marquee lane motion grammar missing in ' + theme);
  }
  const tickerClip = tickerRail.match(/id="tickerClip"><rect x="([\d.]+)"[^>]+width="([\d.]+)"/);
  if (!tickerClip || Number(tickerClip[1]) < 190 || Number(tickerClip[1]) + Number(tickerClip[2]) > 1020) {
    fail('ticker moving lane overlaps protected static regions in ' + theme);
  }
}


const assertNoOwnedFactLeak = (label, block, forbidden) => {
  for (const token of forbidden) {
    if (block.includes(token)) fail(label + ' leaks a fact owned by another information domain: ' + token);
  }
};

for (const [locale, source] of readmes) {
  assertNoOwnedFactLeak(
    locale + ' Portfolio selected evidence',
    generatedMarkerBlock(source, 'selected_systems'),
    ['★', ' forks', ' fork</', 'pushed ', '更新 ']
  );
  assertNoOwnedFactLeak(
    locale + ' Portfolio repository catalog',
    generatedMarkerBlock(source, 'repository_catalog'),
    ['★', ' forks', ' fork</', 'pushed ', '更新 ']
  );
  assertNoOwnedFactLeak(
    locale + ' Activity evidence',
    generatedMarkerBlock(source, 'activity_stream'),
    ['★']
  );
}

for (const theme of ['light', 'dark']) {
  for (const file of [
    'assets/profile-galaxy-mobile-' + theme + '.svg',
    'assets/profile-galaxy-mobile-zh-' + theme + '.svg',
    'assets/profile-research-mobile-' + theme + '.svg',
    'assets/profile-research-mobile-zh-' + theme + '.svg',
    'assets/profile-topology-' + theme + '.svg',
    'assets/profile-topology-zh-' + theme + '.svg'
  ]) {
    const asset = read(file);
    if (asset.includes('…')) {
      fail('generated visual must preserve full semantic labels without ellipsis: ' + file);
    }
    if (!asset.includes('data-full-label=')) {
      fail('generated visual lost full-label metadata: ' + file);
    }
  }
}

for (const theme of ['light', 'dark']) {
  for (const stem of ['activity', 'observatory']) {
    const asset = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (asset.includes('…')) {
      fail(stem + ' desktop surface must preserve full labels without ellipsis in ' + theme);
    }
    if (!asset.includes('data-full-label=')) {
      fail(stem + ' desktop surface lost full-label metadata in ' + theme);
    }
  }
  const mobileActivity = read('assets/profile-activity-mobile-' + theme + '.svg');
  if (mobileActivity.includes('…')) {
    fail('mobile Activity must preserve full repository/release labels without ellipsis in ' + theme);
  }
  if (!mobileActivity.includes('data-full-label=')) {
    fail('mobile Activity lost full-label metadata in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const systemsAsset = read('assets/profile-systems-' + theme + '.svg');
  const researchAsset = read('assets/profile-research-' + theme + '.svg');
  const footprintAsset = read('assets/profile-footprint-' + theme + '.svg');
  const tickerAsset = read('assets/profile-ticker-' + theme + '.svg');
  const consoleAsset = read('assets/profile-console-' + theme + '.svg');
  const metricsAsset = read('assets/profile-metrics-' + theme + '.svg');

  assertNoOwnedFactLeak('Portfolio systems ' + theme, systemsAsset, ['★', 'TOTAL STARS', 'TOTAL FORKS']);
  const galaxyAsset = read('assets/profile-galaxy-' + theme + '.svg');
  assertNoOwnedFactLeak('Portfolio Galaxy ' + theme, galaxyAsset, ['★', ' STARS', ' FORKS', ' contributions', ' active days', ' collab repos', ' recent PRs', '% code']);
  assertNoOwnedFactLeak('Research ' + theme, researchAsset, ['★']);
  assertNoOwnedFactLeak('Open Source ' + theme, footprintAsset, ['★']);
  assertNoOwnedFactLeak('Hero ticker ' + theme, tickerAsset, ['SOURCE REPOS', ' STARS', 'ACTIVE DAYS']);
  assertNoOwnedFactLeak('Activity console ' + theme, consoleAsset, ['repos=', 'stars=', 'contributions=', 'activeDays=', 'streakDays=']);
  assertNoOwnedFactLeak('Observatory detail ' + theme, metricsAsset, ['LANGUAGE', 'RECENTLY PUSHED', 'ACTIVE / 30D', 'RELEASE']);

  const observatoryAsset = read('assets/profile-observatory-' + theme + '.svg');
  const mobileObservatoryAsset = read('assets/profile-observatory-mobile-' + theme + '.svg');
  const milestoneAsset = read('assets/profile-milestones-' + theme + '.svg');
  const impactForbiddenFacts = [
    'SOURCE REPOS',
    'RELEASES',
    'CONTRIBUTIONS / 365D',
    'ACTIVE DAYS / 365D',
    'LANGUAGE MOSAIC',
    'DAYS SINCE PUSH',
    'RECENTLY PUSHED'
  ];
  assertNoOwnedFactLeak('Impact observatory ' + theme, observatoryAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Mobile Impact observatory ' + theme, mobileObservatoryAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Impact metrics ' + theme, metricsAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Impact milestones ' + theme, milestoneAsset, impactForbiddenFacts);
}

for (const [locale, source] of readmes) {
  for (const name of markerNames) {
    const block = generatedMarkerBlock(source, name);
    const anchors = [...block.matchAll(/<a\s+href="[^"]+">([\s\S]*?)<\/a>/g)];
    for (const match of anchors) {
      const nativeWorkflowBadge =
        name === 'workflow_status' &&
        match[1].includes('/actions/workflows/update-profile.yml/badge.svg?branch=main');
      const officialAchievementBadge =
        name === 'achievement_wall' &&
        match[1].includes('https://github.githubassets.com/');
      if (!match[1].includes('./assets/links/') && !nativeWorkflowBadge && !officialAchievementBadge) {
        fail(locale + ' generated marker link is not an approved pill/badge: ' + name);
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

const reducedMotionContract = '@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}';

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

const expectedMobileAssets = [];
for (const theme of ['light', 'dark']) {
  for (const stem of mobileSurfaceStems) {
    expectedMobileAssets.push('assets/profile-' + stem + '-mobile-' + theme + '.svg');
    expectedMobileAssets.push('assets/profile-' + stem + '-mobile-zh-' + theme + '.svg');
  }
}

for (const asset of expectedMobileAssets) {
  if (!exists(asset)) {
    fail('missing mobile profile asset: ' + asset);
    continue;
  }
  const source = read(asset);
  if (!source.includes(reducedMotionContract)) fail('mobile SVG lost prefers-reduced-motion guard: ' + asset);
  if (!source.includes('data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy + '"')) {
    fail('mobile SVG lost motion choreography metadata: ' + asset);
  }
  if (source.includes('repeatCount="indefinite"') && !/\bbegin="-\d/.test(source)) {
    fail('mobile SVG looping motion is not phase-shifted: ' + asset);
  }
  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox || Number(viewBox[1]) !== 720) {
    fail('mobile SVG width must remain 720: ' + asset);
  }
  const fontSizes = [...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (fontSizes.length && Math.min(...fontSizes) < 12) {
    fail('mobile SVG contains unreadably small text: ' + asset + ' (' + Math.min(...fontSizes) + 'px)');
  }
  if (asset.includes('-zh-') && !source.includes('lang="zh-CN"')) {
    fail('Chinese mobile SVG language metadata missing: ' + asset);
  }
  const mobileStem = asset.match(/profile-([a-z0-9-]+)-mobile(?:-zh)?-(?:light|dark)\.svg$/)?.[1] || '';
  const mobileCeiling = mobileAnimationCeilings[mobileStem];
  if (mobileCeiling) {
    const mobileAnimationCount =
      [...source.matchAll(/<animate\b/g)].length +
      [...source.matchAll(/<animateTransform\b/g)].length +
      [...source.matchAll(/<animateMotion\b/g)].length;
    if (mobileAnimationCount > mobileCeiling) {
      fail('mobile kinetic motion ceiling exceeded for ' + asset + ': ' + mobileAnimationCount + ' > ' + mobileCeiling);
    }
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
  'assets/profile-footer-zh-dark.svg',
]);

const animationCeilings = new Map([
  ['header', 190],
  ['galaxy', 220],
  ['research', 120],
  ['research-mosaic', 62],
  ['systems', 130],
  ['capabilities', 58],
  ['contrib', 72],
  ['contrib3d', 30],
  ['terrain', 62],
  ['trajectory', 50],
  ['observatory', 130],
  ['stars', 58],
  ['milestones', 72],
  ['topology', 130],
  ['footprint', 125],
  ['console', 56],
  ['activity', 135],
  ['cadence', 52],
  ['name', 74],
  ['publications', 76],
  ['archive', 105],
  ['navigation', 64],
  ['ticker', 24],
  ['footer', 32],
  ['research-horizon', 56],
  ['open-horizon', 56],
  ['activity-horizon', 64],
  ['adoption-horizon', 56]
]);

const animationFloors = new Map([
  ['header', 20],
  ['galaxy', 14],
  ['research', 4],
  ['research-mosaic', 8],
  ['systems', 9],
  ['capabilities', 6],
  ['contrib', 4],
  ['contrib3d', 2],
  ['terrain', 8],
  ['trajectory', 5],
  ['observatory', 10],
  ['stars', 7],
  ['milestones', 10],
  ['topology', 12],
  ['footprint', 8],
  ['console', 7],
  ['activity', 10],
  ['cadence', 6],
  ['name', 16],
  ['publications', 8],
  ['archive', 6],
  ['navigation', 8],
  ['ticker', 3],
  ['footer', 8],
  ['research-horizon', 8],
  ['open-horizon', 8],
  ['activity-horizon', 10],
  ['adoption-horizon', 8]
]);

for (const asset of expectedAssets) {
  if (!exists(asset)) {
    fail('missing profile asset: ' + asset);
    continue;
  }

  const source = read(asset);
  if (!source.includes(reducedMotionContract)) fail('profile SVG lost prefers-reduced-motion guard: ' + asset);
  if (!source.includes('data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy + '"')) {
    fail('profile SVG lost motion choreography metadata: ' + asset);
  }
  if (source.includes('repeatCount="indefinite"') && !/\bbegin="-\d/.test(source)) {
    fail('profile SVG looping motion is not phase-shifted: ' + asset);
  }
  if (!source.includes('<svg') || !source.includes('</svg>')) {
    fail('invalid SVG envelope: ' + asset);
  }
  if (!source.includes('preserveAspectRatio="xMidYMid meet"')) fail('SVG must preserve centered aspect ratio: ' + asset);
  if (!source.includes('shape-rendering="geometricPrecision"')) fail('SVG must request geometric precision: ' + asset);
  if (!source.includes('text-rendering="geometricPrecision"')) fail('SVG must request text precision: ' + asset);
  if (!source.includes('overflow="hidden"')) fail('SVG must clip visual overflow to its viewport: ' + asset);

  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox) {
    fail('missing canonical SVG viewBox: ' + asset);
    continue;
  }

  const width = Number(viewBox[1]);
  const height = Number(viewBox[2]);
  if (width !== 1200) fail('SVG width must remain 1200: ' + asset);

  const readableFontSizes = [...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (readableFontSizes.length && Math.min(...readableFontSizes) < 12) {
    fail('profile SVG contains text below the 12px readability floor: ' + asset + ' (' + Math.min(...readableFontSizes) + 'px)');
  }
  const eventHorizonSeparator = source.includes('data-visual-grammar="event-horizon-transition"');
  const cosmicDomainContinuum = source.includes('data-visual-grammar="cosmic-domain-continuum"');
  const tonalSeparator = eventHorizonSeparator || cosmicDomainContinuum;
  if (tonalSeparator) {
    if (eventHorizonSeparator && height !== 118) {
      fail('Event Horizon tonal separator must preserve historical 118px height: ' + asset + ' (' + height + ')');
    }
    if (cosmicDomainContinuum && height !== 96) {
      fail('Cosmic domain continuum must preserve compact 96px height: ' + asset + ' (' + height + ')');
    }
  } else if (compactRailAssets.has(asset)) {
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

const forbiddenChineseUiFragments = [
  'Derived from public repository topics',
  'LARGER / DARKER DOT',
  'PUBLIC SOURCE REPOS',
  'TOTAL STARS',
  'TOTAL FORKS',
  'RECENTLY PUSHED',
  'Public GitHub activity over the last year',
  'SNAKE MODE · CONTRIBUTIONS = FOOD',
  '365 days of public GitHub contribution evidence',
  'VS PREVIOUS 365D',
  'REAL GITHUB CALENDAR · LOG-SCALED INTENSITY · CURRENT VS PREVIOUS WINDOW',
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
  'COSMIC ORBIT DERIVED FROM LIVE RESEARCH SIGNALS',
  'PROFILE / 00 · LIVE',
  'SYSTEM CONSTELLATION / 13',
  'Selected systems in live orbit',
  'Node scale and metadata follow the current selected-repository model.',
  'SYSTEM LIFECYCLE / 13',
  'Creation → latest public push',
  'Comparable repository lifetimes · color = primary language · beacon scale = public traction.',
  'CREATED → LATEST PUSH',
  'SAME TIME SCALE · NO DUPLICATE DESCRIPTION CARDS',
  'SAME TIME SCALE · COLOR = PRIMARY LANGUAGE',
  'PORTFOLIO EVOLUTION / 18',
  'Repositories across their public lifetimes',
  'Each lane spans creation → latest public push · color = primary language.',
  'CREATION → LATEST PUBLIC PUSH',
  'OPEN = CREATED · FILLED = LATEST PUBLIC PUSH',
  'Two chronologies, no activity score',
  'Two factual chronologies',
  'Collaboration composition',
  'STRUCTURE AS FIELD · NOT ORBIT',
  'LIVE PUBLIC DATA',
  'SAFE LAYOUT ENVELOPE',
  'REPO RADIUS',
  'SIGNAL RADIUS',
  'DEEP UNIVERSE · NEBULAE · METEORS · STELLAR DUST · DEEP FIELD',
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
  'RESEARCH COMPOSITION / 01B',
  'Weighted research-signal mosaic',
  'Tile area follows the current research-signal score',
  'ACTIVITY CADENCE / 14B',
  'Push and release event raster',
  'Recent repository pushes and releases projected onto a common 180-day cadence window.',
  'RESEARCH ATLAS',
  'Repository × signal matrix',
  'DOT AREA = RELATION STRENGTH',
  'Selected systems',
  'OPEN-SOURCE COLLAB',
  'Collaboration flow',
  'PUBLIC ADOPTION',
  'Repository portfolio',
  '>ACTIVITY<',
  'Work → release timeline',
  'RECENT PUSHES',
  'DEEP FIELD INDEX',
  'Generated from the current README section structure',
  'SECTION COUNT',
  'BUILDING',
  'SHIPPING',
  'CONTRIBUTING',
  'SOURCE REPOS',
  'CAPABILITY FIELD / 04',
  'Implementation × research, in polar form',
  'NORMALIZED PER FIELD',
  'CODE LANGUAGE FIELD',
  'RESEARCH SIGNAL FIELD',
  'OPEN-SOURCE COLLAB / 09',
  'Contribution types flow into public repositories',
  'ACTIVITY TYPE',
  'PUBLIC REPOSITORY',
  'FLOW WIDTH ∝ EVENT COUNT · DASH MOTION = DIRECTION',
  'PUBLIC ADOPTION / 12',
  'Repository health, one glance',
  'FACTS · NO CONTRIBUTION DUPLICATION',
  'REPOSITORY FRESHNESS / DAYS SINCE PUSH',
  'REPOSITORY SNAPSHOT',
  'LANGUAGE MOSAIC / CODE BYTES',
  'STAR + RELEASE TRACE',
  'RECENT RELEASE TICKS',
  'REPOSITORY DISTRIBUTION / 02',
  'Portfolio scale and repository propagation',
  'MAX STARS / REPO',
  'STARS ↔ FORKS / REPOSITORY',
  'Activity runtime · current public event pointers',
  '$ BUILD',
  '$ SHIP',
  '$ CONTRIB',
  '$ MODE',
  'work · release · contribution chronology',
  'Portfolio scale and propagation, one glance',
  'OWNED FACTS · REPOS / STARS / FORKS',
  'STAR DISTRIBUTION / REPOSITORY',
  'ADOPTION SNAPSHOT',
  'STARRED REPOS',
  'FORKED REPOS',
  'STAR SHARE / REPOSITORY',
  'CUMULATIVE STAR TRACE',
  'CURRENT STAR CONSTELLATION',
  'Identity and purpose only · metrics live in their owning domains.',
  '>HOMEPAGE<',
  '>PUBLIC SOURCE<'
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
  const expectedEnglishTickerTokens = [
    canonicalNow.building ? 'BUILDING' : null,
    canonicalNow.shipping ? 'SHIPPING' : null,
    canonicalNow.contributing ? 'CONTRIBUTING' : null
  ].filter(Boolean);
  const expectedChineseTickerTokens = [
    '当前',
    canonicalNow.building ? '构建' : null,
    canonicalNow.shipping ? '发布' : null,
    canonicalNow.contributing ? '协作' : null
  ].filter(Boolean);
  for (const token of expectedEnglishTickerTokens) {
    if (!ticker.includes(token)) fail('live workbench ticker missing ' + token + ' in ' + theme + ' asset');
  }
  for (const token of expectedChineseTickerTokens) {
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
  if (!metrics.includes('REPOSITORY DISTRIBUTION / 02') ||
      !metrics.includes('STARS ↔ FORKS / REPOSITORY')) {
    fail('repository distribution/dumbbell grammar missing in ' + theme + ' metrics asset');
  }

  const metricsZh = read('assets/profile-metrics-zh-' + theme + '.svg');
  if (!metricsZh.includes('仓库分布 / 02') ||
      !metricsZh.includes('STAR ↔ FORK / 仓库')) {
    fail('Chinese repository distribution grammar missing in ' + theme + ' metrics asset');
  }

  const contribution = read('assets/profile-contrib-' + theme + '.svg');
  if (!contribution.includes('CONTRIBUTION TELEMETRY / 03')) {
    fail('contribution telemetry title missing in ' + theme + ' asset');
  }

  const contributionZh = read('assets/profile-contrib-zh-' + theme + '.svg');
  if (!contributionZh.includes('贡献遥测 / 03')) {
    fail('Chinese contribution telemetry title missing in ' + theme + ' asset');
  }

  for (const [stem, enToken, zhToken] of [
    ['capabilities', 'CAPABILITY FIELD / 04', '能力场 / 04'],
    ['terrain', 'CONTRIBUTION TERRAIN / 05', '贡献地形 / 05'],
    ['stars', 'STAR MOMENTUM / 06', 'STAR 趋势 / 06'],
    ['milestones', 'OBJECTIVE MILESTONES / 07', '客观里程碑 / 07'],
    ['topology', 'RESEARCH TOPOLOGY / 08', '研究拓扑 / 08'],
    ['footprint', 'OPEN-SOURCE COLLAB / 09', '开源协作 / 09'],
    ['console', 'LIVE CONSOLE / 10', '实时终端 / 10'],
    ['trajectory', 'ACTIVITY TRAJECTORY / 11', '活动轨迹 / 11'],
    ['observatory', 'PUBLIC ADOPTION / 12', '公开采用 / 12'],
    ['systems', 'SYSTEM LIFECYCLE / 13', '系统生命周期 / 13'],
    ['activity', 'ACTIVITY FLOW / 14', '活动流 / 14'],
    ['name', 'IDENTITY GEOMETRY / 15', '身份几何 / 15'],
    ['publications', 'PUBLICATION CONSTELLATION / 16', '论文星座 / 16'],
    ['navigation', 'DEEP FIELD INDEX', '深空索引']
  ]) {
    if (!read('assets/profile-' + stem + '-' + theme + '.svg').includes(enToken)) {
      fail(stem + ' title missing in ' + theme + ' asset');
    }
    if (!read('assets/profile-' + stem + '-zh-' + theme + '.svg').includes(zhToken)) {
      fail('Chinese ' + stem + ' title missing in ' + theme + ' asset');
    }
  }

  const capability = read('assets/profile-capabilities-' + theme + '.svg');
  const capabilityZh = read('assets/profile-capabilities-zh-' + theme + '.svg');
  if ((capability.match(/<polygon\b/g) || []).length < 8 ||
      !capability.includes('CODE LANGUAGE FIELD') ||
      !capability.includes('RESEARCH SIGNAL FIELD')) {
    fail('capability polar/radar grammar regressed in ' + theme + ' asset');
  }
  if (!capabilityZh.includes('代码语言场') || !capabilityZh.includes('研究信号场')) {
    fail('Chinese capability polar grammar missing in ' + theme + ' asset');
  }

  const footprint = read('assets/profile-footprint-' + theme + '.svg');
  const footprintZh = read('assets/profile-footprint-zh-' + theme + '.svg');
  if (!footprint.includes('OPEN-SOURCE COLLAB / 09') ||
      !footprint.includes('SELECTED HIGH-SIGNAL VIEW') ||
      !footprint.includes('FLOW WIDTH ∝ DISPLAYED EVENT COUNT') ||
      !/C\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?/.test(footprint)) {
    fail('open-source alluvial grammar regressed in ' + theme + ' asset');
  }
  if (!footprintZh.includes('开源协作 / 09') ||
      !footprintZh.includes('精选高信号视图') ||
      !footprintZh.includes('流宽 ∝ 已展示事件数量')) {
    fail('Chinese open-source alluvial grammar missing in ' + theme + ' asset');
  }

  const flowRoot = footprint.match(/^<svg\b[^>]*>/)?.[0] || '';
  if (!flowRoot.includes('data-flow-scope="adaptive-selected"')) {
    fail('open-source flow lost adaptive-selected scope metadata in ' + theme);
  }
  const flowMeta = {
    commits: Number(flowRoot.match(/data-flow-commits="(\d+)"/)?.[1] || -1),
    pullRequests: Number(flowRoot.match(/data-flow-pull-requests="(\d+)"/)?.[1] || -1),
    reviews: Number(flowRoot.match(/data-flow-reviews="(\d+)"/)?.[1] || -1)
  };
  for (const key of ['commits','pullRequests','reviews']) {
    if (flowMeta[key] !== selectedOpenSourceFlowTotals[key]) {
      fail(
        'open-source flow source total must equal displayed adaptive selection in ' +
        theme + ' for ' + key + ': ' + flowMeta[key] +
        ' != ' + selectedOpenSourceFlowTotals[key]
      );
    }
  }

  const observatory = read('assets/profile-observatory-' + theme + '.svg');
  const observatoryZh = read('assets/profile-observatory-zh-' + theme + '.svg');
  for (const token of ['STAR DISTRIBUTION / REPOSITORY', 'ADOPTION SNAPSHOT', 'STAR SHARE / REPOSITORY']) {
    if (!observatory.includes(token)) fail('repository observatory lost owned panel: ' + token + ' in ' + theme);
  }
  const starHistoryLength = Array.isArray(data.stars?.history) ? data.stars.history.length : 0;
  const expectedStarPanel = starHistoryLength > 1 ? 'CUMULATIVE STAR TRACE' : 'CURRENT STAR CONSTELLATION';
  const expectedStarPanelZh = starHistoryLength > 1 ? '累计 STAR 轨迹' : '当前 STAR 星座';
  if (!observatory.includes(expectedStarPanel)) {
    fail('repository observatory star panel does not match available history in ' + theme + ': ' + expectedStarPanel);
  }
  for (const forbidden of ['LANGUAGE', 'DAYS SINCE PUSH', 'RELEASE', 'ACTIVE / 30D', 'CONTRIBUTION / 53 WEEKS', 'COLLAB PRS / 365D', 'TRAJECTORY / CURRENT']) {
    if (observatory.includes(forbidden)) fail('repository observatory crosses information-domain ownership: ' + forbidden + ' in ' + theme);
  }
  for (const token of ['STAR 分布 / 仓库', '采用信号快照', 'STAR 占比 / 仓库']) {
    if (!observatoryZh.includes(token)) fail('Chinese repository observatory lost owned panel: ' + token + ' in ' + theme);
  }
  if (!observatoryZh.includes(expectedStarPanelZh)) {
    fail('Chinese repository observatory star panel does not match available history in ' + theme + ': ' + expectedStarPanelZh);
  }
}

if (!readme.includes('<summary><b>Portfolio timeline</b>')) fail('English Portfolio timeline must use progressive disclosure');
if (!readmeZh.includes('<summary><b>作品时间轴</b>')) fail('Chinese Portfolio timeline must use progressive disclosure');
if (/^##\s+(?:Galaxy Portfolio|Research Atlas|Systems|Observatory|Long View)\s*$/m.test(readme)) fail('legacy English top-level domain survived IA consolidation');
if (/^##\s+(?:银河作品集|研究图谱|系统|观测台|长期索引|开源)\s*$/m.test(readmeZh)) fail('legacy Chinese top-level domain survived IA consolidation');
if (!readme.includes('<summary><b>Project notes</b>')) fail('English project evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>项目说明</b>')) fail('Chinese project evidence must use progressive disclosure');
if (!readme.includes('<summary><b>Activity evidence</b>')) fail('English activity evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>活动证据</b>')) fail('Chinese activity evidence must use progressive disclosure');
if (!readme.includes('profile-systems-light.svg')) fail('English README system constellation missing');
if (!readmeZh.includes('profile-systems-zh-light.svg')) fail('Chinese README system constellation missing');
if (!readme.includes('profile-activity-light.svg')) fail('English README activity flow missing');
if (!readmeZh.includes('profile-activity-zh-light.svg')) fail('Chinese README activity flow missing');
const introEn = readme.slice(0, Math.max(0, readme.search(/^##\s+/m)));
const introZh = readmeZh.slice(0, Math.max(0, readmeZh.search(/^##\s+/m)));
if (!introEn.includes('profile-name-light.svg')) fail('English intro identity geometry missing');
if (!introZh.includes('profile-name-zh-light.svg')) fail('Chinese intro identity geometry missing');
if (!readme.includes('profile-navigation-light.svg')) fail('English README visual navigation missing');
if (!readmeZh.includes('profile-navigation-zh-light.svg')) fail('Chinese README visual navigation missing');
if (!readme.includes('profile-observatory-light.svg')) fail('English README profile observatory missing');
if (!readmeZh.includes('profile-observatory-zh-light.svg')) fail('Chinese README profile observatory missing');
if (!readme.includes('<summary><b>Repository analytics</b>')) fail('English repository analytics disclosure missing');
if (!readmeZh.includes('<summary><b>仓库分析</b>')) fail('Chinese repository analytics disclosure missing');
if (!readme.includes('<summary><b>Contribution analysis</b>')) fail('English Activity contribution disclosure missing');
if (!readmeZh.includes('<summary><b>贡献分析</b>')) fail('Chinese Activity contribution disclosure missing');
if (!readme.includes('<summary><b>Capability field</b>')) fail('English Research capability disclosure missing');
if (!readmeZh.includes('<summary><b>能力场</b>')) fail('Chinese Research capability disclosure missing');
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

const defaultDomainGrammar = Object.fromEntries(
  domainVisualContracts
    .filter(contract => contract.domain !== 'long')
    .map(contract => [
      contract.domain === 'open' ? 'openSource' : contract.domain,
      [contract.stem, contract.visual, contract.motion]
    ])
);

for (const theme of ['light', 'dark']) {
  const visualGrammars = new Set();
  const motionGrammars = new Set();

  for (const [domain, [stem, expectedVisual, expectedMotion]] of Object.entries(defaultDomainGrammar)) {
    const asset = read('assets/profile-' + stem + '-' + theme + '.svg');
    const visual = asset.match(/data-visual-grammar="([^"]+)"/)?.[1] || '';
    const motion = asset.match(/data-motion-grammar="([^"]+)"/)?.[1] || '';

    if (visual !== expectedVisual) {
      fail(domain + ' visual grammar drifted in ' + theme + ': ' + visual + ' != ' + expectedVisual);
    }
    if (motion !== expectedMotion) {
      fail(domain + ' motion grammar drifted in ' + theme + ': ' + motion + ' != ' + expectedMotion);
    }
    if (visualGrammars.has(visual)) {
      fail('default domain visual grammar duplicated in ' + theme + ': ' + visual);
    }
    if (motionGrammars.has(motion)) {
      fail('default domain motion grammar duplicated in ' + theme + ': ' + motion);
    }

    visualGrammars.add(visual);
    motionGrammars.add(motion);
  }

  if (visualGrammars.size !== 5) fail('five unique default visual grammars are required in ' + theme);
  if (motionGrammars.size !== 5) fail('five unique default motion grammars are required in ' + theme);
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

const canonicalAchievementAssets = new Set(
  (Array.isArray(data.achievements) ? data.achievements : [])
    .map(item => String(item?.imageUrl || '').trim())
    .filter(Boolean)
);

for (const [locale, source] of readmes) {
  const localImageSources = [...source.matchAll(/<(?:img|source)[^>]+(?:src|srcset)="([^"]+)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&'));

  for (const imageSource of localImageSources) {
    if (!imageSource.startsWith('./assets/')) {
      const officialAchievementBadge = canonicalAchievementAssets.has(imageSource);
      if (!nativeWorkflowBadgePattern.test(imageSource) && !officialAchievementBadge) {
        fail(locale + ' README image source must be repository-local, an approved Shields identity badge, a canonical live GitHub achievement asset, or the native updater badge: ' + imageSource);
      }
      continue;
    }

    const file = imageSource.replace(/^\.\//, '');
    if (!exists(file)) {
      fail(locale + ' README references a missing local asset: ' + file);
    }
  }
}

for (const [locale, source] of readmes) {
  const achievementBlock = generatedMarkerBlock(source, 'achievement_wall');
  const outsideAchievements = source.replace(
    /<!-- achievement_wall starts -->[\s\S]*?<!-- achievement_wall ends -->/,
    ''
  );

  for (const asset of canonicalAchievementAssets) {
    if (outsideAchievements.includes(asset) || outsideAchievements.includes(asset.replaceAll('&', '&amp;'))) {
      fail(locale + ' canonical GitHub achievement assets must be confined to the Achievement wall');
    }
  }

  for (const image of achievementBlock.matchAll(/<img\b[^>]+src="([^"]+)"[^>]*>/g)) {
    const imageUrl = String(image[1] || '').replaceAll('&amp;', '&');
    if (!canonicalAchievementAssets.has(imageUrl)) {
      fail(locale + ' Achievement wall contains a non-canonical badge asset: ' + imageUrl);
    }
    if (!/\bwidth="64"/.test(image[0]) || !/\bheight="64"/.test(image[0])) {
      fail(locale + ' GitHub achievement badge must preserve the native 64×64 presentation size');
    }
  }
}

for (const theme of ['light', 'dark']) {
  const nav = read('assets/profile-navigation-' + theme + '.svg');
  if (!nav.includes('data-visual-grammar="field-index"') ||
      !nav.includes('data-motion-grammar="index-trace"')) {
    fail('navigation must remain a deep-field index in ' + theme);
  }
  if (/type="rotate"|READING ORBIT/.test(nav)) {
    fail('navigation regressed to orbital UI in ' + theme);
  }
}

const defaultArtDirectionAssets = [
  'header',
  'galaxy',
  'research',
  'systems',
  'footprint',
  'observatory',
  'activity',
  'archive'
];
const premiumSpectrum = [
  '#355f9b',
  '#6ea6ff',
  '#8ed8ff',
  '#5faec4',
  '#635f98',
  '#4a4c8b'
];

for (const theme of ['light', 'dark']) {
  for (const stem of defaultArtDirectionAssets) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg').toLowerCase();
    if (!source.includes('data-art-direction="' + PROFILE_ART_DIRECTION + '"')) {
      fail('art-direction metadata missing for ' + stem + ' in ' + theme + ': expected ' + PROFILE_ART_DIRECTION);
    }
    const accentCount = premiumSpectrum.filter(color => source.includes(color)).length;
    if (accentCount < 2) {
      fail('default surface regressed to monochrome-only rendering: ' + stem + ' in ' + theme);
    }
  }

  const header = read('assets/profile-header-' + theme + '.svg');
  const headerLower = header.toLowerCase();
  const prominentGalaxies = (header.match(/data-cosmic-scale="galaxy"/g) || []).length;
  const deepFieldObjects = (header.match(/data-deep-field-object=/g) || []).length;
  if (prominentGalaxies < 7) {
    fail('hero must preserve at least 7 prominent multi-morphology galaxies in ' + theme);
  }
  if (deepFieldObjects < 48) {
    fail('hero must preserve a populated deep field with at least 48 distant galaxies in ' + theme);
  }
  for (const morphology of ['spiral', 'edge-on', 'elliptical', 'irregular']) {
    if (!header.includes('data-galaxy-morphology="' + morphology + '"')) {
      fail('hero lost galaxy morphology ' + morphology + ' in ' + theme);
    }
  }
  for (const morphology of ['compact', 'edge-on', 'elliptical', 'irregular']) {
    if (!header.includes('data-deep-field-object="' + morphology + '"')) {
      fail('hero deep field lost distant morphology ' + morphology + ' in ' + theme);
    }
  }
  if ((header.match(/data-galaxy-render="asymmetric-stellar-dust"/g) || []).length < 2) {
    fail('hero must retain asymmetric stellar-dust spiral structure in ' + theme);
  }
  if (!header.includes('Snell Roundhand') || !header.includes('Segoe Script')) {
    fail('preferred artistic script wordmark stack regressed in ' + theme);
  }
  if (!header.includes('DEEP UNIVERSE') ||
      !header.includes('DEEP FIELD') ||
      !header.includes('NEBULAE') ||
      !header.includes('METEORS') ||
      !header.includes('STELLAR DUST') ||
      (header.match(/data-galaxy-morphology=/g) || []).length < 7) {
    fail('hero cinematic deep-field composition metadata missing in ' + theme);
  }
  if (header.includes('COSMIC WEB') || header.includes('data-cosmic-scale="web"')) {
    fail('hero regressed to diagrammatic cosmic-web lines in ' + theme);
  }
  if (!header.includes('data-cosmic-palette="observational-deep-space"') ||
      !header.includes('data-warm-accent-policy="minor-galaxy-populations"')) {
    fail('hero observational color authority missing in ' + theme);
  }
  for (const required of ['#02040a', '#355f9b', '#6ea6ff', '#8ed8ff', '#f3f7ff']) {
    if (!headerLower.includes(required)) {
      fail('hero missing required observational deep-space color ' + required + ' in ' + theme);
    }
  }
  for (const forbidden of ['#d96df2', '#f39a70', '#e8c56f']) {
    if (headerLower.includes(forbidden)) {
      fail('hero regressed to saturated v17 palette via ' + forbidden + ' in ' + theme);
    }
  }
  if (/<animatetransform\\b[^>]*\\btype="rotate"/i.test(header)) {
    fail('hero galaxy field must not use diagrammatic rotation animation in ' + theme);
  }
  const coolCount = ['#355f9b','#6ea6ff','#8ed8ff','#635f98','#4a4c8b']
    .reduce((sum, token) => sum + (headerLower.split(token).length - 1), 0);
  const warmCount = ['#d5b871','#fff1d6','#b78156','#a9655c','#c99564']
    .reduce((sum, token) => sum + (headerLower.split(token).length - 1), 0);
  if (warmCount > Math.max(20, Math.floor(coolCount * .24))) {
    fail('hero warm galaxy population exceeds observational minority budget in ' + theme);
  }

  const mobileHero = read('assets/profile-header-mobile-' + theme + '.svg');
  const mobileDeepField = (mobileHero.match(/data-deep-field-object=/g) || []).length;
  if ((mobileHero.match(/data-cosmic-scale="galaxy"/g) || []).length < 5 ||
      mobileDeepField < 24 ||
      !mobileHero.includes('data-cosmic-palette="observational-deep-space"')) {
    fail('mobile hero must preserve an independently composed mixed-morphology deep field in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  for (const stem of ['research','systems','footprint','observatory','activity']) {
    const surface = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!surface.includes('data-chrome="editorial-register"')) {
      fail('editorial register chrome missing for ' + stem + ' in ' + theme);
    }
    if (surface.includes('M 26 54 L 26 26 L 54 26') || surface.includes('M 1146 26 L 1174 26 L 1174 54')) {
      fail('legacy HUD corner framing returned for ' + stem + ' in ' + theme);
    }
  }
}

const stripCosmicAtmosphere = source =>
  source.replace(/<!-- cosmic-atmosphere:start -->[\s\S]*?<!-- cosmic-atmosphere:end -->/g, '');

const largeStructuralCircles = (source, threshold = 12) =>
  [...source.matchAll(/<circle\b[^>]*\br="([\d.]+)"/g)]
    .map(match => Number(match[1]))
    .filter(radius => Number.isFinite(radius) && radius > threshold);

for (const theme of ['light','dark']) {
  const systems = read('assets/profile-systems-' + theme + '.svg');
  const footprint = read('assets/profile-footprint-' + theme + '.svg');
  const observatory = read('assets/profile-observatory-' + theme + '.svg');
  const activity = read('assets/profile-activity-' + theme + '.svg');
  const structuralSystems = stripCosmicAtmosphere(systems);
  const structuralActivity = stripCosmicAtmosphere(activity);

  if (largeStructuralCircles(structuralSystems).length) {
    fail('systems regressed to halo-heavy node rendering in ' + theme);
  }
  if (/<rect\b[^>]*rx="10"/.test(footprint)) {
    fail('open-source flow regressed to dashboard cards in ' + theme);
  }
  if ((structuralActivity.match(/<circle\b/g) || []).length > 24) {
    fail('activity regressed to halo-heavy event rendering in ' + theme);
  }
  if ((observatory.match(/<rect\b/g) || []).length > 14) {
    fail('observatory regressed to card-heavy dashboard rendering in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const mobileSystems = read('assets/profile-systems-mobile-' + theme + '.svg');
  const mobileFootprint = read('assets/profile-footprint-mobile-' + theme + '.svg');
  const mobileActivity = read('assets/profile-activity-mobile-' + theme + '.svg');
  const structuralMobileSystems = stripCosmicAtmosphere(mobileSystems);
  const structuralMobileActivity = stripCosmicAtmosphere(mobileActivity);

  if (largeStructuralCircles(structuralMobileSystems).length) {
    fail('mobile systems regressed to halo-heavy rendering in ' + theme);
  }
  if (/<rect\b[^>]*height="16"/.test(mobileFootprint)) {
    fail('mobile open-source view regressed to block progress bars in ' + theme);
  }
  const mobileFootprintRoot = mobileFootprint.match(/^<svg\b[^>]*>/)?.[0] || '';
  const mobileFootprintHeight = Number(
    mobileFootprintRoot.match(/\bheight="([\d.]+)"/)?.[1] || 0
  );
  const selectedCollaborationCount = selectedCollaborationRepositories.size;
  const expectedMobileFootprintHeight = Math.max(
    250,
    166 + Math.max(0, selectedCollaborationCount - 1) * 78 + 58
  );
  if (!mobileFootprintRoot.includes('data-flow-scope="adaptive-selected"')) {
    fail('mobile open-source view lost adaptive-selected scope in ' + theme);
  }
  if (Math.abs(mobileFootprintHeight - expectedMobileFootprintHeight) > .5) {
    fail(
      'mobile open-source height must adapt to selected repository count in ' +
      theme + ': ' + mobileFootprintHeight + ' != ' + expectedMobileFootprintHeight
    );
  }
  if ((structuralMobileActivity.match(/<circle\b/g) || []).length > 10) {
    fail('mobile activity regressed to oversized event markers in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const systems = read('assets/profile-systems-' + theme + '.svg');
  const mobileSystems = read('assets/profile-systems-mobile-' + theme + '.svg');
  const header = read('assets/profile-header-' + theme + '.svg');
  const mobileHeader = read('assets/profile-header-mobile-' + theme + '.svg');
  const archive = read('assets/profile-archive-' + theme + '.svg');

  if (!systems.includes('data-layout="three-column-safe-grid"') ||
      (systems.match(/data-system-lifecycle=/g) || []).length < 3) {
    fail('desktop Systems lost bounded three-column safe grid in ' + theme);
  }
  if (!mobileSystems.includes('data-layout="adaptive-safe-rows"')) {
    fail('mobile Systems lost adaptive row layout in ' + theme);
  }
  if ((header.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
      (header.match(/<animateTransform\b/g) || []).length < 6 ||
      !header.includes('data-deep-field-motion="parallax-drift"') ||
      !header.includes('data-prominent-field-motion="slow-drift"') ||
      (header.match(/data-meteor=/g) || []).length < 5) {
    fail('desktop Hero lost visible layered cinematic deep-space motion in ' + theme);
  }
  if ((mobileHeader.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
      (mobileHeader.match(/<animateTransform\b/g) || []).length < 5 ||
      !mobileHeader.includes('data-deep-field-motion="parallax-drift"') ||
      (mobileHeader.match(/data-meteor=/g) || []).length < 3) {
    fail('mobile Hero lost visible layered cinematic deep-space motion in ' + theme);
  }
  for (const [heroSource, heroLabel] of [
    [header, 'desktop Hero'],
    [mobileHeader, 'mobile Hero']
  ]) {
    if (!heroSource.includes('data-hero-content="identity-only"') ||
        !heroSource.includes('data-hero-fact-scope="identity-and-purpose"') ||
        !heroSource.includes('data-hero-identity-vector="x-zero-aleph-infinity"')) {
      fail(heroLabel + ' lost identity-only semantic contract in ' + theme);
    }
    if (heroSource.includes('data-hero-context-lane=')) {
      fail(heroLabel + ' reintroduced cross-domain context lanes in ' + theme);
    }
    for (const forbidden of [
      'SOURCE REPOS',
      'ACTIVE / 30D',
      'CONTRIBUTIONS / 365D',
      'CODE MIX',
      ' source repos',
      ' languages',
      ' active / 30d',
      ' contributions / 365d'
    ]) {
      if (heroSource.includes(forbidden)) {
        fail(heroLabel + ' leaks a cross-domain fact: ' + forbidden + ' in ' + theme);
      }
    }
  }
  const longViewContract = domainVisualContracts.find(contract => contract.domain === 'long');
  if (!archive.includes('data-visual-grammar="' + longViewContract.visual + '"') ||
      !archive.includes('data-motion-grammar="' + longViewContract.motion + '"')) {
    fail('Long View portfolio timefield missing in ' + theme);
  }

  const mobileArchive = read('assets/profile-archive-mobile-' + theme + '.svg');
  const portfolioVisuals = [
    [read('assets/profile-galaxy-' + theme + '.svg'), 'Portfolio Galaxy'],
    [systems, 'Portfolio Systems'],
    [mobileSystems, 'Mobile Portfolio Systems'],
    [archive, 'Portfolio timeline'],
    [mobileArchive, 'Mobile Portfolio timeline']
  ];
  const portfolioForbiddenFacts = [
    'LATEST PUSH',
    'LATEST PUBLIC PUSH',
    'ACTIVE/30D',
    'active / 30d',
    'data-system-recent=',
    'data-recent=',
    'COLOR = PRIMARY LANGUAGE',
    'LANGUAGES ·'
  ];
  const portfolioLanguages = [...new Set(
    (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
      .map(repo => String(repo?.language || '').trim())
      .filter(Boolean)
  )];
  for (const [asset, label] of portfolioVisuals) {
    for (const forbidden of portfolioForbiddenFacts) {
      if (asset.includes(forbidden)) fail(label + ' leaked Activity/Research fact: ' + forbidden + ' in ' + theme);
    }
    for (const language of portfolioLanguages) {
      if (asset.includes('>' + language + '<')) {
        fail(label + ' leaked Research technology label: ' + language + ' in ' + theme);
      }
    }
  }
}

for (const theme of ['light','dark']) {
  const header = read('assets/profile-header-' + theme + '.svg');
  const mobileHeader = read('assets/profile-header-mobile-' + theme + '.svg');
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const mobileGalaxy = read('assets/profile-galaxy-mobile-' + theme + '.svg');

  for (const [source, label, domain] of [
    [header, 'desktop Hero', 'hero'],
    [mobileHeader, 'mobile Hero', 'hero'],
    [galaxy, 'desktop Galaxy', 'galaxy'],
    [mobileGalaxy, 'mobile Galaxy', 'galaxy']
  ]) {
    if (!source.includes('data-motion-dna="' + domain + '"') ||
        !source.includes('data-motion-dna-seed=') ||
        !source.includes('data-motion-energy=')) {
      fail(label + ' lost signature-surface Motion DNA in ' + theme);
    }
  }

  const systems = read('assets/profile-systems-' + theme + '.svg');
  const systemsMobile = read('assets/profile-systems-mobile-' + theme + '.svg');
  const archive = read('assets/profile-archive-' + theme + '.svg');
  const archiveMobile = read('assets/profile-archive-mobile-' + theme + '.svg');
  if ((systems.match(/data-system-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0)) ||
      (systemsMobile.match(/data-mobile-system-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0))) {
    fail('Systems lifecycle encoding missing or under-populated in ' + theme);
  }
  if ((archive.match(/data-repo-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0)) ||
      (archiveMobile.match(/data-mobile-repo-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0))) {
    fail('Long View portfolio lifecycle encoding missing or under-populated in ' + theme);
  }

  if (!header.includes('data-visual-grammar="cinematic-deep-field-banner"') ||
      !header.includes('data-motion-grammar="nebula-meteor-parallax"')) {
    fail('Sweet Banner cinematic grammar missing in ' + theme);
  }
  if ((header.match(/data-meteor=/g) || []).length < 1 ||
      !header.includes('data-cosmic-dust="foreground"') ||
      !header.includes('data-hero-core-glow="procedural"') ||
      !header.includes('data-composition-dna="live"')) {
    fail('Sweet Banner lost procedural meteor / dust / composition layers in ' + theme);
  }
  if ((mobileHeader.match(/data-meteor=/g) || []).length < 1 ||
      !mobileHeader.includes('data-cosmic-dust="foreground"') ||
      !mobileHeader.includes('data-composition-dna="live"')) {
    fail('mobile Sweet Banner lost procedural cinematic layers in ' + theme);
  }

  if (!galaxy.includes('data-visual-grammar="live-galaxy-portfolio"') ||
      !galaxy.includes('data-motion-grammar="spiral-rotation-and-pulse"') ||
      !galaxy.includes('data-data-authority="github-live"') ||
      !galaxy.includes('data-galaxy-content="portfolio-only"') ||
      !galaxy.includes('data-galaxy-fact-scope="repository-identity"')) {
    fail('Portfolio Galaxy authority metadata missing in ' + theme);
  }
  const canonicalRepoCount = Array.isArray(data.repositories?.source) ? data.repositories.source.length : 0;
  const minimumProjectNodes = Math.min(4, Math.max(1, canonicalRepoCount));
  if ((galaxy.match(/data-galaxy-arm=/g) || []).length !== 4 ||
      (galaxy.match(/data-galaxy-data-node=/g) || []).length < minimumProjectNodes ||
      !galaxy.includes('data-galaxy-rotation="slow-spiral"')) {
    fail('Portfolio Galaxy must preserve four project orbits with live repository nodes in ' + theme);
  }
  if (!galaxy.includes('data-galaxy-structure="' + domainVisualManifest.galaxy.structure + '"') ||
      !galaxy.includes('data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '"') ||
      !galaxy.includes('data-galaxy-core="' + domainVisualManifest.galaxy.core + '"') ||
      (galaxy.match(/data-galaxy-dust-lane=/g) || []).length !== Number(domainVisualManifest.galaxy.dustLanes || 0)) {
    fail('Portfolio Galaxy lost restrained physical spiral structure in ' + theme);
  }
  for (const sector of ['ORBIT 01','ORBIT 02','ORBIT 03','ORBIT 04']) {
    if (!galaxy.includes('>' + sector + '<')) {
      fail('Portfolio Galaxy lost project orbit ' + sector + ' in ' + theme);
    }
  }
  for (const forbidden of ['>RESEARCH<','>SYSTEMS<','>STACK<','>IMPACT<',' contributions<',' stars<',' collab repos<',' recent PRs<','% code<']) {
    if (galaxy.includes(forbidden)) fail('Portfolio Galaxy leaked cross-domain fact: ' + forbidden + ' in ' + theme);
  }
  if (!mobileGalaxy.includes('data-mobile-surface="galaxy"') ||
      !mobileGalaxy.includes('data-galaxy-content="portfolio-only"') ||
      (mobileGalaxy.match(/data-mobile-galaxy-arm=/g) || []).length !== 4) {
    fail('mobile Portfolio Galaxy lost four-orbit project composition in ' + theme);
  }
  if (!mobileGalaxy.includes('data-galaxy-structure="' + domainVisualManifest.galaxy.structure + '"') ||
      !mobileGalaxy.includes('data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '"') ||
      !mobileGalaxy.includes('data-galaxy-core="' + domainVisualManifest.galaxy.core + '"') ||
      (mobileGalaxy.match(/data-galaxy-dust-lane=/g) || []).length !== Number(domainVisualManifest.galaxy.dustLanes || 0)) {
    fail('mobile Portfolio Galaxy lost restrained physical spiral structure in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const depth = read('assets/profile-contrib3d-' + theme + '.svg');
  const mobileDepth = read('assets/profile-contrib3d-mobile-' + theme + '.svg');
  if (!depth.includes('data-visual-grammar="isometric-contribution-field"') ||
      !depth.includes('data-motion-grammar="isometric-scan"') ||
      !depth.includes('data-depth-authority="github-calendar"')) {
    fail('3D contribution field authority missing in ' + theme);
  }
  if ((depth.match(/data-depth-bar="1"/g) || []).length < 10 ||
      !depth.includes('data-isometric-grid="53x7"') ||
      !depth.includes('data-depth-scan="1"')) {
    fail('3D contribution field lost real 53x7 depth geometry in ' + theme);
  }
  if (!mobileDepth.includes('data-mobile-surface="contrib3d"') ||
      !mobileDepth.includes('data-isometric-grid="53x7"')) {
    fail('mobile 3D contribution field lost 53x7 authority in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const handoffGrammars = new Set();
  const domainMotionGrammars = new Set();
  for (const contract of domainVisualContracts) {
    const surface = read('assets/profile-' + contract.stem + '-' + theme + '.svg');
    if (!surface.includes('data-handoff-signature="' + contract.domain + '"') ||
        !surface.includes('data-handoff-grammar="' + contract.handoff + '"')) {
      fail('embedded handoff signature drifted for ' + contract.stem + ' in ' + theme);
    }
    if (!surface.includes('data-motion-dna="' + contract.domain + '"') ||
        !surface.includes('data-motion-dna-seed=') ||
        !surface.includes('data-motion-energy=')) {
      fail('data-derived motion DNA missing for ' + contract.stem + ' in ' + theme);
    }
    if (!surface.includes('data-domain-register="' + contract.domain + '"')) {
      fail(contract.stem + ' desktop lost editorial register in ' + theme);
    }
    handoffGrammars.add(contract.handoff);
    domainMotionGrammars.add(contract.motion);
  }
  if (handoffGrammars.size !== domainVisualContracts.length) {
    fail('embedded handoff signatures repeated a visual grammar in ' + theme);
  }
  if (domainMotionGrammars.size !== domainVisualContracts.length) {
    fail('domain cosmic motions repeated a visual grammar in ' + theme);
  }
}


for (const theme of ['light','dark']) {
  const hero = read('assets/profile-header-' + theme + '.svg');
  const mobileHero = read('assets/profile-header-mobile-' + theme + '.svg');
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const mobileGalaxy = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  for (const [source, name, minLayers] of [
    [hero, 'desktop Hero', 2],
    [mobileHero, 'mobile Hero', 2],
    [galaxy, 'desktop Galaxy', 1],
    [mobileGalaxy, 'mobile Galaxy', 1]
  ]) {
    if ((source.match(/data-nebula-parallax="visible"/g) || []).length < minLayers ||
        !source.includes('<animateTransform')) {
      fail(name + ' nebula must visibly drift with transform parallax in ' + theme);
    }
  }
}

for (const theme of ['light','dark']) {
  const heroHorizon = read('assets/profile-horizon-' + theme + '.svg');
  const galaxyHorizon = read('assets/profile-galaxy-horizon-' + theme + '.svg');

  for (const [source, label, variant] of [
    [heroHorizon, 'Hero Event Horizon', 'hero'],
    [galaxyHorizon, 'Galaxy Event Horizon', 'galaxy']
  ]) {
    if (!source.includes('data-visual-grammar="event-horizon-transition"') ||
        !source.includes('data-motion-grammar="contour-morph"') ||
        !source.includes('data-event-horizon-style="signal-shaped-v' + PROFILE_RENDER_CONTRACT + '"') ||
        !source.includes('data-event-horizon-variant="' + variant + '"') ||
        !source.includes('data-composition-dna="live"') ||
        !source.includes('data-transition-particles="signal-derived"')) {
      fail(label + ' lost signal-shaped live wave contract in ' + theme);
    }
    if ((source.match(/<animate attributeName="d"/g) || []).length < 3) {
      fail(label + ' lost contour morph layers in ' + theme);
    }
  }
}

if (transitionPolicy.standalonePanels !== 'cosmic-continuum' ||
    transitionPolicy.style !== 'event-horizon-plus-domain-cosmic-continuum' ||
    transitionPolicy.heroExit !== 'hero-event-horizon' ||
    transitionPolicy.galaxyExit !== 'galaxy-event-horizon' ||
    transitionPolicy.domainBoundary !== 'animated-cosmic-horizon') {
  fail('profile transition policy drifted from v54 layered cosmic-continuum authority');
}

for (const theme of ['light','dark']) {
  const continuumContracts = [
    ['research-horizon','research','spectral-residue-flow'],
    ['open-horizon','open','stellar-current-flow'],
    ['activity-horizon','activity','meteor-crossing-flow'],
    ['adoption-horizon','adoption','observatory-lens-flow']
  ];
  const seenMotions = new Set();
  for (const [stem, variant, motion] of continuumContracts) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!source.includes('data-visual-grammar="cosmic-domain-continuum"') ||
        !source.includes('data-motion-grammar="' + motion + '"') ||
        !source.includes('data-cosmic-continuum="true"') ||
        !source.includes('data-continuum-variant="' + variant + '"') ||
        !source.includes('data-volumetric-nebula=')) {
      fail(stem + ' lost its distinct v54 cosmic continuum contract in ' + theme);
    }
    seenMotions.add(motion);
  }
  if (seenMotions.size !== continuumContracts.length) {
    fail('cosmic domain transitions collapsed onto repeated motion grammar in ' + theme);
  }
}

for (const [locale, source] of readmes) {
  const heroStem = locale === 'zh' ? 'profile-horizon-zh-' : 'profile-horizon-';
  const galaxyStem = locale === 'zh'
    ? 'profile-galaxy-horizon-zh-'
    : 'profile-galaxy-horizon-';

  if (!source.includes(heroStem) || !source.includes(galaxyStem)) {
    fail(locale + ' README lost Event Horizon tonal separators');
  }
  for (const stem of ['research-horizon','open-horizon','activity-horizon','adoption-horizon']) {
    const expected = locale === 'zh'
      ? 'profile-' + stem + '-zh-'
      : 'profile-' + stem + '-';
    if (!source.includes(expected)) {
      fail(locale + ' README lost cosmic domain transition: ' + stem);
    }
  }
  if (source.includes('profile-transition-')) {
    fail(locale + ' README must not contain generic standalone transition surfaces');
  }

  const hardTopLevelBreaks = locale === 'zh'
    ? ['---\n\n## 作品','---\n\n## 研究与技术','---\n\n## 开源协作','---\n\n## 活动','---\n\n## 公开采用']
    : ['---\n\n## Portfolio','---\n\n## Research & Technology','---\n\n## Open Source Collaboration','---\n\n## Activity','---\n\n## Public Adoption'];
  for (const token of hardTopLevelBreaks) {
    if (source.includes(token)) {
      fail(locale + ' README retained a hard top-level thematic break: ' + token);
    }
  }
}

const assertAnimatedStarfield = (source, name, minStars = 8) => {
  if (!source.includes('data-animated-starfield="parallax-3-layer"')) {
    fail(name + ' lost the shared animated starfield primitive');
    return;
  }
  if ((source.match(/data-star-layer=/g) || []).length < 3) {
    fail(name + ' must keep three parallax star layers');
  }
  if ((source.match(/data-animated-star="1"/g) || []).length < minStars) {
    fail(name + ' animated star population fell below ' + minStars);
  }
  if ((source.match(/<animateTransform\b/g) || []).length < 3) {
    fail(name + ' starfield lost three-layer drift animation');
  }
};

const canonicalFocus = data.visualModel?.focus || {};
if (canonicalFocus.policy !== 'relative-domain-energy-v1') {
  fail('canonical visual focus policy missing or stale');
}
const canonicalFocusWeights =
  canonicalFocus.weights && typeof canonicalFocus.weights === 'object'
    ? canonicalFocus.weights
    : {};
for (const contract of domainVisualContracts) {
  const weight = Number(canonicalFocusWeights[contract.domain]);
  if (!Number.isFinite(weight) || weight < .52 || weight > 1) {
    fail('canonical focus weight invalid for ' + contract.domain);
  }
}

for (const theme of ['light','dark']) {
  const nav = read('assets/profile-navigation-' + theme + '.svg');
  const navMobile = read('assets/profile-navigation-mobile-' + theme + '.svg');
  if (!nav.includes('data-detail-cosmic-field="navigation"') ||
      !nav.includes('data-navigation-cosmic-field="filament-trace"') ||
      !nav.includes('<animateMotion')) {
    fail('desktop navigation lost deep-field cosmic filament motion in ' + theme);
  }
  if (!navMobile.includes('data-detail-cosmic-field="navigation-mobile"') ||
      !navMobile.includes('data-navigation-cosmic-field="filament-trace-mobile"') ||
      !navMobile.includes('<animateMotion')) {
    fail('mobile navigation lost deep-field cosmic filament motion in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const fullCosmicSurfaces = [
    ['header', read('assets/profile-header-' + theme + '.svg')],
    ['header-mobile', read('assets/profile-header-mobile-' + theme + '.svg')],
    ['galaxy', read('assets/profile-galaxy-' + theme + '.svg')],
    ['galaxy-mobile', read('assets/profile-galaxy-mobile-' + theme + '.svg')],
    ...domainVisualContracts.flatMap(contract => [
      [contract.stem, read('assets/profile-' + contract.stem + '-' + theme + '.svg')],
      [contract.stem + '-mobile', read('assets/profile-' + contract.stem + '-mobile-' + theme + '.svg')]
    ])
  ];
  for (const [label, source] of fullCosmicSurfaces) {
    if (!source.includes('data-volumetric-nebula=') ||
        !source.includes('data-nebula-motion="turbulence-drift-breathe"') ||
        !source.includes('<feTurbulence') ||
        !source.includes('<feDisplacementMap')) {
      fail(label + ' lost v54 animated volumetric nebula infrastructure in ' + theme);
    }
  }

  for (const stem of [
    'research-mosaic','cadence','metrics','capabilities','contrib3d','terrain',
    'trajectory','stars','milestones','topology','console','name','publications'
  ]) {
    const detail = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!detail.includes('data-detail-cosmic-field="' + stem + '"') ||
        !detail.includes('data-cosmic-role="secondary"')) {
      fail(stem + ' lost secondary cosmic field in ' + theme);
    }
  }
  const mobileDepth = read('assets/profile-contrib3d-mobile-' + theme + '.svg');
  if (!mobileDepth.includes('data-detail-cosmic-field="contrib3d-mobile"')) {
    fail('mobile contrib3d lost secondary cosmic field in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const galaxyMobile = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  const strongNebula = source => source.match(
    /data-volumetric-nebula="galaxy"[^>]*data-nebula-intensity="([\d.]+)"[^>]*data-nebula-motion-amplitude="([\d.]+)"[^>]*data-nebula-duration-scale="([\d.]+)"/
  );
  for (const [label, source, minIntensity, minAmplitude, maxDuration] of [
    ['desktop Galaxy', galaxy, 1.14, 1.20, .76],
    ['mobile Galaxy', galaxyMobile, 1.06, .98, .80]
  ]) {
    const match = strongNebula(source);
    if (!match ||
        Number(match[1]) < minIntensity ||
        Number(match[2]) < minAmplitude ||
        Number(match[3]) > maxDuration) {
      fail(label + ' cosmic motion strength regressed in ' + theme);
    }
  }

  const systems = read('assets/profile-systems-' + theme + '.svg');
  if (!systems.includes('data-lifecycle-traveling-beacon=') ||
      !systems.includes('<animateMotion')) {
    fail('Systems lost traveling constellation lifecycle beacons in ' + theme);
  }

  const activity = read('assets/profile-activity-' + theme + '.svg');
  if (!activity.includes('data-chronology-comet="work"') ||
      !activity.includes('data-chronology-comet="release"') ||
      !activity.includes('stroke-dashoffset')) {
    fail('Activity lost meteor chronology current in ' + theme);
  }

  const nav = read('assets/profile-navigation-' + theme + '.svg');
  if (!nav.includes('data-navigation-cosmic-field="filament-trace"') ||
      (nav.match(/<animateMotion\b/g) || []).length < 2) {
    fail('Navigation cosmic filament field became too static in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  assertAnimatedStarfield(read('assets/profile-header-' + theme + '.svg'), 'desktop Hero ' + theme, 200);
  assertAnimatedStarfield(read('assets/profile-header-mobile-' + theme + '.svg'), 'mobile Hero ' + theme, 100);
  assertAnimatedStarfield(read('assets/profile-galaxy-' + theme + '.svg'), 'desktop Galaxy ' + theme, 160);
  assertAnimatedStarfield(read('assets/profile-galaxy-mobile-' + theme + '.svg'), 'mobile Galaxy ' + theme, 90);

  for (const contract of domainVisualContracts) {
    const desktop = read('assets/profile-' + contract.stem + '-' + theme + '.svg');
    const mobile = read('assets/profile-' + contract.stem + '-mobile-' + theme + '.svg');
    const expectedFocus = Number(canonicalFocusWeights[contract.domain]).toFixed(3);
    if (!desktop.includes('data-atmosphere-animated="true"') ||
        !desktop.includes('data-atmosphere-motion="' + contract.atmosphereMotion + '"') ||
        !desktop.includes('data-visual-focus-weight="' + expectedFocus + '"')) {
      fail(contract.stem + ' desktop atmosphere lost canonical focus-aware ' + contract.atmosphereMotion + ' profile in ' + theme);
    }
    if (!mobile.includes('data-atmosphere-animated="true"') ||
        !mobile.includes('data-atmosphere-motion="' + contract.atmosphereMotion + '"') ||
        !mobile.includes('data-visual-focus-weight="' + expectedFocus + '"')) {
      fail(contract.stem + ' mobile atmosphere lost canonical focus-aware ' + contract.atmosphereMotion + ' profile in ' + theme);
    }
    if (contract.atmosphere === 'signal-nebula') {
      for (const [surface, label] of [[desktop, 'desktop'], [mobile, 'mobile']]) {
        if ((surface.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
            !surface.includes('<animateTransform')) {
          fail(contract.stem + ' ' + label + ' signal nebula lost visible parallax drift in ' + theme);
        }
      }
    }
    assertAnimatedStarfield(desktop, contract.stem + ' desktop atmosphere ' + theme, contract.desktopStars);
    assertAnimatedStarfield(mobile, contract.stem + ' mobile atmosphere ' + theme, contract.mobileStars);
  }
}

const forbiddenExternalWidgets = [
  'github-readme-stats',
  'github-profile-trophy',
  'readme-typing-svg',
  'streak-stats',
  'visitor-badge',
  'komarev.com',
  'img.shields.io'
];

for (const [locale, source] of readmes) {
  for (const token of forbiddenExternalWidgets) {
    if (source.toLowerCase().includes(token)) {
      fail(locale + ' third-party profile widget returned: ' + token);
    }
  }


  const contributorEvidenceBlock = generatedMarkerBlock(source, 'contributor_projects');
  for (const forbidden of ['★ ', '⑂ ', 'Python ·', 'Rust ·', 'TypeScript ·', 'JavaScript ·']) {
    if (contributorEvidenceBlock.includes(forbidden)) {
      fail(locale + ' external contributor evidence leaks non-collaboration project facts: ' + forbidden);
    }
  }

  const contributorMatch = source.match(
    /<!-- contributor_projects starts -->([\s\S]*?)<!-- contributor_projects ends -->/
  );
  if (contributorMatch) {
    const hrefs = [...contributorMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const expectedRepositories = Array.isArray(data.visualModel?.selection?.contributorProjects)
      ? data.visualModel.selection.contributorProjects
      : [];
    if (hrefs.length !== expectedRepositories.length) {
      fail(locale + ' External contributor portfolio must match adaptive selection view-model');
    }
    for (const repository of expectedRepositories) {
      const expectedHref = 'https://github.com/' + repository;
      if (!hrefs.includes(expectedHref)) {
        fail(locale + ' External contributor portfolio missing selected repository: ' + repository);
      }
    }
    const internal = new Set(
      (data.contributions?.collaboration?.contributorPortfolio?.internalNamespaces || [])
        .map(value => String(value || '').toLowerCase())
    );
    for (const href of hrefs) {
      const match = href.match(/^https:\/\/github\.com\/([^/]+)\/([^/?#]+)(?:$|[?#])/);
      if (!match) {
        fail(locale + ' External contributor portfolio must link to a canonical GitHub repository: ' + href);
        continue;
      }
      if (internal.has(match[1].toLowerCase()) || contributorNamespaceIsInternal(match[1])) {
        fail(locale + ' External contributor portfolio leaked an internal namespace: ' + href);
      }
    }
  }

  const selectedSystemsMatch = source.match(
    /<!-- selected_systems starts -->([\s\S]*?)<!-- selected_systems ends -->/
  );
  if (selectedSystemsMatch) {
    const metadataRows = [...selectedSystemsMatch[1].matchAll(/<p><sub>([^<]*)<\/sub><\/p>/g)]
      .map(match => match[1]);
    const repoLanguages = [...new Set(
      (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
        .map(repo => String(repo?.language || '').trim())
        .filter(Boolean)
    )];
    for (const row of metadataRows) {
      for (const language of repoLanguages) {
        if (row.split(' · ').includes(language)) {
          fail(locale + ' Portfolio repository details leaked Research technology metadata: ' + language);
        }
      }
    }
  }

  const collaborationMatch = source.match(
    /<!-- collaboration_stream starts -->([\s\S]*?)<!-- collaboration_stream ends -->/
  );
  if (collaborationMatch) {
    const hrefs = [...collaborationMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const links = hrefs.length;
    const expectedLinks = Array.isArray(data.visualModel?.selection?.collaborationPullRequests)
      ? data.visualModel.selection.collaborationPullRequests.length
      : 0;
    if (links !== expectedLinks) {
      fail(locale + ' Collaboration evidence must match adaptive selection view-model');
    }
    if (Number(state.collaborationEvidenceCount || 0) !== links) {
      fail(locale + ' Collaboration evidence link count must match profile state');
    }
    const collaborationRepositories = hrefs.map(href => {
      const match = href.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/\d+/);
      return match?.[1] || '';
    }).filter(Boolean);
    if (new Set(collaborationRepositories).size !== collaborationRepositories.length) {
      fail(locale + ' Collaboration evidence must contain at most one representative PR per repository');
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
    const selectedNames = Array.isArray(data.visualModel?.selection?.systems)
      ? data.visualModel.selection.systems
      : [];
    const selectedReposByName = new Map(
      (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
        .map(repo => [repo.name, repo])
    );
    for (const name of selectedNames) {
      const repo = selectedReposByName.get(name);
      if (!repo?.url || !selectedMatch[1].includes('href="' + repo.url + '"')) {
        fail(locale + ' Selected Systems is missing adaptive repository: ' + name);
      }
    }
    if (selectedMatch[1].includes('Public source repository.')) {
      fail(locale + ' Selected Systems contains placeholder prose');
    }
  }
}

const chipMarkers = [
  'profile_identity',
  'current_signal',
  'selected_systems',
  'repository_catalog',
  'contributor_projects',
  'collaboration_stream',
  'activity_stream',
  'publication_stream',
  'writing_stream'
];

const assertGeneratedPillLinks = (source, locale, name) => {
  const start = '<!-- ' + name + ' starts -->';
  const end = '<!-- ' + name + ' ends -->';
  const a = source.indexOf(start);
  const b = source.indexOf(end);
  if (a < 0 || b < a) return;

  const body = source.slice(a + start.length, b);
  for (const match of body.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    const localPill = match[1].includes('./assets/links/');
    const shieldsIdentity =
      name === 'profile_identity' &&
      match[1].includes('https://img.shields.io/static/v1?');
    if (!localPill && !shieldsIdentity) {
      fail(locale + ' generated UI link must use an approved capsule/badge in marker: ' + name);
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
  if (publicationCount === 0 && /profile-publications/.test(publicationBody)) {
    fail(locale + ' publication view must stay hidden when ORCID works are empty');
  }
  if (publicationCount > 0 && !/^###\s+/m.test(publicationBody)) {
    fail(locale + ' publication view missing inside Research despite ORCID works');
  }
  if (publicationCount > 0) {
    const expectedVisual = locale === 'zh'
      ? 'profile-publications-zh-light.svg'
      : 'profile-publications-light.svg';
    if (!publicationBody.includes(expectedVisual)) fail(locale + ' publication constellation missing despite ORCID works');
  }
  const writingBody = generatedMarkerBlock(source, 'writing_stream');
  const writingItems = Array.isArray(data.writing?.items) ? data.writing.items : [];
  const selectedWriting = Array.isArray(data.visualModel?.selection?.writing)
    ? data.visualModel.selection.writing
    : [];
  if (writingItems.length === 0 && /<details\b/.test(writingBody)) {
    fail(locale + ' Recent writing must stay hidden when no feed entries exist');
  }
  if (writingItems.length > 0) {
    if (!/^\s*<details(?:\s+open)?>/m.test(writingBody)) {
      fail(locale + ' Recent writing disclosure missing despite feed entries');
    }
    const hrefs = [...writingBody.matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    if (hrefs.length !== selectedWriting.length) {
      fail(locale + ' Recent writing must match adaptive selection count');
    }
    for (const url of selectedWriting) {
      if (!hrefs.includes(url)) fail(locale + ' Recent writing missing selected URL: ' + url);
    }
  }
}

if (!readme.includes('profile-footprint-light.svg')) fail('English README open-source footprint missing');
if (!readmeZh.includes('profile-footprint-zh-light.svg')) fail('Chinese README open-source footprint missing');
if (Array.isArray(data.achievements) && data.achievements.length > 0) {
  for (const [locale, source] of readmes) {
    const wall = generatedMarkerBlock(source, 'achievement_wall');
    const canonicalAssets = data.achievements
      .map(item => String(item?.imageUrl || '').trim())
      .filter(Boolean);

    if (canonicalAssets.some(url => !/^https:\/\/github\.githubassets\.com\//.test(url))) {
      fail(locale + ' canonical achievement data contains a non-GitHub asset');
    }
    for (const url of canonicalAssets) {
      const renderedUrl = url.replaceAll('&', '&amp;');
      if (!wall.includes('src="' + renderedUrl + '"') && !wall.includes('src="' + url + '"')) {
        fail(locale + ' Achievement wall must render canonical live badge asset: ' + url);
      }
    }

    const renderedAchievementImages = [...wall.matchAll(
      /<img\b[^>]+src="(https:\/\/github\.githubassets\.com\/[^"]+)"[^>]*>/g
    )];
    if (renderedAchievementImages.length !== canonicalAssets.length) {
      fail(locale + ' Achievement wall rendered badge count does not match canonical live data');
    }
    if (/profile-achievements-(?:zh-)?(?:light|dark)\.svg/.test(wall)) {
      fail(locale + ' Achievement wall must not use redrawn local medallion SVGs');
    }
  }
}



if (readme.includes('profile-console-light.svg')) fail('English README must not expose duplicate live console');
if (readmeZh.includes('profile-console-zh-light.svg')) fail('Chinese README must not expose duplicate live console');
if (!readme.includes('## Activity')) fail('English Activity domain heading missing');
if (!readmeZh.includes('## 活动')) fail('Chinese Activity domain heading missing');

if (!/^[a-f0-9]{64}$/.test(String(state.snapshotHash || ''))) {
  fail('.profile-state.json snapshotHash must be SHA-256');
}
if (!Number.isInteger(state.repositoriesChecked) || state.repositoriesChecked < 0) {
  fail('.profile-state.json repositoriesChecked is invalid');
}

if (state.version !== PROFILE_RENDER_CONTRACT) {
  fail('.profile-state.json version must be ' + PROFILE_RENDER_CONTRACT);
}
if (!Number.isInteger(state.externalPullRequests365) || state.externalPullRequests365 < 0) {
  fail('.profile-state.json externalPullRequests365 is invalid');
}
if (!Number.isInteger(state.collaborationEvidenceCount) || state.collaborationEvidenceCount < 0 || state.collaborationEvidenceCount > viewCapacity.collaborationPullRequests) {
  fail('.profile-state.json collaborationEvidenceCount is invalid');
}
if (!Number.isInteger(state.contributorProjectCount) || state.contributorProjectCount < 0) {
  fail('.profile-state.json contributorProjectCount is invalid');
}
if (!Number.isInteger(state.contributorPortfolioCount) || state.contributorPortfolioCount < 0 || state.contributorPortfolioCount > viewCapacity.contributorProjects) {
  fail('.profile-state.json contributorPortfolioCount is invalid');
}
if (!Number.isInteger(state.contributorSearchTotal) || state.contributorSearchTotal < 0) {
  fail('.profile-state.json contributorSearchTotal is invalid');
}
if (state.collaborationEvidenceCount > state.externalPullRequests365) {
  fail('.profile-state.json collaborationEvidenceCount cannot exceed aggregate externalPullRequests365');
}
if (hasCanonicalContribution && state.collaborationEvidenceCount < 1) {
  fail('canonical now.contributing exists without collaboration evidence');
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
if (workflow.includes('repository_dispatch:')) {
  fail('event-driven repository_dispatch must remain removed');
}
if (exists('vercel.json') || exists('api/github-webhook.js')) {
  fail('external webhook/Vercel artifacts must remain removed');
}

if (data.schemaVersion !== PROFILE_DATA_SCHEMA_VERSION) fail('profile-data.json schemaVersion must match composition contract');
if (!/^[a-f0-9]{64}$/.test(String(data.snapshotHash || ''))) fail('profile-data.json snapshotHash must be SHA-256');
if (!data.identity?.login) fail('profile-data.json identity.login is missing');
if (!String(data.identity?.createdAt || '').trim()) fail('profile-data.json identity.createdAt is missing');
if (!Array.isArray(data.repositories?.source)) fail('profile-data.json repositories.source must be an array');
for (const [index, repo] of (Array.isArray(data.repositories?.source) ? data.repositories.source : []).entries()) {
  if (!String(repo?.createdAt || '').trim()) fail('profile-data.json repositories.source[' + index + '].createdAt is missing');
}
if (!Array.isArray(data.languages)) fail('profile-data.json languages must be an array');
if (!data.visualModel?.languageColorAuthority?.source ||
    !data.visualModel?.languageColorAuthority?.colors ||
    typeof data.visualModel.languageColorAuthority.colors !== 'object') {
  fail('profile-data.json language color authority is missing');
}
if (!Array.isArray(data.researchSignals)) fail('profile-data.json researchSignals must be an array');
if (data.visualModel?.selection?.policy !== 'adaptive-coverage-v1') {
  fail('profile-data.json must expose adaptive selection policy');
}
for (const key of ['systems','languages','researchSignals','recentRepositories','contributorProjects','collaborationRepositories','collaborationPullRequests','releases','publications','writing','longView']) {
  if (!data.visualModel?.selection?.diagnostics?.[key]) {
    fail('profile-data.json adaptive selection diagnostics missing: ' + key);
  }
}
if (!Array.isArray(data.publications)) fail('profile-data.json publications must be an array');
if (!data.writing || typeof data.writing !== 'object' || !Array.isArray(data.writing.items)) {
  fail('profile-data.json writing authority must expose an items array');
}
if (data.writing?.feedUrl && !/^https?:\/\//.test(String(data.writing.feedUrl))) {
  fail('profile-data.json writing.feedUrl must be an absolute HTTP(S) URL');
}
if (!Array.isArray(data.achievements)) fail('profile-data.json achievements must be an array');
for (const [index, item] of (Array.isArray(data.achievements) ? data.achievements : []).entries()) {
  if (!String(item?.slug || '').trim()) fail('profile-data.json achievements[' + index + '].slug is missing');
  if (!String(item?.name || '').trim()) fail('profile-data.json achievements[' + index + '].name is missing');
  if (!/^https:\/\/github\.com\//.test(String(item?.url || ''))) {
    fail('profile-data.json achievements[' + index + '].url must be a GitHub URL');
  }
}
if (!data.contributions?.current?.summary) fail('profile-data.json current contribution summary missing');
if (!data.contributions?.previous?.summary) fail('profile-data.json previous contribution summary missing');
if (!Array.isArray(data.contributions?.collaboration?.contributorPortfolio?.projects)) {
  fail('profile-data.json contributor portfolio projects must be an array');
}
if (contributorPortfolio.namespacePolicy !== 'profile-root-derived-v1') {
  fail('profile-data.json contributor namespace policy is stale');
}
for (const [index, project] of (Array.isArray(contributorPortfolio.projects)
  ? contributorPortfolio.projects
  : []).entries()) {
  if (contributorNamespaceIsInternal(project?.owner)) {
    fail('profile-data.json contributor portfolio contains internal namespace at index ' + index);
  }
}
if (!Array.isArray(data.stars?.history)) fail('profile-data.json stars.history must be an array');
for (const domain of Object.entries(domainVisualManifest)
  .filter(([, spec]) => Boolean(spec?.motion))
  .map(([domain]) => domain)) {
  const dna = data.visualModel?.motionDna?.[domain];
  if (!dna?.seed || !Number.isFinite(Number(dna?.energy)) ||
      !Number.isFinite(Number(dna?.amplitudeScale)) ||
      !Number.isFinite(Number(dna?.durationScale))) {
    fail('profile-data.json visualModel.motionDna.' + domain + ' is incomplete');
  }
}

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
 + '\\\\aleph_0' + '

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
  if (!source.includes('rx="15.5"')) {
    fail('link label lost colorful rounded-pill geometry: ' + name);
  }
  const languagePill = name.startsWith('language-');
  if (!languagePill && !/<circle\b/.test(source)) {
    fail('link label lost its colored provider-mark disc: ' + name);
  }
  if (languagePill) {
    if (/<circle\b/.test(source) || source.includes('>文<')) {
      fail('language switch must remain text-only with no stray glyph disc: ' + name);
    }
    if (!source.includes('data-pill-kind="language"') || !source.includes('text-anchor="middle"')) {
      fail('language switch lost centered text-only pill geometry: ' + name);
    }
  }
  if (source.includes('stroke="#3a3d42"')) {
    fail('link label regressed to monochrome editorial hairline styling: ' + name);
  }
  if (!source.includes('height="32"')) {
    fail('link pill height contract drifted: ' + name);
  }
}

for (const name of linkAssets) {
  if (!/-h[a-f0-9]{8}\.svg$/.test(name)) {
    fail('link pill filename must end in an explicit stable h+8-char identity hash: ' + name);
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
  const width = Number(source.match(/width="(\d+(?:\.\d+)?)" height="32"/)?.[1] || 0);
  if (!width || width < 56 || width > 420) {
    fail('link pill width outside budget: ' + name + ' (' + width + ')');
  }
}

if (linkAssetBytes > 196608) {
  fail('combined link-pill payload exceeds 192 KiB budget: ' + linkAssetBytes + ' bytes');
}

for (const [locale, source] of readmes) {
  const pillRefs = [...source.matchAll(/<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="32"><\/a>/g)];
  if (pillRefs.length < 8) {
    fail(locale + ' README does not expose enough generated link pills');
  }
  for (const match of pillRefs) {
    if (!linkAssets.includes(match[1])) {
      fail(locale + ' README references missing link pill asset: ' + match[1]);
    }
  }
}

for (const [locale, source] of readmes) {
  const entries = [...source.matchAll(/<details(\s+open)?[^>]*>\s*<summary><b>([^<]+)<\/b>/g)]
    .map(match => ({ open: Boolean(match[1]), title: match[2].trim() }));
  const byTitle = new Map(entries.map(item => [item.title, item.open]));
  const contract = progressiveDisclosureContract[locale] || {};
  const optional = new Set(PROFILE_OPTIONAL_DISCLOSURES[locale] || []);
  for (const [title, shouldOpen] of Object.entries(contract)) {
    if (!byTitle.has(title)) {
      if (!optional.has(title)) fail(locale + ' disclosure contract title missing: ' + title);
      continue;
    }
    if (byTitle.get(title) !== shouldOpen) {
      fail(locale + ' disclosure default state drifted: ' + title);
    }
  }
}

for (const snakeAsset of [
  'assets/github-contribution-grid-snake.svg',
  'assets/github-contribution-grid-snake-dark.svg'
]) {
  if (!exists(snakeAsset)) {
    fail('Platane/snk contribution asset missing: ' + snakeAsset);
    continue;
  }
  const snakeSource = read(snakeAsset);
  if (!snakeSource.includes('<svg') || snakeSource.length < 10000) {
    fail('Platane/snk contribution asset is invalid or unexpectedly small: ' + snakeAsset);
  }
  const eatenCellAnimations = (snakeSource.match(/@keyframes c[0-9a-z]+{/g) || []).length;
  const growthSegments = (snakeSource.match(/data-growth-segment="/g) || []).length;
  if (!snakeSource.includes('data-growth-mode="one-eaten-cell-one-segment"') ||
      !snakeSource.includes('data-growth-source="Platane-snk-route"')) {
    fail('contribution snake lost one-cell-one-segment growth metadata: ' + snakeAsset);
  }
  if (!eatenCellAnimations || growthSegments !== eatenCellAnimations) {
    fail('contribution snake growth count must equal eaten contribution-cell count: ' +
      snakeAsset + ' (' + growthSegments + ' growth vs ' + eatenCellAnimations + ' eaten)');
  }
}

for (const [locale, source] of readmes) {
  const heading = locale === 'zh' ? '活动' : 'Activity';
  const block = sectionBlock(source, heading);
  if (!block.includes('srcset="./assets/github-contribution-grid-snake-dark.svg"') ||
      !block.includes('srcset="./assets/github-contribution-grid-snake.svg"')) {
    fail(locale + ' Activity must expose light/dark Platane/snk contribution snake');
  }
}

const workflow = read('.github/workflows/update-profile.yml');
if (!workflow.includes('uses: Platane/snk/svg-only@v3')) {
  fail('workflow must generate contribution snake with Platane/snk/svg-only@v3');
}
if (!workflow.includes('assets/github-contribution-grid-snake.svg') ||
    !workflow.includes('assets/github-contribution-grid-snake-dark.svg?palette=github-dark')) {
  fail('workflow contribution snake output contract drifted');
}
if (!workflow.includes('scripts/augment-snake-growth.mjs') ||
    !workflow.includes('Grow snake one segment per eaten contribution cell')) {
  fail('workflow must augment Platane/snk with one-cell-one-segment growth');
}
const integrityWorkflow = read('.github/workflows/profile-integrity.yml');
if (!integrityWorkflow.includes('uses: Platane/snk/svg-only@v3') ||
    !integrityWorkflow.includes('scripts/augment-snake-growth.mjs')) {
  fail('profile integrity workflow must materialize the same grown snake pipeline');
}

const updaterSource = read('scripts/update-profile.mjs');
const state = JSON.parse(read('.profile-state.json'));
if (!exists('profile-data.json')) fail('canonical profile-data.json is missing');
const data = exists('profile-data.json') ? JSON.parse(read('profile-data.json')) : {};

const selectedCollaborationRepositories = new Set(
  Array.isArray(data.visualModel?.selection?.collaborationRepositories)
    ? data.visualModel.selection.collaborationRepositories
    : []
);
const selectedOpenSourceFlowTotals = (
  Array.isArray(data.contributions?.collaboration?.repositories)
    ? data.contributions.collaboration.repositories
    : []
).filter(item => selectedCollaborationRepositories.has(String(item?.repository || '')))
  .reduce((acc, item) => {
    acc.commits += Number(item?.commits || 0);
    acc.pullRequests += Number(item?.pullRequests || 0);
    acc.reviews += Number(item?.reviews || 0);
    return acc;
  }, { commits: 0, pullRequests: 0, reviews: 0 });

const canonicalLogin = String(data.identity?.login || '').trim();

const contributorPortfolio = data.contributions?.collaboration?.contributorPortfolio || {};
const contributorNamespaceRoot = String(
  contributorPortfolio.namespaceRoot || data.identity?.login || ''
).trim().toLowerCase();
const contributorNamespaceIsInternal = value => {
  const candidate = String(value || '').trim().toLowerCase();
  const explicit = new Set(
    (Array.isArray(contributorPortfolio.internalNamespaces)
      ? contributorPortfolio.internalNamespaces
      : [])
      .map(item => String(item || '').trim().toLowerCase())
      .filter(Boolean)
  );
  return Boolean(candidate) && (
    explicit.has(candidate) ||
    (contributorNamespaceRoot && (
      candidate === contributorNamespaceRoot ||
      candidate.startsWith(contributorNamespaceRoot + '-') ||
      candidate.startsWith(contributorNamespaceRoot + '_') ||
      candidate.startsWith(contributorNamespaceRoot + '.')
    ))
  );
};



const authorityScriptFiles = Object.freeze([
  'scripts/update-profile.mjs',
  'scripts/profile-selection-policy.mjs',
  'scripts/profile-motion-dna.mjs',
  'scripts/profile-visual-contracts.mjs',
  'scripts/profile-composition-contracts.mjs',
  'scripts/profile-source-client.mjs',
  'scripts/profile-scale-contracts.mjs'
]);
const authoritySource = authorityScriptFiles.map(read).join('\n');

if (/PROFILE_ORCID\s*\|\|\s*['"]\d{4}-\d{4}-\d{4}-[\dX]{4}['"]/i.test(authoritySource)) {
  fail('profile source authority must not contain a hard-coded ORCID identity');
}
if (/const\s+languageColors\s*=\s*\{/.test(authoritySource)) {
  fail('profile source authority must not restore a hand-maintained language color table');
}
if (/\b(?:youtube|instagram|twitter|patreon|linkedin|mastodon|bluesky)\b/i.test(authoritySource)) {
  fail('profile source authority must not contain a hand-maintained social-provider inventory');
}
if (/heroGeometrySvg|data-hero-visual=["']cosmos["']/.test(authoritySource)) {
  fail('profile source authority must not restore obsolete fixed Hero geometry');
}

const canonicalPersonalFacts = [
  canonicalLogin,
  String(data.identity?.orcid?.id || '').trim(),
  ...(Array.isArray(data.identity?.social) ? data.identity.social.map(item => String(item?.url || '').trim()) : []),
  ...(Array.isArray(data.repositories?.source) ? data.repositories.source.map(item => String(item?.name || '').trim()) : []),
  ...(Array.isArray(data.achievements) ? data.achievements.map(item => String(item?.slug || '').trim()) : [])
]
  .filter(value => value.length >= 4)
  .filter((value, index, values) => values.indexOf(value) === index);

for (const fact of canonicalPersonalFacts) {
  if (authoritySource.toLowerCase().includes(fact.toLowerCase())) {
    fail('profile source authority contains canonical personal fact instead of deriving it: ' + fact);
  }
}

if (Number(data.schemaVersion || 0) !== PROFILE_DATA_SCHEMA_VERSION) {
  fail('canonical profile-data.json schemaVersion must match composition contract');
}

const expectedWorkflowBase =
  'https://github.com/' + String(data.identity?.login || '') + '/' +
  String(data.identity?.login || '') + '/actions/workflows/update-profile.yml';
for (const [locale, source] of readmes) {
  const workflowBlock = source.match(
    /<!-- workflow_status starts -->([\s\S]*?)<!-- workflow_status ends -->/
  )?.[1] || '';
  if (!workflowBlock.includes('href="' + expectedWorkflowBase + '"')) {
    fail(locale + ' native workflow status link is not owner-derived');
  }
  if (!workflowBlock.includes('src="' + expectedWorkflowBase + '/badge.svg?branch=main"')) {
    fail(locale + ' native workflow status badge is missing or not owner-derived');
  }
}

const canonicalNow = data.now || {};

const nowLaneDefinitions = Object.freeze([
  Object.freeze({ id: 'building', item: canonicalNow.building, labels: Object.freeze({ en: 'BUILDING', zh: '构建中' }), github: true }),
  Object.freeze({ id: 'shipping', item: canonicalNow.shipping, labels: Object.freeze({ en: 'SHIPPING', zh: '已发布' }), github: true }),
  Object.freeze({ id: 'contributing', item: canonicalNow.contributing, labels: Object.freeze({ en: 'CONTRIBUTING', zh: '协作中' }), github: true })
]);
const expectedNowLanes = nowLaneDefinitions.filter(lane => lane.item != null);

const hasCanonicalContribution = Boolean(
  canonicalNow.contributing?.repository &&
  canonicalNow.contributing?.url &&
  canonicalNow.contributing?.number
);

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
const selectedContributorProjects = new Set(
  Array.isArray(data.visualModel?.selection?.contributorProjects)
    ? data.visualModel.selection.contributorProjects
    : []
);
if (
  canonicalNow.contributing &&
  selectedContributorProjects.size > 0 &&
  !selectedContributorProjects.has(canonicalNow.contributing.repository)
) {
  fail('canonical now.contributing must prefer the selected high-signal external contributor project');
}
if (canonicalNow.site) {
  if (!/^https?:\/\//.test(String(canonicalNow.site.url || ''))) {
    fail('canonical now.site.url must be an absolute public URL');
  }
  if (!String(canonicalNow.site.host || '').trim()) {
    fail('canonical now.site.host is required');
  }
}

const currentSignalBlock = source =>
  source.match(/<!-- current_signal starts -->([\s\S]*?)<!-- current_signal ends -->/)?.[1] || '';

for (const [locale, source] of readmes) {
  const block = currentSignalBlock(source);
  const expectedCount = expectedNowLanes.length;

  for (const lane of nowLaneDefinitions) {
    const label = lane.labels[locale];
    const present = block.includes('<sub><b>' + label + '</b></sub>');
    if (Boolean(lane.item) !== present) {
      fail(locale + ' Current Signal lane presence does not match canonical now.' + lane.id);
    }
    if (lane.item?.url && !block.includes('href="' + String(lane.item.url).replaceAll('&', '&amp;') + '"') &&
        !block.includes('href="' + String(lane.item.url) + '"')) {
      fail(locale + ' Current Signal does not reference canonical now.' + lane.id + '.url');
    }
  }

  if (expectedCount === 0) {
    if (block.includes('data-profile-now-layout=')) {
      fail(locale + ' Current Signal must not render an empty live grid');
    }
    continue;
  }

  if (!block.includes('data-profile-now-layout="full-width-signal-rail"')) {
    fail(locale + ' Current Signal must use the canonical full-width signal-rail composition');
  }
  if (!block.includes('<table width="100%" data-profile-now-layout="full-width-signal-rail"')) {
    fail(locale + ' Current Signal must explicitly span the README content width');
  }
  if (!block.includes('data-live-lane-count="' + expectedCount + '"')) {
    fail(locale + ' Current Signal lane count metadata does not match canonical now facts');
  }

  const cellCount = (block.match(/<td\b/g) || []).length;
  const rowCount = (block.match(/<tr>/g) || []).length;
  if (cellCount !== expectedCount || rowCount !== 1) {
    fail(locale + ' Current Signal must render all canonical lanes in one full-width horizontal row');
  }
  if ((block.match(/align="center"/g) || []).length < expectedCount + 1) {
    fail(locale + ' Current Signal lanes and heading must remain centered across the full-width rail');
  }
  if (/rowspan=|colspan=/.test(block) || /<td[^>]*>\s*<\/td>/.test(block)) {
    fail(locale + ' Current Signal must not contain spanning or empty placeholder cells');
  }

  const hrefs = [...block.matchAll(/href="([^"]+)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&'));
  const expectedUrls = expectedNowLanes.map(lane => String(lane.item?.url || '')).filter(Boolean);
  if (hrefs.length !== expectedUrls.length ||
      expectedUrls.some(url => !hrefs.includes(url))) {
    fail(locale + ' Current Signal hyperlinks do not exactly match canonical now URLs');
  }

  const forbiddenNowDetails = [
    String(canonicalNow.building?.pushedAt || '').slice(0, 10),
    String(canonicalNow.building?.language || '').trim(),
    String(canonicalNow.shipping?.publishedAt || '').slice(0, 10),
    String(canonicalNow.shipping?.tag || '').trim(),
    String(canonicalNow.shipping?.name || '').trim(),
    canonicalNow.contributing?.number ? '#' + String(canonicalNow.contributing.number) : '',
    String(canonicalNow.contributing?.occurredAt || '').slice(0, 10),
    String(canonicalNow.contributing?.title || '').trim()
  ].filter(value => value.length >= 2);
  const visibleCurrentSignal = block
    .replace(/href="[^"]*"/g, 'href=""')
    .replace(/src="[^"]*"/g, 'src=""');
  for (const detail of forbiddenNowDetails) {
    if (visibleCurrentSignal.includes(detail)) {
      fail(locale + ' Current Signal must remain a project pointer, not duplicate event detail: ' + detail);
    }
  }
}

if (hasCanonicalContribution) {
  if (!readme.includes('<sub><b>CONTRIBUTING</b></sub>')) {
    fail('English contributing signal missing despite canonical collaboration evidence');
  }
  if (!readmeZh.includes('<sub><b>协作中</b></sub>')) {
    fail('Chinese contributing signal missing despite canonical collaboration evidence');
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



const markerNames = [...PROFILE_MARKER_ORDER, PROFILE_NAVIGATION_MARKER];

const generatedMarkerBlock = (source, name) =>
  source.match(
    new RegExp(
      '<!-- ' + name + ' starts -->([\\s\\S]*?)<!-- ' + name + ' ends -->'
    )
  )?.[1] || '';

for (const [locale, source] of readmes) {
  const identityBlock = generatedMarkerBlock(source, 'profile_identity');
  const identityPillRefs = [...identityBlock.matchAll(
    /<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="32"><\/a>/g
  )];

  const expectedIdentityUrls = new Set([
    String(data.identity?.blog || '').trim(),
    String(data.identity?.profileUrl || '').trim(),
    String(data.identity?.orcid?.url || '').trim(),
    ...(Array.isArray(data.identity?.social)
      ? data.identity.social.map(item => String(item?.url || '').trim())
      : [])
  ].filter(Boolean));

  if (identityPillRefs.length !== expectedIdentityUrls.size) {
    fail(locale + ' identity link-pill count must match canonical public identity URLs: ' +
      identityPillRefs.length + ' != ' + expectedIdentityUrls.size);
  }
  if (/img\.shields\.io/i.test(identityBlock)) {
    fail(locale + ' identity surface must be self-hosted and must not depend on Shields');
  }

  const outsideIdentity = source.replace(
    /<!-- profile_identity starts -->[\s\S]*?<!-- profile_identity ends -->/,
    ''
  );
  if (/img\.shields\.io/i.test(outsideIdentity)) {
    fail(locale + ' README must not depend on Shields outside identity');
  }

  const researchBlock = sectionBlock(source, locale === 'zh' ? '研究与技术' : 'Research & Technology');
  if (!researchBlock.includes('profile-research-mosaic-')) {
    fail(locale + ' Research domain lost weighted signal mosaic detail');
  }

  const activityBlock = sectionBlock(source, locale === 'zh' ? '活动' : 'Activity');
  if (!activityBlock.includes('profile-cadence-')) {
    fail(locale + ' Activity domain lost cadence raster detail');
  }
}

const motionGrammarContract = new Map([
  ['header', 'nebula-meteor-parallax'],
  ['galaxy', 'spiral-rotation-and-pulse'],
  ['ticker', 'marquee-lane'],
  ...domainVisualContracts.map(({ stem, motion }) => [stem, motion]),
  ...detailVisualContracts.map(({ stem, motion }) => [stem, motion])
]);

for (const theme of ['light', 'dark']) {
  const seen = new Set();
  for (const [stem, grammar] of motionGrammarContract) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg');
    const token = 'data-motion-grammar="' + grammar + '"';
    if (!source.includes(token)) {
      fail('motion grammar contract drifted for ' + stem + ' in ' + theme + ': expected ' + grammar);
    } else {
      seen.add(grammar);
    }
  }
  if (seen.size !== motionGrammarContract.size) {
    fail('motion grammar diversity collapsed in ' + theme + ': ' + seen.size + ' unique grammars for ' + motionGrammarContract.size + ' surfaces');
  }
}


for (const theme of ['light', 'dark']) {
  const proceduralSurfaces = [
    ['header', read('assets/profile-header-' + theme + '.svg')],
    ['header-mobile', read('assets/profile-header-mobile-' + theme + '.svg')],
    ['galaxy', read('assets/profile-galaxy-' + theme + '.svg')],
    ['galaxy-mobile', read('assets/profile-galaxy-mobile-' + theme + '.svg')]
  ];

  for (const [label, source] of proceduralSurfaces) {
    if (!source.includes('data-composition-dna="live"')) {
      fail(label + ' must consume live composition DNA in ' + theme);
    }
    if (!source.includes('data-nebula-rotation="continuous"') ||
        !/animateTransform[^>]+type="rotate"/.test(source)) {
      fail(label + ' must preserve continuous procedural nebula rotation in ' + theme);
    }
  }
}

for (const theme of ['light', 'dark']) {
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const galaxyMobile = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  const research = read('assets/profile-research-' + theme + '.svg');
  const researchMobile = read('assets/profile-research-mobile-' + theme + '.svg');

  for (const [label, source] of [
    ['galaxy', galaxy],
    ['galaxy-mobile', galaxyMobile],
    ['research', research],
    ['research-mobile', researchMobile]
  ]) {
    if (!source.includes('data-nebula-rotation="continuous"') ||
        !/animateTransform[^>]+type="rotate"/.test(source)) {
      fail(label + ' must contain continuous visible nebula rotation in ' + theme);
    }
  }

  const galaxyLabels = [...galaxy.matchAll(
    /data-label-layout="collision-aware-v1" data-label-side="(left|right)" data-label-y="([\d.]+)"/g
  )].map(match => ({ side: match[1], y: Number(match[2]) }));
  if (!galaxyLabels.length) {
    fail('desktop Galaxy lost collision-aware label metadata in ' + theme);
  }
  for (const side of ['left','right']) {
    const ys = galaxyLabels
      .filter(item => item.side === side)
      .map(item => item.y)
      .sort((a,b)=>a-b);
    for (let i = 0; i < ys.length; i += 1) {
      if (!Number.isFinite(ys[i]) || ys[i] < 168 - .5 || ys[i] > 482.5) {
        fail('desktop Galaxy label escaped bounded editorial field in ' + theme + ': ' + side);
      }
      if (i > 0 && ys[i] - ys[i-1] < 38.5) {
        fail(
          'desktop Galaxy label collision gap regressed in ' + theme +
          ': ' + side + ' gap=' + (ys[i] - ys[i-1]).toFixed(1)
        );
      }
    }
  }
}

for (const theme of ['light','dark']) {
  const signatures = new Set();
  const motions = new Set();
  for (const contract of detailVisualContracts) {
    const path = 'assets/profile-' + contract.stem + '-' + theme + '.svg';
    const source = read(path);
    const root = source.match(/^<svg\b[^>]*>/)?.[0] || '';
    if (!root.includes('data-detail-domain="' + contract.domain + '"') ||
        !root.includes('data-detail-level="micro"') ||
        !root.includes('data-detail-signature-contract="' + contract.signature + '"') ||
        !root.includes('data-visual-grammar="' + contract.visual + '"') ||
        !root.includes('data-motion-grammar="' + contract.motion + '"')) {
      fail('detail visual contract drifted for ' + contract.stem + ' in ' + theme);
    }
    if (!source.includes('data-detail-signature="' + contract.signature + '"') ||
        !source.includes('data-detail-signature-level="micro"')) {
      fail('detail micro-signature missing for ' + contract.stem + ' in ' + theme);
    }
    if (source.includes('data-cosmic-atmosphere=') || source.includes('data-animated-starfield=')) {
      fail('detail surface must not duplicate full cosmic atmosphere: ' + contract.stem + ' in ' + theme);
    }
    signatures.add(contract.signature);
    motions.add(contract.motion);

    const mobilePath = 'assets/profile-' + contract.stem + '-mobile-' + theme + '.svg';
    if (exists(mobilePath)) {
      const mobile = read(mobilePath);
      const mobileRoot = mobile.match(/^<svg\b[^>]*>/)?.[0] || '';
      if (!mobileRoot.includes('data-detail-domain="' + contract.domain + '"') ||
          !mobileRoot.includes('data-detail-signature-contract="' + contract.signature + '"') ||
          !mobile.includes('data-detail-signature="' + contract.signature + '"')) {
        fail('mobile detail micro-contract drifted for ' + contract.stem + ' in ' + theme);
      }
      if (mobile.includes('data-cosmic-atmosphere=') || mobile.includes('data-animated-starfield=')) {
        fail('mobile detail surface must not duplicate full cosmic atmosphere: ' + contract.stem + ' in ' + theme);
      }
    }
  }
  if (signatures.size !== detailVisualContracts.length) {
    fail('detail micro-signatures must remain unique in ' + theme);
  }
  if (motions.size !== detailVisualContracts.length) {
    fail('detail motion grammars must remain unique in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const topology = read('assets/profile-topology-' + theme + '.svg');
  const geometry = [...topology.matchAll(/\b(?:x|x1|x2|cx|y|y1|y2|cy)="(-?\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (geometry.some(value => value < 0 || value > 1200)) {
    fail('topology geometry escapes canonical viewport in ' + theme);
  }
  const yGeometry = [...topology.matchAll(/\b(?:y|y1|y2|cy)="(-?\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (yGeometry.some(value => value < 0 || value > 620)) {
    fail('topology vertical geometry escapes 0..620 in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const mosaic = read('assets/profile-research-mosaic-' + theme + '.svg');
  const cadence = read('assets/profile-cadence-' + theme + '.svg');
  const contribSnake = read('assets/profile-contrib-' + theme + '.svg');
  const tickerRail = read('assets/profile-ticker-' + theme + '.svg');

  const mosaicTiles = [...mosaic.matchAll(
    /<rect data-signal-tile="1" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g
  )].map(match => ({
    x: Number(match[1]),
    width: Number(match[2])
  }));
  if (!mosaicTiles.length) {
    fail('research mosaic signal-tile geometry missing in ' + theme);
  }
  for (const tile of mosaicTiles) {
    if (!Number.isFinite(tile.x) || !Number.isFinite(tile.width) || tile.width <= 0) {
      fail('research mosaic signal tile geometry invalid in ' + theme);
      continue;
    }
    if (tile.x < 64 - .5 || tile.x + tile.width > 1136.5) {
      fail(
        'research mosaic signal tile exceeds canvas content bounds in ' + theme +
        ': x=' + tile.x + ', width=' + tile.width
      );
    }
  }
  if (!mosaic.includes('data-visual-grammar="weighted-treemap"')) {
    fail('research mosaic visual grammar missing in ' + theme);
  }
  if (!mosaic.includes('data-motion-grammar="tile-reveal"')) {
    fail('research mosaic motion grammar missing in ' + theme);
  }
  if (!cadence.includes('data-visual-grammar="event-raster"')) {
    fail('activity cadence visual grammar missing in ' + theme);
  }
  if (!cadence.includes('data-motion-grammar="sweep-cursor"')) {
    fail('activity cadence motion grammar missing in ' + theme);
  }
  if (!contribSnake.includes('data-visual-grammar="contribution-telemetry"')) {
    fail('contribution telemetry visual grammar missing in ' + theme);
  }
  if (!contribSnake.includes('data-motion-grammar="heatmap-pulse"')) {
    fail('contribution telemetry motion grammar missing in ' + theme);
  }
  if (!contribSnake.includes('REAL GITHUB CALENDAR') ||
      !contribSnake.includes('VS PREVIOUS 365D') ||
      (contribSnake.match(/data-contribution-cell="1"/g) || []).length < 300) {
    fail('contribution telemetry lost calendar/statistical evidence in ' + theme);
  }
  if (!tickerRail.includes('data-motion-grammar="marquee-lane"')) {
    fail('ticker marquee lane motion grammar missing in ' + theme);
  }
  const tickerClip = tickerRail.match(/id="tickerClip"><rect x="([\d.]+)"[^>]+width="([\d.]+)"/);
  if (!tickerClip || Number(tickerClip[1]) < 190 || Number(tickerClip[1]) + Number(tickerClip[2]) > 1020) {
    fail('ticker moving lane overlaps protected static regions in ' + theme);
  }
}


const assertNoOwnedFactLeak = (label, block, forbidden) => {
  for (const token of forbidden) {
    if (block.includes(token)) fail(label + ' leaks a fact owned by another information domain: ' + token);
  }
};

for (const [locale, source] of readmes) {
  assertNoOwnedFactLeak(
    locale + ' Portfolio selected evidence',
    generatedMarkerBlock(source, 'selected_systems'),
    ['★', ' forks', ' fork</', 'pushed ', '更新 ']
  );
  assertNoOwnedFactLeak(
    locale + ' Portfolio repository catalog',
    generatedMarkerBlock(source, 'repository_catalog'),
    ['★', ' forks', ' fork</', 'pushed ', '更新 ']
  );
  assertNoOwnedFactLeak(
    locale + ' Activity evidence',
    generatedMarkerBlock(source, 'activity_stream'),
    ['★']
  );
}

for (const theme of ['light', 'dark']) {
  for (const file of [
    'assets/profile-galaxy-mobile-' + theme + '.svg',
    'assets/profile-galaxy-mobile-zh-' + theme + '.svg',
    'assets/profile-research-mobile-' + theme + '.svg',
    'assets/profile-research-mobile-zh-' + theme + '.svg',
    'assets/profile-topology-' + theme + '.svg',
    'assets/profile-topology-zh-' + theme + '.svg'
  ]) {
    const asset = read(file);
    if (asset.includes('…')) {
      fail('generated visual must preserve full semantic labels without ellipsis: ' + file);
    }
    if (!asset.includes('data-full-label=')) {
      fail('generated visual lost full-label metadata: ' + file);
    }
  }
}

for (const theme of ['light', 'dark']) {
  for (const stem of ['activity', 'observatory']) {
    const asset = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (asset.includes('…')) {
      fail(stem + ' desktop surface must preserve full labels without ellipsis in ' + theme);
    }
    if (!asset.includes('data-full-label=')) {
      fail(stem + ' desktop surface lost full-label metadata in ' + theme);
    }
  }
  const mobileActivity = read('assets/profile-activity-mobile-' + theme + '.svg');
  if (mobileActivity.includes('…')) {
    fail('mobile Activity must preserve full repository/release labels without ellipsis in ' + theme);
  }
  if (!mobileActivity.includes('data-full-label=')) {
    fail('mobile Activity lost full-label metadata in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const systemsAsset = read('assets/profile-systems-' + theme + '.svg');
  const researchAsset = read('assets/profile-research-' + theme + '.svg');
  const footprintAsset = read('assets/profile-footprint-' + theme + '.svg');
  const tickerAsset = read('assets/profile-ticker-' + theme + '.svg');
  const consoleAsset = read('assets/profile-console-' + theme + '.svg');
  const metricsAsset = read('assets/profile-metrics-' + theme + '.svg');

  assertNoOwnedFactLeak('Portfolio systems ' + theme, systemsAsset, ['★', 'TOTAL STARS', 'TOTAL FORKS']);
  const galaxyAsset = read('assets/profile-galaxy-' + theme + '.svg');
  assertNoOwnedFactLeak('Portfolio Galaxy ' + theme, galaxyAsset, ['★', ' STARS', ' FORKS', ' contributions', ' active days', ' collab repos', ' recent PRs', '% code']);
  assertNoOwnedFactLeak('Research ' + theme, researchAsset, ['★']);
  assertNoOwnedFactLeak('Open Source ' + theme, footprintAsset, ['★']);
  assertNoOwnedFactLeak('Hero ticker ' + theme, tickerAsset, ['SOURCE REPOS', ' STARS', 'ACTIVE DAYS']);
  assertNoOwnedFactLeak('Activity console ' + theme, consoleAsset, ['repos=', 'stars=', 'contributions=', 'activeDays=', 'streakDays=']);
  assertNoOwnedFactLeak('Observatory detail ' + theme, metricsAsset, ['LANGUAGE', 'RECENTLY PUSHED', 'ACTIVE / 30D', 'RELEASE']);

  const observatoryAsset = read('assets/profile-observatory-' + theme + '.svg');
  const mobileObservatoryAsset = read('assets/profile-observatory-mobile-' + theme + '.svg');
  const milestoneAsset = read('assets/profile-milestones-' + theme + '.svg');
  const impactForbiddenFacts = [
    'SOURCE REPOS',
    'RELEASES',
    'CONTRIBUTIONS / 365D',
    'ACTIVE DAYS / 365D',
    'LANGUAGE MOSAIC',
    'DAYS SINCE PUSH',
    'RECENTLY PUSHED'
  ];
  assertNoOwnedFactLeak('Impact observatory ' + theme, observatoryAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Mobile Impact observatory ' + theme, mobileObservatoryAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Impact metrics ' + theme, metricsAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Impact milestones ' + theme, milestoneAsset, impactForbiddenFacts);
}

for (const [locale, source] of readmes) {
  for (const name of markerNames) {
    const block = generatedMarkerBlock(source, name);
    const anchors = [...block.matchAll(/<a\s+href="[^"]+">([\s\S]*?)<\/a>/g)];
    for (const match of anchors) {
      const nativeWorkflowBadge =
        name === 'workflow_status' &&
        match[1].includes('/actions/workflows/update-profile.yml/badge.svg?branch=main');
      const officialAchievementBadge =
        name === 'achievement_wall' &&
        match[1].includes('https://github.githubassets.com/');
      if (!match[1].includes('./assets/links/') && !nativeWorkflowBadge && !officialAchievementBadge) {
        fail(locale + ' generated marker link is not an approved pill/badge: ' + name);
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

const reducedMotionContract = '@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}';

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

const expectedMobileAssets = [];
for (const theme of ['light', 'dark']) {
  for (const stem of mobileSurfaceStems) {
    expectedMobileAssets.push('assets/profile-' + stem + '-mobile-' + theme + '.svg');
    expectedMobileAssets.push('assets/profile-' + stem + '-mobile-zh-' + theme + '.svg');
  }
}

for (const asset of expectedMobileAssets) {
  if (!exists(asset)) {
    fail('missing mobile profile asset: ' + asset);
    continue;
  }
  const source = read(asset);
  if (!source.includes(reducedMotionContract)) fail('mobile SVG lost prefers-reduced-motion guard: ' + asset);
  if (!source.includes('data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy + '"')) {
    fail('mobile SVG lost motion choreography metadata: ' + asset);
  }
  if (source.includes('repeatCount="indefinite"') && !/\bbegin="-\d/.test(source)) {
    fail('mobile SVG looping motion is not phase-shifted: ' + asset);
  }
  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox || Number(viewBox[1]) !== 720) {
    fail('mobile SVG width must remain 720: ' + asset);
  }
  const fontSizes = [...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (fontSizes.length && Math.min(...fontSizes) < 12) {
    fail('mobile SVG contains unreadably small text: ' + asset + ' (' + Math.min(...fontSizes) + 'px)');
  }
  if (asset.includes('-zh-') && !source.includes('lang="zh-CN"')) {
    fail('Chinese mobile SVG language metadata missing: ' + asset);
  }
  const mobileStem = asset.match(/profile-([a-z0-9-]+)-mobile(?:-zh)?-(?:light|dark)\.svg$/)?.[1] || '';
  const mobileCeiling = mobileAnimationCeilings[mobileStem];
  if (mobileCeiling) {
    const mobileAnimationCount =
      [...source.matchAll(/<animate\b/g)].length +
      [...source.matchAll(/<animateTransform\b/g)].length +
      [...source.matchAll(/<animateMotion\b/g)].length;
    if (mobileAnimationCount > mobileCeiling) {
      fail('mobile kinetic motion ceiling exceeded for ' + asset + ': ' + mobileAnimationCount + ' > ' + mobileCeiling);
    }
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
  'assets/profile-footer-zh-dark.svg',
]);

const animationCeilings = new Map([
  ['header', 190],
  ['galaxy', 220],
  ['research', 120],
  ['research-mosaic', 62],
  ['systems', 130],
  ['capabilities', 58],
  ['contrib', 72],
  ['contrib3d', 30],
  ['terrain', 62],
  ['trajectory', 50],
  ['observatory', 130],
  ['stars', 58],
  ['milestones', 72],
  ['topology', 130],
  ['footprint', 125],
  ['console', 56],
  ['activity', 135],
  ['cadence', 52],
  ['name', 74],
  ['publications', 76],
  ['archive', 105],
  ['navigation', 64],
  ['ticker', 24],
  ['footer', 32],
  ['research-horizon', 56],
  ['open-horizon', 56],
  ['activity-horizon', 64],
  ['adoption-horizon', 56]
]);

const animationFloors = new Map([
  ['header', 20],
  ['galaxy', 14],
  ['research', 4],
  ['research-mosaic', 8],
  ['systems', 9],
  ['capabilities', 6],
  ['contrib', 4],
  ['contrib3d', 2],
  ['terrain', 8],
  ['trajectory', 5],
  ['observatory', 10],
  ['stars', 7],
  ['milestones', 10],
  ['topology', 12],
  ['footprint', 8],
  ['console', 7],
  ['activity', 10],
  ['cadence', 6],
  ['name', 16],
  ['publications', 8],
  ['archive', 6],
  ['navigation', 8],
  ['ticker', 3],
  ['footer', 8],
  ['research-horizon', 8],
  ['open-horizon', 8],
  ['activity-horizon', 10],
  ['adoption-horizon', 8]
]);

for (const asset of expectedAssets) {
  if (!exists(asset)) {
    fail('missing profile asset: ' + asset);
    continue;
  }

  const source = read(asset);
  if (!source.includes(reducedMotionContract)) fail('profile SVG lost prefers-reduced-motion guard: ' + asset);
  if (!source.includes('data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy + '"')) {
    fail('profile SVG lost motion choreography metadata: ' + asset);
  }
  if (source.includes('repeatCount="indefinite"') && !/\bbegin="-\d/.test(source)) {
    fail('profile SVG looping motion is not phase-shifted: ' + asset);
  }
  if (!source.includes('<svg') || !source.includes('</svg>')) {
    fail('invalid SVG envelope: ' + asset);
  }
  if (!source.includes('preserveAspectRatio="xMidYMid meet"')) fail('SVG must preserve centered aspect ratio: ' + asset);
  if (!source.includes('shape-rendering="geometricPrecision"')) fail('SVG must request geometric precision: ' + asset);
  if (!source.includes('text-rendering="geometricPrecision"')) fail('SVG must request text precision: ' + asset);
  if (!source.includes('overflow="hidden"')) fail('SVG must clip visual overflow to its viewport: ' + asset);

  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox) {
    fail('missing canonical SVG viewBox: ' + asset);
    continue;
  }

  const width = Number(viewBox[1]);
  const height = Number(viewBox[2]);
  if (width !== 1200) fail('SVG width must remain 1200: ' + asset);

  const readableFontSizes = [...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (readableFontSizes.length && Math.min(...readableFontSizes) < 12) {
    fail('profile SVG contains text below the 12px readability floor: ' + asset + ' (' + Math.min(...readableFontSizes) + 'px)');
  }
  const eventHorizonSeparator = source.includes('data-visual-grammar="event-horizon-transition"');
  const cosmicDomainContinuum = source.includes('data-visual-grammar="cosmic-domain-continuum"');
  const tonalSeparator = eventHorizonSeparator || cosmicDomainContinuum;
  if (tonalSeparator) {
    if (eventHorizonSeparator && height !== 118) {
      fail('Event Horizon tonal separator must preserve historical 118px height: ' + asset + ' (' + height + ')');
    }
    if (cosmicDomainContinuum && height !== 96) {
      fail('Cosmic domain continuum must preserve compact 96px height: ' + asset + ' (' + height + ')');
    }
  } else if (compactRailAssets.has(asset)) {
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

const forbiddenChineseUiFragments = [
  'Derived from public repository topics',
  'LARGER / DARKER DOT',
  'PUBLIC SOURCE REPOS',
  'TOTAL STARS',
  'TOTAL FORKS',
  'RECENTLY PUSHED',
  'Public GitHub activity over the last year',
  'SNAKE MODE · CONTRIBUTIONS = FOOD',
  '365 days of public GitHub contribution evidence',
  'VS PREVIOUS 365D',
  'REAL GITHUB CALENDAR · LOG-SCALED INTENSITY · CURRENT VS PREVIOUS WINDOW',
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
  'COSMIC ORBIT DERIVED FROM LIVE RESEARCH SIGNALS',
  'PROFILE / 00 · LIVE',
  'SYSTEM CONSTELLATION / 13',
  'Selected systems in live orbit',
  'Node scale and metadata follow the current selected-repository model.',
  'SYSTEM LIFECYCLE / 13',
  'Creation → latest public push',
  'Comparable repository lifetimes · color = primary language · beacon scale = public traction.',
  'CREATED → LATEST PUSH',
  'SAME TIME SCALE · NO DUPLICATE DESCRIPTION CARDS',
  'SAME TIME SCALE · COLOR = PRIMARY LANGUAGE',
  'PORTFOLIO EVOLUTION / 18',
  'Repositories across their public lifetimes',
  'Each lane spans creation → latest public push · color = primary language.',
  'CREATION → LATEST PUBLIC PUSH',
  'OPEN = CREATED · FILLED = LATEST PUBLIC PUSH',
  'Two chronologies, no activity score',
  'Two factual chronologies',
  'Collaboration composition',
  'STRUCTURE AS FIELD · NOT ORBIT',
  'LIVE PUBLIC DATA',
  'SAFE LAYOUT ENVELOPE',
  'REPO RADIUS',
  'SIGNAL RADIUS',
  'DEEP UNIVERSE · NEBULAE · METEORS · STELLAR DUST · DEEP FIELD',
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
  'RESEARCH COMPOSITION / 01B',
  'Weighted research-signal mosaic',
  'Tile area follows the current research-signal score',
  'ACTIVITY CADENCE / 14B',
  'Push and release event raster',
  'Recent repository pushes and releases projected onto a common 180-day cadence window.',
  'RESEARCH ATLAS',
  'Repository × signal matrix',
  'DOT AREA = RELATION STRENGTH',
  'Selected systems',
  'OPEN-SOURCE COLLAB',
  'Collaboration flow',
  'PUBLIC ADOPTION',
  'Repository portfolio',
  '>ACTIVITY<',
  'Work → release timeline',
  'RECENT PUSHES',
  'DEEP FIELD INDEX',
  'Generated from the current README section structure',
  'SECTION COUNT',
  'BUILDING',
  'SHIPPING',
  'CONTRIBUTING',
  'SOURCE REPOS',
  'CAPABILITY FIELD / 04',
  'Implementation × research, in polar form',
  'NORMALIZED PER FIELD',
  'CODE LANGUAGE FIELD',
  'RESEARCH SIGNAL FIELD',
  'OPEN-SOURCE COLLAB / 09',
  'Contribution types flow into public repositories',
  'ACTIVITY TYPE',
  'PUBLIC REPOSITORY',
  'FLOW WIDTH ∝ EVENT COUNT · DASH MOTION = DIRECTION',
  'PUBLIC ADOPTION / 12',
  'Repository health, one glance',
  'FACTS · NO CONTRIBUTION DUPLICATION',
  'REPOSITORY FRESHNESS / DAYS SINCE PUSH',
  'REPOSITORY SNAPSHOT',
  'LANGUAGE MOSAIC / CODE BYTES',
  'STAR + RELEASE TRACE',
  'RECENT RELEASE TICKS',
  'REPOSITORY DISTRIBUTION / 02',
  'Portfolio scale and repository propagation',
  'MAX STARS / REPO',
  'STARS ↔ FORKS / REPOSITORY',
  'Activity runtime · current public event pointers',
  '$ BUILD',
  '$ SHIP',
  '$ CONTRIB',
  '$ MODE',
  'work · release · contribution chronology',
  'Portfolio scale and propagation, one glance',
  'OWNED FACTS · REPOS / STARS / FORKS',
  'STAR DISTRIBUTION / REPOSITORY',
  'ADOPTION SNAPSHOT',
  'STARRED REPOS',
  'FORKED REPOS',
  'STAR SHARE / REPOSITORY',
  'CUMULATIVE STAR TRACE',
  'CURRENT STAR CONSTELLATION',
  'Identity and purpose only · metrics live in their owning domains.',
  '>HOMEPAGE<',
  '>PUBLIC SOURCE<'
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
  const expectedEnglishTickerTokens = [
    canonicalNow.building ? 'BUILDING' : null,
    canonicalNow.shipping ? 'SHIPPING' : null,
    canonicalNow.contributing ? 'CONTRIBUTING' : null
  ].filter(Boolean);
  const expectedChineseTickerTokens = [
    '当前',
    canonicalNow.building ? '构建' : null,
    canonicalNow.shipping ? '发布' : null,
    canonicalNow.contributing ? '协作' : null
  ].filter(Boolean);
  for (const token of expectedEnglishTickerTokens) {
    if (!ticker.includes(token)) fail('live workbench ticker missing ' + token + ' in ' + theme + ' asset');
  }
  for (const token of expectedChineseTickerTokens) {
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
  if (!metrics.includes('REPOSITORY DISTRIBUTION / 02') ||
      !metrics.includes('STARS ↔ FORKS / REPOSITORY')) {
    fail('repository distribution/dumbbell grammar missing in ' + theme + ' metrics asset');
  }

  const metricsZh = read('assets/profile-metrics-zh-' + theme + '.svg');
  if (!metricsZh.includes('仓库分布 / 02') ||
      !metricsZh.includes('STAR ↔ FORK / 仓库')) {
    fail('Chinese repository distribution grammar missing in ' + theme + ' metrics asset');
  }

  const contribution = read('assets/profile-contrib-' + theme + '.svg');
  if (!contribution.includes('CONTRIBUTION TELEMETRY / 03')) {
    fail('contribution telemetry title missing in ' + theme + ' asset');
  }

  const contributionZh = read('assets/profile-contrib-zh-' + theme + '.svg');
  if (!contributionZh.includes('贡献遥测 / 03')) {
    fail('Chinese contribution telemetry title missing in ' + theme + ' asset');
  }

  for (const [stem, enToken, zhToken] of [
    ['capabilities', 'CAPABILITY FIELD / 04', '能力场 / 04'],
    ['terrain', 'CONTRIBUTION TERRAIN / 05', '贡献地形 / 05'],
    ['stars', 'STAR MOMENTUM / 06', 'STAR 趋势 / 06'],
    ['milestones', 'OBJECTIVE MILESTONES / 07', '客观里程碑 / 07'],
    ['topology', 'RESEARCH TOPOLOGY / 08', '研究拓扑 / 08'],
    ['footprint', 'OPEN-SOURCE COLLAB / 09', '开源协作 / 09'],
    ['console', 'LIVE CONSOLE / 10', '实时终端 / 10'],
    ['trajectory', 'ACTIVITY TRAJECTORY / 11', '活动轨迹 / 11'],
    ['observatory', 'PUBLIC ADOPTION / 12', '公开采用 / 12'],
    ['systems', 'SYSTEM LIFECYCLE / 13', '系统生命周期 / 13'],
    ['activity', 'ACTIVITY FLOW / 14', '活动流 / 14'],
    ['name', 'IDENTITY GEOMETRY / 15', '身份几何 / 15'],
    ['publications', 'PUBLICATION CONSTELLATION / 16', '论文星座 / 16'],
    ['navigation', 'DEEP FIELD INDEX', '深空索引']
  ]) {
    if (!read('assets/profile-' + stem + '-' + theme + '.svg').includes(enToken)) {
      fail(stem + ' title missing in ' + theme + ' asset');
    }
    if (!read('assets/profile-' + stem + '-zh-' + theme + '.svg').includes(zhToken)) {
      fail('Chinese ' + stem + ' title missing in ' + theme + ' asset');
    }
  }

  const capability = read('assets/profile-capabilities-' + theme + '.svg');
  const capabilityZh = read('assets/profile-capabilities-zh-' + theme + '.svg');
  if ((capability.match(/<polygon\b/g) || []).length < 8 ||
      !capability.includes('CODE LANGUAGE FIELD') ||
      !capability.includes('RESEARCH SIGNAL FIELD')) {
    fail('capability polar/radar grammar regressed in ' + theme + ' asset');
  }
  if (!capabilityZh.includes('代码语言场') || !capabilityZh.includes('研究信号场')) {
    fail('Chinese capability polar grammar missing in ' + theme + ' asset');
  }

  const footprint = read('assets/profile-footprint-' + theme + '.svg');
  const footprintZh = read('assets/profile-footprint-zh-' + theme + '.svg');
  if (!footprint.includes('OPEN-SOURCE COLLAB / 09') ||
      !footprint.includes('SELECTED HIGH-SIGNAL VIEW') ||
      !footprint.includes('FLOW WIDTH ∝ DISPLAYED EVENT COUNT') ||
      !/C\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?/.test(footprint)) {
    fail('open-source alluvial grammar regressed in ' + theme + ' asset');
  }
  if (!footprintZh.includes('开源协作 / 09') ||
      !footprintZh.includes('精选高信号视图') ||
      !footprintZh.includes('流宽 ∝ 已展示事件数量')) {
    fail('Chinese open-source alluvial grammar missing in ' + theme + ' asset');
  }

  const flowRoot = footprint.match(/^<svg\b[^>]*>/)?.[0] || '';
  if (!flowRoot.includes('data-flow-scope="adaptive-selected"')) {
    fail('open-source flow lost adaptive-selected scope metadata in ' + theme);
  }
  const flowMeta = {
    commits: Number(flowRoot.match(/data-flow-commits="(\d+)"/)?.[1] || -1),
    pullRequests: Number(flowRoot.match(/data-flow-pull-requests="(\d+)"/)?.[1] || -1),
    reviews: Number(flowRoot.match(/data-flow-reviews="(\d+)"/)?.[1] || -1)
  };
  for (const key of ['commits','pullRequests','reviews']) {
    if (flowMeta[key] !== selectedOpenSourceFlowTotals[key]) {
      fail(
        'open-source flow source total must equal displayed adaptive selection in ' +
        theme + ' for ' + key + ': ' + flowMeta[key] +
        ' != ' + selectedOpenSourceFlowTotals[key]
      );
    }
  }

  const observatory = read('assets/profile-observatory-' + theme + '.svg');
  const observatoryZh = read('assets/profile-observatory-zh-' + theme + '.svg');
  for (const token of ['STAR DISTRIBUTION / REPOSITORY', 'ADOPTION SNAPSHOT', 'STAR SHARE / REPOSITORY']) {
    if (!observatory.includes(token)) fail('repository observatory lost owned panel: ' + token + ' in ' + theme);
  }
  const starHistoryLength = Array.isArray(data.stars?.history) ? data.stars.history.length : 0;
  const expectedStarPanel = starHistoryLength > 1 ? 'CUMULATIVE STAR TRACE' : 'CURRENT STAR CONSTELLATION';
  const expectedStarPanelZh = starHistoryLength > 1 ? '累计 STAR 轨迹' : '当前 STAR 星座';
  if (!observatory.includes(expectedStarPanel)) {
    fail('repository observatory star panel does not match available history in ' + theme + ': ' + expectedStarPanel);
  }
  for (const forbidden of ['LANGUAGE', 'DAYS SINCE PUSH', 'RELEASE', 'ACTIVE / 30D', 'CONTRIBUTION / 53 WEEKS', 'COLLAB PRS / 365D', 'TRAJECTORY / CURRENT']) {
    if (observatory.includes(forbidden)) fail('repository observatory crosses information-domain ownership: ' + forbidden + ' in ' + theme);
  }
  for (const token of ['STAR 分布 / 仓库', '采用信号快照', 'STAR 占比 / 仓库']) {
    if (!observatoryZh.includes(token)) fail('Chinese repository observatory lost owned panel: ' + token + ' in ' + theme);
  }
  if (!observatoryZh.includes(expectedStarPanelZh)) {
    fail('Chinese repository observatory star panel does not match available history in ' + theme + ': ' + expectedStarPanelZh);
  }
}

if (!readme.includes('<summary><b>Portfolio timeline</b>')) fail('English Portfolio timeline must use progressive disclosure');
if (!readmeZh.includes('<summary><b>作品时间轴</b>')) fail('Chinese Portfolio timeline must use progressive disclosure');
if (/^##\s+(?:Galaxy Portfolio|Research Atlas|Systems|Observatory|Long View)\s*$/m.test(readme)) fail('legacy English top-level domain survived IA consolidation');
if (/^##\s+(?:银河作品集|研究图谱|系统|观测台|长期索引|开源)\s*$/m.test(readmeZh)) fail('legacy Chinese top-level domain survived IA consolidation');
if (!readme.includes('<summary><b>Project notes</b>')) fail('English project evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>项目说明</b>')) fail('Chinese project evidence must use progressive disclosure');
if (!readme.includes('<summary><b>Activity evidence</b>')) fail('English activity evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>活动证据</b>')) fail('Chinese activity evidence must use progressive disclosure');
if (!readme.includes('profile-systems-light.svg')) fail('English README system constellation missing');
if (!readmeZh.includes('profile-systems-zh-light.svg')) fail('Chinese README system constellation missing');
if (!readme.includes('profile-activity-light.svg')) fail('English README activity flow missing');
if (!readmeZh.includes('profile-activity-zh-light.svg')) fail('Chinese README activity flow missing');
const introEn = readme.slice(0, Math.max(0, readme.search(/^##\s+/m)));
const introZh = readmeZh.slice(0, Math.max(0, readmeZh.search(/^##\s+/m)));
if (!introEn.includes('profile-name-light.svg')) fail('English intro identity geometry missing');
if (!introZh.includes('profile-name-zh-light.svg')) fail('Chinese intro identity geometry missing');
if (!readme.includes('profile-navigation-light.svg')) fail('English README visual navigation missing');
if (!readmeZh.includes('profile-navigation-zh-light.svg')) fail('Chinese README visual navigation missing');
if (!readme.includes('profile-observatory-light.svg')) fail('English README profile observatory missing');
if (!readmeZh.includes('profile-observatory-zh-light.svg')) fail('Chinese README profile observatory missing');
if (!readme.includes('<summary><b>Repository analytics</b>')) fail('English repository analytics disclosure missing');
if (!readmeZh.includes('<summary><b>仓库分析</b>')) fail('Chinese repository analytics disclosure missing');
if (!readme.includes('<summary><b>Contribution analysis</b>')) fail('English Activity contribution disclosure missing');
if (!readmeZh.includes('<summary><b>贡献分析</b>')) fail('Chinese Activity contribution disclosure missing');
if (!readme.includes('<summary><b>Capability field</b>')) fail('English Research capability disclosure missing');
if (!readmeZh.includes('<summary><b>能力场</b>')) fail('Chinese Research capability disclosure missing');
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

const defaultDomainGrammar = Object.fromEntries(
  domainVisualContracts
    .filter(contract => contract.domain !== 'long')
    .map(contract => [
      contract.domain === 'open' ? 'openSource' : contract.domain,
      [contract.stem, contract.visual, contract.motion]
    ])
);

for (const theme of ['light', 'dark']) {
  const visualGrammars = new Set();
  const motionGrammars = new Set();

  for (const [domain, [stem, expectedVisual, expectedMotion]] of Object.entries(defaultDomainGrammar)) {
    const asset = read('assets/profile-' + stem + '-' + theme + '.svg');
    const visual = asset.match(/data-visual-grammar="([^"]+)"/)?.[1] || '';
    const motion = asset.match(/data-motion-grammar="([^"]+)"/)?.[1] || '';

    if (visual !== expectedVisual) {
      fail(domain + ' visual grammar drifted in ' + theme + ': ' + visual + ' != ' + expectedVisual);
    }
    if (motion !== expectedMotion) {
      fail(domain + ' motion grammar drifted in ' + theme + ': ' + motion + ' != ' + expectedMotion);
    }
    if (visualGrammars.has(visual)) {
      fail('default domain visual grammar duplicated in ' + theme + ': ' + visual);
    }
    if (motionGrammars.has(motion)) {
      fail('default domain motion grammar duplicated in ' + theme + ': ' + motion);
    }

    visualGrammars.add(visual);
    motionGrammars.add(motion);
  }

  if (visualGrammars.size !== 5) fail('five unique default visual grammars are required in ' + theme);
  if (motionGrammars.size !== 5) fail('five unique default motion grammars are required in ' + theme);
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

const canonicalAchievementAssets = new Set(
  (Array.isArray(data.achievements) ? data.achievements : [])
    .map(item => String(item?.imageUrl || '').trim())
    .filter(Boolean)
);

for (const [locale, source] of readmes) {
  const localImageSources = [...source.matchAll(/<(?:img|source)[^>]+(?:src|srcset)="([^"]+)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&'));

  for (const imageSource of localImageSources) {
    if (!imageSource.startsWith('./assets/')) {
      const officialAchievementBadge = canonicalAchievementAssets.has(imageSource);
      if (!nativeWorkflowBadgePattern.test(imageSource) && !officialAchievementBadge) {
        fail(locale + ' README image source must be repository-local, an approved Shields identity badge, a canonical live GitHub achievement asset, or the native updater badge: ' + imageSource);
      }
      continue;
    }

    const file = imageSource.replace(/^\.\//, '');
    if (!exists(file)) {
      fail(locale + ' README references a missing local asset: ' + file);
    }
  }
}

for (const [locale, source] of readmes) {
  const achievementBlock = generatedMarkerBlock(source, 'achievement_wall');
  const outsideAchievements = source.replace(
    /<!-- achievement_wall starts -->[\s\S]*?<!-- achievement_wall ends -->/,
    ''
  );

  for (const asset of canonicalAchievementAssets) {
    if (outsideAchievements.includes(asset) || outsideAchievements.includes(asset.replaceAll('&', '&amp;'))) {
      fail(locale + ' canonical GitHub achievement assets must be confined to the Achievement wall');
    }
  }

  for (const image of achievementBlock.matchAll(/<img\b[^>]+src="([^"]+)"[^>]*>/g)) {
    const imageUrl = String(image[1] || '').replaceAll('&amp;', '&');
    if (!canonicalAchievementAssets.has(imageUrl)) {
      fail(locale + ' Achievement wall contains a non-canonical badge asset: ' + imageUrl);
    }
    if (!/\bwidth="64"/.test(image[0]) || !/\bheight="64"/.test(image[0])) {
      fail(locale + ' GitHub achievement badge must preserve the native 64×64 presentation size');
    }
  }
}

for (const theme of ['light', 'dark']) {
  const nav = read('assets/profile-navigation-' + theme + '.svg');
  if (!nav.includes('data-visual-grammar="field-index"') ||
      !nav.includes('data-motion-grammar="index-trace"')) {
    fail('navigation must remain a deep-field index in ' + theme);
  }
  if (/type="rotate"|READING ORBIT/.test(nav)) {
    fail('navigation regressed to orbital UI in ' + theme);
  }
}

const defaultArtDirectionAssets = [
  'header',
  'galaxy',
  'research',
  'systems',
  'footprint',
  'observatory',
  'activity',
  'archive'
];
const premiumSpectrum = [
  '#355f9b',
  '#6ea6ff',
  '#8ed8ff',
  '#5faec4',
  '#635f98',
  '#4a4c8b'
];

for (const theme of ['light', 'dark']) {
  for (const stem of defaultArtDirectionAssets) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg').toLowerCase();
    if (!source.includes('data-art-direction="' + PROFILE_ART_DIRECTION + '"')) {
      fail('art-direction metadata missing for ' + stem + ' in ' + theme + ': expected ' + PROFILE_ART_DIRECTION);
    }
    const accentCount = premiumSpectrum.filter(color => source.includes(color)).length;
    if (accentCount < 2) {
      fail('default surface regressed to monochrome-only rendering: ' + stem + ' in ' + theme);
    }
  }

  const header = read('assets/profile-header-' + theme + '.svg');
  const headerLower = header.toLowerCase();
  const prominentGalaxies = (header.match(/data-cosmic-scale="galaxy"/g) || []).length;
  const deepFieldObjects = (header.match(/data-deep-field-object=/g) || []).length;
  if (prominentGalaxies < 7) {
    fail('hero must preserve at least 7 prominent multi-morphology galaxies in ' + theme);
  }
  if (deepFieldObjects < 48) {
    fail('hero must preserve a populated deep field with at least 48 distant galaxies in ' + theme);
  }
  for (const morphology of ['spiral', 'edge-on', 'elliptical', 'irregular']) {
    if (!header.includes('data-galaxy-morphology="' + morphology + '"')) {
      fail('hero lost galaxy morphology ' + morphology + ' in ' + theme);
    }
  }
  for (const morphology of ['compact', 'edge-on', 'elliptical', 'irregular']) {
    if (!header.includes('data-deep-field-object="' + morphology + '"')) {
      fail('hero deep field lost distant morphology ' + morphology + ' in ' + theme);
    }
  }
  if ((header.match(/data-galaxy-render="asymmetric-stellar-dust"/g) || []).length < 2) {
    fail('hero must retain asymmetric stellar-dust spiral structure in ' + theme);
  }
  if (!header.includes('Snell Roundhand') || !header.includes('Segoe Script')) {
    fail('preferred artistic script wordmark stack regressed in ' + theme);
  }
  if (!header.includes('DEEP UNIVERSE') ||
      !header.includes('DEEP FIELD') ||
      !header.includes('NEBULAE') ||
      !header.includes('METEORS') ||
      !header.includes('STELLAR DUST') ||
      (header.match(/data-galaxy-morphology=/g) || []).length < 7) {
    fail('hero cinematic deep-field composition metadata missing in ' + theme);
  }
  if (header.includes('COSMIC WEB') || header.includes('data-cosmic-scale="web"')) {
    fail('hero regressed to diagrammatic cosmic-web lines in ' + theme);
  }
  if (!header.includes('data-cosmic-palette="observational-deep-space"') ||
      !header.includes('data-warm-accent-policy="minor-galaxy-populations"')) {
    fail('hero observational color authority missing in ' + theme);
  }
  for (const required of ['#02040a', '#355f9b', '#6ea6ff', '#8ed8ff', '#f3f7ff']) {
    if (!headerLower.includes(required)) {
      fail('hero missing required observational deep-space color ' + required + ' in ' + theme);
    }
  }
  for (const forbidden of ['#d96df2', '#f39a70', '#e8c56f']) {
    if (headerLower.includes(forbidden)) {
      fail('hero regressed to saturated v17 palette via ' + forbidden + ' in ' + theme);
    }
  }
  if (/<animatetransform\\b[^>]*\\btype="rotate"/i.test(header)) {
    fail('hero galaxy field must not use diagrammatic rotation animation in ' + theme);
  }
  const coolCount = ['#355f9b','#6ea6ff','#8ed8ff','#635f98','#4a4c8b']
    .reduce((sum, token) => sum + (headerLower.split(token).length - 1), 0);
  const warmCount = ['#d5b871','#fff1d6','#b78156','#a9655c','#c99564']
    .reduce((sum, token) => sum + (headerLower.split(token).length - 1), 0);
  if (warmCount > Math.max(20, Math.floor(coolCount * .24))) {
    fail('hero warm galaxy population exceeds observational minority budget in ' + theme);
  }

  const mobileHero = read('assets/profile-header-mobile-' + theme + '.svg');
  const mobileDeepField = (mobileHero.match(/data-deep-field-object=/g) || []).length;
  if ((mobileHero.match(/data-cosmic-scale="galaxy"/g) || []).length < 5 ||
      mobileDeepField < 24 ||
      !mobileHero.includes('data-cosmic-palette="observational-deep-space"')) {
    fail('mobile hero must preserve an independently composed mixed-morphology deep field in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  for (const stem of ['research','systems','footprint','observatory','activity']) {
    const surface = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!surface.includes('data-chrome="editorial-register"')) {
      fail('editorial register chrome missing for ' + stem + ' in ' + theme);
    }
    if (surface.includes('M 26 54 L 26 26 L 54 26') || surface.includes('M 1146 26 L 1174 26 L 1174 54')) {
      fail('legacy HUD corner framing returned for ' + stem + ' in ' + theme);
    }
  }
}

const stripCosmicAtmosphere = source =>
  source.replace(/<!-- cosmic-atmosphere:start -->[\s\S]*?<!-- cosmic-atmosphere:end -->/g, '');

const largeStructuralCircles = (source, threshold = 12) =>
  [...source.matchAll(/<circle\b[^>]*\br="([\d.]+)"/g)]
    .map(match => Number(match[1]))
    .filter(radius => Number.isFinite(radius) && radius > threshold);

for (const theme of ['light','dark']) {
  const systems = read('assets/profile-systems-' + theme + '.svg');
  const footprint = read('assets/profile-footprint-' + theme + '.svg');
  const observatory = read('assets/profile-observatory-' + theme + '.svg');
  const activity = read('assets/profile-activity-' + theme + '.svg');
  const structuralSystems = stripCosmicAtmosphere(systems);
  const structuralActivity = stripCosmicAtmosphere(activity);

  if (largeStructuralCircles(structuralSystems).length) {
    fail('systems regressed to halo-heavy node rendering in ' + theme);
  }
  if (/<rect\b[^>]*rx="10"/.test(footprint)) {
    fail('open-source flow regressed to dashboard cards in ' + theme);
  }
  if ((structuralActivity.match(/<circle\b/g) || []).length > 24) {
    fail('activity regressed to halo-heavy event rendering in ' + theme);
  }
  if ((observatory.match(/<rect\b/g) || []).length > 14) {
    fail('observatory regressed to card-heavy dashboard rendering in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const mobileSystems = read('assets/profile-systems-mobile-' + theme + '.svg');
  const mobileFootprint = read('assets/profile-footprint-mobile-' + theme + '.svg');
  const mobileActivity = read('assets/profile-activity-mobile-' + theme + '.svg');
  const structuralMobileSystems = stripCosmicAtmosphere(mobileSystems);
  const structuralMobileActivity = stripCosmicAtmosphere(mobileActivity);

  if (largeStructuralCircles(structuralMobileSystems).length) {
    fail('mobile systems regressed to halo-heavy rendering in ' + theme);
  }
  if (/<rect\b[^>]*height="16"/.test(mobileFootprint)) {
    fail('mobile open-source view regressed to block progress bars in ' + theme);
  }
  const mobileFootprintRoot = mobileFootprint.match(/^<svg\b[^>]*>/)?.[0] || '';
  const mobileFootprintHeight = Number(
    mobileFootprintRoot.match(/\bheight="([\d.]+)"/)?.[1] || 0
  );
  const selectedCollaborationCount = selectedCollaborationRepositories.size;
  const expectedMobileFootprintHeight = Math.max(
    250,
    166 + Math.max(0, selectedCollaborationCount - 1) * 78 + 58
  );
  if (!mobileFootprintRoot.includes('data-flow-scope="adaptive-selected"')) {
    fail('mobile open-source view lost adaptive-selected scope in ' + theme);
  }
  if (Math.abs(mobileFootprintHeight - expectedMobileFootprintHeight) > .5) {
    fail(
      'mobile open-source height must adapt to selected repository count in ' +
      theme + ': ' + mobileFootprintHeight + ' != ' + expectedMobileFootprintHeight
    );
  }
  if ((structuralMobileActivity.match(/<circle\b/g) || []).length > 10) {
    fail('mobile activity regressed to oversized event markers in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const systems = read('assets/profile-systems-' + theme + '.svg');
  const mobileSystems = read('assets/profile-systems-mobile-' + theme + '.svg');
  const header = read('assets/profile-header-' + theme + '.svg');
  const mobileHeader = read('assets/profile-header-mobile-' + theme + '.svg');
  const archive = read('assets/profile-archive-' + theme + '.svg');

  if (!systems.includes('data-layout="three-column-safe-grid"') ||
      (systems.match(/data-system-lifecycle=/g) || []).length < 3) {
    fail('desktop Systems lost bounded three-column safe grid in ' + theme);
  }
  if (!mobileSystems.includes('data-layout="adaptive-safe-rows"')) {
    fail('mobile Systems lost adaptive row layout in ' + theme);
  }
  if ((header.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
      (header.match(/<animateTransform\b/g) || []).length < 6 ||
      !header.includes('data-deep-field-motion="parallax-drift"') ||
      !header.includes('data-prominent-field-motion="slow-drift"') ||
      (header.match(/data-meteor=/g) || []).length < 5) {
    fail('desktop Hero lost visible layered cinematic deep-space motion in ' + theme);
  }
  if ((mobileHeader.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
      (mobileHeader.match(/<animateTransform\b/g) || []).length < 5 ||
      !mobileHeader.includes('data-deep-field-motion="parallax-drift"') ||
      (mobileHeader.match(/data-meteor=/g) || []).length < 3) {
    fail('mobile Hero lost visible layered cinematic deep-space motion in ' + theme);
  }
  for (const [heroSource, heroLabel] of [
    [header, 'desktop Hero'],
    [mobileHeader, 'mobile Hero']
  ]) {
    if (!heroSource.includes('data-hero-content="identity-only"') ||
        !heroSource.includes('data-hero-fact-scope="identity-and-purpose"') ||
        !heroSource.includes('data-hero-identity-vector="x-zero-aleph-infinity"')) {
      fail(heroLabel + ' lost identity-only semantic contract in ' + theme);
    }
    if (heroSource.includes('data-hero-context-lane=')) {
      fail(heroLabel + ' reintroduced cross-domain context lanes in ' + theme);
    }
    for (const forbidden of [
      'SOURCE REPOS',
      'ACTIVE / 30D',
      'CONTRIBUTIONS / 365D',
      'CODE MIX',
      ' source repos',
      ' languages',
      ' active / 30d',
      ' contributions / 365d'
    ]) {
      if (heroSource.includes(forbidden)) {
        fail(heroLabel + ' leaks a cross-domain fact: ' + forbidden + ' in ' + theme);
      }
    }
  }
  const longViewContract = domainVisualContracts.find(contract => contract.domain === 'long');
  if (!archive.includes('data-visual-grammar="' + longViewContract.visual + '"') ||
      !archive.includes('data-motion-grammar="' + longViewContract.motion + '"')) {
    fail('Long View portfolio timefield missing in ' + theme);
  }

  const mobileArchive = read('assets/profile-archive-mobile-' + theme + '.svg');
  const portfolioVisuals = [
    [read('assets/profile-galaxy-' + theme + '.svg'), 'Portfolio Galaxy'],
    [systems, 'Portfolio Systems'],
    [mobileSystems, 'Mobile Portfolio Systems'],
    [archive, 'Portfolio timeline'],
    [mobileArchive, 'Mobile Portfolio timeline']
  ];
  const portfolioForbiddenFacts = [
    'LATEST PUSH',
    'LATEST PUBLIC PUSH',
    'ACTIVE/30D',
    'active / 30d',
    'data-system-recent=',
    'data-recent=',
    'COLOR = PRIMARY LANGUAGE',
    'LANGUAGES ·'
  ];
  const portfolioLanguages = [...new Set(
    (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
      .map(repo => String(repo?.language || '').trim())
      .filter(Boolean)
  )];
  for (const [asset, label] of portfolioVisuals) {
    for (const forbidden of portfolioForbiddenFacts) {
      if (asset.includes(forbidden)) fail(label + ' leaked Activity/Research fact: ' + forbidden + ' in ' + theme);
    }
    for (const language of portfolioLanguages) {
      if (asset.includes('>' + language + '<')) {
        fail(label + ' leaked Research technology label: ' + language + ' in ' + theme);
      }
    }
  }
}

for (const theme of ['light','dark']) {
  const header = read('assets/profile-header-' + theme + '.svg');
  const mobileHeader = read('assets/profile-header-mobile-' + theme + '.svg');
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const mobileGalaxy = read('assets/profile-galaxy-mobile-' + theme + '.svg');

  for (const [source, label, domain] of [
    [header, 'desktop Hero', 'hero'],
    [mobileHeader, 'mobile Hero', 'hero'],
    [galaxy, 'desktop Galaxy', 'galaxy'],
    [mobileGalaxy, 'mobile Galaxy', 'galaxy']
  ]) {
    if (!source.includes('data-motion-dna="' + domain + '"') ||
        !source.includes('data-motion-dna-seed=') ||
        !source.includes('data-motion-energy=')) {
      fail(label + ' lost signature-surface Motion DNA in ' + theme);
    }
  }

  const systems = read('assets/profile-systems-' + theme + '.svg');
  const systemsMobile = read('assets/profile-systems-mobile-' + theme + '.svg');
  const archive = read('assets/profile-archive-' + theme + '.svg');
  const archiveMobile = read('assets/profile-archive-mobile-' + theme + '.svg');
  if ((systems.match(/data-system-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0)) ||
      (systemsMobile.match(/data-mobile-system-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0))) {
    fail('Systems lifecycle encoding missing or under-populated in ' + theme);
  }
  if ((archive.match(/data-repo-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0)) ||
      (archiveMobile.match(/data-mobile-repo-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0))) {
    fail('Long View portfolio lifecycle encoding missing or under-populated in ' + theme);
  }

  if (!header.includes('data-visual-grammar="cinematic-deep-field-banner"') ||
      !header.includes('data-motion-grammar="nebula-meteor-parallax"')) {
    fail('Sweet Banner cinematic grammar missing in ' + theme);
  }
  if ((header.match(/data-meteor=/g) || []).length < 1 ||
      !header.includes('data-cosmic-dust="foreground"') ||
      !header.includes('data-hero-core-glow="procedural"') ||
      !header.includes('data-composition-dna="live"')) {
    fail('Sweet Banner lost procedural meteor / dust / composition layers in ' + theme);
  }
  if ((mobileHeader.match(/data-meteor=/g) || []).length < 1 ||
      !mobileHeader.includes('data-cosmic-dust="foreground"') ||
      !mobileHeader.includes('data-composition-dna="live"')) {
    fail('mobile Sweet Banner lost procedural cinematic layers in ' + theme);
  }

  if (!galaxy.includes('data-visual-grammar="live-galaxy-portfolio"') ||
      !galaxy.includes('data-motion-grammar="spiral-rotation-and-pulse"') ||
      !galaxy.includes('data-data-authority="github-live"') ||
      !galaxy.includes('data-galaxy-content="portfolio-only"') ||
      !galaxy.includes('data-galaxy-fact-scope="repository-identity"')) {
    fail('Portfolio Galaxy authority metadata missing in ' + theme);
  }
  const canonicalRepoCount = Array.isArray(data.repositories?.source) ? data.repositories.source.length : 0;
  const minimumProjectNodes = Math.min(4, Math.max(1, canonicalRepoCount));
  if ((galaxy.match(/data-galaxy-arm=/g) || []).length !== 4 ||
      (galaxy.match(/data-galaxy-data-node=/g) || []).length < minimumProjectNodes ||
      !galaxy.includes('data-galaxy-rotation="slow-spiral"')) {
    fail('Portfolio Galaxy must preserve four project orbits with live repository nodes in ' + theme);
  }
  if (!galaxy.includes('data-galaxy-structure="' + domainVisualManifest.galaxy.structure + '"') ||
      !galaxy.includes('data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '"') ||
      !galaxy.includes('data-galaxy-core="' + domainVisualManifest.galaxy.core + '"') ||
      (galaxy.match(/data-galaxy-dust-lane=/g) || []).length !== Number(domainVisualManifest.galaxy.dustLanes || 0)) {
    fail('Portfolio Galaxy lost restrained physical spiral structure in ' + theme);
  }
  for (const sector of ['ORBIT 01','ORBIT 02','ORBIT 03','ORBIT 04']) {
    if (!galaxy.includes('>' + sector + '<')) {
      fail('Portfolio Galaxy lost project orbit ' + sector + ' in ' + theme);
    }
  }
  for (const forbidden of ['>RESEARCH<','>SYSTEMS<','>STACK<','>IMPACT<',' contributions<',' stars<',' collab repos<',' recent PRs<','% code<']) {
    if (galaxy.includes(forbidden)) fail('Portfolio Galaxy leaked cross-domain fact: ' + forbidden + ' in ' + theme);
  }
  if (!mobileGalaxy.includes('data-mobile-surface="galaxy"') ||
      !mobileGalaxy.includes('data-galaxy-content="portfolio-only"') ||
      (mobileGalaxy.match(/data-mobile-galaxy-arm=/g) || []).length !== 4) {
    fail('mobile Portfolio Galaxy lost four-orbit project composition in ' + theme);
  }
  if (!mobileGalaxy.includes('data-galaxy-structure="' + domainVisualManifest.galaxy.structure + '"') ||
      !mobileGalaxy.includes('data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '"') ||
      !mobileGalaxy.includes('data-galaxy-core="' + domainVisualManifest.galaxy.core + '"') ||
      (mobileGalaxy.match(/data-galaxy-dust-lane=/g) || []).length !== Number(domainVisualManifest.galaxy.dustLanes || 0)) {
    fail('mobile Portfolio Galaxy lost restrained physical spiral structure in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const depth = read('assets/profile-contrib3d-' + theme + '.svg');
  const mobileDepth = read('assets/profile-contrib3d-mobile-' + theme + '.svg');
  if (!depth.includes('data-visual-grammar="isometric-contribution-field"') ||
      !depth.includes('data-motion-grammar="isometric-scan"') ||
      !depth.includes('data-depth-authority="github-calendar"')) {
    fail('3D contribution field authority missing in ' + theme);
  }
  if ((depth.match(/data-depth-bar="1"/g) || []).length < 10 ||
      !depth.includes('data-isometric-grid="53x7"') ||
      !depth.includes('data-depth-scan="1"')) {
    fail('3D contribution field lost real 53x7 depth geometry in ' + theme);
  }
  if (!mobileDepth.includes('data-mobile-surface="contrib3d"') ||
      !mobileDepth.includes('data-isometric-grid="53x7"')) {
    fail('mobile 3D contribution field lost 53x7 authority in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const handoffGrammars = new Set();
  const domainMotionGrammars = new Set();
  for (const contract of domainVisualContracts) {
    const surface = read('assets/profile-' + contract.stem + '-' + theme + '.svg');
    if (!surface.includes('data-handoff-signature="' + contract.domain + '"') ||
        !surface.includes('data-handoff-grammar="' + contract.handoff + '"')) {
      fail('embedded handoff signature drifted for ' + contract.stem + ' in ' + theme);
    }
    if (!surface.includes('data-motion-dna="' + contract.domain + '"') ||
        !surface.includes('data-motion-dna-seed=') ||
        !surface.includes('data-motion-energy=')) {
      fail('data-derived motion DNA missing for ' + contract.stem + ' in ' + theme);
    }
    if (!surface.includes('data-domain-register="' + contract.domain + '"')) {
      fail(contract.stem + ' desktop lost editorial register in ' + theme);
    }
    handoffGrammars.add(contract.handoff);
    domainMotionGrammars.add(contract.motion);
  }
  if (handoffGrammars.size !== domainVisualContracts.length) {
    fail('embedded handoff signatures repeated a visual grammar in ' + theme);
  }
  if (domainMotionGrammars.size !== domainVisualContracts.length) {
    fail('domain cosmic motions repeated a visual grammar in ' + theme);
  }
}


for (const theme of ['light','dark']) {
  const hero = read('assets/profile-header-' + theme + '.svg');
  const mobileHero = read('assets/profile-header-mobile-' + theme + '.svg');
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const mobileGalaxy = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  for (const [source, name, minLayers] of [
    [hero, 'desktop Hero', 2],
    [mobileHero, 'mobile Hero', 2],
    [galaxy, 'desktop Galaxy', 1],
    [mobileGalaxy, 'mobile Galaxy', 1]
  ]) {
    if ((source.match(/data-nebula-parallax="visible"/g) || []).length < minLayers ||
        !source.includes('<animateTransform')) {
      fail(name + ' nebula must visibly drift with transform parallax in ' + theme);
    }
  }
}

for (const theme of ['light','dark']) {
  const heroHorizon = read('assets/profile-horizon-' + theme + '.svg');
  const galaxyHorizon = read('assets/profile-galaxy-horizon-' + theme + '.svg');

  for (const [source, label, variant] of [
    [heroHorizon, 'Hero Event Horizon', 'hero'],
    [galaxyHorizon, 'Galaxy Event Horizon', 'galaxy']
  ]) {
    if (!source.includes('data-visual-grammar="event-horizon-transition"') ||
        !source.includes('data-motion-grammar="contour-morph"') ||
        !source.includes('data-event-horizon-style="signal-shaped-v' + PROFILE_RENDER_CONTRACT + '"') ||
        !source.includes('data-event-horizon-variant="' + variant + '"') ||
        !source.includes('data-composition-dna="live"') ||
        !source.includes('data-transition-particles="signal-derived"')) {
      fail(label + ' lost signal-shaped live wave contract in ' + theme);
    }
    if ((source.match(/<animate attributeName="d"/g) || []).length < 3) {
      fail(label + ' lost contour morph layers in ' + theme);
    }
  }
}

if (transitionPolicy.standalonePanels !== 'cosmic-continuum' ||
    transitionPolicy.style !== 'event-horizon-plus-domain-cosmic-continuum' ||
    transitionPolicy.heroExit !== 'hero-event-horizon' ||
    transitionPolicy.galaxyExit !== 'galaxy-event-horizon' ||
    transitionPolicy.domainBoundary !== 'animated-cosmic-horizon') {
  fail('profile transition policy drifted from v54 layered cosmic-continuum authority');
}

for (const theme of ['light','dark']) {
  const continuumContracts = [
    ['research-horizon','research','spectral-residue-flow'],
    ['open-horizon','open','stellar-current-flow'],
    ['activity-horizon','activity','meteor-crossing-flow'],
    ['adoption-horizon','adoption','observatory-lens-flow']
  ];
  const seenMotions = new Set();
  for (const [stem, variant, motion] of continuumContracts) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!source.includes('data-visual-grammar="cosmic-domain-continuum"') ||
        !source.includes('data-motion-grammar="' + motion + '"') ||
        !source.includes('data-cosmic-continuum="true"') ||
        !source.includes('data-continuum-variant="' + variant + '"') ||
        !source.includes('data-volumetric-nebula=')) {
      fail(stem + ' lost its distinct v54 cosmic continuum contract in ' + theme);
    }
    seenMotions.add(motion);
  }
  if (seenMotions.size !== continuumContracts.length) {
    fail('cosmic domain transitions collapsed onto repeated motion grammar in ' + theme);
  }
}

for (const [locale, source] of readmes) {
  const heroStem = locale === 'zh' ? 'profile-horizon-zh-' : 'profile-horizon-';
  const galaxyStem = locale === 'zh'
    ? 'profile-galaxy-horizon-zh-'
    : 'profile-galaxy-horizon-';

  if (!source.includes(heroStem) || !source.includes(galaxyStem)) {
    fail(locale + ' README lost Event Horizon tonal separators');
  }
  for (const stem of ['research-horizon','open-horizon','activity-horizon','adoption-horizon']) {
    const expected = locale === 'zh'
      ? 'profile-' + stem + '-zh-'
      : 'profile-' + stem + '-';
    if (!source.includes(expected)) {
      fail(locale + ' README lost cosmic domain transition: ' + stem);
    }
  }
  if (source.includes('profile-transition-')) {
    fail(locale + ' README must not contain generic standalone transition surfaces');
  }

  const hardTopLevelBreaks = locale === 'zh'
    ? ['---\n\n## 作品','---\n\n## 研究与技术','---\n\n## 开源协作','---\n\n## 活动','---\n\n## 公开采用']
    : ['---\n\n## Portfolio','---\n\n## Research & Technology','---\n\n## Open Source Collaboration','---\n\n## Activity','---\n\n## Public Adoption'];
  for (const token of hardTopLevelBreaks) {
    if (source.includes(token)) {
      fail(locale + ' README retained a hard top-level thematic break: ' + token);
    }
  }
}

const assertAnimatedStarfield = (source, name, minStars = 8) => {
  if (!source.includes('data-animated-starfield="parallax-3-layer"')) {
    fail(name + ' lost the shared animated starfield primitive');
    return;
  }
  if ((source.match(/data-star-layer=/g) || []).length < 3) {
    fail(name + ' must keep three parallax star layers');
  }
  if ((source.match(/data-animated-star="1"/g) || []).length < minStars) {
    fail(name + ' animated star population fell below ' + minStars);
  }
  if ((source.match(/<animateTransform\b/g) || []).length < 3) {
    fail(name + ' starfield lost three-layer drift animation');
  }
};

const canonicalFocus = data.visualModel?.focus || {};
if (canonicalFocus.policy !== 'relative-domain-energy-v1') {
  fail('canonical visual focus policy missing or stale');
}
const canonicalFocusWeights =
  canonicalFocus.weights && typeof canonicalFocus.weights === 'object'
    ? canonicalFocus.weights
    : {};
for (const contract of domainVisualContracts) {
  const weight = Number(canonicalFocusWeights[contract.domain]);
  if (!Number.isFinite(weight) || weight < .52 || weight > 1) {
    fail('canonical focus weight invalid for ' + contract.domain);
  }
}

for (const theme of ['light','dark']) {
  const nav = read('assets/profile-navigation-' + theme + '.svg');
  const navMobile = read('assets/profile-navigation-mobile-' + theme + '.svg');
  if (!nav.includes('data-detail-cosmic-field="navigation"') ||
      !nav.includes('data-navigation-cosmic-field="filament-trace"') ||
      !nav.includes('<animateMotion')) {
    fail('desktop navigation lost deep-field cosmic filament motion in ' + theme);
  }
  if (!navMobile.includes('data-detail-cosmic-field="navigation-mobile"') ||
      !navMobile.includes('data-navigation-cosmic-field="filament-trace-mobile"') ||
      !navMobile.includes('<animateMotion')) {
    fail('mobile navigation lost deep-field cosmic filament motion in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const fullCosmicSurfaces = [
    ['header', read('assets/profile-header-' + theme + '.svg')],
    ['header-mobile', read('assets/profile-header-mobile-' + theme + '.svg')],
    ['galaxy', read('assets/profile-galaxy-' + theme + '.svg')],
    ['galaxy-mobile', read('assets/profile-galaxy-mobile-' + theme + '.svg')],
    ...domainVisualContracts.flatMap(contract => [
      [contract.stem, read('assets/profile-' + contract.stem + '-' + theme + '.svg')],
      [contract.stem + '-mobile', read('assets/profile-' + contract.stem + '-mobile-' + theme + '.svg')]
    ])
  ];
  for (const [label, source] of fullCosmicSurfaces) {
    if (!source.includes('data-volumetric-nebula=') ||
        !source.includes('data-nebula-motion="turbulence-drift-breathe"') ||
        !source.includes('<feTurbulence') ||
        !source.includes('<feDisplacementMap')) {
      fail(label + ' lost v54 animated volumetric nebula infrastructure in ' + theme);
    }
  }

  for (const stem of [
    'research-mosaic','cadence','metrics','capabilities','contrib3d','terrain',
    'trajectory','stars','milestones','topology','console','name','publications'
  ]) {
    const detail = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!detail.includes('data-detail-cosmic-field="' + stem + '"') ||
        !detail.includes('data-cosmic-role="secondary"')) {
      fail(stem + ' lost secondary cosmic field in ' + theme);
    }
  }
  const mobileDepth = read('assets/profile-contrib3d-mobile-' + theme + '.svg');
  if (!mobileDepth.includes('data-detail-cosmic-field="contrib3d-mobile"')) {
    fail('mobile contrib3d lost secondary cosmic field in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const galaxyMobile = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  const strongNebula = source => source.match(
    /data-volumetric-nebula="galaxy"[^>]*data-nebula-intensity="([\d.]+)"[^>]*data-nebula-motion-amplitude="([\d.]+)"[^>]*data-nebula-duration-scale="([\d.]+)"/
  );
  for (const [label, source, minIntensity, minAmplitude, maxDuration] of [
    ['desktop Galaxy', galaxy, 1.14, 1.20, .76],
    ['mobile Galaxy', galaxyMobile, 1.06, .98, .80]
  ]) {
    const match = strongNebula(source);
    if (!match ||
        Number(match[1]) < minIntensity ||
        Number(match[2]) < minAmplitude ||
        Number(match[3]) > maxDuration) {
      fail(label + ' cosmic motion strength regressed in ' + theme);
    }
  }

  const systems = read('assets/profile-systems-' + theme + '.svg');
  if (!systems.includes('data-lifecycle-traveling-beacon=') ||
      !systems.includes('<animateMotion')) {
    fail('Systems lost traveling constellation lifecycle beacons in ' + theme);
  }

  const activity = read('assets/profile-activity-' + theme + '.svg');
  if (!activity.includes('data-chronology-comet="work"') ||
      !activity.includes('data-chronology-comet="release"') ||
      !activity.includes('stroke-dashoffset')) {
    fail('Activity lost meteor chronology current in ' + theme);
  }

  const nav = read('assets/profile-navigation-' + theme + '.svg');
  if (!nav.includes('data-navigation-cosmic-field="filament-trace"') ||
      (nav.match(/<animateMotion\b/g) || []).length < 2) {
    fail('Navigation cosmic filament field became too static in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  assertAnimatedStarfield(read('assets/profile-header-' + theme + '.svg'), 'desktop Hero ' + theme, 200);
  assertAnimatedStarfield(read('assets/profile-header-mobile-' + theme + '.svg'), 'mobile Hero ' + theme, 100);
  assertAnimatedStarfield(read('assets/profile-galaxy-' + theme + '.svg'), 'desktop Galaxy ' + theme, 160);
  assertAnimatedStarfield(read('assets/profile-galaxy-mobile-' + theme + '.svg'), 'mobile Galaxy ' + theme, 90);

  for (const contract of domainVisualContracts) {
    const desktop = read('assets/profile-' + contract.stem + '-' + theme + '.svg');
    const mobile = read('assets/profile-' + contract.stem + '-mobile-' + theme + '.svg');
    const expectedFocus = Number(canonicalFocusWeights[contract.domain]).toFixed(3);
    if (!desktop.includes('data-atmosphere-animated="true"') ||
        !desktop.includes('data-atmosphere-motion="' + contract.atmosphereMotion + '"') ||
        !desktop.includes('data-visual-focus-weight="' + expectedFocus + '"')) {
      fail(contract.stem + ' desktop atmosphere lost canonical focus-aware ' + contract.atmosphereMotion + ' profile in ' + theme);
    }
    if (!mobile.includes('data-atmosphere-animated="true"') ||
        !mobile.includes('data-atmosphere-motion="' + contract.atmosphereMotion + '"') ||
        !mobile.includes('data-visual-focus-weight="' + expectedFocus + '"')) {
      fail(contract.stem + ' mobile atmosphere lost canonical focus-aware ' + contract.atmosphereMotion + ' profile in ' + theme);
    }
    if (contract.atmosphere === 'signal-nebula') {
      for (const [surface, label] of [[desktop, 'desktop'], [mobile, 'mobile']]) {
        if ((surface.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
            !surface.includes('<animateTransform')) {
          fail(contract.stem + ' ' + label + ' signal nebula lost visible parallax drift in ' + theme);
        }
      }
    }
    assertAnimatedStarfield(desktop, contract.stem + ' desktop atmosphere ' + theme, contract.desktopStars);
    assertAnimatedStarfield(mobile, contract.stem + ' mobile atmosphere ' + theme, contract.mobileStars);
  }
}

const forbiddenExternalWidgets = [
  'github-readme-stats',
  'github-profile-trophy',
  'readme-typing-svg',
  'streak-stats',
  'visitor-badge',
  'komarev.com',
  'img.shields.io'
];

for (const [locale, source] of readmes) {
  for (const token of forbiddenExternalWidgets) {
    if (source.toLowerCase().includes(token)) {
      fail(locale + ' third-party profile widget returned: ' + token);
    }
  }


  const contributorEvidenceBlock = generatedMarkerBlock(source, 'contributor_projects');
  for (const forbidden of ['★ ', '⑂ ', 'Python ·', 'Rust ·', 'TypeScript ·', 'JavaScript ·']) {
    if (contributorEvidenceBlock.includes(forbidden)) {
      fail(locale + ' external contributor evidence leaks non-collaboration project facts: ' + forbidden);
    }
  }

  const contributorMatch = source.match(
    /<!-- contributor_projects starts -->([\s\S]*?)<!-- contributor_projects ends -->/
  );
  if (contributorMatch) {
    const hrefs = [...contributorMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const expectedRepositories = Array.isArray(data.visualModel?.selection?.contributorProjects)
      ? data.visualModel.selection.contributorProjects
      : [];
    if (hrefs.length !== expectedRepositories.length) {
      fail(locale + ' External contributor portfolio must match adaptive selection view-model');
    }
    for (const repository of expectedRepositories) {
      const expectedHref = 'https://github.com/' + repository;
      if (!hrefs.includes(expectedHref)) {
        fail(locale + ' External contributor portfolio missing selected repository: ' + repository);
      }
    }
    const internal = new Set(
      (data.contributions?.collaboration?.contributorPortfolio?.internalNamespaces || [])
        .map(value => String(value || '').toLowerCase())
    );
    for (const href of hrefs) {
      const match = href.match(/^https:\/\/github\.com\/([^/]+)\/([^/?#]+)(?:$|[?#])/);
      if (!match) {
        fail(locale + ' External contributor portfolio must link to a canonical GitHub repository: ' + href);
        continue;
      }
      if (internal.has(match[1].toLowerCase()) || contributorNamespaceIsInternal(match[1])) {
        fail(locale + ' External contributor portfolio leaked an internal namespace: ' + href);
      }
    }
  }

  const selectedSystemsMatch = source.match(
    /<!-- selected_systems starts -->([\s\S]*?)<!-- selected_systems ends -->/
  );
  if (selectedSystemsMatch) {
    const metadataRows = [...selectedSystemsMatch[1].matchAll(/<p><sub>([^<]*)<\/sub><\/p>/g)]
      .map(match => match[1]);
    const repoLanguages = [...new Set(
      (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
        .map(repo => String(repo?.language || '').trim())
        .filter(Boolean)
    )];
    for (const row of metadataRows) {
      for (const language of repoLanguages) {
        if (row.split(' · ').includes(language)) {
          fail(locale + ' Portfolio repository details leaked Research technology metadata: ' + language);
        }
      }
    }
  }

  const collaborationMatch = source.match(
    /<!-- collaboration_stream starts -->([\s\S]*?)<!-- collaboration_stream ends -->/
  );
  if (collaborationMatch) {
    const hrefs = [...collaborationMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const links = hrefs.length;
    const expectedLinks = Array.isArray(data.visualModel?.selection?.collaborationPullRequests)
      ? data.visualModel.selection.collaborationPullRequests.length
      : 0;
    if (links !== expectedLinks) {
      fail(locale + ' Collaboration evidence must match adaptive selection view-model');
    }
    if (Number(state.collaborationEvidenceCount || 0) !== links) {
      fail(locale + ' Collaboration evidence link count must match profile state');
    }
    const collaborationRepositories = hrefs.map(href => {
      const match = href.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/\d+/);
      return match?.[1] || '';
    }).filter(Boolean);
    if (new Set(collaborationRepositories).size !== collaborationRepositories.length) {
      fail(locale + ' Collaboration evidence must contain at most one representative PR per repository');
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
    const selectedNames = Array.isArray(data.visualModel?.selection?.systems)
      ? data.visualModel.selection.systems
      : [];
    const selectedReposByName = new Map(
      (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
        .map(repo => [repo.name, repo])
    );
    for (const name of selectedNames) {
      const repo = selectedReposByName.get(name);
      if (!repo?.url || !selectedMatch[1].includes('href="' + repo.url + '"')) {
        fail(locale + ' Selected Systems is missing adaptive repository: ' + name);
      }
    }
    if (selectedMatch[1].includes('Public source repository.')) {
      fail(locale + ' Selected Systems contains placeholder prose');
    }
  }
}

const chipMarkers = [
  'profile_identity',
  'current_signal',
  'selected_systems',
  'repository_catalog',
  'contributor_projects',
  'collaboration_stream',
  'activity_stream',
  'publication_stream',
  'writing_stream'
];

const assertGeneratedPillLinks = (source, locale, name) => {
  const start = '<!-- ' + name + ' starts -->';
  const end = '<!-- ' + name + ' ends -->';
  const a = source.indexOf(start);
  const b = source.indexOf(end);
  if (a < 0 || b < a) return;

  const body = source.slice(a + start.length, b);
  for (const match of body.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    const localPill = match[1].includes('./assets/links/');
    const shieldsIdentity =
      name === 'profile_identity' &&
      match[1].includes('https://img.shields.io/static/v1?');
    if (!localPill && !shieldsIdentity) {
      fail(locale + ' generated UI link must use an approved capsule/badge in marker: ' + name);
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
  if (publicationCount === 0 && /profile-publications/.test(publicationBody)) {
    fail(locale + ' publication view must stay hidden when ORCID works are empty');
  }
  if (publicationCount > 0 && !/^###\s+/m.test(publicationBody)) {
    fail(locale + ' publication view missing inside Research despite ORCID works');
  }
  if (publicationCount > 0) {
    const expectedVisual = locale === 'zh'
      ? 'profile-publications-zh-light.svg'
      : 'profile-publications-light.svg';
    if (!publicationBody.includes(expectedVisual)) fail(locale + ' publication constellation missing despite ORCID works');
  }
  const writingBody = generatedMarkerBlock(source, 'writing_stream');
  const writingItems = Array.isArray(data.writing?.items) ? data.writing.items : [];
  const selectedWriting = Array.isArray(data.visualModel?.selection?.writing)
    ? data.visualModel.selection.writing
    : [];
  if (writingItems.length === 0 && /<details\b/.test(writingBody)) {
    fail(locale + ' Recent writing must stay hidden when no feed entries exist');
  }
  if (writingItems.length > 0) {
    if (!/^\s*<details(?:\s+open)?>/m.test(writingBody)) {
      fail(locale + ' Recent writing disclosure missing despite feed entries');
    }
    const hrefs = [...writingBody.matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    if (hrefs.length !== selectedWriting.length) {
      fail(locale + ' Recent writing must match adaptive selection count');
    }
    for (const url of selectedWriting) {
      if (!hrefs.includes(url)) fail(locale + ' Recent writing missing selected URL: ' + url);
    }
  }
}

if (!readme.includes('profile-footprint-light.svg')) fail('English README open-source footprint missing');
if (!readmeZh.includes('profile-footprint-zh-light.svg')) fail('Chinese README open-source footprint missing');
if (Array.isArray(data.achievements) && data.achievements.length > 0) {
  for (const [locale, source] of readmes) {
    const wall = generatedMarkerBlock(source, 'achievement_wall');
    const canonicalAssets = data.achievements
      .map(item => String(item?.imageUrl || '').trim())
      .filter(Boolean);

    if (canonicalAssets.some(url => !/^https:\/\/github\.githubassets\.com\//.test(url))) {
      fail(locale + ' canonical achievement data contains a non-GitHub asset');
    }
    for (const url of canonicalAssets) {
      const renderedUrl = url.replaceAll('&', '&amp;');
      if (!wall.includes('src="' + renderedUrl + '"') && !wall.includes('src="' + url + '"')) {
        fail(locale + ' Achievement wall must render canonical live badge asset: ' + url);
      }
    }

    const renderedAchievementImages = [...wall.matchAll(
      /<img\b[^>]+src="(https:\/\/github\.githubassets\.com\/[^"]+)"[^>]*>/g
    )];
    if (renderedAchievementImages.length !== canonicalAssets.length) {
      fail(locale + ' Achievement wall rendered badge count does not match canonical live data');
    }
    if (/profile-achievements-(?:zh-)?(?:light|dark)\.svg/.test(wall)) {
      fail(locale + ' Achievement wall must not use redrawn local medallion SVGs');
    }
  }
}



if (readme.includes('profile-console-light.svg')) fail('English README must not expose duplicate live console');
if (readmeZh.includes('profile-console-zh-light.svg')) fail('Chinese README must not expose duplicate live console');
if (!readme.includes('## Activity')) fail('English Activity domain heading missing');
if (!readmeZh.includes('## 活动')) fail('Chinese Activity domain heading missing');

if (!/^[a-f0-9]{64}$/.test(String(state.snapshotHash || ''))) {
  fail('.profile-state.json snapshotHash must be SHA-256');
}
if (!Number.isInteger(state.repositoriesChecked) || state.repositoriesChecked < 0) {
  fail('.profile-state.json repositoriesChecked is invalid');
}

if (state.version !== PROFILE_RENDER_CONTRACT) {
  fail('.profile-state.json version must be ' + PROFILE_RENDER_CONTRACT);
}
if (!Number.isInteger(state.externalPullRequests365) || state.externalPullRequests365 < 0) {
  fail('.profile-state.json externalPullRequests365 is invalid');
}
if (!Number.isInteger(state.collaborationEvidenceCount) || state.collaborationEvidenceCount < 0 || state.collaborationEvidenceCount > viewCapacity.collaborationPullRequests) {
  fail('.profile-state.json collaborationEvidenceCount is invalid');
}
if (!Number.isInteger(state.contributorProjectCount) || state.contributorProjectCount < 0) {
  fail('.profile-state.json contributorProjectCount is invalid');
}
if (!Number.isInteger(state.contributorPortfolioCount) || state.contributorPortfolioCount < 0 || state.contributorPortfolioCount > viewCapacity.contributorProjects) {
  fail('.profile-state.json contributorPortfolioCount is invalid');
}
if (!Number.isInteger(state.contributorSearchTotal) || state.contributorSearchTotal < 0) {
  fail('.profile-state.json contributorSearchTotal is invalid');
}
if (state.collaborationEvidenceCount > state.externalPullRequests365) {
  fail('.profile-state.json collaborationEvidenceCount cannot exceed aggregate externalPullRequests365');
}
if (hasCanonicalContribution && state.collaborationEvidenceCount < 1) {
  fail('canonical now.contributing exists without collaboration evidence');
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
if (workflow.includes('repository_dispatch:')) {
  fail('event-driven repository_dispatch must remain removed');
}
if (exists('vercel.json') || exists('api/github-webhook.js')) {
  fail('external webhook/Vercel artifacts must remain removed');
}

if (data.schemaVersion !== PROFILE_DATA_SCHEMA_VERSION) fail('profile-data.json schemaVersion must match composition contract');
if (!/^[a-f0-9]{64}$/.test(String(data.snapshotHash || ''))) fail('profile-data.json snapshotHash must be SHA-256');
if (!data.identity?.login) fail('profile-data.json identity.login is missing');
if (!String(data.identity?.createdAt || '').trim()) fail('profile-data.json identity.createdAt is missing');
if (!Array.isArray(data.repositories?.source)) fail('profile-data.json repositories.source must be an array');
for (const [index, repo] of (Array.isArray(data.repositories?.source) ? data.repositories.source : []).entries()) {
  if (!String(repo?.createdAt || '').trim()) fail('profile-data.json repositories.source[' + index + '].createdAt is missing');
}
if (!Array.isArray(data.languages)) fail('profile-data.json languages must be an array');
if (!data.visualModel?.languageColorAuthority?.source ||
    !data.visualModel?.languageColorAuthority?.colors ||
    typeof data.visualModel.languageColorAuthority.colors !== 'object') {
  fail('profile-data.json language color authority is missing');
}
if (!Array.isArray(data.researchSignals)) fail('profile-data.json researchSignals must be an array');
if (data.visualModel?.selection?.policy !== 'adaptive-coverage-v1') {
  fail('profile-data.json must expose adaptive selection policy');
}
for (const key of ['systems','languages','researchSignals','recentRepositories','contributorProjects','collaborationRepositories','collaborationPullRequests','releases','publications','writing','longView']) {
  if (!data.visualModel?.selection?.diagnostics?.[key]) {
    fail('profile-data.json adaptive selection diagnostics missing: ' + key);
  }
}
if (!Array.isArray(data.publications)) fail('profile-data.json publications must be an array');
if (!data.writing || typeof data.writing !== 'object' || !Array.isArray(data.writing.items)) {
  fail('profile-data.json writing authority must expose an items array');
}
if (data.writing?.feedUrl && !/^https?:\/\//.test(String(data.writing.feedUrl))) {
  fail('profile-data.json writing.feedUrl must be an absolute HTTP(S) URL');
}
if (!Array.isArray(data.achievements)) fail('profile-data.json achievements must be an array');
for (const [index, item] of (Array.isArray(data.achievements) ? data.achievements : []).entries()) {
  if (!String(item?.slug || '').trim()) fail('profile-data.json achievements[' + index + '].slug is missing');
  if (!String(item?.name || '').trim()) fail('profile-data.json achievements[' + index + '].name is missing');
  if (!/^https:\/\/github\.com\//.test(String(item?.url || ''))) {
    fail('profile-data.json achievements[' + index + '].url must be a GitHub URL');
  }
}
if (!data.contributions?.current?.summary) fail('profile-data.json current contribution summary missing');
if (!data.contributions?.previous?.summary) fail('profile-data.json previous contribution summary missing');
if (!Array.isArray(data.contributions?.collaboration?.contributorPortfolio?.projects)) {
  fail('profile-data.json contributor portfolio projects must be an array');
}
if (contributorPortfolio.namespacePolicy !== 'profile-root-derived-v1') {
  fail('profile-data.json contributor namespace policy is stale');
}
for (const [index, project] of (Array.isArray(contributorPortfolio.projects)
  ? contributorPortfolio.projects
  : []).entries()) {
  if (contributorNamespaceIsInternal(project?.owner)) {
    fail('profile-data.json contributor portfolio contains internal namespace at index ' + index);
  }
}
if (!Array.isArray(data.stars?.history)) fail('profile-data.json stars.history must be an array');
for (const domain of Object.entries(domainVisualManifest)
  .filter(([, spec]) => Boolean(spec?.motion))
  .map(([domain]) => domain)) {
  const dna = data.visualModel?.motionDna?.[domain];
  if (!dna?.seed || !Number.isFinite(Number(dna?.energy)) ||
      !Number.isFinite(Number(dna?.amplitudeScale)) ||
      !Number.isFinite(Number(dna?.durationScale))) {
    fail('profile-data.json visualModel.motionDna.' + domain + ' is incomplete');
  }
}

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
)) {
    fail(locale + ' name story must not expose raw TeX syntax for aleph-zero');
  }
  if (!source.includes('ℵ₀')) {
    fail(locale + ' name story must render aleph-zero with the portable Unicode glyph ℵ₀');
  }
}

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
  if (!source.includes('rx="15.5"')) {
    fail('link label lost colorful rounded-pill geometry: ' + name);
  }
  const languagePill = name.startsWith('language-');
  if (!languagePill && !/<circle\b/.test(source)) {
    fail('link label lost its colored provider-mark disc: ' + name);
  }
  if (languagePill) {
    if (/<circle\b/.test(source) || source.includes('>文<')) {
      fail('language switch must remain text-only with no stray glyph disc: ' + name);
    }
    if (!source.includes('data-pill-kind="language"') || !source.includes('text-anchor="middle"')) {
      fail('language switch lost centered text-only pill geometry: ' + name);
    }
  }
  if (source.includes('stroke="#3a3d42"')) {
    fail('link label regressed to monochrome editorial hairline styling: ' + name);
  }
  if (!source.includes('height="32"')) {
    fail('link pill height contract drifted: ' + name);
  }
}

for (const name of linkAssets) {
  if (!/-h[a-f0-9]{8}\.svg$/.test(name)) {
    fail('link pill filename must end in an explicit stable h+8-char identity hash: ' + name);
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
  const width = Number(source.match(/width="(\d+(?:\.\d+)?)" height="32"/)?.[1] || 0);
  if (!width || width < 56 || width > 420) {
    fail('link pill width outside budget: ' + name + ' (' + width + ')');
  }
}

if (linkAssetBytes > 196608) {
  fail('combined link-pill payload exceeds 192 KiB budget: ' + linkAssetBytes + ' bytes');
}

for (const [locale, source] of readmes) {
  const pillRefs = [...source.matchAll(/<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="32"><\/a>/g)];
  if (pillRefs.length < 8) {
    fail(locale + ' README does not expose enough generated link pills');
  }
  for (const match of pillRefs) {
    if (!linkAssets.includes(match[1])) {
      fail(locale + ' README references missing link pill asset: ' + match[1]);
    }
  }
}

for (const [locale, source] of readmes) {
  const entries = [...source.matchAll(/<details(\s+open)?[^>]*>\s*<summary><b>([^<]+)<\/b>/g)]
    .map(match => ({ open: Boolean(match[1]), title: match[2].trim() }));
  const byTitle = new Map(entries.map(item => [item.title, item.open]));
  const contract = progressiveDisclosureContract[locale] || {};
  const optional = new Set(PROFILE_OPTIONAL_DISCLOSURES[locale] || []);
  for (const [title, shouldOpen] of Object.entries(contract)) {
    if (!byTitle.has(title)) {
      if (!optional.has(title)) fail(locale + ' disclosure contract title missing: ' + title);
      continue;
    }
    if (byTitle.get(title) !== shouldOpen) {
      fail(locale + ' disclosure default state drifted: ' + title);
    }
  }
}

for (const snakeAsset of [
  'assets/github-contribution-grid-snake.svg',
  'assets/github-contribution-grid-snake-dark.svg'
]) {
  if (!exists(snakeAsset)) {
    fail('Platane/snk contribution asset missing: ' + snakeAsset);
    continue;
  }
  const snakeSource = read(snakeAsset);
  if (!snakeSource.includes('<svg') || snakeSource.length < 10000) {
    fail('Platane/snk contribution asset is invalid or unexpectedly small: ' + snakeAsset);
  }
  const eatenCellAnimations = (snakeSource.match(/@keyframes c[0-9a-z]+{/g) || []).length;
  const growthSegments = (snakeSource.match(/data-growth-segment="/g) || []).length;
  if (!snakeSource.includes('data-growth-mode="one-eaten-cell-one-segment"') ||
      !snakeSource.includes('data-growth-source="Platane-snk-route"')) {
    fail('contribution snake lost one-cell-one-segment growth metadata: ' + snakeAsset);
  }
  if (!eatenCellAnimations || growthSegments !== eatenCellAnimations) {
    fail('contribution snake growth count must equal eaten contribution-cell count: ' +
      snakeAsset + ' (' + growthSegments + ' growth vs ' + eatenCellAnimations + ' eaten)');
  }
}

for (const [locale, source] of readmes) {
  const heading = locale === 'zh' ? '活动' : 'Activity';
  const block = sectionBlock(source, heading);
  if (!block.includes('srcset="./assets/github-contribution-grid-snake-dark.svg"') ||
      !block.includes('srcset="./assets/github-contribution-grid-snake.svg"')) {
    fail(locale + ' Activity must expose light/dark Platane/snk contribution snake');
  }
}

const workflow = read('.github/workflows/update-profile.yml');
if (!workflow.includes('uses: Platane/snk/svg-only@v3')) {
  fail('workflow must generate contribution snake with Platane/snk/svg-only@v3');
}
if (!workflow.includes('assets/github-contribution-grid-snake.svg') ||
    !workflow.includes('assets/github-contribution-grid-snake-dark.svg?palette=github-dark')) {
  fail('workflow contribution snake output contract drifted');
}
if (!workflow.includes('scripts/augment-snake-growth.mjs') ||
    !workflow.includes('Grow snake one segment per eaten contribution cell')) {
  fail('workflow must augment Platane/snk with one-cell-one-segment growth');
}
const integrityWorkflow = read('.github/workflows/profile-integrity.yml');
if (!integrityWorkflow.includes('uses: Platane/snk/svg-only@v3') ||
    !integrityWorkflow.includes('scripts/augment-snake-growth.mjs')) {
  fail('profile integrity workflow must materialize the same grown snake pipeline');
}

const updaterSource = read('scripts/update-profile.mjs');
const state = JSON.parse(read('.profile-state.json'));
if (!exists('profile-data.json')) fail('canonical profile-data.json is missing');
const data = exists('profile-data.json') ? JSON.parse(read('profile-data.json')) : {};

const selectedCollaborationRepositories = new Set(
  Array.isArray(data.visualModel?.selection?.collaborationRepositories)
    ? data.visualModel.selection.collaborationRepositories
    : []
);
const selectedOpenSourceFlowTotals = (
  Array.isArray(data.contributions?.collaboration?.repositories)
    ? data.contributions.collaboration.repositories
    : []
).filter(item => selectedCollaborationRepositories.has(String(item?.repository || '')))
  .reduce((acc, item) => {
    acc.commits += Number(item?.commits || 0);
    acc.pullRequests += Number(item?.pullRequests || 0);
    acc.reviews += Number(item?.reviews || 0);
    return acc;
  }, { commits: 0, pullRequests: 0, reviews: 0 });

const canonicalLogin = String(data.identity?.login || '').trim();

const contributorPortfolio = data.contributions?.collaboration?.contributorPortfolio || {};
const contributorNamespaceRoot = String(
  contributorPortfolio.namespaceRoot || data.identity?.login || ''
).trim().toLowerCase();
const contributorNamespaceIsInternal = value => {
  const candidate = String(value || '').trim().toLowerCase();
  const explicit = new Set(
    (Array.isArray(contributorPortfolio.internalNamespaces)
      ? contributorPortfolio.internalNamespaces
      : [])
      .map(item => String(item || '').trim().toLowerCase())
      .filter(Boolean)
  );
  return Boolean(candidate) && (
    explicit.has(candidate) ||
    (contributorNamespaceRoot && (
      candidate === contributorNamespaceRoot ||
      candidate.startsWith(contributorNamespaceRoot + '-') ||
      candidate.startsWith(contributorNamespaceRoot + '_') ||
      candidate.startsWith(contributorNamespaceRoot + '.')
    ))
  );
};



const authorityScriptFiles = Object.freeze([
  'scripts/update-profile.mjs',
  'scripts/profile-selection-policy.mjs',
  'scripts/profile-motion-dna.mjs',
  'scripts/profile-visual-contracts.mjs',
  'scripts/profile-composition-contracts.mjs',
  'scripts/profile-source-client.mjs',
  'scripts/profile-scale-contracts.mjs'
]);
const authoritySource = authorityScriptFiles.map(read).join('\n');

if (/PROFILE_ORCID\s*\|\|\s*['"]\d{4}-\d{4}-\d{4}-[\dX]{4}['"]/i.test(authoritySource)) {
  fail('profile source authority must not contain a hard-coded ORCID identity');
}
if (/const\s+languageColors\s*=\s*\{/.test(authoritySource)) {
  fail('profile source authority must not restore a hand-maintained language color table');
}
if (/\b(?:youtube|instagram|twitter|patreon|linkedin|mastodon|bluesky)\b/i.test(authoritySource)) {
  fail('profile source authority must not contain a hand-maintained social-provider inventory');
}
if (/heroGeometrySvg|data-hero-visual=["']cosmos["']/.test(authoritySource)) {
  fail('profile source authority must not restore obsolete fixed Hero geometry');
}

const canonicalPersonalFacts = [
  canonicalLogin,
  String(data.identity?.orcid?.id || '').trim(),
  ...(Array.isArray(data.identity?.social) ? data.identity.social.map(item => String(item?.url || '').trim()) : []),
  ...(Array.isArray(data.repositories?.source) ? data.repositories.source.map(item => String(item?.name || '').trim()) : []),
  ...(Array.isArray(data.achievements) ? data.achievements.map(item => String(item?.slug || '').trim()) : [])
]
  .filter(value => value.length >= 4)
  .filter((value, index, values) => values.indexOf(value) === index);

for (const fact of canonicalPersonalFacts) {
  if (authoritySource.toLowerCase().includes(fact.toLowerCase())) {
    fail('profile source authority contains canonical personal fact instead of deriving it: ' + fact);
  }
}

if (Number(data.schemaVersion || 0) !== PROFILE_DATA_SCHEMA_VERSION) {
  fail('canonical profile-data.json schemaVersion must match composition contract');
}

const expectedWorkflowBase =
  'https://github.com/' + String(data.identity?.login || '') + '/' +
  String(data.identity?.login || '') + '/actions/workflows/update-profile.yml';
for (const [locale, source] of readmes) {
  const workflowBlock = source.match(
    /<!-- workflow_status starts -->([\s\S]*?)<!-- workflow_status ends -->/
  )?.[1] || '';
  if (!workflowBlock.includes('href="' + expectedWorkflowBase + '"')) {
    fail(locale + ' native workflow status link is not owner-derived');
  }
  if (!workflowBlock.includes('src="' + expectedWorkflowBase + '/badge.svg?branch=main"')) {
    fail(locale + ' native workflow status badge is missing or not owner-derived');
  }
}

const canonicalNow = data.now || {};

const nowLaneDefinitions = Object.freeze([
  Object.freeze({ id: 'building', item: canonicalNow.building, labels: Object.freeze({ en: 'BUILDING', zh: '构建中' }), github: true }),
  Object.freeze({ id: 'shipping', item: canonicalNow.shipping, labels: Object.freeze({ en: 'SHIPPING', zh: '已发布' }), github: true }),
  Object.freeze({ id: 'contributing', item: canonicalNow.contributing, labels: Object.freeze({ en: 'CONTRIBUTING', zh: '协作中' }), github: true })
]);
const expectedNowLanes = nowLaneDefinitions.filter(lane => lane.item != null);

const hasCanonicalContribution = Boolean(
  canonicalNow.contributing?.repository &&
  canonicalNow.contributing?.url &&
  canonicalNow.contributing?.number
);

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
const selectedContributorProjects = new Set(
  Array.isArray(data.visualModel?.selection?.contributorProjects)
    ? data.visualModel.selection.contributorProjects
    : []
);
if (
  canonicalNow.contributing &&
  selectedContributorProjects.size > 0 &&
  !selectedContributorProjects.has(canonicalNow.contributing.repository)
) {
  fail('canonical now.contributing must prefer the selected high-signal external contributor project');
}
if (canonicalNow.site) {
  if (!/^https?:\/\//.test(String(canonicalNow.site.url || ''))) {
    fail('canonical now.site.url must be an absolute public URL');
  }
  if (!String(canonicalNow.site.host || '').trim()) {
    fail('canonical now.site.host is required');
  }
}

const currentSignalBlock = source =>
  source.match(/<!-- current_signal starts -->([\s\S]*?)<!-- current_signal ends -->/)?.[1] || '';

for (const [locale, source] of readmes) {
  const block = currentSignalBlock(source);
  const expectedCount = expectedNowLanes.length;

  for (const lane of nowLaneDefinitions) {
    const label = lane.labels[locale];
    const present = block.includes('<sub><b>' + label + '</b></sub>');
    if (Boolean(lane.item) !== present) {
      fail(locale + ' Current Signal lane presence does not match canonical now.' + lane.id);
    }
    if (lane.item?.url && !block.includes('href="' + String(lane.item.url).replaceAll('&', '&amp;') + '"') &&
        !block.includes('href="' + String(lane.item.url) + '"')) {
      fail(locale + ' Current Signal does not reference canonical now.' + lane.id + '.url');
    }
  }

  if (expectedCount === 0) {
    if (block.includes('data-profile-now-layout=')) {
      fail(locale + ' Current Signal must not render an empty live grid');
    }
    continue;
  }

  if (!block.includes('data-profile-now-layout="full-width-signal-rail"')) {
    fail(locale + ' Current Signal must use the canonical full-width signal-rail composition');
  }
  if (!block.includes('<table width="100%" data-profile-now-layout="full-width-signal-rail"')) {
    fail(locale + ' Current Signal must explicitly span the README content width');
  }
  if (!block.includes('data-live-lane-count="' + expectedCount + '"')) {
    fail(locale + ' Current Signal lane count metadata does not match canonical now facts');
  }

  const cellCount = (block.match(/<td\b/g) || []).length;
  const rowCount = (block.match(/<tr>/g) || []).length;
  if (cellCount !== expectedCount || rowCount !== 1) {
    fail(locale + ' Current Signal must render all canonical lanes in one full-width horizontal row');
  }
  if ((block.match(/align="center"/g) || []).length < expectedCount + 1) {
    fail(locale + ' Current Signal lanes and heading must remain centered across the full-width rail');
  }
  if (/rowspan=|colspan=/.test(block) || /<td[^>]*>\s*<\/td>/.test(block)) {
    fail(locale + ' Current Signal must not contain spanning or empty placeholder cells');
  }

  const hrefs = [...block.matchAll(/href="([^"]+)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&'));
  const expectedUrls = expectedNowLanes.map(lane => String(lane.item?.url || '')).filter(Boolean);
  if (hrefs.length !== expectedUrls.length ||
      expectedUrls.some(url => !hrefs.includes(url))) {
    fail(locale + ' Current Signal hyperlinks do not exactly match canonical now URLs');
  }

  const forbiddenNowDetails = [
    String(canonicalNow.building?.pushedAt || '').slice(0, 10),
    String(canonicalNow.building?.language || '').trim(),
    String(canonicalNow.shipping?.publishedAt || '').slice(0, 10),
    String(canonicalNow.shipping?.tag || '').trim(),
    String(canonicalNow.shipping?.name || '').trim(),
    canonicalNow.contributing?.number ? '#' + String(canonicalNow.contributing.number) : '',
    String(canonicalNow.contributing?.occurredAt || '').slice(0, 10),
    String(canonicalNow.contributing?.title || '').trim()
  ].filter(value => value.length >= 2);
  const visibleCurrentSignal = block
    .replace(/href="[^"]*"/g, 'href=""')
    .replace(/src="[^"]*"/g, 'src=""');
  for (const detail of forbiddenNowDetails) {
    if (visibleCurrentSignal.includes(detail)) {
      fail(locale + ' Current Signal must remain a project pointer, not duplicate event detail: ' + detail);
    }
  }
}

if (hasCanonicalContribution) {
  if (!readme.includes('<sub><b>CONTRIBUTING</b></sub>')) {
    fail('English contributing signal missing despite canonical collaboration evidence');
  }
  if (!readmeZh.includes('<sub><b>协作中</b></sub>')) {
    fail('Chinese contributing signal missing despite canonical collaboration evidence');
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



const markerNames = [...PROFILE_MARKER_ORDER, PROFILE_NAVIGATION_MARKER];

const generatedMarkerBlock = (source, name) =>
  source.match(
    new RegExp(
      '<!-- ' + name + ' starts -->([\\s\\S]*?)<!-- ' + name + ' ends -->'
    )
  )?.[1] || '';

for (const [locale, source] of readmes) {
  const identityBlock = generatedMarkerBlock(source, 'profile_identity');
  const identityPillRefs = [...identityBlock.matchAll(
    /<a href="[^"]+"><img alt="[^"]*" src="\.\/assets\/links\/([^"]+\.svg)" height="32"><\/a>/g
  )];

  const expectedIdentityUrls = new Set([
    String(data.identity?.blog || '').trim(),
    String(data.identity?.profileUrl || '').trim(),
    String(data.identity?.orcid?.url || '').trim(),
    ...(Array.isArray(data.identity?.social)
      ? data.identity.social.map(item => String(item?.url || '').trim())
      : [])
  ].filter(Boolean));

  if (identityPillRefs.length !== expectedIdentityUrls.size) {
    fail(locale + ' identity link-pill count must match canonical public identity URLs: ' +
      identityPillRefs.length + ' != ' + expectedIdentityUrls.size);
  }
  if (/img\.shields\.io/i.test(identityBlock)) {
    fail(locale + ' identity surface must be self-hosted and must not depend on Shields');
  }

  const outsideIdentity = source.replace(
    /<!-- profile_identity starts -->[\s\S]*?<!-- profile_identity ends -->/,
    ''
  );
  if (/img\.shields\.io/i.test(outsideIdentity)) {
    fail(locale + ' README must not depend on Shields outside identity');
  }

  const researchBlock = sectionBlock(source, locale === 'zh' ? '研究与技术' : 'Research & Technology');
  if (!researchBlock.includes('profile-research-mosaic-')) {
    fail(locale + ' Research domain lost weighted signal mosaic detail');
  }

  const activityBlock = sectionBlock(source, locale === 'zh' ? '活动' : 'Activity');
  if (!activityBlock.includes('profile-cadence-')) {
    fail(locale + ' Activity domain lost cadence raster detail');
  }
}

const motionGrammarContract = new Map([
  ['header', 'nebula-meteor-parallax'],
  ['galaxy', 'spiral-rotation-and-pulse'],
  ['ticker', 'marquee-lane'],
  ...domainVisualContracts.map(({ stem, motion }) => [stem, motion]),
  ...detailVisualContracts.map(({ stem, motion }) => [stem, motion])
]);

for (const theme of ['light', 'dark']) {
  const seen = new Set();
  for (const [stem, grammar] of motionGrammarContract) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg');
    const token = 'data-motion-grammar="' + grammar + '"';
    if (!source.includes(token)) {
      fail('motion grammar contract drifted for ' + stem + ' in ' + theme + ': expected ' + grammar);
    } else {
      seen.add(grammar);
    }
  }
  if (seen.size !== motionGrammarContract.size) {
    fail('motion grammar diversity collapsed in ' + theme + ': ' + seen.size + ' unique grammars for ' + motionGrammarContract.size + ' surfaces');
  }
}


for (const theme of ['light', 'dark']) {
  const proceduralSurfaces = [
    ['header', read('assets/profile-header-' + theme + '.svg')],
    ['header-mobile', read('assets/profile-header-mobile-' + theme + '.svg')],
    ['galaxy', read('assets/profile-galaxy-' + theme + '.svg')],
    ['galaxy-mobile', read('assets/profile-galaxy-mobile-' + theme + '.svg')]
  ];

  for (const [label, source] of proceduralSurfaces) {
    if (!source.includes('data-composition-dna="live"')) {
      fail(label + ' must consume live composition DNA in ' + theme);
    }
    if (!source.includes('data-nebula-rotation="continuous"') ||
        !/animateTransform[^>]+type="rotate"/.test(source)) {
      fail(label + ' must preserve continuous procedural nebula rotation in ' + theme);
    }
  }
}

for (const theme of ['light', 'dark']) {
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const galaxyMobile = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  const research = read('assets/profile-research-' + theme + '.svg');
  const researchMobile = read('assets/profile-research-mobile-' + theme + '.svg');

  for (const [label, source] of [
    ['galaxy', galaxy],
    ['galaxy-mobile', galaxyMobile],
    ['research', research],
    ['research-mobile', researchMobile]
  ]) {
    if (!source.includes('data-nebula-rotation="continuous"') ||
        !/animateTransform[^>]+type="rotate"/.test(source)) {
      fail(label + ' must contain continuous visible nebula rotation in ' + theme);
    }
  }

  const galaxyLabels = [...galaxy.matchAll(
    /data-label-layout="collision-aware-v1" data-label-side="(left|right)" data-label-y="([\d.]+)"/g
  )].map(match => ({ side: match[1], y: Number(match[2]) }));
  if (!galaxyLabels.length) {
    fail('desktop Galaxy lost collision-aware label metadata in ' + theme);
  }
  for (const side of ['left','right']) {
    const ys = galaxyLabels
      .filter(item => item.side === side)
      .map(item => item.y)
      .sort((a,b)=>a-b);
    for (let i = 0; i < ys.length; i += 1) {
      if (!Number.isFinite(ys[i]) || ys[i] < 168 - .5 || ys[i] > 482.5) {
        fail('desktop Galaxy label escaped bounded editorial field in ' + theme + ': ' + side);
      }
      if (i > 0 && ys[i] - ys[i-1] < 38.5) {
        fail(
          'desktop Galaxy label collision gap regressed in ' + theme +
          ': ' + side + ' gap=' + (ys[i] - ys[i-1]).toFixed(1)
        );
      }
    }
  }
}

for (const theme of ['light','dark']) {
  const signatures = new Set();
  const motions = new Set();
  for (const contract of detailVisualContracts) {
    const path = 'assets/profile-' + contract.stem + '-' + theme + '.svg';
    const source = read(path);
    const root = source.match(/^<svg\b[^>]*>/)?.[0] || '';
    if (!root.includes('data-detail-domain="' + contract.domain + '"') ||
        !root.includes('data-detail-level="micro"') ||
        !root.includes('data-detail-signature-contract="' + contract.signature + '"') ||
        !root.includes('data-visual-grammar="' + contract.visual + '"') ||
        !root.includes('data-motion-grammar="' + contract.motion + '"')) {
      fail('detail visual contract drifted for ' + contract.stem + ' in ' + theme);
    }
    if (!source.includes('data-detail-signature="' + contract.signature + '"') ||
        !source.includes('data-detail-signature-level="micro"')) {
      fail('detail micro-signature missing for ' + contract.stem + ' in ' + theme);
    }
    if (source.includes('data-cosmic-atmosphere=') || source.includes('data-animated-starfield=')) {
      fail('detail surface must not duplicate full cosmic atmosphere: ' + contract.stem + ' in ' + theme);
    }
    signatures.add(contract.signature);
    motions.add(contract.motion);

    const mobilePath = 'assets/profile-' + contract.stem + '-mobile-' + theme + '.svg';
    if (exists(mobilePath)) {
      const mobile = read(mobilePath);
      const mobileRoot = mobile.match(/^<svg\b[^>]*>/)?.[0] || '';
      if (!mobileRoot.includes('data-detail-domain="' + contract.domain + '"') ||
          !mobileRoot.includes('data-detail-signature-contract="' + contract.signature + '"') ||
          !mobile.includes('data-detail-signature="' + contract.signature + '"')) {
        fail('mobile detail micro-contract drifted for ' + contract.stem + ' in ' + theme);
      }
      if (mobile.includes('data-cosmic-atmosphere=') || mobile.includes('data-animated-starfield=')) {
        fail('mobile detail surface must not duplicate full cosmic atmosphere: ' + contract.stem + ' in ' + theme);
      }
    }
  }
  if (signatures.size !== detailVisualContracts.length) {
    fail('detail micro-signatures must remain unique in ' + theme);
  }
  if (motions.size !== detailVisualContracts.length) {
    fail('detail motion grammars must remain unique in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const topology = read('assets/profile-topology-' + theme + '.svg');
  const geometry = [...topology.matchAll(/\b(?:x|x1|x2|cx|y|y1|y2|cy)="(-?\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (geometry.some(value => value < 0 || value > 1200)) {
    fail('topology geometry escapes canonical viewport in ' + theme);
  }
  const yGeometry = [...topology.matchAll(/\b(?:y|y1|y2|cy)="(-?\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (yGeometry.some(value => value < 0 || value > 620)) {
    fail('topology vertical geometry escapes 0..620 in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const mosaic = read('assets/profile-research-mosaic-' + theme + '.svg');
  const cadence = read('assets/profile-cadence-' + theme + '.svg');
  const contribSnake = read('assets/profile-contrib-' + theme + '.svg');
  const tickerRail = read('assets/profile-ticker-' + theme + '.svg');

  const mosaicTiles = [...mosaic.matchAll(
    /<rect data-signal-tile="1" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g
  )].map(match => ({
    x: Number(match[1]),
    width: Number(match[2])
  }));
  if (!mosaicTiles.length) {
    fail('research mosaic signal-tile geometry missing in ' + theme);
  }
  for (const tile of mosaicTiles) {
    if (!Number.isFinite(tile.x) || !Number.isFinite(tile.width) || tile.width <= 0) {
      fail('research mosaic signal tile geometry invalid in ' + theme);
      continue;
    }
    if (tile.x < 64 - .5 || tile.x + tile.width > 1136.5) {
      fail(
        'research mosaic signal tile exceeds canvas content bounds in ' + theme +
        ': x=' + tile.x + ', width=' + tile.width
      );
    }
  }
  if (!mosaic.includes('data-visual-grammar="weighted-treemap"')) {
    fail('research mosaic visual grammar missing in ' + theme);
  }
  if (!mosaic.includes('data-motion-grammar="tile-reveal"')) {
    fail('research mosaic motion grammar missing in ' + theme);
  }
  if (!cadence.includes('data-visual-grammar="event-raster"')) {
    fail('activity cadence visual grammar missing in ' + theme);
  }
  if (!cadence.includes('data-motion-grammar="sweep-cursor"')) {
    fail('activity cadence motion grammar missing in ' + theme);
  }
  if (!contribSnake.includes('data-visual-grammar="contribution-telemetry"')) {
    fail('contribution telemetry visual grammar missing in ' + theme);
  }
  if (!contribSnake.includes('data-motion-grammar="heatmap-pulse"')) {
    fail('contribution telemetry motion grammar missing in ' + theme);
  }
  if (!contribSnake.includes('REAL GITHUB CALENDAR') ||
      !contribSnake.includes('VS PREVIOUS 365D') ||
      (contribSnake.match(/data-contribution-cell="1"/g) || []).length < 300) {
    fail('contribution telemetry lost calendar/statistical evidence in ' + theme);
  }
  if (!tickerRail.includes('data-motion-grammar="marquee-lane"')) {
    fail('ticker marquee lane motion grammar missing in ' + theme);
  }
  const tickerClip = tickerRail.match(/id="tickerClip"><rect x="([\d.]+)"[^>]+width="([\d.]+)"/);
  if (!tickerClip || Number(tickerClip[1]) < 190 || Number(tickerClip[1]) + Number(tickerClip[2]) > 1020) {
    fail('ticker moving lane overlaps protected static regions in ' + theme);
  }
}


const assertNoOwnedFactLeak = (label, block, forbidden) => {
  for (const token of forbidden) {
    if (block.includes(token)) fail(label + ' leaks a fact owned by another information domain: ' + token);
  }
};

for (const [locale, source] of readmes) {
  assertNoOwnedFactLeak(
    locale + ' Portfolio selected evidence',
    generatedMarkerBlock(source, 'selected_systems'),
    ['★', ' forks', ' fork</', 'pushed ', '更新 ']
  );
  assertNoOwnedFactLeak(
    locale + ' Portfolio repository catalog',
    generatedMarkerBlock(source, 'repository_catalog'),
    ['★', ' forks', ' fork</', 'pushed ', '更新 ']
  );
  assertNoOwnedFactLeak(
    locale + ' Activity evidence',
    generatedMarkerBlock(source, 'activity_stream'),
    ['★']
  );
}

for (const theme of ['light', 'dark']) {
  for (const file of [
    'assets/profile-galaxy-mobile-' + theme + '.svg',
    'assets/profile-galaxy-mobile-zh-' + theme + '.svg',
    'assets/profile-research-mobile-' + theme + '.svg',
    'assets/profile-research-mobile-zh-' + theme + '.svg',
    'assets/profile-topology-' + theme + '.svg',
    'assets/profile-topology-zh-' + theme + '.svg'
  ]) {
    const asset = read(file);
    if (asset.includes('…')) {
      fail('generated visual must preserve full semantic labels without ellipsis: ' + file);
    }
    if (!asset.includes('data-full-label=')) {
      fail('generated visual lost full-label metadata: ' + file);
    }
  }
}

for (const theme of ['light', 'dark']) {
  for (const stem of ['activity', 'observatory']) {
    const asset = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (asset.includes('…')) {
      fail(stem + ' desktop surface must preserve full labels without ellipsis in ' + theme);
    }
    if (!asset.includes('data-full-label=')) {
      fail(stem + ' desktop surface lost full-label metadata in ' + theme);
    }
  }
  const mobileActivity = read('assets/profile-activity-mobile-' + theme + '.svg');
  if (mobileActivity.includes('…')) {
    fail('mobile Activity must preserve full repository/release labels without ellipsis in ' + theme);
  }
  if (!mobileActivity.includes('data-full-label=')) {
    fail('mobile Activity lost full-label metadata in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  const systemsAsset = read('assets/profile-systems-' + theme + '.svg');
  const researchAsset = read('assets/profile-research-' + theme + '.svg');
  const footprintAsset = read('assets/profile-footprint-' + theme + '.svg');
  const tickerAsset = read('assets/profile-ticker-' + theme + '.svg');
  const consoleAsset = read('assets/profile-console-' + theme + '.svg');
  const metricsAsset = read('assets/profile-metrics-' + theme + '.svg');

  assertNoOwnedFactLeak('Portfolio systems ' + theme, systemsAsset, ['★', 'TOTAL STARS', 'TOTAL FORKS']);
  const galaxyAsset = read('assets/profile-galaxy-' + theme + '.svg');
  assertNoOwnedFactLeak('Portfolio Galaxy ' + theme, galaxyAsset, ['★', ' STARS', ' FORKS', ' contributions', ' active days', ' collab repos', ' recent PRs', '% code']);
  assertNoOwnedFactLeak('Research ' + theme, researchAsset, ['★']);
  assertNoOwnedFactLeak('Open Source ' + theme, footprintAsset, ['★']);
  assertNoOwnedFactLeak('Hero ticker ' + theme, tickerAsset, ['SOURCE REPOS', ' STARS', 'ACTIVE DAYS']);
  assertNoOwnedFactLeak('Activity console ' + theme, consoleAsset, ['repos=', 'stars=', 'contributions=', 'activeDays=', 'streakDays=']);
  assertNoOwnedFactLeak('Observatory detail ' + theme, metricsAsset, ['LANGUAGE', 'RECENTLY PUSHED', 'ACTIVE / 30D', 'RELEASE']);

  const observatoryAsset = read('assets/profile-observatory-' + theme + '.svg');
  const mobileObservatoryAsset = read('assets/profile-observatory-mobile-' + theme + '.svg');
  const milestoneAsset = read('assets/profile-milestones-' + theme + '.svg');
  const impactForbiddenFacts = [
    'SOURCE REPOS',
    'RELEASES',
    'CONTRIBUTIONS / 365D',
    'ACTIVE DAYS / 365D',
    'LANGUAGE MOSAIC',
    'DAYS SINCE PUSH',
    'RECENTLY PUSHED'
  ];
  assertNoOwnedFactLeak('Impact observatory ' + theme, observatoryAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Mobile Impact observatory ' + theme, mobileObservatoryAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Impact metrics ' + theme, metricsAsset, impactForbiddenFacts);
  assertNoOwnedFactLeak('Impact milestones ' + theme, milestoneAsset, impactForbiddenFacts);
}

for (const [locale, source] of readmes) {
  for (const name of markerNames) {
    const block = generatedMarkerBlock(source, name);
    const anchors = [...block.matchAll(/<a\s+href="[^"]+">([\s\S]*?)<\/a>/g)];
    for (const match of anchors) {
      const nativeWorkflowBadge =
        name === 'workflow_status' &&
        match[1].includes('/actions/workflows/update-profile.yml/badge.svg?branch=main');
      const officialAchievementBadge =
        name === 'achievement_wall' &&
        match[1].includes('https://github.githubassets.com/');
      if (!match[1].includes('./assets/links/') && !nativeWorkflowBadge && !officialAchievementBadge) {
        fail(locale + ' generated marker link is not an approved pill/badge: ' + name);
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

const reducedMotionContract = '@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}';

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

const expectedMobileAssets = [];
for (const theme of ['light', 'dark']) {
  for (const stem of mobileSurfaceStems) {
    expectedMobileAssets.push('assets/profile-' + stem + '-mobile-' + theme + '.svg');
    expectedMobileAssets.push('assets/profile-' + stem + '-mobile-zh-' + theme + '.svg');
  }
}

for (const asset of expectedMobileAssets) {
  if (!exists(asset)) {
    fail('missing mobile profile asset: ' + asset);
    continue;
  }
  const source = read(asset);
  if (!source.includes(reducedMotionContract)) fail('mobile SVG lost prefers-reduced-motion guard: ' + asset);
  if (!source.includes('data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy + '"')) {
    fail('mobile SVG lost motion choreography metadata: ' + asset);
  }
  if (source.includes('repeatCount="indefinite"') && !/\bbegin="-\d/.test(source)) {
    fail('mobile SVG looping motion is not phase-shifted: ' + asset);
  }
  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox || Number(viewBox[1]) !== 720) {
    fail('mobile SVG width must remain 720: ' + asset);
  }
  const fontSizes = [...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (fontSizes.length && Math.min(...fontSizes) < 12) {
    fail('mobile SVG contains unreadably small text: ' + asset + ' (' + Math.min(...fontSizes) + 'px)');
  }
  if (asset.includes('-zh-') && !source.includes('lang="zh-CN"')) {
    fail('Chinese mobile SVG language metadata missing: ' + asset);
  }
  const mobileStem = asset.match(/profile-([a-z0-9-]+)-mobile(?:-zh)?-(?:light|dark)\.svg$/)?.[1] || '';
  const mobileCeiling = mobileAnimationCeilings[mobileStem];
  if (mobileCeiling) {
    const mobileAnimationCount =
      [...source.matchAll(/<animate\b/g)].length +
      [...source.matchAll(/<animateTransform\b/g)].length +
      [...source.matchAll(/<animateMotion\b/g)].length;
    if (mobileAnimationCount > mobileCeiling) {
      fail('mobile kinetic motion ceiling exceeded for ' + asset + ': ' + mobileAnimationCount + ' > ' + mobileCeiling);
    }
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
  'assets/profile-footer-zh-dark.svg',
]);

const animationCeilings = new Map([
  ['header', 190],
  ['galaxy', 220],
  ['research', 120],
  ['research-mosaic', 62],
  ['systems', 130],
  ['capabilities', 58],
  ['contrib', 72],
  ['contrib3d', 30],
  ['terrain', 62],
  ['trajectory', 50],
  ['observatory', 130],
  ['stars', 58],
  ['milestones', 72],
  ['topology', 130],
  ['footprint', 125],
  ['console', 56],
  ['activity', 135],
  ['cadence', 52],
  ['name', 74],
  ['publications', 76],
  ['archive', 105],
  ['navigation', 64],
  ['ticker', 24],
  ['footer', 32],
  ['research-horizon', 56],
  ['open-horizon', 56],
  ['activity-horizon', 64],
  ['adoption-horizon', 56]
]);

const animationFloors = new Map([
  ['header', 20],
  ['galaxy', 14],
  ['research', 4],
  ['research-mosaic', 8],
  ['systems', 9],
  ['capabilities', 6],
  ['contrib', 4],
  ['contrib3d', 2],
  ['terrain', 8],
  ['trajectory', 5],
  ['observatory', 10],
  ['stars', 7],
  ['milestones', 10],
  ['topology', 12],
  ['footprint', 8],
  ['console', 7],
  ['activity', 10],
  ['cadence', 6],
  ['name', 16],
  ['publications', 8],
  ['archive', 6],
  ['navigation', 8],
  ['ticker', 3],
  ['footer', 8],
  ['research-horizon', 8],
  ['open-horizon', 8],
  ['activity-horizon', 10],
  ['adoption-horizon', 8]
]);

for (const asset of expectedAssets) {
  if (!exists(asset)) {
    fail('missing profile asset: ' + asset);
    continue;
  }

  const source = read(asset);
  if (!source.includes(reducedMotionContract)) fail('profile SVG lost prefers-reduced-motion guard: ' + asset);
  if (!source.includes('data-motion-phase-policy="' + PROFILE_MOTION_CHOREOGRAPHY.policy + '"')) {
    fail('profile SVG lost motion choreography metadata: ' + asset);
  }
  if (source.includes('repeatCount="indefinite"') && !/\bbegin="-\d/.test(source)) {
    fail('profile SVG looping motion is not phase-shifted: ' + asset);
  }
  if (!source.includes('<svg') || !source.includes('</svg>')) {
    fail('invalid SVG envelope: ' + asset);
  }
  if (!source.includes('preserveAspectRatio="xMidYMid meet"')) fail('SVG must preserve centered aspect ratio: ' + asset);
  if (!source.includes('shape-rendering="geometricPrecision"')) fail('SVG must request geometric precision: ' + asset);
  if (!source.includes('text-rendering="geometricPrecision"')) fail('SVG must request text precision: ' + asset);
  if (!source.includes('overflow="hidden"')) fail('SVG must clip visual overflow to its viewport: ' + asset);

  const viewBox = source.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  if (!viewBox) {
    fail('missing canonical SVG viewBox: ' + asset);
    continue;
  }

  const width = Number(viewBox[1]);
  const height = Number(viewBox[2]);
  if (width !== 1200) fail('SVG width must remain 1200: ' + asset);

  const readableFontSizes = [...source.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)]
    .map(match => Number(match[1]))
    .filter(Number.isFinite);
  if (readableFontSizes.length && Math.min(...readableFontSizes) < 12) {
    fail('profile SVG contains text below the 12px readability floor: ' + asset + ' (' + Math.min(...readableFontSizes) + 'px)');
  }
  const eventHorizonSeparator = source.includes('data-visual-grammar="event-horizon-transition"');
  const cosmicDomainContinuum = source.includes('data-visual-grammar="cosmic-domain-continuum"');
  const tonalSeparator = eventHorizonSeparator || cosmicDomainContinuum;
  if (tonalSeparator) {
    if (eventHorizonSeparator && height !== 118) {
      fail('Event Horizon tonal separator must preserve historical 118px height: ' + asset + ' (' + height + ')');
    }
    if (cosmicDomainContinuum && height !== 96) {
      fail('Cosmic domain continuum must preserve compact 96px height: ' + asset + ' (' + height + ')');
    }
  } else if (compactRailAssets.has(asset)) {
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

const forbiddenChineseUiFragments = [
  'Derived from public repository topics',
  'LARGER / DARKER DOT',
  'PUBLIC SOURCE REPOS',
  'TOTAL STARS',
  'TOTAL FORKS',
  'RECENTLY PUSHED',
  'Public GitHub activity over the last year',
  'SNAKE MODE · CONTRIBUTIONS = FOOD',
  '365 days of public GitHub contribution evidence',
  'VS PREVIOUS 365D',
  'REAL GITHUB CALENDAR · LOG-SCALED INTENSITY · CURRENT VS PREVIOUS WINDOW',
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
  'COSMIC ORBIT DERIVED FROM LIVE RESEARCH SIGNALS',
  'PROFILE / 00 · LIVE',
  'SYSTEM CONSTELLATION / 13',
  'Selected systems in live orbit',
  'Node scale and metadata follow the current selected-repository model.',
  'SYSTEM LIFECYCLE / 13',
  'Creation → latest public push',
  'Comparable repository lifetimes · color = primary language · beacon scale = public traction.',
  'CREATED → LATEST PUSH',
  'SAME TIME SCALE · NO DUPLICATE DESCRIPTION CARDS',
  'SAME TIME SCALE · COLOR = PRIMARY LANGUAGE',
  'PORTFOLIO EVOLUTION / 18',
  'Repositories across their public lifetimes',
  'Each lane spans creation → latest public push · color = primary language.',
  'CREATION → LATEST PUBLIC PUSH',
  'OPEN = CREATED · FILLED = LATEST PUBLIC PUSH',
  'Two chronologies, no activity score',
  'Two factual chronologies',
  'Collaboration composition',
  'STRUCTURE AS FIELD · NOT ORBIT',
  'LIVE PUBLIC DATA',
  'SAFE LAYOUT ENVELOPE',
  'REPO RADIUS',
  'SIGNAL RADIUS',
  'DEEP UNIVERSE · NEBULAE · METEORS · STELLAR DUST · DEEP FIELD',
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
  'RESEARCH COMPOSITION / 01B',
  'Weighted research-signal mosaic',
  'Tile area follows the current research-signal score',
  'ACTIVITY CADENCE / 14B',
  'Push and release event raster',
  'Recent repository pushes and releases projected onto a common 180-day cadence window.',
  'RESEARCH ATLAS',
  'Repository × signal matrix',
  'DOT AREA = RELATION STRENGTH',
  'Selected systems',
  'OPEN-SOURCE COLLAB',
  'Collaboration flow',
  'PUBLIC ADOPTION',
  'Repository portfolio',
  '>ACTIVITY<',
  'Work → release timeline',
  'RECENT PUSHES',
  'DEEP FIELD INDEX',
  'Generated from the current README section structure',
  'SECTION COUNT',
  'BUILDING',
  'SHIPPING',
  'CONTRIBUTING',
  'SOURCE REPOS',
  'CAPABILITY FIELD / 04',
  'Implementation × research, in polar form',
  'NORMALIZED PER FIELD',
  'CODE LANGUAGE FIELD',
  'RESEARCH SIGNAL FIELD',
  'OPEN-SOURCE COLLAB / 09',
  'Contribution types flow into public repositories',
  'ACTIVITY TYPE',
  'PUBLIC REPOSITORY',
  'FLOW WIDTH ∝ EVENT COUNT · DASH MOTION = DIRECTION',
  'PUBLIC ADOPTION / 12',
  'Repository health, one glance',
  'FACTS · NO CONTRIBUTION DUPLICATION',
  'REPOSITORY FRESHNESS / DAYS SINCE PUSH',
  'REPOSITORY SNAPSHOT',
  'LANGUAGE MOSAIC / CODE BYTES',
  'STAR + RELEASE TRACE',
  'RECENT RELEASE TICKS',
  'REPOSITORY DISTRIBUTION / 02',
  'Portfolio scale and repository propagation',
  'MAX STARS / REPO',
  'STARS ↔ FORKS / REPOSITORY',
  'Activity runtime · current public event pointers',
  '$ BUILD',
  '$ SHIP',
  '$ CONTRIB',
  '$ MODE',
  'work · release · contribution chronology',
  'Portfolio scale and propagation, one glance',
  'OWNED FACTS · REPOS / STARS / FORKS',
  'STAR DISTRIBUTION / REPOSITORY',
  'ADOPTION SNAPSHOT',
  'STARRED REPOS',
  'FORKED REPOS',
  'STAR SHARE / REPOSITORY',
  'CUMULATIVE STAR TRACE',
  'CURRENT STAR CONSTELLATION',
  'Identity and purpose only · metrics live in their owning domains.',
  '>HOMEPAGE<',
  '>PUBLIC SOURCE<'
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
  const expectedEnglishTickerTokens = [
    canonicalNow.building ? 'BUILDING' : null,
    canonicalNow.shipping ? 'SHIPPING' : null,
    canonicalNow.contributing ? 'CONTRIBUTING' : null
  ].filter(Boolean);
  const expectedChineseTickerTokens = [
    '当前',
    canonicalNow.building ? '构建' : null,
    canonicalNow.shipping ? '发布' : null,
    canonicalNow.contributing ? '协作' : null
  ].filter(Boolean);
  for (const token of expectedEnglishTickerTokens) {
    if (!ticker.includes(token)) fail('live workbench ticker missing ' + token + ' in ' + theme + ' asset');
  }
  for (const token of expectedChineseTickerTokens) {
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
  if (!metrics.includes('REPOSITORY DISTRIBUTION / 02') ||
      !metrics.includes('STARS ↔ FORKS / REPOSITORY')) {
    fail('repository distribution/dumbbell grammar missing in ' + theme + ' metrics asset');
  }

  const metricsZh = read('assets/profile-metrics-zh-' + theme + '.svg');
  if (!metricsZh.includes('仓库分布 / 02') ||
      !metricsZh.includes('STAR ↔ FORK / 仓库')) {
    fail('Chinese repository distribution grammar missing in ' + theme + ' metrics asset');
  }

  const contribution = read('assets/profile-contrib-' + theme + '.svg');
  if (!contribution.includes('CONTRIBUTION TELEMETRY / 03')) {
    fail('contribution telemetry title missing in ' + theme + ' asset');
  }

  const contributionZh = read('assets/profile-contrib-zh-' + theme + '.svg');
  if (!contributionZh.includes('贡献遥测 / 03')) {
    fail('Chinese contribution telemetry title missing in ' + theme + ' asset');
  }

  for (const [stem, enToken, zhToken] of [
    ['capabilities', 'CAPABILITY FIELD / 04', '能力场 / 04'],
    ['terrain', 'CONTRIBUTION TERRAIN / 05', '贡献地形 / 05'],
    ['stars', 'STAR MOMENTUM / 06', 'STAR 趋势 / 06'],
    ['milestones', 'OBJECTIVE MILESTONES / 07', '客观里程碑 / 07'],
    ['topology', 'RESEARCH TOPOLOGY / 08', '研究拓扑 / 08'],
    ['footprint', 'OPEN-SOURCE COLLAB / 09', '开源协作 / 09'],
    ['console', 'LIVE CONSOLE / 10', '实时终端 / 10'],
    ['trajectory', 'ACTIVITY TRAJECTORY / 11', '活动轨迹 / 11'],
    ['observatory', 'PUBLIC ADOPTION / 12', '公开采用 / 12'],
    ['systems', 'SYSTEM LIFECYCLE / 13', '系统生命周期 / 13'],
    ['activity', 'ACTIVITY FLOW / 14', '活动流 / 14'],
    ['name', 'IDENTITY GEOMETRY / 15', '身份几何 / 15'],
    ['publications', 'PUBLICATION CONSTELLATION / 16', '论文星座 / 16'],
    ['navigation', 'DEEP FIELD INDEX', '深空索引']
  ]) {
    if (!read('assets/profile-' + stem + '-' + theme + '.svg').includes(enToken)) {
      fail(stem + ' title missing in ' + theme + ' asset');
    }
    if (!read('assets/profile-' + stem + '-zh-' + theme + '.svg').includes(zhToken)) {
      fail('Chinese ' + stem + ' title missing in ' + theme + ' asset');
    }
  }

  const capability = read('assets/profile-capabilities-' + theme + '.svg');
  const capabilityZh = read('assets/profile-capabilities-zh-' + theme + '.svg');
  if ((capability.match(/<polygon\b/g) || []).length < 8 ||
      !capability.includes('CODE LANGUAGE FIELD') ||
      !capability.includes('RESEARCH SIGNAL FIELD')) {
    fail('capability polar/radar grammar regressed in ' + theme + ' asset');
  }
  if (!capabilityZh.includes('代码语言场') || !capabilityZh.includes('研究信号场')) {
    fail('Chinese capability polar grammar missing in ' + theme + ' asset');
  }

  const footprint = read('assets/profile-footprint-' + theme + '.svg');
  const footprintZh = read('assets/profile-footprint-zh-' + theme + '.svg');
  if (!footprint.includes('OPEN-SOURCE COLLAB / 09') ||
      !footprint.includes('SELECTED HIGH-SIGNAL VIEW') ||
      !footprint.includes('FLOW WIDTH ∝ DISPLAYED EVENT COUNT') ||
      !/C\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?/.test(footprint)) {
    fail('open-source alluvial grammar regressed in ' + theme + ' asset');
  }
  if (!footprintZh.includes('开源协作 / 09') ||
      !footprintZh.includes('精选高信号视图') ||
      !footprintZh.includes('流宽 ∝ 已展示事件数量')) {
    fail('Chinese open-source alluvial grammar missing in ' + theme + ' asset');
  }

  const flowRoot = footprint.match(/^<svg\b[^>]*>/)?.[0] || '';
  if (!flowRoot.includes('data-flow-scope="adaptive-selected"')) {
    fail('open-source flow lost adaptive-selected scope metadata in ' + theme);
  }
  const flowMeta = {
    commits: Number(flowRoot.match(/data-flow-commits="(\d+)"/)?.[1] || -1),
    pullRequests: Number(flowRoot.match(/data-flow-pull-requests="(\d+)"/)?.[1] || -1),
    reviews: Number(flowRoot.match(/data-flow-reviews="(\d+)"/)?.[1] || -1)
  };
  for (const key of ['commits','pullRequests','reviews']) {
    if (flowMeta[key] !== selectedOpenSourceFlowTotals[key]) {
      fail(
        'open-source flow source total must equal displayed adaptive selection in ' +
        theme + ' for ' + key + ': ' + flowMeta[key] +
        ' != ' + selectedOpenSourceFlowTotals[key]
      );
    }
  }

  const observatory = read('assets/profile-observatory-' + theme + '.svg');
  const observatoryZh = read('assets/profile-observatory-zh-' + theme + '.svg');
  for (const token of ['STAR DISTRIBUTION / REPOSITORY', 'ADOPTION SNAPSHOT', 'STAR SHARE / REPOSITORY']) {
    if (!observatory.includes(token)) fail('repository observatory lost owned panel: ' + token + ' in ' + theme);
  }
  const starHistoryLength = Array.isArray(data.stars?.history) ? data.stars.history.length : 0;
  const expectedStarPanel = starHistoryLength > 1 ? 'CUMULATIVE STAR TRACE' : 'CURRENT STAR CONSTELLATION';
  const expectedStarPanelZh = starHistoryLength > 1 ? '累计 STAR 轨迹' : '当前 STAR 星座';
  if (!observatory.includes(expectedStarPanel)) {
    fail('repository observatory star panel does not match available history in ' + theme + ': ' + expectedStarPanel);
  }
  for (const forbidden of ['LANGUAGE', 'DAYS SINCE PUSH', 'RELEASE', 'ACTIVE / 30D', 'CONTRIBUTION / 53 WEEKS', 'COLLAB PRS / 365D', 'TRAJECTORY / CURRENT']) {
    if (observatory.includes(forbidden)) fail('repository observatory crosses information-domain ownership: ' + forbidden + ' in ' + theme);
  }
  for (const token of ['STAR 分布 / 仓库', '采用信号快照', 'STAR 占比 / 仓库']) {
    if (!observatoryZh.includes(token)) fail('Chinese repository observatory lost owned panel: ' + token + ' in ' + theme);
  }
  if (!observatoryZh.includes(expectedStarPanelZh)) {
    fail('Chinese repository observatory star panel does not match available history in ' + theme + ': ' + expectedStarPanelZh);
  }
}

if (!readme.includes('<summary><b>Portfolio timeline</b>')) fail('English Portfolio timeline must use progressive disclosure');
if (!readmeZh.includes('<summary><b>作品时间轴</b>')) fail('Chinese Portfolio timeline must use progressive disclosure');
if (/^##\s+(?:Galaxy Portfolio|Research Atlas|Systems|Observatory|Long View)\s*$/m.test(readme)) fail('legacy English top-level domain survived IA consolidation');
if (/^##\s+(?:银河作品集|研究图谱|系统|观测台|长期索引|开源)\s*$/m.test(readmeZh)) fail('legacy Chinese top-level domain survived IA consolidation');
if (!readme.includes('<summary><b>Project notes</b>')) fail('English project evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>项目说明</b>')) fail('Chinese project evidence must use progressive disclosure');
if (!readme.includes('<summary><b>Activity evidence</b>')) fail('English activity evidence must use progressive disclosure');
if (!readmeZh.includes('<summary><b>活动证据</b>')) fail('Chinese activity evidence must use progressive disclosure');
if (!readme.includes('profile-systems-light.svg')) fail('English README system constellation missing');
if (!readmeZh.includes('profile-systems-zh-light.svg')) fail('Chinese README system constellation missing');
if (!readme.includes('profile-activity-light.svg')) fail('English README activity flow missing');
if (!readmeZh.includes('profile-activity-zh-light.svg')) fail('Chinese README activity flow missing');
const introEn = readme.slice(0, Math.max(0, readme.search(/^##\s+/m)));
const introZh = readmeZh.slice(0, Math.max(0, readmeZh.search(/^##\s+/m)));
if (!introEn.includes('profile-name-light.svg')) fail('English intro identity geometry missing');
if (!introZh.includes('profile-name-zh-light.svg')) fail('Chinese intro identity geometry missing');
if (!readme.includes('profile-navigation-light.svg')) fail('English README visual navigation missing');
if (!readmeZh.includes('profile-navigation-zh-light.svg')) fail('Chinese README visual navigation missing');
if (!readme.includes('profile-observatory-light.svg')) fail('English README profile observatory missing');
if (!readmeZh.includes('profile-observatory-zh-light.svg')) fail('Chinese README profile observatory missing');
if (!readme.includes('<summary><b>Repository analytics</b>')) fail('English repository analytics disclosure missing');
if (!readmeZh.includes('<summary><b>仓库分析</b>')) fail('Chinese repository analytics disclosure missing');
if (!readme.includes('<summary><b>Contribution analysis</b>')) fail('English Activity contribution disclosure missing');
if (!readmeZh.includes('<summary><b>贡献分析</b>')) fail('Chinese Activity contribution disclosure missing');
if (!readme.includes('<summary><b>Capability field</b>')) fail('English Research capability disclosure missing');
if (!readmeZh.includes('<summary><b>能力场</b>')) fail('Chinese Research capability disclosure missing');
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

const defaultDomainGrammar = Object.fromEntries(
  domainVisualContracts
    .filter(contract => contract.domain !== 'long')
    .map(contract => [
      contract.domain === 'open' ? 'openSource' : contract.domain,
      [contract.stem, contract.visual, contract.motion]
    ])
);

for (const theme of ['light', 'dark']) {
  const visualGrammars = new Set();
  const motionGrammars = new Set();

  for (const [domain, [stem, expectedVisual, expectedMotion]] of Object.entries(defaultDomainGrammar)) {
    const asset = read('assets/profile-' + stem + '-' + theme + '.svg');
    const visual = asset.match(/data-visual-grammar="([^"]+)"/)?.[1] || '';
    const motion = asset.match(/data-motion-grammar="([^"]+)"/)?.[1] || '';

    if (visual !== expectedVisual) {
      fail(domain + ' visual grammar drifted in ' + theme + ': ' + visual + ' != ' + expectedVisual);
    }
    if (motion !== expectedMotion) {
      fail(domain + ' motion grammar drifted in ' + theme + ': ' + motion + ' != ' + expectedMotion);
    }
    if (visualGrammars.has(visual)) {
      fail('default domain visual grammar duplicated in ' + theme + ': ' + visual);
    }
    if (motionGrammars.has(motion)) {
      fail('default domain motion grammar duplicated in ' + theme + ': ' + motion);
    }

    visualGrammars.add(visual);
    motionGrammars.add(motion);
  }

  if (visualGrammars.size !== 5) fail('five unique default visual grammars are required in ' + theme);
  if (motionGrammars.size !== 5) fail('five unique default motion grammars are required in ' + theme);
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

const canonicalAchievementAssets = new Set(
  (Array.isArray(data.achievements) ? data.achievements : [])
    .map(item => String(item?.imageUrl || '').trim())
    .filter(Boolean)
);

for (const [locale, source] of readmes) {
  const localImageSources = [...source.matchAll(/<(?:img|source)[^>]+(?:src|srcset)="([^"]+)"/g)]
    .map(match => match[1].replaceAll('&amp;', '&'));

  for (const imageSource of localImageSources) {
    if (!imageSource.startsWith('./assets/')) {
      const officialAchievementBadge = canonicalAchievementAssets.has(imageSource);
      if (!nativeWorkflowBadgePattern.test(imageSource) && !officialAchievementBadge) {
        fail(locale + ' README image source must be repository-local, an approved Shields identity badge, a canonical live GitHub achievement asset, or the native updater badge: ' + imageSource);
      }
      continue;
    }

    const file = imageSource.replace(/^\.\//, '');
    if (!exists(file)) {
      fail(locale + ' README references a missing local asset: ' + file);
    }
  }
}

for (const [locale, source] of readmes) {
  const achievementBlock = generatedMarkerBlock(source, 'achievement_wall');
  const outsideAchievements = source.replace(
    /<!-- achievement_wall starts -->[\s\S]*?<!-- achievement_wall ends -->/,
    ''
  );

  for (const asset of canonicalAchievementAssets) {
    if (outsideAchievements.includes(asset) || outsideAchievements.includes(asset.replaceAll('&', '&amp;'))) {
      fail(locale + ' canonical GitHub achievement assets must be confined to the Achievement wall');
    }
  }

  for (const image of achievementBlock.matchAll(/<img\b[^>]+src="([^"]+)"[^>]*>/g)) {
    const imageUrl = String(image[1] || '').replaceAll('&amp;', '&');
    if (!canonicalAchievementAssets.has(imageUrl)) {
      fail(locale + ' Achievement wall contains a non-canonical badge asset: ' + imageUrl);
    }
    if (!/\bwidth="64"/.test(image[0]) || !/\bheight="64"/.test(image[0])) {
      fail(locale + ' GitHub achievement badge must preserve the native 64×64 presentation size');
    }
  }
}

for (const theme of ['light', 'dark']) {
  const nav = read('assets/profile-navigation-' + theme + '.svg');
  if (!nav.includes('data-visual-grammar="field-index"') ||
      !nav.includes('data-motion-grammar="index-trace"')) {
    fail('navigation must remain a deep-field index in ' + theme);
  }
  if (/type="rotate"|READING ORBIT/.test(nav)) {
    fail('navigation regressed to orbital UI in ' + theme);
  }
}

const defaultArtDirectionAssets = [
  'header',
  'galaxy',
  'research',
  'systems',
  'footprint',
  'observatory',
  'activity',
  'archive'
];
const premiumSpectrum = [
  '#355f9b',
  '#6ea6ff',
  '#8ed8ff',
  '#5faec4',
  '#635f98',
  '#4a4c8b'
];

for (const theme of ['light', 'dark']) {
  for (const stem of defaultArtDirectionAssets) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg').toLowerCase();
    if (!source.includes('data-art-direction="' + PROFILE_ART_DIRECTION + '"')) {
      fail('art-direction metadata missing for ' + stem + ' in ' + theme + ': expected ' + PROFILE_ART_DIRECTION);
    }
    const accentCount = premiumSpectrum.filter(color => source.includes(color)).length;
    if (accentCount < 2) {
      fail('default surface regressed to monochrome-only rendering: ' + stem + ' in ' + theme);
    }
  }

  const header = read('assets/profile-header-' + theme + '.svg');
  const headerLower = header.toLowerCase();
  const prominentGalaxies = (header.match(/data-cosmic-scale="galaxy"/g) || []).length;
  const deepFieldObjects = (header.match(/data-deep-field-object=/g) || []).length;
  if (prominentGalaxies < 7) {
    fail('hero must preserve at least 7 prominent multi-morphology galaxies in ' + theme);
  }
  if (deepFieldObjects < 48) {
    fail('hero must preserve a populated deep field with at least 48 distant galaxies in ' + theme);
  }
  for (const morphology of ['spiral', 'edge-on', 'elliptical', 'irregular']) {
    if (!header.includes('data-galaxy-morphology="' + morphology + '"')) {
      fail('hero lost galaxy morphology ' + morphology + ' in ' + theme);
    }
  }
  for (const morphology of ['compact', 'edge-on', 'elliptical', 'irregular']) {
    if (!header.includes('data-deep-field-object="' + morphology + '"')) {
      fail('hero deep field lost distant morphology ' + morphology + ' in ' + theme);
    }
  }
  if ((header.match(/data-galaxy-render="asymmetric-stellar-dust"/g) || []).length < 2) {
    fail('hero must retain asymmetric stellar-dust spiral structure in ' + theme);
  }
  if (!header.includes('Snell Roundhand') || !header.includes('Segoe Script')) {
    fail('preferred artistic script wordmark stack regressed in ' + theme);
  }
  if (!header.includes('DEEP UNIVERSE') ||
      !header.includes('DEEP FIELD') ||
      !header.includes('NEBULAE') ||
      !header.includes('METEORS') ||
      !header.includes('STELLAR DUST') ||
      (header.match(/data-galaxy-morphology=/g) || []).length < 7) {
    fail('hero cinematic deep-field composition metadata missing in ' + theme);
  }
  if (header.includes('COSMIC WEB') || header.includes('data-cosmic-scale="web"')) {
    fail('hero regressed to diagrammatic cosmic-web lines in ' + theme);
  }
  if (!header.includes('data-cosmic-palette="observational-deep-space"') ||
      !header.includes('data-warm-accent-policy="minor-galaxy-populations"')) {
    fail('hero observational color authority missing in ' + theme);
  }
  for (const required of ['#02040a', '#355f9b', '#6ea6ff', '#8ed8ff', '#f3f7ff']) {
    if (!headerLower.includes(required)) {
      fail('hero missing required observational deep-space color ' + required + ' in ' + theme);
    }
  }
  for (const forbidden of ['#d96df2', '#f39a70', '#e8c56f']) {
    if (headerLower.includes(forbidden)) {
      fail('hero regressed to saturated v17 palette via ' + forbidden + ' in ' + theme);
    }
  }
  if (/<animatetransform\\b[^>]*\\btype="rotate"/i.test(header)) {
    fail('hero galaxy field must not use diagrammatic rotation animation in ' + theme);
  }
  const coolCount = ['#355f9b','#6ea6ff','#8ed8ff','#635f98','#4a4c8b']
    .reduce((sum, token) => sum + (headerLower.split(token).length - 1), 0);
  const warmCount = ['#d5b871','#fff1d6','#b78156','#a9655c','#c99564']
    .reduce((sum, token) => sum + (headerLower.split(token).length - 1), 0);
  if (warmCount > Math.max(20, Math.floor(coolCount * .24))) {
    fail('hero warm galaxy population exceeds observational minority budget in ' + theme);
  }

  const mobileHero = read('assets/profile-header-mobile-' + theme + '.svg');
  const mobileDeepField = (mobileHero.match(/data-deep-field-object=/g) || []).length;
  if ((mobileHero.match(/data-cosmic-scale="galaxy"/g) || []).length < 5 ||
      mobileDeepField < 24 ||
      !mobileHero.includes('data-cosmic-palette="observational-deep-space"')) {
    fail('mobile hero must preserve an independently composed mixed-morphology deep field in ' + theme);
  }
}

for (const theme of ['light', 'dark']) {
  for (const stem of ['research','systems','footprint','observatory','activity']) {
    const surface = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!surface.includes('data-chrome="editorial-register"')) {
      fail('editorial register chrome missing for ' + stem + ' in ' + theme);
    }
    if (surface.includes('M 26 54 L 26 26 L 54 26') || surface.includes('M 1146 26 L 1174 26 L 1174 54')) {
      fail('legacy HUD corner framing returned for ' + stem + ' in ' + theme);
    }
  }
}

const stripCosmicAtmosphere = source =>
  source.replace(/<!-- cosmic-atmosphere:start -->[\s\S]*?<!-- cosmic-atmosphere:end -->/g, '');

const largeStructuralCircles = (source, threshold = 12) =>
  [...source.matchAll(/<circle\b[^>]*\br="([\d.]+)"/g)]
    .map(match => Number(match[1]))
    .filter(radius => Number.isFinite(radius) && radius > threshold);

for (const theme of ['light','dark']) {
  const systems = read('assets/profile-systems-' + theme + '.svg');
  const footprint = read('assets/profile-footprint-' + theme + '.svg');
  const observatory = read('assets/profile-observatory-' + theme + '.svg');
  const activity = read('assets/profile-activity-' + theme + '.svg');
  const structuralSystems = stripCosmicAtmosphere(systems);
  const structuralActivity = stripCosmicAtmosphere(activity);

  if (largeStructuralCircles(structuralSystems).length) {
    fail('systems regressed to halo-heavy node rendering in ' + theme);
  }
  if (/<rect\b[^>]*rx="10"/.test(footprint)) {
    fail('open-source flow regressed to dashboard cards in ' + theme);
  }
  if ((structuralActivity.match(/<circle\b/g) || []).length > 24) {
    fail('activity regressed to halo-heavy event rendering in ' + theme);
  }
  if ((observatory.match(/<rect\b/g) || []).length > 14) {
    fail('observatory regressed to card-heavy dashboard rendering in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const mobileSystems = read('assets/profile-systems-mobile-' + theme + '.svg');
  const mobileFootprint = read('assets/profile-footprint-mobile-' + theme + '.svg');
  const mobileActivity = read('assets/profile-activity-mobile-' + theme + '.svg');
  const structuralMobileSystems = stripCosmicAtmosphere(mobileSystems);
  const structuralMobileActivity = stripCosmicAtmosphere(mobileActivity);

  if (largeStructuralCircles(structuralMobileSystems).length) {
    fail('mobile systems regressed to halo-heavy rendering in ' + theme);
  }
  if (/<rect\b[^>]*height="16"/.test(mobileFootprint)) {
    fail('mobile open-source view regressed to block progress bars in ' + theme);
  }
  const mobileFootprintRoot = mobileFootprint.match(/^<svg\b[^>]*>/)?.[0] || '';
  const mobileFootprintHeight = Number(
    mobileFootprintRoot.match(/\bheight="([\d.]+)"/)?.[1] || 0
  );
  const selectedCollaborationCount = selectedCollaborationRepositories.size;
  const expectedMobileFootprintHeight = Math.max(
    250,
    166 + Math.max(0, selectedCollaborationCount - 1) * 78 + 58
  );
  if (!mobileFootprintRoot.includes('data-flow-scope="adaptive-selected"')) {
    fail('mobile open-source view lost adaptive-selected scope in ' + theme);
  }
  if (Math.abs(mobileFootprintHeight - expectedMobileFootprintHeight) > .5) {
    fail(
      'mobile open-source height must adapt to selected repository count in ' +
      theme + ': ' + mobileFootprintHeight + ' != ' + expectedMobileFootprintHeight
    );
  }
  if ((structuralMobileActivity.match(/<circle\b/g) || []).length > 10) {
    fail('mobile activity regressed to oversized event markers in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const systems = read('assets/profile-systems-' + theme + '.svg');
  const mobileSystems = read('assets/profile-systems-mobile-' + theme + '.svg');
  const header = read('assets/profile-header-' + theme + '.svg');
  const mobileHeader = read('assets/profile-header-mobile-' + theme + '.svg');
  const archive = read('assets/profile-archive-' + theme + '.svg');

  if (!systems.includes('data-layout="three-column-safe-grid"') ||
      (systems.match(/data-system-lifecycle=/g) || []).length < 3) {
    fail('desktop Systems lost bounded three-column safe grid in ' + theme);
  }
  if (!mobileSystems.includes('data-layout="adaptive-safe-rows"')) {
    fail('mobile Systems lost adaptive row layout in ' + theme);
  }
  if ((header.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
      (header.match(/<animateTransform\b/g) || []).length < 6 ||
      !header.includes('data-deep-field-motion="parallax-drift"') ||
      !header.includes('data-prominent-field-motion="slow-drift"') ||
      (header.match(/data-meteor=/g) || []).length < 5) {
    fail('desktop Hero lost visible layered cinematic deep-space motion in ' + theme);
  }
  if ((mobileHeader.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
      (mobileHeader.match(/<animateTransform\b/g) || []).length < 5 ||
      !mobileHeader.includes('data-deep-field-motion="parallax-drift"') ||
      (mobileHeader.match(/data-meteor=/g) || []).length < 3) {
    fail('mobile Hero lost visible layered cinematic deep-space motion in ' + theme);
  }
  for (const [heroSource, heroLabel] of [
    [header, 'desktop Hero'],
    [mobileHeader, 'mobile Hero']
  ]) {
    if (!heroSource.includes('data-hero-content="identity-only"') ||
        !heroSource.includes('data-hero-fact-scope="identity-and-purpose"') ||
        !heroSource.includes('data-hero-identity-vector="x-zero-aleph-infinity"')) {
      fail(heroLabel + ' lost identity-only semantic contract in ' + theme);
    }
    if (heroSource.includes('data-hero-context-lane=')) {
      fail(heroLabel + ' reintroduced cross-domain context lanes in ' + theme);
    }
    for (const forbidden of [
      'SOURCE REPOS',
      'ACTIVE / 30D',
      'CONTRIBUTIONS / 365D',
      'CODE MIX',
      ' source repos',
      ' languages',
      ' active / 30d',
      ' contributions / 365d'
    ]) {
      if (heroSource.includes(forbidden)) {
        fail(heroLabel + ' leaks a cross-domain fact: ' + forbidden + ' in ' + theme);
      }
    }
  }
  const longViewContract = domainVisualContracts.find(contract => contract.domain === 'long');
  if (!archive.includes('data-visual-grammar="' + longViewContract.visual + '"') ||
      !archive.includes('data-motion-grammar="' + longViewContract.motion + '"')) {
    fail('Long View portfolio timefield missing in ' + theme);
  }

  const mobileArchive = read('assets/profile-archive-mobile-' + theme + '.svg');
  const portfolioVisuals = [
    [read('assets/profile-galaxy-' + theme + '.svg'), 'Portfolio Galaxy'],
    [systems, 'Portfolio Systems'],
    [mobileSystems, 'Mobile Portfolio Systems'],
    [archive, 'Portfolio timeline'],
    [mobileArchive, 'Mobile Portfolio timeline']
  ];
  const portfolioForbiddenFacts = [
    'LATEST PUSH',
    'LATEST PUBLIC PUSH',
    'ACTIVE/30D',
    'active / 30d',
    'data-system-recent=',
    'data-recent=',
    'COLOR = PRIMARY LANGUAGE',
    'LANGUAGES ·'
  ];
  const portfolioLanguages = [...new Set(
    (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
      .map(repo => String(repo?.language || '').trim())
      .filter(Boolean)
  )];
  for (const [asset, label] of portfolioVisuals) {
    for (const forbidden of portfolioForbiddenFacts) {
      if (asset.includes(forbidden)) fail(label + ' leaked Activity/Research fact: ' + forbidden + ' in ' + theme);
    }
    for (const language of portfolioLanguages) {
      if (asset.includes('>' + language + '<')) {
        fail(label + ' leaked Research technology label: ' + language + ' in ' + theme);
      }
    }
  }
}

for (const theme of ['light','dark']) {
  const header = read('assets/profile-header-' + theme + '.svg');
  const mobileHeader = read('assets/profile-header-mobile-' + theme + '.svg');
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const mobileGalaxy = read('assets/profile-galaxy-mobile-' + theme + '.svg');

  for (const [source, label, domain] of [
    [header, 'desktop Hero', 'hero'],
    [mobileHeader, 'mobile Hero', 'hero'],
    [galaxy, 'desktop Galaxy', 'galaxy'],
    [mobileGalaxy, 'mobile Galaxy', 'galaxy']
  ]) {
    if (!source.includes('data-motion-dna="' + domain + '"') ||
        !source.includes('data-motion-dna-seed=') ||
        !source.includes('data-motion-energy=')) {
      fail(label + ' lost signature-surface Motion DNA in ' + theme);
    }
  }

  const systems = read('assets/profile-systems-' + theme + '.svg');
  const systemsMobile = read('assets/profile-systems-mobile-' + theme + '.svg');
  const archive = read('assets/profile-archive-' + theme + '.svg');
  const archiveMobile = read('assets/profile-archive-mobile-' + theme + '.svg');
  if ((systems.match(/data-system-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0)) ||
      (systemsMobile.match(/data-mobile-system-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0))) {
    fail('Systems lifecycle encoding missing or under-populated in ' + theme);
  }
  if ((archive.match(/data-repo-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0)) ||
      (archiveMobile.match(/data-mobile-repo-lifecycle=/g) || []).length < Math.min(3, Number(state.repositoriesChecked || 0))) {
    fail('Long View portfolio lifecycle encoding missing or under-populated in ' + theme);
  }

  if (!header.includes('data-visual-grammar="cinematic-deep-field-banner"') ||
      !header.includes('data-motion-grammar="nebula-meteor-parallax"')) {
    fail('Sweet Banner cinematic grammar missing in ' + theme);
  }
  if ((header.match(/data-meteor=/g) || []).length < 1 ||
      !header.includes('data-cosmic-dust="foreground"') ||
      !header.includes('data-hero-core-glow="procedural"') ||
      !header.includes('data-composition-dna="live"')) {
    fail('Sweet Banner lost procedural meteor / dust / composition layers in ' + theme);
  }
  if ((mobileHeader.match(/data-meteor=/g) || []).length < 1 ||
      !mobileHeader.includes('data-cosmic-dust="foreground"') ||
      !mobileHeader.includes('data-composition-dna="live"')) {
    fail('mobile Sweet Banner lost procedural cinematic layers in ' + theme);
  }

  if (!galaxy.includes('data-visual-grammar="live-galaxy-portfolio"') ||
      !galaxy.includes('data-motion-grammar="spiral-rotation-and-pulse"') ||
      !galaxy.includes('data-data-authority="github-live"') ||
      !galaxy.includes('data-galaxy-content="portfolio-only"') ||
      !galaxy.includes('data-galaxy-fact-scope="repository-identity"')) {
    fail('Portfolio Galaxy authority metadata missing in ' + theme);
  }
  const canonicalRepoCount = Array.isArray(data.repositories?.source) ? data.repositories.source.length : 0;
  const minimumProjectNodes = Math.min(4, Math.max(1, canonicalRepoCount));
  if ((galaxy.match(/data-galaxy-arm=/g) || []).length !== 4 ||
      (galaxy.match(/data-galaxy-data-node=/g) || []).length < minimumProjectNodes ||
      !galaxy.includes('data-galaxy-rotation="slow-spiral"')) {
    fail('Portfolio Galaxy must preserve four project orbits with live repository nodes in ' + theme);
  }
  if (!galaxy.includes('data-galaxy-structure="' + domainVisualManifest.galaxy.structure + '"') ||
      !galaxy.includes('data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '"') ||
      !galaxy.includes('data-galaxy-core="' + domainVisualManifest.galaxy.core + '"') ||
      (galaxy.match(/data-galaxy-dust-lane=/g) || []).length !== Number(domainVisualManifest.galaxy.dustLanes || 0)) {
    fail('Portfolio Galaxy lost restrained physical spiral structure in ' + theme);
  }
  for (const sector of ['ORBIT 01','ORBIT 02','ORBIT 03','ORBIT 04']) {
    if (!galaxy.includes('>' + sector + '<')) {
      fail('Portfolio Galaxy lost project orbit ' + sector + ' in ' + theme);
    }
  }
  for (const forbidden of ['>RESEARCH<','>SYSTEMS<','>STACK<','>IMPACT<',' contributions<',' stars<',' collab repos<',' recent PRs<','% code<']) {
    if (galaxy.includes(forbidden)) fail('Portfolio Galaxy leaked cross-domain fact: ' + forbidden + ' in ' + theme);
  }
  if (!mobileGalaxy.includes('data-mobile-surface="galaxy"') ||
      !mobileGalaxy.includes('data-galaxy-content="portfolio-only"') ||
      (mobileGalaxy.match(/data-mobile-galaxy-arm=/g) || []).length !== 4) {
    fail('mobile Portfolio Galaxy lost four-orbit project composition in ' + theme);
  }
  if (!mobileGalaxy.includes('data-galaxy-structure="' + domainVisualManifest.galaxy.structure + '"') ||
      !mobileGalaxy.includes('data-arm-accent-policy="' + domainVisualManifest.galaxy.armAccent + '"') ||
      !mobileGalaxy.includes('data-galaxy-core="' + domainVisualManifest.galaxy.core + '"') ||
      (mobileGalaxy.match(/data-galaxy-dust-lane=/g) || []).length !== Number(domainVisualManifest.galaxy.dustLanes || 0)) {
    fail('mobile Portfolio Galaxy lost restrained physical spiral structure in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const depth = read('assets/profile-contrib3d-' + theme + '.svg');
  const mobileDepth = read('assets/profile-contrib3d-mobile-' + theme + '.svg');
  if (!depth.includes('data-visual-grammar="isometric-contribution-field"') ||
      !depth.includes('data-motion-grammar="isometric-scan"') ||
      !depth.includes('data-depth-authority="github-calendar"')) {
    fail('3D contribution field authority missing in ' + theme);
  }
  if ((depth.match(/data-depth-bar="1"/g) || []).length < 10 ||
      !depth.includes('data-isometric-grid="53x7"') ||
      !depth.includes('data-depth-scan="1"')) {
    fail('3D contribution field lost real 53x7 depth geometry in ' + theme);
  }
  if (!mobileDepth.includes('data-mobile-surface="contrib3d"') ||
      !mobileDepth.includes('data-isometric-grid="53x7"')) {
    fail('mobile 3D contribution field lost 53x7 authority in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const handoffGrammars = new Set();
  const domainMotionGrammars = new Set();
  for (const contract of domainVisualContracts) {
    const surface = read('assets/profile-' + contract.stem + '-' + theme + '.svg');
    if (!surface.includes('data-handoff-signature="' + contract.domain + '"') ||
        !surface.includes('data-handoff-grammar="' + contract.handoff + '"')) {
      fail('embedded handoff signature drifted for ' + contract.stem + ' in ' + theme);
    }
    if (!surface.includes('data-motion-dna="' + contract.domain + '"') ||
        !surface.includes('data-motion-dna-seed=') ||
        !surface.includes('data-motion-energy=')) {
      fail('data-derived motion DNA missing for ' + contract.stem + ' in ' + theme);
    }
    if (!surface.includes('data-domain-register="' + contract.domain + '"')) {
      fail(contract.stem + ' desktop lost editorial register in ' + theme);
    }
    handoffGrammars.add(contract.handoff);
    domainMotionGrammars.add(contract.motion);
  }
  if (handoffGrammars.size !== domainVisualContracts.length) {
    fail('embedded handoff signatures repeated a visual grammar in ' + theme);
  }
  if (domainMotionGrammars.size !== domainVisualContracts.length) {
    fail('domain cosmic motions repeated a visual grammar in ' + theme);
  }
}


for (const theme of ['light','dark']) {
  const hero = read('assets/profile-header-' + theme + '.svg');
  const mobileHero = read('assets/profile-header-mobile-' + theme + '.svg');
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const mobileGalaxy = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  for (const [source, name, minLayers] of [
    [hero, 'desktop Hero', 2],
    [mobileHero, 'mobile Hero', 2],
    [galaxy, 'desktop Galaxy', 1],
    [mobileGalaxy, 'mobile Galaxy', 1]
  ]) {
    if ((source.match(/data-nebula-parallax="visible"/g) || []).length < minLayers ||
        !source.includes('<animateTransform')) {
      fail(name + ' nebula must visibly drift with transform parallax in ' + theme);
    }
  }
}

for (const theme of ['light','dark']) {
  const heroHorizon = read('assets/profile-horizon-' + theme + '.svg');
  const galaxyHorizon = read('assets/profile-galaxy-horizon-' + theme + '.svg');

  for (const [source, label, variant] of [
    [heroHorizon, 'Hero Event Horizon', 'hero'],
    [galaxyHorizon, 'Galaxy Event Horizon', 'galaxy']
  ]) {
    if (!source.includes('data-visual-grammar="event-horizon-transition"') ||
        !source.includes('data-motion-grammar="contour-morph"') ||
        !source.includes('data-event-horizon-style="signal-shaped-v' + PROFILE_RENDER_CONTRACT + '"') ||
        !source.includes('data-event-horizon-variant="' + variant + '"') ||
        !source.includes('data-composition-dna="live"') ||
        !source.includes('data-transition-particles="signal-derived"')) {
      fail(label + ' lost signal-shaped live wave contract in ' + theme);
    }
    if ((source.match(/<animate attributeName="d"/g) || []).length < 3) {
      fail(label + ' lost contour morph layers in ' + theme);
    }
  }
}

if (transitionPolicy.standalonePanels !== 'cosmic-continuum' ||
    transitionPolicy.style !== 'event-horizon-plus-domain-cosmic-continuum' ||
    transitionPolicy.heroExit !== 'hero-event-horizon' ||
    transitionPolicy.galaxyExit !== 'galaxy-event-horizon' ||
    transitionPolicy.domainBoundary !== 'animated-cosmic-horizon') {
  fail('profile transition policy drifted from v54 layered cosmic-continuum authority');
}

for (const theme of ['light','dark']) {
  const continuumContracts = [
    ['research-horizon','research','spectral-residue-flow'],
    ['open-horizon','open','stellar-current-flow'],
    ['activity-horizon','activity','meteor-crossing-flow'],
    ['adoption-horizon','adoption','observatory-lens-flow']
  ];
  const seenMotions = new Set();
  for (const [stem, variant, motion] of continuumContracts) {
    const source = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!source.includes('data-visual-grammar="cosmic-domain-continuum"') ||
        !source.includes('data-motion-grammar="' + motion + '"') ||
        !source.includes('data-cosmic-continuum="true"') ||
        !source.includes('data-continuum-variant="' + variant + '"') ||
        !source.includes('data-volumetric-nebula=')) {
      fail(stem + ' lost its distinct v54 cosmic continuum contract in ' + theme);
    }
    seenMotions.add(motion);
  }
  if (seenMotions.size !== continuumContracts.length) {
    fail('cosmic domain transitions collapsed onto repeated motion grammar in ' + theme);
  }
}

for (const [locale, source] of readmes) {
  const heroStem = locale === 'zh' ? 'profile-horizon-zh-' : 'profile-horizon-';
  const galaxyStem = locale === 'zh'
    ? 'profile-galaxy-horizon-zh-'
    : 'profile-galaxy-horizon-';

  if (!source.includes(heroStem) || !source.includes(galaxyStem)) {
    fail(locale + ' README lost Event Horizon tonal separators');
  }
  for (const stem of ['research-horizon','open-horizon','activity-horizon','adoption-horizon']) {
    const expected = locale === 'zh'
      ? 'profile-' + stem + '-zh-'
      : 'profile-' + stem + '-';
    if (!source.includes(expected)) {
      fail(locale + ' README lost cosmic domain transition: ' + stem);
    }
  }
  if (source.includes('profile-transition-')) {
    fail(locale + ' README must not contain generic standalone transition surfaces');
  }

  const hardTopLevelBreaks = locale === 'zh'
    ? ['---\n\n## 作品','---\n\n## 研究与技术','---\n\n## 开源协作','---\n\n## 活动','---\n\n## 公开采用']
    : ['---\n\n## Portfolio','---\n\n## Research & Technology','---\n\n## Open Source Collaboration','---\n\n## Activity','---\n\n## Public Adoption'];
  for (const token of hardTopLevelBreaks) {
    if (source.includes(token)) {
      fail(locale + ' README retained a hard top-level thematic break: ' + token);
    }
  }
}

const assertAnimatedStarfield = (source, name, minStars = 8) => {
  if (!source.includes('data-animated-starfield="parallax-3-layer"')) {
    fail(name + ' lost the shared animated starfield primitive');
    return;
  }
  if ((source.match(/data-star-layer=/g) || []).length < 3) {
    fail(name + ' must keep three parallax star layers');
  }
  if ((source.match(/data-animated-star="1"/g) || []).length < minStars) {
    fail(name + ' animated star population fell below ' + minStars);
  }
  if ((source.match(/<animateTransform\b/g) || []).length < 3) {
    fail(name + ' starfield lost three-layer drift animation');
  }
};

const canonicalFocus = data.visualModel?.focus || {};
if (canonicalFocus.policy !== 'relative-domain-energy-v1') {
  fail('canonical visual focus policy missing or stale');
}
const canonicalFocusWeights =
  canonicalFocus.weights && typeof canonicalFocus.weights === 'object'
    ? canonicalFocus.weights
    : {};
for (const contract of domainVisualContracts) {
  const weight = Number(canonicalFocusWeights[contract.domain]);
  if (!Number.isFinite(weight) || weight < .52 || weight > 1) {
    fail('canonical focus weight invalid for ' + contract.domain);
  }
}

for (const theme of ['light','dark']) {
  const nav = read('assets/profile-navigation-' + theme + '.svg');
  const navMobile = read('assets/profile-navigation-mobile-' + theme + '.svg');
  if (!nav.includes('data-detail-cosmic-field="navigation"') ||
      !nav.includes('data-navigation-cosmic-field="filament-trace"') ||
      !nav.includes('<animateMotion')) {
    fail('desktop navigation lost deep-field cosmic filament motion in ' + theme);
  }
  if (!navMobile.includes('data-detail-cosmic-field="navigation-mobile"') ||
      !navMobile.includes('data-navigation-cosmic-field="filament-trace-mobile"') ||
      !navMobile.includes('<animateMotion')) {
    fail('mobile navigation lost deep-field cosmic filament motion in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const fullCosmicSurfaces = [
    ['header', read('assets/profile-header-' + theme + '.svg')],
    ['header-mobile', read('assets/profile-header-mobile-' + theme + '.svg')],
    ['galaxy', read('assets/profile-galaxy-' + theme + '.svg')],
    ['galaxy-mobile', read('assets/profile-galaxy-mobile-' + theme + '.svg')],
    ...domainVisualContracts.flatMap(contract => [
      [contract.stem, read('assets/profile-' + contract.stem + '-' + theme + '.svg')],
      [contract.stem + '-mobile', read('assets/profile-' + contract.stem + '-mobile-' + theme + '.svg')]
    ])
  ];
  for (const [label, source] of fullCosmicSurfaces) {
    if (!source.includes('data-volumetric-nebula=') ||
        !source.includes('data-nebula-motion="turbulence-drift-breathe"') ||
        !source.includes('<feTurbulence') ||
        !source.includes('<feDisplacementMap')) {
      fail(label + ' lost v54 animated volumetric nebula infrastructure in ' + theme);
    }
  }

  for (const stem of [
    'research-mosaic','cadence','metrics','capabilities','contrib3d','terrain',
    'trajectory','stars','milestones','topology','console','name','publications'
  ]) {
    const detail = read('assets/profile-' + stem + '-' + theme + '.svg');
    if (!detail.includes('data-detail-cosmic-field="' + stem + '"') ||
        !detail.includes('data-cosmic-role="secondary"')) {
      fail(stem + ' lost secondary cosmic field in ' + theme);
    }
  }
  const mobileDepth = read('assets/profile-contrib3d-mobile-' + theme + '.svg');
  if (!mobileDepth.includes('data-detail-cosmic-field="contrib3d-mobile"')) {
    fail('mobile contrib3d lost secondary cosmic field in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  const galaxy = read('assets/profile-galaxy-' + theme + '.svg');
  const galaxyMobile = read('assets/profile-galaxy-mobile-' + theme + '.svg');
  const strongNebula = source => source.match(
    /data-volumetric-nebula="galaxy"[^>]*data-nebula-intensity="([\d.]+)"[^>]*data-nebula-motion-amplitude="([\d.]+)"[^>]*data-nebula-duration-scale="([\d.]+)"/
  );
  for (const [label, source, minIntensity, minAmplitude, maxDuration] of [
    ['desktop Galaxy', galaxy, 1.14, 1.20, .76],
    ['mobile Galaxy', galaxyMobile, 1.06, .98, .80]
  ]) {
    const match = strongNebula(source);
    if (!match ||
        Number(match[1]) < minIntensity ||
        Number(match[2]) < minAmplitude ||
        Number(match[3]) > maxDuration) {
      fail(label + ' cosmic motion strength regressed in ' + theme);
    }
  }

  const systems = read('assets/profile-systems-' + theme + '.svg');
  if (!systems.includes('data-lifecycle-traveling-beacon=') ||
      !systems.includes('<animateMotion')) {
    fail('Systems lost traveling constellation lifecycle beacons in ' + theme);
  }

  const activity = read('assets/profile-activity-' + theme + '.svg');
  if (!activity.includes('data-chronology-comet="work"') ||
      !activity.includes('data-chronology-comet="release"') ||
      !activity.includes('stroke-dashoffset')) {
    fail('Activity lost meteor chronology current in ' + theme);
  }

  const nav = read('assets/profile-navigation-' + theme + '.svg');
  if (!nav.includes('data-navigation-cosmic-field="filament-trace"') ||
      (nav.match(/<animateMotion\b/g) || []).length < 2) {
    fail('Navigation cosmic filament field became too static in ' + theme);
  }
}

for (const theme of ['light','dark']) {
  assertAnimatedStarfield(read('assets/profile-header-' + theme + '.svg'), 'desktop Hero ' + theme, 200);
  assertAnimatedStarfield(read('assets/profile-header-mobile-' + theme + '.svg'), 'mobile Hero ' + theme, 100);
  assertAnimatedStarfield(read('assets/profile-galaxy-' + theme + '.svg'), 'desktop Galaxy ' + theme, 160);
  assertAnimatedStarfield(read('assets/profile-galaxy-mobile-' + theme + '.svg'), 'mobile Galaxy ' + theme, 90);

  for (const contract of domainVisualContracts) {
    const desktop = read('assets/profile-' + contract.stem + '-' + theme + '.svg');
    const mobile = read('assets/profile-' + contract.stem + '-mobile-' + theme + '.svg');
    const expectedFocus = Number(canonicalFocusWeights[contract.domain]).toFixed(3);
    if (!desktop.includes('data-atmosphere-animated="true"') ||
        !desktop.includes('data-atmosphere-motion="' + contract.atmosphereMotion + '"') ||
        !desktop.includes('data-visual-focus-weight="' + expectedFocus + '"')) {
      fail(contract.stem + ' desktop atmosphere lost canonical focus-aware ' + contract.atmosphereMotion + ' profile in ' + theme);
    }
    if (!mobile.includes('data-atmosphere-animated="true"') ||
        !mobile.includes('data-atmosphere-motion="' + contract.atmosphereMotion + '"') ||
        !mobile.includes('data-visual-focus-weight="' + expectedFocus + '"')) {
      fail(contract.stem + ' mobile atmosphere lost canonical focus-aware ' + contract.atmosphereMotion + ' profile in ' + theme);
    }
    if (contract.atmosphere === 'signal-nebula') {
      for (const [surface, label] of [[desktop, 'desktop'], [mobile, 'mobile']]) {
        if ((surface.match(/data-nebula-parallax="visible"/g) || []).length < 2 ||
            !surface.includes('<animateTransform')) {
          fail(contract.stem + ' ' + label + ' signal nebula lost visible parallax drift in ' + theme);
        }
      }
    }
    assertAnimatedStarfield(desktop, contract.stem + ' desktop atmosphere ' + theme, contract.desktopStars);
    assertAnimatedStarfield(mobile, contract.stem + ' mobile atmosphere ' + theme, contract.mobileStars);
  }
}

const forbiddenExternalWidgets = [
  'github-readme-stats',
  'github-profile-trophy',
  'readme-typing-svg',
  'streak-stats',
  'visitor-badge',
  'komarev.com',
  'img.shields.io'
];

for (const [locale, source] of readmes) {
  for (const token of forbiddenExternalWidgets) {
    if (source.toLowerCase().includes(token)) {
      fail(locale + ' third-party profile widget returned: ' + token);
    }
  }


  const contributorEvidenceBlock = generatedMarkerBlock(source, 'contributor_projects');
  for (const forbidden of ['★ ', '⑂ ', 'Python ·', 'Rust ·', 'TypeScript ·', 'JavaScript ·']) {
    if (contributorEvidenceBlock.includes(forbidden)) {
      fail(locale + ' external contributor evidence leaks non-collaboration project facts: ' + forbidden);
    }
  }

  const contributorMatch = source.match(
    /<!-- contributor_projects starts -->([\s\S]*?)<!-- contributor_projects ends -->/
  );
  if (contributorMatch) {
    const hrefs = [...contributorMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const expectedRepositories = Array.isArray(data.visualModel?.selection?.contributorProjects)
      ? data.visualModel.selection.contributorProjects
      : [];
    if (hrefs.length !== expectedRepositories.length) {
      fail(locale + ' External contributor portfolio must match adaptive selection view-model');
    }
    for (const repository of expectedRepositories) {
      const expectedHref = 'https://github.com/' + repository;
      if (!hrefs.includes(expectedHref)) {
        fail(locale + ' External contributor portfolio missing selected repository: ' + repository);
      }
    }
    const internal = new Set(
      (data.contributions?.collaboration?.contributorPortfolio?.internalNamespaces || [])
        .map(value => String(value || '').toLowerCase())
    );
    for (const href of hrefs) {
      const match = href.match(/^https:\/\/github\.com\/([^/]+)\/([^/?#]+)(?:$|[?#])/);
      if (!match) {
        fail(locale + ' External contributor portfolio must link to a canonical GitHub repository: ' + href);
        continue;
      }
      if (internal.has(match[1].toLowerCase()) || contributorNamespaceIsInternal(match[1])) {
        fail(locale + ' External contributor portfolio leaked an internal namespace: ' + href);
      }
    }
  }

  const selectedSystemsMatch = source.match(
    /<!-- selected_systems starts -->([\s\S]*?)<!-- selected_systems ends -->/
  );
  if (selectedSystemsMatch) {
    const metadataRows = [...selectedSystemsMatch[1].matchAll(/<p><sub>([^<]*)<\/sub><\/p>/g)]
      .map(match => match[1]);
    const repoLanguages = [...new Set(
      (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
        .map(repo => String(repo?.language || '').trim())
        .filter(Boolean)
    )];
    for (const row of metadataRows) {
      for (const language of repoLanguages) {
        if (row.split(' · ').includes(language)) {
          fail(locale + ' Portfolio repository details leaked Research technology metadata: ' + language);
        }
      }
    }
  }

  const collaborationMatch = source.match(
    /<!-- collaboration_stream starts -->([\s\S]*?)<!-- collaboration_stream ends -->/
  );
  if (collaborationMatch) {
    const hrefs = [...collaborationMatch[1].matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    const links = hrefs.length;
    const expectedLinks = Array.isArray(data.visualModel?.selection?.collaborationPullRequests)
      ? data.visualModel.selection.collaborationPullRequests.length
      : 0;
    if (links !== expectedLinks) {
      fail(locale + ' Collaboration evidence must match adaptive selection view-model');
    }
    if (Number(state.collaborationEvidenceCount || 0) !== links) {
      fail(locale + ' Collaboration evidence link count must match profile state');
    }
    const collaborationRepositories = hrefs.map(href => {
      const match = href.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/\d+/);
      return match?.[1] || '';
    }).filter(Boolean);
    if (new Set(collaborationRepositories).size !== collaborationRepositories.length) {
      fail(locale + ' Collaboration evidence must contain at most one representative PR per repository');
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
    const selectedNames = Array.isArray(data.visualModel?.selection?.systems)
      ? data.visualModel.selection.systems
      : [];
    const selectedReposByName = new Map(
      (Array.isArray(data.repositories?.source) ? data.repositories.source : [])
        .map(repo => [repo.name, repo])
    );
    for (const name of selectedNames) {
      const repo = selectedReposByName.get(name);
      if (!repo?.url || !selectedMatch[1].includes('href="' + repo.url + '"')) {
        fail(locale + ' Selected Systems is missing adaptive repository: ' + name);
      }
    }
    if (selectedMatch[1].includes('Public source repository.')) {
      fail(locale + ' Selected Systems contains placeholder prose');
    }
  }
}

const chipMarkers = [
  'profile_identity',
  'current_signal',
  'selected_systems',
  'repository_catalog',
  'contributor_projects',
  'collaboration_stream',
  'activity_stream',
  'publication_stream',
  'writing_stream'
];

const assertGeneratedPillLinks = (source, locale, name) => {
  const start = '<!-- ' + name + ' starts -->';
  const end = '<!-- ' + name + ' ends -->';
  const a = source.indexOf(start);
  const b = source.indexOf(end);
  if (a < 0 || b < a) return;

  const body = source.slice(a + start.length, b);
  for (const match of body.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    const localPill = match[1].includes('./assets/links/');
    const shieldsIdentity =
      name === 'profile_identity' &&
      match[1].includes('https://img.shields.io/static/v1?');
    if (!localPill && !shieldsIdentity) {
      fail(locale + ' generated UI link must use an approved capsule/badge in marker: ' + name);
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
  if (publicationCount === 0 && /profile-publications/.test(publicationBody)) {
    fail(locale + ' publication view must stay hidden when ORCID works are empty');
  }
  if (publicationCount > 0 && !/^###\s+/m.test(publicationBody)) {
    fail(locale + ' publication view missing inside Research despite ORCID works');
  }
  if (publicationCount > 0) {
    const expectedVisual = locale === 'zh'
      ? 'profile-publications-zh-light.svg'
      : 'profile-publications-light.svg';
    if (!publicationBody.includes(expectedVisual)) fail(locale + ' publication constellation missing despite ORCID works');
  }
  const writingBody = generatedMarkerBlock(source, 'writing_stream');
  const writingItems = Array.isArray(data.writing?.items) ? data.writing.items : [];
  const selectedWriting = Array.isArray(data.visualModel?.selection?.writing)
    ? data.visualModel.selection.writing
    : [];
  if (writingItems.length === 0 && /<details\b/.test(writingBody)) {
    fail(locale + ' Recent writing must stay hidden when no feed entries exist');
  }
  if (writingItems.length > 0) {
    if (!/^\s*<details(?:\s+open)?>/m.test(writingBody)) {
      fail(locale + ' Recent writing disclosure missing despite feed entries');
    }
    const hrefs = [...writingBody.matchAll(/href="([^"]+)"/g)]
      .map(match => match[1].replaceAll('&amp;', '&'));
    if (hrefs.length !== selectedWriting.length) {
      fail(locale + ' Recent writing must match adaptive selection count');
    }
    for (const url of selectedWriting) {
      if (!hrefs.includes(url)) fail(locale + ' Recent writing missing selected URL: ' + url);
    }
  }
}

if (!readme.includes('profile-footprint-light.svg')) fail('English README open-source footprint missing');
if (!readmeZh.includes('profile-footprint-zh-light.svg')) fail('Chinese README open-source footprint missing');
if (Array.isArray(data.achievements) && data.achievements.length > 0) {
  for (const [locale, source] of readmes) {
    const wall = generatedMarkerBlock(source, 'achievement_wall');
    const canonicalAssets = data.achievements
      .map(item => String(item?.imageUrl || '').trim())
      .filter(Boolean);

    if (canonicalAssets.some(url => !/^https:\/\/github\.githubassets\.com\//.test(url))) {
      fail(locale + ' canonical achievement data contains a non-GitHub asset');
    }
    for (const url of canonicalAssets) {
      const renderedUrl = url.replaceAll('&', '&amp;');
      if (!wall.includes('src="' + renderedUrl + '"') && !wall.includes('src="' + url + '"')) {
        fail(locale + ' Achievement wall must render canonical live badge asset: ' + url);
      }
    }

    const renderedAchievementImages = [...wall.matchAll(
      /<img\b[^>]+src="(https:\/\/github\.githubassets\.com\/[^"]+)"[^>]*>/g
    )];
    if (renderedAchievementImages.length !== canonicalAssets.length) {
      fail(locale + ' Achievement wall rendered badge count does not match canonical live data');
    }
    if (/profile-achievements-(?:zh-)?(?:light|dark)\.svg/.test(wall)) {
      fail(locale + ' Achievement wall must not use redrawn local medallion SVGs');
    }
  }
}



if (readme.includes('profile-console-light.svg')) fail('English README must not expose duplicate live console');
if (readmeZh.includes('profile-console-zh-light.svg')) fail('Chinese README must not expose duplicate live console');
if (!readme.includes('## Activity')) fail('English Activity domain heading missing');
if (!readmeZh.includes('## 活动')) fail('Chinese Activity domain heading missing');

if (!/^[a-f0-9]{64}$/.test(String(state.snapshotHash || ''))) {
  fail('.profile-state.json snapshotHash must be SHA-256');
}
if (!Number.isInteger(state.repositoriesChecked) || state.repositoriesChecked < 0) {
  fail('.profile-state.json repositoriesChecked is invalid');
}

if (state.version !== PROFILE_RENDER_CONTRACT) {
  fail('.profile-state.json version must be ' + PROFILE_RENDER_CONTRACT);
}
if (!Number.isInteger(state.externalPullRequests365) || state.externalPullRequests365 < 0) {
  fail('.profile-state.json externalPullRequests365 is invalid');
}
if (!Number.isInteger(state.collaborationEvidenceCount) || state.collaborationEvidenceCount < 0 || state.collaborationEvidenceCount > viewCapacity.collaborationPullRequests) {
  fail('.profile-state.json collaborationEvidenceCount is invalid');
}
if (!Number.isInteger(state.contributorProjectCount) || state.contributorProjectCount < 0) {
  fail('.profile-state.json contributorProjectCount is invalid');
}
if (!Number.isInteger(state.contributorPortfolioCount) || state.contributorPortfolioCount < 0 || state.contributorPortfolioCount > viewCapacity.contributorProjects) {
  fail('.profile-state.json contributorPortfolioCount is invalid');
}
if (!Number.isInteger(state.contributorSearchTotal) || state.contributorSearchTotal < 0) {
  fail('.profile-state.json contributorSearchTotal is invalid');
}
if (state.collaborationEvidenceCount > state.externalPullRequests365) {
  fail('.profile-state.json collaborationEvidenceCount cannot exceed aggregate externalPullRequests365');
}
if (hasCanonicalContribution && state.collaborationEvidenceCount < 1) {
  fail('canonical now.contributing exists without collaboration evidence');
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
if (workflow.includes('repository_dispatch:')) {
  fail('event-driven repository_dispatch must remain removed');
}
if (exists('vercel.json') || exists('api/github-webhook.js')) {
  fail('external webhook/Vercel artifacts must remain removed');
}

if (data.schemaVersion !== PROFILE_DATA_SCHEMA_VERSION) fail('profile-data.json schemaVersion must match composition contract');
if (!/^[a-f0-9]{64}$/.test(String(data.snapshotHash || ''))) fail('profile-data.json snapshotHash must be SHA-256');
if (!data.identity?.login) fail('profile-data.json identity.login is missing');
if (!String(data.identity?.createdAt || '').trim()) fail('profile-data.json identity.createdAt is missing');
if (!Array.isArray(data.repositories?.source)) fail('profile-data.json repositories.source must be an array');
for (const [index, repo] of (Array.isArray(data.repositories?.source) ? data.repositories.source : []).entries()) {
  if (!String(repo?.createdAt || '').trim()) fail('profile-data.json repositories.source[' + index + '].createdAt is missing');
}
if (!Array.isArray(data.languages)) fail('profile-data.json languages must be an array');
if (!data.visualModel?.languageColorAuthority?.source ||
    !data.visualModel?.languageColorAuthority?.colors ||
    typeof data.visualModel.languageColorAuthority.colors !== 'object') {
  fail('profile-data.json language color authority is missing');
}
if (!Array.isArray(data.researchSignals)) fail('profile-data.json researchSignals must be an array');
if (data.visualModel?.selection?.policy !== 'adaptive-coverage-v1') {
  fail('profile-data.json must expose adaptive selection policy');
}
for (const key of ['systems','languages','researchSignals','recentRepositories','contributorProjects','collaborationRepositories','collaborationPullRequests','releases','publications','writing','longView']) {
  if (!data.visualModel?.selection?.diagnostics?.[key]) {
    fail('profile-data.json adaptive selection diagnostics missing: ' + key);
  }
}
if (!Array.isArray(data.publications)) fail('profile-data.json publications must be an array');
if (!data.writing || typeof data.writing !== 'object' || !Array.isArray(data.writing.items)) {
  fail('profile-data.json writing authority must expose an items array');
}
if (data.writing?.feedUrl && !/^https?:\/\//.test(String(data.writing.feedUrl))) {
  fail('profile-data.json writing.feedUrl must be an absolute HTTP(S) URL');
}
if (!Array.isArray(data.achievements)) fail('profile-data.json achievements must be an array');
for (const [index, item] of (Array.isArray(data.achievements) ? data.achievements : []).entries()) {
  if (!String(item?.slug || '').trim()) fail('profile-data.json achievements[' + index + '].slug is missing');
  if (!String(item?.name || '').trim()) fail('profile-data.json achievements[' + index + '].name is missing');
  if (!/^https:\/\/github\.com\//.test(String(item?.url || ''))) {
    fail('profile-data.json achievements[' + index + '].url must be a GitHub URL');
  }
}
if (!data.contributions?.current?.summary) fail('profile-data.json current contribution summary missing');
if (!data.contributions?.previous?.summary) fail('profile-data.json previous contribution summary missing');
if (!Array.isArray(data.contributions?.collaboration?.contributorPortfolio?.projects)) {
  fail('profile-data.json contributor portfolio projects must be an array');
}
if (contributorPortfolio.namespacePolicy !== 'profile-root-derived-v1') {
  fail('profile-data.json contributor namespace policy is stale');
}
for (const [index, project] of (Array.isArray(contributorPortfolio.projects)
  ? contributorPortfolio.projects
  : []).entries()) {
  if (contributorNamespaceIsInternal(project?.owner)) {
    fail('profile-data.json contributor portfolio contains internal namespace at index ' + index);
  }
}
if (!Array.isArray(data.stars?.history)) fail('profile-data.json stars.history must be an array');
for (const domain of Object.entries(domainVisualManifest)
  .filter(([, spec]) => Boolean(spec?.motion))
  .map(([domain]) => domain)) {
  const dna = data.visualModel?.motionDna?.[domain];
  if (!dna?.seed || !Number.isFinite(Number(dna?.energy)) ||
      !Number.isFinite(Number(dna?.amplitudeScale)) ||
      !Number.isFinite(Number(dna?.durationScale))) {
    fail('profile-data.json visualModel.motionDna.' + domain + ' is incomplete');
  }
}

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
