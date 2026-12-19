import {rotation,oriented,mulVec,transform,validatePatch} from '../core/index.js'
import {deformFace,validExpression} from '../expression/index.js'
import {headTemplate} from './template.js'
import {contourOffset,resolveOverlaps} from './contour.js'

import {fitHead,detectionFrame} from './fit.js'
export {fitHead}
export {headTemplate}
/** @typedef {import('./fit.js').HeadRig} HeadRig
 * @typedef {import('./fit.js').HeadFit} HeadFit
 * @typedef {import('../core/index.js').Angles} Angles
 */

function total(baseline,angles) {
  return {yaw:baseline.yaw+angles.yaw,pitch:baseline.pitch+angles.pitch,roll:baseline.roll+angles.roll}
}

// After dragging a landmark, keep the known camera frame. Fitting the
// flattened points again can confuse a profile with a frontal view.
export function currentHeadFrame(rig,angles) {
  const view=total(rig.baseline,angles)
  if(rig.inherited) {
    const r=oriented(rig,view),degrees=180/Math.PI
    // Select the Euler branch with pitch in [-90,90], including rear views.
    const sign=r[8]<0?-1:1,cos=Math.hypot(r[7],r[8])
    view.yaw=Math.atan2(-r[6],sign*cos)*degrees
    view.pitch=cos<1e-8?0:Math.atan2(sign*r[7],sign*r[8])*degrees
    view.roll=(cos<1e-8?Math.atan2(r[1],r[4]):Math.atan2(-sign*r[3],sign*r[0]))*degrees
  }
  const [a,b,c,d]=rig.parent,sign=a*d-b*c<0?-1:1
  const baseline={
    yaw:sign*Math.max(-180,Math.min(180,view.yaw)),
    pitch:Math.max(-90,Math.min(90,view.pitch)),
    roll:sign*view.roll+Math.atan2(sign*b,sign*a)*180/Math.PI
  }
  return {baseline,mirror:rig.mirror!==(sign<0),pivot:transform(rig.parent,rig.pivot),
    scale:rig.scale*Math.hypot(a,b)}
}

function project(rig,point,r,correction=0,inherited=null) {
  const [x,y]=mulVec(r,point)
  const dx=correction*(inherited?.[0]??1),dy=correction*(inherited?.[3]??0)
  return transform(rig.parent,{x:rig.pivot.x+rig.scale*(x+dx),y:rig.pivot.y-rig.scale*(y+dy)})
}

// Mirror only anatomical pairs in the fitted head frame. Clamp residuals
// from a noisy partner to keep an inferred feature close to the template.
const partners=headTemplate.face.map(([x,y,z])=>headTemplate.face.findIndex(
  ([a,b,c])=>a===-x&&b===y&&Math.abs(c-z)<1e-10))
function estimate(rig,ref,measured,rest) {
  const {part,index}=ref
  const [x,y,z]=headTemplate[part][index]
  const target=[rig.mirror?-x:x,y,z]
  const other=part==='face'?partners[index]:index===0?0:(index^1)
  const pair=measured[part][other]
  if(!pair||other===index||behind(rig,pair.ref,rest)) return target
  const residual=pair.local.map((v,k)=>(k===0?-v:v)-target[k])
  const weight=Math.min(.8,.12/(Math.hypot(...residual)||1))
  return target.map((v,k)=>v+weight*residual[k])
}
function measurements(rig) {
  const points={face:[],body:[]}
  for(const p of rig.points) points[p.ref.part][p.ref.index]=p
  return points
}

// Complete a detection once. Keep the measured pixels, even for landmarks
// the detector supplied on the far side. Never fill intentional editor holes.
export function reconstructHead(doc,id,mirror) {
  const {parts}=doc.people.find(p=>p.id===id)
  const frame=detectionFrame(parts,mirror)
  if(!frame) return null
  const {rig}=fitHead(doc,id,frame)
  if(!rig) return null
  const rest=rotation(rig.baseline),measured=measurements(rig),patch=[]
  for(const part of ['body','face']) for(const key of Object.keys(headTemplate[part])) {
    const index=Number(key),ref={part,index}
    if(parts[part][index]?.present) continue
    const partner=part==='face'&&index>=68?parts.body[index-54]:null
    const pos=partner?.present?partner:project(rig,estimate(rig,ref,measured,rest),rest)
    patch.push({ref,x:pos.x,y:pos.y})
  }
  return {patch,options:{...frame,confirmed:true,inferred:patch.map(p=>p.ref)}}
}

/** Return a preview in canvas space. The caller decides which missing slots to fill.
 * @param {HeadRig} rig @param {Angles} [angles]
 * @returns {import('../core/index.js').Patch[]} */
export function createFace(rig,angles={yaw:0,pitch:0,roll:0}) {
  const r=oriented(rig,total(rig.baseline,angles))
  const measured=measurements(rig),rest=rotation(rig.baseline)
  return headTemplate.face.slice(0,68).map(([x,y,z],index)=>{
    const ref={part:'face',index}
    const local=measured.face[index]?[rig.mirror?-x:x,y,z]:estimate(rig,ref,measured,rest)
    return {ref,...project(rig,local,r),occluded:!!(angles.yaw||angles.pitch||rig.inherited)&&behind(rig,ref,r)}
  })
}

