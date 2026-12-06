import { fmt } from '../../presentation/svg/primitives.mjs';
import { precision } from '../configuration.mjs';

// One set of motion channels per surface, one texture group per used clip.
// SMIL remains script-free in GitHub's SVG image sandbox.
export const roundSeconds = (t) => Number(t.toFixed(6));

function normalizeKeyframes(entries, total, discrete = false) {
  let k = [],
    unordered = null,
    last = -Infinity;
  for (const [t, v] of entries) {
    const key = precision(Math.max(0, Math.min(1, t / total)));
    // Ordered motion and texture tracks need no hash table or sort.
    // Lazily promote only tracks that actually contain out-of-order events.
    if (unordered) unordered.set(key, v);
    else if (key < last) {
      unordered = new Map(k);
      unordered.set(key, v);
      k = [];
    } else if (key === last) k.at(-1)[1] = v;
    else k.push([key, v]);
    last = key;
  }
  if (unordered) k = [...unordered].sort((a, b) => a[0] - b[0]);
  if (!k.length) return [];
  if (k[0][0] > 0) k.unshift([0, k[0][1]]);
  if (k.at(-1)[0] < 1) k.push([1, k.at(-1)[1]]);
  return discrete
    ? k.filter((v, i) => !i || i === k.length - 1 || v[1] !== k[i - 1][1])
    : k.filter((v, i) => !i || i === k.length - 1 || v[1] !== k[i - 1][1] || v[1] !== k[i + 1][1]);
}

export function compileAnimationTrack(
  tag,
  attr,
  entries,
  total,
  { type = '', discrete = false, ease = false } = {},
) {
  const k = normalizeKeyframes(entries, total, discrete);
  if (k.length < 2 || k.every((v) => v[1] === k[0][1])) return '';
  const extra =
    (type ? ' type="' + type + '"' : '') +
    ' calcMode="' +
    (discrete ? 'discrete' : ease ? 'spline' : 'linear') +
    '"' +
    (ease
      ? ' keySplines="' +
        Array(k.length - 1)
          .fill('.33 .07 .67 .93')
          .join(';') +
        '"'
      : '');
  return (
    '<' +
    tag +
    ' attributeName="' +
    attr +
    '"' +
    extra +
    ' values="' +
    k.map((v) => v[1]).join(';') +
    '" keyTimes="' +
    k.map((v) => v[0]).join(';') +
    '" dur="' +
    roundSeconds(total) +
    's" repeatCount="indefinite"/>'
  );
}

// A mirrored side view is a fixed choice of source camera, never an
// animated body transform. Actual turn footage keeps its original handedness.

export function motionTracks(segments, total) {
  const pos = (p) => fmt(p.x) + ' ' + fmt(p.y),
    angle = (p) => fmt(p.angle);
  const positions = [],
    angles = [],
    visible = [];
  let prev = null;
  for (const v of segments) {
    const a = v.at,
      b = a + v.duration;
    positions.push([a, pos(v.from)], [b, pos(v.to)]);
    angles.push([a, angle(v.from)], [b, angle(v.to)]);
    if (!prev || a - prev.at - prev.duration > 1e-5) {
      visible.push([a, 'inline']);
      if (prev) visible.push([prev.at + prev.duration, 'none']);
    }
    prev = v;
  }
  visible.push([prev.at + prev.duration, 'none']);
  if (segments[0].at > 0) visible.push([0, 'none']);
  if (segments[0].at === 0 && Math.abs(prev.at + prev.duration - total) < 1e-5)
    visible.push([total, 'inline']);
  const first = segments[0].from;
  return {
    p: pos(first),
    r: angle(first),
    translate: compileAnimationTrack('animateTransform', 'transform', positions, total, {
      type: 'translate',
    }),
    rotate: compileAnimationTrack('animateTransform', 'transform', angles, total, {
      type: 'rotate',
      ease: true,
    }),
    display: compileAnimationTrack('animate', 'display', visible, total, { discrete: true }),
    initial: segments[0].at === 0 ? 'inline' : 'none',
  };
}
