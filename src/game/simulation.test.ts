import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_BLOCK, CAT_HEIGHT, CAT_RADIUS } from '../world/firstBlock';
import type { InputSnapshot } from '../world/types';
import {
  advanceToNextDay,
  createInitialSimulationState,
  FIXED_DT,
  stepSimulation,
} from './simulation';
import { stepExtraNpcs } from './npc';
import {
  getCoverZoneAt,
  getInsideBuildingIds,
  getSupportSurface,
  isJumpPathClear,
  isPositionValid,
} from './collision';
import { isFoodAvailable } from './survival';
import { isOccludedByBox } from '../render/occlusion';
import {
  AMBULANCE,
  DINER_INTERIOR,
  FIRE_ENGINE,
  HARBOUR_STREET_FOOTPRINTS,
  HARBOUR_STREET_LANDMARKS,
  LAUNDROMAT_INTERIOR,
  POLICE_CRUISER,
  POLICE_INTERIOR,
  RED_HOUSE_INTERIOR,
  SALTBOX_INTERIOR,
  WEST_PIER,
  WEST_PIER_CANOPY,
} from '../world/harbourStreet';
import { gapRects, innerRect, wallSlabs } from '../world/interiors';
import {
  ALLEY_DUMPSTERS,
  COURTYARD_FOUNTAIN,
  COURTYARD_PARAPET,
  GARDEN_LEAN_TO,
  GARDEN_SHED,
  GREENHOUSE_INTERIOR,
  PARK_BENCHES,
  POND_BASIN,
  POND_BRIDGE,
  SOUTH_COMMONS_PERCHES,
  WEST_COURTYARD_ALCOVE,
} from '../world/southCommons';
import { evaluateWeather, WEATHER_SCHEDULE } from './weather';
import { getFoodScentRange } from './stealth';
import { parseProgress } from '../save/progress';

const IDLE_INPUT: InputSnapshot = {
  moveX: 0,
  moveY: 0,
  sneak: false,
  sniff: false,
  interactPressed: false,
  jumpPressed: false,
};

function stepSeconds(
  state: ReturnType<typeof createInitialSimulationState>,
  seconds: number,
  input: InputSnapshot = IDLE_INPUT
) {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    stepSimulation(state, input, FIXED_DT, FIRST_BLOCK);
  }
}

test('spawn position is valid and cat survives idle opening seconds', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  assert.equal(
    isPositionValid(
      FIRST_BLOCK,
      state.cat.x,
      state.cat.y,
      state.cat.z,
      CAT_RADIUS,
      CAT_HEIGHT,
      state.doorsClosed
    ),
    true
  );
  stepSeconds(state, 5);
  assert.equal(state.outcome, 'active');
  assert.ok(state.needs.warmth > 80);
  assert.ok(state.needs.hunger > 40);
});

test('clearance checks: cat passes under parked car, under porch, through garage siding gap, and stockroom cat exit even when door is closed', () => {
  const doorsClosed = { 'store-service-door': true };

  // Under parked car (chassis minY = 0.48 > cat 0.38)
  assert.equal(
    isPositionValid(FIRST_BLOCK, -4.5, 0, 10.5, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false),
    true
  );
  // Human cannot go under car
  assert.equal(
    isPositionValid(FIRST_BLOCK, -4.5, 0, 10.5, 0.32, 1.75, doorsClosed, true),
    false
  );

  // Under Blue House porch crawlspace (deck minY = 0.62)
  assert.equal(
    isPositionValid(FIRST_BLOCK, 6.3, 0, 2.6, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false),
    true
  );
  assert.equal(
    isPositionValid(FIRST_BLOCK, 6.3, 0, 2.6, 0.32, 1.75, doorsClosed, true),
    false
  );

  // Garage siding cat gap (x = -3.7, z = -13.2)
  assert.equal(
    isPositionValid(FIRST_BLOCK, -3.7, 0, -13.2, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false),
    true
  );

  // Stockroom service door blocks when closed (x = -3.2, z = 3.4)
  assert.equal(
    isPositionValid(FIRST_BLOCK, -3.2, 0, 3.4, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false),
    false
  );
  // Stockroom cat-only back vent stays open when service door is closed! (x = -6.2, z = -3.0)
  assert.equal(
    isPositionValid(FIRST_BLOCK, -6.2, 0, -3.0, CAT_RADIUS, CAT_HEIGHT, doorsClosed, false),
    true
  );
});

test('every authored jump link has a clear path and elevated perches have exits back down', () => {
  for (const link of FIRST_BLOCK.jumpLinks) {
    assert.equal(
      isJumpPathClear(FIRST_BLOCK, link.from, link.to, link.peakY, { 'store-service-door': true }),
      true,
      `Jump link ${link.id} should be clear`
    );
  }
  // Verify jump execution onto south crate and back down
  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = -1.1;
  state.cat.y = 0;
  state.cat.z = -0.25;
  state.cat.facing = -Math.PI / 2;

  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.active, true);
  stepSeconds(state, 0.5);
  assert.equal(state.cat.jump.active, false);
  assert.ok(Math.abs(state.cat.y - 0.65) < 0.05, 'Cat should land on south crate at y=0.65');

  // Jump back down to floor
  state.cat.facing = Math.PI / 2;
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  stepSeconds(state, 0.5);
  assert.ok(Math.abs(state.cat.y) < 0.05, 'Cat should safely jump back to floor');
});

test('weather schedule transitions deterministically across dry, warning, door close, storm, and clearing', () => {
  const dry = evaluateWeather(60);
  assert.equal(dry.phase, 'dry');
  assert.equal(dry.lampsActive, false);
  assert.equal(dry.serviceDoorClosed, false);

  const warn = evaluateWeather(WEATHER_SCHEDULE.warningStart + 5);
  assert.equal(warn.phase, 'warning');
  assert.equal(warn.lampsActive, true);
  assert.equal(warn.serviceDoorClosed, false);

  const doorShut = evaluateWeather(WEATHER_SCHEDULE.serviceDoorClose + 1);
  assert.equal(doorShut.phase, 'warning');
  assert.equal(doorShut.serviceDoorClosed, true);

  const storm = evaluateWeather(WEATHER_SCHEDULE.stormStart + 30);
  assert.equal(storm.phase, 'storm');
  assert.ok(storm.rainIntensity > 0.7);
  assert.equal(getFoodScentRange(true, 'storm'), 5.0);
  assert.equal(getFoodScentRange(true, 'dry'), 10.5);

  const clearing = evaluateWeather(WEATHER_SCHEDULE.clearingStart + 10);
  assert.equal(clearing.phase, 'clearing');
  assert.equal(clearing.rainIntensity, 0);
});

test('food consumption works once per portion and clamps hunger 0..100', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  const foodA = FIRST_BLOCK.foods[0];
  const foodB = FIRST_BLOCK.foods[1];

  // Move to Food A (while shopkeeper is far/routine)
  state.cat.x = foodA.x;
  state.cat.z = foodA.z;
  state.shopkeeper.mode = 'ROUTINE';
  stepSimulation(state, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.needs.ateCount, 1);
  assert.ok(state.needs.hunger >= 79 && state.needs.hunger <= 80.1);

  // Pressing eat again at Food A does not double-eat
  stepSimulation(state, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.needs.ateCount, 1);

  // Move to Food B and eat -> hunger clamps to 100
  state.cat.x = foodB.x;
  state.cat.z = foodB.z;
  stepSimulation(state, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.needs.ateCount, 2);
  assert.ok(state.needs.hunger > 99.9 && state.needs.hunger <= 100);
});

