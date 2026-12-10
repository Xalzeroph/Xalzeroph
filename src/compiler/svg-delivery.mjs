import { DISPLAY_VIEWS, selectPicture, closedDetails, compactPictureSources } from '../presentation/layout/variants.mjs';
import { execFileSync } from 'node:child_process';
import { hash, hashBytes } from '../core/hash.ts';
import { mapConcurrent } from '../core/concurrency.ts';
import { rendererSignature } from './dependency-graph.ts';
import { rasterDimensions } from './raster-delivery.ts';
const sourcePattern = /(?:src|srcset)="\.\/assets\/atelier\/([^"]+\.svg)"/g;
export const projectSourceUrls = (markup, outputName) =>
  markup.replace(sourcePattern, (attribute, name) => attribute.replace(name, outputName(name)));
const dimensions = /^<svg[^>]*width="([\d.]+)" height="([\d.]+)" viewBox="0 0 ([\d.]+) ([\d.]+)"/;
const motionStyle =
  '<style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>';
// A fragment selects one scene. Browsers lacking :has still render the
// original, spatially isolated viewBox without any change in appearance.
const sceneVisibilityStyle =
  '<style>:root:has(view:target) .delivery-scene{display:none}:root:has(view:target) view:target + .delivery-scene{display:inline}</style>';

// Compile only co-visible, same-size, self-contained SVGs. Every view uses
// the same intrinsic dimensions as its original independent image.
function visibility(pages) {
  const densities = [...new Set(pages.flatMap(([, markup]) =>
    [...markup.matchAll(/max-resolution:\s*([\d.]+)dppx/g)].map(m => Number(m[1])),
  ))].sort((a, b) => a - b);
  const views = [...DISPLAY_VIEWS, ...densities.flatMap(density =>
    DISPLAY_VIEWS.map(view => ({ ...view, density })))];
  const visible = new Map(),
    selections = new Map(),
    mark = (name, index) => visible.set(name, (visible.get(name) ?? 0n) | (1n << BigInt(index)));
  for (const [index, [, markup]] of pages.entries()) {
    const folded = [];
    let hidden = 0;
    for (const picture of markup.matchAll(
      /<\/?details\b[^>]*>|<picture\b[^>]*>[\s\S]*?<\/picture>/g,
    )) {
      const s = picture[0];
      if (s.startsWith('</details')) {
        if (folded.pop()) hidden--;
        continue;
      }
      if (s.startsWith('<details')) {
        const closed = closedDetails(s);
        folded.push(closed);
        if (closed) hidden++;
        continue;
      }
      const variants = selectPicture(s, views);
      if (!variants) continue;
      for (const [i, { name }] of variants.entries()) {
        const viewIndex = index * views.length + i;
        mark(name, viewIndex);
        if (!selections.has(viewIndex)) selections.set(viewIndex, []);
        selections.get(viewIndex).push({ name, expanded: hidden === 0 });
      }
    }
  }
  return { visible, selections, views };
}

// Match the same picture occurrence across its two color-scheme projections.
// A source shared by incompatible contexts stays independent.
function themePairs(pages, selections, views) {
  const viewIndex = new Map(views.map((v, i) => [JSON.stringify([v.viewport, v.density, v.theme]), i]));
  const mates = new Map();
  const register = (name, other, theme) => {
    const previous = mates.get(name);
    if (previous === undefined) mates.set(name, { other, theme });
    else if (previous && (previous.other !== other || previous.theme !== theme)) mates.set(name, null);
  };
  for (let page = 0; page < pages.length; page++)
    for (const [i, view] of views.entries()) {
      if (view.theme !== 'light') continue;
      const dark = viewIndex.get(JSON.stringify([view.viewport, view.density, 'dark']));
      const lightRows = selections.get(page * views.length + i) ?? [];
      const darkRows = selections.get(page * views.length + dark) ?? [];
      for (const [j, { name }] of lightRows.entries()) {
        const other = darkRows[j]?.name;
        if (!other) continue;
        register(name, other, 'light');
        register(other, name, 'dark');
      }
    }
  return [...mates].flatMap(([name, mate]) =>
    mate?.theme === 'light' && mate.other !== name &&
    mates.get(mate.other)?.other === name && mates.get(mate.other)?.theme === 'dark'
      ? [[name, mate.other]] : []);
}

// Paint is a projection of a scene, not part of its geometry or motion.
// Factor only literal paint attributes; all text, paths, transforms,
// animation timing, embedded rasters and references must be identical.
const paintAttribute = /(\s)(fill|stroke|stop-color|flood-color|lighting-color|color|opacity|fill-opacity|stroke-opacity|stop-opacity|flood-opacity)="([^"]*)"/g;
const literalPaint = (value) =>
  /^(?:#[a-f\d]{3,8}|[a-z]+|(?:\d+(?:\.\d+)?|\.\d+)%?)$/i.test(value);
export function factorThemePaint(light, dark) {
  if (!dimensions.test(light)) return null;
  const left = light.matchAll(paintAttribute), right = dark.matchAll(paintAttribute);
  const slots = new Map(), parts = [];
  let a = 0, b = 0;
  for (const l of left) {
    const d = right.next().value;
    if (!d || l[1] !== d[1] || l[2] !== d[2] ||
        light.slice(a, l.index) !== dark.slice(b, d.index)) return null;
    parts.push(light.slice(a, l.index));
    if (l[3] === d[3]) parts.push(l[0]);
    else {
      if (!literalPaint(l[3]) || !literalPaint(d[3])) return null;
      const key = JSON.stringify([l[3], d[3]]);
      let slot = slots.get(key);
      if (!slot) {
        slot = { name: '--profile-paint-' + slots.size.toString(36), dark: d[3] };
        slots.set(key, slot);
      }
      parts.push(l[1] + l[2] + '="var(' + slot.name + ',' + l[3] + ')"');
    }
    a = l.index + l[0].length;
    b = d.index + d[0].length;
  }
  if (!right.next().done || light.slice(a) !== dark.slice(b)) return null;
  parts.push(light.slice(a));
  const style = '<style>@media(prefers-color-scheme:dark){:root{' +
    [...slots.values()].map(({ name, dark }) => name + ':' + dark).join(';') + '}}</style>';
  const svg = parts.join('').replace(/^<svg\b[^>]*>/, tag => tag + style);
  const [, w, h] = svg.match(dimensions);
  return { svg, w: Number(w), h: Number(h), factorization: {
    sourceBytes: Buffer.byteLength(svg), lightBytes: Buffer.byteLength(light), darkBytes: Buffer.byteLength(dark),
  } };
}

// An SVG image cannot fetch external subresources. The renderer caches
// independent vector programs, then this boundary embeds their shared
// raster bytes into a self-contained public image document. Local IDs,
// URL references and SMIL syncbases are scoped to their own scene.
const textureTag =
  /<image id="(naiwa-atlas-[^"]+)" width="([\d.]+)" height="([\d.]+)" preserveAspectRatio="none" href="(naiwa-texture-[a-f0-9]+\.webp)"\/>/g;
