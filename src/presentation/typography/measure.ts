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
  const cyrillic = cyrillicAdvances[c.codePointAt(0)! - 0x0400];
  if (cyrillic !== undefined) return cyrillic / 1000;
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

// Reference Noto Sans SemiBold Cyrillic and Noto Sans Arabic SemiBold
// advances, extracted from the fonts in 1,000 units/em. Arabic entries are
// isolated, final, initial and medial forms; zero denotes a non-joining form.
const cyrillicAdvances = [
  558,558,781,547,664,550,370,370,309,975,985,781,652,802,648,740,
  671,629,664,547,736,558,909,625,802,802,652,731,929,756,790,740,
  619,635,570,648,839,636,766,717,1063,1086,714,888,640,652,1063,655,
  588,613,609,461,633,581,827,530,691,691,585,620,807,653,614,641,
  626,501,524,547,780,560,667,640,942,955,705,823,606,505,862,580,
  581,581,642,461,513,490,287,287,287,871,887,642,585,691,547,655,
] as const;
const arabicForms: readonly (readonly number[] | null)[] = [
  [448,0,0,0],[257,306,0,0],[257,306,0,0],[479,504,0,0],[260,308,0,0],
  [798,776,299,369],[260,308,0,0],[1012,1124,299,369],[446,530,0,0],
  [1012,1124,336,395],[1012,1124,336,395],[669,705,614,648],[669,705,614,648],
  [669,705,614,648],[502,556,0,0],[502,556,0,0],[393,430,0,0],[393,430,0,0],
  [1309,1375,887,955],[1309,1375,887,955],[1378,1408,947,983],[1378,1408,947,983],
  [823,850,714,742],[823,850,714,742],[546,555,537,540],[546,555,537,540],
  null,null,null,null,null,[282,282,282,282],
  [1009,1109,483,516],[810,837,483,516],[913,954,438,508],[724,768,283,327],
  [524,624,561,607],[720,777,299,369],[446,530,616,547],[479,504,0,0],
  [798,776,299,369],[798,776,336,395],
];
const lamAlefForms: Readonly<Record<number, readonly number[]>> = {
  0x0622: [712,680,0,0], 0x0623: [632,650,0,0],
  0x0625: [613,650,0,0], 0x0627: [613,650,0,0],
};

export function labelUnits(value: unknown): number {
  let width = 0;
  let pending: readonly number[] | undefined;
  let previousCode = 0;
  let joinedBefore = false;
  for (const character of String(value)) {
    const code = character.codePointAt(0)!;
    const form = arabicForms[code - 0x0621] ?? undefined;
    if (pending && mark.test(character)) continue;
    if (pending && previousCode === 0x0644 && lamAlefForms[code]) {
      pending = lamAlefForms[code];
      previousCode = code;
      continue;
    }
    const joinedAfter = Boolean(pending?.[2] && form?.[1]);
    if (pending) width += pending[(joinedBefore ? 1 : 0) + (joinedAfter ? 2 : 0)] / 1000;
    pending = form;
    previousCode = code;
    joinedBefore = joinedAfter;
    if (form) continue;
    width += code >= 32 && code <= 126
      ? labelAdvances[code - 32] / 1000
      : code === 0x00a0 ? labelAdvances[0]/1000
        : code === 0x2002 ? .5
          : code === 0x2060 || code === 0x200b ? 0 : advance(character);
  }
  if (pending) width += pending[joinedBefore ? 1 : 0] / 1000;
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
