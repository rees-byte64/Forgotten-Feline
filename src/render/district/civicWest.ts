import * as THREE from 'three';
import {
  FIRE_ENGINE,
  FIREHALL_BAYS,
  HARBOUR_STREET_FOOTPRINTS as F,
  POLICE_CRUISER,
  POLICE_INTERIOR,
} from '../../world/harbourStreet';
import { gapRects, innerRect, wallSlabs } from '../../world/interiors';
import { buildInterior } from './interiors';
import { isOccludedByBox } from '../occlusion';
import type { TownKit } from '../townKit';
import { addSign, districtMats, windowFor, type MatMap } from './archetypes';

/** West end of Harbour Street: police station (with cruiser) and the firehall. */
export function buildCivicWest(kit: TownKit): void {
  buildPoliceStation(kit);
  buildFirehall(kit);
}

function buildPoliceStation(kit: TownKit): void {
  const { root, mats, addBox, addCyl } = kit;
  const d = districtMats(kit);
  const f = F.police;
  const g = new THREE.Group();
  g.name = 'Interior:police:near';
  root.add(g);
  const far = new THREE.Group();
  far.name = 'Interior:police:far';
  root.add(far);
  const contents = new THREE.Group();
  contents.name = 'Interior:police:contents';
  root.add(contents);
  const m: MatMap = (mat) => kit.fade('police', mat);
  const mFar: MatMap = (mat) => kit.fade('police-far', mat);
  const cx = (f.minX + f.maxX) / 2;
  const cz = (f.minZ + f.maxZ) / 2;
  const w = f.maxX - f.minX;
  const dep = f.maxZ - f.minZ;
  const H = f.height;
  const stoneH = 3.4;

  // Hollow rusticated stone ground floor from POLICE_INTERIOR wall slabs
  for (const sl of wallSlabs(POLICE_INTERIOR)) {
    const isNear = sl.face === '+z' || sl.face === '+x';
    const target = isNear ? g : far;
    const mapMat = isNear ? m : mFar;
    const sw = sl.maxX - sl.minX;
    const sd = sl.maxZ - sl.minZ;
    const sx = (sl.minX + sl.maxX) / 2;
    const sz = (sl.minZ + sl.maxZ) / 2;
    addBox(target, sw, stoneH, sd, sx, stoneH / 2, sz, mapMat(d.policeStone));
    addBox(target, sw + 0.08, 0.45, sd + 0.08, sx, 0.22, sz, mapMat(mats.foundation), false);
  }
  // Lintel above the +X cat-only louver gap (y = 0.56..stoneH)
  for (const gr of gapRects(POLICE_INTERIOR)) {
    const lintelY = gr.gap.lintelY ?? 0.56;
    const lh = stoneH - lintelY;
    addBox(g, gr.maxX - gr.minX, lh, gr.maxZ - gr.minZ, (gr.minX + gr.maxX) / 2, lintelY + lh / 2, (gr.minZ + gr.maxZ) / 2, m(d.policeStone));
  }
  // Solid brick upper storey sits in the near group (fades when inside)
  addBox(g, w, H - stoneH, dep, cx, stoneH + (H - stoneH) / 2, cz, m(d.policeBrick));
  // String course & cornice on the camera-facing faces
  const cop = m(mats.coping);
  for (const y of [stoneH + 0.02, H - 0.05]) {
    addBox(g, w + 0.16, 0.18, 0.14, cx, y, f.maxZ + 0.05, cop, false);
    addBox(g, 0.14, 0.18, dep + 0.16, f.maxX + 0.05, y, cz, cop, false);
  }
  // Flat roof, parapet & coping
  addBox(g, w - 0.2, 0.04, dep - 0.2, cx, H + 0.02, cz, m(mats.roofTar), false, true);
  for (const [bw, bd, bx, bz] of [
    [w, 0.22, cx, f.maxZ - 0.11],
    [w, 0.22, cx, f.minZ + 0.11],
    [0.22, dep, f.maxX - 0.11, cz],
    [0.22, dep, f.minX + 0.11, cz],
  ] as [number, number, number, number][]) {
    addBox(g, bw, 0.5, bd, bx, H + 0.25, bz, m(d.policeBrick));
    addBox(g, bw + 0.08, 0.08, bd + 0.08, bx, H + 0.54, bz, cop, false);
  }
  // Rooftop HVAC & radio mast
  const polHvacFallback = new THREE.Group();
  g.add(polHvacFallback);
  kit.markDynamic(polHvacFallback);
  addBox(polHvacFallback, 1.6, 0.9, 1.2, cx - 2.5, H + 0.45, cz - 1.5, m(mats.hvac));
  void kit.loadBobModel('rooftop_hvac', 'rooftop_hvac').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
      }
    });
    model.position.set(cx - 2.5, H, cz - 1.5);
    g.add(model);
    polHvacFallback.removeFromParent();
  });
  void kit.loadBobModel('satellite_dish', 'satellite_dish').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
      }
    });
    model.position.set(cx + 2.2, H, cz + 1.4);
    model.rotation.y = -0.65;
    g.add(model);
  });
  addCyl(g, 0.05, 0.07, 4.2, f.maxX - 1.6, H + 2.1, f.minZ + 1.6, m(mats.darkMetal), 6);
  for (let i = 0; i < 3; i++) {
    addBox(g, 0.9 - i * 0.2, 0.04, 0.04, f.maxX - 1.6, H + 1.5 + i * 0.9, f.minZ + 1.6, m(mats.darkMetal), false);
  }
  const mastLight = addBox(g, 0.1, 0.1, 0.1, f.maxX - 1.6, H + 4.25, f.minZ + 1.6, m(d.redLamp), false, false);
  mastLight.castShadow = false;

  // Windows — front (+z) and east (+x) faces
  let wi = 0;
  for (const x of [-30.0, -28.4, -23.6, -22.0]) {
    kit.addCasedWindow(g, x, 1.85, f.maxZ, 1.0, 1.6, '+z', m(windowFor(kit, wi++)), cop);
  }
  for (const x of [-30.0, -28.0, -26.0, -24.0, -22.0]) {
    kit.addCasedWindow(g, x, 5.3, f.maxZ, 1.0, 1.7, '+z', m(windowFor(kit, wi++)), cop);
  }
  for (const z of [6.0, 3.6, 1.2, -1.0]) {
    if (z > 0) kit.addCasedWindow(g, f.maxX, 1.85, z, 1.0, 1.6, '+x', m(windowFor(kit, wi++)), cop);
    kit.addCasedWindow(g, f.maxX, 5.3, z, 1.0, 1.7, '+x', m(windowFor(kit, wi++)), cop);
  }

  // Entrance portico: pilasters, entablature, double doors, POLICE plaque
  for (const px of [-27.05, -24.95]) {
    addBox(g, 0.34, 2.85, 0.3, px, 0.45 + 1.42, f.maxZ + 0.15, cop);
  }
  addBox(g, 2.6, 0.42, 0.42, cx, 3.52, f.maxZ + 0.2, cop);
  addBox(g, 1.55, 2.4, 0.06, cx, 0.45 + 1.2, f.maxZ + 0.03, m(mats.navyDoor), false);
  addBox(g, 0.02, 2.3, 0.07, cx, 0.45 + 1.2, f.maxZ + 0.06, m(mats.coping), false);
  addBox(g, 1.4, 0.4, 0.04, cx, 2.95, f.maxZ + 0.05, m(mats.warmWindow), false, false);
  addSign(kit, g, 'POLICE', { fg: '#f3f1ea', bg: '#1d2b4a', border: '#c9b37a', glow: 0.55 }, cx, 3.52, f.maxZ + 0.42, 1.9, 0.36, '+z', m);

  // Granite stoop & bottom tread (collision: police-steps / police-steps-tread)
  addBox(root, 2.0, 0.45, 0.75, cx, 0.225, 7.975, mats.stone);
  addBox(root, 2.0, 0.22, 0.3, cx, 0.11, 8.5, mats.stone);
  kit.addAO(cx, 8.2, 2.8, 1.6, 0.032, 0.6);

  // Blue door globes on iron brackets — attached to near group `g` so they hide with the front wall indoors
  const globeMat = kit.lampBulbMat('lamp-police-globes');
  const globeGeo = kit.trackGeo(new THREE.SphereGeometry(0.17, 14, 10));
  for (const gx of [-27.4, -24.6]) {
    addBox(g, 0.05, 0.05, 0.35, gx, 2.62, f.maxZ + 0.17, m(mats.darkMetal), false);
    addCyl(g, 0.03, 0.03, 0.22, gx, 2.5, f.maxZ + 0.34, m(mats.darkMetal), 6, false);
    const globe = new THREE.Mesh(globeGeo, globeMat);
    globe.position.set(gx, 2.3, f.maxZ + 0.34);
    g.add(globe);
    kit.addReflection(gx, 2.3, f.maxZ + 0.34, 0x7aa6ff, 0.35, 0.6, 'lamp-police-globes', 1.4);
  }

  // Flagpole with a waving flag (collision: police-flagpole)
  addCyl(root, 0.2, 0.24, 0.3, -30.07, 0.15, 8.12, mats.stone, 10);
  addCyl(root, 0.045, 0.065, 7.5, -30.07, 3.75, 8.12, mats.trimWhite, 8);
  const flagTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#c8202a';
    ctx.fillRect(0, 0, 128, 64);
    ctx.fillStyle = '#f2efe8';
    ctx.fillRect(32, 0, 64, 64);
    // Simple stylised maple leaf
    ctx.fillStyle = '#c8202a';
    ctx.beginPath();
    const pts = [
      [64, 10], [69, 22], [77, 18], [74, 32], [84, 28], [80, 38], [88, 40], [74, 48],
      [76, 54], [66, 50], [66, 60], [62, 60], [62, 50], [52, 54], [54, 48], [40, 40],
      [48, 38], [44, 28], [54, 32], [51, 18], [59, 22],
    ];
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    kit.trackTexture(t);
    return t;
  })();
  const flagPivot = new THREE.Group();
  flagPivot.position.set(-30.07, 7.05, 8.12);
  root.add(flagPivot);
  const flagGeo = kit.trackGeo(new THREE.PlaneGeometry(1.4, 0.7, 8, 1));
  flagGeo.translate(0.72, 0, 0);
  const flag = new THREE.Mesh(flagGeo, kit.std({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.castShadow = true;
  flagPivot.add(flag);
  kit.markDynamic(flagPivot);
  const flagPos = flagGeo.attributes.position as THREE.BufferAttribute;
  const flagBaseX = Float32Array.from({ length: flagPos.count }, (_, i) => flagPos.getX(i));
  kit.onUpdate((state, time) => {
    const wind = 0.35 + state.windIntensity * 0.65;
    flagPivot.rotation.y = -0.5 + Math.sin(time * 0.7) * 0.18 * wind;
    for (let i = 0; i < flagPos.count; i++) {
      const x = flagBaseX[i];
      flagPos.setZ(i, Math.sin(x * 4.2 - time * (3 + wind * 4)) * 0.09 * wind * (x / 1.4));
    }
    flagPos.needsUpdate = true;
  });

  // Planting either side of the stoop
  kit.addShrub(-23.3, 8.0, 0.75);
  kit.addShrub(-22.0, 7.95, 0.7);
  kit.addShrub(-28.6, 7.95, 0.7);
  kit.addWallAO(f.minX, f.maxZ + 0.04, f.maxX, 0.8);

  // Parked police cruiser — crawl-under spot (collision: police-cruiser-*)
  kit.buildHatchback(root, POLICE_CRUISER.x, POLICE_CRUISER.z, { paint: 0x1a2130, police: true });
  kit.addAO(POLICE_CRUISER.x, POLICE_CRUISER.z, 5.6, 2.9, 0.033, 0.85);

  kit.addAO(f.maxX + 0.3, POLICE_INTERIOR.gaps[0].at, 0.9, 1.3, 0.026, 0.8);
  buildInterior(kit, POLICE_INTERIOR, contents);
  kit.registerInterior({
    buildingId: POLICE_INTERIOR.buildingId,
    near: g,
    nearKey: 'police',
    far,
    farKey: 'police-far',
    contents,
    occluders: [
      { minX: f.minX, maxX: f.maxX, minY: 0, maxY: H + 0.6, minZ: f.minZ, maxZ: f.maxZ },
    ],
    inner: innerRect(POLICE_INTERIOR),
    roofY: H + 0.6,
  });
}

function buildFirehall(kit: TownKit): void {
  const { root, mats, addBox, addCyl } = kit;
  const d = districtMats(kit);
  const f = F.firehall;
  const B = FIREHALL_BAYS;
  const H = f.height;
  const cx = (f.minX + f.maxX) / 2;
  const cz = (f.minZ + f.maxZ) / 2;
  const w = f.maxX - f.minX;
  const dep = f.maxZ - f.minZ;

  // ---------- Far shell: west & back walls (solid inside, 80% transparent when occluded from outside) ----------
  const farGroup = new THREE.Group();
  farGroup.name = 'FirehallFarShell';
  root.add(farGroup);
  const farBrick = kit.fade('firehall-far', d.fireBrick);
  addBox(farGroup, 0.4, H, dep, f.minX + 0.2, H / 2, cz, farBrick);
  addBox(farGroup, w, H, 0.4, cx, H / 2, f.minZ + 0.2, farBrick);
  addBayFloor(kit, B, d);
  // Lockers and turnout gear along the back wall (swapped to 6x Bob bay_fire_locker)
  const lockerFallback = new THREE.Group();
  root.add(lockerFallback);
  kit.markDynamic(lockerFallback);
  const lockerMat = kit.std({ color: 0x8a1f1c, roughness: 0.45, metalness: 0.4 });
  for (let i = 0; i < 6; i++) {
    const lx = -44.0 + i * 0.62;
    addBox(lockerFallback, 0.58, 1.9, 0.45, lx, 0.95, -3.35, lockerMat);
    addBox(lockerFallback, 0.04, 0.12, 0.02, lx + 0.2, 1.1, -3.12, mats.trimWhite, false, false);
    const coat = addBox(lockerFallback, 0.45, 0.8, 0.22, lx, 1.4, -3.0, d.safetyYellow);
    coat.castShadow = true;
    addBox(lockerFallback, 0.45, 0.1, 0.23, lx, 1.12, -3.0, mats.trimWhite, false, false);
  }
  void kit.loadBobModel('bay_fire_locker', 'bay_fire_locker').then((model) => {
    if (!model) return;
    for (let i = 0; i < 6; i++) {
      const l = model.clone(true);
      l.position.set(-44.0 + i * 0.62, 0, -3.35);
      root.add(l);
    }
    lockerFallback.removeFromParent();
  });
  // Hose reel (collision: firehall-hose-reel)
  const hoseGroup = new THREE.Group();
  hoseGroup.position.set(-36.3, 0, -3.1);
  root.add(hoseGroup);
  const hoseFallback = new THREE.Group();
  hoseGroup.add(hoseFallback);
  const reel = addCyl(hoseFallback, 0.52, 0.52, 1.1, 0, 0.58, 0, d.fireRed, 18);
  reel.rotation.z = Math.PI / 2;
  const hose = new THREE.Mesh(kit.trackGeo(new THREE.TorusGeometry(0.44, 0.09, 8, 20)), kit.std({ color: 0xd8cfb6, roughness: 0.8 }));
  hose.rotation.y = Math.PI / 2;
  hose.position.set(0, 0.58, 0);
  hoseFallback.add(hose);
  kit.markDynamic(hoseGroup);
  void kit.loadBobModel('fire_hose_rack', 'fire_hose_rack').then((model) => {
    if (!model) return;
    hoseFallback.removeFromParent();
    hoseGroup.add(model);
  });
  // Reflective safety cones flanking bay apron piers (non-blocking visual dressing)
  void kit.loadBobModel('fire_cone', 'fire_cone').then((model) => {
    if (!model) return;
    model.position.set(-40.15, 0, 7.68);
    kit.detailGroup.add(model);
    const cone2 = model.clone(true);
    cone2.position.set(-34.1, 0, 7.68);
    kit.detailGroup.add(cone2);
  });
  // Crew bench along the east wall (collision: firehall-bench, top 0.48, swapped to Bob bay_crew_bench)
  const benchFallback = new THREE.Group();
  root.add(benchFallback);
  kit.markDynamic(benchFallback);
  addBox(benchFallback, 0.56, 0.07, 2.2, -34.2, 0.445, 1.1, mats.timber);
  for (const lz of [0.15, 2.05]) addBox(benchFallback, 0.5, 0.41, 0.07, -34.2, 0.205, lz, mats.darkTimber);
  addBox(benchFallback, 0.06, 0.55, 2.1, -33.94, 0.8, 1.1, mats.timber, false);
  // Boots under the bench
  for (const bz of [0.6, 1.0]) addBox(benchFallback, 0.3, 0.32, 0.14, -34.8, 0.16, bz, mats.darkTimber);
  void kit.loadBobModel('bay_crew_bench', 'bay_crew_bench').then((model) => {
    if (!model) return;
    model.position.set(-34.2, 0, 1.1);
    root.add(model);
    benchFallback.removeFromParent();
  });
  // Floor safety lines & drain
  for (const lx of [-43.9, -40.2, -38.2, -34.6]) {
    addFloorLine(kit, lx, -3.4, 7.5, d.safetyYellow);
  }
  kit.addGrate(-39.2, 3.0);
  // Pendant work lights over each bay
  const pendantMat = kit.std({ color: 0xfff0d0, emissive: 0xffe2b0, emissiveIntensity: 2.2, roughness: 0.3 });
  for (const [px, pz] of [
    [-42.0, 4.5],
    [-42.0, -0.5],
    [-36.4, 4.5],
    [-36.4, -0.5],
  ] as [number, number][]) {
    addCyl(root, 0.01, 0.01, 1.3, px, 5.4, pz, mats.darkMetal, 4, false);
    addBox(root, 0.9, 0.06, 0.22, px, 4.72, pz, pendantMat, false, false);
  }
  const bayGlow = new THREE.Mesh(kit.trackGeo(new THREE.PlaneGeometry(1, 1)), kit.additive(0xffd9a0, kit.tex.glowTex, 0.18));
  bayGlow.rotation.x = -Math.PI / 2;
  bayGlow.scale.set(10, 10, 1);
  bayGlow.position.set(-39.2, 0.035, 2.0);
  bayGlow.renderOrder = 2;
  root.add(bayGlow);

  // ---------- Fadeable shell: east wall, front piers & header, roof ----------
  const g = new THREE.Group();
  g.name = 'FirehallShell';
  root.add(g);
  const m: MatMap = (mat) => kit.fade('firehall', mat);
  const brick = m(d.fireBrick);
  const cop = m(mats.coping);
  const trim = m(mats.trimWhite);
  addBox(g, 0.4, H, dep, f.maxX - 0.2, H / 2, cz, brick);
  addBox(g, 0.6, H, 0.7, -39.2, H / 2, 7.25, brick);
  addBox(g, w, H - B.doorTop, 0.4, cx, B.doorTop + (H - B.doorTop) / 2, 7.4, brick);
  // Stone lintels & door frames
  addBox(g, w + 0.1, 0.24, 0.12, cx, B.doorTop + 0.12, f.maxZ + 0.04, cop, false);
  for (const [x0, x1] of [
    [B.minX, -39.5],
    [-38.9, B.maxX],
  ] as [number, number][]) {
    const dw = x1 - x0;
    const dcx = (x0 + x1) / 2;
    addBox(g, 0.12, B.doorTop, 0.1, x0 + 0.06, B.doorTop / 2, f.maxZ + 0.04, trim, false);
    addBox(g, 0.12, B.doorTop, 0.1, x1 - 0.06, B.doorTop / 2, f.maxZ + 0.04, trim, false);
    // Rolled-up door drum with the bottom slats showing
    const drum = addCyl(g, 0.32, 0.32, dw - 0.2, dcx, B.doorTop - 0.35, 7.05, m(mats.door), 14);
    drum.rotation.z = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      addBox(g, dw - 0.25, 0.12, 0.05, dcx, B.doorTop - 0.75 - i * 0.14, 7.12, m(mats.door), false);
    }
    // Windows in the header above each door
    for (let k = 0; k < 3; k++) {
      const wx = x0 + dw * ((k + 0.5) / 3);
      kit.addCasedWindow(g, wx, 5.45, 7.6, 0.75, 0.6, '+z', m(mats.warmWindow), trim);
    }
  }
  addSign(kit, g, 'HARBOUR FIRE HALL', { fg: '#f2d48a', bg: '#3a1210', border: '#f2d48a', glow: 0.5 }, cx, 4.78, f.maxZ + 0.08, 5.6, 0.62, '+z', m);
  // Stepped parapet with a raised centre and date stone
  addBox(g, w, 0.04, dep, cx, H + 0.02, cz, m(mats.roofTar), false, true);
  for (const [bw, bd, bx, bz, bh] of [
    [w, 0.24, cx, f.maxZ - 0.12, 0.55],
    [w, 0.24, cx, f.minZ + 0.12, 0.55],
    [0.24, dep, f.maxX - 0.12, cz, 0.55],
    [0.24, dep, f.minX + 0.12, cz, 0.55],
    [3.4, 0.24, cx, f.maxZ - 0.12, 1.3],
  ] as [number, number, number, number, number][]) {
    addBox(g, bw, bh, bd, bx, H + bh / 2, bz, brick);
    addBox(g, bw + 0.08, 0.08, bd + 0.08, bx, H + bh + 0.04, bz, cop, false);
  }
  addBox(g, 1.1, 0.5, 0.06, cx, H + 0.7, f.maxZ + 0.02, cop, false);
  // East wall windows & side door
  for (const z of [5.4, 2.4, -0.6]) {
    kit.addCasedWindow(g, f.maxX, 2.6, z, 1.0, 1.5, '+x', m(mats.warmWindow), trim);
  }
  addBox(g, 0.06, 2.1, 0.95, f.maxX + 0.03, 1.05, -2.6, m(mats.door), false);
  // Roof vents (swapped to Bob rooftop_hvac & wind-spinning rooftop_whirlybird, synced to firehall fade)
  const fhRoofFallback = new THREE.Group();
  g.add(fhRoofFallback);
  kit.markDynamic(fhRoofFallback);
  addCyl(fhRoofFallback, 0.3, 0.3, 0.5, cx + 2.5, H + 0.25, cz - 2, m(mats.darkMetal), 10);
  addBox(fhRoofFallback, 1.4, 0.8, 1.1, cx - 3, H + 0.4, cz - 2.5, m(mats.hvac));
  void Promise.all([
    kit.loadBobModel('rooftop_hvac', 'rooftop_hvac'),
    kit.loadBobModel('rooftop_whirlybird', 'rooftop_whirlybird'),
  ]).then(([hvac, whirly]) => {
    if (!hvac || !whirly) return;
    hvac.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
      }
    });
    hvac.position.set(cx - 3, H, cz - 2.5);
    let turbine: THREE.Object3D | null = null;
    whirly.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
        if (child.name === 'turbine') turbine = child;
      }
    });
    whirly.position.set(cx + 2.5, H, cz - 2);
    g.add(hvac, whirly);
    fhRoofFallback.removeFromParent();
    kit.onUpdate((st, time) => {
      if (turbine) turbine.rotation.y = time * (1.2 + st.windIntensity * 4.5);
    });
  });

  const firehallBox = { minX: f.minX, maxX: f.maxX, minY: 0, maxY: H + 1.35, minZ: f.minZ, maxZ: f.maxZ };
  const insideFirehall = (st: { cat: { insideBuildings: string[] } }) => st.cat.insideBuildings.includes('firehall');
  const firehallOccluded = (st: { cat: { x: number; y: number; z: number } }) =>
    isOccludedByBox(st.cat.x, st.cat.y + 0.2, st.cat.z, firehallBox, 0.55);

  kit.registerFade({
    key: 'firehall',
    group: g,
    minAlpha: 0.12,
    targetAlpha: (st) => (insideFirehall(st) ? 0.12 : firehallOccluded(st) ? 0.2 : 1.0),
    hideWhenFaded: true,
    hideIf: insideFirehall,
    isActive: (st) => insideFirehall(st) || firehallOccluded(st),
  });
  kit.registerFade({
    key: 'firehall-far',
    group: farGroup,
    minAlpha: 0.2,
    hideWhenFaded: false,
    isActive: (st) => !insideFirehall(st) && firehallOccluded(st),
  });

  // Bay lamp on the centre pier — synced to lamp-firehall-bays
  addBox(root, 0.06, 0.06, 0.42, -39.2, 4.62, 7.82, mats.darkMetal, false);
  const shade = new THREE.Mesh(kit.trackGeo(new THREE.ConeGeometry(0.22, 0.18, 14, 1, true)), mats.enamelGreen);
  shade.position.set(-39.2, 4.55, 8.02);
  root.add(shade);
  const bulb = new THREE.Mesh(kit.trackGeo(new THREE.SphereGeometry(0.09, 10, 8)), kit.lampBulbMat('lamp-firehall-bays'));
  bulb.position.set(-39.2, 4.46, 8.02);
  root.add(bulb);
  kit.addReflection(-39.2, 4.46, 8.02, 0xffb35a, 0.7, 0.75, 'lamp-firehall-bays', 2.0);

  // ---------- Hose-drying tower ----------
  const t = F.hoseTower;
  const tcx = (t.minX + t.maxX) / 2;
  const tcz = (t.minZ + t.maxZ) / 2;
  const tw = t.maxX - t.minX;
  const tg = new THREE.Group();
  tg.name = 'HoseTowerShell';
  root.add(tg);
  const tm: MatMap = (mat) => kit.fade('hose-tower', mat);
  addBox(tg, tw, t.height, tw, tcx, t.height / 2, tcz, tm(d.fireBrick));
  for (const y of [H + 0.1, 9.0, t.height - 1.6]) {
    addBox(tg, tw + 0.12, 0.16, tw + 0.12, tcx, y, tcz, tm(mats.coping), false);
  }
  for (const y of [7.8, 10.2]) {
    kit.addCasedWindow(tg, tcx, y, t.maxZ, 0.55, 0.9, '+z', tm(mats.darkGlass), tm(mats.coping));
    kit.addCasedWindow(tg, t.maxX, y, tcz, 0.55, 0.9, '+x', tm(mats.darkGlass), tm(mats.coping));
  }
  // Louvred belfry & pyramid cap with a siren horn
  for (let i = 0; i < 4; i++) {
    addBox(tg, tw - 0.5, 0.06, 0.08, tcx, t.height - 1.3 + i * 0.25, t.maxZ + 0.02, tm(mats.darkTimber), false);
    addBox(tg, 0.08, 0.06, tw - 0.5, t.maxX + 0.02, t.height - 1.3 + i * 0.25, tcz, tm(mats.darkTimber), false);
  }
  const cap = new THREE.Mesh(kit.trackGeo(new THREE.ConeGeometry(tw * 0.82, 1.9, 4)), tm(mats.shingle));
  cap.rotation.y = Math.PI / 4;
  cap.position.set(tcx, t.height + 0.95, tcz);
  cap.castShadow = true;
  tg.add(cap);
  addCyl(tg, 0.04, 0.04, 1.1, tcx, t.height + 2.3, tcz, tm(mats.darkMetal), 6);
  const horn = addCyl(tg, 0.2, 0.06, 0.4, tcx + 0.2, t.height + 2.75, tcz, tm(mats.darkMetal), 10);
  horn.rotation.z = Math.PI / 2;
  kit.registerOccluderFade('hose-tower', tg, [
    { minX: t.minX, maxX: t.maxX, minY: 0, maxY: t.height + 2.8, minZ: t.minZ, maxZ: t.maxZ },
  ]);

  // ---------- Fire engine (collision: fire-engine-*) ----------
  buildFireEngine(kit);

  // Sidewalk hydrant (collision: firehall-hydrant)
  const hx = -37.52;
  const hz = 9.18;
  const hydrantFallback = new THREE.Group();
  root.add(hydrantFallback);
  kit.markDynamic(hydrantFallback);
  addCyl(hydrantFallback, 0.15, 0.17, 0.6, hx, 0.3, hz, d.fireRed, 12);
  addCyl(hydrantFallback, 0.17, 0.15, 0.12, hx, 0.66, hz, d.fireRed, 12);
  addCyl(hydrantFallback, 0.06, 0.06, 0.12, hx, 0.76, hz, d.chrome, 8);
  for (const s of [-1, 1]) {
    const nozzle = addCyl(hydrantFallback, 0.06, 0.06, 0.16, hx + s * 0.2, 0.42, hz, d.chrome, 8);
    nozzle.rotation.z = Math.PI / 2;
  }
  void kit.loadBobModel('fire_hydrant', 'fire_hydrant').then((model) => {
    if (!model) return;
    model.position.set(hx, 0, hz);
    root.add(model);
    hydrantFallback.removeFromParent();
  });
  kit.addAO(hx, hz, 0.8, 0.8, 0.032, 0.6);
  kit.addWallAO(f.minX, f.maxZ + 0.04, f.maxX, 0.7);
}

