import {fitHead,projectHead,reconstructHead} from '../head/index.js'
import {fitHand,projectHand} from '../hand/index.js'
import {fitBody,projectBody} from '../body/index.js'
import {expressionControls} from '../expression/index.js'
import {resetGesture} from '../gesture/index.js'
import {compose,transform,validatePatch} from '../core/index.js'
import {owner,parts,rigParts,validRef,wristIndices,capacities} from '../topology/index.js'
import {applyPatch,withPerson,blank,diagnostic} from '../adapters/index.js'

/** @typedef {import('../adapters/index.js').Document} Document
 * @typedef {import('../core/index.js').Angles} Angles
 * @typedef {import('../hand/index.js').HandOptions} Calibration
 * @typedef {import('../core/index.js').Patch} Patch
 * @typedef {import('../body/index.js').Segments} Segments
 * @typedef {{angles?:Partial<Angles>,segments?:Segments,allowOutside?:boolean,expression?:import('../expression/index.js').Expression,
 * gesture?:import('../gesture/index.js').Gesture,contour?:boolean,
 * move?:Patch & {allowOutside?:boolean},translate?:{dx:number,dy:number,layer:string,allowOutside?:boolean},
 * size?:{percent:number},
 * reach?:Patch & {flip?:boolean,allowOutside?:boolean},
 * rotate?:{ref:import('../core/index.js').Ref,degrees:number,allowOutside?:boolean}}} Changes
 * @typedef {(import('../head/fit.js').HeadFit|import('../hand/index.js').HandFit|import('../body/index.js').BodyFit)&{
 * segments?:Segments,bindings?:Record<string,any>,
 * angles:Angles,expression:import('../expression/index.js').Expression,
 * gesture:import('../gesture/index.js').Gesture,contour:boolean,options:Calibration,rest:any}} State
 * @typedef {{doc:Document,models:Record<string,Record<string,State>>}} Frame
 * @typedef {{ok:boolean,code?:string,refs?:import('../core/index.js').Ref[],id?:string,warnings?:string[],patch?:Patch[]}} Result
 */
export const success=Object.freeze({ok:true})
export function fail(code,refs=[]) {return {ok:false,code,refs}}
export function freeze(value) {
  if(value && typeof value==='object' && !Object.isFrozen(value)){
    Object.freeze(value)
    for(const k of Object.keys(value)) freeze(value[k])
  }
  return value
}
export function lookup(doc,id) {
  const person=doc.people.find(p=>p.id===id)
  if(!person) throw diagnostic('UNKNOWN_PERSON')
  return person
}
export function same(a,b) {return a===b||JSON.stringify(a)===JSON.stringify(b)}
export function similarity(m) {
  if(!Array.isArray(m)||m.length!==6||!Array.from(m).every(Number.isFinite)) return false
  const [a,b,c,d]=m,scale=Math.hypot(a,b)
  return scale>1e-8 && scale<1e8 && Math.abs(a*c+b*d)<1e-10*scale**2 &&
    Math.abs(scale-Math.hypot(c,d))<1e-10*scale
}
export function translate(x,y) {return [1,0,0,1,x,y]}
/** Rotate and optionally scale about a fixed canvas point. */
export function around({x,y},degrees,scale=1) {
  const a=scale*Math.cos(degrees*Math.PI/180),b=scale*Math.sin(degrees*Math.PI/180)
  return [a,b,-b,a,x-x*a+y*b,y-x*b-y*a]
}

const neutral=Object.fromEntries(expressionControls(null).map(c=>[c.key,0]))
/** Store only points used to reconstruct this fit, including calibration-time visibility. */
export function capture(parts,part) {
  const out=[]
  for(const key of part==='body'?['body']:part==='head'?['body','face']:['body',part]){
    parts[key].forEach((p,index)=>{
      if(p.present && (owner({part:key,index})===part || (key==='body' && index===wristIndices[part])))
        out.push([key,index,p.x,p.y,p.confidence,p.visible])
    })
  }
  return out
}
/** @returns {State} */
export function model(doc,id,part,options={}) {
  const fit=part==='body'?fitBody(doc,id):part==='head'?fitHead(doc,id,options):fitHand(doc,id,part,options)
  const angles={yaw:0,pitch:0,roll:0}
  const body=fit.rig&&'segments' in fit.rig?
    {segments:Object.fromEntries(fit.rig.segments.map(k=>[k,{...angles}])),bindings:{}}:{}
  return {...fit,...body,angles,expression:{...neutral},gesture:{...resetGesture},
    contour:false,options:structuredClone(options),rest:capture(lookup(doc,id).parts,part)}
}
export function modelsFor(doc,id,options={},headOptions=options) {
  return Object.fromEntries(rigParts.map(part=>[part,model(doc,id,part,part==='head'?headOptions:options)]))
}

