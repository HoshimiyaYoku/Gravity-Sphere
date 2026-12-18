import * as THREE from 'three';
import { approachLight, lightLip } from '../art/ApproachLight';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bumpers, FORGE, forgeAward, forgeMesh, meteorCounts, wells, type Forge } from './Forge';

const tau = Math.PI * 2;
type Ink = CanvasRenderingContext2D;
const brass = '#ffd97c', mint = '#76ffe2', ivory = '#fff3d2';

function texture(size: number, paint: (c: Ink) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(size / 2, size / 2);
  paint(ctx);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function ring(c: Ink, x: number, y: number, r: number, color: string, width: number) {
  c.beginPath(); c.arc(x, y, r, 0, tau);
  c.lineWidth = width; c.strokeStyle = color; c.stroke();
}

function face(c: Ink, scout=false) {
  const gold = c.createRadialGradient(0, 0, 65, 0, 0, 384);
  for (const [t, color] of [[0, scout?'#e2a554':'#ffb43c'], [0.24,scout?'#426dda':'#a82b66'], [0.58, '#131438'], [0.82, '#164375'], [0.92, '#111e44'], [1, '#090f2d']] as const) {
    gold.addColorStop(t, color);
  }
  c.fillStyle = gold; c.fillRect(-384, -384, 768, 768);
  for (let i=0; i<680; i++) {
    const x=Math.sin(i*7.51)*353,y=Math.sin(i*1.743)*354;
    c.fillStyle=i%9?'#9df2ffb8':'#fff8c4';
    c.fillRect(x,y,2,2);
    if(!(i%13)){ c.fillRect(x-4,y,10,1); c.fillRect(x,y-4,1,10); }
  }
  for(let i=0;i<12;i++) {
    c.rotate(tau/12); c.beginPath();c.moveTo(0,67);
    c.bezierCurveTo(61,126,-35,143,26,190);
    c.strokeStyle=scout?'#7abfff':'#ffbb57'; c.lineWidth=3;c.stroke();
    c.beginPath(); c.ellipse(0,0,168,82,0.5,0,Math.PI); c.lineWidth=1.5;c.stroke();
  }
  for (const r of [69, 76, 175, 180, 321, 330, 360, 374]) ring(c, 0, 0, r, scout?'#80ebff':brass, 2);
  for (let i = 0; i < 64; i++) {
    c.rotate(tau / 64);
    c.fillStyle = i % 4 ? '#efb95c' : '#fff4c7';
    c.fillRect(-3, 335, 6, 18);
    if (i % 8 === 4) {
      c.fillRect(-1, 89, 2, 78);
      c.save(); c.translate(0, 152); c.rotate(Math.PI / 4);
      c.fillRect(-10, -10, 20, 20); c.restore();
    }
  }
  for (const [i, w] of wells.entries()) {
    const x = w.x * 384 / FORGE.rim, z = w.z * 384 / FORGE.rim;
    const color = !i?'#fff587':scout?'#99edff':!w.award?mint:'#ffc383';
    ring(c, x, z, 64, '#171235', 8);
    ring(c, x, z, 62, color, 4);
  }
}

function labelMap(label: string, scout=false) {
  return texture(128, c => {
    const bonus = label === '+1', jp = label === 'JP';
    const color = jp ? '#fff695' : bonus ? mint : ivory;
    c.fillStyle = scout? (label==='6'?'#c55112':label==='5'?'#8134a1':label==='4'?'#1b518d':'#18304a'):jp ? '#ca3909' : bonus ? '#005751' : '#161629';
    c.fillRect(-64, -64, 128, 128);
    ring(c, 0, 0, 59, color, 5);
    c.textAlign = 'center'; c.fillStyle = color;
    c.font = '1000 70px system-ui'; c.fillText(label, 0, 25, 105);
  });
}

const standard = (color: number, metalness = 0.46, roughness = 0.3) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

function hoop(radius: number, y: number, thickness = 0.035) {
  return new THREE.TorusGeometry(radius, thickness, 6, 64).rotateX(-Math.PI / 2).translate(0, y, 0);
}

// Local x/z is the Rapier deck. The screen uses a second view of these meshes,
// with the same geometry, materials and ball poses. It never runs a second draw.
export class ForgeView {
  readonly machine = new THREE.Group();
  readonly assembly = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly scouts:THREE.Mesh[]=[];
  private readonly first=texture(768,c=>face(c,true));
  private readonly prize=texture(768,face);
  private readonly plate=new THREE.MeshStandardMaterial({ map:this.prize,metalness:0.18,roughness:0.51 });
  private readonly tail=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,5),
    new THREE.MeshBasicMaterial({transparent:true,opacity:0.46,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}),FORGE.capacity*16);
  private readonly paths=new Map<number,THREE.Vector3[]>();
  private readonly transform=new THREE.Matrix4();
  private readonly heat=new THREE.Color();
  private readonly fire=new THREE.Color(0xffd558);
  private readonly labels: THREE.Mesh[] = [];
  private readonly seated: THREE.Mesh[] = [];
  private readonly moving: THREE.Mesh[] = [];
  private readonly shadows: THREE.Mesh[] = [];
  private readonly core = approachLight(0xffc04d);
  private readonly flare = new THREE.Mesh(new THREE.RingGeometry(0.39, 0.425, 40),
    new THREE.MeshBasicMaterial({ color: 0xfff399, transparent: true, toneMapped: false, depthWrite: false }));
  private lastHit = -10;
  private count = 0;

  constructor() {
    const assembly = this.assembly;
    const gold = standard(0xf2b84c, 0.63);
    const enamel = standard(0x173348);
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffdc70, toneMapped: false });
    const { vertices, indices, glassStart, glassEnd } = forgeMesh();
    const deck = new THREE.BufferGeometry();
    deck.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    deck.setIndex(new THREE.BufferAttribute(indices, 1));
    const uv = [];
    for (let i = 0; i < vertices.length; i += 3) {
      uv.push(0.5 + vertices[i]! / (2 * FORGE.rim), 0.5 - vertices[i+2]! / (2 * FORGE.rim));
    }
    deck.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    deck.computeVertexNormals();
    deck.addGroup(0, glassStart, 0);
    deck.addGroup(glassStart, glassEnd - glassStart, 1);
    deck.addGroup(glassEnd, indices.length - glassEnd, 2);
    const plate=this.plate;
    this.tail.frustumCulled=false;
    this.tail.count=0;
    assembly.add(this.tail);
    const glass = new THREE.MeshBasicMaterial({ color: 0x99eaff, transparent: true, opacity: 0.055,
      depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    const casting = new THREE.Mesh(deck, [plate, glass, standard(0x683324)]);
    this.rotor.add(casting);
    assembly.add(this.rotor);
    const shell = new THREE.CylinderGeometry(1.90, 1.82, 1.08, 64, 1, true).translate(0, -0.03, 0);
    assembly.add(new THREE.Mesh(shell, enamel));
    assembly.add(new THREE.Mesh(new THREE.RingGeometry(1.77, 1.92, 64)
      .rotateX(-Math.PI/2).translate(0, 0.578, 0), gold));
    assembly.add(new THREE.Mesh(mergeGeometries([hoop(1.91, 0.54, 0.07), hoop(1.89, -0.42, 0.065),
      hoop(1.85, -0.56), ...bumpers.map(b => new THREE.SphereGeometry(b.radius, 14, 10).translate(b.x,b.y,b.z))]), gold));
    assembly.add(new THREE.Mesh(mergeGeometries([hoop(1.80, 0.58, 0.037), hoop(1.907, 0.37, 0.028),
      hoop(1.91, -0.29), ...bumpers.map(b => hoop(0.109, 0.128, 0.022).translate(b.x, b.y, b.z))]), lamp));
    const marble = new THREE.SphereGeometry(FORGE.radius, 24, 16);
    const active = standard(0xfff5c2, 0.12, 0.17);
    active.map=texture(256,c=>{
      c.fillStyle='#ff9122'; c.fillRect(-128,-128,256,256);
      for(let i=0;i<65;i++) {
        c.fillStyle=['#fff2b4','#ffce39','#e53616','#ff680d','#fffbe2'][i%5]!;
        c.beginPath();c.ellipse(Math.cos(i*74)*119,Math.sin(i*32)*117,43+18*Math.sin(i),5,0.3,0,tau);c.fill();
      }
    });
    active.emissiveMap=active.map;
    active.emissive.setHex(0xffe190);
    const occupied = standard(0x38cbea, 0.33, 0.2);
    occupied.emissive.setHex(0x064558);
    const sun = standard(0xffbe31, 0.38, 0.19);
    sun.emissive.setHex(0xc35404);
    const disc = new THREE.CircleGeometry(0.256, 32).rotateX(-Math.PI / 2);
    const inks = new Map<string, THREE.Material>();
    for (const [i, w] of wells.entries()) {
      if (!inks.has(w.label)) inks.set(w.label, new THREE.MeshBasicMaterial({ map: labelMap(w.label), toneMapped: false }));
      const label = new THREE.Mesh(disc, inks.get(w.label));
      label.position.set(w.x, -0.022, w.z);
      this.labels.push(label);
      const number=String(meteorCounts[i]);
      if(!inks.has(number)) inks.set(number,new THREE.MeshBasicMaterial({map:labelMap(number,true),toneMapped:false}));
      const scout=new THREE.Mesh(disc,inks.get(number));
      scout.position.copy(label.position);
      scout.visible=false;
      this.scouts.push(scout);
      this.rotor.add(scout);
      const seated = new THREE.Mesh(marble, i === 0 ? sun : occupied);
      seated.position.set(w.x, FORGE.seat, w.z);
      seated.visible = false;
      this.seated.push(seated);
      this.rotor.add(label, seated);
    }
    this.flare.rotation.x = -Math.PI / 2;
    this.flare.visible = false;
    this.rotor.add(this.flare, this.core);
    const shade = new THREE.MeshBasicMaterial({ map: texture(64, c => {
      const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 32);
      gradient.addColorStop(0, '#06001be6'); gradient.addColorStop(1, '#06001b00');
      c.fillStyle = gradient; c.fillRect(-32,-32,64,64);
    }), transparent: true, depthWrite: false });
    for (let i = 0; i < FORGE.capacity; i++) {
      const ball = new THREE.Mesh(marble, active);
      const shadow = new THREE.Mesh(disc, shade);
      ball.visible = shadow.visible = false;
      this.moving.push(ball); this.shadows.push(shadow);
      assembly.add(shadow, ball);
    }
    this.machine.add(assembly);
    this.machine.rotation.x = FORGE.tilt;
    // Only the player camera sees the chute above the live overhead lens.
    const { x, y, z } = FORGE.release;
    this.machine.add(new THREE.Mesh(mergeGeometries([
      new THREE.CylinderGeometry(0.35, 0.35, 0.64, 24, 1, true).translate(x,y+0.55,z),
      new THREE.CylinderGeometry(0.065, 0.065, 2.9, 10).translate(x,1.52,-1.94),
      new THREE.BoxGeometry(0.14,0.12,0.91).translate(x,2.93,-1.52),
      hoop(0.36, y+0.26, 0.05).translate(x,0,z), hoop(1.79,3.1,0.024),
      ...[-1,1].map(side => new THREE.CylinderGeometry(0.025, 0.025, 2.56, 8).translate(side*1.78,1.82,0)),
    ]), gold));
    this.machine.add(new THREE.Mesh(hoop(0.36, y+0.36, 0.03).translate(x,0,z), lamp));
  }

  update(board?: Forge, steady = false) {
    const angle = board?.angle ?? 0;
    this.rotor.rotation.y = -angle;
    const hits = board?.landings ?? [];
    const scouting=!!board?.scouting;
    this.plate.map=scouting?this.first:this.prize;
    for (const [i, label] of this.labels.entries()) {
      label.rotation.y = angle;
      this.seated[i]!.visible = hits.includes(i);
      label.visible = !scouting && !this.seated[i]!.visible;
      this.scouts[i]!.rotation.y=angle;
      this.scouts[i]!.visible=scouting;
    }
    this.tail.count=0;
    const active=new Set<number>();
    let nearest = Infinity;
    for (const [i, ball] of this.moving.entries()) {
      const p = board?.position(i), shadow = this.shadows[i]!;
      ball.visible = shadow.visible = !!p;
      if (!p) continue;
      ball.position.set(p.x, p.y, p.z);
      if (!steady && board) {
        const id=board.handle(i)!;
        active.add(id);
        ball.rotation.set(board.seconds*2.6,board.seconds*1.9,i);
        const path=this.paths.get(id)??[];
        if (!path.length||path[0]!.distanceToSquared(ball.position)>0.0025) {
          path.unshift(ball.position.clone());
          if(path.length>16) path.pop();
        }
        this.paths.set(id,path);
        for(let j=1;j<path.length;j++) {
          const t=1-j/16,r=FORGE.radius*t*0.85;
          this.tail.setMatrixAt(this.tail.count,this.transform.makeScale(r,r,r).setPosition(path[j]!));
          this.tail.setColorAt(this.tail.count++,this.heat.setHex(0xfc2108).lerp(this.fire,t*t).multiplyScalar(t));
        }
      }
      nearest = Math.min(nearest,Math.hypot(p.x,p.z,Math.max(0,p.y-FORGE.radius)));
      shadow.position.set(p.x, 0.014, p.z);
      shadow.scale.setScalar(1 + 0.24 * p.y);
    }
    for(const id of this.paths.keys()) if(!active.has(id)) this.paths.delete(id);
    if(this.tail.count){this.tail.instanceMatrix.needsUpdate=true;this.tail.instanceColor!.needsUpdate=true;}
    lightLip(this.core,0,0,wells[0]!.radius,nearest,board?.seconds ?? 0,steady || hits.includes(0));
    if (this.count !== hits.length) {
      this.count = hits.length;
      this.lastHit = board?.seconds ?? -10;
    }
    const age = board ? board.seconds - this.lastHit : 10;
    this.flare.visible = !steady && hits.length > 0 && age < 0.8;
    if (this.flare.visible) {
      const well = wells[hits.at(-1)!]!;
      this.flare.position.set(well.x, 0.035, well.z);
      this.flare.material.opacity = 1 - age / 0.8;
      this.flare.scale.setScalar(1 + age * 0.45);
    }
  }

  dispose() {
    const maps = new Set<THREE.Texture>();
    this.machine.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const mat of [o.material].flat()) if (mat.map) maps.add(mat.map);
    });
    maps.add(this.first); maps.add(this.prize);
    maps.forEach(map => map.dispose());
  }
}

