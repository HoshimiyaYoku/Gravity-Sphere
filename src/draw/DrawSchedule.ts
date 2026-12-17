import { EXPERIMENT_CONFIG } from '../config/experiment';

const ordinary = ['balance', 'mini', 'trip'] as const;
type Ordinary = (typeof ordinary)[number];
export type DrawKind = Ordinary | 'jp';
export type Waiting = Record<DrawKind, number>;

/** Select only at a break between complete games. Never interrupt a multi-ball JP or expedition. */
export class DrawSchedule {
  private cursor = 0;
  private afterJp = false;

  next(waiting: Waiting, cooldown: number, chestOpen: boolean, showingPrize = false): DrawKind | undefined {
    const anyOrdinary = ordinary.some(kind => waiting[kind] > 0);
    if (waiting.jp && (!this.afterJp || !anyOrdinary)) {
      this.afterJp = true;
      return 'jp';
    }
    if (cooldown > 0 || !anyOrdinary) return;
    for (let i = 0; i < ordinary.length; i++) {
      const index = (this.cursor + i) % ordinary.length;
      const kind = ordinary[index]!;
      if (!waiting[kind] || (kind === 'trip' && chestOpen)) continue;
      if (kind === 'mini' && waiting.mini > 1 && showingPrize) continue;
      this.cursor = (index + 1) % ordinary.length;
      this.afterJp = false;
      return kind;
    }
  }
}

// Back off only new automatic batches. Manual launches and rewards never wait for a draw.
export function batchInterval(waiting: Waiting, batch: number, adaptive: boolean, base: number = EXPERIMENT_CONFIG.ball.autoFeedInterval) {
  if (!adaptive) return base;
  const count = waiting.jp + waiting.balance + Math.ceil(waiting.mini / 3) + waiting.trip;
  // The reference pace spaces batches by two seconds. Scale its backlog delay with the selected pace.
  const delay = Math.min(count, 3) * batch * (base / 2);
  return Math.max(base, Math.round(delay * 10) / 10);
}
