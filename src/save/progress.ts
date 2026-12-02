export const PROGRESS_STORAGE_KEY = 'forgotten-feline:progress';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

export interface PlayerSettings {
  masterVolume: number; // 0..1
  rainVolume: number; // 0..1
  muted: boolean;
  rainParticlesEnabled: boolean;
  graphicsQuality: GraphicsQuality;
}

export interface ProgressRecord {
  version: 2;
  firstRainCompleted: boolean;
  highestDayCompleted: number;
  completedBeds: string[];
  bestClearTimeSec: number | null;
  discoveredLandmarks: string[];
  settings: PlayerSettings;
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  masterVolume: 0.75,
  rainVolume: 0.7,
  muted: false,
  rainParticlesEnabled: true,
  graphicsQuality: 'auto',
};

const VALID_QUALITIES = new Set<GraphicsQuality>(['auto', 'low', 'medium', 'high']);

export function createDefaultProgress(): ProgressRecord {
  return {
    version: 2,
    firstRainCompleted: false,
    highestDayCompleted: 0,
    completedBeds: [],
    bestClearTimeSec: null,
    discoveredLandmarks: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/**
 * Safely parses and validates a serialized progress JSON string (migrating v1 → v2).
 * Always falls back to a fresh playable record on corrupt/missing data.
 */
export function parseProgress(raw: string | null | undefined): ProgressRecord {
  if (!raw || typeof raw !== 'string') {
    return createDefaultProgress();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultProgress();
    }
    const obj = parsed as Record<string, unknown>;
    const base = createDefaultProgress();

    const highestDayCompleted =
      typeof obj.highestDayCompleted === 'number' && Number.isFinite(obj.highestDayCompleted) && obj.highestDayCompleted >= 0
        ? Math.floor(obj.highestDayCompleted)
        : obj.firstRainCompleted === true
          ? 1
          : 0;
    const firstRainCompleted =
      (typeof obj.firstRainCompleted === 'boolean' ? obj.firstRainCompleted : false) ||
      highestDayCompleted >= 1;
    const completedBeds = Array.isArray(obj.completedBeds)
      ? [...new Set(obj.completedBeds.filter((x): x is string => typeof x === 'string'))]
      : [];
    const bestClearTimeSec =
      typeof obj.bestClearTimeSec === 'number' && Number.isFinite(obj.bestClearTimeSec) && obj.bestClearTimeSec > 0
        ? obj.bestClearTimeSec
        : null;
    const discoveredLandmarks = Array.isArray(obj.discoveredLandmarks)
      ? [...new Set(obj.discoveredLandmarks.filter((x): x is string => typeof x === 'string'))]
      : [];

    const rawSettings =
      obj.settings && typeof obj.settings === 'object'
        ? (obj.settings as Record<string, unknown>)
        : {};

    const clamp01 = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.min(1, v))
        : fallback;

    const graphicsQuality: GraphicsQuality =
      typeof rawSettings.graphicsQuality === 'string' &&
      VALID_QUALITIES.has(rawSettings.graphicsQuality as GraphicsQuality)
        ? (rawSettings.graphicsQuality as GraphicsQuality)
        : base.settings.graphicsQuality;

    return {
      version: 2,
      firstRainCompleted,
      highestDayCompleted,
      completedBeds,
      bestClearTimeSec,
      discoveredLandmarks,
      settings: {
        masterVolume: clamp01(rawSettings.masterVolume, base.settings.masterVolume),
        rainVolume: clamp01(rawSettings.rainVolume, base.settings.rainVolume),
        muted: typeof rawSettings.muted === 'boolean' ? rawSettings.muted : base.settings.muted,
        rainParticlesEnabled:
          typeof rawSettings.rainParticlesEnabled === 'boolean'
            ? rawSettings.rainParticlesEnabled
            : base.settings.rainParticlesEnabled,
        graphicsQuality,
      },
    };
  } catch {
    return createDefaultProgress();
  }
}

export function loadProgress(): ProgressRecord {
  if (typeof window === 'undefined') {
    return createDefaultProgress();
  }
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    return parseProgress(raw);
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(record: ProgressRecord): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