export function paintForge(c: Ink, board: Forge, pending: string, paused: boolean, intro = false) {
  const { total, jackpot, shots } = board.score;
  const hits = board.landings, last = hits.at(-1);
  c.save();
  const bg = c.createRadialGradient(686, 269, 60, 686, 269, 560);
  bg.addColorStop(0, '#8c4624'); bg.addColorStop(0.55, '#341a22'); bg.addColorStop(1, '#0a1c28');
  c.fillStyle = bg; c.fillRect(0, 0, 1024, 576);
  for (let i = 0; i < 48; i++) {
    c.save(); c.translate(689, 282); c.rotate(i * tau / 48);
    c.fillStyle = '#fcc6563a'; c.fillRect(-1, 216, 3, i % 3 ? 28 : 48); c.restore();
  }
  ring(c, 689, 282, 245, '#ae7139', 2);
  if (!intro) for (const sign of [-1, 1]) {
    c.fillStyle = '#dfaf66';
    c.fillRect(214 + sign * 100, 48, sign * 72, 2);
    c.save(); c.translate(214 + sign * 172, 49); c.rotate(Math.PI / 4);
    c.fillRect(-4, -4, 8, 8); c.restore();
  }
  c.textAlign = 'center';
  function text(value: string, x: number, y: number, size: number, color = ivory, width = 380) {
    c.fillStyle = color; c.font = 'bold ' + size + 'px system-ui,sans-serif';
    c.fillText(value, x, y, width);
  }
  if (!intro) {
    text(paused ? '机台暂停' : '流 星 坠 落', 214, 58, 24, brass);
    text('星 炉  JP', 214, 128, 66);
  }
  if (board.scouting) {
    text('第一颗决定流星数量',214,228,35);
    text('3 ～ 6 球',214,317,62,brass);
    text('5 球双发　6 球三发',214,405,31,mint);
    text('首次入孔只抽数量，不计奖',512,552,28);
    c.restore(); return;
  }
  text((jackpot ? '中央命中  +' : '中央  JP  +') + board.central, 214, 179, 34, brass);
  c.fillStyle = '#153342'; c.fillRect(36,207,356,108);
  text('已落槽  ' + hits.length + ' / ' + shots, 214, 247, 30);
  for (let i = 0; i < shots; i++) {
    const x = 214 + (i - (shots - 1) / 2) * 44;
    ring(c, x, 281, 19, i < hits.length ? brass : i < board.released ? mint : '#7597a6', 3);
    if (i < hits.length) text(wells[hits[i]!]!.label, x, 289, 20, brass, 33);
    else if (i < board.released) text('●', x, 288, 20, mint);
  }
  text(board.finished ? '全数入槽' : last === undefined ? '绿色 +1  追加一球'
    : !wells[last]!.award ? '追加一球' : '入槽  +' + forgeAward(last, board.central) + ' 球', 214, 366, 34, mint);
  text(total ? 'WIN  ' + total : '等 待 入 槽', 214, 447, total ? 62 : 43, brass);
  text(board.finished ? '即将从上轨发奖' : '待投 ' + (shots - board.released) + '  ·  盘中 ' + board.airborne, 214, 489, 26);
  c.fillStyle = '#0b1925';
  c.fillRect(20, 524, 984, 43);
  text(pending || '弹力球入槽后占位    ·    奖球推出正面才入账', 512, 555, 25, '#daeddf', 938);
  c.restore();
}
