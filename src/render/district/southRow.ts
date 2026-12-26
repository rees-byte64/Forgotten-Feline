import * as THREE from 'three';
import {
  BUS_SHELTER,
  HARBOUR_STREET_FOOTPRINTS as F,
  RED_HOUSE_PORCH,
  SOUTH_ROW_BACK_Z,
  SOUTH_ROW_FRONT_Z,
} from '../../world/harbourStreet';
import { DINER_INTERIOR, LAUNDROMAT_INTERIOR, RED_HOUSE_INTERIOR } from '../../world/harbourStreet';
import { innerRect, type InteriorSpec } from '../../world/interiors';
import type { BuildingFootprint } from '../../world/types';
import type { OccluderBox } from '../occlusion';
import type { TownKit } from '../townKit';
import { buildInterior } from './interiors';
import { addSign, buildFlatBlock, buildGableHouse, districtMats, type MatMap } from './archetypes';

function setupHollowShell(
  kit: TownKit,
  key: string,
  spec: InteriorSpec,
  roofRise: number,
  extraOccluders: OccluderBox[] = []
) {
  const f = spec.f;
  const mk = (suffix: 'near' | 'far'): { g: THREE.Group; m: MatMap } => {
    const g = new THREE.Group();
    g.name = `Interior:${key}:${suffix}`;
    kit.root.add(g);
    const fadeKey = suffix === 'far' ? `${key}-far` : key;
    return { g, m: (mat) => kit.fade(fadeKey, mat) };
  };
  const near = mk('near');
  const far = mk('far');
  const contents = new THREE.Group();
  contents.name = `Interior:${key}:contents`;
  kit.root.add(contents);

  const register = () => {
    buildInterior(kit, spec, contents);
    kit.registerInterior({
      buildingId: spec.buildingId,
      near: near.g,
      nearKey: key,
      far: far.g,
      farKey: `${key}-far`,
      contents,
      occluders: [
        { minX: f.minX, maxX: f.maxX, minY: 0, maxY: f.height + roofRise, minZ: f.minZ, maxZ: f.maxZ },
        ...extraOccluders,
      ],
      inner: innerRect(spec),
      roofY: f.height + roofRise,
    });
    kit.addAO(f.maxX + 0.3, spec.gaps[0].at, 0.9, 1.3, 0.026, 0.8);
  };

  return { f, near, far, register };
}

/**
 * The row across the street. These buildings stand between the camera and the
 * street, so each sits in its own fade group that turns ghostly whenever it would
 * hide the cat. From this camera you see their backs (+Z) and east (+X) sides, never
 * their street fronts, so signage and detail sit on those faces and on the roofs.
 */
