import {
  CAT_HEIGHT,
  CAT_RADIUS,
  type CatState,
  type InputSnapshot,
  type InteractionCandidate,
  type JumpLink,
  type NeedsState,
  type ShopkeeperState,
  type WorldDef,
} from '../world/types';
import {
  getCoverZoneAt,
  getInsideBuildingIds,
  getSupportSurface,
  isJumpPathClear,
  isPositionValid,
  moveWithCollision,
  sampleJumpArc,
} from './collision';
import { isFoodBlockedByShopkeeper } from './npc';
import { isFoodAvailable } from './survival';
import { normalizeAngle } from './math';

export const CAT_CONFIG = {
  walkSpeed: 2.6, // m/s
  sneakSpeed: 1.3, // m/s
  tiredMultiplier: 0.75, // 25% slower when hunger === 0
  minJumpDuration: 0.36, // seconds
  maxJumpDuration: 0.48, // seconds
  turnSpeed: 14.0,
} as const;

const INV_SQRT2 = Math.SQRT1_2;

/**
 * Projects camera-relative input (moveX right, moveY up) onto XZ world axes
 * matching the 45-degree South-East isometric camera.
 */
export function projectInputToWorldXZ(moveX: number, moveY: number): {
  wx: number;
  wz: number;
  magnitude: number;
} {
  let ix = moveX;
  let iy = moveY;
  const rawMag = Math.hypot(ix, iy);
  if (rawMag < 1e-4) {
    return { wx: 0, wz: 0, magnitude: 0 };
  }
  const mag = Math.min(1, rawMag);
  if (rawMag > 1) {
    ix /= rawMag;
    iy /= rawMag;
  }
  // Camera right = (+0.707, -0.707), Camera forward XZ = (-0.707, -0.707)
  const wx = (ix - iy) * INV_SQRT2;
  const wz = (-ix - iy) * INV_SQRT2;
  return { wx, wz, magnitude: mag };
}

/**
 * Finds the best legal jump link from the cat's current position and facing.
 */
export function selectBestJumpLink(
  world: WorldDef,
  cat: CatState,
  doorsClosed: Record<string, boolean>
): JumpLink | null {
  if (cat.jump.active) return null;

  const faceX = Math.sin(cat.facing);
  const faceZ = Math.cos(cat.facing);

  let best: JumpLink | null = null;
  let bestScore = Infinity;

  for (const link of world.jumpLinks) {
    if (Math.abs(cat.y - link.from.y) > 0.25) continue;
    const dist = Math.hypot(cat.x - link.from.x, cat.z - link.from.z);
    if (dist > link.triggerRadius) continue;

    // Direction toward landing point
    const toX = link.to.x - cat.x;
    const toZ = link.to.z - cat.z;
    const toLen = Math.hypot(toX, toZ) || 1;
    const dot = (toX / toLen) * faceX + (toZ / toLen) * faceZ;

    // Prefer jump links in front of the cat, but allow side/close perches
    if (dot < -0.35 && dist > 0.45) continue;

    if (!isJumpPathClear(world, { x: cat.x, y: cat.y, z: cat.z }, link.to, link.peakY, doorsClosed)) {
      continue;
    }

    const score = dist - dot * 0.45;
    if (score < bestScore) {
      bestScore = score;
      best = link;
    }
  }

  return best;
}

/**
 * Selects the single highest-priority interaction in front of / near the cat.
 * Priority: Food (Eat) > Bed (Rest) > Jump perch (Jump).
 */
export function selectInteraction(
  world: WorldDef,
  cat: CatState,
  needs: NeedsState,
  shopkeeper: ShopkeeperState,
  doorsClosed: Record<string, boolean>,
  day = 1,
  simTime = 0
): InteractionCandidate | null {
  if (cat.jump.active) return null;

  // 1. Nearby unconsumed food (highest priority)
  let bestFood: InteractionCandidate | null = null;
  let bestFoodDist = Infinity;
  for (const food of world.foods) {
    if (!isFoodAvailable(food, day, simTime, needs.foodConsumedIds)) continue;
    if (Math.abs(cat.y - food.y) > 0.45) continue;
    const dist = Math.hypot(cat.x - food.x, cat.z - food.z);
    if (dist <= food.interactRadius && dist < bestFoodDist) {
      const blocked =
        food.guardedByShopkeeper &&
        isFoodBlockedByShopkeeper(world, shopkeeper, cat, food.x, food.z, doorsClosed);
      bestFoodDist = dist;
      bestFood = {
        kind: 'eat',
        targetId: food.id,
        label: blocked ? 'Wait for an opening' : 'Eat',
        blockedReason: blocked ? 'Wait for an opening' : undefined,
        position: { x: food.x, y: food.y, z: food.z },
      };
    }
  }
  if (bestFood) return bestFood;

  // 2. Nearby dry bed
  for (const bed of world.beds) {
    if (day < (bed.minDay ?? 1)) continue;
    if (Math.abs(cat.y - bed.y) > 0.35) continue;
    const dist = Math.hypot(cat.x - bed.x, cat.z - bed.z);
    if (dist <= bed.radius) {
      return {
        kind: 'rest',
        targetId: bed.id,
        label: cat.resting ? 'Stand Up' : 'Rest',
        position: { x: bed.x, y: bed.y, z: bed.z },
      };
    }
  }

  // 3. Reachable jump perch
  const jumpLink = selectBestJumpLink(world, cat, doorsClosed);
  if (jumpLink) {
    return {
      kind: 'jump',
      targetId: jumpLink.id,
      label: jumpLink.label,
      position: { ...jumpLink.to },
    };
  }

  return null;
}

/**
 * Initiates a verified jump arc on the cat state.
 */
