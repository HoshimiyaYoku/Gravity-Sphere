import { expect, it } from 'vitest';
import { batchInterval, DrawSchedule } from './DrawSchedule';

const busy = { jp: 1, gate: 1, balance: 1, mini: 1, trip: 1 };

it('protects each ordinary lane even under continuous JP and expedition arrivals', () => {
  const schedule = new DrawSchedule();
  expect(Array.from({ length: 8 }, () => schedule.next(busy, 0, false)))
    .toEqual(['jp', 'gate', 'jp', 'balance', 'jp', 'mini', 'jp', 'trip']);
});

it('respects cooldowns and chest reveals without spending or skipping the next turn', () => {
  const schedule = new DrawSchedule();
  const waiting = { ...busy, gate: 0, balance: 0, mini: 0 };
  expect(schedule.next(waiting, 2, true)).toBe('jp');
  expect(schedule.next(waiting, 2, false)).toBeUndefined();
  expect(schedule.next(waiting, 0, true)).toBeUndefined();
  expect(schedule.next(waiting, 0, false)).toBe('trip');
  expect(schedule.next(waiting, 0, false)).toBe('jp');
  expect(schedule.next({ ...waiting, trip: 0 }, 0, false)).toBe('jp');
});

it('limits automatic throughput only while events wait', () => {
  const empty = { jp: 0, gate: 0, balance: 0, mini: 0, trip: 0 };
  expect(batchInterval(empty, 6, true)).toBe(2);
  expect(batchInterval(busy, 6, false)).toBe(2);
  expect(batchInterval({ ...empty, mini: 1 }, 6, true)).toBe(6);
  expect(batchInterval(busy, 1, true)).toBe(3);
  expect(batchInterval(busy, 6, true)).toBe(18);
});
