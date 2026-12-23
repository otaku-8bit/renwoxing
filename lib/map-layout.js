// Offset selection handles only; coordinates and route endpoints stay exact.
export function layoutMapLabels(items,bounds){
 const occupied=[];
 return items.map(({point,width})=>{
  const candidates=[];
  for(let y=bounds.top;y<=bounds.bottom;y+=72)for(let x=bounds.left+width/2;x<=bounds.right-width/2;x+=Math.max(76,width+12))candidates.push([x,y]);
  candidates.unshift([Math.max(bounds.left+width/2,Math.min(bounds.right-width/2,point[0])),Math.max(bounds.top,Math.min(bounds.bottom,point[1]))]);
  candidates.sort((a,b)=>Math.hypot(a[0]-point[0],a[1]-point[1])-Math.hypot(b[0]-point[0],b[1]-point[1]));
  const fits=([x,y])=>occupied.every(r=>Math.abs(x-r.x)>=(width+r.width)/2+10||Math.abs(y-r.y)>=70);
  const chosen=candidates.find(fits)||candidates.at(-1)||point;
  occupied.push({x:chosen[0],y:chosen[1],width});return chosen;
 });
}
