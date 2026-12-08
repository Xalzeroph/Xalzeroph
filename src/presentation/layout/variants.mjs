// Display variants are shared by authored markup, scene projection and delivery.
export const PROFILE_PAGES = Object.freeze([
  Object.freeze({ locale: 'en', file: 'README.md' }),
  Object.freeze({ locale: 'zh', file: 'README.zh-CN.md' }),
]);
export const LOCALES = Object.freeze(PROFILE_PAGES.map(({ locale }) => locale));
export const VIEWPORTS = Object.freeze(['desktop', 'mobile']);
export const THEMES = Object.freeze(['dark', 'light']);
export const DISPLAY_VIEWS = Object.freeze(VIEWPORTS.flatMap((viewport) =>
  [...THEMES].reverse().map((theme) => Object.freeze({ viewport, theme })),
));
const MOBILE = '(max-width: 640px)';
const DARK = '(prefers-color-scheme: dark)';
export const variantKey = (viewport, theme) => viewport + '|' + theme;
export const variantName = (stem, viewport, theme) => stem + '-' + viewport + '-' + theme + '.svg';
export const atelierUrl = (name) => './assets/atelier/' + name;
const SOURCE_VIEWS = Object.freeze([
  Object.freeze({ viewport: 'mobile', theme: 'dark', media: MOBILE + ' and ' + DARK }),
  Object.freeze({ viewport: 'mobile', theme: 'light', media: MOBILE }),
  Object.freeze({ viewport: 'desktop', theme: 'dark', media: DARK }),
]);
export function pictureSources(name, responsive = true, indent = '') {
  return SOURCE_VIEWS.filter((view) => responsive || view.viewport === 'desktop')
    .map(({ viewport, theme, media }) =>
      indent + '<source media="' + media + '" srcset="' + atelierUrl(name(viewport, theme)) + '">',
    ).join(indent ? '\n' : '');
}
// Resolution sources precede the ordinary viewport/theme sources. A device
// between two supported densities receives the next finer physical lattice.
export function pictureDensitySources(variants) {
  const densities = [...new Set(variants.flatMap(v => v.density ? [v.density] : []))]
    .sort((a, b) => a - b);
  if (!densities.length) return '';
  const byView = new Map();
  for (const v of variants) {
    const key = variantKey(v.viewport, v.theme);
    if (!byView.has(key)) byView.set(key, []);
    byView.get(key).push(v);
  }
  for (const rows of byView.values())
    rows.sort((a, b) => (a.density ?? Infinity) - (b.density ?? Infinity));
  const views = [...SOURCE_VIEWS, { viewport: 'desktop', theme: 'light', media: '' }];
  // Preserve viewport and theme precedence even when only some views contain
  // actors. A static view participates at each density using its base asset.
  return densities.flatMap(density => views.flatMap(({ viewport, theme, media }) => {
    const name = byView.get(variantKey(viewport, theme))
      ?.find((v) => (v.density ?? Infinity) >= density)?.name;
    return name ? ['<source media="' + (media ? media + ' and ' : '') +
      '(max-resolution: ' + density + 'dppx)" srcset="' + atelierUrl(name) + '">'] : [];
  })).join('');
}

export function selectPicture(markup, views = DISPLAY_VIEWS) {
  const fallback = markup.match(/<img\b[^>]*\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
  if (!fallback) return null;
  const sources = [...markup.matchAll(
    /<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g,
  )];
  return views.map(view => ({
    ...view,
    name: sources.find(([, media]) => {
      const density = media.match(/max-resolution:\s*([\d.]+)dppx/)?.[1];
      return (!media.includes('prefers-reduced-motion: reduce') || view.reducedMotion) &&
        (!density || (view.density ?? Infinity) <= Number(density)) &&
        (!media.includes('max-width') || view.viewport === 'mobile') &&
        (!media.includes('dark') || view.theme === 'dark');
    })?.[2] ?? fallback,
  }));
}

// A details element is open by attribute presence, not its string value.
export const closedDetails = (tag) =>
  !/\sopen(?=\s|=|\/?>)/i.test(tag);
