import type { InputSnapshot } from '../world/types';

/**
 * Unified keyboard + touch input manager.
 * Keeps held states separate from single-frame pressed edges (interact, jump, pause, mute)
 * and clears all held state on blur / visibility change so keys never stick.
 */
export class ControlsManager {
  private keys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSneak = false;
  private touchSniff = false;

  private interactQueued = false;
  private jumpQueued = false;

  private onPauseCallback: (() => void) | null = null;
  private onMuteCallback: (() => void) | null = null;
  private onStartKeyCallback: (() => void) | null = null;
  private isGameplayActive: () => boolean;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;

  constructor(callbacks?: {
    onPause?: () => void;
    onMute?: () => void;
    onStartKey?: () => void;
    isGameplayActive?: () => boolean;
  }) {
    this.onPauseCallback = callbacks?.onPause ?? null;
    this.onMuteCallback = callbacks?.onMute ?? null;
    this.onStartKeyCallback = callbacks?.onStartKey ?? null;
    this.isGameplayActive = callbacks?.isGameplayActive ?? (() => true);

    this.boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
    this.boundBlur = () => this.clearHeld();
    this.boundVisibility = () => {
      if (document.hidden) {
        this.clearHeld();
      }
    };
  }

  public attach(): void {
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.clearHeld();
  }

  public clearHeld(): void {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSneak = false;
    this.touchSniff = false;
    this.interactQueued = false;
    this.jumpQueued = false;
  }

  public setTouchStick(x: number, y: number): void {
    // Dead zone + smooth magnitude preservation
    const mag = Math.hypot(x, y);
    if (mag < 0.12) {
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      return;
    }
    const scaled = Math.min(1, (mag - 0.12) / 0.88);
    this.touchMoveX = (x / mag) * scaled;
    this.touchMoveY = (y / mag) * scaled;
  }

  public setTouchSneak(active: boolean): void {
    this.touchSneak = active;
  }

  public setTouchSniff(active: boolean): void {
    this.touchSniff = active;
  }

  public triggerInteract(): void {
    this.interactQueued = true;
  }

  public triggerJump(): void {
    this.jumpQueued = true;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    const active = this.isGameplayActive();
    const target = e.target as HTMLElement | null;
    const inFormControl =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target instanceof HTMLButtonElement;

    // Prevent page scroll on arrows / space only during active gameplay (never hijack modal sliders/buttons)
    if (
      active &&
      (code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space')
    ) {
      e.preventDefault();
    }

    const isRepeat = e.repeat || this.keys.has(code);
    if (active) {
      this.keys.add(code);
    }

    if (isRepeat) return;

    if (code === 'Escape' || code === 'KeyP') {
      this.onPauseCallback?.();
      return;
    }

    if (code === 'KeyM') {
      this.onMuteCallback?.();
      return;
    }

    if (!active && !inFormControl && (code === 'Enter' || code === 'Space')) {
      this.onStartKeyCallback?.();
      return;
    }

    if (!active) return;

    if (code === 'Space') {
      this.jumpQueued = true;
      return;
    }

    if (code === 'KeyE') {
      this.interactQueued = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  /**
   * Produces a single fixed-step InputSnapshot and consumes one-shot edges.
   */
  public sample(): InputSnapshot {
    let kbX = 0;
    let kbY = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbX += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbX -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbY += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbY -= 1;

    const hasKbMove = kbX !== 0 || kbY !== 0;
    const moveX = hasKbMove ? kbX : this.touchMoveX;
    const moveY = hasKbMove ? kbY : this.touchMoveY;

    const sneak =
      this.touchSneak ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');
    const sniff = this.touchSniff || this.keys.has('KeyQ');

    const interactPressed = this.interactQueued;
    const jumpPressed = this.jumpQueued;
    this.interactQueued = false;
    this.jumpQueued = false;

    return {
      moveX,
      moveY,
      sneak,
      sniff,
      interactPressed,
      jumpPressed,
    };
  }
}
