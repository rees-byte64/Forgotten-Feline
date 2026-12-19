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

export type { BuildingFootprint };

/**
 * Harbour Street expansion — the street continues west (police station,
 * firehall) and east (saltbox house, hospital), and a row of ordinary
 * buildings faces the original block from across the street.
 *
 * Coordinates follow firstBlock.ts: metres, Y-up, camera at SE looking NW.
 * - North curb stays at z = 9.69; the new south curb sits at z = 17.0
 * - South sidewalk z = 17.1..19.0, south-row buildings z = 20.5..26.5,
 *   back yards to the world edge at z = 29
 *
 * The footprints below are the single source of truth for both collision
 * and the renderer (src/render/district/*), so the two can never drift.
 */

const fp = (
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number
): BuildingFootprint => ({ id, minX, maxX, minZ, maxZ, height });

export const SOUTH_CURB_Z = 17.0;
export const SOUTH_ROW_FRONT_Z = 20.5;
export const SOUTH_ROW_BACK_Z = 26.5;

export const HARBOUR_STREET_FOOTPRINTS = {
  // North side, west
  police: fp('police-station', -31.0, -21.0, -2.0, 7.6, 7.2),
  firehall: fp('firehall', -45.0, -33.5, -4.0, 7.6, 6.5),
  hoseTower: fp('firehall-hose-tower', -45.0, -42.0, -7.0, -4.0, 12.0),
  // North side, east
  saltbox: fp('yellow-saltbox', 23.5, 28.0, -1.0, 6.5, 4.6),
  hospital: fp('hospital', 31.0, 45.0, -8.0, 5.0, 9.4),
  // South row (fronts face -Z toward the street)
  postOffice: fp('post-office', -42.0, -33.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.4),
  greyHouse: fp('grey-house', -27.0, -21.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.4),
  diner: fp('diner', -12.0, -5.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.0),
  sageHouse: fp('sage-house', -3.0, 2.5, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.2),
  redHouse: fp('red-house', 4.5, 9.5, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.4),
  laundromat: fp('laundromat', 11.5, 18.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.2),
  duplex: fp('duplex', 20.0, 27.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 5.0),
  cornerShop: fp('corner-shop', 30.0, 36.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.2),
  whiteHouse: fp('white-house', 38.0, 44.0, SOUTH_ROW_FRONT_Z, SOUTH_ROW_BACK_Z, 4.4),
  // North harbour wharf
  fishShop: fp('fish-shop', 8.0, 15.6, -23.4, -19.2, 4.2),
} as const;

/** South-row footprints in street order — the renderer fades each when it hides the cat. */
export const SOUTH_ROW_IDS = [
  'postOffice',
  'greyHouse',
  'diner',
  'sageHouse',
  'redHouse',
  'laundromat',
  'duplex',
  'cornerShop',
  'whiteHouse',
] as const satisfies readonly (keyof typeof HARBOUR_STREET_FOOTPRINTS)[];

/** Parked vehicles: chassis sits above cat height so the cat can crawl beneath. */
export interface VehicleSpot {
  id: string;
  /** Centre on XZ */
  x: number;
  z: number;
  /** Half extents of the body footprint */
  halfLength: number;
  halfWidth: number;
  /** Long axis: 'x' = parked along the street, 'z' = nose toward the street */
  axis: 'x' | 'z';
  chassisMinY: number;
  roofY: number;
  /** Axle offsets along the long axis */
  axles: number[];
}

export const POLICE_CRUISER: VehicleSpot = {
  id: 'police-cruiser',
  x: -26.2,
  z: 10.55,
  halfLength: 2.3,
  halfWidth: 0.95,
  axis: 'x',
  chassisMinY: 0.48,
  roofY: 1.85,
  axles: [-1.5, 1.5],
};

export const FIRE_ENGINE: VehicleSpot = {
  id: 'fire-engine',
  x: -42.05,
  z: 2.0,
  halfLength: 4.4,
  halfWidth: 1.25,
  axis: 'z',
  chassisMinY: 0.5,
  roofY: 3.0,
  axles: [3.0, -2.4, -3.5],
};

export const AMBULANCE: VehicleSpot = {
  id: 'ambulance',
  x: 36.7,
  z: 7.1,
  halfLength: 2.9,
  halfWidth: 1.1,
  axis: 'x',
  chassisMinY: 0.52,
  roofY: 2.7,
  axles: [-1.9, 1.9],
};

/** Hospital emergency drop-off canopy (roof at 3.6 m). */
export const HOSPITAL_CANOPY = { minX: 33.0, maxX: 40.0, minZ: 5.0, maxZ: 9.4, roofY: 3.6 };
/** Firehall apparatus bay interior (doors stand open onto the street). */
export const FIREHALL_BAYS = { minX: -44.6, maxX: -33.9, minZ: -3.6, maxZ: 7.6, doorTop: 4.2 };
export const BUS_SHELTER = { minX: -18.0, maxX: -15.5, minZ: 17.3, maxZ: 18.6, roofY: 2.4 };
export const RED_HOUSE_PORCH = { minX: 5.2, maxX: 8.8, minZ: 19.2, maxZ: 20.5, deckMinY: 0.6, deckTop: 0.95 };
/** Fisherman's Wharf timber deck & Fish Shop covered walkway extending over the northern harbour. */
export const WHARF_DECK = { minX: 6.2, maxX: 17.8, minZ: -24.0, maxZ: -17.0 };
export const FISH_SHOP_WALKWAY = { minX: 7.6, maxX: 16.0, minZ: -19.2, maxZ: -17.3, roofY: 3.1 };
/** West harbour beacon pier behind the Police Station / Firehall gravel lot (leaves x=-20,-20 open water). */
export const WEST_PIER = { minX: -32.0, maxX: -22.5, minZ: -23.4, maxZ: -17.0 };
export const WEST_PIER_CANOPY = { minX: -28.9, maxX: -26.3, minZ: -22.6, maxZ: -20.4, roofY: 2.6 };

function footprintSolid(f: BuildingFootprint): Box3D {
  return box(`${f.id}-main`, f.minX, f.maxX, 0, f.height, f.minZ, f.maxZ, { occludesSight: true });
}

/** Chassis + wheel solids matching the parked hatchback's crawl-under recipe. */
function vehicleSolids(v: VehicleSpot, hatchback = false): Box3D[] {
  const alongX = v.axis === 'x';
  const hx = alongX ? v.halfLength : v.halfWidth;
  const hz = alongX ? v.halfWidth : v.halfLength;
  const solids: Box3D[] = hatchback
    ? alongX
      ? [
          box(`${v.id}-hood`, v.x - hx, v.x - 0.7, v.chassisMinY, 0.98, v.z - hz, v.z + hz, {
            occludesSight: true,
            blocksHuman: true,
          }),
          box(`${v.id}-chassis`, v.x - 0.7, v.x + hx, v.chassisMinY, 1.58, v.z - hz, v.z + hz, {
            occludesSight: true,
            blocksHuman: true,
          }),
        ]
      : [
          box(`${v.id}-hood`, v.x - hx, v.x + hx, v.chassisMinY, 0.98, v.z - hz, v.z - 0.7, {
            occludesSight: true,
            blocksHuman: true,
          }),
          box(`${v.id}-chassis`, v.x - hx, v.x + hx, v.chassisMinY, 1.58, v.z - 0.7, v.z + hz, {
            occludesSight: true,
            blocksHuman: true,
          }),
        ]
    : [
        box(`${v.id}-chassis`, v.x - hx, v.x + hx, v.chassisMinY, v.roofY, v.z - hz, v.z + hz, {
          occludesSight: true,
          blocksHuman: true,
        }),
      ];
  const wheelHalfAlong = 0.35;
  const wheelThickness = 0.4;
  v.axles.forEach((a, i) => {
    for (const side of [-1, 1]) {
      // Wheel sits just inside the body edge on each side
      const sideOffset = side * ((alongX ? hz : hx) - wheelThickness / 2 + 0.05);
      const cx = alongX ? v.x + a : v.x + sideOffset;
      const cz = alongX ? v.z + sideOffset : v.z + a;
      const halfX = alongX ? wheelHalfAlong : wheelThickness / 2;
      const halfZ = alongX ? wheelThickness / 2 : wheelHalfAlong;
      solids.push(
        box(`${v.id}-wheel-${i}-${side > 0 ? 'r' : 'l'}`, cx - halfX, cx + halfX, 0, v.chassisMinY + 0.04, cz - halfZ, cz + halfZ)
      );
    }
  });
  return solids;
}

