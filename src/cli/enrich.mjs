import fs from 'node:fs/promises';
import {
  PROFILE_EVENT_LIMIT,
  PROFILE_HISTORY_LIMIT_DAYS,
  PROFILE_PLATFORM_CONTRACT,
} from '../domain/profile/limits.mjs';
import { readJson, readText, parseHistory } from '../core/storage.ts';
import { hash } from '../core/hash.ts';
import { fetchRepositoryManifests, fetchHubPortfolio } from '../sources/repository-analysis.mjs';
import {
  buildProfileArchive,
  buildProfileEvents,
  buildProfileSnapshot,
  updateProfileHistory,
} from '../analytics/history.mjs';
import {
  buildChangeGraph,
  buildProfileAnalytics,
  buildProjectGraph,
  domainSlices,
  buildWorkPortfolio,
} from '../analytics/portfolio.mjs';
import { archiveSvg } from '../presentation/archive.mjs';
const DATA_FILE = new URL('../../profile-data.json', import.meta.url),
  PROFILE_STATE_FILE = new URL('../../.profile-state.json', import.meta.url),
  PLATFORM_STATE_FILE = new URL('../../.profile-platform-state.json', import.meta.url),
  DATA_DIR = new URL('../../data/profile', import.meta.url),
  HISTORY_FILE = new URL('../../data/profile/history.jsonl', import.meta.url),
  EVENTS_FILE = new URL('../../data/profile/events.json', import.meta.url),
  ANALYTICS_FILE = new URL('../../data/profile/analytics.json', import.meta.url),
  GRAPH_FILE = new URL('../../data/profile/graph.json', import.meta.url),
  CHANGE_GRAPH_FILE = new URL('../../data/profile/change-graph.json', import.meta.url),
  ARCHIVE_FILE = new URL('../../data/profile/archive.json', import.meta.url),
  SOURCE_CACHE_FILE = new URL('../../data/profile/source-cache.json', import.meta.url),
  ARCHIVE_ASSET_DIR = new URL('../../assets/archive', import.meta.url);
const FORCE = /^(1|true|yes)$/i.test(process.env.FORCE_PROFILE_PLATFORM || ''),
  token = process.env.GITHUB_TOKEN || '';
const today = new Date().toISOString().slice(0, 10);

const profile = await readJson(fs, DATA_FILE, null);
if (!profile) throw new Error('profile-data.json is required before profile platform generation.');
const [profileState, previousState, hub] = await Promise.all([
  readJson(fs, PROFILE_STATE_FILE, {}),
  readJson(fs, PLATFORM_STATE_FILE, {}),
  fetchHubPortfolio(profile, process.env.HF_SPACE_NAME || ''),
]);
const sourceHash = String(profile.snapshotHash || profileState.snapshotHash || '');
const hubHash = hash(hub);
if (
  !FORCE &&
  previousState.hubHash === hubHash &&
  previousState.version === PROFILE_PLATFORM_CONTRACT &&
  previousState.sourceHash === sourceHash &&
  previousState.snapshot?.date === today
) {
  console.log(
    JSON.stringify({
      changed: false,
      sourceHash,
      platformContract: PROFILE_PLATFORM_CONTRACT,
      date: today,
    }),
  );
  process.exit(0);
}
await fs.mkdir(DATA_DIR, { recursive: true });
await fs.mkdir(ARCHIVE_ASSET_DIR, { recursive: true });
const cache = await readJson(fs, SOURCE_CACHE_FILE, { version: 1, repositories: {}, requests: {} }),
  username = String(
    profile?.identity?.login ||
      process.env.PROFILE_USERNAME ||
      process.env.GITHUB_REPOSITORY_OWNER ||
      '',
  );
const { results: manifestInfo, cache: nextCache } = await fetchRepositoryManifests({
  username,
  repositories: profile?.repositories?.source || [],
  cache,
  token,
});
const snapshot = buildProfileSnapshot(profile),
  history = updateProfileHistory(
    parseHistory(await readText(fs, HISTORY_FILE, '')),
    snapshot,
    PROFILE_HISTORY_LIMIT_DAYS,
  ),
  previousEvents = (await readJson(fs, EVENTS_FILE, { events: [] })).events || [],
  events = buildProfileEvents(
    previousState.snapshot || null,
    snapshot,
    previousEvents,
    PROFILE_EVENT_LIMIT,
  ),
  analytics = buildProfileAnalytics(profile, history, manifestInfo),
  graph = buildProjectGraph(profile, manifestInfo),
  changeGraph = buildChangeGraph(profile, previousState.domainSlices || {}),
  archive = buildProfileArchive(history),
  currentMonth = archive.months.at(-1),
  currentYear = archive.years.at(-1);
