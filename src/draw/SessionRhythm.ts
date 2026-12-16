export type PrizeBand = 'low' | 'base' | 'high';

// Page-local. Count only paid shots, never wall time, credits added or returning prizes.
// The first window ignores the initial release of stock on the table.
export class SessionRhythm {
  private current: PrizeBand = 'base';
  private remaining = 180;
  private startNet?: number;

  constructor(private readonly random: () => number) {}

  get band(): PrizeBand { return this.current; }

  launch(net: number, prizeOutstanding: boolean): void {
    if (--this.remaining > 0) return;
    const delta = this.startNet === undefined ? 0 : net - this.startNet;
    this.startNet = net;
    this.remaining = 300 + Math.floor(this.random() * 241);

    // Don't treat a large prize still waiting for the pusher as a sustained loss.
    const recovery = delta <= -120 && !prizeOutstanding;
    const roll = this.random();
    const low = recovery ? 0 : delta >= 150 ? 0.45 : 0.20;
    const high = recovery ? 0.70 : delta >= 150 ? 0.15 : 0.25;
    const next = roll < low ? 'low' : roll >= 1 - high ? 'high' : 'base';
    // Always break a run of extremes. Nothing about an open draw is changed here.
    this.current = next === this.current ? 'base' : next;
  }
}
