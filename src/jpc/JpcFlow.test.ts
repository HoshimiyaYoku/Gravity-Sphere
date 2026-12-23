import { BallAccount } from '../core/BallAccount';
import RAPIER from '@dimforge/rapier3d-compat';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { DRAW_LAYOUT, SingleHolePhysics } from '../draw/SingleHolePhysics';
import { expeditionAngle, type Trip } from '../draw/Expedition';
import type { Forge } from './Forge';
import type { Waterfall } from '../draw/Waterfall';
import { towerLevels } from '../config/ballTower';
import type { SingleHoleView } from '../draw/SingleHoleView';
import type { EmberView } from './EmberView';
import type { JackpotWheelView } from './JackpotWheelView';
import { BOWL_WAIT_SECONDS, createJpcFlow } from './JpcFlow';

beforeAll(async () => { await RAPIER.init(); });
afterEach(() => vi.unstubAllGlobals());

function collectionSeconds(seed: number, profile: 'classic' | 'rapid' | 'expedition'): number {
  const draw = new SingleHolePhysics(seed, profile);
  let steps = 1;
  try {
    while (steps <= 65 / DRAW_LAYOUT.stepSeconds && !draw.step()) steps += 1;
    expect(draw.collectionPoint).toBeDefined();
  } finally {
    draw.dispose();
  }
  return steps * DRAW_LAYOUT.stepSeconds;
}

function prepareDraw(seed: number, targets: readonly number[], reducedMotion: boolean, boardSeeds: number[], profile: 'classic' | 'rapid' | 'expedition' = 'classic') {
  const elapsed = collectionSeconds(seed, profile);
  const turn = 2 * Math.PI;
  const phases = targets.map(angle => {
    const phase = ((angle - elapsed - BOWL_WAIT_SECONDS) % turn + turn) % turn;
    return Math.floor(phase / turn * 0x100000000);
  });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  const random = vi.fn((buffer: Uint32Array) => {
    buffer[0] = buffer.length === 1 ? boardSeeds.shift() ?? seed : seed;
    for (let i = 1; i < buffer.length; i++) buffer[i] = phases.shift() ?? 0;
    return buffer;
  });
  vi.stubGlobal('crypto', { getRandomValues: random });
  const controls = new Map<string, EventTarget & { hidden: boolean; textContent: string }>();
  const panel = { querySelector(id: string) {
    if (!controls.has(id)) controls.set(id, Object.assign(new EventTarget(), { hidden: true, textContent: '' }));
    return controls.get(id);
  } } as unknown as HTMLElement;
  const dials: (string | Trip)[] = [];
  const wheelAngles: number[] = [];
  let crossingAngle: number | undefined;
  let waterfall: Waterfall | undefined;
  let forge: Forge | undefined;
  const display = {
    setChallengeProgress() {}, setStarPockets() {},
    setDial(name: string | Trip) { dials.push(name); }, setDisplay() {},
    setWheelAngle(angle: number) { wheelAngles.push(angle); },
    screen: { updateForge(board?: Forge) { forge = board; }, showJpResult() {}, updateTide() {}, updateWaterfall(board: Waterfall) { waterfall = board; }, showTrialResult() {} },
    updateBall(physics?: { collectionPoint?: { x: number; z: number } }) {
      const point = physics?.collectionPoint;
      if (point) crossingAngle = Math.atan2(point.z, point.x);
    },
  } as unknown as SingleHoleView;
  const landings = vi.fn<(pocket: number, angle: number) => void>();
  const board = { update() {}, settle: landings, setLayers() {}, setPocketAwards() {} } as unknown as JackpotWheelView;
  const account = new BallAccount();
  const callbacks = { bowlWaitSeconds:vi.fn(()=>BOWL_WAIT_SECONDS), consumeEmberAssist:vi.fn(()=>false),onMoment: vi.fn(), onChallenge: vi.fn(), onForgeCenter: vi.fn(), lockJackpot: account.lockJackpot.bind(account), onCue: vi.fn(), onIgnition: vi.fn(), onPrize: vi.fn(), onJackpotTower: vi.fn(), onReport: vi.fn(), onTypeLocked: vi.fn(), onMiniResult: vi.fn(), onMechanism: vi.fn(), onExpedition: vi.fn(), onTrialPrize: vi.fn() };
  const flow = createJpcFlow(panel, display, { ember: board as unknown as EmberView, star: board }, callbacks);
  function finish() {
    for (let frame = 0; frame < 60 * 600 && !flow.idle; frame += 1) flow.tick(1 / 60);
    expect(flow.idle).toBe(true);
  }
  return { account, flow, finish, controls, screen: display.screen, dials, callbacks, wheelAngles, get crossingAngle() { return crossingAngle; },
    get waterfall() { return waterfall; }, get forge() { return forge; }, landings, random };
}

