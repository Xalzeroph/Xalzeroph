// Information architecture authority for the generated profile.
// Keep facts/ownership/composition here; visual grammar belongs in profile-visual-contracts.mjs.

export const PROFILE_DATA_SCHEMA_VERSION = 11;
export const PROFILE_CONTENT_SURFACE_BUDGET = 26;
export const PROFILE_FIRST_PASS_SURFACE_BUDGET = PROFILE_CONTENT_SURFACE_BUDGET;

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
  longView: 8
});

export const PROFILE_DISCLOSURE_POLICY = Object.freeze([
  Object.freeze({ id: 'research-capability', defaultOpen: true, title: Object.freeze({ en: 'Capability field', zh: '能力场' }) }),
  Object.freeze({ id: 'research-mosaic', defaultOpen: false, title: Object.freeze({ en: 'Signal mosaic', zh: '信号马赛克' }) }),
  Object.freeze({ id: 'research-topology', defaultOpen: false, title: Object.freeze({ en: 'Topology view', zh: '拓扑视图' }) }),
  Object.freeze({ id: 'research-outputs', defaultOpen: true, optional: true, title: Object.freeze({ en: 'Research outputs', zh: '研究输出' }) }),
  Object.freeze({ id: 'research-writing', defaultOpen: true, optional: true, title: Object.freeze({ en: 'Recent writing', zh: '近期写作' }) }),
  Object.freeze({ id: 'systems-selected', defaultOpen: true, title: Object.freeze({ en: 'Repository details', zh: '仓库详情' }) }),
  Object.freeze({ id: 'systems-catalog', defaultOpen: false, title: Object.freeze({ en: 'All public source repositories', zh: '全部公开源码仓库' }) }),
  Object.freeze({ id: 'open-contribution-analysis', defaultOpen: false, title: Object.freeze({ en: 'Contribution analysis', zh: '贡献分析' }) }),
  Object.freeze({ id: 'open-contributor-projects', defaultOpen: true, optional: true, title: Object.freeze({ en: 'External contributor portfolio', zh: '外部项目贡献者作品集' }) }),
  Object.freeze({ id: 'open-collaboration-evidence', defaultOpen: false, optional: true, title: Object.freeze({ en: 'Recent collaboration evidence', zh: '近期协作证据' }) }),
  Object.freeze({ id: 'observatory-achievements', defaultOpen: true, optional: true, title: Object.freeze({ en: 'Achievement wall', zh: '徽章墙' }) }),
  Object.freeze({ id: 'observatory-analytics', defaultOpen: false, title: Object.freeze({ en: 'Repository analytics', zh: '仓库分析' }) }),
  Object.freeze({ id: 'activity-cadence', defaultOpen: false, title: Object.freeze({ en: 'Cadence raster', zh: '活动节奏栅格' }) }),
  Object.freeze({ id: 'activity-console', defaultOpen: false, title: Object.freeze({ en: 'Live console', zh: '实时终端' }) }),
  Object.freeze({ id: 'activity-evidence', defaultOpen: false, title: Object.freeze({ en: 'Activity evidence', zh: '活动证据' }) }),
  Object.freeze({ id: 'identity-name', defaultOpen: false, title: Object.freeze({ en: 'On the name — X / ZERO / ALEPH', zh: '关于名字 — X / ZERO / ALEPH' }) })
]);

export const PROFILE_DISCLOSURE_BY_LOCALE = Object.freeze({
  en: Object.freeze(Object.fromEntries(PROFILE_DISCLOSURE_POLICY.map(item => [item.title.en, item.defaultOpen]))),
  zh: Object.freeze(Object.fromEntries(PROFILE_DISCLOSURE_POLICY.map(item => [item.title.zh, item.defaultOpen])))
});

export const PROFILE_OPTIONAL_DISCLOSURES = Object.freeze({
  en: Object.freeze(PROFILE_DISCLOSURE_POLICY.filter(item => item.optional).map(item => item.title.en)),
  zh: Object.freeze(PROFILE_DISCLOSURE_POLICY.filter(item => item.optional).map(item => item.title.zh))
});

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
  'footer'
]);

export const PROFILE_MOBILE_SURFACE_STEMS = Object.freeze([
  'header',
  'galaxy',
  'navigation',
  'research',
  'systems',
  'footprint',
  'contrib3d',
  'observatory',
  'activity',
  'archive'
]);

export const PROFILE_EXPECTED_MOBILE_REFS = Object.freeze(
  PROFILE_MOBILE_SURFACE_STEMS.map(stem => 'profile-' + stem + '-mobile')
);

export const PROFILE_TONAL_SEPARATOR_STEMS = Object.freeze([
  'horizon',
  'galaxy-horizon'
]);

export const PROFILE_STANDARD_GENERATED_STEMS = Object.freeze([
  ...new Set([
    ...PROFILE_DESKTOP_SURFACE_STEMS,
    ...PROFILE_TONAL_SEPARATOR_STEMS,
    'navigation'
  ])
]);

