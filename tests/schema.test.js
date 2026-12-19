import test from 'node:test'
import assert from 'node:assert/strict'
import Ajv from 'ajv/dist/2020.js'
import {readFileSync} from 'node:fs'
import {readPose,createSession,saveProject,loadProject,gesturePresets} from '../src/index.js'
import {samplePose} from '../examples/sample.js'

const schema=JSON.parse(readFileSync(new URL('../schema/project-v1.json',import.meta.url),'utf8'))
test('versioned schema accepts portable projects and rejects incompatible records',()=>{
  const validate=new Ajv({strict:true}).compile(schema)
  for(const raw of [samplePose(),{people:[{}]},{people:[]}]) {
    const s=createSession(readPose(raw,{topology:'openpose18',coordinates:'pixels',width:900,height:1000}))
    if(raw.canvas_width) assert.ok(s.edit('person-1','rightHand',{gesture:gesturePresets.Pinch}).ok)
    const project=saveProject(s)
    assert.ok(validate(project),JSON.stringify(validate.errors))
    assert.deepEqual(loadProject(project).warnings,[])
    if(raw.canvas_width) {
      project.editsByPerson['person-1'].head.rig.points[0].local.pop()
      assert.equal(validate(project),false)
    }
    project.schemaVersion=2
    assert.equal(validate(project),false)
  }
})
