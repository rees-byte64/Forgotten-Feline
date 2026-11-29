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

/**
 * Adds a view-space Fresnel moonlight rim term to a MeshPhysicalMaterial.
 * With the orthographic iso camera the view vector is constant (0, 0, 1) in
 * view space, so `1 - normal.z` is an exact, cheap rim factor.
 */
function addRimLight(mat: THREE.MeshPhysicalMaterial, color: number, strength: number) {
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
        totalEmissiveRadiance += uRimColor * pow(max(0.0001, rimF), 2.5) * uRimStrength;`
      );
  };
  mat.customProgramCacheKey = () => 'cat-fur-rim-v2';
  return uniforms;
}

/** Helper to create a smooth organic LatheGeometry from [radius, y] profile pairs. */
function makeLathe(
  profile: [number, number][],
  segments = 14
): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

/**
 * Builds a highly detailed, anatomically sculpted black stray cat pivoted at bottom-centre:
 * - Articulated 3-segment spine (chest with scapulae, tucked waist, muscular haunches)
 * - Sculpted feline head (cheekbones, nasal bridge, split whisker pads, chin, triangular nose,
 *   independently pivoting curved ears with tufts, textured golden-amber iris eyes with
 *   blinking eyelids, and fine translucent whiskers)
 * - Digitigrade 3-joint legs (shoulder/hip -> elbow/stifle -> wrist/hock -> 4-toed sculpted paw)
 * - Smooth 6-segment tapered furred tail with mood-driven S-wave & curl
 * - Procedural fur PBR maps with velvety dry sheen & glossy wet-coat clearcoat response
 * - Stencil-masked x-ray silhouette visible only behind occluders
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

  // Procedural fur PBR coat: velvety midnight-black sheen when dry, glossy clearcoat when wet
  const coatMat = stencilWrite(
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: charTex.furAlbedo,
        bumpMap: charTex.furBump,
        bumpScale: 0.008,
        roughnessMap: charTex.furRoughness,
        roughness: 0.68,
        metalness: 0.04,
        sheen: 0.65,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color(0x3a4a6e),
        clearcoat: 0.08,
        clearcoatRoughness: 0.25,
      })
    )
  );
  const rim = addRimLight(coatMat, 0x8fb0e8, 0.58);

  const innerEarMat = stencilWrite(
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x453139,
        roughness: 0.78,
        side: THREE.DoubleSide,
      })
    )
  );

  // Textured golden-amber iris with subtle HDR emissive glow
  const eyeMat = stencilWrite(
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: charTex.irisMap,
        emissive: 0xffbf2a,
        emissiveMap: charTex.irisMap,
        emissiveIntensity: 1.55,
        roughness: 0.1,
        metalness: 0.05,
      })
    )
  );

  const noseMat = stencilWrite(
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x32252b,
        roughness: 0.28,
        metalness: 0.05,
      })
    )
  );

  const whiskerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd8e0ef,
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
  const shadowMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.64, 0.98)), shadowMat);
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

  const rig = new THREE.Group();
  root.add(rig);

  const coatMeshes: THREE.Mesh[] = [];
  function coat(
    geo: THREE.BufferGeometry,
    parent: THREE.Object3D,
    mat: THREE.Material = coatMat
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    if (mat === coatMat) coatMeshes.push(m);
    return m;
  }

  // ========================================================
  // 1. ARTICULATED 3-SEGMENT SPINE (waist -> chest + pelvis)
  // ========================================================
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.22, 0);
  rig.add(bodyGroup);

  // Mid-spine / slender tucked waist
  const waistGeo = trackGeo(
    makeLathe(
      [
        [0.055, -0.10],
        [0.078, -0.05],
        [0.072, 0.0],
        [0.079, 0.06],
        [0.064, 0.11],
      ],
      14
    )
  );
  waistGeo.rotateX(Math.PI / 2);
  const waistMesh = coat(waistGeo, bodyGroup);
  waistMesh.scale.set(0.92, 1.05, 1.0);

  // Front torso / deep ribcage + scapulae + chest ruff
  const chestGroup = new THREE.Group();
  chestGroup.position.set(0, 0.005, 0.09);
  bodyGroup.add(chestGroup);

  const chestGeo = trackGeo(
    makeLathe(
      [
        [0.058, -0.04],
        [0.088, 0.02],
        [0.094, 0.08],
        [0.082, 0.13],
        [0.048, 0.165],
        [0.004, 0.178],
      ],
      16
    )
  );
  chestGeo.rotateX(Math.PI / 2);
  const chestMesh = coat(chestGeo, chestGroup);
  chestMesh.scale.set(0.92, 1.08, 1.0);

  // Subtle chest fur ruff beneath throat
  const ruffGeo = trackGeo(new THREE.SphereGeometry(0.056, 10, 8));
  const ruff = coat(ruffGeo, chestGroup);
  ruff.position.set(0, -0.028, 0.125);
  ruff.scale.set(0.95, 0.9, 0.85);

  // Sculpted shoulder blades (scapulae) that articulate subtly with forelegs
  const scapulaGeo = trackGeo(new THREE.SphereGeometry(0.046, 10, 8));
  const scapulaL = coat(scapulaGeo, chestGroup);
  scapulaL.position.set(0.044, 0.042, 0.075);
  scapulaL.scale.set(0.62, 1.15, 1.05);
  const scapulaR = coat(scapulaGeo, chestGroup);
  scapulaR.position.set(-0.044, 0.042, 0.075);
  scapulaR.scale.set(0.62, 1.15, 1.05);

  // Graceful arched neck
  const neckGeo = trackGeo(
    makeLathe(
      [
        [0.058, -0.02],
        [0.052, 0.04],
        [0.047, 0.10],
        [0.042, 0.14],
      ],
      12
    )
  );
  const neck = coat(neckGeo, chestGroup);
  neck.position.set(0, 0.025, 0.135);
  neck.rotation.x = 0.62;

  // Rear torso / pelvis & muscular haunches
  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, 0.005, -0.09);
  bodyGroup.add(pelvisGroup);

  const pelvisGeo = trackGeo(
    makeLathe(
      [
        [0.004, -0.175],
        [0.055, -0.155],
        [0.088, -0.10],
        [0.095, -0.04],
        [0.082, 0.02],
        [0.058, 0.05],
      ],
      16
    )
  );
  pelvisGeo.rotateX(Math.PI / 2);
  const pelvisMesh = coat(pelvisGeo, pelvisGroup);
  pelvisMesh.scale.set(0.95, 1.06, 1.0);

  // Muscular upper haunch flanks
  const flankGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));
  for (const sx of [-1, 1]) {
    const flank = coat(flankGeo, pelvisGroup);
    flank.position.set(sx * 0.046, -0.014, -0.065);
    flank.scale.set(0.68, 1.05, 1.12);
  }

  // ========================================================
  // 2. DETAILED FELINE HEAD (ears, eyes + lids, whiskers)
  // ========================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.13, 0.215);
  chestGroup.add(headGroup);

  // Sculpted cranial dome + tapering brow
  const craniumGeo = trackGeo(
    makeLathe(
      [
        [0.006, -0.062],
        [0.048, -0.052],
        [0.068, -0.02],
        [0.071, 0.015],
        [0.060, 0.048],
        [0.036, 0.066],
        [0.004, 0.072],
      ],
      16
    )
  );
  const cranium = coat(craniumGeo, headGroup);
  cranium.scale.set(1.04, 0.94, 1.08);

  // Zygomatic cheek tufts
  const cheekGeo = trackGeo(new THREE.SphereGeometry(0.044, 10, 8));
  for (const sx of [-1, 1]) {
    const cheek = coat(cheekGeo, headGroup);
    cheek.position.set(sx * 0.042, -0.018, 0.022);
    cheek.scale.set(1.05, 0.85, 0.95);
  }

  // Nasal bridge
  const bridgeGeo = trackGeo(new THREE.CapsuleGeometry(0.022, 0.036, 6, 10));
  const bridge = coat(bridgeGeo, headGroup);
  bridge.position.set(0, -0.004, 0.062);
  bridge.rotation.x = Math.PI / 2 + 0.25;

  // Split feline whisker pads + chin
  const padGeo = trackGeo(new THREE.SphereGeometry(0.024, 10, 8));
  for (const sx of [-1, 1]) {
    const pad = coat(padGeo, headGroup);
    pad.position.set(sx * 0.018, -0.024, 0.074);
    pad.scale.set(1.05, 0.82, 1.0);
  }
  const chin = coat(trackGeo(new THREE.SphereGeometry(0.021, 8, 6)), headGroup);
  chin.position.set(0, -0.038, 0.066);
  chin.scale.set(1.05, 0.72, 0.92);

  // Sculpted triangular nose leather
  const noseGeo = trackGeo(new THREE.ConeGeometry(0.012, 0.013, 3));
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.rotateZ(Math.PI);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.012, 0.098);
  headGroup.add(nose);

  // Sculpted curved anatomical ears (outer pinna + inner ear + fine ear tuft)
  const earOuterGeo = trackGeo(
    makeLathe(
      [
        [0.036, 0.0],
        [0.032, 0.028],
        [0.024, 0.056],
        [0.013, 0.082],
        [0.003, 0.098],
      ],
      10
    )
  );
  const earInnerGeo = trackGeo(
    makeLathe(
      [
        [0.023, 0.008],
        [0.019, 0.034],
        [0.011, 0.062],
        [0.002, 0.078],
      ],
      8
    )
  );
  const earTuftGeo = trackGeo(new THREE.ConeGeometry(0.005, 0.022, 5));

  function makeEar(sx: number): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.044, 0.044, -0.006);
    headGroup.add(pivot);

    const outer = coat(earOuterGeo, pivot);
    outer.scale.set(0.95, 1.0, 0.62);
    outer.rotation.y = sx * 0.35;

    const inner = new THREE.Mesh(earInnerGeo, innerEarMat);
    inner.position.set(sx * 0.002, 0.002, 0.011);
    inner.scale.set(0.85, 0.95, 0.35);
    inner.rotation.y = sx * 0.35;
    pivot.add(inner);

    const tuft = coat(earTuftGeo, pivot);
    tuft.position.set(0, 0.102, 0);
    return pivot;
  }
  const earL = makeEar(1);
  const earR = makeEar(-1);

  // Expressive golden-amber eyes with textured iris + animated blinking eyelids
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.0175, 14, 10));
  const eyelidGeo = trackGeo(
    new THREE.SphereGeometry(0.0195, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)
  );
  const eyelids: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx * 0.032, 0.007, 0.059);
    // Orient sphere UV equator directly forward (+Z) so iris texture faces forward
    eye.rotation.set(0, -Math.PI / 2, 0);
    eye.scale.set(0.75, 0.92, 1.12);
    headGroup.add(eye);

    const lid = coat(eyelidGeo, headGroup);
    lid.position.set(sx * 0.032, 0.008, 0.059);
    lid.scale.set(1.12, 0.95, 0.85);
    lid.rotation.x = -1.05; // open position
    eyelids.push(lid);
  }

  // Fine translucent whiskers (3 per cheek + 1 brow vibrissa each side)
  const whiskerGeo = trackGeo(new THREE.CylinderGeometry(0.0005, 0.0014, 0.078, 4));
  whiskerGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (let w = 0; w < 3; w++) {
      const wh = new THREE.Mesh(whiskerGeo, whiskerMat);
      wh.position.set(sx * 0.056, -0.020 - w * 0.006, 0.075 - w * 0.003);
      wh.rotation.y = -sx * (0.28 + w * 0.12);
      wh.rotation.z = -sx * (0.06 + w * 0.12);
      headGroup.add(wh);
    }
    const browWh = new THREE.Mesh(whiskerGeo, whiskerMat);
    browWh.scale.set(0.65, 0.8, 0.8);
    browWh.position.set(sx * 0.038, 0.030, 0.056);
    browWh.rotation.y = -sx * 0.45;
    browWh.rotation.z = sx * 0.35;
    headGroup.add(browWh);
  }

  // ========================================================
  // 3. DIGITIGRADE 3-JOINT LEGS + 4-TOED SCULPTED PAWS
  // ========================================================
  const upperForeGeo = trackGeo(
    makeLathe(
      [
        [0.020, -0.095],
        [0.024, -0.045],
        [0.030, 0.0],
      ],
      10
    )
  );
  const lowerForeGeo = trackGeo(
    makeLathe(
      [
        [0.015, -0.09],
        [0.018, -0.04],
        [0.021, 0.0],
      ],
      10
    )
  );
  const upperHindGeo = trackGeo(
    makeLathe(
      [
        [0.024, -0.095],
        [0.034, -0.04],
        [0.040, 0.0],
      ],
      10
    )
  );
  const midHindGeo = trackGeo(
    makeLathe(
      [
        [0.017, -0.08],
        [0.022, -0.035],
        [0.025, 0.0],
      ],
      10
    )
  );
  const metaHindGeo = trackGeo(
    makeLathe(
      [
        [0.014, -0.055],
        [0.016, -0.025],
        [0.018, 0.0],
      ],
      8
    )
  );
  const pawPadGeo = trackGeo(new THREE.SphereGeometry(0.021, 8, 6));
  const toeGeo = trackGeo(new THREE.SphereGeometry(0.0085, 6, 5));

  function buildPaw(parent: THREE.Object3D, y: number): THREE.Group {
    const pawGroup = new THREE.Group();
    pawGroup.position.set(0, y, 0.012);
    parent.add(pawGroup);

    const pad = coat(pawPadGeo, pawGroup);
    pad.scale.set(1.0, 0.58, 1.15);

    // 4 sculpted feline toes
    const toeOffsets: [number, number][] = [
      [-0.013, 0.014],
      [-0.0045, 0.020],
      [0.0045, 0.020],
      [0.013, 0.014],
    ];
    for (const [tx, tz] of toeOffsets) {
      const toe = coat(toeGeo, pawGroup);
      toe.position.set(tx, -0.002, tz);
      toe.scale.set(0.85, 0.72, 1.25);
    }
    return pawGroup;
  }

  interface Leg3 {
    pivot: THREE.Group;
    mid: THREE.Group;
    ankle: THREE.Group;
  }

  function makeForeLeg(x: number): Leg3 {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.02, 0.08);
    chestGroup.add(pivot);
    coat(upperForeGeo, pivot);

    const mid = new THREE.Group();
    mid.position.set(0, -0.095, 0);
    pivot.add(mid);
    coat(lowerForeGeo, mid);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.09, 0);
    mid.add(ankle);
    buildPaw(ankle, -0.008);
    return { pivot, mid, ankle };
  }

  function makeHindLeg(x: number): Leg3 {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.015, -0.065);
    pelvisGroup.add(pivot);
    coat(upperHindGeo, pivot);

    // Stifle (knee) bends forward; tibia angles back to feline hock
    const mid = new THREE.Group();
    mid.position.set(0, -0.09, 0.01);
    pivot.add(mid);
    coat(midHindGeo, mid);

    // Hock (ankle) drops down to sculpted hind paw
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.075, -0.015);
    mid.add(ankle);
    coat(metaHindGeo, ankle);
    buildPaw(ankle, -0.055);
    return { pivot, mid, ankle };
  }

  const legFL = makeForeLeg(0.048);
  const legFR = makeForeLeg(-0.048);
  const legBL = makeHindLeg(0.052);
  const legBR = makeHindLeg(-0.052);

  // ========================================================
  // 4. SMOOTH 6-SEGMENT TAPERED FURRED TAIL
  // ========================================================
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.036, -0.15);
  pelvisGroup.add(tailRoot);
  const tailJoints: THREE.Group[] = [];
  {
    let parent: THREE.Object3D = tailRoot;
    const segLen = 0.058;
    for (let i = 0; i < 6; i++) {
      const joint = new THREE.Group();
      if (i > 0) joint.position.set(0, 0, -segLen * 0.92);
      parent.add(joint);

      const r0 = 0.022 - i * 0.0022;
      const r1 = i === 5 ? 0.005 : 0.020 - i * 0.0022;
      const segGeo = trackGeo(
        makeLathe(
          [
            [r1, -segLen],
            [r1 * 1.08, -segLen * 0.5],
            [r0, 0.006],
          ],
          10
        )
      );
      segGeo.rotateX(Math.PI / 2);
      coat(segGeo, joint);

      tailJoints.push(joint);
      parent = joint;
    }
  }

  // X-ray ghost twins for every coat mesh (inherit transforms as children)
  for (const m of coatMeshes) {
    const ghost = new THREE.Mesh(m.geometry, ghostMat);
    ghost.renderOrder = 20;
    ghost.castShadow = false;
    m.add(ghost);
  }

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

  const HERO = 1.55;

  function update(state: CatState, wetness: number, time: number, dt: number): void {
    root.position.set(state.x, state.y, state.z);
    rig.rotation.y = state.facing;

    // Wet fur response: velvety matte sheen when dry -> slick glossy clearcoat in rain
    coatMat.roughness = THREE.MathUtils.lerp(0.68, 0.18, wetness);
    coatMat.clearcoat = THREE.MathUtils.lerp(0.08, 0.85, wetness);
    coatMat.sheen = THREE.MathUtils.lerp(0.65, 0.15, wetness);
    rim.uRimStrength.value = state.hidden ? 0.32 : THREE.MathUtils.lerp(0.58, 0.92, wetness);
    rim.uRimColor.value.setHex(state.hidden ? 0x5f86c8 : 0x94b6ee);
    ghostMat.opacity = state.hidden ? 0.42 : 0.32;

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
    squashY = THREE.MathUtils.lerp(squashY, 1, k);
    squashXZ = THREE.MathUtils.lerp(squashXZ, 1, k);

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
    chestMesh.scale.set(0.92 + breath * 0.6, 1.08 + breath, 1.0);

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
      setLeg(legFL, 1.35, -1.25, 0.2, k);
      setLeg(legFR, 1.35, -1.25, 0.2, k);
      setLeg(legBL, -1.15, 1.55, -0.5, k);
      setLeg(legBR, -1.15, 1.55, -0.5, k);
      sx = (1.18 + breath) * HERO;
      sy = (0.82 + breath) * HERO;
      sz = (0.82) * HERO;
    } else if (state.pose === 'jump') {
      targetBodyY = 0.245;
      const t = state.jump.active
        ? state.jump.elapsed / Math.max(0.01, state.jump.duration)
        : 0.5;
      bodyPitch = THREE.MathUtils.lerp(-0.46, 0.36, t);
      // Mid-air feline spine arch
      const arch = Math.sin(t * Math.PI) * 0.24;
      chestPitch = -arch;
      pelvisPitch = arch;
      setLeg(legFL, -0.95, 0.45, 0.2, k);
      setLeg(legFR, -0.85, 0.4, 0.2, k);
      setLeg(legBL, 0.95, -0.35, 0.35, k);
      setLeg(legBR, 0.88, -0.3, 0.3, k);
      tailLift = 0.06;
      tailSwish = 0;
      sx = 0.92 * HERO;
      sy = 1.06 * HERO;
      sz = 1.1 * HERO;
    } else if (state.pose === 'sneak') {
      // Low predatory prowl: belly near ground, undulating scapulae, level tail
      targetBodyY = 0.148;
      const gait = state.distanceWalked * 7.2;
      const moving = Math.hypot(state.vx, state.vz) > 0.08;
      const s = moving ? Math.sin(gait) : 0;
      const c = moving ? Math.cos(gait) : 0;
      chestPitch = 0.08;
      pelvisPitch = -0.06;
      setLeg(legFL, -0.52 + s * 0.42, 0.88 - Math.max(0, c) * 0.38, -0.32, k);
      setLeg(legBR, 0.48 + s * 0.42, -0.78 + Math.max(0, c) * 0.35, 0.42, k);
      setLeg(legFR, -0.52 - s * 0.42, 0.88 - Math.max(0, -c) * 0.38, -0.32, k);
      setLeg(legBL, 0.48 - s * 0.42, -0.78 + Math.max(0, -c) * 0.35, 0.42, k);
      scapulaL.position.y = 0.042 + Math.max(0, s) * 0.012;
      scapulaR.position.y = 0.042 + Math.max(0, -s) * 0.012;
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
      targetBodyY = 0.22 + Math.abs(c) * 0.012;
      chestPitch = Math.sin(gait * 2) * 0.03;
      pelvisPitch = -Math.sin(gait * 2) * 0.03;
      setLeg(legFL, s * 0.52, Math.max(0, c) * 0.65, -Math.max(0, c) * 0.25, k);
      setLeg(legBR, 0.22 + s * 0.48, -0.42 - Math.max(0, c) * 0.45, 0.26 + Math.max(0, c) * 0.25, k);
      setLeg(legFR, -s * 0.52, Math.max(0, -c) * 0.65, -Math.max(0, -c) * 0.25, k);
      setLeg(legBL, 0.22 - s * 0.48, -0.42 - Math.max(0, -c) * 0.45, 0.26 + Math.max(0, -c) * 0.25, k);
      scapulaL.position.y = 0.042 + Math.max(0, s) * 0.008;
      scapulaR.position.y = 0.042 + Math.max(0, -s) * 0.008;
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
      scapulaL.position.y = 0.042;
      scapulaR.position.y = 0.042;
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
    const isAlerted = state.stealthState === 'spotted' || state.stealthState === 'caution';
    const earFlatten = isAlerted ? 0.48 : state.pose === 'sneak' ? 0.18 : 0;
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
    const lidPitch = THREE.MathUtils.lerp(-1.05, 0.25, blinkAmount);
    eyelids[0].rotation.x = lidPitch;
    eyelids[1].rotation.x = lidPitch;

    rig.scale.set(sx, sy, sz);
    bodyGroup.position.y = THREE.MathUtils.lerp(bodyGroup.position.y, targetBodyY, k);
    bodyGroup.rotation.x = THREE.MathUtils.lerp(bodyGroup.rotation.x, bodyPitch, k);
    chestGroup.rotation.x = THREE.MathUtils.lerp(chestGroup.rotation.x, chestPitch, k);
    pelvisGroup.rotation.x = THREE.MathUtils.lerp(pelvisGroup.rotation.x, pelvisPitch, k);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, headPitch, k);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, headYaw, k);

    // Tail: 6-segment travelling S-wave + mood curl
    tailRoot.rotation.x = THREE.MathUtils.lerp(tailRoot.rotation.x, tailLift, k);
    for (let i = 0; i < tailJoints.length; i++) {
      const j = tailJoints[i];
      const wave = Math.sin(time * 2.6 - i * 0.65) * tailSwish;
      const targetX = i === 0 ? 0 : tailLift > 0.1 ? 0.04 + i * 0.028 : 0.025;
      j.rotation.x = THREE.MathUtils.lerp(j.rotation.x, targetX, k);
      j.rotation.y = THREE.MathUtils.lerp(
        j.rotation.y,
        wave + tailCurlYaw * (i > 0 ? 0.95 : 0.35),
        k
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
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
