import test from 'node:test'
import assert from 'node:assert/strict'
import {createSession,readPose,bodyPresets,expressionPresets,gesturePresets,loadProject,saveProject,
  presetFromPerson,writePose} from '../src/index.js'
import {fullBodyPose} from '../examples/sample.js'
import {toPoints,detectedParts} from '../examples/editor/detection.js'

const id='person-1'
const fresh=(raw=fullBodyPose())=>createSession(readPose(raw,{topology:'openpose18',coordinates:'pixels'}),{frontal:true})
const parts=s=>s.document.people[0].parts
const ok=r=>assert.equal(r.ok,true,r.code)
const expression={controls:expressionPresets.Wink}
const leftHand={controls:gesturePresets.Point}
const rightHand={controls:gesturePresets.Fist}
const combined={body:bodyPresets.Wave,expression,leftHand,rightHand}
function reopen(s) {
  const {session,warnings}=loadProject(JSON.parse(JSON.stringify(saveProject(s))))
  assert.deepEqual(warnings,[])
  assert.deepEqual(writePose(session.document),writePose(s.document))
}

test('preview is isolated and all 15 subsets commit atomically and round-trip',()=>{
  for(let mask=1;mask<16;mask++) {
    const s=fresh(),other=s.duplicate(id).id,initial=s.snapshot(),before=parts(s)
    const mix=Object.fromEntries(Object.entries(combined).filter((_,i)=>mask&(1<<i)))
    const preview=s.previewPreset(id,mix)
    ok(preview)
    assert.equal(s.snapshot(),initial)
    assert.equal(s.revision,1)
    ok(s.applyPreset(id,mix))
    assert.equal(s.revision,2)
    assert.deepEqual(s.document,preview.document)
    assert.equal(s.document.people[1],initial.doc.people[1])
    assert.equal(s.state(other,'head'),initial.models[other].head)
    if(!mix.body) {
      assert.equal(parts(s).body,before.body)
      for(const key of ['face','leftHand','rightHand']) if(!mix[key==='face'?'expression':key])
        assert.equal(parts(s)[key],before[key])
    }
    assert.equal(s.state(id,'head').expression.blinkRight,mix.expression?1:0)
    assert.equal(s.state(id,'leftHand').gesture.preset,mix.leftHand?'Point':null)
    assert.equal(s.state(id,'rightHand').gesture.preset,mix.rightHand?'Fist':null)
    reopen(s)
    s.undo()
    assert.equal(s.snapshot(),initial)
    s.redo()
    assert.deepEqual(s.document,preview.document)
  }
})

test('body presets carry the existing editable children, fit the canvas and accept new rotations',()=>{
  for(const body of Object.values(bodyPresets)) {
    const s=fresh()
    ok(s.edit(id,'head',{angles:{yaw:8},expression:expression.controls}))
    ok(s.edit(id,'leftHand',{gesture:leftHand.controls}))
    ok(s.edit(id,'body',{segments:{leftArm:{roll:12}}}))
    ok(s.applyPreset(id,{body}))
    assert.equal(s.state(id,'head').angles.yaw,8)
    assert.equal(s.state(id,'head').expression.blinkRight,1)
    assert.equal(s.state(id,'leftHand').gesture.preset,'Point')
    const p=parts(s)
    for(const [side,i] of [['leftHand',7],['rightHand',4]]) {
      assert.ok(Math.hypot(p[side][0].x-p.body[i].x,p[side][0].y-p.body[i].y)<1e-8)
    }
    for(const point of Object.values(p).flat()) assert.ok(point.x>=0&&point.x<=900&&point.y>=0&&point.y<=1900)
    ok(s.edit(id,'body',{angles:{yaw:2}}))
    reopen(s)
  }
})

test('blank drawings can take isolated features, a later skeleton or a complete preset',()=>{
  const raw={people:[{}],canvas_width:600,canvas_height:800}
  const s=fresh(raw)
  ok(s.applyPreset(id,{leftHand}))
  assert.equal(parts(s).body.length,0)
  assert.equal(parts(s).rightHand.length,0)
  assert.equal(parts(s).face.length,0)
  ok(s.applyPreset(id,{expression}))
  assert.equal(parts(s).face.length,68)
  ok(s.applyPreset(id,{body:bodyPresets.Standing}))
  assert.ok(Math.abs(parts(s).body[7].x-parts(s).leftHand[0].x)<1e-8)
  assert.ok(parts(s).body.every(p=>p.present))
  assert.equal(s.state(id,'head').expression.blinkRight,1)
  assert.ok(parts(s).face[8].y<parts(s).body[1].y)
  reopen(s)
  const other=fresh(raw)
  ok(other.applyPreset(id,combined))
  assert.equal(parts(other).body.length,18)
  assert.equal(parts(other).rightHand.length,21)
  reopen(other)
})

