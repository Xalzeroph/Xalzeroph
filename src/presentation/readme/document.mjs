import { livingTracesSection } from '../components/visitor-markup.mjs';
import { PROFILE_SECTIONS, eventGroup } from '../../domain/profile/sections.ts';
import { T, esc } from '../svg/primitives.mjs';
import {
  picture, centered, details, anchor, semanticLink, inlineFields,
  sourceTreeUrl, groupFrame, chapterFrame,
} from './markup.mjs';

const heading = (n, x, l, id) =>
  '<h2 align="center">' +
  picture('chapter-' + l + '-' + id, String(n).padStart(2, '0') + ' · ' + x)
    .replace(/^<p align="center">\n/, '')
    .replace(/\n<\/p>$/, '')
    .replace(/\n\s*/g, '') +
  '</h2>';

const sectionAnchor = (id) => '<a name="' + id + '"></a>';

// Branches own disclosure state; leaves retain their original native or artistic rendering.
function contentBranch(l, en, zh, children, open = true) {
  const parts = (Array.isArray(children) ? children : [children]).filter(Boolean);
  const body = parts.join('\n\n');
  return details(T(l, en, zh), parts.some((part) => part.startsWith('<details')) ? groupFrame(body) : body, { open });
}

export function renderReadme(l, brand, model, native, identity) {
  const { I, P, D, topologyNodes, repoByName, healthRows, uniqueEvents } = model;
  const { detailPanel, releasePanel, structuralDetails, publicationIntro, achievementGrid,
    workCatalog, healthPanel, contributorPanel, eventTimeline, receptionPanel, contributionAnalysis, portfolioDistribution } = native;
  const { languageRail, navRail } = identity;
  const t = (en, zh) => T(l, en, zh);
  const b = (en, zh, children, open = true) => contentBranch(l, en, zh, children, open);
  const catalog = (children) => b('Catalog', '目录', children);
  const analytics = (children) => b('Analytics', '分析', children);
  const art = (stem, en, zh, url = '') => picture(stem + '-' + l, t(en, zh), url);
  const site = (route) => I.blog ? new URL(route, I.blog).href : '';
  const works = workCatalog(l), collaboration = contributorPanel(l);
  const events = new Map();
  for (const event of uniqueEvents) {
    const key = eventGroup(event.type);
    if (!events.has(key)) events.set(key, []);
    events.get(key).push(event);
  }
  const history = (key, en = 'History', zh = '历史') =>
    b(en, zh, eventTimeline(l, events.get(key) || []), false);
  const categories = (groups) => groups.map(({ label, count, body }) =>
    b(label[0] + ' · ' + count, label[1] + ' · ' + count, body));
  const sourceNotice = P.works.hub.status === 'partial'
    ? '<p><sub>' + t('Some Hugging Face data could not be updated.', '部分 Hugging Face 数据未能更新。') +
      ' ' + esc(P.works.hub.unavailable.join(', ')) + '</sub></p>' : '';
  const sourceReferences = topologyNodes.map((node, i) =>
    picture('source-topology-' + l + '-' + (i + 1),
      node.id + ' · ' + t('Module references', '模块引用关系'),
      sourceTreeUrl(repoByName.get(node.id))));
  const repoTopics = D.researchSignals.length
    ? b('Topics', '研究主题', [
        b('Overview', '概览', art('knowledge', 'Research topics by repository', '仓库与研究主题')),
        b('Index', '索引', detailPanel('knowledge', l), false),
        b('Trends', '趋势', art('topic-history', 'Research topic history', '研究主题历史'), false),
        history('topics'),
      ], false) : history('topics');
  const sections = {
    works: [
      b('Papers', '论文', [catalog([works.papers, publicationIntro(l)]), analytics(portfolioDistribution(l, ['publication']))]),
      b('Repositories', '代码仓库', [
        catalog([
          b('Inventory', '仓库', categories(works.repositories)),
          b('Records', '记录', [
            b('Releases', '版本发布', releasePanel(l)),
            history('repositories', 'Lifecycle', '生命周期'),
            b('Workflow runs', '工作流运行', healthPanel(l), false),
          ], false),
        ]),
        analytics([
          b('Languages', '编程语言', [art('source-composition', 'Programming languages', '编程语言'), history('languages')]),
          b('Structure', '源码结构', [
            b('Files', '文件与大小', structuralDetails(l)),
            b('References', '模块引用', sourceReferences),
          ], false),
          b('Dependencies', '依赖', [
            b('Individual', '项目依赖', detailPanel('manifests', l)),
            b('Shared', '共同依赖', art('typed-relations', 'Shared dependencies', '共同依赖')),
          ], false),
          repoTopics,
          b('Development', '发展', art('history-overview', 'Project history', '项目发展历史', site('archive.html')), false),
          b('Maintenance', '维护', healthRows.length
            ? art('health', 'Workflow status', '工作流状态') : '', false),
        ]),
      ]),
      b('Resources', '研究资源', [catalog([...categories(works.resources), sourceNotice]), analytics(portfolioDistribution(l, ['dataset', 'model', 'space']))]),
      b('Writing', '文章', catalog(works.writing)),
      b('Portfolio', '成果结构', art('works', 'Public works · interactive view', '公开成果 · 交互视图', site('arcade.html?scene=works#spatial'))),
      b('Activity', '工作活动', [
        b('Overview', '概览', art('evolution', '3D contribution history · all GitHub activity', '三维贡献历史 · 全部 GitHub 活动', site('arcade.html#spatial'))),
        b('Comparison', '周期对比', art('activity-comparison', 'Contribution calendars', '贡献日历'), false),
        history('activity', 'Other records', '其他活动记录'),
      ]),
    ],
    contributions: [
      catalog([
        b('Repositories', '协作仓库', [
          b('Accepted', '已接受贡献', collaboration.accepted),
          b('Other', '其他参与', collaboration.other),
        ]),
        b('Records', '贡献记录', [
          collaboration.latest,
          b('Pull requests', 'PR 历史', detailPanel('prs', l), false),
          history('collaboration'),
        ]),
      ]),
      analytics([
        b('Overview', '概览', art('relations', 'Contributions by repository', '各仓库贡献')),
        b('Outcomes', '结果', contributionAnalysis(l, 'states'), false),
        b('Trends', '趋势', contributionAnalysis(l, 'trends'), false),
      ]),
    ],
    impact: [
      b('Citations', '学术引用', receptionPanel(l, 'publication')),
      b('Reception', '成果反馈', [
        b('Repositories', '仓库', [
          b('Overview', '概览', art('impact', 'Repository impact', '仓库影响')),
          b('Trends', '趋势', art('star-history', 'Star history', '星标历史'), false),
          history('reception', 'Milestones', '里程碑'),
        ]),
        b('Resources', '研究资源', ['dataset', 'model', 'space'].map((kind) => receptionPanel(l, kind))),
      ]),
      b('Recognition', '认可', [
        catalog(b('Achievements', '成就', achievementGrid())),
        history('recognition'),
      ]),
      b('Community', '社区', [b('Overview', '概览', art('impact-overview', 'Community', '社区')),
        b('Trends', '趋势', art('community-history', 'Community history', '社区历史'), false)]),
    ],
    about: [
      b('Profile', '个人介绍', [brand.profile, history('identity')]),
      b('Philosophy', '思想', brand.philosophy, false),
      b('Knowledge', '知识体系', art('theory', 'Knowledge structure · interactive view', '知识结构 · 交互视图', site('arcade.html?scene=theory#spatial'))),
    ],
  };
  return [
    brand.hero,
    languageRail(l),
    brand.links,
    model.livingTraces?.issue ? livingTracesSection(l, I, model.livingTraces) : '',
    navRail(l),
    ...PROFILE_SECTIONS.flatMap((s, i) => [
      sectionAnchor(s.id),
      heading(i + 1, s[l], l, s.id),
      chapterFrame(sections[s.id]),
    ]),
    centered(inlineFields([
      semanticLink('<img src="' + esc(I.profileUrl + '/' + I.login +
        '/actions/workflows/update-profile.yml/badge.svg?branch=main') +
        '" height="22" align="absmiddle" alt="Profile updater">', I.profileUrl + '/' + I.login +
        '/actions/workflows/update-profile.yml'),
      '<sub>' + anchor(t('Automatically updated from public data.', '基于公开数据自动更新。'),
        './profile-data.json') + '</sub>',
    ])),
    brand.footer,
  ].filter(Boolean).join('\n\n') + '\n';
}
