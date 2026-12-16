const accountKey = 'gravity-sphere:ball-account-v2';
const legacyAccountKey = 'gravity-sphere:ball-account';
const openingBalls = 300;
export const BALL_TOP_UP = 300;
export const REPAIR_PARTS = ['引水轮', '传动轴', '定星环', '日曜镜'] as const;
export const SHOTS_PER_POINT = 4;
export const PART_COST = 120;
export const CORE_COST = REPAIR_PARTS.length * PART_COST;

type Counter = 'spent' | 'returned' | 'towerAwards' | 'topUps';
type AccountTotals = Record<Counter, number> & { carried: number; repair: number; restored: number; sparks: number; pendingJpc: number };

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export class BallAccount {
  private totals: AccountTotals = { carried: 0, spent: 0, returned: 0, towerAwards: 0, topUps: 0, repair: 0, restored: 0, sparks: 0, pendingJpc: 0 };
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
        this.totals = { ...saved, topUps, repair, restored, sparks, pendingJpc };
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
  get repair(): number { return this.totals.repair % CORE_COST; }
  get part(): string { return REPAIR_PARTS[Math.floor(this.repair / PART_COST)]!; }
  get coresDue(): number { return Math.floor(this.totals.repair / CORE_COST); }
  get restored(): number { return this.totals.restored + this.coresDue; }

  get ignition(): number { return this.totals.sparks % 3; }
  get ignitionDue(): number { return Math.floor(this.totals.sparks / 3); }
  get pendingJpc(): number { return this.totals.pendingJpc; }

  ignite(amount: number): void {
    this.totals.sparks += amount;
    this.save();
  }

  // Keep the entitlement on disk until a physical ball reaches the front.
  qualifyFromFront(source: 'core' | 'ignition'): boolean {
    if (source === 'core') {
      if (!this.coresDue) return false;
      this.totals.repair -= CORE_COST;
      this.totals.restored++;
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
    // Preserve existing points and whole cores in v2 saves. No fractional storage.
    if ((this.spent + 1) % SHOTS_PER_POINT === 0) this.totals.repair++;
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
