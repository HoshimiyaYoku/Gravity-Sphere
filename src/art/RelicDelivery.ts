import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIRST_WAVE, PORT_Y, PORT_Z, type JackpotPayout } from '../experiment/JackpotPayout';
import { SPECIAL_PORT } from '../experiment/tableLayout';
import { QUALIFICATION_RADIUS } from '../experiment/pieces';

const ease=(t:number)=>T.MathUtils.smoothstep(t,0,1);
const dock=new T.Vector3(-4.68,1.31,4.85);
const outlet=new T.Vector3(0,PORT_Y+0.94,PORT_Z);
const zenith=new T.Vector3(0,10.29,-4.8);
const chute=new T.Vector3(SPECIAL_PORT.x,SPECIAL_PORT.y,SPECIAL_PORT.z);

// Display inventory only. The table creates one body per accepted discharge.
export class RelicDelivery {
  readonly group=new T.Group();
  private readonly bin=new T.Group();
  private readonly stock=new T.InstancedMesh(new T.SphereGeometry(0.151,9,6),
    new T.MeshStandardMaterial({color:0xffebbe,metalness:0.26,roughness:0.26}),300);
  private readonly ray=new T.Group();
  private readonly seed=new T.Mesh(new T.SphereGeometry(QUALIFICATION_RADIUS,24,14),
    new T.MeshStandardMaterial({color:0xffcf47,metalness:0.55,roughness:0.16,emissive:0xc57112}));
  private readonly rings:T.Mesh[]=[];
  private refill?:number;
  constructor(){
    this.group.add(this.bin,this.ray);
    const gold=new T.MeshStandardMaterial({color:0xeab664,metalness:0.53,roughness:0.32});
    const rails:T.BufferGeometry[]=[];
    for(const s of [-1,1]) {
      for(const n of [-1,1]) {
        rails.push(new T.BoxGeometry(3.33,0.09,0.09).translate(0,s*0.94,n*0.81),
          new T.BoxGeometry(0.09,0.09,1.62).translate(s*1.62,n*0.94,0),
          new T.BoxGeometry(0.095,1.88,0.095).translate(s*1.62,0,n*0.81));
      }
      rails.push(new T.BoxGeometry(3.27,0.08,0.08).translate(0,-0.52,s*0.83));
    }
    const floor=new T.Mesh(new T.BoxGeometry(3.29,0.19,1.69),new T.MeshStandardMaterial({color:0x0f4856}));
    floor.position.y=-1;
    const shell=new T.Mesh(new T.BoxGeometry(3.2,1.86,1.6),
      new T.MeshBasicMaterial({color:0x52f3ff,transparent:true,depthWrite:false,opacity:0.12}));
    this.bin.add(floor,new T.Mesh(mergeGeometries(rails),gold),this.stock,shell);
    rails.forEach(g=>g.dispose());
    const m=new T.Matrix4();
    for(let i=0;i<300;i++)this.stock.setMatrixAt(i,m.makeTranslation(
      (i%10-4.5)*0.31,(Math.floor(i/50)-2.5)*0.31,(Math.floor(i/10)%5-2)*0.31));
    const axis=zenith.clone().sub(chute);
    const light=new T.Mesh(new T.CylinderGeometry(0.38,0.67,axis.length(),32,1,true),
      new T.MeshBasicMaterial({color:0xffe879,transparent:true,opacity:0.22,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));
    light.position.lerpVectors(chute,zenith,0.5);
    light.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
    this.ray.add(light,this.seed);
    const collar=new T.Mesh(new T.TorusGeometry(0.7,0.125,8,40),gold);
    collar.position.copy(zenith).y-=0.21;
    collar.rotation.x=Math.PI/2;
    this.group.add(collar);
    const rim=new T.TorusGeometry(0.61,0.024,6,40);
    const glow=new T.MeshBasicMaterial({color:0xffdf76,toneMapped:false});
    for(let i=0;i<6;i++){
      const ring=new T.Mesh(rim,glow);
      ring.rotation.x=Math.PI/2;
      this.rings.push(ring);this.ray.add(ring);
    }
    this.update(undefined,-1,0,true);
  }

  update(payout:JackpotPayout|undefined, descent:number, time:number,still:boolean) {
    if(payout?.id==='ember'&&payout.amount>=300) {
      const travel=ease(payout.elapsed/(FIRST_WAVE-0.3))*
        (1-ease(Math.max((payout.sent-300)/80,payout.finale/1.9)));
      this.bin.position.lerpVectors(dock,outlet,travel);
      this.bin.position.y+=Math.sin(Math.PI*travel)*1.35;
      this.bin.rotation.x=Math.PI*ease((travel-0.47)/0.53);
      this.stock.count=Math.max(0,300-payout.sent);
      this.refill=time;
    }else{
      this.bin.position.copy(dock);
      this.bin.rotation.x=0;
      if(this.refill!==undefined&&(time<this.refill||time-this.refill>=300/70))this.refill=undefined;
      this.stock.count=this.refill===undefined?300:Math.floor((time-this.refill)*70);
    }
    this.ray.visible=descent>=0;
    if(!this.ray.visible)return;
    this.seed.position.lerpVectors(zenith,chute,ease(descent));
    this.rings.forEach((ring,i)=>{
      const t=(i/6+(still?0:time*0.36))%1;
      ring.position.lerpVectors(zenith,chute,t);
      ring.scale.setScalar(0.66+t*0.48);
    });
  }
}
