// Information architecture authority for the generated profile.
// Keep facts/ownership/composition here; visual grammar belongs in profile-visual-contracts.mjs.
//
// Core rule:
// - one fact family has one semantic owner;
// - several visual projections may coexist inside that owner;
// - cross-domain references may carry identity/relationship labels only, not duplicate metrics.

export const PROFILE_DATA_SCHEMA_VERSION = 14;
export const PROFILE_CONTENT_SURFACE_BUDGET = 21;
export const PROFILE_FIRST_PASS_SURFACE_BUDGET = 10;

export const PROFILE_VIEW_CAPACITY = Object.freeze({
  systems: 6,
  languages: 6,
  researchSignals: 10,
  recentRepositories: 8,
  contributorProjects: 6,
  collaborationRepositories: 8,
  collaborationPullRequests: 8,
  releases: 8,
  publications: 8,
  writing: 5,
  longView: 8,
});

export const PROFILE_DISCLOSURE_POLICY = Object.freeze([
  Object.freeze({
    id: 'identity-achievements',
    defaultOpen: false,
    optional: true,
    title: Object.freeze({ en: 'Achievement wall', zh: '徽章墙' }),
  }),
  Object.freeze({
    id: 'identity-name',
    defaultOpen: false,
    title: Object.freeze({
      en: 'On the name — X / ZERO / ALEPH',
      zh: '关于名字 — X / ZERO / ALEPH',
    }),
  }),

  Object.freeze({
    id: 'portfolio-selected',
    defaultOpen: false,
    title: Object.freeze({ en: 'Project notes', zh: '项目说明' }),
  }),
  Object.freeze({
    id: 'portfolio-catalog',
    defaultOpen: false,
    title: Object.freeze({ en: 'All public source repositories', zh: '全部公开源码仓库' }),
  }),
  Object.freeze({
    id: 'portfolio-timeline',
    defaultOpen: false,
    title: Object.freeze({ en: 'Portfolio timeline', zh: '作品时间轴' }),
  }),

  Object.freeze({
    id: 'research-capability',
    defaultOpen: false,
    title: Object.freeze({ en: 'Engineering stack', zh: '工程技术栈' }),
  }),
  Object.freeze({
    id: 'research-mosaic',
    defaultOpen: false,
    title: Object.freeze({ en: 'Research composition', zh: '研究构成' }),
  }),
  Object.freeze({
    id: 'research-topology',
    defaultOpen: false,
    title: Object.freeze({ en: 'Topology view', zh: '拓扑视图' }),
  }),
  Object.freeze({
    id: 'research-outputs',
    defaultOpen: true,
    optional: true,
    title: Object.freeze({ en: 'Research outputs', zh: '研究输出' }),
  }),
  Object.freeze({
    id: 'research-writing',
    defaultOpen: true,
    optional: true,
    title: Object.freeze({ en: 'Recent writing', zh: '近期写作' }),
  }),

  Object.freeze({
    id: 'open-contributor-projects',
    defaultOpen: true,
    optional: true,
    title: Object.freeze({ en: 'External contributor portfolio', zh: '外部项目贡献者作品集' }),
  }),
  Object.freeze({
    id: 'open-collaboration-evidence',
    defaultOpen: false,
    optional: true,
    title: Object.freeze({ en: 'Recent collaboration evidence', zh: '近期协作证据' }),
  }),

  Object.freeze({
    id: 'activity-contribution-analysis',
    defaultOpen: false,
    title: Object.freeze({ en: 'Contribution history', zh: '贡献历史' }),
  }),
  Object.freeze({
    id: 'activity-cadence',
    defaultOpen: false,
    title: Object.freeze({ en: 'Cadence raster', zh: '活动节奏栅格' }),
  }),
  Object.freeze({
    id: 'activity-evidence',
    defaultOpen: false,
    title: Object.freeze({ en: 'Activity evidence', zh: '活动证据' }),
  }),

  Object.freeze({
    id: 'impact-analytics',
    defaultOpen: false,
    title: Object.freeze({ en: 'Impact analytics', zh: '影响分析' }),
  }),
]);

export const PROFILE_DISCLOSURE_BY_LOCALE = Object.freeze({
  en: Object.freeze(
    Object.fromEntries(PROFILE_DISCLOSURE_POLICY.map((item) => [item.title.en, item.defaultOpen])),
  ),
  zh: Object.freeze(
    Object.fromEntries(PROFILE_DISCLOSURE_POLICY.map((item) => [item.title.zh, item.defaultOpen])),
  ),
});

