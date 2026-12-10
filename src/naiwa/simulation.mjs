import { VIEWPORTS, THEMES } from '../presentation/layout/variants.mjs';
import { prepareMotionLibrary } from './motion/prepare.mjs';
import { convexDiameter } from './motion/geometry.mjs';
import { createTextureCache } from './appearance/texture-cache.mjs';
import { collectDeliveryRequests } from './appearance/projection.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { planColony, prepareColonyBehavior } from './planning/colony.mjs';
import { hash } from '../core/hash.ts';
import { mapConcurrent } from '../core/concurrency.ts';
import { summarizeTraces } from '../domain/visitor/summary.mjs';
import {
  resourceStock,
  placeResources,
  observeResources,
  giftedWardrobe,
  resourceLifecycle,
  resourceMemory,
  resourceTurns,
  resourceLayer,
} from './world/resources.mjs';
import { svg as makeSvg } from '../presentation/svg/primitives.mjs';
import { policy, appearanceCatalog, pose, precision } from './configuration.mjs';
import {
  createTexturePages, collectTextureFootage, collectTextureRequests, resolveTextureRequests, resolveRolePalettes,
} from './appearance/wardrobe.mjs';
import { activityContext, surfaceActivity } from './world/activity.mjs';
import { priorMemory } from './behavior/memory.mjs';
import {
  documentHabitats,
  documentDistances,
  projectSurface,
  projectedName,
  createHabitatProjector,
  inheritedLayoutSlots,
  surfaceMarkup,
} from './world/habitat.mjs';
import { actorClips, renderActorOverlay } from './rendering/actors.mjs';
import { compileAnimationTrack } from './motion/timeline.ts';

export async function prepareNaiwaWorld(root) {
  const [library, previousWorld] = await Promise.all([
    prepareMotionLibrary(root),
    fs.readFile(path.join(root, 'data/profile/naiwa-world.json'), 'utf8')
      .then(JSON.parse, (error) => {
        if (error.code === 'ENOENT') return { worlds: [] };
        throw error;
      }),
  ]);
  return { library, previousWorld };
}

