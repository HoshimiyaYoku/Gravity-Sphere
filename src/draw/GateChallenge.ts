export const GATE_WINDOW = { start: 0.62, end: 0.82 } as const;
export const GATE_DURATION = 12;
const traversalSeconds = 2.6;

export class GateChallenge {
  private seconds = 0;
  outcome: 'won' | 'missed' | undefined;

  get position(): number {
    const phase = this.seconds / traversalSeconds % 2;
    return phase <= 1 ? phase : 2 - phase;
  }

  get aligned(): boolean {
    return this.position >= GATE_WINDOW.start && this.position <= GATE_WINDOW.end;
  }

  tick(seconds: number): void {
    if (this.outcome) return;
    this.seconds = Math.min(GATE_DURATION, this.seconds + seconds);
    if (this.seconds === GATE_DURATION) this.outcome = 'missed';
  }

  open(): void {
    if (this.outcome) return;
    this.outcome = this.aligned ? 'won' : 'missed';
  }
}
