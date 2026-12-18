import type { JackpotId } from '../config/jackpot';
import type { ShowMode } from '../art/CabinetShow';
import { SeededRandom } from '../core/SeededRandom';

import { PhraseClock, pulseDuration } from './Arrangements';

type Voice = 'sine' | 'triangle' | 'horn' | 'bow' | 'mallet' | 'neon' | 'quill';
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
  private readonly phrase = new PhraseClock();
  private audition?: { clock: PhraseClock; mode: ShowMode };
  private readonly bus: GainNode;
  private readonly dry: GainNode;
  private playing = false;
  private volume = 0.7;
  private readonly drums: Record<Drum, AudioBuffer>;
  private readonly waves: Record<'horn' | 'bow' | 'mallet' | 'neon' | 'quill', PeriodicWave>;
  private beatTime = 0;
  private period = 0.5;

  constructor(private readonly ctx: AudioContext) {
    this.dry = ctx.createGain();
    this.bus = ctx.createGain();
    this.dry.connect(this.bus);
    this.bus.gain.value = 0;
    this.bus.connect(ctx.destination);
    this.drums = drumKit(ctx);
    const wave = (...partials: number[]) =>
      ctx.createPeriodicWave(new Float32Array(partials.length + 1), new Float32Array([0,...partials]));
    this.waves = {
      horn: wave(1,0.66,0.42,0.25,0.17,0.1,0.07,0.04,0.01),
      bow: wave(1,0.31,0.18,0.17,0.05,0.09,0.03,0.04),
      neon: wave(1,0.43,0.29,0.21,0.12,0.075,0.062,0.043,0.022,0.011),
      quill: wave(1,0.49,0.32,0.18,0.19,0.06,0.03,0.017),
      mallet: wave(1,0.045,0.02,0.33,0,0,0.014,0,0,0.06),
    };
    // Two short, quiet reflections. No feedback or per-note delay chains.
    for (const [seconds, level, pan] of [[0.113,0.104,-0.58],[0.192,0.072,0.58]] as const) {
      const delay = ctx.createDelay(0.25);
      const reflection = ctx.createGain();
      const side = ctx.createStereoPanner();
      delay.delayTime.value = seconds;
      reflection.gain.value = level;
      side.pan.value = pan;
      this.dry.connect(delay);
      delay.connect(reflection);
      reflection.connect(side);
      side.connect(this.bus);
    }
  }

  setVolume(value: number) {
    this.volume = value;
    this.fade();
  }

  private fade() {
    this.bus.gain.setTargetAtTime(this.playing ? this.volume * 0.215 : 0,
      this.ctx.currentTime, this.playing ? 0.065 : 0.016);
  }

  setPlaying(value: boolean) {
    if (value === this.playing) return;
    this.playing = value;
    this.fade();
  }

  private note(midi: number, level: number, decay: number, type: Voice, attack = 0.008, offset = 0) {
    const time = this.next + offset;
    const source = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (type === 'sine' || type === 'triangle') source.type = type;
    else source.setPeriodicWave(this.waves[type]);
    source.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(level, time + attack);
    if (type === 'horn' || type === 'bow') gain.gain.linearRampToValueAtTime(level * 0.69, time + decay * 0.56);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    source.connect(gain);
    gain.connect(this.dry);
    source.start(time);
    source.stop(time + decay);
  }

  private drum(name: Drum, level: number, offset = 0) {
    const hit = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    hit.buffer = this.drums[name];
    hit.connect(gain);
    gain.connect(this.dry);
    hit.start(this.next + offset);
  }

  preview(mode?: ShowMode) {
    this.audition = mode && { clock: new PhraseClock(), mode };
  }

  private playStep(mode: ShowMode, braking: boolean, jackpot?: JackpotId) {
    const { bar, step, chord, line } = (this.audition?.clock ?? this.phrase).next(mode);
    const t = pulseDuration(mode, braking);
    const width = 2;
    const down = step % width === 0;
    const pitch = line[step]!;
    const duration = t * (line[step+1] === 0 ? 2.85 : 1.44);
    const bass = chord[0];
    const arp = (index: number) => chord[1 + index % 3]!;
    if (down) {
      this.beatTime = this.next;
      this.period = t * width;
    }
    if (mode === 'idle') {
      if (!step) {
        this.note(bass,0.32,t*7.4,'triangle',0.037);
        for(const n of chord.slice(1)) this.note(n+0.04,0.12,t*9,'bow',0.27);
      }
      if (step===3 || step===7) this.note(arp(step+bar),0.094,t*2.4,'quill');
      if (bar%16>=4) {
        if(step===0||step===5)this.drum('kick',0.32);
        if(step===4)this.drum('snare',0.14);
        if(step%2)this.drum('hat',0.095);
      }
      if (pitch) {
        const length=line[step+2]===0 && line[step+1]===0?t*4.8:duration;
        this.note(pitch,0.18,length,'mallet',0.009);
        this.note(pitch-0.034,0.15,length*1.32,'sine',0.047);
        if (bar>=24) this.note(pitch-12,0.115,length,'bow',0.082);
      }
    } else if (mode === 'reward') {
      if (!step) {
        this.note(bass, 0.33, 2.5, 'triangle', 0.035);
        for (const n of chord.slice(1)) this.note(n, 0.087, 2.7, 'bow', 0.28);
      }
      if (step === 3 || step === 6) this.note(arp(step+bar),0.135,0.7,'mallet');
      if (pitch) {
        this.note(pitch, 0.22, 1.28, 'mallet', 0.006);
        this.note(pitch + 12, 0.042, 0.32, 'sine');
        this.note(pitch-12,0.12,0.68,'bow',0.055);
      }
    } else if (mode === 'locked') {
      // Pull the drums out for the clack of the captured sector.
      if (pitch) {
        this.note(pitch,0.17,0.66,'mallet');
        this.note(bass,0.22,0.7,'triangle');
      }
    } else if (mode === 'lift' || mode === 'grand') {
      if (!step) {
        if (mode === 'lift' || bar % 4 === 0) this.drum('crash',0.46);
        this.drum('kick',0.88);
        this.note(bass,0.36,1.72,'triangle');
        for (const n of chord.slice(1)) this.note(n,0.144,1.34,'horn',0.043);
      }
      const answer = mode === 'grand' && bar >= 4 && bar < 8;
      if (mode === 'grand') {
        if (step === 4 || (bar >= 8 && step === 7)) this.drum('kick',0.65);
        if (step === 2 || step === 6) this.drum('snare',0.43);
        if (step % 2) this.note(arp(step+bar),0.14,0.38,'bow');
        if (bar >= 8 && down) this.note(bass+12,0.21,0.38,'horn');
        if (bar >= 12 && pitch) this.note(pitch-12,0.17,0.46,'bow');
      }
      if (jackpot === 'star') {
        // Rising glissandi follow the orbital lift.
        if (pitch) this.note(pitch,0.34,duration*1.35,'bow',0.043);
        for (let i=0; i<3; i++) this.note(arp(i)+(step%4>1 ? 24 : 12),0.115,0.41,'mallet',0.006,t*i/3);
      } else if (jackpot === 'forge') {
        // Alternating high and low strikes answer the central hammer.
        if (pitch) this.note(pitch,0.36,duration*1.35,'mallet');
        if (down) this.note(arp(step)+12,0.17,t*2,'horn',0.012);
        if ([0,3,6].includes(step)) {
          this.note(bass+12,0.25,t*1.2,'bow');
          this.note(chord[2]+24,0.116,t,'triangle',0.005,t*0.5);
        }
      } else if (pitch) {
        this.note(pitch,0.31,duration*1.23,answer ? 'bow' : 'horn',0.025);
        this.note(pitch+12,0.1,0.52,'mallet');
        if (jackpot==='ember' && down) this.note(pitch-12,0.2,t*1.6,'horn');
      }
      if (down || mode === 'lift') this.note(arp(step+bar)+12,0.13,0.44,'triangle',0.004,t*0.5);
      if (mode === 'lift' || bar % 4 === 3) {
        if (step === 4 || step >= 6) this.drum('snare',0.47);
        if (step >= 6) this.drum('snare',0.3,t*0.5);
      }
    } else if (mode === 'star') {
      if (down) this.drum('kick',0.72);
      else this.drum('hat',0.22);
      if (step===2||step===6) this.drum('snare',0.42);
      if (!step) {
        for(const n of chord.slice(1)) this.note(n-0.043,0.122,t*8.9,'bow',t*0.85);
        if (!(bar%8)) this.drum('crash',0.29);
      }
      if(!down) this.note(bass,0.41,t*1.6,'neon',0.008);
      if (pitch) {
        this.note(pitch,0.19,duration*1.32,'neon',0.025);
        this.note(pitch+0.066,0.125,duration*1.52,'triangle',0.039);
        if(bar>=8)this.note(pitch-12,0.132,duration,'bow',0.026);
      }
      if(bar%4>=2||!pitch) this.note(arp(step+bar)+12,0.11,t*1.15,'quill',0.005,t*0.5);
      if(bar%8===7 && step>=6)this.drum('snare',0.26,t*0.5);
    } else if (mode === 'forge') {
      // Offbeat answers follow the hammers, leaving space for real contact cues.
      const swing = down ? 0 : t*0.14;
      if (step === 0 || step === 3 || step === 5) this.drum('kick',0.78);
      if (step === 2 || step === 6) this.drum('snare',0.58);
      if (!down) this.drum('hat',0.33,swing);
      if (down || step === 7) this.note(bass+(step === 4 ? 7 : 0),0.38,0.43,'horn',0.012);
      if (pitch) {
        this.note(pitch,0.3,0.55,'mallet',0.004,swing);
        this.note(pitch-12,0.17,0.21,'triangle',0.008,swing);
      } else {
        this.note(arp(step),0.16,0.26,'horn',0.022,swing);
        this.note(arp(step+1),0.16,0.26,'horn',0.022,swing);
      }
    } else {
      const fire = mode === 'ember';
      if (down || (fire && step === 5)) this.drum('kick',fire ? 0.86 : 0.63);
      if (step === 2 || step === 6) this.drum('snare',0.63);
      if (!down) this.drum('hat',0.23);
      if (!(bar % 4) && !step) this.drum('crash',0.29);
      this.note(bass+(down ? 0 : 12),0.32,0.28,'horn');
      if (pitch) this.note(pitch,fire ? 0.29 : 0.21,duration,'horn',0.019);
      if (fire && down) {
        this.note(chord[1],0.18,0.29,'bow',0.014);
        this.note(chord[3],0.17,0.29,'horn');
      }
      if (mode === 'rim' || fire) {
        if (!fire) this.note(arp(step)+12,0.14,0.29,'triangle');
        this.note(arp(step+1)+(fire ? 0 : 12),0.14,0.25,'bow',0.01,t*0.5);
      }
    }
    if ((braking || mode === 'rim') && step >= line.length-2) {
      this.drum('snare',0.31,t*0.5);
      if (braking) this.drum('snare',0.2,t*0.75);
    }
    return t;
  }

  tick(mode: ShowMode, braking = false, jackpot?: JackpotId) {
    if (!this.playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.012;
    while (this.next < now + 0.094) this.next += this.playStep(this.audition?.mode ?? mode, !this.audition && braking, this.audition ? undefined : jackpot);
    // Keep the light envelope on the audible downbeat, not the look-ahead clock.
    const phase = (now - this.beatTime) / this.period;
    return this.volume ? phase - Math.floor(phase) : undefined;
  }
}
