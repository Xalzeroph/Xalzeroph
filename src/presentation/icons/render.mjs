import { readFileSync } from 'node:fs';
import { iconTone, nativeIconKey } from './semantics.mjs';
import { fmt, svg, nativePalette, domainTheme, line, dot, editorialMaterial } from '../svg/primitives.mjs';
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
      '" stop-opacity="' + editorialMaterial.cornerOpacity + '"/><stop offset=".24" stop-color="' + t.line +
      '" stop-opacity="' + editorialMaterial.edgeOpacity + '"/><stop offset=".82" stop-color="' + t.line +
      '" stop-opacity="' + editorialMaterial.innerOpacity + '"/><stop offset="1" stop-color="' + t.alt +
      '" stop-opacity="' + editorialMaterial.edgeOpacity + '"/></linearGradient></defs><path d="M0 .5H' + width +
      '" stroke="url(#metal-rule)"/>';
    yield ['editorial-rule-' + domain + '-' + theme + '.svg', [t, width], () => svg(width, 1, '', rule)];
    const u = iconSize / 16, m = editorialMaterial;
    const body = line(3*u, 13*u, 3*u, 3*u, t.accent, m.stroke*u, m.cornerOpacity) +
      line(3*u, 3*u, 12*u, 3*u, t.accent, m.stroke*u, m.cornerOpacity) +
      line(6*u, 6*u, 13*u, 6*u, t.line, m.stroke*u/2, m.edgeOpacity) +
      dot(10*u, 11*u, m.inset*u, t.alt, m.cornerOpacity);
    yield ['editorial-mark-' + domain + '-' + theme + '.svg', [t, iconSize], () => svg(iconSize, iconSize, '', body)];
    // A small, shared vocabulary for structural roles, not a glyph table for
    // individual headings. Native disclosure markers remain stateful.
    for (const [role, glyph] of Object.entries({catalog:'book', analytics:'graph', records:'clock'})) {
      yield [
        'editorial-mark-' + domain + '-' + role + '-' + theme + '.svg',
        [octiconPaths[glyph], iconSize, t.accent],
        () => svg(iconSize, iconSize, '', octicon(glyph, 0, 0, iconSize, t.accent)),
      ];
    }
  }
}
