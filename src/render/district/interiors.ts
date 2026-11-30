import * as THREE from 'three';
import { innerRect, type InteriorProp, type InteriorSpec } from '../../world/interiors';
import type { TownKit } from '../townKit';

/**
 * Room dressing for enterable buildings: floor, wall lining and furniture.
 *
 * Everything goes into one `contents` group that is only drawn while the cat is
 * inside (see TownKit.registerInterior), so none of it costs anything from the street.
 *
 * Rules (HANDOFF §7):
 *  - Furniture is built from un-rotated boxes: rotating a textured box after `addBox`
 *    would break world-scale UVs, and the iso camera never needs it.
 *  - Tall pieces (> ~0.9 m) stand against the −X / −Z walls, never in the camera-facing
 *    half of the room, or they would hide the cat.
 *  - Props the spec marks `solid: false` are visual only: the cat walks through them.
 *  - Materials are plain (not fade clones): contents are shown or hidden as a whole.
 */

interface InteriorMats {
  wallpaper: THREE.MeshStandardMaterial;
  wainscot: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  counterTop: THREE.MeshStandardMaterial;
  appliance: THREE.MeshStandardMaterial;
  castIron: THREE.MeshStandardMaterial;
  upholstery: THREE.MeshStandardMaterial;
  rugRed: THREE.MeshStandardMaterial;
  rugTrim: THREE.MeshStandardMaterial;
  lampShade: THREE.MeshStandardMaterial;
  books: THREE.MeshStandardMaterial[];
  frames: THREE.MeshStandardMaterial[];
  glow: THREE.MeshBasicMaterial;
}

const cache = new WeakMap<TownKit, InteriorMats>();

function interiorMats(kit: TownKit): InteriorMats {
  const hit = cache.get(kit);
  if (hit) return hit;
  const { std } = kit;
  const bookColors = [0x7a2f2f, 0x2f4a6b, 0x6b5a46];
  const frameColors = [0x3a5a6e];
  const m: InteriorMats = {
    wallpaper: std({ color: 0x8c6f58, roughness: 0.92 }),
    wainscot: std({ color: 0x4a3526, roughness: 0.8 }),
    floor: std({ color: 0x5a4330, roughness: 0.78 }),
    wood: std({ color: 0x6a4e34, roughness: 0.75 }),
    darkWood: std({ color: 0x3f2d20, roughness: 0.8 }),
    counterTop: std({ color: 0xcfc6b4, roughness: 0.55 }),
    appliance: std({ color: 0xd8d4c8, roughness: 0.45, metalness: 0.2 }),
    castIron: std({ color: 0x2a2826, roughness: 0.55, metalness: 0.5 }),
    upholstery: std({ color: 0x7a2f2f, roughness: 0.95 }),
    rugRed: std({ color: 0x7a3a2e, roughness: 1 }),
    rugTrim: std({ color: 0xc9a46a, roughness: 1 }),
    lampShade: std({ color: 0xffe2b0, emissive: 0xffc98a, emissiveIntensity: 1.6, roughness: 0.6 }),
    books: bookColors.map((color) => std({ color, roughness: 0.85 })),
    frames: frameColors.map((color) => std({ color, roughness: 0.7 })),
    glow: kit.additive(0xffc27a, kit.tex.glowTex, 0.2),
  };
  cache.set(kit, m);
  return m;
}

type Furniture = (kit: TownKit, parent: THREE.Object3D, p: InteriorProp, m: InteriorMats) => void;

const FLOOR_Y = 0.03;

