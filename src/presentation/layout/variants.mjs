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

const REDUCED = '(prefers-reduced-motion: reduce)';

function mediaMatches(media, view) {
  const density = media.match(/max-resolution:\s*([\d.]+)dppx/)?.[1];
  return (!media.includes(REDUCED) || view.reducedMotion) &&
    (!density || (view.density ?? Infinity) <= Number(density)) &&
    (!media.includes(MOBILE) || view.viewport === 'mobile') &&
    (!media.includes(DARK) || view.theme === 'dark');
}

// Remove a branch only when all reachable display states retain their
// original first-match resource in the remaining suffix.
export function compactPictureSources(picture) {
  const fallback = picture.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1];
  if (!fallback) return picture;
  const sources = [...picture.matchAll(/<source\b[^>]*>/g)]
    .map(m => /^<source media="([^"]+)" srcset="([^"]+)">$/.exec(m[0]));
  if (!sources.length || sources.some(s => !s || s[1].split(' and ').some(term =>
    ![MOBILE, DARK, REDUCED].includes(term) && !/^\(max-resolution: [\d.]+dppx\)$/.test(term)))) return picture;
  const densities = [...new Set(sources.flatMap(([, media]) => {
    const value = media.match(/max-resolution:\s*([\d.]+)dppx/)?.[1];
    return value ? [Number(value)] : [];
  }))].concat(Infinity);
  const views = DISPLAY_VIEWS.flatMap(view => densities.flatMap(density =>
    [false, true].map(reducedMotion => ({ ...view, density, reducedMotion }))));
  const masks = sources.map(([, media]) => views.map(view => mediaMatches(media, view)));
  const suffix = [views.map(() => fallback)];
  for (let i = sources.length - 1; i >= 0; i--)
    suffix.push(suffix.at(-1).map((name, v) => masks[i][v] ? sources[i][2] : name));
  const claimed = views.map(() => false), removed = new Set();
  for (const [i, [, , name]] of sources.entries()) {
    const next = suffix[sources.length - i - 1];
    if (masks[i].every((matches, v) => !matches || claimed[v] || next[v] === name))
      removed.add(i);
    else
      masks[i].forEach((matches, v) => { if (matches) claimed[v] = true; });
  }
  let index = 0;
  return picture.replace(/<source\b[^>]*>/g, tag => removed.has(index++) ? '' : tag);
}

export function selectPicture(markup, views = DISPLAY_VIEWS) {
  const fallback = markup.match(/<img\b[^>]*\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
  if (!fallback) return null;
  const sources = [...markup.matchAll(
    /<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g,
  )];
  return views.map(view => ({
    ...view,
    name: sources.find(([, media]) => mediaMatches(media, view))?.[2] ?? fallback,
  }));
}

// A details element is open by attribute presence, not its string value.
export const closedDetails = (tag) =>
  !/\sopen(?=\s|=|\/?>)/i.test(tag);
