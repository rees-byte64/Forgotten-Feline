'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { FIRST_BLOCK } from '../world/firstBlock';
import type { SimulationState } from '../world/types';
import {
  advanceToNextDay,
  createInitialSimulationState,
  FIXED_DT,
  getGoalBannerText,
  stepSimulation,
} from '../game/simulation';
import {
  animateTitleShowcase,
  createTitleShowcaseState,
} from '../game/titleShowcase';
import {
  createDefaultProgress,
  loadProgress,
  saveProgress,
  type PlayerSettings,
  type ProgressRecord,
} from '../save/progress';
import { SoundEngine } from '../audio/soundEngine';
import { ControlsManager } from '../input/controls';
import {
  createManagedRenderer,
  type ManagedRenderer,
  type ResolvedQuality,
} from '../render/renderer';
import type { PostFrameParams } from '../render/postShaders';
import { createProceduralTextures } from '../render/textures';
import { createCitizenAtlasTextures } from '../render/characterTextures';
import { createTownVisual, type TownVisual } from '../render/createTown';
import { createCatVisual } from '../render/createCat';
import { createExtraNpcsVisual } from '../render/createExtraNpcs';
import { createShopkeeperVisual } from '../render/createShopkeeper';
import { IsometricCameraRig } from '../render/camera';
import { TitleOverlay } from './TitleOverlay';
import { GameHud, type HudSnapshot } from './GameHud';
import {
  OutcomeModal,
  PauseModal,
  type RunSummarySnapshot,
} from './StatusModals';

type ScreenState = 'title' | 'playing' | 'paused' | 'gameover';

function maxThreatSuspicion(sim: SimulationState): number {
  let maxSusp = sim.shopkeeper.suspicion;
  for (const n of sim.npcs) {
    if (n.active && (n.kind === 'dog' || n.hasVisionCone) && n.suspicion > maxSusp) {
      maxSusp = n.suspicion;
    }
  }
  return maxSusp;
}

function buildHudSnapshot(sim: SimulationState): HudSnapshot {
  if (typeof document !== 'undefined') {
    document.body.dataset.stealth = sim.cat.stealthState;
  }
  return {
    day: sim.day,
    simTime: sim.simTime,
    hunger: sim.needs.hunger,
    warmth: sim.needs.warmth,
    wetness: sim.needs.wetness,
    weatherPhase: sim.weatherPhase,
    goalText: getGoalBannerText(sim),
    shelterStatus: sim.cat.shelterStatus,
    sneaking: sim.cat.sneaking,
    sniffing: sim.cat.sniffing,
    hiddenReason: sim.cat.hiddenReason,
    stealthState: sim.cat.stealthState,
    exposure: sim.cat.exposure,
    suspicion: maxThreatSuspicion(sim),
    interaction: sim.interaction ? { ...sim.interaction } : null,
    onboardingHint: sim.onboarding.activeHint,
  };
}

