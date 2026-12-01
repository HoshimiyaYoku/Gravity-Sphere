import { FixedStepRunner } from '../core/FixedStepRunner';
import { JP_TYPES, JpTypeDraw } from '../draw/JpTypeDraw';
import { MINI_GAME_BALLS, miniGameBallAtCrossing, type MiniGameBall } from '../draw/miniGameDraw';
import { DRAW_LAYOUT, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import { createJpcBoard } from './JpcBoard';

const RETRY_AFTER_SECONDS = 18;
const REVEAL_SECONDS = 0.78;
const WHEEL_DEGREES_PER_SECOND = 300;

interface Callbacks {
  onTypeLocked: (label: string) => void;
  onMiniGameBall: (ball: MiniGameBall) => void;
  onReport: (message: string, settled: boolean) => void;
}

type Mode = 'mini' | 'jp';
type Phase = 'idle' | 'rolling' | 'revealing' | 'ready' | 'challenge' | 'error';

export function createJpcFlow(panel: HTMLElement, cabinet: SingleHoleView, callbacks: Callbacks) {
  function get<T extends HTMLElement>(id: string): T {
    const node = panel.querySelector<T>(`#${id}`);
    if (!node) throw new Error(`Missing JPC control: ${id}`);
    return node;
  }

  const status = get('jpc-status');
  const retry = get<HTMLButtonElement>('jp-draw-retry');
  const proceed = get<HTMLButtonElement>('jp-draw-continue');
  const challenge = get('jpc-challenge-pane');
  const boardCanvas = get<HTMLCanvasElement>('jpc-board');
  const aim = get<HTMLInputElement>('jpc-aim');
  const release = get<HTMLButtonElement>('jpc-release');
  const close = get<HTMLButtonElement>('jpc-close');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stepRunner = new FixedStepRunner(DRAW_LAYOUT.stepSeconds, 8);

  let mode: Mode = 'mini';
  let phase: Phase = 'idle';
  let physics: SingleHolePhysics | undefined;
  let rules: JpTypeDraw | undefined;
  let board: ReturnType<typeof createJpcBoard> | undefined;
  let challengeSeed = 0;
  let simulatedSeconds = 0;
  let angle = 0;
  let result: { label: string; target: number; miniGame?: MiniGameBall } | undefined;
  let reveal: { elapsed: number; from: number; to: number } | undefined;

  function updateControls(): void {
    proceed.hidden = phase !== 'ready';
    challenge.hidden = phase !== 'challenge';
    release.hidden = phase !== 'challenge';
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
    rules = undefined;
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
    const { label, target, miniGame } = result;
    disposePhysics();
    cabinet.setWheel(target);
    cabinet.setDisplay(mode === 'mini' ? '小游戏球抽选' : 'JP 类型抽选', label);
    if (miniGame) {
      status.textContent = `抽到${label}，已加入推台投放队列。`;
      phase = 'idle';
      callbacks.onMiniGameBall(miniGame);
    } else {
      status.textContent = `JP 类型已锁定：${label}。`;
      phase = 'ready';
      callbacks.onTypeLocked(label);
    }
    updateControls();
  }

  function capture(crossingX: number): void {
    retry.hidden = true;
    if (mode === 'mini') {
      const miniGame = miniGameBallAtCrossing(crossingX);
      result = { miniGame, label: MINI_GAME_BALLS[miniGame].label, target: miniGame === 'balance' ? 0 : 180 };
    } else {
      const jp = rules?.confirmHole();
      if (!jp) return;
      result = { label: jp.label, target: jp.id === JP_TYPES[0].id ? 0 : 180 };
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

  function beginChallenge(): void {
    const jp = rules?.result;
    if (phase !== 'ready' || !jp) return;
    phase = 'challenge';
    updateControls();
    release.disabled = false;
    aim.disabled = false;
    aim.value = '0';
    status.textContent = '调整位置后放球。挑战球实际落入 JP 槽即命中。';
    try {
      board = createJpcBoard(boardCanvas, challengeSeed, (outcome) => {
        const message = outcome.status === 'timeout'
          ? '挑战球未落槽，本次挑战结束。'
          : outcome.won ? `命中 ${outcome.pocket} 号槽，获得 ${jp.label}！`
            : `落入 ${outcome.pocket} 号槽，本次未命中 JP。`;
        status.textContent = message;
        callbacks.onReport(message, true);
      });
    } catch (error) {
      console.error(error);
      status.textContent = '挑战装置启动失败。';
      release.disabled = true;
      aim.disabled = true;
    }
  }

  retry.addEventListener('click', () => { if (!retry.hidden) start(); });
  proceed.addEventListener('click', beginChallenge);
  aim.addEventListener('input', () => board?.setAim(Number(aim.value)));
  release.addEventListener('click', () => {
    if (!board?.release()) return;
    aim.disabled = true;
    release.disabled = true;
    status.textContent = '挑战球已放下，等待实际落槽。';
  });
  close.addEventListener('click', reset);

  return {
    get idle() { return phase === 'idle'; },
    open(next: Mode): void {
      if (phase !== 'idle') return;
      mode = next;
      if (next === 'jp') {
        const seeds = crypto.getRandomValues(new Uint32Array(2));
        rules = new JpTypeDraw(seeds[0]!);
        challengeSeed = seeds[1]!;
      }
      start();
    },
    tick,
    reset,
  };
}
