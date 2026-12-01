const accountKey = 'gravity-sphere:ball-account-v2';
const legacyAccountKey = 'gravity-sphere:ball-account';
const openingBalls = 300;
export const BALL_TOP_UP = 300;

type Counter = 'spent' | 'returned' | 'towerAwards' | 'topUps';
type AccountTotals = Record<Counter, number> & { carried: number };

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export class BallAccount {
  private totals: AccountTotals = { carried: 0, spent: 0, returned: 0, towerAwards: 0, topUps: 0 };
  queued = 0;

  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const saved = JSON.parse(storage?.getItem(accountKey) ?? 'null');
      const topUps = saved?.topUps ?? 0;
      if (validCount(topUps) && saved && validCount(saved.carried) && validCount(saved.spent)
        && validCount(saved.returned) && validCount(saved.towerAwards)
        && saved.spent <= openingBalls + saved.carried + saved.returned + saved.towerAwards + topUps) {
        this.totals = { ...saved, topUps };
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

  reserve(count: number): boolean {
    if (!validCount(count) || count === 0 || count > this.available) return false;
    this.queued += count;
    return true;
  }

  launch(): void {
    if (!this.queued) return;
    this.queued -= 1;
    this.record('spent', 1);
  }

  record(counter: Counter, count: number): void {
    this.totals[counter] += count;
    try {
      this.storage?.setItem(accountKey, JSON.stringify(this.totals));
    } catch {
      // Keep totals for the current page session when storage is unavailable.
    }
  }
}
