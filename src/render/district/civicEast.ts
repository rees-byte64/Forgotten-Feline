import * as THREE from 'three';
import { AMBULANCE, HARBOUR_STREET_FOOTPRINTS as F, HOSPITAL_CANOPY, SALTBOX_INTERIOR } from '../../world/harbourStreet';
import { innerRect } from '../../world/interiors';
import type { TownKit } from '../townKit';
import { addSign, buildGableHouse, districtMats, windowFor, type MatMap } from './archetypes';
import { buildInterior } from './interiors';

/** East end of Harbour Street: the yellow saltbox and the harbour hospital. */
export function buildCivicEast(kit: TownKit): void {
  buildSaltbox(kit);
  buildHospital(kit);
  buildAmbulance(kit);
}

function buildSaltbox(kit: TownKit): void {
  const { root, mats, addBox } = kit;
  const d = districtMats(kit);
  const f = F.saltbox;
  const mk = (suffix: 'near' | 'far'): { g: THREE.Group; m: MatMap } => {
    const g = new THREE.Group();
    g.name = `Interior:saltbox:${suffix}`;
    root.add(g);
    const fadeKey = suffix === 'far' ? 'saltbox-far' : 'saltbox';
    return { g, m: (mat) => kit.fade(fadeKey, mat) };
  };
  const near = mk('near');
  const far = mk('far');
  const contents = new THREE.Group();
  contents.name = 'Interior:saltbox:contents';
  root.add(contents);

  buildGableHouse(kit, {
    f,
    parent: near.g,
    m: near.m,
    siding: d.yellowSiding,
    street: '+z',
    ridgeH: 2.3,
    doorX: 25.8,
    frontWindows: [
      { at: 24.4, y: 1.7, h: 1.35 },
      { at: 27.2, y: 1.7, h: 1.35 },
      { at: 24.4, y: 3.75, w: 0.9, h: 1.0 },
      { at: 27.2, y: 3.75, w: 0.9, h: 1.0 },
    ],
    sideWindows: [
      { at: 5.0, y: 1.7 },
      { at: 2.2, y: 1.7 },
      { at: -0.1, y: 1.7, mat: mats.darkGlass },
      { at: 5.0, y: 3.75, h: 1.0 },
      { at: 1.0, y: 3.75, h: 1.0 },
    ],
    chimney: { x: 24.4, z: 0.2 },
    doorMat: kit.std({ color: 0x7a2a22, roughness: 0.45 }),
    hollow: { spec: SALTBOX_INTERIOR, far: far.g, mFar: far.m },
  });
  kit.addWallAO(f.minX, f.maxZ + 0.04, f.maxX, 0.7);
  kit.addAO(f.maxX + 0.3, SALTBOX_INTERIOR.gaps[0].at, 0.9, 1.3, 0.026, 0.8);
  buildInterior(kit, SALTBOX_INTERIOR, contents);
  kit.registerInterior({
    buildingId: SALTBOX_INTERIOR.buildingId,
    near: near.g,
    nearKey: 'saltbox',
    far: far.g,
    farKey: 'saltbox-far',
    contents,
    occluders: [
      { minX: f.minX, maxX: f.maxX, minY: 0, maxY: f.height + 2.4, minZ: f.minZ, maxZ: f.maxZ },
    ],
    inner: innerRect(SALTBOX_INTERIOR),
    roofY: f.height + 2.4,
  });

  // Front hedge (collision: saltbox-hedge-*) with a walkway gap
  const hedgeGroup = new THREE.Group();
  hedgeGroup.name = 'SaltboxHedges';
  root.add(hedgeGroup);
  const hedgeFallback = new THREE.Group();
  hedgeGroup.add(hedgeFallback);
  const hedgeXs = [
    [23.2, 25.3],
    [26.3, 28.4],
  ] as [number, number][];
  for (const [x0, x1] of hedgeXs) {
    const hcx = (x0 + x1) / 2;
    addBox(hedgeFallback, x1 - x0, 0.7, 0.6, hcx, 0.35, 7.85, mats.bushDark);
    const n = Math.round((x1 - x0) / 0.45);
    for (let i = 0; i < n; i++) {
      const blob = new THREE.Mesh(kit.trackGeo(new THREE.IcosahedronGeometry(0.34, 1)), i % 2 ? mats.bush : mats.bushDark);
      blob.position.set(x0 + 0.22 + i * ((x1 - x0 - 0.44) / Math.max(1, n - 1)), 0.72, 7.85 + Math.sin(i * 2.1) * 0.06);
      blob.scale.set(1, 0.65, 0.95);
      blob.castShadow = true;
      hedgeFallback.add(blob);
    }
  }
  kit.markDynamic(hedgeGroup);
  void kit.loadBobModel('shrub_hedge', 'shrub_hedge').then((model) => {
    if (!model) return;
    model.position.set(24.25, 0, 7.85);
    const eastHedge = model.clone(true);
    eastHedge.position.set(27.35, 0, 7.85);
    eastHedge.rotation.y = Math.PI;
    hedgeFallback.removeFromParent();
    hedgeGroup.add(model);
    hedgeGroup.add(eastHedge);
  });
  // Stepping stones from the hedge gap to the door, mailbox & hydrangeas
  for (let i = 0; i < 3; i++) {
    const s = kit.addCyl(root, 0.3, 0.32, 0.05, 25.8 + Math.sin(i) * 0.1, 0.022, 7.25 - i * 0.55, mats.stepStone, 9, false);
    s.scale.set(1.15, 1, 0.9);
  }
  const mailboxFallback = new THREE.Group();
  root.add(mailboxFallback);
  kit.markDynamic(mailboxFallback);
  kit.addCyl(mailboxFallback, 0.04, 0.04, 1.05, 26.75, 0.52, 8.6, mats.timber, 6);
  addBox(mailboxFallback, 0.22, 0.24, 0.42, 26.75, 1.12, 8.6, kit.std({ color: 0x2f3a4a, roughness: 0.4, metalness: 0.5 }));
  void kit.loadBobModel('mailbox', 'mailbox').then((model) => {
    if (!model) return;
    model.position.set(26.75, 0, 8.6);
    root.add(model);
    mailboxFallback.removeFromParent();
  });
  void kit.loadBobModel('potted_planter_urn', 'potted_planter').then((model) => {
    if (!model) return;
    const u1 = model.clone();
    u1.position.set(24.9, 0, 6.75);
    const u2 = model.clone();
    u2.position.set(26.7, 0, 6.75);
    kit.detailGroup.add(u1, u2);
  });
  void kit.loadBobModel('adirondack_chair_yellow', 'adirondack_chair').then((model) => {
    if (!model) return;
    model.position.set(29.2, 0, 5.2);
    model.rotation.y = 0.55;
    kit.detailGroup.add(model);
  });
  kit.addHydrangeaCluster(root, 24.3, 0.3, 6.95, 4, 1.0, mats.hydrangea);
  kit.addHydrangeaCluster(root, 27.3, 0.3, 6.95, 4, 1.0, mats.hydrangeaPink);
  kit.addShrub(29.4, 4.0, 0.9);
  kit.addShrub(29.6, -0.5, 0.75);
}

