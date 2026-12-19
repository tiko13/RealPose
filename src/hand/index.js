import {rotation,oriented,mulVec,transpose,transform,identity,validatePatch,searchFit} from '../core/index.js'
import {buildChains,sub,dot,times,rad} from '../gesture/kinematics.js'
import {solveGesture,resetGesture} from '../gesture/index.js'
import {handedness,templateFor} from './template.js'
export {handTemplate,createHand} from './template.js'

/** @typedef {import('../core/index.js').Angles} Angles
 * @typedef {import('../core/index.js').XY} XY
 * @typedef {import('../core/index.js').Patch} Patch
 * @typedef {import('../core/index.js').FitOptions & {curlCurve?:number[],jointLimits?:number[][]}} HandOptions
 * @typedef {{version:1,templateVersion:1,part:string,quality:'full'|'limited'|'rollOnly',
 *   pivot:XY,scale:number,parent:number[],inherited?:number[],baseline:Angles,limits:Record<keyof Angles,number[]>,
 *   points:Array<Patch & {local:number[]}>, mirror:boolean,parity:number,facing:'palm'|'back',
 *   bendDirection:number,basis:number[][],palmWidth:number,curlCurve:number[],
 *   chains:import('../gesture/kinematics.js').Chain[]}} HandRig
 * @typedef {{rig:HandRig|null, axes:(keyof Angles)[], quality:HandRig['quality']|'unavailable',
 *   warnings:string[],rmsPx?:number}} HandFit
 */

const zero={yaw:0,pitch:0,roll:0}
const anchors=[5,9,13,17]
/** @param {number[]} u @param {number[]} v */
function cross(u,v) {
  const [x,y,z]=u,[a,b,c]=v
  return [y*c-z*b,z*a-x*c,x*b-y*a]
}
const normalized=v=>times(v,1/Math.hypot(...v))
const validPoint=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)
const validAngles=a=>a && [a.yaw,a.pitch,a.roll].every(Number.isFinite)

/** @returns {HandFit} */
function unavailable(message) {
  return {rig:null,quality:'unavailable',axes:[],warnings:[message]}
}

/** Seed the orientation independently from the projected longitudinal and transverse
 * axes. The sign of the latter distinguishes a reflection from in-plane rotation. */
function basisFrom(points,pivot,knuckles,threshold) {
  const delta=p=>[p.x-pivot.x,pivot.y-p.y,0]
  const mean=knuckles.reduce((v,i)=>[v[0]+delta(points[i])[0],v[1]+delta(points[i])[1],0],[0,0,0])
  let long=knuckles.includes(9)?delta(points[9]):times(mean,1/(knuckles.length||1))
  const scale=Math.hypot(...long)
  long=scale>threshold?normalized(long):[0,1,0]
  const across=knuckles.length>=2?sub(delta(points[knuckles[0]]),delta(points[knuckles.at(-1)])):[0,0,0]
  const orthogonal=sub(across,times(long,dot(across,long)))
  const span=Math.hypot(...orthogonal)
  const first=span>threshold?normalized(orthogonal):[long[1],-long[0],0]
  const normal=normalized(cross(first,long))
  return {basis:[cross(long,normal),long,normal],parity:Math.sign(normal[2]),span,scale,
    roll:Math.atan2(long[0],long[1])/rad}
}

/**
 * Infer depth once. Where the projection has strongly shortened an observed segment,
 * allow a bend into depth instead of silently assigning a tiny bone. Use the template
 * prior for long strokes and a smooth blend between the two estimates.
 */
function lift(points,part,pivot,scale,baseline,template,bendDirection) {
  const R=rotation(baseline), inv=transpose(R)
  const view=[]
  const result=[]
  for(let i=0;i<21;i++) {
    const p=points[i]
    if(!p?.present) continue
    const x=(p.x-pivot.x)/scale, y=(pivot.y-p.y)/scale
    let z=mulVec(R,template[i])[2]
    if(i>1 && (i-1)%4 && view[i-1]) {
      const prev=view[i-1], length=Math.hypot(...sub(template[i],template[i-1]))
      const distance=Math.hypot(x-prev[0],y-prev[1])
      const dz=z-mulVec(R,template[i-1])[2]
      const w=Math.min(1,Math.max(0,(.88-Math.hypot(distance,dz)/length)/.24))
      const stroke=(i-1)%4===3 && y<prev[1] ? -1:1
      z=prev[2]+(1-w)*dz+w*stroke*bendDirection*Math.sqrt(Math.max(0,length**2-distance**2))
    }
    view[i]=[x,y,z]
    result.push({ref:{part,index:i},x:p.x,y:p.y,local:mulVec(inv,view[i])})
  }
  return result
}

