import {
  T,
  num,
  fmt,
  esc,
  svg,
  text,
  line,
  rect,
  dot,
  fitText,
  split,
  units,
  labelLines,
  measureText,
  sectionMetric,
  nextHeading,
  isometricCube,
  design,
  image,
} from '../svg/primitives.mjs';
import { grouped, detailLabel, repositoryTypes } from '../model.mjs';
import { renderDataPanel, activityComparison } from './analytics.mjs';
export function createPanelRenderer(model, assets) {
  const { D, I, R, P, observedHistory, workGroups } = model,
    { png, readJson } = assets;
  let starHistory;
  async function worksArt(l, theme, mobile) {
    const d = design(theme, mobile, 'systems'),
      { w, p, t, ty, g, inner } = d,
      groups = workGroups(l).flatMap((group) =>
        group.kind === 'project'
          ? repositoryTypes.flatMap(([kind, en, zh]) => {
              const items = group.items.filter((v) => v.repositoryClass === kind);
              return items.length ? [{ kind, label: T(l, en, zh), items }] : [];
            })
          : [group],
      );
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Public projects and research', '公开项目与研究成果'),
      T(
        l,
        'Each module is a public resource. Lines connect similar repositories.',
        '每个模块代表一项公开成果，连线表示仓库之间的相似性。',
      ),
    );
    let y = m.y,
      b = m.b;
    if (!groups.length) return svg(w, Math.ceil(y + g.close), T(l, 'Public works', '公开成果'), b);
    const iw = inner,
      ih = iw * 0.68;
    b += image(await png('works', theme), p, y, iw, ih);
    y += ih + g.close;
    b += fitText(
      w / 2,
      y + ty.note,
      T(l, 'Lines show similarity, not dependencies.', '连线表示相似性，而非依赖关系。'),
      ty.note,
      t.muted,
      inner,
      { anchor: 'middle' },
    );
    y += ty.note + g.group;
    const colors = {
      publication: '#987bb9',
      original: '#689785',
      forked: '#7796b2',
      infrastructure: '#919f70',
      project: '#689785',
      model: '#7796b2',
      dataset: '#b49368',
      space: '#b58191',
      writing: '#919f70',
    };
    const cols = mobile ? 2 : Math.min(3, groups.length),
      cw = inner / cols,
      step = ty.number + g.labelLead + g.group;
    groups.forEach((v, i) => {
      const cx = p + cw * ((i % cols) + 0.5),
        yy = y + ty.number + Math.floor(i / cols) * step;
      const n = num(v.items.length);
      b += dot(
        cx - ty.number * 1.04,
        yy - ty.number * 0.34,
        ty.note * 0.23,
        colors[v.kind] || t.accent,
      );
      b += text(cx, yy, n, ty.number, t.ink, { anchor: 'middle', weight: 650 });
      b += fitText(cx, yy + g.labelLead, v.label, ty.label, t.muted, cw - g.close, {
        anchor: 'middle',
      });
    });
    y += Math.ceil(groups.length / cols) * step;
    y += ty.number + g.group;
    const inventory = [
      [I.publicRepos, 'Public repositories', '公开仓库'],
      [D.repositories.totals.repos, 'Source repositories', '源仓库'],
      [D.repositories.totals.active30, 'Active source repos · 30 days', '近30天活跃源仓库'],
      [P.analytics.shipping.releases365, 'Releases · past year', '近一年版本发布'],
    ];
    const mc = mobile ? 2 : 4,
      ms = ty.number + g.labelLead + g.group;
    inventory.forEach(
      ([v, en, zh], i) =>
        (b += sectionMetric(
          d,
          p + (inner * ((i % mc) + 0.5)) / mc,
          y + Math.floor(i / mc) * ms,
          num(v),
          T(l, en, zh),
        )),
    );
    y += Math.ceil(inventory.length / mc) * ms - ty.number;
    return svg(w, Math.ceil(y + g.close), T(l, 'Public works', '公开成果'), b);
  }

  async function impact(l, theme, mobile, timeline = false) {
    const d = design(theme, mobile, 'impact'),
      { w, p, t, ty, g, inner } = d,
      tot = D.repositories.totals,
      history = (starHistory ??= D.stars.history.slice().sort((a, b) => a.date.localeCompare(b.date)));
    const metrics = [
      ['Stars', '星标', tot.stars],
      ['Forks', '派生', tot.forks],
      ['Watchers', '订阅', P.analytics.adoption.subscribers],
    ];
    let y = ty.number + g.close,
      b = '';
    if (!timeline) {
    metrics.forEach(
      ([en, zh, v], i) =>
        (b += sectionMetric(d, p + (inner * (i + 0.5)) / 3, y, num(v), T(l, en, zh))),
    );
    y += ty.label + g.close + g.group;
    y += ty.heading + g.group;
    // Exact counts, encoded by axonometric solid columns with distinct shapes.
    const head = measureText(
      d,
      l,
      y,
      T(l, 'Repository stars, forks and watchers', '仓库星标、派生与订阅'),
      T(
        l,
        'Bar height shows the count; labels give the exact values.',
        '高度表示数量，标签给出具体数值。',
      ),
    );
    b += head.b;
    y = head.y;
    const groups = mobile ? 2 : 3,
      gap = g.gutter,
      cardW = (inner - (groups - 1) * gap) / groups;
    const measures = [
      ['stars', 'Stars', '星标'],
      ['forks', 'Forks', '派生'],
      ['subscribers', 'Watch', '订阅'],
    ];
    const maxCount = Math.max(1, ...R.flatMap((r) => measures.map(([k]) => Number(r[k] || 0)))),
      height = mobile ? 90 : 110;
    for (let i = 0; i < R.length; i += groups) {
      const group = R.slice(i, i + groups),
        items = group.map((r, j) => ({
          r,
          x: w / 2 + (j - (group.length - 1) / 2) * (cardW + gap),
          names: split(r.name, (cardW - 12) / ty.label),
        }));
      const namesH = Math.max(...items.map((v) => v.names.length)) * g.labelLead,
        base = y + namesH + height + g.group;
      for (const { r, x, names } of items) {
        b += labelLines(names, x, y + ty.label, ty.label, t.ink, g.labelLead, {
          anchor: 'middle',
          weight: 600,
        });
        for (const [j, [k, en, zh]] of measures.entries()) {
          const xx = x + (j - 1) * cardW * 0.3,
            v = Number(r[k] || 0),
            h = (height * v) / maxCount,
            yy = base - h;
          if (v && j === 0) b += isometricCube(xx, yy, 15, 7, h, t);
          if (v && j === 1)
            b +=
              '<g stroke="' +
              t.line +
              '" stroke-width=".75"><path d="M' +
              fmt(xx - 14) +
              ' ' +
              fmt(yy) +
              'V' +
              fmt(base) +
              ' A14 6 0 0 0 ' +
              fmt(xx + 14) +
              ' ' +
              fmt(base) +
              'V' +
              fmt(yy) +
              'Z" fill="' +
              t.accent +
              '"/><ellipse cx="' +
              fmt(xx) +
              '" cy="' +
              fmt(yy) +
              '" rx="14" ry="6" fill="' +
              t.strong +
              '"/></g>';
          if (v && j === 2)
            b +=
              '<path d="M' +
              fmt(xx) +
              ' ' +
              fmt(yy) +
              'L' +
              fmt(xx + 14) +
              ' ' +
              fmt(base) +
              'L' +
              fmt(xx) +
              ' ' +
              fmt(base + 7) +
              'L' +
              fmt(xx - 14) +
              ' ' +
              fmt(base) +
              'Z" fill="' +
              t.alt +
              '" stroke="' +
              t.line +
              '" stroke-width=".8"/>';
          if (!v) b += line(xx - 12, base, xx + 12, base, t.line, 0.8, 0.5);
          b +=
            text(xx, base + ty.label + g.close, num(v), ty.label, t.ink, {
              anchor: 'middle',
              weight: 600,
            }) +
            text(xx, base + ty.label + g.close + g.noteLead, T(l, en, zh), ty.small, t.muted, {
              anchor: 'middle',
            });
        }
      }
      y = base + ty.label + g.close + g.noteLead + g.group;
    }
    }
    if (timeline && history.length) {
      y = ty.heading + g.close;
      const h = measureText(
        d,
        l,
        y,
        T(l, 'Star history', '星标历史'),
        T(l, 'Each point is a recorded count.', '每个点对应一次实际记录。'),
      );
      b += h.b;
      y = h.y + ty.note + g.close;
      const left = p + ty.note * 2.8,
        right = w - p - 8,
        top = y,
        bottom = y + (mobile ? 126 : 105),
        max = Math.max(1, ...history.map((v) => v.total)),
        first = Date.parse(history[0].date),
        last = Date.parse(history.at(-1).date),
        X = (v) =>
          last === first
            ? (left + right) / 2
            : left + ((right - left) * (Date.parse(v) - first)) / (last - first),
        Y = (v) => bottom - ((bottom - top) * v) / max;
      for (const v of [0, max])
        b +=
          line(left, Y(v), right, Y(v), t.line, 0.8, 0.36) +
          text(left - 7, Y(v) + ty.note * 0.34, num(v), ty.note, t.muted, { anchor: 'end' });
      for (const v of history) {
        b +=
          '<circle cx="' +
          fmt(X(v.date)) +
          '" cy="' +
          fmt(Y(v.total)) +
          '" r="4.4" fill="' +
          t.accent +
          '"><title>' +
          esc(v.date + ' · ' + num(v.total)) +
          '</title></circle>';
        b += text(X(v.date), Y(v.total) - g.close, num(v.total), ty.note, t.ink, {
          anchor: 'middle',
          weight: 600,
        });
      }
      b += text(left, bottom + ty.note + g.close, history[0].date, ty.note, t.muted);
      if (history.length > 1)
        b += text(right, bottom + ty.note + g.close, history.at(-1).date, ty.note, t.muted, {
          anchor: 'end',
        });
      y = bottom + ty.note + g.close + g.group;
    }
    return svg(
      w,
      Math.ceil(y + g.close),
      timeline ? T(l, 'Star history', '星标历史') : T(l, 'Repository impact', '仓库影响'),
      b,
    );
  }
  async function sourceCompositionArt(l, theme, mobile) {
    const d = design(theme, mobile, 'systems'),
      { w, p, t, ty, g, inner } = d,
      langs = D.languages;
    const h = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Programming languages', '编程语言'),
      T(
        l,
        'Source bytes by language, as reported by GitHub.',
        '按 GitHub 统计的源码字节数计算各语言占比。',
      ),
    );
    let b = h.b,
      y = h.y;
    const iw = Math.min(inner, mobile ? 540 : 740),
      ih = iw * 0.68;
    b += image(await png('composition', theme), (w - iw) / 2, y, iw, ih);
    y += ih + g.close;
    const barHeight = Math.max(9, ty.note * 0.55),
      palette = D.visualModel.languageColorAuthority?.colors || {};
    let cursor = p;
    for (const v of langs) {
      const bw = (inner * Number(v.percent)) / 100;
      b += rect(cursor, y, bw, barHeight, palette[v.name] || t.accent, 0.95, 0);
      cursor += bw;
    }
    y += barHeight + ty.label + g.close;
    const cols = mobile ? 2 : 3,
      cw = inner / cols;
    for (const [i, v] of langs.entries()) {
      const xx = p + (i % cols) * cw,
        yy = y + Math.floor(i / cols) * g.labelLead;
      b +=
        fitText(xx, yy, v.name, ty.label, t.ink, cw - ty.label * 3.4) +
        text(xx + cw - 9, yy, Number(v.percent).toFixed(2) + '%', ty.note, t.muted, {
          anchor: 'end',
        });
    }
    y += Math.max(0, Math.ceil(langs.length / cols) - 1) * g.labelLead + g.close;
    return svg(w, Math.ceil(y), T(l, 'Programming languages', '编程语言'), b);
  }

  function topicAtlas(rows, l, theme, mobile) {
    const d = design(theme, mobile, 'knowledge'),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      detailLabel(l, 'knowledge'),
      T(
        l,
        'Topics are grouped by the repositories they share. Marker size shows topic weight.',
        '按主题所属仓库分组，标记大小表示主题权重。',
      ),
    );
    let y = m.y,
      b = m.b;
    const max = Math.max(1, ...D.researchSignals.map((v) => v.score));
    for (const [key, group] of grouped(rows, (v) => v.repositories.slice().sort().join(' · '))) {
      const names = split(key, inner / ty.note);
      b += labelLines(names, w / 2, y + ty.note, ty.note, t.muted, ty.note + 4, {
        anchor: 'middle',
        weight: 600,
      });
      y += names.length * g.noteLead + g.close;
      const cols = mobile ? 2 : 3,
        cw = inner / cols;
      for (let i = 0; i < group.length; i += cols) {
        const band = group.slice(i, i + cols),
          labels = band.map((v) => split(v.slug.replace(/-/g, ' '), (cw - 14) / ty.label)),
          height =
            Math.max(...labels.map((v) => v.length)) * g.labelLead + g.noteLead + 2 * g.group + 28;
        for (const [j, v] of band.entries()) {
          const x = w / 2 + (j - (band.length - 1) / 2) * cw,
            r = 8 + 19 * Math.sqrt(v.score / max);
          b +=
            '<ellipse cx="' +
            fmt(x) +
            '" cy="' +
            fmt(y + 27) +
            '" rx="' +
            fmt(r + 12) +
            '" ry="' +
            fmt((r + 12) * 0.4) +
            '" fill="none" stroke="' +
            t.line +
            '" stroke-width=".8" transform="rotate(-17 ' +
            fmt(x) +
            ' ' +
            fmt(y + 27) +
            ')"/>';
          b +=
            dot(x + 2, y + 29, r, t.line, 0.32) +
            dot(x, y + 26, r, t.accent, 0.85) +
            dot(x - r * 0.28, y + 26 - r * 0.3, r * 0.3, t.strong, 0.65);
          b += labelLines(labels[j], x, y + 63, ty.label, t.ink, g.labelLead, {
            anchor: 'middle',
            weight: 550,
          });
          b += text(
            x,
            y + 63 + labels[j].length * g.labelLead,
            Number(v.score).toFixed(2),
            ty.note,
            t.muted,
            { anchor: 'middle' },
          );
        }
        y += height + g.fine;
      }
      y += g.close;
      y += g.group;
    }
    return svg(w, Math.ceil(y), detailLabel(l, 'knowledge'), b);
  }

  function dependencyMosaic(rows, l, theme, mobile) {
    const d = design(theme, mobile, 'systems'),
      { w, p, t, ty, g, inner } = d,
      { r, tokens, declarations } = rows[0];
    const m = measureText(
      d,
      l,
      ty.heading + 15,
      r.name,
      T(
        l,
        'Dependencies listed in project files, grouped by ecosystem.',
        '按技术生态展示项目文件中声明的依赖。',
      ),
    );
    let y = m.y,
      b = m.b;
    const byEcosystem = new Map();
    const observed = new Set();
    for (const v of declarations) {
      if (!byEcosystem.has(v.ecosystem)) byEcosystem.set(v.ecosystem, new Set());
      byEcosystem.get(v.ecosystem).add(v.name);
      observed.add(v.name);
    }
    const other = tokens.filter((v) => !observed.has(v));
    if (other.length) byEcosystem.set('', new Set(other));
    for (const [ecosystem, names] of byEcosystem) {
      const label =
        ecosystem === 'oci'
          ? T(l, 'OCI images', 'OCI 镜像')
          : ecosystem || T(l, 'Other dependencies', '其他依赖');
      b += text(p, y + ty.note, label, ty.note, t.muted, { weight: 650 });
      y += ty.note + g.close;
      const words = [...names].sort().map((v) => ({
        v,
        width: Math.min(inner, Math.max(ty.label * 3, units(v) * ty.label + 2 * g.close)),
      }));
      const bands = [];
      let band = [],
        used = 0;
      for (const v of words) {
        if (band.length && used + v.width + g.inline > inner) {
          bands.push(band);
          band = [];
          used = 0;
        }
        band.push(v);
        used += v.width + g.inline;
      }
      if (band.length) bands.push(band);
      for (const row of bands) {
        const total = row.reduce((a, v) => a + v.width, 0) + (row.length - 1) * g.inline;
        let x = (w - total) / 2;
        for (const v of row) {
          const h = ty.label + 2 * g.close;
          b +=
            '<path d="M' +
            fmt(x) +
            ' ' +
            fmt(y + 7) +
            'l8 -7 H' +
            fmt(x + v.width - 8) +
            'l8 7 V' +
            fmt(y + h - 7) +
            'l-8 7 H' +
            fmt(x + 8) +
            'l-8 -7Z" fill="' +
            t.quiet +
            '" stroke="' +
            t.line +
            '" stroke-width=".7" opacity=".8"/>';
          b += fitText(x + v.width / 2, y + h * 0.67, v.v, ty.label, t.ink, v.width - 16, {
            anchor: 'middle',
          });
          x += v.width + g.inline;
        }
        y += ty.label + 2 * g.close + g.inline;
      }
      y += g.close;
    }
    if (!tokens.length) {
      b += text(
        w / 2,
        y + ty.note,
        T(l, 'No dependencies found', '未发现依赖项'),
        ty.note,
        t.muted,
        { anchor: 'middle' },
      );
      y += ty.note + 30;
    }
    return svg(w, Math.ceil(y + g.close), r.name, b);
  }
  function detailArt(id, rows, l, theme, mobile) {
    return id === 'knowledge'
      ? topicAtlas(rows, l, theme, mobile)
      : dependencyMosaic(rows, l, theme, mobile);
  }
  function healthArt(l, theme, mobile) {
    const d = design(theme, mobile, 'health'),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Workflow status', '工作流状态'),
      T(l, 'Recorded workflow runs in public repositories.', '公开仓库的工作流运行记录。'),
    );
    let y = m.y + ty.number,
      b = m.b;
    const H = P.analytics.workflowHealth;
    const values = [
      [num(H.repositoriesObserved), 'Repositories with CI', '使用 CI 的仓库'],
      [num(H.completed), 'Completed runs', '已完成运行'],
      [num(H.successes), 'Successful', '成功'],
      [num(H.failures), 'Failed', '失败'],
      [num(Math.max(0, H.completed - H.successes - H.failures)), 'Other outcomes', '其他结果'],
      [
        H.successRate == null ? '—' : (100 * H.successRate).toFixed(1) + '%',
        'Success rate',
        '成功率',
      ],
    ];
    const mc = mobile ? 2 : 3,
      step = ty.number + ty.label + g.close + g.group;
    values.forEach(
      ([v, en, zh], i) =>
        (b += sectionMetric(
          d,
          p + (inner * ((i % mc) + 0.5)) / mc,
          y + Math.floor(i / mc) * step,
          v,
          T(l, en, zh),
        )),
    );
    y +=
      Math.ceil(values.length / mc) * step -
      ty.number -
      g.group +
      Math.ceil(ty.label * 0.25) +
      g.close;
    return svg(w, Math.ceil(y), T(l, 'Workflow status', '工作流状态'), b);
  }

  function typedRelations(l, theme, mobile) {
    const d = design(theme, mobile, 'relations'),
      { w, p, t, ty, g, inner } = d;
    const counts = new Map();
    for (const edge of P.projectGraph.dependencyDeclarations) {
      if (!counts.has(edge.target)) counts.set(edge.target, new Set());
      counts.get(edge.target).add(edge.source);
    }
    const shared = [...counts]
      .filter(([, sources]) => sources.size > 1)
      .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Shared dependencies', '共同依赖'),
      T(
        l,
        'Packages listed by multiple repositories, not calls between them.',
        '多个仓库共同声明的依赖包，不表示仓库间调用。',
      ),
    );
    let y = m.y,
      b = m.b;
    if (!shared.length) {
      b += text(
        w / 2,
        y + ty.note,
        T(l, 'No shared dependencies found', '未发现共同依赖'),
        ty.note,
        t.muted,
        { anchor: 'middle' },
      );
      y += ty.note + g.group;
    }
    for (const [key, sources] of shared) {
      const labs = split([...sources].sort().join(' · '), inner / ty.note);
      b += fitText(p, y + ty.label, key, ty.label, t.ink, inner, { weight: 600 });
      y += ty.label + g.close;
      b += labelLines(labs, p, y + ty.note, ty.note, t.muted, g.noteLead);
      y += labs.length * g.noteLead + g.close;
      y += g.group;
    }
    for (const edge of P.projectGraph.repositoryDependencies) {
      const ls = split(edge.source + ' → ' + edge.target + ' · ' + edge.package, inner / ty.label);
      b += labelLines(ls, p, y + ty.label, ty.label, t.ink, g.labelLead);
      y += ls.length * g.labelLead + g.close;
    }
    return svg(w, Math.ceil(y + g.close), T(l, 'Shared dependencies', '共同依赖'), b);
  }

  async function theoryAtlas(l, theme, mobile) {
    const d = design(theme, mobile, 'knowledge'),
      { w, p, t, ty, g, inner } = d;
    const layers = [
      {
        key: 'engineering',
        name: T(l, 'Engineering', '工程'),
        terms: [
          T(l, 'Intelligent agents', '智能体'),
          T(l, 'Communications', '通信'),
          T(l, 'Electronic systems', '电子系统'),
          T(l, 'Software', '软件工程'),
        ],
      },
      {
        key: 'science',
        name: T(l, 'Science', '科学'),
        terms: [
          T(l, 'Dynamics', '动力学'),
          T(l, 'Information', '信息'),
          T(l, 'Computation', '计算'),
          T(l, 'Control', '控制'),
        ],
      },
      {
        key: 'mathematics',
        name: T(l, 'Mathematics', '数学'),
        terms: [
          T(l, 'Algebra', '代数'),
          T(l, 'Analysis', '分析'),
          T(l, 'Geometry', '几何'),
          T(l, 'Probability', '概率'),
        ],
      },
    ];
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Mathematics, science and engineering', '数学、科学与工程'),
      T(
        l,
        'Mathematical structures, scientific models and engineering applications.',
        '从数学结构到科学模型，再到工程应用。',
      ),
    );
    let y = m.y,
      b = m.b;
    const anchors = await readJson('assets/atelier/theory-anchors.json'),
      iw = inner,
      ih = iw * 0.86;
    b += image(await png('theory', theme), p, y, iw, ih);
    for (const layer of layers) {
      const positions = layer.terms.map((term, j) => ({
        term,
        pos: anchors['theory:' + layer.key + ':' + j],
      }));
      for (const { term, pos } of positions) {
        const x = p + iw * pos[0],
          yy = y + ih * pos[1] + ty.note * 0.92;
        b += fitText(x, yy, term, ty.small, t.ink, iw * 0.225, {
          anchor: 'middle',
          weight: 550,
          halo: theme === 'dark' ? '#0d1117' : '#ffffff',
        });
      }
      const ly = y + ih * Math.max(...positions.map((v) => v.pos[1])) + ty.note * 2.05;
      b += fitText(w / 2, ly, layer.name, ty.note, t.accent, inner, {
        anchor: 'middle',
        weight: 650,
        halo: theme === 'dark' ? '#0d1117' : '#ffffff',
      });
    }
    y += ih + g.close;
    return svg(w, Math.ceil(y + g.close), T(l, 'Knowledge structure', '知识结构'), b);
  }

  function sourceReferencePanel(l, theme, mobile, node) {
    const d = design(theme, mobile, 'systems'),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Source code structure', '源码结构'),
      T(
        l,
        'Resolved module references between top-level directories, not runtime calls.',
        '顶层目录之间已解析的模块引用，不表示运行时调用。',
      ),
    );
    let y = m.y,
      b = m.b;
    if (node.references) {
      const ref = node.references;

      const names = [...new Set(ref.partitions.flatMap((v) => [v.source, v.target]))];
      const coverage = Object.entries(ref.languages).map(
        ([lang, v]) =>
          lang + ' ' + num((v.files || 0) - (v.unparsed || 0)) + '/' + num(v.files || 0),
      );
      const total = Object.values(ref.languages).reduce((a, v) => a + (v.references || 0), 0);
      const resolved = Object.values(ref.languages).reduce((a, v) => a + (v.resolved || 0), 0);
      b += fitText(p, y + ty.label, node.id, ty.label, t.ink, inner, { weight: 650 });
      y += ty.label + g.close;
      const notes = split(
        coverage.join(' · ') +
          ' · ' +
          num(resolved) +
          '/' +
          num(total) +
          ' ' +
          T(l, 'resolved references', '已解析引用'),
        inner / ty.note,
      );
      b += labelLines(notes, p, y + ty.note, ty.note, t.muted, g.noteLead);
      y += notes.length * g.noteLead + g.close;
      if (names.length) {
        const byPair = new Map();
        for (const e of ref.partitions) {
          const key = e.source + '\0' + e.target;
          byPair.set(key, (byPair.get(key) || 0) + e.count);
        }
        const mx = Math.max(1, ...byPair.values());
        const rail = Math.min(
          inner * 0.38,
          Math.max(...names.map((s) => units(s) * ty.note)) + g.close,
        );
        const size = Math.min((inner - rail) / names.length, ty.label * 1.2);
        const left = p + Math.max(rail, (inner - names.length * size + rail) / 2),
          top = y;
        for (const [i, a] of names.entries()) {
          b += fitText(
            left - g.fine,
            top + (i + 0.73) * size,
            a,
            Math.min(ty.note, size * 0.7),
            t.muted,
            rail - g.fine,
            { anchor: 'end' },
          );
          for (const [j, z] of names.entries()) {
            const v = byPair.get(a + '\0' + z) || 0,
              x = left + j * size,
              yy = top + i * size;
            b +=
              '<rect x="' +
              fmt(x) +
              '" y="' +
              fmt(yy) +
              '" width="' +
              fmt(Math.max(1, size - 2)) +
              '" height="' +
              fmt(Math.max(1, size - 2)) +
              '" rx="2" fill="' +
              (v ? t.accent : t.line) +
              '" opacity="' +
              fmt(v ? 0.23 + 0.77 * Math.sqrt(v / mx) : 0.12) +
              '"><title>' +
              esc(a + ' → ' + z + ' · ' + num(v)) +
              '</title></rect>';
            if (v && size >= ty.small * 1.2)
              b += text(
                x + size / 2,
                yy + size * 0.68,
                num(v),
                Math.min(ty.small, size * 0.46),
                t.ink,
                { anchor: 'middle', weight: 600 },
              );
          }
        }
        y += names.length * size + g.close;
        for (const [i, n] of names.entries())
          b += fitText(
            left + (i + 0.5) * size,
            y + ty.small,
            String(i + 1),
            Math.min(ty.small, size * 0.6),
            t.muted,
            size,
            { anchor: 'middle' },
          );
        y += ty.small + g.close;
        for (const ls of [
          split(
            T(l, 'Columns (targets): ', '列（目标）：') +
              names.map((n, i) => i + 1 + ' ' + n).join(' · '),
            inner / ty.note,
          ),
        ]) {
          b += labelLines(ls, p, y + ty.note, ty.note, t.muted, g.noteLead);
          y += ls.length * g.noteLead + g.close;
        }
      } else {
        b += text(
          p,
          y + ty.note,
          T(l, 'No resolved references between directories', '未解析到跨目录引用'),
          ty.note,
          t.muted,
        );
        y += ty.note + g.close;
      }
      y += g.group;
    }
    if (!node.references) {
      b += text(
        w / 2,
        y + ty.note,
        T(l, 'Source code scan unavailable', '暂无源码扫描结果'),
        ty.note,
        t.muted,
        { anchor: 'middle' },
      );
      y += ty.note + g.close;
    }
    return svg(w, Math.ceil(y + g.close), T(l, 'Module references', '模块引用关系'), b);
  }
  function historyOverview(l, theme, mobile, kind = 'repositories') {
    const domain = kind === 'community' ? 'impact' : kind === 'topics' ? 'knowledge' : 'evolution';
    const title = kind === 'community' ? T(l, 'Community history', '社区历史') : kind === 'topics' ? T(l, 'Research topic history', '研究主题历史') : T(l, 'Project history', '项目发展历史');
    const d = design(theme, mobile, domain),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      title,
      T(l, 'Recorded values on a shared timeline.', '同一时间轴上的实际记录。'),
    );
    let y = m.y,
      b = m.b;
    const fields = kind === 'community'
      ? [['followers', 'Followers', '关注者']]
      : kind === 'topics'
        ? [['topicCount', 'Research topics', '研究主题'], ['languageCount', 'Languages', '编程语言']]
        : [['repos', 'Source repositories', '源码仓库'], ['releases', 'Releases', '版本发布']];
    const history = observedHistory.filter((v) => Number.isFinite(Date.parse(v.date)));
    if (!history.length)
      return svg(w, Math.ceil(y + g.close), title, b);
    const first = Date.parse(history[0].date),
      last = Date.parse(history.at(-1).date),
      span = Math.max(1, last - first);
    const left = p + ty.note * 3.0,
      right = w - p - ty.note * 2.8,
      height = ty.title * 1.25;
    const X = (v) =>
      first === last
        ? (left + right) / 2
        : left + ((right - left) * (Date.parse(v) - first)) / span;
    for (const [key, en, zh] of fields) {
      const samples = history.filter((v) => Number.isFinite(v[key]));
      if (!samples.length) continue;
      const max = Math.max(1, ...samples.map((v) => v[key])),
        latest = samples.at(-1)[key];
      b += text(p, y + ty.label, T(l, en, zh), ty.label, t.ink, { weight: 600 });
      b += text(w - p, y + ty.label, num(latest), ty.title, t.accent, {
        anchor: 'end',
        weight: 650,
      });
      y += ty.label + g.close + g.fine;
      const top = y,
        bottom = y + height;
      b +=
        line(left, top, right, top, t.line, 1, 0.25) +
        line(left, bottom, right, bottom, t.line, 1, 0.35);
      b += text(left - g.close, top + ty.small * 0.3, num(max), ty.small, t.muted, {
        anchor: 'end',
      });
      b += text(left - g.close, bottom, num(0), ty.small, t.muted, { anchor: 'end' });
      for (const v of samples) {
        const x = X(v.date),
          yy = bottom - (height * v[key]) / max;
        b +=
          '<circle cx="' +
          fmt(x) +
          '" cy="' +
          fmt(yy) +
          '" r="3.5" fill="' +
          t.accent +
          '"><title>' +
          esc(v.date + ' · ' + num(v[key])) +
          '</title></circle>';
      }
      y = bottom + g.group + g.close;
    }
    const axis = y - g.fine;
    b += line(left, axis, right, axis, t.line, 0.85, 0.6);
    b += text(left, axis + ty.note + g.close, history[0].date, ty.note, t.muted);
    if (history.length > 1)
      b += text(right, axis + ty.note + g.close, history.at(-1).date, ty.note, t.muted, {
        anchor: 'end',
      });
    y = axis + ty.note + g.group + g.close;
    if (kind !== 'repositories' || !R.length) return svg(w, Math.ceil(y), title, b);
    y += g.section;
    const lifecycleHeader = measureText(
      d,
      l,
      y,
      T(l, 'Repository history and releases', '仓库历史与版本发布'),
      T(l, 
        'Creation dates, latest pushes and releases on the same timeline.',
        '同一时间轴上的仓库创建、最近推送与版本发布。',
      ),
    );
    b += lifecycleHeader.b;
    y = lifecycleHeader.y + g.close;
    const dates = [...R.flatMap((r) => [r.createdAt, r.pushedAt]), ...D.releases.map((v) => v.published_at)].map(Date.parse).filter(Number.isFinite);
    const start = Math.min(...dates), end = Math.max(...dates);
    const lifetime = Math.max(1, end - start);
    const timelineX = (dt) => left + (right - left) * ((Date.parse(dt) - start) / lifetime),
      releases = new Map();
    for (const r of D.releases) {
      if (!releases.has(r.repo)) releases.set(r.repo, []);
      releases.get(r.repo).push(r);
    }
    const rows = [...R].sort((a, c) => a.createdAt.localeCompare(c.createdAt));
    for (const r of rows) {
      const ls = split(r.name, inner / ty.label);
      b += labelLines(ls, p, y + ty.label, ty.label, t.ink, g.labelLead, { weight: 550 });
      y += ls.length * g.labelLead + g.close;
      b += line(left, y, right, y, t.line, 1, 0.24);
      if (Number.isFinite(Date.parse(r.pushedAt)) && Number.isFinite(Date.parse(r.createdAt))) {
        const a = timelineX(r.createdAt),
          z = timelineX(r.pushedAt);
        b += line(a, y, z, y, t.accent, 3, 0.9) + dot(a, y, 3.4, t.accent) + dot(z, y, 3.4, t.accent);
      }
      for (const v of releases.get(r.name) || []) {
        const qd = Date.parse(v.published_at);
        if (!Number.isFinite(qd)) continue;
        const x = timelineX(v.published_at);
        b +=
          '<path d="M' +
          fmt(x) +
          ' ' +
          fmt(y - 6) +
          'l5 6 -5 6 -5 -6Z" fill="' +
          t.alt +
          '"><title>' +
          esc(v.tag + ' · ' + String(v.published_at).slice(0, 10)) +
          '</title></path>';
      }
      y += ty.note + g.close;
      b +=
        text(left, y, String(r.createdAt).slice(0, 10), ty.note, t.muted) +
        text(right, y, String(r.pushedAt).slice(0, 10), ty.note, t.muted, { anchor: 'end' });
      y += g.group;
    }

    return svg(w, Math.ceil(y), title, b);
  }

  function impactOverview(l, theme, mobile) {
    const d = design(theme, mobile, 'impact'),
      { w, p, t, ty, g, inner } = d,
      A = P.analytics;
    const rows = [
      [
        T(l, 'Community', '社区'),
        [
          [I.followers, 'Followers', '关注者'],
          [I.following, 'Following', '正在关注'],
        ],
      ],
    ];
    let b = '',
      y = ty.heading + g.close;
    for (const [name, items] of rows) {
      b += text(p, y, name, ty.heading, t.ink, { weight: 650 });
      y += ty.number + g.group;
      for (const [i, [v, en, zh]] of items.entries())
        b += sectionMetric(d, p + (inner * (i + 0.5)) / items.length, y, num(v), T(l, en, zh));
      y += ty.label + g.close + g.close;
      y += ty.heading + g.close;
    }
    return svg(w, Math.ceil(y - g.headingLead + g.close), T(l, 'Community', '社区'), b);
  }

  const dataPanel = (kind, l, theme, mobile, domain) =>
    renderDataPanel(kind, D, l, theme, mobile, design(theme, mobile, domain));
  return {
    worksArt,
    impact,
    sourceCompositionArt,
    detailArt,
    healthArt,
    typedRelations,
    theoryAtlas,
    sourceReferencePanel,
    historyOverview,
    activityComparison: (l, t, m) => activityComparison(D, l, t, m, design(t, m, 'evolution')),
    impactOverview,
    dataPanel,
  };
}
