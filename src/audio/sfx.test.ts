import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const sounds = ['click', 'coin', 'pocket', 'wheelTick', 'jackpotFanfare', 'chargeTick', 'towerFall', 'error'] as const;

const parameter = () => ({
  setValueAtTime: vi.fn<(value: number, time: number) => void>(),
  linearRampToValueAtTime: vi.fn<(value: number, time: number) => void>(),
  exponentialRampToValueAtTime: vi.fn<(value: number, time: number) => void>(),
});

function oscillator() {
  return {
    type: '', frequency: parameter(), connect: vi.fn(), disconnect: vi.fn(),
    start: vi.fn<(time: number) => void>(), stop: vi.fn<(time?: number) => void>(),
    onended: () => {},
  };
}

function browser(active = true) {
  const activation = { isActive: active };
  const audio = {
    state: 'running', currentTime: 17, destination: {}, resume: vi.fn<() => Promise<void>>(),
    createOscillator: vi.fn(oscillator),
    createGain: vi.fn(() => ({ gain: parameter(), connect: vi.fn(), disconnect: vi.fn() })),
  };
  const AudioContext = vi.fn(function () { return audio; });
  vi.stubGlobal('window', { AudioContext, navigator: { userActivation: activation } });
  return { audio, activation, AudioContext };
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it('every public function is safe in Node, including mute and hook teardown', async () => {
  const sfx = await import('./sfx');
  expect(typeof window).toBe('undefined');
  expect(sfx.isMuted()).toBe(false);
  for (const sound of sounds) expect(sfx[sound]).not.toThrow();
  for (const muted of [true, true, false]) {
    sfx.setMuted(muted);
    expect(sfx.isMuted()).toBe(muted);
  }
  expect(sfx.attachClickSounds(new EventTarget() as HTMLElement)).not.toThrow();
});

it('stays silent if context creation fails or the browser lacks Web Audio', async () => {
  const { AudioContext } = browser();
  AudioContext.mockImplementation(() => { throw new Error('audio unavailable'); });
  const sfx = await import('./sfx');
  for (const sound of sounds) expect(sfx[sound]).not.toThrow();
  expect(AudioContext).toHaveBeenCalled();
  vi.stubGlobal('window', { navigator: { userActivation: { isActive: true } } });
  for (const sound of sounds) expect(sfx[sound]).not.toThrow();
  expect(sfx.attachClickSounds(new EventTarget() as HTMLElement)).not.toThrow();
});

it('waits for a gesture and reuses the unlocked context for subsequent game cues', async () => {
  const { audio, activation, AudioContext } = browser(false);
  const sfx = await import('./sfx');
  sfx.towerFall();
  expect(AudioContext).not.toHaveBeenCalled();
  activation.isActive = true;
  sfx.click();
  activation.isActive = false;
  sfx.coin();
  expect(AudioContext).toHaveBeenCalledTimes(1);
  expect(audio.createOscillator).toHaveBeenCalledTimes(3);
});

it('the optional hook accepts a trusted click inside an enabled button and can detach', async () => {
  const { audio } = browser(false);
  const button = { matches: vi.fn(() => false) };
  class Target {
    closest = vi.fn((_selector: string): typeof button | null => null);
  }
  vi.stubGlobal('Element', Target);
  const root = {
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
    contains: vi.fn((element) => element === button),
  };
  const sfx = await import('./sfx');
  const detach = sfx.attachClickSounds(root as unknown as HTMLElement);
  const [eventName, listener] = root.addEventListener.mock.calls[0]!;
  expect(eventName).toBe('click');
  const target = new Target();
  listener({ target, isTrusted: true });
  target.closest.mockReturnValue(button);
  listener({ target, isTrusted: false });
  button.matches.mockReturnValueOnce(true);
  listener({ target, isTrusted: true });
  expect(audio.createOscillator).not.toHaveBeenCalled();
  listener({ target, isTrusted: true });
  expect(target.closest).toHaveBeenCalledWith('button');
  expect(audio.createOscillator).toHaveBeenCalledOnce();
  detach();
  expect(root.removeEventListener).toHaveBeenCalledWith('click', listener);
});

it.each(sounds)('%s schedules audible pitches with a short attack and a bounded release', async (sound) => {
  const { audio } = browser();
  (await import('./sfx'))[sound]();
  const voices = audio.createOscillator.mock.results;
  expect(voices.length).toBeGreaterThan(0);
  for (const [index, { value: voice }] of voices.entries()) {
    const envelope = audio.createGain.mock.results[index]!.value;
    const start = voice.start.mock.calls[0]![0];
    const end = voice.stop.mock.calls[0]![0]!;
    expect(start).toBeGreaterThanOrEqual(audio.currentTime);
    expect(end).toBeGreaterThan(start);
    expect(end - audio.currentTime).toBeLessThanOrEqual(sound === 'jackpotFanfare' ? 2 : 1.2);
    const [pitch, pitchTime] = voice.frequency.setValueAtTime.mock.calls[0]!;
    expect(pitch).toBeGreaterThan(20);
    expect(pitch).toBeLessThan(20000);
    expect(pitchTime).toBe(start);
    const [peak, attack] = envelope.gain.linearRampToValueAtTime.mock.calls[0]!;
    expect(peak).toBeGreaterThan(0.0001);
    expect(peak).toBeLessThan(1);
    expect(attack - start).toBeCloseTo(Math.min(0.008, (end - start) / 5), 6);
    expect(envelope.gain.setValueAtTime).toHaveBeenCalledWith(0, start);
    expect(envelope.gain.exponentialRampToValueAtTime).toHaveBeenCalledWith(0.0001, end);
    expect(voice.connect).toHaveBeenCalledWith(envelope);
    expect(envelope.connect).toHaveBeenCalledWith(audio.destination);
    voice.onended();
    expect(voice.disconnect).toHaveBeenCalledOnce();
    expect(envelope.disconnect).toHaveBeenCalledOnce();
  }
});

it('raises the charge ping and drops the pitch of each tower impact', async () => {
  const { audio } = browser();
  const sfx = await import('./sfx');
  sfx.chargeTick();
  sfx.towerFall();
  for (const [index, { value: voice }] of audio.createOscillator.mock.results.entries()) {
    const [from] = voice.frequency.setValueAtTime.mock.calls[0]!;
    const [to, time] = voice.frequency.exponentialRampToValueAtTime.mock.calls[0]!;
    expect(time).toBe(voice.stop.mock.calls[0]![0]);
    if (index === 0) expect(to).toBeGreaterThan(from);
    else expect(to).toBeLessThan(from);
  }
});

it('mute cancels future fanfare notes and suppresses new voices until unmuted', async () => {
  const { audio } = browser();
  const sfx = await import('./sfx');
  sfx.jackpotFanfare();
  const count = audio.createOscillator.mock.calls.length;
  expect(count).toBeGreaterThan(1);
  sfx.setMuted(true);
  for (const { value } of audio.createOscillator.mock.results) expect(value.stop).toHaveBeenLastCalledWith();
  sfx.coin();
  expect(audio.createOscillator).toHaveBeenCalledTimes(count);
  sfx.setMuted(false);
  sfx.click();
  expect(audio.createOscillator).toHaveBeenCalledTimes(count + 1);
});

it('recovers from denied resume and drops a pending cue if muted before resume completes', async () => {
  const { audio } = browser();
  audio.state = 'suspended';
  audio.resume.mockRejectedValueOnce(new Error('audio suspended'));
  const sfx = await import('./sfx');
  sfx.click();
  await Promise.resolve();
  expect(audio.createOscillator).not.toHaveBeenCalled();
  audio.resume.mockImplementation(async () => { audio.state = 'running'; });
  sfx.coin();
  sfx.setMuted(true);
  sfx.setMuted(false);
  await Promise.resolve();
  expect(audio.createOscillator).not.toHaveBeenCalled();
  sfx.click();
  expect(audio.createOscillator).toHaveBeenCalledOnce();
});

it('plays the first cue after a successful gesture-driven resume', async () => {
  const { audio } = browser();
  audio.state = 'suspended';
  audio.resume.mockImplementation(async () => { audio.state = 'running'; });
  const sfx = await import('./sfx');
  sfx.click();
  expect(audio.resume).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect(audio.createOscillator).toHaveBeenCalledOnce();
});