function buildHospital(kit: TownKit): void {
  const { root, mats, addBox, addCyl } = kit;
  const d = districtMats(kit);
  const f = F.hospital;
  const H = f.height;
  const cx = (f.minX + f.maxX) / 2;
  const cz = (f.minZ + f.maxZ) / 2;
  const w = f.maxX - f.minX;
  const dep = f.maxZ - f.minZ;
  const g = new THREE.Group();
  g.name = 'HospitalShell';
  root.add(g);
  const m: MatMap = (mat) => kit.fade('hospital', mat);
  const cop = m(mats.coping);

  addBox(g, w, H, dep, cx, H / 2, cz, m(d.concrete));
  addBox(g, w + 0.14, 0.5, dep + 0.14, cx, 0.25, cz, m(mats.foundation), false);
  // Spandrel bands between storeys on the camera-facing faces
  for (const y of [3.1, 6.2, H - 0.1]) {
    addBox(g, w + 0.12, 0.22, 0.12, cx, y, f.maxZ + 0.05, cop, false);
    addBox(g, 0.12, 0.22, dep + 0.12, f.maxX + 0.05, y, cz, cop, false);
  }
  // Ribbon of windows on each upper storey, varied lighting
  let wi = 0;
  const xs = [32.1, 34.07, 36.04, 38.01, 39.98, 41.95, 43.92];
  for (const y of [4.65, 7.75]) {
    for (const x of xs) kit.addCasedWindow(g, x, y, f.maxZ, 1.3, 1.5, '+z', m(windowFor(kit, wi++)), cop);
    for (const z of [3.8, 1.6, -0.6, -2.8, -5.0, -7.0]) kit.addCasedWindow(g, f.maxX, y, z, 1.3, 1.5, '+x', m(windowFor(kit, wi++)), cop);
  }
  // Ground floor: windows either side of the emergency entrance
  for (const x of [31.9, 41.6, 43.6]) kit.addCasedWindow(g, x, 1.7, f.maxZ, 1.2, 1.5, '+z', m(windowFor(kit, wi++)), cop);
  for (const z of [3.8, 1.6, -0.6, -2.8]) kit.addCasedWindow(g, f.maxX, 1.7, z, 1.2, 1.5, '+x', m(d.coolWindow), cop);
  // Sliding glass entrance doors under the canopy
  addBox(g, 3.0, 2.6, 0.06, 36.6, 1.3, f.maxZ + 0.03, m(d.coolWindow), false, false);
  addBox(g, 3.2, 0.14, 0.12, 36.6, 2.66, f.maxZ + 0.06, m(d.chrome), false);
  for (const x of [35.1, 36.6, 38.1]) addBox(g, 0.07, 2.6, 0.08, x, 1.3, f.maxZ + 0.06, m(d.chrome), false);
  kit.addCasedWindow(g, 34.2, 1.7, f.maxZ, 1.1, 1.5, '+z', m(d.coolWindow), cop);
  kit.addCasedWindow(g, 39.0, 1.7, f.maxZ, 1.1, 1.5, '+z', m(d.coolWindow), cop);

  // Flat roof: parapet, mechanical penthouse, HVAC, stacks & antenna
  addBox(g, w - 0.2, 0.04, dep - 0.2, cx, H + 0.02, cz, m(mats.roofTar), false, true);
  for (const [bw, bd, bx, bz] of [
    [w, 0.22, cx, f.maxZ - 0.11],
    [w, 0.22, cx, f.minZ + 0.11],
    [0.22, dep, f.maxX - 0.11, cz],
    [0.22, dep, f.minX + 0.11, cz],
  ] as [number, number, number, number][]) {
    addBox(g, bw, 0.6, bd, bx, H + 0.3, bz, m(d.concrete));
    addBox(g, bw + 0.08, 0.08, bd + 0.08, bx, H + 0.64, bz, cop, false);
  }
  addBox(g, 4.5, 2.4, 4.0, 37.2, H + 1.2, -4.0, m(d.concrete));
  addBox(g, 4.7, 0.12, 4.2, 37.2, H + 2.45, -4.0, cop, false);
  const hvacSpots: [number, number][] = [
    [33.2, -5.5],
    [33.2, -2.5],
    [42.2, -3.5],
  ];
  const hvacFallback = new THREE.Group();
  g.add(hvacFallback);
  kit.markDynamic(hvacFallback);
  for (const [hx, hz] of hvacSpots) {
    addBox(hvacFallback, 1.6, 1.0, 1.3, hx, H + 0.5, hz, m(mats.hvac));
    addCyl(hvacFallback, 0.48, 0.48, 0.06, hx, H + 1.03, hz, m(mats.darkMetal), 16, false);
  }
  void kit.loadBobModel('rooftop_hvac', 'rooftop_hvac').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
      }
    });
    for (const [hx, hz] of hvacSpots) {
      const unit = model.clone();
      unit.position.set(hx, H, hz);
      g.add(unit);
    }
    hvacFallback.removeFromParent();
  });
  void kit.loadBobModel('rooftop_whirlybird', 'rooftop_whirlybird').then((model) => {
    if (!model) return;
    let turbine: THREE.Object3D | null = null;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
        if (child.name === 'turbine') turbine = child;
      }
    });
    model.position.set(42.4, H, 1.8);
    g.add(model);
    kit.onUpdate((st, time) => {
      if (turbine) turbine.rotation.y = time * (1.2 + st.windIntensity * 4.5);
    });
  });
  void kit.loadBobModel('rooftop_skylight', 'rooftop_skylight').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = m(child.material);
      }
    });
    model.position.set(34.2, H, 2.2);
    g.add(model);
  });
  for (const [sx, sz] of [
    [40.2, -6.6],
    [40.8, -6.6],
  ] as [number, number][]) {
    addCyl(g, 0.16, 0.16, 1.8, sx, H + 0.9, sz, m(mats.darkMetal), 10);
  }
  addCyl(g, 0.04, 0.05, 3.2, 38.8, H + 4.0, -4.6, m(mats.darkMetal), 6);
  const beacon = addBox(g, 0.12, 0.12, 0.12, 38.8, H + 5.65, -4.6, m(d.redLamp), false, false);
  beacon.castShadow = false;

  // Signs: lettering on the parapet and the blue "H" on the east corner
  addSign(kit, g, 'HARBOUR HOSPITAL', { fg: '#f4f6f8', bg: '#1d4f7a', glow: 0.75, font: 'Arial, Helvetica, sans-serif' }, 37.2, H + 0.3, f.maxZ + 0.13, 6.4, 0.55, '+z', m);
  addSign(kit, g, 'H', { fg: '#ffffff', bg: '#1f5fa8', border: '#ffffff', glow: 0.9, font: 'Arial, Helvetica, sans-serif', width: 256, height: 256 }, f.maxX + 0.06, 7.75, 4.3, 1.2, 1.2, '+x', m);
  addSign(kit, g, 'H', { fg: '#ffffff', bg: '#1f5fa8', border: '#ffffff', glow: 0.9, font: 'Arial, Helvetica, sans-serif', width: 256, height: 256 }, 43.9, H - 1.0, f.maxZ + 0.07, 1.0, 1.0, '+z', m);
  kit.addWallAO(f.minX, f.maxZ + 0.04, f.maxX, 0.9);
  kit.registerOccluderFade('hospital', g, [
    { minX: f.minX, maxX: f.maxX, minY: 0, maxY: H + 2.5, minZ: f.minZ, maxZ: f.maxZ },
  ]);

  // ---------- Emergency canopy (fades separately: it can hide the cat beneath) ----------
  const C = HOSPITAL_CANOPY;
  const cg = new THREE.Group();
  cg.name = 'HospitalCanopy';
  root.add(cg);
  const cm: MatMap = (mat) => kit.fade('hospital-canopy', mat);
  const ccx = (C.minX + C.maxX) / 2;
  const ccz = (C.minZ + C.maxZ) / 2;
  addBox(cg, C.maxX - C.minX + 0.2, 0.32, C.maxZ - C.minZ, ccx, C.roofY + 0.16, ccz, cm(d.whitePaint));
  addBox(cg, C.maxX - C.minX + 0.3, 0.5, 0.12, ccx, C.roofY + 0.12, C.maxZ + 0.02, cm(d.whitePaint), false);
  addBox(cg, 0.12, 0.5, C.maxZ - C.minZ, C.maxX + 0.12, C.roofY + 0.12, ccz, cm(d.whitePaint), false);
  addSign(kit, cg, 'EMERGENCY', { fg: '#c81e1e', bg: '#f4f4f0', glow: 0.8, font: 'Arial, Helvetica, sans-serif' }, ccx, C.roofY + 0.12, C.maxZ + 0.09, 3.6, 0.42, '+z', cm);
  addSign(kit, cg, 'EMERGENCY', { fg: '#c81e1e', bg: '#f4f4f0', glow: 0.8, font: 'Arial, Helvetica, sans-serif' }, C.maxX + 0.19, C.roofY + 0.12, ccz, 3.2, 0.42, '+x', cm);
  kit.registerOccluderFade('hospital-canopy', cg, [
    { minX: C.minX, maxX: C.maxX + 0.2, minY: C.roofY, maxY: C.roofY + 0.4, minZ: C.minZ, maxZ: C.maxZ },
  ]);
  // Columns (collision: hospital-canopy-post-*) and downlights synced to the canopy lamp
  for (const px of [33.25, 39.75]) {
    addCyl(root, 0.15, 0.15, C.roofY, px, C.roofY / 2, 9.2, d.whitePaint, 14);
    addCyl(root, 0.22, 0.22, 0.12, px, 0.06, 9.2, mats.coping, 14);
  }
  const downlight = kit.lampBulbMat('lamp-hospital-canopy');
  for (const lx of [34.6, 36.6, 38.6]) {
    for (const lz of [6.4, 8.4]) addBox(root, 0.6, 0.04, 0.6, lx, C.roofY - 0.02, lz, downlight, false, false);
  }
  kit.addReflection(36.6, C.roofY, 8.4, 0xe6eeff, 1.2, 0.7, 'lamp-hospital-canopy', 2.0);
  // Drive-through apron and kerb paint
  kit.addPlane(root, C.maxX - C.minX, C.maxZ - C.minZ + 0.25, ccx, 0.014, ccz + 0.1, mats.asphalt, 4.5);
  for (let i = 0; i < 6; i++) {
    kit.addPlane(root, 0.12, 0.9, C.minX + 0.6 + i * 1.2, 0.03, 5.6, d.safetyYellow);
  }

  // Lawn east of the canopy: garden bench (collision: hospital-bench), planting, spruce
  const hospitalBenchFallback = new THREE.Group();
  root.add(hospitalBenchFallback);
  kit.markDynamic(hospitalBenchFallback);
  addBox(hospitalBenchFallback, 1.8, 0.06, 0.5, 42.4, 0.43, 7.45, mats.timber);
  addBox(hospitalBenchFallback, 1.8, 0.4, 0.06, 42.4, 0.72, 7.22, mats.timber, false);
  for (const bx of [41.65, 43.15]) {
    addBox(hospitalBenchFallback, 0.07, 0.4, 0.46, bx, 0.2, 7.45, mats.darkMetal);
  }
  void kit.loadBobModel('park_bench_hospital', 'park_bench').then((model) => {
    if (!model) return;
    model.position.set(42.4, 0, 7.45);
    root.add(model);
    hospitalBenchFallback.removeFromParent();
  });
  void kit.loadBobModel('street_trash_can', 'street_trash_can').then((model) => {
    if (!model) return;
    model.position.set(40.1, 0, 9.25);
    kit.detailGroup.add(model);
  });
  kit.addAO(42.4, 7.45, 2.2, 1.0, 0.032, 0.55);
  kit.addShrub(44.6, 6.6, 0.95);
  kit.addShrub(40.8, 6.0, 0.7);
  kit.addHydrangeaCluster(root, 42.4, 0.25, 6.4, 5, 1.6, mats.hydrangea);
  kit.addSpruce(46.2, 6.9, 4.6);
  kit.addSpruce(30.2, 6.6, 3.8);
}

