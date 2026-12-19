/** @typedef {{local:number[],x:number,y:number,weight?:number}} Observation
 * @typedef {{baseline:import('./index.js').Angles,scale:number,pivot:{x:number,y:number},score:number,rmsPx:number,residuals:number[],ambiguous:boolean}} Result
 */
const rad = Math.PI / 180

/**
 * Rotated weak-perspective similarity search. Observations and returned pivot use
 * canvas coordinates. Width is a measured, candidate-independent pixel span.
 * @param {Observation[]} observations
 * @param {number} width
 * @param {{yaw?:number,pitch?:number,robust?:boolean,profile?:number}} [options]
 * @returns {Result|null}
 */
export function searchFit(observations,width,{yaw=60,pitch=40,robust=true,profile=0}={}) {
  const n=observations.length
  if (n<2 || !(width>1e-8 && Number.isFinite(width)) ||
      ![yaw,pitch].every(v=>Number.isFinite(v)&&v>=0&&v<=90)) return null
  const u=new Float64Array(n), v=new Float64Array(n)
  const weights=observations.map(p=>p.weight??1)
  const total=weights.reduce((a,b)=>a+b,0)
  if (!(total>0) || weights.some(w=>w<0)) return null
  const transition=.03*width

  /** @returns {Result|null} */
  function trial(turn,nod,reweight=false) {
    const s=Math.sin(turn*rad), c=Math.cos(turn*rad)
    const t=Math.sin(nod*rad), d=Math.cos(nod*rad)
    for (let i=0;i<n;i++) {
      const [x,y,z]=observations[i].local
      u[i]=c*x+s*(t*y+d*z)
      v[i]=d*y-t*z
    }
    const residuals=[]
    let a,b,tx,ty,loss,squared
    const passes=robust && reweight ? 3 : 1
    for (let pass=0;pass<passes;pass++) {
      let sx=0,sy=0,su=0,sv=0,wSum=0,dot=0,cross=0,norm=0
      for (let i=0;i<n;i++) {
        const {x,y}=observations[i]
        const w=pass===0 ? weights[i] : weights[i]*Math.min(1,transition/residuals[i])
        sx+=w*x; sy-=w*y; su+=w*u[i]; sv+=w*v[i]; wSum+=w
        dot+=w*(x*u[i]-y*v[i])
        cross-=w*(y*u[i]+x*v[i])
        norm+=w*(u[i]**2+v[i]**2)
      }
      norm-=(su*su+sv*sv)/wSum
      if (!(norm>1e-12)) return null
      a=(dot-(sx*su+sy*sv)/wSum)/norm
      b=(cross-(sy*su-sx*sv)/wSum)/norm
      tx=(sx-a*su+b*sv)/wSum
      ty=(sy-b*su-a*sv)/wSum
      loss=squared=0
      for (let i=0;i<n;i++) {
        const {x,y}=observations[i]
        const dist=Math.sqrt((a*u[i]-b*v[i]+tx-x)**2+(b*u[i]+a*v[i]+ty+y)**2)
        residuals[i]=dist
        squared+=weights[i]*dist**2
        loss+=weights[i]*(robust && dist>transition ? transition*(2*dist-transition) : dist**2)
      }
    }
    const scale=Math.hypot(a,b)
    if (!(scale>1e-8) || !Number.isFinite(loss)) return null
    return {baseline:{yaw:turn,pitch:nod,roll:-Math.atan2(b,a)/rad},
      scale,pivot:{x:tx,y:-ty},score:Math.sqrt(loss/total)/width,
      rmsPx:Math.sqrt(squared/total),residuals,ambiguous:false}
  }

  // Seed the refinement with separated basins, including boundary optima.
  const coarse=[]
  const grid=max=>Array.from({length:Math.ceil(max/2)+1},(_,i)=>Math.min(max,-max+i*4))
  for (const turn of grid(yaw)) for (const nod of grid(pitch)) {
    const candidate=trial(turn,nod)
    if (candidate) coarse.push(candidate)
  }
  const byError=(a,b)=>a.score-b.score
  const separation=(a,b)=>Math.max(Math.abs(a.baseline.yaw-b.baseline.yaw),Math.abs(a.baseline.pitch-b.baseline.pitch))
  const seeds=[]
  for (const candidate of coarse.sort(byError)) {
    if (seeds.every(other=>separation(other,candidate)>=12)) seeds.push(candidate)
    if (seeds.length===5) break
  }
  if (!seeds.length) return null
  function refine(center,radius,units) {
    const {yaw:y,pitch:p}=center.baseline
    let best=trial(y,p,true) ?? center
    for (let i=-radius;i<=radius;i++) for (let j=-radius;j<=radius;j++) {
      const turn=(Math.round(y*units)+i)/units, nod=(Math.round(p*units)+j)/units
      if (Math.abs(turn)>yaw || Math.abs(nod)>pitch) continue
      const candidate=trial(turn,nod,true)
      if (candidate && candidate.score<best.score) best=candidate
    }
    return best
  }
  const refined=seeds.map(seed=>refine(refine(seed,4,1),7,10)).sort(byError)
  // Three unilateral anchors admit a second, nearly frontal solution.
  // Prefer a consistent visible side only among near-equal fits.
  if(profile) {
    const rank=f=>f.score+.02*Math.max(0,1-profile*f.baseline.yaw/65)
    refined.sort((a,b)=>rank(a)-rank(b))
  }
  const best=refined[0]
  best.ambiguous=refined.some(candidate=>separation(candidate,best)>12 && candidate.score<=best.score+.005)
  return best
}
