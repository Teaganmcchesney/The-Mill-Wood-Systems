export type Point = { x: number; y: number };
export type DrawingView = Point & { scale: number };

type Bounds = { left: number; top: number; width: number; height: number };

export function moveDrawing(view: DrawingView, bounds: Bounds, ratio: number, from: Point, to: Point): DrawingView {
  const scale = Math.max(1, Math.min(4, view.scale * ratio));
  if (scale === 1) return { scale, x: 0, y: 0 };

  const factor = scale / view.scale;
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  // Keep the point beneath the pinch midpoint anchored as the fingers move.
  const x = to.x - centerX - (from.x - centerX - view.x) * factor;
  const y = to.y - centerY - (from.y - centerY - view.y) * factor;
  return {
    scale,
    x: clampPan(x, bounds.width, scale),
    y: clampPan(y, bounds.height, scale),
  };
}

function clampPan(offset: number, size: number, scale: number) {
  const edge = size * (scale - 1) / 2;
  return Math.max(-edge, Math.min(edge, offset));
}
