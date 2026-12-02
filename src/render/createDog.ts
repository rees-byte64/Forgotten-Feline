import * as THREE from 'three';
import type { NpcState } from '../world/types';
import type { DogTextureSet } from './characterTextures';

export interface DogVisual {
  root: THREE.Group;
  update: (state: NpcState, time: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Articulated coastal Yard Dog (Day 2+ scent-patrol hazard) matching
 * Forgotten Feline's handcrafted Nova Scotia diorama style.
 */
export function createDogVisual(
  dogTex: DogTextureSet,
  contactShadowTex: THREE.CanvasTexture
): DogVisual {
  const root = new THREE.Group();
  root.name = 'YardDog';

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

  const coatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dogTex.furAlbedo,
      bumpMap: dogTex.furBump,
      bumpScale: 0.015,
      roughness: 0.85,
    })
  );
  const muzzleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.88 }));
  const collarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa62c24, roughness: 0.5 }));
  const tagMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9b34a, roughness: 0.25, metalness: 0.85 })
  );
  const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x161414, roughness: 0.2 }));

  const shadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.42, 16)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.016;
  root.add(shadow);

  const rig = new THREE.Group();
  root.add(rig);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.36, 0);
  rig.add(bodyGroup);

  // Ribcage & waist/haunches
  const chest = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.145, 0.22, 6, 12)), coatMat);
  chest.rotation.x = Math.PI / 2;
  chest.position.set(0, 0.02, 0.09);
  chest.scale.set(0.95, 1.0, 1.05);
  chest.castShadow = true;
  bodyGroup.add(chest);

  const rump = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.12, 0.16, 6, 12)), coatMat);
  rump.rotation.x = Math.PI / 2;
  rump.position.set(0, 0.01, -0.13);
  rump.castShadow = true;
  bodyGroup.add(rump);

  // Collar + brass tag
  const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.115, 0.018, 6, 14)), collarMat);
  collar.position.set(0, 0.1, 0.23);
  collar.rotation.x = Math.PI / 2 - 0.55;
  bodyGroup.add(collar);

  const tag = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 8)), tagMat);
  tag.position.set(0, 0.01, 0.31);
  tag.rotation.x = Math.PI / 2;
  bodyGroup.add(tag);

  // Neck + sculpted head + snout + floppy ears
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.14, 0.24);
  bodyGroup.add(headPivot);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.088, 0.105, 0.14, 10)), coatMat);
  neck.position.set(0, 0.02, 0.02);
  neck.rotation.x = 0.45;
  neck.castShadow = true;
  headPivot.add(neck);

  const cranium = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.112, 12, 10)), coatMat);
  cranium.position.set(0, 0.1, 0.06);
  cranium.scale.set(0.95, 0.92, 1.08);
  cranium.castShadow = true;
  headPivot.add(cranium);

  const snout = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.052, 0.075, 4, 8)), coatMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.075, 0.16);
  snout.castShadow = true;
  headPivot.add(snout);

  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.024, 8, 6)), muzzleMat);
  nose.position.set(0, 0.095, 0.22);
  headPivot.add(nose);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.014, 6, 6)), eyeMat);
    eye.position.set(sx * 0.048, 0.125, 0.15);
    headPivot.add(eye);

    const ear = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.028, 0.085, 4, 6)), muzzleMat);
    ear.position.set(sx * 0.102, 0.08, 0.055);
    ear.rotation.set(0.18, 0, sx * 0.26);
    ear.scale.set(0.55, 1.0, 0.9);
    ear.castShadow = true;
    headPivot.add(ear);
  }

  // Tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.07, -0.25);
  bodyGroup.add(tailPivot);
  const tail = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.024, 0.18, 4, 8)), coatMat);
  tail.position.set(0, 0.08, -0.06);
  tail.rotation.x = -0.68;
  tail.castShadow = true;
  tailPivot.add(tail);

  // 4 Legs
  const legGeo = trackGeo(new THREE.CapsuleGeometry(0.036, 0.24, 5, 8));
  const pawGeo = trackGeo(new THREE.SphereGeometry(0.042, 8, 6));
  const legs: THREE.Group[] = [];
  for (const [lx, lz] of [
    [0.09, 0.16],
    [-0.09, 0.16],
    [0.085, -0.17],
    [-0.085, -0.17],
  ] as [number, number][]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, -0.02, lz);
    bodyGroup.add(pivot);
    const mesh = new THREE.Mesh(legGeo, coatMat);
    mesh.position.set(0, -0.15, 0);
    mesh.castShadow = true;
    pivot.add(mesh);
    const paw = new THREE.Mesh(pawGeo, coatMat);
    paw.position.set(0, -0.31, 0.02);
    paw.scale.set(0.95, 0.65, 1.25);
    pivot.add(paw);
    legs.push(pivot);
  }

  // Scent / alert badge (? / !)
  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 128;
  badgeCanvas.height = 128;
  const badgeCtx = badgeCanvas.getContext('2d')!;
  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(badgeTex);
  const badgeSprite = new THREE.Sprite(
    trackMat(new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false }))
  );
  badgeSprite.position.set(0, 1.05, 0);
  badgeSprite.scale.set(0.58, 0.58, 1);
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
    badgeCtx.arc(64, 64, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.08, fill));
    badgeCtx.stroke();
    badgeCtx.fillStyle = '#fff8ec';
    badgeCtx.font = '700 54px sans-serif';
    badgeCtx.textAlign = 'center';
    badgeCtx.textBaseline = 'middle';
    badgeCtx.fillText(symbol, 64, 68);
    badgeTex.needsUpdate = true;
  }

  let prevDist = 0;

  function update(state: NpcState, time: number, dt: number): void {
    root.visible = state.active;
    if (!state.active) return;

    root.position.set(state.x, 0, state.z);
    rig.rotation.y = state.facing;

    const deltaDist = state.distanceWalked - prevDist;
    prevDist = state.distanceWalked;
    const isMoving = deltaDist > 0.0004;
    const damp = dt > 0 ? 1 - Math.exp(-12 * dt) : 1;

    if (isMoving) {
      const ph = state.distanceWalked * 7.2;
      legs[0].rotation.x = Math.sin(ph) * 0.45;
      legs[3].rotation.x = Math.sin(ph) * 0.45;
      legs[1].rotation.x = -Math.sin(ph) * 0.45;
      legs[2].rotation.x = -Math.sin(ph) * 0.45;
      bodyGroup.position.y = 0.36 + Math.abs(Math.cos(ph)) * 0.025;
      tailPivot.rotation.z = Math.sin(time * 9) * 0.35;
    } else {
      for (const l of legs) l.rotation.x = THREE.MathUtils.lerp(l.rotation.x, 0, damp);
      bodyGroup.position.y = THREE.MathUtils.lerp(
        bodyGroup.position.y,
        0.36 + Math.sin(time * 2.5) * 0.005,
        damp
      );
      tailPivot.rotation.z = Math.sin(time * (state.mode === 'APPROACH' ? 14 : 4.5)) * 0.35;
    }

    if (state.mode === 'APPROACH') {
      headPivot.rotation.x = -0.18 + Math.sin(time * 12) * 0.12;
      badgeSprite.visible = true;
      redrawBadge('!', 1, '#ef6b4a');
      badgeSprite.position.y = 1.08 + Math.sin(time * 7) * 0.03;
    } else if (state.mode === 'ALERT' || state.suspicion > 0.18) {
      headPivot.rotation.x = -0.1;
      badgeSprite.visible = true;
      redrawBadge('?', state.suspicion, '#f5b841');
      badgeSprite.position.y = 1.04;
    } else {
      headPivot.rotation.x = Math.sin(time * 1.4) * 0.06;
      badgeSprite.visible = false;
    }
  }

  return {
    root,
    update,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