export async function compileNaiwaWorld(
  root,
  pages,
  jobs,
  assets,
  baseSignature,
  naiwaSignature,
  snapshot,
  traces,
  visitor,
  prepared,
) {
  const activity = activityContext(snapshot);
  const { library: { manifest, motion, envelope, layoutEnvelope, model, dynamics }, previousWorld } = prepared;
  const rolePalettes = await resolveRolePalettes(root, activity.palettes);
  const catalog = createTexturePages(manifest);
  const maximumDensity = appearanceCatalog.raster.devicePixelRatio;
  const densityAnchors = Array.from({ length: Math.ceil(maximumDensity) - 1 }, (_, i) => i + 1)
    .concat(maximumDensity);
  // A midpoint prevents a fractional device scale from requesting the entire
  // next integer lattice. Every tier is encoded against its own display demand.
  const displayDensities = densityAnchors.flatMap((density, i) => i + 1 < densityAnchors.length
    ? [density, (density + densityAnchors[i + 1]) / 2] : [density]);
  const pixelNeeds = new Set(VIEWPORTS.flatMap((viewport) =>
    displayDensities.map((density) => policy.readingPixels[viewport] * density / manifest.unit),
  ));
  const {
    motionHash,
    appearanceHash,
    textureSignature,
    wardrobeDemand,
    activeWardrobeDemand,
    deliveryDemand,
    activeDeliveryDemand,
    atlas,
    persistTexture,
    resolveWardrobe,
  } = await createTextureCache(root, manifest, assets, catalog, rolePalettes, pixelNeeds);
  const programs = new Map();
  // A playback's texture needs depend on the motion sequence and pixel
  // demand, not its language, paint or authored SVG. All consumers use
  // the same request graph and activate its native producers once.
  const segmentIds = new WeakMap(), footagePlans = new Map();
  let nextSegment = 0, reusedFootage = 0, reusedRequests = 0;
  const playback = actors => {
    const key = JSON.stringify(actors.map(actor => {
      if (!segmentIds.has(actor.segments)) segmentIds.set(actor.segments, nextSegment++);
      return [segmentIds.get(actor.segments), actor.role ?? actor.attire ?? 'native', actor.anchored];
    }));
    let plan = footagePlans.get(key);
    if (plan) reusedFootage++;
    else {
      plan = { clips: actorClips(actors).map(name => [name, manifest.clips[name]]),
        footage: collectTextureFootage(actors, manifest, motion), requests: new Map() };
      footagePlans.set(key, plan);
    }
    return plan;
  };
  const texturePlan = (plan, pixelNeed) => {
    let request = plan.requests.get(pixelNeed);
    if (request) { reusedRequests++; return request; }
    const textureLinks = collectTextureRequests(plan.footage, wardrobeDemand,
      rolePalettes, pixelNeed, manifest, catalog);
    const deliveryLinks = collectDeliveryRequests(plan.footage, textureLinks,
      wardrobeDemand, deliveryDemand, assets);
    const deliveryIds = [...new Set(Object.values(deliveryLinks).flatMap(
      clips => Object.values(clips).flat(),
    ))];
    const required = new Set();
    const include = id => {
      if (!id || required.has(id)) return;
      required.add(id);
      for (const part of wardrobeDemand.get(id).alternatives ?? []) include(part);
    };
    for (const id of deliveryIds) {
      const { source, sparse } = deliveryDemand.get(id);
      include(source);
      include(sparse);
    }
    const demandIds = [...required].sort();
    let activated = false;
    const prepare = () => {
      if (activated) return;
      activated = true;
      for (const id of demandIds) activeWardrobeDemand.set(id, wardrobeDemand.get(id));
      for (const id of deliveryIds) activeDeliveryDemand.set(id, deliveryDemand.get(id));
    };
    request = { textureLinks, deliveryLinks, demandIds, prepare };
    plan.requests.set(pixelNeed, request);
    return request;
  };
  const colonyCache = new Map();
  // The maximum projected width of a convex crawl footprint is its
  // diameter. Standing gestures do not constrain inverted traversal.
  const habitats = createHabitatProjector(
    envelope, manifest.unit, convexDiameter(manifest.clips.crawl.contactHull),
  );
  let plannedWorlds = 0, reusedWorlds = 0;
  const deliveryGroups = new Map();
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
  model.activity = activity;
  model.activity.visitor =
    visitor.asOf === model.activity.asOf ? visitor : summarizeTraces(traces, model.activity.asOf);
  const worldKey = (file, viewport, theme) => JSON.stringify([file, viewport, theme]);
  const previousByView = new Map(previousWorld.worlds.map((w) => [
    worldKey(w.file, w.viewport, w.theme), w,
  ]));
  const priorWorld = previousWorld.worlds[0];
  const sharedMemory = priorMemory(priorWorld?.memory, model.activity);
  const priorResourceHistory = priorWorld?.resourceHistory;
  const sharedBehavior = prepareColonyBehavior(model, manifest, sharedMemory);
  let revision, sharedStock;
  let authority = null;
  dynamics.activity = model.activity;
  dynamics.activityScale = model.activityScale;
  for (const [file, document] of pages) {
    const { markup } = document;
    const identity = snapshot.identity.login;
    const entries = documentHabitats(document, byName),
      eligible = entries.length,
      replacements = new Map();
    const { positions, distance: gapDuration } = documentDistances(markup, entries, model.turnTime);
    const ids = new Map(entries.map((e) => [e,
      hash(file + '|' + e.at + '|' + (e.sourceAt ?? e.markup)).slice(0, 20),
    ]));
    const nodeId = (e) => ids.get(e);
    // Repository signals and disclosure ownership do not depend on the display view.
    const activities = new Map(entries.map((entry) => [
      entry, surfaceActivity(entry, markup, model.activity, byName),
    ]));
    // Document adjacency connects every candidate, including dormant
    // projections. The portal relation is complete and implicit (O(V)).
    const graph = {
      nodes: entries.map((e) => ({
        id: nodeId(e),
        depth: e.depth,
        closedDepth: e.closedDepth,
        transport: e.transport,
        territory: e.territory,
        region: e.scope,
        label: e.label ?? e.markup?.match(/\balt="([^"]+)"/)?.[1] ?? null,
        active: true,
      })),
      adjacency: entries.slice(1).map((e, i) => [nodeId(entries[i]), nodeId(e)]),
      portalRelation: 'any-to-any',
    };
    for (const viewport of VIEWPORTS)
      for (const theme of THEMES) {
        const projectedSurfaces = await mapConcurrent(entries, async (entry) => {
            const v = entry.variants?.find((v) => v.viewport === viewport && v.theme === theme);
            const sourceRecipe = v ? byName.get(v.name) : null;
            const original = sourceRecipe?.geometrySvg ?? (v ? await base(v.name) : null);
            const {
              svg,
              w,
              h,
              size,
              ledge,
              home: chapterHome,
            } = projectSurface(entry, original, viewport, layoutEnvelope, manifest.unit, theme);
            const geometry = habitats.project(sourceRecipe
              ? hash([sourceRecipe.signature, sourceRecipe.input, entry.transport])
              : null, svg, w, h, size, ledge, entry.partialFrame);
            const name =
              entry.transport === 'full'
                ? v.name
                : projectedName(entry, file, viewport, theme, [w, h, geometry.size, ledge]);
            const anchor = svg.match(/data-naiwa-home-x="([^"]+)" data-naiwa-home-y="([^"]+)"/);
            const home =
              chapterHome ?? (anchor ? pose(Number(anchor[1]), Number(anchor[2]), 0, 1) : null);
            const role = entry.resident?.id ?? (anchor ? 'cosmos' : null);
            return {
              entry,
              name,
              viewport,
              theme,
              svg,
              w,
              h,
              size: geometry.size,
              ledge,
              home,
              role,
              territory: entry.territory,
              scope: entry.scope,
              activity: activities.get(entry),
              input: v ? byName.get(v.name).input : hash(svg),
              sourceRecipe: sourceRecipe?.geometrySvg ? sourceRecipe : null,
              geometry,
            };
        });
        inheritedLayoutSlots(
          previousByView.get(worldKey(file, viewport, theme)),
          projectedSurfaces,
          viewport,
          theme,
        );
        const surfaces = projectedSurfaces.filter((s) => {
          const floorFits = s.geometry.floor >= s.geometry.height &&
            s.geometry.hi - s.geometry.lo >= 2 * s.geometry.halfWidth;
          // Existing visible slots retain their layout. Folded native ledges
          // become candidates only if they fit the same physical envelope.
          const slot = s.layoutSlot || (s.entry.closedDepth > 0 && floorFits);
          return slot && (!s.entry.partialFrame || floorFits);
        });
        const canonical = authority === null,
          reference = file === pages[0][0] && viewport === VIEWPORTS[0];
        // A logical habitat is an ordered semantic/physical domain, not a
        // filename, locale, viewport label or HTML character offset. Geometry
        // may differ across projections; only identical domains share a plan.
        const topology = surfaces.map(s => [
          s.entry.order, positions.get(s.entry.order), s.entry.depth, s.entry.closedDepth,
          s.entry.primary, s.entry.transport, s.territory, s.scope, s.role,
          s.activity,
        ]);
        const seed = hash([identity, model.activity.asOf, topology]);
        const physical = surfaces.map(s => [
          s.w, s.h, s.size, s.ledge, s.home, s.geometry,
        ]);
        // A translation or paint-only update cannot advance resource stock.
        // The canonical world observes only its semantic and physical state.
        if (canonical) {
          revision = hash([model.activity, motionHash, topology, physical]);
          sharedStock = resourceStock(priorWorld?.resourceStock, model.activity.asOf,
            model.activity.visitor.giftSources, revision);
        }
        const stock = reference ? sharedStock : authority.resourceStock.next;
        placeResources(surfaces, model.activity.visitor.inventory, priorResourceHistory,
          model.activity.asOf, model.activity.visitor.giftSources, stock);
        const planKey = hash([
          seed,
          reference ? null : [authority.members.length, authority.explorers, authority.memory.next.visits],
          physical, surfaces.map(s => s.resources),
        ]);
        let colony = colonyCache.get(planKey);
        if (!colony) {
          // The behavior engine receives a compact physical/semantic domain,
          // never a rendered document, locale, theme or publication address.
          const domain = surfaces.map(({ entry, w, h, size, home, role, scope, territory, activity, geometry, resources }) => ({
            name: String(entry.order),
            entry: { order: entry.order, primary: entry.primary, depth: entry.depth,
              closedDepth: entry.closedDepth, transport: entry.transport },
            w, h, size, home, role, scope, territory, activity, geometry, resources,
          }));
          colony = planColony({
            surfaces: domain,
            seed,
            reference,
            authority,
            canonical,
            memory: sharedMemory,
            model,
            manifest,
            motion,
            dynamics,
            gapDuration,
            shared: sharedBehavior,
          });
          colonyCache.set(planKey, colony);
          plannedWorlds++;
        } else reusedWorlds++;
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
          reservations: new Map([...a.reservations].map(([name, spans]) => [rename(name), spans])),
          portals: a.portals.map((p) => ({ ...p, from: rename(p.from), to: rename(p.to) })),
        }));
        const encounters = colony.encounters.map((e) => ({ ...e, surface: rename(e.surface) }));
        const reactions = colony.reactions.map((e) => ({ ...e, surface: rename(e.surface) }));
        const journeys = colony.journeys.map((e) => ({ ...e, surface: rename(e.surface) }));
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
          !canonical && planKey === authority.planKey
            ? {
                stock: authority.resourceStock,
                events: authority.actions.map((v) => ({
                  ...v, surface: rename(authority.logicalNames.get(v.surface)),
                })),
              }
            : resourceLifecycle(
                surfaces,
                members,
                duration,
                stock,
                model.activity.asOf,
                model.activity.visitor.giftSources,
                model.repertoire,
                manifest,
                motion,
                canonical,
              );
        if (canonical) {
          const resourceHistory = resourceMemory(
            priorResourceHistory,
            model.activity.asOf,
            model.activity.visitor.giftSources,
            resourceVisits,
            lifecycle.events,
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
            logicalNames: new Map(surfaces.map(surface => [surface.name, String(surface.entry.order)])),
            planKey,
            attire,
          };
        }
        const all = [],
          actorsBySurface = new Map(),
          eventsBySurface = new Map();
        for (const event of lifecycle.events) {
          const rows = eventsBySurface.get(event.surface);
          if (rows) rows.push(event);
          else eventsBySurface.set(event.surface, [event]);
        }
        for (const a of members)
          for (const p of a.plan) {
            if (!p.segments.length) continue;
            if (!actorsBySurface.has(p.name)) actorsBySurface.set(p.name, []);
            actorsBySurface.get(p.name).push({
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
            if (s.entry.transport !== 'full' && s.layoutSlot) {
              if (!replacements.has(s.entry)) replacements.set(s.entry, []);
              replacements.get(s.entry).push({ name: s.name, viewport, theme });
              jobs.push({ name: s.name, input: hash(['surface-svg', s.svg]), render: () => s.svg });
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
          const densities = actors.length ? displayDensities : [maximumDensity];
          const motionPlan = playback(actors);
          const events = eventsBySurface.get(s.name) ?? [];
          const surfaceHash = hash(s.svg);
          const { clips } = motionPlan;
          if (!replacements.has(s.entry)) replacements.set(s.entry, []);
          for (const density of densities) {
            const name = s.name.replace(/\.svg$/, (density < maximumDensity
              ? '-dpr-' + density : '') + '-naiwa.svg');
            replacements.get(s.entry).push({
              name, viewport, theme, ...(density < maximumDensity ? { density } : {}),
            });
            const pixelNeed = policy.readingPixels[viewport] * density / manifest.unit;
            // GitHub renders every image occurrence independently. A local document
            // owns only its actual scene, not a union of unrelated animation programs.
            const intrinsic = s.entry.transport !== 'full';
            deliveryGroups.set(name, { intrinsic });
            const { textureLinks, deliveryLinks, demandIds, prepare } = texturePlan(motionPlan, pixelNeed);
            jobs.push({
              name,
              signature: naiwaSignature,
              textureDemand: demandIds,
              sourceRecipe: s.sourceRecipe,
              input: hash(
                JSON.stringify([
                  'actor-overlay',
                  surfaceHash,
                  theme,
                  s.size,
                  s.geometry,
                  manifest.unit,
                  motionHash,
                  appearanceHash,
                  textureSignature,
                  clips,
                  actors,
                  duration,
                  deliveryLinks,
                  s.resources,
                  events,
                ]),
              ),
              dependency: demandIds.length ? resolveWardrobe : undefined,
              prepare,
              render: async () => {
                const art = s.sourceRecipe ? await base(s.sourceRecipe.name) : s.svg;
                const authored = s.resources?.length
                  ? art.replace(
                      /<\/svg>\s*$/,
                      resourceLayer(s, theme, events, duration, compileAnimationTrack) +
                        '</svg>\n',
                    )
                  : art;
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
                        ? resolveTextureRequests(deliveryLinks, await resolveWardrobe(), manifest)
                        : {},
                      persistTexture,
                    )
                  : authored;
              },
            });
          }
        }
        const activeNodes = new Set(surfaces.map((s) => nodeId(s.entry))),
          memberIds = new Set(members.map((m) => m.identity));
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
          resourceTurns: resourceTurns(lifecycle.events, duration),
          giftedWardrobe: [...attire]
            .filter(([identity]) => memberIds.has(identity))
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
            layoutSlot: s.layoutSlot || actorsBySurface.has(s.name) || Boolean(s.resources?.length),
            visited: actorsBySurface.has(s.name),
            activity: s.activity,
            depth: s.entry.depth,
            closedDepth: s.entry.closedDepth,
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
          journeys,
          reactions,
          relationships: colony.relationships,
          coverage: colony.coverage,
          idle: colony.idle,
          synchrony: colony.synchrony,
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
      for (const viewport of VIEWPORTS)
        for (const theme of THEMES) {
          if (variants.some((v) => v.viewport === viewport && v.theme === theme)) continue;
          const original = entry.variants?.find(
            (v) => v.viewport === viewport && v.theme === theme,
          );
          if (original) {
            variants.push(original);
            continue;
          }
          const name = 'naiwa-unvisited.svg';
          if (!byName.has(name)) {
            const recipe = {
              name,
              input: hash(['surface-svg', makeSvg(1, 1, '', '')]),
              render: async () => makeSvg(1, 1, '', ''),
            };
            byName.set(name, recipe);
            jobs.push(recipe);
          }
          variants.push({ name, viewport, theme });
        }
      parts.push(markup.slice(cursor, entry.at), surfaceMarkup(entry, variants));
      cursor = entry.end;
    }
    parts.push(markup.slice(cursor));
    newPages.push([file, parts.join('')]);
  }
  console.log(JSON.stringify({ colonyProjection: {
    plannedWorlds, reusedWorlds, ...habitats.stats(), ...sharedBehavior.stats(),
    footagePlans: footagePlans.size, reusedFootage, reusedRequests,
  } }));
  // Stable physical pages are independent of the playback program.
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
          motifs: model.graph.motifs,
          tolerance: model.graph.tolerance,
          transitionLimit: model.graph.transitionLimit,
          accelerationLimit: model.graph.accelerationLimit,
          social: Object.fromEntries(model.graph.social),
        },
        actions: model.groups,
      },
      worlds,
    },
  };
}
