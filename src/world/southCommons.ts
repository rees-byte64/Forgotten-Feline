import type {
  BedDef,
  Box3D,
  BuildingFootprint,
  CoverZone,
  FoodSourceDef,
  InteriorVolume,
  JumpLink,
  LampZone,
  LandmarkDef,
  NpcDef,
  WalkableSurface,
} from './types';
import { box, interiorWorldData, perchLinks, type InteriorSpec } from './interiors';

/**
 * South Commons expansion — extends Harbour Street southward from z = 29 to z = 49:
 * - Cut-through alleyways dressed with crawl-under dumpsters and crate/pallet perches
 * - Cobblestone Back Lane (x = -43..43, z = 29.2..32.8)
 * - Harbour Commons Park with rain-rippled pond, flush timber footbridge, dry gazebo & benches
 * - Enterable Victorian Botanical Greenhouse (hollow shell, cat-only +X vent gap)
 * - Day 2+ survival rewards (greenhouse cot, gazebo picnic tin, park groundskeeper)
 *
 * All positions are single-source-of-truth consumed by both collision and
 * src/render/district/southCommons.ts.
 */

export const BACK_LANE = { minX: -43.0, maxX: 43.0, minZ: 29.2, maxZ: 32.8 };
export const POND_BASIN = { minX: -22.2, maxX: -7.8, minZ: 36.8, maxZ: 43.7, waterY: -0.18 };
export const POND_BRIDGE = { minX: -13.0, maxX: -10.6, minZ: 36.4, maxZ: 44.1 };
export const PARK_GAZEBO = { minX: -5.5, maxX: -0.5, minZ: 36.5, maxZ: 41.5, roofY: 2.85 };
export const GARDEN_SHED = { minX: 35.0, maxX: 39.5, minZ: 35.8, maxZ: 39.4, height: 2.8 };
export const GARDEN_LEAN_TO = { minX: 33.4, maxX: 35.0, minZ: 36.2, maxZ: 39.0, minY: 0.48, maxY: 0.85 };
export const WEST_COURTYARD_ALCOVE = { minX: -38.5, maxX: -34.5, minZ: 41.8, maxZ: 44.8, roofY: 2.75 };
export const COURTYARD_FOUNTAIN = { cx: -36.5, cz: 38.2, r: 0.7 };
export const COURTYARD_PARAPET = { minX: -41.6, maxX: -40.5, minZ: 39.4, maxZ: 42.4, maxY: 1.32 };

export const SOUTH_COMMONS_FOOTPRINTS = {
  greenhouse: {
    id: 'greenhouse',
    minX: 10.0,
    maxX: 23.0,
    minZ: 34.5,
    maxZ: 43.5,
    height: 3.6,
  } satisfies BuildingFootprint,
} as const;

