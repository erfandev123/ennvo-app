export interface TouchPoint {
  x: number;
  y: number;
}

export interface PinchTransformState {
  active: boolean;
  scale: number;
  panX: number;
  panY: number;
  initialDistance: number;
  initialMidX: number;
  initialMidY: number;
  baseScale: number;
}

export const DEFAULT_PINCH_STATE: PinchTransformState = {
  active: false,
  scale: 1,
  panX: 0,
  panY: 0,
  initialDistance: 0,
  initialMidX: 0,
  initialMidY: 0,
  baseScale: 1,
};

export const MIN_PINCH_SCALE = 1;
export const MAX_PINCH_SCALE = 3.2;

export function getTouchDistance(a: TouchPoint, b: TouchPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

export function getTouchMidpoint(a: TouchPoint, b: TouchPoint): TouchPoint {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

export function clampPinchScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_PINCH_SCALE;
  return Math.min(MAX_PINCH_SCALE, Math.max(MIN_PINCH_SCALE, scale));
}

export function clampPanOffset(
  offset: number,
  scale: number,
  viewportDimension: number
): number {
  if (!Number.isFinite(offset) || !Number.isFinite(viewportDimension) || scale <= 1) {
    return 0;
  }
  const maxPan = ((scale - 1) * Math.max(viewportDimension, 160)) / 2;
  return Math.min(maxPan, Math.max(-maxPan, offset));
}

export function beginPinchGesture(
  a: TouchPoint,
  b: TouchPoint,
  currentScale = 1
): PinchTransformState {
  const distance = Math.max(12, getTouchDistance(a, b));
  const mid = getTouchMidpoint(a, b);
  return {
    active: true,
    scale: clampPinchScale(currentScale),
    panX: 0,
    panY: 0,
    initialDistance: distance,
    initialMidX: mid.x,
    initialMidY: mid.y,
    baseScale: clampPinchScale(currentScale),
  };
}

export function updatePinchGesture(
  prev: PinchTransformState,
  a: TouchPoint,
  b: TouchPoint,
  viewportWidth = 390,
  viewportHeight = 844
): PinchTransformState {
  if (!prev.active || prev.initialDistance <= 0) {
    return beginPinchGesture(a, b, prev.scale);
  }
  const distance = Math.max(8, getTouchDistance(a, b));
  const mid = getTouchMidpoint(a, b);
  const nextScale = clampPinchScale((distance / prev.initialDistance) * prev.baseScale);
  const rawPanX = mid.x - prev.initialMidX;
  const rawPanY = mid.y - prev.initialMidY;
  return {
    ...prev,
    active: true,
    scale: Number(nextScale.toFixed(4)),
    panX: Number(clampPanOffset(rawPanX, nextScale, viewportWidth).toFixed(2)),
    panY: Number(clampPanOffset(rawPanY, nextScale, viewportHeight).toFixed(2)),
  };
}

export function resetPinchGesture(): PinchTransformState {
  return { ...DEFAULT_PINCH_STATE };
}

export function shouldHideOverlaysForPinch(state: PinchTransformState): boolean {
  return state.active || state.scale > 1.02;
}