function buildAmbulance(kit: TownKit): void {
  const { addBox, mats } = kit;
  const d = districtMats(kit);
  const v = AMBULANCE;
  const g = new THREE.Group();
  g.position.set(v.x, 0, v.z);
  kit.root.add(g);
  const fallback = new THREE.Group();
  g.add(fallback);
  const L = v.halfLength;
  const hw = v.halfWidth;
  const base = v.chassisMinY + 0.08;
  const body = d.whitePaint;
  // Patient module (rear, −X) and cab with a short bonnet (+X)
  addBox(fallback, 3.9, v.roofY - base, hw * 2, -L + 1.95, base + (v.roofY - base) / 2, 0, body);
  addBox(fallback, 1.4, 1.65, hw * 2 - 0.1, 1.7, base + 0.82, 0, body);
  addBox(fallback, 0.5, 0.75, hw * 2 - 0.12, L - 0.25, base + 0.37, 0, body);
  // Windscreen (raked) & cab side windows
  const ws = addBox(fallback, 0.04, 0.75, hw * 2 - 0.3, 2.42, base + 1.2, 0, mats.darkGlass, false, false);
  ws.rotation.z = -0.35;
  for (const s of [-1, 1]) {
    addBox(fallback, 0.9, 0.6, 0.04, 1.65, base + 1.28, s * (hw - 0.03), mats.darkGlass, false, false);
    // Red & yellow chevron bands along the sides
    addBox(fallback, L * 2 - 0.1, 0.22, 0.02, 0, base + 0.62, s * (hw + 0.01), d.redLamp, false, false);
    addBox(fallback, 3.8, 0.1, 0.02, -L + 1.95, base + 0.88, s * (hw + 0.012), d.safetyYellow, false, false);
  }
  // Rear doors with windows
  addBox(fallback, 0.04, 1.5, hw * 2 - 0.3, -L - 0.01, base + 1.1, 0, mats.trimWhite, false, false);
  for (const s of [-0.45, 0.45]) addBox(fallback, 0.05, 0.42, 0.6, -L - 0.02, base + 1.45, s, mats.darkGlass, false, false);
  // Light bars & corner beacons
  addBox(fallback, 0.32, 0.12, 1.4, 2.0, base + 1.72, 0, d.redLamp, false, false);
  for (const s of [-1, 1]) addBox(fallback, 0.18, 0.14, 0.18, -L + 0.12, v.roofY + 0.06, s * (hw - 0.12), d.redLamp, false, false);
  addBox(fallback, 0.12, 0.2, hw * 2 + 0.05, L + 0.03, base + 0.12, 0, d.chrome, false);
  // Wheels
  const tireGeo = kit.trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18));
  const hubGeo = kit.trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10));
  for (const a of v.axles) {
    for (const s of [-1, 1]) {
      const t = new THREE.Mesh(tireGeo, d.tire);
      t.rotation.x = Math.PI / 2;
      t.position.set(a, 0.42, s * (hw - 0.18));
      t.castShadow = true;
      fallback.add(t);
      const h = new THREE.Mesh(hubGeo, d.chrome);
      h.rotation.x = Math.PI / 2;
      h.position.set(a, 0.42, s * (hw - 0.17));
      fallback.add(h);
    }
  }
  kit.markDynamic(g);
  void kit.loadBobModel('ambulance', 'ambulance').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
      if (child.name === 'red_lamps') {
        child.material.emissive.setHex(0xff241a);
        child.material.emissiveIntensity = 1.5;
        child.castShadow = false;
      } else if (child.name === 'white_lamps') {
        child.material.emissive.setHex(0xfff2d0);
        child.material.emissiveIntensity = 1.4;
        child.castShadow = false;
      } else if (child.name === 'glass') {
        child.material.color.setHex(0x16202e);
        child.material.roughness = 0.06;
        child.material.metalness = 0.3;
        child.material.transparent = false;
        child.material.opacity = 1;
        child.castShadow = false;
      }
    });
    fallback.removeFromParent();
    g.add(model);
  });
  kit.addAO(v.x, v.z, L * 2 + 0.8, hw * 2 + 0.8, 0.034, 0.85);
}
