import { msg } from './typography/messages.ts';
import { HUB_TYPES, createHubPresentation } from './hub-model.mjs';
const grouped = (rows, key) => {
  const m = new Map();
  for (const v of rows) {
    const k = key(v);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(v);
  }
  return [...m.entries()];
};
const paginate = (rows, size) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) =>
    rows.slice(i * size, (i + 1) * size),
  );
const detailTitles = {
  knowledge: "text.more-research-topics",
  manifests: "text.project-dependencies",
  prs: "text.pull-request-history",
  events: "text.more-milestones",
};
const detailStem = (id, l, i) => 'detail-' + id + '-' + l + '-' + (i + 1);
const detailLabel = (l, id) => msg(l, detailTitles[id]);
const workTypes = [
  ['publication', "text.papers"],
  ['project', "text.repositories.eaade9e4"],
  ...HUB_TYPES.map(([kind, label]) => [kind, label]),
  ['writing', "text.writing"],
];
const detailIds = ['knowledge', 'manifests'];
export const repositoryTypes = [
  ['original', "text.sources"],
  ['forked', "text.forks"],
  ['infrastructure', "text.infrastructure"],
];
export const pinnedRepositoryLabel = "text.pinned";

export { grouped, detailStem, detailLabel, detailIds, workTypes };

// A single snapshot and its derived indexes per build.
export function createRenderModel(D, observedHistory) {
  const I = D.identity,
    R = D.repositories.source,
    C = D.contributions.collaboration,
    P = D.platform;
  const selection = new Set(D.visualModel.selection.researchSignals);
  const signals = D.researchSignals.filter((s) => selection.has(s.slug));
  const graph = new Map(P.projectGraph.nodes.map((n) => [n.id, n]));
  const remainingTopics = D.researchSignals
    .filter((v) => !selection.has(v.slug))
    .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  const prs = C.recentPullRequests
    .slice()
    .sort((a, b) => String(b.occurredAt).localeCompare(String(a.occurredAt)));
  const prKeys = new Set(prs.map((v) => v.repository + '#' + v.number));
  const releaseKeys = new Set(D.releases.map((v) => v.repo + '@' + v.tag));
  const uniqueEvents = P.events
    .filter(
      (v) =>
        !(v.type === 'ExternalPRMerged' && prKeys.has(v.pullRequest || v.key)) &&
        !(v.type === 'ReleasePublished' && releaseKeys.has(v.release || v.key)),
    )
    .sort((a, b) => String(b.occurredAt).localeCompare(String(a.occurredAt)));
  const manifestRows = R.flatMap((r) => {
    const v = P.technologies[r.name];
    return v?.manifests?.length || v?.dependencies?.length
      ? [
          {
            r,
            manifests: v.manifests || [],
            declarations: v.declarations || [],
            tokens: [...new Set(v.dependencies || [])].sort(),
          },
        ]
      : [];
  });
  const pagesByDetail = {
    knowledge: paginate(remainingTopics, 24),
    manifests: manifestRows.map((v) => [v]),
  };
  const detailPages = (id) => pagesByDetail[id] || [];
  const repoByName = new Map([...R, ...(D.repositories.archived || [])].map((r) => [r.name, r]));
  const releasesByKey = new Map(D.releases.map((v) => [v.repo + '@' + v.tag, v]));
  const achievementBySlug = new Map(D.achievements.map((v) => [v.slug, v]));
  const worksByKind = new Map(grouped(P.works.items, (v) => v.kind));
  // Rank catalog entries once, independently of locale and repository class.
  for (const [kind, items] of worksByKind) {
    const metric = kind === 'project' ? 'stars' : HUB_TYPES.some(([type]) => type === kind) ? 'likes' : null;
    if (!metric) continue;
    items.sort(
      (a, b) =>
        (b[metric] ?? 0) - (a[metric] ?? 0) ||
        a.title.localeCompare(b.title) ||
        a.url.localeCompare(b.url),
    );
  }
  const hubPresentation = createHubPresentation(P.works);
  const latestReleaseByRepo = new Map();
  for (const v of D.releases) {
    const old = latestReleaseByRepo.get(v.repo);
    if (!old || String(v.published_at) > String(old.published_at))
      latestReleaseByRepo.set(v.repo, v);
  }
  const contributorByRepo = new Map(
    C.contributorPortfolio.projects.map((v) => [v.repository.toLowerCase(), v]),
  );
  const now = D.now;
  const topologyNodes = P.projectGraph.nodes.filter(
    (node) => node.references && repoByName.has(node.id),
  );
  const healthRows = P.analytics.workflowHealth.byRepository;
  const contributorRows = C.contributorPortfolio.projects;
  return {
    D,
    I,
    R,
    C,
    P,
    hubPresentation,
    observedHistory,
    signals,
    graph,
    remainingTopics,
    prs,
    uniqueEvents,
    manifestRows,
    detailPages,
    repoByName,
    releasesByKey,
    achievementBySlug,
    worksByKind,
    latestReleaseByRepo,
    contributorByRepo,
    now,
    topologyNodes,
    healthRows,
    contributorRows,
  };
}
