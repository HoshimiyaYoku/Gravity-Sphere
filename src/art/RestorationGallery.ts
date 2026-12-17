import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CORE_COST, PART_COST } from '../core/BallAccount';
import type { CabinetShow } from './CabinetShow';

const turn = Math.PI * 2;
const brass = 0xffbf66, copper = 0xce7637, enamel = 0x166478, night = 0x112941;
const originY = 2.31, planeZ = -5.72;
const sides = [-1, 1] as const;
const colors = [0x42edff, 0xff9549, 0x949cff, 0xffdf7c];
const waterX = 3.41, ringX = 0.84;

// A completed core keeps all four systems running. Later rebuilds renew one
// circuit at a time. Light is a function of repair history, never prize bands.
export function restorationState(cores: number, points: number) {
  const completed = Math.floor((cores * CORE_COST + points) / PART_COST);
  return {
    completed,
    power: colors.map((_, i) => completed > i),
    generation: colors.map((_, i) => Math.floor((completed + 3 - i) / 4)),
  };
}

// Cast coloured solids once, then instance the matching parts on both banks.
function casting(build: (add: (g: THREE.BufferGeometry, tint: number, x?: number, y?: number, z?: number, roll?: number) => void) => void) {
  const pieces: THREE.BufferGeometry[] = [];
  build((g, tint, x = 0, y = 0, z = 0, roll = 0) => {
    // Three's polyhedra are non-indexed, unlike the machined rings and hubs.
    if (!g.index) g.setIndex(Array.from({ length:g.getAttribute('position').count },(_,i)=>i));
    g.rotateZ(roll).translate(x,y,z);
    const rgb = new THREE.Color(tint);
    const attr = new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3);
    for (let i=0; i<attr.count; i++) attr.setXYZ(i,rgb.r,rgb.g,rgb.b);
    g.setAttribute('color',attr);
    pieces.push(g);
  });
  const merged = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  return merged;
}

const ring = (r:number, tube:number) => new THREE.TorusGeometry(r,tube,5,32);
const hub = (r:number,d:number) => new THREE.CylinderGeometry(r,r,d,18).rotateX(Math.PI/2);
const bar = (w:number,h:number,d:number) => new THREE.BoxGeometry(w,h,d);

function drive(water: boolean) {
  return casting(add => {
    const n = water ? 12 : 16;
    const radius = water ? 0.423 : 0.284;
    add(ring(radius,0.03),brass);
    add(ring(radius-0.065,0.018),copper,0,0,0.027);
    for (let j=0; j<n; j++) {
      const a = turn * j / n;
      const r = radius + (water ? 0.022 : 0.049);
      if (j%2 === 0) add(bar(radius,0.056,0.058),brass, Math.cos(a)*radius/2,Math.sin(a)*radius/2,0,a);
      add(bar(0.095,water ? 0.14 : 0.061,water ? 0.19 : 0.092),water ? enamel : copper,
        r*Math.cos(a),r*Math.sin(a),0,a+(water ? 0.32 : 0));
      if (water) add(bar(0.033,0.131,0.02),brass,r*Math.cos(a),r*Math.sin(a),0.103,a+0.32);
    }
    add(hub(0.118,0.15),copper);
    add(ring(0.103,0.016),brass,0,0,0.082);
    add(hub(0.066,0.028),enamel,0,0,0.087);
  });
}

function armillary() {
  return casting(add => {
    add(ring(0.408,0.021),brass);
    add(ring(0.358,0.024).rotateX(1.10),brass,0,0,0,-0.85);
    add(ring(0.324,0.018).rotateX(1.04),copper,0,0,0,0.85);
    for (const side of sides) add(new THREE.OctahedronGeometry(0.062),brass,0,side*0.392,0);
    add(new THREE.IcosahedronGeometry(0.126,1),enamel);
  });
}

function bed() {
  return casting(add => {
    for (const side of sides) {
      add(bar(3.68,1.02,0.18),night,side*2.23,0,-0.41);
      for (const y of [-0.486,0.486]) {
        add(bar(3.73,0.05,0.23),brass,side*2.23,y,-0.33);
        add(bar(3.67,0.086,0.17),enamel,side*2.23,y*0.84,-0.28);
      }
      for (const x of [0.43,1.29,2.87,4.02]) {
        add(bar(0.069,0.94,0.14),copper,side*x,0,-0.245);
        for (const s of sides) add(hub(0.041,0.058),brass,side*x,0.401*s,-0.159);
      }
      for (const x of [0.84,1.67,2.39,waterX]) {
        add(hub(0.09,0.28),brass,side*x,0,-0.173);
        for (const r of [0.213,0.293]) add(ring(r,0.014),enamel,side*x,0,-0.3);
      }
    }
  });
}

