import {
  CAT_HEIGHT,
  CAT_RADIUS,
  type Box3D,
  type CoverZone,
  type Vec2,
  type Vec3,
  type WalkableSurface,
  type WorldDef,
} from '../world/types';

export function distSqToBoxXZ(
  x: number,
  z: number,
  box: Pick<Box3D, 'minX' | 'maxX' | 'minZ' | 'maxZ'>
): number {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  return dx * dx + dz * dz;
}

/**
 * Checks whether a solid box is active and vertically overlaps an actor spanning
 * [actorY, actorY + actorHeight].
 */
export function isSolidBlocking(
  box: Box3D,
  actorY: number,
  actorHeight: number,
  doorsClosed: Record<string, boolean>,
  isHuman = false
): boolean {
  if (box.doorId && !doorsClosed[box.doorId]) {
    return false;
  }
  const actorTop = actorY + actorHeight;
  // Allow standing on top of a surface box (tiny tolerance 0.04m)
  if (actorY >= box.maxY - 0.04) {
    return false;
  }
  // Allow passing underneath if overhead clearance is sufficient (e.g., car chassis, porch deck, cat gap lintel)
  if (actorTop <= box.minY + 0.01) {
    if (isHuman && box.blocksHuman) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Resolves a 2D circle against an AABB on XZ, returning pushed (x, z) if colliding.
 */
function pushCircleOutOfBox(
  x: number,
  z: number,
  radius: number,
  box: Box3D
): { x: number; z: number; hit: boolean } {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z, hit: false };
  }

  // Circle center is inside the AABB
  if (distSq < 1e-8) {
    const leftPen = x - box.minX;
    const rightPen = box.maxX - x;
    const topPen = z - box.minZ;
    const bottomPen = box.maxZ - z;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
    if (minPen === leftPen) return { x: box.minX - radius, z, hit: true };
    if (minPen === rightPen) return { x: box.maxX + radius, z, hit: true };
    if (minPen === topPen) return { x, z: box.minZ - radius, hit: true };
    return { x, z: box.maxZ + radius, hit: true };
  }

  const dist = Math.sqrt(distSq);
  const push = radius - dist;
  return {
    x: x + (dx / dist) * push,
    z: z + (dz / dist) * push,
    hit: true,
  };
}

/**
 * Checks whether a circle at (x, y, z) is free of blocking solids and within world bounds.
 */
export function isPositionValid(
  world: WorldDef,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  doorsClosed: Record<string, boolean>,
  isHuman = false
): boolean {
  if (
    x - radius < world.bounds.minX ||
    x + radius > world.bounds.maxX ||
    z - radius < world.bounds.minZ ||
    z + radius > world.bounds.maxZ
  ) {
    return false;
  }

  for (const box of world.solids) {
    if (!isSolidBlocking(box, y, height, doorsClosed, isHuman)) continue;
    if (distSqToBoxXZ(x, z, box) < (radius - 0.005) * (radius - 0.005)) {
      return false;
    }
  }
  return true;
}

/**
 * Finds the walkable surface supporting (x, z) closest to currentY (<= currentY + 0.12).
 */
export function getSupportSurface(
  world: WorldDef,
  x: number,
  y: number,
  z: number
): WalkableSurface | null {
  let best: WalkableSurface | null = null;
  let bestElevation = -Infinity;
  for (const surf of world.surfaces) {
    if (
      x >= surf.minX - 0.08 &&
      x <= surf.maxX + 0.08 &&
      z >= surf.minZ - 0.08 &&
      z <= surf.maxZ + 0.08
    ) {
      if (surf.elevation <= y + 0.14 && surf.elevation > bestElevation) {
        bestElevation = surf.elevation;
        best = surf;
      }
    }
  }
  return best;
}

/**
 * Moves a kinematic actor on XZ with iterative wall sliding, world bounds clamp,
 * and optional confinement to an elevated surface (so elevated perches require jumping
 * or stepping cleanly off).
 */
export function moveWithCollision(
  world: WorldDef,
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  height: number,
  doorsClosed: Record<string, boolean>,
  isHuman = false
): { x: number; y: number; z: number; collided: boolean } {
  let nx = x + dx;
  let nz = z + dz;
  let collided = false;

  // Clamp to map boundary
  const minX = world.bounds.minX + radius;
  const maxX = world.bounds.maxX - radius;
  const minZ = world.bounds.minZ + radius;
  const maxZ = world.bounds.maxZ - radius;
  if (nx < minX) {
    nx = minX;
    collided = true;
  } else if (nx > maxX) {
    nx = maxX;
    collided = true;
  }
  if (nz < minZ) {
    nz = minZ;
    collided = true;
  } else if (nz > maxZ) {
    nz = maxZ;
    collided = true;
  }

  // If standing on an elevated surface (y > 0.1), constrain walking within its top footprint
  // so the cat uses intentional jump links or drops safely rather than clipping awkwardly.
  if (!isHuman && y > 0.1) {
    const currentSurf = getSupportSurface(world, x, y, z);
    if (currentSurf && currentSurf.elevation > 0.1) {
      const margin = 0.06;
      const clampedX = Math.max(
        currentSurf.minX + margin,
        Math.min(nx, currentSurf.maxX - margin)
      );
      const clampedZ = Math.max(
        currentSurf.minZ + margin,
        Math.min(nz, currentSurf.maxZ - margin)
      );
      if (clampedX !== nx || clampedZ !== nz) {
        nx = clampedX;
        nz = clampedZ;
        collided = true;
      }
    }
  }

  // Iterative circle-vs-AABB resolution for smooth corner/wall sliding
  for (let pass = 0; pass < 3; pass++) {
    let anyHit = false;
    for (const box of world.solids) {
      if (!isSolidBlocking(box, y, height, doorsClosed, isHuman)) continue;
      const res = pushCircleOutOfBox(nx, nz, radius, box);
      if (res.hit) {
        nx = res.x;
        nz = res.z;
        collided = true;
        anyHit = true;
      }
    }
    if (!anyHit) break;
  }

  // Final world clamp
  nx = Math.max(minX, Math.min(maxX, nx));
  nz = Math.max(minZ, Math.min(maxZ, nz));

  return { x: nx, y, z: nz, collided };
}