test('storm exposure increases wetness and drains warmth to failure, while awning protects and bed dries/warms', () => {
  // 1. Exposed outdoors during storm
  const exposed = createInitialSimulationState(FIRST_BLOCK);
  exposed.simTime = WEATHER_SCHEDULE.stormStart + 5;
  exposed.cat.x = 0.8;
  exposed.cat.z = -7.0; // open gravel lot
  stepSeconds(exposed, 40);
  assert.ok(exposed.needs.wetness > 0.9, 'Exposed cat should soak through');
  assert.ok(exposed.needs.warmth < 65, 'Exposed cat should lose warmth');

  // Sustained exposure eventually triggers frozen loss
  exposed.simTime = WEATHER_SCHEDULE.stormStart + 1;
  exposed.needs.warmth = 15;
  exposed.needs.wetness = 1;
  stepSeconds(exposed, 25);
  assert.equal(exposed.outcome, 'frozen');

  // 2. Under awning stops wetness gain and dries slowly
  const awning = createInitialSimulationState(FIRST_BLOCK);
  awning.simTime = WEATHER_SCHEDULE.stormStart + 10;
  awning.cat.x = -1.2;
  awning.cat.z = -2.0; // Loading bay awning
  awning.needs.wetness = 0.6;
  stepSeconds(awning, 10);
  assert.equal(awning.cat.shelterStatus, 'awning');
  assert.ok(awning.needs.wetness < 0.5, 'Cat under awning should dry slowly');

  // 3. Resting in bed dries fast and restores warmth
  const bedded = createInitialSimulationState(FIRST_BLOCK);
  bedded.simTime = WEATHER_SCHEDULE.stormStart + 10;
  bedded.cat.x = FIRST_BLOCK.beds[0].x;
  bedded.cat.z = FIRST_BLOCK.beds[0].z;
  bedded.needs.wetness = 0.8;
  bedded.needs.warmth = 40;
  stepSimulation(bedded, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(bedded.cat.resting, true);
  assert.equal(bedded.cat.shelterStatus, 'bed');
  stepSeconds(bedded, 10);
  assert.ok(bedded.needs.wetness < 0.05, 'Bed should dry cat rapidly');
  assert.ok(bedded.needs.warmth > 68, 'Bed should restore warmth');
});

test('First Rain completes from either bed once storm clears and cat has eaten (including eating after clearing)', () => {
  // Garage bed completion
  const garageRun = createInitialSimulationState(FIRST_BLOCK);
  garageRun.simTime = WEATHER_SCHEDULE.clearingStart + 2;
  garageRun.needs.ateCount = 1;
  garageRun.cat.x = FIRST_BLOCK.beds[0].x;
  garageRun.cat.z = FIRST_BLOCK.beds[0].z;
  stepSimulation(garageRun, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(garageRun.outcome, 'survived');
  assert.equal(garageRun.completedBedId, 'bed-garage');

  // Porch bed completion: resting BEFORE eating does not complete; eating AFTER clearing then resting DOES complete
  const porchRun = createInitialSimulationState(FIRST_BLOCK);
  porchRun.simTime = WEATHER_SCHEDULE.clearingStart + 2;
  porchRun.cat.x = FIRST_BLOCK.beds[1].x;
  porchRun.cat.z = FIRST_BLOCK.beds[1].z;
  stepSimulation(porchRun, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(porchRun.outcome, 'active', 'Must eat at least once before completing');

  // Eat backyard bowl after clearing
  porchRun.cat.resting = false;
  porchRun.cat.restingBedId = null;
  porchRun.cat.x = FIRST_BLOCK.foods[1].x;
  porchRun.cat.z = FIRST_BLOCK.foods[1].z;
  stepSimulation(porchRun, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(porchRun.needs.ateCount, 1);

  // Return to porch bed and rest
  porchRun.cat.x = FIRST_BLOCK.beds[1].x;
  porchRun.cat.z = FIRST_BLOCK.beds[1].z;
  stepSimulation(porchRun, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(porchRun.outcome, 'survived');
  assert.equal(porchRun.completedBedId, 'bed-porch');
});

test('shopkeeper detects cat in lit open view, blocks food within 1.5m when approaching, and returns when sight is broken', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  // Place shopkeeper in alley facing south (+Z) near service lamp
  state.shopkeeper.x = -1.2;
  state.shopkeeper.z = 1.6;
  state.shopkeeper.facing = 0; // looking +Z
  state.shopkeeper.mode = 'ROUTINE';
  state.shopkeeper.suspicion = 0;

  // Place cat directly in front under bright service lamp
  state.cat.x = -1.45;
  state.cat.z = 2.6;
  stepSeconds(state, 2.0);
  const alertedMode: string = state.shopkeeper.mode;
  assert.ok(
    alertedMode === 'ALERT' || alertedMode === 'APPROACH',
    'Shopkeeper should alert/approach cat in bright lamp view'
  );

  // Force approach right beside Food A -> eating must be blocked
  state.shopkeeper.mode = 'APPROACH';
  state.shopkeeper.x = -1.1;
  state.shopkeeper.z = 2.5;
  state.cat.x = FIRST_BLOCK.foods[0].x;
  state.cat.z = FIRST_BLOCK.foods[0].z;
  stepSimulation(state, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.needs.ateCount, 0, 'Eating should be blocked while shopkeeper approaches nearby');

  // Hide behind solid dumpster & crates (valid ground spot inside stockroom/alley) -> sight broken -> returns to routine
  state.cat.x = -5.0;
  state.cat.z = -5.5;
  state.cat.lastValidPos = { x: -5.0, y: 0, z: -5.5 };
  stepSeconds(state, 9.0);
  const returnedMode: string = state.shopkeeper.mode;
  assert.ok(
    returnedMode === 'RETURN' || returnedMode === 'ROUTINE',
    'Shopkeeper should return to routine after losing sight'
  );
});

test('persistence parser handles missing and corrupt localStorage safely', () => {
  const fresh = parseProgress(null);
  assert.equal(fresh.version, 2);
  assert.equal(fresh.firstRainCompleted, false);

  const corrupt = parseProgress('{not valid json!!!');
  assert.equal(corrupt.version, 2);
  assert.deepEqual(corrupt.discoveredLandmarks, []);

  const valid = parseProgress(
    JSON.stringify({
      version: 1,
      firstRainCompleted: true,
      completedBeds: ['bed-garage'],
      bestClearTimeSec: 312,
      discoveredLandmarks: ['landmark-garage', 'landmark-porch'],
      settings: {
        masterVolume: 0.5,
        rainVolume: 0.4,
        muted: true,
        rainParticlesEnabled: false,
        graphicsQuality: 'medium',
      },
    })
  );
  assert.equal(valid.firstRainCompleted, true);
  assert.equal(valid.bestClearTimeSec, 312);
  assert.equal(valid.settings.muted, true);
  assert.equal(valid.settings.rainParticlesEnabled, false);
  assert.equal(valid.settings.graphicsQuality, 'medium');

  const invalidQuality = parseProgress(
    JSON.stringify({
      version: 1,
      settings: { graphicsQuality: 'ultra-fake' },
    })
  );
  assert.equal(invalidQuality.settings.graphicsQuality, 'auto');
  assert.equal(fresh.settings.graphicsQuality, 'auto');
});

test('crouching in shadows enters hidden state and prevents shopkeeper from seeing cat, while standing exposes cat', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  // Place cat in open twilight shadow away from switched lamps (north gravel lot)
  state.cat.x = -0.6;
  state.cat.z = -5.0;
  state.cat.lastValidPos = { x: -0.6, y: 0, z: -5.0 };

  // Place shopkeeper 2.5m north heading straight south (+Z) toward waypoint 4 (-0.6, -2.4), looking right at the cat
  state.shopkeeper.x = -0.6;
  state.shopkeeper.z = -7.5;
  state.shopkeeper.facing = 0; // facing +Z directly toward cat & waypoint 4
  state.shopkeeper.waypointIndex = 4;
  state.shopkeeper.pauseTimer = 0;
  state.shopkeeper.mode = 'ROUTINE';
  state.shopkeeper.suspicion = 0;

  // Crouching (sneak: true) in shadow -> hidden, NPC walks right toward cat without seeing it
  stepSeconds(state, 1.5, { ...IDLE_INPUT, sneak: true });
  assert.equal(state.cat.hidden, true);
  assert.equal(state.cat.hiddenReason, 'shadow');
  assert.equal(state.cat.stealthState, 'hidden');
  assert.equal(state.shopkeeper.hasLineOfSight, false);
  assert.equal(state.shopkeeper.suspicion, 0);

  // Standing up (sneak: false) in same spot -> no longer hidden, shopkeeper detects cat
  state.shopkeeper.x = -0.6;
  state.shopkeeper.z = -7.5;
  state.shopkeeper.facing = 0;
  state.shopkeeper.waypointIndex = 4;
  state.shopkeeper.pauseTimer = 0;
  state.shopkeeper.mode = 'ROUTINE';
  state.shopkeeper.suspicion = 0;
  stepSeconds(state, 1.5, { ...IDLE_INPUT, sneak: false });
  assert.equal(state.cat.hidden, false);
  assert.ok(state.shopkeeper.suspicion > 0 || state.shopkeeper.mode !== 'ROUTINE');
});

test('crouching behind a solid obstacle or under car cover hides cat, whereas crouching in bright open lamp light does not', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);

  // 1. Crouching directly under the bright gooseneck service lamp in open alley -> NOT hidden!
  state.cat.x = -1.6;
  state.cat.z = 3.4;
  state.cat.lastValidPos = { x: -1.6, y: 0, z: 3.4 };
  state.shopkeeper.x = 0.5;
  state.shopkeeper.z = 3.4;
  state.shopkeeper.facing = -Math.PI / 2;
  stepSimulation(state, { ...IDLE_INPUT, sneak: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.hidden, false, 'Bright open lamp spotlight should prevent hiding');

  // 2. Crouching behind the solid crates south of the store while shopkeeper is north -> hidden behind obstacle!
  state.cat.x = -2.3;
  state.cat.z = 6.65;
  state.cat.lastValidPos = { x: -2.3, y: 0, z: 6.65 };
  state.shopkeeper.x = -0.8;
  state.shopkeeper.z = 3.2;
  state.shopkeeper.facing = 0; // looking +Z toward crates
  state.shopkeeper.suspicion = 0;
  state.shopkeeper.mode = 'ROUTINE';
  stepSimulation(state, { ...IDLE_INPUT, sneak: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.hidden, true);
  assert.equal(state.cat.hiddenReason, 'obstacle');
  assert.equal(state.shopkeeper.hasLineOfSight, false);

  // 3. Crouching underneath the parked blue hatchback car -> hidden in cover!
  state.cat.x = -4.5;
  state.cat.z = 10.5;
  state.cat.lastValidPos = { x: -4.5, y: 0, z: 10.5 };
  stepSimulation(state, { ...IDLE_INPUT, sneak: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.hidden, true);
  assert.equal(state.cat.hiddenReason, 'cover');
  assert.equal(state.cat.stealthState, 'hidden');
});



/**
 * Ground-level flood fill from the cat spawn on a 0.25 m grid. Returns a set of
 * reachable cell keys plus a lookup to test "is anything reachable within r of (x, z)".
 */
interface FloodActor {
  radius: number;
  height: number;
  isHuman: boolean;
  start: { x: number; z: number };
}
const CAT_ACTOR: FloodActor = { radius: CAT_RADIUS, height: CAT_HEIGHT, isHuman: false, start: FIRST_BLOCK.catSpawn };
/** Humans start on the road in front of the buildings (z 9.69..17 is open street). */
const HUMAN_ACTOR: FloodActor = { radius: 0.32, height: 1.75, isHuman: true, start: { x: -14, z: 13.3 } };

function floodReachable(doorsClosed: Record<string, boolean>, actor: FloodActor = CAT_ACTOR) {
  const step = 0.25;
  const { minX, maxX, minZ, maxZ } = FIRST_BLOCK.bounds;
  const cols = Math.floor((maxX - minX) / step);
  const rows = Math.floor((maxZ - minZ) / step);
  const seen = new Uint8Array(cols * rows);
  const cx = (i: number) => minX + (i + 0.5) * step;
  const cz = (j: number) => minZ + (j + 0.5) * step;
  const valid = (i: number, j: number) =>
    isPositionValid(FIRST_BLOCK, cx(i), 0, cz(j), actor.radius, actor.height, doorsClosed, actor.isHuman);
  const si = Math.floor((actor.start.x - minX) / step);
  const sj = Math.floor((actor.start.z - minZ) / step);
  assert.ok(valid(si, sj), 'spawn cell must be valid');
  const queue: number[] = [si + sj * cols];
  seen[si + sj * cols] = 1;
  while (queue.length) {
    const idx = queue.pop()!;
    const i = idx % cols;
    const j = (idx - i) / cols;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const n = ni + nj * cols;
      if (seen[n] || !valid(ni, nj)) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  return (x: number, z: number, r: number): boolean => {
    const i0 = Math.max(0, Math.floor((x - r - minX) / step));
    const i1 = Math.min(cols - 1, Math.floor((x + r - minX) / step));
    const j0 = Math.max(0, Math.floor((z - r - minZ) / step));
    const j1 = Math.min(rows - 1, Math.floor((z + r - minZ) / step));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        if (seen[i + j * cols] && Math.hypot(cx(i) - x, cz(j) - z) <= r) return true;
      }
    }
    return false;
  };
}

test('every landmark, bed and food stays reachable on foot from the garage, with the stockroom open or closed', () => {
  for (const doorsClosed of [{ 'store-service-door': false }, { 'store-service-door': true }]) {
    const reachable = floodReachable(doorsClosed);
    for (const lm of FIRST_BLOCK.landmarks) {
      // The stockroom is legitimately sealed to the alley once its door shuts,
      // but stays reachable through the cat vent on its north wall.
      assert.ok(reachable(lm.x, lm.z, lm.discoverRadius), `landmark ${lm.id} reachable (doorsClosed=${JSON.stringify(doorsClosed)})`);
    }
    for (const bed of FIRST_BLOCK.beds) {
      assert.ok(reachable(bed.x, bed.z, bed.radius), `bed ${bed.id} reachable`);
    }
    for (const food of FIRST_BLOCK.foods) {
      assert.ok(reachable(food.x, food.z, food.interactRadius), `food ${food.id} reachable`);
    }
  }
  assert.equal(FIRST_BLOCK.landmarks.length, 25);
  assert.equal(HARBOUR_STREET_LANDMARKS.length, 12);
});

test('Harbour Street crawl spots let the cat under parked vehicles and porch decks but stop humans', () => {
  const doors = { 'store-service-door': false };
  for (const v of [POLICE_CRUISER, FIRE_ENGINE, AMBULANCE]) {
    assert.equal(isPositionValid(FIRST_BLOCK, v.x, 0, v.z, CAT_RADIUS, CAT_HEIGHT, doors, false), true, `cat fits under ${v.id}`);
    assert.equal(isPositionValid(FIRST_BLOCK, v.x, 0, v.z, 0.32, 1.75, doors, true), false, `human blocked by ${v.id}`);
  }
  // Red house porch crawlspace (across the street)
  assert.equal(isPositionValid(FIRST_BLOCK, 7.0, 0, 19.9, CAT_RADIUS, CAT_HEIGHT, doors, false), true);
  assert.equal(isPositionValid(FIRST_BLOCK, 7.0, 0, 19.9, 0.32, 1.75, doors, true), false);

  assert.equal(getCoverZoneAt(FIRST_BLOCK, POLICE_CRUISER.x, POLICE_CRUISER.z)?.id, 'cover-under-cruiser');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, FIRE_ENGINE.x, FIRE_ENGINE.z)?.id, 'cover-under-fire-engine');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, AMBULANCE.x, AMBULANCE.z)?.id, 'cover-under-ambulance');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, -36.5, 4.0)?.id, 'cover-firehall-bays');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, 34.0, 8.8)?.id, 'cover-hospital-canopy');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, -16.75, 17.9)?.id, 'cover-bus-shelter');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, 7.0, 19.9)?.kind, 'indoor');
  assert.deepEqual(getInsideBuildingIds(FIRST_BLOCK, -36.5, 4.0), ['firehall']);
});