// Inference is opt-in at the detector boundary. Saved rigs, hand-placed
// points, and ordinary add/erase operations never trigger completion.
export function importPerson(doc,id,options={},infer=false,savedHead=null) {
  const detected=infer?reconstructHead(doc,id,options.mirror):null
  if(detected?.patch.length) doc=insertPoints(doc,id,detected.patch,false,true,.5)
  const models=modelsFor(doc,id,options,detected?.options??savedHead??options)
  if(detected&&models.head.rig) {
    const result=evaluate(models.head,doc,true)
    if(result.ok) doc=applyPatch(doc,id,result.patch,true)
  }
  return {doc,models}
}

/** @returns {Frame} */
export function initial(doc,options={},infer=false,heads=[]) {
  const entries=doc.people.map(({id},i)=>{
    const person=importPerson(doc,id,options,infer,heads[i]?.inferred?heads[i]:null)
    doc=person.doc
    return [id,person.models]
  })
  return freeze({doc,models:Object.fromEntries(entries)})
}
export function setState(frame,id,part,value) {
  const models={...frame.models[id],[part]:value}
  if(models.body?.bindings?.[part]&&frame.models[id][part].rest!==value.rest) {
    const bindings={...models.body.bindings}
    delete bindings[part]
    models.body={...models.body,bindings}
  }
  return {...frame,models:{...frame.models,[id]:models}}
}
export function evaluate(state,doc,allowOutside=false) {
  const {rig,angles,gesture,contour,expression}=state
  if(rig.part==='body') return projectBody(rig,angles,doc,state.segments,allowOutside)
  return rig.part==='head'?projectHead(rig,angles,doc,expression,{contour,allowOutside}):projectHand(rig,angles,doc,gesture,allowOutside)
}
export function parameters(state,changes) {
  const {angles,expression,gesture,contour}=changes
  const head=state.rig?.part==='head'
  const body=state.rig?.part==='body'
  if(Object.keys(changes).some(k=>!['angles',...(body?['segments','allowOutside']:head?['expression','contour']:['gesture'])].includes(k)) ||
     (changes.allowOutside!==undefined&&typeof changes.allowOutside!=='boolean')||
     (contour!==undefined&&typeof contour!=='boolean')) throw diagnostic('INVALID_CONTROL')
  for(const key of ['angles','expression','gesture']) {
    const values=changes[key]
    if(values!==undefined && (!values||typeof values!=='object'||Array.isArray(values)||
      Object.keys(values).some(k=>!Object.hasOwn(state[key],k)))) throw diagnostic('INVALID_CONTROL')
  }
  const next={...state,angles:{...state.angles,...angles},expression:{...state.expression,...expression},
    gesture:{...state.gesture,...structuredClone(gesture)},contour:contour??state.contour}
  if(changes.segments!==undefined) {
    const groups=changes.segments
    if(!groups||typeof groups!=='object'||Array.isArray(groups)) throw diagnostic('INVALID_CONTROL')
    next.segments={...state.segments}
    for(const [key,value] of Object.entries(groups)) {
      if(!Object.hasOwn(state.segments,key)||!value||typeof value!=='object'||Array.isArray(value)||
         Object.keys(value).some(k=>!Object.hasOwn(state.angles,k))) throw diagnostic('INVALID_CONTROL')
      next.segments[key]={...state.segments[key],...value}
    }
  }
  if(Object.keys(changes).every(k=>same(state[k],next[k]))) return state
  return next
}

export function allPoints(person,part='person') {
  const patch=[]
  for(const key of parts) person.parts[key].forEach((p,index)=>{
    const ref={part:key,index}
    if(p.present && (part==='person'||owner(ref)===part)) patch.push({ref,x:p.x,y:p.y})
  })
  return patch
}

// Express size relative to the frame, independent of calibration or view zoom.
export function personSize(doc,person) {
  const points=allPoints(person)
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const left=Math.min(...xs),top=Math.min(...ys)
  const width=Math.max(...xs)-left,height=Math.max(...ys)-top
  const percent=100*Math.max(0,width/doc.width,height/doc.height)
  return {percent,left,top,width,height}
}

export function sizePerson(frame,id,percent,allowOutside=false) {
  if(!Number.isFinite(percent)||percent<=0||typeof allowOutside!=='boolean') throw diagnostic('INVALID_CONTROL')
  const {doc}=frame,b=personSize(doc,lookup(doc,id))
  if(!b.percent) throw diagnostic('UNAVAILABLE')
  if(percent===b.percent) return frame
  if(!allowOutside&&percent>100) throw diagnostic('OUT_OF_BOUNDS')
  const k=percent/b.percent
  // Scale about the figure's center. Move only as far as needed to keep it inside.
  function offset(start,length,limit) {
    const next=start+(1-k)*length/2
    return (allowOutside?next:Math.max(0,Math.min(limit-length*k,next)))-k*start
  }
  return carry(frame,id,[k,0,0,k,offset(b.left,b.width,doc.width),offset(b.top,b.height,doc.height)],'person',allowOutside)
}

/** Transform the parent exactly once. Re-evaluate the rig from rest instead of
 * accumulating roundoff across repeated mirror or crop operations. */
