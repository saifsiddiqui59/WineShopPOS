// Ara model_walk is an in-place clip: recorded forward travel is 1.4916 leg
// lengths per cycle (Ara 3D Gen mocap-info.ts, pinned revision 54a328f).
export const RUNWAY_CYCLES=3;
export const RUNWAY_SPEED=.82;
export function runwayDistance(legLength,bodyHeight){
  const leg=Number.isFinite(legLength)&&legLength>0?legLength:bodyHeight*.48;
  return Math.max(0,leg*1.4916*RUNWAY_CYCLES);
}
export function runwayPosition(progress,distance){
  const p=Math.max(0,Math.min(1,progress));
  return {x:0,z:-distance*(1-p),yaw:0};
}
export function frameDelta(previous,now){return previous?Math.max(0,Math.min(.1,(now-previous)/1000)):0}