it.each([[0, 400, '星泉瀑布 ×2'], [0xffffffff, 200, '星泉瀑布']] as const)(
  'locks the physical multiplier for a waterfall, opening roll %i', (roll, amount, title) => {
    const draw = prepareDraw(1, [], false, [roll, 893]);
    const { flow, callbacks, finish, random } = draw;
    flow.previewWaterfall();
    flow.previewTide();
    flow.open('jp');
    expect(flow.trial).toBe('waterfall');
    for (let i = 0; i < 60 * 40 && !draw.waterfall?.finished; i++) flow.tick(1 / 60);
    expect(draw.waterfall!.state.blueSlots).toEqual([4, 3, 4, 1, 2]);
    expect(draw.waterfall!.state.goldSlot).toBe(3);
    expect(callbacks.onMoment.mock.calls).toEqual([
      ['waterfall',title,'五颗蓝球集泉'],
      ['waterfall','金球定倍率','基础 20 球'],
      ['waterfall','星泉汇流',roll ? '20 × 10' : '20 × 10 × 2'],
    ]);
    expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
    finish();
    flow.tick(1 / 30);
    expect(callbacks.onTrialPrize.mock.calls).toEqual([[title, amount]]);
    expect(callbacks.onCue.mock.calls.filter(([cue]) => cue === 'pocket')).toHaveLength(1);
    expect(callbacks.onPrize).not.toHaveBeenCalled();
    expect(random).toHaveBeenCalledTimes(2);
  },
);

it('keeps all five blue slots on a gold retry and never pays a reset trial', () => {
  const draw = prepareDraw(1, [], true, [0, 893, 7, 0xffffffff, 0]);
  const { flow, controls, callbacks, finish } = draw;
  flow.previewWaterfall();
  for (let i = 0; i < 60 * 40 && !draw.waterfall?.gold; i++) flow.tick(1 / 60);
  const before = draw.waterfall!.state;
  expect(before.blueSlots).toHaveLength(5);
  const retry = controls.get('#jp-draw-retry')!;
  retry.hidden = false;
  retry.dispatchEvent(new Event('click'));
  expect(draw.waterfall!.state).toEqual(before);
  expect(draw.waterfall!.gold).toBe(true);
  finish();
  expect(draw.waterfall!.landings.size).toBe(1);
  expect(callbacks.onTrialPrize.mock.calls[0]![0]).toBe('星泉瀑布 ×2');
  flow.previewWaterfall();
  for (let i = 0; i < 180; i++) flow.tick(1 / 60);
  flow.reset();
  for (let i = 0; i < 600; i++) flow.tick(0.1);
  expect(flow.idle).toBe(true);
  expect(callbacks.onTrialPrize).toHaveBeenCalledTimes(1);
});

function runDraw(mode: 'jp' | 'balance' | 'star' | 'ember', seed: number, target: number, reducedMotion = true, boardSeeds: number[] = [], targets = [target]) {
  const draw = prepareDraw(seed, targets, reducedMotion, boardSeeds);
  for (const _ of targets) {
    if (mode === 'star' || mode === 'ember') draw.flow.previewChallenge(mode,mode==='ember');
    else draw.flow.open(mode);
    draw.finish();
  }
  return draw;
}

it('waits for three real centre landings and pays a doubled tide prize once', () => {
  // With this layout, seed 3 reaches the narrow centre channel.
  const { flow, callbacks, finish, random, controls } = prepareDraw(1, [], true, [0, 3, 3, 3]);
  flow.previewTide();
  flow.previewTide();
  flow.open('jp');
  expect(flow.trial).toBe('maze');
  for (let i = 0; i < 60 * 45 && callbacks.onCue.mock.calls.filter(([c]) => c === 'launch').length < 2; i++) {
    flow.tick(1 / 60);
  }
  expect(controls.get('#jpc-status')!.textContent).toContain('第 2 轮 · 已攒 50 球');
  expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
  finish();
  flow.tick(1);
  expect(random).toHaveBeenCalledTimes(4);
  expect(callbacks.onMoment.mock.calls).toEqual([
    ['maze','潮汐迷宫 ×2','金槽开启水门'],
    ['maze','水门开启','+50 球 · 继续'],
    ['maze','潮汐迷宫 ×2','第 2 轮 · 已攒 50'],
    ['maze','水门开启','+100 球 · 继续'],
    ['maze','潮汐迷宫 ×2','第 3 轮 · 已攒 150'],
    ['maze','潮汐归流','+450 球 · 合计 600'],
  ]);
  expect(callbacks.onTrialPrize.mock.calls).toEqual([['潮汐迷宫 ×2', 600]]);
  expect(callbacks.onPrize).not.toHaveBeenCalled();
  expect(callbacks.onTypeLocked).not.toHaveBeenCalled();
  expect(flow.trial).toBeUndefined();
});

