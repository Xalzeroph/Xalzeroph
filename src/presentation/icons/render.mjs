import { readFileSync } from 'node:fs';
import { iconTone, nativeIconKey } from './semantics.mjs';
import { fmt, svg, nativePalette, domainTheme, line, dot } from '../svg/primitives.mjs';
import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';

export const octiconPaths = JSON.parse(
  readFileSync(new URL('../../../assets/icons/octicons.json', import.meta.url), 'utf8'),
);

// All semantic surfaces use the same official 16-unit optical grid.
export const octicon = (name, x, y, size, color) =>
  '<g transform="translate(' +
  fmt(x) +
  ' ' +
  fmt(y) +
  ') scale(' +
  size / 16 +
  ')" fill="' +
  color +
  '">' +
  octiconPaths[name] +
  '</g>';

// Compact register marks share the chapter pigments and the existing icon grid.
export const editorialDomains = [...new Set([...PROFILE_SECTIONS.map(v => v.domain), 'evolution', 'health'])];
export function* nativeIconAssets(theme) {
  const { iconSize } = PROFILE_NATIVE_LAYOUT;
  for (const [name, path] of Object.entries(octiconPaths))
    yield [
      nativeIconKey(name) + '-' + theme + '.svg',
      [path, iconSize, nativePalette[theme][iconTone[name] || 'muted']],
      () => svg(iconSize, iconSize, name, octicon(name, 0, 0, iconSize, nativePalette[theme][iconTone[name] || 'muted'])),
    ];
  for (const domain of editorialDomains) {
    const t = domainTheme(theme, domain);
    const width = PROFILE_NATIVE_LAYOUT.surfaceIntrinsicWidth;
    const rule = '<defs><linearGradient id="metal-rule"><stop stop-color="' + t.accent +
      '" stop-opacity=".65"/><stop offset=".24" stop-color="' + t.line +
      '" stop-opacity=".32"/><stop offset=".82" stop-color="' + t.line +
      '" stop-opacity=".13"/><stop offset="1" stop-color="' + t.alt +
      '" stop-opacity=".55"/></linearGradient></defs><path d="M0 .5H' + width +
      '" stroke="url(#metal-rule)"/>';
    yield ['editorial-rule-' + domain + '-' + theme + '.svg', [t, width], () => svg(width, 1, '', rule)];
    const body = line(3, 13, 3, 3, t.accent, 1.35, .86) +
      line(3, 3, 12, 3, t.accent, 1.1, .78) +
      line(6, 6, 13, 6, t.line, .65, .55) + dot(10, 11, 1.5, t.alt, .8);
    yield ['editorial-mark-' + domain + '-' + theme + '.svg', [t, iconSize], () => svg(iconSize, iconSize, '', body)];
  }
}
