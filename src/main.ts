import RAPIER from '@dimforge/rapier3d-compat';

import './style.css';
import { DEFAULT_TUNING } from './config/experiment';
import { PushTableExperiment, type ExperimentEvent, type ExperimentSnapshot } from './experiment/PushTableExperiment';
import { PIECE_SHAPES } from './experiment/pieces';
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
  const eventLog = element('event-log');
  const qualify = element<HTMLButtonElement>('qualify');
  const qualificationState = element('qualification-state');
  const jpcDialog = element<HTMLDialogElement>('jpc-dialog');
  let qualificationReport = '';

  const appendLog = (message: string, warning = false): void => {
    if (eventLog.children.length === 1 && eventLog.firstElementChild?.classList.contains('log-placeholder')) eventLog.replaceChildren();
    const line = document.createElement('li');
    line.textContent = message;
    if (warning) line.classList.add('log__warning');
    eventLog.prepend(line);
    while (eventLog.children.length > 6) eventLog.lastElementChild?.remove();
  };

  const jpc = createJpcFlow(jpcDialog, {
    onOpenChanged: (open) => {
      experiment.setChallengeOpen(open);
      if (!open) qualify.focus();
    },
    onTypeLocked: (label) => appendLog(`JPC 实体球穿孔 · 类型锁定 ${label}`),
    onReport: (message, settled) => {
      qualificationReport = message;
      if (settled) appendLog(`JPC 物理挑战 · ${message}`);
    },
  });

  const appendEvent = (event: ExperimentEvent): void => {
    const time = `${event.simulationSeconds.toFixed(2)}s`;
    if (event.type === 'settled') {
      const outlet = { front: '正面出球', left: '左侧漏球', right: '右侧漏球' }[event.outlet];
      appendLog(event.qualified
        ? `${time}  JPC 资格球 · ${outlet}` : `${time}  ${event.id} ${outlet} · 累计 ${event.total}`);
      if (event.qualified && event.outlet === 'front') jpc.open();
      if (event.qualified && event.outlet !== 'front') qualificationReport = '资格球从侧口漏出，可再投一颗。';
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
    const stress = snapshot.stressTotal ? `千颗测试 ${snapshot.stressFed}/${snapshot.stressTotal} 已投放` : '';
    const queued = snapshot.queued ? `待投放 ${snapshot.queued}` : '';
    feed.textContent = [stress, queued].filter(Boolean).join(' · ');
    feed.hidden = !feed.textContent;
    qualify.disabled = snapshot.qualification !== 'idle' || snapshot.stressTotal > 0 || jpcDialog.open;
    qualificationState.textContent = snapshot.stressTotal ? '重置推台后可投放 JPC 测试资格球。'
      : snapshot.qualification === 'queued' ? '等待末段腾出资格球的位置。'
      : snapshot.qualification === 'on-table' ? '金色资格球在末段。启动推块，让球群把它挤出正面。'
      : jpcDialog.open ? '资格球已从正面落下。'
      : qualificationReport || '金色资格球被挤出正面出口后，开启 JPC。';
    const lineNote = snapshot.debugLimited ? ' · 超过 240 件时隐藏调试线' : '';
    stats.textContent = `左侧 ${snapshot.left} · 右侧 ${snapshot.right} · 峰值 ${snapshot.peak} · 越界 ${snapshot.recovered} · 物理追帧丢弃 ${snapshot.droppedSeconds.toFixed(1)} s${lineNote}`;
  };

  const experiment = new PushTableExperiment(element<HTMLCanvasElement>('scene'), { onSnapshot: updatePanel, onEvent: appendEvent });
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

  const shape = element<HTMLSelectElement>('piece-shape');
  shape.value = 'sphere';
  shape.addEventListener('change', () => {
    const selection = (['mixed', ...PIECE_SHAPES] as const).find((value) => value === shape.value);
    if (selection) experiment.setShape(selection);
  });
  const debug = element<HTMLInputElement>('debug-lines');
  debug.addEventListener('change', () => experiment.setDebugVisible(debug.checked));
  drive.addEventListener('click', () => experiment.toggleDrive());
  pause.addEventListener('click', () => experiment.togglePause());
  element('spawn-balls').addEventListener('click', () => experiment.spawnBatch());
  element('reset').addEventListener('click', () => {
    qualificationReport = '';
    setLogNote('已用相同种子重建实验。');
    experiment.reset();
  });
  element('stress-test').addEventListener('click', () => { setLogNote('已预装开局球群，继续分段投放至千颗。'); experiment.startStress(); });
  qualify.addEventListener('click', () => { qualificationReport = ''; experiment.requestQualification(); });
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    jpc.dispose();
    experiment.dispose();
  });

  setLogNote('等待物件进入出口。');
  experiment.start();
  loading.classList.add('loading--hidden');
}

boot().catch((error: unknown) => {
  console.error(error);
  loading.classList.add('loading--failed');
  const message = loading.querySelector('p');
  if (message) message.textContent = '物理核心启动失败，请查看控制台。';
});
