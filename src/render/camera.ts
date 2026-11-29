import * as THREE from 'three';

/**
 * Orthographic isometric camera controller:
 * - Fixed 45° compass yaw and ~35° downward pitch
 * - Smooth exponential damping toward cat (+ subtle lookahead in facing direction)
 * - Clamped to Harbour Street (firehall to hospital, harbour to the south-row yards)
 * - Smooth title-screen hero framing that glides directly to the cat on Start
 */
export class IsometricCameraRig {
  public readonly camera: THREE.OrthographicCamera;
  private target = new THREE.Vector3(-1.2, 0.5, 2.2);
  private desired = new THREE.Vector3(-1.2, 0.5, 2.2);
  private frustumHeight = 10.6;
  private baseFrustum = 10.6;
  /** Zoom multiplier: >1 widens (title), eases to 1 during play. */
  private zoom = 1.22;
  private aspect = 16 / 9;

  // Offset yields 45° yaw in XZ and atan(22 / sqrt(22^2 + 22^2)) ≈ 35.26° isometric pitch
  private readonly isoOffset = new THREE.Vector3(22, 22, 22);

  constructor(width: number, height: number) {
    const aspect = Math.max(0.5, width / Math.max(1, height));
    const halfH = this.frustumHeight / 2;
    const halfW = halfH * aspect;
    this.camera = new THREE.OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      0.5,
      140
    );
    this.resize(width, height);
    this.applyCameraTransform();
  }

  public resize(width: number, height: number): void {
    this.aspect = Math.max(0.5, width / Math.max(1, height));
    // Close, diorama-like framing (reference art) — slightly tighter on phones
    // so the cat stays legible around the touch controls.
    this.baseFrustum = width < 900 ? 9.2 : 10.0;
    this.applyProjection();
  }

  private applyProjection(): void {
    this.frustumHeight = this.baseFrustum * this.zoom;
    const halfH = this.frustumHeight / 2;
    const halfW = halfH * this.aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  private easeZoom(target: number, dt: number): void {
    if (Math.abs(this.zoom - target) < 0.0005) return;
    this.zoom += (target - this.zoom) * (1 - Math.exp(-2.4 * dt));
    this.applyProjection();
  }

  public snapTo(x: number, y: number, z: number): void {
    this.target.set(x, y, z);
    this.desired.set(x, y, z);
    this.applyCameraTransform();
  }

  public updateTitleHero(time: number, dt: number): void {
    // Frame the iconic corner-store alley, striped awning, parked blue car, picket fence & blue house porch
    const swayX = Math.sin(time * 0.22) * 0.4;
    const swayZ = Math.cos(time * 0.18) * 0.3;
    this.desired.set(-1.2 + swayX, 0.6, 5.2 + swayZ);
    this.easeZoom(1.22, dt);
    const alpha = 1 - Math.exp(-3.2 * dt);
    this.target.lerp(this.desired, alpha);
    this.applyCameraTransform();
  }

  public updateFollow(
    catX: number,
    catY: number,
    catZ: number,
    catFacing: number,
    dt: number
  ): void {
    // Frame the cat with gentle space ahead to read the next crossing
    const lookAhead = 1.65;
    const tx = THREE.MathUtils.clamp(catX + Math.sin(catFacing) * lookAhead, -43.0, 44.0);
    const tz = THREE.MathUtils.clamp(catZ + Math.cos(catFacing) * lookAhead, -13.5, 26.0);
    const ty = catY * 0.45 + 0.4;

    this.desired.set(tx, ty, tz);
    this.easeZoom(1.0, dt);
    const alpha = 1 - Math.exp(-5.8 * dt);
    this.target.lerp(this.desired, alpha);
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    this.camera.position.copy(this.target).add(this.isoOffset);
    this.camera.lookAt(this.target);
  }
}
