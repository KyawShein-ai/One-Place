/** Deterministic ranking score. Do not persist. */
export function calculatePopularity(views: number, likes: number): number {
  const safeViews = Number.isFinite(views) ? Math.max(0, Math.trunc(views)) : 0;
  const safeLikes = Number.isFinite(likes) ? Math.max(0, Math.trunc(likes)) : 0;
  const total = safeViews + safeLikes;
  return Number.isFinite(total) ? Math.min(total, Number.MAX_SAFE_INTEGER) : 0;
}
