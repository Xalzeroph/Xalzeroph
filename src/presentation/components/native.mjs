import { hash } from '../../core/hash.ts';
import { resourceIcon, iconTone, eventIcon } from '../icons/semantics.mjs';
import { octicon } from '../icons/render.mjs';
import { HUB_TYPES } from '../hub-model.mjs';
import { labelUnits } from '../typography/measure.ts';
import { PROFILE_RESOURCE_DENSITY, PROFILE_NATIVE_LAYOUT, resourceTitleCapacity } from '../visual-policy.mjs';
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
  line,
  editorialMaterial,
  reliefBar,
  split,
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
  inlineRows,
  sourceTreeUrl,
  sourceFileUrl,
  nativeArt,
  responsiveArt,
  nativeIcon,
  record,
  surfaceWidth,
  nativeTable,
  recordTable,
  recordList,
} from '../readme/markup.mjs';
import { grouped, detailStem, detailLabel, workTypes, repositoryTypes, pinnedRepositoryLabel } from '../model.mjs';
export function createNativeRenderer(model) {
  const {
      D,
      I,
      C,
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
      healthRows,
      contributorRows,
    } = model;
  // The canonical resource collection supplies both directions of explicit
  // project-to-resource links; do not infer links from similar names.
  const catalogByUrl = new Map(P.works.items.filter(v=>v.url).map(v=>[v.url.replace(/\/$/,''),v]));
  const resourceOrigins = new Map();
  for (const project of P.works.items) {
    if (project.kind !== 'project' || !project.homepage) continue;
    const target = catalogByUrl.get(project.homepage.replace(/\/$/,''));
    if (!target || target.kind === 'project') continue;
    const list = resourceOrigins.get(target.url) ?? [];
    list.push(project); resourceOrigins.set(target.url,list);
  }
  const barAssets = new Map();
  function dataBar(domain, segments, alt, width = PROFILE_NATIVE_LAYOUT.barWidth) {
    const key =
      'data-bar-' +
      hash(JSON.stringify([domain, segments.map(({fraction, tone}) => [fraction, tone])]))
        .slice(0, 16);
    barAssets.set(key, { domain, segments });
    return nativeArt(key, alt, width, Math.round(PROFILE_NATIVE_LAYOUT.lineBox * width / PROFILE_NATIVE_LAYOUT.barWidth));
  }
  function dataBarArt(v, theme) {
    const p = nativePalette[theme],
      t = domainTheme(theme, v.domain),
      w = PROFILE_NATIVE_LAYOUT.barWidth,
      h = PROFILE_NATIVE_LAYOUT.lineBox,
      inner = w - 2,
      bh = h / 2,
      y = (h - bh) / 2;
    let x = 1,
      b = rect(1, y, inner, bh, t.line, editorialMaterial.innerOpacity, bh / 2);
    const ticks = Math.max(1, Math.floor(inner / (PROFILE_NATIVE_LAYOUT.iconSize * 2)));
    for (let i = 1; i < ticks; i++)
      b += line(1 + inner * i / ticks, y, 1 + inner * i / ticks, y + bh, t.line, editorialMaterial.stroke / 2, editorialMaterial.edgeOpacity);
    for (const segment of v.segments) {
      const sw = inner * Math.max(0, Math.min(1, segment.fraction));
      if (sw > 0) {
        const color = p[segment.tone] || t.accent;
        b += reliefBar(x, y, sw, bh, color, t);
        x += sw;
      }
    }
    return svg(w, h, '', b);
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
          [when, t('Star milestone', '星标数里程碑')],
        );
      case 'ForkMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t('forks', '派生'),
          r?.url ? r.url + '/forks' : '',
          [when, t('Fork milestone', '派生数里程碑')],
        );
      case 'SubscriberMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t('watchers', '订阅'),
          r?.url ? r.url + '/watchers' : '',
          [when, t('Watcher milestone', '订阅数里程碑')],
        );
      case 'AchievementUnlocked': {
        const a = achievementBySlug.get(v.achievement || v.key);
        return record(a?.name || v.key, a?.url, [when, t('Achievement', '成就')]);
      }
      case 'TopicEntered':
        return record(v.topic || v.key, '', [when, t('Newly inferred topic', '新增推断主题')]);
      case 'ProfileAnniversary':
        return record(t('GitHub account anniversary', 'GitHub 注册周年'), I.profileUrl, [when, num(v.years) + ' ' + t(v.years === 1 ? 'year' : 'years', '年')]);
      case 'RepositoryAnniversary':
        return record(v.repository || v.key, r?.url, [when, num(v.years) + ' ' + t(v.years === 1 ? 'year' : 'years', '年')]);
      default:
        return record(v.key, '', [when, v.type]);
    }
  }
  function detailPanel(id, l) {
    if (id === 'prs')
      return prs.length
        ? recordTable(
            grouped(prs, (v) => v.repository).map(([repo, items]) => ({
              heading: repo + ' · ' + num(items.length),
              icon: 'git-pull-request',
              rows: items.map((v) => prRecord(v, l)),
            })),
            l,
            'pr',
          )
        : '';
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
    return body;
  }
  function releasePanel(l) {
    return D.releases.length
      ? recordTable(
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
          )
      : '';
  }
  function eventTimeline(l, events = uniqueEvents, domain = 'evolution') {
    return recordTable(
      grouped(events, (v) => date(v.occurredAt).slice(0, 7)).map(([month, rows]) => ({
        heading: month,
        icon: 'clock',
        rows: rows.map((v) => {
          const r = eventRecord(v, l);
          return { ...r, icon: eventIcon(v.type), when: r.meta[0], meta: r.meta.slice(1) };
        }),
      })),
      l,
      'timeline',
      domain,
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
        percent = fraction > 0 && fraction < .001 ? '<0.1%' : (100 * fraction).toFixed(1) + '%';
      return [
        semanticItem(v.path === '.' ? 'file' : 'file-directory', name, href),
        num(v.files),
        num(v.bytes),
        esc(percent) + '<br>' + dataBar('systems', [{ fraction, tone: 'accent' }], percent, PROFILE_NATIVE_LAYOUT.barWidth / 2),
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
      ? nativeTable(
            [
              { label: t('Repository / path', '仓库／路径'), valign: 'top' },
              { label: t('Files', '文件数'), compact: true, align: 'right' },
              { label: t('Bytes', '字节数'), compact: true, align: 'right' },
              { label: t('File share', '文件占比'), compact: true, align: 'right' },
            ],
            groups,
            { domain: 'systems' },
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
    for (const project of resourceOrigins.get(v.url) ?? []) {
      links.push({icon:'repo',label:t('Related repository','关联仓库'),title:project.title,url:project.url});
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
      '<p align="left">' + esc(msg) + ' · ' + anchor(label, source.url) + '</p>'
    );
  }
  // Compact native resource entries: each record owns all its links and metadata.
  // No linked image, detached action rail, fixed card height or layout table.
  const metadataAssets = new Map();
  // One atomic image per visual metric, independent of its destination or
  // resource. Identical values reuse the same two theme assets.
  function resourceMetadataItem(glyph, label, href = '', title = '', pigment = null) {
    const { iconSize, bodySize, lineBox, resourceTitleGap } = PROFILE_NATIVE_LAYOUT;
    const width = Math.ceil(iconSize + resourceTitleGap + labelUnits(label)*bodySize);
    const v = { glyph, label, pigment, linked: Boolean(href), width };
    const key = 'resource-meta-' + hash(JSON.stringify(v)).slice(0,16);
    metadataAssets.set(key,v);
    return semanticLink(nativeArt(key, label, width, lineBox),href,title);
  }
  function metadataArt(v, theme) {
    const { iconSize, bodySize, lineBox, resourceTitleGap, languageDotRadius } = PROFILE_NATIVE_LAYOUT;
    const p = nativePalette[theme], cy = lineBox/2;
    const mark = v.pigment
      ? dot(iconSize/2,cy,languageDotRadius,v.pigment)
      : octicon(v.glyph,0,cy-iconSize/2,iconSize,p[iconTone[v.glyph] || 'muted']);
    const x = iconSize + resourceTitleGap;
    return svg(v.width,lineBox,v.label,mark + text(x,cy+bodySize*.35,v.label,bodySize,
      v.linked?p.link:p.ink,{length:labelUnits(v.label)*bodySize}));
  }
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
      } = PROFILE_NATIVE_LAYOUT;
    const max = resourceTitleCapacity(mobile ? 'mobile' : 'desktop', v.quoteDepth),
      x = icon + gap,
      available = max - x;
    const lines = split(v.label, (available - gap) / size, labelUnits),
      lineWidth = (line) => Math.ceil(labelUnits(line) * size),
      badgeWidth = v.state ? Math.ceil(labelUnits(v.state) * badgeSize) + 2 * gap : 0;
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
    const t = domainTheme(theme, v.domain);
    const y = center - icon / 2;
    // A single optical envelope, with a material cut chosen by resource semantics.
    const cuts = {
      publication: 'M1 1H12L17 6V17H1Z M12 1V6H17',
      project: 'M1 5L5 1H17V13L13 17H1Z',
      contribution: 'M9 1L17 9L9 17L1 9Z',
      dataset: 'M1 5Q9 -1 17 5V13Q9 19 1 13Z',
      model: 'M5 1H13L17 5V13L13 17H5L1 13V5Z',
      space: 'M1 3H17V15H1Z M1 6H17',
      writing: 'M3 1H14V17H3Z M1 5H4M1 9H4M1 13H4',
    };
    const contour = cuts[v.kind] || cuts.project;
    const glyphSize = icon - editorialMaterial.inset - editorialMaterial.innerInset;
    let body = '<g transform="translate(0 ' + fmt(y) + ') scale(' + fmt(icon / 18) +
      ')"><path d="' + contour + '" fill="' + t.accent + '" fill-opacity="' + editorialMaterial.quiet + '" stroke="' +
      t.accent + '" stroke-opacity="' + editorialMaterial.cornerOpacity + '" stroke-width="' + editorialMaterial.stroke / 2 + '" stroke-linejoin="round"/></g>' +
      octicon(v.glyph, (icon - glyphSize) / 2, center - glyphSize / 2, glyphSize, t.accent);
    body += lines
      .map((line, i) =>
        text(x, baseline + i * lead, line, size, p.link, { weight: 600, length: Math.min(width - x - gap, lineWidth(line)) }),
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
          length: Math.min(badgeWidth - 2 * gap, labelUnits(v.state) * badgeSize),
        });
    }
    return svg(width, height, v.label + (v.state ? ' · ' + v.state : ''), body);
  }
  function resourceHeading(glyph, label, href, state, kind, domain, quoteDepth) {
    const key =
      'resource-title-' +
      hash(JSON.stringify([glyph, label, state, kind, domain]))
        .slice(0, 16);
    const prior = resourceTitles.get(key);
    if (!prior || prior.quoteDepth < quoteDepth) resourceTitles.set(key, { glyph, label, state, kind, domain, quoteDepth });
    const alt = label + (state ? ' · ' + state : '');
    const art = responsiveArt(key, alt);
    return '<div>' + semanticLink(art, href) + '</div>';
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
  function academicMarkup(v, l, quoteDepth) {
    const t = (en, zh) => T(l, en, zh);
    const a = v.academic;
    const normalizeLabel = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    const authors = (a.authors || []).filter((person) => normalizeLabel(person.name));
    const authorLine = authors.map((person) => {
      const name = esc(normalizeLabel(person.name));
      return person.self ? '<strong>' + name + '</strong>' : name;
    }).join(', ');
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
      return semanticItem(icon, t(en, zh), link.url);
    });
    if (a.citationCount > 0 && a.citationSource === 'crossref')
      actions.push(semanticItem('graph', num(a.citationCount) + ' ' + t('citations', '次引用'), '', t('Crossref citation count', 'Crossref 引用数')));
    const identifiers = (a.identifiers || []).filter((id) => id.type !== 'doi' && id.value);
    for (const id of identifiers) {
      if (id.url && id.url !== v.url && !links.has(id.url))
        actions.push(semanticItem('link', id.type.toUpperCase(), id.url, id.value));
      else if (!id.url) actions.push(semanticItem('tag', id.type.toUpperCase() + ': ' + id.value));
    }
    return [
      resourceHeading(resourceIcon(v), v.title, v.url, '', v.kind, 'systems', quoteDepth),
      authorLine ? '<div>' + authorLine + '</div>' : '',
      venue ? '<div><em>' + esc(venue) + '</em></div>' : '',
      detailsLine ? '<div>' + esc(detailsLine) + '</div>' : '',
      v.description ? '<div>' + esc(v.description) + '</div>' : '',
      actions.length ? '<div>' + inlineFields(actions) + '</div>' : '',
      a.abstract ? details(t('Abstract', '摘要'), '<p>' + esc(a.abstract) + '</p>') : '',
      surfaceWidth('right', 'systems'),
    ].filter(Boolean).join('\n');
  }
  // Keep the description directly below its heading, even when disclosed.
  function resourceMarkup(v, l, links, quoteDepth) {
    if (v.kind === 'publication') return academicMarkup(v, l, quoteDepth);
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
    const domain = v.kind === 'contribution' ? 'relations' : 'systems';
    const title = resourceHeading(glyph, v.title, v.url, state, v.kind, domain, quoteDepth);
    const fields = [], reception = [], references = [];
    if (v.language)
      fields.push(
        resourceMetadataItem('file',v.language,'','',
          D.visualModel.languageColorAuthority?.colors?.[v.language] || '#818181'),
      );
    const metric = (icon, value, label, href = '') => {
      if (value == null) return;
      reception.push(resourceMetadataItem(icon, num(value), href, label));
    };
    // Match native repository cards: the metric itself opens its source.
    if (repo) {
      metric('star', v.stars, t('Stargazers', '星标用户'), v.url ? v.url + '/stargazers' : '');
      metric('repo-forked', v.forks, t('Forks', '派生仓库'), v.url ? v.url + '/forks' : '');
    }
    if (hub) {
      if (v.downloads != null)
        reception.push(resourceMetadataItem('download', num(v.downloads) + ' ' + t('downloads', '下载')));
      if (v.likes != null)
        reception.push(resourceMetadataItem('heart', num(v.likes) + ' ' + t('likes', '点赞')));
    }
    if (v.license)
      fields.push(resourceMetadataItem('law', v.license, repo && v.license !== 'NOASSERTION' ? 'https://spdx.org/licenses/' + encodeURIComponent(v.license) + '.html' : ''));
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
        references.push(semanticItem(x.icon, x.title, x.url, [x.label, x.meta].filter(Boolean).join(' · ')));
      } else {
        related.push(semanticItem(x.icon, x.title, x.url, x.label) +
          ' <sub>' + esc([x.label, x.meta].filter(Boolean).join(' · ')) + '</sub>');
      }
    }
    let description = String(v.description || '')
      .replace(/\s+/g, ' ')
      .trim();
    const descLines = split(description, resourceTitleCapacity('desktop',quoteDepth)/PROFILE_NATIVE_LAYOUT.bodySize, labelUnits);
    const compact = descLines.length <= PROFILE_RESOURCE_DENSITY.descriptionVisibleLines;
    // Separate technical identity from reception and navigation; preserve every
    // underlying link and use a single row when the measured content is short.
    const metadata = inlineRows([fields,reception,references],resourceTitleCapacity('mobile',quoteDepth));
    let excerptEnd = 0;
    if (!compact) for (const line of descLines.slice(0, PROFILE_RESOURCE_DENSITY.descriptionVisibleLines))
      excerptEnd = description.indexOf(line, excerptEnd) + line.length;
    const disclosure = !compact
      ? '<details><summary>' +
        esc(description.slice(0, excerptEnd).trimEnd()) +
        '… · ' +
        t('Full description', '完整描述') +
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
    return [title, sourceBlock, descriptionBlock, metadataBlock, relatedBlock, surfaceWidth('right', domain)]
      .filter(Boolean)
      .join('\n');
  }
  function resourceCollection(items, l, links) {
    const columns = [{ label: '', width: '100%', valign: 'top' }];
    if (!items.length) return '';
    return ({quoteDepth}) => items
      .map((v) =>
        nativeTable(columns, [{ rows: [[resourceMarkup(v, l, links(v, l), quoteDepth)]] }], { header: false }),
      )
      .join('\n\n');
  }
  function achievementGrid() {
    if (!D.achievements.length) return '';
    return ({quoteDepth}) => {
    const n = PROFILE_NATIVE_LAYOUT;
    const items = D.achievements.map(a=>({ ...a, label: a.name + (a.multiplier > 1 ? ' ×' + a.multiplier : '') }));
    const width = Math.max(n.achievementSize, ...items.map(a=>Math.max(...a.label.split(/\s+/).map(v=>labelUnits(v)*n.bodySize)))) + 2*n.cellPadding;
    const cols = Math.max(1,Math.min(items.length,Math.floor(resourceTitleCapacity('mobile',quoteDepth)/width)));
    const rows = [];
    for (let i=0;i<items.length;i+=cols) rows.push(items.slice(i,i+cols).map(a=>{
      const art = '<img src="' + esc(a.imageUrl) + '" width="' + n.achievementSize +
        '" height="' + n.achievementSize + '" alt="">';
      return semanticLink(art+'<br>'+esc(a.label),a.url,a.label);
    }));
    return nativeTable(Array.from({length:cols},()=>({label:'',align:'center'})),[{rows}],{header:false});
    };
  }
  function workCatalog(l) {
    const collection = (items) => resourceCollection(items, l, relatedWorkLinks);
    const repos = worksByKind.get('project') || [];
    const byUrl = new Map(repos.map((v) => [v.url, v]));
    const pins = (I.pinnedRepositories || []).map(
      (v) => byUrl.get(v.url) || {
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
    const byClass = new Map(grouped(repos, (v) => v.repositoryClass));
    const category = (label, items) => ({ label, count: items.length, body: collection(items) });
    return {
      papers: collection(worksByKind.get('publication') || []),
      writing: collection(worksByKind.get('writing') || []),
      repositories: [
        category(pinnedRepositoryLabel, pins),
        ...repositoryTypes.map(([cls, en, zh]) => category([en, zh], byClass.get(cls) || [])),
      ],
      resources: HUB_TYPES.map(([kind, en, zh]) =>
        category([en, zh], worksByKind.get(kind) || [])),
    };
  }

  const healthPanel = (l) =>
    healthRows.length
      ? recordList(
          healthRows.map((v) => workflowRecord(v, l)),
          l,
          T(l, 'Latest workflow runs by repository', '各仓库最近的工作流运行'),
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
    const others = C.repositories.filter((v) => !contributorByRepo.has(v.repository.toLowerCase()));
    const latest = prs[0] ?? D.now.contributing;
    return {
      accepted: resourceCollection(items, l, contributorLinks),
      other: others.length ? recordList(
        others.map((v) => record(v.repository, v.url, [
          v.language,
          num(v.commits) + ' ' + T(l, 'commits', '提交'),
          num(v.pullRequests) + ' PR',
          num(v.reviews) + ' ' + T(l, 'reviews', '审查'),
        ], '', [], 'repo')),
        l, '', 'repo',
      ) : '',
      latest: latest ? recordList([prRecord(latest, l)], l, '', 'git-pull-request', 'pr') : '',
    };
  }

  function receptionPanel(l, kind) {
    const items = worksByKind.get(kind) || [];
    const rows = items.flatMap((v) => {
      const a = v.academic || {};
      const values = kind === 'publication'
        ? (a.citationSource ? [[a.citationCount, 'citations (' + (a.citationSource === 'crossref' ? 'Crossref' : a.citationSource) + ')', '次引用（' + (a.citationSource === 'crossref' ? 'Crossref' : a.citationSource) + '）']] : [])
        : [[v.downloads, 'downloads', '下载'], [v.likes, 'likes', '点赞']];
      const meta = values.filter(([value]) => value != null)
        .map(([value, en, zh]) => num(value) + ' ' + T(l, en, zh));
      return meta.length ? [record(v.title, v.url, meta, '', [], resourceIcon(v))] : [];
    });
    return rows.length ? recordList(rows, l, '', 'file', 'reception', 'impact') : '';
  }

  function* semanticAssets(theme) {
    for (const [key,v] of metadataAssets)
      yield [key+'-'+theme+'.svg', [v,nativePalette[theme]], () => metadataArt(v,theme)];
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
    eventTimeline,
    receptionPanel,
    semanticAssets,
  };
}
