import test from 'node:test'
import assert from 'node:assert/strict'
import {samplePose} from '../examples/sample.js'
import {createSession,readPose,loadProject,saveProject,around,transform} from '../src/index.js'

const id='person-1'
const session=(pose=samplePose())=>createSession(readPose(pose,{topology:'openpose18',coordinates:'pixels'}))
const points=s=>s.document.people[0].parts
const body=index=>({part:'body',index})
const ok=r=>assert.equal(r.ok,true,r.code)
function rotated(point,initial,pivot,angle) {
  const {x,y}=transform(around(pivot,angle),initial)
  assert.ok(Math.hypot(point.x-x,point.y-y)<1e-8)
  assert.equal(point.visible,initial.visible)
  assert.equal(point.confidence,initial.confidence)
}

test('shoulder previews use the original pose, carry the hand and commit one undo step',()=>{
  const s=session()
  ok(s.edit(id,'rightHand',{angles:{roll:10},gesture:{curl:.2}}))
  ok(s.visibility(id,body(4),false))
  const other=s.duplicate(id).id
  const base=s.snapshot(),rev=s.revision,initial=points(s)
  const preview=degrees=>s.preview({rotate:{ref:body(2),degrees}})
  ok(s.begin(id,'person'))
  ok(preview(5));ok(preview(20))
  const next=points(s)
  for(const i of [3,4]) rotated(next.body[i],initial.body[i],initial.body[2],20)
  next.rightHand.forEach((p,i)=>rotated(p,initial.rightHand[i],initial.body[2],20))
  assert.equal(next.body[2],initial.body[2])
  assert.equal(next.leftHand,initial.leftHand)
  assert.equal(s.document.people[1],base.doc.people[1])
  assert.equal(s.state(other,'rightHand'),base.models[other].rightHand)
  assert.equal(s.state(id,'rightHand').gesture.curl,.2)
  assert.equal(s.preview({move:{ref:body(4),x:50,y:50}}).code,'INVALID_CONTROL')
  ok(s.commit())
  assert.equal(s.revision,rev+1)
  ok(s.undo());assert.equal(s.snapshot(),base)
  ok(s.redo());assert.equal(points(s),next)
})

test('frame limit includes fingertips and can be relaxed only for the rotation being edited',()=>{
  const s=session(),ref=body(3)
  ok(s.edit(id,'rightHand',{angles:{pitch:5}}))
  const initial=points(s)
  ok(s.begin(id,'person'))
  const preview=(degrees,allowOutside=false)=>s.preview({rotate:{ref,degrees,allowOutside}})
  ok(preview(-3))
  const accepted=s.document
  const bad=preview(-15)
  assert.equal(bad.code,'OUT_OF_BOUNDS')
  assert.equal(bad.refs[0].part,'rightHand')
  assert.equal(s.document,accepted)
  ok(preview(-90,true))
  assert.ok(points(s).body[4].x<0)
  assert.equal(preview(NaN,true).code,'INVALID_CONTROL')
  ok(s.cancel());assert.equal(points(s),initial)
  ok(s.rotateJoint(id,ref,-90,true))
  const reopened=loadProject(JSON.parse(JSON.stringify(saveProject(s))))
  assert.deepEqual(reopened.warnings,[])
  const restored=reopened.session
  assert.equal(restored.state(id,'rightHand').angles.pitch,5)
  assert.equal(restored.rotateJoint(id,ref,1).code,'OUT_OF_BOUNDS')
  assert.equal(restored.move(id,body(2),-10,15).code,'OUT_OF_BOUNDS')
  ok(restored.rotateJoint(id,ref,90))
  rotated(points(restored).body[4],initial.body[4],initial.body[3],0)
  assert.equal(restored.rotateJoint(id,ref,-90,'yes').code,'INVALID_CONTROL')
})

test('off-frame wrist moves carry the hand and restore its controls',()=>{
  const s=session(),ref=body(4)
  ok(s.edit(id,'rightHand',{angles:{pitch:5}}))
  const initial=points(s)
  assert.equal(s.move(id,ref,-80,600).code,'OUT_OF_BOUNDS')
  ok(s.move(id,ref,-80,600,true))
  const dx=-80-initial.body[4].x
  points(s).rightHand.forEach((p,i)=>assert.ok(Math.abs(p.x-initial.rightHand[i].x-dx)<1e-8))
  const restored=loadProject(saveProject(s))
  assert.deepEqual(restored.warnings,[])
  assert.equal(restored.session.state(id,'rightHand').angles.pitch,5)
  ok(s.undo())
  assert.equal(points(s),initial)
})

test('hips and knees turn only their leg, and an ankle swings around its knee',()=>{
  const pose=samplePose()
  pose.people[0].pose_keypoints_2d.splice(24,9,300,600,1,300,750,1,300,950,1)
  const s=session(pose),initial=points(s)
  ok(s.rotateJoint(id,body(8),-90))
  for(const i of [9,10]) rotated(points(s).body[i],initial.body[i],initial.body[8],-90)
  assert.equal(points(s).body[11],initial.body[11])
  ok(s.undo())
  ok(s.rotateJoint(id,body(9),90))
  const knee=points(s)
  assert.equal(knee.body[9],initial.body[9])
  rotated(knee.body[10],initial.body[10],initial.body[9],90)
  ok(s.undo())
  ok(s.rotateJoint(id,body(10),90))
  assert.deepEqual(points(s),knee)
})

test('finger edits rebase only that hand and head rotations retain expressions',()=>{
  const s=session()
  ok(s.edit(id,'leftHand',{angles:{pitch:5}}))
  ok(s.edit(id,'head',{expression:{smileRight:.5}}))
  const initial=points(s),hand=initial.leftHand
  ok(s.rotateJoint(id,{part:'leftHand',index:6},20))
  points(s).leftHand.forEach((p,i)=>{
    if(i===7||i===8) rotated(p,hand[i],hand[6],20)
    else assert.equal(p,hand[i])
  })
  assert.equal(s.state(id,'leftHand').angles.pitch,0)
  ok(s.rotateJoint(id,body(1),15))
  rotated(points(s).face[3],initial.face[3],initial.body[1],15)
  assert.equal(s.state(id,'head').expression.smileRight,.5)
  assert.deepEqual(loadProject(saveProject(s)).warnings,[])
  const rev=s.revision
  ok(s.rotateJoint(id,body(1),360))
  assert.equal(s.revision,rev)
  assert.equal(s.rotateJoint(id,body(9),10).code,'MISSING_POINT')
  assert.equal(s.rotateJoint(id,body(-1),10).code,'INVALID_REFERENCE')
})

test('a joint turn after body posing survives a reload and the next person transform',()=>{
  const s=session()
  ok(s.edit(id,'body',{segments:{rightArm:{yaw:10}}}))
  const initial=points(s)
  ok(s.rotateJoint(id,body(3),25))
  const turned=points(s)
  rotated(turned.body[4],initial.body[4],initial.body[3],25)
  rotated(turned.rightHand[12],initial.rightHand[12],initial.body[3],25)
  const {session:restored,warnings}=loadProject(saveProject(s))
  assert.deepEqual(warnings,[])
  ok(restored.mirror(id))
  assert.ok(Math.abs(points(restored).body[4].x-(900-turned.body[4].x))<1e-8)
  assert.ok(Math.abs(points(restored).rightHand[12].x-(900-turned.rightHand[12].x))<1e-8)
})
