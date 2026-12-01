import { MAX_TOWER_LEVELS, type BallTowerReward } from '../config/ballTower';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { passesAtWheelAngle, type ChanceMode } from '../draw/GateChallenge';
import { BLUE_LAYERS, JP_TYPES, RED_TARGETS, redAdvances, jpTypeAtWheelAngle, type JpType, type JpId } from '../draw/JpTypeDraw';
import { MINI_DRAW_OPTIONS, miniDrawIndexAtWheelAngle, type MiniDrawOption } from '../draw/miniGameDraw';
import { DRAW_LAYOUT, DRAW_RAIL, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';
import type { JackpotWheelView } from './JackpotWheelView';

const RETRY_AFTER_SECONDS = 38;
const MAX_RAIL_SECONDS = 4.5;
const DISPLAY_WHEEL_SPEED = 2; // radians per second
const FULL_TURN = 2 * Math.PI;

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
  let gateDraws = 0;
  let lights = 0;
  let round = 1;
  let layers = 3;
  let nextBallIn = 0;
  let lastChallengeSecond = -1;
  let simulatedSeconds = 0;
  let entering = false;
  let nearMouth = false;
  let nextDraw: Mode | undefined;
  let result: { passed?: boolean; mini?: MiniDrawOption; jp?: JpType } | undefined;
  let revealElapsed = 0;
  let wheelStartAngle = 0;

  function updateControls(): void {
    close.hidden = phase !== 'complete' || nextDraw !== undefined;
  }

  function drawTitle(): string {
    return { mini: '小游戏轮盘', gate: `遗迹复燃 · ${lights}/2 · 第${gateDraws + 1}球`, admission: 'JPC 晋级抽选', jp: 'JP 类型抽选' }[mode];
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
    nextBallIn = 0;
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
    retry.hidden = true;
    cabinet.setWheelAngle(0);
    cabinet.setPresentation('drawing', !reducedMotion.matches);
    cabinet.setDial(mode);
    status.textContent = '上轨发球 · 抽选球沿钢轨进入环形轨道。';
    cabinet.setDisplay(drawTitle(), '上轨发球');
    try {
      const seeds = crypto.getRandomValues(new Uint32Array(2));
      physics = new SingleHolePhysics(seeds[0]!);
      wheelStartAngle = seeds[1]! / 0x100000000 * FULL_TURN;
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
      if (mode === 'gate') {
        gateDraws++;
        if (passed) lights++;
        const won = lights >= 2;
        const complete = won || lights + (3 - gateDraws) < 2;
        const label = complete ? (won ? '核心启动 · 金色资格球' : '回收 6 球') : '下一颗火种准备中';
        cabinet.setDisplay(`遗迹复燃 · ${lights}/2 已点亮`, label);
        cabinet.setPresentation('idle');
        status.textContent = `第 ${gateDraws} 球 · ${passed ? '点火' : '冷却'} · ${label}`;
        if (complete) callbacks.onGateResult(won);
        else nextDraw = 'gate';
        holdResult();
        updateControls();
        return;
      }
      const label = passed ? '晋级 · 即将抽 JP 类型' : '获得 12 球';
      cabinet.setDisplay(drawTitle(), label);
      cabinet.setPresentation('idle');
      status.textContent = drawTitle() + ' · ' + label;
      if (passed) {
        nextDraw = 'jp';
        callbacks.onReport('晋级通过，等待类型抽选。', false);
      } else {
        callbacks.onPrize(12);
        callbacks.onReport('晋级未通过，获得 12 球。', true);
      }
      holdResult();
    } else if (jp) {
      callbacks.onTypeLocked(jp.label);
      round = 1;
      layers = 3;
      beginChallenge(jp);
    }
    updateControls();
  }

  function capture(angle: number): void {
    retry.hidden = true;
    if (mode === 'mini') {
      const index = miniDrawIndexAtWheelAngle(angle);
      result = { mini: MINI_DRAW_OPTIONS[index]! };
    } else if (mode === 'gate' || mode === 'admission') {
      result = { passed: passesAtWheelAngle(mode, angle) };
    } else {
      const jp = jpTypeAtWheelAngle(angle);
      result = { jp };
    }
    cabinet.setWheelAngle(angle);
    phase = 'revealing';
    status.textContent = '轮盘已停止 · 看球沿双钢轨落下。';
    cabinet.setDisplay(drawTitle(), '双轨接球');
  }

  function spinningAngle(): number {
    return (wheelStartAngle + DISPLAY_WHEEL_SPEED * simulatedSeconds) % FULL_TURN;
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
        if (draw.step()) capture(spinningAngle());
      } else if (phase === 'revealing') {
        revealElapsed += dt;
        draw.step();
      }
    });
    cabinet.updateBall(physics);
    if (phase === 'rolling' && !reducedMotion.matches) cabinet.setWheelAngle(spinningAngle());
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
      if (draw.ballPosition.z >= DRAW_RAIL.endZ || revealElapsed >= MAX_RAIL_SECONDS) finishReveal();
    }
  }

  function challengeGoal(jp: JpType): string {
    return jp.id === 'ember' ? `第${round}/3段 · ${RED_TARGETS[round - 1]}` : `${layers}层 · 入加层孔续投`;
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
      board = new JackpotWheelPhysics(crypto.getRandomValues(new Uint32Array(1))[0]!, jp.id);
      boards[jp.id].update(board);
      cabinet.setPresentation('drawing', !reducedMotion.matches);
      cabinet.setDisplay(jp.label, challengeGoal(jp));
      boards[jp.id].setLayers(layers);
      cabinet.setChallengeProgress(jp.id, jp.id === 'star' ? layers : round - 1);
      status.textContent = `${jp.machine} · ${challengeGoal(jp)}。`;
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
    if (!activeJp) return;
    if (nextBallIn > 0) {
      nextBallIn = Math.max(0, nextBallIn - Math.min(seconds, 0.1));
      if (nextBallIn === 0) beginChallenge(activeJp);
      return;
    }
    if (!board) return;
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
    cabinet.setDisplay(jp.label, challengeGoal(jp));
    if (physics.braking && elapsed <= Math.ceil(physics.brakeStart)) status.textContent = challengeGoal(jp) + " · " + detail;
    if (physics.seconds >= physics.brakeEnd + 18) {
      retry.hidden = false;
      status.textContent = '球尚未入孔。可以继续等待，或复位这一轮。';
    }
  }

  function settleChallenge(jp: JpType, slot: number): void {
    board?.dispose();
    board = undefined;
    retry.hidden = true;
    let message: string;
    if (jp.id === 'ember') {
      const pass = redAdvances(round, slot);
      cabinet.setChallengeProgress(jp.id, pass ? round : round - 1);
      if (pass && round < 3) {
        round++;
        message = `${slot + 1} 号通过 · ${challengeGoal(jp)}`;
        nextBallIn = 2;
      } else {
        const payout = pass ? 1200 : round * 100;
        message = `${slot + 1} 号 · ${pass ? '余烬 JP' : '阶段奖'} · 上轨发放 ${payout} 球`;
        callbacks.onPrize(payout);
      }
    } else {
      const gain = BLUE_LAYERS[slot]!;
      layers = Math.min(MAX_TOWER_LEVELS, layers + gain);
      boards.star.setLayers(layers);
      cabinet.setChallengeProgress(jp.id, layers);
      if (gain && layers < MAX_TOWER_LEVELS) {
        nextBallIn = 2;
        message = `增加 ${gain} 层 · 当前 ${layers} 层 · 继续投球`;
      } else {
        const payout = layers * 125;
        message = `${layers} 层圆柱塔 · 价值 ${payout} 球 · 准备升塔`;
        callbacks.onJackpotTower({ kind: 'jackpot', shape: 'cylinder', levels: layers, payout });
      }
    }
    status.textContent = message;
    cabinet.setDisplay(jp.label, message);
    if (!nextBallIn) {
      holdResult();
      cabinet.setPresentation('prize', !reducedMotion.matches);
      callbacks.onReport(message, true);
    }
    updateControls();
  }

  retry.addEventListener('click', () => {
    if (retry.hidden) return;
    if (mode === 'jp' && activeJp) beginChallenge(activeJp);
    else start();
  });
  close.addEventListener('click', reset);

  return {
    previewChallenge(id: JpId): void {
      if (phase !== 'idle') return;
      reset();
      mode = 'jp';
      round = 1;
      layers = 3;
      beginChallenge(JP_TYPES.find(jp => jp.id === id)!);
    },
    get idle() { return phase === 'idle'; },
    get pendingType() { return nextDraw === 'jp'; },
    open(next: Mode): void {
      if (phase !== 'idle') return;
      if (activeJp) boards[activeJp.id].update();
      activeJp = undefined;
      gateDraws = 0;
      lights = 0;
      mode = next;
      start();
    },
    tick,
    reset,
  };
}
