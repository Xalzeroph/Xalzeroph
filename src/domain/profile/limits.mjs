export const PROFILE_PLATFORM_CONTRACT = 6;
export const PROFILE_PLATFORM_DATA_DIR = 'data/profile';
export const PROFILE_HISTORY_LIMIT_DAYS = 3650;
export const PROFILE_EVENT_LIMIT = 512;

// Collection state and data schema evolve independently of visual output.
export const PROFILE_COLLECTION_CONTRACT = 103;
export const PROFILE_DATA_SCHEMA_VERSION = 15;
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
