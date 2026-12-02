import {
  DOG_HEIGHT,
  DOG_RADIUS,
  HUMAN_HEIGHT,
  HUMAN_RADIUS,
  type CatState,
  type NpcDef,
  type NpcState,
  type ShopkeeperState,
  type WeatherPhase,
  type WorldDef,
} from '../world/types';
import { hasClearLineOfSight, moveWithCollision } from './collision';
import { evaluateHumanSight, evaluateShopkeeperSight, STEALTH_CONFIG } from './stealth';
import { rotateToward } from './math';

const NPC_ROUTINE_SPEED = 1.45; // m/s
const NPC_APPROACH_SPEED = 1.85; // m/s
const NPC_APPROACH_TIMEOUT = 5.5; // seconds before looking around & returning
const NPC_GUARD_BLOCK_RADIUS = 1.5; // metres from food scrap
const DOG_ROUTINE_SPEED = 1.6; // m/s
const DOG_APPROACH_SPEED = 2.05; // m/s
const NEIGHBOUR_ROUTINE_SPEED = 1.15; // m/s

/**
 * Steps the shopkeeper AI: ROUTINE -> ALERT -> APPROACH -> RETURN.
 * Returns true if the shopkeeper newly entered ALERT or APPROACH on this tick.
 */
export function stepShopkeeper(
  world: WorldDef,
  npc: ShopkeeperState,
  cat: CatState,
  doorsClosed: Record<string, boolean>,
  dt: number
): { newlyAlerted: boolean } {
  const doorClosed = Boolean(doorsClosed['store-service-door']);
  const route = doorClosed ? world.shopkeeper.closedRoute : world.shopkeeper.openRoute;

  // If door just closed while shopkeeper was still inside the stockroom, nudge smoothly outside
  if (doorClosed && npc.x < -3.0 && npc.z > -3.2 && npc.z < 4.4) {
    npc.x = -1.2;
    npc.z = 3.35;
    npc.waypointIndex = 0;
  }

  // Clamp waypoint index when route swaps
  if (npc.waypointIndex >= route.length) {
    npc.waypointIndex = 0;
  }

  // 1. Evaluate sight & suspicion
  const sight = evaluateShopkeeperSight(world, npc, cat, doorsClosed);
  npc.hasLineOfSight = sight.canSee;
  const prevMode = npc.mode;

  if (sight.canSee) {
    npc.suspicion = Math.min(1, npc.suspicion + sight.suspicionGainRate * dt);
    npc.lastSeenPos = { x: cat.x, z: cat.z };

    if (npc.suspicion >= STEALTH_CONFIG.approachThreshold) {
      npc.mode = 'APPROACH';
      npc.approachTimer = NPC_APPROACH_TIMEOUT;
    } else if (npc.suspicion >= STEALTH_CONFIG.alertThreshold && npc.mode === 'ROUTINE') {
      npc.mode = 'ALERT';
      npc.pauseTimer = 0.85;
    }
  } else {
    // Prompt decay after breaking line of sight
    npc.suspicion = Math.max(0, npc.suspicion - STEALTH_CONFIG.suspicionDecayRate * dt);
    if (npc.mode === 'ALERT' && npc.suspicion <= 0.05) {
      npc.mode = 'RETURN';
    }
  }

  // 2. Execute state behaviour
  if (npc.mode === 'ROUTINE') {
    const wp = route[npc.waypointIndex];
    const dx = wp.x - npc.x;
    const dz = wp.z - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.22) {
      if (wp.lookAngle !== undefined) {
        npc.facing = rotateToward(npc.facing, wp.lookAngle, 3.2 * dt);
      }
      npc.headAngle = Math.sin(npc.pauseTimer * 1.4) * 0.22;
      npc.pauseTimer += dt;
      if (npc.pauseTimer >= wp.pauseSeconds) {
        npc.pauseTimer = 0;
        npc.waypointIndex = (npc.waypointIndex + 1) % route.length;
      }
    } else {
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const step = Math.min(dist, NPC_ROUTINE_SPEED * dt);
      const moved = moveWithCollision(
        world,
        npc.x,
        0,
        npc.z,
        dirX * step,
        dirZ * step,
        HUMAN_RADIUS,
        HUMAN_HEIGHT,
        doorsClosed,
        true
      );
      npc.distanceWalked += Math.hypot(moved.x - npc.x, moved.z - npc.z);
      npc.x = moved.x;
      npc.z = moved.z;
      npc.facing = rotateToward(npc.facing, Math.atan2(dirX, dirZ), 5.0 * dt);
      npc.headAngle = rotateToward(npc.headAngle, 0, 4.0 * dt);
    }
    // Carries box along loading bay portion of route
    npc.carryingBox = !doorClosed && (npc.waypointIndex === 2 || npc.waypointIndex === 3 || npc.waypointIndex === 4);
  } else if (npc.mode === 'ALERT') {
    npc.carryingBox = false;
    if (npc.lastSeenPos) {
      const targetAngle = Math.atan2(npc.lastSeenPos.x - npc.x, npc.lastSeenPos.z - npc.z);
      npc.facing = rotateToward(npc.facing, targetAngle, 5.5 * dt);
      npc.headAngle = rotateToward(npc.headAngle, 0, 5.0 * dt);
    }
    npc.pauseTimer -= dt;
    if (!sight.canSee && npc.pauseTimer <= 0 && npc.suspicion < STEALTH_CONFIG.alertThreshold) {
      npc.mode = 'RETURN';
    }
  } else if (npc.mode === 'APPROACH') {
    npc.carryingBox = false;
    npc.approachTimer -= dt;

    if (npc.lastSeenPos) {
      const dx = npc.lastSeenPos.x - npc.x;
      const dz = npc.lastSeenPos.z - npc.z;
      const dist = Math.hypot(dx, dz);

      // Keep shopkeeper in alley/street — never enter fenced blue-house yard or cat-only gaps
      const clampedTargetX = Math.max(-10.0, Math.min(2.2, npc.lastSeenPos.x));
      const clampedTargetZ = Math.max(-9.5, Math.min(9.0, npc.lastSeenPos.z));
      const tdx = clampedTargetX - npc.x;
      const tdz = clampedTargetZ - npc.z;
      const tDist = Math.hypot(tdx, tdz);

      if (tDist > 0.65 && dist > 1.1) {
        const step = Math.min(tDist, NPC_APPROACH_SPEED * dt);
        const moved = moveWithCollision(
          world,
          npc.x,
          0,
          npc.z,
          (tdx / tDist) * step,
          (tdz / tDist) * step,
          HUMAN_RADIUS,
          HUMAN_HEIGHT,
          doorsClosed,
          true
        );
        const deltaMoved = Math.hypot(moved.x - npc.x, moved.z - npc.z);
        npc.distanceWalked += deltaMoved;
        npc.x = moved.x;
        npc.z = moved.z;
        npc.facing = rotateToward(npc.facing, Math.atan2(tdx, tdz), 6.0 * dt);
        npc.headAngle = 0;

        // If blocked by obstacle/cat-only gap and cannot see cat, decay approach timer faster
        if (deltaMoved < 0.005 && !sight.canSee) {
          npc.approachTimer -= dt * 1.8;
        }
      } else {
        // Reached last seen spot: look around briefly
        npc.facing = rotateToward(npc.facing, Math.atan2(dx, dz), 4.0 * dt);
        npc.headAngle = Math.sin(npc.approachTimer * 2.8) * 0.55;
        if (!sight.canSee) {
          npc.approachTimer -= dt * 1.2;
        }
      }
    }

    if (npc.approachTimer <= 0 && !sight.canSee) {
      npc.mode = 'RETURN';
      npc.suspicion = Math.min(npc.suspicion, 0.2);
    }
  } else if (npc.mode === 'RETURN') {
    const wp = route[npc.waypointIndex];
    const dx = wp.x - npc.x;
    const dz = wp.z - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.35) {
      npc.mode = 'ROUTINE';
      npc.pauseTimer = 0;
    } else {
      const step = Math.min(dist, NPC_ROUTINE_SPEED * dt);
      const moved = moveWithCollision(
        world,
        npc.x,
        0,
        npc.z,
        (dx / dist) * step,
        (dz / dist) * step,
        HUMAN_RADIUS,
        HUMAN_HEIGHT,
        doorsClosed,
        true
      );
      npc.distanceWalked += Math.hypot(moved.x - npc.x, moved.z - npc.z);
      npc.x = moved.x;
      npc.z = moved.z;
      npc.facing = rotateToward(npc.facing, Math.atan2(dx, dz), 4.5 * dt);
      npc.headAngle = rotateToward(npc.headAngle, 0, 4.0 * dt);
    }
  }

  const newlyAlerted =
    (prevMode === 'ROUTINE' || prevMode === 'RETURN') &&
    (npc.mode === 'ALERT' || npc.mode === 'APPROACH');

  return { newlyAlerted };
}

