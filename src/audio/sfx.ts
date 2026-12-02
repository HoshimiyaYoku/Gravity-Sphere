// 暂定实验 · 遗迹星仪。Offsets and lengths are seconds, pitches are in Hz.
type Tone = {
  wave: 'sine' | 'triangle';
  at: number;
  length: number;
  hz: number;
  endHz?: number;
  gain: number;
};

const scores = {
  click: [
    { wave: 'triangle', at: 0, length: 0.045, hz: 830, endHz: 440, gain: 0.075 },
  ],
  coin: [
    { wave: 'sine', at: 0, length: 0.19, hz: 1184, gain: 0.12 },
    { wave: 'sine', at: 0.028, length: 0.27, hz: 1879, gain: 0.065 },
  ],
  pocket: [
    { wave: 'sine', at: 0, length: 0.14, hz: 355, endHz: 103, gain: 0.17 },
    { wave: 'triangle', at: 0.071, length: 0.09, hz: 190, endHz: 124, gain: 0.05 },
  ],
  wheelTick: [
    { wave: 'triangle', at: 0, length: 0.027, hz: 1610, endHz: 770, gain: 0.055 },
  ],
  jackpotFanfare: [
    { wave: 'sine', at: 0, length: 0.65, hz: 293.66, gain: 0.12 },
    { wave: 'triangle', at: 0.09, length: 0.26, hz: 440, gain: 0.085 },
    { wave: 'triangle', at: 0.29, length: 0.28, hz: 659.25, gain: 0.085 },
    { wave: 'triangle', at: 0.48, length: 0.58, hz: 739.99, gain: 0.085 },
    { wave: 'sine', at: 0.68, length: 0.8, hz: 587.33, gain: 0.12 },
  ],
  chargeTick: [
    { wave: 'sine', at: 0, length: 0.15, hz: 523.25, endHz: 783.99, gain: 0.09 },
  ],
  towerFall: [
    { wave: 'triangle', at: 0, length: 0.31, hz: 159, endHz: 54, gain: 0.19 },
    { wave: 'sine', at: 0.105, length: 0.21, hz: 104, endHz: 49, gain: 0.13 },
    { wave: 'triangle', at: 0.2, length: 0.09, hz: 224, endHz: 117, gain: 0.045 },
  ],
  error: [
    { wave: 'sine', at: 0, length: 0.11, hz: 329.63, gain: 0.075 },
    { wave: 'sine', at: 0.11, length: 0.16, hz: 261.63, gain: 0.07 },
  ],
} satisfies Record<string, Tone[]>;

let context: AudioContext | undefined;
let resuming = false;
let muted = false;
let muteRevision = 0;
const voices = new Set<OscillatorNode>();

function schedule(audio: AudioContext, tone: Tone, origin: number): void {
  const start = origin + tone.at;
  const end = start + tone.length;
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = tone.wave;
  oscillator.frequency.setValueAtTime(tone.hz, start);
  if (tone.endHz !== undefined) oscillator.frequency.exponentialRampToValueAtTime(tone.endHz, end);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(tone.gain, start + Math.min(0.008, tone.length / 5));
  envelope.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(envelope);
  envelope.connect(audio.destination);
  oscillator.onended = () => {
    voices.delete(oscillator);
    oscillator.disconnect();
    envelope.disconnect();
  };
  oscillator.start(start);
  oscillator.stop(end);
  voices.add(oscillator);
}

async function play(name: keyof typeof scores, trustedClick = false): Promise<void> {
  if (muted || typeof window === 'undefined') return;
  try {
    const gesture = trustedClick || window.navigator.userActivation?.isActive;
    if (!context || context.state === 'closed') {
      if (!gesture || !window.AudioContext) return;
      context = new window.AudioContext();
    }
    const audio = context;
    if (audio.state !== 'running') {
      if (!gesture || resuming) return;
      const revision = muteRevision;
      resuming = true;
      try {
        await audio.resume();
      } finally {
        resuming = false;
      }
      if (revision !== muteRevision) return;
    }
    if (audio.state !== 'running') return;
    const origin = audio.currentTime;
    for (const tone of scores[name]) schedule(audio, tone, origin);
  } catch {
    // Audio can be unavailable or interrupted even during an allowed gesture.
  }
}

export function click(): void { void play('click'); }
export function coin(): void { void play('coin'); }
export function pocket(): void { void play('pocket'); }
export function wheelTick(): void { void play('wheelTick'); }
export function jackpotFanfare(): void { void play('jackpotFanfare'); }
export function chargeTick(): void { void play('chargeTick'); }
export function towerFall(): void { void play('towerFall'); }
export function error(): void { void play('error'); }

export function setMuted(value: boolean): void {
  if (muted === value) return;
  muted = value;
  if (muted) {
    muteRevision++;
    // Also cancel notes in a fanfare that have been scheduled but haven't started.
    for (const oscillator of voices) oscillator.stop();
  }
}

export function isMuted(): boolean { return muted; }

/**
 * Future UI opt-in: const detach = attachClickSounds(panel); call detach() on removal.
 * The study leaves the main flow unwired. A trusted button click can unlock audio,
 * or the UI can call a sound directly during a user gesture. Later cues reuse that context.
 */
export function attachClickSounds(root: HTMLElement): () => void {
  if (typeof window === 'undefined' || !window.AudioContext) return () => {};
  const onClick = (event: MouseEvent) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (button && root.contains(button) && !button.matches(':disabled, [aria-disabled="true"]')) {
      void play('click', true);
    }
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
