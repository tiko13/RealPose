import {execFileSync} from 'node:child_process'
import {mkdtemp,writeFile,mkdir,copyFile,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {samplePose} from '../examples/sample.js'

const npm=(args,cwd)=>execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd,encoding:'utf8'})
const root=await mkdtemp(join(tmpdir(),'realpose-consumer-'))
const dist=resolve('artifacts')
try {
  await mkdir(dist,{recursive:true})
  const archive=npm(['pack','--silent','--pack-destination',dist]).trim().split(/\r?\n/).at(-1)
  assert.match(archive,/^realpose-\d+\.\d+\.\d+\.tgz$/)
  await copyFile(join(dist,archive),join(root,'build.tgz'))
  await writeFile(join(root,'package.json'),JSON.stringify({name:'realpose-consumer',type:'module',private:true}))
  npm(['install','--offline','--ignore-scripts','--no-fund','--no-audit','./build.tgz'],root)
  const base=join(root,'node_modules','realpose')
  const consumer=`
import {fitHead,projectHead,applyPatch,readPose,createSession,loadProject,saveProject,bodyPresets,type PosePreset} from 'realpose'
import {rotation} from 'realpose/core'
import {mountEditor} from 'realpose/controls'
import {drawPose} from 'realpose/canvas'
import {sceneDraft} from 'realpose/hosts'
import {expressionPresets} from 'realpose/expression'
import {gesturePresets} from 'realpose/gesture'
import {writePose} from 'realpose/adapters'
import {fitHand} from 'realpose/hand'
import {fitBody,projectBody} from 'realpose/body'
import {resolveLayout} from 'realpose/topology'
if(typeof document!=='undefined') throw Error('Not headless')
const doc=readPose(${JSON.stringify(samplePose())},{topology:'openpose18',coordinates:'pixels'})
const id=doc.people[0].id
const fit=fitHead(doc,id)
if(!fit.rig) throw Error(fit.warnings.join(' '))
const result=projectHead(fit.rig,{yaw:23,pitch:2,roll:0},doc,expressionPresets.Smile)
if(!result.ok) throw Error(result.code)
const changed=applyPatch(doc,id,result.patch)
if(writePose(changed).people[0].pose_keypoints_2d[0]<=450) throw Error('Nose did not turn')
const s=createSession(doc)
const body=fitBody(doc,id)
if(!body.rig||!projectBody(body.rig,{yaw:14,pitch:0,roll:0},doc).ok) throw Error('Cannot project skeleton')
if(!s.edit(id,'body',{angles:{yaw:10},segments:{leftArm:{roll:-5}}}).ok) throw Error('Cannot rotate arm')
if(!s.edit(id,'leftHand',{gesture:gesturePresets.Fist}).ok) throw Error('Cannot gesture')
const mix:PosePreset={body:bodyPresets.Wave,expression:{controls:expressionPresets.Smile},leftHand:s.capturePreset(id).leftHand}
if(!s.previewPreset(id,mix).ok||!s.applyPreset(id,mix).ok) throw Error('Could not mix presets')
if(loadProject(saveProject(s)).warnings.length) throw Error('Failed to restore a project')
if(!fitHand(doc,id,'leftHand').rig) throw Error('Missing hand')
if(![rotation,drawPose,mountEditor,sceneDraft,resolveLayout].every(f=>typeof f==='function')) throw Error('Missing export')
`
  await writeFile(join(root,'index.ts'),consumer)
  execFileSync(process.execPath,[resolve('node_modules/typescript/bin/tsc'),'--strict','--target','ES2022','--module','NodeNext','index.ts'],{cwd:root,stdio:'inherit'})
  execFileSync(process.execPath,['index.js'],{cwd:root,stdio:'inherit'})
  console.log('Packed ESM, strict TypeScript and DOM-free Node consumer passed')
  const {serve}=await import(pathToFileURL(join(base,'server.js')).href)
  const server=serve(0)
  try {
    await once(server,'listening')
    const browser=await chromium.launch()
    try {
      const page=await browser.newPage()
      const errors=[]
      page.on('pageerror',e=>errors.push(String(e)))
      page.setDefaultTimeout(5000)
      await page.goto('http://127.0.0.1:'+server.address().port)
      await page.waitForSelector('.stage canvas')
      const result=await page.evaluate(async()=>{
        const {editor,session}=await import('/examples/editor/main.js')
        const {mountEditor}=await import('/src/controls/index.js')
        const {loadProject,saveProject}=await import('/src/session/index.js')
        const second=loadProject(saveProject(session)).session
        const host=document.createElement('section')
        host.style='height:600px;width:550px'
        document.body.appendChild(host)
        const extra=mountEditor(host,second,{files:false})
        const id=session.document.people[0].id
        if(!second.edit(id,'head',{angles:{yaw:20}}).ok) return 'edit'
        if(session.state(id,'head').angles.yaw!==0) return 'leaked edit'
        const points=[]
        second.document.people[0].parts.face.forEach(p=>{if(p.present)points.push([p.x,p.y])})
        if(points.length!==70) return 'custom renderer'
        const old=extra.element.shadowRoot.querySelector('#r-yaw')
        extra.dispose();extra.dispose()
        const fresh=mountEditor(host,second)
        old.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))
        if(second.active||host.childElementCount!==1) return 'cleanup'
        fresh.dispose();editor.dispose()
        return document.querySelectorAll('main>*,section>*').length
      })
      assert.equal(result,0)
      assert.deepEqual(errors,[])
      console.log('Packed browser consumer, two editors, cleanup and remount passed',archive)
    } finally {await browser.close()}
  } finally {server.closeAllConnections();server.close()}
} finally {
  if(root.startsWith(join(tmpdir(),'realpose-consumer-'))) await rm(root,{recursive:true,force:true})
}
