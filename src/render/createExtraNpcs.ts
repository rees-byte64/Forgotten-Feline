import * as THREE from 'three';
import type { NpcState, WorldDef } from '../world/types';

export interface ExtraNpcsVisual {
  root: THREE.Group;
  update: (npcs: readonly NpcState[], time: number, dt: number) => void;
  dispose: () => void;
}

interface ExtraNpcRig {
  id: string;
  kind: 'neighbour' | 'dog';
  group: THREE.Group;
  body: THREE.Group;
  legs: THREE.Group[];
  tail?: THREE.Group;
  badgeSprite?: THREE.Sprite;
  redrawBadge?: (symbol: '?' | '!', fill: number, color: string) => void;
  prevDist: number;
}

/**
 * Lightweight procedural diorama meshes for Day 2+ generalised NPCs
 * (Kind Neighbour & Yard Dog). Hidden when `npc.active === false` so Day 1
 * incurs zero extra draw calls. Every geometry, material, and canvas texture
 * is tracked and freed in `dispose()`.
 */
export function createExtraNpcsVisual(
  world: WorldDef,
  contactShadowTex: THREE.CanvasTexture
): ExtraNpcsVisual {
  const root = new THREE.Group();
  root.name = 'ExtraNpcsRoot';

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

  const rigs: ExtraNpcRig[] = [];

  for (const def of world.npcs ?? []) {
    if (def.kind === 'neighbour') {
      const group = new THREE.Group();
      group.name = `Npc:${def.id}`;
      group.visible = false;

      const shadow = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.42, 16)),
        trackMat(
          new THREE.MeshBasicMaterial({
            map: contactShadowTex,
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
          })
        )
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.025;
      group.add(shadow);

      const body = new THREE.Group();
      group.add(body);

      const coatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb84c3c, roughness: 0.85 }));
      const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2a364b, roughness: 0.88 }));
      const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a486, roughness: 0.65 }));
      const scarfMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6d4a8, roughness: 0.9 }));
      const hatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4d44, roughness: 0.9 }));

      const legs: THREE.Group[] = [];
      for (const lx of [-0.11, 0.11]) {
        const legPivot = new THREE.Group();
        legPivot.position.set(lx, 0.72, 0);
        const legMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.72, 0.16)), pantsMat);
        legMesh.position.y = -0.36;
        legMesh.castShadow = true;
        legPivot.add(legMesh);
        body.add(legPivot);
        legs.push(legPivot);
      }

      const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.62, 0.26)), coatMat);
      torso.position.y = 1.03;
      torso.castShadow = true;
      body.add(torso);

      const scarf = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.17, 0.1, 10)), scarfMat);
      scarf.position.y = 1.36;
      body.add(scarf);

      const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 12, 10)), skinMat);
      head.position.y = 1.5;
      head.castShadow = true;
      body.add(head);

      const beanie = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55)), hatMat);
      beanie.position.y = 1.53;
      body.add(beanie);

      root.add(group);
      rigs.push({ id: def.id, kind: 'neighbour', group, body, legs, prevDist: 0 });
    } else if (def.kind === 'dog') {
      const group = new THREE.Group();
      group.name = `Npc:${def.id}`;
      group.visible = false;

      const shadow = new THREE.Mesh(
        trackGeo(new THREE.CircleGeometry(0.44, 16)),
        trackMat(
          new THREE.MeshBasicMaterial({
            map: contactShadowTex,
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
          })
        )
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.025;
      group.add(shadow);

      const body = new THREE.Group();
      group.add(body);

      const furMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.88 }));
      const bellyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb88656, roughness: 0.9 }));
      const collarMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb82e28, roughness: 0.5 }));
      const darkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.35 }));

      const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.28, 0.62)), furMat);
      torso.position.set(0, 0.38, 0);
      torso.castShadow = true;
      body.add(torso);

      const chest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.22, 0.24)), bellyMat);
      chest.position.set(0, 0.36, 0.2);
      body.add(chest);

      const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.27, 0.07, 0.1)), collarMat);
      collar.position.set(0, 0.45, 0.28);
      body.add(collar);

      const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.23, 0.22, 0.24)), furMat);
      head.position.set(0, 0.52, 0.36);
      head.castShadow = true;
      body.add(head);

      const snout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.11, 0.14)), bellyMat);
      snout.position.set(0, 0.48, 0.51);
      body.add(snout);

      const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.05, 0.04)), darkMat);
      nose.position.set(0, 0.51, 0.58);
      body.add(nose);

      for (const ex of [-0.11, 0.11]) {
        const ear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.12, 0.08)), darkMat);
        ear.position.set(ex, 0.54, 0.34);
        ear.rotation.z = ex > 0 ? -0.18 : 0.18;
        body.add(ear);
      }

      const legs: THREE.Group[] = [];
      for (const [lx, lz] of [
        [-0.11, 0.21],
        [0.11, 0.21],
        [-0.11, -0.21],
        [0.11, -0.21],
      ] as [number, number][]) {
        const pivot = new THREE.Group();
        pivot.position.set(lx, 0.28, lz);
        const legMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.28, 0.09)), furMat);
        legMesh.position.y = -0.14;
        legMesh.castShadow = true;
        pivot.add(legMesh);
        body.add(pivot);
        legs.push(pivot);
      }

      const tail = new THREE.Group();
      tail.position.set(0, 0.46, -0.3);
      const tailMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.22, 0.06)), furMat);
      tailMesh.position.set(0, 0.1, -0.04);
      tailMesh.rotation.x = -0.45;
      tail.add(tailMesh);
      body.add(tail);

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
      badgeSprite.scale.set(0.56, 0.56, 1);
      badgeSprite.visible = false;
      group.add(badgeSprite);

      let lastBadgeKey = '';
      const redrawBadge = (symbol: '?' | '!', fill: number, color: string) => {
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
      };

      root.add(group);
      rigs.push({ id: def.id, kind: 'dog', group, body, legs, tail, badgeSprite, redrawBadge, prevDist: 0 });
    }
  }

  function update(npcs: readonly NpcState[], time: number, dt: number): void {
    const damp = 1 - Math.exp(-10 * dt);
    for (let i = 0; i < rigs.length; i++) {
      const rig = rigs[i];
      const npc = npcs[i];
      if (!npc || !npc.active) {
        rig.group.visible = false;
        continue;
      }
      rig.group.visible = true;
      rig.group.position.set(npc.x, 0, npc.z);
      rig.body.rotation.y = npc.facing;

      const deltaDist = npc.distanceWalked - rig.prevDist;
      rig.prevDist = npc.distanceWalked;
      const moving = deltaDist > 0.0005;

      if (rig.kind === 'neighbour') {
        const swing = moving ? Math.sin(npc.distanceWalked * 4.0) * 0.4 : 0;
        rig.legs[0].rotation.x = THREE.MathUtils.lerp(rig.legs[0].rotation.x, swing, damp);
        rig.legs[1].rotation.x = THREE.MathUtils.lerp(rig.legs[1].rotation.x, -swing, damp);
        rig.body.position.y = moving ? Math.abs(Math.cos(npc.distanceWalked * 4.0)) * 0.025 : Math.sin(time * 1.5) * 0.004;
      } else {
        const gait = npc.distanceWalked * 7.2;
        const swing = moving ? Math.sin(gait) * 0.5 : 0;
        rig.legs[0].rotation.x = THREE.MathUtils.lerp(rig.legs[0].rotation.x, swing, damp);
        rig.legs[3].rotation.x = THREE.MathUtils.lerp(rig.legs[3].rotation.x, swing, damp);
        rig.legs[1].rotation.x = THREE.MathUtils.lerp(rig.legs[1].rotation.x, -swing, damp);
        rig.legs[2].rotation.x = THREE.MathUtils.lerp(rig.legs[2].rotation.x, -swing, damp);
        rig.body.position.y = moving ? Math.abs(Math.cos(gait)) * 0.02 : 0;

        if (rig.tail) {
          const wagSpeed = npc.mode === 'APPROACH' ? 14 : npc.mode === 'ALERT' ? 8 : 3.5;
          rig.tail.rotation.z = Math.sin(time * wagSpeed) * (npc.mode === 'APPROACH' ? 0.35 : 0.22);
        }
        if (rig.badgeSprite && rig.redrawBadge) {
          if (npc.mode === 'APPROACH') {
            rig.badgeSprite.visible = true;
            rig.redrawBadge('!', 1, '#ef6b4a');
            rig.badgeSprite.position.y = 1.05 + Math.sin(time * 7) * 0.03;
          } else if (npc.mode === 'ALERT' || npc.suspicion > 0.18) {
            rig.badgeSprite.visible = true;
            rig.redrawBadge('?', npc.suspicion, '#f5b841');
            rig.badgeSprite.position.y = 1.02;
          } else {
            rig.badgeSprite.visible = false;
          }
        }
      }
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
