import type {
  InputSnapshot,
  SimulationState,
  WorldDef,
} from '../world/types';
import { FIRST_BLOCK } from '../world/firstBlock';
import {
  refreshCatShelter,
  selectBestJumpLink,
  selectInteraction,
  startCatJump,
  stepCatMovement,
} from './cat';
import { createInitialNpcStates, stepExtraNpcs, stepShopkeeper } from './npc';
import {
  computeCatExposure,
  deriveStealthState,
  evaluateCatHiddenState,
} from './stealth';
import {
  consumeFoodPortion,
  isFoodAvailable,
  stepSurvival,
  SURVIVAL_CONFIG,
} from './survival';
import { evaluateWeather } from './weather';

export const FIXED_DT = 1 / 60;

function syncInitialPerception(world: WorldDef, state: SimulationState): void {
  refreshCatShelter(world, state.cat);
  state.cat.exposure = computeCatExposure(world, state.cat, state.simTime, state.weatherPhase);
  const initHidden = evaluateCatHiddenState(
    world,
    state.cat,
    state.shopkeeper,
    state.doorsClosed
  );
  state.cat.hidden = initHidden.hidden;
  state.cat.hiddenReason = initHidden.reason;
  state.cat.stealthState = deriveStealthState(state.cat, state.shopkeeper, state.npcs);
  state.interaction = selectInteraction(
    world,
    state.cat,
    state.needs,
    state.shopkeeper,
    state.doorsClosed,
    state.day,
    state.simTime
  );
}

export function createInitialSimulationState(
  world: WorldDef = FIRST_BLOCK,
  previouslyDiscovered: string[] = []
): SimulationState {
  const spawn = world.catSpawn;
  const state: SimulationState = {
    day: 1,
    simTime: 0,
    weatherPhase: 'dry',
    rainIntensity: 0,
    windIntensity: 0.12,
    lampsActive: false,
    doorsClosed: {
      'store-service-door': false,
    },
    cat: {
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vz: 0,
      facing: spawn.facing,
      sneaking: false,
      sniffing: false,
      resting: false,
      restingBedId: null,
      pose: 'idle',
      distanceWalked: 0,
      lastValidPos: { x: spawn.x, y: spawn.y, z: spawn.z },
      jump: {
        active: false,
        linkId: '',
        from: { x: spawn.x, y: spawn.y, z: spawn.z },
        to: { x: spawn.x, y: spawn.y, z: spawn.z },
        peakY: 0,
        elapsed: 0,
        duration: 0.34,
      },
      exposure: 0.3,
      hidden: false,
      hiddenReason: 'none',
      stealthState: 'exposed',
      shelterStatus: 'exposed',
      insideBuildings: [],
    },
    needs: {
      hunger: SURVIVAL_CONFIG.initialHunger,
      warmth: SURVIVAL_CONFIG.initialWarmth,
      wetness: SURVIVAL_CONFIG.initialWetness,
      ateCount: 0,
      foodConsumedIds: [],
    },
    shopkeeper: {
      x: world.shopkeeper.spawn.x,
      z: world.shopkeeper.spawn.z,
      facing: world.shopkeeper.facing,
      headAngle: 0,
      mode: 'ROUTINE',
      suspicion: 0,
      waypointIndex: 0,
      pauseTimer: 0.5,
      lastSeenPos: null,
      approachTimer: 0,
      carryingBox: false,
      hasLineOfSight: false,
      distanceWalked: 0,
    },
    npcs: createInitialNpcStates(world, 1),
    interaction: null,
    outcome: 'active',
    completedBedId: null,
    discoveredLandmarks: [...new Set(previouslyDiscovered)],
    onboarding: {
      learnedSneak: false,
      learnedSniff: false,
      learnedRest: false,
      activeHint: null,
    },
    statusMessage: null,
    statusTimer: 0,
    events: {
      eatCount: 0,
      jumpCount: 0,
      landCount: 0,
      alertCount: 0,
      doorCloseCount: 0,
      restToggleCount: 0,
    },
  };

  syncInitialPerception(world, state);
  return state;
}

/**
 * Computes the single concise top-center objective label based on live state.
 */
export function getGoalBannerText(state: SimulationState): string {
  if (state.statusMessage && state.statusTimer > 0) {
    return state.statusMessage;
  }
  if (state.weatherPhase === 'clearing') {
    if (state.needs.ateCount < 1) {
      return 'Find food';
    }
    return state.cat.resting ? 'Resting safely' : 'Find a dry bed to finish';
  }
  if (state.weatherPhase === 'storm') {
    if (state.cat.resting) {
      return state.needs.ateCount >= 1
        ? 'Rest through the storm'
        : 'Warming up · Find food after rain';
    }
    return 'Find shelter';
  }
  if (state.weatherPhase === 'warning') {
    return state.needs.ateCount < 1 ? 'Find food before the storm' : 'Find shelter';
  }
  return state.needs.ateCount < 1 ? 'Find food' : 'Explore or find a dry bed';
}

