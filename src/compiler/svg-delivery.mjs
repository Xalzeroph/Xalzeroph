import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { rendererSignature } from './dependency-graph.ts';
import { hash } from '../core/hash.ts';
import { mapConcurrent } from '../core/concurrency.ts';
import { rendererSignature } from './dependency-graph.ts';
const sourcePattern = /(?:src|srcset)="\.\/assets\/atelier\/([^"]+\.svg)"/g;
const dimensions = /^<svg[^>]*width="([\d.]+)" height="([\d.]+)" viewBox="0 0 ([\d.]+) ([\d.]+)"/;
const motionStyle =
  '<style>@media (prefers-reduced-motion: reduce){animate,animateTransform,animateMotion{display:none}}</style>';

// Compile only co-visible, same-size, self-contained SVGs. Every view uses
// the same intrinsic dimensions as its original independent image.
function visibility(pages) {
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
      const fallback = s.match(/<img\b[^>]*\bsrc="\.\/assets\/atelier\/([^"]+\.svg)"/)?.[1];
      if (!fallback) continue;
      const sources = [
        ...s.matchAll(
          /<source\b[^>]*media="([^"]+)"[^>]*srcset="\.\/assets\/atelier\/([^"]+\.svg)"/g,
        ),
      ];
      for (const [i, [mobile, dark]] of [
        [false, false],
        [false, true],
        [true, false],
        [true, true],
      ].entries()) {
        const selected = sources.find(
          ([, media]) =>
            (!media.includes('max-width') || mobile) && (!media.includes('dark') || dark),
        );
        const name = selected?.[2] || fallback,
          bit = 1 << (index * 4 + i);
        mark(name, bit);
        if (!selections.has(bit)) selections.set(bit, []);
        selections.get(bit).push({ name, expanded: hidden === 0 });
      }
    }
  }
  return { visible, selections };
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
  const style =
    '<style>:root:has(view:target) .delivery-scene{display:none}:root:has(view:target) view:target + .delivery-scene{display:inline}</style>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
    size +
    ' viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" text-rendering="geometricPrecision">' +
    style +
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
function documentWork(svg) {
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
  for (const _ of svg.matchAll(/<(?:animate|animateTransform|animateMotion|set)\b/g))
    animationNodes++;
  return {
    animationNodes,
    rasterPixels: pixels,
    rasters,
    unknownRasters,
  };
}
export async function compileSvgDelivery(root, pages, assets, deliveryGroups = new Map()) {
  const { visible, selections } = visibility(pages),
    groups = new Map(),
    replacements = new Map();
  // Animated SVG image instances are independent browser documents.
  // Never attach another scene's timeline or atlas to a local image.
  const deliverySizes = new Map(),
    work = new Map(),
    traceGroups = new Map();
  const measure = (name, svg) => {
    const bytes = Buffer.byteLength(svg);
    deliverySizes.set(name, bytes);
    work.set(name, documentWork(svg));
    return bytes;
  };
  // Source programs name immutable textures by content. Reuse the complete
  // standalone document without embedding its raster payload again.
  const receiptPath = 'data/profile/svg-delivery-cache.json';
  const [signature, previous] = await Promise.all([
    rendererSignature(new URL(import.meta.url)),
    assets.readJson(receiptPath).catch((error) => {
      if (error.code === 'ENOENT') return {};
      throw error;
    }),
  ]);
  const receipts = new Map();
  const reused = new Set();
  let reusedBytes = 0;
  const texturePayloads = new Map();
  const texturePayload = (file) => {
    if (!texturePayloads.has(file))
      texturePayloads.set(file, assets.dataUri('assets/atelier/' + file, 'image/webp'));
    return texturePayloads.get(file);
  };
  async function materializeAnimated(stem, rows, intrinsic) {
    const input = hash([
      signature,
      stem,
      intrinsic,
      rows.map(({ name, svg }) => [name, hash(svg)]),
    ]);
    let receipt = previous[input];
    if (receipt && await assets.retainContentAddressed(receipt.name)) {
      for (const file of receipt.textures) assets.generated.add(file);
      reused.add('assets/atelier/' + receipt.name);
      reusedBytes += receipt.bytes;
      deliverySizes.set(receipt.name, receipt.bytes);
      work.set(receipt.name, receipt.work);
    } else {
      const result = await composeAnimated(rows, intrinsic, assets, texturePayload);
      const name = stem + '-' + hash(result.svg).slice(0, 20) + '.svg';
      await assets.saveContentAddressed(name, result.svg);
      const bytes = measure(name, result.svg);
      receipt = {
        name,
        bytes,
        work: work.get(name),
        independentBytes: result.independentBytes,
        textures: result.textures,
      };
    }
    receipts.set(input, receipt);
    return receipt;
  }

  const signature = await rendererSignature(new URL(import.meta.url));
  let independentAnimatedBytes = 0,
    animatedBytes = 0,
    animatedDocuments = 0,
    animatedSurfaces = 0,
    reusedAnimated = 0;
  for (const [name] of visible) {
    if (!name.endsWith('-naiwa.svg')) continue;
    const intrinsic = deliveryGroups.get(name)?.intrinsic ?? true;
    const input = hash([signature, intrinsic, await assets.sourceHash('assets/atelier/' + name)]);
    let record = await assets.resolveDelivery(name, input);
    if (record) {
      reusedAnimated++;
    } else {
      const svg = await assets.readText('assets/atelier/' + name),
        d = svg.match(dimensions);
      if (!d) throw Error('Invalid animated surface ' + name);
      const row = { name, svg, w: Number(d[1]), h: Number(d[2]) };
      const result = await composeAnimated([row], intrinsic, assets, texturePayload);
      const output =
        'delivery-naiwa-' + hash(name).slice(0, 12) + '-' + hash(result.svg).slice(0, 20) + '.svg';
      await assets.saveContentAddressed(output, result.svg);
      record = {
        input,
        output,
        bytes: Buffer.byteLength(result.svg),
        independentBytes: result.independentBytes,
        textures: result.textures,
        work: documentWork(result.svg),
      };
      assets.recordDelivery(name, record);
    }
    replacements.set(name, record.output);
    deliverySizes.set(record.output, record.bytes);
    work.set(record.output, record.work);
    independentAnimatedBytes += record.independentBytes;
    animatedBytes += record.bytes;
    animatedSurfaces++;
    animatedDocuments++;
  }
  await assets.saveDelivery();
  console.log('SVG delivery: reused ' + reusedAnimated + '/' + animatedDocuments + ' animated documents.');
  // All local-link tiles for one selected view use one self-contained
  // document. Native HTML anchors remain unchanged.
  let traceBytes = 0,
    traceIndependentBytes = 0,
    traceDocuments = 0;
  for (const [name, mask] of visible) {
    if (!name.startsWith('living-traces-card-')) continue;
    const svg = await assets.readText('assets/atelier/' + name),
      d = svg.match(dimensions);
    if (!d) continue;
    if (!traceGroups.has(mask)) traceGroups.set(mask, []);
    traceGroups.get(mask).push({ name, svg, w: Number(d[1]), h: Number(d[2]) });
  }
  for (const [mask, rows] of traceGroups) {
    const result = await materializeAnimated(
      'delivery-traces-' + mask.toString(16), rows, false,
    );
    const { name } = result;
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
                .replace('<svg ', '<svg x="' + x + '" y="' + y + '" ')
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
    markup.replace(sourcePattern, (all, name) =>
      replacements.has(name) ? all.replace(name, replacements.get(name)) : all,
    ),
  ]);
  // Report exact uncompressed unique resources per selectable view.
  // No claim about network time: HTTP compression/cache are independent.
  const metrics = [];
  for (const [index, [file]] of pages.entries())
    for (const [i, [mobile, dark]] of [
      [false, false],
      [false, true],
      [true, false],
      [true, true],
    ].entries()) {
      const selected = selections.get(1 << (index * 4 + i)) ?? [],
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
        viewport: mobile ? 'mobile' : 'desktop',
        theme: dark ? 'dark' : 'light',
        uniqueImages: names.size,
        imageOccurrences: selected.length,
        heroBytes,
        expandedBytes,
        instanceDocumentBytes,
        bytes: sum(names),
        animatedBytes: [...names]
          .filter((n) => n.startsWith('delivery-naiwa-'))
          .reduce((n, name) => n + deliverySizes.get(name), 0),
      });
    }
  await assets.write(
    path.join(root, receiptPath),
    JSON.stringify(Object.fromEntries([...receipts].sort(([a], [b]) => a.localeCompare(b)))) + '\n',
  );
  console.log(JSON.stringify({
    svgDelivery: {
      reusedDocuments: reused.size,
      reusedBytes,
      compiledDocuments: receipts.size - reused.size,
    },
  }));
  return {
    pages: rewritten,
    reused,
    merged,
    sheets,
    metrics,
    animated: {
      surfaces: animatedSurfaces,
      documents: animatedDocuments,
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
    let first = true;
    const content = markup
      .replace(
        /((?:src|srcset)=")\.\/(assets\/atelier\/[^"]+)"/g,
        (_, attr, asset) => attr + base + asset + '"',
      )
      .replace(/<img\b[^>]*>/g, (tag) => {
        if (!tag.includes('/assets/atelier/')) return tag;
        const attributes = first
          ? ' loading="eager" fetchpriority="high"'
          : ' loading="lazy" decoding="async"';
        first = false;
        return tag.replace(/^<img\b/, '<img' + attributes);
      });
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
