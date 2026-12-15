import { indexAtWheelAngle, type energyDraw } from './miniGameDraw';

export const EXPEDITIONS = { bridge: '星桥寻宝', resonance: '双星共鸣' } as const;
export type Expedition = keyof typeof EXPEDITIONS;
export const CHESTS_PER_TRIP = 3;
export const OPEN_AT = 0.84;
export const CHEST_DURATION = 2.65;
type Supply = ReturnType<typeof energyDraw>;

export interface Trip {
  readonly game: Expedition;
  readonly round: 1 | 2 | 3;
  readonly multiplier: 1 | 2;
  // Base balls. Apply the multiplier to the sum, never to an earlier payout.
  readonly bank: number;
}

interface Cell {
  readonly value: number;
  readonly next?: 2 | 3;
}

export const DOUBLE_CHANCE = 1 / 16;
export const GOLD_SHARE = 1 / 6;
export const GOLD_AWARD = { bridge: 205, resonance: 200 } as const;

export function beginTrip(game: Expedition, roll: number): Trip {
  return { game, round: 1, multiplier: roll < DOUBLE_CHANCE ? 2 : 1, bank: 0 };
}

const cell = (value: number, next?: Cell['next']): Cell => ({ value, next });
const boards = {
  bridge: {
    1: [cell(3), cell(8), cell(15, 2), cell(40, 2), cell(15, 2), cell(8), cell(3)],
    2: [cell(8), cell(20), cell(35, 3), cell(55, 3), cell(35, 3), cell(20), cell(8)],
    3: [15, 45, 85, 125, 85, 45, 15].map(n => cell(n)),
  },
  resonance: {
    1: [cell(40, 2), cell(10, 2), cell(8), cell(5), cell(3), cell(5), cell(8), cell(10, 2)],
    2: [cell(60, 3), cell(40, 3), cell(20), cell(10), cell(5), cell(10), cell(20), cell(40, 3)],
    3: [125, 85, 45, 25, 15, 25, 45, 85].map(n => cell(n)),
  },
};

export function tripCells({ game, round }: Trip): readonly Cell[] {
  return boards[game][round];
}

// A complete out-and-back sweep spends equal time above each arch.
export function bridgePosition(angle: number) {
  const phase = angle / (Math.PI * 2);
  return boards.bridge[1].length * (1 - Math.abs(2 * (phase - Math.floor(phase)) - 1));
}

// The dial and settlement read the very same cell. The two counter-rotating
// stars use their relative angle.
export function expeditionSample(trip: Trip, angle: number) {
  const cells = tripCells(trip);
  const bridge = trip.game === 'bridge';
  const position = bridge ? bridgePosition(angle) : angle * cells.length / Math.PI;
  const index = bridge ? Math.min(cells.length - 1, Math.floor(position)) : indexAtWheelAngle(2 * angle, cells.length);
  // Distance in cell widths. The stars align twice per turn, including across zero.
  const center = bridge ? cells.length / 2 : Math.round(angle / Math.PI) * cells.length;
  const gold = trip.round === 3 && Math.abs(position - center) < GOLD_SHARE / 2;
  const { next } = cells[index]!;
  const value = gold ? GOLD_AWARD[trip.game] : cells[index]!.value;
  const bank = trip.bank + value;
  return { index, value, gold, total: bank * trip.multiplier, next: next && { ...trip, round: next, bank } };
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
