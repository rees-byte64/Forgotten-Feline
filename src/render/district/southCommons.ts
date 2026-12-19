import * as THREE from 'three';
import {
  ALLEY_DUMPSTERS,
  BACK_LANE,
  COURTYARD_FOUNTAIN,
  COURTYARD_PARAPET,
  GARDEN_LEAN_TO,
  GARDEN_SHED,
  GREENHOUSE_INTERIOR,
  PARK_BENCHES,
  PARK_GAZEBO,
  POND_BASIN,
  POND_BRIDGE,
  SOUTH_COMMONS_FOOTPRINTS,
  SOUTH_COMMONS_PERCHES,
  WEST_COURTYARD_ALCOVE,
} from '../../world/southCommons';
import { innerRect, wallSlabs } from '../../world/interiors';
import type { TownKit } from '../townKit';
import {
  createHarbourWaterMaterial,
  enhanceWetGround,
  type WorldShaderUniforms,
} from '../worldShaders';
import { districtMats } from './archetypes';

/** Deterministic PRNG for seeded procedural clutter & foliage. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCobbleTexture(kit: TownKit): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252934';
  ctx.fillRect(0, 0, 256, 256);

  const rand = mulberry32(4109);
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 18;
    let x = -offset;
    while (x < 256) {
      const w = 26 + Math.floor(rand() * 16);
      const shade = 52 + Math.floor(rand() * 28);
      const warm = Math.floor((rand() - 0.35) * 10);
      ctx.fillStyle = `rgb(${shade + warm}, ${shade + 2}, ${shade + 12})`;
      const px = x + 2;
      const py = r * rowH + 2;
      const pw = w - 4;
      const ph = rowH - 4;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 5);
      ctx.fill();
      // Subtle wet bevel highlight along the top-left edge
      ctx.strokeStyle = `rgba(155, 168, 195, ${0.14 + rand() * 0.14})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      x += w;
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  kit.trackTexture(tex);
  return tex;
}

function makeFlagstoneTexture(kit: TownKit): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d312c';
  ctx.fillRect(0, 0, 256, 256);

  const rand = mulberry32(8821);
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 4; col++) {
      const ox = r % 2 === 0 ? 0 : 20;
      const x = ((col * 64 + ox) % 256);
      const shade = 78 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade + 4}, ${shade - 4})`;
      ctx.beginPath();
      ctx.roundRect(x + 3, r * 64 + 3, 56, 56, 6);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  kit.trackTexture(tex);
  return tex;
}

function makeSoftDotTexture(kit: TownKit): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(235,248,240,0.45)');
  grad.addColorStop(1, 'rgba(220,240,230,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  kit.trackTexture(tex);
  return tex;
}

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

/**
 * South Commons expansion renderer:
 * - Cobblestone Back Lane & dressed cut-through alleyways
 * - Harbour Commons Park: rain-rippled pond, arched timber footbridge, dry gazebo & benches
 * - Enterable Victorian Botanical Greenhouse (hollow shell via registerInterior)
 * - Autumn maples, weeping willow, framing spruces & instanced fallen leaves
 */
