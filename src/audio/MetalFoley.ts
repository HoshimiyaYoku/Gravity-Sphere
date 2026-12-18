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
    const start=Math.floor(rate*(fall?rng.range(0,0.25):[0,0.044,0.079][strike]!));
    const scale=(fall?0.18:1)/(fall?1:1+strike*1.8);
    const base=(small?1910:kind==='lip'?1280:kind==='strike'?405:736)*rng.range(0.9,1.13);
    const phases=[1,1.681,2.79,4.13].map(v=>2*Math.PI*v*base*rng.range(0.98,1.02));
    // Each resonant mode is a damped second-order oscillator. Initialise once per hit.
    const modes=phases.map((w,i)=>{
      const decay=Math.exp(-((small?67:22)+14*i)/rate);
      return {a:2*Math.cos(w/rate)*decay,b:decay*decay,x:0,y:-Math.sin(w/rate)/decay/(1+i)};
    });
    let noise=0;
    for(let j=start;j<samples.length;j++) {
      const t=(j-start)/rate;
      const n=rng.range(-1,1),high=n-noise;
      noise=n;
      const click=high*0.24*Math.exp(-550*t);
      let tone=0;
      for(const m of modes) {
        tone+=m.x;
        const next=m.a*m.x-m.b*m.y;
        m.y=m.x;m.x=next;
      }
      const shell=Math.sin(2*Math.PI*t*(kind==='strike'?149:223)+0.75*Math.sin(47*t))*Math.exp(-34*t);
      const value=click+0.18*tone+(small?0.018:0.23)*shell;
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
  return samples;
}

const gain={tap:0.22,lip:0.51,tray:0.63,shower:0.89,strike:0.86};
const spacing={tap:0.09,lip:0.025,tray:0.042,shower:0.28,strike:0.14};
export class MetalFoley {
  private readonly clips=new Map<Impact,AudioBuffer>();
  private readonly next=new Map<Impact,number>();
  private readonly random=new SeededRandom(4231);
  private recent:number[]=[];
  private voices=0;
  constructor(private ctx:AudioContext,private output:GainNode) {
    for(const kind of Object.keys(gain) as Impact[]) {
      const data=synthMetal(kind,0);
      const buffer=ctx.createBuffer(1,data.length,24000);
      buffer.getChannelData(0).set(data);
      this.clips.set(kind,buffer);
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
    voice.buffer=this.clips.get(kind)!;
    voice.playbackRate.value=this.random.range(0.87,1.13);
    mix.gain.value=gain[kind]*this.random.range(0.81,1.09);
    voice.connect(mix);
    mix.connect(this.output);
    voice.onended=()=>{this.voices--;voice.disconnect();mix.disconnect();};
    voice.start(time);
  }
}