export function buildSouthRow(kit: TownKit): void {
  const d = districtMats(kit);
  const { mats } = kit;

  /** Creates the fade group for one building and registers its occluder volume. */
  const shell = (key: string, f: BuildingFootprint, roofRise: number): { g: THREE.Group; m: MatMap } => {
    const g = new THREE.Group();
    g.name = `SouthRow:${key}`;
    kit.root.add(g);
    const m: MatMap = (mat) => kit.fade(key, mat);
    const box: OccluderBox = { minX: f.minX, maxX: f.maxX, minY: 0, maxY: f.height + roofRise, minZ: f.minZ, maxZ: f.maxZ };
    kit.registerOccluderFade(key, g, [box]);
    return { g, m };
  };

  // ---------- Post office ----------
  {
    const f = F.postOffice;
    const { g, m } = shell('post-office', f, 0.6);
    buildFlatBlock(kit, {
      f,
      parent: g,
      m,
      wall: d.paleBrick,
      street: '-z',
      shopWindows: [
        { x: -40.4, w: 2.2 },
        { x: -34.6, w: 2.2 },
      ],
      doorX: -37.5,
      backWindows: [
        { at: -40.4, y: 1.9 },
        { at: -37.5, y: 1.9, mat: mats.darkGlass },
        { at: -34.6, y: 1.9 },
      ],
      sideWindows: [{ at: 24.8, y: 1.9 }],
      sideSign: { text: 'POST OFFICE', opts: { fg: '#f2efe6', bg: '#8d1f24', glow: 0.45, font: 'Arial, Helvetica, sans-serif' }, w: 3.4, h: 0.62, y: 3.4, z: 22.6 },
      roofUnits: true,
      backDoorX: -36.0,
    });
    // Street-side drop box (collision: post-office-dropbox) and flagpole
    const dropMat = kit.std({ color: 0x1f3f8a, roughness: 0.45, metalness: 0.3 });
    const dropFallback = new THREE.Group();
    kit.root.add(dropFallback);
    kit.markDynamic(dropFallback);
    kit.addBox(dropFallback, 0.6, 1.0, 0.5, -37.5, 0.5, 18.45, dropMat);
    const top = kit.addCyl(dropFallback, 0.25, 0.25, 0.6, -37.5, 1.0, 18.45, dropMat, 14);
    top.rotation.z = Math.PI / 2;
    kit.addBox(dropFallback, 0.36, 0.05, 0.04, -37.5, 0.85, 18.19, mats.darkMetal, false, false);
    void kit.loadBobModel('post_dropbox', 'post_dropbox').then((model) => {
      if (!model) return;
      model.position.set(-37.5, 0, 18.45);
      kit.root.add(model);
      dropFallback.removeFromParent();
    });
    void kit.loadBobModel('potted_planter_box', 'potted_planter').then((model) => {
      if (!model) return;
      const p1 = model.clone();
      p1.position.set(-35.6, 0, 19.6);
      const p2 = model.clone();
      p2.position.set(30.8, 0, 19.5);
      kit.detailGroup.add(p1, p2);
    });
    kit.addAO(-37.5, 18.45, 1.0, 0.9, 0.032, 0.6);
    kit.addCyl(kit.root, 0.04, 0.06, 6.0, -41.6, 3.0, 19.6, mats.trimWhite, 8);
    kit.addBox(kit.root, 0.9, 0.5, 0.02, -41.15, 5.6, 19.6, kit.std({ color: 0xc8202a, roughness: 0.8, side: THREE.DoubleSide }), true, false);
  }

  // ---------- Grey house (opposite the police station) ----------
  {
    const f = F.greyHouse;
    const { g, m } = shell('grey-house', f, 2.2);
    buildGableHouse(kit, {
      f,
      parent: g,
      m,
      siding: d.greySiding,
      street: '-z',
      ridgeH: 2.2,
      doorX: -24.0,
      frontWindows: [
        { at: -25.7, y: 1.7 },
        { at: -22.3, y: 1.7 },
      ],
      backWindows: [
        { at: -25.7, y: 1.7 },
        { at: -22.3, y: 1.7, mat: mats.darkGlass },
        { at: -25.7, y: 3.7, h: 1.0 },
        { at: -22.3, y: 3.7, h: 1.0 },
      ],
      sideWindows: [
        { at: 25.2, y: 1.7 },
        { at: 22.2, y: 1.7 },
        { at: 23.7, y: 3.7, h: 1.0 },
      ],
      backDoorX: -24.0,
      chimney: { x: -22.6, z: 23.2 },
      doorMat: kit.std({ color: 0x2c4639, roughness: 0.5 }),
    });
    kit.addShrub(-26.4, 27.6, 0.8);
    kit.addBarrel(-21.7, 27.4, 0);
    void kit.loadBobModel('adirondack_chair_blue', 'adirondack_chair').then((model) => {
      if (!model) return;
      model.position.set(-24.8, 0, 27.7);
      model.rotation.y = Math.PI - 0.25;
      kit.detailGroup.add(model);
    });
  }

  // ---------- Bus shelter (on the south sidewalk, stays solid — it's glass) ----------
  {
    const S = BUS_SHELTER;
    const glass = kit.std({ color: 0x9fb6c8, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, depthWrite: false });
    const frame = mats.darkMetal;
    const cxs = (S.minX + S.maxX) / 2;
    const w = S.maxX - S.minX;
    kit.addBox(kit.root, w, S.roofY - 0.2, 0.03, cxs, (S.roofY - 0.2) / 2 + 0.1, 18.52, glass, false, false);
    for (const sx of [S.minX + 0.05, S.maxX - 0.05]) {
      kit.addBox(kit.root, 0.03, S.roofY - 0.2, 1.05, sx, (S.roofY - 0.2) / 2 + 0.1, 18.05, glass, false, false);
      for (const sz of [17.52, 18.55]) kit.addBox(kit.root, 0.07, S.roofY, 0.07, sx, S.roofY / 2, sz, frame);
    }
    kit.addBox(kit.root, w + 0.3, 0.1, 1.55, cxs, S.roofY + 0.05, 17.95, frame);
    // Bench & lit timetable / ferry poster
    kit.addBox(kit.root, w - 0.4, 0.06, 0.4, cxs, 0.46, 18.28, mats.timber);
    for (const bx of [S.minX + 0.4, S.maxX - 0.4]) kit.addBox(kit.root, 0.05, 0.44, 0.35, bx, 0.22, 18.28, frame, false);
    addSign(kit, kit.root, 'HARBOUR FERRY', { fg: '#f4ead2', bg: '#204860', glow: 0.8, font: 'Arial, Helvetica, sans-serif', border: '#f4ead2' }, S.minX + 0.07, 1.3, 18.0, 0.8, 1.1, '+x');
    const busPoleFallback = new THREE.Group();
    kit.root.add(busPoleFallback);
    kit.markDynamic(busPoleFallback);
    kit.addCyl(busPoleFallback, 0.035, 0.035, 2.6, S.maxX + 0.45, 1.3, 17.45, frame, 6);
    void kit.loadBobModel('bus_stop_sign', 'bus_stop_sign').then((model) => {
      if (!model) return;
      model.position.set(S.maxX + 0.45, 0, 17.45);
      kit.root.add(model);
      busPoleFallback.removeFromParent();
    });
    addSign(kit, kit.root, 'BUS', { fg: '#ffffff', bg: '#2f7a46', glow: 0.4, font: 'Arial, Helvetica, sans-serif', width: 256, height: 256 }, S.maxX + 0.45, 2.4, 17.52, 0.34, 0.34, '+z');
    kit.addAO(cxs, 18.0, w + 0.8, 1.8, 0.033, 0.55);
    // Optional Layer 1 & 3 street dressing: bike rack + cruiser west, trash can east of shelter
    void kit.loadBobModel('bike_rack', 'bike_rack').then((model) => {
      if (!model) return;
      model.position.set(S.minX - 1.35, 0, 18.0);
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('bicycle', 'bicycle').then((model) => {
      if (!model) return;
      model.position.set(S.minX - 1.9, 0, 18.0);
      model.rotation.y = Math.PI / 2 - 0.08;
      model.rotation.z = 0.06;
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('street_trash_can', 'street_trash_can').then((model) => {
      if (!model) return;
      model.position.set(S.maxX + 0.95, 0, 18.0);
      kit.detailGroup.add(model);
    });
  }

  // ---------- Diner (enterable via +X torn screen vent) ----------
  {
    const spec = DINER_INTERIOR;
    const { f, near, far, register } = setupHollowShell(kit, 'diner', spec, 1.4);

    buildFlatBlock(kit, {
      f,
      parent: near.g,
      m: near.m,
      wall: d.stainless,
      street: '-z',
      shopWindows: [
        { x: -10.6, w: 1.9 },
        { x: -6.4, w: 1.9 },
      ],
      doorX: -8.5,
      backWindows: [
        { at: -10.2, y: 1.9, w: 1.4, h: 0.9 },
        { at: -6.8, y: 1.9, w: 1.4, h: 0.9 },
      ],
      sideWindows: [
        { at: 25.4, y: 1.8, w: 1.4, h: 1.0 },
        { at: 23.5, y: 1.8, w: 1.4, h: 1.0 },
        { at: 21.6, y: 1.8, w: 1.4, h: 1.0 },
      ],
      awning: { mat: mats.awning, depth: 1.45 },
      roofUnits: true,
      backDoorX: -7.0,
      hollow: { spec, far: far.g, mFar: far.m },
    });
    register();
    // Red enamel band wrapping the visible faces (near group)
    const band = near.m(d.redLamp);
    kit.addBox(near.g, f.maxX - f.minX + 0.04, 0.22, 0.02, (f.minX + f.maxX) / 2, 1.05, f.maxZ + 0.01, band, false, false);
    kit.addBox(near.g, 0.02, 0.22, f.maxZ - f.minZ + 0.04, f.maxX + 0.01, 1.05, (f.minZ + f.maxZ) / 2, band, false, false);
    // Double-sided neon roof sign — readable from the street and from the camera
    const neon = { fg: '#ff8fb5', bg: '#1a0c18', border: '#ff5a8a', glow: 1.6, font: 'Georgia, serif' };
    kit.addBox(near.g, 3.4, 0.12, 0.12, -8.5, f.height + 0.55, SOUTH_ROW_FRONT_Z + 0.5, near.m(mats.darkMetal), false);
    for (const px of [-9.9, -7.1]) kit.addBox(near.g, 0.08, 0.9, 0.08, px, f.height + 0.3, SOUTH_ROW_FRONT_Z + 0.5, near.m(mats.darkMetal), false);
    addSign(kit, near.g, 'DINER', neon, -8.5, f.height + 1.1, SOUTH_ROW_FRONT_Z + 0.44, 3.2, 1.0, '-z', near.m);
    addSign(kit, near.g, 'DINER', neon, -8.5, f.height + 1.1, SOUTH_ROW_FRONT_Z + 0.56, 3.2, 1.0, '+z', near.m);
    // Wheelie bins out back (collision: diner-bins)
    const binFallback = new THREE.Group();
    kit.root.add(binFallback);
    kit.markDynamic(binFallback);
    for (const [bx, col] of [
      [-9.25, 0x2f5a3a],
      [-8.55, 0x3a3f46],
    ] as [number, number][]) {
      const bm = kit.std({ color: col, roughness: 0.55 });
      kit.addBox(binFallback, 0.62, 1.0, 0.62, bx, 0.5, 27.32, bm);
      const lid = kit.addBox(binFallback, 0.66, 0.06, 0.66, bx, 1.04, 27.3, bm);
      lid.rotation.x = -0.08;
    }
    void Promise.all([
      kit.loadBobModel('wheelie_bin', 'wheelie_bin'),
      kit.loadBobModel('wheelie_bin_dark', 'wheelie_bin'),
    ]).then(([greenBin, darkBin]) => {
      if (!greenBin || !darkBin) return;
      greenBin.position.set(-9.25, 0, 27.32);
      darkBin.position.set(-8.55, 0, 27.32);
      darkBin.rotation.y = 0.08;
      kit.root.add(greenBin, darkBin);
      binFallback.removeFromParent();
    });
    kit.addAO(-8.9, 27.32, 1.8, 1.0, 0.032, 0.7);
  }

  // ---------- Sage saltbox + clothesline ----------
  {
    const f = F.sageHouse;
    const { g, m } = shell('sage-house', f, 2.4);
    buildGableHouse(kit, {
      f,
      parent: g,
      m,
      siding: mats.creamSiding,
      street: '-z',
      ridgeH: 2.4,
      doorX: -0.25,
      frontWindows: [
        { at: -1.9, y: 1.7 },
        { at: 1.4, y: 1.7 },
      ],
      backWindows: [
        { at: -1.6, y: 1.65 },
        { at: 1.4, y: 3.55, h: 0.95 },
        { at: -1.6, y: 3.55, h: 0.95, mat: mats.darkGlass },
      ],
      sideWindows: [
        { at: 25.0, y: 1.7 },
        { at: 22.0, y: 1.7, mat: mats.darkGlass },
      ],
      backDoorX: 1.2,
      chimney: { x: -2.1, z: 24.8 },
    });
    // Clothesline across the back yard, laundry sways with the wind
    for (const px of [-2.4, 2.0]) {
      kit.addCyl(kit.root, 0.04, 0.05, 2.0, px, 1.0, 27.9, mats.timber, 6);
      kit.addBox(kit.root, 0.6, 0.05, 0.05, px, 1.95, 27.9, mats.timber, false);
    }
    kit.addBox(kit.root, 4.4, 0.012, 0.012, -0.2, 1.93, 27.9, mats.trimWhite, false, false);
    const laundry = new THREE.Group();
    kit.root.add(laundry);
    kit.markDynamic(laundry);
    const cloths: THREE.Object3D[] = [];
    const clothFallback = new THREE.Group();
    laundry.add(clothFallback);
    const clothGeo = kit.trackGeo(new THREE.PlaneGeometry(1, 1));
    clothGeo.translate(0, -0.5, 0);
    const sageSpecs: [number, number, number, number, 'garment_shirt' | 'garment_jeans' | 'garment_sheet'][] = [
      [-1.6, 0.7, 0.55, 0xd8c8a0, 'garment_sheet'],
      [-0.7, 0.55, 0.75, 0x6a8cb8, 'garment_jeans'],
      [0.3, 0.9, 0.5, 0xf0ece2, 'garment_sheet'],
      [1.3, 0.5, 0.6, 0xb84a3a, 'garment_shirt'],
    ];
    for (const [lx, w, h, col] of sageSpecs) {
      const c = new THREE.Mesh(clothGeo, kit.std({ color: col, roughness: 0.9, side: THREE.DoubleSide }));
      c.position.set(lx, 1.92, 27.9);
      c.scale.set(w, h, 1);
      c.castShadow = true;
      clothFallback.add(c);
      cloths.push(c);
    }
    void Promise.all([
      kit.loadBobModel('garment_shirt', 'clothesline_garment'),
      kit.loadBobModel('garment_jeans', 'clothesline_garment'),
      kit.loadBobModel('garment_sheet', 'clothesline_garment'),
    ]).then(([shirt, jeans, sheet]) => {
      if (!shirt || !jeans || !sheet) return;
      const map = { garment_shirt: shirt, garment_jeans: jeans, garment_sheet: sheet };
      cloths.length = 0;
      for (const [lx, , , , kind] of sageSpecs) {
        const g = map[kind].clone();
        g.position.set(lx, 1.93, 27.9);
        laundry.add(g);
        cloths.push(g);
      }
      clothFallback.removeFromParent();
    });
    kit.onUpdate((state, time) => {
      const wind = 0.2 + state.windIntensity * 0.8;
      cloths.forEach((c, i) => {
        c.rotation.x = Math.sin(time * (1.6 + i * 0.3) + i) * 0.35 * wind - 0.15 * wind;
      });
    });
  }

  // ---------- Red clapboard house: enterable kitchen + crawl-under front porch ----------
  {
    const spec = RED_HOUSE_INTERIOR;
    const { f, near, far, register } = setupHollowShell(kit, 'red-house', spec, 2.3, [
      { minX: RED_HOUSE_PORCH.minX, maxX: RED_HOUSE_PORCH.maxX, minY: RED_HOUSE_PORCH.deckMinY, maxY: 3.1, minZ: RED_HOUSE_PORCH.minZ, maxZ: RED_HOUSE_PORCH.maxZ },
    ]);

    buildGableHouse(kit, {
      f,
      parent: near.g,
      m: near.m,
      siding: d.redSiding,
      street: '-z',
      ridgeH: 2.3,
      doorX: 7.0,
      frontWindows: [
        { at: 5.6, y: 1.8 },
        { at: 8.4, y: 1.8 },
      ],
      backWindows: [
        { at: 5.6, y: 1.7 },
        { at: 8.4, y: 1.7 },
        { at: 7.0, y: 3.7, h: 1.0 },
      ],
      sideWindows: [
        { at: 24.8, y: 1.7 },
        { at: 21.8, y: 1.7 },
      ],
      backDoorX: 7.0,
      chimney: { x: 8.7, z: 24.0 },
      doorMat: kit.std({ color: 0xe6e1d6, roughness: 0.5 }),
      hollow: { spec, far: far.g, mFar: far.m },
    });
    register();

    // Porch deck, posts & shed roof (collision: red-house-porch-*) — street side, so part of `far`
    const g = far.g;
    const m = far.m;
    const P = RED_HOUSE_PORCH;
    const pcx = (P.minX + P.maxX) / 2;
    const pcz = (P.minZ + P.maxZ) / 2;
    kit.addBox(g, P.maxX - P.minX, P.deckTop - P.deckMinY, P.maxZ - P.minZ, pcx, (P.deckMinY + P.deckTop) / 2, pcz, m(mats.deck));
    for (const px of [5.31, 8.69]) kit.addBox(g, 0.2, 2.8, 0.2, px, 1.4, 19.31, m(mats.trimWhite));
    const pr = kit.addBox(g, P.maxX - P.minX + 0.4, 0.12, 1.7, pcx, 2.95, pcz - 0.1, m(mats.shingle));
    pr.rotation.x = 0.22;
    kit.addBox(g, P.maxX - P.minX, 0.06, 0.06, pcx, 1.75, P.minZ + 0.1, m(mats.trimWhite), false);
    // Lattice skirt with a broken panel — the cat's way in
    kit.addBox(g, 1.6, P.deckMinY, 0.02, P.minX + 0.85, P.deckMinY / 2, P.minZ + 0.02, m(d.lattice), false, false);
    kit.addBox(g, 1.0, P.deckMinY, 0.02, P.maxX - 0.55, P.deckMinY / 2, P.minZ + 0.02, m(d.lattice), false, false);
    kit.addAO(pcx, pcz, 4.0, 2.0, 0.024, 0.7);
    // Day 2 fallback bed quilt under the Red House porch (hidden on Day 1)
    const porchBed = new THREE.Group();
    porchBed.position.set(7.0, 0, 19.9);
    porchBed.visible = false;
    const porchBedFallback = new THREE.Group();
    porchBed.add(porchBedFallback);
    kit.addBox(porchBedFallback, 0.82, 0.1, 0.62, 0, 0.05, 0, kit.std({ color: 0x8d4a3a, roughness: 0.92 }));
    kit.addBox(porchBedFallback, 0.54, 0.06, 0.42, 0.04, 0.11, -0.02, kit.std({ color: 0xd9c7a6, roughness: 0.95 }), false);
    kit.root.add(porchBed);
    kit.markDynamic(porchBed);
    void kit.loadBobModel('bed_porch_blanket', 'bed_pallet_quilt').then((model) => {
      if (!model) return;
      model.scale.set(0.76, 0.76, 0.76);
      porchBedFallback.removeFromParent();
      porchBed.add(model);
    });
    kit.onUpdate((st) => {
      porchBed.visible = st.day >= 2;
    });
    // Porch steps toward the sidewalk (visual)
    kit.addBox(kit.root, 1.1, 0.3, 0.3, 7.0, 0.15, 19.05, mats.deck);
    // Optional Layer 7 porch & facade dressing (detailGroup)
    void kit.loadBobModel('porch_boots', 'porch_clutter').then((model) => {
      if (!model) return;
      model.position.set(6.2, 0.95, 19.95);
      model.rotation.y = Math.PI;
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('porch_pumpkin', 'porch_clutter').then((model) => {
      if (!model) return;
      model.position.set(7.85, 0.95, 19.65);
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('porch_milk', 'porch_clutter').then((model) => {
      if (!model) return;
      model.position.set(6.25, 0, 18.85);
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('downspout', 'downspout').then((model) => {
      if (!model) return;
      model.position.set(f.maxX, 0, 20.9);
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('hose_bib', 'hose_bib').then((model) => {
      if (!model) return;
      model.position.set(f.maxX, 0, 26.2);
      kit.detailGroup.add(model);
    });
    // Woodpile out back
    const woodpileFallback = new THREE.Group();
    kit.root.add(woodpileFallback);
    kit.markDynamic(woodpileFallback);
    const logMat = kit.std({ color: 0x6b4a33, roughness: 0.9 });
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 6 - r; i++) {
        const log = kit.addCyl(woodpileFallback, 0.11, 0.11, 0.9, 5.2 + i * 0.23 + r * 0.11, 0.11 + r * 0.2, 27.9, logMat, 8);
        log.rotation.x = Math.PI / 2;
      }
    }
    void kit.loadBobModel('woodpile', 'woodpile').then((model) => {
      if (!model) return;
      model.position.set(5.8, 0, 27.9);
      kit.root.add(model);
      woodpileFallback.removeFromParent();
    });
    void kit.loadBobModel('adirondack_chair_red', 'adirondack_chair').then((model) => {
      if (!model) return;
      model.position.set(8.1, 0, 27.8);
      model.rotation.y = Math.PI + 0.3;
      kit.detailGroup.add(model);
    });
    void kit.loadBobModel('birdhouse', 'birdhouse').then((model) => {
      if (!model) return;
      model.position.set(1.6, 0, 28.0);
      model.rotation.y = 0.6;
      kit.detailGroup.add(model);
    });
  }

  // ---------- Laundromat (enterable via +X lint hatch, steam puffs from roof vent) ----------
  {
    const spec = LAUNDROMAT_INTERIOR;
    const { f, near, far, register } = setupHollowShell(kit, 'laundromat', spec, 0.6);

    buildFlatBlock(kit, {
      f,
      parent: near.g,
      m: near.m,
      wall: d.paintedBlock,
      street: '-z',
      shopWindows: [
        { x: 12.9, w: 2.0 },
        { x: 16.6, w: 2.0 },
      ],
      doorX: 14.75,
      backWindows: [
        { at: 13.0, y: 2.2, w: 1.6, h: 0.8, mat: d.coolWindow },
        { at: 16.4, y: 2.2, w: 1.6, h: 0.8, mat: d.coolWindow },
      ],
      sideSign: { text: 'LAUNDROMAT', opts: { fg: '#e8f4ff', bg: '#2f5f9a', glow: 0.7, font: 'Arial, Helvetica, sans-serif' }, w: 3.6, h: 0.6, y: 3.3, z: 23.5 },
      backDoorX: 15.0,
      hollow: { spec, far: far.g, mFar: far.m },
    });
    register();
    const ventX = 16.5;
    const ventZ = 25.2;
    kit.addCyl(near.g, 0.22, 0.22, 0.9, ventX, f.height + 0.45, ventZ, near.m(mats.darkMetal), 12);
    kit.addCyl(near.g, 0.34, 0.3, 0.12, ventX, f.height + 0.95, ventZ, near.m(mats.darkMetal), 12, false);
    const puffMat = kit.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xc8d2e0, map: kit.tex.glowTex, transparent: true, opacity: 0.3, depthWrite: false })
    );
    const puffGeo = kit.trackGeo(new THREE.PlaneGeometry(1, 1));
    const steam = new THREE.Group();
    kit.root.add(steam);
    kit.markDynamic(steam);
    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(puffGeo, puffMat);
      p.renderOrder = 5;
      steam.add(p);
      puffs.push(p);
    }
    kit.onUpdate((state, time) => {
      const wind = state.windIntensity;
      puffs.forEach((p, i) => {
        const t = (time * 0.35 + i / puffs.length) % 1;
        p.position.set(ventX + t * (0.6 + wind * 1.6), f.height + 1.1 + t * 1.8, ventZ + Math.sin(i * 2.3 + time) * 0.15);
        p.scale.setScalar(0.4 + t * 1.4);
        p.rotation.set(-0.6155, Math.PI / 4, 0, 'YXZ');
      });
      puffMat.opacity = 0.32 * (1 - state.rainIntensity * 0.4);
    });
    // Optional Layer 1 dressing: red cruiser leaning against Laundromat +X corner
    void kit.loadBobModel('bicycle_red', 'bicycle').then((model) => {
      if (!model) return;
      model.position.set(f.maxX + 0.28, 0, 25.0);
      model.rotation.y = Math.PI / 2;
      model.rotation.z = -0.14;
      kit.detailGroup.add(model);
    });
  }

  // ---------- Duplex + garden shed ----------
  {
    const f = F.duplex;
    const { g, m } = shell('duplex', f, 2.7);
    buildGableHouse(kit, {
      f,
      parent: g,
      m,
      siding: d.whiteSiding,
      street: '-z',
      ridgeH: 2.7,
      doorX: 21.8,
      frontWindows: [
        { at: 23.5, y: 1.8 },
        { at: 21.8, y: 3.9, h: 1.1 },
        { at: 25.2, y: 3.9, h: 1.1 },
      ],
      backWindows: [
        { at: 21.2, y: 1.7 },
        { at: 23.5, y: 1.7, mat: mats.darkGlass },
        { at: 25.8, y: 1.7 },
        { at: 21.8, y: 3.9, h: 1.1 },
        { at: 25.2, y: 3.9, h: 1.1 },
      ],
      sideWindows: [
        { at: 25.0, y: 1.7 },
        { at: 22.0, y: 1.7 },
        { at: 25.0, y: 3.9, h: 1.1 },
        { at: 22.0, y: 3.9, h: 1.1, mat: mats.darkGlass },
      ],
      chimney: { x: 23.5, z: 23.5 },
      roofMat: mats.shingle,
    });
    // Second front door for the other unit
    kit.addBox(g, 0.95, 2.1, 0.06, 25.2, 1.55, SOUTH_ROW_FRONT_Z - 0.03, m(mats.navyDoor), false);
    kit.addBox(g, 1.4, 0.24, 0.7, 25.2, 0.37, SOUTH_ROW_FRONT_Z - 0.35, m(mats.deck));
    // Garden shed (collision: duplex-shed)
    const sx = 23.8;
    const sz = 27.65;
    const shedG = new THREE.Group();
    shedG.name = 'DuplexShedShell';
    kit.root.add(shedG);
    const sm = (mat: THREE.Material) => kit.fade('duplex-shed', mat);
    kit.addBox(shedG, 2.4, 2.0, 1.4, sx, 1.0, sz, sm(d.weatheredWood));
    const roofOrigin = new THREE.Vector3(sx, 2.0, sz);
    const shedRoof = kit.createGableRoof(2.5, 1.5, 0.45, sm(d.weatheredWood), sm(mats.corrugated), sm(mats.trimWhite), roofOrigin);
    shedRoof.position.copy(roofOrigin);
    shedG.add(shedRoof);
    kit.addBox(shedG, 0.9, 1.7, 0.04, sx + 0.3, 0.85, sz + 0.72, sm(mats.darkTimber), false);
    kit.registerOccluderFade('duplex-shed', shedG, [
      { minX: 22.6, maxX: 25.0, minY: 0, maxY: 2.5, minZ: 26.95, maxZ: 28.35 },
    ]);
    kit.addAO(sx, sz, 3.0, 2.0, 0.032, 0.7);
  }

  // ---------- Corner shop ----------
  {
    const f = F.cornerShop;
    const { g, m } = shell('corner-shop', f, 0.6);
    buildFlatBlock(kit, {
      f,
      parent: g,
      m,
      wall: mats.brick,
      street: '-z',
      shopWindows: [
        { x: 31.5, w: 2.0 },
        { x: 34.8, w: 1.8 },
      ],
      doorX: 33.2,
      backWindows: [{ at: 31.6, y: 1.9 }],
      sideWindows: [{ at: 21.8, y: 1.9 }],
      awning: { mat: d.tealCanvas, depth: 1.1 },
      sideSign: { text: 'CORNER MART', opts: { fg: '#f6efd8', bg: '#2f6b66', glow: 0.55, font: 'Arial, Helvetica, sans-serif' }, w: 3.4, h: 0.6, y: 3.3, z: 24.2 },
      roofUnits: true,
      backDoorX: 34.6,
    });
    kit.addBarrel(35.6, 27.4, 0);
    kit.addShrub(30.6, 27.7, 0.7);
  }

  // ---------- White house (blue siding) ----------
  {
    const f = F.whiteHouse;
    const { g, m } = shell('white-house', f, 2.3);
    buildGableHouse(kit, {
      f,
      parent: g,
      m,
      siding: mats.blueSiding,
      street: '-z',
      ridgeH: 2.3,
      doorX: 41.0,
      frontWindows: [
        { at: 39.4, y: 1.7 },
        { at: 42.6, y: 1.7 },
      ],
      backWindows: [
        { at: 39.4, y: 1.7 },
        { at: 42.6, y: 1.7 },
        { at: 41.0, y: 3.7, h: 1.0 },
      ],
      sideWindows: [
        { at: 25.1, y: 1.7 },
        { at: 22.1, y: 1.7 },
        { at: 23.6, y: 3.7, h: 1.0, mat: mats.darkGlass },
      ],
      backDoorX: 41.0,
      chimney: { x: 39.2, z: 22.4 },
      doorMat: kit.std({ color: 0xb8402e, roughness: 0.45 }),
    });
    kit.addHydrangeaCluster(kit.root, 42.4, 0.25, 27.0, 4, 1.2, mats.hydrangea);
    kit.addSpruce(45.4, 27.4, 5.0);
  }

  // Front walks from the sidewalk to each street door, and wall-base AO on the back faces
  const walkMat = mats.stepStone;
  for (const x of [-37.5, -24.0, -8.5, -0.25, 14.75, 21.8, 25.2, 33.2, 41.0]) {
    kit.addPlane(kit.root, 1.1, 1.45, x, 0.014, 19.75, walkMat);
  }
  for (const k of ['postOffice', 'greyHouse', 'diner', 'sageHouse', 'redHouse', 'laundromat', 'duplex', 'cornerShop', 'whiteHouse'] as const) {
    const f = F[k];
    kit.addWallAO(f.minX, SOUTH_ROW_BACK_Z + 0.04, f.maxX, 0.7);
  }
  // Lot-line shrubs give each back yard its own pocket without blocking the cat
  for (const [x, z, s] of [
    [-30.5, 27.8, 0.8],
    [-19.6, 27.6, 0.9],
    [-4.0, 27.9, 0.75],
    [3.5, 27.6, 0.8],
    [10.5, 27.9, 0.85],
    [19.0, 27.7, 0.7],
    [28.5, 27.6, 0.9],
    [37.0, 27.8, 0.75],
  ] as [number, number, number][]) {
    kit.addShrub(x, z, s);
  }
}
