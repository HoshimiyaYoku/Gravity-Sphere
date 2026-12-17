import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MINI_GAME_BALLS, type MiniGameBall } from '../draw/miniGameDraw';
import { REWARD_GUIDES, SPECIAL_PORT, UPPER_FEED, UPPER_RAILS, upperRailGeometry } from '../experiment/tableLayout';
import { SCREEN_MOUNT } from './ObservatoryCabinet';
import type { CabinetShow } from './CabinetShow';

const tau = Math.PI*2;
const brass = 0xe6a859, dark = 0x123045, enamel = 0x116476, steel = 0xdaecee;
type Mount = THREE.Matrix4;
function frame(x:number,y:number,z:number,yaw=0,tilt=0) {
  return new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(x,y,z);
}

// Cast the stationary parts into one vertex-coloured mesh. Small illuminated
// markers share an instance batch even on the sloped rails.
export class Railworks {
  readonly group = new THREE.Group();
  private readonly crown: THREE.Mesh;
  private readonly lights: THREE.InstancedMesh;
  private readonly phases: number[] = [];
  private readonly lens = new THREE.Color(0x77f6ea);
  private readonly gold = new THREE.Color(0xffe895);
  private readonly color = new THREE.Color();
  private readonly jewel = new THREE.Color(0x77f6ea);
  private emission = 0;
  private readonly chamberStart: number;

