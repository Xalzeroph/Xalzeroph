// Text geometry is independent of SVG and platform markup. The existing
// optical width policy is preserved until the design adopts a pinned font.
const advance = (c: string): number =>
  /[^\x00-\x7F]/.test(c) ? 1 : /[ilI.,' ]/.test(c) ? 0.32 : /[MW@%]/.test(c) ? 0.9 : 0.61;
const accumulate = (s: string, initial = 0): number => {
  let n = initial;
  for (const c of s) n += advance(c);
  return n;
};
export const units = (s: unknown): number => accumulate(String(s));
// Reference advances (1,000 units/em) from Noto Sans SemiBold 2.004,
// U+0020–U+007E, extracted from the font's glyph metrics.
// Short SVG labels use these advances with an explicit textLength;
// long-form wrapping retains its existing optical width policy.
const labelAdvances = [
  260, 280, 448, 646, 572, 875, 743, 251, 324, 324, 547, 572,
  279, 322, 279, 398, 572, 572, 572, 572, 572, 572, 572, 572,
  572, 572, 279, 279, 572, 572, 572, 461, 898, 671, 664, 635,
  736, 558, 538, 726, 756, 370, 309, 647, 550, 929, 793, 790,
  619, 790, 646, 550, 570, 747, 631, 953, 636, 602, 576, 330,
  398, 330, 572, 423, 331, 588, 626, 501, 626, 581, 371, 626,
  642, 287, 287, 588, 287, 964, 642, 614, 626, 626, 439, 490,
  406, 642, 546, 830, 560, 547, 481, 389, 551, 389, 572,
] as const;

export function labelUnits(value: unknown): number {
  let width = 0;
  for (const character of String(value)) {
    const code = character.codePointAt(0)!;
    width += code >= 32 && code <= 126
      ? labelAdvances[code - 32] / 1000
      : advance(character);
  }
  return width;
}

export function split(s: unknown, max: number, measure = units): string[] {
  const out: string[] = [];
  let cur = '',
    width = 0;
  const tokens =
    String(s ?? '').match(
      /[^\x00-\x7F][、。，．：；？！）］｝〉》」』】〕]*|[a-zA-Z0-9_.]+(?:[-/]|[ \t]+)?|[^\p{L}\p{N}]+|./gu,
    ) || [];
  const flush = () => {
    out.push(cur.trim());
    cur = '';
    width = 0;
  };
  // Closing punctuation belongs to the preceding token at a line break.
  const runs: string[] = [];
  for (const token of tokens) {
    if (runs.length && /^[,;:!?%)\]}>]+(?:[ \t]+)?$/.test(token))
      runs[runs.length - 1] += token;
    else runs.push(token);
  }
  for (const token of runs) {
    const tokenWidth = measure(token);
    if (cur && width + tokenWidth > max) flush();
    if (tokenWidth > max) {
      for (const ch of token) {
        const step = measure(ch);
        if (cur && width + step > max) flush();
        cur += ch;
        width += step;
      }
    } else {
      cur += token;
      width += tokenWidth;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}
