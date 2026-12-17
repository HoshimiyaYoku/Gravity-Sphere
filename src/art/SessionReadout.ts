import type { Milestone, PlaySession } from '../core/PlaySession';
import { setReadout } from './PlayerConsole';

function clock(t: number) {
  const s = Math.floor(t);
  return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
}

const signed = (n: number) => (n > 0 ? '+' : '') + n;

// The drawer paints only while visible, at most once per active second.
export function sessionReadout(session: PlaySession) {
  const dialog = document.querySelector<HTMLDialogElement>('#drawer')!;
  const records = document.getElementById('records')!;
  const graph = document.getElementById('run-line')!;
  const zero = document.getElementById('run-zero')!;
  let last = -1;
  function update() {
    if (!dialog.open || records.hidden || last === Math.floor(session.elapsed)) return;
    last = Math.floor(session.elapsed);
    setReadout('run-clock',clock(session.elapsed));
    setReadout('run-net',signed(session.net) + ' 球');
    setReadout('run-loss',session.drawdown + ' 球');
    setReadout('run-below',clock(session.longestBelow));
    for (const key of ['gold','orange'] as const) setReadout('run-' + key, String(session.events[key].count));
    const gap = (key: Milestone) => {
      const { count, first, longestGap } = session.events[key];
      if (first === undefined) return '尚未开启';
      return count + ' 次 · 首次 ' + clock(first) + (count > 1 ? ' · 最长间隔 ' + clock(longestGap) : '');
    };
    setReadout('run-balance',gap('balance'));
    setReadout('run-navigation',gap('navigation'));
    const series = [...session.points, {at:session.elapsed,net:session.net}];
    const start = series[0]!.at;
    const span = Math.max(1, session.elapsed - start);
    const values = series.map(p => p.net);
    const lo = Math.min(0,...values), hi = Math.max(0,...values);
    const y = (n: number) => hi === lo ? 36 : 6 + (hi - n) / (hi - lo) * 60;
    graph.setAttribute('points',series.map(p => (2 + (p.at-start)/span*316).toFixed(1) + ',' + y(p.net).toFixed(1)).join(' '));
    zero.setAttribute('y1',String(y(0)));
    zero.setAttribute('y2',String(y(0)));
    setReadout('run-start',clock(start));
    setReadout('run-range',signed(lo) + ' 至 ' + signed(hi) + ' 球');
  }
  // Selecting the records tab while paused must still paint the latest frame.
  dialog.addEventListener('toggle', update);
  dialog.querySelector('[data-page="records"]')!.addEventListener('click', update);
  return update;
}