const date = snapshot.date,
  temporal = {
    date,
    dayOfYear:
      Math.floor(
        (Date.parse(date + 'T00:00:00Z') - Date.parse(date.slice(0, 4) + '-01-01T00:00:00Z')) /
          86400000,
      ) + 1,
    quarter: Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1,
    annualPhase: Number(
      (
        (Date.parse(date + 'T00:00:00Z') - Date.parse(date.slice(0, 4) + '-01-01T00:00:00Z')) /
        86400000 /
        365.2425
      ).toFixed(6),
    ),
  },
  budgets = {
    color: { neutral: 0.7, blue: 0.12, violet: 0.08, cyan: 0.05, warmAccent: 0.05 },
    motion: {
      hero: 1,
      galaxy: 0.9,
      research: 0.65,
      systems: 0.45,
      openSource: 0.55,
      activity: 0.6,
      observatory: 0.4,
      navigation: 0.25,
      archive: 0.3,
    },
  };
profile.platform = {
  contract: PROFILE_PLATFORM_CONTRACT,
  works: buildWorkPortfolio(profile, hub),
  snapshot,
  analytics,
  projectGraph: graph,
  changeGraph,
  events,
  archiveSummary: { latestMonth: currentMonth || null, latestYear: currentYear || null },
  technologies: manifestInfo,
  temporal,
  budgets,
  provenance: {
    sourceHash,
    history: 'data/profile/history.jsonl',
    events: 'data/profile/events.json',
    graph: 'data/profile/graph.json',
    analytics: 'data/profile/analytics.json',
  },
};
const generatedAt = profileState.generatedAt || new Date().toISOString(),
  platformState = {
    version: PROFILE_PLATFORM_CONTRACT,
    hubHash,
    sourceHash,
    snapshot,
    domainSlices: domainSlices(profile),
    generatedAt,
  };
await Promise.all([
  fs.writeFile(DATA_FILE, JSON.stringify(profile, null, 2) + '\n'),
  fs.writeFile(HISTORY_FILE, history.map((x) => JSON.stringify(x)).join('\n') + '\n'),
  fs.writeFile(
    EVENTS_FILE,
    JSON.stringify({ contract: 'profile-event-stream-v1', events }, null, 2) + '\n',
  ),
  fs.writeFile(ANALYTICS_FILE, JSON.stringify(analytics, null, 2) + '\n'),
  fs.writeFile(GRAPH_FILE, JSON.stringify(graph, null, 2) + '\n'),
  fs.writeFile(CHANGE_GRAPH_FILE, JSON.stringify(changeGraph, null, 2) + '\n'),
  fs.writeFile(ARCHIVE_FILE, JSON.stringify(archive, null, 2) + '\n'),
  fs.writeFile(SOURCE_CACHE_FILE, JSON.stringify(nextCache, null, 2) + '\n'),
  fs.writeFile(PLATFORM_STATE_FILE, JSON.stringify(platformState, null, 2) + '\n'),
]);
if (currentMonth)
  for (const theme of ['dark', 'light'])
    await fs.writeFile(
      new URL(`profile-month-${currentMonth.period}-${theme}.svg`, ARCHIVE_ASSET_DIR),
      archiveSvg(currentMonth.period, 'MONTHLY SNAPSHOT', currentMonth, theme),
    );
if (currentYear)
  for (const theme of ['dark', 'light'])
    await fs.writeFile(
      new URL(`profile-year-${currentYear.period}-${theme}.svg`, ARCHIVE_ASSET_DIR),
      archiveSvg(currentYear.period, 'YEAR IN CODE', currentYear, theme),
    );
console.log(
  JSON.stringify(
    {
      changed: true,
      sourceHash,
      platformContract: PROFILE_PLATFORM_CONTRACT,
      historyDays: history.length,
      events: events.length,
      graph: { nodes: graph.nodes.length, edges: graph.edges.length },
      changedDomains: changeGraph.changedDomains,
    },
    null,
    2,
  ),
);
