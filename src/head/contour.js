/** Optional silhouette correction in the unrolled camera frame. */
export function contourOffset(x,index,yaw) {
  const rad=yaw*Math.PI/180
  const c=Math.abs(Math.cos(rad))
  return x*(Math.abs(index-8)/8)*(Math.hypot(c,.85*Math.sin(rad))-c)
}

function edges(start,end,close=false) {
  const result=[]
  for (let i=start;i<end;i++) result.push([i,i+1])
  if (close) result.push([end,start])
  return result
}
const jaw=edges(0,16)
const features=[edges(36,41,true),edges(42,47,true),edges(48,59,true),edges(60,67,true)]
const checks=[]
for (const loop of [jaw,...features]) {
  for (let i=0;i<loop.length;i++) {
    for (let j=i+1;j<loop.length;j++) {
      if (!loop[i].some(v=>loop[j].includes(v))) checks.push([...loop[i],...loop[j]])
    }
  }
}
for (const a of jaw) for (const loop of features.slice(0,3)) for (const b of loop) checks.push([...a,...b])
for (const outer of features[2]) for (const inner of features[3]) checks.push([...outer,...inner])

const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
function crosses(a,b,c,d,eps) {
  if (!a||!b||!c||!d) return false
  // Exclude tangency and collapsed segments, in particular closed eyelids.
  const s=side(a,b,c),t=side(a,b,d)
  if (s*t>=0 || Math.min(Math.abs(s),Math.abs(t))<=eps) return false
  const u=side(c,d,a),v=side(c,d,b)
  return u*v<0 && Math.min(Math.abs(u),Math.abs(v))>eps
}

// At an intersection, interpolate depth on both segments. Omit the
// nearest endpoint of the farther edge, keeping all 3D points editable.
export function resolveOverlaps(before,after,depth,scale,unitScale) {
  const epsilon=1e-10*scale*scale
  const current=epsilon*unitScale*unitScale
  if(!after.length) return
  for(const [i,j,k,l] of checks) {
    const a=after[i],b=after[j],c=after[k],d=after[l]
    if(a?.occluded||b?.occluded||c?.occluded||d?.occluded||
       !crosses(a,b,c,d,current)||crosses(before[i],before[j],before[k],before[l],epsilon)) continue
    const t=side(c,d,a)/(side(c,d,a)-side(c,d,b))
    const u=side(a,b,c)/(side(a,b,c)-side(a,b,d))
    const first=depth[i]+t*(depth[j]-depth[i])
    const second=depth[k]+u*(depth[l]-depth[k])
    const back=first<second?(t<.5?a:b):(u<.5?c:d)
    back.occluded=true
  }
}
