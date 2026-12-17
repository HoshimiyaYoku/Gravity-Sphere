import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from '../config/experiment';
import { TableSimulation, type ExperimentEvent } from './TableSimulation';
import { PIECES } from './pieces';

const dt = EXPERIMENT_CONFIG.physics.fixedStepSeconds;
beforeAll(async () => { await RAPIER.init(); });

it.each([-2.17, -1.53, -1.26, 0, 1.26, 1.53, 2.17])('rolls a stranded wheel ball off the last few centimetres at x=%f', x => {
  const events: ExperimentEvent[] = [];
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, event => events.push(event));
  try {
    sim.enqueueMiniGameBall('wheel');
    sim.step(dt);
    const ball = [...sim.pieces.values()][0]!.body;
    ball.setTranslation({ x, y: PIECES.reward.clearance, z: EXPERIMENT_CONFIG.table.lower.frontZ - 0.045 }, true);
    ball.setLinvel({x:0,y:0,z:0}, true);
    ball.setAngvel({x:0,y:0,z:0}, true);
    for (let frame=0;frame<180;frame++) sim.step(dt);
    expect(events).toEqual([expect.objectContaining({ type:'settled', outlet:'front', miniGame:'wheel' })]);
  } finally { sim.dispose(); }
});

it('can release both player rails and a special on one step without counting a third paid ball', () => {
  const paid: number[] = [];
  const awards: string[] = [];
  const sim = new TableSimulation(DEFAULT_TUNING, 'sphere', false, undefined, false, () => paid.push(sim.seconds));
  try {
    sim.onRewardLaunch = (_, __, special) => awards.push(special ?? 'ordinary');
    sim.enqueue(1,'sphere','left');
    sim.enqueue(1,'sphere','right');
    sim.enqueueMiniGameBall('wheel');
    sim.enqueueMiniGameBall('balance');
    sim.enqueueRewardBalls(1);
    sim.step(dt);
    expect(sim.pieces.size).toBe(3);
    expect(paid).toHaveLength(2);
    expect(awards).toEqual(['wheel']);
    const special = [...sim.pieces.values()].find(piece => piece.miniGame)!;
    expect(special.body.translation().x).toBeCloseTo(0);
    for (let i=0;i<60;i++) sim.step(dt);
    expect(awards).toEqual(['wheel','ordinary','balance']);
    expect(sim.rewardQueued).toBe(0);
    expect(paid).toHaveLength(2);
  } finally { sim.dispose(); }
});
