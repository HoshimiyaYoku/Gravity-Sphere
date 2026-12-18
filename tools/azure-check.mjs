// Compare both schedules against identical, uninterrupted physical landings.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null,ws:false,hmr:false},optimizeDeps:{noDiscovery:true}});
try {
  await RAPIER.init();
  const {JackpotWheelPhysics}=await server.ssrLoadModule('/src/jpc/JackpotWheelPhysics.ts');
  const {STAR_POCKET_AWARDS,STAR_POCKET_INCREMENT,StarTowerDraw}=await server.ssrLoadModule('/src/draw/JpTypeDraw.ts');
  const n=Number(process.argv[2]||128);
  assert(Number.isInteger(n)&&n>0);
  // A separate, idealised comparison. No simulated result is used to choose a real slot.
  const {SeededRandom}=await server.ssrLoadModule('/src/core/SeededRandom.ts');
  const samples=1000000;
  for(const step of [50,STAR_POCKET_INCREMENT]){
    const random=new SeededRandom(52371);
    let high=0,full=0,total=0;
    for(let g=0;g<samples;g++){
      const prices=[...STAR_POCKET_AWARDS];
      let bank=new StarTowerDraw().balls;
      for(;;){
        const slot=Math.floor(random.next()*prices.length);
        if(!prices[slot])break;
        bank+=prices[slot];
        prices[slot]+=step;
      }
      total+=bank;
      if(bank>=1000)high++;
      if(bank>=3000)full++;
    }
    console.log('independent uniform slots',{samples,step,mean:total/samples,high,full});
  }
  const bins=Array(12).fill(0),runs=[];
  let seed=0;
  for(let g=0;g<n;g++){
    const draw=new StarTowerDraw(),old=[...STAR_POCKET_AWARDS];
    let prior=draw.balls,now=prior;
    for(;;){
      const drop=new JackpotWheelPhysics(Math.imul(++seed,0x9e3779b1)>>>0,'star');
      let i;
      try {while(i===undefined && drop.seconds<60) i=drop.step();} finally {drop.dispose();}
      assert.notEqual(i,undefined,'no landing on draw '+seed);
      bins[i]++;
      const {gained}=draw.land(i);
      if(!gained)break;
      prior+=old[i];old[i]+=50;now+=gained;
    }
    runs.push([prior,now]);
  }
  console.log({n,bins,distributions:[0,1].map(i=>{
    const a=runs.map(r=>r[i]).sort((x,y)=>x-y);
    return {mean:a.reduce((x,y)=>x+y,0)/n,median:a[Math.floor(n/2)],over1000:a.filter(x=>x>=1000).length,max:a.at(-1)};
  })});
} finally {await server.close();}
