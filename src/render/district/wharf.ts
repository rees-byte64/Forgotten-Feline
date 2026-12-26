import * as THREE from 'three';
import {
  FISH_SHOP_WALKWAY,
  HARBOUR_STREET_FOOTPRINTS as F,
  WEST_PIER,
  WEST_PIER_CANOPY,
  WHARF_DECK,
} from '../../world/harbourStreet';
import type { TownKit } from '../townKit';
import { buildFlatBlock, districtMats } from './archetypes';

/**
 * North harbour waterfront:
 * - Fisherman's Wharf & Fish Shop (east)
 * - Harbour Beacon West Pier with sweeping amber beacon, covered canopy,
 *   stacked lobster traps perch, and moored lobster dory (west)
 * Uses only shared procedural materials and decal-only lamp glow (no PointLights).
 */
export function buildWharf(kit: TownKit): void {
  const d = districtMats(kit);
  const { mats, root, std, addBox, addCyl, trackGeo } = kit;
  const W = WHARF_DECK;
  const deckW = W.maxX - W.minX;
  const deckD = W.maxZ - W.minZ;
  const deckCx = (W.minX + W.maxX) / 2;
  const deckCz = (W.minZ + W.maxZ) / 2;

  // Planked timber wharf deck + supporting pilings into the harbour water
  addBox(root, deckW, 0.24, deckD, deckCx, -0.1, deckCz, mats.deck, true, true);
  for (const px of [W.minX + 0.3, W.minX + deckW * 0.35, W.minX + deckW * 0.68, W.maxX - 0.3]) {
    for (const pz of [W.minZ + 0.3, deckCz, W.maxZ - 0.5]) {
      addCyl(root, 0.17, 0.2, 1.8, px, -0.95, pz, mats.timber, 8, false);
    }
  }
  // Timber edge curb along the north & side edges of the wharf
  addBox(root, deckW, 0.16, 0.18, deckCx, 0.08, W.minZ + 0.09, mats.timber, false);
  addBox(root, 0.18, 0.16, deckD, W.minX + 0.09, 0.08, deckCz, mats.timber, false);
  addBox(root, 0.18, 0.16, deckD, W.maxX - 0.09, 0.08, deckCz, mats.timber, false);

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
    addBox(root, 0.18, C.roofY, 0.18, px, C.roofY / 2, -17.43, mats.timber);
  }
  const roof = addBox(root, cw + 0.3, 0.12, cd + 0.35, ccx, C.roofY + 0.06, ccz + 0.05, mats.shingle);
  roof.rotation.x = 0.12;
  kit.addAO(ccx, ccz, cw + 0.4, cd + 0.4, 0.025, 0.55);

  // Switched wharf lamp under the walkway (castsLight: false — bulb + decal only)
  const bulbMat = kit.lampBulbMat('lamp-fish-shop');
  addBox(root, 0.24, 0.1, 0.24, 11.8, C.roofY - 0.08, -17.5, mats.darkMetal, false);
  addBox(root, 0.16, 0.18, 0.16, 11.8, C.roofY - 0.22, -17.5, bulbMat, false, false);

  // Stacked fish crates (perch solid: x 16.2..17.2, z -21.2..-20.0, y 0..0.72)
  const fishCrateFallback = new THREE.Group();
  root.add(fishCrateFallback);
  kit.markDynamic(fishCrateFallback);
  addBox(fishCrateFallback, 1.0, 0.42, 1.2, 16.7, 0.21, -20.6, mats.timber);
  addBox(fishCrateFallback, 0.92, 0.3, 1.12, 16.7, 0.57, -20.6, d.paintedBlock);
  void kit.loadBobModel('crate_fish', 'crate_wood').then((model) => {
    if (!model) return;
    const bot = model.clone();
    bot.position.set(16.7, 0, -20.6);
    bot.scale.set(1.0, 0.42 / 0.6, 1.2);
    const top = model.clone();
    top.position.set(16.7, 0.42, -20.6);
    top.scale.set(0.92, 0.3 / 0.6, 1.12);
    root.add(bot, top);
    fishCrateFallback.removeFromParent();
  });
  kit.addAO(16.7, -20.6, 1.4, 1.6, 0.025, 0.65);

  // Mooring bollards along the wharf edge (fallback swapped to Bob cast-iron bollards)
  const bollardFallback = new THREE.Group();
  root.add(bollardFallback);
  kit.markDynamic(bollardFallback);
  const wharfBollards: [number, number, boolean][] = [
    [6.7, -23.5, true],
    [17.3, -23.5, true],
    [17.3, -17.6, false],
  ];
  for (const [bx, bz] of wharfBollards) {
    addCyl(bollardFallback, 0.12, 0.15, 0.42, bx, 0.21, bz, mats.darkMetal, 8);
  }

  // ========================================================
  // HARBOUR BEACON WEST PIER (x = -32.0..-22.5, z = -23.4..-17.0)
  // ========================================================
  const WP = WEST_PIER;
  const wpW = WP.maxX - WP.minX;
  const wpD = WP.maxZ - WP.minZ;
  const wpCx = (WP.minX + WP.maxX) / 2;
  const wpCz = (WP.minZ + WP.maxZ) / 2;

  addBox(root, wpW, 0.24, wpD, wpCx, -0.1, wpCz, mats.deck, true, true);
  for (const px of [WP.minX + 0.35, wpCx, WP.maxX - 0.35]) {
    for (const pz of [WP.minZ + 0.35, wpCz, WP.maxZ - 0.5]) {
      addCyl(root, 0.17, 0.2, 1.8, px, -0.95, pz, mats.timber, 8, false);
    }
  }
  addBox(root, wpW, 0.16, 0.18, wpCx, 0.08, WP.minZ + 0.09, mats.timber, false);
  addBox(root, 0.18, 0.16, wpD, WP.minX + 0.09, 0.08, wpCz, mats.timber, false);
  addBox(root, 0.18, 0.16, wpD, WP.maxX - 0.09, 0.08, wpCz, mats.timber, false);

  const westBollards: [number, number, boolean][] = [
    [-31.6, -22.9, false],
    [-23.0, -22.9, true],
    [-23.0, -17.6, false],
  ];
  for (const [bx, bz] of westBollards) {
    addCyl(bollardFallback, 0.12, 0.15, 0.42, bx, 0.21, bz, mats.darkMetal, 8);
  }
  const allBollards = [...wharfBollards, ...westBollards];
  void Promise.all([
    kit.loadBobModel('mooring_bollard', 'mooring_bollard'),
    kit.loadBobModel('mooring_bollard_rope', 'mooring_bollard'),
  ]).then(([plainModel, ropeModel]) => {
    if (!plainModel || !ropeModel) return;
    allBollards.forEach(([bx, bz, hasRope], i) => {
      const m = (hasRope ? ropeModel : plainModel).clone();
      m.position.set(bx, 0.02, bz);
      m.rotation.y = (i * 1.15 + 0.4) % (Math.PI * 2);
      root.add(m);
    });
    bollardFallback.removeFromParent();
  });

  // Red-and-white timber Beacon House (-31.5..-28.9, -22.8..-20.2)
  const beaconCx = -30.2;
  const beaconCz = -21.5;
  const beaconRed = std({ color: 0xa8322b, roughness: 0.65 });
  const beaconGlass = std({
    color: 0xd9e8ec,
    emissive: 0xffc068,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  const beaconBeamMat = kit.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd080,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );

  // Lower white clapboard tower + red trim band & iron gallery deck
  addBox(root, 2.6, 4.4, 2.6, beaconCx, 2.2, beaconCz, d.whiteSiding);
  addBox(root, 2.74, 0.36, 2.74, beaconCx, 2.15, beaconCz, beaconRed, false);
  addBox(root, 2.74, 0.28, 2.74, beaconCx, 4.3, beaconCz, mats.darkMetal, false);
  addBox(root, 2.95, 0.12, 2.95, beaconCx, 4.42, beaconCz, mats.darkMetal, false);
  // Corner red trim boards & tiny glowing porthole window
  kit.addCasedWindow(root, beaconCx + 1.3, 1.8, beaconCz, 0.72, 0.9, '+x', mats.warmWindow, mats.trimWhite);
  kit.addCasedWindow(root, beaconCx, 3.3, beaconCz + 1.3, 0.72, 0.85, '+z', mats.warmWindow, mats.trimWhite);
  // Octagonal lantern cupola & pitched red cap (swapped to Bob cupola keeping interior hollow for beams)
  const cupolaFallback = new THREE.Group();
  root.add(cupolaFallback);
  kit.markDynamic(cupolaFallback);
  addCyl(cupolaFallback, 0.92, 0.96, 1.1, beaconCx, 5.02, beaconCz, beaconGlass, 8, false);
  const beaconCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.18, 0.95, 8)), beaconRed);
  beaconCap.position.set(beaconCx, 6.02, beaconCz);
  beaconCap.castShadow = true;
  cupolaFallback.add(beaconCap);
  addCyl(cupolaFallback, 0.04, 0.08, 0.35, beaconCx, 6.62, beaconCz, mats.darkMetal, 6, false);
  void kit.loadBobModel('beacon_cupola', 'beacon_cupola').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && child.name === 'glass') {
        child.material = beaconGlass;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    model.position.set(beaconCx, 4.48, beaconCz);
    root.add(model);
    cupolaFallback.removeFromParent();
  });
  kit.addAO(beaconCx, beaconCz, 3.2, 3.2, 0.025, 0.72);

  // Slowly sweeping warm amber beacon lens + faint dual beam cones (markDynamic!)
  const beaconPivot = new THREE.Group();
  beaconPivot.position.set(beaconCx, 5.02, beaconCz);
  const lensCore = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.28, 10, 8)),
    std({ color: 0xffe8b0, emissive: 0xffb347, emissiveIntensity: 3.4, roughness: 0.1 })
  );
  beaconPivot.add(lensCore);
  for (const dir of [-1, 1]) {
    const beam = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.6, 8.5, 12, 1, true)), beaconBeamMat);
    beam.rotation.z = dir * (Math.PI / 2);
    beam.position.x = dir * 4.35;
    beaconPivot.add(beam);
  }
  root.add(beaconPivot);
  kit.markDynamic(beaconPivot);

  // Covered timber pier canopy (-28.9..-26.3, -22.6..-20.4)
  const WPC = WEST_PIER_CANOPY;
  const pcW = WPC.maxX - WPC.minX;
  const pcD = WPC.maxZ - WPC.minZ;
  const pcCx = (WPC.minX + WPC.maxX) / 2;
  const pcCz = (WPC.minZ + WPC.maxZ) / 2;
  addBox(root, 0.18, WPC.roofY, 0.18, -26.39, WPC.roofY / 2, -22.49, mats.timber);
  addBox(root, 0.18, WPC.roofY, 0.18, -26.39, WPC.roofY / 2, -20.49, mats.timber);
  const wpRoof = addBox(root, pcW + 0.35, 0.12, pcD + 0.35, pcCx, WPC.roofY + 0.08, pcCz, mats.shingle);
  wpRoof.rotation.z = -0.14;
  kit.addAO(pcCx, pcCz, pcW + 0.4, pcD + 0.4, 0.025, 0.58);
  // Hanging switched lamp under West Pier canopy (castsLight: false)
  addBox(root, 0.22, 0.08, 0.22, -27.6, WPC.roofY - 0.06, -21.5, mats.darkMetal, false);
  addBox(root, 0.16, 0.18, 0.16, -27.6, WPC.roofY - 0.2, -21.5, kit.lampBulbMat('lamp-west-pier'), false, false);

  // Stacked wooden lobster traps perch (-24.1..-22.9, -22.2..-21.0, y 0..0.78)
  const trapWood = std({ color: 0x7c5b3e, roughness: 0.86 });
  const trapMesh = std({ color: 0x3a4a3f, roughness: 0.92 });
  const trapStackFallback = new THREE.Group();
  root.add(trapStackFallback);
  kit.markDynamic(trapStackFallback);
  for (let i = 0; i < 2; i++) {
    const ty = 0.19 + i * 0.39;
    addBox(trapStackFallback, 1.18, 0.36, 1.18, -23.5, ty, -21.6, trapMesh);
    // Corner wood slat rails
    for (const dx of [-0.54, 0.54]) {
      for (const dz of [-0.54, 0.54]) {
        addBox(trapStackFallback, 0.09, 0.38, 0.09, -23.5 + dx, ty, -21.6 + dz, trapWood, false);
      }
    }
    addBox(trapStackFallback, 1.2, 0.05, 1.2, -23.5, ty + 0.17, -21.6, trapWood, false);
  }
  void kit.loadBobModel('lobster_trap_stack', 'lobster_trap_stack').then((model) => {
    if (!model) return;
    model.position.set(-23.5, 0, -21.6);
    root.add(model);
    trapStackFallback.removeFromParent();
  });

  // Bright red/white lobster buoys resting beside the traps (+ optional yellow cluster by Fish Shop curb)
  const buoyFallback = new THREE.Group();
  root.add(buoyFallback);
  kit.markDynamic(buoyFallback);
  addCyl(buoyFallback, 0.07, 0.09, 0.24, -22.8, 0.12, -20.8, beaconRed, 7, false);
  addCyl(buoyFallback, 0.07, 0.09, 0.24, -22.65, 0.12, -20.6, d.whitePaint, 7, false);
  void Promise.all([
    kit.loadBobModel('lobster_buoy_red', 'lobster_buoy'),
    kit.loadBobModel('lobster_buoy_white', 'lobster_buoy'),
  ]).then(([redModel, whiteModel]) => {
    if (!redModel || !whiteModel) return;
    redModel.position.set(-22.8, 0.02, -20.8);
    redModel.rotation.y = 0.5;
    whiteModel.position.set(-22.65, 0.02, -20.6);
    whiteModel.rotation.y = 1.9;
    root.add(redModel, whiteModel);
    buoyFallback.removeFromParent();
  });
  kit.addAO(-23.5, -21.6, 1.5, 1.5, 0.025, 0.65);

  // Optional Layer 2 wharf immersion props (gated behind detailGroup: hidden on low quality)
  void kit.loadBobModel('lobster_buoy_yellow', 'lobster_buoy').then((model) => {
    if (!model) return;
    const b1 = model.clone();
    b1.position.set(16.05, 0.02, -21.45);
    b1.rotation.y = 0.7;
    const b2 = model.clone();
    b2.position.set(16.28, 0.02, -21.65);
    b2.rotation.y = 2.4;
    kit.detailGroup.add(b1, b2);
  });
  void kit.loadBobModel('wharf_life_ring', 'wharf_life_ring').then((model) => {
    if (!model) return;
    // Fish Shop walkway east post (+Z face facing street/camera)
    const shopRing = model.clone();
    shopRing.position.set(15.81, 1.55, -17.34);
    shopRing.rotation.y = -Math.PI / 2;
    // West Pier canopy SE post (+X face)
    const pierRing = model.clone();
    pierRing.position.set(-26.3, 1.55, -20.49);
    kit.detailGroup.add(shopRing, pierRing);
  });
  void kit.loadBobModel('anchor_and_chain', 'anchor_and_chain').then((model) => {
    if (!model) return;
    const pierAnchor = model.clone();
    pierAnchor.position.set(-28.75, 0.02, -22.2);
    pierAnchor.rotation.y = -0.5;
    const shopAnchor = model.clone();
    shopAnchor.position.set(16.85, 0.02, -22.55);
    shopAnchor.rotation.y = 0.8;
    kit.detailGroup.add(pierAnchor, shopAnchor);
  });
  void kit.loadBobModel('rope_coil_and_net', 'rope_coil_and_net').then((model) => {
    if (!model) return;
    const shopRope = model.clone();
    shopRope.position.set(10.2, 0.02, -23.0);
    shopRope.rotation.y = 1.2;
    const pierRope = model.clone();
    pierRope.position.set(-25.4, 0.02, -22.6);
    pierRope.rotation.y = -0.4;
    kit.detailGroup.add(shopRope, pierRope);
  });
  void kit.loadBobModel('wharf_ladder', 'wharf_ladder').then((model) => {
    if (!model) return;
    model.position.set(-22.42, -1.12, -19.2);
    kit.detailGroup.add(model);
  });
  void kit.loadBobModel('wharf_winch', 'wharf_winch').then((model) => {
    if (!model) return;
    model.position.set(16.7, 0.02, -23.05);
    kit.detailGroup.add(model);
  });

  // Moored wooden lobster dory floating in open harbour water (-20.8, -0.35, -20.8)
  const dory = new THREE.Group();
  dory.position.set(-20.8, -0.35, -20.8);
  dory.rotation.y = 0.28;
  const doryFallback = new THREE.Group();
  dory.add(doryFallback);
  addBox(doryFallback, 1.35, 0.22, 3.2, 0, 0.1, 0, d.whiteSiding);
  addBox(doryFallback, 0.14, 0.36, 3.1, -0.62, 0.26, 0, d.tealCanvas, false);
  addBox(doryFallback, 0.14, 0.36, 3.1, 0.62, 0.26, 0, d.tealCanvas, false);
  addBox(doryFallback, 1.36, 0.36, 0.16, 0, 0.26, -1.5, d.tealCanvas, false);
  addBox(doryFallback, 1.36, 0.36, 0.16, 0, 0.26, 1.5, d.tealCanvas, false);
  addBox(doryFallback, 1.2, 0.08, 0.34, 0, 0.3, -0.5, mats.deck, false);
  addBox(doryFallback, 1.2, 0.08, 0.34, 0, 0.3, 0.55, mats.deck, false);
  addBox(doryFallback, 0.52, 0.38, 0.6, 0.05, 0.44, -0.05, trapWood, false);
  root.add(dory);
  kit.markDynamic(dory);
  void kit.loadBobModel('lobster_dory', 'lobster_dory').then((model) => {
    if (!model) return;
    doryFallback.removeFromParent();
    dory.add(model);
  });

  // Single allocation-free per-frame update for sweeping beacon & rocking dory
  kit.onUpdate((state, time) => {
    beaconPivot.rotation.y = time * 0.65;
    const wind = 0.25 + state.windIntensity * 1.4;
    dory.position.y = -0.35 + Math.sin(time * 1.05) * 0.05 * wind;
    dory.rotation.z = Math.sin(time * 0.85) * 0.045 * wind;
    dory.rotation.x = Math.cos(time * 0.72) * 0.03 * wind;
  });
}