export interface DumpsterSpot {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

export const ALLEY_DUMPSTERS: DumpsterSpot[] = [
  { id: 'west-alley-dumpster', minX: -32.2, maxX: -30.4, minZ: 25.0, maxZ: 26.3, minY: 0.48, maxY: 1.22 },
  { id: 'diner-alley-dumpster', minX: -14.0, maxX: -12.2, minZ: 25.0, maxZ: 26.3, minY: 0.48, maxY: 1.22 },
];

export interface BenchSpot {
  id: string;
  cx: number;
  cz: number;
  width: number;
  depth: number;
  minY: number;
  maxY: number;
}

export const PARK_BENCHES: BenchSpot[] = [
  { id: 'park-bench-west', cx: -25.5, cz: 35.2, width: 2.0, depth: 0.8, minY: 0.48, maxY: 0.85 },
  { id: 'park-bench-south', cx: -16.5, cz: 45.2, width: 2.0, depth: 0.8, minY: 0.48, maxY: 0.85 },
];

export interface PerchBox {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  floor: { x: number; z: number };
  top: { x: number; z: number };
}

export const SOUTH_COMMONS_PERCHES: PerchBox[] = [
  {
    id: 'west-alley-crates',
    label: 'Crate Stack',
    minX: -28.4,
    maxX: -27.2,
    minZ: 22.2,
    maxZ: 23.4,
    maxY: 0.85,
    floor: { x: -28.9, z: 22.8 },
    top: { x: -27.8, z: 22.8 },
  },
  {
    id: 'diner-alley-milk-crates',
    label: 'Milk Crates',
    minX: -13.4,
    maxX: -12.2,
    minZ: 22.0,
    maxZ: 23.2,
    maxY: 0.82,
    floor: { x: -13.9, z: 22.6 },
    top: { x: -12.8, z: 22.6 },
  },
  {
    id: 'east-alley-pallets',
    label: 'Pallet Stack',
    minX: 28.6,
    maxX: 29.8,
    minZ: 22.4,
    maxZ: 23.8,
    maxY: 0.72,
    floor: { x: 28.0, z: 23.1 },
    top: { x: 29.2, z: 23.1 },
  },
  {
    id: 'pond-boulder',
    label: 'Stepping Boulder',
    minX: -23.5,
    maxX: -22.4,
    minZ: 39.2,
    maxZ: 40.4,
    maxY: 0.65,
    floor: { x: -24.0, z: 39.8 },
    top: { x: -22.95, z: 39.8 },
  },
  {
    id: 'garden-bed-north',
    label: 'Raised Garden Bed',
    minX: 27.6,
    maxX: 31.4,
    minZ: 36.0,
    maxZ: 37.6,
    maxY: 0.62,
    floor: { x: 29.5, z: 38.2 },
    top: { x: 29.5, z: 36.8 },
  },
  {
    id: 'garden-bed-south',
    label: 'Raised Garden Bed',
    minX: 27.6,
    maxX: 31.4,
    minZ: 40.4,
    maxZ: 42.0,
    maxY: 0.62,
    floor: { x: 29.5, z: 39.8 },
    top: { x: 29.5, z: 41.2 },
  },
  {
    id: 'courtyard-crate',
    label: 'Courtyard Crate',
    minX: -40.7,
    maxX: -39.5,
    minZ: 37.8,
    maxZ: 39.0,
    maxY: 0.72,
    floor: { x: -39.0, z: 38.4 },
    top: { x: -40.1, z: 38.4 },
  },
];

export const GREENHOUSE_INTERIOR: InteriorSpec = {
  buildingId: 'greenhouse',
  label: 'Botanical Greenhouse',
  f: SOUTH_COMMONS_FOOTPRINTS.greenhouse,
  wallT: 0.25,
  gaps: [{ face: '+x', at: 39.0, width: 1.0, lintelY: 0.56 }],
  shadeFactor: 0.22,
  props: [
    {
      id: 'gh-potting-bench',
      kind: 'potting-bench',
      minX: 11.2,
      maxX: 17.0,
      minZ: 35.0,
      maxZ: 36.1,
      h: 0.85,
      against: '-z',
      perch: { label: 'Potting Bench', floor: { x: 14.0, z: 36.8 }, top: { x: 14.0, z: 35.55 } },
    },
    {
      id: 'gh-west-table',
      kind: 'seedling-table',
      minX: 10.5,
      maxX: 11.6,
      minZ: 37.0,
      maxZ: 41.8,
      h: 0.78,
      against: '-x',
      perch: { label: 'Seedling Table', floor: { x: 12.3, z: 39.4 }, top: { x: 11.05, z: 39.4 } },
    },
    {
      id: 'gh-center-bed',
      kind: 'fern-planter',
      minX: 14.5,
      maxX: 18.2,
      minZ: 38.4,
      maxZ: 40.4,
      h: 0.58,
      perch: { label: 'Fern Planter', floor: { x: 16.3, z: 41.1 }, top: { x: 16.3, z: 39.4 } },
    },
  ],
  landmark: {
    id: 'landmark-greenhouse',
    name: 'Botanical Greenhouse',
    description: 'Warm glass conservatory humming with rain on the panes and rows of damp terracotta pots.',
    x: 16.5,
    z: 39.0,
    discoverRadius: 4.5,
  },
};

const GREENHOUSE_DATA = interiorWorldData(GREENHOUSE_INTERIOR);

function dumpsterSolids(d: DumpsterSpot): Box3D[] {
  const w = 0.14;
  return [
    box(`${d.id}-body`, d.minX, d.maxX, d.minY, d.maxY, d.minZ, d.maxZ, {
      occludesSight: true,
      blocksHuman: true,
    }),
    box(`${d.id}-leg-nw`, d.minX, d.minX + w, 0, d.minY + 0.04, d.minZ, d.minZ + w),
    box(`${d.id}-leg-ne`, d.maxX - w, d.maxX, 0, d.minY + 0.04, d.minZ, d.minZ + w),
    box(`${d.id}-leg-sw`, d.minX, d.minX + w, 0, d.minY + 0.04, d.maxZ - w, d.maxZ),
    box(`${d.id}-leg-se`, d.maxX - w, d.maxX, 0, d.minY + 0.04, d.maxZ - w, d.maxZ),
  ];
}

function benchSolids(b: BenchSpot): Box3D[] {
  const minX = b.cx - b.width / 2;
  const maxX = b.cx + b.width / 2;
  const minZ = b.cz - b.depth / 2;
  const maxZ = b.cz + b.depth / 2;
  const legW = 0.12;
  return [
    box(`${b.id}-seat`, minX, maxX, b.minY, b.maxY, minZ, maxZ, {
      blocksHuman: true,
      occludesSight: false,
    }),
    box(`${b.id}-leg-w`, minX, minX + legW, 0, b.minY + 0.02, minZ, maxZ),
    box(`${b.id}-leg-e`, maxX - legW, maxX, 0, b.minY + 0.02, minZ, maxZ),
  ];
}

const GAZEBO_POSTS: [number, number][] = [
  [PARK_GAZEBO.minX + 0.11, PARK_GAZEBO.minZ + 0.11],
  [PARK_GAZEBO.maxX - 0.11, PARK_GAZEBO.minZ + 0.11],
  [PARK_GAZEBO.minX + 0.11, PARK_GAZEBO.maxZ - 0.11],
  [PARK_GAZEBO.maxX - 0.11, PARK_GAZEBO.maxZ - 0.11],
];

export const SOUTH_COMMONS_SOLIDS: Box3D[] = [
  // Crawl-under alley dumpsters
  ...ALLEY_DUMPSTERS.flatMap(dumpsterSolids),
  // Alley & pond perches
  ...SOUTH_COMMONS_PERCHES.map((p) =>
    box(p.id, p.minX, p.maxX, 0, p.maxY, p.minZ, p.maxZ, { occludesSight: false })
  ),
  // Pond water barriers (split around the flush timber footbridge at x = -13.0..-10.6)
  box('pond-water-west', POND_BASIN.minX, POND_BRIDGE.minX, 0, 1.2, POND_BASIN.minZ, POND_BASIN.maxZ, {
    occludesSight: false,
  }),
  box('pond-water-east', POND_BRIDGE.maxX, POND_BASIN.maxX, 0, 1.2, POND_BASIN.minZ, POND_BASIN.maxZ, {
    occludesSight: false,
  }),
  // Park gazebo corner posts
  ...GAZEBO_POSTS.map(([px, pz], i) =>
    box(`gazebo-post-${i}`, px - 0.11, px + 0.11, 0, PARK_GAZEBO.roofY - 0.05, pz - 0.11, pz + 0.11, {
      occludesSight: false,
    })
  ),
  // Crawl-under park benches
  ...PARK_BENCHES.flatMap(benchSolids),
  // Southwest Old Stone Courtyard: fountain, parapet perch & watchman alcove
  box('courtyard-fountain', COURTYARD_FOUNTAIN.cx - COURTYARD_FOUNTAIN.r, COURTYARD_FOUNTAIN.cx + COURTYARD_FOUNTAIN.r, 0, 1.05, COURTYARD_FOUNTAIN.cz - COURTYARD_FOUNTAIN.r, COURTYARD_FOUNTAIN.cz + COURTYARD_FOUNTAIN.r, {
    occludesSight: false,
  }),
  box('courtyard-wall-perch', COURTYARD_PARAPET.minX, COURTYARD_PARAPET.maxX, 0, COURTYARD_PARAPET.maxY, COURTYARD_PARAPET.minZ, COURTYARD_PARAPET.maxZ, {
    occludesSight: false,
  }),
  box('courtyard-alcove-back', WEST_COURTYARD_ALCOVE.minX, WEST_COURTYARD_ALCOVE.maxX, 0, WEST_COURTYARD_ALCOVE.roofY, WEST_COURTYARD_ALCOVE.maxZ - 0.35, WEST_COURTYARD_ALCOVE.maxZ, {
    occludesSight: true,
  }),
  box('courtyard-alcove-pillar-w', -38.5, -38.2, 0, WEST_COURTYARD_ALCOVE.roofY, 41.85, 42.15, { occludesSight: false }),
  box('courtyard-alcove-pillar-e', -34.8, -34.5, 0, WEST_COURTYARD_ALCOVE.roofY, 41.85, 42.15, { occludesSight: false }),
  // Community Garden tool shed & crawl-under lean-to porch deck
  box('garden-shed', GARDEN_SHED.minX, GARDEN_SHED.maxX, 0, GARDEN_SHED.height, GARDEN_SHED.minZ, GARDEN_SHED.maxZ, {
    occludesSight: true,
  }),
  box('garden-lean-to-deck', GARDEN_LEAN_TO.minX, GARDEN_LEAN_TO.maxX, GARDEN_LEAN_TO.minY, GARDEN_LEAN_TO.maxY, GARDEN_LEAN_TO.minZ, GARDEN_LEAN_TO.maxZ, {
    blocksHuman: true,
    occludesSight: false,
  }),
  box('garden-lean-to-post-n', 33.4, 33.54, 0, 0.52, 36.2, 36.34),
  box('garden-lean-to-post-s', 33.4, 33.54, 0, 0.52, 38.86, 39.0),
  // Hollow-shell Botanical Greenhouse walls, cat-gap lintel & furniture
  ...GREENHOUSE_DATA.solids,
];

export const SOUTH_COMMONS_SURFACES: WalkableSurface[] = [
  ...SOUTH_COMMONS_PERCHES.map((p) => ({
    id: `surface-${p.id}`,
    minX: p.minX,
    maxX: p.maxX,
    minZ: p.minZ,
    maxZ: p.maxZ,
    elevation: p.maxY,
    label: p.label,
  })),
  {
    id: 'surface-courtyard-wall-perch',
    minX: COURTYARD_PARAPET.minX,
    maxX: COURTYARD_PARAPET.maxX,
    minZ: COURTYARD_PARAPET.minZ,
    maxZ: COURTYARD_PARAPET.maxZ,
    elevation: COURTYARD_PARAPET.maxY,
    label: 'Stone Parapet',
  },
  ...GREENHOUSE_DATA.surfaces,
];

export const SOUTH_COMMONS_JUMPS: JumpLink[] = [
  ...SOUTH_COMMONS_PERCHES.flatMap((p) =>
    perchLinks(p.id, p.label, p.floor, { x: p.top.x, y: p.maxY, z: p.top.z })
  ),
  {
    id: 'jump-courtyard-crate-to-wall',
    from: { x: -40.1, y: 0.72, z: 38.4 },
    to: { x: -41.05, y: 1.32, z: 40.0 },
    peakY: 1.85,
    triggerRadius: 1.0,
    label: 'Climb onto Stone Parapet',
  },
  {
    id: 'jump-courtyard-wall-to-floor',
    from: { x: -41.05, y: 1.32, z: 40.9 },
    to: { x: -39.7, y: 0, z: 40.9 },
    peakY: 1.75,
    triggerRadius: 1.0,
    label: 'Jump Down',
  },
  ...GREENHOUSE_DATA.jumps,
];

export const SOUTH_COMMONS_COVER: CoverZone[] = [
  // Tight crawl-under zones first
  ...ALLEY_DUMPSTERS.map((d) => ({
    id: `cover-${d.id}`,
    label: 'Under Dumpster',
    minX: d.minX,
    maxX: d.maxX,
    minZ: d.minZ,
    maxZ: d.maxZ,
    kind: 'awning' as const,
    shadeFactor: 0.18,
  })),
  ...PARK_BENCHES.map((b) => ({
    id: `cover-${b.id}`,
    label: 'Under Park Bench',
    minX: b.cx - b.width / 2,
    maxX: b.cx + b.width / 2,
    minZ: b.cz - b.depth / 2,
    maxZ: b.cz + b.depth / 2,
    kind: 'awning' as const,
    shadeFactor: 0.18,
  })),
  {
    id: 'cover-west-courtyard-alcove',
    label: 'Watchman' + String.fromCharCode(39) + 's Alcove',
    minX: WEST_COURTYARD_ALCOVE.minX,
    maxX: WEST_COURTYARD_ALCOVE.maxX,
    minZ: WEST_COURTYARD_ALCOVE.minZ,
    maxZ: WEST_COURTYARD_ALCOVE.maxZ,
    kind: 'awning',
    shadeFactor: 0.22,
  },
  {
    id: 'cover-garden-lean-to',
    label: 'Under Shed Porch',
    minX: GARDEN_LEAN_TO.minX,
    maxX: GARDEN_LEAN_TO.maxX,
    minZ: GARDEN_LEAN_TO.minZ,
    maxZ: GARDEN_LEAN_TO.maxZ,
    kind: 'awning',
    shadeFactor: 0.2,
  },
  {
    id: 'cover-park-gazebo',
    label: 'Park Gazebo',
    minX: PARK_GAZEBO.minX,
    maxX: PARK_GAZEBO.maxX,
    minZ: PARK_GAZEBO.minZ,
    maxZ: PARK_GAZEBO.maxZ,
    kind: 'awning',
    shadeFactor: 0.24,
  },
  ...GREENHOUSE_DATA.cover,
];

export const SOUTH_COMMONS_INTERIORS: InteriorVolume[] = [...GREENHOUSE_DATA.volumes];

export const SOUTH_COMMONS_LAMPS: LampZone[] = [
  // 4 Back-Lane sconces (no real PointLights)
  { id: 'lamp-lane-1', x: -28.0, y: 2.9, z: 29.4, radius: 4.2, intensity: 0.72, turnsOnAt: 120, color: 0xffb866, castsLight: false },
  { id: 'lamp-lane-2', x: -15.5, y: 2.9, z: 29.4, radius: 4.2, intensity: 0.72, turnsOnAt: 120, color: 0xffb866, castsLight: false },
  { id: 'lamp-lane-3', x: 3.5, y: 2.9, z: 29.4, radius: 4.2, intensity: 0.72, turnsOnAt: 120, color: 0xffb866, castsLight: false },
  { id: 'lamp-lane-4', x: 22.0, y: 2.9, z: 29.4, radius: 4.2, intensity: 0.72, turnsOnAt: 120, color: 0xffb866, castsLight: false },
  // 3 Park lanterns (no real PointLights)
  { id: 'lamp-park-west', x: -24.0, y: 3.1, z: 34.4, radius: 4.5, intensity: 0.75, turnsOnAt: 120, color: 0xffc078, castsLight: false },
  { id: 'lamp-park-pond', x: -11.8, y: 3.1, z: 35.6, radius: 4.5, intensity: 0.78, turnsOnAt: 120, color: 0xffc078, castsLight: false },
  { id: 'lamp-park-gazebo', x: -3.0, y: 2.55, z: 39.0, radius: 4.5, intensity: 0.74, turnsOnAt: 120, color: 0xffb357, castsLight: false },
  { id: 'lamp-garden-shed', x: 34.4, y: 2.35, z: 37.6, radius: 4.0, intensity: 0.72, turnsOnAt: 120, color: 0xffb357, castsLight: false },
  { id: 'lamp-west-courtyard', x: -36.5, y: 2.35, z: 43.1, radius: 4.5, intensity: 0.75, turnsOnAt: 120, color: 0xffb866, castsLight: false },
];

export const SOUTH_COMMONS_LANDMARKS: LandmarkDef[] = [
  {
    id: 'landmark-back-lane',
    name: 'Back-Alley Lane',
    description: 'Rain-slick cobblestones tucked behind Harbour Street, lit by warm sconces and smelling of wet cedar.',
    x: -8.5,
    z: 31.0,
    discoverRadius: 4.5,
  },
  {
    id: 'landmark-commons-pond',
    name: 'Harbour Commons Pond',
    description: 'A quiet stone-rimmed pond crossed by an arched timber footbridge and shadowed by weeping fronds.',
    x: -11.8,
    z: 40.2,
    discoverRadius: 5.0,
  },
  {
    id: 'landmark-park-gazebo',
    name: 'Park Gazebo',
    description: 'An open-sided cedar shelter glowing with a single lantern above dry floorboards.',
    x: -3.0,
    z: 39.0,
    discoverRadius: 3.8,
  },
  {
    id: 'landmark-west-courtyard',
    name: 'Old Stone Courtyard',
    description: 'A quiet flagstone square with a tiered fountain, mossy parapet climb, and a dry watchman alcove.',
    x: -36.5,
    z: 39.8,
    discoverRadius: 4.5,
  },
  {
    id: 'landmark-community-garden',
    name: 'Community Garden & Shed',
    description: 'Raised cedar beds of late-autumn greens beside a weathered tool shed with a dry crawlspace beneath its porch.',
    x: 31.5,
    z: 39.0,
    discoverRadius: 4.5,
  },
  ...GREENHOUSE_DATA.landmarks,
];

/** Day 2+ warm dry bed tucked in the NE corner inside the Botanical Greenhouse. */
export const SOUTH_COMMONS_BEDS: BedDef[] = [
  {
    id: 'bed-greenhouse-cot',
    name: 'Greenhouse Cedar Cot',
    landmarkId: 'landmark-greenhouse',
    x: 19.6,
    y: 0,
    z: 36.2,
    radius: 1.25,
    minDay: 2,
  },
];

/** Day 2+ picnic tin left beneath the dry Park Gazebo. */
export const SOUTH_COMMONS_FOODS: FoodSourceDef[] = [
  {
    id: 'food-park-picnic',
    name: 'Gazebo Picnic Tin',
    x: -3.0,
    y: 0,
    z: 39.0,
    interactRadius: 1.15,
    restoreAmount: 35,
    guardedByShopkeeper: false,
    scentTrail: [
      { x: -3.0, z: 35.8 },
      { x: -3.0, z: 37.4 },
      { x: -3.0, z: 39.0 },
    ],
    isOutdoors: true,
    minDay: 2,
    availableAt: 0,
  },
];

/** Day 2+ park groundskeeper who loops Harbour Commons Park and shelters under the gazebo in the storm. */
export const SOUTH_COMMONS_NPCS: NpcDef[] = [
  {
    id: 'npc-groundskeeper',
    kind: 'citizen',
    appearanceId: 'citizen-04',
    minDay: 2,
    spawn: { x: -3.0, z: 34.5 },
    facing: Math.PI,
    walkSpeed: 1.05,
    shelterSpot: { x: -3.0, z: 39.0 },
    route: [
      { x: -3.0, z: 34.5, pauseSeconds: 2.4, lookAngle: Math.PI },
      { x: 6.2, z: 35.2, pauseSeconds: 2.6, lookAngle: Math.PI / 2 },
      { x: 6.2, z: 42.8, pauseSeconds: 2.6, lookAngle: Math.PI / 2 },
      { x: -3.0, z: 43.6, pauseSeconds: 2.4, lookAngle: 0 },
    ],
  },
];