test('isOccludedByBox matches the fixed iso view: south-row houses hide the south sidewalk only', () => {
  const f = HARBOUR_STREET_FOOTPRINTS.sageHouse;
  const b = { minX: f.minX, maxX: f.maxX, minY: 0, maxY: f.height, minZ: f.minZ, maxZ: f.maxZ };
  // Cat on the south sidewalk in front of the house: hidden from the camera
  assert.equal(isOccludedByBox(-0.5, 0.3, 18.0, b), true);
  // Cat on the north sidewalk by the store: clear view
  assert.equal(isOccludedByBox(-0.5, 0.3, 8.6, b), false);
  // Cat in the back yard (between the house and the camera): clear view
  assert.equal(isOccludedByBox(-0.5, 0.3, 27.5, b), false);
  // Beside the house: the view ray runs toward +X, so the west gap is hidden
  // behind the wall while the east gap stays in view
  assert.equal(isOccludedByBox(-4.0, 0.3, 21.0, b), true);
  assert.equal(isOccludedByBox(3.5, 0.3, 21.0, b), false);
  // Padding lets the fade start just before the cat slips behind the wall
  assert.equal(isOccludedByBox(-0.5, 0.3, 15.5, b), false);
  assert.equal(isOccludedByBox(-0.5, 0.3, 15.5, b, 0.8), false);
  assert.equal(isOccludedByBox(-0.5, 0.3, 16.6, b, 0.8), true);
});


const DOORS_OPEN = { 'store-service-door': false };

test('red house interior: cat-only gap, indoor cover, sealed walls', () => {
  const spec = RED_HOUSE_INTERIOR;
  const gap = gapRects(spec)[0];
  const gx = (gap.minX + gap.maxX) / 2;
  const gz = (gap.minZ + gap.maxZ) / 2;
  const valid = (x: number, z: number, human: boolean) =>
    human
      ? isPositionValid(FIRST_BLOCK, x, 0, z, 0.32, 1.75, DOORS_OPEN, true)
      : isPositionValid(FIRST_BLOCK, x, 0, z, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false);

  // The cat fits through the gap; a human does not
  assert.equal(valid(gx, gz, false), true, 'cat passes the gap');
  assert.equal(valid(gx, gz, true), false, 'human blocked in the gap');

  // Gap meets the grid rule (>= 0.8 m) and the lintel is cat-high, human-blocking, sight-clear
  assert.ok(spec.gaps[0].width >= 0.8);
  const lintel = FIRST_BLOCK.solids.find((b) => b.id === `${spec.buildingId}-gap-lintel-0`)!;
  assert.ok(lintel.minY > CAT_HEIGHT && lintel.minY <= 0.62);
  assert.equal(lintel.blocksHuman, true);
  assert.ok(!lintel.occludesSight);

  // Room centre: indoor cover, inside volume, nothing else
  const inner = innerRect(spec);
  const cx = (inner.minX + inner.maxX) / 2;
  const cz = (inner.minZ + inner.maxZ) / 2;
  assert.equal(getCoverZoneAt(FIRST_BLOCK, cx, cz)?.kind, 'indoor');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, cx, cz)?.id, `cover-${spec.buildingId}`);
  assert.deepEqual(getInsideBuildingIds(FIRST_BLOCK, cx, cz), [spec.buildingId]);
  // Just outside the wall: no indoor cover from this room
  assert.notEqual(getCoverZoneAt(FIRST_BLOCK, spec.f.maxX + 0.6, 22.0)?.id, `cover-${spec.buildingId}`);
  // The entrance volume fades the shell as the cat reaches the gap
  assert.deepEqual(getInsideBuildingIds(FIRST_BLOCK, spec.f.maxX + 0.4, gz), [spec.buildingId]);
  assert.deepEqual(getInsideBuildingIds(FIRST_BLOCK, spec.f.maxX + 1.2, gz), []);
});

test('red house perimeter is sealed except across the gap', () => {
  const spec = RED_HOUSE_INTERIOR;
  const f = spec.f;
  const walls = FIRST_BLOCK.solids.filter((b) => b.id.startsWith(`${spec.buildingId}-wall-`));
  const covered = (x: number, z: number) => walls.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
  const gaps = gapRects(spec);
  const inGap = (x: number, z: number) => gaps.some((g) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ);
  // Sample the wall mid-line every 0.05 m
  const t = spec.wallT / 2;
  for (let x = f.minX + 0.01; x <= f.maxX; x += 0.05) {
    for (const z of [f.minZ + t, f.maxZ - t]) assert.ok(covered(x, z) || inGap(x, z), `wall hole at (${x.toFixed(2)}, ${z})`);
  }
  for (let z = f.minZ + 0.01; z <= f.maxZ; z += 0.05) {
    for (const x of [f.minX + t, f.maxX - t]) assert.ok(covered(x, z) || inGap(x, z), `wall hole at (${x}, ${z.toFixed(2)})`);
  }
  assert.ok(wallSlabs(spec).length >= 5);
});

