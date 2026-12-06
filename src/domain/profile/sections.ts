// One section authority for navigation, numbering, render order, and validation.
export const PROFILE_SECTIONS = Object.freeze([
  Object.freeze({ id: 'works', en: 'Works', zh: '研究与工程成果', domain: 'systems' }),
  Object.freeze({ id: 'contributions', en: 'Collaboration', zh: '开源协作', domain: 'relations' }),
  Object.freeze({ id: 'impact', en: 'Impact', zh: '影响与认可', domain: 'impact' }),
  Object.freeze({ id: 'evolution', en: 'Evolution', zh: '发展演化', domain: 'evolution' }),
  Object.freeze({ id: 'about', en: 'Identity', zh: '身份与思想', domain: 'identity' }),
 ] as const);

export type ProfileSectionId = (typeof PROFILE_SECTIONS)[number]['id'];
