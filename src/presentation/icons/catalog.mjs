import { readFileSync } from 'node:fs';
const catalog = JSON.parse(
  readFileSync(new URL('../../../assets/icons/simple-icons.json', import.meta.url), 'utf8'),
);
const brands = new Map(
  catalog.icons.map(([slug, title, hex, path]) => [slug, { slug, title, hex, path }]),
);
const keyOf = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const domainParts = (value) => {
  try {
    return new URL(value).hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .split('.');
  } catch {
    return [];
  }
};
const providerKey = (provider, href = '') => {
  const host = domainParts(href || provider);
  const name = keyOf(provider);
  if (name === 'twitter' || host[0] === 'twitter') return 'x';
  for (const candidate of [...host.slice(0, -1).reverse(), name]) {
    if (brands.has(candidate)) return candidate;
  }
  return 'social';
};

export const socialBrand = (provider, href) => {
  const brand = providerKey(provider, href);
  const icon = brands.get(brand);
  const domain = domainParts(href);
  const name = String(provider || '').trim();
  const label =
    icon?.title || (name && name !== 'generic' ? name : domain.slice(0, -1).join('.') || 'Link');
  return { brand, label };
};

export const resolveEditorialBrand = (kind, styleSeed = '') => {
  const provider = kind === 'social' ? providerKey(styleSeed) : kind;
  const base = {
    bg: '#09111f',
    fg: '#f5f8ff',
    muted: '#aab7cb',
    stroke: '#263b5c',
    iconColor: '#f5f8ff',
  };
  const icon = brands.get(provider);
  const semantic = {
    website: { bg: '#071722', stroke: '#1d5165', accent: '#8ed8ff', iconKey: 'globe' },
    github: { bg: '#10141d', stroke: '#3a465a', accent: '#d8e1ef', iconKey: 'github' },
    orcid: { bg: '#0d1812', stroke: '#315438', accent: '#a6ce39', iconKey: 'orcid' },
    patreon: { bg: '#1a1012', stroke: '#613237', accent: '#ff7b79', iconKey: 'patreon' },
    instagram: { bg: '#151121', stroke: '#51406f', accent: '#b99cff', iconKey: 'instagram' },
    x: { bg: '#10131a', stroke: '#394252', accent: '#f4f7fb', iconKey: 'x' },
    youtube: { bg: '#1b0e12', stroke: '#63313a', accent: '#ff6767', iconKey: 'youtube' },
    pr: { bg: '#121023', stroke: '#47416b', accent: '#a99cff', mark: 'PR' },
    release: { bg: '#0c1716', stroke: '#2e554d', accent: '#77d9b0', mark: 'R' },
    anchor: { bg: '#0a1425', stroke: '#2f4d78', accent: '#8ab8ff', mark: '§' },
    language: { bg: '#0c1420', stroke: '#33445d', accent: '#86a4cf', mark: '' },
    social: { bg: '#0b1320', stroke: '#304562', accent: '#8aa8ff', mark: '↗' },
    link: { bg: '#0b1320', stroke: '#304562', accent: '#8aa8ff', mark: '↗' },
  }[provider] || { bg: '#0b1320', stroke: '#304562', accent: '#8aa8ff', mark: '↗' };
  return {
    ...base,
    ...semantic,
    ...(kind === 'social' && icon && !semantic.iconKey
      ? { accent: '#' + icon.hex, iconKey: icon.slug }
      : {}),
    path: brands.get(semantic.iconKey || (kind === 'social' ? icon?.slug : ''))?.path || '',
  };
};
