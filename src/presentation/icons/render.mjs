import { iconTone, nativeIconKey, octiconPaths, resolveIcon } from './semantics.mjs';
import { fmt, svg, nativePalette, domainTheme, nativeEdge, line, dot, editorialMaterial } from '../svg/primitives.mjs';
import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';

export { octiconPaths } from './semantics.mjs';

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
  octiconPaths[resolveIcon(name)] +
  '</g>';

// Compact register marks share the chapter pigments and the existing icon grid.
export const editorialDomains = [...new Set([...PROFILE_SECTIONS.map(v => v.domain), 'evolution', 'health'])];
export function* nativeIconAssets(theme) {
  const { iconSize } = PROFILE_NATIVE_LAYOUT;
  for (const [name, path] of Object.entries(octiconPaths))
    yield [
      nativeIconKey(name) + '-' + theme + '.svg',
      ['icon', name, path, iconSize, nativePalette[theme][iconTone[name] || 'muted']],
      () => svg(iconSize, iconSize, name, octicon(name, 0, 0, iconSize, nativePalette[theme][iconTone[name] || 'muted'])),
    ];
  for (const domain of editorialDomains) {
    const t = domainTheme(theme, domain);
    const h = PROFILE_NATIVE_LAYOUT.recordEdgeHeight;
    yield ['editorial-rule-' + domain + '-' + theme + '.svg', ['rule', t, iconSize, h],
      () => nativeEdge(t, iconSize * 4, h, 'record')];
    const u = iconSize / 16, m = editorialMaterial;
    const body = line(3*u, 13*u, 3*u, 3*u, t.edge, m.stroke*u*1.45, 1) +
      line(3*u, 3*u, 12*u, 3*u, t.edge, m.stroke*u*1.45, 1) +
      line(6*u, 6*u, 13*u, 6*u, t.alt, m.stroke*u, m.cornerOpacity) +
      dot(10*u, 11*u, m.inset*u, t.edge, 1);
    yield ['editorial-mark-' + domain + '-' + theme + '.svg', ['mark', t, iconSize], () => svg(iconSize, iconSize, '', body)];
    // A small, shared vocabulary for structural roles, not a glyph table for
    // individual headings. Native disclosure markers remain stateful.
    for (const [role, glyph] of Object.entries({catalog:'book', analytics:'graph', records:'clock'})) {
      yield [
        'editorial-mark-' + domain + '-' + role + '-' + theme + '.svg',
        ['glyph', octiconPaths[glyph], iconSize, t.edge],
        () => svg(iconSize, iconSize, '', octicon(glyph, 0, 0, iconSize, t.edge)),
      ];
    }
  }
}
