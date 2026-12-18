import { afterEach, expect, it, vi } from 'vitest';
import { CabinetAudio } from './CabinetAudio';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function fixture() {
  const start = vi.fn();
  const drum = vi.fn();
  const note = vi.fn();
  const decode = vi.fn(async () => ({}));
  const fetchClip = vi.fn(async () => new Response(new Uint8Array(8)));
  class Device {
    state = 'running';
    currentTime = 1;
    decodeAudioData = decode;
    createDelay() { return { delayTime: { value: 0 }, connect() {} }; }
    createStereoPanner() { return { pan: { value: 0 }, connect() {} }; }
    createGain() {
      return { gain: { setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
    createOscillator() { return { frequency: { value: 0 }, start: note, stop() {}, connect() {}, setPeriodicWave() {} }; }
    createPeriodicWave() { return {}; }
    createBuffer(_: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
    createBufferSource() {
      return { buffer: null, playbackRate:{value:1}, connect() {}, start(at?: number) { if (at === undefined) start(); else drum(at); } };
    }
  }
  vi.stubGlobal('AudioContext', Device);
  vi.stubGlobal('window', { AudioContext: Device });
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('fetch', fetchClip);
  return { start, note, drum, fetchClip, decode };
}

it('keeps music independent of effects and schedules nothing while paused', async () => {
  const { start, note, drum } = fixture();
  const saved = new Map<string, string>();
  const storage = { setItem: (k: string, v: string) => saved.set(k, v), getItem: (k: string) => saved.get(k) ?? null };
  const cabinet = new CabinetAudio(storage);
  cabinet.unlock();
  cabinet.toggleMute();
  cabinet.setPaused(true);
  cabinet.tick('star');
  expect(note).not.toHaveBeenCalled();
  expect(drum).not.toHaveBeenCalled();
  cabinet.setPaused(false);
  cabinet.tick('star');
  expect(note).toHaveBeenCalled();
  expect(drum).toHaveBeenCalled();
  await cabinet.play('rim');
  expect(start).not.toHaveBeenCalled();
  expect(new CabinetAudio(storage)).toMatchObject({ muted: true, music: true });
  cabinet.toggleMusic();
  cabinet.toggleMute();
  await cabinet.play('lock');
  expect(start).toHaveBeenCalledOnce();
  expect(new CabinetAudio(storage)).toMatchObject({ muted: false, music: false });
});

it('coalesces a burst of front drops during loading and playback, and reuses the decoded clip', async () => {
  const { start, fetchClip, decode } = fixture();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const cabinet = new CabinetAudio();
  await cabinet.play('catch');
  expect(fetchClip).not.toHaveBeenCalled();
  cabinet.unlock();
  await Promise.all(Array.from({ length: 200 }, () => cabinet.play('catch')));
  clock.mockReturnValue(1050);
  await cabinet.play('catch');
  expect(start).toHaveBeenCalledTimes(1);
  clock.mockReturnValue(1200);
  await cabinet.play('catch');
  expect(start).toHaveBeenCalledTimes(2);
  expect(decode).toHaveBeenCalledTimes(1);
});

it('keeps a muted cabinet silent across reloads and can resume on demand', async () => {
  const { start } = fixture();
  const saved = new Map<string, string>();
  const storage = { setItem: (k: string, v: string) => saved.set(k, v), getItem: (k: string) => saved.get(k) ?? null };
  new CabinetAudio(storage).toggleMute();
  const cabinet = new CabinetAudio(storage);
  cabinet.unlock();
  await cabinet.play('rail');
  expect(start).not.toHaveBeenCalled();
  cabinet.toggleMute();
  await cabinet.play('rail');
  expect(start).toHaveBeenCalledOnce();
});

it('retains music level independently of the mute switches and omits the light pulse at zero', () => {
  fixture();
  const saved = new Map<string,string>();
  const storage = { getItem: (key:string) => saved.get(key) ?? null, setItem: (key:string,value:string) => saved.set(key,value) };
  const audio = new CabinetAudio(storage);
  audio.unlock();
  audio.setMusicVolume(17);
  expect(new CabinetAudio(storage).musicVolume).toBe(17);
  expect(audio.tick('lift')).toBeGreaterThanOrEqual(0);
  audio.setMusicVolume(0);
  expect(audio.tick('star')).toBeUndefined();
  expect(new CabinetAudio(storage)).toMatchObject({ muted:false, music:true, musicVolume:0 });
});

it('layers metal lip, tray and a limited shower while respecting the effects switch',()=>{
  const { drum }=fixture();
  const audio=new CabinetAudio();
  audio.unlock();
  audio.impact('lip');
  for(let n=0;n<400;n++) audio.impact('tray');
  expect(drum).toHaveBeenCalledTimes(3);
  audio.setPaused(true);
  audio.impact('tap');
  audio.setPaused(false);
  audio.toggleMute();
  audio.impact('strike');
  expect(drum).toHaveBeenCalledTimes(3);
});
