import * as THREE from 'three';
import { CHASE, EmberChase } from './EmberChase';
import { redAdvances } from '../draw/JpTypeDraw';
import type { CabinetShow } from '../art/CabinetShow';
import { EMBER as d, studs, bumpers, type EmberDrop } from './EmberDrop';

const brass = () => new THREE.MeshStandardMaterial({color:0xefaa52,metalness:0.47,roughness:0.28});
function buildRoundels(parent:THREE.Group, points:readonly (readonly [number,number])[], radius:number) {
  const post=new THREE.InstancedMesh(new THREE.CylinderGeometry(radius,radius,0.23,28).rotateX(Math.PI/2),
    brass(),points.length);
  const lens=new THREE.InstancedMesh(new THREE.SphereGeometry(radius*0.79,16,8).scale(1,1,0.55),
    new THREE.MeshStandardMaterial({color:0xaf302d,emissive:0x4f0b02,roughness:0.24}),points.length);
  const m=new THREE.Matrix4();
  points.forEach(([x,y],i)=>{
    post.setMatrixAt(i,m.makeTranslation(x,y,0));
    lens.setMatrixAt(i,m.makeTranslation(x,y,0.115));
  });
  parent.add(post,lens);
}

function makeBadges(label:string) {
  const cv=document.createElement('canvas');
  cv.width=152;cv.height=96;
  const c=cv.getContext('2d')!;
  const seal=label==='印'||label==='助';
  c.font=seal?'900 92px system-ui':'900 77px system-ui';
  c.textAlign='center';c.textBaseline='middle';
  c.fillStyle=seal?'#401001':'#fff6da';
  c.fillText(label,76,48,141);
  const map=new THREE.CanvasTexture(cv);
  map.colorSpace=THREE.SRGBColorSpace;
  const tags=new THREE.InstancedMesh(new THREE.PlaneGeometry(0.49,0.31),
    new THREE.MeshBasicMaterial({map,alphaTest:0.28,toneMapped:false}),24);
  tags.frustumCulled=false;
  tags.count=0;
  return tags;
}

/** Front-facing machine. Positive z faces the viewer, as in the simulation. */
export class EmberView {
  readonly group=new THREE.Group();
  private readonly rotor=new THREE.Group();
  private readonly arm=new THREE.Group();
  private readonly trim=new THREE.Group();
  private readonly ball=new THREE.Mesh(new THREE.SphereGeometry(d.radius,24,16),
    new THREE.MeshStandardMaterial({color:0xffffe0,emissive:0xe7a730,roughness:0.16,metalness:0.26}));
  private readonly win=new THREE.Mesh(new THREE.TorusGeometry(0.208,0.038,8,32),new THREE.MeshBasicMaterial({color:0xfff393}));
  private readonly face:THREE.CanvasTexture;
  private readonly badges=new Map(['100','200','印','+1','助'].map(label=>[label,makeBadges(label)]));
  private readonly positions:ReturnType<typeof makeBadges>[]=[];
  private readonly matrix=new THREE.Matrix4();
  private readonly field=new THREE.Group();
  private readonly cage=new THREE.Group();
  private readonly legacy=new THREE.Group();
  private readonly standby=new EmberChase();
  private pitch=d.pitch;
  private previous='';
  private stage=0;
  private boost=false;
  private flash=0;
  constructor() {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1024;
    this.face=new THREE.CanvasTexture(canvas);
    this.face.colorSpace=THREE.SRGBColorSpace;
    const base=new THREE.Mesh(new THREE.CylinderGeometry(2.48,2.44,0.26,80).rotateX(Math.PI/2),brass());
    base.position.z=-0.30;
    const disc=new THREE.Mesh(new THREE.CircleGeometry(2.46,96),new THREE.MeshBasicMaterial({map:this.face,toneMapped:false}));
    disc.position.z=-0.149;
    for(const [parent,layout] of [[this.cage,CHASE],[this.legacy,d]] as const) {
    const {throat,slots,pitch,tip}=layout;
    const dividers=new THREE.InstancedMesh(new THREE.BoxGeometry(d.back-throat,0.074,0.24),brass(),slots);
    const tips=Array.from({length:slots},(_,i)=>{
      const angle=(i+0.5)*pitch;
      const mid=(throat+d.back)/2;
      const x=Math.cos(angle), y=Math.sin(angle);
      dividers.setMatrixAt(i,new THREE.Matrix4().makeRotationZ(angle).setPosition(mid*x,mid*y,0));
      return [x*throat,y*throat] as const;
    });
    // Exposed brass edges run down into the baskets.
    buildRoundels(parent,tips,tip);
    parent.add(dividers);
    }
    this.rotor.add(disc,this.cage,this.legacy);
    buildRoundels(this.group,studs,d.pin);
    buildRoundels(this.field,bumpers,0.067);
    this.group.add(this.field);
    buildRoundels(this.arm,[[-d.arm,0],[d.arm,0]],d.hub);
    const shaft=new THREE.Mesh(new THREE.BoxGeometry(2*d.arm,0.124,0.19),brass());
    this.arm.add(shaft);
    buildRoundels(this.arm,[[0,0]],0.145);
    const lights=new THREE.InstancedMesh(new THREE.SphereGeometry(0.034,8,5),
      new THREE.MeshBasicMaterial({color:0xffe499}),84);
    for(let i=0;i<84;i++){
      const a=2*Math.PI*i/84;
      lights.setMatrixAt(i,new THREE.Matrix4().makeTranslation(2.464*Math.cos(a),2.464*Math.sin(a),0.055));
    }
    this.trim.add(lights);
    this.win.visible=this.ball.visible=false;
    this.group.add(base,this.rotor,this.trim,this.arm,this.ball,this.win,...this.badges.values());
    this.update();
  }

