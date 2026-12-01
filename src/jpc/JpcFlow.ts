import { type BallTowerReward } from '../config/ballTower';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { passesAtCrossing, type ChanceMode } from '../draw/GateChallenge';
import { WHEEL_POCKETS, jpTypeAtCrossing, type JpType, type JpId } from '../draw/JpTypeDraw';
import { MINI_DRAW_OPTIONS, miniDrawIndexAtCrossing, type MiniDrawOption } from '../draw/miniGameDraw';
import { DRAW_LAYOUT, DRAW_RAIL, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';
import type { JackpotWheelView } from './JackpotWheelView';

const RETRY_AFTER_SECONDS = 38;
const MAX_RAIL_SECONDS = 4.5;
const DISPLAY_WHEEL_SPEED = 2; // radians per second
const STOP_TOLERANCE = 0.002;

interface Callbacks {
  onGateResult: (passed: boolean) => void;
  onTypeLocked: (label: string) => void;
  onMiniResult: (result: MiniDrawOption) => void;
  onPrize: (payout: number) => void;
  onJackpotTower: (reward: BallTowerReward) => void;
  onReport: (message: string, settled: boolean) => void;
}

type Mode = 'mini' | ChanceMode | 'jp';
type Phase = 'idle' | 'rolling' | 'revealing' | 'challenge' | 'complete' | 'error';

export function createJpcFlow(panel: HTMLElement, cabinet: SingleHoleView, boards: Record<JpId, JackpotWheelView>, callbacks: Callbacks) {
  function get<T extends HTMLElement>(id: string): T {
    const node = panel.querySelector<T>(`#${id}`);
    if (!node) throw new Error(`Missing JPC control: ${id}`);
    return node;
  }

  const status = get('jpc-status');
  const retry = get<HTMLButtonElement>('jp-draw-retry');
  const close = get<HTMLButtonElement>('jpc-close');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stepRunner = new FixedStepRunner(DRAW_LAYOUT.stepSeconds, 8);
  const boardRunner = new FixedStepRunner(JACKPOT_WHEEL.stepSeconds, 8);

  let mode: Mode = 'mini';
  let phase: Phase = 'idle';
  let physics: SingleHolePhysics | undefined;
  let board: JackpotWheelPhysics | undefined;
  let activeJp: JpType | undefined;
  let lastChallengeSecond = -1;
  let simulatedSeconds = 0;
  let entering = false;
  let nearMouth = false;
  let nextDraw: Mode | undefined;
  let result: { passed?: boolean; mini?: MiniDrawOption; jp?: JpType } | undefined;
  let revealElapsed = 0;
  let wheelAngle = 0;
  let stopAngle: number | undefined;

  function updateControls(): void {
    close.hidden = phase !== 'complete' || nextDraw !== undefined;
  }

  function drawTitle(): string {
    return { mini: '小游戏轮盘', gate: '闸门抽选', admission: 'JPC 晋级抽选', jp: 'JP 类型抽选' }[mode];
  }

  function disposePhysics(): void {
    physics?.dispose();
    physics = undefined;
    cabinet.updateBall();
    stepRunner.reset();
  }

  function reset(): void {
    disposePhysics();
    board?.dispose();
    board = undefined;
    if (activeJp) boards[activeJp.id].update();
    activeJp = undefined;
    boardRunner.reset();
    phase = 'idle';
    nextDraw = undefined;
    retry.hidden = true;
    status.textContent = '';
    cabinet.setPresentation('idle');
    cabinet.setDisplay('小游戏轮盘', '等待正面落球');
    cabinet.setDial('idle');
    cabinet.setWheelAngle(0);
    updateControls();
  }

  function start(): void {
    disposePhysics();
    simulatedSeconds = 0;
    entering = true;
    nearMouth = false;
    result = undefined;
    revealElapsed = 0;
    wheelAngle = 0;
    stopAngle = undefined;
    retry.hidden = true;
    cabinet.setWheelAngle(0);
    cabinet.setPresentation('drawing', !reducedMotion.matches);
    cabinet.setDial(mode);
    status.textContent = '上轨发球 · 抽选球沿钢轨进入环形轨道。';
    cabinet.setDisplay(drawTitle(), '上轨发球');
    try {
      physics = new SingleHolePhysics(crypto.getRandomValues(new Uint32Array(1))[0]!);
      cabinet.updateBall(physics);
      if (!reducedMotion.matches) {
        const { x, z } = physics.ballPosition;
        wheelAngle = Math.atan2(z, x);
        cabinet.setWheelAngle(wheelAngle);
      }
      phase = 'rolling';
    } catch (error) {
      console.error(error);
      phase = 'error';
      status.textContent = '单孔装置启动失败，可以重试。';
      retry.hidden = false;
    }
    updateControls();
  }

  function finishReveal(): void {
    if (!result) return;
    const { mini, jp, passed } = result;
    disposePhysics();
    if (mini) {
      cabinet.setPresentation('idle');
      cabinet.setDisplay(drawTitle(), mini.label);
      const detail = { mini: '从上方投放口入台', balls: '普通球分批回台', tower: '底层推块将收回升塔' }[mini.kind];
      status.textContent = `抽到 ${mini.label} · ${detail}。`;
      holdResult();
      callbacks.onMiniResult(mini);
    } else if (passed !== undefined) {
      const label = mode === 'gate' ? (passed ? '开闸 · 金色资格球' : '获得 6 球')
        : (passed ? '晋级 · 即将抽 JP 类型' : '获得 12 球');
      cabinet.setDisplay(drawTitle(), label);
      cabinet.setPresentation('idle');
      status.textContent = drawTitle() + ' · ' + label;
      if (mode === 'gate') callbacks.onGateResult(passed);
      else if (passed) {
        nextDraw = 'jp';
        callbacks.onReport('晋级通过，等待类型抽选。', false);
      } else {
        callbacks.onPrize(12);
        callbacks.onReport('晋级未通过，获得 12 球。', true);
      }
      holdResult();
    } else if (jp) {
      callbacks.onTypeLocked(jp.label);
      beginChallenge(jp);
    }
    updateControls();
  }

  function capture(point: Readonly<{ x: number; z: number }>): void {
    retry.hidden = true;
    if (mode === 'mini') {
      const index = miniDrawIndexAtCrossing(point);
      result = { mini: MINI_DRAW_OPTIONS[index]! };
    } else if (mode === 'gate' || mode === 'admission') {
      result = { passed: passesAtCrossing(mode, point) };
    } else {
      const jp = jpTypeAtCrossing(point.x);
      result = { jp };
    }
    stopAngle = Math.atan2(point.z, point.x);
    phase = 'revealing';
    status.textContent = '已锁定落点 · 看球沿双钢轨落下。';
    cabinet.setDisplay(drawTitle(), '双轨接球');
  }

  function updateWheel(target: number, seconds: number, settling: boolean): boolean {
    // The ball's bearing can change rapidly as its orbit shrinks into the hole.
    const difference = target - wheelAngle;
    const delta = Math.atan2(Math.sin(difference), Math.cos(difference));
    const dt = Math.min(seconds, 1 / 30);
    const limit = DISPLAY_WHEEL_SPEED * dt;
    if (reducedMotion.matches || Math.abs(delta) <= Math.min(STOP_TOLERANCE, limit)) {
      wheelAngle = target;
      cabinet.setWheelAngle(wheelAngle);
      return true;
    }
    const step = settling ? delta * -Math.expm1(-9 * dt) : delta;
    wheelAngle += Math.max(-limit, Math.min(limit, step));
    cabinet.setWheelAngle(wheelAngle);
    return false;
  }

  function holdResult(): void {
    phase = 'complete';
    revealElapsed = 0;
  }

  function tick(seconds: number): void {
    if (phase === 'complete') {
      revealElapsed += Math.min(seconds, 0.1);
      if (revealElapsed >= 3) {
        phase = 'idle';
        if (nextDraw) {
          mode = nextDraw;
          nextDraw = undefined;
          start();
        }
        updateControls();
      }
      return;
    }
    if (phase === 'challenge') {
      tickChallenge(seconds);
      return;
    }
    if (!physics || (phase !== 'rolling' && phase !== 'revealing')) return;
    const draw = physics;
    stepRunner.advance(seconds, (dt) => {
      if (phase === 'rolling') {
        simulatedSeconds += dt;
        if (draw.step()) capture(draw.collectionPoint!);
      } else if (phase === 'revealing') {
        revealElapsed += dt;
        draw.step();
      }
    });
    cabinet.updateBall(physics);
    if (phase === 'rolling' && !reducedMotion.matches) {
      const { x, z } = draw.ballPosition;
      updateWheel(Math.atan2(z, x), seconds, false);
    }
    if (phase === 'rolling' && entering && draw.ballPosition.y < DRAW_LAYOUT.wallTopY) {
      entering = false;
      status.textContent = drawTitle() + ' · 外圈绕行';
      cabinet.setDisplay(drawTitle(), '外圈绕行');
    }
    if (phase === 'rolling' && !nearMouth) {
      const { x, z } = draw.ballPosition;
      if (Math.hypot(x, z) <= DRAW_LAYOUT.innerTrackRadius) {
        nearMouth = true;
        status.textContent = drawTitle() + ' · 贴孔绕行';
        cabinet.setDisplay(drawTitle(), '贴孔绕行');
      }
    }
    if (phase === 'rolling' && retry.hidden && simulatedSeconds >= RETRY_AFTER_SECONDS) {
      retry.hidden = false;
      status.textContent = '球尚未穿孔，可以继续等待或复位。';
    }
    if (phase === 'revealing') {
      const stopped = updateWheel(stopAngle!, seconds, true);
      if (stopped && (draw.ballPosition.z >= DRAW_RAIL.endZ || revealElapsed >= MAX_RAIL_SECONDS)) finishReveal();
    }
  }

  function beginChallenge(jp: JpType): void {
    phase = 'challenge';
    activeJp = jp;
    lastChallengeSecond = -1;
    retry.hidden = true;
    board?.dispose();
    board = undefined;
    boardRunner.reset();
    try {
      board = new JackpotWheelPhysics(crypto.getRandomValues(new Uint32Array(1))[0]!);
      boards[jp.id].update(board);
      cabinet.setPresentation('drawing', !reducedMotion.matches);
      cabinet.setDisplay(jp.label, '实体轮盘抽选');
      status.textContent = `${jp.machine}已发球，等待实体球入孔。`;
    } catch (error) {
      board?.dispose();
      board = undefined;
      console.error(error);
      phase = 'error';
      status.textContent = 'JP 抽选装置启动失败，可以复位。';
      retry.hidden = false;
    }
  }

  function tickChallenge(seconds: number): void {
    if (!board || !activeJp) return;
    const physics = board;
    const jp = activeJp;
    let slot: number | undefined;
    boardRunner.advance(seconds, () => { slot ??= physics.step(); });
    const view = boards[jp.id];
    view.update(physics);
    if (slot !== undefined) {
      view.settle(slot, physics.angle);
      settleChallenge(jp, slot);
      return;
    }
    const elapsed = Math.floor(physics.seconds);
    if (elapsed === lastChallengeSecond) return;
    lastChallengeSecond = elapsed;
    const detail = physics.braking ? '机械制动' : '轮盘运行';
    cabinet.setDisplay(jp.label, `${detail}　${elapsed}s`);
    if (physics.braking && elapsed <= Math.ceil(physics.brakeStart)) status.textContent = '机械开始制动 · 等待实体球入孔。';
    if (physics.seconds >= physics.brakeEnd + 18) {
      retry.hidden = false;
      status.textContent = '球尚未入孔。可以继续等待，或复位这一轮。';
    }
  }

  function settleChallenge(jp: JpType, slot: number): void {
    holdResult();
    retry.hidden = true;
    board?.dispose();
    board = undefined;
    const prize = WHEEL_POCKETS[slot]!;
    const tower = { kind: 'jackpot', shape: jp.towerShape, payout: jp.towerPayout } as const;
    const payout = prize === 'JP' ? tower.payout : prize;
    const message = prize === 'JP' ? `命中 ${jp.label}，获得价值 ${payout} 球的${tower.shape === 'cylinder' ? '圆柱塔' : '金字塔'}。`
      : `落入 ${prize} 球奖孔，开始投放 ${payout} 颗实体奖球。`;
    status.textContent = message;
    cabinet.setPresentation('prize', !reducedMotion.matches);
    cabinet.setDisplay(jp.label, prize === 'JP' ? `JP 球塔 · ${payout} 球` : `获得 ${payout} 球`);
    updateControls();
    if (prize === 'JP') callbacks.onJackpotTower(tower);
    else callbacks.onPrize(payout);
    callbacks.onReport(message, true);
  }

  retry.addEventListener('click', () => {
    if (retry.hidden) return;
    if (mode === 'jp' && activeJp) beginChallenge(activeJp);
    else start();
  });
  close.addEventListener('click', reset);

  return {
    get idle() { return phase === 'idle'; },
    get pendingType() { return nextDraw === 'jp'; },
    open(next: Mode): void {
      if (phase !== 'idle') return;
      if (activeJp) boards[activeJp.id].update();
      activeJp = undefined;
      mode = next;
      start();
    },
    tick,
    reset,
  };
}