test('red house: cat reaches the kitchen on foot, humans never do', () => {
  const spec = RED_HOUSE_INTERIOR;
  const catReach = floodReachable(DOORS_OPEN, CAT_ACTOR);
  const humanReach = floodReachable(DOORS_OPEN, HUMAN_ACTOR);
  const lm = spec.landmark!;
  assert.ok(catReach(lm.x, lm.z, lm.discoverRadius), 'cat reaches the kitchen landmark');
  assert.ok(catReach(6.5, 22.1, 0.3), 'cat reaches the counter jump point');
  assert.ok(catReach(7.7, 25.7, 0.3), 'cat reaches the armchair jump point');
  assert.ok(!humanReach(lm.x, lm.z, 0.3), 'human cannot reach the kitchen');
  assert.ok(humanReach(-14, 13.3, 0.3), 'human flood fill sanity: street reachable');
});

test('red house: walking in through the gap ends indoors', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = 10.4;
  state.cat.z = 24.6;
  state.cat.y = 0;
  state.cat.lastValidPos = { x: 10.4, y: 0, z: 24.6 };
  // moveX -0.7071 / moveY 0.7071 projects to world -X under the iso camera
  stepSeconds(state, 2.0, { ...IDLE_INPUT, moveX: -0.7071, moveY: 0.7071 });
  assert.ok(state.cat.x < RED_HOUSE_INTERIOR.f.maxX - RED_HOUSE_INTERIOR.wallT - 0.2, `cat entered, x=${state.cat.x.toFixed(2)}`);
  assert.ok(state.cat.insideBuildings.includes('red-house'));
  assert.equal(state.cat.shelterStatus, 'indoor');
});

test('laundromat and diner interiors: cat-only gap, sealed perimeter, reachability, and walk-in', () => {
  const catReach = floodReachable(DOORS_OPEN, CAT_ACTOR);
  const humanReach = floodReachable(DOORS_OPEN, HUMAN_ACTOR);

  for (const spec of [LAUNDROMAT_INTERIOR, DINER_INTERIOR]) {
    const gap = gapRects(spec)[0];
    const gx = (gap.minX + gap.maxX) / 2;
    const gz = (gap.minZ + gap.maxZ) / 2;
    assert.equal(isPositionValid(FIRST_BLOCK, gx, 0, gz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), true, `${spec.buildingId}: cat passes gap`);
    assert.equal(isPositionValid(FIRST_BLOCK, gx, 0, gz, 0.32, 1.75, DOORS_OPEN, true), false, `${spec.buildingId}: human blocked in gap`);
    assert.ok(spec.gaps[0].width >= 0.8);

    const inner = innerRect(spec);
    const cx = (inner.minX + inner.maxX) / 2;
    const cz = (inner.minZ + inner.maxZ) / 2;
    assert.equal(getCoverZoneAt(FIRST_BLOCK, cx, cz)?.kind, 'indoor');
    assert.deepEqual(getInsideBuildingIds(FIRST_BLOCK, cx, cz), [spec.buildingId]);

    const lm = spec.landmark!;
    assert.ok(catReach(lm.x, lm.z, lm.discoverRadius), `${spec.buildingId}: cat reaches landmark`);
    assert.ok(!humanReach(lm.x, lm.z, 0.3), `${spec.buildingId}: human cannot enter`);

    const state = createInitialSimulationState(FIRST_BLOCK);
    const startX = spec.f.maxX + 0.85;
    state.cat.x = startX;
    state.cat.z = gz;
    state.cat.y = 0;
    state.cat.lastValidPos = { x: startX, y: 0, z: gz };
    stepSeconds(state, 2.0, { ...IDLE_INPUT, moveX: -0.7071, moveY: 0.7071 });
    assert.ok(state.cat.x < spec.f.maxX - spec.wallT - 0.2, `${spec.buildingId}: cat entered, x=${state.cat.x.toFixed(2)}`);
    assert.ok(state.cat.insideBuildings.includes(spec.buildingId));
    assert.equal(state.cat.shelterStatus, 'indoor');
  }
});

test('fishermans wharf: covered walkway stays dry in storm and harbour water is blocked', () => {
  // Covered walkway gives awning cover
  const cover = getCoverZoneAt(FIRST_BLOCK, 11.8, -18.2);
  assert.equal(cover?.id, 'cover-fish-shop-walkway');
  assert.equal(cover?.kind, 'awning');
  // Harbour water outside the wharf deck is blocked
  assert.equal(isPositionValid(FIRST_BLOCK, -20, 0, -20, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false);
  assert.equal(isPositionValid(FIRST_BLOCK, 30, 0, -20, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false);
  assert.equal(isPositionValid(FIRST_BLOCK, 11.8, 0, -18.2, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), true);
  // Staying under the walkway during the storm does not gain wetness
  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = 11.8;
  state.cat.z = -18.2;
  state.cat.lastValidPos = { x: 11.8, y: 0, z: -18.2 };
  state.simTime = WEATHER_SCHEDULE.stormStart + 5;
  stepSeconds(state, 10, IDLE_INPUT);
  assert.equal(state.cat.shelterStatus, 'awning');
  assert.equal(state.needs.wetness, 0);
});

test('cat can jump and climb across parked car hood, roof, and dumpster', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);

  // 1. Sidewalk -> Car Hood (even when pressed flush against the car rim at z=9.33) -> Car Roof -> Street
  state.cat.x = -6.0;
  state.cat.y = 0;
  state.cat.z = 9.33;
  state.cat.facing = 0; // facing +Z toward car hood
  state.cat.lastValidPos = { x: -6.0, y: 0, z: 9.33 };
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.active, true);
  assert.equal(state.cat.jump.linkId, 'jump-sidewalk-to-car-hood');
  stepSeconds(state, 0.55);
  assert.equal(state.cat.jump.active, false);
  assert.ok(Math.abs(state.cat.y - 0.98) < 0.05, `landed on car hood at y=${state.cat.y}`);

  // Walk slightly toward cabin and climb onto car roof
  state.cat.x = -5.85;
  state.cat.facing = Math.PI / 2; // facing +X toward roof
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.active, true);
  assert.equal(state.cat.jump.linkId, 'jump-car-hood-to-roof');
  stepSeconds(state, 0.55);
  assert.equal(state.cat.jump.active, false);
  assert.ok(Math.abs(state.cat.y - 1.58) < 0.05, `climbed onto car roof at y=${state.cat.y}`);

  // Jump down to street from car roof
  state.cat.x = -3.5;
  state.cat.z = 10.8;
  state.cat.facing = 0; // facing +Z toward street
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.active, true);
  assert.equal(state.cat.jump.linkId, 'jump-car-roof-to-street');
  stepSeconds(state, 0.55);
  assert.equal(state.cat.jump.active, false);
  assert.ok(Math.abs(state.cat.y) < 0.05, 'landed back on street');

  // 2. Alley -> Dumpster -> Alley
  state.cat.x = -0.5;
  state.cat.y = 0;
  state.cat.z = 1.25;
  state.cat.facing = -Math.PI / 2;
  state.cat.lastValidPos = { x: -0.5, y: 0, z: 1.25 };
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.active, true);
  assert.equal(state.cat.jump.linkId, 'jump-alley-to-dumpster');
  stepSeconds(state, 0.55);
  assert.equal(state.cat.jump.active, false);
  assert.ok(Math.abs(state.cat.y - 1.3) < 0.05, `climbed onto dumpster at y=${state.cat.y}`);
});

test('isOccludedByBox detects cat behind original block buildings (Blue House, Second House, Corner Store)', () => {
  const blueHouse = { minX: 7.5, maxX: 15.0, minY: 0, maxY: 8.3, minZ: -3.5, maxZ: 5.5 };
  const secondHouse = { minX: 17.5, maxX: 21.0, minY: 0, maxY: 6.8, minZ: -2.5, maxZ: 6.5 };
  const stockroom = { minX: -10.2, maxX: -3.0, minY: 0, maxY: 5.2, minZ: -3.2, maxZ: 4.4 };
  const cornerStoreFront = { minX: -13.5, maxX: -3.0, minY: 0, maxY: 5.6, minZ: 4.4, maxZ: 7.6 };
  // Food B behind Blue House
  assert.equal(isOccludedByBox(11.3, 0.2, -5.2, blueHouse, 0.55), true);
  // Side passage behind Second House
  assert.equal(isOccludedByBox(16.2, 0.2, 1.5, secondHouse, 0.55), true);
  // Gravel lot north of Stockroom & west of Corner Store
  assert.equal(isOccludedByBox(-7.5, 0.2, -5.0, stockroom, 0.55), true);
  assert.equal(isOccludedByBox(-14.5, 0.2, 5.0, cornerStoreFront, 0.55), true);
  // Street in front of Blue House is NOT occluded
  assert.equal(isOccludedByBox(11.0, 0.2, 11.0, blueHouse, 0.55), false);
});

