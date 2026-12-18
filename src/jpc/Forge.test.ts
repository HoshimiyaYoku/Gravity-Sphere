import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { FORGE, Forge, wells } from './Forge';
import { jpTypeAtWheelAngle, THREE_JP } from '../draw/JpTypeDraw';

beforeAll(async () => { await RAPIER.init(); });

it('divides the experimental navigation dial into three equal sectors across the seam', () => {
  const hits = { ember: 0, star: 0, forge: 0 };
  for (let i = 0; i < 720; i++) hits[jpTypeAtWheelAngle((i + 0.5) * Math.PI / 360, THREE_JP).id]++;
  expect(hits).toEqual({ ember: 240, star: 240, forge: 240 });
  expect(jpTypeAtWheelAngle(-2 * Math.PI / 3, THREE_JP).id).toBe('forge');
});

it('holds every seat once, after a scout drop and a central win', () => {
  const game = new Forge(3);
  try {
    const positions: number[] = [];
    for (let step = 0; step < 60 / FORGE.step && !game.finished; step++) {
      const before = game.landings.length;
      game.step();
      if (game.position(0)) positions.push(game.position(0)!.y);
      if (game.landings.length !== before) {
        expect(game.landings.length).toBeLessThanOrEqual(game.released);
        expect(new Set(game.landings).size).toBe(game.landings.length);
        expect(game.score.total).toBe(game.landings.reduce((sum, i) => sum + wells[i]!.award, 0));
      }
    }
    expect(game.landings).toEqual([0, 4, 3, 7, 6]);
    expect(game.score).toEqual({ jackpot: true, shots: 5, total: 1380 });
    expect(game.collisions).toBeGreaterThan(0);
    expect(positions.some((y, i) => y > positions[i - 1]! && y < 0.65)).toBe(true);
    const t = game.seconds;
    game.step();
    expect(game.seconds).toBe(t);
  } finally { game.dispose(); }
});

it('preserves physical seats and the remaining shot budget through a restart', () => {
  const occupied = [3, 9, 0, 5];
  const f = new Forge(14, occupied,1200,2);
  try {
    expect(f.score).toEqual({ jackpot: true, shots: 6, total: 1240 });
    expect(f.released).toBe(4);
    while (!f.finished && !f.stalled) f.step();
    expect(f.finished).toBe(true);
    expect(f.landings.slice(0, 4)).toEqual(occupied);
    expect(f.landings).toHaveLength(6);
    expect(new Set(f.landings).size).toBe(6);
    expect(occupied).toHaveLength(4);
  } finally { f.dispose(); }
});

it('allows overlapping drops and a complete non-JP trial with no forced central hit', () => {
  let multiple = false;
  for (const seed of [0, 2, 1, 7]) {
    const f = new Forge(seed);
    try {
      while (!f.finished && !f.stalled) {
        f.step();
        if (f.airborne > 1) multiple = true;
      }
      expect(f.score.jackpot).toBe(false);
      expect(f.finished).toBe(true);
    } finally { f.dispose(); }
  }
  expect(multiple).toBe(true);
});

it('takes the scout out of play and releases several distinct balls on the same step',()=>{
  const f=new Forge(7);
  try {
    expect(f.scouting).toBe(true);
    while(f.scouting && !f.stalled) f.step();
    expect(f.budget).toBe(5);
    expect(f.score.total).toBe(0);
    expect(f.landings).toHaveLength(0);
    while(!f.released && !f.stalled) f.step();
    expect(f.airborne).toBe(2);
    expect(f.position(1)!.x - f.position(0)!.x).toBeGreaterThan(2*FORGE.radius);
  } finally { f.dispose(); }
  const six=new Forge(0,[],1200,0);
  try {
    while(!six.released && !six.stalled) six.step();
    expect(six.budget).toBe(6);
    expect(six.airborne).toBe(3);
  } finally {six.dispose();}
});