/**
 * Checks whether eating a guarded food source is currently blocked because the
 * shopkeeper is actively approaching within 1.5 m with clear sight to the cat.
 */
export function isFoodBlockedByShopkeeper(
  world: WorldDef,
  npc: ShopkeeperState,
  cat: CatState,
  foodX: number,
  foodZ: number,
  doorsClosed: Record<string, boolean>
): boolean {
  if (npc.mode !== 'APPROACH') return false;
  const distToFood = Math.hypot(npc.x - foodX, npc.z - foodZ);
  const distToCat = Math.hypot(npc.x - cat.x, npc.z - cat.z);
  if (Math.min(distToFood, distToCat) > NPC_GUARD_BLOCK_RADIUS) {
    return false;
  }
  return hasClearLineOfSight(
    world,
    { x: npc.x, z: npc.z },
    { x: cat.x, z: cat.z },
    doorsClosed,
    cat.y
  );
}

export function createInitialNpcStates(world: WorldDef, day: number): NpcState[] {
  return (world.npcs ?? []).map((def) => ({
    id: def.id,
    kind: def.kind,
    appearanceId: def.appearanceId,
    x: def.spawn.x,
    z: def.spawn.z,
    facing: def.facing,
    headAngle: 0,
    mode: 'ROUTINE',
    suspicion: 0,
    waypointIndex: 0,
    pauseTimer: def.route[0]?.pauseSeconds ?? 1.0,
    active: day >= (def.minDay ?? 1),
    hasFedToday: false,
    distanceWalked: 0,
    hasVisionCone: Boolean(def.hasVisionCone),
    hasLineOfSight: false,
    lastSeenPos: null,
    approachTimer: 0,
    sheltering: false,
    shelterIndex: 0,
  }));
}

