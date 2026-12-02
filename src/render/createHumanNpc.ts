import * as THREE from 'three';
import type { NpcState } from '../world/types';
import { getAtlasTileRect, type AtlasTileId, type CitizenAtlasTextures } from './characterTextures';
import { HUMAN_PROFILES, type HumanProfile } from './humanProfiles';

export interface HumanNpcVisual {
  root: THREE.Group;
  update: (
    state: Pick<
      NpcState,
      'x' | 'z' | 'facing' | 'headAngle' | 'mode' | 'suspicion' | 'distanceWalked' | 'active'
    > & { carryingBox?: boolean; sheltering?: boolean },
    time: number,
    dt: number,
    rainIntensity?: number
  ) => void;
  dispose: () => void;
}

// ============================================================
// SKINNED GEOMETRY BUILDER (shared pattern with createCat.ts)
// ============================================================

type Influence = [bone: number, weight: number][];

const _tmpColor = new THREE.Color();
const _v = new THREE.Vector3();
const _nv = new THREE.Vector3();
const _nm = new THREE.Matrix3();

class HumanGeometryBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private si: number[] = [];
  private sw: number[] = [];
  private idx: number[] = [];

  add(
    geo: THREE.BufferGeometry,
    tile: AtlasTileId,
    hexColor: number,
    toRig: THREE.Matrix4,
    weigh: (p: THREE.Vector3, i: number) => Influence,
    shade?: (p: THREE.Vector3, n: THREE.Vector3, i: number) => number
  ): void {
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const t = geo.getAttribute('uv');
    const [u0, v0, u1, v1] = getAtlasTileRect(tile);
    const uw = u1 - u0;
    const vh = v1 - v0;

    _tmpColor.setHex(hexColor);
    const baseR = _tmpColor.r;
    const baseG = _tmpColor.g;
    const baseB = _tmpColor.b;

    const base = this.pos.length / 3;
    _nm.getNormalMatrix(toRig);

    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      _nv.fromBufferAttribute(n, i);
      const inf = weigh(_v, i)
        .filter(([, w]) => w > 1e-4)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const total = inf.reduce((s, [, w]) => s + w, 0) || 1;
      const ao = shade ? THREE.MathUtils.clamp(shade(_v, _nv, i), 0.35, 1.15) : 1.0;

      _v.applyMatrix4(toRig);
      _nv.applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nrm.push(_nv.x, _nv.y, _nv.z);

      const rawU = t ? ((t.getX(i) % 1) + 1) % 1 : 0.5;
      const rawV = t ? ((t.getY(i) % 1) + 1) % 1 : 0.5;
      this.uv.push(u0 + rawU * uw, v0 + rawV * vh);

      this.col.push(baseR * ao, baseG * ao, baseB * ao);
      for (let k = 0; k < 4; k++) {
        this.si.push(inf[k] ? inf[k][0] : 0);
        this.sw.push(inf[k] ? inf[k][1] / total : 0);
      }
    }

    if (geo.index) {
      const ia = geo.index;
      for (let i = 0; i < ia.count; i++) this.idx.push(base + ia.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.65);
    g.boundingBox = new THREE.Box3(
      new THREE.Vector3(-0.7, -0.1, -0.7),
      new THREE.Vector3(0.7, 2.0, 0.7)
    );
    return g;
  }
}

function weldNormals(geo: THREE.BufferGeometry): void {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const groups = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(
      p.getZ(i) * 1e4
    )}`;
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }
  const acc = new THREE.Vector3();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    acc.set(0, 0, 0);
    for (const i of list) acc.x += n.getX(i), acc.y += n.getY(i), acc.z += n.getZ(i);
    if (acc.lengthSq() > 1e-8) acc.normalize();
    for (const i of list) n.setXYZ(i, acc.x, acc.y, acc.z);
  }
  n.needsUpdate = true;
}

interface HumanLoftKey {
  x?: number;
  y: number;
  z?: number;
  rx: number; // lateral half-width (X)
  rz: number; // front-back half-depth (Z)
  frontBias?: number; // >0 bulges +Z (chest/nose/toe), <0 flattens +Z
  sq?: number; // >2 squarish, 2 = ellipse
}

function catmull(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
  );
}

/** Vertical/organic Catmull-Rom loft along Y with optional front/back asymmetry and superellipse squaring. */
function verticalLoft(
  keys: HumanLoftKey[],
  samplesPerSpan = 3,
  segs = 14,
  capEnds = true
): THREE.BufferGeometry {
  const N = (keys.length - 1) * samplesPerSpan + 1;
  const samples: {
    x: number;
    y: number;
    z: number;
    rx: number;
    rz: number;
    frontBias: number;
    sq: number;
  }[] = [];

  for (let s = 0; s < N; s++) {
    const kf = s / samplesPerSpan;
    const i = Math.min(keys.length - 2, Math.floor(kf));
    const t = kf - i;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(keys.length - 1, i + 2)];
    samples.push({
      x: catmull(k0.x ?? 0, k1.x ?? 0, k2.x ?? 0, k3.x ?? 0, t),
      y: catmull(k0.y, k1.y, k2.y, k3.y, t),
      z: catmull(k0.z ?? 0, k1.z ?? 0, k2.z ?? 0, k3.z ?? 0, t),
      rx: Math.max(0.002, catmull(k0.rx, k1.rx, k2.rx, k3.rx, t)),
      rz: Math.max(0.002, catmull(k0.rz, k1.rz, k2.rz, k3.rz, t)),
      frontBias: catmull(k0.frontBias ?? 0, k1.frontBias ?? 0, k2.frontBias ?? 0, k3.frontBias ?? 0, t),
      sq: Math.max(1.4, catmull(k0.sq ?? 2, k1.sq ?? 2, k2.sq ?? 2, k3.sq ?? 2, t)),
    });
  }

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const stride = segs + 1;

  for (let s = 0; s < N; s++) {
    const sm = samples[s];
    const vCoord = s / Math.max(1, N - 1);
    for (let j = 0; j <= segs; j++) {
      const th = (j / segs) * Math.PI * 2;
      const ct = Math.cos(th);
      const st = Math.sin(th);
      const e = 2 / sm.sq;
      const sx = Math.sign(ct) * Math.pow(Math.abs(ct), e);
      const sz = Math.sign(st) * Math.pow(Math.abs(st), e);
      const zMod = sz > 0 ? sz * (1 + sm.frontBias) : sz * (1 - sm.frontBias * 0.45);
      pos.push(sm.x + sx * sm.rx, sm.y, sm.z + zMod * sm.rz);
      uv.push(j / segs, vCoord);
    }
  }

  for (let s = 0; s < N - 1; s++) {
    for (let j = 0; j < segs; j++) {
      const a = s * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  if (capEnds) {
    const botCenter = pos.length / 3;
    pos.push(samples[0].x, samples[0].y, samples[0].z);
    uv.push(0.5, 0);
    for (let j = 0; j < segs; j++) idx.push(botCenter, j, j + 1);

    const topCenter = pos.length / 3;
    const topOff = (N - 1) * stride;
    pos.push(samples[N - 1].x, samples[N - 1].y, samples[N - 1].z);
    uv.push(0.5, 1);
    for (let j = 0; j < segs; j++) idx.push(topCenter, topOff + j + 1, topOff + j);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  weldNormals(g);
  return g;
}

/** Adds subtle dusk moonlight rim lighting matching Forgotten Feline's night diorama. */
function addHumanDuskRim(mat: THREE.MeshStandardMaterial) {
  const uniforms = {
    uRimColor: { value: new THREE.Color(0x889bc6) },
    uRimStrength: { value: 0.24 },
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;'
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rimF = 1.0 - clamp(normal.z, 0.0, 1.0);
        float rimAmt = pow(max(0.0001, rimF), 2.8) * uRimStrength;
        totalEmissiveRadiance += uRimColor * rimAmt;`
      );
  };
  mat.customProgramCacheKey = () => 'human-dusk-rim-v1';
  return uniforms;
}

// Bone index constants
const B = {
  HIPS: 0,
  SPINE: 1,
  CHEST: 2,
  HEAD: 3,
  ARM_L: 4,
  FORE_L: 5,
  HAND_L: 6,
  ARM_R: 7,
  FORE_R: 8,
  HAND_R: 9,
  THIGH_L: 10,
  SHIN_L: 11,
  FOOT_L: 12,
  THIGH_R: 13,
  SHIN_R: 14,
  FOOT_R: 15,
} as const;

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

