import * as THREE from 'three';
import type { ShopkeeperState } from '../world/types';

export interface ShopkeeperVisual {
  root: THREE.Group;
  update: (state: ShopkeeperState, time: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Composite 10-part harbour corner-store clerk matching the reference concept:
 * dark knit beanie, grey fisherman sweater, canvas apron, boots, carried supply crate,
 * animated walk cycle, head turn, and readable suspicion cue (? / !).
 */
export function createShopkeeperVisual(
  contactShadowTex: THREE.CanvasTexture
): ShopkeeperVisual {
  const root = new THREE.Group();
  root.name = 'CornerStoreShopkeeper';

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

  const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.85 }));
  const bootMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1715, roughness: 0.48 }));
  const sweaterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x454d59, roughness: 0.9 }));
  const apronMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4cbb8, roughness: 0.78 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc99c7e, roughness: 0.65 }));
  const beardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4d4a49, roughness: 0.92 }));
  const beanieMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.92 }));
  const crateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8d633b, roughness: 0.82 }));
  const clipboardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a512e, roughness: 0.75 }));
  const paperMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xebe3d3, roughness: 0.9 }));

  // Contact shadow
  const shadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.48, 18)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      })
    )
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.018;
  root.add(shadow);

  const rig = new THREE.Group();
  root.add(rig);

  // Legs
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.075, 0.74, 8));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.14, 0.24));

  function makeLeg(x: number): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.76, 0);
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.y = -0.35;
    leg.castShadow = true;
    pivot.add(leg);
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.69, 0.04);
    boot.castShadow = true;
    pivot.add(boot);
    rig.add(pivot);
    return pivot;
  }

  const legL = makeLeg(0.12);
  const legR = makeLeg(-0.12);

  // Torso + Apron
  const torso = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.64, 10)),
    sweaterMat
  );
  torso.position.y = 1.06;
  torso.castShadow = true;
  rig.add(torso);

  const apron = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.42, 0.72, 0.14)),
    apronMat
  );
  apron.position.set(0, 0.88, 0.17);
  apron.castShadow = true;
  rig.add(apron);

  // Head + Beard + Knit Beanie
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.44, 0);
  rig.add(headPivot);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.165, 12, 10)), skinMat);
  head.position.y = 0.11;
  head.castShadow = true;
  headPivot.add(head);

  const beard = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 10, 8)), beardMat);
  beard.position.set(0, 0.04, 0.06);
  beard.scale.set(0.95, 0.85, 0.85);
  headPivot.add(beard);

  const beanie = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.175, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    beanieMat
  );
  beanie.position.y = 0.15;
  beanie.castShadow = true;
  headPivot.add(beanie);

  const beanieCuff = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.165, 0.032, 6, 14)),
    beanieMat
  );
  beanieCuff.rotation.x = Math.PI / 2;
  beanieCuff.position.y = 0.16;
  headPivot.add(beanieCuff);

  // Arms
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.06, 0.52, 8));
  const armL = new THREE.Group();
  armL.position.set(0.29, 1.32, 0);
  const armLMesh = new THREE.Mesh(armGeo, sweaterMat);
  armLMesh.position.y = -0.22;
  armLMesh.castShadow = true;
  armL.add(armLMesh);
  rig.add(armL);

  const armR = new THREE.Group();
  armR.position.set(-0.29, 1.32, 0);
  const armRMesh = new THREE.Mesh(armGeo, sweaterMat);
  armRMesh.position.y = -0.22;
  armRMesh.castShadow = true;
  armR.add(armRMesh);
  rig.add(armR);

  // Carried supply box (visible during loading bay leg of routine)
  const carriedCrate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.46, 0.34, 0.36)),
    crateMat
  );
  carriedCrate.position.set(0, 1.04, 0.38);
  carriedCrate.castShadow = true;
  rig.add(carriedCrate);

  // Clipboard (visible when not carrying crate)
  const clipboardGroup = new THREE.Group();
  clipboardGroup.position.set(0.18, 1.02, 0.32);
  clipboardGroup.rotation.set(-0.55, -0.2, 0);
  const board = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.26, 0.02)), clipboardMat);
  const paper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.22, 0.024)), paperMat);
  clipboardGroup.add(board, paper);
  rig.add(clipboardGroup);

  // Subtle ground vision cone wedge (becomes more visible as suspicion rises)
  const coneGeo = trackGeo(
    new THREE.RingGeometry(0.45, 5.8, 20, 1, -Math.PI / 2 - (50 * Math.PI) / 180, (100 * Math.PI) / 180)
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

  // Readable overhead suspicion badge sprite (? or !)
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
  badgeSprite.position.set(0, 2.25, 0);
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

    // Progress arc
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
      const swing = Math.sin(phase) * 0.48;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      rig.position.y = Math.abs(Math.cos(phase)) * 0.03;
    } else {
      legL.rotation.x = THREE.MathUtils.lerp(legL.rotation.x, 0, damp);
      legR.rotation.x = THREE.MathUtils.lerp(legR.rotation.x, 0, damp);
      rig.position.y = THREE.MathUtils.lerp(rig.position.y, 0, damp);
    }

    carriedCrate.visible = state.carryingBox;
    clipboardGroup.visible = !state.carryingBox && state.mode !== 'APPROACH';

    if (state.carryingBox) {
      armL.rotation.x = -0.85;
      armR.rotation.x = -0.85;
    } else if (state.mode === 'APPROACH') {
      const swing = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.55 : 0;
      armL.rotation.x = -swing;
      armR.rotation.x = swing;
    } else {
      armL.rotation.x = -0.55;
      armR.rotation.x = isMoving ? Math.sin(state.distanceWalked * 3.8) * 0.25 : -0.15;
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
      badgeSprite.position.y = 2.28 + Math.sin(time * 7) * 0.04;
    } else if (state.mode === 'ALERT' || state.suspicion > 0.18) {
      badgeSprite.visible = true;
      redrawBadge('?', state.suspicion, '#f5b841');
      badgeSprite.position.y = 2.24;
    } else {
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
