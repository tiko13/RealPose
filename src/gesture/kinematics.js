import {rotation,mulVec,multiply,transpose} from '../core/index.js'

export const fingers = Object.freeze(['thumb','index','middle','ring','little'])
export const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]]
export const sub = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const times = (a,k) => [a[0]*k,a[1]*k,a[2]*k]
export const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x))
export const rad = Math.PI / 180
const identity3 = [1,0,0,0,1,0,0,0,1]

/** Reflect into a canonical hand once for all finger calculations. Its own inverse.
 * @param {number[]} point */
export function canonical(rig,point) {
  const [x,y,z]=point
  return [x*rig.parity,y,z*rig.bendDirection]
}

/**
 * @typedef {{name:string, base:number, locked:boolean, origin:number[],
 *   lengths:number[], rolls:number[], frames:number[][], rest:number[], limits:number[][]}} Chain
 */

/** Factor measured segment directions into relative rest frames and lengths. A strongly
 * foreshortened return stroke is interpreted as flexion past 90°, not 180° of spread.
 * @returns {Chain[]} */
export function buildChains(rig, jointLimits) {
  const points = []
  for (const {ref,local} of rig.points) points[ref.index] = canonical(rig,local)
  return fingers.map((name,i)=>{
    const base=1+i*4
    const origin=points[base] ?? []
    const chain={name,base,origin,locked:false,lengths:[],rolls:[],frames:[],rest:[],limits:[]}
    let parent=identity3
    for(let j=0;j<3;j++) {
      const a=points[base+j], b=points[base+j+1]
      if (!a || !b) { chain.locked=true; break }
      const [x,y,z]=mulVec(transpose(parent),sub(b,a))
      const length=Math.hypot(x,y,z)
      if (length<1e-6) { chain.locked=true; break }
      const reverse = y<0 && Math.abs(y)>Math.abs(x)*.25
      const sign = reverse?-1:1
      const roll = Math.atan2(sign*x,sign*y)/rad
      let pitch = Math.atan2(z,sign*Math.hypot(x,y))/rad
      if (pitch < -150) pitch+=360
      const frame=rotation({yaw:0,pitch,roll})
      chain.frames.push(frame)
      chain.lengths.push(length)
      chain.rolls.push(roll)
      chain.rest.push(pitch)
      parent = multiply(parent,frame)
    }
    if (!chain.locked) {
      // Three relative flexions, a base spread and (thumb only) opposition.
      chain.rest.push(chain.rolls[0],0)
      chain.limits=[...(i?jointLimits:[[-30,65],[-10,75],[-10,80]]),
        i?[-36,36]:[-38,88],i?[0,0]:[-15,150]].map(([lo,hi],k)=>
          [Math.min(lo,chain.rest[k]),Math.max(hi,chain.rest[k])])
    }
    return chain
  })
}

/** @param {Chain} chain @param {number[]} q */
export function forward(chain,q) {
  let frame=rotation({yaw:-q[4],pitch:0,roll:0})
  const points=[chain.origin]
  for(let i=0;i<3;i++) {
    frame=multiply(frame,rotation({yaw:0,pitch:q[i],roll:i?chain.rolls[i]:q[3]}))
    points.push(add(points[i],times([frame[1],frame[4],frame[7]],chain.lengths[i])))
  }
  return points
}

/** Solve symmetric positive definite 3x3 with a small Cholesky factor. */
function solve3(m,v) {
  const a=Math.sqrt(m[0]), b=m[3]/a, c=m[6]/a
  const d=Math.sqrt(m[4]-b*b), e=(m[7]-b*c)/d
  const f=Math.sqrt(m[8]-c*c-e*e)
  const x=v[0]/a,y=(v[1]-b*x)/d,z=(v[2]-c*x-e*y)/f
  const w=z/f,t=(y-e*w)/d
  return [(x-b*t-c*w)/a,t,w]
}

// A straight finger has a singular Jacobian along its own length. Seed a bend
// in this case, or when a limited joint stalls the iteration. For a chosen pair
// of distal flexions, point the remaining two axes at the requested direction.
function bentSeed(chain,q,target) {
  const d=sub(target,chain.origin)
  let best=q, cost=Math.hypot(...sub(forward(chain,q)[3],target))
  const samples=[[10,14],[18,30],[22,52],[22,70],[23,80],[40,80],[65,60],[90,60]]
  for(const [mid,end] of samples) {
    const trial=[0,clamp(mid,...chain.limits[1]),clamp(end,...chain.limits[2]),0,0]
    const [x,y,z]=sub(forward(chain,trial)[3],chain.origin)
    if(Math.hypot(x,y,z)<1e-8) continue
    for(const opposition of chain.base===1?[q[4],0,45,95,130]:[0]) {
      const [a,b,c]=mulVec(rotation({yaw:opposition,pitch:0,roll:0}),d)
      const projected=Math.sqrt(Math.max(0,a*a+b*b-x*x))
      const roll=(Math.atan2(a,b)-Math.atan2(x,projected))/rad
      const pitch=(Math.atan2(c,projected)-Math.atan2(z,y))/rad
      trial[0]=clamp(pitch,...chain.limits[0])
      trial[3]=clamp(roll,...chain.limits[3])
      trial[4]=opposition
      const error=Math.hypot(...sub(forward(chain,trial)[3],target))
      if(error<cost) { best=trial.slice(); cost=error }
    }
  }
  return best
}