  constructor() {
    const cast: THREE.BufferGeometry[] = [];
    const bulbs: THREE.Matrix4[] = [];
    function part(mount:Mount, form:THREE.BufferGeometry, tint:number, x:number,y:number,z:number) {
      const geo = form.index ? form.toNonIndexed() : form;
      if (geo !== form) form.dispose();
      geo.translate(x,y,z).applyMatrix4(mount);
      geo.deleteAttribute('uv');
      const rgb = new THREE.Color(tint);
      const colors = new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count*3),3);
      for(let i=0;i<colors.count;i++) colors.setXYZ(i,rgb.r,rgb.g,rgb.b);
      geo.setAttribute('color',colors);
      cast.push(geo);
    }
    const box = (m:Mount,tint:number,x:number,y:number,z:number,w:number,h:number,d:number) =>
      part(m,new THREE.BoxGeometry(w,h,d),tint,x,y,z);
    const rim = (m:Mount,y:number,r:number,t:number,tint=brass) =>
      part(m,new THREE.TorusGeometry(r,t,6,32).rotateX(Math.PI/2),tint,0,y,0);
    const mark = (m:Mount,x:number,y:number,z:number,w:number,h:number,d:number,phase:number) => {
      bulbs.push(m.clone().multiply(new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z)));
      this.phases.push(phase);
    };
    for(const side of UPPER_RAILS) {
      const { start,yaw,run,drop,length } = upperRailGeometry(side);
      const m = frame(...start,yaw,Math.atan2(drop,run));
      // Local Z follows the exact slope of the two Rapier capsules.
      for(const sign of [-1,1]) {
        const x = sign*UPPER_FEED.halfGauge;
        part(m,new THREE.CapsuleGeometry(UPPER_FEED.radius,length,3,10).rotateX(Math.PI/2),steel,x,0,length/2);
        box(m,dark,x,-0.074,length/2,0.078,0.092,length);
        box(m,brass,x+sign*0.039,-0.058,length/2,0.017,0.028,length);
        for(let i=0;i<11;i++) mark(m,x+sign*0.051,-0.094,(i+0.5)*length/11,0.024,0.028,0.177,i/12);
      }
      for(const u of [0.02,0.32,0.63,0.97]) {
        box(m,brass,0,-0.129,u*length,0.35,0.051,0.075);
        for (const sign of [-1,1]) box(m,brass,sign*0.161,-0.083,u*length,0.033,0.116,0.074);
      }
      const socket = frame(...start,yaw,Math.atan2(drop,run)-Math.PI/2);
      socket.setPosition(new THREE.Vector3(0,0.10,0).applyMatrix4(m));
      for(const d of [0.01,0.16]) rim(socket,-d,0.218,0.029);
      part(m,new THREE.CylinderGeometry(0.218,0.25,0.15,20,1,true).rotateX(Math.PI/2),enamel,0,0.10,0.077);
    }

    for(const {center,yaw,size} of REWARD_GUIDES) {
      const m = frame(...center,yaw);
      const len = size[2];
      box(m,enamel,0,0,0,...size);
      for(const sign of [-1,1]) {
        box(m,brass,0,sign*0.085,0,0.086,0.033,len);
        part(m,new THREE.CylinderGeometry(0.048,0.048,0.205,10),brass,0,0,sign*(len/2-0.025));
      }
      for(let i=0;i<6;i++) {
        const z = len*((i+0.5)/6-0.5);
        for (const sign of [-1,1]) mark(m,sign*0.04,0,z,0.012,0.052,0.138,i/6);
        mark(m,0,0.105,z,0.057,0.012,0.107,i/6);
      }
    }
    this.chamberStart = bulbs.length;
    const {x,y,z} = SPECIAL_PORT;
    const base = frame(x,y,z);
    const reach = z - SCREEN_MOUNT.z;
    const rise = y+0.16-2.54;
    const length = Math.hypot(reach,rise);
    const brace = frame(x,y+0.16,z,0,-Math.atan2(rise,reach));
    for(const sign of [-1,1]) {
      box(brace,dark,sign*0.258,0,-length/2,0.112,0.19,length);
      box(brace,brass,sign*0.258,0.105,-length/2,0.065,0.024,length);
    }
    // A fluted drop bell hangs between the two ordinary feeds.
    part(base,new THREE.CylinderGeometry(0.36,0.47,0.193,24,1,true),dark,0,-0.186,0);
    part(base,new THREE.CylinderGeometry(0.49,0.39,0.13,24),enamel,0,0.383,0);
    part(base,new THREE.SphereGeometry(0.36,24,10,0,tau,0,Math.PI/2).scale(1,0.53,1),dark,0,0.44,0);
    for(const [h,r] of [[-0.28,0.47],[-0.087,0.396],[0.328,0.42],[0.44,0.49],[0.51,0.344]] as const) rim(base,h,r,0.025);
    for(let i=0;i<12;i++) {
      const rib = frame(x,y,z,i*tau/12);
      if (i%2) box(rib,brass,0,0.12,0.396,0.042,0.44,0.043);
      mark(rib,0,-0.18,0.438,0.146,0.05,0.025,i/12);
      mark(rib,0,0.384,0.462,0.155,0.065,0.023,i/12);
    }
    this.crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.127),new THREE.MeshStandardMaterial({
      color:0x8ffce2,emissive:0x0d8791,metalness:0.36,roughness:0.18,
    }));
    this.crown.position.set(x,y+0.702,z);
    this.crown.scale.y = 1.34;
    const metal = new THREE.Mesh(mergeGeometries(cast),new THREE.MeshStandardMaterial({
      vertexColors:true,metalness:0.57,roughness:0.29,side:THREE.DoubleSide,
    }));
    for(const geo of cast) geo.dispose();
    this.lights = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial({toneMapped:false}),bulbs.length);
    bulbs.forEach((pose,i)=>{this.lights.setMatrixAt(i,pose);this.lights.setColorAt(i,this.lens);});
    this.lights.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.group.name = '星核舱与双轨';
    this.group.add(metal,this.crown,this.lights);
  }

  release(key:MiniGameBall | 'qualification') {
    this.emission = 1;
    this.jewel.setHex(key === 'qualification' ? 0xffc934 : MINI_GAME_BALLS[key].color);
  }

  reset() { this.emission = 0; }

  update(show: CabinetShow, dt:number) {
    this.emission = Math.max(0,this.emission-dt/1.16);
    const hot = this.emission > 0;
    if (!show.steady) this.crown.rotation.y = show.time*1.65;
    const crown = this.crown.material as THREE.MeshStandardMaterial;
    crown.emissive.copy(hot ? this.jewel : this.lens).multiplyScalar(hot ? 0.92 : 0.28);
    for(let i=0;i<this.lights.count;i++){
      const crest = show.steady ? 0 : (0.5+0.5*Math.cos(tau*(show.sweep*1.7-this.phases[i]!)))**5;
      const tint = i >= this.chamberStart && hot ? this.jewel : show.tint;
      this.color.copy(tint).lerp(this.gold,crest*0.5).multiplyScalar(0.44+show.lightPower*0.45+crest);
      this.lights.setColorAt(i,this.color);
    }
    this.lights.instanceColor!.needsUpdate=true;
  }
}
