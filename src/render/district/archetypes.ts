import * as THREE from 'three';
import type { BuildingFootprint } from '../../world/harbourStreet';
import type { SignOptions, TownKit } from '../townKit';

/** Maps a shared material to its fade-group clone (or returns it unchanged). */
export type MatMap = <T extends THREE.Material>(mat: T) => T;
export const identity: MatMap = (m) => m;

export interface DistrictMats {
  yellowSiding: THREE.MeshStandardMaterial;
  redSiding: THREE.MeshStandardMaterial;
  greySiding: THREE.MeshStandardMaterial;
  whiteSiding: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  paintedBlock: THREE.MeshStandardMaterial;
  policeStone: THREE.MeshStandardMaterial;
  policeBrick: THREE.MeshStandardMaterial;
  fireBrick: THREE.MeshStandardMaterial;
  paleBrick: THREE.MeshStandardMaterial;
  stainless: THREE.MeshStandardMaterial;
  coolWindow: THREE.MeshStandardMaterial;
  concreteFloor: THREE.MeshStandardMaterial;
  fireRed: THREE.MeshPhysicalMaterial;
  whitePaint: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  safetyYellow: THREE.MeshStandardMaterial;
  redLamp: THREE.MeshStandardMaterial;
  blueLamp: THREE.MeshStandardMaterial;
  tealCanvas: THREE.MeshStandardMaterial;
  weatheredWood: THREE.MeshStandardMaterial;
  lattice: THREE.MeshStandardMaterial;
}

const cache = new WeakMap<TownKit, DistrictMats>();

/** Harbour Street materials, created once per town and shared by every district module. */
export function districtMats(kit: TownKit): DistrictMats {
  const hit = cache.get(kit);
  if (hit) return hit;
  const { std, tex, trackMat } = kit;
  const siding = (map: THREE.Texture) =>
    std({ map, bumpMap: tex.clapboardBump, bumpScale: 1.6, roughness: 0.68 }, 2.9);
  const brick = (color: number) =>
    std({ map: tex.brickMap, bumpMap: tex.brickBump, bumpScale: 2.2, roughness: 0.86, color }, 1.35);

  const latticeTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 64, 64);
    ctx.strokeStyle = '#e8e2d4';
    ctx.lineWidth = 6;
    for (let i = -64; i <= 128; i += 22) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.moveTo(i + 64, 0);
      ctx.lineTo(i, 64);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1);
    t.colorSpace = THREE.SRGBColorSpace;
    kit.trackTexture(t);
    return t;
  })();

  const d: DistrictMats = {
    yellowSiding: siding(tex.clapboardYellowMap),
    redSiding: siding(tex.clapboardRedMap),
    greySiding: siding(tex.clapboardGreyMap),
    whiteSiding: siding(tex.clapboardWhiteMap),
    concrete: std({ map: tex.concretePanelMap, roughness: 0.82, color: 0xf4f2ec }, 3.4),
    paintedBlock: std({ map: tex.concretePanelMap, roughness: 0.78, color: 0xd9cdb4 }, 2.2),
    policeStone: std({ map: tex.concretePanelMap, roughness: 0.85, color: 0xc4bcae }, 2.4),
    policeBrick: brick(0xc0a89c),
    fireBrick: brick(0xd8847a),
    paleBrick: brick(0xead8c8),
    stainless: std({ color: 0xc3c8cf, roughness: 0.28, metalness: 0.75 }),
    coolWindow: std({
      color: 0xd4e2ff,
      map: tex.warmWindowMap,
      emissive: 0xb8d0ff,
      emissiveMap: tex.warmWindowMap,
      emissiveIntensity: 1.0,
      roughness: 0.15,
    }),
    concreteFloor: std({ color: 0x575a60, roughness: 0.78 }),
    fireRed: trackMat(
      new THREE.MeshPhysicalMaterial({ color: 0xb3201c, roughness: 0.3, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 })
    ),
    whitePaint: std({ color: 0xf0f0ec, roughness: 0.38, metalness: 0.1 }),
    chrome: std({ color: 0xc9ced4, metalness: 0.95, roughness: 0.2 }),
    tire: std({ color: 0x141518, roughness: 0.85 }),
    safetyYellow: std({ color: 0xd9b23a, roughness: 0.55 }),
    redLamp: std({ color: 0xd02020, emissive: 0xff2a1a, emissiveIntensity: 1.3, roughness: 0.2 }),
    blueLamp: std({ color: 0x2040d0, emissive: 0x3060ff, emissiveIntensity: 1.4, roughness: 0.2 }),
    tealCanvas: std({ color: 0x2f6b66, roughness: 0.8, side: THREE.DoubleSide }),
    weatheredWood: std({ map: tex.weatheredWoodMap, roughness: 0.88 }, 3.0),
    lattice: std({ map: latticeTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7 }),
  };
  cache.set(kit, d);
  return d;
}

