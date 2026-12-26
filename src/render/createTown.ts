import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FoodSourceDef, SimulationState, WorldDef } from '../world/types';
import type { ProceduralTextureSet } from './textures';
import { getFoodScentRange } from '../game/stealth';
import { isFoodAvailable } from '../game/survival';
import { WHARF_DECK } from '../world/harbourStreet';
import { isOccludedByBox, type OccluderBox } from './occlusion';
import type { FadeRegistration, SignOptions, TownKit } from './townKit';
import { buildStreetscape } from './district/streetscape';
import { buildCivicWest } from './district/civicWest';
import { buildCivicEast } from './district/civicEast';
import { buildSouthRow } from './district/southRow';
import { buildWharf } from './district/wharf';
import { buildSouthCommons } from './district/southCommons';
import type { ResolvedQuality } from './renderer';
import {
  createHarbourMist,
  createHarbourWaterMaterial,
  createVolumetricLampCones,
  createWorldShaderUniforms,
  enhanceRainSlickSurface,
  enhanceWetGround,
  enhanceWindFoliage,
} from './worldShaders';
import { createBobModelLoader, extractBobParts } from './bobModels';

export interface TownVisual {
  root: THREE.Group;
  update: (
    state: SimulationState,
    time: number,
    dt: number,
    rainParticlesEnabled: boolean
  ) => void;
  setQuality: (tier: ResolvedQuality) => void;
  dispose: () => void;
}

const SPLASH_COUNT = 110;

// Module-scope scratch objects to guarantee zero per-frame GC allocations
const _dummyObj = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _skyDry = new THREE.Color(0x1c2340);
const _skyWarning = new THREE.Color(0x181d36);
const _skyStorm = new THREE.Color(0x11162a);
const _skyClearing = new THREE.Color(0x242b4a);
const _fogDry = new THREE.Color(0x2c3248);
const _fogStorm = new THREE.Color(0x1d2238);


/**
 * Remaps a geometry's UVs to world-scale planar projection so bricks, boards,
 * shingles and asphalt keep real-world proportions on every box size.
 * The dominant normal axis selects the projection plane.
 */
function worldUV(
  g: THREE.BufferGeometry,
  tile: number,
  ox = 0,
  oy = 0,
  oz = 0,
  swap = false
): THREE.BufferGeometry {
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  let uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    g.setAttribute('uv', uv);
  }
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    const x = pos.getX(i) + ox;
    const y = pos.getY(i) + oy;
    const z = pos.getZ(i) + oz;
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) {
      u = z;
      v = y;
    } else if (ay >= az) {
      u = x;
      v = z;
    } else {
      u = x;
      v = y;
    }
    if (swap) {
      const t = u;
      u = v;
      v = t;
    }
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return g;
}