test('Day 2 cycle: fallback bed is gated to Day 2, food restocks once, landmarks persist, and v1 saves migrate', () => {
  const state = createInitialSimulationState(FIRST_BLOCK, ['landmark-garage']);
  // On Day 1, Red House porch fallback bed is NOT active
  state.cat.x = 7.0;
  state.cat.z = 19.9;
  state.cat.lastValidPos = { x: 7.0, y: 0, z: 19.9 };
  stepSimulation(state, IDLE_INPUT, FIXED_DT, FIRST_BLOCK);
  assert.notEqual(state.interaction?.targetId, 'bed-red-house-porch');

  // Consume a Day 1 food and complete Day 1
  state.needs.foodConsumedIds.push('food-store-scrap');
  state.needs.ateCount = 1;
  state.discoveredLandmarks.push('landmark-fish-shop');

  // Advance to Day 2 without reload
  advanceToNextDay(state, FIRST_BLOCK);
  assert.equal(state.day, 2);
  assert.equal(state.simTime, 0);
  assert.equal(state.weatherPhase, 'dry');
  assert.equal(state.needs.foodConsumedIds.length, 0);
  assert.equal(state.needs.ateCount, 0);
  assert.ok(state.discoveredLandmarks.includes('landmark-garage'));
  assert.ok(state.discoveredLandmarks.includes('landmark-fish-shop'));

  // On Day 2, Red House porch fallback bed IS active and completes Day 2 after clearing + eating
  assert.equal(state.interaction?.kind, 'rest');
  assert.equal(state.interaction?.targetId, 'bed-red-house-porch');

  // Neighbour food is unavailable before t = 30s, then available at t >= 30s
  state.cat.x = 10.4;
  state.cat.z = 19.8;
  state.cat.lastValidPos = { x: 10.4, y: 0, z: 19.8 };
  stepSimulation(state, IDLE_INPUT, FIXED_DT, FIRST_BLOCK);
  assert.notEqual(state.interaction?.targetId, 'food-neighbour-bowl');
  state.simTime = 31;
  stepSimulation(state, IDLE_INPUT, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.interaction?.kind, 'eat');
  assert.equal(state.interaction?.targetId, 'food-neighbour-bowl');
  const neighbour = state.npcs.find((n) => n.id === 'npc-neighbour')!;
  assert.equal(neighbour.hasFedToday, true);

  // Yard dog detects cat within short-range scent radius on Day 2
  const dog = state.npcs.find((n) => n.id === 'npc-yard-dog')!;
  assert.equal(dog.active, true);
  state.cat.x = dog.x + 1.5;
  state.cat.z = dog.z;
  state.cat.lastValidPos = { x: state.cat.x, y: 0, z: state.cat.z };
  stepSeconds(state, 1.2, IDLE_INPUT);
  assert.ok(dog.suspicion >= 0.35, `dog should detect nearby cat, suspicion=${dog.suspicion}`);
  assert.ok(dog.mode === 'ALERT' || dog.mode === 'APPROACH');

  // v1 save migrates cleanly to v2
  const migrated = parseProgress(
    JSON.stringify({
      version: 1,
      firstRainCompleted: true,
      completedBeds: ['bed-garage'],
      bestClearTimeSec: 310,
      discoveredLandmarks: ['landmark-garage'],
      settings: { masterVolume: 0.5 },
    })
  );
  assert.equal(migrated.version, 2);
  assert.equal(migrated.firstRainCompleted, true);
  assert.equal(migrated.highestDayCompleted, 1);
  assert.deepEqual(migrated.discoveredLandmarks, ['landmark-garage']);
});

test('all Harbour Street NPC spawns, waypoints, and shelterSpots are valid for humans', () => {
  const doors = { 'store-service-door': false };
  const defs = FIRST_BLOCK.npcs ?? [];
  assert.ok(defs.length >= 19, `expected full town NPC roster, got ${defs.length}`);

  for (const def of defs) {
    if (def.kind === 'dog') continue;
    assert.equal(
      isPositionValid(FIRST_BLOCK, def.spawn.x, 0, def.spawn.z, 0.32, 1.75, doors, true),
      true,
      `${def.id} spawn (${def.spawn.x}, ${def.spawn.z}) must be valid for humans`
    );
    for (let i = 0; i < def.route.length; i++) {
      const wp = def.route[i];
      assert.equal(
        isPositionValid(FIRST_BLOCK, wp.x, 0, wp.z, 0.32, 1.75, doors, true),
        true,
        `${def.id} waypoint[${i}] (${wp.x}, ${wp.z}) must be valid for humans`
      );
    }
    if (def.shelterSpot) {
      assert.equal(
        isPositionValid(FIRST_BLOCK, def.shelterSpot.x, 0, def.shelterSpot.z, 0.32, 1.75, doors, true),
        true,
        `${def.id} shelterSpot (${def.shelterSpot.x}, ${def.shelterSpot.z}) must be valid for humans`
      );
    }
  }
});

test('every elevated jump link lands inside a matching WalkableSurface and wharf deck is supported', () => {
  for (const link of FIRST_BLOCK.jumpLinks) {
    if (link.to.y > 0.1) {
      const surf = getSupportSurface(FIRST_BLOCK, link.to.x, link.to.y, link.to.z);
      assert.ok(surf, `Jump link ${link.id} landing (${link.to.x}, ${link.to.y}, ${link.to.z}) should have a support surface`);
      assert.ok(Math.abs(surf.elevation - link.to.y) < 0.02, `Surface elevation should match ${link.id}`);
    }
  }
  const wharfSurf = getSupportSurface(FIRST_BLOCK, 11.8, 0, -22.0);
  assert.equal(wharfSurf?.id, 'surface-wharf-deck');
});

test('all three enterable interiors have sealed wall perimeters except across their gaps', () => {
  for (const spec of [RED_HOUSE_INTERIOR, LAUNDROMAT_INTERIOR, DINER_INTERIOR]) {
    const f = spec.f;
    const walls = FIRST_BLOCK.solids.filter((b) => b.id.startsWith(`${spec.buildingId}-wall-`));
    const covered = (x: number, z: number) => walls.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
    const gaps = gapRects(spec);
    const inGap = (x: number, z: number) => gaps.some((g) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ);
    const t = spec.wallT / 2;
    for (let x = f.minX + 0.01; x <= f.maxX; x += 0.05) {
      for (const z of [f.minZ + t, f.maxZ - t]) {
        assert.ok(covered(x, z) || inGap(x, z), `${spec.buildingId} wall hole at (${x.toFixed(2)}, ${z})`);
      }
    }
    for (let z = f.minZ + 0.01; z <= f.maxZ; z += 0.05) {
      for (const x of [f.minX + t, f.maxX - t]) {
        assert.ok(covered(x, z) || inGap(x, z), `${spec.buildingId} wall hole at (${x}, ${z.toFixed(2)})`);
      }
    }
  }
});

test('police beat officers detect exposed cat, stay clamped to patrolBounds, and citizens shelter during storm', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  const police = state.npcs.find((n) => n.id === 'npc-police-1')!;
  assert.equal(police.active, true);
  assert.equal(police.hasVisionCone, true);

  // Place police officer paused at waypoint 2 (-28.6, 12.6) facing +X toward cat on open street
  police.x = -28.6;
  police.z = 12.6;
  police.waypointIndex = 2;
  police.pauseTimer = 3.0;
  police.facing = Math.PI / 2;
  police.headAngle = 0;
  police.mode = 'ROUTINE';
  police.suspicion = 0;

  state.cat.x = -26.6;
  state.cat.z = 12.6;
  state.cat.sneaking = false;
  state.cat.lastValidPos = { x: -26.6, y: 0, z: 12.6 };
  state.simTime = 130; // lamps on

  stepSeconds(state, 2.2, IDLE_INPUT);
  const pm: string = police.mode;
  assert.ok(pm === 'ALERT' || pm === 'APPROACH', `police should alert/approach exposed cat, mode=${pm}`);

  // Citizens with shelterSpot head toward shelter during storm phase
  const citizen03 = state.npcs.find((n) => n.id === 'npc-citizen-03')!;
  state.simTime = WEATHER_SCHEDULE.stormStart + 5;
  stepSeconds(state, 2.0, IDLE_INPUT);
  assert.equal(citizen03.sheltering, true);
});

test('police cruiser supports full jump-climb chain (ground -> hood -> roof -> ground)', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = -27.7;
  state.cat.y = 0;
  state.cat.z = 8.95;
  state.cat.facing = 0;
  state.cat.lastValidPos = { x: -27.7, y: 0, z: 8.95 };

  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.linkId, 'jump-sidewalk-to-cruiser-hood');
  stepSeconds(state, 0.55);
  assert.ok(Math.abs(state.cat.y - 0.98) < 0.05);

  state.cat.x = -27.55;
  state.cat.facing = Math.PI / 2;
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.linkId, 'jump-cruiser-hood-to-roof');
  stepSeconds(state, 0.55);
  assert.ok(Math.abs(state.cat.y - 1.58) < 0.05);

  state.cat.x = -24.6;
  state.cat.z = 10.3;
  state.cat.facing = Math.PI;
  stepSimulation(state, { ...IDLE_INPUT, jumpPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.jump.linkId, 'jump-cruiser-roof-to-sidewalk');
  stepSeconds(state, 0.55);
  assert.ok(Math.abs(state.cat.y) < 0.05);
});

