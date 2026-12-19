import test from 'node:test'
import assert from 'node:assert/strict'
import {fitHead,headTemplate,projectHead} from '../src/head/index.js'
import {expressionPresets} from '../src/expression/index.js'
import {bounds,scale,fixture,heldOut,zero} from './fixtures/head.js'

test('Held-out subjects · orientation and independent relative rotations', t=>{
  let seed=222
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  let restricted=0,count=0
  const errors={yaw:[],pitch:[],roll:[]}
  const targets=[[-25,-15],[0,0],[20,15],[-20,10],[15,-15]]
  const byView=targets.map(()=>({eyes:[],nose:[],ears:[],rigid:[],corrected:[]}))
  for (const model of heldOut) {
    for (const [yaw,pitch] of targets) {
      const expected={yaw,pitch,roll:12}
      const doc=fixture(expected,model)
      for (const p of doc.people[0].parts.body) if (p) {
        p.x+=4*(rand()-.5); p.y+=4*(rand()-.5)
      }
      const {rig,quality}=fitHead(doc,'p')
      count++
      if (quality!=='full') {restricted++; continue}
      for (const k of Object.keys(errors)) {
        const error=Math.abs(rig.baseline[k]-expected[k])
        errors[k].push(error)
        assert.ok(error<5)
        if (expected[k]) assert.equal(Math.sign(expected[k]),Math.sign(rig.baseline[k]))
      }
    }
    const {rig,quality}=fitHead(fixture({roll:12},model),'p')
    assert.equal(quality,'full')
    for (const [i,[yaw,pitch]] of targets.entries()) {
      const known=fixture({yaw,pitch,roll:12},model).people[0].parts
      for (const contour of [false,true]) {
        const result=projectHead(rig,{yaw,pitch,roll:0},bounds,{},{contour})
        assert.equal(result.ok,true)
        for (const {ref:{part,index},x,y} of result.patch) {
          if (contour && part==='body') continue
          const p=known[part][index]
          const key=part==='face' ? (contour?'corrected':'rigid') : index>=16?'ears':index?'eyes':'nose'
          const error=Math.hypot(x-p.x,y-p.y)/(2*scale)
          byView[i][key].push(error)
          assert.ok(error<.05)
        }
      }
    }
  }
  assert.equal(restricted,0)
  const mean=v=>v.reduce((a,b)=>a+b)/v.length
  t.diagnostic('Restricted '+restricted+'/'+count+' · mean absolute degrees and maximum')
  for(const [k,v] of Object.entries(errors))
    t.diagnostic(k+' '+mean(v).toFixed(3)+' '+Math.max(...v).toFixed(3))
  t.diagnostic('Yaw pitch · mean error as % ear span · eyes nose ears rigid-outline corrected-outline')
  byView.forEach((v,i)=>t.diagnostic(targets[i].join(' ')+' · '+
    Object.values(v).map(arr=>(100*mean(arr)).toFixed(3)).join(' ')))
})

test('One-degree sweep · combined rotations, contours, presets, mirror, monotonic frontal trajectory',()=>{
  const {rig}=fitHead(fixture(),'p')
  for (const expression of [{},...Object.values(expressionPresets),
    {jaw:1,purse:1,smileLeft:1,smileRight:-1,blinkLeft:1}]) {
    for (let pitch=-20;pitch<=20;pitch++) {
      let lastX=-Infinity
      for (let yaw=-30;yaw<=30;yaw++) {
        const p=projectHead(rig,{yaw,pitch,roll:0},bounds,expression)
        assert.ok(p.ok,p.code+' at '+yaw+' '+pitch)
        assert.ok(p.patch[0].x>lastX)
        lastX=p.patch[0].x
      }
    }
  }
  for(const mirror of [false,true]) {
    const {rig}=fitHead(fixture({roll:17},headTemplate,mirror),'p')
    for (const roll of [-20,0,20]) for (const pitch of [-20,0,20]) {
      let previous
      for(let yaw=-30;yaw<=30;yaw++) {
        const p=projectHead(rig,{yaw,pitch,roll},bounds,{},{contour:true})
        assert.ok(p.ok,p.code+' at '+yaw+' '+pitch)
        if (previous) for (const [i,q] of p.patch.entries())
          assert.ok(Math.hypot(previous[i].x-q.x,previous[i].y-q.y)<.03*scale)
        previous=p.patch
      }
    }
  }
})

test('Regression · a profile hides the far temple and keeps the visible eye',()=>{
  const model=structuredClone(headTemplate)
  model.face[0][0]=-.96
  model.face[1][0]=-.95
  const {rig}=fitHead(fixture({},model),'p')
  const angles={...zero,yaw:-30,pitch:4}
  const result=projectHead(rig,angles,bounds)
  assert.ok(result.ok)
  assert.deepEqual(result.warnings,[])
  const face=result.patch.filter(p=>p.ref.part==='face')
  assert.ok(face[0].occluded&&face[1].occluded)
  assert.ok(!face[36].occluded&&!face[39].occluded)
  assert.ok(projectHead(rig,angles,bounds,{},{contour:true}).ok)
  assert.ok(projectHead(rig,{...angles,yaw:-25},bounds).ok)
})
