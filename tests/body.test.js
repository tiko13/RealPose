import test from 'node:test'
import assert from 'node:assert/strict'
import {fullBodyPose,samplePose} from '../examples/sample.js'
import {createSession,readPose,writePose,loadProject,saveProject,fitBody,projectBody,
  gesturePresets,expressionPresets} from '../src/index.js'

const id='person-1',zero={yaw:0,pitch:0,roll:0}
const fresh=(pose=fullBodyPose())=>createSession(readPose(pose,{topology:'openpose18',coordinates:'pixels'}),{frontal:true})
const parts=s=>s.document.people[0].parts
const state=s=>s.state(id,'body')
const ok=r=>assert.equal(r.ok,true,r.code)
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y)
const edit=(s,changes)=>ok(s.edit(id,'body',changes))
function reopen(s) {
  const {session,warnings}=loadProject(JSON.parse(JSON.stringify(saveProject(s))))
  assert.deepEqual(warnings,[])
  return session
}

test('body yaw shortens both spans, shifts the face and wrist in depth and resets exactly',()=>{
  const s=fresh(),initial=parts(s)
  const {rig}=fitBody(s.document,id)
  assert.equal(rig.segments.length,9)
  assert.equal(rig.points.length,13)
  const other=s.duplicate(id).id,copy=s.document.people[1]
  ok(s.visibility(id,{part:'body',index:9},false))
  for(let i=0;i<80;i++) edit(s,{angles:{yaw:i%2?60:-60}})
  const p=parts(s)
  for(const [a,b] of [[2,5],[8,11]]) near(p.body[b].x-p.body[a].x,(initial.body[b].x-initial.body[a].x)/2)
  assert.ok(p.body[0].x>p.body[1].x)
  assert.equal(p.body[9].visible,false)
  assert.equal(p.body[9].confidence,initial.body[9].confidence)
  assert.equal(s.document.people[1],copy)
  assert.equal(s.state(other,'body').angles.yaw,0)
  for(const [part,i] of [['leftHand',7],['rightHand',4]]) near(p[part][0].x,p.body[i].x)
  const restored=reopen(s)
  edit(restored,{angles:zero})
  assert.deepEqual(writePose(restored.document).people[0],fullBodyPose().people[0])
})

test('compound rotations keep all 3D bone lengths and isolated segments keep their pivots',()=>{
  const s=fresh(),before=parts(s)
  const {rig}=state(s)
  const segments=Object.fromEntries(rig.segments.map(k=>[k,{yaw:32,pitch:-28,roll:19}]))
  const pose=projectBody(rig,{yaw:-18,pitch:24,roll:-13},s.document,segments,true)
  ok(pose)
  const rest=[]
  for(const p of rig.points) rest[p.ref.index]=p.local
  const length=(points,a,b)=>Math.hypot(...points[a].map((x,i)=>x-points[b][i]))
  for(const i of [2,5,8,11]) for(const j of [i,i+1]) near(length(pose.positions,j,j+1),length(rest,j,j+1))
  edit(s,{segments:{leftShin:{pitch:40}}})
  assert.notEqual(parts(s).body[13].y,before.body[13].y)
  before.body.forEach((v,i)=>{if(i!==13) assert.equal(parts(s).body[i],v)})
  ok(s.undo())
  edit(s,{segments:{torso:{yaw:30}}})
  assert.deepEqual(parts(s).body.slice(8,14),before.body.slice(8,14))
  assert.notDeepEqual(parts(s).face,before.face)
  ok(s.undo())
  edit(s,{segments:{rightArm:{yaw:18},rightForearm:{pitch:22}}})
  const after=parts(s)
  assert.equal(after.body[2],before.body[2])
  assert.equal(after.leftHand,before.leftHand)
  assert.equal(after.face,before.face)
  assert.notDeepEqual(after.rightHand,before.rightHand)
  near(after.rightHand[0].x,after.body[4].x)
  near(after.rightHand[0].y,after.body[4].y)
})

test('local edits, body, torso and limb controls compose in either order through mirror and reload',()=>{
  const a=fresh(),b=fresh()
  function local(s) {
    ok(s.edit(id,'head',{angles:{yaw:-10},expression:expressionPresets.Smile}))
    ok(s.edit(id,'leftHand',{gesture:gesturePresets.Fist,angles:{pitch:9}}))
  }
  const root={angles:{yaw:-16,pitch:7}},arm={segments:{leftArm:{roll:-18},leftForearm:{yaw:-20},torso:{yaw:14}}}
  local(a);edit(a,arm);edit(a,root)
  edit(b,root);edit(b,arm);local(b)
  assert.deepEqual(writePose(a.document),writePose(b.document))
  ok(a.mirror(id))
  ok(a.crop(0,0,450,950,.5))
  const restored=reopen(a)
  assert.deepEqual(state(restored).segments,state(a).segments)
  for(const s of [a,restored]) {
    edit(s,{segments:{leftArm:{pitch:12}}})
    assert.equal(state(s).segments.leftArm.roll,-18)
    assert.equal(s.state(id,'leftHand').gesture.preset,'Fist')
    assert.equal(s.state(id,'head').expression.smileLeft,1)
  }
  assert.deepEqual(writePose(a.document),writePose(restored.document))
  const project=saveProject(a)
  project.editsByPerson[id].body.bindings.head.matrix[0]=42
  const fallback=loadProject(project)
  assert.ok(fallback.warnings.length)
  assert.deepEqual(writePose(fallback.session.document),project.currentPose)
})

