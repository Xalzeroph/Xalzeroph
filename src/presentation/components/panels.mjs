import {
  T,
  num,
  fmt,
  esc,
  svg,
  text,
  dataMark,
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
  metalGradient,
  reliefBar,
  editorialMaterial,
} from '../svg/primitives.mjs';
import { grouped, detailLabel } from '../model.mjs';
import { labelUnits } from '../typography/measure.ts';
import { artworkBox } from '../visual-policy.mjs';
import { renderDataPanel, activityComparison } from './analytics.mjs';
export function createPanelRenderer(model, assets) {
  const { D, I, R, P, observedHistory } = model;
  const { png } = assets;
  async function impact(l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'impact', quoteDepth),
      { w, p, t, ty, g, inner } = d,
      tot = R.reduce((a,r)=>({stars:a.stars+Number(r.stars||0),forks:a.forks+Number(r.forks||0),subscribers:a.subscribers+Number(r.subscribers||0)}),{stars:0,forks:0,subscribers:0});
    const metrics = [
      ['Stars', '星标', tot.stars],
      ['Forks', '派生', tot.forks],
      ['Watchers', '订阅', tot.subscribers],
    ];
    let y = ty.number + g.close,
      b = '';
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
      T(l, 'Source repository stars, forks and watchers', '源仓库星标、派生与订阅'),
      T(
        l,
        'All source repositories share one linear scale. Square columns: stars; cylinders: forks; pyramids: watchers.',
        '所有源仓库共用线性刻度。方柱表示星标，圆柱表示派生，棱锥表示订阅。',
      ),
    );
    b += head.b;
    y = head.y;
    const minCard = Math.max(ty.label * 9, ...['Stars','Forks','Watch'].map(v=>labelUnits(v)*ty.small*3+4*g.close));
    const groups = Math.max(1, Math.min(R.length || 1, Math.floor((inner+g.gutter)/(minCard+g.gutter)))),
      gap = g.gutter,
      cardW = (inner - (groups - 1) * gap) / groups;
    const measures = [
      ['stars', 'Stars', '星标'],
      ['forks', 'Forks', '派生'],
      ['subscribers', 'Watch', '订阅'],
    ];
    const maxCount = Math.max(1, ...R.flatMap((r) => measures.map(([k]) => Number(r[k] || 0)))),
      height = ty.title * 3;
    const intervals = Math.max(1,Math.floor(height/(g.noteLead+g.fine)));
    const rawStep = Math.max(1,maxCount/intervals), magnitude = 10**Math.floor(Math.log10(rawStep));
    const tickStep = magnitude*[1,2,5,10].find(v=>v*magnitude>=rawStep);
    const axisMax = Math.ceil(maxCount/tickStep)*tickStep;
    const ticks = Array.from({length:Math.round(axisMax/tickStep)+1},(_,i)=>i*tickStep);
    for (let i = 0; i < R.length; i += groups) {
      const group = R.slice(i, i + groups),
        items = group.map((r, j) => ({
          r,
          x: w / 2 + (j - (group.length - 1) / 2) * (cardW + gap),
          names: split(r.name, (cardW - 2*g.close) / ty.label, labelUnits),
        }));
      const namesH = Math.max(...items.map((v) => v.names.length)) * g.labelLead,
        base = y + namesH + height + g.group;
      for (const { r, x, names } of items) {
        b += labelLines(names, x, y + ty.label, ty.label, t.ink, g.labelLead, {
          anchor: 'middle',
          weight: 600,
        });
        const railLeft=x-cardW*.46, railRight=x+cardW*.46;
        for (const value of ticks) {
          const yy=base-height*value/axisMax;
          b += line(railLeft,yy,railRight,yy,t.line,editorialMaterial.stroke/2,editorialMaterial.innerOpacity) +
            text(railLeft,yy-g.fine,num(value),ty.small,t.muted);
        }
        for (const [j, [k, en, zh]] of measures.entries()) {
          const xx = x + (j - 1) * cardW * 0.27,
            v = Number(r[k] || 0),
            h = (height * v) / axisMax,
            yy = base - h;
          let mark = '';
          if (v && j === 0) mark += isometricCube(xx, yy, ty.small*.65, ty.small*.28, h, t);
          if (v && j === 1)
            mark +=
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
            mark +=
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
          if (v) b += dataMark(xx,r.name+' · '+T(l,en,zh)+' · '+num(v),mark);
          else b += line(xx - 12, base, xx + 12, base, t.line, 0.8, 0.5);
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
    return svg(
      w,
      Math.ceil(y + g.close),
      T(l, 'Repository impact', '仓库影响'),
      b,
    );
  }
  async function sourceCompositionArt(l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'systems', quoteDepth),
      { w, p, t, ty, g, inner } = d,
      total = D.languages.reduce((sum, v) => sum + v.bytes, 0),
      langs = D.languages.map(v => ({...v, percent: total ? 100 * v.bytes / total : 0})),
      palette = D.visualModel.languageColorAuthority.colors;
    const h = measureText(d, l, ty.heading + g.close,
      T(l, 'Programming languages', '编程语言'),
      T(l, 'Each 3D sector spans its share of source bytes. Outer ticks mark 5% intervals; colors use GitHub Linguist pigments.',
        '三维扇区圆心角对应源码字节占比，外环每格为 5%，材质基色采用 GitHub Linguist。'));
    let b = h.b, y = h.y + g.close;
    if (total) {
      const [iw, ih] = artworkBox('composition', w, mobile, inner);
      b += image(await png('composition', theme, mobile ? 'mobile' : 'desktop'), (w - iw) / 2, y, iw, ih);
      const cy = y + ih / 2, label = num(total),
        readout = Math.min(ty.title, iw * .19 / labelUnits(label)),
        caption = T(l,'Source bytes','源码字节'),
        captionSize = Math.min(ty.small, iw * .19 / labelUnits(caption));
      b += text(w / 2, cy, label, readout, t.ink, {anchor:'middle',weight:650}) +
        text(w / 2, cy + captionSize * 1.3, caption, captionSize, t.muted, {anchor:'middle'});
      y += ih + g.close;
    }
    const barHeight = ty.note * .75;
    let cursor = p;
    for (const v of langs) {
      const bw = inner * Number(v.percent) / 100;
      if (bw > 0) {
        b += dataMark(cursor+bw/2,v.name+' · '+num(v.bytes)+' bytes · '+v.percent+'%',rect(cursor,y,bw,barHeight,palette[v.name] || '#a3a3a3'));
        cursor += bw;
      }
    }
    b += line(p, y + barHeight, w - p, y + barHeight, t.line, .8, .55);
    for (const value of [0,25,50,75,100]) {
      const x = p + inner * value / 100;
      b += line(x, y + barHeight, x, y + barHeight + g.fine, t.line, .8, .75) +
        text(x, y + barHeight + g.fine + ty.small, value + '%', ty.small, t.muted,
          {anchor: value === 0 ? 'start' : value === 100 ? 'end' : 'middle'});
    }
    y += barHeight + g.fine + ty.small + g.group;
    const share = v => v.percent > 0 && v.percent < .01 ? '<0.01%' : Number(v.percent).toFixed(2) + '%';
    const valueW = Math.max(ty.note * 3, ...langs.map(v => labelUnits(share(v)) * ty.note)) + g.close;
    const minW = Math.max(ty.label * 5, ...langs.map(v => labelUnits(v.name) * ty.label)) + valueW + 3*g.close;
    const cols = Math.max(1, Math.min(langs.length || 1, Math.floor(inner / minW))), cw = inner / cols;
    for (const [i, v] of langs.entries()) {
      const x = p + (i % cols) * cw, yy = y + ty.label + Math.floor(i / cols) * g.labelLead;
      const cy=yy-ty.label*.32, radius=ty.small*.27, pigment=palette[v.name] || '#a3a3a3';
      b += dot(x + g.fine, cy, radius, pigment) + dot(x+g.fine-radius*.2,cy-radius*.25,radius*.22,t.strong,.48) +
        fitText(x + 2*g.close, yy, v.name, ty.label, t.ink, cw-valueW-3*g.close) +
        text(x + cw-g.close, yy, share(v), ty.note, t.muted, {anchor:'end',weight:600});
    }
    y += Math.ceil(langs.length / cols)*g.labelLead + g.close;
    return svg(w, Math.ceil(y), T(l, 'Programming languages', '编程语言'), b);
  }
  function topicAtlas(rows, l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'knowledge', quoteDepth), { w, p, t, ty, g, inner } = d;
    const m = measureText(d, l, ty.heading + g.close, detailLabel(l, 'knowledge'),
      T(l, 'Additional inferred topics grouped by their associated source repositories. These are associations, not expertise scores.',
        '按关联源仓库分组的其余推断研究主题。关联不代表能力评分。'));
    let y = m.y, b = m.b;
    for (const [key, group] of grouped(rows, v => v.repositories.slice().sort().join(' · '))) {
      const count = new Set(group[0].repositories).size;
      const names = split(key, inner / ty.note);
      b += line(p, y, w-p, y, t.line, .8, .35);
      y += g.close + ty.note;
      const marker = Math.min(ty.note * .26, inner / (4 * Math.max(1,count)));
      for (let i=0; i<count; i++) {
        const cx = p + marker + i * 3 * marker;
        b += dot(cx, y - ty.note * .32, marker, t.line, editorialMaterial.edgeOpacity) +
          dot(cx, y - ty.note * .32, marker * .72, t.accent) +
          dot(cx-marker*.22, y-ty.note*.32-marker*.25, marker*.22, t.strong, editorialMaterial.cornerOpacity);
      }
      b += text(p + 3*marker*count + g.close, y, T(l, 'Associated repositories: ', '关联仓库：') + num(count), ty.note, t.accent, {weight:650});
      y += g.noteLead;
      b += labelLines(names, p, y, ty.note, t.muted, g.noteLead);
      y += Math.max(1, names.length)*g.noteLead + g.close;
      const labels = group.map(v => v.slug.replace(/-/g, ' '));
      const minW = Math.max(ty.label*5, ...labels.map(v=>units(v)*ty.label)) + 4*g.close;
      const cols = Math.max(1, Math.min(group.length, Math.floor(inner/minW))), cw = inner/cols;
      for (let i=0; i<labels.length; i+=cols) {
        const band = labels.slice(i,i+cols).map(v=>split(v,(cw-4*g.close)/ty.label));
        const height = Math.max(...band.map(v=>v.length))*g.labelLead;
        band.forEach((lines,j)=>{
          const x = p+j*cw;
          const cy = y+ty.label*.65, r=ty.small*.24;
          b += '<path d="M'+fmt(x+g.fine)+' '+fmt(cy-r)+'l'+fmt(r)+' '+fmt(r)+' -'+fmt(r)+' '+fmt(r)+' -'+fmt(r)+' -'+fmt(r)+'Z" fill="'+t.accent+'" stroke="'+t.strong+'" stroke-width="'+fmt(editorialMaterial.stroke/2)+'"/>' +
            labelLines(lines, x+2*g.close, y+ty.label, ty.label, t.ink, g.labelLead);
        });
        y += height+g.close;
      }
      y += g.group;
    }
    return svg(w, Math.ceil(y+g.close), detailLabel(l,'knowledge'), b);
  }
  function dependencyMosaic(rows, l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'systems', quoteDepth),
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
  function detailArt(id, rows, l, theme, mobile, quoteDepth) {
    return id === 'knowledge'
      ? topicAtlas(rows, l, theme, mobile, quoteDepth)
      : dependencyMosaic(rows, l, theme, mobile, quoteDepth);
  }
  function healthArt(l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'health', quoteDepth),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Workflow status', '工作流状态'),
      T(l, 'Observed completed runs and their outcomes, not the lifetime success rate.', '已观测的完成运行及其结果，不代表历史全部运行的成功率。'),
    );
    let y = m.y + ty.number,
      b = m.b;
    const H = P.analytics.workflowHealth;
    const values = [
      [num(H.repositoriesObserved), 'Observed repositories', '已观测仓库'],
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

  function typedRelations(l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'systems', quoteDepth),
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
        'Each labeled bus groups repositories that declare the same package. Terminals show membership, not dependency strength.',
        '每组总线对应一个共同声明的依赖包，接点表示声明它的仓库，不表示依赖强度。',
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
    b += '<defs>' + metalGradient('dependency-alloy', t.accent) + '</defs>';
    for (const [key, sources] of shared) {
      const names = [...sources].sort();
      const countLabel = num(names.length) + ' ' + T(l,'repositories','个仓库');
      const countW = labelUnits(countLabel) * ty.note + g.close;
      const lines = split(key, (inner - countW - g.close) / ty.label, labelUnits);
      b += labelLines(lines, p, y + ty.label, ty.label, t.ink, g.labelLead, {weight:650}) +
        text(w-p, y + ty.label, countLabel, ty.note, t.accent, {anchor:'end',weight:600});
      y += lines.length * g.labelLead + g.close;
      // Pack actual labels into rows. The bus is the package, not an edge
      // asserting relationships between neighboring repositories.
      const bands = [];
      let band = [], width = 0;
      for (const name of names) {
        const widthNeeded = Math.min(inner, labelUnits(name)*ty.note + 4*g.close);
        if (band.length && width+widthNeeded > inner) {bands.push(band); band=[];width=0;}
        band.push({name,width:widthNeeded});width+=widthNeeded;
      }
      if (band.length) bands.push(band);
      for (const row of bands) {
        const width = row.reduce((sum,v)=>sum+v.width,0);
        const rail = y + g.fine, h = ty.note*.30;
        b += reliefBar(p, rail, inner, h, t.accent, t, 'url(#dependency-alloy)');
        let x=p+(inner-width)/2, maxLines=1;
        for (const v of row) {
          const cx=x+v.width/2, labels=split(v.name,(v.width-2*g.close)/ty.note,labelUnits);
          maxLines=Math.max(maxLines,labels.length);
          const cy=rail+h+g.close;
          b += dataMark(cx,key+' · '+v.name,line(cx,rail+h,cx,cy,t.alt,editorialMaterial.stroke,editorialMaterial.cornerOpacity) +
            dot(cx,cy,ty.small*.31,t.line) + dot(cx,cy,ty.small*.20,t.strong)) +
            labelLines(labels,cx,cy+g.noteLead,ty.note,t.muted,g.noteLead,{anchor:'middle'});
          x+=v.width;
        }
        y=rail+h+g.close+maxLines*g.noteLead+g.group;
      }
      y += g.close;
    }
    if (P.projectGraph.repositoryDependencies.length) {
      b += text(p,y+ty.label,T(l,'Declared repository dependencies','已声明的仓库依赖'),ty.label,t.ink,{weight:650});
      y+=g.labelLead+g.close;
    }
    for (const edge of P.projectGraph.repositoryDependencies) {
      const ls = split(edge.source + ' → ' + edge.target + ' · ' + edge.package, inner / ty.label);
      b += labelLines(ls, p, y + ty.label, ty.label, t.ink, g.labelLead);
      y += ls.length * g.labelLead + g.close;
    }
    return svg(w, Math.ceil(y + g.close), T(l, 'Shared dependencies', '共同依赖'), b);
  }

  function sourceReferencePanel(l, theme, mobile, node, quoteDepth) {
    const d = design(theme, mobile, 'systems', quoteDepth),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      T(l, 'Source code structure', '源码结构'),
      T(
        l,
        'Rows are importing directories; columns are referenced directories. Filled contact area ∝ resolved references within each matrix.',
        '行表示引用来源目录，列表示目标目录。填色接点面积与本矩阵中的已解析引用次数成正比。',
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
          Math.max(...names.map((s) => labelUnits(s) * ty.note)) + g.close,
        );
        const size = Math.min((inner - rail) / names.length, ty.label * 1.85);
        const gap = Math.min(g.fine,size*.12);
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
            const side = size - gap, cx = x + side/2, cy = yy + side/2;
            b += rect(x,yy,side,side,t.line,.12,gap/2);
            if (v) {
              const contact = (side - gap) * Math.sqrt(v/mx);
              b += dataMark(cx,a+' → '+z+' · '+num(v),
                rect(cx-contact/2,cy-contact/2,contact,contact,t.accent,.87,Math.min(gap/2,contact/6)) +
                line(cx-contact/2,cy-contact/2,cx+contact/2,cy-contact/2,t.strong,Math.min(editorialMaterial.stroke/2,contact/5),.6));
            }
            if (v && size >= ty.small * 1.2)
              b += text(
                x + size / 2,
                cy + Math.min(ty.small, size * 0.46)*.32,
                num(v),
                Math.min(ty.small, size * .46, (size-gap*2)/labelUnits(num(v))),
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
          T(l, 'No resolved references between directories', '未发现已解析的跨目录引用'),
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
  function historyOverview(l, theme, mobile, kind = 'repositories', quoteDepth) {
    const domain = kind === 'community' ? 'impact' : kind === 'topics' ? 'knowledge' : 'evolution';
    const title = kind === 'community' ? T(l, 'Community history', '社区历史') : kind === 'topics' ? T(l, 'Research topic history', '研究主题历史') : T(l, 'Project history', '项目发展历史');
    const d = design(theme, mobile, domain, quoteDepth),
      { w, p, t, ty, g, inner } = d;
    const m = measureText(
      d,
      l,
      ty.heading + g.close,
      title,
      T(l, 'Each dot is an observed snapshot; missing dates are not interpolated.', '每个点代表一次实际快照，缺失日期不插值。'),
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
      height = ty.title * 1.75;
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
        const radius = Math.min(ty.small*.25,(right-left)/Math.max(1,samples.length*2));
        b += dataMark(x,v.date+' · '+num(v[key]),
          line(x,bottom,x,yy,t.accent,editorialMaterial.stroke/2,editorialMaterial.edgeOpacity*.5) +
          dot(x,yy,radius,t.accent) + dot(x-radius*.2,yy-radius*.2,radius*.22,t.strong,.65));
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
        'Line endpoints: creation and latest push. Diamonds: releases. A line does not imply continuous activity.',
        '线段两端为创建和最近推送日期，菱形为版本发布；线段不代表持续活跃。',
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
    const dateLabel = ms => new Date(ms).toISOString().slice(0,10);
    const capacity = Math.max(2, Math.floor((right-left)/(labelUnits(dateLabel(start))*ty.small+g.close)));
    y += ty.small;
    for (let i=0;i<capacity;i++) {
      const fraction=i/(capacity-1), x=left+(right-left)*fraction;
      b+=line(x,y,x,y+g.fine,t.line,.8,.65)+text(x,y-g.fine,dateLabel(start+(end-start)*fraction),ty.small,t.muted,{anchor:i===0?'start':i===capacity-1?'end':'middle'});
    }
    y+=g.group;
    for (const r of rows) {
      const ls = split(r.name, inner / ty.label);
      b += labelLines(ls, p, y + ty.label, ty.label, t.ink, g.labelLead, { weight: 550 });
      y += ls.length * g.labelLead + g.close;
      b += line(left, y, right, y, t.line, 1, 0.24);
      if (Number.isFinite(Date.parse(r.pushedAt)) && Number.isFinite(Date.parse(r.createdAt))) {
        const a = timelineX(r.createdAt),
          z = timelineX(r.pushedAt);
        const h=ty.small*.35;
        b += reliefBar(a,y-h/2,Math.max(0,z-a),h,t.accent,t) + dot(a,y,h*.62,t.accent) + dot(z,y,h*.62,t.strong);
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

  function impactOverview(l, theme, mobile, quoteDepth) {
    const d = design(theme, mobile, 'impact', quoteDepth),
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

  const dataPanel = (kind, l, theme, mobile, domain, quoteDepth) =>
    renderDataPanel(kind, D, l, theme, mobile, design(theme, mobile, domain, quoteDepth));
  return {
    impact,
    sourceCompositionArt,
    detailArt,
    healthArt,
    typedRelations,
    sourceReferencePanel,
    historyOverview,
    activityComparison: (l, t, m, depth) => activityComparison(D, l, t, m, design(t, m, 'evolution', depth)),
    impactOverview,
    dataPanel,
  };
}
