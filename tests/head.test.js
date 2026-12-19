import test from 'node:test'
import assert from 'node:assert/strict'
import {rotation,mulVec,transpose,multiply,identity,compose,inverse,transform} from '../src/core/index.js'
import {detectionFrame} from '../src/head/fit.js'
import {fitHead,headTemplate,projectHead,createFace} from '../src/head/index.js'
import {expressionControls,expressionPresets,deformFace} from '../src/expression/index.js'
import {createSession,loadProject,saveProject,readPose,writePose} from '../src/index.js'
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
  assert.deepEqual(rig.limits.yaw,[-218,142])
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
    [{yaw:143},bounds,'ANGLE_LIMIT'],[{pitch:-91},bounds,'ANGLE_LIMIT'],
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
  assert.deepEqual(fit(input,{confirmed:true}).rig.limits.yaw,[-155,205])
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

test('Limited fits corroborate turn and nod separately without changing the original frame',()=>{
  for (const mirror of [false,true]) {
    const doc=fixture({},headTemplate,mirror)
    const parts=doc.people[0].parts
    parts.body[0].x+=mirror?-45:45
    const base=fit(doc)
    assert.equal(base.quality,'limited')
    assert.deepEqual(base.axes,['yaw','pitch','roll'])
    assert.equal(base.rig.limits.yaw[1]-base.rig.limits.yaw[0],360)
    assert.equal(base.rig.limits.pitch[1]-base.rig.limits.pitch[0],180)
    matchInput(doc,preview(base.rig))
    assert.equal(projectHead(base.rig,{...zero,pitch:95},bounds).code,'ANGLE_LIMIT')
    parts.face[39].confidence=.01
    assert.deepEqual(fit(doc).axes,['roll'])
    for(const [view,axis,locked] of [[{yaw:25},'pitch','yaw'],[{pitch:25},'yaw','pitch']]) {
      parts.face=fixture(view,headTemplate,mirror).people[0].parts.face
      const result=fit(doc)
      assert.deepEqual(result.axes,[axis,'roll'])
      assert.deepEqual(result.rig.limits[locked],[0,0])
      assert.equal(projectHead(result.rig,{...zero,[locked]:1},bounds).code,'CALIBRATION_REQUIRED')
      assert.deepEqual(fit(doc,{confirmed:true}).axes,['yaw','pitch','roll'])
    }
  }
})

test('Touching lip corners share motion while independent corners keep their own depth',()=>{
  for(const mirror of [false,true]) {
    const doc=fixture({},headTemplate,mirror)
    const f=doc.people[0].parts.face
    f[60]={...f[48]}
    f[64]={...f[54],x:f[54].x+1e-12}
    const {rig}=fit(doc)
    matchInput(doc,preview(rig))
    for(const pitch of [-10,10]) {
      const patch=preview(rig,{pitch,roll:12},{smileLeft:.3})
      for(const [a,b] of [[48,60],[54,64]]) near(gap(face(patch,a),face(patch,b)),0)
    }
    const separate=preview(fit(fixture({},headTemplate,mirror)).rig,{pitch:10})
    assert.ok(gap(face(separate,54),face(separate,64))>1)
  }
})

test('Profiles, back view, mirror and an extreme nod preserve 3D points for the return',()=>{
  for (const mirror of [false,true]) {
    const doc=fixture({},headTemplate,mirror),{rig}=fit(doc)
    for (const sign of [-1,1]) {
      const far=(sign===1)!==mirror?15:14,near=far===15?14:15
      const side=preview(rig,{yaw:sign*90,roll:23})
      for(const i of [far,far+2]) assert.ok(body(side,i).occluded)
      for(const i of [near,near+2,0]) assert.equal(body(side,i).occluded,false)
      assert.ok(face(side,far+54).occluded)
      assert.ok(!face(side,near+54).occluded)
      for(const i of [36,39,42,45]) assert.equal(face(side,i).occluded,i<42?far===14:far===15)
      const rear=preview(rig,{yaw:sign*180})
      assert.ok(rear.filter(p=>p.ref.part==='face').every(p=>p.occluded))
      assert.ok(!body(rear,16).occluded&&!body(rear,17).occluded)
      assert.ok(preview(rig,{pitch:sign*90}).some(p=>p.occluded))
    }
    const front=preview(rig)
    matchInput(doc,front)
    assert.ok(front.every(p=>!p.occluded))
  }
})

test('Missing face preview estimates the opposite eye without overwriting the measured side',()=>{
  const doc=fixture(),f=doc.people[0].parts.face
  f[36].x-=10
  f[45].present=false
  const {rig}=fit(doc,{frontal:true})
  const restored=createFace(rig)
  near(restored[45].x,pivot.x+.63*scale+8)
  assert.equal(f[45].present,false)
  assert.ok(createFace(rig,{...zero,yaw:90})[45].occluded)
})

