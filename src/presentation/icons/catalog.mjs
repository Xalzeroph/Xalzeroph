import { readFileSync } from 'node:fs';
const catalog = JSON.parse(
  readFileSync(new URL('../../../assets/icons/simple-icons.json', import.meta.url), 'utf8'),
);
// Native multicolor artwork is vendored so rendering never depends on the network.
const nativeArtwork = new Map(
  [
    ['personal-website', new URL('../../../assets/icons/personal-website.svg', import.meta.url)],
    ['huggingface', new URL('../../../assets/icons/huggingface.svg', import.meta.url)],
    ['orcid', new URL('../../../assets/icons/orcid.svg', import.meta.url)],
  ].map(([slug, source]) => [slug, readFileSync(source, 'utf8').trim()]),
);
const monochromeBrands = new Set(['github', 'patreon', 'x']);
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
    nativeColor: icon ? '#' + icon.hex : null,
    nativeSvg: nativeArtwork.get(kind === 'website' ? 'personal-website' : provider) || null,
    monochrome: monochromeBrands.has(provider),
  };
};

// Preserve the source brand color whenever it is legible. Project only the
// luminance toward the theme foreground when the icon needs more contrast.
const linearRgb = (hex) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const srgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
export function nativeBrandColor(brand, theme, mode) {
  if (brand.monochrome) return mode === 'dark' ? '#ffffff' : '#000000';
  if (!brand.nativeColor) return theme.ink;
  const rgb = linearRgb(brand.nativeColor);
  const background = luminance(linearRgb(theme.quiet));
  const light = luminance(rgb);
  const contrast = (Math.max(light, background) + 0.05) / (Math.min(light, background) + 0.05);
  if (contrast >= 3) return brand.nativeColor;
  const ink = linearRgb(theme.ink);
  const foreground = luminance(ink);
  // Monochrome marks use their usual reversed foreground on dark surfaces.
  if (Math.max(...rgb) - Math.min(...rgb) < 0.01) return theme.ink;
  const target = foreground > background ? 3 * (background + 0.05) - 0.05 : (background + 0.05) / 3 - 0.05;
  const weight = Math.min(1, Math.max(0, (target - light) / (foreground - light)));
  return '#' + rgb.map((v, i) => {
    const value = srgb(v + (ink[i] - v) * weight) * 255;
    return Math.min(255, Math.max(0, foreground > background ? Math.ceil(value) : Math.floor(value)))
      .toString(16).padStart(2, '0');
  }).join('');
}
