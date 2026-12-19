import {applyPatch,checkData,diagnostic} from '../adapters/index.js'
import {transform,validatePatch,rotation,mulVec} from '../core/index.js'
import {headTemplate,createFace} from '../head/index.js'
import {createHand,repairHand} from '../hand/index.js'
import {resetGesture,validGesture} from '../gesture/index.js'
import {validExpression} from '../expression/index.js'
import {headIndices,wristIndices} from '../topology/index.js'
import {allPoints,carry,evaluate,insertPoints,lookup,model,parameters,same,setState} from './model.js'

/** @typedef {import('./model.js').Frame} Frame
 * @typedef {{points:(number[]|null)[]}} Shape
 * @typedef {Shape|{controls:import('../gesture/index.js').Gesture}} HandPreset
 * @typedef {{body?:(number[]|null)[],expression?:Shape|{controls:import('../expression/index.js').Expression},
 * leftHand?:HandPreset,rightHand?:HandPreset}} PosePreset
 */

const xy=p=>p?.present?[p.x,p.y]:null
const point=p=>p&&({x:p[0],y:p[1]})
const distance=(a,b)=>a&&b?Math.hypot(b.x-a.x,b.y-a.y):0
const direction=(a,b)=>distance(a,b)>1e-6?Math.atan2(b.y-a.y,b.x-a.x):0
const middle=(a,b)=>a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:null
const hips=b=>middle(b[8],b[11])
const torso=b=>distance(hips(b),b[1])
const eyes=f=>[middle(f[36],f[39]),middle(f[42],f[45])]
const usableFace=f=>distance(...eyes(f))>1e-6&&f[48]&&f[54]
const usableHand=h=>distance(h[0],h[9])>1e-6&&h.every(Boolean)
const sides=Object.keys(wristIndices)

/** Keep control values for edited features. A detected or manually drawn rest
 * has no slider values to copy, so capture its measured shape instead.
 * @param {import('../adapters/index.js').Person} person
 * @param {Frame['models'][string]} [states] @returns {PosePreset} */
export function presetFromPerson(person,states) {
  const {body,face}=person.parts
  /** @type {PosePreset} */
  const preset={}
  const skeleton=body.map(xy)
  if(torso(skeleton.map(point))>1e-6) preset.body=skeleton
  const expression=states?.head?.expression
  const features=face.slice(0,68).map(xy)
  if(expression&&Object.values(expression).some(Boolean)) preset.expression={controls:expression}
  else if(usableFace(features.map(point))) preset.expression={points:features}
  for(const side of sides) {
    const gesture=states?.[side]?.gesture
    const points=person.parts[side].map(xy)
    if(gesture&&!same(gesture,resetGesture)) preset[side]={controls:gesture}
    else if(usableHand(points.map(point))) preset[side]={points}
  }
  return preset
}

function readShape(values,length) {
  if(!Array.isArray(values)||values.length!==length||values.some(v=>v!==null&&
    (!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)))) throw diagnostic('INVALID_PRESET')
  return values.map(point)
}

export const presetFileLimit=65536

/** Validate file contents without applying them to a particular destination. */
export function readPresetFile(data) {
  const invalid=()=>{throw Error('Invalid preset file.')}
  try {checkData(data,16000)} catch {invalid()}
  if(data?.version!==1||typeof data.name!=='string'||!data.name.trim()||data.name.length>60||
     /[\x00-\x1f]/.test(data.name)||Object.keys(data).length!==3||!data.preset) invalid()
  const {preset}=data
  if(!Object.keys(preset).length) invalid()
  for(const [key,value] of Object.entries(preset)) {
    try {
      if(key==='body') {
        if(!(torso(readShape(value,18))>1e-6)) invalid()
        continue
      }
      const face=key==='expression'
      if((!face&&!sides.includes(key))||!value||Object.keys(value).length!==1) invalid()
      if(value.points) {
        const points=readShape(value.points,face?68:21)
        if(!(face?usableFace(points):usableHand(points))) invalid()
      } else {
        const controls=value.controls
        if(!(face?validExpression(controls):validGesture(controls))) invalid()
        if(controls.target&&Object.keys(controls.target).length!==2) invalid()
      }
    } catch {invalid()}
  }
  return {version:1,name:data.name.trim(),preset}
}

export function presetFilename(name) {
  const slug=name.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'')
  return 'pose-'+(slug||'custom')+'.preset.json'
}
function align(from,to,angle=0,scale=1) {
  const a=scale*Math.cos(angle),b=scale*Math.sin(angle)
  return [a,b,-b,a,to.x-a*from.x+b*from.y,to.y-b*from.x-a*from.y]
}
function replace(frame,id,part,patch,options={}) {
  const doc=insertPoints(frame.doc,id,patch,false,true)
  return setState({...frame,doc},id,part,model(doc,id,part,options))
}
function parts(frame,id) {return lookup(frame.doc,id).parts}
const observed=points=>points.map(p=>p.present?p:null)

