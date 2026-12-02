import { expect, it } from 'vitest';
import { ICONS, icon } from './icons';

const files = import.meta.glob<string>('./icons/*.svg', { eager: true, query: '?raw', import: 'default' });
const names = [
  'token', 'sphere', 'jackpot-star', 'tower', 'meridian-ring', 'play', 'pause', 'settings',
  'volume-on', 'volume-off', 'camera', 'info', 'close', 'refresh', 'back', 'check',
] as const;

it('exposes one named engraving per SVG file and returns its exact markup', () => {
  expect(Object.keys(ICONS).sort()).toEqual([...names].sort());
  expect(Object.keys(files).sort()).toEqual(names.map((name) => `./icons/${name}.svg`).sort());
  for (const name of names) expect(icon(name)).toBe(files[`./icons/${name}.svg`]);
});

// The complete XML subset used by the engravings: one SVG root and self-closing
// geometry with quoted, literal attributes. No DOM or external parser is needed in Node.
const attrs = /(?:\s+[A-Za-z][\w-]*="[\w .:/#(),-]+")*/.source;
const drawing = new RegExp(`^<svg${attrs}>\\s*(?:<(?:path|circle|ellipse)${attrs}\\s*/>\\s*)+</svg>$`);

it.each(names)('%s is a self-contained 24 × 24 SVG with visible geometry', (name) => {
  const svg = icon(name).trim();
  expect(svg).toMatch(drawing);
  const tags = [...svg.matchAll(/<(\w+)([^>]*)>/g)];
  for (const [, tag, properties] of tags) {
    const pairs = [...properties!.matchAll(/\s+([\w-]+)="([^"]+)"/g)].map((match) => [match[1]!, match[2]!] as const);
    const attributes = Object.fromEntries(pairs);
    expect(Object.keys(attributes)).toHaveLength(pairs.length);
    if (tag === 'svg') {
      expect(attributes).toMatchObject({ xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 24 24', stroke: 'currentColor' });
    } else if (tag === 'path') {
      expect(attributes.d).toMatch(/^[Mm][\d .,+mlhvcsqtaz-]+$/i);
    } else {
      for (const radius of tag === 'circle' ? ['r'] : ['rx', 'ry']) {
        expect(Number(attributes[radius])).toBeGreaterThan(0);
      }
    }
    expect(Object.keys(attributes)).not.toContain('href');
  }
});