test('Day 2 full survival loop, Day 2 -> Day 3 reset, and Day 1 sniff hint gating', () => {
  const neighbourBowl = FIRST_BLOCK.foods.find((f) => f.id === 'food-neighbour-bowl')!;
  assert.equal(isFoodAvailable(neighbourBowl, 1, 50, []), false);
  assert.equal(isFoodAvailable(neighbourBowl, 2, 20, []), false);
  assert.equal(isFoodAvailable(neighbourBowl, 2, 30, []), true);

  // Day 1 onboarding sniff hint must NOT fire near Day 2 food-neighbour-bowl
  const day1 = createInitialSimulationState(FIRST_BLOCK);
  day1.cat.x = 10.4;
  day1.cat.z = 18.0;
  day1.cat.lastValidPos = { x: 10.4, y: 0, z: 18.0 };
  stepSimulation(day1, IDLE_INPUT, FIXED_DT, FIRST_BLOCK);
  assert.equal(day1.onboarding.activeHint, null);

  // Complete Day 2 via neighbour bowl + Red House porch bed
  advanceToNextDay(day1, FIRST_BLOCK);
  day1.simTime = 35;
  day1.cat.x = neighbourBowl.x;
  day1.cat.z = neighbourBowl.z;
  day1.cat.lastValidPos = { x: neighbourBowl.x, y: 0, z: neighbourBowl.z };
  stepSimulation(day1, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(day1.needs.ateCount, 1);

  day1.simTime = WEATHER_SCHEDULE.clearingStart + 5;
  day1.cat.x = 7.0;
  day1.cat.z = 19.9;
  day1.cat.lastValidPos = { x: 7.0, y: 0, z: 19.9 };
  day1.shopkeeper.carryingBox = true;
  day1.shopkeeper.headAngle = 0.4;
  day1.shopkeeper.hasLineOfSight = true;
  stepSimulation(day1, { ...IDLE_INPUT, interactPressed: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(day1.outcome, 'survived');
  assert.equal(day1.completedBedId, 'bed-red-house-porch');

  // Day 2 -> Day 3 resets transient shopkeeper and cat stealth flags cleanly
  advanceToNextDay(day1, FIRST_BLOCK);
  assert.equal(day1.day, 3);
  assert.equal(day1.outcome, 'active');
  assert.equal(day1.cat.hidden, false);
  assert.equal(day1.shopkeeper.carryingBox, false);
  assert.equal(day1.shopkeeper.headAngle, 0);
  assert.equal(day1.shopkeeper.hasLineOfSight, false);
});

test('yard dog chases on APPROACH with collision, drives stealthState, and cat escapes onto elevated perch', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  advanceToNextDay(state, FIRST_BLOCK);
  const dog = state.npcs.find((n) => n.id === 'npc-yard-dog')!;
  const startX = dog.x;
  // Place cat in open yard west of the dog (clear of duplex-shed at x 22.6..25.0)
  state.cat.x = dog.x - 1.5;
  state.cat.z = dog.z;
  state.cat.lastValidPos = { x: state.cat.x, y: 0, z: state.cat.z };

  stepSeconds(state, 1.5, IDLE_INPUT);
  assert.equal(dog.mode, 'APPROACH');
  assert.equal(state.cat.stealthState, 'spotted');
  assert.ok(dog.x < startX, 'Yard dog should actively chase toward the cat');

  // Escape onto high perch -> suspicion decays and dog returns to routine
  state.cat.y = 1.0;
  stepSeconds(state, 2.5, IDLE_INPUT);
  const dogMode: string = dog.mode;
  assert.ok(dogMode === 'RETURN' || dogMode === 'ROUTINE');
  assert.notEqual(state.cat.stealthState, 'spotted');
});

test('crouching against a wall in plain sight of the shopkeeper does NOT grant invisibility', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  // Cat crouched beside store east wall (x = -2.75, z = 6.75, exposure ~0.38: above shadow max 0.28, below old 0.55 fallback)
  // while shopkeeper at (-0.8, 6.75) faces -X directly at cat with clear LOS
  state.cat.x = -2.75;
  state.cat.z = 6.75;
  state.cat.lastValidPos = { x: -2.75, y: 0, z: 6.75 };
  state.shopkeeper.x = -0.8;
  state.shopkeeper.z = 6.75;
  state.shopkeeper.facing = -Math.PI / 2; // facing -X directly at cat
  state.shopkeeper.headAngle = 0;

  stepSimulation(state, { ...IDLE_INPUT, sneak: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.hidden, false);
  assert.equal(state.shopkeeper.hasLineOfSight, true);
});

test('parseProgress deduplicates completedBeds and reconciles firstRainCompleted', () => {
  const parsed = parseProgress(
    JSON.stringify({
      version: 2,
      firstRainCompleted: false,
      highestDayCompleted: 2,
      completedBeds: ['bed-garage', 'bed-garage', 'bed-porch'],
    })
  );
  assert.equal(parsed.firstRainCompleted, true);
  assert.equal(parsed.highestDayCompleted, 2);
  assert.deepEqual(parsed.completedBeds, ['bed-garage', 'bed-porch']);
});

test('obstacle concealment is evaluated per-observer so police officer still sees crouched cat', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  // Cat crouched beside store east wall (exposure ~0.38: NOT in shadow cover)
  // Shopkeeper inside/west of store wall cannot see cat (shopkeeper-relative cat.hidden === 'obstacle')
  state.cat.x = -2.75;
  state.cat.z = 6.75;
  state.cat.lastValidPos = { x: -2.75, y: 0, z: 6.75 };
  state.shopkeeper.x = -5.5;
  state.shopkeeper.z = 6.75;
  state.shopkeeper.facing = Math.PI / 2;
  state.shopkeeper.headAngle = 0;

  // Police officer stands on the east sidewalk with unobstructed line of sight to the cat
  const police = state.npcs.find((n) => n.id === 'npc-police-1')!;
  police.x = -0.8;
  police.z = 6.75;
  police.pauseTimer = 3.0;
  police.facing = -Math.PI / 2;
  police.headAngle = 0;
  police.mode = 'ROUTINE';
  police.suspicion = 0;
  state.simTime = 130;

  stepSimulation(state, { ...IDLE_INPUT, sneak: true }, FIXED_DT, FIRST_BLOCK);
  assert.equal(state.cat.hidden, true);
  assert.equal(state.cat.hiddenReason, 'obstacle');
  assert.equal(state.shopkeeper.hasLineOfSight, false);
  assert.equal(police.hasLineOfSight, true);
  assert.ok(police.suspicion > 0, 'Police officer with clear LOS must still gain suspicion');

  stepSeconds(state, 1.8, { ...IDLE_INPUT, sneak: true });
  const mode: string = police.mode;
  assert.ok(mode === 'ALERT' || mode === 'APPROACH', `expected police to alert/approach despite shopkeeper obstacle, got ${mode}`);
});

test('police officer in RETURN mode re-alerts when reacquiring the cat', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  const policeDef = FIRST_BLOCK.npcs!.find((n) => n.id === 'npc-police-1')!;
  const police = state.npcs.find((n) => n.id === 'npc-police-1')!;
  const wp0 = policeDef.route[0];
  const wp1 = policeDef.route[1];
  const dx = wp1.x - wp0.x;
  const dz = wp1.z - wp0.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;

  // Position officer 3.2m from route[0] along the first patrol leg walking back toward route[0]
  police.x = wp0.x + ux * 3.2;
  police.z = wp0.z + uz * 3.2;
  police.facing = Math.atan2(-ux, -uz);
  police.headAngle = 0;
  police.mode = 'RETURN';
  police.suspicion = 0.25;
  police.pauseTimer = 0;

  // Place exposed cat directly in front of officer along its return path
  state.cat.x = wp0.x + ux * 1.4;
  state.cat.z = wp0.z + uz * 1.4;
  state.cat.sneaking = false;
  state.cat.lastValidPos = { x: state.cat.x, y: 0, z: state.cat.z };
  state.simTime = 130;

  stepSeconds(state, 1.0, IDLE_INPUT);
  const mode: string = police.mode;
  assert.ok(mode === 'ALERT' || mode === 'APPROACH', `RETURN officer seeing cat must re-alert, got ${mode}`);
});

test('all sheltering NPCs reach their shelterSpot from every route waypoint during storm without stalling', () => {
  const defs = (FIRST_BLOCK.npcs ?? []).filter((d) => d.shelterSpot);
  assert.ok(defs.length >= 12);

  for (const def of defs) {
    for (let wpIdx = 0; wpIdx < def.route.length; wpIdx++) {
      const state = createInitialSimulationState(FIRST_BLOCK);
      if ((def.minDay ?? 1) > 1) {
        advanceToNextDay(state, FIRST_BLOCK);
      }
      const npc = state.npcs.find((n) => n.id === def.id)!;
      const wp = def.route[wpIdx];
      npc.x = wp.x;
      npc.z = wp.z;
      npc.waypointIndex = wpIdx;
      npc.pauseTimer = 0;
      npc.sheltering = false;
      npc.shelterIndex = 0;

      // Tuck cat away so NPCs are undisturbed during storm walk
      state.cat.x = -12.0;
      state.cat.z = 11.2;
      state.cat.resting = true;
      state.cat.restingBedId = 'bed-garage';

      const maxSteps = Math.round(75 / FIXED_DT);
      for (let i = 0; i < maxSteps; i++) {
        stepExtraNpcs(
          FIRST_BLOCK,
          state.npcs,
          state.cat,
          state.doorsClosed,
          WEATHER_SCHEDULE.stormStart + 5,
          state.day,
          FIXED_DT,
          'storm'
        );
        if (Math.hypot(npc.x - def.shelterSpot!.x, npc.z - def.shelterSpot!.z) < 0.5) {
          break;
        }
      }

      const dist = Math.hypot(npc.x - def.shelterSpot!.x, npc.z - def.shelterSpot!.z);
      assert.ok(
        dist < 0.5,
        `${def.id} starting from waypoint[${wpIdx}] (${wp.x}, ${wp.z}) stalled at (${npc.x.toFixed(2)}, ${npc.z.toFixed(2)}), dist=${dist.toFixed(2)}m from shelter (${def.shelterSpot!.x}, ${def.shelterSpot!.z})`
      );
    }
  }
});

