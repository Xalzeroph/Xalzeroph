/** A pose in the local SVG coordinate system, before camera mirroring. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly face: number;
}

export interface MotionSegment {
  readonly at: number;
  readonly duration: number;
  readonly from: Pose;
  readonly to: Pose;
}

export type Keyframe<T extends string | number> = readonly [time: number, value: T];
