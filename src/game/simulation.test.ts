import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_BLOCK, CAT_HEIGHT, CAT_RADIUS } from '../world/firstBlock';
import type { InputSnapshot } from '../world/types';
import {
  createInitialSimulationState,
  FIXED_DT,
  stepSimulation,
} from './simulation';
import { isJumpPathClear, isPositionValid } from './collision';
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
  assert.ok(
    state.shopkeeper.mode === 'ALERT' || state.shopkeeper.mode === 'APPROACH',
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
  assert.ok(
    state.shopkeeper.mode === 'RETURN' || state.shopkeeper.mode === 'ROUTINE',
    'Shopkeeper should return to routine after losing sight'
  );
});

test('persistence parser handles missing and corrupt localStorage safely', () => {
  const fresh = parseProgress(null);
  assert.equal(fresh.version, 1);
  assert.equal(fresh.firstRainCompleted, false);

  const corrupt = parseProgress('{not valid json!!!');
  assert.equal(corrupt.version, 1);
  assert.deepEqual(corrupt.discoveredLandmarks, []);

  const valid = parseProgress(
    JSON.stringify({
      version: 1,
      firstRainCompleted: true,
      completedBeds: ['bed-garage'],
      bestClearTimeSec: 312,
      discoveredLandmarks: ['landmark-garage', 'landmark-porch'],
      settings: { masterVolume: 0.5, rainVolume: 0.4, muted: true, rainParticlesEnabled: false },
    })
  );
  assert.equal(valid.firstRainCompleted, true);
  assert.equal(valid.bestClearTimeSec, 312);
  assert.equal(valid.settings.muted, true);
  assert.equal(valid.settings.rainParticlesEnabled, false);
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