const F = HARBOUR_STREET_FOOTPRINTS;

/**
 * Red house interior. The cat slips in through a broken cellar window on the
 * camera-facing +X wall (a lintel gap at z = 24.6); humans cannot follow.
 * Tall furniture stands against the −X / −Z walls so it never hides the cat.
 * Inner room: x 4.75..9.25, z 20.75..26.25.
 */
export const RED_HOUSE_INTERIOR: InteriorSpec = {
  buildingId: 'red-house',
  label: 'Red House Kitchen',
  f: F.redHouse,
  wallT: 0.25,
  gaps: [{ face: '+x', at: 24.6, width: 0.85 }],
  // Matches the front windows in southRow.ts (frontWindows at x 5.6 and 8.4)
  windows: [
    { face: '-z', at: 5.6, y: 1.8, w: 1.05, h: 1.45 },
    { face: '-z', at: 8.4, y: 1.8, w: 1.05, h: 1.45 },
  ],
  shadeFactor: 0.2,
  props: [
    { id: 'red-house-fridge', kind: 'fridge', minX: 4.75, maxX: 5.45, minZ: 20.75, maxZ: 21.45, h: 1.7, against: '-z' },
    {
      id: 'red-house-counter',
      kind: 'counter',
      minX: 5.45,
      maxX: 7.6,
      minZ: 20.75,
      maxZ: 21.4,
      h: 0.9,
      against: '-z',
      perch: { label: 'Kitchen Counter', floor: { x: 6.5, z: 22.1 }, top: { x: 6.5, z: 21.1 } },
    },
    { id: 'red-house-stove', kind: 'stove', minX: 4.75, maxX: 5.35, minZ: 23.0, maxZ: 23.7, h: 0.85, against: '-x' },
    { id: 'red-house-bookshelf', kind: 'bookshelf', minX: 4.75, maxX: 5.15, minZ: 24.2, maxZ: 25.5, h: 1.6, against: '-x' },
    {
      id: 'red-house-armchair',
      kind: 'armchair',
      minX: 8.3,
      maxX: 9.1,
      minZ: 25.3,
      maxZ: 26.1,
      h: 0.45,
      against: '+z',
      perch: { label: 'Armchair', floor: { x: 7.7, z: 25.7 }, top: { x: 8.7, z: 25.7 } },
    },
    { id: 'red-house-table', kind: 'table', minX: 5.7, maxX: 6.9, minZ: 22.3, maxZ: 23.1, h: 0.75, solid: false },
    { id: 'red-house-rug', kind: 'rug', minX: 6.4, maxX: 8.6, minZ: 23.3, maxZ: 24.9, h: 0.02, solid: false },
    { id: 'red-house-woodbox', kind: 'woodbox', minX: 4.75, maxX: 5.25, minZ: 22.0, maxZ: 22.9, h: 0.32, against: '-x', solid: false },
    { id: 'red-house-bucket', kind: 'bucket', minX: 8.55, maxX: 8.9, minZ: 22.0, maxZ: 22.35, h: 0.3, solid: false },
    { id: 'red-house-lamp', kind: 'lamp', minX: 4.85, maxX: 5.15, minZ: 25.7, maxZ: 26.0, h: 1.5, against: '-x', solid: false },
  ],
  landmark: {
    id: 'landmark-red-house',
    name: 'Red House Kitchen',
    description: 'A broken cellar window on the east wall lets a cat slip into a dry kitchen. A kettle still sighs on the stove, but nobody is home.',
    x: 7.0,
    z: 23.6,
    discoverRadius: 2.0,
  },
};

/**
 * Laundromat interior. The cat slips in through a dryer lint hatch on the
 * camera-facing +X wall (z = 24.4); humans cannot follow.
 * Inner room: x 11.75..17.75, z 20.75..26.25.
 */
export const LAUNDROMAT_INTERIOR: InteriorSpec = {
  buildingId: 'laundromat',
  label: 'Harbour Laundromat',
  f: F.laundromat,
  wallT: 0.25,
  gaps: [{ face: '+x', at: 24.4, width: 0.85 }],
  windows: [
    { face: '-z', at: 12.9, y: 1.65, w: 1.8, h: 1.7 },
    { face: '-z', at: 16.6, y: 1.65, w: 1.8, h: 1.7 },
  ],
  shadeFactor: 0.22,
  props: [
    { id: 'laundromat-dryers', kind: 'dryer-bank', minX: 11.8, maxX: 16.0, minZ: 20.75, maxZ: 21.65, h: 1.45, against: '-z' },
    {
      id: 'laundromat-washers',
      kind: 'washer-bank',
      minX: 11.75,
      maxX: 12.55,
      minZ: 22.1,
      maxZ: 25.3,
      h: 0.95,
      against: '-x',
      perch: { label: 'Washer Top', floor: { x: 13.2, z: 23.7 }, top: { x: 12.15, z: 23.7 } },
    },
    {
      id: 'laundromat-folding-table',
      kind: 'folding-table',
      minX: 14.0,
      maxX: 15.8,
      minZ: 23.2,
      maxZ: 24.1,
      h: 0.82,
      perch: { label: 'Folding Table', floor: { x: 14.9, z: 24.8 }, top: { x: 14.9, z: 23.65 } },
    },
    { id: 'laundromat-lamp', kind: 'lamp', minX: 11.85, maxX: 12.15, minZ: 25.7, maxZ: 26.0, h: 1.5, against: '-x', solid: false },
  ],
  landmark: {
    id: 'landmark-laundromat-interior',
    name: 'Harbour Laundromat',
    description: 'A loose dryer lint hatch on the east wall opens into a steamy, humming room of glowing drums and warm folding tables.',
    x: 14.8,
    z: 23.5,
    discoverRadius: 2.2,
  },
};

/**
 * Harbour Diner interior. The cat slips in through a torn screen vent on the
 * camera-facing +X wall (z = 24.4); humans cannot follow.
 * Inner room: x -11.75..-5.25, z 20.75..26.25.
 */
export const DINER_INTERIOR: InteriorSpec = {
  buildingId: 'diner',
  label: 'Harbour Diner',
  f: F.diner,
  wallT: 0.25,
  gaps: [{ face: '+x', at: 24.4, width: 0.85 }],
  windows: [
    { face: '-z', at: -10.6, y: 1.65, w: 1.7, h: 1.7 },
    { face: '-z', at: -6.4, y: 1.65, w: 1.7, h: 1.7 },
  ],
  shadeFactor: 0.24,
  props: [
    {
      id: 'diner-counter',
      kind: 'diner-counter',
      minX: -10.8,
      maxX: -6.2,
      minZ: 21.7,
      maxZ: 22.4,
      h: 0.95,
      against: '-z',
      perch: { label: 'Diner Counter', floor: { x: -8.5, z: 23.1 }, top: { x: -8.5, z: 22.05 } },
    },
    { id: 'diner-jukebox', kind: 'jukebox', minX: -11.75, maxX: -11.05, minZ: 22.8, maxZ: 23.8, h: 1.55, against: '-x' },
    {
      id: 'diner-booth',
      kind: 'diner-booth',
      minX: -11.75,
      maxX: -10.4,
      minZ: 24.4,
      maxZ: 25.9,
      h: 0.5,
      against: '-x',
      perch: { label: 'Diner Booth', floor: { x: -9.8, z: 25.15 }, top: { x: -11.0, z: 25.15 } },
    },
    { id: 'diner-lamp', kind: 'lamp', minX: -11.65, maxX: -11.35, minZ: 20.85, maxZ: 21.15, h: 1.5, against: '-x', solid: false },
  ],
  landmark: {
    id: 'landmark-diner-interior',
    name: 'Harbour Diner',
    description: 'A torn service screen on the east wall leads past the humming neon into a quiet diner of vinyl booths and chrome stools.',
    x: -8.5,
    z: 23.8,
    discoverRadius: 2.2,
  },
};

