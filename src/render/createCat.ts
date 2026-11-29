import * as THREE from 'three';
import type { CatState } from '../world/types';

export interface CatVisual {
  root: THREE.Group;
  update: (state: CatState, wetness: number, time: number, dt: number) => void;
  triggerLandingSquash: () => void;
  dispose: () => void;
}

/**
 * Builds a composite, articulated black stray cat (12+ parts) pivoted at bottom-center,
 * with a cool dusk rim sheen, wetness gloss response, golden eyes, animated limbs/tail,
 * crouch/jump/curl-up poses, and a restrained silhouette halo behind occluders.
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

  // Coat material: deep charcoal-black with cool moonlight sheen; becomes glossier when wet
  const coatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181c26,
      roughness: 0.72,
      metalness: 0.08,
      emissive: 0x162238,
      emissiveIntensity: 0.32,
    })
  );

  // Rim highlight ridge along spine & ears so black cat reads crisply on wet dark asphalt
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4d6b,
      roughness: 0.4,
      metalness: 0.15,
      emissive: 0x3d557a,
      emissiveIntensity: 0.45,
    })
  );

  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffc233,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    })
  );

  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2d242a,
      roughness: 0.35,
    })
  );

  // Subtle silhouette cue rendered behind occluders (fences, car, walls)
  const silhouetteMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7ba4d9,
      transparent: true,
      opacity: 0.22,
      depthTest: false,
      depthWrite: false,
    })
  );

  // Ground contact shadow
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.42, 20)), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.018;
  root.add(shadowMesh);

  // Subtle diegetic ground stealth ring (visible when Hidden, Caution, or Spotted)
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
    trackGeo(new THREE.RingGeometry(0.36, 0.45, 24)),
    stealthRingMat
  );
  stealthRing.rotation.x = -Math.PI / 2;
  stealthRing.position.y = 0.024;
  stealthRing.visible = false;
  root.add(stealthRing);

  // Main articulated rig
  const rig = new THREE.Group();
  root.add(rig);

  // Silhouette helper ghost (kept very restrained, only visible when occluded)
  const silhouetteMesh = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.14, 0.28, 6, 10)),
    silhouetteMat
  );
  silhouetteMesh.rotation.x = Math.PI / 2;
  silhouetteMesh.position.set(0, 0.22, 0.02);
  silhouetteMesh.renderOrder = 2;
  rig.add(silhouetteMesh);

  // Primary silhouette: sculpted torso + haunches + chest
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.23, 0);
  rig.add(bodyGroup);

  const torso = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.125, 0.30, 8, 12)),
    coatMat
  );
  torso.rotation.x = Math.PI / 2;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Subtle cool-lit spine ridge for high figure-ground contrast
  const spineSheen = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.065, 0.24, 6, 8)),
    rimMat
  );
  spineSheen.rotation.x = Math.PI / 2;
  spineSheen.position.set(0, 0.072, -0.01);
  spineSheen.scale.set(1.0, 1.0, 0.42);
  bodyGroup.add(spineSheen);

  const chest = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 10, 10)), coatMat);
  chest.position.set(0, 0.01, 0.16);
  chest.scale.set(0.95, 1.05, 1.0);
  chest.castShadow = true;
  bodyGroup.add(chest);

  const haunch = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.125, 10, 10)), coatMat);
  haunch.position.set(0, 0.01, -0.15);
  haunch.scale.set(0.98, 1.05, 1.05);
  haunch.castShadow = true;
  bodyGroup.add(haunch);

  // Head assembly
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.11, 0.25);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.105, 12, 10)), coatMat);
  cranium.scale.set(1.02, 0.94, 1.06);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const muzzle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 8, 8)), coatMat);
  muzzle.position.set(0, -0.025, 0.09);
  muzzle.scale.set(1.05, 0.78, 0.9);
  headGroup.add(muzzle);

  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.016, 6, 6)), noseMat);
  nose.position.set(0, -0.012, 0.135);
  headGroup.add(nose);

  // Pointed ears
  const earGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.105, 4));
  const earL = new THREE.Mesh(earGeo, coatMat);
  earL.position.set(0.062, 0.095, -0.01);
  earL.rotation.set(0.12, 0.2, -0.22);
  earL.castShadow = true;
  headGroup.add(earL);

  const earR = new THREE.Mesh(earGeo, coatMat);
  earR.position.set(-0.062, 0.095, -0.01);
  earR.rotation.set(0.12, -0.2, 0.22);
  earR.castShadow = true;
  headGroup.add(earR);

  // Luminous golden eyes
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.021, 8, 8));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.046, 0.018, 0.088);
  eyeL.scale.set(0.95, 1.15, 0.65);
  headGroup.add(eyeL);

  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.046, 0.018, 0.088);
  eyeR.scale.set(0.95, 1.15, 0.65);
  headGroup.add(eyeR);

  // Four articulated legs pivoted at hip/shoulder
  const legGeo = trackGeo(new THREE.CapsuleGeometry(0.032, 0.15, 6, 8));
  const pawGeo = trackGeo(new THREE.SphereGeometry(0.036, 7, 7));

  function makeLeg(x: number, z: number): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.04, z);
    const limb = new THREE.Mesh(legGeo, coatMat);
    limb.position.y = -0.085;
    limb.castShadow = true;
    pivot.add(limb);
    const paw = new THREE.Mesh(pawGeo, coatMat);
    paw.position.set(0, -0.17, 0.02);
    paw.scale.set(1.0, 0.65, 1.25);
    pivot.add(paw);
    bodyGroup.add(pivot);
    return pivot;
  }

  const legFL = makeLeg(0.075, 0.15);
  const legFR = makeLeg(-0.075, 0.15);
  const legBL = makeLeg(0.08, -0.15);
  const legBR = makeLeg(-0.08, -0.15);

  // Articulated 2-segment tail
  const tailBase = new THREE.Group();
  tailBase.position.set(0, 0.04, -0.24);
  bodyGroup.add(tailBase);

  const tailSeg1 = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.026, 0.22, 6, 8)),
    coatMat
  );
  tailSeg1.rotation.x = Math.PI / 2;
  tailSeg1.position.set(0, 0.02, -0.12);
  tailSeg1.castShadow = true;
  tailBase.add(tailSeg1);

  const tailTipPivot = new THREE.Group();
  tailTipPivot.position.set(0, 0.04, -0.23);
  tailBase.add(tailTipPivot);

  const tailSeg2 = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.021, 0.18, 6, 8)),
    coatMat
  );
  tailSeg2.rotation.x = Math.PI / 2 - 0.35;
  tailSeg2.position.set(0, 0.03, -0.09);
  tailTipPivot.add(tailSeg2);

  // Squash-and-stretch spring state
  let squashY = 1;
  let squashXZ = 1;

  function triggerLandingSquash(): void {
    squashY = 0.74;
    squashXZ = 1.22;
  }

  function update(state: CatState, wetness: number, time: number, dt: number): void {
    root.position.set(state.x, state.y, state.z);
    rig.rotation.y = state.facing;

    // Wet coat becomes visibly glossier & darker; hidden state deepens shadow blend
    coatMat.roughness = THREE.MathUtils.lerp(0.72, 0.18, wetness);
    coatMat.metalness = THREE.MathUtils.lerp(0.08, 0.22, wetness);
    if (state.hidden) {
      coatMat.emissive.setHex(0x0c192e);
      coatMat.emissiveIntensity = 0.52;
      rimMat.emissive.setHex(0x5288bd);
      rimMat.emissiveIntensity = 0.72;
      silhouetteMat.opacity = 0.32;
    } else {
      coatMat.emissive.setHex(0x162238);
      coatMat.emissiveIntensity = 0.32;
      rimMat.emissive.setHex(0x3d557a);
      rimMat.emissiveIntensity = THREE.MathUtils.lerp(0.42, 0.85, wetness);
      silhouetteMat.opacity = 0.2;
    }

    // Diegetic stealth ground ring cues
    if (state.stealthState === 'spotted') {
      stealthRing.visible = true;
      stealthRingMat.color.setHex(0xef6b4a);
      stealthRingMat.opacity = 0.66;
    } else if (state.stealthState === 'caution') {
      stealthRing.visible = true;
      stealthRingMat.color.setHex(0xf5b841);
      stealthRingMat.opacity = 0.55;
    } else if (state.stealthState === 'hidden') {
      stealthRing.visible = true;
      stealthRingMat.color.setHex(0x74b2e6);
      stealthRingMat.opacity = 0.45;
    } else {
      stealthRing.visible = false;
    }
    stealthRing.position.y = -state.y + 0.024;

    // Damped squash-and-stretch recovery
    const dampK = 1 - Math.exp(-12 * dt);
    squashY = THREE.MathUtils.lerp(squashY, 1, dampK);
    squashXZ = THREE.MathUtils.lerp(squashXZ, 1, dampK);

    // Default reset
    let targetBodyY = 0.23;
    let bodyPitch = 0;
    let headPitch = 0;
    let headYaw = 0;
    let tailPitch = 0.32;
    let tailYaw = Math.sin(time * 2.2) * 0.22;
    let curlScaleZ = 1.0;
    let curlScaleX = 1.0;

    const hero = 1.22;
    if (state.pose === 'rest') {
      // Curled-up warm sleeping ball
      targetBodyY = 0.12;
      curlScaleX = 1.32;
      curlScaleZ = 0.76;
      headPitch = 0.42;
      headYaw = 0.55;
      tailPitch = -0.15;
      tailYaw = 1.15;
      legFL.rotation.x = 1.1;
      legFR.rotation.x = 1.1;
      legBL.rotation.x = -1.1;
      legBR.rotation.x = -1.1;
      // Gentle breathing pulse
      const breath = Math.sin(time * 2.4) * 0.03;
      rig.scale.set((curlScaleX + breath) * hero, (0.82 + breath) * hero, (curlScaleZ + breath) * hero);
    } else if (state.pose === 'jump') {
      targetBodyY = 0.26;
      const t = state.jump.active
        ? state.jump.elapsed / Math.max(0.01, state.jump.duration)
        : 0.5;
      bodyPitch = THREE.MathUtils.lerp(-0.42, 0.36, t);
      legFL.rotation.x = -0.75;
      legFR.rotation.x = -0.68;
      legBL.rotation.x = 0.85;
      legBR.rotation.x = 0.78;
      tailPitch = -0.1;
      tailYaw = 0;
      rig.scale.set(0.88 * hero, 1.16 * hero, 1.12 * hero);
    } else if (state.pose === 'sneak') {
      // Low prowling crouch
      targetBodyY = 0.165;
      const gait = state.distanceWalked * 5.8;
      const moving = Math.hypot(state.vx, state.vz) > 0.08;
      const stride = moving ? Math.sin(gait) * 0.52 : 0;
      legFL.rotation.x = stride;
      legBR.rotation.x = stride;
      legFR.rotation.x = -stride;
      legBL.rotation.x = -stride;
      headPitch = 0.14;
      tailPitch = -0.18;
      tailYaw = Math.sin(time * 3.4) * 0.14;
      rig.scale.set(squashXZ * 1.04 * hero, squashY * 0.84 * hero, squashXZ * 1.08 * hero);
    } else if (state.pose === 'walk') {
      // Nimble feline trot synced to distanceWalked
      const gait = state.distanceWalked * 6.4;
      const stride = Math.sin(gait) * 0.68;
      const bob = Math.abs(Math.cos(gait)) * 0.025;
      targetBodyY = 0.23 + bob;
      legFL.rotation.x = stride;
      legBR.rotation.x = stride;
      legFR.rotation.x = -stride;
      legBL.rotation.x = -stride;
      tailPitch = 0.42;
      tailYaw = Math.sin(gait * 0.5) * 0.28;
      rig.scale.set(squashXZ * hero, squashY * hero, squashXZ * hero);
    } else {
      // Idle alert stance
      const idleBreath = Math.sin(time * 2.6) * 0.008;
      targetBodyY = 0.23 + idleBreath;
      legFL.rotation.x = THREE.MathUtils.lerp(legFL.rotation.x, 0, dampK);
      legFR.rotation.x = THREE.MathUtils.lerp(legFR.rotation.x, 0, dampK);
      legBL.rotation.x = THREE.MathUtils.lerp(legBL.rotation.x, 0, dampK);
      legBR.rotation.x = THREE.MathUtils.lerp(legBR.rotation.x, 0, dampK);
      headYaw = state.sniffing ? Math.sin(time * 6.0) * 0.22 : Math.sin(time * 0.9) * 0.12;
      headPitch = state.sniffing ? 0.28 : 0;
      rig.scale.set(squashXZ * hero, squashY * hero, squashXZ * hero);
    }

    if (state.sniffing && state.pose !== 'rest') {
      headPitch = 0.32;
      headYaw += Math.sin(time * 7.5) * 0.18;
    }

    bodyGroup.position.y = THREE.MathUtils.lerp(bodyGroup.position.y, targetBodyY, dampK);
    bodyGroup.rotation.x = THREE.MathUtils.lerp(bodyGroup.rotation.x, bodyPitch, dampK);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, headPitch, dampK);
    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, headYaw, dampK);
    tailBase.rotation.x = THREE.MathUtils.lerp(tailBase.rotation.x, tailPitch, dampK);
    tailBase.rotation.y = THREE.MathUtils.lerp(tailBase.rotation.y, tailYaw, dampK);
    tailTipPivot.rotation.y = Math.sin(time * 3.1 + 0.8) * 0.25;

    // Shadow shrinks slightly during jump
    const shadowScale = Math.max(0.5, 1 - state.y * 0.28);
    shadowMesh.scale.set(shadowScale, shadowScale, 1);
    shadowMesh.position.y = -state.y + 0.018;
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
