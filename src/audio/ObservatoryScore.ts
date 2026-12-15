import type { ShowMode } from '../art/CabinetShow';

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

export class ObservatoryScore {
  private next = 0;
  private step = 0;
  private readonly bus: GainNode;
  private playing = false;

  constructor(private readonly ctx: AudioContext) {
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(ctx.destination);
  }

  setPlaying(value: boolean) {
    if (value === this.playing) return;
    this.playing = value;
    this.bus.gain.setTargetAtTime(value ? 0.12 : 0, this.ctx.currentTime, value ? 0.15 : 0.018);
  }

  private note(midi: number, level: number, decay: number, type: OscillatorType, attack = 0.008) {
    const source = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    source.type = type;
    source.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    gain.gain.setValueAtTime(0, this.next);
    gain.gain.linearRampToValueAtTime(level, this.next + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, this.next + decay);
    source.connect(gain);
    gain.connect(this.bus);
    source.start(this.next);
    source.stop(this.next + decay);
  }

  tick(mode: ShowMode) {
    if (!this.playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.015;
    // Schedule on the audio clock, skipping missed time after backgrounding.
    while (this.next < now + 0.22) {
      const bar = Math.floor(this.step / 8);
      const beat = this.step % 8;
      const chord = chords[bar]!;
      const lead = melody[bar]![beat]!;
      const challenge = mode === 'ember' || mode === 'star';
      const rolling = challenge || mode === 'rim' || mode === 'draw';
      if (beat === 0) {
        this.note(chord[0], 0.39, 2.3, 'triangle', 0.04);
        for (const pitch of chord.slice(1)) this.note(pitch, 0.085, 2.6, 'sine', 0.35);
      }
      if (lead && mode !== 'locked' && mode !== 'grand') {
        this.note(lead, 0.18, 1.15, 'sine');
        this.note(lead + 12, 0.044, 0.32, 'sine');
      }
      if (rolling) {
        this.note(chord[1 + beat % 3]!, 0.095, 0.38, 'triangle');
        if (beat === 4 || (challenge && beat % 2 === 0)) this.note(chord[0] + 12, 0.21, 0.36, 'triangle');
        if (mode === 'star' && beat % 2) this.note(chord[2] + 24, 0.058, 0.37, 'sine');
        if (mode === 'ember' && beat % 2 === 0) this.note(35, 0.38, 0.19, 'sine');
      }
      this.step = (this.step + 1) % (8 * chords.length);
      this.next += 30 / (challenge ? 124 : rolling ? 112 : 92);
    }
  }
}