test('captured controls are reusable and flattened photo shapes align to mirrored targets',()=>{
  const source=fresh()
  ok(source.applyPreset(id,combined))
  const captured=JSON.parse(JSON.stringify(source.capturePreset(id)))
  const target=fresh()
  ok(target.applyPreset(id,{expression:captured.expression,rightHand:captured.rightHand}))
  assert.deepEqual(target.state(id,'head').expression,expression.controls)
  assert.deepEqual(target.state(id,'rightHand').gesture,rightHand.controls)
  const shapes=presetFromPerson(source.document.people[0])
  ok(target.mirror(id))
  const before=parts(target)
  ok(target.applyPreset(id,{expression:shapes.expression,leftHand:shapes.leftHand}))
  const after=parts(target)
  assert.equal(after.body,before.body)
  assert.equal(after.rightHand,before.rightHand)
  assert.equal(after.face[30],before.face[30])
  assert.ok(after.face[51].y>after.face[36].y)
  assert.ok(Math.abs(after.face[37].y-after.face[41].y)<1e-8)
  assert.equal(after.leftHand[0],before.leftHand[0])
  assert.notDeepEqual(after.leftHand[20],before.leftHand[20])
  reopen(target)
})

test('invalid inputs never leave partial body and expression changes or affect history',()=>{
  const s=fresh(),before=s.snapshot()
  for(const invalid of [{},{body:[]},{expression:{points:[]}}, {leftHand:{controls:{curl:2}}},
    {...combined,rightHand:{controls:{preset:'missing'}}},{body:bodyPresets.Wave,extra:1}]) {
    assert.equal(s.previewPreset(id,invalid).ok,false)
    assert.equal(s.applyPreset(id,invalid).ok,false)
    assert.equal(s.snapshot(),before)
    assert.equal(s.canUndo,false)
  }
})

test('close-up detections map without requiring a body or adding another person',()=>{
  const image={width:400,height:400},doc={...image,layout:{}}
  const hand=Array.from({length:21},(_,i)=>({x:.25,y:.75-i*.02}))
  const hands=detectedParts({landmarks:[hand],handedness:[[{categoryName:'Right'}]]},'hands')
  const fingers=toPoints(hands,image,doc)
  assert.deepEqual(fingers.leftHand[0],[100,300,1])
  assert.equal(fingers.rightHand,undefined)
  const mesh=Array.from({length:478},(_,i)=>({x:i/500,y:.5}))
  const face=toPoints(detectedParts({faceLandmarks:[mesh]},'face'),image,doc)
  assert.equal(face.face.length,70)
  assert.ok(face.body.every(v=>v===null))
})

test('complete preset isolates the selected rig and replaces only the destination person',()=>{
  const s=fresh()
  ok(s.duplicate(id))
  ok(s.edit(id,'body',{angles:{yaw:15}}))
  const project=saveProject(s.isolate(id))
  assert.equal(project.currentPose.people.length,1)
  assert.equal(project.originalPose.people.length,1)
  const {session,warnings}=loadProject(project)
  assert.deepEqual(warnings,[])
  const dest=fresh()
  ok(dest.duplicate(id))
  const before=dest.document
  ok(dest.applyPerson('person-2',session))
  assert.equal(dest.state('person-2','body').angles.yaw,15)
  assert.deepEqual(dest.document.people[0],before.people[0])
  reopen(dest)
  ok(dest.undo())
  assert.deepEqual(dest.document,before)
})

test('limb preview holds bone lengths, carries fingers and is one undo step',()=>{
  const s=fresh(),before=s.document
  const bones=()=>[3,4].map(i=>{
    const a=parts(s).body[i-1],b=parts(s).body[i]
    return Math.hypot(a.x-b.x,a.y-b.y)
  })
  const a=bones(),wrist=parts(s).body[4],tip=parts(s).rightHand[8]
  ok(s.begin(id,'person'))
  const reach={ref:{part:'body',index:4},x:wrist.x+8,y:wrist.y-10}
  ok(s.preview({reach}))
  ok(s.preview({reach:{...reach,x:wrist.x+12}}))
  ok(s.commit())
  bones().forEach((value,i)=>assert.ok(Math.abs(value-a[i])<1e-6))
  assert.ok(Math.abs(parts(s).rightHand[8].x-tip.x-parts(s).body[4].x+wrist.x)<1e-6)
  reopen(s)
  ok(s.undo())
  assert.deepEqual(s.document,before)
})
