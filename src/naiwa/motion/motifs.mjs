import { median } from '../../core/statistics.ts';
import { featureDistance } from './sampling.mjs';

export const locomotion = new Set(['crawl', 'crawl_up', 'crawl_down']);
const distance = (a, b) => featureDistance(a, b) / a.length;

/** Native frame differences define the scale for every motion splice. */
export function motionThresholds(motion) {
  const steps = Object.values(motion.clips)
    .flatMap(({ features }) => features.slice(1).map((v, i) => distance(v, features[i])))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const acceleration = Object.values(motion.clips)
    .flatMap(({ features }) =>
      features.slice(2).map((next, i) => {
        const previous = features[i];
        const current = features[i + 1];
        let energy = 0;
        for (let j = 0; j < next.length; j++)
          energy += (next[j] - 2 * current[j] + previous[j]) ** 2;
        return energy / next.length;
      }),
    )
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  return {
    accelerationLimit: acceleration[Math.floor((acceleration.length - 1) * 0.9)],
    tolerance: median(steps),
    transitionLimit: steps[Math.floor((steps.length - 1) * 0.9)],
  };
}

/** Partition registered footage at stable, distinct poses. No new pixels
 * or interpolated body geometry are introduced by a motion primitive.
 */
export function motionMotifs(manifest, motion, { tolerance, transitionLimit }) {
  const motifs = [];
  for (const [name, clip] of Object.entries(manifest.clips)) {
    if (clip.source || clip.unique < 3 || locomotion.has(name)) continue;
    const features = motion.clips[name].features;
    const steps = features.slice(1).map((v, i) => distance(v, features[i]));
    const quiet = [];
    for (let i = 0; i < steps.length;) {
      if (steps[i] > tolerance) {
        i++;
        continue;
      }
      const start = i;
      while (i < steps.length && steps[i] <= tolerance) i++;
      quiet.push([start, i]);
    }
    if (!quiet.length) continue;
    // Infer the duration of a stable pause from the source footage itself.
    const span = Math.max(2, median(quiet.map(([a, b]) => b - a)));
    const cuts = [0];
    for (const [a, b] of quiet) {
      if (b - a < span) continue;
      let best = a;
      let speed = Infinity;
      for (let k = a; k <= b; k++) {
        const current = (steps[k - 1] ?? 0) + (steps[k] ?? 0);
        if (
          current < speed ||
          (current === speed && Math.abs(k - (a + b) / 2) < Math.abs(best - (a + b) / 2))
        ) {
          best = k;
          speed = current;
        }
      }
      if (
        best > 0 && best < features.length - 1 &&
        distance(features[best], features[cuts.at(-1)]) > transitionLimit
      ) cuts.push(best);
    }
    if (cuts.length > 1 && distance(features[cuts.at(-1)], features.at(-1)) <= transitionLimit)
      cuts.pop();
    cuts.push(features.length - 1);
    if (cuts.length < 3) continue;
    for (let j = 1; j < cuts.length; j++) {
      const from = cuts[j - 1];
      const to = cuts[j];
      // Fast expressive motion remains forward-only. A slow excursion
      // may return through its original frames when both endpoints settle.
      const reversible =
        steps.slice(from, to).every((v) => v <= transitionLimit) &&
        steps[from] <= tolerance && steps[to - 1] <= tolerance;
      motifs.push({
        name: name + '_motion_' + from + '_' + to,
        source: name,
        from,
        to,
        reversible,
      });
    }
  }
  return motifs;
}