// A face-only drawing has no OpenPose nose/eye/ear slots to link to a new
// skeleton. Fit the anchors in its rest frame so the expression stays editable.
function completeHead(frame,id) {
  const head=frame.models[id].head,{rig}=head
  if(!rig||headIndices.some(i=>parts(frame,id).body[i]?.present)) return frame
  const {baseline,scale,pivot,mirror,parent,inherited}=rig
  const matrix=rotation(baseline)
  const patch=headIndices.map(index=>{
    const [x,y,z]=headTemplate.body[index]
    const [dx,dy]=mulVec(matrix,[mirror?-x:x,y,z])
    return {ref:{part:'body',index},x:pivot.x+dx*scale,y:pivot.y-dy*scale}
  })
  const doc=insertPoints(frame.doc,id,patch,false,true)
  const rest=insertPoints(doc,id,head.rest.map(([part,index,x,y])=>({ref:{part,index},x,y})),false,true)
  const fit=model(rest,id,'head',{...head.options,baseline,scale,pivot,mirror})
  if(!fit.rig) throw diagnostic('UNAVAILABLE')
  fit.rig.parent=parent
  if(inherited) Object.assign(fit.rig,{inherited})
  const state=parameters(fit,{angles:head.angles,expression:head.expression,contour:head.contour})
  const result=evaluate(state,doc,true)
  if(!result.ok) throw result
  return setState({...frame,doc:applyPatch(doc,id,result.patch,true)},id,'head',state)
}

// Rebase only the skeleton. Each existing head and hand keeps its own rig,
// rotation controls and expression/gesture, and follows its parent joint.
function setBody(frame,id,values) {
  const src=readShape(values,18),size=torso(src)
  if(!(size>1e-6)) throw diagnostic('MISSING_TORSO')
  const old=observed(parts(frame,id).body),{width,height}=frame.doc
  const scale=(torso(old)||Math.min(height*.26,width*.62))/size
  const matrix=align(hips(src),hips(old)??{x:width/2,y:height*.5},0,scale)
  const target=src.map(p=>p&&transform(matrix,p))
  // For a cropped reference, carry missing distal joints with the last
  // observed ancestor instead of detaching or erasing an existing limb.
  for(const start of [2,5,8,11]) for(let i=start;i<start+3;i++) {
    if(target[i]||!old[i]) continue
    const parent=i===start?1:i-1
    if(old[parent]&&target[parent]) target[i]=transform(align(old[parent],target[parent]),old[i])
  }
  const addHead=!allPoints(lookup(frame.doc,id),'head').length
  const patch=[]
  target.forEach((p,index)=>{
    if(p&&(addHead||!headIndices.includes(index))) patch.push({ref:{part:'body',index},...p})
  })
  let next=replace(frame,id,'body',patch)
  if(addHead) next=setState(next,id,'head',model(next.doc,id,'head',{frontal:true}))
  else if(old[1]) {
    const turn=old[0]&&target[0]?direction(target[1],target[0])-direction(old[1],old[0]):
      hips(old)?direction(hips(target),target[1])-direction(hips(old),old[1]):0
    next=carry(next,id,align(old[1],target[1],turn),'head',true)
  } else {
    // A standalone expression may have been placed before the body.
    const {rig}=frame.models[id].head
    if(rig) {
      const pivot=transform(rig.parent,rig.pivot)
      const size=rig.scale*Math.hypot(rig.parent[0],rig.parent[1])
      const at=middle(target[16],target[17])??target[0]??{x:target[1].x,y:target[1].y-.36*torso(target)}
      next=carry(next,id,align(pivot,at,0,torso(target)*.17/size),'head',true)
    }
  }
  for(const side of sides) {
    const i=wristIndices[side],wrist=old[i]??observed(parts(frame,id)[side])[0]
    if(!wrist||!target[i]) continue
    const turn=target[i-1]?direction(target[i-1],target[i])-(old[i-1]?direction(old[i-1],wrist):-Math.PI/2):0
    const {rig}=frame.models[id][side]
    const resize=!old[i]&&rig?torso(target)*.16/(rig.scale*Math.hypot(rig.parent[0],rig.parent[1])):1
    next=carry(next,id,align(wrist,target[i],turn,resize),side,true)
  }
  return completeHead(next,id)
}

