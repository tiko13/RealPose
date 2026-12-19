import test from 'node:test'
import assert from 'node:assert/strict'
import {rotation,mulVec,transpose,multiply,identity,compose,inverse,transform} from '../src/core/index.js'
import {fitHead,headTemplate,projectHead,createFace} from '../src/head/index.js'
import {expressionControls,expressionPresets,deformFace} from '../src/expression/index.js'
import {zero,bounds,pivot,scale,fixture,reference,sample} from './fixtures/head.js'

const near=(x,y,tol=1e-8)=>assert.ok(Math.abs(x-y)<=tol,`${x} differs from ${y}`)
const point=(patch,part,index)=>patch.find(p=>p.ref.part===part&&p.ref.index===index)
const body=(patch,i)=>point(patch,'body',i)
const face=(patch,i)=>point(patch,'face',i)
const gap=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y)
const fit=(doc=fixture(),options={})=>fitHead(doc,'p',options)
function preview(rig,changes={},expression={},options={}) {
  const result=projectHead(rig,{...zero,...changes},bounds,expression,options)
  assert.ok(result.ok,JSON.stringify([changes,result.code,result.refs]))
  return result.patch
}
function matchInput(doc,patch) {
  const {parts}=doc.people[0]
  for (const {ref:{part,index},x,y} of patch) {
    assert.equal(x,parts[part][index].x)
    assert.equal(y,parts[part][index].y)
  }
}

test('Worked example · five observations, fixed neck, independent pixel readings',()=>{
  const doc=reference()
  const {rig,quality,rmsPx}=fit(doc,{robust:false})
  assert.equal(quality,'full')
  near(rig.baseline.yaw,5.7); near(rig.baseline.pitch,.4); near(rig.baseline.roll,-6.68,.005)
  near(rig.scale,137.49,.005); near(rig.pivot.x,169.80,.005); near(rig.pivot.y,131.54,.005)
  near(rmsPx,1.54,.005)
  for (const [angles,values] of [
    [{yaw:20},[[46.8,146.5],[153.7,102.6],[227,165.1],[264.2,89.9],[292.2,116.5]]],
    [{yaw:-30},[[45.4,146.7],[72.1,112.1],[121.2,177.5],[183.7,99.4],[293.7,116.3]]],
    [{pitch:19.6},[[34,148],[120.4,140.8],[187.6,209.9],[242.4,126.9],[305,115]]]
  ]) {
    const patch=preview(rig,angles)
    assert.equal(patch.length,5)
    assert.ok(!body(patch,1))
    for (const [i,index] of [16,14,0,15,17].entries()) {
      near(body(patch,index).x,values[i][0],.051)
      near(body(patch,index).y,values[i][1],.051)
    }
  }
})

test('Known frontal reference · trigonometry independent of production projection',()=>{
  const doc=fixture({}, {body:headTemplate.body})
  const {rig}=fit(doc,{frontal:true})
  const turned=preview(rig,{yaw:30}),nodded=preview(rig,{pitch:20}),tilted=preview(rig,{roll:90})
  const x=i=>(body(turned,i).x-pivot.x)/scale
  near(x(16),-.8660254); near(x(17),.8660254)
  near(x(14),-.03105118); near(x(15),.73105118)
  near(x(0),.46); near(x(0)-(x(14)+x(15))/2,.11)
  const theta=20*Math.PI/180
  near(body(nodded,0).y,pivot.y+scale*(.29*Math.cos(theta)+.92*Math.sin(theta)))
  near(body(tilted,17).x,pivot.x); near(body(tilted,17).y,pivot.y+scale)
  for (const a of tilted) for (const b of tilted)
    near(gap(a,b),gap(doc.people[0].parts.body[a.ref.index],doc.people[0].parts.body[b.ref.index]))
})

test('Stylized frontal calibration respects the eye line despite an asymmetric nose',()=>{
  const doc=fixture({roll:21})
  const b=doc.people[0].parts.body
  b[0].x+=40
  b[0].y-=20
  const {rig}=fit(doc,{frontal:true})
  near(rig.baseline.roll,21)
  near(rig.baseline.yaw,0)
  near(rig.baseline.pitch,0)
  near(rig.scale,scale)
  near(gap(rig.pivot,pivot),0)
  matchInput(doc,preview(rig))
  b[16]=b[17]=undefined
  const eyeFit=fit(doc,{frontal:true})
  near(eyeFit.rig.scale,scale)
  near(gap(eyeFit.rig.pivot,pivot),0)
})

