import test from 'node:test'
import assert from 'node:assert/strict'
import {readPose,writePose} from '../src/adapters/index.js'
import {createSession} from '../src/session/session.js'
import {saveProject,loadProject} from '../src/session/project.js'
import {createHand} from '../src/hand/index.js'
import {gesturePresets,gestureTarget} from '../src/gesture/index.js'

const id='R', part='rightHand', other='leftHand'
const angles={yaw:23,pitch:-16,roll:15}
const gesture=gesturePresets['V sign']
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' vs '+y)
const ok=result=>assert.equal(result.ok,true,JSON.stringify(result))
const points=s=>s.document.people[0].parts
const coord=p=>[p.x,p.y]
function rigged(missing=[]) {
  const body=Array(54).fill(0)
  body.splice(9,6,350,610,1,310,515,.83)
  body.splice(18,6,650,610,1,690,515,.9)
  const hand=(side,x)=>createHand(side,{x,y:520},80)
    .flatMap(({ref,x,y})=>[x,y,side===part&&missing.includes(ref.index)?0:.75])
  const raw={canvas_width:1000,canvas_height:1000,people:[{id,pose_keypoints_2d:body,
    hand_right_keypoints_2d:hand(part,300),hand_left_keypoints_2d:hand(other,700)}]}
  return createSession(readPose(raw,{topology:'openpose18',coordinates:'pixels'}))
}

test('wrist motion and forearm rotation commute with gesture + orientation and preserve measured offsets',()=>{
  const a=rigged(), b=rigged(), initial=points(a)
  const move=s=>s.move(id,{part:'body',index:4},330,490)
  const rotate=s=>s.rotateForearm(id,part,28)
  ok(a.edit(id,part,{gesture}))
  ok(a.edit(id,part,{angles}))
  ok(move(a))
  const moved=points(a)
  assert.deepEqual(coord(moved[part][0]),[320,495])
  assert.deepEqual(moved[other],initial[other])
  assert.equal(moved.body[4].confidence,.83)
  ok(rotate(a))
  ok(move(b))
  ok(rotate(b))
  ok(b.edit(id,part,{angles}))
  ok(b.edit(id,part,{gesture}))
  assert.deepEqual(writePose(a.document),writePose(b.document))
  const {rightHand,body}=points(a)
  near(Math.hypot(rightHand[0].x-body[4].x,rightHand[0].y-body[4].y),Math.hypot(10,5))
  assert.deepEqual(points(a)[other],initial[other])
  ok(a.transform(id,[1,0,0,1,12,-3],part))
  near(points(a)[part][0].x,rightHand[0].x+12)
  near(points(a)[part][0].y,rightHand[0].y-3)
  assert.deepEqual(points(a).body,body)
  ok(a.undo())
  assert.deepEqual(writePose(a.document),writePose(b.document))
})

test('double mirror, preset undo, canceled target and manual rebase operate on one hand at a time',()=>{
  const s=rigged()
  ok(s.edit(id,part,{angles}))
  const turned=s.document
  ok(s.edit(id,part,{gesture:gesturePresets.Pinch}))
  const pinching=s.document
  ok(s.undo())
  assert.deepEqual(s.document,turned)
  ok(s.redo())
  assert.deepEqual(s.document,pinching)
  ok(s.mirror(id))
  ok(s.mirror(id))
  assert.deepEqual(writePose(s.document),writePose(pinching))
  const state=s.state(id,part), opposite=s.state(id,other)
  const target=gestureTarget(state.rig,state.angles,state.gesture,4,{x:300,y:400})
  ok(s.begin(id,part))
  ok(s.preview({gesture:target}))
  s.cancel()
  assert.deepEqual(s.state(id,part),state)
  ok(s.move(id,{part,index:8},355,431))
  assert.equal(s.state(id,part).gesture.preset,null)
  assert.equal(s.state(id,part).angles.yaw,0)
  assert.equal(s.state(id,other),opposite)
  ok(s.undo())
  assert.deepEqual(s.state(id,part),state)
})

