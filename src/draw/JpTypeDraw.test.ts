import { describe, expect, it, vi } from 'vitest';

import { SeededRandom } from '../core/SeededRandom';
import { JP_TYPES, JpTypeDraw } from './JpTypeDraw';

describe('electronic JP type draw', () => {
  it('consumes one random draw only when the hole crossing is confirmed', () => {
    const next = vi.spyOn(SeededRandom.prototype, 'next');
    try {
      const draw = new JpTypeDraw(61);
      expect(draw.result).toBeNull();
      expect(next).not.toHaveBeenCalled();

      const result = draw.confirmHole();
      expect(JP_TYPES).toContain(result);
      expect(draw.result).toBe(result);
      expect(draw.confirmHole()).toBeNull();
      expect(draw.result).toBe(result);
      expect(next).toHaveBeenCalledTimes(1);
    } finally {
      next.mockRestore();
    }
  });

  it('resolves the trial types at the equal-weight boundary', () => {
    const next = vi.spyOn(SeededRandom.prototype, 'next');
    try {
      next.mockReturnValueOnce(0.49999).mockReturnValueOnce(0.5);
      expect(new JpTypeDraw(0).confirmHole()).toEqual(JP_TYPES[0]);
      expect(new JpTypeDraw(0).confirmHole()).toEqual(JP_TYPES[1]);
    } finally {
      next.mockRestore();
    }
  });

  it('replays the same type for the same seed and can reach both types', () => {
    const sample = Array.from({ length: 64 }, (_, seed) => new JpTypeDraw(seed).confirmHole());
    expect(new Set(sample)).toEqual(new Set(JP_TYPES));
    expect(new JpTypeDraw(36).confirmHole()).toEqual(sample[36]);
  });
});