test('Detector conversion fits oblique, rolled, reflected and unilateral faces before filling missing slots',()=>{
  for(const mirror of [false,true]) for(const [yaw,pitch,roll] of [
    [90,0,55],[-90,0,-125],[82,15,155],[-76,-22,78],[40,70,-145],[0,0,180]
  ]) {
    const {body,face}=fixture({yaw,pitch,roll},headTemplate,mirror).people[0].parts
    const hideRight=(yaw<0)!==mirror
    const missing=hideRight?[14,16]:[15,17]
    const absent=hideRight?[0,1,2,3,4,17,18,19,20,21,36,37,38,39,40,41,68]:
      [12,13,14,15,16,22,23,24,25,26,42,43,44,45,46,47,69]
    const triples=(arr,omit)=>Array.from({length:arr.length},(_,i)=>
      !arr[i]||omit.includes(i)?[0,0,0]:[arr[i].x+Math.sin(i)*.4,arr[i].y,.9]).flat()
    const pose={people:[{pose_keypoints_2d:triples(body,missing),face_keypoints_2d:triples(face,absent)}]}
    const doc=readPose(pose,{...bounds,topology:'openpose18',coordinates:'pixels'})
    const s=createSession(doc,{inferFaces:true}),id=s.document.people[0].id,h=s.state(id,'head')
    assert.deepEqual(h.axes,['yaw','pitch','roll'])
    assert.equal(h.rig.mirror,mirror)
    near(h.rig.baseline.yaw,yaw,2)
    near(h.rig.baseline.pitch,pitch,3)
    assert.equal(h.options.inferred.length,missing.length+absent.length)
    assert.ok(expressionControls(h.rig).every(c=>!c.disabled))
    assert.ok(s.document.people[0].parts.face.every(p=>p.present))
    for(const [i,p] of doc.people[0].parts.face.entries()) if(p.present) {
      const q=s.document.people[0].parts.face[i]
      assert.deepEqual([q.x,q.y,q.confidence],[p.x,p.y,p.confidence])
    }
    const original=writePose(s.document,{flattenVisibility:true})
    assert.ok(s.edit(id,'head',{angles:{yaw:-h.rig.baseline.yaw,pitch:-h.rig.baseline.pitch},expression:{jaw:.2}}).ok)
    const {session:again,warnings}=loadProject(saveProject(s))
    assert.deepEqual(warnings,[])
    assert.ok(!again.document.people[0].parts.body[missing[0]].occluded)
    again.reset()
    assert.deepEqual(writePose(again.document,{flattenVisibility:true}),original)
    assert.deepEqual(again.state(id,'head').options.inferred,h.options.inferred)
  }
})

test('Ambiguous profiles absorb proportion error without suppressing a supported nod',()=>{
  const model=structuredClone(headTemplate)
  for(const p of [...Object.values(model.body),...model.face]) p[2]*=1.15
  for(const pitch of [0,45]) {
    const parts=fixture({yaw:82,pitch,roll:60},model).people[0].parts
    for(const i of [15,17]) parts.body[i].present=false
    for(const i of [12,13,14,15,16,22,23,24,25,26,42,43,44,45,46,47,69]) parts.face[i].present=false
    const {baseline}=detectionFrame(parts)
    near(baseline.yaw,82,5)
    near(baseline.pitch,pitch,4)
    near(baseline.roll,60,5)
  }
})

test('Three side-view anchors can complete a face but two points do not invent one',()=>{
  const {body}=fixture({yaw:90,roll:23}).people[0].parts
  const points=Array.from({length:18},(_,i)=>[0,14,16].includes(i)?[body[i].x,body[i].y,1]:null)
  const s=createSession(readPose({people:[]},{...bounds,topology:'openpose18',coordinates:'pixels'}))
  const {id}=s.add({body:points},true)
  const state=s.state(id,'head')
  near(state.rig.baseline.yaw,90,1)
  near(state.rig.baseline.pitch,0,1)
  assert.equal(state.options.inferred.length,72)
  assert.ok(s.document.people[0].parts.body[15].occluded)
  const nose=s.document.people[0].parts.face[30]
  assert.ok(s.move(id,{part:'face',index:30},nose.x+1,nose.y).ok)
  const {session:edited,warnings}=loadProject(saveProject(s))
  assert.deepEqual(warnings,[])
  assert.deepEqual(edited.state(id,'head').axes,['yaw','pitch','roll'])
  near(edited.state(id,'head').rig.baseline.yaw,90,1)
  assert.ok(edited.edit(id,'head',{angles:{yaw:-90}}).ok)
  assert.ok(!edited.document.people[0].parts.body[15].occluded)
  points[16]=null
  const second=s.add({body:points},true)
  assert.ok(second.ok)
  assert.equal(s.document.people[1].parts.face.length,0)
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