/** Bounded damped least squares. The residual is either one tip minus a target or
 * two tips minus each other. Every accepted step strictly reduces the residual.
 * @param {Chain[]} chains @param {number[][]} initial @param {number[]} target
 * @param {number} tolerance
 */
export function reach(chains,initial,target,tolerance) {
  let params=initial.map(values=>values.slice())
  const tip=(i,q)=>forward(chains[i],q)[3]
  const error=q=>sub(tip(0,q[0]),chains.length===1 ? target : tip(1,q[1]))
  let delta = error(params)
  let seeded=false
  for(let pass=0;pass<12 && Math.hypot(...delta)>tolerance;pass++) {
    const columns=[]
    for(let i=0;i<params.length;i++){
      const q=params[i], start=tip(i,q)
      for (let j=0;j<q.length;j++) {
        const [lo,hi]=chains[i].limits[j]
        if (hi===lo) continue
        const test=q.slice()
        test[j]+=.01
        const v=times(sub(tip(i,test),start),(i?-1:1)/(.01*rad))
        columns.push({i,j,lo,hi,v})
      }
    }
    // dq = -Jᵀ (JJᵀ + λ²I)⁻¹ delta. Freeze saturated joints that would
    // move farther out of bounds, then recompute using the remaining axes.
    let free=columns, step
    while (true) {
      const m=timesIdentity(.0016)
      for(const {v} of free) for(let j=0;j<9;j++) m[j]+=v[Math.floor(j/3)]*v[j%3]
      step = solve3(m,delta)
      const kept=free.filter(({i,j,lo,hi,v})=>{
        const d=-dot(step,v), q=params[i][j]
        return !(q<=lo && d<0 || q>=hi && d>0)
      })
      if (kept.length===free.length) break
      free=kept
    }
    let accepted=false
    for(let amount=1;amount>=1/16;amount/=2) {
      const trial=params.map(row=>row.slice())
      for(const {i,j,lo,hi,v} of free) {
        trial[i][j]=clamp(trial[i][j]-amount*clamp(dot(step,v)/rad,-25,25),lo,hi)
      }
      const next=error(trial)
      if (dot(next,next)<dot(delta,delta)) {
        accepted=true
        params=trial
        delta=next
        break
      }
    }
    if (!accepted || pass===5) {
      if(!seeded && chains.length===1 && Math.hypot(...delta)>tolerance) {
        seeded=true
        const q=bentSeed(chains[0],params[0],target)
        if(q!==params[0]) {
          params=[q]
          delta=error(params)
          continue
        }
      }
      if(!accepted) break
    }
  }
  return {params,distance:Math.hypot(...delta)}
}

function timesIdentity(scale) {
  return [scale,0,0,0,scale,0,0,0,scale]
}

/** Shortest distance between two nondegenerate finite bones in local 3D. */
function segmentDistance(p,q,r,s) {
  const a=sub(q,p), b=sub(s,r), c=sub(p,r)
  const aa=dot(a,a), bb=dot(b,b), ab=dot(a,b), ac=dot(a,c), bc=dot(b,c)
  const det=aa*bb-ab*ab
  let t=det>1e-14 ? clamp((ab*bc-bb*ac)/det,0,1):0
  const u=clamp((ab*t+bc)/bb,0,1)
  t=clamp((ab*u-ac)/aa,0,1)
  return Math.hypot(...sub(add(c,times(a,t)),times(b,u)))
}

export function collision(chains,local,threshold,pinch) {
  for(let i=0;i<5;i++) for(let j=i+1;j<5;j++) {
    if (chains[i].locked || chains[j].locked) continue
    for(let m=0;m<3;m++) for(let n=0;n<3;n++) {
      if(pinch && i===0 && j===1 && m===2 && n===2) continue
      const a=chains[i].base+m,b=chains[j].base+n
      if(segmentDistance(local[a],local[a+1],local[b],local[b+1])<threshold)
        return [chains[i].name,chains[j].name]
    }
  }
  return null
}
