import type { ShowMode } from '../art/CabinetShow';

// MIDI pitches, one cell per eighth note. A zero lets the previous note ring.
const Dm: Harmony = [38,53,57,62], Bdim: Harmony = [35,53,59,62];
type Harmony = readonly [number, number, number, number];
const D: Harmony = [38,54,57,62], A: Harmony = [33,52,57,61], Bm: Harmony = [35,54,59,62], G: Harmony = [31,55,59,62];
const Em: Harmony = [40,55,59,64], Fs: Harmony = [30,54,58,61], D9: Harmony = [38,54,57,64], G7: Harmony = [31,55,62,66];
const C: Harmony = [36,55,60,64], Am: Harmony = [33,52,57,60], F: Harmony = [29,53,57,60], E: Harmony = [40,52,56,59];
function theme(bpm: number, chords: Harmony[], melody: number[][]) {
  return { bpm, chords, melody };
}

const orbit = [
  [71,0,78,76,74,0,71,0],[67,0,71,74,79,0,78,76],
  [74,0,69,0,74,78,81,0],[76,0,73,69,73,0,76,0],
  [78,0,78,81,83,0,81,78],[79,0,78,74,71,0,74,0],
  [76,0,71,76,79,0,83,0],[81,0,76,0,73,76,78,69],
];
export const arrangements = {
  // 星港来信. A four-bar beacon, a reply in the upper register and a quiet bridge.
  idle: theme(104, [
    G7,D9,Em,Bm,C,G,Am,D9, G7,A,Bm,D9,G7,Em,A,D,
    C,G,Am,Em,F,Dm,Bdim,E, G7,A,Bm,D9,C,Em,A,D,
  ], [
    [0,0,71,74,78,0,0,76],[74,0,0,69,0,0,0,0],
    [0,0,67,71,76,0,0,74],[71,0,0,0,0,0,66,69],
    [72,0,0,71,67,0,0,64],[67,0,0,0,71,0,0,0],
    [69,0,72,0,0,71,69,0],[66,0,0,0,0,0,0,0],
    [0,0,71,74,78,0,0,79],[81,0,0,76,0,0,73,0],
    [74,0,0,0,0,71,69,0],[66,0,0,0,0,0,69,0],
    [71,0,74,0,0,78,76,0],[79,0,0,0,76,0,74,0],
    [73,0,0,69,0,0,76,0],[74,0,0,0,0,0,0,0],
    [0,0,64,67,72,0,0,0],[71,0,0,0,67,0,0,0],
    [0,0,60,64,69,0,0,0],[67,0,0,0,0,0,64,0],
    [65,0,0,69,72,0,0,0],[74,0,0,0,69,0,0,0],
    [71,0,0,74,77,0,0,0],[76,0,0,0,0,0,0,0],
    [0,0,71,74,78,0,0,79],[81,0,0,76,0,0,73,0],
    [74,0,0,71,0,0,69,0],[66,0,0,0,0,0,0,0],
    [0,0,67,72,76,0,0,74],[71,0,0,0,67,0,0,0],
    [69,0,73,0,0,76,0,0],[74,0,0,0,0,0,0,0],
  ]),
  draw: theme(126,[Bm,G,D,A,Bm,G,Em,A],orbit),
  rim: theme(144,[Bm,G,D,A,Bm,G,Em,A],orbit),
  // A minor, a martial pickup in the second half of the bar.
  ember: theme(156,[Am,F,C,G,Am,F,D,E],[
    [69,69,0,76,81,0,79,76],[77,0,72,0,69,0,72,0],
    [67,0,72,76,79,0,76,72],[74,0,71,0,67,0,67,68],
    [69,0,76,0,81,81,83,84],[84,0,81,79,77,0,76,72],
    [74,74,0,78,81,0,78,74],[76,0,0,71,76,0,80,0],
  ]),
  // 霓虹天梯. Two answering leads over a pulsed bass.
  star: theme(136,[G7,A,Bm,D9,G7,A,Em,Fs,Bm,G7,D,A,Em,G7,A,Fs],[
    [0,71,74,0,0,78,0,76],[0,69,73,0,0,76,0,73],
    [74,0,71,0,0,66,69,71],[0,0,69,0,74,0,76,0],
    [0,71,74,0,0,78,0,79],[81,0,0,76,0,73,0,69],
    [67,0,71,0,0,74,76,79],[78,0,0,0,0,0,73,0],
    [83,0,0,78,0,0,76,74],[79,0,0,74,0,0,71,0],
    [78,0,0,76,74,0,0,69],[73,0,0,0,0,0,76,0],
    [79,0,0,76,0,0,74,71],[0,74,78,0,79,0,0,78],
    [76,0,73,0,0,69,73,76],[78,0,0,0,0,0,0,0],
  ]),
  // Syncopated mallets over an alternating bass.
  forge: theme(148,[Em,C,G,D,Em,Am,Bm,Fs],[
    [76,0,79,83,0,76,79,0],[72,0,76,0,79,81,0,79],
    [71,0,74,79,0,74,71,0],[69,0,74,0,78,0,81,78],
    [76,0,83,86,0,83,79,0],[81,0,0,76,81,0,84,83],
    [83,0,78,74,0,71,74,0],[73,0,70,73,78,0,0,0],
  ]),
  locked: theme(132,[A,A],[[76,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]]),
  lift: theme(136,[G,A,D],[
    [55,59,62,67,71,74,79,83],[81,0,76,0,73,76,81,85],[86,0,0,0,0,0,0,0],
  ]),
  reward: theme(116,[G,D9,A,D],[
    [71,74,79,0,83,0,0,0],[81,0,78,0,74,0,0,0],[73,0,76,0,69,0,0,0],[74,0,0,0,0,0,0,0],
  ]),
  // Four-bar call, string answer, rising sequence and return to the brass theme.
  grand: theme(148,[D,G,D,A,Bm,G,Em,A,G7,A,Bm,D9,Em,G,A,D],[
    [74,0,69,0,76,78,81,0],[86,0,83,79,86,0,83,0],
    [81,0,78,0,74,78,81,0],[85,0,81,76,81,0,0,78],
    [83,0,78,76,74,0,71,74],[79,0,74,71,67,0,71,74],
    [76,0,71,74,79,0,78,76],[73,0,76,0,81,0,83,81],
    [79,0,74,79,83,0,81,79],[81,0,76,81,85,0,83,81],
    [83,0,78,83,86,0,85,83],[81,0,78,0,76,78,81,86],
    [88,0,83,79,76,0,79,83],[86,0,83,79,74,0,79,83],
    [85,0,81,0,76,81,83,85],[86,0,81,78,74,0,0,0],
  ]),
} satisfies Record<ShowMode, ReturnType<typeof theme>>;

