import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { T } from '../svg/primitives.mjs';
import { disclosureFrame, groupBoundary, editorialMark } from './markup.mjs';

// Branches own disclosure and semantic hierarchy; native leaves own their artwork.
export function contentBranch(en, zh, children, open = true) {
  const parts = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return parts.length ? { en, zh, open, children: parts } : null;
}

// Emit markup and its semantic source ranges together, without reparsing chapter HTML.
export function compileDocument(locale, preface, sections, epilogue, chapterHeading) {
  const chunks = [];
  const fragments = [];
  let offset = 0;
  const write = (value) => {
    chunks.push(value);
    offset += value.length;
  };
  const fragment = (value, context) => {
    const start = offset;
    write(value);
    fragments.push({ ...context, start, end: offset });
  };
  const sequence = (nodes, context) => {
    for (const [i, node] of nodes.entries()) {
      if (i) write('\n\n');
      emit(node, context);
    }
  };
  const emit = (node, context) => {
    if (typeof node === 'string') {
      fragment(node, context);
      return;
    }
    const mark = context.depth === 0 && context.domain
      ? editorialMark(context.domain)
      : '&#8194;'.repeat(context.depth);
    const [start, end] = disclosureFrame(T(locale, node.en, node.zh), node.open, mark);
    // One chapter-level rail; nested disclosures retain their logical tree
    // without consuming another column of the mobile reading surface.
    const grouped = context.quoteDepth === 0 && node.children.some((child) =>
      typeof child === 'string' ? child.startsWith('<details') : true,
    );
    write(start);
    if (grouped) write(groupBoundary[0]);
    sequence(node.children, {
      ...context,
      depth: context.depth + 1,
      quoteDepth: context.quoteDepth + Number(grouped),
      closedDepth: context.closedDepth + Number(!node.open),
      visible: context.visible && node.open,
    });
    if (grouped) write(groupBoundary[1]);
    write(end);
  };
  const context = (territory, scope = territory) => ({
    territory, scope, depth: 0, quoteDepth: 0, closedDepth: 0, visible: true,
  });
  const block = (render) => {
    if (offset) write('\n\n');
    render();
  };
  for (const node of preface.filter(Boolean))
    block(() => emit(node, context(null, 'preface')));
  for (const [i, section] of PROFILE_SECTIONS.entries()) {
    const owner = { ...context(section.id), domain: section.domain };
    block(() => write('<a name="' + section.id + '"></a>'));
    block(() => fragment(chapterHeading(i + 1, section[locale], locale, section.id), {
      ...owner, chapter: section,
    }));
    const children = sections[section.id].filter(Boolean);
    if (children.length) block(() => {
      write(groupBoundary[0]);
      sequence(children, { ...owner, quoteDepth: owner.quoteDepth + 1 });
      write(groupBoundary[1]);
    });
  }
  for (const node of epilogue.filter(Boolean))
    block(() => emit(node, context(null)));
  write('\n');
  return { markup: chunks.join(''), fragments };
}
