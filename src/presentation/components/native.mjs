import { hash } from '../../core/hash.ts';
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
  iconTone,
} from '../svg/primitives.mjs';
import {
  picture,
  centered,
  details,
  anchor,
  sourceTreeUrl,
  sourceFileUrl,
  nativeArt,
  nativeIcon,
  record,
  groupFrame,
  surfaceWidth,
  editorialHeading,
  nativeTable,
  recordTable,
  recordList,
} from '../readme/markup.mjs';
import { grouped, detailStem, detailLabel, workTypes } from '../model.mjs';
export function createNativeRenderer(model, icons) {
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
    } = model,
    { octicon } = icons;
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
            esc(r.name + ' · ' + T(l, 'Dependency files', '依赖文件')) +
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
                ...record(v.name || repo + ' ' + v.tag, v.url, [v.tag], '', [], 'tag'),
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
    const icons = {
      ExternalPRMerged: 'git-merge',
      ReleasePublished: 'tag',
      RepositoryCreated: 'repo',
      StarMilestone: 'star',
      ForkMilestone: 'repo-forked',
      SubscriberMilestone: 'repo',
      AchievementUnlocked: 'star',
      TopicEntered: 'package',
    };
    return recordTable(
      grouped(uniqueEvents, (v) => date(v.occurredAt).slice(0, 7)).map(([month, rows]) => ({
        heading: month,
        icon: 'clock',
        rows: rows.map((v) => {
          const r = eventRecord(v, l);
          return { ...r, when: r.meta[0], meta: r.meta.slice(1), icon: icons[v.type] || 'clock' };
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
      const share =
        dataBar('systems', [{ fraction, tone: 'accent' }], num(v.files) + ' / ' + num(tree.files)) +
        '&nbsp;' +
        percent;
      return [
        nativeIcon(v.path === '.' ? 'file' : 'file-directory') + '&nbsp;' + anchor(name, href),
        num(v.files),
        num(v.bytes),
        share,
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
              { label: t('Repository / path', '仓库／路径'), width: '43%', valign: 'top' },
              { label: t('Files', '文件数'), width: '13%', align: 'right' },
              { label: t('Bytes', '字节数'), width: '19%', align: 'right' },
              { label: t('File share', '文件占比'), width: '25%', align: 'right' },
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
          label: t('Latest release', '最新版本'),
          title: release.tag,
          url: release.url,
          meta: date(release.published_at),
        });
      if (v.homepage && v.homepage !== v.url)
        links.push({
          icon: 'link-external',
          label: t('Website / docs', '网站／文档'),
          title: v.homepage,
          url: v.homepage,
        });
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
  const inlineIconLink = (icon, label, href) =>
    '<a href="' + esc(href) + '">' + nativeIcon(icon) + '&nbsp;' + esc(label) + '</a>';
  const isRepo = (v) => v.kind === 'project' || v.kind === 'contribution';
  const isHubWork = (v) => ['model', 'dataset', 'space'].includes(v.kind);
  // Resource headings share a single optical coordinate system. GitHub's native
  // heading wrapper imposes 24px/16px margins; linked inline artwork avoids those
  // margins while keeping the original destination and accessible resource name.
  const resourceTitles = new Map();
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
    const alt = esc(label + (state ? ' · ' + state : ''));
    const art =
      '<picture><source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="./assets/atelier/' +
      key +
      '-mobile-dark.svg"><source media="(max-width: 640px)" srcset="./assets/atelier/' +
      key +
      '-mobile-light.svg"><source media="(prefers-color-scheme: dark)" srcset="./assets/atelier/' +
      key +
      '-desktop-dark.svg"><img src="./assets/atelier/' +
      key +
      '-desktop-light.svg" align="absmiddle" alt="' +
      alt +
      '"></picture>';
    return '<div>' + (href ? '<a href="' + esc(href) + '">' + art + '</a>' : art) + '</div>';
  }
  // Keep the description directly below its heading, even when disclosed.
  function resourceMarkup(v, l, links) {
    const t = (en, zh) => T(l, en, zh),
      repo = isRepo(v),
      hub = isHubWork(v);
    const glyph =
      v.kind === 'publication'
        ? 'book'
        : v.kind === 'writing'
          ? 'file'
        : repo
          ? v.repositoryClass === 'forked'
            ? 'repo-forked'
            : 'repo'
          : ({ model: 'cpu', dataset: 'database', space: 'browser' }[v.kind] || 'package');
    const state = repo
      ? [
          v.repositoryClass === 'forked' ? t('Fork', '派生') : t('Public', '公开'),
          v.archived ? t('Archived', '已归档') : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : hub
        ? T(l, ...workTypes.find((x) => x[0] === v.kind).slice(1))
        : '';
    const title = resourceHeading(glyph, v.title, v.url, state);
    const sep = ' &nbsp; · &nbsp; ',
      fields = [];
    if (v.language)
      fields.push(
        nativeArt(
          languageKey(v.language),
          '',
          PROFILE_NATIVE_LAYOUT.iconSize,
          PROFILE_NATIVE_LAYOUT.iconSize,
        ) +
          '&nbsp;' +
          esc(v.language),
      );
    if (repo && v.stars != null)
      fields.push(inlineIconLink('star', num(v.stars), v.url + '/stargazers'));
    if (repo && v.forks != null)
      fields.push(inlineIconLink('repo-forked', num(v.forks), v.url + '/forks'));
    if (hub && v.downloads != null)
      fields.push(nativeIcon('download') + '&nbsp;' + esc(num(v.downloads) + ' ' + t('downloads', '下载')));
    if (hub && v.likes != null)
      fields.push(nativeIcon('heart') + '&nbsp;' + esc(num(v.likes) + ' ' + t('likes', '点赞')));
    if (v.license) fields.push(nativeIcon('law') + '&nbsp;' + esc(v.license));
    fields.push(...(v.metadata || []).filter(Boolean).map(esc));
    if (v.kind === 'project' && now.building?.repository === v.title)
      fields.push(esc(t('Last push', '最近推送') + ' ' + date(now.building.pushedAt)));
    if (v.date && !repo) fields.push(esc(date(v.date)));
    // Keep counts and actions distinct. Star requires the visitor's authenticated
    // GitHub UI; the fork link enters GitHub's own creation flow.
    const actions = repo
      ? [anchor(t('Star on GitHub', '添加星标'), v.url), anchor(t('Fork', 'Fork'), v.url + '/fork')]
      : [];
    const related = links.map(
      (x) =>
        nativeIcon(x.icon) +
        '&nbsp;' +
        esc(x.label) +
        ' ' +
        anchor(x.title, x.url) +
        (x.meta ? ' · ' + esc(x.meta) : ''),
    );
    let description = String(v.description || '')
      .replace(/\s+/g, ' ')
      .trim();
    const descLines = split(description, PROFILE_RESOURCE_DENSITY.descriptionLineUnits);
    const compact = descLines.length <= PROFILE_RESOURCE_DENSITY.descriptionVisibleLines;
    const metadata = [...fields, ...actions].join(sep);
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
    return [title, descriptionBlock, metadataBlock, relatedBlock, surfaceWidth('right')]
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
    return (
      centered(
        D.achievements
          .map(
            (a) =>
              '<a href="' +
              esc(a.url) +
              '"><img src="' +
              esc(a.imageUrl) +
              '" width="56" height="56" alt="' +
              esc(a.name + ' ×' + (a.multiplier || 1)) +
              '" title="' +
              esc(a.name + (a.multiplier > 1 ? ' ×' + a.multiplier : '')) +
              '"></a>',
          )
          .join(' &nbsp; '),
      ) +
      '\n\n' +
      centered(
        D.achievements
          .map((a) => anchor(a.name + (a.multiplier > 1 ? ' ×' + a.multiplier : ''), a.url))
          .join(' &nbsp; · &nbsp; '),
      )
    );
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
    const pinnedUrls = new Set(pins.map((v) => v.url));
    const repositoriesByClass = new Map(
      grouped(repos.filter((v) => !pinnedUrls.has(v.url)), (v) => v.repositoryClass),
    );
    if (repos.length || pins.length) {
      rows.push(editorialHeading(3, t('Repositories', '代码仓库'), { count: repos.length }));
      if (pins.length)
        rows.push(
          groupFrame(
            label(t('Pinned repositories', '置顶仓库'), pins.length) +
              '\n\n' +
              resourceCollection(pins, l, relatedWorkLinks),
          ),
        );
      for (const [cls, en, zh] of [
        ['original', 'Original repositories', '原创仓库'],
        ['forked', 'Forked repositories', '派生仓库'],
        ['infrastructure', 'Infrastructure', '基础设施'],
      ]) {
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
      rows.push(
        '<p align="left">' +
          categories
            .map(([kind, en, zh, endpoint]) => {
              const n = (byKind.get(kind) || []).length,
                unavailable = P.works.hub.unavailable.includes(kind);
              return (
                '<strong>' +
                anchor(
                  t(en, zh) + ' · ' + (unavailable ? '—' : num(n)),
                  'https://huggingface.co/' + endpoint + '?author=' + encodeURIComponent(author),
                ) +
                '</strong>'
              );
            })
            .join(' &nbsp; · &nbsp; ') +
          '</p>',
      );
      for (const [kind, en, zh, endpoint] of categories) {
        const group = byKind.get(kind) || [];
        if (group.length)
          rows.push(
            groupFrame(
              label(
                t(en, zh),
                group.length,
                'https://huggingface.co/' + endpoint + '?author=' + encodeURIComponent(author),
              ) +
                '\n\n' +
                resourceCollection(group, l, relatedWorkLinks),
            ),
          );
      }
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
              PROFILE_NATIVE_LAYOUT.iconSize / 2 - PROFILE_NATIVE_LAYOUT.inlineGlyphLift,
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
