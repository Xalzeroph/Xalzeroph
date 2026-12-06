import { rendererSignature } from '../compiler/dependency-graph.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { radiusOf, learnedDispositions, scheduleColony } from './planning/scheduler.mjs';
import { createHash } from 'node:crypto';
import { hash } from '../core/hash.ts';
import { summarizeTraces, readTraces } from '../domain/visitor/state.mjs';
import {
  resourceStock,
  placeResources,
  observeResources,
  giftedWardrobe,
  resourceLifecycle,
  resourceMemory,
  resourceLayer,
} from './world/resources.mjs';
import { svg as makeSvg } from '../presentation/svg/primitives.mjs';
import { featureDistance, loopWindow } from './motion/sampling.mjs';
import { median, randomStream, shuffle, weightedChoice } from './planning/random.mjs';
import { policy, appearanceCatalog, pose, precision } from './configuration.mjs';
import { motionModel } from './motion/model.mjs';
import {
  compileWardrobeTextures,
  collectTextureRequests,
  resolveTextureRequests,
} from './appearance/wardrobe.mjs';
import {
  activityContext,
  surfaceActivity,
  exposure,
  interest,
  visibilityPrior,
  affinity,
  habitatKeys,
} from './world/activity.mjs';
import { priorMemory, explorerIdentities } from './behavior/memory.mjs';
import {
  visibleSurfaces,
  documentDistances,
  viewports,
  appearance,
  projectSurface,
  projectedName,
  habitatGeometry,
  inheritedLayoutSlots,
  gatheringSites,
  directedRoute,
  surfaceMarkup,
} from './world/habitat.mjs';
import { derivePopulation } from './population/demography.mjs';
import { planMotionTimeline } from './planning/trajectory.mjs';
import { actorClips, renderActorOverlay } from './rendering/actors.mjs';
import { compileAnimationTrack } from './motion/timeline.mjs';

