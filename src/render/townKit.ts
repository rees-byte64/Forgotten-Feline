import type * as THREE from 'three';
import type { SimulationState } from '../world/types';
import type { ProceduralTextureSet } from './textures';
import type { OccluderBox } from './occlusion';

/** Facing used by window / facade helpers. */
export type Face = '+z' | '-z' | '-x' | '+x';

/** Shared materials created once in createTownVisual and reused by district builders. */
export interface TownMaterials {
  brick: THREE.MeshStandardMaterial;
  blueSiding: THREE.MeshStandardMaterial;
  creamSiding: THREE.MeshStandardMaterial;
  shingle: THREE.MeshStandardMaterial;
  roofTar: THREE.MeshStandardMaterial;
  corrugated: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  trimWhite: THREE.MeshStandardMaterial;
  picket: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  darkTimber: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  enamelGreen: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  coping: THREE.MeshStandardMaterial;
  foundation: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  bulkhead: THREE.MeshStandardMaterial;
  door: THREE.MeshStandardMaterial;
  navyDoor: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  bush: THREE.MeshStandardMaterial;
  bushDark: THREE.MeshStandardMaterial;
  hydrangea: THREE.MeshStandardMaterial;
  hydrangeaPink: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  shopWindow: THREE.MeshStandardMaterial;
  warmWindow: THREE.MeshStandardMaterial;
  darkGlass: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  gutter: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  gravel: THREE.MeshStandardMaterial;
  grate: THREE.MeshStandardMaterial;
  hvac: THREE.MeshStandardMaterial;
  awning: THREE.MeshStandardMaterial;
  stepStone: THREE.MeshStandardMaterial;
}

export interface FadeRegistration {
  key: string;
  group: THREE.Object3D;
  /** Opacity the shell eases to while active */
  minAlpha: number;
  /** Optional per-frame target opacity override (takes precedence over minAlpha/isActive) */
  targetAlpha?: (state: SimulationState) => number;
  /** Hide the whole group once it is nearly transparent (interiors) */
  hideWhenFaded: boolean;
  /** With hideWhenFaded: only hide while this holds (otherwise a faded shell stays visible as a ghost) */
  hideIf?: (state: SimulationState) => boolean;
  isActive: (state: SimulationState) => boolean;
}

/**
 * An enterable building. Three containers, because a south-row building's street
 * front is its far (-Z) wall, which hides the cat on the sidewalk:
 *  - near:     +Z/+X walls, roof, everything above the eaves. Ghosts when it would hide the
 *              cat and while the cat is inside, and hides entirely only when inside.
 *  - far:      -Z/-X walls and street-side trim. Ghosts when it would hide the cat from
 *              outside; stays solid as the room's backdrop when the cat is inside.
 *  - contents: floor, wall lining, furniture. Visible only while the cat is inside.
 */
export interface InteriorRegistration {
  buildingId: string;
  near: THREE.Object3D;
  nearKey: string;
  far: THREE.Object3D;
  farKey: string;
  contents: THREE.Object3D;
  occluders: OccluderBox[];
  /** Inner room rectangle: rain streaks are suppressed below roofY inside it */
  inner: { minX: number; maxX: number; minZ: number; maxZ: number };
  roofY: number;
}

export interface SignOptions {
  fg: string;
  bg: string;
  /** Canvas pixel size; text is fitted to it */
  width?: number;
  height?: number;
  font?: string;
  border?: string;
}

/**
 * Builder toolkit handed to the Harbour Street district modules. Everything in
 * here is created inside createTownVisual, so geometry/material tracking,
 * world-scale UVs and static batching all behave exactly as for the original block.
 */
export interface TownKit {
  root: THREE.Group;
  tex: ProceduralTextureSet;
  mats: TownMaterials;

  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackInstanced: <T extends THREE.InstancedMesh>(m: T) => T;
  /** Standard material; `tile` (m) enables world-scale planar UVs on addBox */
  std: (p: THREE.MeshStandardMaterialParameters, tile?: number, swap?: boolean) => THREE.MeshStandardMaterial;
  additive: (color: number, map: THREE.Texture, opacity: number) => THREE.MeshBasicMaterial;
  worldUV: (g: THREE.BufferGeometry, tile: number, ox?: number, oy?: number, oz?: number, swap?: boolean) => THREE.BufferGeometry;

