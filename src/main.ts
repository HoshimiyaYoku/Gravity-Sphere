import { jackpotNames, type JackpotAward, type JackpotPayout } from './experiment/JackpotPayout';
import type { ShowMode } from './art/CabinetShow';
import { PlaySession } from './core/PlaySession';
import { sessionReadout } from './art/SessionReadout';
import { DeckControls } from './art/DeckControls';
import { playerConsole, setReadout } from './art/PlayerConsole';
import { FORGE } from './jpc/Forge';
import { SeatChooser, hallSeed } from './art/SeatChooser';
import type { Opening } from './experiment/OpeningRack';
import { cameraModes, type CameraMode } from './art/CameraDirector';
import { SessionRhythm } from './draw/SessionRhythm';
import { rewardIcons, supplyIcon, type SupplyReward } from './draw/rewardArt';
import { isLighting, isQuality, qualityProfiles, RenderQuality } from './config/renderQuality';
import { BallAccount, BALL_TOP_UP, CORE_COST, PART_COST, REPAIR_PARTS, SHOTS_PER_POINT, MAX_PURPLE_LIMIT, DEFAULT_PURPLE_LIMIT, type QualificationSource } from './core/BallAccount';
import { CabinetAudio } from './audio/CabinetAudio';
import { STAR_TOWER_RELEASE_BALLS, towerLevels } from './config/ballTower';
import RAPIER from '@dimforge/rapier3d-compat';

import './style.css';
import { DEFAULT_TUNING, EXPERIMENT_CONFIG } from './config/experiment';
import { SeededRandom } from './core/SeededRandom';
import { batchInterval, DrawSchedule } from './draw/DrawSchedule';
import { EMBER_JACKPOT, THREE_JP } from './draw/JpTypeDraw';
import { explorationAt, EXPEDITIONS, RelicVault } from './draw/Expedition';
import { earnsCharge, energyDraw, FRONT_CHARGE_CHANCE, MINI_DRAW_CHARGE, MINI_DRAW_INTERVAL, MINI_GAME_BALLS } from './draw/miniGameDraw';
import { PushTableExperiment, type ExperimentEvent, type ExperimentSnapshot } from './experiment/PushTableExperiment';
import { PIECE_SHAPES } from './experiment/pieces';
import { BOWL_WAIT_SECONDS, createJpcFlow } from './jpc/JpcFlow';

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id);
  if (!result) throw new Error(`Missing required element: ${id}`);
  return result as T;
}

const loading = element('loading');