  private paint(stage:number,boost:boolean,chase?:EmberChase) {
    const key=chase?[chase.seals,...chase.spent].join('-'):'legacy';
    if (stage===this.stage && boost===this.boost && this.previous===key) return;
    this.previous=key;
    this.field.visible=this.cage.visible=!!chase;
    this.legacy.visible=!chase;
    this.positions.length=0;
    for(const badge of this.badges.values()) badge.count=0;
    const {pitch,slots}=chase?CHASE:d;
    this.pitch=pitch;
    this.stage=stage;
    this.boost=boost;
    const c=(this.face.image as HTMLCanvasElement).getContext('2d')!;
    c.setTransform(200,0,0,200,512,512);
    const g=c.createRadialGradient(0,0,0.06,0,0,1.8);
    g.addColorStop(0,'#d04019');g.addColorStop(0.55,'#5c1122');g.addColorStop(1,'#220e1c');
    c.fillStyle=g;
    c.fillRect(-2.56,-2.56,5.12,5.12);
    c.strokeStyle='#ed9054'; c.lineWidth=0.014;
    for (const radius of [0.53,0.61,1.11,1.18,1.24,2.41]) {
      c.beginPath(); c.arc(0,0,radius,0,Math.PI*2); c.stroke();
    }
    c.textAlign='center'; c.textBaseline='middle'; c.font='bold 61px system-ui';
    for (let i=0;i<slots;i++) {
      const label=chase?.prize(i);
      const yes=label?label==='印'||label==='助':redAdvances(stage,i,boost);
      const extra=label?label==='助':yes && !redAdvances(stage,i);
      c.save();
      c.rotate(-i*pitch-Math.PI/2);
      c.fillStyle=extra?'#66ffdc':yes?'#ffb430':label==='+1'?'#007b86':label==='200'?'#8e3545':'#432336';
      c.beginPath();
      c.arc(0,0,2.395,Math.PI/2-pitch*0.47,Math.PI/2+pitch*0.47);
      c.arc(0,0,1.52,Math.PI/2+pitch*0.47,Math.PI/2-pitch*0.47,true);
      c.closePath(); c.fill(); c.stroke();
      c.fillStyle=yes?'#4a1806':'#ffead4';
      c.translate(0,2.155); c.scale(0.005,0.005);
      if(label) this.positions.push(this.badges.get(label)!);
      else c.fillText(String(i+1),0,0,96);
      if (yes) {
        c.fillStyle=extra?'#128665':'#fff7bc';
        c.beginPath();c.moveTo(-22,-63);c.lineTo(0,-45);c.lineTo(22,-63);c.fill();
      }
      c.restore();
    }
    this.face.needsUpdate=true;
  }
  update(draw?:EmberDrop,stage?:number) {
    this.win.visible=false;
    this.ball.visible=!!draw;
    if(!draw) {
      this.paint(1,false,this.standby);
      this.turnLabels(this.rotor.rotation.z);
      return;
    }
    if(stage) this.paint(stage,draw.assisted,draw.chase);
    this.arm.rotation.z=draw.armAngle;
    this.rotor.rotation.z=draw.angle;
    if(draw.chase) this.turnLabels(draw.angle);
    const p=draw.ballPosition;
    this.ball.position.set(p.x,p.y,0.12);
  }
  private turnLabels(angle:number) {
      for(const mesh of this.badges.values()) mesh.count=0;
      for(let i=0;i<this.positions.length;i++) {
        const a=angle+i*this.pitch;
        const mesh=this.positions[i]!;
        mesh.setMatrixAt(mesh.count++,this.matrix.makeTranslation(2.04*Math.cos(a),2.04*Math.sin(a),0.135));
      }
      for(const mesh of this.badges.values()) mesh.instanceMatrix.needsUpdate=true;
  }
  settle(slot:number,angle:number) {
    const a=angle+slot*this.pitch;
    this.win.position.set(d.cross*Math.cos(a),d.cross*Math.sin(a),0.22);
    this.win.visible=true;
    this.flash=0.8;
  }
  landingPoint(){return this.win.getWorldPosition(new THREE.Vector3());}
  tickPresentation(dt:number,still:boolean,show:CabinetShow) {
    this.flash=Math.max(0,this.flash-dt);
    if (!still && !show.steady && this.ball.visible) this.trim.rotation.z+=dt*0.42;
    this.win.scale.setScalar(1+(still || show.steady?0:this.flash*0.85));
  }
  dispose() { this.face.dispose(); for(const mesh of this.badges.values()) mesh.material.map?.dispose(); }
}
