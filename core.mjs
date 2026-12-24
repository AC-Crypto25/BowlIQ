export function calculateSpeed(distance, release, arrival, fps, slowdown = 1) {
  if (![distance,release,arrival,fps,slowdown].every(Number.isFinite) || distance<=0 || release<0 || arrival<=release || fps<=0 || slowdown<=0) return null;
  const time=(arrival-release)/slowdown, mps=distance/time, delta=1/fps;
  return {time, mps, kmh:mps*3.6, mph:mps*2.236936, frameIntervals:time*fps, low:distance/(time+delta)*3.6, high:time>delta?distance/(time-delta)*3.6:null};
}
export const angle=(a,b,c)=>{
  const u=[a.x-b.x,a.y-b.y],v=[c.x-b.x,c.y-b.y], mag=Math.hypot(...u)*Math.hypot(...v);
  return mag>0?Math.acos(Math.min(1,Math.max(-1,(u[0]*v[0]+u[1]*v[1])/mag)))*180/Math.PI:null;
};
export function nearest(samples,t,maxGap=0.15){
  if(!samples.length)return null;
  const best=samples.reduce((a,b)=>Math.abs(a.t-t)<=Math.abs(b.t-t)?a:b);
  return Math.abs(best.t-t)<=maxGap?best:null;
}
export function crossing(before,after,target){
  if(!before||!after||before.x===after.x|| (before.x-target)*(after.x-target)>0)return null;
  return before.t+(after.t-before.t)*(target-before.x)/(after.x-before.x);
}
export function rgbDistance(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
export function samplePixel(data,w,h,x,y){
  const ix=Math.max(0,Math.min(w-1,Math.round(x))),iy=Math.max(0,Math.min(h-1,Math.round(y))),i=(iy*w+ix)*4;
  return [data[i],data[i+1],data[i+2]];
}
// Color/motion heuristic; not a trained cricket-ball detector. Reject ambiguous/weak candidates.
export function locateBall(current,previous,w,h,predicted,reference,radius){
  const x0=Math.max(1,Math.floor(predicted.x-radius)),x1=Math.min(w-2,Math.ceil(predicted.x+radius)),y0=Math.max(1,Math.floor(predicted.y-radius)),y1=Math.min(h-2,Math.ceil(predicted.y+radius));
  const candidates=[];
  for(let y=y0;y<=y1;y+=2)for(let x=x0;x<=x1;x+=2){
    const color=samplePixel(current,w,h,x,y),motion=rgbDistance(color,samplePixel(previous,w,h,x,y)),match=rgbDistance(color,reference);
    if(motion<35||match>65)continue;
    const score=1-match/100+Math.min(motion/160,1)*.35-Math.hypot(x-predicted.x,y-predicted.y)/radius*.30;
    if(score>.7)candidates.push({x,y,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const best=candidates[0];if(!best)return null;
  const alternate=candidates.find(p=>Math.hypot(p.x-best.x,p.y-best.y)>9);
  if(alternate&&best.score-alternate.score<.10)return null;
  const cluster=candidates.filter(p=>Math.hypot(p.x-best.x,p.y-best.y)<=5&&p.score>=best.score-.15);
  if(cluster.length>24)return null;
  return {x:cluster.reduce((s,p)=>s+p.x,0)/cluster.length,y:cluster.reduce((s,p)=>s+p.y,0)/cluster.length,score:best.score};
}
