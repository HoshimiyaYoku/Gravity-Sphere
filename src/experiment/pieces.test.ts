import { expect, it } from 'vitest';

import { EXPERIMENT_CONFIG } from '../config/experiment';
import { PIECES } from './pieces';

it('samples the boundary of four intersecting balls around a regular tetrahedron', () => {
  const { vertices, clearance } = PIECES.reuleaux;
  const edge = EXPERIMENT_CONFIG.ball.radius * 2;
  const points = Array.from({ length: vertices.length / 3 }, (_, index) => ({
    x: vertices[index * 3]!,
    y: vertices[index * 3 + 1]!,
    z: vertices[index * 3 + 2]!,
  }));
  const maxRadius = Math.max(...points.map(({ x, y, z }) => Math.hypot(x, y, z)));
  const corners = points.filter(({ x, y, z }) => Math.abs(Math.hypot(x, y, z) - maxRadius) < 1e-7);

  expect(corners).toHaveLength(4);
  expect(Math.min(...points.map(({ y }) => y))).toBeCloseTo(-clearance, 7);
  expect(new Set(points.map(({ y }) => y.toFixed(6))).size).toBeGreaterThan(10);

  const distance = (a: typeof points[number], b: typeof points[number]) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  for (let i = 0; i < corners.length; i += 1) {
    for (const other of corners.slice(i + 1)) expect(distance(corners[i]!, other)).toBeCloseTo(edge, 7);
  }
  for (const point of points) {
    expect(Math.max(...corners.map((corner) => distance(point, corner)))).toBeCloseTo(edge, 7);
  }
});
