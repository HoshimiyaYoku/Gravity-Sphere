// A table-local audit in ball value. No outcome or account logic reads these counters.
export class JackpotRecovery {
  awarded = 0;
  pending = 0;
  front = 0;
  side = 0;
  escaped = 0;

  queue(value: number) {
    this.awarded += value;
    this.pending += value;
  }

  get released() { return this.awarded - this.pending; }
  get onTable() { return this.released - this.front - this.side - this.escaped; }
  get rate() { return this.released ? this.front / this.released : undefined; }
}