it('retains the tide bank across a relaunch and discards an unfinished draw on reset', () => {
  const { flow, callbacks, controls, finish } = prepareDraw(1, [], false, [0xffffffff, 3, 3, 4, 0, 3]);
  flow.previewTide();
  const status = controls.get('#jpc-status')!;
  for (let i = 0; i < 60 * 45 && !status.textContent.includes('第 2 轮'); i++) flow.tick(1 / 60);
  const retry = controls.get('#jp-draw-retry')!;
  retry.hidden = false;
  retry.dispatchEvent(new Event('click'));
  expect(status.textContent).toContain('第 2 轮 · 已攒 25 球');
  finish();
  expect(callbacks.onTrialPrize.mock.calls).toEqual([['潮汐迷宫', 33]]);
  flow.previewTide();
  flow.tick(1 / 30);
  flow.reset();
  expect(flow.idle).toBe(true);
  for (let i = 0; i < 600; i++) flow.tick(0.1);
  expect(callbacks.onTrialPrize).toHaveBeenCalledTimes(1);
});

it.each([
  ['bridge', [0.1], 1, 3],
  ['bridge', [0.5], 1, 3],
  ['resonance', [0.94], 1, 5],
  ['resonance', [Math.PI / 2], 2, 6],
  ['bridge', [Math.PI / 2, 0.1], 2, 96],
  ['resonance', [Math.PI, Math.PI, Math.PI], 1, 300],
  ['bridge', [Math.PI / 2, Math.PI / 2, Math.PI / 2], 2, 600],
] as const)('locks %s at each crossing, rolls the multiplier once and delivers only the total', (mode, targets, multiplier, amount) => {
  const roll = multiplier === 2 ? 0 : 0xffffffff;
  const { flow, finish, callbacks, dials, wheelAngles, random } = prepareDraw(1, targets, mode === 'resonance', [roll], 'expedition');
  flow.open(mode);
  finish();
  expect(random.mock.calls.map(([buffer]) => buffer.length)).toEqual([1, ...targets.map(() => 2)]);
  expect(dials).toEqual(targets.map((_, i) => expect.objectContaining({ game: mode, round: i + 1, multiplier })));
  expect(wheelAngles.at(-1)).toBeCloseTo(expeditionAngle(mode, targets.at(-1)!));
  expect(callbacks.onCue.mock.calls.filter(([cue]) => cue === 'lock')).toHaveLength(targets.length);
  expect(callbacks.onExpedition.mock.calls).toEqual([[mode, amount, multiplier]]);
  expect(callbacks.onMiniResult).not.toHaveBeenCalled();
  expect(callbacks.onPrize).not.toHaveBeenCalled();
});

it('keeps the bank and multiplier on a second-round relaunch, then resets both for a new trip', () => {
  const { flow, finish, callbacks, controls, dials } = prepareDraw(1, [Math.PI / 2, 0.1, 0.1, 0.1], true, [0, 0xffffffff], 'expedition');
  flow.open('bridge');
  for (let i = 0; i < 60 * 80 && dials.length < 2; i++) flow.tick(1 / 60);
  expect(callbacks.onExpedition).not.toHaveBeenCalled();
  expect(dials[1]).toEqual({ game: 'bridge', band: 'base', round: 2, multiplier: 2, bank: 40 });
  const retry = controls.get('#jp-draw-retry')!;
  retry.hidden = false;
  retry.dispatchEvent(new Event('click'));
  expect(dials[2]).toEqual(dials[1]);
  expect(controls.get('#jpc-status')!.textContent).toContain('第 2 轮 · 已攒 80 球');
  finish();
  flow.reset();
  flow.open('bridge');
  finish();
  expect(callbacks.onExpedition.mock.calls).toEqual([['bridge', 96, 2], ['bridge', 3, 1]]);
});

it('starts the physical type draw directly', () => {
  const win = runDraw('jp', 1, 0);
  expect(win.dials).toEqual(['jp']);
  expect(win.callbacks.onTypeLocked).toHaveBeenCalledTimes(1);
  expect(win.callbacks.onPrize).toHaveBeenCalledTimes(1);
  expect(win.callbacks.onCue.mock.calls.slice(0, 4)).toEqual([['launch'], ['rim'], ['lock'], ['launch']]);
  expect(win.callbacks.onCue.mock.calls.filter(([cue]) => cue === 'pocket')).toHaveLength(win.landings.mock.calls.length);
});