/** Calibrate a single anatomical side. Use the body wrist only when hand 0 is absent.
 * @param {import('../core/index.js').PoseDocument} doc
 * @param {string} id @param {string} part @param {HandOptions} [options]
 * @returns {HandFit}
 */
export function fitHand(doc,id,part,options={}) {
  if (!['leftHand','rightHand'].includes(part)) return unavailable('Choose a left or right hand.')
  if (!options||typeof options!=='object'||Array.isArray(options)||
      ['mirror','robust','frontal','confirmed'].some(k=>options[k]!==undefined&&typeof options[k]!=='boolean')||
      (options.minConfidence!==undefined&&(!Number.isFinite(options.minConfidence)||options.minConfidence<0||options.minConfidence>1))||
      (options.pivot!==undefined&&!validPoint(options.pivot))) return unavailable('Check the hand calibration values.')
  const person=doc.people.find(p=>p.id===id)
  if (!person) return unavailable('Select a person first.')
  const points=person.parts[part]??[]
  if (!points.some(p=>p.present)) return unavailable('Add a hand to edit this wrist.')
  const wrist=person.parts.body[part==='rightHand'?4:7]
  const pivot=points[0]?.present?points[0]:options.pivot??(wrist?.present?wrist:null)
  if (!validPoint(pivot)) return unavailable('Place the wrist or choose a pivot.')
  const confidence=options.minConfidence??.1
  const visible=i=>points[i]?.present && points[i].visible && points[i].confidence>=confidence
  const knuckles=anchors.filter(visible)
  const threshold=1e-6
  const basis=basisFrom(points,pivot,knuckles,threshold)
  const extent=Math.max(0,...points.filter(p=>p.present).map(p=>Math.hypot(p.x-pivot.x,p.y-pivot.y)))
  if(!(extent>threshold)) return unavailable('Separate the palm landmarks before fitting.')
  const facing=options.facing??'palm', direction=facing==='palm'?1:-1
  const sense=handedness(part)*direction
  const mirror=options.mirror??(basis.span>threshold && basis.parity!==sense)
  const parity=sense*(mirror?-1:1)
  const bendDirection=options.bendDirection??direction
  const template=templateFor(parity,facing)
  const observations=[{local:template[0],x:pivot.x,y:pivot.y,weight:1},
    ...knuckles.map(i=>({local:template[i],x:points[i].x,y:points[i].y,weight:points[i].confidence}))]
  const covered=knuckles.length>=3 && basis.scale>threshold && basis.span>.15*basis.scale && parity===basis.parity
  const result=covered && !options.frontal && !options.baseline ?
    searchFit(observations,basis.scale,{yaw:60,pitch:60,robust:options.robust}) : null
  const scale=options.scale??result?.scale??(basis.scale>threshold?basis.scale:extent/2)
  const baseline=options.baseline??result?.baseline??{...zero,roll:basis.roll}
  const curlCurve=options.curlCurve??[65,90,55]
  const jointLimits=options.jointLimits??[[-25,90],[-10,110],[-10,80]]
  if (!Number.isFinite(scale) || scale<=threshold || !validAngles(baseline) ||
      Math.abs(baseline.pitch)>90 || Math.abs(baseline.yaw)>90 ||
      !['palm','back'].includes(facing) || ![-1,1].includes(bendDirection) ||
      !Array.isArray(curlCurve) || curlCurve.length!==3 || !curlCurve.every(n=>Number.isFinite(n)&&n>=0&&n<=180) ||
      !Array.isArray(jointLimits) || jointLimits.length!==3 || !jointLimits.every(pair=>Array.isArray(pair) &&
       pair.length===2 && pair.every(Number.isFinite) && pair[0]<=0 && pair[1]>=0 && pair[0]>=-180 && pair[1]<=180))
    return unavailable('Check the hand calibration values.')
  const warnings=[]
  if (!points[0]?.present) warnings.push('Using a virtual wrist. Hand point 0 remains missing.')
  if (!options.facing) warnings.push('Palm facing assumed. Choose Back if the fingers bend away.')
  const reliable=covered && result && result.rmsPx/scale<=.08 &&
    Math.max(Math.abs(baseline.yaw),Math.abs(baseline.pitch))<60
  const calibrated=options.frontal || options.baseline || options.confirmed
  const quality=calibrated?'full':!reliable?'rollOnly':result.ambiguous||knuckles.length<4?'limited':'full'
  if (quality==='rollOnly') warnings.push('Palm width or depth is uncertain. Calibrate to enable turn and bend.')
  if (quality==='limited') warnings.push('Approximate palm orientation. Confirm calibration to use the full range.')
  const limit=quality==='full'?30:quality==='limited'?15:0
  /** @type {HandRig} */
  const rig={
    version:1,templateVersion:1,part,quality,pivot:{x:pivot.x,y:pivot.y},scale,
    baseline:{...baseline},parent:[...identity],facing,mirror,parity,bendDirection,
    limits:{yaw:[-limit,limit],pitch:[-limit,limit],roll:[-360,360]},
    points:lift(points,part,pivot,scale,baseline,template,bendDirection),
    basis:basis.basis,chains:[],palmWidth:.88,curlCurve:[...curlCurve]
  }
  const get=i=>rig.points.find(p=>p.ref.index===i)?.local
  if(get(5)&&get(17)) rig.palmWidth=Math.max(.1,Math.hypot(...sub(get(5),get(17))))
  rig.chains=buildChains(rig,jointLimits)
  const missing=rig.chains.filter(chain=>chain.locked).map(c=>c.name)
  if (missing.length) warnings.push('Repair incomplete fingers to articulate '+missing.join(', ')+'.')
  return {rig,quality,axes:limit?['yaw','pitch','roll']:['roll'],warnings,...(result?{rmsPx:result.rmsPx}:{})}
}