/** Lit-window variety for big facades: warm homes, cool offices, a few dark panes. */
export function windowFor(kit: TownKit, i: number): THREE.MeshStandardMaterial {
  const d = districtMats(kit);
  const k = (i * 7 + 3) % 6;
  if (k === 0 || k === 3) return kit.mats.warmWindow;
  if (k === 5) return kit.mats.darkGlass;
  return d.coolWindow;
}

/** Emissive sign plate (box) whose texture shows on the face pointing along `face`. */
export function addSign(
  kit: TownKit,
  parent: THREE.Object3D,
  text: string,
  opts: SignOptions & { glow?: number },
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  face: '+z' | '-z' | '+x',
  m: MatMap = identity
): THREE.Mesh {
  const t = kit.makeSignTexture(text, { width: Math.round(256 * (w / h)), height: 256, ...opts });
  const mat = m(
    kit.std({
      map: t,
      emissive: 0xffffff,
      emissiveMap: t,
      emissiveIntensity: opts.glow ?? 0.35,
      roughness: 0.5,
    })
  );
  const geo = kit.trackGeo(new THREE.PlaneGeometry(w, h));
  const mesh = new THREE.Mesh(geo, mat);
  if (face === '-z') mesh.rotation.y = Math.PI;
  if (face === '+x') mesh.rotation.y = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export interface WindowSpec {
  /** Position along the face (x for ±z faces, z for the +x face) */
  at: number;
  y: number;
  w?: number;
  h?: number;
  mat?: THREE.Material;
}

export interface GableHouseOpts {
  f: BuildingFootprint;
  parent: THREE.Object3D;
  m: MatMap;
  siding: THREE.Material;
  /** Side facing the street; the gable end faces it */
  street: '+z' | '-z';
  ridgeH: number;
  doorX: number;
  frontWindows: WindowSpec[];
  backWindows?: WindowSpec[];
  /** Windows on the +X (camera-facing) side wall */
  sideWindows?: WindowSpec[];
  backDoorX?: number;
  chimney?: { x: number; z: number };
  doorMat?: THREE.Material;
  roofMat?: THREE.Material;
}

/** Clapboard house with a gable end to the street (ridge along Z), like the blue house. */
export function buildGableHouse(kit: TownKit, o: GableHouseOpts): void {
  const { addBox, mats } = kit;
  const { f, parent, m } = o;
  const w = f.maxX - f.minX;
  const d = f.maxZ - f.minZ;
  const cx = (f.minX + f.maxX) / 2;
  const cz = (f.minZ + f.maxZ) / 2;
  const H = f.height;
  const trim = m(mats.trimWhite);
  addBox(parent, w, H, d, cx, H / 2, cz, m(o.siding));
  addBox(parent, w + 0.12, 0.5, d + 0.12, cx, 0.25, cz, m(mats.foundation), false);
  for (const sx of [f.minX + 0.02, f.maxX - 0.02]) {
    for (const sz of [f.minZ + 0.02, f.maxZ - 0.02]) {
      addBox(parent, 0.18, H - 0.45, 0.18, sx, 0.45 + (H - 0.45) / 2, sz, trim);
    }
  }
  const front = o.street === '+z' ? f.maxZ : f.minZ;
  const back = o.street === '+z' ? f.minZ : f.maxZ;
  const backFace: '+z' | '-z' = o.street === '+z' ? '-z' : '+z';
  const out = o.street === '+z' ? 1 : -1;

  for (const win of o.frontWindows) {
    kit.addCasedWindow(parent, win.at, win.y, front, win.w ?? 1.05, win.h ?? 1.45, o.street, m(win.mat ?? mats.warmWindow), trim);
  }
  for (const win of o.backWindows ?? []) {
    kit.addCasedWindow(parent, win.at, win.y, back, win.w ?? 1.0, win.h ?? 1.4, backFace, m(win.mat ?? mats.warmWindow), trim);
  }
  for (const win of o.sideWindows ?? []) {
    kit.addCasedWindow(parent, f.maxX, win.y, win.at, win.w ?? 1.0, win.h ?? 1.35, '+x', m(win.mat ?? mats.warmWindow), trim);
  }
  // Attic windows on both gable ends
  kit.addCasedWindow(parent, cx, H + o.ridgeH * 0.36, front, 0.62, 0.78, o.street, m(mats.warmWindow), trim);
  kit.addCasedWindow(parent, cx, H + o.ridgeH * 0.36, back, 0.62, 0.78, backFace, m(mats.darkGlass), trim);

  // Front door with glass lite, casing & a small stoop
  const door = m(o.doorMat ?? mats.navyDoor);
  addBox(parent, 0.95, 2.1, 0.06, o.doorX, 1.55, front + out * 0.03, door, false);
  addBox(parent, 0.5, 0.55, 0.04, o.doorX, 2.05, front + out * 0.065, m(mats.warmWindow), false, false);
  addBox(parent, 1.25, 0.14, 0.1, o.doorX, 2.68, front + out * 0.06, trim, false);
  addBox(parent, 1.4, 0.24, 0.7, o.doorX, 0.37, front + out * 0.35, m(mats.deck));
  if (o.backDoorX !== undefined) {
    const bOut = -out;
    addBox(parent, 0.9, 2.0, 0.06, o.backDoorX, 1.5, back + bOut * 0.03, m(mats.door), false);
    addBox(parent, 1.15, 0.12, 0.1, o.backDoorX, 2.56, back + bOut * 0.06, trim, false);
    addBox(parent, 1.3, 0.22, 0.75, o.backDoorX, 0.36, back + bOut * 0.38, m(mats.deck));
    addBox(parent, 1.3, 0.12, 0.45, o.backDoorX, 0.12, back + bOut * 0.88, m(mats.deck));
  }

  const origin = new THREE.Vector3(cx, H, cz);
  const roof = kit.createGableRoof(w + 0.1, d + 0.1, o.ridgeH, m(o.siding), m(o.roofMat ?? mats.shingle), trim, origin);
  roof.position.copy(origin);
  parent.add(roof);
  if (o.chimney) {
    const top = H + o.ridgeH + 0.7;
    addBox(parent, 0.75, top - H + 0.4, 0.75, o.chimney.x, H - 0.2 + (top - H + 0.4) / 2, o.chimney.z, m(mats.brick));
    addBox(parent, 0.9, 0.12, 0.9, o.chimney.x, top + 0.26, o.chimney.z, m(mats.coping));
  }
}

export interface FlatBlockOpts {
  f: BuildingFootprint;
  parent: THREE.Object3D;
  m: MatMap;
  wall: THREE.Material;
  street: '+z' | '-z';
  shopWindows: { x: number; w: number }[];
  doorX: number;
  backWindows?: WindowSpec[];
  sideWindows?: WindowSpec[];
  awning?: { mat: THREE.Material; depth: number; fromX?: number; toX?: number };
  sign?: { text: string; opts: SignOptions & { glow?: number }; w: number; h: number };
  /** Sign on the +X (camera-facing) wall */
  sideSign?: { text: string; opts: SignOptions & { glow?: number }; w: number; h: number; y: number; z: number };
  roofUnits?: boolean;
  backDoorX?: number;
}

/** Flat-roofed shop or civic block with a parapet, display windows and optional awning. */
export function buildFlatBlock(kit: TownKit, o: FlatBlockOpts): void {
  const { addBox, mats } = kit;
  const { f, parent, m } = o;
  const w = f.maxX - f.minX;
  const d = f.maxZ - f.minZ;
  const cx = (f.minX + f.maxX) / 2;
  const cz = (f.minZ + f.maxZ) / 2;
  const H = f.height;
  const trim = m(mats.trimWhite);
  const front = o.street === '+z' ? f.maxZ : f.minZ;
  const back = o.street === '+z' ? f.minZ : f.maxZ;
  const out = o.street === '+z' ? 1 : -1;
  const backFace: '+z' | '-z' = o.street === '+z' ? '-z' : '+z';

  addBox(parent, w, H, d, cx, H / 2, cz, m(o.wall));
  addBox(parent, w + 0.1, 0.4, d + 0.1, cx, 0.2, cz, m(mats.foundation), false);
  // Flat roof with parapet & coping
  addBox(parent, w - 0.2, 0.04, d - 0.2, cx, H + 0.02, cz, m(mats.roofTar), false, true);
  const pw = 0.2;
  const ph = 0.45;
  const cap = m(mats.coping);
  const wallM = m(o.wall);
  for (const [bw, bd, bx, bz] of [
    [w, pw, cx, f.minZ + pw / 2],
    [w, pw, cx, f.maxZ - pw / 2],
    [pw, d, f.minX + pw / 2, cz],
    [pw, d, f.maxX - pw / 2, cz],
  ] as [number, number, number, number][]) {
    addBox(parent, bw, ph, bd, bx, H + ph / 2, bz, wallM);
    addBox(parent, bw + 0.08, 0.07, bd + 0.08, bx, H + ph + 0.035, bz, cap, false);
  }

  // Display windows with casing & bulkhead panels on the street face
  for (const sw of o.shopWindows) {
    addBox(parent, sw.w, 1.9, 0.06, sw.x, 1.65, front + out * 0.02, m(mats.shopWindow), false, false);
    addBox(parent, sw.w + 0.28, 0.14, 0.14, sw.x, 2.66, front + out * 0.05, trim, false);
    addBox(parent, sw.w + 0.34, 0.08, 0.24, sw.x, 0.66, front + out * 0.08, trim, false);
    addBox(parent, sw.w, 0.32, 0.07, sw.x, 0.46, front + out * 0.03, m(mats.bulkhead), false);
  }
  addBox(parent, 1.0, 2.3, 0.05, o.doorX, 1.15, front + out * 0.02, m(mats.bulkhead), false, false);
  addBox(parent, 0.66, 1.3, 0.04, o.doorX, 1.45, front + out * 0.045, m(mats.shopWindow), false, false);
  addBox(parent, 1.2, 0.1, 0.14, o.doorX, 2.36, front + out * 0.05, trim, false);

  for (const win of o.backWindows ?? []) {
    kit.addCasedWindow(parent, win.at, win.y, back, win.w ?? 1.0, win.h ?? 1.2, backFace, m(win.mat ?? mats.warmWindow), trim);
  }
  for (const win of o.sideWindows ?? []) {
    kit.addCasedWindow(parent, f.maxX, win.y, win.at, win.w ?? 1.0, win.h ?? 1.2, '+x', m(win.mat ?? mats.warmWindow), trim);
  }
  if (o.backDoorX !== undefined) {
    const bOut = -out;
    addBox(parent, 0.95, 2.1, 0.06, o.backDoorX, 1.05, back + bOut * 0.03, m(mats.door), false);
    addBox(parent, 0.3, 0.2, 0.25, o.backDoorX, 2.5, back + bOut * 0.12, m(mats.darkMetal), false);
    addBox(parent, 1.4, 0.18, 0.8, o.backDoorX, 0.09, back + bOut * 0.42, m(mats.stone), false);
  }

  if (o.awning) {
    // Sloped canvas awning projecting over the sidewalk
    const depth = o.awning.depth;
    const drop = 0.6;
    const ax0 = o.awning.fromX ?? f.minX + 0.2;
    const ax1 = o.awning.toX ?? f.maxX - 0.2;
    const L = Math.hypot(depth, drop);
    const tilt = Math.atan2(drop, depth);
    const g = new THREE.BoxGeometry(ax1 - ax0, 0.05, L);
    kit.worldUV(g, 4.2, (ax0 + ax1) / 2, 0, 0);
    const awning = new THREE.Mesh(kit.trackGeo(g), m(o.awning.mat));
    awning.position.set((ax0 + ax1) / 2, 3.0 - drop / 2, front + out * (depth / 2));
    awning.rotation.x = tilt * out;
    awning.castShadow = true;
    awning.receiveShadow = true;
    parent.add(awning);
    addBox(parent, ax1 - ax0, 0.24, 0.04, (ax0 + ax1) / 2, 3.0 - drop - 0.1, front + out * depth, m(o.awning.mat), false);
  }
  if (o.sign) {
    addSign(kit, parent, o.sign.text, o.sign.opts, cx, 3.3, front + out * 0.05, o.sign.w, o.sign.h, o.street, m);
  }
  if (o.sideSign) {
    addSign(kit, parent, o.sideSign.text, o.sideSign.opts, f.maxX + 0.05, o.sideSign.y, o.sideSign.z, o.sideSign.w, o.sideSign.h, '+x', m);
  }
  if (o.roofUnits) {
    const hv = m(mats.hvac);
    addBox(parent, 1.3, 0.85, 1.0, cx - w * 0.22, H + 0.45, cz + d * 0.15, hv);
    for (let i = 0; i < 5; i++) {
      addBox(parent, 1.1, 0.05, 0.03, cx - w * 0.22, H + 0.2 + i * 0.13, cz + d * 0.15 + 0.51, m(mats.darkMetal), false, false);
    }
    kit.addCyl(parent, 0.1, 0.1, 0.9, cx + w * 0.25, H + 0.45, cz - d * 0.1, m(mats.darkMetal), 8);
  }
}