export const SALTBOX_INTERIOR: InteriorSpec = {
  buildingId: 'yellow-saltbox',
  label: 'Yellow Saltbox Parlor',
  f: F.saltbox,
  wallT: 0.25,
  gaps: [{ face: '+x', at: 3.6, width: 0.9, lintelY: 0.56 }],
  shadeFactor: 0.2,
  props: [
    { id: 'saltbox-stove', kind: 'stove', minX: 23.8, maxX: 24.45, minZ: -0.65, maxZ: 0.15, h: 0.85, against: '-x' },
    { id: 'saltbox-woodbox', kind: 'woodbox', minX: 23.8, maxX: 24.3, minZ: 0.35, maxZ: 1.25, h: 0.32, against: '-x', solid: false },
    { id: 'saltbox-bookshelf', kind: 'bookshelf', minX: 23.8, maxX: 24.25, minZ: 2.2, maxZ: 3.6, h: 1.6, against: '-x' },
    {
      id: 'saltbox-counter',
      kind: 'counter',
      minX: 25.2,
      maxX: 27.5,
      minZ: -0.7,
      maxZ: 0.0,
      h: 0.86,
      against: '-z',
      perch: { label: 'Sideboard', floor: { x: 26.3, z: 0.65 }, top: { x: 26.3, z: -0.35 } },
    },
    {
      id: 'saltbox-armchair',
      kind: 'armchair',
      minX: 25.0,
      maxX: 26.0,
      minZ: 0.8,
      maxZ: 1.8,
      h: 0.72,
      against: '-z',
      perch: { label: 'Parlor Armchair', floor: { x: 25.5, z: 2.4 }, top: { x: 25.5, z: 1.3 } },
    },
    { id: 'saltbox-table', kind: 'table', minX: 25.0, maxX: 26.2, minZ: 3.5, maxZ: 4.4, h: 0.75, solid: false },
    { id: 'saltbox-rug', kind: 'rug', minX: 24.8, maxX: 27.1, minZ: 2.0, maxZ: 4.8, h: 0.02, solid: false },
    { id: 'saltbox-lamp', kind: 'lamp', minX: 23.9, maxX: 24.2, minZ: 5.5, maxZ: 5.8, h: 1.5, against: '-x', solid: false },
  ],
  landmark: {
    id: 'landmark-saltbox-interior',
    name: 'Yellow Saltbox Parlor',
    description: 'A tucked cellar louver along the east siding opens into a warm timber parlor with a stove and braided rug.',
    x: 25.7,
    z: 2.8,
    discoverRadius: 3.2,
  },
};

export const POLICE_INTERIOR: InteriorSpec = {
  buildingId: 'police-station',
  label: 'Police Station Lobby',
  f: F.police,
  wallT: 0.25,
  gaps: [{ face: '+x', at: 2.2, width: 0.9, lintelY: 0.56 }],
  shadeFactor: 0.22,
  props: [
    {
      id: 'police-dispatch-counter',
      kind: 'counter',
      minX: -28.6,
      maxX: -24.2,
      minZ: -1.55,
      maxZ: -0.7,
      h: 0.88,
      against: '-z',
      perch: { label: 'Dispatch Counter', floor: { x: -26.4, z: -0.05 }, top: { x: -26.4, z: -1.12 } },
    },
    { id: 'police-bookshelf', kind: 'bookshelf', minX: -30.65, maxX: -30.1, minZ: 0.2, maxZ: 2.4, h: 1.6, against: '-x' },
    { id: 'police-desk', kind: 'table', minX: -28.0, maxX: -26.4, minZ: 2.6, maxZ: 3.6, h: 0.76, solid: false },
    {
      id: 'police-armchair',
      kind: 'armchair',
      minX: -30.55,
      maxX: -29.55,
      minZ: 4.2,
      maxZ: 5.2,
      h: 0.72,
      against: '-x',
      perch: { label: 'Station Chair', floor: { x: -28.9, z: 4.7 }, top: { x: -30.05, z: 4.7 } },
    },
    { id: 'police-rug', kind: 'rug', minX: -28.5, maxX: -24.0, minZ: 1.4, maxZ: 5.2, h: 0.02, solid: false },
    { id: 'police-lamp', kind: 'lamp', minX: -30.5, maxX: -30.2, minZ: 6.5, maxZ: 6.8, h: 1.5, against: '-x', solid: false },
  ],
  landmark: {
    id: 'landmark-police-interior',
    name: 'Police Station Lobby',
    description: 'A cellar louver beside the cruiser lot slips into the quiet stone-walled dispatch lobby.',
    x: -26.0,
    z: 2.8,
    discoverRadius: 3.5,
  },
};

const INTERIOR_SPECS: InteriorSpec[] = [RED_HOUSE_INTERIOR, LAUNDROMAT_INTERIOR, DINER_INTERIOR, SALTBOX_INTERIOR, POLICE_INTERIOR];
const INTERIOR_DATA = INTERIOR_SPECS.map(interiorWorldData);
/** Footprint keys replaced by a hollow interior (their solid is built from wall slabs). */
const HOLLOW_FOOTPRINT_IDS = new Set(INTERIOR_SPECS.map((s) => s.f.id));

/** Decorative-looking but real streetlamps: they switch on with the storm warning. */
export const STREETLAMP_POSTS: { id: string; x: number; z: number; side: 'north' | 'south' }[] = [
  { id: 'lamp-street-n-west', x: -32.3, z: 9.35, side: 'north' },
  { id: 'lamp-street-n-lane', x: -19.2, z: 9.35, side: 'north' },
  { id: 'lamp-street-n-east', x: 22.2, z: 9.35, side: 'north' },
  { id: 'lamp-street-s-1', x: -29.0, z: 17.45, side: 'south' },
  { id: 'lamp-street-s-2', x: -13.6, z: 17.45, side: 'south' },
  { id: 'lamp-street-s-3', x: 3.5, z: 17.45, side: 'south' },
  { id: 'lamp-street-s-4', x: 19.0, z: 17.45, side: 'south' },
  { id: 'lamp-street-s-5', x: 37.0, z: 17.45, side: 'south' },
];
export const STREETLAMP_HEAD_Y = 3.9;

