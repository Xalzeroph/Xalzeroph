import { readFileSync } from 'node:fs';
import { fmt, svg, nativePalette, iconTone } from '../svg/primitives.mjs';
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

export function createIconRenderer() {
  const nativeIconName = (name, theme) => 'native-' + name + '-' + theme + '.svg';
  const nativeIconArt = (name, theme) => {
    const { iconSize } = PROFILE_NATIVE_LAYOUT;
    return svg(
      iconSize,
      iconSize,
      name,
      octicon(
        name,
        0,
        0,
        iconSize,
        nativePalette[theme][iconTone[name] || 'muted'],
      ),
    );
  };
  return { octicon, nativeIconName, nativeIconArt };
}
