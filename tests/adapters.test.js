import test from 'node:test'
import assert from 'node:assert/strict'
import {samplePose} from '../examples/sample.js'
import {readPose,writePose,readPoints,writePoints,applyPatch,createSession,loadProject,saveProject} from '../src/index.js'
const options={topology:'openpose18',coordinates:'pixels'}
const ref={part:'body',index:0}
test('lossless snapshots preserve untouched scalars, unknown data, empty and missing slots',()=>{
  const pose=samplePose(),p=pose.people[0]
  Object.assign(p,{id:'a',foreign:{foo:[1,{},true]},hand_left_keypoints_2d:[]})
  p.pose_keypoints_2d.splice(0,3,0,1000,0.001)
  p.face_keypoints_2d.splice(0,3,111,222,0)
  pose.people.push({id:'a',person_id:[-1]}, {id:'__proto__'})
  const doc=readPose(pose,options)
  assert.deepEqual(writePose(doc),pose)
  assert.equal(new Set(doc.people.map(p=>p.id)).size,3)
  assert.equal(doc.people[0].parts.body[0].present,true)
  const moved=applyPatch(doc,'a',[{ref,x:900,y:0}])
  assert.deepEqual(writePose(doc),pose)
  assert.equal(moved.people[1],doc.people[1])
  const out=writePose(moved)
  assert.deepEqual(out.people[0].pose_keypoints_2d.slice(0,3),[900,0,.001])
  assert.deepEqual(out.people[0].face_keypoints_2d,p.face_keypoints_2d)
  out.people[0].foreign.foo[0]=42
  p.foreign.foo[0]=-1
  assert.equal(writePose(doc).people[0].foreign.foo[0],1)
})
test('input diagnostics reject ambiguity, body 25, oversized, malformed and non-finite fields',()=>{
  const pose=samplePose()
  for(const opts of [{coordinates:'guess'},{topology:'body25'},{limits:{maxDimension:1}},{width:0},{width:Infinity},{limits:{maxValues:4}}])
    assert.throws(()=>readPose(pose,{...options,...opts}))
  assert.throws(()=>readPose(pose))
  for(const values of [Array(75).fill(0),[0,0,0],Array(54).fill(NaN),Array(54).fill('1'),Array(54).fill(Infinity),Array(54).fill(-1)]){
    assert.throws(()=>readPose({...pose,people:[{pose_keypoints_2d:values}]},options))
  }
  pose.people[0].cyclic=pose
  assert.throws(()=>readPose(pose,options),/INPUT_LIMIT/)
})
test('patch validation rejects the entire candidate including writes to a missing point',()=>{
  const raw=samplePose(),d=readPose(raw,options)
  for(const extra of [{ref,x:1,y:1},{ref:{part:'body',index:1},x:Infinity,y:0},{ref:{part:'body',index:10},x:1,y:1},
    {ref:{part:'body',index:3},x:901,y:0},{ref:{part:'constructor',index:2},x:0,y:0}]){
    assert.throws(()=>applyPatch(d,'person-1',[{ref,x:10,y:15},extra]))
    assert.deepEqual(writePose(d),raw)
  }
})
test('dimension-aware normalized and signed inputs round trip through edited projects',()=>{
  for(const coordinates of ['normalized','signed']){
    const pose=samplePose()
    for(const arr of Object.values(pose.people[0])){
      for(let j=0;j<arr.length;j++) if(j%3!==2){
        arr[j]/=j%3===0?900:1000
        if(coordinates==='signed') arr[j]=arr[j]*2-1
      }
    }
    const doc=readPose(pose,{...options,coordinates})
    assert.deepEqual(writePose(doc),pose)
    assert.equal(doc.people[0].parts.body[0].x,450)
    const s=createSession(doc,{frontal:true})
    assert.ok(s.edit('person-1','head',{angles:{yaw:20}}).ok)
    const saved=saveProject(s)
    const {session,warnings}=loadProject(JSON.parse(JSON.stringify(saved)))
    assert.deepEqual(warnings,[])
    assert.deepEqual(writePose(session.document),saved.currentPose)
    assert.ok(session.edit('person-1','head',{angles:{yaw:0}}).ok)
    assert.deepEqual(writePose(session.document),pose)
  }
})
test('custom topology maps external fields by anatomical role; IDs survive reload',()=>{
  const pose=samplePose(),p=pose.people[0]
  const order=Array.from({length:18},(_,i)=>17-i)
  const topology={id:'reverse-body',keys:{body:'joints'},order:{body:order},eyeAliases:true}
  p.joints=order.flatMap(i=>p.pose_keypoints_2d.slice(3*i,3*i+3))
  delete p.pose_keypoints_2d
  const doc=readPose(pose,{...options,topology})
  assert.deepEqual(writePose(doc),pose)
  const s=createSession(doc,{frontal:true})
  const id=doc.people[0].id
  assert.ok(s.edit(id,'head',{angles:{yaw:14}}).ok)
  assert.ok(writePose(s.document).people[0].joints[51]>450)
  const loaded=loadProject(saveProject(s))
  assert.deepEqual(loaded.warnings,[])
  assert.equal(loaded.session.state(id,'head').angles.yaw,14)
  order.fill(1)
  assert.throws(()=>readPose(pose,{...options,topology}),/INVALID_MAP/)
})
test('plain arrays preserve nulls and zero-coordinate observations',()=>{
  const body=Array(18).fill(null)
  body[0]=[0,1,.6]
  const doc=readPoints({body},{width:700,height:500,coordinates:'normalized'})
  assert.deepEqual(writePoints(doc,'person-1').body,body)
})
