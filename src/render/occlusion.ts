/**
 * Exact occlusion test for the fixed isometric camera.
 *
 * The camera sits at target + (22, 22, 22), so every view ray runs along
 * (1, 1, 1). A point P = (x, y, z) is hidden by an axis-aligned box B when the
 * ray P + t·(1,1,1), t ≥ 0, passes through B. Per axis that is an interval of t,
 * so the test is a three-interval intersection with no raycasting:
 *
 *   t ∈ [B.minX − x, B.maxX − x] ∩ [B.minY − y, B.maxY − y] ∩ [B.minZ − z, B.maxZ − z] ∩ [0, ∞)
 *
 * Kept free of three.js so the simulation tests can exercise it directly.
 */
export interface OccluderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * @param pad Grows the box on X/Z so a fade can begin just before the point
 *            is actually covered (keeps the cat's silhouette from clipping).
 */
export function isOccludedByBox(x: number, y: number, z: number, b: OccluderBox, pad = 0): boolean {
  const lo = Math.max(0, b.minX - pad - x, b.minY - y, b.minZ - pad - z);
  const hi = Math.min(b.maxX + pad - x, b.maxY - y, b.maxZ + pad - z);
  return lo <= hi;
}
