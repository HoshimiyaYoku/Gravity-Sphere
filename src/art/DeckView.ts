import * as THREE from 'three';
import { type DeckPlay, STAMP_X, STAMP_SPAN } from '../experiment/DeckPlay';
import { CUP } from '../experiment/Spillway';

const lamp = (color:number) => new THREE.MeshBasicMaterial({color,toneMapped:false});

function spillView() {
  const pivot = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(CUP.width,CUP.height,CUP.thickness),
    new THREE.MeshStandardMaterial({color:0x167e83,metalness:0.3,roughness:0.38}));
  blade.position.y=CUP.height/2;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(CUP.width,0.038,CUP.thickness+0.009),lamp(0xf6c16d));
  trim.position.y=CUP.height-0.016;
  const cells = new THREE.InstancedMesh(new THREE.BoxGeometry(0.127,0.052,0.012),lamp(0xffffff),CUP.ready);
  const pose = new THREE.Matrix4();
  for (let i=0;i<CUP.ready;i++) cells.setMatrixAt(i,pose.makeTranslation((i-2.5)*0.173,0.094,CUP.thickness/2));
  pivot.add(blade,trim,cells);
  return {pivot,trim,cells};
}

/** Geometry follows the Rapier hinges. The pointer has no physics or scoring role. */
export class DeckView {
  readonly group=new THREE.Group();
  private readonly lanes=[-1,0,1].map(i=>{
    const strip=new THREE.Mesh(new THREE.BoxGeometry(1.48,0.046,0.105),lamp(0x60ffdf));
    strip.position.set(i*1.60,0.013,6.24);
    return strip;
  });
  private readonly gates=[spillView(),spillView()];
  private readonly diamond=new THREE.Mesh(new THREE.OctahedronGeometry(0.115),lamp(0x52ffbc));
  private readonly halo=new THREE.Mesh(new THREE.TorusGeometry(0.217,0.023,5,28),lamp(0x60ffd2));
  private readonly target=new THREE.Mesh(new THREE.TorusGeometry(STAMP_SPAN,0.04,6,28),lamp(0x64ffcb));
  private readonly color=new THREE.Color();

  constructor() {
    this.halo.rotation.x=-Math.PI/2;
    this.diamond.scale.y=1.5;
    this.target.rotation.x=-Math.PI/2;
    this.group.add(...this.lanes,this.halo,this.diamond,this.target,...this.gates.map(g=>g.pivot));
  }

  update(deck:DeckPlay|undefined,seconds:number,still:boolean) {
    this.group.visible=!!deck;
    if (!deck) return;
    this.lanes.forEach((strip,i)=>{
      const trials=deck.config.trials;
      strip.visible=trials.active>=0;
      const state=trials.lane(i);
      strip.material.color.setHex(state==='target'?0xffdf6d:state==='done'?0x4bffd1:0x163849);
      strip.scale.z=state==='target' && !still ? 1.15+0.45*Math.sin(5*seconds) : 1;
    });
    for (let i=0;i<2;i++) {
      const gate=i ? deck.right : deck.left;
      const {pivot,cells,trim}=this.gates[i]!;
      pivot.visible=gate.visible || (seconds===0 && deck.config.features.spill);
      if (!pivot.visible) continue;
      const p=gate.pivot();
      pivot.position.set(p.x,p.y,p.z);
      pivot.rotation.x=gate.angle;
      trim.material.color.setHex(gate.ready?0xffeb86:0x7cc9cd);
      for (let j=0;j<CUP.ready;j++) {
        cells.setColorAt(j,this.color.setHex(gate.ready?0xffed90:j<gate.count?0x95ffff:0x0d3641));
      }
      cells.instanceColor!.needsUpdate=true;
    }
    this.target.visible=deck.armed && deck.config.features.stamp;
    this.target.material.color.setHex(deck.receptive?0x64ffcb:0x317972);
    this.target.position.set(deck.nextSide==='left' ? -STAMP_X:STAMP_X,1.38,0.88);
    this.diamond.visible=this.halo.visible=!!deck.marked;
    if (deck.marked) {
      const {x,y,z}=deck.marked.body.translation();
      const lift=still?0:Math.sin(seconds*5)*0.05;
      this.halo.position.set(x,y+0.10,z);
      this.diamond.position.set(x,y+0.43+lift,z);
    }
  }
}
