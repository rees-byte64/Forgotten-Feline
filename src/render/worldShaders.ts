import * as THREE from 'three';
import type { LampZone } from '../world/types';

/**
 * Shared uniform block updated once per frame in createTown.update() and bound
 * by reference into every custom world/surface shader (zero per-frame GC).
 */
export interface WorldShaderUniforms {
  uTime: { value: number };
  uWetness: { value: number };
  uRainIntensity: { value: number };
  uWindIntensity: { value: number };
  /** 0 = low, 1 = medium, 2 = high */
  uQuality: { value: number };
  uFogColor: { value: THREE.Color };
  uFogNear: { value: number };
  uFogFar: { value: number };
}

export function createWorldShaderUniforms(): WorldShaderUniforms {
  return {
    uTime: { value: 0 },
    uWetness: { value: 0.45 },
    uRainIntensity: { value: 0 },
    uWindIntensity: { value: 0.12 },
    uQuality: { value: 2 },
    uFogColor: { value: new THREE.Color(0x2c3248) },
    uFogNear: { value: 50 },
    uFogFar: { value: 118 },
  };
}

/**
 * Enhances ground materials (asphalt, sidewalk, puddles) via onBeforeCompile:
 * - World-space procedural micro-puddle wetness masking
 * - Animated concentric raindrop ripple rings (scaled by uRainIntensity)
 * - Grazing-angle Fresnel dusk-sky specular sheen on wet pools
 * Works seamlessly with mergeStatic() because vWorldPos uses modelMatrix * transformed.
 */
