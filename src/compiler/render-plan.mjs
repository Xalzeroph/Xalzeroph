import {
  traceCardLayout,
  traceCardArt,
  portraitInput,
} from '../presentation/components/visitor-art.mjs';
import { hash } from '../core/hash.ts';
import { PROFILE_SECTIONS } from '../domain/profile/sections.ts';
import { themes, panelFrame, svg } from '../presentation/svg/primitives.mjs';
import { detailIds, detailStem } from '../presentation/model.mjs';
export function createRenderPlan({ model, identity, panels, native, icons, octicons, sources }) {
  const { D, I, R, C, P, observedHistory, topologyNodes, detailPages } = model;
  const jobs = [];
  const names = new Map(R.map((v) => [v.name, v.fullName.toLowerCase()]));
  const known = new Set([
    ...names.values(),
    ...C.repositories.map((v) => v.repository.toLowerCase()),
  ]);
  const references = (value) => {
    const result = new Set(),
      visited = new Set(),
      stack = [value];
    while (stack.length) {
      const v = stack.pop();
      if (typeof v === 'string') {
        const url = v.match(/^https:\/\/github\.com\/([^/"?#\s]+)\/([^/"?#\s]+)/);
        const id = url ? (url[1] + '/' + url[2]).toLowerCase() : (names.get(v) ?? v.toLowerCase());
        if (known.has(id)) result.add(id);
      } else if (v && typeof v === 'object' && !visited.has(v)) {
        visited.add(v);
        for (const x of Object.values(v)) stack.push(x);
      }
    }
    return [...result].sort();
  };
  const add = (name, input, render, repositories = []) =>
    jobs.push({ name, input: hash(JSON.stringify(input)), render, repositories });
  // A recipe is parameterized by data dependencies and display variants.
  // The filename is also part of the key, so variants never alias.
  function surface(stem, data, render, domain = null, external = null) {
    const key = hash(JSON.stringify(data)),
      repositories = references(data);
    for (const theme of Object.keys(themes)) {
      const input = hash(JSON.stringify([key, external?.[theme]]));
      for (const mobile of [false, true])
        for (const locale of ['en', 'zh']) {
          const name =
            (typeof stem === 'function' ? stem(locale) : stem + '-' + locale) +
            '-' +
            (mobile ? 'mobile' : 'desktop') +
            '-' +
            theme +
            '.svg';
          jobs.push({
            name,
            input,
            repositories,
            render: async () => {
              const content = await render(locale, theme, mobile);
              return domain ? panelFrame(content, theme, domain) : content;
            },
          });
        }
    }
  }
  surface(
    'hero',
    [I.login, I.name, I.bio, sources.header],
    (l, t, m) => identity.hero(l, m, t),
    null,
    sources['hero-art'],
  );
  for (const [i, section] of PROFILE_SECTIONS.entries())
    surface(
      (l) => 'chapter-' + l + '-' + section.id,
      [section, i, sources.icons],
      (l, t, m) => identity.chapterArt(l, t, m, section, i),
    );
  surface('identity-meaning', null, identity.identityMeaning);
  surface('theory', sources.anchors, panels.theoryAtlas, 'knowledge', sources.theory);
  for (const [i, node] of topologyNodes.entries())
    surface(
      (l) => 'source-topology-' + l + '-' + (i + 1),
      [node.id, node.references],
      (l, t, m) => panels.sourceReferencePanel(l, t, m, node),
      'systems',
    );
  surface('history-overview', observedHistory, panels.historyOverview, 'evolution');
  surface(
    'impact-overview',
    [
      D.repositories.totals,
      P.analytics.adoption.subscribers,
      I.followers,
      I.following,
      D.achievements.length,
    ],
    panels.impactOverview,
    'impact',
  );
  surface(
    'typed-relations',
    [P.projectGraph.dependencyDeclarations, P.projectGraph.repositoryDependencies],
    panels.typedRelations,
    'relations',
  );
  surface(
    'knowledge',
    [
      R,
      D.visualModel.selection.researchSignals,
      D.researchSignals,
      P.analytics.technologies,
      P.projectGraph.nodes.map(({ id, technologies }) => [id, technologies]),
    ],
    (l, t, m) => panels.dataPanel('knowledge', l, t, m, 'knowledge'),
    'knowledge',
  );
  surface(
    'relations',
    [C.repositories, C.contributorPortfolio],
    (l, t, m) => panels.dataPanel('collaboration', l, t, m, 'relations'),
    'relations',
  );
  surface(
    'evolution',
    [D.contributions.current, D.contributions.previous, D.releases, R, P.events],
    (l, t, m) => panels.dataPanel('evolution', l, t, m, 'evolution'),
    'evolution',
  );
  surface(
    'impact',
    [D.repositories.totals, D.stars.history, R, P.analytics.adoption.subscribers],
    panels.impact,
    'impact',
  );
  surface(
    'source-composition',
    [D.languages, D.visualModel.languageColorAuthority?.colors],
    panels.sourceCompositionArt,
    'systems',
    sources.composition,
  );
  surface(
    'works',
    [P.works.items, I.publicRepos, D.repositories.totals, P.analytics.shipping.releases365],
    panels.worksArt,
    'systems',
    sources.works,
  );
  surface('footer', null, identity.footer);
  surface('health', P.analytics.workflowHealth, panels.healthArt, 'health');
  const maxTopic = Math.max(1, ...D.researchSignals.map((v) => v.score));
  for (const id of detailIds)
    for (const [i, rows] of detailPages(id).entries())
      surface(
        (l) => detailStem(id, l, i),
        [rows, id === 'knowledge' ? maxTopic : null],
        (l, t, m) => panels.detailArt(id, rows, l, t, m),
        id === 'knowledge' ? 'knowledge' : 'systems',
      );
  for (const theme of Object.keys(themes)) {
    for (const name of Object.keys(octicons))
      add(icons.nativeIconName(name, theme), octicons[name], () =>
        icons.nativeIconArt(name, theme),
      );
    for (const v of identity.uniqueLinks)
      add(identity.linkKey(v) + '-' + theme + '.svg', v, () => identity.linkBadge(v, theme));
    for (const l of ['en', 'zh'])
      for (const section of PROFILE_SECTIONS)
        add(identity.navKey(l, section.id) + '-' + theme + '.svg', [section, sources.icons], () =>
          identity.navigationBadge(l, section.id, section[l], theme),
        );
    for (const [l, id, label] of [
      ['en', 'english', 'English'],
      ['zh', 'chinese', '中文'],
    ])
      add(identity.navKey(l, id) + '-' + theme + '.svg', [label, sources.icons], () =>
        identity.navigationBadge(l, id, label, theme),
      );
    for (const [name, input, render] of native.semanticAssets(theme)) add(name, input, render);
  }
  return jobs;
}

// Register the immutable full-width habitat geometry before simulation.
// Feedback changes the response tiles and the artwork, not the local
// dimensions of heading, invitation or message bands.
export function registerTraceCardJobs(jobs, summary) {
  const recipes = new Map();
  const populate = (state) => {
    if (!state?.issue) return;
    for (const theme of Object.keys(themes))
      for (const mobile of [false, true])
        for (const locale of ['en', 'zh']) {
          const layout = traceCardLayout(locale, theme, mobile, state);
          for (const part of layout.slices) {
            const name =
              'living-traces-card-' +
              part.key +
              '-' +
              locale +
              '-' +
              (mobile ? 'mobile' : 'desktop') +
              '-' +
              theme +
              '.svg';
            const recipe = recipes.get(name) ?? { name };
            if (!recipes.has(name)) {
              recipes.set(name, recipe);
              jobs.push(recipe);
            }
            if (part.width === 100)
              recipe.geometrySvg = svg(part.pixels, part.end - part.top, part.key, '');
            recipe.input = hash(JSON.stringify([portraitInput, layout.h, layout.portrait, part]));
            // A base tile and its actor overlay share the same late-bound art.
            let rendered;
            recipe.render = () =>
              (rendered ??= traceCardArt(locale, theme, mobile, state, part.key, layout));
          }
        }
  };
  populate(summary);
  return populate;
}
