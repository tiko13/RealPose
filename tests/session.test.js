import test from 'node:test'
import assert from 'node:assert/strict'
import {samplePose} from '../examples/sample.js'
import {readPose,writePose,createSession,saveProject,loadProject,expressionPresets,translate,around} from '../src/index.js'
const id='person-1',part='head',options={topology:'dwpose68plus2',coordinates:'pixels'}
const session=(pose=samplePose(),config={})=>createSession(readPose(pose,options),{frontal:true,...config})
const ok=r=>assert.equal(r.ok,true,r.code)
const nose={part:'body',index:0}
const nod=(s,pitch)=>s.edit(id,part,{angles:{pitch}})
const yaw=(s,angle)=>s.edit(id,part,{angles:{yaw:angle}})
const roundTrip=s=>{const loaded=loadProject(JSON.parse(JSON.stringify(saveProject(s))));assert.deepEqual(loaded.warnings,[]);return loaded.session}

test('double reflection after arbitrary parent motion restores every bit of every coordinate',()=>{
  const s=session()
  ok(s.transform(id,around({x:450,y:500},2,.98)))
  const frame=s.snapshot()
  ok(s.mirror(id));ok(s.mirror(id))
  assert.deepEqual(s.snapshot(),frame)
  ok(s.undo());ok(s.mirror(id))
  assert.deepEqual(s.snapshot(),frame)
})

test('1000 independent edits and a project reload preserve an exact rest frame',()=>{
  const s=session(),direct=session()
  for(let i=0;i<1000;i++) ok(yaw(s,i%2?25:-25))
  ok(yaw(direct,25))
  assert.deepEqual(s.document,direct.document)
  const restored=roundTrip(s)
  ok(yaw(restored,0))
  assert.deepEqual(writePose(restored.document),samplePose())
  ok(restored.reset())
  assert.deepEqual(restored.document,session().document)
})
test('six control orders match; bookmarks, cancellations and failed candidates never consume history',()=>{
  const expected=session()
  const angles={yaw:23,pitch:-15,roll:30}
  ok(expected.edit(id,part,{angles}))
  for(const order of ['ypr','yrp','pyr','pry','ryp','rpy']){
    const s=session()
    for(const k of order){
      const axis=Object.keys(angles).find(key=>key[0]===k)
      ok(s.edit(id,part,{angles:{[axis]:angles[axis]}}))
    }
    assert.deepEqual(s.document,expected.document)
  }
  const s=session(undefined,{historyLimit:1})
  const base=s.document
  ok(s.begin(id,part));ok(s.preview({angles:{yaw:5}}));ok(s.preview({angles:{yaw:20}}))
  const last=s.document
  assert.equal(s.preview({angles:{yaw:181}}).code,'ANGLE_LIMIT')
  assert.equal(s.document,last)
  assert.throws(()=>saveProject(s),/ACTIVE_TRANSACTION/)
  ok(s.commit());assert.equal(s.revision,1)
  ok(s.undo());assert.equal(s.document,base)
  ok(s.begin(id,part));ok(s.preview({angles:{pitch:8}}));s.cancel()
  ok(s.begin(id,part));ok(s.preview({angles:{yaw:8}}));ok(s.preview({angles:{yaw:0}}));ok(s.commit())
  assert.equal(s.canRedo,true);assert.equal(s.revision,2)
  ok(s.redo());assert.equal(s.document,last)
  assert.equal(yaw(s,Infinity).ok,false)
  assert.equal(s.document,last)
  ok(s.undo());assert.equal(s.document,base)
})
test('Occlusion is reversible across previews, history, reload and explicit visibility',()=>{
  const s=session()
  const ref={part:'body',index:14}
  ok(s.visibility(id,ref,false))
  const initial=s.document
  ok(s.begin(id,part))
  ok(s.preview({angles:{yaw:90}}))
  assert.ok(s.document.people[0].parts.body[15].occluded)
  s.cancel()
  assert.equal(s.document,initial)
  ok(yaw(s,90))
  const right=s.document
  ok(s.undo())
  assert.equal(s.document,initial)
  ok(s.redo())
  assert.equal(s.document,right)
  const restored=roundTrip(s)
  assert.deepEqual(writePose(restored.document,{flattenVisibility:true}),writePose(right,{flattenVisibility:true}))
  assert.ok(restored.document.people[0].parts.body[15].occluded)
  ok(yaw(restored,-90))
  const left=restored.document.people[0].parts
  assert.ok(!left.body[15].occluded&&left.body[14].occluded)
  ok(yaw(restored,0))
  assert.equal(restored.document.people[0].parts.body[14].visible,false)
  assert.deepEqual(writePose(restored.document,{flattenVisibility:true}),writePose(initial,{flattenVisibility:true}))
})

