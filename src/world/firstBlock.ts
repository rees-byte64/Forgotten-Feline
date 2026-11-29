import type { WorldDef } from './types';
import {
  HARBOUR_STREET_COVER,
  HARBOUR_STREET_INTERIORS,
  HARBOUR_STREET_JUMPS,
  HARBOUR_STREET_LAMPS,
  HARBOUR_STREET_LANDMARKS,
  HARBOUR_STREET_SOLIDS,
  HARBOUR_STREET_SURFACES,
} from './harbourStreet';

export const CAT_RADIUS = 0.22;
export const CAT_HEIGHT = 0.38;
export const HUMAN_RADIUS = 0.32;
export const HUMAN_HEIGHT = 1.75;

/**
 * Authored First Rain harbour-town block (~44m x 34m playable block).
 * Coordinates: metres, Y-up, XZ ground plane.
 * Camera sits South-East (+X, +Y, +Z) looking North-West (-X, 0, -Z):
 * - Street runs along X at z = +9..+14
 * - Alley / Loading Lane runs along Z at x = -1..+2.6
 * - Corner Store sits on -X side of alley (x = -13.5..-3.0, z = -3.2..+7.6)
 * - Blue House sits on +X side of alley (x = +7.5..+15.0, z = -3.5..+5.5) with porch at x = +5.0..+7.5
 * - Second House sits further +X (x = +17.5..+21.0, z = -2.5..+6.5) with covered side passage at x = +15.0..+17.5
 * - Old Garage sits north across the gravel lot (x = -11.5..-3.5, z = -16.0..-10.0)
 * - Harbour water stretches north beyond z < -17.5
 *
 * Harbour Street expansion (see harbourStreet.ts): the street continues west to the
 * police station & firehall and east to the hospital, with a row of shops & houses
 * across the street (z = 20.5..26.5). Those entries are appended to each list below;
 * the original First Rain entries keep their positions so routes and tuning hold.
 */
