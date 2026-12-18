import * as THREE from 'three';
import { CURTAIN, FOUNDRY_Y, FOUNDRY_RADIUS, PORT_Z, PORTS, type JackpotPayout } from '../experiment/JackpotPayout';
import type { CabinetShow } from './CabinetShow';

const tau = 2*Math.PI;
function ease(x: number) {
  const f = THREE.MathUtils.clamp(x,0,1);
  return f*f*(3-2*f);
}
const bright = (color: number) => new THREE.MeshBasicMaterial({color,toneMapped:false});
function metal(color: number) {
  return new THREE.MeshStandardMaterial({color,metalness:0.56,roughness:0.24});
}
function lathe(group: THREE.Group, mat: THREE.Material, y: number, top: number, base: number, height: number) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top,base,height,40),mat);
  mesh.position.y = y;
  group.add(mesh);
  return mesh;
}
function halo(group: THREE.Group, mat: THREE.Material, radius: number, width: number) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius,width,6,80),mat);
  group.add(ring);
  ring.rotation.x = Math.PI/2;
  return ring;
}

function gasGiant() {
  const canvas = document.createElement('canvas');
  canvas.width=512; canvas.height=256;
  const c = canvas.getContext('2d')!;
  const palette = ['#8d1024','#c92614','#f75616','#ff9031','#ffce64','#fff19a'];
  for (let i=-14;i<270;i++) {
    const k = Math.sin(i*0.21)+Math.sin(i*0.047)+0.52*Math.sin(i*0.91);
    c.strokeStyle = palette[Math.floor((k+2.6)*1.14)]!;
    c.lineWidth = 2;
    c.beginPath();
    for (let x=0;x<=512;x+=2) {
      const a = tau*x/512;
      c.lineTo(x,i+6*Math.sin(a*2+i*0.061)+3*Math.sin(a*5+i*0.12)+2*Math.sin(a*11+i*0.22));
    }
    c.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const planet = new THREE.Mesh(new THREE.SphereGeometry(1,48,28),
    new THREE.MeshStandardMaterial({map,roughness:0.58,emissiveMap:map,emissive:0xff8636,emissiveIntensity:0.55}));
  planet.rotation.z = 0.34;
  return planet;
}

/** All geometry here is light or scenery. Only the simulation creates prize balls. */
export class JackpotStage {
  readonly group = new THREE.Group();
  private readonly orbit = new THREE.Group();
  private readonly planet = gasGiant();
  private readonly ship = new THREE.Group();
  private readonly dispenser = new THREE.Group();
  private readonly rotor = new THREE.Group();
  private readonly crucible = new THREE.Group();
  private readonly furnace = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42,1),bright(0xffb630));
  private readonly seals = new THREE.InstancedMesh(new THREE.TorusGeometry(0.25,0.054,6,28),bright(0xfff282),3);
  private readonly embers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.18),bright(0xff400f),3);
  private readonly constellations = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.125),bright(0xfff0ae),20);
  private readonly aura: THREE.Mesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
  private readonly gold = metal(0xeb9d30);
  private readonly ice = bright(0x8afffb);
  private readonly sun = bright(0xffed93);
  private readonly matrix = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), bright(0xffffff),260);
  private readonly chips = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),bright(0xffffff),52);
  private readonly ports = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16,0.127,0.18,12),this.ice,PORTS.length);
  private readonly rays = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075,0.2,1,10,1,true),
    new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}),PORTS.length);
  private readonly hoops = new THREE.InstancedMesh(new THREE.TorusGeometry(1,0.016,5,72),bright(0xffffff),5);

  constructor(lens: THREE.Texture) {
    this.aura = new THREE.Mesh(new THREE.PlaneGeometry(7.2,7.2),new THREE.MeshBasicMaterial({
      map:lens,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    }));
    const night = metal(0x123948);
    const hull = metal(0xc37d2f);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.22,1.54,72),
      new THREE.MeshBasicMaterial({color:0xfc8b22,transparent:true,opacity:0.7,side:THREE.DoubleSide,depthWrite:false}));
    ring.rotation.x=Math.PI/2;
    this.orbit.add(ring);
    halo(this.orbit,this.sun,1.17,0.028);
    halo(this.orbit,this.sun,1.57,0.024);
    halo(this.orbit,this.gold,1.69,0.045);

    // A brass survey vessel, with a powered rim and a turning crown of vanes.
    lathe(this.ship,night,0,1.79,1.25,0.31);
    lathe(this.ship,this.ice,0.145,1.82,1.8,0.075);
    lathe(this.ship,hull,0.285,0.77,1.81,0.22);
    lathe(this.ship,this.gold,0.43,0.67,0.84,0.12);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.73,32,12,0,tau,0,Math.PI/2),metal(0x0ca3b5));
    dome.position.y=0.47;
    dome.scale.y=0.73;
    this.ship.add(dome,this.rotor);
    const vanes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14,0.11,0.95),this.gold,18);
    const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22,0.08,0.13),this.ice,18);
    for (let i=0;i<18;i++) {
      const a = tau*i/18;
      this.matrix.rotation.set(0,a,0);
      this.matrix.rotateX(0.21);
      this.matrix.position.set(1.27*Math.sin(a),0.33,1.27*Math.cos(a));
      this.matrix.updateMatrix();
      vanes.setMatrixAt(i,this.matrix.matrix);
      this.matrix.position.set(1.62*Math.sin(a),0.061,1.62*Math.cos(a));
      this.matrix.updateMatrix();
      windows.setMatrixAt(i,this.matrix.matrix);
    }
    this.rotor.add(vanes,windows);

    lathe(this.dispenser,night,0.36,0.52,0.3,0.46);
    lathe(this.dispenser,this.ice,0.54,0.55,0.55,0.105);
    lathe(this.dispenser,this.gold,0.64,0.41,0.6,0.1);
    lathe(this.dispenser,this.gold,0.06,0.64,0.53,0.26);
    lathe(this.dispenser,night,-0.24,0.48,0.24,0.38);
    halo(this.dispenser,this.ice,0.52,0.065);
    this.dispenser.add(this.ports,this.crucible);
    this.crucible.position.y=0.87;
    this.crucible.add(this.furnace);
    const rim = halo(this.crucible,this.gold,0.74,0.105);
    rim.rotation.x=0;
    const seats = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.135,0.15,0.11,12),night,8);
    const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(0.084,8,6),this.ice,8);
    for(let i=0;i<8;i++) {
      const a = tau*i/8;
      this.matrix.position.set(0.72*Math.cos(a),0.72*Math.sin(a),0.11);
      this.matrix.rotation.set(Math.PI/2,0,0);
      this.matrix.updateMatrix();
      seats.setMatrixAt(i,this.matrix.matrix);
      this.matrix.position.z=0.17;
      this.matrix.updateMatrix();
      cores.setMatrixAt(i,this.matrix.matrix);
    }
    this.crucible.add(seats,cores);
    this.group.add(this.seals,this.embers,this.constellations);
    PORTS.forEach((_,i)=>{
      const a=tau*i/PORTS.length;
      this.ports.setMatrixAt(i,new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeRotationZ(-1.02))
        .setPosition(FOUNDRY_RADIUS*Math.cos(a),0,FOUNDRY_RADIUS*Math.sin(a)));
    });
    this.group.add(this.planet,this.orbit,this.ship,this.dispenser,this.sparks,this.hoops,this.chips,this.rays,this.aura);
    for (const mesh of [this.sparks,this.hoops,this.chips,this.rays,this.seals,this.embers,this.constellations]) {
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
  }

  dispose() { this.planet.material.map?.dispose(); }

  private plot(mesh: THREE.InstancedMesh,i: number,color: THREE.Color) {
    this.matrix.updateMatrix();
    mesh.setMatrixAt(i,this.matrix.matrix);
    mesh.setColorAt(i,color);
    if (i === mesh.count-1) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor!.needsUpdate=true;
    }
  }

  update(payout: JackpotPayout,show: CabinetShow,low: boolean,tower?: THREE.Vector3) {
    const t = payout.elapsed;
    const star = payout.id==='star', ember = payout.id==='ember';
    const enter = show.steady ? 1 : ease(t/1.65);
    const open = ease((t-2.1)/0.65);
    const exit = ease(payout.finale/CURTAIN);
    const flow = show.steady ? 0 : t;
    const strike = show.steady ? 0 : 1-ease((t-payout.lastRelease)/0.32);
    const power = show.steady ? 0.35 : Math.min(1,show.lightPower*0.4);
    const z = star ? tower?.z ?? 1.34 : PORT_Z;
    const y = star ? Math.max(0.2,tower?.y ?? 0.2) : 4.52;
    const x = star ? tower?.x ?? 0 : 0;
    const scale = (0.15+0.85*enter)*(1-exit);
    this.planet.visible = this.orbit.visible = ember;
    this.ship.visible = this.dispenser.visible = payout.id==='forge';
    this.aura.position.set(x,y,z-0.95);
    this.aura.material.color.copy(show.tint);
    this.aura.material.opacity = scale*(0.45+power*0.48);
    this.seals.visible = this.embers.visible = ember;
    if (ember) {
      const crates=payout.amount>=300?1-ease((payout.sent-300)/86):0;
      this.planet.position.set(-4.4*(1-enter),y+1.48*(1-enter)+1.52*crates,z-2.9*(1-enter)-crates);
      this.planet.rotation.y=flow*0.72;
      this.planet.scale.setScalar(scale*(1.16-0.79*open-0.33*payout.sent/payout.amount+power*0.076));
      this.orbit.position.copy(this.planet.position);
      this.orbit.rotation.set(0.11*Math.sin(flow),flow*0.32,0.34*Math.cos(flow*0.68));
      this.orbit.scale.setScalar((1.17+0.14*open)*scale);
      // The three earned seals converge to ignite the core, then orbit the rain.
      for (let i=0;i<3;i++) {
        const a = i*tau/3 + flow*1.58;
        const r = 1.68-1.47*ease((t-1.53)/0.65)+1.7*open;
        this.matrix.position.copy(this.planet.position);
        this.matrix.position.x+=Math.cos(a)*r;
        this.matrix.position.y+=Math.sin(a)*r*0.41;
        this.matrix.position.z+=Math.sin(a)*r*0.9;
        this.matrix.rotation.set(-0.37,0,a);
        const size = (0.7+0.45*strike)*scale*ease((t-0.28*i)/0.55);
        this.matrix.scale.setScalar(size);
        this.matrix.updateMatrix();
        this.seals.setMatrixAt(i,this.matrix.matrix);
        this.matrix.scale.set(size,1.3*size,size);
        this.matrix.rotation.z=0;
        this.matrix.updateMatrix();
        this.embers.setMatrixAt(i,this.matrix.matrix);
      }
      this.seals.instanceMatrix.needsUpdate=this.embers.instanceMatrix.needsUpdate=true;
    } else if (!star) {
      const depart = ease((t-2.34)/1.18);
      this.ship.position.set((1-enter)*5.8-6.4*depart,4.64+0.09*Math.sin(flow*3)+depart*1.2,z-2.3*(1-enter));
      this.ship.scale.setScalar(1-depart);
      this.ship.rotation.z = 0.32*(1-enter)-0.26*depart;
      this.rotor.rotation.y=flow*0.98;
      this.dispenser.position.set((1-enter)*5.8,THREE.MathUtils.lerp(4.36,FOUNDRY_Y,ease((t-1.6)/0.88)),z-2.3*(1-enter));
      this.dispenser.scale.setScalar((0.25+0.75*open)*(1-exit));
      this.crucible.scale.setScalar(ease((t-2.28)/0.95));
      this.crucible.rotation.z=flow*0.95;
      this.furnace.rotation.y=flow*1.3;
      this.furnace.scale.setScalar(0.85+0.33*strike);
      this.furnace.material.color.setHSL(0.059+0.048*strike,1,0.56+strike*0.22);
    }
    this.rays.visible = ember && open>0 && !payout.finale;
    if (this.rays.visible) {
      this.rays.material.opacity = (0.095+power*0.11+strike*0.2)*open;
      PORTS.forEach((px,i)=>{
        this.matrix.position.set(px,2.35,z);
        this.matrix.rotation.set(0,0,0);
        this.matrix.scale.set(1,2.42,1);
        this.plot(this.rays,i,this.color.setHex(ember ? 0xff9830 : 0x48fff5));
      });
    }
    this.chips.visible = ember && open>0 && !show.steady;
    if (this.chips.visible) {
      this.chips.count=low ? 28 : 52;
      for(let i=0;i<this.chips.count;i++) {
        const a = i*2.399+flow*0.88;
        const d = (0.58+1.52*((i*0.37+flow*0.22)%1))*open;
        this.matrix.position.set(Math.sin(a)*d,y+Math.sin(2*a+flow)*0.38-0.33*d,z+Math.cos(a)*d*0.66);
        this.matrix.rotation.set(a+flow,i,flow*3);
        this.matrix.scale.setScalar(scale*(0.046+0.093*(i%7)/6)*(1.66-0.87*open));
        this.plot(this.chips,i,this.color.setHSL(0.028+(i%6)*0.019,1,0.65));
      }
    }
    this.hoops.visible = this.constellations.visible = star;
    if (star) {
      for(let i=0;i<this.hoops.count;i++) {
        const f = (flow*0.45 + i/this.hoops.count)%1;
        this.matrix.position.set(x,0.22+f*Math.max(1.7,y+0.46),z);
        this.matrix.rotation.set(Math.PI/2+0.085*Math.cos(flow+i),0.12*Math.sin(flow+i),0);
        this.matrix.scale.setScalar((0.84+0.34*f+exit*1.1)*scale);
        this.plot(this.hoops,i,this.color.setHex(i%2 ? 0xffea8a : 0x7bffff));
        const radius = this.matrix.scale.x;
        for (let n=0;n<4;n++) {
          const a = tau*n/4 + i + flow*1.8;
          this.matrix.position.set(x+radius*Math.cos(a),0.22+f*Math.max(1.7,y+0.46),z+radius*Math.sin(a));
          this.matrix.rotation.set(0,a,0);
          this.matrix.scale.set(0.72*scale,1.7*scale,0.72*scale);
          this.matrix.updateMatrix();
          this.constellations.setMatrixAt(i*4+n,this.matrix.matrix);
        }
        this.constellations.instanceMatrix.needsUpdate=true;
      }
    }
    this.sparks.count = show.steady ? 0 : low ? 100 : 260;
    for (let i=0;i<this.sparks.count;i++) {
      const f = (i*0.618+flow*(0.32+0.07*(i%5)))%1;
      const a = i*2.4+flow;
      const band = i%3;
      const d = (0.92+0.96*f)*scale;
      if (band===0) this.matrix.position.set(x+d*Math.cos(a),y+1.1-2.4*f,z+d*Math.sin(a));
      else {
        const side = band===1 ? 1 : -1;
        this.matrix.position.set(side*(2.15+0.78*f*Math.sin(a)),0.24+f*(3.7+2.3*Math.sin(i)),0.55+4.6*((i*0.39)%1));
      }
      this.matrix.rotation.set(f*3,a,Math.sin(i)*0.45);
      const w = (0.025+power*0.018)*Math.sin(Math.PI*f)*(1-exit);
      this.matrix.scale.set(w,w*(i%4===0 ? 6 : 2.3),w);
      const hue = ember ? 0.02+(i%8)*0.013 : star ? 0.49+0.02*(i%10) : i%2 ? 0.115 : 0.46;
      this.plot(this.sparks,i,this.color.setHSL(hue,0.96,0.64+0.24*f));
    }
  }
}
