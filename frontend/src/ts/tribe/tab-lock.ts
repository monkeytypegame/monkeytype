// one tribe connection per browser: a tab connects only while it holds this
// lock, released on disconnect and when the tab closes. A roadblock for
// honest players, not a defence: a private window or another browser has
// its own locks
const LOCK_NAME = "tribe-connection";

let release: (() => void) | undefined;

/**
 * Takes the browser's tribe lock, or keeps it if this tab has it: false
 * while another tab holds it. Browsers without navigator.locks always get
 * it.
 */
export async function takeTabLock(
  locks: LockManager | null | undefined = navigator.locks,
): Promise<boolean> {
  if (release !== undefined) return true;
  if (locks === null || locks === undefined) return true;
  return new Promise((resolve) => {
    void locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
      if (lock === null) {
        resolve(false);
        return;
      }
      // held until releaseTabLock
      await new Promise<void>((done) => {
        release = done;
        resolve(true);
      });
    });
  });
}

/** Lets another tab connect. */
export function releaseTabLock(): void {
  release?.();
  release = undefined;
}