function stepHumanWaypointRoutine(
  world: WorldDef,
  npc: NpcState,
  def: NpcDef,
  doorsClosed: Record<string, boolean>,
  weatherPhase: WeatherPhase,
  dt: number
): void {
  // Non-uniformed citizens with a shelterSpot hurry along clear corridor waypoints under cover during storm
  if (weatherPhase === 'storm' && def.shelterSpot) {
    const waypoints = def.shelterWaypoints;
    const totalTargets = (waypoints ? waypoints.length : 0) + 1;
    if (!npc.sheltering && Math.hypot(def.shelterSpot.x - npc.x, def.shelterSpot.z - npc.z) <= 0.85) {
      npc.shelterIndex = totalTargets - 1;
    }
    npc.sheltering = true;
    const idx = Math.min(npc.shelterIndex, totalTargets - 1);
    const target =
      waypoints && idx < waypoints.length ? waypoints[idx] : def.shelterSpot;

    const dx = target.x - npc.x;
    const dz = target.z - npc.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.28) {
      const step = Math.min(dist, 1.55 * dt);
      const dirX = dx / dist;
      const dirZ = dz / dist;
      let moved = moveWithCollision(
        world,
        npc.x,
        0,
        npc.z,
        dirX * step,
        dirZ * step,
        HUMAN_RADIUS,
        HUMAN_HEIGHT,
        doorsClosed,
        true
      );
      let delta = Math.hypot(moved.x - npc.x, moved.z - npc.z);

      // If blocked by an obstacle corner, try a perpendicular slide step to route around it
      if (delta < step * 0.25) {
        const altA = moveWithCollision(
          world,
          npc.x,
          0,
          npc.z,
          -dirZ * step,
          dirX * step,
          HUMAN_RADIUS,
          HUMAN_HEIGHT,
          doorsClosed,
          true
        );
        const altB = moveWithCollision(
          world,
          npc.x,
          0,
          npc.z,
          dirZ * step,
          -dirX * step,
          HUMAN_RADIUS,
          HUMAN_HEIGHT,
          doorsClosed,
          true
        );
        const dA = Math.hypot(altA.x - npc.x, altA.z - npc.z);
        const dB = Math.hypot(altB.x - npc.x, altB.z - npc.z);
        if (dA >= dB && dA > delta) {
          moved = altA;
          delta = dA;
        } else if (dB > delta) {
          moved = altB;
          delta = dB;
        }
      }

      npc.distanceWalked += delta;
      npc.x = moved.x;
      npc.z = moved.z;
      npc.facing = rotateToward(npc.facing, Math.atan2(dirX, dirZ), 5.0 * dt);
      npc.headAngle = rotateToward(npc.headAngle, 0, 4.0 * dt);
    } else if (idx < totalTargets - 1) {
      npc.shelterIndex = idx + 1;
    } else {
      npc.facing = rotateToward(npc.facing, 0, 2.5 * dt);
      npc.headAngle = Math.sin(npc.pauseTimer * 1.1) * 0.2;
      npc.pauseTimer += dt;
    }
    return;
  }

  npc.sheltering = false;
  npc.shelterIndex = 0;
  if (def.route.length === 0) return;

  const wp = def.route[npc.waypointIndex % def.route.length];
  const dx = wp.x - npc.x;
  const dz = wp.z - npc.z;
  const dist = Math.hypot(dx, dz);

  if (dist <= 0.22) {
    if (wp.lookAngle !== undefined) {
      npc.facing = rotateToward(npc.facing, wp.lookAngle, 3.2 * dt);
    }
    npc.headAngle = Math.sin(npc.pauseTimer * 1.3) * 0.2;
    npc.pauseTimer -= dt;
    if (npc.pauseTimer <= 0) {
      npc.waypointIndex = (npc.waypointIndex + 1) % def.route.length;
      npc.pauseTimer = def.route[npc.waypointIndex].pauseSeconds;
    }
  } else {
    const speed = def.walkSpeed ?? NEIGHBOUR_ROUTINE_SPEED;
    const step = Math.min(dist, speed * dt);
    const moved = moveWithCollision(
      world,
      npc.x,
      0,
      npc.z,
      (dx / dist) * step,
      (dz / dist) * step,
      HUMAN_RADIUS,
      HUMAN_HEIGHT,
      doorsClosed,
      true
    );
    const delta = Math.hypot(moved.x - npc.x, moved.z - npc.z);
    npc.distanceWalked += delta;
    npc.x = moved.x;
    npc.z = moved.z;
    npc.facing = rotateToward(npc.facing, Math.atan2(dx, dz), 4.5 * dt);
    npc.headAngle = rotateToward(npc.headAngle, 0, 4.0 * dt);
    if (delta < 0.001) {
      npc.pauseTimer -= dt * 2.0;
      if (npc.pauseTimer <= 0) {
        npc.waypointIndex = (npc.waypointIndex + 1) % def.route.length;
        npc.pauseTimer = def.route[npc.waypointIndex].pauseSeconds;
      }
    }
  }
}

