import { FixedStepRunner } from '../core/FixedStepRunner';
import { JP_TYPES, JpTypeDraw, type JpType } from '../draw/JpTypeDraw';
import { DRAW_LAYOUT, SingleHolePhysics } from '../draw/SingleHolePhysics';
import { SingleHoleView } from '../draw/SingleHoleView';
import { createJpcBoard } from './JpcBoard';

const RETRY_AFTER_SECONDS = 18;
const REVEAL_MILLISECONDS = 780;
const WHEEL_DEGREES_PER_SECOND = 300;

interface Callbacks {
  onOpenChanged: (open: boolean) => void;
  onTypeLocked: (label: string) => void;
  onReport: (message: string, settled: boolean) => void;
}

type Phase = 'closed' | 'rolling' | 'revealing' | 'ready' | 'challenge' | 'error';

export function createJpcFlow(dialog: HTMLDialogElement, callbacks: Callbacks) {
  function get<T extends HTMLElement>(id: string): T {
    const node = dialog.querySelector<T>(`#${id}`);
    if (!node) throw new Error(`Missing JPC control: ${id}`);
    return node;
  }

  const title = get('jpc-title');
  const type = get('jpc-type');
  const status = get('jpc-status');
  const drawPane = get('jp-draw-pane');
  const drawCanvas = get<HTMLCanvasElement>('jp-draw-device');
  const wheel = get('jp-wheel');
  const retryButton = get<HTMLButtonElement>('jp-draw-retry');
  const continueButton = get<HTMLButtonElement>('jp-draw-continue');
  const challengePane = get('jpc-challenge-pane');
  const boardCanvas = get<HTMLCanvasElement>('jpc-board');
  const aim = get<HTMLInputElement>('jpc-aim');
  const release = get<HTMLButtonElement>('jpc-release');
  const close = get<HTMLButtonElement>('jpc-close');
  for (const option of JP_TYPES) get(`jp-wheel-${option.id}`).textContent = option.label;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const stepRunner = new FixedStepRunner(DRAW_LAYOUT.stepSeconds, 8);
  let phase: Phase = 'closed';
  let rules: JpTypeDraw | undefined;
  let physics: SingleHolePhysics | undefined;
  let view: SingleHoleView | undefined;
  let board: ReturnType<typeof createJpcBoard> | undefined;
  let challengeSeed = 0;
  let challengeFinished = false;
  let frame: number | undefined;
  let lastFrame: number | undefined;
  let simulatedSeconds = 0;
  let angle = 0;
  let reveal: { from: number; to: number; startedAt: number } | undefined;

  function placeWheel(degrees: number): void {
    angle = degrees;
    wheel.style.transform = `rotate(${degrees}deg)`;
  }

  function finishReveal(result: JpType): void {
    phase = 'ready';
    dialog.dataset.drawState = 'locked';
    type.textContent = result.label;
    status.textContent = `JP 类型已锁定：${result.label}。`;
    continueButton.hidden = false;
    close.textContent = '返回推台';
  }

  function lockType(time: number): void {
    const result = rules?.confirmHole();
    if (!result) return;
    retryButton.hidden = true;
    callbacks.onTypeLocked(result.label);

    const target = result.id === 'ember' ? 0 : 180;
    if (reducedMotion.matches) {
      placeWheel(target);
      finishReveal(result);
      return;
    }
    const distance = (target - angle % 360 + 360) % 360;
    reveal = { from: angle, to: angle + distance + (distance < 180 ? 360 : 0), startedAt: time };
    phase = 'revealing';
    status.textContent = '抽选球已穿过孔口，轮盘正在停下。';
  }

  function animate(time: number): void {
    frame = undefined;
    const seconds = lastFrame === undefined ? 0 : Math.max((time - lastFrame) / 1000, 0);
    lastFrame = time;

    if ((phase === 'rolling' || phase === 'revealing') && physics && view) {
      if (phase === 'rolling' && !reducedMotion.matches) {
        placeWheel(angle + Math.min(seconds, 0.1) * WHEEL_DEGREES_PER_SECOND);
      }
      const drawPhysics = physics;
      stepRunner.advance(seconds, (step) => {
        if (phase === 'rolling') {
          simulatedSeconds += step;
          if (drawPhysics.step()) lockType(time);
        } else if (phase === 'revealing') {
          // Once locked, let the ball visibly settle in the chute while the display settles.
          drawPhysics.step();
        }
      });
      view.render(drawPhysics);
      if (phase === 'rolling' && retryButton.hidden && simulatedSeconds >= RETRY_AFTER_SECONDS) {
        retryButton.hidden = false;
        status.textContent = '球尚未穿孔。可以继续等待，或复位抽选球。';
      }
    }

    if (phase === 'revealing' && reveal && rules?.result) {
      const progress = Math.min((time - reveal.startedAt) / REVEAL_MILLISECONDS, 1);
      placeWheel(reveal.from + (reveal.to - reveal.from) * (1 - (1 - progress) ** 3));
      if (progress === 1) finishReveal(rules.result);
    }

    if (phase === 'rolling' || phase === 'revealing') frame = requestAnimationFrame(animate);
  }

  function stopDrawing(): void {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    lastFrame = undefined;
    stepRunner.reset();
  }

  function disposeDraw(): void {
    stopDrawing();
    physics?.dispose();
    physics = undefined;
    view?.dispose();
    view = undefined;
  }

  function startDraw(): void {
    stopDrawing();
    physics?.dispose();
    physics = undefined;
    simulatedSeconds = 0;
    reveal = undefined;
    dialog.dataset.drawState = 'waiting';
    placeWheel(0);
    retryButton.hidden = true;
    continueButton.hidden = true;
    close.textContent = '结束抽选';
    type.textContent = '';
    status.textContent = '抽选球在轨道上，等待穿过唯一孔口。';

    try {
      view ??= new SingleHoleView(drawCanvas);
      // The apparatus and the electronic outcome use independent random inputs.
      physics = new SingleHolePhysics(crypto.getRandomValues(new Uint32Array(1))[0]!);
      view.render(physics);
      phase = 'rolling';
      frame = requestAnimationFrame(animate);
    } catch (error) {
      console.error(error);
      disposeDraw();
      phase = 'error';
      status.textContent = '单孔装置启动失败。可以复位重试。';
      retryButton.hidden = false;
    }
  }

  function beginChallenge(): void {
    const result = rules?.result;
    if (phase !== 'ready' || !result) return;
    disposeDraw();
    phase = 'challenge';
    dialog.dataset.mode = 'challenge';
    title.textContent = 'JPC 落球挑战';
    drawPane.hidden = true;
    challengePane.hidden = false;
    continueButton.hidden = true;
    release.hidden = false;
    release.disabled = false;
    aim.disabled = false;
    aim.value = '0';
    status.textContent = '调整放球位置。挑战球实际落入 JP 槽即命中。';
    close.textContent = '放弃挑战';

    try {
      board = createJpcBoard(boardCanvas, challengeSeed, (outcome) => {
        const message = outcome.status === 'timeout'
          ? '挑战球未落槽，本次挑战结束。'
          : outcome.won ? `命中 ${outcome.pocket} 号槽，获得 ${result.label}！`
          : `落入 ${outcome.pocket} 号槽，本次未命中 JP。`;
        status.textContent = message;
        close.textContent = '返回推台';
        challengeFinished = true;
        callbacks.onReport(message, true);
      });
      aim.focus();
    } catch (error) {
      console.error(error);
      release.disabled = true;
      aim.disabled = true;
      status.textContent = '挑战装置启动失败，请返回推台。';
      close.textContent = '返回推台';
    }
  }

  retryButton.addEventListener('click', () => {
    if ((phase === 'rolling' || phase === 'error') && !retryButton.hidden) startDraw();
  });
  continueButton.addEventListener('click', beginChallenge);
  aim.addEventListener('input', () => board?.setAim(Number(aim.value)));
  release.addEventListener('click', () => {
    if (!board?.release()) return;
    aim.disabled = true;
    release.disabled = true;
    status.textContent = '挑战球已放下，等待实际落槽。';
  });
  close.addEventListener('click', () => dialog.close());

  function dispose(): void {
    disposeDraw();
    board?.dispose();
    board = undefined;
    rules = undefined;
    phase = 'closed';
  }

  document.addEventListener('visibilitychange', () => {
    if (phase !== 'rolling' && phase !== 'revealing') return;
    if (document.hidden) stopDrawing();
    else if (frame === undefined) frame = requestAnimationFrame(animate);
  });

  dialog.addEventListener('close', () => {
    if (!challengeFinished) {
      const message = rules?.result ? '已结束本次 JPC。' : '单孔抽选已结束，JP 类型未锁定。';
      callbacks.onReport(message, false);
    }
    dispose();
    callbacks.onOpenChanged(false);
  });

  return {
    open(): void {
      if (dialog.open || phase !== 'closed') return;
      const seeds = crypto.getRandomValues(new Uint32Array(2));
      rules = new JpTypeDraw(seeds[0]!);
      challengeSeed = seeds[1]!;
      challengeFinished = false;
      title.textContent = 'JP 类型抽选';
      drawPane.hidden = false;
      challengePane.hidden = true;
      release.hidden = true;
      dialog.dataset.mode = 'draw';
      dialog.showModal();
      callbacks.onOpenChanged(true);
      startDraw();
    },
    dispose,
  };
}