export const HARBOUR_STREET_SOLIDS: Box3D[] = [
  // ========================
  // POLICE STATION + CRUISER (hollow ground floor — walls come from POLICE_INTERIOR)
  // ========================
  // Granite entry steps (perch, top y = 0.45)
  box('police-steps', -27.0, -25.0, 0, 0.45, 7.6, 8.35, { occludesSight: true }),
  box('police-steps-tread', -27.0, -25.0, 0, 0.22, 8.35, 8.65),
  // Flagpole on the west lawn
  box('police-flagpole', -30.2, -29.95, 0, 7.5, 8.0, 8.25),
  ...vehicleSolids(POLICE_CRUISER, true),

  // ========================
  // FIREHALL (open apparatus bays) + HOSE TOWER
  // ========================
  box('firehall-wall-west', -45.0, -44.6, 0, F.firehall.height, -4.0, 7.6, { occludesSight: true }),
  box('firehall-wall-east', -33.9, -33.5, 0, F.firehall.height, -4.0, 7.6, { occludesSight: true }),
  box('firehall-wall-back', -45.0, -33.5, 0, F.firehall.height, -4.0, -3.6, { occludesSight: true }),
  // Brick pier between the two roll-up doors
  box('firehall-centre-pier', -39.5, -38.9, 0, F.firehall.height, 6.9, 7.6, { occludesSight: true }),
  footprintSolid(F.hoseTower),
  ...vehicleSolids(FIRE_ENGINE),
  // Lockers & hanging turnout gear along the back wall
  box('firehall-lockers', -44.3, -40.6, 0, 1.9, -3.6, -2.88, { occludesSight: true }),
  // East bay: hose reel & crew bench (perch, top y = 0.48)
  box('firehall-hose-reel', -36.9, -35.7, 0, 1.15, -3.5, -2.7, { occludesSight: true }),
  box('firehall-bench', -34.5, -33.9, 0, 0.48, 0.0, 2.2),
  // Sidewalk hydrant
  box('firehall-hydrant', -37.7, -37.35, 0, 0.78, 9.0, 9.35),

  // ========================
  // YELLOW SALTBOX + HEDGE (hollow shell — walls come from SALTBOX_INTERIOR)
  // ========================
  // Front hedge with a walkway gap at x = 25.3..26.3 (dense cover to crouch behind)
  box('saltbox-hedge-west', 23.2, 25.3, 0, 0.9, 7.55, 8.15, { occludesSight: true }),
  box('saltbox-hedge-east', 26.3, 28.4, 0, 0.9, 7.55, 8.15, { occludesSight: true }),

  // ========================
  // HOSPITAL + CANOPY + AMBULANCE
  // ========================
  footprintSolid(F.hospital),
  box('hospital-canopy-post-w', 33.1, 33.4, 0, HOSPITAL_CANOPY.roofY, 9.05, 9.35),
  box('hospital-canopy-post-e', 39.6, 39.9, 0, HOSPITAL_CANOPY.roofY, 9.05, 9.35),
  ...vehicleSolids(AMBULANCE),
  // Garden bench on the hospital lawn (perch, top y = 0.46)
  box('hospital-bench', 41.5, 43.3, 0, 0.46, 7.2, 7.7),

  // ========================
  // SOUTH ROW (across the street)
  // ========================
  ...SOUTH_ROW_IDS.filter((k) => !HOLLOW_FOOTPRINT_IDS.has(F[k].id)).map((k) => footprintSolid(F[k])),
  ...INTERIOR_DATA.flatMap((d) => d.solids),
  // Post office drop box on the sidewalk
  box('post-office-dropbox', -37.8, -37.2, 0, 1.2, 18.2, 18.7, { occludesSight: true }),
  // Bus shelter: glass back & side panels (see-through, so no sight occlusion)
  box('bus-shelter-back', BUS_SHELTER.minX, BUS_SHELTER.maxX, 0, BUS_SHELTER.roofY, 18.45, 18.6),
  box('bus-shelter-side-w', BUS_SHELTER.minX, BUS_SHELTER.minX + 0.1, 0, BUS_SHELTER.roofY, 17.5, 18.6),
  box('bus-shelter-side-e', BUS_SHELTER.maxX - 0.1, BUS_SHELTER.maxX, 0, BUS_SHELTER.roofY, 17.5, 18.6),
  // Red house front porch: raised deck the cat crawls beneath
  box('red-house-porch-deck', RED_HOUSE_PORCH.minX, RED_HOUSE_PORCH.maxX, RED_HOUSE_PORCH.deckMinY, RED_HOUSE_PORCH.deckTop, RED_HOUSE_PORCH.minZ, RED_HOUSE_PORCH.maxZ, {
    blocksHuman: true,
  }),
  box('red-house-porch-post-w', 5.2, 5.42, 0, 2.8, 19.2, 19.42),
  box('red-house-porch-post-e', 8.58, 8.8, 0, 2.8, 19.2, 19.42),
  // Streetlamp posts (thin, block movement but not sight)
  ...STREETLAMP_POSTS.map((p) => box(`${p.id}-post`, p.x - 0.1, p.x + 0.1, 0, 3.9, p.z - 0.1, p.z + 0.1)),
  // Back-yard clutter: wheelie bins behind the diner, garden shed behind the duplex
  box('diner-bins', -9.6, -8.2, 0, 1.07, 27.0, 27.65, { occludesSight: true }),
  box('duplex-shed', 22.6, 25.0, 0, 2.3, 26.95, 28.35, { occludesSight: true }),

  // ========================
  // FISHERMAN'S WHARF & FISH SHOP (north harbour edge)
  // ========================
  // Harbour water barriers keeping cat & humans on land outside the wharf deck
  // Split west harbour water around WEST_PIER (x = -32.0..-22.5)
  box('harbour-water-far-west', -46.5, WEST_PIER.minX, 0, 2.0, -25.0, -17.0),
  box('harbour-water-mid', WEST_PIER.maxX, WHARF_DECK.minX, 0, 2.0, -25.0, -17.0),
  box('harbour-water-west-pier-north', WEST_PIER.minX, WEST_PIER.maxX, 0, 2.0, -25.0, WEST_PIER.minZ),
  // West Pier Beacon House, canopy posts & stacked lobster traps
  box('beacon-house', -31.5, -28.9, 0, 4.4, -22.8, -20.2, { occludesSight: true }),
  box('west-pier-post-n', -26.48, -26.3, 0, 2.6, -22.58, -22.4),
  box('west-pier-post-s', -26.48, -26.3, 0, 2.6, -20.58, -20.4),
  box('pier-lobster-traps', -24.1, -22.9, 0, 0.78, -22.2, -21.0, { occludesSight: false }),
  box('harbour-water-east', WHARF_DECK.maxX, 47.5, 0, 2.0, -25.0, -17.0),
  box('harbour-water-north', WHARF_DECK.minX, WHARF_DECK.maxX, 0, 2.0, -25.0, WHARF_DECK.minZ),
  footprintSolid(F.fishShop),
  // Covered walkway timber posts
  box('fish-shop-post-w', 7.72, 7.9, 0, FISH_SHOP_WALKWAY.roofY, -17.52, -17.34),
  box('fish-shop-post-m', 11.71, 11.89, 0, FISH_SHOP_WALKWAY.roofY, -17.52, -17.34),
  box('fish-shop-post-e', 15.72, 15.9, 0, FISH_SHOP_WALKWAY.roofY, -17.52, -17.34),
  // Stacked fish crates (perch, top y = 0.72)
  box('fish-crates', 16.2, 17.2, 0, 0.72, -21.2, -20.0, { occludesSight: true }),
];