function ensurePart(frame,id,part) {
  const {width,height}=frame.doc,person=parts(frame,id),body=observed(person.body)
  const {rig,angles}=frame.models[id][part]
  const head=part==='head',points=head?person.face:person[part]
  if(rig&&points.length>=(head?68:21)&&points.slice(0,head?68:21).every(p=>p.present)) return frame
  let patch
  if(head) {
    if(rig) patch=createFace(rig,angles)
    else {
      const scale=torso(body)*.17||Math.min(width,height)*.14
      const center=body[0]?{x:body[0].x,y:body[0].y-.29*scale}:
        body[1]?{x:body[1].x,y:body[1].y-2*scale}:{x:width*.5,y:height*.32}
      patch=headTemplate.face.slice(0,68).map(([x,y],index)=>({
        ref:{part:'face',index},x:center.x+scale*x,y:center.y-scale*y
      }))
    }
  } else if(rig) patch=repairHand(rig,false,angles)
  else {
    const i=wristIndices[part]
    const wrist=body[i]??{x:width*(i===7 ? .74 : .26),y:height*.75}
    const turn=body[i-1]?direction(body[i-1],wrist)+Math.PI/2:0
    const m=align(wrist,wrist,turn)
    patch=createHand(part,wrist,torso(body)*.16||Math.min(width,height)*.14)
      .map(p=>({ref:p.ref,...transform(m,p)}))
  }
  return replace(frame,id,part,patch.filter(p=>!points[p.ref.index]?.present),{frontal:true})
}

// Register facial features to the destination eye line. Keep its silhouette,
// nose, iris aliases and skeleton. Hand registration uses the palm axis.
function transplant(frame,id,part,values) {
  const head=part==='head',layer=head?'face':part
  const src=readShape(values,head?68:21),dest=observed(parts(frame,id)[layer])
  const valid=head?usableFace:usableHand
  if(!valid(src)||!valid(dest)) throw diagnostic('INCOMPLETE_PRESET')
  const axis=p=>head?eyes(p):[p[0],p[9]]
  const [a,b]=axis(src),[c,d]=axis(dest)
  // Use the mouth or the index knuckle to disambiguate a reflected axis.
  const parity=(a,b,p)=>Math.sign((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x))
  const k=head?48:5
  const reflect=parity(a,b,src[k])*parity(c,d,dest[k])<0
  const angle=direction(c,d)-(reflect?-1:1)*direction(a,b)
  const m=align(a,c,angle,distance(c,d)/distance(a,b))
  const patch=[]
  src.forEach((p,index)=>{
    if(!p||(head?(index<17||index>=27&&index<36):index===0)) return
    const pos=transform(m,reflect?{x:p.x,y:2*a.y-p.y}:p)
    patch.push({ref:{part:layer,index},...pos})
  })
  return replace(frame,id,part,patch,{frontal:true})
}

function fitCanvas(frame,id) {
  const {width,height}=frame.doc,points=allPoints(lookup(frame.doc,id))
  if(!validatePatch(points,frame.doc)) return frame
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys)
  const scale=Math.min(1,.94*width/(r-l),.94*height/(b-t))
  const dx=Math.max(.03*width-l*scale,Math.min(0,.97*width-r*scale))
  const dy=Math.max(.03*height-t*scale,Math.min(0,.97*height-b*scale))
  return carry(frame,id,[scale,0,0,scale,dx,dy])
}

/** Build the complete candidate before committing or checking final bounds.
 * @param {Frame} frame @param {string} id @param {PosePreset} preset
 * @returns {{frame:Frame,warnings:string[]}} */
export function composePreset(frame,id,preset) {
  lookup(frame.doc,id)
  checkData(preset,16000)
  if(!preset||!Object.keys(preset).length||Object.keys(preset).some(k=>!['body','expression',...sides].includes(k)||!preset[k]))
    throw diagnostic('INVALID_PRESET')
  let next=preset.body?setBody(frame,id,preset.body):frame
  const warnings=[]
  for(const key of ['expression',...sides]) {
    const entry=preset[key]
    if(!entry) continue
    const part=key==='expression'?'head':key
    next=ensurePart(next,id,part)
    const state=next.models[id][part]
    if(!state.rig) throw diagnostic('UNAVAILABLE')
    if(typeof entry!=='object'||Object.keys(entry).length!==1) throw diagnostic('INVALID_PRESET')
    if(entry.points) next=transplant(next,id,part,entry.points)
    else {
      if(!entry.controls) throw diagnostic('INVALID_PRESET')
      const value=parameters(state,{[part==='head'?'expression':'gesture']:entry.controls})
      if(state===value) continue
      const result=evaluate(value,next.doc,true)
      if(!result.ok) throw result
      warnings.push(...result.warnings)
      const doc=applyPatch(next.doc,id,result.patch,true)
      next=setState({...next,doc},id,part,value)
    }
    if(!preset.body) {
      const bad=validatePatch(allPoints(lookup(next.doc,id),part),next.doc)
      if(bad) throw bad
    }
  }
  if(preset.body) next=fitCanvas(next,id)
  return {frame:next,warnings}
}
