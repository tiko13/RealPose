import {Session} from './session.js'
import {restoreBindings,validOrientation} from './body.js'
import {readPose,writePose,checkData,diagnostic,safeId,blank} from '../adapters/index.js'
import {parts,rigParts,validRef,owner} from '../topology/index.js'
import {model,evaluate,parameters,similarity,allPoints} from './model.js'

/** @typedef {import('../adapters/index.js').Pose} Pose
 * @typedef {import('./model.js').Frame} Frame
 * @typedef {{schemaVersion:number,topologyId:string,layout?:any,coordinateConvention:string,
 * canvas:{width:number,height:number},personOrder:string[],currentPose:Pose,
 * originalPose:Pose,original:any,editsByPerson:Record<string,any>,signature:string}} Project
 */
const plain=v=>JSON.parse(JSON.stringify(v))
// A corruption/invalidation check. Never a replacement for structural validation.
function signature(value) {
  let hash=2166136261
  const s=JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
  for(let i=0;i<s.length;i++) hash=Math.imul(hash^s.charCodeAt(i),16777619)
  return (hash>>>0).toString(16).padStart(8,'0')
}
function meta(doc) {
  return {
    topologyId:doc.layout.id,
    ...(!['openpose18','dwpose68plus2'].includes(doc.layout.id)?{layout:doc.layout}:{}),
    coordinateConvention:doc.coordinates,canvas:{width:doc.width,height:doc.height},
    personOrder:doc.people.map(p=>p.id)
  }
}
function hidden(person,automatic=false) {
  const refs=[]
  for(const part of parts) person.parts[part].forEach((p,index)=>{if(automatic?p.occluded:!p.visible) refs.push({part,index})})
  return refs
}
/** Save a single committed revision. Neither history nor a live draft leaks across the boundary.
 * @param {Session} session @returns {Project} */
export function saveProject(session) {
  if(session.active) throw diagnostic('ACTIVE_TRANSACTION')
  const {doc,models}=session.snapshot(), start=session.original()
  const currentPose=writePose(doc), originalPose=writePose(start.doc)
  const metadata=meta(doc)
  const flattened=decode(currentPose,metadata)
  const editsByPerson=Object.fromEntries(doc.people.map((person,i)=>{
    const record={hidden:hidden(person),occluded:hidden(person,true),sourceId:signature([currentPose.people[i].id,currentPose.people[i].person_id])}
    for(const part of rigParts) {
      const state=models[person.id][part]
      if(!state.rig) continue
      record[part]={...state,currentPointSignature:signature(allPoints(flattened.people[i],part))}
    }
    return [person.id,record]
  }))
  const original={...meta(start.doc),hidden:start.doc.people.map(p=>hidden(p)),occluded:start.doc.people.map(p=>hidden(p,true)),
    options:start.doc.people.map(p=>start.models[p.id].head.options),
    signature:signature(originalPose)}
  const data=plain({schemaVersion:1,...metadata,currentPose,originalPose,original,editsByPerson,
    signature:signature([metadata,original])})
  checkData(data,32_000_000)
  return data
}

function decode(pose,info,useIds=true) {
  return readPose(pose,{topology:info.layout??info.topologyId,coordinates:info.coordinateConvention,
    width:info.canvas?.width,height:info.canvas?.height,ids:useIds?info.personOrder:undefined})
}
function showHidden(person,refs,occluded=[]) {
  if(!Array.isArray(refs)||!refs.every(r=>validRef(r)&&person.parts[r.part][r.index]?.present))
    throw diagnostic('INVALID_VISIBILITY')
  for(const ref of refs) person.parts[ref.part][ref.index].visible=false
  if(!Array.isArray(occluded)||occluded.length>75) throw diagnostic('INVALID_VISIBILITY')
  for(const ref of occluded) {
    if(!validRef(ref)||owner(ref)!=='head'||!person.parts[ref.part][ref.index]?.present)
      throw diagnostic('INVALID_VISIBILITY')
    person.parts[ref.part][ref.index].occluded=true
  }
}
function equivalent(left,right) {
  if(typeof left==='number') return Number.isFinite(right)&&Math.abs(left-right)<=1e-8
  if(left===right) return true
  if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right)) return false
  return Object.keys(left).length===Object.keys(right).length&&Object.keys(left).every(k=>
    Object.hasOwn(right,k)&&equivalent(left[k],right[k]))
}
// Rebuild from the recorded observations. Do not execute an untrusted saved rig.
function restorePart(doc,person,part,saved) {
  const {rig,options,rest,angles,gesture,expression,contour}=saved
  if(saved.currentPointSignature!==signature(allPoints(person,part))||
    rig?.version!==1||rig.templateVersion!==1||rig.part!==part||!similarity(rig.parent)||
    !Array.isArray(rest)||rest.length>75||!options||typeof options!=='object') throw diagnostic('INVALID_RIG')
  const restored={body:[],face:[],leftHand:[],rightHand:[]}
  for(const [key,index,x,y,confidence,visible] of rest) {
    if(!validRef({part:key,index})||![x,y,confidence].every(Number.isFinite)||confidence<=0||
      confidence>1||typeof visible!=='boolean') throw diagnostic('INVALID_REST')
    const arr=restored[key]
    while(arr.length<=index) arr.push(blank())
    arr[index]={x,y,confidence,visible,present:true}
    if(owner({part:key,index})===part&&person.parts[key][index]?.confidence!==confidence) throw diagnostic('STALE_POINT')
  }
  const fitted=model({...doc,people:[{...person,parts:restored}]},person.id,part,options)
  if(rig.inherited!==undefined) {
    if(part==='body'||!validOrientation(rig.inherited)) throw diagnostic('INVALID_ORIENTATION')
    Object.assign(fitted.rig,{inherited:[...rig.inherited]})
  }
  // Match the exact prior head ranges as well as today's. Recompute the
  // limits from observations and never apply values from the saved file.
  const expected={...fitted.rig,parent:rig.parent}
  if(part==='head'&&fitted.rig&&'baseline' in fitted.rig) {
    const limited=fitted.quality==='limited'
    const oldRange=(axis,limit)=>{
      if(!fitted.axes.includes(axis)) return [0,0]
      const value=fitted.rig.baseline[axis],step=limited?15:Infinity
      return [Math.max(-step,Math.min(0,-limit-value)),Math.min(step,Math.max(0,limit-value))]
    }
    const previous={yaw:oldRange('yaw',30),pitch:oldRange('pitch',20),roll:[-360,360]}
    const locked={yaw:[0,0],pitch:[0,0],roll:[-360,360]}
    if(equivalent(previous,rig.limits)||
      (limited&&!options.confirmed&&equivalent(locked,rig.limits))) expected.limits=rig.limits
  }
  if(!fitted.rig||!equivalent(expected,rig)||!equivalent(fitted.rest,rest))
    throw diagnostic('STALE_RIG')
  fitted.rig.parent=[...rig.parent]
  const state=parameters(fitted,part==='body'?{angles,segments:saved.segments}:
    part==='head'?{angles,expression,contour}:{angles,gesture})
  // Saved rotations may cross the canvas. Still verify every projected coordinate.
  const result=evaluate(state,doc,true)
  if(!result.ok||result.patch.length!==allPoints(person,part).length) throw diagnostic('STALE_PROJECTION')
  for(const {ref,x,y} of result.patch) {
    const point=person.parts[ref.part][ref.index]
    if(!point?.present||Math.hypot(point.x-x,point.y-y)>1e-6) throw diagnostic('STALE_PROJECTION')
  }
  return state
}

