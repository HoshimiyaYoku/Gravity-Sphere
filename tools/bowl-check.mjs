// Compare a previous throat with the current model. Do not change the production world.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import RAPIER from '@dimforge/rapier3d-compat';
const trials=Number(process.argv[2]??64);
assert(Number.isInteger(trials)&&trials>0);
const vite=await createServer({configFile:false,
  server:{middlewareMode:true,hmr:false,watch:null,ws:false},optimizeDeps:{noDiscovery:true},
  plugins:[{name:'previous-throat',transform(code,id){
    if(id.endsWith('/SingleHolePhysics.ts?previous'))return code.replace(/innerRadius: [\d.]+,/,'innerRadius: 0.225,');
  }}],
});
try {
  await RAPIER.init();
  for(const previous of [true,false]){
    const {SingleHolePhysics,isNearDrawMouth,DRAW_LAYOUT:layout}=
      await vite.ssrLoadModule('/src/draw/SingleHolePhysics.ts'+(previous?'?previous':''));
    if(previous)assert.equal(layout.innerRadius,0.225);
    let total=0,lip=0,laps=0;
    for(let seed=1;seed<=trials;seed++){
      const ball=new SingleHolePhysics(seed);
      try {
        let angle=Math.atan2(ball.ballPosition.z,ball.ballPosition.x);
        for(let n=0;;n++){
          assert(n*layout.stepSeconds<65,'no collection, seed '+seed);
          const hit=ball.step(),{x,y,z}=ball.ballPosition;
          const next=Math.atan2(z,x);
          if(isNearDrawMouth(Math.hypot(x,z),y)){
            lip+=layout.stepSeconds;
            laps+=Math.abs(Math.atan2(Math.sin(next-angle),Math.cos(next-angle)))/(2*Math.PI);
          }
          angle=next;
          total+=layout.stepSeconds;
          if(hit)break;
        }
      }finally{ball.dispose();}
    }
    console.log({trials,radius:layout.innerRadius,meanSeconds:total/trials,lipSeconds:lip/trials,lipTurns:laps/trials});
  }
}finally{await vite.close();}