/** @param {HandRig} rig @param {Angles} angles */
function orient(rig,angles) {
  return oriented(rig,{yaw:rig.baseline.yaw+angles.yaw,pitch:rig.baseline.pitch+angles.pitch,roll:rig.baseline.roll+angles.roll})
}

function project(rig,R,local) {
  const [x,y]=mulVec(R,local)
  return transform(rig.parent,{x:rig.pivot.x+rig.scale*x,y:rig.pivot.y-rig.scale*y})
}

/** Return a preview only. Existing complete chains survive partial repair.
 * @param {HandRig} rig @param {boolean} replace @param {Angles} angles
 * @returns {Patch[]}
 */
export function repairHand(rig,replace=false,angles=zero) {
  const template=templateFor(rig.parity,rig.facing),R=orient(rig,angles)
  const patch=[]
  const get=i=>rig.points.find(p=>p.ref.index===i)?.local
  for(let index=0; index<21; index++) {
    const chain=rig.chains[Math.floor((index-1)/4)]
    const collapsed=chain?.locked && [0,1,2,3].every(j=>get(chain.base+j))
    if (!replace && get(index) && !collapsed) continue
    let local=template[index]
    if (!replace && chain) {
      // Interpolate offsets between surviving joints. At a missing end, extend
      // from its closest neighbor. Never overwrite an intact imported joint.
      const base=chain.base
      let a=index,b=index
      while(a>=base&&!get(a)) a--
      while(b<=base+3&&!get(b)) b++
      if(collapsed) a=b=base
      if(a>=base||b<=base+3) {
        if(a<base) a=b
        if(b>base+3) b=a
        const left=sub(get(a),template[a]), right=sub(get(b),template[b])
        const t=a===b?0:(index-a)/(b-a)
        local=local.map((n,i)=>n+left[i]+(right[i]-left[i])*t)
      }
    }
    patch.push({ref:{part:rig.part,index},...project(rig,R,local)})
  }
  return patch
}

/** Evaluate all hand points together. Unmodified gestures skip kinematics.
 * @param {HandRig} rig @param {Angles} angles @param {import('../core/index.js').Bounds} bounds
 * @param {import('../gesture/index.js').Gesture} [gesture]
 * @returns {import('../core/index.js').Preview}
 */
export function projectHand(rig,angles,bounds,gesture={},allowOutside=false) {
  if (!rig || !validAngles(angles)) return {ok:false,code:'INVALID_ANGLES',refs:[]}
  for(const key of ['yaw','pitch']) {
    const [min,max]=rig.limits[key]
    if(angles[key]<min || angles[key]>max) return {ok:false,code:'ANGLE_LIMIT',refs:[]}
  }
  const R=orient(rig,angles), rest=!rig.inherited&&!angles.yaw&&!angles.pitch&&!angles.roll
  if (!gesture || typeof gesture!=='object' || Array.isArray(gesture))
    return {ok:false,code:'INVALID_GESTURE',refs:[]}
  const active=Object.keys(gesture).some(key=>!Object.hasOwn(resetGesture,key)||gesture[key]!==resetGesture[key])
  const result=active?solveGesture(rig,gesture):null
  if(result?.code) return {ok:false,code:result.code,refs:[]}
  const patch=rig.points.map(point=>{
    const {ref}=point
    const local=result?.local[ref.index]??point.local
    const xy=rest && local===point.local ? transform(rig.parent,point) : project(rig,R,local)
    return {ref:{...ref},...xy}
  })
  return validatePatch(patch,bounds,allowOutside)??{ok:true,angles:{...angles},warnings:result?.warnings??[],patch}
}
