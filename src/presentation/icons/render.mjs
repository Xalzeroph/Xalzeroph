import { fmt, svg, nativePalette, iconTone } from '../svg/primitives.mjs';
import { PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';

export function createIconRenderer(octicons) {
  const octicon = (name, x, y, size, color) =>
    '<g transform="translate(' +
    fmt(x) +
    ' ' +
    fmt(y) +
    ') scale(' +
    fmt(size / 16) +
    ')" fill="' +
    color +
    '">' +
    octicons[name] +
    '</g>';
  const nativeIconName = (name, theme) => 'native-' + name + '-' + theme + '.svg';
  const nativeIconArt = (name, theme) => {
    const { iconSize, inlineGlyphInset, inlineGlyphLift } = PROFILE_NATIVE_LAYOUT;
    return svg(
      iconSize,
      iconSize,
      name,
      octicon(
        name,
        inlineGlyphInset,
        inlineGlyphInset - inlineGlyphLift,
        iconSize - 2 * inlineGlyphInset,
        nativePalette[theme][iconTone[name] || 'muted'],
      ),
    );
  };
  return { octicon, nativeIconName, nativeIconArt };
}
