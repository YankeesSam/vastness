import type { Insets } from "../../core/camera/offset";

// VN-UI-001 (T-151, D-025): how far the panels reach into the view, CSS px. The shell measures its panels and writes
// here; OriginCamera reads it each frame (like viewReadout, a plain object so writing it costs no re-render).
export const viewInsets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

export function setViewInsets(next: Insets): void {
  viewInsets.left = next.left;
  viewInsets.right = next.right;
  viewInsets.top = next.top;
  viewInsets.bottom = next.bottom;
}
