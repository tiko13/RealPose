import {rotation,oriented,mulVec,transform,validatePatch} from '../core/index.js'
import {deformFace,validExpression} from '../expression/index.js'
import {headTemplate} from './template.js'
import {contourOffset,crossingRefs,orderConflict} from './contour.js'

export {fitHead} from './fit.js'
export {headTemplate}
/** @typedef {import('./fit.js').HeadRig} HeadRig
 * @typedef {import('./fit.js').HeadFit} HeadFit
 * @typedef {import('../core/index.js').Angles} Angles
 */

function total(baseline,angles) {
  return {yaw:baseline.yaw+angles.yaw,pitch:baseline.pitch+angles.pitch,roll:baseline.roll+angles.roll}
}

function project(rig,point,r,correction=0,inherited=null) {
  const [x,y]=mulVec(r,point)
  const dx=correction*(inherited?.[0]??1),dy=correction*(inherited?.[3]??0)
  return transform(rig.parent,{x:rig.pivot.x+rig.scale*(x+dx),y:rig.pivot.y-rig.scale*(y+dy)})
}

/** Return a preview in canvas space. The caller decides which missing slots to fill.
 * @param {HeadRig} rig @param {Angles} [angles]
 * @returns {import('../core/index.js').Patch[]} */
export function createFace(rig,angles={yaw:0,pitch:0,roll:0}) {
  const r=oriented(rig,total(rig.baseline,angles))
  return headTemplate.face.slice(0,68).map(([x,y,z],index)=>({
    ref:{part:'face',index},...project(rig,[rig.mirror?-x:x,y,z],r)
  }))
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
  const localView=rig.inherited?rotation(view):r
  const patch=[],before=[],after=[],anchors=[],bodyOrder=[],faceOrder=[]
  const changed=deformed || angles.yaw || angles.pitch
  const initialX=rotation({...rig.baseline,roll:0})
  const finalX=rotation({...view,roll:0})
  for (const point of rig.points) {
    const {index,part}=point.ref
    const face=part==='face'
    const local=face&&deformed?deformed[index]:point.local
    let pos,offset=0
    if (point.alias!=null && anchors[point.alias]) pos=anchors[point.alias]
    else if (zero && local.every((v,k)=>v===point.local[k])) pos=transform(rig.parent,point)
    else {
      const x=point.local[0]
      offset=options.contour&&face&&index<=16 ?
        contourOffset(x,index,view.yaw)-contourOffset(x,index,rig.baseline.yaw):0
      pos=project(rig,local,r,offset,rig.inherited)
    }
    if (face) {before[index]=point; after[index]=rig.inherited?project(rig,local,localView,offset):pos}
    else anchors[index]=pos
    if (changed) {
      const order=face?faceOrder:bodyOrder
      order[index]=[mulVec(initialX,point.local)[0],mulVec(finalX,local)[0]]
    }
    patch.push({ref:{...point.ref},x:pos.x,y:pos.y})
  }
  const failure=validatePatch(patch,bounds,options.allowOutside)
  if (failure) return failure
  const warnings=[]
  if (Math.abs(view.yaw)>30+1e-9 || Math.abs(view.pitch)>20+1e-9) warnings.push('Outside tested range')
  if (changed) {
    const reversed=orderConflict(bodyOrder,faceOrder,rig.mirror)
    if (reversed.length) return {ok:false,code:'FEATURE_REVERSAL',refs:reversed}
    // Test local edits before the inherited turn. A profile can overlap in projection.
    const refs=crossingRefs(before,after,rig.scale,Math.hypot(rig.parent[0],rig.parent[1]))
    if (refs.length) return {ok:false,code:'FEATURE_CROSSING',refs}
  }
  return {ok:true,angles:{...angles},warnings,patch}
}
