import { REGULAR_BALL_TOWER } from '../config/ballTower';
import { EXPERIMENT_CONFIG } from '../config/experiment';
import { SeededRandom } from '../core/SeededRandom';
import { PIECES } from './pieces';
import { ballTowerLayout, initialSurfaceY, LOWER_STAGE, REWARD_GUIDES, STAGES } from './tableLayout';

type Site = { x: number; z: number };
type Target = Site & { kind: 'balance' | 'explore' };
type Bed = Site & { base: number };

export type OpeningRack = {
  seed: number;
  balls: readonly Bed[];
  targets: readonly Target[];
  tower?: Site;
};

export type Opening = 'standard' | 'dense' | OpeningRack;

const { table, ball } = EXPERIMENT_CONFIG;
const pitch = 0.309;
const towerRadius = ballTowerLayout(REGULAR_BALL_TOWER).size[0] / 2;

function clearsRails(x: number, z: number) {
  if (z < table.sideOpening.rearZ) return true;
  return REWARD_GUIDES.every(({ center, size, yaw = 0 }) => {
    const dx = x - center[0], dz = z - center[2];
    return Math.abs(dx*Math.cos(yaw)-dz*Math.sin(yaw)) > size[0]/2 + ball.radius + 0.01 ||
      Math.abs(dx*Math.sin(yaw)+dz*Math.cos(yaw)) > size[2]/2 + ball.radius + 0.01;
  });
}

// Only the starting bed is seeded here. Draws and game state use their own sources.
function prepare(seed: number, kind: 'stock' | 'tower' | 'orange'): OpeningRack {
  const rng = new SeededRandom(seed);
  const range = (lo: number, hi: number) => rng.range(lo,hi);
  const side = rng.next() < 0.5 ? -1 : 1;
  const front = table.lower.frontZ;
  const targets: Target[] = [{ kind:'explore', x:range(-0.36,0.36), z:front-range(0.2,0.52) }];
  const tower = kind === 'tower' ? { x:range(-0.71,0.71), z:range(3.16,4.55) } : undefined;
  if (kind === 'orange' || (kind === 'stock' && rng.next() < 0.45)) {
    targets.push({ kind:'balance', x:side*range(0.9,1.13), z:front-range(0.53,1.32) });
  }
  if (kind === 'orange') targets.push({ kind:'balance', x:-side*range(0.32,1.04), z:range(3.3,4.75) });
  const count = Math.floor(kind === 'stock' ? range(680,921) : tower ? range(340,521) : range(430,671));
  // Keep a column clear around every landmark on all layers. Fill supported sites
  // first, with low mounds and gaps instead of a uniformly cut last row.
  const sites: (Bed & { rank: number })[] = [];
  for (const [i, stage] of STAGES.entries()) {
    const crest = range(-1.65,1.65);
    const foremost = stage.frontZ - range(0.23,0.38);
    for (let row=0; foremost-row*pitch > stage.rearZ + 1.38; row++) {
      const drift = range(-0.08,0.08);
      for (let col=0; col<14; col++) {
        const x = (col-6.5)*pitch + drift + range(-0.006,0.006);
        const z = foremost-row*pitch + range(-0.006,0.006);
        if (i === LOWER_STAGE) {
          if (!clearsRails(x,z)) continue;
          if (tower && Math.hypot(x-tower.x,z-tower.z) < towerRadius + ball.radius + 0.02) continue;
          if (targets.some(t=>Math.hypot(x-t.x,z-t.z) < PIECES.reward.clearance + ball.radius + 0.035)) continue;
        }
        const base = initialSurfaceY(i,x,z) + 0.003;
        const rank = Math.abs(x-crest)*0.42 + 0.06*row + range(0,1.6);
        sites.push({ x,z,base,rank });
      }
    }
  }
  sites.sort((a,b)=>a.rank-b.rank);
  const balls: Bed[] = [];
  for (let n=0; n<count-targets.length; n++) {
    const {x,z,base} = sites[n % sites.length]!;
    balls.push({ x,z,base:base+Math.floor(n/sites.length)*pitch });
  }
  return { seed, balls, targets, tower };
}

export function openingRow(seed: number) {
  const random = new SeededRandom(seed);
  const racks = (['stock','tower','orange'] as const).map(kind=>prepare(Math.floor(random.next()*2**32),kind));
  for (let i=racks.length-1; i>0; i--) {
    const j = Math.floor(random.next()*(i+1));
    [racks[i],racks[j]] = [racks[j]!,racks[i]!];
  }
  return racks;
}