test('invalid previews are atomic, bounds include hands, and outside edits reopen',()=>{
  const s=fresh(),base=s.snapshot()
  ok(s.begin(id,'body'))
  ok(s.preview({angles:{yaw:18}}))
  const valid=s.document
  assert.equal(s.preview({angles:{yaw:NaN}}).code,'INVALID_ANGLES')
  assert.equal(s.preview({segments:{leftShin:{pitch:95}}}).code,'ANGLE_LIMIT')
  assert.equal(s.preview({segments:{leftFoot:{pitch:10}}}).code,'INVALID_CONTROL')
  assert.equal(s.preview({gesture:{curl:1}}).code,'INVALID_CONTROL')
  assert.equal(s.preview({angles:{roll:90}}).code,'OUT_OF_BOUNDS')
  assert.equal(s.document,valid)
  ok(s.cancel());assert.equal(s.snapshot(),base)
  const turn={segments:{rightForearm:{roll:-15}}}
  const blocked=s.edit(id,'body',turn)
  assert.equal(blocked.refs[0].part,'rightHand')
  edit(s,{...turn,allowOutside:true})
  const restored=reopen(s)
  edit(restored,{segments:{rightForearm:zero}})
  assert.deepEqual(writePose(restored.document),fullBodyPose())
  ok(s.undo());assert.equal(s.snapshot(),base)
  ok(s.redo());assert.equal(state(s).segments.rightForearm.roll,-15)
})

test('legacy and partial poses tolerate missing chains, loose hands and manual edits',()=>{
  const raw=samplePose()
  raw.people[0].hand_left_keypoints_2d.splice(3,60,...Array(60).fill(0))
  const s=fresh(raw),legacy=saveProject(s)
  delete legacy.editsByPerson[id].body
  const loaded=loadProject(legacy)
  assert.deepEqual(loaded.warnings,[])
  assert.equal(state(loaded.session).segments.leftShin,undefined)
  assert.equal(s.state(id,'leftHand').rig,null)
  edit(s,{angles:{yaw:22}})
  near(parts(s).leftHand[0].x,parts(s).body[7].x)
  const r=reopen(s)
  edit(r,{angles:zero})
  assert.deepEqual(writePose(r.document),raw)
  ok(s.move(id,{part:'body',index:8},300,900))
  assert.deepEqual(state(s).angles,zero)
  edit(s,{angles:{yaw:12}})
  edit(s,{angles:zero})
  assert.equal(parts(s).body[8].y,900)
  assert.equal(parts(s).body[9].present,false)
  const empty=fresh({canvas_width:500,canvas_height:500,people:[{}]})
  assert.equal(empty.edit(id,'body',{angles:{roll:5}}).code,'UNAVAILABLE')
})

test('a cropped ankle does not lock the opposite arm, even with one hip missing',()=>{
  const s=fresh()
  ok(s.erase(id,{part:'body',index:11}))
  assert.deepEqual(state(s).rig.pivot,{x:318,y:959})
  edit(s,{segments:{rightShin:{roll:90}},allowOutside:true})
  const ankle=parts(s).body[10]
  assert.ok(ankle.x<0)
  edit(s,{segments:{leftArm:{roll:-5}}})
  assert.equal(parts(s).body[10],ankle)
  assert.equal(state(reopen(s)).segments.leftArm.roll,-5)
})

test('pose size previews scale all parts together, preserving controls and the other person',()=>{
  const s=fresh()
  const other=s.duplicate(id).id
  edit(s,{angles:{yaw:20},segments:{leftForearm:{roll:12}},allowOutside:true})
  ok(s.visibility(id,{part:'body',index:9},false))
  const before=s.document,original=parts(s)
  const points=p=>Object.values(p).flat().filter(q=>q.present)
  const extent=p=>{
    const span=axis=>Math.max(...points(p).map(q=>q[axis]))-Math.min(...points(p).map(q=>q[axis]))
    return Math.max(span('x')/before.width,span('y')/before.height)
  }
  ok(s.begin(id,'body'))
  ok(s.preview({size:{percent:60}}))
  near(extent(parts(s)),.6)
  ok(s.preview({size:{percent:40}}))
  near(extent(parts(s)),.4)
  const scaled=parts(s)
  ok(s.cancel())
  assert.equal(s.document,before)
  edit(s,{size:{percent:40}})
  assert.deepEqual(parts(s),scaled)
  const ratio=.4/extent(original)
  for(const [i,p] of points(original).entries()) for(const axis of ['x','y'])
    near(points(scaled)[i][axis]-scaled.body[1][axis],ratio*(p[axis]-original.body[1][axis]))
  assert.equal(scaled.body[9].visible,false)
  assert.equal(s.document.people.find(p=>p.id===other),before.people[1])
  const restored=reopen(s)
  assert.equal(state(restored).angles.yaw,20)
  assert.equal(state(restored).segments.leftForearm.roll,12)
  ok(s.undo())
  assert.equal(s.document,before)
  assert.equal(s.edit(id,'body',{size:{percent:0}}).code,'INVALID_CONTROL')
  assert.equal(s.edit(id,'body',{size:{percent:120}}).code,'OUT_OF_BOUNDS')
  edit(s,{size:{percent:120},allowOutside:true})
  near(extent(parts(s)),1.2)
  edit(s,{size:{percent:100}})
  near(extent(parts(s)),1)
})