it('sends a third-sector navigation stop into the physical forge, with exactly one payout', () => {
  const { flow, finish, callbacks } = prepareDraw(1, [4 * Math.PI / 3], false, [3]);
  flow.open('jp');
  finish();
  expect(callbacks.onTypeLocked.mock.calls).toEqual([['星炉 JP']]);
  expect(callbacks.onChallenge.mock.calls).toEqual([['forge']]);
  expect(callbacks.onMoment).toHaveBeenCalledWith('forge','炉心点亮','JP +1200');
  expect(callbacks.onTrialPrize.mock.calls).toEqual([['星炉 JP', 1380]]);
  expect(callbacks.onPrize).not.toHaveBeenCalled();
  expect(callbacks.onJackpotTower).not.toHaveBeenCalled();
});

it.each([0, 1, 2, 3, 4, 5])('runs the indicated counterweight sector %i through to one reward', index => {
  const { flow, finish, callbacks, controls, random } = prepareDraw(1, [(index-2.5) * Math.PI / 6 + Math.PI*2].map(x=>x%(Math.PI*2)), false,
    index % 3 === 0 ? [0xffffffff, 893] : [0, 3, 3, 3]);
  flow.open('balance');
  for (let i = 0; i < 60 * (35+BOWL_WAIT_SECONDS) && !callbacks.onMechanism.mock.calls.length && !flow.idle; i++) flow.tick(1 / 60);
  if (index % 3 === 2) {
    expect(callbacks.onMiniResult.mock.calls).toEqual([[expect.objectContaining(
      index === 2 ? { kind: 'balls', amount: 60 } : { kind: 'tower', amount: 100 }), false]]);
    expect(callbacks.onMechanism).not.toHaveBeenCalled();
    expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
  } else {
    const falls = index % 3 === 0;
    expect(callbacks.onMechanism.mock.calls).toEqual([[expect.objectContaining({ game: falls ? 'waterfall' : 'maze' })]]);
    expect(flow.idle).toBe(false);
    expect(controls.get('#jpc-close')!.hidden).toBe(true);
    expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
    flow.open('jp');
    finish();
    expect(callbacks.onTrialPrize.mock.calls).toEqual([falls ? ['星泉瀑布', 200] : ['潮汐迷宫 ×2', 600]]);
    expect(callbacks.onMiniResult).not.toHaveBeenCalled();
    expect(random).toHaveBeenCalledTimes(falls ? 3 : 5);
  }
  expect(callbacks.onCue.mock.calls.filter(([cue]) => cue === 'lock')).toHaveLength(1);
  expect(callbacks.onIgnition).not.toHaveBeenCalled();
  expect(callbacks.onTypeLocked).not.toHaveBeenCalled();
  expect(flow.idle).toBe(true);
});

it('spins at a steady speed and freezes on the displayed angle independently of the ball bearing', () => {
  const target = Math.PI / 3;
  const { wheelAngles, crossingAngle } = runDraw('balance', 1, target, false);
  expect(wheelAngles.length).toBeGreaterThan(100);
  expect(crossingAngle).toBeDefined();
  for (let i = 2; i < wheelAngles.length; i++) {
    const delta = wheelAngles[i]! - wheelAngles[i - 1]!;
    expect(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)))).toBeLessThanOrEqual(1 / 60 + 1e-9);
  }
  expect(wheelAngles.at(-1)).toBeCloseTo(target);
  expect(wheelAngles.at(-1)).not.toBeCloseTo(crossingAngle!);
});


// Fixed physical trajectories for the circular pockets, indexed by the engraved number.
const emberOdd = 9; // 11
const emberEvenTriple = 0; // 6
const starTwenty = 6; // 12
const starStop = 3; // 9

it('settles a blue physical stacking challenge into one matching cylinder', () => {
  const {callbacks,flow,finish}=prepareDraw(1,[0],true,[starTwenty,starStop]);
  flow.previewChallenge('star');
  for(let i=0;i<60*150 && !callbacks.onJackpotTower.mock.calls.length;i++)flow.tick(1/60);
  expect(flow.idle).toBe(false);
  expect(flow.shot).toBe('play');
  finish();
  expect(callbacks.onJackpotTower).toHaveBeenCalledTimes(1);
  const tower = callbacks.onJackpotTower.mock.calls[0]![0];
  expect(tower.shape).toBe('cylinder');
  expect(tower.payout).toBe(220);
  expect(towerLevels(tower)).toBe(2);
  expect(callbacks.onPrize).not.toHaveBeenCalled();
});

it('pays a single wave after winning all three physical ember rounds', () => {
  const { callbacks } = runDraw('ember', 0, 0, true, [emberOdd, emberEvenTriple, emberEvenTriple]);
  expect(callbacks.onPrize.mock.calls).toEqual([[1200, true]]);
  expect(callbacks.consumeEmberAssist).not.toHaveBeenCalled();
  expect(callbacks.onJackpotTower).not.toHaveBeenCalled();
});

