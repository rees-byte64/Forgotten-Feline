import {
  CAT_HEIGHT,
  type CatState,
  type HiddenReason,
  type NpcState,
  type ShopkeeperState,
  type StealthState,
  type WeatherPhase,
  type WorldDef,
} from '../world/types';
import {
  distSqToBoxXZ,
  getCoverZoneAt,
  hasClearLineOfSight,
  isSolidBlocking,
} from './collision';
import { normalizeAngle } from './math';

export interface HumanObserver {
  x: number;
  z: number;
  facing: number;
  headAngle: number;
}

export const STEALTH_CONFIG = {
  humanSightRange: 7.0, // metres
  humanFovHalfRad: (100 * Math.PI) / 180 / 2, // 50 degrees each side (100 deg total)
  closeGuaranteeRange: 2.2, // nearby human spots standing cat in shadow if view is clear
  alertThreshold: 0.35, // ~0.5s in bright light
  approachThreshold: 1.0, // ~1.4s in bright light
  baseSuspicionRate: 0.78, // per second in strong light at medium range
  sneakMultiplier: 0.56,
  suspicionDecayRate: 0.48, // prompt decay once sight broken
  scentRangeDry: 10.5,
  scentRangeStormOutdoors: 5.0,
  /** Exposure at or below this while crouching grants 'hidden' in shadow */
  hiddenShadowExposureMax: 0.28,
  /** Distance from a sight-occluding obstacle while crouching to count as hiding behind cover */
  obstacleHideMargin: 0.95,
} as const;

/**
 * Computes cat light exposure (0..1) from dusk ambient light, active switched lamps,
 * and cover shading (under car, awnings, indoor shadow).
 */
export function computeCatExposure(
  world: WorldDef,
  cat: CatState,
  simTime: number,
  weatherPhase: WeatherPhase
): number {
  // Ambient dusk light dims as storm rolls in
  let light = weatherPhase === 'dry' ? 0.32 : weatherPhase === 'warning' ? 0.24 : 0.16;

  // Add active lamp contributions
  for (const lamp of world.lamps) {
    if (simTime < lamp.turnsOnAt) continue;
    const dx = cat.x - lamp.x;
    const dz = cat.z - lamp.z;
    const dist = Math.hypot(dx, dz);
    if (dist < lamp.radius) {
      const falloff = 1 - dist / lamp.radius;
      const contrib = lamp.intensity * falloff * falloff;
      light = Math.min(1, light + contrib);
    }
  }

  // Cover zone shading (under parked car, under porch, awnings)
  const cover = getCoverZoneAt(world, cat.x, cat.z);
  if (cover) {
    light *= cover.shadeFactor;
  }

  // Crouching/sneaking lowers silhouette exposure
  if (cat.sneaking) {
    light *= 0.82;
  }

  return Math.max(0.05, Math.min(1, light));
}

/**
 * Checks whether the cat is tucked closely beside or behind a solid sight-occluding
 * obstacle (dumpster, crate stack, car body, wall, steps) that conceals a crouched cat
 * relative to a specific human observer.
 */
export function isCrouchedBehindObstacle(
  world: WorldDef,
  cat: CatState,
  npc: HumanObserver,
  doorsClosed: Record<string, boolean>
): boolean {
  const marginSq = STEALTH_CONFIG.obstacleHideMargin * STEALTH_CONFIG.obstacleHideMargin;
  const clearToNpc = hasClearLineOfSight(
    world,
    { x: npc.x, z: npc.z },
    { x: cat.x, z: cat.z },
    doorsClosed,
    cat.y
  );

  // Check whether this observer can actually look toward the cat right now
  const dx = cat.x - npc.x;
  const dz = cat.z - npc.z;
  const distToNpc = Math.hypot(dx, dz);
  const lookDir = npc.facing + npc.headAngle;
  const npcFacingCat =
    distToNpc <= STEALTH_CONFIG.humanSightRange &&
    Math.abs(normalizeAngle(Math.atan2(dx, dz) - lookDir)) <= STEALTH_CONFIG.humanFovHalfRad;

  for (const box of world.solids) {
    if (!box.occludesSight) continue;
    if (box.doorId && !doorsClosed[box.doorId]) continue;
    // Must be tall enough to conceal a crouched cat (at least 0.55m)
    if (box.maxY < 0.55) continue;
    // Must overlap crouched cat vertically or hang directly overhead (e.g. car chassis)
    const isOverheadCar = box.minY > 0.3 && box.minY < 0.7 && box.blocksHuman;
    if (!isOverheadCar && !isSolidBlocking(box, cat.y, CAT_HEIGHT, doorsClosed, false)) {
      continue;
    }

    const distSq = distSqToBoxXZ(cat.x, cat.z, box);

    if (distSq <= marginSq) {
      if (!clearToNpc) {
        return true;
      }

      // Proximity hug-cover only conceals when the observer is not actively looking straight at the cat
      if (!npcFacingCat && distSq <= 0.65 * 0.65 && cat.exposure <= 0.55) {
        return true;
      }
    }
  }
  return false;
}

export interface HiddenEvaluation {
  hidden: boolean;
  reason: HiddenReason;
}

/**
 * Determines whether the cat is currently in the 'hidden' stealth state relative
 * to a given human observer (defaulting to the shopkeeper for HUD state).
 */
