import { afterEach, expect, it, vi } from 'vitest';
import { PlayerShow } from './PlayerShow';

afterEach(() => vi.unstubAllGlobals());

function stage() {
  const value = { textContent: '' };
  const name = { textContent: '' };
  const banner = { dataset: {}, classList: new Set<string>(), hidden: true, style: { setProperty: vi.fn() } };
  const classes = banner.classList;
  Object.assign(classes, {
    contains: (s: string) => classes.has(s),
    toggle: (s: string, on: boolean) => on ? classes.add(s) : classes.delete(s),
  });
  const canvas = { hidden: true, getContext: () => ({}) };
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('document', {
    querySelector: (s: string) => s === '#win-scatter' ? canvas : { style: {} },
    getElementById: (id: string) => id === 'prize-banner' ? banner : id === 'prize-value' ? value : id === 'prize-name' ? name : {},
  });
  const show = new PlayerShow();
  return { show, banner, canvas, value, name, tick: (drawing = false) => show.tick(0.1, 'low', 'steady', drawing) };
}

it('announces earned gold alongside all ordinary prizes and clears the count for the next draw', () => {
  const { show, name, value, tick } = stage();
  show.sector('30 球', true);
  show.sector('点火 +1');
  show.sector('塔 +50', true);
  tick();
  expect(name.textContent).toBe('星火保底 · 金球 ×2');
  expect(value.textContent).toBe('30 球 · 点火 +1 · 塔 +50');
  show.sector('20 球');
  tick();
  expect(name.textContent).toBe('星盘揭晓');
});

it('does not turn a central impact into an award until the final payout', () => {
  const { show, banner, canvas, value, tick } = stage();
  show.impact({ x: 0.3, y: 0.6 });
  tick(true);
  expect(banner.hidden).toBe(true);
  show.jackpot('forge', 1380, { x: 0.3, y: 0.6 });
  show.report('炉芯补给', 10);
  tick();
  expect(value.textContent).toBe('1,380');
  expect(canvas.hidden).toBe(true);
  expect(banner.hidden).toBe(false);
  for (let i = 0; i < 26; i++) tick();
  expect(banner.hidden).toBe(true);
});

it('keeps continued draws clear, combines simultaneous sectors and clears pending text on reset', () => {
  const { show, banner, value, tick } = stage();
  show.jackpot('star', 3000, { x: 0.2, y: 0.4 });
  tick(true);
  expect(banner.classList.has('ribbon')).toBe(false);
  for (let i = 0; i < 8; i++) tick(true);
  expect(banner.classList.has('ribbon')).toBe(true);
  show.clear();
  for (const label of ['20 球','点火 +2','30 球']) show.sector(label);
  tick();
  expect(value.textContent).toBe('20 球 · 点火 +2 · 30 球');
  show.sector('50 球');
  show.clear();
  tick();
  expect(banner.hidden).toBe(true);
});

it('unfolds a mechanism crest once and preserves a large award over smaller cues', () => {
  const { show, banner, name, value, tick } = stage();
  show.moment('maze','水门开启','+50 球 · 继续');
  tick(true);
  expect(banner.dataset).toMatchObject({ icon:'maze', size:'moment' });
  expect(banner.style.setProperty).toHaveBeenCalledWith('--unfold','1');
  expect(name.textContent).toBe('水门开启');
  show.jackpot('star',3000,{ x:0.5,y:0.5 });
  show.moment('star','下一轮','继续');
  tick(true);
  expect(value.textContent).toBe('3,000');
});
