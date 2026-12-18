import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FALLS, waterfallScore, type Waterfall } from '../draw/Waterfall';
import { TIDE, type TideMaze, type TideRound } from '../draw/TideMaze';
import { balancePose, indexAngles } from '../draw/Balance';

type Game={falls:Waterfall}|{maze:TideMaze; round:TideRound};
const mint=0x51ffcf, brass=0xf5b155, blue=0x49cfff;
const metal=(color:number)=>new T.MeshStandardMaterial({color,roughness:0.28,metalness:0.46});
const lamp=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});
function add(group:T.Group,geometry:T.BufferGeometry,material:T.Material,x=0,y=0,z=0) {
  const mesh=new T.Mesh(geometry,material);
  mesh.position.set(x,y,z);group.add(mesh);return mesh;
}
function batch(root:T.Group,parts:T.BufferGeometry[],material:T.Material) {
  add(root,mergeGeometries(parts),material);
  for (const part of parts) part.dispose();
}
function plate(parent:T.Group,w:number,h:number,x:number,y:number,z:number){
  const cv=document.createElement('canvas');
  cv.width=1024;cv.height=Math.round(1024*h/w);
  const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;
  const mesh=add(parent,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,toneMapped:false,transparent:true,depthWrite:false}),x,y,z);
  const c=cv.getContext('2d')!;
  c.scale(1024/w,1024/w);
  return {mesh,map,c};
}
function type(c:CanvasRenderingContext2D,text:string,x:number,y:number,size:number,width:number,colour='#ffefba'){
  c.textAlign='center';c.textBaseline='middle';
  c.font='900 '+(size*100)+'px system-ui';c.fillStyle=colour;
  c.save();c.translate(x,y);c.scale(0.01,0.01);c.fillText(text,0,0,100*width);c.restore();
}

export class BalanceBeam {
  readonly group=new T.Group();
  private readonly lever=new T.Group();
  private readonly weights:T.Mesh[]=[];
  private readonly face=plate(this.group,10.4,7.4,0,0,-0.4);
  private last=-1;
  constructor(){
    const gold=metal(brass),light=lamp(mint);
    this.group.add(this.lever);
    this.lever.position.y=-0.57;
    add(this.group,new T.ConeGeometry(0.88,1.65,5),gold,0,-1.42,0);
    add(this.lever,new T.BoxGeometry(9.36,0.29,0.31),gold);
    add(this.lever,new T.BoxGeometry(9.15,0.055,0.04),light,0,0,0.17);
    add(this.lever,new T.ConeGeometry(0.108,3.32,6),light,0,1.66,0.28);
    add(this.lever,new T.SphereGeometry(0.27,18,12),lamp(0xffffbb),0,0,0.41);
    for(const x of [-4.59,4.59]) add(this.lever,new T.TorusGeometry(0.19,0.054,6,28),gold,x);
    const amber=new T.MeshStandardMaterial({color:0xffae30,emissive:0xad3b08,metalness:0.28,roughness:0.18});
    for(let i=0;i<3;i++) this.weights.push(add(this.lever,new T.SphereGeometry(0.38,18,12),amber,0,0,0.31));
    this.update(0);
  }
  update(clock:number){
    const p=balancePose(clock);
    this.lever.rotation.z=p.angle;
    this.weights.forEach((ball,i)=>ball.position.x=p.weights[i]!);
    if(p.index===this.last)return;
    this.last=p.index;
    const {c,map}=this.face;
    c.fillStyle='#092238';c.fillRect(0,0,10.4,7.4);
    c.strokeStyle='#dba657';c.lineWidth=0.06;c.strokeRect(0.05,0.05,10.3,7.3);
    for(let i=0;i<6;i++){
      const a=indexAngles[i]!-Math.PI/2,b=indexAngles[i+1]!-Math.PI/2;
      c.beginPath();c.arc(5.2,4.27,3.68,a,b);c.arc(5.2,4.27,2.70,b,a,true);c.closePath();
      c.fillStyle=i===p.index?'#ffe38c':'#2e6373';c.fill();c.stroke();
      const x=0.97+1.69*i;
      c.fillStyle=i===p.index?'#ffd070':'#164960';
      c.fillRect(x-0.81,6.33,1.62,0.84);
      type(c,['瀑布','迷宫','60 球','瀑布','迷宫','塔+100'][i]!,x,6.75,0.49,1.5,i===p.index?'#342210':'#defbff');
    }
    type(c,'天秤',1.27,1.05,0.62,2.1);
    type(c,'三砝码',9.1,1.05,0.55,2.05);
    const x=0.97+1.69*p.index;
    c.beginPath();c.moveTo(x,6.27);c.lineTo(x-0.26,5.96);c.lineTo(x+0.26,5.96);c.closePath();
    c.fillStyle='#ffdf84';c.fill();
    map.needsUpdate=true;
  }
  dispose(){this.face.map.dispose();}
}