function stepVisionPatrolNpc(
  world: WorldDef,
  npc: NpcState,
  def: NpcDef,
  cat: CatState,
  doorsClosed: Record<string, boolean>,
  dt: number
): boolean {
  const sight = evaluateHumanSight(world, npc, cat, doorsClosed);
  npc.hasLineOfSight = sight.canSee;
  const prevMode = npc.mode;

  if (sight.canSee) {
    npc.suspicion = Math.min(1, npc.suspicion + sight.suspicionGainRate * dt);
    npc.lastSeenPos = { x: cat.x, z: cat.z };
    if (npc.suspicion >= STEALTH_CONFIG.approachThreshold) {
      npc.mode = 'APPROACH';
      npc.approachTimer = NPC_APPROACH_TIMEOUT;
    } else if (
      npc.suspicion >= STEALTH_CONFIG.alertThreshold &&
      (npc.mode === 'ROUTINE' || npc.mode === 'RETURN')
    ) {
      npc.mode = 'ALERT';
      npc.pauseTimer = 0.85;
    }
  } else {
    npc.suspicion = Math.max(0, npc.suspicion - STEALTH_CONFIG.suspicionDecayRate * dt);
    if (npc.mode === 'ALERT' && npc.suspicion <= 0.05) {
      npc.mode = 'RETURN';
    }
  }

  if (npc.mode === 'ROUTINE') {
    stepHumanWaypointRoutine(world, npc, def, doorsClosed, 'dry', dt);
  } else if (npc.mode === 'ALERT') {
    if (npc.lastSeenPos) {
      const targetAngle = Math.atan2(npc.lastSeenPos.x - npc.x, npc.lastSeenPos.z - npc.z);
      npc.facing = rotateToward(npc.facing, targetAngle, 5.5 * dt);
      npc.headAngle = rotateToward(npc.headAngle, 0, 5.0 * dt);
    }
    npc.pauseTimer -= dt;
    if (!sight.canSee && npc.pauseTimer <= 0 && npc.suspicion < STEALTH_CONFIG.alertThreshold) {
      npc.mode = 'RETURN';
    }
  } else if (npc.mode === 'APPROACH') {
    npc.approachTimer -= dt;
    if (npc.lastSeenPos) {
      const dx = npc.lastSeenPos.x - npc.x;
      const dz = npc.lastSeenPos.z - npc.z;
      const dist = Math.hypot(dx, dz);
      const b = def.patrolBounds ?? { minX: -45, maxX: 46, minZ: -20, maxZ: 28 };
      const tx = Math.max(b.minX, Math.min(b.maxX, npc.lastSeenPos.x));
      const tz = Math.max(b.minZ, Math.min(b.maxZ, npc.lastSeenPos.z));
      const tdx = tx - npc.x;
      const tdz = tz - npc.z;
      const tDist = Math.hypot(tdx, tdz);

      if (tDist > 0.65 && dist > 1.1) {
        const step = Math.min(tDist, NPC_APPROACH_SPEED * dt);
        const moved = moveWithCollision(
          world,
          npc.x,
          0,
          npc.z,
          (tdx / tDist) * step,
          (tdz / tDist) * step,
          HUMAN_RADIUS,
          HUMAN_HEIGHT,
          doorsClosed,
          true
        );
        const deltaMoved = Math.hypot(moved.x - npc.x, moved.z - npc.z);
        npc.distanceWalked += deltaMoved;
        npc.x = moved.x;
        npc.z = moved.z;
        npc.facing = rotateToward(npc.facing, Math.atan2(tdx, tdz), 6.0 * dt);
        npc.headAngle = 0;
        if (deltaMoved < 0.005 && !sight.canSee) {
          npc.approachTimer -= dt * 1.8;
        }
      } else {
        npc.facing = rotateToward(npc.facing, Math.atan2(dx, dz), 4.0 * dt);
        npc.headAngle = Math.sin(npc.approachTimer * 2.8) * 0.5;
        if (!sight.canSee) npc.approachTimer -= dt * 1.2;
      }
    }
    if (npc.approachTimer <= 0 && !sight.canSee) {
      npc.mode = 'RETURN';
      npc.suspicion = Math.min(npc.suspicion, 0.2);
    }
  } else if (npc.mode === 'RETURN') {
    const wp = def.route[npc.waypointIndex % Math.max(1, def.route.length)];
    if (!wp) {
      npc.mode = 'ROUTINE';
    } else {
      const dx = wp.x - npc.x;
      const dz = wp.z - npc.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.35) {
        npc.mode = 'ROUTINE';
        npc.pauseTimer = wp.pauseSeconds;
      } else {
        const step = Math.min(dist, NPC_ROUTINE_SPEED * dt);
        const moved = moveWithCollision(
          world,
          npc.x,
          0,
          npc.z,
          (dx / dist) * step,
          (dz / dist) * step,
          HUMAN_RADIUS,
          HUMAN_HEIGHT,
          doorsClosed,
          true
        );
        npc.distanceWalked += Math.hypot(moved.x - npc.x, moved.z - npc.z);
        npc.x = moved.x;
        npc.z = moved.z;
        npc.facing = rotateToward(npc.facing, Math.atan2(dx, dz), 4.5 * dt);
        npc.headAngle = rotateToward(npc.headAngle, 0, 4.0 * dt);
      }
    }
  }

  return (
    (prevMode === 'ROUTINE' || prevMode === 'RETURN') &&
    (npc.mode === 'ALERT' || npc.mode === 'APPROACH')
  );
}