it('relaunches after each new ember challenge’s first miss and pays 200 once on a second miss', () => {
  const { callbacks, landings } = runDraw('ember', 1, 0, true, Array(4).fill(emberEvenTriple), [0, 0]);
  expect(landings).toHaveBeenCalledTimes(4);
  expect(callbacks.onPrize.mock.calls).toEqual([[200, false], [200, false]]);
});

it('can win all three ember stages after a rescued physical launch', () => {
  const { callbacks, landings } = runDraw('ember', 1, 0, true, [emberEvenTriple, emberOdd, emberEvenTriple, emberEvenTriple]);
  expect(landings).toHaveBeenCalledTimes(4);
  expect(callbacks.onPrize.mock.calls).toEqual([[1200, true]]);
});

it('pays 200 at the second stage without an extra retry', () => {
  const { callbacks, landings } = runDraw('ember', 0, 0, true, [emberOdd, emberOdd]);
  expect(landings).toHaveBeenCalledTimes(2);
  expect(callbacks.onPrize.mock.calls).toEqual([[200, false]]);
});

it('keeps the third-stage consolation at 300', () => {
  const { callbacks, landings } = runDraw('ember', 0, 0, true, [emberOdd, emberEvenTriple, emberOdd]);
  expect(landings).toHaveBeenCalledTimes(3);
  expect(callbacks.onPrize.mock.calls).toEqual([[300, false]]);
});

it('releases a 3000-value tower and keeps drawing until a stop pocket', () => {
  const { callbacks } = runDraw('star', 0, 0, true, [...Array<number>(22).fill(starTwenty), starStop]);
  expect(callbacks.onJackpotTower.mock.calls.map(([tower]) => tower.payout)).toEqual([3000, 3000, 415]);
  expect(towerLevels(callbacks.onJackpotTower.mock.calls[0]![0])).toBe(24);
});

it('locks three different rewards on one physical crossing and carries extra ignition forward', () => {
  const { flow, finish, callbacks } = prepareDraw(1, [Math.PI, Math.PI / 4, Math.PI / 2, 0], false, [], 'rapid');
  flow.open('mini', 3);
  finish();
  expect(callbacks.onCue.mock.calls.filter(([cue]) => cue === 'lock')).toHaveLength(1);
  expect(callbacks.onMiniResult.mock.calls.map(([p]) => p.label)).toEqual(['20 球', '点火 +1', '点火 +1']);
  expect(callbacks.onIgnition.mock.calls).toEqual([[1, false], [1, false]]);
  expect(flow.ignitionProgress).toBe(2);
  flow.open('mini');
  finish();
  expect(flow.ignitionProgress).toBe(0);
  expect(callbacks.onTypeLocked).not.toHaveBeenCalled();
});

it('counts only scheduled front purples, one per locked dial, even across mixed results', () => {
  const a = new BallAccount();
  for (let i = 0; i < 11; i++) a.resolvePurple(0);
  const { flow, finish, callbacks } = prepareDraw(1, [Math.PI, Math.PI / 4, Math.PI / 2, 0], false, [], 'rapid');
  callbacks.onMiniResult.mockImplementation((p, fromPurple) => {
    if (fromPurple) a.resolvePurple(p.kind === 'ignite' ? p.amount : 0);
  });
  flow.open('mini', 3, 'base', 'purple-front');
  flow.open('balance');
  expect(a.purpleDraws).toBe(11);
  finish();
  expect([a.purpleDraws, a.purpleHits, a.pityDue, a.ignitionDue, a.ignition]).toEqual([14, 2, 1, 0, 2]);
  flow.open('mini');
  finish();
  expect(callbacks.onMiniResult.mock.calls.map(([, real]) => real)).toEqual([true, true, true, false]);
  expect(a.purpleDraws).toBe(14);
});

it('uses the locked purple board for all three prizes with identical physical trajectories', () => {
  const results = (band: 'low' | 'high') => {
    const { flow, callbacks, finish, wheelAngles } = prepareDraw(1, [1, 1, 3].map(i => 2 * Math.PI * i / 8), false, [], 'rapid');
    flow.open('mini', 3, band);
    flow.open('mini', 1, 'base');
    finish();
    return { prizes: callbacks.onMiniResult.mock.calls.map(([p]) => p.label), wheelAngles };
  };
  const low = results('low'), high = results('high');
  expect(low.prizes).toEqual(['20 球', '20 球', '20 球']);
  expect(high.prizes).toEqual(['点火 +1', '点火 +1', '点火 +1']);
  expect(low.wheelAngles).toEqual(high.wheelAngles);
});

