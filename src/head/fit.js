import {searchFit,identity,mulVec,rotation,transpose} from '../core/index.js'
import {headTemplate as template} from './template.js'

/** @typedef {import('../core/index.js').Angles} Angles
 * @typedef {'full'|'limited'|'rollOnly'|'unavailable'} Quality
 * @typedef {import('../core/index.js').Patch & {local:number[],alias?:number}} RigPoint
 * @typedef {{part:'head',version:1,templateVersion:1,baseline:Angles,scale:number,pivot:import('../core/index.js').XY,mirror:boolean,parent:number[],inherited?:number[],quality:Quality,limits:{yaw:number[],pitch:number[],roll:number[]},points:RigPoint[]}} HeadRig
 * @typedef {{rig:HeadRig|null,quality:Quality,axes:(keyof Angles)[],warnings:string[],rmsPx?:number}} HeadFit
 */

const distance=(p,q)=>p && q ? Math.hypot(p.x-q.x,p.y-q.y) : 0
const flip=([x,y,z],mirror)=>[mirror?-x:x,y,z]
const angleGap=(a,b)=>Math.abs(((((a-b)%360)+540)%360)-180)
const unavailable=message=>({rig:null,quality:/** @type {const} */('unavailable'),axes:[],warnings:[message]})

function observe({body,face},threshold) {
  const valid=p=>p?.present && p.visible && p.confidence>=threshold
  const get=p=>valid(p)?p:null
  const center=(a,b)=>valid(a)&&valid(b) ? {
    x:(a.x+b.x)/2,y:(a.y+b.y)/2,confidence:Math.min(a.confidence,b.confidence)
  } : null
  const observations=[]
  function add(p,local,label,influence=1) {
    if (p) observations.push({x:p.x,y:p.y,weight:Math.min(1,p.confidence)*influence,local,label})
  }
  const earA=get(body[16]),earB=get(body[17])
  const eyeA=get(body[14])??center(face[36],face[39]),eyeB=get(body[15])??center(face[42],face[45])
  const nose=get(body[0])??get(face[30])
  add(earA,template.body[16],'ear R')
  add(earB,template.body[17],'ear L')
  if (!earA && !earB && !get(body[14]) && !get(body[15])) {
    for (const i of [36,39,42,45]) add(get(face[i]),template.face[i],'eye '+i,.5)
    for (const i of [27,31,35]) add(get(face[i]),template.face[i],'nose '+i,.33)
  } else {
    add(eyeA,template.body[14],'eye R')
    add(eyeB,template.body[15],'eye L')
  }
  add(nose,template.body[0],'nose')
  if (!earA && !earB && get(face[0]) && get(face[16])) {
    for (const i of [0,16]) add(face[i],template.face[i],'outline '+i,.1)
  }
  const width=distance(earA,earB)||distance(eyeA,eyeB)/.44||span(observations)
  return {observations,width,earA,earB,eyeA,eyeB,bilateral:(earA&&earB)||(eyeA&&eyeB),center:nose||get(face[27])}
}

// On an explicitly frontal drawing the artist's eye line determines local
// horizontal. Do not let an off-center nose or stylized proportions skew it.
function frontalFrame({earA,earB,eyeA,eyeB},mirror) {
  const ears=distance(earA,earB), eyes=distance(eyeA,eyeB)
  if (!ears && !eyes) return null
  const a=eyes?eyeA:earA,b=eyes?eyeB:earB
  const parity=mirror?-1:1
  const turn=Math.atan2(parity*(b.y-a.y),parity*(b.x-a.x))
  const scale=ears?ears/2:eyes/.88
  const pivot=ears ? {x:(earA.x+earB.x)/2,y:(earA.y+earB.y)/2} :
    {x:(a.x+b.x)/2-.23*scale*Math.sin(turn),y:(a.y+b.y)/2+.23*scale*Math.cos(turn)}
  return {scale,pivot,baseline:{yaw:0,pitch:0,roll:turn*180/Math.PI}}
}