function qualifyScene(svg, prefix, textureIds) {
  const names = new Map(textureIds);
  for (const [, id] of svg.matchAll(/\bid="([^"]+)"/g))
    if (!names.has(id)) names.set(id, prefix + id);
  const lookup = (id) => names.get(id) ?? id;
  return svg
    // SMIL numbers do not require the redundant integer zero before a decimal.
    // Keep the exact time lattice; no animation sampling or timing is changed.
    .replace(/\bkeyTimes="([^"]+)"/g, (_, value) =>
      'keyTimes="' + value.replace(/(^|;)0\./g, '$1.') + '"')
    .replace(/(\bid=")([^"]+)"/g, (_, a, id) => a + lookup(id) + '"')
    .replace(/((?:\bxlink:)?\bhref="#)([^"]+)"/g, (_, a, id) => a + lookup(id) + '"')
    .replace(/<animate\b[^>]*\battributeName="href"[^>]*>/g, (tag) =>
      tag.replace(/\bvalues="([^"]*)"/g, (_, values) =>
        'values="' + values.split(';').map(value =>
          value.startsWith('#') ? '#' + lookup(value.slice(1)) : value,
        ).join(';') + '"'))
    .replace(/url\(#([^)]+)\)/g, (_, id) => 'url(#' + lookup(id) + ')')
    .replace(
      /(\b(?:begin|end)=")([^"]*)"/g,
      (_, a, value) =>
        a +
        value.replace(
          /(^|;)(\s*)([A-Za-z_][\w.-]*)\.(begin|end|repeat)(?=[(+;\s-]|$)/g,
          (_, sep, space, id, event) => sep + space + lookup(id) + '.' + event,
        ) +
        '"',
    )
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, (style) =>
      style.replace(/#([\w-]+)/g, (all, id) => (names.has(id) ? '#' + lookup(id) : all)),
    );
}
// The reduced-motion presentation already hides the moving world. Remove
// that unreachable subtree before embedding its textures; keep the authored
// resident pose, art, shadow, and the original media semantics.
function reducedActorSource(svg) {
  const world = /<g\b[^>]*\bdata-naiwa-world="[^"]+"[^>]*>/.exec(svg);
  if (!world) return svg;
  const start = world.index + world[0].length;
  let depth = 1;
  for (const tag of svg.slice(start).matchAll(/<\/?g\b[^>]*>/g)) {
    if (tag[0].endsWith('/>')) continue;
    depth += tag[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return svg.slice(0, world.index) + svg.slice(start + tag.index + tag[0].length);
  }
  throw Error('Unbalanced actor world');
}

async function composeAnimated(rows, intrinsic, assets, texturePayload, reduced = false) {
  const single = rows.length === 1,
    shared = new Map(),
    scenes = [],
    payloads = new Map(),
    inlineImages = new Map();
  const references = new Map();
  let y = 0,
    independentBytes = 0;
  for (const [i, row] of rows.entries()) {
    const { name, svg, w, h } = row,
      textureIds = new Map();
    const own = new Set();
    const sceneSource = reduced
      ? reducedActorSource(svg)
          .replace(/<animate(?:Transform)? data-hero-(?:wave|galaxy-motion|meteor-motion|star-motion)="true"[^>]*\/>/g, '')
          .replace(/<image data-hero-black-hole-motion="true"[^>]*\/>/g, '')
          .replace(/(<image data-hero-black-hole-still="true") opacity="0"/g, '$1')
      : svg.replace(/<image data-hero-black-hole-still="true"[^>]*\/>/g, '');
    const liveTextures = reduced
      ? new Set([...sceneSource.matchAll(/#(naiwa-atlas-[\w.-]+)/g)].map(m => m[1]))
      : null;
    let source = sceneSource.replace(textureTag, (_, id, width, height, file) => {
      if (liveTextures && !liveTextures.has(id)) return '';
      assets.generated.add(file);
      const key = [file, width, height].join('|'),
        sharedId = shared.get(key)?.id ?? 'nt-' + shared.size.toString(36);
      textureIds.set(id, sharedId);
      own.add(key);
      if (!shared.has(key)) shared.set(key, { id: sharedId, file, width, height });
      return '';
    });
    if (/<image\b[^>]*\bhref="naiwa-texture-/.test(source))
      throw Error('Unresolved texture in ' + name);
    // Share embedded raster bytes across independently clickable tiles.
    // Preserve each original x/y, clip, viewBox and physical image size.
    source = source.replace(
      /<image x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" xlink:href="(data:image\/webp;base64,[^"]+)"\/>/g,
      (_, x, y, width, height, uri) => {
        const key = hash(uri + '|' + width + '|' + height),
          id = inlineImages.get(key)?.id ?? 'inline-' + inlineImages.size.toString(36);
        if (!inlineImages.has(key)) inlineImages.set(key, { id, width, height, uri });
        independentBytes += uri.length;
        return '<use href="#' + id + '" xlink:href="#' + id + '" x="' + x + '" y="' + y + '"/>';
      },
    );
    let scene = qualifyScene(source, single ? '' : 'scene-' + i + '-', textureIds);
    const id = name.slice(0, -4);
    // Physical viewBox coordinates remain the original local geometry.
    // Without :has/:target support, offscreen scenes still cannot overlap.
    scene = scene.trim();
    scenes.push(
      single
        ? scene
        : '<view id="' +
            id +
            '" viewBox="0 ' +
            y +
            ' ' +
            w +
            ' ' +
            h +
            '"/>' +
            scene.replace(/^<svg /, '<svg class="delivery-scene" x="0" y="' + y + '" '),
    );
    y += h;
    for (const key of own) {
      const ref = shared.get(key);
      if (!payloads.has(ref.file)) payloads.set(ref.file, texturePayload(ref.file));
      references.set(ref.file, (references.get(ref.file) ?? 0) + 1);
    }
    independentBytes += Buffer.byteLength(source);
  }
  // Start every independent read before awaiting its bytes. A single
  // payload promise is shared by all documents in this delivery pass.
  const sizes = await Promise.all(
    [...references].map(async ([file, count]) => (await payloads.get(file)).length * count),
  );
  independentBytes += sizes.reduce((sum, size) => sum + size, 0);
  // Keep raster payloads separate from their markup until assembly.
  // The inspection projection contains the exact header prefix consumed
  // by inspectSvg; Base64 tails cannot contain markup or additional headers.
  const definitions = await Promise.all(
    [...shared.values()].map(async (ref) => ({
      prefix: '<image id="' + ref.id + '" width="' + ref.width + '" height="' +
        ref.height + '" preserveAspectRatio="none" href="',
      uri: await payloads.get(ref.file),
    })),
  );
  for (const image of inlineImages.values())
    definitions.push({
      prefix: '<image id="' + image.id + '" width="' + image.width +
        '" height="' + image.height + '" href="',
      uri: image.uri,
    });
  const { w, h } = rows[0],
    size = intrinsic ? ' width="' + w + '" height="' + h + '"' : '';
  const body = scenes.join('');
  const assemble = (headerOnly) => {
    const defs = '<defs>' + definitions.map(({ prefix, uri }) =>
      prefix + (headerOnly ? uri.slice(0, uri.indexOf(',') + 1 + 64) : uri) + '"/>',
    ).join('') + '</defs>';
    // Preserve the exact independent root and grouped viewBox semantics.
    if (single) return body.replace(/^<svg\b[^>]*>/, (tag) => tag + defs) + '\n';
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
      size + ' viewBox="0 0 ' + w + ' ' + h +
      '" text-rendering="geometricPrecision">' +
      sceneVisibilityStyle + defs + body + '</svg>\n';
  };
  return {
    svg: assemble(false),
    inspection: inspectSvg(assemble(true)),
    independentBytes,
    textures: [...references.keys()].sort(),
  };
}

// Count the physical decode footprint from embedded image headers, without
// decoding the raster or allocating the full base64 payload. These are
// workload indicators, not a browser memory or frame-time measurement.
export function inspectSvg(svg) {
  let pixels = 0,
    unknownRasters = 0,
    rasters = 0;
  for (const match of svg.matchAll(/data:image\/(png|webp);base64,([A-Za-z0-9+/=]{32,64})/g)) {
    const b = Buffer.from(match[2], 'base64');
    const [w,h] = rasterDimensions(b, match[1]);
    rasters++;
    if (w && h) pixels += w * h;
    else unknownRasters++;
  }
  let animationNodes = 0;
  let animationCount = 0;
  let textCount = 0;
  let shapeCount = 0;
  for (const [, tag] of svg.matchAll(
    /<(animate|animateTransform|animateMotion|set|text|path|circle|ellipse|rect|line|polyline|polygon)\b/g,
  )) {
    if (tag === 'set') animationNodes++;
    else if (tag.startsWith('animate')) {
      animationNodes++;
      animationCount++;
    } else if (tag === 'text') textCount++;
    else shapeCount++;
  }
  const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number) || [];
  const root = svg.match(/<svg\b[^>]*>/)?.[0] || '';
  const width = viewBox[2] || Number(root.match(/\bwidth="([\d.]+)"/)?.[1] || 0);
  const height = viewBox[3] || Number(root.match(/\bheight="([\d.]+)"/)?.[1] || 0);
  return {
    work: { animationNodes, rasterPixels: pixels, rasters, unknownRasters },
    visual: {
      width,
      height,
      aspect: height ? Number((width / height).toFixed(4)) : null,
      animationCount,
      textCount,
      shapeCount,
      reducedMotion: /prefers-reduced-motion\s*:\s*reduce/.test(svg),
    },
  };
}
// Reserve the native image box before fetching its SVG. Do not impose a
// desktop size on a responsive projection or override authored dimensions.
function reserveIntrinsicSize(picture, inspections) {
  const variants = selectPicture(picture);
  const tag = picture.match(/<img\b[^>]*>/)?.[0];
  if (!variants || !tag || /\b(?:width|height)="/.test(tag)) return picture;
  const dimensions = variants.map(({ name }) => inspections.get('assets/atelier/' + name));
  const first = dimensions[0];
  if (!first || !first.width || !first.height ||
      !dimensions.every((d) => d?.width === first.width && d.height === first.height))
    return picture;
  return picture.replace(tag, tag.replace(/^<img\b/,
    '<img width="' + first.width + '" height="' + first.height + '"'));
}

function sheetViewId(index) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let id = '';
  do {
    id = alphabet[index % alphabet.length] + id;
    index = Math.floor(index / alphabet.length) - 1;
  } while (index >= 0);
  return id;
}

export function staticSheetViews(svg) {
  return new Map([...svg.matchAll(/<view id="([^"]+)" data-source="([^"]+)"/g)]
    .map(([, id, source]) => [id, source]));
}

export async function compileSvgDelivery(root, pages, assets, deliveryGroups = new Map(), modules = new Map()) {
  const { visible, selections, views } = visibility(pages),
    groups = new Map(),
    replacements = new Map();
  // Keep the hero and heterogeneous raster sets independent. Identical
  // local raster sets can share a fragment sheet when its transfer saving
  // also pays for the extra vector program parsed by each instance.
  const deliverySizes = new Map(),
    work = new Map(),
    inspections = new Map();
  const measure = (name, record) => {
    for (const address of new Set([name, assets.outputName(name)])) {
      deliverySizes.set(address, record.bytes);
      work.set(address, record.work);
      inspections.set('assets/atelier/' + address, record.visual);
    }
    return record.bytes;
  };
  // The artifact store owns the sole receipt for every delivery product.
  const signature = await rendererSignature(new URL(import.meta.url), undefined, modules);
  // Source descriptors and final sheets use the same artifact receipts.
  // A source hit reads neither XML nor embedded raster headers.
  async function describe(name, kind) {
    const file = 'assets/atelier/' + name;
    const fingerprint = await assets.sourceHash(file);
    const stem = 'source-svg:' + kind + ':' + fingerprint;
    const input = hash([signature, kind, fingerprint]);
    let record = await assets.resolveDelivery(stem, input);
    let svg;
    if (!record) {
      svg = await assets.readText(file);
      const dimensionsMatch = svg.match(dimensions);
      const w = Number(dimensionsMatch?.[1]), h = Number(dimensionsMatch?.[2]);
      const source = { w: w || 0, h: h || 0 };
      if (kind === 'animated') {
        if (!dimensionsMatch) throw Error('Invalid animated surface ' + name);
        source.textures = [...new Set([...svg.matchAll(textureTag)].map(
          ([, , width, height, file]) => [file, width, height].join('|'),
        ))].sort();
        source.inline = /data:image\//.test(svg);
      } else if (kind === 'static') {
        const body = svg.slice(svg.indexOf('>') + 1).replace(motionStyle, '');
        source.eligible = Boolean(dimensionsMatch &&
          dimensionsMatch[1] === dimensionsMatch[3] &&
          dimensionsMatch[2] === dimensionsMatch[4] &&
          Number.isSafeInteger(w) && Number.isSafeInteger(h) && w > 0 && h > 0 &&
          !/<(?:animate\w*|image|defs|filter|svg|style|script|use|foreignObject)\b|\bid\s*=/.test(body));
      }
      const bytes = Buffer.byteLength(svg);
      record = { input, output: assets.outputName(name), bytes, independentBytes: bytes, textures: [],
        ...inspectSvg(svg), source };
      assets.recordDelivery(stem, record);
    }
    measure(name, record);
    return { name, fingerprint, svg, vectorBytes: record.bytes, ...record.source };
  }
  const reused = new Set();
  let reusedBytes = 0, compiledDocuments = 0;
  const texturePayloads = new Map(), textureLengths = new Map();
  const textureLength = (file) => {
    if (!textureLengths.has(file))
      textureLengths.set(file, assets.byteSize('assets/atelier/' + file).then(
        (bytes) => 'data:image/webp;base64,'.length + 4 * Math.ceil(bytes / 3),
      ));
    return textureLengths.get(file);
  };
  const texturePayload = (file) => {
    if (!texturePayloads.has(file))
      texturePayloads.set(file, assets.dataUri('assets/atelier/' + file, 'image/webp'));
    return texturePayloads.get(file);
  };
  function animatedReceipt(fingerprints, intrinsic, reduced = false) {
    const identity = fingerprints.length === 1 ? [fingerprints[0][1]] : fingerprints;
    const stem = (reduced ? 'delivery-naiwa-still-' : 'delivery-naiwa-') +
      hash(fingerprints.length === 1 ? [intrinsic, identity[0]] : identity).slice(0, 20);
    return { stem, input: hash([signature, intrinsic, identity, reduced]) };
  }
  async function materializeAnimated(fingerprints, intrinsic, readRows, reduced = false) {
    const { stem, input } = animatedReceipt(fingerprints, intrinsic, reduced);
    let record = await assets.resolveDelivery(stem, input);
    if (record) {
      reused.add('assets/atelier/' + record.output);
      reusedBytes += record.bytes;
    } else {
      const rows = await readRows();
      const result = await composeAnimated(rows, intrinsic, assets, texturePayload, reduced);
      // SHA-256, byte accounting and atomic publication consume the same
      // UTF-8 buffer; never re-encode a multi-megabyte SVG for each operation.
      const bytes = Buffer.from(result.svg, 'utf8');
      const output = (reduced ? 'delivery-naiwa-still' : 'delivery-naiwa') + '-' + hashBytes(bytes).slice(0, 20) + '.svg';
      await assets.saveContentAddressed(output, bytes);
      record = {
        input,
        output,
        bytes: bytes.length,
        independentBytes: result.independentBytes,
        textures: result.textures,
        ...(rows.length === 1 && rows[0].factorization ? { factorization: rows[0].factorization } : {}),
        ...result.inspection,
      };
      assets.recordDelivery(stem, record);
      compiledDocuments++;
    }
    deliverySizes.set(record.output, record.bytes);
    work.set(record.output, record.work);
    inspections.set('assets/atelier/' + record.output, record.visual);
    if (!reduced && fingerprints.length === 1)
      inspections.set('assets/atelier/' + fingerprints[0][0], record.visual);
    return record;
  }
  let independentAnimatedBytes = 0,
    animatedBytes = 0,
    animatedDocuments = 0,
    animatedSurfaces = 0,
    sharedAnimatedSurfaces = 0;
  const contexts = new Map(), heroes = new Set();
  for (const [bit, selected] of selections) {
    if (selected.length) heroes.add(selected[0].name);
    for (const { name, expanded } of selected) {
      if (!contexts.has(name)) contexts.set(name, new Map());
      const views = contexts.get(name);
      if (!views.has(bit)) views.set(bit, [0, 0]);
      views.get(bit)[Number(expanded)]++;
    }
  }
  const animatedGroups = new Map();
  // Plan from the independent source programs before materializing sheets.
  // Matching complete raster identities avoids allocating foreign atlases.
  const readTheme = async ([light, dark]) => factorThemePaint(...await Promise.all(
    [light, dark].map(name => assets.readText('assets/atelier/' + name)),
  ));
  const readAnimated = async (row) => {
    if (row.svg !== undefined) return row;
    if (row.themePair) {
      const factorized = await readTheme(row.themePair);
      if (!factorized) throw Error('Changed paint projection ' + row.name);
      return Object.assign(row, factorized);
    }
    const svg = await assets.readText('assets/atelier/' + row.name);
    if (row.w !== undefined) return Object.assign(row, { svg });
    const d = svg.match(dimensions);
    if (!d) throw Error('Invalid animated surface ' + row.name);
    return Object.assign(row, { svg, w: Number(d[1]), h: Number(d[2]) });
  };
  // A display variant is an address, not a physical scene identity.
  // Factor identical programs before parsing, packing, or embedding textures.
  const animatedInputs = await mapConcurrent(
    [...visible.keys()].filter((name) => name.endsWith('-naiwa.svg')).sort(),
    async (name) => ({
      name,
      intrinsic: deliveryGroups.get(name)?.intrinsic ?? true,
      fingerprint: await assets.sourceHash('assets/atelier/' + name),
    }),
  );
  const animatedByName = new Map(animatedInputs.map(row => [row.name, row]));
  const colorPairs = themePairs(pages, selections, views);
  const paintPairs = colorPairs.flatMap(([a, b]) => {
    const light = animatedByName.get(a), dark = animatedByName.get(b);
    return light && dark && light.intrinsic === dark.intrinsic && light.fingerprint !== dark.fingerprint
      ? [{ light, dark }] : [];
  });
  const paintClasses = Map.groupBy(paintPairs, ({ light, dark }) =>
    hash(['paint', light.intrinsic, light.fingerprint, dark.fingerprint]));
  const adaptive = (await mapConcurrent([...paintClasses], async ([fingerprint, pairs]) => {
    const { light, dark } = pairs[0];
    const row = { ...light, fingerprint, themePair: [light.name, dark.name] };
    const { stem, input } = animatedReceipt([[row.name, fingerprint]], row.intrinsic);
    const prior = await assets.resolveDelivery(stem, input);
    if (!prior) {
      const rejected = 'paint-incompatible:' + fingerprint;
      if (await assets.resolveDelivery(rejected, signature)) return null;
      const factorized = await readTheme(row.themePair);
      if (!factorized) {
        assets.recordDelivery(rejected, { input: signature, output: assets.outputName(row.name), textures: [], incompatible: true });
        return null;
      }
      Object.assign(row, factorized);
    }
    return { row, aliases: pairs.flatMap(pair => [pair.light.name, pair.dark.name]) };
  })).filter(Boolean);
  const consumed = new Set(adaptive.flatMap(v => v.aliases));
  const exact = Map.groupBy(animatedInputs.filter(row => !consumed.has(row.name)),
    ({ intrinsic, fingerprint }) => hash([intrinsic, fingerprint]));
  const animatedClasses = [...adaptive, ...[...exact.values()].map(rows => ({
    row: rows[0], aliases: rows.map(v => v.name),
  }))];
  const aliasesByName = new Map();
  const animatedRows = await mapConcurrent(animatedClasses, async ({ row, aliases }) => {
    const { name, intrinsic } = row;
    aliasesByName.set(name, aliases);
    // A shared program is already an optimal independent document. Do not
    // couple it to a sheet whose other scenes a different view may not use.
    if (aliases.length > 1 || heroes.has(name) || name.startsWith('living-traces-card-') || !intrinsic)
      return row;
    return { ...await describe(name, 'animated'), intrinsic };
  });
  const independent = [];
  for (const row of animatedRows) {
    if (!row.textures?.length || row.inline) {
      independent.push([row]);
      continue;
    }
    const context = [...contexts.get(row.name)].map(([bit, counts]) => [bit, counts.map(Boolean)]);
    const key = hash([row.w, row.h, context, row.textures]);
    if (!animatedGroups.has(key)) animatedGroups.set(key, []);
    animatedGroups.get(key).push(row);
  }
  for (const rows of animatedGroups.values()) {
    if (rows.length === 1) {
      independent.push(rows);
      continue;
    }
    const rasterBytes = (await Promise.all(rows[0].textures.map(
      (texture) => textureLength(texture.split('|')[0]),
    ))).reduce((sum, bytes) => sum + bytes, 0);
    const vectorBytes = rows.reduce((sum, row) => sum + row.vectorBytes, 0);
    const extra = new Map();
    for (const row of rows)
      for (const [bit, counts] of contexts.get(row.name))
        extra.set(bit, (extra.get(bit) ?? 0) +
          (counts[0] + counts[1]) * (vectorBytes - row.vectorBytes));
    if ((rows.length - 1) * rasterBytes > Math.max(...extra.values()))
      independent.push(rows);
    else
      for (const row of rows) independent.push([row]);
  }
  const materialized = await mapConcurrent(independent, async (rows) => {
    return materializeAnimated(
      rows.map(({ name, fingerprint }) => [name, fingerprint]),
      rows[0].intrinsic, () => Promise.all(rows.map(readAnimated)),
    );
  });
  const physicalAnimated = new Set();
  for (const [i, rows] of independent.entries()) {
    const record = materialized[i];
    let logicalSurfaces = 0;
    for (const row of rows) {
      const aliases = aliasesByName.get(row.name);
      logicalSurfaces += aliases.length;
      const target = rows.length === 1 ? record.output :
        record.output + '#' + row.name.slice(0, -4);
      for (const name of aliases) {
        replacements.set(name, target);
        if (rows.length === 1)
          inspections.set('assets/atelier/' + name, record.visual);
      }
    }
    const paint = record.factorization;
    independentAnimatedBytes += paint
      ? (2 * record.independentBytes + paint.lightBytes + paint.darkBytes - 2 * paint.sourceBytes) *
        (logicalSurfaces / 2)
      : record.independentBytes * (rows.length === 1 ? logicalSurfaces : 1);
    if (!physicalAnimated.has(record.output)) {
      physicalAnimated.add(record.output);
      animatedBytes += record.bytes;
      animatedDocuments++;
    }
    animatedSurfaces += logicalSurfaces;
    if (logicalSurfaces > 1) sharedAnimatedSurfaces += logicalSurfaces;
  }
  const reducedNames = new Map();
  await mapConcurrent(animatedRows, async row => {
    const record = await materializeAnimated([[row.name, row.fingerprint]],
      row.intrinsic, async () => [await readAnimated(row)], true);
    const normal = replacements.get(row.name).split('#')[0];
    if (record.bytes < deliverySizes.get(normal))
      for (const name of aliasesByName.get(row.name))
        reducedNames.set(name, record.output);
  });
  // Each clickable trace tile is a distinct image viewport. A GitHub image
  // proxy or client can drop SVG fragments, which would replace every tile
  // with the sheet's first slice and repeat the same portrait/body region.
  // Publish the already self-contained tiles independently; do not re-embed
  // or duplicate their raster bytes in a second delivery document.
  let traceBytes = 0,
    traceIndependentBytes = 0,
    traceDocuments = 0;
  const staticInputs = await mapConcurrent(
    [...visible.keys()].filter(name => !replacements.has(name)).sort(),
    async name => ({ name, fingerprint: await assets.sourceHash('assets/atelier/' + name) }),
  );
  const staticClasses = Map.groupBy(staticInputs, row => row.fingerprint);
  const staticRows = [];
  for (const aliases of staticClasses.values()) {
    // Trace tiles retain independent viewports even when sharing exact bytes.
    const trace = aliases.find(row => row.name.startsWith('living-traces-card-'));
    staticRows.push({ aliases, representative: trace ?? aliases[0], trace: Boolean(trace) });
  }
  const candidates = await mapConcurrent(staticRows, async ({ aliases, representative, trace }) => {
    const { name } = representative;
    const row = await describe(name, trace ? 'trace' : 'static');
    const physical = aliases.length > 1 || trace;
    if (physical) {
      for (const alias of aliases) {
        replacements.set(alias.name, assets.outputName(name));
        inspections.set('assets/atelier/' + alias.name,
          inspections.get('assets/atelier/' + name));
      }
    }
    if (trace) {
      traceBytes += row.vectorBytes;
      traceIndependentBytes += row.vectorBytes * aliases.filter(v => v.name.startsWith('living-traces-card-')).length;
      traceDocuments++;
    }
    if (trace || !row.eligible) return null;
    // Equivalent sources form a single physical scene. Combine their view
    // masks before packing, so localization aliases do not prevent a sheet
    // shared by exactly the same visitors.
    const views = aliases.reduce((mask, alias) => mask | visible.get(alias.name), 0n);
    return { ...row, aliases, key: row.w + 'x' + row.h + '-' + views.toString(16) };
  });
  texturePayloads.clear();
  textureLengths.clear();
  // Pack distinct physical scenes, including their equivalent source aliases.
  for (const row of candidates) {
    if (!row) continue;
    if (!groups.has(row.key)) groups.set(row.key, []);
    groups.get(row.key).push(row);
  }
  let merged = 0,
    sheets = 0;
  await mapConcurrent(
    [...groups].filter(([, v]) => v.length > 1),
    async ([key, rows]) => {
        const { w, h } = rows[0],
          cols = Math.ceil(Math.sqrt((rows.length * h) / w));
        const stem = 'static-sheet:' + hash([key, rows.map(({ name }) => name)]);
        const input = hash([signature, key, rows.map(({ fingerprint }) => fingerprint)]);
        let record = await assets.resolveDelivery(stem, input);
        if (!record) {
          const sources = await Promise.all(rows.map(async (row) => ({
            ...row, svg: row.svg ?? await assets.readText('assets/atelier/' + row.name),
          })));
          const body = sources
          .map(({ name: original, svg }, i) => {
            const x = (i % cols) * w,
              y = Math.floor(i / cols) * h,
              id = sheetViewId(i);
            return (
              '<view id="' +
              id +
              '" data-source="' +
              original.slice(0, -4) +
              '" viewBox="' +
              x +
              ' ' +
              y +
              ' ' +
              w +
              ' ' +
              h +
              '"/>' +
              svg
                .trim()
                .replace(motionStyle, '')
                .replace('<svg ', '<svg class="delivery-scene" x="' + x + '" y="' + y + '" ')
            );
          })
          .join('');
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
          w +
          '" height="' +
          h +
          '" viewBox="0 0 ' +
          w +
          ' ' +
          h +
          '" text-rendering="geometricPrecision">' +
          sceneVisibilityStyle +
          body +
          '</svg>\n';
          const name = 'delivery-' + hash(svg).slice(0, 16) + '.svg';
          await assets.saveContentAddressed(name, svg);
          const bytes = Buffer.byteLength(svg);
          record = { input, output: name, bytes, independentBytes: bytes, textures: [], ...inspectSvg(svg) };
          assets.recordDelivery(stem, record);
        }
        for (const [i, { aliases }] of rows.entries())
          for (const alias of aliases)
            replacements.set(alias.name, record.output + '#' + sheetViewId(i));
        measure(record.output, record);
        merged += rows.length;
        sheets++;
    },
  );
  // Visitor co-visibility is authoritative: only unassigned, independent
  // documents may share paint across mutually exclusive display modes.
  const staticByName = new Map(staticInputs
    .filter(row => !replacements.has(row.name))
    .map(row => [row.name, row]));
  const staticPaintPairs = colorPairs.flatMap(([a, b]) => {
    const light = staticByName.get(a), dark = staticByName.get(b);
    return light && dark && light.fingerprint !== dark.fingerprint ? [{ light, dark }] : [];
  });
  const staticPaintClasses = Map.groupBy(staticPaintPairs, ({ light, dark }) =>
    hash([light.fingerprint, dark.fingerprint]));
  const staticConsumed = new Set();
  let staticPaintDocuments = 0;
  await mapConcurrent([...staticPaintClasses], async ([fingerprint, pairs]) => {
    const { light, dark } = pairs[0];
    const stem = 'static-paint:' + fingerprint, input = hash([signature, fingerprint]);
    let record = await assets.resolveDelivery(stem, input);
    if (!record) {
      const paint = await readTheme([light.name, dark.name]);
      const bytes = paint ? Buffer.from(paint.svg, 'utf8') : null;
      // A visitor selects one theme, never both. Shared paint must dominate
      // each independent theme in transferred bytes, not just their sum.
      if (!paint || bytes.length > Math.min(paint.factorization.lightBytes, paint.factorization.darkBytes)) {
        assets.recordDelivery(stem, { input, output: assets.outputName(light.name),
          textures: [], incompatible: true });
        return;
      }
      const output = 'delivery-paint-' + hashBytes(bytes).slice(0, 20) + '.svg';
      await assets.saveContentAddressed(output, bytes);
      record = { input, output, bytes: bytes.length, textures: [],
        independentBytes: paint.factorization.lightBytes + paint.factorization.darkBytes,
        factorization: paint.factorization, ...inspectSvg(paint.svg) };
      assets.recordDelivery(stem, record);
      compiledDocuments++;
    } else if (record.incompatible) return;
    else {
      reused.add('assets/atelier/' + record.output);
      reusedBytes += record.bytes;
    }
    measure(record.output, record);
    let traces = 0;
    for (const pair of pairs) for (const theme of ['light', 'dark']) {
      const { name } = pair[theme];
      staticConsumed.add(name);
      replacements.set(name, record.output);
      inspections.set('assets/atelier/' + name, record.visual);
      if (name.startsWith('living-traces-card-')) {
        traces++;
        traceIndependentBytes += record.factorization[theme + 'Bytes'];
      }
    }
    if (traces) {
      traceBytes += record.bytes;
      traceDocuments++;
    }
    staticPaintDocuments++;
  });
  function reducedPicture(picture) {
    const tag = picture.match(/<img\b[^>]*>/)?.[0];
    const fallback = tag?.match(/\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
    if (!fallback) return picture;
    const sources = [...picture.matchAll(/<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"[^>]*>/g)];
    if (![fallback, ...sources.map(m => m[2])].some(name => reducedNames.has(name))) return picture;
    const src = name => './assets/atelier/' + (reducedNames.get(name) ?? replacements.get(name) ?? assets.outputName(name));
    const media = '(prefers-reduced-motion: reduce)';
    const reduced = sources.map(([, condition, name]) =>
      '<source media="' + condition + ' and ' + media + '" srcset="' + src(name) + '">',
    ).join('') + '<source media="' + media + '" srcset="' + src(fallback) + '">';
    return picture.replace(/^<picture\b[^>]*>/, open => open + reduced);
  }
  const rewritten = pages.map(([file, markup]) => [
    file,
    markup
      .replace(/<picture\b[^>]*>[\s\S]*?<\/picture>/g, (picture) => {
        const source = picture.match(/<img\b[^>]*\bsrc="\.\/assets\/atelier\/([^"]+)"/)?.[1];
        const hero = source?.startsWith('hero-');
        const trace = source?.startsWith('living-traces-card-');
        const priority = hero ? ' loading="eager" fetchpriority="high"'
          : trace ? ' loading="eager"' : ' loading="lazy"';
        return reducedPicture(reserveIntrinsicSize(picture, inspections))
          .replace(/<img\b/, '<img' + priority + ' decoding="async"');
      })
      .replace(sourcePattern, (all, name) =>
        all.replace(name, replacements.get(name) ?? assets.outputName(name)),
      )
      .replace(/<picture\b[^>]*>[\s\S]*?<\/picture>/g, compactPictureSources),
  ]);
  // Report exact uncompressed unique resources per selectable view.
  // No claim about network time: HTTP compression/cache are independent.
  const metrics = [];
  for (const [index, [file]] of pages.entries())
    for (const [i, { viewport, theme, density }] of views.entries()) {
      const selected = selections.get(index * views.length + i) ?? [],
        document = (name) => (replacements.get(name) ?? assets.outputName(name)).split('#')[0];
      const names = new Set(selected.map((v) => document(v.name))),
        expanded = new Set(selected.filter((v) => v.expanded).map((v) => document(v.name)));
      const size = (name) => deliverySizes.get(name) ?? 0,
        sum = (set) => [...set].reduce((n, name) => n + size(name), 0);
      const heroBytes = selected.length ? size(document(selected[0].name)) : 0;
      // Instance document bytes are diagnostic, not a measured decode cost.
      const expandedBytes = sum(expanded),
        instanceDocumentBytes = selected.reduce((n, v) => n + size(document(v.name)), 0);
      const instances = selected.map((v) => document(v.name)),
        sumWork = (list, key) => [...list].reduce((n, name) => n + (work.get(name)?.[key] ?? 0), 0);
      const largest = instances.reduce((best, name) => (size(name) > size(best) ? name : best), '');
      metrics.push({
        instanceAnimationNodes: sumWork(instances, 'animationNodes'),
        instanceRasterPixels: sumWork(instances, 'rasterPixels'),
        uniqueRasterPixels: sumWork(names, 'rasterPixels'),
        expandedRasterPixels: sumWork(expanded, 'rasterPixels'),
        expandedRasterImages: sumWork(expanded, 'rasters'),
        heroRasterPixels: selected.length ? work.get(document(selected[0].name))?.rasterPixels ?? 0 : 0,
        heroRasterImages: selected.length ? work.get(document(selected[0].name))?.rasters ?? 0 : 0,
        unknownRasterHeaders: sumWork(names, 'unknownRasters'),
        largestDocument: { name: largest, bytes: size(largest), ...work.get(largest) },
        file,
        viewport,
        theme,
        ...(density ? { devicePixelRatio: density } : {}),
        uniqueImages: names.size,
        imageOccurrences: selected.length,
        heroBytes,
        expandedBytes,
        instanceDocumentBytes,
        sharedDocumentBytes: instanceDocumentBytes - sum(names),
        bytes: sum(names),
        reducedMotion: (() => {
          const reduced = name => reducedNames.get(name) ?? document(name);
          const all = new Set(selected.map(v => reduced(v.name)));
          const shown = new Set(selected.filter(v => v.expanded).map(v => reduced(v.name)));
          return { heroBytes: selected.length ? size(reduced(selected[0].name)) : 0,
            expandedBytes: sum(shown), bytes: sum(all),
            rasterPixels: sumWork(all, 'rasterPixels') };
        })(),
        animatedBytes: [...names]
          .filter((n) => n.startsWith('delivery-naiwa-'))
          .reduce((n, name) => n + deliverySizes.get(name), 0),
      });
    }
  await assets.saveDelivery();
  console.log(JSON.stringify({
    svgDelivery: {
      reusedDocuments: reused.size,
      reusedBytes,
      compiledDocuments,
      equivalentAnimatedSources: animatedInputs.length - consumed.size - exact.size,
      themeFactorizedSources: consumed.size,
      themeFactorizedDocuments: adaptive.length,
      equivalentStaticSources: staticInputs.length - staticClasses.size,
      themeFactorizedStaticSources: staticConsumed.size,
      themeFactorizedStaticDocuments: staticPaintDocuments,
    },
  }));
  return {
    pages: rewritten,
    inspections,
    merged,
    sheets,
    metrics,
    animated: {
      surfaces: animatedSurfaces,
      documents: animatedDocuments,
      sharedSurfaces: sharedAnimatedSurfaces,
      independentBytes: independentAnimatedBytes,
      bytes: animatedBytes,
    },
    traces: {
      documents: traceDocuments,
      independentBytes: traceIndependentBytes,
      bytes: traceBytes,
    },
  };
}

// Shared fragment sheets amortize GitHub's raw redirect across all their
// references. Independent artwork uses the raw origin directly.
export function publishDeliveryUrls(root, pages, identity) {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') return pages;
  const gitRef = (ref) =>
    execFileSync('git', ['symbolic-ref', '--quiet', '--short', ref], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  let branch;
  try {
    branch = gitRef('HEAD');
  } catch {
    branch = gitRef('refs/remotes/origin/HEAD').replace(/^origin\//, '');
  }
  const repository = process.env.GITHUB_REPOSITORY || identity.login + '/' + identity.login;
  const encode = (value) => value.split('/').map(encodeURIComponent).join('/');
  const base =
    'https://raw.githubusercontent.com/' +
    encode(repository) +
    '/' +
    encode(branch) +
    '/';
  return pages.map(([file, markup]) => {
    const content = markup.replace(
      /((?:src|srcset)=")\.\/(assets\/atelier\/[^"]+)"/g,
      (_, attr, asset) => attr + (asset.includes('#') ? './' : base) + asset + '"',
    );
    return [file, content];
  });
}

// The same reference reader serves both integrity checks and visual inventory,
// irrespective of the transport used by a preview or a public profile.
export function* profileAssetReferences(markup) {
  for (const [, value] of markup.matchAll(/(?:src|srcset)="([^"]+)"/g)) {
    const ref = value.match(
      /^(?:\.\/|https:\/\/raw\.githubusercontent\.com\/[^"]+?\/)(assets\/[^"#]+)(?:#([^"]+))?$/,
    );
    if (ref) yield { file: ref[1], fragment: ref[2] };
  }
}