export function carry(frame,id,m,part='person',allowOutside=false,fixed=null) {
  if(part==='body') part='person'
  if(!similarity(m)) throw diagnostic('INVALID_TRANSFORM')
  if(part!=='person'&&!rigParts.includes(part)) throw diagnostic('UNKNOWN_PART')
  const person=lookup(frame.doc,id)
  if(same(m,[1,0,0,1,0,0])) return frame
  let next=frame
  if(frame.models[id].body.bindings?.[part]) {
    const body=frame.models[id].body,bindings={...body.bindings}
    delete bindings[part]
    next=setState(next,id,'body',{...body,bindings})
  }
  const patch=[]
  const moved=new Set()
  for (const key of rigParts) {
    if(part!=='person'&&key!==part) continue
    const state=frame.models[id][key]
    if(!state.rig) continue
    const parent=compose(m,state.rig.parent)
    if(!similarity(parent)) throw diagnostic('INVALID_TRANSFORM')
    const value={...state,rig:{...state.rig,parent}}
    const result=evaluate(value,frame.doc,allowOutside)
    if(!result.ok) throw result
    next=setState(next,id,key,value)
    moved.add(key)
    patch.push(...result.patch)
  }
  for(const point of allPoints(person,part)) if(!moved.has(owner(point.ref)))
    patch.push({ref:point.ref,...transform(m,point)})
  // Keep the pivot and any coincident aliases bit-exact after projection.
  if(fixed) for(const p of patch) {
    const original=person.parts[p.ref.part][p.ref.index]
    if(original.x===fixed.x&&original.y===fixed.y) {
      p.x=fixed.x
      p.y=fixed.y
    }
  }
  const doc=applyPatch(frame.doc,id,patch,allowOutside)
  return doc===next.doc?next:{...next,doc}
}

export function insertPoints(doc,id,patch,erase=false,allowOutside=false,confidence=1) {
  const person=lookup(doc,id),next={...person.parts}
  const bad=erase?null:validatePatch(patch,doc,allowOutside)
  if (bad) throw bad
  for(const {ref,x,y,occluded} of patch) {
    if(!validRef(ref)) throw diagnostic('INVALID_REFERENCE')
    const {part,index}=ref
    if(next[part]===person.parts[part]) next[part]=next[part].slice()
    const points=next[part], old=points[index]
    const size=part==='face'&&index<68?68:capacities[part]
    while(points.length<size) points.push(blank())
    points[index]=erase?blank():{x,y,present:true,confidence:old?.confidence||confidence,visible:old?.visible??true,...(occluded?{occluded:true}:{})}
  }
  return withPerson(doc,id,{...person,parts:next})
}

/** Two-bone inverse kinematics. Both moves are evaluated from the same
 * preview baseline. Moving the wrist also carries the calibrated hand. */
export function reachPoint(frame,id,{ref,x,y,flip=false,allowOutside=false}) {
  const end=ref?.index
  if(ref?.part!=='body'||![4,7,10,13].includes(end)||![x,y].every(Number.isFinite))
    throw diagnostic('INVALID_REFERENCE')
  const [a,b,c]=lookup(frame.doc,id).parts.body.slice(end-2,end+1)
  if(![a,b,c].every(p=>p?.present&&p.visible)) throw diagnostic('MISSING_LIMB')
  const l=Math.hypot(b.x-a.x,b.y-a.y),r=Math.hypot(c.x-b.x,c.y-b.y)
  if(Math.min(l,r)<1e-6) throw diagnostic('MISSING_LIMB')
  if(!flip&&x===c.x&&y===c.y) return frame
  const distance=Math.hypot(x-a.x,y-a.y)
  const angle=distance>1e-6?Math.atan2(y-a.y,x-a.x):Math.atan2(c.y-a.y,c.x-a.x)
  const ux=Math.cos(angle),uy=Math.sin(angle)
  const d=Math.min(l+r,Math.max(Math.abs(l-r),distance,1e-6))
  const along=(l*l-r*r+d*d)/(2*d)
  const cross=(c.x-a.x)*(b.y-a.y)-(c.y-a.y)*(b.x-a.x)
  const bend=Math.abs(cross)>1e-6?Math.sign(cross):(end===4||end===10?1:-1)
  const across=Math.sqrt(Math.max(0,l*l-along*along))*bend*(flip?-1:1)
  const next=movePoint(frame,id,{ref:{part:'body',index:end-1},allowOutside,
    x:a.x+along*ux-across*uy,y:a.y+along*uy+across*ux})
  return movePoint(next,id,{ref,allowOutside,x:a.x+d*ux,y:a.y+d*uy})
}

export function movePoint(frame,id,{ref,x,y,allowOutside=false}) {
  if(!validRef(ref)) throw diagnostic('INVALID_REFERENCE')
  const point=lookup(frame.doc,id).parts[ref.part][ref.index]
  if(!point?.present) throw diagnostic('MISSING_POINT')
  if(point.x===x && point.y===y) return frame
  const doc=applyPatch(frame.doc,id,[{ref,x,y}],allowOutside)
  const part=ref.part==='body'&&Object.keys(wristIndices).find(k=>wristIndices[k]===ref.index)
  const next={...frame,doc}
  return part?carry(next,id,translate(x-point.x,y-point.y),part,allowOutside):next
}