function updateOnboardingHints(world: WorldDef, state: SimulationState): void {
  const ob = state.onboarding;
  if (state.cat.sneaking) ob.learnedSneak = true;
  if (state.cat.sniffing) ob.learnedSniff = true;
  if (state.cat.resting) ob.learnedRest = true;

  // Brief contextual onboarding prompts per Build Plan §7
  if (!ob.learnedRest && state.interaction?.kind === 'rest') {
    ob.activeHint = 'Press E or tap Rest to curl up and warm in a dry bed.';
    return;
  }

  if (!ob.learnedSneak) {
    const distToStore = Math.hypot(state.cat.x - -1.5, state.cat.z - 2.5);
    if (distToStore < 7.5) {
      ob.activeHint = 'Hold Shift (or Sneak) to stay low in shadow near the store.';
      return;
    }
  }

  if (!ob.learnedSniff && state.needs.ateCount === 0) {
    for (const food of world.foods) {
      if (!isFoodAvailable(food, state.day, state.simTime, state.needs.foodConsumedIds)) continue;
      const d = Math.hypot(state.cat.x - food.x, state.cat.z - food.z);
      if (d < 10.0) {
        ob.activeHint = 'Hold Q (or Sniff) to follow food scents through the alley.';
        return;
      }
    }
  }

  ob.activeHint = null;
}

function updateDiscoveries(world: WorldDef, state: SimulationState): string[] {
  const newlyFound: string[] = [];
  for (const lm of world.landmarks) {
    if (state.discoveredLandmarks.includes(lm.id)) continue;
    const d = Math.hypot(state.cat.x - lm.x, state.cat.z - lm.z);
    if (d <= lm.discoverRadius) {
      state.discoveredLandmarks.push(lm.id);
      newlyFound.push(lm.id);
    }
  }
  return newlyFound;
}

export interface StepResult {
  newlyDiscovered: string[];
}

/**
 * Advances the entire First Rain simulation by one deterministic fixed step `dt`.
 * Follows Build Plan §3 tick order:
 * 1. World time, weather & schedules (lamps, closing stockroom door)
 * 2. Move cat & resolve collisions
 * 3. Update shelter/exposure & resolve interactions (immediately refreshing shelter on rest!)
 * 4. Update NPCs (shopkeeper sight, suspicion, movement)
 * 5. Advance needs & check win/loss outcomes
 */
