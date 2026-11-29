import type * as THREE from 'three';

/**
 * Per-frame parameters driving the display-space cinematic post-processing pass
 * and dynamic HDR bloom strength. Reused as a single mutable object to avoid GC.
 */
export interface PostFrameParams {
  time: number;
  /** 0 = dry dusk, 1 = full storm mood */
  stormAmount: number;
  /** 0..1 active rain intensity (drives screen-edge condensation & refraction) */
  rainIntensity: number;
  /** 0..1 smooth sniff-vision focus (cool noir desaturation + warm gold pop) */
  sniffAmount: number;
  /** 0..1 shopkeeper suspicion / alert / approach tension (heartbeat vignette) */
  tensionAmount: number;
  /** 0..1 cold / soaked frost condensation around screen edges */
  frostAmount: number;
  /** 0..1 subtle shadow-contrast boost when cat is hidden in stealth */
  hiddenAmount: number;
}

/**
 * Display-space finishing shader (runs AFTER OutputPass so tone mapping and sRGB
 * conversion happen exactly once on the HDR buffer):
 * - Subtle edge chromatic aberration (High tier only)
 * - Weather-reactive indigo/amber split-tone & gentle contrast curve
 * - High-drama Sniff vision: cool noir world with hue-preserved golden scent pop
 * - Shopkeeper tension: rhythmic heartbeat crimson-amber edge vignette
 * - Cold/soaked frost & animated storm rain-mist edge condensation
 * - Subtle luminance-weighted animated film grain
 */
