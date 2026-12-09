// Reference glyph geometry is shared by native markup and authored SVGs.
const wideScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const rtlScript = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const mark = /\p{M}/u;
const invisible = /[\p{Cf}\u200b]/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export function textDirection(value: unknown): 'ltr' | 'rtl' {
  const first = String(value ?? '').match(/\p{L}/u)?.[0];
  return first && rtlScript.test(first) ? 'rtl' : 'ltr';
}
const nonAsciiAdvances = new Map<string, number>();
const uncachedAdvance = (c: string): number => {
  if (mark.test(c) || invisible.test(c)) return 0;
  if (wideScript.test(c)) return 1;
  const latin = c.normalize('NFD')[0];
  const ascii = latin.charCodeAt(0);
  if (ascii >= 32 && ascii <= 126) return labelAdvances[ascii - 32] / 1000;
  if (rtlScript.test(c)) return .75;
  if (/\p{Script=Cyrillic}/u.test(c)) return /\p{Lu}/u.test(c) ? .76 : .66;
  return 1;
};

const advance = (c: string): number => {
  let value = nonAsciiAdvances.get(c);
  if (value === undefined) {
    value = uncachedAdvance(c);
    nonAsciiAdvances.set(c, value);
  }
  return value;
};

// Reference advances (1,000 units/em) from Noto Sans SemiBold 2.004,
// U+0020–U+007E, extracted from the font's glyph metrics.
// ASCII uses the reference advances; non-ASCII uses optical em estimates.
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
      : code === 0x00a0 ? labelAdvances[0]/1000
        : code === 0x2002 ? .5
          : code === 0x2060 || code === 0x200b ? 0 : advance(character);
  }
  return width;
}

// All default layout measurements use the same reference glyph metrics.
export const units = labelUnits;

export function split(s: unknown, max: number, measure = labelUnits): string[] {
  const out: string[] = [];
  let cur = '',
    width = 0;
  const tokens =
    String(s ?? '').match(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}][、。，．：；？！）］｝〉》」』】〕]*|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])[\p{L}\p{M}\p{N}_.])+(?:[-/]|[ \t]+)?|[^\p{L}\p{M}\p{N}]+|./gu,
    ) || [];
  const flush = () => {
    out.push(cur.trim());
    cur = '';
    width = 0;
  };
  // Closing punctuation belongs to the preceding token at a line break.
  const runs: string[] = [];
  for (const token of tokens) {
    if (runs.length && /^[,;:.!?%)\]}>、。，．：；？！）］｝〉》」』】〕]+(?:[ \t]+)?$/.test(token))
      runs[runs.length - 1] += token;
    else runs.push(token);
  }
  for (const token of runs) {
    const tokenWidth = measure(token);
    if (cur && width + tokenWidth > max) flush();
    if (tokenWidth > max) {
      for (const { segment: ch } of graphemes.segment(token)) {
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
