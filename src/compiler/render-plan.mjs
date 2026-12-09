import {
  traceCardLayout,
  traceCardArt,
  traceCardGeometry,
  portraitInput,
} from '../presentation/components/visitor-art.mjs';
import { LOCALES, THEMES, VIEWPORTS, variantName } from '../presentation/layout/variants.mjs';
import { nativeIconAssets } from '../presentation/icons/render.mjs';
import { hash } from '../core/hash.ts';
import { localeIdentity } from '../presentation/typography/messages.ts';
import { PROFILE_SECTIONS, ACTIVITY_RESIDENT } from '../domain/profile/sections.ts';
import { panelFrame, svg } from '../presentation/svg/primitives.mjs';
import { detailIds, detailStem } from '../presentation/model.mjs';
import { chapterAnalysisSurfaces, renderChapterAnalysis } from '../presentation/components/chapter-analytics.mjs';
export function createRenderPlan({ model, identity, panels, native, rails, sources, signatures, documents }) {
  const { D, I, R, C, P, observedHistory, topologyNodes, detailPages } = model;
  const jobs = [];
  const localeIdentities = new Map(LOCALES.map(locale => [locale, localeIdentity(locale)]));
  const depths = new Map();
  for (const [,doc] of documents) for (const {start,end,quoteDepth} of doc.fragments) {
    for (const match of doc.markup.slice(start,end).matchAll(/\b(?:srcset|src)="\.\/assets\/atelier\/([^" ]+\.svg)"/g))
      depths.set(match[1],Math.max(depths.get(match[1])??0,quoteDepth));
  }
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
  const add = (signature, name, input, render, repositories = []) =>
    jobs.push({ name, signature, input: hash(['native-artwork', name, input]), render, repositories });
  // A surface's producer, data and presentation parameters define its
  // computation. The public filename is merely an address.
  function surface(signature, stem, data, render, domain = null, external = null, resident = null, localized = true) {
    const key = hash(data),
      repositories = references(data);
    const producer = stem;
    for (const theme of THEMES) {
      for (const viewport of VIEWPORTS)
        for (const locale of LOCALES) {
          const mobile = viewport === 'mobile';
          const name = variantName(
            stem.includes('{locale}') ? stem.replace('{locale}', locale) : stem + '-' + locale, viewport, theme,
          );
          const quoteDepth = depths.get(name) ?? 0;
          const language = localized ? localeIdentities.get(locale) : null;
          const input = hash(['surface', producer, key, language, theme, mobile, domain, external?.[theme], quoteDepth]);
          jobs.push({
            name,
            signature,
            input,
            repositories,
            resident,
            localized,
            render: async () => {
              const content = await render(locale, theme, mobile, quoteDepth);
              return domain ? panelFrame(content, theme, domain) : content;
            },
          });
        }
    }
  }
  surface(signatures.brand,
    'hero',
    [I.login, I.name, I.bio, sources.header],
    (_locale, t, m) => identity.hero(m, t),
    null,
    sources['hero-art'],
    null,
    false,
  );
  for (const [i, section] of PROFILE_SECTIONS.entries())
    surface(signatures.brand,
      'chapter-{locale}-' + section.id,
      [section, i, sources.icons],
      (l, t, m) => identity.chapterArt(l, t, m, section, i),
    );
  surface(signatures.brand, 'identity-meaning', null,
    (_locale, theme, mobile) => identity.identityMeaning(theme, mobile),
    null, null, null, false);
  for (const [i, node] of topologyNodes.entries())
    surface(signatures.panels,
      'source-topology-{locale}-' + (i + 1),
      [node.id, node.references],
      (l, t, m, depth) => panels.sourceReferencePanel(l, t, m, node, depth),
      'systems',
    );
  surface(signatures.panels, 'history-overview', [observedHistory, R, D.releases], (l,t,m,depth) => panels.historyOverview(l,t,m,'repositories',depth), 'evolution');
  surface(signatures.panels, 'topic-history', observedHistory, (l, t, m, depth) => panels.historyOverview(l, t, m, 'topics', depth), 'knowledge');
  surface(signatures.panels, 'community-history', observedHistory, (l, t, m, depth) => panels.historyOverview(l, t, m, 'community', depth), 'impact');
  surface(signatures.panels,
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
  surface(signatures.panels,
    'typed-relations',
    [P.projectGraph.dependencyDeclarations, P.projectGraph.repositoryDependencies],
    panels.typedRelations,
    'systems',
  );
  surface(signatures.panels,
    'knowledge',
    [
      R,
      D.visualModel.selection.researchSignals,
      D.researchSignals,
      P.analytics.technologies,
      P.projectGraph.nodes.map(({ id, technologies }) => [id, technologies]),
    ],
    (l, t, m, depth) => panels.dataPanel('knowledge', l, t, m, 'knowledge', depth),
    'knowledge',
  );
  surface(signatures.panels,
    'relations',
    [C.repositories, C.contributorPortfolio],
    (l, t, m, depth) => panels.dataPanel('collaboration', l, t, m, 'relations', depth),
    'relations',
  );
  surface(signatures.panels,
    'evolution',
    [D.contributions.current, D.contributions.previous],
    (l, t, m, depth) => panels.dataPanel('evolution', l, t, m, 'evolution', depth),
    'evolution',
    null,
    ACTIVITY_RESIDENT,
  );
  surface(signatures.panels, 'activity-comparison', [D.contributions.current, D.contributions.previous], panels.activityComparison, 'evolution');
  surface(signatures.panels,
    'impact',
    [D.repositories.totals, R, P.analytics.adoption.subscribers],
    panels.impact,
    'impact',
  );
  surface(signatures.panels,
    'source-composition',
    [D.languages, D.visualModel.languageColorAuthority?.colors],
    panels.sourceCompositionArt,
    'systems',
    sources.composition,
  );
  for (const analysis of chapterAnalysisSurfaces(model))
    surface(signatures.panels, analysis.id, analysis.data, (l, t, m, depth) => renderChapterAnalysis(analysis, l, t, m, depth), analysis.domain);
  surface(signatures.brand, 'footer', null, identity.footer);
  surface(signatures.panels, 'health', P.analytics.workflowHealth, panels.healthArt, 'health');
  const maxTopic = Math.max(1, ...D.researchSignals.map((v) => v.score));
  for (const id of detailIds)
    for (const [i, rows] of detailPages(id).entries())
      surface(signatures.panels,
        detailStem(id, '{locale}', i),
        [rows, id === 'knowledge' ? maxTopic : null],
        (l, t, m, depth) => panels.detailArt(id, rows, l, t, m, depth),
        id === 'knowledge' ? 'knowledge' : 'systems',
      );
  for (const theme of THEMES) {
    for (const [signature, producer] of [[signatures.icons, nativeIconAssets], [signatures.rails, rails.assets]])
      for (const [name, input, render] of producer(theme)) add(signature, name, input, render);
    for (const [name, input, render] of native.semanticAssets(theme)) add(signatures.native, name, input, render);
  }
  return jobs;
}

// The original visual grid is authoritative. Only an unlinked, full-width
// bottom-edge viewport is an actor habitat; all other tiles are static.
export function registerTraceCardJobs(jobs, summary, signature) {
  const recipes = new Map();
  const populate = (state) => {
    if (!state?.issue) return;
    for (const theme of THEMES)
      for (const viewport of VIEWPORTS)
        for (const locale of LOCALES) {
          const mobile = viewport === 'mobile';
          const layout = traceCardLayout(locale, theme, mobile, state);
          for (const part of layout.slices) {
            const name = variantName('living-traces-card-' + part.key + '-' + locale, viewport, theme);
            const recipe = recipes.get(name) ?? { name, signature };
            if (!recipes.has(name)) {
              recipes.set(name, recipe);
              jobs.push(recipe);
            }
            recipe.habitat = !part.action && part.width === 100 && part.end === layout.h;
            recipe.partialFrame = recipe.habitat;
            if (recipe.habitat) recipe.geometrySvg = traceCardGeometry(layout, part);
            // The prepared slice already contains localized text and its final positions.
            recipe.input = hash(['trace-card', mobile, portraitInput, layout.d, layout.h, layout.portrait, part]);
            let rendered;
            recipe.render = () =>
              (rendered ??= traceCardArt(locale, theme, mobile, state, part.key, layout));
          }
        }
  };
  populate(summary);
  return populate;
}