test('Proper 3D rotations preserve every pair, affine operations round-trip',()=>{
  const m=rotation({yaw:14,pitch:-18,roll:243})
  multiply(m,transpose(m)).forEach((value,k)=>near(value,k%4===0?1:0,1e-12))
  const {points}=fit().rig
  const length=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
  for(const a of points) for (const b of points)
    near(length(a.local,b.local),length(mulVec(m,a.local),mulVec(m,b.local)),1e-9)
  const parent=[0,-1.7,-1.7,0,32,55]
  compose(inverse(parent),parent).forEach((x,i)=>near(x,identity[i]))
  near(gap(transform(inverse(parent),transform(parent,pivot)),pivot),0)
  assert.throws(()=>inverse([0,0,0,0,0,0]))
})

test('Template completeness, bilateral pairing, winding and depths',()=>{
  const {face:f}=headTemplate
  assert.equal(f.length,70)
  for (const v of f) assert.ok(v.length===3&&v.every(Number.isFinite)&&v[2]>0&&v[2]<1)
  for (let i=0;i<17;i++) near(f[i][2],.06+.52*Math.sin(i*Math.PI/16))
  for (const [a,b] of [[0,16],[17,26],[31,35],[36,45],[40,47],[41,46],[48,54],[55,59],[60,64],[65,67],[68,69]])
    for (let i=0;i<=(a===36?3:a===40||a===41||a===68?0:(b-a)/2);i++)
      assert.deepEqual(f[a+i],[ -f[b-i][0]||0, ...f[b-i].slice(1) ])
  for(const [a,b] of [[36,41],[42,47],[48,59],[60,67]]) {
    let area=0
    for(let i=a;i<=b;i++){
      const p=f[i],q=f[i===b?a:i+1]
      area+=p[0]*q[1]-p[1]*q[0]
    }
    assert.ok(area<0)
  }
  assert.equal(createFace(fit().rig).length,68)
})

test('Seeded noiseless imports recover both parities, including nonzero baselines',()=>{
  let seed=39
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  for(let i=0;i<32;i++) {
    const a={yaw:Math.round((rand()-.5)*960)/10,pitch:Math.round((rand()-.5)*580)/10,roll:Math.round((rand()-.5)*1000)/10}
    const doc=fixture(a,headTemplate,i%2>0)
    const {rig,quality}=fit(doc)
    assert.equal(quality,'full')
    assert.equal(rig.mirror,i%2>0)
    for (const k in a) near(rig.baseline[k],a[k],.10001)
    matchInput(doc,preview(rig))
    matchInput(doc,preview(rig,{}, {},{contour:true}))
  }
})

test('All slider paths and 1,000 intermediate edits use the immutable captured basis',()=>{
  const doc=fixture({yaw:10,pitch:-2,roll:9})
  const {rig}=fit(doc)
  const original=structuredClone(rig)
  const target={yaw:-16,pitch:11,roll:49}
  const expected=preview(rig,target)
  for (const order of ['ypr','yrp','pyr','pry','ryp','rpy']) {
    const values={}
    let patch
    for (const letter of order) {
      const key=Object.keys(target).find(k=>k.startsWith(letter))
      values[key]=target[key]
      patch=preview(rig,values)
    }
    assert.deepEqual(patch,expected)
  }
  for (let i=0;i<1000;i++) preview(rig,{yaw:i%2?15:-18,roll:i})
  assert.deepEqual(preview(rig,target),expected)
  matchInput(doc,preview(rig))
  assert.deepEqual(rig,original)
})

test('Limits, failed atomic candidates, point presence, DWPose provenance and manual calibration',()=>{
  const doc=fixture({yaw:38})
  const {body:b,face:f}=doc.people[0].parts
  b[14].visible=false; b[15].confidence=.01
  f[68].x+=.01; f[40].present=false
  const result=fit(doc)
  assert.ok(result.warnings.some(w=>w.includes('alias')))
  const calibration={pivot,scale,baseline:{...zero,yaw:38}}
  const {rig}=fit(doc,calibration)
  assert.deepEqual(rig.limits.yaw,[-68,0])
  matchInput(doc,preview(rig))
  const p=preview(rig,{yaw:-38})
  assert.equal(p.length,74)
  assert.equal(face(p,40),undefined)
  assert.ok(gap(face(p,68),body(p,14))>0)
  assert.equal(gap(face(p,69),body(p,15)),0)
  assert.equal(rig.points.find(p=>p.ref.index===69).alias,15)
  doc.topology='openpose18'
  assert.equal(fit(doc,calibration).rig.points.find(p=>p.ref.index===69).alias,undefined)
  for (const [angles,box,code] of [
    [{yaw:1},bounds,'ANGLE_LIMIT'],[{pitch:-21},bounds,'ANGLE_LIMIT'],
    [{roll:Infinity},bounds,'INVALID_ANGLES'],[{}, {width:350,height:700},'OUT_OF_BOUNDS']
  ]) {
    const fail=projectHead(rig,{...zero,...angles},box)
    assert.ok(!fail.ok && !('patch' in fail))
    assert.equal(fail.code,code)
    if(code==='OUT_OF_BOUNDS') assert.ok(fail.refs.length)
  }
})