  addBox: (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow?: boolean,
    receiveShadow?: boolean
  ) => THREE.Mesh;
  addCyl: (
    parent: THREE.Object3D,
    rTop: number,
    rBot: number,
    h: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    seg?: number,
    castShadow?: boolean
  ) => THREE.Mesh;
  addPlane: (parent: THREE.Object3D, w: number, d: number, x: number, y: number, z: number, mat: THREE.Material, tile?: number) => THREE.Mesh;
  addAO: (x: number, z: number, w: number, d: number, y?: number, opacity?: number) => void;
  /** AO strip along the base of a +Z-facing wall from x1..x2 at z */
  addWallAO: (x1: number, z: number, x2: number, width?: number) => void;
  addCasedWindow: (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    face: Face,
    mat?: THREE.Material,
    trim?: THREE.Material
  ) => void;
  /** Gable roof with ridge along Z; returns an unpositioned group (set .position = origin) */
  createGableRoof: (
    spanX: number,
    lengthZ: number,
    ridgeH: number,
    gableMat: THREE.Material,
    roofMat: THREE.Material,
    trimMat: THREE.Material,
    origin: THREE.Vector3
  ) => THREE.Group;
  addHydrangeaCluster: (parent: THREE.Object3D, x: number, y: number, z: number, n: number, spreadX: number, mat: THREE.Material) => void;
  addSpruce: (x: number, z: number, h: number) => void;
  addBarrel: (x: number, z: number, y?: number) => void;
  /** Instanced white picket run (collision is authored separately in world data) */
  buildPicketSegment: (x1: number, z1: number, x2: number, z2: number, height: number) => void;
  /** Berry shrub made of soft blobs */
  addShrub: (x: number, z: number, scale: number) => void;
  addPuddle: (x: number, z: number, rx: number, rz: number, rot: number, y?: number) => void;
  addGrate: (x: number, z: number) => void;
  /** Wet-ground streak for a light at (x, h, z); lampId ties it to a switched lamp */
  addReflection: (x: number, h: number, z: number, color: number, width: number, base: number, lampId?: string | null, length?: number) => void;
  /** Parked car on XZ (long axis along X, nose toward −X) — the hatchback recipe */
  buildHatchback: (parent: THREE.Object3D, x: number, z: number, opts?: { paint?: number; police?: boolean }) => THREE.Group;

  /** Material clone whose opacity is driven by the fade registered under `key` */
  fade: <T extends THREE.Material>(key: string, mat: T) => T;
  /** Register a shell group to fade (interior entry or camera occlusion) */
  registerFade: (r: FadeRegistration) => void;
  /** Register an enterable building's near/far/contents containers (see InteriorRegistration) */
  registerInterior: (r: InteriorRegistration) => void;
  /** Convenience: register a fade that triggers when any box hides the cat from the camera */
  registerOccluderFade: (key: string, group: THREE.Object3D, boxes: OccluderBox[]) => void;
  /** Bulb material that brightens in sync with a gameplay lamp's schedule */
  lampBulbMat: (lampId: string) => THREE.MeshStandardMaterial;
  /** Keep an object out of static batching (it moves or animates) */
  markDynamic: (obj: THREE.Object3D) => void;
  onUpdate: (fn: (state: SimulationState, time: number, dt: number) => void) => void;
  /** Canvas text sign (tracked for disposal) */
  makeSignTexture: (text: string, opts: SignOptions) => THREE.CanvasTexture;
  trackTexture: (t: THREE.Texture) => void;
  /** Load an offline Bob-exported GLB from `public/models/<name>.glb` (null on teardown/error). */
  loadBobModel: (name: string, groupName: string) => Promise<THREE.Group | null>;
  /** Non-blocking visual-only prop container hidden when quality tier is 'low'. */
  detailGroup: THREE.Group;
}