export const CinematicPostShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uStorm: { value: 0 },
    uRain: { value: 0 },
    uSniff: { value: 0 },
    uTension: { value: 0 },
    uFrost: { value: 0 },
    uHidden: { value: 0 },
    uChroma: { value: 0.0014 },
    uGrain: { value: 0.022 },
    uVignette: { value: 0.24 },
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
    uniform float uTime;
    uniform float uStorm;
    uniform float uRain;
    uniform float uSniff;
    uniform float uTension;
    uniform float uFrost;
    uniform float uHidden;
    uniform float uChroma;
    uniform float uGrain;
    uniform float uVignette;

    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash12(i);
      float b = hash12(i + vec2(1.0, 0.0));
      float c = hash12(i + vec2(0.0, 1.0));
      float d = hash12(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    // Procedural screen-edge raindrop condensation distortion
    vec2 rainBeadOffset(vec2 uv, float t) {
      vec2 grid = uv * vec2(16.0, 9.0);
      vec2 id = floor(grid);
      vec2 f = fract(grid) - 0.5;
      float seed = hash12(id);
      float dropY = fract(seed + t * (0.08 + seed * 0.09)) - 0.5;
      float dropX = sin(seed * 24.0 + t * 0.6) * 0.18;
      vec2 delta = f - vec2(dropX, -dropY);
      float r2 = dot(delta, delta);
      float bead = smoothstep(0.06, 0.008, r2) * step(0.45, seed);
      return delta * bead * 0.016;
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float radialSq = dot(centered, centered);
      float radial = sqrt(max(0.00001, radialSq));

      // Edge condensation & frost zone (strictly outside central play area)
      float edgeMask = smoothstep(0.30, 0.68, radial);
      float wetCond = clamp(uRain * 0.85 + uFrost * 0.55, 0.0, 1.0) * edgeMask;

      vec2 sampleUv = vUv;
      if (wetCond > 0.02) {
        sampleUv += rainBeadOffset(vUv, uTime) * wetCond;
      }

      // Subtle radial chromatic aberration at screen edges (High tier)
      vec3 col;
      if (uChroma > 0.00005) {
        vec2 caShift = centered * (radialSq * 2.4 * uChroma);
        float r = texture2D(tDiffuse, clamp(sampleUv + caShift, 0.001, 0.999)).r;
        float g = texture2D(tDiffuse, clamp(sampleUv, 0.001, 0.999)).g;
        float b = texture2D(tDiffuse, clamp(sampleUv - caShift, 0.001, 0.999)).b;
        col = vec3(r, g, b);
      } else {
        col = texture2D(tDiffuse, clamp(sampleUv, 0.001, 0.999)).rgb;
      }

      // 1. Weather-reactive indigo/amber split-tone (First Rain key-art mood)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 duskShadow = vec3(0.95, 0.96, 1.06);
      vec3 stormShadow = vec3(0.88, 0.93, 1.09);
      vec3 shadowTint = mix(duskShadow, stormShadow, uStorm);
      vec3 highTint = mix(vec3(1.07, 1.00, 0.90), vec3(1.05, 0.98, 0.92), uStorm);
      col *= mix(shadowTint, highTint, smoothstep(0.08, 0.72, luma));

      // Slight cool ambient desaturation so warm practicals carry colour
      float baseSat = mix(0.88, 0.80, uStorm);
      col = mix(vec3(luma), col, baseSat);

      // Gentle S-curve contrast boost (deepened subtly when hidden in stealth)
      float contrast = 1.04 + uStorm * 0.04 + uHidden * 0.06;
      col = clamp((col - 0.5) * contrast + 0.5, 0.0, 1.0);

      // 2. High-drama Sniff vision: cool noir world with warm amber/gold preservation
      if (uSniff > 0.005) {
        float sniffLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        // Detect warm golden/amber hues (scent wisps, food glow, warm lamps)
        float warmthScore = clamp((col.r - col.b) * 2.2 + (col.g - col.b) * 0.8, 0.0, 1.0);
        float goldMask = smoothstep(0.18, 0.65, warmthScore) * smoothstep(0.15, 0.55, sniffLuma);
        vec3 noirCol = vec3(sniffLuma) * vec3(0.76, 0.85, 1.04);
        vec3 goldBoost = col * vec3(1.18, 1.08, 0.88);
        vec3 sniffTarget = mix(noirCol, goldBoost, goldMask);
        col = mix(col, sniffTarget, uSniff * 0.82);
      }

      // 3. Storm rain-mist & cold frost around screen edges
      if (uFrost > 0.005 || uRain > 0.05) {
        float n1 = valueNoise(vUv * 12.0 + vec2(uTime * 0.06, -uTime * 0.14));
        float n2 = valueNoise(vUv * 28.0 - vec2(uTime * 0.04, uTime * 0.22));
        float mistPattern = n1 * 0.65 + n2 * 0.35;

        // Soft blue-slate rain mist condensation during storms
        float rainHaze = uRain * edgeMask * (0.14 + mistPattern * 0.14);
        col = mix(col, vec3(0.42, 0.54, 0.72), rainHaze * 0.55);

        // Icy crystalline frost rim when warmth drops low / soaked
        float frostEdge = smoothstep(0.26, 0.64, radial) * (0.45 + mistPattern * 0.55);
        float frostWeight = clamp(uFrost * frostEdge * 0.72, 0.0, 0.68);
        col = mix(col, vec3(0.68, 0.84, 0.98), frostWeight);
      }

      // 4. Shopkeeper suspicion / alert heartbeat tension vignette
      if (uTension > 0.005) {
        float beat = 0.5 + 0.5 * sin(uTime * (4.5 + uTension * 5.0));
        float pulse = beat * beat;
        float tensionEdge = smoothstep(0.28, 0.68, radial);
        vec3 tensionColor = vec3(0.62, 0.16, 0.12);
        float tensionWeight = uTension * tensionEdge * (0.28 + pulse * 0.28);
        col = mix(col, col * 0.55 + tensionColor * 0.55, clamp(tensionWeight, 0.0, 0.55));
      }

      // 5. Cinematic vignette (tightens slightly during Sniff or Hidden stealth)
      float vigStrength = uVignette + uSniff * 0.14 + uHidden * 0.08 + uTension * 0.10;
      float vig = clamp(1.0 - radialSq * vigStrength * 2.15, 0.0, 1.0);
      col *= vig;

      // 6. Subtle animated film grain (stronger in shadows, clean in highlights)
      if (uGrain > 0.0001) {
        float grain = hash12(vUv * 1024.0 + fract(uTime * 37.13) * 191.7) - 0.5;
        float shadowWeight = 1.0 - smoothstep(0.15, 0.85, luma);
        col += grain * uGrain * (0.45 + shadowWeight * 0.85);
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
