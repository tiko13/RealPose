import test from 'node:test'
import assert from 'node:assert/strict'
import {toPoints} from '../examples/editor/detection.js'
import {createSession,readPose,writePose,loadProject,saveProject} from '../src/index.js'
import {samplePose} from '../examples/sample.js'

test('detection preserves aspect ratio, anatomical sides, optional features and gaps',()=>{
  const image={width:400,height:200},doc={width:800,height:800,layout:{}}
  const pose=Array.from({length:33},(_,i)=>({x:i/40,y:.5,visibility:.8}))
  pose[25].visibility=.1
  pose[28].y=1.1
  pose[12].y=.25
  const left=Array.from({length:21},()=>({x:.25,y:.75,visibility:0}))
  const face=Array.from({length:478},(_,i)=>({x:i/800,y:.5}))
  assert.equal(toPoints({},image,doc),null)
  const points=toPoints({pose,left,face},image,doc)
  assert.equal(points.body.length,18)
  assert.deepEqual(points.body[2],[240,300,.8])
  assert.deepEqual(points.body[1],[230,350,.8])
  assert.deepEqual(points.body[7],[200,500,1])
  assert.deepEqual(points.leftHand[0],points.body[7])
  assert.equal(points.rightHand,undefined)
  assert.equal(points.body[12],null)
  assert.equal(points.body[10],null)
  assert.equal(points.face.length,70)
  assert.deepEqual(points.face[68],[468,400,1])
  doc.layout.eyeAliases=true
  assert.deepEqual(toPoints({pose,face},image,doc).face.slice(68),points.body.slice(14,16))
})

test('one detected person is an independent undoable edit in the current layout and units',()=>{
  const s=createSession(readPose({people:[{}],canvas_width:900,canvas_height:1000},
    {topology:{id:'custom',keys:{body:'joints'}},coordinates:'normalized'}))
  const before=s.snapshot()
  assert.equal(s.add({body:[[3,5]]}).ok,false)
  assert.equal(s.snapshot(),before)
  const raw=samplePose().people[0].pose_keypoints_2d
  const body=Array.from({length:18},(_,i)=>raw.slice(3*i,3*i+3))
  const {id}=s.add({body})
  assert.equal(s.revision,1)
  assert.equal(s.document.people[0],before.doc.people[0])
  assert.ok(s.state(id,'body').rig)
  const pose=writePose(s.document)
  assert.equal(pose.people[1].joints[0],raw[0]/900)
  assert.equal(pose.people[1].joints[1],raw[1]/1000)
  s.undo()
  assert.equal(s.snapshot(),before)
  s.redo()
  const restored=loadProject(saveProject(s))
  assert.deepEqual(restored.warnings,[])
  assert.deepEqual(writePose(restored.session.document),pose)
})
