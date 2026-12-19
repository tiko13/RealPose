import {names,pose} from '../defaults/gestures.js'
import {oriented,mulVec,transpose,inverse,transform} from '../core/index.js'
import {fingers,canonical,clamp,forward,reach,collision} from './kinematics.js'

/** @typedef {import('../hand/index.js').HandRig} HandRig
 * @typedef {import('../gesture/kinematics.js').Chain} Chain
 * @typedef {{index:number,local:number[]}} Target
 * @typedef {{preset?:string|null,intensity?:number,curl?:number,spread?:number,
 *   thumb?:number,index?:number,middle?:number,ring?:number,little?:number,
 *   opposition?:number, target?:Target|null} & Partial<Record<'thumb1'|'thumb2'|'thumb3'|
 *   'index1'|'index2'|'index3'|'middle1'|'middle2'|'middle3'|'ring1'|'ring2'|'ring3'|
 *   'little1'|'little2'|'little3',number>>} Gesture
 * @typedef {{key:string,label:string,min:number,max:number,step:number,group:string,disabled:boolean}} Control
 * @typedef {{local:number[][],angles:number[][],warnings:string[],code?:string,distance?:number}} Solution */

const title=s=>s[0].toUpperCase()+s.slice(1)

/** @param {HandRig|null} rig @returns {Control[]} */
export function gestureControls(rig) {
  const unavailable=i=>!rig?.chains[i] || rig.chains[i].locked
  const all=fingers.every((_,i)=>unavailable(i))
  const controls=[]
  function push(key,label,group,disabled,min=-1,max=1,step=.01){
    controls.push({key,label,min,max,step,group,disabled})
  }
  push('intensity','Preset blend','Hand',all,0)
  push('curl','Master curl','Hand',all)
  push('spread','Spread','Hand',all)
  push('opposition','Thumb opposition','Hand',unavailable(0))
  fingers.forEach((name,i)=>push(name,title(name),'Finger curl',unavailable(i)))
  fingers.forEach((name,i)=>{
    for(let j=1;j<=3;j++) {
      push(name+j,['Base','Middle','Tip'][j-1]+' flexion °',title(name)+' joints',unavailable(i),-110,110,1)
    }
  })
  return controls
}

const descriptors=gestureControls(null)
/** @type {Readonly<Gesture>} */
export const resetGesture=Object.freeze({
  ...Object.fromEntries(descriptors.map(({key})=>[key,0])),
  intensity:1,preset:null,target:null
})

/** Complete sets of values for a single session.edit. @type {Readonly<Record<string,Readonly<Gesture>>>} */
export const gesturePresets=Object.freeze(Object.fromEntries(
  names.map(preset=>[preset,Object.freeze({...resetGesture,preset})])))

const limit=(chain,q)=>q.map((v,i)=>clamp(v,...chain.limits[i]))

/** @param {Chain} chain @param {number} i @param {Gesture} g */
function parameters(chain,i,g,curve) {
  const q=chain.rest.slice()
  if(g.preset) {
    const goal=limit(chain,pose(g.preset,i,curve))
    for(let j=0;j<5;j++) q[j]+=(goal[j]-q[j])*(g.intensity??1)
  }
  const curl=clamp((g.curl??0)+(g[chain.name]??0),-1,1)
  const flex=i?curve:[5,20,35]
  for(let j=0;j<3;j++) q[j]+=curl*flex[j]+(g[chain.name+(j+1)]??0)
  const openness=1-clamp(q[0]/80,0,1)
  q[3]+=(g.spread??0)*[27,16,3,-10,-21][i]*openness
  if (!i) q[4]+=curl*123+(g.opposition??0)*135
  return limit(chain,q)
}