/** Kind -> builder. Add new furniture here and reference its kind from a spec. */
const FURNITURE: Record<string, Furniture> = {
  fridge(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, p.h, d, cx, p.h / 2, cz, m.appliance);
    // Door seam and handles on the camera-facing (+Z) face
    kit.addBox(g, w * 0.96, 0.025, 0.02, cx, p.h * 0.66, p.maxZ + 0.01, m.castIron, false, false);
    for (const hy of [p.h * 0.8, p.h * 0.5]) kit.addBox(g, 0.03, 0.28, 0.03, p.maxX - 0.1, hy, p.maxZ + 0.03, m.castIron, false, false);
  },

  counter(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, p.h - 0.05, d, cx, (p.h - 0.05) / 2, cz, m.wood);
    kit.addBox(g, w + 0.04, 0.05, d + 0.04, cx, p.h - 0.025, cz, m.counterTop, false);
    // Cabinet door seams
    for (let x = p.minX + 0.55; x < p.maxX - 0.2; x += 0.55) kit.addBox(g, 0.015, p.h - 0.2, 0.02, x, (p.h - 0.05) / 2, p.maxZ + 0.01, m.darkWood, false, false);
    // Sink basin and tap
    kit.addBox(g, 0.55, 0.03, 0.3, cx + 0.3, p.h + 0.01, cz, m.castIron, false, false);
    kit.addBox(g, 0.04, 0.22, 0.04, cx + 0.3, p.h + 0.11, p.minZ + 0.08, m.appliance, false, false);
    // Upper cabinets hang against the street wall (high and far: never over the cat)
    kit.addBox(g, w * 0.8, 0.62, 0.34, cx - w * 0.1, 1.85, p.minZ + 0.17, m.wood);
  },

  stove(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, p.h, d, cx, p.h / 2, cz, m.castIron);
    // Door with a handle on the camera-facing +X face, cold and dark
    kit.addBox(g, 0.03, p.h * 0.5, d * 0.6, p.maxX + 0.015, p.h * 0.5, cz, m.darkWood, false, false);
    kit.addBox(g, 0.04, 0.04, 0.16, p.maxX + 0.04, p.h * 0.55, cz, m.appliance, false, false);
    // Stovepipe up the wall
    kit.addCyl(g, 0.07, 0.07, 3.0, p.minX + 0.2, p.h + 1.5, cz, m.castIron, 10, false);
  },

  bookshelf(kit, g, p, m) {
    const d = p.maxZ - p.minZ;
    const cz = (p.minZ + p.maxZ) / 2;
    const depth = p.maxX - p.minX;
    kit.addBox(g, 0.04, p.h, d, p.minX + 0.02, p.h / 2, cz, m.darkWood);
    for (const sz of [p.minZ + 0.02, p.maxZ - 0.02]) kit.addBox(g, depth, p.h, 0.04, (p.minX + p.maxX) / 2, p.h / 2, sz, m.darkWood);
    const rows = 4;
    for (let r = 0; r <= rows; r++) {
      const y = 0.04 + (r * (p.h - 0.08)) / rows;
      kit.addBox(g, depth, 0.03, d, (p.minX + p.maxX) / 2, y, cz, m.wood, false);
      if (r === rows) break;
      // A deterministic row of book spines
      let z = p.minZ + 0.08;
      let i = r * 3;
      while (z < p.maxZ - 0.12) {
        const bw = 0.05 + ((i * 7) % 4) * 0.015;
        const bh = 0.2 + ((i * 5) % 3) * 0.04;
        kit.addBox(g, depth - 0.1, bh, bw, p.minX + depth / 2, y + 0.015 + bh / 2, z + bw / 2, m.books[i % m.books.length], false, false);
        z += bw + 0.012;
        i++;
      }
    }
  },

  armchair(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, p.h, d, cx, p.h / 2, cz, m.upholstery);
    // Low back against the +Z wall and arms (kept under 0.8 m so it never hides the cat)
    kit.addBox(g, w, 0.4, 0.16, cx, p.h + 0.2, p.maxZ - 0.08, m.upholstery);
    for (const ax of [p.minX + 0.07, p.maxX - 0.07]) kit.addBox(g, 0.14, 0.18, d - 0.16, ax, p.h + 0.09, cz - 0.08, m.upholstery, false);
  },

  table(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, 0.05, d, cx, p.h - 0.025, cz, m.wood);
    for (const lx of [p.minX + 0.07, p.maxX - 0.07]) {
      for (const lz of [p.minZ + 0.07, p.maxZ - 0.07]) kit.addBox(g, 0.06, p.h - 0.05, 0.06, lx, (p.h - 0.05) / 2, lz, m.darkWood, false);
    }
    // Teapot and a cup
    kit.addCyl(g, 0.09, 0.11, 0.14, cx - 0.1, p.h + 0.07, cz, m.counterTop, 10, false);
    kit.addCyl(g, 0.04, 0.035, 0.07, cx + 0.2, p.h + 0.035, cz + 0.1, m.counterTop, 8, false);
    // Two low chairs on the camera-facing side, backs on the far side of each seat
    for (const sx of [cx - 0.3, cx + 0.3]) {
      kit.addBox(g, 0.4, 0.04, 0.4, sx, 0.45, p.maxZ + 0.32, m.wood, false);
      for (const lx of [sx - 0.17, sx + 0.17]) for (const lz of [p.maxZ + 0.15, p.maxZ + 0.49]) kit.addBox(g, 0.04, 0.43, 0.04, lx, 0.215, lz, m.darkWood, false, false);
      kit.addBox(g, 0.4, 0.34, 0.04, sx, 0.64, p.maxZ + 0.51, m.wood, false);
    }
  },

  rug(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, 0.02, d, cx, FLOOR_Y + 0.01, cz, m.rugTrim, false, true);
    kit.addBox(g, w - 0.2, 0.025, d - 0.2, cx, FLOOR_Y + 0.0125, cz, m.rugRed, false, true);
    kit.addBox(g, w - 0.5, 0.03, d - 0.5, cx, FLOOR_Y + 0.015, cz, m.rugTrim, false, true);
    kit.addBox(g, w - 0.62, 0.035, d - 0.62, cx, FLOOR_Y + 0.0175, cz, m.rugRed, false, true);
  },

  lamp(kit, g, p, m) {
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addCyl(g, 0.12, 0.14, 0.04, cx, 0.02, cz, m.castIron, 10, false);
    kit.addCyl(g, 0.015, 0.015, p.h - 0.2, cx, (p.h - 0.2) / 2, cz, m.castIron, 6, false);
    const shade = new THREE.Mesh(kit.trackGeo(new THREE.CylinderGeometry(0.12, 0.2, 0.26, 12, 1, true)), m.lampShade);
    shade.material.side = THREE.DoubleSide;
    shade.position.set(cx, p.h - 0.08, cz);
    g.add(shade);
    // Warm pool on the floor — a lit room, not a light source (no PointLight)
    const pool = new THREE.Mesh(kit.trackGeo(new THREE.PlaneGeometry(1, 1)), m.glow);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(3.4, 3.4, 1);
    pool.position.set(cx + 0.6, FLOOR_Y + 0.02, cz - 0.4);
    pool.renderOrder = 2;
    g.add(pool);
  },
};

