import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { openingRow } from './OpeningRack';
import { TableSimulation, type ExperimentEvent } from './TableSimulation';

beforeAll(async () => { await RAPIER.init(); });

it('deals three repeatable beds with different tradeoffs and clear landmarks', () => {
  const first = openingRow(493);
  expect(openingRow(493)).toEqual(first);
  expect(openingRow(494)[0]!.balls).not.toEqual(first[0]!.balls);
  const positions = new Set<number>();
  for (let seed=0; seed<80; seed++) {
    const row = openingRow(seed);
    positions.add(row.findIndex(r=>r.tower));
    expect(row.filter(r=>r.tower)).toHaveLength(1);
    expect(row.filter(r=>r.targets.length===3)).toHaveLength(1);
    expect(row.filter(r=>r.balls.length+r.targets.length>=680)).toHaveLength(1);
    for (const {balls,targets,tower} of row) {
      expect(targets.filter(t=>t.kind==='explore')).toHaveLength(1);
      expect(balls.length+targets.length).toBeLessThan(DEFAULT_TUNING.activeLimit);
      expect(balls.every(b=>targets.every(t=>Math.hypot(t.x-b.x,t.z-b.z) > 0.355))).toBe(true);
      if (tower) expect(balls.every(b=>Math.hypot(tower.x-b.x,tower.z-b.z) > 0.785)).toBe(true);
      expect(balls.every(b=>Math.abs(b.x)<2.24 && b.z<6.1)).toBe(true);
    }
  }
  expect(positions.size).toBe(3);
});

it.each([0,1,2])('keeps rack %i untouched until play, then uses physical outlets only', index => {
  const dt = EXPERIMENT_CONFIG.physics.fixedStepSeconds;
  const events: ExperimentEvent[] = [];
  const rack = openingRow(842)[index]!;
  const sim = new TableSimulation(DEFAULT_TUNING,'sphere',false,event=>events.push(event));
  try {
    sim.loadOpening(rack);
    expect(sim.pieces.size).toBe(rack.balls.length+rack.targets.length);
    expect(sim.towers.size).toBe(+!!rack.tower);
    expect(sim.presentingTower).toBeUndefined();
    const placements = Array.from(sim.pieces.values(),p=>({...p.body.translation(),r:p.collider.radius()}));
    let separation = Infinity;
    for (const [i,a] of placements.entries()) {
      for (let j=0; j<i; j++) {
        const b = placements[j]!;
        separation = Math.min(separation,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)-a.r-b.r);
      }
    }
    expect(separation).toBeGreaterThanOrEqual(0);
    for (let n=0; n<600; n++) sim.step(dt);
    expect(sim.seconds).toBe(0);
    expect(events).toEqual([]);
    expect(sim.towerCredits).toBe(0);
    expect(sim.qualification).toBe('idle');
    expect(sim.towerQueued).toBe(0);
    sim.enqueue(6,'sphere');
    for (let n=0; n<60*20; n++) sim.step(dt);
    expect(sim.queued).toBe(0);
    expect(sim.ordinaryFront).toBeGreaterThan(0);
    expect(sim.recovered).toBe(0);
    expect(sim.towerCredits).toBe(events.reduce((v,e)=>v+(e.type==='settled' && e.outlet==='front' ? e.towerValue ?? 0 : 0),0));
    expect(sim.towerCredits).toBeLessThanOrEqual(rack.tower ? 150 : 0);
    const special = events.filter(e=>e.type==='settled' && e.miniGame);
    expect(special.length).toBeLessThanOrEqual(rack.targets.length);
    for (const e of special) if (e.type==='settled') expect(e.outlet).toBe('front');
    expect(sim.recovery.star.pending).toBe(0);
    expect(sim.recovery.ember.pending).toBe(0);
  } finally { sim.dispose(); }
}, 30000);
