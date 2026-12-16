import { expect, it } from 'vitest';

import { BallAccount, CORE_COST, PART_COST, SHOTS_PER_POINT } from './BallAccount';

it('repairs only on launch and keeps each earned core until one front redemption', () => {
  let json = '';
  const storage = { getItem: () => json, setItem: (_key: string, value: string) => { json = value; } };
  const account = new BallAccount(storage);
  account.record('topUps', CORE_COST * 2 * SHOTS_PER_POINT);
  account.record('returned', 30);
  account.record('towerAwards', 3000);
  account.launch();
  expect(account.reserve(CORE_COST * 2 * SHOTS_PER_POINT + 7 * SHOTS_PER_POINT)).toBe(true);
  expect(account.repair).toBe(0);
  expect(account.qualifyFromFront('core')).toBe(false);
  for (let i = 0; i < PART_COST * SHOTS_PER_POINT; i++) account.launch();
  expect(account.part).toBe('传动轴');
  while (account.queued) account.launch();
  const saved = new BallAccount(storage);
  expect([saved.coresDue, saved.repair, saved.restored]).toEqual([2, 7, 2]);
  expect(saved.qualifyFromFront('core')).toBe(true);
  const reloaded = new BallAccount(storage);
  expect(reloaded.coresDue).toBe(1);
  expect(reloaded.qualifyFromFront('core')).toBe(true);
  expect(reloaded.qualifyFromFront('core')).toBe(false);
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

it('preserves old repair points and carries a pushed entitlement across reload exactly once', () => {
  let json = JSON.stringify({ spent: 959, repair: 959, returned: 810, towerAwards: 0, topUps: 0, carried: 0 });
  const reload = () => new BallAccount({ getItem: () => json, setItem: (_, value) => { json = value; } });
  const old = reload();
  expect([old.coresDue, old.repair, old.ignition]).toEqual([1, 479, 0]);
  old.ignite(2);
  reload().ignite(2);
  const paid = reload();
  expect([paid.ignitionDue, paid.ignition, paid.pendingJpc]).toEqual([1, 1, 0]);
  expect(paid.qualifyFromFront('ignition')).toBe(true);
  expect(reload().qualifyFromFront('ignition')).toBe(false);
  expect(reload().qualifyFromFront('core')).toBe(true);
  expect(reload().pendingJpc).toBe(2);
  expect(reload().startJpc()).toBe(true);
  expect(reload().startJpc()).toBe(true);
  expect(reload().startJpc()).toBe(false);
  expect([reload().repair, reload().ignition, reload().balance]).toEqual([479, 1, old.balance]);
});

it('no longer issues four qualifications per 1920 paid shots', () => {
  const a = new BallAccount();
  a.record('topUps', 2100);
  a.reserve(1920);
  for (let i = 0; i < 1919; i++) a.launch();
  expect([a.repair, a.coresDue]).toEqual([479, 0]);
  a.launch();
  expect([a.repair, a.coresDue]).toEqual([0, 1]);
});