test('manual visibility carries hidden eye aliases without changing confidence; manual changes rebase only their part',()=>{
  const s=session()
  const ref={part:'body',index:14}
  ok(s.visibility(id,ref,false))
  ok(yaw(s,17))
  const restored=roundTrip(s),p=restored.document.people[0].parts
  assert.equal(p.body[14].visible,false)
  assert.equal(p.body[14].x,p.face[68].x)
  assert.equal(writePose(restored.document).people[0].pose_keypoints_2d[44],1)
  assert.equal(writePose(restored.document,{flattenVisibility:true}).people[0].pose_keypoints_2d[44],0)
  const hand=restored.state(id,'leftHand')
  ok(restored.move(id,{part:'face',index:36},300,300))
  assert.equal(restored.state(id,part).angles.yaw,0)
  assert.equal(restored.state(id,'leftHand'),hand)
  restored.undo()
  assert.equal(restored.state(id,part).angles.yaw,17)
  ok(restored.erase(id,nose));assert.equal(restored.document.people[0].parts.body[0].present,false)
  ok(restored.place(id,nose,450,330))
  assert.equal(restored.document.people[0].parts.body[0].present,true)
})
test('atomically reject invalid transforms and crops; carry the rest pivot through parent motion',()=>{
  const s=session()
  ok(yaw(s,18));ok(s.edit(id,part,{expression:expressionPresets.Smile}))
  const initial=s.document,head=s.state(id,part)
  for(const m of [[1,0,0,.5,0,0],translate(200,0),[0,0,0,0,0,0]]) assert.ok(!s.transform(id,m).ok)
  assert.ok(!s.crop(0,0,300,300).ok)
  assert.equal(s.document,initial)
  ok(s.mirror(id));ok(s.mirror(id))
  assert.deepEqual(s.document,initial);assert.deepEqual(s.state(id,part),head)
  ok(s.swing(id,8))
  assert.deepEqual(s.document.people[0].parts.body[1],initial.people[0].parts.body[1])
  s.undo()
  ok(s.crop(10,15,450,500,.5))
  const result=roundTrip(s)
  const p=result.document.people[0].parts.body[0]
  assert.equal(p.x,(initial.people[0].parts.body[0].x-10)*.5)
  ok(yaw(result,0))
  assert.equal(result.document.people[0].parts.body[0].x,220)
  result.reset()
  assert.deepEqual(writePose(result.document),samplePose())
})
test('multi-person edits follow identity through duplicate, reorder, undo, delete and full reset',()=>{
  const s=session()
  ok(nod(s,10))
  const second=s.duplicate(id).id
  ok(s.reorder(second,0))
  ok(s.edit(second,part,{angles:{pitch:-8}}))
  assert.equal(s.state(id,part).angles.pitch,10)
  ok(s.remove(id));s.undo()
  const reopened=roundTrip(s)
  assert.equal(reopened.document.people[0].id,second)
  assert.equal(reopened.state(second,part).angles.pitch,-8)
  assert.equal(reopened.state(id,part).angles.pitch,10)
  reopened.reset()
  assert.deepEqual(writePose(reopened.document),samplePose())
  const third=reopened.duplicate(id).id
  assert.notEqual(third,second)
  reopened.undo()
  assert.notEqual(reopened.add().id,third)
})
test('safe fallback never discards 2D coordinates or accepts stale rig fields',()=>{
  const s=session();ok(yaw(s,12))
  for(const invalidate of [
    p=>p.schemaVersion=22,p=>p.canvas.width=111,p=>p.originalPose.people.length=0,p=>p.personOrder[0]='other',
    p=>p.currentPose.people[0].pose_keypoints_2d[0]+=5,p=>p.editsByPerson[id].head.rig.points.pop(),
    p=>p.editsByPerson[id].head.rig.parent[0]=1.01,p=>p.editsByPerson[id].head.angles.roll=90,
    p=>p.editsByPerson[id].head.rig.templateVersion=7,p=>p.editsByPerson[id].head.currentPointSignature='broken'
  ]) {
    const p=saveProject(s)
    invalidate(p)
    const {session:recovered,warnings}=loadProject(p)
    assert.ok(warnings.length)
    assert.deepEqual(writePose(recovered.document),p.currentPose)
    assert.equal(recovered.state(id,part).angles.yaw,0)
  }
})
test('add face preserves measured points; calibration and full pose reset are undoable',()=>{
  const pose=samplePose()
  const face=pose.people[0].face_keypoints_2d
  face.fill(0);face.splice(90,3,450,325,.8)
  const s=session(pose)
  const preview=s.previewFace(id)
  assert.equal(preview.patch.length,67)
  ok(s.addFace(id));assert.equal(s.document.people[0].parts.face[30].y,325)
  assert.equal(s.document.people[0].parts.face[30].confidence,.8)
  const after=s.document
  ok(s.calibrate(id,part,{pivot:{x:455,y:304},scale:140,baseline:{yaw:8,pitch:1,roll:-2}}))
  assert.equal(after,s.document)
  ok(s.reset());assert.deepEqual(writePose(s.document),pose)
  s.undo();assert.equal(s.document,after)
})
test('host-owned history keeps snapshots immutable; external replacement aborts live previews',()=>{
  const events=[]
  const s=session(undefined,{onCommit:event=>events.push(event)})
  ok(nod(s,13));assert.equal(s.canUndo,false)
  assert.throws(()=>{events[0].before.doc.people[0].parts.body[0].x=0})
  s.restore(events[0].before)
  assert.deepEqual(writePose(s.document),samplePose())
  s.begin(id,part);s.preview({angles:{pitch:12}})
  s.replace(session())
  assert.equal(s.commit().ok,false)
  assert.equal(events.length,1)
})
