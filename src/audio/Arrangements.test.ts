import { expect, it } from 'vitest';
import { arrangements, PhraseClock, pulseDuration } from './Arrangements';

it('keeps each score playable and the three JP themes distinct', () => {
  for (const score of Object.values(arrangements)) {
    expect(score.chords).toHaveLength(score.melody.length);
    for (const bar of score.melody) expect(bar).toHaveLength(score.melody[0]!.length);
  }
  const themes = [arrangements.star, arrangements.ember, arrangements.forge];
  expect(new Set(themes.map(score => score.melody.flat().join(','))).size).toBe(3);
  expect(pulseDuration('star',true)).toBeLessThan(pulseDuration('star',false));
});

it('returns from the tower to the next pulse and carries the melody through a rim approach', () => {
  const clock = new PhraseClock();
  expect(clock.next('draw').step).toBe(0);
  expect(clock.next('rim').step).toBe(1);
  for (let i=0;i<9;i++) clock.next('star');
  for (let i=0;i<16;i++) clock.next('lift');
  expect(clock.next('star')).toMatchObject({bar:1,step:1});
  expect(clock.next('grand')).toMatchObject({bar:0,step:0});
});
