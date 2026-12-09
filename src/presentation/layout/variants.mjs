import locales from '../locales.json' with { type: 'json' };
// Language identity and public addresses have one cross-platform authority.
export const PROFILE_PAGES = Object.freeze(locales.map(({ locale, file, tag, label, id, direction }) =>
  Object.freeze({ locale, file, tag, label, id, direction })));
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

// Compile the finite display lattice into the shortest source decision
// sequence within the viewport, theme, density and motion grammar.
export function compactPictureSources(picture) {
  const fallback = picture.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1];
  if (!fallback) return picture;
  const sources = [...picture.matchAll(/<source\b[^>]*>/g)]
    .map(m => /^<source media="([^"]+)" srcset="([^"]+)">$/.exec(m[0]));
  if (sources.length <= 3 || sources.some(s => !s || s[1].split(' and ').some(term =>
    ![MOBILE, DARK, REDUCED].includes(term) && !/^\(max-resolution: [\d.]+dppx\)$/.test(term)))) return picture;
  const densities = [...new Set(sources.flatMap(([, media]) => {
    const value = media.match(/max-resolution:\s*([\d.]+)dppx/)?.[1];
    return value ? [Number(value)] : [];
  }))].sort((a,b) => a-b).concat(Infinity);
  const views = DISPLAY_VIEWS.flatMap(view => densities.map(density => ({ ...view, density })));
  const desired = reducedMotion => views.map(view =>
    sources.find(([, media]) => mediaMatches(media, { ...view, reducedMotion }))?.[2] ?? fallback);
  const normal = desired(false);
  const predicates = ['', MOBILE, DARK, MOBILE + ' and ' + DARK].flatMap(media =>
    densities.map(density => [media, Number.isFinite(density) ?
      '(max-resolution: ' + density + 'dppx)' : ''].filter(Boolean).join(' and ')));
  // A state is the set of display configurations not yet claimed by a
  // first-match source. A predicate is admissible when its remaining
  // configurations all require the same asset. Solve the acyclic subset
  // recurrence exactly for each motion layer.
  function solve(target, defaults, reducedMotion) {
    const groups = new Map();
    for (let i = 0; i < views.length; i++)
      groups.set(target[i], (groups.get(target[i]) ?? 0n) | (1n << BigInt(i)));
    const defaultMask = target.reduce((mask, name, i) =>
      name === defaults[i] ? mask | (1n << BigInt(i)) : mask, 0n);
    const candidates = predicates.flatMap(media => {
      const condition = [media, reducedMotion ? REDUCED : ''].filter(Boolean).join(' and ');
      if (!condition) return [];
      const mask = views.reduce((mask, view, i) =>
        mediaMatches(condition, { ...view, reducedMotion }) ? mask | (1n << BigInt(i)) : mask, 0n);
      return [...groups].flatMap(([name, group]) => {
        if (!(mask & group)) return [];
        const tag = '<source media="' + condition + '" srcset="' + name + '">';
        return [{ mask, group, tag, cost: tag.length }];
      });
    });
    const memo = new Map();
    function best(remaining) {
      if ((remaining & ~defaultMask) === 0n) return { cost: 0, tag: '', next: 0n };
      if (memo.has(remaining)) return memo.get(remaining);
      let result = { cost: Infinity, tag: '', next: 0n };
      for (const candidate of candidates) {
        const matched = remaining & candidate.mask;
        if (!matched || (matched & ~candidate.group)) continue;
        const next = remaining ^ matched;
        const cost = candidate.cost + best(next).cost;
        if (cost < result.cost) result = { cost, tag: candidate.tag, next };
      }
      memo.set(remaining, result);
      return result;
    }
    let remaining = (1n << BigInt(views.length)) - 1n;
    if (!Number.isFinite(best(remaining).cost)) return null;
    const tags = [];
    while ((remaining & ~defaultMask) !== 0n) {
      const step = best(remaining);
      tags.push(step.tag);
      remaining = step.next;
    }
    return tags.join('');
  }
  const regular = solve(normal, views.map(() => fallback), false);
  const reduced = solve(desired(true), normal, true);
  if (regular === null || reduced === null) return picture;
  const combined = reduced + regular;
  if (combined.length >= sources.reduce((sum, s) => sum + s[0].length, 0)) return picture;
  return picture.replace(/<source\b[^>]*>/g, '').replace(/^<picture\b[^>]*>/, tag => tag + combined);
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
