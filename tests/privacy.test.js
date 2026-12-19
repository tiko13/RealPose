import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {bodyPresets,expressionPresets,gesturePresets} from '../src/index.js'

test('built-in presets cannot be edited in place',()=>{
  assert.throws(()=>{bodyPresets.Wave[1][0]=42},TypeError)
  assert.throws(()=>{expressionPresets.Smile.jaw=1},TypeError)
  assert.throws(()=>{gesturePresets.Open.preset='Fist'},TypeError)
  assert.throws(()=>{bodyPresets.Custom=[]},TypeError)
})

test('private files stay out of Git, the static server and the package',async t=>{
  const cwd=mkdtempSync(join(tmpdir(),'realpose-privacy-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const env={...process.env}
  for(const key of Object.keys(env)) if(key.startsWith('GIT_')) delete env[key]
  const run=(cmd,...args)=>execFileSync(cmd,args,{cwd,env,encoding:'utf8',stdio:'pipe'})
  const git=(...args)=>run('git',...args)
  const inspect=()=>run(process.execPath,'scripts/privacy.js','--staged')
  const files=readFileSync('.gitignore','utf8').split(/\r?\n/).filter(s=>s.startsWith('!/')&&!s.endsWith('/')).map(s=>s.slice(2))
  git('init','-q')
  for(const path of files) {
    mkdirSync(dirname(join(cwd,path)),{recursive:true})
    copyFileSync(path,join(cwd,path))
  }
  const personal=['local/presets/wave.json','custom.json','.env','src/defaults/own.js',
    'examples/editor/portrait.png','tests/fixtures/new.json','docs/notes.md','types/custom.d.ts']
  for(const path of personal) {
    mkdirSync(dirname(join(cwd,path)),{recursive:true})
    writeFileSync(join(cwd,path),'personal')
  }
  git('add','.')
  assert.deepEqual(git('ls-files').trim().split('\n').sort(),files.sort())
  inspect()
  git('add','-f',personal[0])
  assert.throws(inspect,/Unapproved staged file/)
  git('rm','--cached',personal[0])
  const pose='src/defaults/poses.js'
  writeFileSync(join(cwd,pose),'custom')
  git('add',pose)
  copyFileSync(pose,join(cwd,pose))
  assert.throws(inspect,/Protected default/)

  const {serve}=await import(pathToFileURL(join(cwd,'server.js')).href)
  const server=serve(0)
  t.after(()=>server.close())
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port+'/'
  assert.equal((await fetch(base+'src/defaults/poses.js')).status,200)
  const pkg=JSON.parse(readFileSync('package.json'))
  if(process.env.npm_execpath) {
    const [pack]=JSON.parse(run(process.execPath,process.env.npm_execpath,'pack','--ignore-scripts','--dry-run','--json','--offline'))
    const expected=[...pkg.files.filter(f=>!f.startsWith('types/')),'README.md','LICENSE','package.json']
    assert.deepEqual(pack.files.map(f=>f.path).sort(),expected.sort())
  }
  for(const path of personal) {
    assert.ok(!pkg.files.includes(path))
    assert.equal((await fetch(base+path)).status,404)
  }
})
