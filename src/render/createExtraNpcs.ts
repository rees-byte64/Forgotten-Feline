import * as THREE from 'three';
import type { NpcState, WorldDef } from '../world/types';
import {
  createCitizenAtlasTextures,
  createDogTextures,
  type CitizenAtlasTextures,
} from './characterTextures';
import { createDogVisual, type DogVisual } from './createDog';
import { createHumanNpcVisual, type HumanNpcVisual } from './createHumanNpc';

export interface ExtraNpcsVisual {
  root: THREE.Group;
  update: (
    npcs: readonly NpcState[],
    time: number,
    dt: number,
    rainIntensity?: number
  ) => void;
  dispose: () => void;
}

export function createExtraNpcsVisual(
  world: WorldDef,
  contactShadowTex: THREE.CanvasTexture,
  sharedAtlas?: CitizenAtlasTextures
): ExtraNpcsVisual {
  const root = new THREE.Group();
  root.name = 'ExtraNpcs';

  const ownedAtlas = sharedAtlas ? null : createCitizenAtlasTextures();
  const atlas = sharedAtlas ?? ownedAtlas!;
  const hasDog = (world.npcs ?? []).some((d) => d.kind === 'dog');
  const dogTextures = hasDog ? createDogTextures() : null;

  const entries: Array<
    | { id: string; kind: 'human'; visual: HumanNpcVisual }
    | { id: string; kind: 'dog'; visual: DogVisual }
  > = (world.npcs ?? []).map((def) => {
    if (def.kind === 'dog') {
      const visual = createDogVisual(dogTextures!, contactShadowTex);
      root.add(visual.root);
      return { id: def.id, kind: 'dog', visual };
    }
    const visual = createHumanNpcVisual(def.appearanceId, atlas, contactShadowTex);
    root.add(visual.root);
    return { id: def.id, kind: 'human', visual };
  });

  function update(
    npcs: readonly NpcState[],
    time: number,
    dt: number,
    rainIntensity = 0
  ): void {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const state = npcs[i];
      if (!entry || !state) continue;
      if (entry.kind === 'dog') {
        entry.visual.update(state, time, dt);
      } else {
        entry.visual.update(state, time, dt, rainIntensity);
      }
    }
  }

  function dispose(): void {
    for (const entry of entries) {
      entry.visual.dispose();
    }
    ownedAtlas?.dispose();
    dogTextures?.dispose();
  }

  return { root, update, dispose };
}
