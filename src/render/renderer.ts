import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { GraphicsQuality } from '../save/progress';
import { CinematicPostShader, type PostFrameParams } from './postShaders';

export type ResolvedQuality = 'low' | 'medium' | 'high';

/**
 * Detects CPU/software WebGL renderers (SwiftShader, llvmpipe, WARP)
 * strictly from the WebGL renderer string so rendering cost adapts gracefully
 * without altering scene content, layout, or gameplay logic.
 */
export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/** `?quality=high|medium|low` overrides GPU detection (useful for capture & testing). */
function readQualityOverride(): ResolvedQuality | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('quality');
  return q === 'high' || q === 'medium' || q === 'low' ? q : null;
}

/**
 * Resolves a user preference (`auto | low | medium | high`) plus URL override
 * and hardware capability into a concrete render tier.
 */
export function resolveGraphicsQuality(
  pref: GraphicsQuality,
  actualSoftwareGl: boolean
): ResolvedQuality {
  const override = readQualityOverride();
  if (override) return override;
  if (pref !== 'auto') return pref;
  if (actualSoftwareGl) return 'low';
  const isMobileViewport =
    typeof window !== 'undefined' &&
    (Math.min(window.innerWidth, window.innerHeight) < 600 ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false));
  return isMobileViewport ? 'medium' : 'high';
}

export interface ManagedRenderer {
  renderer: THREE.WebGLRenderer;
  /** True when running the reduced-cost path (Low tier: no shadows / no post). */
  isSoftwareGl: boolean;
  /** Active resolved quality tier. */
  getQuality: () => ResolvedQuality;
  /** Live quality switch (rebuilds composer passes cleanly without remounting scene). */
  setQuality: (pref: GraphicsQuality) => ResolvedQuality;
  /** Updates per-frame display-space post uniforms and dynamic HDR bloom. */
  updatePost: (params: PostFrameParams) => void;
  envTexture: THREE.Texture | null;
  render: (camera: THREE.Camera) => void;
  setSize: (w: number, h: number) => void;
  /**
   * Feed the real (unclamped) frame interval every frame. Drives adaptive
   * resolution: the pixel ratio steps down when the device can't hold
   * ~45 fps and back up once it has headroom. No-op on software GL.
   */
  reportFrame: (rawDt: number) => void;
  /** Current drawing-buffer pixel ratio and adaptive step (for tests / diagnostics). */
  getRenderScale: () => { pixelRatio: number; adaptiveStep: number };
  afterDraw: (cb: () => void) => void;
  cancelPendingFrame: () => void;
  scheduleNext: (cb: () => void) => void;
  dispose: () => void;
}

/**
 * Builds a dusk image-based-lighting environment: indigo zenith, rose/amber
 * harbour horizon and a handful of warm "window" emitters, so wet asphalt,
 * puddles, car paint and the cat's coat pick up twilight reflections instead
 * of neutral studio grey.
 */
function buildDuskEnvironment(): THREE.Scene {
  const env = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(50, 32, 16);
  const pos = skyGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const zenith = new THREE.Color(0x262f4c);
  const mid = new THREE.Color(0x5b6684);
  const horizon = new THREE.Color(0x8e8698);
  const glow = new THREE.Color(0xd99a6c);
  const ground = new THREE.Color(0x0c1018);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    const x = pos.getX(i) / 50;
    if (y > 0.35) c.copy(mid).lerp(zenith, (y - 0.35) / 0.65);
    else if (y > 0.04) c.copy(horizon).lerp(mid, (y - 0.04) / 0.31);
    else if (y > -0.06) c.copy(glow).lerp(horizon, (y + 0.06) / 0.1);
    else c.copy(ground);
    // Sunset side brighter toward -X (harbour / west)
    if (y > -0.06 && y < 0.12) c.lerp(glow, Math.max(0, -x) * 0.35);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })
  );
  env.add(sky);

  // Warm lit windows / street lamps scattered around the horizon band
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.4, 1.4) });
  const winGeo = new THREE.PlaneGeometry(4, 3);
  const spots: [number, number, number][] = [
    [30, 4, 30],
    [-34, 3, 20],
    [10, 5, -40],
    [-20, 6, -36],
    [38, 8, -6],
  ];
  for (const [x, y, z] of spots) {
    const m = new THREE.Mesh(winGeo, warm);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  }
  return env;
}

/**
 * Creates a configured Three.js WebGLRenderer with NeutralToneMapping,
 * SRGB color space, a dusk PMREM environment, a tiered EffectComposer
 * (GTAO + HDR UnrealBloom + OutputPass + CinematicPostShader), live quality
 * switching, and `afterDraw()` fence pacing for software WebGL.
 */