export const PROFILE_OPTIONAL_DISCLOSURES = Object.freeze({
  en: Object.freeze(
    PROFILE_DISCLOSURE_POLICY.filter((item) => item.optional).map((item) => item.title.en),
  ),
  zh: Object.freeze(
    PROFILE_DISCLOSURE_POLICY.filter((item) => item.optional).map((item) => item.title.zh),
  ),
});

// These are generation surfaces, not information domains. Some are intentionally
// generated but not exposed on the first-pass README so the renderer can reuse them
// without forcing duplicate facts into the reading flow.
export const PROFILE_DESKTOP_SURFACE_STEMS = Object.freeze([
  'header',
  'galaxy',
  'research',
  'research-mosaic',
  'metrics',
  'contrib',
  'contrib3d',
  'ticker',
  'systems',
  'capabilities',
  'terrain',
  'trajectory',
  'observatory',
  'stars',
  'milestones',
  'topology',
  'footprint',
  'console',
  'activity',
  'cadence',
  'name',
  'publications',
  'archive',
  'footer',
]);

export const PROFILE_MOBILE_SURFACE_STEMS = Object.freeze([
  'header',
  'galaxy',
  'research',
  'systems',
  'footprint',
  'contrib3d',
  'observatory',
  'activity',
  'archive',
]);

export const PROFILE_EXPECTED_MOBILE_REFS = Object.freeze(
  PROFILE_MOBILE_SURFACE_STEMS.filter((stem) => stem !== 'contrib3d').map(
    (stem) => 'profile-' + stem + '-mobile',
  ),
);

export const PROFILE_TONAL_SEPARATOR_STEMS = Object.freeze([
  'horizon',
  'galaxy-horizon',
  'research-horizon',
  'open-horizon',
  'activity-horizon',
  'adoption-horizon',
]);

export const PROFILE_STANDARD_GENERATED_STEMS = Object.freeze([
  ...new Set([...PROFILE_DESKTOP_SURFACE_STEMS, ...PROFILE_TONAL_SEPARATOR_STEMS, 'navigation']),
]);

// Marker order follows semantic reading order, not implementation order.
export const PROFILE_MARKER_ORDER = Object.freeze([
  'profile_identity',
  'identity_thesis',
  'current_signal',
  'selected_systems',
  'repository_catalog',
  'long_view',
  'publication_stream',
  'writing_stream',
  'contributor_projects',
  'collaboration_stream',
  'activity_stream',
  'achievement_wall',
  'workflow_status',
]);

export const PROFILE_NAVIGATION_MARKER = 'profile_index';

export const PROFILE_INTRO_REQUIRED = Object.freeze({
  en: Object.freeze([
    '<!-- profile_identity starts -->',
    '<!-- identity_thesis starts -->',
    '<!-- current_signal starts -->',
    '<!-- profile_index starts -->',
  ]),
  zh: Object.freeze([
    '<!-- profile_identity starts -->',
    '<!-- identity_thesis starts -->',
    '<!-- current_signal starts -->',
    '<!-- profile_index starts -->',
  ]),
});

export const PROFILE_RECOGNITION_REQUIRED = Object.freeze({
  en: Object.freeze([
    '<!-- recognition_appendix starts -->',
    '<!-- achievement_wall starts -->',
    '<summary><b>On the name — X / ZERO / ALEPH</b>',
  ]),
  zh: Object.freeze([
    '<!-- recognition_appendix starts -->',
    '<!-- achievement_wall starts -->',
    '<summary><b>关于名字 — X / ZERO / ALEPH</b>',
  ]),
});

// The current chapter authority is profile-sections.mjs.
// Cross-domain duplication is allowed only for these identity-level referents.
// Metrics, dates, statuses, language shares, contribution totals, star/fork counts,
// release facts and activity facts must remain with their semantic owner.
export const PROFILE_CROSS_DOMAIN_REFERENCE_POLICY = Object.freeze({
  allowed: Object.freeze(['repository-name', 'research-topic-name', 'external-project-name']),
  forbiddenMetricFamilies: Object.freeze([
    'stars',
    'forks',
    'contribution-counts',
    'activity-dates',
    'release-status',
    'language-share',
    'lifecycle-age',
  ]),
});
