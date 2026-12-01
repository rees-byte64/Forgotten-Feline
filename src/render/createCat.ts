import * as THREE from 'three';
import type { CatState } from '../world/types';
import { createCatTextures } from './characterTextures';

export interface CatVisual {
  root: THREE.Group;
  update: (state: CatState, wetness: number, time: number, dt: number) => void;
  triggerLandingSquash: () => void;
  dispose: () => void;
}

const STENCIL_CAT = 1;

/** Fur texture tiles once per this many metres of (pre-hero-scale) surface. */
const CAT_FUR_TILE_METRES = 0.11;
const FUR_UV = 1 / CAT_FUR_TILE_METRES;

// ============================================================
// SHADER HOOKS
// ============================================================

/**
 * Moonlight rim on the coat, broken up by the fur strands and suppressed in
 * baked cavities. With the orthographic iso camera the view vector is the
 * constant (0, 0, 1) in view space, so `1 - normal.z` is an exact rim factor.
 * Modulating it by the bump map's strand height gives a fuzzy, hairy
 * silhouette instead of a smooth plastic edge; multiplying by the vertex AO
 * keeps the rim on the back and shoulders instead of the belly and inner legs.
 */
function addFurShading(mat: THREE.MeshPhysicalMaterial, color: number, strength: number) {
  const uniforms = {
    uRimColor: { value: new THREE.Color(color) },
    uRimStrength: { value: strength },
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;'
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rimF = 1.0 - clamp(normal.z, 0.0, 1.0);
        float rimAmt = pow(max(0.0001, rimF), 2.4) * uRimStrength;
        #ifdef USE_BUMPMAP
          rimAmt *= mix(0.35, 1.55, texture2D(bumpMap, vBumpMapUv).r);
        #endif
        #ifdef USE_COLOR
          rimAmt *= vColor.r * vColor.r;
        #endif
        totalEmissiveRadiance += uRimColor * rimAmt;`
      );
  };
  mat.customProgramCacheKey = () => 'cat-fur-rim-v3';
  return uniforms;
}

/**
 * Procedural pupil and corneal highlight over the iris texture. `uPupil`
 * runs from 0 (tight vertical slit) to 1 (round, fully dilated). The eye
 * sphere's U spans 360° and V 180°, so U distances are doubled to measure
 * the pupil in equal angles.
 */
function addPupil(mat: THREE.MeshStandardMaterial) {
  const uniforms = { uPupil: { value: 0.6 }, uShine: { value: 0.55 } };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPupil = uniforms.uPupil;
    shader.uniforms.uShine = uniforms.uShine;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPupil;\nuniform float uShine;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 pd = vMapUv - vec2(0.5);
        pd.x *= 2.0;
        float pupilW = mix(0.035, 0.27, uPupil);
        float pupilH = mix(0.29, 0.27, uPupil);
        float pe = length(vec2(pd.x / pupilW, pd.y / pupilH));
        float pupilMask = 1.0 - smoothstep(0.82, 1.0, pe);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004), pupilMask);
        float catchL = 1.0 - smoothstep(0.035, 0.055, length((pd - vec2(-0.075, 0.1)) * vec2(1.0, 1.35)));`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Tapetum lucidum: night eyeshine comes back out through the pupil
        totalEmissiveRadiance = mix(totalEmissiveRadiance * 0.7, vec3(0.62, 0.8, 0.34) * uShine * smoothstep(0.35, 0.9, uPupil), pupilMask);
        totalEmissiveRadiance += vec3(1.0, 0.98, 0.92) * catchL * 1.6;`
      );
  };
  mat.customProgramCacheKey = () => 'cat-eye-pupil-v2';
  return uniforms;
}

// ============================================================
// GEOMETRY HELPERS
// ============================================================

type Influence = [bone: number, weight: number][];

/**
 * Collects parts into one skinned BufferGeometry. Each part is built in its
 * own convenient frame, then transformed into rig space by `toRig` (the
 * bone's bind-pose matrix) and given up to four bone influences per vertex.
 * `shade` bakes a 0..1 cavity/AO term into the vertex colour.
 */
class SkinnedGeometryBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private si: number[] = [];
  private sw: number[] = [];
  private idx: number[] = [];

  add(
    geo: THREE.BufferGeometry,
    toRig: THREE.Matrix4,
    weigh: (p: THREE.Vector3, i: number) => Influence,
    shade?: (p: THREE.Vector3, n: THREE.Vector3, i: number) => number
  ): void {
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const t = geo.getAttribute('uv');
    const base = this.pos.length / 3;
    const nm = new THREE.Matrix3().getNormalMatrix(toRig);
    const v = new THREE.Vector3();
    const nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      nv.fromBufferAttribute(n, i);
      const inf = weigh(v, i)
        .filter(([, w]) => w > 1e-4)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      const total = inf.reduce((s, [, w]) => s + w, 0) || 1;
      const ao = shade ? THREE.MathUtils.clamp(shade(v, nv, i), 0, 1) : 1;
      v.applyMatrix4(toRig);
      nv.applyMatrix3(nm).normalize();
      this.pos.push(v.x, v.y, v.z);
      this.nrm.push(nv.x, nv.y, nv.z);
      if (t) this.uv.push(t.getX(i), t.getY(i));
      else this.uv.push(0, 0);
      this.col.push(ao, ao, ao);
      for (let k = 0; k < 4; k++) {
        this.si.push(inf[k] ? inf[k][0] : 0);
        this.sw.push(inf[k] ? inf[k][1] / total : 0);
      }
    }
    if (geo.index) {
      const ia = geo.index;
      for (let i = 0; i < ia.count; i++) this.idx.push(base + ia.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Averages normals of coincident vertices so UV seams and poles shade smoothly. */
function weldNormals(geo: THREE.BufferGeometry): void {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const groups = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }
  const acc = new THREE.Vector3();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    acc.set(0, 0, 0);
    for (const i of list) acc.x += n.getX(i), acc.y += n.getY(i), acc.z += n.getZ(i);
    acc.normalize();
    for (const i of list) n.setXYZ(i, acc.x, acc.y, acc.z);
  }
  n.needsUpdate = true;
}

/** Flips triangle winding if computed normals point into `inside`. */
function orientOutward(geo: THREE.BufferGeometry, probe: number, inside: THREE.Vector3): void {
  geo.computeVertexNormals();
  const p = new THREE.Vector3().fromBufferAttribute(geo.getAttribute('position'), probe);
  const n = new THREE.Vector3().fromBufferAttribute(geo.getAttribute('normal'), probe);
  if (n.dot(p.sub(inside)) < 0) {
    const idx = geo.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, a);
    }
    geo.computeVertexNormals();
  }
  weldNormals(geo);
}

/**
 * Cross-section key for a loft. The ring lies perpendicular to the path in
 * the sagittal (YZ) plane: `hh` is the half-size along the in-plane normal
 * (dorsal/ventral for the torso, front/back for a leg), `hw` the lateral
 * half-width. `egg` > 0 widens the ventral side (belly, chest keel <0),
 * `sq` > 2 squares the section off.
 */
interface LoftKey {
  x?: number;
  y: number;
  z: number;
  hw: number;
  hh: number;
  egg?: number;
  sq?: number;
  /**
   * Ring angle (radians, about X, from +Z). When any key sets it the rings
   * follow these angles instead of the path tangent, so a tight bend (the
   * neck) can tilt less than the path and avoid folding on its inner side.
   */
  tilt?: number;
}

interface Loft {
  geo: THREE.BufferGeometry;
  /** Per-vertex position along the loft in key units (0 .. keys-1). */
  along: Float32Array;
  /** Per-vertex ring angle: 0 = top/front (+U), π = bottom/back. */
  theta: Float32Array;
}

function catmull(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

function loft(keys: LoftKey[], samplesPerSpan: number, segs: number): Loft {
  const fields = ['x', 'y', 'z', 'hw', 'hh', 'egg', 'sq', 'tilt'] as const;
  const useTilt = keys.some((k) => k.tilt !== undefined);
  const val = (k: LoftKey, f: (typeof fields)[number]): number =>
    f === 'x' ? k.x ?? 0 : f === 'egg' ? k.egg ?? 0 : f === 'sq' ? k.sq ?? 2 : f === 'tilt' ? k.tilt ?? 0 : k[f];
  const N = (keys.length - 1) * samplesPerSpan + 1;
  const samples: Record<(typeof fields)[number], number>[] = [];
  for (let s = 0; s < N; s++) {
    const kf = s / samplesPerSpan;
    const i = Math.min(keys.length - 2, Math.floor(kf));
    const t = kf - i;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(keys.length - 1, i + 2)];
    const rec = {} as Record<(typeof fields)[number], number>;
    for (const f of fields) rec[f] = catmull(val(k0, f), val(k1, f), val(k2, f), val(k3, f), t);
    rec.hw = Math.max(0.0008, rec.hw);
    rec.hh = Math.max(0.0008, rec.hh);
    samples.push(rec);
  }

  const pos: number[] = [];
  const uv: number[] = [];
  const along: number[] = [];
  const theta: number[] = [];
  const idx: number[] = [];
  const tan = new THREE.Vector3();
  const U = new THREE.Vector3();
  const L = new THREE.Vector3(1, 0, 0);
  let arc = 0;
  for (let s = 0; s < N; s++) {
    const c = samples[s];
    const prev = samples[Math.max(0, s - 1)];
    const next = samples[Math.min(N - 1, s + 1)];
    if (useTilt) tan.set(0, Math.sin(c.tilt), Math.cos(c.tilt));
    else tan.set(0, next.y - prev.y, next.z - prev.z).normalize();
    U.crossVectors(tan, L).normalize();
    if (s > 0) arc += Math.hypot(c.y - prev.y, c.z - prev.z, c.x - prev.x);
    const e = 2 / c.sq;
    const perim = Math.PI * (3 * (c.hw + c.hh) - Math.sqrt((3 * c.hw + c.hh) * (c.hw + 3 * c.hh)));
    for (let j = 0; j <= segs; j++) {
      // Seam on the underside (θ = π), where nobody looks
      const th = Math.PI + (j / segs) * Math.PI * 2;
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      const fu = Math.sign(cs) * Math.pow(Math.abs(cs), e);
      const fl = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      const lat = c.hw * (1 - c.egg * cs) * fl;
      const up = c.hh * fu;
      pos.push(c.x + L.x * lat + U.x * up, c.y + U.y * up, c.z + U.z * up);
      uv.push((j / segs) * perim * FUR_UV, arc * FUR_UV);
      along.push(s / samplesPerSpan);
      theta.push(th % (Math.PI * 2));
    }
  }
  for (let s = 0; s < N - 1; s++) {
    for (let j = 0; j < segs; j++) {
      const a = s * (segs + 1) + j;
      const b = a + segs + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mid = Math.floor(N / 2);
  const probe = mid * (segs + 1) + Math.floor(segs / 4);
  orientOutward(geo, probe, new THREE.Vector3(samples[mid].x, samples[mid].y, samples[mid].z));
  return { geo, along: new Float32Array(along), theta: new Float32Array(theta) };
}

type Brush = { c: [number, number, number]; d?: [number, number, number]; a: number; r: number };

/** Moulds an ellipsoid with gaussian push/pull brushes (displacing along `d`, or the normal). */
function sculptSphere(
  radii: [number, number, number],
  wSegs: number,
  hSegs: number,
  brushes: Brush[],
  uvScale: [number, number],
  post?: (p: THREE.Vector3) => void
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, wSegs, hSegs);
  // Poles to ±Z (nose / back), seam underneath; fur then flows front-to-back
  geo.rotateY(Math.PI / 2);
  geo.rotateX(Math.PI / 2);
  const p = geo.getAttribute('position');
  const v = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    nrm.copy(v).normalize();
    v.set(v.x * radii[0], v.y * radii[1], v.z * radii[2]);
    const base = v.clone();
    for (const b of brushes) {
      const d2 = tmp.set(b.c[0], b.c[1], b.c[2]).distanceToSquared(base);
      const w = Math.exp(-d2 / (b.r * b.r)) * b.a;
      if (b.d) v.add(tmp.set(b.d[0], b.d[1], b.d[2]).normalize().multiplyScalar(w));
      else v.addScaledVector(nrm, w);
    }
    post?.(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale[0], uv.getY(i) * uvScale[1]);
  geo.computeVertexNormals();
  weldNormals(geo);
  return geo;
}

/** A tapered tube along sampled points (whiskers, ear furnishings). */
function taperTube(points: THREE.Vector3[], r0: number, r1: number, radial = 3): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < points.length; i++) {
    t.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
    a.set(0, 1, 0);
    if (Math.abs(t.dot(a)) > 0.9) a.set(1, 0, 0);
    b.crossVectors(t, a).normalize();
    a.crossVectors(b, t).normalize();
    const r = THREE.MathUtils.lerp(r0, r1, i / (points.length - 1));
    for (let j = 0; j < radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const q = points[i].clone().addScaledVector(a, Math.cos(ang) * r).addScaledVector(b, Math.sin(ang) * r);
      pos.push(q.x, q.y, q.z);
    }
  }
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const p0 = i * radial + j;
      const p1 = i * radial + ((j + 1) % radial);
      idx.push(p0, p0 + radial, p1, p1, p0 + radial, p1 + radial);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Cupped feline pinna: a half-cone shell whose edges roll forward. Opening faces +Z. */
function earShell(sx: number): THREE.BufferGeometry {
  const rows = 9;
  const cols = 12;
  const a = 0.03; // half base width
  const b = 0.021; // base depth (back)
  const h = 0.064;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    // Slightly convex outline toward a narrow rounded tip
    const shrink = Math.pow(1 - t, 0.82) * (1 - 0.18 * Math.sin(t * Math.PI)) + 0.02 * (1 - t);
    for (let c = 0; c <= cols; c++) {
      const phi = -0.38 + (c / cols) * (Math.PI + 0.76);
      const cupFwd = Math.sin(phi) < 0 ? 1.4 : 1;
      const x = a * shrink * Math.cos(phi);
      const z = -b * shrink * Math.sin(phi) * cupFwd - 0.007 * t * t;
      pos.push(x, -0.008 + h * t, z);
      uv.push((c / cols) * 0.9, t * 0.6);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p0 = r * (cols + 1) + c;
      const p1 = p0 + cols + 1;
      idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // Outer (fur) side must face backwards / outwards
  orientOutward(g, 2 * (cols + 1) + Math.floor(cols / 2), new THREE.Vector3(0, 0.02, 0.02));
  // Turn the opening slightly outward, the way a relaxed cat carries its ears
  g.rotateY(sx * 0.32);
  return g;
}

// ============================================================
// THE CAT
// ============================================================

/**
 * A black stray cat built as one skinned coat mesh over the animation rig,
 * pivoted at bottom-centre, facing +Z.
 *
 * Pass 1 (form): a single lofted torso with a deep keel chest, waist tuck,
 * primordial pouch and broad haunches, flowing into a short thick neck; a
 * head moulded from one ellipsoid (forehead stop, muzzle, whisker pads,
 * cheekbones, eye sockets, chin); legs with feline joint angles (sloped
 * humerus, high hock, long metatarsus) and toe-lobed paws; a continuous tail.
 *
 * Pass 2 (surface): fur that flows along each part, baked cavity AO, a
 * fur-broken moonlight rim, and wet-coat gloss and clumping.
 *
 * Pass 3 (detail): cupped ears with dark inner skin and furnishings, sunken
 * glossy eyes whose pupils dilate with darkness and alarm, nose leather, and
 * curved, mixed black and white whiskers in rows.
 *
 * All coat parts share one skeleton, so the whole cat is a handful of draw
 * calls instead of one per body part. The x-ray silhouette is one skinned
 * twin of the coat.
 */
export function createCatVisual(contactShadowTex: THREE.CanvasTexture): CatVisual {
  const root = new THREE.Group();
  root.name = 'ForgottenFelineCat';

  const charTex = createCatTextures();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const stencilWrite = <T extends THREE.Material>(m: T): T => {
    m.stencilWrite = true;
    m.stencilRef = STENCIL_CAT;
    m.stencilFunc = THREE.AlwaysStencilFunc;
    m.stencilZPass = THREE.ReplaceStencilOp;
    return m;
  };

  // ---------------- materials ----------------
  // Velvety midnight coat when dry; slick clearcoat and clumped bump when wet
  const coatMat = stencilWrite(
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: charTex.furAlbedo,
        bumpMap: charTex.furBump,
        bumpScale: 0.006,
        roughnessMap: charTex.furRoughness,
        roughness: 0.7,
        metalness: 0.03,
        sheen: 0.45,
        sheenRoughness: 0.5,
        sheenColor: new THREE.Color(0x303d60),
        clearcoat: 0.06,
        clearcoatRoughness: 0.3,
      })
    )
  );
  const rim = addFurShading(coatMat, 0x8fb0e8, 0.62);

  // Dark grey-pink inner pinna skin (seen from the front through the cupped shell)
  const innerEarMat = stencilWrite(
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3a2a31,
        roughness: 0.62,
        side: THREE.BackSide,
      })
    )
  );

  // Golden iris with procedural pupil; strong night-time eyeshine
  const eyeMat = stencilWrite(
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: charTex.irisMap,
        emissive: 0xffbf2a,
        emissiveMap: charTex.irisMap,
        emissiveIntensity: 1.35,
        roughness: 0.06,
        metalness: 0.0,
      })
    )
  );
  const pupil = addPupil(eyeMat);

  // Black nose leather, slightly damp
  const noseMat = stencilWrite(
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x17121a,
        roughness: 0.38,
        clearcoat: 0.6,
        clearcoatRoughness: 0.2,
      })
    )
  );

  // Whiskers + ear furnishings: vertex-coloured fine hairs
  const whiskerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );

  // X-ray silhouette: drawn only behind occluders and never over visible cat pixels
  const ghostMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x86aef0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      depthFunc: THREE.GreaterDepth,
      fog: false,
    })
  );
  ghostMat.stencilWrite = true;
  ghostMat.stencilRef = STENCIL_CAT;
  ghostMat.stencilFunc = THREE.NotEqualStencilFunc;
  ghostMat.stencilFail = THREE.KeepStencilOp;
  ghostMat.stencilZFail = THREE.KeepStencilOp;
  ghostMat.stencilZPass = THREE.KeepStencilOp;

  // Ground contact shadow
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.62, 1.0)), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.036;
  shadowMesh.renderOrder = 2;
  root.add(shadowMesh);

  // Diegetic ground stealth ring (Hidden / Caution / Spotted)
  const stealthRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x6ba8dc,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const stealthRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.36, 0.44, 32)),
    stealthRingMat
  );
  stealthRing.rotation.x = -Math.PI / 2;
  stealthRing.position.y = 0.04;
  stealthRing.visible = false;
  stealthRing.renderOrder = 3;
  root.add(stealthRing);

  // ========================================================
  // RIG (bones). Names and rest transforms are what update() animates.
  // ========================================================
  const rig = new THREE.Group();
  root.add(rig);
  const bones: THREE.Bone[] = [];
  const bone = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.position.set(x, y, z);
    parent.add(b);
    bones.push(b);
    return b;
  };

  const bodyGroup = bone(rig, 0, 0.22, 0);
  const chestGroup = bone(bodyGroup, 0, 0.005, 0.076);
  const pelvisGroup = bone(bodyGroup, 0, 0.005, -0.076);
  // Breathing ribcage, scaled about the middle of the chest
  const ribBone = bone(chestGroup, 0, -0.02, -0.01);
  // Shoulder blades: they ride up under the skin on each stride
  const scapulaL = bone(chestGroup, 0.042, 0.042, 0.064);
  const scapulaR = bone(chestGroup, -0.042, 0.042, 0.064);
  const SCAP_Y = 0.042;
  const headGroup = bone(chestGroup, 0, 0.103, 0.169);
  const earL = bone(headGroup, 0.033, 0.034, -0.008);
  const earR = bone(headGroup, -0.033, 0.034, -0.008);

  interface Leg3 {
    pivot: THREE.Bone;
    mid: THREE.Bone;
    ankle: THREE.Bone;
  }
  // Fore: shoulder -> elbow (humerus slopes back) -> wrist -> short pastern + paw
  const FORE_ELBOW = new THREE.Vector3(0, -0.088, -0.022);
  const FORE_WRIST = new THREE.Vector3(0, -0.08, 0.006);
  const FORE_PAW = new THREE.Vector3(0, -0.028, 0.008);
  // Hind: hip -> stifle (femur angles forward) -> hock (tibia back) -> long metatarsus + paw
  const HIND_KNEE = new THREE.Vector3(0, -0.074, 0.05);
  const HIND_HOCK = new THREE.Vector3(0, -0.058, -0.058);
  const HIND_PAW = new THREE.Vector3(0, -0.056, 0.004);

  const makeLeg = (parent: THREE.Bone, x: number, y: number, z: number, m: THREE.Vector3, k: THREE.Vector3): Leg3 => {
    const pivot = bone(parent, x, y, z);
    const mid = bone(pivot, m.x, m.y, m.z);
    const ankle = bone(mid, k.x, k.y, k.z);
    return { pivot, mid, ankle };
  };
  const legFL = makeLeg(chestGroup, 0.035, -0.02, 0.066, FORE_ELBOW, FORE_WRIST);
  const legFR = makeLeg(chestGroup, -0.035, -0.02, 0.066, FORE_ELBOW, FORE_WRIST);
  const legBL = makeLeg(pelvisGroup, 0.048, -0.012, -0.054, HIND_KNEE, HIND_HOCK);
  const legBR = makeLeg(pelvisGroup, -0.048, -0.012, -0.054, HIND_KNEE, HIND_HOCK);

  const tailRoot = bone(pelvisGroup, 0, 0.03, -0.142);
  const tailJoints: THREE.Bone[] = [];
  const TAIL_STEP = 0.054;
  {
    let parent: THREE.Bone = tailRoot;
    for (let i = 0; i < 6; i++) {
      const j = bone(parent, 0, 0, i === 0 ? 0 : -TAIL_STEP);
      tailJoints.push(j);
      parent = j;
    }
  }

  // Head-local landmarks (filled in once the head is sculpted)
  const EYE_X = 0.026;
  const EYE_Y = 0.01;
  const EYE_R = 0.0135;
  const lidL = bone(headGroup, EYE_X, EYE_Y, 0.04);
  const lidR = bone(headGroup, -EYE_X, EYE_Y, 0.04);
  const eyelids = [lidR, lidL];

  rig.updateMatrixWorld(true);
  const bi = new Map<THREE.Object3D, number>();
  bones.forEach((b, i) => bi.set(b, i));
  const B = (b: THREE.Object3D) => bi.get(b)!;
  const mat = (b: THREE.Object3D) => b.matrixWorld.clone();
  const smooth = THREE.MathUtils.smoothstep;

  const coatB = new SkinnedGeometryBuilder();
  const innerB = new SkinnedGeometryBuilder();
  const eyeB = new SkinnedGeometryBuilder();
  const noseB = new SkinnedGeometryBuilder();
  const hairB = new SkinnedGeometryBuilder();

  // ========================================================
  // PASS 1 — FORM
  // ========================================================

  // ---- Torso + neck: one loft in body space, tail-end to throat ----
  // Profile reads (side view): rounded rump, broad haunch, gentle loin rise,
  // waist tuck just behind the ribs, low primordial pouch in front of the
  // thighs, deep keel ribcage reaching the elbows, then a short thick neck.
  const torsoKeys: LoftKey[] = [
    { z: -0.226, y: 0.014, hw: 0.004, hh: 0.004 },
    { z: -0.22, y: 0.012, hw: 0.032, hh: 0.033 },
    { z: -0.206, y: 0.008, hw: 0.056, hh: 0.058 },
    { z: -0.18, y: 0.002, hw: 0.071, hh: 0.075, egg: 0.05 },
    { z: -0.143, y: -0.002, hw: 0.076, hh: 0.082, egg: 0.06 },
    { z: -0.1, y: 0.0, hw: 0.069, hh: 0.079, egg: 0.12 },
    { z: -0.058, y: 0.002, hw: 0.061, hh: 0.074, egg: 0.16 },
    { z: -0.016, y: 0.01, hw: 0.054, hh: 0.064, egg: 0.04 },
    { z: 0.026, y: 0.006, hw: 0.06, hh: 0.073, egg: -0.1 },
    { z: 0.071, y: 0.0, hw: 0.066, hh: 0.085, egg: -0.16 },
    { z: 0.113, y: 0.002, hw: 0.062, hh: 0.088, egg: -0.14 },
    { z: 0.15, y: 0.012, hw: 0.055, hh: 0.079, egg: -0.08 },
    // Neck: short and thick under the ruff, buried in the back of the head
    { z: 0.18, y: 0.036, hw: 0.051, hh: 0.066, tilt: 0.2 },
    { z: 0.204, y: 0.062, hw: 0.048, hh: 0.054, tilt: 0.45 },
    { z: 0.222, y: 0.086, hw: 0.044, hh: 0.046, tilt: 0.65 },
    { z: 0.234, y: 0.104, hw: 0.038, hh: 0.04, tilt: 0.8 },
    { z: 0.24, y: 0.118, hw: 0.018, hh: 0.018, tilt: 0.9 },
    { z: 0.242, y: 0.123, hw: 0.003, hh: 0.003, tilt: 0.9 },
  ];
  const NECK_KEY = 12;
  {
    const t = loft(torsoKeys, 3, 22);
    const bodyM = mat(bodyGroup);
    const geo = t.geo;
    // Weights in body space: pelvis | body (waist) | chest(+ribs, scapulae) | head
    coatB.add(
      geo,
      bodyM,
      (p, i) => {
        const z = p.z;
        const inf: Influence = [];
        const wPel = 1 - smooth(z, -0.11, -0.01);
        const wChest = smooth(z, 0.0, 0.095);
        const wNeckHead = smooth(t.along[i], NECK_KEY + 0.3, NECK_KEY + 3.2);
        const wBody = Math.max(0, 1 - wPel - wChest);
        inf.push([B(pelvisGroup), wPel]);
        inf.push([B(bodyGroup), wBody]);
        let chestShare = wChest * (1 - wNeckHead);
        // Ribcage breathes
        const rib = Math.exp(-(((z - 0.06) / 0.05) ** 2)) * 0.6 * (p.y < 0.07 ? 1 : 0.4);
        inf.push([B(ribBone), chestShare * rib]);
        chestShare *= 1 - rib;
        // Shoulder blade bulges on the dorsal flanks
        const sc = (sx: number) =>
          Math.exp(-(((z - 0.14) / 0.032) ** 2) - (((p.x - sx * 0.042) / 0.03) ** 2)) * smooth(p.y, 0.03, 0.08);
        const sL = sc(1) * 0.85 * chestShare;
        const sR = sc(-1) * 0.85 * chestShare;
        inf.push([B(scapulaL), sL], [B(scapulaR), sR]);
        inf.push([B(chestGroup), chestShare - sL - sR]);
        inf.push([B(headGroup), wChest * wNeckHead]);
        return inf;
      },
      (p, n) => {
        // Cavity: belly, chest floor and leg pits are darker than back and flanks
        const down = smooth(-n.y, 0.1, 0.9);
        return 1 - down * 0.42;
      }
    );
    trackGeo(geo);
  }

  // ---- Head: one moulded ellipsoid ----
  const headBrushes: Brush[] = [
    // Muzzle juts forward below the eyes
    { c: [0, -0.02, 0.046], d: [0, -0.1, 1], a: 0.016, r: 0.024 },
    // Rounded whisker pads either side of the philtrum
    { c: [0.016, -0.021, 0.059], a: 0.0085, r: 0.015 },
    { c: [-0.016, -0.021, 0.059], a: 0.0085, r: 0.015 },
    // Zygomatic cheekbones widen the face below and behind the eyes
    { c: [0.048, -0.012, 0.016], d: [1, -0.2, 0.2], a: 0.013, r: 0.027 },
    { c: [-0.048, -0.012, 0.016], d: [-1, -0.2, 0.2], a: 0.013, r: 0.027 },
    // Eye sockets
    { c: [EYE_X, EYE_Y + 0.002, 0.047], a: -0.0055, r: 0.013 },
    { c: [-EYE_X, EYE_Y + 0.002, 0.047], a: -0.0055, r: 0.013 },
    // Brow ridge above each eye
    { c: [0.024, 0.027, 0.04], a: 0.0035, r: 0.012 },
    { c: [-0.024, 0.027, 0.04], a: 0.0035, r: 0.012 },
    // Flat sloping forehead down to a gentle stop between the eyes
    { c: [0, 0.036, 0.034], d: [0, -0.45, -0.9], a: 0.0075, r: 0.026 },
    { c: [0, 0.012, 0.054], d: [0, 0, -1], a: 0.0035, r: 0.01 },
    // Short straight nose bridge
    { c: [0, 0.0, 0.06], d: [0, 0.3, 1], a: 0.004, r: 0.01 },
    // Small chin and lower jaw, flattened underneath
    { c: [0, -0.04, 0.044], d: [0, -0.4, 1], a: 0.006, r: 0.013 },
    { c: [0, -0.05, -0.004], d: [0, 1, 0], a: 0.01, r: 0.035 },
    // Rounder occiput, slightly lifted skull dome
    { c: [0, 0.03, -0.03], a: 0.004, r: 0.03 },
  ];
  const headGeo = trackGeo(
    sculptSphere([0.054, 0.048, 0.052], 34, 24, headBrushes, [3.4, 1.7])
  );
  const headPos = headGeo.getAttribute('position');
  /** Front-most head surface z near (x, y), for placing features on the sculpt. */
  const surfaceZ = (x: number, y: number): number => {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < headPos.count; i++) {
      const vz = headPos.getZ(i);
      if (vz < 0) continue;
      const d = Math.hypot(headPos.getX(i) - x, headPos.getY(i) - y);
      if (d < bestD - 1e-6 || (Math.abs(d - bestD) < 1e-6 && vz > best)) {
        bestD = d;
        best = vz;
      }
    }
    return best;
  };
  {
    const headM = mat(headGroup);
    coatB.add(
      headGeo,
      headM,
      () => [[B(headGroup), 1]],
      (p, n) => {
        let ao = 1 - smooth(-n.y, 0.3, 0.95) * 0.35;
        // Darker in the eye sockets and under the muzzle
        for (const sx of [-1, 1]) {
          const d = Math.hypot(p.x - sx * EYE_X, p.y - EYE_Y, (p.z - 0.044) * 0.8);
          ao -= Math.exp(-((d / 0.014) ** 2)) * 0.18;
        }
        return ao;
      }
    );
  }

  // ---- Ears: cupped shells, fur outside, skin inside ----
  for (const [earBone, sx] of [
    [earL, 1],
    [earR, -1],
  ] as const) {
    const g = trackGeo(earShell(sx));
    const m = mat(earBone);
    coatB.add(g, m, () => [[B(earBone), 1]], (p) => 0.75 + 0.25 * smooth(p.y, 0.0, 0.03));
    innerB.add(g, m, () => [[B(earBone), 1]]);
  }

  // ---- Eyelids (rotate about the eye centre to blink) ----
  {
    const lidGeo = trackGeo(
      new THREE.SphereGeometry(EYE_R * 1.1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55)
    );
    const uvA = lidGeo.getAttribute('uv');
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 0.5, uvA.getY(i) * 0.25);
    for (const lid of eyelids) {
      lid.position.z = surfaceZ(lid.position.x, EYE_Y) - EYE_R * 0.55;
      lid.updateMatrixWorld(true);
      coatB.add(lidGeo, mat(lid), () => [[B(lid), 1]], () => 0.55);
    }
  }

  // ---- Legs ----
  const footGeo = (len: number, hw: number, hh: number, uvScale: number) =>
    trackGeo(
      sculptSphere([hw, hh, len], 14, 9, [], [uvScale, uvScale * 0.5], (v) => {
        // Flat sole, rounded top, four scalloped toes around the front edge
        if (v.y < -hh * 0.45) v.y = -hh * 0.45 - (v.y + hh * 0.45) * 0.25;
        const phi = Math.atan2(v.x / hw, v.z / len);
        if (v.z > 0) {
          let lobes = 0;
          for (const c of [-0.82, -0.28, 0.28, 0.82]) lobes += Math.exp(-(((phi - c) / 0.2) ** 2));
          const k = 1 + 0.1 * lobes * smooth(v.z / len, 0.1, 0.7) * smooth(v.y / hh, -0.6, 0.1);
          v.x *= k;
          v.z *= k;
        }
      })
    );
  const foreFoot = footGeo(0.023, 0.0168, 0.0122, 0.6);
  const hindFoot = footGeo(0.026, 0.016, 0.012, 0.6);

  const limbShade = (sx: number) => (_p: THREE.Vector3, n: THREE.Vector3) =>
    1 - smooth(-n.x * sx, 0.2, 0.9) * 0.3 - smooth(-n.y, 0.4, 0.95) * 0.2;

  /**
   * One continuous loft per leg, from inside the body down to the paw,
   * skinned across the joints. The elbow / stifle / hock then bend smoothly
   * and the coat shades as one limb rather than a stack of tubes with hard
   * tonal steps at every joint. Built in the leg root's bind frame.
   */
  const buildLeg = (
    leg: Leg3,
    sx: number,
    offsets: [THREE.Vector3, THREE.Vector3, THREE.Vector3],
    radii: [hw: number, hh: number][],
    bellies: [number, number, number],
    foot: THREE.BufferGeometry,
    footNudge: THREE.Vector3
  ) => {
    const pts = [new THREE.Vector3()];
    for (const o of offsets) pts.push(pts[pts.length - 1].clone().add(o));
    const key = (p: THREE.Vector3, r: [number, number], extra = 0): LoftKey => ({
      x: p.x,
      y: p.y,
      z: p.z,
      hw: r[0] + extra * 0.6,
      hh: r[1] + extra,
    });
    const lerp = THREE.MathUtils.lerp;
    const keys: LoftKey[] = [];
    // Rounded top, buried in the shoulder / haunch
    const dir0 = pts[1].clone().sub(pts[0]).normalize();
    const rr0 = Math.max(radii[0][0], radii[0][1]);
    for (const [d, f] of [
      [0.95, 0.15],
      [0.75, 0.6],
      [0.4, 0.9],
    ]) {
      keys.push(key(pts[0].clone().addScaledVector(dir0, -d * rr0 * 0.8), [radii[0][0] * f, radii[0][1] * f]));
    }
    for (let j = 0; j < 3; j++) {
      keys.push(key(pts[j], radii[j]));
      const m = pts[j].clone().lerp(pts[j + 1], 0.45);
      keys.push(
        key(m, [lerp(radii[j][0], radii[j + 1][0], 0.45), lerp(radii[j][1], radii[j + 1][1], 0.45)], bellies[j])
      );
    }
    keys.push(key(pts[3], radii[3]));
    // Bottom end tucks into the paw
    const dir3 = pts[3].clone().sub(pts[2]).normalize();
    const rr3 = Math.max(radii[3][0], radii[3][1]);
    for (const [d, f] of [
      [0.4, 0.85],
      [0.75, 0.5],
    ]) {
      keys.push(key(pts[3].clone().addScaledVector(dir3, d * rr3), [radii[3][0] * f, radii[3][1] * f]));
    }
    // Key indices of the two inner joints: 3 cap keys, root, mid, J1, mid, J2, ...
    const J1 = 5;
    const J2 = 7;
    const l = loft(keys, 3, 10);
    trackGeo(l.geo);
    coatB.add(
      l.geo,
      mat(leg.pivot),
      (_p, i) => {
        const a = l.along[i];
        const wMid = smooth(a, J1 - 0.7, J1 + 0.7);
        const wAnk = smooth(a, J2 - 0.75, J2 + 0.75);
        return [
          [B(leg.pivot), 1 - wMid],
          [B(leg.mid), wMid - wAnk],
          [B(leg.ankle), wAnk],
        ];
      },
      limbShade(sx)
    );
    const pm = mat(leg.pivot).multiply(new THREE.Matrix4().makeTranslation(pts[3].clone().add(footNudge)));
    coatB.add(foot, pm, () => [[B(leg.ankle), 1]], (_p, n) => 0.8 - smooth(-n.y, 0.3, 0.9) * 0.3);
  };

  for (const [leg, sx] of [
    [legFL, 1],
    [legFR, -1],
  ] as const) {
    // Humerus buried in the chest wall; slim forearm; short sloped pastern
    buildLeg(
      leg,
      sx,
      [FORE_ELBOW, FORE_WRIST, FORE_PAW],
      [
        [0.02, 0.028],
        [0.016, 0.019],
        [0.0122, 0.0132],
        [0.0132, 0.0128],
      ],
      [0.001, 0.0012, 0],
      foreFoot,
      new THREE.Vector3(0, -0.001, 0.008)
    );
  }
  for (const [leg, sx] of [
    [legBL, 1],
    [legBR, -1],
  ] as const) {
    // Broad flat thigh merging into the haunch; gaskin to a bony hock; long metatarsus
    buildLeg(
      leg,
      sx,
      [HIND_KNEE, HIND_HOCK, HIND_PAW],
      [
        [0.03, 0.046],
        [0.02, 0.025],
        [0.0115, 0.0135],
        [0.0125, 0.0125],
      ],
      [0.006, 0.002, 0],
      hindFoot,
      new THREE.Vector3(0, -0.001, 0.01)
    );
  }

  // ---- Tail: one continuous tube, blended across six joints ----
  {
    const len = 5 * TAIL_STEP + 0.056;
    const keys: LoftKey[] = [
      { z: 0.03, y: -0.004, hw: 0.012, hh: 0.012 },
      { z: 0.012, y: 0, hw: 0.021, hh: 0.022 },
      { z: -0.03, y: 0, hw: 0.019, hh: 0.02 },
      { z: -0.1, y: 0, hw: 0.0165, hh: 0.017 },
      { z: -0.18, y: 0, hw: 0.015, hh: 0.0155 },
      { z: -0.26, y: 0, hw: 0.014, hh: 0.0145 },
      { z: -len + 0.012, y: 0, hw: 0.0125, hh: 0.013 },
      { z: -len - 0.002, y: 0, hw: 0.008, hh: 0.0085 },
      { z: -len - 0.008, y: 0, hw: 0.0015, hh: 0.0015 },
    ];
    const t = loft(keys, 3, 10);
    trackGeo(t.geo);
    coatB.add(
      t.geo,
      mat(tailRoot),
      (p) => {
        const f = THREE.MathUtils.clamp(-p.z / TAIL_STEP, 0, 5);
        const i0 = Math.floor(f);
        const w = f - i0;
        const inf: Influence = [[B(tailJoints[i0]), 1 - w]];
        if (i0 < 5) inf.push([B(tailJoints[i0 + 1]), w]);
        // Root blends into the rump
        if (p.z > -0.02) {
          const r = smooth(p.z, -0.02, 0.03);
          inf[0][1] *= 1 - r;
          inf.push([B(pelvisGroup), r]);
        }
        return inf;
      },
      (_p, n) => 1 - smooth(-n.y, 0.2, 0.9) * 0.3
    );
  }

  // ========================================================
  // PASS 3 — FELINE DETAIL (eyes, nose, whiskers, furnishings)
  // ========================================================
  const headM = mat(headGroup);
  {
    const eyeGeo = trackGeo(new THREE.SphereGeometry(EYE_R, 16, 12));
    // Put the UV centre (iris) on +Z
    eyeGeo.rotateY(-Math.PI / 2);
    for (const sx of [-1, 1]) {
      const z = surfaceZ(sx * EYE_X, EYE_Y) - EYE_R * 0.55;
      const m = headM
        .clone()
        .multiply(new THREE.Matrix4().makeTranslation(sx * EYE_X, EYE_Y, z))
        // Eyes face forward with a slight outward splay
        .multiply(new THREE.Matrix4().makeRotationY(sx * 0.16))
        .multiply(new THREE.Matrix4().makeScale(1, 0.94, 0.82));
      eyeB.add(eyeGeo, m, () => [[B(headGroup), 1]]);
    }
  }
  {
    // Nose leather: a small rounded inverted triangle with nostrils
    const nz = surfaceZ(0, -0.006);
    const noseGeo = trackGeo(
      sculptSphere([0.0085, 0.0058, 0.005], 14, 10, [
        { c: [0.0042, -0.0008, 0.004], a: -0.0016, r: 0.0022 },
        { c: [-0.0042, -0.0008, 0.004], a: -0.0016, r: 0.0022 },
      ], [1, 1], (v) => {
        // Wide top, narrow bottom
        v.x *= 1 + (v.y / 0.0058) * 0.32;
      })
    );
    noseB.add(
      noseGeo,
      headM.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.0045, nz - 0.0022)),
      () => [[B(headGroup), 1]]
    );
  }
  {
    // Whiskers: 4 rows of 3 per pad, curving down and back; mixed black & white.
    // Plus superciliary (brow) and genal (cheek) whiskers.
    let seed = 913;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const addHair = (
      rootP: THREE.Vector3,
      dir: THREE.Vector3,
      len: number,
      droop: number,
      r0: number,
      lum: number,
      boneRef: THREE.Bone,
      m: THREE.Matrix4
    ) => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        pts.push(rootP.clone().addScaledVector(dir, len * t).add(new THREE.Vector3(0, -droop * len * t * t, 0)));
      }
      const g = taperTube(pts, r0, r0 * 0.25, 3);
      hairB.add(g, m, () => [[B(boneRef), 1]], () => lum);
      g.dispose();
    };
    for (const sx of [-1, 1]) {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3; col++) {
          const px = sx * (0.012 + col * 0.0052);
          const py = -0.0145 - row * 0.0048;
          const rootP = new THREE.Vector3(px, py, surfaceZ(px, py) - 0.0012);
          const dir = new THREE.Vector3(
            sx * (0.85 + rnd() * 0.1),
            0.1 - row * 0.12 + (rnd() - 0.5) * 0.08,
            0.32 - col * 0.18 + (rnd() - 0.5) * 0.1
          ).normalize();
          const len = 0.06 + (3 - row) * 0.007 + rnd() * 0.016;
          const white = rnd() > 0.45;
          addHair(rootP, dir, len, 0.16 + rnd() * 0.08, 0.00065, white ? 0.92 : 0.22, headGroup, headM);
        }
      }
      for (let k = 0; k < 2; k++) {
        const px = sx * (0.016 + k * 0.009);
        const py = 0.026 + k * 0.002;
        const rootP = new THREE.Vector3(px, py, surfaceZ(px, py) - 0.001);
        addHair(rootP, new THREE.Vector3(sx * 0.45, 0.8, 0.4).normalize(), 0.032 + k * 0.006, -0.12, 0.00045, 0.7, headGroup, headM);
      }
      for (let k = 0; k < 2; k++) {
        const rootP = new THREE.Vector3(sx * 0.054, -0.004 - k * 0.006, 0.012);
        addHair(rootP, new THREE.Vector3(sx * 0.8, 0.15, -0.5).normalize(), 0.03, 0.15, 0.00045, 0.65, headGroup, headM);
      }
    }
    // Ear furnishings: pale tufts sprouting from the inner pinna
    for (const [earBone, sx] of [
      [earL, 1],
      [earR, -1],
    ] as const) {
      const em = mat(earBone).multiply(new THREE.Matrix4().makeRotationY(sx * 0.32));
      for (let k = 0; k < 10; k++) {
        const ox = (rnd() - 0.5) * 0.03;
        const rootP = new THREE.Vector3(ox, 0.0 + rnd() * 0.012, 0.004);
        const dir = new THREE.Vector3(ox * 18 + (rnd() - 0.5) * 0.3, 0.9, 0.55).normalize();
        addHair(rootP, dir, 0.012 + rnd() * 0.008, 0.25, 0.0004, 0.36, earBone, em);
      }
    }
  }

  // ========================================================
  // ASSEMBLE SKINNED MESHES
  // ========================================================
  const skeleton = new THREE.Skeleton(bones);
  const identity = new THREE.Matrix4();
  const skinned = (
    b: SkinnedGeometryBuilder,
    m: THREE.Material,
    opts: { cast?: boolean; order?: number } = {}
  ): THREE.SkinnedMesh => {
    const g = trackGeo(b.build());
    const s = new THREE.SkinnedMesh(g, m);
    s.bind(skeleton, identity);
    s.frustumCulled = false;
    s.castShadow = !!opts.cast;
    s.receiveShadow = m === coatMat;
    if (opts.order !== undefined) s.renderOrder = opts.order;
    rig.add(s);
    return s;
  };
  const coatMesh = skinned(coatB, coatMat, { cast: true });
  coatMesh.name = 'CatCoat';
  skinned(innerB, innerEarMat);
  skinned(eyeB, eyeMat);
  skinned(noseB, noseMat);
  skinned(hairB, whiskerMat, { order: 4 });
  // X-ray ghost twin shares geometry and skeleton
  const ghost = new THREE.SkinnedMesh(coatMesh.geometry, ghostMat);
  ghost.bind(skeleton, identity);
  ghost.frustumCulled = false;
  ghost.renderOrder = 20;
  rig.add(ghost);

  // Squash-and-stretch spring state
  let squashY = 1;
  let squashXZ = 1;
  function triggerLandingSquash(): void {
    squashY = 0.76;
    squashXZ = 1.18;
  }

  const setLeg = (leg: Leg3, hip: number, mid: number, ankle: number, k: number) => {
    leg.pivot.rotation.x = THREE.MathUtils.lerp(leg.pivot.rotation.x, hip, k);
    leg.mid.rotation.x = THREE.MathUtils.lerp(leg.mid.rotation.x, mid, k);
    leg.ankle.rotation.x = THREE.MathUtils.lerp(leg.ankle.rotation.x, ankle, k);
  };

  // Heel, pad and toe-tip contact points of each paw in its ankle bone's
  // frame, for foot planting (a flexing paw touches down toe-first)
  const soleContacts = (paw: THREE.Vector3, fwd: number, len: number): THREE.Vector3[] => [
    new THREE.Vector3(paw.x, paw.y - 0.005, paw.z + fwd - len * 0.8),
    new THREE.Vector3(paw.x, paw.y - 0.0075, paw.z + fwd),
    new THREE.Vector3(paw.x, paw.y - 0.004, paw.z + fwd + len * 1.05),
  ];
  const pawSoles: [Leg3, THREE.Vector3[]][] = [
    [legFL, soleContacts(FORE_PAW, 0.008, 0.023)],
    [legFR, soleContacts(FORE_PAW, 0.008, 0.023)],
    [legBL, soleContacts(HIND_PAW, 0.01, 0.026)],
    [legBR, soleContacts(HIND_PAW, 0.01, 0.026)],
  ];
  const solePt = new THREE.Vector3();

  const HERO = 1.55;
  // Upper lid rests just over the top of the iris: an almond, calm eye
  const LID_OPEN = -0.62;
  let pupilDilation = 0.6;

  function update(state: CatState, wetness: number, time: number, dt: number): void {
    root.position.set(state.x, state.y, state.z);
    rig.rotation.y = state.facing;

    // Wet fur: velvety sheen when dry -> slick, clumped, glossy coat in rain
    coatMat.roughness = THREE.MathUtils.lerp(0.7, 0.2, wetness);
    coatMat.clearcoat = THREE.MathUtils.lerp(0.06, 0.85, wetness);
    coatMat.sheen = THREE.MathUtils.lerp(0.45, 0.12, wetness);
    coatMat.bumpScale = THREE.MathUtils.lerp(0.006, 0.014, wetness);
    rim.uRimStrength.value = state.hidden ? 0.34 : THREE.MathUtils.lerp(0.62, 0.95, wetness);
    rim.uRimColor.value.setHex(state.hidden ? 0x5f86c8 : 0x94b6ee);
    ghostMat.opacity = state.hidden ? 0.42 : 0.32;

    // Pupils: wide in the dark or when alarmed, narrow slits under lamplight
    const alarmed = state.stealthState === 'spotted' || state.stealthState === 'caution';
    const targetPupil = alarmed ? 0.95 : THREE.MathUtils.lerp(0.9, 0.12, state.exposure);
    pupilDilation = THREE.MathUtils.lerp(pupilDilation, targetPupil, 1 - Math.exp(-4 * dt));
    pupil.uPupil.value = pupilDilation;

    // Diegetic stealth ground ring cues
    if (state.stealthState === 'spotted') {
      stealthRing.visible = true;
      stealthRingMat.color.setHex(0xef6b4a);
      stealthRingMat.opacity = 0.7;
    } else if (state.stealthState === 'caution') {
      stealthRing.visible = true;
      stealthRingMat.color.setHex(0xf5b841);
      stealthRingMat.opacity = 0.6;
    } else if (state.stealthState === 'hidden') {
      stealthRing.visible = true;
      stealthRingMat.color.setHex(0x74b2e6);
      stealthRingMat.opacity = 0.5;
    } else {
      stealthRing.visible = false;
    }
    stealthRing.position.y = -state.y + 0.04;

    const k = 1 - Math.exp(-12 * dt);
    const poseK = state.pose === 'jump' ? 1 - Math.exp(-26 * dt) : k;
    const sk = 1 - Math.exp(-8.5 * dt);
    squashY = THREE.MathUtils.lerp(squashY, 1, sk);
    squashXZ = THREE.MathUtils.lerp(squashXZ, 1, sk);

    let targetBodyY = 0.22;
    let bodyPitch = 0;
    let chestPitch = 0;
    let pelvisPitch = 0;
    let headPitch = 0;
    let headYaw = 0;
    let tailLift = 0.52;
    let tailSwish = Math.sin(time * 2.0) * 0.18;
    let tailCurlYaw = 0;
    let sx = HERO;
    let sy = HERO;
    let sz = HERO;

    // Subtle breathing ribcage
    const breath = Math.sin(time * 2.4) * 0.022;
    ribBone.scale.set(1 + breath * 0.7, 1 + breath, 1);

    if (state.pose === 'rest') {
      // Curled-up loaf with tail wrapped snugly around flank
      targetBodyY = 0.105;
      chestPitch = 0.12;
      pelvisPitch = -0.14;
      headPitch = 0.48;
      headYaw = 0.68;
      tailLift = -0.22;
      tailSwish = 0;
      tailCurlYaw = 0.58;
      // Sphinx loaf: forearms folded forward along the ground, hind legs
      // tucked under the haunch with the hocks down
      setLeg(legFL, 0.5, -2.0, 0.25, k);
      setLeg(legFR, 0.42, -1.95, 0.3, k);
      setLeg(legBL, -0.35, 1.55, -2.3, k);
      setLeg(legBR, -0.35, 1.55, -2.3, k);
      sx = (1.18 + breath) * HERO;
      sy = (0.82 + breath) * HERO;
      sz = 0.82 * HERO;
    } else if (state.pose === 'jump') {
      const t = state.jump.active
        ? THREE.MathUtils.clamp(state.jump.elapsed / Math.max(0.01, state.jump.duration), 0, 1)
        : 0.5;
      const dy = state.jump.to.y - state.jump.from.y;
      const climbMix = THREE.MathUtils.clamp((dy - 0.1) / 0.6, 0, 1);
      const dropMix = THREE.MathUtils.clamp((-dy - 0.1) / 0.6, 0, 1);
      const lerp = THREE.MathUtils.lerp;

      tailSwish = 0;

      if (t < 0.15) {
        // Beat 1: Coil & anticipation — load haunches, dip chest, lock eyes on target
        const c = t / 0.15;
        targetBodyY = lerp(0.2, 0.145, c);
        bodyPitch = lerp(0.04, 0.12, c);
        chestPitch = lerp(0.1, 0.26, c);
        pelvisPitch = lerp(-0.08, -0.22, c);
        headPitch = lerp(-0.1, -0.3 - climbMix * 0.18, c);
        setLeg(legFL, 0.62, -1.15, 0.55, poseK);
        setLeg(legFR, 0.56, -1.08, 0.5, poseK);
        setLeg(legBL, -0.62, 1.32, -0.72, poseK);
        setLeg(legBR, -0.58, 1.28, -0.68, poseK);
        scapulaL.position.y = SCAP_Y;
        scapulaR.position.y = SCAP_Y;
        tailLift = -0.22;
        sx = 1.12 * HERO;
        sy = 0.8 * HERO;
        sz = 0.9 * HERO;
      } else if (t < 0.48) {
        // Beat 2: Explosive push-off & upward reach
        const p = (t - 0.15) / 0.33;
        const kick = Math.sin(p * Math.PI * 0.5);
        targetBodyY = lerp(0.16, 0.255, kick);
        bodyPitch = lerp(0.08, -0.46 - climbMix * 0.24 + dropMix * 0.24, kick);
        chestPitch = lerp(0.18, -0.16, kick);
        pelvisPitch = lerp(-0.14, 0.14, kick);
        headPitch = lerp(-0.25, 0.24 + climbMix * 0.12, kick);
        setLeg(
          legFL,
          lerp(0.3, -1.14, kick),
          lerp(-0.9, 0.14, kick),
          lerp(0.4, 0.1, kick),
          poseK
        );
        setLeg(
          legFR,
          lerp(0.3, -0.96, kick),
          lerp(-0.85, 0.24, kick),
          lerp(0.4, 0.16, kick),
          poseK
        );
        setLeg(
          legBL,
          lerp(-0.4, 1.05, kick),
          lerp(1.0, -0.34, kick),
          lerp(-0.5, 0.4, kick),
          poseK
        );
        setLeg(
          legBR,
          lerp(-0.4, 0.96, kick),
          lerp(1.0, -0.28, kick),
          lerp(-0.5, 0.36, kick),
          poseK
        );
        scapulaL.position.y = SCAP_Y + 0.014 * kick;
        scapulaR.position.y = SCAP_Y + 0.01 * kick;
        tailLift = lerp(-0.2, -0.06, kick);
        sx = lerp(1.06, 0.88, kick) * HERO;
        sy = lerp(0.86, 1.06, kick) * HERO;
        sz = lerp(0.94, 1.16, kick) * HERO;
      } else if (t < 0.8) {
        // Beat 3: Apex arch OR climb-up mantle scramble onto car / obstacle
        const m = (t - 0.48) / 0.32;
        const arch = Math.sin(m * Math.PI);
        targetBodyY = 0.245;
        if (climbMix > 0.15) {
          // Forepaws catch the rim and pull chest up while hind legs scramble up
          const scramble = Math.sin(m * Math.PI * 1.5);
          bodyPitch = lerp(-0.62 * climbMix - 0.28 * (1 - climbMix), 0.06, m);
          chestPitch = lerp(-0.14, 0.22 * climbMix, m);
          pelvisPitch = lerp(0.16, 0.32 * climbMix, m);
          headPitch = lerp(0.24, 0.04, m);
          setLeg(
            legFL,
            lerp(-1.08, 0.36, m) - scramble * 0.14 * climbMix,
            lerp(0.16, -0.82, m),
            lerp(0.12, 0.42, m),
            poseK
          );
          setLeg(
            legFR,
            lerp(-0.92, 0.08, m) + scramble * 0.16 * climbMix,
            lerp(0.24, -0.62, m),
            lerp(0.16, 0.32, m),
            poseK
          );
          setLeg(
            legBL,
            lerp(0.95, -0.78, m),
            lerp(-0.28, 1.38, m),
            lerp(0.35, -0.62, m),
            poseK
          );
          setLeg(
            legBR,
            lerp(0.9, -0.56, m),
            lerp(-0.24, 1.2, m),
            lerp(0.32, -0.48, m),
            poseK
          );
          tailLift = lerp(-0.04, 0.44, m);
        } else {
          // Open air leap: fluid spine arch and landing reach
          bodyPitch = lerp(-0.28 + dropMix * 0.18, 0.28 + dropMix * 0.18, m);
          chestPitch = -arch * 0.22;
          pelvisPitch = arch * 0.22;
          headPitch = lerp(0.14, -0.14, m);
          setLeg(legFL, lerp(-1.0, -0.62, m), lerp(0.26, 0.04, m), 0.16, poseK);
          setLeg(legFR, lerp(-0.9, -0.54, m), lerp(0.3, 0.08, m), 0.18, poseK);
          setLeg(legBL, lerp(0.95, 0.16, m), lerp(-0.32, 0.32, m), lerp(0.36, -0.08, m), poseK);
          setLeg(legBR, lerp(0.88, 0.22, m), lerp(-0.28, 0.26, m), lerp(0.32, -0.04, m), poseK);
          tailLift = lerp(-0.04, 0.24, m);
        }
        scapulaL.position.y = SCAP_Y + 0.01 * (1 - m);
        scapulaR.position.y = SCAP_Y + 0.01 * (1 - m);
        sx = lerp(0.89, 0.96, m) * HERO;
        sy = lerp(1.05, 1.0, m) * HERO;
        sz = lerp(1.14, 1.04, m) * HERO;
      } else {
        // Beat 4: Touchdown & shock absorption
        const l = (t - 0.8) / 0.2;
        targetBodyY = lerp(0.23, 0.185, l);
        bodyPitch = lerp(0.18 + dropMix * 0.14, 0.02, l);
        chestPitch = lerp(0.14, 0.06, l);
        pelvisPitch = lerp(0.16, -0.06, l);
        headPitch = lerp(-0.1, -0.02, l);
        setLeg(
          legFL,
          lerp(-0.42, 0.14, l),
          lerp(-0.25, -0.18, l),
          lerp(0.2, 0.06, l),
          poseK
        );
        setLeg(
          legFR,
          lerp(-0.36, 0.12, l),
          lerp(-0.22, -0.16, l),
          lerp(0.18, 0.06, l),
          poseK
        );
        setLeg(
          legBL,
          lerp(-0.42, 0.2, l),
          lerp(0.88, -0.34, l),
          lerp(-0.42, 0.18, l),
          poseK
        );
        setLeg(
          legBR,
          lerp(-0.36, 0.2, l),
          lerp(0.82, -0.34, l),
          lerp(-0.38, 0.18, l),
          poseK
        );
        scapulaL.position.y = SCAP_Y;
        scapulaR.position.y = SCAP_Y;
        tailLift = lerp(0.32, 0.42, l);
        sx = lerp(0.98, 1.08, l) * HERO;
        sy = lerp(0.98, 0.88, l) * HERO;
        sz = lerp(1.02, 0.96, l) * HERO;
      }
    } else if (state.pose === 'sneak') {
      // Low predatory prowl: belly near ground, undulating scapulae, level tail
      targetBodyY = 0.148;
      const gait = state.distanceWalked * 7.2;
      const moving = Math.hypot(state.vx, state.vz) > 0.08;
      const s = moving ? Math.sin(gait) : 0;
      const c = moving ? Math.cos(gait) : 0;
      chestPitch = 0.08;
      pelvisPitch = -0.06;
      // Deep crouch: elbows high and back, forearms reaching, hocks low.
      // Diagonal pairs; each foot lifts on its forward (recovery) swing.
      const liftA = Math.max(0, -c);
      const liftB = Math.max(0, c);
      setLeg(legFL, 0.95 + s * 0.28, -1.45 - liftA * 0.3, 0.75 + liftA * 0.3, k);
      setLeg(legBR, -0.45 + s * 0.28, 0.8 + liftA * 0.35, -0.3 - liftA * 0.1, k);
      setLeg(legFR, 0.95 - s * 0.28, -1.45 - liftB * 0.3, 0.75 + liftB * 0.3, k);
      setLeg(legBL, -0.45 - s * 0.28, 0.8 + liftB * 0.35, -0.3 - liftB * 0.1, k);
      scapulaL.position.y = SCAP_Y + Math.max(0, s) * 0.012;
      scapulaR.position.y = SCAP_Y + Math.max(0, -s) * 0.012;
      headPitch = 0.2;
      tailLift = -0.04;
      tailSwish = Math.sin(time * 3.4) * 0.12;
      sx = squashXZ * HERO;
      sy = squashY * HERO;
      sz = squashXZ * 1.05 * HERO;
    } else if (state.pose === 'walk') {
      // Graceful diagonal-pair feline trot with hock & scapula articulation
      const gait = state.distanceWalked * 7.6;
      const s = Math.sin(gait);
      const c = Math.cos(gait);
      targetBodyY = 0.22;
      chestPitch = Math.sin(gait * 2) * 0.03;
      pelvisPitch = -Math.sin(gait * 2) * 0.03;
      // Each foot lifts while it swings forward (s falling for FL/BR), not
      // while it pushes back; the wrist flicks and the hock folds on the lift
      const liftA = Math.max(0, -c);
      const liftB = Math.max(0, c);
      setLeg(legFL, s * 0.5, liftA * 0.75, liftA * 0.4, k);
      setLeg(legBR, 0.22 + s * 0.42, -0.42 + liftA * 0.55, 0.22 - liftA * 0.1, k);
      setLeg(legFR, -s * 0.5, liftB * 0.75, liftB * 0.4, k);
      setLeg(legBL, 0.22 - s * 0.42, -0.42 + liftB * 0.55, 0.22 - liftB * 0.1, k);
      scapulaL.position.y = SCAP_Y + Math.max(0, s) * 0.008;
      scapulaR.position.y = SCAP_Y + Math.max(0, -s) * 0.008;
      headPitch = 0.04 + Math.sin(gait * 2) * 0.03;
      tailLift = 0.25;
      tailSwish = Math.sin(gait * 0.5) * 0.24;
      sx = squashXZ * HERO;
      sy = squashY * HERO;
      sz = squashXZ * HERO;
    } else {
      // Alert idle stance with natural digitigrade hind-leg angle
      targetBodyY = 0.22 + Math.sin(time * 2.4) * 0.004;
      setLeg(legFL, 0.02, 0.04, -0.02, k);
      setLeg(legFR, 0.02, 0.04, -0.02, k);
      setLeg(legBL, 0.22, -0.42, 0.22, k);
      setLeg(legBR, 0.22, -0.42, 0.22, k);
      scapulaL.position.y = SCAP_Y;
      scapulaR.position.y = SCAP_Y;
      headYaw = Math.sin(time * 0.8) * 0.24;
      headPitch = -0.04;
      tailLift = 0.36;
      sx = squashXZ * HERO;
      sy = squashY * HERO;
      sz = squashXZ * HERO;
    }

    if (state.sniffing && state.pose !== 'rest') {
      headPitch = 0.36;
      headYaw += Math.sin(time * 7.5) * 0.2;
    }

    // Independent ear articulation: pricked forward when sniffing, flattened back when spotted/caution, idle twitch
    const earFlatten = alarmed ? 0.48 : state.pose === 'sneak' ? 0.18 : 0;
    const earForward = state.sniffing ? -0.18 : 0;
    const twitchL = Math.pow(Math.max(0, Math.sin(time * 1.37)), 24) * 0.22;
    const twitchR = Math.pow(Math.max(0, Math.sin(time * 1.13 + 2.1)), 28) * 0.2;

    earL.rotation.x = THREE.MathUtils.lerp(earL.rotation.x, -0.06 + earForward - earFlatten * 0.6, k);
    earL.rotation.z = THREE.MathUtils.lerp(earL.rotation.z, -0.24 - earFlatten - twitchL, k);
    earR.rotation.x = THREE.MathUtils.lerp(earR.rotation.x, -0.06 + earForward - earFlatten * 0.6, k);
    earR.rotation.z = THREE.MathUtils.lerp(earR.rotation.z, 0.24 + earFlatten + twitchR, k);

    // Natural blinking eyelids (closed when resting, periodic soft blink otherwise)
    const blinkCycle = time % 4.3;
    const blinkAmount =
      state.pose === 'rest'
        ? 0.92
        : blinkCycle > 4.14
        ? Math.sin(((blinkCycle - 4.14) / 0.16) * Math.PI)
        : 0;
    const lidPitch = THREE.MathUtils.lerp(LID_OPEN, 0.25, blinkAmount);
    eyelids[0].rotation.x = lidPitch;
    eyelids[1].rotation.x = lidPitch;

    rig.scale.set(sx, sy, sz);
    bodyGroup.position.y = THREE.MathUtils.lerp(bodyGroup.position.y, targetBodyY, poseK);
    bodyGroup.rotation.x = THREE.MathUtils.lerp(bodyGroup.rotation.x, bodyPitch, poseK);
    chestGroup.rotation.x = THREE.MathUtils.lerp(chestGroup.rotation.x, chestPitch, poseK);
    pelvisGroup.rotation.x = THREE.MathUtils.lerp(pelvisGroup.rotation.x, pelvisPitch, poseK);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, headPitch, poseK);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, headYaw, poseK);

    // Foot planting: shift the body so the lowest paw sole sits on the
    // ground. Standing poses are pinned both ways (no sinking, no floating);
    // the resting loaf is only pushed up out of the ground. Skipped mid-air.
    if (state.pose !== 'jump') {
      root.updateMatrixWorld(true);
      let minSole = Infinity;
      for (let li = 0; li < pawSoles.length; li++) {
        const ankleWorld = pawSoles[li][0].ankle.matrixWorld;
        const contacts = pawSoles[li][1];
        for (let ci = 0; ci < contacts.length; ci++) {
          solePt.copy(contacts[ci]).applyMatrix4(ankleWorld);
          if (solePt.y < minSole) minSole = solePt.y;
        }
      }
      const gap = minSole - state.y;
      if (state.pose !== 'rest' || gap < 0) {
        bodyGroup.position.y -= THREE.MathUtils.clamp(gap / rig.scale.y, -0.08, 0.08);
      }
    }

    // Tail: 6-joint travelling S-wave + mood curl
    tailRoot.rotation.x = THREE.MathUtils.lerp(tailRoot.rotation.x, tailLift, poseK);
    for (let i = 0; i < tailJoints.length; i++) {
      const j = tailJoints[i];
      const wave = Math.sin(time * 2.6 - i * 0.65) * tailSwish;
      const targetX = i === 0 ? 0 : tailLift > 0.1 ? 0.04 + i * 0.028 : 0.025;
      j.rotation.x = THREE.MathUtils.lerp(j.rotation.x, targetX, poseK);
      j.rotation.y = THREE.MathUtils.lerp(
        j.rotation.y,
        wave + tailCurlYaw * (i > 0 ? 0.95 : 0.35),
        poseK
      );
    }

    // Contact shadow follows the ground, shrinks during jumps
    const shadowScale =
      Math.max(0.5, 1 - state.y * 0.28) * (state.pose === 'rest' ? 1.08 : 1);
    shadowMesh.scale.set(shadowScale, shadowScale, 1);
    shadowMesh.rotation.z = state.facing;
    shadowMesh.position.y = -state.y + 0.036;
  }

  return {
    root,
    update,
    triggerLandingSquash,
    dispose: () => {
      charTex.dispose();
      skeleton.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
