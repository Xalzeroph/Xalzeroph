import { DISPLAY_VIEWS, selectPicture } from '../presentation/layout/variants.mjs';
import { PROFILE_TYPOGRAPHY } from '../presentation/visual-policy.mjs';
import { execFileSync } from 'node:child_process';
import { hash } from '../core/hash.ts';
import { mapConcurrent } from '../core/concurrency.ts';
import { rendererSignature } from './dependency-graph.ts';
const sourcePattern = /(?:src|srcset)="\.\/assets\/atelier\/([^"]+\.svg)"/g;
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
    mark = (name, bit) => visible.set(name, (visible.get(name) || 0) | bit);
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
        const closed = !/\bopen(?:\s|=|>)/.test(s);
        folded.push(closed);
        if (closed) hidden++;
        continue;
      }
      const variants = selectPicture(s, views);
      if (!variants) continue;
      for (const [i, { name }] of variants.entries()) {
        const bit = 1 << (index * views.length + i);
        mark(name, bit);
        if (!selections.has(bit)) selections.set(bit, []);
        selections.get(bit).push({ name, expanded: hidden === 0 });
      }
    }
  }
  return { visible, selections, views };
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
    .replace(/(\bid=")([^"]+)"/g, (_, a, id) => a + lookup(id) + '"')
    .replace(/((?:\bxlink:)?\bhref="#)([^"]+)"/g, (_, a, id) => a + lookup(id) + '"')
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
async function composeAnimated(rows, intrinsic, assets, texturePayload) {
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
    let source = svg.replace(textureTag, (_, id, width, height, file) => {
      assets.generated.add(file);
      const key = [file, width, height].join('|'),
        sharedId = 'texture-' + hash(key).slice(0, 32);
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
          id = 'inline-' + key.slice(0, 32);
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
  const definitions = await Promise.all(
    [...shared.values()].map(
      async (ref) =>
        '<image id="' +
        ref.id +
        '" width="' +
        ref.width +
        '" height="' +
        ref.height +
        '" preserveAspectRatio="none" href="' +
        (await payloads.get(ref.file)) +
        '"/>',
    ),
  );
  for (const image of inlineImages.values())
    definitions.push(
      '<image id="' +
        image.id +
        '" width="' +
        image.width +
        '" height="' +
        image.height +
        '" href="' +
        image.uri +
        '"/>',
    );
  if (single) {
    // The original SVG is already an independent viewport. There is no
    // fragment selection, nested root, CSS :has or unrelated scene to parse.
    const svg =
      scenes[0].replace(
        /^<svg\b[^>]*>/,
        (tag) => tag + '<defs>' + definitions.join('') + '</defs>',
      ) + '\n';
    return { svg, independentBytes, textures: [...references.keys()].sort() };
  }
  const { w, h } = rows[0],
    size = intrinsic ? ' width="' + w + '" height="' + h + '"' : '';
  // A fragment overrides the intrinsic aspect ratio for width=100%.
  // Fixed-size native images instead retain an explicit root size.
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
    size +
    ' viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" text-rendering="geometricPrecision">' +
    sceneVisibilityStyle +
    '<defs>' +
    definitions.join('') +
    '</defs>' +
    scenes.join('') +
    '</svg>\n';
  return { svg, independentBytes, textures: [...references.keys()].sort() };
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
    let w = 0,
      h = 0;
    if (match[1] === 'png' && b.length >= 24) {
      w = b.readUInt32BE(16);
      h = b.readUInt32BE(20);
    } else if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF') {
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8X') {
        w = b.readUIntLE(24, 3) + 1;
        h = b.readUIntLE(27, 3) + 1;
      } else if (kind === 'VP8L' && b[20] === 0x2f) {
        const bits = b.readUInt32LE(21);
        w = (bits & 0x3fff) + 1;
        h = ((bits >>> 14) & 0x3fff) + 1;
      } else if (kind === 'VP8 ' && b[23] === 0x9d && b[24] === 1 && b[25] === 0x2a) {
        w = b.readUInt16LE(26) & 0x3fff;
        h = b.readUInt16LE(28) & 0x3fff;
      }
    }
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
// Reserve each art-directed image box before its lazy request becomes
// eligible. Source dimensions follow the selected responsive variant.
function reserveIntrinsicSize(picture, inspections) {
  const tag = picture.match(/<img\b[^>]*>/)?.[0];
  if (!tag || /\bheight="/.test(tag)) return picture;
  const authoredWidth = tag.match(/\bwidth="([^"]+)"/)?.[1];
  if (authoredWidth && authoredWidth !== '100%') return picture;
  const variants = selectPicture(picture);
  if (!variants) return picture;
  const lookup = (name) => inspections.get('assets/atelier/' + name);
  const size = (d) => Number.isSafeInteger(d?.width) && d.width > 0 &&
    Number.isSafeInteger(d?.height) && d.height > 0;
  const fallback = lookup(tag.match(/\bsrc="\.\/assets\/atelier\/([^"]+)"/)?.[1]);
  if (!size(fallback)) return picture;
  const sources = [...picture.matchAll(/<source\b[^>]*\bsrcset="\.\/assets\/atelier\/([^"]+)"[^>]*>/g)];
  if (!sources.every(([, name]) => size(lookup(name)))) return picture;
  // Percentage tiles retain their authored width. Full-width artwork can
  // use intrinsic sizing only when every selected canvas spans its column.
  if (authoredWidth && !variants.every(({ viewport, name }) =>
    lookup(name)?.width >= PROFILE_TYPOGRAPHY.renderedWidth[viewport])) return picture;
  const dimensions = (d) => ' width="' + d.width + '" height="' + d.height + '"';
  return picture
    .replace(/<source\b[^>]*\bsrcset="\.\/assets\/atelier\/([^"]+)"[^>]*>/g,
      (source, name) => source.replace(/^<source\b/, '<source' + dimensions(lookup(name))))
    .replace(tag, tag.replace(/\swidth="100%"/, '')
      .replace(/^<img\b/, '<img' + dimensions(fallback)));
}

