export interface ViewportBox {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
  width: number;
}

export interface VideoCandidateMetrics {
  id: string;
  ratio: number;
  centerDistance: number;
}

/**
 * Computes the visible vertical/horizontal overlap ratio (0..1) of a video element's
 * container against either a scroll container (Reels) or the browser viewport (Feed/Profile).
 */
export function computeVisibleRatio(rect: ViewportBox, root: ViewportBox): number {
  if (rect.height <= 0 || rect.width <= 0 || root.height <= 0 || root.width <= 0) {
    return 0;
  }
  const overlapTop = Math.max(rect.top, root.top);
  const overlapBottom = Math.min(rect.bottom, root.bottom);
  const overlapLeft = Math.max(rect.left, root.left);
  const overlapRight = Math.min(rect.right, root.right);

  const overlapH = Math.max(0, overlapBottom - overlapTop);
  const overlapW = Math.max(0, overlapRight - overlapLeft);
  if (overlapH === 0 || overlapW === 0) return 0;

  const visibleArea = overlapH * overlapW;
  const totalArea = rect.height * rect.width;
  return totalArea > 0 ? Math.min(1, Math.max(0, visibleArea / totalArea)) : 0;
}

/**
 * Picks the single active video that should play based on screen visibility.
 * Returns null if no video meets `activationThreshold` (e.g., scrolled between videos or offscreen).
 */
export function selectActiveVideoId(
  candidates: VideoCandidateMetrics[],
  currentActiveId: string | null,
  activationThreshold = 0.55,
  deactivateThreshold = 0.4
): string | null {
  let bestId: string | null = null;
  let bestRatio = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const c of candidates) {
    if (c.ratio < activationThreshold) continue;
    // Prefer meaningfully higher visibility; break near-ties by closest to center
    const ratioDiff = c.ratio - bestRatio;
    if (ratioDiff > 0.08 || (Math.abs(ratioDiff) <= 0.08 && c.centerDistance < bestDistance)) {
      bestId = c.id;
      bestRatio = c.ratio;
      bestDistance = c.centerDistance;
    }
  }

  if (bestId) {
    return bestId;
  }

  // Keep current active video playing only if it hasn't dropped below deactivateThreshold
  if (currentActiveId) {
    const current = candidates.find((c) => c.id === currentActiveId);
    if (current && current.ratio >= deactivateThreshold) {
      return currentActiveId;
    }
  }

  return null;
}
