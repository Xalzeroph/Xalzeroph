import { PROFILE_SECTIONS } from '../../domain/profile/sections.ts';
import { msg, localeDirection } from '../typography/messages.ts';
import { disclosureFrame, groupBoundary, editorialMark } from './markup.mjs';

// Branches own disclosure and semantic hierarchy; native leaves own their artwork.
export function contentBranch(message, children, open = true, role = null, count = null) {
  const parts = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return parts.length ? { message, open, role, count, children: parts } : null;
}

// Emit markup and its semantic source ranges together, without reparsing chapter HTML.
export function compileDocument(locale, preface, sections, epilogue, chapterHeading) {
  const chunks = [];
  const fragments = [];
  let offset = 0;
  const rtl = localeDirection(locale) === 'rtl';
  const write = (value) => {
    const projected = rtl
      ? value.replace(/<(p|div|sub|summary|td|th|li|h[1-6])\b([^>]*?)(?<!\/)>/g,
          (tag, name, attributes) => /\bdir=/.test(attributes) ? tag : '<' + name + attributes + ' dir="auto">')
      : value;
    chunks.push(projected);
    offset += projected.length;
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
    if (typeof node !== 'object') {
      fragment(typeof node === 'function' ? node(context) : node, context);
      return;
    }
    // Only structural branches own a rail. Leaf payloads (including native
    // card-internal disclosures) occupy the full remaining reading width.
    const grouped = node.children.some(child => typeof child === 'object');
    const role = node.role ?? (context.depth === 0 ? 'branch' : null);
    const mark = role && context.domain ? editorialMark(context.domain, role) : '';
    const [start, end] = disclosureFrame(msg(locale, node.message), node.open, mark,
      grouped || context.depth === 0 || Boolean(node.role) || node.count != null, node.count);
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
    block(() => fragment(chapterHeading(i + 1, msg(locale, section.message), locale, section.id), {
      ...owner, chapter: section,
    }));
    const children = sections[section.id].filter(Boolean);
    // The chapter artwork already bounds its section. An additional quote
    // would repeat that boundary without representing a parent-child edge.
    if (children.length) block(() => sequence(children, owner));
  }
  for (const node of epilogue.filter(Boolean))
    block(() => emit(node, context(null)));
  write('\n');
  return { markup: chunks.join(''), fragments };
}