export function createTownVisual(
  scene: THREE.Scene,
  world: WorldDef,
  tex: ProceduralTextureSet,
  initialQuality: ResolvedQuality
): TownVisual {
  const isSoftwareGl = initialQuality === 'low';
  const worldUniforms = createWorldShaderUniforms();
  worldUniforms.uQuality.value = initialQuality === 'high' ? 2 : initialQuality === 'medium' ? 1 : 0;

  const root = new THREE.Group();
  root.name = 'HarbourTownRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const localTextures: THREE.Texture[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackInstanced = <T extends THREE.InstancedMesh>(m: T): T => {
    instancedMeshes.push(m);
    return m;
  };
  const bobLoader = createBobModelLoader();
  const barrelPlacements: { x: number; y: number; z: number }[] = [];
  const barrelFallbackGroup = new THREE.Group();
  barrelFallbackGroup.name = 'BarrelFallback';
  root.add(barrelFallbackGroup);
  const shrubPlacements: { x: number; z: number; s: number }[] = [];
  const shrubFallbackGroup = new THREE.Group();
  shrubFallbackGroup.name = 'ShrubFallback';
  root.add(shrubFallbackGroup);
  const sprucePlacements: { x: number; z: number; h: number }[] = [];
  const spruceFallbackGroup = new THREE.Group();
  spruceFallbackGroup.name = 'SpruceFallback';
  root.add(spruceFallbackGroup);
  const hydrangeaPlacements: { x: number; y: number; z: number; variant: 'blue' | 'pink' | 'cream'; s: number }[] = [];
  const hydrangeaFallbackGroup = new THREE.Group();
  hydrangeaFallbackGroup.name = 'HydrangeaFallback';
  root.add(hydrangeaFallbackGroup);
  const detailGroup = new THREE.Group();
  detailGroup.name = 'BobDetailProps';
  detailGroup.visible = initialQuality !== 'low';
  root.add(detailGroup);
  const extraDynamic: THREE.Object3D[] = [spruceFallbackGroup, hydrangeaFallbackGroup];

  // World-UV mapped textures are authored as single tiles; scale lives in the UVs.
  for (const t of [
    tex.brickMap,
    tex.brickBump,
    tex.clapboardBlueMap,
    tex.clapboardSageMap,
    tex.clapboardYellowMap,
    tex.clapboardRedMap,
    tex.clapboardGreyMap,
    tex.clapboardWhiteMap,
    tex.concretePanelMap,
    tex.clapboardBump,
    tex.weatheredWoodMap,
    tex.asphaltMap,
    tex.asphaltRoughness,
    tex.sidewalkMap,
    tex.gravelMap,
    tex.grassMap,
    tex.awningStripeMap,
    tex.shingleRoofMap,
    tex.roofTarMap,
    tex.corrugatedMap,
    tex.deckMap,
  ]) {
    t.repeat.set(1, 1);
  }

  // ========================================================
  // LIGHTING RIG — overcast moonlit blue ambience, warm practicals
  // ========================================================
  scene.background = _skyDry.clone();
  scene.fog = new THREE.Fog(_fogDry.getHex(), 50, 118);

  const hemiLight = new THREE.HemisphereLight(0xa3abc4, 0x3a3640, 1.45);
  hemiLight.position.set(0, 30, 0);
  root.add(hemiLight);

  // Cool key ("moonlight through cloud"), follows the cat for crisp local shadows
  const KEY_OFFSET = new THREE.Vector3(-7, 22, 10);
  const keyLight = new THREE.DirectionalLight(0xc3c9dc, 1.1);
  keyLight.position.copy(KEY_OFFSET);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 60;
  keyLight.shadow.camera.left = -17;
  keyLight.shadow.camera.right = 17;
  keyLight.shadow.camera.top = 17;
  keyLight.shadow.camera.bottom = -17;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.03;
  keyLight.shadow.radius = 3;
  root.add(keyLight);
  root.add(keyLight.target);

  function applyShadowQuality(tier: ResolvedQuality): void {
    const enable = tier !== 'low';
    keyLight.castShadow = enable;
    if (enable) {
      const size = tier === 'high' ? 2048 : 1024;
      if (keyLight.shadow.mapSize.width !== size) {
        keyLight.shadow.mapSize.set(size, size);
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
    }
  }
  applyShadowQuality(initialQuality);

  // Soft cool fill from the camera side keeps facing walls readable
  const fillLight = new THREE.DirectionalLight(0x9ea8cc, 0.5);
  fillLight.position.set(18, 9, 16);
  root.add(fillLight);

  // Warm afterglow rim from the harbour horizon (kept low so it grazes
  // silhouettes instead of tinting every upward-facing surface orange)
  const rimLight = new THREE.DirectionalLight(0xff9a6e, 0.3);
  rimLight.position.set(-20, 2.5, -18);
  root.add(rimLight);

  // ========================================================
  // SHARED MATERIALS
  // ========================================================
  const std = (p: THREE.MeshStandardMaterialParameters, tile?: number, swap = false) => {
    const m = trackMat(new THREE.MeshStandardMaterial(p));
    if (tile) {
      m.userData.tile = tile;
      m.userData.swap = swap;
    }
    return m;
  };

  const brickMat = std(
    { map: tex.brickMap, bumpMap: tex.brickBump, bumpScale: 2.2, roughness: 0.86, color: 0xf2e4dc },
    1.35
  );
  enhanceRainSlickSurface(brickMat, worldUniforms, { strength: 0.45 });
  const blueSidingMat = std(
    { map: tex.clapboardBlueMap, bumpMap: tex.clapboardBump, bumpScale: 1.6, roughness: 0.66 },
    2.9
  );
  enhanceRainSlickSurface(blueSidingMat, worldUniforms, { strength: 0.48 });
  const creamSidingMat = std(
    { map: tex.clapboardSageMap, bumpMap: tex.clapboardBump, bumpScale: 1.6, roughness: 0.7 },
    2.9
  );
  enhanceRainSlickSurface(creamSidingMat, worldUniforms, { strength: 0.48 });
  const garageWoodMat = std({ map: tex.weatheredWoodMap, roughness: 0.88 }, 3.0);
  const shingleMat = std({ map: tex.shingleRoofMap, roughness: 0.5, metalness: 0.05 }, 3.0);
  enhanceRainSlickSurface(shingleMat, worldUniforms, { strength: 0.85, beading: true });
  const roofTarMat = std({ map: tex.roofTarMap, roughness: 0.32, metalness: 0.05 }, 6);
  enhanceRainSlickSurface(roofTarMat, worldUniforms, { strength: 0.9, beading: true });
  const corrugatedMat = std(
    { map: tex.corrugatedMap, roughness: 0.38, metalness: 0.55, side: THREE.DoubleSide },
    2.4,
    true
  );
  enhanceRainSlickSurface(corrugatedMat, worldUniforms, { strength: 0.75, beading: true });
  const deckMat = std({ map: tex.deckMap, roughness: 0.7 }, 1.2);
  const trimWhiteMat = std({ color: 0xe6e1d6, roughness: 0.6 });
  const picketMat = std({ color: 0xffffff, roughness: 0.7 });
  const timberMat = std({ color: 0x5e4836, roughness: 0.84 });
  const darkTimberMat = std({ color: 0x3a2c22, roughness: 0.9 });
  const darkMetalMat = std({ color: 0x23282f, roughness: 0.38, metalness: 0.7 });
  const enamelGreenMat = std({ color: 0x1f3a32, roughness: 0.3, metalness: 0.4 });
  const stoneMat = std({ color: 0x5d6168, roughness: 0.8 });
  const copingMat = std({ color: 0x8d8c88, roughness: 0.7 });
  const foundationMat = std({ color: 0x4a4c52, roughness: 0.85 });
  const crateMat = std({ map: tex.crateMap, roughness: 0.82 });
  const dumpsterMat = std({ map: tex.rustTealMap, roughness: 0.58, metalness: 0.35 });
  const dumpsterLidMat = std({ color: 0x1e2f2a, roughness: 0.28, metalness: 0.1 });
  const bulkheadMat = std({ color: 0x2c4639, roughness: 0.55 });
  const doorMat = std({ color: 0x7b7770, roughness: 0.5, metalness: 0.45 });
  const navyDoorMat = std({ color: 0x24344f, roughness: 0.45 });
  const soilMat = std({ color: 0x2a221d, roughness: 0.95 });
  const bushMat = std({ color: 0x2c4a2e, roughness: 0.85 });
  enhanceWindFoliage(bushMat, worldUniforms, 0.08);
  const bushDarkMat = std({ color: 0x1e3524, roughness: 0.9 });
  enhanceWindFoliage(bushDarkMat, worldUniforms, 0.08);
  const spruceMat = std({ color: 0x1b2e2a, roughness: 0.95 });
  enhanceWindFoliage(spruceMat, worldUniforms, 0.16);
  const hydrangeaMat = std({ color: 0x5f68c4, roughness: 0.75 });
  const hydrangeaPinkMat = std({ color: 0x9a76c6, roughness: 0.75 });
  const terracottaMat = std({ color: 0x9a5536, roughness: 0.8 });
  const berryMat = std({ color: 0xd2342c, roughness: 0.35, emissive: 0x3a0806, emissiveIntensity: 0.5 });

  const puddleMat = std({
    color: 0x9aa2b8,
    roughness: 0.05,
    metalness: 1.0,
    emissive: 0x0b0e18,
    envMapIntensity: 1.0,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  enhanceWetGround(puddleMat, worldUniforms, { isPuddle: true, rippleScale: 1.4 });

  const shopWindowMat = std({
    color: 0xffffff,
    map: tex.shopWindowMap,
    emissive: 0xffffff,
    emissiveMap: tex.shopWindowMap,
    emissiveIntensity: 1.45,
    roughness: 0.12,
  });
  const warmWindowMat = std({
    color: 0xffffff,
    map: tex.warmWindowMap,
    emissive: 0xffffff,
    emissiveMap: tex.warmWindowMap,
    emissiveIntensity: 1.35,
    roughness: 0.15,
  });
  const garageWindowMat = std({
    color: 0xffffff,
    map: tex.garageWindowMap,
    emissive: 0xffffff,
    emissiveMap: tex.garageWindowMap,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const darkGlassMat = std({ color: 0x0f1522, roughness: 0.06, metalness: 0.9 });

  const additive = (color: number, map: THREE.Texture, opacity: number) =>
    trackMat(
      new THREE.MeshBasicMaterial({
        color,
        map,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );

  // Fade-able material clones for roof / camera-facing shell reveal & building occlusion
  // Keyed by fade group: 'garage' | 'stock' | 'porch' | 'blue-house' | 'store-main' | ...
  const OCCLUDER_MIN_ALPHA = 0.065;
  const fadeSets = new Map<string, THREE.Material[]>();
  const fadeCache = new Map<string, THREE.Material>();
  function fade<T extends THREE.Material>(key: string, mat: T): T {
    const id = key + mat.uuid;
    let m = fadeCache.get(id) as T | undefined;
    if (!m) {
      m = trackMat(mat.clone() as T);
      m.userData.baseOpacity = mat.opacity;
      m.userData.baseTransparent = mat.transparent;
      m.userData.baseDepthWrite = mat.depthWrite;
      if (m instanceof THREE.MeshStandardMaterial) {
        m.userData.baseEmissiveIntensity = m.emissiveIntensity;
      }
      let list = fadeSets.get(key);
      if (!list) {
        list = [];
        fadeSets.set(key, list);
      }
      list.push(m);
      fadeCache.set(id, m);
    }
    return m;
  }

  interface FadeEntry extends FadeRegistration {
    alpha: number;
  }
  const fadeEntries: FadeEntry[] = [];
  /** Enterable buildings: `contents` is only drawn while the cat is inside (eased, so it lingers while the shell fades back). */
  const interiorEntries: { buildingId: string; contents: THREE.Object3D; level: number }[] = [];
  /** Room volumes where rain streaks are suppressed (the roof is hidden while inside, so rain would fall through it). */
  const rainShields: { minX: number; maxX: number; minZ: number; maxZ: number; top: number }[] = [];
  function registerFade(r: FadeRegistration): FadeEntry {
    const entry: FadeEntry = { ...r, alpha: 1 };
    fadeEntries.push(entry);
    return entry;
  }

  // ========================================================
  // GEOMETRY HELPERS
  // ========================================================
  function addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true
  ): THREE.Mesh {
    const g = new THREE.BoxGeometry(w, h, d);
    const tile = mat.userData.tile as number | undefined;
    if (tile) {
      // world-space offset uses parent world position when parent is root-aligned
      const p = parent instanceof THREE.Group && parent !== root ? parent.position : null;
      worldUV(g, tile, x + (p ? p.x : 0), y + (p ? p.y : 0), z + (p ? p.z : 0), mat.userData.swap);
    }
    const mesh = new THREE.Mesh(trackGeo(g), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  }

  function addCyl(
    parent: THREE.Object3D,
    rTop: number,
    rBot: number,
    h: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    seg = 12,
    castShadow = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, seg)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function addPlane(
    parent: THREE.Object3D,
    w: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    tile?: number
  ): THREE.Mesh {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    if (tile) worldUV(g, tile, x, y, z);
    const mesh = new THREE.Mesh(trackGeo(g), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /** Soft contact-shadow / ambient-occlusion decal on the ground. */
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: tex.contactShadowTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  function addAO(x: number, z: number, w: number, d: number, y = 0.03, opacity = 0.75): void {
    const mat = opacity === 0.75 ? aoMat : trackMat(aoMat.clone());
    mat.opacity = opacity;
    const m = addPlane(root, w, d, x, y, z, mat);
    m.receiveShadow = false;
    m.renderOrder = 1;
  }

  // Linear AO strip texture for wall bases
  const aoStripTex = (() => {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(4,6,14,0.85)');
    g.addColorStop(0.4, 'rgba(4,6,14,0.35)');
    g.addColorStop(1, 'rgba(4,6,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    localTextures.push(t);
    return t;
  })();
  const aoStripMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoStripTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  /** AO strip along the base of a +Z-facing wall from x1..x2 at z1. */
  function addWallAO(x1: number, z1: number, x2: number, _z2: number, _dir: 'z', width = 0.9, y = 0.031): void {
    const g = new THREE.PlaneGeometry(Math.abs(x2 - x1), width);
    g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(trackGeo(g), aoStripMat);
    mesh.position.set((x1 + x2) / 2, y, z1 + width / 2);
    mesh.renderOrder = 1;
    root.add(mesh);
  }

  // ========================================================
  // 1. GROUND: street, sidewalks, curbs, lanes, lot, yards
  // ========================================================
  // Land ends at the harbour bulkhead (z = -17.4) so the water below stays visible
  const baseTerrain = addPlane(
    root,
    130,
    76,
    0,
    -0.04,
    20.6,
    std({ color: 0x1f2430, roughness: 0.9 })
  );
  baseTerrain.receiveShadow = true;

  const asphaltMat = std({
    color: 0xe2e3ea,
    map: tex.asphaltMap,
    roughnessMap: tex.asphaltRoughness,
    roughness: 0.62,
    metalness: 0.06,
  });
  enhanceWetGround(asphaltMat, worldUniforms, { isPuddle: false, rippleScale: 0.78 });
  // Street (along X) — north curb z 9.69 to the Harbour Street south curb z 17.0
  addPlane(root, 120, 7.6, 0.5, 0.0, 13.35, asphaltMat, 4.5);
  // Loading alley (along Z) & lane north to the garage lot
  addPlane(root, 5.4, 15.6, 0.0, 0.006, 1.6, asphaltMat, 4.5);

  // Sidewalk slabs (thin) with granite curb lips
  const sidewalkMat = std({ map: tex.sidewalkMap, roughness: 0.48, metalness: 0.1, color: 0xd6d8de }, 1.5);
  enhanceWetGround(sidewalkMat, worldUniforms, { isPuddle: false, rippleScale: 0.52 });
  addBox(root, 16.5, 0.05, 2.0, -6.0, 0.012, 8.6, sidewalkMat, false, true);
  addBox(root, 18.4, 0.05, 1.25, 11.6, 0.012, 9.0, sidewalkMat, false, true);
  addBox(root, 5.4, 0.05, 1.9, 0.0, 0.01, 8.65, sidewalkMat, false, true);
  const curbMat = std({ color: 0x7d8089, roughness: 0.55 });
  addBox(root, 96, 0.09, 0.22, 0.5, 0.03, 9.69, curbMat, false, true);
  // Gutter darkening strip & storm drain grates
  const gutterMat = std({ color: 0x0f141c, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.6 });
  addPlane(root, 96, 0.45, 0.5, 0.008, 9.98, gutterMat);
  // Cast iron reads dark & matte; high metalness picked up the env's warm window glints
  const grateMat = std({ color: 0x24272d, roughness: 0.6, metalness: 0.25 });
  function addGrate(x: number, z: number): void {
    addBox(root, 0.95, 0.025, 0.5, x, 0.014, z, grateMat, false, true);
    for (let i = 0; i < 7; i++) {
      addBox(root, 0.04, 0.03, 0.42, x - 0.39 + i * 0.13, 0.03, z, darkMetalMat, false, false);
    }
  }
  addGrate(0.6, 10.15);
  addGrate(-12.4, 10.15);
  // Manhole cover
  const manhole = addCyl(root, 0.42, 0.42, 0.02, 4.0, 0.012, 12.6, grateMat, 20, false);
  manhole.receiveShadow = true;

  // Gravel lot surrounding Old Garage
  const gravelMat = std({ map: tex.gravelMap, roughness: 0.82, color: 0xffffff }, 4);
  addPlane(root, 36, 9.6, -1.5, 0.008, -13.0, gravelMat, 4);
  addPlane(root, 14, 6.0, -9.0, 0.007, -5.8, gravelMat, 4);

  // Lawns for Blue House & Second House
  const grassMat = std({ map: tex.grassMap, roughness: 0.92, color: 0xd8e2cc }, 4);
  addPlane(root, 18.0, 17.2, 12.0, 0.01, -0.55, grassMat, 4);

  // Garden soil beds along fence & house front
  addPlane(root, 7.0, 0.8, 11.0, 0.018, 7.7, soilMat);
  addPlane(root, 0.9, 6.0, 3.3, 0.018, 4.8, soilMat);

  // Stepping stones leading to the porch
  const stepStoneMat = std({ color: 0x6b6f77, roughness: 0.6 });
  const stepStones: [number, number, number][] = [
    [6.0, 7.6, 0.4],
    [5.6, 6.5, 0.36],
    [4.9, 5.5, 0.42],
    [4.3, 4.5, 0.38],
    [4.1, 3.4, 0.34],
  ];
  const stoneGeo = trackGeo(new THREE.CylinderGeometry(1, 1.06, 0.05, 9));
  stepStones.forEach(([sx, sz, r], i) => {
    const s = new THREE.Mesh(stoneGeo, stepStoneMat);
    s.position.set(sx, 0.022, sz);
    s.scale.set(r * 1.15, 1, r);
    s.rotation.y = i * 0.7;
    s.receiveShadow = true;
    root.add(s);
  });

  // Irregular glossy puddles that mirror the dusk sky & lamp light
  const puddleShapeGeo = (() => {
    const shape = new THREE.Shape();
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 1 + Math.sin(a * 3) * 0.12 + Math.cos(a * 5) * 0.08;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    return trackGeo(g);
  })();
  const puddleCoords: [number, number, number, number, number][] = [
    [0.8, 7.2, 1.1, 0.55, 0.3],
    [-0.9, 4.2, 0.8, 0.5, 1.1],
    [0.9, -4.6, 1.0, 0.6, 0.2],
    [-4.8, -7.4, 1.3, 0.7, 0.8],
    [-9.5, 9.0, 0.9, 0.45, 0.1],
    [1.6, 11.3, 1.2, 0.6, 2.1],
    [-0.6, 1.4, 0.55, 0.35, 0.4],
    [3.6, 13.6, 1.4, 0.7, 0.6],
    [-1.6, -10.0, 1.1, 0.6, 1.4],
  ];
  for (const [px, pz, rx, rz, rot] of puddleCoords) {
    const puddle = new THREE.Mesh(puddleShapeGeo, puddleMat);
    puddle.scale.set(rx, 1, rz);
    puddle.rotation.y = rot;
    puddle.position.set(px, 0.022, pz);
    puddle.renderOrder = 2;
    puddle.receiveShadow = true;
    root.add(puddle);
  }

  // ========================================================
  // 2. HARBOUR EDGE: water, bulkhead, wharf, boat, spruce
  // ========================================================
  const waterMat = trackMat(createHarbourWaterMaterial(worldUniforms));
  const harbourWater = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(150, 34)), waterMat);
  harbourWater.rotation.x = -Math.PI / 2;
  harbourWater.position.set(0, -0.45, -34);
  root.add(harbourWater);

  // Timber bulkhead & cap
  addBox(root, 104, 1.1, 0.7, 0, -0.5, -17.45, darkTimberMat, false, true);
  addBox(root, 104, 0.12, 0.8, 0, 0.0, -17.45, timberMat, false, true);
  const bollardGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.16, 0.45, 10));
  const bollardFallbackGroup = new THREE.Group();
  root.add(bollardFallbackGroup);
  const bulkheadBollards: [number, number, boolean][] = [
    [-9, -17.3, false],
    [-3.5, -17.3, false],
    [7, -17.3, true],
    [11, -17.3, false],
  ];
  for (const [bx, bz] of bulkheadBollards) {
    const b = new THREE.Mesh(bollardGeo, darkMetalMat);
    b.position.set(bx, 0.24, bz);
    b.castShadow = true;
    bollardFallbackGroup.add(b);
  }

  // Wharf deck (planked) with pilings, barrels & ladder
  const wharf = addBox(root, 3.6, 0.22, 6.2, 3.2, -0.06, -20.4, deckMat, true, true);
  wharf.receiveShadow = true;
  const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.2, 1.7, 8));
  const pilingPositions: [number, number][] = [
    [1.5, -18.0],
    [4.9, -18.0],
    [1.5, -20.5],
    [4.9, -20.5],
    [1.5, -23.4],
    [4.9, -23.4],
    [-2.5, -18.1],
    [-6.5, -18.1],
    [9.5, -18.1],
  ];
  for (const [px, pz] of pilingPositions) {
    const p = new THREE.Mesh(pilingGeo, darkTimberMat);
    p.position.set(px, 0.2, pz);
    p.castShadow = true;
    root.add(p);
  }
  const barrelMat = std({ color: 0x6e4a2e, roughness: 0.7 });
  const barrelBandMat = darkMetalMat;
  function addBarrel(x: number, z: number, y = 0.05): void {
    barrelPlacements.push({ x, y, z });
    const b = addCyl(barrelFallbackGroup, 0.3, 0.3, 0.8, x, y + 0.4, z, barrelMat, 14);
    b.scale.set(1, 1, 1);
    addCyl(barrelFallbackGroup, 0.315, 0.315, 0.05, x, y + 0.18, z, barrelBandMat, 14, false);
    addCyl(barrelFallbackGroup, 0.315, 0.315, 0.05, x, y + 0.62, z, barrelBandMat, 14, false);
  }
  addBarrel(2.2, -18.9);
  addBarrel(2.8, -19.5);
  addBarrel(-12.5, -16.4, 0);

  // Fishing boat moored beside the wharf (gently bobs)
  const boatGroup = new THREE.Group();
  boatGroup.position.set(7.4, -0.3, -20.8);
  boatGroup.rotation.y = 0.12;
  root.add(boatGroup);
  const boatFallback = new THREE.Group();
  boatGroup.add(boatFallback);
  const mastLightMat = std({ color: 0xfff2c0, emissive: 0xffe2a0, emissiveIntensity: 3 });
  {
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.05, -2.6);
    hullShape.lineTo(1.05, -2.6);
    hullShape.quadraticCurveTo(1.25, 0.6, 0, 3.1);
    hullShape.quadraticCurveTo(-1.25, 0.6, -1.05, -2.6);
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.8,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.1,
      bevelSegments: 2,
    });
    hullGeo.rotateX(-Math.PI / 2);
    const hull = new THREE.Mesh(
      trackGeo(hullGeo),
      std({ color: 0xa8322f, roughness: 0.42, metalness: 0.1 })
    );
    hull.position.y = -0.2;
    hull.castShadow = true;
    boatFallback.add(hull);
    const bandGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.18, bevelEnabled: false });
    bandGeo.rotateX(-Math.PI / 2);
    const band = new THREE.Mesh(trackGeo(bandGeo), std({ color: 0xe8e2d6, roughness: 0.5 }));
    band.position.y = 0.62;
    band.scale.set(1.04, 1, 1.02);
    boatFallback.add(band);
    const deck = std({ color: 0xcfc6b5, roughness: 0.7 });
    const cabinMat = std({ color: 0xeae4d8, roughness: 0.55 });
    addBox(boatFallback, 1.9, 0.08, 4.8, 0, 0.78, -0.1, deck, false, true);
    addBox(boatFallback, 1.35, 1.1, 1.6, 0, 1.35, 0.5, cabinMat);
    addBox(boatFallback, 1.5, 0.1, 1.75, 0, 1.95, 0.5, std({ color: 0x2c3a52, roughness: 0.6 }));
    const cabinWin = addBox(boatFallback, 1.1, 0.42, 0.04, 0, 1.5, 1.31, warmWindowMat, false, false);
    cabinWin.castShadow = false;
    addBox(boatFallback, 0.04, 0.42, 0.9, 0.68, 1.5, 0.5, warmWindowMat, false, false);
    const mast = addCyl(boatFallback, 0.05, 0.07, 4.2, 0, 2.9, 1.6, trimWhiteMat, 8);
    mast.castShadow = true;
    const boom = addCyl(boatFallback, 0.035, 0.035, 2.2, 0, 2.2, 0.6, trimWhiteMat, 6, false);
    boom.rotation.x = Math.PI / 2;
    // Mast-head light
    const mastLight = addBox(boatFallback, 0.1, 0.1, 0.1, 0, 5.0, 1.6, mastLightMat, false, false);
    mastLight.castShadow = false;
  }
  void bobLoader.loadModel('fishing_boat', 'fishing_boat').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (child.name === 'windows') {
        child.material = warmWindowMat;
        child.castShadow = false;
        child.receiveShadow = false;
      } else if (child.name === 'mast_light') {
        child.material = mastLightMat;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    // Seat keel below harbour water (-0.45) even at wave crest (+0.07)
    model.position.y = -0.28;
    boatFallback.removeFromParent();
    boatGroup.add(model);
  });

  // Coastal spruce framing the block edges (instanced Bob spruce_tall / spruce_mid swap)
  const spruceGeo = trackGeo(new THREE.ConeGeometry(1, 1, 7));
  function addSpruce(x: number, z: number, h: number): void {
    sprucePlacements.push({ x, z, h });
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    addCyl(g, 0.12, 0.16, h * 0.25, 0, h * 0.12, 0, darkTimberMat, 6);
    for (let i = 0; i < 4; i++) {
      const t = i / 4;
      const cone = new THREE.Mesh(spruceGeo, i % 2 === 0 ? spruceMat : bushDarkMat);
      const r = h * 0.3 * (1 - t * 0.7);
      cone.scale.set(r, h * 0.36, r);
      cone.position.y = h * (0.32 + t * 0.2);
      cone.castShadow = true;
      g.add(cone);
    }
    spruceFallbackGroup.add(g);
  }
  addSpruce(-16.5, -7.5, 7.5);
  addSpruce(-17.5, -12.5, 9);
  addSpruce(-15.0, -15.5, 6.5);
  addSpruce(17.5, -13.5, 8);
  addSpruce(20.5, -10.5, 6.5);
  addSpruce(-17.2, 4.0, 7);

  // ========================================================
  // 3. OLD GARAGE (x: -11.5..-3.5, z: -16.0..-10.0) — enterable, roof/front fade
  // ========================================================
  addPlane(root, 7.6, 5.6, -7.5, 0.02, -13.0, std({ color: 0x3c3f46, roughness: 0.9 }));
  // Permanent back & left walls (fade to 80% transparent only when cat is outside behind garage)
  const garageFarGroup = new THREE.Group();
  garageFarGroup.name = 'GarageFarShell';
  root.add(garageFarGroup);
  const gfWood = fade('garage-far', garageWoodMat);
  addBox(garageFarGroup, 8.0, 3.2, 0.4, -7.5, 1.6, -15.8, gfWood);
  addBox(garageFarGroup, 0.4, 3.2, 6.0, -11.3, 1.6, -13.0, gfWood);
  // Workbench, tools & tyre (swapped to Bob bay_workbench + bay_tyre_stack)
  const garagePropFallback = new THREE.Group();
  root.add(garagePropFallback);
  extraDynamic.push(garagePropFallback);
  addBox(garagePropFallback, 1.15, 0.08, 3.1, -10.4, 0.88, -13.8, timberMat);
  addBox(garagePropFallback, 1.0, 0.8, 0.08, -10.4, 0.44, -15.3, darkTimberMat);
  addBox(garagePropFallback, 1.0, 0.8, 0.08, -10.4, 0.44, -12.3, darkTimberMat);
  addBox(garagePropFallback, 0.4, 0.3, 0.6, -10.5, 1.07, -14.3, std({ color: 0x8a2d24, roughness: 0.5, metalness: 0.4 }));
  const tyre = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.3, 0.12, 8, 16)), std({ color: 0x15161a, roughness: 0.9 }));
  tyre.rotation.x = Math.PI / 2;
  tyre.position.set(-6.0, 0.12, -15.0);
  garagePropFallback.add(tyre);
  void Promise.all([
    bobLoader.loadModel('bay_workbench', 'bay_workbench'),
    bobLoader.loadModel('bay_tyre_stack', 'bay_tyre_stack'),
  ]).then(([benchModel, tyreModel]) => {
    if (!benchModel || !tyreModel) return;
    benchModel.position.set(-10.4, 0, -13.8);
    root.add(benchModel);
    tyreModel.position.set(-6.0, 0, -15.0);
    root.add(tyreModel);
    garagePropFallback.removeFromParent();
  });

  // Warm work-lamp glow inside garage over Bed A
  const garageBedLamp = new THREE.PointLight(0xffb15c, 6, 7.5, 2);
  garageBedLamp.position.set(-7.4, 2.4, -13.2);
  root.add(garageBedLamp);
  addCyl(root, 0.08, 0.08, 0.14, -7.4, 2.5, -13.2, std({ color: 0xffe3a6, emissive: 0xffc46b, emissiveIntensity: 4 }), 8, false);

  // Bed A — quilt on a wooden pallet (swapped to Bob bed_pallet_quilt)
  const bedGarageGroup = new THREE.Group();
  bedGarageGroup.position.set(-7.6, 0.03, -13.2);
  root.add(bedGarageGroup);
  extraDynamic.push(bedGarageGroup);
  const bedAFallback = new THREE.Group();
  bedGarageGroup.add(bedAFallback);
  const quiltMat = std({ color: 0x9b4e3c, roughness: 0.92 });
  const blanketMat = std({ color: 0xd6a662, roughness: 0.9 });
  addBox(bedAFallback, 1.35, 0.12, 1.05, 0, 0.06, 0, timberMat);
  addBox(bedAFallback, 1.15, 0.12, 0.88, 0, 0.17, 0, quiltMat);
  const pillow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 12, 8)), blanketMat);
  pillow.scale.set(1.1, 0.35, 0.9);
  pillow.position.set(0.12, 0.26, -0.05);
  pillow.castShadow = true;
  bedAFallback.add(pillow);
  void bobLoader.loadModel('bed_pallet_quilt', 'bed_pallet_quilt').then((model) => {
    if (!model) return;
    bedGarageGroup.add(model);
    bedAFallback.removeFromParent();
  });

  // Fadeable garage shell: barn-door front, east siding with cat gap, gable roof
  const garageFadeGroup = new THREE.Group();
  root.add(garageFadeGroup);
  const gWood = fade('garage', garageWoodMat);
  const gTrim = fade('garage', trimWhiteMat);
  const gShingle = fade('garage', shingleMat);
  const gWindow = fade('garage', garageWindowMat);
  addBox(garageFadeGroup, 8.0, 3.2, 0.4, -7.5, 1.6, -10.2, gWood);
  // Barn doors with white X-bracing & frame
  for (const dx of [-8.55, -6.45]) {
    addBox(garageFadeGroup, 2.05, 0.12, 0.06, dx, 2.06, -9.97, gTrim, false);
    addBox(garageFadeGroup, 2.05, 0.12, 0.06, dx, 0.12, -9.97, gTrim, false);
    addBox(garageFadeGroup, 0.12, 2.06, 0.06, dx - 0.98, 1.09, -9.97, gTrim, false);
    addBox(garageFadeGroup, 0.12, 2.06, 0.06, dx + 0.98, 1.09, -9.97, gTrim, false);
    const diag = Math.atan2(1.9, 1.9);
    const b1 = addBox(garageFadeGroup, 0.1, 2.6, 0.05, dx, 1.09, -9.96, gTrim, false);
    b1.rotation.z = diag;
    const b2 = addBox(garageFadeGroup, 0.1, 2.6, 0.05, dx, 1.09, -9.96, gTrim, false);
    b2.rotation.z = -diag;
  }
  // Transom windows above doors
  addBox(garageFadeGroup, 1.9, 0.62, 0.06, -8.55, 2.62, -9.98, gWindow, false, false);
  addBox(garageFadeGroup, 1.9, 0.62, 0.06, -6.45, 2.62, -9.98, gWindow, false, false);
  addBox(garageFadeGroup, 4.4, 0.1, 0.1, -7.5, 2.98, -9.95, gTrim, false);
  // East wall with permanent broken-plank siding cat gap (z: -13.9..-12.5)
  addBox(garageFadeGroup, 0.4, 3.2, 2.1, -3.7, 1.6, -14.95, gWood);
  addBox(garageFadeGroup, 0.4, 3.2, 2.5, -3.7, 1.6, -11.25, gWood);
  addBox(garageFadeGroup, 0.4, 2.6, 1.4, -3.7, 1.9, -13.2, gWood);
  // Corner boards
  addBox(garageFadeGroup, 0.16, 3.2, 0.16, -3.52, 1.6, -10.02, gTrim, false);
  addBox(garageFadeGroup, 0.16, 3.2, 0.16, -11.48, 1.6, -10.02, gTrim, false);
  // Broken plank hanging at the gap
  const brokenPlank = addBox(garageFadeGroup, 0.05, 0.7, 0.22, -3.47, 0.42, -12.75, gWood, false);
  brokenPlank.rotation.x = 0.35;
  // Gap glow strip so the player spots the opening
  const gapGlowMat = additive(0xffb860, tex.glowTex, 0.55);
  const garageGapMarker = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.4, 1.4)), gapGlowMat);
  garageGapMarker.rotation.x = -Math.PI / 2;
  garageGapMarker.position.set(-3.4, 0.032, -13.2);
  root.add(garageGapMarker);
  // Leaning ladder against the north end of the east wall
  {
    const gTimber = fade('garage', timberMat);
    const ladder = new THREE.Group();
    ladder.position.set(-3.2, 0, -15.3);
    ladder.rotation.z = 0.18;
    garageFadeGroup.add(ladder);
    addBox(ladder, 0.06, 2.9, 0.06, 0, 1.45, -0.22, gTimber);
    addBox(ladder, 0.06, 2.9, 0.06, 0, 1.45, 0.22, gTimber);
    for (let i = 0; i < 7; i++) addBox(ladder, 0.05, 0.05, 0.44, 0, 0.3 + i * 0.38, 0, gTimber, false);
  }

  // ========================================================
  // GABLE ROOF BUILDER (ridge along Z) with fascia, rake trim & ridge cap
  // ========================================================
  function createGableRoof(
    spanX: number,
    lengthZ: number,
    ridgeH: number,
    gableMat: THREE.Material,
    roofMat: THREE.Material,
    trimMat: THREE.Material,
    origin: THREE.Vector3
  ): THREE.Group {
    const g = new THREE.Group();
    const half = spanX / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(0, ridgeH);
    shape.closePath();
    const prismGeo = new THREE.ExtrudeGeometry(shape, { depth: lengthZ, bevelEnabled: false });
    prismGeo.translate(0, 0, -lengthZ / 2);
    const tile = gableMat.userData.tile as number | undefined;
    if (tile) worldUV(prismGeo, tile, origin.x, origin.y, origin.z);
    const prism = new THREE.Mesh(trackGeo(prismGeo), gableMat);
    prism.castShadow = true;
    prism.receiveShadow = true;
    g.add(prism);

    const over = 0.38;
    const slopeAngle = Math.atan2(ridgeH, half);
    const slopeLen = Math.hypot(half, ridgeH) + over;
    const roofLenZ = lengthZ + 0.7;
    const slabGeo = new THREE.BoxGeometry(slopeLen, 0.16, roofLenZ);
    worldUV(slabGeo, 3.0, 0, 0, 0, true);
    trackGeo(slabGeo);
    const cx = (half + over * Math.cos(slopeAngle)) / 2;
    const cy = (ridgeH - over * Math.sin(slopeAngle)) / 2 + 0.1;
    const leftSlab = new THREE.Mesh(slabGeo, roofMat);
    leftSlab.position.set(-cx, cy, 0);
    leftSlab.rotation.z = slopeAngle;
    leftSlab.castShadow = true;
    leftSlab.receiveShadow = true;
    g.add(leftSlab);
    const rightSlab = new THREE.Mesh(slabGeo, roofMat);
    rightSlab.position.set(cx, cy, 0);
    rightSlab.rotation.z = -slopeAngle;
    rightSlab.castShadow = true;
    rightSlab.receiveShadow = true;
    g.add(rightSlab);

    // Ridge cap
    const ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.14, roofLenZ + 0.02)), roofMat);
    ridge.position.set(0, ridgeH + 0.2, 0);
    ridge.rotation.z = Math.PI / 4;
    g.add(ridge);

    // White rake boards on both gable ends + fascia along eaves
    const rakeGeo = trackGeo(new THREE.BoxGeometry(slopeLen, 0.2, 0.08));
    for (const zEnd of [roofLenZ / 2, -roofLenZ / 2]) {
      for (const side of [-1, 1]) {
        const rake = new THREE.Mesh(rakeGeo, trimMat);
        rake.position.set(side * cx, cy - 0.02, zEnd);
        rake.rotation.z = -side * slopeAngle;
        g.add(rake);
      }
    }
    const fasciaGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.18, roofLenZ));
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(fasciaGeo, trimMat);
      f.position.set(side * (half + over * Math.cos(slopeAngle) - 0.02), -over * Math.sin(slopeAngle) + 0.06, 0);
      g.add(f);
    }
    return g;
  }

  const garageRoofOrigin = new THREE.Vector3(-7.5, 3.2, -13.0);
  const garageRoof = createGableRoof(
    8.1,
    6.1,
    2.0,
    gWood,
    gShingle,
    gTrim,
    garageRoofOrigin
  );
  garageRoof.position.copy(garageRoofOrigin);
  garageFadeGroup.add(garageRoof);
  // Louvred gable vent on the camera-facing gable
  addBox(garageFadeGroup, 0.9, 0.75, 0.06, -7.5, 4.15, -9.92, gTrim, false);
  for (let i = 0; i < 4; i++) {
    addBox(garageFadeGroup, 0.74, 0.06, 0.08, -7.5, 3.9 + i * 0.16, -9.88, fade('garage', darkTimberMat), false);
  }

  // ========================================================
  // 4. CORNER STORE (x: -13.5..-3.0, z: -3.2..+7.6)
  // ========================================================
  const storeMainGroup = new THREE.Group();
  storeMainGroup.name = 'CornerStoreMainShell';
  root.add(storeMainGroup);
  const sm = <T extends THREE.Material>(mat: T) => fade('store-main', mat);
  const smBrick = sm(brickMat);
  const smTar = sm(roofTarMat);
  const smCoping = sm(copingMat);
  const smMetal = sm(darkMetalMat);
  const smTrim = sm(trimWhiteMat);
  const smShopWindow = sm(shopWindowMat);

  const sBrick = fade('stock', brickMat);
  const sTar = fade('stock', roofTarMat);
  const sCoping = fade('stock', copingMat);
  const sMetal = fade('stock', darkMetalMat);

  // Solid retail front & west back block
  addBox(storeMainGroup, 10.5, 4.5, 3.2, -8.25, 2.25, 6.0, smBrick);
  addBox(storeMainGroup, 3.3, 4.5, 7.6, -11.85, 2.25, 0.6, smBrick);
  // Stone foundation band on visible faces
  addBox(storeMainGroup, 10.6, 0.42, 0.08, -8.25, 0.21, 7.62, sm(foundationMat), false);
  addBox(storeMainGroup, 0.08, 0.42, 3.2, -2.98, 0.21, 6.0, sm(foundationMat), false);
  // Decorative brick cornice band
  addBox(storeMainGroup, 10.6, 0.16, 0.1, -8.25, 4.1, 7.63, smBrick, false);
  addBox(storeMainGroup, 0.1, 0.16, 3.25, -2.97, 4.1, 6.0, smBrick, false);

  // Flat tar roof (retail + back block) with parapet & stone coping
  addBox(storeMainGroup, 10.4, 0.04, 3.2, -8.25, 4.52, 6.0, smTar, false, true);
  addBox(storeMainGroup, 3.2, 0.04, 7.6, -11.85, 4.52, 0.6, smTar, false, true);
  function parapet(parent: THREE.Object3D, w: number, d: number, x: number, z: number, wall: THREE.Material, cap: THREE.Material): void {
    addBox(parent, w, 0.42, d, x, 4.71, z, wall);
    addBox(parent, w + 0.08, 0.07, d + 0.08, x, 4.95, z, cap, false);
  }
  parapet(storeMainGroup, 10.5, 0.22, -8.25, 7.49, smBrick, smCoping);
  parapet(storeMainGroup, 0.22, 10.8, -13.39, 2.2, smBrick, smCoping);
  parapet(storeMainGroup, 0.22, 3.2, -3.11, 6.0, smBrick, smCoping);
  parapet(storeMainGroup, 3.3, 0.22, -11.85, -3.09, smBrick, smCoping);

  // Rooftop HVAC unit with grille & fan, vent stacks, roof hatch (swapped to Bob rooftop_hvac + skylight)
  const hvacMat = std({ color: 0x8b9096, roughness: 0.45, metalness: 0.6 });
  const storeHvacFallback = new THREE.Group();
  storeMainGroup.add(storeHvacFallback);
  extraDynamic.push(storeHvacFallback);
  addBox(storeHvacFallback, 1.5, 1.0, 1.2, -10.6, 5.04, 5.8, sm(hvacMat));
  for (let i = 0; i < 6; i++) addBox(storeHvacFallback, 1.3, 0.05, 0.03, -10.6, 4.72 + i * 0.12, 6.41, smMetal, false, false);
  addCyl(storeHvacFallback, 0.42, 0.42, 0.06, -10.6, 5.56, 5.8, smMetal, 18, false);
  void bobLoader.loadModel('rooftop_hvac', 'rooftop_hvac').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = sm(child.material);
      }
    });
    model.position.set(-10.6, 4.54, 5.8);
    storeMainGroup.add(model);
    storeHvacFallback.removeFromParent();
  });
  void bobLoader.loadModel('rooftop_skylight', 'rooftop_skylight').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = sm(child.material);
      }
    });
    model.position.set(-8.7, 4.54, 5.9);
    storeMainGroup.add(model);
  });
  addCyl(storeMainGroup, 0.11, 0.11, 1.2, -7.3, 5.1, 6.3, smMetal, 10);
  addCyl(storeMainGroup, 0.17, 0.17, 0.1, -7.3, 5.72, 6.3, smMetal, 10, false);
  addCyl(storeMainGroup, 0.08, 0.08, 0.8, -6.2, 4.9, 5.2, smMetal, 8);
  addBox(storeMainGroup, 0.9, 0.28, 0.9, -12.0, 4.66, 2.2, sm(hvacMat));
  // Roof puddles
  const smPuddle = sm(puddleMat);
  for (const [rx, rz, s] of [
    [-6.2, 6.6, 0.8],
    [-9.0, 5.0, 0.6],
    [-11.6, -0.6, 0.7],
  ] as [number, number, number][]) {
    const p = new THREE.Mesh(puddleShapeGeo, smPuddle);
    p.scale.set(s, 1, s * 0.6);
    p.position.set(rx, 4.55, rz);
    p.renderOrder = 2;
    storeMainGroup.add(p);
  }

  // Storefront: framed display windows, glass door, green bulkhead panels
  const storeWindows: [number, number][] = [
    [-10.8, 3.2],
    [-6.0, 3.2],
  ];
  for (const [wx, ww] of storeWindows) {
    addBox(storeMainGroup, ww, 2.1, 0.06, wx, 1.8, 7.63, smShopWindow, false, false);
    addBox(storeMainGroup, ww + 0.3, 0.16, 0.16, wx, 2.92, 7.66, smTrim, false);
    addBox(storeMainGroup, ww + 0.36, 0.08, 0.26, wx, 0.72, 7.7, smTrim, false);
    addBox(storeMainGroup, 0.14, 2.2, 0.14, wx - ww / 2 - 0.07, 1.8, 7.66, smTrim, false);
    addBox(storeMainGroup, 0.14, 2.2, 0.14, wx + ww / 2 + 0.07, 1.8, 7.66, smTrim, false);
    addBox(storeMainGroup, ww, 0.3, 0.08, wx, 0.52, 7.64, sm(bulkheadMat), false);
  }
  // Recessed shop door with glass & transom
  addBox(storeMainGroup, 1.0, 2.3, 0.05, -8.4, 1.17, 7.61, sm(std({ color: 0x2c4639, roughness: 0.5 })), false, false);
  addBox(storeMainGroup, 0.66, 1.3, 0.04, -8.4, 1.45, 7.64, smShopWindow, false, false);
  addBox(storeMainGroup, 1.12, 0.36, 0.05, -8.4, 2.55, 7.63, smShopWindow, false, false);
  addBox(storeMainGroup, 1.24, 0.1, 0.14, -8.4, 2.78, 7.66, smTrim, false);
  addBox(storeMainGroup, 0.03, 0.18, 0.05, -8.0, 1.2, 7.67, sm(std({ color: 0xc9a44a, metalness: 0.9, roughness: 0.3 })), false);

  // Striped awning with scalloped valance & support rods
  const awningMat = std({ map: tex.awningStripeMap, roughness: 0.78, side: THREE.DoubleSide }, 4.2);
  {
    const smAwning = sm(awningMat);
    const L = Math.hypot(1.65, 0.62);
    const tilt = Math.atan2(0.62, 1.65);
    const g = new THREE.BoxGeometry(10.2, 0.05, L);
    worldUV(g, 4.2, -8.2, 0, 0);
    const awning = new THREE.Mesh(trackGeo(g), smAwning);
    awning.position.set(-8.2, 3.06, 8.44);
    awning.rotation.x = tilt;
    awning.castShadow = true;
    awning.receiveShadow = true;
    storeMainGroup.add(awning);
    // Scalloped valance
    const vs = new THREE.Shape();
    const W = 10.2;
    const scallops = 24;
    vs.moveTo(-W / 2, 0);
    vs.lineTo(W / 2, 0);
    vs.lineTo(W / 2, -0.2);
    for (let i = scallops; i > 0; i--) {
      const x0 = -W / 2 + (i / scallops) * W;
      const x1 = -W / 2 + ((i - 1) / scallops) * W;
      vs.quadraticCurveTo((x0 + x1) / 2, -0.38, x1, -0.2);
    }
    vs.closePath();
    const vg = new THREE.ShapeGeometry(vs, 4);
    worldUV(vg, 4.2, -8.2, 0, 0);
    const valance = new THREE.Mesh(trackGeo(vg), smAwning);
    valance.position.set(-8.2, 2.78, 9.27);
    valance.castShadow = true;
    storeMainGroup.add(valance);
    for (const rx of [-12.9, -8.2, -3.5]) {
      const rod = addCyl(storeMainGroup, 0.022, 0.022, 1.9, rx, 2.62, 8.4, smMetal, 6, false);
      rod.rotation.x = Math.PI / 2 - 0.42;
    }
  }

  // Wooden planter with hydrangeas under the left display window
  addBox(root, 2.4, 0.42, 0.4, -10.8, 0.21, 7.82, crateMat);
  addBox(root, 2.3, 0.04, 0.32, -10.8, 0.42, 7.82, soilMat, false);
  const blossomGeo = trackGeo(new THREE.IcosahedronGeometry(0.17, 1));
  const leafBallGeo = trackGeo(new THREE.IcosahedronGeometry(0.2, 0));
  function addHydrangeaCluster(parent: THREE.Object3D, x: number, y: number, z: number, n: number, spreadX: number, mat: THREE.Material): void {
    const isRoot = parent === root;
    const dst = isRoot ? hydrangeaFallbackGroup : parent;
    const baseY = y > 0.4 ? y - 0.12 : 0;
    const isPink = mat === hydrangeaPinkMat;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const lx = x - spreadX / 2 + t * spreadX + Math.sin(i * 7.1) * 0.05;
      const lz = z + Math.cos(i * 3.3) * 0.06;
      if (isRoot) {
        const variant: 'blue' | 'pink' | 'cream' = isPink ? 'pink' : i % 4 === 2 ? 'cream' : 'blue';
        hydrangeaPlacements.push({ x: lx, y: baseY, z: lz, variant, s: 0.88 + (i % 3) * 0.14 });
      }
      const leaf = new THREE.Mesh(leafBallGeo, bushMat);
      leaf.position.set(lx, y, lz);
      leaf.scale.set(1.2, 0.8, 1.0);
      dst.add(leaf);
      const b = new THREE.Mesh(blossomGeo, mat);
      b.position.set(lx + 0.03, y + 0.16 + (i % 2) * 0.05, z + 0.05);
      b.castShadow = true;
      dst.add(b);
    }
  }
  addHydrangeaCluster(root, -10.8, 0.52, 7.84, 6, 2.0, hydrangeaMat);

  // Downspout & conduit along the alley wall
  addCyl(storeMainGroup, 0.06, 0.06, 4.5, -2.92, 2.25, 7.45, smMetal, 8);
  addCyl(storeMainGroup, 0.035, 0.035, 3.8, -2.94, 3.62, 5.3, smMetal, 6, false).rotation.x = Math.PI / 2;

  // Stockroom interior floor, shelves, stock
  addPlane(root, 7.2, 7.4, -6.6, 0.022, 0.6, std({ color: 0x4a3f36, roughness: 0.8 }));
  addBox(root, 1.25, 0.08, 4.3, -9.15, 0.5, 0.4, timberMat);
  addBox(root, 1.25, 0.08, 4.3, -9.15, 1.2, 0.4, timberMat);
  addBox(root, 1.25, 0.08, 4.3, -9.15, 1.9, 0.4, timberMat);
  addBox(root, 0.08, 2.1, 0.08, -8.6, 1.05, -1.75, timberMat);
  addBox(root, 0.08, 2.1, 0.08, -8.6, 1.05, 2.55, timberMat);
  const stockCrateFallback = new THREE.Group();
  root.add(stockCrateFallback);
  extraDynamic.push(stockCrateFallback);
  for (let i = 0; i < 6; i++) {
    addBox(stockCrateFallback, 0.7, 0.42, 0.55, -9.1, 0.76 + (i % 3) * 0.7, -1.2 + Math.floor(i / 3) * 1.6, crateMat);
  }
  addBox(stockCrateFallback, 0.8, 0.6, 0.8, -5.2, 0.3, -1.6, crateMat);
  addBox(stockCrateFallback, 0.6, 0.45, 0.6, -5.1, 0.82, -1.5, crateMat);
  void Promise.all([
    bobLoader.loadModel('crate_wood', 'crate_wood'),
    bobLoader.loadModel('crate_milk_red', 'crate_milk'),
    bobLoader.loadModel('crate_milk_blue', 'crate_milk'),
  ]).then(([wood, milkRed, milkBlue]) => {
    if (!wood) return;
    for (let i = 0; i < 6; i++) {
      const milk = i === 1 ? milkRed : i === 4 ? milkBlue : null;
      const c = (milk ?? wood).clone(true);
      c.position.set(-9.1, 0.54 + (i % 3) * 0.7, -1.2 + Math.floor(i / 3) * 1.6);
      if (!milk) c.scale.set(0.7, 0.42 / 0.6, 0.55);
      root.add(c);
    }
    const baseCrate = wood.clone(true);
    baseCrate.position.set(-5.2, 0, -1.6);
    baseCrate.scale.set(0.8, 1.0, 0.8);
    root.add(baseCrate);
    const topCrate = wood.clone(true);
    topCrate.position.set(-5.1, 0.6, -1.5);
    topCrate.scale.set(0.6, 0.45 / 0.6, 0.6);
    topCrate.rotation.y = 0.08;
    root.add(topCrate);
    stockCrateFallback.removeFromParent();
  });
  addCyl(root, 0.08, 0.08, 0.12, -6.4, 4.0, 0.8, std({ color: 0xffe3a6, emissive: 0xffc46b, emissiveIntensity: 4 }), 8, false);

  // Stockroom north wall (permanent inside, fades when cat is outside behind it) with cat-only vent exit
  const stockFarGroup = new THREE.Group();
  stockFarGroup.name = 'StockroomFarShell';
  root.add(stockFarGroup);
  const sfBrick = fade('stock-far', brickMat);
  const sfMetal = fade('stock-far', darkMetalMat);
  addBox(stockFarGroup, 3.3, 4.5, 0.4, -8.55, 2.25, -3.0, sfBrick);
  addBox(stockFarGroup, 2.5, 4.5, 0.4, -4.25, 2.25, -3.0, sfBrick);
  addBox(stockFarGroup, 1.4, 3.92, 0.4, -6.2, 2.52, -3.0, sfBrick);
  addBox(stockFarGroup, 1.48, 0.08, 0.48, -6.2, 0.58, -3.0, sfMetal, false, false);
  const exitSpillMat = additive(0x6f9fe0, tex.glowTex, 0.45);
  const exitSpill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.5, 1.5)), exitSpillMat);
  exitSpill.rotation.x = -Math.PI / 2;
  exitSpill.position.set(-6.2, 0.03, -2.55);
  root.add(exitSpill);

  // Stockroom fadeable shell: east alley wall, roof slab & parapet
  const stockFadeGroup = new THREE.Group();
  root.add(stockFadeGroup);
  addBox(stockFadeGroup, 0.4, 4.5, 5.9, -3.2, 2.25, -0.25, sBrick);
  addBox(stockFadeGroup, 0.4, 4.5, 0.35, -3.2, 2.25, 4.25, sBrick);
  addBox(stockFadeGroup, 0.4, 2.15, 1.4, -3.2, 3.42, 3.4, sBrick);
  addBox(stockFadeGroup, 0.08, 0.42, 5.9, -2.98, 0.21, -0.25, fade('stock', foundationMat), false);
  addBox(stockFadeGroup, 0.1, 0.16, 7.6, -2.97, 4.1, 0.6, sBrick, false);
  addBox(stockFadeGroup, 7.3, 0.3, 7.6, -6.65, 4.4, 0.6, sTar);
  parapet(stockFadeGroup, 0.22, 7.4, -3.11, 0.7, sBrick, sCoping);
  parapet(stockFadeGroup, 7.2, 0.22, -6.6, -3.09, sBrick, sCoping);
  const stockHvacFallback = new THREE.Group();
  stockFadeGroup.add(stockHvacFallback);
  extraDynamic.push(stockHvacFallback);
  addBox(stockHvacFallback, 1.2, 0.8, 1.0, -5.0, 4.95, 0.2, fade('stock', hvacMat));
  void bobLoader.loadModel('rooftop_hvac', 'rooftop_hvac').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = fade('stock', child.material);
      }
    });
    model.position.set(-5.0, 4.55, 0.2);
    model.scale.setScalar(0.84);
    stockFadeGroup.add(model);
    stockHvacFallback.removeFromParent();
  });
  void bobLoader.loadModel('rooftop_skylight', 'rooftop_skylight').then((model) => {
    if (!model) return;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = fade('stock', child.material);
      }
    });
    model.position.set(-6.9, 4.55, 0.6);
    model.scale.setScalar(0.88);
    stockFadeGroup.add(model);
  });
  addCyl(stockFadeGroup, 0.09, 0.09, 0.9, -7.8, 5.0, -1.4, sMetal, 8);
  // Service door frame
  addBox(stockFadeGroup, 0.1, 2.5, 0.12, -2.96, 1.25, 2.64, fade('stock', doorMat), false);
  addBox(stockFadeGroup, 0.1, 2.5, 0.12, -2.96, 1.25, 4.16, fade('stock', doorMat), false);
  addBox(stockFadeGroup, 0.1, 0.12, 1.64, -2.96, 2.44, 3.4, fade('stock', doorMat), false);

  // Hinged service door leaf (pivots shut at 2:30)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-3.12, 0, 2.72);
  root.add(doorPivot);
  const doorLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 2.32, 1.34)), fade('stock', doorMat));
  doorLeaf.position.set(0, 1.16, 0.67);
  doorLeaf.castShadow = true;
  doorPivot.add(doorLeaf);
  // Wire-glass window
  const wireGlassTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#e8b56a';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = 'rgba(60,40,20,0.7)';
    ctx.lineWidth = 2;
    for (let i = -64; i < 128; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.moveTo(i + 64, 0);
      ctx.lineTo(i, 64);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    localTextures.push(t);
    return t;
  })();
  const doorGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.1, 0.55, 0.48)),
    fade('stock', std({ map: wireGlassTex, emissive: 0xffffff, emissiveMap: wireGlassTex, emissiveIntensity: 0.9, roughness: 0.2 }))
  );
  doorGlass.position.set(0, 1.62, 0.67);
  doorPivot.add(doorGlass);
  addBox(doorPivot, 0.12, 0.05, 0.18, 0.02, 1.05, 1.15, fade('stock', std({ color: 0xbfc3c8, metalness: 0.9, roughness: 0.3 })), false);

  // Timber loading bay awning: posts, header, rafters, braces, corrugated roof
  const loadingAwningGroup = new THREE.Group();
  loadingAwningGroup.name = 'LoadingAwningRoof';
  root.add(loadingAwningGroup);
  {
    const laTimber = fade('loading-awning', timberMat);
    const roof = new THREE.Mesh(
      trackGeo(worldUV(new THREE.BoxGeometry(3.45, 0.05, 4.4), 2.4, 0, 0, 0, true)),
      fade('loading-awning', corrugatedMat)
    );
    roof.position.set(-1.42, 2.92, -1.55);
    roof.rotation.z = -0.2;
    roof.castShadow = true;
    roof.receiveShadow = true;
    loadingAwningGroup.add(roof);
    addBox(root, 0.18, 2.6, 0.18, 0.05, 1.3, 0.32, timberMat);
    addBox(root, 0.18, 2.6, 0.18, 0.05, 1.3, -3.42, timberMat);
    addBox(loadingAwningGroup, 0.2, 0.24, 4.3, 0.05, 2.62, -1.55, laTimber);
    addBox(loadingAwningGroup, 0.14, 0.2, 4.3, -2.92, 3.24, -1.55, laTimber);
    for (const rz of [0.3, -1.55, -3.4]) {
      const raf = addBox(loadingAwningGroup, 3.2, 0.14, 0.12, -1.45, 2.92, rz, laTimber);
      raf.rotation.z = -0.2;
    }
    for (const pz of [0.32, -3.42]) {
      const dir = pz > 0 ? -1 : 1;
      const brace = addBox(root, 0.1, 0.9, 0.1, 0.05, 2.18, pz + dir * 0.32, timberMat, false);
      brace.rotation.x = dir * 0.78;
    }
  }

  // Rusted teal dumpster (x: -2.95..-1.35, z: 0.55..1.95)
  const dumpsterGroup = new THREE.Group();
  dumpsterGroup.position.set(-2.15, 0, 1.25);
  root.add(dumpsterGroup);
  const dumpsterFallback = new THREE.Group();
  dumpsterGroup.add(dumpsterFallback);
  {
    const body = addBox(dumpsterFallback, 1.5, 1.08, 1.3, 0, 0.64, 0, dumpsterMat);
    body.castShadow = true;
    addBox(dumpsterFallback, 1.58, 0.08, 1.38, 0, 1.2, 0, darkMetalMat);
    const lidA = addBox(dumpsterFallback, 0.78, 0.07, 1.42, -0.38, 1.29, 0, dumpsterLidMat);
    lidA.rotation.z = -0.1;
    const lidB = addBox(dumpsterFallback, 0.78, 0.07, 1.42, 0.38, 1.25, 0, dumpsterLidMat);
    lidB.rotation.z = -0.05;
    for (const sz of [-0.68, 0.68]) {
      addBox(dumpsterFallback, 1.2, 0.16, 0.08, 0, 0.42, sz, darkMetalMat, false);
    }
    for (const [cx, cz] of [
      [-0.6, -0.5],
      [0.6, -0.5],
      [-0.6, 0.5],
      [0.6, 0.5],
    ] as [number, number][]) {
      addCyl(dumpsterFallback, 0.06, 0.06, 0.1, cx, 0.05, cz, darkMetalMat, 8, false);
    }
  }
  extraDynamic.push(dumpsterGroup);
  void bobLoader.loadModel('dumpster', 'dumpster').then((model) => {
    if (!model) return;
    dumpsterFallback.removeFromParent();
    dumpsterGroup.add(model);
  });
  addAO(-2.15, 1.25, 2.3, 2.0, 0.03, 0.8);

  // Crates & milk crates south of the service door (z: 4.65..6.25)
  const crateFallbackGroup = new THREE.Group();
  root.add(crateFallbackGroup);
  extraDynamic.push(crateFallbackGroup);
  const storeWoodCrates: [number, number, number, number, number, number][] = [
    [-2.4, 0, 5.15, 1.05, 0.95, 0.9],
    [-2.45, 0.95, 5.1, 0.62, 0.32, 0.5],
    [-2.35, 0, -0.25, 1.2, 0.65, 1.0],
    [-2.35, 0, -1.65, 1.2, 0.62, 1.6],
    [-2.35, 0.62, -1.65, 1.18, 0.63, 1.56],
    [-2.35, 0, -3.05, 1.2, 0.65, 1.0],
  ];
  const milkCrateTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#a3262a';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#3a0c10';
    for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) ctx.fillRect(6 + x * 14, 8 + y * 17, 9, 11);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    localTextures.push(t);
    return t;
  })();
  const milkCrateMat = std({ map: milkCrateTex, roughness: 0.45 });
  addBox(crateFallbackGroup, 1.05, 0.95, 0.9, -2.4, 0.475, 5.15, crateMat);
  addBox(crateFallbackGroup, 0.62, 0.32, 0.5, -2.45, 1.11, 5.1, crateMat);
  addBox(crateFallbackGroup, 0.68, 0.4, 0.52, -2.28, 0.2, 5.95, milkCrateMat);
  addBox(crateFallbackGroup, 0.68, 0.4, 0.52, -2.3, 0.61, 5.95, milkCrateMat);
  addAO(-2.35, 5.45, 1.8, 2.0, 0.031, 0.7);

  // Lobster trap beside the crates
  {
    const netTex = (() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.strokeStyle = '#c9c1aa';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 64; i += 12) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 64);
        ctx.moveTo(0, i);
        ctx.lineTo(64, i);
        ctx.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(4, 3);
      t.colorSpace = THREE.SRGBColorSpace;
      localTextures.push(t);
      return t;
    })();
    const netMat = std({ map: netTex, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 0.8 });
    // alpha from texture: use the map's alpha channel (transparent background)
    const trap = new THREE.Group();
    trap.position.set(-2.4, 0, 6.85);
    trap.rotation.y = 0.15;
    root.add(trap);
    const trapFallback = new THREE.Group();
    trap.add(trapFallback);
    addBox(trapFallback, 0.85, 0.06, 0.52, 0, 0.03, 0, timberMat);
    const arch = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.85, 14, 1, true, -Math.PI / 2, Math.PI)), netMat);
    arch.rotation.z = Math.PI / 2;
    arch.position.y = 0.06;
    arch.castShadow = true;
    trapFallback.add(arch);
    for (const ex of [-0.42, 0, 0.42]) {
      const hoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.26, 0.015, 4, 14, Math.PI)), timberMat);
      hoop.rotation.y = Math.PI / 2;
      hoop.position.set(ex, 0.06, 0);
      trapFallback.add(hoop);
    }
    extraDynamic.push(trap);
    void bobLoader.loadModel('lobster_trap_arch', 'lobster_trap_arch').then((model) => {
      if (!model) return;
      trapFallback.removeFromParent();
      trap.add(model);
    });
    addAO(-2.4, 6.85, 1.2, 0.9, 0.032, 0.55);
  }

  // Jump Route #1: loading-bay crates & two-high crate ledge
  addBox(crateFallbackGroup, 1.2, 0.65, 1.0, -2.35, 0.325, -0.25, crateMat);
  addBox(crateFallbackGroup, 1.2, 0.62, 1.6, -2.35, 0.31, -1.65, crateMat);
  addBox(crateFallbackGroup, 1.18, 0.63, 1.56, -2.35, 0.935, -1.65, crateMat);
  addBox(crateFallbackGroup, 1.2, 0.65, 1.0, -2.35, 0.325, -3.05, crateMat);
  addAO(-2.35, -1.65, 2.0, 4.6, 0.031, 0.6);

  // Paper-wrapped fish scrap beside the dumpster (Food A, swapped to Bob food_fish_scrap)
  const foodMeshes = new Map<string, THREE.Group>();
  {
    const foodAGroup = new THREE.Group();
    foodAGroup.position.set(-1.45, 0.02, 2.35);
    const foodAFallback = new THREE.Group();
    foodAGroup.add(foodAFallback);
    const newsTex = (() => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#e4dccb';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(60,60,70,0.45)';
      for (let y = 6; y < 60; y += 5) ctx.fillRect(4 + (y % 3) * 2, y, 26, 2);
      for (let y = 6; y < 60; y += 5) ctx.fillRect(34, y, 26, 2);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      localTextures.push(t);
      return t;
    })();
    const paper = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.58, 0.44, 3, 3)), std({ map: newsTex, roughness: 0.9, side: THREE.DoubleSide }));
    const pp = paper.geometry.attributes.position;
    for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(i * 2.3) * 0.025);
    paper.geometry.computeVertexNormals();
    paper.rotation.x = -Math.PI / 2;
    paper.rotation.z = 0.4;
    paper.position.y = 0.03;
    paper.receiveShadow = true;
    foodAFallback.add(paper);
    const fishMat = std({ color: 0xbfc8d0, roughness: 0.3, metalness: 0.5, emissive: 0x4a2a1a, emissiveIntensity: 0.3 });
    const fish = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.06, 0.2, 6, 10)), fishMat);
    fish.rotation.z = Math.PI / 2;
    fish.rotation.y = 0.5;
    fish.scale.set(1, 1, 0.7);
    fish.position.set(0, 0.08, 0.02);
    foodAFallback.add(fish);
    const tail = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.06, 0.1, 4)), fishMat);
    tail.position.set(0.17, 0.08, -0.07);
    tail.rotation.z = Math.PI / 2;
    foodAFallback.add(tail);
    void bobLoader.loadModel('food_fish_scrap', 'food_fish_scrap').then((model) => {
      if (!model) return;
      foodAGroup.add(model);
      foodAFallback.removeFromParent();
    });
    root.add(foodAGroup);
    foodMeshes.set('food-store-scrap', foodAGroup);
  }

  // Store wall-base ambient occlusion
  addWallAO(-13.5, 7.66, -3.0, 7.66, 'z', 0.8);

  // ========================================================
  // 5. PARKED BLUE HATCHBACK (x: -6.8..-2.2, z: 9.6..11.5)
  // Body underside stays at y >= 0.48 so the cat can crawl beneath.
  // ========================================================
  /** Parked hatchback (long axis X, nose toward −X); reused for the police cruiser. */
  function buildHatchback(parent: THREE.Object3D, x: number, z: number, opts: { paint?: number; police?: boolean } = {}): THREE.Group {
    const carGroup = new THREE.Group();
    carGroup.position.set(x, 0, z);
    parent.add(carGroup);
    const carFallback = new THREE.Group();
    carGroup.add(carFallback);
    const carPaintMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: opts.paint ?? 0x4b6c9c,
        roughness: 0.3,
        metalness: 0.45,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      })
    );
    enhanceRainSlickSurface(carPaintMat, worldUniforms, { strength: 0.8, beading: true });
    const trimBlack = std({ color: 0x121419, roughness: 0.5 });
    const profile = new THREE.Shape();
    profile.moveTo(-2.12, 0.55);
    profile.lineTo(-1.93, 0.55);
    profile.absarc(-1.5, 0.36, 0.47, 2.726, 0.416, true);
    profile.lineTo(1.07, 0.55);
    profile.absarc(1.5, 0.36, 0.47, 2.726, 0.416, true);
    profile.lineTo(2.12, 0.55);
    profile.lineTo(2.2, 0.68);
    profile.lineTo(2.21, 0.95);
    profile.lineTo(2.17, 1.12);
    profile.quadraticCurveTo(1.98, 1.5, 1.45, 1.56);
    profile.lineTo(0.05, 1.56);
    profile.quadraticCurveTo(-0.35, 1.52, -1.05, 1.08);
    profile.lineTo(-1.98, 0.98);
    profile.lineTo(-2.18, 0.86);
    profile.lineTo(-2.21, 0.64);
    profile.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.6,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.07,
      bevelSegments: 5,
      curveSegments: 10,
    });
    bodyGeo.translate(0, 0, -0.8);
    const body = new THREE.Mesh(trackGeo(bodyGeo), carPaintMat);
    body.castShadow = true;
    body.receiveShadow = true;
    carFallback.add(body);

    // Side glass (slightly proud of the body)
    const win = new THREE.Shape();
    win.moveTo(-0.92, 1.13);
    win.quadraticCurveTo(-0.38, 1.47, 0.05, 1.52);
    win.lineTo(1.42, 1.52);
    win.quadraticCurveTo(1.86, 1.46, 2.02, 1.13);
    win.closePath();
    const winGeo = new THREE.ExtrudeGeometry(win, { depth: 1.83, bevelEnabled: false });
    winGeo.translate(0, 0.0, -0.915);
    const glassMat = trackMat(
      new THREE.MeshPhysicalMaterial({ color: 0x141c2c, roughness: 0.05, metalness: 0.2, clearcoat: 1 })
    );
    const sideGlass = new THREE.Mesh(trackGeo(winGeo), glassMat);
    carFallback.add(sideGlass);
    // Windshield & hatch glass panels
    const ws = addBox(carFallback, 0.95, 0.02, 1.5, -0.62, 1.39, 0, glassMat, false, false);
    ws.rotation.z = 0.56;
    const hg = addBox(carFallback, 0.46, 0.02, 1.48, 1.98, 1.42, 0, glassMat, false, false);
    hg.rotation.z = -1.05;
    // B-pillar & roof rails
    addBox(carFallback, 0.12, 0.4, 1.84, 0.62, 1.33, 0, carPaintMat, false);
    addBox(carFallback, 1.3, 0.04, 0.05, 0.75, 1.67, -0.7, trimBlack, false);
    addBox(carFallback, 1.3, 0.04, 0.05, 0.75, 1.67, 0.7, trimBlack, false);
    // Door seams & handles
    for (const sz of [-0.885, 0.885]) {
      addBox(carFallback, 0.015, 0.5, 0.01, -0.88, 0.85, sz, trimBlack, false, false);
      addBox(carFallback, 0.015, 0.55, 0.01, 0.6, 0.85, sz, trimBlack, false, false);
      addBox(carFallback, 0.16, 0.035, 0.02, 0.35, 1.0, sz * 1.005, std({ color: 0x9aa3ad, metalness: 0.9, roughness: 0.25 }), false, false);
      addBox(carFallback, 4.1, 0.08, 0.02, 0, 0.6, sz * 1.004, trimBlack, false, false);
      // Side mirror
      addBox(carFallback, 0.16, 0.12, 0.14, -0.8, 1.2, sz * 1.08, carPaintMat, false);
    }
    // Bumpers
    addBox(carFallback, 0.1, 0.2, 1.7, -2.24, 0.66, 0, trimBlack, false);
    addBox(carFallback, 0.1, 0.2, 1.7, 2.25, 0.68, 0, trimBlack, false);
    // Headlights (front −X) & glowing tail lights (rear +X)
    const headLightMat = std({ color: 0xe9ecef, emissive: 0xcfe0ff, emissiveIntensity: 0.25, roughness: 0.1, metalness: 0.3 });
    const tailLightMat = std({ color: 0xc0202a, emissive: 0xff1e1e, emissiveIntensity: 1.6, roughness: 0.2 });
    addBox(carFallback, 0.06, 0.14, 0.36, -2.25, 0.9, -0.6, headLightMat, false, false);
    addBox(carFallback, 0.06, 0.14, 0.36, -2.25, 0.9, 0.6, headLightMat, false, false);
    addBox(carFallback, 0.06, 0.3, 0.14, 2.21, 1.04, -0.74, tailLightMat, false, false);
    addBox(carFallback, 0.06, 0.3, 0.14, 2.21, 1.04, 0.74, tailLightMat, false, false);
    addBox(carFallback, 0.03, 0.14, 0.42, 2.26, 0.86, 0, std({ color: 0xe8e4d8, roughness: 0.6 }), false, false);
    // Grille
    addBox(carFallback, 0.04, 0.12, 0.9, -2.26, 0.75, 0, trimBlack, false, false);
    // Antenna
    const ant = addCyl(carFallback, 0.008, 0.012, 0.45, 1.45, 1.86, 0, trimBlack, 4, false);
    ant.rotation.z = -0.35;
    // Wheels
    const tireMat = std({ color: 0x141518, roughness: 0.85 });
    const rimMat = std({ color: 0x9aa3ae, roughness: 0.25, metalness: 0.85 });
    const tireGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 20));
    const rimGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.26, 12));
    for (const [wx, wz] of [
      [-1.5, -0.78],
      [-1.5, 0.78],
      [1.5, -0.78],
      [1.5, 0.78],
    ] as [number, number][]) {
      const t = new THREE.Mesh(tireGeo, tireMat);
      t.rotation.x = Math.PI / 2;
      t.position.set(wx, 0.36, wz);
      t.castShadow = true;
      carFallback.add(t);
      const r = new THREE.Mesh(rimGeo, rimMat);
      r.rotation.x = Math.PI / 2;
      r.position.set(wx, 0.36, wz);
      carFallback.add(r);
    }
    if (opts.police) {
      // Police livery: white door panels, roof light bar & push bar
      const liveryMat = std({ color: 0xeef0f2, roughness: 0.35, metalness: 0.2 });
      for (const sz of [-0.912, 0.912]) {
        addBox(carFallback, 1.46, 0.36, 0.012, -0.14, 0.84, sz, liveryMat, false, false);
        addBox(carFallback, 4.15, 0.05, 0.014, 0, 0.62, sz * 1.002, std({ color: 0x2f5fd0, roughness: 0.4 }), false, false);
      }
      addBox(carFallback, 0.34, 0.1, 1.25, 0.55, 1.64, 0, trimBlack, false);
      addBox(carFallback, 0.3, 0.09, 0.56, 0.55, 1.72, -0.31, std({ color: 0xd02020, emissive: 0xff2020, emissiveIntensity: 1.1, roughness: 0.2 }), false, false);
      addBox(carFallback, 0.3, 0.09, 0.56, 0.55, 1.72, 0.31, std({ color: 0x2040d0, emissive: 0x3060ff, emissiveIntensity: 1.3, roughness: 0.2 }), false, false);
      addBox(carFallback, 0.12, 0.34, 1.0, -2.36, 0.72, 0, trimBlack, false);
    }
    extraDynamic.push(carGroup);
    const glbName = opts.police ? 'police_cruiser' : 'hatchback';
    void bobLoader.loadModel(glbName, 'hatchback').then((model) => {
      if (!model) return;
      model.traverse((child) => {
        if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
        if (child.name === 'body_paint') {
          child.material.color.setHex(opts.paint ?? (opts.police ? 0x1a2130 : 0x4b6c9c));
          child.material.roughness = 0.28;
          child.material.metalness = 0.45;
          enhanceRainSlickSurface(child.material, worldUniforms, { strength: 0.75, beading: true });
        } else if (child.name === 'glass') {
          child.material.color.setHex(0x141e2e);
          child.material.roughness = 0.06;
          child.material.metalness = 0.3;
          child.material.transparent = false;
          child.material.opacity = 1;
          child.castShadow = false;
        } else if (child.name === 'headlights') {
          child.material.emissive.setHex(0xcfe0ff);
          child.material.emissiveIntensity = 0.55;
          child.castShadow = false;
        } else if (child.name === 'tail_lights') {
          child.material.emissive.setHex(0xff1e1e);
          child.material.emissiveIntensity = 1.6;
          child.castShadow = false;
        } else if (child.name === 'accent_lamp') {
          child.material.emissive.setHex(opts.police ? 0x3060ff : 0xff1e1e);
          child.material.emissiveIntensity = opts.police ? 1.5 : 1.1;
          child.castShadow = false;
        }
      });
      carFallback.removeFromParent();
      carGroup.add(model);
    });
    return carGroup;
  }
  buildHatchback(root, -4.5, 10.55);
  addAO(-4.5, 10.55, 5.6, 2.9, 0.033, 0.85);

  // ========================================================
  // 6. BLUE HOUSE & PORCH CRAWLSPACE (x: 7.5..15.0, z: -3.5..+5.5)
  // ========================================================
  /** Window with casing, sill & header. face: '+z' | '-x' | '+x'. */
  function addCasedWindow(parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, face: '+z' | '-z' | '-x' | '+x', mat: THREE.Material = warmWindowMat, trim: THREE.Material = trimWhiteMat): void {
    const along = (dx: number, dy: number, dz: number, sw: number, sh: number, sd: number) => {
      if (face === '+z' || face === '-z') {
        const sgn = face === '+z' ? 1 : -1;
        return addBox(parent, sw, sh, sd, x + dx, y + dy, z + dz * sgn, trim, false);
      }
      const sgn = face === '+x' ? 1 : -1;
      return addBox(parent, sd, sh, sw, x + dz * sgn, y + dy, z + dx, trim, false);
    };
    if (face === '+z' || face === '-z') addBox(parent, w, h, 0.04, x, y, z + (face === '+z' ? 0.02 : -0.02), mat, false, false);
    else addBox(parent, 0.04, h, w, x + (face === '+x' ? 0.02 : -0.02), y, z, mat, false, false);
    along(0, h / 2 + 0.1, 0.05, w + 0.42, 0.2, 0.1);
    along(0, -h / 2 - 0.06, 0.08, w + 0.36, 0.08, 0.18);
    along(-w / 2 - 0.08, 0, 0.05, 0.14, h + 0.1, 0.08);
    along(w / 2 + 0.08, 0, 0.05, 0.14, h + 0.1, 0.08);
  }

  const blueHouseGroup = new THREE.Group();
  blueHouseGroup.name = 'BlueHouseShell';
  root.add(blueHouseGroup);
  const bh = <T extends THREE.Material>(mat: T) => fade('blue-house', mat);
  const bhSiding = bh(blueSidingMat);
  const bhTrim = bh(trimWhiteMat);
  const bhWarmWindow = bh(warmWindowMat);

  addBox(blueHouseGroup, 7.5, 5.2, 9.0, 11.25, 2.6, 1.0, bhSiding);
  addBox(blueHouseGroup, 7.62, 0.55, 9.12, 11.25, 0.27, 1.0, bh(foundationMat), false);
  // Corner boards & frieze
  for (const [cx, cz] of [
    [7.52, 5.52],
    [14.98, 5.52],
    [7.52, -3.52],
    [14.98, -3.52],
  ] as [number, number][]) {
    addBox(blueHouseGroup, 0.2, 4.7, 0.2, cx, 2.9, cz, bhTrim);
  }
  addBox(blueHouseGroup, 7.6, 0.22, 0.08, 11.25, 5.08, 5.53, bhTrim, false);
  addBox(blueHouseGroup, 0.08, 0.22, 9.1, 15.03, 5.08, 1.0, bhTrim, false);

  addCasedWindow(blueHouseGroup, 10.0, 2.5, 5.5, 1.15, 1.6, '+z', bhWarmWindow, bhTrim);
  addCasedWindow(blueHouseGroup, 12.7, 2.5, 5.5, 1.15, 1.6, '+z', bhWarmWindow, bhTrim);
  addCasedWindow(blueHouseGroup, 15.0, 3.0, 4.2, 1.0, 1.4, '+x', bhWarmWindow, bhTrim);
  addCasedWindow(blueHouseGroup, 15.0, 3.0, -1.6, 1.0, 1.4, '+x', bhWarmWindow, bhTrim);
  addCasedWindow(blueHouseGroup, 11.25, 6.15, 5.55, 0.75, 0.95, '+z', bhWarmWindow, bhTrim);
  // Porch-side door & windows (west face)
  addCasedWindow(blueHouseGroup, 7.5, 2.0, 1.25, 1.0, 1.4, '-x', bhWarmWindow, bhTrim);
  addCasedWindow(blueHouseGroup, 7.5, 2.0, 4.0, 1.0, 1.4, '-x', bhWarmWindow, bhTrim);
  addBox(blueHouseGroup, 0.06, 2.2, 0.95, 7.47, 1.9, 2.62, bh(navyDoorMat), false);
  addBox(blueHouseGroup, 0.08, 0.9, 0.6, 7.45, 2.35, 2.62, bhWarmWindow, false, false);

  const blueRoofOrigin = new THREE.Vector3(11.25, 5.2, 1.0);
  const blueRoof = createGableRoof(7.6, 9.1, 2.7, bhSiding, bh(shingleMat), bhTrim, blueRoofOrigin);
  blueRoof.position.copy(blueRoofOrigin);
  blueHouseGroup.add(blueRoof);
  addBox(blueHouseGroup, 0.9, 2.6, 0.9, 13.2, 6.7, -0.6, bh(brickMat));
  addBox(blueHouseGroup, 1.06, 0.14, 1.06, 13.2, 8.05, -0.6, bh(copingMat));
  addCyl(blueHouseGroup, 0.12, 0.12, 0.3, 13.0, 8.25, -0.5, bh(std({ color: 0x8c4a32, roughness: 0.8 })), 8);

  // Back steps beside Food B
  addBox(root, 2.2, 0.21, 0.85, 11.3, 0.105, -3.92, deckMat);
  addBox(root, 2.2, 0.21, 0.45, 11.3, 0.315, -3.72, deckMat);
  addWallAO(7.5, 5.56, 15.0, 5.56, 'z', 0.7);

  // Porch Bed B — blanket tucked under the porch (swapped to Bob bed_porch_blanket)
  const bedPorchGroup = new THREE.Group();
  bedPorchGroup.position.set(6.3, 0.03, 2.6);
  root.add(bedPorchGroup);
  extraDynamic.push(bedPorchGroup);
  const bedBFallback = new THREE.Group();
  bedPorchGroup.add(bedBFallback);
  addBox(bedBFallback, 1.2, 0.09, 0.95, 0, 0.045, 0, timberMat, false, true);
  addBox(bedBFallback, 0.98, 0.13, 0.78, 0, 0.12, 0, blanketMat, false, true);
  addBox(bedBFallback, 0.55, 0.1, 0.5, -0.1, 0.18, 0.06, quiltMat, false, true);
  void bobLoader.loadModel('bed_porch_blanket', 'bed_pallet_quilt').then((model) => {
    if (!model) return;
    bedPorchGroup.add(model);
    bedBFallback.removeFromParent();
  });
  const porchGlow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.0, 2.0)), gapGlowMat);
  porchGlow.rotation.x = -Math.PI / 2;
  porchGlow.position.set(6.3, 0.026, 2.6);
  root.add(porchGlow);
  // Dark crawlspace floor under the porch
  addAO(6.25, 2.7, 3.2, 5.6, 0.024, 0.65);

  // Permanent porch steps (three treads with stringers) & posts
  addBox(root, 0.32, 0.24, 1.5, 4.32, 0.12, 2.7, deckMat);
  addBox(root, 0.32, 0.48, 1.5, 4.64, 0.24, 2.7, deckMat);
  addBox(root, 0.3, 0.72, 1.5, 4.95, 0.36, 2.7, deckMat);
  for (const sz of [1.93, 3.47]) {
    const s = addBox(root, 1.05, 0.12, 0.06, 4.62, 0.42, sz, trimWhiteMat, false);
    s.rotation.z = -0.62;
  }
  addBox(root, 0.22, 3.05, 0.22, 5.12, 1.52, 0.32, trimWhiteMat);
  addBox(root, 0.22, 3.05, 0.22, 5.12, 1.52, 5.08, trimWhiteMat);

  // Fadeable porch deck, railings, roof, chair & lantern
  const porchFadeGroup = new THREE.Group();
  root.add(porchFadeGroup);
  const pDeck = fade('porch', deckMat);
  const pTrim = fade('porch', trimWhiteMat);
  const pShingle = fade('porch', shingleMat);
  addBox(porchFadeGroup, 2.55, 0.16, 5.0, 6.25, 0.72, 2.7, pDeck);
  addBox(porchFadeGroup, 0.08, 0.2, 5.0, 5.0, 0.62, 2.7, pTrim, false);
  // Railing top/bottom rails
  for (const [z0, z1] of [
    [0.35, 1.95],
    [3.45, 5.05],
  ] as [number, number][]) {
    addBox(porchFadeGroup, 0.09, 0.07, z1 - z0, 5.12, 1.7, (z0 + z1) / 2, pTrim);
    addBox(porchFadeGroup, 0.07, 0.05, z1 - z0, 5.12, 0.92, (z0 + z1) / 2, pTrim, false);
  }
  addBox(porchFadeGroup, 2.4, 0.07, 0.09, 6.3, 1.7, 5.1, pTrim);
  addBox(porchFadeGroup, 2.4, 0.05, 0.07, 6.3, 0.92, 5.1, pTrim, false);
  // Balusters (instanced)
  {
    const balusterPositions: [number, number][] = [];
    for (let z = 0.5; z < 1.95; z += 0.17) balusterPositions.push([5.12, z]);
    for (let z = 3.55; z < 5.0; z += 0.17) balusterPositions.push([5.12, z]);
    for (let x = 5.3; x < 7.45; x += 0.17) balusterPositions.push([x, 5.1]);
    const bal = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(0.045, 0.78, 0.045)), pTrim, balusterPositions.length);
    balusterPositions.forEach(([bx, bz], i) => {
      _dummyObj.position.set(bx, 1.31, bz);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      bal.setMatrixAt(i, _dummyObj.matrix);
    });
    bal.castShadow = true;
    porchFadeGroup.add(bal);
  }
  // Step handrails
  for (const sz of [1.92, 3.48]) {
    const hr = addBox(porchFadeGroup, 1.2, 0.06, 0.06, 4.55, 1.28, sz, pTrim, false);
    hr.rotation.z = -0.5;
    addBox(porchFadeGroup, 0.07, 0.95, 0.07, 4.1, 0.48, sz, pTrim);
  }
  // Shed porch roof with fascia & beam
  {
    const pr = new THREE.Mesh(
      trackGeo(worldUV(new THREE.BoxGeometry(3.0, 0.14, 5.6), 3.0, 0, 0, 0, true)),
      pShingle
    );
    pr.position.set(6.2, 3.28, 2.7);
    pr.rotation.z = 0.24;
    pr.castShadow = true;
    porchFadeGroup.add(pr);
    addBox(porchFadeGroup, 0.12, 0.26, 5.6, 4.74, 2.98, 2.7, pTrim, false);
    addBox(porchFadeGroup, 0.16, 0.2, 5.0, 5.12, 3.02, 2.7, pTrim, false);
  }
  // Hanging porch lantern
  const porchLanternGroup = new THREE.Group();
  porchLanternGroup.position.set(5.4, 2.6, 2.7);
  porchFadeGroup.add(porchLanternGroup);
  addBox(porchLanternGroup, 0.02, 0.3, 0.02, 0, 0.32, 0, fade('porch', darkMetalMat), false);
  addBox(porchLanternGroup, 0.24, 0.05, 0.24, 0, 0.16, 0, fade('porch', darkMetalMat), false);
  addBox(porchLanternGroup, 0.2, 0.05, 0.2, 0, -0.16, 0, fade('porch', darkMetalMat), false);
  // Rocking chair
  {
    const chair = new THREE.Group();
    chair.position.set(6.7, 0.8, 4.2);
    chair.rotation.y = -Math.PI / 2 - 0.3;
    porchFadeGroup.add(chair);
    const cw = fade('porch', std({ color: 0x5a3e2b, roughness: 0.7 }));
    addBox(chair, 0.55, 0.05, 0.5, 0, 0.42, 0, cw);
    for (let i = 0; i < 5; i++) addBox(chair, 0.06, 0.65, 0.03, -0.22 + i * 0.11, 0.78, -0.24, cw, false);
    addBox(chair, 0.6, 0.06, 0.05, 0, 1.12, -0.24, cw, false);
    for (const sx of [-0.27, 0.27]) {
      addBox(chair, 0.04, 0.42, 0.04, sx, 0.21, 0.2, cw, false);
      addBox(chair, 0.04, 0.42, 0.04, sx, 0.21, -0.2, cw, false);
      addBox(chair, 0.05, 0.04, 0.5, sx, 0.62, 0.02, cw, false);
      const rocker = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.6, 0.025, 4, 16, 1.2)), cw);
      rocker.rotation.set(0, Math.PI / 2, Math.PI + 0.97);
      rocker.position.set(sx, 0.6, 0.0);
      chair.add(rocker);
    }
  }
  // Hydrangea pot at the top of the porch steps
  {
    const pot = addCyl(porchFadeGroup, 0.22, 0.17, 0.32, 5.55, 0.96, 1.4, fade('porch', terracottaMat), 12);
    pot.castShadow = true;
    addHydrangeaCluster(porchFadeGroup, 5.55, 1.2, 1.38, 3, 0.3, fade('porch', hydrangeaMat));
  }
  // Ground hydrangeas flanking the steps
  addHydrangeaCluster(root, 4.05, 0.25, 1.35, 3, 0.5, hydrangeaPinkMat);

  // ========================================================
  // 7. WHITE PICKET FENCE (instanced pointed pickets, posts & rails)
  // ========================================================
  const picketSpecs: { x: number; z: number; rot: number; h: number }[] = [];
  const railSpecs: { x: number; z: number; rot: number; len: number; y: number }[] = [];
  const postSpecs: { x: number; z: number; h: number }[] = [];
  function buildPicketSegment(x1: number, z1: number, x2: number, z2: number, height: number): void {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const rot = Math.atan2(dx, dz);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    railSpecs.push({ x: cx, z: cz, rot, len, y: height * 0.28 });
    railSpecs.push({ x: cx, z: cz, rot, len, y: height * 0.74 });
    const count = Math.max(2, Math.round(len / 0.165));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      picketSpecs.push({ x: x1 + dx * t, z: z1 + dz * t, rot, h: height });
    }
    const posts = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      postSpecs.push({ x: x1 + dx * t, z: z1 + dz * t, h: height + 0.1 });
    }
  }
  buildPicketSegment(2.8, -3.4, 2.8, -0.2, 1.15);
  buildPicketSegment(2.8, -0.2, 2.8, 1.6, 0.72);
  buildPicketSegment(2.8, 1.6, 2.8, 4.8, 1.15);
  buildPicketSegment(2.8, 6.0, 2.8, 8.4, 1.15);
  buildPicketSegment(2.8, 8.4, 5.2, 8.4, 1.15);
  buildPicketSegment(6.8, 8.4, 14.8, 8.4, 1.15);
  buildPicketSegment(6.6, -9.45, 14.8, -9.45, 1.15);
  buildPicketSegment(17.5, -9.45, 20.5, -9.45, 1.15);
  // Berry shrubs (clustered blobs + instanced red berries)
  const shrubBlobGeo = trackGeo(new THREE.IcosahedronGeometry(0.42, 1));
  const shrubPositions: [number, number, number][] = [
    [3.5, 7.7, 1.0],
    [8.2, 7.7, 1.1],
    [10.6, 7.8, 0.9],
    [13.8, 7.5, 1.2],
    [3.4, 5.6, 0.85],
    [3.6, -2.4, 1.0],
    [14.4, -7.8, 1.1],
    [8.0, -8.6, 0.9],
    [-13.4, 8.9, 0.6],
  ];
  const berrySpecs: [number, number, number][] = [];
  function addShrub(bx: number, bz: number, s: number): void {
    shrubPlacements.push({ x: bx, z: bz, s });
    for (let k = 0; k < 4; k++) {
      const blob = new THREE.Mesh(shrubBlobGeo, k % 2 === 0 ? bushMat : bushDarkMat);
      const a = k * 1.9 + bx;
      blob.position.set(bx + Math.cos(a) * 0.3 * s, 0.34 * s + (k === 3 ? 0.25 * s : 0), bz + Math.sin(a) * 0.22 * s);
      blob.scale.set(s * (0.9 + (k % 2) * 0.2), s * 0.85, s);
      blob.castShadow = true;
      blob.receiveShadow = true;
      shrubFallbackGroup.add(blob);
    }
    for (let b = 0; b < 9; b++) {
      const a = b * 2.4 + bx;
      berrySpecs.push([bx + Math.cos(a) * 0.45 * s, (0.35 + (b % 3) * 0.18) * s, bz + Math.abs(Math.sin(a)) * 0.38 * s + 0.12]);
    }
  }
  for (const [bx, bz, sc] of shrubPositions) addShrub(bx, bz, sc);
  // ========================================================
  // 8. SECOND HOUSE & COVERED SIDE PASSAGE (x: 15.0..21.0)
  // ========================================================
  const secondHouseGroup = new THREE.Group();
  secondHouseGroup.name = 'SecondHouseShell';
  root.add(secondHouseGroup);
  const sh = <T extends THREE.Material>(mat: T) => fade('second-house', mat);
  const shSiding = sh(creamSidingMat);
  const shTrim = sh(trimWhiteMat);
  const shWarmWindow = sh(warmWindowMat);
  addBox(secondHouseGroup, 3.6, 4.8, 9.0, 19.3, 2.4, 2.0, shSiding);
  addBox(secondHouseGroup, 3.7, 0.5, 9.1, 19.3, 0.25, 2.0, sh(foundationMat), false);
  addBox(secondHouseGroup, 0.18, 4.3, 0.18, 17.52, 2.65, 6.52, shTrim);
  addBox(secondHouseGroup, 0.18, 4.3, 0.18, 21.08, 2.65, 6.52, shTrim);
  addCasedWindow(secondHouseGroup, 19.3, 2.4, 6.5, 1.1, 1.5, '+z', shWarmWindow, shTrim);
  addCasedWindow(secondHouseGroup, 21.1, 2.4, 3.6, 1.0, 1.4, '+x', shWarmWindow, shTrim);
  addCasedWindow(secondHouseGroup, 19.3, 5.65, 6.55, 0.6, 0.7, '+z', shWarmWindow, shTrim);
  const secondRoofOrigin = new THREE.Vector3(19.3, 4.8, 2.0);
  const secondRoof = createGableRoof(3.8, 9.1, 1.9, shSiding, sh(shingleMat), shTrim, secondRoofOrigin);
  secondRoof.position.copy(secondRoofOrigin);
  secondHouseGroup.add(secondRoof);
  addWallAO(17.5, 6.56, 21.0, 6.56, 'z', 0.6);

  // Lean-to passage roof between the houses
  const passageFadeGroup = new THREE.Group();
  passageFadeGroup.name = 'SidePassageRoof';
  root.add(passageFadeGroup);
  {
    const spTimber = fade('side-passage', timberMat);
    const passageRoof = new THREE.Mesh(
      trackGeo(worldUV(new THREE.BoxGeometry(2.8, 0.12, 9.8), 2.4, 0, 0, 0, true)),
      fade('side-passage', corrugatedMat)
    );
    passageRoof.position.set(16.25, 2.85, 1.4);
    passageRoof.rotation.z = -0.1;
    passageRoof.castShadow = true;
    passageRoof.receiveShadow = true;
    passageFadeGroup.add(passageRoof);
    addBox(root, 0.14, 2.8, 0.14, 17.35, 1.4, 6.15, timberMat);
    addBox(passageFadeGroup, 2.6, 0.16, 0.14, 16.25, 2.72, 6.2, spTimber, false);
  }
  const passageBulbMat = std({ color: 0xffe0a0, emissive: 0xffb860, emissiveIntensity: 3.5 });
  addCyl(root, 0.08, 0.08, 0.14, 16.25, 2.6, 5.9, passageBulbMat, 8, false);

  // ========================================================
  // 9. FOOD B — ceramic bowl by the Blue House back steps (swapped to Bob food_bowl_kibble)
  // ========================================================
  {
    const foodBGroup = new THREE.Group();
    foodBGroup.position.set(11.3, 0.02, -5.2);
    const foodBFallback = new THREE.Group();
    foodBGroup.add(foodBFallback);
    const bowl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.17, 0.12, 18)),
      std({ color: 0x3f7fae, roughness: 0.22, metalness: 0.1 })
    );
    bowl.position.y = 0.06;
    bowl.castShadow = true;
    foodBFallback.add(bowl);
    const kibble = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 14)),
      std({ color: 0x9b5f32, emissive: 0x5c3012, emissiveIntensity: 0.35, roughness: 0.85 })
    );
    kibble.position.y = 0.11;
    foodBFallback.add(kibble);
    void bobLoader.loadModel('food_bowl_kibble', 'food_bowl').then((model) => {
      if (!model) return;
      foodBGroup.add(model);
      foodBFallback.removeFromParent();
    });
    root.add(foodBGroup);
    foodMeshes.set('food-yard-bowl', foodBGroup);
  }

  // Day 2 Neighbour's fish bowl on the south sidewalk edge (10.4, 19.8, swapped to Bob food_bowl_fish)
  {
    const foodNGroup = new THREE.Group();
    foodNGroup.position.set(10.4, 0.02, 19.8);
    const foodNFallback = new THREE.Group();
    foodNGroup.add(foodNFallback);
    const bowl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.24, 0.17, 0.12, 18)),
      std({ color: 0xb85a3a, roughness: 0.28, metalness: 0.08 })
    );
    bowl.position.y = 0.06;
    bowl.castShadow = true;
    foodNFallback.add(bowl);
    const fishBits = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 14)),
      std({ color: 0xd9a066, emissive: 0x6b3a18, emissiveIntensity: 0.4, roughness: 0.75 })
    );
    fishBits.position.y = 0.11;
    foodNFallback.add(fishBits);
    void bobLoader.loadModel('food_bowl_fish', 'food_bowl').then((model) => {
      if (!model) return;
      foodNGroup.add(model);
      foodNFallback.removeFromParent();
    });
    foodNGroup.visible = false;
    root.add(foodNGroup);
    foodMeshes.set('food-neighbour-bowl', foodNGroup);
  }

  // Day 2 Gazebo Picnic Tin beneath the dry Park Gazebo (-3.0, 39.0, swapped to Bob food_tin)
  {
    const foodPGroup = new THREE.Group();
    foodPGroup.position.set(-3.0, 0.12, 39.0);
    const foodPFallback = new THREE.Group();
    foodPGroup.add(foodPFallback);
    const tin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.42, 0.16, 0.3)),
      std({ color: 0xb94a3e, roughness: 0.35, metalness: 0.4 })
    );
    tin.position.y = 0.08;
    tin.castShadow = true;
    foodPFallback.add(tin);
    const lid = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.44, 0.04, 0.32)),
      std({ color: 0xe6dcc2, roughness: 0.45, metalness: 0.25 })
    );
    lid.position.set(0.05, 0.16, 0);
    lid.rotation.y = 0.18;
    foodPFallback.add(lid);
    const treat = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 12)),
      std({ color: 0xd9a066, emissive: 0x6b3a18, emissiveIntensity: 0.4, roughness: 0.75 })
    );
    treat.position.y = 0.165;
    foodPFallback.add(treat);
    void bobLoader.loadModel('food_tin', 'food_tin').then((model) => {
      if (!model) return;
      foodPGroup.add(model);
      foodPFallback.removeFromParent();
    });
    foodPGroup.visible = false;
    root.add(foodPGroup);
    foodMeshes.set('food-park-picnic', foodPGroup);
  }
  const foodDefById = new Map<string, FoodSourceDef>(world.foods.map((f) => [f.id, f]));

  // ========================================================
  // 10. SWITCHED WARM LAMPS (gameplay schedule) + fixtures, pools & reflections
  // ========================================================
  const streakGeo = trackGeo((() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  })());
  const poolGeo = trackGeo((() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  })());
  const haloGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

  interface Reflection {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    base: number;
    lampId: string | null;
    lamp: LampEntry | null;
  }
  const reflections: Reflection[] = [];
  /**
   * Places a wet-ground reflection streak for a light at (x, h, z).
   * For this fixed iso camera the mirrored image lands at (x + h, z + h).
   */
  function addReflection(x: number, h: number, z: number, color: number, width: number, base: number, lampId: string | null = null, length = 1.9): void {
    const mat = additive(color, tex.streakTex, 0);
    const m = new THREE.Mesh(streakGeo, mat);
    m.position.set(x + h * 0.92, 0.034, z + h * 0.92);
    m.scale.set(width, 1, length + h * 0.5);
    m.rotation.y = Math.PI / 4;
    m.renderOrder = 3;
    root.add(m);
    reflections.push({ mesh: m, mat, base, lampId, lamp: null });
  }

  interface LampEntry {
    def: WorldDef['lamps'][number];
    /** Real light only for lamps with castsLight !== false (see LampZone) */
    light: THREE.PointLight | null;
    /** Eased brightness that drives the light, decals and synced reflections */
    level: number;
    poolMat: THREE.MeshBasicMaterial;
    haloMat: THREE.MeshBasicMaterial;
    halo: THREE.Mesh;
    bulbMat: THREE.MeshStandardMaterial;
    washMats: THREE.MeshBasicMaterial[];
  }
  const lampEntries: LampEntry[] = [];

  for (const lamp of world.lamps) {
    const castsLight = lamp.castsLight !== false;
    const pt = castsLight ? new THREE.PointLight(lamp.color, 0, lamp.radius * 1.8, 2) : null;
    if (pt) {
      pt.position.set(lamp.x, lamp.y - 0.15, lamp.z);
      root.add(pt);
    }

    const poolMat = additive(lamp.color, tex.glowTex, 0);
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.scale.set(lamp.radius * 1.5, 1, lamp.radius * 1.5);
    pool.position.set(lamp.x + 0.2, 0.03, lamp.z + 0.2);
    pool.renderOrder = 2;
    root.add(pool);

    const haloMat = additive(lamp.color, tex.glowTex, 0);
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(lamp.x, lamp.y - 0.1, lamp.z);
    halo.scale.setScalar(1.3);
    halo.renderOrder = 4;
    root.add(halo);

    const bulbMat = std({ color: 0xffe6b0, emissive: lamp.color, emissiveIntensity: 0, roughness: 0.2 });
    const washMats: THREE.MeshBasicMaterial[] = [];

    if (lamp.id === 'lamp-store-service') {
      // Gooseneck barn lamp on the alley wall above the service door
      const lampFallback = new THREE.Group();
      root.add(lampFallback);
      extraDynamic.push(lampFallback);
      const arm = new THREE.Mesh(
        trackGeo(
          new THREE.TubeGeometry(
            new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(-2.96, 3.62, 3.4),
              new THREE.Vector3(-2.4, 3.75, 3.4),
              new THREE.Vector3(-2.38, 3.32, 3.4)
            ),
            10,
            0.03,
            6
          )
        ),
        enamelGreenMat
      );
      arm.castShadow = true;
      lampFallback.add(arm);
      addBox(lampFallback, 0.06, 0.24, 0.18, -2.96, 3.62, 3.4, enamelGreenMat, false);
      const shade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.3, 0.24, 18, 1, true)), trackMat(new THREE.MeshStandardMaterial({ color: 0x1f3a32, roughness: 0.3, metalness: 0.4, side: THREE.DoubleSide })));
      shade.position.set(-2.38, 3.2, 3.4);
      shade.castShadow = true;
      lampFallback.add(shade);
      const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.1, 10, 8)), bulbMat);
      bulb.position.set(-2.38, 3.1, 3.4);
      lampFallback.add(bulb);
      void bobLoader.loadModel('lamp_gooseneck', 'lamp_gooseneck').then((model) => {
        if (!model) return;
        model.traverse((child) => {
          if (child instanceof THREE.Mesh && child.name === 'bulb') {
            child.material = bulbMat;
            child.castShadow = false;
            child.receiveShadow = false;
          }
        });
        model.position.set(-2.96, 3.56, 3.4);
        root.add(model);
        lampFallback.removeFromParent();
      });
      pt?.position.set(-2.45, 2.85, 3.4);
      halo.position.set(-2.38, 3.05, 3.4);
      // Warm light wash on the brick around/above the door
      for (const [wy, wz, ww, wh] of [
        [2.6, 3.4, 3.8, 4.4],
        [1.0, 1.7, 2.0, 2.4],
      ] as [number, number, number, number][]) {
        const wm = additive(lamp.color, tex.glowTex, 0);
        const wash = new THREE.Mesh(haloGeo, wm);
        wash.rotation.y = Math.PI / 2;
        wash.position.set(-2.955, wy, wz);
        wash.scale.set(ww, wh, 1);
        wash.renderOrder = 3;
        stockFadeGroup.add(wash);
        washMats.push(wm);
      }
      addReflection(-2.38, 3.1, 3.4, lamp.color, 0.8, 0.85, lamp.id, 2.2);
    } else if (lamp.id === 'lamp-store-front') {
      // Small pendant lights under the awning
      for (const px of [-10.8, -8.0, -5.2]) {
        addCyl(root, 0.012, 0.012, 0.3, px, 2.55, 8.15, darkMetalMat, 4, false);
        const sh = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.14, 0.12, 12, 1, true)), enamelGreenMat);
        sh.position.set(px, 2.36, 8.15);
        root.add(sh);
        const b = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 8, 6)), bulbMat);
        b.position.set(px, 2.3, 8.15);
        root.add(b);
      }
      halo.scale.setScalar(0.01);
      // Light the pavement under the awning rather than the canvas itself
      pt?.position.set(lamp.x, 1.3, lamp.z + 0.5);
    } else if (lamp.id === 'lamp-loading-bay') {
      // Caged work bulb hanging from the loading-bay rafters
      const bayFallback = new THREE.Group();
      root.add(bayFallback);
      extraDynamic.push(bayFallback);
      addCyl(bayFallback, 0.01, 0.01, 0.35, lamp.x, lamp.y + 0.15, lamp.z, darkMetalMat, 4, false);
      const cage = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 6, 4)), trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2f36, wireframe: true })));
      cage.position.set(lamp.x, lamp.y - 0.08, lamp.z);
      bayFallback.add(cage);
      const b = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 8, 6)), bulbMat);
      b.position.set(lamp.x, lamp.y - 0.08, lamp.z);
      bayFallback.add(b);
      void bobLoader.loadModel('lamp_cage_bulkhead', 'lamp_cage_bulkhead').then((model) => {
        if (!model) return;
        model.traverse((child) => {
          if (child instanceof THREE.Mesh && child.name === 'bulb') {
            child.material = bulbMat;
            child.castShadow = false;
            child.receiveShadow = false;
          }
        });
        model.position.set(lamp.x, lamp.y - 0.08, lamp.z);
        root.add(model);
        bayFallback.removeFromParent();
      });
      addReflection(lamp.x, lamp.y - 0.1, lamp.z, lamp.color, 0.6, 0.7, lamp.id, 1.6);
    } else if (lamp.id === 'lamp-blue-porch') {
      const glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.17, 0.28, 0.17)), bulbMat);
      porchLanternGroup.add(glass);
      halo.position.set(lamp.x, lamp.y, lamp.z);
    } else if (castsLight) {
      const b = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.1, 8, 6)), bulbMat);
      b.position.set(lamp.x, lamp.y, lamp.z);
      root.add(b);
    }
    // Decal-only lamps get their fixtures from the Harbour Street builders (kit.lampBulbMat)

    lampEntries.push({ def: lamp, light: pt, level: 0, poolMat, haloMat, halo, bulbMat, washMats });
  }

  for (const r of reflections) r.lamp = lampEntries.find((l) => l.def.id === r.lampId) ?? null;

  // Always-lit practicals: shop-window spill & house windows (decorative, not gameplay lamps)
  const shopSpill = new THREE.PointLight(0xffb565, 3.0, 5.5, 2);
  // keep the spill below the awning so it lights the pavement, not the canvas
  shopSpill.position.set(-8.4, 0.9, 9.4);
  root.add(shopSpill);
  const houseSpill = new THREE.PointLight(0xffb060, 3.0, 5.5, 2);
  houseSpill.position.set(11.3, 2.2, 6.4);
  root.add(houseSpill);

  // Window-light pools & wet reflections
  for (const [wx, ww] of storeWindows) {
    const spill = new THREE.Mesh(poolGeo, additive(0xffa955, tex.glowTex, 0.28));
    spill.scale.set(ww * 1.4, 1, 2.6);
    spill.position.set(wx, 0.035, 8.6);
    spill.renderOrder = 2;
    root.add(spill);
    addReflection(wx - 0.9, 1.7, 7.65, 0xffb060, 0.9, 0.65, null, 1.4);
    addReflection(wx + 0.9, 1.7, 7.65, 0xffb060, 0.9, 0.65, null, 1.4);
  }
  addReflection(-8.4, 1.4, 7.65, 0xffb060, 0.5, 0.5, null, 1.2);
  addReflection(-8.55, 2.6, -9.95, 0xffb460, 0.8, 0.35, null, 1.4);
  addReflection(-6.45, 2.6, -9.95, 0xffb460, 0.8, 0.35, null, 1.4);
  addReflection(2.21 - 4.5, 1.04, 10.55 - 0.74, 0xff3030, 0.25, 0.4, null, 0.9);
  addReflection(2.21 - 4.5, 1.04, 10.55 + 0.74, 0xff3030, 0.25, 0.4, null, 0.9);

  /** True when the cat's body would be hidden behind any of the boxes from the iso camera. */
  function isCatOccluded(st: SimulationState, boxes: OccluderBox[]): boolean {
    const c = st.cat;
    for (const b of boxes) {
      if (isOccludedByBox(c.x, c.y + 0.2, c.z, b, 0.55)) return true;
    }
    return false;
  }

  // ========================================================
  // 10b. HARBOUR STREET — police station, firehall, hospital & the row across
  // the street. Built by district modules through a kit of the helpers above.
  // ========================================================
  const garageBoxes: OccluderBox[] = [
    { minX: -11.5, maxX: -3.5, minY: 0, maxY: 5.4, minZ: -16.0, maxZ: -10.0 },
  ];
  const insideGarage = (st: SimulationState) => st.cat.insideBuildings.includes('garage');
  registerFade({
    key: 'garage',
    group: garageFadeGroup,
    minAlpha: 0.12,
    targetAlpha: (st) => (insideGarage(st) ? 0.12 : isCatOccluded(st, garageBoxes) ? OCCLUDER_MIN_ALPHA : 1.0),
    hideWhenFaded: true,
    hideIf: insideGarage,
    isActive: (st) => insideGarage(st) || isCatOccluded(st, garageBoxes),
  });
  registerFade({
    key: 'garage-far',
    group: garageFarGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => !insideGarage(st) && isCatOccluded(st, garageBoxes),
  });

  const storeMainBoxes: OccluderBox[] = [
    { minX: -13.5, maxX: -3.0, minY: 0, maxY: 5.6, minZ: 4.4, maxZ: 7.6 },
    { minX: -13.5, maxX: -10.2, minY: 0, maxY: 5.0, minZ: -3.2, maxZ: 4.4 },
    { minX: -13.3, maxX: -3.1, minY: 2.3, maxY: 3.3, minZ: 7.5, maxZ: 9.3 },
  ];
  registerFade({
    key: 'store-main',
    group: storeMainGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => isCatOccluded(st, storeMainBoxes),
  });

  const stockBoxes: OccluderBox[] = [
    { minX: -10.2, maxX: -3.0, minY: 0, maxY: 5.2, minZ: -3.2, maxZ: 4.4 },
  ];
  const insideStock = (st: SimulationState) => st.cat.insideBuildings.includes('stockroom');
  const stockFade = registerFade({
    key: 'stock',
    group: stockFadeGroup,
    minAlpha: 0.12,
    targetAlpha: (st) => (insideStock(st) ? 0.12 : isCatOccluded(st, stockBoxes) ? OCCLUDER_MIN_ALPHA : 1.0),
    hideWhenFaded: true,
    hideIf: insideStock,
    isActive: (st) => insideStock(st) || isCatOccluded(st, stockBoxes),
  });
  registerFade({
    key: 'stock-far',
    group: stockFarGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => !insideStock(st) && isCatOccluded(st, stockBoxes),
  });
  registerFade({
    key: 'loading-awning',
    group: loadingAwningGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => isCatOccluded(st, [{ minX: -3.0, maxX: 0.3, minY: 2.5, maxY: 3.3, minZ: -3.6, maxZ: 0.5 }]),
  });

  const blueHouseBoxes: OccluderBox[] = [
    { minX: 7.5, maxX: 15.0, minY: 0, maxY: 8.3, minZ: -3.5, maxZ: 5.5 },
  ];
  registerFade({
    key: 'blue-house',
    group: blueHouseGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => isCatOccluded(st, blueHouseBoxes),
  });
  const porchBoxes: OccluderBox[] = [
    { minX: 4.8, maxX: 7.5, minY: 0.6, maxY: 3.5, minZ: 0.2, maxZ: 5.2 },
  ];
  registerFade({
    key: 'porch',
    group: porchFadeGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => st.cat.insideBuildings.includes('porch') || isCatOccluded(st, porchBoxes),
  });
  registerFade({
    key: 'second-house',
    group: secondHouseGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => isCatOccluded(st, [{ minX: 17.5, maxX: 21.0, minY: 0, maxY: 6.8, minZ: -2.5, maxZ: 6.5 }]),
  });
  registerFade({
    key: 'side-passage',
    group: passageFadeGroup,
    minAlpha: OCCLUDER_MIN_ALPHA,
    hideWhenFaded: false,
    isActive: (st) => isCatOccluded(st, [{ minX: 15.0, maxX: 17.5, minY: 2.5, maxY: 3.1, minZ: -3.5, maxZ: 6.3 }]),
  });

  const updateHooks: ((state: SimulationState, time: number, dt: number) => void)[] = [];

  function makeSignTexture(text: string, o: SignOptions): THREE.CanvasTexture {
    const W = o.width ?? 512;
    const H = o.height ?? 128;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = o.bg;
    ctx.fillRect(0, 0, W, H);
    if (o.border) {
      ctx.strokeStyle = o.border;
      ctx.lineWidth = Math.max(4, H * 0.06);
      ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, W - ctx.lineWidth * 2, H - ctx.lineWidth * 2);
    }
    ctx.fillStyle = o.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = Math.floor(H * 0.62);
    const family = o.font ?? 'Georgia, "Times New Roman", serif';
    ctx.font = `bold ${size}px ${family}`;
    while (ctx.measureText(text).width > W * 0.88 && size > 10) {
      size -= 2;
      ctx.font = `bold ${size}px ${family}`;
    }
    ctx.fillText(text, W / 2, H / 2 + size * 0.04);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    localTextures.push(t);
    return t;
  }

  const kit: TownKit = {
    root,
    tex,
    mats: {
      brick: brickMat,
      blueSiding: blueSidingMat,
      creamSiding: creamSidingMat,
      shingle: shingleMat,
      roofTar: roofTarMat,
      corrugated: corrugatedMat,
      deck: deckMat,
      trimWhite: trimWhiteMat,
      picket: picketMat,
      timber: timberMat,
      darkTimber: darkTimberMat,
      darkMetal: darkMetalMat,
      enamelGreen: enamelGreenMat,
      stone: stoneMat,
      coping: copingMat,
      foundation: foundationMat,
      crate: crateMat,
      bulkhead: bulkheadMat,
      door: doorMat,
      navyDoor: navyDoorMat,
      soil: soilMat,
      bush: bushMat,
      bushDark: bushDarkMat,
      hydrangea: hydrangeaMat,
      hydrangeaPink: hydrangeaPinkMat,
      terracotta: terracottaMat,
      shopWindow: shopWindowMat,
      warmWindow: warmWindowMat,
      darkGlass: darkGlassMat,
      asphalt: asphaltMat,
      sidewalk: sidewalkMat,
      curb: curbMat,
      gutter: gutterMat,
      grass: grassMat,
      gravel: gravelMat,
      grate: grateMat,
      hvac: hvacMat,
      awning: awningMat,
      stepStone: stepStoneMat,
    },
    trackGeo,
    trackMat,
    trackInstanced,
    std,
    additive,
    worldUV,
    addBox,
    addCyl,
    addPlane,
    addAO,
    addWallAO: (x1, z, x2, width = 0.9) => addWallAO(x1, z, x2, z, 'z', width),
    addCasedWindow,
    createGableRoof,
    addHydrangeaCluster,
    addSpruce,
    addBarrel,
    buildPicketSegment,
    addShrub,
    addPuddle: (x, z, rx, rz, rot, y = 0.022) => {
      const puddle = new THREE.Mesh(puddleShapeGeo, puddleMat);
      puddle.scale.set(rx, 1, rz);
      puddle.rotation.y = rot;
      puddle.position.set(x, y, z);
      puddle.renderOrder = 2;
      puddle.receiveShadow = true;
      root.add(puddle);
    },
    addGrate,
    addReflection: (x, h, z, color, width, base, lampId = null, length = 1.9) => {
      addReflection(x, h, z, color, width, base, lampId, length);
      const r = reflections[reflections.length - 1];
      r.lamp = lampId ? (lampEntries.find((l) => l.def.id === lampId) ?? null) : null;
    },
    buildHatchback,
    fade,
    registerFade: (r) => {
      registerFade(r);
    },
    registerInterior: (r) => {
      const inside = (st: SimulationState) => st.cat.insideBuildings.includes(r.buildingId);
      registerFade({
        key: r.nearKey,
        group: r.near,
        minAlpha: 0.12,
        targetAlpha: (st) => (inside(st) ? 0.12 : isCatOccluded(st, r.occluders) ? OCCLUDER_MIN_ALPHA : 1.0),
        hideWhenFaded: true,
        hideIf: inside,
        isActive: (st) => inside(st) || isCatOccluded(st, r.occluders),
      });
      registerFade({
        key: r.farKey,
        group: r.far,
        minAlpha: OCCLUDER_MIN_ALPHA,
        hideWhenFaded: false,
        isActive: (st) => !inside(st) && isCatOccluded(st, r.occluders),
      });
      r.contents.visible = false;
      interiorEntries.push({ buildingId: r.buildingId, contents: r.contents, level: 0 });
      rainShields.push({ ...r.inner, top: r.roofY });
    },
    registerOccluderFade: (key, group, boxes) => {
      registerFade({
        key,
        group,
        minAlpha: OCCLUDER_MIN_ALPHA,
        hideWhenFaded: false,
        isActive: (st) => isCatOccluded(st, boxes),
      });
    },
    lampBulbMat: (lampId) => {
      const e = lampEntries.find((l) => l.def.id === lampId);
      if (!e) throw new Error(`Unknown lamp ${lampId}`);
      return e.bulbMat;
    },
    markDynamic: (obj) => {
      extraDynamic.push(obj);
    },
    onUpdate: (fn) => {
      updateHooks.push(fn);
    },
    makeSignTexture,
    trackTexture: (t) => {
      localTextures.push(t);
    },
    loadBobModel: bobLoader.loadModel,
    detailGroup,
  };

  buildStreetscape(kit);
  buildCivicWest(kit);
  buildCivicEast(kit);
  buildSouthRow(kit);
  buildWharf(kit);
  buildSouthCommons(kit, worldUniforms);

  // Instanced picket fences & shrub berries (built after Harbour Street adds its runs)
  {
    const ps = new THREE.Shape();
    ps.moveTo(-0.045, 0);
    ps.lineTo(0.045, 0);
    ps.lineTo(0.045, 0.94);
    ps.lineTo(0, 1.0);
    ps.lineTo(-0.045, 0.94);
    ps.closePath();
    const pg = new THREE.ExtrudeGeometry(ps, { depth: 0.024, bevelEnabled: false });
    pg.translate(0, 0, -0.012);
    pg.rotateY(Math.PI / 2);
    const pickets = trackInstanced(new THREE.InstancedMesh(trackGeo(pg), picketMat, picketSpecs.length));
    const base = new THREE.Color(0xdcd7cb);
    picketSpecs.forEach((p, i) => {
      _dummyObj.position.set(p.x, 0, p.z);
      _dummyObj.rotation.set(0, p.rot + Math.sin(i * 12.9) * 0.03, Math.sin(i * 7.3) * 0.025);
      _dummyObj.scale.set(1, p.h * (0.98 + Math.sin(i * 3.1) * 0.02), 1);
      _dummyObj.updateMatrix();
      pickets.setMatrixAt(i, _dummyObj.matrix);
      _tmpColor.copy(base).multiplyScalar(0.86 + ((Math.sin(i * 5.7) + 1) / 2) * 0.16);
      pickets.setColorAt(i, _tmpColor);
    });
    pickets.castShadow = true;
    pickets.receiveShadow = true;
    root.add(pickets);

    const railGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.07, 1));
    const rails = trackInstanced(new THREE.InstancedMesh(railGeo, picketMat, railSpecs.length));
    railSpecs.forEach((r, i) => {
      _dummyObj.position.set(r.x, r.y, r.z);
      _dummyObj.rotation.set(0, r.rot, 0);
      _dummyObj.scale.set(1, 1, r.len);
      _dummyObj.updateMatrix();
      rails.setMatrixAt(i, _dummyObj.matrix);
      rails.setColorAt(i, base);
    });
    rails.castShadow = true;
    root.add(rails);

    const postGeo = trackGeo(new THREE.BoxGeometry(0.1, 1, 0.1));
    const posts = trackInstanced(new THREE.InstancedMesh(postGeo, picketMat, postSpecs.length));
    const capGeo = trackGeo(new THREE.ConeGeometry(0.1, 0.1, 4));
    const caps = trackInstanced(new THREE.InstancedMesh(capGeo, picketMat, postSpecs.length));
    postSpecs.forEach((p, i) => {
      _dummyObj.position.set(p.x, p.h / 2, p.z);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.scale.set(1, p.h, 1);
      _dummyObj.updateMatrix();
      posts.setMatrixAt(i, _dummyObj.matrix);
      posts.setColorAt(i, base);
      _dummyObj.position.set(p.x, p.h + 0.05, p.z);
      _dummyObj.rotation.set(0, Math.PI / 4, 0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      caps.setMatrixAt(i, _dummyObj.matrix);
      caps.setColorAt(i, base);
    });
    posts.castShadow = true;
    root.add(posts);
    root.add(caps);
  }

  {
    const berriesFallback = trackInstanced(new THREE.InstancedMesh(trackGeo(new THREE.SphereGeometry(0.05, 6, 5)), berryMat, berrySpecs.length));
    berrySpecs.forEach(([x, y, z], i) => {
      _dummyObj.position.set(x, y, z);
      _dummyObj.rotation.set(0, 0, 0);
      _dummyObj.scale.set(1, 1, 1);
      _dummyObj.updateMatrix();
      berriesFallback.setMatrixAt(i, _dummyObj.matrix);
    });
    root.add(berriesFallback);

    // Progressive Bob GLB swap: variant-grouped instanced barrels (closed / rain / rope)
    if (barrelPlacements.length > 0) {
      const buckets: Record<'barrel' | 'barrel_rain' | 'barrel_rope', typeof barrelPlacements> = {
        barrel: [],
        barrel_rain: [],
        barrel_rope: [],
      };
      for (const b of barrelPlacements) {
        if (Math.abs(b.x - 2.2) < 0.05 && Math.abs(b.z + 18.9) < 0.05) buckets.barrel_rope.push(b);
        else if (b.z > 20 || b.x < -30) buckets.barrel_rain.push(b);
        else buckets.barrel.push(b);
      }
      const jobs = (Object.entries(buckets) as ['barrel' | 'barrel_rain' | 'barrel_rope', typeof barrelPlacements][])
        .filter(([, list]) => list.length > 0)
        .map(async ([variant, list]) => {
          const model = await bobLoader.loadModel(variant, 'barrel');
          if (!model) return false;
          for (const p of extractBobParts(model)) {
            if (p.name === 'hoops') {
              p.material.color.setHex(0x23282f);
              p.material.roughness = 0.45;
              p.material.metalness = 0.72;
            }
            const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, list.length));
            im.name = `Bob${variant}:${p.name}`;
            im.castShadow = p.name !== 'bung' && p.name !== 'lid_accent';
            im.receiveShadow = true;
            list.forEach((b, i) => {
              _dummyObj.position.set(b.x, b.y, b.z);
              _dummyObj.rotation.set(0, (i * 1.37 + b.x) % (Math.PI * 2), 0);
              _dummyObj.scale.set(1, 1, 1);
              _dummyObj.updateMatrix();
              im.setMatrixAt(i, _dummyObj.matrix);
            });
            im.instanceMatrix.needsUpdate = true;
            im.computeBoundingSphere();
            root.add(im);
          }
          return true;
        });
      void Promise.all(jobs).then((results) => {
        if (results.every(Boolean)) barrelFallbackGroup.removeFromParent();
      });
    }

    // Optional Layer 1 yard dressing: weathered wheelbarrow tucked beside Old Garage
    void bobLoader.loadModel('wheelbarrow', 'wheelbarrow').then((model) => {
      if (!model) return;
      model.position.set(-12.3, 0, -10.4);
      model.rotation.y = 0.48;
      detailGroup.add(model);
    });

    // Progressive Bob GLB swap: 4 instanced draw calls for all shrubs town-wide (with wind sway)
    if (shrubPlacements.length > 0) {
      void bobLoader.loadModel('shrub', 'shrub').then((model) => {
        if (!model) return;
        const parts = extractBobParts(model);
        for (const p of parts) {
          if (p.name === 'foliage_mid' || p.name === 'foliage_dark') {
            enhanceWindFoliage(p.material, worldUniforms, 0.08);
          }
          const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, shrubPlacements.length));
          im.name = `BobShrub:${p.name}`;
          im.castShadow = p.name !== 'berries' && p.name !== 'stems';
          im.receiveShadow = true;
          shrubPlacements.forEach((sh, i) => {
            _dummyObj.position.set(sh.x, 0, sh.z);
            _dummyObj.rotation.set(0, (i * 1.9 + sh.x) % (Math.PI * 2), 0);
            _dummyObj.scale.set(sh.s, sh.s, sh.s);
            _dummyObj.updateMatrix();
            im.setMatrixAt(i, _dummyObj.matrix);
          });
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          root.add(im);
        }
        shrubFallbackGroup.removeFromParent();
        berriesFallback.removeFromParent();
      });
    }

    // Progressive Bob GLB swap: 2 instanced variants (tall/mid) for all 26 spruces town-wide
    if (sprucePlacements.length > 0) {
      const tallSpruces = sprucePlacements.filter((sp) => sp.h >= 6.8);
      const midSpruces = sprucePlacements.filter((sp) => sp.h < 6.8);
      const spruceJobs: Promise<boolean>[] = [];
      for (const [modelName, baseH, list] of [
        ['spruce_tall', 7.4, tallSpruces],
        ['spruce_mid', 5.6, midSpruces],
      ] as [string, number, { x: number; z: number; h: number }[]][]) {
        if (list.length === 0) continue;
        spruceJobs.push(
          bobLoader.loadModel(modelName, 'spruce').then((model) => {
            if (!model) return false;
            const parts = extractBobParts(model);
            for (const p of parts) {
              if (p.name === 'boughs_dark' || p.name === 'boughs_mid') {
                enhanceWindFoliage(p.material, worldUniforms, 0.16);
              }
              const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, list.length));
              im.name = `BobSpruce:${modelName}:${p.name}`;
              im.castShadow = p.name !== 'pinecones';
              im.receiveShadow = true;
              list.forEach((sp, i) => {
                const sc = sp.h / baseH;
                _dummyObj.position.set(sp.x, 0, sp.z);
                _dummyObj.rotation.set(0, (i * 2.3 + sp.x * 0.7) % (Math.PI * 2), 0);
                _dummyObj.scale.set(sc, sc, sc);
                _dummyObj.updateMatrix();
                im.setMatrixAt(i, _dummyObj.matrix);
              });
              im.instanceMatrix.needsUpdate = true;
              im.computeBoundingSphere();
              root.add(im);
            }
            return true;
          })
        );
      }
      void Promise.all(spruceJobs).then((res) => {
        if (res.every(Boolean)) spruceFallbackGroup.removeFromParent();
      });
    }

    // Progressive Bob GLB swap: blue/pink/cream instanced hydrangeas for all exterior beds
    if (hydrangeaPlacements.length > 0) {
      const hydJobs: Promise<boolean>[] = [];
      for (const variant of ['blue', 'pink', 'cream'] as const) {
        const list = hydrangeaPlacements.filter((h) => h.variant === variant);
        if (list.length === 0) continue;
        hydJobs.push(
          bobLoader.loadModel(`hydrangea_${variant}`, 'hydrangea').then((model) => {
            if (!model) return false;
            const parts = extractBobParts(model);
            for (const p of parts) {
              if (p.name !== 'stems') {
                enhanceWindFoliage(p.material, worldUniforms, 0.06);
              }
              const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, list.length));
              im.name = `BobHydrangea:${variant}:${p.name}`;
              im.castShadow = p.name === 'blossoms';
              im.receiveShadow = true;
              list.forEach((h, i) => {
                _dummyObj.position.set(h.x, h.y, h.z);
                _dummyObj.rotation.set(0, (i * 2.1 + h.x * 1.3) % (Math.PI * 2), 0);
                _dummyObj.scale.set(h.s, h.s, h.s);
                _dummyObj.updateMatrix();
                im.setMatrixAt(i, _dummyObj.matrix);
              });
              im.instanceMatrix.needsUpdate = true;
              im.computeBoundingSphere();
              root.add(im);
            }
            return true;
          })
        );
      }
      void Promise.all(hydJobs).then((res) => {
        if (res.every(Boolean)) hydrangeaFallbackGroup.removeFromParent();
      });
    }

    // Layer 5 optional groundcover micro-detail (detailGroup, tier !== 'low')
    const fernSpots: [number, number, number][] = [
      [-16.0, -7.2, 0.95], [-16.8, -11.8, 1.1], [17.0, -13.0, 1.0], [19.8, -10.2, 0.9],
      [-16.5, 4.3, 0.92], [3.6, 5.2, 0.85], [3.7, -2.1, 0.88], [14.2, -7.1, 0.95],
      [28.5, 6.2, 0.9], [45.6, 6.5, 1.05], [-23.0, 7.6, 0.82],
    ];
    void bobLoader.loadModel('fern_clump', 'fern_and_grass_tuft').then((model) => {
      if (!model) return;
      for (const p of extractBobParts(model)) {
        enhanceWindFoliage(p.material, worldUniforms, 0.05);
        const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, fernSpots.length));
        im.castShadow = false;
        im.receiveShadow = true;
        fernSpots.forEach(([fx, fz, fs], i) => {
          _dummyObj.position.set(fx, 0, fz);
          _dummyObj.rotation.set(0, (i * 1.7 + fx) % (Math.PI * 2), 0);
          _dummyObj.scale.setScalar(fs);
          _dummyObj.updateMatrix();
          im.setMatrixAt(i, _dummyObj.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        detailGroup.add(im);
      }
    });
    const grassSpots: [number, number, number][] = [
      [-15.2, -8.4, 1.0], [-14.2, -13.8, 0.9], [18.8, -12.6, 1.1], [20.6, -9.2, 0.85],
      [2.9, 8.2, 0.95], [14.8, 7.9, 0.9], [8.2, -9.1, 0.95], [19.8, -8.8, 1.05],
      [21.3, 6.2, 0.85], [30.4, 6.9, 0.95], [46.5, 7.2, 1.0], [-28.8, 7.5, 0.88],
      [-45.0, -14.2, 1.1], [46.2, -14.5, 1.05],
    ];
    void bobLoader.loadModel('grass_tuft', 'fern_and_grass_tuft').then((model) => {
      if (!model) return;
      for (const p of extractBobParts(model)) {
        enhanceWindFoliage(p.material, worldUniforms, 0.06);
        const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, grassSpots.length));
        im.castShadow = false;
        im.receiveShadow = true;
        grassSpots.forEach(([gx, gz, gs], i) => {
          _dummyObj.position.set(gx, 0, gz);
          _dummyObj.rotation.set(0, (i * 2.4 + gz) % (Math.PI * 2), 0);
          _dummyObj.scale.setScalar(gs);
          _dummyObj.updateMatrix();
          im.setMatrixAt(i, _dummyObj.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        detailGroup.add(im);
      }
    });
    void bobLoader.loadModel('driftwood_log', 'driftwood_and_boulders').then((model) => {
      if (!model) return;
      model.position.set(17.8, 0, -15.6);
      model.rotation.y = 0.55;
      detailGroup.add(model);
    });
    void bobLoader.loadModel('mushroom_ring', 'mushroom_ring').then((model) => {
      if (!model) return;
      model.position.set(-13.8, 0, -10.8);
      model.scale.setScalar(1.15);
      detailGroup.add(model);
    });

    // Progressive Bob GLB swap: bulkhead cast-iron bollards (rope variant beside fishing boat)
    if (bulkheadBollards.length > 0) {
      void Promise.all([
        bobLoader.loadModel('mooring_bollard', 'mooring_bollard'),
        bobLoader.loadModel('mooring_bollard_rope', 'mooring_bollard'),
      ]).then(([plainModel, ropeModel]) => {
        if (!plainModel || !ropeModel) return;
        bulkheadBollards.forEach(([bx, bz, hasRope], i) => {
          const m = (hasRope ? ropeModel : plainModel).clone();
          m.position.set(bx, 0.06, bz);
          m.rotation.y = (i * 1.42 + 0.3) % (Math.PI * 2);
          root.add(m);
        });
        bollardFallbackGroup.removeFromParent();
      });
    }

    // Optional Layer 2 harbour edge dressing (gated behind detailGroup: hidden on low quality)
    void bobLoader.loadModel('rope_coil_and_net', 'rope_coil_and_net').then((model) => {
      if (!model) return;
      model.position.set(3.6, 0.05, -22.3);
      model.rotation.y = 0.6;
      detailGroup.add(model);
    });
    void bobLoader.loadModel('wharf_ladder', 'wharf_ladder').then((model) => {
      if (!model) return;
      model.position.set(5.08, -1.12, -22.2);
      detailGroup.add(model);
    });
    const gullSpots: [number, number, number][] = [
      [1.5, 1.05, -23.4],
      [4.9, 1.05, -23.4],
      [-6.5, 1.05, -18.1],
      [9.5, 1.05, -18.1],
    ];
    void bobLoader.loadModel('gull_silhouette', 'gull_silhouette').then((model) => {
      if (!model) return;
      const parts = extractBobParts(model);
      const rots = [0.8, 2.3, -0.7, 3.9];
      for (const p of parts) {
        const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, gullSpots.length));
        im.name = `BobGull:${p.name}`;
        im.castShadow = true;
        im.receiveShadow = true;
        gullSpots.forEach(([gx, gy, gz], i) => {
          _dummyObj.position.set(gx, gy, gz);
          _dummyObj.rotation.set(0, rots[i], 0);
          _dummyObj.scale.set(1, 1, 1);
          _dummyObj.updateMatrix();
          im.setMatrixAt(i, _dummyObj.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        detailGroup.add(im);
      }
    });

    // Progressive Bob GLB swap: storefront & loading-bay crates + milk crates (exact perch heights)
    void Promise.all([
      bobLoader.loadModel('crate_wood', 'crate_wood'),
      bobLoader.loadModel('crate_milk_red', 'crate_milk'),
    ]).then(([woodModel, milkModel]) => {
      if (!woodModel || !milkModel) return;
      for (const p of extractBobParts(woodModel)) {
        const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, storeWoodCrates.length));
        im.name = `BobCrateWood:${p.name}`;
        im.castShadow = p.name !== 'inner_core';
        im.receiveShadow = true;
        storeWoodCrates.forEach(([x, y, z, w, h, d], i) => {
          _dummyObj.position.set(x, y, z);
          _dummyObj.rotation.set(0, 0, 0);
          _dummyObj.scale.set(w, h / 0.6, d);
          _dummyObj.updateMatrix();
          im.setMatrixAt(i, _dummyObj.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        root.add(im);
      }
      const milkSpecs: [number, number, number][] = [
        [-2.28, 0, 5.95],
        [-2.3, 0.41, 5.95],
      ];
      for (const p of extractBobParts(milkModel)) {
        const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, milkSpecs.length));
        im.name = `BobCrateMilkRed:${p.name}`;
        im.castShadow = p.name !== 'inner_floor';
        im.receiveShadow = true;
        milkSpecs.forEach(([x, y, z], i) => {
          _dummyObj.position.set(x, y, z);
          _dummyObj.rotation.set(0, i * 0.08, 0);
          _dummyObj.scale.set(0.68 / 0.64, 1, 1);
          _dummyObj.updateMatrix();
          im.setMatrixAt(i, _dummyObj.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        root.add(im);
      }
      crateFallbackGroup.removeFromParent();
    });

    // Optional Layer 3 streetscape dressing (gated behind detailGroup: hidden on low quality)
    const poleXs = [-33.5, -12.5, 10.5, 28.5];
    void bobLoader.loadModel('wooden_utility_pole', 'wooden_utility_pole').then((model) => {
      if (!model) return;
      const parts = extractBobParts(model);
      for (const p of parts) {
        const im = trackInstanced(new THREE.InstancedMesh(p.geometry, p.material, poleXs.length));
        im.name = `BobUtilityPole:${p.name}`;
        im.castShadow = p.name !== 'insulators';
        im.receiveShadow = true;
        poleXs.forEach((px, i) => {
          _dummyObj.position.set(px, 0, 29.1);
          _dummyObj.rotation.set(0, Math.PI / 2, 0);
          _dummyObj.scale.set(1, 1, 1);
          _dummyObj.updateMatrix();
          im.setMatrixAt(i, _dummyObj.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        detailGroup.add(im);
      }
      // Subtle sagging catenary power lines spanning Back Lane crossarms
      const wireMat = std({ color: 0x1a1d22, roughness: 0.72, metalness: 0.25 });
      for (let i = 0; i < poleXs.length - 1; i++) {
        const x0 = poleXs[i];
        const x1 = poleXs[i + 1];
        const xm = (x0 + x1) * 0.5;
        for (const dz of [-0.95, 0.45]) {
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(x0, 6.56, 29.1 + dz),
            new THREE.Vector3(xm, 5.75, 29.1 + dz),
            new THREE.Vector3(x1, 6.56, 29.1 + dz)
          );
          const wire = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 12, 0.016, 4, false)), wireMat);
          wire.castShadow = false;
          wire.receiveShadow = false;
          detailGroup.add(wire);
        }
      }
    });
    void bobLoader.loadModel('street_sign_post', 'street_sign_post').then((model) => {
      if (!model) return;
      const s1 = model.clone();
      s1.position.set(-14.2, 0, 9.55);
      const s2 = model.clone();
      s2.position.set(18.6, 0, 17.5);
      s2.rotation.y = 0.2;
      detailGroup.add(s1, s2);
    });
    void bobLoader.loadModel('parking_meter', 'parking_meter').then((model) => {
      if (!model) return;
      const m1 = model.clone();
      m1.position.set(-33.0, 0, 17.6);
      const m2 = model.clone();
      m2.position.set(-12.2, 0, 17.6);
      detailGroup.add(m1, m2);
    });
    void bobLoader.loadModel('street_trash_can', 'street_trash_can').then((model) => {
      if (!model) return;
      const c1 = model.clone();
      c1.position.set(-3.6, 0, 8.95);
      const c2 = model.clone();
      c2.position.set(-4.6, 0, 18.0);
      detailGroup.add(c1, c2);
    });
    void bobLoader.loadModel('potted_planter_urn', 'potted_planter').then((model) => {
      if (!model) return;
      const u1 = model.clone();
      u1.position.set(-9.5, 0, 7.85);
      const u2 = model.clone();
      u2.position.set(-6.5, 0, 7.85);
      detailGroup.add(u1, u2);
    });
    // Layer 7 facade, porch & alley micro-clutter (non-blocking, tier !== 'low')
    void bobLoader.loadModel('downspout', 'downspout').then((model) => {
      if (!model) return;
      const d1 = model.clone();
      d1.position.set(-3.0, 0, 7.15);
      const d2 = model.clone();
      d2.position.set(21.1, 0, 6.15);
      detailGroup.add(d1, d2);
    });
    void bobLoader.loadModel('utility_meter', 'utility_meter').then((model) => {
      if (!model) return;
      const m1 = model.clone();
      m1.position.set(-3.0, 1.25, 1.35);
      const m2 = model.clone();
      m2.position.set(15.0, 1.25, 0.8);
      detailGroup.add(m1, m2);
    });
    void bobLoader.loadModel('hose_bib', 'hose_bib').then((model) => {
      if (!model) return;
      const h1 = model.clone();
      h1.position.set(15.0, 0, -2.5);
      const h2 = model.clone();
      h2.position.set(21.1, 0, 0.2);
      detailGroup.add(h1, h2);
    });
    void bobLoader.loadModel('porch_boots', 'porch_clutter').then((model) => {
      if (!model) return;
      model.position.set(4.05, 0, 2.7);
      model.rotation.y = Math.PI / 2;
      detailGroup.add(model);
    });
    void bobLoader.loadModel('porch_milk', 'porch_clutter').then((model) => {
      if (!model) return;
      model.position.set(10.0, 0, -4.1);
      detailGroup.add(model);
    });
    void bobLoader.loadModel('porch_pumpkin', 'porch_clutter').then((model) => {
      if (!model) return;
      model.position.set(4.05, 0, 3.3);
      detailGroup.add(model);
    });
    void bobLoader.loadModel('alley_trash_can', 'alley_trash_can').then((model) => {
      if (!model) return;
      model.position.set(-2.7, 0, 4.15);
      detailGroup.add(model);
    });
    void bobLoader.loadModel('alley_boxes', 'alley_boxes').then((model) => {
      if (!model) return;
      model.position.set(-2.65, 0, 7.25);
      model.rotation.y = -0.18;
      detailGroup.add(model);
    });
  }
  // Layer 7 rooftop satellite dishes synced to building occluder fades
  void bobLoader.loadModel('satellite_dish', 'satellite_dish').then((model) => {
    if (!model) return;
    const storeDish = model.clone();
    storeDish.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = sm(child.material);
      }
    });
    storeDish.position.set(-12.1, 4.54, -1.8);
    storeDish.rotation.y = -0.45;
    storeMainGroup.add(storeDish);
    const secondDish = model.clone();
    secondDish.traverse((child) => {
      if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
        child.material = sh(child.material);
      }
    });
    secondDish.position.set(19.3, 6.64, -1.4);
    secondDish.rotation.y = -0.6;
    secondHouseGroup.add(secondDish);
  });

  // ========================================================
  // 11. AUTUMN MAPLE LEAVES (instanced, scattered on curbs, yards & roofs)
  // ========================================================
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.12);
  leafShape.lineTo(0.03, -0.04);
  leafShape.lineTo(0.13, -0.03);
  leafShape.lineTo(0.07, 0.02);
  leafShape.lineTo(0.11, 0.11);
  leafShape.lineTo(0.03, 0.07);
  leafShape.lineTo(0, 0.15);
  leafShape.lineTo(-0.03, 0.07);
  leafShape.lineTo(-0.11, 0.11);
  leafShape.lineTo(-0.07, 0.02);
  leafShape.lineTo(-0.13, -0.03);
  leafShape.lineTo(-0.03, -0.04);
  leafShape.closePath();
  const leafGeo = trackGeo(new THREE.ShapeGeometry(leafShape));
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = std({ color: 0xffffff, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x2a0800, emissiveIntensity: 0.6 });
  const leafSpots: [number, number, number][] = [];
  {
    // Deterministic scatter biased toward curb, sidewalk, alley edges, yards & store roof
    let s = 7;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const zones: [number, number, number, number, number, number][] = [
      // minX, maxX, minZ, maxZ, y, count
      [-14, 14, 9.4, 10.4, 0.04, 50],
      [-14, 2.6, 7.7, 9.4, 0.06, 30],
      [-2.6, 2.6, -4, 9, 0.04, 40],
      [3.0, 15, 5.6, 8.3, 0.035, 30],
      [3.0, 7, -3, 5.5, 0.035, 18],
      [-10, 2, -16, -6, 0.035, 30],
      [-13, -3.4, 4.6, 7.3, 4.56, 16],
      [8, 14, 9.6, 14, 0.04, 22],
      // Harbour Street: both curbs, the far sidewalk and the south-row back yards
      [-45, -15, 9.4, 10.4, 0.04, 40],
      [20, 46, 9.4, 10.4, 0.04, 40],
      [-45, 46, 16.3, 18.9, 0.04, 110],
      [-45, 46, 26.7, 28.7, 0.035, 60],
      [21, 30, 6.6, 8.3, 0.035, 18],
    ];
    for (const [x0, x1, z0, z1, y, n] of zones) {
      for (let i = 0; i < n; i++) leafSpots.push([x0 + rnd() * (x1 - x0), y, z0 + rnd() * (z1 - z0)]);
    }
  }
  const leafMesh = trackInstanced(new THREE.InstancedMesh(leafGeo, leafMat, leafSpots.length));
  const leafColors = [new THREE.Color(0xd8501f), new THREE.Color(0xbb2f1e), new THREE.Color(0xe88a2a), new THREE.Color(0xa62a1c)];
  leafSpots.forEach(([x, y, z], i) => {
    _dummyObj.position.set(x, y, z);
    _dummyObj.rotation.set(Math.sin(i * 1.3) * 0.2, (i * 1.17) % (Math.PI * 2), Math.cos(i * 0.7) * 0.2);
    const sc = 0.85 + (i % 5) * 0.16;
    _dummyObj.scale.set(sc, 1, sc);
    _dummyObj.updateMatrix();
    leafMesh.setMatrixAt(i, _dummyObj.matrix);
    leafMesh.setColorAt(i, leafColors[i % leafColors.length]);
  });
  leafMesh.instanceMatrix.needsUpdate = true;
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  leafMesh.computeBoundingSphere();
  leafMesh.receiveShadow = true;
  root.add(leafMesh);

  // ========================================================
  // 12. SCENT WISPS (visible while holding Sniff) & JUMP LANDING RING
  // ========================================================
  const scentGroup = new THREE.Group();
  root.add(scentGroup);
  const scentMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.35, 0.55),
      map: tex.glowTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  const scentWispGeo = trackGeo(new THREE.PlaneGeometry(0.5, 0.5));
  const scentEntries: {
    foodDef: FoodSourceDef;
    x: number;
    z: number;
    phase: number;
    mesh: THREE.Mesh;
  }[] = [];
  for (const food of world.foods) {
    food.scentTrail.forEach((pt, idx) => {
      const m = new THREE.Mesh(scentWispGeo, scentMat);
      m.position.set(pt.x, 0.45, pt.z);
      m.visible = false;
      m.renderOrder = 5;
      scentGroup.add(m);
      scentEntries.push({ foodDef: food, x: pt.x, z: pt.z, phase: idx * 0.85, mesh: m });
    });
  }

  const jumpRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x8ad4ff,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const jumpRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.24, 0.34, 28)), jumpRingMat);
  jumpRing.rotation.x = -Math.PI / 2;
  jumpRing.visible = false;
  root.add(jumpRing);

  // ========================================================
  // 13. POOLED RAIN STREAKS + GROUND SPLASH RIPPLES (instanced, zero allocations)
  // ========================================================
  const RAIN_COUNT = isSoftwareGl ? 420 : 900;
  const rainGeo = trackGeo(new THREE.BoxGeometry(0.009, 0.95, 0.009));
  const rainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xb4ccee,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    })
  );
  const rainMesh = trackInstanced(new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT));
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  root.add(rainMesh);
  const rainX = new Float32Array(RAIN_COUNT);
  const rainY = new Float32Array(RAIN_COUNT);
  const rainZ = new Float32Array(RAIN_COUNT);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainX[i] = (Math.random() - 0.5) * 34;
    rainY[i] = Math.random() * 14;
    rainZ[i] = (Math.random() - 0.5) * 34;
    rainSpeed[i] = 12 + Math.random() * 5;
  }

  const splashGeo = trackGeo((() => {
    const g = new THREE.RingGeometry(0.05, 0.075, 14);
    g.rotateX(-Math.PI / 2);
    return g;
  })());
  const splashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const splashMesh = trackInstanced(new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_COUNT));
  splashMesh.frustumCulled = false;
  splashMesh.visible = false;
  splashMesh.renderOrder = 4;
  root.add(splashMesh);
  const splashX = new Float32Array(SPLASH_COUNT);
  const splashZ = new Float32Array(SPLASH_COUNT);
  const splashY = new Float32Array(SPLASH_COUNT);
  const splashAge = new Float32Array(SPLASH_COUNT);
  for (let i = 0; i < SPLASH_COUNT; i++) splashAge[i] = Math.random() * 0.5;
  const splashBase = new THREE.Color(0x9fb6d8);
  const tallSolids = world.solids.filter((s) => s.maxY > 2.0 && !s.doorId);
  const roofCovers = world.coverZones;
  function isSplashBlocked(x: number, z: number): boolean {
    for (const s of tallSolids) if (x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ) return true;
    for (const c of roofCovers) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
    if (z < -17.2) {
      const onWharf = x >= WHARF_DECK.minX && x <= WHARF_DECK.maxX && z >= WHARF_DECK.minZ && z <= WHARF_DECK.maxZ;
      return !onWharf;
    }
    return false;
  }

  // Interior fade alpha state
  let doorAngle = 1.35; // starts open
  let wetness = 0.45;
  let shadowFocusX = 0;
  let shadowFocusZ = 0;

  // Volumetric light shafts under streetlamps & drifting low-lying harbour mist (1 draw call each)
  const lampCones = createVolumetricLampCones(world.lamps, worldUniforms);
  const harbourMist = createHarbourMist(worldUniforms);
  lampCones.mesh.visible = initialQuality !== 'low';
  harbourMist.mesh.visible = initialQuality !== 'low';
  root.add(lampCones.mesh);
  root.add(harbourMist.mesh);

  // ========================================================
  // 14. STATIC BATCHING — merge every static mesh that shares a material
  // (per container, so fade groups keep fading independently). Cuts draw
  // calls roughly in half on the shadowed path; visuals are unchanged.
  // ========================================================
  const dynamicRoots = new Set<THREE.Object3D>([
    doorPivot,
    boatGroup,
    scentGroup,
    jumpRing,
    lampCones.mesh,
    harbourMist.mesh,
    barrelFallbackGroup,
    shrubFallbackGroup,
    bollardFallbackGroup,
    detailGroup,
    ...foodMeshes.values(),
    ...lampEntries.map((l) => l.halo),
    ...extraDynamic,
  ]);
  function mergeStatic(container: THREE.Object3D, nested: Set<THREE.Object3D>): void {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(container.matrixWorld).invert();
    const buckets = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; order: number; meshes: THREE.Mesh[] }>();
    const walk = (obj: THREE.Object3D) => {
      for (const child of obj.children) {
        if (dynamicRoots.has(child) || nested.has(child)) continue;
        if (child instanceof THREE.Mesh && !(child instanceof THREE.InstancedMesh) && !Array.isArray(child.material) && child.visible) {
          const m = child.material as THREE.Material;
          // Root batches are split into 2D cells: north/south at z = 28.0 and
          // west/centre/east at x = -21.5 / 21.5 so frustum culling can skip
          // whole ends of Harbour Street as well as the entire South Commons.
          const wx = child.matrixWorld.elements[12];
          const wz = child.matrixWorld.elements[14];
          const row = wz >= 28.0 ? 's' : 'n';
          const col = wx < -21.5 ? 'w' : wx > 21.5 ? 'e' : 'c';
          const cell = container === root ? `${row}${col}` : '';
          const key = `${m.uuid}|${child.castShadow}|${child.receiveShadow}|${child.renderOrder}|${cell}`;
          let b = buckets.get(key);
          if (!b) {
            b = { mat: m, cast: child.castShadow, receive: child.receiveShadow, order: child.renderOrder, meshes: [] };
            buckets.set(key, b);
          }
          b.meshes.push(child);
        }
        if (!(child instanceof THREE.InstancedMesh)) walk(child);
      }
    };
    walk(container);
    const m4 = new THREE.Matrix4();
    for (const b of buckets.values()) {
      if (b.meshes.length < 2) continue;
      const geos: THREE.BufferGeometry[] = [];
      for (const mesh of b.meshes) {
        let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        for (const name of Object.keys(g.attributes)) {
          if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
        }
        if (!g.attributes.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        }
        g.clearGroups();
        m4.multiplyMatrices(inv, mesh.matrixWorld);
        g = g.applyMatrix4(m4);
        geos.push(g);
      }
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      trackGeo(merged);
      for (const mesh of b.meshes) mesh.removeFromParent();
      const batch = new THREE.Mesh(merged, b.mat);
      batch.castShadow = b.cast;
      batch.receiveShadow = b.receive;
      batch.renderOrder = b.order;
      container.add(batch);
    }
  }
  // Interior contents are batched as their own container: culled/hidden as a unit, never merged into the centre cell.
  const fadeContainers = new Set<THREE.Object3D>([...fadeEntries.map((e) => e.group), ...interiorEntries.map((i) => i.contents)]);
  mergeStatic(root, fadeContainers);
  for (const fc of fadeContainers) mergeStatic(fc, new Set());

  scene.add(root);

  function update(state: SimulationState, time: number, dt: number, rainParticlesEnabled: boolean): void {
    const damp = 1 - Math.exp(-8 * dt);
    const slow = 1 - Math.exp(-1.5 * dt);

    // 0. Shadow camera follows the cat (snapped to texels to avoid shimmer)
    const snap = 0.25;
    shadowFocusX = Math.round(state.cat.x / snap) * snap;
    shadowFocusZ = Math.round(state.cat.z / snap) * snap;
    keyLight.target.position.set(shadowFocusX, 0, shadowFocusZ);
    keyLight.position.set(shadowFocusX + KEY_OFFSET.x, KEY_OFFSET.y, shadowFocusZ + KEY_OFFSET.z);

    // 1. Sky, fog & ambient weather mood
    const phase = state.weatherPhase;
    const targetSky = phase === 'storm' ? _skyStorm : phase === 'warning' ? _skyWarning : phase === 'clearing' ? _skyClearing : _skyDry;
    if (scene.background instanceof THREE.Color) scene.background.lerp(targetSky, slow);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.lerp(phase === 'storm' ? _fogStorm : _fogDry, slow);
      const targetNear = phase === 'storm' ? 40 : 50;
      scene.fog.near = THREE.MathUtils.lerp(scene.fog.near, targetNear, slow);
    }
    const stormDim = phase === 'storm' ? 0.72 : phase === 'warning' ? 0.88 : 1.0;
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, 1.45 * stormDim, damp);
    keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, 1.1 * stormDim, damp);
    rimLight.intensity = THREE.MathUtils.lerp(rimLight.intensity, 0.3 * stormDim, damp);

    // Ground wetness: always damp at dusk, soaked in the storm, slowly drying after
    const targetWet = phase === 'storm' ? 1 : phase === 'clearing' ? 0.8 : phase === 'warning' ? 0.55 + state.rainIntensity : 0.45;
    wetness = THREE.MathUtils.lerp(wetness, targetWet, 1 - Math.exp(-0.6 * dt));
    asphaltMat.roughness = THREE.MathUtils.lerp(0.7, 0.34, wetness);
    sidewalkMat.roughness = THREE.MathUtils.lerp(0.62, 0.36, wetness);
    puddleMat.opacity = THREE.MathUtils.lerp(0.7, 0.92, wetness);

    // Sync shared GLSL world shader uniforms (zero allocations)
    worldUniforms.uTime.value = time;
    worldUniforms.uWetness.value = wetness;
    worldUniforms.uRainIntensity.value = state.rainIntensity;
    worldUniforms.uWindIntensity.value = state.windIntensity;
    if (scene.fog instanceof THREE.Fog) {
      worldUniforms.uFogColor.value.copy(scene.fog.color);
      worldUniforms.uFogNear.value = scene.fog.near;
      worldUniforms.uFogFar.value = scene.fog.far;
    }

    // 2. Switched warm lamps (synchronised 1:1 with simulation schedule)
    const lampsBoost = state.lampsActive ? 1 : 0.8;
    for (let i = 0; i < lampEntries.length; i++) {
      const entry = lampEntries[i];
      const isOn = state.simTime >= entry.def.turnsOnAt;
      const k = isOn ? entry.def.intensity * lampsBoost : 0;
      entry.level = THREE.MathUtils.lerp(entry.level, k * 22, damp);
      if (entry.light) entry.light.intensity = entry.level;
      entry.poolMat.opacity = THREE.MathUtils.lerp(entry.poolMat.opacity, k * 0.42, damp);
      entry.haloMat.opacity = THREE.MathUtils.lerp(entry.haloMat.opacity, k * 0.75, damp);
      entry.bulbMat.emissiveIntensity = THREE.MathUtils.lerp(entry.bulbMat.emissiveIntensity, isOn ? 6 : 0.05, damp);
      for (const wm of entry.washMats) wm.opacity = THREE.MathUtils.lerp(wm.opacity, k * 0.5 * stockFade.alpha, damp);
      lampCones.updateIntensity(i, Math.min(1, entry.level / 16));
    }
    if (lampCones.mesh.visible) lampCones.commit();
    for (const r of reflections) {
      let on = 1;
      if (r.lampId) {
        const e = r.lamp;
        on = e ? Math.min(1, e.level / Math.max(0.01, e.def.intensity * 17)) : 0;
      }
      r.mat.opacity = r.base * on * (0.35 + wetness * 0.65);
    }

    // 3. Service door animation (open -> swings closed at 2:30)
    const targetDoorAngle = state.doorsClosed['store-service-door'] ? 0 : 1.38;
    doorAngle = THREE.MathUtils.lerp(doorAngle, targetDoorAngle, 1 - Math.exp(-7 * dt));
    doorPivot.rotation.y = doorAngle;

    // 4. Shell fades: interiors fade their roof & camera-facing walls; all buildings
    // turn 80% transparent (0.20 opacity, depthWrite off) whenever they would hide the cat.
    for (const e of fadeEntries) {
      const target = e.targetAlpha ? e.targetAlpha(state) : e.isActive(state) ? e.minAlpha : 1.0;
      e.alpha = THREE.MathUtils.lerp(e.alpha, target, damp);
      if (Math.abs(e.alpha - target) < 0.002) e.alpha = target;
      const faded = e.alpha < 0.995;
      const mats = fadeSets.get(e.key);
      if (mats) {
        for (const m of mats) {
          const baseOp = (m.userData.baseOpacity as number | undefined) ?? 1;
          const baseT = (m.userData.baseTransparent as boolean | undefined) ?? false;
          const baseDW = (m.userData.baseDepthWrite as boolean | undefined) ?? true;
          const wantTransparent = faded || baseT;
          m.opacity = faded ? Math.min(e.alpha, baseOp) : baseOp;
          if (m instanceof THREE.MeshStandardMaterial) {
            const baseEI = (m.userData.baseEmissiveIntensity as number | undefined) ?? 1;
            m.emissiveIntensity = faded ? baseEI * e.alpha * e.alpha : baseEI;
          }
          if (m.transparent !== wantTransparent) {
            m.transparent = wantTransparent;
            m.needsUpdate = true;
          }
          m.depthWrite = faded ? false : baseDW;
        }
      }
      if (e.hideWhenFaded) e.group.visible = e.alpha > 0.15 || (e.hideIf ? !e.hideIf(state) : false);
    }
    for (const ie of interiorEntries) {
      ie.level = THREE.MathUtils.lerp(ie.level, state.cat.insideBuildings.includes(ie.buildingId) ? 1 : 0, damp);
      ie.contents.visible = ie.level > 0.02;
    }

    for (const hook of updateHooks) hook(state, time, dt);

    // 5. Food visibility (available by day/schedule and disappear once eaten)
    for (const [id, group] of foodMeshes.entries()) {
      const def = foodDefById.get(id);
      group.visible = def
        ? isFoodAvailable(def, state.day, state.simTime, state.needs.foodConsumedIds)
        : !state.needs.foodConsumedIds.includes(id);
    }

    // 6. Gentle harbour boat bobbing
    boatGroup.position.y = -0.3 + Math.sin(time * 1.35) * 0.07;
    boatGroup.rotation.z = Math.sin(time * 1.1) * 0.03;
    boatGroup.rotation.x = Math.sin(time * 0.8) * 0.015;
    tex.waterTex.offset.x = (time * 0.004) % 1;

    // 7. Food scent wisps while Sniff is held (camera-facing glows)
    const showSniff = state.cat.sniffing && !state.cat.resting;
    for (const w of scentEntries) {
      if (!showSniff || !isFoodAvailable(w.foodDef, state.day, state.simTime, state.needs.foodConsumedIds)) {
        w.mesh.visible = false;
        continue;
      }
      const range = getFoodScentRange(w.foodDef.isOutdoors, state.weatherPhase);
      const dist = Math.hypot(state.cat.x - w.x, state.cat.z - w.z);
      if (dist <= range) {
        w.mesh.visible = true;
        const drift = (time * 1.4 + w.phase) % 2.4;
        w.mesh.position.set(w.x + Math.sin(time * 2.5 + w.phase) * 0.18, 0.32 + drift * 0.45, w.z + Math.cos(time * 2.1 + w.phase) * 0.18);
        const s = Math.sin((drift / 2.4) * Math.PI) * 1.2;
        w.mesh.scale.setScalar(Math.max(0.05, s));
        w.mesh.rotation.set(-0.6155, Math.PI / 4, 0, 'YXZ');
      } else {
        w.mesh.visible = false;
      }
    }

    // Lamp halos face the iso camera
    for (const entry of lampEntries) entry.halo.rotation.set(-0.6155, Math.PI / 4, 0, 'YXZ');

    // 8. Jump landing indicator ring
    if (state.interaction?.kind === 'jump' && !state.cat.jump.active) {
      jumpRing.visible = true;
      jumpRing.position.set(state.interaction.position.x, state.interaction.position.y + 0.035, state.interaction.position.z);
      const pulse = 1 + Math.sin(time * 5.0) * 0.08;
      jumpRing.scale.set(pulse, pulse, 1);
    } else {
      jumpRing.visible = false;
    }

    // 9. Pooled rain streaks & splash ripples (zero allocations)
    const showRain = rainParticlesEnabled && state.rainIntensity > 0.04;
    rainMesh.visible = showRain;
    splashMesh.visible = showRain && dt > 0;
    if (showRain) {
      rainMat.opacity = 0.12 + state.rainIntensity * 0.22;
      const activeCount = Math.floor(RAIN_COUNT * (0.2 + state.rainIntensity * 0.8));
      const windSkew = -0.12 - state.windIntensity * 0.16;
      const cx = state.cat.x;
      const cz = state.cat.z;
      for (let i = 0; i < RAIN_COUNT; i++) {
        if (i >= activeCount) {
          _dummyObj.scale.set(0, 0, 0);
          _dummyObj.updateMatrix();
          rainMesh.setMatrixAt(i, _dummyObj.matrix);
          continue;
        }
        rainY[i] -= rainSpeed[i] * dt;
        rainX[i] += windSkew * rainSpeed[i] * dt * 0.4;
        if (rainY[i] < 0.1) {
          rainY[i] = 11.5 + (i % 4) * 0.9;
          rainX[i] = cx + (((i * 37 + Math.floor(time * 7)) % 100) / 100 - 0.5) * 30;
          rainZ[i] = cz + (((i * 71 + Math.floor(time * 3)) % 100) / 100 - 0.5) * 30;
        }
        let sheltered = false;
        for (const rs of rainShields) {
          if (rainY[i] < rs.top && rainX[i] > rs.minX && rainX[i] < rs.maxX && rainZ[i] > rs.minZ && rainZ[i] < rs.maxZ) {
            sheltered = true;
            break;
          }
        }
        if (sheltered) {
          _dummyObj.scale.set(0, 0, 0);
          _dummyObj.updateMatrix();
          rainMesh.setMatrixAt(i, _dummyObj.matrix);
          continue;
        }
        _dummyObj.position.set(rainX[i], rainY[i], rainZ[i]);
        _dummyObj.rotation.set(0, 0, windSkew);
        _dummyObj.scale.set(1, 0.8 + state.rainIntensity * 0.5, 1);
        _dummyObj.updateMatrix();
        rainMesh.setMatrixAt(i, _dummyObj.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;

      const activeSplash = Math.floor(SPLASH_COUNT * state.rainIntensity);
      for (let i = 0; i < SPLASH_COUNT; i++) {
        splashAge[i] += dt;
        if (splashAge[i] > 0.42) {
          splashAge[i] = 0;
          let tries = 0;
          do {
            splashX[i] = cx + (Math.random() - 0.5) * 22;
            splashZ[i] = cz + (Math.random() - 0.5) * 22;
            tries++;
          } while (isSplashBlocked(splashX[i], splashZ[i]) && tries < 4);
          splashY[i] = isSplashBlocked(splashX[i], splashZ[i]) ? -10 : 0.04;
        }
        const t = splashAge[i] / 0.42;
        const vis = i < activeSplash && splashY[i] > -1;
        _dummyObj.position.set(splashX[i], splashY[i], splashZ[i]);
        _dummyObj.rotation.set(0, 0, 0);
        const sc = vis ? 0.5 + t * 2.2 : 0;
        _dummyObj.scale.set(sc, 1, sc);
        _dummyObj.updateMatrix();
        splashMesh.setMatrixAt(i, _dummyObj.matrix);
        _tmpColor.copy(splashBase).multiplyScalar(vis ? (1 - t) * 0.9 : 0);
        splashMesh.setColorAt(i, _tmpColor);
      }
      splashMesh.instanceMatrix.needsUpdate = true;
      if (splashMesh.instanceColor) splashMesh.instanceColor.needsUpdate = true;
    }
  }

  function setQuality(tier: ResolvedQuality): void {
    worldUniforms.uQuality.value = tier === 'high' ? 2 : tier === 'medium' ? 1 : 0;
    lampCones.mesh.visible = tier !== 'low';
    harbourMist.mesh.visible = tier !== 'low';
    detailGroup.visible = tier !== 'low';
    applyShadowQuality(tier);
  }

  return {
    root,
    update,
    setQuality,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of localTextures) t.dispose();
      for (const im of instancedMeshes) im.dispose();
      bobLoader.dispose();
      lampCones.dispose();
      harbourMist.dispose();
    },
  };
}
