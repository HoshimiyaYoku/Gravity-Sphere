// A gravity balance under a slow, common crank. The three sliding brass weights
// have equal mass. A hanging counterweight puts the centre of gravity below the pivot.
// With horizontal moment M and vertical moment -D, equilibrium is tan(theta)=-M/D.
const offsets=[-3.15,0,3.15];
const phase=[-Math.PI/3,0,Math.PI/3];
const throwRadius=0.98, ballast=4.7;
export const beamLimit=Math.atan(2*throwRadius/ballast);
export const indexAngles=Array.from({length:7},(_,i)=>
  Math.atan(Math.tan(beamLimit)*Math.sin((i-3)*Math.PI/6)));

export function balancePose(clock:number) {
  const weights=offsets.map((x,i)=>x+throwRadius*Math.sin(clock+phase[i]!));
  const angle=-Math.atan(weights.reduce((sum,x)=>sum+x,0)/ballast);
  // The pointer extends up from the fulcrum. Positive angles point to the left.
  const index=indexAngles.slice(1,-1).filter(limit=>-angle>limit).length;
  return {weights,angle,index};
}
