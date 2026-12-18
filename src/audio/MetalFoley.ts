import { SeededRandom } from '../core/SeededRandom';

type Impact='tap'|'lip'|'tray'|'shower'|'strike';
const duration={tap:0.12,lip:0.28,tray:0.42,shower:0.54,strike:0.58};
// Modal frequencies and successive, quieter contacts on a resonant sheet-metal return.
export function synthMetal(kind:Impact,index:number,rate=24000) {
  const rng=new SeededRandom(9531+index*489+duration[kind]*1000);
  const samples=new Float32Array(Math.round(rate*duration[kind]));
  const fall=kind==='shower', small=kind==='tap';
  const count=fall?19:small?1:kind==='lip'?2:3;
  for(let strike=0;strike<count;strike++) {
    const start=Math.floor(rate*(fall?rng.range(0,0.25):[0,0.041,0.073][strike]!*rng.range(0.88,1.12)));
    const scale=(fall?0.18:1)/(fall?1:1+strike*1.8);
    const base=(small?1910:kind==='lip'?1280:kind==='strike'?405:736)*rng.range(0.9,1.13);
    const ratios=small?[1,1.58,2.21,3.47]:[1,1.47,2.39,3.85,5.17,6.46];
    const phases=ratios.map(v=>2*Math.PI*v*base*rng.range(0.96,1.04)).filter(w=>w<Math.PI*rate*0.92);
    const body=(kind==='strike'?137:kind==='lip'?382:217)*rng.range(0.94,1.05);
    const contact=rng.range(0.67,1.12);
    // Each resonant mode is a damped second-order oscillator. Initialise once per hit.
    const modes=phases.map((w,i)=>{
      const decay=Math.exp(-((small?94:22)+10*i+rng.range(-4,7))/rate);
      return {a:2*Math.cos(w/rate)*decay,b:decay*decay,x:0,y:-Math.sin(w/rate)/decay/(1+i)};
    });
    let noise=0, rasp=0;
    for(let j=start;j<samples.length;j++) {
      const t=(j-start)/rate;
      const n=rng.range(-1,1),high=n-noise;
      noise=n;
      rasp=rasp*0.79+0.21*n;
      const click=high*0.24*contact*Math.exp(-480*t)+rasp*0.38*Math.exp(-(small?184:61)*t);
      let tone=0;
      for(const m of modes) {
        tone+=m.x;
        const next=m.a*m.x-m.b*m.y;
        m.y=m.x;m.x=next;
      }
      const shell=Math.sin(2*Math.PI*t*body+0.32*Math.sin(47*t))*Math.exp(-44*t);
      const value=click+0.151*tone+(small?0.016:0.22)*shell;
      samples[j]=samples[j]!+scale*value*Math.min(1,(j-start)/5,(samples.length-j)/64);
    }
  }
  if(fall || kind==='strike') {
    let smooth=0;
    for (let i=0;i<samples.length;i++) {
      const t=i/rate;
      smooth=0.68*smooth+0.32*rng.range(-1,1);
      samples[i]=samples[i]!+Math.min(1,t*120,(samples.length-i)/160)*
        (0.46*Math.sin(2*Math.PI*t*(88+35*Math.exp(-19*t)))*Math.exp(-17*t)+
         0.28*smooth*Math.exp(-(fall?6:16)*t));
    }
  }
  // Short, diffuse reflections from the two metal sides of the return chute.
  const lag=Math.floor(rate*rng.range(0.005,0.009));
  for(let i=samples.length-1;i>=lag;i--){
    const echo=0.17*samples[i-lag]!-(i>=2*lag?0.088*samples[i-2*lag]!:0);
    samples[i]=samples[i]!+echo*Math.min(1,(samples.length-i)/64);
  }
  return samples;
}

const gain={tap:0.22,lip:0.51,tray:0.63,shower:0.89,strike:0.86};
const spacing={tap:0.09,lip:0.025,tray:0.042,shower:0.28,strike:0.14};
export class MetalFoley {
  private readonly clips=new Map<Impact,AudioBuffer[]>();
  private readonly next=new Map<Impact,number>();
  private readonly random=new SeededRandom(4231);
  private recent:number[]=[];
  private voices=0;
  constructor(private ctx:AudioContext,private output:GainNode) {
    for(const kind of Object.keys(gain) as Impact[]) {
      this.clips.set(kind,Array.from({length:kind==='shower'?1:3},(_,variant)=>{
        const data=synthMetal(kind,variant);
        const buffer=ctx.createBuffer(1,data.length,24000);
        buffer.getChannelData(0).set(data);
        return buffer;
      }));
    }
  }
  play(kind:Impact) {
    const time=this.ctx.currentTime;
    if(kind==='tray') {
      this.recent=this.recent.filter(t=>time-t<0.24);
      this.recent.push(time);
      if(this.recent.length>=4) {
        this.recent=[];
        this.play('shower');
      }
    }
    if(time<(this.next.get(kind)??0) || this.voices>=16) return;
    this.next.set(kind,time+spacing[kind]);
    this.voices++;
    const voice=this.ctx.createBufferSource(),mix=this.ctx.createGain();
    const variants=this.clips.get(kind)!;
    voice.buffer=variants[Math.floor(this.random.next()*variants.length)]!;
    voice.playbackRate.value=this.random.range(0.93,1.07);
    mix.gain.value=gain[kind]*this.random.range(0.81,1.09);
    voice.connect(mix);
    mix.connect(this.output);
    voice.onended=()=>{this.voices--;voice.disconnect();mix.disconnect();};
    voice.start(time);
  }
}
