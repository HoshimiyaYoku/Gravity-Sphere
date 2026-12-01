export interface StepReport {
  steps: number;
  interpolationAlpha: number;
  droppedSeconds: number;
}

/** Keeps physics deterministic while preventing a slow frame from causing a spiral of death. */
export class FixedStepRunner {
  private accumulatorSeconds = 0;

  constructor(
    readonly fixedStepSeconds: number,
    readonly maxSubSteps: number,
  ) {
    if (fixedStepSeconds <= 0 || maxSubSteps < 1) {
      throw new Error('Fixed-step settings must be positive.');
    }
  }

  advance(frameSeconds: number, step: (fixedStepSeconds: number) => void): StepReport {
    const safeFrameSeconds = Math.min(Math.max(frameSeconds, 0), 0.25);
    this.accumulatorSeconds += safeFrameSeconds;

    let steps = 0;
    while (this.accumulatorSeconds >= this.fixedStepSeconds && steps < this.maxSubSteps) {
      step(this.fixedStepSeconds);
      this.accumulatorSeconds -= this.fixedStepSeconds;
      steps += 1;
    }

    let droppedSeconds = 0;
    if (this.accumulatorSeconds >= this.fixedStepSeconds) {
      droppedSeconds = this.accumulatorSeconds - (this.accumulatorSeconds % this.fixedStepSeconds);
      this.accumulatorSeconds %= this.fixedStepSeconds;
    }

    return {
      steps,
      interpolationAlpha: this.accumulatorSeconds / this.fixedStepSeconds,
      droppedSeconds,
    };
  }

  reset(): void {
    this.accumulatorSeconds = 0;
  }
}