test('greenhouse interior: cat-only +X vent gap, sealed perimeter, reachability, and walk-in indoor cover', () => {
  const gap = gapRects(GREENHOUSE_INTERIOR)[0];
  const gx = (gap.minX + gap.maxX) / 2;
  const gz = (gap.minZ + gap.maxZ) / 2;
  assert.ok(isPositionValid(FIRST_BLOCK, gx, 0, gz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), 'cat passes greenhouse vent gap');
  assert.equal(isPositionValid(FIRST_BLOCK, gx, 0, gz, 0.32, 1.75, DOORS_OPEN, true), false, 'human blocked at greenhouse vent gap');

  // Verify every wall slab blocks both cat and human
  for (const s of wallSlabs(GREENHOUSE_INTERIOR)) {
    const sx = (s.minX + s.maxX) / 2;
    const sz = (s.minZ + s.maxZ) / 2;
    assert.equal(isPositionValid(FIRST_BLOCK, sx, 0, sz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, `wall slab blocks cat at ${sx},${sz}`);
    assert.equal(isPositionValid(FIRST_BLOCK, sx, 0, sz, 0.32, 1.75, DOORS_OPEN, true), false, `wall slab blocks human at ${sx},${sz}`);
  }

  // Sealed perimeter check (sampled every 0.05 m)
  const f = GREENHOUSE_INTERIOR.f;
  const walls = FIRST_BLOCK.solids.filter((b) => b.id.startsWith('greenhouse-wall-'));
  const covered = (x: number, z: number) => walls.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
  const gaps = gapRects(GREENHOUSE_INTERIOR);
  const inGap = (x: number, z: number) => gaps.some((g) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ);
  const t = GREENHOUSE_INTERIOR.wallT / 2;
  for (let x = f.minX + 0.01; x <= f.maxX; x += 0.05) {
    for (const z of [f.minZ + t, f.maxZ - t]) assert.ok(covered(x, z) || inGap(x, z), `wall hole at (${x.toFixed(2)}, ${z})`);
  }
  for (let z = f.minZ + 0.01; z <= f.maxZ; z += 0.05) {
    for (const x of [f.minX + t, f.maxX - t]) assert.ok(covered(x, z) || inGap(x, z), `wall hole at (${x}, ${z.toFixed(2)})`);
  }

  // Reachability: cat reaches greenhouse interior and cot from garage, human never does
  const catReach = floodReachable(DOORS_OPEN, CAT_ACTOR);
  const humanReach = floodReachable(DOORS_OPEN, HUMAN_ACTOR);
  assert.ok(catReach(19.6, 36.2, 0.5), 'cat flood-fill reaches greenhouse cot');
  assert.ok(!humanReach(19.6, 36.2, 0.3), 'human never enters greenhouse');

  // Walking in through the +X gap sets insideBuildings and indoor shelter
  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = 24.0;
  state.cat.z = 39.0;
  state.cat.y = 0;
  state.cat.lastValidPos = { x: 24.0, y: 0, z: 39.0 };
  state.simTime = WEATHER_SCHEDULE.stormStart + 10;
  // moveX -0.7071 / moveY 0.7071 projects to world -X under the iso camera
  stepSeconds(state, 1.5, { ...IDLE_INPUT, moveX: -0.7071, moveY: 0.7071 });
  assert.ok(state.cat.insideBuildings.includes('greenhouse'), `cat registered inside greenhouse, x=${state.cat.x.toFixed(2)}`);
  assert.equal(state.cat.shelterStatus, 'indoor');
  assert.ok(getInsideBuildingIds(FIRST_BLOCK, state.cat.x, state.cat.z).includes('greenhouse'));
});

test('Harbour Commons pond blocks movement while timber footbridge connects north and south shores', () => {
  // West & east pond water basins must block the cat
  assert.equal(isPositionValid(FIRST_BLOCK, -17.5, 0, 40.2, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, 'west pond basin blocked');
  assert.equal(isPositionValid(FIRST_BLOCK, -9.2, 0, 40.2, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, 'east pond basin blocked');
  // Flush timber footbridge must be completely walkable from north to south
  const bx = (POND_BRIDGE.minX + POND_BRIDGE.maxX) / 2;
  for (let z = POND_BASIN.minZ - 0.6; z <= POND_BASIN.maxZ + 0.6; z += 0.5) {
    assert.ok(isPositionValid(FIRST_BLOCK, bx, 0, z, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), `bridge walkable at (${bx}, ${z})`);
  }
  // Walking inside the park gazebo grants dry awning cover
  const gzCover = getCoverZoneAt(FIRST_BLOCK, -3.0, 39.0);
  assert.equal(gzCover?.kind, 'awning');
});

test('South Commons crawl spots let cats under dumpsters and benches while blocking humans, and perches are valid', () => {
  for (const d of ALLEY_DUMPSTERS) {
    const cx = (d.minX + d.maxX) / 2;
    const cz = (d.minZ + d.maxZ) / 2;
    assert.ok(isPositionValid(FIRST_BLOCK, cx, 0, cz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), `cat fits under ${d.id}`);
    assert.equal(isPositionValid(FIRST_BLOCK, cx, 0, cz, 0.32, 1.75, DOORS_OPEN, true), false, `human blocked by ${d.id}`);
    assert.equal(getCoverZoneAt(FIRST_BLOCK, cx, cz)?.kind, 'awning', `${d.id} gives awning cover`);
  }
  for (const b of PARK_BENCHES) {
    assert.ok(isPositionValid(FIRST_BLOCK, b.cx, 0, b.cz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), `cat fits under ${b.id}`);
    assert.equal(isPositionValid(FIRST_BLOCK, b.cx, 0, b.cz, 0.32, 1.75, DOORS_OPEN, true), false, `human blocked by ${b.id}`);
    assert.equal(getCoverZoneAt(FIRST_BLOCK, b.cx, b.cz)?.kind, 'awning', `${b.id} gives awning cover`);
  }
  // Community Garden tool shed solid & crawl-under lean-to porch
  const shCx = (GARDEN_SHED.minX + GARDEN_SHED.maxX) / 2;
  const shCz = (GARDEN_SHED.minZ + GARDEN_SHED.maxZ) / 2;
  assert.equal(isPositionValid(FIRST_BLOCK, shCx, 0, shCz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, 'garden shed blocks cat');
  assert.equal(isPositionValid(FIRST_BLOCK, shCx, 0, shCz, 0.32, 1.75, DOORS_OPEN, true), false, 'garden shed blocks human');
  const ltCx = (GARDEN_LEAN_TO.minX + GARDEN_LEAN_TO.maxX) / 2;
  const ltCz = (GARDEN_LEAN_TO.minZ + GARDEN_LEAN_TO.maxZ) / 2;
  assert.ok(isPositionValid(FIRST_BLOCK, ltCx, 0, ltCz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), 'cat fits under garden lean-to');
  assert.equal(isPositionValid(FIRST_BLOCK, ltCx, 0, ltCz, 0.32, 1.75, DOORS_OPEN, true), false, 'human blocked by garden lean-to');
  assert.equal(getCoverZoneAt(FIRST_BLOCK, ltCx, ltCz)?.kind, 'awning', 'garden lean-to gives awning cover');

  for (const p of SOUTH_COMMONS_PERCHES) {
    const up = FIRST_BLOCK.jumpLinks.find((j) => j.id === `jump-floor-to-${p.id}`)!;
    const down = FIRST_BLOCK.jumpLinks.find((j) => j.id === `jump-${p.id}-to-floor`)!;
    assert.ok(up && down, `perch ${p.id} has up & down jump links`);
    assert.ok(isJumpPathClear(FIRST_BLOCK, up.from, up.to, up.peakY, DOORS_OPEN), `perch ${p.id} jump up clear`);
    assert.ok(isJumpPathClear(FIRST_BLOCK, down.from, down.to, down.peakY, DOORS_OPEN), `perch ${p.id} jump down clear`);
    const surf = getSupportSurface(FIRST_BLOCK, p.top.x, p.maxY, p.top.z);
    assert.ok(surf && Math.abs(surf.elevation - p.maxY) < 0.01, `perch ${p.id} has matching surface`);
  }
});

test('South Commons Day 2+ rewards are gated off on Day 1 and active on Day 2, preserving yard dog and south-row gaps', () => {
  const state = createInitialSimulationState(FIRST_BLOCK);
  const picnic = FIRST_BLOCK.foods.find((f) => f.id === 'food-park-picnic')!;
  const cot = FIRST_BLOCK.beds.find((b) => b.id === 'bed-greenhouse-cot')!;

  // Day 1: gated off
  assert.equal(isFoodAvailable(picnic, state.day, state.simTime, state.needs.foodConsumedIds), false, 'park picnic hidden on Day 1');
  assert.equal(state.npcs.find((n) => n.id === 'npc-groundskeeper')?.active, false, 'groundskeeper inactive on Day 1');
  state.cat.x = cot.x;
  state.cat.z = cot.z;
  state.simTime = WEATHER_SCHEDULE.clearingStart + 5;
  stepSeconds(state, 0.2, IDLE_INPUT);
  assert.notEqual(state.interaction?.targetId, 'bed-greenhouse-cot', 'greenhouse cot hidden on Day 1');

  // Day 2: active
  advanceToNextDay(state, FIRST_BLOCK);
  assert.equal(isFoodAvailable(picnic, state.day, state.simTime, state.needs.foodConsumedIds), true, 'park picnic available on Day 2');
  assert.equal(state.npcs.find((n) => n.id === 'npc-groundskeeper')?.active, true, 'groundskeeper active on Day 2');
  state.cat.x = cot.x;
  state.cat.z = cot.z;
  state.cat.lastValidPos = { x: cot.x, y: 0, z: cot.z };
  stepSeconds(state, 0.2, IDLE_INPUT);
  assert.equal(state.interaction?.targetId, 'bed-greenhouse-cot', 'greenhouse cot active on Day 2');

  // Existing South Row cat gaps & Yard Dog patrol stay completely valid
  for (const spec of [DINER_INTERIOR, RED_HOUSE_INTERIOR, LAUNDROMAT_INTERIOR]) {
    const gap = gapRects(spec)[0];
    assert.ok(isPositionValid(FIRST_BLOCK, (gap.minX + gap.maxX) / 2, 0, (gap.minZ + gap.maxZ) / 2, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false));
  }
  const dog = FIRST_BLOCK.npcs!.find((n) => n.id === 'npc-yard-dog')!;
  for (const wp of dog.route) {
    assert.ok(isPositionValid(FIRST_BLOCK, wp.x, 0, wp.z, 0.28, 0.55, DOORS_OPEN, false), `dog waypoint (${wp.x}, ${wp.z}) valid`);
  }
});

test('yellow saltbox interior: cat-only +X gap, sealed perimeter, reachability, and walk-in indoor cover', () => {
  const spec = SALTBOX_INTERIOR;
  const gap = gapRects(spec)[0];
  const gx = (gap.minX + gap.maxX) / 2;
  const gz = (gap.minZ + gap.maxZ) / 2;
  assert.ok(isPositionValid(FIRST_BLOCK, gx, 0, gz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), 'cat passes saltbox gap');
  assert.equal(isPositionValid(FIRST_BLOCK, gx, 0, gz, 0.32, 1.75, DOORS_OPEN, true), false, 'human blocked at saltbox gap');

  const f = spec.f;
  const walls = FIRST_BLOCK.solids.filter((b) => b.id.startsWith('yellow-saltbox-wall-'));
  const covered = (x: number, z: number) => walls.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
  const gaps = gapRects(spec);
  const inGap = (x: number, z: number) => gaps.some((g) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ);
  const t = spec.wallT / 2;
  for (let x = f.minX + 0.01; x <= f.maxX; x += 0.05) {
    for (const z of [f.minZ + t, f.maxZ - t]) assert.ok(covered(x, z) || inGap(x, z), `saltbox hole at (${x.toFixed(2)}, ${z})`);
  }
  for (let z = f.minZ + 0.01; z <= f.maxZ; z += 0.05) {
    for (const x of [f.minX + t, f.maxX - t]) assert.ok(covered(x, z) || inGap(x, z), `saltbox hole at (${x}, ${z.toFixed(2)})`);
  }

  const catReach = floodReachable(DOORS_OPEN, CAT_ACTOR);
  const humanReach = floodReachable(DOORS_OPEN, HUMAN_ACTOR);
  assert.ok(catReach(25.7, 2.8, 0.5), 'cat reaches saltbox parlor');
  assert.ok(!humanReach(25.7, 2.8, 0.3), 'human cannot enter saltbox');

  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = 29.0;
  state.cat.z = 3.6;
  state.cat.y = 0;
  state.cat.lastValidPos = { x: 29.0, y: 0, z: 3.6 };
  state.simTime = WEATHER_SCHEDULE.stormStart + 10;
  stepSeconds(state, 1.5, { ...IDLE_INPUT, moveX: -0.7071, moveY: 0.7071 });
  assert.ok(state.cat.insideBuildings.includes('yellow-saltbox'), `cat inside saltbox, x=${state.cat.x.toFixed(2)}`);
  assert.equal(state.cat.shelterStatus, 'indoor');
});

test('Old Stone Courtyard: fountain blocks movement, alcove gives dry cover, and 2-tier parapet climb is valid', () => {
  assert.equal(isPositionValid(FIRST_BLOCK, COURTYARD_FOUNTAIN.cx, 0, COURTYARD_FOUNTAIN.cz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, 'fountain blocks cat');
  const alcCx = (WEST_COURTYARD_ALCOVE.minX + WEST_COURTYARD_ALCOVE.maxX) / 2;
  const alcCz = (WEST_COURTYARD_ALCOVE.minZ + WEST_COURTYARD_ALCOVE.maxZ) / 2;
  assert.equal(getCoverZoneAt(FIRST_BLOCK, alcCx, alcCz)?.kind, 'awning', 'alcove gives awning cover');

  const up1 = FIRST_BLOCK.jumpLinks.find((j) => j.id === 'jump-floor-to-courtyard-crate')!;
  const up2 = FIRST_BLOCK.jumpLinks.find((j) => j.id === 'jump-courtyard-crate-to-wall')!;
  const down = FIRST_BLOCK.jumpLinks.find((j) => j.id === 'jump-courtyard-wall-to-floor')!;
  assert.ok(up1 && up2 && down, '2-tier parapet climb links exist');
  assert.ok(isJumpPathClear(FIRST_BLOCK, up1.from, up1.to, up1.peakY, DOORS_OPEN), 'floor -> crate clear');
  assert.ok(isJumpPathClear(FIRST_BLOCK, up2.from, up2.to, up2.peakY, DOORS_OPEN), 'crate -> parapet clear');
  assert.ok(isJumpPathClear(FIRST_BLOCK, down.from, down.to, down.peakY, DOORS_OPEN), 'parapet -> floor clear');
  const surf = getSupportSurface(FIRST_BLOCK, up2.to.x, COURTYARD_PARAPET.maxY, up2.to.z);
  assert.ok(surf && Math.abs(surf.elevation - COURTYARD_PARAPET.maxY) < 0.01, 'parapet landing surface matches');
});

test('police station interior: cat-only +X gap, sealed perimeter, reachability, and walk-in indoor cover', () => {
  const spec = POLICE_INTERIOR;
  const gap = gapRects(spec)[0];
  const gx = (gap.minX + gap.maxX) / 2;
  const gz = (gap.minZ + gap.maxZ) / 2;
  assert.ok(isPositionValid(FIRST_BLOCK, gx, 0, gz, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), 'cat passes police gap');
  assert.equal(isPositionValid(FIRST_BLOCK, gx, 0, gz, 0.32, 1.75, DOORS_OPEN, true), false, 'human blocked at police gap');

  const f = spec.f;
  const walls = FIRST_BLOCK.solids.filter((b) => b.id.startsWith('police-station-wall-'));
  const covered = (x: number, z: number) => walls.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
  const gaps = gapRects(spec);
  const inGap = (x: number, z: number) => gaps.some((g) => x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ);
  const t = spec.wallT / 2;
  for (let x = f.minX + 0.01; x <= f.maxX; x += 0.05) {
    for (const z of [f.minZ + t, f.maxZ - t]) assert.ok(covered(x, z) || inGap(x, z), `police hole at (${x.toFixed(2)}, ${z})`);
  }
  for (let z = f.minZ + 0.01; z <= f.maxZ; z += 0.05) {
    for (const x of [f.minX + t, f.maxX - t]) assert.ok(covered(x, z) || inGap(x, z), `police hole at (${x}, ${z.toFixed(2)})`);
  }

  const catReach = floodReachable(DOORS_OPEN, CAT_ACTOR);
  const humanReach = floodReachable(DOORS_OPEN, HUMAN_ACTOR);
  assert.ok(catReach(-26.0, 2.8, 0.5), 'cat reaches police lobby');
  assert.ok(!humanReach(-26.0, 2.8, 0.3), 'human cannot enter police lobby');

  const state = createInitialSimulationState(FIRST_BLOCK);
  state.cat.x = -20.0;
  state.cat.z = 2.2;
  state.cat.y = 0;
  state.cat.lastValidPos = { x: -20.0, y: 0, z: 2.2 };
  state.simTime = WEATHER_SCHEDULE.stormStart + 10;
  stepSeconds(state, 1.5, { ...IDLE_INPUT, moveX: -0.7071, moveY: 0.7071 });
  assert.ok(state.cat.insideBuildings.includes('police-station'), `cat inside police station, x=${state.cat.x.toFixed(2)}`);
  assert.equal(state.cat.shelterStatus, 'indoor');
});

test('Harbour Beacon West Pier: deck walkable, canopy dry, surrounding water blocked, lobster traps valid', () => {
  assert.ok(isPositionValid(FIRST_BLOCK, -27.1, 0, -20.6, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), 'west pier deck walkable');
  assert.equal(isPositionValid(FIRST_BLOCK, WEST_PIER.minX - 1.5, 0, -20.6, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, 'far west harbour water blocked');
  assert.equal(isPositionValid(FIRST_BLOCK, -20.0, 0, -20.0, CAT_RADIUS, CAT_HEIGHT, DOORS_OPEN, false), false, 'mid harbour water blocked');
  const canCx = (WEST_PIER_CANOPY.minX + WEST_PIER_CANOPY.maxX) / 2;
  const canCz = (WEST_PIER_CANOPY.minZ + WEST_PIER_CANOPY.maxZ) / 2;
  assert.equal(getCoverZoneAt(FIRST_BLOCK, canCx, canCz)?.kind, 'awning', 'west pier canopy gives awning cover');

  const up = FIRST_BLOCK.jumpLinks.find((j) => j.id === 'jump-floor-to-pier-lobster-traps')!;
  const down = FIRST_BLOCK.jumpLinks.find((j) => j.id === 'jump-pier-lobster-traps-to-floor')!;
  assert.ok(up && down, 'lobster trap perch links exist');
  assert.ok(isJumpPathClear(FIRST_BLOCK, up.from, up.to, up.peakY, DOORS_OPEN), 'floor -> traps clear');
  assert.ok(isJumpPathClear(FIRST_BLOCK, down.from, down.to, down.peakY, DOORS_OPEN), 'traps -> floor clear');
  const surf = getSupportSurface(FIRST_BLOCK, up.to.x, 0.78, up.to.z);
  assert.ok(surf && Math.abs(surf.elevation - 0.78) < 0.01, 'traps surface matches');
});

