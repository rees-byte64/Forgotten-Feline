import * as THREE from 'three';
import {
  FISH_SHOP_WALKWAY,
  HARBOUR_STREET_FOOTPRINTS as F,
  WHARF_DECK,
} from '../../world/harbourStreet';
import type { TownKit } from '../townKit';
import { buildFlatBlock, districtMats } from './archetypes';

/**
 * Fisherman's Wharf & Fish Shop extending over the northern harbour water.
 * Uses only shared procedural materials and decal-only lamp glow (no PointLights).
 */
export function buildWharf(kit: TownKit): void {
  const d = districtMats(kit);
  const { mats, root } = kit;
  const W = WHARF_DECK;
  const deckW = W.maxX - W.minX;
  const deckD = W.maxZ - W.minZ;
  const deckCx = (W.minX + W.maxX) / 2;
  const deckCz = (W.minZ + W.maxZ) / 2;

  // Planked timber wharf deck + supporting pilings into the harbour water
  kit.addBox(root, deckW, 0.24, deckD, deckCx, -0.1, deckCz, mats.deck, true, true);
  for (const px of [W.minX + 0.3, W.minX + deckW * 0.35, W.minX + deckW * 0.68, W.maxX - 0.3]) {
    for (const pz of [W.minZ + 0.3, deckCz, W.maxZ - 0.5]) {
      kit.addCyl(root, 0.17, 0.2, 1.8, px, -0.95, pz, mats.timber, 8, false);
    }
  }
  // Timber edge curb along the north & side edges of the wharf
  kit.addBox(root, deckW, 0.16, 0.18, deckCx, 0.08, W.minZ + 0.09, mats.timber, false);
  kit.addBox(root, 0.18, 0.16, deckD, W.minX + 0.09, 0.08, deckCz, mats.timber, false);
  kit.addBox(root, 0.18, 0.16, deckD, W.maxX - 0.09, 0.08, deckCz, mats.timber, false);

  // Fish Shop building (front faces +Z toward the town / camera)
  const f = F.fishShop;
  const shopGroup = new THREE.Group();
  shopGroup.name = 'WharfFishShop';
  root.add(shopGroup);
  buildFlatBlock(kit, {
    f,
    parent: shopGroup,
    m: (mat) => mat,
    wall: d.greySiding,
    street: '+z',
    shopWindows: [
      { x: 9.6, w: 1.8 },
      { x: 14.0, w: 1.8 },
    ],
    doorX: 11.8,
    sideWindows: [{ at: -21.3, y: 1.8, w: 1.3, h: 1.0 }],
    sign: {
      text: 'HARBOUR FISH & BAIT',
      opts: { fg: '#f4ead2', bg: '#1e3c4c', border: '#c9a66b', glow: 0.55, font: 'Georgia, serif' },
      w: 5.4,
      h: 0.72,
    },
    roofUnits: false,
  });

  // Deep timber covered walkway along the +Z front of the Fish Shop
  const C = FISH_SHOP_WALKWAY;
  const cw = C.maxX - C.minX;
  const cd = C.maxZ - C.minZ;
  const ccx = (C.minX + C.maxX) / 2;
  const ccz = (C.minZ + C.maxZ) / 2;
  for (const px of [7.81, 11.8, 15.81]) {
    kit.addBox(root, 0.18, C.roofY, 0.18, px, C.roofY / 2, -17.43, mats.timber);
  }
  const roof = kit.addBox(root, cw + 0.3, 0.12, cd + 0.35, ccx, C.roofY + 0.06, ccz + 0.05, mats.shingle);
  roof.rotation.x = 0.12;
  kit.addAO(ccx, ccz, cw + 0.4, cd + 0.4, 0.025, 0.55);

  // Switched wharf lamp under the walkway (castsLight: false — bulb + decal only)
  const bulbMat = kit.lampBulbMat('lamp-fish-shop');
  kit.addBox(root, 0.24, 0.1, 0.24, 11.8, C.roofY - 0.08, -17.5, mats.darkMetal, false);
  kit.addBox(root, 0.16, 0.18, 0.16, 11.8, C.roofY - 0.22, -17.5, bulbMat, false, false);

  // Stacked fish crates (perch solid: x 16.2..17.2, z -21.2..-20.0, y 0..0.72)
  kit.addBox(root, 1.0, 0.42, 1.2, 16.7, 0.21, -20.6, mats.timber);
  kit.addBox(root, 0.92, 0.3, 1.12, 16.7, 0.57, -20.6, d.paintedBlock);
  kit.addAO(16.7, -20.6, 1.4, 1.6, 0.025, 0.65);

  // Mooring bollards along the wharf edge
  for (const [bx, bz] of [
    [6.7, -23.5],
    [17.3, -23.5],
    [17.3, -17.6],
  ] as [number, number][]) {
    kit.addCyl(root, 0.12, 0.15, 0.42, bx, 0.21, bz, mats.darkMetal, 8);
  }
}
