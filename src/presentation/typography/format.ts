const entities: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
export const num = (value: unknown): string => Number(value ?? 0).toLocaleString('en-US');
export const date = (value: unknown): string => String(value ?? '').slice(0, 10);
export const T = <T>(locale: string, english: T, chinese: T): T =>
  locale === 'zh' ? chinese : english;