/**
 * Evaluates a point along the shaped feline jump/climb trajectory for normalized t in [0, 1].
 */
export function sampleJumpArc(from: Vec3, to: Vec3, peakY: number, t: number): Vec3 {
  const clamped = Math.max(0, Math.min(1, t));
  const dy = to.y - from.y;
  const coilEnd = 0.12;
  const f = clamped <= coilEnd ? 0 : (clamped - coilEnd) / (1 - coilEnd);
  const uHoriz =
    dy > 0.25
      ? Math.pow(f, 1.55)
      : f < 0.5
      ? 2 * f * f * 0.85 + f * 0.15
      : 1 - Math.pow(1 - f, 1.45) * 0.85 - (1 - f) * 0.15;
  const baseT =
    dy > 0.25
      ? 1 - Math.pow(1 - f, 1.85)
      : dy < -0.25
      ? Math.pow(f, 1.35)
      : f;
  const boost = Math.max(0.12, peakY - Math.max(from.y, to.y));
  return {
    x: from.x + (to.x - from.x) * uHoriz,
    y: from.y + dy * baseT + 4 * f * (1 - f) * boost,
    z: from.z + (to.z - from.z) * uHoriz,
  };
}

/**
 * Checks if a jump arc from -> to has clear headroom and a valid landing.
 */
export function isJumpPathClear(
  world: WorldDef,
  from: Vec3,
  to: Vec3,
  peakY: number,
  doorsClosed: Record<string, boolean>
): boolean {
  if (!isPositionValid(world, to.x, to.y, to.z, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false)) {
    return false;
  }

  const climbingUp = to.y > from.y + 0.25;

  // Sample points along the shaped trajectory after the brief takeoff coil
  for (let i = 1; i <= 8; i++) {
    const t = 0.12 + (i / 9) * 0.88;
    const p = sampleJumpArc(from, to, peakY, t);

    for (const box of world.solids) {
      if (!isSolidBlocking(box, p.y, CAT_HEIGHT, doorsClosed, false)) continue;
      // When scaling up onto an obstacle from right beside its rim, allow the
      // cat's forepaws/body to ascend past the target ledge itself during early rise.
      if (
        climbingUp &&
        t <= 0.55 &&
        box.maxY <= to.y + 0.05 &&
        to.x >= box.minX - CAT_RADIUS &&
        to.x <= box.maxX + CAT_RADIUS &&
        to.z >= box.minZ - CAT_RADIUS &&
        to.z <= box.maxZ + CAT_RADIUS
      ) {
        continue;
      }
      if (distSqToBoxXZ(p.x, p.z, box) < (CAT_RADIUS * 0.75) ** 2) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Finds the best active cover zone containing (x, z), prioritizing 'indoor' over 'awning'
 * and breaking same-kind ties by lowest shadeFactor (strongest concealment).
 */
export function getCoverZoneAt(world: WorldDef, x: number, z: number): CoverZone | null {
  let best: CoverZone | null = null;
  for (const zone of world.coverZones) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      if (
        !best ||
        (zone.kind === 'indoor' && best.kind !== 'indoor') ||
        (zone.kind === best.kind && zone.shadeFactor < best.shadeFactor)
      ) {
        best = zone;
      }
    }
  }
  return best;
}

/**
 * Returns building IDs whose interior volumes currently contain (x, z).
 */
export function getInsideBuildingIds(world: WorldDef, x: number, z: number): string[] {
  const result: string[] = [];
  for (const vol of world.interiorVolumes) {
    if (x >= vol.minX && x <= vol.maxX && z >= vol.minZ && z <= vol.maxZ) {
      result.push(vol.buildingId);
    }
  }
  return result;
}

/**
 * 2D XZ slab intersection test between segment A->B and box [minX, maxX] x [minZ, maxZ].
 */
function segmentIntersectsBoxXZ(a: Vec2, b: Vec2, box: Box3D): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (a.x < box.minX || a.x > box.maxX) return false;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - a.x) * invD;
    let t2 = (box.maxX - a.x) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (a.z < box.minZ || a.z > box.maxZ) return false;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - a.z) * invD;
    let t2 = (box.maxZ - a.z) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= 0 && tMin <= 1;
}

/**
 * Checks whether an observer at `from` has unobstructed line of sight to `to`
 * against solid occluders (accounting for closed doors and eye-to-target height).
 */
export function hasClearLineOfSight(
  world: WorldDef,
  from: Vec2,
  to: Vec2,
  doorsClosed: Record<string, boolean>,
  targetElevation = 0
): boolean {
  for (const box of world.solids) {
    if (!box.occludesSight) continue;
    if (box.doorId && !doorsClosed[box.doorId]) continue;
    // Short obstacles don't block sight if the cat is perched high above them
    if (targetElevation > box.maxY - 0.15) continue;
    // Skip if target is literally inside the car undercarriage box footprint—car chassis occludes sight from outside!
    if (segmentIntersectsBoxXZ(from, to, box)) {
      return false;
    }
  }
  return true;
}
