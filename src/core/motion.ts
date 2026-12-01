/** Smooth 0..1..0 motion with zero velocity at each endpoint. */
export function smoothPingPong(elapsedSeconds: number, cycleSeconds: number): number {
  if (cycleSeconds <= 0) {
    throw new Error('Cycle duration must be positive.');
  }

  const phase = ((elapsedSeconds % cycleSeconds) + cycleSeconds) % cycleSeconds;
  return 0.5 - 0.5 * Math.cos((phase / cycleSeconds) * Math.PI * 2);
}
