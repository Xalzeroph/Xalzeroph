import { readFileSync } from 'node:fs';

// Semantic roles are independent of their vector geometry and display context.
const SECTION_GLYPHS = Object.freeze({
  works: 'repo',
  contributions: 'git-branch',
  impact: 'graph',
  evolution: 'pulse',
  about: 'person',
});
export const LANGUAGE_NAVIGATION = Object.freeze([
  Object.freeze({ locale: 'en', id: 'english', label: 'English', href: './README.md' }),
  Object.freeze({ locale: 'zh', id: 'chinese', label: '中文', href: './README.zh-CN.md' }),
]);
export const navigationGlyph = (id) => SECTION_GLYPHS[id] ?? 'globe';

const RESOURCE_GLYPHS = Object.freeze({
  publication: 'book',
  writing: 'file',
  project: 'repo',
  contribution: 'repo',
  model: 'cpu',
  dataset: 'database',
  space: 'browser',
});
export const resourceIcon = (resource) =>
  (resource.kind === 'project' || resource.kind === 'contribution') &&
  resource.repositoryClass === 'forked'
    ? 'repo-forked'
    : RESOURCE_GLYPHS[resource.kind] ?? 'package';

const EVENT_GLYPHS = Object.freeze({
  ExternalPRMerged: 'git-merge',
  ReleasePublished: 'tag',
  RepositoryCreated: 'repo',
  StarMilestone: 'star',
  ForkMilestone: 'repo-forked',
  SubscriberMilestone: 'repo',
  AchievementUnlocked: 'star',
  TopicEntered: 'package',
  RepositoryAnniversary: 'clock',
  ProfileAnniversary: 'person',
  RepositoryActivated: 'pulse',
  RepositoryDormant: 'clock',
  LanguageEntered: 'code',
});
export const eventIcon = (type) => EVENT_GLYPHS[type] ?? 'clock';

export const iconTone = Object.freeze({
  'git-pull-request': 'success',
  'git-merge': 'merged',
  'git-pull-request-closed': 'danger',
  'check-circle-fill': 'success',
  'x-circle-fill': 'danger',
  clock: 'pending',
});
// The geometry catalog is the authority for both inline glyphs and named assets.
export const octiconPaths = JSON.parse(
  readFileSync(new URL('../../../assets/icons/octicons.json', import.meta.url), 'utf8'),
);
export const resolveIcon = (name) => Object.hasOwn(octiconPaths, name) ? name : 'file';
export const nativeIconKey = (name) => 'native-' + resolveIcon(name);
