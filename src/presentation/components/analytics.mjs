import {
  svg,
  text,
  line,
  rect,
  dot,
  fitText,
  split,
  labelLines,
  measureText,
  sectionMetric,
  fmt,
  esc,
  num,
  T,
} from '../svg/primitives.mjs';
import { contributionScene } from '../../domain/contribution/route.mjs';
/** Data-specific compositions; all geometry derives from the canonical profile snapshot. */
export function renderDataPanel(kind, D, l, theme, mobile, d) {
  const { w, p, t, ty, g, inner } = d;
  const tr = (a, b) => T(l, a, b),
    n = (v) => Number(v) || 0,
    when = (v) => String(v || '').slice(0, 10),
    colors =
      theme === 'dark' ? ['#9abfda', '#c2a5db', '#e4b68d'] : ['#517da5', '#8563a9', '#a36a42'];
  const header = (title, note) => measureText(d, l, ty.heading + g.close, title, note),
    finish = (title, y, b) => svg(w, Math.ceil(y + g.close), title, b);
  const poly = (pts, fill, attrs = '') =>
    '<polygon points="' +
    pts.map((v) => v.map(fmt).join(',')).join(' ') +
    '" fill="' +
    fill +
    '" ' +
    attrs +
    '/>';
  if (kind === 'collaboration') {
    const title = tr('Contributions by repository', '各仓库贡献'),
      rows = [...D.contributions.collaboration.repositories].sort(
        (a, b) => b.total - a.total || a.repository.localeCompare(b.repository),
      ),
      fields = [
        ['commits', 'Commits', '提交'],
        ['pullRequests', 'Pull requests', 'PR'],
        ['reviews', 'Reviews', '审查'],
      ];
    const totals = fields.map(([k]) => rows.reduce((sum, r) => sum + n(r[k]), 0)),
      peakCount = Math.max(1, ...rows.map((r) => r.total)),
      rough = peakCount / 4,
      magnitude = 10 ** Math.floor(Math.log10(rough)),
      step = [1, 2, 2.5, 5, 10].map((v) => v * magnitude).find((v) => v >= rough),
      max = 4 * step;
    let m = header(
        title,
        tr('Commits, pull requests and reviews by repository.', '各仓库的提交、PR 与代码审查。'),
      ),
      b = m.b,
      y = m.y + ty.number;
    fields.forEach(([k, en, zh], i) => {
      const x = p + (inner * (i + 0.5)) / 3;
      b += sectionMetric(d, x, y, num(totals[i]), tr(en, zh));
      b += rect(x - ty.note * 0.35, y - ty.number * 0.85 - 7, ty.note * 0.7, 4, colors[i], 1, 2);
    });
    y += ty.label + g.close + g.section;
    const portfolio = D.contributions.collaboration.contributorPortfolio;
    const scope = [
      [rows.length, 'Repositories', '协作仓库'],
      [portfolio.indexedMergedPullRequests, 'Recorded merged PRs', '已记录的合并 PR'],
    ];
    if (portfolio.truncated)
      scope.push([portfolio.searchTotal, 'Merged PRs found', '检索到的合并 PR']);
    y += ty.number;
    scope.forEach(
      ([v, en, zh], i) =>
        (b += sectionMetric(d, p + (inner * (i + 0.5)) / scope.length, y, num(v), tr(en, zh))),
    );
    y += ty.label + g.close + g.section;
    const labelW = mobile ? inner : inner * 0.35,
      countW = mobile ? 0 : inner * 0.27,
      barW = mobile ? inner - ty.number * 2.5 : inner - labelW - countW - 2 * g.gutter,
      barX = mobile ? p : p + labelW + g.gutter,
      countsX = w - p - countW,
      barH = ty.label * 0.53;
    if (!mobile) {
      b += text(p, y, tr('Repository', '仓库'), ty.note, t.muted, { weight: 600 });
      fields.forEach(
        (f, i) =>
          (b += text(
            countsX + ((i + 0.5) * countW) / 4,
            y,
            tr(['C', 'PR', 'R'][i], ['提交', 'PR', '审查'][i]),
            ty.note,
            colors[i],
            { anchor: 'middle', weight: 600 },
          )),
      );
      b += text(w - p, y, tr('Total', '合计'), ty.note, t.muted, { anchor: 'end', weight: 600 });
      y += g.group;
    }
    b +=
      '<defs>' +
      colors
        .map(
          (c, i) =>
            '<linearGradient id="collab-fill-' +
            i +
            '" x1="0" x2="0" y1="0" y2="1"><stop stop-color="' +
            c +
            '" stop-opacity=".75"/><stop offset="1" stop-color="' +
            c +
            '"/></linearGradient>',
        )
        .join('') +
      '</defs>';
    for (const r of rows) {
      const ls = split(r.repository, labelW / ty.label),
        base = y + ty.label;
      b += labelLines(ls, p, base, ty.label, t.ink, g.labelLead, { weight: 550 });
      const by = mobile ? base + (ls.length - 1) * g.labelLead + g.close : base - barH * 0.8;
      b += rect(barX, by, barW, barH, t.line, 0.1, barH / 2);
      for (let j = 1; j < 4; j++)
        b += line(
          barX + (barW * j) / 4,
          by - 3,
          barX + (barW * j) / 4,
          by + barH + 3,
          t.line,
          0.75,
          0.22,
        );
      let x = barX;
      fields.forEach(([k], i) => {
        const v = n(r[k]),
          bw = (barW * v) / max;
        if (v) b += rect(x, by, bw, barH, 'url(#collab-fill-' + i + ')', 0.97, Math.min(bw / 2, 2));
        x += bw;
      });
      if (mobile) {
        b += text(w - p, by + barH * 0.82, num(r.total), ty.label, t.ink, {
          anchor: 'end',
          weight: 650,
        });
        const yy = by + barH + ty.note + g.close;
        fields.forEach(([k, en, zh], i) => {
          const xx = p + (inner * i) / 3;
          b +=
            dot(xx + 4, yy - ty.note * 0.27, 3.5, colors[i]) +
            fitText(
              xx + 13,
              yy,
              tr(['Commits', 'PRs', 'Reviews'][i], zh) + ' ' + num(r[k]),
              ty.note,
              t.muted,
              inner / 3 - 16,
            );
        });
        y = yy + g.group;
      } else {
        fields.forEach(
          ([k], i) =>
            (b += text(countsX + ((i + 0.5) * countW) / 4, base, num(r[k]), ty.note, colors[i], {
              anchor: 'middle',
              weight: 550,
            })),
        );
        b += text(w - p, base, num(r.total), ty.label, t.ink, { anchor: 'end', weight: 650 });
        y = base + (ls.length - 1) * g.labelLead + g.group;
      }
      b += line(p, y, w - p, y, t.line, 0.65, 0.25);
      y += g.close;
    }
    y += ty.note + g.close;
    for (let j = 0; j <= 4; j++)
      b += text(barX + (barW * j) / 4, y, num(j * step), ty.small, t.muted, {
        anchor: j === 0 ? 'start' : j === 4 ? 'end' : 'middle',
      });
    return finish(title, y, b);
  }
  if (kind === 'knowledge') {
    const title = tr('Research topics by repository', '仓库与研究主题'),
      repos = D.repositories.source,
      selected = new Set(D.visualModel.selection.researchSignals),
      topics = D.researchSignals
        .filter((v) => selected.has(v.slug))
        .map((v) => {
          const memberships = new Set(v.repositories || []);
          return {
            v,
            memberships,
            signature: repos.map((r) => (memberships.has(r.name) ? '1' : '0')).join(''),
          };
        })
        .sort(
          (a, b) =>
            b.signature.localeCompare(a.signature) ||
            b.v.score - a.v.score ||
            a.v.slug.localeCompare(b.v.slug),
        ),
      nodes = new Map(D.platform.projectGraph.nodes.map((v) => [v.id, v]));
    let m = header(
        title,
        tr(
          'Filled cells show which repositories are linked to each topic.',
          '实心格表示研究主题与仓库的关联。',
        ),
      ),
      b = m.b,
      y = m.y + g.group;
    const legendCols = mobile ? 1 : 2,
      legendW = inner / legendCols;
    for (let i = 0; i < repos.length; i += legendCols) {
      const batch = repos.slice(i, i + legendCols),
        rows = batch.map((r) => ({
          r,
          tech: split(
            (nodes.get(r.name)?.technologies || []).join(' · '),
            (legendW - ty.note * 2) / ty.note,
          ),
        }));
      rows.forEach(({ r, tech }, j) => {
        const x = p + j * legendW;
        b +=
          dot(x + ty.note * 0.58, y + ty.note * 0.5, ty.note * 0.58, t.accent, 0.2) +
          text(x + ty.note * 0.58, y + ty.note * 0.83, String(i + j + 1), ty.note, t.ink, {
            anchor: 'middle',
            weight: 650,
          }) +
          fitText(x + ty.note * 1.65, y + ty.note, r.name, ty.label, t.ink, legendW - ty.note * 2, {
            weight: 600,
          });
        b += labelLines(
          tech,
          x + ty.note * 1.65,
          y + ty.note + g.noteLead,
          ty.note,
          t.muted,
          g.noteLead,
        );
      });
      y += ty.note + Math.max(1, ...rows.map((v) => v.tech.length)) * g.noteLead + g.close;
    }
    y += g.group;
    const labelW = inner * (mobile ? 0.36 : 0.4),
      scoreW = ty.note * 4.5,
      cellW = (inner - labelW - scoreW) / Math.max(1, repos.length),
      left = p + labelW;
    b += text(p, y + ty.note, tr('Research topic', '研究主题'), ty.note, t.muted, { weight: 600 });
    repos.forEach(
      (r, i) =>
        (b += text(left + cellW * (i + 0.5), y + ty.note, String(i + 1), ty.note, t.muted, {
          anchor: 'middle',
          weight: 650,
        })),
    );
    b += text(w - p, y + ty.note, tr('Weight', '权重'), ty.note, t.muted, {
      anchor: 'end',
      weight: 600,
    });
    y += ty.note + g.close;
    for (const [i, { v, memberships }] of topics.entries()) {
      const ls = split(v.slug.replace(/-/g, ' '), (labelW - g.close) / ty.label),
        rh = Math.max(g.labelLead * ls.length, ty.label + g.group),
        cy = y + rh / 2;
      if (i % 2 === 0) b += rect(p, y, inner, rh, t.line, 0.055, 4);
      b += labelLines(
        ls,
        p + 3,
        cy - ((ls.length - 1) * g.labelLead) / 2 + ty.label * 0.33,
        ty.label,
        t.ink,
        g.labelLead,
        { weight: 550 },
      );
      repos.forEach((r, j) => {
        const cx = left + cellW * (j + 0.5),
          radius = Math.min(cellW * 0.28, ty.label * 0.33);
        b += memberships.has(r.name)
          ? rect(
              cx - radius,
              cy - radius,
              2 * radius,
              2 * radius,
              t.accent,
              0.92,
              Math.min(4, radius * 0.3),
            )
          : rect(
              cx - radius,
              cy - radius,
              2 * radius,
              2 * radius,
              t.line,
              0.085,
              Math.min(4, radius * 0.3),
            );
      });
      b += text(w - p, cy + ty.note * 0.34, n(v.score).toFixed(2), ty.note, t.ink, {
        anchor: 'end',
        weight: 600,
      });
      y += rh;
    }
    y += ty.heading + g.section;
    m = measureText(
      d,
      l,
      y,
      tr('Technologies', '工程技术'),
      tr(
        'Number of source repositories associated with each technology.',
        '各项技术关联的源码仓库数量。',
      ),
    );
    b += m.b;
    y = m.y + g.close;
    const tech = D.platform.analytics.technologies,
      max = Math.max(1, ...tech.map((v) => v.count)),
      cols = mobile ? 1 : 2,
      cw = inner / cols,
      rh = ty.label + g.group;
    tech.forEach((v, i) => {
      const x = p + (i % cols) * cw,
        yy = y + Math.floor(i / cols) * rh + ty.label,
        tw = cw * 0.42,
        bw = cw - tw - ty.note * 2.5;
      b +=
        fitText(x, yy, v.name, ty.label, t.ink, tw - g.close) +
        rect(x + tw, yy - ty.note * 0.62, bw, ty.note * 0.56, t.line, 0.15, 4) +
        rect(x + tw, yy - ty.note * 0.62, (bw * v.count) / max, ty.note * 0.56, t.accent, 0.88, 4) +
        text(x + cw - g.close, yy, num(v.count), ty.note, t.muted, { anchor: 'end', weight: 600 });
    });
    y += Math.ceil(tech.length / cols) * rh;
    return finish(title, y, b);
  }
  if (kind !== 'evolution') throw Error('Unknown data panel ' + kind);
  const cur = D.contributions.current,
    prev = D.contributions.previous,
    days = cur.days,
    previous = prev.days,
    title = tr('Contribution history in 3D', '三维贡献历史');
  let m = header(
      title,
      tr(
        'A 3D calendar and animated path based on daily contributions.',
        '根据每日贡献记录绘制的三维日历与动态路径。',
      ),
    ),
    b = m.b,
    y = m.y + ty.number;
  const metrics = [
      ['total', 'Contributions', '贡献次数'],
      ['activeDays', 'Active days', '活跃天数'],
      ['longestStreak', 'Longest streak', '最长连续天数'],
      ['maxDay', 'Most in one day', '单日最高贡献'],
    ],
    cols = mobile ? 2 : 4,
    metricStep = ty.number + ty.label + g.close + g.noteLead + g.group;
  metrics.forEach(
    ([k, en, zh], i) =>
      (b += sectionMetric(
        d,
        p + (inner * ((i % cols) + 0.5)) / cols,
        y + Math.floor(i / cols) * metricStep,
        num(cur.summary[k]),
        tr(en, zh),
        tr('Previous ', '前期 ') + num(prev.summary[k]),
      )),
  );
  y += Math.ceil(metrics.length / cols) * metricStep - ty.number + g.group;
  const dayMs = 86400000,
    first = Date.parse(days[0]?.[0] || cur.from),
    last = Date.parse(days.at(-1)?.[0] || cur.to),
    span = Math.max(1, last - first),
    offset = (new Date(first).getUTCDay() + 6) % 7,
    previousOffset = (new Date(previous[0]?.[0] || prev.from).getUTCDay() + 6) % 7;
  const {
      cells,
      route,
      worldPath,
      weeks,
      maximum,
      bands,
      bandWeeks,
      monthMarkers,
      phases,
      travel,
      duration,
    } = contributionScene(days, cur.from, mobile),
    maxBoth = Math.max(maximum, ...previous.map((v) => n(v[1])));
  const az = mobile ? (12 * Math.PI) / 180 : (10 * Math.PI) / 180,
    el = (42 * Math.PI) / 180,
    ca = Math.cos(az),
    sa = Math.sin(az),
    ce = Math.cos(el),
    se = Math.sin(el);
  const project = ([x, z, h]) => [ca * x + sa * z, -sa * se * x + ca * se * z - ce * h];
  const vertices = cells.flatMap((v) =>
      [0, v.h].flatMap((h) =>
        [-0.46, 0.46].flatMap((a) => [-0.52, 0.52].map((c) => project([v.x + a, v.z + c, h]))),
      ),
    ),
    bounds = [...vertices, ...worldPath.map(project), ...monthMarkers.map((v) => project(v.world))],
    minX = Math.min(...bounds.map((v) => v[0])) - 0.9,
    maxX = Math.max(...bounds.map((v) => v[0])) + 0.9,
    minY = Math.min(...bounds.map((v) => v[1])) - 0.9,
    maxY = Math.max(...bounds.map((v) => v[1])) + 0.9;
  const scale = inner / (maxX - minX),
    sceneTop = y,
    sceneH = (maxY - minY) * scale,
    screen = (pt) => {
      const q = project(pt);
      return [p + (q[0] - minX) * scale, sceneTop + (q[1] - minY) * scale];
    };
  const pathPts = worldPath.map(screen),
    dist = [0];
  for (let i = 1; i < pathPts.length; i++)
    dist.push(
      dist.at(-1) +
        Math.hypot(pathPts[i][0] - pathPts[i - 1][0], pathPts[i][1] - pathPts[i - 1][1]),
    );
  const totalDistance = dist.at(-1) || 1,
    active = route.filter((v) => v.v?.count > 0);
  const routeTimes = new Map(route.map((v, i) => [v.index, phases[i]])),
    activeTimes = active.map((v) => routeTimes.get(v.index)),
    motionPath = 'M' + pathPts.map((v) => v.map(fmt).join(' ')).join(' L');
  const pal =
    theme === 'dark'
      ? {
          zero: '#3b4348',
          lo: '#4c716e',
          hi: '#9dd1b6',
          shade: '#203e3a',
          side: '#41685f',
          gold: '#ffdf9d',
          border: '#c5d5d2',
        }
      : {
          zero: '#e6ebeb',
          lo: '#c4ddd5',
          hi: '#4e8e78',
          shade: '#36695f',
          side: '#87b9a7',
          gold: '#9a6825',
          border: '#57766c',
        };
  const mix = (a, c, f) =>
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(
            parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(c.slice(i, i + 2), 16) * f,
          )
            .toString(16)
            .padStart(2, '0'),
        )
        .join(''),
    q = (v) => Math.max(0, Math.min(1, v)).toFixed(6);
  const scanVisibility = (start, end) => {
    if (start >= end || (start <= 0 && end >= 1)) return '';
    const points =
      start <= 0
        ? [[0, 'visible']]
        : [
            [0, 'hidden'],
            [start, 'visible'],
          ];
    if (end < 1) points.push([end, 'hidden']);
    points.push([1, end < 1 ? 'hidden' : 'visible']);
    return (
      '<animate attributeName="visibility" values="' +
      points.map((v) => v[1]).join(';') +
      '" keyTimes="' +
      points.map((v) => q(v[0])).join(';') +
      '" calcMode="discrete" dur="' +
      duration +
      's" repeatCount="indefinite"/>'
    );
  };
  b +=
    '<defs><radialGradient id="snakeBody" cx=".30" cy=".22" r=".85"><stop stop-color="#fff6db"/><stop offset=".32" stop-color="#e7c883"/><stop offset=".76" stop-color="#9c713d"/><stop offset="1" stop-color="#654829"/></radialGradient><radialGradient id="snakeHead" cx=".28" cy=".22" r=".9"><stop stop-color="#f9f6d9"/><stop offset=".36" stop-color="#d7e4a9"/><stop offset=".75" stop-color="#779677"/><stop offset="1" stop-color="#344b3e"/></radialGradient><path id="scanRoute" d="' +
    motionPath +
    '"/></defs><style>.static-scan{display:none}@media (prefers-reduced-motion:reduce){.moving-scan{display:none}.static-scan{display:inline}}</style>';
  cells.sort((a, c) => ca * a.z - sa * a.x - (ca * c.z - sa * c.x));
  for (const v of cells) {
    const f = Math.log1p(v.count) / Math.log1p(maximum),
      a = v.x - 0.46,
      c = v.x + 0.46,
      z = v.z - 0.52,
      k = v.z + 0.52,
      h = v.h,
      A = screen([a, z, h]),
      B = screen([c, z, h]),
      C = screen([c, k, h]),
      E = screen([a, k, h]),
      a0 = screen([a, z, 0]),
      c0 = screen([c, k, 0]),
      e0 = screen([a, k, 0]);
    const top = v.count ? mix(pal.lo, pal.hi, f) : pal.zero,
      side = v.count ? mix(top, pal.side, 0.5) : mix(top, pal.shade, 0.12),
      shadow = v.count ? mix(top, pal.shade, 0.66) : mix(top, pal.shade, 0.22);
    b +=
      '<g stroke="' +
      pal.border +
      '" stroke-opacity="' +
      (v.count ? 0.24 : 0.1) +
      '" stroke-width=".45" stroke-linejoin="round"><title>' +
      esc(v.dt + ' · ' + num(v.count)) +
      '</title>' +
      poly([A, E, e0, a0], shadow) +
      poly([E, C, c0, e0], side) +
      poly([A, B, C, E], top);
    if (v.count) {
      const start = routeTimes.get(v.index);
      b +=
        '<g class="moving-scan" visibility="' +
        (start === 0 ? 'visible' : 'hidden') +
        '">' +
        poly([A, B, C, E], pal.gold, 'fill-opacity=".47"') +
        scanVisibility(start, 1) +
        '</g>';
      const end = Math.min(1, start + 0.022);
      if (end > start)
        b +=
          '<g class="moving-scan" visibility="' +
          (start === 0 ? 'visible' : 'hidden') +
          '">' +
          poly([A, B, C, E], '#fff1bc', 'fill-opacity=".80"') +
          scanVisibility(start, end) +
          '</g>';
    }
    b += '</g>';
  }
  for (const v of monthMarkers) {
    const [x, yy] = screen(v.world);
    const label =
      l === 'zh'
        ? Number(v.month.slice(5)) + '月'
        : new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(
            new Date(v.month + '-01T00:00:00Z'),
          );
    b += text(x, yy + ty.small * 0.4, label, Math.min(ty.small, scale * 1.05), t.muted, {
      anchor: 'middle',
      weight: 550,
    });
  }
  const segmentLength = (totalDistance / Math.max(1, route.length)) * 0.82;
  // A continuous projected tube follows the shared lifted path. At each observed
  // cell its target length increases by one unit. Head, tube, absorption and
  // counters use the same phase, with no per-segment delayed loops.
  const L = totalDistance,
    steps = [],
    headSteps = [];
  let count = 0;
  for (let i = 0; i < route.length; i++) {
    const v = route[i],
      t = routeTimes.get(v.index),
      head = dist[v.pathIndex],
      isActive = Boolean(v.v?.count);
    headSteps.push({ t, head });
    if (i && isActive) {
      const prev = headSteps[i - 1],
        growStart = t - (t - prev.t) * 0.24;
      steps.push({ t: growStart, head: prev.head + (head - prev.head) * 0.76, count });
    }
    if (isActive) count++;
    steps.push({ t, head, count });
  }
  steps.push({ t: 1, head: L, count });
  headSteps.push({ t: 1, head: L });
  const dash = (v) => {
    const len = Math.min(v.head, segmentLength * (v.count + 1));
    return fmt(len) + ' ' + fmt(L * 2);
  };
  const dashAnimation =
    '<animate attributeName="stroke-dasharray" dur="' +
    duration +
    's" repeatCount="indefinite" keyTimes="' +
    steps.map((v) => q(v.t)).join(';') +
    '" values="' +
    steps.map(dash).join(';') +
    '"/>';
  const dashOffset = (v) =>
    fmt(-Math.max(0, v.head - Math.min(v.head, segmentLength * (v.count + 1))));
  const offsetAnimation =
    '<animate attributeName="stroke-dashoffset" dur="' +
    duration +
    's" repeatCount="indefinite" keyTimes="' +
    steps.map((v) => q(v.t)).join(';') +
    '" values="' +
    steps.map(dashOffset).join(';') +
    '"/>';
  const tube = (width, color, offset = 0, opacity = 1) =>
    '<use href="#scanRoute" xlink:href="#scanRoute" transform="translate(0 ' +
    fmt(offset) +
    ')" fill="none" stroke="' +
    color +
    '" stroke-width="' +
    fmt(width) +
    '" stroke-linejoin="round" stroke-linecap="round" opacity="' +
    opacity +
    '"/>';
  const radius = scale * 0.38;
  b +=
    '<g class="moving-scan" stroke-dasharray="' +
    dash(steps[0]) +
    '" stroke-dashoffset="' +
    dashOffset(steps[0]) +
    '">' +
    dashAnimation +
    offsetAnimation +
    tube(radius * 2.15, '#142019', radius * 0.4, 0.2) +
    tube(radius * 1.85, theme === 'dark' ? '#365648' : '#537b66') +
    tube(radius * 1.52, '#80aa91', -radius * 0.06) +
    tube(radius * 0.93, '#b4d6b9', -radius * 0.17) +
    tube(radius * 0.26, '#e4f3da', -radius * 0.36, 0.62) +
    '</g>';
  const motion =
    '<animateMotion begin="0s" dur="' +
    duration +
    's" repeatCount="indefinite" calcMode="linear" keyPoints="' +
    headSteps.map((v) => q(v.head / L)).join(';') +
    '" keyTimes="' +
    headSteps.map((v) => q(v.t)).join(';') +
    '" rotate="auto"><mpath href="#scanRoute" xlink:href="#scanRoute"/></animateMotion>';
  b +=
    '<g class="moving-scan"><ellipse rx="' +
    fmt(radius * 1.32) +
    '" ry="' +
    fmt(radius * 0.94) +
    '" fill="url(#snakeHead)" stroke="' +
    pal.border +
    '" stroke-opacity=".5" stroke-width=".6"/><ellipse cx="' +
    fmt(radius * 0.54) +
    '" cy="' +
    fmt(-radius * 0.45) +
    '" rx="' +
    fmt(radius * 0.15) +
    '" ry="' +
    fmt(radius * 0.14) +
    '" fill="#14251d"/><ellipse cx="' +
    fmt(radius * 0.54) +
    '" cy="' +
    fmt(radius * 0.45) +
    '" rx="' +
    fmt(radius * 0.15) +
    '" ry="' +
    fmt(radius * 0.14) +
    '" fill="#14251d"/>' +
    motion +
    '</g>';
  // Final static representation remains informative under reduced-motion settings.
  const final = steps.at(-1);
  b +=
    '<g class="static-scan"><use href="#scanRoute" xlink:href="#scanRoute" fill="none" stroke="#80aa91" stroke-width="' +
    fmt(radius * 1.75) +
    '" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="' +
    dash(final) +
    '" stroke-dashoffset="' +
    dashOffset(final) +
    '"/><circle cx="' +
    fmt(pathPts.at(-1)[0]) +
    '" cy="' +
    fmt(pathPts.at(-1)[1]) +
    '" r="' +
    fmt(radius) +
    '" fill="url(#snakeHead)"/></g>';
  y = sceneTop + sceneH + ty.note + g.fine;
  b +=
    text(p, y, days[0]?.[0] || '', ty.note, t.muted) +
    text(w - p, y, days.at(-1)?.[0] || '', ty.note, t.muted, { anchor: 'end' });
  y += ty.label + g.group;
  const statusY = y;
  let cumulative = 0;
  const counter = (count, sum) =>
    tr('Visited ', '已遍历 ') +
    num(count) +
    ' / ' +
    num(active.length) +
    tr(' active days · ', ' 个活跃日 · ') +
    num(sum) +
    tr(' contributions', ' 次贡献');
  let states = [{ start: 0, count: 0, sum: 0 }];
  active.forEach((v, i) => {
    cumulative += v.v.count;
    const state = { start: activeTimes[i], count: i + 1, sum: cumulative };
    if (state.start === 0) states[0] = state;
    else states.push(state);
  });
  // One exact counter timeline, not one independently animated visibility
  // channel per visited day. A fixed viewport shows the original label
  // position while the strip of discrete states advances on the scan clock.
  states = states.filter((v, i) => v.start < (states[i + 1]?.start ?? 1));
  const counterLabel = (v, baseline) =>
    fitText(w / 2, baseline, counter(v.count, v.sum), ty.label, t.ink, inner, {
      anchor: 'middle',
      weight: 600,
    });
  const rowHeight = Math.ceil(ty.label * 2),
    windowY = statusY - rowHeight * 0.75;
  const strip = states.map((v, i) => counterLabel(v, statusY + i * rowHeight)).join('');
  const counterMotion =
    states.length > 1
      ? '<animateTransform attributeName="transform" type="translate" calcMode="discrete" dur="' +
        duration +
        's" repeatCount="indefinite" keyTimes="' +
        [...states.map((v) => q(v.start)), q(1)].join(';') +
        '" values="' +
        [
          ...states.map((v, i) => '0 ' + -i * rowHeight),
          '0 ' + -(states.length - 1) * rowHeight,
        ].join(';') +
        '"/>'
      : '';
  b +=
    '<svg class="moving-scan" x="0" y="' +
    fmt(windowY) +
    '" width="' +
    w +
    '" height="' +
    rowHeight +
    '" viewBox="0 ' +
    fmt(windowY) +
    ' ' +
    w +
    ' ' +
    rowHeight +
    '" overflow="hidden"><g>' +
    counterMotion +
    strip +
    '</g></svg>';
  b +=
    '<g class="static-scan">' +
    counterLabel({ count: active.length, sum: cumulative }, statusY) +
    '</g>';
  y += g.noteLead + g.close;
  b += fitText(
    w / 2,
    y,
    tr(
      'Height ∝ log(1 + daily contributions) · one length unit per active day',
      '高度 ∝ log(1 + 日贡献量) · 每个活跃日增加一个长度单位',
    ),
    ty.note,
    t.muted,
    inner,
    { anchor: 'middle' },
  );
  y += g.noteLead;
  b += fitText(
    w / 2,
    y,
    tr(
      'The path moves faster through inactive days. Visited bars remain visible.',
      '动态路径加速经过无贡献日期，已访问柱体保留。',
    ),
    ty.note,
    t.muted,
    inner,
    { anchor: 'middle' },
  );
  y += ty.heading + g.section;
  m = measureText(
    d,
    l,
    y,
    tr('Contribution calendars', '贡献日历'),
    tr(
      'Both periods use actual weekdays and the same color scale.',
      '两个周期按实际星期排列，使用同一色阶。',
    ),
  );
  b += m.b;
  y = m.y + ty.label;
  const columns = Math.max(weeks, Math.ceil((previous.length + previousOffset) / 7)),
    left = p + ty.note * 2.1,
    right = w - p,
    step = (right - left) / Math.max(1, columns),
    size = Math.max(1, step - 1.4);
  for (const [i, series] of [days, previous].entries()) {
    b += text(
      p,
      y,
      tr(i ? 'Previous window' : 'Current window', i ? '上一周期' : '当前周期'),
      ty.label,
      t.ink,
      { weight: 600 },
    );
    y += g.group;
    series.forEach(([dt, v], j) => {
      const pos = j + (i ? previousOffset : offset),
        x = left + Math.floor(pos / 7) * step,
        yy = y + (pos % 7) * step;
      b +=
        '<rect x="' +
        fmt(x) +
        '" y="' +
        fmt(yy) +
        '" width="' +
        fmt(size) +
        '" height="' +
        fmt(size) +
        '" rx="' +
        fmt(size * 0.15) +
        '" fill="' +
        (v ? t.accent : t.line) +
        '" opacity="' +
        fmt(v ? 0.22 + (0.78 * Math.log1p(v)) / Math.log1p(maxBoth) : 0.13) +
        '"><title>' +
        esc(dt + ' · ' + num(v)) +
        '</title></rect>';
    });
    for (const j of [0, 2, 4, 6])
      b += text(
        p,
        y + j * step + size * 0.76,
        (l === 'zh'
          ? ['一', '二', '三', '四', '五', '六', '日']
          : ['M', 'T', 'W', 'T', 'F', 'S', 'S'])[j],
        Math.min(ty.small, Math.max(9, step * 0.8)),
        t.muted,
      );
    y += 7 * step + ty.note + g.close;
    b +=
      text(left, y, series[0]?.[0] || '', ty.note, t.muted) +
      text(right, y, series.at(-1)?.[0] || '', ty.note, t.muted, { anchor: 'end' });
    y += g.group + ty.label;
  }
  y += g.section;
  m = measureText(
    d,
    l,
    y,
    tr('Repository history and releases', '仓库历史与版本发布'),
    tr(
      'Creation dates, latest pushes and releases on the same timeline.',
      '同一时间轴上的仓库创建、最近推送与版本发布。',
    ),
  );
  b += m.b;
  y = m.y + g.close;
  const X = (dt) =>
      left + (right - left) * Math.max(0, Math.min(1, (Date.parse(dt) - first) / span)),
    releases = new Map();
  for (const r of D.releases) {
    if (!releases.has(r.repo)) releases.set(r.repo, []);
    releases.get(r.repo).push(r);
  }
  const rows = [...D.repositories.source].sort((a, c) => a.createdAt.localeCompare(c.createdAt));
  for (const r of rows) {
    const ls = split(r.name, inner / ty.label);
    b += labelLines(ls, p, y + ty.label, ty.label, t.ink, g.labelLead, { weight: 550 });
    y += ls.length * g.labelLead + g.close;
    b += line(left, y, right, y, t.line, 1, 0.24);
    if (Date.parse(r.pushedAt) >= first && Date.parse(r.createdAt) <= last + dayMs) {
      const a = X(r.createdAt),
        z = X(r.pushedAt);
      b += line(a, y, z, y, t.accent, 3, 0.9) + dot(a, y, 3.4, t.accent) + dot(z, y, 3.4, t.accent);
    }
    for (const v of releases.get(r.name) || []) {
      const qd = Date.parse(v.published_at);
      if (qd < first || qd > last + dayMs) continue;
      const x = X(v.published_at);
      b +=
        '<path d="M' +
        fmt(x) +
        ' ' +
        fmt(y - 6) +
        'l5 6 -5 6 -5 -6Z" fill="' +
        t.alt +
        '"><title>' +
        esc(v.tag + ' · ' + when(v.published_at)) +
        '</title></path>';
    }
    y += ty.note + g.close;
    b +=
      text(left, y, when(r.createdAt), ty.note, t.muted) +
      text(right, y, when(r.pushedAt), ty.note, t.muted, { anchor: 'end' });
    y += g.group;
  }
  y += ty.heading + g.section;
  m = measureText(
    d,
    l,
    y,
    tr('Events over time', '事件时间分布'),
    tr(
      'Recorded events only; not a complete push history.',
      '仅展示已记录事件，不代表完整推送历史。',
    ),
  );
  b += m.b;
  y = m.y;
  const events = new Map();
  for (const e of D.platform.events) {
    const qd = Date.parse(e.occurredAt);
    if (qd >= first && qd <= last + dayMs) {
      const k = Math.min(weeks - 1, Math.max(0, Math.floor(((qd - first) / dayMs + offset) / 7)));
      events.set(k, (events.get(k) || 0) + 1);
    }
  }
  const peak = Math.max(1, ...events.values()),
    height = ty.title * 1.5,
    ew = (right - left) / weeks;
  for (const [i, v] of events)
    b += rect(
      left + i * ew,
      y + height - (height * v) / peak,
      Math.max(1, ew - 1),
      (height * v) / peak,
      t.alt,
      0.9,
      1,
    );
  y += height;
  b += line(left, y, right, y, t.line, 1, 0.5);
  y += ty.note + g.close;
  b +=
    text(left, y, days[0]?.[0] || '', ty.note, t.muted) +
    text(right, y, days.at(-1)?.[0] || '', ty.note, t.muted, { anchor: 'end' });
  y += g.group;
  return finish(title, y, b);
}
