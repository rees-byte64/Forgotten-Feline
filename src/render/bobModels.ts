import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Offline Bob-modeled GLB loader for Forgotten Feline.
 *
 * Models are authored in `assets/bob/*.pipe`, validated with `bob eval --json`,
 * and exported to `public/models/*.glb` (Y-up glTF, metres). Because
 * `createTownVisual` builds synchronously, callers keep procedural fallback
 * meshes mounted on frame 0 and swap in the loaded Bob parts once ready.
 */

export interface BobAssetHandle {
  /** Base path used when fetching `/models/<name>.glb` (handles GitHub Pages export). */
  loadModel: (name: string, groupName: string) => Promise<THREE.Group | null>;
  /** Cancel all pending swaps and free every geometry/material loaded through this handle. */
  dispose: () => void;
}

export interface BobPartSpec {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

const MODEL_BASE_PATH = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/models`;

function disposeObjectResources(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) m.dispose();
    }
  });
}

/**
 * Create a scoped loader whose loaded geometries and materials are tracked for
 * disposal when the town tears down. Never throws on missing/offline fetches so
 * the procedural fallback geometry remains visible.
 */
export function createBobModelLoader(): BobAssetHandle {
  const loader = new GLTFLoader();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  let disposed = false;

  async function loadModel(name: string, groupName: string): Promise<THREE.Group | null> {
    if (disposed || typeof window === 'undefined') return null;
    try {
      const gltf = await loader.loadAsync(`${MODEL_BASE_PATH}/${name}.glb`);
      if (disposed) {
        disposeObjectResources(gltf.scene);
        return null;
      }

      // Bob `--scene` GLBs include lights and cameras alongside the named group node.
      const source = gltf.scene.getObjectByName(groupName) ?? gltf.scene;
      const out = new THREE.Group();
      out.name = `Bob:${name}`;

      source.updateMatrixWorld(true);
      const invSource = new THREE.Matrix4().copy(source.matrixWorld).invert();
      const rel = new THREE.Matrix4();

      const meshes: THREE.Mesh[] = [];
      source.traverse((child) => {
        if (child instanceof THREE.Mesh && !Array.isArray(child.material)) {
          meshes.push(child);
        }
      });

      for (const src of meshes) {
        const geo = src.geometry.clone();
        rel.multiplyMatrices(invSource, src.matrixWorld);
        geo.applyMatrix4(rel);
        ownedGeos.push(geo);

        if (Array.isArray(src.material)) continue;
        const mat = src.material.clone();
        ownedMats.push(mat);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = src.name;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        out.add(mesh);
      }

      // Release original loader instances (we kept cloned geometry/materials above).
      disposeObjectResources(gltf.scene);
      return out.children.length > 0 ? out : null;
    } catch {
      return null;
    }
  }

  return {
    loadModel,
    dispose: () => {
      disposed = true;
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      ownedGeos.length = 0;
      ownedMats.length = 0;
    },
  };
}

/**
 * Extract named sub-meshes from a loaded Bob group into an array of
 * `{ name, geometry, material }` specs for building town-wide `InstancedMesh`es.
 */
export function extractBobParts(group: THREE.Group): BobPartSpec[] {
  const parts: BobPartSpec[] = [];
  for (const child of group.children) {
    if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
      parts.push({ name: child.name, geometry: child.geometry, material: child.material });
    }
  }
  return parts;
}
