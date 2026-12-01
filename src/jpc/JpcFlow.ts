import { FixedStepRunner } from '../core/FixedStepRunner';
import { JP_TYPES, jpTypeAtCrossing, type JpType, type JpId } from '../draw/JpTypeDraw';
import { SeededRandom } from '../core/SeededRandom';
import { MINI_GAME_BALLS, miniGameBallAtCrossing, type MiniGameBall } from '../draw/miniGameDraw';
import { DRAW_LAYOUT, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import { JpcPhysics, STEP_SECONDS, type JpcResult } from './JpcBoard';
import type { JpcBoardView } from './JpcBoardView';

const RETRY_AFTER_SECONDS = 18;
const REVEAL_SECONDS = 0.78;
const WHEEL_DEGREES_PER_SECOND = 300;

interface Callbacks {
  onTypeLocked: (label: string) => void;
  onMiniGameBall: (ball: MiniGameBall) => void;
  onJackpot: (jp: JpType) => void;
  onReport: (message: string, settled: boolean) => void;
}

type Mode = 'mini' | 'jp';
type Phase = 'idle' | 'rolling' | 'revealing' | 'challenge' | 'complete' | 'error';

export function createJpcFlow(panel: HTMLElement, cabinet: SingleHoleView, boards: Record<JpId, JpcBoardView>, callbacks: Callbacks) {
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
  const boardRunner = new FixedStepRunner(STEP_SECONDS, 8);

  let mode: Mode = 'mini';
  let phase: Phase = 'idle';
  let physics: SingleHolePhysics | undefined;
  let board: JpcPhysics | undefined;
  let activeJp: JpType | undefined;
  let challengeSeed = 0;
  let simulatedSeconds = 0;
  let angle = 0;
  let result: { label: string; target: number; miniGame?: MiniGameBall; jp?: JpType } | undefined;
  let reveal: { elapsed: number; from: number; to: number } | undefined;

  function updateControls(): void {
    close.hidden = mode !== 'jp' || phase === 'idle';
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
    cabinet.setDisplay('单孔抽选', '等待蓄能或 JPC');
    cabinet.showMiniSectors(false);
    cabinet.setWheel(0);
    updateControls();
  }

  function start(): void {
    disposePhysics();
    angle = 0;
    simulatedSeconds = 0;
    result = undefined;
    reveal = undefined;
    retry.hidden = true;
    cabinet.setWheel(0);
    const title = mode === 'mini' ? '小游戏球抽选' : 'JP 类型抽选';
    cabinet.showMiniSectors(mode === 'mini');
    status.textContent = `${title}进行中，等待实体球穿孔。`;
    cabinet.setDisplay(title, '等待球穿孔');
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
    const { label, target, miniGame, jp } = result;
    disposePhysics();
    cabinet.setWheel(target);
    cabinet.setDisplay(mode === 'mini' ? '小游戏球抽选' : 'JP 类型抽选', label);
    if (miniGame) {
      status.textContent = `抽到${label}，已加入推台投放队列。`;
      phase = 'idle';
      callbacks.onMiniGameBall(miniGame);
    } else if (jp) {
      callbacks.onTypeLocked(label);
      beginChallenge(jp);
    }
    updateControls();
  }

  function capture(crossingX: number): void {
    retry.hidden = true;
    if (mode === 'mini') {
      const miniGame = miniGameBallAtCrossing(crossingX);
      result = { miniGame, label: MINI_GAME_BALLS[miniGame].label, target: miniGame === 'balance' ? 0 : 180 };
    } else {
      const jp = jpTypeAtCrossing(crossingX);
      result = { jp, label: jp.label, target: jp.id === JP_TYPES[0].id ? 0 : 180 };
    }
    if (reducedMotion.matches) {
      finishReveal();
      return;
    }
    const distance = (result.target - angle % 360 + 360) % 360;
    reveal = { elapsed: 0, from: angle, to: angle + distance + (distance < 180 ? 360 : 0) };
    phase = 'revealing';
    status.textContent = '实体球已穿孔，轮盘正在停下。';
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
      angle += elapsed * WHEEL_DEGREES_PER_SECOND;
      cabinet.setWheel(angle);
    }
    stepRunner.advance(seconds, (dt) => {
      if (phase === 'rolling') {
        simulatedSeconds += dt;
        if (draw.step()) capture(draw.collectionX!);
      } else if (phase === 'revealing') {
        draw.step();
      }
    });
    cabinet.updateBall(physics);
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
    boardRunner.reset();
    status.textContent = `${jp.label} · ${jp.machine}已发球，等待实体球落槽。`;
    cabinet.setDisplay(jp.label, `${jp.machine}抽选中`);
    try {
      const aim = new SeededRandom(challengeSeed ^ 0x52c1830a).range(-0.9, 0.9);
      board = new JpcPhysics(challengeSeed, jp.id);
      board.release(aim);
      boards[jp.id].update(board);
    } catch (error) {
      board?.dispose();
      board = undefined;
      console.error(error);
      phase = 'error';
      status.textContent = 'JP 抽选装置启动失败。';
    }
  }

  function tickChallenge(seconds: number): void {
    if (!board || !activeJp) return;
    const physics = board;
    const jp = activeJp;
    let outcome: JpcResult | null = null;
    boardRunner.advance(seconds, () => { outcome ??= physics.step(); });
    boards[jp.id].update(physics);
    if (!outcome) return;
    settleChallenge(jp, outcome);
  }

  function settleChallenge(jp: JpType, outcome: JpcResult): void {
    phase = 'complete';
    board?.dispose();
    board = undefined;
    const message = outcome.won ? `命中 ${jp.label}，开始投放 ${jp.payout} 颗实体奖球！`
      : outcome.status === 'timeout' ? '挑战球未落槽，本次挑战结束。' : `落入 ${outcome.pocket} 号槽，本次未命中 JP。`;
    status.textContent = message;
    cabinet.setDisplay(jp.label, outcome.won ? `中了！${jp.payout} 球` : '本次未命中');
    if (outcome.won) callbacks.onJackpot(jp);
    callbacks.onReport(message, true);
  }

  retry.addEventListener('click', () => { if (!retry.hidden) start(); });
  close.addEventListener('click', reset);

  return {
    get idle() { return phase === 'idle'; },
    open(next: Mode): void {
      if (phase !== 'idle') return;
      mode = next;
      if (next === 'jp') challengeSeed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      start();
    },
    tick,
    reset,
  };
}
