// Information architecture authority for the generated profile.
// Keep facts/ownership/composition here; visual grammar belongs in profile-visual-contracts.mjs.

export const PROFILE_DATA_SCHEMA_VERSION = 4;
export const PROFILE_CONTENT_SURFACE_BUDGET = 26;

export const PROFILE_DESKTOP_SURFACE_STEMS = Object.freeze([
  'header',
  'horizon',
  'galaxy',
  'galaxy-horizon',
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

export const PROFILE_STANDARD_GENERATED_STEMS = Object.freeze([
  'ticker',
  'header',
  'galaxy',
  'research',
  'research-mosaic',
  'systems',
  'capabilities',
  'metrics',
  'contrib',
  'contrib3d',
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
  'navigation',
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

export const PROFILE_MARKER_ORDER = Object.freeze([
  'profile_identity',
  'publication_stream',
  'current_signal',
  'selected_systems',
  'repository_catalog',
  'activity_stream',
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
      en: Object.freeze(['profile-research-', 'profile-capabilities-', 'profile-topology-', '<!-- publication_stream starts -->']),
      zh: Object.freeze(['profile-research-zh-', 'profile-capabilities-zh-', 'profile-topology-zh-', '<!-- publication_stream starts -->'])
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
      en: Object.freeze(['profile-footprint-', 'github-contribution-grid-snake', 'profile-contrib3d-', 'profile-terrain-', 'profile-trajectory-', '<!-- collaboration_stream starts -->']),
      zh: Object.freeze(['profile-footprint-zh-', 'github-contribution-grid-snake', 'profile-contrib3d-zh-', 'profile-terrain-zh-', 'profile-trajectory-zh-', '<!-- collaboration_stream starts -->'])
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