/** The right glass bay swaps its inserts. Every pose comes from the same model as the monitor. */
export class Aqueduct {
  readonly group=new T.Group();
  readonly scale=new BalanceBeam();
  private readonly inserts=[new T.Group(),new T.Group()];
  private readonly blades:T.Group[]=[];
  private readonly rails:T.Mesh[]=[];
  private readonly balls:T.Mesh[]=[];
  private readonly backdrop=plate(this.group,10.4,8.8,0,4.34,-0.57);
  private readonly gold=metal(brass);
  private last='';
  constructor(){
    this.group.position.set(4.54,0.62,1.54);
    this.group.scale.setScalar(0.335);
    this.group.rotation.x=-0.14;
    this.scale.group.position.set(0,4.32,0);
    this.group.add(this.scale.group,...this.inserts);
    const trim:T.BufferGeometry[]=[];
    for(const x of [-5.3,5.3])trim.push(new T.BoxGeometry(0.21,8.94,0.74).translate(x,4.32,-0.18));
    for(const y of [-0.12,8.8])trim.push(new T.BoxGeometry(10.83,0.2,0.74).translate(0,y,-0.18));
    batch(this.group,trim,this.gold);
    add(this.group,new T.BoxGeometry(10.41,8.86,0.18),metal(0x102735),0,4.34,-0.76);
    const rivets:T.BufferGeometry[]=[];
    for(const side of [-1,1]){
      for(let i=0;i<=10;i++)rivets.push(new T.SphereGeometry(0.054,6,4).translate(side*5.3,0.23+i*0.82,0.20));
      for(let i=0;i<=14;i++)rivets.push(new T.SphereGeometry(0.054,6,4).translate(-5+i*0.714,4.34+side*4.46,0.20));
    }
    batch(this.group,rivets,lamp(0xffecb2));
    for(const [i,d] of [FALLS,TIDE].entries()){
      const bay=this.inserts[i]!;
      const posts:T.BufferGeometry[]=[];
      for(const x of d.boundaries.slice(1,-1))
        posts.push(new T.CapsuleGeometry(d.dividerRadius,d.dividerTop,4,8).translate(x,d.dividerTop/2,0));
      if(i===0) for(const pin of FALLS.pins) posts.push(new T.SphereGeometry(FALLS.pinRadius,12,8).translate(pin.x,pin.y,0));
      else posts.push(new T.SphereGeometry(TIDE.peg.radius,16,10).translate(TIDE.peg.x,TIDE.peg.y,0));
      batch(bay,posts,this.gold);
    }
    const light=lamp(blue);
    for(const {x,y} of FALLS.wheels){
      const wheel=new T.Group();
      wheel.position.set(x,y,0);
      this.inserts[0]!.add(wheel);
      for(let i=0;i<FALLS.blades;i++) add(wheel,new T.CapsuleGeometry(FALLS.bladeRadius,2*FALLS.bladeReach,4,8),light).rotation.z=i*Math.PI/FALLS.blades;
      add(wheel,new T.TorusGeometry(1.24,0.035,6,32),this.gold,0,0,-0.39);
      add(wheel,new T.SphereGeometry(0.23,16,10),this.gold);
      this.blades.push(wheel);
    }
    for(const r of TIDE.rails){
      const beam=add(this.inserts[1]!,new T.CapsuleGeometry(TIDE.railRadius,r.span,5,10).rotateZ(Math.PI/2),lamp(mint),r.x,r.y);
      add(this.inserts[1]!,new T.SphereGeometry(0.14,12,8),this.gold,r.x,r.y,-0.08);
      this.rails.push(beam);
    }
    for(let i=0;i<6;i++)this.balls.push(add(this.group,new T.SphereGeometry(1,20,14),
      new T.MeshStandardMaterial({color:i===5?0xffbd2b:0x79ecff,emissive:i===5?0xf48302:0x1e9dca,roughness:0.18})));
    this.update();
  }
  update(game?:Game,clock?:number) {
    this.scale.group.visible=!game;
    this.backdrop.mesh.visible=!!game;
    this.inserts[0]!.visible=!!game&&'falls' in game;
    this.inserts[1]!.visible=!!game&&'maze' in game;
    if(!game && clock!==undefined)this.scale.update(clock);
    const falls=game&&'falls' in game?game.falls:undefined;
    const maze=game&&'maze' in game?game.maze:undefined;
    this.balls.forEach((ball,i)=>{
      const pos=falls?.position(i)??(maze&&i===5?maze.position:undefined);
      ball.visible=!!pos;
      if(pos){ball.position.set(pos.x,pos.y,0.06);ball.scale.setScalar(maze?TIDE.radius:FALLS.radius);}
    });
    if(!game)return;
    if(falls) this.blades.forEach((m,i)=>m.rotation.z=falls.angles[i]!);
    if(maze) this.rails.forEach((m,i)=>m.rotation.z=maze.angles[i]!);
    const d=falls?FALLS:TIDE;
    const round='round' in game?game.round:undefined;
    const double=(falls?.state.bonus??round?.multiplier)===2?' ×2':'';
    const score=falls&&waterfallScore(falls.state);
    const headline=falls?'星泉瀑布'+double+'   '+(score?.total!==undefined?'WIN '+score.total:
      (falls.gold?'金球抽倍率':'蓝球 '+falls.state.blueSlots.length+' / 5')+'   '+score?.base)+' 球':
      '潮汐迷宫'+double+'    第 '+round!.round+' 轮    累计 '+round!.bank*round!.multiplier+' 球';
    const slot=falls?.state.goldSlot??maze?.slot;
    const key=headline+':'+slot;
    if(key===this.last)return;
    this.last=key;
    const {c,map}=this.backdrop;
    const g=c.createLinearGradient(0,0,0,8.8);
    g.addColorStop(0,'#051729');g.addColorStop(0.55,falls?'#154670':'#13525b');g.addColorStop(1,'#091327');
    c.fillStyle=g;c.fillRect(0,0,10.4,8.8);
    // Engraved wave lines are static, kept well behind the moving guides.
    c.lineWidth=0.024;c.strokeStyle=falls?'#65cbff38':'#6ef4ca39';
    for(let i=0;i<10;i++){
      c.beginPath();
      const r=1.55+i*0.31;
      if(falls)c.arc(5.2,3.88,r,0,Math.PI*2);
      else c.ellipse(5.2,4.33,r,r*0.53,i*0.28,0,Math.PI*2);
      c.stroke();
    }
    for(let i=0;i<46;i++){
      c.fillStyle='#aafff999';
      c.fillRect(5.2+4.98*Math.sin(19.77*i),4.37+2.96*Math.cos(3.6*i),0.036,0.036);
    }
    c.fillStyle='#081d30';c.fillRect(0,0,10.4,1.2);
    c.fillStyle='#bba063';c.fillRect(0,1.2,10.4,0.032);
    type(c,headline,5.2,0.61,0.52,9.8);
    for(let i=0;i<7;i++){
      const x=d.boundaries[i]!+5.2,w=d.boundaries[i+1]!-d.boundaries[i]!;
      c.fillStyle=slot===i?'#ffe387':i===3?'#bc6422':'#18536a';c.fillRect(x+0.03,7.55,w-0.06,1.25);
      const amount=falls?(falls.gold?'×'+FALLS.factors[i]:String(FALLS.values[i])):String(TIDE.payouts[round!.round][i]);
      type(c,amount,x+w/2,8.14,0.54,w-0.12,i===slot?'#192631':'#fff4c8');
    }
    map.needsUpdate=true;
  }
  dispose(){this.scale.dispose();this.backdrop.map.dispose();}
}