export function enhanceWetGround(
  mat: THREE.MeshStandardMaterial,
  uniforms: WorldShaderUniforms,
  opts: { isPuddle?: boolean; rippleScale?: number } = {}
): void {
  const isPuddle = opts.isPuddle ?? false;
  const rippleScale = opts.rippleScale ?? (isPuddle ? 1.35 : 0.72);
  const cacheKey = isPuddle ? 'wet-ground-puddle-v1' : 'wet-ground-tarmac-v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uRainIntensity = uniforms.uRainIntensity;
    shader.uniforms.uQuality = uniforms.uQuality;
    shader.uniforms.uRippleScale = { value: rippleScale };
    shader.uniforms.uIsPuddle = { value: isPuddle ? 1.0 : 0.0 };

    shader.vertexShader =
      'varying vec3 vWetWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    const helperGlsl = /* glsl */ `
      uniform float uTime;
      uniform float uWetness;
      uniform float uRainIntensity;
      uniform float uQuality;
      uniform float uRippleScale;
      uniform float uIsPuddle;
      varying vec3 vWetWorldPos;

      float wgHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float wgNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wgHash(i), wgHash(i + vec2(1.0, 0.0)), f.x),
          mix(wgHash(i + vec2(0.0, 1.0)), wgHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      // Single layer of expanding concentric raindrop rings; returns (dx, dz, ringStrength)
      vec3 wgRippleLayer(vec2 xz, float t, float freq, float seedOffset) {
        vec2 g = xz * freq;
        vec2 id = floor(g);
        vec2 f = fract(g) - 0.5;
        float rnd = wgHash(id + seedOffset);
        float age = fract(t * (0.75 + rnd * 0.55) + rnd);
        vec2 center = (vec2(wgHash(id + 13.1 + seedOffset), wgHash(id + 27.7 + seedOffset)) - 0.5) * 0.42;
        vec2 d = f - center;
        float dist = length(d) + 1e-4;
        float radius = age * 0.48;
        float ring = exp(-pow((dist - radius) * 26.0, 2.0)) * (1.0 - age) * (1.0 - age);
        float wave = sin((dist - radius) * 58.0) * ring;
        return vec3((d / dist) * wave, ring);
      }
    `;

    shader.fragmentShader =
      helperGlsl +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float wgPatch = wgNoise(vWetWorldPos.xz * 0.42) * 0.65 + wgNoise(vWetWorldPos.xz * 1.15) * 0.35;
           float wgPool = mix(smoothstep(0.46, 0.74, wgPatch) * uWetness, 1.0, uIsPuddle);
           // Wet asphalt darkens noticeably where water pools
           diffuseColor.rgb *= mix(1.0, 0.72, wgPool * (1.0 - uIsPuddle * 0.7));`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float wgPatchR = wgNoise(vWetWorldPos.xz * 0.42) * 0.65 + wgNoise(vWetWorldPos.xz * 1.15) * 0.35;
           float wgPoolR = mix(smoothstep(0.42, 0.72, wgPatchR) * uWetness, 1.0, uIsPuddle);
           roughnessFactor = mix(roughnessFactor, 0.06, wgPoolR * 0.85);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           if (uRainIntensity > 0.04 && uQuality > 0.5) {
             float wgPatchN = wgNoise(vWetWorldPos.xz * 0.42) * 0.65 + wgNoise(vWetWorldPos.xz * 1.15) * 0.35;
             float wgPoolN = mix(smoothstep(0.40, 0.70, wgPatchN) * uWetness, 1.0, uIsPuddle);
             vec3 r1 = wgRippleLayer(vWetWorldPos.xz, uTime, 1.75, 0.0);
             vec3 r2 = wgRippleLayer(vWetWorldPos.xz + vec2(3.1, 1.7), uTime * 1.12, 2.65, 19.3);
             vec2 rip = (r1.xy + r2.xy * 0.75);
             if (uQuality > 1.5) {
               vec3 r3 = wgRippleLayer(vWetWorldPos.xz - vec2(1.4, 4.2), uTime * 0.92, 3.6, 41.7);
               rip += r3.xy * 0.55;
             }
             float amp = uRainIntensity * wgPoolN * uRippleScale * 0.24;
             normal = normalize(normal + vec3(rip.x * amp, 0.0, rip.y * amp));
           }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           // Subtle dusk-sky Fresnel sheen & bright raindrop ring glints on wet puddles
           float wgNdotV = clamp(dot(normalize(normal + vec3(1e-5)), normalize(vViewPosition + vec3(1e-5))), 0.0, 1.0);
           float wgFres = pow(max(0.0001, 1.0 - wgNdotV), 3.0);
           float wgPatchE = wgNoise(vWetWorldPos.xz * 0.42) * 0.65 + wgNoise(vWetWorldPos.xz * 1.15) * 0.35;
           float wgPoolE = mix(smoothstep(0.45, 0.74, wgPatchE) * uWetness, 1.0, uIsPuddle);
           totalEmissiveRadiance += vec3(0.08, 0.11, 0.19) * wgFres * wgPoolE * (0.45 + uWetness * 0.55);
           if (uRainIntensity > 0.05 && uQuality > 0.5) {
             vec3 rg1 = wgRippleLayer(vWetWorldPos.xz, uTime, 1.75, 0.0);
             vec3 rg2 = wgRippleLayer(vWetWorldPos.xz + vec2(3.1, 1.7), uTime * 1.12, 2.65, 19.3);
             float glint = (rg1.z + rg2.z * 0.7) * uRainIntensity * wgPoolE * uRippleScale;
             totalEmissiveRadiance += vec3(0.32, 0.40, 0.56) * glint * 0.35;
           }`
        );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

/**
 * Custom GLSL harbour water shader:
 * - Multi-directional animated waves & wind/rain micro-ripples
 * - Deep Nova Scotia Atlantic dusk Fresnel reflection (zenith indigo -> harbour amber glow)
 * - Shimmering warm reflection columns beneath the harbour wharf & street lamps
 * - Animated shoreline foam along the timber bulkhead (z ≈ -17.45) and wharf pilings
 * - Smooth linear distance fog matching scene.fog
 */
export function createHarbourWaterMaterial(
  uniforms: WorldShaderUniforms
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uWindIntensity: uniforms.uWindIntensity,
      uRainIntensity: uniforms.uRainIntensity,
      uFogColor: uniforms.uFogColor,
      uFogNear: uniforms.uFogNear,
      uFogFar: uniforms.uFogFar,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindIntensity;
      uniform float uRainIntensity;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;

      varying vec3 vWorldPos;
      varying float vFogDepth;

      float hwHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float hwNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hwHash(i), hwHash(i + vec2(1.0, 0.0)), f.x),
          mix(hwHash(i + vec2(0.0, 1.0)), hwHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float waveHeight(vec2 p, float t, float wind) {
        float speed = 0.85 + wind * 0.9;
        float w = 0.0;
        w += sin(p.x * 0.55 + p.y * 0.35 + t * 1.15 * speed) * 0.42;
        w += sin(p.x * -0.32 + p.y * 0.82 - t * 1.45 * speed) * 0.30;
        w += sin(p.x * 1.25 - p.y * 1.10 + t * 2.05 * speed) * 0.16;
        w += (hwNoise(p * 1.8 + vec2(t * 0.35, -t * 0.25)) - 0.5) * (0.28 + wind * 0.25);
        return w;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float eps = 0.18;
        float hC = waveHeight(xz, uTime, uWindIntensity);
        float hX = waveHeight(xz + vec2(eps, 0.0), uTime, uWindIntensity);
        float hZ = waveHeight(xz + vec2(0.0, eps), uTime, uWindIntensity);

        // Analytical wave normal + subtle raindrop agitation
        float chop = 0.22 + uWindIntensity * 0.22 + uRainIntensity * 0.14;
        vec3 N = normalize(vec3((hC - hX) * chop, 1.0, (hC - hZ) * chop));

        // Isometric view direction from camera (+1, +1, +1)
        vec3 V = normalize(vec3(1.0, 1.0, 1.0));
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(max(0.0001, 1.0 - ndotv), 2.8);

        // Deep Atlantic dusk water + reflected twilight sky gradient
        vec3 deepCol = vec3(0.035, 0.062, 0.105);
        vec3 shallowCol = vec3(0.065, 0.105, 0.155);
        float shoreProx = smoothstep(-28.0, -17.6, xz.y);
        vec3 waterBase = mix(deepCol, shallowCol, shoreProx);

        vec3 R = reflect(-V, N);
        float horizonGlow = smoothstep(-0.15, 0.45, R.y);
        vec3 skyRefl = mix(vec3(0.48, 0.34, 0.38), vec3(0.14, 0.20, 0.34), horizonGlow);
        vec3 col = mix(waterBase, skyRefl, clamp(0.18 + fresnel * 0.72, 0.0, 0.9));

        // Warm shimmering reflections from wharf/garage/harbour lights
        float shimmer = 0.65 + 0.35 * sin(xz.y * 4.5 - uTime * 3.8 + N.x * 14.0);
        float garageCol = exp(-pow((xz.x + 6.5) * 0.22, 2.0)) * smoothstep(-32.0, -18.0, xz.y);
        float wharfCol = exp(-pow((xz.x - 3.2) * 0.26, 2.0)) * smoothstep(-34.0, -18.5, xz.y);
        float westCol = exp(-pow((xz.x + 28.0) * 0.18, 2.0)) * smoothstep(-32.0, -18.0, xz.y);
        float warmRefl = (garageCol * 0.45 + wharfCol * 0.55 + westCol * 0.35) * shimmer * (0.45 + abs(N.x) * 3.0);
        col += vec3(1.0, 0.62, 0.28) * warmRefl * 0.52;

        // Moonlight crest glints
        vec3 moonDir = normalize(vec3(-0.3, 0.85, 0.42));
        vec3 H = normalize(moonDir + V);
        float spec = pow(max(0.0001, dot(N, H)), 64.0);
        col += vec3(0.68, 0.78, 0.96) * spec * 0.65;

        // Animated shoreline foam along the bulkhead (z ≈ -17.45) and around wharf pilings
        float bulkheadDist = abs(xz.y - (-17.45));
        float foamNoise = hwNoise(xz * 2.2 + vec2(uTime * 0.25, uTime * 0.15));
        float bulkheadFoam = smoothstep(0.95, 0.08, bulkheadDist + foamNoise * 0.45) * (0.45 + 0.55 * sin(uTime * 1.9 + xz.x * 0.7));

        float inWharfX = smoothstep(1.0, 1.5, xz.x) * smoothstep(5.4, 4.9, xz.x);
        float inWharfZ = smoothstep(-24.0, -23.2, xz.y) * smoothstep(-17.4, -18.0, xz.y);
        float wharfEdge = inWharfX * inWharfZ * smoothstep(0.35, 0.72, foamNoise);

        float foam = clamp(bulkheadFoam * 0.55 + wharfEdge * 0.28, 0.0, 0.72);
        col = mix(col, vec3(0.62, 0.72, 0.84), foam);

        // Linear distance fog matching scene.fog
        float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Enhances roofs, car bodies, and building siding/brick via onBeforeCompile:
 * - Upward-facing surfaces darken & become glossier as uWetness increases
 * - Subtle rain micro-beading specular sparkle on roofs & cars during active rain
 */
export function enhanceRainSlickSurface(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  uniforms: WorldShaderUniforms,
  opts: { strength?: number; beading?: boolean } = {}
): void {
  const strength = opts.strength ?? 0.6;
  const beading = opts.beading ?? false;
  const cacheKey = beading ? 'rain-slick-bead-v1' : 'rain-slick-mat-v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uRainIntensity = uniforms.uRainIntensity;
    shader.uniforms.uSlickStrength = { value: strength };
    shader.uniforms.uBeading = { value: beading ? 1.0 : 0.0 };

    shader.vertexShader =
      'varying vec3 vSlickWorldPos;\nvarying vec3 vSlickWorldNormal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vSlickWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vSlickWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader =
      `uniform float uTime;
       uniform float uWetness;
       uniform float uRainIntensity;
       uniform float uSlickStrength;
       uniform float uBeading;
       varying vec3 vSlickWorldPos;
       varying vec3 vSlickWorldNormal;
       float rsHash(vec2 p) {
         vec3 p3 = fract(vec3(p.xyx) * 0.1031);
         p3 += dot(p3, p3.yzx + 33.33);
         return fract((p3.x + p3.y) * p3.z);
       }\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float rsUp = smoothstep(0.15, 0.85, vSlickWorldNormal.y);
           float rsWet = uWetness * uSlickStrength * (0.28 + 0.72 * rsUp);
           diffuseColor.rgb *= mix(1.0, 0.78, rsWet);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           float rsUpR = smoothstep(0.15, 0.85, vSlickWorldNormal.y);
           float rsWetR = uWetness * uSlickStrength * (0.25 + 0.75 * rsUpR);
           roughnessFactor = mix(roughnessFactor, 0.12, rsWetR * 0.75);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           if (uBeading > 0.5 && uRainIntensity > 0.06) {
             float rsUpE = smoothstep(0.35, 0.9, vSlickWorldNormal.y);
             float bead = rsHash(floor(vSlickWorldPos.xz * 18.0));
             float pulse = 0.5 + 0.5 * sin(uTime * 5.0 + bead * 31.4);
             float glint = step(0.88, bead) * pulse * rsUpE * uRainIntensity * uSlickStrength;
             totalEmissiveRadiance += vec3(0.45, 0.55, 0.75) * glint * 0.55;
           }`
        );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

/**
 * Adds organic wind-driven vertex sway to grounded foliage materials (spruces, shrubs).
 * Uses world-space Y anchoring (`smoothstep(0.15, 2.2, position.y)`) so bases stay
 * planted on the ground even after mergeStatic() combines all trees/shrubs into batches.
 */
export function enhanceWindFoliage(
  mat: THREE.MeshStandardMaterial,
  uniforms: WorldShaderUniforms,
  amplitude = 0.12
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindIntensity = uniforms.uWindIntensity;
    shader.uniforms.uSwayAmp = { value: amplitude };

    shader.vertexShader =
      'uniform float uTime;\nuniform float uWindIntensity;\nuniform float uSwayAmp;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec3 wfPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         float wfHeight = smoothstep(0.15, 2.4, wfPos.y);
         float wfPhase = wfPos.x * 0.55 + wfPos.z * 0.45;
         float wfWind = (0.35 + uWindIntensity * 1.15) * uSwayAmp * wfHeight;
         transformed.x += (sin(uTime * 1.7 + wfPhase) + sin(uTime * 3.1 + wfPhase * 1.7) * 0.35) * wfWind;
         transformed.z += cos(uTime * 1.35 + wfPhase * 0.85) * wfWind * 0.65;`
      );
  };
  mat.customProgramCacheKey = () => 'wind-foliage-v1';
}

