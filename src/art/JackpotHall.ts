import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { JackpotId } from '../config/jackpot';
import { FORGE } from '../jpc/Forge';
import type { CabinetShow } from './CabinetShow';

export type HallScore={id:JackpotId; value:string; detail:string; seals?:number; legacy?:boolean};
export const hallCentre = new THREE.Vector3(0,3.3,-21);
export const giantScale = {ember:2.54,star:2.50,forge:3.12};
const colours = {ember:0xff6126,star:0x3fc6ff,forge:0xffbd4c};
const title = {ember:'熔芯追击',star:'星海天梯',forge:'流星坠落'};
const chapter = {ember:'I    •    EMBER CHASE',star:'II    •    ORBITAL SPIRE',forge:'III    •    METEOR FALL'};
const tau=2*Math.PI;

function survey() {
  const cv=document.createElement('canvas');
  cv.width=cv.height=1024;
  const c=cv.getContext('2d')!;
  const g=c.createRadialGradient(512,512,140,512,512,690);
  g.addColorStop(0,'#335780');g.addColorStop(0.54,'#142d49');g.addColorStop(0.79,'#141c38');g.addColorStop(1,'#080e21');
  c.fillStyle=g;c.fillRect(0,0,1024,1024);
  for(let i=0;i<1300;i++) {
    const x=512+508*Math.sin(i*173.3),y=512+509*Math.cos(i*79.48);
    c.fillStyle=i%8?'#b3ecff88':'#fff2ba';
    const r=i%8?1:2;
    c.fillRect(x,y,r,r);
    if (i%23===0) { c.fillRect(x-3,y,7,1); c.fillRect(x,y-3,1,7); }
  }
  c.translate(512,512); c.strokeStyle='#7aade638'; c.lineWidth=1.6;
  for(let i=0;i<10;i++) {
    c.beginPath(); c.ellipse(0,0,500,160+i*32,0.24*i,0,tau); c.stroke();
  }
  const result=new THREE.CanvasTexture(cv);
  result.colorSpace=THREE.SRGBColorSpace;
  return result;
}

// The front viewing model and the rear casting share mesh data, lamp colours, and every pose.
// No extra physics world or separate score path. The rear assembly never enters the live camera.
function casting(source:THREE.Group,id:JackpotId) {
  const links:Array<[THREE.Object3D,THREE.Object3D]>=[];
  function part(original:THREE.Object3D):THREE.Object3D {
    const mirror=original.clone(false);
    mirror.layers.set(0);
    mirror.matrixAutoUpdate=false;
    links.push([original,mirror]);
    for(const child of original.children) mirror.add(part(child));
    return mirror;
  }
  const frame=new THREE.Group();
  const model=part(source);
  frame.add(model);
  if (id!=='ember') frame.rotation.x=Math.PI/2+(id==='forge'?FORGE.tilt:0);
  frame.scale.setScalar(giantScale[id]);
  return {frame, sync(){
    for (const [a,b] of links) {
      a.updateMatrix();
      if(a===source) b.matrix.makeRotationFromQuaternion(a.quaternion);
      else b.matrix.copy(a.matrix);
      b.matrixWorldNeedsUpdate=true;
      b.visible=a.visible;
      if (a instanceof THREE.InstancedMesh && b instanceof THREE.InstancedMesh) {
        b.instanceMatrix=a.instanceMatrix;
        b.instanceColor=a.instanceColor;
        b.count=a.count;
        b.frustumCulled=false;
      }
    }
  }};
}

