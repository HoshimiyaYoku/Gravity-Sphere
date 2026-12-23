import {balancePose} from '../draw/Balance';
import type { Shot } from '../art/CameraDirector';
import type { JackpotEntry, JackpotId } from '../config/jackpot';
import { Forge, FORGE, forgeAward } from './Forge';
import type { PrizeBand } from '../draw/SessionRhythm';
import { STAR_BALLS_PER_LEVEL, STAR_TOWER_RELEASE_BALLS, type BallTowerReward } from '../config/ballTower';
import { FixedStepRunner } from '../core/FixedStepRunner';
import { beginTide, TIDE, TideMaze, tideLanding, type TideRound } from '../draw/TideMaze';
import { beginWaterfall, FALLS, Waterfall, waterfallScore, type WaterfallState } from '../draw/Waterfall';
import { StarTowerDraw, STAR_POCKET_INCREMENT, FORGE_DESTINATION, EMBER_STAGE_AWARDS, JP_TYPES, RED_TARGETS, redAdvances, jpTypeAtWheelAngle, type Destination, type JpType, type JpId } from '../draw/JpTypeDraw';
import { BALANCE_DRAW_OPTIONS, PURPLE_DIALS, PURPLE_NAMES, purpleFaces, miniDrawIndexAtWheelAngle, type Mechanism, type MiniDrawOption } from '../draw/miniGameDraw';
import { DRAW_LAYOUT, DRAW_FEED_RAIL, DRAW_RAIL, isNearDrawMouth, SingleHolePhysics } from '../draw/SingleHolePhysics';
import type { SingleHoleView } from '../draw/SingleHoleView';
import type { Dial } from '../draw/ObservatoryScreen';
import { beginTrip, EXPEDITIONS, expeditionAngle, expeditionSample, type Expedition, type Trip } from '../draw/Expedition';
import { EmberChase } from './EmberChase';
import { EmberDrop } from './EmberDrop';
import type { EmberView } from './EmberView';
import { JACKPOT_WHEEL, JackpotWheelPhysics } from './JackpotWheelPhysics';
import type { JackpotWheelView } from './JackpotWheelView';

const RETRY_AFTER_SECONDS = 65;
const MAX_RAIL_SECONDS = 4.5;
export const BOWL_WAIT_SECONDS = 7; // One full revolution plus the move into the monitor view.
const DISPLAY_WHEEL_SPEED = 1; // radians per second
const FULL_TURN = 2 * Math.PI;

interface Callbacks {
  initialIgnition?: number;
  bowlWaitSeconds?: () => number;
  purpleDraws?: () => number;
  consumeEmberAssist?: () => boolean;
  lockJackpot: (id: JackpotId) => JackpotEntry;
  onCue?: (cue: 'launch' | 'rim' | 'lock' | 'pocket' | 'spark' | 'bounce') => void;
  onIgnition: (amount: number, completed: boolean) => void;
  onTypeLocked: (label: string) => void;
  onForgeCenter?: () => void;
  onMoment?: (id: Destination['id'] | Mechanism['game'], title: string, detail: string) => void;
  onChallenge?: (id: Destination['id']) => void;
  onMiniResult: (result: MiniDrawOption, fromPurple: boolean) => void;
  onMechanism?: (entry: Mechanism) => void;
  onExpedition: (game: Expedition, amount: number, multiplier: Trip['multiplier']) => void;
  onTrialPrize: (title: string, amount: number) => void;
  onPrize: (payout: number, jackpot: boolean) => void;
  onJackpotTower: (reward: BallTowerReward) => void;
  onReport: (message: string, settled: boolean) => void;
}

type Mode = Dial | Trip;
type Phase = 'idle' | 'ready' | 'rolling' | 'revealing' | 'between' | 'challenge' | 'forge' | 'maze' | 'waterfall' | 'complete' | 'error';

