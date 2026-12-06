import { roundDecimal } from '../../core/numeric.ts';
import type { Keyframe, MotionSegment, Pose } from './types.ts';

export const roundSeconds = (time: number): number => roundDecimal(time, 6);

type TrackValue = string | number;
type AnimationElement = 'animate' | 'animateTransform';

interface TrackOptions {
  readonly type?: string;
  readonly discrete?: boolean;
  readonly ease?: boolean;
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

/** Compile a periodic SMIL channel. Constant channels require no animation. */
export function compileAnimationTrack<T extends TrackValue>(
  element: AnimationElement,
  attribute: string,
  entries: Iterable<Keyframe<T>>,
  duration: number,
  { type = '', discrete = false, ease = false }: TrackOptions = {},
): string {
  const keyframes = normalizeKeyframes(entries, duration, discrete);
  if (keyframes.length < 2 || keyframes.every(frame => frame[1] === keyframes[0][1])) return '';
  const transform = type ? ' type="' + type + '"' : '';
  const mode = discrete ? 'discrete' : ease ? 'spline' : 'linear';
  const spline = ease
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
  for (const segment of segments) {
    const start = segment.at;
    const end = start + segment.duration;
    positions.push([start, position(segment.from)], [end, position(segment.to)]);
    angles.push([start, angle(segment.from)], [end, angle(segment.to)]);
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
      ease: true,
    }),
    display: compileAnimationTrack('animate', 'display', visibility, duration, { discrete: true }),
    initial: first.at === 0 ? 'inline' : 'none',
  };
}