// The last row of the combined rotation is the viewing direction in
// head coordinates. Approximate surface normals on an ellipsoidal head,
// keeping eyelids, pupils and their body anchors on the same eye socket.
function behind(rig,ref,r) {
  let {part,index}=ref
  if(part==='face'&&index>=36&&index<=47) index=index<42?68:69
  const [x,y,z]=headTemplate[part][index]
  const horizontal=r[6]*(rig.mirror?-x:x)
  // Both ears can be seen from behind. The projecting nose stays visible
  // at a side view, while a back view has no facial features.
  if(part==='body'&&index>=16) return horizontal<-.32
  if(r[8]<-.38) return true
  if(part==='body'&&index===0||part==='face'&&index===30) return r[8]<-.15
  return horizontal+r[7]*(y+.17)*.55+r[8]*(z+.1)<-1e-8
}

/** Absolute deltas against a fixed fitted rest frame. The rig and all document
 * landmarks are read-only to this operation.
 * @param {HeadRig} rig @param {Angles} angles @param {import('../core/index.js').Bounds} bounds
 * @param {import('../expression/index.js').Expression} [expression]
 * @param {{contour?:boolean,allowOutside?:boolean}} [options] @returns {import('../core/index.js').Preview} */
export function projectHead(rig,angles,bounds,expression={},options={}) {
  if (!rig || !angles || ![angles.yaw,angles.pitch,angles.roll].every(Number.isFinite))
    return {ok:false,code:'INVALID_ANGLES',refs:[]}
  for (const key of ['yaw','pitch']) {
    const [min,max]=rig.limits[key]
    if (angles[key]<min-1e-9 || angles[key]>max+1e-9)
      return {ok:false,code:min===max?'CALIBRATION_REQUIRED':'ANGLE_LIMIT',refs:[]}
  }
  if (!validExpression(expression)) return {ok:false,code:'INVALID_EXPRESSION',refs:[]}
  const deformed=Object.values(expression).some(Boolean)?deformFace(rig,expression):null
  const zero=!rig.inherited&&!angles.yaw&&!angles.pitch&&!angles.roll
  const view=total(rig.baseline,angles)
  const r=oriented(rig,view)
  const patch=[],before=[],after=[],anchors=[],depth=[]
  // A tilt alone preserves the imported visibility. Recompute from the
  // rest rig for every depth edit, including turns inherited from the body.
  const turning=!!(rig.detected||angles.yaw||angles.pitch||rig.inherited)
  // Large turns reveal the least constrained side. Fade the uncertain
  // 2D residual toward the bilateral 3D template, retaining expression deltas.
  const delta=Math.hypot(Math.min(Math.abs(angles.yaw),360-Math.abs(angles.yaw)),angles.pitch)
  const t=Math.max(0,Math.min(1,(delta-45)/60))
  const reveal=Math.min(1,delta/45)
  const blend=t*t*(3-2*t),rest=rotation(rig.baseline)
  const inferred=rig.detected?reveal*reveal*(3-2*reveal):blend
  const measured=inferred?measurements(rig):null
  for (const point of rig.points) {
    const {index,part}=point.ref
    const face=part==='face'
    // Some detectors report a single position for both contours at a lip
    // corner. Keep that corner together before testing for new crossings.
    const outer=face&&(index===60||index===64)?before[index===60?48:54]:null
    const shared=outer&&Math.hypot(point.x-outer.x,point.y-outer.y)<=1e-9*rig.scale
    const source=shared?outer:point
    let local=face&&deformed?deformed[source.ref.index]:source.local
    if(inferred) {
      const hidden=behind(rig,source.ref,rest)
      const [x,y,z]=headTemplate[part][source.ref.index]
      const expected=hidden?estimate(rig,source.ref,measured,rest):[rig.mirror?-x:x,y,z]
      const weight=hidden?inferred:.65*blend
      local=local.map((v,k)=>v+weight*(expected[k]-source.local[k]))
    }
    let pos,offset=0
    if (point.alias!=null && anchors[point.alias]) pos=anchors[point.alias]
    else if (zero && local.every((v,k)=>v===source.local[k])) pos=transform(rig.parent,point)
    else {
      const x=point.local[0]
      offset=options.contour&&face&&index<=16 ?
        contourOffset(x,index,view.yaw)-contourOffset(x,index,rig.baseline.yaw):0
      pos=project(rig,local,r,offset,rig.inherited)
    }
    const projected={ref:{...point.ref},x:pos.x,y:pos.y,occluded:turning&&behind(rig,source.ref,r)}
    if(face) {
      before[index]=point
      after[index]=projected
      depth[index]=mulVec(r,local)[2]
    } else anchors[index]=projected
    patch.push(projected)
  }
  if(turning||deformed) {
    resolveOverlaps(before,after,depth,rig.scale,Math.hypot(rig.parent[0],rig.parent[1]))
    for(const [outer,inner] of [[48,60],[54,64]]) {
      if(after[outer]&&after[inner]&&after[outer].x===after[inner].x&&after[outer].y===after[inner].y)
        after[inner].occluded=after[outer].occluded=after[inner].occluded||after[outer].occluded
    }
  }
  const failure=validatePatch(patch,bounds,options.allowOutside)
  if (failure) return failure
  return {ok:true,angles:{...angles},warnings:[],patch}
}
