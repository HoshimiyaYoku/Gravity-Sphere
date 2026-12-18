import { expect, it } from 'vitest';

import { BallAccount, CORE_COST, PART_COST, SHOTS_PER_POINT } from './BallAccount';

it('restores monuments on paid launches without issuing new gold', () => {
  let json = '';
  const storage = { getItem: () => json, setItem: (_key: string, value: string) => { json = value; } };
  const account = new BallAccount(storage);
  account.record('topUps', CORE_COST * 2 * SHOTS_PER_POINT);
  account.record('returned', 30);
  account.record('towerAwards', 3000);
  account.launch();
  expect(account.reserve(CORE_COST * 2 * SHOTS_PER_POINT + 7 * SHOTS_PER_POINT)).toBe(true);
  expect(account.repair).toBe(0);
  expect(account.qualifyFromFront('legacy')).toBe(false);
  for (let i = 0; i < PART_COST * SHOTS_PER_POINT; i++) account.launch();
  expect(account.part).toBe('传动轴');
  while (account.queued) account.launch();
  const saved = new BallAccount(storage);
  expect([saved.legacyCores, saved.repair, saved.restored]).toEqual([0, 7, 2]);
  expect(saved.qualifyFromFront('legacy')).toBe(false);
  expect(saved.nextGold).toBeUndefined();
  expect(saved.balance).toBe(account.balance);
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
  expect([old.legacyCores, old.repair, old.ignition]).toEqual([1, 479, 0]);
  old.ignite(2);
  reload().ignite(2);
  const paid = reload();
  expect([paid.ignitionDue, paid.ignition, paid.pendingJpc]).toEqual([1, 1, 0]);
  expect(paid.qualifyFromFront('ignition')).toBe(true);
  expect(reload().qualifyFromFront('ignition')).toBe(false);
  expect(reload().qualifyFromFront('legacy')).toBe(true);
  expect(reload().pendingJpc).toBe(2);
  expect(reload().qualifyFromFront('legacy')).toBe(false);
  expect(reload().restored).toBe(1);
  expect(reload().startJpc()).toBe(true);
  expect(reload().startJpc()).toBe(true);
  expect(reload().startJpc()).toBe(false);
  expect([reload().repair, reload().ignition, reload().balance]).toEqual([479, 1, old.balance]);
});

it('keeps an eleven-purple streak unchanged through 1920 paid shots', () => {
  const a = new BallAccount();
  a.record('topUps', 2100);
  for (let i = 0; i < 11; i++) a.resolvePurple(0);
  a.reserve(1920);
  for (let i = 0; i < 1919; i++) a.launch();
  expect([a.repair, a.legacyCores]).toEqual([479, 0]);
  a.launch();
  expect([a.repair, a.restored, a.purpleMisses, a.pityDue]).toEqual([0, 1, 11, 0]);
  expect(a.nextGold).toBeUndefined();
});

it.each([1, 2] as const)('clears eleven misses on +%i without granting pity, retaining overflow', sparks => {
  const a = new BallAccount();
  a.resolvePurple(2);
  for (let i = 0; i < 11; i++) a.resolvePurple(0);
  expect(a.resolvePurple(sparks)).toBe(false);
  expect([a.purpleMisses, a.ignitionDue, a.ignition, a.pityDue]).toEqual([0, 1, sparks - 1, 0]);
  expect([a.purpleDraws, a.purpleHits]).toEqual([13, 2]);
});

it('saves pity on miss twelve, preserves sparks, and consumes gold only on a front return', () => {
  let json = '';
  const reload = () => new BallAccount({ getItem: () => json, setItem: (_, value) => { json = value; } });
  reload().resolvePurple(2);
  for (let i = 0; i < 11; i++) expect(reload().resolvePurple(0)).toBe(false);
  expect(reload().nextGold).toBeUndefined();
  expect(reload().resolvePurple(0)).toBe(true);
  expect([reload().purpleMisses, reload().pityEarned, reload().ignition, reload().pendingJpc]).toEqual([0, 1, 2, 0]);
  reload().resolvePurple(2);
  expect(reload().nextGold).toBe('pity');
  expect(reload().qualifyFromFront('pity')).toBe(true);
  expect(reload().qualifyFromFront('pity')).toBe(false);
  expect(reload().nextGold).toBe('ignition');
  expect(reload().startJpc()).toBe(true);
  expect(reload().startJpc()).toBe(false);
  expect(reload().ignition).toBe(1);
});

it('uses the changed threshold at the next purple settlement, never on edit or reload', () => {
  let json = '';
  const reload = () => new BallAccount({ getItem: () => json, setItem: (_, value) => { json = value; } });
  for (let i = 0; i < 5; i++) reload().resolvePurple(0);
  for (const limit of [0, -1, 1.5, 61, NaN]) reload().setPurpleLimit(limit);
  expect(reload().purpleLimit).toBe(12);
  reload().setPurpleLimit(3);
  expect([reload().purpleLimit, reload().purpleMisses, reload().pityDue]).toEqual([3, 5, 0]);
  expect(reload().resolvePurple(1)).toBe(false);
  expect(reload().purpleMisses).toBe(0);
  reload().setPurpleLimit(1);
  for (let i = 0; i < 3; i++) reload().resolvePurple(0);
  expect([reload().pityDue, reload().pityEarned, reload().pendingJpc]).toEqual([3, 3, 0]);
});

it('counts launched balls only and carries fractions and mid-challenge launches across reloads', () => {
  let json = '';
  const reload = () => new BallAccount({ getItem: () => json, setItem: (_, value) => { json = value; } });
  const account = reload();
  account.record('topUps', 300);
  account.record('returned', 80);
  account.record('towerAwards', 3000);
  account.launch();
  expect(account.reserve(300)).toBe(true);
  expect(account.jackpot('ember')).toBe(1200);
  for (let i = 0; i < 199; i++) account.launch();
  expect(reload().jackpot('ember')).toBe(1201.99);
  const entry = account.lockJackpot('ember');
  expect(entry.amount).toBe(1201);
  account.launch();
  entry.claim();
  entry.claim();
  const after = reload();
  expect(after.jackpot('ember')).toBe(1201);
  expect(after.jackpot('star')).toBe(200);
  expect(after.lockJackpot('star').amount).toBe(200);
  expect(after.jackpot('forge')).toBe(1202);
  expect(after.net).toBe(2880);
  after.lockJackpot('ember').claim();
  expect(reload().jackpot('ember')).toBe(1200);
});

it('starts legacy and invalid JP counters at base without discarding current account progress', () => {
  let json = JSON.stringify({ spent: 293, carried: 0, returned: 0, towerAwards: 0, repair: 21,
    jpPaidThrough: { ember: -5, star: 400 } });
  const reload = () => new BallAccount({ getItem: () => json, setItem: (_, value) => { json = value; } });
  const account = reload();
  expect([account.jackpot('ember'), account.jackpot('star'), account.jackpot('forge')]).toEqual([1200, 200, 1200]);
  expect([account.available, account.repair]).toEqual([7, 21]);
  account.reserve(1);
  account.launch();
  expect(reload().jackpot('forge')).toBe(1200.01);
});
