import test from 'node:test'
import assert from 'node:assert/strict'
import {handTemplate,fitHand,createHand,repairHand,projectHand} from '../src/hand/index.js'
import {gestureControls,gestureTarget,gesturePresets,resetGesture,solveGesture} from '../src/gesture/index.js'
import {rotation,mulVec} from '../src/core/index.js'
import {forward,canonical,collision} from '../src/gesture/kinematics.js'

const zero={yaw:0,pitch:0,roll:0}, mixed={yaw:22,pitch:-18,roll:72}
const bounds={width:1000,height:1000}
const pivot={x:510,y:540}
const scale=120
const part='rightHand'
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const close=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
const point=(x,y)=>({x,y,visible:true,confidence:1,present:true})
const get=(patch,i)=>patch.find(p=>p.ref.index===i)
function fixture(side=part,mirror=false,facing='palm') {
  const hand=createHand(side,pivot,scale,mirror,facing).map(({x,y})=>point(x,y))
  const body=Array.from({length:18},()=>({...point(0,0),present:false}))
  body[side==='leftHand'?7:4]=point(pivot.x-15,pivot.y+2)
  const doc={...bounds,topology:'openpose18',people:[{id:'p',parts:{body,[side]:hand}}]}
  return {doc,hand,body}
}
const fitted=(doc,side=part,opts={})=>fitHand(doc,'p',side,opts).rig
function checkLengths(rig,sol) {
  assert.equal(sol.code,undefined)
  for(const chain of rig.chains) {
    if(chain.locked) continue
    const base=chain.base
    for(let i=0;i<3;i++) close(distance(sol.local[base+i],sol.local[base+i+1]),chain.lengths[i])
    assert.deepEqual(sol.local[base],get(rig.points,base).local)
    const q=sol.angles[(base-1)/4]
    q.forEach((v,j)=>assert.ok(v>=chain.limits[j][0] && v<=chain.limits[j][1]))
  }
}

test('right and left hand gestures retain the wrist, palm, thumb parity and all segment lengths',()=>{
  for (const side of ['rightHand','leftHand']) for(const facing of ['palm','back']) for(const mirror of [true,false]){
    const {doc,hand}=fixture(side,mirror,facing)
    const before=structuredClone(doc)
    const rig=fitted(doc,side,{facing})
    assert.equal(rig.quality,'full')
    assert.equal(rig.mirror,mirror)
    assert.equal(rig.parity,Math.sign(hand[4].x-hand[0].x))
    for(const g of Object.values(gesturePresets)){
      const solved=solveGesture(rig,g)
      checkLengths(rig,solved)
      if(g.preset==='Pinch') assert.ok(distance(solved.local[4],solved.local[8])<rig.palmWidth*.02)
      if(g.preset==='Thumbs up') {
        const [x,y]=solved.local[4]
        assert.ok(y-Math.max(...solved.local.slice(5).map(v=>v[1]))>.12)
        assert.ok((x-solved.local[5][0])*rig.parity>.32)
      }
      const preview=projectHand(rig,mixed,doc,g)
      assert.equal(preview.ok,true)
      assert.deepEqual(preview.patch[0],{ref:{part:side,index:0},...pivot})
      assert.equal(preview.patch.length,21)
      assert.ok(preview.patch.every(p=>p.ref.part===side))
    }
    assert.deepEqual(doc,before)
  }
})

test('Rz(-roll) Ry(yaw) Rx(pitch) signs for both sides, unwrapped roll, immutable local distances',()=>{
  for(const side of ['rightHand','leftHand']){
    const {doc}=fixture(side), rig=fitted(doc,side)
    const at=a=>projectHand(rig,{...zero,...a},bounds).patch
    const p=at({yaw:30})[5],q=at({pitch:30})[9]
    const sign=side===part?1:-1
    close(p.x,pivot.x+scale*(sign*.32*Math.sqrt(.75)+.025*.5))
    close(q.y,pivot.y-scale*(Math.sqrt(.75)-.065*.5))
    close(at({roll:810})[9].x,pivot.x+scale)
    for(const a of [-30,-15,0,15,30]) for(const b of [-30,30]){
      const angles={yaw:a,pitch:b,roll:23}
      const R=rotation(angles)
      const local=rig.points.map(p=>p.local)
      const rotated=local.map(p=>mulVec(R,p))
      for(let i=0;i<21;i++) for(let j=i+1;j<21;j++) {
        close(distance(local[i],local[j]),distance(rotated[i],rotated[j]))
      }
    }
    const snapshot=structuredClone(rig)
    for(let i=0;i<1000;i++) projectHand(rig,i%2?mixed:zero,bounds)
    assert.deepEqual(rig,snapshot)
    assert.deepEqual(at({}),rig.points.map(({ref,x,y})=>({ref,x,y})))
    assert.deepEqual(projectHand(rig,zero,bounds,resetGesture).patch,at({}))
  }
})

