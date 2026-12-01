import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { DRAW_LAYOUT, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import type { JackpotWheelView } from './JackpotWheelView';
import { createJpcFlow } from './JpcFlow';

beforeAll(async () => { await RAPIER.init(); });
afterEach(() => vi.unstubAllGlobals());

function speedFixture(seed: number, target: number): number {
  const draw = new SingleHolePhysics(seed);
  let steps = 1;
  try {
    while (steps <= 38 / DRAW_LAYOUT.stepSeconds && !draw.step()) steps += 1;
    expect(draw.collectionPoint).toBeDefined();
  } finally {
    draw.dispose();
  }
  const turn = 2 * Math.PI;
  const phase = ((target - 2 * steps * DRAW_LAYOUT.stepSeconds) % turn + turn) % turn;
  return Math.floor(phase / turn * 0x100000000);
}

function runDraw(mode: 'gate' | 'admission', seed: number, target: number, reducedMotion = true) {
  const phase = speedFixture(seed, target);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  vi.stubGlobal('crypto', { getRandomValues: (buffer: Uint32Array) => {
    buffer[0] = seed;
    if (buffer.length > 1) buffer[1] = phase;
    return buffer;
  } });
  const controls = new Map();
  const panel = { querySelector(id: string) {
    if (!controls.has(id)) controls.set(id, { addEventListener() {}, hidden: true });
    return controls.get(id);
  } } as HTMLElement;
  const dials: string[] = [];
  const wheelAngles: number[] = [];
  let crossingAngle: number | undefined;
  const display = {
    setDial(name: string) { dials.push(name); }, setDisplay() {},
    setWheelAngle(angle: number) { wheelAngles.push(angle); },
    setPresentation() {},
    updateBall(physics?: { collectionPoint?: { x: number; z: number } }) {
      const point = physics?.collectionPoint;
      if (point) crossingAngle = Math.atan2(point.z, point.x);
    },
  } as unknown as SingleHoleView;
  const board = { update() {}, settle() {} } as unknown as JackpotWheelView;
  const callbacks = { onGateResult: vi.fn(), onPrize: vi.fn(), onJackpotTower: vi.fn(), onReport: vi.fn(), onTypeLocked: vi.fn(), onMiniResult: vi.fn() };
  const flow = createJpcFlow(panel, display, { ember: board, star: board }, callbacks);
  flow.open(mode);
  for (let frame = 0; frame < 60 * 200 && !flow.idle; frame += 1) flow.tick(1 / 60);
  expect(flow.idle).toBe(true);
  return { dials, callbacks, wheelAngles, crossingAngle };
}

it.each([[0, true], [Math.PI / 3, false]] as const)('resolves the automatic gate from screen angle %f with the same ball trajectory', (angle, passed) => {
  const { callbacks } = runDraw('gate', 1, angle);
  expect(callbacks.onGateResult.mock.calls).toEqual([[passed]]);
  expect(callbacks.onTypeLocked).not.toHaveBeenCalled();
});

it('only starts the type draw and final board after a physical promotion', () => {
  const miss = runDraw('admission', 1, Math.PI / 2);
  expect(miss.dials).toEqual(['admission']);
  expect(miss.callbacks.onPrize.mock.calls).toEqual([[12]]);
  expect(miss.callbacks.onTypeLocked).not.toHaveBeenCalled();
  const win = runDraw('admission', 1, 0);
  expect(win.dials).toEqual(['admission', 'jp']);
  expect(win.callbacks.onTypeLocked).toHaveBeenCalledTimes(1);
  expect(win.callbacks.onPrize).not.toHaveBeenCalled();
  expect(win.callbacks.onJackpotTower.mock.calls).toEqual([[{ kind: 'jackpot', shape: 'pyramid', payout: 1200 }]]);
});


it('spins at a steady speed and freezes on the displayed angle independently of the ball bearing', () => {
  const target = Math.PI / 3;
  const { wheelAngles, crossingAngle } = runDraw('gate', 1, target, false);
  expect(wheelAngles.length).toBeGreaterThan(100);
  expect(crossingAngle).toBeDefined();
  for (let i = 2; i < wheelAngles.length; i++) {
    const delta = wheelAngles[i]! - wheelAngles[i - 1]!;
    expect(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)))).toBeLessThanOrEqual(2 / 60 + 1e-9);
  }
  expect(wheelAngles.at(-1)).toBeCloseTo(target);
  expect(wheelAngles.at(-1)).not.toBeCloseTo(crossingAngle!);
});
