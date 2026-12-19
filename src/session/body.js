import {compose,inverse,transform,mulVec,multiply,transpose} from '../core/index.js'
import {applyPatch,diagnostic} from '../adapters/index.js'
import {evaluate,lookup,allPoints,setState,similarity,same} from './model.js'
import {projectBody} from '../body/index.js'

const unit=[1,0,0,0,1,0,0,0,1]
export function validOrientation(m) {
  if(!Array.isArray(m)||m.length!==9||!m.every(Number.isFinite)) return false
  const [a,b,c,d,e,f,g,h,i]=m
  return a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)>0&&
    multiply(m,transpose(m)).every((n,i)=>Math.abs(n-unit[i])<1e-8)
}

// Capture the child relative to the body once, including any wrist offset.
// Loose points without a usable head/hand fit still follow the same anchor.
function bind(frame,id,part,source,parent) {
  const {rig}=frame.models[id][part],inv=inverse(parent)
  if(!rig) return {...source,points:allPoints(lookup(frame.doc,id),part)
    .map(p=>({ref:p.ref,...transform(inv,p)}))}
  return {...source,parent:compose(inv,rig.parent),inherited:rig.inherited??null}
}

function attach(binding,target,parent,rig) {
  const delta=same(binding.matrix,target.matrix)?unit:multiply(target.matrix,transpose(binding.matrix))
  const move=p=>{
    const [x,y]=mulVec(delta,[p.x-binding.anchor.x,binding.anchor.y-p.y,0])
    return {x:target.anchor.x+x,y:target.anchor.y-y}
  }
  if(!rig) return binding.points.map(p=>({ref:p.ref,...transform(parent,move(p))}))
  const local=binding.parent
  const [a,b,c,d]=local
  const scale=Math.hypot(a,b)
  // Convert the rotation into the child's local axes. The parent similarity
  // can include a reflection or a previously applied in-plane swing.
  const basis=[a/scale,-c/scale,0,-b/scale,d/scale,0,0,0,1]
  const next={...rig,parent:compose(parent,local)}
  delete next.inherited
  if(binding.inherited) next.inherited=binding.inherited
  if(delta!==unit) {
    const relative=multiply(transpose(basis),multiply(delta,basis))
    next.inherited=multiply(relative,binding.inherited??unit)
  }
  if(delta!==unit||!same(binding.anchor,target.anchor)) {
    const p=transform(local,rig.pivot),to=move(p)
    const shifted=[a,b,c,d,local[4]+(to.x-p.x),local[5]+(to.y-p.y)]
    next.parent=compose(parent,shifted)
  }
  if(!similarity(next.parent)) throw diagnostic('INVALID_TRANSFORM')
  return next
}

function skeleton(state,doc) {
  const result=projectBody(state.rig,state.angles,doc,state.segments,true)
  if(!result.ok) throw result
  return result
}

/** Project the skeleton and its dependents as one atomic patch. */
export function poseBody(frame,id,value,allowOutside=false) {
  const body=frame.models[id].body
  const from=skeleton(body,frame.doc),to=skeleton(value,frame.doc)
  const bindings={...body.bindings},parent=value.rig.parent
  let next=frame
  // An unrelated limb may already extend outside a cropped drawing.
  const patch=to.patch.filter(({x,y},i)=>x!==from.patch[i].x||y!==from.patch[i].y)
  for(const part of Object.keys(to.attachments)) {
    const source=from.attachments[part],target=to.attachments[part]
    if(same(source,target)) continue
    const child=frame.models[id][part]
    const binding=bindings[part]??=bind(frame,id,part,source,parent)
    const attached=attach(binding,target,parent,child.rig)
    if(!child.rig) patch.push(...attached)
    else {
      const state={...child,rig:attached}
      const projected=evaluate(state,frame.doc,true)
      if(!projected.ok) throw projected
      patch.push(...projected.patch)
      next=setState(next,id,part,state)
    }
    if(same(binding.anchor,target.anchor)&&same(binding.matrix,target.matrix)) delete bindings[part]
  }
  const doc=applyPatch(frame.doc,id,patch,allowOutside)
  return setState({...next,doc},id,'body',{...value,bindings})
}

/** Validate saved attachment geometry against the independently restored children. */
export function restoreBindings(body,models,doc,person,bindings,equivalent) {
  const {attachments}=skeleton(body,doc)
  if(!bindings||typeof bindings!=='object'||Array.isArray(bindings)) throw diagnostic('INVALID_BINDINGS')
  for(const [part,b] of Object.entries(bindings)) {
    if(!Object.hasOwn(attachments,part)||!validOrientation(b.matrix)||
      ![b.anchor.x,b.anchor.y].every(Number.isFinite)) throw diagnostic('INVALID_BINDINGS')
    const {rig}=models[part]
    if(rig) {
      if(!similarity(b.parent)||(b.inherited!==null&&!validOrientation(b.inherited))||
        !equivalent(attach(b,attachments[part],body.rig.parent,rig),rig)) throw diagnostic('STALE_BINDING')
    } else {
      if(!Array.isArray(b.points)||b.points.length>75||
        !equivalent(attach(b,attachments[part],body.rig.parent,null),allPoints(person,part)))
        throw diagnostic('STALE_BINDING')
    }
  }
  body.bindings=structuredClone(bindings)
}
