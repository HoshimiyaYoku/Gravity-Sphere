import { afterEach, expect, it, vi } from 'vitest';
import { CabinetAudio } from './CabinetAudio';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function fixture() {
  const start = vi.fn();
  const decode = vi.fn(async () => ({}));
  const fetchClip = vi.fn(async () => new Response(new Uint8Array(8)));
  class Device {
    state = 'running';
    currentTime = 1;
    decodeAudioData = decode;
    createGain() { return { gain: { setTargetAtTime() {} }, connect() {} }; }
    createBufferSource() { return { connect() {}, start }; }
  }
  vi.stubGlobal('AudioContext', Device);
  vi.stubGlobal('window', { AudioContext: Device });
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('fetch', fetchClip);
  return { start, fetchClip, decode };
}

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