async function boot(): Promise<void> {
  await RAPIER.init();

  const panel = playerConsole();
  const app = element('app');
  const resume = element<HTMLButtonElement>('resume');
  const fps = element('fps');
  const active = element('active-balls');
  const front = element('settled-balls');
  const side = element('side-balls');
  const sideRate = element('side-rate');
  const recoveryLabels = { ember: element('recovery-ember'), forge: element('recovery-forge'), star: element('recovery-star') };
  const testPayout = element<HTMLButtonElement>('test-payout');
  const testForgePayout = element<HTMLButtonElement>('test-forge-payout');
  const testTower = element<HTMLButtonElement>('tower-star');
  element('forge-mode').textContent = '金球抽三种 JP · 三颗配重启动天秤。以上按钮可直接试玩。';
  const trials = (['forge', 'waterfall', 'maze'] as const).map(id => ({
    id, button: element<HTMLButtonElement>('test-' + id), action: element(id + '-action'),
  }));
  const runState = element('run-state');
  const feed = element('feed-status');
  const stats = element('debug-stats');
  const drive = element<HTMLButtonElement>('toggle-drive');
  const pause = element<HTMLButtonElement>('toggle-pause');
  const autoButton = element<HTMLButtonElement>('auto-feed');
  const adaptive = element<HTMLInputElement>('adaptive-feed');
  const intervalLabel = element('auto-interval');
  const feedCount = element<HTMLSelectElement>('feed-count');
  const eventLog = element('event-log');
  const qualify = element<HTMLButtonElement>('qualify');
  const qualificationState = element('qualification-state');
  const accountBalance = element('tower-account');
  let storage: Storage | undefined;
  try { storage = window.localStorage; } catch { /* Storage is optional. */ }
  const quality = new RenderQuality(storage);
  const qualitySelect = element<HTMLSelectElement>('render-quality');
  const autoQuality = element<HTMLInputElement>('auto-quality');
  const lighting = element<HTMLSelectElement>('cabinet-lighting');
  lighting.value = quality.lighting;
  lighting.addEventListener('change', () => {
    if (isLighting(lighting.value)) quality.setLighting(lighting.value);
  });
  const effectiveQuality = element('effective-quality');
  qualitySelect.value = quality.preferred;
  autoQuality.checked = quality.automatic;
  function showQuality(): void {
    if (app.dataset.lighting !== quality.lighting) app.dataset.lighting = quality.lighting;
    const text = '当前画质 · ' + qualityProfiles[quality.current].label + (quality.current === quality.preferred ? '' : '（已自动降级）');
    if (effectiveQuality.textContent !== text) effectiveQuality.textContent = text;
  }
  function configureQuality(): void {
    if (isQuality(qualitySelect.value)) quality.configure(qualitySelect.value, autoQuality.checked);
    showQuality();
  }
  qualitySelect.addEventListener('change', configureQuality);
  autoQuality.addEventListener('change', configureQuality);
  showQuality();
  const account = new BallAccount(storage);
  const session = new PlaySession(account.net);
  const showSession = sessionReadout(session);
  const bowlLaunch = element<HTMLButtonElement>('bowl-launch');
  const bowlWait = element<HTMLSelectElement>('bowl-wait');
  const waitKey = 'gravity-sphere.bowl-wait';
  bowlWait.value = String(BOWL_WAIT_SECONDS);
  try {
    const saved = storage?.getItem(waitKey);
    if (saved && Array.from(bowlWait.options).some(o => o.value === saved)) bowlWait.value = saved;
  } catch { /* Keep the default without local storage. */ }
  bowlWait.addEventListener('change', () => {
    try { storage?.setItem(waitKey, bowlWait.value); } catch { /* Session only. */ }
  });
  const purpleLimit = element<HTMLInputElement>('purple-limit');
  purpleLimit.max = String(MAX_PURPLE_LIMIT);
  function showPurple() {
    purpleLimit.value = String(account.purpleLimit);
    setReadout('purple-target', String(account.purpleLimit));
    setReadout('purple-count', account.purpleMisses + '/' + account.purpleLimit);
    setReadout('purple-record', `紫球结算 ${account.purpleDraws} 颗 · 命中点火 ${account.purpleHits} 颗 · 保底金球 ${account.pityEarned} 颗`);
  }
  purpleLimit.addEventListener('input', () => {
    account.setPurpleLimit(purpleLimit.valueAsNumber);
    showPurple();
  });
  element('purple-default').addEventListener('click', () => {
    account.setPurpleLimit(DEFAULT_PURPLE_LIMIT);
    showPurple();
  });
  showPurple();
  const jackpotMeters = THREE_JP.map(({ id }) => ({ id, meter: element('jp-' + id) }));
  function updateJackpots() {
    for (const { id, meter } of jackpotMeters) meter.textContent = account.jackpot(id).toFixed(id === 'star' ? 0 : 2);
  }
  updateJackpots();
  const repairStatus = element('repair-status');
  const repairProgress = element<HTMLProgressElement>('repair-progress');
  const repairGuide = element('repair-guide');
  const restorePreview = element<HTMLButtonElement>('test-restore');
  let tour: { age: number; part: number; previous?: CameraMode } | undefined;
  const routePart = element('route-part');
  const routeCount = element('route-count');
  const routeStory = element('route-story');
  const routeSteps = REPAIR_PARTS.map(() => document.createElement('i'));
  element('route-circuit').replaceChildren(...routeSteps);
  const story = [
    '接通地下水道，让沉睡的水轮重新转动。',
    '水轮已经转动。接上铜轴，唤醒穹顶的齿轮。',
    '穹顶缓缓开启。校准星环，定位失落的星座。',
    '让晨光照进核心，重启古代星仪。',
  ];
  repairProgress.max = CORE_COST;
  let qualificationSource: QualificationSource | undefined;
  const randomRoll = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 0x100000000;
  const rhythm = new SessionRhythm(randomRoll);
  let prizeOutstanding = false;
  const audio = new CabinetAudio(storage);
  const soundButton = element<HTMLButtonElement>('cabinet-sound');
  const musicButton = element<HTMLButtonElement>('cabinet-music');
  let cabinetPaused = false;
  let playing: JackpotPayout | undefined;
  let inFinale = false;
  const audition = element<HTMLSelectElement>('music-preview');
  let previewEnd: number | undefined;
  function cancelPreview() {
    window.clearTimeout(previewEnd);
    audition.value = '';
    audio.preview();
  }
  audition.addEventListener('change', () => {
    if (!audition.value) return cancelPreview();
    audio.unlock();
    audio.preview(audition.value as ShowMode);
    window.clearTimeout(previewEnd);
    previewEnd = window.setTimeout(cancelPreview, 10000);
  });
  element('drawer').addEventListener('close', cancelPreview);
  document.querySelectorAll('[data-page]').forEach(node => node.addEventListener('click', cancelPreview));
  const showSoundSetting = () => {
    musicButton.disabled = !audio.supported;
    audition.disabled = !audio.supported || !audio.music || !!playing;
    if (audition.disabled) cancelPreview();
    musicButton.textContent = !audio.supported ? '音乐不可用' : audio.music ? '音乐 开' : '音乐 关';
    musicButton.setAttribute('aria-pressed', String(audio.supported && audio.music));
    soundButton.disabled = !audio.supported;
    soundButton.textContent = !audio.supported ? '音效不可用' : audio.muted ? '音效 关' : '音效 开';
    soundButton.title = soundButton.textContent;
    soundButton.setAttribute('aria-pressed', String(audio.supported && !audio.muted));
  };
  const musicLevel = element<HTMLInputElement>('music-level');
  musicLevel.value = String(audio.musicVolume);
  musicLevel.disabled = !audio.supported;
  const reflectMix = () => setReadout('music-percent', audio.musicVolume + '%');
  reflectMix();
  musicLevel.addEventListener('input', () => {
    audio.unlock();
    audio.setMusicVolume(Number(musicLevel.value));
    reflectMix();
  });
  const unlockAudio = (event: MouseEvent) => {
    if (event.target === soundButton || event.target === musicButton) return;
    audio.unlock();
  };
  document.addEventListener('click', unlockAudio, true);
  musicButton.addEventListener('click', () => {
    audio.toggleMusic();
    showSoundSetting();
  });
  soundButton.addEventListener('click', () => {
    audio.toggleMute();
    syncImpactAudio();
    showSoundSetting();
  });
  showSoundSetting();
  const spent = element('account-spent');
  const returned = element('account-returned');
  const awards = element('account-awards');
  const topUps = element('account-top-ups');
  const topUp = element<HTMLButtonElement>('account-top-up');
  topUp.title = `免费补球 +${BALL_TOP_UP} 球`;
  const net = element('account-net');
  const accountHint = element('account-hint');
  const spawnButtons = {
    left: element<HTMLButtonElement>('spawn-left'), right: element<HTMLButtonElement>('spawn-right'),
  };
  const towerStatus = element('tower-status');
  const pendingStatus = element('pending-status');
  let chargeRandom = new SeededRandom(EXPERIMENT_CONFIG.seed);
  const chargeMeter = element<HTMLProgressElement>('mini-charge');
  const chargeCount = element('mini-charge-count');
  const chargeHint = element('mini-charge-hint');
  const energyResult = element('energy-result');
  const chargeInstructions = `正面每落一颗普通球，有 ${Math.round(FRONT_CHARGE_CHANCE * 100)}% 点亮一格。点满八格，炉芯会送出普通球或彩色特殊球。`;
  chargeHint.textContent = chargeInstructions;
  const chargeSlots = Array.from({ length: MINI_DRAW_CHARGE }, () => document.createElement('span'));
  element('mini-charge-slots').replaceChildren(...chargeSlots);
  chargeMeter.max = MINI_DRAW_CHARGE;
  let miniCharge = 0;
  const vault = new RelicVault();
  let schedule = new DrawSchedule();
  let wheelBallsOutstanding = 0;
  let balanceBallsOutstanding = 0;
  let pendingWheels = 0;
  let miniCooldown = 0;
  let shownCooldown = 0;
  // Debug qualification balls are local. Only earned entries survive reload.
  let testPending = 0;
  let retryTestBall = false;
  let stressMode = false;
  let qualificationReport = '';
  let expeditions = 0;
  let balanceStock = 0;
  let collectedGoldThisFrame = 0;
  let ordinaryTowerValue = 0;
  const seats = new SeatChooser(rack => resetTable(rack));
  function sitDown() {
    if (!seats.browsing) return;
    seats.close();
    appendLog(seats.number + ' 号台 · 已入座');
  }

  function waitingDraws() {
    return { jp: account.pendingJpc + testPending, balance: Math.floor(balanceStock / 3), mini: pendingWheels, trip: expeditions };
  }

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
    if (event.type === 'tower-scattered') {
      void audio.play('cascade');
      experiment.cabinet.screen.show.celebrate();
      const label = event.reward.kind === 'jackpot' ? 'JP 球塔' : '球塔';
      appendLog(`${time}  ${label}散开 · 金球从正面落下后逐颗入账`);
      return;
    }
    const missedFront = event.type === 'recovered' || event.outlet !== 'front';
    if (missedFront && event.miniGame) {
      experiment.awardMiniGameBall(event.miniGame);
      reportEnergyDraw(MINI_GAME_BALLS[event.miniGame].label + '偏离正面，已排队补发');
    }
    if (event.qualified) {
      experiment.cabinet.screen.story.leaveRails();
      if (qualificationSource) {
        if (!missedFront && account.qualifyFromFront(qualificationSource)) session.mark('gold');
        qualificationSource = undefined;
        updateAccount();
      } else if (missedFront) retryTestBall = true;
      else testPending++;
    }
    if (event.type === 'settled') {
      if (event.outlet === 'front') {
        audio.impact('tray');
        experiment.cabinet.screen.show.pulse = 1;
      }
      if (event.towerValue !== undefined) {
        if (event.outlet === 'front' && event.towerValue > 0) {
          collectedGoldThisFrame += event.towerValue;
        }
        return;
      }
      if (event.outlet === 'front' && !event.qualified && !event.miniGame) {
        account.record('returned', 1);
        updateAccount();
      }
      const outlet = { front: '正面出球', left: '左侧漏球', right: '右侧漏球' }[event.outlet];
      if (event.qualified && event.outlet === 'front') {
        experiment.cabinet.screen.frontDrop.show('qualification', 'JP 航向 +1');
        qualificationReport = '资格球已从正面落下，等待机台抽选。';
      } else if (event.outlet === 'front' && !event.miniGame) {
        const charged = earnsCharge(event, () => chargeRandom.next());
        if (charged) {
          miniCharge += 1;
          if (miniCharge % MINI_DRAW_CHARGE !== 0) void audio.play('spark');
        }
        experiment.cabinet.screen.catchBall(charged ? (miniCharge - 1) % MINI_DRAW_CHARGE + 1 : 0);
      }
      const name = event.qualified ? 'JPC 资格球' : event.miniGame ? MINI_GAME_BALLS[event.miniGame].label : event.id;
      appendLog(`${time}  ${name} · ${outlet}`);
      if (event.miniGame === 'explore' && event.outlet === 'front') {
        expeditions += 1;
        experiment.cabinet.screen.frontDrop.show('explore', '遗迹远征 +1');
        miniCooldown = Math.max(miniCooldown, MINI_DRAW_INTERVAL);
      }
      if (event.miniGame === 'wheel' && event.outlet === 'front') {
        wheelBallsOutstanding -= 1;
        pendingWheels += 1;
        experiment.cabinet.screen.frontDrop.show('wheel', '星图轮盘 +1');
        reportEnergyDraw('紫球已回收 · 星图轮盘 +1');
      }
      if (event.miniGame === 'balance' && event.outlet === 'front') {
        session.mark('orange');
        balanceBallsOutstanding--;
        balanceStock += 1;
        const progress = balanceStock % 3;
        experiment.cabinet.screen.frontDrop.show('balance', progress ? `配重 ${progress}/3` : '配重天秤 +1');
      }
    } else {
      appendLog(`${time}  ${event.qualified ? 'JPC 资格球' : event.id} 越界回收`, true);
      if (event.qualified) qualificationReport = '资格球已越界回收，等待补发。';
    }
  };

  const setLogNote = (message: string): void => {
    const line = document.createElement('li');
    line.className = 'log-placeholder';
    line.textContent = message;
    eventLog.replaceChildren(line);
  };

  function updateAccount(): void {
    experiment.gallery.setProgress(account.restored, account.repair);
    const partIndex = Math.floor(account.repair / PART_COST);
    setReadout('gallery-status', `已复原 ${account.restored} 座星仪 · 本座 ${partIndex}/4。镜头菜单可查看机芯与穹顶。`);
    routePart.textContent = `修复${account.part}`;
    routeCount.textContent = `${account.repair % PART_COST}/${PART_COST}`;
    routeStory.textContent = story[partIndex]!;
    routeSteps.forEach((step, i) => {
      const filled = Math.min(1, Math.max(0, account.repair / PART_COST - i));
      step.style.setProperty('--done', `${100 * filled}%`);
      step.classList.toggle('lit', filled === 1);
    });
    repairStatus.textContent = `核心 ${account.restored + 1} · 修复${account.part}　${account.repair} / ${CORE_COST}`;
    repairProgress.value = account.repair;
    repairGuide.textContent = `每实投 ${SHOTS_PER_POINT} 球修复 1 点，还需 ${(CORE_COST - account.repair) * SHOTS_PER_POINT - account.spent % SHOTS_PER_POINT} 球复原这座星仪。修复不发金球。`;
    const count = Number(feedCount.value);
    accountBalance.textContent = account.balance.toLocaleString('zh-CN');
    setReadout('spent-short', String(account.spent));
    setReadout('return-short', String(account.returned + account.towerAwards));
    setReadout('net-short', (account.net > 0 ? '+' : '') + account.net);
    spent.textContent = String(account.spent);
    returned.textContent = String(account.returned);
    awards.textContent = String(account.towerAwards);
    topUps.textContent = String(account.topUps);
    net.textContent = `${account.net > 0 ? '+' : ''}${account.net}`;
    const insufficient = account.available < count;
    const hint = stressMode ? '压测期间暂停账户投球' : insufficient ? `可用 ${account.available} 球，余额不足`
      : account.queued ? `可用 ${account.available} 球 · 待发 ${account.queued} 球` : '每发出 1 球扣 1 球';
    if (accountHint.textContent !== hint) accountHint.textContent = hint;
    spawnButtons.left.disabled = spawnButtons.right.disabled = stressMode || !!experiment.payout || insufficient;
    autoButton.disabled = stressMode || (!experiment.autoFeeding && (insufficient || !!experiment.payout));
  }

  const updatePanel = (snapshot: ExperimentSnapshot): void => {
    cabinetPaused = snapshot.paused;
    prizeOutstanding = snapshot.rewardQueued >= 100 || snapshot.towerQueued > 0 || snapshot.towerCount > 0
      || snapshot.recovery.ember.onTable >= 100 || snapshot.recovery.star.onTable >= 100;
    audio.setPaused(cabinetPaused || document.hidden);
    showQuality();
    const autoActive = experiment.autoFeeding;
    const interval = batchInterval(waitingDraws(), Number(feedCount.value), adaptive.checked,Number(deckPanel.speed.value));
    experiment.autoInterval = interval;
    intervalLabel.textContent = `每 ${interval} 秒一批`;
    if ((autoButton.getAttribute('aria-pressed') === 'true') !== autoActive) {
      autoButton.setAttribute('aria-pressed', String(autoActive));
      autoButton.textContent = autoActive ? '停止自动' : '自动投球';
      autoButton.title = autoActive ? '取消尚未发射的自动球' : '启动推块，按所选数量从左右轨交替投球';
      updateAccount();
    }
    const sideCount = snapshot.left + snapshot.right;
    const ordinaryExits = snapshot.ordinaryFront + snapshot.ordinarySide;
    fps.textContent = snapshot.fps > 0 ? snapshot.fps.toFixed(0) : '–';
    active.textContent = String(snapshot.active);
    front.textContent = String(snapshot.front);
    side.textContent = String(sideCount);
    sideRate.textContent = ordinaryExits ? `普通 ${Math.round(100 * snapshot.ordinarySide / ordinaryExits)}%` : '';
    for (const id of ['ember', 'star', 'forge'] as const) {
      const { rate, released, pending, onTable, front, side, escaped } = snapshot.recovery[id];
      const label = recoveryLabels[id];
      const title = id === 'ember' ? '余烬 JP' : id === 'forge' ? '星炉 JP' : '星海天梯 JP 塔';
      const percent = rate === undefined ? '—' : (100 * rate).toFixed(1) + '%';
      const text = `${title}　${percent}　实发 ${released} · 待发 ${pending}\n正面 ${front} · 侧漏 ${side} · 留台 ${onTable}`
        + (escaped ? ` · 越界 ${escaped}` : '');
      if (label.textContent !== text) label.textContent = text;
    }
    const payout = experiment.payout;
    testTower.disabled = testPayout.disabled = testForgePayout.disabled = trialBlocked();
    drive.disabled = !!payout;
    element<HTMLButtonElement>('ball-tower').disabled = !!payout;
    element('jp-strip').parentElement!.classList.toggle('paused',snapshot.paused);
    runState.textContent = snapshot.paused ? '机台暂停' : snapshot.drive ? '推块运行' : '推块待机';
    runState.classList.toggle('state--running', snapshot.drive && !snapshot.paused);
    runState.classList.toggle('state--paused', snapshot.paused);
    drive.textContent = snapshot.drive ? '停止推块' : '启动推块';
    drive.setAttribute('aria-pressed', String(snapshot.drive));
    pause.textContent = snapshot.paused ? '继续运行' : '暂停机台';
    pause.setAttribute('aria-label', pause.title = pause.textContent);
    resume.hidden = !snapshot.paused;
    pause.setAttribute('aria-pressed', String(snapshot.paused));
    const stress = snapshot.crowdStress ? `同屏档 ${snapshot.stressTotal} · 当前 ${snapshot.active} · 峰值 ${snapshot.peak}`
      : snapshot.stressTotal ? `累计测试 ${snapshot.stressFed}/${snapshot.stressTotal} 已投放` : '';
    const queued = snapshot.queued - snapshot.rewardQueued;
    const waiting = queued ? `普通待投 ${queued}` : '';
    feed.textContent = [stress, waiting, snapshot.rewardQueued ? `上层奖励待放 ${snapshot.rewardQueued}` : ''].filter(Boolean).join(' · ');
    feed.hidden = !feed.textContent;
    restorePreview.disabled = trialBlocked() || !!tour;
    for (const { id, button, action } of trials) {
      button.disabled = trialBlocked();
      const hint = stressMode ? '压测中' : snapshot.paused ? '已暂停' : jpc.trial === id ? (id === 'forge' ? '旋盘运行中' : '水道运行中')
        : button.disabled ? '抽选中' : '启动试玩';
      if (action.textContent !== hint) action.textContent = hint;
    }
    for (const id of ['test-ember','test-classic', 'test-star', 'test-ring', 'test-balance', 'test-triple', 'test-bridge', 'test-resonance', 'test-double']) {
      element<HTMLButtonElement>(id).disabled = stressMode || snapshot.paused || !jpc.idle || experiment.cabinet.screen.drawHeld;
    }
    element<HTMLButtonElement>('test-chest').disabled = stressMode || vault.opening || !!payout;
    qualify.disabled = !!payout || snapshot.qualification !== 'idle' || snapshot.stressTotal > 0 || waitingDraws().jp > 0 || retryTestBall || !jpc.idle || !!account.nextGold;
    qualificationState.textContent = snapshot.stressTotal ? '重置推台后可投放 JPC 测试资格球。'
      : snapshot.qualification === 'queued' ? '金色资格球在星核舱排队。'
      : snapshot.qualification === 'on-table' ? '金色资格球已从上层入台。把它从正面推出可开启 JPC。'
      : qualificationReport || '测试入口。金色资格球从正面推出后开启 JPC。';
    const pending: string[] = [];
    const add = (name: string, count: number) => { if (count) pending.push(`${name} ×${count}`); };
    add('遗迹航向待抽', waitingDraws().jp);
    add('旧存档金球待发', account.legacyCores - Number(qualificationSource === 'legacy'));
    add('保底金球待发', account.pityDue - Number(qualificationSource === 'pity'));
    if (qualificationSource) pending.push('金球待推出');
    experiment.cabinet.screen.setRepairCaption(`核心 ${account.restored + 1} · ${account.part}  ${account.repair}/${CORE_COST}`);
    add('点火资格球待发', account.ignitionDue - Number(qualificationSource === 'ignition'));
    add('转盘球待推出', wheelBallsOutstanding);
    add('配重球待推出', balanceBallsOutstanding);
    add('紫球待抽', pendingWheels);
    add('配重天秤待抽', Math.floor(balanceStock / 3));
    add('遗迹远征待抽', expeditions);
    add('JP 塔待升', snapshot.jackpotTowersQueued);
    add('普通塔待升', snapshot.towerQueued - snapshot.jackpotTowersQueued);
    const reward = snapshot.activeTowerReward;
    const detail = reward ? `台面 ${snapshot.towerCount} 座 · 塔值 ${reward.payout} 球 · 塔高 ${towerLevels(reward)} 层` : '';
    const towerHint = snapshot.towerPhase === 'on-table' ? ' · 金球正面落下入账' : '';
    const towerText = reward ? `${detail}${towerHint}` : '';
    if (towerStatus.textContent !== towerText) towerStatus.textContent = towerText;
    towerStatus.hidden = !towerText;
    experiment.cabinet.screen.setMachine(snapshot.towerPhase, reward, snapshot.qualification, stressMode, snapshot.paused);
    const towerStates = { idle: '', retracting: '推块全缩', lifting: '球塔上升', returning: '推块复位', 'on-table': '' };
    if (towerStates[snapshot.towerPhase]) pending.push(towerStates[snapshot.towerPhase]);
    add('奖励待投', snapshot.rewardQueued);
    add('玩家投球待发', queued);
    const balanceProgress = balanceStock % 3 || (balanceStock ? 3 : 0);
    experiment.cabinet.screen.setMeters(jpc.ignitionProgress, balanceProgress, ordinaryTowerValue, wheelBallsOutstanding, balanceBallsOutstanding);
    const queue = pending.join(' · ');
    experiment.cabinet.screen.setPending(queue);
    setReadout('ignition', jpc.ignitionProgress + '/3');
    setReadout('weight', balanceProgress + '/3');
    setReadout('stack', ordinaryTowerValue + '/150');
    setReadout('queue', queue ? '待处理' : '记录');
    seats.show(!snapshot.paused && !tour);
    const tip = !snapshot.drive ? '选择左右轨道投球，启动推块推进球群' : '把彩色球推出正面，开启抽选';
    const warning = account.available < Number(feedCount.value) ? '余额不足，请补球或减少投球数' : '';
    const current = jpc.idle ? '' : element('jpc-status').textContent || '';
    setReadout('current-status', current);
    const lifting = experiment.cabinet.screen.drawHeld;
    deckPanel.update(experiment.deck, jpc.shot==='ember' || jpc.shot==='forge' || snapshot.paused || seats.browsing || !!tour || lifting || !!payout, lifting || !!payout);
    const focus=experiment.jackpotBoards.star.readout;
    element('star-focus').hidden=!focus || jpc.shot!=='star' || lifting || !!payout || snapshot.paused;
    if(focus) setReadout('star-focus',focus);
    const liftLabel = lifting ? (jpc.idle ? '升塔演出' : '抽选暂停') + (experiment.risingTower ? ' · 金球推出正面后入账' : ' · 镜头返回中') : '';
    const delivery = payout && (payout.finale ? '发奖完成' : payout.id === 'star' ? '升塔中' : '已发 ' + payout.sent + ' 球');
    if (payout) {
      setReadout('jp-chapter',payout.chapter);
      setReadout('jp-issued',payout.award.id === 'star' ? towerLevels(payout.award.tower)+' 层' : delivery!);
    }
    const caption = payout && `${jackpotNames[payout.id]} · 抽选暂停 · 正面回收入账`;
    setReadout('live-caption', caption || liftLabel || current
      || stress || warning || (seats.browsing && !tour ? '点选机台看存量 · 投球或启动推块即入座' : '') || queue || towerText || tip);
    if (jpc.ignitionProgress) pending.push(`点火 ${jpc.ignitionProgress}/3`);
    if (balanceStock % 3) pending.push(`配重 ${balanceProgress}/3`);
    if (ordinaryTowerValue) pending.push(`普通塔 ${ordinaryTowerValue}/150`);
    const summary = pending.join(' · ');
    const pendingText = '待处理　' + (summary || '暂无');
    if (pendingStatus.textContent !== pendingText) pendingStatus.textContent = pendingText;
    const lineNote = snapshot.debugLimited ? ' · 超过 240 件时隐藏调试线' : '';
    stats.textContent = `左侧 ${snapshot.left} · 右侧 ${snapshot.right} · 峰值 ${snapshot.peak} · 越界 ${snapshot.recovered} · 物理步 ${snapshot.physicsStepMilliseconds.toFixed(1)} ms · 追帧丢弃 ${snapshot.droppedSeconds.toFixed(1)} s${lineNote}`;
  };

  const deckPanel = new DeckControls(account, storage, message => {
    appendLog(message);
    void audio.play('spark');
  }, () => {
    sitDown();
    if (!experiment.driving) experiment.toggleDrive();
  });
  const experiment = new PushTableExperiment(element<HTMLCanvasElement>('scene'), {
    deck: deckPanel.config,
    onSnapshot: updatePanel,
    onLip: () => { if (!stressMode) audio.impact('lip'); },
    onOrbit: () => { stopTour(false); reflectCamera('free'); },
    onEvent: appendEvent,
    onPlayerLaunch: () => {
      experiment.cabinet.screen.show.pulse = 1;
      const prior = account.repair;
      account.launch();
      updateJackpots();
      rhythm.launch(account.net, prizeOutstanding);
      if (prior !== account.repair && account.repair % PART_COST === 0) {
        const partIndex = (account.repair || CORE_COST) / PART_COST - 1;
        const part = REPAIR_PARTS[partIndex];
        experiment.cabinet.screen.story.restore(partIndex);
        appendLog(account.repair ? `${part}已复原 · 接下来修复${account.part}` : '核心修复完成 · 古代星仪重新运转');
        experiment.cabinet.screen.show.celebrate();
        void audio.play(account.repair ? 'spark' : 'award');
      }
      updateAccount();
    },
    onFrame: (seconds) => {
      const show = experiment.cabinet.screen.show;
      syncPayout();
      show.musicPhase = audio.tick(playing ? 'grand' : show.mode, !playing && jpc.braking, playing?.id);
      if (collectedGoldThisFrame > 0) {
        account.record('towerAwards', collectedGoldThisFrame);
        updateAccount();
        experiment.cabinet.screen.setTowerCredit(collectedGoldThisFrame, account.balance);
        collectedGoldThisFrame = 0;
      }
      if (!stressMode && !seats.browsing && !document.hidden) session.advance(Math.min(seconds, 0.5), account.net);
      showSession();
      // Only the draw clock stops. Table, sensors and accounting continue normally.
      if (tour && (experiment.risingTower || !jpc.idle)) stopTour();
      const held = experiment.coverLift(jpc.shot);
      const tower = held && !playing && experiment.risingTower;
      const plate = element('lift-plate');
      if (tower && plate.hidden) {
        setReadout('lift-title', tower.kind === 'jackpot' ? '星海天梯 JP' : '黄金球塔');
        setReadout('lift-value', '塔值 ' + tower.payout.toLocaleString('zh-CN') + ' 球');
        setReadout('lift-height', towerLevels(tower) + ' 层');
      }
      if (plate.hidden === !!tower) plate.hidden = !tower;
      if (!held) miniCooldown = Math.max(0, miniCooldown - Math.min(seconds, 0.1));
      // A short launch hold during the guided move keeps even the fastest landing visible.
      if (!experiment.enteringHall && !document.hidden) jpc.tick(resumingPage ? 0 : seconds);
      resumingPage = false;
      showBowlLaunch();
      experiment.hallScore=jpc.hallScore;
      experiment.aqueduct.update(jpc.waterGame,jpc.beamPhase);
      if(jpc.shot==='star') setReadout('star-focus',experiment.jackpotBoards.star.readout);
      if (held || experiment.payout) {
        showCharge(Math.min(miniCharge, MINI_DRAW_CHARGE), Math.ceil(miniCooldown));
        panel.tick(seconds, quality.current, quality.lighting, !playing);
        return;
      }
      experiment.follow(jpc.shot);
      while (!stressMode && miniCharge >= MINI_DRAW_CHARGE) {
        miniCharge -= MINI_DRAW_CHARGE;
        vault.add(energyDraw(chargeRandom.next(), rhythm.band));
      }
      vault.tick(seconds, beginChest, deliverSupply, !!jpc.trial || experiment.cabinet.screen.revealingPrize || experiment.cabinet.screen.multiDraw);
      if (!stressMode && !seats.browsing && jpc.idle) {
        const gold = account.nextGold;
        if (!qualificationSource && gold && experiment.requestQualification()) {
          qualificationSource = gold;
          const title = { pity: '紫球保底', ignition: '三格点火', legacy: '旧存档补发' }[gold];
          qualificationReport = title + ' · 金色资格球已在星核舱排队。';
          if (gold !== 'ignition') experiment.cabinet.screen.win(title, 'qualification');
          appendLog(qualificationReport);
        }
        if (retryTestBall && experiment.requestQualification()) retryTestBall = false;
        if (!experiment.descending) switch (schedule.next(waitingDraws(), miniCooldown, vault.opening, experiment.cabinet.screen.revealingPrize)) {
          case 'jp':
            if (account.startJpc()) session.mark('navigation');
            else testPending--;
            qualificationReport = '资格球已从正面落下。';
            jpc.open('jp');
            break;
          case 'balance':
            balanceStock -= 3;
            session.mark('balance');
            jpc.open('balance');
            break;
          case 'trip':
            expeditions--;
            jpc.open(explorationAt(randomRoll()), 1, rhythm.band);
            break;
          case 'mini': {
            const count = Math.min(3, pendingWheels);
            pendingWheels -= count;
            jpc.open('mini', count, rhythm.band, 'purple-front');
            break;
          }
        }
      }
      if (tour) tourTick(seconds);
      panel.tick(seconds, quality.current, quality.lighting, jpc.shot !== 'play' && !jpc.idle);
      showCharge(Math.min(miniCharge, MINI_DRAW_CHARGE), Math.ceil(miniCooldown));
    },
  }, quality);
  const cameraChoice = element<HTMLSelectElement>('camera-mode');
  const cameraKey = 'gravity-sphere.camera.v1';
  function reflectCamera(mode: CameraMode | 'free') {
    cameraChoice.value = mode;
  }
  function stopTour(returnCamera = true) {
    if (!tour) return;
    const previous = tour.previous;
    tour = undefined;
    experiment.gallery.preview();
    if (returnCamera && previous) {
      experiment.selectCamera(previous);
      reflectCamera(previous);
    }
  }
  function tourTick(seconds: number) {
    if (!tour) return;
    tour.age += Math.min(seconds, 0.1);
    const part = Math.floor(tour.age / 3.2);
    if (part >= REPAIR_PARTS.length || !jpc.idle || experiment.risingTower) return stopTour();
    if (tour.part === part) return;
    tour.part = part;
    experiment.gallery.preview(part);
    if (tour.previous && (part === 0 || part === 2)) {
      const mode = part === 0 ? 'gallery' : 'sky';
      experiment.selectCamera(mode);
      reflectCamera(mode);
    }
    panel.report('修复预览 · ' + (part + 1) + '/4', REPAIR_PARTS[part]!, part < 2 ? 'token' : 'star');
  }
  restorePreview.addEventListener('click', () => {
    if (trialBlocked() || tour) return;
    tour = { age: 0, part: -1, previous: cameraModes.find(m => m === cameraChoice.value) };
    tourTick(0);
  });
  function selectCamera(mode: CameraMode) {
    stopTour(false);
    reflectCamera(mode);
    experiment.selectCamera(mode);
  }
  try {
    const saved = new URLSearchParams(location.search).get('camera') ?? storage?.getItem(cameraKey);
    const mode = cameraModes.find(m => m === saved);
    if (mode) selectCamera(mode);
  } catch { /* Keep automatic framing when storage is unavailable. */ }
  cameraChoice.addEventListener('change', () => {
    const mode = cameraModes.find(m => m === cameraChoice.value);
    if (!mode) return;
    selectCamera(mode);
    try { storage?.setItem(cameraKey, mode); } catch { /* Session only. */ }
  });
  function syncImpactAudio() {
    experiment.setBallImpactListener(audio.muted || !audio.supported ? undefined : () => audio.impact('tap'));
  }
  syncImpactAudio();
  experiment.cabinet.screen.onSectorChange = () => { void audio.play('sector'); };
  const jpc = createJpcFlow(element('jpc-controls'), experiment.cabinet, experiment.jackpotBoards, {
    initialIgnition: account.ignition,
    bowlWaitSeconds: () => Number(bowlWait.value),
    purpleDraws: () => account.purpleDraws,
    consumeEmberAssist: () => experiment.deck?.takeAssist() ?? false,
    lockJackpot: id => {
      const entry = account.lockJackpot(id);
      return { amount: entry.amount, claim() { entry.claim(); updateJackpots(); } };
    },
    onCue: (cue) => {
      if (cue === 'bounce') { audio.impact('lip'); return; }
      if (cue === 'pocket') audio.impact('strike');
      const show = experiment.cabinet.screen.show;
      if (cue === 'rim') show.nearMouth = true;
      if (cue === 'lock' || cue === 'pocket') show.celebrate();
      else show.pulse = 1;
      void audio.play(cue === 'pocket' ? 'lock' : cue);
    },
    onChallenge: id => {
      experiment.cabinet.screen.story.enter(id);
      panel.enter(id);
    },
    onMoment: (id, title, detail) => panel.moment(id, title, detail),
    onForgeCenter: () => panel.impact(experiment.impactPoint('forge')),
    onIgnition: (amount, completed) => {
      if (completed) {
        experiment.cabinet.screen.win('核心复燃', 'qualification');
        void audio.play('award');
      }
      appendLog(`点火 +${amount} · ${jpc.ignitionProgress}/3${completed ? ' · 获得实体金色资格球' : ''}`);
    },
    onTypeLocked: (label) => {
      void audio.play('reveal');
      appendLog(`JPC 实体球穿孔 · 类型锁定 ${label}`);
    },
    onMiniResult: (result, fromPurple) => {
      const sparks = result.kind === 'ignite' ? result.amount : 0;
      const pity = fromPurple && account.resolvePurple(sparks);
      if (!fromPurple && sparks) account.ignite(sparks);
      if (fromPurple) showPurple();
      if (pity) appendLog('紫球连续未点火 · 获得保底金球，已有火种保留');
      void audio.play(pity ? 'award' : 'reveal');
      panel.sector(result.label, pity);
      experiment.cabinet.screen.showMiniResult(result);
      miniCooldown = MINI_DRAW_INTERVAL;
      switch (result.kind) {
        case 'mini': issueSpecial(result.ball); break;
        case 'balls': experiment.awardBalls(result.amount); break;
        case 'tower':
          ordinaryTowerValue += result.amount;
          while (ordinaryTowerValue >= 150) {
            ordinaryTowerValue -= 150;
            experiment.requestTower();
          }
          break;
      }
      appendLog(`星仪奖格 · ${result.label}`);
    },
    onMechanism: ({ game, label }) => {
      void audio.play('reveal');
      panel.report('配重就位', label + ' · 开启', game);
      appendLog('配重天秤 · ' + label + ' 开启');
    },
    onExpedition: (game, amount, multiplier) => {
      miniCooldown = MINI_DRAW_INTERVAL;
      panel.report(EXPEDITIONS[game] + (multiplier === 2 ? ' ×2' : ''), amount, 'star');
      experiment.cabinet.screen.showTripResult(game, amount);
      playPrize(amount >= 200);
      experiment.awardBalls(amount);
      appendLog(`${EXPEDITIONS[game]}${multiplier === 2 ? ' ×2' : ''} · WIN ${amount} 球`);
    },
    onTrialPrize: (title, amount) => {
      if (title === FORGE.name) {
        miniCooldown = MINI_DRAW_INTERVAL;
        return startPayout({id:'forge',amount});
      }
      panel.report(title, amount, title === '星炉补给' ? 'forge' : title.startsWith('星泉') ? 'waterfall' : 'maze');
      miniCooldown = MINI_DRAW_INTERVAL;
      playPrize(amount >= 200 && title !== '星炉补给');
      experiment.awardBalls(amount);
      appendLog(`${title} · WIN ${amount} 球 · 上轨待发`);
    },
    onJackpotTower: (reward) => {
      startPayout({id:'star',tower:reward});
    },
    onPrize: (payout, jackpot) => {
      if (jackpot) return startPayout({id:'ember',amount:payout});
      panel.report('余烬补给', payout, 'ember');
      playPrize(false);
      experiment.cabinet.screen.win('余烬补给', payout);
      experiment.awardBalls(payout);
    },
    onReport: (message) => {
      qualificationReport = message;
      appendLog(`JPC · ${message}`);
    },
  });

  let lastTenth = -1;
  let resumingPage = false;
  function showBowlLaunch() {
    const left = jpc.releaseRemaining;
    const hide = left <= 0 || cabinetPaused || experiment.cabinet.screen.drawHeld;
    if (bowlLaunch.hidden !== hide) bowlLaunch.hidden = hide;
    if (hide) { lastTenth = -1; return; }
    const tenth = Math.ceil(left * 10);
    if (tenth === lastTenth) return;
    lastTenth = tenth;
    setReadout('bowl-seconds', (tenth / 10).toFixed(1));
    bowlLaunch.style.setProperty('--remaining', String(left / jpc.releaseWindow));
  }

  bowlLaunch.addEventListener('click', () => {
    if (!cabinetPaused && !document.hidden && jpc.releaseBall()) showBowlLaunch();
  });

  function beginChest(result: SupplyReward) {
    void audio.play('charge');
    experiment.cabinet.screen.showSupply(result);
  }

  function issueSpecial(kind: Extract<SupplyReward, string>) {
    if (kind === 'wheel') wheelBallsOutstanding++;
    if (kind === 'balance') balanceBallsOutstanding++;
    experiment.awardMiniGameBall(kind);
  }

  function deliverSupply(result: SupplyReward) {
    void audio.play('reveal');
    panel.report('炉芯补给', typeof result === 'string' ? MINI_GAME_BALLS[result].label : result, supplyIcon(result));
    experiment.cabinet.screen.show.celebrate();
    if (typeof result === 'string') {
      issueSpecial(result);
      reportEnergyDraw(`炉芯送出${MINI_GAME_BALLS[result].label} · 推到正面激活`, result);
    } else {
      experiment.awardBalls(result);
      reportEnergyDraw(`炉芯补给 · ${result} 球从上轨发放`, result);
    }
  }

  function startPayout(award: JackpotAward) {
    experiment.launchJackpot(award);
    syncPayout();
  }

  function syncPayout() {
    const payout = experiment.payout;
    if (playing !== payout) {
      playing = payout;
      inFinale = false;
      showSoundSetting();
      element('jp-strip').hidden = true;
      updateAccount();
      if (payout) {
        element('lift-plate').hidden = true;
        const { id, amount } = payout;
        element<HTMLImageElement>('jp-crest').src = rewardIcons[id==='star' ? 'starTrack' : id];
        setReadout('jp-total','WIN ' + amount.toLocaleString('en-US'));
        setReadout('jp-chapter',payout.chapter);
        panel.jackpot(id, amount, experiment.impactPoint(id));
        playPrize(true);
        appendLog(`${jackpotNames[id]} · WIN ${amount} 球 · 抽选暂停`);
      }
    }
    if (payout && payout.elapsed>=1.28 && element('jp-strip').hidden) element('jp-strip').hidden = false;
    if (payout?.finale && !inFinale) {
      inFinale = true;
      experiment.cabinet.screen.show.celebrate();
      panel.impact({x:0.5,y:0.56});
      void audio.play('grand');
    }
  }

  function playPrize(grand: boolean) {
    experiment.cabinet.screen.show.celebrate(grand);
    void audio.play(grand ? 'grand' : 'award');
  }

  function reportEnergyDraw(message: string, reward?: SupplyReward): void {
    energyResult.textContent = message;
    if (reward !== undefined) {
      const icon = document.createElement('img');
      icon.alt = '';
      icon.src = rewardIcons[supplyIcon(reward)];
      icon.className = 'supply-icon';
      energyResult.prepend(icon);
    }
    experiment.cabinet.screen.setEnergyResult(message);
    if (message) appendLog(message);
  }

  function clearPending(): void {
    stopTour();
    panel.clear();
    element('jp-strip').hidden = true;
    element('lift-plate').hidden = true;
    experiment.cabinet.screen.drawHeld = false;
    experiment.cabinet.screen.show.lifting = false;
    experiment.cabinet.screen.story.clear();
    experiment.follow('play');
    schedule = new DrawSchedule();
    qualificationSource = undefined;
    vault.reset();
    experiment.cabinet.screen.frontDrop.clear();
    experiment.cabinet.screen.clearCredit();
    wheelBallsOutstanding = 0;
    balanceBallsOutstanding = 0;
    pendingWheels = 0;
    reportEnergyDraw('');
    testPending = 0;
    retryTestBall = false;
    expeditions = 0;
    balanceStock = 0;
    ordinaryTowerValue = 0;
    account.queued = 0;
    updateAccount();
    chargeRandom = new SeededRandom(EXPERIMENT_CONFIG.seed);
  }

  function showCharge(value: number, cooldown = 0): void {
    if (chargeMeter.value !== value) {
      chargeMeter.value = value;
      chargeCount.textContent = `${value} / ${MINI_DRAW_CHARGE}`;
      chargeSlots.forEach((slot, index) => slot.classList.toggle('filled', index < value));
    }
    if (shownCooldown !== cooldown) {
      shownCooldown = cooldown;
      chargeHint.textContent = cooldown ? `星盘复位中 · ${cooldown} 秒后可再抽，炉芯继续蓄能。` : chargeInstructions;
    }
    experiment.cabinet.screen.setCharge(value, cooldown);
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

  const shape = element<HTMLSelectElement>('piece-shape');
  shape.value = 'sphere';
  shape.addEventListener('change', () => {
    const selection = (['mixed', ...PIECE_SHAPES] as const).find((value) => value === shape.value);
    if (selection) experiment.setShape(selection);
  });
  const debug = element<HTMLInputElement>('debug-lines');
  debug.addEventListener('change', () => experiment.setDebugVisible(debug.checked));
  // Direct draw and payout tests can change the table too. A purely visual
  // repair tour leaves all three original beds available.
  document.querySelectorAll<HTMLButtonElement>(
    '#test-picks button:not(#test-restore), .machine-trials button[id], #qualify, #ball-tower, #test-shows button',
  ).forEach(button => button.addEventListener('click', sitDown, { capture:true }));
  element('ball-tower').addEventListener('click', () => experiment.requestTower());
  element('test-classic').addEventListener('click', () => { if (!stressMode) jpc.previewChallenge('ember',true); });
  for (const id of ['ember', 'star'] as const) {
    element('test-' + id).addEventListener('click', () => { if (!stressMode) jpc.previewChallenge(id); });
  }
  testTower.addEventListener('click', () => {
    if (!trialBlocked()) startPayout({id:'star', tower:{kind:'jackpot', shape:'cylinder', payout:STAR_TOWER_RELEASE_BALLS}});
  });
  testPayout.addEventListener('click', () => {
    if (!trialBlocked()) startPayout({id:'ember', amount:EMBER_JACKPOT});
  });
  testForgePayout.addEventListener('click', () => {
    if (!trialBlocked()) startPayout({id:'forge', amount:1200});
  });
  element('tests').addEventListener('click', event => {
    if (experiment.payout && (event.target as Element).closest('#test-picks, #test-shows, #qualify, #ball-tower')) {
      event.stopImmediatePropagation();
    }
  }, true);
  function stopAutoFeed(): void {
    if (!experiment.autoFeeding) return;
    account.queued -= experiment.stopAutoFeed();
    updateAccount();
  }

  autoButton.addEventListener('click', () => {
    if (experiment.autoFeeding) stopAutoFeed();
    else if (!stressMode) {
      sitDown();
      experiment.startAutoFeed(reservePlayerBatch);
    }
  });
  drive.addEventListener('click', () => {
    sitDown();
    stopAutoFeed();
    experiment.toggleDrive();
  });
  resume.addEventListener('click', () => experiment.togglePause());
  pause.addEventListener('click', () => experiment.togglePause());
  topUp.addEventListener('click', () => {
    account.record('topUps', BALL_TOP_UP);
    updateAccount();
    appendLog(`免费补球 · +${BALL_TOP_UP} 球`);
  });
  feedCount.addEventListener('change', updateAccount);
  function reservePlayerBatch(): number {
    const count = Number(feedCount.value);
    if (stressMode || experiment.payout || !account.reserve(count)) return 0;
    updateAccount();
    return count;
  }

  for (const side of ['left', 'right'] as const) {
    spawnButtons[side].addEventListener('click', () => {
      const count = reservePlayerBatch();
      if (count) {
        sitDown();
        experiment.spawnBatch(side, count);
      }
    });
  }
  updateAccount();
  function resetTable(opening: Opening) {
    if (typeof opening === 'string') seats.close(true);
    qualificationReport = '';
    miniCharge = 0;
    miniCooldown = 0;
    stressMode = false;
    clearPending();
    showCharge(0);
    jpc.reset();
    showBowlLaunch();
    experiment.cabinet.setDisplay('寻找探索球', '将蓝球推向正面');
    if (typeof opening === 'object') {
      balanceBallsOutstanding = opening.targets.filter(t=>t.kind === 'balance').length;
      setLogNote(seats.number + ' 号台 · 存量 ' + (opening.balls.length + opening.targets.length) + ' 球' +
        (opening.tower ? ' · 另有普通金塔' : ''));
    } else setLogNote(opening === 'dense' ? '千球开局 · 启动推块或自动投球，推出蓝色探索球。' : '星仪已复位，推台已恢复开局布置。');
    experiment.reset(opening);
  }
  element('hall-reset').addEventListener('click', () => seats.deal());
  element('reset').addEventListener('click', () => resetTable('standard'));
  element('dense-reset').addEventListener('click', () => resetTable('dense'));
  const beginStress = (): void => {
    seats.close(true);
    stressMode = true;
    miniCharge = 0;
    miniCooldown = 0;
    clearPending();
    showCharge(0);
    jpc.reset();
    showBowlLaunch();
  };
  element('stress-test').addEventListener('click', () => {
    beginStress();
    setLogNote('已预装开局球群，继续分段投放至千颗。');
    experiment.startStress();
  });
  for (const count of [600, 1000, 3000] as const) {
    element(`crowd-${count}`).addEventListener('click', () => {
      beginStress();
      setLogNote(`同时建立 ${count} 颗实体球，观察实际同屏量和物理步耗时。`);
      experiment.startCrowdStress(count);
    });
  }
  function trialBlocked() {
    return stressMode || cabinetPaused || experiment.cabinet.screen.drawHeld || !jpc.idle || vault.opening || experiment.cabinet.screen.revealingPrize;
  }
  for (const { id, button } of trials) {
    button.addEventListener('click', () => {
      if (trialBlocked()) return;
      if (id === 'forge') jpc.previewForge();
      else if (id === 'waterfall') jpc.previewWaterfall();
      else jpc.previewTide();
    });
  }
  element('test-balance').addEventListener('click', () => {
    if (!stressMode && jpc.idle) jpc.open('balance');
  });
  element('test-triple').addEventListener('click', () => {
    if (!stressMode && jpc.idle) jpc.open('mini', 3, rhythm.band);
  });
  element('test-ring').addEventListener('click', () => {
    if (!stressMode && jpc.idle) jpc.open('mini', 1, rhythm.band);
  });
  for (const game of ['bridge', 'resonance'] as const) {
    element('test-' + game).addEventListener('click', () => {
      if (!stressMode && jpc.idle) jpc.open(game, 1, rhythm.band);
    });
  }
  element('test-double').addEventListener('click', () => {
    if (!stressMode && jpc.idle) jpc.previewDouble();
  });
  element('test-chest').addEventListener('click', () => {
    if (stressMode || vault.opening) return;
    vault.add(energyDraw(randomRoll(), rhythm.band));
    appendLog('测试开箱 · 使用当前补给表，发放实体奖球');
  });
  qualify.addEventListener('click', () => { qualificationReport = ''; experiment.requestQualification(); });
  const onVisibilityChange = () => {
    quality.resetSample();
    audio.setPaused(cabinetPaused || document.hidden);
    if (document.hidden) stopAutoFeed();
    else resumingPage = true;
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', (event) => {
    stopAutoFeed();
    if (event.persisted) return;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    document.removeEventListener('click', unlockAudio, true);
    audio.dispose();
    jpc.reset();
    showBowlLaunch();
    experiment.dispose();
  });

  const params = new URLSearchParams(location.search);
  const preset = params.get('opening');
  if (preset === '1000') resetTable('dense');
  else if (preset === '240') {
    setLogNote('启动推块，再从左轨或右轨投球。');
    experiment.cabinet.setDisplay('寻找探索球', '将蓝球推向正面');
  } else seats.deal(hallSeed(params), Number(params.get('seat')) - 1);
  experiment.start();
  loading.classList.add('loading--hidden');
}

boot().catch((error: unknown) => {
  console.error(error);
  loading.classList.add('loading--failed');
  const message = loading.querySelector('p');
  if (message) message.textContent = '物理核心启动失败，请查看控制台。';
});
