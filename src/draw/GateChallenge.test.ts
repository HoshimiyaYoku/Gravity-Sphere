import { expect, it } from 'vitest';

import { GATE_DURATION, GateChallenge } from './GateChallenge';

it('only awards a correctly timed first press', () => {
  const early = new GateChallenge();
  early.open();
  early.tick(1.85);
  early.open();
  expect(early.outcome).toBe('missed');

  const aligned = new GateChallenge();
  aligned.tick(1.85);
  expect(aligned.aligned).toBe(true);
  aligned.open();
  aligned.tick(GATE_DURATION);
  expect(aligned.outcome).toBe('won');
});

it('expires when the player does not open the gate', () => {
  const gate = new GateChallenge();
  gate.tick(GATE_DURATION);
  gate.open();
  expect(gate.outcome).toBe('missed');
});
