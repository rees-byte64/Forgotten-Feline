/**
 * On touch devices, go fullscreen and lock to landscape. Must be called from
 * a user gesture (a tap). Fullscreen gives back the ~15% of height the
 * browser's address bar takes on a landscape phone, and the landscape lock
 * means starting from portrait rotates straight into the game. Both calls
 * are best-effort: unsupported browsers (iOS Safari) simply keep the page as
 * it is, and desktops are left alone (F11 is the user's choice there).
 */
export function enterImmersiveMode(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!window.matchMedia?.('(any-pointer: coarse)').matches) return;
  const el = document.documentElement;
  if (document.fullscreenElement || typeof el.requestFullscreen !== 'function') return;
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(() => {
      // `lock` is missing from some TS DOM typings and some browsers
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: 'landscape') => Promise<void>;
      };
      return orientation.lock?.('landscape');
    })
    .catch(() => {
      /* Declined or unsupported: play in the browser window as before */
    });
}
