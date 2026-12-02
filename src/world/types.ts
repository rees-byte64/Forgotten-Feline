export const CAT_RADIUS = 0.22;
export const CAT_HEIGHT = 0.38;
export const HUMAN_RADIUS = 0.32;
export const HUMAN_HEIGHT = 1.75;
export const DOG_RADIUS = 0.26;
export const DOG_HEIGHT = 0.55;

export interface BuildingFootprint {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Wall / eave height (m). Gabled roofs rise above this visually. */
  height: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Box3D {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  /** Blocks line of sight for human NPCs */
  occludesSight?: boolean;
  /** Only blocks when this dynamic door is closed */
  doorId?: string;
  /** True if solid blocks humans even when cat can crawl under (minY > catHeight) */
  blocksHuman?: boolean;
}

export interface WalkableSurface {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  elevation: number;
  label?: string;
}

export interface CoverZone {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** 'awning' = temporary cover (stops rain, dries slowly), 'indoor' = full shelter room */
  kind: 'awning' | 'indoor';
  /** Exposure multiplier inside this zone (e.g. 0.25 under car, 0.5 under awning) */
  shadeFactor: number;
}

export interface InteriorVolume {
  id: string;
  buildingId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface LampZone {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Intensity contribution to exposure (0..1) when active */
  intensity: number;
  /** Simulation time in seconds when this lamp switches on (0 = always on) */
  turnsOnAt: number;
  color: number;
  /**
   * Render a real PointLight for this lamp (default true). Lamps that set this
   * to false keep identical gameplay exposure but render with glow decals only.
   */
  castsLight?: boolean;
}

export interface FoodSourceDef {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  interactRadius: number;
  restoreAmount: number;
  /** Whether shopkeeper approaching nearby can block eating */
  guardedByShopkeeper?: boolean;
  /** Authored scent breadcrumb trail leading from nearby approaches to the food */
  scentTrail: Vec2[];
  /** Whether the food is outdoors (rain shrinks outdoor scent range) */
  isOutdoors: boolean;
  /** First day this food source is active (default 1) */
  minDay?: number;
  /** Simulation time in seconds when this food becomes available on its day (default 0) */
  availableAt?: number;
}

export interface BedDef {
  id: string;
  name: string;
  landmarkId: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  /** First day this bed is active (default 1) */
  minDay?: number;
}

export interface JumpLink {
  id: string;
  from: Vec3;
  to: Vec3;
  peakY: number;
  triggerRadius: number;
  label: string;
}

export interface LandmarkDef {
  id: string;
  name: string;
  description: string;
  x: number;
  z: number;
  discoverRadius: number;
}

export interface Waypoint {
  x: number;
  z: number;
  pauseSeconds: number;
  lookAngle?: number;
}

export type NpcKind =
  | 'shopkeeper'
  | 'neighbour'
  | 'dog'
  | 'police'
  | 'hospital'
  | 'firefighter'
  | 'farmer'
  | 'fisherman'
  | 'postal'
  | 'diner'
  | 'citizen';

export interface NpcDef {
  id: string;
  kind: NpcKind;
  /** Visual profile key in humanProfiles.ts (or 'yard-dog' for dog) */
  appearanceId: string;
  spawn: Vec2;
  facing: number;
  route: Waypoint[];
  /** First day this NPC is active (default 1) */
  minDay?: number;
  /** Walking speed in m/s (default 1.2) */
  walkSpeed?: number;
  /** Enables human sight cone & ALERT -> APPROACH -> RETURN behaviour */
  hasVisionCone?: boolean;
  /** Optional bounds clamping APPROACH pursuit so beat officers stay in their district */
  patrolBounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Optional intermediate corridor waypoints before shelterSpot so storm paths clear buildings/glass */
  shelterWaypoints?: Vec2[];
  /** Optional covered spot where non-uniformed citizens shelter during storm phase */
  shelterSpot?: Vec2;
  /** For 'dog': short-range scent/hearing detection radius (m) */
  scentRadius?: number;
  /** For 'neighbour': food ID placed out on schedule */
  feedsFoodId?: string;
  /** For 'neighbour': simulation time (s) when food is placed */
  feedAtSec?: number;
}

export interface NpcState {
  id: string;
  kind: NpcKind;
  appearanceId: string;
  x: number;
  z: number;
  facing: number;
  headAngle: number;
  mode: NpcMode;
  suspicion: number; // 0..1
  waypointIndex: number;
  pauseTimer: number;
  active: boolean;
  hasFedToday: boolean;
  distanceWalked: number;
  hasVisionCone: boolean;
  hasLineOfSight: boolean;
  lastSeenPos: Vec2 | null;
  approachTimer: number;
  sheltering: boolean;
  shelterIndex: number;
}

export interface WorldDef {
  id: string;
  name: string;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  catSpawn: {
    x: number;
    y: number;
    z: number;
    facing: number;
  };
  solids: Box3D[];
  surfaces: WalkableSurface[];
  coverZones: CoverZone[];
  interiorVolumes: InteriorVolume[];
  lamps: LampZone[];
  foods: FoodSourceDef[];
  beds: BedDef[];
  jumpLinks: JumpLink[];
  landmarks: LandmarkDef[];
  shopkeeper: {
    id: string;
    spawn: Vec2;
    facing: number;
    openRoute: Waypoint[];
    closedRoute: Waypoint[];
  };
  /** Additional generalised NPCs (e.g. kind neighbour, yard dog) */
  npcs?: NpcDef[];
}

export type WeatherPhase = 'dry' | 'warning' | 'storm' | 'clearing';

export type NpcMode = 'ROUTINE' | 'ALERT' | 'APPROACH' | 'RETURN';

export type CatPose = 'idle' | 'walk' | 'sneak' | 'jump' | 'rest';

export type HiddenReason = 'none' | 'shadow' | 'cover' | 'obstacle';

export type StealthState = 'hidden' | 'exposed' | 'caution' | 'spotted';

export type InteractionKind = 'eat' | 'rest' | 'jump';

export interface InteractionCandidate {
  kind: InteractionKind;
  targetId: string;
  label: string;
  blockedReason?: string;
  position: Vec3;
}

export interface JumpArcState {
  active: boolean;
  linkId: string;
  from: Vec3;
  to: Vec3;
  peakY: number;
  elapsed: number;
  duration: number;
}

export interface CatState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  sneaking: boolean;
  sniffing: boolean;
  resting: boolean;
  restingBedId: string | null;
  pose: CatPose;
  distanceWalked: number;
  lastValidPos: Vec3;
  jump: JumpArcState;
  /** 0..1 visual exposure level */
  exposure: number;
  /** True when crouched in shadows, under cover, or behind a solid obstacle */
  hidden: boolean;
  /** Why the cat is currently hidden */
  hiddenReason: HiddenReason;
  /** Unified player-facing stealth detection state */
  stealthState: StealthState;
  /** Current shelter cover kind */
  shelterStatus: 'exposed' | 'awning' | 'indoor' | 'bed';
  /** Active interior building IDs for roof/wall reveal */
  insideBuildings: string[];
}

export interface NeedsState {
  hunger: number; // 0..100
  warmth: number; // 0..100
  wetness: number; // 0..1
  ateCount: number;
  foodConsumedIds: string[];
}

export interface ShopkeeperState {
  x: number;
  z: number;
  facing: number;
  headAngle: number;
  mode: NpcMode;
  suspicion: number; // 0..1
  waypointIndex: number;
  pauseTimer: number;
  lastSeenPos: Vec2 | null;
  approachTimer: number;
  carryingBox: boolean;
  hasLineOfSight: boolean;
  distanceWalked: number;
}

export interface InputSnapshot {
  /** Camera-relative move axes: x in [-1, 1] (right), y in [-1, 1] (up/forward) */
  moveX: number;
  moveY: number;
  sneak: boolean;
  sniff: boolean;
  interactPressed: boolean;
  jumpPressed: boolean;
}

export type RunOutcome = 'active' | 'survived' | 'frozen';

export interface OnboardingState {
  learnedSneak: boolean;
  learnedSniff: boolean;
  learnedRest: boolean;
  activeHint: string | null;
}

export interface SimulationState {
  /** Current day number (1 = First Rain, 2+ = expanded multi-day survival) */
  day: number;
  simTime: number;
  weatherPhase: WeatherPhase;
  rainIntensity: number; // 0..1
  windIntensity: number; // 0..1
  lampsActive: boolean;
  doorsClosed: Record<string, boolean>;
  cat: CatState;
  needs: NeedsState;
  shopkeeper: ShopkeeperState;
  /** Additional generalised NPCs (neighbour, yard dog, etc.) */
  npcs: NpcState[];
  interaction: InteractionCandidate | null;
  outcome: RunOutcome;
  completedBedId: string | null;
  discoveredLandmarks: string[];
  onboarding: OnboardingState;
  statusMessage: string | null;
  statusTimer: number;
  /** Audio/visual event counters consumed by presentation layer */
  events: {
    eatCount: number;
    jumpCount: number;
    landCount: number;
    alertCount: number;
    doorCloseCount: number;
    restToggleCount: number;
  };
}
