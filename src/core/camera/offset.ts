// VN-UI-001, VN-CAM-002 (T-151, D-025): the panels cover parts of the full-window view, so the camera's target is
// centred in the free area between them, not in the window: the projection is shifted (a view offset) by half the
// difference of the opposite insets. Pure; the scene applies it with PerspectiveCamera.setViewOffset.

/** How far the panels reach into the view from each edge, CSS px. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * The shift of the image, px (x right, y down), that puts the window centre's direction at the centre of the free
 * area. Insets are clamped to [0, size]; a free area of zero or less gives no shift.
 */
export function viewShift(
  insets: Insets,
  width: number,
  height: number,
  out = { x: 0, y: 0 },
): { x: number; y: number } {
  const c = (v: number, max: number) => (v > 0 ? (v < max ? v : max) : 0);
  const l = c(insets.left, width);
  const r = c(insets.right, width);
  const t = c(insets.top, height);
  const b = c(insets.bottom, height);
  out.x = width - l - r > 0 ? (l - r) / 2 : 0;
  out.y = height - t - b > 0 ? (t - b) / 2 : 0;
  return out;
}
