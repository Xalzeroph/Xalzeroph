import { esc, num, msg } from '../svg/primitives.mjs';
import { labelUnits } from '../typography/measure.ts';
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
const disclosureFrame = (name, open = false, mark = '', strong = true, count = null) => [
  '<details' + (open ? ' open' : '') + '>\n<summary>' +
    (strong ? '<b>' + mark + esc(name) + '</b>' : mark + esc(name)) +
    (count == null ? '' : ' <sub>· ' + esc(num(count)) + '</sub>') + '</summary>\n\n',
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
// A repository or path is an identifier, not a single unbreakable word.
const identifierIcons = new Set(['repo', 'repo-forked', 'file-directory', 'package', 'database']);
// The word joiner keeps the pictogram attached to its first text unit.
const iconLabel = (art, label) => art + '&#8288;&nbsp;&#8288;' + label;
const semanticItem = (icon, label, href = '', title = '') => {
  const name = esc(label);
  const content = identifierIcons.has(icon) ? name.replace(/([/_-])/g, '$1<wbr>') : name;
  return semanticLink(iconLabel(nativeIcon(icon),content), href, title);
};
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
// Primer adds 20px of padding opposite the float. Anchor full-width art
// on the right so its leading padding cannot extend the scrollable width.
const fullWidthArt = (key, height) => nativeArt(key, '', '100%', height, 'right');
const recordEdge = domain => fullWidthArt('editorial-rule-' + domain, PROFILE_NATIVE_LAYOUT.recordEdgeHeight);
const editorialMark = (domain, role = 'branch') => nativeArt(
  'editorial-mark-' + domain + (role === 'branch' ? '' : '-' + role), '',
  PROFILE_NATIVE_LAYOUT.iconSize, PROFILE_NATIVE_LAYOUT.iconSize) + '&#8288;&nbsp;&#8288;';
const editorialHeading = (level, label, { count = null, href = '' } = {}) =>
  '<h' +
  level +
  ' align="left">' +
  (href ? anchor(label, href) : esc(label)) +
  (count == null ? '' : inlineCount(count)) +
  '</h' +
  level +
  '>';
// Prose uses the browser's native min/max-content table algorithm. Compact
// semantic columns receive measured preferred widths, never fixed ratios.
function inlineWidth(part) {
  const { bodySize } = PROFILE_NATIVE_LAYOUT;
  const clean = part.replace(/<picture\b[\s\S]*?<\/picture>/g, '');
  const value = clean.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '\u00a0')
    .replace(/&#8194;/g,'\u2002').replace(/&#8288;/g,'')
    .replace(/&(?:amp|lt|gt|quot|#39);/g, 'x');
  const artWidth = [...part.matchAll(/<img\b[^>]*\bwidth="(\d+(?:\.\d+)?)"/g)]
    .reduce((sum, m) => sum + Number(m[1]), 0);
  return labelUnits(value)*bodySize + artWidth;
}
// Preserve semantic groups, packing complete groups into the reference reading
// width whenever possible. Browser wrapping still handles smaller viewports.
function inlineRows(groups, capacity) {
  const rows = [];
  let row = '', width = 0;
  const gap = labelUnits(' \u2002 ')*PROFILE_NATIVE_LAYOUT.bodySize;
  const push = (content, extent) => {
    if (row && width+gap+extent > capacity) {rows.push(row); row=''; width=0;}
    row = row ? inlineFields([row,content]) : content;
    width += extent + (width ? gap : 0);
  };
  for (const group of groups) {
    const parts = [...new Set(group.filter(Boolean))];
    if (!parts.length) continue;
    const content = inlineFields(parts), extent = inlineWidth(content);
    if (extent <= capacity) push(content, extent);
    else for (const part of parts) push(part, inlineWidth(part));
  }
  if (row) rows.push(row);
  return rows.join('<br>');
}
function measuredColumn(column, groups, index, domain) {
  if (!column.compact) return column.width;
  const { bodySize, iconSize, resourceTitleGap } = PROFILE_NATIVE_LAYOUT;
  let width = labelUnits(column.label) * bodySize + (index === 0 && domain ? iconSize + resourceTitleGap : 0);
  for (const group of groups) for (const row of group.rows) {
    for (const part of String(row[index] ?? '').split(/<br\s*\/?>/i)) {
      width = Math.max(width, inlineWidth(part));
    }
  }
  return String(Math.ceil(width));
}
function nativeTable(columns, groups, { header = true, id, domain = '' } = {}) {
  const populated = groups.filter(g => g.rows.length);
  if (!populated.length) return '';
  const align = (c) => c.align || 'left';
  const widths = columns.map((c, i) => measuredColumn(c, groups, i, domain));
  // Primer shades even rows. The empty row has no cells or padding.
  // Shade the header of a record table or the sole cell of a resource.
  const muted = '<tr aria-hidden="true"></tr>';
  const head = header
    ? '<thead>' + muted + '<tr>' +
      columns
        .map(
          (c, i) =>
            '<th scope="col" align="' +
            align(c) +
            '"' +
            (widths[i] ? ' width="' + widths[i] + '"' : '') +
            '>' +
            (domain ? recordEdge(domain) : '') +
            (domain && c === columns[0] ? editorialMark(domain) : '') + esc(c.label) +
            '</th>',
        )
        .join('') +
      '</tr></thead>'
    : '';
  const bodies = populated
    .map(
      (g, index) =>
        '<tbody>\n' +
        (!header && !g.heading ? muted : '') +
        (g.heading
          ? '<tr><th scope="rowgroup" align="left" colspan="' +
            columns.length +
            '">' +
            nativeIcon(g.icon || 'file') +
            '&nbsp;' +
            g.heading +
            (index === 0 ? fullWidthArt('resource-width', 1) : '') +
            '</th></tr>\n'
          : '') +
        g.rows
          .map(
            (row, rowIndex) =>
              '<tr>' +
              columns
                .map(
                  (c, i) =>
                    '<td align="' +
                    align(c) +
                    '"' +
                    (c.valign && c.valign !== 'middle' ? ' valign="' + c.valign + '"' : '') +
                    (!header && widths[i] ? ' width="' + widths[i] + '"' : '') +
                    '>' +
                    (row[i] ?? '') +
                    (header && domain && index === populated.length - 1 && rowIndex === g.rows.length - 1
                      ? recordEdge(domain) : '') +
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
  if (kind === 'reception') return [[main, context ? '<sub>'+context+'</sub>' : ''].filter(Boolean).join('<br>')];
  return [main, context];
}
function recordTable(groups, l, kind = 'generic', domain = '') {
  const t = (key) => msg(l, key),
    column = (key, { compact = false, align = 'left', valign } = {}) => ({
      label: t(key), compact, align, valign,
    });
  const layouts = {
    pr: {
      domain: 'relations',
      columns: [
        column("text.pull-request", { valign: 'top' }),
        column("text.date", { compact: true, align: 'right' }),
      ],
    },
    release: {
      domain: 'systems',
      columns: [
        column("text.release.5f645155", { valign: 'top' }),
        column("text.published", { compact: true, align: 'right' }),
      ],
    },
    workflow: {
      domain: 'health',
      columns: [
        column("text.repository-latest-run", { valign: 'top' }),
        column("text.run-results"),
      ],
    },
    timeline: {
      domain: 'evolution',
      columns: [
        column("text.date", { compact: true }),
        column("text.event", { valign: 'top' }),
      ],
    },
    reception: {
      domain: 'impact',
      columns: [column("text.work-recorded-metrics", {valign:'top'})],
    },
    generic: {
      domain: 'relations',
      columns: [
        column("text.record", { valign: 'top' }),
        column("text.details"),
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
  iconLabel,
  inlineFields,
  inlineRows,
  sourceTreeUrl,
  sourceFileUrl,
  nativeArt,
  fullWidthArt,
  responsiveArt,
  nativeIcon,
  record,
  disclosureFrame,
  groupBoundary,
  statusBadge,
  editorialMark,
  editorialHeading,
  nativeTable,
  recordTable,
  recordList,
};