export interface VolumetricLampCones {
  mesh: THREE.InstancedMesh;
  updateIntensity: (index: number, normalizedLevel: number) => void;
  commit: () => void;
  dispose: () => void;
}

/**
 * Single-draw-call InstancedMesh of soft volumetric light shafts under all lamp zones.
 * Uses view-angle Fresnel edge roll-off + vertical falloff + subtle drifting rain-mote
 * shimmer so cones look atmospheric with zero hard geometric edges.
 */
export function createVolumetricLampCones(
  lamps: LampZone[],
  uniforms: WorldShaderUniforms
): VolumetricLampCones {
  const count = Math.max(1, lamps.length);
  // Open-ended cone with apex at y = 0 and base at y = -1 (scaled per lamp height)
  const geo = new THREE.CylinderGeometry(0.16, 1.0, 1.0, 20, 1, true);
  geo.translate(0, -0.5, 0);

  const intensities = new Float32Array(count);
  const intensityAttr = new THREE.InstancedBufferAttribute(intensities, 1);
  geo.setAttribute('aIntensity', intensityAttr);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uRainIntensity: uniforms.uRainIntensity,
      uWindIntensity: uniforms.uWindIntensity,
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute float aIntensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;
      varying float vIntensity;

      void main() {
        vUv = uv;
        vIntensity = aIntensity;
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #else
          vInstColor = vec3(1.0, 0.72, 0.36);
        #endif
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainIntensity;
      uniform float uWindIntensity;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;
      varying vec3 vInstColor;
      varying float vIntensity;

      float vcHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        if (vIntensity < 0.01) discard;

        // Soft vertical fade: brightest near bulb (vUv.y = 1), fades gently to ground (vUv.y = 0)
        float vFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
        float topGlow = pow(max(0.0001, vUv.y), 1.6);

        // Edge roll-off so the cone silhouette dissolves softly
        float edge = abs(dot(normalize(vNormalView + vec3(1e-5)), normalize(vViewPos + vec3(1e-5))));
        float softEdge = pow(max(0.0001, edge), 1.85);

        // Subtle drifting rain-mote shimmer inside the light beam
        vec2 moteUv = vec2(vWorldPos.x * 2.4 + vWorldPos.z * 1.9 + uTime * (0.25 + uWindIntensity * 0.6), vWorldPos.y * 1.8 + uTime * (1.8 + uRainIntensity * 2.4));
        float mote = 0.78 + 0.22 * sin(moteUv.x * 3.0 + sin(moteUv.y * 2.5));
        float hazeBoost = 1.0 + uRainIntensity * 0.45;

        float alpha = vFade * (0.28 + topGlow * 0.72) * softEdge * mote * hazeBoost * vIntensity * 0.22;
        gl_FragColor = vec4(vInstColor * (0.95 + uRainIntensity * 0.25), clamp(alpha, 0.0, 0.45));
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'VolumetricLampCones';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  lamps.forEach((lamp, i) => {
    const h = Math.max(2.0, lamp.y - 0.05);
    const radius = Math.min(3.4, lamp.radius * 0.56);
    dummy.position.set(lamp.x, lamp.y - 0.05, lamp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(radius, h, radius);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.setHex(lamp.color);
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    mesh,
    updateIntensity(index: number, normalizedLevel: number) {
      intensities[index] = normalizedLevel;
    },
    commit() {
      intensityAttr.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}

export interface HarbourMistLayer {
  mesh: THREE.InstancedMesh;
  dispose: () => void;
}

/**
 * Single-draw-call low-lying harbour mist drifting softly over the wharf,
 * garage lane, alley mouth, and street gutters. Intensifies during storms.
 */
export function createHarbourMist(uniforms: WorldShaderUniforms): HarbourMistLayer {
  const placements: [number, number, number, number, number][] = [
    // [x, y, z, scaleX, scaleZ]
    [-2.0, 0.42, -16.2, 22, 8.5],
    [14.0, 0.46, -15.8, 20, 8.0],
    [-24.0, 0.48, -15.0, 22, 9.0],
    [32.0, 0.45, -14.5, 20, 8.5],
    [-0.2, 0.28, 1.5, 8.5, 13.0],
    [-6.0, 0.30, 12.8, 18, 6.5],
    [16.0, 0.32, 13.4, 20, 6.5],
    [-28.0, 0.32, 13.0, 20, 6.5],
  ];

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);

  const phases = new Float32Array(placements.length);
  for (let i = 0; i < placements.length; i++) phases[i] = i * 2.17;
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime,
      uWindIntensity: uniforms.uWindIntensity,
      uRainIntensity: uniforms.uRainIntensity,
      uWetness: uniforms.uWetness,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying vec2 vUv;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindIntensity;
      uniform float uRainIntensity;
      uniform float uWetness;

      varying vec2 vUv;
      varying float vPhase;

      float hmHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float hmNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hmHash(i), hmHash(i + vec2(1.0, 0.0)), f.x),
          mix(hmHash(i + vec2(0.0, 1.0)), hmHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float radial = 1.0 - smoothstep(0.25, 1.0, length(centered));
        float drift = uTime * (0.045 + uWindIntensity * 0.085);
        vec2 p1 = vUv * vec2(3.2, 2.4) + vec2(drift + vPhase, -drift * 0.35);
        vec2 p2 = vUv * vec2(6.5, 5.0) - vec2(drift * 0.7 - vPhase, drift * 0.45);
        float fbm = hmNoise(p1) * 0.65 + hmNoise(p2) * 0.35;
        float wisps = smoothstep(0.32, 0.82, fbm);

        float density = (0.075 + uRainIntensity * 0.075 + uWetness * 0.03) * radial * wisps;
        vec3 mistCol = mix(vec3(0.42, 0.50, 0.68), vec3(0.32, 0.40, 0.56), uRainIntensity);
        gl_FragColor = vec4(mistCol, clamp(density, 0.0, 0.20));
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, placements.length);
  mesh.name = 'HarbourMistLayer';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;

  const dummy = new THREE.Object3D();
  placements.forEach(([x, y, z, sx, sz], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, 1, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;

  return {
    mesh,
    dispose() {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}
