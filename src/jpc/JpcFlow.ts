import { FixedStepRunner } from '../core/FixedStepRunner';
import { JP_TYPES, WHEEL_POCKETS, jpTypeAtCrossing, type JpType, type JpId } from '../draw/JpTypeDraw';
import { MINI_DRAW_OPTIONS, miniDrawIndexAtCrossing, type MiniDrawOption } from '../draw/miniGameDraw';
import { DRAW_LAYOUT, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';
import type { JackpotWheelView } from './JackpotWheelView';

const RETRY_AFTER_SECONDS = 38;
const REVEAL_SECONDS = 0.78;
const WHEEL_DEGREES_PER_SECOND = 300;

interface Callbacks {
  onTypeLocked: (label: string) => void;
  onMiniResult: (result: MiniDrawOption) => void;
  onPrize: (payout: number) => void;
  onReport: (message: string, settled: boolean) => void;
}

type Mode = 'mini' | 'jp';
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
  let nearMouth = false;
  let angle = 0;
  let result: { target: number; mini?: MiniDrawOption; jp?: JpType } | undefined;
  let reveal: { elapsed: number; from: number; to: number } | undefined;

  function updateControls(): void {
    close.hidden = mode !== 'jp' || phase === 'idle';
  }

  function drawTitle(): string {
    return mode === 'mini' ? '小游戏轮盘' : 'JP 类型抽选';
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
    retry.hidden = true;
    status.textContent = '';
    cabinet.setPresentation('idle');
    cabinet.setDisplay('小游戏轮盘', '等待正面出球');
    cabinet.setDial('idle');
    cabinet.setWheel(0);
    updateControls();
  }

  function start(): void {
    disposePhysics();
    angle = 0;
    simulatedSeconds = 0;
    nearMouth = false;
    result = undefined;
    reveal = undefined;
    retry.hidden = true;
    cabinet.setWheel(0);
    cabinet.setPresentation('drawing', !reducedMotion.matches);
    cabinet.setDial(mode);
    status.textContent = '外圈绕行 · 等实体球接近孔口。';
    cabinet.setDisplay(drawTitle(), '外圈绕行');
    try {
      physics = new SingleHolePhysics(crypto.getRandomValues(new Uint32Array(1))[0]!);
      cabinet.updateBall(physics);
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
    const { target, mini, jp } = result;
    disposePhysics();
    cabinet.setWheel(target);
    if (mini) {
      cabinet.setPresentation('idle');
      cabinet.setDisplay(drawTitle(), mini.label);
      const detail = { mini: '从上方投放口入台', balls: '普通球分批回台', charge: '已计入下一次抽选' }[mini.kind];
      status.textContent = `抽到 ${mini.label} · ${detail}。`;
      phase = 'idle';
      callbacks.onMiniResult(mini);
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
      result = { mini: MINI_DRAW_OPTIONS[index]!, target: (1 - index / MINI_DRAW_OPTIONS.length) * 360 % 360 };
    } else {
      const jp = jpTypeAtCrossing(point.x);
      result = { jp, target: jp.id === JP_TYPES[0].id ? 0 : 180 };
    }
    if (reducedMotion.matches) {
      finishReveal();
      return;
    }
    const distance = (result.target - angle % 360 + 360) % 360;
    reveal = { elapsed: 0, from: angle, to: angle + distance + (distance < 180 ? 360 : 0) };
    phase = 'revealing';
    status.textContent = '实体球已穿孔，轮盘正在停下。';
    cabinet.setDisplay(drawTitle(), '落孔揭晓');
  }

  function tick(seconds: number): void {
    if (phase === 'challenge') {
      tickChallenge(seconds);
      return;
    }
    if (!physics || (phase !== 'rolling' && phase !== 'revealing')) return;
    const draw = physics;
    const elapsed = Math.min(seconds, 0.10);
    if (phase === 'rolling' && !reducedMotion.matches) {
      angle += elapsed * WHEEL_DEGREES_PER_SECOND * (nearMouth ? 0.34 : 1);
      cabinet.setWheel(angle);
    }
    stepRunner.advance(seconds, (dt) => {
      if (phase === 'rolling') {
        simulatedSeconds += dt;
        if (draw.step()) capture(draw.collectionPoint!);
      } else if (phase === 'revealing') {
        draw.step();
      }
    });
    cabinet.updateBall(physics);
    if (phase === 'rolling' && !nearMouth) {
      const { x, z } = draw.ballPosition;
      if (Math.hypot(x, z) <= DRAW_LAYOUT.innerTrackRadius) {
        nearMouth = true;
        status.textContent = '贴孔绕行 · 等实体球完全入孔。';
        cabinet.setDisplay(drawTitle(), '贴孔绕行');
      }
    }
    if (phase === 'rolling' && retry.hidden && simulatedSeconds >= RETRY_AFTER_SECONDS) {
      retry.hidden = false;
      status.textContent = '球尚未穿孔，可以继续等待或复位。';
    }
    if (phase === 'revealing' && reveal) {
      reveal.elapsed += elapsed;
      const progress = Math.min(reveal.elapsed / REVEAL_SECONDS, 1);
      cabinet.setWheel(reveal.from + (reveal.to - reveal.from) * (1 - (1 - progress) ** 3));
      if (progress === 1) finishReveal();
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
    const detail = physics.seconds >= JACKPOT_WHEEL.brakeStart ? '减速入孔' : '轮盘运行';
    cabinet.setDisplay(jp.label, `${detail}　${elapsed}s`);
    if (elapsed === JACKPOT_WHEEL.brakeStart) status.textContent = '轮盘开始减速，等待实体球真正入孔。';
    if (physics.seconds >= 95) {
      retry.hidden = false;
      status.textContent = '球尚未入孔。可以继续等待，或复位这一轮。';
    }
  }

  function settleChallenge(jp: JpType, slot: number): void {
    phase = 'complete';
    retry.hidden = true;
    board?.dispose();
    board = undefined;
    const prize = WHEEL_POCKETS[slot]!;
    const payout = prize === 'JP' ? jp.payout : prize;
    const message = prize === 'JP' ? `命中 ${jp.label}，开始投放 ${payout} 颗实体奖球！`
      : `落入 ${prize} 球奖孔，开始投放 ${payout} 颗实体奖球。`;
    status.textContent = message;
    cabinet.setPresentation('prize', !reducedMotion.matches);
    cabinet.setDisplay(jp.label, prize === 'JP' ? `JACKPOT　${payout} 球` : `获得 ${payout} 球`);
    callbacks.onPrize(payout);
    callbacks.onReport(message, true);
  }

  retry.addEventListener('click', () => {
    if (retry.hidden) return;
    if (activeJp) beginChallenge(activeJp);
    else start();
  });
  close.addEventListener('click', reset);

  return {
    get idle() { return phase === 'idle'; },
    get drawingMini() { return mode === 'mini' && phase !== 'idle'; },
    open(next: Mode): void {
      if (phase !== 'idle') return;
      mode = next;
      start();
    },
    tick,
    reset,
  };
}
