import { weekdays } from '../typography/messages.ts';
import { design, svg, text, dataMark, fitText, line, rect, dot, measureText, fmt, num, msg, esc, split, labelLines, metalGradient, reliefBar, editorialMaterial, nativePalette } from '../svg/primitives.mjs';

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
  publication: "text.papers", original: "text.sources", forked: "text.forks",
  infrastructure: "text.infrastructure", archived: "text.archived", dataset: "text.datasets",
  model: "text.models", space: "text.spaces", writing: "text.writing",
  'conference-paper': "text.conference-paper", 'journal-article': "text.journal-article",
  Unspecified: "text.unspecified",
};
const localized = (l, key) => labels[key] ? msg(l, labels[key]) : key;
const ordered = (rows) => rows.map(({ name, count }) => [name, count]);

// All chart geometry follows the existing responsive typography, chapter ink and
// frame. The relief is confined to marks; no separate dashboard surface.
function plate(l, theme, mobile, domain, title, note, quoteDepth) {
  const d = design(theme, mobile, domain, quoteDepth), { w, p, t, ty, g, inner } = d;
  const tr = (key) => msg(l, key);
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
        const label = v.date + ' · ' + num(v[key]) + (v.observed != null ? ' · ' + v.observed + ' ' + tr("text.observed-days") : '');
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
    b += fitText(p, y + ty.note, tr("text.repository-node-area-recorded-contributions-links-indicate-ownership"), ty.note, t.muted, inner);
    y += ty.note + g.group;
  };
  const languageMatrix = (matrix, authority) => {
    if (!matrix.rows.length) return;
    section(tr("text.language-composition-by-repository"));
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
    b += fitText(p, y + ty.note, tr("text.github-linguist-byte-share") + matrix.observed + '/' + matrix.total, ty.note, t.muted, inner);
    y += ty.note + g.group;
  };
  const finish = () => svg(w, Math.ceil(y + g.close), title, b);
  return { tr, metrics, bars, timeline, ribbon, network, languageMatrix, finish };
}
const catalog = {
  'paper-analysis': ['systems', "text.publication-structure"],
  'repository-analysis': ['systems', "text.repository-composition"],
  'language-analysis': ['systems', "text.source-language-distribution"],
  'resource-analysis': ['systems', "text.research-resource-structure"],
  'writing-analysis': ['systems', "text.writing-chronology"],
  'activity-analysis': ['evolution', "text.work-rhythm"],
  'collaboration-analysis': ['relations', "text.collaboration-outcomes-and-evolution"],
  'citation-analysis': ['impact', "text.citation-observations"],
  'resource-reception': ['impact', "text.resource-reception"],
  'adoption-analysis': ['impact', "text.repository-adoption-history"],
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
    const [domain, message] = catalog[id];
    return { id, domain, data, message };
  });
}
export function renderChapterAnalysis(surface, l, theme, mobile, quoteDepth) {
  const { id, domain, data: a, message } = surface;
  const tr = (key) => msg(l, key);
  const notes = {
    'paper-analysis': tr("text.publication-metadata-distinct-recorded-author-identities"),
    'repository-analysis': tr("text.public-catalog-and-observed-source-trees-different-scopes"),
    'language-analysis': tr("text.within-repository-byte-composition-exact-measured-shares"),
    'resource-analysis': tr("text.published-resource-metadata-no-inferred-model-or-dataset"),
    'writing-analysis': tr("text.observed-public-writing-records"),
    'activity-analysis': a.current?.from + ' — ' + a.current?.to,
    'collaboration-analysis': a.from + ' — ' + a.to + ' · ' + tr(a.recentSearchTruncated ? "text.partial-pr-search" : "text.public-pr-creation-cohort"),
    'citation-analysis': tr("text.counts-by-registry-missing-values-are-not-zero"),
    'resource-reception': tr("text.platform-reported-metrics-not-cross-platform-totals"),
    'adoption-analysis': tr("text.recorded-snapshots-of-source-repositories-no-interpolation"),
  };
  const p = plate(l, theme, mobile, domain, tr(message), notes[id], quoteDepth);
  const m = (key, value, detail) => [tr(key), value, detail];
  const show = (key, rows) => p.bars(tr(key), ordered(rows));
  switch (id) {
    case 'paper-analysis':
      p.metrics([m("text.papers",a.total),m("text.recorded-authors",a.authorRecords ? a.authors : '—', a.authorRecords + '/' + a.total)]);
      show("text.publication-types",a.types); show("text.venues",a.venues); show("text.publication-years",a.years); break;
    case 'repository-analysis':
      p.metrics([m("text.public-repositories",a.total),m("text.source-repositories",a.source),m("text.active-source-30-days",a.active30),m("text.observed-files",a.files,a.treeCoverage+'/'+a.source),m("text.tracked-tree-size",unit(a.treeBytes)),m("text.distinct-packages",a.dependencies)]);
      show("text.repository-classes",a.classes); show("text.licenses",a.licenses); show("text.declared-package-ecosystems",a.ecosystems); break;
    case 'language-analysis': p.languageMatrix(a[0],a[1]); break;
    case 'resource-analysis':
      p.metrics([m("text.resources",a.total),m("text.linked-models",a.linkedModels),m("text.linked-datasets",a.linkedDatasets)]);
      show("text.resource-types",a.types); show("text.reported-tasks",a.tasks); show("text.libraries-and-sdks",a.libraries); break;
    case 'writing-analysis': p.metrics([m("text.articles",a.total)]); show("text.publication-years",a.years); break;
    case 'activity-analysis': {
      const c = a.current;
      p.metrics([m("text.active-day-share",percent(c.activeDayRatio),c.activeDays+'/'+c.observed),m("text.contributions-per-observed-day",c.contributionsPerDay?.toFixed(1) ?? '—'),m("text.median-active-day",amount(c.activeDayMedian))]);
      p.timeline(tr("text.monthly-contribution-volume-partial-edge-months"),c.months,[['total',tr("text.contributions")],['active',tr("text.active-days")]]);
      const names = weekdays(l, 'short');
      p.bars(tr("text.mean-contributions-per-observed-weekday"),c.weekdays.filter(v=>v.mean!=null).map(v=>[names[v.index],Number(v.mean.toFixed(2))])); break;
    }
    case 'collaboration-analysis': {
      const r = a.prs;
      p.metrics([m("text.external-repositories",a.repositories),m("text.external-owners",a.organizations.length),m("text.observed-prs",r.total),m("text.merge-share-resolved",percent(r.resolvedMergeShare)),m("text.median-time-to-merge",hours(r.medianMergeHours),tr("text.merged-sample")+r.latencySamples),m("text.indexed-merged-prs",amount(a.indexedMerged))]);
      if (r.closedSamples) p.metrics([m("text.median-time-to-close-without-merge",hours(r.medianCloseHours),tr("text.closed-sample")+r.closedSamples)]);
      p.ribbon(tr("text.pr-outcomes-creation-cohort"),[[tr("text.merged"),r.states.MERGED],[tr("text.open"),r.states.OPEN],[tr("text.closed-without-merge"),r.states.CLOSED],...(r.unknown ? [[tr("text.unknown"),r.unknown]] : [])], [nativePalette[theme].merged,nativePalette[theme].success,nativePalette[theme].danger,nativePalette[theme].muted]);
      p.timeline(tr("text.pr-cohort-evolution"),r.created.map((v,i)=>({date:v.date,created:v.count,merged:r.merged[i].count})),[['created',tr("text.created")],['merged',tr("text.merged-from-cohort")]]); p.network(tr("text.external-contribution-network"),a.organizations,a.network); show("text.primary-languages-of-external-repositories",a.languages); break;
    }
    case 'citation-analysis':
      p.metrics(a.totals.map(v=>[v.name,amount(v.value),tr("text.observed")+v.observed+'/'+v.portfolioTotal]));
      for (const v of a.histories) if (v.samples.length > 1) p.timeline(v.title + ' · ' + v.registry,v.samples,[['citations',tr("text.citations")]],'stock');
      break;
    case 'resource-reception':
      for (const v of a.totals) p.metrics([[localized(l,v.kind),v.count],m("text.reported-downloads",amount(v.downloads.value),v.downloads.observed+'/'+v.count),m("text.likes",amount(v.likes.value),v.likes.observed+'/'+v.count)]);
      for (const v of a.histories) if (v.samples.length > 1) p.timeline(v.title,v.samples,[['downloads',tr("text.reported-downloads")],['likes',tr("text.likes")]],'stock');
      break;
    case 'adoption-analysis':
      p.timeline(tr("text.recorded-adoption"),a.history,[['stars',tr("text.stars")],['forks',tr("text.forks.5a02ae4d")],['subscribers',tr("text.watchers")]],'stock'); break;
  }
  return p.finish();
}