export function startCatJump(cat: CatState, link: JumpLink): void {
  cat.resting = false;
  cat.restingBedId = null;
  const horiz = Math.hypot(link.to.x - cat.x, link.to.z - cat.z);
  const dy = Math.abs(link.to.y - cat.y);
  const climbBonus = link.to.y > cat.y + 0.25 ? 0.04 : 0;
  const duration = Math.min(
    CAT_CONFIG.maxJumpDuration,
    Math.max(CAT_CONFIG.minJumpDuration, 0.31 + horiz * 0.055 + dy * 0.06 + climbBonus)
  );
  cat.jump = {
    active: true,
    linkId: link.id,
    from: { x: cat.x, y: cat.y, z: cat.z },
    to: { ...link.to },
    peakY: link.peakY,
    elapsed: 0,
    duration,
  };
  cat.facing = Math.atan2(link.to.x - cat.x, link.to.z - cat.z);
  cat.pose = 'jump';
}

/**
 * Updates cat shelter status and active interior building IDs for roof/wall reveal.
 */
export function refreshCatShelter(world: WorldDef, cat: CatState): void {
  cat.insideBuildings = getInsideBuildingIds(world, cat.x, cat.z);

  if (cat.resting && cat.restingBedId) {
    cat.shelterStatus = 'bed';
    return;
  }

  // Also check if standing right on top of a bed (still counts as covered if inside cover zone)
  const cover = getCoverZoneAt(world, cat.x, cat.z);
  if (cover) {
    cat.shelterStatus = cover.kind;
  } else {
    cat.shelterStatus = 'exposed';
  }
}

/**
 * Advances cat movement, jump arc, collision, and pose for one fixed tick.
 * Returns { landed: boolean } if a jump completed on this tick.
 */
export function stepCatMovement(
  world: WorldDef,
  cat: CatState,
  needs: NeedsState,
  input: InputSnapshot,
  doorsClosed: Record<string, boolean>,
  dt: number
): { landed: boolean } {
  let landed = false;

  // 1. Active jump arc traversal
  if (cat.jump.active) {
    cat.jump.elapsed += dt;
    const t = Math.min(1, cat.jump.elapsed / cat.jump.duration);
    const { from, to, peakY } = cat.jump;
    const nextPos = sampleJumpArc(from, to, peakY, t);

    cat.vx = (nextPos.x - cat.x) / Math.max(dt, 1e-4);
    cat.vz = (nextPos.z - cat.z) / Math.max(dt, 1e-4);
    cat.x = nextPos.x;
    cat.y = nextPos.y;
    cat.z = nextPos.z;
    cat.pose = 'jump';

    if (t >= 1) {
      cat.x = to.x;
      cat.y = to.y;
      cat.z = to.z;
      cat.vx = 0;
      cat.vz = 0;
      cat.jump.active = false;
      cat.lastValidPos = { x: cat.x, y: cat.y, z: cat.z };
      landed = true;
    }

    refreshCatShelter(world, cat);
    return { landed };
  }

  // 2. Movement cancels rest
  const proj = projectInputToWorldXZ(input.moveX, input.moveY);
  if (cat.resting && proj.magnitude > 0.12) {
    cat.resting = false;
    cat.restingBedId = null;
  }

  cat.sneaking = input.sneak && !cat.resting;
  cat.sniffing = input.sniff && !cat.resting;

  if (cat.resting) {
    cat.vx = 0;
    cat.vz = 0;
    cat.pose = 'rest';
    refreshCatShelter(world, cat);
    return { landed: false };
  }

  // 3. Walk / Sneak speed with Hunger=0 tiredness penalty
  const baseSpeed = cat.sneaking ? CAT_CONFIG.sneakSpeed : CAT_CONFIG.walkSpeed;
  const speed = needs.hunger <= 0 ? baseSpeed * CAT_CONFIG.tiredMultiplier : baseSpeed;

  const dx = proj.wx * speed * dt;
  const dz = proj.wz * speed * dt;

  if (proj.magnitude > 0.02) {
    const moved = moveWithCollision(
      world,
      cat.x,
      cat.y,
      cat.z,
      dx,
      dz,
      CAT_RADIUS,
      CAT_HEIGHT,
      doorsClosed,
      false
    );
    const stepDist = Math.hypot(moved.x - cat.x, moved.z - cat.z);
    cat.vx = (moved.x - cat.x) / Math.max(dt, 1e-4);
    cat.vz = (moved.z - cat.z) / Math.max(dt, 1e-4);
    cat.x = moved.x;
    cat.z = moved.z;
    cat.distanceWalked += stepDist;

    // Support surface height sync
    const surf = getSupportSurface(world, cat.x, cat.y, cat.z);
    cat.y = surf ? surf.elevation : 0;

    // Smoothly turn facing toward movement vector
    const targetFacing = Math.atan2(proj.wx, proj.wz);
    const diff = normalizeAngle(targetFacing - cat.facing);
    cat.facing = normalizeAngle(cat.facing + diff * Math.min(1, CAT_CONFIG.turnSpeed * dt));

    cat.pose = cat.sneaking ? 'sneak' : stepDist > 0.001 ? 'walk' : 'idle';
  } else {
    cat.vx = 0;
    cat.vz = 0;
    cat.pose = cat.sneaking ? 'sneak' : 'idle';
  }

  // 4. Recovery check: if a closing door or solid overlaps cat, recover to last valid grounded position
  if (isPositionValid(world, cat.x, cat.y, cat.z, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false)) {
    cat.lastValidPos = { x: cat.x, y: cat.y, z: cat.z };
  } else {
    cat.x = cat.lastValidPos.x;
    cat.y = cat.lastValidPos.y;
    cat.z = cat.lastValidPos.z;
  }

  refreshCatShelter(world, cat);
  return { landed };
}
