import { hash } from '../../core/hash.ts';
import { eventIcon, resourceIcon, iconTone } from '../icons/semantics.mjs';
import { octicon } from '../icons/render.mjs';
import { HUB_TYPES } from '../hub-model.mjs';
import { PROFILE_RESOURCE_DENSITY, PROFILE_NATIVE_LAYOUT } from '../visual-policy.mjs';
import {
  T,
  num,
  date,
  fmt,
  esc,
  svg,
  text,
  rect,
  dot,
  fitText,
  split,
  units,
  domainTheme,
  nativePalette,
} from '../svg/primitives.mjs';
import {
  picture,
  centered,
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
  groupFrame,
  surfaceWidth,
  editorialHeading,
  nativeTable,
  recordTable,
  recordList,
} from '../readme/markup.mjs';
import { grouped, detailStem, detailLabel, workTypes, repositoryTypes, pinnedRepositoryLabel } from '../model.mjs';
export function createNativeRenderer(model) {
  const {
      D,
      I,
      R,
      P,
      graph,
      prs,
      uniqueEvents,
      detailPages,
      repoByName,
      releasesByKey,
      achievementBySlug,
      worksByKind,
      latestReleaseByRepo,
      contributorByRepo,
      now,
      resourceLanguages,
      healthRows,
      contributorRows,
    } = model;
  const barAssets = new Map();
  function dataBar(domain, segments, alt) {
    const key =
      'data-bar-' +
      hash(JSON.stringify([domain, segments, alt]))
        .slice(0, 16);
    barAssets.set(key, { domain, segments, alt });
    return nativeArt(key, alt, PROFILE_NATIVE_LAYOUT.barWidth, PROFILE_NATIVE_LAYOUT.lineBox);
  }
  function dataBarArt(v, theme) {
    const p = nativePalette[theme],
      t = domainTheme(theme, v.domain),
      w = PROFILE_NATIVE_LAYOUT.barWidth,
      h = PROFILE_NATIVE_LAYOUT.lineBox,
      inner = w - 2,
      y = 5,
      bh = h - 10;
    let x = 1,
      b = rect(1, y, inner, bh, t.line, 0.14, bh / 2);
    for (const segment of v.segments) {
      const sw = inner * Math.max(0, Math.min(1, segment.fraction));
      if (sw > 0) {
        b += rect(x, y, sw, bh, p[segment.tone] || t.accent, 0.88, Math.min(2, sw / 2));
        x += sw;
      }
    }
    return svg(w, h, v.alt, b);
  }
  function prRecord(v, l) {
    const state = v.mergedAt || v.state === 'MERGED' ? 'MERGED' : v.state;
    const info =
      state === 'MERGED'
        ? ['git-merge', 'Merged', '已合并']
        : state === 'OPEN'
          ? ['git-pull-request', 'Open', '待处理']
          : state === 'CLOSED'
            ? ['git-pull-request-closed', 'Closed', '已关闭']
            : ['clock', state || 'Unknown', '未知'];
    return {
      ...record(v.title, v.url, [v.repository + ' #' + v.number], '', [], info[0]),
      when: date(v.mergedAt || v.occurredAt),
      status: { label: T(l, info[1], info[2]), tone: iconTone[info[0]] || 'muted' },
    };
  }
  function workflowRecord(v, l) {
    const state = v.latestConclusion || v.latestStatus || 'unknown';
    const info =
      state === 'success'
        ? ['check-circle-fill', 'Success', '成功']
        : ['failure', 'timed_out', 'action_required', 'startup_failure'].includes(state)
          ? [
              'x-circle-fill',
              state === 'failure' ? 'Failure' : state,
              state === 'failure' ? '失败' : state,
            ]
          : ['clock', state, state];
    const total = v.completed || 0,
      other = Math.max(0, total - v.successes - v.failures),
      summary =
        num(v.successes) +
        '/' +
        num(total) +
        ' ' +
        T(l, 'successful', '成功') +
        ' · ' +
        num(v.failures) +
        ' ' +
        T(l, 'failed', '失败') +
        (other ? ' · ' + num(other) + ' ' + T(l, 'other', '其他') : '');
    return {
      ...record(v.repository, v.latestUrl, [summary], '', [], info[0]),
      when: date(v.latestAt),
      status: { label: T(l, info[1], info[2]), tone: iconTone[info[0]] || 'muted' },
      bar: total
        ? dataBar(
            'health',
            [
              { fraction: v.successes / total, tone: 'success' },
              { fraction: v.failures / total, tone: 'danger' },
              { fraction: other / total, tone: 'muted' },
            ],
            summary,
          )
        : '',
    };
  }
  function eventRecord(v, l) {
    const r = repoByName.get(v.repository),
      t = (a, b) => T(l, a, b),
      when =
        date(v.occurredAt) + (v.dateKind === 'observed' ? ' · ' + t('Observed', '观测日期') : '');
    switch (v.type) {
      case 'ExternalPRMerged': {
        const key = v.pullRequest || v.key,
          match = key.match(/^([^/#]+\/[^/#]+)#(\d+)$/);
        return record(key, match ? 'https://github.com/' + match[1] + '/pull/' + match[2] : '', [
          when,
          t('Merged PR', '已合并 PR'),
        ]);
      }
      case 'ReleasePublished': {
        const rel = releasesByKey.get(v.release || v.key);
        return record(rel?.name || v.key, rel?.url, [when, t('Release', '版本发布')]);
      }
      case 'RepositoryCreated':
        return record(v.repository || v.key, r?.url, [when, t('Repository created', '创建仓库')]);
      case 'StarMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t('stars', '星标'),
          r?.url ? r.url + '/stargazers' : '',
          [when, t('Star milestone', '星标里程碑')],
        );
      case 'ForkMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t('forks', '派生'),
          r?.url ? r.url + '/forks' : '',
          [when, t('Fork milestone', '派生里程碑')],
        );
      case 'SubscriberMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t('watchers', '订阅'),
          r?.url ? r.url + '/watchers' : '',
          [when, t('Subscription milestone', '订阅里程碑')],
        );
      case 'AchievementUnlocked': {
        const a = achievementBySlug.get(v.achievement || v.key);
        return record(a?.name || v.key, a?.url, [when, t('Achievement', '成就')]);
      }
      case 'TopicEntered':
        return record(v.topic || v.key, '', [when, t('New research topic', '新增研究主题')]);
      default:
        return record(v.key, '', [when, v.type]);
    }
  }
  function detailPanel(id, l) {
    if (id === 'prs')
      return prs.length
        ? details(
            detailLabel(l, id),
            recordTable(
              grouped(prs, (v) => v.repository).map(([repo, items]) => ({
                heading: repo + ' · ' + num(items.length),
                icon: 'git-pull-request',
                rows: items.map((v) => prRecord(v, l)),
              })),
              l,
              'pr',
            ),
          )
        : '';
    if (id === 'events')
      return uniqueEvents.length ? details(detailLabel(l, id), eventTimeline(l)) : '';
    const pages = detailPages(id);
    if (!pages.length) return '';
    const body = pages
      .map((rows, i) => {
        if (id === 'knowledge')
          return picture(
            detailStem(id, l, i),
            detailLabel(l, id) + ' ' + (i + 1) + ' / ' + pages.length,
          );
        const { r, manifests } = rows[0];
        const files = manifests.length
          ? '<p><strong>' +
            nativeIcon('package') +
            ' &nbsp;' +
            anchor(T(l, 'Dependency files', '依赖文件'), sourceTreeUrl(r)) +
            '</strong></p><ul>' +
            manifests
              .map(
                (v) =>
                  '<li>' +
                  anchor(v.path, sourceFileUrl(r, v.path)) +
                  ' · ' +
                  [v.ecosystem, v.package, num(v.size) + ' B']
                    .filter(Boolean)
                    .map(esc)
                    .join(' · ') +
                  '</li>',
              )
              .join('') +
            '</ul>'
          : '';
        return (
          picture(
            detailStem(id, l, i),
            r.name + ' · ' + T(l, 'Dependencies', '项目依赖'),
            sourceTreeUrl(r),
          ) + (files ? '\n\n' + files : '')
        );
      })
      .join('\n\n');
    return details(detailLabel(l, id), body);
  }
  function releasePanel(l) {
    return D.releases.length
      ? details(
          T(l, 'Release history', '版本发布历史') + ' · ' + num(D.releases.length),
          recordTable(
            grouped(
              D.releases
                .slice()
                .sort((a, b) => String(b.published_at).localeCompare(String(a.published_at))),
              (v) => v.repo,
            ).map(([repo, rows]) => ({
              heading: repo,
              icon: 'tag',
              rows: rows.map((v) => ({
                ...record(v.name || v.tag, v.url, v.name && v.name !== v.tag ? [v.tag] : [], '', [], 'tag'),
                when: date(v.published_at),
                status: {
                  label: v.prerelease ? T(l, 'Pre-release', '预发布') : T(l, 'Release', '正式发布'),
                  tone: v.prerelease ? 'pending' : 'success',
                },
              })),
            })),
            l,
            'release',
          ),
        )
      : '';
  }
  function eventTimeline(l) {
    return recordTable(
      grouped(uniqueEvents, (v) => date(v.occurredAt).slice(0, 7)).map(([month, rows]) => ({
        heading: month,
        icon: 'clock',
        rows: rows.map((v) => {
          const r = eventRecord(v, l);
          return { ...r, when: r.meta[0], meta: r.meta.slice(1), icon: eventIcon(v.type) };
        }),
      })),
      l,
      'timeline',
    );
  }
  function sourcePartitionGroup(r, tree, l) {
    const t = (a, b) => T(l, a, b);
    const rows = tree.groups.map((v) => {
      const name = v.path === '.' ? t('Root files', '根目录文件') : v.path,
        href =
          v.path === '.'
            ? sourceTreeUrl(r)
            : sourceTreeUrl(r) + '/' + v.path.split('/').map(encodeURIComponent).join('/');
      const fraction = tree.files ? v.files / tree.files : 0,
        percent = (100 * fraction).toFixed(1) + '%';
      return [
        semanticItem(v.path === '.' ? 'file' : 'file-directory', name, href),
        num(v.files),
        num(v.bytes),
        percent,
      ];
    });
    rows.push([
      '<strong>' + t('Total', '合计') + '</strong>',
      '<strong>' + num(tree.files) + '</strong>',
      '<strong>' + num(tree.bytes) + '</strong>',
      tree.files ? '100%' : '0%',
    ]);
    return {
      heading: anchor(r.name, sourceTreeUrl(r)) + ' · ' + esc(r.defaultBranch),
      icon: 'file-directory',
      rows,
    };
  }
  function structuralDetails(l) {
    const t = (en, zh) => T(l, en, zh),
      groups = R.filter((r) => graph.get(r.name)?.sourceTree).map((r) =>
        sourcePartitionGroup(r, graph.get(r.name).sourceTree, l),
      );
    return groups.length
      ? details(
          t('Repository files and sizes', '仓库文件与大小'),
          nativeTable(
            [
              { label: t('Repository / path', '仓库／路径'), width: '50%', valign: 'top' },
              { label: t('Files', '文件数'), width: '13%', align: 'right' },
              { label: t('Bytes', '字节数'), width: '22%', align: 'right' },
              { label: t('File share', '文件占比'), width: '15%', align: 'right' },
            ],
            groups,
          ),
        )
      : '';
  }
  const relatedWorkLinks = (v, l) => {
    const t = (a, b) => T(l, a, b),
      links = [];
    if (v.upstream) {
      links.push({
        icon: 'repo-forked',
        role: 'upstream',
        label: t('Forked from', '派生自'),
        title: v.upstream.name,
        url: v.upstream.url,
      });
      const c = contributorByRepo.get(v.upstream.name.toLowerCase());
      if (c?.lastPullRequestUrl)
        links.push({
          icon: 'git-merge',
          label: t('Latest merged PR', '最近合并的 PR'),
          title: '#' + c.lastPullRequestNumber + ' · ' + c.lastPullRequestTitle,
          url: c.lastPullRequestUrl,
        });
    }
    if (v.kind === 'project') {
      const release = latestReleaseByRepo.get(v.title);
      if (release)
        links.push({
          icon: 'tag',
          role: 'metric',
          label: t('Latest release', '最新版本'),
          title: release.tag,
          url: release.url,
          meta: date(release.published_at),
        });
      if (v.homepage && v.homepage !== v.url) {
        const target = URL.canParse(v.homepage) ? new URL(v.homepage) : null;
        const route = target?.pathname.split('/').filter(Boolean) ?? [];
        const hub = target?.hostname === 'huggingface.co';
        const label = hub && route[0] === 'datasets'
          ? t('Dataset', '数据集')
          : hub && route[0] === 'spaces'
            ? t('Space', '交互空间')
            : route.includes('docs') || target?.hostname.startsWith('docs.') || route.includes('documentation')
              ? t('Docs', '文档')
              : hub && route.length === 2
                ? t('Model', '模型')
                : t('Website', '网站');
        links.push({ icon: 'link-external', role: 'metric', label, title: label, url: v.homepage });
      }
    }
    return links;
  };
  function publicationIntro(l) {
    const count = P.works.items.filter((v) => v.kind === 'publication').length,
      source = D.publicationSource || { status: 'unknown', url: I.orcid?.url };
    if (count && source.status === 'available') return '';
    if (!source.url) return '';
    const msg =
      source.status === 'unavailable' || source.status === 'partial'
        ? T(
            l,
            'Some publication records could not be updated. Earlier records are shown.',
            '部分论文记录未能更新，当前显示上次记录。',
          )
        : source.status === 'available'
          ? T(
              l,
              'No publications listed in ORCID or Crossref yet.',
              'ORCID 与 Crossref 暂无论文记录。',
            )
          : T(l, 'Publications are synced from public records.', '论文列表同步自公开学术记录。');
    const label = T(l, 'View ORCID record', '查看 ORCID 记录');
    return (
      (count ? '' : editorialHeading(3, T(l, 'Publications', '论文')) + '\n\n') +
      groupFrame('<p align="left">' + esc(msg) + ' · ' + anchor(label, source.url) + '</p>')
    );
  }
  // Compact native resource entries: each record owns all its links and metadata.
  // No linked image, detached action rail, fixed card height or layout table.
  const languageKey = (language) =>
    'language-dot-' + hash(language).slice(0, 16);
  const resourceMetadataItem = (art, label, href = '', title = '') =>
    semanticLink(art + '&nbsp;' + esc(label), href, title);
  const isRepo = (v) => v.kind === 'project' || v.kind === 'contribution';
  const isHubWork = (v) => ['model', 'dataset', 'space'].includes(v.kind);
  // Resource headings share a single optical coordinate system. GitHub's native
  // heading wrapper imposes 24px/16px margins; linked inline artwork avoids those
  // margins while keeping the original destination and accessible resource name.
  const resourceTitles = new Map();
  const resourceTextBlocks = new Map();
  const resourceActionLabels = new Map();
  function resourceTitleArt(v, theme, mobile) {
    const p = nativePalette[theme],
      {
        resourceTitleIconSize: icon,
        resourceTitleSize: size,
        resourceTitleLead: lead,
        resourceTitleGap: gap,
        resourceTitleBadgeSize: badgeSize,
        resourceTitleWidth: widths,
      } = PROFILE_NATIVE_LAYOUT;
    const max = mobile ? widths.mobile : widths.desktop,
      x = icon + gap,
      available = max - x;
    const lines = split(v.label, available / size),
      lineWidth = (line) => Math.ceil(units(line) * size),
      badgeWidth = v.state ? Math.ceil(units(v.state) * badgeSize) + 2 * gap : 0;
    const last = lines.at(-1) || '',
      lastWidth = lineWidth(last),
      inlineBadge = badgeWidth > 0 && lastWidth + gap + badgeWidth <= available;
    const extraBadge = badgeWidth > 0 && !inlineBadge,
      rows = lines.length + (extraBadge ? 1 : 0),
      height = Math.ceil(rows * lead);
    const contentWidth = Math.max(
      ...lines.map(lineWidth),
      inlineBadge ? lastWidth + gap + badgeWidth : 0,
      extraBadge ? badgeWidth : 0,
    );
    const width = Math.min(max, Math.ceil(x + contentWidth + gap));
    const baseline = lead * 0.74,
      center = baseline - size * 0.35;
    let body = octicon(v.glyph, 0, center - icon / 2, icon, p[iconTone[v.glyph] || 'muted']);
    body += lines
      .map((line, i) =>
        fitText(x, baseline + i * lead, line, size, p.link, width - x, { weight: 600 }),
      )
      .join('');
    if (badgeWidth) {
      const bx = x + (inlineBadge ? lastWidth + gap : 0),
        by = (inlineBadge ? lines.length - 1 : lines.length) * lead,
        cy = by + center,
        bh = badgeSize + 4;
      body +=
        '<rect x="' +
        fmt(bx + 0.5) +
        '" y="' +
        fmt(cy - bh / 2 + 0.5) +
        '" width="' +
        fmt(badgeWidth - 1) +
        '" height="' +
        fmt(bh - 1) +
        '" rx="' +
        fmt(bh / 2) +
        '" fill="none" stroke="' +
        p.border +
        '"/>' +
        text(bx + badgeWidth / 2, cy + badgeSize * 0.35, v.state, badgeSize, p.muted, {
          weight: 500,
          anchor: 'middle',
        });
    }
    return svg(width, height, v.label + (v.state ? ' · ' + v.state : ''), body);
  }
  function resourceHeading(glyph, label, href, state) {
    const key =
      'resource-title-' +
      hash(JSON.stringify([glyph, label, state]))
        .slice(0, 16);
    resourceTitles.set(key, { glyph, label, state });
    const alt = label + (state ? ' · ' + state : '');
    const art = responsiveArt(key, alt);
    return '<div>' + semanticLink(art, href) + '</div>';
  }
  // Text runs retain semantic emphasis while sharing the resource reading grid.
  // Each viewport wraps at its own intrinsic width; links stay native anchors.
  function resourceTextBlock(rows) {
    const content = rows.filter((row) => row.runs.some((run) => run.label));
    if (!content.length) return '';
    const key = 'resource-text-' + hash(JSON.stringify(content)).slice(0, 16);
    resourceTextBlocks.set(key, content);
    const alt = content.map((row) => row.runs.map((run) => run.label).join('')).join('\n');
    return '<div>' + responsiveArt(key, alt) + '</div>';
  }

  function resourceTextArt(rows, theme, mobile) {
    const palette = nativePalette[theme];
    const max = PROFILE_NATIVE_LAYOUT.resourceTitleWidth[mobile ? 'mobile' : 'desktop'];
    let height = 0;
    let width = 0;
    let body = '';
    for (const row of rows) {
      const { size, lead } = PROFILE_NATIVE_LAYOUT[row.style];
      let label = '';
      const ranges = row.runs.map((run) => {
        const start = label.length;
        label += run.label;
        return { ...run, start, end: label.length };
      });
      let offset = 0;
      let cursor = 0;
      for (const line of split(label, max / size)) {
        const start = label.indexOf(line, offset);
        const end = start + line.length;
        let x = 0;
        while (cursor < ranges.length && ranges[cursor].end <= start) cursor++;
        for (let i = cursor; i < ranges.length && ranges[i].start < end; i++) {
          const run = ranges[i];
          const fragment = label.slice(Math.max(start, run.start), Math.min(end, run.end));
          const visible = fragment.trim();
          const leading = fragment.length - fragment.trimStart().length;
          if (visible)
            body += text(
              x + units(fragment.slice(0, leading)) * size,
              height + lead * 0.74,
              visible,
              size,
              palette[run.tone || 'ink'],
              { weight: run.weight || 400, italic: run.italic, length: units(visible) * size },
            );
          x += units(fragment) * size;
        }
        width = Math.max(width, x);
        height += lead;
        offset = end;
      }
    }
    const alt = rows.map((row) => row.runs.map((run) => run.label).join('')).join('\n');
    return svg(Math.max(1, Math.min(max, Math.ceil(width))), Math.max(1, height), alt, body);
  }

  function resourceAction(glyph, label, href = '', title = '') {
    const key = 'resource-action-' + hash(JSON.stringify([glyph, label, Boolean(href)])).slice(0, 16);
    resourceActionLabels.set(key, { glyph, label, linked: Boolean(href) });
    return semanticLink(nativeArt(key, label, null, PROFILE_NATIVE_LAYOUT.resourceAction.lead), href, title);
  }

  function resourceActionArt(v, theme) {
    const palette = nativePalette[theme];
    const { size, lead, iconSize, gap } = PROFILE_NATIVE_LAYOUT.resourceAction;
    const baseline = lead * 0.74;
    const x = iconSize + gap;
    const advance = units(v.label) * size;
    const body =
      octicon(v.glyph, 0, baseline - size * 0.35 - iconSize / 2, iconSize, palette.muted) +
      text(x, baseline, v.label, size, v.linked ? palette.link : palette.muted, { length: advance });
    return svg(Math.ceil(x + advance + 1), lead, v.label, body);
  }

  const academicTypes = {
    'conference-paper': ['Conference paper', '会议论文'],
    'proceedings-article': ['Conference paper', '会议论文'],
    'journal-article': ['Journal article', '期刊论文'],
    'preprint': ['Preprint', '预印本'],
    'posted-content': ['Preprint', '预印本'],
    'book': ['Book', '学术专著'],
    'book-chapter': ['Book chapter', '书籍章节'],
    'dissertation': ['Thesis', '学位论文'],
    'report': ['Report', '研究报告'],
    'dataset': ['Dataset', '数据集'],
    'software': ['Software', '软件'],
  };
  const academicLinks = {
    pdf: ['file', 'PDF', 'PDF'],
    doi: ['link', 'DOI', 'DOI'],
    bibtex: ['quote', 'BibTeX', 'BibTeX'],
    code: ['repo', 'Code', '代码'],
    project: ['globe', 'Project', '项目'],
    dataset: ['database', 'Dataset', '数据集'],
    supplement: ['package', 'Supplement', '补充材料'],
    related: ['link-external', 'Related work', '关联成果'],
  };
  function academicMarkup(v, l) {
    const t = (en, zh) => T(l, en, zh);
    const a = v.academic;
    const normalizeLabel = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    const authors = (a.authors || []).filter((person) => normalizeLabel(person.name));
    const authorRuns = authors.flatMap((person, i) => [
      ...(i ? [{ label: ', ', tone: 'muted' }] : []),
      { label: normalizeLabel(person.name), tone: person.self ? 'ink' : 'muted', weight: person.self ? 600 : 400 },
    ]);
    const venue = normalizeLabel(a.shortVenue || a.venue || a.publisher);
    const year = String(v.date || '').slice(0, 4);
    const type = a.type ? t(...(academicTypes[a.type] || [a.type.replace(/[-_]/g, ' '), a.type.replace(/[-_]/g, ' ')])) : '';
    const detailsLine = [
      year && !venue.includes(year) ? year : '',
      venue && ['conference-paper', 'proceedings-article', 'journal-article'].includes(a.type) ? '' : type,
      a.volume ? t('Vol. ', '卷 ') + a.volume : '',
      a.issue ? t('No. ', '期 ') + a.issue : '',
      a.pages ? t('pp. ', '页 ') + a.pages : '',
      a.articleNumber ? t('Article ', '文章编号 ') + a.articleNumber : '',
    ].filter(Boolean).map(normalizeLabel).join(' · ');
    const links = new Map();
    for (const link of a.links || []) if (link.url && link.url !== v.url) links.set(link.url, link);
    if (v.doi && !links.has('https://doi.org/' + v.doi) && v.url !== 'https://doi.org/' + v.doi)
      links.set('https://doi.org/' + v.doi, { role: 'doi', url: 'https://doi.org/' + v.doi });
    const actions = [...links.values()].map((link) => {
      const [icon, en, zh] = academicLinks[link.role] || academicLinks.related;
      return resourceAction(icon, t(en, zh), link.url);
    });
    if (a.citationCount > 0 && a.citationSource === 'crossref')
      actions.push(resourceAction('graph', num(a.citationCount) + ' ' + t('citations', '次引用'), '', t('Crossref citation count', 'Crossref 引用数')));
    const identifiers = (a.identifiers || []).filter((id) => id.type !== 'doi' && id.value);
    for (const id of identifiers) {
      if (id.url && id.url !== v.url && !links.has(id.url))
        actions.push(resourceAction('link', id.type.toUpperCase(), id.url, id.value));
      else if (!id.url) actions.push(resourceAction('tag', id.type.toUpperCase() + ': ' + id.value));
    }
    return [
      resourceHeading(resourceIcon(v), v.title, v.url),
      resourceTextBlock([
        { style: 'resourceBody', runs: authorRuns },
        { style: 'resourceBody', runs: venue ? [{ label: venue, italic: true }] : [] },
        { style: 'resourceDetail', runs: detailsLine ? [{ label: detailsLine, tone: 'muted' }] : [] },
      ]),
      v.description ? '<div>' + esc(v.description) + '</div>' : '',
      actions.length ? '<div>' + inlineFields(actions) + '</div>' : '',
      a.abstract ? details(t('Abstract', '摘要'), '<p>' + esc(a.abstract) + '</p>') : '',
      surfaceWidth('right'),
    ].filter(Boolean).join('\n');
  }
  // Keep the description directly below its heading, even when disclosed.
  function resourceMarkup(v, l, links) {
    if (v.kind === 'publication') return academicMarkup(v, l);
    const t = (en, zh) => T(l, en, zh),
      repo = isRepo(v),
      hub = isHubWork(v);
    const glyph = resourceIcon(v);
    const state = repo
      ? [
          t('Public', '公开'),
          v.archived ? t('Archived', '已归档') : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : hub
        ? T(l, ...workTypes.find((x) => x[0] === v.kind).slice(1))
        : '';
    const title = resourceHeading(glyph, v.title, v.url, state);
    const fields = [];
    if (v.language)
      fields.push(
        resourceMetadataItem(
          nativeArt(
            languageKey(v.language),
            '',
            PROFILE_NATIVE_LAYOUT.iconSize,
            PROFILE_NATIVE_LAYOUT.iconSize,
          ),
          v.language,
        ),
      );
    const metric = (icon, value, label, href = '') => {
      if (value == null) return;
      fields.push(resourceMetadataItem(nativeIcon(icon), num(value), href, label));
    };
    // Match native repository cards: the metric itself opens its source.
    if (repo) {
      metric('star', v.stars, t('Stargazers', '星标用户'), v.url ? v.url + '/stargazers' : '');
      metric('repo-forked', v.forks, t('Forks', '派生仓库'), v.url ? v.url + '/forks' : '');
    }
    if (hub) {
      if (v.downloads != null)
        fields.push(resourceMetadataItem(nativeIcon('download'), num(v.downloads) + ' ' + t('downloads', '下载')));
      if (v.likes != null)
        fields.push(resourceMetadataItem(nativeIcon('heart'), num(v.likes) + ' ' + t('likes', '点赞')));
    }
    if (v.license)
      fields.push(semanticItem('law', v.license, repo && v.license !== 'NOASSERTION' ? 'https://spdx.org/licenses/' + encodeURIComponent(v.license) + '.html' : ''));
    fields.push(...new Set((v.metadata || []).filter(Boolean).map(esc)));
    if (v.kind === 'project' && now.building?.repository === v.title)
      fields.push(semanticItem('clock', t('Last push', '最近推送') + ' ' + date(now.building.pushedAt)));
    if (v.date && !repo) fields.push(semanticItem('clock', date(v.date)));
    const upstream = links.find((x) => x.role === 'upstream');
    const sourceBlock = upstream
      ? '<div><sub>' + esc(upstream.label) + ' ' + anchor(upstream.title, upstream.url) + '</sub></div>'
      : '';
    const related = [];
    for (const x of links) {
      if (x.role === 'upstream') continue;
      if (x.role === 'metric') {
        fields.push(semanticItem(x.icon, x.title, x.url, [x.label, x.meta].filter(Boolean).join(' · ')));
      } else {
        related.push(semanticItem(x.icon, x.title, x.url, x.label) +
          ' <sub>' + esc([x.label, x.meta].filter(Boolean).join(' · ')) + '</sub>');
      }
    }
    let description = String(v.description || '')
      .replace(/\s+/g, ' ')
      .trim();
    const descLines = split(description, PROFILE_RESOURCE_DENSITY.descriptionLineUnits);
    const compact = descLines.length <= PROFILE_RESOURCE_DENSITY.descriptionVisibleLines;
    const metadata = inlineFields(fields);
    const disclosure = !compact
      ? '<details><summary>' +
        esc(descLines.slice(0, PROFILE_RESOURCE_DENSITY.descriptionVisibleLines).join(' ')) +
        '… · ' +
        t('Read more', '查看完整描述') +
        '</summary><p>' +
        esc(description) +
        '</p></details>'
      : '';
    const descriptionBlock = description
      ? compact
        ? '<div>' + esc(description) + '</div>'
        : disclosure
      : '';
    const metadataBlock = metadata ? '<div>' + metadata + '</div>' : '';
    const relatedBlock = related.length ? '<div>' + related.join('<br>\n') + '</div>' : '';
    // Float the transparent intrinsic-width anchor so it does not create a
    // trailing text line. All content remains in its original card.
    return [title, sourceBlock, descriptionBlock, metadataBlock, relatedBlock, surfaceWidth('right')]
      .filter(Boolean)
      .join('\n');
  }
  function resourceCollection(items, l, links) {
    const columns = [{ label: '', width: '100%', valign: 'top' }];
    return items
      .map((v) =>
        nativeTable(columns, [{ rows: [[resourceMarkup(v, l, links(v, l))]] }], { header: false }),
      )
      .join('\n\n');
  }
  function achievementGrid() {
    return D.achievements.length
      ? centered(inlineFields(D.achievements.map((a) => {
          const label = a.name + (a.multiplier > 1 ? ' ×' + a.multiplier : '');
          const art = '<img src="' + esc(a.imageUrl) + '" width="' + PROFILE_NATIVE_LAYOUT.achievementSize +
            '" height="' + PROFILE_NATIVE_LAYOUT.achievementSize + '" align="absmiddle" alt="">';
          return semanticLink(art + '&nbsp;' + esc(label), a.url, label);
        })))
      : '';
  }
  function workCatalog(l) {
    const t = (a, b) => T(l, a, b),
      byKind = worksByKind;
    const label = (name, count, href = '') => editorialHeading(4, name, { count, href });
    const rows = [];
    for (const kind of ['publication', 'writing']) {
      const group = byKind.get(kind) || [];
      if (group.length) {
        const type = workTypes.find((v) => v[0] === kind);
        rows.push(
          editorialHeading(3, t(type[1], type[2])),
          groupFrame(resourceCollection(group, l, relatedWorkLinks)),
        );
      }
    }
    const repos = byKind.get('project') || [];
    const catalogByUrl = new Map(repos.map((v) => [v.url, v]));
    const pins = (I.pinnedRepositories || []).map(
      (v) =>
        catalogByUrl.get(v.url) || {
          kind: 'project',
          title: v.nameWithOwner,
          url: v.url,
          description: v.description,
          repositoryClass: v.isFork ? 'forked' : 'original',
          archived: v.archived,
          language: v.language,
          license: v.license,
          stars: v.stars,
          forks: v.forks,
        },
    );
    // Pins are a featured view of the catalog, not a repository class.
    const repositoriesByClass = new Map(grouped(repos, (v) => v.repositoryClass));
    if (repos.length || pins.length) {
      rows.push(editorialHeading(3, t('Repositories', '代码仓库'), { count: repos.length }));
      if (pins.length)
        rows.push(
          groupFrame(
            label(t(...pinnedRepositoryLabel), pins.length) +
              '\n\n' +
              resourceCollection(pins, l, relatedWorkLinks),
          ),
        );
      for (const [cls, en, zh] of repositoryTypes) {
        const group = repositoriesByClass.get(cls) ?? [];
        if (!group.length) continue;
        rows.push(
          groupFrame(
            label(t(en, zh), group.length) +
              '\n\n' +
              resourceCollection(group, l, relatedWorkLinks),
          ),
        );
      }
    }
    if (P.works.hub.author) {
      const author = P.works.hub.author,
        profile = 'https://huggingface.co/' + encodeURIComponent(author);
      rows.push(editorialHeading(3, 'Hugging Face', { href: profile }));
      const categories = HUB_TYPES;
      const empty = [];
      for (const [kind, en, zh, endpoint] of categories) {
        const group = byKind.get(kind) || [];
        const href = 'https://huggingface.co/' + endpoint + '?author=' + encodeURIComponent(author);
        if (group.length)
          rows.push(groupFrame(label(t(en, zh), group.length, href) + '\n\n' +
            resourceCollection(group, l, relatedWorkLinks)));
        else
          empty.push(anchor(t(en, zh), href) + ' · ' +
            (P.works.hub.unavailable.includes(kind) ? '—' : num(0)));
      }
      if (empty.length) rows.push('<p><sub>' + inlineFields(empty) + '</sub></p>');
    }
    return rows.join('\n\n');
  }

  const healthPanel = (l) =>
    healthRows.length
      ? recordList(
          healthRows.map((v) => workflowRecord(v, l)),
          l,
          T(l, 'Latest runs by repository', '各仓库最近运行'),
          'clock',
          'workflow',
        )
      : '';
  const contributorWork = (v, l) => ({
    kind: 'contribution',
    title: v.repository,
    url: v.url,
    description: v.description || '',
    language: v.language,
    stars: v.stars,
    forks: v.forks,
    archived: v.archived,
    metadata: [
      num(v.mergedPullRequests) +
        ' ' +
        T(l, v.mergedPullRequests === 1 ? 'merged PR' : 'merged PRs', '已合并 PR'),
    ],
  });
  function contributorLinks(w, l) {
    const v = contributorByRepo.get(w.title.toLowerCase()),
      links = [];
    if (v.lastPullRequestUrl)
      links.push({
        icon: 'git-merge',
        label: T(l, 'Latest merged PR', '最近合并的 PR') + ' · #' + v.lastPullRequestNumber,
        title: v.lastPullRequestTitle,
        url: v.lastPullRequestUrl,
        meta: date(v.lastMergedAt),
      });
    const n = D.now.contributing;
    if (n?.repository.toLowerCase() === w.title.toLowerCase() && n.url !== v.lastPullRequestUrl) {
      const state = String(n.state || '').toUpperCase(),
        merged = state === 'MERGED';
      links.push({
        icon: merged
          ? 'git-merge'
          : state === 'OPEN'
            ? 'git-pull-request'
            : 'git-pull-request-closed',
        label: T(l, 'Latest recorded PR', '最近记录的 PR') + ' · #' + n.number,
        title: n.title,
        url: n.url,
        meta:
          state === 'OPEN'
            ? T(l, 'Open', '待处理')
            : merged
              ? T(l, 'Merged', '已合并')
              : state === 'CLOSED'
                ? T(l, 'Closed', '已关闭')
                : state,
      });
    }
    return links;
  }
  function contributorPanel(l) {
    const items = contributorRows.map((v) => contributorWork(v, l));
    const n = D.now.contributing;
    const unmatched =
      n && !contributorByRepo.has(n.repository.toLowerCase()) && !prs.some((v) => v.url === n.url)
        ? recordList(
            [prRecord(n, l)],
            l,
            T(l, 'Latest recorded PR', '最近记录的 PR'),
            'git-pull-request',
            'pr',
          )
        : '';
    return [
      items.length
        ? editorialHeading(3, T(l, 'Contributed repositories', '参与贡献的仓库')) +
          '\n\n' +
          groupFrame(resourceCollection(items, l, contributorLinks))
        : '',
      unmatched,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  function* semanticAssets(theme) {
    for (const language of resourceLanguages) {
      const color =
        D.visualModel.languageColorAuthority?.colors?.[language] || nativePalette[theme].muted;
      yield [
        languageKey(language) + '-' + theme + '.svg',
        color,
        () =>
          svg(
            PROFILE_NATIVE_LAYOUT.iconSize,
            PROFILE_NATIVE_LAYOUT.iconSize,
            language,
            dot(
              PROFILE_NATIVE_LAYOUT.iconSize / 2,
              PROFILE_NATIVE_LAYOUT.iconSize / 2,
              PROFILE_NATIVE_LAYOUT.languageDotRadius,
              color,
            ),
          ),
      ];
    }
    for (const [key, v] of barAssets)
      yield [key + '-' + theme + '.svg', v, () => dataBarArt(v, theme)];
    for (const [key, v] of resourceTitles)
      for (const mobile of [false, true])
        yield [
          key + '-' + (mobile ? 'mobile' : 'desktop') + '-' + theme + '.svg',
          [v, octicon(v.glyph, 0, 0, 16, '')],
          () => resourceTitleArt(v, theme, mobile),
        ];
    for (const [key, rows] of resourceTextBlocks)
      for (const mobile of [false, true])
        yield [
          key + '-' + (mobile ? 'mobile' : 'desktop') + '-' + theme + '.svg',
          rows,
          () => resourceTextArt(rows, theme, mobile),
        ];
    for (const [key, v] of resourceActionLabels)
      yield [
        key + '-' + theme + '.svg',
        [v, octicon(v.glyph, 0, 0, 16, '')],
        () => resourceActionArt(v, theme),
      ];
    yield [
      'resource-width-' + theme + '.svg',
      null,
      () => svg(PROFILE_NATIVE_LAYOUT.surfaceIntrinsicWidth, 1, '', ''),
    ];
  }
  return {
    detailPanel,
    releasePanel,
    structuralDetails,
    publicationIntro,
    achievementGrid,
    workCatalog,
    healthPanel,
    contributorPanel,
    semanticAssets,
  };
}