/** Builds floor, wall lining and furniture for an interior spec into `contents`. */
export function buildInterior(kit: TownKit, spec: InteriorSpec, contents: THREE.Object3D): void {
  const m = interiorMats(kit);
  const r = innerRect(spec);
  const H = spec.f.height;
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;

  // Floor (explicit tile: addPlane ignores material userData) with plank seams
  kit.addPlane(contents, w, d, cx, FLOOR_Y, cz, m.floor, 1.2);
  for (let x = r.minX + 0.45; x < r.maxX - 0.1; x += 0.45) {
    kit.addBox(contents, 0.012, 0.004, d, x, FLOOR_Y + 0.003, cz, m.darkWood, false, false);
  }

  // Lining on the inner faces of the far (−Z, −X) walls: these are the room's backdrop
  const t = 0.04;
  kit.addBox(contents, w, H - 0.2, t, cx, 0.2 + (H - 0.2) / 2, r.minZ + t / 2, m.wallpaper, false, true);
  kit.addBox(contents, t, H - 0.2, d, r.minX + t / 2, 0.2 + (H - 0.2) / 2, cz, m.wallpaper, false, true);
  // Wainscot, baseboard and picture rail
  for (const [bw, bd, bx, bz] of [
    [w, t * 1.6, cx, r.minZ + t * 0.8],
    [t * 1.6, d, r.minX + t * 0.8, cz],
  ] as [number, number, number, number][]) {
    kit.addBox(contents, bw, 1.0, bd, bx, 0.5, bz, m.wainscot, false, true);
    kit.addBox(contents, bw + (bw > bd ? 0 : 0.03), 0.06, bd + (bw > bd ? 0.03 : 0), bx, 1.03, bz, m.darkWood, false, false);
  }
  // Framed pictures
  kit.addBox(contents, 0.5, 0.4, 0.03, r.minX + 1.3, 2.35, r.minZ + 0.06, m.frames[0], false, false);
  kit.addBox(contents, 0.34, 0.46, 0.03, r.minX + 2.0, 2.3, r.minZ + 0.06, m.frames[0], false, false);
  kit.addBox(contents, 0.03, 0.4, 0.55, r.minX + 0.06, 2.3, r.minZ + 3.2, m.frames[0], false, false);

  // Soft ambient glow so the room reads as lit while the roof is hidden
  const glow = new THREE.Mesh(kit.trackGeo(new THREE.PlaneGeometry(1, 1)), m.glow);
  glow.rotation.x = -Math.PI / 2;
  glow.scale.set(w * 1.4, d * 1.4, 1);
  glow.position.set(cx, FLOOR_Y + 0.015, cz);
  glow.renderOrder = 2;
  contents.add(glow);

  for (const p of spec.props) {
    const build = FURNITURE[p.kind];
    if (!build) throw new Error(`Unknown furniture kind "${p.kind}" in interior ${spec.buildingId}`);
    build(kit, contents, p, m);
  }
}