export function createManagedRenderer(
  container: HTMLElement,
  scene: THREE.Scene,
  initialQualityPref: GraphicsQuality = 'auto'
): ManagedRenderer {
  const actualSoftwareGl = detectSoftwareWebGL();
  let quality: ResolvedQuality = resolveGraphicsQuality(initialQualityPref, actualSoftwareGl);
  const bloomDisabled =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('bloom') === '0';

  const renderer = new THREE.WebGLRenderer({
    antialias: quality !== 'low',
    powerPreference: 'high-performance',
    stencil: true, // cat x-ray silhouette masks against its own visible pixels
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps the navy/cyan dusk hues (ACES drifts saturated blues to purple)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.95;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  let curWidth = Math.max(1, container.clientWidth);
  let curHeight = Math.max(1, container.clientHeight);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  // Dusk environment IBL (wet asphalt, puddles, car paint reflect the twilight sky)
  let envTexture: THREE.Texture | null = null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = buildDuskEnvironment();
    envTexture = pmrem.fromScene(envScene, 0.02).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.92;
    envScene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    pmrem.dispose();
  } catch {
    envTexture = null;
  }

  // Post-processing state (rebuilt cleanly on quality change)
  let composer: EffectComposer | null = null;
  let composerTarget: THREE.WebGLRenderTarget | null = null;
  let renderPass: RenderPass | null = null;
  let gtaoPass: GTAOPass | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let outputPass: OutputPass | null = null;
  let postPass: ShaderPass | null = null;

  function disposeComposer(): void {
    renderPass?.dispose();
    gtaoPass?.dispose();
    bloomPass?.dispose();
    outputPass?.dispose();
    postPass?.dispose();
    composer?.dispose();
    composerTarget?.dispose();
    composer = null;
    composerTarget = null;
    renderPass = null;
    gtaoPass = null;
    bloomPass = null;
    outputPass = null;
    postPass = null;
  }

  // Adaptive resolution steps, as fractions of the tier's pixel ratio
  const RES_STEPS = [1, 0.85, 0.72, 0.6];
  let resStep = 0;

  function applyPixelRatio(): void {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    // Medium (phones/tablets) renders at up to 2x: on a ~3.5x phone panel
    // 1.5x looked visibly soft. 2x of an 832x384 landscape viewport is
    // still fewer pixels than a 1080p desktop frame.
    const cap = quality === 'low' ? 1 : 2;
    const base = Math.min(dpr, cap);
    renderer.setPixelRatio(Math.max(Math.min(base, 0.75), base * RES_STEPS[resStep]));
  }

  function buildPipeline(): void {
    disposeComposer();
    applyPixelRatio();
    renderer.shadowMap.enabled = quality !== 'low';
    renderer.shadowMap.needsUpdate = true;
    renderer.setSize(curWidth, curHeight, false);

    if (quality === 'low' || bloomDisabled) {
      return;
    }

    try {
      const isWebGL2 = renderer.capabilities.isWebGL2;
      // MSAA on every post-processed tier: without it Medium had no
      // anti-aliasing at all (the canvas' own AA doesn't reach the composer
      // target). 4x MSAA resolves on-chip on mobile tile-based GPUs.
      const samples = isWebGL2 ? 4 : 0;
      composerTarget = new THREE.WebGLRenderTarget(curWidth, curHeight, {
        type: THREE.HalfFloatType,
        samples,
        stencilBuffer: true,
      });
      composer = new EffectComposer(renderer, composerTarget);
      composer.setPixelRatio(renderer.getPixelRatio());

      const placeholderCam = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.5, 140);
      renderPass = new RenderPass(scene, placeholderCam);
      composer.addPass(renderPass);

      // High tier: denoised Ground-Truth Ambient Occlusion tuned for iso diorama scale
      if (quality === 'high') {
        gtaoPass = new GTAOPass(scene, placeholderCam, curWidth, curHeight);
        gtaoPass.output = GTAOPass.OUTPUT.Default;
        gtaoPass.blendIntensity = 0.68;
        gtaoPass.updateGtaoMaterial({
          radius: 0.72,
          distanceExponent: 1.8,
          thickness: 1.0,
          distanceFallOff: 1.0,
          scale: 1.0,
          samples: 12,
          screenSpaceRadius: false,
        });
        gtaoPass.updatePdMaterial({
          lumaPhi: 10,
          depthPhi: 2,
          normalPhi: 3,
          radius: 4,
          radiusExponent: 1,
          rings: 2,
          samples: 8,
        });
        composer.addPass(gtaoPass);
      }

      // Selective HDR Bloom with warm lamp & scent-wisp halation
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, curWidth / 2), Math.max(1, curHeight / 2)),
        quality === 'high' ? 0.62 : 0.52,
        quality === 'high' ? 0.65 : 0.52,
        1.08
      );
      composer.addPass(bloomPass);

      // Single NeutralToneMapping + linear->sRGB conversion on the HDR buffer
      outputPass = new OutputPass();
      composer.addPass(outputPass);

      // Display-space finishing pass: weather split-tone, Sniff noir, tension, frost/rain, CA, grain
      postPass = new ShaderPass(CinematicPostShader);
      postPass.uniforms.uChroma.value = quality === 'high' ? 0.0014 : 0.0;
      postPass.uniforms.uGrain.value = quality === 'high' ? 0.022 : 0.014;
      composer.addPass(postPass);

      composer.setSize(curWidth, curHeight);
    } catch {
      disposeComposer();
    }
  }

  buildPipeline();

  function updatePost(params: PostFrameParams): void {
    if (postPass) {
      const u = postPass.uniforms;
      u.uTime.value = params.time;
      u.uStorm.value = params.stormAmount;
      u.uRain.value = params.rainIntensity;
      u.uSniff.value = params.sniffAmount;
      u.uTension.value = params.tensionAmount;
      u.uFrost.value = params.frostAmount;
      u.uHidden.value = params.hiddenAmount;
    }
    if (bloomPass) {
      const baseStrength = quality === 'high' ? 0.62 : 0.52;
      // Gently boost bloom halation during Sniff mode & storm so warm lamps & golden scents glow
      bloomPass.strength = baseStrength + params.sniffAmount * 0.2 + params.stormAmount * 0.08;
    }
  }

  function setQuality(pref: GraphicsQuality): ResolvedQuality {
    const next = resolveGraphicsQuality(pref, actualSoftwareGl);
    if (next !== quality) {
      quality = next;
      buildPipeline();
    }
    return quality;
  }

  function render(camera: THREE.Camera): void {
    if (composer && renderPass) {
      renderPass.camera = camera;
      if (gtaoPass) {
        gtaoPass.camera = camera;
      }
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function setSize(w: number, h: number): void {
    curWidth = Math.max(1, w);
    curHeight = Math.max(1, h);
    applyPixelRatio();
    renderer.setSize(curWidth, curHeight, false);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(curWidth, curHeight);
      gtaoPass?.setSize(curWidth, curHeight);
      bloomPass?.resolution.set(Math.max(1, curWidth / 2), Math.max(1, curHeight / 2));
    }
  }

  // ---- Adaptive resolution ----
  // Averages frame time over 1.5 s windows. Two slow windows (< 45 fps) drop
  // one step; eight fast windows (>= ~57 fps, i.e. vsync-bound) climb one,
  // unless that step failed within the last 45 s (prevents oscillation).
  let frameAcc = 0;
  let frameCount = 0;
  let slowWindows = 0;
  let fastWindows = 0;
  let warmup = 4; // seconds: ignore shader compilation at boot / after a change
  const stepBlockedUntil = RES_STEPS.map(() => 0);

  function changeStep(next: number): void {
    resStep = next;
    slowWindows = 0;
    fastWindows = 0;
    warmup = 1.5;
    setSize(curWidth, curHeight);
  }

  function reportFrame(rawDt: number): void {
    if (actualSoftwareGl || quality === 'low') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (rawDt > 0.25) return; // hitch, tab switch or breakpoint, not load
    if (warmup > 0) {
      warmup -= rawDt;
      return;
    }
    frameAcc += rawDt;
    frameCount++;
    if (frameAcc < 1.5) return;
    const avg = frameAcc / frameCount;
    frameAcc = 0;
    frameCount = 0;
    if (avg > 1 / 45) {
      slowWindows++;
      fastWindows = 0;
    } else if (avg < 1 / 57) {
      fastWindows++;
      slowWindows = 0;
    } else {
      slowWindows = 0;
      fastWindows = 0;
    }
    const now = performance.now();
    if (slowWindows >= 2 && resStep < RES_STEPS.length - 1) {
      stepBlockedUntil[resStep] = now + 45000;
      changeStep(resStep + 1);
    } else if (fastWindows >= 8 && resStep > 0 && now > stepBlockedUntil[resStep - 1]) {
      changeStep(resStep - 1);
    }
  }

  let rafId = 0;
  let timerId = 0;
  let pendingSync: WebGLSync | null = null;

  function cancelPendingFrame(): void {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (timerId) {
      window.clearTimeout(timerId);
      timerId = 0;
    }
    if (pendingSync) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.deleteSync === 'function') {
        gl.deleteSync(pendingSync);
      }
      pendingSync = null;
    }
  }

  function afterDraw(cb: () => void): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      pendingSync = sync;
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          if (pendingSync === sync) pendingSync = null;
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    } else {
      timerId = window.setTimeout(cb, 80);
    }
  }

  // Software GL (real or detected) paces on GPU fences so headless SwiftShader stays responsive.
  const paceOnFences = actualSoftwareGl;

  function scheduleNext(cb: () => void): void {
    if (paceOnFences) {
      afterDraw(cb);
    } else {
      rafId = requestAnimationFrame(cb);
    }
  }

  return {
    renderer,
    get isSoftwareGl() {
      return quality === 'low';
    },
    getQuality: () => quality,
    setQuality,
    updatePost,
    envTexture,
    render,
    setSize,
    reportFrame,
    getRenderScale: () => ({ pixelRatio: renderer.getPixelRatio(), adaptiveStep: resStep }),
    afterDraw,
    cancelPendingFrame,
    scheduleNext,
    dispose: () => {
      cancelPendingFrame();
      if (envTexture) {
        envTexture.dispose();
      }
      disposeComposer();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
