import { expect, it } from 'vitest';

import { BallAccount, CORE_COST, PART_COST } from './BallAccount';

it('repairs only on launch and keeps each earned core until one front redemption', () => {
  let json = '';
  const storage = { getItem: () => json, setItem: (_key: string, value: string) => { json = value; } };
  const account = new BallAccount(storage);
  account.record('topUps', CORE_COST * 2);
  account.record('returned', 30);
  account.record('towerAwards', 3000);
  account.launch();
  expect(account.reserve(CORE_COST * 2 + 7)).toBe(true);
  expect(account.repair).toBe(0);
  expect(account.redeemCore()).toBe(false);
  for (let i = 0; i < PART_COST; i++) account.launch();
  expect(account.part).toBe('传动轴');
  while (account.queued) account.launch();
  const saved = new BallAccount(storage);
  expect([saved.coresDue, saved.repair, saved.restored]).toEqual([2, 7, 2]);
  expect(saved.redeemCore()).toBe(true);
  const reloaded = new BallAccount(storage);
  expect(reloaded.coresDue).toBe(1);
  expect(reloaded.redeemCore()).toBe(true);
  expect(reloaded.redeemCore()).toBe(false);
  expect([reloaded.restored, reloaded.balance]).toEqual([2, account.balance]);
});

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
