import { livingTracesSection } from '../components/visitor-markup.mjs';
import { PROFILE_SECTIONS } from '../../domain/profile/sections.mjs';
import { T, esc } from '../svg/primitives.mjs';
import {
  picture,
  centered,
  details,
  anchor,
  sourceTreeUrl,
  groupFrame,
  chapterFrame,
  editorialHeading,
} from './markup.mjs';
const heading = (n, x, l, id) =>
  '<h2 align="center">' +
  picture('chapter-' + l + '-' + id, String(n).padStart(2, '0') + ' · ' + x)
    .replace(/^<p align="center">\n/, '')
    .replace(/\n<\/p>$/, '')
    .replace(/\n\s*/g, '') +
  '</h2>';

const sectionAnchor = (id) => '<a name="' + id + '"></a>';

export function renderReadme(l, brand, model, native, identity) {
  const { I, P, topologyNodes, repoByName, healthRows } = model;
  const {
    detailPanel,
    releasePanel,
    structuralDetails,
    publicationIntro,
    achievementGrid,
    workCatalog,
    healthPanel,
    contributorPanel,
  } = native;
  const { languageRail, navRail } = identity;
  const t = (a, b) => T(l, a, b);
  const achievements = achievementGrid();
  const sections = {
    works: [
      publicationIntro(l),
      workCatalog(l),
      P.works.hub.status === 'partial'
        ? '<p><sub>' +
          t('Some Hugging Face data could not be updated.', '部分 Hugging Face 数据未能更新。') +
          ' ' +
          esc(P.works.hub.unavailable.join(', ')) +
          '</sub></p>'
        : '',
      picture(
        'works-' + l,
        t('Public works · interactive view', '公开成果 · 交互视图'),
        I.blog ? new URL('arcade.html?scene=works#spatial', I.blog).href : '',
      ),
      picture('source-composition-' + l, t('Programming languages', '编程语言')),
      editorialHeading(3, t('Code and dependencies', '源码与依赖')),
      topologyNodes.length
        ? details(
            t('Module references', '模块引用关系'),
            topologyNodes
              .map((node, i) =>
                picture(
                  'source-topology-' + l + '-' + (i + 1),
                  node.id + ' · ' + t('Module references', '模块引用关系'),
                  sourceTreeUrl(repoByName.get(node.id)),
                ),
              )
              .join('\n\n'),
          )
        : '',
      groupFrame(structuralDetails(l)),
      groupFrame(detailPanel('manifests', l)),
      details(
        t('Shared dependencies', '共同依赖'),
        picture('typed-relations-' + l, t('Shared dependencies', '共同依赖')),
      ),
      groupFrame(releasePanel(l)),
    ],
    contributions: [
      contributorPanel(l),
      picture('relations-' + l, t('Contributions by repository', '各仓库贡献')),
      groupFrame(detailPanel('prs', l)),
    ],
    impact: [
      picture('impact-' + l, t('Repository impact and star history', '仓库影响与星标历史')),
      achievements ? editorialHeading(3, t('Achievements', '成就')) : '',
      achievements ? groupFrame(achievements) : '',
      details(
        t('Impact overview', '影响力概览'),
        picture('impact-overview-' + l, t('Impact overview', '影响力概览')),
      ),
      picture('health-' + l, t('Workflow status', '工作流状态')),
      healthRows.length ? editorialHeading(3, t('Workflow runs', '工作流运行记录')) : '',
      groupFrame(healthPanel(l)),
    ],
    evolution: [
      picture(
        'evolution-' + l,
        t('3D contribution history · interactive view', '三维贡献历史 · 交互视图'),
        I.blog ? new URL('arcade.html#spatial', I.blog).href : '',
      ),
      details(
        t('Project history', '项目发展历史'),
        picture(
          'history-overview-' + l,
          t('Project history', '项目发展历史'),
          I.blog ? new URL('archive.html', I.blog).href : '',
        ),
      ),
      groupFrame(detailPanel('events', l)),
    ],
    about: [
      brand.about,
      picture(
        'theory-' + l,
        t('Knowledge structure · interactive view', '知识结构 · 交互视图'),
        I.blog ? new URL('arcade.html?scene=theory#spatial', I.blog).href : '',
      ),
      picture('knowledge-' + l, t('Research topics by repository', '仓库与研究主题')),
      groupFrame(detailPanel('knowledge', l)),
    ],
  };
  return (
    [
      brand.hero,
      languageRail(),
      brand.links,
      model.livingTraces?.issue ? livingTracesSection(l, I, model.livingTraces) : '',
      navRail(l),
      ...PROFILE_SECTIONS.flatMap((s, i) => [
        sectionAnchor(s.id),
        heading(i + 1, s[l], l, s.id),
        chapterFrame(sections[s.id]),
      ]),
      '<p align="center"><a href="' +
        I.profileUrl +
        '/' +
        I.login +
        '/actions/workflows/update-profile.yml"><img src="' +
        I.profileUrl +
        '/' +
        I.login +
        '/actions/workflows/update-profile.yml/badge.svg?branch=main" height="22" alt="Profile updater"></a></p>',
      centered(
        '<sub>' +
          anchor(
            t('Automatically updated from public data.', '基于公开数据自动更新。'),
            './profile-data.json',
          ) +
          '</sub>',
      ),
      brand.footer,
    ]
      .filter(Boolean)
      .join('\n\n') + '\n'
  );
}