test('placing and repairing a partially rotated hand is explicit, undoable and atomic',()=>{
  const s=rigged([0,8])
  assert.equal(s.state(id,part).rig.chains[1].locked,true)
  ok(s.edit(id,part,{angles:{roll:12}}))
  const before=s.document
  const preview=s.previewHand(id,part)
  ok(preview)
  assert.deepEqual(preview.patch.map(p=>p.ref.index),[0,8])
  assert.equal(s.document,before)
  ok(s.addHand(id,part))
  assert.equal(s.state(id,part).rig.chains[1].locked,false)
  for (const {ref,x,y} of preview.patch) assert.deepEqual(coord(points(s)[part][ref.index]),[x,y])
  assert.deepEqual(points(s)[part][7],before.people[0].parts[part][7])
  ok(s.undo())
  assert.deepEqual(s.document,before)
  const empty=rigged(Array.from({length:21},(_,i)=>i))
  assert.equal(empty.state(id,part).rig,null)
  assert.equal(empty.addHand(id,part,{scale:800}).code,'OUT_OF_BOUNDS')
  assert.equal(empty.canUndo,false)
  ok(empty.addHand(id,part,{scale:50}))
  assert.equal(points(empty)[part].filter(p=>p.present).length,21)
  assert.deepEqual(coord(points(empty)[part][0]),coord(points(empty).body[4]))
  ok(empty.undo())
  assert.equal(empty.state(id,part).rig,null)
})

test('repair follows the reflected, scaled and rotated parent, including the wrist offset',()=>{
  const normal=rigged([8]), reflected=rigged([8])
  for(const s of [normal,reflected]){
    ok(s.edit(id,part,{angles}))
    ok(s.transform(id,[.8,0,0,.8,45,22],part))
    ok(s.rotateForearm(id,part,12))
  }
  ok(reflected.mirror(id))
  const a=normal.previewHand(id,part), b=reflected.previewHand(id,part)
  ok(a);ok(b)
  assert.equal(a.patch.length,1)
  near(a.patch[0].x,1000-b.patch[0].x)
  near(a.patch[0].y,b.patch[0].y)
  ok(reflected.addHand(id,part))
  assert.equal(reflected.state(id,part).rig.mirror,true)
  ok(reflected.edit(id,part,{gesture:gesturePresets.Open}))
  assert.ok(points(reflected)[part][4].x<points(reflected)[part][0].x)
})

test('project reload restores targets, controls, parent pose, derived hand frames and lengths',()=>{
  const s=rigged()
  ok(s.calibrate(id,part,{facing:'back',bendDirection:-1,curlCurve:[58,84,54]}))
  ok(s.rotateForearm(id,part,-13))
  ok(s.mirror(id))
  ok(s.edit(id,part,{angles,gesture:{...gesture,ring1:15,intensity:.67}}))
  const p=points(s)[part][8], state=s.state(id,part)
  const target=gestureTarget(state.rig,angles,state.gesture,8,{x:p.x-12,y:p.y+6})
  ok(s.edit(id,part,{gesture:target}))
  const project=JSON.parse(JSON.stringify(saveProject(s)))
  const {session,warnings}=loadProject(project)
  assert.deepEqual(warnings,[])
  assert.deepEqual(writePose(session.document),writePose(s.document))
  for(const key of ['angles','gesture','rig']){
    assert.deepEqual(JSON.parse(JSON.stringify(session.state(id,part)[key])),
      JSON.parse(JSON.stringify(s.state(id,part)[key])))
  }
  project.editsByPerson[id][part].rig.chains[1].lengths[0]*=2
  const fallback=loadProject(project)
  assert.ok(fallback.warnings.length)
  assert.deepEqual(writePose(fallback.session.document),writePose(s.document))
  assert.equal(fallback.session.state(id,part).gesture.preset,null)
})