/** Unknown editing versions, stale geometry or corrupt metadata never replace saved coordinates.
 * @param {any} project @param {import('./session.js').SessionOptions} [options]
 * @returns {{session:Session,warnings:string[]}} */
export function loadProject(project,options={}) {
  if(!project?.currentPose) throw diagnostic('MISSING_POSE')
  const warnings=[]
  let doc
  try {doc=decode(project.currentPose,project,false)}
  catch(e) {
    // When the canvas block is invalid, an independently dimensioned pose can still open.
    doc=decode(project.currentPose,{...project,canvas:undefined},false)
    warnings.push('Invalid project canvas. Opened the saved pose.')
  }
  const fallback=()=>{
    // On invalidation, the independently declared dimensions in the flat export
    // take priority over a corrupted project canvas, including for normalized data.
    const raw=project.currentPose
    if(raw.canvas_width!==undefined && raw.canvas_height!==undefined &&
      (doc.width!==raw.canvas_width || doc.height!==raw.canvas_height)) {
      try {doc=decode(raw,{...project,canvas:undefined},false)}
      catch { /* The flat file has no usable dimensions. Keep the decoded pose. */ }
    }
    return {session:new Session(doc,options),warnings}
  }
  try {
    checkData(project,32_000_000)
    if(warnings.length||project.schemaVersion!==1||!Array.isArray(project.personOrder)||
       !project.personOrder.every(safeId)||!project.editsByPerson) throw diagnostic('INVALID_METADATA')
    const candidate=decode(project.currentPose,project)
    if(signature([meta(candidate),project.original])!==project.signature ||
      signature(project.originalPose)!==project.original.signature) throw diagnostic('STALE_METADATA')
    const start=decode(project.originalPose,project.original)
    start.people.forEach((p,i)=>showHidden(p,project.original.hidden[i],project.original.occluded?.[i]))
    const first=project.original.options[0]
    const session=new Session(start,{...options,inferFaces:false,frontal:first?.frontal,
      mirror:first?.inferred?undefined:first?.mirror},project.original.options)
    for(const p of candidate.people) {
      const record=project.editsByPerson[p.id]
      if(!record||record.sourceId!==signature([p.source.id,p.source.person_id])) throw diagnostic('IDENTITY_MISMATCH')
      showHidden(p,record.hidden,record.occluded)
    }
    /** @type {Frame['models']} */
    const models={}
    for(const p of candidate.people) {
      models[p.id]={}
      for(const part of rigParts) {
        const saved=project.editsByPerson[p.id][part]
        if(saved) {
          try {
            const state=restorePart(candidate,p,part,saved)
            if(part==='body') restoreBindings(state,models[p.id],candidate,p,saved.bindings,equivalent)
            models[p.id][part]=state
            continue
          } catch {
            warnings.push(p.id+' · '+part+' changed or incompatible. Kept the saved points and refitted.')
          }
        }
        models[p.id][part]=model(candidate,p.id,part)
      }
    }
    session.restore({doc:candidate,models})
    return {session,warnings}
  } catch {
    warnings.push('Unsupported or invalid project metadata. Opened the saved 2D pose.')
    return fallback()
  }
}
