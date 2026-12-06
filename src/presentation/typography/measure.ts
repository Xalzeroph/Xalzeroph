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
export function split(s: unknown, max: number): string[] {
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
  for (const token of tokens) {
    let next = accumulate(token, width);
    if (cur && next > max) {
      flush();
      next = accumulate(token);
    }
    if (accumulate(token) > max) {
      for (const ch of token) {
        const step = advance(ch);
        if (cur && width + step > max) flush();
        cur += ch;
        width += step;
      }
    } else {
      cur += token;
      width = next;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}