test('Sparse, ambiguous, tiny and missing fits provide stable fallback controls',()=>{
  const input=fixture({yaw:-25,pitch:-15})
  const parts=input.people[0].parts
  parts.body=[]
  assert.equal(fit(input).quality,'full')
  parts.body=fixture({yaw:-25,pitch:-15}).people[0].parts.body.slice(0,16)
  parts.face=[]
  const limited=fit(input)
  assert.equal(limited.quality,'limited')
  assert.deepEqual(limited.axes,['roll'])
  assert.deepEqual(fit(input,{confirmed:true}).rig.limits.yaw,[-5,15])
  parts.body[0]=undefined
  const two=fit(input)
  assert.equal(two.quality,'rollOnly')
  assert.equal(projectHead(two.rig,{...zero,yaw:1},bounds).code,'CALIBRATION_REQUIRED')
  parts.body[15]=parts.body[14]
  assert.equal(fit(input).quality,'unavailable')
  parts.body[15]=sample(parts.body[14].x+.1,parts.body[14].y)
  assert.equal(fit(input).quality,'rollOnly')
  parts.body=[]
  assert.equal(fit(input).rig,null)
  assert.equal(fit(fixture({yaw:60})).quality,'rollOnly')
  assert.equal(fit(input,{scale:0,pivot,baseline:zero}).rig,null)
})

test('Calibration checks, aspect ratios, collinear anchors and malformed control sets',()=>{
  const doc=fixture({},headTemplate,true)
  for (const bad of [{scale:-1},{pivot:null},{baseline:{yaw:0}},{mirror:'false'},
    {minConfidence:1.2},{baseline:{...zero,pitch:92}},{orientation:NaN}])
    assert.equal(fit(doc,bad).quality,'unavailable')
  const {rig}=fit(doc,{baseline:zero,pivot,scale})
  assert.equal(rig.mirror,true)
  matchInput(doc,preview(rig))
  for(const weights of [[],null,'',{blinkLeft:-1},{smileLeft:2},{jaw:NaN},{other:0}])
    assert.equal(projectHead(rig,zero,bounds,weights).code,'INVALID_EXPRESSION')
  const a={...zero,yaw:25}
  const patch=preview(rig,a)
  for(const [width,height] of [[700,1500],[1000,1000],[1600,700]])
    assert.deepEqual(projectHead(rig,a,{width,height}).patch,patch)
  const sparse=fixture({}, {body:headTemplate.body})
  for (const p of sparse.people[0].parts.body) if (p) p.y=500
  assert.equal(fit(sparse).quality,'rollOnly')
})

test('Original expression, unilateral blink, closed eyes, missing lips, jaw plus smile and independent resets',()=>{
  for (const mirror of [false,true]) {
    const doc=fixture({},headTemplate,mirror)
    const f=doc.people[0].parts.face
    f[48].y-=5; f[54].y-=8
    const {rig}=fit(doc)
    const weights={...expressionPresets.Smile,jaw:1,blinkRight:1}
    const local=deformFace(rig,weights)
    assert.deepEqual(local[37],local[41])
    const turned={yaw:14,pitch:-8,roll:4}
    const ex=preview(rig,{},weights)
    for(const i of [0,14,15,16,17]) assert.equal(gap(body(ex,i),doc.people[0].parts.body[i]),0)
    assert.ok(face(ex,48).y<f[48].y&&face(ex,57).y>f[57].y)
    const one=preview(rig,turned,weights)
    assert.equal(gap(face(one,37),face(one,41)),0)
    preview(rig,turned)
    const two=preview(rig,turned,weights)
    assert.deepEqual(one,two)
    assert.deepEqual(preview(rig,{},weights),ex)
    matchInput(doc,preview(rig))
    f[37]={...f[41]}; f[54].present=false
    const partial=fit(doc).rig
    assert.ok(expressionControls(partial).filter(c=>c.group==='Mouth').every(c=>c.disabled))
    const closed=preview(partial,turned,{blinkRight:1})
    assert.equal(gap(face(closed,37),face(closed,41)),0)
    assert.equal(projectHead(partial,zero,bounds,{blinkRight:2}).code,'INVALID_EXPRESSION')
  }
})
