import type { ShowMode } from '../art/CabinetShow';
import { SeededRandom } from '../core/SeededRandom';

// Eight bars in D, with space for the mechanical sounds between phrases.
const chords = [
  [38, 57, 62, 66], [33, 57, 61, 64], [35, 54, 62, 66], [31, 55, 59, 62],
  [38, 54, 57, 64], [40, 55, 59, 64], [31, 55, 62, 66], [33, 52, 57, 61],
] as const;
const melody = [
  [74, 0, 0, 69, 76, 0, 78, 0], [76, 0, 73, 0, 0, 0, 69, 0],
  [71, 0, 74, 0, 78, 0, 81, 0], [79, 0, 0, 78, 74, 0, 0, 0],
  [69, 0, 74, 0, 76, 0, 0, 78], [79, 0, 76, 0, 71, 0, 0, 0],
  [74, 0, 71, 0, 69, 0, 67, 0], [69, 0, 0, 73, 76, 0, 0, 0],
];

// Eight-bar call and response over Bm – G – D – A, then the turnaround.
const pursuit = [
  [35, 54, 59, 62], [31, 55, 59, 62], [38, 54, 57, 62], [33, 52, 57, 61],
  [35, 54, 59, 62], [31, 55, 59, 62], [40, 55, 59, 64], [33, 57, 61, 64],
] as const;
const fanfare = [
  [71, 71, 78, 0, 76, 74, 71, 0], [67, 71, 74, 0, 79, 0, 78, 76],
  [74, 0, 69, 74, 78, 0, 81, 0], [76, 0, 0, 73, 69, 0, 73, 76],
  [78, 0, 78, 81, 83, 0, 81, 78], [79, 0, 78, 74, 71, 0, 74, 0],
  [76, 0, 71, 76, 79, 0, 83, 0], [81, 0, 76, 0, 73, 76, 78, 69],
];
const tempo = { draw: 132, rim: 148, ember: 160, star: 154, forge: 166 };
type DrawMode = keyof typeof tempo;
type Drum = 'kick' | 'snare' | 'hat' | 'crash';

// Render short drum samples only once. The noise source is independent of the draws.
function drumKit(ctx: AudioContext) {
  const random = new SeededRandom(91);
  const rate = 22050;
  function sample(duration: number, wave: (t: number, noise: number) => number) {
    const buffer = ctx.createBuffer(1, Math.ceil(rate * duration), rate);
    const data = buffer.getChannelData(0);
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      const noise = random.range(-1, 1);
      const fade = Math.min(1, i / 18, (data.length - i) / 96);
      data[i] = fade * wave(t, (noise - previous) / 2);
      previous = noise;
    }
    return buffer;
  }
  const tau = 2 * Math.PI;
  return {
    kick: sample(0.34, (t, n) => {
      const phase = tau * (54 * t + 3.8 * (1 - Math.exp(-45 * t)));
      return (Math.sin(phase) * 0.78 + Math.sin(phase * 2) * 0.2) * Math.exp(-13 * t) + n * 0.1 * Math.exp(-130 * t);
    }),
    snare: sample(0.26, (t, n) => 0.72 * n * Math.exp(-17 * t) + 0.32 * Math.sin(tau * 194 * t) * Math.exp(-28 * t)),
    hat: sample(0.09, (t, n) => n * Math.exp(-48 * t)),
    crash: sample(1.1, (t, n) => n * Math.exp(-4.4 * t)),
  };
}

export class ObservatoryScore {
  private next = 0;
  private step = 0;
  private readonly bus: GainNode;
  private playing = false;
  private readonly drums: Record<Drum, AudioBuffer>;
  private readonly brass: PeriodicWave;
  private lastMode: ShowMode = 'idle';