test('fit an independently rotated shallow palm, keeping noisy fingertips out of calibration',()=>{
  const {doc,hand}=fixture()
  const rad=Math.PI/180
  for(const yaw of [-22,18]) for(const pitch of [-15,10]){
    const u=yaw*rad,v=pitch*rad,w=-35*rad
    handTemplate.forEach(([x,y,z],i)=>{
      const a=x*Math.cos(u)+Math.sin(u)*(y*Math.sin(v)+z*Math.cos(v))
      const b=y*Math.cos(v)-z*Math.sin(v)
      hand[i].x=pivot.x+scale*(a*Math.cos(w)+b*Math.sin(w))
      hand[i].y=pivot.y-scale*(b*Math.cos(w)-a*Math.sin(w))
    })
    hand[4].x+=20
    hand[20].y-=15
    const rig=fitted(doc)
    close(rig.baseline.yaw,yaw,.11)
    close(rig.baseline.pitch,pitch,.11)
    close(rig.baseline.roll,-35,.11)
    close(rig.scale,scale,.1)
    const preview=projectHand(rig,zero,doc)
    assert.deepEqual(preview.patch.map(({x,y})=>[x,y]),hand.map(({x,y})=>[x,y]))
    for(const chain of rig.chains) {
      forward(chain,chain.rest).forEach((xyz,j)=>{
        close(distance(canonical(rig,xyz),rig.points[chain.base+j].local),0)
      })
    }
  }
})

test('a virtual wrist stays missing, arbitrary pivot works, incomplete chains lock and preview repair',()=>{
  const {doc,body,hand}=fixture()
  hand[0].present=hand[7].present=false
  const rig=fitted(doc)
  assert.equal(rig.points.length,19)
  assert.deepEqual(rig.pivot,{x:body[4].x,y:body[4].y})
  assert.ok(rig.chains[1].locked)
  assert.equal(gestureControls(rig).find(c=>c.key==='index').disabled,true)
  assert.equal(projectHand(rig,zero,bounds,gesturePresets.Pinch).code,'INCOMPLETE_PINCH')
  const fist=projectHand(rig,zero,bounds,gesturePresets.Fist)
  assert.equal(get(fist.patch,8).x,hand[8].x)
  assert.equal(get(fist.patch,7),undefined)
  assert.equal(get(fist.patch,0),undefined)
  assert.deepEqual(repairHand(rig).map(p=>p.ref.index),[0,7])
  assert.equal(repairHand(rig,true).length,21)
  body[4].present=false
  assert.equal(fitted(doc),null)
  assert.deepEqual(fitted(doc,part,{pivot}).pivot,pivot)
  hand.forEach(p=>p.present=false)
  assert.equal(fitted(doc),null)
})

test('edge-on palm, dropped knuckles, visibility and confidence preserve safe fallback',()=>{
  const {doc,hand}=fixture()
  hand.forEach(p=>p.x=pivot.x)
  const flat=fitted(doc)
  assert.equal(flat.quality,'rollOnly')
  assert.equal(projectHand(flat,mixed,doc).code,'ANGLE_LIMIT')
  assert.equal(projectHand(flat,{...zero,roll:90},doc).ok,true)
  const confirmed=fitted(doc,part,{confirmed:true})
  assert.equal(projectHand(confirmed,mixed,doc).ok,true)
  hand.forEach(p=>p.y=pivot.y)
  assert.equal(fitted(doc),null)
  const cropped=fixture()
  cropped.hand[5].confidence=.01
  cropped.hand[9].visible=false
  const partial=fitted(cropped.doc)
  assert.equal(partial.quality,'rollOnly')
  assert.equal(partial.points.length,21)
})

test('preset interpolation, editable joint overrides, and extension from an imported fist',()=>{
  const {doc,hand}=fixture(),rig=fitted(doc)
  for(const gesture of Object.values(gesturePresets)){
    const start=solveGesture(rig,{...gesture,intensity:0})
    const end=solveGesture(rig,gesture)
    const mid=solveGesture(rig,{...gesture,intensity:.5})
    mid.angles.forEach((q,i)=>q.forEach((v,j)=>close(v,(start.angles[i][j]+end.angles[i][j])/2)))
    checkLengths(rig,mid)
    const first=projectHand(rig,mixed,doc,gesture)
    projectHand(rig,zero,doc,gesture)
    projectHand(rig,mixed,doc)
    assert.deepEqual(first,projectHand(rig,mixed,doc,gesture))
    const combo=solveGesture(rig,{...gesture,curl:.75,little:-1,index1:-35,thumb2:13,spread:.8,opposition:-.6})
    checkLengths(rig,combo)
  }
  const fist=projectHand(rig,zero,doc,gesturePresets.Fist)
  fist.patch.forEach(({x,y},i)=>{ hand[i].x=x; hand[i].y=y })
  const clenched=fitted(doc)
  const reset=projectHand(clenched,zero,doc,resetGesture)
  assert.deepEqual(reset.patch,fist.patch)
  const open=projectHand(clenched,zero,doc,gesturePresets.Open)
  assert.ok(open.patch[8].y<reset.patch[8].y-100)
  const opts={curlCurve:[43,55,17],jointLimits:[[0,15],[0,30],[0,10]]}
  const calibrated=fitted(fixture().doc,part,opts)
  assert.deepEqual(solveGesture(calibrated,{curl:1}).angles[2].slice(0,3),[15,30,10])
})

