import RAPIER from '@dimforge/rapier3d-compat';

import './style.css';
import { DEFAULT_TUNING } from './config/experiment';
import { GATE_WINDOW, GateChallenge } from './draw/GateChallenge';
import { MINI_DRAW_CHARGE, MINI_DRAW_INTERVAL, MINI_GAME_BALLS } from './draw/miniGameDraw';
import { PushTableExperiment, type ExperimentEvent, type ExperimentSnapshot } from './experiment/PushTableExperiment';
import { PIECE_SHAPES } from './experiment/pieces';
import { UPPER_FEED } from './experiment/tableLayout';
import { createJpcFlow } from './jpc/JpcFlow';

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id);
  if (!result) throw new Error(`Missing required element: ${id}`);
  return result as T;
}

const loading = element('loading');

async function boot(): Promise<void> {
  await RAPIER.init();

  const fps = element('fps');
  const active = element('active-balls');
  const front = element('settled-balls');
  const side = element('side-balls');
  const sideRate = element('side-rate');
  const runState = element('run-state');
  const feed = element('feed-status');
  const stats = element('debug-stats');
  const drive = element<HTMLButtonElement>('toggle-drive');
  const pause = element<HTMLButtonElement>('toggle-pause');
  const spawn = element<HTMLButtonElement>('spawn-balls');
  const eventLog = element('event-log');
  const qualify = element<HTMLButtonElement>('qualify');
  const qualificationState = element('qualification-state');
  const gateAction = element<HTMLButtonElement>('gate-action');
  const gateStatus = element('gate-status');
  const gateTrack = element('gate-track');
  const gateWindow = gateTrack.querySelector('span')!;
  gateWindow.style.left = `${GATE_WINDOW.start * 100}%`;
  gateWindow.style.width = `${(GATE_WINDOW.end - GATE_WINDOW.start) * 100}%`;
  const chargeMeter = element<HTMLProgressElement>('mini-charge');
  const chargeCount = element('mini-charge-count');
  const chargeHint = element('mini-charge-hint');
  const chargeInstructions = chargeHint.textContent;
  const chargeSlots = Array.from({ length: MINI_DRAW_CHARGE }, () => document.createElement('span'));
  element('mini-charge-slots').replaceChildren(...chargeSlots);
  chargeMeter.max = MINI_DRAW_CHARGE;
  let miniCharge = 0;
  let miniCooldown = 0;
  let shownCooldown = 0;
  let pendingJpc = false;
  let stressMode = false;
  let qualificationReport = '';
  let gateStock = 0;
  let gate: GateChallenge | undefined;
  let earnedQualifications = 0;
  let tablePaused = false;

  const appendLog = (message: string, warning = false): void => {
    if (eventLog.children.length === 1 && eventLog.firstElementChild?.classList.contains('log-placeholder')) eventLog.replaceChildren();
    const line = document.createElement('li');
    line.textContent = message;
    if (warning) line.classList.add('log__warning');
    eventLog.prepend(line);
    while (eventLog.children.length > 6) eventLog.lastElementChild?.remove();
  };

  const appendEvent = (event: ExperimentEvent): void => {
    if (stressMode) return;
    const time = `${event.simulationSeconds.toFixed(2)}s`;
    if (event.type === 'settled') {
      const outlet = { front: '正面出球', left: '左侧漏球', right: '右侧漏球' }[event.outlet];
      if (event.qualified && event.outlet === 'front') {
        pendingJpc = true;
        qualificationReport = '资格球已从正面落下，等待机台抽选。';
      } else if (event.outlet === 'front' && !event.miniGame && !stressMode) {
        miniCharge += 1;
      }
      const name = event.qualified ? 'JPC 资格球' : event.miniGame ? MINI_GAME_BALLS[event.miniGame].label : event.id;
      appendLog(`${time}  ${name} · ${outlet}`);
      if (event.miniGame === 'gate' && event.outlet === 'front') {
        gateStock += 1;
        miniCooldown = Math.max(miniCooldown, MINI_DRAW_INTERVAL);
        if (!gate) gateStatus.textContent = `闸门挑战待开始 · ${gateStock} 次`;
      }
      if (event.miniGame === 'balance' && event.outlet === 'front') qualificationReport = '已收集配重球，平衡挑战待接入。';
    } else {
      appendLog(`${time}  ${event.qualified ? 'JPC 资格球' : event.id} 越界回收`, true);
      if (event.qualified) qualificationReport = '资格球已越界回收，可再投一颗。';
    }
  };

  const setLogNote = (message: string): void => {
    const line = document.createElement('li');
    line.className = 'log-placeholder';
    line.textContent = message;
    eventLog.replaceChildren(line);
  };

  const updatePanel = (snapshot: ExperimentSnapshot): void => {
    tablePaused = snapshot.paused;
    updateGateControl();
    const sideCount = snapshot.left + snapshot.right;
    const exits = snapshot.front + sideCount;
    fps.textContent = snapshot.fps > 0 ? snapshot.fps.toFixed(0) : '–';
    active.textContent = String(snapshot.active);
    front.textContent = String(snapshot.front);
    side.textContent = String(sideCount);
    sideRate.textContent = exits ? `${Math.round(100 * sideCount / exits)}%` : '';
    runState.textContent = snapshot.paused ? '实验暂停' : snapshot.drive ? '推块运行' : '推块待机';
    runState.classList.toggle('state--running', snapshot.drive && !snapshot.paused);
    runState.classList.toggle('state--paused', snapshot.paused);
    drive.textContent = snapshot.drive ? '停止推块' : '启动推块';
    drive.setAttribute('aria-pressed', String(snapshot.drive));
    pause.textContent = snapshot.paused ? '继续实验' : '暂停实验';
    const stress = snapshot.crowdStress ? `同屏档 ${snapshot.stressTotal} · 当前 ${snapshot.active} · 峰值 ${snapshot.peak}`
      : snapshot.stressTotal ? `累计测试 ${snapshot.stressFed}/${snapshot.stressTotal} 已投放` : '';
    const queued = snapshot.queued - snapshot.rewardQueued;
    const waiting = queued ? `普通待投 ${queued}` : '';
    feed.textContent = [stress, waiting, snapshot.rewardQueued ? `上层奖励待放 ${snapshot.rewardQueued}` : ''].filter(Boolean).join(' · ');
    feed.hidden = !feed.textContent;
    qualify.disabled = snapshot.qualification !== 'idle' || snapshot.stressTotal > 0 || pendingJpc || !jpc.idle || !!gate || earnedQualifications > 0;
    qualificationState.textContent = snapshot.stressTotal ? '重置推台后可投放 JPC 测试资格球。'
      : snapshot.qualification === 'queued' ? '金色资格球在上层奖励轨排队。'
      : snapshot.qualification === 'on-table' ? '金色资格球已从上层入台。把它从正面推出可开启 JPC。'
      : qualificationReport || '测试入口。金色资格球从正面推出后开启 JPC。';
    const lineNote = snapshot.debugLimited ? ' · 超过 240 件时隐藏调试线' : '';
    stats.textContent = `左侧 ${snapshot.left} · 右侧 ${snapshot.right} · 峰值 ${snapshot.peak} · 越界 ${snapshot.recovered} · 物理步 ${snapshot.physicsStepMilliseconds.toFixed(1)} ms · 追帧丢弃 ${snapshot.droppedSeconds.toFixed(1)} s${lineNote}`;
  };

  const experiment = new PushTableExperiment(element<HTMLCanvasElement>('scene'), {
    onSnapshot: updatePanel,
    onEvent: appendEvent,
    onFrame: (seconds) => {
      miniCooldown = Math.max(0, miniCooldown - Math.min(seconds, 0.1));
      jpc.tick(seconds);
      if (gate) {
        gate.tick(Math.min(seconds, 0.1));
        if (gate.outcome) finishGate(gate.outcome);
        else renderGate(gate);
      }
      if (!stressMode && jpc.idle && !gate) {
        if (pendingJpc) {
          pendingJpc = false;
          qualificationReport = '资格球已从正面落下。';
          jpc.open('jp');
        } else if (earnedQualifications > 0 && experiment.requestQualification()) {
          earnedQualifications -= 1;
          qualificationReport = '闸门挑战达标，已赢得金色资格球。';
        } else if (miniCharge >= MINI_DRAW_CHARGE && miniCooldown === 0) {
          miniCharge -= MINI_DRAW_CHARGE;
          jpc.open('mini');
        }
      }
      showCharge(jpc.drawingMini ? MINI_DRAW_CHARGE : Math.min(miniCharge, MINI_DRAW_CHARGE), Math.ceil(miniCooldown));
      updateGateControl();
    },
  });
  const jpc = createJpcFlow(element('jpc-controls'), experiment.cabinet, experiment.jackpotBoards, {
    onTypeLocked: (label) => appendLog(`JPC 实体球穿孔 · 类型锁定 ${label}`),
    onMiniResult: (result) => {
      miniCooldown = MINI_DRAW_INTERVAL;
      switch (result.kind) {
        case 'mini': experiment.awardMiniGameBall(result.ball); break;
        case 'balls': experiment.awardBalls(result.amount); break;
        case 'charge': miniCharge += result.amount; break;
      }
      appendLog(`实体小游戏轮盘 · ${result.label}`);
    },
    onPrize: (payout) => experiment.awardBalls(payout),
    onReport: (message, settled) => {
      if (settled) {
        qualificationReport = 'JPC 资格已结算。';
        appendLog(`JPC 物理挑战 · ${message}`);
      }
    },
  });

  function updateGateControl(): void {
    const hidden = stressMode || (!gate && !gateStock);
    if (gateAction.hidden !== hidden) gateAction.hidden = hidden;
    const disabled = tablePaused || !jpc.idle || (pendingJpc && !gate);
    if (gateAction.disabled !== disabled) gateAction.disabled = disabled;
  }

  function renderGate(challenge: GateChallenge): void {
    gateTrack.style.setProperty('--gate-ball', `${challenge.position * 100}%`);
    gateTrack.classList.toggle('is-aligned', challenge.aligned);
    experiment.cabinet.setGateProgress(challenge.position);
  }

  function finishGate(outcome: NonNullable<GateChallenge['outcome']>): void {
    gate = undefined;
    gateTrack.hidden = true;
    gateAction.textContent = '开始闸门挑战';
    experiment.cabinet.setGateProgress(undefined);
    if (outcome === 'won') earnedQualifications += 1;
    else experiment.awardBalls(6);
    const message = outcome === 'won' ? '赢得金色 JPC 资格球' : '闸门错过，获得 6 颗普通球';
    gateStatus.textContent = gateStock ? `${message} · 待玩 ${gateStock} 次` : message;
    experiment.cabinet.setDisplay('闸门挑战', message);
    appendLog(message);
    miniCooldown = Math.max(miniCooldown, MINI_DRAW_INTERVAL);
    updateGateControl();
  }

  function resetGate(): void {
    gate = undefined;
    gateStock = 0;
    earnedQualifications = 0;
    gateTrack.hidden = true;
    gateAction.textContent = '开始闸门挑战';
    gateStatus.textContent = '把蓝色闸门球从正面推出，开启挑战。';
    experiment.cabinet.setGateProgress(undefined);
    updateGateControl();
  }

  gateAction.addEventListener('click', () => {
    if (tablePaused || !jpc.idle || (pendingJpc && !gate) || stressMode) return;
    if (gate) {
      gate.open();
      finishGate(gate.outcome!);
    } else if (gateStock) {
      gateStock -= 1;
      gate = new GateChallenge();
      gateTrack.hidden = false;
      gateAction.textContent = '开闸';
      gateStatus.textContent = '球移入亮区时开闸。只有一次开闸机会。';
      experiment.cabinet.setDisplay('闸门挑战', '球进亮区时开闸');
      renderGate(gate);
    }
  });

  function showCharge(value: number, cooldown = 0): void {
    if (chargeMeter.value !== value) {
      chargeMeter.value = value;
      chargeCount.textContent = `${value} / ${MINI_DRAW_CHARGE}`;
      chargeSlots.forEach((slot, index) => slot.classList.toggle('filled', index < value));
    }
    if (shownCooldown !== cooldown) {
      shownCooldown = cooldown;
      chargeHint.textContent = cooldown ? `轮盘休息 ${cooldown} 秒，正面出球继续蓄能。` : chargeInstructions;
    }
    experiment.cabinet.setCharge(value, cooldown);
  }

  const bindTuning = <K extends keyof typeof DEFAULT_TUNING>(id: string, key: K, suffix = ''): void => {
    const input = element<HTMLInputElement | HTMLSelectElement>(id);
    const output = document.getElementById(`${id}-value`);
    input.value = String(DEFAULT_TUNING[key]);
    if (output) output.textContent = `${input.value}${suffix}`;
    input.addEventListener('input', () => {
      if (output) output.textContent = `${input.value}${suffix}`;
      experiment.setTuning(key, Number(input.value));
    });
  };

  bindTuning('friction', 'friction');
  bindTuning('rolling-drag', 'rollingDrag');
  bindTuning('active-limit', 'activeLimit');
  const aim = element<HTMLInputElement>('feed-aim');
  const aimValue = element('feed-aim-value');
  aim.min = String(-UPPER_FEED.maxAimDegrees);
  aim.max = String(UPPER_FEED.maxAimDegrees);
  aim.value = '0';
  aim.addEventListener('input', () => {
    aimValue.textContent = `${aim.value}°`;
    experiment.setAim(Number(aim.value));
  });

  const shape = element<HTMLSelectElement>('piece-shape');
  shape.value = 'sphere';
  shape.addEventListener('change', () => {
    const selection = (['mixed', ...PIECE_SHAPES] as const).find((value) => value === shape.value);
    if (selection) experiment.setShape(selection);
  });
  const debug = element<HTMLInputElement>('debug-lines');
  debug.addEventListener('change', () => experiment.setDebugVisible(debug.checked));
  const tower = element<HTMLInputElement>('ball-tower');
  tower.addEventListener('change', () => experiment.setBallTower(tower.checked));
  experiment.setBallTower(tower.checked);
  drive.addEventListener('click', () => experiment.toggleDrive());
  pause.addEventListener('click', () => experiment.togglePause());
  spawn.addEventListener('click', () => experiment.spawnBatch());
  element('reset').addEventListener('click', () => {
    qualificationReport = '';
    miniCharge = 0;
    miniCooldown = 0;
    pendingJpc = false;
    stressMode = false;
    resetGate();
    showCharge(0);
    jpc.reset();
    experiment.cabinet.setDisplay('收集闸门球', '将蓝球推向正面');
    setLogNote('已用相同种子重建实验。');
    experiment.reset();
  });
  const beginStress = (): void => {
    stressMode = true;
    miniCharge = 0;
    miniCooldown = 0;
    pendingJpc = false;
    resetGate();
    showCharge(0);
    jpc.reset();
  };
  element('stress-test').addEventListener('click', () => {
    beginStress();
    setLogNote('已预装开局球群，继续分段投放至千颗。');
    experiment.startStress();
  });
  for (const count of [600, 1000] as const) {
    element(`crowd-${count}`).addEventListener('click', () => {
      beginStress();
      setLogNote(`同时建立 ${count} 颗实体球，观察实际同屏量和物理步耗时。`);
      experiment.startCrowdStress(count);
    });
  }
  qualify.addEventListener('click', () => { qualificationReport = ''; experiment.requestQualification(); });
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    jpc.reset();
    experiment.dispose();
  });

  setLogNote('等待物件进入出口。');
  experiment.cabinet.setDisplay('收集闸门球', '将蓝球推向正面');
  experiment.start();
  loading.classList.add('loading--hidden');
}

boot().catch((error: unknown) => {
  console.error(error);
  loading.classList.add('loading--failed');
  const message = loading.querySelector('p');
  if (message) message.textContent = '物理核心启动失败，请查看控制台。';
});
