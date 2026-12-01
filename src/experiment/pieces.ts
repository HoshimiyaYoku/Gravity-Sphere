import { EXPERIMENT_CONFIG } from '../config/experiment';

export const PIECE_SHAPES = ['sphere', 'reuleaux', 'ellipsoid', 'tetrahedron'] as const;
type StandardShape = typeof PIECE_SHAPES[number];
export type PieceShape = StandardShape | 'qualification';
export type ShapeSelection = StandardShape | 'mixed';

const { radius } = EXPERIMENT_CONFIG.ball;

type Point = readonly [x: number, y: number, z: number];

function createReuleauxTetrahedron(edge: number): { clearance: number; vertices: Float32Array } {
  const circumradius = edge * Math.sqrt(6) / 4;
  const ringRadius = edge / Math.sqrt(3);
  const centers: Point[] = [[0, circumradius, 0]];
  for (let index = 0; index < 3; index += 1) {
    const angle = index * 2 * Math.PI / 3;
    centers.push([ringRadius * Math.cos(angle), -circumradius / 3, ringRadius * Math.sin(angle)]);
  }

  const points: number[] = [];
  const sampled = new Set<string>();
  const divisions = 6;
  const radiusTerm = edge * edge - circumradius * circumradius;
  const faces = [[1, 2, 3], [0, 2, 3], [0, 1, 3], [0, 1, 2]] as const;

  for (const [aIndex, bIndex, cIndex] of faces) {
    const a = centers[aIndex]!;
    const b = centers[bIndex]!;
    const c = centers[cIndex]!;
    for (let i = 0; i <= divisions; i += 1) {
      for (let j = 0; j <= divisions - i; j += 1) {
        const k = divisions - i - j;
        const weights = [0, 0, 0, 0];
        weights[aIndex] = i;
        weights[bIndex] = j;
        weights[cIndex] = k;
        const key = weights.join(',');
        if (sampled.has(key)) continue;
        sampled.add(key);

        const x = a[0] * i + b[0] * j + c[0] * k;
        const y = a[1] * i + b[1] * j + c[1] * k;
        const z = a[2] * i + b[2] * j + c[2] * k;
        const length = Math.hypot(x, y, z);
        // The first sphere boundary hit by this ray lies on the four-ball intersection.
        let distance = Infinity;
        for (const center of centers) {
          const projection = (x * center[0] + y * center[1] + z * center[2]) / length;
          distance = Math.min(distance, projection + Math.sqrt(projection * projection + radiusTerm));
        }
        const scale = distance / length;
        points.push(x * scale, y * scale, z * scale);
      }
    }
  }

  // Orient one vertex up. The opposite spherical face is tangent to the deck.
  return { clearance: edge - circumradius, vertices: new Float32Array(points) };
}

function ellipsoidVertices(xRadius: number, yRadius: number, zRadius: number): Float32Array {
  const points = [0, -yRadius, 0, 0, yRadius, 0];
  for (let ring = 1; ring < 8; ring += 1) {
    const latitude = Math.PI * ring / 8;
    for (let segment = 0; segment < 12; segment += 1) {
      const azimuth = Math.PI * 2 * segment / 12;
      points.push(
        xRadius * Math.sin(latitude) * Math.cos(azimuth),
        yRadius * Math.cos(latitude),
        zRadius * Math.sin(latitude) * Math.sin(azimuth),
      );
    }
  }
  return new Float32Array(points);
}

const tetrahedronVertices = new Float32Array([
  0, -0.072, 0.175,
  -0.15155, -0.072, -0.0875,
  0.15155, -0.072, -0.0875,
  0, 0.1755, 0,
]);

export const QUALIFICATION_RADII = { x: 0.151, y: 0.155, z: 0.225 } as const;

export const PIECES = {
  sphere: { clearance: radius, vertices: null },
  reuleaux: createReuleauxTetrahedron(radius * 2),
  ellipsoid: { clearance: 0.111, vertices: ellipsoidVertices(0.196, 0.111, 0.129) },
  tetrahedron: { clearance: 0.072, vertices: tetrahedronVertices },
  qualification: {
    clearance: QUALIFICATION_RADII.y,
    vertices: ellipsoidVertices(QUALIFICATION_RADII.x, QUALIFICATION_RADII.y, QUALIFICATION_RADII.z),
  },
} satisfies Record<PieceShape, { clearance: number; vertices: Float32Array | null }>;
