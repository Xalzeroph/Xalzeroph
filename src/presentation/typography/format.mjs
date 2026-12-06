const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const num = (n) => Number(n ?? 0).toLocaleString('en-US');
const date = (s) => String(s ?? '').slice(0, 10);
const T = (l, en, zh) => (l === 'zh' ? zh : en);
export { esc, num, date, T };
