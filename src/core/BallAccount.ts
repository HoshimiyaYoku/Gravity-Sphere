import { JP_BASE, JP_SHOTS_PER_BALL, type JackpotEntry, type JackpotId } from '../config/jackpot';

const accountKey = 'gravity-sphere:ball-account-v2';
const legacyAccountKey = 'gravity-sphere:ball-account';
const openingBalls = 300;
export const BALL_TOP_UP = 300;
export const REPAIR_PARTS = ['引水轮', '传动轴', '定星环', '日曜镜'] as const;
export const SHOTS_PER_POINT = 4;
export const PART_COST = 120;
export const CORE_COST = REPAIR_PARTS.length * PART_COST;

export const DEFAULT_PURPLE_LIMIT = 12;
export const MAX_PURPLE_LIMIT = 60;
export type QualificationSource = 'legacy' | 'ignition' | 'pity';

type Counter = 'spent' | 'returned' | 'towerAwards' | 'topUps';
type AccountTotals = Record<Counter, number> & {
  jpPaidThrough: Record<JackpotId, number>;
  legacyCores: number; purpleLimit: number; purpleMisses: number; pityDue: number;
  purpleDraws: number; purpleHits: number; pityEarned: number;
  carried: number; repair: number; restored: number; sparks: number; pendingJpc: number;
};

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export class BallAccount {
  private totals: AccountTotals = {
    jpPaidThrough: { ember: 0, star: 0, forge: 0 },
    legacyCores: 0, purpleLimit: DEFAULT_PURPLE_LIMIT, purpleMisses: 0, pityDue: 0,
    purpleDraws: 0, purpleHits: 0, pityEarned: 0,
    carried: 0, spent: 0, returned: 0, towerAwards: 0, topUps: 0, repair: 0, restored: 0, sparks: 0, pendingJpc: 0,
  };
  queued = 0;

  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const saved = JSON.parse(storage?.getItem(accountKey) ?? 'null');
      const topUps = saved?.topUps ?? 0;
      if (validCount(topUps) && saved && validCount(saved.carried) && validCount(saved.spent)
        && validCount(saved.returned) && validCount(saved.towerAwards)
        && saved.spent <= openingBalls + saved.carried + saved.returned + saved.towerAwards + topUps) {
        const restored = validCount(saved.restored) ? saved.restored : 0;
        const repair = validCount(saved.repair) && saved.repair <= saved.spent ? saved.repair : 0;
        const sparks = validCount(saved.sparks) ? saved.sparks : 0;
        const pendingJpc = validCount(saved.pendingJpc) ? saved.pendingJpc : 0;
        // Old accounts start at base, without retroactively counting earlier launches.
        const paidThrough = (id: JackpotId) => {
          const count = saved.jpPaidThrough?.[id];
          return validCount(count) && count <= saved.spent ? count : saved.spent;
        };
        const jpPaidThrough = { ember: paidThrough('ember'), star: paidThrough('star'), forge: paidThrough('forge') };
        // Previous saves kept earned, unredeemed gold in whole repair cycles.
        const unclaimed = Math.floor(repair / CORE_COST);
        const counter = (n: unknown) => validCount(n) ? n : 0;
        this.totals = {
          carried: saved.carried, spent: saved.spent, returned: saved.returned, towerAwards: saved.towerAwards,
          topUps, repair: repair % CORE_COST, restored: restored + unclaimed, sparks, pendingJpc, jpPaidThrough,
          legacyCores: counter(saved.legacyCores) + unclaimed,
          purpleLimit: validCount(saved.purpleLimit) && saved.purpleLimit > 0 && saved.purpleLimit <= MAX_PURPLE_LIMIT
            ? saved.purpleLimit : DEFAULT_PURPLE_LIMIT,
          purpleMisses: counter(saved.purpleMisses) < MAX_PURPLE_LIMIT ? counter(saved.purpleMisses) : 0,
          pityDue: counter(saved.pityDue), purpleDraws: counter(saved.purpleDraws),
          purpleHits: counter(saved.purpleHits), pityEarned: counter(saved.pityEarned),
        };
      } else {
        const legacy = Number(storage?.getItem(legacyAccountKey) ?? 0);
        if (validCount(legacy)) this.totals.carried = legacy;
      }
    } catch {
      // Play can continue if local storage is unavailable.
    }
  }

  get spent(): number { return this.totals.spent; }
  get returned(): number { return this.totals.returned; }
  get towerAwards(): number { return this.totals.towerAwards; }
  get topUps(): number { return this.totals.topUps; }
  get net(): number { return this.returned + this.towerAwards - this.spent; }
  get balance(): number { return openingBalls + this.totals.carried + this.topUps + this.net; }
  get available(): number { return this.balance - this.queued; }
  get repair(): number { return this.totals.repair; }
  get part(): string { return REPAIR_PARTS[Math.floor(this.repair / PART_COST)]!; }
  get legacyCores(): number { return this.totals.legacyCores; }
  get restored(): number { return this.totals.restored; }
  get purpleLimit(): number { return this.totals.purpleLimit; }
  get purpleMisses(): number { return this.totals.purpleMisses; }
  get purpleDraws(): number { return this.totals.purpleDraws; }
  get purpleHits(): number { return this.totals.purpleHits; }
  get pityEarned(): number { return this.totals.pityEarned; }
  get pityDue(): number { return this.totals.pityDue; }
  get nextGold(): QualificationSource | undefined {
    return this.legacyCores ? 'legacy' : this.pityDue ? 'pity' : this.ignitionDue ? 'ignition' : undefined;
  }

  get ignition(): number { return this.totals.sparks % 3; }
  get ignitionDue(): number { return Math.floor(this.totals.sparks / 3); }
  get pendingJpc(): number { return this.totals.pendingJpc; }

  jackpot(id: JackpotId): number {
    if (id === 'star') return JP_BASE.star;
    return JP_BASE[id] + (this.spent - this.totals.jpPaidThrough[id]) / JP_SHOTS_PER_BALL;
  }

  lockJackpot(id: JackpotId): JackpotEntry {
    if (id === 'star') return { amount: JP_BASE.star, claim() {} };
    const paid = this.totals.jpPaidThrough;
    const bonus = Math.floor((this.spent - paid[id]) / JP_SHOTS_PER_BALL);
    const through = paid[id] + bonus * JP_SHOTS_PER_BALL;
    return {
      amount: JP_BASE[id] + bonus,
      claim: () => {
        // Several towers can leave in a single challenge. Consume the snapshot once.
        if (through <= paid[id]) return;
        paid[id] = through;
        this.save();
      },
    };
  }

  setPurpleLimit(limit: number): void {
    if (!validCount(limit) || !limit || limit > MAX_PURPLE_LIMIT || limit === this.purpleLimit) return;
    this.totals.purpleLimit = limit;
    this.save();
  }

  // One settled front purple per call, in display order. Save its sparks and streak together.
  resolvePurple(sparks: 0 | 1 | 2): boolean {
    this.totals.purpleDraws++;
    const pity = !sparks && this.purpleMisses + 1 >= this.purpleLimit;
    if (sparks) {
      this.totals.purpleHits++;
      this.totals.sparks += sparks;
    } else if (pity) {
      this.totals.pityEarned++;
      this.totals.pityDue++;
    }
    this.totals.purpleMisses = sparks || pity ? 0 : this.purpleMisses + 1;
    this.save();
    return pity;
  }

  ignite(amount: number): void {
    this.totals.sparks += amount;
    this.save();
  }

  // Keep the entitlement on disk until a physical ball reaches the front.
  qualifyFromFront(source: QualificationSource): boolean {
    if (source === 'legacy') {
      if (!this.legacyCores) return false;
      this.totals.legacyCores--;
    } else if (source === 'pity') {
      if (!this.pityDue) return false;
      this.totals.pityDue--;
    } else {
      if (!this.ignitionDue) return false;
      this.totals.sparks -= 3;
    }
    this.totals.pendingJpc++;
    this.save();
    return true;
  }

  startJpc(): boolean {
    if (!this.pendingJpc) return false;
    this.totals.pendingJpc--;
    this.save();
    return true;
  }

  reserve(count: number): boolean {
    if (!validCount(count) || count === 0 || count > this.available) return false;
    this.queued += count;
    return true;
  }

  launch(): void {
    if (!this.queued) return;
    this.queued -= 1;
    if ((this.spent + 1) % SHOTS_PER_POINT === 0 && ++this.totals.repair === CORE_COST) {
      this.totals.repair = 0;
      this.totals.restored++;
    }
    this.record('spent', 1);
  }

  record(counter: Counter, count: number): void {
    this.totals[counter] += count;
    this.save();
  }

  private save(): void {
    try {
      this.storage?.setItem(accountKey, JSON.stringify(this.totals));
    } catch {
      // Keep totals for the current page session when storage is unavailable.
    }
  }
}
