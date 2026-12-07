export function radiusOf(clips, unit) {
  return (
    Math.max(
      ...Object.values(clips).map((c) =>
        Math.hypot(
          Math.max(Math.abs(c.x), Math.abs(c.x + c.w)),
          Math.max(
            Math.abs(c.y),
            Math.abs(c.y + c.h),
            Math.abs(c.y - c.contactMax),
            Math.abs(c.y + c.h - c.contactMin),
          ),
        ),
      ),
    ) / unit
  );
}
// Frontal clips retain their native orientation.
export const visualFacing = (v) =>
  v.clip === 'crawl' ||
  v.clip === 'crawl_up' ||
  v.clip === 'rest_prone' ||
  v.clip === 'prone_stir' ||
  v.clip === 'rise_from_rest'
    ? v.from.face
    : v.clip === 'crawl_down' || v.clip === 'lie_down'
      ? v.to.face
      : 1;