it('pays the forge once after the last landing and never queues a tower or ember prize', () => {
  const draw = prepareDraw(1, [], false, [3, 5]);
  const { flow, callbacks, finish } = draw;
  flow.previewForge();
  flow.previewForge();
  flow.open('jp');
  expect(flow.trial).toBe('forge');
  for (let i = 0; i < 3600 && !draw.forge!.finished; i++) flow.tick(1 / 60);
  expect(draw.forge!.score.total).toBe(1380);
  expect(callbacks.onForgeCenter).toHaveBeenCalledTimes(1);
  expect(callbacks.onChallenge.mock.calls).toEqual([['forge']]);
  expect(callbacks.onMoment).toHaveBeenCalledWith('forge','炉心点亮','JP +1200');
  expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
  finish();
  expect(draw.forge).toBeUndefined();
  expect(callbacks.onTrialPrize.mock.calls).toEqual([['星炉 JP', 1380]]);
  expect(callbacks.onPrize).not.toHaveBeenCalled();
  expect(callbacks.onJackpotTower).not.toHaveBeenCalled();
  expect(callbacks.onCue.mock.calls.filter(([name]) => name === 'launch')).toHaveLength(6);
  flow.previewForge();
  finish();
  expect(callbacks.onTrialPrize.mock.calls[1]).toEqual(['星炉补给', 260]);
  expect(callbacks.onForgeCenter).toHaveBeenCalledTimes(1);
});

it('retains occupied slots on a mechanical retry and does not pay after a table reset', () => {
  const draw = prepareDraw(1, [], true, [7, 142]);
  const { flow, controls, callbacks, account } = draw;
  account.reserve(200);
  for (let i = 0; i < 199; i++) account.launch();
  flow.previewForge();
  account.launch();
  for (let frame = 0; frame < 1800 && draw.forge!.landings.length < 2; frame++) flow.tick(1 / 60);
  const original = [...draw.forge!.landings];
  expect(original).toEqual([12, 3]);
  const retry = controls.get('#jp-draw-retry')!;
  expect(retry.hidden).toBe(true);
  retry.hidden = false;
  retry.dispatchEvent(new Event('click'));
  expect(draw.forge!.landings).toEqual(original);
  expect(callbacks.onChallenge.mock.calls).toEqual([['forge']]);
  expect(callbacks.onMoment.mock.calls).toEqual([['forge','召来 5 颗流星','双星齐落'],['forge','星火回流','追加一球']]);
  expect(draw.forge!.score.shots).toBe(6);
  expect(draw.forge!.budget).toBe(5);
  expect(draw.forge!.central).toBe(1201);
  expect(draw.forge!.airborne).toBe(0);
  flow.reset();
  for (let i = 0; i < 600; i++) flow.tick(0.1);
  expect(flow.idle).toBe(true);
  expect(draw.forge).toBeUndefined();
  expect(account.jackpot('forge')).toBe(1202);
  expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
});

it('keeps missed pools and pays the locked bonus only for a physical JP win', () => {
  const draw = prepareDraw(1, [], true, [emberOdd, emberOdd, emberOdd, emberEvenTriple, emberEvenTriple, 5, 3, starTwenty, starStop]);
  const { flow, finish, account, callbacks } = draw;
  account.reserve(202);
  for (let i = 0; i < 199; i++) account.launch();
  flow.previewChallenge('ember',true);
  finish();
  expect(account.jackpot('ember')).toBe(1201.99);
  flow.previewChallenge('ember',true);
  account.launch();
  finish();
  expect(callbacks.onPrize.mock.calls).toEqual([[200, false], [1201, true]]);
  expect(account.jackpot('ember')).toBe(1201);

  flow.previewForge();
  finish();
  expect(account.jackpot('forge')).toBe(1202);
  flow.previewForge();
  account.launch();
  expect(draw.forge!.central).toBe(1202);
  finish();
  expect(callbacks.onTrialPrize.mock.calls).toEqual([['星炉补给', 260], ['星炉 JP', 1382]]);
  expect(account.jackpot('forge')).toBe(1200.01);

  flow.previewChallenge('star');
  account.launch();
  finish();
  expect(callbacks.onJackpotTower.mock.calls.map(([tower]) => tower.payout)).toEqual([220]);
  expect(account.jackpot('star')).toBe(200);
  expect(account.jackpot('ember')).toBe(1201.02);
  expect(account.balance).toBe(98);
});

it('keeps the starting tower fixed even after 262601 launches', () => {
  const { flow, account, callbacks, finish } = prepareDraw(1, [], true, [starStop]);
  account.record('topUps', 262600);
  account.record('spent', 262601);
  flow.previewChallenge('star');
  finish();
  expect(callbacks.onJackpotTower.mock.calls.map(([tower]) => tower.payout)).toEqual([200]);
  expect(account.jackpot('star')).toBe(200);
});

