// One section authority for navigation, numbering, render order, and validation.
export const PROFILE_SECTIONS = Object.freeze([
  Object.freeze({ id: 'works', en: 'Works', zh: '研究与工程成果', domain: 'systems' }),
  Object.freeze({ id: 'contributions', en: 'Collaboration', zh: '开源协作', domain: 'relations' }),
  Object.freeze({ id: 'impact', en: 'Impact', zh: '影响与认可', domain: 'impact' }),
  Object.freeze({ id: 'about', en: 'Identity', zh: '身份与思想', domain: 'identity' }),
] as const);

export type ProfileSectionId = (typeof PROFILE_SECTIONS)[number]['id'];

/** The former Evolution character now resides on the activity surface in Works. */
export const ACTIVITY_RESIDENT = Object.freeze({ id: 'evolution', en: 'Activity', zh: '活动', domain: 'evolution', territory: 'works' });

export const PROFILE_RESIDENTS = Object.freeze([
  { id: 'cosmos', en: 'Cosmos', zh: '主图' },
  ...PROFILE_SECTIONS,
  ACTIVITY_RESIDENT,
]);

// An event belongs to its subject, independently of its position on the timeline.
export const EVENT_GROUPS = Object.freeze({
  RepositoryCreated: 'repositories',
  RepositoryAnniversary: 'repositories',
  RepositoryActivated: 'repositories',
  RepositoryDormant: 'repositories',
  ReleasePublished: 'repositories',
  LanguageEntered: 'languages',
  TopicEntered: 'topics',
  ExternalPRMerged: 'collaboration',
  StarMilestone: 'reception',
  ForkMilestone: 'reception',
  SubscriberMilestone: 'reception',
  AchievementUnlocked: 'recognition',
  ProfileAnniversary: 'community',
} as const);

export const EVENT_SECTIONS = Object.freeze({
  repositories: 'works',
  topics: 'works',
  languages: 'works',
  collaboration: 'contributions',
  reception: 'impact',
  recognition: 'impact',
  community: 'impact',
  activity: 'works',
} as const);

export function eventGroup(type: string): keyof typeof EVENT_SECTIONS {
  return EVENT_GROUPS[type as keyof typeof EVENT_GROUPS] ?? 'activity';
}
