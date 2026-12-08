import { esc, num, T } from '../svg/primitives.mjs';
import { nativeIconKey } from '../icons/semantics.mjs';
import { atelierUrl, pictureSources, variantName } from '../layout/variants.mjs';
import { PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';
function picture(stem, alt, href = '', { inline = false, width = '100%' } = {}) {
  const name = (viewport, theme) => variantName(stem, viewport, theme);
  const p =
    '<picture>\n' + pictureSources(name, true, '  ') + '\n  <img src="' +
    atelierUrl(name('desktop', 'light')) + '" width="' + esc(width) +
    '" alt="' + esc(alt) + '">\n</picture>';
  const body = href ? '<a href="' + esc(href) + '">' + p + '</a>' : p;
  return inline
    ? body.replace(/\n\s*/g, '').replace('<img ', '<img align="top" ')
    : '<p align="center">\n' +
        (href ? '<a href="' + esc(href) + '">\n' + p + '\n</a>' : p) +
        '\n</p>';
}
const centered = (body) => '<p align="center">' + body + '</p>';
function railMarkup(items, render) {
  return items.length ? centered(items.map(render).join(' &#8194; ')) : '';
}
const disclosureFrame = (name, open = false, mark = '') => [
  '<details' + (open ? ' open' : '') + '>\n<summary>' + mark + '<b>' + esc(name) + '</b></summary>\n\n',
  '\n\n</details>',
];
const details = (name, body, { open = false } = {}) =>
  body ? disclosureFrame(name, open).join(body) : '';
// Native links stay on their actual semantic objects. Aggregate artwork never acts as a fake multi-link surface.
const semanticLink = (content, href, title = '') =>
  href
    ? '<a href="' + esc(href) + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + content + '</a>'
    : content;
const anchor = (label, href) => semanticLink(esc(label), href);
const inlineFields = (items) => items.filter(Boolean).join(' &#8194; ');
const sourceTreeUrl = (r) => r.url + '/tree/' + encodeURIComponent(r.defaultBranch);
const sourceFileUrl = (r, file) =>
  r.url +
  '/blob/' +
  encodeURIComponent(r.defaultBranch) +
  '/' +
  file.split('/').map(encodeURIComponent).join('/');
const nativeArt = (key, alt, width, height, align = 'absmiddle') => {
  const name = (_, theme) => key + '-' + theme + '.svg';
  return '<picture>' + pictureSources(name, false) + '<img src="' +
    atelierUrl(name('desktop', 'light')) + '"' +
    (width == null ? '' : ' width="' + width + '"') +
    (height ? ' height="' + height + '"' : '') +
    ' align="' + align + '" alt="' + esc(alt) + '"></picture>';
};
const responsiveArt = (key, alt, align = 'absmiddle') => {
  const name = (viewport, theme) => variantName(key, viewport, theme);
  return '<picture>' + pictureSources(name) + '<img src="' +
    atelierUrl(name('desktop', 'light')) + '" align="' + align +
    '" alt="' + esc(alt) + '"></picture>';
};
const nativeIcon = (name, size = PROFILE_NATIVE_LAYOUT.iconSize) =>
  nativeArt(nativeIconKey(name), '', size, size);
const semanticItem = (icon, label, href = '', title = '') =>
  semanticLink(nativeIcon(icon) + '&nbsp;' + esc(label), href, title);
const record = (title, href, meta = [], description = '', related = [], icon = 'file') => ({
  title,
  href,
  meta: meta.filter((v) => v != null && v !== ''),
  description,
  related,
  icon,
});
// Native boundaries express actual grouping. Chapter artwork already supplies the
// artistic hierarchy; no independent ornaments compete with the information.
const groupBoundary = Object.freeze(['<blockquote>\n', '\n</blockquote>']);
const statusBadge = (label) => (label ? '<code>' + esc(label) + '</code>' : '');
const inlineCount = (count) => ' · ' + esc(num(count));
// GitHub sizes native tables intrinsically. An invisible width anchor keeps
// independent cards aligned without drawing a divider between their contents.
const surfaceWidth = (align = 'absmiddle', domain = '') => nativeArt(domain ? 'editorial-rule-' + domain : 'resource-width', '', '100%', 1, align);
const editorialMark = (domain) => nativeArt('editorial-mark-' + domain, '', PROFILE_NATIVE_LAYOUT.iconSize, PROFILE_NATIVE_LAYOUT.iconSize) + '&nbsp;';
const editorialHeading = (level, label, { count = null, href = '' } = {}) =>
  '<h' +
  level +
  ' align="left">' +
  (href ? anchor(label, href) : esc(label)) +
  (count == null ? '' : inlineCount(count)) +
  '</h' +
  level +
  '>';
function nativeTable(columns, groups, { header = true, id, domain = '' } = {}) {
  if (!groups.some((g) => g.rows.length)) return '';
  const align = (c) => c.align || 'left';
  const head = header
    ? '<thead><tr>' +
      columns
        .map(
          (c) =>
            '<th scope="col" align="' +
            align(c) +
            '"' +
            (c.width ? ' width="' + c.width + '"' : '') +
            '>' +
            (domain && c === columns[0] ? editorialMark(domain) : '') + esc(c.label) +
            '</th>',
        )
        .join('') +
      '</tr></thead>'
    : '';
  const bodies = groups
    .filter((g) => g.rows.length)
    .map(
      (g, index) =>
        '<tbody>\n' +
        (g.heading
          ? '<tr><th scope="rowgroup" align="left" colspan="' +
            columns.length +
            '">' +
            nativeIcon(g.icon || 'file') +
            '&nbsp;' +
            g.heading +
            (index === 0 ? surfaceWidth('right', domain) : '') +
            '</th></tr>\n'
          : '') +
        g.rows
          .map(
            (row) =>
              '<tr>' +
              columns
                .map(
                  (c, i) =>
                    '<td align="' +
                    align(c) +
                    '" valign="' +
                    (c.valign || 'middle') +
                    '"' +
                    (!header && c.width ? ' width="' + c.width + '"' : '') +
                    '>' +
                    (row[i] ?? '') +
                    '</td>',
                )
                .join('') +
              '</tr>',
          )
          .join('\n') +
        '\n</tbody>',
    )
    .join('\n');
  return (
    '<table align="center" width="100%"' +
    (id ? ' id="' + esc(id) + '"' : '') +
    '>' +
    head +
    '\n' +
    bodies +
    '</table>'
  );
}
function recordCells(v, kind) {
  // A timeline already names each event type. Keep the record link and
  // textual classification together instead of repeating the type as artwork.
  const title = '<strong>' + semanticItem(v.icon, v.title, v.href) + '</strong>';
  const related = v.related.map(
    (r) => anchor(r.title, r.href) + (r.meta?.length ? ' · ' + r.meta.map(esc).join(' · ') : ''),
  );
  const main = [title, v.description ? esc(v.description) : '', ...related]
    .filter(Boolean)
    .join('<br>\n');
  const context = v.meta.map(esc).join(' · ');
  const status = v.status ? '<sub>' + esc(v.status.label) + '</sub>' : '';
  const when = v.when ? '<sub>' + esc(v.when) + '</sub>' : '';
  if (kind === 'pr' || kind === 'release')
    return [[main, inlineFields([context, status])].filter(Boolean).join('<br>'), when];
  if (kind === 'workflow')
    return [[main, inlineFields([status, when])].filter(Boolean).join('<br>'),
      [v.bar, context].filter(Boolean).join('<br>')];
  if (kind === 'timeline') return [when, [main, context ? '<sub>' + context + '</sub>' : ''].filter(Boolean).join('<br>')];
  return [main, context];
}
function recordTable(groups, l, kind = 'generic', domain = '') {
  const t = (en, zh) => T(l, en, zh),
    column = (en, zh, width, align = 'left', valign = 'middle') => ({
      label: t(en, zh),
      width,
      align,
      valign,
    });
  const layouts = {
    pr: {
      domain: 'relations',
      columns: [
        column('Pull request', '合并请求', '78%', 'left', 'top'),
        column('Date', '日期', '22%', 'right'),
      ],
    },
    release: {
      domain: 'systems',
      columns: [
        column('Release', '版本', '78%', 'left', 'top'),
        column('Published', '发布日期', '22%', 'right'),
      ],
    },
    workflow: {
      domain: 'health',
      columns: [
        column('Repository / latest run', '仓库／最近运行', '58%', 'left', 'top'),
        column('Run results', '运行结果', '42%'),
      ],
    },
    timeline: {
      domain: 'evolution',
      columns: [
        column('Date', '日期', '22%'),
        column('Event', '事件', '78%', 'left', 'top'),
      ],
    },
    generic: {
      domain: 'relations',
      columns: [
        column('Record', '记录', '60%', 'left', 'top'),
        column('Details', '详细信息', '40%'),
      ],
    },
  };
  const layout = layouts[kind];
  return nativeTable(
    layout.columns,
    groups.map((g) => ({
      heading: esc(g.heading || ''),
      icon: g.icon,
      rows: g.rows.map((v) => recordCells(v, kind)),
    })),
    { domain: domain || layout.domain },
  );
}
const recordList = (rows, l, heading = '', icon = 'file', kind = 'generic', domain = '') =>
  recordTable([{ heading, icon, rows }], l, kind, domain);

export {
  picture,
  centered,
  railMarkup,
  details,
  anchor,
  semanticLink,
  semanticItem,
  inlineFields,
  sourceTreeUrl,
  sourceFileUrl,
  nativeArt,
  responsiveArt,
  nativeIcon,
  record,
  disclosureFrame,
  groupBoundary,
  statusBadge,
  surfaceWidth,
  editorialMark,
  editorialHeading,
  nativeTable,
  recordTable,
  recordList,
};