export function validGesture(g) {
  if(!g || typeof g!=='object' || Array.isArray(g)) return false
  if(g.preset!=null && !names.includes(g.preset)) return false
  if(g.target!=null && (!isTip(g.target.index) || !Array.isArray(g.target.local) ||
      g.target.local.length!==3 || !g.target.local.every(Number.isFinite))) return false
  for(const key of Object.keys(g)) {
    if(key==='target'||key==='preset') continue
    const control=descriptors.find(c=>c.key===key)
    if (!control || !Number.isFinite(g[key]) || g[key]<control.min || g[key]>control.max) return false
  }
  return true
}
const isTip=i=>[4,8,12,16,20].includes(i)

/** Return sparse local coordinates keyed by hand landmark index, with length-preserving
 * joint rotations in canonical local space. Incomplete fingers remain rigid.
 * @param {HandRig} rig @param {Gesture} [gesture] @returns {Solution}
 */
export function solveGesture(rig,gesture={}) {
  const local=[]
  for(const {ref,local:rest} of rig.points) local[ref.index]=rest
  const angles=[], warnings=[]
  /** @type {Solution} */
  const result={local,angles,warnings}
  if (!validGesture(gesture)) return {...result,code:'INVALID_GESTURE'}
  const chains=rig.chains
  for(const [i,chain] of chains.entries()) {
    angles[i]=chain.locked?[]:parameters(chain,i,gesture,rig.curlCurve)
  }
  const tolerance=rig.palmWidth*.02
  const pinch=gesture.preset==='Pinch' && (gesture.intensity??1)>0
  if(pinch) {
    if(chains[0].locked||chains[1].locked) return {...result,code:'INCOMPLETE_PINCH'}
    const full=[0,1].map(i=>parameters(chains[i],i,{...gesture,intensity:1},rig.curlCurve))
    const {params,distance}=reach(chains.slice(0,2),full,[],tolerance)
    result.distance=distance
    if(distance>tolerance) warnings.push('Pinch out of reach. Showing the closest legal contact.')
    for(const i of [0,1]) {
      angles[i]=limit(chains[i],angles[i].map((q,j)=>
        q+(params[i][j]-full[i][j])*(gesture.intensity??1)))
    }
  }
  if(gesture.target) {
    const i=gesture.target.index/4-1
    if(chains[i].locked) return {...result,code:'INCOMPLETE_FINGER'}
    const {params,distance}=reach([chains[i]],[angles[i]],canonical(rig,gesture.target.local),tolerance)
    angles[i]=params[0]
    result.distance=distance
    if(distance>tolerance) warnings.push('Target out of reach at this depth. Showing the closest pose.')
  }
  let changed=false
  for(const [i,chain] of chains.entries()) {
    if(chain.locked || angles[i].every((v,j)=>v===chain.rest[j])) continue
    const points=forward(chain,angles[i])
    for(let j=1;j<=3;j++) local[chain.base+j]=canonical(rig,points[j])
    changed=true
  }
  if(changed) {
    const pair=collision(chains,local,rig.palmWidth*.025,pinch)
    if(pair) warnings.push('Possible contact between '+pair.join(' and ')+'.')
  }
  return result
}

/** Capture one local fingertip target. During a drag, supply the gesture from pointer
 * down so the depth plane stays fixed. Optional depth is in normalized camera units.
 * @param {HandRig} rig @param {import('../core/index.js').Angles} angles
 * @param {Gesture} gesture @param {number} index @param {import('../core/index.js').XY} point
 * @param {number} [depth] @returns {{target:Target}} */
export function gestureTarget(rig,angles,gesture,index,point,depth) {
  if(!isTip(index) || rig.chains[index/4-1].locked) throw new RangeError('INCOMPLETE_FINGER')
  const p=transform(inverse(rig.parent),point)
  const R=oriented(rig,{yaw:angles.yaw+rig.baseline.yaw,pitch:angles.pitch+rig.baseline.pitch,
                    roll:angles.roll+rig.baseline.roll})
  const z=depth??mulVec(R,solveGesture(rig,gesture).local[index])[2]
  const local=mulVec(transpose(R),[(p.x-rig.pivot.x)/rig.scale,(rig.pivot.y-p.y)/rig.scale,z])
  return {target:{index,local}}
}
