import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {serve} from '../server.js'
import {bodyPresets,expressionPresets,gesturePresets} from '../src/index.js'
import {readPresetFile} from '../src/session/presets.js'

const preset={body:bodyPresets.Wave,expression:{controls:expressionPresets.Smile},leftHand:{controls:gesturePresets.Point}}
const sample={version:1,name:'../Wave',preset}

test('preset files reject extra private fields and malformed poses',()=>{
  assert.deepEqual(readPresetFile(sample),sample)
  for(const entry of [{...sample,photo:'image'},{...sample,version:2},{...sample,preset:{}},
    {...sample,preset:{body:[]}}, {...sample,preset:{expression:{controls:{jaw:2}}}},
    {...sample,preset:{leftHand:{controls:{preset:'missing'}}}}])
    assert.throws(()=>readPresetFile(entry),/Invalid preset/)
})

test('studio uses individual JSON files, checks origins and protects changed presets',async t=>{
  const root=await mkdtemp(join(tmpdir(),'realpose-files-'))
  const dir=join(root,'local','presets')
  let server,base
  async function start() {
    server=serve(0,root)
    await once(server,'listening')
    base='http://127.0.0.1:'+server.address().port
  }
  t.after(async()=>{
    server.close()
    await rm(root,{recursive:true,force:true})
  })
  await start()
  const request=(method='GET',data=undefined,origin=base)=>fetch(base+'/api/presets',{
    method,headers:{origin,'X-RealPose':'presets','Content-Type':'application/json'},body:JSON.stringify(data)
  })
  assert.equal((await fetch(base+'/api/presets')).status,403)
  assert.equal((await request('POST',sample,'https://other.invalid')).status,403)
  assert.equal((await request('POST',{version:1})).status,400)
  assert.equal((await request('POST',{name:'x'.repeat(70000)})).status,413)
  const created=await request('POST',sample)
  assert.equal(created.status,201)
  const {file,id}=await created.json()
  assert.equal(file,'pose-Wave.preset.json')
  assert.deepEqual(await readdir(dir),[file])
  assert.deepEqual(JSON.parse(await readFile(join(dir,file),'utf8')),sample)
  assert.equal((await fetch(base+'/local/presets/'+file)).status,404)
  assert.equal((await request('POST',sample)).status,409)
  server.close()
  await start()
  assert.deepEqual((await (await request()).json()).entries,[{...sample,file,id}])
  await writeFile(join(dir,'broken.preset.json'),'{')
  await writeFile(join(dir,file),JSON.stringify({...sample,name:'Updated'}))
  assert.equal((await request('DELETE',{id})).status,409)
  const {entries,skipped}=await (await request()).json()
  assert.equal(skipped,1)
  assert.equal(entries[0].name,'Updated')
  assert.equal((await request('DELETE',{id:entries[0].id})).status,200)
  assert.deepEqual(await readdir(dir),['broken.preset.json'])
  const first=await (await request('POST',sample)).json()
  const second=await (await request('POST',{...sample,name:'Wave'})).json()
  assert.notEqual(first.file,second.file)
  assert.deepEqual(JSON.parse(await readFile(join(dir,first.file),'utf8')),sample)
})
