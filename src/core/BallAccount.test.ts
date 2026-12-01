import { expect, it } from 'vitest';

import { BallAccount } from './BallAccount';

it('migrates tower credits and persists net winnings without charging unreleased balls', () => {
  const data = new Map([['gravity-sphere:ball-account', '1500']]);
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
  const account = new BallAccount(storage);
  expect(account.balance).toBe(1800);
  expect(account.reserve(1799)).toBe(true);
  expect(account.reserve(2)).toBe(false);
  account.launch();
  account.launch();
  expect(account.spent).toBe(2);
  expect(account.balance).toBe(1798);
  account.record('returned', 1);
  expect(account.net).toBe(-1);
  account.record('towerAwards', 150);
  const reopened = new BallAccount(storage);
  expect(reopened.net).toBe(149);
  expect(reopened.balance).toBe(1949);
  expect(reopened.available).toBe(1949);
  expect(reopened.queued).toBe(0);
  reopened.record('topUps', 300);
  expect(new BallAccount(storage).balance).toBe(2249);
  expect(reopened.net).toBe(149);
});
