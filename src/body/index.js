import {identity,rotation,multiply,mulVec,transform,validatePatch} from '../core/index.js'

/** @typedef {import('../core/index.js').Angles} Angles
 * @typedef {import('../core/index.js').XY} XY
 * @typedef {'torso'|'rightArm'|'rightForearm'|'leftArm'|'leftForearm'|'rightThigh'|'rightShin'|'leftThigh'|'leftShin'} Segment
 * @typedef {Partial<Record<Segment,Partial<Angles>>>} Segments
 * @typedef {{version:1,templateVersion:1,part:'body',quality:'limited',mirror:boolean,
 * pivot:XY,scale:number,parent:number[],baseline:Angles,limits:Record<keyof Angles,number[]>,
 * segments:Segment[],points:Array<import('../core/index.js').Patch & {local:number[]}>}} BodyRig
 * @typedef {{rig:BodyRig|null,axes:(keyof Angles)[],quality:'limited'|'unavailable',warnings:string[]}} BodyFit
 * @typedef {{ok:true,angles:Angles,warnings:string[],patch:import('../core/index.js').Patch[],
 * frames:Partial<Record<Segment,{pivot:XY,matrix:number[]}>>,
 * attachments:Record<string,{anchor:XY,matrix:number[]}>,positions:number[][]}} BodyProjection
 */

const zero={yaw:0,pitch:0,roll:0}
const axes=Object.keys(zero)
// [proximal joint, proximal control, distal control, attached rig]
/** @type {Array<[number,Segment,Segment,string|null]>} */
const limbs=[
  [2,'rightArm','rightForearm','rightHand'],[5,'leftArm','leftForearm','leftHand'],
  [8,'rightThigh','rightShin',null],[11,'leftThigh','leftShin',null]
]
// Shallow frontal depth prior, in torso lengths. All measured x/y are retained.
const depth=[0,.06,0,-.08,.16,0,-.08,.16,0,.10,-.04,0,.10,-.04]
const span=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.y-b.y):0
const midpoint=(a,b)=>a&&b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:null

/** Fit the canonical neck, shoulders, hips and limb chains. No missing slots are filled.
 * @param {import('../core/index.js').PoseDocument} doc @param {string} id
 * @returns {BodyFit} */
export function fitBody(doc,id) {
  const body=doc.people.find(p=>p.id===id)?.parts.body??[]
  const p=body.map((v,i)=>i>=1&&i<=13&&v?.present?v:null)
  const observed=p.filter(Boolean)
  const hips=midpoint(p[8],p[11]),shoulders=midpoint(p[2],p[5])
  const top=p[1]??shoulders
  const center=key=>observed.reduce((sum,v)=>sum+v[key],0)/observed.length
  const pivot=hips??p[8]??p[11]??top??{x:center('x'),y:center('y')}
  const extent=Math.max(0,...observed.map(v=>span(v,pivot)))
  if(observed.length<2||extent<1e-6)
    return {rig:null,quality:'unavailable',axes:[],warnings:['Place at least two separated body joints in Joints mode.']}
  const scale=[span(pivot,top),span(p[2],p[5]),span(p[8],p[11])*1.5,extent].find(v=>v>1e-6)
  const points=[]
  /** @type {Segment[]} */
  const segments=[]
  for(let i=1;i<=13;i++) if(p[i]) {
    const {x,y}=p[i]
    points.push({ref:{part:'body',index:i},x,y,local:[x-pivot.x,pivot.y-y,depth[i]*scale]})
  }
  if((p[8]||p[11])&&p.slice(1,8).some(Boolean)) segments.push('torso')
  for(const [i,upper,lower] of limbs) {
    if(p[i]&&(p[i+1]||p[i+2])) segments.push(upper)
    if(p[i+1]&&p[i+2]) segments.push(lower)
  }
  return {quality:'limited',axes:['yaw','pitch','roll'],warnings:[],
    rig:{version:1,templateVersion:1,part:'body',quality:'limited',mirror:false,
      pivot:{x:pivot.x,y:pivot.y},scale,parent:[...identity],baseline:{...zero},
      limits:{yaw:[-90,90],pitch:[-90,90],roll:[-360,360]},points,segments}}
}

const add=(a,b)=>a.map((v,i)=>v+b[i])
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const valid=a=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).every(k=>axes.includes(k)&&Number.isFinite(a[k]))

/** Forward kinematics in the captured, y-up frame. Each child inherits the
 * parent's full orientation, including depth, before orthographic projection.
 * @param {BodyRig} rig @param {Angles} angles @param {import('../core/index.js').Bounds} bounds
 * @param {Segments} [segments] @param {boolean} [allowOutside]
 * @returns {BodyProjection|import('../core/index.js').Failure} */
export function projectBody(rig,angles,bounds,segments={},allowOutside=false) {
  const fail=code=>({ok:/** @type {false} */(false),code,refs:[]})
  if(!rig||!valid(angles)||!axes.every(k=>Number.isFinite(angles[k]))) return fail('INVALID_ANGLES')
  if(!segments||typeof segments!=='object'||Array.isArray(segments)||
     Object.keys(segments).some(k=>!rig.segments.includes(/** @type {Segment} */(k))||!valid(segments[k]))) return fail('INVALID_CONTROL')
  for(const a of [angles,...Object.values(segments)])
    if(Math.abs(a.yaw??0)>90||Math.abs(a.pitch??0)>90) return fail('ANGLE_LIMIT')
  const rest=[],positions=[],frames={}
  /** @type {BodyProjection['attachments']} */
  const attachments={}
  for(const p of rig.points) rest[p.ref.index]=p.local
  const xy=([x,y])=>({x:rig.pivot.x+x,y:rig.pivot.y-y})
  const root=rotation(angles)
  function branch(key,parent,origin,position) {
    const matrix=multiply(parent,rotation({...zero,...segments[key]}))
    frames[key]={pivot:xy(position),matrix}
    return {matrix,at:v=>add(position,mulVec(matrix,sub(v,origin)))}
  }
  const origin=[0,0,0]
  const torso=branch('torso',root,origin,origin)
  if(rest[1]) positions[1]=torso.at(rest[1])
  attachments.head={anchor:xy(positions[1]??origin),matrix:torso.matrix}
  for(const [i,upper,lower,hand] of limbs) {
    const parent=hand?torso:{matrix:root,at:v=>mulVec(root,v)}
    if(rest[i]) positions[i]=parent.at(rest[i])
    const proximal=rest[i]?branch(upper,parent.matrix,rest[i],positions[i]):parent
    if(rest[i+1]) positions[i+1]=proximal.at(rest[i+1])
    const distal=rest[i+1]?branch(lower,proximal.matrix,rest[i+1],positions[i+1]):proximal
    if(rest[i+2]) positions[i+2]=distal.at(rest[i+2])
    if(hand) attachments[hand]={anchor:xy(positions[i+2]??positions[i+1]??positions[i]??origin),matrix:distal.matrix}
  }
  const patch=rig.points.map(({ref,x,y,local})=>{
    const v=positions[ref.index]
    // Use the exact source pixels on unchanged branches, including the pivot.
    const point=v.every((n,i)=>Math.abs(n-local[i])<1e-11)?{x,y}:xy(v)
    return {ref:{...ref},...transform(rig.parent,point)}
  })
  return validatePatch(patch,bounds,allowOutside)??{ok:true,angles:{...angles},warnings:[],patch,frames,attachments,positions}
}