function sunMirror() {
  const sun = new THREE.Mesh(casting(add => {
    for (const r of [0.4,0.48,0.85,0.91]) add(ring(r,0.019),brass);
    for (let j=0; j<32; j++) {
      const a = turn*j/32;
      if (j % 2) add(bar(0.24,0.026,0.023),brass,0.65*Math.cos(a),0.65*Math.sin(a),0,a);
      else {
        const length = j%4 ? 0.56 : 0.76;
        const ray = new THREE.OctahedronGeometry(1).scale(length/2,0.065,0.066);
        add(ray,copper,(0.5+length/2)*Math.cos(a),(0.5+length/2)*Math.sin(a),0,a);
      }
    }
    add(new THREE.IcosahedronGeometry(0.36,2),0xffea9e);
  }),new THREE.MeshBasicMaterial({vertexColors:true, toneMapped:false}));
  sun.rotation.x = Math.PI/2;
  sun.position.set(0,10.29,-4.8);
  sun.scale.setScalar(1.22);
  sun.name = '日曜镜';
  return sun;
}

type Spark = { x: number; y: number; z: number; size: number; stage: number; trail: boolean };
const driveFinish = () => new THREE.MeshStandardMaterial({ vertexColors:true, metalness:0.51, roughness:0.32 });
const makeBank = (geo: THREE.BufferGeometry, count: number) => {
  const mesh = new THREE.InstancedMesh(geo, driveFinish(), count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  return mesh;
};

export class RestorationGallery {
  readonly group = new THREE.Group();
  private state = restorationState(0,0);
  private readonly wheel = makeBank(drive(true),2);
  private readonly gear = makeBank(drive(false),4);
  private readonly orbits = makeBank(armillary(),2);
  private readonly mirror = sunMirror();
  private readonly sky: THREE.LineSegments<THREE.BufferGeometry,THREE.LineBasicMaterial>;
  private readonly lamps: THREE.InstancedMesh;
  private readonly beads: Spark[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly accents = colors.map(c => new THREE.Color(c));
  private readonly sun = new THREE.Color(0xffe29a);
  private previous = -1;
  private lastMotion = -1;
  private lastStill = false;
  private changeAt = -5;
  private lit = -1;

  constructor(lens: THREE.Texture) {
    this.group.name = '遗迹机芯';
    this.wheel.name = '引水轮';
    this.gear.name = '传动轴';
    this.orbits.name = '定星环';
    const base = new THREE.Mesh(bed(),driveFinish());
    base.position.set(0,originY,planeZ);
    this.group.add(base,this.wheel,this.gear,this.orbits);
    const lines: number[] = [];
    const point = (x:number,y:number,z:number,size:number,stage:number,trail=false) =>
      this.beads.push({ x,y,z,size,stage,trail });
    // The constellation is suspended just below the engraved ceiling.
    for (const side of sides) {
      for (const x of [0.84,1.67,2.39,waterX]) {
        point(side*x,originY,planeZ+0.14,0.42,x>3 ? 0 : x>1 ? 1 : 2);
      }
      for (let i=0; i<25; i++) point(side*(0.52+i*0.143),1.902,planeZ+0.01,0.175,0,true);
      for (let i=0; i<12; i++) point(side*(1.375+i*0.12),2.724,planeZ-0.12,0.146,1,true);
      const path = [[0.28,-3.3],[1.32,-4.23],[2.13,-2.4],[3.36,-3.77],[4.81,-2.44],[5.76,-4.19],[4.45,-5.82],[3.36,-3.77]];
      let last: number[] | undefined;
      for (let i=0; i<path.length; i++) {
        const [x,z] = path[i]!;
        const dot = [side*x!,10.51,z!];
        if (last) lines.push(...last,...dot);
        last = dot;
        if (i < path.length-1) point(dot[0]!,10.49,z!,i%3 ? 0.56 : 0.92,2);
      }
      // Two rows of sunrise lamps follow the upper bed, behind the rail exits.
      for (let i=0; i<15; i++) {
        const x = side * (0.55 + 0.239*i);
        point(x,2.788,planeZ+0.04,0.28,3,true);
      }
    }
    point(0,9.84,-4.8,3.68,3);
    const constellation = new THREE.BufferGeometry();
    constellation.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
    this.sky = new THREE.LineSegments(constellation,new THREE.LineBasicMaterial({
      color:0x9cf6ff, transparent:true, opacity:0.76, depthWrite:false, toneMapped:false,
    }));
    this.lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
      map:lens, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true,
      fog:false, toneMapped:false, side:THREE.DoubleSide,
    }),this.beads.length);
    this.lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.lamps.frustumCulled = false;
    this.group.add(this.lamps,this.sky,this.mirror);
    this.animate(0,true);
  }

  setProgress(cores:number, points:number) {
    if (this.state.completed !== Math.floor((cores * CORE_COST + points) / PART_COST)) {
      this.state = restorationState(cores,points);
    }
  }

  private previewPart?: number;
  private previewState = restorationState(0,0);

  preview(part?: number) {
    if (this.previewPart === part) return;
    this.previewPart = part;
    if (part !== undefined) this.previewState = restorationState(0,(part+1)*PART_COST);
    this.previous = -1;
    this.lit = -1;
  }

  private get active() { return this.previewPart === undefined ? this.state : this.previewState; }
  get dawn() { return this.active.power[3] === true; }

  update(show: CabinetShow) {
    this.animate(show.time,show.steady);
  }

  private animate(time:number, still:boolean) {
    const { completed, power, generation } = this.active;
    const changed = completed !== this.previous;
    if (!changed && still === this.lastStill && (still || !completed || time-this.lastMotion < 1/30)) return;
    this.lastStill = still;
    this.lastMotion = time;
    if (changed) {
      if (this.previous >= 0 && completed === this.previous+1) {
        this.lit = (completed-1)%4;
        this.changeAt = time;
      }
      this.previous = completed;
      this.sky.visible = !!power[2];
      this.mirror.visible = this.dawn;
      this.lamps.visible = completed > 0;
      for (const [i,mesh] of [this.wheel,this.gear,this.orbits].entries()) {
        mesh.material.color.setScalar(power[i] ? 1.36 : 0.42);
        mesh.material.emissive.copy(this.accents[i]!).multiplyScalar(power[i] ? 0.18 : 0);
      }
    }
    const t = still ? 0 : time;
    if (this.mirror.visible) this.mirror.rotation.z = 0.08*t;
    const m = this.matrix;
    for (let i=0;i<2;i++) {
      const s = sides[i]!;
      const phase = power[0] ? s*t*0.81 : 0;
      this.wheel.setMatrixAt(i,m.makeRotationZ(phase).setPosition(s*waterX,originY,planeZ));
      const a = power[1] ? phase*1.4 : 0;
      this.gear.setMatrixAt(i*2,m.makeRotationZ(a).setPosition(s*2.39,originY,planeZ));
      this.gear.setMatrixAt(i*2+1,m.makeRotationZ(Math.PI/16-a).setPosition(s*1.67,originY,planeZ));
      this.orbits.setMatrixAt(i,m.makeRotationZ(power[2] ? -phase*0.67 : 0).setPosition(s*ringX,originY,planeZ));
    }
    for (const mesh of [this.wheel,this.gear,this.orbits]) mesh.instanceMatrix.needsUpdate = true;
    if (!completed) return;
    let index = 0;
    for (const b of this.beads) {
      if (!power[b.stage]) continue;
      const ceiling = b.y > 10;
      const wave = still ? 0.4 : (0.5+0.5*Math.cos(4.2*t+Math.abs(b.x)*5.8))**3;
      const flash = !still && b.stage === this.lit ? Math.max(0,1-(time-this.changeAt)/2) : 0;
      const size = b.size*(1+flash*0.65);
      m.makeRotationX(ceiling ? Math.PI/2 : 0).scale(this.scale.set(size,size,1)).setPosition(b.x,b.y,b.z);
      this.lamps.setMatrixAt(index,m);
      this.tint.copy(this.accents[b.stage]!).lerp(b.stage === 3 ? this.accents[0]! : this.sun,((generation[b.stage]!-1)%3)*0.24)
        .multiplyScalar((b.trail ? 0.52+wave : 1.32+wave*0.32)+flash);
      this.lamps.setColorAt(index++,this.tint);
    }
    this.lamps.count = index;
    this.lamps.instanceMatrix.needsUpdate = this.lamps.instanceColor!.needsUpdate = true;
  }
  private readonly scale = new THREE.Vector3();
}
