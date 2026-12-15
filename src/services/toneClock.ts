// Tone has one transport. Claim it before awaiting browser permission or
// sample loads so a later tap also cancels a pending start.
let owner: (() => void) | null = null;

export function takeToneClock(cleanup: () => void) {
  owner?.();
  const release = () => {
    if (owner !== release) return;
    owner = null;
    cleanup();
  };
  owner = release;
  return release;
}

export function stopToneClock() {
  owner?.();
}
