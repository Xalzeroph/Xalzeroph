import { livingTracesSection } from '../components/visitor-markup.mjs';
import { eventGroup, EVENT_SECTIONS, PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { msg, esc } from '../svg/primitives.mjs';
import { chapterAnalysisSurfaces } from '../components/chapter-analytics.mjs';
import { contentBranch, compileDocument } from './tree.mjs';
import {
  picture, centered, anchor, semanticLink,
  sourceTreeUrl,
} from './markup.mjs';

const heading = (n, x, l, id) =>
  '<h2 align="center">' +
  picture('chapter-' + l + '-' + id, String(n).padStart(2, '0') + ' · ' + x)
    .replace(/^<p align="center">\n/, '')
    .replace(/\n<\/p>$/, '')
    .replace(/\n\s*/g, '') +
  '</h2>';

export function compileReadme(l, brand, model, native, identity) {
  const { I, P, D, topologyNodes, repoByName, healthRows, uniqueEvents } = model;
  const { detailPanel, releasePanel, structuralDetails, publicationIntro, achievementGrid,
    workCatalog, healthPanel, contributorPanel, eventTimeline, receptionPanel } = native;
  const { languageRail, navRail } = identity;
  const t = (key) => msg(l, key);
  const b = contentBranch;
  const catalog = (children) => b("text.catalog", children, true, 'catalog');
  const analytics = (children, open = false) => b("text.analytics", children, open, 'analytics');
  const records = (children, key = "text.records.c9163a87") => b(key, children, false, 'records');
  const art = (stem, key, url = '') => picture(stem + '-' + l, t(key), url);
  const analysis = new Map(chapterAnalysisSurfaces(model).map((v) => [v.id, v]));
  const view = (id) => { const v = analysis.get(id); return v ? art(id, v.message) : ''; };
  const site = (route) => I.blog ? new URL(route, I.blog).href : '';
  const works = workCatalog(l), collaboration = contributorPanel(l);
  const events = new Map();
  for (const event of uniqueEvents) {
    const key = eventGroup(event.type);
    if (!events.has(key)) events.set(key, []);
    events.get(key).push(event);
  }
  const sectionDomains = new Map(PROFILE_SECTIONS.map((v) => [v.id, v.domain]));
  const history = (key, label = "text.history") =>
    b(label, eventTimeline(l, events.get(key) || [], sectionDomains.get(EVENT_SECTIONS[key])), false, 'records');
  const categories = (groups) => groups.map(({ label, count, body }) =>
    b(label, body, true, null, count));
  const sourceNotice = P.works.hub.status === 'partial'
    ? '<p><sub>' + t("text.some-hugging-face-records-could-not-be-refreshed") +
      ' ' + esc(P.works.hub.unavailable.join(', ')) + '</sub></p>' : '';
  const sourceReferences = topologyNodes.map((node, i) =>
    picture('source-topology-' + l + '-' + (i + 1),
      node.id + ' · ' + t("text.module-references"),
      sourceTreeUrl(repoByName.get(node.id))));
  const repoTopics = D.researchSignals.length
    ? b("text.topics", [
        b("text.overview", art('knowledge', "text.research-topics-by-repository")),
        b("text.index", detailPanel('knowledge', l), false),
        b("text.trends", art('topic-history', "text.research-topic-history"), false),
        history('topics'),
      ], false) : history('topics');
  const sections = {
    works: [
      b("text.papers", [catalog([works.papers, publicationIntro(l)]), analytics(view('paper-analysis'))]),
      b("text.repositories.eaade9e4", [
        catalog(categories(works.repositories)),
        analytics([
          b("text.composition", view('repository-analysis')),
          b("text.languages", [art('source-composition', "text.programming-languages"), b("text.by-repository", view('language-analysis'), false), history('languages')]),
          b("text.structure", [
            b("text.files.4b3b2803", structuralDetails(l)),
            b("text.references", sourceReferences),
          ], false),
          b("text.dependencies.6b56f944", [
            b("text.individual", detailPanel('manifests', l)),
            b("text.shared", art('typed-relations', "text.shared-dependencies")),
          ], false),
          repoTopics,
          b("text.development", art('history-overview', "text.project-history", site('archive.html')), false),
          b("text.maintenance", healthRows.length
            ? art('health', "text.workflow-status") : '', false),
        ]),
        records([
          b("text.releases", releasePanel(l)),
          history('repositories', "text.lifecycle"),
          b("text.workflow-runs", healthPanel(l), false),
        ]),
      ]),
      b("text.resources.603b57e4", [catalog([...categories(works.resources), sourceNotice]), analytics(view('resource-analysis'))]),
      b("text.writing", [catalog(works.writing), analytics(view('writing-analysis'))]),
      b("text.activity", [
        b("text.overview", art('evolution', "text.3d-contribution-history-all-github-activity", site('arcade.html#spatial'))),
        b("text.comparison", art('activity-comparison', "text.contribution-calendars"), false),
        b("text.rhythm", view('activity-analysis'), false),
        history('activity', "text.other-records"),
      ]),
    ],
    contributions: [
      catalog([
        b("text.accepted", collaboration.accepted),
        b("text.other.1e0f5094", collaboration.other),
      ]),
      analytics([
        b("text.overview", art('relations', "text.contributions-by-repository")),
        b("text.outcomes-and-evolution", view('collaboration-analysis'), false),
      ], true),
      records([
        collaboration.latest,
        b("text.pull-requests.086d5c9e", detailPanel('prs', l), false),
        history('collaboration'),
      ], "text.records"),
    ],
    impact: [
      b("text.citations.0a963857", [catalog(receptionPanel(l, 'publication')), analytics(view('citation-analysis'))]),
      b("text.reception", [
        b("text.repositories.dd69c857", [
          b("text.overview", art('impact', "text.repository-impact")),
          b("text.trends", view('adoption-analysis'), false),
          history('reception', "text.milestones"),
        ]),
        b("text.resources.603b57e4", [catalog(['dataset', 'model', 'space'].map((kind) => receptionPanel(l, kind))), analytics(view('resource-reception'))]),
      ]),
      b("text.recognition", [
        b("text.achievements", achievementGrid()),
        history('recognition'),
      ]),
      b("text.community", [b("text.overview", art('impact-overview', "text.community")),
        b("text.trends", art('community-history', "text.community-history"), false),
        history('community')]),
    ],
    about: [
      b("text.profile", brand.profile),
      b("text.philosophy", brand.philosophy),
    ],
  };
  const preface = [
    brand.hero,
    languageRail(l),
    brand.links,
    model.livingTraces?.issue ? livingTracesSection(l, I, model.livingTraces) : '',
    navRail(l),
  ];
  const epilogue = [
    centered(semanticLink('<img src="' + esc(I.profileUrl + '/' + I.login +
      '/actions/workflows/update-profile.yml/badge.svg?branch=main') +
      '" height="22" alt="Profile updater">', I.profileUrl + '/' + I.login +
      '/actions/workflows/update-profile.yml')),
    centered('<sub>' + anchor(t("text.automatically-updated-from-public-data"),
      './profile-data.json') + '</sub>'),
    brand.footer,
  ];
  const document = compileDocument(l, preface, sections, epilogue, heading);
  return document;
}