  constructor(private readonly ctx: AudioContext) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(ctx.destination);
    this.drums = drumKit(ctx);
    this.brass = ctx.createPeriodicWave(new Float32Array(8),
      new Float32Array([0, 1, 0.53, 0.33, 0.23, 0.11, 0.07, 0.03]));
  }

  setPlaying(value: boolean) {
    if (value === this.playing) return;
    this.playing = value;
    this.bus.gain.setTargetAtTime(value ? 0.12 : 0, this.ctx.currentTime, value ? 0.15 : 0.018);
  }

  private note(midi: number, level: number, decay: number, type: 'sine' | 'triangle' | 'brass', attack = 0.008, offset = 0) {
    const time = this.next + offset;
    const source = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (type === 'brass') source.setPeriodicWave(this.brass);
    else source.type = type;
    source.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + attack);
    if (type === 'brass') gain.gain.linearRampToValueAtTime(level * 0.69, time + decay * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    source.connect(gain);
    gain.connect(this.bus);
    source.start(time);
    source.stop(time + decay);
  }

  private drum(name: Drum, level: number, offset = 0) {
    const hit = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    hit.buffer = this.drums[name];
    hit.connect(gain);
    gain.connect(this.bus);
    hit.start(this.next + offset);
  }

  private drawBeat(mode: DrawMode, bar: number, beat: number, braking: boolean) {
    const jp = mode === 'ember' || mode === 'star' || mode === 'forge';
    const chord = pursuit[bar]!;
    const eighth = 30 / (tempo[mode] + (braking ? 8 : 0));
    const offbeat = beat % 2 === 1;
    if (!offbeat || (jp && beat === 5)) this.drum('kick', jp ? 0.85 : 0.68);
    if (beat === 2 || beat === 6) this.drum('snare', 0.65);
    if (offbeat) this.drum('hat', 0.28);
    if (bar % 4 === 0 && beat === 0) this.drum('crash', 0.32);
    if ((braking || bar % 4 === 3) && beat >= 6) {
      this.drum('snare', 0.36, eighth / 2);
      if (beat === 7) this.drum('snare', 0.48);
    }
    this.note(chord[0] + (offbeat ? 12 : 0), 0.34, 0.29, 'brass');
    const pitch = fanfare[bar]![beat]!;
    if (pitch) {
      const duration = fanfare[bar]![beat + 1] === 0 ? 2.7 : 1.34;
      this.note(pitch, jp ? 0.26 : 0.2, duration * eighth, 'brass', 0.021);
      if (jp) this.note(pitch - 12, 0.16, duration * eighth, 'triangle', 0.012);
    }
    if (mode === 'forge') {
      this.note(chord[1 + beat % 3]! + 12, offbeat ? 0.17 : 0.12, eighth * 0.74, 'triangle', 0.007, eighth / 2);
    }
    if (mode === 'ember' && !offbeat) {
      this.note(chord[1], 0.19, 0.23, 'brass');
      this.note(chord[3], 0.16, 0.23, 'brass');
    }
    if (mode === 'star' || mode === 'rim' || braking) {
      const octave = mode === 'star' ? 12 : 0;
      this.note(chord[1 + beat % 3]! + octave, 0.16, 0.36, 'triangle');
      this.note(chord[1 + (beat + 1) % 3]! + octave, 0.13, 0.33, 'triangle', 0.008, eighth / 2);
    }
    return eighth;
  }

  tick(mode: ShowMode, braking = false) {
    if (!this.playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.015;
    if (mode !== this.lastMode && (mode === 'draw' || mode === 'ember' || mode === 'star' || mode === 'forge')) this.step = 0;
    this.lastMode = mode;
    // Schedule on the audio clock, skipping missed time after backgrounding.
    while (this.next < now + 0.22) {
      const bar = Math.floor(this.step / 8);
      const beat = this.step % 8;
      this.step = (this.step + 1) % (8 * chords.length);
      if (mode === 'draw' || mode === 'rim' || mode === 'ember' || mode === 'star' || mode === 'forge') {
        this.next += this.drawBeat(mode, bar, beat, braking);
        continue;
      }
      const chord = chords[bar]!;
      const lead = melody[bar]![beat]!;
      if (beat === 0) {
        this.note(chord[0], 0.39, 2.3, 'triangle', 0.04);
        for (const pitch of chord.slice(1)) this.note(pitch, 0.085, 2.6, 'sine', 0.35);
      }
      if (lead && mode !== 'locked' && mode !== 'grand') {
        this.note(lead, 0.18, 1.15, 'sine');
        this.note(lead + 12, 0.044, 0.32, 'sine');
      }
      this.next += 30 / 92;
    }
  }
}