export const HARBOUR_STREET_SURFACES: WalkableSurface[] = [
  { id: 'surface-police-steps', minX: -27.0, maxX: -25.0, minZ: 7.6, maxZ: 8.35, elevation: 0.45, label: 'Station Steps' },
  { id: 'surface-firehall-bench', minX: -34.5, maxX: -33.9, minZ: 0.0, maxZ: 2.2, elevation: 0.48, label: 'Crew Bench' },
  { id: 'surface-hospital-bench', minX: 41.5, maxX: 43.3, minZ: 7.2, maxZ: 7.7, elevation: 0.46, label: 'Garden Bench' },
  { id: 'surface-cruiser-hood', minX: -28.4, maxX: -27.12, minZ: 9.7, maxZ: 11.4, elevation: 0.98, label: 'Cruiser Hood' },
  { id: 'surface-cruiser-roof', minX: -26.7, maxX: -24.05, minZ: 9.7, maxZ: 11.4, elevation: 1.58, label: 'Cruiser Roof' },
  { id: 'surface-diner-bins', minX: -9.6, maxX: -8.2, minZ: 27.0, maxZ: 27.65, elevation: 1.07, label: 'Wheelie Bins' },
  { id: 'surface-fish-crates', minX: 16.2, maxX: 17.2, minZ: -21.2, maxZ: -20.0, elevation: 0.72, label: 'Fish Crates' },
  { id: 'surface-wharf-deck', minX: WHARF_DECK.minX, maxX: WHARF_DECK.maxX, minZ: WHARF_DECK.minZ, maxZ: WHARF_DECK.maxZ, elevation: 0, label: 'Wharf Deck' },
  { id: 'surface-west-pier-deck', minX: WEST_PIER.minX, maxX: WEST_PIER.maxX, minZ: WEST_PIER.minZ, maxZ: WEST_PIER.maxZ, elevation: 0, label: 'Beacon Pier' },
  { id: 'surface-pier-lobster-traps', minX: -24.1, maxX: -22.9, minZ: -22.2, maxZ: -21.0, elevation: 0.78, label: 'Lobster Traps' },
  ...INTERIOR_DATA.flatMap((d) => d.surfaces),
];

/**
 * Note on ordering: getCoverZoneAt keeps the FIRST matching zone of a kind,
 * so tighter under-vehicle zones are listed before the larger zones around them.
 */
export const HARBOUR_STREET_COVER: CoverZone[] = [
  { id: 'cover-under-cruiser', label: 'Under Police Cruiser', minX: -28.4, maxX: -24.0, minZ: 9.65, maxZ: 11.45, kind: 'awning', shadeFactor: 0.18 },
  { id: 'cover-under-fire-engine', label: 'Under Fire Engine', minX: -43.25, maxX: -40.85, minZ: -2.35, maxZ: 6.35, kind: 'awning', shadeFactor: 0.15 },
  { id: 'cover-firehall-bays', label: 'Firehall Bays', minX: FIREHALL_BAYS.minX, maxX: FIREHALL_BAYS.maxX, minZ: FIREHALL_BAYS.minZ, maxZ: FIREHALL_BAYS.maxZ, kind: 'awning', shadeFactor: 0.3 },
  { id: 'cover-under-ambulance', label: 'Under Ambulance', minX: 33.9, maxX: 39.5, minZ: 6.1, maxZ: 8.1, kind: 'awning', shadeFactor: 0.18 },
  { id: 'cover-hospital-canopy', label: 'Emergency Canopy', minX: HOSPITAL_CANOPY.minX, maxX: HOSPITAL_CANOPY.maxX, minZ: HOSPITAL_CANOPY.minZ, maxZ: HOSPITAL_CANOPY.maxZ, kind: 'awning', shadeFactor: 0.55 },
  { id: 'cover-bus-shelter', label: 'Bus Shelter', minX: BUS_SHELTER.minX, maxX: BUS_SHELTER.maxX, minZ: BUS_SHELTER.minZ, maxZ: BUS_SHELTER.maxZ, kind: 'awning', shadeFactor: 0.45 },
  { id: 'cover-diner-awning', label: 'Diner Awning', minX: -12.0, maxX: -5.0, minZ: 19.0, maxZ: 20.5, kind: 'awning', shadeFactor: 0.5 },
  { id: 'cover-red-porch', label: 'Red House Porch', minX: RED_HOUSE_PORCH.minX, maxX: RED_HOUSE_PORCH.maxX, minZ: RED_HOUSE_PORCH.minZ, maxZ: RED_HOUSE_PORCH.maxZ, kind: 'indoor', shadeFactor: 0.15 },
  { id: 'cover-corner-shop-awning', label: 'Corner Shop Awning', minX: 30.0, maxX: 36.0, minZ: 19.4, maxZ: 20.5, kind: 'awning', shadeFactor: 0.55 },
  { id: 'cover-fish-shop-walkway', label: 'Fish Shop Walkway', minX: FISH_SHOP_WALKWAY.minX, maxX: FISH_SHOP_WALKWAY.maxX, minZ: FISH_SHOP_WALKWAY.minZ, maxZ: FISH_SHOP_WALKWAY.maxZ, kind: 'awning', shadeFactor: 0.4 },
  { id: 'cover-west-pier-canopy', label: 'Beacon Pier Canopy', minX: WEST_PIER_CANOPY.minX, maxX: WEST_PIER_CANOPY.maxX, minZ: WEST_PIER_CANOPY.minZ, maxZ: WEST_PIER_CANOPY.maxZ, kind: 'awning', shadeFactor: 0.24 },
  ...INTERIOR_DATA.flatMap((d) => d.cover),
];

export const HARBOUR_STREET_INTERIORS: InteriorVolume[] = [
  {
    id: 'interior-firehall',
    buildingId: 'firehall',
    minX: FIREHALL_BAYS.minX,
    maxX: FIREHALL_BAYS.maxX,
    minZ: FIREHALL_BAYS.minZ,
    maxZ: FIREHALL_BAYS.maxZ,
  },
  ...INTERIOR_DATA.flatMap((d) => d.volumes),
];

/**
 * Gameplay lamp zones. `castsLight: false` keeps them decal-only in the renderer
 * (no extra PointLights, which would tax every lit material on mobile).
 */
export const HARBOUR_STREET_LAMPS: LampZone[] = [
  { id: 'lamp-police-globes', x: -26.0, y: 2.6, z: 7.95, radius: 4.2, intensity: 0.55, turnsOnAt: 0, color: 0x7aa6ff, castsLight: false },
  { id: 'lamp-firehall-bays', x: -39.2, y: 4.5, z: 8.0, radius: 5.0, intensity: 0.6, turnsOnAt: 120, color: 0xffb35a, castsLight: false },
  { id: 'lamp-hospital-canopy', x: 36.6, y: 3.4, z: 8.6, radius: 6.0, intensity: 0.9, turnsOnAt: 0, color: 0xe6eeff, castsLight: false },
  { id: 'lamp-diner-neon', x: -8.5, y: 3.3, z: 20.3, radius: 4.0, intensity: 0.5, turnsOnAt: 0, color: 0xff5a8a, castsLight: false },
  { id: 'lamp-fish-shop', x: 11.8, y: 2.8, z: -17.5, radius: 4.5, intensity: 0.65, turnsOnAt: 120, color: 0xffb357, castsLight: false },
  { id: 'lamp-west-pier', x: -27.6, y: 2.35, z: -21.5, radius: 4.5, intensity: 0.75, turnsOnAt: 120, color: 0xffb866, castsLight: false },
  ...STREETLAMP_POSTS.map(
    (p): LampZone => ({
      id: p.id,
      x: p.x,
      y: STREETLAMP_HEAD_Y,
      // Lantern arm reaches over the street from the sidewalk
      z: p.side === 'north' ? p.z + 0.45 : p.z - 0.45,
      radius: 4.4,
      intensity: 0.5,
      turnsOnAt: 120,
      color: 0xffc27a,
      castsLight: false,
    })
  ),
];