function span(points) {
  let d=0
  for (const a of points) for (const b of points) d=Math.max(d,distance(a,b))
  return d
}

function spread(points) {
  let x=0,y=0,xx=0,yy=0,xy=0,w=0
  for (const p of points) {
    x+=p.weight*p.x; y+=p.weight*p.y; w+=p.weight
    xx+=p.weight*p.x*p.x; yy+=p.weight*p.y*p.y; xy+=p.weight*p.x*p.y
  }
  xx-=x*x/w; yy-=y*y/w; xy-=x*y/w
  const delta=Math.hypot(xx-yy,2*xy)
  return (xx+yy-delta)/(xx+yy+delta)
}

function unstable(points,width,baseline,robust) {
  if (points.length<5) return false
  return points.some((_,i)=>{
    const remaining=points.filter((_,k)=>k!==i)
    if (!(spread(remaining)>.01)) return false
    const probe=searchFit(remaining,width,{robust})
    return !probe || ['yaw','pitch'].some(k=>baseline[k]*probe.baseline[k]<0 &&
        Math.abs(baseline[k]-probe.baseline[k])>12)
  })
}

/** Independent diagnostics make it possible to keep a useful planar edit on poor input.
 * @returns {Quality} */
function grade(fit,observed,points,options,tied,warnings) {
  if (options.frontal || (options.baseline && options.scale && options.pivot)) return 'full'
  const {baseline,scale,rmsPx,residuals}=fit
  const error=rmsPx/(2*scale)
  const inliers=points.filter((p,i)=>{
    if (residuals[i] <= .06*observed.width) return true
    warnings.push('Outlying '+p.label+' anchor')
    return false
  })
  const weak=points.length<3 || !(spread(points)>=.01) || scale<1
  const boundary=Math.abs(baseline.yaw)>=60 || Math.abs(baseline.pitch)>=40
  if (weak || tied || fit.ambiguous || boundary || error>.07) {
    warnings.push(weak?'Insufficient anchor spread':boundary?'Fit reached the search boundary':
      error>.07?'Large fit residual':'Ambiguous orientation')
    return 'rollOnly'
  }
  if (!observed.bilateral || !observed.center || inliers.length<4 || error>.035 ||
      !(spread(inliers)>=.01) || unstable(points,observed.width,baseline,options.robust)) {
    warnings.push('Approximate fit. Confirm for 15° depth adjustments or calibrate.')
    return 'limited'
  }
  return 'full'
}

/** @param {import('../core/index.js').PoseDocument} doc
 * @param {string} personId
 * @param {import('../core/index.js').FitOptions} [options]
 * @returns {HeadFit} */