export function stepSimulation(
  state: SimulationState,
  input: InputSnapshot,
  dt: number = FIXED_DT,
  world: WorldDef = FIRST_BLOCK
): StepResult {
  if (state.outcome !== 'active') {
    return { newlyDiscovered: [] };
  }

  // 1. Advance world time & schedules
  state.simTime += dt;
  const weather = evaluateWeather(state.simTime);
  const prevDoorClosed = Boolean(state.doorsClosed['store-service-door']);
  state.weatherPhase = weather.phase;
  state.rainIntensity = weather.rainIntensity;
  state.windIntensity = weather.windIntensity;
  state.lampsActive = weather.lampsActive;
  state.doorsClosed['store-service-door'] = weather.serviceDoorClosed;

  if (!prevDoorClosed && weather.serviceDoorClosed) {
    state.events.doorCloseCount += 1;
    state.statusMessage = 'Store service door closed';
    state.statusTimer = 3.2;
  }

  if (state.statusTimer > 0) {
    state.statusTimer = Math.max(0, state.statusTimer - dt);
    if (state.statusTimer === 0) {
      state.statusMessage = null;
    }
  }

  // 2. Move cat & resolve collision
  const moveRes = stepCatMovement(
    world,
    state.cat,
    state.needs,
    input,
    state.doorsClosed,
    dt
  );
  if (moveRes.landed) {
    state.events.landCount += 1;
  }

  // 3. Update exposure, hidden stealth state & resolve interactions
  state.cat.exposure = computeCatExposure(
    world,
    state.cat,
    state.simTime,
    state.weatherPhase
  );
  const applyHidden = () => {
    const h = evaluateCatHiddenState(world, state.cat, state.shopkeeper, state.doorsClosed);
    state.cat.hidden = h.hidden;
    state.cat.hiddenReason = h.reason;
  };
  applyHidden();

  // Select current best interaction BEFORE executing pressed edges (same selection for label & action)
  state.interaction = selectInteraction(
    world,
    state.cat,
    state.needs,
    state.shopkeeper,
    state.doorsClosed,
    state.day,
    state.simTime
  );

  let actionExecuted = false;

  if (input.interactPressed && state.interaction) {
    const act = state.interaction;
    if (act.kind === 'eat') {
      if (act.blockedReason) {
        state.statusMessage = act.blockedReason;
        state.statusTimer = 2.0;
      } else {
        const food = world.foods.find((f) => f.id === act.targetId);
        if (food && consumeFoodPortion(state.needs, food.id, food.restoreAmount)) {
          state.events.eatCount += 1;
          state.statusMessage = `Ate ${food.name}`;
          state.statusTimer = 2.4;
          actionExecuted = true;
        }
      }
    } else if (act.kind === 'rest') {
      if (state.cat.resting) {
        state.cat.resting = false;
        state.cat.restingBedId = null;
      } else {
        state.cat.resting = true;
        state.cat.restingBedId = act.targetId;
        state.cat.pose = 'rest';
      }
      state.events.restToggleCount += 1;
      // Re-evaluate shelter & hidden state immediately when a rest interaction succeeds (Build Plan §3)
      refreshCatShelter(world, state.cat);
      applyHidden();
      actionExecuted = true;
    } else if (act.kind === 'jump') {
      const link = world.jumpLinks.find((j) => j.id === act.targetId);
      if (link) {
        startCatJump(state.cat, link);
        state.events.jumpCount += 1;
        state.cat.hidden = false;
        state.cat.hiddenReason = 'none';
        actionExecuted = true;
      }
    }
  } else if (input.jumpPressed && !state.cat.jump.active) {
    // Dedicated Space jump shortcut when a legal perch is reachable
    const jumpLink = selectBestJumpLink(world, state.cat, state.doorsClosed);
    if (jumpLink) {
      startCatJump(state.cat, jumpLink);
      state.events.jumpCount += 1;
      state.cat.hidden = false;
      state.cat.hiddenReason = 'none';
      actionExecuted = true;
    }
  }

  // Refresh interaction label only when an action changed state
  if (actionExecuted) {
    state.interaction = selectInteraction(
      world,
      state.cat,
      state.needs,
      state.shopkeeper,
      state.doorsClosed,
      state.day,
      state.simTime
    );
  }

  // 4. Update shopkeeper NPC (respecting cat.hidden!) + generalised Day 2+ NPCs
  const npcRes = stepShopkeeper(
    world,
    state.shopkeeper,
    state.cat,
    state.doorsClosed,
    dt
  );
  const extraNpcRes = stepExtraNpcs(
    world,
    state.npcs,
    state.cat,
    state.doorsClosed,
    state.simTime,
    state.day,
    dt,
    state.weatherPhase
  );
  if (npcRes.newlyAlerted || extraNpcRes.newlyAlerted) {
    state.events.alertCount += 1;
  }

  // Finalize unified stealth state after NPC awareness update
  state.cat.stealthState = deriveStealthState(state.cat, state.shopkeeper, state.npcs);

  // 5. Advance survival needs & check outcomes
  const survRes = stepSurvival(state.needs, state.cat, state.weatherPhase, dt);
  state.outcome = survRes.outcome;
  state.completedBedId = survRes.completedBedId;

  // 6. Discoveries & onboarding hints
  const newlyDiscovered = updateDiscoveries(world, state);
  updateOnboardingHints(world, state);

  return { newlyDiscovered };
}

/**
 * Advances a survived run into the next day without reloading (T8):
 * increments day, resets the storm clock & doors, restocks food exactly once,
 * preserves discovered landmarks, and activates Day 2+ beds, foods, and NPCs.
 */
export function advanceToNextDay(
  state: SimulationState,
  world: WorldDef = FIRST_BLOCK
): void {
  state.day += 1;
  state.simTime = 0;
  state.weatherPhase = 'dry';
  state.rainIntensity = 0;
  state.windIntensity = 0.12;
  state.lampsActive = false;
  state.doorsClosed['store-service-door'] = false;

  // Restock all food sources once for the new day
  state.needs.foodConsumedIds = [];
  state.needs.ateCount = 0;

  // Wake cat up in place so exploration continues seamlessly
  state.cat.vx = 0;
  state.cat.vz = 0;
  state.cat.sneaking = false;
  state.cat.sniffing = false;
  state.cat.resting = false;
  state.cat.restingBedId = null;
  state.cat.pose = 'idle';
  state.outcome = 'active';
  state.completedBedId = null;

  // Reset shopkeeper & extra NPCs for the new day
  state.shopkeeper.x = world.shopkeeper.spawn.x;
  state.shopkeeper.z = world.shopkeeper.spawn.z;
  state.shopkeeper.facing = world.shopkeeper.facing;
  state.shopkeeper.headAngle = 0;
  state.shopkeeper.mode = 'ROUTINE';
  state.shopkeeper.suspicion = 0;
  state.shopkeeper.waypointIndex = 0;
  state.shopkeeper.pauseTimer = 0.5;
  state.shopkeeper.lastSeenPos = null;
  state.shopkeeper.approachTimer = 0;
  state.shopkeeper.carryingBox = false;
  state.shopkeeper.hasLineOfSight = false;
  state.shopkeeper.distanceWalked = 0;
  state.npcs = createInitialNpcStates(world, state.day);

  state.statusMessage = `Day ${state.day} · New food & routes unlocked`;
  state.statusTimer = 3.5;

  syncInitialPerception(world, state);
}
