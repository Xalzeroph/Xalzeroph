import { T } from './typography/format.ts';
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
  knowledge: ['More research topics', '更多研究主题'],
  manifests: ['Project dependencies', '项目依赖'],
  prs: ['Pull request history', 'PR 历史'],
  events: ['More milestones', '其他里程碑'],
};
const detailStem = (id, l, i) => 'detail-' + id + '-' + l + '-' + (i + 1);
const detailLabel = (l, id) => T(l, ...detailTitles[id]);
const workTypes = [
  ['publication', 'Publications', '论文'],
  ['project', 'Repositories', '代码仓库'],
  ...HUB_TYPES.map(([kind, en, zh]) => [kind, en, zh]),
  ['writing', 'Writing', '文章'],
];
const detailIds = ['knowledge', 'manifests'];
export const repositoryTypes = [
  ['original', 'Sources', '源仓库'],
  ['forked', 'Forks', '派生仓库'],
  ['infrastructure', 'Infrastructure', '基础设施'],
];
export const pinnedRepositoryLabel = ['Pinned', '置顶'];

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
  const hubPresentation = createHubPresentation(P.works);
  function workGroups(l) {
    return workTypes
      .filter(([kind]) => worksByKind.has(kind))
      .map(([kind, en, zh]) => ({ kind, label: T(l, en, zh), items: worksByKind.get(kind) }));
  }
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
  const resourceLanguages = [
    ...new Set(
      [...P.works.items, ...C.contributorPortfolio.projects, ...(I.pinnedRepositories || [])]
        .map((v) => v.language)
        .filter(Boolean),
    ),
  ].sort();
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
    workGroups,
    worksByKind,
    latestReleaseByRepo,
    contributorByRepo,
    now,
    resourceLanguages,
    topologyNodes,
    healthRows,
    contributorRows,
  };
}
