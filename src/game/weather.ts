import type { WeatherPhase } from '../world/types';

export const WEATHER_SCHEDULE = {
  warningStart: 120, // 2:00 — Storm warning, lamps turn on
  serviceDoorClose: 150, // 2:30 — Stockroom service door shuts
  stormStart: 180, // 3:00 — Steady storm rain
  clearingStart: 300, // 5:00 — Rain stops, clearing phase
} as const;

export interface WeatherSample {
  phase: WeatherPhase;
  rainIntensity: number; // 0..1
  windIntensity: number; // 0..1
  lampsActive: boolean;
  serviceDoorClosed: boolean;
}

/**
 * Deterministic First Rain weather evaluator keyed strictly on simulation time.
 */
export function evaluateWeather(simTime: number): WeatherSample {
  const t = Math.max(0, simTime);
  const lampsActive = t >= WEATHER_SCHEDULE.warningStart;
  const serviceDoorClosed = t >= WEATHER_SCHEDULE.serviceDoorClose;

  if (t < WEATHER_SCHEDULE.warningStart) {
    // 0:00 - 2:00: Dry twilight dusk
    const ramp = Math.max(0, (t - 100) / 20);
    return {
      phase: 'dry',
      rainIntensity: 0,
      windIntensity: 0.12 + ramp * 0.2,
      lampsActive,
      serviceDoorClosed,
    };
  }

  if (t < WEATHER_SCHEDULE.stormStart) {
    // 2:00 - 3:00: Storm warning — rising wind, light drizzle near end
    const progress =
      (t - WEATHER_SCHEDULE.warningStart) /
      (WEATHER_SCHEDULE.stormStart - WEATHER_SCHEDULE.warningStart);
    const drizzle = progress > 0.72 ? ((progress - 0.72) / 0.28) * 0.28 : 0;
    return {
      phase: 'warning',
      rainIntensity: drizzle,
      windIntensity: 0.45 + progress * 0.45,
      lampsActive,
      serviceDoorClosed,
    };
  }

  if (t < WEATHER_SCHEDULE.clearingStart) {
    // 3:00 - 5:00: Full steady rainstorm
    const progress =
      (t - WEATHER_SCHEDULE.stormStart) /
      (WEATHER_SCHEDULE.clearingStart - WEATHER_SCHEDULE.stormStart);
    const fadeIn = Math.min(1, progress / 0.08);
    const fadeOut = progress > 0.92 ? Math.max(0.25, (1 - progress) / 0.08) : 1;
    return {
      phase: 'storm',
      rainIntensity: Math.min(1, 0.85 * fadeIn * fadeOut + 0.15),
      windIntensity: 0.85 * fadeOut + 0.15,
      lampsActive,
      serviceDoorClosed,
    };
  }

  // 5:00 onward: Clearing
  const clearElapsed = t - WEATHER_SCHEDULE.clearingStart;
  const tailWind = Math.max(0.15, 0.55 - clearElapsed * 0.02);
  return {
    phase: 'clearing',
    rainIntensity: 0,
    windIntensity: tailWind,
    lampsActive,
    serviceDoorClosed,
  };
}

export function formatSimClock(simTime: number): string {
  const totalSec = Math.max(0, Math.floor(simTime));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
