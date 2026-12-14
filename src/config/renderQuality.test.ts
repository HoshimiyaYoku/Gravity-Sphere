import { describe, expect, it } from 'vitest';
import { RenderQuality } from './renderQuality';

function run(quality: RenderQuality, seconds: number, fps: number, count: number) {
  for (let i = 0; i < seconds * fps; i++) quality.sample(1 / fps, count);
}

describe('render quality', () => {
  it('steps down only under sustained crowd pressure and restores the chosen ceiling after recovery', () => {
    const q = new RenderQuality();
    q.configure('high', true);
    run(q, 4, 24, 200);
    run(q, 2, 24, 600);
    expect(q.current).toBe('high');
    run(q, 2, 24, 600);
    expect(q.current).toBe('medium');
    run(q, 4, 24, 600);
    expect(q.current).toBe('low');
    run(q, 30, 60, 600);
    expect(q.current).toBe('low');
    run(q, 26, 60, 180);
    expect(q.current).toBe('high');
  });

  it('remembers manual settings, discards temporary reductions and tolerates obsolete data', () => {
    let saved = 'invalid';
    const storage = { getItem: () => saved, setItem: (_: string, v: string) => { saved = v; } };
    const q = new RenderQuality(storage);
    expect(q.preferred).toBe('medium');
    q.configure('medium', true);
    run(q, 4, 20, 600);
    expect(q.current).toBe('low');
    expect(new RenderQuality(storage).current).toBe('medium');
    q.configure('high', false);
    run(q, 15, 20, 1000);
    expect(q.current).toBe('high');
    expect(new RenderQuality(storage)).toMatchObject({ automatic: false, current: 'high' });
  });
});
