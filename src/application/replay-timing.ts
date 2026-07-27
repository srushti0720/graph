/**
 * Scales every delay used to pace a replay: the demo's typing and beats, and the
 * hardcoded provider's per-chunk streaming. Tests set this to 0 so they exercise
 * the same code paths without waiting out stage timing.
 */
function configuredSpeed(): number {
  const raw = Number(process.env.NEXT_PUBLIC_REPLAY_SPEED);
  return Number.isFinite(raw) && raw >= 0 ? raw : 1;
}

/**
 * 1 is stage pace. Lower is faster; 0 removes the timers entirely, which is also
 * the only way a replay finishes promptly in a backgrounded tab, where browsers
 * clamp every timer regardless of the delay requested.
 */
let speed = configuredSpeed();

export function setReplaySpeed(multiplier: number): void {
  speed = Math.max(0, multiplier);
}

export function replayScale(): number {
  return speed;
}

export function replayDelay(ms: number): Promise<void> {
  const scaled = ms * speed;
  if (scaled <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => globalThis.setTimeout(resolve, scaled));
}
