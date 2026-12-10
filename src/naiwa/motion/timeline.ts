import { roundDecimal } from '../../core/numeric.ts';
import type { Keyframe, MotionSegment, Pose } from './types.ts';

export const roundSeconds = (time: number): number => roundDecimal(time, 6);

type TrackValue = string | number;
type AnimationElement = 'animate' | 'animateTransform';

interface TrackOptions {
  readonly type?: string;
  readonly discrete?: boolean;
  readonly ease?: boolean;
  readonly splines?: readonly (readonly number[])[];
}

/** Resolve coincident events by last occurrence; ordered tracks remain linear. */
function normalizeKeyframes<T extends TrackValue>(
  entries: Iterable<Keyframe<T>>,
  duration: number,
  discrete: boolean,
): Array<[number, T]> {
  let keyframes: Array<[number, T]> = [];
  let unordered: Map<number, T> | undefined;
  let previousTime = -Infinity;
  for (const [time, value] of entries) {
    const phase = roundDecimal(Math.max(0, Math.min(1, time / duration)), 8);
    if (unordered) unordered.set(phase, value);
    else if (phase < previousTime) {
      unordered = new Map(keyframes);
      unordered.set(phase, value);
      keyframes = [];
    } else if (phase === previousTime) keyframes[keyframes.length - 1][1] = value;
    else keyframes.push([phase, value]);
    previousTime = phase;
  }
  if (unordered) keyframes = [...unordered].sort((a, b) => a[0] - b[0]);
  if (!keyframes.length) return [];
  const first = keyframes[0];
  const last = keyframes[keyframes.length - 1];
  if (first[0] > 0) keyframes.unshift([0, first[1]]);
  if (last[0] < 1) keyframes.push([1, last[1]]);
  return keyframes.filter((frame, index) =>
    index === 0 ||
    index === keyframes.length - 1 ||
    frame[1] !== keyframes[index - 1][1] ||
    (!discrete && frame[1] !== keyframes[index + 1][1])
  );
}

// Linear interpolation is unchanged when an interior sample lies exactly
// on the segment in the serialized decimal lattice. Do not simplify spline
// or discrete tracks, and retain points outside the safe integer domain.
function compactLinear<T extends TrackValue>(frames: Array<[number, T]>): Array<[number, T]> {
  const lattice = (value: T): number[] | null => {
    const tokens = String(value).trim().split(/\s+/);
    if (!tokens.every(token => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(token))) return null;
    const numbers = tokens.map(Number);
    const integers = numbers.map(number => Math.round(number * 1e6));
    return integers.every((integer, index) =>
      Number.isSafeInteger(integer) && integer / 1e6 === numbers[index]
    ) ? integers : null;
  };
  const output: Array<[number, T]> = [];
  const vectors: Array<number[] | null> = [];
  for (const frame of frames) {
    const c = lattice(frame[1]);
    while (c && output.length >= 2) {
      const b = vectors[vectors.length - 1], a = vectors[vectors.length - 2];
      if (!a || !b || a.length !== c.length || b.length !== c.length) break;
      const ta = Math.round(output[output.length - 2][0] * 1e8);
      const tb = Math.round(output[output.length - 1][0] * 1e8);
      const tc = Math.round(frame[0] * 1e8);
      if (!a.every((value, index) => {
        const left = (b[index] - value) * (tc - ta);
        const right = (c[index] - value) * (tb - ta);
        return Number.isSafeInteger(left) && Number.isSafeInteger(right) && left === right;
      })) break;
      output.pop();
      vectors.pop();
    }
    output.push(frame);
    vectors.push(c);
  }
  return output;
}

/** Compile a periodic SMIL channel. Constant channels require no animation. */
export function compileAnimationTrack<T extends TrackValue>(
  element: AnimationElement,
  attribute: string,
  entries: Iterable<Keyframe<T>>,
  duration: number,
  { type = '', discrete = false, ease = false, splines }: TrackOptions = {},
): string {
  // Explicit spline channels arrive as ordered, closed native tracks.
  // Keep hold endpoints; collapsing them would change the curve timing.
  const curves: string[] = [];
  const normalized: Array<[number, T]> = splines ? [] : normalizeKeyframes(entries, duration, discrete);
  if (splines) {
    let i = 0;
    for (const [time, value] of entries) {
      const phase = roundDecimal(Math.max(0, Math.min(1, time / duration)), 8);
      const previous = normalized.at(-1);
      if (previous && previous[0] === phase) previous[1] = value;
      else {
        if (previous) curves.push(splines[i - 1].map(x => roundDecimal(x, 8)).join(' '));
        normalized.push([phase, value]);
      }
      i++;
    }
  }
  const keyframes = !discrete && !ease && !splines && (type === 'translate' || type === 'rotate')
    ? compactLinear(normalized)
    : normalized;
  if (keyframes.length < 2 || keyframes.every(frame => frame[1] === keyframes[0][1])) return '';
  const transform = type ? ' type="' + type + '"' : '';
  const mode = discrete ? 'discrete' : ease || splines ? 'spline' : 'linear';
  const spline = splines ? ' keySplines="' + curves.join(';') + '"' : ease
    ? ' keySplines="' + Array(keyframes.length - 1).fill('.33 .07 .67 .93').join(';') + '"'
    : '';
  return (
    '<' + element + ' attributeName="' + attribute + '"' + transform +
    ' calcMode="' + mode + '"' + spline +
    ' values="' + keyframes.map(frame => frame[1]).join(';') +
    '" keyTimes="' + keyframes.map(frame => frame[0]).join(';') +
    '" dur="' + roundSeconds(duration) + 's" repeatCount="indefinite"/>'
  );
}

export function motionTracks(segments: readonly MotionSegment[], duration: number) {
  const position = (pose: Pose) => roundDecimal(pose.x, 2) + ' ' + roundDecimal(pose.y, 2);
  const angle = (pose: Pose) => roundDecimal(pose.angle, 2);
  const positions: Keyframe<string>[] = [];
  const angles: Keyframe<number>[] = [];
  const visibility: Keyframe<string>[] = [];
  let previous: MotionSegment | undefined;
  let rotation: number | undefined;
  const unwrap = (value: number) => {
    const next = rotation === undefined ? value : value + 360 * Math.round((rotation - value) / 360);
    rotation = next;
    return next;
  };
  for (const segment of segments) {
    const start = segment.at;
    const end = start + segment.duration;
    positions.push([start, position(segment.from)], [end, position(segment.to)]);
    angles.push([start, unwrap(angle(segment.from))], [end, unwrap(angle(segment.to))]);
    if (!previous || start - previous.at - previous.duration > 1e-5) {
      visibility.push([start, 'inline']);
      if (previous) visibility.push([previous.at + previous.duration, 'none']);
    }
    previous = segment;
  }
  const last = segments[segments.length - 1];
  const first = segments[0];
  visibility.push([last.at + last.duration, 'none']);
  if (first.at > 0) visibility.push([0, 'none']);
  if (first.at === 0 && Math.abs(last.at + last.duration - duration) < 1e-5)
    visibility.push([duration, 'inline']);
  return {
    p: position(first.from),
    r: angle(first.from),
    translate: compileAnimationTrack('animateTransform', 'transform', positions, duration, {
      type: 'translate',
    }),
    rotate: compileAnimationTrack('animateTransform', 'transform', angles, duration, {
      type: 'rotate',
    }),
    display: compileAnimationTrack('animate', 'display', visibility, duration, { discrete: true }),
    initial: first.at === 0 ? 'inline' : 'none',
  };
}
