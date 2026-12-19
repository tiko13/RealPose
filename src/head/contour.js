/** Optional silhouette correction in the unrolled camera frame. */
export function contourOffset(x,index,yaw) {
  const rad=yaw*Math.PI/180
  const c=Math.cos(rad)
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

/** Report only new intersections relative to the captured input. */
export function crossingRefs(before,after,scale,unitScale) {
  const epsilon=1e-10*scale*scale
  const current=epsilon*unitScale*unitScale
  if (after.length) for (const [i,j,k,l] of checks) {
    if (crosses(after[i],after[j],after[k],after[l],current) &&
        !crosses(before[i],before[j],before[k],before[l],epsilon))
      return [i,j,k,l].map(index=>({part:'face',index}))
  }
  return []
}

const facePairs=[[0,16],[36,39],[39,42],[42,45],[48,54],[60,64]]
const bodyPairs=[[16,14],[14,15],[15,17],[16,17]]
/** Compare unrolled x order before the parent motion. A negative determinant
 * in a parent is a deliberate reflection, never a feature inversion. */
export function orderConflict(body,face,mirror) {
  for (const [part,points,pairs] of [['body',body,bodyPairs],['face',face,facePairs]]) {
    for (const [a,b] of pairs) {
      const u=points[a],v=points[b]
      if (!u || !v) continue
      const sign=mirror?-1:1
      if ((v[0]-u[0])*sign>1e-8 && (v[1]-u[1])*sign < -1e-8)
        return [{part,index:a},{part,index:b}]
    }
  }
  return []
}
