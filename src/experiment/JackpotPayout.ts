import type { BallTowerReward } from '../config/ballTower';

export type JackpotAward = { id: 'ember' | 'forge'; amount: number } | { id: 'star'; tower: BallTowerReward };
export const jackpotNames = { ember: '余烬 JP · 三印复燃', forge: '星炉 JP · 炉心铸星', star: '星轨 JP · 星环归位' };
export const PORT_Y = 3.38;
export const PORT_Z = -1.42;
export const PORTS = [0, -1, 1, -2, 2, -3, 3, -4, 4].map(i => i * 0.39);
export const CURTAIN = 2.4;
export const FIRST_WAVE = 2.65;

/** Runs on the table clock. A blocked outlet cannot advance the receipt. */
export class JackpotPayout {
  readonly id;
  readonly amount;
  elapsed = 0;
  sent = 0;
  finale = 0;
  lastRelease = -Infinity;
  private nextWave = FIRST_WAVE;
  private wave = 0;

  constructor(readonly award: JackpotAward) {
    this.id = award.id;
    this.amount = award.id === 'star' ? award.tower.payout : award.amount;
  }

  get chapter() {
    if (this.id === 'star') return this.finale ? '星环归位' : '星轨升塔';
    if (this.id === 'forge') return this.finale ? '铸造完成' : this.sent ? '炉心铸星' : '铸造舰抵达';
    return this.finale ? '余烬重生' : this.sent ? '熔核星雨' : '三印复燃';
  }

  get pending() { return this.id === 'star' ? 0 : this.amount - this.sent; }
  get complete() { return this.finale >= CURTAIN; }

  tick(dt: number, towerReady: boolean, release: (x: number, wave: number) => boolean) {
    this.elapsed += dt;
    if (this.id === 'star') {
      if (towerReady && this.elapsed >= 3) this.sent = this.amount;
    } else if (this.pending && this.elapsed >= this.nextWave) {
      const before = this.sent;
      const count = Math.min(PORTS.length, this.pending);
      for (let i = 0; i < count; i++) {
        if (release(PORTS[(i + 2 * this.wave) % PORTS.length]!, this.wave)) this.sent++;
      }
      if (this.sent !== before) this.lastRelease = this.elapsed;
      this.wave++;
      this.nextWave = this.elapsed + (this.id === 'forge' ? (this.wave % 6 ? 0.135 : 0.45) : 0.185);
    }
    if (this.sent === this.amount) this.finale += dt;
  }
}
