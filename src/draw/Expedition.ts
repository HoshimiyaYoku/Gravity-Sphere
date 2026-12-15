import { indexAtWheelAngle, type energyDraw } from './miniGameDraw';

export const EXPEDITIONS = { bridge: '星桥寻宝', resonance: '双星共鸣' } as const;
export type Expedition = keyof typeof EXPEDITIONS;
export const CHESTS_PER_TRIP = 3;
export const BRIDGE = [10, 15, 20, 40, 20, 15, 10] as const;
const resonancePayouts = [50, 30, 20, 10, 10, 10, 20, 30] as const;
export const OPEN_AT = 0.84;
export const CHEST_DURATION = 2.65;
type Supply = ReturnType<typeof energyDraw>;

// A complete out-and-back sweep spends equal time above each arch.
export function bridgePosition(angle: number) {
  const phase = angle / (Math.PI * 2);
  return BRIDGE.length * (1 - Math.abs(2 * (phase - Math.floor(phase)) - 1));
}

export function expeditionSample(game: Expedition, angle: number) {
  if (game === 'bridge') {
    const index = Math.min(BRIDGE.length - 1, Math.floor(bridgePosition(angle)));
    return { index, amount: BRIDGE[index]! };
  }
  // The two stars move in opposite directions. Read their relative angle.
  const index = indexAtWheelAngle(2 * angle, resonancePayouts.length);
  return { index, amount: resonancePayouts[index]! };
}

/** The result is fixed at full charge. Presentation never chooses or releases a prize. */
export class RelicVault {
  private queue: Supply[] = [];
  private elapsed = 0;
  private unlocked = 0;
  private played = 0;
  progress = 0;

  get next(): Expedition { return this.unlocked % 2 ? 'resonance' : 'bridge'; }
  get pending() { return this.unlocked - this.played; }
  get opening() { return this.queue.length > 0; }

  add(reward: Supply) { this.queue.push(reward); }

  tick(seconds: number, begin: (prize: Supply) => void, deliver: (prize: Supply) => void, stageBusy = false) {
    const prize = this.queue[0];
    if (prize === undefined || seconds <= 0 || (!this.elapsed && stageBusy)) return;
    if (this.elapsed === 0) begin(prize);
    const previous = this.elapsed;
    this.elapsed += Math.min(seconds, 0.1);
    if (previous < OPEN_AT && this.elapsed >= OPEN_AT) {
      this.progress++;
      if (this.progress === CHESTS_PER_TRIP) {
        this.progress = 0;
        this.unlocked++;
      }
      deliver(prize);
    }
    if (this.elapsed >= CHEST_DURATION) {
      this.queue.shift();
      this.elapsed = 0;
    }
  }

  take(): Expedition | undefined {
    if (!this.pending) return;
    return this.played++ % 2 ? 'resonance' : 'bridge';
  }

  reset() {
    this.queue.length = 0;
    this.elapsed = this.unlocked = this.played = this.progress = 0;
  }
}
