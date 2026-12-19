import {owner,validRef,wristIndices} from '../topology/index.js'
import {transform} from '../core/index.js'
import {applyPatch,diagnostic} from '../adapters/index.js'
import {around,carry,lookup} from './model.js'

// Each limb starts at the neck. A finger starts at the hand's wrist.
const limbs=[[1,2,3,4],[1,5,6,7],[1,8,9,10],[1,11,12,13]]
const fingers=Array.from({length:5},(_,i)=>[0,1+i*4,2+i*4,3+i*4,4+i*4])

/** Shared by the ring and the transaction so the visible pivot is the actual hinge.
 * @param {import('../adapters/index.js').Person['parts']} parts
 * @param {import('../core/index.js').Ref} ref
 * @returns {{pivot:import('../core/index.js').Landmark,indices:number[],attached:string|null}|null}
 */
export function rotationPlan(parts,ref) {
  const {part,index}=ref
  const points=parts[part],point=points[index]
  if(!point?.present) return null
  if(owner(ref)==='head'||(part==='body'&&index===1))
    return {pivot:point,indices:[],attached:'head'}
  if(part!=='body'&&index===0) return {pivot:point,indices:[],attached:part}
  const chain=(part==='body'?limbs:fingers).find(path=>path.includes(index))
  const at=chain.indexOf(index)
  const indices=chain.slice(at+1).filter(i=>points[i]?.present)
  const attached=part==='body'?Object.keys(wristIndices).find(key=>wristIndices[key]===chain.at(-1)):null
  if(indices.length || (attached&&parts[attached].some(p=>p.present)))
    return {pivot:point,indices,attached}
  // An endpoint with no distal joints can still swing around its parent.
  const parent=chain.slice(0,at).reverse().find(i=>points[i]?.present)
  return parent===undefined?null:{pivot:points[parent],indices:[index],attached:null}
}

/** @param {import('./model.js').Frame} frame @param {string} id
 * @param {import('./model.js').Changes['rotate']} rotation */
export function rotateJoint(frame,id,{ref,degrees,allowOutside=false}) {
  if(!validRef(ref)) throw diagnostic('INVALID_REFERENCE')
  if(!Number.isFinite(degrees)||typeof allowOutside!=='boolean') throw diagnostic('INVALID_CONTROL')
  const {parts}=lookup(frame.doc,id)
  const plan=rotationPlan(parts,ref)
  if(!plan) throw diagnostic(parts[ref.part][ref.index]?.present?'MISSING_PARENT':'MISSING_POINT')
  const angle=degrees%360
  if(Math.abs(angle)<1e-10||360-Math.abs(angle)<1e-10) return {draft:frame}
  const {pivot,indices,attached}=plan
  const m=around(pivot,angle),part=ref.part
  const patch=indices.map(index=>({ref:{part,index},...transform(m,parts[part][index])}))
  const doc=applyPatch(frame.doc,id,patch,allowOutside)
  let draft=doc===frame.doc?frame:{...frame,doc}
  if(attached) draft=carry(draft,id,m,attached,allowOutside,pivot)
  // Refit the edited chain, keeping a carried hand or head's controls intact.
  return {draft,rebase:doc!==frame.doc?part:null}
}