export function fitHead(doc,personId,options={}) {
  const parts=doc.people.find(p=>p.id===personId)?.parts
  if (!parts) return unavailable('Select a person')
  if (!options || typeof options!=='object' || Array.isArray(options) ||
      ['mirror','robust','frontal','confirmed'].some(k=>options[k]!==undefined&&typeof options[k]!=='boolean') ||
      (options.orientation!==undefined&&!Number.isFinite(options.orientation)) ||
      (options.minConfidence!==undefined&&(!Number.isFinite(options.minConfidence)||options.minConfidence<0||options.minConfidence>1)) ||
      (options.pivot!==undefined&&![options.pivot?.x,options.pivot?.y].every(Number.isFinite)) ||
      (options.scale!==undefined&&(!Number.isFinite(options.scale)||options.scale<=1e-8)) ||
      (options.baseline!==undefined&&![options.baseline?.yaw,options.baseline?.pitch,options.baseline?.roll].every(Number.isFinite)))
    return unavailable('Invalid calibration. Check the orientation, mirror, scale, pivot and confidence.')
  const {body}=parts
  const observed=observe(parts,options.minConfidence??.15)
  const {observations,width}=observed
  const warnings=[]
  const complete=options.pivot && options.scale!==undefined && (options.baseline||options.frontal)
  const samples=[]
  for (const part of ['body','face']) {
    for (const key of Object.keys(template[part])) {
      const index=Number(key), p=parts[part][index]
      if (p?.present) samples.push({x:p.x,y:p.y,ref:{part,index}})
    }
  }
  if (!samples.length || (!complete && (!(width>1e-6) || span(observations)<1e-6)))
    return unavailable('Place two separated ears or eyes, or supply a pivot, scale and orientation.')
  let mirror=options.mirror??false
  let tied=false
  const fixed=options.frontal || observations.length<3
  const config=fixed ? {yaw:0,pitch:0} : {robust:options.robust}
  const reflected=observations.map(p=>({...p,local:flip(p.local,true)}))
  let fit=searchFit(mirror?reflected:observations,width,config)
  if (options.mirror===undefined) {
    const other=searchFit(reflected,width,config)
    if (other) {
      const rank=f=>f.score+.025*angleGap(f.baseline.roll,options.orientation??options.baseline?.roll??0)/180
      tied=fit && Math.abs(rank(other)-rank(fit))<.003
      if (!fit || rank(other)<rank(fit)) { mirror=true; fit=other }
    }
  }
  if (!fit && !complete) return unavailable('No stable head frame. Check the eye or ear positions.')
  const known=options.frontal?frontalFrame(observed,mirror):null
  const pivot=options.pivot??known?.pivot??fit.pivot
  const scale=options.scale??known?.scale??fit.scale
  const baseline=options.baseline??known?.baseline??fit?.baseline??{yaw:0,pitch:0,roll:0}
  if (!(scale>1e-8) || ![pivot.x,pivot.y,scale,baseline.yaw,baseline.pitch,baseline.roll].every(Number.isFinite)
      || Math.abs(baseline.yaw)>90 || Math.abs(baseline.pitch)>90)
    return unavailable('Invalid calibration. Check the scale, pivot and starting angles.')
  const quality=grade(fit,observed,mirror?reflected:observations,options,tied,warnings)
  const enabled=quality==='full'||(quality==='limited'&&options.confirmed)
  if (quality==='rollOnly') warnings.push('Check the pivot and calibrate for depth edits.')
  const range=(value,limit)=>{
    if (!enabled) return [0,0]
    const step=quality==='limited'?15:Infinity
    if (Math.abs(value)>limit) warnings.push('Initial view outside the tested range. Turn toward center.')
    return [Math.max(-step,Math.min(0,-limit-value)),Math.min(step,Math.max(0,limit-value))]
  }

  const r=rotation(baseline),rt=transpose(r)
  const points=samples.map(({x,y,ref})=>{
    const {index,part}=ref
    const depth=mulVec(r,flip(template[part][index],mirror))[2]
    const local=mulVec(rt,[(x-pivot.x)/scale,(pivot.y-y)/scale,depth])
    /** @type {RigPoint} */
    const point={x,y,ref,local}
    if (part==='face' && index>=68 && doc.topology==='dwpose68plus2') {
      const anchor=index-54
      if (body[anchor]?.present) {
        if (x===body[anchor].x && y===body[anchor].y) point.alias=anchor
        else warnings.push('Eye alias '+index+' differs. Preserving its independent offset.')
      }
    }
    return point
  })
  if (!points.every(p=>p.local.every(Number.isFinite)))
    return unavailable('Calibration exceeds the numeric range.')
  const limits={yaw:range(baseline.yaw,30),pitch:range(baseline.pitch,20),roll:[-360,360]}
  return {rig:{part:'head',version:1,templateVersion:1,baseline:{...baseline},pivot:{...pivot},
      scale,mirror,parent:[...identity],points,quality,limits},
    quality,axes:enabled?['yaw','pitch','roll']:['roll'],warnings,rmsPx:fit?.rmsPx}
}