export const HARBOUR_STREET_JUMPS: JumpLink[] = [
  ...perchLinks('police-steps', 'Steps', { x: -26.0, z: 9.1 }, { x: -26.0, y: 0.45, z: 8.0 }),
  ...perchLinks('firehall-bench', 'Bench', { x: -35.3, z: 1.1 }, { x: -34.2, y: 0.48, z: 1.1 }),
  ...perchLinks('hospital-bench', 'Bench', { x: 42.4, z: 8.4 }, { x: 42.4, y: 0.46, z: 7.45 }),
  ...perchLinks('diner-bins', 'Bins', { x: -8.9, z: 28.25 }, { x: -8.9, y: 1.07, z: 27.32 }),
  ...perchLinks('fish-crates', 'Fish Crates', { x: 16.7, z: -19.2 }, { x: 16.7, y: 0.72, z: -20.6 }),
  ...perchLinks('pier-lobster-traps', 'Lobster Traps', { x: -24.6, z: -21.6 }, { x: -23.5, y: 0.78, z: -21.6 }),
  // Police cruiser hood & roof traversal
  {
    id: 'jump-sidewalk-to-cruiser-hood',
    from: { x: -27.7, y: 0, z: 8.95 },
    to: { x: -27.7, y: 0.98, z: 10.55 },
    peakY: 1.62,
    triggerRadius: 1.05,
    label: 'Jump onto Cruiser Hood',
  },
  {
    id: 'jump-cruiser-hood-to-sidewalk',
    from: { x: -27.7, y: 0.98, z: 10.55 },
    to: { x: -27.7, y: 0, z: 8.95 },
    peakY: 1.62,
    triggerRadius: 1.05,
    label: 'Jump Down',
  },
  {
    id: 'jump-street-to-cruiser-hood',
    from: { x: -27.7, y: 0, z: 12.15 },
    to: { x: -27.7, y: 0.98, z: 10.55 },
    peakY: 1.62,
    triggerRadius: 1.05,
    label: 'Jump onto Cruiser Hood',
  },
  {
    id: 'jump-cruiser-hood-to-street',
    from: { x: -27.7, y: 0.98, z: 10.55 },
    to: { x: -27.7, y: 0, z: 12.15 },
    peakY: 1.62,
    triggerRadius: 1.05,
    label: 'Jump Down',
  },
  {
    id: 'jump-cruiser-hood-to-roof',
    from: { x: -27.55, y: 0.98, z: 10.55 },
    to: { x: -25.9, y: 1.58, z: 10.55 },
    peakY: 2.15,
    triggerRadius: 0.95,
    label: 'Climb onto Cruiser Roof',
  },
  {
    id: 'jump-cruiser-roof-to-hood',
    from: { x: -26.1, y: 1.58, z: 10.55 },
    to: { x: -27.6, y: 0.98, z: 10.55 },
    peakY: 2.05,
    triggerRadius: 0.95,
    label: 'Jump to Hood',
  },
  {
    id: 'jump-cruiser-roof-to-sidewalk',
    from: { x: -24.6, y: 1.58, z: 10.3 },
    to: { x: -24.6, y: 0, z: 8.85 },
    peakY: 2.25,
    triggerRadius: 1.05,
    label: 'Jump Down',
  },
  {
    id: 'jump-cruiser-roof-to-street',
    from: { x: -25.2, y: 1.58, z: 10.8 },
    to: { x: -25.2, y: 0, z: 12.25 },
    peakY: 2.25,
    triggerRadius: 1.05,
    label: 'Jump Down',
  },
  ...INTERIOR_DATA.flatMap((d) => d.jumps),
];

export const HARBOUR_STREET_LANDMARKS: LandmarkDef[] = [
  {
    id: 'landmark-police',
    name: 'Harbour Police Station',
    description: 'Stone station house with blue door globes. The cruiser out front leaves a dry gap underneath.',
    x: -26.0,
    z: 9.2,
    discoverRadius: 4.0,
  },
  {
    id: 'landmark-firehall',
    name: 'Firehall Bays',
    description: 'Open roll-up doors and a dry concrete floor. There is room to slip under the engine.',
    x: -39.2,
    z: 3.0,
    discoverRadius: 4.5,
  },
  {
    id: 'landmark-hospital',
    name: 'Harbour Hospital',
    description: 'A bright emergency canopy keeps the rain off, but nothing stays hidden under those lights for long.',
    x: 36.6,
    z: 8.9,
    discoverRadius: 4.5,
  },
  {
    id: 'landmark-bus-shelter',
    name: 'Bus Shelter',
    description: 'A glass shelter across the street. It keeps the rain off while leaving you in plain view.',
    x: -16.75,
    z: 18.0,
    discoverRadius: 2.8,
  },
  {
    id: 'landmark-diner',
    name: 'Harbour Street Diner',
    description: 'Neon glow and a deep awning. The red house porch next door hides a dry crawlspace.',
    x: -8.5,
    z: 19.6,
    discoverRadius: 3.5,
  },
  {
    id: 'landmark-fish-shop',
    name: 'Harbour Fish Shop & Wharf',
    description: 'A weathered timber wharf jutting over the dark harbour water. The deep covered walkway stays dry when the squall hits.',
    x: 11.8,
    z: -18.2,
    discoverRadius: 2.8,
  },
  {
    id: 'landmark-west-pier',
    name: 'Harbour Beacon Pier',
    description: 'A weathered timber pier jutting past the garage lot, topped by a sweeping red-and-white harbour beacon and stacked lobster traps.',
    x: -27.1,
    z: -20.6,
    discoverRadius: 4.0,
  },
  ...INTERIOR_DATA.flatMap((d) => d.landmarks),
];

/** Day 2 fallback bed (T7): Red House porch crawlspace, gated to Day 2+ so First Rain balance stays untouched. */
export const HARBOUR_STREET_BEDS: BedDef[] = [
  {
    id: 'bed-red-house-porch',
    name: 'Red House Porch Crawlspace',
    landmarkId: 'landmark-red-house',
    x: 7.0,
    y: 0,
    z: 19.9,
    radius: 1.15,
    minDay: 2,
  },
];

/** Day 2 neighbour feeding bowl (T6): placed out by the Kind Neighbour at t = 30s on Day 2+. */
export const HARBOUR_STREET_FOODS: FoodSourceDef[] = [
  {
    id: 'food-neighbour-bowl',
    name: "Neighbour's Fish Bowl",
    x: 10.4,
    y: 0,
    z: 19.8,
    interactRadius: 1.25,
    restoreAmount: 35,
    guardedByShopkeeper: false,
    scentTrail: [
      { x: 10.4, z: 18.2 },
      { x: 10.4, z: 19.0 },
      { x: 10.4, z: 19.8 },
    ],
    isOutdoors: true,
    minDay: 2,
    availableAt: 30,
  },
];

/**
 * Harbour Street & Town NPCs:
 * - All 10 Reference Citizens (`citizen-01`..`citizen-10`, with `#08` as the Day 2 Kind Neighbour)
 * - Role staff beyond the reference: Police Officers (with vision cones), Maritime Farmer,
 *   Hospital Doctor & Nurse/Paramedic, Firefighter, Wharf Fisherman, Postal Carrier, Diner Staff
 * - Day 2+ Yard Dog
 */
