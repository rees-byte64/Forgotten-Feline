import * as THREE from 'three';
import type { CatState } from '../world/types';

export interface CatVisual {
  root: THREE.Group;
  update: (state: CatState, wetness: number, time: number, dt: number) => void;
  triggerLandingSquash: () => void;
  dispose: () => void;
}

const STENCIL_CAT = 1;

/**
 * Adds a view-space fresnel rim term to a MeshStandardMaterial. With the
 * orthographic iso camera the view vector is constant (0,0,1) in view space,
 * so `1 - normal.z` is an exact, cheap rim factor.
 */
function addRimLight(mat: THREE.MeshStandardMaterial, color: number, strength: number) {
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
        totalEmissiveRadiance += uRimColor * pow(rimF, 2.6) * uRimStrength;`
      );
  };
  mat.customProgramCacheKey = () => 'cat-rim';
  return uniforms;
}

/**
 * Builds a sleek, articulated black stray cat pivoted at bottom-centre:
 * slender torso, long legs, small wedge head with tall ears, glowing amber
 * eyes, a 5-segment tail, a cool fresnel rim so the black coat reads on wet
 * asphalt, wetness gloss, crouch / jump / curl-up poses, and a stencil-masked
 * x-ray silhouette that shows only where the cat is hidden behind geometry.
 */
export function createCatVisual(contactShadowTex: THREE.CanvasTexture): CatVisual {
  const root = new THREE.Group();
  root.name = 'ForgottenFelineCat';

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

  const stencilWrite = (m: THREE.Material) => {
    m.stencilWrite = true;
    m.stencilRef = STENCIL_CAT;
    m.stencilFunc = THREE.AlwaysStencilFunc;
    m.stencilZPass = THREE.ReplaceStencilOp;
    return m;
  };

  // Coat: deep blue-black fur with cool moonlight rim; glossier when wet
  const coatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181f,
      roughness: 0.62,
      metalness: 0.05,
    })
  );
  stencilWrite(coatMat);
  const rim = addRimLight(coatMat, 0x8fb0e8, 0.55);

  const innerEarMat = stencilWrite(
    trackMat(new THREE.MeshStandardMaterial({ color: 0x3a2a30, roughness: 0.7 }))
  );
  const eyeMat = stencilWrite(
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd23a,
        emissive: 0xffc21a,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      })
    )
  );
  const pupilMat = stencilWrite(
    trackMat(new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.2 }))
  );
  const noseMat = stencilWrite(
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2a2026, roughness: 0.35 }))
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
      opacity: 0.6,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.62, 0.95)), shadowMat);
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
  const stealthRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.36, 0.44, 32)), stealthRingMat);
  stealthRing.rotation.x = -Math.PI / 2;
  stealthRing.position.y = 0.04;
  stealthRing.visible = false;
  stealthRing.renderOrder = 3;
  root.add(stealthRing);

  const rig = new THREE.Group();
  root.add(rig);

  const coatMeshes: THREE.Mesh[] = [];
  function coat(geo: THREE.BufferGeometry, parent: THREE.Object3D, mat: THREE.Material = coatMat): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    coatMeshes.push(m);
    return m;
  }

  // ---------- Body ----------
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.215, 0);
  rig.add(bodyGroup);

  const torso = coat(trackGeo(new THREE.CapsuleGeometry(0.088, 0.3, 8, 16)), bodyGroup);
  torso.rotation.x = Math.PI / 2;
  torso.scale.set(0.95, 1.0, 1.08);

  const chest = coat(trackGeo(new THREE.SphereGeometry(0.094, 14, 12)), bodyGroup);
  chest.position.set(0, 0.0, 0.15);
  chest.scale.set(0.95, 1.08, 1.0);

  const haunchGeo = trackGeo(new THREE.SphereGeometry(0.098, 14, 12));
  const haunch = coat(haunchGeo, bodyGroup);
  haunch.position.set(0, 0.012, -0.15);
  haunch.scale.set(1.0, 1.05, 1.08);
  // Thigh muscles
  for (const sx of [-1, 1]) {
    const thigh = coat(haunchGeo, bodyGroup);
    thigh.position.set(sx * 0.05, -0.02, -0.14);
    thigh.scale.set(0.55, 0.85, 0.85);
  }

  // Neck rising to the head
  const neck = coat(trackGeo(new THREE.CapsuleGeometry(0.052, 0.08, 6, 10)), bodyGroup);
  neck.position.set(0, 0.07, 0.235);
  neck.rotation.x = 0.85;

  // ---------- Head ----------
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.125, 0.29);
  bodyGroup.add(headGroup);

  const cranium = coat(trackGeo(new THREE.SphereGeometry(0.072, 16, 12)), headGroup);
  cranium.scale.set(1.0, 0.9, 1.04);
  const cheekGeo = trackGeo(new THREE.SphereGeometry(0.045, 10, 8));
  for (const sx of [-1, 1]) {
    const cheek = coat(cheekGeo, headGroup);
    cheek.position.set(sx * 0.035, -0.022, 0.03);
  }
  const muzzle = coat(trackGeo(new THREE.SphereGeometry(0.036, 10, 8)), headGroup);
  muzzle.position.set(0, -0.025, 0.068);
  muzzle.scale.set(1.05, 0.78, 0.95);
  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.011, 6, 5)), noseMat);
  nose.position.set(0, -0.012, 0.099);
  headGroup.add(nose);

  // Tall pointed ears with darker inner ear
  const earGeo = trackGeo(new THREE.ConeGeometry(0.036, 0.095, 4, 1));
  const innerEarGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.065, 3, 1));
  for (const sx of [-1, 1]) {
    const ear = coat(earGeo, headGroup);
    ear.position.set(sx * 0.043, 0.072, -0.008);
    ear.rotation.set(-0.08, sx * 0.5, -sx * 0.26);
    const inner = new THREE.Mesh(innerEarGeo, innerEarMat);
    inner.position.set(0, -0.008, 0.012);
    inner.rotation.y = -sx * 0.5;
    ear.add(inner);
  }

  // Glowing almond eyes with slit pupils
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.016, 10, 8));
  const pupilGeo = trackGeo(new THREE.BoxGeometry(0.004, 0.018, 0.004));
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx * 0.031, 0.006, 0.058);
    eye.scale.set(1.2, 0.85, 0.6);
    eye.rotation.z = sx * 0.25;
    headGroup.add(eye);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(sx * 0.031, 0.006, 0.0675);
    headGroup.add(pupil);
  }

  // ---------- Legs (pivot at shoulder / hip) ----------
  const upperLegGeo = trackGeo(new THREE.CapsuleGeometry(0.026, 0.09, 6, 8));
  const lowerLegGeo = trackGeo(new THREE.CapsuleGeometry(0.019, 0.09, 6, 8));
  const pawGeo = trackGeo(new THREE.SphereGeometry(0.026, 8, 6));

  interface Leg {
    pivot: THREE.Group;
    knee: THREE.Group;
  }
  function makeLeg(x: number, z: number, back: boolean): Leg {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.01, z);
    bodyGroup.add(pivot);
    const upper = coat(upperLegGeo, pivot);
    upper.position.y = -0.055;
    if (back) upper.scale.set(1.25, 1.0, 1.3);
    const knee = new THREE.Group();
    knee.position.y = -0.11;
    pivot.add(knee);
    const lower = coat(lowerLegGeo, knee);
    lower.position.y = -0.045;
    const paw = coat(pawGeo, knee);
    paw.position.set(0, -0.095, 0.012);
    paw.scale.set(1.0, 0.6, 1.3);
    return { pivot, knee };
  }
  const legFL = makeLeg(0.048, 0.16, false);
  const legFR = makeLeg(-0.048, 0.16, false);
  const legBL = makeLeg(0.055, -0.16, true);
  const legBR = makeLeg(-0.055, -0.16, true);

  // ---------- Tail: 5-segment chain ----------
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.035, -0.235);
  bodyGroup.add(tailRoot);
  const tailJoints: THREE.Group[] = [];
  {
    let parent: THREE.Object3D = tailRoot;
    const segLen = 0.068;
    for (let i = 0; i < 5; i++) {
      const joint = new THREE.Group();
      if (i > 0) joint.position.set(0, 0, -segLen);
      parent.add(joint);
      const r = 0.019 - i * 0.0018;
      const seg = coat(trackGeo(new THREE.CapsuleGeometry(r, segLen, 4, 8)), joint);
      seg.rotation.x = Math.PI / 2;
      seg.position.z = -segLen / 2;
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

  const setLeg = (leg: Leg, hip: number, knee: number, k: number) => {
    leg.pivot.rotation.x = THREE.MathUtils.lerp(leg.pivot.rotation.x, hip, k);
    leg.knee.rotation.x = THREE.MathUtils.lerp(leg.knee.rotation.x, knee, k);
  };

  const HERO = 1.55;

  function update(state: CatState, wetness: number, time: number, dt: number): void {
    root.position.set(state.x, state.y, state.z);
    rig.rotation.y = state.facing;

    // Wet coat: glossier, slightly spikier rim; hidden: deeper blend + cooler rim
    coatMat.roughness = THREE.MathUtils.lerp(0.62, 0.2, wetness);
    coatMat.metalness = THREE.MathUtils.lerp(0.05, 0.2, wetness);
    rim.uRimStrength.value = state.hidden ? 0.32 : THREE.MathUtils.lerp(0.55, 0.85, wetness);
    rim.uRimColor.value.setHex(state.hidden ? 0x5f86c8 : 0x8fb0e8);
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

    let targetBodyY = 0.215;
    let bodyPitch = 0;
    let headPitch = 0;
    let headYaw = 0;
    let tailLift = 0.5; // base upward curl of the tail
    let tailSwish = Math.sin(time * 2.0) * 0.18;
    let tailCurlYaw = 0;
    let sx = HERO;
    let sy = HERO;
    let sz = HERO;

    if (state.pose === 'rest') {
      // Curled-up loaf with tail wrapped round
      targetBodyY = 0.1;
      headPitch = 0.5;
      headYaw = 0.7;
      tailLift = -0.25;
      tailSwish = 0;
      tailCurlYaw = 0.55;
      setLeg(legFL, 1.35, -1.2, k);
      setLeg(legFR, 1.35, -1.2, k);
      setLeg(legBL, -1.25, 1.6, k);
      setLeg(legBR, -1.25, 1.6, k);
      const breath = Math.sin(time * 2.2) * 0.025;
      sx = (1.22 + breath) * HERO;
      sy = (0.82 + breath) * HERO;
      sz = (0.8 + breath) * HERO;
    } else if (state.pose === 'jump') {
      targetBodyY = 0.24;
      const t = state.jump.active ? state.jump.elapsed / Math.max(0.01, state.jump.duration) : 0.5;
      bodyPitch = THREE.MathUtils.lerp(-0.45, 0.35, t);
      setLeg(legFL, -0.95, 0.4, k);
      setLeg(legFR, -0.85, 0.35, k);
      setLeg(legBL, 1.0, -0.2, k);
      setLeg(legBR, 0.9, -0.15, k);
      tailLift = 0.05;
      tailSwish = 0;
      sx = 0.92 * HERO;
      sy = 1.06 * HERO;
      sz = 1.1 * HERO;
    } else if (state.pose === 'sneak') {
      // Low prowl: belly near ground, head forward, tail low & level
      targetBodyY = 0.15;
      const gait = state.distanceWalked * 7.2;
      const moving = Math.hypot(state.vx, state.vz) > 0.08;
      const s = moving ? Math.sin(gait) : 0;
      const c = moving ? Math.cos(gait) : 0;
      setLeg(legFL, -0.55 + s * 0.45, 0.9 - Math.max(0, c) * 0.4, k);
      setLeg(legBR, 0.5 + s * 0.45, -0.85 + Math.max(0, c) * 0.4, k);
      setLeg(legFR, -0.55 - s * 0.45, 0.9 - Math.max(0, -c) * 0.4, k);
      setLeg(legBL, 0.5 - s * 0.45, -0.85 + Math.max(0, -c) * 0.4, k);
      headPitch = 0.22;
      tailLift = -0.05;
      tailSwish = Math.sin(time * 3.2) * 0.12;
      sx = squashXZ * HERO;
      sy = squashY * HERO;
      sz = squashXZ * 1.04 * HERO;
    } else if (state.pose === 'walk') {
      // Diagonal-pair trot with knee flex & shoulder bob
      const gait = state.distanceWalked * 7.6;
      const s = Math.sin(gait);
      const c = Math.cos(gait);
      targetBodyY = 0.215 + Math.abs(c) * 0.012;
      setLeg(legFL, s * 0.55, Math.max(0, c) * 0.7, k);
      setLeg(legBR, s * 0.5, -Math.max(0, c) * 0.6, k);
      setLeg(legFR, -s * 0.55, Math.max(0, -c) * 0.7, k);
      setLeg(legBL, -s * 0.5, -Math.max(0, -c) * 0.6, k);
      headPitch = 0.05 + Math.sin(gait * 2) * 0.03;
      tailLift = 0.2;
      tailSwish = Math.sin(gait * 0.5) * 0.25;
      sx = squashXZ * HERO;
      sy = squashY * HERO;
      sz = squashXZ * HERO;
    } else {
      // Alert idle stance
      targetBodyY = 0.215 + Math.sin(time * 2.4) * 0.004;
      setLeg(legFL, 0, 0, k);
      setLeg(legFR, 0, 0, k);
      setLeg(legBL, 0.05, -0.1, k);
      setLeg(legBR, 0.05, -0.1, k);
      headYaw = Math.sin(time * 0.8) * 0.25;
      headPitch = -0.05;
      tailLift = 0.32;
      sx = squashXZ * HERO;
      sy = squashY * HERO;
      sz = squashXZ * HERO;
    }

    if (state.sniffing && state.pose !== 'rest') {
      headPitch = 0.38;
      headYaw += Math.sin(time * 7.5) * 0.2;
    }

    rig.scale.set(sx, sy, sz);
    bodyGroup.position.y = THREE.MathUtils.lerp(bodyGroup.position.y, targetBodyY, k);
    bodyGroup.rotation.x = THREE.MathUtils.lerp(bodyGroup.rotation.x, bodyPitch, k);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, headPitch, k);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, headYaw, k);

    // Tail: base lifts, then each joint adds a little more curl & a travelling swish
    tailRoot.rotation.x = THREE.MathUtils.lerp(tailRoot.rotation.x, tailLift, k);
    for (let i = 0; i < tailJoints.length; i++) {
      const j = tailJoints[i];
      const wave = Math.sin(time * 2.6 - i * 0.7) * tailSwish;
      // gentle upward hook toward the tip, like the reference silhouette
      const targetX = i === 0 ? 0 : tailLift > 0.1 ? 0.04 + i * 0.03 : 0.03;
      j.rotation.x = THREE.MathUtils.lerp(j.rotation.x, targetX, k);
      j.rotation.y = THREE.MathUtils.lerp(j.rotation.y, wave + tailCurlYaw * (i > 0 ? 1 : 0.4), k);
    }

    // Contact shadow follows the ground, shrinks during jumps
    const shadowScale = Math.max(0.5, 1 - state.y * 0.28) * (state.pose === 'rest' ? 1.05 : 1);
    shadowMesh.scale.set(shadowScale, shadowScale, 1);
    shadowMesh.rotation.z = state.facing;
    shadowMesh.position.y = -state.y + 0.036;
  }

  return {
    root,
    update,
    triggerLandingSquash,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
