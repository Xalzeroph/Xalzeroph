import { hash } from '../../core/hash.ts';
import { resourceIcon, iconTone, eventIcon } from '../icons/semantics.mjs';
import { octicon } from '../icons/render.mjs';
import { HUB_TYPES } from '../hub-model.mjs';
import { labelUnits } from '../typography/measure.ts';
import { PROFILE_RESOURCE_DENSITY, PROFILE_NATIVE_LAYOUT, resourceTitleCapacity } from '../visual-policy.mjs';
import {
  msg,
  num,
  date,
  fmt,
  esc,
  svg,
  text,
  fitText,
  rect,
  dot,
  line,
  editorialMaterial,
  engraving,
  nativeEdge,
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
  iconLabel,
  inlineFields,
  sourceTreeUrl,
  sourceFileUrl,
  nativeArt,
  responsiveArt,
  nativeIcon,
  record,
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
        ? ['git-merge', "text.merged"]
        : state === 'OPEN'
          ? ['git-pull-request', "text.open"]
          : state === 'CLOSED'
            ? ['git-pull-request-closed', "text.closed"]
            : ['clock', null];
    return {
      ...record(v.title, v.url, [v.repository + ' #' + v.number], '', [], info[0]),
      when: date(v.mergedAt || v.occurredAt),
      status: { label: info[1] ? msg(l, info[1]) : state || msg(l, "text.unknown"), tone: iconTone[info[0]] || 'muted' },
    };
  }
  function workflowRecord(v, l) {
    const state = v.latestConclusion || v.latestStatus || 'unknown';
    const info =
      state === 'success'
        ? ['check-circle-fill', "text.success"]
        : ['failure', 'timed_out', 'action_required', 'startup_failure'].includes(state)
          ? [
              'x-circle-fill',
              state === 'failure' ? "text.failure" : null,
            ]
          : ['clock', null];
    const total = v.completed || 0,
      other = Math.max(0, total - v.successes - v.failures),
      summary =
        num(v.successes) +
        '/' +
        num(total) +
        ' ' +
        msg(l, "text.successful") +
        ' · ' +
        num(v.failures) +
        ' ' +
        msg(l, "text.failed") +
        (other ? ' · ' + num(other) + ' ' + msg(l, "text.other") : '');
    return {
      ...record(v.repository, v.latestUrl, [summary], '', [], info[0]),
      when: date(v.latestAt),
      status: { label: info[1] ? msg(l, info[1]) : state, tone: iconTone[info[0]] || 'muted' },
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
      t = (key) => msg(l, key),
      when =
        date(v.occurredAt) + (v.dateKind === 'observed' ? ' · ' + t("text.observed.49177f5b") : '');
    switch (v.type) {
      case 'ExternalPRMerged': {
        const key = v.pullRequest || v.key,
          match = key.match(/^([^/#]+\/[^/#]+)#(\d+)$/);
        return record(key, match ? 'https://github.com/' + match[1] + '/pull/' + match[2] : '', [
          when,
          t("text.merged-pr"),
        ]);
      }
      case 'ReleasePublished': {
        const rel = releasesByKey.get(v.release || v.key);
        return record(rel?.name || v.key, rel?.url, [when, t("text.release")]);
      }
      case 'RepositoryCreated':
        return record(v.repository || v.key, r?.url, [when, t("text.repository-created")]);
      case 'StarMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t("text.stars.9b035bb8"),
          r?.url ? r.url + '/stargazers' : '',
          [when, t("text.star-milestone")],
        );
      case 'ForkMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t("text.forks.4f26aa53"),
          r?.url ? r.url + '/forks' : '',
          [when, t("text.fork-milestone")],
        );
      case 'SubscriberMilestone':
        return record(
          (v.repository || v.key) + ' · ' + num(v.milestone) + ' ' + t("text.watchers.8974fd72"),
          r?.url ? r.url + '/watchers' : '',
          [when, t("text.watcher-milestone")],
        );
      case 'AchievementUnlocked': {
        const a = achievementBySlug.get(v.achievement || v.key);
        return record(a?.name || v.key, a?.url, [when, t("text.achievement")]);
      }
      case 'TopicEntered':
        return record(v.topic || v.key, '', [when, t("text.newly-inferred-topic")]);
      case 'ProfileAnniversary':
        return record(t("text.github-account-anniversary"), I.profileUrl, [when, num(v.years) + ' ' + msg(l, "metric.years", { count: v.years })]);
      case 'RepositoryAnniversary':
        return record(v.repository || v.key, r?.url, [when, num(v.years) + ' ' + msg(l, "metric.years", { count: v.years })]);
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
            anchor(msg(l, "text.dependency-files"), sourceTreeUrl(r)) +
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
            r.name + ' · ' + msg(l, "text.dependencies"),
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
                  label: v.prerelease ? msg(l, "text.pre-release") : msg(l, "text.release.ab0a1598"),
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
    const t = (key) => msg(l, key);
    const rows = tree.groups.map((v) => {
      const name = v.path === '.' ? t("text.root-files") : v.path,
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
      '<strong>' + t("text.total") + '</strong>',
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
    const t = (key) => msg(l, key),
      groups = R.filter((r) => graph.get(r.name)?.sourceTree).map((r) =>
        sourcePartitionGroup(r, graph.get(r.name).sourceTree, l),
      );
    return groups.length
      ? nativeTable(
            [
              { label: t("text.repository-path"), valign: 'top' },
              { label: t("text.files"), compact: true, align: 'right' },
              { label: t("text.bytes"), compact: true, align: 'right' },
              { label: t("text.file-share"), compact: true, align: 'right' },
            ],
            groups,
            { domain: 'systems' },
          )
      : '';
  }
  const relatedWorkLinks = (v, l) => {
    const t = (key) => msg(l, key),
      links = [];
    if (v.upstream) {
      links.push({
        icon: 'repo-forked',
        role: 'upstream',
        label: t("text.forked-from"),
        title: v.upstream.name,
        url: v.upstream.url,
      });
      const c = contributorByRepo.get(v.upstream.name.toLowerCase());
      if (c?.lastPullRequestUrl)
        links.push({
          icon: 'git-merge',
          label: t("text.latest-merged-pr"),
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
          label: t("text.latest-release"),
          title: release.tag,
          url: release.url,
          meta: date(release.published_at),
        });
      if (v.homepage && v.homepage !== v.url) {
        const target = URL.canParse(v.homepage) ? new URL(v.homepage) : null;
        const route = target?.pathname.split('/').filter(Boolean) ?? [];
        const hub = target?.hostname === 'huggingface.co';
        const label = hub && route[0] === 'datasets'
          ? t("text.dataset")
          : hub && route[0] === 'spaces'
            ? t("text.space")
            : route.includes('docs') || target?.hostname.startsWith('docs.') || route.includes('documentation')
              ? t("text.docs")
              : hub && route.length === 2
                ? t("text.model")
                : t("text.website");
        links.push({ icon: 'link-external', role: 'metric', label, title: label, url: v.homepage });
      }
    }
    for (const project of resourceOrigins.get(v.url) ?? []) {
      links.push({icon:'repo',label:t("text.related-repository"),title:project.title,url:project.url});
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
        ? msg(
            l,
            "text.some-publication-records-could-not-be-updated-earlier",
          )
        : source.status === 'available'
          ? msg(
              l,
              "text.no-publications-listed-in-orcid-or-crossref-yet",
            )
          : msg(l, "text.publications-are-synced-from-public-records");
    const label = msg(l, "text.view-orcid-record");
    return (
      '<p align="left">' + esc(msg) + ' · ' + anchor(label, source.url) + '</p>'
    );
  }
  // Compact native resource entries: each record owns all its links and metadata.
  // No linked image, detached action rail, fixed card height or layout table.
  // Reuse glyphs across records; keep labels selectable and naturally wrapping.
  const languageDots = new Map();
  function resourceMetadataItem(glyph, label, href = '', title = '', pigment = null) {
    let art = nativeIcon(glyph);
    if (pigment) {
      const key = 'language-dot-' + hash(pigment).slice(0, 16);
      languageDots.set(key, pigment);
      const { iconSize } = PROFILE_NATIVE_LAYOUT;
      art = nativeArt(key, '', iconSize, iconSize);
    }
    return semanticLink(iconLabel(art, esc(label)), href, title);
  }
  const isRepo = (v) => v.kind === 'project' || v.kind === 'contribution';
  const isHubWork = (v) => ['model', 'dataset', 'space'].includes(v.kind);
  // Resource headings share a single optical coordinate system. GitHub's native
  // heading wrapper imposes 24px/16px margins; linked inline artwork avoids those
  // margins while keeping the original destination and accessible resource name.
  const resourceTitles = new Map();
  const margins = new Map();
  const edges = new Map();
  const motifHeight = PROFILE_NATIVE_LAYOUT.resourceTitleIconSize;
  const motifWidth = motifHeight * 6;
  function titleGeometry(v, mobile) {
    const {
      resourceTitleIconSize: icon,
      resourceTitleSize: size,
      resourceTitleLead: lead,
      resourceTitleGap: gap,
      resourceTitleBadgeSize: badgeSize,
    } = PROFILE_NATIVE_LAYOUT;
    const max = resourceTitleCapacity(mobile ? 'mobile' : 'desktop', v.quoteDepth),
      x = icon + gap,
      available = max - x - gap;
    // Allow for browsers substituting bold when the semibold face is absent.
    const advance = size * 1.08;
    const lines = split(v.label, available / advance, labelUnits),
      lineWidth = (line) => Math.ceil(labelUnits(line) * advance),
      badgeWidth = v.state ? Math.ceil(labelUnits(v.state) * badgeSize) + 2 * gap : 0;
    const last = lines.at(-1) || '',
      lastWidth = lineWidth(last),
      inlineBadge = badgeWidth > 0 && lastWidth + gap + badgeWidth <= available;
    const extraBadge = badgeWidth > 0 && !inlineBadge,
      rows = lines.length + (extraBadge ? 1 : 0),
      height = Math.ceil(rows * lead);
    const width = Math.min(max, x + gap + Math.max(
      ...lines.map(lineWidth),
      inlineBadge ? lastWidth + gap + badgeWidth : 0,
      extraBadge ? badgeWidth : 0,
    ));
    return { width, height, max, x, lines, lastWidth, badgeWidth, inlineBadge, icon, size, lead, gap, badgeSize };
  }
  function resourceTitleArt(v, theme, mobile) {
    const p = nativePalette[theme];
    const { width, height, x, lines, lastWidth, badgeWidth, inlineBadge, icon, size, lead, gap, badgeSize } =
      titleGeometry(v, mobile);
    const baseline = lead * .74, center = baseline - size * .35;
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
        text(x, baseline + i * lead, line, size, p.link, { weight: 600 }),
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
        t.edge +
        '" stroke-opacity=".68' +
        '"/>' +
        fitText(bx + badgeWidth / 2, cy + badgeSize * 0.35, v.state, badgeSize, p.muted, badgeWidth - 2 * gap, {
          weight: 500,
          anchor: 'middle',
        });
    }
    return svg(width, height, v.label + (v.state ? ' · ' + v.state : ''), body);
  }
  function resourceHeading(v, state, domain, quoteDepth, pigment) {
    const title = { glyph: resourceIcon(v), label: v.title, state, kind: v.kind, domain };
    const key = 'resource-title-' + hash(title).slice(0, 16);
    const prior = resourceTitles.get(key);
    const layout = { ...title, quoteDepth };
    if (!prior || prior.quoteDepth < quoteDepth) resourceTitles.set(key, layout);
    const alt = v.title + (state ? ' · ' + state : '');
    // Reserve the entire unmodified title first. Only paint spare space
    // if the narrow reading width can take it without an extra line.
    const { max, width, gap, lines, height, lead } = titleGeometry(layout, true);
    const spare = max - width - gap;
    const fraction = Math.floor(100 * Math.min(spare / (2 * max), motifWidth / resourceTitleCapacity('desktop', quoteDepth)));
    let margin = '';
    if (lines.length === 1 && height === lead && fraction * max / 100 > motifHeight) {
      const motif = { domain, pigment };
      const name = 'orbit-' + hash(motif).slice(0, 16);
      margins.set(name, motif);
      margin = nativeArt(name, '', fraction + '%', motifHeight, 'right');
    }
    return '<div>' + margin + semanticLink(responsiveArt(key, alt), v.url) + '</div>';
  }
  const academicTypes = {
    'conference-paper': "text.conference-paper",
    'proceedings-article': "text.conference-paper",
    'journal-article': "text.journal-article",
    'preprint': "text.preprint",
    'posted-content': "text.preprint",
    'book': "text.book",
    'book-chapter': "text.book-chapter",
    'dissertation': "text.thesis",
    'report': "text.report",
    'dataset': "text.dataset",
    'software': "text.software",
  };
  const academicLinks = {
    pdf: ['file', "text.pdf"],
    doi: ['link', "text.doi"],
    bibtex: ['quote', "text.bibtex"],
    code: ['repo', "text.code"],
    project: ['globe', "text.project"],
    dataset: ['database', "text.dataset"],
    supplement: ['package', "text.supplement"],
    related: ['link-external', "text.related-work"],
  };
  function academicMarkup(v, l) {
    const t = (key) => msg(l, key);
    const a = v.academic;
    const normalizeLabel = (value) => String(value || '').replace(/\s+/g, ' ').trim();
    const authors = (a.authors || []).filter((person) => normalizeLabel(person.name));
    const authorLine = authors.map((person) => {
      const name = esc(normalizeLabel(person.name));
      return person.self ? '<strong>' + name + '</strong>' : name;
    }).join(', ');
    const venue = normalizeLabel(a.shortVenue || a.venue || a.publisher);
    const year = String(v.date || '').slice(0, 4);
    const type = a.type ? academicTypes[a.type] ? t(academicTypes[a.type]) : a.type.replace(/[-_]/g, ' ') : '';
    const detailsLine = [
      year && !venue.includes(year) ? year : '',
      venue && ['conference-paper', 'proceedings-article', 'journal-article'].includes(a.type) ? '' : type,
      a.volume ? t("text.vol") + a.volume : '',
      a.issue ? t("text.no") + a.issue : '',
      a.pages ? t("text.pp") + a.pages : '',
      a.articleNumber ? t("text.article") + a.articleNumber : '',
    ].filter(Boolean).map(normalizeLabel).join(' · ');
    const links = new Map();
    for (const link of a.links || []) if (link.url && link.url !== v.url) links.set(link.url, link);
    if (v.doi && !links.has('https://doi.org/' + v.doi) && v.url !== 'https://doi.org/' + v.doi)
      links.set('https://doi.org/' + v.doi, { role: 'doi', url: 'https://doi.org/' + v.doi });
    const actions = [...links.values()].map((link) => {
      const [icon, label] = academicLinks[link.role] || academicLinks.related;
      return semanticItem(icon, t(label), link.url);
    });
    if (a.citationCount > 0 && a.citationSource === 'crossref')
      actions.push(semanticItem('graph', num(a.citationCount) + ' ' + t("text.citations.8f649529"), '', t("text.crossref-citation-count")));
    const identifiers = (a.identifiers || []).filter((id) => id.type !== 'doi' && id.value);
    for (const id of identifiers) {
      if (id.url && id.url !== v.url && !links.has(id.url))
        actions.push(semanticItem('link', id.type.toUpperCase(), id.url, id.value));
      else if (!id.url) actions.push(semanticItem('tag', id.type.toUpperCase() + ': ' + id.value));
    }
    return [
      authorLine ? '<div>' + authorLine + '</div>' : '',
      venue ? '<div><em>' + esc(venue) + '</em></div>' : '',
      detailsLine ? '<div>' + esc(detailsLine) + '</div>' : '',
      v.description ? '<div>' + esc(v.description) + '</div>' : '',
      actions.length ? '<div>' + inlineFields(actions) + '</div>' : '',
      a.abstract ? details(t("text.abstract"), '<p>' + esc(a.abstract) + '</p>') : '',
    ].filter(Boolean).join('\n');
  }
  // Keep the description directly below its heading, even when disclosed.
  function resourceMarkup(v, l, links, quoteDepth) {
    const t = (key) => msg(l, key),
      repo = isRepo(v),
      hub = isHubWork(v);
    const state = repo
      ? [
          t("text.public"),
          v.archived ? t("text.archived.e6868cec") : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : hub
        ? msg(l, workTypes.find((x) => x[0] === v.kind)[1])
        : '';
    const domain = v.kind === 'contribution' ? 'relations'
      : repo || hub ? 'systems' : 'knowledge';
    const pigment = v.language && D.visualModel.languageColorAuthority?.colors?.[v.language];
    const title = resourceHeading(v, state, domain, quoteDepth, pigment);
    const body = v.kind === 'publication' ? academicMarkup(v, l)
      : resourceBody(v, l, links, pigment);
    // Full-width floats avoid introducing a text baseline or a table row.
    const rim = (side) => {
      const material = { domain, side, pigment: side === 'top' ? pigment : null };
      const key = 'edge-' + hash(material).slice(0, 16);
      edges.set(key, material);
      return nativeArt(key, '', '100%', PROFILE_NATIVE_LAYOUT.cardEdgeHeight, side === 'top' ? 'left' : 'right');
    };
    return [rim('top'), title, body, rim('bottom')].filter(Boolean).join('\n');
  }
  function resourceBody(v, l, links, pigment) {
    const t = (key) => msg(l, key), repo = isRepo(v), hub = isHubWork(v);
    const fields = [], reception = [], references = [];
    if (v.language)
      fields.push(
        resourceMetadataItem('file',v.language,'','',
          pigment || '#818181'),
      );
    const metric = (icon, value, label, href = '') => {
      if (value == null) return;
      reception.push(resourceMetadataItem(icon, num(value), href, label));
    };
    // Match native repository cards: the metric itself opens its source.
    if (repo) {
      metric('star', v.stars, t("text.stargazers"), v.url ? v.url + '/stargazers' : '');
      metric('repo-forked', v.forks, t("text.forks"), v.url ? v.url + '/forks' : '');
    }
    if (hub) {
      if (v.downloads != null)
        reception.push(resourceMetadataItem('download', num(v.downloads) + ' ' + t("text.downloads")));
      if (v.likes != null)
        reception.push(resourceMetadataItem('heart', num(v.likes) + ' ' + t("text.likes.a924a72e")));
    }
    if (v.license)
      fields.push(resourceMetadataItem('law', v.license, repo && v.license !== 'NOASSERTION' ? 'https://spdx.org/licenses/' + encodeURIComponent(v.license) + '.html' : ''));
    fields.push(...new Set((v.metadata || []).filter(Boolean).map(esc)));
    if (v.kind === 'project' && now.building?.repository === v.title)
      fields.push(semanticItem('clock', t("text.last-push") + ' ' + date(now.building.pushedAt)));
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
    const descLines = split(description, resourceTitleCapacity('desktop', 0) / PROFILE_NATIVE_LAYOUT.bodySize, labelUnits);
    const compact = descLines.length <= PROFILE_RESOURCE_DENSITY.descriptionVisibleLines;
    // Keep metadata in reading order; the browser owns line wrapping.
    const metadata = inlineFields([...new Set([...fields, ...reception, ...references])]);
    let excerptEnd = 0;
    if (!compact) for (const line of descLines.slice(0, PROFILE_RESOURCE_DENSITY.descriptionVisibleLines))
      excerptEnd = description.indexOf(line, excerptEnd) + line.length;
    const disclosure = !compact
      ? '<details><summary>' +
        esc(description.slice(0, excerptEnd).trimEnd()) +
        '… · ' +
        t("text.full-description") +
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
    return [sourceBlock, descriptionBlock, metadataBlock, relatedBlock]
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
    return D.achievements.length
      ? centered(inlineFields(D.achievements.map((a) => {
          const label = a.name + (a.multiplier > 1 ? ' ×' + a.multiplier : '');
          const art = '<img src="' + esc(a.imageUrl) + '" width="' + PROFILE_NATIVE_LAYOUT.achievementSize +
            '" height="' + PROFILE_NATIVE_LAYOUT.achievementSize + '" align="absmiddle" alt="">';
          return semanticLink(art + '&nbsp;' + esc(label).replace(/\s+/g, '&nbsp;'), a.url, label);
        })))
      : '';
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
        ...repositoryTypes.map(([cls, label]) => category(label, byClass.get(cls) || [])),
      ],
      resources: HUB_TYPES.map(([kind, label]) =>
        category(label, worksByKind.get(kind) || [])),
    };
  }

  const healthPanel = (l) =>
    healthRows.length
      ? recordList(
          healthRows.map((v) => workflowRecord(v, l)),
          l,
          msg(l, "text.latest-workflow-runs-by-repository"),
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
        msg(l, "metric.merged-prs", { count: v.mergedPullRequests }),
    ],
  });
  function contributorLinks(w, l) {
    const v = contributorByRepo.get(w.title.toLowerCase()),
      links = [];
    if (v.lastPullRequestUrl)
      links.push({
        icon: 'git-merge',
        label: msg(l, "text.latest-merged-pr") + ' · #' + v.lastPullRequestNumber,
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
        label: msg(l, "text.latest-recorded-pr") + ' · #' + n.number,
        title: n.title,
        url: n.url,
        meta:
          state === 'OPEN'
            ? msg(l, "text.open")
            : merged
              ? msg(l, "text.merged")
              : state === 'CLOSED'
                ? msg(l, "text.closed")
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
          num(v.commits) + ' ' + msg(l, "text.commits.2c48faef"),
          num(v.pullRequests) + ' PR',
          num(v.reviews) + ' ' + msg(l, "text.reviews.dcb34487"),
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
        ? (a.citationSource ? [[a.citationCount, "metric.citations-source", { source: a.citationSource === 'crossref' ? 'Crossref' : a.citationSource }]] : [])
        : [[v.downloads, "text.downloads"], [v.likes, "text.likes.a924a72e"]];
      const meta = values.filter(([value]) => value != null)
        .map(([value, label, params]) => num(value) + ' ' + msg(l, label, params));
      return meta.length ? [record(v.title, v.url, meta, '', [], resourceIcon(v))] : [];
    });
    return rows.length ? recordList(rows, l, '', 'file', 'reception', 'impact') : '';
  }

  function* semanticAssets(theme) {
    for (const [key, pigment] of languageDots) {
      const { iconSize, languageDotRadius } = PROFILE_NATIVE_LAYOUT;
      yield [key + '-' + theme + '.svg', ['dot', pigment, iconSize, languageDotRadius], () =>
        svg(iconSize, iconSize, '', dot(iconSize / 2, iconSize / 2, languageDotRadius, pigment))];
    }
    for (const [key, v] of barAssets)
      yield [key + '-' + theme + '.svg', ['bar', v, theme], () => dataBarArt(v, theme)];
    for (const [key, { domain, pigment }] of margins) {
      const [ink, foil] = domainTheme(theme, domain).surface;
      const colors = [ink, pigment || foil];
      yield [key + '-' + theme + '.svg', ['orbit', colors, motifWidth, motifHeight], () =>
        svg(motifWidth, motifHeight, '', engraving(motifWidth, motifHeight, colors))];
    }
    for (const [key, v] of resourceTitles)
      for (const mobile of [false, true])
        yield [
          key + '-' + (mobile ? 'mobile' : 'desktop') + '-' + theme + '.svg',
          ['title', v, octicon(v.glyph, 0, 0, 16, ''), theme, mobile],
          () => resourceTitleArt(v, theme, mobile),
        ];
    const { surfaceIntrinsicWidth: w, cardEdgeHeight: h } = PROFILE_NATIVE_LAYOUT;
    for (const [key, { domain, side, pigment }] of edges) {
      const t = domainTheme(theme, domain);
      if (pigment) t.surface = [t.surface[0], pigment];
      yield [key + '-' + theme + '.svg', ['edge', t, w, h, side], () => nativeEdge(t, w, h, side)];
    }
    yield [
      'resource-width-' + theme + '.svg',
      ['spacer', PROFILE_NATIVE_LAYOUT.surfaceIntrinsicWidth],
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
