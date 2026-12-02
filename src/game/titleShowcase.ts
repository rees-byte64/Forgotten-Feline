import { FIRST_BLOCK } from '../world/firstBlock';
import type { SimulationState } from '../world/types';
import { stepExtraNpcs } from './npc';
import { createInitialSimulationState } from './simulation';

/**
 * Visual-only state for the title screen, staged like the key art: storm
 * approaching, lamps lit, light drizzle, the clerk by the service door and the
 * cat prowling along the storefront. Never fed to the simulation.
 */
export function createTitleShowcaseState(): SimulationState {
  const s = createInitialSimulationState(FIRST_BLOCK);
  s.simTime = 140;
  s.weatherPhase = 'warning';
  s.rainIntensity = 0.32;
  s.windIntensity = 0.6;
  s.lampsActive = true;
  s.needs.wetness = 0.35;
  s.shopkeeper.x = -2.55;
  s.shopkeeper.z = 3.85;
  s.shopkeeper.facing = Math.PI / 2;
  s.shopkeeper.headAngle = 0.35;
  s.shopkeeper.mode = 'ROUTINE';
  s.shopkeeper.carryingBox = false;
  s.cat.y = 0;
  s.cat.z = 8.7;
  return s;
}

/** Ping-pong prowl along the sidewalk with short sniffing pauses at each end. */
export function animateTitleShowcase(s: SimulationState, t: number, dt: number): void {
  const period = 16;
  const p = t % period;
  const x0 = -3.6;
  const x1 = 3.0;
  const walk = 6.5;
  const speed = (x1 - x0) / walk;
  const cat = s.cat;
  let moving = true;
  if (p < walk) {
    cat.x = x0 + p * speed;
    cat.facing = Math.PI / 2;
  } else if (p < 8) {
    cat.x = x1;
    moving = false;
    cat.facing = Math.PI / 2 + Math.min(1, (p - walk) / 1.5) * Math.PI;
  } else if (p < 8 + walk) {
    cat.x = x1 - (p - 8) * speed;
    cat.facing = -Math.PI / 2;
  } else {
    cat.x = x0;
    moving = false;
    cat.facing = -Math.PI / 2 + Math.min(1, (p - 8 - walk) / 1.5) * Math.PI;
  }
  cat.z = 8.7;
  cat.pose = moving ? 'sneak' : 'idle';
  cat.sneaking = moving;
  cat.sniffing = !moving;
  cat.vx = moving ? speed : 0;
  cat.vz = 0;
  if (moving) cat.distanceWalked += speed * dt;
  if (dt > 0) {
    stepExtraNpcs(FIRST_BLOCK, s.npcs, s.cat, s.doorsClosed, s.simTime, s.day, dt, s.weatherPhase);
  }
}
