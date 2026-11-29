import * as THREE from 'three';
import type { SimulationState, WorldDef } from '../world/types';
import type { ProceduralTextureSet } from './textures';
import { getFoodScentRange } from '../game/stealth';

export interface TownVisual {
  root: THREE.Group;
  update: (
    state: SimulationState,
    time: number,
    dt: number,
    rainParticlesEnabled: boolean
  ) => void;
  dispose: () => void;
}

const RAIN_COUNT = 380;

// Module-scope scratch objects to guarantee zero per-frame GC allocations
const _dummyObj = new THREE.Object3D();
const _skyDry = new THREE.Color(0x1b2b42);
const _skyWarning = new THREE.Color(0x162235);
const _skyStorm = new THREE.Color(0x0f1826);
const _skyClearing = new THREE.Color(0x213550);
const _tmpColor = new THREE.Color();

export function createTownVisual(
  scene: THREE.Scene,
  world: WorldDef,
  tex: ProceduralTextureSet,
  isSoftwareGl: boolean
): TownVisual {
  const root = new THREE.Group();
  root.name = 'HarbourTownRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // ========================================================
  // LIGHTING RIG (Warm/Cool twilight contrast, 1 shadow caster on GPU)
  // ========================================================
  scene.background = _skyDry.clone();
  scene.fog = new THREE.FogExp2(0x131e30, 0.0145);

  const hemiLight = new THREE.HemisphereLight(0x5277a8, 0x131a26, 0.72);
  hemiLight.position.set(0, 30, 0);
  root.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0x9fc0e6, 0.92);
  keyLight.position.set(16, 26, 14);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 75;
    keyLight.shadow.camera.left = -26;
    keyLight.shadow.camera.right = 26;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -24;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  root.add(keyLight);

  // Warm rim fill from harbour twilight glow
  const rimLight = new THREE.DirectionalLight(0xf29f5e, 0.48);
  rimLight.position.set(-18, 12, -24);
  root.add(rimLight);

  // ========================================================
  // SHARED PBR MATERIALS
  // ========================================================
  const brickMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.brickMap,
      bumpMap: tex.brickBump,
      bumpScale: 0.04,
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const brickFadeMat = trackMat(brickMat.clone());
  brickFadeMat.transparent = true;

  const blueSidingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.clapboardBlueMap,
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const sageSidingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.clapboardSageMap,
      roughness: 0.76,
      metalness: 0.04,
    })
  );
  const garageWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.weatheredWoodMap,
      roughness: 0.86,
      metalness: 0.03,
    })
  );
  const garageFadeMat = trackMat(garageWoodMat.clone());
  garageFadeMat.transparent = true;

  const shingleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.shingleRoofMap,
      roughness: 0.76,
      metalness: 0.06,
    })
  );
  const shingleFadeGarageMat = trackMat(shingleMat.clone());
  shingleFadeGarageMat.transparent = true;
  const shingleFadeStoreMat = trackMat(shingleMat.clone());
  shingleFadeStoreMat.transparent = true;
  const shingleFadePorchMat = trackMat(shingleMat.clone());
  shingleFadePorchMat.transparent = true;

  const porchWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8e7257,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const porchFadeMat = trackMat(porchWoodMat.clone());
  porchFadeMat.transparent = true;

  const trimWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd8d3c9, roughness: 0.65 })
  );
  const picketMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd6d1c7, roughness: 0.72 })
  );
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.84 })
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.35, metalness: 0.65 })
  );
  const dumpsterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2a5452, roughness: 0.62, metalness: 0.28 })
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8f663e, roughness: 0.82 })
  );
  const redCrateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x912d2c, roughness: 0.52 })
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x555e6a, roughness: 0.78 })
  );
  const puddleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x18273c,
      roughness: 0.05,
      metalness: 0.58,
      transparent: true,
      opacity: 0.8,
    })
  );
  const shopWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.shopWindowMap,
      emissive: 0xffa640,
      emissiveMap: tex.shopWindowMap,
      emissiveIntensity: 1.28,
      roughness: 0.16,
    })
  );
  const warmWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.warmWindowMap,
      emissive: 0xffa23b,
      emissiveMap: tex.warmWindowMap,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    })
  );

  // Helper to build authentic Nova Scotia pitched gable roofs (triangular gable prism + overhanging eaves)
  function createGableRoof(
    spanX: number,
    lengthZ: number,
    ridgeH: number,
    gableMat: THREE.Material,
    roofMat: THREE.Material,
    rotateQuarter = false
  ): THREE.Group {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    const half = spanX / 2;
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(0, ridgeH);
    shape.closePath();

    const prismGeo = trackGeo(
      new THREE.ExtrudeGeometry(shape, { depth: lengthZ, bevelEnabled: false })
    );
    prismGeo.translate(0, 0, -lengthZ / 2);
    const prism = new THREE.Mesh(prismGeo, gableMat);
    prism.castShadow = true;
    prism.receiveShadow = true;
    g.add(prism);

    const slopeLen = Math.hypot(half + 0.35, ridgeH + 0.15);
    const slopeAngle = Math.atan2(ridgeH, half);
    const roofLenZ = lengthZ + 0.6;
    const slabGeo = trackGeo(new THREE.BoxGeometry(slopeLen, 0.14, roofLenZ));

    const leftSlab = new THREE.Mesh(slabGeo, roofMat);
    leftSlab.position.set(-half / 2 - 0.08, ridgeH / 2 + 0.06, 0);
    leftSlab.rotation.z = slopeAngle;
    leftSlab.castShadow = true;
    g.add(leftSlab);

    const rightSlab = new THREE.Mesh(slabGeo, roofMat);
    rightSlab.position.set(half / 2 + 0.08, ridgeH / 2 + 0.06, 0);
    rightSlab.rotation.z = -slopeAngle;
    rightSlab.castShadow = true;
    g.add(rightSlab);

    if (rotateQuarter) {
      g.rotation.y = Math.PI / 2;
    }
    return g;
  }

  // Helper to place a solid box centered at (min+max)/2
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
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  }

  // ========================================================
  // 1. GROUND PLANES, STREET, GRAVEL LOT, YARDS & HARBOUR WATER
  // ========================================================
  // Deep base coastal ground extending far beyond playable zone
  const baseTerrain = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(130, 110)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x252d39,
        roughness: 0.88,
      })
    )
  );
  baseTerrain.rotation.x = -Math.PI / 2;
  baseTerrain.position.set(0, -0.04, 2);
  baseTerrain.receiveShadow = true;
  root.add(baseTerrain);

  // Wet asphalt street + loading alley
  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.asphaltMap,
      roughnessMap: tex.asphaltRoughness,
      roughness: 0.56,
      metalness: 0.14,
    })
  );
  const streetMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(86, 13)), asphaltMat);
  streetMesh.rotation.x = -Math.PI / 2;
  streetMesh.position.set(0, 0.0, 14.2);
  streetMesh.receiveShadow = true;
  root.add(streetMesh);

  const alleyMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.8, 17)), asphaltMat);
  alleyMesh.rotation.x = -Math.PI / 2;
  alleyMesh.position.set(-0.2, 0.006, 2.0);
  alleyMesh.receiveShadow = true;
  root.add(alleyMesh);

  // Sidewalk curb along street edge (y = 0.025 so no Z-fighting)
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b525e, roughness: 0.72 })
  );
  addBox(root, 12.5, 0.06, 2.4, -8.5, 0.015, 8.2, sidewalkMat, false, true);
  addBox(root, 18.0, 0.06, 1.4, 11.8, 0.015, 8.9, sidewalkMat, false, true);
  // Storm drain grate in street gutter
  addBox(root, 0.9, 0.03, 0.55, -0.4, 0.016, 11.8, darkMetalMat, false, true);

  // Gravel lot surrounding Old Garage & north lane
  const gravelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.gravelMap,
      roughness: 0.88,
    })
  );
  const gravelMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(36, 15.5)), gravelMat);
  gravelMesh.rotation.x = -Math.PI / 2;
  gravelMesh.position.set(-1.5, 0.008, -10.8);
  gravelMesh.receiveShadow = true;
  root.add(gravelMesh);

  // Grass lawns for Blue House & Second House yards
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.grassMap,
      roughness: 0.92,
    })
  );
  const yardMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(18.5, 19.0)), grassMat);
  yardMesh.rotation.x = -Math.PI / 2;
  yardMesh.position.set(12.2, 0.01, -0.5);
  yardMesh.receiveShadow = true;
  root.add(yardMesh);

  // Stone stepping stones in Blue House front yard
  const stepStones: [number, number][] = [
    [6.0, 7.6],
    [5.8, 6.4],
    [4.8, 5.4],
    [4.2, 4.4],
    [4.0, 3.3],
  ];
  for (const [sx, sz] of stepStones) {
    const stone = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.46, 0.04, 10)), stoneMat);
    stone.position.set(sx, 0.025, sz);
    stone.receiveShadow = true;
    root.add(stone);
  }

  // Glossy wet asphalt puddles (intensify during storm!)
  const puddleCoords: [number, number, number, number][] = [
    [-0.6, 8.6, 1.8, 1.1],
    [-1.1, 4.2, 1.3, 0.9],
    [0.5, -4.8, 1.6, 1.0],
    [-4.8, -7.2, 1.9, 1.2],
    [-8.5, 9.8, 1.5, 0.85],
    [1.1, 10.6, 1.4, 0.9],
  ];
  for (const [px, pz, rx, rz] of puddleCoords) {
    const puddle = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1, 18)), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.scale.set(rx, rz, 1);
    puddle.position.set(px, 0.019, pz);
    root.add(puddle);
  }

  // Nova Scotia Harbour Water & Wooden Wharf/Pier beyond north boundary (z < -17.5)
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x182b44,
      roughness: 0.16,
      metalness: 0.38,
      emissive: 0x0b1628,
      emissiveIntensity: 0.4,
    })
  );
  const harbourWater = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(150, 70)), waterMat);
  harbourWater.rotation.x = -Math.PI / 2;
  harbourWater.position.set(0, -0.45, -52);
  root.add(harbourWater);

  // Harbour seawall / timber bulkhead along z = -17.3
  addBox(root, 68, 0.8, 0.8, 0, -0.25, -17.4, timberMat, false, true);
  // Pier pilings & small wooden wharf deck
  addBox(root, 3.6, 0.25, 6.2, 3.2, -0.05, -20.4, timberMat, true, true);
  const pilingPositions: [number, number][] = [
    [1.6, -18.2],
    [4.8, -18.2],
    [1.6, -23.0],
    [4.8, -23.0],
    [-1.5, -18.0],
    [-6.0, -18.0],
    [9.0, -18.0],
  ];
  const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 1.45, 8));
  for (const [px, pz] of pilingPositions) {
    const p = new THREE.Mesh(pilingGeo, timberMat);
    p.position.set(px, 0.25, pz);
    p.castShadow = true;
    root.add(p);
  }

  // Composite Fishing Trawler moored in the harbour (gently bobs!)
  const boatGroup = new THREE.Group();
  boatGroup.position.set(8.5, -0.25, -24.5);
  boatGroup.rotation.y = -0.35;
  root.add(boatGroup);
  const boatHullMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa13533, roughness: 0.55 }));
  const boatDeckMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xddd7cb, roughness: 0.65 }));
  addBox(boatGroup, 2.2, 0.85, 5.4, 0, 0.25, 0, boatHullMat, true, true);
  addBox(boatGroup, 2.0, 0.25, 5.1, 0, 0.72, 0, boatDeckMat, true, true);
  addBox(boatGroup, 1.4, 1.2, 1.8, 0, 1.35, -0.8, boatDeckMat, true, true);
  addBox(boatGroup, 1.1, 0.5, 0.1, 0, 1.45, 0.12, warmWindowMat, false, false);
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 8)), trimWhiteMat);
  mast.position.set(0, 2.5, 0.6);
  boatGroup.add(mast);

  // Distant coastal spruce headland across the harbour
  const headlandMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x142030, roughness: 0.95 }));
  const headland = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(110, 5.5, 12)), headlandMat);
  headland.position.set(-5, 1.8, -56);
  root.add(headland);
  const spruceGeo = trackGeo(new THREE.ConeGeometry(1.5, 5.2, 6));
  for (let i = -24; i <= 24; i += 3) {
    const tree = new THREE.Mesh(spruceGeo, headlandMat);
    const jitter = Math.sin(i * 3.1) * 1.4;
    tree.position.set(i * 1.9, 4.8 + (i % 2) * 0.8, -51 + jitter);
    root.add(tree);
  }

  // ========================================================
  // 2. OLD GARAGE (x: -11.5..-3.5, z: -16.0..-10.0) — Enterable with roof/front fade
  // ========================================================
  const garageFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.6, 5.6)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.88 }))
  );
  garageFloor.rotation.x = -Math.PI / 2;
  garageFloor.position.set(-7.5, 0.02, -13.0);
  garageFloor.receiveShadow = true;
  root.add(garageFloor);

  // Permanent back & left walls (always solid)
  addBox(root, 8.0, 3.2, 0.4, -7.5, 1.6, -15.8, garageWoodMat);
  addBox(root, 0.4, 3.2, 6.0, -11.3, 1.6, -13.0, garageWoodMat);
  // Workbench inside
  addBox(root, 1.15, 0.88, 3.1, -10.4, 0.44, -13.8, timberMat);
  // Glowing warm bulb inside garage over Bed A
  const garageBedLamp = new THREE.PointLight(0xffb563, 1.8, 7.5, 1.8);
  garageBedLamp.position.set(-7.4, 2.3, -13.2);
  root.add(garageBedLamp);

  // Old Garage Bed A visual (cozy folded quilt + wooden pallet)
  const bedGarageGroup = new THREE.Group();
  bedGarageGroup.position.set(-7.6, 0.03, -13.2);
  root.add(bedGarageGroup);
  addBox(bedGarageGroup, 1.35, 0.1, 1.05, 0, 0.05, 0, timberMat, true, true);
  const quiltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b4e3c, roughness: 0.9 }));
  const blanketMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd6a662, roughness: 0.88 }));
  addBox(bedGarageGroup, 1.1, 0.14, 0.85, 0, 0.14, 0, quiltMat, true, true);
  addBox(bedGarageGroup, 0.65, 0.12, 0.6, 0.12, 0.21, -0.05, blanketMat, true, true);

  // Fadeable Garage shell (south barn-door front wall, east siding wall with cat gap, pitched gable roof)
  const garageFadeGroup = new THREE.Group();
  root.add(garageFadeGroup);
  // South barn-door wall + warm upper transom windows
  addBox(garageFadeGroup, 8.0, 3.2, 0.4, -7.5, 1.6, -10.2, garageFadeMat);
  addBox(garageFadeGroup, 2.2, 0.65, 0.1, -8.8, 2.5, -9.98, warmWindowMat, false, false);
  addBox(garageFadeGroup, 2.2, 0.65, 0.1, -6.2, 2.5, -9.98, warmWindowMat, false, false);
  // Barn door X-trim
  addBox(garageFadeGroup, 0.12, 2.2, 0.08, -7.5, 1.1, -9.97, trimWhiteMat, false, false);
  // East wall with permanent broken-plank siding cat gap (z: -13.9..-12.5, clearance 0.58m!)
  addBox(garageFadeGroup, 0.4, 3.2, 2.1, -3.7, 1.6, -14.95, garageFadeMat);
  addBox(garageFadeGroup, 0.4, 3.2, 2.5, -3.7, 1.6, -11.25, garageFadeMat);
  addBox(garageFadeGroup, 0.4, 2.6, 1.4, -3.7, 1.9, -13.2, garageFadeMat);
  // Warm subtle glow strip right inside the cat gap threshold so player spots the opening immediately!
  const gapGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.42 })
  );
  const garageGapMarker = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.1, 1.3)), gapGlowMat);
  garageGapMarker.rotation.x = -Math.PI / 2;
  garageGapMarker.position.set(-3.55, 0.028, -13.2);
  root.add(garageGapMarker);

  // Authentic Nova Scotia gable pitched roof on Old Garage
  const garageRoof = createGableRoof(8.1, 6.1, 2.0, garageFadeMat, shingleFadeGarageMat, false);
  garageRoof.position.set(-7.5, 3.2, -13.0);
  garageFadeGroup.add(garageRoof);

  // ========================================================
  // 3. CORNER STORE (x: -13.5..-3.0, z: -3.2..+7.6)
  // ========================================================
  // Solid front retail block (z: +4.4..+7.6) & west solid back block (x: -13.5..-10.2)
  addBox(root, 10.5, 4.5, 3.2, -8.25, 2.25, 6.0, brickMat);
  addBox(root, 3.3, 4.5, 7.6, -11.85, 2.25, 0.6, brickMat);
  // Roof parapet & rooftop HVAC / vent pipes (permanent over retail front)
  addBox(root, 10.7, 0.28, 3.4, -8.25, 4.55, 6.0, stoneMat);
  addBox(root, 1.35, 1.05, 1.15, -10.4, 5.05, 5.8, darkMetalMat);
  const pipe1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 1.4, 8)), darkMetalMat);
  pipe1.position.set(-7.2, 5.2, 6.2);
  root.add(pipe1);

  // Storefront glowing shop windows & striped red-and-white awning (+Z street face)
  addBox(root, 3.6, 2.1, 0.12, -10.8, 1.75, 7.62, shopWindowMat, false, false);
  addBox(root, 3.6, 2.1, 0.12, -6.2, 1.75, 7.62, shopWindowMat, false, false);
  // Red & white striped awning
  const storefrontAwningMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.awningStripeMap,
      roughness: 0.72,
    })
  );
  const storefrontAwning = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.0, 0.14, 2.0)),
    storefrontAwningMat
  );
  storefrontAwning.position.set(-8.2, 3.08, 8.45);
  storefrontAwning.rotation.x = 0.28;
  storefrontAwning.castShadow = true;
  root.add(storefrontAwning);

  // Wooden planter with purple-blue hydrangeas in front of storefront
  addBox(root, 2.0, 0.55, 0.7, -8.4, 0.28, 8.05, crateMat);
  const bushMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x264433, roughness: 0.9 }));
  const hydrangeaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6c72b8, roughness: 0.78 }));
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 8, 8)), i % 2 === 0 ? hydrangeaMat : bushMat);
    f.position.set(-9.0 + i * 0.42, 0.68 + (i % 2) * 0.08, 8.05);
    root.add(f);
  }

  // Stockroom interior floor & shelves
  const stockFloor = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(7.2, 7.4)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x453b34, roughness: 0.85 }))
  );
  stockFloor.rotation.x = -Math.PI / 2;
  stockFloor.position.set(-6.6, 0.022, 0.6);
  stockFloor.receiveShadow = true;
  root.add(stockFloor);
  // Interior shelving unit
  addBox(root, 1.25, 2.1, 4.3, -9.15, 1.05, 0.4, timberMat);
  addBox(root, 0.8, 0.55, 0.7, -9.1, 1.5, -0.8, crateMat);
  addBox(root, 0.8, 0.55, 0.7, -9.1, 1.5, 0.6, crateMat);

  // Stockroom north wall (permanent, with cat-only back vent exit at x: -6.9..-5.5!)
  addBox(root, 3.3, 4.5, 0.4, -8.55, 2.25, -3.0, brickMat);
  addBox(root, 2.5, 4.5, 0.4, -4.25, 2.25, -3.0, brickMat);
  addBox(root, 1.4, 3.92, 0.4, -6.2, 2.52, -3.0, brickMat);
  // Visible cat-only exit frame & moonlight spill inside stockroom
  addBox(root, 1.48, 0.08, 0.48, -6.2, 0.58, -3.0, darkMetalMat, false, false);
  const exitSpillMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x7cb0e8, transparent: true, opacity: 0.36 })
  );
  const exitSpill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.3, 1.3)), exitSpillMat);
  exitSpill.rotation.x = -Math.PI / 2;
  exitSpill.position.set(-6.2, 0.03, -2.55);
  root.add(exitSpill);

  // Stockroom fadeable roof & east alley wall (fades when cat enters stockroom!)
  const stockFadeGroup = new THREE.Group();
  root.add(stockFadeGroup);
  addBox(stockFadeGroup, 0.4, 4.5, 5.9, -3.2, 2.25, -0.25, brickFadeMat);
  addBox(stockFadeGroup, 0.4, 4.5, 0.35, -3.2, 2.25, 4.25, brickFadeMat);
  addBox(stockFadeGroup, 0.4, 2.15, 1.4, -3.2, 3.42, 3.4, brickFadeMat);
  // Stockroom roof slab
  addBox(stockFadeGroup, 7.3, 0.3, 7.6, -6.65, 4.45, 0.6, shingleFadeStoreMat);

  // Hinged Service Door leaf (pivots shut at 2:30!)
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-3.12, 0, 2.72);
  root.add(doorPivot);
  const doorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f6860, roughness: 0.68 }));
  const doorLeaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 2.32, 1.34)), doorMat);
  doorLeaf.position.set(0, 1.16, 0.67);
  doorLeaf.castShadow = true;
  doorPivot.add(doorLeaf);
  // Door window grate
  const doorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.52, 0.46)), warmWindowMat);
  doorGlass.position.set(0, 1.65, 0.67);
  doorPivot.add(doorGlass);

  // Gooseneck wall lamp fixture above service door
  const lampBracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.08, 0.08)), darkMetalMat);
  lampBracket.position.set(-2.65, 3.22, 3.4);
  root.add(lampBracket);
  const lampShade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 0.22, 12)), darkMetalMat);
  lampShade.position.set(-2.35, 3.1, 3.4);
  root.add(lampShade);
  const serviceBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffdf99,
      emissive: 0xffb347,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    })
  );
  const serviceBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.1, 8, 8)), serviceBulbMat);
  serviceBulb.position.set(-2.35, 2.98, 3.4);
  root.add(serviceBulb);

  // Timber Loading Bay Awning (rain cover over crates along alley: x: -3.0..+0.2, z: -3.4..+0.4)
  const loadingRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.35, 0.14, 4.1)),
    shingleMat
  );
  loadingRoof.position.set(-1.45, 2.9, -1.55);
  loadingRoof.rotation.z = -0.22;
  loadingRoof.castShadow = true;
  root.add(loadingRoof);
  // Awning timber support posts
  addBox(root, 0.16, 2.55, 0.16, 0.05, 1.28, 0.32, timberMat);
  addBox(root, 0.16, 2.55, 0.16, 0.05, 1.28, -3.42, timberMat);

  // Rusted Teal Dumpster (x: -2.95..-1.35, z: 0.55..1.95)
  const dumpsterGroup = new THREE.Group();
  dumpsterGroup.position.set(-2.15, 0, 1.25);
  root.add(dumpsterGroup);
  addBox(dumpsterGroup, 1.56, 1.18, 1.34, 0, 0.59, 0, dumpsterMat);
  const dumpLid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.64, 0.12, 1.42)), darkMetalMat);
  dumpLid.position.set(0, 1.24, 0);
  dumpLid.rotation.z = -0.14;
  dumpLid.castShadow = true;
  dumpsterGroup.add(dumpLid);

  // Crates & Lobster Trap south of service door (z: 4.65..6.25)
  addBox(root, 1.05, 0.95, 0.9, -2.4, 0.48, 5.15, crateMat);
  addBox(root, 0.72, 0.42, 0.55, -2.25, 0.21, 5.95, redCrateMat);
  addBox(root, 0.68, 0.42, 0.55, -2.25, 0.63, 5.95, redCrateMat);

  // Jump Route #1: Loading Bay Crates & Elevated Ledge
  addBox(root, 1.15, 0.65, 0.95, -2.35, 0.325, -0.25, crateMat);
  addBox(root, 1.18, 1.25, 1.55, -2.35, 0.625, -1.65, timberMat);
  addBox(root, 1.15, 0.65, 0.95, -2.35, 0.325, -3.05, crateMat);

  // ========================================================
  // 4. PARKED BLUE HATCHBACK CAR (x: -6.8..-2.2, z: 9.6..11.5)
  // Chassis floats cleanly at y=0.48 above street so cat crawls right underneath!
  // ========================================================
  const carGroup = new THREE.Group();
  carGroup.position.set(-4.5, 0, 10.55);
  root.add(carGroup);
  const carPaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x264166,
      roughness: 0.24,
      metalness: 0.45,
    })
  );
  const carGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x162233,
      roughness: 0.12,
      metalness: 0.6,
    })
  );
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.85 }));
  const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e98a6, roughness: 0.3, metalness: 0.75 }));
  const headLightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xffe8b5, emissive: 0xffd27d, emissiveIntensity: 0.5, roughness: 0.15 })
  );
  const tailLightMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb82e2a, emissive: 0x99201c, emissiveIntensity: 0.45, roughness: 0.2 })
  );

  // Lower chassis body (starts at y=0.48!)
  addBox(carGroup, 4.45, 0.66, 1.82, 0, 0.81, 0, carPaintMat);
  // Cabin greenhouse
  addBox(carGroup, 2.35, 0.62, 1.62, -0.25, 1.42, 0, carPaintMat);
  // Windows
  addBox(carGroup, 2.15, 0.44, 1.66, -0.25, 1.44, 0, carGlassMat, false, false);
  addBox(carGroup, 2.4, 0.42, 1.44, -0.25, 1.44, 0, carGlassMat, false, false);
  // Headlights & taillights
  addBox(carGroup, 0.08, 0.2, 0.34, 2.24, 0.86, -0.62, headLightMat, false, false);
  addBox(carGroup, 0.08, 0.2, 0.34, 2.24, 0.86, 0.62, headLightMat, false, false);
  addBox(carGroup, 0.08, 0.22, 0.34, -2.24, 0.88, -0.62, tailLightMat, false, false);
  addBox(carGroup, 0.08, 0.22, 0.34, -2.24, 0.88, 0.62, tailLightMat, false, false);

  // 4 Wheels matching collision coordinates
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 10));
  const wheelOffsets: [number, number][] = [
    [-1.5, -0.82],
    [-1.5, 0.82],
    [1.5, -0.82],
    [1.5, 0.82],
  ];
  for (const [wx, wz] of wheelOffsets) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.rotation.x = Math.PI / 2;
    w.position.set(wx, 0.36, wz);
    w.castShadow = true;
    carGroup.add(w);
    const hub = new THREE.Mesh(hubGeo, rimMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 0.36, wz);
    carGroup.add(hub);
  }

  // ========================================================
  // 5. BLUE HOUSE & PORCH CRAWLSPACE (x: 7.5..15.0, z: -3.5..+5.5)
  // ========================================================
  addBox(root, 7.5, 5.2, 9.0, 11.25, 2.6, 1.0, blueSidingMat);
  // White corner trim boards
  addBox(root, 0.16, 5.2, 0.16, 7.52, 2.6, 5.48, trimWhiteMat);
  addBox(root, 0.16, 5.2, 0.16, 14.98, 2.6, 5.48, trimWhiteMat);
  addBox(root, 0.16, 5.2, 0.16, 7.52, 2.6, -3.48, trimWhiteMat);
  // Warm cottage windows on south & west faces
  addBox(root, 1.5, 1.75, 0.12, 10.6, 2.3, 5.52, warmWindowMat, false, false);
  addBox(root, 1.5, 1.75, 0.12, 13.1, 2.3, 5.52, warmWindowMat, false, false);
  addBox(root, 0.12, 1.55, 1.25, 7.48, 2.25, 1.4, warmWindowMat, false, false);
  addBox(root, 0.12, 1.55, 1.25, 7.48, 2.25, 3.8, warmWindowMat, false, false);
  // Authentic Nova Scotia gable pitched roof + brick chimney on Blue House
  const blueRoof = createGableRoof(7.6, 9.1, 2.7, blueSidingMat, shingleMat, false);
  blueRoof.position.set(11.25, 5.2, 1.0);
  root.add(blueRoof);
  addBox(root, 0.9, 2.6, 0.9, 13.2, 6.7, -0.6, brickMat);

  // Back steps beside Food B
  addBox(root, 2.2, 0.42, 0.85, 11.3, 0.21, -3.92, porchWoodMat);

  // Porch Crawlspace Bed B (cozy sheltered wool blanket tucked under porch at 6.3, 2.6)
  const bedPorchGroup = new THREE.Group();
  bedPorchGroup.position.set(6.3, 0.03, 2.6);
  root.add(bedPorchGroup);
  addBox(bedPorchGroup, 1.2, 0.09, 0.95, 0, 0.045, 0, timberMat, false, true);
  addBox(bedPorchGroup, 0.98, 0.13, 0.78, 0, 0.12, 0, blanketMat, false, true);
  addBox(bedPorchGroup, 0.55, 0.1, 0.5, -0.1, 0.18, 0.06, quiltMat, false, true);
  // Subtle warm crawlspace indicator floor glow
  const porchGlow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.8, 1.8)), gapGlowMat);
  porchGlow.rotation.x = -Math.PI / 2;
  porchGlow.position.set(6.3, 0.025, 2.6);
  root.add(porchGlow);

  // Permanent porch steps (west center) & posts
  addBox(root, 0.9, 0.55, 1.55, 4.62, 0.275, 2.7, porchWoodMat);
  addBox(root, 0.22, 3.05, 0.22, 5.12, 1.52, 0.32, trimWhiteMat);
  addBox(root, 0.22, 3.05, 0.22, 5.12, 1.52, 5.08, trimWhiteMat);

  // Fadeable Porch Deck, Railing & Porch Roof (fades when cat enters crawlspace!)
  const porchFadeGroup = new THREE.Group();
  root.add(porchFadeGroup);
  addBox(porchFadeGroup, 2.55, 0.18, 5.0, 6.25, 0.71, 2.7, porchFadeMat);
  // White porch railings
  addBox(porchFadeGroup, 0.1, 0.78, 1.6, 5.12, 1.18, 1.1, porchFadeMat);
  addBox(porchFadeGroup, 0.1, 0.78, 1.5, 5.12, 1.18, 4.3, porchFadeMat);
  // Sloped porch roof
  const porchRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.9, 0.16, 5.4)),
    shingleFadePorchMat
  );
  porchRoof.position.set(6.2, 3.15, 2.7);
  porchRoof.rotation.z = 0.22;
  porchRoof.castShadow = true;
  porchFadeGroup.add(porchRoof);
  // Porch lantern globe
  const porchLantern = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.14, 8, 8)),
    serviceBulbMat
  );
  porchLantern.position.set(5.4, 2.68, 2.7);
  porchFadeGroup.add(porchLantern);

  // ========================================================
  // 6. WHITE PICKET FENCE & GARDEN SHRUBS
  // ========================================================
  function buildPicketSegment(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    height: number
  ): void {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const segGroup = new THREE.Group();
    segGroup.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    segGroup.rotation.y = angle;
    root.add(segGroup);

    // Horizontal rails
    addBox(segGroup, 0.08, 0.08, len, 0, height * 0.3, 0, picketMat, false, true);
    addBox(segGroup, 0.08, 0.08, len, 0, height * 0.76, 0, picketMat, false, true);
    // Vertical pickets spaced every 0.28m
    const count = Math.max(2, Math.floor(len / 0.28));
    for (let i = 0; i <= count; i++) {
      const zOff = -len / 2 + (i / count) * len;
      addBox(segGroup, 0.06, height, 0.14, 0, height / 2, zOff, picketMat, true, true);
    }
  }

  // Alley picket fence with Low Jump Section (z: -0.2..1.6) & Broken Cat Gap (z: 4.8..6.0)
  buildPicketSegment(2.8, -3.4, 2.8, -0.2, 1.15);
  buildPicketSegment(2.8, -0.2, 2.8, 1.6, 0.72); // Low fence jumpable perch!
  buildPicketSegment(2.8, 1.6, 2.8, 4.8, 1.15);
  buildPicketSegment(2.8, 6.0, 2.8, 8.4, 1.15);
  // Street front fence
  buildPicketSegment(2.8, 8.4, 5.2, 8.4, 1.15);
  buildPicketSegment(6.8, 8.4, 14.8, 8.4, 1.15);
  // Backyard north fences
  buildPicketSegment(6.6, -9.45, 14.8, -9.45, 1.15);
  buildPicketSegment(17.5, -9.45, 20.5, -9.45, 1.15);

  // Decorative berry shrubs around Blue House yard
  const berryMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb63932, roughness: 0.5 }));
  const shrubPositions: [number, number][] = [
    [3.6, 7.6],
    [8.2, 7.5],
    [13.8, 7.2],
    [3.8, -2.4],
    [14.4, -7.8],
  ];
  for (const [bx, bz] of shrubPositions) {
    const s = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.55, 1)), bushMat);
    s.position.set(bx, 0.36, bz);
    s.scale.set(1.15, 0.85, 1.05);
    s.castShadow = true;
    root.add(s);
    for (let b = 0; b < 3; b++) {
      const berry = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 6, 6)), berryMat);
      berry.position.set(bx + (b - 1) * 0.22, 0.55 + (b % 2) * 0.12, bz + 0.35);
      root.add(berry);
    }
  }

  // ========================================================
  // 7. SECOND HOUSE & COVERED SIDE PASSAGE (x: 15.0..21.0)
  // ========================================================
  addBox(root, 3.6, 4.8, 9.0, 19.3, 2.4, 2.0, sageSidingMat);
  addBox(root, 1.3, 1.5, 0.12, 19.2, 2.3, 6.52, warmWindowMat, false, false);
  const secondRoof = createGableRoof(3.8, 9.1, 1.9, sageSidingMat, shingleMat, false);
  secondRoof.position.set(19.3, 4.8, 2.0);
  root.add(secondRoof);

  // Covered Side Passage timber lean-to roof between Blue House (15.0) & Second House (17.5)
  const passageRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.75, 0.15, 9.8)),
    shingleMat
  );
  passageRoof.position.set(16.25, 2.85, 1.4);
  passageRoof.rotation.z = -0.1;
  passageRoof.castShadow = true;
  root.add(passageRoof);
  // Warm passage lantern at south end so player notices the sheltered route
  const passageBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), serviceBulbMat);
  passageBulb.position.set(16.25, 2.6, 5.8);
  root.add(passageBulb);

  // ========================================================
  // 8. FOOD ITEMS (Remove cleanly when consumed)
  // ========================================================
  const foodMeshes = new Map<string, THREE.Group>();

  // Food A: Paper-wrapped deli/fish scrap beside Dumpster (-1.45, 0.05, 2.35)
  const foodAGroup = new THREE.Group();
  foodAGroup.position.set(-1.45, 0.02, 2.35);
  const paperWrap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.05, 0.36)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.9 }))
  );
  paperWrap.position.y = 0.025;
  foodAGroup.add(paperWrap);
  const fishScrap = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.08, 0.18, 6, 8)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe08e68,
        emissive: 0x6b2f16,
        emissiveIntensity: 0.35,
        roughness: 0.45,
      })
    )
  );
  fishScrap.rotation.z = Math.PI / 2;
  fishScrap.position.set(0, 0.09, 0);
  foodAGroup.add(fishScrap);
  root.add(foodAGroup);
  foodMeshes.set('food-store-scrap', foodAGroup);

  // Food B: Ceramic bowl by Blue House back steps (11.3, 0.05, -5.2)
  const foodBGroup = new THREE.Group();
  foodBGroup.position.set(11.3, 0.02, -5.2);
  const bowlRim = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 14)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x4b87ad, roughness: 0.28, metalness: 0.1 }))
  );
  bowlRim.position.y = 0.07;
  foodBGroup.add(bowlRim);
  const kibble = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9b5f32,
        emissive: 0x5c3012,
        emissiveIntensity: 0.35,
        roughness: 0.85,
      })
    )
  );
  kibble.position.y = 0.13;
  foodBGroup.add(kibble);
  root.add(foodBGroup);
  foodMeshes.set('food-yard-bowl', foodBGroup);

  // ========================================================
  // 9. SWITCHED WARM LAMPS (Linked to world.lamps schedule!)
  // ========================================================
  const lampEntries: {
    def: WorldDef['lamps'][number];
    light: THREE.PointLight;
    pool: THREE.Mesh;
    poolMat: THREE.MeshBasicMaterial;
  }[] = [];

  for (const lamp of world.lamps) {
    const pt = new THREE.PointLight(lamp.color, 0, lamp.radius * 2.1, 1.65);
    pt.position.set(lamp.x, lamp.y, lamp.z);
    root.add(pt);

    const poolMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: lamp.color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const pool = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(lamp.radius * 0.62, 24)), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(lamp.x, 0.024, lamp.z);
    root.add(pool);

    lampEntries.push({ def: lamp, light: pt, pool, poolMat });
  }

  // ========================================================
  // 10. AUTUMN MAPLE LEAVES (Pointed maple leaf silhouettes matching concept art)
  // ========================================================
  const leafCount = 95;
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.12);
  leafShape.lineTo(0.03, -0.04);
  leafShape.lineTo(0.13, -0.03);
  leafShape.lineTo(0.06, 0.03);
  leafShape.lineTo(0.1, 0.11);
  leafShape.lineTo(0.03, 0.07);
  leafShape.lineTo(0, 0.14);
  leafShape.lineTo(-0.03, 0.07);
  leafShape.lineTo(-0.1, 0.11);
  leafShape.lineTo(-0.06, 0.03);
  leafShape.lineTo(-0.13, -0.03);
  leafShape.lineTo(-0.03, -0.04);
  leafShape.closePath();
  const leafGeo = trackGeo(new THREE.ShapeGeometry(leafShape));
  leafGeo.rotateX(-Math.PI / 2);
  const leafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      side: THREE.DoubleSide,
    })
  );
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const leafColors = [new THREE.Color(0xc95a2b), new THREE.Color(0xb03c26), new THREE.Color(0xd98434)];
  for (let i = 0; i < leafCount; i++) {
    // Deterministic scatter along curb, alley edges, puddles & yards
    const t = i * 2.39996;
    const x = ((Math.sin(t * 1.7) * 0.5 + 0.5) * 32) - 14;
    const z = ((Math.cos(t * 2.3) * 0.5 + 0.5) * 24) - 12;
    _dummyObj.position.set(x, 0.026, z);
    _dummyObj.rotation.set(0, (i * 1.17) % (Math.PI * 2), 0);
    const s = 0.75 + (i % 5) * 0.14;
    _dummyObj.scale.set(s, 1, s);
    _dummyObj.updateMatrix();
    leafMesh.setMatrixAt(i, _dummyObj.matrix);
    leafMesh.setColorAt(i, leafColors[i % leafColors.length]);
  }
  leafMesh.instanceMatrix.needsUpdate = true;
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  leafMesh.computeBoundingSphere();
  root.add(leafMesh);

  // ========================================================
  // 11. SCENT WISPS (Visible while holding Sniff) & JUMP LANDING RING
  // ========================================================
  const scentGroup = new THREE.Group();
  root.add(scentGroup);
  const scentMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf7cf72,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const scentWispGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 8));
  const scentEntries: {
    foodId: string;
    isOutdoors: boolean;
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
      scentGroup.add(m);
      scentEntries.push({
        foodId: food.id,
        isOutdoors: food.isOutdoors,
        x: pt.x,
        z: pt.z,
        phase: idx * 0.85,
        mesh: m,
      });
    });
  }

  // Legal jump landing indicator ring
  const jumpRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x8ad4ff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const jumpRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.24, 0.36, 20)), jumpRingMat);
  jumpRing.rotation.x = -Math.PI / 2;
  jumpRing.visible = false;
  root.add(jumpRing);

  // ========================================================
  // 12. POOLED RAIN STREAKS (InstancedMesh, zero per-frame allocations)
  // ========================================================
  const rainGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.78, 4));
  const rainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9fc2e8,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  const rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  root.add(rainMesh);

  const rainX = new Float32Array(RAIN_COUNT);
  const rainY = new Float32Array(RAIN_COUNT);
  const rainZ = new Float32Array(RAIN_COUNT);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainX[i] = (Math.random() - 0.5) * 32;
    rainY[i] = Math.random() * 14;
    rainZ[i] = (Math.random() - 0.5) * 32;
    rainSpeed[i] = 11 + Math.random() * 5;
  }

  // Interior fade alpha state
  let garageShellAlpha = 1;
  let stockShellAlpha = 1;
  let porchShellAlpha = 1;
  let doorAngle = 1.35; // starts open

  scene.add(root);

  function update(
    state: SimulationState,
    time: number,
    dt: number,
    rainParticlesEnabled: boolean
  ): void {
    const damp = 1 - Math.exp(-8 * dt);

    // 1. Sky, Fog & Ambient weather mood
    const targetSky =
      state.weatherPhase === 'storm'
        ? _skyStorm
        : state.weatherPhase === 'warning'
        ? _skyWarning
        : state.weatherPhase === 'clearing'
        ? _skyClearing
        : _skyDry;

    if (scene.background instanceof THREE.Color) {
      scene.background.lerp(targetSky, 1 - Math.exp(-1.5 * dt));
    }
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(scene.background as THREE.Color);
      const targetDensity = state.weatherPhase === 'storm' ? 0.019 : 0.0135;
      scene.fog.density = THREE.MathUtils.lerp(scene.fog.density, targetDensity, 1 - Math.exp(-1.5 * dt));
    }

    const stormDim = state.weatherPhase === 'storm' ? 0.65 : state.weatherPhase === 'warning' ? 0.82 : 1.0;
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, 0.72 * stormDim, damp);
    keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, 0.92 * stormDim, damp);

    // Puddles glisten more during storm
    puddleMat.opacity = THREE.MathUtils.lerp(0.68, 0.94, state.rainIntensity);

    // 2. Switched Warm Lamps (synchronized 1:1 with simulation schedule)
    for (const entry of lampEntries) {
      const isOn = state.simTime >= entry.def.turnsOnAt;
      const targetIntensity = isOn ? entry.def.intensity * 8.5 : 0;
      const targetPoolOpacity = isOn ? 0.2 * entry.def.intensity : 0;
      entry.light.intensity = THREE.MathUtils.lerp(entry.light.intensity, targetIntensity, damp);
      entry.poolMat.opacity = THREE.MathUtils.lerp(entry.poolMat.opacity, targetPoolOpacity, damp);
    }

    // 3. Service Door animation (open -> smoothly swings closed at 2:30)
    const targetDoorAngle = state.doorsClosed['store-service-door'] ? 0 : 1.38;
    doorAngle = THREE.MathUtils.lerp(doorAngle, targetDoorAngle, 1 - Math.exp(-7 * dt));
    doorPivot.rotation.y = doorAngle;

    // 4. Roof & camera-facing shell fade when cat enters an interior volume
    const inGarage = state.cat.insideBuildings.includes('garage');
    const inStock = state.cat.insideBuildings.includes('stockroom');
    const inPorch = state.cat.insideBuildings.includes('porch');

    garageShellAlpha = THREE.MathUtils.lerp(garageShellAlpha, inGarage ? 0.12 : 1.0, damp);
    garageFadeMat.opacity = garageShellAlpha;
    shingleFadeGarageMat.opacity = garageShellAlpha;
    garageFadeGroup.visible = garageShellAlpha > 0.15;

    stockShellAlpha = THREE.MathUtils.lerp(stockShellAlpha, inStock ? 0.12 : 1.0, damp);
    brickFadeMat.opacity = stockShellAlpha;
    shingleFadeStoreMat.opacity = stockShellAlpha;
    stockFadeGroup.visible = stockShellAlpha > 0.15;

    porchShellAlpha = THREE.MathUtils.lerp(porchShellAlpha, inPorch ? 0.16 : 1.0, damp);
    porchFadeMat.opacity = porchShellAlpha;
    shingleFadePorchMat.opacity = porchShellAlpha;

    // 5. Food visibility (disappear once eaten)
    for (const [id, group] of foodMeshes.entries()) {
      group.visible = !state.needs.foodConsumedIds.includes(id);
    }

    // 6. Gentle harbour boat bobbing
    boatGroup.position.y = -0.25 + Math.sin(time * 1.35) * 0.08;
    boatGroup.rotation.z = Math.sin(time * 1.1) * 0.035;

    // 7. Food Scent Wisps while Sniff is held
    const showSniff = state.cat.sniffing && !state.cat.resting;
    for (const w of scentEntries) {
      if (!showSniff || state.needs.foodConsumedIds.includes(w.foodId)) {
        w.mesh.visible = false;
        continue;
      }
      const range = getFoodScentRange(w.isOutdoors, state.weatherPhase);
      const dist = Math.hypot(state.cat.x - w.x, state.cat.z - w.z);
      if (dist <= range) {
        w.mesh.visible = true;
        const drift = (time * 1.4 + w.phase) % 2.4;
        w.mesh.position.set(
          w.x + Math.sin(time * 2.5 + w.phase) * 0.18,
          0.32 + drift * 0.45,
          w.z + Math.cos(time * 2.1 + w.phase) * 0.18
        );
        const s = Math.sin((drift / 2.4) * Math.PI) * 1.15;
        w.mesh.scale.setScalar(Math.max(0.05, s));
      } else {
        w.mesh.visible = false;
      }
    }

    // 8. Jump Landing Indicator Ring
    if (state.interaction?.kind === 'jump' && !state.cat.jump.active) {
      jumpRing.visible = true;
      jumpRing.position.set(
        state.interaction.position.x,
        state.interaction.position.y + 0.035,
        state.interaction.position.z
      );
      const pulse = 1 + Math.sin(time * 5.0) * 0.08;
      jumpRing.scale.set(pulse, pulse, 1);
    } else {
      jumpRing.visible = false;
    }

    // 9. Pooled Rain Particles (zero allocations)
    const showRain = rainParticlesEnabled && state.rainIntensity > 0.04;
    rainMesh.visible = showRain;
    if (showRain) {
      rainMat.opacity = 0.18 + state.rainIntensity * 0.36;
      const activeCount = Math.floor(RAIN_COUNT * (0.25 + state.rainIntensity * 0.75));
      const windSkew = -0.14 - state.windIntensity * 0.14;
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
          rainX[i] = cx + (((i * 37) % 100) / 100 - 0.5) * 30;
          rainZ[i] = cz + (((i * 71) % 100) / 100 - 0.5) * 30;
        }
        _dummyObj.position.set(rainX[i], rainY[i], rainZ[i]);
        _dummyObj.rotation.set(0, 0, windSkew);
        _dummyObj.scale.set(1, 0.75 + state.rainIntensity * 0.5, 1);
        _dummyObj.updateMatrix();
        rainMesh.setMatrixAt(i, _dummyObj.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    }

    // Keep unused helper reference clean
    void _tmpColor;
  }

  return {
    root,
    update,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
