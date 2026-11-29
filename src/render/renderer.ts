import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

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

/** `?quality=high|low` overrides GPU detection (useful for capture & testing). */
function readQualityOverride(): 'high' | 'low' | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('quality');
  return q === 'high' || q === 'low' ? q : null;
}

export interface ManagedRenderer {
  renderer: THREE.WebGLRenderer;
  /** True when we are running the reduced-cost path (no shadows / no bloom). */
  isSoftwareGl: boolean;
  envTexture: THREE.Texture | null;
  render: (camera: THREE.Camera) => void;
  setSize: (w: number, h: number) => void;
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

/** Subtle cinematic vignette + cool shadow / warm highlight split-tone. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVignette: { value: 0.2 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      float luma = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
      // Split tone: push shadows toward indigo, highlights toward amber
      vec3 shadowTint = vec3(0.97, 0.97, 1.04);
      vec3 highTint = vec3(1.06, 1.0, 0.9);
      col.rgb *= mix(shadowTint, highTint, smoothstep(0.08, 0.7, luma));
      // Gentle desaturation of the cool ambient so warm practicals carry the colour
      col.rgb = mix(vec3(luma), col.rgb, 0.86);
      vec2 d = vUv - 0.5;
      float v = 1.0 - dot(d, d) * uVignette * 2.2;
      col.rgb *= clamp(v, 0.0, 1.0);
      gl_FragColor = col;
    }
  `,
};

/**
 * Creates a configured Three.js WebGLRenderer with ACESFilmic tone mapping,
 * SRGB color space, a dusk PMREM environment, optional bloom + grade
 * post-processing, a software-WebGL guard, and `afterDraw()` loop pacing for
 * headless/software WebGL.
 */
export function createManagedRenderer(
  container: HTMLElement,
  scene: THREE.Scene
): ManagedRenderer {
  const override = readQualityOverride();
  const isSoftwareGl =
    override === 'high' ? false : override === 'low' ? true : detectSoftwareWebGL();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    stencil: true, // cat x-ray silhouette masks against its own visible pixels
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps the navy/cyan dusk hues (ACES drifts saturated blues to purple)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 2.0;
  const isSmallScreen = Math.min(window.innerWidth, window.innerHeight) < 600;
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isSmallScreen ? 1.5 : 2)
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);
  renderer.setSize(width, height, false);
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
    scene.environmentIntensity = 0.9;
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

  // Post-processing: bloom for lamps / lit windows + colour grade (GPU path only)
  let composer: EffectComposer | null = null;
  let renderPass: RenderPass | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  const bloomDisabled =
    new URLSearchParams(window.location.search).get('bloom') === '0';
  if (!isSoftwareGl && !bloomDisabled) {
    try {
      const target = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 4,
        stencilBuffer: true,
      });
      composer = new EffectComposer(renderer, target);
      renderPass = new RenderPass(scene, new THREE.Camera());
      composer.addPass(renderPass);
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width / 2, height / 2),
        0.55, // strength
        0.55, // radius
        1.15 // threshold (HDR, pre-tonemap)
      );
      composer.addPass(bloomPass);
      composer.addPass(new ShaderPass(GradeShader));
      composer.addPass(new OutputPass());
      composer.setSize(width, height);
    } catch {
      composer = null;
    }
  }

  function render(camera: THREE.Camera): void {
    if (composer && renderPass) {
      renderPass.camera = camera;
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function setSize(w: number, h: number): void {
    renderer.setSize(w, h, false);
    if (composer) {
      composer.setSize(w, h);
      bloomPass?.resolution.set(w / 2, h / 2);
    }
  }

  let rafId = 0;
  let timerId = 0;

  function cancelPendingFrame(): void {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (timerId) {
      window.clearTimeout(timerId);
      timerId = 0;
    }
  }

  function afterDraw(cb: () => void): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    } else {
      timerId = window.setTimeout(cb, 80);
    }
  }

  // Software GL (real or detected) paces on GPU fences; a forced "high"
  // override on a software rasteriser also needs fence pacing to stay responsive.
  const paceOnFences = isSoftwareGl || (override === 'high' && detectSoftwareWebGL());

  function scheduleNext(cb: () => void): void {
    if (paceOnFences) {
      afterDraw(cb);
    } else {
      rafId = requestAnimationFrame(cb);
    }
  }

  return {
    renderer,
    isSoftwareGl,
    envTexture,
    render,
    setSize,
    afterDraw,
    cancelPendingFrame,
    scheduleNext,
    dispose: () => {
      cancelPendingFrame();
      if (envTexture) {
        envTexture.dispose();
      }
      composer?.dispose();
      bloomPass?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