function addBayFloor(kit: TownKit, B: typeof FIREHALL_BAYS, d: ReturnType<typeof districtMats>): void {
  kit.addPlane(kit.root, B.maxX - B.minX, B.maxZ - B.minZ, (B.minX + B.maxX) / 2, 0.025, (B.minZ + B.maxZ) / 2, d.concreteFloor);
}

function addFloorLine(kit: TownKit, x: number, z0: number, z1: number, mat: THREE.Material): void {
  kit.addPlane(kit.root, 0.1, z1 - z0, x, 0.03, (z0 + z1) / 2, mat);
}

function buildFireEngine(kit: TownKit): void {
  const { addBox, addCyl, mats } = kit;
  const d = districtMats(kit);
  const v = FIRE_ENGINE;
  const g = new THREE.Group();
  g.position.set(v.x, 0, v.z);
  kit.root.add(g);
  const fallback = new THREE.Group();
  g.add(fallback);
  const hw = v.halfWidth;
  const L = v.halfLength;
  const red = d.fireRed;
  const bodyBottom = v.chassisMinY + 0.1;

  // Cab (front, +Z) and apparatus body
  const cabZ0 = 2.0;
  addBox(fallback, hw * 2, 2.2, L - cabZ0, 0, bodyBottom + 1.1, (cabZ0 + L) / 2, red);
  addBox(fallback, hw * 2, 2.0, L + cabZ0 - 0.1, 0, bodyBottom + 1.0, (-L + cabZ0 - 0.1) / 2, red);
  // Windscreen & side windows
  addBox(fallback, hw * 2 - 0.3, 0.85, 0.04, 0, bodyBottom + 1.6, L + 0.02, mats.darkGlass, false, false);
  for (const s of [-1, 1]) {
    addBox(fallback, 0.04, 0.75, 1.5, s * (hw + 0.01), bodyBottom + 1.6, (cabZ0 + L) / 2 + 0.2, mats.darkGlass, false, false);
    // White stripe & compartment roll-doors
    addBox(fallback, 0.02, 0.14, L * 2 - 0.1, s * (hw + 0.012), bodyBottom + 0.55, 0, d.whitePaint, false, false);
    for (let k = 0; k < 3; k++) {
      const cz = -L + 0.6 + k * 1.95 + 0.9;
      addBox(fallback, 0.03, 1.25, 1.7, s * (hw + 0.015), bodyBottom + 1.3, cz, d.chrome, false, false);
      for (let r = 0; r < 6; r++) {
        addBox(fallback, 0.035, 0.02, 1.66, s * (hw + 0.02), bodyBottom + 0.75 + r * 0.2, cz, mats.darkMetal, false, false);
      }
    }
  }
  // Chrome bumper, grille, headlights & light bar
  addBox(fallback, hw * 2 + 0.1, 0.3, 0.2, 0, bodyBottom + 0.1, L + 0.1, d.chrome, false);
  addBox(fallback, 1.2, 0.5, 0.04, 0, bodyBottom + 0.6, L + 0.02, d.chrome, false, false);
  for (const s of [-1, 1]) {
    addBox(fallback, 0.28, 0.2, 0.05, s * 0.85, bodyBottom + 0.6, L + 0.03, kit.std({ color: 0xf4f2e8, emissive: 0xfff2d0, emissiveIntensity: 0.4 }), false, false);
  }
  addBox(fallback, 1.9, 0.14, 0.32, 0, bodyBottom + 2.28, L - 0.5, d.redLamp, false, false);
  // Ladder on the roof
  for (const s of [-0.45, 0.45]) addBox(fallback, 0.07, 0.1, L * 2 - 0.6, s, v.roofY - 0.05, -0.4, d.chrome, false);
  for (let i = 0; i < 18; i++) addBox(fallback, 0.84, 0.04, 0.04, 0, v.roofY - 0.05, -L + 0.5 + i * 0.4, d.chrome, false, false);
  // Hose bed & rear step
  addBox(fallback, hw * 2 - 0.3, 0.12, 2.2, 0, bodyBottom + 2.06, -L + 1.3, mats.darkMetal, false);
  addBox(fallback, hw * 2, 0.08, 0.35, 0, bodyBottom + 0.05, -L - 0.12, d.chrome, false);
  // Wheels (6) with dark arches
  const tireGeo = kit.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 18));
  const hubGeo = kit.trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.38, 10));
  for (const a of v.axles) {
    for (const s of [-1, 1]) {
      const tire = new THREE.Mesh(tireGeo, d.tire);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(s * (hw - 0.15), 0.5, a);
      tire.castShadow = true;
      fallback.add(tire);
      const hub = new THREE.Mesh(hubGeo, d.chrome);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(s * (hw - 0.14), 0.5, a);
      fallback.add(hub);
      addBox(fallback, 0.04, 0.2, 1.2, s * (hw + 0.02), bodyBottom + 0.02, a, mats.darkMetal, false, false);
    }
  }
  // Keep fallback out of static batching so the async Bob GLB swap replaces it cleanly.
  kit.markDynamic(g);
  void kit.loadBobModel('fire_engine', 'fire_engine').then((model) => {
    if (!model) return;
    // Bob +Y (cab front) exports to glTF -Z; rotate 180 deg to face +Z (Harbour Street).
    model.rotation.y = Math.PI;
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
      if (child.name === 'headlights') {
        child.material.emissive.setHex(0xfff2d0);
        child.material.emissiveIntensity = 1.6;
        child.castShadow = false;
      } else if (child.name === 'light_bar') {
        child.material.emissive.setHex(0xff2a1a);
        child.material.emissiveIntensity = 1.5;
        child.castShadow = false;
      } else if (child.name === 'amber_markers') {
        child.material.emissive.setHex(0xffa82e);
        child.material.emissiveIntensity = 1.4;
        child.castShadow = false;
      } else if (child.name === 'brass_fx') {
        child.material.color.setHex(0xc49a48);
        child.material.roughness = 0.28;
        child.material.metalness = 0.92;
      } else if (child.name === 'glass') {
        child.material.color.setHex(0x16202e);
        child.material.roughness = 0.08;
        child.material.metalness = 0.35;
        child.material.opacity = 1;
        child.material.transparent = false;
        child.castShadow = false;
      } else if (child.name === 'cab_body' || child.name === 'pump_body' || child.name === 'cab_roof') {
        child.material.color.setHex(0xb3201c);
        child.material.roughness = 0.32;
        child.material.metalness = 0.25;
      }
    });
    fallback.removeFromParent();
    g.add(model);
  });
  kit.addAO(v.x, v.z, hw * 2 + 0.8, L * 2 + 0.8, 0.034, 0.85);
}
