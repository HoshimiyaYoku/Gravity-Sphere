/** Guards reward/event processing so a physical object can only settle once. */
export class SettlementLedger {
  private readonly settledIds = new Set<string>();

  settle(id: string): boolean {
    if (this.settledIds.has(id)) {
      return false;
    }

    this.settledIds.add(id);
    return true;
  }

  has(id: string): boolean {
    return this.settledIds.has(id);
  }

  get size(): number {
    return this.settledIds.size;
  }

  clear(): void {
    this.settledIds.clear();
  }
}
