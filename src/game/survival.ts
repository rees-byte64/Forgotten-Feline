import type { CatState, FoodSourceDef, NeedsState, RunOutcome, WeatherPhase } from '../world/types';
import { clamp } from './math';

export function isFoodAvailable(
  food: FoodSourceDef,
  day: number,
  simTime: number,
  foodConsumedIds: readonly string[]
): boolean {
  return (
    day >= (food.minDay ?? 1) &&
    simTime >= (food.availableAt ?? 0) &&
    !foodConsumedIds.includes(food.id)
  );
}

export const SURVIVAL_CONFIG = {
  initialHunger: 45,
  initialWarmth: 85,
  initialWetness: 0,
  hungerDrainPerSec: 0.15,
  foodRestoreAmount: 35,
  wetnessGainStormOutdoors: 0.025,
  wetnessDryUnderCover: 0.015,
  wetnessDryInBed: 0.08,
  wetnessDryClearingOutdoors: 0.01,
  warmthRestoreInBed: 3.0,
  warmthDrainExposedBase: 0.15,
  warmthDrainExposedWetScale: 0.7,
  warmthDrainAwningWetScale: 0.25,
} as const;

export interface SurvivalTickResult {
  outcome: RunOutcome;
  completedBedId: string | null;
}

/**
 * Advances Hunger, Wetness, and Warmth for a single fixed simulation tick,
 * and evaluates First Rain win/failure outcomes.
 */
export function stepSurvival(
  needs: NeedsState,
  cat: CatState,
  weatherPhase: WeatherPhase,
  dt: number
): SurvivalTickResult {
  // 1. Hunger drains steadily while active or resting (0..100)
  needs.hunger = clamp(
    needs.hunger - SURVIVAL_CONFIG.hungerDrainPerSec * dt,
    0,
    100
  );

  const isStorm = weatherPhase === 'storm';
  const isClearing = weatherPhase === 'clearing';

  // 2. Wetness updates based on shelter status and weather phase
  if (cat.resting && cat.restingBedId) {
    needs.wetness = clamp(
      needs.wetness - SURVIVAL_CONFIG.wetnessDryInBed * dt,
      0,
      1
    );
  } else if (cat.shelterStatus === 'indoor' || cat.shelterStatus === 'awning' || cat.shelterStatus === 'bed') {
    // Under cover or inside room: stops gaining wetness and dries slowly
    needs.wetness = clamp(
      needs.wetness - SURVIVAL_CONFIG.wetnessDryUnderCover * dt,
      0,
      1
    );
  } else if (isStorm) {
    // Exposed outdoors during storm: soak through
    needs.wetness = clamp(
      needs.wetness + SURVIVAL_CONFIG.wetnessGainStormOutdoors * dt,
      0,
      1
    );
  } else if (isClearing) {
    // Clearing outdoors: dry gradually
    needs.wetness = clamp(
      needs.wetness - SURVIVAL_CONFIG.wetnessDryClearingOutdoors * dt,
      0,
      1
    );
  }

  // 3. Warmth updates based on shelter and wetness
  if (cat.resting && cat.restingBedId) {
    needs.warmth = clamp(
      needs.warmth + SURVIVAL_CONFIG.warmthRestoreInBed * dt,
      0,
      100
    );
  } else if (cat.shelterStatus === 'exposed' && isStorm) {
    const drain =
      SURVIVAL_CONFIG.warmthDrainExposedBase +
      SURVIVAL_CONFIG.warmthDrainExposedWetScale * needs.wetness;
    needs.warmth = clamp(needs.warmth - drain * dt, 0, 100);
  } else if (cat.shelterStatus === 'awning' && isStorm) {
    // Under simple awning during storm, a soaked cat still loses some warmth
    const drain = SURVIVAL_CONFIG.warmthDrainAwningWetScale * needs.wetness;
    needs.warmth = clamp(needs.warmth - drain * dt, 0, 100);
  } else if (cat.shelterStatus === 'exposed' && needs.wetness > 0.15) {
    // Slight lingering chill outdoors while still wet after storm
    needs.warmth = clamp(needs.warmth - 0.12 * needs.wetness * dt, 0, 100);
  }

  // 4. Evaluate outcomes
  if (needs.warmth <= 0) {
    return { outcome: 'frozen', completedBedId: null };
  }

  // First Rain completes when storm has cleared, cat is resting in either bed, and ate at least once
  if (isClearing && cat.resting && cat.restingBedId && needs.ateCount >= 1) {
    return { outcome: 'survived', completedBedId: cat.restingBedId };
  }

  return { outcome: 'active', completedBedId: null };
}

/**
 * Applies eating a portion of food. Returns true if consumed, false if already eaten.
 */
export function consumeFoodPortion(
  needs: NeedsState,
  foodId: string,
  restoreAmount: number
): boolean {
  if (needs.foodConsumedIds.includes(foodId)) {
    return false;
  }
  needs.foodConsumedIds.push(foodId);
  needs.ateCount += 1;
  needs.hunger = clamp(needs.hunger + restoreAmount, 0, 100);
  return true;
}
