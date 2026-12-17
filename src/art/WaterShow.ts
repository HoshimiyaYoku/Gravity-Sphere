import * as THREE from 'three';
import { FALLS, type Waterfall } from '../draw/Waterfall';
import { TIDE, type TideMaze } from '../draw/TideMaze';
import { plate } from './displayPlate';

const tau = Math.PI * 2;
type Point = { x: number; y: number };
const mint = 0x53ffda, spring = 0x57caff, sun = 0xffc454;

// This is distance to the two lips of the centre chute, never an estimate of a win.
export function atGate(p: Point | undefined, layout: typeof FALLS | typeof TIDE) {
  if (!p || p.y < layout.catchY) return 0;
  const dx = Math.max(0, Math.abs(p.x) - layout.boundaries[4]);
  const dy = Math.max(0, p.y - layout.dividerTop);
  return Math.max(0, 1 - Math.hypot(dx, dy) / 1.24);
}

function engraving() {
  return plate(164,164,c => {
    const aura = c.createRadialGradient(0,0,23,0,0,81);
    aura.addColorStop(0,'#ffffff00');
    aura.addColorStop(0.52,'#ffffff63');
    aura.addColorStop(1,'#ffffff00');
    c.fillStyle = aura;
    c.fillRect(-82,-82,164,164);
    c.strokeStyle = c.fillStyle = '#fff';
    for (let i = 0; i < 12; i++) {
      c.lineWidth = i % 3 ? 1.5 : 4;
      c.beginPath(); c.arc(0,0,54,0.06,tau/12-0.06); c.stroke();
      c.beginPath(); c.arc(0,0,48,0.01,tau/12-0.01); c.stroke();
      if (!(i % 3)) {
        c.beginPath();
        c.moveTo(47,0); c.lineTo(60,-5); c.lineTo(76,0); c.lineTo(60,5); c.fill();
      }
      c.rotate(tau/12);
    }
  });
}

// Local units match the glass plates. X and Y share the projection of the board.
// No game state is retained beyond its lifetime, and the only map is static.
export class WaterShow {
  readonly group = new THREE.Group();
  private readonly seal = engraving();
  private readonly splash = new THREE.InstancedMesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  }),192);
  private readonly matrix = new THREE.Matrix4();
  private readonly ink = new THREE.Color();
  private readonly hits: { x: number; y: number; t: number; tint: number }[] = [];
  private board?: Waterfall | TideMaze;

  reset() { this.board = undefined; this.group.visible = false; }
  private age = 0;
  private opening = 0;
  private near = 0;
  private gold = false;
  private maze = false;

  constructor() {
    this.seal.material.blending = THREE.AdditiveBlending;
    this.splash.frustumCulled = false;
    this.splash.count = 0;
    this.splash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.seal.visible = false;
    this.group.name = '水道光纹';
    this.group.add(this.splash, this.seal);
  }

  private start(board: Waterfall | TideMaze, maze: boolean) {
    if (board === this.board) return;
    this.group.visible = true;
    this.board = board;
    this.hits.length = this.opening = this.age = 0;
    this.maze = maze;
    this.gold = false;
  }

  tide(maze: TideMaze) {
    this.start(maze,true);
    const p = maze.position;
    this.near = maze.slot === undefined ? atGate(p,TIDE) : 0;
    if (maze.slot !== undefined && !this.hits.length) this.hit(p,maze.slot === 3 ? sun : mint);
  }

  falls(board: Waterfall) {
    this.start(board,false);
    if (board.gold !== this.gold) {
      this.gold = board.gold;
      this.opening = this.age;
    }
    this.near = board.gold ? atGate(board.position(FALLS.sources.length),FALLS) : 0;
    if (board.landings.size > this.hits.length) {
      let i = 0;
      for (const [id,p] of board.landings) {
        if (i++ >= this.hits.length) this.hit(p,id === FALLS.sources.length ? sun : spring);
      }
    }
  }

  private hit(p: Point, tint: number) {
    this.hits.push({ x:675+60*p.x, y:60*p.y-(this.maze ? 450 : 458), t:this.age, tint });
  }

  private mark(x:number,y:number,w:number,h:number,a:number,tint:number,intensity:number) {
    const i = this.splash.count++;
    const c = Math.cos(a), s = Math.sin(a);
    this.matrix.set(w*c,-h*s,0,x, w*s,h*c,0,y, 0,0,1,0, 0,0,0,1);
    this.splash.setMatrixAt(i,this.matrix);
    this.splash.setColorAt(i,this.ink.setHex(tint).multiplyScalar(intensity));
  }

  tick(dt: number, still: boolean) {
    this.age += dt;
    const t = this.age - this.opening;
    const last = this.hits.at(-1);
    const hit = last && this.age - last.t < 1.1 ? last : undefined;
    const tint = this.maze ? mint : this.gold ? sun : spring;
    const gate = this.maze ? -392 : -401;
    this.splash.count = 0;
    this.seal.visible = false;
    if (still) return;
    // Entry starts at the water source. The gold transition sweeps across the cells.
    if (t < 1.18) {
      for (let i=0; i<42; i++) {
        const u = (t - i%7*0.054)/0.84;
        if (u <= 0 || u >= 1) continue;
        const side = i%2 ? -1 : 1;
        const x = side*(18+273*u);
        const y = this.gold ? -447 + 30*Math.sin(u*Math.PI) : -49 - 126*u*u - (i%7)*4;
        this.mark(675+x,y,16+12*(1-u),3,side*(this.gold ? 0.3-u*0.6 : -u),tint,Math.sin(u*Math.PI));
      }
    }
    // Aim the moving highlights at the real gate only while a live ball is near.
    if (this.near > 0) {
      for (const side of [-1,1]) {
        for (let i=0; i<11; i++) {
          const u = (this.age*1.5 + i/11)%1;
          this.mark(675+side*(29+44*u),gate+42*u,5,11,-side*0.8,sun,(1-u)*this.near*1.3);
        }
      }
    }
    if (hit || this.near > 0 || t < 0.92) {
      const phase = hit ? (this.age-hit.t)/1.1 : t;
      const seal = this.seal;
      seal.visible = true;
      seal.position.set(hit?.x ?? 675,hit?.y ?? (this.near ? gate : this.gold ? -366 : -88),0.1);
      seal.rotation.z = this.age*(this.maze ? 2.6 : -2);
      seal.material.color.setHex(hit?.tint ?? (this.near ? sun : tint));
      const size = hit ? 0.42+0.9*phase : this.near ? 0.73 : 0.48+phase;
      seal.scale.set(size,hit ? size*0.6 : size,1);
      seal.material.opacity = hit ? 1-phase : this.near || Math.max(0,1-phase/0.92);
    }
    // A maximum of six simultaneous impacts. 42 + 22 + (6 × 20) fits the batch.
    for (const h of this.hits) {
      const u = (this.age-h.t)/1.05;
      if (u >= 1) continue;
      for (let i=0; i<20; i++) {
        const dx = (i%2 ? -1 : 1)*(16+6*i);
        const dy = 259+(i*53%182);
        this.mark(h.x+dx*u,h.y+u*(dy-321*u),4*(1-u),16-9*u,
          -Math.atan2(dx,dy-642*u),i%5 ? h.tint : 0xfff7bb,1.3*(1-u));
      }
    }
    if (this.splash.count) {
      this.splash.instanceMatrix.needsUpdate = true;
      this.splash.instanceColor!.needsUpdate = true;
    }
  }

  dispose() {
    this.seal.material.map!.dispose();
    this.splash.dispose();
  }
}
