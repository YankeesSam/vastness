// VN-WEB-006 (T-260): the size of an exported picture and its credit stamp, shared by the export dialog and the
// scene's capture.

/**
 * The picture's size in device pixels for a window of `width` x `height` CSS pixels at `multiple`. A size past
 * `maxSide` (the GPU's largest drawing buffer) is cut to the largest scale that fits; three.js floors the canvas size
 * the same way.
 */
export function exportSize(
  width: number,
  height: number,
  multiple: number,
  maxSide: number,
): { width: number; height: number; scale: number } {
  const scale = Math.min(multiple, maxSide / Math.max(width, height));
  return { width: Math.floor(width * scale + 1e-6), height: Math.floor(height * scale + 1e-6), scale };
}

/** Draws the credit lines at the bottom left of a picture `scale` times the window size. */
export function stampCredits(ctx: CanvasRenderingContext2D, lines: readonly string[], scale: number): void {
  const size = Math.round(12 * scale);
  const pad = Math.round(8 * scale);
  const lead = Math.round(size * 1.35);
  ctx.save();
  ctx.font = `${size}px system-ui, sans-serif`;
  ctx.textBaseline = "alphabetic";
  let wide = 0;
  for (const l of lines) wide = Math.max(wide, ctx.measureText(l).width);
  const h = ctx.canvas.height;
  const top = h - pad * 2 - lead * lines.length;
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(0, top, wide + pad * 2, h - top);
  ctx.fillStyle = "#e8ecf4";
  lines.forEach((l, i) => ctx.fillText(l, pad, top + pad + lead * (i + 1) - Math.round(lead - size)));
  ctx.restore();
}