export async function compileSvgDelivery(root, pages, assets, deliveryGroups = new Map()) {
  const { visible, selections, views } = visibility(pages),
    groups = new Map(),
    replacements = new Map();
  // Keep the hero and heterogeneous raster sets independent. Identical
  // local raster sets can share a fragment sheet when its transfer saving
  // also pays for the extra vector program parsed by each instance.
  const deliverySizes = new Map(),
    work = new Map(),
    inspections = new Map(),
    traceGroups = new Map();
  const measure = (name, svg) => {
    const bytes = Buffer.byteLength(svg);
    deliverySizes.set(name, bytes);
    const inspection = inspectSvg(svg);
    work.set(name, inspection.work);
    inspections.set('assets/atelier/' + name, inspection.visual);
    return bytes;
  };
  // The artifact store owns the sole receipt for every delivery product.
  const signature = await rendererSignature(new URL(import.meta.url));
  const reused = new Set();
  let reusedBytes = 0, compiledDocuments = 0;
  const texturePayloads = new Map();
  const texturePayload = (file) => {
    if (!texturePayloads.has(file))
      texturePayloads.set(file, assets.dataUri('assets/atelier/' + file, 'image/webp'));
    return texturePayloads.get(file);
  };
  async function materializeAnimated(stem, fingerprints, intrinsic, readRows) {
    const input = hash([signature, intrinsic, fingerprints]);
    let record = await assets.resolveDelivery(stem, input);
    if (record) {
      reused.add('assets/atelier/' + record.output);
      reusedBytes += record.bytes;
    } else {
      const result = await composeAnimated(await readRows(), intrinsic, assets, texturePayload);
      const output = stem + '-' + hash(result.svg).slice(0, 20) + '.svg';
      await assets.saveContentAddressed(output, result.svg);
      record = {
        input,
        output,
        bytes: Buffer.byteLength(result.svg),
        independentBytes: result.independentBytes,
        textures: result.textures,
        ...inspectSvg(result.svg),
      };
      assets.recordDelivery(stem, record);
      compiledDocuments++;
    }
    deliverySizes.set(record.output, record.bytes);
    work.set(record.output, record.work);
    inspections.set('assets/atelier/' + record.output, record.visual);
    if (fingerprints.length === 1)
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
  const animatedRows = await mapConcurrent(
    [...visible.keys()].filter((name) => name.endsWith('-naiwa.svg')),
    async (name) => {
      const file = 'assets/atelier/' + name;
      const svg = await assets.readText(file), d = svg.match(dimensions);
      if (!d) throw Error('Invalid animated surface ' + name);
      const w = Number(d[1]), h = Number(d[2]);
      const intrinsic = deliveryGroups.get(name)?.intrinsic ?? true;
      const textures = [...new Set([...svg.matchAll(textureTag)].map(
        ([, , width, height, file]) => [file, width, height].join('|'),
      ))].sort();
      const row = { name, svg, w, h, intrinsic, fingerprint: await assets.sourceHash(file), textures,
        vectorBytes: Buffer.byteLength(svg) };
      inspections.set(file, inspectSvg(svg).visual);
      return row;
    },
  );
  const independent = [];
  for (const row of animatedRows) {
    if (heroes.has(row.name) || !row.intrinsic || !row.textures.length || /data:image\//.test(row.svg)) {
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
      (texture) => texturePayload(texture.split('|')[0]),
    ))).reduce((sum, uri) => sum + uri.length, 0);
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
  for (const rows of independent) {
    const stem = 'delivery-naiwa-' + hash(rows.map(({ name }) => name).join('|')).slice(0, 12);
    const record = await materializeAnimated(
      stem, rows.map(({ name, fingerprint }) => [name, fingerprint]),
      rows[0].intrinsic, () => rows,
    );
    for (const row of rows)
      replacements.set(row.name, rows.length === 1 ? record.output :
        record.output + '#' + row.name.slice(0, -4));
    independentAnimatedBytes += record.independentBytes;
    animatedBytes += record.bytes;
    animatedSurfaces += rows.length;
    animatedDocuments++;
    if (rows.length > 1) sharedAnimatedSurfaces += rows.length;
  }
  // Lightweight local-link tiles share their self-contained document.
  // Native HTML anchors remain unchanged.
  let traceBytes = 0,
    traceIndependentBytes = 0,
    traceDocuments = 0;
  for (const [name, mask] of visible) {
    // Animated cards already own an independent document above. Keep
    // lightweight controls from downloading and parsing their raster atlases.
    if (!name.startsWith('living-traces-card-') || replacements.has(name)) continue;
    const svg = await assets.readText('assets/atelier/' + name),
      d = svg.match(dimensions);
    if (!d) continue;
    measure(name, svg);
    if (!traceGroups.has(mask)) traceGroups.set(mask, []);
    traceGroups.get(mask).push({ name, svg, w: Number(d[1]), h: Number(d[2]) });
  }
  for (const [mask, rows] of traceGroups) {
    const result = await materializeAnimated(
      'delivery-traces-' + mask.toString(16),
      rows.map(({ name, svg }) => [name, hash(svg)]),
      false,
      () => rows,
    );
    const name = result.output;
    for (const row of rows)
      replacements.set(row.name, rows.length === 1 ? name : name + '#' + row.name.slice(0, -4));
    traceBytes += result.bytes;
    traceIndependentBytes += result.independentBytes;
    traceDocuments++;
  }
  texturePayloads.clear();
  const names = [...visible.keys()]
    .filter((n) => !n.endsWith('-naiwa.svg') && !replacements.has(n))
    .sort();
  // Retain only eligible sheet candidates. Completion order does not change
  // their authored ordering or the content-addressed output identity.
  const candidates = await mapConcurrent(names, async (name) => {
    const svg = await assets.readText('assets/atelier/' + name);
    const d = svg.match(dimensions);
    measure(name, svg);
    if (!d || d[1] !== d[3] || d[2] !== d[4]) return null;
    const w = Number(d[1]), h = Number(d[2]);
    const body = svg.slice(svg.indexOf('>') + 1).replace(motionStyle, '');
    if (
      !Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0 ||
      /<(?:animate\w*|image|defs|filter|svg|style|script|use|foreignObject)\b|\bid\s*=/.test(body)
    ) return null;
    return { name, svg, w, h, key: w + 'x' + h + '-' + visible.get(name).toString(16) };
  });
  for (const row of candidates) {
    if (!row) continue;
    if (!groups.has(row.key)) groups.set(row.key, []);
    groups.get(row.key).push(row);
  }
  let merged = 0,
    sheets = 0;
  await Promise.all(
    [...groups]
      .filter(([, v]) => v.length > 1)
      .map(async ([key, rows]) => {
        const { w, h } = rows[0],
          cols = Math.ceil(Math.sqrt((rows.length * h) / w));
        const body = rows
          .map(({ name: original, svg }, i) => {
            const x = (i % cols) * w,
              y = Math.floor(i / cols) * h,
              id = original.slice(0, -4);
            return (
              '<view id="' +
              id +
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
        const name = 'delivery-' + key + '-' + hash(svg).slice(0, 16) + '.svg';
        for (const { name: original } of rows)
          replacements.set(original, name + '#' + original.slice(0, -4));
        await assets.saveContentAddressed(name, svg);
        measure(name, svg);
        merged += rows.length;
        sheets++;
      }),
  );
  const rewritten = pages.map(([file, markup]) => [
    file,
    markup
      .replace(/<picture\b[^>]*>[\s\S]*?<\/picture>/g, (picture) =>
        reserveIntrinsicSize(picture, inspections),
      )
      .replace(sourcePattern, (all, name) =>
        replacements.has(name) ? all.replace(name, replacements.get(name)) : all,
      ),
  ]);
  // Report exact uncompressed unique resources per selectable view.
  // No claim about network time: HTTP compression/cache are independent.
  const metrics = [];
  for (const [index, [file]] of pages.entries())
    for (const [i, { viewport, theme, density }] of views.entries()) {
      const selected = selections.get(1 << (index * views.length + i)) ?? [],
        document = (name) => (replacements.get(name) ?? name).split('#')[0];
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

// The opening artwork owns the highest fetch priority. Living Traces
// loads eagerly at normal priority; all other local images are demand-driven.
// Use the existing semantic section boundary, not generated asset names.
function prioritizeProfileImages(markup) {
  let first = true;
  const annotate = (tag, traces = false) => {
    if (!tag.includes('/assets/atelier/')) return tag;
    const attributes = first
      ? ' loading="eager" fetchpriority="high"'
      : traces
        ? ' loading="eager" fetchpriority="auto" decoding="async"'
        : ' loading="lazy" fetchpriority="low" decoding="async"';
    first = false;
    return tag.replace(/^<img\b/, '<img' + attributes);
  };
  return markup.replace(
    /<p\b[^>]*\bid="living-traces"[^>]*>[\s\S]*?<\/p>|<img\b[^>]*>/g,
    (part) => part.startsWith('<img')
      ? annotate(part)
      : part.replace(/<img\b[^>]*>/g, (tag) => annotate(tag, true)),
  );
}

// Preserve relative references while composing previews, and address the
// repository's raw origin directly only at the final public delivery boundary.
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
    '/refs/heads/' +
    encode(branch) +
    '/';
  return pages.map(([file, markup]) => {
    const content = prioritizeProfileImages(markup.replace(
      /((?:src|srcset)=")\.\/(assets\/atelier\/[^"]+)"/g,
      (_, attr, asset) => attr + base + asset + '"',
    ));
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
