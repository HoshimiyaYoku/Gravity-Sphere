import { describe, expect, it, vi } from 'vitest';

import { FixedStepRunner } from './FixedStepRunner';
import { SeededRandom } from './SeededRandom';
import { SettlementLedger } from './SettlementLedger';
import { smoothPingPong } from './motion';

describe('FixedStepRunner', () => {
  it('runs deterministic fixed-size steps', () => {
    const runner = new FixedStepRunner(0.01, 8);
    const step = vi.fn();

    const report = runner.advance(0.035, step);

    expect(step).toHaveBeenCalledTimes(3);
    expect(step).toHaveBeenCalledWith(0.01);
    expect(report.interpolationAlpha).toBeCloseTo(0.5);
    expect(report.droppedSeconds).toBe(0);
  });

  it('caps catch-up work and reports discarded time', () => {
    const runner = new FixedStepRunner(0.01, 2);

    const report = runner.advance(0.1, () => undefined);

    expect(report.steps).toBe(2);
    expect(report.droppedSeconds).toBeCloseTo(0.08);
  });
});

describe('SettlementLedger', () => {
  it('accepts a physical object only once', () => {
    const ledger = new SettlementLedger();

    expect(ledger.settle('ball-7')).toBe(true);
    expect(ledger.settle('ball-7')).toBe(false);
    expect(ledger.size).toBe(1);
  });
});

describe('SeededRandom', () => {
  it('replays the same sequence for the same seed', () => {
    const first = new SeededRandom(42);
    const second = new SeededRandom(42);

    expect([first.next(), first.next(), first.next()]).toEqual([
      second.next(),
      second.next(),
      second.next(),
    ]);
  });
});

describe('smoothPingPong', () => {
  it('stays within the normalized travel and repeats', () => {
    expect(smoothPingPong(0, 4)).toBeCloseTo(0);
    expect(smoothPingPong(2, 4)).toBeCloseTo(1);
    expect(smoothPingPong(4, 4)).toBeCloseTo(0);
  });
});

