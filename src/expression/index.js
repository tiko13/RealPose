import {neutral} from '../defaults/expressions.js'
export {expressionPresets} from '../defaults/expressions.js'

/** @typedef {Partial<Record<'blinkLeft'|'blinkRight'|'browLeft'|'browRight'|'innerLeft'|'innerRight'|'smileLeft'|'smileRight'|'jaw'|'purse',number>>} Expression
 * @typedef {import('../head/fit.js').HeadRig} HeadRig
 * @typedef {{key:keyof Expression,label:string,min:number,max:number,group:string,side?:'left'|'right',disabled:boolean}} Control
 */
const definitions=[
  ['blink','Blink','Eyes',0],['brow','Raise','Brows',-1],
  ['inner','Inner lift','Brows',-1],['smile','Smile','Mouth',-1]
]
const sides=[
  {side:'right',suffix:'Right',eye:36,brow:17,corner:48,inner:60,upper:49,lower:59,near:61,far:67,sign:-1},
  {side:'left',suffix:'Left',eye:42,brow:22,corner:54,inner:64,upper:53,lower:55,near:63,far:65,sign:1}
]

/** @param {HeadRig|null} rig @returns {Control[]} */
export function expressionControls(rig) {
  const has=new Set(rig?.points.filter(p=>p.ref.part==='face').map(p=>p.ref.index))
  const mouth=has.has(48)&&has.has(54)
  const controls=[]
  for (const [prefix,label,group,min] of definitions) {
    for (const {side,suffix,eye,brow} of sides) {
      const corners=has.has(eye)&&has.has(eye+3)
      const available=prefix==='blink' ? (has.has(eye+1)&&has.has(eye+5))||(has.has(eye+2)&&has.has(eye+4)) :
        prefix==='smile'?mouth:corners&&[0,1,2,3,4].some(i=>has.has(brow+i))
      controls.push({key:prefix+suffix,label,group,side,min,max:1,disabled:!available})
    }
  }
  controls.push({key:'purse',label:'Purse',group:'Mouth',min:0,max:1,disabled:!mouth})
  controls.push({key:'jaw',label:'Open',group:'Jaw',min:0,max:1,disabled:!has.has(8)||!has.has(57)})
  return /** @type {Control[]} */ (controls)
}

/** @param {Expression} expression */
export function validExpression(expression) {
  return !!expression && typeof expression==='object' && !Array.isArray(expression) &&
    Object.entries(expression).every(([key,v])=>Object.hasOwn(neutral,key)&&
    Number.isFinite(v)&&v<=1&&v>=(/^(brow|inner|smile)/.test(key)?-1:0))
}

/** Resolve paired contacts in 3D, so closed lids stay closed at every orientation.
 * @param {HeadRig} rig @param {Expression} weights */
export function deformFace(rig,weights) {
  /** @type {number[][]} */
  const rest=[]
  for (const p of rig.points) if (p.ref.part==='face') rest[p.ref.index]=p.local
  const face=rest.map(p=>p.slice())
  const length=(i,j)=>rest[i]&&rest[j] ? Math.hypot(rest[i][0]-rest[j][0],rest[i][1]-rest[j][1]) : 0
  const move=(i,dx,dy,dz=0)=>{
    if (face[i]) {face[i][0]+=dx; face[i][1]+=dy; face[i][2]+=dz}
  }
  const width=length(48,54)
  const open=(weights.jaw??0)*length(57,8)*.25
  const purse=weights.purse??0
  const midpoint=width?(rest[48][0]+rest[54][0])/2:0
  for (const {suffix,eye,brow,corner,inner,upper,lower,near,far,sign} of sides) {
    const blink=weights['blink'+suffix]??0
    const raise=weights['brow'+suffix]??0
    const lift=weights['inner'+suffix]??0
    const eyeWidth=length(eye,eye+3)
    if (blink) for (const i of [1,2]) {
      const a=face[eye+i],b=face[eye+6-i]
      if (!a || !b) continue
      for (let k=0;k<3;k++) {
        const joint=.3*a[k]+.7*b[k]
        a[k]=(1-blink)*a[k]+blink*joint
        b[k]=(1-blink)*b[k]+blink*joint
      }
    }
    if (eyeWidth && (raise || lift)) {
      let top=-Infinity
      for (let i=0;i<4;i++) if (face[eye+i]) top=Math.max(top,face[eye+i][1])
      for (let i=0;i<5;i++) {
        const p=face[brow+i]
        if (!p) continue
        const taper=sign<0?i/4:1-i/4
        const delta=.15*eyeWidth*(raise+lift*taper)
        p[1]+=Math.max(delta,Math.min(0,top+.08*eyeWidth-p[1]))
      }
    }
    const smile=weights['smile'+suffix]??0
    if (smile && width) {
      const dx=sign*(rig.mirror?-1:1)*width*.05*Math.max(0,smile)
      const dy=width*.12*smile
      for (const [i,factor] of [[corner,1],[inner,1],[upper,.62],[lower,.62],
        [near,.26],[far,.26],[upper-sign,.21],[lower+sign,.21]]) move(i,dx*factor,dy*factor)
    }
  }
  if (open) {
    for (const i of [55,56,57,58,59,65,66,67]) {
      const factor=(i===55 || i===59)?.55:1
      move(i,0,-open*factor,-open*factor*.15)
    }
    for (let i=5;i<=11;i++) {
      const amount=open*(1-Math.abs(8-i)/4)
      move(i,0,-amount,-amount*.2)
    }
  }
  if (width && purse) {
    for (let i=48;i<68;i++) {
      if (!face[i]) continue
      const x=rest[i][0]-midpoint
      move(i,-.26*x*purse,0,.065*width*purse*Math.max(0,1-2*Math.abs(x)/width))
    }
  }
  // Opposing inner lip pairs may touch but must not pass through each other.
  if (open || weights.smileLeft || weights.smileRight || purse) {
    for (const [i,j] of [[61,67],[62,66],[63,65]]) {
      if (face[i] && face[j] && rest[i][1]>=rest[j][1] && face[i][1]<face[j][1])
        face[i][1]=face[j][1]=(face[i][1]+face[j][1])*.5
    }
  }
  return face
}