export const FIRST_BLOCK: WorldDef = {
  id: 'first-rain-harbour-block',
  name: 'First Rain — Harbour Block',
  bounds: {
    minX: -46.0,
    maxX: 47.0,
    minZ: -17.0,
    maxZ: 29.0,
  },
  catSpawn: {
    x: -1.8,
    y: 0,
    z: -12.4,
    facing: 0, // facing +Z down the alley toward Corner Store & Blue House
  },
  solids: [
    // ========================
    // OLD GARAGE (x: -11.5..-3.5, z: -16.0..-10.0)
    // ========================
    {
      id: 'garage-wall-north',
      minX: -11.5,
      maxX: -3.5,
      minY: 0,
      maxY: 3.4,
      minZ: -16.0,
      maxZ: -15.6,
      occludesSight: true,
    },
    {
      id: 'garage-wall-west',
      minX: -11.5,
      maxX: -11.1,
      minY: 0,
      maxY: 3.4,
      minZ: -16.0,
      maxZ: -10.0,
      occludesSight: true,
    },
    {
      id: 'garage-wall-south',
      minX: -11.5,
      maxX: -3.5,
      minY: 0,
      maxY: 3.4,
      minZ: -10.4,
      maxZ: -10.0,
      occludesSight: true,
    },
    {
      id: 'garage-wall-east-north',
      minX: -3.9,
      maxX: -3.5,
      minY: 0,
      maxY: 3.4,
      minZ: -16.0,
      maxZ: -13.9,
      occludesSight: true,
    },
    {
      id: 'garage-wall-east-south',
      minX: -3.9,
      maxX: -3.5,
      minY: 0,
      maxY: 3.4,
      minZ: -12.5,
      maxZ: -10.0,
      occludesSight: true,
    },
    // Permanent siding cat-gap lintel (clearance 0.58m > cat height 0.38m)
    {
      id: 'garage-siding-lintel',
      minX: -3.9,
      maxX: -3.5,
      minY: 0.58,
      maxY: 3.4,
      minZ: -13.9,
      maxZ: -12.5,
      occludesSight: false,
      blocksHuman: true,
    },
    // Workbench inside garage (west side, keeps plenty of room around bed)
    {
      id: 'garage-workbench',
      minX: -11.0,
      maxX: -9.8,
      minY: 0,
      maxY: 0.9,
      minZ: -15.4,
      maxZ: -12.2,
      occludesSight: true,
    },

    // ========================
    // CORNER STORE (x: -13.5..-3.0, z: -3.2..+7.6)
    // Retail front is solid; Stockroom (x: -10.2..-3.0, z: -3.2..+4.4) is enterable
    // ========================
    {
      id: 'store-retail-front',
      minX: -13.5,
      maxX: -3.0,
      minY: 0,
      maxY: 4.5,
      minZ: 4.4,
      maxZ: 7.6,
      occludesSight: true,
    },
    {
      id: 'store-back-solid-west',
      minX: -13.5,
      maxX: -10.2,
      minY: 0,
      maxY: 4.5,
      minZ: -3.2,
      maxZ: 4.4,
      occludesSight: true,
    },
    // Stockroom north wall with cat-only vent exit at x: -6.9..-5.5
    {
      id: 'store-stockroom-north-west',
      minX: -10.2,
      maxX: -6.9,
      minY: 0,
      maxY: 4.5,
      minZ: -3.2,
      maxZ: -2.8,
      occludesSight: true,
    },
    {
      id: 'store-stockroom-north-east',
      minX: -5.5,
      maxX: -3.0,
      minY: 0,
      maxY: 4.5,
      minZ: -3.2,
      maxZ: -2.8,
      occludesSight: true,
    },
    {
      id: 'store-cat-exit-lintel',
      minX: -6.9,
      maxX: -5.5,
      minY: 0.56,
      maxY: 4.5,
      minZ: -3.2,
      maxZ: -2.8,
      occludesSight: false,
      blocksHuman: true,
    },
    // Stockroom east wall with service door at z: +2.7..+4.1
    {
      id: 'store-stockroom-east-north',
      minX: -3.4,
      maxX: -3.0,
      minY: 0,
      maxY: 4.5,
      minZ: -3.2,
      maxZ: 2.7,
      occludesSight: true,
    },
    {
      id: 'store-stockroom-east-south',
      minX: -3.4,
      maxX: -3.0,
      minY: 0,
      maxY: 4.5,
      minZ: 4.1,
      maxZ: 4.4,
      occludesSight: true,
    },
    // Dynamic service door (closes at 150s = 2:30)
    {
      id: 'store-service-door-leaf',
      minX: -3.35,
      maxX: -3.05,
      minY: 0,
      maxY: 2.35,
      minZ: 2.7,
      maxZ: 4.1,
      occludesSight: true,
      doorId: 'store-service-door',
    },
    // Stockroom interior shelving rack (center-west, leaves clear walk path to cat exit)
    {
      id: 'store-interior-shelf',
      minX: -9.8,
      maxX: -8.5,
      minY: 0,
      maxY: 2.1,
      minZ: -1.8,
      maxZ: 2.6,
      occludesSight: true,
    },

    // ========================
    // CORNER STORE EXTERIOR PROPS (Alley Cover & Jump Crates)
    // ========================
    {
      id: 'store-dumpster',
      minX: -2.95,
      maxX: -1.35,
      minY: 0,
      maxY: 1.38,
      minZ: 0.55,
      maxZ: 1.95,
      occludesSight: true,
    },
    {
      id: 'store-front-crates',
      minX: -2.95,
      maxX: -1.8,
      minY: 0,
      maxY: 1.05,
      minZ: 4.65,
      maxZ: 6.25,
      occludesSight: true,
    },
    // Jump Route #1 solids (walkable on top)
    {
      id: 'loading-crate-south',
      minX: -2.95,
      maxX: -1.75,
      minY: 0,
      maxY: 0.65,
      minZ: -0.75,
      maxZ: 0.25,
      occludesSight: true,
    },
    {
      id: 'loading-ledge-mid',
      minX: -2.95,
      maxX: -1.75,
      minY: 0,
      maxY: 1.25,
      minZ: -2.45,
      maxZ: -0.85,
      occludesSight: true,
    },
    {
      id: 'loading-crate-north',
      minX: -2.95,
      maxX: -1.75,
      minY: 0,
      maxY: 0.65,
      minZ: -3.55,
      maxZ: -2.55,
      occludesSight: true,
    },

    // ========================
    // PARKED BLUE CAR (Street Foreground: x: -6.8..-2.2, z: +9.6..+11.5)
    // Undercarriage minY = 0.48 allows cat (0.38m) to sneak underneath!
    // ========================
    {
      id: 'parked-car-chassis',
      minX: -6.8,
      maxX: -2.2,
      minY: 0.48,
      maxY: 1.85,
      minZ: 9.6,
      maxZ: 11.5,
      occludesSight: true,
      blocksHuman: true,
    },
    {
      id: 'parked-car-wheel-fl',
      minX: -6.35,
      maxX: -5.65,
      minY: 0,
      maxY: 0.52,
      minZ: 9.55,
      maxZ: 9.95,
    },
    {
      id: 'parked-car-wheel-fr',
      minX: -6.35,
      maxX: -5.65,
      minY: 0,
      maxY: 0.52,
      minZ: 11.15,
      maxZ: 11.55,
    },
    {
      id: 'parked-car-wheel-rl',
      minX: -3.35,
      maxX: -2.65,
      minY: 0,
      maxY: 0.52,
      minZ: 9.55,
      maxZ: 9.95,
    },
    {
      id: 'parked-car-wheel-rr',
      minX: -3.35,
      maxX: -2.65,
      minY: 0,
      maxY: 0.52,
      minZ: 11.15,
      maxZ: 11.55,
    },

    // ========================
    // BLUE HOUSE & PORCH CRAWLSPACE (x: +7.5..+15.0, z: -3.5..+5.5)
    // ========================
    {
      id: 'blue-house-main',
      minX: 7.5,
      maxX: 15.0,
      minY: 0,
      maxY: 5.4,
      minZ: -3.5,
      maxZ: 5.5,
      occludesSight: true,
    },
    // Porch deck overhead (minY = 0.62 -> cat crawls safely underneath to Bed B!)
    {
      id: 'blue-house-porch-deck',
      minX: 5.0,
      maxX: 7.5,
      minY: 0.62,
      maxY: 1.05,
      minZ: 0.2,
      maxZ: 5.2,
      occludesSight: false,
      blocksHuman: true,
    },
    // Porch front steps (west center, solid)
    {
      id: 'blue-house-porch-steps',
      minX: 4.15,
      maxX: 5.1,
      minY: 0,
      maxY: 0.72,
      minZ: 1.9,
      maxZ: 3.5,
      occludesSight: true,
    },
    // Porch corner support posts
    {
      id: 'blue-house-porch-post-nw',
      minX: 5.0,
      maxX: 5.25,
      minY: 0,
      maxY: 3.1,
      minZ: 0.2,
      maxZ: 0.45,
    },
    {
      id: 'blue-house-porch-post-sw',
      minX: 5.0,
      maxX: 5.25,
      minY: 0,
      maxY: 3.1,
      minZ: 4.95,
      maxZ: 5.2,
    },
    // Back steps by Food B
    {
      id: 'blue-house-back-steps',
      minX: 10.2,
      maxX: 12.4,
      minY: 0,
      maxY: 0.55,
      minZ: -4.35,
      maxZ: -3.5,
    },

    // ========================
    // WHITE PICKET FENCE AROUND BLUE HOUSE YARD
    // ========================
    {
      id: 'fence-alley-north',
      minX: 2.65,
      maxX: 2.95,
      minY: 0,
      maxY: 1.15,
      minZ: -3.4,
      maxZ: -0.2,
      occludesSight: false,
    },
    // Jump Route #2: Low fence section (top y = 0.72, jumpable from alley or yard!)
    {
      id: 'fence-alley-low-jump',
      minX: 2.65,
      maxX: 2.95,
      minY: 0,
      maxY: 0.72,
      minZ: -0.2,
      maxZ: 1.6,
      occludesSight: false,
    },
    {
      id: 'fence-alley-mid',
      minX: 2.65,
      maxX: 2.95,
      minY: 0,
      maxY: 1.15,
      minZ: 1.6,
      maxZ: 4.8,
      occludesSight: false,
    },
    // Broken picket cat gap at z = +4.8..+6.0 (open at floor!)
    {
      id: 'fence-alley-south',
      minX: 2.65,
      maxX: 2.95,
      minY: 0,
      maxY: 1.15,
      minZ: 6.0,
      maxZ: 8.5,
      occludesSight: false,
    },
    // Street front fence with walkway opening at x = +5.2..+6.8
    {
      id: 'fence-street-west',
      minX: 2.65,
      maxX: 5.2,
      minY: 0,
      maxY: 1.15,
      minZ: 8.25,
      maxZ: 8.55,
      occludesSight: false,
    },
    {
      id: 'fence-street-east',
      minX: 6.8,
      maxX: 14.9,
      minY: 0,
      maxY: 1.15,
      minZ: 8.25,
      maxZ: 8.55,
      occludesSight: false,
    },
    // Backyard north fence with wide west lane opening & east passage opening
    {
      id: 'fence-backyard-north',
      minX: 6.6,
      maxX: 14.8,
      minY: 0,
      maxY: 1.15,
      minZ: -9.6,
      maxZ: -9.3,
      occludesSight: false,
    },

    // ========================
    // SECOND HOUSE (x: +17.5..+21.0, z: -2.5..+6.5)
    // Covered Side Passage sits between Blue House (15.0) and Second House (17.5)
    // ========================
    {
      id: 'second-house-main',
      minX: 17.5,
      maxX: 21.0,
      minY: 0,
      maxY: 4.8,
      minZ: -2.5,
      maxZ: 6.5,
      occludesSight: true,
    },
    // Side fence connecting back of Second House to backyard perimeter with cat gap at x: 15.1..17.4
    {
      id: 'fence-second-house-back',
      minX: 17.5,
      maxX: 20.5,
      minY: 0,
      maxY: 1.15,
      minZ: -9.6,
      maxZ: -9.3,
      occludesSight: false,
    },
    ...HARBOUR_STREET_SOLIDS,
  ],

  surfaces: [
    // Ground plane across entire block
    {
      id: 'ground',
      minX: -50,
      maxX: 50,
      minZ: -18,
      maxZ: 30,
      elevation: 0,
      label: 'Ground',
    },
    // Loading bay crates & ledge (Jump Route #1)
    {
      id: 'surface-crate-south',
      minX: -2.95,
      maxX: -1.75,
      minZ: -0.75,
      maxZ: 0.25,
      elevation: 0.65,
      label: 'Wooden Crate',
    },
    {
      id: 'surface-loading-ledge',
      minX: -2.95,
      maxX: -1.75,
      minZ: -2.45,
      maxZ: -0.85,
      elevation: 1.25,
      label: 'Loading Ledge',
    },
    {
      id: 'surface-crate-north',
      minX: -2.95,
      maxX: -1.75,
      minZ: -3.55,
      maxZ: -2.55,
      elevation: 0.65,
      label: 'North Crate',
    },
    // Low picket fence perch (Jump Route #2)
    {
      id: 'surface-low-fence',
      minX: 2.55,
      maxX: 3.05,
      minZ: -0.2,
      maxZ: 1.6,
      elevation: 0.72,
      label: 'Low Fence',
    },
    ...HARBOUR_STREET_SURFACES,
  ],

  coverZones: [
    {
      id: 'cover-garage-interior',
      label: 'Old Garage',
      minX: -11.3,
      maxX: -3.6,
      minZ: -15.8,
      maxZ: -10.1,
      kind: 'indoor',
      shadeFactor: 0.12,
    },
    {
      id: 'cover-stockroom-interior',
      label: 'Store Stockroom',
      minX: -10.2,
      maxX: -3.1,
      minZ: -3.1,
      maxZ: 4.3,
      kind: 'indoor',
      shadeFactor: 0.25,
    },
    {
      id: 'cover-loading-awning',
      label: 'Loading Bay Awning',
      minX: -3.0,
      maxX: 0.3,
      minZ: -3.6,
      maxZ: 0.5,
      kind: 'awning',
      shadeFactor: 0.45,
    },
    {
      id: 'cover-storefront-awning',
      label: 'Storefront Awning',
      minX: -13.3,
      maxX: -3.1,
      minZ: 7.5,
      maxZ: 9.3,
      kind: 'awning',
      shadeFactor: 0.55,
    },
    {
      id: 'cover-under-car',
      label: 'Under Parked Car',
      minX: -6.7,
      maxX: -2.3,
      minZ: 9.65,
      maxZ: 11.45,
      kind: 'awning',
      shadeFactor: 0.18,
    },
    {
      id: 'cover-porch-crawlspace',
      label: 'Blue House Porch',
      minX: 4.9,
      maxX: 7.5,
      minZ: 0.1,
      maxZ: 5.3,
      kind: 'indoor',
      shadeFactor: 0.15,
    },
    {
      id: 'cover-second-house-passage',
      label: 'Covered Side Passage',
      minX: 15.0,
      maxX: 17.5,
      minZ: -3.5,
      maxZ: 6.5,
      kind: 'awning',
      shadeFactor: 0.22,
    },
    ...HARBOUR_STREET_COVER,
  ],

  interiorVolumes: [
    {
      id: 'interior-garage',
      buildingId: 'garage',
      minX: -11.5,
      maxX: -3.3,
      minZ: -16.0,
      maxZ: -10.0,
    },
    {
      id: 'interior-stockroom',
      buildingId: 'stockroom',
      minX: -10.3,
      maxX: -2.9,
      minZ: -3.2,
      maxZ: 4.4,
    },
    {
      id: 'interior-porch',
      buildingId: 'porch',
      minX: 4.9,
      maxX: 7.5,
      minZ: 0.1,
      maxZ: 5.3,
    },
    ...HARBOUR_STREET_INTERIORS,
  ],

  lamps: [
    // Gooseneck lamp above Corner Store service door (brightest hazard!)
    {
      id: 'lamp-store-service',
      x: -2.4,
      y: 3.1,
      z: 3.4,
      radius: 5.6,
      intensity: 0.92,
      turnsOnAt: 0, // warm lamp already on at dusk, intensifies at warning
      color: 0xffb357,
    },
    // Corner Store storefront windows
    {
      id: 'lamp-store-front',
      x: -8.0,
      y: 2.3,
      z: 8.2,
      radius: 5.5,
      intensity: 0.65,
      turnsOnAt: 120,
      color: 0xffc069,
    },
    // Loading bay work bulb (switches on at Storm Warning 2:00)
    {
      id: 'lamp-loading-bay',
      x: -1.4,
      y: 2.8,
      z: -1.5,
      radius: 4.6,
      intensity: 0.68,
      turnsOnAt: 120,
      color: 0xffba63,
    },
    // Blue House porch lantern (switches on at Storm Warning 2:00)
    {
      id: 'lamp-blue-porch',
      x: 5.4,
      y: 2.6,
      z: 2.7,
      radius: 4.8,
      intensity: 0.6,
      turnsOnAt: 120,
      color: 0xffaa4c,
    },
    ...HARBOUR_STREET_LAMPS,
  ],

  foods: [
    {
      id: 'food-store-scrap',
      name: 'Deli Scrap by Dumpster',
      x: -1.45,
      y: 0.05,
      z: 2.35,
      interactRadius: 1.25,
      restoreAmount: 35,
      guardedByShopkeeper: true,
      isOutdoors: true,
      scentTrail: [
        { x: -1.45, z: 2.35 },
        { x: -0.6, z: 2.8 },
        { x: 0.6, z: 3.8 },
        { x: 0.4, z: 5.8 },
        { x: -0.9, z: 7.4 },
        { x: -2.4, z: 8.8 },
      ],
    },
    {
      id: 'food-yard-bowl',
      name: 'Back Steps Bowl',
      x: 11.3,
      y: 0.05,
      z: -5.2,
      interactRadius: 1.3,
      restoreAmount: 35,
      guardedByShopkeeper: false,
      isOutdoors: true,
      scentTrail: [
        { x: 11.3, z: -5.2 },
        { x: 9.2, z: -6.5 },
        { x: 6.4, z: -7.5 },
        { x: 4.2, z: -8.6 },
        { x: 13.8, z: -5.5 },
        { x: 16.2, z: -4.2 },
        { x: 16.2, z: -1.2 },
        { x: 16.2, z: 2.5 },
      ],
    },
  ],

  beds: [
    {
      id: 'bed-garage',
      name: 'Old Garage Bed',
      landmarkId: 'landmark-garage',
      x: -7.6,
      y: 0,
      z: -13.2,
      radius: 1.55,
    },
    {
      id: 'bed-porch',
      name: 'Porch Crawlspace Bed',
      landmarkId: 'landmark-porch',
      x: 6.3,
      y: 0,
      z: 2.6,
      radius: 1.45,
    },
  ],

  jumpLinks: [
    // Jump Route #1: Floor <-> South Crate <-> Loading Ledge <-> North Crate <-> Floor
    {
      id: 'jump-floor-to-crate-s',
      from: { x: -1.1, y: 0, z: -0.25 },
      to: { x: -2.35, y: 0.65, z: -0.25 },
      peakY: 1.25,
      triggerRadius: 0.95,
      label: 'Jump onto Crate',
    },
    {
      id: 'jump-crate-s-to-floor',
      from: { x: -2.35, y: 0.65, z: -0.25 },
      to: { x: -1.0, y: 0, z: -0.25 },
      peakY: 1.15,
      triggerRadius: 0.95,
      label: 'Jump Down',
    },
    {
      id: 'jump-crate-s-to-ledge',
      from: { x: -2.35, y: 0.65, z: -0.25 },
      to: { x: -2.35, y: 1.25, z: -1.45 },
      peakY: 1.95,
      triggerRadius: 0.95,
      label: 'Jump onto Ledge',
    },
    {
      id: 'jump-ledge-to-crate-s',
      from: { x: -2.35, y: 1.25, z: -1.25 },
      to: { x: -2.35, y: 0.65, z: -0.25 },
      peakY: 1.75,
      triggerRadius: 0.95,
      label: 'Jump to Crate',
    },
    {
      id: 'jump-ledge-to-crate-n',
      from: { x: -2.35, y: 1.25, z: -2.05 },
      to: { x: -2.35, y: 0.65, z: -3.05 },
      peakY: 1.75,
      triggerRadius: 0.95,
      label: 'Jump to Crate',
    },
    {
      id: 'jump-crate-n-to-ledge',
      from: { x: -2.35, y: 0.65, z: -3.05 },
      to: { x: -2.35, y: 1.25, z: -1.85 },
      peakY: 1.95,
      triggerRadius: 0.95,
      label: 'Jump onto Ledge',
    },
    {
      id: 'jump-crate-n-to-floor',
      from: { x: -2.35, y: 0.65, z: -3.05 },
      to: { x: -1.0, y: 0, z: -3.05 },
      peakY: 1.15,
      triggerRadius: 0.95,
      label: 'Jump Down',
    },
    {
      id: 'jump-floor-to-crate-n',
      from: { x: -1.1, y: 0, z: -3.05 },
      to: { x: -2.35, y: 0.65, z: -3.05 },
      peakY: 1.25,
      triggerRadius: 0.95,
      label: 'Jump onto Crate',
    },
    // Safety step-down straight off loading ledge to alley floor
    {
      id: 'jump-ledge-to-alley',
      from: { x: -2.05, y: 1.25, z: -1.65 },
      to: { x: -0.75, y: 0, z: -1.65 },
      peakY: 1.9,
      triggerRadius: 0.95,
      label: 'Jump Down',
    },

    // Jump Route #2: Alley Floor <-> Low Picket Fence <-> Blue House Yard
    {
      id: 'jump-alley-to-fence',
      from: { x: 2.0, y: 0, z: 0.7 },
      to: { x: 2.8, y: 0.72, z: 0.7 },
      peakY: 1.32,
      triggerRadius: 0.95,
      label: 'Jump onto Fence',
    },
    {
      id: 'jump-fence-to-yard',
      from: { x: 2.8, y: 0.72, z: 0.7 },
      to: { x: 3.75, y: 0, z: 0.7 },
      peakY: 1.22,
      triggerRadius: 0.95,
      label: 'Jump into Yard',
    },
    {
      id: 'jump-yard-to-fence',
      from: { x: 3.65, y: 0, z: 0.7 },
      to: { x: 2.8, y: 0.72, z: 0.7 },
      peakY: 1.32,
      triggerRadius: 0.95,
      label: 'Jump onto Fence',
    },
    {
      id: 'jump-fence-to-alley',
      from: { x: 2.8, y: 0.72, z: 0.7 },
      to: { x: 1.85, y: 0, z: 0.7 },
      peakY: 1.22,
      triggerRadius: 0.95,
      label: 'Jump to Alley',
    },
    ...HARBOUR_STREET_JUMPS,
  ],

  landmarks: [
    {
      id: 'landmark-garage',
      name: 'Old Garage',
      description: 'Weathered timber shed with a permanent siding gap and dry rag bed.',
      x: -7.5,
      z: -13.0,
      discoverRadius: 4.5,
    },
    {
      id: 'landmark-store',
      name: 'Corner Store Alley',
      description: 'Brick harbour market with a glowing service lamp, crates, and dumpster scraps.',
      x: -1.5,
      z: 2.5,
      discoverRadius: 4.2,
    },
    {
      id: 'landmark-stockroom',
      name: 'Store Stockroom',
      description: 'Service room with a hidden cat-sized vent opening toward the garage lot.',
      x: -6.2,
      z: 0.8,
      discoverRadius: 3.5,
    },
    {
      id: 'landmark-car',
      name: 'Parked Blue Hatchback',
      description: 'Low-slung shade and rain shelter along the wet street curb.',
      x: -4.5,
      z: 10.5,
      discoverRadius: 3.0,
    },
    {
      id: 'landmark-porch',
      name: 'Blue House Porch',
      description: 'Crawlspace shelter with a warm dry bed hidden beneath the timber steps.',
      x: 6.3,
      z: 2.6,
      discoverRadius: 3.2,
    },
    {
      id: 'landmark-passage',
      name: 'Covered Side Passage',
      description: 'Quiet dry walkway linking the front street to the backyard bowl.',
      x: 16.2,
      z: 1.5,
      discoverRadius: 3.5,
    },
    {
      id: 'landmark-backyard',
      name: 'Back Steps Bowl',
      description: 'A stray bowl tucked behind the blue house away from the store lamp.',
      x: 11.3,
      z: -5.2,
      discoverRadius: 3.5,
    },
    ...HARBOUR_STREET_LANDMARKS,
  ],

  shopkeeper: {
    id: 'shopkeeper-clerk',
    spawn: { x: -4.6, z: 3.3 },
    facing: Math.PI / 2,
    // Routine while stockroom service door is open (0:00 - 2:30)
    openRoute: [
      { x: -5.8, z: 2.4, pauseSeconds: 2.2, lookAngle: Math.PI / 2 },
      { x: -3.8, z: 3.35, pauseSeconds: 0.4 },
      { x: -1.1, z: 3.35, pauseSeconds: 2.0, lookAngle: Math.PI / 4 },
      { x: -0.4, z: 0.4, pauseSeconds: 0.8, lookAngle: -Math.PI * 0.7 },
      { x: -0.6, z: -2.4, pauseSeconds: 3.0, lookAngle: -Math.PI / 2 },
      { x: -0.2, z: 2.6, pauseSeconds: 1.8, lookAngle: 0 },
      { x: -0.8, z: 5.8, pauseSeconds: 2.5, lookAngle: Math.PI / 3 },
      { x: -1.2, z: 3.35, pauseSeconds: 0.6, lookAngle: -Math.PI / 2 },
    ],
    // Exterior routine once service door closes at 2:30 (150s)
    closedRoute: [
      { x: -1.1, z: 3.4, pauseSeconds: 2.4, lookAngle: Math.PI / 3 },
      { x: -0.3, z: 0.3, pauseSeconds: 1.2, lookAngle: -Math.PI / 2 },
      { x: -0.7, z: -2.6, pauseSeconds: 2.8, lookAngle: -Math.PI / 3 },
      { x: 0.2, z: 1.8, pauseSeconds: 2.2, lookAngle: 0.2 },
      { x: -0.9, z: 6.4, pauseSeconds: 2.6, lookAngle: Math.PI / 2 },
    ],
  },
};