export const PROFILE_MARKER_ORDER = Object.freeze([
  'profile_identity',
  'publication_stream',
  'writing_stream',
  'current_signal',
  'selected_systems',
  'repository_catalog',
  'activity_stream',
  'contributor_projects',
  'collaboration_stream',
  'workflow_status',
  'achievement_wall',
  'long_view'
]);

export const PROFILE_NAVIGATION_MARKER = 'profile_index';

export const PROFILE_INFORMATION_DOMAINS = Object.freeze([
  Object.freeze({
    id: 'galaxy',
    heading: Object.freeze({ en: 'Galaxy Portfolio', zh: '银河作品集' }),
    required: Object.freeze({
      en: Object.freeze(['profile-galaxy-', 'profile-galaxy-mobile-']),
      zh: Object.freeze(['profile-galaxy-zh-', 'profile-galaxy-mobile-zh-'])
    })
  }),
  Object.freeze({
    id: 'research',
    heading: Object.freeze({ en: 'Research Atlas', zh: '研究图谱' }),
    required: Object.freeze({
      en: Object.freeze(['profile-research-', 'profile-capabilities-', 'profile-topology-', '<!-- publication_stream starts -->', '<!-- writing_stream starts -->']),
      zh: Object.freeze(['profile-research-zh-', 'profile-capabilities-zh-', 'profile-topology-zh-', '<!-- publication_stream starts -->', '<!-- writing_stream starts -->'])
    })
  }),
  Object.freeze({
    id: 'systems',
    heading: Object.freeze({ en: 'Systems', zh: '系统' }),
    required: Object.freeze({
      en: Object.freeze(['profile-systems-', '<!-- selected_systems starts -->', '<!-- repository_catalog starts -->']),
      zh: Object.freeze(['profile-systems-zh-', '<!-- selected_systems starts -->', '<!-- repository_catalog starts -->'])
    })
  }),
  Object.freeze({
    id: 'open',
    heading: Object.freeze({ en: 'Open Source', zh: '开源' }),
    required: Object.freeze({
      en: Object.freeze(['profile-footprint-', 'github-contribution-grid-snake', 'profile-contrib3d-', 'profile-terrain-', 'profile-trajectory-', '<!-- contributor_projects starts -->', '<!-- collaboration_stream starts -->']),
      zh: Object.freeze(['profile-footprint-zh-', 'github-contribution-grid-snake', 'profile-contrib3d-zh-', 'profile-terrain-zh-', 'profile-trajectory-zh-', '<!-- contributor_projects starts -->', '<!-- collaboration_stream starts -->'])
    })
  }),
  Object.freeze({
    id: 'observatory',
    heading: Object.freeze({ en: 'Observatory', zh: '观测台' }),
    required: Object.freeze({
      en: Object.freeze(['profile-observatory-', '<!-- achievement_wall starts -->', 'profile-metrics-', 'profile-stars-', 'profile-milestones-']),
      zh: Object.freeze(['profile-observatory-zh-', '<!-- achievement_wall starts -->', 'profile-metrics-zh-', 'profile-stars-zh-', 'profile-milestones-zh-'])
    })
  }),
  Object.freeze({
    id: 'activity',
    heading: Object.freeze({ en: 'Activity', zh: '活动' }),
    required: Object.freeze({
      en: Object.freeze(['profile-activity-', 'profile-console-', '<!-- activity_stream starts -->', 'profile-name-']),
      zh: Object.freeze(['profile-activity-zh-', 'profile-console-zh-', '<!-- activity_stream starts -->', 'profile-name-zh-'])
    })
  }),
  Object.freeze({
    id: 'longView',
    heading: Object.freeze({ en: 'Long View', zh: '长期索引' }),
    required: Object.freeze({
      en: Object.freeze(['profile-archive-', '<!-- long_view starts -->']),
      zh: Object.freeze(['profile-archive-zh-', '<!-- long_view starts -->'])
    })
  })
]);

export const PROFILE_TOP_LEVEL_HEADINGS = Object.freeze({
  en: Object.freeze(PROFILE_INFORMATION_DOMAINS.map(domain => domain.heading.en)),
  zh: Object.freeze(PROFILE_INFORMATION_DOMAINS.map(domain => domain.heading.zh))
});

export const PROFILE_DOMAIN_OWNERSHIP = Object.freeze({
  en: Object.freeze(Object.fromEntries(PROFILE_INFORMATION_DOMAINS.map(domain => [
    domain.id,
    Object.freeze([domain.heading.en, domain.required.en])
  ]))),
  zh: Object.freeze(Object.fromEntries(PROFILE_INFORMATION_DOMAINS.map(domain => [
    domain.id,
    Object.freeze([domain.heading.zh, domain.required.zh])
  ])))
});