function matTRS(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return _m4.clone().compose(_p, _q, _s);
}

/**
 * Builds an anatomically proportioned, skinned 3D human NPC matching the
 * Forgotten Feline citizen reference sheet and Nova Scotia diorama aesthetic.
 * Renders as 1 SkinnedMesh + 1 contact shadow (plus optional vision cone & badge).
 */
export function createHumanNpcVisual(
  profileId: string,
  atlas: CitizenAtlasTextures,
  contactShadowTex: THREE.CanvasTexture
): HumanNpcVisual {
  const profile: HumanProfile = HUMAN_PROFILES[profileId] ?? HUMAN_PROFILES['citizen-01'];
  const root = new THREE.Group();
  root.name = `HumanNPC:${profile.id}`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Contact shadow on ground
  const shadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.42, 18)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.016;
  root.add(shadow);

  // Skeleton rig scaled to character height (canonical bind height = 1.75 m)
  const hScale = profile.height / 1.75;
  const sW = profile.shoulderScale;
  const wS = profile.waistScale;
  const shoulderX = 0.215 * sW;
  const hipX = 0.095 * Math.max(0.94, wS);

  const bones: THREE.Bone[] = Array.from({ length: 16 }, () => new THREE.Bone());
  bones[B.HIPS].position.set(0, 0.86, 0);
  bones[B.SPINE].position.set(0, 0.14, 0);
  bones[B.CHEST].position.set(0, 0.22, 0);
  bones[B.HEAD].position.set(0, 0.25, 0.01);

  bones[B.ARM_L].position.set(shoulderX, 0.18, 0);
  bones[B.FORE_L].position.set(0.014, -0.26, 0);
  bones[B.HAND_L].position.set(0.006, -0.24, 0.01);

  bones[B.ARM_R].position.set(-shoulderX, 0.18, 0);
  bones[B.FORE_R].position.set(-0.014, -0.26, 0);
  bones[B.HAND_R].position.set(-0.006, -0.24, 0.01);

  bones[B.THIGH_L].position.set(hipX, -0.02, 0);
  bones[B.SHIN_L].position.set(0, -0.39, 0);
  bones[B.FOOT_L].position.set(0, -0.38, 0);

  bones[B.THIGH_R].position.set(-hipX, -0.02, 0);
  bones[B.SHIN_R].position.set(0, -0.39, 0);
  bones[B.FOOT_R].position.set(0, -0.38, 0);

  bones[B.HIPS].add(bones[B.SPINE], bones[B.THIGH_L], bones[B.THIGH_R]);
  bones[B.SPINE].add(bones[B.CHEST]);
  bones[B.CHEST].add(bones[B.HEAD], bones[B.ARM_L], bones[B.ARM_R]);
  bones[B.ARM_L].add(bones[B.FORE_L]);
  bones[B.FORE_L].add(bones[B.HAND_L]);
  bones[B.ARM_R].add(bones[B.FORE_R]);
  bones[B.FORE_R].add(bones[B.HAND_R]);
  bones[B.THIGH_L].add(bones[B.SHIN_L]);
  bones[B.SHIN_L].add(bones[B.FOOT_L]);
  bones[B.THIGH_R].add(bones[B.SHIN_R]);
  bones[B.SHIN_R].add(bones[B.FOOT_R]);

  const rig = new THREE.Group();
  rig.scale.setScalar(hScale);
  rig.add(bones[B.HIPS]);
  root.add(rig);

  // Compute bind matrices relative to rig root
  rig.updateMatrixWorld(true);
  const rigInv = new THREE.Matrix4().copy(rig.matrixWorld).invert();
  const bindMat = (idx: number) =>
    new THREE.Matrix4().multiplyMatrices(rigInv, bones[idx].matrixWorld);

  const M_HIPS = bindMat(B.HIPS);
  const M_HEAD = bindMat(B.HEAD);
  const M_CHEST = bindMat(B.CHEST);
  const M_ORIGIN = new THREE.Matrix4();

  const builder = new HumanGeometryBuilder();
  const tempGeos: THREE.BufferGeometry[] = [];
  const tmp = <T extends THREE.BufferGeometry>(g: T): T => {
    tempGeos.push(g);
    return g;
  };

  // Helper to smoothly weight torso along world Y (0.80 .. 1.49)
  const weighTorso = (p: THREE.Vector3): Influence => {
    if (p.y < 0.96) return [[B.HIPS, 0.85], [B.SPINE, 0.15]];
    if (p.y < 1.12) {
      const t = (p.y - 0.96) / 0.16;
      return [[B.HIPS, 0.8 * (1 - t)], [B.SPINE, 0.2 + 0.65 * t], [B.CHEST, 0.15 * t]];
    }
    if (p.y < 1.30) {
      const t = (p.y - 1.12) / 0.18;
      return [[B.SPINE, 0.85 * (1 - t)], [B.CHEST, 0.15 + 0.85 * t]];
    }
    return [[B.CHEST, 1]];
  };

  // ========================================================
  // 1. CONTINUOUS SCULPTED TORSO + OUTER LAYERED GARMENT SHELL
  // ========================================================
  const hasOpenCoat =
    profile.topStyle === 'open-jacket' ||
    profile.topStyle === 'lab-coat' ||
    profile.topStyle === 'vest-tee';
  const hasCoatSkirt =
    profile.topStyle === 'lab-coat' ||
    profile.topStyle === 'slicker' ||
    profile.topStyle === 'turnout-coat';

  // Inner shirt / base torso loft (built in rig space y: 0.82 .. 1.48)
  const innerTorso = tmp(
    verticalLoft(
      [
        { y: 0.82, rx: 0.168 * wS, rz: 0.122 * wS, sq: 2.2 },
        { y: 0.93, rx: 0.172 * wS, rz: 0.126 * wS, sq: 2.2 },
        { y: 1.07, rx: 0.154 * wS, rz: 0.114 * wS, sq: 2.3 },
        { y: 1.24, rx: 0.184 * sW, rz: 0.13 * sW, frontBias: 0.12, sq: 2.35 },
        { y: 1.39, rx: 0.205 * sW, rz: 0.124 * sW, frontBias: 0.08, sq: 2.4 },
        { y: 1.47, rx: 0.085, rz: 0.075, sq: 2.0 },
      ],
      3,
      16
    )
  );
  const baseTorsoTile: AtlasTileId = hasOpenCoat
    ? profile.underShirtTile ?? 'poplin'
    : profile.topTile;
  const baseTorsoColor = hasOpenCoat ? profile.underShirtColor : profile.topColor;
  builder.add(innerTorso, baseTorsoTile, baseTorsoColor, M_ORIGIN, weighTorso, (p) =>
    p.y < 0.9 ? 0.86 : 1.0
  );

  // Outer coat / jacket / hoodie / slicker / apron / vest layer
  if (hasOpenCoat) {
    // Left & right open front jacket / vest / lab coat panels + back wrap
    const coatBotY = profile.topStyle === 'lab-coat' ? 0.64 : 0.87;
    const coatTopY = 1.43;
    const isVest = profile.topStyle === 'vest-tee';
    const outerBack = tmp(
      new THREE.CylinderGeometry(
        0.198 * sW,
        (profile.topStyle === 'lab-coat' ? 0.215 : 0.188) * wS,
        coatTopY - coatBotY,
        14,
        4,
        false,
        Math.PI * 0.2,
        Math.PI * 1.6
      )
    );
    outerBack.scale(1.06, 1, 0.72);
    builder.add(
      outerBack,
      profile.topTile,
      profile.topColor,
      matTRS(0, (coatTopY + coatBotY) / 2, -0.008),
      (p) => weighTorso({ ...p, y: p.y + (coatTopY + coatBotY) / 2 } as THREE.Vector3),
      (p) => (p.y < -0.15 ? 0.88 : 1.0)
    );

    // Sculpted lapels on open jackets / lab coats
    if (!isVest) {
      for (const sx of [-1, 1]) {
        const lapel = tmp(new THREE.BoxGeometry(0.068, 0.24, 0.025));
        builder.add(
          lapel,
          profile.topTile,
          profile.topColor,
          matTRS(sx * 0.072, 1.32, 0.132, -0.1, 0, sx * 0.22),
          () => [[B.CHEST, 1]],
          () => 1.04
        );
      }
    }
  } else if (hasCoatSkirt) {
    // Full-length foul-weather slicker or turnout coat lower skirt
    const skirt = tmp(
      verticalLoft(
        [
          { y: 0.63, rx: 0.21 * wS, rz: 0.158 * wS, sq: 2.2 },
          { y: 0.88, rx: 0.19 * wS, rz: 0.142 * wS, sq: 2.2 },
        ],
        2,
        14
      )
    );
    builder.add(skirt, profile.topTile, profile.topColor, M_ORIGIN, () => [
      [B.HIPS, 0.75],
      [B.THIGH_L, 0.125],
      [B.THIGH_R, 0.125],
    ]);
  }

  // Hoodie hood + kangaroo pocket + drawstrings
  if (profile.topStyle === 'hoodie') {
    const hood = tmp(new THREE.TorusGeometry(0.115, 0.042, 8, 14));
    builder.add(
      hood,
      profile.topTile,
      profile.topColor,
      matTRS(0, 1.46, -0.045, 0.65, 0, 0),
      () => [[B.CHEST, 1]],
      () => 0.92
    );
    const pocket = tmp(new THREE.BoxGeometry(0.22, 0.11, 0.032));
    builder.add(pocket, profile.topTile, profile.topColor, matTRS(0, 0.99, 0.122), () => [
      [B.HIPS, 0.5],
      [B.SPINE, 0.5],
    ]);
    for (const sx of [-1, 1]) {
      const string = tmp(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 5));
      builder.add(string, 'clean', 0xf2efe8, matTRS(sx * 0.035, 1.34, 0.138, -0.1, 0, sx * 0.08), () => [
        [B.CHEST, 1],
      ]);
    }
  }

  // Sweater rolled collar
  if (profile.topStyle === 'sweater' || profile.topStyle === 'apron-sweater') {
    const collar = tmp(new THREE.TorusGeometry(0.088, 0.024, 7, 14));
    builder.add(collar, profile.topTile, profile.topColor, matTRS(0, 1.46, 0.008, Math.PI / 2, 0, 0), () => [
      [B.CHEST, 1],
    ]);
  }

  // Collared shirt collar + optional tie
  if (
    profile.topStyle === 'collared-short' ||
    profile.tieColor !== undefined ||
    profile.topStyle === 'open-jacket'
  ) {
    const collar = tmp(new THREE.TorusGeometry(0.084, 0.018, 6, 12));
    builder.add(
      collar,
      'poplin',
      profile.underShirtColor,
      matTRS(0, 1.46, 0.01, Math.PI / 2 + 0.15, 0, 0),
      () => [[B.CHEST, 1]]
    );
    if (profile.tieColor !== undefined) {
      const tie = tmp(new THREE.BoxGeometry(0.04, 0.24, 0.018));
      builder.add(tie, 'poplin', profile.tieColor, matTRS(0, 1.32, 0.136, -0.08, 0, 0), () => [
        [B.CHEST, 1],
      ]);
    }
  }

  // Denim bib overalls (citizen-04 & farmer)
  if (profile.lowerStyle === 'overalls') {
    const bib = tmp(new THREE.BoxGeometry(0.22 * wS, 0.34, 0.04));
    builder.add(bib, 'denim', profile.lowerColor, matTRS(0, 1.15, 0.122, -0.06, 0, 0), () => [
      [B.SPINE, 0.55],
      [B.CHEST, 0.45],
    ]);
    const bibPocket = tmp(new THREE.BoxGeometry(0.11, 0.09, 0.02));
    builder.add(bibPocket, 'denim', profile.lowerColor, matTRS(0, 1.19, 0.144, -0.06, 0, 0), () => [
      [B.SPINE, 0.5],
      [B.CHEST, 0.5],
    ]);
    for (const sx of [-1, 1]) {
      const strap = tmp(new THREE.BoxGeometry(0.036, 0.24, 0.22));
      builder.add(strap, 'denim', profile.lowerColor, matTRS(sx * 0.095, 1.35, 0.015), () => [
        [B.CHEST, 1],
      ]);
      const button = tmp(new THREE.CylinderGeometry(0.012, 0.012, 0.014, 8));
      builder.add(
        button,
        'reflective',
        0xc9a04e,
        matTRS(sx * 0.088, 1.31, 0.136, Math.PI / 2, 0, 0),
        () => [[B.CHEST, 1]]
      );
    }
  }

  // Canvas / Diner Apron (shopkeeper & diner-staff)
  if (profile.apronColor !== undefined) {
    const apronTile: AtlasTileId = profile.id === 'diner-staff' ? 'stripe' : 'canvas';
    const skirt = tmp(
      new THREE.CylinderGeometry(
        0.188 * wS,
        0.212 * wS,
        0.48,
        14,
        1,
        true,
        -Math.PI * 0.35,
        Math.PI * 0.7
      )
    );
    skirt.scale(1.06, 1, 0.78);
    builder.add(skirt, apronTile, profile.apronColor, matTRS(0, 0.88, 0.015), () => [
      [B.HIPS, 0.85],
      [B.SPINE, 0.15],
    ]);
    const bib = tmp(new THREE.BoxGeometry(0.21, 0.24, 0.025));
    builder.add(bib, apronTile, profile.apronColor, matTRS(0, 1.24, 0.136, -0.08, 0, 0), () => [
      [B.CHEST, 1],
    ]);
    const pocket = tmp(new THREE.BoxGeometry(0.16, 0.1, 0.02));
    builder.add(pocket, apronTile, profile.apronColor, matTRS(0, 0.92, 0.155), () => [
      [B.HIPS, 1],
    ]);
    const tie = tmp(new THREE.TorusGeometry(0.185 * wS, 0.011, 6, 16));
    tie.scale(1.04, 0.78, 1);
    builder.add(tie, 'canvas', profile.apronColor, matTRS(0, 1.07, 0.01, Math.PI / 2, 0, 0), () => [
      [B.SPINE, 0.7],
      [B.HIPS, 0.3],
    ]);
    const neckLoop = tmp(new THREE.TorusGeometry(0.095, 0.009, 6, 12));
    builder.add(neckLoop, 'canvas', profile.apronColor, matTRS(0, 1.4, 0.03, 0.9, 0, 0), () => [
      [B.CHEST, 1],
    ]);
  }

  // Belt & buckle
  if (profile.beltColor !== undefined) {
    const belt = tmp(new THREE.TorusGeometry(0.168 * wS, 0.016, 6, 16));
    belt.scale(1.04, 0.78, 1);
    builder.add(belt, 'leather', profile.beltColor, matTRS(0, 0.97, 0.005, Math.PI / 2, 0, 0), () => [
      [B.HIPS, 0.75],
      [B.SPINE, 0.25],
    ]);
    const buckle = tmp(new THREE.BoxGeometry(0.044, 0.036, 0.018));
    builder.add(buckle, 'reflective', 0xc9a85c, matTRS(0, 0.97, 0.135 * wS), () => [
      [B.HIPS, 0.75],
      [B.SPINE, 0.25],
    ]);
  }

  // Knit scarf (citizen-08)
  if (profile.scarfColor !== undefined) {
    const wrap = tmp(new THREE.TorusGeometry(0.105, 0.032, 7, 14));
    builder.add(wrap, 'knit', profile.scarfColor, matTRS(0, 1.46, 0.012, Math.PI / 2 + 0.1, 0, 0), () => [
      [B.CHEST, 1],
    ]);
    const tail = tmp(new THREE.BoxGeometry(0.075, 0.22, 0.025));
    builder.add(tail, 'knit', profile.scarfColor, matTRS(-0.04, 1.32, 0.145, -0.06, 0, 0.08), () => [
      [B.CHEST, 1],
    ]);
  }

  // Stethoscope (hospital-doctor)
  if (profile.stethoscope) {
    const steth = tmp(new THREE.TorusGeometry(0.105, 0.01, 6, 16, Math.PI * 1.45));
    builder.add(
      steth,
      'clean',
      0x202630,
      matTRS(0, 1.38, 0.045, 0.95, 0, -Math.PI * 0.22),
      () => [[B.CHEST, 1]]
    );
    const bell = tmp(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10));
    builder.add(bell, 'reflective', 0xbcc4cf, matTRS(0.065, 1.24, 0.142, Math.PI / 2, 0, 0), () => [
      [B.CHEST, 1],
    ]);
  }

  // Reflective safety bands (firefighter & police-beat)
  if (profile.reflectiveTrim) {
    for (const y of [0.76, 1.08]) {
      const band = tmp(new THREE.TorusGeometry(0.185 * wS, 0.018, 6, 16));
      band.scale(1.06, 0.78, 1);
      builder.add(band, 'reflective', 0xdce646, matTRS(0, y, 0.005, Math.PI / 2, 0, 0), () => [
        [B.HIPS, 0.6],
        [B.SPINE, 0.4],
      ]);
    }
  }

  // Police/Hospital badge
  if (profile.badgeColor !== undefined) {
    const badge = tmp(new THREE.BoxGeometry(0.036, 0.044, 0.014));
    builder.add(badge, 'reflective', profile.badgeColor, matTRS(0.082 * sW, 1.32, 0.135 * sW), () => [
      [B.CHEST, 1],
    ]);
  }

  // Cross-body satchel strap & hip bag (citizen-03, citizen-06, postal-carrier)
  if (profile.crossBodyBagColor !== undefined) {
    const strap = tmp(new THREE.TorusGeometry(0.22, 0.013, 6, 18));
    strap.scale(0.88, 1.15, 0.65);
    builder.add(
      strap,
      'leather',
      profile.crossBodyBagColor,
      matTRS(0, 1.18, 0.01, 0, 0, 0.62),
      () => [
        [B.CHEST, 0.5],
        [B.SPINE, 0.5],
      ]
    );
    const bag = tmp(new THREE.BoxGeometry(0.09, 0.21, 0.22));
    builder.add(bag, 'leather', profile.crossBodyBagColor, matTRS(-0.205 * wS, 0.88, -0.02), () => [
      [B.HIPS, 0.85],
      [B.THIGH_R, 0.15],
    ]);
  }

  // ========================================================
  // 2. CONTINUOUS ARMS + HANDS (bound to arm -> forearm -> hand)
  // ========================================================
  function buildArm(isLeft: boolean): void {
    const sx = isLeft ? 1 : -1;
    const bUpper = isLeft ? B.ARM_L : B.ARM_R;
    const bFore = isLeft ? B.FORE_L : B.FORE_R;
    const bHand = isLeft ? B.HAND_L : B.HAND_R;
    const ax = sx * shoulderX;
    const ay = 1.40;

    const sleeveTile: AtlasTileId =
      profile.topStyle === 'vest-tee' ? profile.underShirtTile ?? 'poplin' : profile.topTile;
    const sleeveColor =
      profile.topStyle === 'vest-tee' ? profile.underShirtColor : profile.topColor;
    const isBareForearm = Boolean(profile.shortSleeves || profile.rolledSleeves);

    // Upper arm + forearm loft (y from 0 down to -0.50 relative to shoulder)
    const armGeo = tmp(
      verticalLoft(
        [
          { y: -0.50, rx: 0.036, rz: 0.036 },
          { y: -0.34, rx: 0.045, rz: 0.045 },
          { y: -0.26, rx: 0.048, rz: 0.048 }, // elbow
          { y: -0.10, rx: 0.056, rz: 0.056 },
          { y: 0.02, rx: 0.062, rz: 0.062 }, // deltoid cap
        ],
        2,
        10
      )
    );

    if (isBareForearm) {
      // Split sleeve (0.02..-0.23) and bare forearm (-0.23..-0.50)
      const sleeveEnd = profile.shortSleeves ? -0.17 : -0.27;
      const upperSleeve = tmp(
        verticalLoft(
          [
            { y: sleeveEnd, rx: 0.052, rz: 0.052 },
            { y: -0.1, rx: 0.058, rz: 0.058 },
            { y: 0.02, rx: 0.064, rz: 0.064 },
          ],
          2,
          10
        )
      );
      builder.add(upperSleeve, sleeveTile, sleeveColor, matTRS(ax, ay, 0), (p) =>
        p.y > -0.2 ? [[bUpper, 1]] : [[bUpper, 0.7], [bFore, 0.3]]
      );
      const bareFore = tmp(
        verticalLoft(
          [
            { y: -0.50, rx: 0.034, rz: 0.034 },
            { y: -0.35, rx: 0.043, rz: 0.043 },
            { y: sleeveEnd + 0.01, rx: 0.045, rz: 0.045 },
          ],
          2,
          10
        )
      );
      builder.add(bareFore, 'skin', profile.skinColor, matTRS(ax, ay, 0), (p) =>
        p.y < -0.3 ? [[bFore, 1]] : [[bUpper, 0.35], [bFore, 0.65]]
      );
    } else {
      builder.add(armGeo, sleeveTile, sleeveColor, matTRS(ax, ay, 0), (p) => {
        if (p.y > -0.2) return [[bUpper, 1]];
        if (p.y > -0.32) {
          const t = (-0.2 - p.y) / 0.12;
          return [[bUpper, 1 - t], [bFore, t]];
        }
        return [[bFore, 1]];
      });
      // Elbow patch on citizen-01
      if (profile.elbowPatchColor !== undefined) {
        const patch = tmp(new THREE.SphereGeometry(0.038, 8, 6));
        patch.scale(0.85, 1.15, 0.55);
        builder.add(
          patch,
          'leather',
          profile.elbowPatchColor,
          matTRS(ax, ay - 0.25, -0.042),
          () => [[bUpper, 0.5], [bFore, 0.5]]
        );
      }
      // Wrist cuff
      const cuff = tmp(new THREE.CylinderGeometry(0.041, 0.039, 0.035, 10));
      builder.add(cuff, sleeveTile, sleeveColor, matTRS(ax + sx * 0.014, ay - 0.485, 0), () => [
        [bFore, 1],
      ]);
    }

    // Reflective cuff stripe on firefighter
    if (profile.reflectiveTrim) {
      const band = tmp(new THREE.CylinderGeometry(0.044, 0.044, 0.032, 10));
      builder.add(band, 'reflective', 0xdce646, matTRS(ax + sx * 0.014, ay - 0.44, 0), () => [
        [bFore, 1],
      ]);
    }

    // Wristwatch on citizen-06 left wrist
    if (profile.id === 'citizen-06' && isLeft) {
      const watch = tmp(new THREE.CylinderGeometry(0.039, 0.039, 0.02, 10));
      builder.add(watch, 'leather', 0x3b2a1e, matTRS(ax + sx * 0.014, ay - 0.485, 0), () => [
        [bFore, 1],
      ]);
    }

    // Sculpted hand + thumb (skin or gloves)
    const handTile: AtlasTileId = profile.glovesColor !== undefined ? 'leather' : 'skin';
    const handColor = profile.glovesColor ?? profile.skinColor;
    const hx = ax + sx * 0.02;
    const hy = ay - 0.54;
    const palm = tmp(new THREE.SphereGeometry(0.038, 8, 6));
    palm.scale(0.75, 1.35, 0.85);
    builder.add(palm, handTile, handColor, matTRS(hx, hy, 0.012), () => [[bHand, 1]]);

    const thumb = tmp(new THREE.CapsuleGeometry(0.011, 0.026, 4, 6));
    builder.add(
      thumb,
      handTile,
      handColor,
      matTRS(hx - sx * 0.022, hy + 0.01, 0.03, 0.25, 0, sx * 0.4),
      () => [[bHand, 1]]
    );
  }

  buildArm(true);
  buildArm(false);

  // ========================================================
  // 3. CONTINUOUS LEGS + SCULPTED FOOTWEAR
  // ========================================================
  function buildLeg(isLeft: boolean): void {
    const sx = isLeft ? 1 : -1;
    const bThigh = isLeft ? B.THIGH_L : B.THIGH_R;
    const bShin = isLeft ? B.SHIN_L : B.SHIN_R;
    const bFoot = isLeft ? B.FOOT_L : B.FOOT_R;
    const lx = sx * hipX;

    const isShorts = profile.lowerStyle === 'shorts';
    const isCuffed =
      profile.lowerStyle === 'cuffed-jeans' ||
      profile.lowerStyle === 'overalls' ||
      profile.lowerStyle === 'ripped-jeans';

    if (isShorts) {
      // Khaki shorts down to just above knee, then bare calf + white sock
      const shortLeg = tmp(
        verticalLoft(
          [
            { y: 0.46, rx: 0.088, rz: 0.092, sq: 2.1 },
            { y: 0.65, rx: 0.096, rz: 0.1, sq: 2.1 },
            { y: 0.85, rx: 0.102, rz: 0.106, sq: 2.1 },
          ],
          2,
          10
        )
      );
      builder.add(shortLeg, profile.lowerTile, profile.lowerColor, matTRS(lx, 0, 0), (p) =>
        p.y > 0.52 ? [[bThigh, 1]] : [[bThigh, 0.7], [bShin, 0.3]]
      );
      const calf = tmp(
        verticalLoft(
          [
            { y: 0.11, rx: 0.044, rz: 0.046 },
            { y: 0.28, rx: 0.058, rz: 0.06 },
            { y: 0.47, rx: 0.062, rz: 0.064 },
          ],
          2,
          10
        )
      );
      builder.add(calf, 'skin', profile.skinColor, matTRS(lx, 0, 0), (p) =>
        p.y < 0.4 ? [[bShin, 1]] : [[bThigh, 0.35], [bShin, 0.65]]
      );
      const sock = tmp(new THREE.CylinderGeometry(0.046, 0.044, 0.07, 10));
      builder.add(sock, 'knit', 0xe8e8e5, matTRS(lx, 0.105, 0), () => [[bShin, 1]]);
    } else {
      const pantEndY = profile.lowerStyle === 'joggers' ? 0.13 : 0.10;
      const legGeo = tmp(
        verticalLoft(
          [
            { y: pantEndY, rx: 0.062, rz: 0.064, sq: 2.0 },
            { y: 0.28, rx: 0.07, rz: 0.072, sq: 2.0 },
            { y: 0.45, rx: 0.074, rz: 0.076, sq: 2.0 }, // knee
            { y: 0.66, rx: 0.088, rz: 0.092, sq: 2.0 },
            { y: 0.85, rx: 0.102, rz: 0.105, sq: 2.1 },
          ],
          2,
          12
        )
      );
      builder.add(legGeo, profile.lowerTile, profile.lowerColor, matTRS(lx, 0, 0), (p) => {
        if (p.y > 0.52) return [[bThigh, 1]];
        if (p.y > 0.38) {
          const t = (0.52 - p.y) / 0.14;
          return [[bThigh, 1 - t], [bShin, t]];
        }
        return [[bShin, 1]];
      });

      if (isCuffed) {
        const cuff = tmp(new THREE.CylinderGeometry(0.067, 0.067, 0.042, 12));
        builder.add(cuff, profile.lowerTile, profile.lowerColor, matTRS(lx, pantEndY + 0.02, 0), () => [
          [bShin, 1],
        ]);
      }

      if (profile.lowerStyle === 'ripped-jeans') {
        const rip = tmp(new THREE.BoxGeometry(0.075, 0.045, 0.02));
        builder.add(rip, 'skin', profile.skinColor, matTRS(lx, 0.45, 0.068), () => [
          [bThigh, 0.4],
          [bShin, 0.6],
        ]);
      }

      if (profile.lowerStyle === 'joggers') {
        const ankle = tmp(new THREE.CylinderGeometry(0.044, 0.042, 0.06, 10));
        builder.add(ankle, 'skin', profile.skinColor, matTRS(lx, 0.09, 0), () => [[bShin, 1]]);
      }
    }

    // Footwear (boot / sneaker / sea-boot / dress-shoe)
    const isBoot =
      profile.footwear === 'work-boots' ||
      profile.footwear === 'sea-boots' ||
      profile.footwear === 'high-tops';
    const shaftH =
      profile.footwear === 'sea-boots' ? 0.24 : isBoot ? 0.11 : 0.06;
    const shoeTile: AtlasTileId = profile.footwear === 'sneakers' ? 'canvas' : 'leather';

    const shaft = tmp(new THREE.CylinderGeometry(0.056, 0.058, shaftH, 10));
    builder.add(shaft, shoeTile, profile.shoeColor, matTRS(lx, 0.045 + shaftH * 0.42, -0.005), () => [
      [bFoot, 0.75],
      [bShin, 0.25],
    ]);

    const vamp = tmp(new THREE.SphereGeometry(0.062, 10, 8));
    vamp.scale(0.95, 0.62, 1.48);
    builder.add(vamp, shoeTile, profile.shoeColor, matTRS(lx, 0.046, 0.048), () => [[bFoot, 1]]);

    const sole = tmp(new THREE.BoxGeometry(0.118, 0.032, 0.23));
    builder.add(sole, 'clean', profile.soleColor, matTRS(lx, 0.016, 0.04), () => [[bFoot, 1]]);
  }

  buildLeg(true);
  buildLeg(false);

  // ========================================================
  // 4. SCULPTED HEAD, FACE, HAIR, BEARD & HEADGEAR
  // ========================================================
  // Neck
  const neck = tmp(new THREE.CylinderGeometry(0.054, 0.065, 0.09, 10));
  builder.add(neck, 'skin', profile.skinColor, matTRS(0, 0.025, 0).premultiply(M_HEAD), () => [
    [B.HEAD, 0.8],
    [B.CHEST, 0.2],
  ]);

  // Anatomical head (chin -> jaw -> cheekbones -> brow -> crown)
  const headLoft = tmp(
    verticalLoft(
      [
        { y: 0.03, rx: 0.055, rz: 0.068, frontBias: 0.15 },
        { y: 0.08, rx: 0.086, rz: 0.098, frontBias: 0.12 },
        { y: 0.15, rx: 0.098, rz: 0.106, frontBias: 0.06 },
        { y: 0.22, rx: 0.092, rz: 0.102 },
        { y: 0.27, rx: 0.058, rz: 0.066 },
      ],
      3,
      16
    )
  );
  builder.add(headLoft, 'skin', profile.skinColor, M_HEAD, () => [[B.HEAD, 1]], (p) =>
    p.y < 0.07 ? 0.88 : 1.0
  );

  // Ears
  for (const sx of [-1, 1]) {
    const ear = tmp(new THREE.SphereGeometry(0.023, 8, 6));
    ear.scale(0.45, 1.2, 0.8);
    builder.add(ear, 'skin', profile.skinColor, matTRS(sx * 0.098, 0.145, -0.008).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
  }

  // Eyes: crisp sclera oval + dark iris pupil + eyebrows
  for (const sx of [-1, 1]) {
    const sclera = tmp(new THREE.SphereGeometry(0.015, 8, 6));
    sclera.scale(1.15, 0.85, 0.45);
    builder.add(
      sclera,
      'clean',
      0xf7f5f0,
      matTRS(sx * 0.035, 0.16, 0.098).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
    const pupil = tmp(new THREE.SphereGeometry(0.009, 6, 6));
    pupil.scale(1, 1, 0.5);
    builder.add(
      pupil,
      'clean',
      0x1d2028,
      matTRS(sx * 0.035, 0.16, 0.104).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
    const brow = tmp(new THREE.BoxGeometry(0.032, 0.011, 0.016));
    builder.add(
      brow,
      'hair',
      profile.hairColor,
      matTRS(sx * 0.036, 0.184, 0.102, 0, 0, sx * -0.08).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  }

  // Sculpted nose bridge & tip
  const nose = tmp(new THREE.CapsuleGeometry(0.013, 0.028, 4, 6));
  builder.add(
    nose,
    'skin',
    profile.skinColor,
    matTRS(0, 0.135, 0.112, 0.35, 0, 0).premultiply(M_HEAD),
    () => [[B.HEAD, 1]],
    () => 0.96
  );

  // Subtle lip / mouth shadow
  if (profile.facialHair !== 'full-beard' && profile.facialHair !== 'silver-beard') {
    const mouth = tmp(new THREE.BoxGeometry(0.036, 0.008, 0.01));
    builder.add(
      mouth,
      'skin',
      0xa86f60,
      matTRS(0, 0.088, 0.098).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  }

  // Glasses (citizen-05 & hospital-doctor)
  if (profile.glasses) {
    for (const sx of [-1, 1]) {
      const rim = tmp(new THREE.TorusGeometry(0.022, 0.0038, 6, 12));
      builder.add(
        rim,
        'clean',
        0x202228,
        matTRS(sx * 0.036, 0.16, 0.112).premultiply(M_HEAD),
        () => [[B.HEAD, 1]]
      );
    }
    const bridge = tmp(new THREE.BoxGeometry(0.028, 0.004, 0.005));
    builder.add(
      bridge,
      'clean',
      0x202228,
      matTRS(0, 0.162, 0.114).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  }

  // Facial hair
  if (
    profile.facialHair === 'full-beard' ||
    profile.facialHair === 'silver-beard' ||
    profile.facialHair === 'trimmed-beard'
  ) {
    const bColor = profile.facialHair === 'silver-beard' ? 0xd2d4d8 : profile.hairColor;
    const isTrim = profile.facialHair === 'trimmed-beard';
    const beard = tmp(
      verticalLoft(
        [
          { y: isTrim ? 0.02 : -0.02, rx: 0.035, rz: 0.042 },
          { y: 0.05, rx: 0.082, rz: 0.086, frontBias: 0.18 },
          { y: 0.10, rx: 0.094, rz: 0.088, frontBias: 0.15 },
        ],
        2,
        12
      )
    );
    builder.add(beard, 'hair', bColor, matTRS(0, 0, 0.02).premultiply(M_HEAD), () => [[B.HEAD, 1]]);
  }
  if (profile.facialHair !== 'none') {
    const mColor = profile.facialHair === 'silver-beard' ? 0xd2d4d8 : profile.hairColor;
    const stache = tmp(new THREE.CapsuleGeometry(0.012, 0.048, 4, 8));
    builder.add(
      stache,
      'hair',
      mColor,
      matTRS(0, 0.104, 0.108, 0, 0, Math.PI / 2).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  }

  // Hairstyles
  const hCol = profile.hairColor;
  {
    const crownCap = tmp(
      new THREE.SphereGeometry(0.108, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    crownCap.scale(0.98, 1.0, 1.05);
    if (profile.hairStyle !== 'elder-sides') {
      builder.add(
        crownCap,
        'hair',
        hCol,
        matTRS(0, 0.185, -0.008).premultiply(M_HEAD),
        () => [[B.HEAD, 1]]
      );
    }

    if (profile.hairStyle === 'wavy-bob' || profile.hairStyle === 'curly') {
      const mul = profile.hairStyle === 'curly' ? 1.18 : 1.0;
      const backLocks = tmp(
        verticalLoft(
          [
            { y: 0.02, rx: 0.115 * mul, rz: 0.098 * mul },
            { y: 0.12, rx: 0.118 * mul, rz: 0.105 * mul },
            { y: 0.21, rx: 0.108 * mul, rz: 0.104 * mul },
          ],
          2,
          12
        )
      );
      builder.add(
        backLocks,
        'hair',
        hCol,
        matTRS(0, 0, -0.026).premultiply(M_HEAD),
        () => [[B.HEAD, 1]]
      );
      for (const sx of [-1, 1]) {
        const sideLock = tmp(new THREE.CapsuleGeometry(0.03 * mul, 0.12, 4, 8));
        builder.add(
          sideLock,
          'hair',
          hCol,
          matTRS(sx * 0.088, 0.12, 0.025, 0.1, 0, sx * -0.14).premultiply(M_HEAD),
          () => [[B.HEAD, 1]]
        );
      }
    } else if (profile.hairStyle === 'messy') {
      for (let i = 0; i < 4; i++) {
        const tuft = tmp(new THREE.ConeGeometry(0.032, 0.075, 6));
        builder.add(
          tuft,
          'hair',
          hCol,
          matTRS((i - 1.5) * 0.036, 0.255, 0.045 - Math.abs(i - 1.5) * 0.015, 0.6, 0, (i - 1.5) * -0.25).premultiply(
            M_HEAD
          ),
          () => [[B.HEAD, 1]]
        );
      }
    } else if (profile.hairStyle === 'ponytail') {
      const tail = tmp(new THREE.CapsuleGeometry(0.036, 0.13, 5, 8));
      builder.add(
        tail,
        'hair',
        hCol,
        matTRS(0, 0.16, -0.13, -0.45, 0, 0).premultiply(M_HEAD),
        () => [[B.HEAD, 1]]
      );
    } else if (profile.hairStyle === 'elder-sides') {
      const backHair = tmp(
        new THREE.CylinderGeometry(0.106, 0.102, 0.09, 12, 1, false, Math.PI * 0.45, Math.PI * 1.1)
      );
      builder.add(backHair, 'hair', hCol, matTRS(0, 0.155, -0.015).premultiply(M_HEAD), () => [
        [B.HEAD, 1],
      ]);
    }
  }

  // Headgear
  if (profile.hat === 'beanie') {
    const dome = tmp(
      new THREE.SphereGeometry(0.114, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    dome.scale(0.98, 1.08, 1.05);
    builder.add(dome, 'knit', profile.hatColor, matTRS(0, 0.19, -0.008).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const cuff = tmp(new THREE.TorusGeometry(0.108, 0.024, 7, 16));
    cuff.scale(0.98, 1.04, 1);
    builder.add(
      cuff,
      'knit',
      profile.hatColor,
      matTRS(0, 0.196, -0.008, Math.PI / 2, 0, 0).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  } else if (profile.hat === 'flat-cap') {
    const cap = tmp(new THREE.SphereGeometry(0.115, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45));
    cap.scale(1.02, 0.72, 1.18);
    builder.add(cap, 'tweed', profile.hatColor, matTRS(0, 0.21, 0.01).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const brim = tmp(new THREE.CylinderGeometry(0.105, 0.105, 0.014, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84));
    builder.add(brim, 'tweed', profile.hatColor, matTRS(0, 0.202, 0.068, 0.18, 0, 0).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
  } else if (profile.hat === 'backwards-cap') {
    const crown = tmp(new THREE.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.52));
    builder.add(crown, 'canvas', profile.hatColor, matTRS(0, 0.195, -0.005).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const visor = tmp(
      new THREE.CylinderGeometry(0.108, 0.108, 0.014, 12, 1, false, Math.PI * 0.62, Math.PI * 0.76)
    );
    builder.add(
      visor,
      'canvas',
      profile.hatAccentColor ?? profile.hatColor,
      matTRS(0, 0.2, -0.075, -0.18, 0, 0).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  } else if (profile.hat === 'police-cap' || profile.hat === 'postal-cap') {
    const band = tmp(new THREE.CylinderGeometry(0.114, 0.106, 0.055, 14));
    builder.add(band, 'poplin', profile.hatColor, matTRS(0, 0.22, -0.005).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const top = tmp(new THREE.CylinderGeometry(0.128, 0.114, 0.045, 14));
    builder.add(top, 'poplin', profile.hatColor, matTRS(0, 0.265, -0.005).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const visor = tmp(
      new THREE.CylinderGeometry(0.108, 0.108, 0.014, 12, 1, false, -Math.PI * 0.42, Math.PI * 0.84)
    );
    builder.add(visor, 'leather', 0x15181f, matTRS(0, 0.198, 0.072, 0.24, 0, 0).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const crest = tmp(new THREE.BoxGeometry(0.032, 0.034, 0.014));
    builder.add(
      crest,
      'reflective',
      profile.hatAccentColor ?? 0xd9b95b,
      matTRS(0, 0.245, 0.116).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  } else if (profile.hat === 'farm-hat') {
    const brim = tmp(new THREE.CylinderGeometry(0.22, 0.23, 0.018, 18));
    builder.add(brim, 'canvas', profile.hatColor, matTRS(0, 0.215, 0).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const crown = tmp(new THREE.CylinderGeometry(0.095, 0.115, 0.095, 14));
    builder.add(crown, 'canvas', profile.hatColor, matTRS(0, 0.26, 0).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const ribbon = tmp(new THREE.CylinderGeometry(0.114, 0.116, 0.022, 14));
    builder.add(
      ribbon,
      'poplin',
      profile.hatAccentColor ?? 0x5c3c24,
      matTRS(0, 0.228, 0).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  } else if (profile.hat === 'fire-helmet') {
    const dome = tmp(new THREE.SphereGeometry(0.125, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
    builder.add(dome, 'oilskin', profile.hatColor, matTRS(0, 0.205, -0.005).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const brim = tmp(new THREE.CylinderGeometry(0.165, 0.175, 0.018, 16));
    brim.scale(0.95, 1, 1.15);
    builder.add(
      brim,
      'oilskin',
      profile.hatColor,
      matTRS(0, 0.202, -0.02, -0.15, 0, 0).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
    const shield = tmp(new THREE.BoxGeometry(0.048, 0.056, 0.016));
    builder.add(
      shield,
      'reflective',
      profile.hatAccentColor ?? 0xe2c348,
      matTRS(0, 0.245, 0.122).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  } else if (profile.hat === 'souwester') {
    const dome = tmp(new THREE.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
    builder.add(dome, 'oilskin', profile.hatColor, matTRS(0, 0.2, -0.005).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const brim = tmp(new THREE.CylinderGeometry(0.16, 0.19, 0.032, 16));
    brim.scale(0.98, 1, 1.25);
    builder.add(
      brim,
      'oilskin',
      profile.hatColor,
      matTRS(0, 0.195, -0.03, -0.24, 0, 0).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  } else if (profile.hat === 'diner-cap') {
    const cap = tmp(new THREE.BoxGeometry(0.12, 0.065, 0.19));
    builder.add(cap, 'poplin', profile.hatColor, matTRS(0, 0.245, 0.01).premultiply(M_HEAD), () => [
      [B.HEAD, 1],
    ]);
    const band = tmp(new THREE.BoxGeometry(0.124, 0.016, 0.194));
    builder.add(
      band,
      'poplin',
      profile.hatAccentColor ?? 0xd94872,
      matTRS(0, 0.222, 0.01).premultiply(M_HEAD),
      () => [[B.HEAD, 1]]
    );
  }

  // ========================================================
  // 5. BAKED HANDHELD PROPS (Citizen #08 Grocery Bag, Farmer Produce Crate, etc.)
  // ========================================================
  if (profile.prop === 'grocery-bag') {
    const bag = tmp(new THREE.BoxGeometry(0.15, 0.24, 0.11));
    builder.add(bag, 'canvas', 0xc8ad82, matTRS(shoulderX + 0.04, 0.68, 0.04), () => [[B.HAND_L, 1]]);
    const greens = tmp(new THREE.SphereGeometry(0.055, 8, 6));
    builder.add(greens, 'poplin', 0x4f8442, matTRS(shoulderX + 0.04, 0.82, 0.04), () => [
      [B.HAND_L, 1],
    ]);
  } else if (profile.prop === 'med-bag') {
    const bag = tmp(new THREE.BoxGeometry(0.10, 0.18, 0.24));
    builder.add(bag, 'oilskin', 0xeef2f6, matTRS(-shoulderX - 0.04, 0.68, 0.02), () => [
      [B.HAND_R, 1],
    ]);
    const crossV = tmp(new THREE.BoxGeometry(0.012, 0.08, 0.026));
    const crossH = tmp(new THREE.BoxGeometry(0.012, 0.026, 0.08));
    builder.add(crossV, 'clean', 0xc82424, matTRS(-shoulderX - 0.092, 0.68, 0.02), () => [
      [B.HAND_R, 1],
    ]);
    builder.add(crossH, 'clean', 0xc82424, matTRS(-shoulderX - 0.092, 0.68, 0.02), () => [
      [B.HAND_R, 1],
    ]);
  } else if (profile.prop === 'fish-bucket') {
    const pail = tmp(new THREE.CylinderGeometry(0.105, 0.085, 0.22, 12));
    builder.add(pail, 'oilskin', 0x3b637c, matTRS(-shoulderX - 0.04, 0.66, 0.02), () => [
      [B.HAND_R, 1],
    ]);
  } else if (profile.prop === 'produce-crate') {
    const crate = tmp(new THREE.BoxGeometry(0.32, 0.18, 0.24));
    builder.add(crate, 'canvas', 0x946b42, matTRS(0, 0.96, 0.25), () => [
      [B.CHEST, 0.5],
      [B.HAND_L, 0.25],
      [B.HAND_R, 0.25],
    ]);
    for (const [ax, az, col] of [
      [-0.07, 0.24, 0xb8342a],
      [0.02, 0.26, 0xc94234],
      [0.08, 0.22, 0x628a3c],
    ] as [number, number, number][]) {
      const apple = tmp(new THREE.SphereGeometry(0.04, 7, 6));
      builder.add(apple, 'clean', col, matTRS(ax, 1.07, az), () => [[B.CHEST, 1]]);
    }
  } else if (profile.prop === 'diner-tray') {
    const tray = tmp(new THREE.CylinderGeometry(0.15, 0.14, 0.016, 14));
    builder.add(tray, 'reflective', 0xcad0d8, matTRS(shoulderX + 0.02, 1.03, 0.22), () => [
      [B.HAND_L, 1],
    ]);
    const pot = tmp(new THREE.CylinderGeometry(0.042, 0.052, 0.12, 10));
    builder.add(pot, 'clean', 0x202630, matTRS(shoulderX + 0.02, 1.09, 0.22), () => [
      [B.HAND_L, 1],
    ]);
  } else if (profile.prop === 'clipboard') {
    const board = tmp(new THREE.BoxGeometry(0.17, 0.22, 0.016));
    builder.add(board, 'leather', 0x6e4a2a, matTRS(shoulderX + 0.03, 0.99, 0.22, -0.75, 0, 0), () => [
      [B.HAND_L, 1],
    ]);
    const sheet = tmp(new THREE.BoxGeometry(0.14, 0.18, 0.018));
    builder.add(sheet, 'clean', 0xf0ece0, matTRS(shoulderX + 0.03, 0.995, 0.225, -0.75, 0, 0), () => [
      [B.HAND_L, 1],
    ]);
  }

  // Dispose temporary construction geometries
  for (const tg of tempGeos) tg.dispose();

  // Build single SkinnedMesh for the entire character!
  const skinnedGeo = trackGeo(builder.build());
  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: atlas.albedo,
      bumpMap: atlas.bump,
      bumpScale: 0.012,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.04,
    })
  );
  addHumanDuskRim(bodyMat);

  const skeleton = new THREE.Skeleton(bones);
  const skinnedMesh = new THREE.SkinnedMesh(skinnedGeo, bodyMat);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.bind(skeleton, M_ORIGIN);
  rig.add(skinnedMesh);

  // ========================================================
  // 6. OPTIONAL TOGGLEABLE PROPS FOR SHOPKEEPER (CRATE & CLIPBOARD)
  // ========================================================
  let carriedCrate: THREE.Group | null = null;
  let clipboardGroup: THREE.Group | null = null;
  if (profile.prop === 'crate-clipboard') {
    const crateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8d633b, roughness: 0.82 }));
    const crateDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x624224, roughness: 0.88 }));
    carriedCrate = new THREE.Group();
    carriedCrate.position.set(0, -0.22, 0.34);
    bones[B.CHEST].add(carriedCrate);
    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.28, 0.3)), crateDarkMat);
    core.castShadow = true;
    carriedCrate.add(core);
    const slatF = trackGeo(new THREE.BoxGeometry(0.44, 0.068, 0.02));
    for (const sy of [-0.1, 0, 0.1]) {
      for (const sz of [-0.155, 0.155]) {
        const s = new THREE.Mesh(slatF, crateMat);
        s.position.set(0, sy, sz);
        carriedCrate.add(s);
      }
    }

    clipboardGroup = new THREE.Group();
    clipboardGroup.position.set(0.16, -0.24, 0.29);
    clipboardGroup.rotation.set(-0.58, -0.22, 0);
    const board = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.19, 0.25, 0.016)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x7a512e, roughness: 0.72 }))
    );
    const paper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.16, 0.205, 0.02)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 0.9 }))
    );
    paper.position.set(0, -0.01, 0.002);
    clipboardGroup.add(board, paper);
    bones[B.CHEST].add(clipboardGroup);
  }

  // ========================================================
  // 7. OPTIONAL VISION CONE & OVERHEAD SUSPICION BADGE (? / !)
  // ========================================================
  let coneMat: THREE.MeshBasicMaterial | null = null;
  let badgeSprite: THREE.Sprite | null = null;
  let badgeCtx: CanvasRenderingContext2D | null = null;
  let badgeTex: THREE.CanvasTexture | null = null;
  let lastBadgeKey = '';

  if (profile.hasVisionCone) {
    const coneGeo = trackGeo(
      new THREE.RingGeometry(
        0.45,
        5.8,
        20,
        1,
        -Math.PI / 2 - (50 * Math.PI) / 180,
        (100 * Math.PI) / 180
      )
    );
    coneMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xc8d9ef,
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const visionCone = new THREE.Mesh(coneGeo, coneMat);
    visionCone.rotation.x = -Math.PI / 2;
    visionCone.rotation.z = Math.PI;
    visionCone.position.y = 0.032;
    rig.add(visionCone);

    const badgeCanvas = document.createElement('canvas');
    badgeCanvas.width = 128;
    badgeCanvas.height = 128;
    badgeCtx = badgeCanvas.getContext('2d')!;
    badgeTex = new THREE.CanvasTexture(badgeCanvas);
    badgeTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(badgeTex);

    const badgeMat = trackMat(
      new THREE.SpriteMaterial({
        map: badgeTex,
        transparent: true,
        depthTest: false,
      })
    );
    badgeSprite = new THREE.Sprite(badgeMat);
    badgeSprite.position.set(0, profile.height + 0.5, 0);
    badgeSprite.scale.set(0.7, 0.7, 1);
    badgeSprite.visible = false;
    root.add(badgeSprite);
  }

  function redrawBadge(symbol: '?' | '!', fill: number, color: string): void {
    if (!badgeCtx || !badgeTex) return;
    const key = `${symbol}:${Math.round(fill * 20)}:${color}`;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;

    badgeCtx.clearRect(0, 0, 128, 128);
    badgeCtx.fillStyle = 'rgba(14, 20, 32, 0.88)';
    badgeCtx.beginPath();
    badgeCtx.arc(64, 64, 44, 0, Math.PI * 2);
    badgeCtx.fill();

    badgeCtx.strokeStyle = color;
    badgeCtx.lineWidth = 8;
    badgeCtx.beginPath();
    badgeCtx.arc(
      64,
      64,
      42,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, fill)
    );
    badgeCtx.stroke();

    badgeCtx.fillStyle = '#fff8ec';
    badgeCtx.font = '700 54px sans-serif';
    badgeCtx.textAlign = 'center';
    badgeCtx.textBaseline = 'middle';
    badgeCtx.fillText(symbol, 64, 68);
    badgeTex.needsUpdate = true;
  }

  let prevDist = 0;

  function update(
    state: Pick<
      NpcState,
      'x' | 'z' | 'facing' | 'headAngle' | 'mode' | 'suspicion' | 'distanceWalked' | 'active'
    > & { carryingBox?: boolean; sheltering?: boolean },
    time: number,
    dt: number,
    rainIntensity = 0
  ): void {
    root.visible = state.active;
    if (!state.active) return;

    root.position.set(state.x, 0, state.z);
    rig.rotation.y = state.facing;
    bones[B.HEAD].rotation.y = state.headAngle;

    const deltaDist = state.distanceWalked - prevDist;
    prevDist = state.distanceWalked;
    const isMoving = deltaDist > 0.0004;
    const damp = dt > 0 ? 1 - Math.exp(-11 * dt) : 1;

    // Slight rain-gloss boost when storming
    bodyMat.roughness = THREE.MathUtils.lerp(0.84, 0.56, rainIntensity);

    if (isMoving) {
      const phase = state.distanceWalked * 3.8;
      const swing = Math.sin(phase);
      const liftL = Math.max(0, Math.cos(phase));
      const liftR = Math.max(0, -Math.cos(phase));

      bones[B.THIGH_L].rotation.x = swing * 0.44;
      bones[B.SHIN_L].rotation.x = liftL * 0.52;
      bones[B.FOOT_L].rotation.x = -swing * 0.14 - liftL * 0.16;

      bones[B.THIGH_R].rotation.x = -swing * 0.44;
      bones[B.SHIN_R].rotation.x = liftR * 0.52;
      bones[B.FOOT_R].rotation.x = swing * 0.14 - liftR * 0.16;

      bones[B.HIPS].position.y = 0.86 + Math.abs(Math.cos(phase)) * 0.028;
      bones[B.CHEST].rotation.y = -swing * 0.065;
      bones[B.SPINE].rotation.x = state.sheltering ? 0.12 : 0.04;
    } else {
      bones[B.THIGH_L].rotation.x = THREE.MathUtils.lerp(bones[B.THIGH_L].rotation.x, 0, damp);
      bones[B.SHIN_L].rotation.x = THREE.MathUtils.lerp(bones[B.SHIN_L].rotation.x, 0.03, damp);
      bones[B.FOOT_L].rotation.x = THREE.MathUtils.lerp(bones[B.FOOT_L].rotation.x, 0, damp);

      bones[B.THIGH_R].rotation.x = THREE.MathUtils.lerp(bones[B.THIGH_R].rotation.x, 0, damp);
      bones[B.SHIN_R].rotation.x = THREE.MathUtils.lerp(bones[B.SHIN_R].rotation.x, 0.03, damp);
      bones[B.FOOT_R].rotation.x = THREE.MathUtils.lerp(bones[B.FOOT_R].rotation.x, 0, damp);

      bones[B.HIPS].position.y = THREE.MathUtils.lerp(
        bones[B.HIPS].position.y,
        0.86 + Math.sin(time * 1.7) * 0.004,
        damp
      );
      bones[B.CHEST].rotation.y = THREE.MathUtils.lerp(bones[B.CHEST].rotation.y, 0, damp);
      bones[B.SPINE].rotation.x = THREE.MathUtils.lerp(bones[B.SPINE].rotation.x, 0, damp);
    }

    // Arm animation tailored to carried props & state
    const carryingBox = Boolean(state.carryingBox);
    if (carriedCrate) carriedCrate.visible = carryingBox;
    if (clipboardGroup) clipboardGroup.visible = !carryingBox && state.mode !== 'APPROACH';

    if (carryingBox || profile.prop === 'produce-crate') {
      bones[B.ARM_L].rotation.x = THREE.MathUtils.lerp(bones[B.ARM_L].rotation.x, -0.45, damp);
      bones[B.FORE_L].rotation.x = THREE.MathUtils.lerp(bones[B.FORE_L].rotation.x, -0.9, damp);
      bones[B.ARM_R].rotation.x = THREE.MathUtils.lerp(bones[B.ARM_R].rotation.x, -0.45, damp);
      bones[B.FORE_R].rotation.x = THREE.MathUtils.lerp(bones[B.FORE_R].rotation.x, -0.9, damp);
    } else if (profile.prop === 'crate-clipboard') {
      if (state.mode === 'APPROACH') {
        const swing = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.45 : 0;
        bones[B.ARM_L].rotation.x = THREE.MathUtils.lerp(bones[B.ARM_L].rotation.x, -swing, damp);
        bones[B.FORE_L].rotation.x = THREE.MathUtils.lerp(bones[B.FORE_L].rotation.x, -0.35, damp);
        bones[B.ARM_R].rotation.x = THREE.MathUtils.lerp(bones[B.ARM_R].rotation.x, swing, damp);
        bones[B.FORE_R].rotation.x = THREE.MathUtils.lerp(bones[B.FORE_R].rotation.x, -0.35, damp);
      } else {
        bones[B.ARM_L].rotation.x = THREE.MathUtils.lerp(bones[B.ARM_L].rotation.x, -0.35, damp);
        bones[B.FORE_L].rotation.x = THREE.MathUtils.lerp(bones[B.FORE_L].rotation.x, -0.9, damp);
        const rSwing = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.2 : -0.16;
        bones[B.ARM_R].rotation.x = THREE.MathUtils.lerp(bones[B.ARM_R].rotation.x, rSwing, damp);
        bones[B.FORE_R].rotation.x = THREE.MathUtils.lerp(
          bones[B.FORE_R].rotation.x,
          isMoving ? -0.25 : -0.62,
          damp
        );
      }
    } else {
      const swing = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.36 : 0;
      const holdL = profile.prop === 'clipboard' || profile.prop === 'diner-tray';
      const holdR = profile.prop === 'med-bag' || profile.prop === 'fish-bucket';

      bones[B.ARM_L].rotation.x = THREE.MathUtils.lerp(
        bones[B.ARM_L].rotation.x,
        holdL ? -0.35 : -swing,
        damp
      );
      bones[B.FORE_L].rotation.x = THREE.MathUtils.lerp(
        bones[B.FORE_L].rotation.x,
        holdL ? -0.82 : isMoving ? -0.25 : -0.1,
        damp
      );
      bones[B.ARM_R].rotation.x = THREE.MathUtils.lerp(
        bones[B.ARM_R].rotation.x,
        holdR ? -0.08 : swing,
        damp
      );
      bones[B.FORE_R].rotation.x = THREE.MathUtils.lerp(
        bones[B.FORE_R].rotation.x,
        holdR ? -0.18 : isMoving ? -0.25 : -0.1,
        damp
      );
    }

    // Optional vision cone & overhead ?/! badge
    if (coneMat && badgeSprite) {
      if (state.mode === 'APPROACH') {
        coneMat.color.setHex(0xe86446);
        coneMat.opacity = 0.2;
        badgeSprite.visible = true;
        redrawBadge('!', 1, '#ef6b4a');
        badgeSprite.position.y = profile.height + 0.52 + Math.sin(time * 7) * 0.04;
      } else if (state.mode === 'ALERT' || state.suspicion > 0.14) {
        coneMat.color.setHex(0xf7b94a);
        coneMat.opacity = 0.14;
        badgeSprite.visible = true;
        redrawBadge('?', state.suspicion, '#f5b841');
        badgeSprite.position.y = profile.height + 0.48;
      } else {
        coneMat.color.setHex(0xc8d9ef);
        coneMat.opacity = 0.055;
        badgeSprite.visible = false;
      }
    }
  }

  return {
    root,
    update,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
