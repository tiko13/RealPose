import {searchFit,identity,mulVec,rotation,transpose} from '../core/index.js'
import {headTemplate as template} from './template.js'

/** @typedef {import('../core/index.js').Angles} Angles
 * @typedef {'full'|'limited'|'rollOnly'|'unavailable'} Quality
 * @typedef {import('../core/index.js').Patch & {local:number[],alias?:number}} RigPoint
 * @typedef {{part:'head',version:1,templateVersion:1,detected?:boolean,baseline:Angles,scale:number,pivot:import('../core/index.js').XY,mirror:boolean,parent:number[],inherited?:number[],quality:Quality,limits:{yaw:number[],pitch:number[],roll:number[]},points:RigPoint[]}} HeadRig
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
  // Cross-check uncertain axes with a separate set of facial observations.
  // Limit the influence of expressive brows and the view-dependent outline.
  const detail=[]
  function group(indices,influence) {
    for (const i of indices) {
      const p=get(face[i])
      if (p) detail.push({x:p.x,y:p.y,weight:p.confidence*influence,local:template.face[i],index:i})
    }
  }
  group([36,39,42,45],.5)
  group([27,30,31,35],.5)
  group([33],.3)
  group([17,19,21,22,24,26],.15)
  group([0,8,16],.08)
  const width=distance(earA,earB)||distance(eyeA,eyeB)/.44||span(observations)
  return {observations,detail,width,earA,earB,eyeA,eyeB,bilateral:(earA&&earB)||(eyeA&&eyeB),center:nose||get(face[27])}
}

// Import-only fit. A profile may have no bilateral span. Use the spread of
// the whole detection and solve roll freely, including upside-down views.
export function detectionFrame(parts,mirror) {
  const anchors=[]
  function add(part,indices,weight) {
    for(const index of indices) {
      const p=parts[part][index]
      if(p?.present&&p.visible&&p.confidence>=.15)
        anchors.push({x:p.x,y:p.y,weight:p.confidence*weight,local:template[part][index]})
    }
  }
  add('body',[0,14,15,16,17],1)
  add('face',[27,30,31,33,35,36,39,42,45],.7)
  add('face',[17,19,21,22,24,26,48,51,54,57],.3)
  add('face',[0,3,5,8,11,13,16],.15)
  if(anchors.length<3||!(spread(anchors)>.002)) return null
  // A true side view loses depth parity in projection. The detected
  // eye/ear side disambiguates it even on a reflected or rotated image.
  const seen=(part,index)=>parts[part][index]?.present&&parts[part][index].confidence>=.15
  const side=(eye,ear,first)=>Number(seen('body',eye))+Number(seen('body',ear))+
    Number(seen('face',first))+Number(seen('face',first+3))
  const right=side(14,16,36),left=side(15,17,42)
  const singleSide=right>=2&&!left?1:left>=2&&!right?-1:0
  const width=span(anchors)
  if(width<4) return null
  let best=null
  for(const parity of mirror===undefined?[false,true]:[mirror]) {
    const points=parity?anchors.map(p=>({...p,local:flip(p.local,true)})):anchors
    const visibleSide=singleSide*(parity?-1:1)
    const config={yaw:90,pitch:90,profile:anchors.length===3?visibleSide:0}
    let fit=searchFit(points,width,config)
    if(!fit||fit.scale<2) continue
    const kept=points.filter((_,i)=>fit.residuals[i]<.24*fit.scale)
    if(kept.length<Math.max(3,points.length*.6)||!(spread(kept)>.002)) continue
    if(kept.length!==points.length) fit=searchFit(kept,width,config)
    if(!fit||fit.scale<2||fit.scale>width*4||fit.rmsPx>.18*fit.scale) continue
    // Near profile, small proportion differences can masquerade as a
    // large nod cancelled by tilt. Prefer the level solution only when the
    // unilateral fit is ambiguous and it explains the pixels almost as well.
    if(visibleSide*fit.baseline.yaw>=65&&fit.ambiguous&&fit.score>.01) {
      const level=searchFit(kept,width,{yaw:90,pitch:0})
      if(level&&visibleSide*level.baseline.yaw>=65&&level.score<=fit.score*1.18&&
          level.scale>=2&&level.scale<=width*4&&level.rmsPx<=.18*level.scale) fit=level
    }
    // Score both parities against the full evidence, including rejected
    // anchors. Anatomical labels break near-ties without assuming upright.
    const rank=fit.score+.1*(1-kept.length/points.length)+(parity ? .001 : 0)+
      (visibleSide&&visibleSide*fit.baseline.yaw<45 ? .02 : 0)
    if(!best||rank<best.rank) best={rank,baseline:fit.baseline,scale:fit.scale,pivot:fit.pivot,mirror:parity}
  }
  if(!best) return null
  const {baseline,scale,pivot,mirror:reflected}=best
  // At a true profile pitch and roll describe the same rotation. Prefer
  // a neutral nod to avoid large compensating angles from subpixel noise.
  if(Math.abs(baseline.yaw)>=88) {
    const angle=baseline.roll+Math.sign(baseline.yaw)*baseline.pitch
    baseline.roll=(angle+540)%360-180
    baseline.pitch=0
  }
  return {baseline,scale,pivot,mirror:reflected}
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
    return 'limited'
  }
  return 'full'
}

// Keep the measured frame and the user's zero. Only trust a depth axis
// when both the face alone and the ear-supported fit agree with it.
function supportedAxes(observed,baseline,mirror,robust) {
  const {detail,width,observations}=observed
  const ears=observations.filter(p=>p.label==='ear L'||p.label==='ear R')
  const has=i=>detail.some(p=>p.index===i)
  if (!ears.length || ![36,39,42,45].every(has) ||
      [27,30,31,33,35].filter(has).length<3 || detail.length<10 ||
      !(spread(detail)>=.01)) return []
  const estimates=[]
  for (const group of [detail,[...detail,...ears]]) {
    const points=mirror?group.map(p=>({...p,local:flip(p.local,true)})):group
    const fit=searchFit(points,width,{robust})
    if (!fit || fit.ambiguous || fit.scale<1 || fit.rmsPx/(2*fit.scale)>.07 ||
        angleGap(fit.baseline.roll,baseline.roll)>12) return []
    estimates.push(fit.baseline)
  }
  return ['yaw','pitch'].filter(key=>{
    const values=[baseline,...estimates].map(a=>a[key])
    const bound=key==='yaw'?60:40
    return values.every(v=>Math.abs(v)<bound) && Math.max(...values)-Math.min(...values)<=12
  })
}

/** @param {import('../core/index.js').PoseDocument} doc
 * @param {string} personId
 * @param {import('../core/index.js').FitOptions} [options]
 * @returns {HeadFit} */