it('follows the actual navigation and wheel stages without consuming randomness or granting a second prize', () => {
  const { flow, random, callbacks } = prepareDraw(1, [0], false, [2, 3, 4, 5]);
  expect(flow.shot).toBe('play');
  flow.open('jp');
  const path = new Set<string>();
  for (let frame = 0; frame < 60 * 180 && !flow.idle; frame++) {
    const calls = random.mock.calls.length;
    path.add(flow.shot);
    expect(random.mock.calls.length).toBe(calls);
    flow.tick(1 / 60);
  }
  expect(flow.idle).toBe(true);
  expect([...path]).toEqual(['screen', 'ring', 'ember', 'play']);
  expect(callbacks.onPrize).toHaveBeenCalledTimes(1);
});

it('frames independent trials, then clears the shot on reset', () => {
  const { flow, callbacks } = prepareDraw(1, [], false, [12, 1, 2, 3]);
  flow.previewForge();
  expect(flow.shot).toBe('forge');
  flow.reset();
  flow.previewChallenge('star');
  expect(flow.shot).toBe('star');
  flow.reset();
  flow.previewWaterfall();
  expect(flow.shot).toBe('aqueduct');
  flow.reset();
  flow.previewTide();
  expect(flow.shot).toBe('aqueduct');
  flow.reset();
  expect(flow.shot).toBe('play');
  expect(callbacks.onTrialPrize).not.toHaveBeenCalled();
});

it('suspends an airborne forge ball for a tower without consuming time, a seed or a second award', () => {
  const draw = prepareDraw(1, [], false, [3]);
  draw.flow.previewForge();
  for (let i=0; i<95; i++) draw.flow.tick(1/60);
  const machine = draw.forge!;
  const seconds = machine.seconds;
  expect(machine.airborne).toBe(1);
  const randoms = draw.random.mock.calls.length;
  draw.screen.drawHeld = true;
  for (let i=0; i<360; i++) draw.flow.tick(1/60);
  draw.controls.get('#jpc-close')!.dispatchEvent(new Event('click'));
  expect(draw.forge).toBe(machine);
  expect(machine.seconds).toBe(seconds);
  expect(draw.random).toHaveBeenCalledTimes(randoms);
  expect(draw.callbacks.onTrialPrize).not.toHaveBeenCalled();
  draw.screen.drawHeld = false;
  draw.finish();
  expect(draw.callbacks.onTrialPrize.mock.calls).toEqual([['星炉 JP', 1380]]);
});

it('waits through each full star tower ceremony before requesting the next physical seed', () => {
  const draw = prepareDraw(0, [], true, [...Array<number>(22).fill(starTwenty), starStop]);
  const { screen, callbacks, flow, random } = draw;
  callbacks.onJackpotTower.mockImplementation(() => { screen.drawHeld = true; });
  flow.previewChallenge('star');
  for (const amount of [3000,3000,415]) {
    for (let i=0;i<60*600 && !screen.drawHeld;i++) flow.tick(1/60);
    expect(screen.drawHeld).toBe(true);
    expect(callbacks.onJackpotTower.mock.lastCall![0].payout).toBe(amount);
    const seeds = random.mock.calls.length;
    const awarded = callbacks.onJackpotTower.mock.calls.length;
    for(let i=0;i<720;i++) flow.tick(1/60);
    expect(flow.idle).toBe(false);
    expect(random).toHaveBeenCalledTimes(seeds);
    expect(callbacks.onJackpotTower).toHaveBeenCalledTimes(awarded);
    screen.drawHeld=false;
  }
  draw.finish();
  expect(callbacks.onJackpotTower).toHaveBeenCalledTimes(3);
  expect(flow.shot).toBe('play');
});

it('plays chase on a regular navigation win and pays the physical jackpot just once',()=>{
  const draw=prepareDraw(1,[0],false,[3515315391,1874783856,234252321,2888688082,1248156547]);
  draw.flow.open('jp');
  draw.finish();
  expect(draw.landings.mock.calls.map(([pocket])=>pocket)).toEqual([0,9,11,10,10]);
  expect(draw.callbacks.onPrize.mock.calls).toEqual([[1500,true]]);
  expect(draw.callbacks.consumeEmberAssist).toHaveBeenCalledTimes(1);
});

it('can extend a regular chase, bank pocket awards and exit without winning the jackpot',()=>{
  const draw=prepareDraw(1,[],true,[3485492253,1844960718,204429183,2858864944,1218333409,3872769170]);
  draw.flow.previewChallenge('ember');
  draw.finish();
  expect(draw.landings.mock.calls.length).toBe(6);
  expect(draw.callbacks.onPrize.mock.calls).toEqual([[300,false]]);
});

