import * as THREE from 'three';
import { jackpotNames, type JackpotPayout } from '../experiment/JackpotPayout';
import { loadRewardIcon } from '../draw/rewardArt';
import type { CabinetShow } from './CabinetShow';

const colors = {
  ember: ['#380720','#c62716','#ffad32'],
  forge: ['#021c33','#007479','#99fff1'],
  star: ['#090f41','#4733a6','#70cdff'],
} as const;

/** A separate, opaque slide. Paint the receipt only once, animate its jewels on the GPU. */
export class JackpotGlass {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly map = new THREE.CanvasTexture(this.canvas);
  private readonly lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(27,27),
    new THREE.MeshBasicMaterial({transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false}), 96);
  private readonly bar = new THREE.Mesh(new THREE.PlaneGeometry(1,12),new THREE.MeshBasicMaterial({color:0xffec99,toneMapped:false}));
  private readonly color = new THREE.Color();
  private receipt?: JackpotPayout;

  constructor(width: number, lens: THREE.Texture) {
    this.group.scale.setScalar(width / 1024);
    this.group.position.z = 0.005;
    this.canvas.width = 1024;
    this.canvas.height = 576;
    this.map.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1024,576),
      new THREE.MeshBasicMaterial({map:this.map,toneMapped:false}));
    this.lamps.material.map = lens;
    const pose = new THREE.Matrix4();
    for(let i=0;i<96;i++) {
      const j = i % 48;
      const sign = i < 48 ? 1 : -1;
      const x = j < 31 ? -488 + 976*j/31 : 488;
      const y = j < 31 ? 264 : 264-528*(j-31)/17;
      this.lamps.setMatrixAt(i,pose.makeTranslation(sign*x,sign*y,2));
    }
    this.group.add(plate,this.lamps,this.bar);
  }

  private paint({id,amount}: JackpotPayout) {
    const c = this.canvas.getContext('2d')!;
    const [navy, red, light] = colors[id];
    const bg = c.createRadialGradient(512,260,40,512,280,540);
    bg.addColorStop(0,red); bg.addColorStop(0.75,navy); bg.addColorStop(1,'#060818');
    c.fillStyle = bg;
    c.fillRect(0,0,1024,576);
    c.save();
    c.translate(512,285);
    for(let i=0;i<96;i++) {
      c.rotate(Math.PI/48);
      c.fillStyle = light + (i%3 ? '12' : '2f');
      c.beginPath(); c.moveTo(0,0); c.lineTo(-9,600); c.lineTo(9,600); c.fill();
      c.fillStyle = light;
      c.fillRect(-1.5,220 + (i*79)%305,3,7);
    }
    for (const r of [246,258,315,321]) {
      c.beginPath(); c.strokeStyle = light+'82'; c.lineWidth = 2;
      c.arc(0,0,r,0,2*Math.PI); c.stroke();
    }
    c.restore();
    for (const margin of [5,36,42]) {
      c.strokeStyle = margin===36 ? '#ffd785' : '#b28950'; c.lineWidth=3;
      c.strokeRect(margin,margin,1024-2*margin,576-2*margin);
    }
    for (const side of [-1,1]) {
      c.save(); c.translate(512,0); c.scale(side,1);
      for (let i=0;i<5;i++) {
        const x = 140+14*i, y = 90+13*i;
        c.fillStyle = i%2 ? '#ffb348' : '#fff7b1';
        c.beginPath(); c.moveTo(x,y); c.lineTo(424-33*i,y-23); c.lineTo(400-33*i,y-10); c.lineTo(x,y+6); c.fill();
      }
      for (let i=0;i<3;i++) {
        c.save(); c.translate(382+i*24,265); c.scale(1,2.6); c.rotate(Math.PI/4);
        c.fillStyle = i===1 ? '#ffcf6e' : light; c.fillRect(-9,-9,18,18); c.restore();
      }
      c.restore();
    }
    c.textAlign='center';
    function lettering(value:string,size:number,base:number,face:string,max:number) {
      c.font = '1000 '+size+'px '+face;
      const ink = c.createLinearGradient(0,base-size*0.76,0,base+3);
      for(const [p,col] of [[0,'#fffde1'],[0.43,'#ffe585'],[0.49,'#ffaf3c'],[0.8,'#ffe586'],[1,'#fff8ce']] as const) ink.addColorStop(p,col);
      c.lineJoin='round';
      c.strokeStyle=navy; c.lineWidth=size*0.127;
      c.strokeText(value,512,base+7,max);
      c.strokeStyle='#af561e'; c.lineWidth=size*0.052; c.strokeText(value,512,base+2,max);
      c.fillStyle=ink; c.fillText(value,512,base,max);
    }
    lettering('WIN',104,152,'Georgia, serif',278);
    lettering(amount.toLocaleString('en-US'),236,349,'Arial Black, system-ui',678);
    c.fillStyle = '#040d20ba'; c.fillRect(116,380,792,116);
    c.font='bold 48px system-ui'; c.fillStyle='#fff1b1'; c.fillText(jackpotNames[id],512,446);
    c.strokeStyle=light; c.lineWidth=3; c.strokeRect(141,464,742,22);
    this.map.needsUpdate = true;
  }

  update(payout: JackpotPayout, show: CabinetShow, progress: number) {
    if (this.receipt !== payout) {
      this.receipt = payout;
      this.paint(payout);
      void loadRewardIcon(payout.id==='star' ? 'starTrack' : payout.id).then(crest=>{
        if (!crest || this.receipt!==payout) return;
        const ctx = this.canvas.getContext('2d')!;
        for (const x of [108,916]) ctx.drawImage(crest,x-65,197,130,130);
        this.map.needsUpdate=true;
      });
    }
    const width = Math.max(0.01,732 * progress);
    this.bar.scale.x = width;
    this.bar.position.set(-366 + width/2,-187,2);
    for (let i=0;i<96;i++) {
      const phase = (i/96 - (show.steady ? 0 : show.sweep*0.34));
      const pulse = (0.5+0.5*Math.cos(phase*8*Math.PI))**4;
      this.color.setHSL((phase+0.12)%1,0.91,0.66).multiplyScalar(0.6+2.6*pulse);
      this.lamps.setColorAt(i,this.color);
    }
    this.lamps.instanceColor!.needsUpdate = true;
  }

  dispose() { this.receipt=undefined; this.map.dispose(); }
}