export default function ForgottenFelineGame() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const [screen, setScreen] = useState<ScreenState>('title');
  const [progress, setProgress] = useState<ProgressRecord>(() =>
    createDefaultProgress()
  );
  const [hud, setHud] = useState<HudSnapshot>(() =>
    buildHudSnapshot(createInitialSimulationState(FIRST_BLOCK))
  );
  const [runSummary, setRunSummary] = useState<RunSummarySnapshot | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [resolvedQuality, setResolvedQuality] = useState<ResolvedQuality>('high');

  // Authoritative mutable refs shared with the stable Three.js loop (never triggers remount)
  const screenRef = useRef<ScreenState>('title');
  const progressRef = useRef<ProgressRecord>(createDefaultProgress());
  const simRef = useRef<SimulationState>(
    createInitialSimulationState(FIRST_BLOCK)
  );
  const soundRef = useRef<SoundEngine | null>(null);
  const controlsRef = useRef<ControlsManager | null>(null);
  const cameraRigRef = useRef<IsometricCameraRig | null>(null);
  const managedRef = useRef<ManagedRenderer | null>(null);
  const townRef = useRef<TownVisual | null>(null);

  const syncBodyState = useCallback((next: ScreenState) => {
    screenRef.current = next;
    setScreen(next);
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }
  }, []);

  const persistProgress = useCallback((next: ProgressRecord) => {
    progressRef.current = next;
    setProgress(next);
    saveProgress(next);
  }, []);

  const startFreshRun = useCallback(() => {
    const discovered = progressRef.current.discoveredLandmarks;
    const fresh = createInitialSimulationState(FIRST_BLOCK, discovered);
    simRef.current = fresh;
    setRunSummary(null);
    setHud(buildHudSnapshot(fresh));
    controlsRef.current?.clearHeld();
    soundRef.current?.unlock();
    soundRef.current?.setPaused(false);
    syncBodyState('playing');
  }, [syncBodyState]);

  const handlePauseToggle = useCallback(() => {
    const cur = screenRef.current;
    if (cur === 'playing') {
      controlsRef.current?.clearHeld();
      soundRef.current?.setPaused(true);
      syncBodyState('paused');
    } else if (cur === 'paused') {
      controlsRef.current?.clearHeld();
      soundRef.current?.setPaused(false);
      syncBodyState('playing');
    }
  }, [syncBodyState]);

  const handleReturnTitle = useCallback(() => {
    const discovered = progressRef.current.discoveredLandmarks;
    const fresh = createInitialSimulationState(FIRST_BLOCK, discovered);
    simRef.current = fresh;
    setRunSummary(null);
    setHud(buildHudSnapshot(fresh));
    controlsRef.current?.clearHeld();
    soundRef.current?.updateAmbience(0.12, 0.2, false);
    soundRef.current?.setPaused(false);
    cameraRigRef.current?.snapTo(-1.2, 0.6, 5.2);
    syncBodyState('title');
  }, [syncBodyState]);

  const handleNextDay = useCallback(() => {
    advanceToNextDay(simRef.current, FIRST_BLOCK);
    setRunSummary(null);
    setHud(buildHudSnapshot(simRef.current));
    controlsRef.current?.clearHeld();
    soundRef.current?.unlock();
    soundRef.current?.setPaused(false);
    syncBodyState('playing');
  }, [syncBodyState]);

  const handleUpdateSettings = useCallback(
    (patch: Partial<PlayerSettings>) => {
      const cur = progressRef.current;
      const nextSettings: PlayerSettings = { ...cur.settings, ...patch };
      const updated: ProgressRecord = { ...cur, settings: nextSettings };
      persistProgress(updated);
      soundRef.current?.applySettings(nextSettings);
      if (patch.graphicsQuality !== undefined && managedRef.current) {
        const nextTier = managedRef.current.setQuality(nextSettings.graphicsQuality);
        townRef.current?.setQuality(nextTier);
        setResolvedQuality(nextTier);
      }
    },
    [persistProgress]
  );

  const handleToggleMute = useCallback(() => {
    const curMuted = progressRef.current.settings.muted;
    handleUpdateSettings({ muted: !curMuted });
  }, [handleUpdateSettings]);

  // Keep latest callbacks in refs so mount-once useEffect stays completely stable
  const callbacksRef = useRef({
    startFreshRun,
    handlePauseToggle,
    handleToggleMute,
    persistProgress,
    syncBodyState,
  });
  useEffect(() => {
    callbacksRef.current = {
      startFreshRun,
      handlePauseToggle,
      handleToggleMute,
      persistProgress,
      syncBodyState,
    };
  }, [
    startFreshRun,
    handlePauseToggle,
    handleToggleMute,
    persistProgress,
    syncBodyState,
  ]);

  // Mount Three.js scene, audio, controls, and fixed-60Hz simulation loop ONCE
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    // Load saved progress from localStorage safely
    const loaded = loadProgress();
    progressRef.current = loaded;
    setProgress(loaded);
    simRef.current = createInitialSimulationState(
      FIRST_BLOCK,
      loaded.discoveredLandmarks
    );
    setHud(buildHudSnapshot(simRef.current));

    // Check ?autostart=1 query param
    const params = new URLSearchParams(window.location.search);
    const shouldAutostart = params.get('autostart') === '1';

    // Initialize Web Audio engine
    const sound = new SoundEngine();
    sound.applySettings(loaded.settings);
    soundRef.current = sound;

    // Initialize unified input manager
    const controls = new ControlsManager({
      isGameplayActive: () => screenRef.current === 'playing',
      onPause: () => {
        if (screenRef.current === 'playing' || screenRef.current === 'paused') {
          callbacksRef.current.handlePauseToggle();
        }
      },
      onMute: () => {
        callbacksRef.current.handleToggleMute();
      },
      onStartKey: () => {
        if (screenRef.current === 'title') {
          callbacksRef.current.startFreshRun();
        }
      },
    });
    controls.attach();
    controlsRef.current = controls;

    // When ?autostart=1 bypasses the Title button, unlock Web Audio on first user gesture
    const onFirstGesture = () => {
      if (screenRef.current === 'playing') {
        sound.unlock();
      }
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    if (shouldAutostart) {
      window.addEventListener('pointerdown', onFirstGesture, { passive: true });
      window.addEventListener('keydown', onFirstGesture);
    }

    // Pause cleanly on tab hide (visibilitychange)
    const onVisibilityChange = () => {
      if (document.hidden && screenRef.current === 'playing') {
        controls.clearHeld();
        sound.setPaused(true);
        callbacksRef.current.syncBodyState('paused');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Initialize Three.js Scene & Managed Renderer
    const scene = new THREE.Scene();
    let managed: ManagedRenderer;
    try {
      managed = createManagedRenderer(container, scene, loaded.settings.graphicsQuality);
    } catch {
      setWebglError(
        'WebGL rendering is unavailable in this browser context. Please enable hardware or software WebGL to play Forgotten Feline.'
      );
      return () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        controls.detach();
        sound.dispose();
      };
    }

    managedRef.current = managed;
    const initialTier = managed.getQuality();
    setResolvedQuality(initialTier);
    const { renderer } = managed;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Graphics context was lost. Waiting to restore...');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso);
    const citizenAtlas = createCitizenAtlasTextures();
    const town = createTownVisual(scene, FIRST_BLOCK, textures, initialTier);
    townRef.current = town;
    const catVisual = createCatVisual(textures.contactShadowTex);
    const clerkVisual = createShopkeeperVisual(textures.contactShadowTex, citizenAtlas);
    const extraNpcsVisual = createExtraNpcsVisual(FIRST_BLOCK, textures.contactShadowTex, citizenAtlas);
    scene.add(catVisual.root);
    scene.add(clerkVisual.root);
    scene.add(extraNpcsVisual.root);

    const showcase = createTitleShowcaseState();
    const camRig = new IsometricCameraRig(
      Math.max(1, container.clientWidth),
      Math.max(1, container.clientHeight)
    );
    cameraRigRef.current = camRig;

    if (shouldAutostart) {
      const s = simRef.current;
      camRig.snapTo(s.cat.x, s.cat.y + 0.4, s.cat.z);
      callbacksRef.current.syncBodyState('playing');
    } else {
      camRig.snapTo(-1.2, 0.6, 5.2);
      callbacksRef.current.syncBodyState('title');
    }

    // Reusable post-processing parameter block (zero per-frame allocations)
    const postParams: PostFrameParams = {
      time: 0,
      stormAmount: 0,
      rainIntensity: 0,
      sniffAmount: 0,
      tensionAmount: 0,
      frostAmount: 0,
      hiddenAmount: 0,
    };

    const syncPostParams = (
      visualSim: SimulationState,
      mode: ScreenState,
      t: number,
      dt: number
    ) => {
      const playing = mode === 'playing';
      const targetStorm =
        visualSim.weatherPhase === 'storm'
          ? 1.0
          : visualSim.weatherPhase === 'warning'
          ? 0.48
          : visualSim.weatherPhase === 'clearing'
          ? 0.18
          : 0.0;
      const targetSniff = playing && visualSim.cat.sniffing && !visualSim.cat.resting ? 1.0 : 0.0;
      let targetTension = 0.0;
      if (playing) {
        const susp = maxThreatSuspicion(visualSim);
        const threatSpotted = visualSim.npcs.some(
          (n) => n.active && (n.kind === 'dog' || n.hasVisionCone) && n.mode === 'APPROACH'
        );
        const threatAlert = visualSim.npcs.some(
          (n) => n.active && (n.kind === 'dog' || n.hasVisionCone) && n.mode === 'ALERT'
        );
        if (visualSim.shopkeeper.mode === 'APPROACH' || threatSpotted) {
          targetTension = 1.0;
        } else if (visualSim.shopkeeper.mode === 'ALERT' || threatAlert) {
          targetTension = Math.max(0.55, susp);
        } else {
          targetTension = Math.max(0, susp - 0.12) * 0.75;
        }
      }
      const coldNorm = Math.max(0, Math.min(1, (45 - visualSim.needs.warmth) / 40));
      const targetFrost = playing
        ? Math.min(1, coldNorm * (0.55 + visualSim.needs.wetness * 0.6) + (visualSim.needs.wetness > 0.65 && visualSim.weatherPhase === 'storm' ? 0.2 : 0))
        : 0.0;
      const targetHidden = playing && visualSim.cat.hidden ? 1.0 : 0.0;

      const kFast = dt > 0 ? 1 - Math.exp(-6.5 * dt) : 1;
      const kSlow = dt > 0 ? 1 - Math.exp(-2.2 * dt) : 1;

      postParams.time = t;
      postParams.stormAmount += (targetStorm - postParams.stormAmount) * kSlow;
      postParams.rainIntensity += (visualSim.rainIntensity - postParams.rainIntensity) * kSlow;
      postParams.sniffAmount += (targetSniff - postParams.sniffAmount) * kFast;
      postParams.tensionAmount += (targetTension - postParams.tensionAmount) * kFast;
      postParams.frostAmount += (targetFrost - postParams.frostAmount) * kSlow;
      postParams.hiddenAmount += (targetHidden - postParams.hiddenAmount) * kFast;

      managed.updatePost(postParams);
    };

    // Paint initial frame synchronously so the live 3D harbour town is visible immediately at t=0ms
    const firstSim = shouldAutostart ? simRef.current : showcase;
    if (!shouldAutostart) animateTitleShowcase(showcase, 0, 0);
    town.update(firstSim, 0, 0.016, progressRef.current.settings.rainParticlesEnabled);
    catVisual.update(firstSim.cat, firstSim.needs.wetness, 0, 0.016);
    clerkVisual.update(firstSim.shopkeeper, 0, 0.016, firstSim.rainIntensity);
    extraNpcsVisual.update(firstSim.npcs, 0, 0.016, firstSim.rainIntensity);
    syncPostParams(firstSim, shouldAutostart ? 'playing' : 'title', 0, 0);

    // Pre-compile shaders on real GPU (skip on Low/software WebGL per threejs skill)
    if (initialTier !== 'low') {
      renderer.compile(scene, camRig.camera);
    }
    managed.render(camRig.camera);

    // Live ResizeObserver for accurate viewport fitting
    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camRig.resize(w, h);
      managed.setSize(w, h);
      managed.render(camRig.camera);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    // Expose invisible programmatic test handle (no visible debug UI)
    const testApi = {
      getState: () => ({
        screen: screenRef.current,
        day: simRef.current.day,
        simTime: simRef.current.simTime,
        weatherPhase: simRef.current.weatherPhase,
        cat: { ...simRef.current.cat },
        needs: { ...simRef.current.needs },
        shopkeeper: { ...simRef.current.shopkeeper },
        npcs: simRef.current.npcs.map((n) => ({ ...n })),
        outcome: simRef.current.outcome,
        interaction: simRef.current.interaction,
      }),
      advanceTime: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds / FIXED_DT));
        for (let i = 0; i < steps; i++) {
          stepSimulation(
            simRef.current,
            {
              moveX: 0,
              moveY: 0,
              sneak: false,
              sniff: false,
              interactPressed: false,
              jumpPressed: false,
            },
            FIXED_DT,
            FIRST_BLOCK
          );
        }
        setHud(buildHudSnapshot(simRef.current));
      },
      advanceToNextDay: () => {
        advanceToNextDay(simRef.current, FIRST_BLOCK);
        setHud(buildHudSnapshot(simRef.current));
      },
      getQuality: () => managed.getQuality(),
      getRenderScale: () => managed.getRenderScale(),
      /** Test-only: place the cat (ground level) to inspect interiors & framing. */
      teleportCat: (x: number, z: number) => {
        const c = simRef.current.cat;
        c.x = x;
        c.z = z;
        c.y = 0;
        c.lastValidPos = { x, y: 0, z };
        camRig.snapTo(x, 0.4, z);
      },
    };
    (window as unknown as Record<string, unknown>).__FORGOTTEN_FELINE__ = testApi;

    // Fixed-60Hz simulation loop with capped backlog & throttled React HUD updates
    let disposed = false;
    let lastNow = performance.now();
    let accumulator = 0;
    let visualTime = 0;
    let hudTimer = 0;

    let lastSim: SimulationState | null = null;
    const prevEvents = {
      eatCount: 0,
      jumpCount: 0,
      landCount: 0,
      alertCount: 0,
      doorCloseCount: 0,
      restToggleCount: 0,
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = Math.max(0.001, (now - lastNow) / 1000);
      lastNow = now;
      managed.reportFrame(rawDt);
      // Clamp dt safely so tab switches never tunnel while software-WebGL keeps responsive pacing
      const dt = Math.min(rawDt, managed.isSoftwareGl ? 0.12 : 0.05);

      const mode = screenRef.current;
      const sim = simRef.current;

      // Sync event baselines whenever a new SimulationState is started (Retry, Restart, or Title)
      if (sim !== lastSim) {
        lastSim = sim;
        Object.assign(prevEvents, sim.events);
      }

      if (mode === 'playing') {
        visualTime += dt;
        accumulator = Math.min(accumulator + dt, FIXED_DT * 8);

        let newlyDiscoveredAll: string[] = [];
        while (accumulator >= FIXED_DT && sim.outcome === 'active') {
          const input = controls.sample();
          const res = stepSimulation(sim, input, FIXED_DT, FIRST_BLOCK);
          if (res.newlyDiscovered.length > 0) {
            newlyDiscoveredAll = newlyDiscoveredAll.concat(res.newlyDiscovered);
          }
          accumulator -= FIXED_DT;
        }

        // Persist any new landmark discoveries immediately
        if (newlyDiscoveredAll.length > 0) {
          const cur = progressRef.current;
          const merged = [
            ...new Set([...cur.discoveredLandmarks, ...newlyDiscoveredAll]),
          ];
          callbacksRef.current.persistProgress({
            ...cur,
            discoveredLandmarks: merged,
          });
        }

        // Trigger procedural audio & squash cues on simulation event transitions
        if (sim.events.eatCount > prevEvents.eatCount) {
          prevEvents.eatCount = sim.events.eatCount;
          sound.playEat();
        }
        if (sim.events.jumpCount > prevEvents.jumpCount) {
          prevEvents.jumpCount = sim.events.jumpCount;
          sound.playJump();
        }
        if (sim.events.landCount > prevEvents.landCount) {
          prevEvents.landCount = sim.events.landCount;
          sound.playLand();
          catVisual.triggerLandingSquash();
        }
        if (sim.events.alertCount > prevEvents.alertCount) {
          prevEvents.alertCount = sim.events.alertCount;
          sound.playAlert();
        }
        if (sim.events.doorCloseCount > prevEvents.doorCloseCount) {
          prevEvents.doorCloseCount = sim.events.doorCloseCount;
          sound.playDoorClose();
        }
        if (sim.events.restToggleCount > prevEvents.restToggleCount) {
          prevEvents.restToggleCount = sim.events.restToggleCount;
          sound.playRestPurr();
        }

        // Update ambient rain, wind & distance-based environmental audio
        const prox = (px: number, pz: number, innerR: number, falloff: number) =>
          Math.max(0, 1 - Math.max(0, Math.hypot(sim.cat.x - px, sim.cat.z - pz) - innerR) / falloff);
        const pondProximity = prox(-15.0, 40.2, 4.5, 10.0);
        sound.updateAmbience(
          sim.rainIntensity,
          sim.windIntensity,
          sim.cat.shelterStatus !== 'exposed',
          {
            inGreenhouse: sim.cat.insideBuildings.includes('greenhouse'),
            pondProximity,
            envHums: {
              hospital: prox(38.0, 2.0, 4.5, 10.0),
              laundromat: prox(14.8, 23.5, 3.0, 8.0),
              diner: prox(-8.5, 20.5, 3.0, 8.0),
            },
          }
        );

        // Handle outcome transition (Victory / Defeat)
        if (sim.outcome !== 'active') {
          controls.clearHeld();
          sound.updateAmbience(sim.outcome === 'survived' ? 0.04 : 0.15, 0.15, true);
          const bedObj = FIRST_BLOCK.beds.find((b) => b.id === sim.completedBedId);
          const availableFoods = FIRST_BLOCK.foods.filter(
            (f) => sim.day >= (f.minDay ?? 1)
          ).length;
          const summary: RunSummarySnapshot = {
            day: sim.day,
            outcome: sim.outcome,
            clearTimeSec: sim.simTime,
            ateCount: sim.needs.ateCount,
            availableFoods,
            completedBedName: bedObj?.name ?? null,
            discoveredCount: sim.discoveredLandmarks.length,
            totalLandmarks: FIRST_BLOCK.landmarks.length,
          };
          setRunSummary(summary);
          setHud(buildHudSnapshot(sim));

          if (sim.outcome === 'survived') {
            sound.playVictory();
            const cur = progressRef.current;
            const completedBeds = sim.completedBedId
              ? [...new Set([...cur.completedBeds, sim.completedBedId])]
              : cur.completedBeds;
            const bestTime =
              cur.bestClearTimeSec === null
                ? sim.simTime
                : Math.min(cur.bestClearTimeSec, sim.simTime);
            callbacksRef.current.persistProgress({
              ...cur,
              firstRainCompleted: true,
              highestDayCompleted: Math.max(cur.highestDayCompleted, sim.day),
              completedBeds,
              bestClearTimeSec: bestTime,
              discoveredLandmarks: [
                ...new Set([
                  ...cur.discoveredLandmarks,
                  ...sim.discoveredLandmarks,
                ]),
              ],
            });
          }
          callbacksRef.current.syncBodyState('gameover');
        }

        // Smooth camera follow
        camRig.updateFollow(
          sim.cat.x,
          sim.cat.y,
          sim.cat.z,
          sim.cat.facing,
          dt
        );

        // Throttle React HUD reconciliation to ~10 Hz (never 60 Hz!)
        hudTimer += dt;
        if (hudTimer >= 0.1) {
          hudTimer = 0;
          setHud(buildHudSnapshot(sim));
        }
      } else if (mode === 'title') {
        visualTime += dt;

        // Ambient twilight hero framing on Title screen
        animateTitleShowcase(showcase, visualTime, dt);
        camRig.updateTitleHero(visualTime, dt);
      }

      // Sync visual meshes, post-processing uniforms & render frame
      const activeVisualDt = mode === 'paused' ? 0 : dt;
      const visualSim = mode === 'title' ? showcase : sim;
      town.update(
        visualSim,
        visualTime,
        activeVisualDt,
        progressRef.current.settings.rainParticlesEnabled
      );
      catVisual.update(visualSim.cat, visualSim.needs.wetness, visualTime, activeVisualDt);
      clerkVisual.update(visualSim.shopkeeper, visualTime, activeVisualDt, visualSim.rainIntensity);
      extraNpcsVisual.update(visualSim.npcs, visualTime, activeVisualDt, visualSim.rainIntensity);
      syncPostParams(visualSim, mode, visualTime, activeVisualDt);

      managed.render(camRig.camera);
      managed.scheduleNext(tick);
    };

    // Start render loop
    managed.scheduleNext(tick);

    return () => {
      disposed = true;
      managed.cancelPendingFrame();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.detach();
      sound.dispose();
      catVisual.dispose();
      clerkVisual.dispose();
      extraNpcsVisual.dispose();
      citizenAtlas.dispose();
      town.dispose();
      textures.dispose();
      managed.dispose();
      managedRef.current = null;
      townRef.current = null;
      delete (window as unknown as Record<string, unknown>).__FORGOTTEN_FELINE__;
    };
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e1624]">
      {/* Isolated WebGL canvas mount — sibling to React HUD overlays */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas-mount"
        className="absolute inset-0 w-full h-full"
      />

      {/* Graceful WebGL fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0e1624]/95 text-center">
          <div className="max-w-md space-y-3">
            <h1 className="font-display text-2xl font-semibold text-[#f5efe4]">
              Forgotten Feline
            </h1>
            <p className="text-sm text-[#c5d1e2]">{webglError}</p>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {screen === 'title' && !webglError && (
        <TitleOverlay progress={progress} onStart={startFreshRun} />
      )}

      {/* Active Gameplay HUD */}
      {(screen === 'playing' || screen === 'paused') && !webglError && (
        <GameHud
          hud={hud}
          muted={progress.settings.muted}
          useCssColdVignette={resolvedQuality === 'low'}
          onToggleMute={handleToggleMute}
          onPause={handlePauseToggle}
          onStickChange={(x, y) => controlsRef.current?.setTouchStick(x, y)}
          onSneakChange={(active) => controlsRef.current?.setTouchSneak(active)}
          onSniffChange={(active) => controlsRef.current?.setTouchSniff(active)}
          onInteract={() => controlsRef.current?.triggerInteract()}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && (
        <PauseModal
          day={hud.day}
          settings={progress.settings}
          discoveredIds={progress.discoveredLandmarks}
          onResume={handlePauseToggle}
          onRestart={startFreshRun}
          onReturnTitle={handleReturnTitle}
          onUpdateSettings={handleUpdateSettings}
        />
      )}

      {/* Victory / Game Over Modal */}
      {screen === 'gameover' && runSummary && (
        <OutcomeModal
          summary={runSummary}
          day={runSummary.day}
          onNextDay={handleNextDay}
          onRetry={startFreshRun}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