it('shifts the final sector by exactly the player wait, keeping the same ball trajectory and seed',()=>{
  const attempt=(wait:number)=>{
    const draw=prepareDraw(1,[Math.PI/4],false,[],'rapid');
    const {flow,callbacks,random,wheelAngles}=draw;
    flow.open('mini');
    const initial=wheelAngles[0]!;
    flow.tick(wait);
    const angle=wheelAngles.at(-1)!;
    expect(Math.sin(angle-initial)).toBeCloseTo(Math.sin(wait),10);
    expect(callbacks.onCue).not.toHaveBeenCalled();
    expect(flow.releaseBall()).toBe(true);
    expect(flow.releaseBall()).toBe(false);
    expect(wheelAngles.at(-1)).toBe(angle);
    flow.tick(1/60);
    const diff=wheelAngles.at(-1)!-angle;
    expect(Math.atan2(Math.sin(diff),Math.cos(diff))).toBeCloseTo(1/60,10);
    draw.finish();
    expect(random).toHaveBeenCalledTimes(1);
    expect(callbacks.onCue.mock.calls.map(([cue])=>cue)).toEqual(['launch','rim','lock']);
    expect(callbacks.onMiniResult).toHaveBeenCalledTimes(1);
    return { angle:wheelAngles.at(-1)!,bearing:draw.crossingAngle,label:callbacks.onMiniResult.mock.calls[0]![0].label };
  };
  const a=attempt(0.3),b=attempt(0.3+Math.PI/4);
  expect(a.bearing).toBeDefined();
  expect(a.bearing).toEqual(b.bearing);
  expect(Math.atan2(Math.sin(b.angle-a.angle),Math.cos(b.angle-a.angle))).toBeCloseTo(Math.PI/4,9);
  expect(a.label).not.toBe(b.label);
});

it('continues rotating the three dials, freezes at a tower and auto-releases only once',()=>{
  const {flow,callbacks,random,screen,wheelAngles,finish}=prepareDraw(1,[0,1,2],false,[],'rapid');
  callbacks.bowlWaitSeconds.mockReturnValue(3);
  flow.open('mini',3);
  expect(flow.releaseWindow).toBe(3);
  flow.tick(1);
  expect(flow.releaseRemaining).toBe(2);
  const angle=wheelAngles.at(-1);
  callbacks.bowlWaitSeconds.mockReturnValue(10);
  screen.drawHeld=true;
  flow.tick(12);
  expect(flow.releaseBall()).toBe(false);
  expect(flow.releaseRemaining).toBe(2);
  expect(wheelAngles.at(-1)).toBe(angle);
  screen.drawHeld=false;
  flow.tick(1.99);
  expect(callbacks.onCue).not.toHaveBeenCalled();
  flow.tick(0.01);
  expect(flow.releaseRemaining).toBe(0);
  expect(flow.releaseBall()).toBe(false);
  expect(callbacks.onCue.mock.calls).toEqual([['launch']]);
  expect(callbacks.onMiniResult).not.toHaveBeenCalled();
  finish();
  expect(random).toHaveBeenCalledTimes(1);
  expect(callbacks.onMiniResult).toHaveBeenCalledTimes(3);
  flow.open('balance');
  expect(flow.releaseRemaining).toBe(10);
  const beam=flow.beamPhase;
  flow.tick(1.5);
  expect(flow.beamPhase).not.toBe(beam);
  flow.reset();
  flow.tick(30);
  expect(flow.releaseRemaining).toBe(0);
  expect(flow.releaseBall()).toBe(false);
  expect(callbacks.onCue.mock.calls.filter(([cue])=>cue==='launch')).toHaveLength(1);
});

it('waits for each expedition ball, preserving the opening roll and the bank',()=>{
  const {flow,callbacks,dials}=prepareDraw(1,[Math.PI/2,0.1],true,[0],'expedition');
  flow.open('bridge');
  expect(flow.releaseRemaining).toBe(BOWL_WAIT_SECONDS);
  for(let i=0;i<60*80 && dials.length<2;i++) flow.tick(1/60);
  expect(flow.releaseRemaining).toBe(BOWL_WAIT_SECONDS);
  expect(dials[1]).toMatchObject({round:2,bank:40,multiplier:2});
  expect(callbacks.onExpedition).not.toHaveBeenCalled();
  expect(flow.releaseBall()).toBe(true);
  flow.reset();
});

it('permits a single green continuation without converting any losing sector',()=>{
  const draw=prepareDraw(1,[],false,[3485492253,1844960718,204429183,2858864944,1218333409,3872769170,2232237635]);
  draw.callbacks.consumeEmberAssist.mockReturnValue(true);
  draw.flow.previewChallenge('ember');
  expect(draw.flow.releaseRemaining).toBe(0);
  draw.finish();
  expect(draw.landings.mock.calls.map(([pocket])=>pocket)).toEqual([0,10,7,8,18,12,0]);
  expect(draw.callbacks.onMoment.mock.calls.filter(([,label])=>label.includes('绿印'))).toHaveLength(1);
  expect(draw.callbacks.onPrize.mock.calls).toEqual([[1500,true]]);
});