test('drag in mirrored, rotated parent coordinates keeps camera depth and honors unreachable targets',()=>{
  const rig=fitted(fixture().doc)
  // Straight middle finger. A lengthwise target needs a non-singular initial bend.
  const middle=rig.points[12]
  const inward=gestureTarget(rig,zero,{},12,{x:middle.x,y:middle.y+15})
  const bent=solveGesture(rig,inward)
  checkLengths(rig,bent)
  assert.ok(bent.distance<rig.palmWidth*.02)
  rig.parent=[-.7,0,0,.7,800,130]
  const p=projectHand(rig,mixed,bounds).patch[8]
  const target=gestureTarget(rig,mixed,{},8,p)
  close(distance(target.target.local,rig.points[8].local),0)
  const finger=gestureTarget(rig,mixed,{curl:.35},8,{x:p.x-12,y:p.y+20})
  const solved=solveGesture(rig,{curl:.35,...finger})
  checkLengths(rig,solved)
  const far=gestureTarget(rig,mixed,{},8,{x:10000,y:12000},1)
  const unreachable=solveGesture(rig,far)
  assert.ok(unreachable.distance>10 && unreachable.warnings.some(w=>w.includes('out of reach')))
  checkLengths(rig,unreachable)
  const short=fitted(fixture().doc)
  short.chains[0].lengths.fill(.01)
  short.chains[1].lengths.fill(.01)
  assert.ok(solveGesture(short,gesturePresets.Pinch).warnings.some(w=>w.includes('out of reach')))
})

test('atomic edge checks, invalid gestures, bad calibration and rejection do not change the rig',()=>{
  const {doc}=fixture(),rig=fitted(doc)
  const before=structuredClone(rig)
  const edge=projectHand(rig,zero,{width:630,height:1000},gestureTarget(rig,zero,{},8,{x:630,y:0}))
  assert.equal(edge.code,'OUT_OF_BOUNDS')
  assert.ok(edge.refs.length>0 && !edge.patch)
  for(const g of [{curl:NaN},{target:{index:7,local:[1,2,3]}},{preset:'missing'},{spread:10},null]){
    assert.equal(projectHand(rig,zero,doc,g).code,'INVALID_GESTURE')
  }
  for(const key of ['yaw','pitch','roll']) assert.equal(projectHand(rig,{...zero,[key]:NaN},doc).ok,false)
  for(const opts of [{scale:-1},{jointLimits:[[1,2]]},{baseline:{yaw:90}},{curlCurve:[NaN,0,0]}]) {
    assert.equal(fitted(doc,part,opts),null)
  }
  assert.deepEqual(before,rig)
})

test('collision diagnostics distinguish a true segment crossing from a projected overlap',()=>{
  const rig=fitted(fixture().doc)
  const local=rig.points.map(p=>p.local.slice())
  local[8]=[-.2,1.96,.5]
  assert.equal(collision(rig.chains,local,.022,false),null)
  local[8][2]=.065
  local[7][2]=.065
  assert.deepEqual(collision(rig.chains,local,.022,false),['index','middle'])
})

test('independently authored irregular, splayed hand retains every measured bone through compound poses',()=>{
  const {doc,hand}=fixture()
  const observed=[[505,536],[546,489],[589,474],[621,439],[637,408],
    [555,422],[573,377],[592,343],[611,322],[513,410],[514,349],[518,306],[516,272],
    [477,423],[463,371],[459,337],[449,314],[443,449],[420,413],[403,394],[388,377]]
  observed.forEach(([x,y],i)=>{ hand[i]=point(x,y) })
  const rig=fitted(doc,part,{frontal:true})
  const before=JSON.stringify(rig)
  for(const g of Object.values(gesturePresets)) {
    const solved=solveGesture(rig,g)
    checkLengths(rig,solved)
    for (const yaw of [-30,30]) for (const pitch of [-30,30]) for(const roll of [-170,0,45]){
      const preview=projectHand(rig,{yaw,pitch,roll},doc,g)
      assert.equal(preview.ok,true)
      assert.deepEqual([preview.patch[0].x,preview.patch[0].y],observed[0])
    }
  }
  assert.equal(JSON.stringify(rig),before)
  assert.deepEqual(projectHand(rig,zero,doc).patch.map(({x,y})=>[x,y]),observed)
})