export function pulseDuration(mode: ShowMode, braking: boolean) {
  return 30 / (arrangements[mode].bpm + (braking && (mode === 'ember' || mode === 'star') ? 8 : 0));
}

/** The lift is a separate phrase. A returning challenge picks up its next unplayed note. */
export class PhraseClock {
  private mode: ShowMode = 'idle';
  private cursor = 0;
  private idleCursor = 0;
  private saved?: { mode: ShowMode; cursor: number };

  next(mode: ShowMode) {
    if (mode !== this.mode) {
      if (this.mode==='idle') this.idleCursor=this.cursor;
      if (mode === 'lift') this.saved = { mode:this.mode, cursor:this.cursor };
      if (this.mode === 'lift' && this.saved?.mode === mode) this.cursor = this.saved.cursor;
      else if (mode !== 'rim' || this.mode !== 'draw') this.cursor = 0;
      if (mode==='idle') this.cursor=this.idleCursor;
      this.mode = mode;
    }
    const { chords, melody } = arrangements[mode];
    const meter = melody[0]!.length;
    const bar = Math.floor(this.cursor / meter);
    const step = this.cursor % meter;
    this.cursor = (this.cursor + 1) % (meter * chords.length);
    return { bar, step, chord: chords[bar]!, line: melody[bar]! };
  }
}
