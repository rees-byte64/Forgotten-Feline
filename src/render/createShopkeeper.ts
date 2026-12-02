import type * as THREE from 'three';
import type { ShopkeeperState } from '../world/types';
import { createCitizenAtlasTextures, type CitizenAtlasTextures } from './characterTextures';
import { createHumanNpcVisual } from './createHumanNpc';

export interface ShopkeeperVisual {
  root: THREE.Group;
  update: (state: ShopkeeperState, time: number, dt: number, rainIntensity?: number) => void;
  dispose: () => void;
}

/**
 * Corner-store shopkeeper built on the unified realistic skinned human rig
 * (1.76 m tall, ribbed slate fisherman sweater, weathered canvas apron,
 * sculpted bearded face, watch-cap beanie, slatted crate/clipboard, vision cone,
 * and ? / ! suspicion badge).
 */
export function createShopkeeperVisual(
  contactShadowTex: THREE.CanvasTexture,
  sharedAtlas?: CitizenAtlasTextures
): ShopkeeperVisual {
  const ownedAtlas = sharedAtlas ? null : createCitizenAtlasTextures();
  const atlas = sharedAtlas ?? ownedAtlas!;
  const inner = createHumanNpcVisual('shopkeeper', atlas, contactShadowTex);
  inner.root.name = 'CornerStoreShopkeeper';

  return {
    root: inner.root,
    update: (state, time, dt, rainIntensity = 0) => {
      inner.update(
        {
          x: state.x,
          z: state.z,
          facing: state.facing,
          headAngle: state.headAngle,
          mode: state.mode,
          suspicion: state.suspicion,
          distanceWalked: state.distanceWalked,
          active: true,
          carryingBox: state.carryingBox,
        },
        time,
        dt,
        rainIntensity
      );
    },
    dispose: () => {
      inner.dispose();
      ownedAtlas?.dispose();
    },
  };
}
