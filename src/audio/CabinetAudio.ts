import award from './clips/award.wav';
import collect from './clips/catch.wav';
import charge from './clips/charge.wav';
import impact from './clips/impact.wav';
import rail from './clips/rail.wav';
import reveal from './clips/reveal.wav';

const clips = {
  impact: { url: impact, spacing: 150 },
  rail: { url: rail, spacing: 75 },
  catch: { url: collect, spacing: 130 },
  charge: { url: charge, spacing: 400 },
  reveal: { url: reveal, spacing: 460 },
  award: { url: award, spacing: 760 },
};
type Cue = keyof typeof clips;
const muteKey = 'gravity-sphere:muted';
const volume = 0.34;

export class CabinetAudio {
  readonly supported = typeof window.AudioContext === 'function';
  muted = false;
  private context?: AudioContext;
  private output?: GainNode;
  private resuming?: Promise<void>;
  private buffers = new Map<Cue, AudioBuffer>();
  private loading = new Set<Cue>();
  private nextAllowed = new Map<Cue, number>();

  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    try { this.muted = storage?.getItem(muteKey) === 'true'; } catch { /* Session setting still works. */ }
  }

  // Call from a user gesture so mobile browsers can activate their audio device.
  unlock(): void {
    if (!this.supported || this.muted) return;
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = this.context.createGain();
        this.output.gain.value = volume;
        this.output.connect(this.context.destination);
      }
      if (this.context.state !== 'running' && !this.resuming) {
        this.resuming = this.context.resume().catch(() => {}).finally(() => { this.resuming = undefined; });
      }
    } catch { /* The cabinet also runs without an audio device. */ }
  }

  toggleMute(): void {
    this.muted = !this.muted;
    try { this.storage?.setItem(muteKey, String(this.muted)); } catch { /* Storage is optional. */ }
    if (!this.muted) this.unlock();
    if (this.context) this.output?.gain.setTargetAtTime(this.muted ? 0 : volume, this.context.currentTime, 0.008);
  }

  async play(cue: Cue): Promise<void> {
    const ctx = this.context;
    const output = this.output;
    const now = performance.now();
    if (!ctx || !output || this.muted || document.hidden || this.loading.has(cue)
      || now < (this.nextAllowed.get(cue) ?? 0) || (ctx.state !== 'running' && !this.resuming)) return;
    try {
      let buffer = this.buffers.get(cue);
      if (!buffer) {
        this.loading.add(cue);
        const response = await fetch(clips[cue].url);
        if (!response.ok) throw new Error('Missing cabinet sound');
        buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        this.buffers.set(cue, buffer);
        if (this.resuming) await this.resuming;
      }
      if (ctx.state !== 'running' || this.muted || document.hidden || performance.now() - now > 400) return;
      this.nextAllowed.set(cue, performance.now() + clips[cue].spacing);
      const voice = ctx.createBufferSource();
      voice.buffer = buffer;
      voice.connect(output);
      voice.onended = () => voice.disconnect();
      voice.start();
    } catch {
      this.nextAllowed.set(cue, performance.now() + 5000);
    } finally {
      this.loading.delete(cue);
    }
  }

  dispose(): void {
    void this.context?.close().catch(() => {});
    this.buffers.clear();
  }
}