export class JackpotHall {
  readonly group=new THREE.Group();
  private readonly back=survey();
  readonly bridge=new THREE.Group();
  private readonly bezel=new THREE.Mesh(new THREE.PlaneGeometry(38,26),new THREE.MeshBasicMaterial({map:this.back,toneMapped:false}));
  private readonly dial=new THREE.Group();
  private readonly marquee=document.createElement('canvas');
  private readonly map=new THREE.CanvasTexture(this.marquee);
  private readonly bulbs=new THREE.InstancedMesh(new THREE.SphereGeometry(0.09,7,5),new THREE.MeshBasicMaterial({toneMapped:false}),144);
  private readonly rail=new THREE.MeshBasicMaterial({color:0xffd688,toneMapped:false});
  private readonly glow=new THREE.Color();
  private readonly machine;
  private readonly keyLight=new THREE.PointLight(0xffcea3,40,23);
  private last='';
  private current:JackpotId='ember';
  constructor(sources:Record<JackpotId,THREE.Group>) {
    this.machine={ember:casting(sources.ember,'ember'),star:casting(sources.star,'star'),forge:casting(sources.forge,'forge')};
    this.group.position.copy(hallCentre);
    this.group.rotation.order='YXZ';
    this.group.rotation.y=Math.PI;
    this.group.visible=false;
    this.marquee.width=1152; this.marquee.height=208;
    this.map.colorSpace=THREE.SRGBColorSpace;
    this.map.generateMipmaps=false;
    this.map.minFilter=THREE.LinearFilter;
    const plate=new THREE.Mesh(new THREE.PlaneGeometry(12.2,2.2),new THREE.MeshBasicMaterial({map:this.map,toneMapped:false}));
    plate.position.set(0,8.04,1.15);
    const backdrop=new THREE.Mesh(new THREE.SphereGeometry(51,48,24),new THREE.MeshBasicMaterial({map:this.back,side:THREE.BackSide,fog:false}));
    backdrop.position.z=-4.1;
    this.bezel.position.z=-3.65;
    this.group.add(this.bezel);
    // Bridge the rear of the play cabinet and the casting during the orbit.
    const arch=new THREE.Mesh(new THREE.BoxGeometry(12,10.4,7.9),new THREE.MeshStandardMaterial({color:0x15375a,roughness:0.36}));
    this.bridge.position.set(0,4.1,-12.4);
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(7.72,10.2),new THREE.MeshBasicMaterial({map:this.back}));
    sign.rotation.y=Math.PI/2;
    sign.position.x=6.03;
    this.bridge.add(arch,sign);
    const rings:THREE.BufferGeometry[]=[];
    for(const r of [2.08,2.35,3.29,3.45]) rings.push(new THREE.TorusGeometry(r,0.048,6,64));
    for(let i=0;i<32;i++) rings.push(new THREE.BoxGeometry(i%4?0.25:0.64,0.09,0.1).translate(2.77,0,0).rotateZ(tau*i/32));
    for(let i=0;i<8;i++) rings.push(new THREE.ConeGeometry(0.44,i%2?1:1.65,4).translate(0,1,0).rotateZ(tau*i/8));
    const compass=new THREE.Mesh(mergeGeometries(rings),this.rail);
    for(const part of rings) part.dispose();
    compass.rotation.y=Math.PI/2;
    compass.position.x=6.17;
    this.bridge.add(compass);
    this.bridge.visible=false;
    const black=new THREE.MeshStandardMaterial({color:0x11263c,metalness:0.45,roughness:0.4});
    const gold=new THREE.MeshStandardMaterial({color:0xd99a50,metalness:0.55,roughness:0.3});
    const steel:THREE.BufferGeometry[]=[],trim:THREE.BufferGeometry[]=[],glows:THREE.BufferGeometry[]=[];
    steel.push(new THREE.CylinderGeometry(7.15,7.44,2.32,96).rotateX(Math.PI/2).translate(0,0,-2.25));
    for(const r of [6.67,7.2,7.62,8.52]) trim.push(new THREE.TorusGeometry(r,0.062,6,96).translate(0,0,-0.65));
    for(const r of [6.55,7.32]) glows.push(new THREE.TorusGeometry(r,0.045,5,96).translate(0,0,-0.64));
    for(const s of [-1,1]){
      steel.push(new THREE.BoxGeometry(1.5,19,2).translate(s*8.22,0.1,-1.52));
      for(const d of [-0.58,0.58]) trim.push(new THREE.BoxGeometry(0.09,19,0.07).translate(s*8.22+d,0.1,-0.47));
      for(let i=0;i<19;i++) {
        glows.push(new THREE.BoxGeometry(0.82,0.19,0.12).rotateZ(s*0.33).translate(s*8.22,i-9,-0.38));
      }
      steel.push(new THREE.BoxGeometry(0.49,5.1,0.67).translate(s*5.2,6.71,-0.46));
    }
    steel.push(new THREE.BoxGeometry(12.7,2.58,0.35).translate(0,8.04,0.93));
    for(const y of [6.84,9.24]) trim.push(new THREE.BoxGeometry(12.55,0.071,0.09).translate(0,y,1.15));
    for(let i=0;i<144;i++) {
      const a=tau*i/144;
      this.bulbs.setMatrixAt(i,new THREE.Matrix4().makeTranslation(6.95*Math.cos(a),6.95*Math.sin(a),-0.52));
      this.bulbs.setColorAt(i,this.glow.setHex(0xffdc79));
      if(i%3===0) trim.push(new THREE.BoxGeometry(i%12?0.22:0.44,0.075,0.09)
        .translate(7.62,0,-0.68).rotateZ(a));
    }
    for(const [items,finish] of [[steel,black],[trim,gold],[glows,this.rail]] as const) {
      // All shapes in a batch share position, normal and uv attributes.
      this.group.add(new THREE.Mesh(mergeGeometries(items),finish));
      for (const item of items) item.dispose();
    }
    this.keyLight.position.set(-3,5,8);
    this.dial.add(this.bulbs);
    this.group.add(plate,backdrop,this.keyLight,this.dial,...Object.values(this.machine).map(m=>m.frame));
  }

  private paint({id,value,detail,legacy}:HallScore) {
    const key=id+' '+value+' '+detail;
    if(key===this.last) return;
    this.last=key;
    const c=this.marquee.getContext('2d')!;
    const hex='#'+colours[id].toString(16);
    const g=c.createLinearGradient(0,0,1152,0);
    g.addColorStop(0,hex+'60');g.addColorStop(0.7,'#0a1425');g.addColorStop(1,hex+'33');
    c.fillStyle='#080e1a';c.fillRect(0,0,1152,208);
    c.fillStyle=g;c.fillRect(0,0,1152,208);
    c.fillStyle=hex;c.fillRect(0,0,10,208);
    c.font='bold 28px system-ui';c.textAlign='left';c.fillText(chapter[id],42,51);
    c.font='900 83px system-ui';c.fillStyle='#ffe0a8';c.fillText(legacy?'余烬星门':title[id],34,152,430);
    c.textAlign='right';c.font='900 88px system-ui';c.fillStyle='#fff6da';c.fillText(value,1110,102,615);
    c.font='700 45px system-ui';c.fillStyle='#c0f5ff';c.fillText(detail,1110,171,618);
    this.map.needsUpdate=true;
  }

  update(score:HallScore | undefined,visible:boolean,show:CabinetShow,eye:THREE.Vector3) {
    this.group.visible=visible;
    this.bridge.visible=visible && eye.x>8;
    if (!visible) return;
    if (score) {
      this.current=score.id;
      this.paint(score);
    }
    const id=this.current;
    this.bezel.visible=id==='ember'?eye.z<-18:eye.z<-13;
    this.group.rotation.x=id==='ember'?0:-Math.PI/2;
    for(const m of Object.values(this.machine)) m.frame.visible=m===this.machine[id];
    this.machine[id].sync();
    const pursuit=score?.seals===2;
    this.rail.color.setHex(pursuit?0xffb833:colours[id]);
    if(id==='star'&&!show.steady) this.rail.color.multiplyScalar(0.6+0.38*Math.sin(show.time*6));
    this.keyLight.color.setHex(colours[id]);
    this.keyLight.intensity=show.steady?35:42+show.lightPower*11;
    for (let i=0;i<144;i++) {
      const wave=show.steady?0.35:Math.pow(0.5+0.5*Math.cos(i*tau/(id==='star'?36:24)-(pursuit?10:id==='star'?8:5)*show.time),3);
      this.glow.setHex(pursuit?0xff5107:colours[id]).lerp(white,0.7*wave).multiplyScalar(0.45+wave);
      this.bulbs.setColorAt(i,this.glow);
    }
    this.bulbs.instanceColor!.needsUpdate=true;
  }
  project(id:JackpotId,source:THREE.Group,point:THREE.Vector3) {
    source.worldToLocal(point);
    point.applyQuaternion(source.quaternion);
    return this.machine[id].frame.localToWorld(point);
  }
  dispose(){ this.map.dispose();this.back.dispose(); }
}
const white=new THREE.Color(0xfff2cf);