export function buildSouthCommons(kit: TownKit, worldUniforms: WorldShaderUniforms): void {
  const { root, mats, addBox, addCyl, addPlane, addAO, addWallAO, std, trackGeo, trackMat, trackInstanced } = kit;
  const d = districtMats(kit);

  const cobbleTex = makeCobbleTexture(kit);
  const cobbleMat = std({
    map: cobbleTex,
    roughness: 0.48,
    metalness: 0.08,
    color: 0xd0d4e0,
  }, 2.4);
  enhanceWetGround(cobbleMat, worldUniforms, { isPuddle: false, rippleScale: 0.65 });

  const flagstoneTex = makeFlagstoneTexture(kit);
  const flagstoneMat = std({
    map: flagstoneTex,
    roughness: 0.72,
    color: 0xc9c2b2,
  }, 2.0);

  const parkGrassMat = std({
    map: mats.grass.map,
    roughness: 0.9,
    color: 0x7a906c,
  }, 4.5);

  const dumpsterGreenMat = std({ color: 0x264438, roughness: 0.55, metalness: 0.35 });
  const dumpsterLidMat = std({ color: 0x1a1e24, roughness: 0.65, metalness: 0.15 });
  const cedarMat = std({ color: 0x7b4c2f, roughness: 0.78 });
  const ironMat = std({ color: 0x1d2329, roughness: 0.48, metalness: 0.65 });
  const benchWoodMat = std({ color: 0x6b4730, roughness: 0.72 });
  const willowMat = std({ color: 0x4b6a4e, roughness: 0.88 });
  const willowDarkMat = std({ color: 0x354d38, roughness: 0.9 });
  const mapleGoldMat = std({ color: 0xb9742c, roughness: 0.85 });
  const mapleRussetMat = std({ color: 0x8f3a26, roughness: 0.85 });
  const reedMat = std({ color: 0x566b43, roughness: 0.88 });
  const cattailMat = std({ color: 0x4e3222, roughness: 0.92 });
  const mossStoneMat = std({ color: 0x565c58, roughness: 0.82 });
  const growBulbMat = std({
    color: 0xffe4aa,
    emissive: 0xffb357,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // ========================================================
  // 1. GROUND: Cobblestone Back Lane, Alley Strips & Park Lawn
  // ========================================================
  // South Commons lawn (z = 32.8..54.0, x = -47..48)
  addPlane(root, 96, 21.6, 0.5, 0.008, 43.6, parkGrassMat, 4.5);

  // Rain-slick cobblestone Back Lane (z = 29.2..32.8)
  const laneW = BACK_LANE.maxX - BACK_LANE.minX;
  const laneD = BACK_LANE.maxZ - BACK_LANE.minZ;
  const laneCx = (BACK_LANE.minX + BACK_LANE.maxX) / 2;
  const laneCz = (BACK_LANE.minZ + BACK_LANE.maxZ) / 2;
  addPlane(root, laneW + 2.0, laneD + 0.8, laneCx, 0.007, laneCz, mats.gravel, 3.0);
  addPlane(root, laneW, laneD, laneCx, 0.014, laneCz, cobbleMat, 2.4);
  // Low stone lane edging along the south edge (breaks for park entrances)
  addBox(root, 18.0, 0.09, 0.2, -33.0, 0.04, BACK_LANE.maxZ + 0.05, mats.curb, false, true);
  addBox(root, 14.0, 0.09, 0.2, 34.0, 0.04, BACK_LANE.maxZ + 0.05, mats.curb, false, true);

  // Wall AO along each segmented back-yard picket fence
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
    addWallAO(x1, 28.92, x2, 0.55);
  }

  // Cut-through alley strips linking South Row gaps to the Cobble Back Lane
  const alleys: [number, number][] = [
    [-30.0, 3.6],
    [-16.5, 4.4],
    [-4.0, 1.9],
    [3.5, 1.9],
    [10.5, 1.9],
    [19.0, 1.9],
    [28.5, 2.6],
  ];
  for (const [ax, aw] of alleys) {
    addPlane(root, aw, 10.6, ax, 0.012, 24.4, mats.gravel, 2.5);
  }

  // Puddles & drainage grates along the Back Lane & wide alleys
  kit.addPuddle(-29.2, 31.1, 1.6, 0.9, 0.2, 0.02);
  kit.addPuddle(-15.0, 31.0, 1.8, 1.0, -0.15, 0.02);
  kit.addPuddle(2.2, 31.2, 1.5, 0.85, 0.35, 0.02);
  kit.addPuddle(17.4, 30.8, 1.7, 0.95, -0.25, 0.02);
  kit.addPuddle(-16.0, 24.8, 1.3, 0.9, 0.1, 0.02);
  for (const gx of [-22.0, -4.5, 11.5, 26.5]) {
    kit.addGrate(gx, 32.1);
  }

  // ========================================================
  // 2. ALLEYWAY PROPS: Dumpsters, Perches, Clotheslines & Sconces
  // ========================================================
  // Crawl-under alley dumpsters
  for (const ds of ALLEY_DUMPSTERS) {
    const w = ds.maxX - ds.minX;
    const dep = ds.maxZ - ds.minZ;
    const h = ds.maxY - ds.minY;
    const cx = (ds.minX + ds.maxX) / 2;
    const cz = (ds.minZ + ds.maxZ) / 2;
    addBox(root, w, h, dep, cx, ds.minY + h / 2, cz, dumpsterGreenMat);
    // Hinged dark lid & reinforcement ribs
    addBox(root, w + 0.06, 0.09, dep + 0.06, cx, ds.maxY + 0.03, cz, dumpsterLidMat);
    addBox(root, w + 0.04, 0.06, dep + 0.04, cx, ds.minY + 0.18, cz, mats.darkMetal, false);
    // Corner casters / legs matching collision solids
    for (const lx of [ds.minX + 0.09, ds.maxX - 0.09]) {
      for (const lz of [ds.minZ + 0.09, ds.maxZ - 0.09]) {
        addBox(root, 0.12, ds.minY + 0.02, 0.12, lx, (ds.minY + 0.02) / 2, lz, ironMat, false);
      }
    }
    addAO(cx, cz, w + 0.4, dep + 0.4, 0.024, 0.8);
  }

  // Alley crate, milk-crate, pallet stack & pond boulder perches
  for (const p of SOUTH_COMMONS_PERCHES) {
    const w = p.maxX - p.minX;
    const dep = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    if (p.id === 'west-alley-crates') {
      addBox(root, w, 0.45, dep, cx, 0.225, cz, mats.crate);
      addBox(root, w * 0.86, 0.4, dep * 0.86, cx + 0.03, 0.65, cz - 0.02, mats.timber);
    } else if (p.id === 'diner-alley-milk-crates') {
      const blueCrate = std({ color: 0x355c85, roughness: 0.55 });
      const redCrate = std({ color: 0x8d3a34, roughness: 0.58 });
      addBox(root, w, 0.41, dep, cx, 0.205, cz, blueCrate);
      addBox(root, w * 0.92, 0.41, dep * 0.92, cx, 0.615, cz, redCrate);
    } else if (p.id === 'east-alley-pallets') {
      for (let i = 0; i < 4; i++) {
        addBox(root, w, 0.14, dep, cx, 0.07 + i * 0.18, cz, mats.timber);
      }
    } else if (p.id === 'courtyard-crate') {
      addBox(root, w, 0.38, dep, cx, 0.19, cz, mats.crate);
      addBox(root, w * 0.88, 0.34, dep * 0.88, cx, 0.55, cz, mats.timber);
    } else if (p.id === 'pond-boulder') {
      const rock = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.68, 1)), mossStoneMat);
      rock.position.set(cx, 0.22, cz);
      rock.scale.set(0.95, 0.62, 0.98);
      rock.castShadow = true;
      rock.receiveShadow = true;
      root.add(rock);
    }
    addAO(cx, cz, w + 0.35, dep + 0.35, 0.023, 0.68);
  }

  // Overhead swaying clotheslines strung across two narrow alleys (animated with windIntensity)
  const clothColors = [0xd6ccb8, 0x6f8ca3, 0xb85f4b, 0x8da18a, 0xd8c38c];
  const laundryLines: { group: THREE.Group; phase: number }[] = [];
  for (const [x1, x2, z, y, seedOffset] of [
    [-32.9, -27.1, 24.4, 3.1, 0.3],
    [2.6, 4.4, 24.8, 3.0, 1.4],
    [9.6, 11.4, 24.2, 3.15, 2.2],
  ] as [number, number, number, number, number][]) {
    const lineGroup = new THREE.Group();
    const span = x2 - x1;
    const midX = (x1 + x2) / 2;
    lineGroup.position.set(midX, y, z);
    // Cord
    addBox(lineGroup, span, 0.025, 0.025, 0, 0, 0, mats.darkMetal, false, false);
    const pieces = Math.max(2, Math.floor(span / 1.1));
    for (let i = 0; i < pieces; i++) {
      const px = -span * 0.38 + (i / Math.max(1, pieces - 1)) * span * 0.76;
      const cw = 0.42 + (i % 2) * 0.14;
      const ch = 0.48 + ((i + 1) % 2) * 0.18;
      const cMat = std({ color: clothColors[(i + Math.round(seedOffset * 3)) % clothColors.length], roughness: 0.9, side: THREE.DoubleSide });
      const sheet = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(cw, ch)), cMat);
      sheet.position.set(px, -ch / 2 - 0.02, 0);
      sheet.castShadow = true;
      lineGroup.add(sheet);
    }
    root.add(lineGroup);
    kit.markDynamic(lineGroup);
    laundryLines.push({ group: lineGroup, phase: seedOffset });
  }

  kit.onUpdate((state, time) => {
    const wind = 0.25 + state.windIntensity * 1.4;
    for (const l of laundryLines) {
      l.group.rotation.x = Math.sin(time * (1.8 + wind * 0.8) + l.phase) * 0.12 * wind;
    }
  });

  // Back-lane switched sconces on timber posts (castsLight: false)
  for (const [id, lx] of [
    ['lamp-lane-1', -28.0],
    ['lamp-lane-2', -15.5],
    ['lamp-lane-3', 3.5],
    ['lamp-lane-4', 22.0],
  ] as [string, number][]) {
    addCyl(root, 0.06, 0.08, 3.0, lx, 1.5, 29.05, mats.darkTimber, 6);
    addBox(root, 0.06, 0.06, 0.42, lx, 2.98, 29.26, ironMat, false);
    addBox(root, 0.22, 0.05, 0.22, lx, 2.98, 29.42, ironMat, false);
    addBox(root, 0.16, 0.22, 0.16, lx, 2.84, 29.42, kit.lampBulbMat(id), false, false);
    kit.addReflection(lx, 2.8, 29.42, 0xffb866, 0.65, 0.72, id, 1.8);
  }

  // ========================================================
  // 3. HARBOUR COMMONS PARK: Paths, Pond, Footbridge, Gazebo & Benches
  // ========================================================
  // Winding gravel park promenades connecting Back Lane, pond, bridge, gazebo & greenhouse
  addPlane(root, 36.0, 2.2, -10.5, 0.015, 34.4, mats.gravel, 2.4); // north promenade
  addPlane(root, 2.6, 13.0, -24.2, 0.015, 40.2, mats.gravel, 2.4); // west path
  addPlane(root, 22.0, 2.0, -13.8, 0.015, 45.8, mats.gravel, 2.4); // south path
  addPlane(root, 3.2, 11.2, 6.2, 0.015, 39.2, mats.gravel, 2.4); // east promenade past gazebo
  addPlane(root, 12.0, 2.0, 14.0, 0.015, 33.8, mats.gravel, 2.4); // greenhouse north approach
  addPlane(root, 2.4, 9.8, 24.4, 0.015, 38.6, flagstoneMat, 2.0); // greenhouse +X cat-vent path
  addPlane(root, 4.6, 2.0, 7.6, 0.015, 39.0, flagstoneMat, 2.0); // link gazebo <-> greenhouse path

  // Rain-rippled pond inside a stone retaining rim
  const pondW = POND_BASIN.maxX - POND_BASIN.minX;
  const pondD = POND_BASIN.maxZ - POND_BASIN.minZ;
  const pondCx = (POND_BASIN.minX + POND_BASIN.maxX) / 2;
  const pondCz = (POND_BASIN.minZ + POND_BASIN.maxZ) / 2;

  const pondWaterMat = trackMat(createHarbourWaterMaterial(worldUniforms));
  const pondWater = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(pondW, pondD)), pondWaterMat);
  pondWater.rotation.x = -Math.PI / 2;
  pondWater.position.set(pondCx, 0.025, pondCz);
  pondWater.receiveShadow = true;
  root.add(pondWater);

  // Dark pond-edge stone coping rim (slightly higher than water plane to frame the basin)
  const rimH = 0.24;
  const rimT = 0.42;
  addBox(root, pondW + rimT * 2, rimH, rimT, pondCx, rimH / 2 - 0.02, POND_BASIN.minZ - rimT / 2 + 0.08, mossStoneMat);
  addBox(root, pondW + rimT * 2, rimH, rimT, pondCx, rimH / 2 - 0.02, POND_BASIN.maxZ + rimT / 2 - 0.08, mossStoneMat);
  addBox(root, rimT, rimH, pondD, POND_BASIN.minX - rimT / 2 + 0.08, rimH / 2 - 0.02, pondCz, mossStoneMat);
  addBox(root, rimT, rimH, pondD, POND_BASIN.maxX + rimT / 2 - 0.08, rimH / 2 - 0.02, pondCz, mossStoneMat);

  // Reeds & cattails clustered along the pond corners
  const rand = mulberry32(2026);
  for (const [rx, rz] of [
    [-21.2, 37.6],
    [-20.6, 38.2],
    [-21.4, 42.8],
    [-20.5, 43.1],
    [-14.2, 43.0],
    [-8.6, 37.5],
    [-8.4, 42.7],
    [-9.1, 43.1],
  ] as [number, number][]) {
    for (let i = 0; i < 4; i++) {
      const ox = (rand() - 0.5) * 0.65;
      const oz = (rand() - 0.5) * 0.65;
      const h = 0.55 + rand() * 0.55;
      const stalk = addCyl(root, 0.015, 0.025, h, rx + ox, h / 2, rz + oz, reedMat, 5, false);
      stalk.rotation.z = (rand() - 0.5) * 0.16;
      if (i % 2 === 0) {
        addCyl(root, 0.036, 0.036, 0.16, rx + ox, h - 0.12, rz + oz, cattailMat, 6, false);
      }
    }
  }

  // Arched flush timber footbridge across the pond neck (x = -13.0..-10.6)
  const brW = POND_BRIDGE.maxX - POND_BRIDGE.minX;
  const brD = POND_BRIDGE.maxZ - POND_BRIDGE.minZ;
  const brCx = (POND_BRIDGE.minX + POND_BRIDGE.maxX) / 2;
  const brCz = (POND_BRIDGE.minZ + POND_BRIDGE.maxZ) / 2;
  const plankCount = 16;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1);
    const pz = POND_BRIDGE.minZ + t * brD;
    const arch = Math.sin(t * Math.PI) * 0.16;
    addBox(root, brW, 0.08, brD / plankCount - 0.04, brCx, 0.09 + arch, pz, mats.deck, true, true);
  }
  // Low bridge side rails & posts
  for (const sx of [POND_BRIDGE.minX + 0.08, POND_BRIDGE.maxX - 0.08]) {
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const pz = POND_BRIDGE.minZ + 0.12 + t * (brD - 0.24);
      const arch = Math.sin(t * Math.PI) * 0.14;
      addBox(root, 0.11, 0.86, 0.11, sx, 0.48 + arch, pz, mats.darkTimber);
    }
    addBox(root, 0.09, 0.08, brD - 0.1, sx, 0.94, brCz, cedarMat);
    addBox(root, 0.07, 0.05, brD - 0.1, sx, 0.56, brCz, cedarMat, false);
  }

  // Park Gazebo (occluder-fade roof so the cat inside always reads clearly)
  const gzW = PARK_GAZEBO.maxX - PARK_GAZEBO.minX;
  const gzD = PARK_GAZEBO.maxZ - PARK_GAZEBO.minZ;
  const gzCx = (PARK_GAZEBO.minX + PARK_GAZEBO.maxX) / 2;
  const gzCz = (PARK_GAZEBO.minZ + PARK_GAZEBO.maxZ) / 2;
  // Permanent floor deck & corner posts
  addBox(root, gzW + 0.2, 0.12, gzD + 0.2, gzCx, 0.05, gzCz, mats.deck, false, true);
  for (const [px, pz] of [
    [PARK_GAZEBO.minX + 0.11, PARK_GAZEBO.minZ + 0.11],
    [PARK_GAZEBO.maxX - 0.11, PARK_GAZEBO.minZ + 0.11],
    [PARK_GAZEBO.minX + 0.11, PARK_GAZEBO.maxZ - 0.11],
    [PARK_GAZEBO.maxX - 0.11, PARK_GAZEBO.maxZ - 0.11],
  ] as [number, number][]) {
    addBox(root, 0.2, PARK_GAZEBO.roofY, 0.2, px, PARK_GAZEBO.roofY / 2, pz, mats.darkTimber);
  }
  addAO(gzCx, gzCz, gzW + 0.6, gzD + 0.6, 0.02, 0.55);

  const gazeboRoofGroup = new THREE.Group();
  gazeboRoofGroup.name = 'ParkGazeboRoof';
  root.add(gazeboRoofGroup);
  const gzFade = <T extends THREE.Material>(m: T) => kit.fade('park-gazebo-roof', m);
  // Eaves beam frame
  addBox(gazeboRoofGroup, gzW + 0.4, 0.22, 0.2, gzCx, PARK_GAZEBO.roofY, PARK_GAZEBO.minZ + 0.1, gzFade(cedarMat));
  addBox(gazeboRoofGroup, gzW + 0.4, 0.22, 0.2, gzCx, PARK_GAZEBO.roofY, PARK_GAZEBO.maxZ - 0.1, gzFade(cedarMat));
  addBox(gazeboRoofGroup, 0.2, 0.22, gzD + 0.4, PARK_GAZEBO.minX + 0.1, PARK_GAZEBO.roofY, gzCz, gzFade(cedarMat));
  addBox(gazeboRoofGroup, 0.2, 0.22, gzD + 0.4, PARK_GAZEBO.maxX - 0.1, PARK_GAZEBO.roofY, gzCz, gzFade(cedarMat));
  // Pitched pyramidal shingle roof
  const gzRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.2, 1.85, 4)), gzFade(mats.shingle));
  gzRoof.position.set(gzCx, PARK_GAZEBO.roofY + 1.0, gzCz);
  gzRoof.rotation.y = Math.PI / 4;
  gzRoof.castShadow = true;
  gzRoof.receiveShadow = true;
  gazeboRoofGroup.add(gzRoof);
  // Finial cap
  addCyl(gazeboRoofGroup, 0.06, 0.12, 0.45, gzCx, PARK_GAZEBO.roofY + 2.05, gzCz, gzFade(ironMat), 8, false);
  // Hanging warm lantern inside gazebo (castsLight: false)
  addCyl(root, 0.02, 0.02, 0.45, gzCx, PARK_GAZEBO.roofY - 0.22, gzCz, ironMat, 6, false);
  addBox(root, 0.24, 0.3, 0.24, gzCx, PARK_GAZEBO.roofY - 0.45, gzCz, kit.lampBulbMat('lamp-park-gazebo'), false, false);
  addBox(root, 0.3, 0.05, 0.3, gzCx, PARK_GAZEBO.roofY - 0.29, gzCz, ironMat, false);
  kit.registerOccluderFade('park-gazebo-roof', gazeboRoofGroup, [
    { minX: PARK_GAZEBO.minX, maxX: PARK_GAZEBO.maxX, minY: 0, maxY: PARK_GAZEBO.roofY + 1.9, minZ: PARK_GAZEBO.minZ, maxZ: PARK_GAZEBO.maxZ },
  ]);

  // Crawl-under park benches
  for (const b of PARK_BENCHES) {
    // End iron frames (matching collision legs)
    for (const lx of [b.cx - b.width / 2 + 0.06, b.cx + b.width / 2 - 0.06]) {
      addBox(root, 0.1, b.minY + 0.04, b.depth, lx, (b.minY + 0.04) / 2, b.cz, ironMat);
      addBox(root, 0.08, 0.42, 0.08, lx, b.maxY - 0.14, b.cz - b.depth * 0.42, ironMat, false);
    }
    // Wood seat slats & backrest above crawl clearance
    addBox(root, b.width, 0.08, b.depth * 0.88, b.cx, b.minY + 0.04, b.cz + 0.02, benchWoodMat);
    addBox(root, b.width, 0.28, 0.07, b.cx, b.maxY - 0.11, b.cz - b.depth * 0.4, benchWoodMat);
    addAO(b.cx, b.cz, b.width + 0.35, b.depth + 0.35, 0.022, 0.72);
  }

  // Park iron lantern posts (west & pond north edge, castsLight: false)
  for (const [id, px, pz] of [
    ['lamp-park-west', -24.0, 34.4],
    ['lamp-park-pond', -11.8, 35.6],
  ] as [string, number, number][]) {
    addCyl(root, 0.15, 0.2, 0.38, px, 0.19, pz, ironMat, 8);
    addCyl(root, 0.055, 0.075, 3.05, px, 1.55, pz, ironMat, 8);
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.24, 0.2, 4)), ironMat);
    cap.position.set(px, 3.3, pz);
    cap.rotation.y = Math.PI / 4;
    root.add(cap);
    addBox(root, 0.22, 0.3, 0.22, px, 3.08, pz, kit.lampBulbMat(id), false, false);
    addBox(root, 0.26, 0.04, 0.26, px, 2.91, pz, ironMat, false);
    kit.addReflection(px, 3.0, pz, 0xffc078, 0.65, 0.75, id, 1.9);
  }

  // ========================================================
  // 4. ENTERABLE VICTORIAN BOTANICAL GREENHOUSE (hollow shell)
  // ========================================================
  const gh = SOUTH_COMMONS_FOOTPRINTS.greenhouse;
  const ghW = gh.maxX - gh.minX;
  const ghD = gh.maxZ - gh.minZ;
  const ghCx = (gh.minX + gh.maxX) / 2;
  const ghCz = (gh.minZ + gh.maxZ) / 2;
  const kneewallH = 0.92;
  const ridgeH = 1.65;
  const roofPeakY = gh.height + ridgeH;

  const ghNear = new THREE.Group();
  ghNear.name = 'Interior:greenhouse:near';
  root.add(ghNear);
  const ghFar = new THREE.Group();
  ghFar.name = 'Interior:greenhouse:far';
  root.add(ghFar);
  const ghContents = new THREE.Group();
  ghContents.name = 'Interior:greenhouse:contents';
  root.add(ghContents);

  const mNear = <T extends THREE.Material>(m: T) => kit.fade('greenhouse', m);
  const mFar = <T extends THREE.Material>(m: T) => kit.fade('greenhouse-far', m);

  // Misty translucent conservatory glass glowing warm amber from inside
  const ghGlassBase = std({
    color: 0xb9d8cf,
    emissive: 0xffb866,
    emissiveIntensity: 0.34,
    roughness: 0.14,
    metalness: 0.18,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const ghBrick = d.fireBrick;
  const slabs = wallSlabs(GREENHOUSE_INTERIOR);
  for (const s of slabs) {
    const isNear = s.face === '+z' || s.face === '+x';
    const parent = isNear ? ghNear : ghFar;
    const mapMat = isNear ? mNear : mFar;
    const sw = s.maxX - s.minX;
    const sd = s.maxZ - s.minZ;
    const sx = (s.minX + s.maxX) / 2;
    const sz = (s.minZ + s.maxZ) / 2;
    // Brick kneewall
    addBox(parent, sw, kneewallH, sd, sx, kneewallH / 2, sz, mapMat(ghBrick));
    // Stone sill cap
    addBox(parent, sw + 0.04, 0.08, sd + 0.04, sx, kneewallH + 0.04, sz, mapMat(mats.coping), false);
    // Translucent glass upper wall
    const glassH = gh.height - kneewallH - 0.1;
    addBox(parent, Math.max(0.06, sw - 0.12), glassH, Math.max(0.06, sd - 0.12), sx, kneewallH + 0.08 + glassH / 2, sz, mapMat(ghGlassBase), false, false);
    // Top eave iron beam
    addBox(parent, sw + 0.06, 0.1, sd + 0.06, sx, gh.height - 0.05, sz, mapMat(ironMat), false);
  }

  // Iron vertical mullions around all four greenhouse walls
  for (const mx of [gh.minX + 0.12, 12.6, 15.2, 17.8, 20.4, gh.maxX - 0.12]) {
    addBox(ghFar, 0.08, gh.height, 0.08, mx, gh.height / 2, gh.minZ + 0.12, mFar(ironMat), false);
    addBox(ghNear, 0.08, gh.height, 0.08, mx, gh.height / 2, gh.maxZ - 0.12, mNear(ironMat), false);
  }
  for (const mz of [gh.minZ + 0.12, 36.7, 38.45, 39.55, 41.3, gh.maxZ - 0.12]) {
    addBox(ghFar, 0.08, gh.height, 0.08, gh.minX + 0.12, gh.height / 2, mz, mFar(ironMat), false);
    // Leave lower opening at z = 39.0 cat-gap clear on +X
    const startY = mz > 38.4 && mz < 39.6 ? 0.56 : 0;
    addBox(ghNear, 0.08, gh.height - startY, 0.08, gh.maxX - 0.12, startY + (gh.height - startY) / 2, mz, mNear(ironMat), false);
  }

  // Propped-open glass cat-vent flap above the +X gap (z = 39.0, width = 1.0, lintelY = 0.56)
  addBox(ghNear, 0.18, 0.1, 1.08, gh.maxX - 0.12, 0.61, 39.0, mNear(ironMat), false);
  const ventFlap = addBox(ghNear, 0.05, 0.52, 0.96, gh.maxX + 0.16, 0.72, 39.0, mNear(ghGlassBase), false, false);
  ventFlap.rotation.z = -0.68;
  kit.addAO(gh.maxX + 0.35, 39.0, 0.9, 1.4, 0.025, 0.78);

  // Peaked glass conservatory roof in ghNear (ridge running along X)
  const slopeRun = ghD / 2 + 0.2;
  const slopeLen = Math.hypot(slopeRun, ridgeH);
  const slopeAng = Math.atan2(ridgeH, slopeRun);
  for (const side of [-1, 1]) {
    const pane = addBox(
      ghNear,
      ghW + 0.3,
      0.06,
      slopeLen,
      ghCx,
      gh.height + ridgeH / 2,
      ghCz + side * (slopeRun / 2),
      mNear(ghGlassBase),
      false,
      false
    );
    pane.rotation.x = side * slopeAng;
    // Iron rafters along the glass roof
    for (const rx of [gh.minX + 0.2, 13.0, 16.5, 20.0, gh.maxX - 0.2]) {
      const rafter = addBox(ghNear, 0.09, 0.11, slopeLen + 0.06, rx, gh.height + ridgeH / 2, ghCz + side * (slopeRun / 2), mNear(ironMat), false);
      rafter.rotation.x = side * slopeAng;
    }
  }
  // Ornate iron ridge beam & finials
  addBox(ghNear, ghW + 0.4, 0.16, 0.16, ghCx, roofPeakY + 0.04, ghCz, mNear(ironMat), false);
  for (const fx of [gh.minX, ghCx, gh.maxX]) {
    addCyl(ghNear, 0.04, 0.09, 0.38, fx, roofPeakY + 0.28, ghCz, mNear(ironMat), 6, false);
  }
  // Triangular glass gable ends (±X)
  for (const gx of [gh.minX + 0.12, gh.maxX - 0.12]) {
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-ghD / 2, 0);
    gableShape.lineTo(ghD / 2, 0);
    gableShape.lineTo(0, ridgeH);
    gableShape.closePath();
    const gGeo = trackGeo(new THREE.ShapeGeometry(gableShape));
    gGeo.rotateY(Math.PI / 2);
    const gMesh = new THREE.Mesh(gGeo, mNear(ghGlassBase));
    gMesh.position.set(gx, gh.height, ghCz);
    ghNear.add(gMesh);
  }

  // Greenhouse Interior Contents (visible only when cat is inside)
  const inner = innerRect(GREENHOUSE_INTERIOR);
  const inW = inner.maxX - inner.minX;
  const inD = inner.maxZ - inner.minZ;
  const inCx = (inner.minX + inner.maxX) / 2;
  const inCz = (inner.minZ + inner.maxZ) / 2;

  // Flagstone interior floor
  addPlane(ghContents, inW, inD, inCx, 0.02, inCz, flagstoneMat, 1.6);

  // Warm grow-light pool glow on the floor
  for (const gx of [13.5, 19.2]) {
    addCyl(ghContents, 0.02, 0.02, 1.2, gx, gh.height - 0.35, 39.0, ironMat, 6, false);
    addCyl(ghContents, 0.32, 0.16, 0.18, gx, gh.height - 0.9, 39.0, ironMat, 10, false);
    addCyl(ghContents, 0.14, 0.14, 0.1, gx, gh.height - 0.98, 39.0, growBulbMat, 8, false);
  }

  // Potting bench (-Z wall, perch height 0.85)
  addBox(ghContents, 5.8, 0.09, 1.1, 14.1, 0.805, 35.55, cedarMat);
  for (const lx of [11.35, 14.1, 16.85]) {
    addBox(ghContents, 0.1, 0.78, 0.96, lx, 0.39, 35.55, mats.darkTimber);
  }
  for (let i = 0; i < 6; i++) {
    const px = 11.7 + i * 0.82;
    addCyl(ghContents, 0.14, 0.1, 0.22, px, 0.96, 35.42 + (i % 2) * 0.18, mats.terracotta, 8, false);
    addCyl(ghContents, 0.18, 0.08, 0.24, px, 1.16, 35.42 + (i % 2) * 0.18, mats.bush, 7, false);
  }

  // Seedling table (-X wall, perch height 0.78)
  addBox(ghContents, 1.1, 0.09, 4.8, 11.05, 0.735, 39.4, cedarMat);
  for (const lz of [37.2, 39.4, 41.6]) {
    addBox(ghContents, 0.96, 0.71, 0.1, 11.05, 0.355, lz, mats.darkTimber);
  }
  for (let i = 0; i < 4; i++) {
    const tz = 37.6 + i * 1.18;
    addBox(ghContents, 0.65, 0.09, 0.82, 11.02, 0.82, tz, mats.terracotta, false);
    addBox(ghContents, 0.56, 0.12, 0.72, 11.02, 0.9, tz, willowMat, false);
  }

  // Central stone-edged fern planter (perch height 0.58)
  addBox(ghContents, 3.7, 0.54, 2.0, 16.35, 0.27, 39.4, mossStoneMat);
  addBox(ghContents, 3.38, 0.08, 1.68, 16.35, 0.54, 39.4, mats.soil, false);
  for (const [fx, fz, fs] of [
    [15.2, 39.1, 0.45],
    [16.3, 39.5, 0.55],
    [17.4, 39.2, 0.48],
    [15.7, 39.9, 0.38],
    [17.0, 38.9, 0.4],
  ] as [number, number, number][]) {
    const fern = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(fs, 0)), fx > 16.2 ? willowMat : mats.bush);
    fern.position.set(fx, 0.72, fz);
    fern.scale.set(1.15, 0.58, 1.0);
    ghContents.add(fern);
  }

  // Day 2+ warm Cedar Cot / woven cat bed at (19.6, 36.2)
  addBox(ghContents, 1.15, 0.16, 0.88, 19.6, 0.08, 36.2, cedarMat);
  const quiltMat = std({ color: 0xa64e3b, roughness: 0.9 });
  addBox(ghContents, 0.98, 0.1, 0.72, 19.6, 0.19, 36.2, quiltMat, false);

  // Subtle instanced condensation/mist motes floating inside the greenhouse
  const moteCount = 18;
  const moteGeo = trackGeo(new THREE.PlaneGeometry(0.26, 0.26));
  const moteTex = makeSoftDotTexture(kit);
  const moteMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: moteTex,
      color: 0xfff0d4,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const motes = trackInstanced(new THREE.InstancedMesh(moteGeo, moteMat, moteCount));
  const moteSeeds: { x: number; y: number; z: number; sp: number; ph: number }[] = [];
  for (let i = 0; i < moteCount; i++) {
    moteSeeds.push({
      x: inner.minX + 0.8 + rand() * (inW - 1.6),
      y: 0.8 + rand() * 2.1,
      z: inner.minZ + 0.8 + rand() * (inD - 1.6),
      sp: 0.25 + rand() * 0.35,
      ph: rand() * Math.PI * 2,
    });
  }
  ghContents.add(motes);
  kit.onUpdate((_state, time) => {
    if (!ghContents.visible) return;
    for (let i = 0; i < moteCount; i++) {
      const m = moteSeeds[i];
      _dummy.position.set(
        m.x + Math.sin(time * m.sp + m.ph) * 0.35,
        m.y + Math.sin(time * m.sp * 0.7 + m.ph * 1.3) * 0.25,
        m.z + Math.cos(time * m.sp * 0.8 + m.ph) * 0.35
      );
      _dummy.rotation.set(0, Math.PI / 4, 0);
      _dummy.scale.setScalar(0.8 + 0.35 * Math.sin(time + m.ph));
      _dummy.updateMatrix();
      motes.setMatrixAt(i, _dummy.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;
  });

  kit.registerInterior({
    buildingId: 'greenhouse',
    near: ghNear,
    nearKey: 'greenhouse',
    far: ghFar,
    farKey: 'greenhouse-far',
    contents: ghContents,
    occluders: [
      { minX: gh.minX, maxX: gh.maxX, minY: 0, maxY: roofPeakY, minZ: gh.minZ, maxZ: gh.maxZ },
    ],
    inner,
    roofY: roofPeakY,
  });

  // Exterior ambient warm core glow visible softly when outside the greenhouse
  const warmGlow = kit.std({
    color: 0xffd188,
    emissive: 0xffa84d,
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    roughness: 1.0,
  });
  addPlane(ghNear, inW - 1.2, inD - 1.2, ghCx, 1.35, ghCz, warmGlow);

  // ========================================================
  // 5. FOLIAGE: Weeping Willow, Autumn Maples, Framing Spruces & Fallen Leaves
  // ========================================================
  // Weeping willow framing the NW corner of the pond
  {
    const wx = -23.6;
    const wz = 36.2;
    addCyl(root, 0.28, 0.42, 3.6, wx, 1.8, wz, mats.darkTimber, 8);
    const canopyPositions: [number, number, number, number][] = [
      [0, 3.9, 0, 1.75],
      [-1.0, 3.4, 0.6, 1.25],
      [1.0, 3.5, 0.5, 1.3],
      [0.2, 3.2, -0.9, 1.2],
    ];
    for (const [ox, oy, oz, r] of canopyPositions) {
      const puff = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(r, 1)), oy > 3.6 ? willowMat : willowDarkMat);
      puff.position.set(wx + ox, oy, wz + oz);
      puff.scale.set(1.1, 0.72, 1.1);
      puff.castShadow = true;
      root.add(puff);
    }
    // Drooping willow frond curtains
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const fx = wx + Math.cos(ang) * 1.45;
      const fz = wz + Math.sin(ang) * 1.45;
      addBox(root, 0.22, 1.9, 0.22, fx, 2.25, fz, willowDarkMat, false);
    }
  }

  // Autumn maples (east trio repositioned to frame the Community Garden & Shed)
  for (const [mx, mz, h, russet] of [
    [-29.2, 42.5, 5.4, false],
    [-4.2, 46.8, 5.0, true],
    [27.2, 44.5, 5.5, false],
    [38.6, 45.2, 5.2, true],
    [42.5, 36.2, 4.9, false],
  ] as [number, number, number, boolean][]) {
    addCyl(root, 0.16, 0.24, h * 0.52, mx, h * 0.26, mz, mats.darkTimber, 7);
    const leafMat = russet ? mapleRussetMat : mapleGoldMat;
    for (const [ox, oy, oz, r] of [
      [0, h * 0.62, 0, 1.35],
      [-0.65, h * 0.55, 0.45, 0.95],
      [0.65, h * 0.58, -0.35, 0.92],
    ] as [number, number, number, number][]) {
      const crown = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(r, 1)), leafMat);
      crown.position.set(mx + ox, oy, mz + oz);
      crown.scale.set(1.05, 0.85, 1.05);
      crown.castShadow = true;
      root.add(crown);
    }
  }

  // Framing spruces along the south park edge (replaces the 6 spruces removed from z = 30.4..31.2)
  for (const [sx, sz, h] of [
    [-38.5, 48.6, 6.4],
    [-28.0, 49.4, 7.2],
    [-16.0, 49.2, 6.8],
    [-2.0, 49.5, 7.4],
    [13.5, 49.0, 6.6],
    [27.5, 48.8, 7.0],
    [40.0, 49.2, 6.4],
    [-42.5, 39.2, 6.0],
    [44.2, 42.5, 6.2],
  ] as [number, number, number][]) {
    kit.addSpruce(sx, sz, h);
  }

  // Low ornamental shrubs around the park & greenhouse edges
  for (const [bx, bz, s] of [
    [-25.5, 37.8, 0.85],
    [-24.8, 43.2, 0.9],
    [-7.2, 44.8, 0.8],
    [8.2, 35.6, 0.78],
    [8.4, 42.8, 0.85],
    [24.4, 44.2, 0.9],
    [26.2, 34.4, 0.78],
  ] as [number, number, number][]) {
    kit.addShrub(bx, bz, s);
  }

  // Instanced fallen maple leaves scattered along the Back Lane & park paths
  const leafCount = 96;
  const leafGeo = trackGeo(new THREE.PlaneGeometry(0.22, 0.16));
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = std({ color: 0xffffff, roughness: 0.75 });
  const leaves = trackInstanced(new THREE.InstancedMesh(leafGeo, leafMat, leafCount));
  const leafPalette = [0xc95f24, 0xd98a2b, 0x9b3320, 0xb87638];
  for (let i = 0; i < leafCount; i++) {
    const inPark = i >= 36;
    let lx = 0;
    let lz = 0;
    for (let tries = 0; tries < 12; tries++) {
      lx = inPark ? -26 + rand() * 52 : -36 + rand() * 72;
      lz = inPark ? 33.4 + rand() * 14.0 : 29.4 + rand() * 3.2;
      const inGh = lx >= gh.minX - 0.5 && lx <= gh.maxX + 0.5 && lz >= gh.minZ - 0.5 && lz <= gh.maxZ + 0.5;
      const inPond = lx >= POND_BASIN.minX - 0.4 && lx <= POND_BASIN.maxX + 0.4 && lz >= POND_BASIN.minZ - 0.4 && lz <= POND_BASIN.maxZ + 0.4;
      const inShed = lx >= GARDEN_SHED.minX - 0.4 && lx <= GARDEN_SHED.maxX + 0.4 && lz >= GARDEN_SHED.minZ - 0.4 && lz <= GARDEN_SHED.maxZ + 0.4;
      const inBed = lx >= 27.3 && lx <= 31.7 && ((lz >= 35.7 && lz <= 37.9) || (lz >= 40.1 && lz <= 42.3));
      const inAlcove = lx >= WEST_COURTYARD_ALCOVE.minX - 0.3 && lx <= WEST_COURTYARD_ALCOVE.maxX + 0.3 && lz >= WEST_COURTYARD_ALCOVE.minZ - 0.3 && lz <= WEST_COURTYARD_ALCOVE.maxZ + 0.3;
      const inFountain = Math.hypot(lx - COURTYARD_FOUNTAIN.cx, lz - COURTYARD_FOUNTAIN.cz) < COURTYARD_FOUNTAIN.r + 0.35;
      if (!inGh && !inPond && !inShed && !inBed && !inAlcove && !inFountain) break;
    }
    _dummy.position.set(lx, 0.024, lz);
    _dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    _dummy.scale.setScalar(0.75 + rand() * 0.75);
    _dummy.updateMatrix();
    leaves.setMatrixAt(i, _dummy.matrix);
    _tmpColor.setHex(leafPalette[Math.floor(rand() * leafPalette.length)]);
    leaves.setColorAt(i, _tmpColor);
  }
  leaves.receiveShadow = true;
  root.add(leaves);

  // ========================================================
  // 6. EAST COMMONS: Community Garden & Weathered Potting Shed
  // ========================================================
  // Flagstone & gravel paths linking greenhouse +X vent east to shed and north to Back Lane
  addPlane(root, 10.2, 2.0, 29.4, 0.014, 39.0, flagstoneMat, 2.0);
  addPlane(root, 2.4, 13.0, 28.5, 0.013, 35.8, mats.gravel, 2.4);

  // Two raised cedar garden bed perches (match SOUTH_COMMONS_PERCHES)
  const pumpkinMat = std({ color: 0xc96523, roughness: 0.65 });
  const kaleMat = std({ color: 0x3b6043, roughness: 0.88 });
  for (const bed of SOUTH_COMMONS_PERCHES.filter((q) => q.id.startsWith('garden-bed-'))) {
    const bw = bed.maxX - bed.minX;
    const bd = bed.maxZ - bed.minZ;
    const bcx = (bed.minX + bed.maxX) / 2;
    const bcz = (bed.minZ + bed.maxZ) / 2;
    addBox(root, bw, bed.maxY, bd, bcx, bed.maxY / 2, bcz, cedarMat);
    addBox(root, bw - 0.24, 0.08, bd - 0.24, bcx, bed.maxY + 0.01, bcz, mats.soil, false);
    // Corner cedar posts
    for (const px of [bed.minX + 0.08, bed.maxX - 0.08]) {
      for (const pz of [bed.minZ + 0.08, bed.maxZ - 0.08]) {
        addBox(root, 0.16, bed.maxY + 0.08, 0.16, px, (bed.maxY + 0.08) / 2, pz, mats.darkTimber, false);
      }
    }
    // Late-autumn kale puffs & small pumpkins
    for (let i = 0; i < 4; i++) {
      const kx = bed.minX + 0.65 + i * 0.82;
      const kz = bcz + (i % 2 === 0 ? -0.22 : 0.22);
      const kale = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.24, 0)), kaleMat);
      kale.position.set(kx, bed.maxY + 0.12, kz);
      kale.scale.set(1.15, 0.62, 1.0);
      root.add(kale);
    }
    const pump = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 8, 6)), pumpkinMat);
    pump.position.set(bcx + 0.85, bed.maxY + 0.12, bcz - 0.1);
    pump.scale.set(1.15, 0.72, 1.15);
    root.add(pump);
    addAO(bcx, bcz, bw + 0.4, bd + 0.4, 0.022, 0.68);
  }

  // Garden Tool Shed (occluder-fade shell so the cat beneath the lean-to stays readable)
  {
    const sh = GARDEN_SHED;
    const lt = GARDEN_LEAN_TO;
    const sw = sh.maxX - sh.minX;
    const sd = sh.maxZ - sh.minZ;
    const scx = (sh.minX + sh.maxX) / 2;
    const scz = (sh.minZ + sh.maxZ) / 2;
    const shedGroup = new THREE.Group();
    shedGroup.name = 'GardenToolShed';
    root.add(shedGroup);
    const shFade = <T extends THREE.Material>(m: T) => kit.fade('garden-shed', m);

    // Main weathered timber body + pitched shingle roof
    addBox(shedGroup, sw, sh.height, sd, scx, sh.height / 2, scz, shFade(d.weatheredWood));
    addBox(shedGroup, sw + 0.2, 0.14, sd + 0.2, scx, sh.height + 0.04, scz, shFade(mats.darkTimber), false);
    const shRoof = kit.createGableRoof(sd + 0.4, sw + 0.4, 1.1, shFade(d.weatheredWood), shFade(mats.shingle), shFade(mats.trimWhite), new THREE.Vector3(scx, sh.height, scz));
    shRoof.position.set(scx, sh.height, scz);
    shRoof.rotation.y = Math.PI / 2;
    shedGroup.add(shRoof);
    // Warm tiny shed window on +Z side & planked door on -X porch side
    kit.addCasedWindow(shedGroup, scx + 0.5, 1.55, sh.maxZ, 0.95, 0.85, '+z', shFade(mats.warmWindow), shFade(mats.trimWhite));
    addBox(shedGroup, 0.08, 2.0, 1.0, sh.minX - 0.02, 1.15, scz, shFade(mats.navyDoor), false);

    // Lean-to canopy overhang & crawl-under porch deck on -X face
    const ltw = lt.maxX - lt.minX;
    const ltd = lt.maxZ - lt.minZ;
    const ltcx = (lt.minX + lt.maxX) / 2;
    const ltcz = (lt.minZ + lt.maxZ) / 2;
    const canopy = addBox(shedGroup, ltw + 0.3, 0.1, ltd + 0.3, ltcx - 0.05, 2.52, ltcz, shFade(mats.shingle));
    canopy.rotation.z = 0.18;
    for (const pz of [lt.minZ + 0.08, lt.maxZ - 0.08]) {
      addBox(root, 0.14, 2.42, 0.14, lt.minX + 0.07, 1.21, pz, mats.darkTimber);
    }
    addBox(root, ltw, lt.maxY - lt.minY, ltd, ltcx, (lt.minY + lt.maxY) / 2, ltcz, mats.deck);
    addAO(ltcx, ltcz, ltw + 0.4, ltd + 0.4, 0.023, 0.78);
    // Switched shed lantern (castsLight: false)
    addBox(root, 0.18, 0.22, 0.18, 34.4, 2.35, 37.6, kit.lampBulbMat('lamp-garden-shed'), false, false);
    addBox(root, 0.24, 0.04, 0.24, 34.4, 2.47, 37.6, ironMat, false);
    // Rain barrel beside the shed SE corner
    kit.addBarrel(sh.maxX + 0.48, sh.maxZ - 0.4, 0);

    kit.registerOccluderFade('garden-shed', shedGroup, [
      { minX: lt.minX, maxX: sh.maxX, minY: 0, maxY: sh.height + 1.15, minZ: sh.minZ, maxZ: sh.maxZ },
    ]);
  }

  // ========================================================
  // 7. ALLEYWAY MICRO-DETAILS, STEAM FX & POND LIVING DETAILS
  // ========================================================
  // Wall-mounted metal vent hoods at Diner & Laundromat exhausts
  addBox(root, 0.36, 0.44, 0.56, -12.14, 1.35, 24.0, mats.hvac, false);
  addBox(root, 0.32, 0.38, 0.48, 18.1, 0.9, 22.8, mats.hvac, false);
  // Rain barrels tucked beside West Alley & East Alley
  kit.addBarrel(-32.5, 21.8, 0);
  kit.addBarrel(27.5, 26.2, 0);

  // Weathered timber park noticeboard beside the north pond entrance (-14.2, 33.9)
  addBox(root, 0.1, 1.65, 0.1, -14.75, 0.825, 33.9, mats.darkTimber);
  addBox(root, 0.1, 1.65, 0.1, -13.65, 0.825, 33.9, mats.darkTimber);
  addBox(root, 1.32, 0.82, 0.12, -14.2, 1.28, 33.9, cedarMat);
  const paperMat = std({ color: 0xe6dcc2, roughness: 0.92 });
  addBox(root, 0.38, 0.44, 0.02, -14.48, 1.3, 33.97, paperMat, false);
  addBox(root, 0.32, 0.32, 0.02, -13.94, 1.26, 33.97, paperMat, false);
  const nbRoof = addBox(root, 1.48, 0.1, 0.42, -14.2, 1.76, 33.9, mats.shingle);
  nbRoof.rotation.x = 0.2;

  // Alleyway steam / vent wisps (one soft-radial additive InstancedMesh)
  const softDotTex = makeSoftDotTexture(kit);
  const steamEmitters: [number, number, number][] = [
    [-12.15, 1.35, 24.0], // Diner kitchen exhaust
    [18.1, 0.9, 22.8],    // Laundromat dryer vent
    [-4.5, 0.08, 32.1],   // Back Lane storm grate
  ];
  const steamCount = 24;
  const steamGeo = trackGeo(new THREE.PlaneGeometry(0.65, 0.65));
  const steamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: softDotTex,
      color: 0xd8e4f0,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const steamMesh = trackInstanced(new THREE.InstancedMesh(steamGeo, steamMat, steamCount));
  const steamSeeds: { ex: number; ey: number; ez: number; ph: number; sp: number; drift: number }[] = [];
  for (let i = 0; i < steamCount; i++) {
    const em = steamEmitters[i % steamEmitters.length];
    steamSeeds.push({
      ex: em[0],
      ey: em[1],
      ez: em[2],
      ph: rand(),
      sp: 0.22 + rand() * 0.18,
      drift: (rand() - 0.5) * 0.45,
    });
  }
  root.add(steamMesh);

  // Floating pond lily pads (14 notched discs bobbing gently on y = 0.036)
  const lilyCount = 14;
  const lilyGeo = trackGeo(new THREE.CircleGeometry(0.26, 9, 0.28, Math.PI * 2 - 0.56));
  lilyGeo.rotateX(-Math.PI / 2);
  const lilyMat = std({ color: 0x3b6642, roughness: 0.62 });
  const lilyPads = trackInstanced(new THREE.InstancedMesh(lilyGeo, lilyMat, lilyCount));
  const lilySeeds: { x: number; z: number; rot: number; sc: number; ph: number }[] = [
    { x: -20.8, z: 42.1, rot: 0.4, sc: 1.0, ph: 0.1 },
    { x: -19.9, z: 42.4, rot: 2.1, sc: 0.85, ph: 1.3 },
    { x: -19.2, z: 41.7, rot: 4.0, sc: 1.1, ph: 2.4 },
    { x: -18.4, z: 42.5, rot: 1.2, sc: 0.78, ph: 0.8 },
    { x: -17.2, z: 42.1, rot: 3.1, sc: 1.05, ph: 3.7 },
    { x: -16.4, z: 38.0, rot: 5.0, sc: 0.92, ph: 2.1 },
    { x: -15.6, z: 37.8, rot: 0.9, sc: 1.12, ph: 4.2 },
    { x: -14.8, z: 38.4, rot: 2.7, sc: 0.8, ph: 1.9 },
    { x: -14.2, z: 42.2, rot: 4.5, sc: 0.95, ph: 5.0 },
    { x: -9.6, z: 38.2, rot: 1.6, sc: 1.0, ph: 0.5 },
    { x: -8.9, z: 38.8, rot: 3.8, sc: 0.82, ph: 2.9 },
    { x: -9.4, z: 41.9, rot: 0.2, sc: 1.08, ph: 3.3 },
    { x: -8.7, z: 42.4, rot: 2.4, sc: 0.9, ph: 4.7 },
    { x: -9.8, z: 42.7, rot: 5.2, sc: 0.76, ph: 1.1 },
  ];
  root.add(lilyPads);

  // Moored miniature wooden rowboat in open NW pond water (-18.6, 0.06, 38.4)
  const rowboat = new THREE.Group();
  rowboat.position.set(-18.6, 0.06, 38.4);
  rowboat.rotation.y = 0.42;
  addBox(rowboat, 1.05, 0.16, 2.1, 0, 0.08, 0, mats.timber);
  addBox(rowboat, 0.12, 0.26, 2.0, -0.5, 0.2, 0, cedarMat, false);
  addBox(rowboat, 0.12, 0.26, 2.0, 0.5, 0.2, 0, cedarMat, false);
  addBox(rowboat, 1.06, 0.26, 0.14, 0, 0.2, -0.98, cedarMat, false);
  addBox(rowboat, 1.06, 0.26, 0.14, 0, 0.2, 0.98, cedarMat, false);
  // Bench thwarts & resting oar
  addBox(rowboat, 0.96, 0.06, 0.28, 0, 0.24, -0.35, benchWoodMat, false);
  addBox(rowboat, 0.96, 0.06, 0.28, 0, 0.24, 0.4, benchWoodMat, false);
  const oar = addBox(rowboat, 0.06, 0.05, 1.65, 0.24, 0.28, 0.05, mats.crate, false);
  oar.rotation.y = 0.12;
  root.add(rowboat);
  kit.markDynamic(rowboat);

  // Dusk lantern moths / fireflies orbiting the 3 park lamps (fade out in heavy rain)
  const mothCount = 12;
  const mothGeo = trackGeo(new THREE.PlaneGeometry(0.11, 0.11));
  const mothMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: softDotTex,
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  const moths = trackInstanced(new THREE.InstancedMesh(mothGeo, mothMat, mothCount));
  const mothAnchors: [number, number, number][] = [
    [-24.0, 3.08, 34.4],
    [-11.8, 3.08, 35.6],
    [-3.0, 2.55, 39.0],
  ];
  const mothSeeds: { ax: number; ay: number; az: number; r: number; sp: number; ph: number }[] = [];
  for (let i = 0; i < mothCount; i++) {
    const a = mothAnchors[i % mothAnchors.length];
    mothSeeds.push({
      ax: a[0],
      ay: a[1],
      az: a[2],
      r: 0.35 + rand() * 0.45,
      sp: 1.1 + rand() * 1.2,
      ph: rand() * Math.PI * 2,
    });
  }
  root.add(moths);

  // ========================================================
  // 8. SOUTHWEST COMMONS: Old Stone Courtyard, Fountain, Parapet & Alcove
  // ========================================================
  {
    // Flagstone courtyard square + gravel connectors north to Back Lane & east to Park
    addPlane(root, 10.5, 10.5, -36.25, 0.015, 40.25, flagstoneMat, 2.2);
    addPlane(root, 2.6, 2.8, -36.5, 0.014, 33.8, mats.gravel, 2.4);
    addPlane(root, 7.6, 2.2, -27.8, 0.014, 39.5, mats.gravel, 2.4);

    // Mossy stone parapet climb (matches COURTYARD_PARAPET) with weathered coping & ivy puffs
    const pw = COURTYARD_PARAPET.maxX - COURTYARD_PARAPET.minX;
    const pd = COURTYARD_PARAPET.maxZ - COURTYARD_PARAPET.minZ;
    const pcx = (COURTYARD_PARAPET.minX + COURTYARD_PARAPET.maxX) / 2;
    const pcz = (COURTYARD_PARAPET.minZ + COURTYARD_PARAPET.maxZ) / 2;
    addBox(root, pw, COURTYARD_PARAPET.maxY - 0.1, pd, pcx, (COURTYARD_PARAPET.maxY - 0.1) / 2, pcz, mossStoneMat);
    addBox(root, pw + 0.12, 0.1, pd + 0.12, pcx, COURTYARD_PARAPET.maxY - 0.05, pcz, mats.coping);
    for (const [iz, s] of [[39.8, 0.24], [41.0, 0.28], [41.9, 0.22]] as [number, number][]) {
      const ivy = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(s, 0)), willowDarkMat);
      ivy.position.set(COURTYARD_PARAPET.maxX + 0.04, 0.68, iz);
      ivy.scale.set(0.6, 1.35, 1.0);
      root.add(ivy);
    }
    addAO(pcx, pcz, pw + 0.35, pd + 0.35, 0.022, 0.72);

    // Tiered stone fountain reusing the animated harbour water shader
    const fc = COURTYARD_FOUNTAIN;
    addCyl(root, fc.r + 0.06, fc.r + 0.12, 0.42, fc.cx, 0.21, fc.cz, mossStoneMat, 14);
    const fWater = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(fc.r - 0.08, 14)), pondWaterMat);
    fWater.rotation.x = -Math.PI / 2;
    fWater.position.set(fc.cx, 0.43, fc.cz);
    root.add(fWater);
    addCyl(root, 0.14, 0.2, 0.68, fc.cx, 0.46, fc.cz, mats.coping, 10);
    addCyl(root, 0.36, 0.16, 0.16, fc.cx, 0.78, fc.cz, mats.coping, 12);
    addCyl(root, 0.05, 0.11, 0.28, fc.cx, 0.96, fc.cz, mats.coping, 8);
    addAO(fc.cx, fc.cz, fc.r * 2.5, fc.r * 2.5, 0.022, 0.65);

    // Watchman's Stone Alcove (permanent stone walls/pillars + occluder-fade slate roof)
    const al = WEST_COURTYARD_ALCOVE;
    const aw = al.maxX - al.minX;
    const ad = al.maxZ - al.minZ;
    const acx = (al.minX + al.maxX) / 2;
    const acz = (al.minZ + al.maxZ) / 2;
    addBox(root, aw, al.roofY, 0.35, acx, al.roofY / 2, al.maxZ - 0.175, mossStoneMat);
    addBox(root, 0.3, al.roofY, 0.3, -38.35, al.roofY / 2, 42.0, mossStoneMat);
    addBox(root, 0.3, al.roofY, 0.3, -34.65, al.roofY / 2, 42.0, mossStoneMat);
    // Low dry timber bench tucked flush against the stone back wall
    addBox(root, 2.2, 0.08, 0.48, acx, 0.44, al.maxZ - 0.62, benchWoodMat);
    addBox(root, 0.12, 0.42, 0.42, acx - 0.95, 0.21, al.maxZ - 0.62, ironMat);
    addBox(root, 0.12, 0.42, 0.42, acx + 0.95, 0.21, al.maxZ - 0.62, ironMat);
    addAO(acx, acz, aw + 0.5, ad + 0.5, 0.022, 0.68);

    const alcoveRoofGroup = new THREE.Group();
    alcoveRoofGroup.name = 'CourtyardAlcoveRoof';
    root.add(alcoveRoofGroup);
    const alFade = <T extends THREE.Material>(m: T) => kit.fade('courtyard-alcove-roof', m);
    addBox(alcoveRoofGroup, aw + 0.35, 0.18, ad + 0.35, acx, al.roofY, acz, alFade(mats.darkTimber));
    const alRoof = kit.createGableRoof(ad + 0.55, aw + 0.5, 0.95, alFade(mossStoneMat), alFade(mats.shingle), alFade(mats.trimWhite), new THREE.Vector3(acx, al.roofY + 0.08, acz));
    alRoof.position.set(acx, al.roofY + 0.08, acz);
    alRoof.rotation.y = Math.PI / 2;
    alcoveRoofGroup.add(alRoof);

    // Switched hanging lantern under the stone alcove (castsLight: false)
    addCyl(root, 0.02, 0.02, 0.38, acx, al.roofY - 0.19, acz - 0.1, ironMat, 6, false);
    addBox(root, 0.22, 0.28, 0.22, acx, al.roofY - 0.42, acz - 0.1, kit.lampBulbMat('lamp-west-courtyard'), false, false);
    addBox(root, 0.28, 0.04, 0.28, acx, al.roofY - 0.27, acz - 0.1, ironMat, false);

    kit.registerOccluderFade('courtyard-alcove-roof', alcoveRoofGroup, [
      { minX: al.minX, maxX: al.maxX, minY: 0, maxY: al.roofY + 1.1, minZ: al.minZ, maxZ: al.maxZ },
    ]);
  }

  // Single allocation-free per-frame update for steam, lily pads, rowboat & moths
  kit.onUpdate((state, time) => {
    const wind = 0.2 + state.windIntensity * 1.3;
    const rainDamp = Math.max(0.25, 1.0 - state.rainIntensity * 0.6);

    // Steam wisps
    for (let i = 0; i < steamCount; i++) {
      const m = steamSeeds[i];
      const age = (time * m.sp + m.ph) % 1.0;
      const sx = m.ex + age * (0.45 * wind + m.drift);
      const sy = m.ey + age * (1.55 * rainDamp);
      const sz = m.ez + Math.sin(time * 0.9 + m.ph * 6.28) * 0.16;
      const sc = (0.55 + age * 1.65) * rainDamp;
      _dummy.position.set(sx, sy, sz);
      _dummy.rotation.set(0, Math.PI / 4, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      steamMesh.setMatrixAt(i, _dummy.matrix);
    }
    steamMesh.instanceMatrix.needsUpdate = true;
    steamMat.opacity = 0.24 * rainDamp;

    // Lily pads gentle bob
    for (let i = 0; i < lilyCount; i++) {
      const l = lilySeeds[i];
      _dummy.position.set(l.x, 0.036 + Math.sin(time * 1.1 + l.ph) * 0.008, l.z);
      _dummy.rotation.set(0, l.rot + Math.sin(time * 0.4 + l.ph) * 0.05, 0);
      _dummy.scale.setScalar(l.sc);
      _dummy.updateMatrix();
      lilyPads.setMatrixAt(i, _dummy.matrix);
    }
    lilyPads.instanceMatrix.needsUpdate = true;

    // Rowboat gentle sway scaled by wind
    rowboat.position.y = 0.06 + Math.sin(time * 1.2) * 0.015 * wind;
    rowboat.rotation.z = Math.sin(time * 0.9) * 0.04 * wind;
    rowboat.rotation.x = Math.cos(time * 0.7) * 0.025 * wind;

    // Dusk lantern moths (hide in heavier rain)
    const showMoths = state.rainIntensity < 0.45;
    moths.visible = showMoths;
    if (showMoths) {
      mothMat.opacity = 0.72 * Math.max(0, 1 - state.rainIntensity / 0.45);
      for (let i = 0; i < mothCount; i++) {
        const ms = mothSeeds[i];
        const ang = time * ms.sp + ms.ph;
        _dummy.position.set(
          ms.ax + Math.cos(ang) * ms.r,
          ms.ay + Math.sin(ang * 1.7 + ms.ph) * 0.22,
          ms.az + Math.sin(ang) * ms.r
        );
        _dummy.rotation.set(0, Math.PI / 4, 0);
        _dummy.scale.setScalar(0.8 + 0.3 * Math.sin(time * 4.0 + ms.ph));
        _dummy.updateMatrix();
        moths.setMatrixAt(i, _dummy.matrix);
      }
      moths.instanceMatrix.needsUpdate = true;
    }
  });
}
