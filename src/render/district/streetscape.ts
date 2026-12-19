import * as THREE from 'three';
import { SOUTH_CURB_Z, STREETLAMP_HEAD_Y, STREETLAMP_POSTS } from '../../world/harbourStreet';
import type { TownKit } from '../townKit';
import { districtMats } from './archetypes';

/**
 * Shared ground for Harbour Street: the south curb & sidewalk, lots and lawns
 * on both sides, crosswalks, end-of-street barricades and the switched streetlamps.
 */
export function buildStreetscape(kit: TownKit): void {
  const { root, mats, addBox, addPlane, addCyl } = kit;
  const d = districtMats(kit);

  // ---------- South side of the street ----------
  addBox(root, 96, 0.09, 0.22, 0.5, 0.03, SOUTH_CURB_Z - 0.05, mats.curb, false, true);
  addPlane(root, 96, 0.45, 0.5, 0.008, SOUTH_CURB_Z - 0.32, mats.gutter);
  addBox(root, 96, 0.05, 1.95, 0.5, 0.012, 18.04, mats.sidewalk, false, true);
  // Front & back yards across the street
  addPlane(root, 96, 10.6, 0.5, 0.009, 24.32, mats.grass, 4);
  // Segmented back-yard picket fences aligned behind each South Row building,
  // opening every cut-through alley mouth into the Cobble Back Lane.
  for (const [x1, x2] of [
    [-45.0, -33.2],
    [-26.8, -21.2],
    [-11.8, -5.2],
    [-2.8, 2.3],
    [4.7, 9.3],
    [11.7, 17.8],
    [20.2, 26.8],
    [30.2, 35.8],
    [38.2, 46.0],
  ] as [number, number][]) {
    kit.buildPicketSegment(x1, 28.88, x2, 28.88, 1.15);
  }

  // ---------- North side extensions ----------
  // West: sidewalk in front of the police station & firehall, lots behind
  addBox(root, 32, 0.05, 2.0, -30.25, 0.012, 8.6, mats.sidewalk, false, true);
  addPlane(root, 26.5, 15.4, -32.75, 0.008, -9.7, mats.gravel, 4);
  addPlane(root, 32.5, 9.6, -29.75, 0.007, 2.8, mats.grass, 4);
  // Firehall apron (concrete) where the engines roll out
  addPlane(root, 11.5, 2.1, -39.25, 0.03, 8.62, d.concreteFloor);
  // East: sidewalk, lawns and the hospital service lot
  addBox(root, 26.4, 0.05, 1.25, 34.0, 0.012, 9.0, mats.sidewalk, false, true);
  addPlane(root, 26, 13.4, 34.0, 0.009, 1.7, mats.grass, 4);
  addPlane(root, 26, 12.4, 34.0, 0.006, -11.2, mats.asphalt, 4.5);
  for (const [x, z, h] of [
    [-46.8, -12.5, 8.2],
    [-47.2, -2.0, 6.8],
    [-45.0, -15.0, 6.0],
    [48.0, -12.0, 7.6],
    [48.2, -1.5, 6.4],
    [46.2, -15.5, 5.8],
    [-21.8, -9.5, 6.4],
    [21.8, -13.0, 7.0],
  ] as [number, number, number][]) {
    kit.addSpruce(x, z, h);
  }
  for (const bx of [-30, -22, 16, 26, 40]) {
    addCyl(root, 0.13, 0.16, 0.45, bx, 0.24, -17.3, mats.darkMetal, 10);
  }

  // ---------- Street furniture ----------
  // Zebra crosswalks: alley mouth, police station and hospital entrance
  const zebraMat = kit.std({ color: 0xd8dade, roughness: 0.55 });
  for (const cx of [0.6, -26.0, 36.6]) {
    for (let i = 0; i < 7; i++) {
      addPlane(root, 2.8, 0.42, cx, 0.012, 10.45 + i * 0.95, zebraMat);
    }
  }
  for (const [gx, gz] of [
    [-26.0, 10.15],
    [30.0, 10.15],
    [16.5, SOUTH_CURB_Z - 0.4],
    [-36.0, SOUTH_CURB_Z - 0.4],
  ] as [number, number][]) {
    kit.addGrate(gx, gz);
  }
  for (const [px, pz, rx, rz, rot] of [
    [-20.5, 12.2, 1.2, 0.6, 0.4],
    [14.5, 14.6, 1.0, 0.5, 1.2],
    [28.5, 13.4, 1.3, 0.6, 2.0],
    [-38.0, 13.8, 1.1, 0.55, 0.7],
    [-8.0, 15.8, 0.9, 0.45, 0.3],
    [6.5, 18.2, 0.7, 0.35, 1.0],
    [-31.0, 18.3, 0.8, 0.4, 2.4],
    [41.0, 15.4, 1.0, 0.5, 0.9],
  ] as [number, number, number, number, number][]) {
    kit.addPuddle(px, pz, rx, rz, rot);
  }

  // End-of-street barricades: the town continues, but not for this cat
  const stripeTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 16;
    const ctx = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e0662a' : '#ece6da';
      ctx.beginPath();
      ctx.moveTo(i * 16, 16);
      ctx.lineTo(i * 16 + 16, 0);
      ctx.lineTo(i * 16 + 32, 0);
      ctx.lineTo(i * 16 + 16, 16);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    kit.trackTexture(t);
    return t;
  })();
  const stripeMat = kit.std({ map: stripeTex, roughness: 0.6 });
  for (const bx of [-45.7, 46.7]) {
    for (const [z0, z1] of [
      [10.2, 13.0],
      [13.8, 16.6],
    ] as [number, number][]) {
      const len = z1 - z0;
      const zc = (z0 + z1) / 2;
      for (const y of [0.95, 0.6]) addBox(root, 0.06, 0.2, len, bx, y, zc, stripeMat);
      for (const lz of [z0 + 0.2, z1 - 0.2]) {
        const leg = addBox(root, 0.06, 1.1, 0.06, bx - 0.15, 0.52, lz, mats.darkMetal, false);
        leg.rotation.z = 0.25;
        const leg2 = addBox(root, 0.06, 1.1, 0.06, bx + 0.15, 0.52, lz, mats.darkMetal, false);
        leg2.rotation.z = -0.25;
      }
    }
    const lantern = addCyl(root, 0.08, 0.08, 0.14, bx, 1.16, 13.4, d.redLamp, 8, false);
    lantern.castShadow = false;
  }

  // ---------- Switched streetlamps (gameplay lamps, decal-only light) ----------
  const ironMat = mats.darkMetal;
  for (const p of STREETLAMP_POSTS) {
    const dir = p.side === 'north' ? 1 : -1;
    const headZ = p.z + dir * 0.45;
    addCyl(root, 0.16, 0.2, 0.35, p.x, 0.17, p.z, ironMat, 10);
    addCyl(root, 0.055, 0.075, STREETLAMP_HEAD_Y, p.x, STREETLAMP_HEAD_Y / 2, p.z, ironMat, 8);
    const arm = addBox(root, 0.05, 0.05, 0.6, p.x, STREETLAMP_HEAD_Y + 0.28, p.z + dir * 0.25, ironMat, false);
    arm.rotation.x = dir * 0.18;
    // Lantern head: cap, glass box with synced bulb, finial
    const cap = new THREE.Mesh(kit.trackGeo(new THREE.ConeGeometry(0.24, 0.2, 4)), ironMat);
    cap.position.set(p.x, STREETLAMP_HEAD_Y + 0.3, headZ);
    cap.rotation.y = Math.PI / 4;
    cap.castShadow = true;
    root.add(cap);
    addBox(root, 0.22, 0.3, 0.22, p.x, STREETLAMP_HEAD_Y + 0.07, headZ, kit.lampBulbMat(p.id), false, false);
    addBox(root, 0.26, 0.04, 0.26, p.x, STREETLAMP_HEAD_Y - 0.1, headZ, ironMat, false);
    // The mirrored image lands ~(h, h) toward the camera: on wet asphalt for the
    // north posts, but in the front yards (grass) for the south ones — skip those.
    if (p.side === 'north') kit.addReflection(p.x, STREETLAMP_HEAD_Y, headZ, 0xffc27a, 0.7, 0.8, p.id, 2.2);
  }
}
