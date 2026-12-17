/** Page-local observation. Never consulted by the draw schedule, rewards or physics. */
export type Milestone = 'orange' | 'balance' | 'gold' | 'navigation';
export const sessionStep = 5;
const capacity = 30 * 60 / sessionStep + 1;
const marker = () => ({ count: 0, first: undefined as number | undefined, last: 0, longestGap: 0 });

export class PlaySession {
  readonly events = { orange: marker(), balance: marker(), gold: marker(), navigation: marker() };
  readonly points = [{ at: 0, net: 0 }];
  elapsed = 0;
  net = 0;
  drawdown = 0;
  private high = 0;
  private next = sessionStep;
  private belowSince = 0;
  longestBelow = 0;

  constructor(private readonly openingNet: number) {}

  mark(kind: Milestone) {
    const m = this.events[kind];
    if (m.count) m.longestGap = Math.max(m.longestGap, this.elapsed - m.last);
    m.first ??= this.elapsed;
    m.last = this.elapsed;
    m.count++;
  }

  advance(dt: number, accountNet: number) {
    if (dt <= 0) return;
    this.elapsed += dt;
    this.net = accountNet - this.openingNet;
    if (this.net >= this.high) {
      this.high = this.net;
      this.belowSince = this.elapsed;
    } else {
      this.drawdown = Math.max(this.drawdown, this.high - this.net);
      this.longestBelow = Math.max(this.longestBelow, this.elapsed - this.belowSince);
    }
    if (this.elapsed < this.next) return;
    this.points.push({ at: this.elapsed, net: this.net });
    if (this.points.length > capacity) this.points.shift();
    this.next = (Math.floor(this.elapsed / sessionStep) + 1) * sessionStep;
  }
}