export function fitHead(doc,personId,options={}) {
  const parts=doc.people.find(p=>p.id===personId)?.parts
  if (!parts) return unavailable('Select a person')
  if (!options || typeof options!=='object' || Array.isArray(options) ||
      (options.inferred!==undefined&&(!Array.isArray(options.inferred)||options.inferred.length>75||
        !options.inferred.every(ref=>ref&&['body','face'].includes(ref.part)&&
          Number.isInteger(ref.index)&&Object.hasOwn(template[ref.part],ref.index)))) ||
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
      || Math.abs(baseline.yaw)>180 || Math.abs(baseline.pitch)>90)
    return unavailable('Invalid calibration. Check the scale, pivot and starting angles.')
  const detected=complete&&Array.isArray(options.inferred)
  const quality=detected?'limited':grade(fit,observed,mirror?reflected:observations,options,tied,warnings)
  if(detected&&options.inferred.length) warnings.push(options.inferred.length+' landmarks estimated from the detection.')
  const enabled=quality==='full'||(quality==='limited'&&options.confirmed)
  const supported=quality==='limited'&&!enabled?
    supportedAxes(observed,baseline,mirror,options.robust):[]
  if (quality==='limited') warnings.push(enabled||supported.length===2?
    'Approximate fit. Hidden landmarks use estimated depth.':
    'Approximate fit. Confirm uncertain axes or calibrate.')
  if (quality==='rollOnly') warnings.push('Check the pivot and calibrate for depth edits.')
  const range=(key,limit)=>{
    const value=baseline[key]
    if (!enabled&&!supported.includes(key)) return [0,0]
    return [-limit-value,limit-value]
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
  const limits={yaw:range('yaw',180),pitch:range('pitch',90),roll:[-360,360]}
  /** @type {(keyof Angles)[]} */
  const axes=[]
  if (enabled||supported.includes('yaw')) axes.push('yaw')
  if (enabled||supported.includes('pitch')) axes.push('pitch')
  axes.push('roll')
  return {rig:{part:'head',version:1,templateVersion:1,...(detected?{detected:true}:{}),baseline:{...baseline},pivot:{...pivot},
      scale,mirror,parent:[...identity],points,quality,limits},
    quality,axes,warnings,rmsPx:fit?.rmsPx}
}