/**
 * Steps generalised NPCs (Police, Town Citizens, Role Staff, Kind Neighbour, Yard Dog) deterministically.
 */
export function stepExtraNpcs(
  world: WorldDef,
  npcs: NpcState[],
  cat: CatState,
  doorsClosed: Record<string, boolean>,
  simTime: number,
  day: number,
  dt: number,
  weatherPhase: WeatherPhase = 'dry'
): { newlyAlerted: boolean } {
  const defs = world.npcs ?? [];
  let newlyAlerted = false;

  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i];
    const def = defs[i];
    if (!def) continue;
    npc.active = day >= (def.minDay ?? 1);
    if (!npc.active) continue;

    // Scheduled neighbour feeding
    if (def.kind === 'neighbour' && def.feedAtSec !== undefined && !npc.hasFedToday && simTime >= def.feedAtSec) {
      npc.hasFedToday = true;
    }

    // Yard dog short-range scent/hearing check + chase within yard envelope
    if (def.kind === 'dog') {
      const prevMode = npc.mode;
      const dist = Math.hypot(cat.x - npc.x, cat.z - npc.z);
      const radius = def.scentRadius ?? 3.8;
      // Cat is safe if perched high (y >= 0.4) or inside a building; beyond close scent (1.8m), require open yard sight
      const openYard =
        dist <= 1.8 ||
        hasClearLineOfSight(world, { x: npc.x, z: npc.z }, { x: cat.x, z: cat.z }, doorsClosed, cat.y);
      const inRange = dist <= radius && cat.y < 0.4 && cat.insideBuildings.length === 0 && openYard;
      if (inRange) {
        const gain = (cat.sneaking ? 0.45 : 1.0) * (1.2 - 0.5 * (dist / radius));
        npc.suspicion = Math.min(1, npc.suspicion + gain * dt);
        npc.facing = rotateToward(npc.facing, Math.atan2(cat.x - npc.x, cat.z - npc.z), 6.0 * dt);
        if (npc.suspicion >= 0.85) npc.mode = 'APPROACH';
        else if (npc.suspicion >= 0.35 && (npc.mode === 'ROUTINE' || npc.mode === 'RETURN')) {
          npc.mode = 'ALERT';
        }
      } else {
        npc.suspicion = Math.max(0, npc.suspicion - 0.5 * dt);
        if (npc.suspicion < 0.15) {
          npc.mode = npc.mode === 'APPROACH' ? 'RETURN' : 'ROUTINE';
        }
      }
      if ((prevMode === 'ROUTINE' || prevMode === 'RETURN') && (npc.mode === 'ALERT' || npc.mode === 'APPROACH')) {
        newlyAlerted = true;
      }

      if (npc.mode === 'APPROACH') {
        let minYardX = def.spawn.x;
        let maxYardX = def.spawn.x;
        let minYardZ = def.spawn.z;
        let maxYardZ = def.spawn.z;
        for (const wp of def.route) {
          if (wp.x < minYardX) minYardX = wp.x;
          if (wp.x > maxYardX) maxYardX = wp.x;
          if (wp.z < minYardZ) minYardZ = wp.z;
          if (wp.z > maxYardZ) maxYardZ = wp.z;
        }
        const targetX = Math.max(minYardX - 2.5, Math.min(maxYardX + 2.5, cat.x));
        const targetZ = Math.max(minYardZ - 1.2, Math.min(maxYardZ + 1.0, cat.z));
        const tdx = targetX - npc.x;
        const tdz = targetZ - npc.z;
        const tDist = Math.hypot(tdx, tdz);
        if (tDist > 0.75) {
          const step = Math.min(tDist, DOG_APPROACH_SPEED * dt);
          const moved = moveWithCollision(
            world,
            npc.x,
            0,
            npc.z,
            (tdx / tDist) * step,
            (tdz / tDist) * step,
            DOG_RADIUS,
            DOG_HEIGHT,
            doorsClosed,
            true
          );
          npc.distanceWalked += Math.hypot(moved.x - npc.x, moved.z - npc.z);
          npc.x = moved.x;
          npc.z = moved.z;
          npc.facing = rotateToward(npc.facing, Math.atan2(tdx, tdz), 6.5 * dt);
        }
        continue;
      }

      if ((npc.mode === 'ROUTINE' || npc.mode === 'RETURN') && def.route.length > 0) {
        const wp = def.route[npc.waypointIndex % def.route.length];
        const dx = wp.x - npc.x;
        const dz = wp.z - npc.z;
        const wpDist = Math.hypot(dx, dz);
        if (wpDist <= 0.16) {
          if (npc.mode === 'RETURN') {
            npc.mode = 'ROUTINE';
            npc.pauseTimer = wp.pauseSeconds;
          } else {
            if (wp.lookAngle !== undefined) {
              npc.facing = rotateToward(npc.facing, wp.lookAngle, 3.5 * dt);
            }
            npc.pauseTimer -= dt;
            if (npc.pauseTimer <= 0) {
              npc.waypointIndex = (npc.waypointIndex + 1) % def.route.length;
              npc.pauseTimer = def.route[npc.waypointIndex].pauseSeconds;
            }
          }
        } else {
          const step = Math.min(wpDist, DOG_ROUTINE_SPEED * dt);
          const moved = moveWithCollision(
            world,
            npc.x,
            0,
            npc.z,
            (dx / wpDist) * step,
            (dz / wpDist) * step,
            DOG_RADIUS,
            DOG_HEIGHT,
            doorsClosed,
            true
          );
          npc.distanceWalked += Math.hypot(moved.x - npc.x, moved.z - npc.z);
          npc.x = moved.x;
          npc.z = moved.z;
          npc.facing = rotateToward(npc.facing, Math.atan2(dx, dz), 4.5 * dt);
        }
      }
      continue;
    }

    // Vision-cone patrol human (Police)
    if (def.hasVisionCone) {
      if (stepVisionPatrolNpc(world, npc, def, cat, doorsClosed, dt)) {
        newlyAlerted = true;
      }
      continue;
    }

    // Standard ambient citizen / role staff / neighbour
    stepHumanWaypointRoutine(world, npc, def, doorsClosed, weatherPhase, dt);
  }

  return { newlyAlerted };
}
