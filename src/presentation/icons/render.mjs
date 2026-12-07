import { readFileSync } from 'node:fs';
import { iconTone, nativeIconKey } from './semantics.mjs';
import { fmt, svg, nativePalette } from '../svg/primitives.mjs';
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

export function* nativeIconAssets(theme) {
  const { iconSize } = PROFILE_NATIVE_LAYOUT;
  for (const [name, path] of Object.entries(octiconPaths))
    yield [
      nativeIconKey(name) + '-' + theme + '.svg',
      [path, iconSize, nativePalette[theme][iconTone[name] || 'muted']],
      () => svg(iconSize, iconSize, name, octicon(name, 0, 0, iconSize, nativePalette[theme][iconTone[name] || 'muted'])),
    ];
}