export const HARBOUR_STREET_NPCS: NpcDef[] = [
  // ========================
  // UNIFORMED PATROL (VISION CONES)
  // ========================
  {
    id: 'npc-police-1',
    kind: 'police',
    appearanceId: 'police-station',
    spawn: { x: -24.2, z: 9.05 },
    facing: Math.PI / 2,
    walkSpeed: 1.28,
    hasVisionCone: true,
    patrolBounds: { minX: -32.0, maxX: -20.0, minZ: 7.8, maxZ: 13.5 },
    route: [
      { x: -24.2, z: 9.05, pauseSeconds: 2.2, lookAngle: 0 },
      { x: -28.6, z: 9.05, pauseSeconds: 2.4, lookAngle: 0 },
      { x: -28.6, z: 12.6, pauseSeconds: 1.8, lookAngle: Math.PI / 2 },
      { x: -22.5, z: 12.6, pauseSeconds: 2.0, lookAngle: -Math.PI / 2 },
      { x: -22.5, z: 9.05, pauseSeconds: 1.8, lookAngle: -Math.PI / 2 },
    ],
  },
  {
    id: 'npc-police-2',
    kind: 'police',
    appearanceId: 'police-beat',
    spawn: { x: -18.0, z: 8.6 },
    facing: -Math.PI / 2,
    walkSpeed: 1.24,
    hasVisionCone: true,
    patrolBounds: { minX: -36.5, maxX: -14.5, minZ: 7.8, maxZ: 12.0 },
    route: [
      { x: -18.0, z: 8.6, pauseSeconds: 2.0, lookAngle: 0 },
      { x: -31.2, z: 8.6, pauseSeconds: 2.6, lookAngle: 0 },
      { x: -35.8, z: 8.6, pauseSeconds: 2.2, lookAngle: Math.PI / 2 },
      { x: -19.8, z: 8.6, pauseSeconds: 1.8, lookAngle: 0 },
    ],
  },

  // ========================
  // ROLE-SPECIFIC TOWN STAFF
  // ========================
  {
    id: 'npc-firefighter',
    kind: 'firefighter',
    appearanceId: 'firefighter',
    spawn: { x: -36.6, z: 6.2 },
    facing: 0,
    walkSpeed: 1.2,
    route: [
      { x: -36.6, z: 6.2, pauseSeconds: 3.0, lookAngle: 0 },
      { x: -36.6, z: 1.6, pauseSeconds: 2.8, lookAngle: -Math.PI / 2 },
      { x: -38.4, z: -1.4, pauseSeconds: 2.5, lookAngle: Math.PI },
      { x: -36.6, z: 8.45, pauseSeconds: 2.8, lookAngle: 0 },
    ],
  },
  {
    id: 'npc-hospital-doctor',
    kind: 'hospital',
    appearanceId: 'hospital-doctor',
    spawn: { x: 35.6, z: 5.5 },
    facing: 0,
    walkSpeed: 1.12,
    route: [
      { x: 35.6, z: 5.5, pauseSeconds: 3.4, lookAngle: 0 },
      { x: 38.6, z: 5.5, pauseSeconds: 2.8, lookAngle: -Math.PI / 4 },
      { x: 38.6, z: 8.6, pauseSeconds: 2.5, lookAngle: 0 },
      { x: 34.4, z: 8.6, pauseSeconds: 2.4, lookAngle: Math.PI },
    ],
  },
  {
    id: 'npc-hospital-nurse',
    kind: 'hospital',
    appearanceId: 'hospital-nurse',
    spawn: { x: 40.8, z: 8.55 },
    facing: Math.PI,
    walkSpeed: 1.22,
    route: [
      { x: 40.8, z: 8.55, pauseSeconds: 2.6, lookAngle: -Math.PI / 2 },
      { x: 43.8, z: 8.55, pauseSeconds: 2.8, lookAngle: 0 },
      { x: 40.6, z: 6.5, pauseSeconds: 2.4, lookAngle: -Math.PI / 2 },
      { x: 32.0, z: 8.6, pauseSeconds: 2.2, lookAngle: Math.PI / 2 },
    ],
  },
  {
    id: 'npc-farmer',
    kind: 'farmer',
    appearanceId: 'farmer',
    spawn: { x: 31.5, z: 19.3 },
    facing: -Math.PI / 2,
    walkSpeed: 1.08,
    shelterSpot: { x: 33.0, z: 19.8 },
    route: [
      { x: 31.5, z: 19.3, pauseSeconds: 3.2, lookAngle: Math.PI },
      { x: 35.2, z: 19.3, pauseSeconds: 3.0, lookAngle: 0 },
      { x: 38.6, z: 18.3, pauseSeconds: 2.4, lookAngle: Math.PI },
      { x: 28.5, z: 18.3, pauseSeconds: 2.2, lookAngle: Math.PI / 2 },
    ],
  },
  {
    id: 'npc-wharf-fisherman',
    kind: 'fisherman',
    appearanceId: 'wharf-fisherman',
    spawn: { x: 9.6, z: -18.4 },
    facing: 0,
    walkSpeed: 1.12,
    route: [
      { x: 9.6, z: -18.4, pauseSeconds: 3.0, lookAngle: 0 },
      { x: 14.4, z: -18.4, pauseSeconds: 2.8, lookAngle: Math.PI / 4 },
      { x: 16.8, z: -18.4, pauseSeconds: 2.6, lookAngle: Math.PI },
      { x: 13.0, z: -18.4, pauseSeconds: 2.4, lookAngle: 0 },
    ],
  },
  {
    id: 'npc-postal-carrier',
    kind: 'postal',
    appearanceId: 'postal-carrier',
    spawn: { x: -35.8, z: 18.4 },
    facing: Math.PI,
    walkSpeed: 1.25,
    shelterWaypoints: [
      { x: -32.2, z: 19.2 },
      { x: -19.2, z: 17.0 },
      { x: -16.8, z: 17.0 },
    ],
    shelterSpot: { x: -16.8, z: 17.9 },
    route: [
      { x: -35.8, z: 18.4, pauseSeconds: 2.6, lookAngle: -Math.PI / 2 },
      { x: -32.2, z: 18.4, pauseSeconds: 2.0, lookAngle: Math.PI / 2 },
      { x: -32.2, z: 19.3, pauseSeconds: 1.5, lookAngle: -Math.PI / 2 },
      { x: -40.5, z: 19.3, pauseSeconds: 2.4, lookAngle: Math.PI },
      { x: -40.5, z: 18.2, pauseSeconds: 2.0, lookAngle: Math.PI / 2 },
    ],
  },
  {
    id: 'npc-diner-staff',
    kind: 'diner',
    appearanceId: 'diner-staff',
    spawn: { x: -7.2, z: 19.5 },
    facing: Math.PI,
    walkSpeed: 1.15,
    shelterSpot: { x: -8.5, z: 19.7 },
    route: [
      { x: -7.2, z: 19.5, pauseSeconds: 3.4, lookAngle: Math.PI },
      { x: -10.8, z: 19.5, pauseSeconds: 3.0, lookAngle: Math.PI },
      { x: -8.5, z: 18.3, pauseSeconds: 2.2, lookAngle: Math.PI },
    ],
  },

  // ========================
  // 10 REFERENCE CITIZENS (#01 - #10)
  // ========================
  {
    id: 'npc-citizen-01',
    kind: 'citizen',
    appearanceId: 'citizen-01',
    spawn: { x: -28.0, z: 18.4 },
    facing: Math.PI / 2,
    walkSpeed: 1.02,
    shelterWaypoints: [
      { x: -19.2, z: 17.0 },
      { x: -17.3, z: 17.0 },
    ],
    shelterSpot: { x: -17.3, z: 17.9 },
    route: [
      { x: -28.0, z: 18.4, pauseSeconds: 2.8, lookAngle: Math.PI },
      { x: -20.5, z: 18.4, pauseSeconds: 2.6, lookAngle: Math.PI },
      { x: -20.5, z: 19.2, pauseSeconds: 1.8, lookAngle: -Math.PI / 2 },
      { x: -31.5, z: 19.2, pauseSeconds: 2.5, lookAngle: Math.PI / 2 },
    ],
  },
  {
    id: 'npc-citizen-02',
    kind: 'citizen',
    appearanceId: 'citizen-02',
    spawn: { x: -2.0, z: 18.4 },
    facing: Math.PI / 2,
    walkSpeed: 1.16,
    shelterWaypoints: [{ x: -6.2, z: 18.4 }],
    shelterSpot: { x: -6.2, z: 19.6 },
    route: [
      { x: -2.0, z: 18.4, pauseSeconds: 2.4, lookAngle: Math.PI },
      { x: 4.5, z: 18.4, pauseSeconds: 2.2, lookAngle: Math.PI / 2 },
      { x: 11.5, z: 18.4, pauseSeconds: 2.8, lookAngle: Math.PI },
      { x: 1.0, z: 18.4, pauseSeconds: 2.0, lookAngle: Math.PI },
    ],
  },
  {
    id: 'npc-citizen-03',
    kind: 'citizen',
    appearanceId: 'citizen-03',
    spawn: { x: -16.75, z: 17.85 },
    facing: Math.PI,
    walkSpeed: 1.24,
    shelterWaypoints: [
      { x: -14.2, z: 17.0 },
      { x: -16.75, z: 17.0 },
    ],
    shelterSpot: { x: -16.75, z: 17.9 },
    route: [
      { x: -16.75, z: 17.85, pauseSeconds: 3.4, lookAngle: Math.PI },
      { x: -14.2, z: 18.4, pauseSeconds: 2.0, lookAngle: Math.PI / 2 },
      { x: -10.5, z: 18.4, pauseSeconds: 2.4, lookAngle: Math.PI },
      { x: -14.2, z: 18.4, pauseSeconds: 1.4, lookAngle: -Math.PI / 2 },
    ],
  },
  {
    id: 'npc-citizen-04',
    kind: 'citizen',
    appearanceId: 'citizen-04',
    spawn: { x: -14.6, z: 8.6 },
    facing: -Math.PI / 2,
    walkSpeed: 1.16,
    shelterWaypoints: [
      { x: -18.2, z: 8.6 },
      { x: -18.2, z: 12.6 },
      { x: -35.8, z: 12.6 },
      { x: -35.8, z: 8.6 },
    ],
    shelterSpot: { x: -35.8, z: 6.4 },
    route: [
      { x: -14.6, z: 8.6, pauseSeconds: 2.8, lookAngle: 0 },
      { x: -18.2, z: 8.6, pauseSeconds: 2.2, lookAngle: -Math.PI / 2 },
      { x: -18.2, z: -2.5, pauseSeconds: 3.0, lookAngle: Math.PI },
      { x: -15.5, z: 8.6, pauseSeconds: 2.0, lookAngle: Math.PI / 2 },
    ],
  },
  {
    id: 'npc-citizen-05',
    kind: 'citizen',
    appearanceId: 'citizen-05',
    spawn: { x: 18.5, z: 8.7 },
    facing: Math.PI / 2,
    walkSpeed: 1.42,
    shelterSpot: { x: 35.8, z: 8.75 },
    route: [
      { x: 18.5, z: 8.7, pauseSeconds: 1.8, lookAngle: Math.PI / 2 },
      { x: 29.0, z: 8.7, pauseSeconds: 1.6, lookAngle: Math.PI / 2 },
      { x: 34.0, z: 8.7, pauseSeconds: 2.0, lookAngle: -Math.PI / 2 },
      { x: 21.0, z: 8.7, pauseSeconds: 1.5, lookAngle: -Math.PI / 2 },
    ],
  },
  {
    id: 'npc-citizen-06',
    kind: 'citizen',
    appearanceId: 'citizen-06',
    spawn: { x: 21.5, z: 18.4 },
    facing: Math.PI / 2,
    walkSpeed: 1.15,
    shelterWaypoints: [{ x: 31.8, z: 18.4 }],
    shelterSpot: { x: 31.8, z: 19.8 },
    route: [
      { x: 21.5, z: 18.4, pauseSeconds: 2.5, lookAngle: Math.PI },
      { x: 29.0, z: 18.4, pauseSeconds: 2.8, lookAngle: Math.PI },
      { x: 34.5, z: 18.4, pauseSeconds: 2.2, lookAngle: -Math.PI / 2 },
      { x: 24.0, z: 18.4, pauseSeconds: 2.0, lookAngle: -Math.PI / 2 },
    ],
  },
  {
    id: 'npc-citizen-07',
    kind: 'citizen',
    appearanceId: 'citizen-07',
    spawn: { x: -20.0, z: 19.2 },
    facing: Math.PI / 2,
    walkSpeed: 1.28,
    shelterWaypoints: [{ x: -6.8, z: 19.2 }],
    shelterSpot: { x: -6.8, z: 19.6 },
    route: [
      { x: -20.0, z: 19.2, pauseSeconds: 2.2, lookAngle: Math.PI },
      { x: -13.0, z: 19.2, pauseSeconds: 2.4, lookAngle: Math.PI },
      { x: -4.2, z: 19.2, pauseSeconds: 2.2, lookAngle: -Math.PI / 2 },
      { x: -13.0, z: 18.4, pauseSeconds: 1.8, lookAngle: -Math.PI / 2 },
    ],
  },
  {
    id: 'npc-neighbour',
    kind: 'neighbour',
    appearanceId: 'citizen-08',
    spawn: { x: 10.4, z: 18.6 },
    facing: 0,
    minDay: 2,
    walkSpeed: 1.05,
    feedsFoodId: 'food-neighbour-bowl',
    feedAtSec: 30,
    route: [
      { x: 10.4, z: 18.6, pauseSeconds: 26, lookAngle: 0 },
      { x: 10.4, z: 19.5, pauseSeconds: 6, lookAngle: 0 },
      { x: 10.4, z: 18.6, pauseSeconds: 40, lookAngle: Math.PI },
    ],
  },
  {
    id: 'npc-citizen-09',
    kind: 'citizen',
    appearanceId: 'citizen-09',
    spawn: { x: 22.8, z: 8.7 },
    facing: Math.PI / 2,
    walkSpeed: 1.18,
    shelterWaypoints: [{ x: 25.8, z: 8.7 }],
    shelterSpot: { x: 37.2, z: 8.75 },
    route: [
      { x: 22.8, z: 8.7, pauseSeconds: 2.6, lookAngle: 0 },
      { x: 29.8, z: 8.7, pauseSeconds: 2.4, lookAngle: -Math.PI / 2 },
      { x: 25.8, z: 7.4, pauseSeconds: 2.5, lookAngle: Math.PI },
      { x: 25.8, z: 8.7, pauseSeconds: 2.0, lookAngle: -Math.PI / 2 },
    ],
  },
  {
    id: 'npc-citizen-10',
    kind: 'citizen',
    appearanceId: 'citizen-10',
    spawn: { x: 14.2, z: 18.4 },
    facing: Math.PI,
    walkSpeed: 1.2,
    shelterWaypoints: [{ x: 34.0, z: 18.4 }],
    shelterSpot: { x: 34.0, z: 19.8 },
    route: [
      { x: 14.2, z: 18.4, pauseSeconds: 2.6, lookAngle: 0 },
      { x: 19.2, z: 18.4, pauseSeconds: 2.2, lookAngle: Math.PI },
      { x: 24.5, z: 18.4, pauseSeconds: 2.4, lookAngle: -Math.PI / 2 },
      { x: 11.0, z: 18.4, pauseSeconds: 2.2, lookAngle: Math.PI },
    ],
  },

  // ========================
  // DAY 2+ YARD DOG
  // ========================
  {
    id: 'npc-yard-dog',
    kind: 'dog',
    appearanceId: 'yard-dog',
    spawn: { x: 21.0, z: 27.8 },
    facing: Math.PI / 2,
    minDay: 2,
    scentRadius: 3.8,
    route: [
      { x: 21.0, z: 27.8, pauseSeconds: 3.0, lookAngle: Math.PI / 2 },
      { x: 22.0, z: 28.68, pauseSeconds: 0.2 },
      { x: 25.6, z: 28.68, pauseSeconds: 0.2 },
      { x: 26.5, z: 27.8, pauseSeconds: 3.0, lookAngle: -Math.PI / 2 },
      { x: 25.6, z: 28.68, pauseSeconds: 0.2 },
      { x: 22.0, z: 28.68, pauseSeconds: 0.2 },
    ],
  },
];
