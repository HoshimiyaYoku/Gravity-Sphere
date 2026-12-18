import { MetalFoley } from './MetalFoley';
import award from './clips/award.wav';
import collect from './clips/catch.wav';
import charge from './clips/charge.wav';
import sector from './clips/sector.wav';
import rail from './clips/rail.wav';
import reveal from './clips/reveal.wav';
import spark from './clips/spark.wav';
import launch from './clips/launch.wav';
import rim from './clips/rim.wav';
import lock from './clips/lock.wav';
import cascade from './clips/cascade.wav';
import grand from './clips/grand.wav';
import { ObservatoryScore } from './ObservatoryScore';
import type { JackpotId } from '../config/jackpot';
import type { ShowMode } from '../art/CabinetShow';

const clips = {
  spark: { url: spark, spacing: 180 },
  launch: { url: launch, spacing: 500 },
  rim: { url: rim, spacing: 800 },
  lock: { url: lock, spacing: 350 },
  cascade: { url: cascade, spacing: 700 },
  grand: { url: grand, spacing: 2000 },
  sector: { url: sector, spacing: 45 },
  rail: { url: rail, spacing: 75 },
  catch: { url: collect, spacing: 130 },
  charge: { url: charge, spacing: 400 },
  reveal: { url: reveal, spacing: 460 },
  award: { url: award, spacing: 760 },
};
type Cue = keyof typeof clips;
const muteKey = 'gravity-sphere:muted';
const musicKey = 'gravity-sphere:music';
const mixKey = 'gravity-sphere:music-volume';
const volume = 0.34;

export class CabinetAudio {
  readonly supported = typeof window.AudioContext === 'function';
  muted = false;
  music = true;
  musicVolume = 70;
  private paused = false;
  private metal?:MetalFoley;
  private score?: ObservatoryScore;
  private context?: AudioContext;
  private output?: GainNode;
  private resuming?: Promise<void>;
  private buffers = new Map<Cue, AudioBuffer>();
  private loading = new Set<Cue>();
  private nextAllowed = new Map<Cue, number>();

  constructor(private readonly storage?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      this.muted = storage?.getItem(muteKey) === 'true';
      const savedMix = storage?.getItem(mixKey);
      if (savedMix != null && /^([0-9]{1,2}|100)$/.test(savedMix)) this.musicVolume = Number(savedMix);
      const saved = storage?.getItem(musicKey);
      this.music = saved == null ? !this.muted : saved === 'true';
    } catch { /* Session setting still works. */ }
  }

  // Call from a user gesture so mobile browsers can activate their audio device.
  unlock(): void {
    if (!this.supported || (this.muted && !this.music)) return;
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.output = this.context.createGain();
        this.output.connect(this.context.destination);
        this.score = new ObservatoryScore(this.context);
        this.metal = new MetalFoley(this.context,this.output);
        this.score.setVolume(this.musicVolume / 100);
        this.updateMix();
      }
      if (this.context.state !== 'running' && !this.resuming) {
        this.resuming = this.context.resume().catch(() => {}).finally(() => { this.resuming = undefined; });
      }
    } catch { /* The cabinet also runs without an audio device. */ }
  }

  toggleMute(): void {
    this.muted = !this.muted;
    try {
      this.storage?.setItem(muteKey, String(this.muted));
      this.storage?.setItem(musicKey, String(this.music));
    } catch { /* Storage is optional. */ }
    if (!this.muted) this.unlock();
    this.updateMix();
  }

  setMusicVolume(percent: number) {
    if (!Number.isFinite(percent)) return;
    this.musicVolume = Math.max(0,Math.min(100,Math.round(percent)));
    this.score?.setVolume(this.musicVolume / 100);
    try { this.storage?.setItem(mixKey, String(this.musicVolume)); } catch { /* Session only. */ }
  }

  toggleMusic(): void {
    this.music = !this.music;
    try { this.storage?.setItem(musicKey, String(this.music)); } catch { /* Session setting still works. */ }
    if (this.music) this.unlock();
    this.updateMix();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.updateMix();
  }

  private updateMix(): void {
    if (!this.context) return;
    this.output?.gain.setTargetAtTime(this.muted || this.paused ? 0 : volume, this.context.currentTime, 0.008);
    this.score?.setPlaying(this.music && !this.paused);
  }

  preview(mode?: ShowMode) { this.score?.preview(mode); }

  tick(mode: ShowMode, braking = false, jackpot?: JackpotId) {
    return this.score?.tick(mode, braking, jackpot);
  }

  impact(kind:Parameters<MetalFoley['play']>[0]) {
    if (this.context?.state==='running' && !this.muted && !this.paused && !document.hidden) this.metal?.play(kind);
  }

  async play(cue: Cue): Promise<void> {
    const ctx = this.context;
    const output = this.output;
    const now = performance.now();
    if (!ctx || !output || this.muted || this.paused || document.hidden || this.loading.has(cue)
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
      if (ctx.state !== 'running' || this.muted || this.paused || document.hidden || performance.now() - now > 400) return;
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
