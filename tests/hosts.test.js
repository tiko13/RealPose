import test from 'node:test'
import assert from 'node:assert/strict'
import {applyReference,sceneDraft,guideBounds} from '../src/hosts/index.js'
import {createSession,readPose,saveProject,loadProject,writePose} from '../src/index.js'
import {samplePose} from '../examples/sample.js'
const fresh=()=>createSession(readPose(samplePose(),{topology:'openpose18',coordinates:'pixels'}),{frontal:true})
const turn=(s,yaw)=>assert.ok(s.edit('person-1','head',{angles:{yaw}}).ok)
test('reference checks destination and revision on both sides of staging; draft survives failure',async()=>{
  const s=fresh()
  let open=true,published=null,discarded=0
  const host={current:()=>open,render:async doc=>new Blob([JSON.stringify(writePose(doc,{flattenVisibility:true}))],{type:'image/png'}),
    async stage(value){
      await new Promise(resolve=>setTimeout(resolve,5))
      return {commit(){published=value;return true},discard(){discarded++}}
    }}
  turn(s,13)
  await assert.rejects(applyReference(s,{...host,stage:async()=>{throw Error('Storage unavailable')}}),/Storage unavailable/)
  assert.equal(published,null)
  await assert.rejects(applyReference(s,{...host,stage:async v=>{open=false;return host.stage(v)}}),/STALE_DESTINATION/)
  open=true
  await assert.rejects(applyReference(s,{...host,stage:async v=>{turn(s,20);return host.stage(v)}}),/STALE_DESTINATION/)
  assert.equal(discarded,2)
  assert.equal(published,null)
  assert.equal(await applyReference(s,host),2)
  assert.equal(published.revision,s.revision)
  assert.deepEqual(JSON.parse(await published.png.text()),published.pose)
  assert.deepEqual(published.project.currentPose,writePose(s.document))
  assert.equal(published.pose.people[0].pose_keypoints_2d[53],0)
  assert.equal(published.project.currentPose.people[0].pose_keypoints_2d[53],1)
  assert.equal(loadProject(published.project).session.state('person-1','head').angles.yaw,20)
})
test('nested apply is provisional, cancel discards, placement applied exactly once and stale drafts fail',()=>{
  const p=saveProject(fresh())
  const original=[{id:'one',project:p,placement:[.5,0,0,.5,20,30]},{id:'two',project:p,placement:[.5,0,0,.5,490,30]}]
  const scene=sceneDraft(original)
  const first=scene.edit('one'),stale=scene.edit('one')
  turn(first.session,14)
  first.apply()
  assert.throws(()=>stale.apply(),/STALE_DESTINATION/)
  const flat=scene.flatten(1000,600)
  const nose=first.session.document.people[0].parts.body[0]
  assert.equal(flat.people[0].pose_keypoints_2d[0],nose.x*.5+20)
  assert.equal(flat.people[1].pose_keypoints_2d[0],450*.5+490)
  assert.equal('project' in flat.people[0],false)
  scene.cancel()
  assert.throws(()=>scene.apply(),/CLOSED_DRAFT/)
  const retry=sceneDraft(original)
  const second=retry.edit('one')
  assert.equal(second.session.state('person-1','head').angles.yaw,0)
  turn(second.session,21);second.apply()
  assert.equal(loadProject(retry.apply()[0].project).session.state('person-1','head').angles.yaw,21)
})
test('mask bounds account for all landmarks including tips',()=>{
  const s=fresh()
  const b=guideBounds(s.document,'person-1',4)
  assert.ok(b.x<50 && b.x+b.width>850)
  assert.ok(b.y<220&&b.y+b.height>959)
})
