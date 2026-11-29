import * as THREE from 'three';
import type { ShopkeeperState } from '../world/types';
import { createShopkeeperTextures } from './characterTextures';

export interface ShopkeeperVisual {
  root: THREE.Group;
  update: (state: ShopkeeperState, time: number, dt: number) => void;
  dispose: () => void;
}

function makeLathe(profile: [number, number][], segments = 14): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  return new THREE.LatheGeometry(pts, segments);
}

/**
 * Anatomically proportioned harbour corner-store clerk (1.75 m tall) matching the
 * "First Rain" key art:
 * - Sculpted torso & pelvis in ribbed fisherman sweater with rolled collar & cuffs
 * - Layered weathered canvas apron with neck strap, waist ties, and front utility pocket
 * - Weathered face with brow ridge, nose, ears, eyes, multi-layered fisherman beard & mustache,
 *   and ribbed wool watch-cap beanie
 * - Articulated 2-joint arms + sculpted hands holding slatted supply crate or beveled clipboard
 * - Articulated 2-joint legs with knee-bend walk cycle, cuffed work trousers, and lug-sole boots
 * - Readable ground vision cone and overhead suspicion badge (? / !)
 */
export function createShopkeeperVisual(
  contactShadowTex: THREE.CanvasTexture
): ShopkeeperVisual {
  const root = new THREE.Group();
  root.name = 'CornerStoreShopkeeper';

  const charTex = createShopkeeperTextures();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const pantsMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: charTex.pantsMap,
      roughness: 0.86,
    })
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1c1714, roughness: 0.44, metalness: 0.08 })
  );
  const soleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x100f10, roughness: 0.9 })
  );
  const sweaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: charTex.sweaterMap,
      bumpMap: charTex.sweaterBump,
      bumpScale: 0.015,
      roughness: 0.9,
    })
  );
  const apronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: charTex.apronMap,
      roughness: 0.82,
      side: THREE.DoubleSide,
    })
  );
  const strapMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb7ac96, roughness: 0.86 })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc89a7c, roughness: 0.64 })
  );
  const beardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x524e4c, roughness: 0.94 })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.25 })
  );
  const beanieMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: charTex.beanieMap,
      roughness: 0.92,
    })
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x8d633b, roughness: 0.82 })
  );
  const crateDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x624224, roughness: 0.88 })
  );
  const clipboardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7a512e, roughness: 0.72 })
  );
  const clipMetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.3, metalness: 0.8 })
  );
  const paperMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 0.9 })
  );

  // Contact shadow
  const shadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.48, 20)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  root.add(shadow);

  const rig = new THREE.Group();
  root.add(rig);

  // ========================================================
  // 1. ARTICULATED 2-JOINT LEGS + SCULPTED HARBOUR WORK BOOTS
  // ========================================================
  const thighGeo = trackGeo(
    makeLathe(
      [
        [0.082, -0.37],
        [0.092, -0.18],
        [0.102, 0.0],
      ],
      10
    )
  );
  const shinGeo = trackGeo(
    makeLathe(
      [
        [0.072, -0.34],
        [0.076, -0.16],
        [0.082, 0.0],
      ],
      10
    )
  );
  const cuffGeo = trackGeo(new THREE.CylinderGeometry(0.078, 0.078, 0.045, 10));
  const bootShaftGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.072, 0.14, 10));
  const bootVampGeo = trackGeo(new THREE.SphereGeometry(0.074, 10, 8));
  const bootSoleGeo = trackGeo(new THREE.BoxGeometry(0.145, 0.036, 0.26));

  interface HumanLeg {
    hip: THREE.Group;
    knee: THREE.Group;
  }

  function makeLeg(x: number): HumanLeg {
    const hip = new THREE.Group();
    hip.position.set(x, 0.80, 0);
    rig.add(hip);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.37, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(shinGeo, pantsMat);
    shin.castShadow = true;
    knee.add(shin);

    const cuff = new THREE.Mesh(cuffGeo, pantsMat);
    cuff.position.set(0, -0.31, 0);
    knee.add(cuff);

    // Sculpted work boot
    const bootGroup = new THREE.Group();
    bootGroup.position.set(0, -0.37, 0.01);
    knee.add(bootGroup);

    const shaft = new THREE.Mesh(bootShaftGeo, bootMat);
    shaft.position.set(0, 0.02, -0.01);
    shaft.castShadow = true;
    bootGroup.add(shaft);

    const vamp = new THREE.Mesh(bootVampGeo, bootMat);
    vamp.position.set(0, -0.022, 0.055);
    vamp.scale.set(0.95, 0.68, 1.38);
    vamp.castShadow = true;
    bootGroup.add(vamp);

    const sole = new THREE.Mesh(bootSoleGeo, soleMat);
    sole.position.set(0, -0.05, 0.045);
    sole.castShadow = true;
    bootGroup.add(sole);

    return { hip, knee };
  }

  const legL = makeLeg(0.115);
  const legR = makeLeg(-0.115);

  // ========================================================
  // 2. SCULPTED TORSO, PELVIS & LAYERED CANVAS APRON
  // ========================================================
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.80, 0);
  rig.add(upperBody);

  // Pelvis / hips
  const pelvisGeo = trackGeo(
    makeLathe(
      [
        [0.19, -0.04],
        [0.215, 0.05],
        [0.205, 0.14],
      ],
      14
    )
  );
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.scale.set(1.06, 1.0, 0.82);
  pelvis.castShadow = true;
  upperBody.add(pelvis);

  // Fisherman-sweater torso (broad shoulders, warm stocky waist)
  const torsoGeo = trackGeo(
    makeLathe(
      [
        [0.21, 0.08],
        [0.235, 0.22],
        [0.245, 0.42],
        [0.255, 0.56],
        [0.175, 0.63],
        [0.095, 0.65],
      ],
      16
    )
  );
  const torso = new THREE.Mesh(torsoGeo, sweaterMat);
  torso.scale.set(1.08, 1.0, 0.80);
  torso.castShadow = true;
  upperBody.add(torso);

  // Rolled sweater collar
  const collar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.105, 0.028, 8, 16)),
    sweaterMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.645, 0.005);
  upperBody.add(collar);

  // Layered canvas apron: contoured front panel, bib, pocket, neck strap & waist ties
  const apronSkirtGeo = trackGeo(
    new THREE.CylinderGeometry(0.245, 0.265, 0.66, 14, 1, true, -Math.PI * 0.36, Math.PI * 0.72)
  );
  const apronSkirt = new THREE.Mesh(apronSkirtGeo, apronMat);
  apronSkirt.position.set(0, 0.14, 0.03);
  apronSkirt.scale.set(1.06, 1.0, 0.88);
  apronSkirt.castShadow = true;
  upperBody.add(apronSkirt);

  const apronBib = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.26, 0.25, 0.03)),
    apronMat
  );
  apronBib.position.set(0, 0.46, 0.195);
  apronBib.rotation.x = -0.1;
  apronBib.castShadow = true;
  upperBody.add(apronBib);

  const apronPocket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.20, 0.14, 0.024)),
    apronMat
  );
  apronPocket.position.set(0, 0.18, 0.232);
  upperBody.add(apronPocket);

  // Waist tie belt
  const waistTie = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.228, 0.014, 6, 18)),
    strapMat
  );
  waistTie.rotation.x = Math.PI / 2;
  waistTie.position.set(0, 0.31, 0.01);
  waistTie.scale.set(1.06, 0.85, 1.0);
  upperBody.add(waistTie);

  // Neck strap loop
  const neckStrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.115, 0.011, 6, 14)),
    strapMat
  );
  neckStrap.position.set(0, 0.59, 0.06);
  neckStrap.rotation.x = 0.82;
  upperBody.add(neckStrap);

  // ========================================================
  // 3. SCULPTED WEATHERED HEAD, BEARD & WATCH-CAP BEANIE
  // ========================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.65, 0.01);
  upperBody.add(headPivot);

  // Neck
  const neck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.09, 10)),
    skinMat
  );
  neck.position.set(0, 0.03, 0);
  headPivot.add(neck);

  // Sculpted cranium & jawline
  const headGeo = trackGeo(
    makeLathe(
      [
        [0.02, -0.02],
        [0.095, 0.01],
        [0.128, 0.07],
        [0.140, 0.14],
        [0.138, 0.21],
        [0.112, 0.27],
        [0.055, 0.30],
        [0.005, 0.31],
      ],
      16
    )
  );
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 0.01, 0);
  head.scale.set(0.96, 1.0, 1.04);
  head.castShadow = true;
  headPivot.add(head);

  // Ears
  const earGeo = trackGeo(new THREE.SphereGeometry(0.028, 8, 6));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(sx * 0.132, 0.155, -0.01);
    ear.scale.set(0.48, 1.15, 0.85);
    headPivot.add(ear);
  }

  // Brow ridge & eyes
  const brow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.16, 0.024, 0.045)),
    beardMat
  );
  brow.position.set(0, 0.192, 0.125);
  headPivot.add(brow);

  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.013, 8, 6));
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx * 0.045, 0.168, 0.128);
    headPivot.add(eye);
  }

  // Sculpted nose
  const nose = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.024, 0.062, 6)),
    skinMat
  );
  nose.position.set(0, 0.138, 0.148);
  nose.rotation.x = 0.28;
  headPivot.add(nose);

  // Multi-layered fisherman beard & overhanging mustache
  const beardMainGeo = trackGeo(
    makeLathe(
      [
        [0.01, -0.06],
        [0.072, -0.035],
        [0.112, 0.02],
        [0.126, 0.08],
        [0.115, 0.12],
      ],
      12
    )
  );
  const beardMain = new THREE.Mesh(beardMainGeo, beardMat);
  beardMain.position.set(0, 0.02, 0.035);
  beardMain.scale.set(0.98, 1.0, 0.92);
  beardMain.castShadow = true;
  headPivot.add(beardMain);

  const mustache = new THREE.Mesh(
    trackGeo(new THREE.CapsuleGeometry(0.018, 0.075, 5, 8)),
    beardMat
  );
  mustache.rotation.z = Math.PI / 2;
  mustache.position.set(0, 0.104, 0.138);
  headPivot.add(mustache);

  // Ribbed wool watch-cap beanie with folded cuff
  const beanieDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.152, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    beanieMat
  );
  beanieDome.position.set(0, 0.205, -0.005);
  beanieDome.scale.set(0.98, 1.05, 1.04);
  beanieDome.castShadow = true;
  headPivot.add(beanieDome);

  const beanieCuff = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.145, 0.030, 8, 18)),
    beanieMat
  );
  beanieCuff.rotation.x = Math.PI / 2;
  beanieCuff.position.set(0, 0.215, -0.004);
  beanieCuff.scale.set(0.98, 1.04, 1.0);
  headPivot.add(beanieCuff);

  // ========================================================
  // 4. ARTICULATED 2-JOINT ARMS + SCULPTED HANDS
  // ========================================================
  const upperArmGeo = trackGeo(
    makeLathe(
      [
        [0.060, -0.27],
        [0.068, -0.12],
        [0.074, 0.0],
      ],
      10
    )
  );
  const forearmGeo = trackGeo(
    makeLathe(
      [
        [0.048, -0.25],
        [0.056, -0.12],
        [0.060, 0.0],
      ],
      10
    )
  );
  const wristCuffGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.050, 0.035, 10));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.046, 8, 6));
  const thumbGeo = trackGeo(new THREE.CapsuleGeometry(0.013, 0.028, 4, 6));

  interface HumanArm {
    shoulder: THREE.Group;
    elbow: THREE.Group;
  }

  function makeArm(x: number): HumanArm {
    const shoulder = new THREE.Group();
    shoulder.position.set(x, 0.56, 0);
    upperBody.add(shoulder);

    const upper = new THREE.Mesh(upperArmGeo, sweaterMat);
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);

    const fore = new THREE.Mesh(forearmGeo, sweaterMat);
    fore.castShadow = true;
    elbow.add(fore);

    const cuff = new THREE.Mesh(wristCuffGeo, sweaterMat);
    cuff.position.set(0, -0.24, 0);
    elbow.add(cuff);

    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.285, 0.01);
    hand.scale.set(0.85, 1.15, 0.72);
    hand.castShadow = true;
    elbow.add(hand);

    const thumb = new THREE.Mesh(thumbGeo, skinMat);
    thumb.position.set(Math.sign(x) * -0.032, -0.275, 0.025);
    thumb.rotation.z = Math.sign(x) * 0.45;
    elbow.add(thumb);

    return { shoulder, elbow };
  }

  const armL = makeArm(0.285);
  const armR = makeArm(-0.285);

  // ========================================================
  // 5. DETAILED PROPS: SLATTED SUPPLY CRATE & CLIPBOARD
  // ========================================================
  const carriedCrate = new THREE.Group();
  carriedCrate.position.set(0, 0.28, 0.39);
  upperBody.add(carriedCrate);
  {
    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.30, 0.32)), crateDarkMat);
    core.castShadow = true;
    carriedCrate.add(core);
    // Horizontal wooden slats on front & sides
    const slatF = trackGeo(new THREE.BoxGeometry(0.46, 0.072, 0.022));
    const slatS = trackGeo(new THREE.BoxGeometry(0.022, 0.072, 0.36));
    for (const sy of [-0.11, 0, 0.11]) {
      for (const sz of [-0.165, 0.165]) {
        const s = new THREE.Mesh(slatF, crateMat);
        s.position.set(0, sy, sz);
        s.castShadow = true;
        carriedCrate.add(s);
      }
      for (const sx of [-0.22, 0.22]) {
        const s = new THREE.Mesh(slatS, crateMat);
        s.position.set(sx, sy, 0);
        carriedCrate.add(s);
      }
    }
  }

  // Clipboard with metallic top clip and lined inventory sheet
  const clipboardGroup = new THREE.Group();
  clipboardGroup.position.set(0.17, 0.26, 0.33);
  clipboardGroup.rotation.set(-0.58, -0.22, 0);
  const board = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.20, 0.26, 0.018)), clipboardMat);
  const paper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.165, 0.215, 0.022)), paperMat);
  paper.position.set(0, -0.01, 0.002);
  const clip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.026, 0.032)), clipMetalMat);
  clip.position.set(0, 0.11, 0.008);
  clipboardGroup.add(board, paper, clip);
  upperBody.add(clipboardGroup);

  // ========================================================
  // 6. GROUND VISION CONE & OVERHEAD SUSPICION BADGE (? / !)
  // ========================================================
  const coneGeo = trackGeo(
    new THREE.RingGeometry(
      0.45,
      5.8,
      20,
      1,
      -Math.PI / 2 - (50 * Math.PI) / 180,
      (100 * Math.PI) / 180
    )
  );
  const coneMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf6c26b,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const visionCone = new THREE.Mesh(coneGeo, coneMat);
  visionCone.rotation.x = -Math.PI / 2;
  visionCone.rotation.z = Math.PI; // align along +Z
  visionCone.position.y = 0.032;
  rig.add(visionCone);

  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 128;
  badgeCanvas.height = 128;
  const badgeCtx = badgeCanvas.getContext('2d')!;
  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(badgeTex);

  const badgeMat = trackMat(
    new THREE.SpriteMaterial({
      map: badgeTex,
      transparent: true,
      depthTest: false,
    })
  );
  const badgeSprite = new THREE.Sprite(badgeMat);
  badgeSprite.position.set(0, 2.28, 0);
  badgeSprite.scale.set(0.7, 0.7, 1);
  badgeSprite.visible = false;
  root.add(badgeSprite);

  let lastBadgeKey = '';

  function redrawBadge(symbol: '?' | '!', fill: number, color: string): void {
    const key = `${symbol}:${Math.round(fill * 20)}:${color}`;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;

    badgeCtx.clearRect(0, 0, 128, 128);
    badgeCtx.fillStyle = 'rgba(14, 20, 32, 0.88)';
    badgeCtx.beginPath();
    badgeCtx.arc(64, 64, 44, 0, Math.PI * 2);
    badgeCtx.fill();

    badgeCtx.strokeStyle = color;
    badgeCtx.lineWidth = 8;
    badgeCtx.beginPath();
    badgeCtx.arc(
      64,
      64,
      42,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, fill)
    );
    badgeCtx.stroke();

    badgeCtx.fillStyle = '#fff8ec';
    badgeCtx.font = '700 54px sans-serif';
    badgeCtx.textAlign = 'center';
    badgeCtx.textBaseline = 'middle';
    badgeCtx.fillText(symbol, 64, 68);
    badgeTex.needsUpdate = true;
  }

  let prevDist = 0;

  function update(state: ShopkeeperState, time: number, dt: number): void {
    root.position.set(state.x, 0, state.z);
    rig.rotation.y = state.facing;
    headPivot.rotation.y = state.headAngle;

    const deltaDist = state.distanceWalked - prevDist;
    prevDist = state.distanceWalked;
    const isMoving = deltaDist > 0.0005;

    const damp = 1 - Math.exp(-10 * dt);
    if (isMoving) {
      const phase = state.distanceWalked * 3.8;
      const swing = Math.sin(phase);
      const liftL = Math.max(0, Math.cos(phase));
      const liftR = Math.max(0, -Math.cos(phase));

      legL.hip.rotation.x = swing * 0.45;
      legL.knee.rotation.x = liftL * 0.55;
      legR.hip.rotation.x = -swing * 0.45;
      legR.knee.rotation.x = liftR * 0.55;

      rig.position.y = Math.abs(Math.cos(phase)) * 0.032;
      upperBody.rotation.y = -swing * 0.06;
    } else {
      legL.hip.rotation.x = THREE.MathUtils.lerp(legL.hip.rotation.x, 0, damp);
      legL.knee.rotation.x = THREE.MathUtils.lerp(legL.knee.rotation.x, 0.04, damp);
      legR.hip.rotation.x = THREE.MathUtils.lerp(legR.hip.rotation.x, 0, damp);
      legR.knee.rotation.x = THREE.MathUtils.lerp(legR.knee.rotation.x, 0.04, damp);
      rig.position.y = THREE.MathUtils.lerp(rig.position.y, Math.sin(time * 1.6) * 0.004, damp);
      upperBody.rotation.y = THREE.MathUtils.lerp(upperBody.rotation.y, 0, damp);
    }

    carriedCrate.visible = state.carryingBox;
    clipboardGroup.visible = !state.carryingBox && state.mode !== 'APPROACH';

    if (state.carryingBox) {
      armL.shoulder.rotation.x = THREE.MathUtils.lerp(armL.shoulder.rotation.x, -0.45, damp);
      armL.elbow.rotation.x = THREE.MathUtils.lerp(armL.elbow.rotation.x, -0.95, damp);
      armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, -0.45, damp);
      armR.elbow.rotation.x = THREE.MathUtils.lerp(armR.elbow.rotation.x, -0.95, damp);
    } else if (state.mode === 'APPROACH') {
      const swing = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.48 : 0;
      armL.shoulder.rotation.x = THREE.MathUtils.lerp(armL.shoulder.rotation.x, -swing, damp);
      armL.elbow.rotation.x = THREE.MathUtils.lerp(armL.elbow.rotation.x, -0.35, damp);
      armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, swing, damp);
      armR.elbow.rotation.x = THREE.MathUtils.lerp(armR.elbow.rotation.x, -0.35, damp);
    } else {
      // Holding clipboard in left arm, right arm relaxed or writing
      armL.shoulder.rotation.x = THREE.MathUtils.lerp(armL.shoulder.rotation.x, -0.35, damp);
      armL.elbow.rotation.x = THREE.MathUtils.lerp(armL.elbow.rotation.x, -0.95, damp);
      const rSwing = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.22 : -0.18;
      armR.shoulder.rotation.x = THREE.MathUtils.lerp(armR.shoulder.rotation.x, rSwing, damp);
      armR.elbow.rotation.x = THREE.MathUtils.lerp(
        armR.elbow.rotation.x,
        isMoving ? -0.25 : -0.65,
        damp
      );
    }

    // Vision cone tint & subtle opacity
    if (state.mode === 'APPROACH') {
      coneMat.color.setHex(0xe86446);
      coneMat.opacity = 0.2;
    } else if (state.mode === 'ALERT' || state.suspicion > 0.12) {
      coneMat.color.setHex(0xf7b94a);
      coneMat.opacity = 0.14;
    } else {
      coneMat.color.setHex(0xc8d9ef);
      coneMat.opacity = 0.055;
    }

    // Suspicion cue above head
    if (state.mode === 'APPROACH') {
      badgeSprite.visible = true;
      redrawBadge('!', 1, '#ef6b4a');
      badgeSprite.position.y = 2.30 + Math.sin(time * 7) * 0.04;
    } else if (state.mode === 'ALERT' || state.suspicion > 0.18) {
      badgeSprite.visible = true;
      redrawBadge('?', state.suspicion, '#f5b841');
      badgeSprite.position.y = 2.26;
    } else {
      badgeSprite.visible = false;
    }
  }

  return {
    root,
    update,
    dispose: () => {
      charTex.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
