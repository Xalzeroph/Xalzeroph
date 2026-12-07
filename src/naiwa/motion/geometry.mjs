// Native atlas windows are a layout ruler; registered occupied bounds are
// the physical body. Both are expressed in the same logical coordinate unit.
export const atlasBounds = (c) => [c.x, c.y, c.x + c.w, c.y + c.h];
export const clipBounds = (c) => c.contactBounds;

export function bodyEnvelope(clips, unit, bounds = clipBounds) {
  let halfWidth = 0,
    height = 0,
    bottom = 0,
    radius = 0;
  for (const c of Object.values(clips)) {
    const [left, top, right, base] = bounds(c);
    const width = Math.max(-left, right);
    halfWidth = Math.max(halfWidth, width);
    height = Math.max(height, -top);
    bottom = Math.max(bottom, base);
    radius = Math.max(radius, Math.hypot(width, Math.max(-top, base)));
  }
  return { halfWidth, height, bottom, radius: radius / unit };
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