export async function compileNaiwaWorld(ROOT, pages, jobs, assets, baseSignature, naiwaSignature) {
  const manifest = JSON.parse(
    await fs.readFile(path.join(ROOT, 'assets/naiwa/manifest.json'), 'utf8'),
  );
  const motion = JSON.parse(await fs.readFile(path.join(ROOT, 'assets/naiwa/motion.json'), 'utf8'));
  for (const c of Object.values(motion.clips))
    if (typeof c.features === 'string') {
      const b = Buffer.from(c.features, 'base64'),
        stride = motion.featureSize / 2;
      c.features = Array.from({ length: b.length / stride }, (_, i) =>
        Uint8Array.from({ length: motion.featureSize }, (_, j) =>
          j % 2 ? b[i * stride + (j >> 1)] & 15 : b[i * stride + (j >> 1)] >> 4,
        ),
      );
    }
  // Select a low, elongated and settled native silhouette, not merely a low centroid.
  const down = manifest.clips.crawl_down,
    desc = motion.clips.crawl_down,
    side = Math.sqrt(motion.featureSize / 2);
  let deepest = Infinity,
    settled = 0;
  const heights = [];
  for (const [i, feature] of desc.features.entries()) {
    let left = side,
      right = -1,
      top = side,
      bottom = -1;
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++)
        if (feature[y * side + x]) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
    let mass = 0,
      head = 0;
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const a = feature[y * side + x] * ((x - left) / Math.max(1, right - left)) ** 3;
        mass += a;
        head += a * (bottom - y);
      }
    const shape = (bottom - top + 1 + head / Math.max(Number.EPSILON, mass)) / (right - left + 1);
    const change =
      (featureDistance(feature, desc.features[Math.max(0, i - 1)]) +
        featureDistance(feature, desc.features[Math.min(desc.features.length - 1, i + 1)])) /
      (2 * feature.length);
    const score = shape + change;
    heights.push(shape);
    if (score < deepest) {
      deepest = score;
      settled = i;
    }
  }
  const derive = (name, order) => {
    const sequence = order.map((i) => down.sequence[i]);
    manifest.clips[name] = {
      ...down,
      source: 'crawl_down',
      sequence,
      frames: sequence.length,
      unique: new Set(sequence).size,
    };
    motion.clips[name] = {
      features: order.map((i) => desc.features[i]),
      knots: order.map((_, i) => i),
      frames: order.length,
    };
  };
  const descent = Array.from({ length: settled + 1 }, (_, i) => i);
  derive('lie_down', descent);
  derive('rest_prone', [settled]);
  derive('rise_from_rest', [...descent].reverse());
  // Strongest native change within the contiguous low-pose band.
  // The symmetric path begins and ends at the exact prone source frame.
  const threshold = Math.max(heights[settled], median(heights));
  let lo = settled,
    hi = settled;
  while (lo > 0 && heights[lo - 1] <= threshold) lo--;
  while (hi + 1 < heights.length && heights[hi + 1] <= threshold) hi++;
  let endpoint = settled,
    difference = 0;
  for (let i = lo; i <= hi; i++) {
    const d = featureDistance(desc.features[settled], desc.features[i]);
    if (d > difference) {
      difference = d;
      endpoint = i;
    }
  }
  const outward = Array.from(
    { length: Math.abs(endpoint - settled) + 1 },
    (_, i) => settled + i * Math.sign(endpoint - settled),
  );
  derive('prone_stir', [...outward, ...outward.slice(0, -1).reverse()]);
  for (const c of Object.values(motion.clips)) {
    const f = c.features,
      n = f.length;
    c.loop = loopWindow(f);
    c.forward = f.map((v, i) =>
      Int8Array.from(v, (x, j) => f[Math.min(n - 1, i + 1)][j] - f[Math.max(0, i - 1)][j]),
    );
    c.backward = c.forward.map((v) => Int8Array.from(v, (x) => -x));
  }
  // A single playback rate scales the entire motion time domain, including
  // gait inference, turns, rests, gestures, portals and collision scheduling.
  // Preserve every native frame and leave the source atlas manifest unchanged.
  for (const c of Object.values(manifest.clips)) {
    c.fps *= policy.playbackRate;
    c.duration = c.sequence.length / c.fps;
  }
  const envelope = {
    halfWidth: -Infinity,
    height: -Infinity,
    bottom: -Infinity,
    radius: radiusOf(manifest.clips, manifest.unit),
  };
  for (const c of Object.values(manifest.clips)) {
    envelope.halfWidth = Math.max(envelope.halfWidth, -c.x, c.x + c.w);
    envelope.height = Math.max(envelope.height, -c.y);
    envelope.bottom = Math.max(envelope.bottom, c.y + c.h);
  }
  const model = motionModel(manifest.clips, motion, manifest.unit);
  const dynamics = {
    ...policy,
    bodySpeed: model.bodySpeed,
    turnTime: model.turnTime,
    restTime: model.restTime,
    gaitPeriod: model.gaitPeriod,
    proneSourceFrame: down.sequence[settled],
  };
  const [motionHash, appearanceHash] = await Promise.all([
    assets.sourceHash('assets/naiwa/motion.json'),
    assets.sourceHash('assets/naiwa/appearance.json'),
  ]);
  // Only cache misses request encoded texture data, with shared in-flight reads.
  const atlasReads = new Map(),
    programs = new Map(),
    wardrobeDemand = new Map(),
    activeWardrobeDemand = new Map(),
    textureFiles = new Map(),
    deliveryGroups = new Map();
  let wardrobePromise;
  const wardrobe = () => (wardrobePromise ??= cachedWardrobe());
  const atlas = (file) => {
    if (!atlasReads.has(file))
      atlasReads.set(file, fs.readFile(path.join(ROOT, 'assets/naiwa', file)));
    return atlasReads.get(file);
  };
  // Cache a compact intermediate surface and its content-addressed raster.
  // The public delivery compiler embeds the bytes once per document.
  const persistTexture = (data) => {
    const name = 'naiwa-texture-' + createHash('sha256').update(data).digest('hex') + '.webp';
    if (!textureFiles.has(name))
      textureFiles.set(
        name,
        assets.write(path.join(ROOT, 'assets', 'atelier', name), data).then(() => name),
      );
    return textureFiles.get(name);
  };
  // A texture is owned by its encoder recipe, not its destination surface.
  // Persistent metadata references the existing content-addressed rasters.
  const textureSources = [...new Set(Object.values(manifest.clips).map((c) => c.file))].sort();
  const [encoderHash, manifestHash, sourceDigests] = await Promise.all([
    rendererSignature(
      new URL('../../python/profile_atelier/wardrobe/compiler.py', import.meta.url),
    ),
    assets.sourceHash('assets/naiwa/manifest.json'),
    Promise.all(
      textureSources.map(async (file) => [file, await assets.sourceHash('assets/naiwa/' + file)]),
    ),
  ]);
  const sourceHashes = new Map(sourceDigests);
  const roleHashes = new Map(
    Object.entries(appearanceCatalog.roles).map(([role, spec]) => [
      role,
      hash(
        JSON.stringify([
          spec,
          [...new Set(spec.accessories.map((a) => a.material))]
            .sort()
            .map((name) => [name, appearanceCatalog.materials[name]]),
        ]),
      ),
    ]),
  );
  // A new ornament or material should invalidate only the roles that
  // actually depend on it; native frogs do not depend on the catalog.
  const textureSignature = hash(JSON.stringify([encoderHash, manifestHash, sourceDigests]));
  const recipe = (request) =>
    hash(
      JSON.stringify([
        encoderHash,
        manifestHash,
        sourceHashes.get(manifest.clips[request.name].file),
        roleHashes.get(request.role) ?? null,
        request,
      ]),
    );
  async function cachedWardrobe() {
    const cacheFile = 'data/profile/wardrobe-cache.json';
    const [previous, files] = await Promise.all([
      fs.readFile(path.join(ROOT, cacheFile), 'utf8').then(JSON.parse, (error) => {
        if (error.code === 'ENOENT') return {};
        throw error;
      }),
      fs.readdir(path.join(ROOT, 'assets', 'atelier')).then((v) => new Set(v)),
    ]);
    const ready = new Map(),
      pending = new Map(),
      live = new Set();
    for (const request of wardrobeDemand.values()) live.add(recipe(request));
    for (const key of live)
      if (
        Object.hasOwn(previous, key) &&
        (previous[key] === null || files.has(previous[key].texture))
      )
        ready.set(key, previous[key]);
    const active = new Map([...activeWardrobeDemand].map(([id, request]) => [id, recipe(request)]));
    for (const [id, key] of active)
      if (!ready.has(key)) pending.set(key, activeWardrobeDemand.get(id));
    if (pending.size) {
      const encoded = await compileWardrobeTextures(ROOT, pending);
      // The encoder writes binary content-addressed textures directly;
      // its stdout contains only the compact recipe metadata.
      for (const [key, value] of Object.entries(encoded)) ready.set(key, value);
    }
    await assets.write(
      path.join(ROOT, cacheFile),
      JSON.stringify(Object.fromEntries([...ready].sort(([a], [b]) => a.localeCompare(b)))) + '\n',
    );
    const unique = new Set(active.values()).size;
    console.log(
      JSON.stringify({
        wardrobeRequests: active.size,
        uniqueRecipes: unique,
        encoded: pending.size,
        reused: unique - pending.size,
      }),
    );
    return Object.fromEntries([...active].map(([id, key]) => [id, ready.get(key)]));
  }
  const byName = new Map(jobs.map((j) => [j.name, j])),
    memo = new Map();
  const base = (name) => {
    if (!memo.has(name)) {
      const job = byName.get(name);
      const promise = assets.resolve({ ...job }, baseSignature);
      memo.set(name, promise);
      job.render = () => promise;
    }
    return memo.get(name);
  };
  const worlds = [],
    newPages = [];
  const snapshot = JSON.parse(await fs.readFile(path.join(ROOT, 'profile-data.json'), 'utf8'));
  model.activity = activityContext(snapshot);
  model.activity.visitor = summarizeTraces(await readTraces(ROOT), model.activity.asOf);
  const previousWorld = await fs
    .readFile(path.join(ROOT, 'data/profile/naiwa-world.json'), 'utf8')
    .then(JSON.parse, (error) => {
      if (error.code === 'ENOENT') return { worlds: [] };
      throw error;
    });
  const priorWorld = previousWorld.worlds[0];
  const sharedMemory = priorMemory(priorWorld?.memory, model.activity);
  const priorResourceHistory = priorWorld?.resourceHistory;
  const revision = hash(
    JSON.stringify([model.activity, baseSignature, naiwaSignature, pages[0][1]]),
  );
  const sharedStock = resourceStock(
    priorWorld?.resourceStock,
    model.activity.asOf,
    model.activity.visitor.giftSources,
    revision,
  );
  let authority = null;
  dynamics.activity = model.activity;
  dynamics.activityScale = model.activityScale;
  for (const [file, markup] of pages) {
    const identity = snapshot.identity.login;
    const { entries, candidates, eligible } = visibleSurfaces(
        markup,
        byName,
        JSON.stringify([identity, file]),
      ),
      replacements = new Map();
    const gapDuration = documentDistances(markup, entries, model.turnTime),
      colonyCache = new Map();
    const nodeId = (e) => hash(file + '|' + e.at + '|' + (e.sourceAt ?? e.markup)).slice(0, 20);
    // Document adjacency connects every candidate, including dormant
    // projections. The portal relation is complete and implicit (O(V)).
    const graph = {
      nodes: candidates.map((e) => ({
        id: nodeId(e),
        depth: e.depth,
        transport: e.transport,
        territory: e.territory,
        region: e.scope,
        label: e.label ?? e.markup?.match(/\balt="([^"]+)"/)?.[1] ?? null,
        active: entries.includes(e),
      })),
      adjacency: candidates.slice(1).map((e, i) => [nodeId(candidates[i]), nodeId(e)]),
      portalRelation: 'any-to-any',
    };
    for (const viewport of viewports)
      for (const theme of appearance) {
        const projectedSurfaces = await Promise.all(
          entries.map(async (entry) => {
            const v = entry.variants?.find((v) => v.viewport === viewport && v.theme === theme);
            const original = v ? await base(v.name) : null;
            const {
              svg,
              w,
              h,
              size,
              ledge,
              home: chapterHome,
            } = projectSurface(entry, original, viewport, envelope, manifest.unit, theme);
            const name =
              entry.transport === 'full' &&
              entry.variants.every(
                (x) => entry.variants.filter((y) => y.name === x.name).length === 1,
              )
                ? v.name
                : projectedName(entry, file, viewport, theme, [w, h, size, ledge]);
            const anchor = svg.match(/data-naiwa-home-x="([^"]+)" data-naiwa-home-y="([^"]+)"/);
            const home =
              chapterHome ?? (anchor ? pose(Number(anchor[1]), Number(anchor[2]), 0, 1) : null);
            const role = entry.chapter?.id ?? (anchor ? 'cosmos' : null);
            return {
              entry,
              name,
              viewport,
              theme,
              svg,
              w,
              h,
              size,
              ledge,
              home,
              role,
              territory: entry.territory,
              scope: entry.scope,
              activity: surfaceActivity(entry, markup, model.activity, byName),
              input: v ? byName.get(v.name).input : hash(svg),
              geometry: habitatGeometry(svg, w, h, size, envelope, manifest.unit, ledge),
            };
          }),
        );
        inheritedLayoutSlots(
          previousWorld.worlds.find(
            (w) => w.file === file && w.viewport === viewport && w.theme === theme,
          ),
          projectedSurfaces,
          viewport,
          theme,
        );
        const surfaces = projectedSurfaces.filter((s) => s.layoutSlot);
        const canonical = authority === null,
          reference = file === pages[0][0] && viewport === viewports[0];
        const stock = reference ? sharedStock : authority.resourceStock.next;
        placeResources(
          surfaces,
          model.activity.visitor.inventory,
          priorResourceHistory,
          model.activity.asOf,
          model.activity.visitor.giftSources,
          stock,
        );
        const seed = JSON.stringify([
          identity,
          viewport,
          file,
          model.activity.asOf,
          surfaces.map((s) => [s.w, s.h]),
        ]);
        // Planning observes only registered geometry and the seed. Appearance
        // is applied after scheduling, so equivalent theme variants share one
        // colony computation without sharing their SVG image clocks.
        const planKey = JSON.stringify([
          seed,
          reference ? 'authority' : authority.explorers,
          surfaces.map((s) => [
            s.entry.at,
            s.entry.end,
            s.entry.depth,
            s.w,
            s.h,
            s.size,
            s.ledge,
            s.home,
            s.scope,
            s.geometry,
            s.activity,
            s.resources,
          ]),
        ]);
        let colony = colonyCache.get(planKey);
        if (!colony) {
          const random = randomStream(seed),
            localDemography = derivePopulation(surfaces, random),
            homes = surfaces.filter((s) => s.home);
          const demography = reference
              ? localDemography
              : {
                  ...localDemography,
                  count: authority.members.length,
                  explorers: authority.explorers.length,
                  resident: homes.length,
                },
            target = demography.count;
          const meetingSites = new Map(
            surfaces
              .map((s) => [s.name, gatheringSites(s, model.socialReach * s.size)])
              .filter(([, sites]) => sites),
          );
          const hubCandidates = surfaces.filter((s) => meetingSites.has(s.name));
          const hub = new Map(),
            count = demography.explorers;
          // Balance work in global randomized order, not in fixed geographical
          // partitions. Each route can cross any portal. One coverage assignment
          // plus a sampled shared visit gives O(V+N) route incidences.
          const cost = (s) => {
            const nodes = directedRoute(s, true, () => 0.5).nodes;
            return nodes.reduce(
              (sum, n) =>
                sum +
                (n.kind === 'move'
                  ? Math.hypot(n.to.x - n.from.x, n.to.y - n.from.y) / (s.size * model.bodySpeed)
                  : n.kind === 'perch'
                    ? manifest.clips.crawl_up.duration +
                      manifest.clips.crawl_down.duration +
                      model.restTime
                    : model.turnTime),
              0,
            );
          };
          const work = new Map(surfaces.map((s) => [s, cost(s)]));
          const loads = Array(count).fill(0),
            sets = Array.from({ length: count }, () => new Set());
          // Guarantee primary-panel coverage. Optional habitats enter a weighted
          // without-replacement race against the source-derived exploration time,
          // not a hard count quota. All remain eligible for shared/local visits.
          const memory = sharedMemory;
          model.dispositions = learnedDispositions(memory.baseline.traits);
          model.priorTraits = memory.baseline.traits;
          model.priorActions = memory.baseline.actions;
          model.colonyActions = new Map();
          for (const counts of Object.values(model.priorActions))
            for (const [clip, n] of Object.entries(counts))
              model.colonyActions.set(clip, (model.colonyActions.get(clip) || 0) + n);
          const disposition = (id) => model.dispositions.get(id) ?? model.dispositions.get(null);
          const primary = surfaces.filter((s) => s.entry.primary && !s.home);
          const optional = surfaces.filter((s) => !s.entry.primary && !s.home);
          const accumulated = (s) =>
            Object.values(memory.baseline.visits).reduce(
              (sum, visits) => sum + exposure(visits, s),
              0,
            );
          const weighted = optional
            .map((s) => ({
              s,
              priority:
                (-Math.log(Math.max(Number.MIN_VALUE, random())) *
                  (1 + accumulated(s)) *
                  (work.get(s) + model.restTime)) /
                interest(s, null, model.activity),
            }))
            .sort((a, b) => a.priority - b.priority);
          const horizonWork =
            primary.reduce((sum, s) => sum + work.get(s), 0) +
            count * (model.socialDwell + model.restTime);
          const selected = [...primary];
          let optionalWork = 0;
          for (const { s } of weighted) {
            const cost = (work.get(s) + model.restTime) / visibilityPrior(s);
            if (optionalWork + cost > horizonWork) continue;
            selected.push(s);
            optionalWork += cost;
          }
          // Balance actual coverage work; the assignment is not a territory.
          for (const surface of shuffle(selected, random).sort(
            (a, b) => work.get(b) - work.get(a),
          )) {
            if (!count) break;
            let best = 0;
            for (let i = 1; i < count; i++) if (loads[i] < loads[best]) best = i;
            sets[best].add(surface);
            loads[best] += work.get(surface);
          }
          const identities = explorerIdentities(
              sets,
              model.activity,
              reference ? memory.baseline.visits : authority.memory.next.visits,
              reference ? null : authority.explorers,
            ),
            visitsFor = (id) => memory.baseline.visits[id];
          const visited = new Map(homes.map((s) => [s, 1])),
            social = new Set(hubCandidates);
          // Sequential sampling, rather than the exponential partition over
          // coverage permutations. Assignment is a coverage fallback, not a territory.
          const order = (items, stream, actor) => {
            const remaining = new Set(items),
              route = [];
            while (remaining.size) {
              const previous = route.at(-1);
              const next = weightedChoice(
                [...remaining],
                (v) =>
                  (interest(v, previous, model.activity) *
                    (previous
                      ? Math.exp(-gapDuration(previous.entry, v.entry) / model.restTime)
                      : 1)) /
                  (1 + exposure(visitsFor(actor), v)) ** disposition(actor).curiosity,
                stream,
              );
              route.push(next);
              remaining.delete(next);
            }
            return route;
          };
          // Shared memory-conditioned exploration kernel; route duration is
          // bounded by the source-derived coverage horizon and actual transit cost.
          const explore = (domain, start, stream, horizon, actor) => {
            const visits = new Map([[start, 1]]),
              walk = [];
            let previous = start,
              elapsed = 0;
            // Home is excluded from the exploration pool until terminal return.
            while (domain.length) {
              const options = domain.filter((s) => s !== previous);
              if (!options.length) break;
              // Home is a terminal boundary, not an attractive waypoint.
              const next = weightedChoice(
                options,
                (s) =>
                  (interest(s, previous, model.activity) *
                    Math.exp(-gapDuration(previous.entry, s.entry) / model.restTime)) /
                  (1 + (visits.get(s) || 0) + exposure(visitsFor(actor), s)) **
                    disposition(actor).curiosity,
                stream,
              );
              if (!next) break;
              const cost =
                work.get(next) + gapDuration(previous.entry, next.entry) + model.socialDwell;
              if (walk.length && elapsed + cost > horizon) break;
              walk.push(next);
              visits.set(next, (visits.get(next) || 0) + 1);
              elapsed += cost;
              previous = next;
            }
            return walk;
          };
          // Variable-length maximum-entropy exploration with an explicit stop
          // action. Each extra visit competes against the accumulated work of
          // the actor's exploration route; no fixed number of shared destinations.
          const socialActions = model.graph.social.get('rest_prone');
          const interactionTime = model.socialDwell;
          const primaries = sets.map((set, id) => {
            const stream = randomStream(seed + '|' + id);
            return {
              id,
              actor: identities[id],
              set,
              stream,
              primary: order(set, stream, identities[id]),
            };
          });
          const options = (walk, pool, workload, history, actor) => {
            const candidates = [];
            for (const candidate of pool) {
              const costs = Array.from({ length: walk.length + 1 }, (_, i) => {
                const u = walk[i - 1],
                  v = walk[i];
                return (
                  (u ? gapDuration(u.entry, candidate.entry) : 0) +
                  (v ? gapDuration(candidate.entry, v.entry) : 0) -
                  (u && v ? gapDuration(u.entry, v.entry) : 0) +
                  work.get(candidate) +
                  interactionTime
                );
              });
              if (!costs.length) continue;
              const min = Math.min(...costs),
                potential = Math.log1p(socialActions.length);
              const related =
                walk.reduce((sum, s) => sum + affinity(s, candidate, model.activity), 0) /
                Math.max(1, walk.length);
              const weight =
                (potential *
                  visibilityPrior(candidate) *
                  Math.exp(
                    candidate.activity.sharedRank -
                      0.5 +
                      candidate.activity.rank -
                      0.5 +
                      related +
                      disposition(actor).social -
                      min /
                        (interactionTime + model.restTime + workload / Math.max(1, walk.length)),
                  )) /
                (history.get(candidate) *
                  (1 + exposure(visitsFor(actor), candidate)) ** disposition(actor).curiosity);
              candidates.push({ candidate, costs, min, weight });
            }
            return { candidates, stop: { weight: workload / (interactionTime + model.restTime) } };
          };
          // For a repeating static world, condition the exploration distribution
          // on at least one shared visit when positive opportunities exist.
          // Compute the exact first-event mass under the original stop policy.
          const prefix = new Map(visited),
            firstEvents = [];
          let survival = 1;
          for (const { id, actor, set, primary } of primaries) {
            const pool = [...prefix.keys()].filter((s) => social.has(s) && !set.has(s));
            const { candidates, stop } = options(primary, pool, loads[id], prefix, actor);
            const weight = candidates.reduce((sum, c) => sum + c.weight, 0),
              mass = weight / (weight + stop.weight);
            if (weight > 0) firstEvents.push({ id, weight: survival * mass });
            survival *= 1 - mass;
            for (const s of set) prefix.set(s, (prefix.get(s) || 0) + 1);
          }
          const first = weightedChoice(firstEvents, (e) => e.weight, random)?.id;
          const walks = primaries.map(({ id, actor, set, stream, primary }) => {
            const walk = [...primary],
              pool = new Set([...visited.keys()].filter((s) => social.has(s) && !set.has(s)));
            let workload = loads[id],
              mustShare = id === first;
            while (pool.size && (first === undefined || id >= first)) {
              const { candidates, stop } = options(walk, pool, workload, visited, actor);
              const chosen = weightedChoice(
                mustShare ? candidates : [...candidates, stop],
                (c) => c.weight,
                stream,
              );
              if (!chosen || chosen === stop) break;
              const { candidate, costs, min } = chosen;
              const k = weightedChoice(
                costs.map((cost, index) => ({ cost, index })),
                (v) =>
                  Math.exp(
                    -(v.cost - min) / interactionTime +
                      affinity(walk[v.index - 1], candidate, model.activity) +
                      affinity(candidate, walk[v.index], model.activity),
                  ),
                stream,
              ).index;
              walk.splice(k, 0, candidate);
              pool.delete(candidate);
              hub.set(candidate.name, undefined);
              workload += costs[k];
              visited.set(candidate, visited.get(candidate) + 1);
              mustShare = false;
            }
            for (const surface of set) visited.set(surface, (visited.get(surface) || 0) + 1);
            if (walk.length) {
              const extra = explore(
                surfaces.filter((s) => !s.home),
                walk.at(-1),
                stream,
                model.restTime + workload / walk.length,
                actor,
              );
              const next = extra[0];
              if (next && stream() < model.restTime / (model.restTime + work.get(next)))
                walk.push(next);
            }
            return { id, actor, primary, walk };
          });
          // Finalize shared destinations before compiling either participant.
          // Sample a compatible native action pair at each occupied meeting site.
          // Its complete duration determines the shared rest reservation.
          const surfaceByName = new Map(surfaces.map((s) => [s.name, s]));
          for (const name of hub.keys()) {
            const participants = Math.min(
              visited.get(surfaceByName.get(name)),
              meetingSites.get(name).length,
            );
            const gestures = Array.from({ length: participants }, () =>
              weightedChoice(socialActions, (g) => g.activity / g.duration, random),
            );
            hub.set(
              name,
              gestures.reduce((sum, g) => sum + g.duration, model.gaitPeriod),
            );
          }
          const slotCounts = new Map();
          const routes = walks.map(({ id, actor, primary, walk }) => {
            const meetings = new Map();
            for (const s of walk)
              if (hub.has(s.name)) {
                const sites = meetingSites.get(s.name),
                  count = slotCounts.get(s.name) || 0;
                meetings.set(s.name, sites[count % sites.length]);
                slotCounts.set(s.name, count + 1);
              }
            const base = planMotionTimeline(
              primary,
              gapDuration,
              manifest.clips,
              randomStream(seed + '|' + id + '|base'),
              hub,
              model,
              { meetings, identity: actor, domain: surfaces.filter((s) => !s.home) },
            );
            const preferred =
              walk.length === primary.length
                ? base
                : planMotionTimeline(
                    walk,
                    gapDuration,
                    manifest.clips,
                    randomStream(seed + '|' + id + '|visit'),
                    hub,
                    model,
                    { meetings, identity: actor, domain: surfaces.filter((s) => !s.home) },
                  );
            // Infeasible routes are repaired rather than losing an explorer.
            // Each shorter open route uses its off-canvas seam for unused time.
            const repairs = function* (members, total) {
              const load = new Map();
              for (const member of members)
                for (const [name, spans] of member.reservations) {
                  const duration = spans.reduce(
                    (sum, v) => sum + (v.visible ? v.visible[1] - v.visible[0] : 0),
                    0,
                  );
                  load.set(name, (load.get(name) || 0) + duration);
                }
              const local = [...primary].sort(
                (a, b) => (load.get(a.name) || 0) - (load.get(b.name) || 0),
              );
              const others = surfaces
                .filter((s) => !s.home && !primary.includes(s))
                .sort((a, b) => (load.get(a.name) || 0) - (load.get(b.name) || 0));
              for (let n = local.length; n > 0; n--) {
                const route = planMotionTimeline(
                  local.slice(0, n),
                  gapDuration,
                  manifest.clips,
                  randomStream(seed + '|' + id + '|repair|' + n),
                  new Map(),
                  model,
                  { identity: actor },
                );
                if (route.duration <= total) yield { ...route, offscreenSlack: true };
              }
              for (const surface of others) {
                const route = planMotionTimeline(
                  [surface],
                  gapDuration,
                  manifest.clips,
                  randomStream(seed + '|' + id + '|repair|' + surface.entry.at),
                  new Map(),
                  model,
                  { identity: actor },
                );
                if (route.duration <= total) yield { ...route, offscreenSlack: true };
              }
            };
            return {
              ...preferred,
              identity: actor,
              alternative: preferred === base ? undefined : base,
              repairs,
            };
          });
          const horizon = Math.max(
            manifest.clips.idle_special.duration + model.restTime,
            ...routes.map((r) => Math.max(r.duration, r.alternative?.duration ?? 0)),
          );
          const residents = homes.map((home) => {
            const stream = randomStream(seed + '|resident|' + home.role),
              { geometry: g, home: spawn, w } = home;
            const domain = surfaces.filter((s) => s !== home && !s.home && s.scope === home.scope);
            const walk = explore(domain, home, stream, horizon, home.role);
            if (walk.length)
              return planMotionTimeline(
                [home, ...walk],
                gapDuration,
                manifest.clips,
                stream,
                hub,
                model,
                { startPhase: 0, residentHome: home, domain },
              );
            const localRegion = {
              spawn,
              lo: Math.min(spawn.x, g.lo + g.halfWidth),
              hi: Math.max(spawn.x, g.hi - g.halfWidth),
            };
            return planMotionTimeline(
              [{ ...home, region: localRegion }],
              gapDuration,
              manifest.clips,
              stream,
              hub,
              model,
              { startPhase: 0, residentHome: home },
            );
          });
          routes.unshift(...residents);
          const scheduled = scheduleColony(
            routes,
            manifest.clips,
            manifest.unit,
            random,
            {
              ...dynamics,
              memory,
              advanceMemory: canonical,
              dispositions: model.dispositions,
              clipActivity: new Map(
                [...model.stats].map(([name, v]) => [
                  name,
                  Math.min(1, v.activity / model.activityScale),
                ]),
              ),
              surfaceSocial: new Map(surfaces.map((s) => [s.name, s.activity.sharedRank])),
              surfaceActivity: new Map(surfaces.map((s) => [s.name, s.activity.rank])),
              habitatKeys: new Map(surfaces.map((s) => [s.name, habitatKeys(s)])),
            },
            surfaces,
            model.graph.social,
          );
          colony = {
            ...scheduled,
            names: surfaces.map((s) => s.name),
            demography,
            target,
            meetingSiteCount: meetingSites.size,
            gatheringCapacities: [...meetingSites.values()].map((s) => s.length),
            sharedDestinations: hub.size,
          };
          colonyCache.set(planKey, colony);
        }
        const names = new Map(colony.names.map((name, i) => [name, surfaces[i].name]));
        const rename = (name) => names.get(name) ?? name;
        const {
          duration,
          socialSeconds,
          radius,
          distribution,
          demography,
          target,
          meetingSiteCount,
          gatheringCapacities,
          sharedDestinations,
        } = colony;
        const members = colony.members.map((a) => ({
          ...a,
          start: rename(a.start),
          home: rename(a.home),
          plan: a.plan.map((p) => ({ name: rename(p.name), segments: p.segments })),
          portals: a.portals.map((p) => ({ ...p, from: rename(p.from), to: rename(p.to) })),
        }));
        const encounters = colony.encounters.map((e) => ({ ...e, surface: rename(e.surface) }));
        const reactions = colony.reactions.map((e) => ({ ...e, surface: rename(e.surface) }));
        const resourceVisits = observeResources(surfaces, members);
        const attire = canonical
          ? giftedWardrobe(
              members,
              priorResourceHistory,
              model.activity.asOf,
              model.activity.visitor.inventory,
              appearanceCatalog.wearables,
            )
          : authority.attire;
        const lifecycle =
          reference && !canonical
            ? {
                stock: authority.resourceStock,
                events: authority.actions.map((v) => ({ ...v, surface: rename(v.surface) })),
              }
            : resourceLifecycle(
                surfaces,
                members,
                duration,
                stock,
                model.activity.asOf,
                model.activity.visitor.giftSources,
                canonical,
              );
        if (canonical) {
          const resourceHistory = resourceMemory(
            priorResourceHistory,
            model.activity.asOf,
            model.activity.visitor.giftSources,
            resourceVisits,
          );
          authority = {
            file,
            viewport,
            theme,
            members: members.map((m) => m.identity),
            explorers: members.filter((m) => !m.home).map((m) => m.identity),
            memory: colony.memory,
            learned: colony.learned,
            resourceHistory,
            resourceStock: { ...lifecycle.stock, revision },
            actions: lifecycle.events,
            attire,
          };
        }
        const all = [],
          actorsBySurface = new Map();
        for (const a of members)
          for (const p of a.plan) {
            if (!p.segments.length) continue;
            if (!actorsBySurface.has(p.name)) actorsBySurface.set(p.name, []);
            actorsBySurface
              .get(p.name)
              .push({
                id: a.id,
                phase: a.phase,
                anchored: a.startPhase !== undefined && p.name === a.home,
                role: a.role,
                attire: attire.get(a.identity)?.role,
                segments: p.segments,
              });
          }
        for (const s of surfaces) {
          const actors = actorsBySurface.get(s.name) ?? [];
          if (!actors.length && !s.resources?.length) {
            if (s.entry.transport !== 'full') {
              if (!replacements.has(s.entry)) replacements.set(s.entry, []);
              replacements.get(s.entry).push({ name: s.name, viewport, theme });
              jobs.push({ name: s.name, input: hash(s.svg), render: () => s.svg });
            }
            continue;
          }
          for (const a of actors)
            all.push({
              file: s.name,
              actor: a.id,
              anchored: a.anchored,
              role: a.role,
              dimensions: [s.w, s.h],
              size: s.size,
              intervals: a.segments.map((v) => ({
                clip: v.clip,
                at: precision(v.at),
                duration: precision(v.duration),
                from: v.from,
                to: v.to,
              })),
            });
          const name = s.name.replace(/\.svg$/, '-naiwa.svg');
          if (!replacements.has(s.entry)) replacements.set(s.entry, []);
          replacements.get(s.entry).push({ name, viewport, theme });
          const pixelNeed =
            (policy.readingPixels[viewport] * appearanceCatalog.raster.devicePixelRatio) /
            manifest.unit;
          // GitHub renders every image occurrence independently. A local document
          // owns only its actual scene, not a union of unrelated animation programs.
          const intrinsic = s.entry.transport !== 'full';
          deliveryGroups.set(name, { intrinsic });
          const textureLinks = collectTextureRequests(
            actors,
            manifest,
            motion,
            wardrobeDemand,
            model.activity.palettes,
            pixelNeed,
          );
          const demandIds = [
            ...new Set(Object.values(textureLinks).flatMap((clips) => Object.values(clips))),
          ].sort();
          const used = actorClips(actors);
          jobs.push({
            name,
            signature: naiwaSignature,
            textureDemand: demandIds,
            input: hash(
              JSON.stringify([
                hash(s.svg),
                manifest.unit,
                motionHash,
                appearanceHash,
                textureSignature,
                used.map((n) => [n, manifest.clips[n]]),
                actors,
                duration,
                textureLinks,
                s.resources,
                lifecycle.events.filter((v) => v.surface === s.name),
              ]),
            ),
            prepare: () => {
              for (const clips of Object.values(textureLinks))
                for (const id of Object.values(clips))
                  activeWardrobeDemand.set(id, wardrobeDemand.get(id));
            },
            render: async () => {
              const authored = s.resources?.length
                ? s.svg.replace(
                    /<\/svg>\s*$/,
                    resourceLayer(s, theme, lifecycle.events, duration, compileAnimationTrack) +
                      '</svg>\n',
                  )
                : s.svg;
              return actors.length
                ? renderActorOverlay(
                    authored,
                    s,
                    actors,
                    duration,
                    manifest,
                    atlas,
                    theme,
                    motion,
                    programs,
                    Object.keys(textureLinks).length
                      ? resolveTextureRequests(textureLinks, await wardrobe())
                      : {},
                    persistTexture,
                  )
                : authored;
            },
          });
        }
        const activeNodes = new Set(surfaces.map((s) => nodeId(s.entry)));
        worlds.push({
          file,
          viewport,
          theme,
          ...(canonical
            ? {
                resourceStock: authority.resourceStock,
                resourceHistory: authority.resourceHistory,
                memory: authority.memory,
              }
            : {}),
          resourceActions: lifecycle.events,
          giftedWardrobe: [...attire]
            .filter(([identity]) => members.some((m) => m.identity === identity))
            .map(([identity, v]) => ({ identity, ...v })),
          resourceVisits,
          resources: surfaces.flatMap((s) =>
            (s.resources ?? []).map((r) => ({ ...r, surface: s.name })),
          ),
          eligible,
          graph: {
            ...graph,
            nodes: graph.nodes.map((n) => ({ ...n, active: activeNodes.has(n.id) })),
          },
          activeSurfaces: surfaces.length,
          visitedSurfaces: actorsBySurface.size,
          surfaceTopology: projectedSurfaces.map((s) => ({
            id: nodeId(s.entry),
            file: s.name,
            transport: s.entry.transport,
            source:
              s.entry.variants?.find((v) => v.viewport === viewport && v.theme === theme)?.name ??
              null,
            label: s.entry.label ?? null,
            territory: s.territory,
            region: s.scope,
            role: s.role,
            layoutSlot: s.layoutSlot,
            visited: actorsBySurface.has(s.name),
            activity: s.activity,
            depth: s.entry.depth,
            dimensions: [s.w, s.h],
            size: s.size,
            displayBodyPixels: policy.readingPixels[viewport],
            texturePixelNeed:
              (policy.readingPixels[viewport] * appearanceCatalog.raster.devicePixelRatio) /
              manifest.unit,
            ledge: s.ledge,
          })),
          demography: {
            expected: demography.expected,
            residents: demography.resident,
            explorers: demography.explorers,
            probabilities: demography.probabilities,
          },
          meetingSites: meetingSiteCount,
          gatheringCapacities,
          sharedDestinations,
          target,
          population: members.length,
          duration: precision(duration),
          socialScore: precision(socialSeconds),
          encounters,
          reactions,
          relationships: colony.relationships,
          coverage: colony.coverage,
          idle: colony.idle,
          radius,
          distribution,
          members: members.map((a) => ({
            id: a.id,
            identity: a.identity,
            disposition: colony.dispositions.get(a.identity) ?? colony.dispositions.get(null),
            learned: authority.learned.get(a.identity),
            anchored: a.startPhase !== undefined,
            role: a.role,
            attire: attire.get(a.identity)?.role ?? null,
            home: a.home,
            duration: precision(duration),
            phase: precision(a.phase),
            start: a.start,
            perches: a.perches,
            speed: a.speed,
            rest: a.rest,
            route: a.plan.filter((p) => p.segments.length).map((p) => p.name),
            portals: a.portals,
          })),
          perches: members.reduce((n, v) => n + v.perches, 0),
          surfaces: all,
        });
      }
    let cursor = 0;
    const parts = [];
    for (const entry of entries) {
      const variants = replacements.get(entry);
      if (!variants) continue;
      // Selection can differ across responsive worlds. Supply an existing
      // authored asset for an unvisited view instead of dropping all visits.
      for (const viewport of viewports)
        for (const theme of appearance) {
          if (variants.some((v) => v.viewport === viewport && v.theme === theme)) continue;
          const original = entry.variants?.find(
            (v) => v.viewport === viewport && v.theme === theme,
          );
          if (original) {
            variants.push(original);
            continue;
          }
          const name = 'naiwa-unvisited.svg';
          if (!jobs.some((j) => j.name === name))
            jobs.push({
              name,
              input: hash('empty-habitat'),
              render: async () => makeSvg(1, 1, '', ''),
            });
          variants.push({ name, viewport, theme });
        }
      parts.push(markup.slice(cursor, entry.at), surfaceMarkup(entry, variants));
      cursor = entry.end;
    }
    parts.push(markup.slice(cursor));
    newPages.push([file, parts.join('')]);
  }
  // Exact frame-set recipes are already canonical before cache lookup.
  for (const job of jobs)
    if (job.textureDemand)
      job.input = hash(
        JSON.stringify([job.input, job.textureDemand.map((id) => wardrobeDemand.get(id))]),
      );
  return {
    pages: newPages,
    deliveryGroups,
    world: {
      schema: 14,
      clock: 'independent-image-nominal',
      authority: { file: authority.file, viewport: authority.viewport, theme: authority.theme },
      policy: dynamics,
      model: {
        activity: model.activity,
        speedBasis: 'body-envelope-per-inferred-gait-cycle',
        restSamples: model.restSamples,
        motionGraph: {
          native: model.graph.native,
          nodes: model.graph.nodes,
          tolerance: model.graph.tolerance,
          transitionLimit: model.graph.transitionLimit,
          social: Object.fromEntries(model.graph.social),
        },
        actions: model.groups,
      },
      worlds,
    },
  };
}
