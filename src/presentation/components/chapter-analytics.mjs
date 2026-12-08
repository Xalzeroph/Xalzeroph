import { design, svg, text, dataMark, fitText, line, rect, dot, measureText, fmt, num, T, esc, split, labelLines, metalGradient, reliefBar, editorialMaterial, nativePalette } from '../svg/primitives.mjs';

import { labelUnits } from '../typography/measure.ts';

const percent = (value) => value == null ? '—' : value > 0 && value < .001 ? '<0.1%' : (100 * value).toFixed(1) + '%';
const amount = (value) => value == null ? '—' : num(value);
const unit = (value) => {
  if (value == null) return '—';
  const i = Math.min(3, Math.floor(Math.log(Math.max(1, value)) / Math.log(1024)));
  return (value / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + ['B', 'KiB', 'MiB', 'GiB'][i];
};
const hours = (value) => value == null ? '—' : value < 48 ? value.toFixed(1) + ' h' : (value / 24).toFixed(1) + ' d';
const labels = {
  publication: ['Papers', '论文'], original: ['Sources', '源仓库'], forked: ['Forks', '派生仓库'],
  infrastructure: ['Infrastructure', '基础设施'], archived: ['Archived', '归档'], dataset: ['Datasets', '数据集'],
  model: ['Models', '模型'], space: ['Spaces', '应用'], writing: ['Writing', '文章'],
  'conference-paper': ['Conference paper', '会议论文'], 'journal-article': ['Journal article', '期刊论文'],
  Unspecified: ['Unspecified', '未声明'],
};
const localized = (l, key) => labels[key] ? T(l, ...labels[key]) : key;
const ordered = (rows) => rows.map(({ name, count }) => [name, count]);

// All chart geometry follows the existing responsive typography, chapter ink and
// frame. The relief is confined to marks; no separate dashboard surface.
function plate(l, theme, mobile, domain, title, note, quoteDepth) {
  const d = design(theme, mobile, domain, quoteDepth), { w, p, t, ty, g, inner } = d;
  const tr = (en, zh) => T(l, en, zh);
  const head = measureText(d, l, ty.heading + g.close, title, note);
  let y = head.y, b = head.b;
  const inks = [t.accent, t.alt, t.tertiary ?? t.muted];
  b += '<defs>' + inks.map((color, i) => metalGradient('analysis-metal-' + i, color)).join('') + '</defs>';
  const fill = (i = 0) => 'url(#analysis-metal-' + i % inks.length + ')';
  const section = (name) => {
    y += g.close;
    b += line(p, y, w - p, y, t.line, .75, .37) + dot(p, y, 2.2, t.accent);
    y += ty.heading + g.close;
    const lines = split(name, inner / ty.heading, labelUnits);
    b += labelLines(lines, p, y, ty.heading, t.ink, g.headingLead, { weight: 650 });
    y += Math.max(0, lines.length - 1) * g.headingLead + g.group;
  };
  const metrics = (rows) => {
    if (!rows.length) return;
    const minimum = Math.max(ty.number * 4, ...rows.map(([label, value]) => Math.max(labelUnits(String(value))*ty.number, ...String(label).split(/\s+/).map(v=>labelUnits(v)*ty.note)))) + 2*g.close;
    const cols = Math.max(1, Math.min(rows.length, Math.floor(inner / minimum)));
    const cw = inner / cols;
    for (let i = 0; i < rows.length; i += cols) {
      const group = rows.slice(i, i + cols).map(([label, value, detail]) => ({
        lines: split(label, (cw - 2 * g.close) / ty.note, labelUnits), value, detail,
      }));
      const maxLines = Math.max(...group.map(v => v.lines.length));
      const hasDetail = group.some(v => v.detail);
      const top = y;
      group.forEach(({ lines, value, detail }, j) => {
        const x = p + j * cw, base = top + ty.number;
        const last = base + maxLines * g.noteLead;
        b += line(x + g.fine, top + g.fine, x + g.fine, last, t.accent, 1.6, .75) +
          dot(x + g.fine, top + g.fine, 2, t.alt);
        b += fitText(x + g.close, base, String(value), ty.number, t.ink, cw - 2 * g.close, { weight: 620 });
        b += labelLines(lines, x + g.close, base + g.noteLead, ty.note, t.muted, g.noteLead);
        if (detail) b += fitText(x + g.close, last + g.noteLead, detail, ty.small, t.muted, cw - 2 * g.close);
      });
      y += ty.number + (maxLines + Number(hasDetail)) * g.noteLead + g.group;
    }
  };
  const bars = (name, rows, colors = null) => {
    if (!rows.length) return;
    section(name);
    const valueW = Math.max(...rows.map(v=>labelUnits(amount(v[1]))*ty.note)) + 2*g.close;
    const labelW = Math.min((inner-valueW)/2, Math.max(...rows.map(v=>labelUnits(localized(l,v[0]))*ty.label)) + g.close);
    const x = p + labelW, bw = inner - labelW - valueW, max = Math.max(1, ...rows.map((v) => v[1]));
    const step = ty.label + g.close, h = ty.note * .53;
    for (const [i, [label, value]] of rows.entries()) {
      const lines = split(localized(l, label), (labelW - g.close) / ty.label, labelUnits);
      const base = y + ty.label + (lines.length - 1) * g.labelLead / 2;
      b += labelLines(lines, p, y + ty.label, ty.label, t.ink, g.labelLead);
      b += rect(x, base - h, bw, h, t.line, .10, h / 2);
      const intervals = Math.max(1, Math.floor(bw/(ty.note*3)));
      for (let tick = 1; tick < intervals; tick++) b += line(x + bw * tick / intervals, base - h, x + bw * tick / intervals, base, t.line, editorialMaterial.stroke/2, editorialMaterial.innerOpacity);
      if (value) {
        const end = x + bw * value / max;
        const color = colors?.[i] ?? inks[i % inks.length];
        b += dataMark(end,localized(l,label)+' · '+amount(value),reliefBar(x,base-h,end-x,h,color,t,colors?.[i] ?? fill(i)));
      }
      b += text(w - p, base, amount(value), ty.note, t.ink, { anchor: 'end', weight: 600 });
      y += step + Math.max(0, lines.length - 1) * g.labelLead;
    }
    y += g.close;
  };
  const timeline = (name, rows, fields, mode = 'flow') => {
    const samples = rows.filter((v) => fields.some(([key]) => Number.isFinite(v[key])));
    if (!samples.length) return;
    section(name);
    const axisWidth = Math.max(...samples.flatMap(v=>fields.map(([key])=>Number.isFinite(v[key])?labelUnits(num(v[key]))*ty.small:0))) + 2*g.close;
    const left = p + axisWidth, right = w - p, width = right - left;
    for (const [i, [key, label]] of fields.entries()) {
      const values = samples.filter((v) => Number.isFinite(v[key]));
      if (!values.length) continue;
      const max = Math.max(1, ...values.map((v) => v[key]));
      const top = y + ty.label + g.close, height = ty.title * 2.6, bottom = top + height;
      b += text(p, y + ty.note, label, ty.note, t.ink, { weight: 600 });
      const capacity = Math.max(1, Math.floor(height / (g.noteLead + g.fine)));
      const rawStep = Math.max(1, max / capacity), scale = 10 ** Math.floor(Math.log10(rawStep));
      const step = scale * ([1,2,5,10].find(v=>v*scale>=rawStep) ?? 10);
      const ticks = Array.from({length: Math.floor(max/step)+1}, (_,j)=>j*step);
      if (ticks.length === 1) ticks.push(max);
      for (const v of ticks) {
        const yy = bottom - height * v / max;
        b += line(left, yy, right, yy, t.line, .75, .35);
        b += text(left - g.close, yy + ty.small * .3, num(v), ty.small, t.muted, { anchor: 'end' });
      }
      const start = Date.parse(samples[0].date), end = Date.parse(samples.at(-1).date);
      samples.forEach((v, index) => {
        if (!Number.isFinite(v[key])) return;
        const xx = mode === 'flow'
          ? left + width * (index + .5) / samples.length
          : start === end ? (left + right) / 2 : left + width * (Date.parse(v.date) - start) / (end - start);
        const yy = bottom - height * v[key] / max;
        const label = v.date + ' · ' + num(v[key]) + (v.observed != null ? ' · ' + v.observed + ' ' + tr('observed days', '观测日') : '');
        if (mode === 'flow') {
          const bw = Math.min(ty.label, width / samples.length * .68);
          const h=bottom-yy, c=inks[i%inks.length];
          b += dataMark(xx,label,rect(xx-bw/2,yy,bw,h,fill(i),.96,Math.min(1.8,bw/4))+
            (h>0?line(xx-bw/2,yy,xx+bw/2,yy,t.strong,editorialMaterial.stroke/2,.7):''));
        } else {
          const r=Math.min(ty.small*.28,width/Math.max(1,values.length*2)), c=inks[i%inks.length];
          b += dataMark(xx,label,line(xx,bottom,xx,yy,c,editorialMaterial.stroke/2,.22)+
            dot(xx,yy,r,c)+dot(xx-r*.2,yy-r*.22,r*.22,t.strong,.65));
        }
      });
      y = bottom + g.close + ty.small;
      const widestDate = Math.max(...samples.map(v=>labelUnits(v.date)*ty.small));
      const tickCount = Math.max(2, Math.floor(width / (widestDate + g.close)));
      const stride = Math.max(1, Math.ceil((samples.length - 1) / (tickCount - 1)));
      const tickIndices = [...new Set([...Array.from({length: Math.ceil((samples.length - 1) / stride)}, (_, j) => j * stride), samples.length - 1])];
      let lastRight = -Infinity;
      for (const j of tickIndices) {
        const xx = mode === 'flow' ? left + width * (j + .5) / samples.length : start === end ? (left + right) / 2 : left + width * (Date.parse(samples[j].date) - start) / (end - start);
        const label = samples[j].date, labelW = labelUnits(label) * ty.small;
        const center = Math.max(left + labelW / 2, Math.min(right - labelW / 2, xx));
        if (center - labelW / 2 <= lastRight + g.fine) continue;
        b += line(xx, bottom, xx, bottom + g.fine, t.line, .7, .65) + text(center, y, label, ty.small, t.muted, { anchor: 'middle' });
        lastRight = center + labelW / 2;
      }
      y += g.group;
    }
  };
  const ribbon = (name, rows, tones = inks) => {
    const total = rows.reduce((s, v) => s + v[1], 0);
    if (!total) return;
    section(name);
    const h = ty.heading * .8, top = y + g.fine;
    let x = p;
    for (const [i, [label, value]] of rows.entries()) {
      const width = inner * value / total;
      if (width) {
        b += '<g><title>' + esc(label + ' · ' + num(value) + ' · ' + percent(value / total)) + '</title>' +
          rect(x, top, width, h, tones[i % tones.length], .94) + line(x, top, x, top + h, t.ink, .6, .35) +
          line(x, top + h * .18, x + width, top + h * .18, t.strong, .8, .42) + '</g>';
      }
      x += width;
    }
    y = top + h + g.group;
    for (const [i, [label, value]] of rows.entries()) {
      const base = y + ty.label;
      b += dot(p + g.fine, base - ty.label * .32, ty.small*.22, tones[i % tones.length]) +
        fitText(p + g.close * 2, base, label, ty.label, t.ink, inner * .56) +
        text(w - p, base, num(value) + ' · ' + percent(value / total), ty.note, t.muted, {anchor:'end',weight:600});
      y += ty.label + g.close;
    }
    y += g.close;
  };
  const network = (name, owners, rows) => {
    if (!rows.length) return;
    section(name);
    // Group by actual owner; an owner occupies one contiguous band, so
    // the bipartite graph has no avoidable crossings.
    const byOwner = new Map();
    for (const row of rows) {
      const items = byOwner.get(row.owner) ?? [];
      items.push(row); byOwner.set(row.owner,items);
    }
    const orderedRows = owners.flatMap(v=>byOwner.get(v.name) ?? []);
    const countW = Math.max(...rows.map(v=>labelUnits(num(v.count))*ty.note)) + 2*g.close;
    const ownerW = Math.min(inner*.37,Math.max(...owners.map(v=>labelUnits(v.name)*ty.note))+3*g.close);
    const left = p+ownerW, right = left+Math.max(3*g.close, inner*.16);
    const nameW = w-p-right-countW-g.close;
    const ranks = new Map(), positions = [];
    let cursor = y+ty.label;
    for (const v of orderedRows) {
      const labels=split(v.name.slice(v.owner.length+1),nameW/ty.note,labelUnits);
      const yy=cursor+Math.max(0,labels.length-1)*g.noteLead/2;
      const pos=ranks.get(v.owner) ?? [];
      pos.push(yy); ranks.set(v.owner,pos); positions.push({v,yy,labels});
      cursor+=labels.length*g.noteLead+g.close;
    }
    const max = Math.max(1, ...rows.map((v) => v.count));
    for (const owner of owners) {
      const points = ranks.get(owner.name);
      if (!points?.length) continue;
      const yy = (points[0] + points.at(-1)) / 2;
      const cx = left - g.close;
      b += fitText(cx - g.close, yy + ty.note * .33, owner.name, ty.note, t.ink, cx - p - g.close * 2, {anchor:'end',weight:600});
      b += dot(cx, yy, ty.small * .34, t.accent, .22) + dot(cx, yy, 2.6, t.accent);
      for (const position of points) {
        b += '<path d="M' + fmt(cx) + ' ' + fmt(yy) + ' C' + fmt((left+right)/2) + ' ' + fmt(yy) + ' ' +
          fmt((left+right)/2) + ' ' + fmt(position) + ' ' + fmt(right) + ' ' + fmt(position) +
          '" fill="none" stroke="' + t.accent + '" stroke-width=".95" stroke-opacity=".58"/>';
      }
    }
    for (const {v,yy,labels} of positions) {
      const r = Math.sqrt(v.count / max) * ty.small * .4;
      b += dataMark(right,v.name+' · '+num(v.count),dot(right, yy, r, t.alt, .82) + (r ? dot(right-r*.2,yy-r*.25,r*.22,t.strong,.7):'')) +
        labelLines(labels,right+g.close,yy+ty.note*.32-(labels.length-1)*g.noteLead/2,ty.note,t.ink,g.noteLead) +
        text(w-p,yy+ty.note*.32,num(v.count),ty.note,t.muted,{anchor:'end'});
    }
    y = cursor;
    b += fitText(p, y + ty.note, tr('Repository node area ∝ recorded contributions; links indicate ownership.', '仓库节点面积 ∝ 已记录贡献量；连线表示归属。'), ty.note, t.muted, inner);
    y += ty.note + g.group;
  };
  const languageMatrix = (matrix, authority) => {
    if (!matrix.rows.length) return;
    section(tr('Language composition by repository', '仓库语言组成'));
    const names = [...new Set(matrix.rows.flatMap((v) => v.bytes.map(([name]) => name)))];
    const totals = new Map(names.map((name) => [name, 0]));
    for (const row of matrix.rows) for (const [name, bytes] of row.bytes) totals.set(name, totals.get(name) + bytes);
    names.sort((a, b) => totals.get(b) - totals.get(a) || a.localeCompare(b));
    const legendWidth = Math.max(...names.map(name=>labelUnits(name)*ty.small), ty.small) + 3*g.close;
    const legendCols = Math.max(1, Math.min(names.length, Math.floor(inner/legendWidth))), cw = inner / legendCols;
    names.forEach((name, i) => {
      const x = p + i % legendCols * cw, yy = y + Math.floor(i / legendCols) * g.noteLead;
      b += dot(x + g.fine, yy + ty.small * .65, 3.5, authority[name] || t.muted) +
        fitText(x + g.close, yy + ty.small, name, ty.small, t.muted, cw - g.close * 2);
    });
    y += Math.ceil(names.length / legendCols) * g.noteLead + g.close;
    for (const row of matrix.rows) {
      const base = y + ty.label;
      b += fitText(p, base, row.name, ty.label, t.ink, inner - ty.note * 5);
      b += text(w - p, base, unit(row.total), ty.note, t.muted, { anchor: 'end' });
      let x = p, yy = base + g.close;
      const map = new Map(row.bytes), h = ty.note * .68;
      b += rect(p, yy, inner, h, t.line, .10, 3);
      for (const name of names) {
        const bytes = map.get(name) || 0, width = row.total ? inner * bytes / row.total : 0;
        if (width) b += '<g><title>' + esc(name + ' · ' + unit(bytes)) + '</title>' + rect(x, yy, width, h, authority[name] || t.muted, .86) + '</g>';
        x += width;
      }
      y = yy + h + g.group;
    }
    b += fitText(p, y + ty.note, tr('GitHub Linguist byte share · ', 'GitHub Linguist 字节占比 · ') + matrix.observed + '/' + matrix.total, ty.note, t.muted, inner);
    y += ty.note + g.group;
  };
  const finish = () => svg(w, Math.ceil(y + g.close), title, b);
  return { tr, metrics, bars, timeline, ribbon, network, languageMatrix, finish };
}
const catalog = {
  'paper-analysis': ['systems', 'Publication structure', '论文结构'],
  'repository-analysis': ['systems', 'Repository composition', '仓库组成'],
  'language-analysis': ['systems', 'Source language distribution', '源码语言分布'],
  'resource-analysis': ['systems', 'Research resource structure', '研究资源结构'],
  'writing-analysis': ['systems', 'Writing chronology', '文章时间分布'],
  'activity-analysis': ['evolution', 'Work rhythm', '工作节律'],
  'collaboration-analysis': ['relations', 'Collaboration outcomes and evolution', '协作结果与演化'],
  'citation-analysis': ['impact', 'Citation observations', '引用观测'],
  'resource-reception': ['impact', 'Resource reception', '资源反馈'],
  'adoption-analysis': ['impact', 'Repository adoption history', '仓库采用历史'],
};
export function chapterAnalysisSurfaces(model) {
  const { works, collaboration, impact } = model.P.analytics.chapters;
  const source = {
    'paper-analysis': works.papers.total ? works.papers : null,
    'repository-analysis': works.repositories.total ? works.repositories : null,
    'language-analysis': works.repositories.languageMatrix.rows.length ? [works.repositories.languageMatrix, model.D.visualModel.languageColorAuthority.colors] : null,
    'resource-analysis': works.resources.total ? works.resources : null,
    'writing-analysis': works.writing.total ? works.writing : null,
    'activity-analysis': works.activity,
    'collaboration-analysis': collaboration,
    'citation-analysis': impact.citations.length ? { totals: impact.citations, histories: impact.observations.filter(v=>v.kind==='publication') } : null,
    'resource-reception': impact.resources.length ? { totals: impact.resources, histories: impact.observations.filter(v=>v.kind!=='publication') } : null,
    'adoption-analysis': impact.repositories.history.length ? impact.repositories : null,
  };
  return Object.entries(source).filter(([, data]) => data != null).map(([id, data]) => {
    const [domain, en, zh] = catalog[id];
    return { id, domain, data, en, zh };
  });
}
export function renderChapterAnalysis(surface, l, theme, mobile, quoteDepth) {
  const { id, domain, data: a, en, zh } = surface;
  const tr = (en, zh) => T(l, en, zh);
  const notes = {
    'paper-analysis': ['Publication metadata · distinct recorded author identities', '论文元数据 · 已记录的不同作者身份'],
    'repository-analysis': ['Public catalog and observed source trees · different scopes', '公开仓库目录与已观测源码树 · 不同统计范围'],
    'language-analysis': ['Within-repository byte composition · exact measured shares', '仓库内部字节组成 · 实际测量占比'],
    'resource-analysis': ['Published resource metadata · no inferred model or dataset size', '已发布资源元数据 · 不推断模型或数据集规模'],
    'writing-analysis': ['Observed public writing records', '已观测公开文章记录'],
    'activity-analysis': [a.current?.from + ' — ' + a.current?.to, a.current?.from + ' — ' + a.current?.to],
    'collaboration-analysis': [a.from + ' — ' + a.to + (a.recentSearchTruncated ? ' · partial PR search' : ' · public PR creation cohort'), a.from + ' — ' + a.to + (a.recentSearchTruncated ? ' · 部分 PR 检索结果' : ' · 公开 PR 创建队列')],
    'citation-analysis': ['Counts by registry · missing values are not zero', '按来源统计 · 缺失值不等于零'],
    'resource-reception': ['Platform-reported metrics · not cross-platform totals', '平台报告指标 · 不进行跨平台加总'],
    'adoption-analysis': ['Recorded snapshots of source repositories · no interpolation', '源仓库实际快照 · 不插值'],
  };
  const p = plate(l, theme, mobile, domain, tr(en, zh), tr(...notes[id]), quoteDepth);
  const m = (en, zh, value, detail) => [tr(en, zh), value, detail];
  const show = (en, zh, rows) => p.bars(tr(en, zh), ordered(rows));
  switch (id) {
    case 'paper-analysis':
      p.metrics([m('Papers','论文',a.total),m('Recorded authors','记录作者',a.authorRecords ? a.authors : '—', a.authorRecords + '/' + a.total)]);
      show('Publication types','发表类型',a.types); show('Venues','发表场所',a.venues); show('Publication years','发表年份',a.years); break;
    case 'repository-analysis':
      p.metrics([m('Public repositories','公开仓库',a.total),m('Source repositories','源仓库',a.source),m('Active source · 30 days','近30日活跃源仓库',a.active30),m('Observed files','观测文件',a.files,a.treeCoverage+'/'+a.source),m('Tracked tree size','仓库文件树体积',unit(a.treeBytes)),m('Distinct packages','不同依赖包',a.dependencies)]);
      show('Repository classes','仓库类型',a.classes); show('Licenses','许可证',a.licenses); show('Declared package ecosystems','声明依赖生态',a.ecosystems); break;
    case 'language-analysis': p.languageMatrix(a[0],a[1]); break;
    case 'resource-analysis':
      p.metrics([m('Resources','资源',a.total),m('Linked models','关联模型',a.linkedModels),m('Linked datasets','关联数据集',a.linkedDatasets)]);
      show('Resource types','资源类型',a.types); show('Reported tasks','记录任务',a.tasks); show('Libraries and SDKs','库与 SDK',a.libraries); break;
    case 'writing-analysis': p.metrics([m('Articles','文章',a.total)]); show('Publication years','发表年份',a.years); break;
    case 'activity-analysis': {
      const c = a.current;
      p.metrics([m('Active day share','活跃日占比',percent(c.activeDayRatio),c.activeDays+'/'+c.observed),m('Contributions per observed day','每观测日贡献',c.contributionsPerDay?.toFixed(1) ?? '—'),m('Median active day','活跃日中位数',amount(c.activeDayMedian))]);
      p.timeline(tr('Monthly contribution volume · partial edge months','月贡献量 · 首尾月份可能不完整'),c.months,[['total',tr('Contributions','贡献次数')],['active',tr('Active days','活跃天数')]]);
      const names = l === 'zh' ? ['周一','周二','周三','周四','周五','周六','周日'] : ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
      p.bars(tr('Mean contributions per observed weekday','各星期观测日平均贡献'),c.weekdays.filter(v=>v.mean!=null).map(v=>[names[v.index],Number(v.mean.toFixed(2))])); break;
    }
    case 'collaboration-analysis': {
      const r = a.prs;
      p.metrics([m('External repositories','外部仓库',a.repositories),m('External owners','外部所有者',a.organizations.length),m('Observed PRs','观测 PR',r.total),m('Merge share · resolved','已处理合并占比',percent(r.resolvedMergeShare)),m('Median time to merge','合并耗时中位数',hours(r.medianMergeHours),tr('Merged sample: ','合并样本：')+r.latencySamples),m('Indexed merged PRs','已索引的合并 PR',amount(a.indexedMerged))]);
      if (r.closedSamples) p.metrics([m('Median time to close without merge','未合并关闭耗时中位数',hours(r.medianCloseHours),tr('Closed sample: ','关闭样本：')+r.closedSamples)]);
      p.ribbon(tr('PR outcomes · creation cohort','PR 结果 · 创建队列'),[[tr('Merged','已合并'),r.states.MERGED],[tr('Open','待处理'),r.states.OPEN],[tr('Closed without merge','关闭未合并'),r.states.CLOSED],...(r.unknown ? [[tr('Unknown','未知'),r.unknown]] : [])], [nativePalette[theme].merged,nativePalette[theme].success,nativePalette[theme].danger,nativePalette[theme].muted]);
      p.timeline(tr('PR cohort evolution','PR 队列演化'),r.created.map((v,i)=>({date:v.date,created:v.count,merged:r.merged[i].count})),[['created',tr('Created','创建')],['merged',tr('Merged from cohort','队列中已合并')]]); p.network(tr('External contribution network','外部贡献网络'),a.organizations,a.network); show('Primary languages of external repositories','外部仓库主要语言',a.languages); break;
    }
    case 'citation-analysis':
      p.metrics(a.totals.map(v=>[v.name,amount(v.value),tr('Observed ','已观测 ')+v.observed+'/'+v.portfolioTotal]));
      for (const v of a.histories) if (v.samples.length > 1) p.timeline(v.title + ' · ' + v.registry,v.samples,[['citations',tr('Citations','引用')]],'stock');
      break;
    case 'resource-reception':
      for (const v of a.totals) p.metrics([m(localized(l,v.kind),localized(l,v.kind),v.count),m('Reported downloads','报告下载量',amount(v.downloads.value),v.downloads.observed+'/'+v.count),m('Likes','点赞',amount(v.likes.value),v.likes.observed+'/'+v.count)]);
      for (const v of a.histories) if (v.samples.length > 1) p.timeline(v.title,v.samples,[['downloads',tr('Reported downloads','报告下载量')],['likes',tr('Likes','点赞')]],'stock');
      break;
    case 'adoption-analysis':
      p.timeline(tr('Recorded adoption','实际采用观测'),a.history,[['stars',tr('Stars','星标')],['forks',tr('Forks','派生')],['subscribers',tr('Watchers','订阅')]],'stock'); break;
  }
  return p.finish();
}
