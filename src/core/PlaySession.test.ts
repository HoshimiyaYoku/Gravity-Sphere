import { expect, it } from 'vitest';
import { BallAccount } from './BallAccount';
import { PlaySession } from './PlaySession';

it('separates the current page from existing credits, free top-ups and reservations', () => {
  const account = new BallAccount();
  account.record('returned', 80);
  const page = new PlaySession(account.net);
  account.record('topUps', 300);
  account.reserve(6);
  page.advance(1,account.net);
  expect(page.net).toBe(0);
  account.launch();
  page.advance(2,account.net);
  expect(page.net).toBe(-1);
  account.record('towerAwards', 25);
  page.advance(2,account.net);
  expect(page.net).toBe(24);
  expect(page.points).toEqual([{at:0,net:0},{at:5,net:24}]);
});

it('retains page peaks, gaps and first times beyond the 30 minute chart', () => {
  const page = new PlaySession(-10);
  page.advance(4,10);
  page.mark('orange');
  page.advance(0,-500);
  page.advance(1,2);
  page.mark('orange');
  page.mark('orange');
  page.mark('balance');
  page.advance(20,7);
  page.mark('balance');
  page.advance(5,14);
  for (let i=0; i<1800; i++) page.advance(1,14);
  expect(page.drawdown).toBe(8);
  expect(page.longestBelow).toBe(21);
  expect(page.events.orange.count).toBe(3);
  expect(page.events.balance).toEqual({first:5, last:25, count:2, longestGap:20});
  expect(page.events.navigation.first).toBeUndefined();
  expect(page.points).toHaveLength(361);
  expect(page.points[0]).toEqual({at:30,net:24});
});