export function evaluateCatHiddenState(
  world: WorldDef,
  cat: CatState,
  npc: HumanObserver,
  doorsClosed: Record<string, boolean>
): HiddenEvaluation {
  if (cat.jump.active) {
    return { hidden: false, reason: 'none' };
  }

  // Curled up in a bed (garage / porch crawlspace) is always hidden
  if (cat.resting && cat.restingBedId) {
    return { hidden: true, reason: 'cover' };
  }

  // Must be crouching (Sneak) to actively conceal in shadows or behind obstacles
  if (!cat.sneaking) {
    return { hidden: false, reason: 'none' };
  }

  // 1. Inside strong cover (under parked car, porch crawlspace, indoors, covered side passage)
  const cover = getCoverZoneAt(world, cat.x, cat.z);
  if (cover && (cover.kind === 'indoor' || cover.shadeFactor <= 0.45)) {
    return { hidden: true, reason: 'cover' };
  }

  // 2. Crouched behind a solid obstacle (dumpster, crates, car, wall)
  if (isCrouchedBehindObstacle(world, cat, npc, doorsClosed)) {
    return { hidden: true, reason: 'obstacle' };
  }

  // 3. Crouched in deep shadow (dim dusk ground away from direct bright lamps)
  if (cat.exposure <= STEALTH_CONFIG.hiddenShadowExposureMax) {
    return { hidden: true, reason: 'shadow' };
  }

  return { hidden: false, reason: 'none' };
}

/**
 * Derives the unified player-facing stealth status from hidden state and all active threat NPCs.
 */
export function deriveStealthState(
  cat: CatState,
  npc: ShopkeeperState,
  extraNpcs: readonly NpcState[] = []
): StealthState {
  if (npc.mode === 'APPROACH') return 'spotted';
  let caution = npc.mode === 'ALERT' || npc.suspicion > 0.14;
  for (const extra of extraNpcs) {
    if (!extra.active) continue;
    const isThreat = extra.kind === 'dog' || extra.hasVisionCone;
    if (!isThreat) continue;
    if (extra.mode === 'APPROACH') return 'spotted';
    if (extra.mode === 'ALERT' || extra.suspicion > 0.14) caution = true;
  }
  if (caution) return 'caution';
  if (cat.hidden) return 'hidden';
  return 'exposed';
}

export interface SightCheckResult {
  canSee: boolean;
  distance: number;
  suspicionGainRate: number;
}

/**
 * Evaluates whether a human observer sees the cat and how quickly suspicion builds.
 * Obstacle concealment is evaluated per-observer so hiding behind a solid from one
 * NPC does not grant invisibility to another observer with clear line of sight.
 */
export function evaluateHumanSight(
  world: WorldDef,
  npc: HumanObserver,
  cat: CatState,
  doorsClosed: Record<string, boolean>
): SightCheckResult {
  const dx = cat.x - npc.x;
  const dz = cat.z - npc.z;
  const dist = Math.hypot(dx, dz);

  // Per-observer concealment check (cover, deep shadow, or obstacle relative to THIS observer)
  if (evaluateCatHiddenState(world, cat, npc, doorsClosed).hidden) {
    return { canSee: false, distance: dist, suspicionGainRate: 0 };
  }

  if (dist > STEALTH_CONFIG.humanSightRange) {
    return { canSee: false, distance: dist, suspicionGainRate: 0 };
  }

  // Check horizontal FOV relative to shopkeeper facing + head turn
  const lookDir = npc.facing + npc.headAngle;
  const angleToCat = Math.atan2(dx, dz);
  const angleDiff = normalizeAngle(angleToCat - lookDir);

  // Very close proximity (< 1.1m) has wider peripheral awareness
  const effectiveHalfFov =
    dist < 1.2 ? Math.PI * 0.65 : STEALTH_CONFIG.humanFovHalfRad;
  if (Math.abs(angleDiff) > effectiveHalfFov) {
    return { canSee: false, distance: dist, suspicionGainRate: 0 };
  }

  // Raycast against solid occluders (walls, dumpster, crates, car body, closed service door)
  const clearLos = hasClearLineOfSight(
    world,
    { x: npc.x, z: npc.z },
    { x: cat.x, z: cat.z },
    doorsClosed,
    cat.y
  );
  if (!clearLos) {
    return { canSee: false, distance: dist, suspicionGainRate: 0 };
  }

  // Distance factor: closer = much faster sighting
  const distFactor = 0.55 + 0.95 * (1 - dist / STEALTH_CONFIG.humanSightRange);

  // Exposure factor: bright lamp makes crossing fast to detect; dim shadow widens margin
  let lightFactor = 0.28 + 1.15 * cat.exposure;
  if (dist < STEALTH_CONFIG.closeGuaranteeRange) {
    lightFactor = Math.max(lightFactor, 0.85);
  }

  const sneakMod = cat.sneaking ? STEALTH_CONFIG.sneakMultiplier : 1.0;
  const rate = STEALTH_CONFIG.baseSuspicionRate * distFactor * lightFactor * sneakMod;

  return {
    canSee: true,
    distance: dist,
    suspicionGainRate: rate,
  };
}

export const evaluateShopkeeperSight = evaluateHumanSight;

/**
 * Effective scent detection range for a food source given weather phase.
 */
export function getFoodScentRange(
  isOutdoors: boolean,
  weatherPhase: WeatherPhase
): number {
  if (isOutdoors && weatherPhase === 'storm') {
    return STEALTH_CONFIG.scentRangeStormOutdoors;
  }
  return STEALTH_CONFIG.scentRangeDry;
}
