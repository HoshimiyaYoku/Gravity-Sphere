import { SeededRandom } from '../core/SeededRandom';

export const JP_TYPES = [
  { id: 'ember', label: '余烬 JP', weight: 1 },
  { id: 'star', label: '星轨 JP', weight: 1 },
] as const;

export type JpType = (typeof JP_TYPES)[number];

const totalWeight = JP_TYPES.reduce((sum, type) => sum + type.weight, 0);

/** One electronic draw per round, confirmed by the physical hole event. */
export class JpTypeDraw {
  private readonly random: SeededRandom;
  private lockedResult: JpType | null = null;

  constructor(seed: number) {
    this.random = new SeededRandom(seed ^ 0x562ad6cf);
  }

  get result(): JpType | null {
    return this.lockedResult;
  }

  confirmHole(): JpType | null {
    if (this.lockedResult) return null;

    const roll = this.random.next() * totalWeight;
    let cumulativeWeight = 0;
    for (const type of JP_TYPES) {
      cumulativeWeight += type.weight;
      if (roll < cumulativeWeight) {
        this.lockedResult = type;
        return type;
      }
    }
    throw new Error('JP type draw could not resolve its configured weights.');
  }
}