export function createJpcFlow(panel: HTMLElement, cabinet: SingleHoleView, boards: { ember: EmberView; star: JackpotWheelView }, callbacks: Callbacks) {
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
  const forgeRunner = new FixedStepRunner(FORGE.step, 8);
  let forge: Forge | undefined;
  let forgeRetry: readonly number[] | undefined;
  let lastBounce = 0;
  const tideRunner = new FixedStepRunner(TIDE.step, 8);
  let maze: TideMaze | undefined;
  let tideRound: TideRound | undefined;
  const fallsRunner = new FixedStepRunner(FALLS.step, 8);
  let falls: Waterfall | undefined;
  let fallsRetry: WaterfallState | undefined;

  let mode: Mode = 'mini';
  let fromPurple = false;
  let miniBand: PrizeBand = 'base';
  let phase: Phase = 'idle';
  let physics: SingleHolePhysics | undefined;
  let board: JackpotWheelPhysics | EmberDrop | undefined;
  let chase:EmberChase|undefined;
  let scout:number|undefined;
  let lastHit = 0;
  let activeJp: JpType | undefined;
  let entry: JackpotEntry;
  let lights = callbacks.initialIgnition ?? 0;
  let round = 1;
  let firstStageRetried = false;
  let star = new StarTowerDraw();
  let nextBallIn = 0;
  let lastChallengeSecond = -1;
  let simulatedSeconds = 0;
  let windowSeconds = BOWL_WAIT_SECONDS;
  let waitSeconds = 0;
  let entering = false;
  let nearMouth = false;
  let purpleCount = 1;
  let faces=[0];
  let companionStarts: number[] = [];
  let result: { mini?: MiniDrawOption[]; mechanism?: Mechanism; jp?: Destination; trip?: ReturnType<typeof expeditionSample> } | undefined;
  let revealElapsed = 0;
  let startPhase = 0;
  let beamPhase=0;

  function updateControls(): void {
    close.hidden = phase !== 'complete' || cabinet.screen.drawHeld;
  }

  function drawTitle(): string {
    if (typeof mode === 'object') return EXPEDITIONS[mode.game] + (mode.multiplier === 2 ? ' ×2' : '');
    return { mini: purpleCount > 1 ? `星仪共振 · ${purpleCount} 连抽` : PURPLE_NAMES[faces[0]!]!, balance: '配重天秤', jp: '遗迹航向' }[mode];
  }

  function announceRoll(action: string) {
    const progress = typeof mode === 'object' ? `第 ${mode.round} 轮 · 已攒 ${mode.bank * mode.multiplier} 球 · ` : '';
    status.textContent = `${drawTitle()} · ${progress}${action}`;
    cabinet.setDisplay(drawTitle(), action);
  }

  function disposePhysics(): void {
    physics?.dispose();
    physics = undefined;
    cabinet.updateBall();
    stepRunner.reset();
  }

  function clearForge() {
    if (forge) {
      cabinet.screen.updateForge();
      forge.dispose();
      forge = undefined;
    }
    forgeRetry = undefined;
  }

  function reset(): void {
    chase=undefined;
    clearForge();
    falls?.dispose();
    falls = undefined;
    fallsRetry = undefined;
    maze?.dispose();
    maze = undefined;
    tideRound = undefined;
    disposePhysics();
    board?.dispose();
    board = undefined;
    if (activeJp) boards[activeJp.id].update();
    activeJp = undefined;
    mode = 'mini';
    result = undefined;
    nextBallIn = 0;
    boardRunner.reset();
    phase = 'idle';
    retry.hidden = true;
    status.textContent = '';
    cabinet.setDisplay('星图轮盘', '等待转盘球从正面落下');
    cabinet.setDial('idle');
    cabinet.setWheelAngle(0);
    updateControls();
  }

  function start(): void {
    disposePhysics();
    simulatedSeconds = 0;
    waitSeconds = 0;
    windowSeconds = callbacks.bowlWaitSeconds?.() ?? BOWL_WAIT_SECONDS;
    entering = true;
    nearMouth = false;
    result = undefined;
    revealElapsed = 0;
    retry.hidden = true;
    cabinet.setDial(mode, miniBand, faces);
    announceRoll('等待发球');
    try {
      const seeds = crypto.getRandomValues(new Uint32Array(mode === 'mini' ? 1 + purpleCount : 2));
      companionStarts = Array.from(seeds.slice(2), seed => seed / 0x100000000 * FULL_TURN);
      const profile = mode === 'mini' ? 'rapid' : typeof mode === 'object' ? 'expedition' : 'classic';
      physics = new SingleHolePhysics(seeds[0]!, profile);
      // Show the actual ball on its rail. Do not step the world until release.
      cabinet.updateBall(physics);
      startPhase = seeds[1]! / 0x100000000 * FULL_TURN;
      phase = 'ready';
      cabinet.setWheelAngle(spinningAngle(), false, companionStarts);
    } catch (error) {
      console.error(error);
      phase = 'error';
      status.textContent = '单孔装置启动失败，可以重试。';
      cabinet.setDisplay(drawTitle(), status.textContent, true);
      retry.hidden = false;
    }
    updateControls();
  }

  function releaseBall(): boolean {
    if (phase !== 'ready' || !physics || cabinet.screen.drawHeld) return false;
    phase = 'rolling';
    announceRoll('上轨发球');
    callbacks.onCue?.('launch');
    return true;
  }

  function finishReveal(): void {
    if (!result) return;
    const { mini, jp, trip, mechanism } = result;
    disposePhysics();
    if (trip && typeof mode === 'object') {
      if (trip.next) {
        mode = trip.next;
        phase = 'between';
        nextBallIn = 1.65;
      } else {
        status.textContent = `${drawTitle()} · WIN ${trip.total} 球 · 上轨发放`;
        cabinet.setDisplay(drawTitle(), `WIN ${trip.total} 球`);
        holdResult();
        callbacks.onExpedition(mode.game, trip.total, mode.multiplier);
      }
    } else if (mechanism) {
      // Keep ownership of this draw until the physical game pays out.
      phase = 'between';
      nextBallIn = 1.85;
      status.textContent = '配重就位 · ' + mechanism.label + ' 即将启动';
      cabinet.setDisplay(drawTitle(), mechanism.label + ' · 机关开启');
      callbacks.onMechanism?.(mechanism);
    } else if (mini) {
      const prizes = mini.map(prize => prize.label).join(' · ');
      cabinet.setDisplay(drawTitle(), prizes);
      status.textContent = `${drawTitle()} · ${prizes}`;
      holdResult();
      for (const prize of mini) {
        callbacks.onMiniResult(prize, fromPurple);
        if (prize.kind === 'ignite') {
          lights += prize.amount;
          const completed = lights >= 3;
          if (completed) lights -= 3;
          callbacks.onIgnition(prize.amount, completed);
        }
      }
    } else if (jp) {
      callbacks.onTypeLocked(jp.label);
      beginChallenge(jp);
    }
    updateControls();
  }

  function capture(angle: number): void {
    retry.hidden = true;
    const extra = companionAngles();
    if (typeof mode === 'object') {
      result = { trip: expeditionSample(mode, angle) };
    } else if (mode === 'mini') {
      result = { mini: [...extra, angle].map((a,i) => PURPLE_DIALS[miniBand][faces[i]!]![miniDrawIndexAtWheelAngle(a)]!) };
    } else if (mode === 'balance') {
      beamPhase=angle;
      const sector = BALANCE_DRAW_OPTIONS[balancePose(angle).index]!;
      result = sector.kind === 'mechanism' ? { mechanism: sector } : { mini: [sector] };
    } else {
      const jp = jpTypeAtWheelAngle(angle);
      result = { jp };
    }
    cabinet.setWheelAngle(angle, true, extra);
    callbacks.onCue?.('lock');
    phase = 'revealing';
    if (result.trip && typeof mode === 'object') {
      const { value, total, next } = result.trip;
      const gain = mode.multiplier === 2 ? `${value} × 2 = ${value * 2}` : `+${value}`;
      const outcome = `${gain} 球 · ${next ? '进入第 ' + next.round + ' 轮' : '合计 ' + total + ' 球'}`;
      status.textContent = `${drawTitle()} · ${outcome}`;
      cabinet.setDisplay(drawTitle(), outcome);
    } else {
      status.textContent = mode==='balance'?'天秤锁定 · '+BALANCE_DRAW_OPTIONS[balancePose(angle).index]!.label:'轮盘已停止 · 看球沿双钢轨落下。';
      cabinet.setDisplay(drawTitle(), '双轨接球');
    }
  }

  function companionAngles() {
    return companionStarts.map(start => (start + (waitSeconds + simulatedSeconds) * DISPLAY_WHEEL_SPEED) % FULL_TURN);
  }

  function spinningAngle(): number {
    const clock = (startPhase + DISPLAY_WHEEL_SPEED * (waitSeconds + simulatedSeconds)) % FULL_TURN;
    return typeof mode === 'object' ? expeditionAngle(mode.game, clock) : clock;
  }

  function holdResult(): void {
    phase = 'complete';
    revealElapsed = 0;
  }

  function startMechanism(game: Mechanism['game']) {
    const roll = crypto.getRandomValues(new Uint32Array(1))[0]! / 0x100000000;
    if (game === 'waterfall') launchWaterfall(beginWaterfall(roll));
    else launchTide(beginTide(roll));
  }

  function launchTide(state: TideRound) {
    maze?.dispose();
    maze = undefined;
    tideRound = state;
    tideRunner.reset();
    retry.hidden = true;
    revealElapsed = 0;
    phase = 'maze';
    try {
      maze = new TideMaze(crypto.getRandomValues(new Uint32Array(1))[0]!);
      cabinet.screen.updateTide(state, maze);
      callbacks.onMoment?.('maze', TIDE.name + (state.multiplier === 2 ? ' ×2' : ''),
        state.round === 1 ? '金槽开启水门' : '第 ' + state.round + ' 轮 · 已攒 ' + state.bank * state.multiplier);
      callbacks.onCue?.('launch');
      status.textContent = TIDE.name + (state.multiplier === 2 ? ' ×2' : '') +
        ' · 第 ' + state.round + ' 轮 · 已攒 ' + state.bank * state.multiplier + ' 球 · ' +
        (state.round < 3 ? '落入中央金槽续轮' : '最后一轮');
    } catch (error) {
      console.error(error);
      phase = 'error';
      status.textContent = '潮汐迷宫未能启动，可以复位本轮。';
      cabinet.setDisplay(TIDE.name, status.textContent, true);
      retry.hidden = false;
    }
  }

  function tickTide(seconds: number) {
    if (!maze || !tideRound) return;
    const live = maze;
    if (live.slot === undefined) {
      const previousY = live.position.y;
      tideRunner.advance(seconds, () => live.step());
      cabinet.screen.updateTide(tideRound, live);
      if (live.slot === undefined) {
        if ([4.55, 2.95, 1.45].some(y => previousY > y && live.position.y <= y)) callbacks.onCue?.('rim');
        if (live.seconds >= 45 && retry.hidden) {
          retry.hidden = false;
          status.textContent = '仍未落槽，可复位本轮。保留已攒球数和倍率。';
        }
        return;
      }
      retry.hidden = true;
      callbacks.onCue?.('pocket');
      const hit = tideLanding(tideRound, live.slot);
      callbacks.onMoment?.('maze', hit.next ? '水门开启' : '潮汐归流',
        '+' + hit.value * tideRound.multiplier + ' 球 · ' + (hit.next ? '继续' : '合计 ' + hit.total));
      status.textContent = TIDE.name + ' · ' + (live.slot + 1) + ' 号槽 +' + hit.value * tideRound.multiplier +
        ' 球' + (hit.next ? ' · 水门开启，继续下一轮' : ' · 合计 ' + hit.total + ' 球');
      return;
    }
    revealElapsed += Math.min(seconds, 0.1);
    if (revealElapsed < 1.65) return;
    const { total, next } = tideLanding(tideRound, live.slot);
    if (next) return launchTide(next);
    const multiplier = tideRound.multiplier;
    live.dispose();
    maze = undefined;
    tideRound = undefined;
    finishTrial(TIDE.name, total, multiplier);
  }

  function finishTrial(name: string, total: number, bonus: 1 | 2) {
    const phaseBeforeResult = phase;
    const title = name + (bonus === 2 ? ' ×2' : '');
    holdResult();
    const receipt = 'WIN ' + total + ' 球 · ' + (title === FORGE.name ? '炉心铸星' : '上轨发放');
    status.textContent = title + ' · ' + receipt;
    cabinet.setDisplay(title, receipt);
    cabinet.screen.showTrialResult(title, total, phaseBeforeResult === 'forge');
    callbacks.onTrialPrize(title, total);
    updateControls();
  }

  function launchWaterfall(state: WaterfallState) {
    falls?.dispose();
    falls = undefined;
    fallsRetry = state;
    fallsRunner.reset();
    retry.hidden = true;
    revealElapsed = 0;
    try {
      falls = new Waterfall(crypto.getRandomValues(new Uint32Array(1))[0]!, state);
      phase = 'waterfall';
      cabinet.screen.updateWaterfall(falls);
      callbacks.onMoment?.('waterfall', FALLS.name + (state.bonus === 2 ? ' ×2' : ''),
        falls.gold ? '金球重投' : state.blueSlots.length ? '续集蓝球' : '五颗蓝球集泉');
      announceWaterfall(falls);
    } catch (error) {
      console.error(error);
      phase = 'error';
      status.textContent = '引水轮未能启动，可复位剩余的抽选球。';
      cabinet.setDisplay(FALLS.name, status.textContent, true);
      retry.hidden = false;
    }
  }

  function announceWaterfall(live: Waterfall) {
    const { base, factor, total } = waterfallScore(live.state);
    const title = FALLS.name + (live.state.bonus === 2 ? ' ×2' : '');
    const progress = live.gold ? '金球定倍率' : '蓝球 ' + live.state.blueSlots.length + '/' + FALLS.sources.length;
    status.textContent = title + ' · ' + (total === undefined ? progress + ' · 基础 ' + base + ' 球'
      : '基础 ' + base + ' 球 · 金球 ×' + factor + ' · 合计 ' + total + ' 球');
  }

  function tickWaterfall(seconds: number) {
    if (!falls) return;
    const live = falls;
    if (live.finished) {
      revealElapsed += Math.min(seconds, 0.1);
      if (revealElapsed < 1.95) return;
      const { total } = waterfallScore(live.state);
      live.dispose();
      falls = undefined;
      fallsRetry = undefined;
      finishTrial(FALLS.name, total!, live.state.bonus);
      return;
    }
    const { state, gold, released } = live;
    fallsRunner.advance(seconds, () => live.step());
    cabinet.screen.updateWaterfall(live);
    if (live.released > released) callbacks.onCue?.('launch');
    if (live.gold !== gold) {
      callbacks.onCue?.('rim');
      callbacks.onMoment?.('waterfall', '金球定倍率', '基础 ' + waterfallScore(live.state).base + ' 球');
    }
    if (live.finished) {
      const { base, factor } = waterfallScore(live.state);
      callbacks.onMoment?.('waterfall', '星泉汇流', base + ' × ' + factor + (live.state.bonus === 2 ? ' × 2' : ''));
    }
    if (live.state !== state) callbacks.onCue?.(live.finished ? 'pocket' : 'spark');
    if (live.state !== state || live.gold !== gold) announceWaterfall(live);
    retry.hidden = live.finished || live.seconds < FALLS.retryAfter;
    if (!retry.hidden) status.textContent = '仍有球未落槽。复位只重发未落槽的球，已收集的球数和开局倍率保留。';
  }

  function launchForge(occupied: readonly number[] = []) {
    clearForge();
    forgeRetry = occupied;
    forgeRunner.reset();
    lastBounce = 0;
    revealElapsed = 0;
    retry.hidden = true;
    try {
      forge = new Forge(crypto.getRandomValues(new Uint32Array(1))[0]!, occupied, entry.amount,scout);
      phase = 'forge';
      cabinet.screen.updateForge(forge);
      status.textContent = forge.scouting?'星炉 · 首球抽 3～6 颗流星。5 球双发，中央 6 球三发。':FORGE.name + ' · ' + (forge.score.shots - occupied.length) + ' 球待投 · 中央 +' + forge.central + ' · 绿槽追加一球';
    } catch (error) {
      console.error(error);
      phase = 'error';
      status.textContent = '星炉未能启动。复位保留已入槽的球。';
      retry.hidden = false;
    }
  }

  function tickForge(seconds: number) {
    const live = forge!;
    if (live.finished) {
      revealElapsed += Math.min(seconds, 0.1);
      if (revealElapsed < 2) return;
      const { total, jackpot } = live.score;
      if (jackpot) entry.claim();
      clearForge();
      finishTrial(jackpot ? FORGE.name : '星炉补给', total, 1);
      return;
    }
    const before = live.landings.length, released = live.released, bounces = live.bounces;
    forgeRunner.advance(seconds, () => live.step());
    cabinet.screen.updateForge(live);
    if(live.scout!==scout) {
      scout=live.scout;
      callbacks.onCue?.('pocket');
      const event=live.burst===3?'三星齐落': live.burst===2?'双星齐落':'依次坠落';
      callbacks.onMoment?.('forge','召来 '+live.budget+' 颗流星',event);
      status.textContent='星炉 · 抽中 '+live.budget+' 球 · '+event+' · 中央 JP，绿槽 +1';
    }
    if (live.released > released) callbacks.onCue?.('launch');
    if (live.landings.length > before) {
      for (const slot of live.landings.slice(before)) {
        if (slot === 0) callbacks.onForgeCenter?.();
        callbacks.onCue?.(slot === 0 ? 'pocket' : 'spark');
        const reward = forgeAward(slot, live.central);
        if (slot === 0) callbacks.onMoment?.('forge', '炉心点亮', 'JP +' + reward);
        else if (!reward) callbacks.onMoment?.('forge', '星火回流', '追加一球');
        callbacks.onReport('星炉 ' + (slot ? slot + ' 号槽' : '中央 JP') +
          (reward ? ' +' + reward + ' 球' : ' · 追加一球'), false);
      }
    } else if (live.bounces > bounces && live.seconds - lastBounce > 0.24) {
      lastBounce = live.seconds;
      callbacks.onCue?.('bounce');
    }
    if (!live.scouting && (live.landings.length > before || live.released > released)) {
      const { shots, total } = live.score;
      status.textContent = FORGE.name + ' · 入槽 ' + live.landings.length + '/' + shots +
        ' · ' + (live.finished ? '全部落定' : '待投 ' + (shots - live.released) + ' · 盘中 ' + live.airborne) +
        ' · 累计 ' + total + ' 球';
    }
    retry.hidden = !live.stalled;
    if (live.stalled) status.textContent = '星炉等待落槽。复位只重发未入槽的球，已占槽与追加球保留。';
  }

  function tick(seconds: number): void {
    if (cabinet.screen.drawHeld) return;
    if (phase === 'forge') return tickForge(seconds);
    if (phase === 'waterfall') return tickWaterfall(seconds);
    if (phase === 'maze') return tickTide(seconds);
    if (phase === 'between') {
      nextBallIn = Math.max(0, nextBallIn - Math.min(seconds, 0.1));
      if (!nextBallIn) {
        if (result?.mechanism) startMechanism(result.mechanism.game);
        else start();
      }
      return;
    }
    if (phase === 'complete') {
      revealElapsed += Math.min(seconds, 0.1);
      if (revealElapsed >= 1.25) {
        phase = 'idle';
        updateControls();
      }
      return;
    }
    if (phase === 'challenge') {
      tickChallenge(seconds);
      return;
    }
    if (phase === 'ready') {
      const previous = waitSeconds;
      const remaining = windowSeconds - previous;
      const due = seconds + 1e-9 >= remaining;
      waitSeconds = due ? windowSeconds : previous + seconds;
      // Reduced motion shows discrete positions, never changing the actual dial clock.
      if (due || !reducedMotion.matches || Math.floor(waitSeconds*2) !== Math.floor(previous*2)) {
        cabinet.setWheelAngle(spinningAngle(), false, companionAngles());
      }
      if (due && releaseBall() && seconds-remaining > 1e-9) tick(seconds-remaining);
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
    if (phase === 'rolling' && !reducedMotion.matches) cabinet.setWheelAngle(spinningAngle(), false, companionAngles());
    if (phase === 'rolling' && entering && draw.ballPosition.y < DRAW_FEED_RAIL.endY) {
      entering = false;
      announceRoll('滑入弧碗');
    }
    if (phase === 'rolling' && !nearMouth) {
      const { x, y, z } = draw.ballPosition;
      if (isNearDrawMouth(Math.hypot(x, z), y)) {
        nearMouth = true;
        callbacks.onCue?.('rim');
        announceRoll('贴孔绕行');
      }
    }
    if (phase === 'rolling' && retry.hidden && simulatedSeconds >= RETRY_AFTER_SECONDS) {
      retry.hidden = false;
      announceRoll('等待穿孔 · 可复位抽选球');
    }
    if (phase === 'revealing') {
      if (draw.ballPosition.z >= DRAW_RAIL.endZ || revealElapsed >= MAX_RAIL_SECONDS) finishReveal();
    }
  }

  function challengeGoal(jp: JpType): string {
    if (jp.id === 'star') return `命中孔下次 +${STAR_POCKET_INCREMENT} 球 · 3、9 号收塔`;
    if(chase) return chase.caption+(chase.seals===2?' · 再中一印得 JP':chase.assist?' · 两印续投一球':' · 集三印得 JP');
    const target = `第${round}/3段 · 金槽过关 · ${RED_TARGETS[round - 1]}`;
    if (round === 1) {
      const rescue = firstStageRetried ? '重燃中' : '可重燃一次';
      return `${target} · ${rescue} · 保底 ${EMBER_STAGE_AWARDS[0]} 球`;
    }
    return `${target} · 未中补给 ${EMBER_STAGE_AWARDS[round - 1]} 球`;
  }

  function challengeTitle(jp: JpType): string {
    return jp.id === 'ember' ? jp.label + ' · ' + entry.amount : jp.label;
  }

  function beginChallenge(jp: Destination,legacy=false): void {
    scout=undefined;
    entry = callbacks.lockJackpot(jp.id);
    if (jp.id === 'forge') {
      launchForge();
      if (forge) callbacks.onChallenge?.(jp.id);
      return;
    }
    round = 1;
    firstStageRetried = false;
    chase = jp.id === 'ember' && !legacy ? new EmberChase(!!callbacks.consumeEmberAssist?.()) : undefined;
    if (jp.id === 'star') {
      star = new StarTowerDraw(entry.amount);
      boards.star.setPocketAwards(star.pockets);
      cabinet.setStarPockets(star.pockets);
    }
    launchChallengeBall(jp);
    if (board) callbacks.onChallenge?.(jp.id);
  }

  function launchChallengeBall(jp: JpType): void {
    phase = 'challenge';
    activeJp = jp;
    lastChallengeSecond = -1;
    retry.hidden = true;
    board?.dispose();
    board = undefined;
    boardRunner.reset();
    try {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      lastHit=0;
      if (jp.id === 'ember') {
        board = new EmberDrop(seed,chase);
        boards.ember.update(board,round);
      } else {
        board = new JackpotWheelPhysics(seed,'star');
        boards.star.update(board);
      }
      callbacks.onCue?.('launch');
      cabinet.setDisplay(challengeTitle(jp), challengeGoal(jp));
      if (jp.id === 'star') boards.star.setLayers(star.balls / STAR_BALLS_PER_LEVEL);
      cabinet.setChallengeProgress(jp.id, jp.id === 'star' ? star.balls : chase?.seals??round - 1);
      status.textContent = `${chase?'熔芯追击':jp.machine} · ${challengeGoal(jp)}${jp.id === 'star' ? ` · 塔内 ${star.balls} 球` : ''}。`;
    } catch (error) {
      board?.dispose();
      board = undefined;
      console.error(error);
      phase = 'error';
      status.textContent = 'JP 抽选装置启动失败，可以复位。';
      cabinet.setDisplay(challengeTitle(jp), status.textContent, true);
      retry.hidden = false;
    }
  }

  function tickChallenge(seconds: number): void {
    if (!activeJp) return;
    if (nextBallIn > 0) {
      nextBallIn = Math.max(0, nextBallIn - Math.min(seconds, 0.1));
      if (nextBallIn === 0) launchChallengeBall(activeJp);
      return;
    }
    if (!board) return;
    const physics = board;
    const jp = activeJp;
    let slot: number | undefined;
    // Slow the presentation clock during fast star rotations, never the physical rotor alone.
    const rate=jp.id==='star' ? Math.min(1,2.55/physics.speed) : 1;
    boardRunner.advance(seconds*rate, () => { slot ??= physics.step(); });
    const view = boards[jp.id];
    if (physics instanceof EmberDrop) {
      boards.ember.update(physics);
      if (physics.bounces>lastHit) {
        lastHit=physics.bounces;
        callbacks.onCue?.('bounce');
      }
    } else boards.star.update(physics);
    if (slot !== undefined) {
      view.settle(slot, physics.angle);
      settleChallenge(jp, slot);
      return;
    }
    const elapsed = Math.floor(physics.seconds);
    if (elapsed === lastChallengeSecond) return;
    lastChallengeSecond = elapsed;
    const detail = physics.braking ? '机械制动' : jp.id==='ember' ? '星门转动' : '轮盘运行';
    cabinet.setDisplay(challengeTitle(jp), `${challengeGoal(jp)} · ${detail}`);
    if (physics.braking && elapsed <= Math.ceil(physics.brakeStart)) status.textContent = challengeGoal(jp) + " · " + detail;
    if (physics.seconds >= physics.brakeEnd + 18) {
      retry.hidden = false;
      status.textContent = '球尚未入孔。可以继续等待，或复位这一轮。';
      cabinet.setDisplay(challengeTitle(jp), '等待实体落孔 · 可复位本轮');
    }
  }

  function settleChallenge(jp: JpType, slot: number): void {
    callbacks.onCue?.('pocket');
    board?.dispose();
    board = undefined;
    retry.hidden = true;
    let message: string;
    if (jp.id==='ember' && chase) {
      const prize=chase.land(slot);
      cabinet.setChallengeProgress(jp.id,chase.seals,slot);
      const boosted=prize==='印' && chase.assist && chase.seals===2;
      const outcome=boosted?'绿印助力 · 续投一球':prize==='印'?'火印点亮':prize==='+1'?'续投一球':'积攒 +'+prize;
      if (chase.finished) {
        const total=chase.bank+(chase.won?entry.amount:0);
        message=(chase.won?'三印复燃 · JP '+entry.amount+' + '+chase.bank:'余烬补给')+' · 合计 '+total+' 球';
        if(chase.won) entry.claim();
        callbacks.onPrize(total,chase.won);
      } else {
        callbacks.onMoment?.('ember',outcome,chase.seals===2?(chase.balls===1?'末球决胜 · 差一印':'再中一印得 JP'):chase.caption);
        nextBallIn=1.65;
        message=outcome+' · '+chase.caption;
      }
    } else if (jp.id === 'ember') {
      const pass = redAdvances(round, slot);
      cabinet.setChallengeProgress(jp.id, pass ? round : round - 1, slot);
      if (pass && round < 3) {
        round++;
        callbacks.onMoment?.('ember', '炉印点亮', '进入第 ' + round + ' 段');
        message = `${slot + 1} 号炉印点亮 · ${challengeGoal(jp)}`;
        nextBallIn = 1;
      } else if (!pass && round === 1 && !firstStageRetried) {
        firstStageRetried = true;
        callbacks.onMoment?.('ember', '余火重燃', '首段再投一球');
        message = `${slot + 1} 号未点亮 · 余火重燃，首段再投一球`;
        nextBallIn = 1;
      } else {
        const payout = pass ? entry.amount : EMBER_STAGE_AWARDS[round - 1]!;
        message = `${slot + 1} 号 · ${pass ? '余烬 JP · 熔核星雨' : '余烬补给 · 上轨发放'} ${payout} 球`;
        if (pass) entry.claim();
        callbacks.onPrize(payout, pass);
      }
    } else {
      const { gained, fullTowers } = star.land(slot);
      if (fullTowers || !gained) entry.claim();
      for (let i = 0; i < fullTowers; i++) {
        callbacks.onJackpotTower({ kind: 'jackpot', shape: 'cylinder', payout: STAR_TOWER_RELEASE_BALLS });
      }
      if (fullTowers && gained) callbacks.onReport(`${fullTowers} 座 ${STAR_TOWER_RELEASE_BALLS} 球高塔待升 · 余量 ${star.balls} 球，继续抽选。`, false);
      boards.star.setLayers(star.balls / STAR_BALLS_PER_LEVEL);
      cabinet.setChallengeProgress(jp.id, star.balls, slot, gained);
      cabinet.setStarPockets(star.pockets, slot);
      if (gained) {
        if (!fullTowers) callbacks.onMoment?.('star', '塔值 +' + gained, (slot+1) + ' 号下次 +' + star.pockets[slot]);
        boards.star.setPocketAwards(star.pockets);
        nextBallIn = 1;
        message = `${slot + 1} 号孔 +${gained} 球 · 下次 +${star.pockets[slot]}`;
      } else {
        if (star.balls) callbacks.onJackpotTower({ kind: 'jackpot', shape: 'cylinder', payout: star.balls });
        message = star.balls ? `收塔 · 价值 ${star.balls} 球` : '收塔 · 本轮已发放整塔';
      }
    }
    status.textContent = message;
    cabinet.setDisplay(challengeTitle(jp), message);
    if (!nextBallIn) {
      holdResult();
      cabinet.screen.showJpResult();
      callbacks.onReport(message, true);
    }
    updateControls();
  }

  retry.addEventListener('click', () => {
    if (cabinet.screen.drawHeld) return;
    if (retry.hidden) return;
    if (forgeRetry) launchForge(forge?.landings ?? forgeRetry);
    else if (fallsRetry) launchWaterfall(falls?.state ?? fallsRetry);
    else if (tideRound) launchTide(tideRound);
    else if (mode === 'jp' && activeJp) launchChallengeBall(activeJp);
    else start();
  });
  close.addEventListener('click', () => { if (!cabinet.screen.drawHeld) reset(); });

  return {
    get waterGame(){
      if(phase==='maze'&&maze&&tideRound) return {maze,round:tideRound};
      if(phase==='waterfall'&&falls) return {falls};
      return undefined;
    },
    get beamPhase(){return mode!=='balance'||phase==='idle'?undefined:phase==='rolling'||phase==='ready'?spinningAngle():beamPhase;},
    get releaseRemaining(){return phase==='ready' ? windowSeconds-waitSeconds : 0;},
    get releaseWindow(){return windowSeconds;},
    releaseBall,
    get trial() { return phase === 'forge' || phase === 'maze' || phase === 'waterfall' ? phase : undefined; },
    previewForge(): void {
      if (phase !== 'idle') return;
      reset();
      mode = 'jp';
      beginChallenge(FORGE_DESTINATION);
    },
    previewWaterfall(): void {
      if (phase !== 'idle') return;
      reset();
      startMechanism('waterfall');
    },
    previewTide(): void {
      if (phase !== 'idle') return;
      reset();
      startMechanism('maze');
    },
    previewChallenge(id: JpId, legacy=false): void {
      if (phase !== 'idle') return;
      reset();
      mode = 'jp';
      beginChallenge(JP_TYPES.find(jp => jp.id === id)!,legacy);
    },
    // Read only. Transitions and retries never wait for the presentation clock.
    get hallScore() {
      if (phase==='forge' && forge?.scouting) return {id:'forge' as const,value:'首球抽数量',detail:'3 ～ 6 颗　中央三星齐落'};
      if (phase==='forge' && forge && !forge.released) return {id:'forge' as const,value:forge.budget+' 颗流星',detail:forge.burst>1?'首发 '+forge.burst+' 球齐落':'中央 JP　绿槽 +1'};
      if (phase==='forge' && forge) return { id:'forge' as const,value:'累计 '+forge.score.total+' 球',
        detail:'落槽 '+forge.landings.length+' / '+forge.score.shots+'　中央 JP '+forge.central };
      if (activeJp?.id==='star') return { id:'star' as const,value:star.balls+' 球',
        detail:'命中后 +25　橙孔收塔' };
      if (activeJp?.id==='ember' && chase) return {id:'ember' as const,seals:chase.seals,value:chase.seals===2&&!chase.finished?(chase.balls===1?'末球 · 差一印':'再中一印 JP'):'火印 '+chase.seals+' / 3',detail:'余 '+chase.balls+' 球　+'+chase.bank+'　JP '+entry.amount};
      if (activeJp?.id==='ember') return {id:'ember' as const,legacy:true,value:'JP '+entry.amount,
        detail:'第 '+round+' / 3 段　金槽过关'};
      return undefined;
    },
    get shot(): Shot {
      if (phase === 'idle') return 'play';
      if (phase==='waterfall'||phase==='maze') return 'aqueduct';
      if (phase === 'forge') return forge?.finished && revealElapsed > 0.72 ? 'play' : 'forge';
      if (phase === 'challenge' && activeJp) return activeJp.id;
      if (phase === 'rolling' && (mode === 'jp' || mode === 'balance') && simulatedSeconds < 2.6) return 'ring';
      // A terminal tower already owns the camera through its lift and payout.
      if (phase === 'complete' && activeJp?.id==='ember' && revealElapsed < 0.65) return 'ember';
      if (phase === 'complete' && (activeJp || mode === 'jp')) return 'play';
      return 'screen';
    },
    get ignitionProgress() { return lights; },
    get idle() { return phase === 'idle'; },
    get braking() { return board?.braking ?? false; },
    previewDouble(): void {
      if (phase !== 'idle') return;
      reset();
      mode = { game: 'bridge', band: 'base', round: 1, bank: 0, multiplier: 2 };
      start();
    },
    open(next: Dial | Expedition, count = 1, band: PrizeBand = 'base', origin?: 'purple-front'): void {
      if (phase !== 'idle') return;
      fromPurple = next === 'mini' && origin === 'purple-front';
      miniBand = next === 'mini' ? band : 'base';
      purpleCount = next === 'mini' ? Math.min(3, Math.max(1, Math.trunc(count))) : 1;
      faces=purpleFaces(fromPurple ? callbacks.purpleDraws?.() ?? 0 : 0,purpleCount);
      if (activeJp) boards[activeJp.id].update();
      activeJp = undefined;
      // Draw once on entry. Neither a new physical ball nor retry calls open().
      mode = next === 'bridge' || next === 'resonance'
        ? beginTrip(next, crypto.getRandomValues(new Uint32Array(1))[0]! / 0x100000000, band)
        : next;
      start();
    },
    tick,
    reset,
  };
}
